/*!
 * 《余火誓约 EMBER VOW》广告/变现模块（经典脚本，无 import/export，统一挂载到 globalThis.AV）
 *
 * 包含：
 *   - AV.AdService        广告服务抽象基类（hooks + 结算回调约定）
 *   - AV.MockAdService    本地 mock 激励视频（不依赖网络；Node 无 DOM 可跑，浏览器可显示覆盖层）
 *   - AV.TapTapAdService  TapTap 激励视频适配器【占位、未真机验证】
 *   - AV.createAdService  按 provider 创建实例（auto / mock / taptap）
 *   - AV.AdPolicy         广告频次、冷却与计数（纯逻辑，配合 save.ads 的 adState 使用）
 *
 * 重要说明：
 *   本环境没有 TapTap 真机 SDK，TapTapAdService 仅按常见激励视频接口
 *   （tt.createRewardedVideoAd / ad.show / ad.load / ad.onClose / ad.onError）
 *   写成“未真机验证的占位适配器”。上线前必须对照真实 SDK 文档并在 TapTap 真机上联调，
 *   当前不代表“已接入 TapTap”。
 */
(function (global) {
  'use strict';

  var AV = global.AV = global.AV || {};

  var PROVIDER_MOCK = 'mock';
  var PROVIDER_TAPTAP = 'taptap';

  var VALID_PLACEMENTS = { revive: true, drop_protect: true };
  var MOCK_MODES = { complete: true, fail: true, cancel: true, unavailable: true };

  var COUNTDOWN_TICK_MS = 100;
  var MOCK_FAIL_REVEAL_MS = 600;
  var MOCK_CANCEL_DELAY_MS = 600;

  var RIBBON_TEXT = '本地测试广告 · 非真实广告';

  function isFunction(fn) {
    return typeof fn === 'function';
  }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isSupportedPlacement(placement) {
    return hasOwn(VALID_PLACEMENTS, placement);
  }

  function toNumber(value) {
    var n = typeof value === 'number' ? value : Number(value);
    return isFinite(n) ? n : 0;
  }

  function safeDelay(ms) {
    var n = toNumber(ms);
    return n < 0 ? 0 : n;
  }

  function resolveGlobalSdk() {
    if (typeof tt !== 'undefined' && tt) return tt;
    if (global && global.tt) return global.tt;
    return null;
  }

  function hasUnits(units) {
    if (!units || typeof units !== 'object') return false;
    for (var key in units) {
      if (hasOwn(units, key) && units[key]) return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------ *
   * 结算通知：默认 hooks 与本次 handlers 各通知一次；
   * 同一个函数同时出现在 hooks 与 handlers 时只调用一次。
   * ------------------------------------------------------------------ */
  function notify(service, handlers, kind, result) {
    handlers = handlers || {};
    var hooks = service.hooks || {};
    var hookFn = hooks[kind];
    var handlerFn = handlers[kind];
    var method = kind; // 'onSuccess' | 'onFail' | 'onCancel'
    var firstError = null;
    // 回调抛错不应破坏“恰好结算一次 / 清理完成后 resolve”的约定：记录到 _lastCallbackError 后继续。
    if (isFunction(hookFn) && isFunction(service[method])) {
      try {
        service[method](result);
      } catch (err) {
        firstError = err;
      }
    }
    if (isFunction(handlerFn) && handlerFn !== hookFn) {
      try {
        handlerFn(result);
      } catch (err) {
        if (!firstError) firstError = err;
      }
    }
    if (firstError) service._lastCallbackError = firstError;
  }

  function failureResult(placement, provider, code, message) {
    return {
      status: 'failed',
      placement: placement,
      provider: provider,
      error: { code: code, message: message }
    };
  }

  // 异步失败：通过微任务调用 onFail，保证调用方拿到 Promise 前不会同步执行回调。
  function asyncFailure(service, handlers, placement, provider, code, message) {
    var result = failureResult(placement, provider, code, message);
    return Promise.resolve().then(function () {
      notify(service, handlers, 'onFail', result);
      return result;
    });
  }

  /* ================================================================== *
   * AV.AdService —— 抽象基类
   * ================================================================== */
  function AdService(hooks) {
    this.hooks = hooks || {};
  }

  AdService.prototype.isAvailable = function (placement) {
    return false;
  };

  AdService.prototype.showRewarded = function (placement, handlers) {
    // 基类未实现：返回 rejected Promise，不同步抛出，避免炸掉调用方。
    return Promise.reject(new Error('AdService.showRewarded 未实现：请使用 MockAdService / TapTapAdService（placement=' + placement + '）'));
  };

  AdService.prototype.onSuccess = function (result) {
    if (this.hooks && isFunction(this.hooks.onSuccess)) return this.hooks.onSuccess(result);
    return undefined;
  };

  AdService.prototype.onFail = function (result) {
    if (this.hooks && isFunction(this.hooks.onFail)) return this.hooks.onFail(result);
    return undefined;
  };

  AdService.prototype.onCancel = function (result) {
    if (this.hooks && isFunction(this.hooks.onCancel)) return this.hooks.onCancel(result);
    return undefined;
  };

  /* ================================================================== *
   * 样式与 DOM 小工具（浏览器 DOM 在调用时再检测）
   * ================================================================== */
  function applyStyles(el, styles) {
    if (!el) return;
    if (!el.style) {
      try { el.style = {}; } catch (e) { return; }
    }
    var css = '';
    for (var key in styles) {
      if (!hasOwn(styles, key)) continue;
      el.style[key] = styles[key];
      var kebab = key.replace(/[A-Z]/g, function (m) { return '-' + m.toLowerCase(); });
      css += kebab + ':' + styles[key] + ';';
    }
    try { el.style.cssText = css; } catch (e) { /* 部分最小 fake DOM 不支持 cssText，忽略 */ }
  }

  function setAttr(el, name, value) {
    if (typeof el.setAttribute === 'function') el.setAttribute(name, value);
    else el[name] = value;
  }

  function removeAttr(el, name) {
    if (typeof el.removeAttribute === 'function') el.removeAttribute(name);
  }

  function addListener(el, type, fn) {
    if (!el) return;
    if (isFunction(el.addEventListener)) el.addEventListener(type, fn, false);
    else el['on' + type] = fn;
  }

  /* ================================================================== *
   * AV.MockAdService —— 本地 mock 激励视频
   * ================================================================== */
  function normalizeMode(mode) {
    if (mode === undefined || mode === null || mode === '') return 'complete';
    if (!hasOwn(MOCK_MODES, mode)) {
      throw new Error('MockAdService: 未知的广告模式 mode=' + mode + '（仅支持 complete / fail / cancel / unavailable）');
    }
    return mode;
  }

  function MockAdService(options) {
    options = options || {};
    AdService.call(this, options.hooks || {});
    this._clock = isFunction(options.clock) ? options.clock : function () { return Date.now(); };
    this._durationMs = options.durationMs === undefined ? 3000 : toNumber(options.durationMs);
    this._mode = normalizeMode(options.mode);
    // 显式传 null 表示“纯逻辑模式”；不传/undefined 时在调用时检测全局 document。
    this._doc = options.doc !== undefined ? options.doc : (typeof document !== 'undefined' ? document : null);
    this._active = false;
    this._session = null;
  }

  MockAdService.prototype = Object.create(AdService.prototype);
  MockAdService.prototype.constructor = MockAdService;

  MockAdService.prototype.getProviderName = function () {
    return PROVIDER_MOCK;
  };

  MockAdService.prototype.getMode = function () {
    return this._mode;
  };

  MockAdService.prototype.setMode = function (mode) {
    this._mode = normalizeMode(mode);
    return this._mode;
  };

  MockAdService.prototype.getDiagnostics = function () {
    return { provider: PROVIDER_MOCK, mode: this._mode, active: this._active };
  };

  MockAdService.prototype.isAvailable = function (placement) {
    return this._mode !== 'unavailable' && isSupportedPlacement(placement);
  };

  MockAdService.prototype.showRewarded = function (placement, handlers) {
    handlers = handlers || {};

    if (!isSupportedPlacement(placement)) {
      return asyncFailure(this, handlers, placement, PROVIDER_MOCK, 'UNKNOWN_PLACEMENT', '不支持的广告位');
    }
    if (this._active) {
      return asyncFailure(this, handlers, placement, PROVIDER_MOCK, 'BUSY', '广告正在播放中');
    }
    if (this._mode === 'unavailable') {
      return asyncFailure(this, handlers, placement, PROVIDER_MOCK, 'UNAVAILABLE', '广告当前不可用');
    }

    var mode = this._mode;
    var doc = this._doc;
    var useDom = !!(doc && isFunction(doc.createElement) && (doc.body || doc.documentElement));
    if (!useDom) return this._showHeadless(placement, handlers, mode);
    return this._showDom(placement, handlers, mode, doc);
  };

  /* ------------------------- 无 DOM（Node）路径 ------------------------- */
  MockAdService.prototype._showHeadless = function (placement, handlers, mode) {
    var self = this;
    var session = {
      settled: false,
      mode: mode,
      placement: placement,
      handlers: handlers,
      intervals: [],
      timeouts: [],
      removeKeyListener: null,
      overlay: null,
      resolve: null
    };
    this._active = true;
    this._session = session;

    return new Promise(function (resolve) {
      session.resolve = resolve;
      var timer = setTimeout(function () {
        if (session.settled) return;
        var kind;
        var result;
        if (mode === 'fail') {
          kind = 'onFail';
          result = failureResult(placement, PROVIDER_MOCK, 'SIMULATED_FAIL', '广告加载失败（本地模拟）');
        } else if (mode === 'cancel') {
          kind = 'onCancel';
          result = {
            status: 'cancelled',
            placement: placement,
            provider: PROVIDER_MOCK,
            error: { code: 'SIMULATED_CANCEL', message: '用户中途关闭了广告（本地模拟）' }
          };
        } else {
          kind = 'onSuccess';
          result = { status: 'completed', placement: placement, provider: PROVIDER_MOCK, simulated: true };
        }
        self._settle(session, kind, result);
      }, safeDelay(self._durationMs));
      session.timeouts.push(timer);
    });
  };

  /* --------------------------- 浏览器 DOM 路径 --------------------------- */
  MockAdService.prototype._showDom = function (placement, handlers, mode, doc) {
    var self = this;
    var resolvePromise;
    var promise = new Promise(function (resolve) { resolvePromise = resolve; });

    var session = {
      settled: false,
      mode: mode,
      placement: placement,
      handlers: handlers,
      overlay: null,
      intervals: [],
      timeouts: [],
      removeKeyListener: null,
      resolve: resolvePromise
    };

    this._active = true;
    this._session = session;

    var startAt = this._clock();
    var durationMs = safeDelay(this._durationMs);
    var countdownEl = null;
    var rewardBtn = null;
    var errorEl = null;
    var closeBtn = null;
    var countdownInterval = null;
    var rewardReady = false;

    function settle(kind, result) {
      self._settle(session, kind, result);
    }

    function cancelByUser(message) {
      settle('onCancel', {
        status: 'cancelled',
        placement: placement,
        provider: PROVIDER_MOCK,
        error: { code: 'USER_CANCELLED', message: message || '用户关闭了广告，未领取奖励' }
      });
    }

    function failByLoad() {
      settle('onFail', failureResult(placement, PROVIDER_MOCK, 'SIMULATED_FAIL', '广告加载失败（本地模拟）'));
    }

    function handleClose() {
      if (session.settled) return;
      // 按 Escape 与点击关闭按钮等价：fail 模式结算为失败，其余模式结算为取消。
      if (mode === 'fail') failByLoad();
      else cancelByUser('用户关闭了广告，未领取奖励');
    }

    function renderCountdown() {
      var remaining = durationMs - (self._clock() - startAt);
      if (remaining < 0) remaining = 0;
      countdownEl.textContent = '广告还剩 ' + Math.ceil(remaining / 1000) + ' 秒';
      return remaining;
    }

    function stopCountdown() {
      if (countdownInterval === null) return;
      clearInterval(countdownInterval);
      var idx = session.intervals.indexOf(countdownInterval);
      if (idx >= 0) session.intervals.splice(idx, 1);
      countdownInterval = null;
    }

    function enableReward() {
      if (rewardReady || session.settled || mode !== 'complete') return;
      rewardReady = true;
      rewardBtn.disabled = false;
      removeAttr(rewardBtn, 'disabled');
      rewardBtn.textContent = '领取奖励';
      rewardBtn.style.background = '#e0a43a';
      rewardBtn.style.cursor = 'pointer';
      rewardBtn.style.opacity = '1';
    }

    function onCountdownTick() {
      if (session.settled) { stopCountdown(); return; }
      var remaining = renderCountdown();
      if (remaining <= 0) {
        stopCountdown();
        if (mode === 'complete') enableReward();
      }
    }

    function onKeyDown(ev) {
      if (session.settled) return;
      var key = ev && ev.key !== undefined ? ev.key : (ev && ev.keyCode);
      if (key === 'Escape' || key === 'Esc' || key === 27) {
        if (ev && isFunction(ev.preventDefault)) ev.preventDefault();
        handleClose();
      }
    }

    function build() {
      var overlay = doc.createElement('div');
      setAttr(overlay, 'data-testid', 'mock-ad-overlay');
      setAttr(overlay, 'role', 'dialog');
      setAttr(overlay, 'aria-modal', 'true');
      applyStyles(overlay, {
        position: 'fixed',
        inset: '0',
        top: '0',
        right: '0',
        bottom: '0',
        left: '0',
        width: '100%',
        height: '100%',
        zIndex: '9999',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxSizing: 'border-box',
        padding: '16px',
        background: 'rgba(10, 8, 6, 0.86)',
        color: '#f5ecd7',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif'
      });

      var panel = doc.createElement('div');
      setAttr(panel, 'data-testid', 'mock-ad-panel');
      applyStyles(panel, {
        boxSizing: 'border-box',
        width: '100%',
        maxWidth: '360px',
        padding: '20px',
        borderRadius: '14px',
        border: '1px solid #6b4f2a',
        background: '#1c1712',
        textAlign: 'center',
        boxShadow: '0 12px 40px rgba(0, 0, 0, 0.55)'
      });
      overlay.appendChild(panel);

      var ribbon = doc.createElement('div');
      setAttr(ribbon, 'data-testid', 'mock-ad-ribbon');
      ribbon.textContent = RIBBON_TEXT;
      applyStyles(ribbon, {
        padding: '6px 10px',
        borderRadius: '8px',
        background: '#b8862b',
        color: '#1b1409',
        fontSize: '13px',
        fontWeight: '700',
        letterSpacing: '0.5px'
      });
      panel.appendChild(ribbon);

      var title = doc.createElement('div');
      setAttr(title, 'data-testid', 'mock-ad-title');
      title.textContent = placement === 'drop_protect' ? '观看广告 · 守护余火' : '观看广告复活';
      applyStyles(title, {
        margin: '14px 0 10px',
        fontSize: '20px',
        fontWeight: '700'
      });
      panel.appendChild(title);

      countdownEl = doc.createElement('div');
      setAttr(countdownEl, 'data-testid', 'mock-ad-countdown');
      countdownEl.textContent = '广告还剩 ' + Math.ceil(durationMs / 1000) + ' 秒';
      applyStyles(countdownEl, {
        margin: '8px 0 14px',
        fontSize: '14px',
        color: '#d8c7a8'
      });
      panel.appendChild(countdownEl);

      if (mode === 'fail') {
        errorEl = doc.createElement('div');
        setAttr(errorEl, 'data-testid', 'mock-ad-error');
        errorEl.textContent = '广告加载失败（本地模拟）';
        applyStyles(errorEl, {
          margin: '8px 0',
          fontSize: '14px',
          lineHeight: '1.5',
          color: '#ff8a7a'
        });
        errorEl.style.display = 'none';
        setAttr(errorEl, 'hidden', 'hidden');
        panel.appendChild(errorEl);
      }

      var actions = doc.createElement('div');
      applyStyles(actions, {
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        marginTop: '10px'
      });
      panel.appendChild(actions);

      rewardBtn = doc.createElement('button');
      rewardBtn.type = 'button';
      setAttr(rewardBtn, 'type', 'button');
      setAttr(rewardBtn, 'data-testid', 'mock-ad-reward');
      rewardBtn.disabled = true;
      setAttr(rewardBtn, 'disabled', 'disabled');
      rewardBtn.textContent = '观看完成可领取';
      applyStyles(rewardBtn, {
        padding: '12px 16px',
        borderRadius: '10px',
        border: 'none',
        background: '#6d5a3a',
        color: '#1b1409',
        fontSize: '16px',
        fontWeight: '700',
        cursor: 'not-allowed',
        opacity: '0.85'
      });
      actions.appendChild(rewardBtn);

      closeBtn = doc.createElement('button');
      closeBtn.type = 'button';
      setAttr(closeBtn, 'type', 'button');
      setAttr(closeBtn, 'data-testid', 'mock-ad-close');
      closeBtn.disabled = false;
      closeBtn.textContent = mode === 'fail' ? '关闭' : '关闭广告（不领取奖励）';
      applyStyles(closeBtn, {
        padding: '10px 16px',
        borderRadius: '10px',
        border: '1px solid #5b4a35',
        background: 'transparent',
        color: '#cdb999',
        fontSize: '14px',
        cursor: 'pointer'
      });
      actions.appendChild(closeBtn);

      addListener(rewardBtn, 'click', function () {
        if (session.settled) return;
        if (mode !== 'complete' || !rewardReady || rewardBtn.disabled) return;
        settle('onSuccess', {
          status: 'completed',
          placement: placement,
          provider: PROVIDER_MOCK,
          simulated: true
        });
      });

      addListener(closeBtn, 'click', function () {
        handleClose();
      });

      var host = doc.body || doc.documentElement;
      host.appendChild(overlay);
      session.overlay = overlay;

      // 初始倒计时文案（剩余秒数向上取整）
      renderCountdown();
      if (durationMs <= 0) {
        // 倒计时已结束：complete 模式立即启用奖励按钮，但仍须用户点击领取（不自动发奖）。
        if (mode === 'complete') enableReward();
      } else {
        countdownInterval = setInterval(onCountdownTick, COUNTDOWN_TICK_MS);
        session.intervals.push(countdownInterval);
      }

      if (mode === 'fail') {
        // 约 600ms 后展示加载失败提示，但不自动关闭，等待用户点关闭 / 按 Escape。
        var errorTimer = setTimeout(function () {
          var idx = session.timeouts.indexOf(errorTimer);
          if (idx >= 0) session.timeouts.splice(idx, 1);
          if (session.settled || !errorEl) return;
          errorEl.style.display = 'block';
          removeAttr(errorEl, 'hidden');
        }, MOCK_FAIL_REVEAL_MS);
        session.timeouts.push(errorTimer);
      }

      if (mode === 'cancel') {
        // 约 600ms 后自动关闭并结算为取消；用户也可以提前点关闭 / 按 Escape。
        var cancelTimer = setTimeout(function () {
          if (session.settled) return;
          cancelByUser('模拟用户中途关闭广告（本地模拟）');
        }, MOCK_CANCEL_DELAY_MS);
        session.timeouts.push(cancelTimer);
      }

      if (doc && isFunction(doc.addEventListener)) {
        doc.addEventListener('keydown', onKeyDown, false);
        session.removeKeyListener = function () {
          if (isFunction(doc.removeEventListener)) doc.removeEventListener('keydown', onKeyDown, false);
        };
      }
    }

    try {
      build();
    } catch (err) {
      settle('onFail', failureResult(placement, PROVIDER_MOCK, 'DOM_ERROR', '广告界面创建失败'));
    }

    return promise;
  };

  /* ------------------------------ 结算/清理 ------------------------------ */
  MockAdService.prototype._settle = function (session, kind, result) {
    if (!session || session.settled) return;
    session.settled = true;
    cleanupSession(session);
    if (this._session === session) {
      this._session = null;
      this._active = false;
    }
    try {
      notify(this, session.handlers, kind, result);
    } finally {
      if (isFunction(session.resolve)) session.resolve(result);
    }
  };

  function cleanupSession(session) {
    var i;
    for (i = 0; i < session.intervals.length; i++) clearInterval(session.intervals[i]);
    for (i = 0; i < session.timeouts.length; i++) clearTimeout(session.timeouts[i]);
    session.intervals = [];
    session.timeouts = [];

    if (isFunction(session.removeKeyListener)) {
      try { session.removeKeyListener(); } catch (e) { /* 忽略移除监听失败 */ }
      session.removeKeyListener = null;
    }

    if (session.overlay) {
      var overlay = session.overlay;
      session.overlay = null;
      try {
        if (overlay.parentNode && isFunction(overlay.parentNode.removeChild)) {
          overlay.parentNode.removeChild(overlay);
        } else if (isFunction(overlay.remove)) {
          overlay.remove();
        }
      } catch (e) { /* 忽略移除失败 */ }
    }
  }

  // 清理当前进行中的广告（如页面卸载 / 切换场景时调用）。进行中的广告按取消结算，避免 Promise 悬挂。
  MockAdService.prototype.destroy = function () {
    var session = this._session;
    if (session && !session.settled) {
      this._settle(session, 'onCancel', {
        status: 'cancelled',
        placement: session.placement,
        provider: PROVIDER_MOCK,
        error: { code: 'DESTROYED', message: '广告服务已销毁' }
      });
      return;
    }
    if (session) cleanupSession(session);
    this._session = null;
    this._active = false;
  };

  /* ================================================================== *
   * AV.TapTapAdService —— 真机接入占位（未验证）
   *
   * ！！！本环境没有 TapTap 真机 SDK，以下仅按常见激励视频接口写成的占位实现，
   * 未经真机验证；上线前必须对照真实 SDK 文档并做真机联调。！！！
   * ================================================================== */
  function TapTapAdService(options) {
    options = options || {};
    AdService.call(this, options.hooks || {});
    this.units = options.units || {};
    this.sdk = options.sdk !== undefined ? options.sdk : resolveGlobalSdk();
  }

  TapTapAdService.prototype = Object.create(AdService.prototype);
  TapTapAdService.prototype.constructor = TapTapAdService;

  TapTapAdService.prototype.getProviderName = function () {
    return PROVIDER_TAPTAP;
  };

  TapTapAdService.prototype.isAvailable = function (placement) {
    return !!(
      this.sdk &&
      isFunction(this.sdk.createRewardedVideoAd) &&
      this.units &&
      this.units[placement]
    );
  };

  function extractCode(err, fallback) {
    if (err && err.code !== undefined && err.code !== null && err.code !== '') return String(err.code);
    if (err && err.errCode !== undefined && err.errCode !== null && err.errCode !== '') return String(err.errCode);
    return fallback;
  }

  function extractMessage(err, fallback) {
    if (typeof err === 'string' && err) return err;
    if (err && err.message) return String(err.message);
    if (err && err.errMsg) return String(err.errMsg);
    return fallback;
  }

  TapTapAdService.prototype.showRewarded = function (placement, handlers) {
    var self = this;
    handlers = handlers || {};

    if (!this.isAvailable(placement)) {
      // 缺 SDK / 缺 unit：异步失败，绝不 fake 成功。
      return asyncFailure(this, handlers, placement, PROVIDER_TAPTAP, 'SDK_UNAVAILABLE', 'TapTap 广告 SDK 或广告位不可用（占位适配器，未真机验证）');
    }

    return new Promise(function (resolve) {
      var settled = false;

      function finish(kind, result) {
        if (settled) return;
        settled = true;
        try {
          notify(self, handlers, kind, result);
        } finally {
          resolve(result);
        }
      }

      // 仅在异步微任务里结算失败，避免在 Promise 构造器内同步触发 onFail。
      function failDeferred(code, message) {
        Promise.resolve().then(function () {
          finish('onFail', failureResult(placement, PROVIDER_TAPTAP, code, message));
        });
      }

      function fail(code, message) {
        finish('onFail', failureResult(placement, PROVIDER_TAPTAP, code, message));
      }

      var ad;
      try {
        ad = self.sdk.createRewardedVideoAd({ adUnitId: self.units[placement] });
      } catch (err) {
        failDeferred(extractCode(err, 'CREATE_FAILED'), extractMessage(err, '创建激励视频广告失败'));
        return;
      }

      if (!ad || !isFunction(ad.show)) {
        failDeferred('CREATE_FAILED', '激励视频广告实例不可用');
        return;
      }

      if (!isFunction(ad.onClose)) {
        failDeferred('UNSUPPORTED_SDK', 'TapTap 激励视频 SDK 未提供 onClose 回调（占位适配器无法判断观看完成）');
        return;
      }

      try {
        ad.onClose(function (res) {
          if (res && res.isEnded) {
            finish('onSuccess', { status: 'completed', placement: placement, provider: PROVIDER_TAPTAP });
          } else {
            finish('onCancel', {
              status: 'cancelled',
              placement: placement,
              provider: PROVIDER_TAPTAP,
              error: { code: 'USER_CANCELLED', message: '用户未看完广告，未领取奖励' }
            });
          }
        });
        if (isFunction(ad.onError)) {
          ad.onError(function (err) {
            fail(extractCode(err, 'AD_ERROR'), extractMessage(err, '广告加载或播放失败'));
          });
        }
      } catch (err) {
        failDeferred(extractCode(err, 'BIND_FAILED'), extractMessage(err, '绑定广告回调失败'));
        return;
      }

      var showResult;
      try {
        showResult = ad.show();
      } catch (err) {
        showResult = Promise.reject(err);
      }

      // show 失败时尝试 load 后重新 show，再失败则 onFail。
      Promise.resolve(showResult).catch(function (showErr) {
        if (settled) return undefined;
        var loadResult;
        try {
          loadResult = isFunction(ad.load) ? ad.load() : Promise.reject(showErr);
        } catch (err) {
          loadResult = Promise.reject(err);
        }
        return Promise.resolve(loadResult).then(function () {
          if (settled) return undefined;
          return ad.show();
        });
      }).catch(function (finalErr) {
        if (settled) return;
        fail(extractCode(finalErr, 'SHOW_FAILED'), extractMessage(finalErr, '广告展示失败'));
      });
    });
  };

  /* ================================================================== *
   * AV.createAdService
   * ================================================================== */
  function createAdService(options) {
    options = options || {};
    var provider = options.provider || 'auto';
    if (provider !== 'mock' && provider !== 'taptap' && provider !== 'auto') {
      throw new Error('createAdService: 未知的 provider=' + provider + '（仅支持 auto / mock / taptap）');
    }
    var hooks = options.hooks || {};

    function makeMock() {
      return new MockAdService({
        clock: options.clock,
        durationMs: options.durationMs,
        mode: options.mode,
        doc: options.doc,
        hooks: hooks
      });
    }

    if (provider === 'mock') return makeMock();

    if (provider === 'taptap') {
      return new TapTapAdService({ units: options.units || {}, sdk: options.sdk, hooks: hooks });
    }

    // auto：有可用 sdk + 有 units 才选 TapTap，否则 Mock
    var sdk = options.sdk !== undefined ? options.sdk : resolveGlobalSdk();
    if (sdk && isFunction(sdk.createRewardedVideoAd) && hasUnits(options.units || {})) {
      return new TapTapAdService({ units: options.units, sdk: sdk, hooks: hooks });
    }
    return makeMock();
  }

  /* ================================================================== *
   * AV.AdPolicy —— 频次、冷却与计数（纯逻辑）
   * ================================================================== */
  function AdPolicy(options) {
    options = options || {};
    var limits = options.limits || {};
    this.cooldownMs = options.cooldownMs === undefined ? 180000 : toNumber(options.cooldownMs);
    this.limits = {
      perCheckpoint: limits.perCheckpoint === undefined ? 1 : toNumber(limits.perCheckpoint),
      perBoss: limits.perBoss === undefined ? 1 : toNumber(limits.perBoss),
      perRun: limits.perRun === undefined ? 2 : toNumber(limits.perRun)
    };
    this.now = isFunction(options.now) ? options.now : function () { return Date.now(); };
  }

  function deny(reason, remainingMs, message) {
    return { ok: false, reason: reason, remainingMs: remainingMs, message: message };
  }

  function allow() {
    return { ok: true, reason: null, remainingMs: 0, message: '' };
  }

  AdPolicy.countdownText = function (ms) {
    var totalSeconds = Math.ceil(Math.max(0, toNumber(ms)) / 1000);
    var minutes = Math.floor(totalSeconds / 60);
    var seconds = totalSeconds % 60;
    return (minutes < 10 ? '0' : '') + minutes + ':' + (seconds < 10 ? '0' : '') + seconds;
  };

  AdPolicy.prototype.countdownText = function (ms) {
    return AdPolicy.countdownText(ms);
  };

  AdPolicy.prototype._checkCooldown = function (adState, now) {
    var remaining = this.cooldownMs - (now - toNumber(adState.lastRequestAt));
    if (remaining > 0) {
      return deny('cooldown', remaining, '广告冷却中，还剩 ' + AdPolicy.countdownText(remaining));
    }
    return allow();
  };

  AdPolicy.prototype.canRequest = function (placement, adState, ctx) {
    ctx = ctx || {};
    adState = adState || {};
    var now = ctx.now !== undefined ? ctx.now : this.now();

    if (!isSupportedPlacement(placement)) {
      return deny('unknown_placement', 0, '不支持的广告位');
    }

    if (placement === 'revive') {
      if (toNumber(adState.checkpointCycleRevives) >= this.limits.perCheckpoint) {
        return deny('checkpoint_limit', 0, '本祭坛周期已用于复活，可在祭坛休息后重置');
      }
      if (ctx.bossActive && toNumber(adState.bossReviveUsed) >= this.limits.perBoss) {
        return deny('boss_limit', 0, '本场 Boss 战已使用过广告复活');
      }
      if (toNumber(adState.runRevives) >= this.limits.perRun) {
        return deny('run_limit', 0, '本次旅程的广告复活次数已用完');
      }
      return this._checkCooldown(adState, now);
    }

    // drop_protect：不占用 revive 的检查点/Boss/单局配额
    if (!(toNumber(ctx.carriedSouls) > 0)) {
      return deny('no_souls', 0, '当前没有可守护的余火');
    }
    return this._checkCooldown(adState, now);
  };

  AdPolicy.prototype.beginRequest = function (placement, adState, ctx) {
    ctx = ctx || {};
    var now = ctx.now !== undefined ? ctx.now : this.now();
    var check = this.canRequest(placement, adState, {
      now: now,
      bossActive: ctx.bossActive,
      carriedSouls: ctx.carriedSouls
    });
    if (!check.ok) return check;
    if (adState) adState.lastRequestAt = now;
    return { ok: true, reason: null, remainingMs: 0, message: '', requestAt: now };
  };

  AdPolicy.prototype.applyReviveSuccess = function (adState, ctx) {
    ctx = ctx || {};
    adState = adState || {};
    adState.runRevives = toNumber(adState.runRevives) + 1;
    adState.checkpointCycleRevives = toNumber(adState.checkpointCycleRevives) + 1;
    if (ctx.bossActive) {
      adState.bossReviveUsed = toNumber(adState.bossReviveUsed) + 1;
    }
    return adState;
  };

  AdPolicy.prototype.applyDropProtectSuccess = function (adState) {
    return adState;
  };

  /* ================================================================== *
   * 导出
   * ================================================================== */
  AV.AdService = AdService;
  AV.MockAdService = MockAdService;
  AV.TapTapAdService = TapTapAdService;
  AV.createAdService = createAdService;
  AV.AdPolicy = AdPolicy;
})(typeof window !== 'undefined' ? window : globalThis);
