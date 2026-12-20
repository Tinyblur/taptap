/**
 * ads.js — R-405 TapTap 激励视频广告适配层（DDX.Ads，浏览器端使用）。
 *
 * 边界（法务/平台红线）：
 *   - 仅使用 TapTap 宿主注入的 window.tap.createRewardedVideoAd({})（单例、无外部 SDK、无 adUnitId、
 *     无网络请求）；不引入任何第三方广告 SDK/脚本。
 *   - 能力按需实时检测（typeof window.tap?.createRewardedVideoAd === 'function'），绝不缓存旧值。
 *   - 仅在隐私政策 v2.0 同意（choice==='agree' && version==='v2'）后、且玩家主动点击入口时才
 *     创建/load/show 广告；未同意/拒绝/撤回不创建、不请求、不展示。
 *   - load/show 失败、onError、无填充、3s 真实墙钟超时 → 失败降级（不发奖、不扣次数/道具、不卡流程）；
 *     仅 onClose 的 isEnded === true 才发奖；同一请求只结算一次（幂等、防连点/重复回调）。
 *   - 错误码统一 Number(err.errCode ?? err.errno) 归一（iOS 字符串 / Android {errno,errCode}）。
 *   - 展示/加载期间由场景侧暂停计时与音效（opts.onAdStart/onAdEnd），结束/失败/超时后恢复。
 *
 * 状态钩子（只读，挂 window.__ddx.ads）：available/dayCount/lastAt/firstLaunchAt/runCount/
 * cooldownUntil/failureCount/currentRequest/...，供 E2E 与调试读取；详情见各 getter。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root);
  } else {
    root.DDX = root.DDX || {};
    root.DDX.Ads = factory(root);
  }
})(typeof self !== 'undefined' ? self : this, function (defaultRoot) {
  'use strict';

  // 加载/展示超时 3s（roadmap PM 决策：90s 作废）；show 成功后的 onClose 兜底仅防永久锁输入。
  var CLOSE_SAFETY_MS = 120000;

  function create(opts) {
    opts = opts || {};
    var Core = opts.core || (defaultRoot && defaultRoot.DDX && defaultRoot.DDX.AdsCore);
    if (!Core) throw new Error('DDX.AdsCore 未加载');
    var storage = opts.storage || null;
    var getRoot = opts.getRoot || function () {
      return defaultRoot;
    };
    var now = opts.now || function () {
      return Date.now();
    };
    var getContext = opts.getContext || function () {
      return { mode: 'menu', levelId: 0, clearedFirst: false };
    };
    var onAdStart = opts.onAdStart || function () {};
    var onAdEnd = opts.onAdEnd || function () {};
    var toastAd = opts.toastAd || function () {};

    var data = Core.defaultAds(now());
    var runtime = Core.defaultRuntime();
    var adInstance = null;
    var adTap = null;
    var currentRequest = null;
    var reqSeq = 0;

    function save() {
      Core.saveAds(storage, data, now());
    }

    function refreshDay(doSave) {
      var rolled = Core.rolloverDay(data, now());
      var changed = rolled.day !== data.day || rolled.dayCount !== data.dayCount;
      data = Core.cleanAds(rolled, now());
      if (changed && doSave) save();
      return data;
    }

    /** 启动初始化：读取 ddx_ads（容错）、首次写入 firstLaunchAt（刷新不重置）、
     *  跨日重置 dayCount、重置每局 runCount（刷新=新局）与内存失败计数。 */
    function init() {
      var t = now();
      var loaded = Core.loadAds(storage, t);
      var before = JSON.stringify(loaded);
      var ensured = Core.ensureFirstLaunch(loaded, t);
      data = Core.cleanAds(Core.resetRun(ensured, t), t);
      runtime = Core.defaultRuntime();
      save();
      return {
        firstLaunchChanged: JSON.stringify(loaded) !== before || data.firstLaunchAt !== loaded.firstLaunchAt,
      };
    }

    /** 新开局实例（startLevel/重开/下一关）：重置每局 runCount 与该局失败/冷却计数。 */
    function newRun() {
      var t = now();
      data = Core.cleanAds(Core.resetRun(Core.rolloverDay(data, t), t), t);
      runtime = Core.defaultRuntime();
      save();
      return Core.cleanAds(data, t);
    }

    function capability() {
      try {
        var r = getRoot();
        var tap = r && r.tap;
        return !!(tap && typeof tap.createRewardedVideoAd === 'function');
      } catch (e) {
        return false;
      }
    }

    function isOnline() {
      try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
      } catch (e) {}
      return true;
    }

    function currentContext() {
      var c;
      try {
        c = getContext() || {};
      } catch (e) {
        c = {};
      }
      return {
        mode: c.mode || 'menu',
        levelId: Number(c.levelId) || 0,
        clearedFirst: c.clearedFirst === true,
      };
    }

    function getConsent() {
      return Core.loadConsent(storage);
    }

    function getConsentRecord() {
      return Core.loadConsentRecord(storage);
    }

    function needsConsentPrompt() {
      return Core.needsConsentPrompt(storage);
    }

    // ------------------------------------------------------------ 入口状态（核心判定 + 实时上下文）

    function entryState(slot) {
      var t = now();
      refreshDay(true);
      var ctx = currentContext();
      var st = Core.entryState(data, getConsent(), {
        slot: slot === 'b' ? 'b' : 'a',
        now: t,
        capability: capability(),
        online: isOnline(),
        mode: ctx.mode,
        levelId: ctx.levelId,
        clearedFirst: ctx.clearedFirst,
        runtime: runtime,
      });
      st.online = isOnline();
      st.capability = capability();
      st.consent = getConsent();
      return st;
    }

    function isGrey(slot) {
      return entryState(slot).state === 'grey';
    }

    function canAttempt(slot) {
      return entryState(slot).state === 'active';
    }

    function baseReady() {
      var t = now();
      refreshDay(false);
      var ctx = currentContext();
      if (!capability()) return false;
      if (!isOnline()) return false;
      if (getConsent() !== Core.CONSENT_AGREED) return false;
      if (!Core.firstLaunchReady(data, t)) return false;
      if (ctx.mode !== 'level') return false;
      if (!(ctx.levelId >= 2)) return false;
      if (!ctx.clearedFirst) return false;
      return true;
    }

    function available() {
      if (!baseReady()) return false;
      var t = now();
      refreshDay(false);
      if (data.dayCount >= Core.DAILY_LIMIT) return false;
      if (!Core.intervalReady(data, t)) return false;
      var rt = Core.normalizeRuntime(runtime);
      var aOk = data.runCount.a < 1 && !(rt.greyUntil.a > t);
      var bOk = data.runCount.b < 1 && !(rt.greyUntil.b > t);
      return aOk || bOk;
    }

    // ------------------------------------------------------------ 宿主广告单例

    function disposeAd() {
      if (adInstance) {
        try {
          if (typeof adInstance.destroy === 'function') adInstance.destroy();
        } catch (e) {}
      }
      adInstance = null;
      adTap = null;
    }

    function ensureAd() {
      var r = getRoot();
      var tap = r && r.tap;
      if (!tap || typeof tap.createRewardedVideoAd !== 'function') return null;
      if (adInstance && adTap === tap) return adInstance;
      disposeAd();
      adTap = tap;
      // 单例：createRewardedVideoAd({})，无 adUnitId、无参数
      var inst = tap.createRewardedVideoAd({});
      // QA R-07：缺少 load/show 的无效实例不缓存（下次点击可重新 create 一次），
      // 避免首次返回无效实例后永久复用坏实例；如实例带 destroy 先安全销毁。
      if (!inst || typeof inst.load !== 'function' || typeof inst.show !== 'function') {
        if (inst && typeof inst.destroy === 'function') {
          try { inst.destroy(); } catch (e) {}
        }
        adTap = null;
        adInstance = null;
        return null;
      }
      adInstance = inst;
      try {
        if (typeof inst.onLoad === 'function') inst.onLoad(function () {});
        if (typeof inst.onError === 'function') {
          inst.onError(function (err) {
            handlePlatformError(err);
          });
        }
        if (typeof inst.onClose === 'function') {
          inst.onClose(function (res) {
            handlePlatformClose(res);
          });
        }
      } catch (e) {
        disposeAd();
        throw e;
      }
      return inst;
    }

    // ------------------------------------------------------------ 请求生命周期

    function clearTimers(req) {
      if (!req || !req.timers) return;
      if (req.timers.startup) {
        try {
          clearTimeout(req.timers.startup);
        } catch (e) {}
        req.timers.startup = null;
      }
      if (req.timers.close) {
        try {
          clearTimeout(req.timers.close);
        } catch (e) {}
        req.timers.close = null;
      }
    }

    function finish(req, outcome, info) {
      if (!req || req.settled) return;
      req.settled = true;
      clearTimers(req);
      var t = now();
      var applied = Core.applyResult(data, runtime, {
        slot: req.slot,
        outcome: outcome,
        now: t,
        error: info && info.error,
        errorCode: info && info.errorCode,
      });
      data = applied.data;
      runtime = applied.runtime;
      save();
      currentRequest = null;
      try {
        onAdEnd(req);
      } catch (e) {}
      var h = req.handlers || {};
      if (outcome === 'rewarded') {
        if (typeof h.onReward === 'function') {
          try {
            h.onReward(req.meta, req);
          } catch (e) {}
        }
      } else if (outcome === 'cancelled') {
        toastAd(Core.TOAST_NOT_COMPLETED);
        if (typeof h.onCancel === 'function') {
          try {
            h.onCancel(req.meta, req);
          } catch (e) {}
        }
      } else {
        toastAd(Core.TOAST_UNAVAILABLE);
        if (typeof h.onFail === 'function') {
          try {
            h.onFail(info || {}, req.meta, req);
          } catch (e) {}
        }
      }
    }

    function failRequest(req, error, reason) {
      finish(req, 'failed', { error: error, errorCode: startErrorCode(error), reason: reason });
    }

    function startErrorCode(err) {
      if (!err || typeof err !== 'object') return undefined;
      if (err.errCode !== undefined && err.errCode !== null) return Number(err.errCode);
      if (err.errno !== undefined && err.errno !== null) return Number(err.errno);
      return undefined;
    }

    function handlePlatformError(err) {
      if (!currentRequest || currentRequest.settled) return;
      failRequest(currentRequest, err, 'onError');
    }

    function handlePlatformClose(res) {
      if (!currentRequest || currentRequest.settled) return;
      var req = currentRequest;
      if (res && res.isEnded === true) finish(req, 'rewarded', null);
      else finish(req, 'cancelled', null);
    }

    function onStartupTimeout(req) {
      if (!req || req.settled || currentRequest !== req || req.displayed) return;
      failRequest(req, { errCode: 'timeout' }, 'timeout');
    }

    function onCloseSafetyTimeout(req) {
      if (!req || req.settled || currentRequest !== req) return;
      failRequest(req, { errCode: 'noClose' }, 'noClose');
    }

    function attempt(slot, handlers, meta) {
      slot = slot === 'b' ? 'b' : 'a';
      if (currentRequest) return false;
      if (!entryState(slot).ok) return false;

      var req = {
        id: ++reqSeq,
        slot: slot,
        startedAt: now(),
        settled: false,
        displayed: false,
        meta: meta || null,
        handlers: handlers || {},
        timers: { startup: null, close: null },
      };
      currentRequest = req;
      req._ad = null;

      // 1) 暂停计时/静音（场景回调；失败/超时/关闭都会在 finish 里恢复）
      try {
        onAdStart(req);
      } catch (e) {}

      // 2) 3s 真实墙钟超时（覆盖 create/load/show 启动阶段）
      req.timers.startup = setTimeout(function () {
        onStartupTimeout(req);
      }, Core.TIMEOUT_MS);

      // 3) 创建/复用宿主单例并 load → show
      var ad;
      try {
        ad = ensureAd();
      } catch (e) {
        failRequest(req, e, 'create');
        return true;
      }
      if (!ad || typeof ad.load !== 'function' || typeof ad.show !== 'function') {
        failRequest(req, { errCode: 'create' }, 'create');
        return true;
      }
      if (req.settled) return true;

      var loadResult;
      try {
        loadResult = ad.load();
      } catch (e) {
        failRequest(req, e, 'load');
        return true;
      }
      Promise.resolve(loadResult).then(
        function () {
          if (req.settled || currentRequest !== req) return;
          var showResult;
          try {
            showResult = ad.show();
          } catch (e2) {
            failRequest(req, e2, 'show');
            return;
          }
          Promise.resolve(showResult).then(
            function () {
              if (req.settled || currentRequest !== req) return;
              req.displayed = true;
              if (req.timers.startup) {
                try {
                  clearTimeout(req.timers.startup);
                } catch (e3) {}
                req.timers.startup = null;
              }
              req.timers.close = setTimeout(function () {
                onCloseSafetyTimeout(req);
              }, CLOSE_SAFETY_MS);
            },
            function (err2) {
              failRequest(req, err2, 'show');
            }
          );
        },
        function (err) {
          failRequest(req, err, 'load');
        }
      );
      return true;
    }

    function setConsent(v) {
      var c = Core.saveConsent(storage, v, now());
      if (c !== Core.CONSENT_AGREED) {
        // 拒绝/撤回：停止后续 create/load/show；已有单例销毁（若平台支持 destroy）
        disposeAd();
      }
      return c;
    }

    var api = {
      init: init,
      newRun: newRun,
      attempt: attempt,
      entryState: entryState,
      canAttempt: canAttempt,
      isGrey: isGrey,
      available: available,
      isBusy: function () {
        return !!currentRequest;
      },
      isLoading: function () {
        return !!currentRequest && !currentRequest.displayed;
      },
      isShowing: function () {
        return !!currentRequest && currentRequest.displayed;
      },
      setConsent: setConsent,
      getConsent: getConsent,
      getConsentRecord: getConsentRecord,
      needsConsentPrompt: needsConsentPrompt,
      refreshDay: function () {
        return refreshDay(true);
      },
      dispose: disposeAd,
      get day() {
        return refreshDay(true).day;
      },
      get dayCount() {
        return refreshDay(true).dayCount;
      },
      get lastAt() {
        return data.lastAt;
      },
      get firstLaunchAt() {
        return data.firstLaunchAt;
      },
      get runCount() {
        return { a: data.runCount.a, b: data.runCount.b };
      },
      get failureCount() {
        var rt = Core.normalizeRuntime(runtime);
        return Math.max(rt.failure.a || 0, rt.failure.b || 0);
      },
      get cooldownUntil() {
        var rt = Core.normalizeRuntime(runtime);
        return Math.max(rt.cooldownUntil.a || 0, rt.cooldownUntil.b || 0, rt.greyUntil.a || 0, rt.greyUntil.b || 0);
      },
      get greyUntil() {
        var rt = Core.normalizeRuntime(runtime);
        return Math.max(rt.greyUntil.a || 0, rt.greyUntil.b || 0);
      },
      get lastErrorCode() {
        return runtime.lastErrorCode;
      },
      get lastOutcome() {
        return runtime.lastOutcome;
      },
      get currentRequest() {
        if (!currentRequest) return null;
        return {
          id: currentRequest.id,
          slot: currentRequest.slot,
          startedAt: currentRequest.startedAt,
          displayed: !!currentRequest.displayed,
        };
      },
      get slots() {
        var rt = Core.normalizeRuntime(runtime);
        return {
          a: {
            failureCount: rt.failure.a || 0,
            cooldownUntil: rt.cooldownUntil.a || 0,
            greyUntil: rt.greyUntil.a || 0,
          },
          b: {
            failureCount: rt.failure.b || 0,
            cooldownUntil: rt.cooldownUntil.b || 0,
            greyUntil: rt.greyUntil.b || 0,
          },
        };
      },
      _debug: {
        getData: function () {
          return Core.cleanAds(data, now());
        },
        getRuntime: function () {
          return Core.cloneRuntime(runtime);
        },
      },
    };
    return api;
  }

  return { create: create };
});
