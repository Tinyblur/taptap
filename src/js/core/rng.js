/**
 * rng.js — 随机数工具（确定性种子 RNG，便于测试与可复现生成）
 * 浏览器：挂到 window.DDX.Rng；Node：module.exports。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DDX = root.DDX || {};
    root.DDX.Rng = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** mulberry32：小巧的快速 PRNG */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * 创建一个 RNG 对象。
   * @param {number|string} [seed] 缺省时用时间戳+随机数（不可复现）。
   */
  function makeRng(seed) {
    const s =
      seed === undefined || seed === null
        ? (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0
        : typeof seed === 'string'
          ? hashString(seed)
          : seed >>> 0;
    const next = mulberry32(s);
    return {
      seed: s,
      /** [0,1) */
      next,
      /** [0, n) 整数 */
      int(n) {
        return Math.floor(next() * n);
      },
      /** 从数组任取一个 */
      pick(arr) {
        return arr[Math.floor(next() * arr.length)];
      },
      /** 以 p 的概率返回 true */
      chance(p) {
        return next() < p;
      },
      /** Fisher–Yates 原地洗牌，返回同一数组 */
      shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          const t = arr[i];
          arr[i] = arr[j];
          arr[j] = t;
        }
        return arr;
      },
    };
  }

  function hashString(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  return { mulberry32, makeRng, hashString };
});