'use strict';
/* 广告适配器 / AdPolicy / ReviveFSM v1.1 单元测试（fake window.tap，不依赖真机与真实网络） */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const SRC = path.join(__dirname, '..', '..', 'src');
require(path.join(SRC, 'config.js'));
require(path.join(SRC, 'core/ads.js'));
require(path.join(SRC, 'core/mock-ad.js'));
require(path.join(SRC, 'core/revive-fsm.js'));
const AV = globalThis.AV;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- fake window.tap SDK ---------- */
function makeFakeAd(opts) {
  opts = opts || {};
  const ad = {
    loads: 0, shows: 0, destroyed: 0, handlers: {},
    load() {
      ad.loads++;
      if (opts.loadThrows) throw opts.loadThrows;
      if (opts.loadReject) return Promise.reject(opts.loadReject);
      return Promise.resolve();
    },
    show() {
      ad.shows++;
      if (opts.showThrows) throw opts.showThrows;
      if (opts.showReject) return Promise.reject(opts.showReject);
      return Promise.resolve();
    },
    onLoad(fn) { ad.handlers.load = fn; },
    onError(fn) { ad.handlers.error = fn; },
    onClose(fn) { ad.handlers.close = fn; },
    destroy() { ad.destroyed++; }
  };
  return ad;
}
function makeTap(adOpts, factoryOpts) {
  factoryOpts = factoryOpts || {};
  const state = { calls: [], ad: null, ads: [] };
  const tap = {
    createRewardedVideoAd(arg) {
      state.calls.push(arg);
      if (factoryOpts.throwOnCreate) throw new Error('create boom');
      if (factoryOpts.returnNull) return null;
      if (factoryOpts.invalid) return { foo: 1 };
      if (!state.ad) { state.ad = makeFakeAd(adOpts); state.ads.push(state.ad); }
      return state.ad;
    }
  };
  return { tap, state };
}
function withTap(tap, fn) {
  const prev = globalThis.tap;
  globalThis.tap = tap;
  const restore = () => { if (prev === undefined) delete globalThis.tap; else globalThis.tap = prev; };
  let out;
  try { out = fn(); } catch (e) { restore(); throw e; }
  if (out && typeof out.then === 'function') return out.finally(restore);
  restore();
  return out;
}
async function settled(promise) { return promise; }

/* ================= AdService / NullAdService ================= */
test('AdService 基类：默认不可用，showRewarded 异步失败不 reject', async () => {
  const svc = new AV.AdService({});
  assert.equal(svc.isAvailable('revive'), false);
  const res = await svc.showRewarded('revive', {});
  assert.equal(res.status, 'failed');
  assert.equal(res.provider, 'none');
  assert.equal(typeof svc.destroy, 'function');
});

test('NullAdService：isAvailable=false，showRewarded 异步 onFail(NO_HOST)，不伪造成功', async () => {
  const svc = new AV.NullAdService({}, 'NO_HOST');
  assert.equal(svc.isAvailable('revive'), false);
  const fails = [];
  const res = await svc.showRewarded('revive', { onFail: (r) => fails.push(r), onSuccess: () => { throw new Error('no'); } });
  assert.equal(res.status, 'failed');
  assert.equal(res.error.code, 'NO_HOST');
  assert.equal(fails.length, 1);
  assert.ok(fails[0].error.message.includes('当前环境未提供激励视频'));
});

/* ================= TapTapAdService（真实 window.tap 适配） ================= */
test('TapTap：调用 window.tap.createRewardedVideoAd({})——单例、无 adUnitId、无 units，load→show', async () => {
  const { tap, state } = makeTap();
  await withTap(tap, async () => {
    const svc = new AV.TapTapAdService({ timeoutMs: 200 });
    assert.equal(svc.getProviderName(), 'taptap');
    assert.equal(svc.isAvailable('revive'), true);
    assert.equal(svc.isAvailable('altar_blessing'), true);
    assert.equal(svc.isAvailable('unknown'), false);
    const p = svc.showRewarded('revive', {});
    assert.equal(state.calls.length, 1);
    assert.deepEqual(state.calls[0], {});
    await sleep(5);
    assert.equal(state.ad.loads, 1);
    assert.equal(state.ad.shows, 1);
    state.ad.handlers.close({ isEnded: true });
    const res = await p;
    assert.equal(res.status, 'completed');
    assert.equal(res.provider, 'taptap');
    // 第二次复用单例
    const p2 = svc.showRewarded('drop_protect', {});
    await sleep(5);
    assert.equal(state.calls.length, 1);
    assert.equal(state.ad.loads, 2);
    state.ad.handlers.close({ isEnded: true });
    await p2;
    // 无 adUnitId/units 残留在实例上
    assert.equal(svc.units, undefined);
  });
});

