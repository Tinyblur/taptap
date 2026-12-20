/**
 * items.js — 道具规则纯逻辑（GDD 3.4）
 *
 * - 撤销：将最近一次移入卡槽的牌放回原位；若该步触发了消除则本步不可撤销。
 * - 洗牌：牌堆剩余牌的类型随机重排（各类型总数不变）。
 * - 提示：高亮一张当前可点、且其类型在「可点牌 + 卡槽」中数量 ≥2 的牌；
 *         若无此类牌则高亮任意可点牌。
 * - 移出：卡槽最前 3 张 → 临时区（容量 3）；临时区可点回卡槽；临时区 3 同消除。
 *
 * 具体状态变更由 game.js（引擎）执行，这里只提供可单测的判定/计算函数。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DDX = root.DDX || {};
    root.DDX.Items = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /**
   * 撤销是否可用：存在历史记录，且最近一步未触发消除。
   * @param {Array} history 每项形如 { tileId, eliminated: [...] }
   */
  function canUndo(history) {
    if (!history || history.length === 0) return false;
    const last = history[history.length - 1];
    return !last.eliminated || last.eliminated.length === 0;
  }

  /**
   * 计算提示目标牌。
   * @param {Array} clickableTiles 当前可点的牌堆牌
   * @param {Array} slotTiles 卡槽中的牌
   * @returns {object|null} 选中的牌（无可点牌时返回 null）
   */
  function computeHint(clickableTiles, slotTiles) {
    if (!clickableTiles || clickableTiles.length === 0) return null;
    const slotCount = Object.create(null);
    for (const t of slotTiles || []) slotCount[t.type] = (slotCount[t.type] || 0) + 1;
    const clickCount = Object.create(null);
    for (const t of clickableTiles) clickCount[t.type] = (clickCount[t.type] || 0) + 1;

    let best = null;
    let bestScore = -1;
    for (const t of clickableTiles) {
      // 该类型在「可点牌 + 卡槽」中的总数（含自身）
      const total = (clickCount[t.type] || 0) + (slotCount[t.type] || 0);
      // 评分：卡槽中已有 2 张（点了就成 triple）> 总数 ≥2 > 其他
      let score = total;
      if ((slotCount[t.type] || 0) >= 2) score += 100;
      else if (total >= 2) score += 10;
      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    }
    // best 为 null 仅当 clickableTiles 为空；否则即使全部 total<2 也会选中
    // 「可点牌中同类型最多」的一张，符合「高亮任意可点牌」的兜底。
    return best;
  }

  /**
   * 洗牌：将 pileTiles 的类型原地随机重排（各类型总数不变）。
   * @param {Array} pileTiles 牌堆中剩余的牌（会被原地修改 type）
   * @param {object} rng DDX.Rng 实例
   */
  function shuffleTypes(pileTiles, rng) {
    const types = pileTiles.map((t) => t.type);
    rng.shuffle(types);
    for (let i = 0; i < pileTiles.length; i++) pileTiles[i].type = types[i];
    return pileTiles;
  }

  /** 「移出」是否可用：有剩余次数、临时区未满、卡槽非空 */
  function canUseOut(itemCount, slotLen, tempLen, capacity) {
    return itemCount > 0 && tempLen < (capacity || 3) && slotLen > 0;
  }

  /** 「移出」本次可移出的张数：min(3, 卡槽数, 临时区空位) */
  function outMoveCount(slotLen, tempLen, capacity) {
    return Math.min(3, slotLen, (capacity || 3) - tempLen);
  }

  return { canUndo, computeHint, shuffleTypes, canUseOut, outMoveCount };
});