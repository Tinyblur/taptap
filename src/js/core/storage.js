/**
 * storage.js — 本地存档（GDD 2.2/6 + ued-spec §7 键名约定）。
 *
 * 键名（ued-spec §7）：
 *   ddx_progress — 已解锁最大关（整数 1..10）
 *   ddx_stars    — 每关最佳星级 JSON { 关卡: 星数 }
 *   ddx_sound    — 音效开关 "1"/"0"
 *   ddx_daily    — 每日挑战打卡（v1.1 R-101，只追加不迁移）：
 *                  {"v":1,"lastDone":"YYYY-MM-DD","streak":3,"history":{"YYYY-MM-DD":{"stars":3,"timeMs":87000}}}
 *                  history 最多 31 天（裁剪在 daily.js updateDaily 写入时完成）。
 *   ddx_motion   — 减少动效开关（v1.1 R-105）："1"（默认完整动效）/ "0"（减少动效）。
 * 读写失败静默降级为内存态（隐私模式等），不弹错；ddx_daily 损坏/不可用同样静默降级。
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
  const KEY_DAILY = 'ddx_daily'; // v1.1 R-101 每日挑战打卡（只追加，不迁移/不覆盖旧 key）
  const KEY_MOTION = 'ddx_motion'; // v1.1 R-105 减少动效（"1" 默认完整动效 / "0" 减少动效）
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

    // ------------------------------------------------------------ 每日挑战存档（R-101）
    // 与旧 key 完全隔离：只读写 ddx_daily；损坏/不可用静默降级为默认空数据（不崩溃、只是不记忆）。

    function dailyDefaults() {
      return { v: 1, lastDone: null, streak: 0, history: {} };
    }

    const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

    /** 读取每日打卡数据；任何异常/非法结构都回落默认值（静默降级）。 */
    function loadDaily() {
      const out = dailyDefaults();
      try {
        const raw = impl.getItem(KEY_DAILY);
        if (!raw) return out;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return out;
        if (typeof parsed.lastDone === 'string' && DATE_KEY_RE.test(parsed.lastDone)) {
          out.lastDone = parsed.lastDone;
        }
        const s = Math.floor(Number(parsed.streak));
        if (Number.isFinite(s) && s > 0) out.streak = s;
        if (parsed.history && typeof parsed.history === 'object') {
          for (const k in parsed.history) {
            if (!DATE_KEY_RE.test(k)) continue;
            const h = parsed.history[k];
            if (!h || typeof h !== 'object') continue;
            const stars = Math.floor(Number(h.stars));
            const timeMs = Number(h.timeMs);
            out.history[k] = {
              stars: Number.isFinite(stars) ? Math.max(0, Math.min(3, stars)) : 0,
              timeMs: Number.isFinite(timeMs) && timeMs >= 0 ? Math.round(timeMs) : 0,
            };
          }
        }
      } catch (e) {
        return dailyDefaults();
      }
      return out;
    }

    /** 写入每日打卡数据（失败静默）。数据合法性由 daily.js updateDaily 保证。 */
    function saveDaily(data) {
      try {
        impl.setItem(KEY_DAILY, JSON.stringify(data));
      } catch (e) {}
    }

    // ------------------------------------------------------------ 减少动效开关（R-105，ued-spec §11.5/§12.4）
    // ddx_motion："1"（默认，完整动效=UI「减少动效」关）/ "0"（减少动效=UI 开）。
    // 只追加新 key，不迁移/不覆盖旧 key；读取失败/非法值一律回落默认 "1"（保持 v1 观感）。

    /** 读取动效开关："1"/"0"；缺失/损坏/不可用 → 默认 "1"（静默降级）。 */
    function loadMotion() {
      try {
        const raw = impl.getItem(KEY_MOTION);
        return raw === '0' ? '0' : '1';
      } catch (e) {
        return '1';
      }
    }

    /** 写入动效开关（失败静默降级为内存态）。 */
    function saveMotion(v) {
      try {
        impl.setItem(KEY_MOTION, v === '0' ? '0' : '1');
      } catch (e) {}
    }

    return {
      KEY_PROGRESS,
      KEY_STARS,
      KEY_SOUND,
      KEY_DAILY,
      KEY_MOTION,
      MAX_LEVEL,
      defaults,
      load,
      recordWin,
      setMuted,
      loadDaily,
      saveDaily,
      loadMotion,
      saveMotion,
    };
  }

  function clampInt(v, lo, hi, dflt) {
    const n = Math.floor(Number(v));
    if (!Number.isFinite(n)) return dflt;
    return Math.max(lo, Math.min(hi, n));
  }

  return { createStorage, defaults, MAX_LEVEL, KEY_PROGRESS, KEY_STARS, KEY_SOUND, KEY_DAILY, KEY_MOTION };
});