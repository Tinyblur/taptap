/**
 * tests/e2e/ads-e2e.js — R-405 TapTap 激励视频广告 / 隐私政策 v2.0 首启同意 专项 E2E。
 * 由 tests/e2e/run-e2e.js 在主流程末尾调用（共享同一无头 Chrome/CDP 会话）。
 * 覆盖 UED v1.5 §14/§15、test-plan §12 AD-01~AD-54 可 mock 覆盖项：
 *   同意弹层三态/撤回重新同意、门禁（同意前 0 广告调用）、首启 60s、第 1 关/未通关/每日/主界面、
 *   奖励位 A（移出优先/撤销兜底/不可用隐藏/620×980 布局/完整观看 rescue/取消/失败/3s 超时/连续失败置灰）、
 *   奖励位 B（用尽态标识/确认弹窗逐字/取消遮层返回键/完整观看 +1 不自动使用/再点使用/取消/失败/2004 冷却）、
 *   每局 A+B≤2、每日≤4、跨日重置、60s 间隔、iOS/Android 错误码、请求/网络审计、幂等防连点、
 *   加载遮罩/暂停计时/静音恢复、三视口不破版与截图。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const MOCK_SRC = `(cfg) => {
  const M = {
    creates: 0, loads: 0, shows: 0, destroyed: 0,
    createImpl: 'ok', // 'ok' | 'throw'（同步抛错）| 'invalid'（返回缺少 load/show 的实例）| 'null'
    loadImpl: 'resolve', showImpl: 'resolve',
    loadReject: { errCode: '1004' }, showReject: { errCode: '1001' },
    errorOnShow: null, closeOnShow: null,
    cbs: { load: [], error: [], close: [] },
    lastOpts: null,
    tap: null,
  };
  Object.assign(M, cfg || {});
  M.fireClose = (res) => { M.cbs.close.slice().forEach((cb) => { try { cb(res); } catch (e) {} }); };
  M.fireError = (err) => { M.cbs.error.slice().forEach((cb) => { try { cb(err); } catch (e) {} }); };
  M.fireLoad = () => { M.cbs.load.slice().forEach((cb) => { try { cb(); } catch (e) {} }); };
  const tap = {
    createRewardedVideoAd(opts) {
      M.creates++;
      M.lastOpts = opts;
      if (M.createImpl === 'throw') throw new Error('mock create throw');
      if (M.createImpl === 'invalid') return {};
      if (M.createImpl === 'null') return null;
      const inst = {
        onLoad(cb) { M.cbs.load.push(cb); },
        onError(cb) { M.cbs.error.push(cb); },
        onClose(cb) { M.cbs.close.push(cb); },
        load() {
          M.loads++;
          if (M.loadImpl === 'reject') return Promise.reject(M.loadReject);
          if (M.loadImpl === 'throw') throw new Error('mock load throw');
          if (M.loadImpl === 'hang') return new Promise(() => {});
          return Promise.resolve();
        },
        show() {
          M.shows++;
          if (M.showImpl === 'reject') return Promise.reject(M.showReject);
          if (M.showImpl === 'throw') throw new Error('mock show throw');
          if (M.showImpl === 'hang') return new Promise(() => {});
          if (M.errorOnShow) {
            const err = M.errorOnShow;
            setTimeout(() => { M.fireError(err); }, 20);
          }
          if (M.closeOnShow) {
            const res = M.closeOnShow;
            setTimeout(() => { M.fireClose(res); }, 25);
          }
          return Promise.resolve();
        },
        destroy() { M.destroyed++; },
      };
      return inst;
    },
  };
  M.tap = tap;
  window.__tapMock = M;
  window.tap = tap;
  return true;
}`;

const AD_DATE_SET = `(ms) => {
  Date.now = () => ms;
  return Date.now();
}`;

const NET_AUDIT_INSTALL = `(() => {
  window.__adNet = { fetch: 0, xhr: 0, ws: 0, beacon: 0 };
  if (window.fetch && !window.__adNetPatched) {
    window.__adNetPatched = true;
    const of = window.fetch;
    window.fetch = function () { window.__adNet.fetch++; return of.apply(this, arguments); };
    const oo = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function () { window.__adNet.xhr++; return oo.apply(this, arguments); };
    const OS = window.WebSocket;
    if (OS) {
      window.WebSocket = function () { window.__adNet.ws++; return new OS(...arguments); };
      window.WebSocket.prototype = OS.prototype;
    }
    if (navigator.sendBeacon) {
      const ob = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = function () { window.__adNet.beacon++; return ob.apply(null, arguments); };
    }
  }
  return true;
})()`;

// R-405 收尾（QA R-03）：权限/设备信息 API 真实包装（经 Page.addScriptToEvaluateOnNewDocument 在页面脚本前注入）。
// 包装 navigator.geolocation.getCurrentPosition / navigator.mediaDevices.getUserMedia /
// navigator.mediaDevices.enumerateDevices（如存在）/ Notification.requestPermission；
// 调用时置 __ddxCalled=true 并计数；audit.runSelfTest() 用临时替换 __ddxOriginal 的方式自检包装会置位
// （不触发真实浏览器权限 API），自检后恢复计数与标志。
const PERM_AUDIT_INIT = `(() => {
  const audit = {
    counts: { geo: 0, gum: 0, enumDevices: 0, notify: 0 },
    wrapped: [],
    failed: [],
    targets: {},
  };
  function wrap(obj, prop, name) {
    try {
      if (!obj || typeof obj[prop] !== 'function') return;
      const orig = obj[prop];
      if (orig.__ddxPermWrapped) {
        audit.wrapped.push(name);
        audit.targets[name] = { obj: obj, prop: prop, fn: orig };
        return;
      }
      const wrapped = function () {
        wrapped.__ddxCalled = true;
        audit.counts[name] = (audit.counts[name] || 0) + 1;
        return wrapped.__ddxOriginal.apply(this, arguments);
      };
      wrapped.__ddxCalled = false;
      wrapped.__ddxPermWrapped = true;
      wrapped.__ddxOriginal = orig;
      let installed = false;
      try {
        obj[prop] = wrapped;
        installed = obj[prop] === wrapped;
      } catch (e) {}
      if (!installed) {
        try {
          Object.defineProperty(obj, prop, { value: wrapped, configurable: true, writable: true });
          installed = obj[prop] === wrapped;
        } catch (e) {}
      }
      if (installed) {
        audit.wrapped.push(name);
        audit.targets[name] = { obj: obj, prop: prop, fn: wrapped };
      } else {
        audit.failed.push(name);
      }
    } catch (e) {
      audit.failed.push(name);
    }
  }
  wrap(navigator.geolocation, 'getCurrentPosition', 'geo');
  if (navigator.mediaDevices) {
    wrap(navigator.mediaDevices, 'getUserMedia', 'gum');
    wrap(navigator.mediaDevices, 'enumerateDevices', 'enumDevices');
  }
  if (window.Notification) wrap(Notification, 'requestPermission', 'notify');
  audit.runSelfTest = function () {
    const names = audit.wrapped.slice();
    if (!names.length) return { ok: false, names: [] };
    const saved = {};
    for (const n of names) saved[n] = audit.counts[n] || 0;
    let ok = true;
    for (const n of names) {
      const t = audit.targets[n];
      const fn = t.fn;
      const orig = fn.__ddxOriginal;
      fn.__ddxOriginal = function () {
        return 'probe';
      };
      let ret;
      try {
        ret = fn.call(t.obj, 'probe');
      } catch (e) {
        ret = 'threw';
      }
      fn.__ddxOriginal = orig;
      if (ret !== 'probe' || fn.__ddxCalled !== true || audit.counts[n] !== saved[n] + 1) ok = false;
    }
    for (const n of names) {
      audit.counts[n] = saved[n];
      audit.targets[n].fn.__ddxCalled = false;
    }
    return { ok: ok, names: names };
  };
  window.__adPerm = audit;
  return true;
})()`;

// R-405 收尾（QA R-04）：从当前局真实状态（含卡槽/临时区/已消除/遮挡）贪心求解可通关动作序列。
// 返回 { won, seed, moves:[{id, kind:'pile'|'temp'}] }；配合真实触摸回放验证 a_pure3 / a_rescue。
const WIN_FROM_STATE = `(maxSeeds) => {
  const D = window.DDX;
  const g = window.__ddx.game;
  const Occ = D.Occlusion;
  const pile = g.tiles.filter((t) => t.state === 'pile');
  const tempInit = g.temp.slice();
  const slotTypesInit = g.slot.tiles.map((t) => t.type);
  function sim(seed) {
    const rng = D.Rng.makeRng(seed);
    const n = pile.length;
    const covers = new Array(n);
    for (let i = 0; i < n; i++) covers[i] = [];
    const coveredCount = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        if (pile[i].layer > pile[j].layer && Occ.rectsIntersect(pile[i], pile[j])) {
          covers[i].push(j);
          coveredCount[j]++;
        }
      }
    }
    const inPlay = new Uint8Array(n).fill(1);
    const clickableCount = Object.create(null);
    for (let i = 0; i < n; i++) {
      if (coveredCount[i] === 0) {
        const t = pile[i].type;
        clickableCount[t] = (clickableCount[t] || 0) + 1;
      }
    }
    const slotCount = Object.create(null);
    let slotTotal = 0;
    for (const t of slotTypesInit) {
      slotCount[t] = (slotCount[t] || 0) + 1;
      slotTotal++;
    }
    const tempLeft = tempInit.map((t) => ({ id: t.id, type: t.type }));
    const moves = [];
    let remaining = n + tempLeft.length;
    while (remaining > 0) {
      let bestScore = -1;
      let best = [];
      for (let i = 0; i < n; i++) {
        if (!inPlay[i] || coveredCount[i] !== 0) continue;
        const type = pile[i].type;
        const sc = slotCount[type] || 0;
        let score = clickableCount[type] || 0;
        if (sc >= 2) score += 1000;
        else if (sc === 1) score += 100;
        if (score > bestScore) {
          bestScore = score;
          best = [{ id: pile[i].id, kind: 'pile' }];
        } else if (score === bestScore) best.push({ id: pile[i].id, kind: 'pile' });
      }
      for (let k = 0; k < tempLeft.length; k++) {
        const type = tempLeft[k].type;
        const sc = slotCount[type] || 0;
        let score = 1;
        if (sc >= 2) score += 1000;
        else if (sc === 1) score += 100;
        if (score > bestScore) {
          bestScore = score;
          best = [{ id: tempLeft[k].id, kind: 'temp' }];
        } else if (score === bestScore) best.push({ id: tempLeft[k].id, kind: 'temp' });
      }
      if (!best.length) return null;
      const pick = best.length === 1 ? best[0] : best[Math.floor(rng.next() * best.length)];
      let type;
      if (pick.kind === 'pile') {
        let idx = -1;
        for (let i = 0; i < n; i++) if (pile[i].id === pick.id) { idx = i; break; }
        if (idx < 0) return null;
        inPlay[idx] = 0;
        type = pile[idx].type;
        clickableCount[type] = (clickableCount[type] || 1) - 1;
        for (const j of covers[idx]) {
          coveredCount[j]--;
          if (coveredCount[j] === 0) {
            const tj = pile[j].type;
            clickableCount[tj] = (clickableCount[tj] || 0) + 1;
          }
        }
      } else {
        let idx = -1;
        for (let k = 0; k < tempLeft.length; k++) if (tempLeft[k].id === pick.id) { idx = k; break; }
        if (idx < 0) return null;
        type = tempLeft[idx].type;
        tempLeft.splice(idx, 1);
      }
      moves.push(pick);
      remaining--;
      slotCount[type] = (slotCount[type] || 0) + 1;
      slotTotal++;
      if (slotCount[type] >= 3) {
        slotCount[type] = 0;
        slotTotal -= 3;
      }
      if (slotTotal >= 7) return null;
    }
    return slotTotal === 0 ? moves : null;
  }
  const max = maxSeeds || 24;
  for (let s = 1; s <= max; s++) {
    const moves = sim(s * 7919 + 17);
    if (moves) return { won: true, seed: s, moves: moves };
  }
  return { won: false };
}`;

const LABELS = {
  out: '看视频广告 · 用移出挽救（本局剩 1 次）',
  undo: '看视频广告 · 用撤销挽救（本局剩 1 次）',
  toastCancel: '需完整观看视频才可获得奖励',
  toastFail: '广告暂时不可用，请稍后再试',
  names: { out: '移出', undo: '撤销', shuffle: '洗牌', hint: '提示' },
};
const confirmTitle = (k) => '看视频广告 · 获得 +1 次' + LABELS.names[k];
const confirmBody = (k) =>
  '观看完整视频广告，可获得 1 次' + LABELS.names[k] +
  '（本局剩 1 次）。使用该道具将计入本局道具使用次数，影响星级。仅完整观看后发放；中途关闭或加载失败不发放，也不扣除任何道具。';

async function runAdsSuite(ctx) {
  const { cdp, check, sleep, SHOT_DIR, INJECT_HELPERS, TEXT_RECORDER, NORMAL_FORCE_LOSE, privacyDocs, PORT } = ctx;
  console.log('\n[E2E R-405 激励视频广告 / 隐私政策 v2.0 同意弹层]');

  const shot = async (name) => {
    await cdp.screenshot(path.join(SHOT_DIR, name));
  };
  const waitReady = async () => {
    const t0 = Date.now();
    let ok = false;
    while (Date.now() - t0 < 20000) {
      ok = await cdp.eval('window.__ready === true').catch(() => false);
      if (ok) break;
      await sleep(150);
    }
    if (ok) {
      await cdp.eval(INJECT_HELPERS);
      await cdp.eval(TEXT_RECORDER);
    }
    return ok;
  };
  const reloadReady = async () => {
    await sleep(120);
    await cdp.eval('window.__ready = false');
    await cdp.send('Page.reload', { ignoreCache: true });
    const ok = await waitReady();
    check('R-405 段：页面重载就绪', ok === true);
    return ok;
  };
  const installMock = async (cfg) => {
    await cdp.eval(`(${MOCK_SRC})(${JSON.stringify(cfg || {})})`);
  };
  const mockPatch = async (patch) => {
    await cdp.eval(`Object.assign(window.__tapMock, ${JSON.stringify(patch || {})})`);
  };
  const mockReset = async () => {
    await cdp.eval(`(() => { const M = window.__tapMock; M.creates = 0; M.loads = 0; M.shows = 0; M.destroyed = 0; return true; })()`);
  };
  const mockCounters = async () =>
    cdp.eval(`(() => { const M = window.__tapMock; return { creates: M.creates, loads: M.loads, shows: M.shows, destroyed: M.destroyed }; })()`);
  const fireClose = async (isEnded) => cdp.eval(`window.__tapMock.fireClose({ isEnded: ${JSON.stringify(isEnded)} })`);
  const fireError = async (err) => cdp.eval(`window.__tapMock.fireError(${JSON.stringify(err)})`);
  const entry = async (slot) => cdp.eval(`window.__ddx.ads ? window.__ddx.ads.entryState(${JSON.stringify(slot || 'a')}) : null`);
  const sceneState = async () => cdp.eval('window.__e2e.sceneState()');
  const forceLose = async () => {
    const info = await cdp.eval(NORMAL_FORCE_LOSE);
    await sleep(820); // 碎裂 600ms + 面板弹出
    return info;
  };
  const startLevel2 = async () => {
    await cdp.eval('window.__ddx.scenes.startLevel(2)');
    await sleep(180);
  };
  const tapOneTile = async () => {
    const id = await cdp.eval('window.__e2e.bestTileId()');
    if (id == null) return false;
    await cdp.eval(`window.__ddx.game.tapPileTile(${JSON.stringify(id)})`);
    await sleep(60);
    return true;
  };
  const clickItem = async (name) => {
    await cdp.touchAt('item', name);
    await sleep(120);
  };
  const clickDialog = async (id) => {
    await cdp.touchAt('dialog', id);
    await sleep(140);
  };
  const rawTouch = async (lx, ly) => {
    const pos = await cdp.eval(`(() => {
      const L = window.__ddx.scenes._internals.getLayout();
      const rect = document.getElementById('game').getBoundingClientRect();
      return { x: rect.left + L.offX + ${JSON.stringify(lx)} * L.scale, y: rect.top + L.offY + ${JSON.stringify(ly)} * L.scale };
    })()`);
    await cdp.touch(pos.x, pos.y);
  };
  const texts = async () => cdp.eval('window.__fillTexts ? window.__fillTexts.slice() : []');
  const clearTexts = async () => cdp.eval('window.__fillTexts = window.__fillTexts || []').then(() => cdp.eval('window.__fillTexts.length = 0'));
  const hasText = async (s) => (await texts()).includes(s);

  // R-405 收尾（QA R-03）：权限包装审计辅助——读取当前文档注入的 __adPerm 包装计数/标志/自检结果。
  const permSnapshot = async () =>
    cdp.eval(`(() => {
      const A = window.__adPerm || null;
      const existing = {};
      const chk = (name, obj, prop) => {
        if (obj && typeof obj[prop] === 'function') {
          existing[name] = { wrapped: !!obj[prop].__ddxPermWrapped, called: !!obj[prop].__ddxCalled };
        }
      };
      chk('geo', navigator.geolocation, 'getCurrentPosition');
      if (navigator.mediaDevices) {
        chk('gum', navigator.mediaDevices, 'getUserMedia');
        chk('enumDevices', navigator.mediaDevices, 'enumerateDevices');
      }
      chk('notify', window.Notification, 'requestPermission');
      return {
        available: !!A,
        counts: A ? A.counts : null,
        wrapped: A ? A.wrapped.slice() : [],
        failed: A ? A.failed.slice() : [],
        existing: existing,
      };
    })()`);
  const checkPermAudit = async (label) => {
    const snap = await permSnapshot();
    const countsZero = !!snap.counts && Object.keys(snap.counts).every((k) => snap.counts[k] === 0);
    const existingOk = Object.keys(snap.existing).every((k) => snap.existing[k].wrapped && !snap.existing[k].called);
    const selfTest = await cdp.eval('window.__adPerm && window.__adPerm.runSelfTest ? window.__adPerm.runSelfTest() : null');
    const after = await permSnapshot();
    const afterZero =
      !!after.counts && Object.keys(after.counts).every((k) => after.counts[k] === 0) &&
      Object.keys(after.existing).every((k) => !after.existing[k].called);
    check(
      label,
      snap.available && countsZero && snap.wrapped.length > 0 && snap.failed.length === 0 &&
        Object.keys(snap.existing).length > 0 && existingOk && !!selfTest && selfTest.ok === true &&
        selfTest.names.length === snap.wrapped.length && afterZero,
      JSON.stringify({ snap, selfTest, after: { counts: after.counts, existing: after.existing } })
    );
  };

  // 日期平移（当前页面会话内绝对偏移，相对 __adBase）
  let baseMs = 0;
  let adOffset = 0;
  const setDateOffset = async (off) => {
    await cdp.eval(`(${AD_DATE_SET})(${JSON.stringify(baseMs + off)})`);
    adOffset = off;
  };
  const advancePastLastAt = async (extra) => {
    const lastAt = await cdp.eval('window.__ddx.ads.lastAt');
    const target = Math.max(adOffset, Math.floor((lastAt || 0) - baseMs + (extra || 60000)));
    await setDateOffset(target);
    return target;
  };
  const shiftRelativeToLastAt = async (delta) => {
    const lastAt = await cdp.eval('window.__ddx.ads.lastAt');
    const target = Math.max(0, Math.floor((lastAt || 0) - baseMs + delta));
    await setDateOffset(target);
    return target;
  };
  const jumpDay = async () => {
    // 平移 +24h（跨北京时间自然日，重置 dayCount 并满足 60s 间隔），用于分段测试/跨日断言
    await setDateOffset(adOffset + 86400000);
    await sleep(80);
    return adOffset;
  };

  // R-405 收尾（QA R-03）：在页面脚本执行前注入权限/设备信息 API 包装（后续所有重载自动生效）。
  const permScriptRes = await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: PERM_AUDIT_INIT });
  const permScriptId = permScriptRes && permScriptRes.identifier;

  // ============================================================ 1. 全新启动：隐私政策 v2.0 首启同意弹层
  await cdp.eval(`(() => {
    ['ddx_privacy_consent','ddx_ads','ddx_progress','ddx_stars','ddx_achv','ddx_daily','ddx_motion','ddx_sound'].forEach((k) => localStorage.removeItem(k));
    localStorage.setItem('ddx_progress', '2');
    localStorage.setItem('ddx_stars', JSON.stringify({ '1': 3 }));
    return true;
  })()`);
  await reloadReady();
  await cdp.eval(TEXT_RECORDER);
  await sleep(320);
  const boot = await cdp.eval(`(() => {
    const I = window.__ddx.scenes._internals;
    return {
      dialog: window.__ddx.scenes.dialog,
      screen: window.__ddx.scenes.screen,
      consent: window.__ddx.ads.getConsent(),
      prompt: window.__ddx.ads.needsConsentPrompt(),
      rawConsent: localStorage.getItem('ddx_privacy_consent'),
      adsRaw: localStorage.getItem('ddx_ads'),
      firstLaunchAt: window.__ddx.ads.firstLaunchAt,
      hasAdsHook: !!window.__ddx.ads,
      hooks: ['available','dayCount','lastAt','firstLaunchAt','runCount','cooldownUntil','failureCount','currentRequest'].every((k) => k in window.__ddx.ads),
      lay: I.getConsentLayout(),
      regs: I.getRegions().map((r) => ({ id: r.id, x: r.x, y: r.y, w: r.w, h: r.h })),
      layout: I.getLayout(),
    };
  })()`);
  const fl0 = boot.firstLaunchAt;
  check(
    'R-405·R2 首次启动弹出隐私政策 v2.0 同意弹层（未决定；ddx_ads 写入 firstLaunchAt；只读钩子齐备）',
    boot.dialog === 'consent' && boot.screen === 'menu' && boot.consent === 'undecided' && boot.prompt === true &&
      boot.rawConsent === null && !!boot.adsRaw && JSON.parse(boot.adsRaw).firstLaunchAt > 0 &&
      boot.firstLaunchAt === JSON.parse(boot.adsRaw).firstLaunchAt && boot.hasAdsHook && boot.hooks,
    JSON.stringify({ dialog: boot.dialog, consent: boot.consent, adsRaw: boot.adsRaw, hooks: boot.hooks })
  );
  check(
    'R-405·R2 ddx_ads 结构仅 6 字段（v/day/dayCount/lastAt/firstLaunchAt/runCount）',
    JSON.stringify(Object.keys(JSON.parse(boot.adsRaw)).sort()) === JSON.stringify(['day','dayCount','firstLaunchAt','lastAt','runCount','v']) &&
      JSON.parse(boot.adsRaw).v === 1 && JSON.parse(boot.adsRaw).dayCount === 0 &&
      JSON.parse(boot.adsRaw).lastAt === 0 && !JSON.parse(boot.adsRaw).runCount.a && !JSON.parse(boot.adsRaw).runCount.b,
    boot.adsRaw
  );
  const consentLay = boot.lay;
  const bottomY = boot.layout.logicalH - boot.layout.safeBottomL - 76;
  const privacyReg = boot.regs.find((r) => r.id === 'privacyEntry');
  check(
    'R-405·UED14.10 同意弹层版式：680×H、x=35..715、顶 y=380、不遮挡 12+/健康忠告、底部隐私入口可见',
    consentLay.panelW === 680 && consentLay.x === 35 && consentLay.top === 380 &&
      consentLay.h <= 1000 && consentLay.top + consentLay.h <= bottomY - 20 + 0.01 &&
      consentLay.top > 368 && consentLay.top + consentLay.h < (privacyReg ? privacyReg.y : bottomY) &&
      consentLay.agree.w === 460 && consentLay.agree.h === 88 &&
      consentLay.decline.w === 460 && consentLay.decline.h === 88 &&
      consentLay.decline.y - (consentLay.agree.y + consentLay.agree.h) === 24,
    JSON.stringify({ lay: consentLay, bottomY, privacyReg })
  );
  const consentTexts = await texts();
  const joinedConsent = consentTexts.join('');
  check(
    'R-405·UED14.10 同意弹层文案逐字（标题/版本/说明/同意并继续/拒绝/隐私政策全文；含 v2.0 全文首段；无「草案」）',
    consentTexts.includes('隐私政策') && consentTexts.includes('v2.0（2026-12-20 生效）') &&
      consentTexts.includes('同意并继续') && consentTexts.includes('拒绝') && consentTexts.includes('隐私政策全文') &&
      consentTexts.includes('《消消星球》隐私政策（v2.0）') &&
      joinedConsent.indexOf('核心玩法无需联网、无需账号即可游玩') >= 0 &&
      joinedConsent.indexOf('本游戏含 TapTap 平台激励视频广告') >= 0 &&
      joinedConsent.indexOf('草案') < 0,
    JSON.stringify(consentTexts.slice(0, 12))
  );
  check(
    'R-405·R2 隐私政策全文 32 行与 docs/privacy-policy-v2.md 第一部分逐字一致（compliance 导出）',
    (await cdp.eval('window.__ddx.scenes.compliance.privacyPolicy')).length === privacyDocs.length &&
      JSON.stringify(await cdp.eval('window.__ddx.scenes.compliance.privacyPolicy')) === JSON.stringify(privacyDocs) &&
      !privacyDocs.join('').includes('草案'),
    'lines=' + privacyDocs.length
  );
  await shot('ads-consent.png');

  // 同意未决定 + tap 已注入：0 广告调用、入口隐藏
  await installMock();
  await sleep(200);
  const noConsentState = await entry('a');
  const mc1 = await mockCounters();
  check(
    'R-405·R2/AD-49 同意弹层未决定 + tap 已注入：create=0/load=0/show=0、入口隐藏（0 广告调用）',
    mc1.creates === 0 && mc1.loads === 0 && mc1.shows === 0 &&
      noConsentState.state === 'hidden' && noConsentState.reason === 'noConsent',
    JSON.stringify({ mc1, noConsentState })
  );

  // 同意弹层正文滚动（wheel 不穿透）
  const scrollOk = await cdp.eval(`(() => {
    const I = window.__ddx.scenes._internals;
    const L = I.getLayout();
    const lay = I.getConsentLayout();
    const rect = document.getElementById('game').getBoundingClientRect();
    const cx = rect.left + L.offX + (lay.x + 340) * L.scale;
    const cy = rect.top + L.offY + (lay.top + lay.bodyTop + lay.bodyH / 2) * L.scale;
    const before = I.getConsentScroll();
    const ev = new WheelEvent('wheel', { deltaY: 180, clientX: cx, clientY: cy, bubbles: true, cancelable: true });
    document.getElementById('game').dispatchEvent(ev);
    return { before, after: I.getConsentScroll(), max: lay.maxScroll, prevented: ev.defaultPrevented };
  })()`);
  check(
    'R-405·UED14.10 同意弹层正文可滚动（wheel 捕获、clamp 在 [0,maxScroll]）',
    scrollOk.max > 0 && scrollOk.after > scrollOk.before && scrollOk.after <= scrollOk.max && scrollOk.prevented === true,
    JSON.stringify(scrollOk)
  );

  // 打开隐私政策全文（叠于同意弹层之上；关闭回同意弹层状态不变）
  await clickDialog('consentFullLink');
  await sleep(250);
  const privOver = await cdp.eval(`(() => {
    const I = window.__ddx.scenes._internals;
    return {
      dialog: window.__ddx.scenes.dialog,
      lay: I.getPrivacyLayout(),
      layout: I.getLayout(),
      consent: window.__ddx.ads.getConsent(),
      raw: localStorage.getItem('ddx_privacy_consent'),
      texts: window.__fillTexts.slice(-80),
    };
  })()`);
  const pvReg = await cdp.eval(`window.__ddx.scenes._internals.getRegions().map((r) => ({ id: r.id, x: r.x, y: r.y, w: r.w, h: r.h }))`);
  const pvToggle = pvReg.find((r) => r.id === 'privacyConsentToggle');
  const pvClose = pvReg.find((r) => r.id === 'privacyCloseBtn');
  const px0 = (750 - privOver.lay.panelW) / 2;
  const py0 = (privOver.layout.logicalH - privOver.lay.h) / 2;
  check(
    'R-405·UED14.11 隐私政策全文弹层（v2.0 两行标题/可滚动/撤回或重新同意按钮/关闭；叠于同意弹层之上）',
    privOver.dialog === 'privacy' && privOver.consent === 'undecided' && privOver.raw === null &&
      privOver.texts.includes('隐私政策') && privOver.texts.includes('v2.0（2026-12-20 生效）') &&
      privOver.texts.includes('同意并开启广告') && privOver.texts.includes('关闭') &&
      privOver.lay.panelW === 640 && privOver.lay.maxScroll > 0 &&
      px0 >= 0 && py0 >= 0 && px0 + privOver.lay.panelW <= 750 && py0 + privOver.lay.h <= privOver.layout.logicalH &&
      pvToggle && pvToggle.w === 460 && pvToggle.h === 88 &&
      pvClose && pvClose.w === 300 && pvClose.h === 88 &&
      pvClose.y - (pvToggle.y + pvToggle.h) === 24,
    JSON.stringify({ dialog: privOver.dialog, lay: privOver.lay, pvToggle, pvClose })
  );
  const privScroll = await cdp.eval(`(() => {
    const I = window.__ddx.scenes._internals;
    const L = I.getLayout();
    const lay = I.getPrivacyLayout();
    const rect = document.getElementById('game').getBoundingClientRect();
    const px = (750 - lay.panelW) / 2, py = (L.logicalH - lay.h) / 2;
    const cx = rect.left + L.offX + (px + 320) * L.scale;
    const cy = rect.top + L.offY + (py + lay.bodyTop + lay.bodyH / 2) * L.scale;
    const before = I.getPrivacyScroll();
    const ev = new WheelEvent('wheel', { deltaY: 200, clientX: cx, clientY: cy, bubbles: true, cancelable: true });
    document.getElementById('game').dispatchEvent(ev);
    return { before, after: I.getPrivacyScroll(), max: lay.maxScroll, prevented: ev.defaultPrevented };
  })()`);
  check(
    'R-405·UED14.11 隐私政策全文弹层正文可滚动（wheel 独立捕获、clamp 在 [0,maxScroll]）',
    privScroll.max > 0 && privScroll.after > privScroll.before && privScroll.after <= privScroll.max && privScroll.prevented === true,
    JSON.stringify(privScroll)
  );
  await shot('ads-privacy-v2.png');
  await clickDialog('privacyCloseBtn');
  await sleep(120);
  check(
    'R-405·UED14.10 关闭隐私全文回到同意弹层且同意状态不变（未决定）',
    (await sceneState()).dialog === 'consent' && (await cdp.eval('window.__ddx.ads.getConsent()')) === 'undecided' &&
      (await cdp.eval(`localStorage.getItem('ddx_privacy_consent')`)) === null
  );

  // 未决定：返回键可关闭进入游戏（不写 agree；核心可玩；下次启动再次弹窗）
  await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await sleep(150);
  await cdp.eval('window.__ddx.scenes.startLevel(2)');
  await sleep(120);
  const undecidedPlay = await cdp.eval(`({ dialog: window.__ddx.scenes.dialog, screen: window.__ddx.scenes.screen, status: window.__ddx.game.status, consent: window.__ddx.ads.getConsent(), raw: localStorage.getItem('ddx_privacy_consent') })`);
  check(
    'R-405·R2/AD-49 未决定：返回键关闭弹层不写 agree、核心玩法可玩（进入第 2 关）、入口隐藏',
    undecidedPlay.dialog === null && undecidedPlay.screen === 'game' && undecidedPlay.status === 'playing' &&
      undecidedPlay.consent === 'undecided' && undecidedPlay.raw === null &&
      (await entry('a')).state === 'hidden',
    JSON.stringify(undecidedPlay)
  );
  await reloadReady();
  await cdp.eval(TEXT_RECORDER);
  await sleep(250);
  check(
    'R-405·R2/AD-49 未决定刷新/下次启动再次弹出同意弹层；firstLaunchAt 不因刷新重置',
    (await sceneState()).dialog === 'consent' && (await cdp.eval('window.__ddx.ads.getConsent()')) === 'undecided' &&
      (await cdp.eval('window.__ddx.ads.firstLaunchAt')) === fl0
  );

  // 拒绝：写 decline JSON + 顶部两行轻提示 + 入口隐藏 + 0 广告调用；刷新不再弹
  await installMock();
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  await sleep(200);
  await clickDialog('consentDecline');
  await sleep(200);
  const declined = await cdp.eval(`(() => {
    const I = window.__ddx.scenes._internals;
    const L = I.getLayout();
    return {
      dialog: window.__ddx.scenes.dialog,
      record: JSON.parse(localStorage.getItem('ddx_privacy_consent') || 'null'),
      consent: window.__ddx.ads.getConsent(),
      toast: I.getConsentToast(),
      texts: window.__fillTexts.slice(),
      xy: window.__fillTextsXY.slice(),
      safeTopL: L.safeTopL,
      entry: window.__ddx.ads.entryState('a'),
      mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows },
    };
  })()`);
  const t1 = declined.xy.find((e) => e.s === '未同意，广告入口已隐藏；');
  const t2 = declined.xy.find((e) => e.s === '核心玩法不受影响，可随时在『隐私政策』中重新选择');
  check(
    'R-405·R2/AD-49 拒绝：写 {version:"v2",choice:"decline",at}；关闭弹层；全部广告入口隐藏；0 广告调用',
    declined.dialog === null && declined.record && declined.record.version === 'v2' && declined.record.choice === 'decline' &&
      typeof declined.record.at === 'number' && declined.consent === 'refused' &&
      declined.entry.state === 'hidden' && declined.mock.creates === 0 && declined.mock.loads === 0 && declined.mock.shows === 0,
    JSON.stringify({ record: declined.record, entry: declined.entry.reason, mock: declined.mock })
  );
  check(
    'R-405·UED14.10 拒绝后顶部轻提示两行逐字（670×108 @顶部安全区+100）',
    !!t1 && !!t2 && Math.abs(t1.y - (declined.safeTopL + 100 + 38)) <= 2 && Math.abs(t2.y - (declined.safeTopL + 100 + 74)) <= 2,
    JSON.stringify({ t1, t2, safeTopL: declined.safeTopL })
  );
  await shot('ads-consent-declined.png');

  await reloadReady();
  await cdp.eval(TEXT_RECORDER);
  await sleep(250);
  const afterDeclineReload = await cdp.eval(`(() => ({
    dialog: window.__ddx.scenes.dialog,
    consent: window.__ddx.ads.getConsent(),
    record: JSON.parse(localStorage.getItem('ddx_privacy_consent') || 'null'),
    firstLaunchAt: window.__ddx.ads.firstLaunchAt,
    prompt: window.__ddx.ads.needsConsentPrompt(),
  }))()`);
  check(
    'R-405·R2/AD-49 拒绝后刷新：不再自动弹层（同版本）、同意状态持久化、firstLaunchAt 不重置',
    afterDeclineReload.dialog === null && afterDeclineReload.consent === 'refused' &&
      afterDeclineReload.record.choice === 'decline' && afterDeclineReload.prompt === false &&
      afterDeclineReload.firstLaunchAt === fl0,
    JSON.stringify(afterDeclineReload)
  );

  // 隐私弹层内重新同意 / 撤回：即时切换标签、写 choice、无需重启；关闭后回 S1
  await cdp.touchAt('privacyEntry');
  await sleep(320);
  await cdp.eval(TEXT_RECORDER);
  await sleep(250);
  const privDecline = await cdp.eval(`({ dialog: window.__ddx.scenes.dialog, texts: window.__fillTexts.slice(), entry: window.__ddx.ads.entryState('a') })`);
  check(
    'R-405·UED14.11 拒绝态打开隐私弹层：显示「同意并开启广告」按钮与 v2.0 全文；入口仍隐藏',
    privDecline.dialog === 'privacy' && privDecline.texts.includes('同意并开启广告') &&
      privDecline.entry.state === 'hidden' && privDecline.entry.reason !== 'ok',
    JSON.stringify({ dialog: privDecline.dialog, entry: privDecline.entry })
  );
  await clickDialog('privacyConsentToggle');
  await sleep(120);
  await cdp.eval(TEXT_RECORDER);
  await sleep(250);
  const privAgreed = await cdp.eval(`(() => ({
    dialog: window.__ddx.scenes.dialog,
    consent: window.__ddx.ads.getConsent(),
    record: JSON.parse(localStorage.getItem('ddx_privacy_consent') || 'null'),
    texts: window.__fillTexts.slice(),
  }))()`);
  check(
    'R-405·UED14.11 隐私弹层点「同意并开启广告」：写 choice:"agree"、弹层不关闭、按钮即时切换「撤回广告同意/关闭广告」',
    privAgreed.dialog === 'privacy' && privAgreed.consent === 'agreed' &&
      privAgreed.record.version === 'v2' && privAgreed.record.choice === 'agree' &&
      privAgreed.texts.includes('撤回广告同意/关闭广告'),
    JSON.stringify({ consent: privAgreed.consent, record: privAgreed.record })
  );
  await clickDialog('privacyConsentToggle');
  await sleep(100);
  const privRevoked = await cdp.eval(`({ dialog: window.__ddx.scenes.dialog, consent: window.__ddx.ads.getConsent(), record: JSON.parse(localStorage.getItem('ddx_privacy_consent') || 'null') })`);
  check(
    'R-405·UED14.11 点「撤回广告同意/关闭广告」：写 choice:"decline"、立即隐藏入口、弹层不关闭',
    privRevoked.dialog === 'privacy' && privRevoked.consent === 'refused' && privRevoked.record.choice === 'decline' &&
      (await entry('a')).state === 'hidden'
  );
  await clickDialog('privacyConsentToggle');
  await sleep(100);
  await clickDialog('privacyCloseBtn');
  await sleep(150);
  check(
    'R-405·UED14.11 重新同意后关闭隐私弹层回 S1；同意状态落盘',
    (await sceneState()).dialog === null && (await cdp.eval('window.__ddx.ads.getConsent()')) === 'agreed'
  );

  // ============================================================ 2. 门禁：首启 60s / 能力 / 在线 / 同意 / 关卡
  baseMs = await cdp.eval('Date.now()');
  adOffset = 0;
  cdp.requests.length = 0; // R-405 请求审计：以下全部广告/隐私操作应 0 新增网络请求
  await installMock();
  await mockReset();
  await cdp.eval(NET_AUDIT_INSTALL);
  await cdp.eval('window.__ddx.scenes.startLevel(2)');
  await sleep(180);
  const fl = await cdp.eval('window.__ddx.ads.firstLaunchAt');
  await setDateOffset(fl - baseMs + 59999);
  const first59 = await entry('a');
  await setDateOffset(fl - baseMs + 60000);
  const first60 = await entry('a');
  check(
    'R-405·AD-04 首启 60s 边界：59.999s 隐藏（firstLaunch）、60s 满足其余条件后可显示（active）',
    first59.state === 'hidden' && first59.reason === 'firstLaunch' && first60.state === 'active',
    JSON.stringify({ first59: first59.reason, first60: first60.state, fl, baseMs })
  );
  const mcLazy = await mockCounters();
  check(
    'R-405·AD-01/AD-49 入口显示不等于创建广告：同意后条件满足时 create/load/show 仍为 0（仅主动点击才创建）',
    mcLazy.creates === 0 && mcLazy.loads === 0 && mcLazy.shows === 0,
    JSON.stringify(mcLazy)
  );

  // 动态无 tap / 仅 tap 无 create / 离线 / 撤回同意
  const dyn = await cdp.eval(`(() => {
    const out = {};
    const tapRef = window.tap;
    delete window.tap;
    out.noTap = window.__ddx.ads.entryState('a');
    window.tap = {};
    out.noCreate = window.__ddx.ads.entryState('a');
    window.tap = { createRewardedVideoAd: 'not-fn' };
    out.badCreate = window.__ddx.ads.entryState('a');
    window.tap = tapRef;
    out.restored = window.__ddx.ads.entryState('a');
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    out.offline = window.__ddx.ads.entryState('a');
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    out.online = window.__ddx.ads.entryState('a');
    return out;
  })()`);
  check(
    'R-405·AD-01/AD-03 能力按需检测不缓存：无 tap / 非函数 create → 隐藏无提示；恢复 tap / 在线恢复后可显示',
    dyn.noTap.reason === 'noCapability' && dyn.noCreate.reason === 'noCapability' &&
      dyn.badCreate.reason === 'noCapability' && dyn.restored.state === 'active' &&
      dyn.offline.reason === 'offline' && dyn.online.state === 'active',
    JSON.stringify(dyn)
  );
  const consentDynamic = await cdp.eval(`(() => {
    const A = window.__ddx.ads;
    const M = window.__tapMock;
    if (M) { M.creates = 0; M.loads = 0; M.shows = 0; }
    localStorage.setItem('ddx_privacy_consent', JSON.stringify({ version: 'v2', choice: 'decline', at: 1 }));
    const declined = A.entryState('a');
    localStorage.setItem('ddx_privacy_consent', 'agreed'); // 旧原型字符串不再视为同意
    const legacyAgreed = A.entryState('a');
    const legacyConsent = A.getConsent();
    const legacyPrompt = A.needsConsentPrompt();
    localStorage.setItem('ddx_privacy_consent', 'agree');
    const legacyAgree = A.entryState('a');
    const legacyMc = M ? { creates: M.creates, loads: M.loads, shows: M.shows } : { creates: 0, loads: 0, shows: 0 };
    A.setConsent('agree');
    const agreed = A.entryState('a');
    return { declined: declined.reason, legacyAgreed: legacyAgreed.state, legacyReason: legacyAgreed.reason, legacyConsent, legacyPrompt, legacyAgree: legacyAgree.state, legacyAgreeReason: legacyAgree.reason, legacyMc, agreed: agreed.state, raw: localStorage.getItem('ddx_privacy_consent') };
  })()`);
  check(
    'R-405·AD-49 同意状态即时生效：decline 隐藏；旧原型字符串 agreed/agree 不再视为同意（未决定/隐藏、0 广告调用）；恢复 agree 后可显示；落盘 v2 JSON',
    consentDynamic.declined === 'noConsent' && consentDynamic.legacyAgreed === 'hidden' && consentDynamic.legacyReason === 'noConsent' &&
      consentDynamic.legacyConsent === 'undecided' && consentDynamic.legacyPrompt === true &&
      consentDynamic.legacyAgree === 'hidden' && consentDynamic.legacyAgreeReason === 'noConsent' &&
      consentDynamic.legacyMc.creates === 0 && consentDynamic.legacyMc.loads === 0 && consentDynamic.legacyMc.shows === 0 &&
      consentDynamic.agreed === 'active' && JSON.parse(consentDynamic.raw).choice === 'agree',
    JSON.stringify(consentDynamic)
  );

  // 关卡上下文：第 1 关（含已通关复玩）、未通关第 1 关前、每日挑战、主界面
  const levelCtx = await cdp.eval(`(() => {
    const S = window.__ddx.scenes;
    const out = {};
    S.startLevel(1);
    out.level1 = window.__ddx.ads.entryState('a');
    out.level1b = window.__ddx.ads.entryState('b');
    S.startDaily();
    out.daily = window.__ddx.ads.entryState('a');
    S.goMenu(true);
    out.menu = window.__ddx.ads.entryState('a');
    const save = S._internals.getSave();
    const oldUnlocked = save.unlocked;
    const oldBest = save.best;
    save.unlocked = 1;
    save.best = {};
    S.startLevel(2);
    out.beforeClear = window.__ddx.ads.entryState('a');
    save.unlocked = oldUnlocked;
    save.best = oldBest;
    out.afterRestore = window.__ddx.ads.entryState('a');
    return out;
  })()`);
  check(
    'R-405·AD-05/AD-30/AD-31 第 1 关始终隐藏（含复玩）、未通关第 1 关前隐藏、每日挑战/主界面隐藏；第 2 关恢复',
    levelCtx.level1.state === 'hidden' && levelCtx.level1.reason === 'level1' &&
      levelCtx.level1b.state === 'hidden' && levelCtx.daily.reason === 'notNormalLevel' &&
      levelCtx.menu.reason === 'notNormalLevel' && levelCtx.beforeClear.reason === 'firstLevelNotCleared' &&
      levelCtx.afterRestore.state === 'active',
    JSON.stringify(levelCtx)
  );

  // ============================================================ 3. 奖励位 B：用尽态标识 / 确认弹窗 / 完整观看 +1
  await cdp.eval('window.__ddx.ads.newRun()');
  await startLevel2();
  await tapOneTile();
  await mockReset();
  await installMock(); // 新 mock 实例：验证懒创建与单例复用
  await mockReset();
  await tapOneTile();
  await cdp.eval(TEXT_RECORDER);
  await sleep(260);

  // 四类道具逐一：剩余 0 且可立即使用 → active + 「广告/视频」标识 + 确认弹窗逐字 + 取消无变化
  let fourOk = true;
  const fourDetail = [];
  for (const name of ['out', 'undo', 'shuffle', 'hint']) {
    await cdp.eval(`window.__ddx.game.items[${JSON.stringify(name)}] = 0`);
    if (name === 'out' && (await cdp.eval('window.__ddx.game.slot.tiles.length')) === 0) await tapOneTile();
    await sleep(120);
    await cdp.eval(TEXT_RECORDER);
    await sleep(200);
    const before = await cdp.eval(`(() => { const A = window.__ddx.ads; const I = window.__ddx.scenes._internals; const g = window.__ddx.game; return { state: I.getAdConfirm(), entry: I.getAdsEntryState('b'), itemsUsed: g.itemsUsed, charges: g.items[${JSON.stringify(name)}], texts: window.__fillTexts.slice(), mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows } }; })()`);
    await clickItem(name);
    const open = await cdp.eval(`(() => { const I = window.__ddx.scenes._internals; return { dialog: window.__ddx.scenes.dialog, confirm: I.getAdConfirm(), texts: window.__fillTexts.slice(-80), lay: I.getAdConfirmLayout(), regions: I.getRegions().map(r=>({id:r.id,x:r.x,y:r.y,w:r.w,h:r.h})), charges: window.__ddx.game.items[${JSON.stringify(name)}], itemsUsed: window.__ddx.game.itemsUsed, mock: { loads: window.__tapMock.loads, shows: window.__tapMock.shows } }; })()`);
    const title = confirmTitle(name);
    const body = confirmBody(name);
    const bodyTexts = open.texts.join('');
    const watchReg = open.regions.find((r) => r.id === 'adConfirmWatch');
    const cancelReg = open.regions.find((r) => r.id === 'adConfirmCancel');
    const ok =
      before.entry.state === 'active' && before.texts.includes('广告/视频') &&
      open.dialog === 'adConfirm' && open.confirm && open.confirm.item === name &&
      open.texts.includes(title) && bodyTexts.indexOf(body) >= 0 &&
      open.texts.includes('观看广告') && open.texts.includes('取消') && open.texts.includes('广告/视频') &&
      open.lay.w === 620 && open.lay.h === 660 &&
      watchReg && watchReg.w === 300 && watchReg.h === 104 && cancelReg && cancelReg.w === 300 && cancelReg.h === 88 &&
      cancelReg.y - (watchReg.y + watchReg.h) === 24 &&
      open.charges === 0 && open.itemsUsed === before.itemsUsed && open.mock.loads === before.mock.loads && open.mock.shows === before.mock.shows;
    if (!ok) {
      fourOk = false;
      fourDetail.push({ name, titleOk: open.texts.includes(title), bodyOk: bodyTexts.indexOf(body) >= 0, watchReg, cancelReg, charges: open.charges, itemsUsed: open.itemsUsed });
    }
    // 取消：无变化、不计次数、不请求广告
    if (name === 'out') await shot('ads-b-confirm.png');
    await clickDialog('adConfirmCancel');
    await sleep(80);
    const closed = await cdp.eval(`({ dialog: window.__ddx.scenes.dialog, confirm: window.__ddx.scenes._internals.getAdConfirm(), charges: window.__ddx.game.items[${JSON.stringify(name)}], itemsUsed: window.__ddx.game.itemsUsed, loads: window.__tapMock.loads, shows: window.__tapMock.shows, dayCount: window.__ddx.ads.dayCount })`);
    if (!(closed.dialog === null && closed.confirm === null && closed.charges === 0 && closed.itemsUsed === before.itemsUsed && closed.loads === 0 && closed.shows === 0 && closed.dayCount === 0)) {
      fourOk = false;
      fourDetail.push({ name, closed });
    }
  }
  check(
    'R-405·AD-14/15/48/R1 四类道具用尽态均显示「广告/视频」标识；点击弹 620×660 确认弹窗（标题/正文/按钮逐字）；取消无变化/0 请求',
    fourOk,
    JSON.stringify(fourDetail)
  );

  // 弹窗关闭语义：点击遮层取消、返回键取消
  await cdp.eval(`window.__ddx.game.items.hint = 0`);
  await sleep(120);
  await clickItem('hint');
  check('R-405·AD-15 点击用尽道具进入确认弹窗（不直接播放广告）', (await sceneState()).dialog === 'adConfirm');
  await rawTouch(10, 10);
  await sleep(160);
  const maskClosed = await cdp.eval(`({ dialog: window.__ddx.scenes.dialog, confirm: window.__ddx.scenes._internals.getAdConfirm(), hint: window.__ddx.game.items.hint, loads: window.__tapMock.loads, shows: window.__tapMock.shows })`);
  check(
    'R-405·UED14.5 确认弹窗点击遮层 = 取消（不播放/不扣次数/不请求广告）',
    maskClosed.dialog === null && maskClosed.confirm === null && maskClosed.hint === 0 && maskClosed.loads === 0 && maskClosed.shows === 0,
    JSON.stringify(maskClosed)
  );
  await clickItem('hint');
  await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await sleep(150);
  const escClosed = await cdp.eval(`({ dialog: window.__ddx.scenes.dialog, confirm: window.__ddx.scenes._internals.getAdConfirm(), hint: window.__ddx.game.items.hint })`);
  check(
    'R-405·UED14.5 确认弹窗返回键（Escape）= 取消（不播放/不扣次数）',
    escClosed.dialog === null && escClosed.confirm === null && escClosed.hint === 0,
    JSON.stringify(escClosed)
  );

  // 完整观看 B：加载遮罩/暂停计时/静音；+1 不自动使用；徽标更新；幂等防连点；不额外 Toast
  await mockPatch({ loadImpl: 'resolve', showImpl: 'hang', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  await mockReset();
  await cdp.eval(TEXT_RECORDER);
  await sleep(180);
  const beforeB = await cdp.eval(`(() => { const g = window.__ddx.game; return { charges: g.items.hint, itemsUsed: g.itemsUsed, dayCount: window.__ddx.ads.dayCount, elapsed: g.getElapsedMs(), mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows } }; })()`);
  await shot('ads-b-badge.png');
  await clickItem('hint');
  await clickDialog('adConfirmWatch');
  await sleep(60);
  // 连点第二下「观看广告」（弹窗已关/加载中，必须忽略）：按原按钮中心逻辑坐标再点一次
  const watchCenter = await cdp.eval(`(() => { const I = window.__ddx.scenes._internals; const L = I.getLayout(); const lay = I.getAdConfirmLayout(); const px = (L.W - lay.w) / 2; const py = (L.logicalH - lay.h) / 2; return { x: px + lay.watch.x + lay.watch.w / 2, y: py + lay.watch.y + lay.watch.h / 2 }; })()`);
  await rawTouch(watchCenter.x, watchCenter.y);
  await sleep(100);
  const watchStillThere = await cdp.eval(`!!window.__ddx.scenes._internals.getRegions().find((x) => x.id === 'adConfirmWatch')`);
  const loading = await cdp.eval(`(() => {
    const g = window.__ddx.game;
    const A = window.__ddx.ads;
    const I = window.__ddx.scenes._internals;
    return {
      dialog: window.__ddx.scenes.dialog,
      req: A.currentRequest,
      loading: A.isLoading(),
      paused: g.paused,
      suppressed: window.__ddx.audio.isSuppressed(),
      elapsed: g.getElapsedMs(),
      texts: window.__fillTexts.slice(-80),
      mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows },
      watchStillThere: !!I.getRegions().find((x) => x.id === 'adConfirmWatch'),
    };
  })()`);
  await sleep(320);
  const elapsedWhile = await cdp.eval('window.__ddx.game.getElapsedMs()');
  check(
    'R-405·UED14.6/AD-32 点击「观看广告」：关闭弹窗进入加载遮罩（广告加载中…/请稍候）、锁定输入、暂停计时与音效、仅 1 次 create/load/show',
    loading.dialog === null && loading.req && loading.loading === true && loading.paused === true &&
      loading.suppressed === true && loading.texts.includes('广告加载中…') && loading.texts.includes('请稍候') &&
      loading.mock.creates === 1 && loading.mock.loads === 1 && loading.mock.shows === 1 && watchStillThere === false &&
      Math.abs(elapsedWhile - loading.elapsed) < 25,
    JSON.stringify(Object.assign({}, loading, { texts: loading.texts.filter((t) => /广告|请稍候/.test(t)), elapsedWhile }))
  );
  await shot('ads-loading.png');
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  await sleep(120);
  await fireClose(true);
  await sleep(180);
  const afterB = await cdp.eval(`(() => {
    const g = window.__ddx.game;
    const A = window.__ddx.ads;
    const I = window.__ddx.scenes._internals;
    return {
      charges: g.items.hint,
      itemsUsed: g.itemsUsed,
      dayCount: A.dayCount,
      runCount: A.runCount,
      lastAt: A.lastAt,
      lastOutcome: A.lastOutcome,
      req: A.currentRequest,
      paused: g.paused,
      suppressed: window.__ddx.audio.isSuppressed(),
      toast: I.getToast(),
      texts: window.__fillTexts.slice(-40),
      elapsed: g.getElapsedMs(),
    };
  })()`);
  await sleep(160);
  const elapsedAfter = await cdp.eval('window.__ddx.game.getElapsedMs()');
  check(
    'R-405·AD-16/AD-26 完整观看（isEnded:true）后：道具 +1（不自动使用，itemsUsed 仍 0，徽标下一帧即更新）、本局 B 计 1、dayCount+1、不额外弹 Toast、恢复计时/音效',
    afterB.charges === 1 && afterB.itemsUsed === 0 && afterB.dayCount === beforeB.dayCount + 1 &&
      afterB.runCount.b === 1 && afterB.lastOutcome === 'rewarded' && afterB.lastAt > 0 &&
      afterB.req === null && afterB.paused === false && afterB.suppressed === false &&
      afterB.toast === null && elapsedAfter > afterB.elapsed,
    JSON.stringify(Object.assign({}, afterB, { texts: afterB.texts.filter((t) => /广告|观看|次数/.test(t)), elapsedAfter }))
  );
  await mockPatch({ showImpl: 'resolve' });
  // 重复回调/重复 onError 幂等
  await fireClose(true);
  await fireError({ errCode: '1004' });
  await sleep(120);
  const dupB = await cdp.eval(`({ charges: window.__ddx.game.items.hint, dayCount: window.__ddx.ads.dayCount, runCount: window.__ddx.ads.runCount, lastOutcome: window.__ddx.ads.lastOutcome })`);
  check(
    'R-405·AD-13/AD-34 重复 onClose/onError 回调幂等：不重复发奖/不重复计日/不误判失败',
    dupB.charges === 1 && dupB.dayCount === afterB.dayCount && dupB.runCount.b === 1 && dupB.lastOutcome === 'rewarded',
    JSON.stringify(dupB)
  );
  // 再次点击使用：正常扣次 + itemsUsed+1；B 每局已用后隐藏入口，回退普通用尽态
  await sleep(420);
  await clickItem('hint');
  const usedB = await cdp.eval(`(() => { const g = window.__ddx.game; const I = window.__ddx.scenes._internals; return { charges: g.items.hint, itemsUsed: g.itemsUsed, dialog: window.__ddx.scenes.dialog, entry: I.getAdsEntryState('b') }; })()`);
  check(
    'R-405·AD-16/AD-27 奖励道具再次点击正常使用：扣次、itemsUsed+1（计入星级）；本局 B 已用后入口隐藏',
    usedB.charges === 0 && usedB.itemsUsed === 1 && usedB.dialog === null &&
      usedB.entry.state === 'hidden' && usedB.entry.reason === 'runLimit',
    JSON.stringify(usedB)
  );
  await sleep(360);
  await cdp.eval(TEXT_RECORDER);
  await sleep(160);
  await clickItem('hint');
  const usedAgain = await cdp.eval(`({ dialog: window.__ddx.scenes.dialog, toast: window.__ddx.scenes._internals.getToast(), texts: window.__fillTexts.slice(-30) })`);
  check(
    'R-405·AD-18/AD-48 每局 B≤1：再次点击用尽道具不弹确认/不请求广告，回退 v1.1 普通提示「提示次数已用完」',
    usedAgain.dialog === null && usedAgain.toast && usedAgain.toast.text === '提示次数已用完' && usedAgain.toast.ad === false,
    JSON.stringify({ dialog: usedAgain.dialog, toast: usedAgain.toast })
  );

  // ============================================================ 4. 奖励位 B：取消 / 失败 / 60s 间隔 / 2004 冷却
  await startLevel2(); // 新局重置 runCount/failure/cooldown
  await tapOneTile();
  await cdp.eval('window.__ddx.game.items.hint = 0');
  await advancePastLastAt(60000);
  await mockPatch({ loadImpl: 'resolve', showImpl: 'resolve', errorOnShow: null, closeOnShow: null });
  await mockReset();
  const dayBeforeCancel = await cdp.eval('window.__ddx.ads.dayCount');
  await clickItem('hint');
  await clickDialog('adConfirmWatch');
  await sleep(120);
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  await sleep(80);
  await fireClose(false);
  await sleep(180);
  const cancelledB = await cdp.eval(`(() => { const g = window.__ddx.game; const A = window.__ddx.ads; const I = window.__ddx.scenes._internals; return { charges: g.items.hint, itemsUsed: g.itemsUsed, dayCount: A.dayCount, runCount: A.runCount, lastAt: A.lastAt, lastOutcome: A.lastOutcome, failure: A.failureCount, req: A.currentRequest, paused: g.paused, suppressed: window.__ddx.audio.isSuppressed(), toast: I.getToast(), entry: I.getAdsEntryState('b'), texts: window.__fillTexts.slice(-30) }; })()`);
  check(
    'R-405·AD-10/AD-17 中途关闭（isEnded:false）：不发奖/不扣道具/不计本局与每日次数；Toast「需完整观看视频才可获得奖励」；更新 lastAt；入口因 60s 间隔隐藏',
    cancelledB.charges === 0 && cancelledB.itemsUsed === 0 && cancelledB.dayCount === dayBeforeCancel &&
      cancelledB.runCount.b === 0 && cancelledB.failure === 0 && cancelledB.lastOutcome === 'cancelled' &&
      cancelledB.lastAt > 0 && cancelledB.req === null && cancelledB.paused === false && cancelledB.suppressed === false &&
      cancelledB.toast && cancelledB.toast.text === LABELS.toastCancel &&
      cancelledB.entry.state === 'hidden' && cancelledB.entry.reason === 'interval',
    JSON.stringify(Object.assign({}, cancelledB, { texts: cancelledB.texts.filter((t) => /广告|观看|完成/.test(t)) }))
  );
  // 60s 间隔 59/60s 边界：59.999s 隐藏，60s 恢复可用
  await shiftRelativeToLastAt(59999);
  await sleep(120);
  const int59 = await entry('b');
  await mockReset();
  await clickItem('hint');
  const int59click = await cdp.eval(`({ dialog: window.__ddx.scenes.dialog, loads: window.__tapMock.loads, shows: window.__tapMock.shows })`);
  await shiftRelativeToLastAt(60000);
  const int60 = await entry('b');
  check(
    'R-405·AD-21/AD-22 60s 间隔边界：距 lastAt 59.999s 隐藏（不弹确认/0 请求）、60s 恢复 active',
    int59.state === 'hidden' && int59.reason === 'interval' && int59click.dialog === null &&
      int59click.loads === 0 && int59click.shows === 0 && int60.state === 'active',
    JSON.stringify({ int59: int59.reason, int59click, int60: int60.state })
  );

  // B 加载失败（Android {errno:-1, errCode:1004} 错误码归一）
  await mockPatch({ loadImpl: 'reject', loadReject: { errno: -1, errCode: 1004 } });
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  await sleep(100);
  await clickItem('hint');
  await clickDialog('adConfirmWatch');
  await sleep(220);
  const failLoadB = await cdp.eval(`(() => { const g = window.__ddx.game; const A = window.__ddx.ads; const I = window.__ddx.scenes._internals; return { charges: g.items.hint, itemsUsed: g.itemsUsed, dayCount: A.dayCount, runCount: A.runCount, failure: A.failureCount, lastErrorCode: A.lastErrorCode, lastOutcome: A.lastOutcome, req: A.currentRequest, paused: g.paused, suppressed: window.__ddx.audio.isSuppressed(), toast: I.getToast(), entry: I.getAdsEntryState('b'), slots: A.slots }; })()`);
  check(
    'R-405·AD-11/AD-36 B load reject（Android {errno:-1,errCode:1004}）：走失败降级，Toast「广告暂时不可用，请稍后再试」，不发奖不扣次数，lastErrorCode=1004',
    failLoadB.charges === 0 && failLoadB.itemsUsed === 0 && failLoadB.dayCount === dayBeforeCancel &&
      failLoadB.runCount.b === 0 && failLoadB.failure === 1 && failLoadB.lastErrorCode === 1004 &&
      failLoadB.lastOutcome === 'failed' && failLoadB.req === null && failLoadB.paused === false &&
      failLoadB.suppressed === false && failLoadB.toast && failLoadB.toast.text === LABELS.toastFail &&
      failLoadB.entry.state === 'hidden' && failLoadB.entry.reason === 'interval',
    JSON.stringify(failLoadB)
  );

  // 第二次失败：iOS 错误码 2004（字符串）→ 置灰冷却 30s；30s 后间隔未满回隐藏，60s 后可重试
  await shiftRelativeToLastAt(60000);
  await mockPatch({ loadImpl: 'resolve', showImpl: 'resolve', errorOnShow: { errCode: '2004' } });
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  await sleep(100);
  await clickItem('hint');
  await clickDialog('adConfirmWatch');
  await sleep(240);
  const freqB = await cdp.eval(`(() => { const A = window.__ddx.ads; const g = window.__ddx.game; const I = window.__ddx.scenes._internals; return { charges: g.items.hint, itemsUsed: g.itemsUsed, failure: A.failureCount, lastErrorCode: A.lastErrorCode, lastAt: A.lastAt, state: I.getAdsEntryState('b'), slots: A.slots, cooldownUntil: A.cooldownUntil, toast: I.getToast(), paused: g.paused, suppressed: window.__ddx.audio.isSuppressed(), req: A.currentRequest }; })()`);
  check(
    'R-405·AD-11/AD-36 平台频控 2004（iOS 字符串）：错误码归一 2004 → 本局入口置灰冷却 30s（620×980 保留位），不发奖',
    freqB.charges === 0 && freqB.itemsUsed === 0 && freqB.failure === 2 && freqB.lastErrorCode === 2004 &&
      freqB.state.state === 'grey' && freqB.state.visible === true &&
      freqB.slots.b.cooldownUntil === freqB.lastAt + 30000 &&
      freqB.slots.b.greyUntil === freqB.lastAt + 30000 &&
      freqB.cooldownUntil === freqB.lastAt + 30000 &&
      freqB.toast && freqB.toast.text === LABELS.toastFail && freqB.paused === false && freqB.suppressed === false && freqB.req === null,
    JSON.stringify(freqB)
  );
  // 点击置灰入口：仅 Toast、不请求广告
  await mockPatch({ errorOnShow: null });
  await mockReset();
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  await sleep(120);
  await clickItem('hint');
  await sleep(120);
  const greyClickB = await cdp.eval(`(() => ({ dialog: window.__ddx.scenes.dialog, toast: window.__ddx.scenes._internals.getToast(), mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows }, entry: window.__ddx.scenes._internals.getAdsEntryState('b') }))()`);
  check(
    'R-405·UED14.1 置灰态点击：仅 Toast「广告暂时不可用，请稍后再试」，不请求广告、不弹确认、不改状态',
    greyClickB.dialog === null && greyClickB.toast && greyClickB.toast.text === LABELS.toastFail &&
      greyClickB.mock.creates === 0 && greyClickB.mock.loads === 0 && greyClickB.mock.shows === 0 &&
      greyClickB.entry.state === 'grey',
    JSON.stringify(greyClickB)
  );
  await shiftRelativeToLastAt(30001);
  const grey30 = await entry('b');
  await shiftRelativeToLastAt(60000);
  const grey60 = await entry('b');
  check(
    'R-405·AD-11/AD-55 冷却边界：30s 置灰结束但 60s 间隔未到 → 回隐藏（不占位）；60s 后可重试（active）',
    grey30.state === 'hidden' && grey30.reason === 'interval' && grey60.state === 'active',
    JSON.stringify({ grey30: grey30.state, grey30Reason: grey30.reason, grey60: grey60.state })
  );

  // ============================================================ 5. 奖励位 A：布局（620×980）/ 移出优先 / 完整观看 rescue
  await jumpDay(); // 跨日：dayCount 归零（本段需 3 次成功，留出每日上限余量）
  await startLevel2(); // 新局：重置 runCount/failure/cooldown
  await advancePastLastAt(60000);
  await mockPatch({ loadImpl: 'resolve', showImpl: 'hang', errorOnShow: null, closeOnShow: null });
  await mockReset();
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  await sleep(140);
  await forceLose();
  const aOut = await cdp.eval(`(() => {
    const I = window.__ddx.scenes._internals;
    const L = I.getLayout();
    const regs = I.getRegions();
    const find = (id) => regs.find((r) => r.id === id) || null;
    const py = (L.logicalH - 980) / 2;
    const px = (750 - 620) / 2;
    return {
      logicalH: L.logicalH, py, px,
      ad: find('resultAdRescue'), rescue: find('resultRescue'), share: find('resultShare'), menu: find('resultMenu'), retry: find('resultRetry'),
      entry: I.getAdRescueEntry(),
      ads: window.__ddx.ads.entryState('a'),
      texts: window.__fillTexts.slice(-80),
      status: window.__ddx.game.status,
      result: window.__ddx.scenes.result ? { win: window.__ddx.scenes.result.win } : null,
    };
  })()`);
  check(
    'R-405·AD-07/AD-08/UED14.3 失败面板 A 移出优先：620×980 布局（广告 540×108 @y624..732、分享 y756..844、回主页 y892/命中 848..936、间距≥24）、文案逐字、带「广告/视频」',
    aOut.entry && aOut.entry.item === 'out' && aOut.entry.state === 'active' &&
      aOut.texts.includes(LABELS.out) && aOut.texts.includes('广告/视频') &&
      aOut.ad && aOut.ad.w === 540 && aOut.ad.h === 108 && Math.abs(aOut.ad.y - (aOut.py + 624)) <= 1 &&
      aOut.rescue && aOut.rescue.w === 460 && aOut.rescue.h === 88 && Math.abs(aOut.rescue.y - (aOut.py + 512)) <= 1 &&
      Math.abs(aOut.share.y - (aOut.py + 756)) <= 1 && aOut.share.w === 300 && aOut.share.h === 88 &&
      Math.abs(aOut.menu.y - (aOut.py + 848)) <= 1 && aOut.menu.w === 220 && aOut.menu.h === 88 &&
      aOut.retry && aOut.ad.y - (aOut.rescue.y + aOut.rescue.h) >= 24 &&
      aOut.share.y - (aOut.ad.y + aOut.ad.h) >= 24 &&
      aOut.ad.x >= 0 && aOut.ad.x + aOut.ad.w <= 750 && aOut.ad.y >= 0 && aOut.ad.y + aOut.ad.h <= aOut.logicalH,
    JSON.stringify({ ad: aOut.ad, rescue: aOut.rescue, share: aOut.share, menu: aOut.menu, entry: aOut.entry })
  );
  await shot('ads-a-rescue.png');
  await cdp.eval(TEXT_RECORDER);
  await sleep(120);
  await cdp.touchAt('result', 'adRescue');
  await sleep(80);
  const aLoading = await cdp.eval(`(() => ({ req: window.__ddx.ads.currentRequest, loading: window.__ddx.ads.isLoading(), status: window.__ddx.game.status, result: window.__ddx.scenes.result ? window.__ddx.scenes.result.win : 'none', suppressed: window.__ddx.audio.isSuppressed(), mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows }, texts: window.__fillTexts.slice(-40) }))()`);
  check(
    'R-405·UED14.3/14.6 点击 A 广告挽救：无需二次确认，直接进入加载遮罩（失败态保持、计时停表、音效静音）、复用单例（不重复 create）',
    aLoading.req && aLoading.loading === true && aLoading.status === 'lost' && aLoading.result === false &&
      aLoading.suppressed === true && aLoading.mock.creates === 0 && aLoading.mock.loads === 1 && aLoading.mock.shows === 1 &&
      aLoading.texts.includes('广告加载中…'),
    JSON.stringify(aLoading)
  );
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  await sleep(80);
  await fireClose(true);
  await sleep(220);
  const aRewarded = await cdp.eval(`(() => {
    const g = window.__ddx.game;
    const A = window.__ddx.ads;
    const I = window.__ddx.scenes._internals;
    const D = window.DDX;
    const ach = D.Achievements.evaluate({ event: 'win', level: 2, stars: 2, itemUses: g.itemsUsed, rescued: g.rescuedThisRun, maxCombo: 0, bestStars: {} }, {});
    return {
      status: g.status, slotLen: g.slot.tiles.length, tempLen: g.temp.length,
      itemsOut: g.items.out, itemsUndo: g.items.undo, itemsUsed: g.itemsUsed, rescued: g.rescuedThisRun,
      result: window.__ddx.scenes.result, paused: g.paused, suppressed: window.__ddx.audio.isSuppressed(),
      req: A.currentRequest, dayCount: A.dayCount, runCount: A.runCount, lastOutcome: A.lastOutcome,
      aRescueAch: ach.includes('a_rescue'), toast: I.getToast(), texts: window.__fillTexts.slice(-30),
    };
  })()`);
  check(
    'R-405·AD-09/AD-27/AD-29 完整观看 A：临时 +1 立即 rescue()，不耗原有次数（out 仍 0、undo 仍 1），关闭失败结算回对局，itemsUsed+1、rescuedThisRun、可触发 a_rescue；不额外 Toast',
    aRewarded.status === 'playing' && aRewarded.result === null && aRewarded.slotLen === 4 && aRewarded.tempLen === 3 &&
      aRewarded.itemsOut === 0 && aRewarded.itemsUndo === 1 && aRewarded.itemsUsed === 1 && aRewarded.rescued === true &&
      aRewarded.aRescueAch === true && aRewarded.dayCount === 1 && aRewarded.runCount.a === 1 &&
      aRewarded.lastOutcome === 'rewarded' && aRewarded.req === null && aRewarded.paused === false && aRewarded.suppressed === false &&
      !(aRewarded.toast && aRewarded.toast.ad === true),
    JSON.stringify(aRewarded)
  );

  // 同局 A+B 合计 ≤2：A 已用后新失败无 A 广告入口（回 620×840）；B 在 60s 后可补一次，成功后本局 A/B 均隐藏
  await advancePastLastAt(60000);
  await cdp.eval('window.__ddx.game.items.hint = 0');
  await tapOneTile();
  await cdp.eval(TEXT_RECORDER);
  await mockReset();
  await mockPatch({ showImpl: 'resolve', closeOnShow: { isEnded: true } });
  await clickItem('hint');
  await clickDialog('adConfirmWatch');
  await sleep(240);
  await mockPatch({ closeOnShow: null });
  const abRun = await cdp.eval(`(() => ({ runCount: window.__ddx.ads.runCount, dayCount: window.__ddx.ads.dayCount, hint: window.__ddx.game.items.hint, itemsUsed: window.__ddx.game.itemsUsed }))()`);
  await forceLose();
  const aSecond = await cdp.eval(`(() => { const I = window.__ddx.scenes._internals; const L = I.getLayout(); const regs = I.getRegions(); const py = (L.logicalH - 840) / 2; return { ad: !!regs.find((r) => r.id === 'resultAdRescue'), share: regs.find((r) => r.id === 'resultShare'), menu: regs.find((r) => r.id === 'resultMenu'), py, entry: I.getAdsEntryState('a'), texts: window.__fillTexts.slice(-40) }; })()`);
  check(
    'R-405·AD-12/AD-19 每局 A≤1/B≤1 合计≤2：同局 A+B 各成功 1 次后，再次失败 A 隐藏且面板回 620×840；runCount={a:1,b:1}',
    abRun.runCount.a === 1 && abRun.runCount.b === 1 && abRun.dayCount === 2 && abRun.hint === 1 && abRun.itemsUsed === 1 &&
      aSecond.ad === false && aSecond.entry.state === 'hidden' && aSecond.entry.reason === 'runLimit' &&
      Math.abs(aSecond.share.y - (aSecond.py + 616)) <= 1 &&
      Math.abs(aSecond.menu.y - (aSecond.py + 708)) <= 1,
    JSON.stringify({ abRun, aSecond: { ad: aSecond.ad, entry: aSecond.entry.reason, share: aSecond.share, menu: aSecond.menu } })
  );

  // 新局重置每局计数（重开/下一关）且 A 恢复；先测撤销兜底（临时区满 → 移出不可用）
  await startLevel2();
  await advancePastLastAt(60000);
  await tapOneTile(); // 历史可撤销（未消除）
  await forceLose();
  await cdp.eval(`(() => { const g = window.__ddx.game; const moved = g.slot.tiles.splice(0, 3); moved.forEach((t) => { t.state = 'temp'; g.temp.push(t); }); return true; })()`);
  await sleep(60);
  await cdp.eval(TEXT_RECORDER);
  await sleep(200);
  const aUndo = await cdp.eval(`(() => { const I = window.__ddx.scenes._internals; const g = window.__ddx.game; return { entry: I.getAdRescueEntry(), texts: window.__fillTexts.slice(-80), temp: g.temp.length, slot: g.slot.tiles.length, undo: g.items.undo, used: g.itemsUsed, dayCount: window.__ddx.ads.dayCount }; })()`);
  check(
    'R-405·AD-07 撤销兜底：移出不可用（临时区满）且撤销可用 → 文案「看视频广告 · 用撤销挽救（本局剩 1 次）」',
    aUndo.entry && aUndo.entry.item === 'undo' && aUndo.texts.includes(LABELS.undo) &&
      aUndo.temp === 3 && aUndo.slot === 4,
    JSON.stringify({ entry: aUndo.entry, temp: aUndo.temp, slot: aUndo.slot })
  );
  await mockPatch({ closeOnShow: null });
  await mockReset();
  await cdp.touchAt('result', 'adRescue');
  await sleep(80);
  await fireClose(true);
  await sleep(200);
  const aUndoAfter = await cdp.eval(`(() => { const g = window.__ddx.game; return { status: g.status, undo: g.items.undo, itemsUsed: g.itemsUsed, rescued: g.rescuedThisRun, temp: g.temp.length, dayCount: window.__ddx.ads.dayCount, runCount: window.__ddx.ads.runCount, result: window.__ddx.scenes.result }; })()`);
  check(
    'R-405·AD-09 撤销兜底发奖：临时 +1 并 rescue()（不耗原有 undo 次数），itemsUsed+1、rescuedThisRun、回对局',
    aUndoAfter.status === 'playing' && aUndoAfter.undo === 1 && aUndoAfter.itemsUsed === 1 &&
      aUndoAfter.rescued === true && aUndoAfter.result === null && aUndoAfter.runCount.a === 1 &&
      aUndoAfter.dayCount === aUndo.dayCount + 1,
    JSON.stringify(aUndoAfter)
  );

  // 两者均不可用：不显示且不占位（面板 620×840）
  await startLevel2();
  await advancePastLastAt(60000);
  await forceLose();
  await cdp.eval(`(() => { const g = window.__ddx.game; const moved = g.slot.tiles.splice(0); moved.forEach((t) => { t.state = 'temp'; g.temp.push(t); }); g.history = []; return true; })()`);
  await sleep(200);
  await cdp.eval(TEXT_RECORDER);
  await sleep(180);
  const aNone = await cdp.eval(`(() => { const I = window.__ddx.scenes._internals; const L = I.getLayout(); const regs = I.getRegions(); const py = (L.logicalH - 840) / 2; return { entry: I.getAdRescueEntry(), ad: !!regs.find((r) => r.id === 'resultAdRescue'), shareY: regs.find((r) => r.id === 'resultShare').y, menuY: regs.find((r) => r.id === 'resultMenu').y, py, hasAdText: window.__fillTexts.some((t) => t.indexOf('看视频广告') >= 0) }; })()`);
  check(
    'R-405·AD-07/AD-08 A 两道具均不可用：不显示且不占位（面板回 620×840，无广告文案）',
    aNone.entry === null && aNone.ad === false && aNone.hasAdText === false &&
      Math.abs(aNone.shareY - (aNone.py + 616)) <= 1 && Math.abs(aNone.menuY - (aNone.py + 708)) <= 1,
    JSON.stringify(aNone)
  );

  // A 中途关闭：不发奖 + Toast 取消 + 失败面板保持；Toast 位于顶部安全区+140；面板回 840
  await startLevel2();
  await advancePastLastAt(60000);
  await mockPatch({ loadImpl: 'resolve', showImpl: 'resolve', errorOnShow: null, closeOnShow: null });
  await mockReset();
  await forceLose();
  const dayBeforeACancel = await cdp.eval('window.__ddx.ads.dayCount');
  await cdp.touchAt('result', 'adRescue');
  await sleep(120);
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  await sleep(80);
  await fireClose(false);
  await sleep(200);
  const aCancel = await cdp.eval(`(() => { const g = window.__ddx.game; const A = window.__ddx.ads; const I = window.__ddx.scenes._internals; const L = I.getLayout(); const regs = I.getRegions(); return { status: g.status, result: window.__ddx.scenes.result ? window.__ddx.scenes.result.win : 'none', itemsUsed: g.itemsUsed, out: g.items.out, undo: g.items.undo, rescued: g.rescuedThisRun, dayCount: A.dayCount, runCount: A.runCount, failure: A.failureCount, lastAt: A.lastAt, lastOutcome: A.lastOutcome, toast: I.getToast(), ad: !!regs.find((r) => r.id === 'resultAdRescue'), shareY: regs.find((r) => r.id === 'resultShare').y, py840: (L.logicalH - 840) / 2, safeTopL: L.safeTopL, xy: window.__fillTextsXY.filter((e) => e.s === '${LABELS.toastCancel}'), paused: g.paused, suppressed: window.__ddx.audio.isSuppressed(), req: A.currentRequest }; })()`);
  check(
    'R-405·AD-10/A 中途关闭：不发奖不扣次数、失败态保持、Toast 逐字且位于顶部安全区+140、lastAt 更新、因间隔面板回 620×840 隐藏入口',
    aCancel.status === 'lost' && aCancel.result === false && aCancel.itemsUsed === 0 && aCancel.out === 0 && aCancel.undo === 1 &&
      aCancel.rescued === false && aCancel.dayCount === dayBeforeACancel && aCancel.runCount.a === 0 && aCancel.failure === 0 &&
      aCancel.lastOutcome === 'cancelled' && aCancel.lastAt > 0 && aCancel.toast && aCancel.toast.text === LABELS.toastCancel &&
      aCancel.ad === false && Math.abs(aCancel.shareY - (aCancel.py840 + 616)) <= 1 &&
      aCancel.xy.length > 0 && Math.abs(aCancel.xy[aCancel.xy.length - 1].y - (aCancel.safeTopL + 140)) <= 2 &&
      aCancel.paused === false && aCancel.suppressed === false && aCancel.req === null,
    JSON.stringify({ status: aCancel.status, toast: aCancel.toast, xy: aCancel.xy.slice(-2), shareY: aCancel.shareY, py840: aCancel.py840, safeTopL: aCancel.safeTopL })
  );

  // A load reject（show 不调用）→ 失败；随后 show reject + 连续失败 2 次 → 置灰冷却；2004 首次即灰；3s 真实超时
  await startLevel2();
  await advancePastLastAt(60000);
  await mockPatch({ loadImpl: 'reject', loadReject: { errno: -1, errCode: 1004 }, showImpl: 'resolve', errorOnShow: null });
  await mockReset();
  await forceLose();
  await cdp.touchAt('result', 'adRescue');
  await sleep(200);
  const aLoadFail = await cdp.eval(`(() => { const g = window.__ddx.game; const A = window.__ddx.ads; const I = window.__ddx.scenes._internals; const regs = I.getRegions(); return { status: g.status, itemsUsed: g.itemsUsed, out: g.items.out, dayCount: A.dayCount, failure: A.failureCount, lastErrorCode: A.lastErrorCode, lastOutcome: A.lastOutcome, toast: I.getToast(), mock: { loads: window.__tapMock.loads, shows: window.__tapMock.shows }, entry: I.getAdsEntryState('a'), ad: !!regs.find((r) => r.id === 'resultAdRescue') }; })()`);
  check(
    'R-405·AD-11 A load reject（无填充 1004 Android 对象）：失败降级 Toast、不发奖/不扣次数、失败计数=1、lastErrorCode=1004、入口因 60s 间隔隐藏（面板回 840）',
    aLoadFail.status === 'lost' && aLoadFail.itemsUsed === 0 && aLoadFail.out === 0 &&
      aLoadFail.failure === 1 && aLoadFail.lastErrorCode === 1004 && aLoadFail.lastOutcome === 'failed' &&
      aLoadFail.toast && aLoadFail.toast.text === LABELS.toastFail && aLoadFail.mock.shows === 0 &&
      aLoadFail.entry.state === 'hidden' && aLoadFail.entry.reason === 'interval' && aLoadFail.ad === false,
    JSON.stringify(aLoadFail)
  );
  await advancePastLastAt(60000);
  await sleep(140); // 入口从隐藏恢复，等一帧重绘出 620×980 广告按钮
  await mockPatch({ loadImpl: 'resolve', showImpl: 'reject', showReject: { errCode: '1001', errMsg: 'param' } });
  await cdp.touchAt('result', 'adRescue');
  await sleep(220);
  const aFail2 = await cdp.eval(`(() => { const A = window.__ddx.ads; const I = window.__ddx.scenes._internals; const regs = I.getRegions(); return { failure: A.failureCount, lastErrorCode: A.lastErrorCode, lastAt: A.lastAt, state: I.getAdsEntryState('a'), slots: A.slots, cooldownUntil: A.cooldownUntil, toast: I.getToast(), ad: !!regs.find((r) => r.id === 'resultAdRescue'), itemsUsed: window.__ddx.game.itemsUsed, dayCount: A.dayCount }; })()`);
  check(
    'R-405·AD-11/AD-36 A 连续失败 2 次（load 1004 + show reject 1001）：本局入口置灰（620×980 保留位）、冷却 30s、Toast 失败',
    aFail2.failure === 2 && aFail2.lastErrorCode === 1001 && aFail2.state.state === 'grey' && aFail2.state.visible === true &&
      aFail2.ad === true && aFail2.slots.a.cooldownUntil === aFail2.lastAt + 30000 &&
      aFail2.slots.a.greyUntil === aFail2.lastAt + 30000 && aFail2.cooldownUntil === aFail2.lastAt + 30000 &&
      aFail2.toast && aFail2.toast.text === LABELS.toastFail && aFail2.itemsUsed === 0,
    JSON.stringify(aFail2)
  );
  // 置灰态点击：仅 Toast，不请求
  await mockPatch({ showImpl: 'resolve' });
  await mockReset();
  await cdp.touchAt('result', 'adRescue');
  await sleep(120);
  const aGreyClick = await cdp.eval(`(() => ({ toast: window.__ddx.scenes._internals.getToast(), mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows }, state: window.__ddx.scenes._internals.getAdsEntryState('a') }))()`);
  check(
    'R-405·UED14.3 A 置灰态点击：仅 Toast「广告暂时不可用，请稍后再试」，不请求广告、不改变失败态',
    aGreyClick.toast && aGreyClick.toast.text === LABELS.toastFail &&
      aGreyClick.mock.creates === 0 && aGreyClick.mock.loads === 0 && aGreyClick.mock.shows === 0 &&
      aGreyClick.state.state === 'grey',
    JSON.stringify(aGreyClick)
  );
  await shiftRelativeToLastAt(30001);
  const aGrey30 = await entry('a');
  await shiftRelativeToLastAt(60000);
  const aGrey60 = await entry('a');
  check(
    'R-405·AD-11/AD-55 A 冷却边界：30s 置灰结束但 60s 间隔未到 → 回隐藏（面板 620×840 无占位），60s 后 active',
    aGrey30.state === 'hidden' && aGrey30.reason === 'interval' && aGrey60.state === 'active',
    JSON.stringify({ a30: aGrey30.state, a30Reason: aGrey30.reason, a60: aGrey60.state })
  );

  // 2004 平台频控（Android 数字）首次即置灰
  await startLevel2();
  await advancePastLastAt(60000);
  await mockPatch({ loadImpl: 'resolve', showImpl: 'resolve', errorOnShow: { errno: -1, errCode: 2004 }, showReject: null });
  await mockReset();
  await forceLose();
  await cdp.touchAt('result', 'adRescue');
  await sleep(240);
  const aFreq = await cdp.eval(`(() => { const A = window.__ddx.ads; const I = window.__ddx.scenes._internals; return { state: I.getAdsEntryState('a'), failure: A.failureCount, lastErrorCode: A.lastErrorCode, lastAt: A.lastAt, slots: A.slots, toast: I.getToast(), itemsUsed: window.__ddx.game.itemsUsed, ad: window.__ddx.scenes._internals.getRegions().some((r) => r.id === 'resultAdRescue') }; })()`);
  check(
    'R-405·AD-11/AD-36 平台频控 2004（Android {errno:-1,errCode:2004}）：首次失败即置灰冷却 30s，不发奖',
    aFreq.state.state === 'grey' && aFreq.ad === true && aFreq.failure === 1 && aFreq.lastErrorCode === 2004 &&
      aFreq.slots.a.cooldownUntil === aFreq.lastAt + 30000 &&
      aFreq.toast && aFreq.toast.text === LABELS.toastFail && aFreq.itemsUsed === 0,
    JSON.stringify(aFreq)
  );

  // 3s 真实墙钟超时（load 挂起）：2.5s 仍加载中，>3s 失败降级
  await startLevel2();
  await advancePastLastAt(60000);
  await mockPatch({ loadImpl: 'hang', showImpl: 'resolve', errorOnShow: null });
  await mockReset();
  await forceLose();
  await cdp.eval(TEXT_RECORDER);
  await sleep(140);
  const tStart = Date.now();
  await cdp.touchAt('result', 'adRescue');
  await sleep(1400);
  const t1s = await cdp.eval(`(() => ({ req: window.__ddx.ads.currentRequest, loading: window.__ddx.ads.isLoading(), suppressed: window.__ddx.audio.isSuppressed(), toast: window.__ddx.scenes._internals.getToast(), status: window.__ddx.game.status }))()`);
  await sleep(1000);
  const t25 = await cdp.eval(`({ req: !!window.__ddx.ads.currentRequest, loading: window.__ddx.ads.isLoading(), toast: window.__ddx.scenes._internals.getToast() })`);
  await sleep(1000);
  const t35 = await cdp.eval(`(() => { const A = window.__ddx.ads; const I = window.__ddx.scenes._internals; const regs = I.getRegions(); return { req: A.currentRequest, loading: A.isLoading(), suppressed: window.__ddx.audio.isSuppressed(), toast: I.getToast(), failure: A.failureCount, lastAt: A.lastAt, itemsUsed: window.__ddx.game.itemsUsed, status: window.__ddx.game.status, entry: I.getAdsEntryState('a'), ad: !!regs.find((r) => r.id === 'resultAdRescue') }; })()`);
  const wall = Date.now() - tStart;
  check(
    'R-405·AD-11 3s 真实墙钟超时（load 挂起）：1.4s/2.4s 仍在加载（未到 3s 不提前失败），~3.4s 后失败降级 Toast、恢复音效/输入、不发奖、失败计数+1',
    t1s.req && t1s.loading === true && t1s.suppressed === true && t1s.status === 'lost' && (!t1s.toast || t1s.toast.text !== LABELS.toastFail) &&
      t25.req === true && t25.loading === true && (!t25.toast || t25.toast.text !== LABELS.toastFail) &&
      t35.req === null && t35.loading === false && t35.suppressed === false &&
      t35.toast && t35.toast.text === LABELS.toastFail && t35.failure === 1 && t35.lastAt > 0 &&
      t35.itemsUsed === 0 && t35.status === 'lost' && t35.entry.state === 'hidden' && t35.ad === false && wall >= 2900 && wall < 6000,
    JSON.stringify({ t1s, t25, t35, wall })
  );

  // ============================================================ 6. 每日 ≤4 / 跨日重置
  await jumpDay(); // 新的一天，dayCount 从 0 累计到 4
  await mockPatch({ loadImpl: 'resolve', showImpl: 'resolve', errorOnShow: null, closeOnShow: { isEnded: true }, showReject: null });
  let guard = 0;
  while (guard++ < 4) {
    const dc = await cdp.eval('window.__ddx.ads.dayCount');
    if (dc >= 4) break;
    await startLevel2();
    await tapOneTile();
    await cdp.eval('window.__ddx.game.items.hint = 0');
    await advancePastLastAt(60000);
    await mockReset();
    await clickItem('hint');
    await clickDialog('adConfirmWatch');
    await sleep(260);
  }
  const day4 = await cdp.eval(`(() => ({ dayCount: window.__ddx.ads.dayCount, day: window.__ddx.ads.day, raw: JSON.parse(localStorage.getItem('ddx_ads') || 'null') }))()`);
  check(
    'R-405·AD-20 每日上限：累计成功发奖至 dayCount=4，落盘 ddx_ads.dayCount=4',
    day4.dayCount === 4 && day4.raw && day4.raw.dayCount === 4 && day4.day === day4.raw.day,
    JSON.stringify(day4)
  );
  await startLevel2();
  await tapOneTile();
  await cdp.eval('window.__ddx.game.items.hint = 0');
  await advancePastLastAt(60000);
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  await sleep(140);
  const day5Entry = await entry('b');
  await mockReset();
  await clickItem('hint');
  const day5Click = await cdp.eval(`({ dialog: window.__ddx.scenes.dialog, toast: window.__ddx.scenes._internals.getToast(), mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows } })`);
  await forceLose();
  const day5A = await cdp.eval(`(() => { const I = window.__ddx.scenes._internals; const L = I.getLayout(); const regs = I.getRegions(); return { state: I.getAdsEntryState('a'), ad: !!regs.find((r) => r.id === 'resultAdRescue'), shareY: regs.find((r) => r.id === 'resultShare').y, py: (L.logicalH - 840) / 2 }; })()`);
  check(
    'R-405·AD-20 第 5 次（每日上限 4 已达）：A/B 均隐藏不占位，点击用尽道具回退普通提示、0 广告请求，失败面板 620×840',
    day5Entry.state === 'hidden' && day5Entry.reason === 'dailyLimit' &&
      day5Click.dialog === null && day5Click.toast && day5Click.toast.text === '提示次数已用完' &&
      day5Click.mock.loads === 0 && day5Click.mock.shows === 0 &&
      day5A.state.reason === 'dailyLimit' && day5A.ad === false &&
      Math.abs(day5A.shareY - (day5A.py + 616)) <= 1,
    JSON.stringify({ day5Entry: day5Entry.reason, day5Click, day5A })
  );

  // 北京时间跨日重置（平移 +24h 跨过北京零点）
  const beforeDay = await cdp.eval(`({ day: window.__ddx.ads.day, key: window.DDX.AdsCore.dateKey() })`);
  await jumpDay();
  await sleep(120);
  const cross = await cdp.eval(`(() => { const A = window.__ddx.ads; const raw = JSON.parse(localStorage.getItem('ddx_ads') || 'null'); return { day: A.day, dayCount: A.dayCount, dateKey: window.DDX.AdsCore.dateKey(), raw }; })()`);
  await startLevel2();
  await tapOneTile();
  await cdp.eval('window.__ddx.game.items.hint = 0');
  await mockPatch({ closeOnShow: null });
  await mockReset();
  const crossEntry = await entry('b');
  check(
    'R-405·AD-23 北京时间跨日：ddx_ads.day 更新为次日、dayCount 重置 0，入口恢复可用（active）',
    cross.day !== beforeDay.day && cross.day === cross.dateKey && cross.dayCount === 0 && cross.raw.dayCount === 0 &&
      crossEntry.state === 'active',
    JSON.stringify({ beforeDay, cross, crossEntry: crossEntry.state })
  );

  // ============================================================ 7. 三视口布局/命中区/不破版
  const sizes = [
    { w: 375, h: 667 },
    { w: 390, h: 844 },
    { w: 428, h: 926 },
  ];
  let viewportOk = true;
  const viewportDetail = [];
  await mockPatch({ loadImpl: 'resolve', showImpl: 'resolve', errorOnShow: null, closeOnShow: null });
  for (const sz of sizes) {
    const key = sz.w + 'x' + sz.h;
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: sz.w, height: sz.h, deviceScaleFactor: 2, mobile: true });
    await sleep(380);
    await cdp.eval('window.__ddx.ads.setConsent("agree")');
    await startLevel2();
    await advancePastLastAt(60000);
    await forceLose();
    const aGeom = await cdp.eval(`(() => {
      const I = window.__ddx.scenes._internals;
      const L = I.getLayout();
      const regs = I.getRegions();
      const find = (id) => regs.find((r) => r.id === id) || null;
      const ad = find('resultAdRescue'), rescue = find('resultRescue'), share = find('resultShare'), menu = find('resultMenu'), retry = find('resultRetry');
      const cl = I.getConsentLayout();
      return {
        L: { W: L.W, h: L.logicalH, safeTopL: L.safeTopL, safeBottomL: L.safeBottomL },
        ad, rescue, share, menu, retry,
        itemBadgeBottom: L.items.y + 135,
        consent: { top: cl.top, bottom: cl.top + cl.h, h: cl.h },
      };
    })()`);
    const inside = (r) => r && r.x >= 0 && r.y >= 0 && r.x + r.w <= 750 && r.y + r.h <= aGeom.L.h;
    const okA =
      aGeom.ad && aGeom.ad.w === 540 && aGeom.ad.h === 108 && inside(aGeom.ad) &&
      inside(aGeom.share) && inside(aGeom.menu) && inside(aGeom.retry) &&
      (!aGeom.rescue || aGeom.ad.y - (aGeom.rescue.y + aGeom.rescue.h) >= 24) &&
      aGeom.share.y - (aGeom.ad.y + aGeom.ad.h) >= 24 &&
      aGeom.menu.y >= aGeom.share.y + aGeom.share.h &&
      aGeom.itemBadgeBottom <= aGeom.L.h &&
      aGeom.consent.top + aGeom.consent.h <= aGeom.L.h - aGeom.L.safeBottomL - 76 - 20 + 0.01;
    // B 确认弹窗
    await cdp.eval('window.__ddx.scenes.goMenu(false)');
    await startLevel2();
    await tapOneTile();
    await cdp.eval('window.__ddx.game.items.hint = 0');
    await sleep(140);
    await clickItem('hint');
    const bGeom = await cdp.eval(`(() => {
      const I = window.__ddx.scenes._internals;
      const L = I.getLayout();
      const regs = I.getRegions();
      const w = regs.find((r) => r.id === 'adConfirmWatch'), c = regs.find((r) => r.id === 'adConfirmCancel');
      const lay = I.getAdConfirmLayout();
      const px = (L.W - lay.w) / 2, py = (L.logicalH - lay.h) / 2;
      return { dialog: window.__ddx.scenes.dialog, w, c, px, py, Lh: L.logicalH };
    })()`);
    const okB = bGeom.dialog === 'adConfirm' && bGeom.w && bGeom.c &&
      bGeom.w.x >= bGeom.px && bGeom.w.y >= bGeom.py && bGeom.w.x + bGeom.w.w <= bGeom.px + 620 &&
      bGeom.c.y + bGeom.c.h <= bGeom.py + 660 && bGeom.py >= 0 && bGeom.py + 660 <= bGeom.Lh &&
      bGeom.w.w >= 88 && bGeom.w.h >= 88 && bGeom.c.w >= 88 && bGeom.c.h >= 88 &&
      bGeom.c.y - (bGeom.w.y + bGeom.w.h) === 24;
    await clickDialog('adConfirmCancel');
    if (okA && okB) {
      await cdp.screenshot(path.join(SHOT_DIR, 'ads-layout-' + key + '.png'));
    } else {
      viewportOk = false;
      viewportDetail.push({ key, okA, okB, aGeom, bGeom });
    }
  }
  check(
    'R-405·AD-45/UED14.9 三视口（375×667/390×844/428×926）：失败面板 620×980 广告按钮/分享/回主页/命中区不越界、间距≥24；确认弹窗 620×660 居中不破版；底部骑边标识不越画布',
    viewportOk,
    JSON.stringify(viewportDetail)
  );
  // 还原 390×844 并留存关键截图（若前面未截）
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(300);
  await cdp.eval('window.__ddx.scenes.goMenu(false)');
  await sleep(120);
  await cdp.screenshot(path.join(SHOT_DIR, 'ads-menu-after.png'));

  // ============================================================ 8. 请求审计 / 网络/权限 / 运行时说明
  const net = await cdp.eval('window.__adNet');
  const nonLocal = cdp.requests.filter((u) => !u.startsWith('http://127.0.0.1:' + PORT + '/') && !u.startsWith('data:'));
  check(
    'R-405·AD-37/AD-41 H5 侧广告链路新增 fetch/XHR/WebSocket/beacon = 0，无外链/第三方 SDK/外网请求',
    net.fetch === 0 && net.xhr === 0 && net.ws === 0 && net.beacon === 0 && nonLocal.length === 0,
    JSON.stringify({ net, nonLocal: nonLocal.slice(0, 5), total: cdp.requests.length })
  );
  check(
    'R-405·AD-24 ddx_ads 仅含计数/日期/时间戳字段、无广告内容/PII；ddx_privacy_consent 仅 version/choice/at',
    await (async () => {
      const raw = await cdp.eval(`({ ads: JSON.parse(localStorage.getItem('ddx_ads') || 'null'), consent: JSON.parse(localStorage.getItem('ddx_privacy_consent') || 'null') })`);
      return raw.ads && raw.consent &&
        JSON.stringify(Object.keys(raw.ads).sort()) === JSON.stringify(['day','dayCount','firstLaunchAt','lastAt','runCount','v']) &&
        JSON.stringify(Object.keys(raw.consent).sort()) === JSON.stringify(['at','choice','version']) &&
        raw.consent.version === 'v2' && (raw.consent.choice === 'agree' || raw.consent.choice === 'decline');
    })()
  );
  await checkPermAudit(
    'R-405·AD-41 无新增系统权限/设备信息采集 API（预注入真实包装 getCurrentPosition/getUserMedia/enumerateDevices/requestPermission：完整流程调用计数=0、__ddxCalled 均为 false；包装自检可置位）'
  );

  // ============================================================ 9. QA 报告 P2/R-04 补测（非重载段）
  await cdp.eval('window.__ddx.scenes.goMenu(false)');
  await sleep(120);
  await cdp.eval('window.__ddx.ads.setConsent("agree")');
  await jumpDay(); // 重置每日计数余量

  // 9.1 无 tap 真实 UI 流程与 0 调用（失败面板 + 用尽道具）
  await mockPatch({ loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  await cdp.eval('window.__savedTapForUi = window.tap; delete window.tap;');
  await startLevel2();
  await tapOneTile();
  await advancePastLastAt(60000);
  await mockReset();
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  await sleep(80);
  await forceLose();
  await sleep(160);
  const noTapA = await cdp.eval(`(() => {
    const I = window.__ddx.scenes._internals;
    const L = I.getLayout();
    const regs = I.getRegions();
    const find = (id) => regs.find((r) => r.id === id) || null;
    const py = (L.logicalH - 840) / 2;
    return {
      status: window.__ddx.game.status,
      entryA: I.getAdsEntryState('a'), adsA: window.__ddx.ads.entryState('a'),
      ad: find('resultAdRescue'), share: find('resultShare'), menu: find('resultMenu'), py,
      texts: window.__fillTexts.slice(-80),
      mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows },
    };
  })()`);
  await startLevel2();
  await tapOneTile();
  await cdp.eval('window.__ddx.game.items.hint = 0');
  await advancePastLastAt(60000);
  await mockReset();
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  await sleep(120);
  await clickItem('hint');
  const noTapB = await cdp.eval(`(() => { const I = window.__ddx.scenes._internals; return { dialog: window.__ddx.scenes.dialog, toast: I.getToast(), entryB: I.getAdsEntryState('b'), mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows } }; })()`);
  check(
    'R-405·QA-R-04/AD-01/AD-03 无 tap 真实 UI：失败面板回 620×840 无广告按钮/无广告文案（分享/回主页位置不变）、用尽道具回退普通提示、全程 0 广告调用',
    noTapA.status === 'lost' && noTapA.entryA && noTapA.entryA.state === 'hidden' && noTapA.entryA.reason === 'noCapability' &&
      noTapA.adsA.state === 'hidden' && noTapA.adsA.reason === 'noCapability' &&
      noTapA.ad == null && noTapA.share && noTapA.menu &&
      Math.abs(noTapA.share.y - (noTapA.py + 616)) <= 1 && Math.abs(noTapA.menu.y - (noTapA.py + 708)) <= 1 &&
      !noTapA.texts.some((t) => t.indexOf('看视频广告') >= 0) &&
      noTapA.mock.creates === 0 && noTapA.mock.loads === 0 && noTapA.mock.shows === 0 &&
      noTapB.dialog === null && noTapB.toast && noTapB.toast.text === '提示次数已用完' &&
      noTapB.entryB && noTapB.entryB.state === 'hidden' && noTapB.entryB.reason === 'noCapability' &&
      noTapB.mock.creates === 0 && noTapB.mock.loads === 0 && noTapB.mock.shows === 0,
    JSON.stringify({ noTapA: { status: noTapA.status, entryA: noTapA.entryA, adsA: noTapA.adsA, ad: noTapA.ad, share: noTapA.share, menu: noTapA.menu, py: noTapA.py, mock: noTapA.mock }, noTapB })
  );
  await cdp.eval('window.tap = window.__savedTapForUi; delete window.__savedTapForUi;');

  // 9.2 离线（navigator.onLine=false）真实 UI 流程与 0 调用
  await cdp.eval(`Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })`);
  await startLevel2();
  await tapOneTile();
  await advancePastLastAt(60000);
  await mockReset();
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  await sleep(80);
  await forceLose();
  await sleep(160);
  const offlineA = await cdp.eval(`(() => {
    const I = window.__ddx.scenes._internals;
    const L = I.getLayout();
    const regs = I.getRegions();
    const find = (id) => regs.find((r) => r.id === id) || null;
    const py = (L.logicalH - 840) / 2;
    return {
      status: window.__ddx.game.status,
      entryA: I.getAdsEntryState('a'), adsA: window.__ddx.ads.entryState('a'),
      ad: find('resultAdRescue'), share: find('resultShare'), menu: find('resultMenu'), py,
      texts: window.__fillTexts.slice(-80),
      mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows },
    };
  })()`);
  await startLevel2();
  await tapOneTile();
  await cdp.eval('window.__ddx.game.items.hint = 0');
  await advancePastLastAt(60000);
  await mockReset();
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  await sleep(120);
  await clickItem('hint');
  const offlineB = await cdp.eval(`(() => { const I = window.__ddx.scenes._internals; return { dialog: window.__ddx.scenes.dialog, toast: I.getToast(), entryB: I.getAdsEntryState('b'), mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows } }; })()`);
  await cdp.eval(`Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })`);
  const offlineRestored = await cdp.eval(`window.__ddx.ads.entryState('b')`);
  check(
    'R-405·QA-R-04/AD-03/AD-35 离线（navigator.onLine=false）真实 UI：失败面板 620×840 无广告按钮/无广告文案、用尽道具回退普通提示、全程 0 广告调用；恢复在线后入口实时恢复',
    offlineA.status === 'lost' && offlineA.entryA && offlineA.entryA.state === 'hidden' && offlineA.entryA.reason === 'offline' &&
      offlineA.adsA.state === 'hidden' && offlineA.adsA.reason === 'offline' &&
      offlineA.ad == null && offlineA.share && offlineA.menu &&
      Math.abs(offlineA.share.y - (offlineA.py + 616)) <= 1 && Math.abs(offlineA.menu.y - (offlineA.py + 708)) <= 1 &&
      !offlineA.texts.some((t) => t.indexOf('看视频广告') >= 0) &&
      offlineA.mock.creates === 0 && offlineA.mock.loads === 0 && offlineA.mock.shows === 0 &&
      offlineB.dialog === null && offlineB.toast && offlineB.toast.text === '提示次数已用完' &&
      offlineB.entryB && offlineB.entryB.state === 'hidden' && offlineB.entryB.reason === 'offline' &&
      offlineB.mock.creates === 0 && offlineB.mock.loads === 0 && offlineB.mock.shows === 0 &&
      offlineRestored.online === true && offlineRestored.state === 'active',
    JSON.stringify({ offlineA: { status: offlineA.status, entryA: offlineA.entryA, adsA: offlineA.adsA, ad: offlineA.ad, share: offlineA.share, menu: offlineA.menu, py: offlineA.py, mock: offlineA.mock }, offlineB, offlineRestored })
  );

  // 9.3 show() 挂起 3s 真实墙钟超时
  await startLevel2();
  await advancePastLastAt(60000);
  await mockPatch({ loadImpl: 'resolve', showImpl: 'hang', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  await mockReset();
  await forceLose();
  await sleep(140);
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  const showHangStart = Date.now();
  await cdp.touchAt('result', 'adRescue');
  await sleep(1400);
  const sh1 = await cdp.eval(`(() => ({ req: window.__ddx.ads.currentRequest, loading: window.__ddx.ads.isLoading(), suppressed: window.__ddx.audio.isSuppressed(), toast: window.__ddx.scenes._internals.getToast(), status: window.__ddx.game.status, mock: { loads: window.__tapMock.loads, shows: window.__tapMock.shows } }))()`);
  await sleep(1000);
  const sh25 = await cdp.eval(`({ req: !!window.__ddx.ads.currentRequest, loading: window.__ddx.ads.isLoading(), toast: window.__ddx.scenes._internals.getToast() })`);
  await sleep(1000);
  const sh35 = await cdp.eval(`(() => { const A = window.__ddx.ads; const I = window.__ddx.scenes._internals; const g = window.__ddx.game; const regs = I.getRegions(); return { req: A.currentRequest, loading: A.isLoading(), suppressed: window.__ddx.audio.isSuppressed(), paused: g.paused, toast: I.getToast(), failure: A.failureCount, lastOutcome: A.lastOutcome, lastAt: A.lastAt, itemsUsed: g.itemsUsed, out: g.items.out, status: g.status, entry: I.getAdsEntryState('a'), ad: !!regs.find((r) => r.id === 'resultAdRescue'), mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows } }; })()`);
  const showHangWall = Date.now() - showHangStart;
  check(
    'R-405·QA-R-04/AD-11 show() 挂起 3s 真实墙钟超时：1.4s/2.4s 仍加载、~3.4s 失败降级 Toast/恢复音效与输入/不发奖/失败计数+1',
    sh1.req && sh1.loading === true && sh1.suppressed === true && sh1.status === 'lost' &&
      sh1.mock.loads === 1 && sh1.mock.shows === 1 && (!sh1.toast || sh1.toast.text !== LABELS.toastFail) &&
      sh25.req === true && sh25.loading === true && (!sh25.toast || sh25.toast.text !== LABELS.toastFail) &&
      sh35.req === null && sh35.loading === false && sh35.suppressed === false && sh35.paused === false &&
      sh35.toast && sh35.toast.text === LABELS.toastFail && sh35.failure === 1 && sh35.lastOutcome === 'failed' &&
      sh35.lastAt > 0 && sh35.itemsUsed === 0 && sh35.out === 0 && sh35.status === 'lost' &&
      sh35.entry.state === 'hidden' && sh35.ad === false && showHangWall >= 2900 && showHangWall < 6000,
    JSON.stringify({ sh1, sh25, sh35, wall: showHangWall })
  );

  // 9.4 错误码：2005（字符串/仅 errno）、仅 errno 1004、未知 9999（连续 2 次置灰）
  const runBFail = async (errOnShow) => {
    await mockPatch({ loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: errOnShow, closeOnShow: null });
    await startLevel2();
    await tapOneTile();
    await cdp.eval('window.__ddx.game.items.hint = 0');
    await advancePastLastAt(60000);
    await mockReset();
    await clearTexts();
    await cdp.eval(TEXT_RECORDER);
    await sleep(110);
    await clickItem('hint');
    await clickDialog('adConfirmWatch');
    await sleep(260);
    return cdp.eval(`(() => { const A = window.__ddx.ads; const g = window.__ddx.game; const I = window.__ddx.scenes._internals; return { charges: g.items.hint, itemsUsed: g.itemsUsed, dayCount: A.dayCount, failure: A.failureCount, lastErrorCode: A.lastErrorCode, lastOutcome: A.lastOutcome, lastAt: A.lastAt, state: I.getAdsEntryState('b'), slots: A.slots, cooldownUntil: A.cooldownUntil, toast: I.getToast(), req: A.currentRequest, mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows } }; })()`);
  };
  const e2005str = await runBFail({ errCode: '2005' });
  check(
    'R-405·QA-R-04/AD-11/AD-36 平台频控 2005（iOS 字符串）：首次失败即置灰冷却 30s，不发奖/不扣道具，lastErrorCode=2005',
    e2005str.charges === 0 && e2005str.itemsUsed === 0 && e2005str.dayCount === 0 && e2005str.failure === 1 &&
      e2005str.lastErrorCode === 2005 && e2005str.lastOutcome === 'failed' &&
      e2005str.state.state === 'grey' && e2005str.state.visible === true &&
      e2005str.slots.b.cooldownUntil === e2005str.lastAt + 30000 &&
      e2005str.slots.b.greyUntil === e2005str.lastAt + 30000 && e2005str.cooldownUntil === e2005str.lastAt + 30000 &&
      e2005str.toast && e2005str.toast.text === LABELS.toastFail && e2005str.req === null &&
      e2005str.mock.loads === 1 && e2005str.mock.shows === 1,
    JSON.stringify(e2005str)
  );
  const e2005errno = await runBFail({ errno: 2005 });
  check(
    'R-405·QA-R-04/AD-11/AD-36 仅 {errno:2005}（无 errCode）：错误码归一 2005 → 首次失败即置灰冷却 30s，不发奖',
    e2005errno.charges === 0 && e2005errno.itemsUsed === 0 && e2005errno.dayCount === 0 && e2005errno.failure === 1 &&
      e2005errno.lastErrorCode === 2005 && e2005errno.lastOutcome === 'failed' &&
      e2005errno.state.state === 'grey' && e2005errno.slots.b.cooldownUntil === e2005errno.lastAt + 30000 &&
      e2005errno.toast && e2005errno.toast.text === LABELS.toastFail && e2005errno.req === null,
    JSON.stringify(e2005errno)
  );
  const e1004errno = await runBFail({ errno: 1004 });
  check(
    'R-405·QA-R-04/AD-11/AD-36 仅 {errno:1004}（无填充）：lastErrorCode=1004，首次失败不置灰（按 60s 间隔隐藏），不发奖/不扣道具',
    e1004errno.charges === 0 && e1004errno.itemsUsed === 0 && e1004errno.dayCount === 0 && e1004errno.failure === 1 &&
      e1004errno.lastErrorCode === 1004 && e1004errno.lastOutcome === 'failed' &&
      e1004errno.state.state === 'hidden' && e1004errno.state.reason === 'interval' &&
      e1004errno.slots.b.cooldownUntil === 0 && e1004errno.slots.b.greyUntil === 0 &&
      e1004errno.toast && e1004errno.toast.text === LABELS.toastFail && e1004errno.req === null,
    JSON.stringify(e1004errno)
  );
  // 未知错误码 9999：同局连续两次失败后置灰
  const unknown1 = await runBFail({ errno: 9999 });
  await advancePastLastAt(60000);
  await sleep(120);
  await clickItem('hint');
  await clickDialog('adConfirmWatch');
  await sleep(260);
  const unknown2 = await cdp.eval(`(() => { const A = window.__ddx.ads; const g = window.__ddx.game; const I = window.__ddx.scenes._internals; return { charges: g.items.hint, itemsUsed: g.itemsUsed, dayCount: A.dayCount, failure: A.failureCount, lastErrorCode: A.lastErrorCode, lastOutcome: A.lastOutcome, lastAt: A.lastAt, state: I.getAdsEntryState('b'), slots: A.slots, cooldownUntil: A.cooldownUntil, toast: I.getToast(), req: A.currentRequest }; })()`);
  check(
    'R-405·QA-R-04/AD-11 未知错误码 9999：首次失败不置灰（隐藏/间隔），同局第二次失败（failure=2）后置灰冷却 30s，不发奖',
    unknown1.charges === 0 && unknown1.itemsUsed === 0 && unknown1.dayCount === 0 && unknown1.failure === 1 &&
      unknown1.lastErrorCode === 9999 && unknown1.state.state === 'hidden' && unknown1.state.reason === 'interval' &&
      unknown1.slots.b.cooldownUntil === 0 &&
      unknown2.charges === 0 && unknown2.itemsUsed === 0 && unknown2.dayCount === 0 && unknown2.failure === 2 &&
      unknown2.lastErrorCode === 9999 && unknown2.lastOutcome === 'failed' &&
      unknown2.state.state === 'grey' && unknown2.slots.b.cooldownUntil === unknown2.lastAt + 30000 &&
      unknown2.slots.b.greyUntil === unknown2.lastAt + 30000 && unknown2.cooldownUntil === unknown2.lastAt + 30000 &&
      unknown2.toast && unknown2.toast.text === LABELS.toastFail && unknown2.req === null,
    JSON.stringify({ unknown1, unknown2 })
  );

  // 9.5 UTC+8 精确跨日：23:59:59 → 00:00:00（Date 平移）
  const t2300 = Date.parse('2027-02-01T15:00:00Z');
  const t235959 = Date.parse('2027-02-01T15:59:59Z');
  const t000000 = Date.parse('2027-02-01T16:00:00Z');
  await setDateOffset(t2300 - baseMs);
  await startLevel2();
  await tapOneTile();
  await cdp.eval('window.__ddx.game.items.hint = 0');
  await advancePastLastAt(60000);
  await mockPatch({ loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: { isEnded: true } });
  await mockReset();
  await clickItem('hint');
  await clickDialog('adConfirmWatch');
  await sleep(260);
  await mockPatch({ closeOnShow: null });
  const utcBefore = await cdp.eval(`({ day: window.__ddx.ads.day, dayCount: window.__ddx.ads.dayCount, raw: JSON.parse(localStorage.getItem('ddx_ads') || 'null'), key: window.DDX.AdsCore.dateKey() })`);
  await setDateOffset(t235959 - baseMs);
  await sleep(120);
  const utc235959 = await cdp.eval(`({ day: window.__ddx.ads.day, dayCount: window.__ddx.ads.dayCount, raw: JSON.parse(localStorage.getItem('ddx_ads') || 'null'), key: window.DDX.AdsCore.dateKey() })`);
  await setDateOffset(t000000 - baseMs);
  await sleep(120);
  const utc000000 = await cdp.eval(`({ day: window.__ddx.ads.day, dayCount: window.__ddx.ads.dayCount, raw: JSON.parse(localStorage.getItem('ddx_ads') || 'null'), key: window.DDX.AdsCore.dateKey() })`);
  check(
    'R-405·QA-R-04/AD-23 UTC+8 精确跨日：北京 2027-02-01 23:59:59 不重置（dayCount 保持 1），00:00:00 立即 day=2027-02-02/dayCount=0 并落盘',
    utcBefore.day === '2027-02-01' && utcBefore.dayCount === 1 && utcBefore.raw.dayCount === 1 &&
      utc235959.key === '2027-02-01' && utc235959.day === '2027-02-01' && utc235959.dayCount === 1 && utc235959.raw.dayCount === 1 &&
      utc000000.key === '2027-02-02' && utc000000.day === '2027-02-02' && utc000000.dayCount === 0 &&
      utc000000.raw.dayCount === 0 && utc000000.raw.day === '2027-02-02',
    JSON.stringify({ utcBefore, utc235959, utc000000 })
  );

  // 9.6 21:9 高屏 + 桌面 letterbox 视口不越界（含广告面板/弹窗/命中点）
  const extraViewports = [
    { key: '21:9-420x980', w: 420, h: 980, dsf: 2, mobile: true, portrait: true },
    { key: 'desktop-letterbox-1440x900', w: 1440, h: 900, dsf: 1, mobile: false, portrait: false },
  ];
  let extraVpOk = true;
  const extraVpDetail = [];
  await mockPatch({ loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  for (const sz of extraViewports) {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: sz.w, height: sz.h, deviceScaleFactor: sz.dsf, mobile: sz.mobile });
    await sleep(380);
    await cdp.eval('window.__ddx.ads.setConsent("agree")');
    await startLevel2();
    await advancePastLastAt(60000);
    await forceLose();
    const geom = await cdp.eval(`(() => {
      const I = window.__ddx.scenes._internals;
      const L = I.getLayout();
      const regs = I.getRegions();
      const find = (id) => regs.find((r) => r.id === id) || null;
      const ad = find('resultAdRescue'), rescue = find('resultRescue'), share = find('resultShare'), menu = find('resultMenu');
      const rect = document.getElementById('game').getBoundingClientRect();
      const adPos = window.__ddx.scenes.clientPos('result', 'adRescue');
      const adPosInViewport = !!adPos && adPos.x >= rect.left && adPos.x <= rect.right && adPos.y >= rect.top && adPos.y <= rect.bottom;
      const cl = I.getConsentLayout();
      const pl = I.getPrivacyLayout();
      return {
        L: { W: L.W, h: L.logicalH, portrait: L.portrait, offX: L.offX, offY: L.offY, scale: L.scale },
        ad, rescue, share, menu, adPos, adPosInViewport,
        consent: { x: cl.x, top: cl.top, w: cl.panelW, h: cl.h },
        privacy: { w: pl.panelW, h: pl.h, maxScroll: pl.maxScroll },
      };
    })()`);
    const insideLogical = (r) => r && r.x >= 0 && r.y >= 0 && r.x + r.w <= 750 && r.y + r.h <= geom.L.h;
    const lg = geom.L;
    const vpOk =
      lg.W === 750 && lg.portrait === sz.portrait &&
      (sz.portrait ? lg.h > 1334 && Math.abs(lg.h - (sz.h / sz.w) * 750) < 1 : lg.h === 1334 && lg.offX > 0) &&
      geom.ad && geom.ad.w === 540 && geom.ad.h === 108 && insideLogical(geom.ad) &&
      insideLogical(geom.rescue) && insideLogical(geom.share) && insideLogical(geom.menu) &&
      geom.share.y - (geom.ad.y + geom.ad.h) >= 24 &&
      geom.ad.y - (geom.rescue.y + geom.rescue.h) >= 24 &&
      geom.adPosInViewport &&
      geom.consent.top >= 0 && geom.consent.top + geom.consent.h <= lg.h &&
      geom.consent.x >= 0 && geom.consent.x + geom.consent.w <= 750 &&
      geom.privacy.w === 640 && geom.privacy.h <= lg.h && geom.privacy.h >= 460 && geom.privacy.maxScroll > 0;
    if (!vpOk) {
      extraVpOk = false;
      extraVpDetail.push({ key: sz.key, geom });
    }
  }
  check(
    'R-405·QA-R-04/AD-58/AD-62 21:9 高屏（420×980）与桌面 letterbox（1440×900）：布局 portrait/letterbox 正确、失败面板 620×980 广告按钮/分享/回主页与同意/隐私弹层均在逻辑画布内、命中点落在视口内',
    extraVpOk,
    JSON.stringify(extraVpDetail)
  );
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(300);
  await cdp.eval('window.__ddx.scenes.goMenu(false)');
  await sleep(120);

  const netNew = await cdp.eval('window.__adNet');
  const nonLocalNew = cdp.requests.filter((u) => !u.startsWith('http://127.0.0.1:' + PORT + '/') && !u.startsWith('data:'));
  check(
    'R-405·QA-R-04 补测段（无 tap/离线/show 挂起/错误码/UTC+8/21:9/桌面）新增 fetch/XHR/WebSocket/beacon = 0，无外网请求',
    netNew && netNew.fetch === 0 && netNew.xhr === 0 && netNew.ws === 0 && netNew.beacon === 0 && nonLocalNew.length === 0,
    JSON.stringify({ netNew, nonLocalNew: nonLocalNew.slice(0, 5), total: cdp.requests.length })
  );

  // ============================================================ 10. 重载段：真实通关 a_pure3 / a_rescue
  // 注意：上一文档 Date.now 已被时间平移钩子覆盖；重载后恢复真实系统时间，故此处用 Node 侧真实时间预置存档。
  const realNow10 = Date.now();
  const realDay10 = new Date(realNow10 + 8 * 3600 * 1000).toISOString().slice(0, 10);
  await cdp.eval(`(() => {
    localStorage.clear();
    localStorage.setItem('ddx_progress', '2');
    localStorage.setItem('ddx_stars', JSON.stringify({ '1': 3 }));
    localStorage.setItem('ddx_motion', '1');
    localStorage.setItem('ddx_privacy_consent', JSON.stringify({ version: 'v2', choice: 'agree', at: ${realNow10 - 1000} }));
    localStorage.setItem('ddx_ads', JSON.stringify({ v: 1, day: ${JSON.stringify(realDay10)}, dayCount: 0, lastAt: 0, firstLaunchAt: ${realNow10 - 120000}, runCount: { a: 0, b: 0 } }));
    return true;
  })()`);
  await reloadReady();
  await sleep(280);
  await installMock({ loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  await cdp.eval(`window.__winMovesFromState = ${WIN_FROM_STATE};`);
  await cdp.eval(TEXT_RECORDER);
  const replayWin = async (sim) => {
    if (!sim || !sim.won || !sim.moves) return { error: 'no-solution' };
    for (const mv of sim.moves) {
      await cdp.touchAt('tile', mv.id);
      await sleep(8);
    }
    await sleep(480);
    return cdp.eval(`(() => { const g = window.__ddx.game; const raw = localStorage.getItem('ddx_achv'); return { status: g.status, stars: g.starsEarned, itemsUsed: g.itemsUsed, rescued: g.rescuedThisRun, achv: raw ? JSON.parse(raw) : null, result: window.__ddx.scenes.result ? { win: window.__ddx.scenes.result.win } : null }; })()`);
  };
  await startLevel2();
  const simPure = await cdp.eval('window.__winMovesFromState(24)');
  const pureWin = await replayWin(simPure);
  check(
    'R-405·QA-R-04/R-102 真实通关路径（第 2 关零道具全触摸）：3 星、itemsUsed=0，解锁 a_pure3 并写入 ddx_achv',
    pureWin && pureWin.status === 'won' && pureWin.stars === 3 && pureWin.itemsUsed === 0 &&
      pureWin.achv && pureWin.achv.unlocked && !!pureWin.achv.unlocked.a_pure3 &&
      !isNaN(Date.parse(pureWin.achv.unlocked.a_pure3)),
    JSON.stringify({ sim: simPure && { won: simPure.won, seed: simPure.seed, moves: simPure.moves && simPure.moves.length }, pureWin })
  );
  await cdp.eval('window.__ddx.scenes.goMenu(false)');
  await sleep(160);
  await startLevel2();
  await tapOneTile();
  await sleep(120);
  await mockPatch({ loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  await mockReset();
  await forceLose();
  const rescueEntry = await cdp.eval(`(() => ({ status: window.__ddx.game.status, entry: window.__ddx.scenes._internals.getAdRescueEntry(), ads: window.__ddx.ads.entryState('a') }))()`);
  await cdp.touchAt('result', 'adRescue');
  await sleep(140);
  await fireClose(true);
  await sleep(260);
  const rescuedState = await cdp.eval(`(() => { const g = window.__ddx.game; const A = window.__ddx.ads; return { status: g.status, rescued: g.rescuedThisRun, itemsUsed: g.itemsUsed, out: g.items.out, undo: g.items.undo, slot: g.slot.tiles.length, temp: g.temp.length, dayCount: A.dayCount, runCount: A.runCount }; })()`);
  const simRescue = await cdp.eval('window.__winMovesFromState(32)');
  const rescueWin = await replayWin(simRescue);
  check(
    'R-405·QA-R-04/R-102 真实广告挽救后通关路径：A 广告挽救回到对局（rescuedThisRun、itemsUsed=1、不耗原有 out=0/undo=1），继续全触摸通关后解锁 a_rescue',
    rescueEntry.status === 'lost' && rescueEntry.entry && rescueEntry.ads.state === 'active' &&
      rescuedState.status === 'playing' && rescuedState.rescued === true && rescuedState.itemsUsed === 1 &&
      rescuedState.out === 0 && rescuedState.undo === 1 && rescuedState.dayCount === 1 && rescuedState.runCount.a === 1 &&
      !!simRescue && simRescue.won === true &&
      rescueWin && rescueWin.status === 'won' && rescueWin.rescued === true &&
      rescueWin.achv && rescueWin.achv.unlocked && !!rescueWin.achv.unlocked.a_rescue &&
      !isNaN(Date.parse(rescueWin.achv.unlocked.a_rescue)),
    JSON.stringify({ rescueEntry, rescuedState, sim: simRescue && { won: simRescue.won, seed: simRescue.seed, moves: simRescue.moves && simRescue.moves.length }, rescueWin: rescueWin && { status: rescueWin.status, stars: rescueWin.stars, rescued: rescueWin.rescued, unlocked: rescueWin.achv && rescueWin.achv.unlocked } })
  );

  // ============================================================ 11. 重载段：旧存档（仅 v1/v1.1 key）/ ddx_ads 损坏
  const oldStarsJson = JSON.stringify({ '1': 3, '2': 2 });
  const oldDailyJson = JSON.stringify({ v: 1, lastDone: '2026-12-20', streak: 2, history: { '2026-12-20': { stars: 3, timeMs: 42000 } } });
  const oldAchvJson = JSON.stringify({ v: 1, unlocked: { a_first_win: '2026-12-20T01:00:00.000Z' } });
  await cdp.eval(`(() => {
    localStorage.clear();
    localStorage.setItem('ddx_progress', '3');
    localStorage.setItem('ddx_stars', ${JSON.stringify(oldStarsJson)});
    localStorage.setItem('ddx_sound', '0');
    localStorage.setItem('ddx_daily', ${JSON.stringify(oldDailyJson)});
    localStorage.setItem('ddx_achv', ${JSON.stringify(oldAchvJson)});
    return true;
  })()`);
  await reloadReady();
  await sleep(280);
  const oldBoot = await cdp.eval(`(() => {
    const raw = (k) => localStorage.getItem(k);
    const parse = (k) => { try { return JSON.parse(raw(k)); } catch (e) { return null; } };
    const ads = parse('ddx_ads');
    return {
      screen: window.__ddx.scenes.screen, dialog: window.__ddx.scenes.dialog,
      consent: window.__ddx.ads.getConsent(), prompt: window.__ddx.ads.needsConsentPrompt(),
      consentRaw: raw('ddx_privacy_consent'),
      ads, adsKeys: ads ? Object.keys(ads).sort() : null,
      firstLaunchAt: window.__ddx.ads.firstLaunchAt,
      old: { progress: raw('ddx_progress'), stars: raw('ddx_stars'), sound: raw('ddx_sound'), daily: raw('ddx_daily'), achv: raw('ddx_achv') },
    };
  })()`);
  await installMock({ loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  await mockReset();
  const oldEntry = await cdp.eval(`window.__ddx.ads.entryState('a')`);
  const oldMc = await mockCounters();
  check(
    'R-405·QA-R-04 旧存档（仅 v1/v1.1 key）升级：旧 progress/stars/sound/daily/achv 原样保留；仅新增 ddx_ads（6 规范字段、firstLaunchAt 写入）与隐私未决定弹层；未同意 0 广告调用',
    oldBoot.screen === 'menu' && oldBoot.dialog === 'consent' && oldBoot.consent === 'undecided' &&
      oldBoot.prompt === true && oldBoot.consentRaw === null &&
      oldBoot.ads && JSON.stringify(oldBoot.adsKeys) === JSON.stringify(['day', 'dayCount', 'firstLaunchAt', 'lastAt', 'runCount', 'v']) &&
      oldBoot.ads.v === 1 && oldBoot.ads.dayCount === 0 && oldBoot.ads.lastAt === 0 &&
      oldBoot.ads.firstLaunchAt > 0 && oldBoot.firstLaunchAt === oldBoot.ads.firstLaunchAt &&
      oldBoot.ads.runCount.a === 0 && oldBoot.ads.runCount.b === 0 &&
      oldBoot.old.progress === '3' && oldBoot.old.stars === oldStarsJson &&
      oldBoot.old.sound === '0' && oldBoot.old.daily === oldDailyJson && oldBoot.old.achv === oldAchvJson &&
      oldEntry.state === 'hidden' && oldEntry.reason === 'noConsent' &&
      oldMc.creates === 0 && oldMc.loads === 0 && oldMc.shows === 0,
    JSON.stringify({ oldBoot, oldEntry, oldMc })
  );

  await cdp.eval(`(() => {
    localStorage.setItem('ddx_ads', '{{{broken-json');
    localStorage.setItem('ddx_privacy_consent', JSON.stringify({ version: 'v2', choice: 'agree', at: 123456 }));
    localStorage.setItem('ddx_motion', '1');
    return true;
  })()`);
  await reloadReady();
  await sleep(280);
  const corruptBoot = await cdp.eval(`(() => {
    const raw = (k) => localStorage.getItem(k);
    const parse = (k) => { try { return JSON.parse(raw(k)); } catch (e) { return null; } };
    const ads = parse('ddx_ads');
    return {
      dialog: window.__ddx.scenes.dialog, consent: window.__ddx.ads.getConsent(),
      consentRec: parse('ddx_privacy_consent'),
      ads, keys: ads ? Object.keys(ads).sort() : null,
      data: window.__ddx.ads._debug.getData(),
      firstLaunchAt: window.__ddx.ads.firstLaunchAt,
      old: { progress: raw('ddx_progress'), stars: raw('ddx_stars'), daily: raw('ddx_daily'), achv: raw('ddx_achv') },
    };
  })()`);
  await installMock({ loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  await mockReset();
  const corruptEntry = await cdp.eval(`window.__ddx.ads.entryState('a')`);
  const corruptMc = await mockCounters();
  check(
    'R-405·QA-R-04 ddx_ads 损坏（{{{broken-json）+ 合法 v2 同意：启动不崩、静默回落默认并重写 6 字段、不覆盖旧存档 key、首启 60s 内入口隐藏且 0 广告调用',
    corruptBoot.dialog === null && corruptBoot.consent === 'agreed' &&
      corruptBoot.consentRec && corruptBoot.consentRec.version === 'v2' && corruptBoot.consentRec.choice === 'agree' &&
      corruptBoot.ads && JSON.stringify(corruptBoot.keys) === JSON.stringify(['day', 'dayCount', 'firstLaunchAt', 'lastAt', 'runCount', 'v']) &&
      corruptBoot.ads.v === 1 && corruptBoot.ads.dayCount === 0 && corruptBoot.ads.lastAt === 0 &&
      corruptBoot.ads.firstLaunchAt > 0 && corruptBoot.data && corruptBoot.data.firstLaunchAt === corruptBoot.ads.firstLaunchAt &&
      corruptBoot.old.progress === '3' && corruptBoot.old.stars === oldStarsJson &&
      corruptBoot.old.daily === oldDailyJson && corruptBoot.old.achv === oldAchvJson &&
      corruptEntry.state === 'hidden' && corruptEntry.reason === 'firstLaunch' &&
      corruptMc.creates === 0 && corruptMc.loads === 0 && corruptMc.shows === 0,
    JSON.stringify({ corruptBoot, corruptEntry, corruptMc })
  );

  // ============================================================ 12. 重载段：减少动效（ddx_motion=0）广告 UI 静态分支
  await cdp.eval(`(() => {
    const now = Date.now();
    const day = new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
    localStorage.setItem('ddx_progress', '2');
    localStorage.setItem('ddx_stars', JSON.stringify({ '1': 3 }));
    localStorage.setItem('ddx_motion', '0');
    localStorage.setItem('ddx_privacy_consent', JSON.stringify({ version: 'v2', choice: 'agree', at: now - 1000 }));
    localStorage.setItem('ddx_ads', JSON.stringify({ v: 1, day: day, dayCount: 0, lastAt: 0, firstLaunchAt: now - 120000, runCount: { a: 0, b: 0 } }));
    localStorage.removeItem('ddx_achv');
    return true;
  })()`);
  await reloadReady();
  await sleep(280);
  await installMock({ loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  await mockReset();
  await cdp.eval(`(() => {
    window.__scales = [];
    const proto = CanvasRenderingContext2D.prototype;
    if (!proto.__ddxScaleRec) {
      proto.__ddxScaleRec = true;
      const orig = proto.scale;
      proto.scale = function (sx, sy) {
        try { if (window.__scales) window.__scales.push([sx, sy]); } catch (e) {}
        return orig.apply(this, arguments);
      };
    }
    return true;
  })()`);
  const motionBoot = await cdp.eval(`({ reduced: window.__ddx.scenes._internals.isMotionReduced(), key: window.__ddx.scenes._internals.getMotionKey(), raw: localStorage.getItem('ddx_motion') })`);
  await cdp.eval('window.__scales.length = 0');
  await startLevel2();
  await tapOneTile();
  await cdp.eval('window.__ddx.game.items.hint = 0');
  await sleep(120);
  await clickItem('hint');
  await sleep(260);
  const motionConfirm = await cdp.eval(`(() => {
    const sc = (window.__scales || []).filter((p) => p[0] === p[1]);
    return { dialog: window.__ddx.scenes.dialog, scales: sc.slice(0, 8), allOne: sc.every((p) => p[0] === 1), n: sc.length };
  })()`);
  await cdp.eval('window.__scales.length = 0');
  await clickDialog('adConfirmCancel');
  await sleep(120);
  await forceLose();
  const motionResult = await cdp.eval(`(() => {
    const I = window.__ddx.scenes._internals;
    const regs = I.getRegions();
    const sc = (window.__scales || []).filter((p) => p[0] === p[1]);
    return {
      status: window.__ddx.game.status, ad: !!regs.find((r) => r.id === 'resultAdRescue'),
      scales: sc.slice(0, 8), allOne: sc.every((p) => p[0] === 1), n: sc.length,
    };
  })()`);
  await shot('ads-reduced-motion-result.png');
  check(
    'R-405·QA-R-04/AD-58/AD-62 减少动效（ddx_motion=0）：isMotionReduced=true；确认弹窗与失败面板渲染 ctx.scale 恒 (1,1) 无缩放（静态分支），广告入口/状态正常',
    motionBoot.reduced === true && motionBoot.key === '0' && motionBoot.raw === '0' &&
      motionConfirm.dialog === 'adConfirm' && motionConfirm.n > 0 && motionConfirm.allOne === true &&
      motionResult.status === 'lost' && motionResult.ad === true && motionResult.n > 0 && motionResult.allOne === true,
    JSON.stringify({ motionBoot, motionConfirm, motionResult })
  );

  // ============================================================ 13. 重载段：隐私模式（localStorage 全部抛错）降级
  const privacyScript = await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      const deny = function () { throw new DOMException('storage disabled for privacy-mode test', 'SecurityError'); };
      try {
        Storage.prototype.getItem = deny;
        Storage.prototype.setItem = deny;
        Storage.prototype.removeItem = deny;
        Storage.prototype.clear = deny;
      } catch (e) {}
      window.__ddxPrivacyModeTest = true;
      return true;
    })()`,
  });
  await reloadReady();
  await sleep(320);
  const privBoot = await cdp.eval(`(() => {
    const I = window.__ddx.scenes._internals;
    const A = window.__ddx.ads;
    return {
      privacyMode: window.__ddxPrivacyModeTest === true,
      storageThrows: (() => { try { localStorage.getItem('ddx_ads'); return false; } catch (e) { return true; } })(),
      screen: window.__ddx.scenes.screen, dialog: window.__ddx.scenes.dialog,
      consent: A.getConsent(), prompt: A.needsConsentPrompt(),
      firstLaunchAt: A.firstLaunchAt, dayCount: A.dayCount, ads: A._debug.getData(),
      motionReduced: I.isMotionReduced(), achvCount: I.achvUnlockedCount(),
    };
  })()`);
  await installMock({ loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  await mockReset();
  const privEntry = await cdp.eval(`window.__ddx.ads.entryState('a')`);
  await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await sleep(140);
  await cdp.eval('window.__ddx.scenes.startLevel(2)');
  await sleep(180);
  const privTap = await tapOneTile();
  const privPlay = await cdp.eval(`({ screen: window.__ddx.scenes.screen, dialog: window.__ddx.scenes.dialog, status: window.__ddx.game.status, slotLen: window.__ddx.game.slot.tiles.length, mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows } })`);
  check(
    'R-405·QA-R-04 隐私模式（localStorage 读写全部抛错）：启动不崩、静默降级内存态（同意未决定/首启/动效默认/成就空）、0 广告调用；关闭同意弹层后核心玩法可玩',
    privBoot.privacyMode === true && privBoot.storageThrows === true &&
      privBoot.screen === 'menu' && privBoot.dialog === 'consent' && privBoot.consent === 'undecided' &&
      privBoot.prompt === true && privBoot.firstLaunchAt > 0 && privBoot.dayCount === 0 &&
      privBoot.ads && privBoot.ads.v === 1 && privBoot.ads.dayCount === 0 &&
      privBoot.motionReduced === false && privBoot.achvCount === 0 &&
      privEntry.state === 'hidden' && privEntry.reason === 'noConsent' &&
      privPlay.screen === 'game' && privPlay.dialog === null && privPlay.status === 'playing' &&
      privPlay.slotLen >= 1 && privPlay.mock.creates === 0 && privPlay.mock.loads === 0 && privPlay.mock.shows === 0 &&
      privTap === true,
    JSON.stringify({ privBoot, privEntry, privPlay, tapped: privTap })
  );
  if (privacyScript && privacyScript.identifier) {
    await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: privacyScript.identifier });
  }
  await reloadReady();
  await sleep(280);
  await installMock({ loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });

  // ============================================================ 14. PM 裁定 71874ec / QA 83447d0 口径对齐补测
  // 14.1 createRewardedVideoAd 为函数但同步抛错 / 返回无效实例：入口按条件显示（不预调用 create），
  // 点击后捕获走失败降级（load/show=0、不发奖不扣次、Toast 原文、连续失败 2 次置灰冷却 30s）。
  const jumpAdTime = async (deltaMs) => {
    const cur = await cdp.eval('Date.now()');
    await cdp.eval(`(${AD_DATE_SET})(${cur + deltaMs})`);
    return cur + deltaMs;
  };
  await cdp.eval(NET_AUDIT_INSTALL);
  await cdp.eval('window.__ddx.ads.setConsent("agree")');
  await installMock({ createImpl: 'throw', loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  await mockReset();
  await startLevel2();
  await tapOneTile();
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  await sleep(80);
  await forceLose();
  await sleep(140);
  const throwPanel = await cdp.eval(`(() => {
    const I = window.__ddx.scenes._internals;
    const regs = I.getRegions();
    return {
      status: window.__ddx.game.status, entry: I.getAdsEntryState('a'),
      ad: !!regs.find((r) => r.id === 'resultAdRescue'),
      mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows },
    };
  })()`);
  await cdp.touchAt('result', 'adRescue');
  await sleep(220);
  const throwA1 = await cdp.eval(`(() => {
    const A = window.__ddx.ads; const g = window.__ddx.game; const I = window.__ddx.scenes._internals; const regs = I.getRegions();
    return {
      status: g.status, result: window.__ddx.scenes.result ? { win: window.__ddx.scenes.result.win } : null,
      entry: I.getAdsEntryState('a'), ad: !!regs.find((r) => r.id === 'resultAdRescue'),
      failure: A.failureCount, lastOutcome: A.lastOutcome, lastAt: A.lastAt,
      itemsUsed: g.itemsUsed, out: g.items.out, undo: g.items.undo, dayCount: A.dayCount,
      toast: I.getToast(), req: A.currentRequest, paused: g.paused, suppressed: window.__ddx.audio.isSuppressed(),
      mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows },
    };
  })()`);
  await jumpAdTime(60000);
  await sleep(150);
  await cdp.touchAt('result', 'adRescue');
  await sleep(220);
  const throwA2 = await cdp.eval(`(() => {
    const A = window.__ddx.ads; const g = window.__ddx.game; const I = window.__ddx.scenes._internals; const regs = I.getRegions();
    return {
      entry: I.getAdsEntryState('a'), ad: !!regs.find((r) => r.id === 'resultAdRescue'),
      failure: A.failureCount, lastOutcome: A.lastOutcome, lastAt: A.lastAt, slots: A.slots, cooldownUntil: A.cooldownUntil,
      itemsUsed: g.itemsUsed, out: g.items.out, undo: g.items.undo, dayCount: A.dayCount,
      toast: I.getToast(), req: A.currentRequest, paused: g.paused, suppressed: window.__ddx.audio.isSuppressed(),
      mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows },
    };
  })()`);
  await cdp.touchAt('result', 'adRescue'); // 置灰态点击：仅 Toast，不请求
  await sleep(140);
  const throwGreyClick = await cdp.eval(`({ dialog: window.__ddx.scenes.dialog, toast: window.__ddx.scenes._internals.getToast(), entry: window.__ddx.scenes._internals.getAdsEntryState('a'), mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows } })`);
  check(
    'R-405·PM71874ec/QA83447d0/AD-01/AD-02/AD-11 createRewardedVideoAd 同步抛错：入口按条件显示且不预调用 create；点击后捕获失败降级（create=1、load/show=0、不发奖不扣次、Toast 原文、不弹平台错误框），60s 后第二次失败 failure=2 置灰冷却 30s，置灰点击仅 Toast 0 请求',
    throwPanel.status === 'lost' && throwPanel.entry && throwPanel.entry.state === 'active' && throwPanel.ad === true &&
      throwPanel.mock.creates === 0 && throwPanel.mock.loads === 0 && throwPanel.mock.shows === 0 &&
      throwA1.status === 'lost' && throwA1.result && throwA1.result.win === false &&
      throwA1.failure === 1 && throwA1.lastOutcome === 'failed' && throwA1.lastAt > 0 &&
      throwA1.itemsUsed === 0 && throwA1.out === 0 && throwA1.undo === 1 && throwA1.dayCount === 0 &&
      throwA1.toast && throwA1.toast.text === LABELS.toastFail && throwA1.req === null &&
      throwA1.paused === false && throwA1.suppressed === false && throwA1.ad === false &&
      throwA1.entry && throwA1.entry.state === 'hidden' && throwA1.entry.reason === 'interval' &&
      throwA1.mock.creates === 1 && throwA1.mock.loads === 0 && throwA1.mock.shows === 0 &&
      throwA2.entry && throwA2.entry.state === 'grey' && throwA2.entry.visible === true && throwA2.ad === true &&
      throwA2.failure === 2 && throwA2.lastOutcome === 'failed' &&
      throwA2.slots.a.cooldownUntil === throwA2.lastAt + 30000 && throwA2.slots.a.greyUntil === throwA2.lastAt + 30000 &&
      throwA2.cooldownUntil === throwA2.lastAt + 30000 &&
      throwA2.itemsUsed === 0 && throwA2.out === 0 && throwA2.undo === 1 && throwA2.dayCount === 0 &&
      throwA2.toast && throwA2.toast.text === LABELS.toastFail && throwA2.req === null &&
      throwA2.paused === false && throwA2.suppressed === false &&
      throwA2.mock.creates === 2 && throwA2.mock.loads === 0 && throwA2.mock.shows === 0 &&
      throwGreyClick.dialog === null && throwGreyClick.toast && throwGreyClick.toast.text === LABELS.toastFail &&
      throwGreyClick.entry.state === 'grey' && throwGreyClick.mock.creates === 2 &&
      throwGreyClick.mock.loads === 0 && throwGreyClick.mock.shows === 0,
    JSON.stringify({ throwPanel, throwA1, throwA2, throwGreyClick })
  );

  await jumpAdTime(60000);
  await installMock({ createImpl: 'invalid', loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  await mockReset();
  await startLevel2();
  await tapOneTile();
  await cdp.eval('window.__ddx.game.items.hint = 0');
  await sleep(120);
  await clickItem('hint');
  const invalidConfirm = await cdp.eval(`({ dialog: window.__ddx.scenes.dialog, mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows } })`);
  await clickDialog('adConfirmWatch');
  await sleep(220);
  const invalidB1 = await cdp.eval(`(() => {
    const A = window.__ddx.ads; const g = window.__ddx.game; const I = window.__ddx.scenes._internals;
    return {
      dialog: window.__ddx.scenes.dialog, charges: g.items.hint, itemsUsed: g.itemsUsed, dayCount: A.dayCount,
      failure: A.failureCount, lastOutcome: A.lastOutcome, lastAt: A.lastAt,
      entry: I.getAdsEntryState('b'), toast: I.getToast(), req: A.currentRequest,
      paused: g.paused, suppressed: window.__ddx.audio.isSuppressed(),
      mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows },
    };
  })()`);
  await jumpAdTime(60000);
  await sleep(150);
  await clickItem('hint');
  await clickDialog('adConfirmWatch');
  await sleep(220);
  const invalidB2 = await cdp.eval(`(() => {
    const A = window.__ddx.ads; const g = window.__ddx.game; const I = window.__ddx.scenes._internals;
    return {
      dialog: window.__ddx.scenes.dialog, charges: g.items.hint, itemsUsed: g.itemsUsed, dayCount: A.dayCount,
      failure: A.failureCount, lastOutcome: A.lastOutcome, lastAt: A.lastAt,
      entry: I.getAdsEntryState('b'), slots: A.slots, cooldownUntil: A.cooldownUntil, toast: I.getToast(),
      req: A.currentRequest, paused: g.paused, suppressed: window.__ddx.audio.isSuppressed(),
      mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows },
    };
  })()`);
  check(
    'R-405·PM71874ec/QA83447d0/AD-02/AD-11 createRewardedVideoAd 返回无效实例（缺 load/show）：入口/确认弹窗阶段不预调用 create；点击后捕获（load/show=0、不发奖不扣次、Toast 原文），第二次失败 failure=2 置灰冷却 30s',
    invalidConfirm.dialog === 'adConfirm' &&
      invalidConfirm.mock.creates === 0 && invalidConfirm.mock.loads === 0 && invalidConfirm.mock.shows === 0 &&
      invalidB1.dialog === null && invalidB1.charges === 0 && invalidB1.itemsUsed === 0 && invalidB1.dayCount === 0 &&
      invalidB1.failure === 1 && invalidB1.lastOutcome === 'failed' && invalidB1.lastAt > 0 &&
      invalidB1.entry && invalidB1.entry.state === 'hidden' && invalidB1.entry.reason === 'interval' &&
      invalidB1.toast && invalidB1.toast.text === LABELS.toastFail && invalidB1.req === null &&
      invalidB1.paused === false && invalidB1.suppressed === false &&
      invalidB1.mock.creates >= 1 && invalidB1.mock.loads === 0 && invalidB1.mock.shows === 0 &&
      invalidB2.dialog === null && invalidB2.charges === 0 && invalidB2.itemsUsed === 0 && invalidB2.dayCount === 0 &&
      invalidB2.failure === 2 && invalidB2.lastOutcome === 'failed' &&
      invalidB2.entry && invalidB2.entry.state === 'grey' && invalidB2.entry.visible === true &&
      invalidB2.slots.b.cooldownUntil === invalidB2.lastAt + 30000 && invalidB2.slots.b.greyUntil === invalidB2.lastAt + 30000 &&
      invalidB2.cooldownUntil === invalidB2.lastAt + 30000 &&
      invalidB2.toast && invalidB2.toast.text === LABELS.toastFail && invalidB2.req === null &&
      invalidB2.paused === false && invalidB2.suppressed === false &&
      invalidB2.mock.loads === 0 && invalidB2.mock.shows === 0,
    JSON.stringify({ invalidConfirm, invalidB1, invalidB2 })
  );

  // 14.2 R-01：广告已展示后关闭瞬间离线 + onClose isEnded===true 仍本地发奖（无网络调用）；离线入口隐藏
  await jumpAdTime(60000);
  await installMock({ createImpl: 'ok', loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  await mockReset();
  await startLevel2();
  await tapOneTile();
  await cdp.eval('window.__ddx.game.items.hint = 0');
  await sleep(120);
  await clickItem('hint');
  await clickDialog('adConfirmWatch');
  await sleep(160);
  const r01Showing = await cdp.eval(`(() => { const A = window.__ddx.ads; const g = window.__ddx.game; return { req: A.currentRequest, showing: A.isShowing(), loading: A.isLoading(), charges: g.items.hint, dayCount: A.dayCount, paused: g.paused, suppressed: window.__ddx.audio.isSuppressed() }; })()`);
  await cdp.eval(`Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })`);
  const r01OfflineEntry = await cdp.eval(`window.__ddx.ads.entryState('b')`);
  await fireClose(true);
  await sleep(180);
  const r01After = await cdp.eval(`(() => {
    const A = window.__ddx.ads; const g = window.__ddx.game; const I = window.__ddx.scenes._internals;
    return {
      offline: navigator.onLine === false, charges: g.items.hint, itemsUsed: g.itemsUsed, dayCount: A.dayCount,
      runCount: A.runCount, lastOutcome: A.lastOutcome, lastAt: A.lastAt, req: A.currentRequest,
      paused: g.paused, suppressed: window.__ddx.audio.isSuppressed(), toast: I.getToast(), status: g.status,
      net: window.__adNet,
    };
  })()`);
  await cdp.eval(`Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })`);
  check(
    'R-405·PM71874ec/QA83447d0/R-01 广告已展示后关闭瞬间离线且 onClose isEnded===true：仍本地发奖（道具+1、dayCount+1、runCount.b=1、无失败/无额外 Toast、H5 0 网络请求）；离线时入口隐藏',
    r01Showing.req && r01Showing.showing === true && r01Showing.loading === false &&
      r01Showing.charges === 0 && r01Showing.dayCount === 0 && r01Showing.paused === true && r01Showing.suppressed === true &&
      r01OfflineEntry.state === 'hidden' && r01OfflineEntry.reason === 'offline' &&
      r01After.offline === true && r01After.charges === 1 && r01After.itemsUsed === 0 &&
      r01After.dayCount === r01Showing.dayCount + 1 && r01After.runCount.b === 1 &&
      r01After.lastOutcome === 'rewarded' && r01After.lastAt > 0 && r01After.req === null &&
      r01After.paused === false && r01After.suppressed === false && r01After.toast === null &&
      r01After.status === 'playing' &&
      r01After.net && r01After.net.fetch === 0 && r01After.net.xhr === 0 && r01After.net.ws === 0 && r01After.net.beacon === 0,
    JSON.stringify({ r01Showing, r01OfflineEntry, r01After })
  );

  // R-02：广告在途断网 → 仍依赖 3s 超时降级（不立即终止/不发奖/不扣次）
  await jumpAdTime(60000);
  await installMock({ createImpl: 'ok', loadImpl: 'resolve', showImpl: 'hang', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  await mockReset();
  await startLevel2();
  await tapOneTile();
  await cdp.eval('window.__ddx.game.items.hint = 0');
  await sleep(120);
  const r02Day0 = await cdp.eval('window.__ddx.ads.dayCount');
  await clickItem('hint');
  await clearTexts();
  await cdp.eval(TEXT_RECORDER);
  const r02Start = Date.now();
  await clickDialog('adConfirmWatch');
  await cdp.eval(`Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })`);
  await sleep(1300);
  const r02t1 = await cdp.eval(`(() => { const A = window.__ddx.ads; const g = window.__ddx.game; const I = window.__ddx.scenes._internals; return { req: A.currentRequest, loading: A.isLoading(), suppressed: window.__ddx.audio.isSuppressed(), paused: g.paused, toast: I.getToast(), entry: I.getAdsEntryState('b') }; })()`);
  await sleep(1000);
  const r02t2 = await cdp.eval(`({ req: !!window.__ddx.ads.currentRequest, loading: window.__ddx.ads.isLoading(), toast: window.__ddx.scenes._internals.getToast() })`);
  await sleep(1000);
  const r02t3 = await cdp.eval(`(() => {
    const A = window.__ddx.ads; const g = window.__ddx.game; const I = window.__ddx.scenes._internals;
    return {
      req: A.currentRequest, loading: A.isLoading(), suppressed: window.__ddx.audio.isSuppressed(), paused: g.paused,
      toast: I.getToast(), failure: A.failureCount, lastOutcome: A.lastOutcome, lastAt: A.lastAt,
      charges: g.items.hint, itemsUsed: g.itemsUsed, dayCount: A.dayCount, status: g.status,
    };
  })()`);
  const r02Wall = Date.now() - r02Start;
  await cdp.eval(`Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })`);
  check(
    'R-405·PM71874ec/QA83447d0/R-02 广告在途断网（show 挂起 + offline）：不立即终止、~3s 超时后失败降级（Toast 原文、不发奖不扣次、恢复计时/音效、失败计数+1）',
    r02t1.req && r02t1.loading === true && r02t1.suppressed === true && r02t1.paused === true &&
      r02t1.entry && r02t1.entry.state === 'hidden' && r02t1.entry.reason === 'offline' &&
      (!r02t1.toast || r02t1.toast.text !== LABELS.toastFail) &&
      r02t2.req === true && r02t2.loading === true && (!r02t2.toast || r02t2.toast.text !== LABELS.toastFail) &&
      r02t3.req === null && r02t3.loading === false && r02t3.suppressed === false && r02t3.paused === false &&
      r02t3.toast && r02t3.toast.text === LABELS.toastFail && r02t3.failure === 1 && r02t3.lastOutcome === 'failed' &&
      r02t3.lastAt > 0 && r02t3.charges === 0 && r02t3.itemsUsed === 0 && r02t3.dayCount === r02Day0 &&
      r02t3.status === 'playing' && r02Wall >= 2900 && r02Wall < 6000 &&
      r02t1.req && r02t1.loading === true && r02t1.req.displayed === false,
    JSON.stringify({ r02t1, r02t2, r02t3, wall: r02Wall, day0: r02Day0 })
  );

  // R-02：在途断网 + 平台 onError → 立即失败降级；中途关闭 isEnded!==true 离线不发奖
  await jumpAdTime(60000);
  await installMock({ createImpl: 'ok', loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  await mockReset();
  await startLevel2();
  await tapOneTile();
  await cdp.eval('window.__ddx.game.items.hint = 0');
  await sleep(120);
  const r02ErrDay0 = await cdp.eval('window.__ddx.ads.dayCount');
  await clickItem('hint');
  await clickDialog('adConfirmWatch');
  await sleep(160);
  const r02ErrShowing = await cdp.eval(`(() => ({ showing: window.__ddx.ads.isShowing(), dayCount: window.__ddx.ads.dayCount, charges: window.__ddx.game.items.hint }))()`);
  await cdp.eval(`Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })`);
  await fireError({ errCode: '1004' });
  await sleep(180);
  const r02Err = await cdp.eval(`(() => { const A = window.__ddx.ads; const g = window.__ddx.game; const I = window.__ddx.scenes._internals; return { req: A.currentRequest, failure: A.failureCount, lastOutcome: A.lastOutcome, lastErrorCode: A.lastErrorCode, lastAt: A.lastAt, toast: I.getToast(), charges: g.items.hint, itemsUsed: g.itemsUsed, dayCount: A.dayCount, paused: g.paused, suppressed: window.__ddx.audio.isSuppressed(), status: g.status }; })()`);
  await cdp.eval(`Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })`);
  await jumpAdTime(60000);
  await installMock({ createImpl: 'ok', loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
  await mockReset();
  await startLevel2();
  await tapOneTile();
  await cdp.eval('window.__ddx.game.items.hint = 0');
  await sleep(120);
  const r02CancelDay0 = await cdp.eval('window.__ddx.ads.dayCount');
  await clickItem('hint');
  await clickDialog('adConfirmWatch');
  await sleep(160);
  await cdp.eval(`Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })`);
  await fireClose(false);
  await sleep(180);
  const r02Cancel = await cdp.eval(`(() => { const A = window.__ddx.ads; const g = window.__ddx.game; const I = window.__ddx.scenes._internals; return { req: A.currentRequest, charges: g.items.hint, itemsUsed: g.itemsUsed, dayCount: A.dayCount, runCount: A.runCount, lastOutcome: A.lastOutcome, lastAt: A.lastAt, toast: I.getToast(), paused: g.paused, suppressed: window.__ddx.audio.isSuppressed(), status: g.status }; })()`);
  await cdp.eval(`Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })`);
  check(
    'R-405·PM71874ec/QA83447d0/R-02 在途断网 + 平台 onError：立即失败降级（1004、不发奖不扣次、Toast 原文）；离线中途关闭 isEnded!==true：不发奖不扣次、Toast 取消文案、lastAt 更新',
    r02ErrShowing.showing === true && r02ErrShowing.dayCount === r02ErrDay0 && r02ErrShowing.charges === 0 &&
      r02Err.req === null && r02Err.failure === 1 && r02Err.lastOutcome === 'failed' && r02Err.lastErrorCode === 1004 &&
      r02Err.lastAt > 0 && r02Err.toast && r02Err.toast.text === LABELS.toastFail &&
      r02Err.charges === 0 && r02Err.itemsUsed === 0 && r02Err.dayCount === r02ErrDay0 &&
      r02Err.paused === false && r02Err.suppressed === false && r02Err.status === 'playing' &&
      r02Cancel.req === null && r02Cancel.charges === 0 && r02Cancel.itemsUsed === 0 && r02Cancel.dayCount === r02CancelDay0 &&
      r02Cancel.runCount.b === 0 && r02Cancel.lastOutcome === 'cancelled' && r02Cancel.lastAt > 0 &&
      r02Cancel.toast && r02Cancel.toast.text === LABELS.toastCancel &&
      r02Cancel.paused === false && r02Cancel.suppressed === false && r02Cancel.status === 'playing',
    JSON.stringify({ r02ErrShowing, r02Err, r02Cancel, r02ErrDay0, r02CancelDay0 })
  );

  const netPM = await cdp.eval('window.__adNet');
  const nonLocalPM = cdp.requests.filter((u) => !u.startsWith('http://127.0.0.1:' + PORT + '/') && !u.startsWith('data:'));
  check(
    'R-405·PM71874ec/QA83447d0 补测段（create 抛错/无效实例/离线完播/在途断网）新增 fetch/XHR/WebSocket/beacon = 0，无外网请求',
    netPM && netPM.fetch === 0 && netPM.xhr === 0 && netPM.beacon === 0 && netPM.ws === 0 && nonLocalPM.length === 0,
    JSON.stringify({ netPM, nonLocalPM: nonLocalPM.slice(0, 5) })
  );

  // 14.3 QA 83447d0：strict consent 旧字符串存档启动重弹同意弹层（版本不符/未决定），拒绝/未决定 0 广告调用、入口隐藏、核心玩法可玩
  for (const legacy of ['agreed', 'agree']) {
    const legacyNow = Date.now();
    const legacyDay = new Date(legacyNow + 8 * 3600 * 1000).toISOString().slice(0, 10);
    await cdp.eval(`(() => {
      localStorage.clear();
      localStorage.setItem('ddx_progress', '2');
      localStorage.setItem('ddx_stars', JSON.stringify({ '1': 3 }));
      localStorage.setItem('ddx_motion', '1');
      localStorage.setItem('ddx_privacy_consent', ${JSON.stringify(legacy)});
      localStorage.setItem('ddx_ads', JSON.stringify({ v: 1, day: ${JSON.stringify(legacyDay)}, dayCount: 0, lastAt: 0, firstLaunchAt: ${legacyNow - 120000}, runCount: { a: 0, b: 0 } }));
      return true;
    })()`);
    await reloadReady();
    await sleep(280);
    await installMock({ createImpl: 'ok', loadImpl: 'resolve', showImpl: 'resolve', loadReject: null, showReject: null, errorOnShow: null, closeOnShow: null });
    await mockReset();
    await sleep(120);
    const legacyBoot = await cdp.eval(`(() => {
      const I = window.__ddx.scenes._internals;
      return {
        dialog: window.__ddx.scenes.dialog, screen: window.__ddx.scenes.screen,
        consent: window.__ddx.ads.getConsent(), record: window.__ddx.ads.getConsentRecord(),
        prompt: window.__ddx.ads.needsConsentPrompt(), rawConsent: localStorage.getItem('ddx_privacy_consent'),
        entry: I.getAdsEntryState('a'),
        mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows },
      };
    })()`);
    let play;
    let afterAction;
    if (legacy === 'agreed') {
      // 未决定路径：返回键关闭本次同意弹层（不写 agree），核心可玩
      await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await sleep(140);
      await startLevel2();
      await tapOneTile();
      await cdp.eval('window.__ddx.game.items.hint = 0');
      await sleep(100);
      await clickItem('hint');
      await sleep(120);
      afterAction = await cdp.eval(`({ consent: window.__ddx.ads.getConsent(), rawConsent: localStorage.getItem('ddx_privacy_consent'), prompt: window.__ddx.ads.needsConsentPrompt(), dialog: window.__ddx.scenes.dialog })`);
      play = await cdp.eval(`(() => { const I = window.__ddx.scenes._internals; const g = window.__ddx.game; return { screen: window.__ddx.scenes.screen, dialog: window.__ddx.scenes.dialog, status: g.status, slotLen: g.slot.tiles.length, toast: I.getToast(), mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows } }; })()`);
    } else {
      // 拒绝路径：legacy 'agree' 不再视为同意，点拒绝写 v2 decline，0 调用、入口隐藏、核心可玩
      await clickDialog('consentDecline');
      await sleep(180);
      afterAction = await cdp.eval(`({ consent: window.__ddx.ads.getConsent(), record: JSON.parse(localStorage.getItem('ddx_privacy_consent') || 'null'), dialog: window.__ddx.scenes.dialog, entry: window.__ddx.scenes._internals.getAdsEntryState('a') })`);
      await startLevel2();
      await tapOneTile();
      await cdp.eval('window.__ddx.game.items.hint = 0');
      await sleep(100);
      await clickItem('hint');
      await sleep(120);
      play = await cdp.eval(`(() => { const I = window.__ddx.scenes._internals; const g = window.__ddx.game; return { screen: window.__ddx.scenes.screen, dialog: window.__ddx.scenes.dialog, status: g.status, slotLen: g.slot.tiles.length, toast: I.getToast(), mock: { creates: window.__tapMock.creates, loads: window.__tapMock.loads, shows: window.__tapMock.shows } }; })()`);
    }
    const baseOk =
      legacyBoot.dialog === 'consent' && legacyBoot.screen === 'menu' &&
      legacyBoot.consent === 'undecided' && legacyBoot.record === null && legacyBoot.prompt === true &&
      legacyBoot.rawConsent === legacy &&
      legacyBoot.entry && legacyBoot.entry.state === 'hidden' && legacyBoot.entry.reason === 'noConsent' &&
      legacyBoot.mock.creates === 0 && legacyBoot.mock.loads === 0 && legacyBoot.mock.shows === 0 &&
      play && play.screen === 'game' && play.dialog === null && play.status === 'playing' && play.slotLen >= 1 &&
      play.toast && play.toast.text === '提示次数已用完' &&
      play.mock.creates === 0 && play.mock.loads === 0 && play.mock.shows === 0;
    const actionOk = legacy === 'agreed'
      ? afterAction.consent === 'undecided' && afterAction.rawConsent === legacy && afterAction.prompt === true && afterAction.dialog === null
      : afterAction.consent === 'refused' && afterAction.record && afterAction.record.version === 'v2' &&
        afterAction.record.choice === 'decline' && afterAction.dialog === null &&
        afterAction.entry && afterAction.entry.state === 'hidden' && afterAction.entry.reason === 'noConsent';
    check(
      'R-405·QA83447d0/strict consent 旧字符串存档 ddx_privacy_consent="' + legacy + '" 启动重弹同意弹层（未决定/版本不符）：0 create/load/show、入口隐藏、核心玩法可玩（' + (legacy === 'agreed' ? '未决定关闭后' : '拒绝后') + '仍 0 调用）',
      baseOk && actionOk,
      JSON.stringify({ legacy, legacyBoot, afterAction, play })
    );
  }

  await cdp.eval(NET_AUDIT_INSTALL);
  const netFinal = await cdp.eval('window.__adNet');
  const nonLocalFinal = cdp.requests.filter((u) => !u.startsWith('http://127.0.0.1:' + PORT + '/') && !u.startsWith('data:'));
  check(
    'R-405·QA-R-04 重载段全程无外网请求（旧存档/损坏/减少动效/隐私模式/恢复），恢复后 fetch/XHR/WebSocket/beacon 初始为 0',
    netFinal && netFinal.fetch === 0 && netFinal.xhr === 0 && netFinal.ws === 0 && netFinal.beacon === 0 && nonLocalFinal.length === 0,
    JSON.stringify({ netFinal, nonLocalFinal: nonLocalFinal.slice(0, 5), total: cdp.requests.length })
  );
  await checkPermAudit(
    'R-405·AD-41 预注入权限包装全程 0 调用（含旧存档/损坏/减少动效/隐私模式/恢复重载后）；包装自检可置位'
  );
  if (permScriptId) {
    await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: permScriptId });
  }
}

module.exports = { runAdsSuite };