test('TapTap：仅 onClose isEnded === true 发奖；false / 缺省 / 字符串 true / 提前关闭 → onCancel 不发奖', async () => {
  for (const payload of [{ isEnded: false }, {}, undefined, { isEnded: 'true' }, { isEnded: 1 }, null]) {
    const { tap, state } = makeTap();
    await withTap(tap, async () => {
      const svc = new AV.TapTapAdService({ timeoutMs: 200 });
      let ok = 0, cancel = 0, fail = 0;
      const p = svc.showRewarded('revive', { onSuccess: () => ok++, onCancel: () => cancel++, onFail: () => fail++ });
      await sleep(5);
      state.ad.handlers.close(payload);
      const res = await p;
      assert.equal(res.status, 'cancelled');
      assert.equal(ok, 0);
      assert.equal(cancel, 1);
      assert.equal(fail, 0);
    });
  }
});

test('TapTap：onError → onFail（错误码 Number 归一：字符串 errCode / 对象 errno），不 reject', async () => {
  for (const [err, code] of [[{ errCode: '2004' }, '2004'], [{ errno: 1004, errCode: '1004' }, '1004'], ['boom', 'AD_ERROR'], [{ errCode: 'abc' }, 'abc']]) {
    const { tap, state } = makeTap();
    await withTap(tap, async () => {
      const svc = new AV.TapTapAdService({ timeoutMs: 200 });
      const fails = [];
      const p = svc.showRewarded('revive', { onFail: (r) => fails.push(r) });
      await sleep(5);
      state.ad.handlers.error(err);
      const res = await p;
      assert.equal(res.status, 'failed');
      assert.equal(res.error.code, code);
      assert.equal(fails.length, 1);
      assert.equal(res.raw, err);
    });
  }
});

test('TapTap：重复 onClose/onError 回调只结算一次（幂等）', async () => {
  const { tap, state } = makeTap();
  await withTap(tap, async () => {
    const svc = new AV.TapTapAdService({ timeoutMs: 200 });
    let ok = 0, fail = 0;
    const p = svc.showRewarded('revive', { onSuccess: () => ok++, onFail: () => fail++ });
    await sleep(5);
    state.ad.handlers.close({ isEnded: true });
    state.ad.handlers.close({ isEnded: true });
    state.ad.handlers.error({ errCode: 2004 });
    await p;
    assert.equal(ok, 1);
    assert.equal(fail, 0);
  });
});

test('TapTap：load reject / show reject / 同步 throw → onFail，不伪造成功', async () => {
  const cases = [
    { adOpts: { loadReject: new Error('load-no-fill') }, code: 'LOAD_FAILED' },
    { adOpts: { showReject: new Error('show-fail') }, code: 'SHOW_FAILED' },
    { adOpts: { loadThrows: new Error('load-throw') }, code: 'LOAD_FAILED' },
    { adOpts: { showThrows: new Error('show-throw') }, code: 'SHOW_FAILED' }
  ];
  for (const c of cases) {
    const { tap, state } = makeTap(c.adOpts);
    await withTap(tap, async () => {
      const svc = new AV.TapTapAdService({ timeoutMs: 200 });
      const res = await svc.showRewarded('revive', {});
      assert.equal(res.status, 'failed');
      assert.equal(res.error.code, c.code);
    });
  }
});

