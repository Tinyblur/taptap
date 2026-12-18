/**
 * render.js — Canvas 渲染层（浏览器端）。
 *
 * 职责：牌堆/卡槽/临时区的绘制、精灵缓存（每种类型预渲染圆角卡片 + emoji，
 * 保证中端手机 ≥30fps）、命中测试、动画（入槽飞行 / 消除聚拢 / 提示脉冲 / 抖动）。
 * 所有动画均为表现层：逻辑状态在 game.js 中即时变更，动画不阻塞输入。
 */
(function (root) {
  'use strict';
  const DDX = (root.DDX = root.DDX || {});

  /** v1 牌库：8 种 emoji + 底色（配色对齐 assets/README.md 棋子色板） */
  const TYPE_EMOJI = ['🍎', '🍇', '🍋', '🥕', '🍩', '🧀', '🍄', '🌽'];
  const TYPE_COLORS = ['#FF6B6B', '#9B5DE5', '#FFD93D', '#FFA502', '#F15BB5', '#4D96FF', '#00BBF9', '#6BCB77'];

  const TILE_ASPECT = 1.16; // 牌高/牌宽
  const FLY_MS = 250; // 入槽飞行 ≤0.3s（GDD 4.2）
  const VANISH_MS = 380; // 消除聚拢 ≤0.4s

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mixWhite(hex, k) {
    const [r, g, b] = hexToRgb(hex);
    const m = (v) => Math.round(v + (255 - v) * k);
    return `rgb(${m(r)},${m(g)},${m(b)})`;
  }
  function easeOutQuad(p) {
    return 1 - (1 - p) * (1 - p);
  }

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

  class Renderer {
    /** @param {HTMLCanvasElement} canvas */
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.cssW = 0;
      this.cssH = 0;
      this.dpr = 1;
      this.bounds = { Gw: 10, Gh: 10 };
      this.L = null; // 布局缓存
      this.sprites = new Map();
    }

    setLevelBounds(bounds) {
      this.bounds = bounds;
      this.sprites.clear();
      this.L = null;
    }

    /** cssW/cssH 为 CSS 像素尺寸 */
    resize(cssW, cssH, dpr) {
      this.cssW = cssW;
      this.cssH = cssH;
      this.dpr = dpr || 1;
      this.canvas.width = Math.max(1, Math.round(cssW * this.dpr));
      this.canvas.height = Math.max(1, Math.round(cssH * this.dpr));
      this.L = null;
    }

    // ------------------------------------------------------------ 布局

    computeLayout() {
      if (this.L) return this.L;
      const W = this.cssW;
      const H = this.cssH;
      const pad = Math.max(8, W * 0.035);
      const gap = Math.max(3, W * 0.014);
      const slotTileW = (W - 2 * pad - 6 * gap) / 7;
      const tempH = slotTileW * TILE_ASPECT + pad;
      const slotH = slotTileW * TILE_ASPECT + pad;
      const pileAvailW = W - 2 * pad;
      const pileAvailH = Math.max(40, H - tempH - slotH - pad * 0.6);
      const Gw = this.bounds.Gw;
      const Gh = this.bounds.Gh;
      const tileW = Math.min(
        slotTileW,
        pileAvailW / (Gw / 2),
        pileAvailH / ((Gh / 2) * TILE_ASPECT)
      );
      const tileH = tileW * TILE_ASPECT;
      const pileW = (Gw / 2) * tileW;
      const pileH = (Gh / 2) * tileH;
      const slotW = 7 * tileW + 6 * gap;
      const L = {
        pad,
        gap,
        tileW,
        tileH,
        pileX: (W - pileW) / 2,
        pileY: tempH + (pileAvailH - pileH) / 2,
        slotX: (W - slotW) / 2,
        slotY: H - pad - tileH,
        tempX: (W - (3 * tileW + 2 * gap)) / 2,
        tempY: pad * 0.5,
        slotTileW,
      };
      this.L = L;
      return L;
    }

    pileRect(tile) {
      const L = this.computeLayout();
      return {
        x: L.pileX + (tile.x / 2) * L.tileW,
        y: L.pileY + (tile.y / 2) * L.tileH,
        w: L.tileW,
        h: L.tileH,
      };
    }

    slotCellRect(i) {
      const L = this.computeLayout();
      return { x: L.slotX + i * (L.tileW + L.gap), y: L.slotY, w: L.tileW, h: L.tileH };
    }

    tempCellRect(i) {
      const L = this.computeLayout();
      return { x: L.tempX + i * (L.tileW + L.gap), y: L.tempY, w: L.tileW, h: L.tileH };
    }

    /** 牌当前逻辑矩形（用于 E2E/调试） */
    tileRect(tile, game) {
      if (tile.state === 'pile') return this.pileRect(tile);
      if (tile.state === 'slot') {
        const i = game.slot.tiles.indexOf(tile);
        return this.slotCellRect(i < 0 ? 0 : i);
      }
      if (tile.state === 'temp') {
        const i = game.temp.indexOf(tile);
        return this.tempCellRect(i < 0 ? 0 : i);
      }
      return null;
    }

    // ------------------------------------------------------------ 命中测试

    /**
     * 画布坐标（CSS 像素）→ 可点击目标。临时区牌优先，其次牌堆最上层。
     * @returns {{kind:'temp'|'pile', tile:object}|null}
     */
    hitTest(px, py, game) {
      // 临时区（后放的牌在上）
      for (let i = game.temp.length - 1; i >= 0; i--) {
        const r = this.tempCellRect(i);
        if (contains(r, px, py)) return { kind: 'temp', tile: game.temp[i] };
      }
      // 牌堆：按绘制序反向（后绘制 = 更上层）
      const ordered = this.drawOrder(game);
      for (let i = ordered.length - 1; i >= 0; i--) {
        const t = ordered[i];
        if (contains(this.pileRect(t), px, py)) return { kind: 'pile', tile: t };
      }
      return null;
    }

    drawOrder(game) {
      return game.pileTiles().sort((a, b) => a.layer - b.layer || a.y - b.y || a.x - b.x);
    }

    // ------------------------------------------------------------ 精灵

    getSprite(type, dim) {
      const L = this.computeLayout();
      const w = Math.max(8, Math.round(L.tileW));
      const h = Math.max(8, Math.round(L.tileH));
      const key = type + '|' + w + 'x' + h + '|' + (dim ? 'd' : 'n') + '|' + this.dpr.toFixed(2);
      let s = this.sprites.get(key);
      if (s) return s;
      s = this.buildSprite(type, w, h, dim);
      this.sprites.set(key, s);
      return s;
    }

    buildSprite(type, w, h, dim) {
      const dpr = this.dpr;
      const c = document.createElement('canvas');
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      const ctx = c.getContext('2d');
      ctx.scale(dpr, dpr);
      const color = TYPE_COLORS[type % TYPE_COLORS.length];
      const r = w * 0.16;
      // 卡片底：轻微垂直渐变
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, mixWhite(color, 0.22));
      grad.addColorStop(1, color);
      roundRectPath(ctx, 0.75, 0.75, w - 1.5, h - 1.5, r);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(0,0,0,0.18)';
      ctx.stroke();
      // 顶部高光
      roundRectPath(ctx, w * 0.08, h * 0.05, w * 0.84, h * 0.18, r * 0.7);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fill();
      // emoji
      ctx.font = Math.round(w * 0.58) + 'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(TYPE_EMOJI[type % TYPE_EMOJI.length], w / 2, h / 2 + h * 0.03);
      if (dim) {
        roundRectPath(ctx, 0.75, 0.75, w - 1.5, h - 1.5, r);
        ctx.fillStyle = 'rgba(35,20,12,0.5)';
        ctx.fill();
      }
      return c;
    }

    // ------------------------------------------------------------ 绘制

    /**
     * @param {DDX.Game.GameEngine} game
     * @param {number} nowMs performance.now() 时间基
     */
    draw(game, nowMs) {
      const ctx = this.ctx;
      const L = this.computeLayout();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.cssW, this.cssH);
      if (game.status === 'idle' || !game.tiles.length) return;

      this.drawSlotContainer(ctx, game, L);
      this.drawTempContainer(ctx, game, L);

      // 牌堆（含阴影、压暗、抖动、提示高亮）
      const ordered = this.drawOrder(game);
      for (const t of ordered) {
        if (t.fx && t.fx.kind === 'fly' && t.fx.from === 'pile') continue; // 飞行中单独画
        let r = this.pileRect(t);
        let shakeOff = 0;
        if (t.shakeUntil && nowMs < t.shakeUntil) {
          const p = (t.shakeUntil - nowMs) / 280;
          shakeOff = Math.sin(nowMs / 22) * 3 * p;
        }
        // 阴影
        ctx.fillStyle = 'rgba(90,50,20,0.20)';
        roundRectPath(ctx, r.x + 1.5 + shakeOff, r.y + 2.5, r.w, r.h, r.w * 0.16);
        ctx.fill();
        const sprite = this.getSprite(t.type, game.covered.has(t.id));
        ctx.drawImage(sprite, r.x + shakeOff, r.y, r.w, r.h);
        // 提示高亮
        if (game.hint && game.hint.tileId === t.id) {
          const pulse = 0.55 + 0.45 * Math.sin(nowMs / 140);
          ctx.save();
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(255,196,0,' + pulse.toFixed(2) + ')';
          ctx.shadowColor = 'rgba(255,196,0,0.9)';
          ctx.shadowBlur = 10;
          roundRectPath(ctx, r.x - 2, r.y - 2, r.w + 4, r.h + 4, r.w * 0.18);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 卡槽中的牌
      for (let i = 0; i < game.slot.tiles.length; i++) {
        const t = game.slot.tiles[i];
        if (t.fx && t.fx.kind === 'fly') continue;
        const r = this.slotCellRect(i);
        ctx.drawImage(this.getSprite(t.type, false), r.x, r.y, r.w, r.h);
      }

      // 临时区的牌
      for (let i = 0; i < game.temp.length; i++) {
        const t = game.temp[i];
        if (t.fx && t.fx.kind === 'fly') continue;
        const r = this.tempCellRect(i);
        ctx.drawImage(this.getSprite(t.type, false), r.x, r.y, r.w, r.h);
      }

      // 动画中的牌（飞行/消失）最后画，置于最上层
      for (const t of game.tiles) {
        if (!t.fx) continue;
        if (t.fx.kind === 'fly') this.drawFly(ctx, game, t, nowMs);
        else if (t.fx.kind === 'vanish') this.drawVanish(ctx, game, t, nowMs);
      }
    }

    drawSlotContainer(ctx, game, L) {
      const w = 7 * L.tileW + 6 * L.gap;
      const x = L.slotX - L.pad * 0.5;
      const y = L.slotY - L.pad * 0.5;
      roundRectPath(ctx, x, y, w + L.pad, L.tileH + L.pad, L.pad * 0.8);
      ctx.fillStyle = 'rgba(45,28,18,0.55)';
      ctx.fill();
      // 格子底线框
      for (let i = 0; i < 7; i++) {
        const r = this.slotCellRect(i);
        roundRectPath(ctx, r.x, r.y, r.w, r.h, r.w * 0.16);
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    drawTempContainer(ctx, game, L) {
      for (let i = 0; i < 3; i++) {
        const r = this.tempCellRect(i);
        ctx.save();
        roundRectPath(ctx, r.x, r.y, r.w, r.h, r.w * 0.16);
        ctx.strokeStyle = 'rgba(93,64,55,0.35)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawFly(ctx, game, t, nowMs) {
      const fx = t.fx;
      const p = Math.min(1, (nowMs - fx.start) / FLY_MS);
      const e = easeOutQuad(p);
      let from;
      if (fx.from === 'pile') from = this.pileRect(t);
      else if (fx.from === 'slot') from = this.slotCellRect(fx.fromSlotIndex);
      else from = this.tempCellRect(fx.fromTempIndex);
      const to = this.tileRect(t, game) || from;
      const x = from.x + (to.x - from.x) * e;
      const y = from.y + (to.y - from.y) * e;
      const s = 1 + 0.06 * Math.sin(Math.PI * p);
      const w = to.w * s;
      const h = to.h * s;
      ctx.drawImage(this.getSprite(t.type, false), x + (to.w - w) / 2, y + (to.h - h) / 2, w, h);
    }

    drawVanish(ctx, game, t, nowMs) {
      const fx = t.fx;
      const p = Math.min(1, (nowMs - fx.start) / VANISH_MS);
      const from = fx.where === 'slot' ? this.slotCellRect(fx.at) : this.tempCellRect(fx.at);
      const anchor = fx.where === 'slot' ? this.slotCellRect(fx.anchor) : this.tempCellRect(fx.anchor);
      const e = easeOutQuad(p);
      const s = 1 - 0.85 * e;
      const cx = from.x + from.w / 2 + (anchor.x + anchor.w / 2 - (from.x + from.w / 2)) * e;
      const cy = from.y + from.h / 2 + (anchor.y + anchor.h / 2 - (from.y + from.h / 2)) * e;
      const w = from.w * s;
      const h = from.h * s;
      ctx.save();
      ctx.globalAlpha = 1 - p * p;
      ctx.drawImage(this.getSprite(t.type, false), cx - w / 2, cy - h / 2, w, h);
      ctx.restore();
    }
  }

  function contains(r, x, y) {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  DDX.Renderer = { Renderer, TYPE_EMOJI, TYPE_COLORS, TILE_ASPECT };
})(typeof self !== 'undefined' ? self : this);