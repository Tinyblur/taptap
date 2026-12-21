/*!
 * 《余火誓约 EMBER VOW》Mock 激励视频（仅开发/测试构建加载；商店候选包不包含本文件）
 * 依赖 src/core/ads.js 先加载（AV.AdService / AV.AD_VALID_PLACEMENTS）。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};
  var AdService = AV.AdService || function () {};
  var PROVIDER_MOCK = 'mock';
  var MOCK_MODES = { complete: true, fail: true, cancel: true, unavailable: true };
  var COUNTDOWN_TICK_MS = 100;
  var MOCK_FAIL_REVEAL_MS = 600;
  var MOCK_CANCEL_DELAY_MS = 600;
  var RIBBON_TEXT = '本地测试广告 · 非真实广告';
  function isSupportedPlacement(placement) {
    var list = AV.AD_VALID_PLACEMENTS || ['revive', 'drop_protect', 'altar_blessing'];
    return list.indexOf(placement) >= 0;
  }
  function isFunction(fn) {
    return typeof fn === 'function';
  }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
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
  AV.MockAdService = MockAdService;
  if (typeof module !== 'undefined' && module.exports) module.exports = MockAdService;
})(typeof window !== 'undefined' ? window : globalThis);