test('TapTap：createRewardedVideoAd 抛错 / 返回 null / 缺 load-show 均失败且不缓存坏实例', async () => {
  const tapThrow = { createRewardedVideoAd() { throw new Error('create boom'); } };
  await withTap(tapThrow, async () => {
    const svc = new AV.TapTapAdService({ timeoutMs: 200 });
    let res = await svc.showRewarded('revive', {});
    assert.equal(res.status, 'failed');
    assert.equal(res.error.code, 'CREATE_FAILED');
  });
  const tapNull = { createRewardedVideoAd() { return null; } };
  await withTap(tapNull, async () => {
    let res = await new AV.TapTapAdService({ timeoutMs: 200 }).showRewarded('revive', {});
    assert.equal(res.error.code, 'CREATE_FAILED');
  });
  // 无效实例不缓存：第一次无效返回 CREATE_FAILED，第二次修复后可正常
  let valid = false;
  const adOk = makeFakeAd();
  const tapFlaky = { createRewardedVideoAd() { return valid ? adOk : { nope: 1 }; } };
  await withTap(tapFlaky, async () => {
    const svc = new AV.TapTapAdService({ timeoutMs: 200 });
    const r1 = await svc.showRewarded('revive', {});
    assert.equal(r1.status, 'failed');
    valid = true;
    const p2 = svc.showRewarded('revive', {});
    await sleep(5);
    adOk.handlers.close({ isEnded: true });
    const r2 = await p2;
    assert.equal(r2.status, 'completed');
  });
});

test('TapTap：启动阶段超时（loadTimeoutMs 可注入）→ TIMEOUT 失败，不再发奖', async () => {
  // 挂起的 load
  const hangTap = { createRewardedVideoAd() { return { load() { return new Promise(() => {}); }, show() { return Promise.resolve(); }, onClose() {}, onError() {} }; } };
  await withTap(hangTap, async () => {
    const svc = new AV.TapTapAdService({ timeoutMs: 25 });
    const res = await svc.showRewarded('revive', {});
    assert.equal(res.status, 'failed');
    assert.equal(res.error.code, 'TIMEOUT');
  });
});

test('TapTap：show 后 close 安全兜底（closeSafetyMs 可注入）→ NO_CLOSE 失败', async () => {
  const { tap } = makeTap();
  await withTap(tap, async () => {
    const svc = new AV.TapTapAdService({ timeoutMs: 200, closeSafetyMs: 25 });
    const res = await svc.showRewarded('revive', {});
    assert.equal(res.status, 'failed');
    assert.equal(res.error.code, 'NO_CLOSE');
  });
});

test('TapTap：并发请求 BUSY 且不干扰当前请求；结束后可复用', async () => {
  const { tap, state } = makeTap();
  await withTap(tap, async () => {
    const svc = new AV.TapTapAdService({ timeoutMs: 200 });
    let ok = 0, fail = 0;
    const p1 = svc.showRewarded('revive', { onSuccess: () => ok++ });
    const r2 = await svc.showRewarded('drop_protect', { onFail: () => fail++ });
    assert.equal(r2.status, 'failed');
    assert.equal(r2.error.code, 'BUSY');
    await sleep(5);
    state.ad.handlers.close({ isEnded: true });
    await p1;
    assert.equal(ok, 1);
    assert.equal(fail, 1);
    // 结束后可再次请求
    const p3 = svc.showRewarded('revive', {});
    await sleep(5);
    state.ad.handlers.close({ isEnded: true });
    assert.equal((await p3).status, 'completed');
  });
});

test('TapTap：hooks 与 handlers 同一函数只调用一次；回调抛错不破坏结算', async () => {
  const { tap, state } = makeTap();
  await withTap(tap, async () => {
    const calls = [];
    const fn = () => { calls.push(1); };
    const svc = new AV.TapTapAdService({ timeoutMs: 200, hooks: { onSuccess: fn } });
    const p = svc.showRewarded('revive', { onSuccess: fn });
    await sleep(5);
    state.ad.handlers.close({ isEnded: true });
    await p;
    assert.equal(calls.length, 1);
    const svc2 = new AV.TapTapAdService({ timeoutMs: 200, hooks: { onSuccess: () => { throw new Error('cb'); } } });
    const p2 = svc2.showRewarded('revive', { onSuccess: () => { throw new Error('cb2'); } });
    await sleep(5);
    state.ad.handlers.close({ isEnded: true });
    const res = await p2;
    assert.equal(res.status, 'completed');
    assert.ok(svc2._lastCallbackError);
  });
});

