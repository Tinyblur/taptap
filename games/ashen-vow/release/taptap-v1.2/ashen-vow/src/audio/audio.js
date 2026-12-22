/*
 * 音效占位：全部 WebAudio 实时合成，无外部音频文件；首次用户手势后解锁。
 * 可静音；无 AudioContext 环境（无头/旧浏览器）安全降级为空操作。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  function AudioSys(options) {
    options = options || {};
    this.enabled = options.enabled !== false;
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.supported = !!(global.AudioContext || global.webkitAudioContext);
    this._lastHitAt = 0;
  }

  AudioSys.prototype.setEnabled = function (on) { this.enabled = !!on; };

  AudioSys.prototype.unlock = function () {
    if (!this.supported) return false;
    try {
      if (!this.ctx) {
        var Ctx = global.AudioContext || global.webkitAudioContext;
        this.ctx = new Ctx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.32;
        this.master.connect(this.ctx.destination);
        var len = Math.floor(this.ctx.sampleRate * 0.5);
        this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        var data = this.noiseBuffer.getChannelData(0);
        for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    } catch (e) { return false; }
  };

  AudioSys.prototype._tone = function (freq, dur, opts) {
    if (!this.enabled || !this.ctx) return;
    opts = opts || {};
    try {
      var t0 = this.ctx.currentTime + (opts.delay || 0);
      var osc = this.ctx.createOscillator();
      var g = this.ctx.createGain();
      osc.type = opts.type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (opts.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), t0 + dur);
      var peak = opts.gain === undefined ? 0.25 : opts.gain;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.012, dur * 0.2));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(this.master);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    } catch (e) { /* 忽略 */ }
  };

  AudioSys.prototype._noise = function (dur, opts) {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
    opts = opts || {};
    try {
      var t0 = this.ctx.currentTime + (opts.delay || 0);
      var src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      var filt = this.ctx.createBiquadFilter();
      filt.type = opts.filter || 'lowpass';
      filt.frequency.setValueAtTime(opts.freq || 1200, t0);
      if (opts.toFreq) filt.frequency.exponentialRampToValueAtTime(Math.max(40, opts.toFreq), t0 + dur);
      var g = this.ctx.createGain();
      var peak = opts.gain === undefined ? 0.25 : opts.gain;
      g.gain.setValueAtTime(peak, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filt); filt.connect(g); g.connect(this.master);
      src.start(t0); src.stop(t0 + dur + 0.02);
    } catch (e) { /* 忽略 */ }
  };

  AudioSys.prototype.sfx = function (name, opts) {
    if (!this.enabled) return;
    if (!this.ctx) this.unlock();
    if (!this.ctx) return;
    opts = opts || {};
    var now = this.ctx.currentTime;
    switch (name) {
      case 'ui': this._tone(620, 0.06, { type: 'triangle', gain: 0.16, to: 880 }); break;
      case 'uiBack': this._tone(520, 0.07, { type: 'triangle', gain: 0.13, to: 360 }); break;
      case 'light': this._noise(0.11, { filter: 'highpass', freq: 1800, gain: 0.12 }); break;
      case 'heavy': this._noise(0.18, { filter: 'bandpass', freq: 700, gain: 0.2 }); this._tone(140, 0.12, { type: 'sawtooth', gain: 0.08, to: 70 }); break;
      case 'hit':
        if (now - this._lastHitAt < 0.025) return;
        this._lastHitAt = now;
        this._noise(0.09, { filter: 'lowpass', freq: 1400, gain: 0.34 });
        this._tone(150, 0.1, { type: 'sine', gain: 0.3, to: 55 });
        break;
      case 'hitHeavy':
        this._noise(0.2, { filter: 'lowpass', freq: 900, gain: 0.42 });
        this._tone(110, 0.22, { type: 'sine', gain: 0.42, to: 38 });
        this._tone(60, 0.25, { type: 'square', gain: 0.12, to: 42 });
        break;
      case 'crit': this._tone(1320, 0.18, { type: 'triangle', gain: 0.2, to: 1760 }); this._noise(0.08, { filter: 'highpass', freq: 2600, gain: 0.14 }); break;
      case 'parry':
        this._tone(1480, 0.26, { type: 'square', gain: 0.16, to: 980 });
        this._tone(2220, 0.22, { type: 'triangle', gain: 0.2, to: 1500 });
        this._noise(0.16, { filter: 'highpass', freq: 2400, gain: 0.24 });
        break;
      case 'dodge': this._noise(0.18, { filter: 'bandpass', freq: 1400, toFreq: 500, gain: 0.16 }); break;
      case 'hurt': this._tone(140, 0.22, { type: 'sawtooth', gain: 0.26, to: 62 }); this._noise(0.14, { filter: 'lowpass', freq: 700, gain: 0.25 }); break;
      case 'death':
        this._tone(220, 0.5, { type: 'triangle', gain: 0.24, to: 70 });
        this._tone(110, 0.9, { type: 'sine', gain: 0.26, to: 40, delay: 0.1 });
        this._noise(0.6, { filter: 'lowpass', freq: 500, toFreq: 100, gain: 0.22 });
        break;
      case 'revive':
        [330, 440, 554, 660, 880].forEach(function (f, i) {
          this._tone(f, 0.4, { type: 'triangle', gain: 0.15, delay: i * 0.07, to: f * 1.01 });
        }, this);
        this._noise(0.5, { filter: 'highpass', freq: 1600, gain: 0.1 });
        break;
      case 'unlock':
        [523, 659, 784, 1046].forEach(function (f, i) {
          this._tone(f, 0.3, { type: 'triangle', gain: 0.16, delay: i * 0.085 });
        }, this);
        break;
      case 'roar':
        this._tone(72, 0.9, { type: 'sawtooth', gain: 0.3, to: 42 });
        this._tone(108, 0.8, { type: 'square', gain: 0.12, to: 56 });
        this._noise(0.9, { filter: 'lowpass', freq: 420, toFreq: 140, gain: 0.38 });
        break;
      case 'explosion':
        this._noise(0.45, { filter: 'lowpass', freq: 900, toFreq: 90, gain: 0.42 });
        this._tone(84, 0.45, { type: 'sine', gain: 0.4, to: 32 });
        break;
      case 'skill': this._noise(0.2, { filter: 'bandpass', freq: 900, toFreq: 2200, gain: 0.2 }); this._tone(330, 0.16, { type: 'sawtooth', gain: 0.12, to: 660 }); break;
      case 'shadow': this._tone(880, 0.1, { type: 'square', gain: 0.08, to: 440 }); this._noise(0.15, { filter: 'highpass', freq: 3000, gain: 0.14 }); break;
      case 'pickup': this._tone(880, 0.1, { type: 'triangle', gain: 0.12, to: 1320 }); break;
      case 'soul': this._tone(660, 0.12, { type: 'sine', gain: 0.1, to: 990 }); break;
      case 'heal': this._tone(440, 0.18, { type: 'sine', gain: 0.16, to: 660 }); this._tone(660, 0.22, { type: 'sine', gain: 0.12, to: 880, delay: 0.08 }); break;
      case 'deny': this._tone(180, 0.12, { type: 'square', gain: 0.12, to: 110 }); break;
      case 'gate': this._tone(90, 0.7, { type: 'sawtooth', gain: 0.2, to: 48 }); this._noise(0.7, { filter: 'lowpass', freq: 300, gain: 0.26 }); break;
      case 'step': this._noise(0.035, { filter: 'lowpass', freq: 500, gain: 0.05 }); break;
      case 'victory':
        [392, 523, 659, 784, 1046, 1318].forEach(function (f, i) {
          this._tone(f, 0.5, { type: 'triangle', gain: 0.16, delay: i * 0.11 });
        }, this);
        break;
      case 'whirl': this._noise(0.26, { filter: 'bandpass', freq: 500, toFreq: 1500, gain: 0.22 }); this._tone(180, 0.22, { type: 'sawtooth', gain: 0.1, to: 420 }); break;
      case 'skill_whirl': this._noise(0.26, { filter: 'bandpass', freq: 500, toFreq: 1500, gain: 0.22 }); this._tone(180, 0.22, { type: 'sawtooth', gain: 0.1, to: 420 }); this._tone(660, 0.16, { type: 'triangle', gain: 0.08, to: 990, delay: 0.16 }); break;
      case 'lance': this._tone(440, 0.2, { type: 'sawtooth', gain: 0.14, to: 1320 }); this._noise(0.2, { filter: 'highpass', freq: 3200, gain: 0.2 }); this._tone(220, 0.14, { type: 'sine', gain: 0.16, to: 110, delay: 0.04 }); break;
      case 'skill_lance': this._tone(440, 0.2, { type: 'sawtooth', gain: 0.14, to: 1320 }); this._noise(0.2, { filter: 'highpass', freq: 3200, gain: 0.2 }); this._tone(220, 0.14, { type: 'sine', gain: 0.16, to: 110, delay: 0.04 }); break;
      case 'exec': this._tone(132, 0.32, { type: 'sawtooth', gain: 0.26, to: 48 }); this._noise(0.3, { filter: 'lowpass', freq: 900, gain: 0.34 }); this._tone(880, 0.18, { type: 'triangle', gain: 0.12, to: 1760, delay: 0.02 }); break;
      case 'rekindle': [392, 523, 659, 784, 1046].forEach(function (f, i) { this._tone(f, 0.5, { type: 'triangle', gain: 0.15, delay: i * 0.06, to: f * 1.01 }); }, this); this._noise(0.6, { filter: 'highpass', freq: 1400, gain: 0.16 }); this._tone(110, 0.6, { type: 'sine', gain: 0.2, to: 55 }); break;
      case 'blessing': [523, 659, 784].forEach(function (f, i) { this._tone(f, 0.55, { type: 'triangle', gain: 0.12, delay: i * 0.09 }); }, this); this._noise(0.4, { filter: 'highpass', freq: 2600, gain: 0.08 }); break;
      case 'meteor_fall': this._tone(880, 0.26, { type: 'sawtooth', gain: 0.12, to: 180 }); this._noise(0.26, { filter: 'lowpass', freq: 3000, toFreq: 800, gain: 0.16 }); break;
      case 'finale_hit': this._tone(660, 0.12, { type: 'sawtooth', gain: 0.12, to: 784 }); this._noise(0.12, { filter: 'bandpass', freq: 2400, gain: 0.12 }); break;
      case 'finale_burst': [392, 523, 659].forEach(function (f, i) { this._tone(f, 0.28, { type: 'triangle', gain: 0.14, delay: i * 0.03 }); }, this); this._noise(0.3, { filter: 'lowpass', freq: 1600, gain: 0.2 }); break;
      case 'killHeal': this._tone(520, 0.12, { type: 'sine', gain: 0.1, to: 780 }); break;
      default: break;
    }
  };

  AV.AudioSys = AudioSys;
  if (typeof module !== 'undefined' && module.exports) module.exports = AudioSys;
})(typeof window !== 'undefined' ? window : globalThis);
