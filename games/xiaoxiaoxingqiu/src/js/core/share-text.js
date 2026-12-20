/**
 * share-text.js — 成绩分享文案纯函数模块（roadmap §三 R-104，v1.1；ued-spec v1.4 §11.4）。
 *
 * 四模板逐字取自 roadmap R-104.4（commit 50e3aaa 定稿）：空格、标点与日期补零照录。
 * 全部为可单测纯函数（浏览器挂 DDX.ShareText / Node module.exports）：
 *   formatDuration(seconds)      用时文案：<60 秒「42 秒」；≥60 秒「1 分 42 秒」（分/秒无前导零）
 *   formatDurationMs(ms)         毫秒 → 用时文案（四舍五入到秒后同上）
 *   monthDay(dateKey)            YYYY-MM-DD → 「MM月DD日」（两位补零，ued-spec v1.4 §11.4）
 *   mmss(ms)                     毫秒 → 「mm:ss」（分享图/结算数据行；分钟直接累计不进位转小时）
 *   winText(level, stars, timeMs)        胜利模板
 *   loseText(level, bestStars)           失败模板（无最佳记录省略「（最佳 X 星）」；不写用时）
 *   dailyWinText(dateKey, stars, streak) 每日胜利模板
 *   dailyLoseText(dateKey, bestStars)    每日失败模板（今日最佳 0 星省略括号；用词「没通关」不用「卡住了」）
 *
 * 红线（roadmap §十 / test-plan SH-09/G-04）：
 * - 模板不含第三方品牌名（「消消乐」「羊了个羊」等）、绝对化用语（最/第一/唯一/顶级/必得/100% 等）、
 *   虚构数据；「最佳」仅用于「本关最佳 / 今日最佳 / 最佳用时」的事实记录；
 * - 失败模板不写用时；每日失败用「没通关」；日期统一两位补零「MM月DD日」。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DDX = root.DDX || {};
    root.DDX.ShareText = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function toInt(v, dflt) {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? n : dflt;
  }

  /** 用时文案：seconds <60 → 「42 秒」；≥60 → 「1 分 42 秒」（分/秒均不带前导零；分钟直接累计）。 */
  function formatDuration(seconds) {
    const s = Math.max(0, toInt(seconds, 0));
    if (s < 60) return s + ' 秒';
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ' 分 ' + r + ' 秒';
  }

  /** 毫秒 → 用时文案（四舍五入到秒）。 */
  function formatDurationMs(ms) {
    const n = Number(ms);
    return formatDuration(Math.max(0, Math.round((Number.isFinite(n) ? n : 0) / 1000)));
  }

  /** dateKey（YYYY-MM-DD）→ 「MM月DD日」（两位补零）；非法输入返回空串。 */
  function monthDay(dateKey) {
    if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return '';
    return dateKey.slice(5, 7) + '月' + dateKey.slice(8, 10) + '日';
  }

  /** 毫秒 → 「mm:ss」（分享图/结算「用时 mm:ss」；分钟直接累计，不进位转小时，§11.3 通用）。 */
  function mmss(ms) {
    const total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return (m < 10 ? '0' + m : String(m)) + ':' + (s < 10 ? '0' + s : String(s));
  }

  /** 最佳星括号段：bestStars ≥1 才显示（无记录/0 星省略，roadmap R-104.4）。 */
  function bestSegment(bestStars) {
    const n = toInt(bestStars, 0);
    if (n < 1) return '';
    return '（最佳 ' + n + ' 星）';
  }

  /** 胜利：我在《消消星球》第 N 关拿到 X 星，用时 …。来试试你能拿几星？ */
  function winText(level, stars, timeMs) {
    return (
      '我在《消消星球》第 ' + toInt(level, 0) + ' 关拿到 ' + toInt(stars, 0) + ' 星，用时 ' +
      formatDurationMs(timeMs) + '。来试试你能拿几星？'
    );
  }

  /** 失败（不写用时）：我在《消消星球》第 N 关卡住了（最佳 X 星）。你能过吗？ */
  function loseText(level, bestStars) {
    return (
      '我在《消消星球》第 ' + toInt(level, 0) + ' 关卡住了' +
      bestSegment(bestStars) + '。你能过吗？'
    );
  }

  /** 每日胜利：我在《消消星球》每日挑战（MM月DD日）拿到 X 星，连续打卡 N 天。 */
  function dailyWinText(dateKey, stars, streak) {
    return (
      '我在《消消星球》每日挑战（' + monthDay(dateKey) + '）拿到 ' + toInt(stars, 0) +
      ' 星，连续打卡 ' + Math.max(1, toInt(streak, 1)) + ' 天。'
    );
  }

  /** 每日失败（用词「没通关」，不写用时）：…（MM月DD日）没通关（最佳 X 星）。你能过吗？ */
  function dailyLoseText(dateKey, bestStars) {
    return (
      '我在《消消星球》每日挑战（' + monthDay(dateKey) + '）没通关' +
      bestSegment(bestStars) + '。你能过吗？'
    );
  }

  return {
    formatDuration,
    formatDurationMs,
    monthDay,
    mmss,
    winText,
    loseText,
    dailyWinText,
    dailyLoseText,
  };
});