test('TapTap：destroy 结算在途请求为 cancel 并调用宿主 destroy；无宿主时 isAvailable=false', async () => {
  const { tap, state } = makeTap();
  await withTap(tap, async () => {
    const svc = new AV.TapTapAdService({ timeoutMs: 200 });
    const p = svc.showRewarded('revive', {});
    await sleep(5);
    svc.destroy();
    const res = await p;
    assert.equal(res.status, 'cancelled');
    assert.equal(res.error.code, 'DESTROYED');
    assert.equal(state.ad.destroyed, 1);
    assert.equal(svc.isAvailable('revive'), true);
  });
  await withTap(undefined, () => {
    const svc = new AV.TapTapAdService();
    assert.equal(svc.isAvailable('revive'), false);
    assert.equal(svc.getProviderName(), 'taptap');
  });
});

test('TapTap：兼容错误形态——onError 同步抛出不炸掉调用方？绑定阶段 throw → onFail', async () => {
  const badAd = {
    load: () => Promise.resolve(), show: () => Promise.resolve(),
    onClose(fn) { this._c = fn; }, onError() { throw new Error('bind'); }
  };
  const tap = { createRewardedVideoAd() { return badAd; } };
  await withTap(tap, async () => {
    const svc = new AV.TapTapAdService({ timeoutMs: 200 });
    const p = svc.showRewarded('revive', {});
    await sleep(5);
    // _ensureAd 抛错 → CREATE_FAILED
    const res = await p;
    assert.equal(res.status, 'failed');
  });
});

test('TapTap：不读取 tt 全局与 adUnitId/units（旧占位逻辑已移除）', async () => {
  const prevTt = globalThis.tt;
  globalThis.tt = { createRewardedVideoAd() { throw new Error('tt must not be used'); } };
  try {
    await withTap(undefined, () => {
      const svc = new AV.TapTapAdService({ units: { revive: 'unit-x' } });
      assert.equal(svc.isAvailable('revive'), false);
    });
  } finally { if (prevTt === undefined) delete globalThis.tt; else globalThis.tt = prevTt; }
});

/* ================= createAdService / Mock 隔离 ================= */
test('createAdService：auto 有 window.tap → taptap；无宿主 → 不可用服务（绝不回退 Mock）', async () => {
  const { tap } = makeTap({});
  await withTap(tap, () => {
    const svc = AV.createAdService({ provider: 'auto' });
    assert.equal(svc.getProviderName(), 'taptap');
    assert.equal(svc.isAvailable('revive'), true);
  });
  await withTap(undefined, () => {
    const svc = AV.createAdService({ provider: 'auto' });
    assert.equal(svc.getProviderName(), 'none');
    assert.equal(svc.isAvailable('revive'), false);
    assert.ok(svc instanceof AV.NullAdService);
    // 即使全局注册了 MockAdService，auto 也不得回退 Mock
    assert.ok(globalThis.AV.MockAdService);
    assert.notEqual(svc.getProviderName(), 'mock');
  });
});

test('createAdService：mock 需显式 provider 且在 dev 可用；商店模式（AV_STORE_RELEASE / allowMock:false）禁用 mock', () => {
  const dev = AV.createAdService({ provider: 'mock', doc: null, durationMs: 10 });
  assert.equal(dev.getProviderName(), 'mock');
  assert.equal(dev.isAvailable('revive'), true);
  const prev = globalThis.AV_STORE_RELEASE;
  globalThis.AV_STORE_RELEASE = true;
  try {
    const storeMock = AV.createAdService({ provider: 'mock', doc: null });
    assert.notEqual(storeMock.getProviderName(), 'mock');
    assert.equal(storeMock.isAvailable('revive'), false);
    const storeAuto = AV.createAdService({ provider: 'auto' });
    assert.notEqual(storeAuto.getProviderName(), 'mock');
  } finally {
    if (prev === undefined) delete globalThis.AV_STORE_RELEASE; else globalThis.AV_STORE_RELEASE = prev;
  }
  const noMock = AV.createAdService({ provider: 'mock', allowMock: false, doc: null });
  assert.equal(noMock.getProviderName(), 'none');
});

