/**
 * daily.js — 每日挑战纯函数模块（roadmap §三 R-101，v1.1）。
 *
 * 全部为可单测纯函数（浏览器挂 DDX.Daily / Node module.exports）：
 *   dateKey(now)                       北京时间（UTC+8）自然日 YYYY-MM-DD
 *   seedFor(dateKey)                   每日种子 'daily-' + dateKey
 *   getConfig()                        每日配置（与 src/config/levels/daily.json 一致，作单测/E2E 兜底）
 *   updateDaily(prevData, key, win)    打卡状态机（连续/同日/断签/回拨 + 31 天裁剪），返回新对象不改输入
 *   isTodayDone(data, key)             当日是否已通关（history 有记录即已打卡）
 *   addDays(key, n)                    YYYY-MM-DD 加减天数（UTC 解析，供跨日判断）
 *
 * 规则（roadmap R-101）：
 * - 日期以北京时间自然日为准：new Date(Date.now() + 8h).toISOString().slice(0,10)，
 *   避免本地时区差异；UTC 零点不算跨日，北京零点才换日。
 * - 连续打卡：today == lastDone+1天 → streak+1；today == lastDone → 不变且取当日
 *   最高星/最佳用时；断签/首次 → streak=1（历史保留不删除）。
 * - 回拨系统时间（dateKey < lastDone）：不增加打卡、不覆盖 lastDone/streak、不写新历史。
 * - history 结构 {"YYYY-MM-DD":{"stars":3,"timeMs":87000}}，写入时裁剪为最近 31 天。
 * - 仅本地数据与展示：不发奖励、不做排行榜、不上传（为 v2.0 预留字段但不启用）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DDX = root.DDX || {};
    root.DDX.Daily = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const HISTORY_LIMIT = 31; // history 最多保留最近 31 天（写入时裁剪）
  const DAY_MS = 86400000;
  const BJ_OFFSET_MS = 8 * 3600 * 1000; // 北京时间 UTC+8

  // 每日配置：与 src/config/levels/daily.json 内容一致（单测断言两处同源）。
  // 浏览器端以 fetch 的 daily.json 为准，此处仅作 Node 单测与加载失败时的兜底。
  const CONFIG = {
    mode: 'daily',
    layers: 4,
    tileTypes: 8,
    tilesPerType: 12,
    occlusion: 'high',
    items: { undo: 1, shuffle: 1, hint: 2, out: 1 },
  };

  function isValidKey(k) {
    return typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
  }

  /** 北京时间自然日键。now 缺省取 Date.now()；恒按 UTC+8 计算，与运行环境本地时区无关。 */
  function dateKey(now) {
    let t = now === undefined || now === null ? Date.now() : Number(now);
    if (!Number.isFinite(t)) t = Date.now();
    return new Date(t + BJ_OFFSET_MS).toISOString().slice(0, 10);
  }

  /** 每日种子：同一 dateKey 全服一致（离线、零服务端）。 */
  function seedFor(key) {
    return 'daily-' + key;
  }

  /** 每日配置（深拷贝，防止调用方改动内部常量）。 */
  function getConfig() {
    return JSON.parse(JSON.stringify(CONFIG));
  }

  /** YYYY-MM-DD 加减 n 天（按 UTC 解析，避免夏令时/本地时区问题）。 */
  function addDays(key, n) {
    return new Date(Date.parse(key + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);
  }

  function emptyData() {
    return { v: 1, lastDone: null, streak: 0, history: {}, totalDone: 0, maxStreak: 0 };
  }

  /**
   * 宽容解析任意来源的打卡数据（localStorage 可能损坏），非法字段回落默认值。
   * v1.7 只追加字段 totalDone / maxStreak（深海主题「累计打卡 7 天」解锁用）：
   * - 旧档缺 totalDone 时保守回填 max(history 有效条目数, streak)（不虚增）；
   * - 旧档缺 maxStreak 时回填 streak（已有值取 max）；
   * - 已有合法 totalDone/maxStreak 不覆盖（只增不减）。
   */
  function normalize(data) {
    const out = emptyData();
    if (!data || typeof data !== 'object') return out;
    if (isValidKey(data.lastDone)) out.lastDone = data.lastDone;
    const s = Math.floor(Number(data.streak));
    out.streak = Number.isFinite(s) && s > 0 ? s : 0;
    if (data.history && typeof data.history === 'object') {
      for (const k in data.history) {
        if (!isValidKey(k)) continue;
        const h = data.history[k];
        if (!h || typeof h !== 'object') continue;
        const stars = Math.floor(Number(h.stars));
        const timeMs = Number(h.timeMs);
        out.history[k] = {
          stars: Number.isFinite(stars) ? Math.max(0, Math.min(3, stars)) : 0,
          timeMs: Number.isFinite(timeMs) && timeMs >= 0 ? Math.round(timeMs) : 0,
        };
      }
    }
    const histCount = Object.keys(out.history).length;
    const tdRaw = data.totalDone;
    const td = tdRaw === undefined || tdRaw === null || tdRaw === '' ? NaN : Math.floor(Number(tdRaw));
    out.totalDone = Number.isFinite(td) && td >= 0 ? Math.max(td, histCount) : Math.max(histCount, out.streak);
    const msRaw = data.maxStreak;
    const ms = msRaw === undefined || msRaw === null || msRaw === '' ? NaN : Math.floor(Number(msRaw));
    out.maxStreak = Number.isFinite(ms) && ms >= 0 ? Math.max(ms, out.streak) : out.streak;
    return out;
  }

  /** 只保留最近 HISTORY_LIMIT 天（按日期键排序取尾部；字典序即时间序）。 */
  function trimHistory(history) {
    const keys = Object.keys(history).sort();
    if (keys.length <= HISTORY_LIMIT) return history;
    const out = {};
    for (const k of keys.slice(keys.length - HISTORY_LIMIT)) out[k] = history[k];
    return out;
  }

  function clampStars(v) {
    const n = Math.floor(Number(v));
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(3, n));
  }

  function clampMs(v) {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.round(n);
  }

  /**
   * 打卡状态机（纯函数：不修改 prevData，返回新对象）。
   * @param {object} prevData 现有 ddx_daily 数据（可为 null/损坏）
   * @param {string} key      本局结算归属的 dateKey（每日对局按「开局日期」传入）
   * @param {object} win      { stars, timeMs } 本局成绩
   * @returns {object} 新打卡数据 {v:1,lastDone,streak,history,totalDone,maxStreak}
   *
   * 分支：
   * - key < lastDone（回拨时间）：不加天、不覆盖 lastDone/streak、不写新历史，原样返回；
   * - key == lastDone（同日重玩）：streak 不变，history 取当日最高星与最佳（最短）用时；
   * - key == lastDone+1天（连续次日）：streak+1；
   * - 其它（首次/断签）：streak=1，历史记录保留（断签只清零连续天数，不删除历史）。
   */
  function updateDaily(prevData, key, win) {
    const data = normalize(prevData);
    if (!isValidKey(key)) return data;
    const stars = clampStars(win && win.stars);
    const timeMs = clampMs(win && win.timeMs);

    if (data.lastDone && key < data.lastDone) {
      // 回拨系统时间：不更新打卡（streak/lastDone/totalDone/maxStreak 原样，历史也不新增）。
      return data;
    }

    const prev = data.history[key];
    data.history[key] = prev
      ? { stars: Math.max(prev.stars, stars), timeMs: Math.min(prev.timeMs, timeMs) }
      : { stars, timeMs };
    // 累计打卡天数：每个自然日只计 1 次（同日重玩/已有历史不增加）；断签不清零。
    if (!prev) data.totalDone = data.totalDone + 1;

    if (key !== data.lastDone) {
      if (!data.lastDone || key !== addDays(data.lastDone, 1)) data.streak = 1; // 首次/断签
      else data.streak = data.streak + 1; // 连续次日
    }
    // key === lastDone：同日重玩，streak 不变。
    if (data.streak > data.maxStreak) data.maxStreak = data.streak;
    data.lastDone = key;
    data.history = trimHistory(data.history);
    return data;
  }

  /** 当日是否已打卡（history 仅在通关时写入，有记录即当日已通关）。 */
  function isTodayDone(data, key) {
    return !!(data && data.history && isValidKey(key) && data.history[key]);
  }

  return {
    HISTORY_LIMIT,
    dateKey,
    seedFor,
    getConfig,
    addDays,
    updateDaily,
    isTodayDone,
  };
});