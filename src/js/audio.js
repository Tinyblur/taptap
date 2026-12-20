/**
 * audio.js — 音频接口（GDD 5 + ued-spec §8 音效对照表）。
 *
 * v1 用 WebAudio 振荡器合成占位音（无外部资源、无网络请求）。
 * 音效对照（ued-spec §8）：
 *   click   点击明牌「嗒」        | deny    点暗牌低沉「闷」
 *   match   三牌消除「叮」       | match(combo) 连消音阶 +1 度/次，上限 +5 度
 *   winStar 胜利星星逐颗（音高递增）| lose    失败下行音
 *   button  按钮通用「嗒」（复用 click 合成）| danger 槽位剩 1 格心跳低音（可选）
 *
 * 后续接入真实素材：Audio.registerSample('click', 'assets/sfx/click.mp3')
 * 即可覆盖对应占位音（接口已预留）。
 */
(function (root) {
  'use strict';
  const DDX = (root.DDX = root.DDX || {});

  function createAudio() {
    let ctx = null;
    let muted = false;
    let suppressed = false; // R-405：广告加载/展示期间静音（不改变用户 ddx_sound 设置）
    const samples = {}; // name -> HTMLAudioElement（预留给真实素材）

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

    /** 半音步进：freq * 2^(n/12) */
    function step(freq, n) {
      return freq * Math.pow(2, n / 12);
    }

    const api = {
      /**
       * 播放音效。
       * @param {'click'|'deny'|'match'|'winStar'|'win'|'lose'|'button'|'danger'} name
       * @param {object} [opts] { combo: 连消次数（match 用）, star: 星序号 0..2（winStar 用） }
       */
      play(name, opts) {
        if (muted || suppressed) return;
        if (samples[name]) {
          try {
            samples[name].currentTime = 0;
            samples[name].play();
          } catch (e) {
            /* 忽略播放失败 */
          }
          return;
        }
        opts = opts || {};
        try {
          switch (name) {
            case 'click':
            case 'button':
              // 轻快「嗒」（≤80ms）
              tone(660, 0, 0.06, 'triangle', 0.08);
              break;
            case 'deny':
              // 低沉「闷」，与「嗒」明显区分
              tone(150, 0, 0.09, 'sine', 0.1);
              tone(110, 0.03, 0.08, 'sine', 0.08);
              break;
            case 'match': {
              // 清脆「叮」；连消音阶递增 +1 度/次，上限 +5 度
              const n = Math.min(Math.max((opts.combo || 1) - 1, 0), 5);
              tone(step(784, n), 0, 0.09, 'sine', 0.12);
              tone(step(1047, n), 0.06, 0.12, 'sine', 0.1);
              break;
            }
            case 'winStar': {
              // 胜利星星逐颗，音高随星数递增
              const base = [523, 659, 784][Math.min(opts.star || 0, 2)];
              tone(base, 0, 0.16, 'sine', 0.13);
              tone(step(base, 7), 0.08, 0.2, 'sine', 0.08);
              break;
            }
            case 'win':
              // 上行胜利小旋律
              tone(523, 0, 0.12, 'sine', 0.1);
              tone(659, 0.1, 0.12, 'sine', 0.1);
              tone(784, 0.2, 0.14, 'sine', 0.11);
              tone(1047, 0.32, 0.26, 'sine', 0.12);
              break;
            case 'lose':
              // 下行失败音（与碎裂抖动同步）
              tone(392, 0, 0.16, 'sawtooth', 0.05);
              tone(311, 0.14, 0.18, 'sawtooth', 0.05);
              tone(233, 0.3, 0.26, 'sawtooth', 0.05);
              break;
            case 'danger':
              // 心跳低音（可选，每呼吸周期 1 次）
              tone(98, 0, 0.1, 'sine', 0.07);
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
      /** R-405：广告加载/展示期间临时静音（与用户音效开关独立；不写存档） */
      setSuppressed(v) {
        suppressed = !!v;
      },
      isSuppressed() {
        return suppressed;
      },
      /** 首次用户手势时调用，解锁移动端的音频上下文（ued-spec §7） */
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