test('MockAdService（开发/测试）：Node 无 DOM 正常完成/busy/失败/未知 placement', async () => {
  const svc = new AV.MockAdService({ doc: null, durationMs: 5 });
  assert.equal(svc.isAvailable('revive'), true);
  assert.equal(svc.isAvailable('altar_blessing'), true);
  assert.equal(svc.isAvailable('bogus'), false);
  let ok = 0;
  const res = await svc.showRewarded('revive', { onSuccess: () => ok++ });
  assert.equal(res.status, 'completed');
  assert.equal(ok, 1);
  const bad = await svc.showRewarded('bogus', {});
  assert.equal(bad.status, 'failed');
  assert.equal(bad.error.code, 'UNKNOWN_PLACEMENT');
  const failSvc = new AV.MockAdService({ doc: null, durationMs: 5, mode: 'fail' });
  const fr = await failSvc.showRewarded('revive', {});
  assert.equal(fr.status, 'failed');
  assert.equal(fr.error.code, 'SIMULATED_FAIL');
  const cancelSvc = new AV.MockAdService({ doc: null, durationMs: 5, mode: 'cancel' });
  const cr = await cancelSvc.showRewarded('revive', {});
  assert.equal(cr.status, 'cancelled');
  const unSvc = new AV.MockAdService({ doc: null, mode: 'unavailable' });
  assert.equal(unSvc.isAvailable('revive'), false);
  // busy
  const busySvc = new AV.MockAdService({ doc: null, durationMs: 15 });
  const p1 = busySvc.showRewarded('revive', {});
  const p2 = await busySvc.showRewarded('revive', {});
  assert.equal(p2.error.code, 'BUSY');
  await p1;
  assert.equal(busySvc.getMode(), 'complete');
  assert.throws(() => busySvc.setMode('weird'));
});

/* ================= AdPolicy v1.1 ================= */
const LABELS = AV.CONFIG.ads.labels;
function baseAds(over) {
  return Object.assign({
    firstLaunchAt: 0, lastRequestAt: 0, runRevives: 0, bossReviveUsed: 0, bossRekindleUsed: 0,
    runDropProtects: 0, checkpointBlessingUsed: 0, deathsThisJourney: 0, bossFightId: 0
  }, over || {});
}
function baseCtx(over) {
  return Object.assign({ now: 1000000, sessionUptimeMs: 60001, consent: 'granted', hostAvailable: true, bossActive: false, carriedSouls: 10, deathsThisJourney: 0, atAltarPanel: true }, over || {});
}
test('AdPolicy 默认值：20s 冷却 / 60s 首启 / 5·2·2·1 限次 / 3 死重燃 / perBossExtra 1', () => {
  const p = new AV.AdPolicy();
  assert.equal(p.cooldownMs, 20000);
  assert.equal(p.firstLaunchDelayMs, 60000);
  assert.deepEqual(p.limits, { perRun: 5, perBoss: 2, perCheckpoint: 0, perRunDropProtect: 2, perCycleBlessing: 1 });
  assert.equal(p.rekindleAfterDeaths, 3);
  assert.equal(p.perBossExtra, 1);
  assert.equal(AV.AdPolicy.countdownText(12400), '00:13');
  assert.equal(p.countdownText(60000), '01:00');
});

test('AdPolicy：同意/宿主前置——未同意 → no_consent；无宿主 → no_host', () => {
  const p = new AV.AdPolicy();
  let r = p.canRequest('revive', baseAds(), baseCtx({ consent: 'declined' }));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'no_consent');
  assert.equal(r.message, LABELS.noConsent);
  r = p.canRequest('revive', baseAds(), baseCtx({ hostAvailable: false }));
  assert.equal(r.reason, 'no_host');
  assert.equal(r.message, LABELS.noHost);
  // consent 未传（底层调用）不拦截
  r = p.canRequest('revive', baseAds(), baseCtx({ consent: undefined }));
  assert.equal(r.ok, true);
});

test('AdPolicy：首启 60s 双口径——会话 <60s 拒绝 first_launch_gate（无文案）；持久化 firstLaunchAt <60s 也拒绝；满 60s 放行', () => {
  const p = new AV.AdPolicy({ now: () => 1000000 });
  let r = p.canRequest('revive', baseAds(), baseCtx({ sessionUptimeMs: 59999 }));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'first_launch_gate');
  assert.equal(r.message, '');
  assert.equal(r.remainingMs, 1);
  r = p.canRequest('revive', baseAds(), baseCtx({ sessionUptimeMs: 60001 }));
  assert.equal(r.ok, true);
  // 持久化 firstLaunchAt 未满 60s（即使会话已满）
  r = p.canRequest('revive', baseAds({ firstLaunchAt: 1000000 - 59999 }), baseCtx({ now: 1000000, sessionUptimeMs: 60001 }));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'first_launch_gate');
  r = p.canRequest('revive', baseAds({ firstLaunchAt: 1000000 - 60001 }), baseCtx({ now: 1000000, sessionUptimeMs: 60001 }));
  assert.equal(r.ok, true);
  // 三入口同样受 60s 门控
  for (const pl of ['drop_protect', 'altar_blessing']) {
    assert.equal(p.canRequest(pl, baseAds(), baseCtx({ sessionUptimeMs: 59999 })).reason, 'first_launch_gate');
  }
});

