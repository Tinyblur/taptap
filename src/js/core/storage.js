/**
 * storage.js — 本地存档（GDD 2.2/6 + ued-spec §7 键名约定）。
 *
 * 键名（ued-spec §7）：
 *   ddx_progress — 已解锁最大关（整数 1..10）
 *   ddx_stars    — 每关最佳星级 JSON { 关卡: 星数 }
 *   ddx_sound    — 音效开关 "1"/"0"
 * 读写失败静默降级为内存态（隐私模式等），不弹错。
 * 通过注入 storage 实现（浏览器默认 localStorage），便于在 Node 中单测。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DDX = root.DDX || {};
    root.DDX.Storage = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KEY_PROGRESS = 'ddx_progress';
  const KEY_STARS = 'ddx_stars';
  const KEY_SOUND = 'ddx_sound';
  const MAX_LEVEL = 10;

  function defaults() {
    return { v: 1, unlocked: 1, best: {}, muted: false };
  }

  /**
   * @param {object} impl 带 getItem/setItem 的对象（localStorage 兼容）
   */
  function createStorage(impl) {
    function readInt(key, dflt) {
      try {
        const raw = impl.getItem(key);
        if (raw === null || raw === undefined || raw === '') return dflt;
        const n = Math.floor(Number(raw));
        return Number.isFinite(n) ? n : dflt;
      } catch (e) {
        return dflt;
      }
    }

    function readStars() {
      try {
        const raw = impl.getItem(KEY_STARS);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return {};
        const out = {};
        for (const k in parsed) {
          const n = Math.floor(Number(parsed[k]));
          if (Number.isFinite(n) && n >= 0 && n <= 3) out[String(k)] = n;
        }
        return out;
      } catch (e) {
        return {};
      }
    }

    function load() {
      const data = defaults();
      data.unlocked = clampInt(readInt(KEY_PROGRESS, 1), 1, MAX_LEVEL, 1);
      data.best = readStars();
      let sound = null;
      try {
        sound = impl.getItem(KEY_SOUND);
      } catch (e) {}
      data.muted = sound === '0';
      return data;
    }

    function writeProgress(unlocked) {
      try {
        impl.setItem(KEY_PROGRESS, String(clampInt(unlocked, 1, MAX_LEVEL, 1)));
      } catch (e) {}
    }

    function writeStars(best) {
      try {
        impl.setItem(KEY_STARS, JSON.stringify(best));
      } catch (e) {}
    }

    /** 通关记录：刷新最佳星级、解锁下一关。返回新存档对象。 */
    function recordWin(data, level, stars) {
      const key = String(level);
      data.best[key] = Math.max(data.best[key] || 0, stars);
      data.unlocked = Math.max(data.unlocked, Math.min(level + 1, MAX_LEVEL));
      writeProgress(data.unlocked);
      writeStars(data.best);
      return data;
    }

    function setMuted(data, muted) {
      data.muted = !!muted;
      try {
        impl.setItem(KEY_SOUND, data.muted ? '0' : '1');
      } catch (e) {}
      return data;
    }

    return {
      KEY_PROGRESS,
      KEY_STARS,
      KEY_SOUND,
      MAX_LEVEL,
      defaults,
      load,
      recordWin,
      setMuted,
    };
  }

  function clampInt(v, lo, hi, dflt) {
    const n = Math.floor(Number(v));
    if (!Number.isFinite(n)) return dflt;
    return Math.max(lo, Math.min(hi, n));
  }

  return { createStorage, defaults, MAX_LEVEL, KEY_PROGRESS, KEY_STARS, KEY_SOUND };
});