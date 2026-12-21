/*
 * 输入层（v1.1）：键盘（A/D/←→、J/K/空格/L/H/W、Q/1/2/E/R/F、Esc）+ 左侧虚拟摇杆（模拟量、多点触控）
 * + 触屏按钮 Pointer Events。Player 通过 consume(action) 读按下沿、isDown(action) 读按住、axis() 读 -1..1 连续轴。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  function keyToCode(key) {
    if (!key) return null;
    var k = String(key);
    if (k === ' ' || /^space$/i.test(k)) return 'Space';
    if (k.length === 1) {
      var u = k.toUpperCase();
      if (u >= 'A' && u <= 'Z') return 'Key' + u;
      if (u >= '0' && u <= '9') return 'Digit' + u;
      if (u === '↑') return 'ArrowUp';
    }
    if (/^(arrow(up|down|left|right)|enter|escape)$/i.test(k)) return k.charAt(0).toUpperCase() + k.slice(1).toLowerCase();
    return k;
  }
  function buildKeyMap(cfg) {
    var map = {
      KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
      KeyJ: 'light', KeyZ: 'light', KeyK: 'heavy', KeyX: 'heavy',
      Space: 'dodge', KeyL: 'guard', KeyC: 'guard', KeyH: 'heal',
      KeyW: 'interact', Enter: 'interact', ArrowUp: 'interact'
    };
    var skills = cfg && cfg.skills ? cfg.skills : {};
    var order = (cfg && cfg.skillOrder) || Object.keys(skills);
    for (var i = 0; i < order.length; i++) {
      var id = order[i];
      var def = skills[id];
      if (!def) continue;
      var code = keyToCode(def.key);
      if (code) map[code] = 'skill:' + id;
    }
    return map;
  }
  function buildPrevent(map) {
    var p = {};
    for (var k in map) if (Object.prototype.hasOwnProperty.call(map, k)) p[k] = 1;
    p.Space = 1; p.ArrowLeft = 1; p.ArrowRight = 1; p.ArrowUp = 1; p.ArrowDown = 1;
    p.Escape = 1;
    return p;
  }
  function isTouchDevice() {
    if (typeof window === 'undefined') return false;
    try {
      var coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
      var touch = (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) || ('ontouchstart' in window);
      return !!(coarse || touch);
    } catch (e) { return false; }
  }

  function InputManager(opts) {
    opts = opts || {};
    this.win = opts.window || (typeof window !== 'undefined' ? window : null);
    this.doc = opts.document || (typeof document !== 'undefined' ? document : null);
    this.onGesture = opts.onGesture || null;
    this.onSystemKey = opts.onSystemKey || null;
    this.onInputType = opts.onInputType || null;
    this.enabled = true;
    this.down = {};
    this.pressed = {};
    this.pointerActions = {};
    this._pointerCount = {};
    this._boundEls = [];
    this.axisValue = 0;
    this.joystick = { active: false, pointerId: null, originX: 0, originY: 0, knobX: 0, axis: 0, homeX: 0, homeY: 0 };
    this.joystickOpts = null;
    this._joystickTimers = [];
    this.KEY_MAP = buildKeyMap(opts.config || (AV.CONFIG || {}));
    this.PREVENT_CODES = buildPrevent(this.KEY_MAP);
    this._keydown = this._handleKeyDown.bind(this);
    this._keyup = this._handleKeyUp.bind(this);
    this._blur = this._handleBlur.bind(this);
    this._pointerInputType = this._handlePointerType.bind(this);
    if (this.win && opts.attach !== false) {
      this.win.addEventListener('keydown', this._keydown, { passive: false });
      this.win.addEventListener('keyup', this._keyup);
      this.win.addEventListener('blur', this._blur);
      if (this.win.addEventListener) this.win.addEventListener('pointerdown', this._pointerInputType, true);
    }
  }

  InputManager.prototype._handlePointerType = function (e) {
    if (this.onInputType && e && e.pointerType === 'touch') this.onInputType('touch');
    else if (this.onInputType && e && e.pointerType === 'mouse' && e.button === 0) this.onInputType('keyboard');
  };

  InputManager.prototype._handleKeyDown = function (e) {
    var code = e.code || '';
    if (this.onSystemKey) this.onSystemKey(e);
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var target = e.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
    if (this.onInputType && !/^(Shift|Control|Alt|Meta|Tab|CapsLock)/.test(code)) this.onInputType('keyboard');
    var action = this.KEY_MAP[code];
    if (!action) {
      if (code === 'Space' && e.preventDefault) e.preventDefault();
      return;
    }
    if (this.onGesture) this.onGesture();
    if (this.PREVENT_CODES[code] && e.preventDefault) e.preventDefault();
    if (e.repeat) return;
    this.down[action] = true;
    this.pressed[action] = true;
  };

  InputManager.prototype._handleKeyUp = function (e) {
    var action = this.KEY_MAP[e.code || ''];
    if (!action) return;
    this.down[action] = false;
  };

  InputManager.prototype._handleBlur = function () { this.releaseAll(); };

  InputManager.prototype.releaseAll = function () {
    this.down = {};
    this.pressed = {};
    this.pointerActions = {};
    this._pointerCount = {};
    this.axisValue = 0;
    this._releaseJoystickState(false);
    for (var i = 0; i < this._boundEls.length; i++) {
      var el = this._boundEls[i];
      if (el && el.classList) { el.classList.remove('is-down'); el.classList.remove('is-held'); }
      if (el && el.setAttribute) el.setAttribute('aria-pressed', 'false');
    }
  };

  InputManager.prototype.setEnabled = function (on) {
    this.enabled = !!on;
    if (!this.enabled) this.releaseAll();
    if (this.joystickOpts && this.joystickOpts.zone) {
      this.joystickOpts.zone.setAttribute && this.joystickOpts.zone.setAttribute('aria-disabled', this.enabled ? 'false' : 'true');
    }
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
    if (this.joystick && this.joystick.active) return this.joystick.axis;
    if (this.axisValue) return this.axisValue;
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
  InputManager.prototype.setVirtualAxis = function (x) {
    var v = Number(x);
    this.axisValue = isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
  };
  InputManager.prototype.clearVirtualAxis = function () { this.axisValue = 0; };

  /* 为 DOM 按钮绑定 pointerdown/up/cancel；data-action="skill" + data-skill="..." → skill:<id> */
  InputManager.prototype.bindButton = function (el) {
    if (!el || el.__avBound) return;
    el.__avBound = true;
    if (this._boundEls.indexOf(el) < 0) this._boundEls.push(el);
    var self = this;
    var raw = el.getAttribute('data-action') || '';
    var action = raw;
    if (raw === 'skill') action = 'skill:' + (el.getAttribute('data-skill') || 'ember_slash');
    function down(e) {
      if (!self.enabled) return;
      if (el.disabled) return;
      if (e.button !== undefined && e.pointerType === 'mouse' && e.button !== 0) return;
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
      if (action === 'guard') { el.classList.add('is-held'); el.setAttribute('aria-pressed', 'true'); }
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
      if (action === 'guard') { el.classList.remove('is-held'); el.setAttribute('aria-pressed', 'false'); }
    }
    function cancel(e) {
      up(e);
      el.classList.remove('is-down');
      if (action === 'guard') { el.classList.remove('is-held'); el.setAttribute('aria-pressed', 'false'); }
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
      if (el.closest && el.closest('.panel') && !el.closest('#game-hud') && !el.closest('#touch-controls') && !el.closest('#interact-wrap') && !el.closest('#screen-death') && !el.closest('#panel-bonfire')) continue;
      this.bindButton(el);
      count++;
    }
    return count;
  };

  /* ============================ 虚拟摇杆 ============================ */
  InputManager.prototype.bindJoystick = function (opts) {
    opts = opts || {};
    var zone = opts.zone || opts;
    var base = opts.base || null;
    var knob = opts.knob || null;
    if (!zone || typeof zone.addEventListener !== 'function') return false;
    var self = this;
    var win = this.win || global;
    var doc = this.doc || (win && win.document) || null;
    var st = this.joystick;
    st.active = false; st.pointerId = null; st.axis = 0; st.knobX = 0;
    this.axisValue = 0;
    var maxR = opts.maxRadius !== undefined ? Number(opts.maxRadius) : 40;
    if (!(maxR > 0)) maxR = 40;
    var deadRatio = opts.deadzone !== undefined ? Number(opts.deadzone) : 0.15;
    if (!(deadRatio >= 0 && deadRatio < 1)) deadRatio = 0.15;
    var dead = maxR * deadRatio;
    var idleTimer = null;
    this.joystickOpts = { zone: zone, base: base, knob: knob, maxRadius: maxR, deadzone: deadRatio };
    var rectCache = null;
    function measure() {
      var zr = zone.getBoundingClientRect ? zone.getBoundingClientRect() : null;
      var br = base && base.getBoundingClientRect ? base.getBoundingClientRect() : null;
      var homeX = br && br.width ? br.left + br.width / 2 : (zr ? zr.left + 56 : 56);
      var homeY = br && br.height ? br.top + br.height / 2 : (zr ? zr.bottom - 56 : 100);
      var half = br && br.width ? br.width / 2 : 56;
      rectCache = {
        zoneLeft: zr ? zr.left : 0, zoneRight: zr ? zr.right : (win.innerWidth || 400),
        zoneTop: zr ? zr.top : 64, zoneBottom: zr ? zr.bottom : (win.innerHeight || 300),
        half: half, homeX: homeX, homeY: homeY
      };
      st.homeX = homeX; st.homeY = homeY;
      return rectCache;
    }
    this._measureJoystick = measure;
    function clampOrigin(cx, cy) {
      var r = rectCache || measure();
      var minX = r.zoneLeft + r.half + 8;
      var maxX = r.zoneRight - r.half - 8;
      if (maxX < minX) { minX = maxX = (r.zoneLeft + r.zoneRight) / 2; }
      var minY = r.zoneTop + r.half + 8;
      var maxY = r.zoneBottom - r.half - 8;
      if (maxY < minY) { minY = maxY = (r.zoneTop + r.zoneBottom) / 2; }
      return {
        x: Math.max(minX, Math.min(maxX, cx)),
        y: Math.max(minY, Math.min(maxY, cy))
      };
    }
    function apply(clientX) {
      var dx = Math.max(-maxR, Math.min(maxR, clientX - st.originX));
      st.knobX = dx;
      var m = Math.abs(dx);
      var ax = 0;
      if (m > dead) {
        var t = Math.min(1, (m - dead) / (maxR - dead));
        ax = (dx < 0 ? -1 : 1) * (0.55 + 0.45 * t);
      }
      st.axis = ax;
      self.axisValue = 0;
      self.down.left = ax < 0;
      self.down.right = ax > 0;
      if (zone.dataset) zone.dataset.state = m >= 0.98 * maxR ? 'full' : 'active';
      if (zone.classList) {
        zone.classList.toggle('is-full', m >= 0.98 * maxR);
        zone.classList.add('is-active');
      }
      if (knob && knob.style) knob.style.transform = 'translate3d(' + dx + 'px,0,0)';
    }
    function onDown(e) {
      if (!self.enabled || st.active) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.preventDefault) e.preventDefault();
      if (self.onGesture) self.onGesture();
      // P2：仅真实触摸/触控笔切换为触屏输入；鼠标拖动摇杆不把桌面 keyboard 切成 touch
      if (self.onInputType && (e.pointerType === 'touch' || e.pointerType === 'pen')) self.onInputType('touch');
      rectCache = measure();
      if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
      var p = clampOrigin(e.clientX, e.clientY);
      st.active = true;
      st.pointerId = e.pointerId;
      st.originX = p.x;
      st.originY = p.y;
      try { if (zone.setPointerCapture) zone.setPointerCapture(e.pointerId); } catch (err) {}
      if (base && base.style) {
        base.style.transform = 'translate3d(' + (p.x - rectCache.homeX) + 'px,' + (p.y - rectCache.homeY) + 'px,0)';
      }
      if (zone.classList) { zone.classList.add('is-active'); zone.classList.remove('is-returning'); }
      if (zone.dataset) zone.dataset.state = 'active';
      apply(e.clientX);
    }
    function onMove(e) {
      if (!st.active || e.pointerId !== st.pointerId) return;
      if (e.preventDefault) e.preventDefault();
      apply(e.clientX);
    }
    function onUp(e) {
      if (!st.active || (e && e.pointerId !== undefined && e.pointerId !== st.pointerId)) return;
      if (e && e.preventDefault) e.preventDefault();
      self._releaseJoystickState(true);
    }
    zone.addEventListener('pointerdown', onDown, { passive: false });
    zone.addEventListener('pointermove', onMove, { passive: false });
    zone.addEventListener('pointerup', onUp, { passive: false });
    zone.addEventListener('pointercancel', onUp, { passive: false });
    zone.addEventListener('lostpointercapture', onUp, { passive: false });
    zone.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    if (win && win.addEventListener) {
      win.addEventListener('blur', function () { self.releaseAll(); });
      win.addEventListener('pagehide', function () { self.releaseAll(); });
      win.addEventListener('resize', function () { rectCache = null; });
    }
    if (doc && doc.addEventListener) {
      doc.addEventListener('visibilitychange', function () { if (doc.hidden) self.releaseAll(); });
    }
    rectCache = measure();
    return true;
  };

  InputManager.prototype._releaseJoystickState = function (animate) {
    var self = this;
    var st = this.joystick;
    var opt = this.joystickOpts;
    st.active = false; st.pointerId = null; st.knobX = 0; st.axis = 0;
    this.down.left = false; this.down.right = false;
    if (opt && opt.knob && opt.knob.style) opt.knob.style.transform = '';
    if (opt && opt.base && opt.base.style) opt.base.style.transform = '';
    if (opt && opt.zone) {
      if (opt.zone.classList) {
        opt.zone.classList.remove('is-active'); opt.zone.classList.remove('is-full');
      }
      if (opt.zone.dataset) opt.zone.dataset.state = animate ? 'returning' : 'idle';
      if (animate) {
        if (opt.zone.classList) opt.zone.classList.add('is-returning');
        var z = opt.zone;
        var t = setTimeout(function () {
          if (z.dataset && !self.joystick.active) z.dataset.state = 'idle';
          if (z.classList) z.classList.remove('is-returning');
        }, 120);
        this._joystickTimers.push(t);
      } else {
        if (opt.zone.classList) opt.zone.classList.remove('is-returning');
      }
    }
  };
  InputManager.prototype.releaseJoystick = function () { this._releaseJoystickState(false); };
  InputManager.prototype.getJoystickState = function () {
    var st = this.joystick || {};
    return { active: !!st.active, pointerId: st.pointerId, originX: st.originX, originY: st.originY, knobX: st.knobX, axis: st.axis, homeX: st.homeX, homeY: st.homeY };
  };

  InputManager.prototype.detach = function () {
    if (this.win) {
      this.win.removeEventListener('keydown', this._keydown);
      this.win.removeEventListener('keyup', this._keyup);
      this.win.removeEventListener('blur', this._blur);
    }
  };

  var initialMap = buildKeyMap(typeof AV !== 'undefined' && AV.CONFIG ? AV.CONFIG : {});
  AV.InputManager = InputManager;
  AV.KEY_MAP = initialMap;
  AV.isTouchDevice = isTouchDevice;
  if (typeof module !== 'undefined' && module.exports) module.exports = InputManager;
})(typeof window !== 'undefined' ? window : globalThis);