test('AdPolicy：冷却 20s 边界（19999 拦截/20000 放行），文案带 MM:SS', () => {
  const p = new AV.AdPolicy();
  let r = p.canRequest('revive', baseAds({ lastRequestAt: 1000000 - 19999 }), baseCtx({ now: 1000000 }));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'cooldown');
  assert.equal(r.remainingMs, 1);
  assert.equal(r.message, LABELS.cooldown.replace('{time}', '00:01'));
  r = p.canRequest('revive', baseAds({ lastRequestAt: 1000000 - 20000 }), baseCtx({ now: 1000000 }));
  assert.equal(r.ok, true);
  r = p.canRequest('altar_blessing', baseAds({ lastRequestAt: 1000000 - 5000 }), baseCtx({ now: 1000000 }));
  assert.equal(r.reason, 'cooldown');
  assert.equal(r.message, '广告冷却中，还剩 00:15');
});

test('AdPolicy：revive 每局 5 次上限；失败/取消不扣次数但写 lastRequestAt 冷却', () => {
  const p = new AV.AdPolicy();
  let ads = baseAds({ runRevives: 4 });
  assert.equal(p.canRequest('revive', ads, baseCtx()).ok, true);
  ads = baseAds({ runRevives: 5 });
  let r = p.canRequest('revive', ads, baseCtx());
  assert.equal(r.reason, 'run_limit');
  assert.equal(r.message, LABELS.runLimit);
  // beginRequest 写 lastRequestAt；applyReviveSuccess 才加次数
  ads = baseAds();
  const begin = p.beginRequest('revive', ads, baseCtx({ now: 123456 }));
  assert.equal(begin.ok, true);
  assert.equal(ads.lastRequestAt, 123456);
  assert.equal(ads.runRevives, 0, 'beginRequest 不扣次数');
  ads.lastRequestAt = 0;
  p.applyReviveSuccess(ads, { bossActive: false, rekindle: false });
  assert.equal(ads.runRevives, 1);
  assert.equal(ads.bossReviveUsed, 0);
});

test('AdPolicy：Boss 常规 ≤2 + 重燃额外 ≤1（总 ≤3）；非重燃第 3 次 boss_limit', () => {
  const p = new AV.AdPolicy();
  // 常规（deaths<3）
  let ads = baseAds({ bossReviveUsed: 2, deathsThisJourney: 2 });
  let r = p.canRequest('revive', ads, baseCtx({ bossActive: true, deathsThisJourney: 2 }));
  assert.equal(r.reason, 'boss_limit');
  assert.equal(r.message, LABELS.bossLimit);
  // 重燃（deaths>=3）且常规 2 次用尽：仍允许 1 次额外重燃
  ads = baseAds({ bossReviveUsed: 2, bossRekindleUsed: 0, deathsThisJourney: 3 });
  r = p.canRequest('revive', ads, baseCtx({ bossActive: true, deathsThisJourney: 3 }));
  assert.equal(r.ok, true);
  // 重燃额度已用：总 3 次用尽 → boss_limit
  ads = baseAds({ bossReviveUsed: 2, bossRekindleUsed: 1, deathsThisJourney: 4 });
  r = p.canRequest('revive', ads, baseCtx({ bossActive: true, deathsThisJourney: 4 }));
  assert.equal(r.reason, 'boss_limit');
  // 重燃从 0 常规开始也可用总 3 次
  ads = baseAds({ deathsThisJourney: 3 });
  r = p.canRequest('revive', ads, baseCtx({ bossActive: true, deathsThisJourney: 3 }));
  assert.equal(r.ok, true);
  p.applyReviveSuccess(ads, { bossActive: true, rekindle: true });
  assert.equal(ads.runRevives, 1);
  assert.equal(ads.bossRekindleUsed, 1);
  assert.equal(ads.bossReviveUsed, 0);
  // 每局 5 次优先于 Boss 上限
  ads = baseAds({ runRevives: 5, deathsThisJourney: 3 });
  r = p.canRequest('revive', ads, baseCtx({ bossActive: true, deathsThisJourney: 3 }));
  assert.equal(r.reason, 'run_limit');
  // 非 Boss 战不看 boss 计数
  ads = baseAds({ bossReviveUsed: 9, deathsThisJourney: 0 });
  assert.equal(p.canRequest('revive', ads, baseCtx({ bossActive: false })).ok, true);
});

