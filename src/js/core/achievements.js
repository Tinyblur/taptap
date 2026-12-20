/**
 * achievements.js — 成就墙纯函数模块（roadmap §三 R-102，v1.1）。
 *
 * 全部为可单测纯函数（浏览器挂 DDX.Achievements / Node module.exports）：
 *   DEFS                          7 项成就定义（顺序/ID/名称/条件文案固定，
 *                                 逐字对齐 ued-spec v1.4 §11.6 清单与 roadmap R-102 表）
 *   defById(id)                   按 ID 取定义（无则 null）
 *   allThreeStars(bestStars)      1–10 关最佳星级是否全部为 3
 *   evaluate(ctx, unlocked)       判定本次事件「新解锁」的成就 id 列表（DEFS 顺序）
 *
 * 规则（roadmap R-102 / test-plan §8.2）：
 * - 7 项成就全部本地判定、无实物/虚拟奖励；纯函数、不修改入参。
 * - ctx = { event:'win'|'daily'|'rescue'|'combo', level, stars, itemUses,
 *           rescued, maxCombo, streak, bestStars }（test-plan A-09 字段齐全）。
 * - 事件门控（A-09「对应事件仅触发对应成就，不误触其他项」）：
 *   - 'win'   普通关胜利结算 → a_first_win / a_level10 / a_pure3 / a_all_star，
 *             并按 ctx 判定 a_rescue（rescued：挽救后本局通关）与
 *             a_combo5（maxCombo ≥ 5）；
 *   - 'daily' 每日打卡（带最新 streak）→ 仅 a_daily3（streak ≥ 3）；
 *   - 'combo' 对局中连消（registerElimination 后，maxCombo ≥ 5）→ 仅 a_combo5；
 *   - 'rescue' 挽救执行时点 → 不解锁（a_rescue 条件为「挽救后本局通关」，
 *     挽救后再次失败不触发，A-05 负例；通关时由 'win' 事件携带 rescued 判定）。
 * - 重复达成不重复返回（unlocked 已含的 id 不再出现，A-08 幂等）；
 *   同一事件解锁多个时按 DEFS 顺序返回（Toast 队列按此排队，§11.6）。
 * - a_all_star 检查全部 10 关（bestStars 任一关刷新为 3 星后重新检查即解锁，A-04）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DDX = root.DDX || {};
    root.DDX.Achievements = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 7 项成就（roadmap R-102 表 / ued-spec v1.4 §11.6：顺序、ID、名称、条件文案固定，逐字对齐）。
  // 只读常量：UI 与单测不得改动（assets.js manifest 的 badge_* 键与此 id 列表一一对应）。
  const DEFS = [
    { id: 'a_first_win', name: '初次启程', cond: '任意关卡通关' },
    { id: 'a_level10', name: '星球通关者', cond: '通关第 10 关' },
    { id: 'a_pure3', name: '零道具三星', cond: '不使用道具通关任意关卡（3 星）' },
    { id: 'a_all_star', name: '全三星收藏家', cond: '1–10 关最佳星级全部为 3 星' },
    { id: 'a_rescue', name: '绝处逢生', cond: '使用挽救（移出或撤销）后本局通关' },
    { id: 'a_combo5', name: '五连消', cond: '单局内达成 5 连消（2 秒连消窗口内连续消除 5 次）' },
    { id: 'a_daily3', name: '打卡三天', cond: '每日挑战连续打卡达到 3 天' },
  ];
  const TOTAL = DEFS.length; // 7（胶囊计数分母）
  const ALL_STAR_LEVELS = 10; // a_all_star 检查 1–10 关（与关卡总数一致）
  const COMBO_TARGET = 5; // a_combo5：2 秒连消窗口内连续消除 5 次（ued-spec §5.4 既有窗口规则）
  const DAILY_STREAK_TARGET = 3; // a_daily3：连续打卡达到 3 天

  /** 按 ID 取成就定义；无则 null。 */
  function defById(id) {
    for (const d of DEFS) if (d.id === id) return d;
    return null;
  }

  function toInt(v) {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? n : 0;
  }

  /**
   * a_all_star 判定：1–10 关最佳星级全部为 3。
   * @param {object} bestStars 每关最佳星级 { 关卡: 星数 }（ddx_stars；键为字符串或数字均可）
   * 缺关、非 3 星、非对象均不满足。
   */
  function allThreeStars(bestStars) {
    if (!bestStars || typeof bestStars !== 'object') return false;
    for (let lv = 1; lv <= ALL_STAR_LEVELS; lv++) {
      if (toInt(bestStars[String(lv)]) !== 3) return false;
    }
    return true;
  }

  /**
   * 判定本次事件新解锁的成就（纯函数：不修改 ctx/unlocked，返回新数组）。
   * @param {object} ctx { event:'win'|'daily'|'rescue'|'combo', level, stars, itemUses,
   *                       rescued, maxCombo, streak, bestStars }
   * @param {object} [unlocked] 已解锁表 { id: ISO时间 }（缺省视为空；已解锁的不再返回，
   *                             首次解锁时间戳由存档层保留、不覆盖）
   * @returns {string[]} 新解锁 id 列表（按 DEFS 顺序；无新解锁为空数组）
   */
  function evaluate(ctx, unlocked) {
    const c = ctx || {};
    const have = unlocked && typeof unlocked === 'object' ? unlocked : {};
    const hit = []; // 本次命中的新成就（未排序，最后按 DEFS 顺序输出）
    const push = (id) => {
      if (!have[id] && hit.indexOf(id) < 0) hit.push(id);
    };

    if (c.event === 'win') {
      // 普通关胜利结算（checkEnd 'won'，每日挑战不走此分支——每日仅 'daily' 事件）
      push('a_first_win'); // 任意关卡通关（首次胜利结算）
      if (toInt(c.level) === 10) push('a_level10');
      // 零道具 3 星：stars 与 itemUses 双重校验（stars 由 itemUses 导出，防口径漂移）
      if (toInt(c.stars) === 3 && toInt(c.itemUses) === 0) push('a_pure3');
      if (allThreeStars(c.bestStars)) push('a_all_star');
      if (c.rescued) push('a_rescue'); // 使用挽救（移出或撤销）后本局通关
      if (toInt(c.maxCombo) >= COMBO_TARGET) push('a_combo5');
    } else if (c.event === 'daily') {
      // 每日打卡（updateDaily 后带最新 streak）：恰在 streak 达 3 时触发（A-07）
      if (toInt(c.streak) >= DAILY_STREAK_TARGET) push('a_daily3');
    } else if (c.event === 'combo') {
      // 对局中连消（registerElimination 后）：单局 maxCombo 达 5 即触发（条件文案不要求通关）
      if (toInt(c.maxCombo) >= COMBO_TARGET) push('a_combo5');
    }
    // event === 'rescue'：挽救执行时点不解锁（见文件头说明；通关时由 'win' 事件判定）。

    return DEFS.filter((d) => hit.indexOf(d.id) >= 0).map((d) => d.id);
  }

  return {
    DEFS,
    TOTAL,
    ALL_STAR_LEVELS,
    COMBO_TARGET,
    DAILY_STREAK_TARGET,
    defById,
    allThreeStars,
    evaluate,
  };
});