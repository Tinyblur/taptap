/*
 * 《烬誓 ASHEN VOW》QA Bot（07-qa）主 E2E 脚本：
 * 真实浏览器（本机 Chrome headless + CDP，无 npm 依赖）+ 自有静态服务器（8140 起），
 * 通过真实 DOM 点击 / 键盘 / 页面逻辑完成 A 启动、B 核心玩法与存档、C 死亡结算与激励广告验收。
 *
 * 运行：node tests/e2e/run-e2e.js
 * 输出：控制台通过/失败明细 + tests/qa/qa-e2e-results.json + tests/qa/shots/qa-e2e-*.png
 * 约束：只读游戏源码与既有测试辅助；测试布置仅用于“把玩家放到敌人旁 / 压低血量 / 定位 Boss 战”等，
 *       不直接伪造奖励、解锁或完成状态；所有被测动作均由真实 DOM 点击 / 键盘 / game.enemyStrike 真实管线触发。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('../qa/qa-helpers');
const { sleep, SHOTS } = H;
const OUT_JSON = path.join(H.ROOT, 'tests', 'qa', 'qa-e2e-results.json');

/* ------------------------------------------------------------------ *
 * 迷你测试框架
 * ------------------------------------------------------------------ */
class Ctx {
  constructor(id, title) {
    this.id = id; this.title = title; this.checks = []; this.notes = [];
    this.skipReason = null;
  }
  ok(name, cond, detail) {
    const pass = !!cond;
    this.checks.push({ name, ok: pass, detail: detail === undefined ? null : (typeof detail === 'string' ? detail : JSON.stringify(detail)) });
    if (!pass) console.log('      ✗ ' + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''));
    return pass;
  }
  eq(name, actual, expected, tol) {
    const pass = tol === undefined ? actual === expected : H.near(actual, expected, tol);
    return this.ok(name, pass, { actual, expected, tol: tol === undefined ? 0 : tol });
  }
  note(name, detail) { this.notes.push({ name, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }); console.log('      · ' + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); }
  skip(reason) { this.skipReason = reason; }
  get failed() { return this.checks.some((c) => !c.ok); }
}

const results = [];
async function test(id, title, fn) {
  const ctx = new Ctx(id, title);
  const t0 = Date.now();
  console.log('\n[' + id + '] ' + title + ' (#' + (results.length + 1) + ')');
  try { await fn(ctx); } catch (e) {
    ctx.ok('执行未抛异常', false, String((e && e.stack) || e).split('\n').slice(0, 4).join(' | '));
  }
  ctx.durationMs = Date.now() - t0;
  const status = ctx.skipReason ? 'skipped' : (ctx.failed ? 'failed' : 'passed');
  results.push({ id, title, status, durationMs: ctx.durationMs, skipReason: ctx.skipReason, checks: ctx.checks, notes: ctx.notes });
  const passed = ctx.checks.filter((c) => c.ok).length;
  console.log('  => ' + status.toUpperCase() + ' (' + passed + '/' + ctx.checks.length + ') ' + ctx.durationMs + 'ms');
  return ctx;
}

async function clickEl(cdp, sel) {
  await cdp.eval("(function(){var el=document.querySelector(" + JSON.stringify(sel) + "); if(el && el.scrollIntoView) el.scrollIntoView({block:'center',inline:'center'});})()");
  await sleep(50);
  return cdp.mouseClick(sel);
}

const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const txt = async (cdp, sel) => norm(await H.textOf(cdp, sel));

/* ------------------------------------------------------------------ *
 * 页面级快捷读取
 * ------------------------------------------------------------------ */
const S = {}; // 会话间共享的断言证据（仅本脚本内）

async function readReviveState(cdp) {
  return H.evalJson(cdp, `(function(){
    var a=window.AshenVow; var g=a.game; var p=g.player;
    var death=document.getElementById('screen-death');
    return {
      mode:a.mode, overlay:a.overlay, scene:a.scene, fsm:a.fsm.state, adBusy:a.adBusy, deathArmed:a.deathArmed, adProvider:a.adProviderName(),
      deathVisible:!death.classList.contains('is-hidden'),
      hp:p.hp, maxHp:p.maxHp, stamina:p.stamina, flasks:p.flasks, x:p.x, pstate:p.state,
      reviveInvuln:p.reviveInvuln, invuln:p.invuln, hurtInvuln:p.hurtInvuln,
      stats:Object.assign({}, g.progress.stats),
      ads:Object.assign({}, g.ads),
      souls:g.progress.souls, corpse:g.progress.corpse ? Object.assign({}, g.progress.corpse) : null,
      pendingDeath:g.pendingDeath ? {x:g.pendingDeath.x, carriedSouls:g.pendingDeath.carriedSouls, oldCorpse:g.pendingDeath.oldCorpse, newCorpse:g.pendingDeath.newCorpse, bossActive:!!g.pendingDeath.bossActive} : null,
      checkpointIndex:g.progress.checkpointIndex,
      bossActive:!!g.bossActive,
      bossHp:g.enemies.getBoss().hp, bossPhase:g.enemies.getBoss().phase, bossMax:g.enemies.getBoss().maxHp,
      eligibility:g.getReviveEligibility(),
      dropEligibility:g.getDropProtectEligibility(),
      reviveDisabled:document.getElementById('btn-revive').disabled,
      reviveReason:document.getElementById('revive-reason').textContent,
      reviveReasonCode:document.getElementById('btn-revive').getAttribute('data-reason'),
      reviveDesc:document.getElementById('revive-desc').textContent,
      dropHidden:document.getElementById('btn-drop-protect').classList.contains('is-hidden'),
      dropDisabled:document.getElementById('btn-drop-protect').disabled,
      dropReason:document.getElementById('drop-reason').textContent,
      dropReasonCode:document.getElementById('btn-drop-protect').getAttribute('data-reason'),
      deathMessage:document.getElementById('death-message').textContent,
      deathMessageHidden:document.getElementById('death-message').classList.contains('is-hidden'),
      deathTitle:document.getElementById('death-title').textContent,
      deathSouls:document.getElementById('death-souls').textContent,
      deathRevives:document.getElementById('death-revives').textContent,
      mockOverlay:!!document.querySelector('[data-testid="mock-ad-overlay"]')
    };
  })()`);
}

async function snapshotBaseline(cdp) {
  const s = await readReviveState(cdp);
  return {
    souls: s.souls, corpse: s.corpse, adRevives: s.stats.adRevives, adDropProtects: s.stats.adDropProtects,
    runRevives: s.ads.runRevives, checkpointCycleRevives: s.ads.checkpointCycleRevives, bossReviveUsed: s.ads.bossReviveUsed,
    deaths: s.stats.deaths, kills: s.stats.kills, totalSoulsEarned: s.stats.totalSoulsEarned,
    pendingDeath: s.pendingDeath, fsm: s.fsm, mode: s.mode
  };
}

/* 通过 UI（暂停 → 保存并回主菜单 → 新旅程 → 确认）开始全新旅程，保留同意/设置/真实时间冷却 */
async function newJourneyViaUi(cdp, ctx) {
  let st = await H.state(cdp);
  if (st.mode === 'dead') {
    await H.waitArmed(cdp, 2500).catch(() => {});
    await clickEl(cdp, '#btn-give-up');
    await sleep(260);
    st = await H.state(cdp);
  }
  if (st.overlay && st.overlay !== 'tutorial') {
    await cdp.press('Escape'); await sleep(220); st = await H.state(cdp);
  }
  if (st.overlay === 'tutorial') { await clickEl(cdp, '#btn-tutorial-close'); await sleep(220); }
  if (st.scene === 'game') {
    await cdp.press('Escape'); await sleep(250);
    st = await H.state(cdp);
    if (st.overlay !== 'pause') { if (ctx) ctx.note('未能进入暂停面板，尝试直接回标题', st.overlay); await cdp.eval('window.AshenVow.returnToTitle()'); await sleep(260); }
    else { await clickEl(cdp, '#btn-pause-title'); await sleep(300); }
  }
  await cdp.waitFor("window.AshenVow.scene === 'title'", 3000, 'title scene');
  await clickEl(cdp, '#btn-new-game');
  await cdp.waitFor("window.AshenVow.confirmOpen === true", 2500, 'confirm new game');
  await clickEl(cdp, '#btn-confirm-ok');
  await sleep(300);
  if (await cdp.eval("window.AshenVow.overlay === 'tutorial'")) {
    await clickEl(cdp, '#btn-tutorial-close');
    await sleep(240);
  }
  await H.waitPlaying(cdp);
  await sleep(120);
}

/* 走到 CP0 祭坛并点击休息（真实 W + 点击 #btn-rest） */
async function restAtCp0(cdp) {
  await cdp.eval("(function(){var g=window.AshenVow.game; var p=g.player; p.state='idle'; p.action=null; p.buffer=null; p.x=70; g.enemies.list.forEach(function(e){ if(!e.dead && !e.isBoss && Math.abs(e.x-p.x)<200){ e.attackCooldown=999; e.alertCooldown=999; e.aggro=false; } }); })()");
  await cdp.waitFor("AshenVow.game.interactTarget && AshenVow.game.interactTarget.type==='bonfire' && AshenVow.game.interactTarget.index===0", 2500, 'bonfire target cp0');
  await cdp.press('KeyW');
  await cdp.waitFor("AshenVow.overlay === 'bonfire'", 2500, 'bonfire panel cp0');
  await clickEl(cdp, '#btn-rest');
  await sleep(320);
  await H.waitPlaying(cdp);
}

/* 在死亡页点击广告按钮，等待 reward 可点（不点击），返回等待毫秒 */
async function waitAdReward(cdp, buttonSel) {
  const overlay = await H.openMockAd(cdp, buttonSel);
  const waitMs = await H.waitRewardEnabled(cdp);
  return { overlay, waitMs };
}

/* 打开关闭暂停菜单回到标题并打开隐私面板 */
async function openPrivacyFromGame(cdp) {
  await cdp.press('Escape'); await sleep(250);
  const st = await H.state(cdp);
  if (st.overlay === 'pause') { await clickEl(cdp, '#btn-pause-title'); await sleep(300); }
  await cdp.waitFor("window.AshenVow.scene === 'title'", 3000, 'title');
  await clickEl(cdp, '#screen-title [data-panel="privacy"]');
  await cdp.waitFor("window.AshenVow.overlay === 'privacy'", 2500, 'privacy panel');
}

/* ================================================================== *
 * 会话一（桌面 1280×720）：
 *   A1–A3 启动/同意/标题 → B4–B7 核心玩法/祭坛/殿堂/暂停 → C17a 拒绝广告死亡
 *   → B8a 刷新续玩 → B8b 清档 → C10/C11 死亡弹窗与复活 → C11b/C14 周期/单局/冷却
 *   → C13 失败取消 → C15 守护余火 → C16 放弃回祭坛 → C18 合规/隐私埋点
 * ================================================================== */
