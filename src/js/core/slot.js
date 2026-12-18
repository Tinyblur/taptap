/**
 * slot.js — 卡槽与临时区逻辑（GDD 3.2 / 3.4）
 *
 * 卡槽：固定 7 格。新入槽的牌与槽内同类型牌相邻插入（归组摆放），其余顺序不变。
 * 任意 3 张同类型 → 立即消除；【先结算消除，再判定失败】：
 *   失败 = 卡槽满 7 格 且 没有任何类型凑满 3 张。
 *
 * 本模块为纯逻辑：tile 只需带有 id 与 type 字段。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DDX = root.DDX || {};
    root.DDX.Slot = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CAPACITY = 7;

  /** 创建卡槽状态 */
  function create(capacity) {
    return { capacity: capacity || CAPACITY, tiles: [] };
  }

  /** 统计各类型数量：{ type -> count } */
  function counts(tiles) {
    const m = Object.create(null);
    for (const t of tiles) m[t.type] = (m[t.type] || 0) + 1;
    return m;
  }

  /** 是否存在某类型 ≥3 张 */
  function hasTriple(tiles) {
    const m = counts(tiles);
    for (const k in m) if (m[k] >= 3) return true;
    return false;
  }

  /**
   * 将 tile 插入卡槽（归组：插到最后一个同类型牌之后；无同类型则放到末尾）。
   * 插入后立即结算消除（3 张同类型），返回本次事件。
   * eliminatedAt 为被消牌在移除前所在下标（渲染动画用）。
   * @returns {{index:number, eliminated:Array, eliminatedAt:number[], eliminatedType:*|null}}
   */
  function insert(slot, tile) {
    // 归组插入位置
    let idx = -1;
    for (let i = slot.tiles.length - 1; i >= 0; i--) {
      if (slot.tiles[i].type === tile.type) {
        idx = i;
        break;
      }
    }
    const at = idx >= 0 ? idx + 1 : slot.tiles.length;
    slot.tiles.splice(at, 0, tile);

    // 消除结算：找到第一个凑满 3 张的类型，移除其 3 张
    // 注意：用牌上原始的 type 值比较（勿用 for..in 的字符串键，类型可能是数字）
    const m = counts(slot.tiles);
    let elimType = null;
    for (const t of slot.tiles) {
      if (m[t.type] >= 3) {
        elimType = t.type;
        break;
      }
    }
    let eliminated = [];
    let eliminatedAt = [];
    if (elimType !== null) {
      const keep = [];
      let removedOfType = 0;
      slot.tiles.forEach((t, i) => {
        if (t.type === elimType && removedOfType < 3) {
          removedOfType++;
          eliminated.push(t);
          eliminatedAt.push(i);
        } else {
          keep.push(t);
        }
      });
      slot.tiles = keep;
    }
    return { index: at, eliminated, eliminatedAt, eliminatedType: elimType };
  }

  /** 卡槽是否已满 */
  function isFull(slot) {
    return slot.tiles.length >= slot.capacity;
  }

  /** 失败判定：满槽且无任何类型可凑成 3 张（调用前应先完成消除结算） */
  function isLose(slot) {
    return isFull(slot) && !hasTriple(slot.tiles);
  }

  /** 从卡槽最前面（左侧）移出 n 张，返回被移出的牌（用于道具「移出」） */
  function removeFront(slot, n) {
    const removed = slot.tiles.splice(0, Math.min(n, slot.tiles.length));
    return removed;
  }

  /**
   * 临时区（道具「移出」的容量 3 区域）：集齐 3 张相同同样消除。
   * @returns {Array<{tile:object, index:number}>} 被消除的牌及其原下标
   */
  function settleTemp(tempTiles) {
    const m = counts(tempTiles);
    let elimType = null;
    for (const t of tempTiles) {
      if (m[t.type] >= 3) {
        elimType = t.type;
        break;
      }
    }
    if (elimType === null) return [];
    const keep = [];
    const eliminated = [];
    let removedOfType = 0;
    tempTiles.forEach((t, i) => {
      if (t.type === elimType && removedOfType < 3) {
        removedOfType++;
        eliminated.push({ tile: t, index: i });
      } else {
        keep.push(t);
      }
    });
    tempTiles.length = 0;
    tempTiles.push(...keep);
    return eliminated;
  }

  return {
    CAPACITY,
    create,
    counts,
    hasTriple,
    insert,
    isFull,
    isLose,
    removeFront,
    settleTemp,
  };
});