/**
 * render.js — 对局画面渲染（牌堆/临时区/卡槽栏），使用美术资产 PNG。
 *
 * 要点（ued-spec §3.2 + assets/spec/colors.md）：
 * - 牌面 = assets/pieces/tile_<图案>.png（@2x 缩到 72×96 逻辑尺寸）；
 *   暗牌用同名 _dark.png（35% 蒙层已内置，不再叠加变暗）。
 * - 同层视觉抖动 ±4（tile.jx/jy，生成器确定性给出）只影响绘制与命中，不影响覆盖判定。
 * - 层间偏移 +8/−8 已烘焙进生成坐标，逻辑/渲染/命中一致。
 * - 卡槽栏 = assets/ui/slot_bar*.png；告急（剩 1 格）红色呼吸；失败灰化。
 */
(function (root) {
  'use strict';
  const DDX = (root.DDX = root.DDX || {});
  const { Layout, Assets } = DDX;

  const SHAKE_MS = 240; // §5.3：±8px、3 周期、240ms

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  /** 牌堆区背景板（board_bg.png 710×880，fit contain 居中） */
  function drawBoardBg(ctx, layout, assets) {
    const img = assets.board_bg;
    if (!img) return;
    const z = layout.pile;
    const s = Math.min(z.w / 710, z.h / 880);
    const w = 710 * s;
    const h = 880 * s;
    ctx.drawImage(img, z.x + (z.w - w) / 2, z.y + (z.h - h) / 2, w, h);
  }

  /** 牌堆中一张牌的绘制矩形（含视觉抖动；tf = Layout.pileTransform） */
  function pileTileRect(tile, tf) {
    return {
      x: tf.ox + (tile.x + (tile.jx || 0)) * tf.s,
      y: tf.oy + (tile.y + (tile.jy || 0)) * tf.s,
      w: tile.w * tf.s,
      h: tile.h * tf.s,
    };
  }

  /** 绘制一张牌（应用 fx 覆盖/按压/抖动/提示高亮） */
  function drawTile(ctx, assets, type, rect, opts) {
    // opts: { dark, override, pressScale, shakeOff, flashAlpha, hintGlow, now }
    const o = opts.override;
    let r = rect;
    let scaleX = 1;
    let alpha = 1;
    let drawType = type;
    if (o) {
      if (o.w != null) r = { x: o.x, y: o.y, w: o.w, h: o.h };
      if (o.scaleX != null) scaleX = o.scaleX;
      if (o.alpha != null) alpha = o.alpha;
      if (o.typeOverride != null) drawType = o.typeOverride;
    }
    if (opts.pressScale) {
      const s = opts.pressScale;
      const w = r.w * s;
      const h = r.h * s;
      r = { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
    }
    const img = assets['tile_' + Assets.PATTERNS[drawType % 8] + (opts.dark ? '_dark' : '')];
    if (!img) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (opts.shakeOff) {
      ctx.translate(opts.shakeOff, 0);
    }
    if (scaleX !== 1) {
      const cx = r.x + r.w / 2;
      ctx.translate(cx, 0);
      ctx.scale(scaleX, 1);
      ctx.translate(-cx, 0);
    }
    ctx.drawImage(img, r.x, r.y, r.w, r.h);
    if (opts.flashAlpha > 0) {
      // §5.3 点暗牌闪白 120ms
      roundRectPath(ctx, r.x, r.y, r.w, r.h, r.w * 0.14);
      ctx.fillStyle = 'rgba(255,255,255,' + opts.flashAlpha.toFixed(3) + ')';
      ctx.fill();
    }
    ctx.restore();
    if (opts.redStroke) {
      // R-105 减少动效（§11.7）：暗牌无效反馈改 3px #FF6B6B 描边 120ms（不位移、不闪白）
      ctx.save();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#FF6B6B';
      roundRectPath(ctx, rect.x - 1.5, rect.y - 1.5, rect.w + 3, rect.h + 3, rect.w * 0.14);
      ctx.stroke();
      ctx.restore();
    }
    if (opts.hintGlow) {
      const pulse = 0.55 + 0.45 * Math.sin(opts.now / 140);
      ctx.save();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,196,0,' + pulse.toFixed(2) + ')';
      ctx.shadowColor = 'rgba(255,196,0,0.9)';
      ctx.shadowBlur = 10;
      roundRectPath(ctx, rect.x - 2, rect.y - 2, rect.w + 4, rect.h + 4, rect.w * 0.16);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** 抖动偏移与闪白（§5.3）：tile.shakeUntil 由引擎设置 */
  function shakeState(tile, now) {
    if (!tile.shakeUntil || now >= tile.shakeUntil) return { off: 0, flash: 0 };
    const rem = tile.shakeUntil - now; // 剩余 ms（≤240）
    const p = 1 - rem / SHAKE_MS; // 进度 0→1
    const off = Math.sin(p * 3 * Math.PI * 2) * 8 * (1 - p);
    const flash = rem > 120 ? 0.6 * ((rem - 120) / 120) : 0;
    return { off, flash };
  }

  /**
   * R-105 减少动效（§11.7）：暗牌无效反馈改 3px #FF6B6B 描边 120ms（不位移、不闪白）。
   * 引擎 shakeUntil=点击+240ms；描边仅显示在前 120ms（剩余 >120ms 段）。
   */
  function reducedShakeState(tile, now) {
    if (!tile.shakeUntil || now >= tile.shakeUntil) return { off: 0, flash: 0, red: false };
    return { off: 0, flash: 0, red: tile.shakeUntil - now > SHAKE_MS - 120 };
  }

  /**
   * 牌堆绘制。
   * @param {object} g 引擎
   * @param {object} view { tf, pressedId, pressT0, now, reduced }
   */
  function drawPile(ctx, g, layout, assets, fx, view) {
    drawBoardBg(ctx, layout, assets);
    const ordered = g
      .pileTiles()
      .sort((a, b) => a.layer - b.layer || a.y - b.y || a.x - b.x);
    for (const t of ordered) {
      const rect = pileTileRect(t, view.tf);
      const override = fx.tileOverride(t.id, view.now);
      // 飞行中的牌由覆盖矩形接管（撤回飞回等）；纯 scaleX/换图类仍用原矩形
      const covered = g.covered.has(t.id);
      const sh = view.reduced ? reducedShakeState(t, view.now) : shakeState(t, view.now);
      let pressScale = 0;
      // §11.7 减少动效：取消按下缩放（保留按下态的其余表现）
      if (view.pressedId === t.id && !covered && !view.reduced) {
        const p = Math.min(1, (view.now - view.pressT0) / 80);
        pressScale = 1 - 0.08 * p; // §5.2 按下缩放 1→0.92
      }
      drawTile(ctx, assets, t.type, rect, {
        dark: covered,
        override,
        pressScale: pressScale || null,
        shakeOff: sh.off || null,
        flashAlpha: sh.flash,
        redStroke: !!sh.red,
        hintGlow: !!(g.hint && g.hint.tileId === t.id),
        now: view.now,
      });
    }
  }

  /** 已消除牌的收尾绘制（聚拢/淡出，由 fx 覆盖驱动；延迟期用引擎标记兜底画在原格） */
  function drawVanished(ctx, g, layout, assets, fx, now) {
    for (const t of g.tiles) {
      if (t.state !== 'gone') continue;
      const o = fx.tileOverride(t.id, now);
      if (o) {
        drawTile(ctx, assets, t.type, { x: 0, y: 0, w: 0, h: 0 }, {
          dark: false,
          override: o,
          // R-105 减少动效：消除高亮（白覆盖 alpha 0→0.5→0，≤120ms）
          flashAlpha: o.flash || 0,
          now,
        });
        continue;
      }
      // R-105 减少动效：消除高亮已结束（≤120ms）→ 直接消失，不再兜底绘制
      if (fx.vanishEnded && fx.vanishEnded(t.id, now)) continue;
      // fx 尚未开始（如等待入槽飞行的 160ms 延迟）：画在消除前所在格
      if (t.fx && t.fx.kind === 'vanish') {
        const rect =
          t.fx.where === 'temp'
            ? tempTileCell(layout, t.fx.at)
            : layout.slotCell(t.fx.at);
        drawTile(ctx, assets, t.type, rect, { dark: false, override: null, now });
      }
    }
  }

  /** 临时区格内牌的绘制矩形（80×104 格居中 72×96），与 scenes 保持一致 */
  function tempTileCell(layout, i) {
    const rect = layout.tempCell(i);
    return { x: rect.x + (rect.w - 72) / 2, y: rect.y + (rect.h - 96) / 2, w: 72, h: 96 };
  }

  /** 卡槽栏 + 槽内牌（告急呼吸 / 失败灰化 / 碎裂抖动由 scenes 传入 slotFx） */
  function drawSlotBar(ctx, g, layout, assets, fx, view) {
    const bar = layout.slotBar;
    const slotFx = view.slotFx || {};
    const reduced = !!view.reduced;
    const danger = g.slot.tiles.length === g.slot.capacity - 1 && g.status === 'playing';
    const gray = !!slotFx.gray;
    let ox = 0;
    if (slotFx.shakeAmp > 0) {
      ox = Math.sin((view.now / 1000) * Math.PI * 2 * 10) * slotFx.shakeAmp; // 4 周期/400ms = 10Hz
    }
    ctx.save();
    ctx.translate(ox, 0);
    const img = assets[gray ? 'slot_bar_gray' : 'slot_bar'];
    if (img) ctx.drawImage(img, bar.x, bar.y, bar.w, bar.h);
    if (danger && !reduced && assets.slot_bar_danger) {
      // §5.4：alpha 0.3→1→0.3，周期 1000ms，easeInOutSine
      const tri = 1 - Math.abs(2 * ((view.now % 1000) / 1000) - 1);
      const alpha = 0.3 + 0.7 * fx.easeInOutSine(tri);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(assets.slot_bar_danger, bar.x, bar.y, bar.w, bar.h);
      ctx.restore();
    }
    if (danger && reduced) {
      // R-105 减少动效（§11.7）：告急呼吸改静态红描边（槽位栏 2px #FF6B6B alpha 1，不呼吸）
      ctx.save();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#FF6B6B';
      roundRectPath(ctx, bar.x - 1, bar.y - 1, bar.w + 2, bar.h + 2, 20);
      ctx.stroke();
      ctx.restore();
    }
    if (slotFx.cracks > 0) {
      drawCracks(ctx, bar, slotFx.cracks);
    }
    // 槽内牌
    for (let i = 0; i < g.slot.tiles.length; i++) {
      const t = g.slot.tiles[i];
      const o = fx.tileOverride(t.id, view.now);
      const rect = layout.slotCell(i);
      drawTile(ctx, assets, t.type, rect, { dark: false, override: o, now: view.now });
    }
    ctx.restore();
  }

  /** 碎裂裂纹（程序绘制折线，§5.6） */
  function drawCracks(ctx, bar, alpha) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.strokeStyle = 'rgba(93,64,55,0.55)';
    ctx.lineWidth = 2;
    const lines = [
      [0.2, 0.1, 0.3, 0.5, 0.22, 0.9],
      [0.5, 0.05, 0.46, 0.45, 0.58, 0.95],
      [0.78, 0.12, 0.7, 0.55, 0.82, 0.9],
      [0.35, 0.5, 0.62, 0.6],
    ];
    for (const l of lines) {
      ctx.beginPath();
      ctx.moveTo(bar.x + bar.w * l[0], bar.y + bar.h * l[1]);
      for (let i = 2; i < l.length; i += 2) {
        ctx.lineTo(bar.x + bar.w * l[i], bar.y + bar.h * l[i + 1]);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 临时区（移出道具）：半透明白底圆角面板 + 3 格 + 「点击取回」小注 */
  function drawTempArea(ctx, g, layout, assets, fx, view) {
    if (g.temp.length === 0) return;
    const temp = layout.temp;
    const pad = 12;
    const px = temp.x - pad;
    const py = temp.y - pad;
    const pw = temp.w + pad * 2;
    const ph = temp.h + pad * 2 + 34;
    ctx.save();
    roundRectPath(ctx, px, py, pw, ph, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(234,223,207,0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let i = 0; i < g.temp.length; i++) {
      const t = g.temp[i];
      const o = fx.tileOverride(t.id, view.now);
      const cell = tempTileCell(layout, i);
      drawTile(ctx, assets, t.type, cell, { dark: false, override: o, now: view.now });
    }
    ctx.font = '26px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8D6E63';
    ctx.fillText('点击取回', temp.x + temp.w / 2, py + ph - 20);
    ctx.restore();
  }

  // ------------------------------------------------------------ 命中测试

  /**
   * 牌命中容差（逻辑像素，750×1334 基准）：明牌向外扩 6px（ued-spec v1.4 §11.8，
   * 取代 §7 旧 8px）；暗牌扩展区不生效（tol=0，仅牌本体可命中并给无效反馈）。
   */
  const HIT_TOL_LIGHT = 6;

  /**
   * 牌堆命中（ued-spec v1.4 §11.8）：明牌命中矩形外扩 6px、暗牌不外扩；
   * 多候选按「层级高 → 距离牌中心近」优先；返回牌或 null。
   */
  function hitTestPile(g, tf, x, y) {
    let best = null;
    let bestLayer = -Infinity;
    let bestDist = Infinity;
    for (const t of g.pileTiles()) {
      const r = pileTileRect(t, tf);
      const tol = g.covered.has(t.id) ? 0 : HIT_TOL_LIGHT;
      if (x < r.x - tol || x > r.x + r.w + tol || y < r.y - tol || y > r.y + r.h + tol) continue;
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      const dist = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (t.layer > bestLayer || (t.layer === bestLayer && dist < bestDist)) {
        best = t;
        bestLayer = t.layer;
        bestDist = dist;
      }
    }
    return best;
  }

  /** 临时区命中 */
  function hitTestTemp(g, layout, x, y) {
    for (let i = g.temp.length - 1; i >= 0; i--) {
      const rect = layout.tempCell(i);
      const cell = { x: rect.x, y: rect.y - 12, w: rect.w, h: rect.h + 24 };
      if (x >= cell.x && x <= cell.x + cell.w && y >= cell.y && y <= cell.y + cell.h) {
        return g.temp[i];
      }
    }
    return null;
  }

  DDX.Render = {
    drawPile,
    drawVanished,
    drawSlotBar,
    drawTempArea,
    drawBoardBg,
    pileTileRect,
    tempTileCell,
    hitTestPile,
    hitTestTemp,
    roundRectPath,
    shakeState,
    reducedShakeState,
    HIT_TOL_LIGHT,
    SHAKE_MS,
  };
})(typeof self !== 'undefined' ? self : this);