async function runSession1(srv, report) {
  const cdp = await H.launchOwn({ port: srv.port, width: 1280, height: 720, dpr: 1 });
  try {
    await test('E2E-A1', 'A1 启动与无外网：__ASHEN_READY__、bootMs、无异常/console error、全部请求为本地静态资源', async (c) => {
      const ready = await cdp.eval('window.__ASHEN_READY__ === true && !!window.AshenVow');
      c.ok('window.__ASHEN_READY__===true 且 AshenVow 可读', ready === true);
      c.ok('bootMs < 3000（实测见 detail）', cdp.bootMs < 3000, { bootMs: cdp.bootMs });
      c.note('bootMs(ms)', cdp.bootMs);
      c.ok('无未捕获页面异常（pageErrors 为空）', cdp.pageErrors.length === 0, cdp.pageErrors.slice(0, 3));
      c.ok('无 console error', cdp.consoleErrors.length === 0, cdp.consoleErrors.slice(0, 3));
      const bad = cdp.requests.filter((u) => !u.startsWith('http://127.0.0.1:' + srv.port + '/'));
      c.ok('全部网络请求都是本机静态资源（无外网请求）', cdp.requests.length > 0 && bad.length === 0, { total: cdp.requests.length, bad });
      const ext = cdp.requests.filter((u) => /^https?:\/\//.test(u) && !u.startsWith('http://127.0.0.1:' + srv.port + '/'));
      c.ok('无任何外网 http(s) 请求 / 后端调用', ext.length === 0, ext);
      const res = await H.evalJson(cdp, "performance.getEntriesByType('resource').map(function(r){return r.name;})");
      const badRes = res.filter((u) => !u.startsWith('http://127.0.0.1:' + srv.port + '/'));
      c.ok('Performance 资源条目也全部为本机静态资源', badRes.length === 0, { count: res.length, badRes });
      const nonStatic = cdp.requests.filter((u) => !/\.(html|css|js)(\?.*)?$/.test(u) && !u.endsWith('/'));
      c.ok('请求仅为 html/css/js 静态文件（无 /api 等后端调用）', nonStatic.length === 0, nonStatic);
      c.ok('无启动失败提示（#fatal-error 隐藏）', await cdp.eval("document.getElementById('fatal-error').classList.contains('is-hidden')"));
      c.note('请求数', cdp.requests.length);
    });

    await test('E2E-A2', 'A2 首次同意弹窗：两个等权按钮、未选择不能进入、Esc/遮罩不可绕过、拒绝后 adProvider=none', async (c) => {
      const d0 = await H.state(cdp);
      c.ok('首次进入 consentOpen=true', d0.consentOpen === true && d0.scene === 'title');
      c.ok('#modal-consent 可见', await H.visibleOf(cdp, '#modal-consent'));
      c.ok('标题=隐私与广告说明', (await txt(cdp, '#consent-title')) === '隐私与广告说明');
      const yesTxt = await txt(cdp, '#btn-consent-yes');
      const noTxt = await txt(cdp, '#btn-consent-no');
      c.ok('按钮1 含「同意并启用激励广告」', yesTxt.includes('同意并启用激励广告'), yesTxt);
      c.ok('按钮2 含「仅游玩（不启用广告）」', noTxt.includes('仅游玩（不启用广告）'), noTxt);
      const ry = await cdp.rect('#btn-consent-yes');
      const rn = await cdp.rect('#btn-consent-no');
      c.ok('两个同意按钮都可见且尺寸等权', !!ry && !!rn && Math.abs(ry.w - rn.w) <= 1.5 && Math.abs(ry.h - rn.h) <= 1.5, { yes: ry && [Math.round(ry.w), Math.round(ry.h)], no: rn && [Math.round(rn.w), Math.round(rn.h)] });
      c.ok('两个同意按钮都在视口内', !!ry && !!rn && ry.left >= -1 && ry.right <= 1281 && ry.top >= -1 && ry.bottom <= 721 && rn.left >= -1 && rn.right <= 1281 && rn.top >= -1 && rn.bottom <= 721);
      const conTxt = await txt(cdp, '#modal-consent');
      c.ok('同意说明包含「拒绝不影响通关」「不自动播放/不强制」', conTxt.includes('拒绝不影响通关') && (conTxt.includes('不自动播放') || conTxt.includes('不强制观看')), conTxt.slice(0, 120));
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-01-consent.png'));
      // 未选择前不能进入
      await cdp.eval("document.getElementById('btn-primary').click()");
      await sleep(200);
      let d = await H.state(cdp);
      c.ok('未选择前触发主按钮无法进入游戏', d.scene === 'title' && d.consentOpen === true && d.save.progress.started === false && d.mode === 'title');
      await cdp.press('Escape');
      await sleep(160);
      d = await H.state(cdp);
      c.ok('Esc 不能绕过同意弹窗', d.consentOpen === true && d.scene === 'title' && await H.visibleOf(cdp, '#modal-consent'));
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 6, y: 6, button: 'left', clickCount: 1 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 6, y: 6, button: 'left', clickCount: 1 });
      await sleep(160);
      d = await H.state(cdp);
      c.ok('点击遮罩空白处不能绕过同意弹窗', d.consentOpen === true && d.scene === 'title');
      // 拒绝
      await clickEl(cdp, '#btn-consent-no');
      await sleep(240);
      d = await H.state(cdp);
      c.ok('拒绝后 consentOpen=false 且弹窗隐藏', d.consentOpen === false && !(await H.visibleOf(cdp, '#modal-consent')));
      c.ok("拒绝后 save.consent==='declined'", d.save.consent === 'declined', d.save.consent);
      c.ok("拒绝后 adProvider==='none' 且未初始化 adService", d.adProvider === 'none' && (await cdp.eval('window.AshenVow.adService === null')));
      c.ok('拒绝后标题可正常进入（scene=title/mode=title）', d.scene === 'title' && d.mode === 'title');
      c.ok('拒绝不写入任何广告请求（ads 全 0）', d.save.ads.lastRequestAt === 0 && d.save.ads.runRevives === 0);
    });

    await test('E2E-A3', 'A3 标题界面（无存档）：主按钮=踏入余烬、#btn-new-game 隐藏、无溢出、按钮在视口内（1280×720）', async (c) => {
      c.ok('无存档主按钮文案=踏入余烬', (await txt(cdp, '#btn-primary-label')) === '踏入余烬');
      c.ok('#btn-new-game 隐藏', await cdp.eval("document.getElementById('btn-new-game').classList.contains('is-hidden')"));
      const lay = await H.evalJson(cdp, `(function(){
        var el=document.getElementById('screen-title');
        var btns=Array.from(el.querySelectorAll('button')).filter(function(b){var cs=getComputedStyle(b);return cs.display!=='none'&&cs.visibility!=='hidden'&&!b.classList.contains('is-hidden');}).map(function(b){var q=b.getBoundingClientRect();return {id:b.id||b.getAttribute('data-panel')||b.className,l:Math.round(q.left),t:Math.round(q.top),r:Math.round(q.right),b:Math.round(q.bottom),w:Math.round(q.width),h:Math.round(q.height)};});
        return {sw:document.documentElement.scrollWidth, iw:innerWidth, sh:document.documentElement.scrollHeight, ih:innerHeight, btns:btns};
      })()`);
      c.ok('标题无横向溢出', lay.sw <= lay.iw + 1, { scrollWidth: lay.sw, innerWidth: lay.iw });
      c.ok('标题无纵向溢出', lay.sh <= lay.ih + 1, { scrollHeight: lay.sh, innerHeight: lay.ih });
      const out = lay.btns.filter((b) => b.l < -1 || b.r > lay.iw + 1 || b.t < -1 || b.b > lay.ih + 1);
      c.ok('标题所有可见按钮都在视口内', out.length === 0, out);
      c.ok('标题含余火殿堂/设置/隐私与广告入口', lay.btns.some((b) => b.id === 'codex') && lay.btns.some((b) => b.id === 'settings') && lay.btns.some((b) => b.id === 'privacy'), lay.btns.map((b) => b.id));
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-02-title.png'));
    });

    await test('E2E-B4a', 'B4a 新游戏/教学/真实键盘移动/真实 J 轻击命中并击杀烬骸、增长余火', async (c) => {
      await clickEl(cdp, '#btn-primary');
      await sleep(280);
      c.ok('新游戏首次出现 #panel-tutorial', await H.visibleOf(cdp, '#panel-tutorial') && (await cdp.eval("AshenVow.overlay === 'tutorial'")));
      c.ok('教学标题=余火笔记且列出键位', (await txt(cdp, '#tutorial-title')) === '余火笔记' && (await txt(cdp, '#panel-tutorial')).includes('闪避'));
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-03-tutorial.png'));
      await clickEl(cdp, '#btn-tutorial-close');
      await sleep(280);
      c.ok('点击教学按钮进入可操作状态', await cdp.eval("AshenVow.mode==='playing' && !AshenVow.overlay && AshenVow.game.paused===false && AshenVow.game.state==='playing'"));
      c.ok('教学已读写入存档', await cdp.eval('AshenVow.save.progress.tutorialSeen === true'));
      // 真实键盘 D 移动
      const x0 = await cdp.eval('AshenVow.game.player.x');
      await cdp.keyDown('KeyD');
      await sleep(420);
      await cdp.keyUp('KeyD');
      await sleep(140);
      const x1 = await cdp.eval('AshenVow.game.player.x');
      c.ok('真实键盘 D 使 x 增加（约 98px/s）', x1 > x0 + 20 && x1 < x0 + 60, { x0, x1: Math.round(x1 * 10) / 10 });
      c.ok('松开 D 后停止移动（input.down.right=false）', await cdp.eval("AshenVow.input.down.right === false || AshenVow.input.down.right === undefined"));
      // 轻击命中
      const prep = await H.prepHitTarget(cdp, { type: 'husk', index: 0, hp: 46, offset: 30 });
      c.ok('测试布置：玩家站到烬骸旁（可被轻击命中）', !prep.error && prep.hp === 46, prep);
      const hpBefore = prep.hp;
      await cdp.press('KeyJ');
      await sleep(90);
      await cdp.waitFor("window.AshenVow.game.player.state !== 'attack' && window.AshenVow.game.hitstopMs === 0", 1500, 'light1 settle').catch(() => {});
      const after1 = await H.evalJson(cdp, "({hp:window.__qaTarget.hp, dead:window.__qaTarget.dead})");
      c.ok('真实 J 轻击对烬骸造成 13~22 伤害', after1.dead || (hpBefore - after1.hp >= 13 && hpBefore - after1.hp <= 22), { before: hpBefore, after: after1 });
      // 继续 J 连击击杀
      const killRes = await H.killTargetWithLight(cdp, { maxTries: 6 });
      c.ok('真实 J 连击击杀烬骸', killRes.dead === true, killRes);
      await sleep(220);
      const prog = await H.evalJson(cdp, "({kills:AshenVow.game.progress.stats.kills, souls:AshenVow.game.progress.souls, earned:AshenVow.game.progress.stats.totalSoulsEarned, hudSouls:document.getElementById('soul-count').textContent, ach:Object.keys(AshenVow.game.progress.achievements), mode:AshenVow.mode, overlay:AshenVow.overlay, unlock:!!AshenVow.unlockActive})");
      c.ok('击杀后 kills=1 且余火 +18', prog.kills === 1 && prog.souls === 18 && prog.earned === 18, prog);
      c.ok('HUD #soul-count 显示 18', prog.hudSouls === '18', prog.hudSouls);
      c.ok('解锁成就 first_blood（无广告参与）', prog.ach.indexOf('first_blood') >= 0, prog.ach);
      c.ok('普通击杀不弹出技能解锁面板', prog.unlock === false && prog.overlay === null && prog.mode === 'playing', { overlay: prog.overlay, mode: prog.mode });
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-04-playing.png'));
      await H.waitFree(cdp, 2500).catch(() => {});
    });

    await test('E2E-B4b', 'B4b 真实键盘：空格闪避耗精力、按住 L 格挡/弹反、K 重击、H 饮药', async (c) => {
      await H.waitFree(cdp, 2500).catch(() => {});
      // 闪避
      await cdp.eval("AshenVow.game.player.stamina=100; AshenVow.game.player.hp=100;");
      const xd0 = await cdp.eval('AshenVow.game.player.x');
      await cdp.press('Space');
      await sleep(70);
      const dd = await H.evalJson(cdp, "({state:AshenVow.game.player.state, sta:AshenVow.game.player.stamina, x:AshenVow.game.player.x, facing:AshenVow.game.player.facing})");
      c.ok('空格进入闪避状态', dd.state === 'dodge', dd.state);
      c.ok('闪避消耗精力约 18', dd.sta >= 80 && dd.sta <= 84, dd.sta);
      c.ok('闪避产生位移（朝面向方向）', Math.abs(dd.x - xd0) > 5, { before: Math.round(xd0), after: Math.round(dd.x) });
      await sleep(360);
      c.ok('闪避结束回到可操作状态', await cdp.eval("['idle','run'].indexOf(AshenVow.game.player.state) >= 0"));
      // 格挡/弹反
      await H.prepHitTarget(cdp, { type: 'husk', index: 0, hp: 900, offset: 30 });
      await cdp.eval("AshenVow.game.player.stamina=100; AshenVow.game.player.hp=100; AshenVow.game.player.state='idle'; AshenVow.game.player.action=null; AshenVow.game.player.buffer=null;");
      const parries0 = await cdp.eval('AshenVow.game.progress.stats.parries');
      const parryRes = await H.parryStrike(cdp, { enemyExpr: 'window.__qaTarget', payload: { damage: 12, parryable: true, hitstun: 0.2, knockback: 0 } });
      c.ok('按住 L 进入格挡且弹反窗口内受击判定为 parried', parryRes.outcome === 'parried', parryRes);
      c.ok('弹反计数 +1 并获得反击窗口（counterTimer≈1.25）', parryRes.parries === parries0 + 1 && parryRes.counterTimer > 1, { before: parries0, after: parryRes.parries, counterTimer: parryRes.counterTimer });
      c.ok('弹反使敌人进入硬直', parryRes.enemyState === 'stagger', parryRes.enemyState);
      c.ok('弹反回复精力（不超上限 100）', parryRes.stamina === 100 && parryRes.hp === 100, { sta: parryRes.stamina, hp: parryRes.hp });
      // 弹反窗口过后继续按住 = 普通格挡（重新按住 L，等窗口过期）
      await cdp.keyDown('KeyL');
      await sleep(330);
      const blockRes = await H.evalJson(cdp, "(function(){var g=AshenVow.game;var e=window.__qaTarget;g.player.stamina=100;g.player.hp=100;var r=g.enemyStrike(e,{damage:12, sourceX:e.x, parryable:true, hitstun:0.2, knockback:0},{attackId:'qa_block', kind:'qa'});return {outcome:r.outcome, sta:g.player.stamina, hp:g.player.hp, pstate:g.player.state};})()");
      await cdp.keyUp('KeyL');
      await sleep(380);
      c.ok('超过弹反窗口的按住 L 为普通格挡（outcome=blocked）', blockRes.outcome === 'blocked', blockRes);
      c.ok('格挡消耗精力约 11 且承受少量削血（hp=98）', blockRes.sta >= 87 && blockRes.sta <= 92 && blockRes.hp === 98, blockRes);
      c.ok('松开 L 后脱离格挡', await cdp.eval("AshenVow.game.player.state !== 'guard'"), await cdp.eval("({state:AshenVow.game.player.state, down:AshenVow.input.down})"));
      await H.waitFree(cdp, 2000).catch(() => {});
      // 重击
      await cdp.eval("AshenVow.game.player.stamina=100; AshenVow.game.player.hp=100;");
      await H.prepHitTarget(cdp, { type: 'husk', index: 0, hp: 900, offset: 30 });
      const hb = await cdp.eval('window.__qaTarget.hp');
      await cdp.press('KeyK');
      await sleep(470);
      const heavy = await H.evalJson(cdp, "({hp:window.__qaTarget.hp, sta:AshenVow.game.player.stamina, state:AshenVow.game.player.state})");
      c.ok('真实 K 重击造成 ≥32 伤害', hb - heavy.hp >= 32, { before: hb, after: heavy.hp });
      c.ok('重击消耗精力 22（扣减后 76~80）', heavy.sta >= 75 && heavy.sta <= 81, heavy.sta);
      await H.waitFree(cdp, 2500).catch(() => {});
      // 饮药（先让周围敌人停手并清空场上投射物，避免第三方伤害打断饮药）
      await H.prepHitTarget(cdp, { type: 'husk', index: 0, hp: 900, offset: 30 });
      await cdp.eval("AshenVow.game.player.hp=40; AshenVow.game.player.flasks=3; AshenVow.game.player.stamina=100; AshenVow.game.player.state='idle'; AshenVow.game.player.action=null; AshenVow.game.player.buffer=null; AshenVow.game.player.invuln=0; AshenVow.game.player.hurtInvuln=0;");
      await cdp.press('KeyH');
      await sleep(820);
      const heal = await H.evalJson(cdp, "({hp:AshenVow.game.player.hp, flasks:AshenVow.game.player.flasks, used:AshenVow.game.progress.stats.flasksUsed, state:AshenVow.game.player.state})");
      c.ok('真实 H 饮药：0.5s 后回复 40 生命并消耗 1 瓶', heal.hp === 80 && heal.flasks === 2 && heal.used === 1 && heal.state === 'idle', heal);
    });

    await test('E2E-B5', 'B5 祭坛（CP2）：真实 W 交互 → 关闭不重置 → 休息保存 checkpointIndex=1/满状态/周期清零', async (c) => {
      await cdp.eval("(function(){var g=AshenVow.game; var p=g.player; p.hp=p.maxHp; p.stamina=p.maxStamina; p.x=650; p.state='idle'; p.action=null; p.buffer=null; g.enemies.list.forEach(function(e){ if(!e.dead && !e.isBoss && Math.abs(e.x-p.x)<240){ e.attackCooldown=999; e.alertCooldown=999; e.aggro=false; } }); })()");
      await cdp.waitFor("AshenVow.game.interactTarget && AshenVow.game.interactTarget.type==='bonfire' && AshenVow.game.interactTarget.index===1", 2500, 'bonfire target cp2');
      c.ok('靠近 CP2 出现交互提示（标签=断桥祭坛）', (await txt(cdp, '#interact-label')) === '断桥祭坛' && await H.visibleOf(cdp, '#interact-wrap'));
      const cycleBefore = await cdp.eval('AshenVow.game.progress.checkpointCycleId');
      await cdp.press('KeyW');
      await cdp.waitFor("AshenVow.overlay === 'bonfire'", 2500, 'bonfire panel');
      c.ok('真实 W 打开 #panel-bonfire', await H.visibleOf(cdp, '#panel-bonfire'));
      c.ok('祭坛面板标题=断桥祭坛', (await txt(cdp, '#bonfire-name')) === '断桥祭坛');
      c.ok('面板正确显示尚未设为重生点', (await txt(cdp, '#bonfire-status')).includes('尚未设为重生点'));
      c.ok('#btn-rest 文案含「休息」与「回满状态并保存」', (await txt(cdp, '#btn-rest')).includes('休息') && (await txt(cdp, '#btn-rest')).includes('回满状态并保存'));
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-05-bonfire.png'));
      await clickEl(cdp, '#btn-bonfire-close');
      await sleep(240);
      let d = await H.state(cdp);
      c.ok('不点休息关闭面板：checkpointIndex / cycleId / rests / 余火均不变', d.save.progress.checkpointIndex === 0 && d.save.progress.checkpointCycleId === cycleBefore && d.save.progress.stats.rests === 0 && d.save.progress.souls === 18 && d.overlay === null, { cp: d.save.progress.checkpointIndex, cycle: d.save.progress.checkpointCycleId, rests: d.save.progress.stats.rests });
      c.ok('关闭面板后恢复实时可操作（未暂停）', d.mode === 'playing' && d.game.paused === false && await cdp.eval("['idle','run'].indexOf(AshenVow.game.player.state) >= 0"));
      await cdp.press('KeyW');
      await cdp.waitFor("AshenVow.overlay === 'bonfire'", 2500, 'bonfire panel 2');
      await clickEl(cdp, '#btn-rest');
      await sleep(340);
      d = await H.state(cdp);
      c.ok('点击 #btn-rest 后关闭面板并回到游戏', d.mode === 'playing' && d.overlay === null && !(await H.visibleOf(cdp, '#panel-bonfire')));
      c.ok('休息后 checkpointIndex=1', d.save.progress.checkpointIndex === 1, d.save.progress.checkpointIndex);
      c.ok('休息后 ads.checkpointCycleRevives=0 且 bossReviveUsed=0', d.save.ads.checkpointCycleRevives === 0 && d.save.ads.bossReviveUsed === 0, d.save.ads);
      c.ok('休息后 checkpointCycleId 递增（开启新祭坛周期）', d.save.progress.checkpointCycleId > cycleBefore, { before: cycleBefore, after: d.save.progress.checkpointCycleId });
      const p = await H.evalJson(cdp, "({x:AshenVow.game.player.x, hp:AshenVow.game.player.hp, maxHp:AshenVow.game.player.maxHp, sta:AshenVow.game.player.stamina, flasks:AshenVow.game.player.flasks, rests:AshenVow.game.progress.stats.rests, souls:AshenVow.game.progress.souls, ach:Object.keys(AshenVow.game.progress.achievements), cycle:AshenVow.save.progress.checkpointCycleId})");
      c.ok('休息后玩家在 CP2 重生点满状态（x=678, hp 满, 精力 100, 药瓶 3）', H.near(p.x, 678, 1.5) && p.hp === p.maxHp && p.sta === 100 && p.flasks === 3, p);
      c.ok('休息后 stats.rests=1 且余火 18 未丢失', p.rests === 1 && p.souls === 18, { rests: p.rests, souls: p.souls });
      c.ok('休息解锁成就 first_rest', p.ach.indexOf('first_rest') >= 0, p.ach);
      const saved = await H.saveLocal(cdp);
      c.ok('休息后进度已写入 localStorage（ashen_vow_save_v1）', !!saved && saved.progress.checkpointIndex === 1 && saved.progress.stats.rests === 1 && saved.ads.checkpointCycleRevives === 0, saved && { cp: saved.progress.checkpointIndex, rests: saved.progress.stats.rests });
      S.s1AfterRest = { cycleId: p.cycle };
    });

    await test('E2E-C17a', 'C17a 拒绝同意后死亡：复活/守护按钮禁用并说明未开启广告，无广告覆盖层，可放弃回祭坛且无惩罚', async (c) => {
      await H.installArmObserver(cdp);
      const setup = await H.dieByRealEnemyAttack(cdp);
      c.ok('测试布置：低血量玩家贴近烬骸，由真实敌人挥砍击杀', !setup.error, setup);
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      const s = await readReviveState(cdp);
      const arm = await H.readArmObserver(cdp);
      c.ok('死亡弹窗可见且标题=余火已熄', s.deathVisible && s.deathTitle === '余火已熄');
      c.ok('#btn-revive 禁用', s.reviveDisabled === true);
      c.ok('#revive-reason 说明未开启广告', s.reviveReason.includes('未开启广告'), s.reviveReason);
      c.ok('data-reason=no_consent', s.reviveReasonCode === 'no_consent', s.reviveReasonCode);
      c.ok('#btn-drop-protect 可见（携带 18 余火）但禁用并说明未开启广告', s.dropHidden === false && s.dropDisabled === true && s.dropReason.includes('未开启广告'), { hidden: s.dropHidden, disabled: s.dropDisabled, reason: s.dropReason });
      c.ok('adProvider=none 且无 Mock 广告覆盖层、adBusy=false', s.adProvider === 'none' && !s.mockOverlay && s.adBusy === false, { provider: s.adProvider, mockOverlay: s.mockOverlay });
      c.ok('死亡弹窗出现瞬间按钮处于防误触禁用状态', arm && arm.disabledAtDeath === true, arm && { disabledAtDeath: arm.disabledAtDeath });
      c.ok('死亡结算页正常（fsm=OFFER_REVIVE，携带余火 18）', s.fsm === 'OFFER_REVIVE' && s.deathSouls === '18 余火', { fsm: s.fsm, deathSouls: s.deathSouls });
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-10-death-declined.png'));
      // 尝试真实点击禁用按钮 -> 不应有任何反应
      await clickEl(cdp, '#btn-revive').catch(() => {});
      await sleep(180);
      let s2 = await readReviveState(cdp);
      c.ok('点击禁用的复活按钮不会触发广告/复活', s2.mode === 'dead' && !s2.mockOverlay && s2.adBusy === false && s2.ads.lastRequestAt === 0);
      const eventsBefore = await H.analyticsEventNames(cdp);
      c.ok('拒绝广告路线未产生任何广告点击/请求埋点', eventsBefore.indexOf('ad_click') < 0 && eventsBefore.indexOf('ad_request') < 0, eventsBefore);
      // 放弃回祭坛
      await clickEl(cdp, '#btn-give-up');
      await sleep(320);
      const after = await H.evalJson(cdp, "({mode:AshenVow.mode, x:AshenVow.game.player.x, hp:AshenVow.game.player.hp, maxHp:AshenVow.game.player.maxHp, sta:AshenVow.game.player.stamina, flasks:AshenVow.game.player.flasks, souls:AshenVow.game.progress.souls, corpse:AshenVow.game.progress.corpse, cp:AshenVow.game.progress.checkpointIndex, ads:AshenVow.game.ads, stats:AshenVow.game.progress.stats, earned:AshenVow.game.progress.stats.totalSoulsEarned, kills:AshenVow.game.progress.stats.kills})");
      c.ok('点击 #btn-give-up 回到 CP2 祭坛', after.mode === 'playing' && after.cp === 1 && H.near(after.x, 678, 1.5), { mode: after.mode, cp: after.cp, x: after.x });
      c.ok('回祭坛后满状态（hp/精力/药瓶）', after.hp === after.maxHp && after.sta === 100 && after.flasks === 3, { hp: after.hp, sta: after.sta, flasks: after.flasks });
      c.ok('携带余火变为余火堆留在死亡处，progress.souls=0', !!after.corpse && after.corpse.souls === 18 && after.souls === 0 && after.corpse.x >= 28, { corpse: after.corpse, souls: after.souls });
      c.ok('不看广告无额外资源惩罚（totalSoulsEarned 仍 18、kills 仍 1）', after.earned === 18 && after.kills === 1, { earned: after.earned, kills: after.kills });
      c.ok('未产生任何广告请求/复活计数', after.ads.lastRequestAt === 0 && after.ads.runRevives === 0 && after.ads.checkpointCycleRevives === 0 && after.ads.bossReviveUsed === 0, after.ads);
      c.ok('放弃后推进到新检查点周期之外无副作用（checkpointIndex=1, cycleId 保持）', after.cp === 1);
      const saveAfterDeclined = await H.saveLocal(cdp);
      c.ok('死亡/回祭坛进度已保存到 localStorage', !!(saveAfterDeclined && saveAfterDeclined.progress && saveAfterDeclined.progress.corpse), saveAfterDeclined && { corpse: saveAfterDeclined.progress.corpse, cp: saveAfterDeclined.progress.checkpointIndex });
      S.s1DeclinedDeath = { deathX: arm && arm.tDead ? await cdp.eval('(AshenVow.game.progress.corpse||{}).x') : null, corpse: after.corpse };
      S.s1RestCycle = S.s1AfterRest.cycleId;
      await H.waitFree(cdp, 2000).catch(() => {});
      await sleep(150);
    });

    await test('E2E-B6', 'B6 余火殿堂 #btn-codex-hud：四 tab 切换、已解锁/未解锁展示、碑文、Esc 关闭恢复游戏、无「看广告解锁」文案', async (c) => {
      await clickEl(cdp, '#btn-codex-hud');
      await cdp.waitFor("AshenVow.overlay === 'codex'", 2500, 'codex open');
      c.ok('点击 HUD 殿堂按钮打开 #panel-codex 且游戏暂停', await H.visibleOf(cdp, '#panel-codex') && (await cdp.eval('AshenVow.game.paused === true')) && (await cdp.eval("AshenVow.mode === 'paused'")));
      const tabs = await H.evalJson(cdp, "Array.from(document.querySelectorAll('#codex-tabs [data-tab]')).map(function(b){return {tab:b.getAttribute('data-tab'), text:b.textContent.trim()};})");
      c.ok('四个 tab 齐全：主动技能/余火印记/成就/余火碑文', tabs.length === 4 && tabs.map((t) => t.tab).join(',') === 'skills,passives,achievements,lore', tabs);
      // 技能 tab
      let codex = await H.evalJson(cdp, "({cards:Array.from(document.querySelectorAll('#codex-body .codex-card')).map(function(el){return {cls:el.className, name:(el.querySelector('.codex-name')||{}).textContent, state:(el.querySelector('.codex-state')||{}).textContent, cond:(el.querySelector('.codex-condition')||{}).textContent};})})");
      c.ok('主动技能 tab：4 张卡，1 已觉醒（余烬斩）+ 3 未觉醒', codex.cards.length === 4 && codex.cards.filter((x) => x.cls.includes('is-unlocked')).length === 1 && codex.cards.filter((x) => x.cls.includes('is-locked')).length === 3, codex.cards.map((x) => x.name + ':' + x.state));
      c.ok('未觉醒技能展示解锁条件（仅游戏内来源）', codex.cards.filter((x) => x.state === '未觉醒').every((x) => x.cond.includes('解锁条件：') && !x.cond.includes('广告')), codex.cards.filter((x) => x.state === '未觉醒').map((x) => x.cond));
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-06-codex-skills.png'));
      // 被动 tab
      await clickEl(cdp, '#codex-tabs [data-tab="passives"]');
      await sleep(120);
      const pass = await H.evalJson(cdp, "({cards:Array.from(document.querySelectorAll('#codex-body .codex-card')).map(function(el){return {name:(el.querySelector('.codex-name')||{}).textContent, state:(el.querySelector('.codex-state')||{}).textContent, cond:(el.querySelector('.codex-condition')||{}).textContent};}), challenge:(document.querySelector('#codex-body .challenge-row')||{}).textContent||''})");
      c.ok('余火印记 tab：3 张未解锁被动 + 逆火试炼进度 0 / 2', pass.cards.length === 3 && pass.cards.every((x) => x.state === '未觉醒') && pass.challenge.includes('逆火试炼') && pass.challenge.includes('0 / 2'), { cards: pass.cards.map((x) => x.name), challenge: pass.challenge });
      // 成就 tab
      await clickEl(cdp, '#codex-tabs [data-tab="achievements"]');
      await sleep(120);
      const ach = await H.evalJson(cdp, "Array.from(document.querySelectorAll('#codex-body .ach-row')).map(function(el){return {cls:el.className, name:(el.querySelector('.ach-name')||{}).textContent, prog:(el.querySelector('.ach-progress b')||{}).textContent};})");
      c.ok('成就 tab：9 条成就，first_blood/first_rest 已达成', ach.length === 9 && ach.filter((x) => x.cls.includes('is-unlocked')).length === 2 && ach.some((x) => x.name.includes('first_blood')) && ach.some((x) => x.name.includes('first_rest')), ach.map((x) => x.name.split(' ')[0] + ':' + x.prog));
      c.ok('成就进度展示数值（1/1 等）', ach.every((x) => /\d+\s*\/\s*\d+/.test(String(x.prog || ''))), ach.map((x) => x.prog));
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-07-codex-achievements.png'));
      // 碑文 tab
      await clickEl(cdp, '#codex-tabs [data-tab="lore"]');
      await sleep(120);
      const lore = await H.evalJson(cdp, "Array.from(document.querySelectorAll('#codex-body .lore-row')).map(function(el){return {cls:el.className, title:(el.querySelector('h4')||{}).textContent};})");
      c.ok('余火碑文 tab：3 处碑文均未解锁并显示占位', lore.length === 3 && lore.every((x) => x.cls.includes('is-locked') && x.title === '未发现的余火碑文'), lore);
      // 文案合规
      const panelText = await txt(cdp, '#panel-codex');
      c.ok('殿堂文案：技能/被动只来自游戏内，广告不出售永久技能或数值', panelText.includes('广告不出售永久技能或数值') && panelText.includes('所有技能与被动只通过游戏内'), panelText.slice(-140));
      c.ok('殿堂无「看广告解锁技能」类文案', !/看广告解锁|广告解锁技能|观看广告解锁/.test(panelText));
      // Esc 关闭
      await cdp.press('Escape');
      await sleep(250);
      const d = await H.state(cdp);
      c.ok('Esc 关闭殿堂并恢复游戏', d.overlay === null && d.mode === 'playing' && d.game.paused === false && !(await H.visibleOf(cdp, '#panel-codex')));
    });

    await test('E2E-B7', 'B7 暂停（Esc/#btn-pause/P）、设置音效/震动/ad-mode 可改并写入存档、关闭后恢复', async (c) => {
      // Esc 暂停
      await cdp.press('Escape');
      await cdp.waitFor("AshenVow.overlay === 'pause'", 2000, 'pause overlay');
      c.ok('Esc 打开 #screen-pause 并暂停', await H.visibleOf(cdp, '#screen-pause') && await cdp.eval("AshenVow.mode === 'paused' && AshenVow.game.paused === true"));
      await clickEl(cdp, '#btn-pause-settings');
      await cdp.waitFor("AshenVow.overlay === 'settings'", 2000, 'settings overlay');
      c.ok('暂停 → 设置：打开 #panel-settings', await H.visibleOf(cdp, '#panel-settings'));
      c.ok('设置面板含音效/震动开关与本地广告模拟选择', await cdp.eval("!!document.getElementById('setting-sound') && !!document.getElementById('setting-haptics') && !!document.getElementById('setting-ad-mode')"));
      // 音效开关（真实点击 switch-ui，label 会切换 checkbox 并触发 change）
      const sound0 = await cdp.eval('AshenVow.save.settings.sound');
      await clickEl(cdp, '#setting-sound ~ .switch-ui');
      await sleep(150);
      let st = await H.state(cdp);
      c.ok('点击音效开关：save.settings.sound 取反', st.save.settings.sound === !sound0, { before: sound0, after: st.save.settings.sound });
      c.ok('音效开关同步到音频系统与按钮状态', (await cdp.eval('AshenVow.audio.enabled')) === st.save.settings.sound && (await txt(cdp, '#btn-sound')) === (st.save.settings.sound ? '♪' : '静'), { audioEnabled: await cdp.eval('AshenVow.audio.enabled'), btn: await txt(cdp, '#btn-sound') });
      // 震动开关
      const hap0 = await cdp.eval('AshenVow.save.settings.haptics');
      await clickEl(cdp, '#setting-haptics ~ .switch-ui');
      await sleep(150);
      st = await H.state(cdp);
      c.ok('点击震动开关：save.settings.haptics 取反', st.save.settings.haptics === !hap0, { before: hap0, after: st.save.settings.haptics });
      // ad 模式
      const modeRes = await H.setAdModeViaUi(cdp, 'fail');
      c.ok('#setting-ad-mode 改为 fail 写入存档（declined 路线尚无广告服务，service=null 属预期）', modeRes.saved === 'fail' && (modeRes.service === null || modeRes.service === 'fail'), modeRes);
      await sleep(120);
      let saved = await H.saveLocal(cdp);
      c.ok('设置变更已写入 localStorage（sound/haptics/adSimMode）', saved && saved.settings.sound === st.save.settings.sound && saved.settings.haptics === st.save.settings.haptics && saved.settings.adSimMode === 'fail', saved && saved.settings);
      const modeBack = await H.setAdModeViaUi(cdp, 'complete');
      c.ok('#setting-ad-mode 改回 complete 生效', modeBack.saved === 'complete' && (modeBack.service === null || modeBack.service === 'complete'), modeBack);
      // 恢复音效为开启，保留 haptics=false 供后续刷新持久化断言
      if (st.save.settings.sound === false) { await clickEl(cdp, '#setting-sound ~ .switch-ui'); await sleep(150); }
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-09-settings.png'));
      await clickEl(cdp, '#btn-settings-close');
      await sleep(250);
      let d = await H.state(cdp);
      c.ok('设置「完成」关闭面板后恢复游戏（overlay=null, mode=playing, 未暂停）', d.overlay === null && d.mode === 'playing' && d.game.paused === false && !(await H.visibleOf(cdp, '#panel-settings')));
      // HUD #btn-pause 按钮
      await clickEl(cdp, '#btn-pause');
      await cdp.waitFor("AshenVow.overlay === 'pause'", 2000, 'pause via btn');
      c.ok('#btn-pause 按钮打开暂停', await H.visibleOf(cdp, '#screen-pause'));
      await clickEl(cdp, '#btn-resume');
      await sleep(220);
      c.ok('#btn-resume 关闭暂停恢复游戏', await H.evalJson(cdp, "({overlay:AshenVow.overlay, mode:AshenVow.mode, paused:AshenVow.game.paused})").then((x) => x.overlay === null && x.mode === 'playing' && x.paused === false));
      // P 键切换暂停
      await cdp.press('KeyP'); await sleep(200);
      c.ok('P 键暂停', await cdp.eval("AshenVow.overlay === 'pause'"));
      await cdp.press('KeyP'); await sleep(220);
      c.ok('P 键再次按下恢复', await cdp.eval("AshenVow.overlay === null && AshenVow.mode === 'playing'"));
      S.s1Settings = { sound: true, haptics: false };
      await H.waitFree(cdp, 2000).catch(() => {});
    });

    await test('E2E-B8a', 'B8a 本地存档：刷新页面 → 标题「继续旅程」/#btn-new-game，回到 CP2 并保留余火堆/成就/统计/设置', async (c) => {
      const before = await H.saveLocal(cdp);
      c.ok('刷新前 localStorage 存在 ashen_vow_save_v1', !!before && before.progress.checkpointIndex === 1, before && { cp: before.progress.checkpointIndex });
      const reloadMs = await H.reload(cdp, { clearStorage: false });
      c.note('刷新到 __ASHEN_READY__ 耗时 ms', reloadMs);
      c.ok('刷新后无页面异常/console error', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { pageErrors: cdp.pageErrors.slice(0, 2), consoleErrors: cdp.consoleErrors.slice(0, 2) });
      let d = await H.state(cdp);
      c.ok('刷新后不弹同意窗（consent=declined 已持久化）', d.consentOpen === false && d.save.consent === 'declined' && d.scene === 'title');
      c.ok('有存档时主按钮=继续旅程', (await txt(cdp, '#btn-primary-label')) === '继续旅程', await txt(cdp, '#btn-primary-label'));
      c.ok('#btn-new-game 在有存档时可见', !(await cdp.eval("document.getElementById('btn-new-game').classList.contains('is-hidden')")));
      const sub = await txt(cdp, '#btn-primary-sub');
      c.ok('主按钮副标题展示检查点/周目/余火', sub.includes('断桥祭坛') && sub.includes('第 1 周目'), sub);
      c.ok('save-summary 展示技能/成就进度', (await txt(cdp, '#save-summary')).includes('1 / 4') && (await txt(cdp, '#save-summary')).includes('成就'), await txt(cdp, '#save-summary'));
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-19-title-continue.png'));
      await clickEl(cdp, '#btn-primary');
      await sleep(320);
      d = await H.state(cdp);
      c.ok('点击继续旅程直接进入游戏（教学已读，不重复弹出）', d.scene === 'game' && d.mode === 'playing' && d.overlay === null && d.save.progress.tutorialSeen === true);
      const after = await H.evalJson(cdp, "({x:AshenVow.game.player.x, cp:AshenVow.game.progress.checkpointIndex, souls:AshenVow.game.progress.souls, corpse:AshenVow.game.progress.corpse, stats:AshenVow.game.progress.stats, ach:Object.keys(AshenVow.game.progress.achievements), skills:AshenVow.game.progress.unlockedSkills.slice(), haptics:AshenVow.save.settings.haptics, sound:AshenVow.save.settings.sound, ads:AshenVow.game.ads})");
      c.ok('继续旅程回到对应检查点 CP2 重生点（x=678）', after.cp === 1 && H.near(after.x, 678, 1.5), { cp: after.cp, x: after.x });
      c.ok('保留余火堆（死亡处的 18 余火）与余火/统计', !!after.corpse && after.corpse.souls === 18 && after.souls === 0 && after.stats.kills === 1 && after.stats.deaths === 1 && after.stats.rests === 1, { corpse: after.corpse, stats: after.stats });
      c.ok('保留成就（first_blood/first_rest）与技能（ember_slash）', after.ach.indexOf('first_blood') >= 0 && after.ach.indexOf('first_rest') >= 0 && after.skills.length === 1 && after.skills[0] === 'ember_slash', { ach: after.ach, skills: after.skills });
      c.ok('保留设置（sound=true, haptics=false）', after.sound === true && after.haptics === false, { sound: after.sound, haptics: after.haptics });
      c.ok('刷新后无异常/console error', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0);
      await H.waitFree(cdp, 2000).catch(() => {});
    });

    await test('E2E-B8b', 'B8b 清档：#btn-clear-save 经确认取消/确认 → 清 localStorage 并回到首次同意流程', async (c) => {
      await cdp.press('Escape'); await sleep(250);
      await cdp.waitFor("AshenVow.overlay === 'pause'", 2000, 'pause');
      await clickEl(cdp, '#btn-pause-settings');
      await cdp.waitFor("AshenVow.overlay === 'settings'", 2000, 'settings');
      await clickEl(cdp, '#btn-clear-save');
      await cdp.waitFor("AshenVow.confirmOpen === true", 2000, 'confirm');
      c.ok('点击 #btn-clear-save 打开确认弹窗', await H.visibleOf(cdp, '#modal-confirm') && (await txt(cdp, '#confirm-title')) === '清除本地存档？');
      c.ok('确认文案说明会清除进度/技能/成就/广告计数/埋点并回到首次同意', (await txt(cdp, '#confirm-text')).includes('广告计数') && (await txt(cdp, '#confirm-text')).includes('重新选择隐私与广告同意'));
      await clickEl(cdp, '#btn-confirm-cancel');
      await sleep(200);
      c.ok('取消确认：弹窗关闭、存档仍在', await cdp.eval("AshenVow.confirmOpen === false") && !!(await H.saveLocal(cdp)));
      await clickEl(cdp, '#btn-clear-save');
      await cdp.waitFor("AshenVow.confirmOpen === true", 2000, 'confirm 2');
      await clickEl(cdp, '#btn-confirm-ok');
      await sleep(350);
      const d = await H.state(cdp);
      c.ok('确认清除后回到首次同意流程（consentOpen=true 且弹窗可见）', d.consentOpen === true && await H.visibleOf(cdp, '#modal-consent') && d.scene === 'title' && d.mode === 'title');
      c.ok('清档后 save.consent=null / 进度未开始', d.save.consent === null && d.save.progress.started === false);
      c.ok('清档后 localStorage 存档键被删除', (await H.saveLocal(cdp)) === null);
      c.ok('清档后标题回到「踏入余烬」且隐藏 #btn-new-game', (await txt(cdp, '#btn-primary-label')) === '踏入余烬' && await cdp.eval("document.getElementById('btn-new-game').classList.contains('is-hidden')"));
      // 重新同意（granted）→ 为 C 段广告测试做准备
      await clickEl(cdp, '#btn-consent-yes');
      await sleep(240);
      const d2 = await H.state(cdp);
      c.ok('重新选择同意：consent=granted 且 adProvider=mock', d2.save.consent === 'granted' && d2.adProvider === 'mock' && d2.consentOpen === false, { consent: d2.save.consent, provider: d2.adProvider });
      c.ok('重新同意后 mock 广告服务可用', await cdp.eval("!!AshenVow.adService && AshenVow.adService.isAvailable('revive') === true"));
    });

    /* ---------------- C 段：激励广告（granted 路线） ---------------- */
    await test('E2E-C10', 'C10 死亡弹窗文案与防误触：余火已熄/观看广告复活/放弃并回祭坛、瞬时禁用 ~450ms、焦点不在广告按钮、无自动播放', async (c) => {
      await H.enterGame(cdp, 'granted'); // 已在同意后：点击 踏入余烬 → 教学 → 关闭；新 journey 计数为 0
      await H.backdateCooldown(cdp, 181000);
      const lastReqBefore = await cdp.eval('AshenVow.game.ads.lastRequestAt');
      // 先击杀一只烬骸获得 18 余火（此前清档，故为 0）
      const kill1 = await H.killEnemyType(cdp, { type: 'husk', index: 0, hp: 10 });
      c.ok('测试布置：真实 J 击杀烬骸获得 18 余火', kill1.dead && kill1.souls === 18 && kill1.kills === 1, { dead: kill1.dead, souls: kill1.souls, kills: kill1.kills });
      await H.waitFree(cdp, 2500).catch(() => {});
      // 真实敌人攻击致死
      await H.installArmObserver(cdp);
      const setup = await H.dieByRealEnemyAttack(cdp);
      c.ok('测试布置：低血量玩家贴近烬骸，由真实敌人挥砍击杀', !setup.error, setup);
      await H.waitDead(cdp);
      const arm0 = await H.readArmObserver(cdp);
      c.ok('死亡弹窗出现瞬间 #btn-revive 处于禁用（防误触）', arm0 && arm0.disabledAtDeath === true, arm0);
      c.ok('死亡弹窗出现瞬间无自动广告覆盖层、adBusy=false', arm0 && arm0.overlayAtDeath === false && arm0.adBusyAtDeath === false, arm0);
      const instant = await readReviveState(cdp);
      c.ok('死亡弹窗 instant：标题「余火已熄」', instant.deathTitle === '余火已熄' && instant.deathVisible);
      c.ok('按钮文案：#btn-revive 含「观看广告复活」', (await txt(cdp, '#btn-revive')).includes('观看广告复活'), await txt(cdp, '#btn-revive'));
      c.ok('按钮文案：#btn-give-up 为「放弃并回祭坛」', (await txt(cdp, '#btn-give-up')).includes('放弃并回祭坛'), await txt(cdp, '#btn-give-up'));
      c.ok('按钮文案：#btn-drop-protect 含「观看广告 · 守护余火」（携带 18 余火）', (await txt(cdp, '#btn-drop-protect')).includes('观看广告 · 守护余火') && instant.dropHidden === false);
      c.ok('无自动播放/强制倒计时：deathArmed=false 且 mode=dead、mock 覆盖层不存在', instant.deathArmed === false && instant.mode === 'dead' && !instant.mockOverlay && instant.ads.runRevives === 0);
      c.ok('死亡瞬间默认焦点不在广告按钮上', arm0 && arm0.focusAtDeath !== 'btn-revive' && arm0.focusAtDeath !== 'btn-drop-protect', arm0 && arm0.focusAtDeath);
      await H.waitArmed(cdp);
      const arm = await H.readArmObserver(cdp);
      const armMeasured = arm.tArmed - arm.tDead;
      const armFromEvent = arm.armedAt - arm.armAt;
      c.ok('防误触禁用时长约 450ms（实测 380~650ms）', armMeasured >= 380 && armMeasured <= 650, { measuredMs: Math.round(armMeasured), fromDeathEventMs: Math.round(armFromEvent) });
      c.note('arming 实测（首次检测到 dead → deathArmed）ms', Math.round(armMeasured));
      c.note('arming 实测（onDeath 事件 + 450ms 计划值）Δ ms', Math.round(armFromEvent));
      const armed = await readReviveState(cdp);
      c.ok('约 450ms 后 #btn-revive 可点（enabled）', armed.reviveDisabled === false && armed.eligibility.ok === true, { disabled: armed.reviveDisabled, eligibility: armed.eligibility });
      c.ok('死亡页展示携带余火 18 与 0 / 2 旅程复活计数', armed.deathSouls === '18 余火' && armed.deathRevives === '0 / 2', { souls: armed.deathSouls, revives: armed.deathRevives });
      c.ok('死亡时余火已落盘为余火堆且 progress.souls=0', armed.corpse && armed.corpse.souls === 18 && armed.souls === 0, { corpse: armed.corpse, souls: armed.souls });
      c.ok('死亡页出现时未发起任何广告请求（lastRequestAt 保持测试前回拨值，计数全 0）', armed.ads.lastRequestAt === lastReqBefore && armed.ads.runRevives === 0 && armed.ads.checkpointCycleRevives === 0, { before: lastReqBefore, ads: armed.ads });
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-11-death-armed.png'));
      S.s1Death1 = { x: armed.pendingDeath.x, corpse: armed.corpse, deathX: armed.pendingDeath.x };
      // 放弃，构造旧余火堆
      await clickEl(cdp, '#btn-give-up');
      await sleep(320);
      const after = await H.evalJson(cdp, "({mode:AshenVow.mode, x:AshenVow.game.player.x, cp:AshenVow.game.progress.checkpointIndex, corpse:AshenVow.game.progress.corpse, souls:AshenVow.game.progress.souls, hp:AshenVow.game.player.hp, maxHp:AshenVow.game.player.maxHp, ads:AshenVow.game.ads})");
      c.ok('放弃回祭坛：CP0 满状态，旧余火堆留在死亡处（18）', after.mode === 'playing' && after.cp === 0 && H.near(after.x, 112, 1.5) && after.hp === after.maxHp && after.corpse && after.corpse.souls === 18 && H.near(after.corpse.x, S.s1Death1.x, 0.8), { x: after.x, corpse: after.corpse, deathX: S.s1Death1.x });
      S.s1OldCorpse = after.corpse;
      await H.waitFree(cdp, 2000).catch(() => {});
    });

    await test('E2E-C11', 'C11 复活成功（完整观看）：Mock 覆盖层/倒计时/领取 → HP=50%maxHp、精力满、1.5s 无敌、原位、次数+1、余火与旧余火堆恢复', async (c) => {
      await H.backdateCooldown(cdp, 181000);
      // 再击杀一只烬骸获得携带余火 18
      const kill2 = await H.killEnemyType(cdp, { type: 'husk', index: 0, hp: 10 });
      c.ok('测试布置：再真实击杀一只烬骸，携带余火 18', kill2.dead && kill2.souls === 18, { dead: kill2.dead, souls: kill2.souls });
      await H.waitFree(cdp, 2500).catch(() => {});
      const oldCorpse = S.s1OldCorpse;
      await H.installArmObserver(cdp);
      const dying = await H.dieByStrike(cdp, { x: 900 });
      c.ok('测试布置：在 x=900 死亡（保留旧余火堆）', !dying.error, dying);
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      const dead = await readReviveState(cdp);
      c.ok('死亡时保存 oldCorpse 并在死亡处生成新余火堆（18）', dead.pendingDeath && dead.pendingDeath.carriedSouls === 18 && dead.pendingDeath.oldCorpse && H.near(dead.pendingDeath.oldCorpse.x, oldCorpse.x, 0.8) && dead.corpse && H.near(dead.corpse.x, 900, 0.8) && dead.corpse.souls === 18, { pd: dead.pendingDeath, corpse: dead.corpse });
      c.ok('复活按钮可用（首次请求、无冷却）', dead.reviveDisabled === false && dead.eligibility.ok === true, dead.eligibility);
      // 点击复活 → Mock 广告
      const tClick = Date.now();
      const overlay = await H.openMockAd(cdp, '#btn-revive');
      c.note('点击复活到 Mock 覆盖层出现 ms', Date.now() - tClick);
      c.ok('点击 #btn-revive 出现 [data-testid="mock-ad-overlay"]', overlay.overlay === true);
      c.ok('Mock 覆盖层含「本地测试广告 · 非真实广告」', overlay.ribbon === '本地测试广告 · 非真实广告', overlay.ribbon);
      c.ok('覆盖层标题=观看广告复活，倒计时文案存在', overlay.title === '观看广告复活' && /广告还剩 \d+ 秒/.test(overlay.countdown || ''), overlay);
      c.ok('倒计时期间 reward 按钮禁用（不自动发奖）', overlay.rewardDisabled === true, { rewardDisabled: overlay.rewardDisabled, rewardText: overlay.rewardText });
      c.ok('广告播放中：adBusy=true、死亡页隐藏、仍不是 playing', overlay.adBusy === true && overlay.deathHidden === true && overlay.mode === 'dead', overlay);
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-13-mock-ad.png'));
      await H.waitRewardEnabled(cdp);
      const waited = Date.now() - tClick;
      c.ok('Mock 倒计时约 3s（2500~4500ms）', waited >= 2500 && waited <= 4500, waited);
      c.note('点击→reward 可点 实测 ms', waited);
      const mid = await readReviveState(cdp);
      c.ok('点击领取前仍未复活/仍持有 pendingDeath', mid.mode === 'dead' && mid.pendingDeath && mid.ads.runRevives === 0 && mid.stats.adRevives === 0, { mode: mid.mode, runRevives: mid.ads.runRevives, adRevives: mid.stats.adRevives });
      await H.clickReward(cdp);
      const r = await readReviveState(cdp);
      c.ok('点击领取奖励后回到游戏（mode=playing, death 隐藏, fsm=ALIVE）', r.mode === 'playing' && r.deathVisible === false && r.fsm === 'ALIVE' && r.overlay === null, { mode: r.mode, fsm: r.fsm, deathVisible: r.deathVisible });
      c.ok('HP = ceil(maxHp×0.5) = 50（maxHp 100）', r.hp === Math.ceil(r.maxHp * 0.5) && r.hp === 50 && r.maxHp === 100, { hp: r.hp, maxHp: r.maxHp });
      c.ok('精力回满 100', r.stamina >= 99, r.stamina);
      const invSnap = await H.evalJson(cdp, "({reviveInvuln:AshenVow.game.player.reviveInvuln, invuln:AshenVow.game.player.invuln, snapshotInvuln:AshenVow.game.getSnapshot().player.invuln})");
      c.ok('复活后 1.5s 无敌（reviveInvuln 在 1.2~1.5，快照 invuln=max(invuln,reviveInvuln)≈1.5）', r.reviveInvuln > 1.2 && r.reviveInvuln <= 1.5 && invSnap.snapshotInvuln > 1.2 && invSnap.snapshotInvuln <= 1.5, invSnap);
      c.note('复活瞬间 reviveInvuln(s)', Math.round(r.reviveInvuln * 1000) / 1000);
      c.ok('位置为死亡处 x=900（未回祭坛）', H.near(r.x, 900, 1.2), { x: r.x });
      c.ok('stats.adRevives +1；ads.runRevives +1；checkpointCycleRevives +1', r.stats.adRevives === 1 && r.ads.runRevives === 1 && r.ads.checkpointCycleRevives === 1, { adRevives: r.stats.adRevives, ads: r.ads });
      c.ok('ads.lastRequestAt > 0 且不晚于当前时间', r.ads.lastRequestAt > 0 && r.ads.lastRequestAt <= Date.now() + 1000, r.ads.lastRequestAt);
      c.ok('死亡掉落的余火全额恢复（progress.souls=18）', r.souls === 18, r.souls);
      c.ok('corpse 回到旧余火堆（旧堆保留，新堆不生效）', r.corpse && H.near(r.corpse.x, oldCorpse.x, 0.8) && r.corpse.souls === oldCorpse.souls, { corpse: r.corpse, old: oldCorpse });
      c.ok('pendingDeath 清空', r.pendingDeath === null);
      const saved = await H.saveLocal(cdp);
      c.ok('复活结果写入 localStorage（souls=18, corpse=旧堆, ads.runRevives=1）', saved && saved.progress.souls === 18 && saved.progress.corpse && H.near(saved.progress.corpse.x, oldCorpse.x, 0.8) && saved.ads.runRevives === 1 && saved.progress.stats.adRevives === 1, saved && { souls: saved.progress.souls, corpse: saved.progress.corpse, ads: saved.ads });
      // 埋点与成功率
      const an = await H.analyticsSummary(cdp);
      c.ok('埋点：revive 漏斗 requests=1 / completes=1 / successes=1 / clicks=1', an.revive.requests === 1 && an.revive.completes === 1 && an.revive.successes === 1 && an.revive.clicks === 1, an.revive);
      c.ok('1 次成功复活后「复活成功率（按请求）」=100%', an.revive.successRateByRequest === 100, an.revive.successRateByRequest);
      const evs = await H.analyticsEventNames(cdp);
      c.ok('埋点事件名齐全：ad_offer_show/ad_click/ad_request/ad_complete/ad_reward_granted/revive_success', ['ad_offer_show', 'ad_click', 'ad_request', 'ad_complete', 'ad_reward_granted', 'revive_success'].every((n) => evs.indexOf(n) >= 0), evs.filter((x) => x.startsWith('ad_') || x.startsWith('revive') || x.startsWith('drop')));
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-14-revive-success.png'));
      S.s1AfterRevive = { oldCorpse, ads: r.ads, stats: r.stats };
      await sleep(200);
    });

    await test('E2E-C11b', 'C11b 同一祭坛周期立刻再死：复活按钮禁用（冷却/周期原因）；放弃不重置周期；休息后重置周期可再复活且 runRevives=2', async (c) => {
      // 立刻再死（未回拨冷却）
      await H.installArmObserver(cdp);
      await H.dieByStrike(cdp, { x: 700 });
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      let s = await readReviveState(cdp);
      c.ok('同一周期再次死亡：#btn-revive 被禁用', s.reviveDisabled === true);
      c.ok('禁用原因为 checkpoint_limit 或 cooldown', ['checkpoint_limit', 'cooldown'].indexOf(s.reviveReasonCode) >= 0, { code: s.reviveReasonCode, reason: s.reviveReason, eligibility: s.eligibility });
      c.ok('eligibility.ok=false 且 remainingMs=0（命中次数限制）', s.eligibility.ok === false && (s.eligibility.reason === 'checkpoint_limit' || s.eligibility.reason === 'cooldown'), s.eligibility);
      c.ok('#revive-reason 显示周期/冷却说明文案', s.reviveReason.length > 0 && (s.reviveReason.includes('祭坛') || s.reviveReason.includes('冷却')), s.reviveReason);
      c.note('首次复活后立刻再死的实际禁用原因', { code: s.reviveReasonCode, reason: s.reviveReason, eligibility: s.eligibility });
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-12-death-reason.png'));
      // 点击禁用按钮无效果
      await clickEl(cdp, '#btn-revive').catch(() => {});
      await sleep(160);
      let s2 = await readReviveState(cdp);
      c.ok('点击禁用的复活按钮不会打开广告/不会复活', s2.mode === 'dead' && !s2.mockOverlay && s2.ads.runRevives === 1 && s2.ads.checkpointCycleRevives === 1);
      // 回拨冷却后再死仍应因周期限制禁用
      await clickEl(cdp, '#btn-give-up');
      await sleep(300);
      let after = await H.evalJson(cdp, "({mode:AshenVow.mode, cp:AshenVow.game.progress.checkpointIndex, x:AshenVow.game.player.x, ads:Object.assign({},AshenVow.game.ads), hp:AshenVow.game.player.hp, maxHp:AshenVow.game.player.maxHp})");
      c.ok('放弃回祭坛不重置 checkpointCycleRevives（仍为 1），也不扣 runRevives（仍为 1）', after.mode === 'playing' && after.ads.checkpointCycleRevives === 1 && after.ads.runRevives === 1, after.ads);
      c.ok('放弃回祭坛后 CP0 满状态', after.cp === 0 && H.near(after.x, 112, 1.5) && after.hp === after.maxHp, { cp: after.cp, x: after.x, hp: after.hp });
      await H.waitFree(cdp, 2000).catch(() => {});
      await H.backdateCooldown(cdp, 181000);
      await H.dieByStrike(cdp, { x: 620 });
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      s = await readReviveState(cdp);
      c.ok('回拨 180s 冷却后、未休息：禁用原因仍为 checkpoint_limit（不是 cooldown）', s.eligibility.ok === false && s.eligibility.reason === 'checkpoint_limit' && s.reviveDisabled === true && s.reviveReason.includes('本祭坛周期已用于复活'), { eligibility: s.eligibility, reason: s.reviveReason });
      await clickEl(cdp, '#btn-give-up');
      await sleep(300);
      // 在 CP0 祭坛休息 → 重置周期
      const cycleBefore = await cdp.eval('AshenVow.game.progress.checkpointCycleId');
      await restAtCp0(cdp);
      const rested = await H.evalJson(cdp, "({cycle:AshenVow.game.progress.checkpointCycleId, ads:Object.assign({},AshenVow.game.ads), hp:AshenVow.game.player.hp, maxHp:AshenVow.game.player.maxHp, cp:AshenVow.game.progress.checkpointIndex})");
      c.ok('祭坛休息后 checkpointCycleRevives 重置为 0，runRevives 保持 1', rested.ads.checkpointCycleRevives === 0 && rested.ads.runRevives === 1, rested.ads);
      c.ok('休息开启新周期（cycleId 递增）且回满状态', rested.cycle > cycleBefore && rested.hp === rested.maxHp, { before: cycleBefore, after: rested.cycle });
      await H.waitFree(cdp, 2000).catch(() => {});
      // 回拨冷却（其实已经回拨 181s，这里再确保）→ 再死 → 可复活
      await H.backdateCooldown(cdp, 181000);
      await H.dieByStrike(cdp, { x: 650 });
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      s = await readReviveState(cdp);
      c.ok('休息后、冷却已回拨：复活按钮重新可用（仅剩 runRevives=1 < 2）', s.reviveDisabled === false && s.eligibility.ok === true, { disabled: s.reviveDisabled, eligibility: s.eligibility, ads: s.ads });
      const ov = await H.openMockAd(cdp, '#btn-revive');
      c.ok('第二次复活广告覆盖层正常', ov.overlay === true && ov.title === '观看广告复活');
      await H.waitRewardEnabled(cdp);
      await H.clickReward(cdp);
      const r2 = await readReviveState(cdp);
      c.ok('第二次复活成功：runRevives=2、checkpointCycleRevives=1、adRevives=2、HP=50', r2.mode === 'playing' && r2.ads.runRevives === 2 && r2.ads.checkpointCycleRevives === 1 && r2.stats.adRevives === 2 && r2.hp === 50, { mode: r2.mode, ads: r2.ads, adRevives: r2.stats.adRevives, hp: r2.hp });
      // 再次死亡（回拨冷却）前先在祭坛休息重置周期，才能区分出 run_limit（而非 checkpoint_limit 抢占）
      await H.waitFree(cdp, 2000).catch(() => {});
      await restAtCp0(cdp);
      let afterRest2 = await H.evalJson(cdp, "({ads:Object.assign({},AshenVow.game.ads), cp:AshenVow.game.progress.checkpointIndex, hp:AshenVow.game.player.hp, maxHp:AshenVow.game.player.maxHp})");
      c.ok('第二次复活后休息：checkpointCycleRevives 再次归零、runRevives 仍为 2', afterRest2.ads.checkpointCycleRevives === 0 && afterRest2.ads.runRevives === 2 && afterRest2.hp === afterRest2.maxHp, afterRest2.ads);
      await H.waitFree(cdp, 2000).catch(() => {});
      await H.backdateCooldown(cdp, 181000);
      await H.dieByStrike(cdp, { x: 680 });
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      s = await readReviveState(cdp);
      c.ok('单局 2 次用尽后：#btn-revive 禁用，原因 run_limit', s.reviveDisabled === true && s.eligibility.ok === false && s.eligibility.reason === 'run_limit' && s.reviveReasonCode === 'run_limit', { eligibility: s.eligibility, code: s.reviveReasonCode, reason: s.reviveReason });
      c.ok('#revive-reason 含「本次旅程的广告复活次数已用完」', s.reviveReason.includes('本次旅程的广告复活次数已用完'), s.reviveReason);
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-12b-run-limit.png'));
      await clickEl(cdp, '#btn-give-up');
      await sleep(280);
      const final = await H.evalJson(cdp, "({mode:AshenVow.mode, ads:Object.assign({},AshenVow.game.ads), cp:AshenVow.game.progress.checkpointIndex})");
      c.ok('run_limit 状态下仍可放弃回祭坛，且不扣/不增复活计数（runRevives=2；此前已休息故 cpCycle=0）', final.mode === 'playing' && final.ads.runRevives === 2 && final.ads.checkpointCycleRevives === 0 && final.cp === 0, final);
      await H.waitFree(cdp, 2000).catch(() => {});
    });

    await test('E2E-C14', 'C14 180s 冷却：请求后 eligibility=cooldown 且 remainingMs∈(0,180000]，按钮禁用并显示倒计时；回拨后可请求；lastRequestAt 随存档持久化', async (c) => {
      await newJourneyViaUi(cdp, c);
      await H.backdateCooldown(cdp, 181000);
      const kill = await H.killEnemyType(cdp, { type: 'husk', index: 0, hp: 10 });
      c.ok('测试布置：击杀获得 18 余火', kill.dead && kill.souls === 18);
      await H.waitFree(cdp, 2500).catch(() => {});
      await H.dieByStrike(cdp, { x: 760 });
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      let ov = await H.openMockAd(cdp, '#btn-revive');
      c.ok('首次复活广告开始', ov.overlay === true);
      await H.waitRewardEnabled(cdp);
      await H.clickReward(cdp);
      let s = await readReviveState(cdp);
      c.ok('首次复活成功（runRevives=1, cpCycle=1）', s.mode === 'playing' && s.ads.runRevives === 1 && s.ads.checkpointCycleRevives === 1, s.ads);
      const lastRequestAt = s.ads.lastRequestAt;
      // 记录冷却时长与 ticker 文本
      await H.waitFree(cdp, 2000).catch(() => {});
      await restAtCp0(cdp); // 重置 checkpointCycleRevives=0，但保留 runRevives / 冷却
      s = await readReviveState(cdp);
      c.ok('休息后 checkpointCycleRevives=0 且 lastRequestAt 保留', s.ads.checkpointCycleRevives === 0 && s.ads.lastRequestAt === lastRequestAt && s.ads.runRevives === 1, s.ads);
      await H.dieByStrike(cdp, { x: 690 });
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      s = await readReviveState(cdp);
      c.ok('冷却期内：getReviveEligibility() → reason=cooldown', s.eligibility.ok === false && s.eligibility.reason === 'cooldown', s.eligibility);
      c.ok('remainingMs 在 (0, 180000] 且接近 180s', s.eligibility.remainingMs > 0 && s.eligibility.remainingMs <= 180000 && s.eligibility.remainingMs > 150000, s.eligibility.remainingMs);
      c.ok('#btn-revive 禁用且 data-reason=cooldown', s.reviveDisabled === true && s.reviveReasonCode === 'cooldown', { disabled: s.reviveDisabled, code: s.reviveReasonCode });
      c.ok('#revive-reason 显示冷却倒计时文案（mm:ss）', /广告冷却中/.test(s.reviveReason) && /\d{2}:\d{2}/.test(s.reviveReason), s.reviveReason);
      const r1 = s.eligibility.remainingMs;
      const t1 = Date.now();
      await sleep(1500);
      const s2 = await readReviveState(cdp);
      const r2 = s2.eligibility.remainingMs;
      const elapsed = Date.now() - t1;
      c.ok('冷却倒计时随时间递减（前次 remainingMs - 本次 ≈ 1.5s）', r1 - r2 > 900 && r1 - r2 < elapsed + 900, { r1, r2, diff: r1 - r2, elapsed });
      c.ok('冷却期内按钮仍禁用', s2.reviveDisabled === true);
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-25-cooldown.png'));
      // 回拨 180s 后可请求
      const localBefore = await H.saveLocal(cdp);
      c.ok('冷却请求时间戳随存档写入 localStorage（请求时即落盘）', localBefore && localBefore.ads.lastRequestAt === lastRequestAt, { local: localBefore && localBefore.ads.lastRequestAt, expected: lastRequestAt });
      await H.backdateCooldown(cdp, 180100);
      await sleep(700); // 等 500ms ticker 刷新死亡页
      s = await readReviveState(cdp);
      c.ok('回拨至 ≥180s 后：eligibility.ok=true 且按钮恢复可点', s.eligibility.ok === true && s.reviveDisabled === false && s.reviveReason === '', { eligibility: s.eligibility, disabled: s.reviveDisabled, reason: s.reviveReason });
      // B8c：刷新后继续旅程保留检查点/余火/技能/成就/广告计数与冷却
      const reloadMs = await H.reload(cdp, { clearStorage: false });
      c.note('C14 刷新到 __ASHEN_READY__ 耗时 ms', reloadMs);
      c.ok('刷新后标题=继续旅程', (await txt(cdp, '#btn-primary-label')) === '继续旅程');
      await clickEl(cdp, '#btn-primary');
      await sleep(320);
      const cont = await H.evalJson(cdp, "({mode:AshenVow.mode, overlay:AshenVow.overlay, cp:AshenVow.game.progress.checkpointIndex, x:AshenVow.game.player.x, ads:Object.assign({},AshenVow.game.ads), stats:Object.assign({},AshenVow.game.progress.stats), ach:Object.keys(AshenVow.game.progress.achievements), skills:AshenVow.game.progress.unlockedSkills.slice(), corpse:AshenVow.game.progress.corpse})");
      c.ok('继续旅程回到 CP0 并回到 playing（死亡结算不跨刷新保留）', cont.mode === 'playing' && cont.overlay === null && cont.cp === 0 && H.near(cont.x, 112, 1.5), { mode: cont.mode, cp: cont.cp, x: cont.x });
      c.ok('继续旅程保留广告计数（runRevives=1, checkpointCycleRevives=0）与冷却 lastRequestAt', cont.ads.runRevives === 1 && cont.ads.checkpointCycleRevives === 0 && cont.ads.lastRequestAt === lastRequestAt, { ads: cont.ads, expectedLast: lastRequestAt });
      c.ok('继续旅程保留成就（first_blood/first_rest）与技能（ember_slash）', cont.ach.indexOf('first_blood') >= 0 && cont.ach.indexOf('first_rest') >= 0 && cont.skills.length === 1, { ach: cont.ach, skills: cont.skills });
      c.ok('继续旅程保留剩余余火堆（冷却前死亡掉落 18）', cont.corpse && cont.corpse.souls === 18, cont.corpse);
      c.ok('刷新后无页面异常/console error', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { pageErrors: cdp.pageErrors.slice(0, 2), consoleErrors: cdp.consoleErrors.slice(0, 2) });
      // 回拨后的 lastRequestAt 已持久化：新死亡为冷却中且 remaining 较小（约 0~2s 内会到期？回拨 180.1s → 基本已到期）
      // 为了验证“冷却随存档持久化”，改为再发起一次真实请求，然后刷新后检查仍在冷却
      await H.backdateCooldown(cdp, 181000); // 确保可请求
      await H.waitFree(cdp, 2000).catch(() => {});
      const k2 = await H.killEnemyType(cdp, { type: 'husk', index: 0, hp: 10 });
      c.ok('测试布置：再击杀一只烬骸获得 18 余火（用于触发一次真实请求后再刷新）', k2.dead);
      await H.waitFree(cdp, 2500).catch(() => {});
      await H.dieByStrike(cdp, { x: 720 });
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      const ov2 = await H.openMockAd(cdp, '#btn-revive');
      c.ok('刷新前再触发一次真实广告请求（用于持久化校验）', ov2.overlay === true);
      const requestedAt = await cdp.eval('AshenVow.game.ads.lastRequestAt');
      // 取消广告，保持死亡；lastRequestAt 已写盘
      await H.clickMockClose(cdp);
      await sleep(200);
      const reqNow = await cdp.eval('AshenVow.game.ads.lastRequestAt');
      c.ok('请求时间戳在打开广告时已写入', requestedAt > 0 && reqNow === requestedAt, { requestedAt, reqNow });
      const reloadMs2 = await H.reload(cdp, { clearStorage: false });
      c.note('冷却中刷新到 __ASHEN_READY__ 耗时 ms', reloadMs2);
      await clickEl(cdp, '#btn-primary'); // title 上主按钮=继续旅程
      await sleep(320);
      const cont2 = await H.evalJson(cdp, "({mode:AshenVow.mode, ads:Object.assign({},AshenVow.game.ads), x:AshenVow.game.player.x, cp:AshenVow.game.progress.checkpointIndex, skills:AshenVow.game.progress.unlockedSkills.slice(), ach:Object.keys(AshenVow.game.progress.achievements), corpse:AshenVow.game.progress.corpse})");
      c.ok('冷却请求时间戳随存档持久化：刷新+继续旅程后 lastRequestAt 不变', cont2.ads.lastRequestAt === requestedAt, { expected: requestedAt, actual: cont2.ads.lastRequestAt });
      // 刷新后立刻再死：仍在冷却（剩余时间略小于 180s）
      await H.dieByStrike(cdp, { x: 730 });
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      const s3 = await readReviveState(cdp);
      c.ok('刷新后再次死亡仍处于冷却（reason=cooldown，remainingMs∈(0,180000]）', s3.eligibility.ok === false && s3.eligibility.reason === 'cooldown' && s3.eligibility.remainingMs > 0 && s3.eligibility.remainingMs <= 180000, s3.eligibility);
      c.ok('刷新后冷却期按钮禁用并显示倒计时', s3.reviveDisabled === true && s3.reviveReasonCode === 'cooldown' && /广告冷却中/.test(s3.reviveReason), { disabled: s3.reviveDisabled, reason: s3.reviveReason });
      c.ok('刷新后 runRevives 仍为 1（取消请求不扣次数）', s3.ads.runRevives === 1 && s3.stats.adRevives === 1, { ads: s3.ads, adRevives: s3.stats.adRevives });
      await clickEl(cdp, '#btn-give-up');
      await sleep(300);
      await H.waitFree(cdp, 2000).catch(() => {});
    });

    await test('E2E-C13', 'C13 广告取消/提前关闭/失败：不扣次数与资源、仍留在死亡页、提示「广告未完成，可回祭坛继续」、可放弃、请求计冷却、回拨后可重试成功', async (c) => {
      await newJourneyViaUi(cdp, c);
      await H.backdateCooldown(cdp, 181000);
      const kill = await H.killEnemyType(cdp, { type: 'husk', index: 0, hp: 10 });
      c.ok('测试布置：击杀获得 18 余火', kill.dead && kill.souls === 18);
      await H.waitFree(cdp, 2500).catch(() => {});
      await H.dieByStrike(cdp, { x: 800 });
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      const base = await snapshotBaseline(cdp);
      c.ok('死亡基准：携带 18 余火、余火堆在 x=800', base.pendingDeath.carriedSouls === 18 && base.corpse && H.near(base.corpse.x, 800, 0.8), { pd: base.pendingDeath, corpse: base.corpse });
      const an0 = await H.analyticsSummary(cdp);
      const req0 = an0.revive.requests;
      const cancels0 = an0.revive.cancels;
      const fails0 = an0.revive.fails;
      const completes0 = an0.revive.completes;
      const successes0 = an0.revive.successes;
      // (a) 模式 cancel：自动中途取消
      let modeRes = await H.setAdModeViaUi(cdp, 'cancel');
      c.ok('设置面板切换到 cancel 模式生效', modeRes.saved === 'cancel' && modeRes.service === 'cancel', modeRes);
      const ovA = await H.openMockAd(cdp, '#btn-revive');
      c.ok('cancel 模式覆盖层出现且 reward 禁用、关闭按钮文案=关闭广告', ovA.overlay === true && ovA.rewardDisabled === true && /关闭广告/.test(ovA.closeText || ''), ovA);
      await cdp.waitFor("!document.querySelector('[data-testid=\"mock-ad-overlay\"]')", 3000, 'cancel auto close');
      await sleep(260);
      let s = await readReviveState(cdp);
      let an = await H.analyticsSummary(cdp);
      c.ok('cancel 后仍在死亡结算页（mode=dead, screen 可见, fsm=OFFER_REVIVE）', s.mode === 'dead' && s.deathVisible && s.fsm === 'OFFER_REVIVE' && s.adBusy === false, { mode: s.mode, deathVisible: s.deathVisible, fsm: s.fsm });
      c.ok('提示 #death-message = 「广告未完成，可回祭坛继续。」且可见', s.deathMessage === '广告未完成，可回祭坛继续。' && s.deathMessageHidden === false, s.deathMessage);
      c.ok('取消不扣次数：runRevives/checkpointCycleRevives/bossReviveUsed/adRevives 不变', s.ads.runRevives === base.runRevives && s.ads.checkpointCycleRevives === base.checkpointCycleRevives && s.ads.bossReviveUsed === base.bossReviveUsed && s.stats.adRevives === base.adRevives && s.stats.deaths === base.deaths, { ads: s.ads, stats: { adRevives: s.stats.adRevives, deaths: s.stats.deaths } });
      c.ok('取消不扣资源：souls/corpse/携带余火与点击前完全一致', s.souls === base.souls && JSON.stringify(s.corpse) === JSON.stringify(base.corpse) && JSON.stringify(s.pendingDeath) === JSON.stringify(base.pendingDeath), { souls: s.souls, corpse: s.corpse });
      c.ok('取消埋点 +1（ad_cancel / revive_fail），请求数 +1', an.revive.cancels === cancels0 + 1 && an.revive.requests === req0 + 1, { cancels: an.revive.cancels, requests: an.revive.requests });
      c.ok('失败/取消的请求也计入冷却（按钮禁用 reason=cooldown，记录实现行为）', s.ads.lastRequestAt > 0 && s.reviveDisabled === true && s.eligibility.reason === 'cooldown' && s.reviveReasonCode === 'cooldown', { lastRequestAt: s.ads.lastRequestAt, eligibility: s.eligibility, reason: s.reviveReason });
      c.ok('冷却文案展示', /广告冷却中/.test(s.reviveReason), s.reviveReason);
      c.ok('取消后 #btn-give-up 仍可用', await cdp.eval("!document.getElementById('btn-give-up').disabled"));
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-16-ad-fail.png'));
      // (b) 回拨冷却 + complete 模式 → 在倒计时结束前点关闭
      await H.backdateCooldown(cdp, 181000);
      await sleep(650);
      modeRes = await H.setAdModeViaUi(cdp, 'complete');
      c.ok('模式切回 complete', modeRes.saved === 'complete' && modeRes.service === 'complete');
      const ovB = await H.openMockAd(cdp, '#btn-revive');
      c.ok('complete 模式覆盖层出现（倒计时中）', ovB.overlay === true && ovB.rewardDisabled === true);
      await sleep(350);
      await H.clickMockClose(cdp);
      await sleep(260);
      s = await readReviveState(cdp);
      an = await H.analyticsSummary(cdp);
      c.ok('倒计时中提前关闭：仍在死亡页且提示未完成', s.mode === 'dead' && s.deathVisible && s.fsm === 'OFFER_REVIVE' && s.deathMessage === '广告未完成，可回祭坛继续。', { mode: s.mode, msg: s.deathMessage, fsm: s.fsm });
      c.ok('提前关闭不扣次数与资源（与基准一致）', s.ads.runRevives === base.runRevives && s.ads.checkpointCycleRevives === base.checkpointCycleRevives && s.stats.adRevives === base.adRevives && s.souls === base.souls && JSON.stringify(s.corpse) === JSON.stringify(base.corpse), { ads: s.ads, adRevives: s.stats.adRevives, souls: s.souls });
      c.ok('提前关闭埋点为 ad_cancel（cancels +1）', an.revive.cancels === cancels0 + 2 && an.revive.requests === req0 + 2, { cancels: an.revive.cancels, requests: an.revive.requests });
      // (c) 回拨冷却 + fail 模式
      await H.backdateCooldown(cdp, 181000);
      await sleep(650);
      modeRes = await H.setAdModeViaUi(cdp, 'fail');
      c.ok('模式切到 fail', modeRes.saved === 'fail' && modeRes.service === 'fail');
      const ovC = await H.openMockAd(cdp, '#btn-revive');
      c.ok('fail 模式覆盖层出现：reward 禁用、含广告加载失败提示节点', ovC.overlay === true && ovC.rewardDisabled === true && (await cdp.eval("!!document.querySelector('[data-testid=\"mock-ad-error\"]')")));
      await sleep(850);
      const errVisible = await cdp.eval("(function(){var el=document.querySelector('[data-testid=\"mock-ad-error\"]');if(!el)return false;var r=el.getBoundingClientRect();return getComputedStyle(el).display!=='none' && r.height>0;})()");
      const errText = await txt(cdp, '[data-testid="mock-ad-error"]');
      c.ok('约 600ms 后展示「广告加载失败（本地模拟）」', errVisible && errText === '广告加载失败（本地模拟）', { errVisible, errText });
      await H.clickMockClose(cdp);
      await sleep(260);
      s = await readReviveState(cdp);
      an = await H.analyticsSummary(cdp);
      c.ok('fail 后仍在死亡页且提示未完成', s.mode === 'dead' && s.deathVisible && s.fsm === 'OFFER_REVIVE' && s.deathMessage === '广告未完成，可回祭坛继续。', { mode: s.mode, msg: s.deathMessage, fsm: s.fsm });
      c.ok('fail 不扣次数与资源（与基准一致）', s.ads.runRevives === base.runRevives && s.ads.checkpointCycleRevives === base.checkpointCycleRevives && s.ads.bossReviveUsed === base.bossReviveUsed && s.stats.adRevives === base.adRevives && s.souls === base.souls && JSON.stringify(s.corpse) === JSON.stringify(base.corpse) && JSON.stringify(s.pendingDeath) === JSON.stringify(base.pendingDeath), { ads: s.ads, adRevives: s.stats.adRevives, souls: s.souls, corpse: s.corpse });
      c.ok('fail 埋点为 ad_fail（fails +1），请求数 +1', an.revive.fails === fails0 + 1 && an.revive.requests === req0 + 3, { fails: an.revive.fails, requests: an.revive.requests });
      c.ok('fail 后按钮因冷却禁用（记录：失败请求计入冷却）', s.reviveDisabled === true && s.eligibility.reason === 'cooldown', { disabled: s.reviveDisabled, eligibility: s.eligibility });
      // 仍可放弃回祭坛并保存
      await clickEl(cdp, '#btn-give-up');
      await sleep(320);
      let after = await H.evalJson(cdp, "({mode:AshenVow.mode, x:AshenVow.game.player.x, cp:AshenVow.game.progress.checkpointIndex, hp:AshenVow.game.player.hp, maxHp:AshenVow.game.player.maxHp, corpse:AshenVow.game.progress.corpse, souls:AshenVow.game.progress.souls, ads:Object.assign({},AshenVow.game.ads), adRevives:AshenVow.game.progress.stats.adRevives})");
      c.ok('fail 后点击 #btn-give-up 正常回祭坛（CP0 满状态）且余火堆留在死亡处', after.mode === 'playing' && after.cp === 0 && H.near(after.x, 112, 1.5) && after.hp === after.maxHp && after.corpse && after.corpse.souls === 18 && H.near(after.corpse.x, 800, 0.8) && after.souls === 0, { mode: after.mode, corpse: after.corpse, souls: after.souls });
      c.ok('fail 后放弃不扣未使用复活配额', after.ads.runRevives === base.runRevives && after.ads.checkpointCycleRevives === base.checkpointCycleRevives && after.adRevives === base.adRevives, after.ads);
      const savedFail = await H.saveLocal(cdp);
      c.ok('fail 后放弃回祭坛已保存（corpse 在 x=800）', savedFail && savedFail.progress.corpse && H.near(savedFail.progress.corpse.x, 800, 0.8) && savedFail.progress.souls === 0);
      // (d) 回拨冷却 + 完整观看：可重试成功，且旧余火堆恢复
      await H.waitFree(cdp, 2000).catch(() => {});
      const kill2 = await H.killEnemyType(cdp, { type: 'husk', index: 0, hp: 10 });
      c.ok('重试前：再真实击杀一只烬骸获得携带余火 18', kill2.dead && kill2.souls === 18);
      await H.waitFree(cdp, 2500).catch(() => {});
      await H.dieByStrike(cdp, { x: 860 });
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      s = await readReviveState(cdp);
      c.ok('fail 请求后（未回拨）新死亡处于冷却，复活按钮禁用', s.reviveDisabled === true && s.eligibility.reason === 'cooldown', s.eligibility);
      await H.backdateCooldown(cdp, 181000);
      await sleep(650);
      modeRes = await H.setAdModeViaUi(cdp, 'complete');
      c.ok('重试前切回 complete 模式', modeRes.saved === 'complete' && modeRes.service === 'complete');
      s = await readReviveState(cdp);
      c.ok('回拨 180s 冷却后重试可请求', s.reviveDisabled === false && s.eligibility.ok === true, { disabled: s.reviveDisabled, eligibility: s.eligibility });
      await H.openMockAd(cdp, '#btn-revive');
      await H.waitRewardEnabled(cdp);
      await H.clickReward(cdp);
      const r = await readReviveState(cdp);
      an = await H.analyticsSummary(cdp);
      c.ok('回拨冷却后重试复活成功：runRevives=1、cpCycle=1、adRevives=1、HP=50', r.mode === 'playing' && r.ads.runRevives === 1 && r.ads.checkpointCycleRevives === 1 && r.stats.adRevives === 1 && r.hp === 50, { mode: r.mode, ads: r.ads, adRevives: r.stats.adRevives, hp: r.hp });
      c.ok('重试成功恢复携带余火 18 与旧余火堆（x=800）', r.souls === 18 && r.corpse && H.near(r.corpse.x, 800, 0.8) && r.corpse.souls === 18, { souls: r.souls, corpse: r.corpse });
      const dReq = an.revive.requests - req0, dComp = an.revive.completes - completes0, dSucc = an.revive.successes - successes0, dCan = an.revive.cancels - cancels0, dFail = an.revive.fails - fails0;
      c.ok('本场景内：3 次失败/取消未计入成功（请求增量=4, 完成增量=1, 取消增量=2, 失败增量=1, 成功增量=1 → 按请求成功率 25%）', dReq === 4 && dComp === 1 && dSucc === 1 && dCan === 2 && dFail === 1 && Math.round(dSucc / dReq * 1000) / 10 === 25, { dReq, dComp, dSucc, dCan, dFail });
      c.ok('汇总口径自洽：累计 successRateByRequest = round(successes/requests*1000)/10', an.revive.successRateByRequest === Math.round(an.revive.successes / an.revive.requests * 1000) / 10, an.revive);
      await H.waitFree(cdp, 2000).catch(() => {});
    });

    await test('E2E-C15', 'C15 守护余火（drop_protect）：全额返还、不产生新余火堆、回祭坛满状态、不占复活次数、共享 180s 冷却、失败不返还也不扣次数', async (c) => {
      await newJourneyViaUi(cdp, c);
      await H.backdateCooldown(cdp, 181000);
      const an0 = await H.analyticsSummary(cdp);
      const kill = await H.killEnemyType(cdp, { type: 'husk', index: 0, hp: 10 });
      c.ok('测试布置：击杀获得 18 余火', kill.dead && kill.souls === 18);
      await H.waitFree(cdp, 2500).catch(() => {});
      await H.dieByStrike(cdp, { x: 830 });
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      let s = await readReviveState(cdp);
      c.ok('携带余火>0 时 #btn-drop-protect 可见且可用', s.dropHidden === false && s.dropDisabled === false && s.dropEligibility.ok === true, { hidden: s.dropHidden, disabled: s.dropDisabled, elig: s.dropEligibility });
      c.ok('守护按钮文案含「观看广告 · 守护余火」', (await txt(cdp, '#btn-drop-protect')).includes('观看广告 · 守护余火'));
      c.ok('死亡时无旧余火堆（oldCorpse=null），新余火堆在 x=830（18）', s.pendingDeath.oldCorpse === null && s.pendingDeath.newCorpse && H.near(s.pendingDeath.newCorpse.x, 830, 0.8) && s.corpse.souls === 18, { pd: s.pendingDeath, corpse: s.corpse });
      const before = { ads: s.ads, adRevives: s.stats.adRevives, adDropProtects: s.stats.adDropProtects, runRevives: s.ads.runRevives, cpCycle: s.ads.checkpointCycleRevives, bossUsed: s.ads.bossReviveUsed };
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-15-drop-protect-death.png'));
      // 完整观看
      const t0 = Date.now();
      const ov = await H.openMockAd(cdp, '#btn-drop-protect');
      c.ok('点击守护余火出现 Mock 覆盖层，标题=观看广告 · 守护余火', ov.overlay === true && ov.title === '观看广告 · 守护余火' && ov.ribbon === '本地测试广告 · 非真实广告', ov);
      await H.waitRewardEnabled(cdp);
      const waitMs = Date.now() - t0;
      c.ok('守护余火广告倒计时约 3s', waitMs >= 2500 && waitMs <= 4500, waitMs);
      await H.clickReward(cdp);
      const r = await readReviveState(cdp);
      c.ok('守护成功回到最近祭坛（CP0 重生点 x=112）并满状态', r.mode === 'playing' && r.checkpointIndex === 0 && H.near(r.x, 112, 1.5) && r.hp === r.maxHp && r.stamina === 100 && r.flasks === 3, { mode: r.mode, x: r.x, hp: r.hp, sta: r.stamina, flasks: r.flasks });
      c.ok('本次携带余火 18 全额返还（progress.souls=18）', r.souls === 18, r.souls);
      c.ok('不产生新余火堆（原本无旧堆 → corpse=null）', r.corpse === null, r.corpse);
      c.ok('stats.adDropProtects +1；ads.runRevives / checkpointCycleRevives / bossReviveUsed 不变', r.stats.adDropProtects === before.adDropProtects + 1 && r.stats.adRevives === before.adRevives && r.ads.runRevives === before.runRevives && r.ads.checkpointCycleRevives === before.cpCycle && r.ads.bossReviveUsed === before.bossUsed, { stats: r.stats, ads: r.ads });
      c.ok('ads.lastRequestAt > 0', r.ads.lastRequestAt > 0, r.ads.lastRequestAt);
      const toast = await txt(cdp, '#toast-stack');
      c.ok('成功提示包含「余火已守护」与「全额返还」', toast.includes('余火已守护') && toast.includes('全额返还'), toast.slice(0, 160));
      const saved = await H.saveLocal(cdp);
      c.ok('守护成功写入 localStorage（souls=18, corpse=null）', saved && saved.progress.souls === 18 && saved.progress.corpse === null && saved.progress.stats.adDropProtects === 1 && saved.ads.runRevives === 0, saved && { souls: saved.progress.souls, corpse: saved.progress.corpse, ads: saved.ads, stats: saved.progress.stats });
      let an = await H.analyticsSummary(cdp);
      c.ok('守护余火漏斗（本场景增量）：requests=1 / completes=1 / successes=1 / 按请求成功率=100%', an.dropProtect.requests - an0.dropProtect.requests === 1 && an.dropProtect.completes - an0.dropProtect.completes === 1 && an.dropProtect.successes - an0.dropProtect.successes === 1, { req: an.dropProtect.requests - an0.dropProtect.requests, comp: an.dropProtect.completes - an0.dropProtect.completes, succ: an.dropProtect.successes - an0.dropProtect.successes });
      await H.waitFree(cdp, 2500).catch(() => {});
      // 共享冷却：再击杀一只 → 再死（未回拨冷却）
      const kill2 = await H.killEnemyType(cdp, { type: 'husk', index: 0, hp: 10 });
      c.ok('测试布置：再击杀一只烬骸（返还的 18 + 新击杀 18 = 携带 36 余火）', kill2.dead && kill2.souls === 36, { dead: kill2.dead, souls: kill2.souls });
      await H.waitFree(cdp, 2500).catch(() => {});
      await H.dieByStrike(cdp, { x: 600 });
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      s = await readReviveState(cdp);
      c.ok('守护余火与复活共享 180s 冷却：新死亡时两者均因冷却禁用', s.eligibility.ok === false && s.eligibility.reason === 'cooldown' && s.dropEligibility.ok === false && s.dropEligibility.reason === 'cooldown' && s.reviveDisabled === true && s.dropDisabled === true, { revive: s.eligibility, drop: s.dropEligibility, reviveReason: s.reviveReason, dropReason: s.dropReason });
      c.ok('#revive-reason / #drop-reason 均显示冷却文案（data-reason=cooldown）', s.reviveReasonCode === 'cooldown' && s.dropReasonCode === 'cooldown' && /广告冷却中/.test(s.reviveReason) && /广告冷却中/.test(s.dropReason), { revive: s.reviveReason, drop: s.dropReason });
      // 回拨冷却 + fail 模式：守护失败不返还、不扣次数/资源
      await H.backdateCooldown(cdp, 181000);
      await sleep(650);
      let modeRes = await H.setAdModeViaUi(cdp, 'fail');
      c.ok('模式切到 fail', modeRes.saved === 'fail' && modeRes.service === 'fail');
      s = await readReviveState(cdp);
      c.ok('回拨冷却后守护按钮恢复可用', s.dropDisabled === false && s.dropEligibility.ok === true, s.dropEligibility);
      const baseFail = await snapshotBaseline(cdp);
      await H.openMockAd(cdp, '#btn-drop-protect');
      await sleep(850);
      c.ok('fail 模式显示广告加载失败', await cdp.eval("(function(){var el=document.querySelector('[data-testid=\"mock-ad-error\"]');if(!el)return false;return getComputedStyle(el).display!=='none';})()"));
      await H.clickMockClose(cdp);
      await sleep(260);
      s = await readReviveState(cdp);
      c.ok('守护失败后仍在死亡页并提示未完成', s.mode === 'dead' && s.deathVisible && s.fsm === 'OFFER_REVIVE' && s.deathMessage === '广告未完成，可回祭坛继续。', { mode: s.mode, msg: s.deathMessage, fsm: s.fsm });
      c.ok('守护失败不返还余火、不扣次数/资源（souls=0，corpse 仍在死亡处且为 36，adDropProtects/复活次数不变）', s.souls === 0 && s.corpse && H.near(s.corpse.x, 600, 0.8) && s.corpse.souls === 36 && s.stats.adDropProtects === baseFail.adDropProtects && s.ads.runRevives === baseFail.runRevives && s.ads.checkpointCycleRevives === baseFail.checkpointCycleRevives && s.stats.adRevives === baseFail.adRevives, { souls: s.souls, corpse: s.corpse, stats: { dp: s.stats.adDropProtects, ar: s.stats.adRevives }, ads: s.ads });
      c.ok('守护失败请求计入冷却（记录实现行为）', s.ads.lastRequestAt > 0 && s.dropDisabled === true && s.dropEligibility.reason === 'cooldown', s.dropEligibility);
      // 回拨冷却 + complete 重试成功
      await H.backdateCooldown(cdp, 181000);
      await sleep(650);
      modeRes = await H.setAdModeViaUi(cdp, 'complete');
      c.ok('模式切回 complete', modeRes.saved === 'complete' && modeRes.service === 'complete');
      await H.openMockAd(cdp, '#btn-drop-protect');
      await H.waitRewardEnabled(cdp);
      await H.clickReward(cdp);
      const r2 = await readReviveState(cdp);
      an = await H.analyticsSummary(cdp);
      c.ok('回拨冷却后守护余火重试成功：souls=36、corpse=null、adDropProtects=2、回到 CP0 满状态', r2.mode === 'playing' && r2.souls === 36 && r2.corpse === null && r2.stats.adDropProtects === 2 && r2.stats.adRevives === 0 && r2.ads.runRevives === 0 && H.near(r2.x, 112, 1.5) && r2.hp === r2.maxHp, { mode: r2.mode, souls: r2.souls, corpse: r2.corpse, stats: { dp: r2.stats.adDropProtects, ar: r2.stats.adRevives }, ads: r2.ads });
      c.ok('守护余火漏斗（本场景增量）：requests=3（首次成功+失败+回拨重试成功）/ completes=2 / fails=1 / successes=2 / 按请求成功率=round(2/3*1000)/10=66.7%', an.dropProtect.requests - an0.dropProtect.requests === 3 && an.dropProtect.completes - an0.dropProtect.completes === 2 && an.dropProtect.fails - an0.dropProtect.fails === 1 && an.dropProtect.successes - an0.dropProtect.successes === 2 && Math.round((an.dropProtect.successes - an0.dropProtect.successes) / (an.dropProtect.requests - an0.dropProtect.requests) * 1000) / 10 === 66.7, { req: an.dropProtect.requests - an0.dropProtect.requests, comp: an.dropProtect.completes - an0.dropProtect.completes, fail: an.dropProtect.fails - an0.dropProtect.fails, succ: an.dropProtect.successes - an0.dropProtect.successes });
      c.ok('守护余火不占用复活漏斗（本场景 revive 增量=0）', an.revive.requests - an0.revive.requests === 0 && an.revive.successes - an0.revive.successes === 0, { req: an.revive.requests - an0.revive.requests, succ: an.revive.successes - an0.revive.successes });
      await H.waitFree(cdp, 2500).catch(() => {});
    });

    await test('E2E-C16', 'C16 放弃并回祭坛：余火成堆/旧堆被新堆覆盖/再次无余火死亡旧堆消散、无额外惩罚、不重置周期、不扣配额', async (c) => {
      await newJourneyViaUi(cdp, c);
      await H.backdateCooldown(cdp, 181000);
      const baseAds = await H.evalJson(cdp, 'Object.assign({}, AshenVow.game.ads)');
      const kill1 = await H.killEnemyType(cdp, { type: 'husk', index: 0, hp: 10 });
      c.ok('测试布置：击杀一只烬骸（18 余火）', kill1.dead && kill1.souls === 18);
      await H.waitFree(cdp, 2500).catch(() => {});
      const cycleBefore = await cdp.eval('AshenVow.game.progress.checkpointCycleId');
      // (a) 第一次死亡 + 放弃
      await H.dieByStrike(cdp, { x: 840 });
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      await clickEl(cdp, '#btn-give-up');
      await sleep(320);
      let a = await H.evalJson(cdp, "({mode:AshenVow.mode, x:AshenVow.game.player.x, cp:AshenVow.game.progress.checkpointIndex, hp:AshenVow.game.player.hp, maxHp:AshenVow.game.player.maxHp, sta:AshenVow.game.player.stamina, flasks:AshenVow.game.player.flasks, souls:AshenVow.game.progress.souls, corpse:AshenVow.game.progress.corpse, stats:Object.assign({},AshenVow.game.progress.stats), ads:Object.assign({},AshenVow.game.ads), cycle:AshenVow.game.progress.checkpointCycleId})");
      c.ok('(a) 放弃回 CP0 满状态', a.mode === 'playing' && a.cp === 0 && H.near(a.x, 112, 1.5) && a.hp === a.maxHp && a.sta === 100 && a.flasks === 3, { mode: a.mode, x: a.x, hp: a.hp });
      c.ok('(a) 携带余火变为余火堆：corpse={x:840,souls:18}，progress.souls=0', a.souls === 0 && a.corpse && H.near(a.corpse.x, 840, 0.8) && a.corpse.souls === 18, { souls: a.souls, corpse: a.corpse });
      c.ok('(a) 无额外资源惩罚（kills=1、totalSoulsEarned=18、deaths+1）且不扣复活配额/不写广告请求', a.stats.kills === 1 && a.stats.totalSoulsEarned === 18 && a.stats.deaths === 1 && a.ads.runRevives === baseAds.runRevives && a.ads.checkpointCycleRevives === baseAds.checkpointCycleRevives && a.ads.bossReviveUsed === baseAds.bossReviveUsed && a.ads.lastRequestAt === baseAds.lastRequestAt, { stats: { kills: a.stats.kills, earned: a.stats.totalSoulsEarned, deaths: a.stats.deaths }, ads: a.ads, baseAds });
      c.ok('(a) 放弃不改变 checkpointCycleId', a.cycle === cycleBefore, { before: cycleBefore, after: a.cycle });
      let saved = await H.saveLocal(cdp);
      c.ok('(a) 余火堆位置/数量已保存', saved && saved.progress.corpse && H.near(saved.progress.corpse.x, 840, 0.8) && saved.progress.corpse.souls === 18);
      await H.waitFree(cdp, 2000).catch(() => {});
      // (b) 第二次：再击杀一只拿 18 余火，在另一处死亡 → 旧堆被新堆覆盖
      const kill2 = await H.killEnemyType(cdp, { type: 'husk', index: 0, hp: 10 });
      c.ok('(b) 再击杀一只烬骸（携带 18 余火）', kill2.dead && kill2.souls === 18);
      await H.waitFree(cdp, 2500).catch(() => {});
      await H.dieByStrike(cdp, { x: 1000 });
      await H.waitDead(cdp);
      let s = await readReviveState(cdp);
      c.ok('(b) 死亡时 oldCorpse=旧堆(x≈840)、新堆在 x=1000（18）', s.pendingDeath.oldCorpse && H.near(s.pendingDeath.oldCorpse.x, 840, 0.8) && s.pendingDeath.newCorpse && H.near(s.pendingDeath.newCorpse.x, 1000, 0.8) && s.corpse && H.near(s.corpse.x, 1000, 0.8), s.pendingDeath);
      await H.waitArmed(cdp);
      await clickEl(cdp, '#btn-give-up');
      await sleep(320);
      let b = await H.evalJson(cdp, "({mode:AshenVow.mode, cp:AshenVow.game.progress.checkpointIndex, corpse:AshenVow.game.progress.corpse, souls:AshenVow.game.progress.souls, deaths:AshenVow.game.progress.stats.deaths, earned:AshenVow.game.progress.stats.totalSoulsEarned, ads:Object.assign({},AshenVow.game.ads)})");
      c.ok('(b) 回祭坛后余火堆被新堆覆盖：只有 x=1000 的 18 余火（旧堆 x≈840 不再存在）', b.mode === 'playing' && b.corpse && H.near(b.corpse.x, 1000, 0.8) && b.corpse.souls === 18 && b.souls === 0, { corpse: b.corpse, souls: b.souls });
      c.ok('(b) 死亡次数=2，总获得余火=36，无额外惩罚/不扣复活配额', b.deaths === 2 && b.earned === 36 && b.ads.runRevives === baseAds.runRevives && b.ads.checkpointCycleRevives === baseAds.checkpointCycleRevives && b.ads.lastRequestAt === baseAds.lastRequestAt, { deaths: b.deaths, earned: b.earned, ads: b.ads });
      await H.waitFree(cdp, 2000).catch(() => {});
      // (c) 第三次：不携带余火死亡 → 旧堆消散
      await H.dieByStrike(cdp, { x: 700 });
      await H.waitDead(cdp);
      s = await readReviveState(cdp);
      c.ok('(c) 未携带余火死亡：death-souls=0 / newCorpse=null / progress.corpse=null（旧堆 x=1000 消散）', s.pendingDeath && s.pendingDeath.carriedSouls === 0 && s.pendingDeath.newCorpse === null && s.pendingDeath.oldCorpse && H.near(s.pendingDeath.oldCorpse.x, 1000, 0.8) && s.corpse === null, { pd: s.pendingDeath, corpse: s.corpse });
      await H.waitArmed(cdp);
      await clickEl(cdp, '#btn-give-up');
      await sleep(320);
      let cc = await H.evalJson(cdp, "({mode:AshenVow.mode, cp:AshenVow.game.progress.checkpointIndex, corpse:AshenVow.game.progress.corpse, souls:AshenVow.game.progress.souls, deaths:AshenVow.game.progress.stats.deaths, earned:AshenVow.game.progress.stats.totalSoulsEarned, ads:Object.assign({},AshenVow.game.ads)})");
      c.ok('(c) 回祭坛后无余火堆（corpse=null），总获得余火仍为 36、死亡=3、复活配额未扣', cc.mode === 'playing' && cc.corpse === null && cc.souls === 0 && cc.earned === 36 && cc.deaths === 3 && cc.ads.runRevives === baseAds.runRevives && cc.ads.lastRequestAt === baseAds.lastRequestAt, { corpse: cc.corpse, souls: cc.souls, deaths: cc.deaths, earned: cc.earned, ads: cc.ads });
      saved = await H.saveLocal(cdp);
      c.ok('(c) 存档中 corpse=null 已持久化', saved && saved.progress.corpse === null);
      c.note('放弃不重置 checkpointCycleRevives：见 E2E-C11b（复活后放弃仍为 1，休息后才归零）', 'cross-ref');
      await H.waitFree(cdp, 2000).catch(() => {});
    });

    await test('E2E-C12b', 'C12b 普通战复活：已击败小怪保持 dead；附近存活未死亡敌人 aggro=false/state=idle/attack=null 且 alertCooldown 重置', async (c) => {
      await newJourneyViaUi(cdp, c);
      await H.backdateCooldown(cdp, 181000);
      const kill = await H.killEnemyType(cdp, { type: 'husk', index: 0, hp: 10 });
      c.ok('测试布置：真实 J 击杀 1 只烬骸（dead，余火 18）', kill.dead === true && kill.souls === 18, { dead: kill.dead, souls: kill.souls });
      await H.waitFree(cdp, 2500).catch(() => {});
      // 布置：另一只存活烬骸处于追击/警戒状态，玩家低血量站在其面前；同帧由真实 enemyStrike 击杀玩家
      const setup = await H.evalJson(cdp, `(function(){
        var g=window.AshenVow.game; var p=g.player;
        var deadHusk=g.enemies.list.find(function(e){return e.type==='husk' && e.dead;});
        var liveHusk=g.enemies.list.find(function(e){return e.type==='husk' && !e.dead;});
        if(!deadHusk || !liveHusk) return {error:'need two husks'};
        window.__deadHusk=deadHusk; window.__liveHusk=liveHusk;
        g.enemies.list.forEach(function(en){ if(en!==liveHusk && !en.isBoss && !en.dead){ en.attackCooldown=999; en.alertCooldown=999; en.aggro=false; en.state='idle'; en.attack=null; } });
        g.projectiles=[];
        liveHusk.x=liveHusk.homeX; liveHusk.aggro=true; liveHusk.state='chase'; liveHusk.attack=null; liveHusk.attackCooldown=0; liveHusk.alertCooldown=0;
        p.hp=10; p.stamina=100; p.state='idle'; p.action=null; p.buffer=null; p.invuln=0; p.reviveInvuln=0; p.hurtInvuln=0;
        p.x=Math.max(30, liveHusk.x-30); p.facing=1;
        g.enemyStrike(liveHusk, {damage:999, sourceX:liveHusk.x, parryable:true, knockback:0}, {attackId:'qa_strike', kind:'qa'});
        return {deadUid:deadHusk.uid, liveUid:liveHusk.uid, liveX:liveHusk.x, px:p.x, liveAggroBefore:liveHusk.aggro, deadBefore:deadHusk.dead, state:g.state};
      })()`);
      c.ok('测试布置：击杀同帧存活烬骸进入死亡（deadHusk.dead=true，liveHusk.aggro=true）', !setup.error && setup.deadBefore === true && setup.liveAggroBefore === true && setup.state === 'dead', setup);
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      const beforeRevive = await H.evalJson(cdp, "({deadDead:window.__deadHusk.dead, liveDead:window.__liveHusk.dead, liveAggro:window.__liveHusk.aggro, carried:AshenVow.game.pendingDeath.carriedSouls, corpse:AshenVow.game.progress.corpse})");
      c.ok('死亡时：已击败烬骸 dead=true；存活烬骸 dead=false、aggro=true；携带余火 18', beforeRevive.deadDead === true && beforeRevive.liveDead === false && beforeRevive.liveAggro === true && beforeRevive.carried === 18 && beforeRevive.corpse && beforeRevive.corpse.souls === 18, beforeRevive);
      await H.openMockAd(cdp, '#btn-revive');
      await H.waitRewardEnabled(cdp);
      await H.clickReward(cdp);
      const after = await H.evalJson(cdp, `(function(){
        var g=window.AshenVow.game; var p=g.player; var d=window.__deadHusk; var l=window.__liveHusk;
        return {mode:AshenVow.mode, hp:p.hp, x:p.x, deadDead:d.dead, deadState:d.state, deadHp:d.hp, liveDead:l.dead, liveAggro:l.aggro, liveState:l.state, liveAttack:l.attack?l.attack.id:null, liveAlert:l.alertCooldown, liveAtkCd:l.attackCooldown, kills:g.progress.stats.kills, souls:g.progress.souls, corpse:g.progress.corpse, ads:Object.assign({},g.ads), adRevives:g.progress.stats.adRevives};
      })()`);
      c.ok('复活成功回到 playing：HP=50、原位复活（x 与死亡处一致）', after.mode === 'playing' && after.hp === 50 && H.near(after.x, setup.px, 1.2), { mode: after.mode, hp: after.hp, x: after.x, deathX: setup.px });
      c.ok('复活前已击败的小怪保持 dead（不被祭坛重置逻辑复活）', after.deadDead === true && after.deadState === 'dead' && after.deadHp === 0, { deadDead: after.deadDead, deadState: after.deadState, deadHp: after.deadHp });
      c.ok('附近存活且未死亡的敌人重置警戒：aggro=false、state=idle、attack=null', after.liveDead === false && after.liveAggro === false && after.liveState === 'idle' && after.liveAttack === null, { liveDead: after.liveDead, liveAggro: after.liveAggro, liveState: after.liveState, liveAttack: after.liveAttack });
      c.ok('存活敌人 alertCooldown 重置为约 1.5s（>0.8）且 attackCooldown 重置为约 1.4s（>1.2，复活后已流逝约 0.1~0.2s）', after.liveAlert > 0.8 && after.liveAlert <= 1.5 && after.liveAtkCd > 1.2 && after.liveAtkCd <= 1.4, { alertCooldown: after.liveAlert, attackCooldown: after.liveAtkCd });
      c.ok('普通战复活计数与资源：adRevives=1、runRevives=1、cpCycle=1、souls=18、corpse=null、kills 仍为 1', after.adRevives === 1 && after.ads.runRevives === 1 && after.ads.checkpointCycleRevives === 1 && after.souls === 18 && after.corpse === null && after.kills === 1, { adRevives: after.adRevives, ads: after.ads, souls: after.souls, corpse: after.corpse, kills: after.kills });
      await H.waitFree(cdp, 2000).catch(() => {});
    });

    await test('E2E-C18', 'C18 合规与本地广告数据：隐私面板 #ad-metrics 数值与埋点汇总一致、同意可切换、无广告卖数值、事件名核对', async (c) => {
      // 汇总 & 事件
      const an = await H.analyticsSummary(cdp);
      const evs = await H.analyticsEventNames(cdp);
      const evCount = (name) => evs.filter((n) => n === name).length;
      c.ok('埋点事件名齐全（展示/点击/请求/完成/取消/失败/复活成功/守护成功）', ['ad_offer_show', 'ad_click', 'ad_request', 'ad_complete', 'ad_cancel', 'ad_fail', 'ad_reward_granted', 'revive_success', 'drop_protect_success'].every((n) => evs.indexOf(n) >= 0), ['ad_offer_show', 'ad_click', 'ad_request', 'ad_complete', 'ad_cancel', 'ad_fail', 'ad_reward_granted', 'revive_success', 'drop_protect_success'].filter((n) => evs.indexOf(n) < 0));
      c.ok('累计 ad_complete = 复活成功 + 守护成功（全部成功发放奖励）', an.totals.adCompletes === an.revive.successes + an.dropProtect.successes && an.totals.adCompletes > 0 && an.revive.completes === an.revive.successes && an.dropProtect.completes === an.dropProtect.successes, { completes: an.totals.adCompletes, revive: an.revive.successes, drop: an.dropProtect.successes });
      c.ok('累计 revive_success / drop_protect_success 与逐条埋点事件数一致（且复活成功≥1、守护成功=2）', an.revive.successes === evCount('revive_success') && an.dropProtect.successes === evCount('drop_protect_success') && an.revive.successes >= 1 && an.dropProtect.successes === 2, { revive: an.revive.successes, reviveEvents: evCount('revive_success'), drop: an.dropProtect.successes, dropEvents: evCount('drop_protect_success') });
      c.ok('累计成功率按请求 = round(successes/requests*1000)/10（若请求数>成功数则 <100%）', an.revive.successRateByRequest === Math.round(an.revive.successes / an.revive.requests * 1000) / 10 && an.revive.requests > an.revive.successes, { requests: an.revive.requests, successes: an.revive.successes, rate: an.revive.successRateByRequest });
      c.note('C11 单次请求场景当时的成功率（按请求）已断言为 100%', '100%');
      c.note('累计广告漏斗（S1 结束）', { revive: an.revive, dropProtect: an.dropProtect });
      // 静态合规：代码/配置无广告解锁
      const cfg = await H.evalJson(cdp, "(function(){var C=AV.CONFIG;return {skillUnlocks:Object.keys(C.skills).map(function(k){return C.skills[k].unlock.type;}), passiveUnlocks:Object.keys(C.passives).map(function(k){return C.passives[k].unlock.type;}), adLabels:C.ads.labels, placements:C.ads.placements};})()");
      c.ok('四个主动技能解锁来源仅为 initial/elite/achievement/boss（无广告）', cfg.skillUnlocks.every((t) => ['initial', 'elite', 'achievement', 'boss', 'challenge'].indexOf(t) >= 0) && cfg.skillUnlocks.indexOf('initial') >= 0, cfg.skillUnlocks);
      c.ok('被动解锁来源仅为 boss/challenge/achievement（无广告）', cfg.passiveUnlocks.every((t) => ['boss', 'challenge', 'achievement'].indexOf(t) >= 0), cfg.passiveUnlocks);
      c.ok('广告位仅 revive / drop_protect（无永久技能/数值商品）', Object.keys(cfg.placements).sort().join(',') === 'drop_protect,revive', Object.keys(cfg.placements));
      // 打开隐私面板
      await openPrivacyFromGame(cdp);
      c.ok('标题 → 隐私与广告面板打开', await H.visibleOf(cdp, '#panel-privacy') && (await cdp.eval("AshenVow.overlay === 'privacy'")));
      c.ok('隐私状态显示已同意 + 本地测试占位 Mock', (await txt(cdp, '#privacy-status')).includes('已同意') && (await txt(cdp, '#privacy-status')).includes('Mock'), await txt(cdp, '#privacy-status'));
      const panelTxt = await txt(cdp, '#panel-privacy');
      c.ok('隐私说明涵盖：无后端/无上传、只主动点击时播放、不自动播放/不强制观看、不会解锁永久技能、拒绝仍可通关', panelTxt.includes('没有后端') && panelTxt.includes('不自动播放') && panelTxt.includes('不会') && panelTxt.includes('永久技能') && panelTxt.includes('完整通关'), panelTxt.slice(0, 200));
      const rows = await H.evalJson(cdp, "Array.from(document.querySelectorAll('#ad-metrics .m-row')).map(function(r){return {k:(r.querySelector('span')||{}).textContent||'', v:(r.querySelector('b')||{}).textContent||''};})");
      const map = {};
      rows.forEach((r) => { map[r.k] = r.v; });
      const rate = (v) => (v === null || v === undefined) ? '—' : v + '%';
      const exp = {
        '广告展示次数（复活）': String(an.revive.offers),
        '广告点击次数': String(an.revive.clicks),
        '广告请求次数': String(an.revive.requests),
        '完整观看次数': String(an.revive.completes),
        '取消 / 失败次数': an.revive.cancels + ' / ' + an.revive.fails,
        '复活成功次数': String(an.revive.successes),
        '复活成功率（按请求）': rate(an.revive.successRateByRequest),
        '复活成功率（按展示）': rate(an.revive.successRateByOffer),
        '守护余火成功次数': String(an.dropProtect.successes),
        '死亡次数': String(an.totals.deaths)
      };
      const mismatches = [];
      Object.keys(exp).forEach((k) => { if (map[k] !== exp[k]) mismatches.push({ key: k, shown: map[k], expected: exp[k] }); });
      c.ok('本地广告数据面板 10 项展示值全部与 analytics.summary() 计算一致', rows.length >= 10 && mismatches.length === 0, { rowCount: rows.length, mismatches, shown: map });
      c.note('面板展示', rows.map((r) => r.k + '=' + r.v).join(' | '));
      c.ok('面板含本地口径声明（非线上真实数据）', (await txt(cdp, '#ad-metrics')).includes('本地口径'), (await txt(cdp, '#ad-metrics')).slice(-80));
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-18-privacy-metrics.png'));
      // 同意切换
      await clickEl(cdp, '#btn-privacy-disable');
      await sleep(220);
      let st = await H.state(cdp);
      c.ok('隐私面板「停用广告」：consent=declined 且状态文案更新', st.save.consent === 'declined' && (await txt(cdp, '#privacy-status')).includes('仅游玩'), { consent: st.save.consent, status: await txt(cdp, '#privacy-status') });
      c.note('撤回同意后 adProvider 调试字段', { adProvider: st.adProvider, adServiceExists: await cdp.eval('!!AshenVow.adService') });
      await clickEl(cdp, '#btn-privacy-enable');
      await sleep(220);
      st = await H.state(cdp);
      c.ok('隐私面板「同意并启用」：consent=granted 且状态恢复', st.save.consent === 'granted' && (await txt(cdp, '#privacy-status')).includes('已同意'), { consent: st.save.consent });
      await clickEl(cdp, '#panel-privacy [data-close-panel]');
      await sleep(220);
      c.ok('关闭隐私面板回到标题', await cdp.eval("AshenVow.overlay === null && AshenVow.scene === 'title'"));
      c.ok('全程无页面异常/console error', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { pageErrors: cdp.pageErrors.slice(0, 3), consoleErrors: cdp.consoleErrors.slice(0, 3) });
      c.note('本会话页面异常', { pageErrors: cdp.pageErrors.length, consoleErrors: cdp.consoleErrors.length });
      c.note('S1 尾声音请求统计', { requests: cdp.requests.length });
    });
  } finally {
    await H.closeCdp(cdp);
  }
}

