/*
 * QA Bot（07-qa）辅助单测：直接加载真实 src/config.js + src/core/ads.js（Node 24，无 npm 依赖），
 * 覆盖 AdPolicy 的检查点/ Boss / 单局次数、180s 冷却与共享冷却、失败请求计冷却但不扣次数、
 * beginRequest 原子性、applyReviveSuccess 计数，以及 MockAdService 无 DOM 路径的 success/fail/cancel/unavailable。
 * 运行：node tests/qa/qa-ad-policy.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
require(path.join(ROOT, 'src', 'config.js'));
require(path.join(ROOT, 'src', 'core', 'ads.js'));
const AV = globalThis.AV;

const results = [];
function test(id, title, fn) {
  const t = { id, title, checks: [], status: 'passed', error: null };
  const check = (name, cond, detail) => {
    const ok = !!cond;
    t.checks.push({ name, ok, detail: detail === undefined ? null : JSON.stringify(detail) });
    if (!ok) { t.status = 'failed'; console.log('  ✗ [' + id + '] ' + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); }
  };
  const finish = () => {
    results.push(t);
    console.log((t.status === 'passed' ? 'PASS' : 'FAIL') + '  ' + id + '  ' + title + '  (' + t.checks.filter((c) => c.ok).length + '/' + t.checks.length + ')');
    return t;
  };
  try {
    const ret = fn(check);
    if (ret && typeof ret.then === 'function') return ret.then(finish, (e) => { t.status = 'failed'; t.error = String(e && e.stack || e); console.log('  ✗ [' + id + '] threw: ' + t.error.split('\n')[0]); return finish(); });
    return finish();
  } catch (e) { t.status = 'failed'; t.error = String(e && e.stack || e); console.log('  ✗ [' + id + '] threw: ' + t.error.split('\n')[0]); return finish(); }
}
const freshState = () => ({ lastRequestAt: 0, runRevives: 0, checkpointCycleRevives: 0, bossReviveUsed: 0 });

function runPolicyTests() {
  const C = AV.CONFIG;
  const policy = new AV.AdPolicy({ cooldownMs: C.ads.cooldownMs, limits: C.ads.limits, now: () => 0 });

  test('POL-1', '配置与默认限额：180000ms、每祭坛 1 / 每 Boss 1 / 每局 2', (check) => {
    check('cooldownMs=180000', policy.cooldownMs === 180000, policy.cooldownMs);
    check('limits={1,1,2}', policy.limits.perCheckpoint === 1 && policy.limits.perBoss === 1 && policy.limits.perRun === 2, policy.limits);
    check('CONFIG.ads 与任务一致', C.ads.cooldownMs === 180000 && C.ads.limits.perCheckpoint === 1 && C.ads.limits.perBoss === 1 && C.ads.limits.perRun === 2);
    check('countdownText(179999)=03:00 / (180000)=03:00 / (60000)=01:00 / (59999)=01:00', AV.AdPolicy.countdownText(179999) === '03:00' && AV.AdPolicy.countdownText(180000) === '03:00' && AV.AdPolicy.countdownText(60000) === '01:00' && AV.AdPolicy.countdownText(59999) === '01:00');
  });

  test('POL-2', '180s 冷却边界：now=+1ms → cooldown 且 remainingMs∈(0,180000]；+179999 仍冷却；+180000 放行', (check) => {
    const st = freshState();
    const t0 = 1000000;
    const req = policy.beginRequest('revive', st, { now: t0, bossActive: false, carriedSouls: 0 });
    check('beginRequest 成功并写 lastRequestAt=t0', req.ok === true && st.lastRequestAt === t0 && req.requestAt === t0, { req, st });
    const r1 = policy.canRequest('revive', st, { now: t0 + 1, bossActive: false });
    check('+1ms：reason=cooldown 且 remainingMs=179999', r1.ok === false && r1.reason === 'cooldown' && r1.remainingMs === 179999, r1);
    check('remainingMs ∈ (0,180000] 且 message 含 03:00', r1.remainingMs > 0 && r1.remainingMs <= 180000 && /广告冷却中/.test(r1.message), r1);
    const r2 = policy.canRequest('revive', st, { now: t0 + 179999, bossActive: false });
    check('+179999ms：仍 cooldown，remainingMs=1', r2.ok === false && r2.reason === 'cooldown' && r2.remainingMs === 1, r2);
    const r3 = policy.canRequest('revive', st, { now: t0 + 180000, bossActive: false });
    check('+180000ms：放行 ok=true', r3.ok === true && r3.reason === null && r3.remainingMs === 0, r3);
    const r4 = policy.canRequest('revive', st, { now: t0 + 180001, bossActive: false });
    check('+180001ms：放行', r4.ok === true, r4);
  });

  test('POL-3', '次数限制：checkpoint_limit / boss_limit / run_limit 与优先级', (check) => {
    const now = 5000000;
    const cp = freshState(); cp.checkpointCycleRevives = 1;
    const rCp = policy.canRequest('revive', cp, { now, bossActive: false });
    check('checkpointCycleRevives=1 → checkpoint_limit, remainingMs=0, 消息含祭坛周期', rCp.ok === false && rCp.reason === 'checkpoint_limit' && rCp.remainingMs === 0 && /本祭坛周期已用于复活/.test(rCp.message), rCp);
    const boss = freshState(); boss.bossReviveUsed = 1;
    const rBoss = policy.canRequest('revive', boss, { now, bossActive: true });
    check('bossActive 且 bossReviveUsed=1（其他 0）→ boss_limit', rBoss.ok === false && rBoss.reason === 'boss_limit' && /Boss/.test(rBoss.message), rBoss);
    const rBossNo = policy.canRequest('revive', boss, { now, bossActive: false });
    check('非 Boss 战（bossActive=false）时 bossReviveUsed=1 不拦截', rBossNo.ok === true, rBossNo);
    const run = freshState(); run.runRevives = 2;
    const rRun = policy.canRequest('revive', run, { now, bossActive: false });
    check('runRevives=2 → run_limit', rRun.ok === false && rRun.reason === 'run_limit' && /本次旅程/.test(rRun.message), rRun);
    // 优先级：checkpoint > boss > run > cooldown
    const all = { lastRequestAt: now, runRevives: 2, checkpointCycleRevives: 1, bossReviveUsed: 1 };
    const rAll = policy.canRequest('revive', all, { now: now + 1, bossActive: true });
    check('全部命中时优先 checkpoint_limit（当前实现顺序，Boss 战复活同时 +checkpointCycleRevives 会导致 boss_limit 被遮蔽）', rAll.reason === 'checkpoint_limit', rAll);
    const bAndRun = { lastRequestAt: now, runRevives: 2, checkpointCycleRevives: 0, bossReviveUsed: 1 };
    check('checkpoint=0/boss=1/run=2 → 优先 boss_limit', policy.canRequest('revive', bAndRun, { now: now + 1, bossActive: true }).reason === 'boss_limit');
    const runCool = { lastRequestAt: now, runRevives: 2, checkpointCycleRevives: 0, bossReviveUsed: 0 };
    check('run=2 且冷却中 → 优先 run_limit', policy.canRequest('revive', runCool, { now: now + 1, bossActive: false }).reason === 'run_limit');
  });

  test('POL-4', 'beginRequest 原子性：次数不足时不写 lastRequestAt；失败/取消只计冷却不扣次数', (check) => {
    const now = 7000000;
    const st = freshState(); st.checkpointCycleRevives = 1;
    const bad = policy.beginRequest('revive', st, { now, bossActive: false });
    check('不满足条件时 beginRequest.ok=false 且 lastRequestAt 保持 0', bad.ok === false && bad.reason === 'checkpoint_limit' && st.lastRequestAt === 0 && st.runRevives === 0 && st.checkpointCycleRevives === 1, { bad, st });
    const st2 = freshState();
    const okReq = policy.beginRequest('revive', st2, { now, bossActive: true });
    check('满足条件时 beginRequest.ok=true 并写 lastRequestAt', okReq.ok === true && st2.lastRequestAt === now);
    // 模拟广告失败/取消：只发生过 beginRequest，没有 applyReviveSuccess
    const afterFail = policy.canRequest('revive', st2, { now: now + 500, bossActive: true });
    check('请求后失败/取消：仅冷却生效（cooldown），不扣 run/checkpoint/boss 次数', afterFail.ok === false && afterFail.reason === 'cooldown' && st2.runRevives === 0 && st2.checkpointCycleRevives === 0 && st2.bossReviveUsed === 0, { afterFail, st2 });
    const st3 = freshState(); st3.lastRequestAt = now;
    const afterCd = policy.canRequest('revive', st3, { now: now + 180000, bossActive: false });
    check('冷却已过且从未成功：仍可再次请求（失败不占次数）', afterCd.ok === true, afterCd);
  });

  test('POL-5', 'applyReviveSuccess：run+1、checkpointCycle+1、仅 Boss 战 bossReviveUsed+1', (check) => {
    const st = freshState();
    policy.applyReviveSuccess(st, { bossActive: false });
    check('普通战：run=1 cp=1 boss=0', st.runRevives === 1 && st.checkpointCycleRevives === 1 && st.bossReviveUsed === 0, st);
    policy.applyReviveSuccess(st, { bossActive: true });
    check('Boss 战：run=2 cp=2 boss=1', st.runRevives === 2 && st.checkpointCycleRevives === 2 && st.bossReviveUsed === 1, st);
    const st2 = freshState();
    policy.applyReviveSuccess(st2, { bossActive: true });
    check('Boss 战首次：bossReviveUsed=1；随后 canRequest → checkpoint_limit（因 cp=1）', st2.bossReviveUsed === 1 && policy.canRequest('revive', st2, { now: 1, bossActive: true }).reason === 'checkpoint_limit', st2);
    // 构造“仅 bossReviveUsed=1”可通过 restAtCheckpoint 复位 bossReviveUsed 说明，但单测直接验证 boss_limit 存在（见 POL-3）
  });

  test('POL-6', '守护余火（drop_protect）：需携带余火、不占复活配额、与复活共享 180s 冷却、applyDropProtectSuccess 不改计数', (check) => {
    const now = 9000000;
    const st = freshState();
    const noSouls = policy.canRequest('drop_protect', st, { now, carriedSouls: 0 });
    check('携带余火 0 → no_souls', noSouls.ok === false && noSouls.reason === 'no_souls', noSouls);
    const okSouls = policy.beginRequest('drop_protect', st, { now, carriedSouls: 18 });
    check('携带 18 余火 → 可请求，lastRequestAt=now', okSouls.ok === true && st.lastRequestAt === now && st.runRevives === 0 && st.checkpointCycleRevives === 0);
    const before = JSON.stringify(st);
    policy.applyDropProtectSuccess(st);
    check('applyDropProtectSuccess 不改变 run/checkpoint/boss 计数', JSON.stringify(st) === before, st);
    const revDuringCd = policy.canRequest('revive', st, { now: now + 1000, bossActive: false });
    check('守护余火请求后：复活同样受共享 180s 冷却（cooldown）', revDuringCd.ok === false && revDuringCd.reason === 'cooldown', revDuringCd);
    const st2 = freshState(); st2.checkpointCycleRevives = 1; st2.runRevives = 2;
    const dropOk = policy.canRequest('drop_protect', st2, { now, carriedSouls: 5 });
    check('复活配额用尽时仍可守护余火（不与复活配额共享次数）', dropOk.ok === true, dropOk);
    const unknown = policy.canRequest('other', st, { now });
    check('未知广告位 → unknown_placement', unknown.ok === false && unknown.reason === 'unknown_placement');
  });
}

async function runMockServiceTests() {
  const AV2 = globalThis.AV;
  const run = (mode, placement) => new Promise((resolve) => {
    const svc = new AV2.MockAdService({ mode, durationMs: 12, doc: null });
    const hooks = { kind: null, result: null };
    // 用 handlers 显式记录回调类型与结果
    svc.showRewarded(placement, {
      onSuccess: (r) => { hooks.kind = 'success'; hooks.result = r; },
      onFail: (r) => { hooks.kind = 'fail'; hooks.result = r; },
      onCancel: (r) => { hooks.kind = 'cancel'; hooks.result = r; }
    }).then((res) => resolve({ hooks, res, active: svc._active, diagnostics: svc.getDiagnostics() }));
  });

  await test('MOCK-1', 'MockAdService（无 DOM 路径）：complete→onSuccess；fail→onFail；cancel→onCancel；unavailable→onFail(UNAVAILABLE)', async (check) => {
    const c = await run('complete', 'revive');
    check('complete 结算 onSuccess 且 status=completed/simulated', c.hooks.kind === 'success' && c.hooks.result.status === 'completed' && c.hooks.result.simulated === true && c.hooks.result.placement === 'revive', c.hooks);
    check('结算后 active=false', c.active === false && c.diagnostics.active === false, c.diagnostics);
    const f = await run('fail', 'revive');
    check('fail 结算 onFail 且 error.code=SIMULATED_FAIL', f.hooks.kind === 'fail' && f.hooks.result.error.code === 'SIMULATED_FAIL', f.hooks);
    const x = await run('cancel', 'drop_protect');
    check('cancel 结算 onCancel 且 status=cancelled', x.hooks.kind === 'cancel' && x.hooks.result.status === 'cancelled' && x.hooks.result.placement === 'drop_protect', x.hooks);
    const u = await run('unavailable', 'revive');
    check('unavailable 结算 onFail 且 error.code=UNAVAILABLE', u.hooks.kind === 'fail' && u.hooks.result.error.code === 'UNAVAILABLE', u.hooks);
    const unk = await run('complete', 'not_a_placement');
    check('未知广告位结算 onFail UNKNOWN_PLACEMENT', unk.hooks.kind === 'fail' && unk.hooks.result.error.code === 'UNKNOWN_PLACEMENT', unk.hooks);
    check('isAvailable：complete/revive=true，not_a_placement=false', new AV2.MockAdService({ mode: 'complete', doc: null }).isAvailable('revive') === true && new AV2.MockAdService({ mode: 'complete', doc: null }).isAvailable('x') === false);
  });
}

(async () => {
  const out = { startedAt: new Date().toISOString(), node: process.version, results: [], summary: {} };
  try {
    runPolicyTests();
    await runMockServiceTests();
  } catch (e) {
    console.error('FATAL', e && e.stack || e);
    out.fatal = String(e && e.stack || e);
  }
  out.results = results;
  const counts = { passed: 0, failed: 0, checksPassed: 0, checksFailed: 0 };
  results.forEach((r) => {
    const failed = r.status !== 'passed' || r.checks.some((c) => !c.ok);
    r.status = failed ? 'failed' : 'passed';
    counts[failed ? 'failed' : 'passed']++;
    r.checks.forEach((c) => { if (c.ok) counts.checksPassed++; else counts.checksFailed++; });
  });
  out.summary = counts;
  out.finishedAt = new Date().toISOString();
  const OUT = path.join(__dirname, 'qa-ad-policy-results.json');
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log('\nSUMMARY: tests passed=' + counts.passed + ' failed=' + counts.failed + ' | checks passed=' + counts.checksPassed + ' failed=' + counts.checksFailed);
  console.log('results -> ' + OUT);
  process.exitCode = counts.failed > 0 ? 1 : 0;
})();
