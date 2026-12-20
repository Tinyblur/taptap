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
    localStorage.setItem('ddx_privacy_consent', JSON.stringify({ version: 'v2', choice: 'decline', at: 1 }));
    const declined = window.__ddx.ads.entryState('a');
    localStorage.setItem('ddx_privacy_consent', 'agreed'); // 旧字符串兼容
    const legacy = window.__ddx.ads.entryState('a');
    window.__ddx.ads.setConsent('agree');
    const agreed = window.__ddx.ads.entryState('a');
    return { declined: declined.reason, legacy: legacy.state, agreed: agreed.state, raw: localStorage.getItem('ddx_privacy_consent') };
  })()`);
  check(
    'R-405·AD-49 同意状态即时生效：decline 隐藏；legacy agreed 兼容；恢复 agree 后可显示；落盘 v2 JSON',
    consentDynamic.declined === 'noConsent' && consentDynamic.legacy === 'active' && consentDynamic.agreed === 'active' &&
      JSON.parse(consentDynamic.raw).choice === 'agree',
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
  check(
    'R-405·AD-41 无新增系统权限/设备信息采集 API（权限/媒体/定位/通知）',
    await cdp.eval(`(() => {
      const bad = [];
      if (navigator.geolocation && navigator.geolocation.getCurrentPosition && navigator.geolocation.getCurrentPosition.__ddxCalled) bad.push('geo');
      if (navigator.mediaDevices && navigator.mediaDevices.__ddxCalled) bad.push('media');
      if (window.Notification && Notification.requestPermission && Notification.requestPermission.__ddxCalled) bad.push('notify');
      return bad.length === 0;
    })()`)
  );
}

module.exports = { runAdsSuite };