/* ================================================================== *
 * 会话二（桌面 1280×720，granted）：B9 解锁链 + C12 Boss 复活规则 + 胜利/续玩/新周目
 * ================================================================== */
async function runSession2(srv, report) {
  const cdp = await H.launchOwn({ port: srv.port, width: 1280, height: 720, dpr: 1 });
  try {
    await test('E2E-B9-setup', 'B9 准备：全新 granted 旅程（真实同意/开始/关闭教学）', async (c) => {
      c.ok('启动就绪且无异常', await cdp.eval('window.__ASHEN_READY__ === true') && cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { pageErrors: cdp.pageErrors, consoleErrors: cdp.consoleErrors });
      await H.enterGame(cdp, 'granted');
      c.ok('已同意广告并进入全新旅程（CP0）', await cdp.eval("AshenVow.save.consent === 'granted' && AshenVow.adProviderName() === 'mock' && AshenVow.game.progress.checkpointIndex === 0 && AshenVow.game.progress.stats.kills === 0"));
    });

    await test('E2E-B9a', 'B9 parry_3 → read_eye：真实按住 L + 真实 game.enemyStrike 弹反 3 次解锁被动「识破之眼」', async (c) => {
      c.ok('初始仅有 ember_slash，无被动', (await H.evalJson(cdp, '({s:AshenVow.game.progress.unlockedSkills, p:AshenVow.game.progress.unlockedPassives})')).s.join(',') === 'ember_slash');
      let lastRes = null;
      for (let i = 0; i < 3; i++) {
        lastRes = await H.parryStrike(cdp, { enemyExpr: "(function(){var g=window.AshenVow.game; return g.enemies.list.find(function(en){return en.type==='husk' && !en.dead;});})()", payload: { damage: 12, parryable: true, hitstun: 0.2, knockback: 0 } });
        await sleep(200);
        if (lastRes.unlock) break;
        await sleep(140);
      }
      c.ok('3 次真实弹反后 stats.parries=3', lastRes && lastRes.parries === 3, lastRes && lastRes.parries);
      c.ok('解锁成就 parry_3', lastRes.ach.indexOf('parry_3') >= 0, lastRes.ach);
      c.ok('解锁被动 read_eye 并弹出解锁揭示（余火印记）', lastRes.passives.indexOf('read_eye') >= 0 && lastRes.unlock === true && lastRes.name === '识破之眼', { passives: lastRes.passives, name: lastRes.name, queue: lastRes.queue });
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-23-unlock.png'));
      const names = await H.dismissUnlocks(cdp);
      c.ok('点击继续后回到游戏并应用被动：弹反窗口 0.16s → 0.2s（+25%）', (await H.evalJson(cdp, '({mode:AshenVow.mode, overlay:AshenVow.overlay, parryDuration:AshenVow.game.player.parryDuration, mods:AshenVow.game.player.mods})')).parryDuration === 0.2);
      c.note('解锁揭示卡名称', names);
      await H.waitFree(cdp, 3000).catch(() => {});
    });

    await test('E2E-B9b', 'B9 combo_10 → skyfall：真实 J 轻击 10 连击解锁「归烬·天陨」', async (c) => {
      await H.backdateCooldown(cdp, 181000);
      // 用一只高血量烬骸当沙包（不改变任何奖励/解锁状态，仅布置血量与站位）
      const prep = await H.prepHitTarget(cdp, { type: 'husk', index: 1, hp: 5000, offset: 30 });
      c.ok('测试布置：第二只烬骸作为高血量沙包', !prep.error, prep);
      let info = null;
      for (let i = 0; i < 16; i++) {
        info = await H.evalJson(cdp, "({combo:AshenVow.game.combo.count, pstate:AshenVow.game.player.state, mode:AshenVow.mode, unlock:!!AshenVow.unlockActive, maxCombo:AshenVow.game.progress.stats.maxCombo, sta:AshenVow.game.player.stamina})");
        if (info.unlock || info.combo >= 10) break;
        if (info.pstate !== 'idle' && info.pstate !== 'run') { try { await H.waitFree(cdp, 1500); } catch (e) {} }
        await H.repositionForHit(cdp);
        await cdp.press('KeyJ');
        await sleep(100);
        try {
          await cdp.waitFor("(function(){var a=AshenVow;var p=a.game.player;return (['idle','run'].indexOf(p.state)>=0 || a.unlockActive) && a.game.hitstopMs===0;})()", 1500, 'combo hit settle');
        } catch (e) {}
        await sleep(50);
      }
      info = await H.evalJson(cdp, "({combo:AshenVow.game.combo.count, mode:AshenVow.mode, overlay:AshenVow.overlay, unlock:!!AshenVow.unlockActive, maxCombo:AshenVow.game.progress.stats.maxCombo, ach:Object.keys(AshenVow.game.progress.achievements), skills:AshenVow.game.progress.unlockedSkills.slice(), name:document.getElementById('unlock-name').textContent, queue:AshenVow.unlockQueue.slice()})");
      c.ok('真实 10 连击达成：combo>=10 且 stats.maxCombo>=10', info.combo >= 10 && info.maxCombo >= 10, { combo: info.combo, maxCombo: info.maxCombo });
      c.ok('解锁成就 combo_10', info.ach.indexOf('combo_10') >= 0, info.ach);
      c.ok('解锁主动技能 skyfall 并弹出解锁揭示', info.skills.indexOf('skyfall') >= 0 && info.unlock === true && info.name === '归烬·天陨', { skills: info.skills, name: info.name, queue: info.queue });
      const names = await H.dismissUnlocks(cdp);
      c.ok('关闭解锁揭示回到 playing', await H.evalJson(cdp, "({mode:AshenVow.mode, overlay:AshenVow.overlay})").then((x) => x.mode === 'playing' && x.overlay === null), names);
      await H.waitFree(cdp, 3000).catch(() => {});
    });

    await test('E2E-B9c', 'B9 elite_sentinel → shadow_raid：真实 J 击杀灰铠哨兵解锁「影袭」', async (c) => {
      const info = await H.prepHitTarget(cdp, { type: 'sentinel', index: 0, hp: 10, offset: 36 });
      c.ok('测试布置：哨兵压血到 10 且站在其攻击范围内', !info.error && info.hp === 10, info);
      // 连击测试消耗了大量精力，先补满精力（测试布置）再用真实 J 击杀
      await cdp.eval("(function(){var p=AshenVow.game.player; p.stamina=100; p.state='idle'; p.action=null; p.buffer=null;})()");
      await cdp.press('KeyJ');
      await sleep(120);
      await cdp.waitFor("window.AshenVow.game.enemies.list.find(function(e){return e.type==='sentinel';}).dead === true || window.AshenVow.mode === 'unlock'", 1800, 'sentinel dead');
      await sleep(200);
      const res = await H.evalJson(cdp, "({mode:AshenVow.mode, overlay:AshenVow.overlay, unlock:!!AshenVow.unlockActive, elite:AshenVow.game.progress.eliteDefeated, ach:Object.keys(AshenVow.game.progress.achievements), skills:AshenVow.game.progress.unlockedSkills.slice(), name:document.getElementById('unlock-name').textContent, queue:AshenVow.unlockQueue.slice()})");
      c.ok('灰铠哨兵死亡：eliteDefeated=true', res.elite === true, res.elite);
      c.ok('解锁成就 elite_sentinel', res.ach.indexOf('elite_sentinel') >= 0, res.ach);
      c.ok('解锁主动技能 shadow_raid 并弹出解锁揭示', res.skills.indexOf('shadow_raid') >= 0 && res.unlock === true && res.name === '影袭', { skills: res.skills, name: res.name, queue: res.queue });
      const names = await H.dismissUnlocks(cdp);
      c.ok('关闭解锁揭示回到 playing', await H.evalJson(cdp, "({mode:AshenVow.mode, overlay:AshenVow.overlay})").then((x) => x.mode === 'playing' && x.overlay === null), names);
      await cdp.waitFor("AshenVow.game.player.state === 'idle' || AshenVow.game.player.state === 'run'", 4000, 'player free').catch(() => {});
      await sleep(200);
      S.s2SkillsBeforeBoss = await cdp.eval('AshenVow.game.progress.unlockedSkills.slice()');
      c.note('Boss 前已解锁技能', S.s2SkillsBeforeBoss);
      c.note('Boss 前已解锁被动', await cdp.eval('AshenVow.game.progress.unlockedPassives.slice()'));
    });

    await test('E2E-B9d', 'B9 boss_parry_2 → counter_ember：进入 Boss 战（真实移动到雾门），在 Boss 战中弹反 2 次解锁被动「逆火之躯」', async (c) => {
      // 真实移动触发 Boss 战：站到触发线前，按住 D
      await cdp.eval("(function(){var g=AshenVow.game; var p=g.player; p.x=1300; p.hp=p.maxHp; p.stamina=100; p.state='idle'; p.action=null; p.buffer=null; p.invuln=0;})()");
      await cdp.hold('KeyD', 320);
      await cdp.waitFor('AshenVow.game.bossActive === true', 3500, 'bossActive');
      const b0 = await H.evalJson(cdp, "({bossActive:AshenVow.game.bossActive, px:AshenVow.game.player.x, bx:AshenVow.game.enemies.getBoss().x, hp:AshenVow.game.enemies.getBoss().hp, maxHp:AshenVow.game.enemies.getBoss().maxHp, phase:AshenVow.game.enemies.getBoss().phase, barVisible:!document.getElementById('boss-bar').classList.contains('is-hidden')})");
      c.ok('真实按住 D 越过雾门触发线（x>=1312）进入 Boss 战', b0.bossActive === true && b0.px >= 1312, b0);
      c.ok('Boss 血条 #boss-bar 显示，Boss 满血 380 第一阶段', b0.barVisible === true && b0.hp === 380 && b0.maxHp === 380 && b0.phase === 1, b0);
      // 让 Boss 短暂停手，便于受控弹反（真实 game.enemyStrike + 真实按住 L）
      await cdp.eval("(function(){var b=AshenVow.game.enemies.getBoss(); b.attack=null; b.state='idle'; b._aiBusyAttack=false; if(b.ai&&b.ai.onStagger) b.ai.onStagger(6);})()");
      let last = null;
      for (let i = 0; i < 2; i++) {
        last = await H.parryStrike(cdp, { enemyExpr: "(function(){var g=window.AshenVow.game; return g.enemies.getBoss();})()", payload: { damage: 18, parryable: true, hitstun: 0.3, knockback: 0 }, meta: { attackId: 'double_slash', kind: 'combo' } });
        await sleep(220);
        if (last.unlock) break;
        await sleep(120);
      }
      c.ok('Boss 战中真实弹反 2 次：outcome=parried 且 bossParryCount=2', last.outcome === 'parried' && last.bossParry === 2, last);
      c.ok('完成挑战 boss_parry_2（milestones）并解锁被动 counter_ember', last.milestones.boss_parry_2 === true && last.passives.indexOf('counter_ember') >= 0, { milestones: last.milestones, passives: last.passives });
      c.ok('弹出解锁揭示「逆火之躯」', last.unlock === true && last.name === '逆火之躯', { name: last.name, queue: last.queue });
      const names = await H.dismissUnlocks(cdp);
      const after = await H.evalJson(cdp, "({mode:AshenVow.mode, overlay:AshenVow.overlay, bossActive:AshenVow.game.bossActive, bossParry:AshenVow.game.bossParryCount, counterTimer:AshenVow.game.player.counterTimer, parryDuration:AshenVow.game.player.parryDuration, ads:Object.assign({},AshenVow.game.ads)})");
      c.ok('关闭揭示后仍在 Boss 战（bossActive=true），弹反计数=2', after.mode === 'playing' && after.bossActive === true && after.bossParry === 2, { mode: after.mode, overlay: after.overlay, bossParry: after.bossParry });
      c.ok('未消耗任何广告计数（bossReviveUsed=0, runRevives=0）', after.ads.bossReviveUsed === 0 && after.ads.runRevives === 0, after.ads);
      c.note('解锁揭示', names);
      await cdp.eval("(function(){var b=AshenVow.game.enemies.getBoss(); b.attack=null; b.state='idle'; b._aiBusyAttack=false; if(b.ai&&b.ai.onStagger) b.ai.onStagger(6);})()");
    });

    await test('E2E-C12', 'C12 Boss 战复活规则：二阶保留当前血量/阶段不回满、Boss 战复活上限 1 次、bossReviveUsed=1、冷却回拨后仍禁用并区分原因', async (c) => {
      // 让 Boss 进入第二阶段：压血到 150（<190）等待真实 roar → phase=2
      await cdp.eval("(function(){var g=AshenVow.game; var b=g.enemies.getBoss(); var p=g.player; p.hp=p.maxHp; p.invuln=0; if(b.ai&&b.ai._busyReason==='stagger'){ b.ai._timer=0.01; } b.hp=150; b.attack=null; b.state='idle'; b._aiBusyAttack=false;})()");
      await cdp.waitFor('AshenVow.game.enemies.getBoss().phase === 2', 9000, 'boss phase 2');
      await sleep(300);
      c.ok('Boss 进入第二阶段（phase=2）', await cdp.eval('AshenVow.game.enemies.getBoss().phase === 2'));
      await sleep(300);
      const phaseText = await txt(cdp, '#boss-phase');
      c.ok('HUD #boss-phase 显示第二阶段', phaseText.includes('第二阶段'), phaseText);
      // 固定 Boss 血量 137、阶段 2、停止出招（测试布置：只读观测“不回满/阶段保持”）
      await cdp.eval("(function(){var g=AshenVow.game; var b=g.enemies.getBoss(); var p=g.player; b.hp=137; b.attack=null; b.state='idle'; b._aiBusyAttack=false; b.attackCooldown=999; if(b.ai&&b.ai.onStagger) b.ai.onStagger(8); p.hp=p.maxHp; p.stamina=100; p.invuln=0; p.reviveInvuln=0;})()");
      const pre = await H.evalJson(cdp, "({bossHp:AshenVow.game.enemies.getBoss().hp, bossPhase:AshenVow.game.enemies.getBoss().phase, bossActive:AshenVow.game.bossActive, ads:Object.assign({},AshenVow.game.ads), deaths:AshenVow.game.progress.stats.deaths, elig:AshenVow.game.getReviveEligibility()})");
      c.ok('测试布置：Boss 当前 HP=137、phase=2，玩家无次数限制且广告冷却在测试前已回拨（lastRequestAt<now-100s）', pre.bossHp === 137 && pre.bossPhase === 2 && pre.ads.runRevives === 0 && pre.ads.checkpointCycleRevives === 0 && pre.ads.bossReviveUsed === 0 && (pre.ads.lastRequestAt === 0 || pre.ads.lastRequestAt < Date.now() - 100000), pre);
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-20-boss-phase2.png'));
      // 第一次死亡
      await H.installArmObserver(cdp);
      const d1 = await H.bossStrikeKill(cdp);
      c.ok('测试布置：Boss 战中玩家被真实 enemyStrike 击杀（pendingDeath.bossActive=true）', d1.outcome === 'dead', d1);
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      let s = await readReviveState(cdp);
      c.ok('Boss 战死亡弹窗：pendingDeath.bossActive=true，位置文案含 Boss 战', s.pendingDeath && s.pendingDeath.bossActive === true, s.pendingDeath);
      c.ok('复活描述注明「Boss 保留当前血量」', s.reviveDesc.includes('Boss 保留当前血量'), s.reviveDesc);
      c.ok('首次 Boss 战复活可用', s.reviveDisabled === false && s.eligibility.ok === true, s.eligibility);
      c.ok('Boss 在死亡时未回血（仍 137 / phase 2）', s.bossHp === 137 && s.bossPhase === 2, { hp: s.bossHp, phase: s.bossPhase });
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-21-boss-death.png'));
      // 完整观看复活
      const ov = await H.openMockAd(cdp, '#btn-revive');
      c.ok('Boss 战复活广告覆盖层出现', ov.overlay === true && ov.title === '观看广告复活');
      await H.waitRewardEnabled(cdp);
      await H.clickReward(cdp);
      const r = await readReviveState(cdp);
      c.ok('Boss 战复活成功回到游戏且 Boss 战继续（bossActive=true）', r.mode === 'playing' && r.overlay === null && r.bossActive === true, { mode: r.mode, bossActive: r.bossActive });
      c.ok('Boss 当前 HP 不高于且等于死亡前值（137，不回满）；未变成 380', r.bossHp === 137 && r.bossHp < r.bossMax && r.bossMax === 380, { hp: r.bossHp, max: r.bossMax });
      c.ok('Boss 阶段保持 phase=2', r.bossPhase === 2, r.bossPhase);
      c.ok('ads.bossReviveUsed=1；runRevives=1；checkpointCycleRevives=1；stats.adRevives=1', r.ads.bossReviveUsed === 1 && r.ads.runRevives === 1 && r.ads.checkpointCycleRevives === 1 && r.stats.adRevives === 1, { ads: r.ads, adRevives: r.stats.adRevives });
      c.ok('HP=50、精力=100、复活无敌≈1.5s、位置在死亡处（竞技场内）', r.hp === 50 && r.stamina >= 99 && r.reviveInvuln > 1.0 && r.reviveInvuln <= 1.5 && r.x >= 1308 && r.x <= 1564, { hp: r.hp, sta: r.stamina, invuln: r.reviveInvuln, x: r.x });
      const bossReset = await H.evalJson(cdp, "({state:AshenVow.game.enemies.getBoss().state, attack:AshenVow.game.enemies.getBoss().attack ? AshenVow.game.enemies.getBoss().attack.id : null, alertCooldown:AshenVow.game.enemies.getBoss().alertCooldown})");
      c.ok('Boss 当前出招被中断、回到 idle（重置警戒）', bossReset.state === 'idle' && bossReset.attack === null, bossReset);
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-22-boss-revive.png'));
      // 同一场 Boss 战第二次死亡（未回拨冷却）
      await sleep(300);
      const d2 = await H.bossStrikeKill(cdp);
      c.ok('测试布置：同一场 Boss 战第二次死亡', d2.outcome === 'dead', d2);
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      s = await readReviveState(cdp);
      c.ok('同一场 Boss 战再次死亡：#btn-revive 被禁用', s.reviveDisabled === true && s.eligibility.ok === false);
      c.ok('禁用原因属于次数/冷却限制（含 Boss 战已用/周期/单局/冷却）', ['checkpoint_limit', 'boss_limit', 'run_limit', 'cooldown'].indexOf(s.reviveReasonCode) >= 0 && s.reviveReason.length > 0, { code: s.reviveReasonCode, reason: s.reviveReason, eligibility: s.eligibility });
      c.note('同一场 Boss 战第二次死亡的实际禁用原因', { code: s.reviveReasonCode, eligibility: s.eligibility, reason: s.reviveReason });
      c.ok('ads.bossReviveUsed 仍为 1（本场不超过 1 次）', s.ads.bossReviveUsed === 1 && s.ads.runRevives === 1 && s.stats.adRevives === 1, { ads: s.ads, adRevives: s.stats.adRevives });
      c.ok('Boss 仍保持 HP=137 / phase=2 / bossActive', s.bossHp === 137 && s.bossPhase === 2 && s.bossActive === true, { hp: s.bossHp, phase: s.bossPhase, bossActive: s.bossActive });
      // 回拨 180s 冷却后再看原因
      await H.backdateCooldown(cdp, 181000);
      await sleep(700);
      s = await readReviveState(cdp);
      c.ok('回拨 180s 冷却后：仍被禁用，原因仍为次数限制（非 cooldown）', s.reviveDisabled === true && s.eligibility.ok === false && s.eligibility.reason !== 'cooldown' && s.reviveReason.length > 0, { code: s.reviveReasonCode, eligibility: s.eligibility, reason: s.reviveReason });
      c.ok('回拨后原因明确为 checkpoint_limit（实现优先级：checkpoint_limit → boss_limit → run_limit → cooldown）', s.eligibility.reason === 'checkpoint_limit' && s.reviveReasonCode === 'checkpoint_limit', { reason: s.eligibility.reason, message: s.reviveReason });
      c.note('boss_limit 在当前实现中被 checkpoint_limit 遮蔽（同一次复活同时 +checkpointCycleRevives 与 bossReviveUsed）；AdPolicy 的 boss_limit 逻辑另见 tests/qa/qa-ad-policy.js 单测', 'observed');
      // 禁用按钮点击无效
      await clickEl(cdp, '#btn-revive').catch(() => {});
      await cdp.eval("try{window.AshenVow.el['btn-revive'].click()}catch(e){}");
      await sleep(200);
      s = await readReviveState(cdp);
      c.ok('尝试点击/脚本触发禁用按钮均不会发起第二次 Boss 复活', s.mode === 'dead' && !s.mockOverlay && s.ads.runRevives === 1 && s.ads.bossReviveUsed === 1, { mode: s.mode, mock: s.mockOverlay, ads: s.ads });
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-22b-boss-second-death.png'));
      // 放弃 → 回 CP0，Boss 重置、bossReviveUsed 重置为 0
      await clickEl(cdp, '#btn-give-up');
      await sleep(340);
      const after = await H.evalJson(cdp, "({mode:AshenVow.mode, cp:AshenVow.game.progress.checkpointIndex, bossActive:AshenVow.game.bossActive, bossHp:AshenVow.game.enemies.getBoss().hp, bossPhase:AshenVow.game.enemies.getBoss().phase, ads:Object.assign({},AshenVow.game.ads), x:AshenVow.game.player.x, hp:AshenVow.game.player.hp, maxHp:AshenVow.game.player.maxHp, pstate:AshenVow.game.player.state, pauseState:AshenVow.game.player.state})");
      c.ok('放弃后回 CP0 满状态；Boss 战结束并重置（bossActive=false、HP 回满 380、phase=1）', after.mode === 'playing' && after.cp === 0 && after.bossActive === false && after.bossHp === 380 && after.bossPhase === 1 && after.hp === after.maxHp, { cp: after.cp, bossActive: after.bossActive, hp: after.hp, maxHp: after.maxHp });
      c.ok('回祭坛后 bossReviveUsed 重置 0，runRevives 保留 1', after.ads.bossReviveUsed === 0 && after.ads.runRevives === 1, after.ads);
      await H.waitFree(cdp, 2500).catch(() => {});
    });

    await test('E2E-B9e', 'B9 boss_slayer → finale + ember_heart：真实 J 击杀 Boss → 解锁终式·薪火/余火之心/成就 → 胜利弹窗', async (c) => {
      await H.backdateCooldown(cdp, 181000);
      // 再次真实走入 Boss 战
      await cdp.eval("(function(){var g=AshenVow.game; var p=g.player; p.x=1300; p.state='idle'; p.action=null; p.buffer=null; p.invuln=0; p.hp=p.maxHp;})()");
      await cdp.hold('KeyD', 320);
      await cdp.waitFor('AshenVow.game.bossActive === true', 3500, 'bossActive 2');
      c.ok('再次进入 Boss 战', await cdp.eval('AshenVow.game.bossActive === true && AshenVow.game.enemies.getBoss().hp === 380'));
      // 测试布置：Boss 压血到 8、停止出招、玩家贴近，真实按 J 击杀
      await H.prepHitTarget(cdp, { type: 'boss', index: 0, hp: 8, offset: 42 });
      await cdp.eval("(function(){var g=AshenVow.game; var b=g.enemies.getBoss(); var p=g.player; b.hp=8; b.attackCooldown=999; b.attack=null; b.state='idle'; b._aiBusyAttack=false; if(b.ai&&b.ai.onStagger) b.ai.onStagger(8); p.invuln=5; p.hp=p.maxHp; p.x=b.x-42; p.facing=1; p.state='idle'; p.action=null; p.buffer=null;})()");
      let killed = false;
      for (let i = 0; i < 8; i++) {
        const st = await H.evalJson(cdp, "({dead:AshenVow.game.enemies.getBoss().dead, mode:AshenVow.mode, unlock:!!AshenVow.unlockActive, pstate:AshenVow.game.player.state, hp:AshenVow.game.enemies.getBoss().hp})");
        if (st.dead) { killed = true; break; }
        if (st.pstate !== 'idle' && st.pstate !== 'run') { try { await H.waitFree(cdp, 1200); } catch (e) {} }
        await cdp.eval("(function(){var g=AshenVow.game; var b=g.enemies.getBoss(); var p=g.player; if(!b.dead){ p.x=b.x-42; p.facing=1; } p.state='idle'; p.action=null; p.buffer=null;})()");
        await cdp.press('KeyJ');
        await sleep(120);
        try { await cdp.waitFor("(function(){var a=AshenVow;var p=a.game.player;return (a.game.enemies.getBoss().dead || ['idle','run'].indexOf(p.state)>=0) && a.game.hitstopMs===0;})()", 1600, 'boss hit settle'); } catch (e) {}
        await sleep(80);
      }
      const deadInfo = await H.evalJson(cdp, "({dead:AshenVow.game.enemies.getBoss().dead, bossDefeated:AshenVow.game.progress.bossDefeated, hp:AshenVow.game.enemies.getBoss().hp, mode:AshenVow.mode, overlay:AshenVow.overlay, unlock:!!AshenVow.unlockActive, queue:AshenVow.unlockQueue.slice(), name:document.getElementById('unlock-name').textContent, skills:AshenVow.game.progress.unlockedSkills.slice(), passives:AshenVow.game.progress.unlockedPassives.slice(), ach:Object.keys(AshenVow.game.progress.achievements), bossDefeats:AshenVow.game.progress.stats.bossDefeats})");
      c.ok('测试布置生效：真实 J 命中击杀 Boss（bossDefeated=true）', deadInfo.dead === true && deadInfo.bossDefeated === true && deadInfo.bossDefeats === 1, { dead: deadInfo.dead, bossDefeated: deadInfo.bossDefeated });
      c.ok('解锁成就 boss_slayer', deadInfo.ach.indexOf('boss_slayer') >= 0, deadInfo.ach);
      c.ok('解锁主动技能 finale 与被动 ember_heart', deadInfo.skills.indexOf('finale') >= 0 && deadInfo.passives.indexOf('ember_heart') >= 0, { skills: deadInfo.skills, passives: deadInfo.passives });
      c.ok('弹出解锁揭示队列：终式·薪火 + 余火之心', deadInfo.unlock === true && deadInfo.name === '终式·薪火' && deadInfo.queue.length === 2 && deadInfo.queue[0].id === 'finale' && deadInfo.queue[1].id === 'ember_heart', { queue: deadInfo.queue, name: deadInfo.name });
      await cdp.waitFor("!AshenVow.unlockActive && AshenVow.overlay === 'victory'", 4000, 'victory after unlock queue').catch(async () => {
        const names = await H.dismissUnlocks(cdp);
        await cdp.waitFor("AshenVow.overlay === 'victory'", 3000, 'victory').catch(() => {});
      });
      const names = (await cdp.eval('!!AshenVow.unlockActive')) ? await H.dismissUnlocks(cdp) : [];
      await cdp.waitFor("AshenVow.overlay === 'victory' && AshenVow.mode === 'victory'", 3000, 'victory panel');
      const v = await H.evalJson(cdp, "({mode:AshenVow.mode, overlay:AshenVow.overlay, visible:!document.getElementById('panel-victory').classList.contains('is-hidden'), title:document.getElementById('victory-title').textContent, stats:document.getElementById('victory-stats').textContent, passives:AshenVow.game.progress.unlockedPassives.slice(), maxHp:AshenVow.game.player.maxHp})");
      c.ok('处理解锁揭示后显示 #panel-victory，标题「无冠者已陨落」', v.visible === true && v.mode === 'victory' && v.title === '无冠者已陨落', v);
      c.ok('胜利统计展示且余火之心生效（maxHp=120）', v.stats.includes('广告复活') && v.stats.includes('击败无冠者') && v.maxHp === 120 && v.passives.indexOf('ember_heart') >= 0, { stats: v.stats, maxHp: v.maxHp });
      c.ok('胜利面板三个按钮可见', await cdp.eval("['btn-victory-ngplus','btn-victory-continue','btn-victory-title'].every(function(id){var el=document.getElementById(id); var r=el.getBoundingClientRect(); return r.width>0 && r.height>0 && getComputedStyle(el).display!=='none';})"));
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-24-victory.png'));
      c.ok('通关未使用广告（ads 计数不因 Boss 击杀变化；新周目前 runRevives=1 来自复活测试）', (await H.evalJson(cdp, '({runRevives:AshenVow.game.ads.runRevives, bossReviveUsed:AshenVow.game.ads.bossReviveUsed})')).bossReviveUsed === 0);
      S.s2Victory = true;
      c.note('解锁揭示名称', names);
    });

    await test('E2E-B8c', 'B8c 通关后刷新续玩：技能/被动/成就/Boss 状态持久化；暂停菜单可进入新周目；新周目保留成长并验证 ember_heart 下复活 HP=60/120', async (c) => {
      const saved = await H.saveLocal(cdp);
      c.ok('胜利已写入存档：bossDefeated=true、技能 4 个、被动 3 个、成就含 boss_slayer', saved && saved.progress.bossDefeated === true && saved.progress.unlockedSkills.length === 4 && saved.progress.unlockedPassives.length === 3 && saved.progress.achievements.boss_slayer === true, saved && { skills: saved.progress.unlockedSkills, passives: saved.progress.unlockedPassives, ach: Object.keys(saved.progress.achievements) });
      await H.reload(cdp, { clearStorage: false });
      c.ok('刷新后标题显示继续旅程', (await txt(cdp, '#btn-primary-label')) === '继续旅程');
      const sub = await txt(cdp, '#btn-primary-sub');
      c.ok('副标题展示「已觉醒 4 / 4 战技」等存档摘要', (await txt(cdp, '#save-summary')).includes('4 / 4'), await txt(cdp, '#save-summary'));
      await clickEl(cdp, '#btn-primary');
      await sleep(340);
      const cont = await H.evalJson(cdp, "({mode:AshenVow.mode, overlay:AshenVow.overlay, skills:AshenVow.game.progress.unlockedSkills.slice(), passives:AshenVow.game.progress.unlockedPassives.slice(), ach:Object.keys(AshenVow.game.progress.achievements), bossDefeated:AshenVow.game.progress.bossDefeated, maxHp:AshenVow.game.player.maxHp, cp:AshenVow.game.progress.checkpointIndex, elite:AshenVow.game.progress.eliteDefeated, ads:Object.assign({},AshenVow.game.ads)})");
      c.ok('继续旅程后：4 技能/3 被动/关键成就/精英与 Boss 状态全部保留', cont.mode === 'playing' && cont.skills.join(',') === 'ember_slash,shadow_raid,skyfall,finale' && cont.passives.sort().join(',') === 'counter_ember,ember_heart,read_eye' && cont.bossDefeated === true && cont.elite === true && cont.ach.indexOf('combo_10') >= 0 && cont.ach.indexOf('elite_sentinel') >= 0 && cont.ach.indexOf('boss_slayer') >= 0 && cont.ach.indexOf('parry_3') >= 0, { skills: cont.skills, passives: cont.passives, ach: cont.ach });
      c.ok('余火之心被动在续玩后仍生效（maxHp=120）', cont.maxHp === 120, cont.maxHp);
      c.ok('继续旅程保留广告复活计数（runRevives=1；bossReviveUsed 被继续旅程重置为 0）', cont.ads.runRevives === 1 && cont.ads.bossReviveUsed === 0, cont.ads);
      c.ok('刷新续玩后无页面异常/console error', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { pageErrors: cdp.pageErrors.slice(0, 2), consoleErrors: cdp.consoleErrors.slice(0, 2) });
      await H.waitFree(cdp, 2500).catch(() => {});
      // 暂停菜单 → 新周目
      await cdp.press('Escape'); await sleep(260);
      c.ok('通关后暂停菜单出现「再燃余火 · 新周目」', await cdp.eval("!document.getElementById('btn-pause-ngplus').classList.contains('is-hidden')"));
      await clickEl(cdp, '#btn-pause-ngplus');
      await sleep(360);
      const ng = await H.evalJson(cdp, "({mode:AshenVow.mode, ngPlus:AshenVow.game.progress.ngPlus, cp:AshenVow.game.progress.checkpointIndex, skills:AshenVow.game.progress.unlockedSkills.slice(), passives:AshenVow.game.progress.unlockedPassives.slice(), bossHp:AshenVow.game.enemies.getBoss().hp, bossMax:AshenVow.game.enemies.getBoss().maxHp, ads:Object.assign({},AshenVow.game.ads), x:AshenVow.game.player.x, hp:AshenVow.game.player.hp, maxHp:AshenVow.game.player.maxHp})");
      c.ok('新周目开始：ngPlus=1、回 CP0、保留全部技能/被动/成就', ng.mode === 'playing' && ng.ngPlus === 1 && ng.cp === 0 && ng.skills.length === 4 && ng.passives.length === 3, { mode: ng.mode, ngPlus: ng.ngPlus, skills: ng.skills, passives: ng.passives });
      c.ok('新周目 Boss 生命 +20%（380 → 456）', ng.bossMax === 456 && ng.bossHp === 456, { hp: ng.bossHp, max: ng.bossMax });
      c.ok('新周目重置广告复活计数且玩家满血 120/120', ng.ads.runRevives === 0 && ng.ads.checkpointCycleRevives === 0 && ng.ads.bossReviveUsed === 0 && ng.hp === 120 && ng.maxHp === 120, { ads: ng.ads, hp: ng.hp, maxHp: ng.maxHp });
      await H.waitFree(cdp, 2500).catch(() => {});
      // 新周目 Boss 战死亡 → 完整观看复活 → HP=60/120（有 ember_heart）
      await H.backdateCooldown(cdp, 181000);
      await cdp.eval("(function(){var g=AshenVow.game; var p=g.player; p.x=1300; p.state='idle'; p.action=null; p.buffer=null; p.invuln=0; p.hp=p.maxHp;})()");
      await cdp.hold('KeyD', 320);
      await cdp.waitFor('AshenVow.game.bossActive === true', 3500, 'ngplus boss active');
      await cdp.eval("(function(){var g=AshenVow.game; var b=g.enemies.getBoss(); var p=g.player; b.hp=200; b.attack=null; b.state='idle'; b._aiBusyAttack=false; b.attackCooldown=999; if(b.ai&&b.ai.onStagger) b.ai.onStagger(8); p.hp=p.maxHp; p.invuln=0;})()");
      await H.waitFree(cdp, 2000).catch(() => {});
      const d = await H.bossStrikeKill(cdp);
      c.ok('新周目 Boss 战玩家死亡', d.outcome === 'dead', d);
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      let s = await readReviveState(cdp);
      c.ok('新周目 Boss 战首次复活可用（冷却已回拨、计数已重置）', s.reviveDisabled === false && s.eligibility.ok === true && s.bossMax === 456, { eligibility: s.eligibility, bossMax: s.bossMax });
      const ov = await H.openMockAd(cdp, '#btn-revive');
      c.ok('新周目复活广告覆盖层出现', ov.overlay === true);
      await H.waitRewardEnabled(cdp);
      await H.clickReward(cdp);
      const r = await readReviveState(cdp);
      c.ok('有 ember_heart 时复活 HP = ceil(120×0.5) = 60（maxHp 120）', r.mode === 'playing' && r.hp === 60 && r.maxHp === 120, { hp: r.hp, maxHp: r.maxHp });
      c.ok('新周目 Boss 保留当前血量 200 / 456 且 bossReviveUsed=1', r.bossActive === true && r.bossHp === 200 && r.bossMax === 456 && r.ads.bossReviveUsed === 1, { bossHp: r.bossHp, bossMax: r.bossMax, ads: r.ads });
      c.ok('新周目广告复活计数 runRevives=1、checkpointCycleRevives=1、adRevives 累计 +1', r.ads.runRevives === 1 && r.ads.checkpointCycleRevives === 1, r.ads);
      await cdp.screenshot(path.join(SHOTS, 'qa-e2e-26-ngplus-boss-revive.png'));
      c.ok('新周目全程无页面异常/console error', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { pageErrors: cdp.pageErrors.slice(0, 3), consoleErrors: cdp.consoleErrors.slice(0, 3) });
    });
  } finally {
    await H.closeCdp(cdp);
  }
}

