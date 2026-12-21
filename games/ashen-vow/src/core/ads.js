/*!
 * 《余火誓约 EMBER VOW》广告核心（v1.1）
 * 导出：AV.AdService / AV.TapTapAdService / AV.NullAdService / AV.createAdService / AV.AdPolicy
 * 说明：
 *  - 真实 TapTap H5 宿主激励视频：window.tap.createRewardedVideoAd({})（单例、无 adUnitId、无第三方 SDK、无网络请求）
 *  - 仅 onClose(res && res.isEnded === true) 发奖；loadFailure/onError/超时/提前关闭不发奖；同一请求恰好结算一次
 *  - auto 无宿主返回不可用服务，绝不自动回退开发构建专用广告组件（独立文件仅开发构建加载）
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  var PROVIDER_TAPTAP = 'taptap';
  var PROVIDER_NONE = 'none';
  var DEFAULT_PLACEMENTS = ['revive', 'drop_protect', 'altar_blessing'];

  function adsConfig() { return (AV.CONFIG && AV.CONFIG.ads) ? AV.CONFIG.ads : {}; }
  function supportedPlacements() {
    var c = adsConfig();
    return Array.isArray(c.supportedPlacements) && c.supportedPlacements.length ? c.supportedPlacements : DEFAULT_PLACEMENTS;
  }
  function isSupportedPlacement(placement) { return supportedPlacements().indexOf(placement) >= 0; }
  function isFunction(fn) { return typeof fn === 'function'; }
  function hasOwn(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
  function toNumber(value) { var n = typeof value === 'number' ? value : Number(value); return isFinite(n) ? n : 0; }
  function label(key, fallback) {
    var c = adsConfig();
    return (c.labels && c.labels[key]) ? c.labels[key] : fallback;
  }
  function extractCode(err, fallback) {
    if (err && err.code !== undefined && err.code !== null && err.code !== '') return String(err.code);
    if (err && err.errCode !== undefined && err.errCode !== null && err.errCode !== '') {
      var n = Number(err.errCode);
      return isFinite(n) ? String(n) : String(err.errCode);
    }
    if (err && err.errno !== undefined && err.errno !== null && err.errno !== '') {
      var n2 = Number(err.errno);
      return isFinite(n2) ? String(n2) : String(err.errno);
    }
    return fallback;
  }
  function extractMessage(err, fallback) {
    if (typeof err === 'string' && err) return err;
    if (err && err.message) return String(err.message);
    if (err && err.errMsg) return String(err.errMsg);
    return fallback;
  }
  function failureResult(placement, provider, code, message, raw) {
    return {
      status: 'failed', placement: placement, provider: provider,
      error: { code: code, message: message },
      raw: raw === undefined ? null : raw
    };
  }
  function notify(service, handlers, kind, result) {
    handlers = handlers || {};
    var hooks = service.hooks || {};
    var hookFn = hooks[kind];
    var handlerFn = handlers[kind];
    var method = kind;
    var firstError = null;
    if (isFunction(hookFn) && isFunction(service[method])) {
      try { service[method](result); } catch (err) { firstError = err; }
    }
    if (isFunction(handlerFn) && handlerFn !== hookFn) {
      try { handlerFn(result); } catch (err) { if (!firstError) firstError = err; }
    }
    if (firstError) service._lastCallbackError = firstError;
  }
  function asyncFailure(service, handlers, placement, provider, code, message) {
    var result = failureResult(placement, provider, code, message);
    return Promise.resolve().then(function () {
      notify(service, handlers, 'onFail', result);
      return result;
    });
  }

  /* ============================ AdService 基类 ============================ */
  function AdService(hooks) { this.hooks = hooks || {}; }
  AdService.prototype.isAvailable = function () { return false; };
  AdService.prototype.getProviderName = function () { return PROVIDER_NONE; };
  AdService.prototype.showRewarded = function (placement, handlers) {
    return asyncFailure(this, handlers || {}, placement, this.getProviderName(), 'UNAVAILABLE', label('unavailable', '广告当前不可用，可正常回祭坛继续。'));
  };
  AdService.prototype.onSuccess = function (result) { if (this.hooks && isFunction(this.hooks.onSuccess)) return this.hooks.onSuccess(result); return undefined; };
  AdService.prototype.onFail = function (result) { if (this.hooks && isFunction(this.hooks.onFail)) return this.hooks.onFail(result); return undefined; };
  AdService.prototype.onCancel = function (result) { if (this.hooks && isFunction(this.hooks.onCancel)) return this.hooks.onCancel(result); return undefined; };
  AdService.prototype.destroy = function () {};

  /* 不可用服务（无宿主/未同意/商店无 tap 时使用，绝不伪造成功） */
  function NullAdService(hooks, reason) {
    AdService.call(this, hooks || {});
    this._reason = reason || 'SDK_UNAVAILABLE';
  }
  NullAdService.prototype = Object.create(AdService.prototype);
  NullAdService.prototype.constructor = NullAdService;
  NullAdService.prototype.getProviderName = function () { return PROVIDER_NONE; };
  NullAdService.prototype.isAvailable = function () { return false; };
  NullAdService.prototype.showRewarded = function (placement, handlers) {
    var msg = this._reason === 'NO_HOST' ? label('noHost', '当前环境未提供激励视频，可正常游玩。') : label('unavailable', '广告当前不可用，可正常回祭坛继续。');
    return asyncFailure(this, handlers || {}, placement, PROVIDER_NONE, this._reason, msg);
  };

  /* ============================ TapTap 激励视频适配器 ============================ */
  function resolveTap() {
    var r = global;
    try { return (r && r.tap) ? r.tap : null; } catch (e) { return null; }
  }
  function resolveGlobalTapSdk() {
    var r = global;
    try {
      if (r && r.tap && isFunction(r.tap.createRewardedVideoAd)) return r.tap;
    } catch (e) { /* ignore */ }
    return null;
  }

  function TapTapAdService(options) {
    options = options || {};
    AdService.call(this, options.hooks || {});
    var cfg = adsConfig();
    this._explicitSdk = options.sdk !== undefined;
    this._sdk = options.sdk !== undefined ? options.sdk : undefined;
    this._timeoutMs = options.timeoutMs !== undefined ? Math.max(0, toNumber(options.timeoutMs)) : (cfg.loadTimeoutMs !== undefined ? toNumber(cfg.loadTimeoutMs) : 8000);
    this._closeSafetyMs = options.closeSafetyMs !== undefined ? Math.max(0, toNumber(options.closeSafetyMs)) : (cfg.closeSafetyMs !== undefined ? toNumber(cfg.closeSafetyMs) : 120000);
    this._adInstance = null;
    this._adSdkRef = null;
    this._request = null;
  }
  TapTapAdService.prototype = Object.create(AdService.prototype);
  TapTapAdService.prototype.constructor = TapTapAdService;

  TapTapAdService.prototype.getProviderName = function () { return PROVIDER_TAPTAP; };
  TapTapAdService.prototype._getSdk = function () {
    if (this._explicitSdk) return this._sdk || null;
    return resolveGlobalTapSdk();
  };
  TapTapAdService.prototype.hasHost = function () {
    var sdk = this._getSdk();
    return !!(sdk && isFunction(sdk.createRewardedVideoAd));
  };
  TapTapAdService.prototype.isAvailable = function (placement) {
    return this.hasHost() && isSupportedPlacement(placement);
  };
  TapTapAdService.prototype._disposeAd = function () {
    var inst = this._adInstance;
    this._adInstance = null;
    this._adSdkRef = null;
    if (inst && isFunction(inst.destroy)) {
      try { inst.destroy(); } catch (e) { /* ignore */ }
    }
  };
  TapTapAdService.prototype._ensureAd = function () {
    var sdk = this._getSdk();
    if (!sdk || !isFunction(sdk.createRewardedVideoAd)) return null;
    if (this._adInstance && this._adSdkRef === sdk) return this._adInstance;
    this._disposeAd();
    var inst = sdk.createRewardedVideoAd({});
    if (!inst || !isFunction(inst.load) || !isFunction(inst.show)) {
      if (inst && isFunction(inst.destroy)) { try { inst.destroy(); } catch (e) {} }
      return null;
    }
    this._adInstance = inst;
    this._adSdkRef = sdk;
    var self = this;
    try {
      if (isFunction(inst.onLoad)) inst.onLoad(function () {});
      if (isFunction(inst.onError)) inst.onError(function (err) { self._handlePlatformError(err); });
      if (isFunction(inst.onClose)) inst.onClose(function (res) { self._handlePlatformClose(res); });
    } catch (e) {
      this._disposeAd();
      throw e;
    }
    return inst;
  };
  TapTapAdService.prototype._handlePlatformError = function (err) {
    var req = this._request;
    if (!req || req.settled) return;
    this._finish(req, 'onFail', failureResult(req.placement, PROVIDER_TAPTAP, extractCode(err, 'AD_ERROR'), extractMessage(err, label('unavailable', '广告加载或播放失败')), err));
  };
  TapTapAdService.prototype._handlePlatformClose = function (res) {
    var req = this._request;
    if (!req || req.settled) return;
    if (res && res.isEnded === true) {
      this._finish(req, 'onSuccess', { status: 'completed', placement: req.placement, provider: PROVIDER_TAPTAP });
    } else {
      this._finish(req, 'onCancel', {
        status: 'cancelled', placement: req.placement, provider: PROVIDER_TAPTAP,
        error: { code: 'USER_CANCELLED', message: '用户未看完广告，未领取奖励' }
      });
    }
  };
  TapTapAdService.prototype._clearTimers = function (req) {
    if (!req || !req.timers) return;
    if (req.timers.startup) { try { clearTimeout(req.timers.startup); } catch (e) {} req.timers.startup = null; }
    if (req.timers.close) { try { clearTimeout(req.timers.close); } catch (e) {} req.timers.close = null; }
  };
  TapTapAdService.prototype._finish = function (req, kind, result) {
    if (!req || req.settled) return;
    req.settled = true;
    this._clearTimers(req);
    if (this._request === req) this._request = null;
    try {
      notify(this, req.handlers, kind, result);
    } finally {
      if (isFunction(req.resolve)) req.resolve(result);
    }
  };
  TapTapAdService.prototype.showRewarded = function (placement, handlers) {
    var self = this;
    handlers = handlers || {};
    if (!isSupportedPlacement(placement)) return asyncFailure(this, handlers, placement, PROVIDER_TAPTAP, 'UNKNOWN_PLACEMENT', '不支持的广告位');
    if (this._request) return asyncFailure(this, handlers, placement, PROVIDER_TAPTAP, 'BUSY', '广告正在播放中');
    var sdk = this._getSdk();
    if (!sdk || !isFunction(sdk.createRewardedVideoAd)) {
      return asyncFailure(this, handlers, placement, PROVIDER_TAPTAP, 'SDK_UNAVAILABLE', label('noHost', '当前环境未提供激励视频，可正常游玩。'));
    }
    return new Promise(function (resolve) {
      var req = { placement: placement, handlers: handlers, settled: false, displayed: false, resolve: resolve, timers: { startup: null, close: null } };
      self._request = req;
      req.timers.startup = setTimeout(function () {
        if (req.settled || self._request !== req || req.displayed) return;
        self._finish(req, 'onFail', failureResult(placement, PROVIDER_TAPTAP, 'TIMEOUT', label('unavailable', '广告加载超时')));
      }, self._timeoutMs);
      var ad;
      try {
        ad = self._ensureAd();
      } catch (err) {
        self._finish(req, 'onFail', failureResult(placement, PROVIDER_TAPTAP, extractCode(err, 'CREATE_FAILED'), extractMessage(err, '创建激励视频广告失败'), err));
        return;
      }
      if (!ad) {
        if (req.settled) return;
        self._finish(req, 'onFail', failureResult(placement, PROVIDER_TAPTAP, 'CREATE_FAILED', '激励视频广告实例不可用'));
        return;
      }
      if (!isFunction(ad.onClose)) {
        self._finish(req, 'onFail', failureResult(placement, PROVIDER_TAPTAP, 'UNSUPPORTED_SDK', 'TapTap 激励视频 SDK 未提供 onClose 回调'));
        return;
      }
      if (req.settled) return;
      var loadResult;
      try {
        loadResult = ad.load();
      } catch (err2) {
        self._finish(req, 'onFail', failureResult(placement, PROVIDER_TAPTAP, extractCode(err2, 'LOAD_FAILED'), extractMessage(err2, '广告加载失败'), err2));
        return;
      }
      Promise.resolve(loadResult).then(function () {
        if (req.settled || self._request !== req) return;
        var showResult;
        try {
          showResult = ad.show();
        } catch (err3) {
          self._finish(req, 'onFail', failureResult(placement, PROVIDER_TAPTAP, extractCode(err3, 'SHOW_FAILED'), extractMessage(err3, '广告展示失败'), err3));
          return;
        }
        Promise.resolve(showResult).then(function () {
          if (req.settled || self._request !== req) return;
          req.displayed = true;
          if (req.timers.startup) { try { clearTimeout(req.timers.startup); } catch (e) {} req.timers.startup = null; }
          req.timers.close = setTimeout(function () {
            if (req.settled || self._request !== req) return;
            self._finish(req, 'onFail', failureResult(placement, PROVIDER_TAPTAP, 'NO_CLOSE', label('unavailable', '广告未返回关闭回调')));
          }, self._closeSafetyMs);
        }, function (err4) {
          self._finish(req, 'onFail', failureResult(placement, PROVIDER_TAPTAP, extractCode(err4, 'SHOW_FAILED'), extractMessage(err4, '广告展示失败'), err4));
        });
      }, function (err5) {
        self._finish(req, 'onFail', failureResult(placement, PROVIDER_TAPTAP, extractCode(err5, 'LOAD_FAILED'), extractMessage(err5, '广告加载失败'), err5));
      });
    });
  };
  TapTapAdService.prototype.destroy = function () {
    var req = this._request;
    if (req && !req.settled) {
      this._finish(req, 'onCancel', {
        status: 'cancelled', placement: req.placement, provider: PROVIDER_TAPTAP,
        error: { code: 'DESTROYED', message: '广告服务已销毁' }
      });
    }
    this._request = null;
    this._disposeAd();
  };
  TapTapAdService.prototype.isBusy = function () { return !!this._request; };

  /* ============================ 工厂 ============================ */
  function createAdService(options) {
    options = options || {};
    var provider = options.provider || 'auto';
    if (provider !== 'mock' && provider !== 'taptap' && provider !== 'auto' && provider !== 'none') {
      throw new Error('createAdService: 未知的 provider=' + provider);
    }
    var hooks = options.hooks || {};
    var storeRelease = (global.AV_STORE_RELEASE === true) || options.allowMock === false;
    /* BUILD:DEV-START */
    function makeMock() {
      if (storeRelease || !AV.MockAdService) return null;
      return new AV.MockAdService({
        clock: options.clock, durationMs: options.durationMs, mode: options.mode,
        doc: options.doc, hooks: hooks
      });
    }
    /* BUILD:DEV-END */
    function makeTapTap() {
      return new TapTapAdService({
        units: undefined, sdk: options.sdk, hooks: hooks,
        timeoutMs: options.timeoutMs, closeSafetyMs: options.closeSafetyMs
      });
    }
    if (provider === 'mock') {
      /* BUILD:DEV-START */
      var m = makeMock();
      return m || new NullAdService(hooks, 'SDK_UNAVAILABLE');
      /* BUILD:DEV-END */
      return new NullAdService(hooks, 'SDK_UNAVAILABLE');
    }
    if (provider === 'taptap') return makeTapTap();
    if (provider === 'none') return new NullAdService(hooks, 'NO_HOST');
    // auto：有 window.tap → 真实适配；无宿主 → 不可用服务（严禁回退 Mock）
    var sdk = options.sdk !== undefined ? options.sdk : resolveGlobalTapSdk();
    if (sdk && isFunction(sdk.createRewardedVideoAd)) return makeTapTap();
    return new NullAdService(hooks, 'NO_HOST');
  }

  /* ============================ AdPolicy ============================ */
  function AdPolicy(options) {
    options = options || {};
    var cfg = adsConfig();
    var limits = options.limits || cfg.limits || {};
    this.cooldownMs = options.cooldownMs !== undefined ? toNumber(options.cooldownMs)
      : (cfg.cooldownMs !== undefined ? toNumber(cfg.cooldownMs) : 20000);
    this.firstLaunchDelayMs = options.firstLaunchDelayMs !== undefined ? toNumber(options.firstLaunchDelayMs)
      : (cfg.firstLaunchDelayMs !== undefined ? toNumber(cfg.firstLaunchDelayMs) : 60000);
    this.limits = {
      perRun: limits.perRun !== undefined ? toNumber(limits.perRun) : 5,
      perBoss: limits.perBoss !== undefined ? toNumber(limits.perBoss) : 2,
      perCheckpoint: limits.perCheckpoint !== undefined ? toNumber(limits.perCheckpoint) : 0,
      perRunDropProtect: limits.perRunDropProtect !== undefined ? toNumber(limits.perRunDropProtect)
        : (limits.dropProtectPerRun !== undefined ? toNumber(limits.dropProtectPerRun) : 2),
      perCycleBlessing: limits.perCycleBlessing !== undefined ? toNumber(limits.perCycleBlessing)
        : (limits.blessingPerCycle !== undefined ? toNumber(limits.blessingPerCycle) : 1)
    };
    this.rekindleAfterDeaths = (options.rekindleAfterDeaths !== undefined) ? toNumber(options.rekindleAfterDeaths)
      : ((cfg.rekindle && cfg.rekindle.afterDeaths !== undefined) ? toNumber(cfg.rekindle.afterDeaths) : 3);
    this.perBossExtra = (options.perBossExtra !== undefined) ? toNumber(options.perBossExtra)
      : ((cfg.rekindle && cfg.rekindle.perBossExtra !== undefined) ? toNumber(cfg.rekindle.perBossExtra) : 1);
    this.now = isFunction(options.now) ? options.now : function () { return Date.now(); };
  }
  function deny(reason, remainingMs, message) {
    return { ok: false, reason: reason, remainingMs: remainingMs || 0, message: message || '' };
  }
  function allow() { return { ok: true, reason: null, remainingMs: 0, message: '' }; }
  AdPolicy.countdownText = function (ms) {
    var totalSeconds = Math.ceil(Math.max(0, toNumber(ms)) / 1000);
    var minutes = Math.floor(totalSeconds / 60);
    var seconds = totalSeconds % 60;
    return (minutes < 10 ? '0' : '') + minutes + ':' + (seconds < 10 ? '0' : '') + seconds;
  };
  AdPolicy.prototype.countdownText = function (ms) { return AdPolicy.countdownText(ms); };

  AdPolicy.prototype._checkPreconditions = function (adState, ctx, now) {
    if (ctx.consent !== undefined && ctx.consent !== 'granted') {
      return deny('no_consent', 0, label('noConsent', '未开启广告，可正常回祭坛继续。'));
    }
    if (ctx.hostAvailable === false) {
      return deny('no_host', 0, label('noHost', '当前环境未提供激励视频，可正常游玩。'));
    }
    // 首次启动 60s：会话启动计时 + 持久化 firstLaunchAt（最严合并口径，见 lead C1 裁定）
    var firstAt = toNumber(adState.firstLaunchAt);
    var sessionUp = ctx.sessionUptimeMs;
    if (sessionUp === undefined) {
      if (ctx.sessionStartedAt !== undefined) sessionUp = now - toNumber(ctx.sessionStartedAt);
      else if (firstAt > 0) sessionUp = now - firstAt;
      else sessionUp = Infinity;
    }
    sessionUp = toNumber(sessionUp);
    if (sessionUp < this.firstLaunchDelayMs) {
      return deny('first_launch_gate', Math.ceil(this.firstLaunchDelayMs - sessionUp), '');
    }
    if (firstAt > 0 && (now - firstAt) < this.firstLaunchDelayMs) {
      return deny('first_launch_gate', Math.ceil(this.firstLaunchDelayMs - (now - firstAt)), '');
    }
    return null;
  };
  AdPolicy.prototype._checkCooldown = function (adState, now) {
    var remaining = this.cooldownMs - (now - toNumber(adState.lastRequestAt));
    if (remaining > 0) {
      var tpl = label('cooldown', '广告冷却中，还剩 {time}');
      return deny('cooldown', remaining, tpl.replace('{time}', AdPolicy.countdownText(remaining)));
    }
    return allow();
  };
  AdPolicy.prototype.canRequest = function (placement, adState, ctx) {
    ctx = ctx || {};
    adState = adState || {};
    var now = ctx.now !== undefined ? ctx.now : this.now();
    if (!isSupportedPlacement(placement)) return deny('unknown_placement', 0, '不支持的广告位');
    var pre = this._checkPreconditions(adState, ctx, now);
    if (pre) return pre;
    if (placement === 'revive') {
      var deaths = ctx.deathsThisJourney !== undefined ? toNumber(ctx.deathsThisJourney) : toNumber(adState.deathsThisJourney);
      var isRek = deaths >= this.rekindleAfterDeaths;
      if (toNumber(adState.runRevives) >= this.limits.perRun) {
        return deny('run_limit', 0, label('runLimit', '本次旅程的复活次数已用尽，可回祭坛继续。'));
      }
      if (this.limits.perCheckpoint > 0 && toNumber(adState.checkpointCycleRevives) >= this.limits.perCheckpoint) {
        return deny('checkpoint_limit', 0, label('checkpointLimit', '本祭坛周期已用于复活，可在祭坛休息后重置。'));
      }
      if (ctx.bossActive) {
        var used = toNumber(adState.bossReviveUsed);
        var rekUsed = toNumber(adState.bossRekindleUsed);
        if (isRek) {
          var totalCap = this.limits.perBoss + Math.max(0, this.perBossExtra);
          if (used + rekUsed >= totalCap) {
            return deny('boss_limit', 0, label('bossLimit', '本场 Boss 战的复活次数已用尽，可回祭坛继续。'));
          }
        } else if (used >= this.limits.perBoss) {
          return deny('boss_limit', 0, label('bossLimit', '本场 Boss 战的复活次数已用尽，可回祭坛继续。'));
        }
      }
      return this._checkCooldown(adState, now);
    }
    if (placement === 'drop_protect') {
      if (!(toNumber(ctx.carriedSouls) > 0)) return deny('no_souls', 0, '当前没有可守护的余火');
      if (toNumber(adState.runDropProtects) >= this.limits.perRunDropProtect) {
        return deny('drop_limit', 0, label('dropLimit', '本次旅程的守护余火次数已用尽。'));
      }
      return this._checkCooldown(adState, now);
    }
    if (placement === 'altar_blessing') {
      if (ctx.atAltarPanel === false) return deny('not_at_altar', 0, '请在祭坛面板使用');
      if (toNumber(adState.checkpointBlessingUsed) >= this.limits.perCycleBlessing) {
        return deny('blessing_limit', 0, label('blessingUsed', '本祭坛周期已使用祝祷，休息后可再次祈愿。'));
      }
      return this._checkCooldown(adState, now);
    }
    return deny('unknown_placement', 0, '不支持的广告位');
  };
  AdPolicy.prototype.beginRequest = function (placement, adState, ctx) {
    ctx = ctx || {};
    var now = ctx.now !== undefined ? ctx.now : this.now();
    var check = this.canRequest(placement, adState, {
      now: now, bossActive: ctx.bossActive, carriedSouls: ctx.carriedSouls,
      consent: ctx.consent, hostAvailable: ctx.hostAvailable,
      sessionUptimeMs: ctx.sessionUptimeMs, sessionStartedAt: ctx.sessionStartedAt,
      deathsThisJourney: ctx.deathsThisJourney, atAltarPanel: ctx.atAltarPanel
    });
    if (!check.ok) return check;
    if (adState) adState.lastRequestAt = now;
    return { ok: true, reason: null, remainingMs: 0, message: '', requestAt: now };
  };
  AdPolicy.prototype.applyReviveSuccess = function (adState, ctx) {
    ctx = ctx || {};
    adState = adState || {};
    adState.runRevives = toNumber(adState.runRevives) + 1;
    if (ctx.bossActive) {
      if (ctx.rekindle) adState.bossRekindleUsed = toNumber(adState.bossRekindleUsed) + 1;
      else adState.bossReviveUsed = toNumber(adState.bossReviveUsed) + 1;
    }
    return adState;
  };
  AdPolicy.prototype.applyDropProtectSuccess = function (adState) {
    adState = adState || {};
    adState.runDropProtects = toNumber(adState.runDropProtects) + 1;
    return adState;
  };
  AdPolicy.prototype.applyBlessingSuccess = function (adState) {
    adState = adState || {};
    adState.checkpointBlessingUsed = toNumber(adState.checkpointBlessingUsed) + 1;
    return adState;
  };

  AV.AD_VALID_PLACEMENTS = supportedPlacements();
  AV.AdService = AdService;
  AV.NullAdService = NullAdService;
  AV.TapTapAdService = TapTapAdService;
  AV.createAdService = createAdService;
  AV.AdPolicy = AdPolicy;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { AdService: AdService, NullAdService: NullAdService, TapTapAdService: TapTapAdService, createAdService: createAdService, AdPolicy: AdPolicy };
  }
})(typeof window !== 'undefined' ? window : globalThis);
