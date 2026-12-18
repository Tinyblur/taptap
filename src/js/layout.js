/**
 * layout.js — 逻辑分辨率与区域布局（ued-spec §2/§3.2）。
 *
 * 逻辑分辨率 750×1334 基准：
 * - 竖屏机（高宽比 ≥ 1.779）：scale = 屏幕宽/750，内容垂直方向自适应——
 *   顶栏贴合顶部安全区，槽位栏+道具区锚定底部安全区，牌堆区占用剩余空间；
 * - 其他比例（横屏/平板）：scale = min(宽/750, 高/1334)，整体居中 letterbox。
 * 安全区（css px）换算为逻辑像素（÷scale）。
 */
(function (root) {
  'use strict';
  const DDX = (root.DDX = root.DDX || {});

  const W = 750;
  const H = 1334;
  const BASE_ASPECT = H / W; // 1.779

  // 资产原生尺寸（逻辑像素）
  const SLOT_BAR_W = 592;
  const SLOT_BAR_H = 120;
  const SLOT_CELL = 72; // 槽内牌 72×96（与卡牌同尺寸，1:1）
  const SLOT_CELL_H = 96;
  const SLOT_CELL_STEP = 82; // slot_bar.svg：格距 10 + 牌宽 72
  const SLOT_CELL_X0 = 14;
  const SLOT_CELL_Y0 = 12;
  const ITEM_BTN = 120; // 道具按钮（4 个：GDD 含提示；UED 原稿 3 个 128，此处 4×120 居中）
  const ITEM_GAP = 40;
  const TEMP_CELL = 80;
  const TEMP_CELL_H = 104;
  const TEMP_GAP = 12;

  /**
   * @param {number} cssW 画布 CSS 宽
   * @param {number} cssH 画布 CSS 高
   * @param {number} safeTop 顶部安全区（css px）
   * @param {number} safeBottom 底部安全区（css px）
   */
  function compute(cssW, cssH, safeTop, safeBottom) {
    const aspect = cssH / Math.max(1, cssW);
    let scale, offX, offY, logicalH;
    if (aspect >= BASE_ASPECT) {
      // 竖屏自适应：宽度铺满，高度富余给牌堆区
      scale = cssW / W;
      offX = 0;
      offY = 0;
      logicalH = cssH / scale;
    } else {
      scale = Math.min(cssW / W, cssH / H);
      offX = (cssW - W * scale) / 2;
      offY = (cssH - H * scale) / 2;
      logicalH = H;
    }
    const st = (safeTop || 0) / scale;
    const sb = (safeBottom || 0) / scale;

    // 顶栏
    const topBarY = st + 12;
    const topBar = {
      back: { x: 32, y: topBarY, w: 72, h: 72 },
      sound: { x: W - 32 - 72, y: topBarY, w: 72, h: 72 },
      pause: { x: W - 32 - 72 - 16 - 72, y: topBarY, w: 72, h: 72 },
    };

    // 底部锚定：道具区 → 槽位栏
    const bottomReserve = Math.max(56, sb + 20);
    const itemY = logicalH - bottomReserve - ITEM_BTN;
    const itemTotalW = 4 * ITEM_BTN + 3 * ITEM_GAP; // 600
    const itemX0 = (W - itemTotalW) / 2;
    const items = { x: itemX0, y: itemY, w: itemTotalW, h: ITEM_BTN };
    const slotY = itemY - 28 - SLOT_BAR_H;
    const slotBar = { x: (W - SLOT_BAR_W) / 2, y: slotY, w: SLOT_BAR_W, h: SLOT_BAR_H };

    // 牌堆区：顶栏之下、槽位栏之上
    const pile = {
      x: 20,
      y: topBarY + 72 + 20,
      w: W - 40,
      h: Math.max(200, slotY - 12 - (topBarY + 72 + 20)),
    };

    // 临时区（悬浮于牌堆区顶部）
    const tempW = 3 * TEMP_CELL + 2 * TEMP_GAP;
    const temp = { x: (W - tempW) / 2, y: pile.y + 14, w: tempW, h: TEMP_CELL_H };

    return {
      W,
      H,
      scale,
      offX,
      offY,
      logicalH,
      safeTopL: st,
      safeBottomL: sb,
      portrait: aspect >= BASE_ASPECT,
      topBar,
      slotBar,
      items,
      pile,
      temp,
      slotCell: (i) => ({
        x: slotBar.x + SLOT_CELL_X0 + i * SLOT_CELL_STEP,
        y: slotBar.y + SLOT_CELL_Y0,
        w: SLOT_CELL,
        h: SLOT_CELL_H,
      }),
      tempCell: (i) => ({
        x: temp.x + i * (TEMP_CELL + TEMP_GAP),
        y: temp.y + 4,
        w: TEMP_CELL,
        h: 96, // 格 80×104 内放 72×96 牌（水平居中，见 render.tempTileCell）
      }),
    };
  }

  /** 牌堆缩放与原点：包围盒（含抖动余量）适配牌堆区，不放大超过 1:1（ued-spec §3.2） */
  function pileTransform(layout, bounds) {
    const jitterPad = 8;
    const gw = bounds.Gw + jitterPad * 2;
    const gh = bounds.Gh + jitterPad * 2;
    const s = Math.min(layout.pile.w / gw, layout.pile.h / gh, 1);
    const ox = layout.pile.x + (layout.pile.w - bounds.Gw * s) / 2;
    const oy = layout.pile.y + (layout.pile.h - bounds.Gh * s) / 2;
    return { s, ox, oy };
  }

  DDX.Layout = { compute, pileTransform, W, H, SLOT_BAR_W, SLOT_BAR_H, ITEM_BTN };
})(typeof self !== 'undefined' ? self : this);