test('AdPolicy：drop_protect——携带 0 拒绝 no_souls；每局 ≤2；受冷却；不占 revive 次数', () => {
  const p = new AV.AdPolicy();
  let r = p.canRequest('drop_protect', baseAds(), baseCtx({ carriedSouls: 0 }));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'no_souls');
  r = p.canRequest('drop_protect', baseAds(), baseCtx({ carriedSouls: 12 }));
  assert.equal(r.ok, true);
  const ads = baseAds({ runDropProtects: 1, runRevives: 4, bossReviveUsed: 2 });
  assert.equal(p.canRequest('drop_protect', ads, baseCtx({ carriedSouls: 12, bossActive: true })).ok, true);
  p.applyDropProtectSuccess(ads);
  assert.equal(ads.runDropProtects, 2);
  assert.equal(ads.runRevives, 4);
  r = p.canRequest('drop_protect', ads, baseCtx({ carriedSouls: 12 }));
  assert.equal(r.reason, 'drop_limit');
  assert.equal(r.message, LABELS.dropLimit);
  // 冷却共享
  const ads2 = baseAds({ lastRequestAt: 1000000 - 1000 });
  assert.equal(p.canRequest('drop_protect', ads2, baseCtx({ carriedSouls: 5 })).reason, 'cooldown');
});

test('AdPolicy：altar_blessing——每周期 ≤1；休息由 checkpointBlessingUsed 清零；不占 revive/drop 次数', () => {
  const p = new AV.AdPolicy();
  let r = p.canRequest('altar_blessing', baseAds(), baseCtx({ atAltarPanel: false }));
  assert.equal(r.reason, 'not_at_altar');
  r = p.canRequest('altar_blessing', baseAds(), baseCtx());
  assert.equal(r.ok, true);
  const ads = baseAds({ runRevives: 5, runDropProtects: 9 });
  assert.equal(p.canRequest('altar_blessing', ads, baseCtx()).ok, true);
  p.applyBlessingSuccess(ads);
  assert.equal(ads.checkpointBlessingUsed, 1);
  assert.equal(ads.runRevives, 5);
  assert.equal(ads.runDropProtects, 9);
  r = p.canRequest('altar_blessing', ads, baseCtx());
  assert.equal(r.reason, 'blessing_limit');
  assert.equal(r.message, LABELS.blessingUsed);
  ads.checkpointBlessingUsed = 0;
  assert.equal(p.canRequest('altar_blessing', ads, baseCtx()).ok, true);
  // 未知 placement
  assert.equal(p.canRequest('banner', ads, baseCtx()).reason, 'unknown_placement');
});

test('AdPolicy.beginRequest：canRequest 失败不写 lastRequestAt；成功写 now 并返回 requestAt', () => {
  const p = new AV.AdPolicy();
  let ads = baseAds();
  let r = p.beginRequest('revive', ads, baseCtx({ sessionUptimeMs: 10, now: 1000555 }));
  assert.equal(r.ok, false);
  assert.equal(ads.lastRequestAt, 0);
  r = p.beginRequest('revive', ads, baseCtx({ now: 1000555 }));
  assert.equal(r.ok, true);
  assert.equal(r.requestAt, 1000555);
  assert.equal(ads.lastRequestAt, 1000555);
});

/* ================= ReviveFSM（含祝祷支线） ================= */
test('ReviveFSM：完整死亡复活路径 ALIVE→DEAD→OFFER_REVIVE→AD_PLAYING→REVIVE→ALIVE', () => {
  const fsm = new AV.ReviveFSM();
  assert.equal(fsm.state, 'ALIVE');
  assert.equal(fsm.die({ x: 100, rekindle: true }), 'OFFER_REVIVE');
  assert.deepEqual(fsm.history.map((h) => h.to), ['DEAD', 'OFFER_REVIVE']);
  assert.equal(fsm.beginAd('revive'), 'AD_PLAYING');
  assert.equal(fsm.adSuccess({}), 'REVIVE');
  assert.deepEqual(fsm.context.result, { outcome: 'revive', reason: 'ad' });
  assert.equal(fsm.respawnComplete(), 'ALIVE');
  assert.equal(fsm.context.result, null);
});

