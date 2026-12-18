/**
 * stars.js — 星级结算（GDD 3.3）
 * 3 星：未用任何道具；2 星：用了 1 次道具；1 星：用了 ≥2 次。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DDX = root.DDX || {};
    root.DDX.Stars = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** @param {number} itemUses 本局道具使用次数 @returns {1|2|3} */
  function fromItemUses(itemUses) {
    if (itemUses <= 0) return 3;
    if (itemUses === 1) return 2;
    return 1;
  }

  return { fromItemUses };
});