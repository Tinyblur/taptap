/**
 * occlusion.js — 堆叠遮挡判定（GDD 3.1）
 *
 * 牌用轴对齐矩形表示（单位坐标系，牌宽 2、牌高 2 单位）：
 *   rect = { x, y, w, h }，x/y 为左上角。
 *
 * 规则（GDD 3.1 / 8.3）：
 *   一张牌只要被【任意上层牌】以【任意面积】压住（矩形相交面积 > 0），即不可点击；
 *   完全露出（与所有上层牌均不相交）才可点击。不做像素级容差。
 *   同层牌按生成约束互不重叠；遮挡判定只看 layer 更大的牌。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DDX = root.DDX || {};
    root.DDX.Occlusion = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** 矩形相交面积 > 0 即为相交（边界相贴不算） */
  function rectsIntersect(a, b) {
    return (
      a.x < b.x + b.w &&
      b.x < a.x + a.w &&
      a.y < b.y + b.h &&
      b.y < a.y + a.h
    );
  }

  /** tile 的矩形（牌默认 2×2 单位） */
  function tileRect(tile) {
    return { x: tile.x, y: tile.y, w: tile.w || 2, h: tile.h || 2 };
  }

  /**
   * 判断一张牌是否被任一上层牌压住。
   * @param {object} tile 目标牌 {x,y,w,h,layer}
   * @param {Array} others 同堆其他牌
   */
  function isCovered(tile, others) {
    const r = tileRect(tile);
    for (let i = 0; i < others.length; i++) {
      const o = others[i];
      if (o === tile) continue;
      if (o.layer <= tile.layer) continue; // 只看上层
      if (o.state && o.state !== 'pile') continue; // 只考虑仍在牌堆中的牌
      if (rectsIntersect(r, tileRect(o))) return true;
    }
    return false;
  }

  /**
   * 批量计算：返回被压住的牌 id 集合（Set<number>）。
   * 只统计 state === 'pile'（或无 state 字段）的牌。
   * @param {Array} tiles 全部牌
   * @returns {Set} covered ids
   */
  function computeCovered(tiles) {
    const covered = new Set();
    const pile = tiles.filter((t) => !t.state || t.state === 'pile');
    for (let i = 0; i < pile.length; i++) {
      if (isCovered(pile[i], pile)) covered.add(pile[i].id);
    }
    return covered;
  }

  /** 单张牌是否可点击（未被压住） */
  function isClickable(tile, coveredSet) {
    return !coveredSet.has(tile.id);
  }

  return { rectsIntersect, tileRect, isCovered, computeCovered, isClickable };
});