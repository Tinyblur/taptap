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
 *   ddx_achv     — 成就墙（v1.1 R-102，只追加不迁移）：
 *                  {"v":1,"unlocked":{"a_first_win":"2026-12-21T12:00:00.000Z"}}
 *                  老存档（仅 ddx_progress/ddx_stars/ddx_sound/ddx_daily）首次读取自动补空对象；
 *                  首次解锁时间戳写入后不覆盖（幂等由调用方 achievements.js + 场景层保证）。
 *   ddx_motion   — 减少动效开关（v1.1 R-105）："1"（默认完整动效）/ "0"（减少动效）。
 *   ddx_ads      — 广告频控/计数（v1.2 R-405，只追加不迁移）：
 *                  {"v":1,"day":"YYYY-MM-DD","dayCount":0,"lastAt":0,"firstLaunchAt":0,"runCount":{"a":0,"b":0}}
 *                  仅计数/日期/时间戳，不存广告内容、不含个人信息、不上传；解析/容错由 core/ads.js 负责。
 *   ddx_privacy_consent — 隐私政策 v2 同意状态（v1.2 R-405 R2）："agreed"|"refused"|"withdrawn"；
 *                  缺失/非法=未决定；仅 "agreed" 才允许创建/请求/展示广告。
 * 读写失败静默降级为内存态（隐私模式等），不弹错；ddx_daily/ddx_achv/ddx_motion/ddx_ads/ddx_privacy_consent
 * 损坏/不可用同样静默降级。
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
  const KEY_ACHV = 'ddx_achv'; // v1.1 R-102 成就墙（只追加，不迁移/不覆盖旧 key）
  const KEY_MOTION = 'ddx_motion'; // v1.1 R-105 减少动效（"1" 默认完整动效 / "0" 减少动效）
  const KEY_ADS = 'ddx_ads'; // v1.2 R-405 广告频控/计数（仅计数/日期/时间戳）
  const KEY_CONSENT = 'ddx_privacy_consent'; // v1.2 R-405 R2 隐私同意（agreed/refused/withdrawn）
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

    // ------------------------------------------------------------ 成就墙存档（R-102）
    // 与旧 key 完全隔离：只读写 ddx_achv；损坏/不可用静默降级为默认空数据（不崩溃、只是不记忆）。
    // 结构 {"v":1,"unlocked":{id:ISO时间}}；老存档（无此 key）首次读取自动补空对象。

    function achvDefaults() {
      return { v: 1, unlocked: {} };
    }

    /** 读取成就数据；任何异常/非法结构都回落默认值（静默降级）。 */
    function loadAchv() {
      const out = achvDefaults();
      try {
        const raw = impl.getItem(KEY_ACHV);
        if (!raw) return out;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return out;
        if (parsed.unlocked && typeof parsed.unlocked === 'object') {
          for (const k in parsed.unlocked) {
            const t = parsed.unlocked[k];
            // 仅接受字符串时间戳（ISO）；非法值丢弃，保留合法的首次解锁时间。
            if (typeof t === 'string' && t) out.unlocked[k] = t;
          }
        }
      } catch (e) {
        return achvDefaults();
      }
      return out;
    }

    /** 写入成就数据（失败静默）。 */
    function saveAchv(data) {
      try {
        impl.setItem(KEY_ACHV, JSON.stringify(data));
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

    // ------------------------------------------------------------ 广告频控与隐私同意（R-405，只追加不迁移）
    // ddx_ads 的具体结构校验/默认值/频控在 core/ads.js；此处只做容错读写，不覆盖旧 key。

    /** 读取广告频控原始对象（JSON 解析失败/不可用/非对象 → null，由 core/ads.js 回落默认值）。 */
    function loadAdsRaw() {
      try {
        const raw = impl.getItem(KEY_ADS);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
      } catch (e) {
        return null;
      }
    }

    /** 写入广告频控数据（失败静默；内容合法性由 core/ads.js 保证）。 */
    function saveAdsRaw(data) {
      try {
        impl.setItem(KEY_ADS, JSON.stringify(data));
      } catch (e) {}
    }

    /**
     * 读取隐私同意原始记录（UED v1.5 / 隐私政策 v2.0：{version:'v2',choice:'agree'|'decline',at}；
     * 兼容旧值 'agreed'/'refused'/'withdrawn'）。缺失/损坏/不可用 → null（未决定）。
     */
    function loadPrivacyConsent() {
      try {
        const raw = impl.getItem(KEY_CONSENT);
        if (!raw) return null;
        if (raw === 'agreed') return { version: 'v2', choice: 'agree', at: 0 };
        if (raw === 'refused' || raw === 'withdrawn') return { version: 'v2', choice: 'decline', at: 0 };
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;
        if (parsed.choice !== 'agree' && parsed.choice !== 'decline') return null;
        return {
          version: typeof parsed.version === 'string' ? parsed.version : 'v2',
          choice: parsed.choice,
          at: Number.isFinite(Number(parsed.at)) ? Math.floor(Number(parsed.at)) : 0,
        };
      } catch (e) {
        return null;
      }
    }

    /** 写入隐私同意 JSON 记录（仅 v2 正本结构）；非法/未决定清除 key；返回写入记录或 null。 */
    function savePrivacyConsent(choice, at) {
      try {
        const c = choice === 'agree' || choice === 'agreed' ? 'agree' : choice === 'decline' || choice === 'refused' || choice === 'withdrawn' ? 'decline' : null;
        if (!c) {
          if (impl.removeItem) impl.removeItem(KEY_CONSENT);
          else impl.setItem(KEY_CONSENT, '');
          return null;
        }
        const t = Number.isFinite(Number(at)) ? Math.floor(Number(at)) : Date.now();
        const rec = { version: 'v2', choice: c, at: t };
        impl.setItem(KEY_CONSENT, JSON.stringify(rec));
        return rec;
      } catch (e) {
        return null;
      }
    }

    return {
      KEY_PROGRESS,
      KEY_STARS,
      KEY_SOUND,
      KEY_DAILY,
      KEY_ACHV,
      KEY_MOTION,
      KEY_ADS,
      KEY_CONSENT,
      MAX_LEVEL,
      defaults,
      load,
      recordWin,
      setMuted,
      loadDaily,
      saveDaily,
      loadAchv,
      saveAchv,
      loadMotion,
      saveMotion,
      loadAdsRaw,
      saveAdsRaw,
      loadPrivacyConsent,
      savePrivacyConsent,
    };
  }

  function clampInt(v, lo, hi, dflt) {
    const n = Math.floor(Number(v));
    if (!Number.isFinite(n)) return dflt;
    return Math.max(lo, Math.min(hi, n));
  }

  return {
    createStorage,
    defaults,
    MAX_LEVEL,
    KEY_PROGRESS,
    KEY_STARS,
    KEY_SOUND,
    KEY_DAILY,
    KEY_ACHV,
    KEY_MOTION,
    KEY_ADS,
    KEY_CONSENT,
  };
});