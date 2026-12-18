/**
 * audio.js — 音频接口（GDD 5：4 个音效占位，可静音，预留接口）。
 *
 * v1 用 WebAudio 振荡器合成占位音（无外部资源、无网络请求）。
 * 后续接入真实素材：Audio.registerSample('click', 'assets/sfx/click.mp3')
 * 即可覆盖对应占位音（接口已预留，加载逻辑在 registerSample 中实现）。
 */
(function (root) {
  'use strict';
  const DDX = (root.DDX = root.DDX || {});

  function createAudio() {
    let ctx = null;
    let muted = false;
    const samples = {}; // name -> HTMLAudioElement（预留给真实素材）
    const buffers = {}; // name -> AudioBuffer

    function ensureCtx() {
      if (ctx) return ctx;
      try {
        const AC = root.AudioContext || root.webkitAudioContext;
        if (AC) ctx = new AC();
      } catch (e) {
        ctx = null;
      }
      return ctx;
    }

    function tone(freq, startIn, dur, type, gainVal) {
      const c = ensureCtx();
      if (!c) return;
      const t0 = c.currentTime + startIn;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gainVal || 0.12, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    }

    const api = {
      /** 播放音效：click | match | win | lose（静音时静默） */
      play(name) {
        if (muted) return;
        if (samples[name]) {
          try {
            samples[name].currentTime = 0;
            samples[name].play();
          } catch (e) {
            /* 忽略播放失败 */
          }
          return;
        }
        try {
          switch (name) {
            case 'click':
              tone(660, 0, 0.06, 'triangle', 0.08);
              break;
            case 'match':
              tone(523, 0, 0.09, 'sine', 0.12);
              tone(784, 0.07, 0.12, 'sine', 0.12);
              break;
            case 'win':
              tone(523, 0, 0.14, 'sine', 0.12);
              tone(659, 0.12, 0.14, 'sine', 0.12);
              tone(784, 0.24, 0.16, 'sine', 0.12);
              tone(1047, 0.38, 0.3, 'sine', 0.14);
              break;
            case 'lose':
              tone(392, 0, 0.18, 'sawtooth', 0.06);
              tone(311, 0.16, 0.2, 'sawtooth', 0.06);
              tone(233, 0.34, 0.3, 'sawtooth', 0.06);
              break;
          }
        } catch (e) {
          /* 音频不可用时静默 */
        }
      },
      setMuted(v) {
        muted = !!v;
      },
      isMuted() {
        return muted;
      },
      /** 首次用户手势时调用，解锁移动端的音频上下文 */
      unlock() {
        const c = ensureCtx();
        if (c && c.state === 'suspended') c.resume().catch(() => {});
      },
      /**
       * 预留接口：注册真实音效素材（URL）。注册成功后 play(name) 优先使用素材。
       * v1 不加载任何外部资源。
       */
      registerSample(name, url) {
        const a = new Audio(url);
        a.preload = 'auto';
        samples[name] = a;
        return a;
      },
    };
    return api;
  }

  DDX.Audio = { create: createAudio };
})(typeof self !== 'undefined' ? self : this);