/**
 * storage.js — 本地存档（GDD 2.2 / 6）：关卡解锁进度、各关最佳星级、静音设置。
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

  const KEY = 'ddx_save_v1';
  const MAX_LEVEL = 10;

  function defaults() {
    return { v: 1, unlocked: 1, best: {}, muted: false };
  }

  /**
   * @param {object} impl 带 getItem/setItem 的对象（localStorage 兼容）
   */
  function createStorage(impl) {
    function load() {
      let data = defaults();
      try {
        const raw = impl.getItem(KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            data.unlocked = clampInt(parsed.unlocked, 1, MAX_LEVEL, 1);
            data.best =
              parsed.best && typeof parsed.best === 'object' ? sanitizeBest(parsed.best) : {};
            data.muted = !!parsed.muted;
          }
        }
      } catch (e) {
        // 存档损坏/隐私模式：回退默认值，不抛错
      }
      return data;
    }

    function save(data) {
      try {
        impl.setItem(KEY, JSON.stringify(data));
      } catch (e) {
        // 存储不可用时静默降级（游戏仍可玩，只是不保存）
      }
      return data;
    }

    /** 通关记录：刷新最佳星级、解锁下一关。返回新存档。 */
    function recordWin(data, level, stars) {
      const key = String(level);
      const prev = data.best[key] || 0;
      data.best[key] = Math.max(prev, stars);
      data.unlocked = Math.max(data.unlocked, Math.min(level + 1, MAX_LEVEL));
      return save(data);
    }

    function setMuted(data, muted) {
      data.muted = !!muted;
      return save(data);
    }

    return { KEY, MAX_LEVEL, defaults, load, save, recordWin, setMuted };
  }

  function clampInt(v, lo, hi, dflt) {
    const n = Math.floor(Number(v));
    if (!Number.isFinite(n)) return dflt;
    return Math.max(lo, Math.min(hi, n));
  }

  function sanitizeBest(best) {
    const out = {};
    for (const k in best) {
      const n = Math.floor(Number(best[k]));
      if (Number.isFinite(n) && n >= 0 && n <= 3) out[String(k)] = n;
    }
    return out;
  }

  return { createStorage, defaults, KEY, MAX_LEVEL };
});