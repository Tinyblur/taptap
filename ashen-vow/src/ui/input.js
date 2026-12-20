/*
 * 输入层：键盘（A/D/←→、J/K/空格/L/Q/E/R/F/H/W）+ 屏幕按钮（Pointer Events 多点触控）。
 * Player 通过 consume(action) 读取“按下沿”，通过 isDown(action) 读取“按住”。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  var KEY_MAP = {
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right',
    KeyJ: 'light', KeyZ: 'light',
    KeyK: 'heavy', KeyX: 'heavy',
    Space: 'dodge',
    KeyL: 'guard', KeyC: 'guard',
    KeyH: 'heal',
    KeyQ: 'skill:ember_slash', KeyE: 'skill:shadow_raid', KeyR: 'skill:skyfall', KeyF: 'skill:finale',
    KeyW: 'interact', Enter: 'interact', ArrowUp: 'interact'
  };

  var PREVENT_CODES = {
    KeyA: 1, KeyD: 1, KeyJ: 1, KeyK: 1, KeyL: 1, KeyH: 1, KeyQ: 1, KeyE: 1, KeyR: 1, KeyF: 1, KeyW: 1,
    Space: 1, ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, KeyZ: 1, KeyX: 1, KeyC: 1
  };

  function InputManager(opts) {
    opts = opts || {};
    this.win = opts.window || (typeof window !== 'undefined' ? window : null);
    this.doc = opts.document || (typeof document !== 'undefined' ? document : null);
    this.onGesture = opts.onGesture || null;
    this.onSystemKey = opts.onSystemKey || null;
    this.enabled = true;
    this.down = {};
    this.pressed = {};
    this.pointerActions = {};
    this._pointerCount = {};
    this._keydown = this._handleKeyDown.bind(this);
    this._keyup = this._handleKeyUp.bind(this);
    this._blur = this._handleBlur.bind(this);
    if (this.win && opts.attach !== false) {
      this.win.addEventListener('keydown', this._keydown, { passive: false });
      this.win.addEventListener('keyup', this._keyup);
      this.win.addEventListener('blur', this._blur);
    }
  }

  InputManager.prototype._handleKeyDown = function (e) {
    var code = e.code || '';
    if (this.onSystemKey) this.onSystemKey(e);
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var target = e.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
    var action = KEY_MAP[code];
    if (!action) {
      if (code === 'Space' && e.preventDefault) e.preventDefault();
      return;
    }
    if (this.onGesture) this.onGesture();
    if (PREVENT_CODES[code] && e.preventDefault) e.preventDefault();
    if (e.repeat) return;
    this.down[action] = true;
    this.pressed[action] = true;
  };

  InputManager.prototype._handleKeyUp = function (e) {
    var action = KEY_MAP[e.code || ''];
    if (!action) return;
    this.down[action] = false;
  };

  InputManager.prototype._handleBlur = function () {
    this.releaseAll();
  };

  InputManager.prototype.releaseAll = function () {
    this.down = {};
    this.pressed = {};
    this.pointerActions = {};
    this._pointerCount = {};
  };

  InputManager.prototype.setEnabled = function (on) {
    this.enabled = !!on;
    if (!this.enabled) this.releaseAll();
  };

  InputManager.prototype.consume = function (action) {
    if (!this.enabled) return false;
    if (this.pressed[action]) { this.pressed[action] = false; return true; }
    return false;
  };

  InputManager.prototype.isDown = function (action) {
    if (!this.enabled) return false;
    return !!this.down[action];
  };

  InputManager.prototype.axis = function () {
    if (!this.enabled) return 0;
    var l = this.down.left ? 1 : 0;
    var r = this.down.right ? 1 : 0;
    return r - l;
  };

  InputManager.prototype.pressVirtual = function (action) {
    if (!this.enabled) return;
    this.pressed[action] = true;
  };

  InputManager.prototype.setVirtualDown = function (action, on) {
    this.down[action] = !!on;
  };

  /* 为 DOM 按钮绑定 pointerdown/up/cancel；data-action="skill" + data-skill="..." → skill:<id> */
  InputManager.prototype.bindButton = function (el) {
    if (!el || el.__avBound) return;
    el.__avBound = true;
    var self = this;
    var raw = el.getAttribute('data-action') || '';
    var action = raw;
    if (raw === 'skill') action = 'skill:' + (el.getAttribute('data-skill') || 'ember_slash');
    function down(e) {
      if (!self.enabled) return;
      if (e.button !== undefined && e.button !== 0) return;
      if (e.preventDefault) e.preventDefault();
      if (self.onGesture) self.onGesture();
      if (e.pointerId !== undefined) {
        self.pointerActions[e.pointerId] = action;
        self._pointerCount[action] = (self._pointerCount[action] || 0) + 1;
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      }
      self.down[action] = true;
      self.pressed[action] = true;
      el.classList.add('is-down');
    }
    function up(e) {
      if (e && e.preventDefault) e.preventDefault();
      var pid = e && e.pointerId;
      var act = (pid !== undefined && self.pointerActions[pid]) || action;
      if (pid !== undefined) {
        delete self.pointerActions[pid];
        self._pointerCount[act] = Math.max(0, (self._pointerCount[act] || 1) - 1);
      }
      if (action !== 'left' && action !== 'right' && action !== 'guard') self.down[act] = false;
      else if ((self._pointerCount[act] || 0) <= 0) self.down[act] = false;
      el.classList.remove('is-down');
    }
    function cancel(e) {
      up(e);
      el.classList.remove('is-down');
    }
    el.addEventListener('pointerdown', down, { passive: false });
    el.addEventListener('pointerup', up, { passive: false });
    el.addEventListener('pointercancel', cancel, { passive: false });
    el.addEventListener('lostpointercapture', cancel, { passive: false });
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  };

  InputManager.prototype.bindAll = function (root) {
    if (!root) return 0;
    var els = root.querySelectorAll('[data-action]');
    var count = 0;
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.closest && el.closest('.panel') && !el.closest('#game-hud') && !el.closest('#touch-controls')) continue;
      this.bindButton(el);
      count++;
    }
    return count;
  };

  InputManager.prototype.detach = function () {
    if (this.win) {
      this.win.removeEventListener('keydown', this._keydown);
      this.win.removeEventListener('keyup', this._keyup);
      this.win.removeEventListener('blur', this._blur);
    }
  };

  AV.InputManager = InputManager;
  AV.KEY_MAP = KEY_MAP;
  if (typeof module !== 'undefined' && module.exports) module.exports = InputManager;
})(typeof window !== 'undefined' ? window : globalThis);