test('ReviveFSM：drop_protect 成功 → CHECKPOINT；失败/取消返回 OFFER_REVIVE 并记录 error', () => {
  const f = new AV.ReviveFSM();
  f.die({});
  f.beginAd('drop_protect');
  assert.equal(f.adSuccess({}), 'CHECKPOINT');
  assert.equal(f.context.result.outcome, 'checkpoint');
  assert.equal(f.respawnComplete(), 'ALIVE');
  f.die({});
  f.beginAd('revive');
  assert.equal(f.adCancel({ code: 'USER_CANCELLED' }), 'OFFER_REVIVE');
  assert.equal(f.context.error.kind, 'cancel');
  assert.deepEqual(f.context.error.code, 'USER_CANCELLED');
  assert.equal(f.beginAd('revive'), 'AD_PLAYING');
  assert.equal(f.adFail({ code: 'TIMEOUT' }), 'OFFER_REVIVE');
  assert.equal(f.context.error.kind, 'fail');
});

test('ReviveFSM：chooseCheckpoint 支持 OFFER_REVIVE/DEAD，payload 合并；非法迁移抛错且状态不变', () => {
  const f = new AV.ReviveFSM();
  f.die({});
  assert.equal(f.chooseCheckpoint({ via: 'button' }), 'CHECKPOINT');
  assert.equal(f.context.result.via, 'button');
  assert.equal(f.context.result.reason, 'player_choice');
  assert.equal(f.respawnComplete(), 'ALIVE');
  assert.throws(() => new AV.ReviveFSM().beginAd('revive'), /非法迁移/);
  f.die({});
  assert.throws(() => f.beginAd('altar_blessing'), /非法广告位/);
  assert.throws(() => f.beginAd('bogus'), /非法广告位/);
  f.beginAd('revive');
  const before = f.state;
  assert.throws(() => f.die({}), /非法迁移/);
  assert.equal(f.state, before);
  assert.throws(() => f.respawnComplete(), /非法迁移/);
});

test('ReviveFSM：祭坛祝祷支线 ALIVE→AD_BLESSING→ALIVE（成功/失败/取消），与死亡路径隔离', () => {
  const f = new AV.ReviveFSM();
  assert.equal(f.beginBlessing(), 'AD_BLESSING');
  assert.equal(f.blessingSuccess({ fee: 0 }), 'ALIVE');
  assert.equal(f.context.result.outcome, 'blessing');
  assert.equal(f.context.result.placement, 'altar_blessing');
  assert.equal(f.beginBlessing(), 'AD_BLESSING');
  assert.equal(f.blessingCancel({ code: 'USER_CANCELLED' }), 'ALIVE');
  assert.equal(f.context.error.kind, 'cancel');
  assert.equal(f.beginBlessing(), 'AD_BLESSING');
  assert.equal(f.blessingFail({ code: 'TIMEOUT' }), 'ALIVE');
  assert.equal(f.context.error.kind, 'fail');
  // 非法：非 ALIVE 不能 beginBlessing；不在 AD_BLESSING 不能 blessingSuccess；AD_PLAYING 不能 blessingSuccess
  assert.throws(() => f.blessingSuccess({}), /非法迁移/);
  f.die({});
  assert.throws(() => f.beginBlessing(), /非法迁移/);
  f.beginAd('revive');
  assert.throws(() => f.blessingSuccess({}), /非法迁移/);
  assert.throws(() => f.blessingFail({}), /非法迁移/);
});

test('ReviveFSM：reset 任意状态回 ALIVE 并清空 context；history 记录事件', () => {
  const f = new AV.ReviveFSM();
  f.die({});
  f.beginAd('revive');
  assert.equal(f.reset(), 'ALIVE');
  assert.equal(f.context.ad, null);
  assert.equal(f.context.offer, null);
  assert.equal(f.history[f.history.length - 1].event, 'reset');
  const f2 = new AV.ReviveFSM();
  f2.reset();
  assert.equal(f2.state, 'ALIVE');
  assert.equal(f2.history.length, 1);
});