/* ================================================================== *
 * 入口
 * ================================================================== */
(async function main() {
  const t0 = Date.now();
  fs.mkdirSync(SHOTS, { recursive: true });
  let srv = null;
  const report = { startedAt: new Date().toISOString(), node: process.version, platform: process.platform + ' ' + process.arch, sessions: [], results: [], summary: {}, cleanup: {} };
  try {
    srv = await H.startStaticServer(8140);
    console.log('static server: http://127.0.0.1:' + srv.port + ' (pid ' + srv.pid + ', python3 -m http.server)');
    report.port = srv.port;
    await runSession1(srv, report);
    await runSession2(srv, report);
  } catch (e) {
    console.error('FATAL:', e && e.stack || e);
    report.fatal = String(e && e.stack || e);
  } finally {
    if (srv) await srv.stop();
    // 清理校验：端口不再监听
    report.cleanup.serverPort = srv ? srv.port : null;
    report.cleanup.serverAlive = srv ? await fetch('http://127.0.0.1:' + srv.port + '/index.html', { signal: AbortSignal.timeout ? AbortSignal.timeout(800) : undefined }).then(() => true).catch(() => false) : null;
  }
  report.results = results;
  const counts = { passed: 0, failed: 0, skipped: 0, checksPassed: 0, checksFailed: 0 };
  results.forEach((r) => {
    counts[r.status] = (counts[r.status] || 0) + 1;
    r.checks.forEach((ch) => { if (ch.ok) counts.checksPassed++; else counts.checksFailed++; });
  });
  report.summary = counts;
  report.durationMs = Date.now() - t0;
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2));
  console.log('\n========== E2E SUMMARY ==========');
  results.forEach((r) => console.log((r.status === 'passed' ? 'PASS' : (r.status === 'failed' ? 'FAIL' : 'SKIP')) + '  ' + r.id + '  (' + r.checks.filter((c) => c.ok).length + '/' + r.checks.length + ')  ' + r.title));
  console.log('tests: passed=' + counts.passed + ' failed=' + counts.failed + ' skipped=' + counts.skipped + ' | checks: passed=' + counts.checksPassed + ' failed=' + counts.checksFailed + ' | ' + report.durationMs + 'ms');
  console.log('results -> ' + OUT_JSON);
  process.exitCode = counts.failed > 0 ? 1 : 0;
})();
