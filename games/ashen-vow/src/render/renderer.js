/*
 * 渲染器：低分辨率像素场景（动态宽度约 420–640 × 270）→ 最近邻放大到全屏 Canvas。
 * 场景：标题画面 + 灰烬回廊 / 断誓长桥 / 王座前厅三段横版世界 + Boss 战。
 * HUD / 弹窗 / 广告覆盖层由 DOM 承担，Canvas 专注世界与像素特效。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};
  var TAU = Math.PI * 2;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function R(v) { return Math.round(v); }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  function rect(ctx, x, y, w, h, c, alpha) {
    if (w <= 0 || h <= 0) return;
    if (alpha !== undefined) { ctx.save(); ctx.globalAlpha *= alpha; }
    ctx.fillStyle = c;
    ctx.fillRect(R(x), R(y), Math.max(1, R(w)), Math.max(1, R(h)));
    if (alpha !== undefined) ctx.restore();
  }
  function poly(ctx, pts, c, alpha) {
    if (alpha !== undefined) { ctx.save(); ctx.globalAlpha *= alpha; }
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(R(pts[0][0]), R(pts[0][1]));
    for (var i = 1; i < pts.length; i++) ctx.lineTo(R(pts[i][0]), R(pts[i][1]));
    ctx.closePath();
    ctx.fill();
    if (alpha !== undefined) ctx.restore();
  }
  function ellipse(ctx, x, y, rx, ry, color, alpha) {
    if (rx <= 0 || ry <= 0) return;
    ctx.save();
    if (alpha !== undefined) ctx.globalAlpha *= alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    if (ctx.ellipse) ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    else { ctx.translate(x, y); ctx.scale(1, ry / rx); ctx.arc(0, 0, rx, 0, TAU); }
    ctx.fill();
    ctx.restore();
  }
  function ring(ctx, x, y, rx, ry, color, alpha, lineWidth) {
    if (rx <= 0 || ry <= 0) return;
    ctx.save();
    if (alpha !== undefined) ctx.globalAlpha *= alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth || 1;
    ctx.beginPath();
    if (ctx.ellipse) ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    else { ctx.translate(x, y); ctx.scale(1, ry / rx); ctx.arc(0, 0, rx, 0, TAU); }
    ctx.stroke();
    ctx.restore();
  }
  function line(ctx, x1, y1, x2, y2, color, width, alpha) {
    ctx.save();
    if (alpha !== undefined) ctx.globalAlpha *= alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width || 1;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  /* =====================================================================
   * 构造 / 尺寸
   * ===================================================================== */
  function Renderer(canvas, opts) {
    opts = opts || {};
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.low = document.createElement('canvas');
    this.lowCtx = this.low.getContext('2d');
    this.lowW = 584;
    this.lowH = 270;
    this.dpr = 1;
    this.cssW = 0;
    this.cssH = 0;
    this.ready = false;
    this.stars = [];
    var seed = 20260717;
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    for (var i = 0; i < 110; i++) {
      this.stars.push({ x: rnd(), y: rnd() * 0.62, s: rnd() < 0.22 ? 2 : 1, ph: rnd() * 6.28, sp: 0.5 + rnd() * 1.6 });
    }
    this.fogBands = [];
    for (var j = 0; j < 6; j++) this.fogBands.push({ ph: rnd() * 6.28, y: 0.55 + rnd() * 0.35, sp: 0.15 + rnd() * 0.25, w: 0.35 + rnd() * 0.4 });
    this.resize();
  }

  Renderer.prototype.resize = function () {
    var cssW = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 960;
    var cssH = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 540;
    var dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    this.cssW = cssW; this.cssH = cssH; this.dpr = dpr;
    this.canvas.width = Math.max(320, Math.round(cssW * dpr));
    this.canvas.height = Math.max(180, Math.round(cssH * dpr));
    var aspect = cssW / Math.max(1, cssH);
    this.lowW = clamp(Math.round(this.lowH * aspect), 420, 640);
    this.low.width = this.lowW;
    this.low.height = this.lowH;
    this.lowCtx.imageSmoothingEnabled = false;
    this.ctx.imageSmoothingEnabled = false;
    this.metrics = {
      cssW: cssW, cssH: cssH, dpr: dpr, lowW: this.lowW, lowH: this.lowH,
      backingW: this.canvas.width, backingH: this.canvas.height,
      pixelScale: this.canvas.width / this.lowW
    };
    return this.metrics;
  };

  /* =====================================================================
   * 通用小部件
   * ===================================================================== */
  Renderer.prototype.drawStars = function (ctx, t, W, density, bright) {
    var n = Math.floor(this.stars.length * (density === undefined ? 1 : density));
    for (var i = 0; i < n; i++) {
      var s = this.stars[i];
      var a = 0.25 + 0.55 * Math.abs(Math.sin(t * s.sp + s.ph));
      ctx.globalAlpha = a * (bright === undefined ? 1 : bright);
      ctx.fillStyle = s.s === 2 ? '#ffe9c4' : '#b9c2e8';
      ctx.fillRect(Math.floor(s.x * W), Math.floor(s.y * 170), s.s, s.s);
    }
    ctx.globalAlpha = 1;
  };

  Renderer.prototype.drawMoon = function (ctx, cx, cy, r, pal, t) {
    ctx.save();
    for (var i = 3; i >= 1; i--) ellipse(ctx, cx, cy, r + i * 7, r + i * 7, pal.glow, 0.055);
    ctx.fillStyle = pal.body;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.clip();
    ellipse(ctx, cx + r * 0.42, cy + r * 0.3, r * 1.02, r * 1.02, pal.shade, 0.55);
    ellipse(ctx, cx - r * 0.34, cy - r * 0.24, r * 0.22, r * 0.18, pal.shade, 0.42);
    ellipse(ctx, cx + r * 0.18, cy - r * 0.4, r * 0.15, r * 0.13, pal.shade, 0.36);
    ellipse(ctx, cx + r * 0.2, cy + r * 0.2, r * 0.3, r * 0.24, pal.shade, 0.3);
    ellipse(ctx, cx - r * 0.45, cy + r * 0.2, r * 0.16, r * 0.22, pal.shade, 0.3);
    ctx.restore();
    ring(ctx, cx, cy, r, r, '#fff3d0', 0.25, 1);
    ctx.restore();
  };

  Renderer.prototype.drawCloudBands = function (ctx, W, y0, y1, t, colors) {
    for (var i = 0; i < this.fogBands.length; i++) {
      var b = this.fogBands[i];
      var y = lerp(y0, y1, b.y);
      var x = ((t * b.sp * 22 + b.ph * 40) % (W + 220)) - 110;
      var w = W * b.w;
      ctx.globalAlpha = 0.1 + 0.06 * Math.sin(t * 0.4 + b.ph);
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(R(x), R(y), R(w), R(7 + (i % 3) * 3));
    }
    ctx.globalAlpha = 1;
  };

  Renderer.prototype.drawFogBand = function (ctx, W, y, h, t, color, alpha) {
    ctx.save();
    for (var i = 0; i < 3; i++) {
      var off = Math.sin(t * (0.25 + i * 0.07) + i * 2.1) * 26;
      ctx.globalAlpha = alpha * (0.6 + 0.25 * i);
      ctx.fillStyle = color;
      ctx.fillRect(R(off - 40), R(y + i * h * 0.3), R(W + 80), R(h * 0.42));
    }
    ctx.restore();
  };

  /* =====================================================================
   * 标题画面
   * ===================================================================== */
  Renderer.prototype.drawTitle = function (ctx, t) {
    var W = this.lowW;
    var g = ctx.createLinearGradient(0, 0, 0, 270);
    g.addColorStop(0, '#04050c');
    g.addColorStop(0.42, '#11122a');
    g.addColorStop(0.7, '#2b1936');
    g.addColorStop(1, '#100a15');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 270);
    this.drawStars(ctx, t, W, 1, 0.95);
    this.drawMoon(ctx, W * 0.72, 68, 33, { body: '#ead9b4', shade: '#b7a27a', glow: '#ffe6a8' }, t);
    this.drawCloudBands(ctx, W, 85, 138, t, ['#2a1b37', '#1a1730', '#3a2036']);

    // 远山
    poly(ctx, [[-40, 212], [-40, 188], [W * 0.08, 166], [W * 0.18, 183], [W * 0.28, 156], [W * 0.38, 180], [W * 0.48, 162], [W * 0.58, 185], [W * 0.7, 168], [W * 0.82, 184], [W * 0.92, 170], [W + 30, 186], [W + 30, 212]], '#121327');
    poly(ctx, [[-40, 212], [-40, 198], [W * 0.12, 182], [W * 0.24, 195], [W * 0.4, 178], [W * 0.56, 196], [W * 0.7, 184], [W * 0.86, 198], [W + 30, 184], [W + 30, 212]], '#0c0d1c');

    // 王城剪影：右侧
    var bx = W * 0.6;
    var baseY = 212;
    ctx.fillStyle = '#090a14';
    ctx.fillRect(bx, baseY - 78, 72, 78);
    poly(ctx, [[bx - 6, baseY - 78], [bx + 36, baseY - 122], [bx + 78, baseY - 78]], '#090a14');
    ctx.fillRect(bx + 24, baseY - 144, 24, 68);
    poly(ctx, [[bx + 18, baseY - 142], [bx + 36, baseY - 174], [bx + 54, baseY - 142]], '#090a14');
    ctx.fillRect(bx + 68, baseY - 100, 24, 100);
    poly(ctx, [[bx + 64, baseY - 100], [bx + 80, baseY - 126], [bx + 96, baseY - 100]], '#090a14');
    ctx.fillRect(bx - 28, baseY - 58, 26, 58);
    poly(ctx, [[bx - 32, baseY - 58], [bx - 15, baseY - 82], [bx + 2, baseY - 58]], '#090a14');
    ctx.fillRect(bx - 66, baseY - 38, 34, 38);
    poly(ctx, [[bx - 70, baseY - 38], [bx - 49, baseY - 58], [bx - 28, baseY - 38]], '#090a14');
    // 窗户余火
    var winCoords = [[bx + 14, baseY - 60], [bx + 40, baseY - 60], [bx + 30, baseY - 118], [bx + 76, baseY - 84], [bx - 18, baseY - 42], [bx + 32, baseY - 90], [bx - 48, baseY - 24], [bx + 52, baseY - 50]];
    for (var i = 0; i < winCoords.length; i++) {
      var fl = 0.55 + 0.35 * Math.sin(t * (2 + i * 0.4) + i * 1.7);
      ctx.globalAlpha = fl;
      ctx.fillStyle = i % 3 === 0 ? '#ffd166' : '#ff9a3c';
      ctx.fillRect(winCoords[i][0], winCoords[i][1], 3, 6);
    }
    ctx.globalAlpha = 1;

    // 枯树
    this.drawDeadTree(ctx, W * 0.29, 212, 1.15, '#080912', t);
    this.drawDeadTree(ctx, W * 0.94, 216, 1.3, '#07070f', t);

    // 悬崖地面
    poly(ctx, [[-20, 270], [-20, 238], [W * 0.2, 228], [W * 0.42, 232], [W * 0.62, 224], [W * 0.78, 230], [W * 0.9, 222], [W + 20, 216], [W + 20, 270]], '#07070f');
    poly(ctx, [[-20, 270], [-20, 252], [W * 0.3, 244], [W * 0.6, 246], [W * 0.86, 236], [W + 20, 234], [W + 20, 270]], '#0c0b16');
    line(ctx, -10, 238, W * 0.2, 228, '#2b2338', 1, 0.7);
    line(ctx, W * 0.62, 224, W * 0.78, 230, '#2b2338', 1, 0.5);

    // 前景：余烬行者面向王城而立
    if (AV.PixelArt) {
      var hx = W * 0.815, hy = 241;
      var pulse = 0.5 + 0.5 * Math.sin(t * 1.6);
      ellipse(ctx, hx, hy - 6, 36 + pulse * 6, 46, '#ff7b3a', 0.055);
      // 插在身侧地上的大剑剪影
      ctx.save();
      ctx.translate(R(hx - 36), hy);
      ctx.rotate(-0.12);
      rect(ctx, -2, -68, 5, 62, '#0b0b15');
      rect(ctx, -9, -70, 19, 4, '#2a2233');
      rect(ctx, -3, -8, 7, 12, '#0b0b15');
      rect(ctx, 1, -62, 1, 52, '#ff8a3d');
      ctx.restore();
      ctx.save();
      ctx.translate(R(hx), R(hy));
      ctx.scale(1.8, 1.8);
      var pose = {
        x: 0, y: 0, facing: -1, state: 'idle', actionType: null, actionId: null,
        actionT: 0, actionDur: 1, animT: t, airOffset: 0, guardFlash: 0, parryActive: false,
        reviving: false, invulnerable: false, counterTimer: 0, perfectBuff: false
      };
      AV.PixelArt.drawPlayer(ctx, pose, {});
      ctx.restore();
    }

    // 飘升余烬
    for (var e = 0; e < 46; e++) {
      var ex = hash(e * 3.1) * W;
      var speed = 9 + hash(e * 7.7) * 18;
      var ey = 245 - ((t * speed + hash(e * 1.9) * 260) % 260);
      var ea = (0.35 + 0.5 * hash(e * 5.3)) * (0.6 + 0.4 * Math.sin(t * 3 + e));
      ctx.globalAlpha = clamp(ea, 0, 1);
      ctx.fillStyle = e % 4 === 0 ? '#fff3c4' : (e % 2 ? '#ff9a3c' : '#ffd166');
      var es = e % 5 === 0 ? 2 : 1;
      ctx.fillRect(R(ex + Math.sin(t * 0.8 + e) * 9), R(ey), es, es);
    }
    ctx.globalAlpha = 1;
    // 底部雾气
    this.drawFogBand(ctx, W, 222, 34, t, '#3a2348', 0.2);
    // 暗角
    var vg = ctx.createLinearGradient(0, 0, W * 0.62, 0);
    vg.addColorStop(0, 'rgba(4,5,12,0.82)');
    vg.addColorStop(0.55, 'rgba(4,5,12,0.32)');
    vg.addColorStop(1, 'rgba(4,5,12,0)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, 270);
  };

  Renderer.prototype.drawDeadTree = function (ctx, x, baseY, scale, color, t) {
    var sway = Math.sin(t * 0.9 + x * 0.05) * 1.2 * scale;
    ctx.fillStyle = color;
    // 树干
    poly(ctx, [[x - 4 * scale, baseY], [x - 2 * scale + sway * 0.3, baseY - 26 * scale], [x - 4 * scale + sway * 0.6, baseY - 50 * scale], [x - 1 * scale + sway, baseY - 64 * scale], [x + 2 * scale + sway, baseY - 62 * scale], [x + 1 * scale + sway * 0.6, baseY - 44 * scale], [x + 4 * scale + sway * 0.3, baseY - 24 * scale], [x + 6 * scale, baseY]], color);
    // 枝干（像素折线）
    var branches = [
      [[x - 2, baseY - 34], [x - 15, baseY - 50], [x - 25, baseY - 54], [x - 18, baseY - 46], [x - 8, baseY - 38]],
      [[x - 2, baseY - 48], [x + 10, baseY - 62], [x + 22, baseY - 66], [x + 14, baseY - 58], [x + 4, baseY - 50]],
      [[x + 1, baseY - 58], [x - 4, baseY - 74], [x - 10, baseY - 82], [x - 4, baseY - 72], [x + 2, baseY - 62]],
      [[x - 16, baseY - 50], [x - 22, baseY - 62], [x - 22, baseY - 70], [x - 18, baseY - 61], [x - 13, baseY - 52]],
      [[x + 14, baseY - 60], [x + 19, baseY - 72], [x + 17, baseY - 80], [x + 16, baseY - 70], [x + 11, baseY - 60]]
    ];
    for (var i = 0; i < branches.length; i++) {
      var b = branches[i];
      ctx.beginPath();
      ctx.moveTo(R(x + (b[0][0] - x) * scale + sway * 0.5), R(baseY + (b[0][1] - baseY) * scale));
      for (var k = 1; k < b.length; k++) ctx.lineTo(R(x + (b[k][0] - x) * scale + sway * (0.4 + k * 0.12)), R(baseY + (b[k][1] - baseY) * scale));
      ctx.closePath();
      ctx.fill();
    }
  };

  /* =====================================================================
   * 三段式背景（视差层）
   * ===================================================================== */
  Renderer.prototype.drawRuinsBackdrop = function (ctx, t, camX, W) {
    var g = ctx.createLinearGradient(0, 0, 0, 270);
    g.addColorStop(0, '#05060f');
    g.addColorStop(0.42, '#0d1024');
    g.addColorStop(0.72, '#261a35');
    g.addColorStop(1, '#120c18');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 270);
    this.drawStars(ctx, t, W, 0.8, 0.85);
    this.drawMoon(ctx, W * 0.66, 62, 22, { body: '#e6d5ac', shade: '#b09c75', glow: '#ffe6a8' }, t);
    this.drawCloudBands(ctx, W, 80, 136, t, ['#241a35', '#1a1730', '#2c1e3a']);

    // 远山
    var p1 = (camX * 0.05) % 320;
    poly(ctx, [[-60, 212], [-60, 184], [40 - p1, 160], [110 - p1, 178], [190 - p1, 150], [260 - p1, 176], [350 - p1, 158], [430 - p1, 182], [520 - p1, 162], [610 - p1, 180], [720 - p1, 166], [W + 60, 188], [W + 60, 212]], '#141529');
    poly(ctx, [[-60, 212], [-60, 198], [70 - p1, 180], [160 - p1, 194], [280 - p1, 172], [390 - p1, 192], [500 - p1, 174], [620 - p1, 190], [W + 60, 176], [W + 60, 212]], '#0e0f20');

    // 王城/教堂剪影视差
    var shift = camX * 0.14;
    var period = 330;
    var base = -(shift % period) - period;
    for (var k = 0; base + k * period < W + 90; k++) {
      this.drawCitadel(ctx, base + k * period + 86, 207, t, k);
    }
    // 近层枯树
    var shift2 = (camX * 0.34) % 250;
    for (var j = -1; j < W / 250 + 2; j++) {
      this.drawDeadTree(ctx, -shift2 + j * 250 + 36, 209, 1.0, '#080912', t);
    }
    this.drawFogBand(ctx, W, 172, 58, t, '#3a2a52', 0.2);
  };

  Renderer.prototype.drawCitadel = function (ctx, x, baseY, t, seed) {
    var c = '#0a0b17';
    ctx.fillStyle = c;
    ctx.fillRect(R(x), R(baseY - 66), 44, 66);
    poly(ctx, [[x - 5, baseY - 66], [x + 21, baseY - 104], [x + 49, baseY - 66]], c);
    ctx.fillRect(R(x + 13), R(baseY - 128), 16, 62);
    poly(ctx, [[x + 8, baseY - 126], [x + 21, baseY - 160], [x + 34, baseY - 126]], c);
    ctx.fillRect(R(x + 40), R(baseY - 82), 15, 82);
    poly(ctx, [[x + 36, baseY - 82], [x + 47.5, baseY - 108], [x + 59, baseY - 82]], c);
    ctx.fillRect(R(x - 24), R(baseY - 52), 20, 52);
    poly(ctx, [[x - 28, baseY - 52], [x - 14, baseY - 76], [x, baseY - 52]], c);
    ctx.fillRect(R(x - 52), R(baseY - 30), 28, 30);
    var wins = [[x + 8, baseY - 50, 3, 6], [x + 25, baseY - 50, 3, 6], [x + 18, baseY - 114, 3, 6], [x + 44, baseY - 68, 3, 6], [x - 17, baseY - 38, 3, 5], [x + 30, baseY - 34, 3, 5], [x - 38, baseY - 18, 3, 4], [x + 5, baseY - 26, 2, 4]];
    for (var i = 0; i < wins.length; i++) {
      var fl = 0.35 + 0.4 * Math.abs(Math.sin(t * (1.2 + i * 0.3) + i + seed));
      ctx.globalAlpha = fl;
      ctx.fillStyle = i % 3 === 0 ? '#ffd166' : '#ff8a3d';
      ctx.fillRect(R(wins[i][0]), R(wins[i][1]), wins[i][2], wins[i][3]);
    }
    ctx.globalAlpha = 1;
  };

  Renderer.prototype.drawBridgeBackdrop = function (ctx, t, camX, W) {
    var g = ctx.createLinearGradient(0, 0, 0, 270);
    g.addColorStop(0, '#0c0612');
    g.addColorStop(0.45, '#2a0c1c');
    g.addColorStop(0.72, '#571a26');
    g.addColorStop(1, '#1b0912');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 270);
    this.drawStars(ctx, t, W, 0.55, 0.55);
    this.drawMoon(ctx, W * 0.5, 86, 30, { body: '#e8b49c', shade: '#b97363', glow: '#ff8a6e' }, t);
    this.drawCloudBands(ctx, W, 94, 152, t, ['#4a1828', '#351020', '#5e1c28']);

    // 远处断崖
    var shift = camX * 0.08;
    var base = -(shift % 280) - 280;
    for (var k = 0; base + k * 280 < W + 120; k++) {
      var x = base + k * 280 + 40;
      poly(ctx, [[x - 20, 212], [x - 8, 164], [x + 2, 150], [x + 12, 172], [x + 22, 158], [x + 34, 180], [x + 46, 212]], '#160d1c');
      poly(ctx, [[x + 46, 212], [x + 60, 176], [x + 74, 186], [x + 92, 162], [x + 104, 184], [x + 122, 212]], '#1d101f');
    }
    // 巨链
    ctx.save();
    ctx.strokeStyle = '#2a1520';
    ctx.lineWidth = 3;
    for (var c = 0; c < 3; c++) {
      var y0 = 104 + c * 28;
      ctx.beginPath();
      ctx.moveTo(-20, y0);
      for (var px = 0; px <= W + 20; px += 12) {
        var cy = y0 + Math.sin((px + camX * 0.12) * 0.018 + c * 1.2) * 13 + Math.abs(Math.sin(px * 0.09 + c)) * 3;
        ctx.lineTo(px, cy);
      }
      ctx.stroke();
    }
    ctx.restore();
    // 桥塔剪影
    var shift2 = camX * 0.18;
    var b2 = -(shift2 % 300) - 300;
    for (var j = 0; b2 + j * 300 < W + 100; j++) {
      var tx = b2 + j * 300 + 160;
      rect(ctx, tx, 108, 20, 104, '#130b18');
      poly(ctx, [[tx - 6, 110], [tx + 10, 82], [tx + 26, 110]], '#130b18');
      rect(ctx, tx + 7, 100, 6, 8, '#ff9a3c');
    }
    this.drawFogBand(ctx, W, 168, 74, t, '#7a2230', 0.22);
    // 上升火星
    for (var e = 0; e < 22; e++) {
      var ex = (hash(e * 5.7) * W + t * (4 + hash(e) * 7)) % W;
      var ey = 250 - ((t * (10 + hash(e * 2.1) * 14) + hash(e * 9.1) * 240) % 240);
      ctx.globalAlpha = 0.25 + 0.35 * Math.abs(Math.sin(t * 2 + e));
      ctx.fillStyle = e % 3 === 0 ? '#ffd166' : '#ff6a4d';
      ctx.fillRect(R(ex), R(ey), 1 + (e % 3 === 0 ? 1 : 0), 1 + (e % 4 === 0 ? 1 : 0));
    }
    ctx.globalAlpha = 1;
  };

  Renderer.prototype.drawThroneBackdrop = function (ctx, t, camX, W) {
    var g = ctx.createLinearGradient(0, 0, 0, 270);
    g.addColorStop(0, '#07060f');
    g.addColorStop(0.48, '#150b1a');
    g.addColorStop(0.78, '#26101d');
    g.addColorStop(1, '#120912');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 270);

    // 中央哥特窗
    var drift = clamp((camX - (1440 - W / 2)) * 0.06, -26, 26);
    var wcx = W * 0.53 - drift;
    var ww = Math.min(150, W * 0.3);
    var wy = 16, wh = 150;
    var archX = wcx;
    var archPts = [
      [archX - ww / 2, wy + wh], [archX - ww / 2, wy + 48], [archX - ww * 0.3, wy + 18],
      [archX, wy], [archX + ww * 0.3, wy + 18], [archX + ww / 2, wy + 48], [archX + ww / 2, wy + wh]
    ];
    // 外框
    ctx.save();
    ctx.fillStyle = '#1e1626';
    ctx.beginPath();
    ctx.moveTo(R(archX - ww / 2 - 10), wy + wh + 8);
    ctx.lineTo(R(archX - ww / 2 - 10), wy + 46);
    ctx.lineTo(R(archX - ww * 0.32), wy + 8);
    ctx.lineTo(R(archX), wy - 12);
    ctx.lineTo(R(archX + ww * 0.32), wy + 8);
    ctx.lineTo(R(archX + ww / 2 + 10), wy + 46);
    ctx.lineTo(R(archX + ww / 2 + 10), wy + wh + 8);
    ctx.closePath();
    ctx.fill();
    // 窗内光
    var gg = ctx.createLinearGradient(0, wy, 0, wy + wh);
    gg.addColorStop(0, '#e8cf9d');
    gg.addColorStop(0.42, '#c98f68');
    gg.addColorStop(0.78, '#7e3542');
    gg.addColorStop(1, '#3e1a2c');
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.moveTo(R(archX - ww / 2), wy + wh);
    ctx.lineTo(R(archX - ww / 2), wy + 48);
    ctx.lineTo(R(archX - ww * 0.3), wy + 18);
    ctx.lineTo(R(archX), wy);
    ctx.lineTo(R(archX + ww * 0.3), wy + 18);
    ctx.lineTo(R(archX + ww / 2), wy + 48);
    ctx.lineTo(R(archX + ww / 2), wy + wh);
    ctx.closePath();
    ctx.fill();
    // 窗内剪影：断冠与月
    ellipse(ctx, archX + ww * 0.16, wy + 44, 24, 24, '#f3d8a4', 0.55);
    ellipse(ctx, archX - ww * 0.24, wy + 92, 20, 44, '#3a1828', 0.5);
    ellipse(ctx, archX + ww * 0.25, wy + 96, 22, 40, '#3a1828', 0.42);
    // 窗棂
    ctx.fillStyle = '#1e1626';
    ctx.fillRect(R(archX - 3), wy, 6, wh);
    ctx.fillRect(R(archX - ww / 2), wy + 64, R(ww), 5);
    ctx.fillRect(R(archX - ww / 2), wy + 110, R(ww), 4);
    for (var k = 1; k <= 3; k++) {
      var bx = archX - ww / 2 + (ww / 4) * k;
      if (Math.abs(bx - archX) < 4) continue;
      ctx.fillRect(R(bx - 2), wy + 22, 4, wh - 22);
    }
    ctx.restore();

    // 光柱
    ctx.save();
    var lg = ctx.createLinearGradient(0, wy + 40, 0, 220);
    lg.addColorStop(0, 'rgba(255,220,160,0.16)');
    lg.addColorStop(1, 'rgba(255,220,160,0)');
    ctx.fillStyle = lg;
    poly(ctx, [[wcx - ww * 0.26, wy + 50], [wcx + ww * 0.22, wy + 50], [wcx + ww * 1.25, 222], [wcx - ww * 1.3, 222]], lg);
    ctx.restore();

    // 两侧立柱（视差）
    var shift = camX * 0.22;
    var period = 132;
    var base = -(shift % period) - period;
    for (var c = 0; base + c * period < W + period; c++) {
      var cx = base + c * period + 64;
      if (cx < -30 || cx > W + 30) continue;
      rect(ctx, cx - 12, 0, 24, 212, '#171020');
      rect(ctx, cx - 9, 0, 5, 212, '#2a1c36');
      rect(ctx, cx - 9, 0, 2, 212, '#3a2a48');
      rect(ctx, cx - 16, 0, 32, 8, '#23172e');
      rect(ctx, cx - 16, 96, 32, 6, '#241830');
      rect(ctx, cx - 16, 100, 32, 2, '#8a6a3a');
      rect(ctx, cx - 18, 204, 36, 8, '#201528');
      rect(ctx, cx - 15, 204, 30, 2, '#5d4632');
    }
    // 挂旗
    var flagX = [W * 0.14, W * 0.34, W * 0.84, W * 0.95];
    for (var f = 0; f < flagX.length; f++) {
      var fx = flagX[f] - drift * 0.6;
      this.drawBanner(ctx, fx, -8, 22, 74, t + f, f % 2 === 0 ? '#561522' : '#3a1a44', '#b58a45');
    }
    // 暖色雾与余烬
    this.drawFogBand(ctx, W, 160, 70, t, '#482036', 0.22);
    for (var e = 0; e < 26; e++) {
      var ex = (hash(e * 4.3) * W + Math.sin(t * 0.5 + e) * 20) % W;
      var ey = 245 - ((t * (8 + hash(e * 3.3) * 14) + hash(e * 8.1) * 230) % 230);
      ctx.globalAlpha = 0.2 + 0.45 * Math.abs(Math.sin(t * 2.2 + e));
      ctx.fillStyle = e % 4 === 0 ? '#fff3c4' : (e % 2 ? '#ffb347' : '#ff7b3a');
      ctx.fillRect(R(ex), R(ey), e % 6 === 0 ? 2 : 1, e % 6 === 0 ? 2 : 1);
    }
    ctx.globalAlpha = 1;
  };

  Renderer.prototype.drawBanner = function (ctx, x, y, w, h, t, color, trim) {
    var sway = Math.sin(t * 1.4) * 2;
    poly(ctx, [[x - w / 2, y], [x + w / 2, y], [x + w / 2 + sway * 0.4, y + h * 0.72], [x + w * 0.22 + sway, y + h * 0.9], [x + sway, y + h], [x - w * 0.25 + sway, y + h * 0.9], [x - w / 2 + sway * 0.4, y + h * 0.72]], color);
    rect(ctx, x - w / 2, y, w, 3, trim);
    rect(ctx, x - w / 2, y + h * 0.66, w * 0.3, 2, trim, 0.8);
    // 纹章
    rect(ctx, x - 2 + sway * 0.4, y + h * 0.3, 4, 4, trim);
    rect(ctx, x - 1 + sway * 0.4, y + h * 0.3 - 3, 2, 3, trim);
    rect(ctx, x - 4 + sway * 0.4, y + h * 0.36, 8, 1, trim);
  };

  /* =====================================================================
   * v1.2 六章独立主题背景 / 地面 / 场景道具（程序化，不用外部素材）
   * ===================================================================== */
  Renderer.prototype.drawChapterBackdrop = function (ctx, game, t, W) {
    var pal = game.world.palette;
    var theme = game.world.theme || 'ruins';
    var cam = game.camX || 0;
    // 天空渐变
    rect(ctx, 0, 0, W, 270, pal.sky);
    for (var b = 0; b < 6; b++) {
      ctx.globalAlpha = 0.10 + b * 0.035;
      rect(ctx, 0, b * 45, W, 46, pal.sky2);
    }
    ctx.globalAlpha = 1;
    // 远景视差（三层）
    var layers = [
      { par: 0.18, base: 168, col: pal.far, amp: 1.0 },
      { par: 0.34, base: 190, col: pal.mid, amp: 0.8 },
      { par: 0.55, base: 206, col: pal.near, amp: 0.6 }
    ];
    for (var li = 0; li < layers.length; li++) {
      var L = layers[li];
      var step = 46 + li * 16;
      var offset = (cam * L.par) % step;
      for (var i = -1; i < W / step + 2; i++) {
        var hx = i * step - offset;
        var seed = hash(Math.round(hx / step) * 17 + li * 131) * 1000;
        var hgt = (24 + (seed % 58)) * L.amp;
        rect(ctx, hx, L.base - hgt, step - 4, hgt + 80, L.col);
        if (theme === 'bridge') {
          rect(ctx, hx + 4, L.base - hgt - 6, 2, hgt + 12, pal.accent, 0.35);
        } else if (theme === 'frost') {
          poly(ctx, [[hx + 6, L.base - hgt], [hx + step / 2, L.base - hgt - 18 * L.amp], [hx + step - 10, L.base - hgt]], pal.glow, 0.35);
        } else if (theme === 'forge') {
          rect(ctx, hx + 6, L.base - hgt - 10, 8, 18, pal.accent, 0.45);
        }
      }
    }
    // 主题装饰
    if (theme === 'ruins') {
      this.drawChapterArch(ctx, 90 - cam * 0.5, 168, 56, 60, pal, 0.55);
      this.drawChapterArch(ctx, 390 - cam * 0.5, 160, 44, 72, pal, 0.45);
      this.drawChapterArch(ctx, 640 - cam * 0.5, 176, 38, 52, pal, 0.4);
    } else if (theme === 'bridge') {
      ctx.strokeStyle = pal.accent; ctx.globalAlpha = 0.30;
      for (var c = 0; c < 5; c++) {
        ctx.beginPath(); ctx.moveTo(0, 70 + c * 12); ctx.quadraticCurveTo(W / 2, 40 + c * 10 + Math.sin(t * 0.4 + c) * 4, W, 74 + c * 12); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (theme === 'forge') {
      for (var f = 0; f < 4; f++) {
        var fx = 60 + f * 150 - (cam * 0.4) % 620;
        rect(ctx, fx, 120, 22, 100, pal.mid);
        rect(ctx, fx + 4, 116, 14, 6, pal.accent, 0.7);
        rect(ctx, fx + 6, 100, 10, 18, pal.sky2, 0.5 + 0.2 * Math.sin(t * 1.5 + f));
      }
      ctx.globalAlpha = 0.22 + 0.08 * Math.sin(t * 1.2);
      rect(ctx, 0, 200, W, 70, pal.accent); ctx.globalAlpha = 1;
    } else if (theme === 'crypt') {
      for (var g = 0; g < 5; g++) {
        var gx = 30 + g * 120 - (cam * 0.35) % 560;
        ctx.globalAlpha = 0.10 + 0.05 * Math.sin(t * 0.8 + g);
        ellipse(ctx, gx, 190, 34, 12, pal.accent);
        ctx.globalAlpha = 1;
        rect(ctx, gx - 6, 152, 12, 38, pal.near);
        poly(ctx, [[gx - 7, 152], [gx, 144], [gx + 7, 152]], pal.glow, 0.5);
      }
    } else if (theme === 'frost') {
      for (var s = 0; s < 26; s++) {
        var sx = (hash(s * 31) * 1000 + t * (4 + s % 3) * 2) % W;
        var sy = (hash(s * 17) * 1000 + t * (10 + s % 5) * 3) % 200;
        ctx.globalAlpha = 0.25 + 0.25 * (s % 2);
        rect(ctx, sx, sy, 1, 1, pal.glow);
      }
      ctx.globalAlpha = 1;
      for (var ic = 0; ic < 4; ic++) {
        var ix = 50 + ic * 170 - (cam * 0.45) % 680;
        poly(ctx, [[ix, 210], [ix + 18, 120 + (ic % 2) * 24], [ix + 36, 210]], pal.accent, 0.28);
      }
    } else if (theme === 'throne') {
      var tx = 240 - cam * 0.55;
      rect(ctx, tx, 92, 8, 118, pal.mid);
      rect(ctx, tx + 120, 86, 8, 124, pal.mid);
      rect(ctx, tx + 44, 132, 40, 78, pal.near);
      rect(ctx, tx + 52, 140, 24, 70, pal.accent, 0.30);
      poly(ctx, [[tx + 40, 132], [tx + 64, 112], [tx + 88, 132]], pal.glow, 0.45);
      ctx.globalAlpha = 0.10 + 0.05 * Math.sin(t * 1.4);
      rect(ctx, 0, 0, W, 270, pal.accent); ctx.globalAlpha = 1;
    }
    // 地平线雾气
    ctx.globalAlpha = 0.22;
    rect(ctx, 0, 198, W, 16, pal.accent);
    ctx.globalAlpha = 1;
  };

  Renderer.prototype.drawChapterArch = function (ctx, x, baseY, w, h, pal, alpha) {
    ctx.globalAlpha = alpha;
    rect(ctx, x - w / 2, baseY - h, w, h, pal.mid);
    rect(ctx, x - w / 2 + 4, baseY - h + 8, w - 8, h - 8, pal.sky);
    rect(ctx, x - 2, baseY - h - 8, 4, 10, pal.near);
    ctx.globalAlpha = 1;
  };

  Renderer.prototype.drawChapterFloor = function (ctx, game, t, viewL, viewR) {
    var pal = game.world.palette;
    var theme = game.world.theme || 'ruins';
    var gy = game.world.groundY || 210;
    var x0 = viewL - 40, x1 = viewR + 40, w = x1 - x0;
    rect(ctx, x0, gy, w, 270 - gy, pal.ground);
    rect(ctx, x0, gy, w, 4, pal.groundLine);
    rect(ctx, x0, gy + 4, w, 3, pal.mid);
    rect(ctx, x0, gy + 7, w, 2, '#08070d');
    if (theme === 'forge') {
      for (var fx = Math.floor(x0 / 120) * 120; fx < x1; fx += 120) {
        var pulse = 0.35 + 0.3 * Math.abs(Math.sin(t * 1.8 + fx));
        ctx.globalAlpha = pulse;
        rect(ctx, fx + 20, gy + 10, 26, 2, pal.accent);
        rect(ctx, fx + 34, gy + 12, 8, 6, pal.glow, 0.6);
        ctx.globalAlpha = 1;
      }
    } else if (theme === 'crypt') {
      for (var cx = Math.floor(x0 / 90) * 90; cx < x1; cx += 90) {
        rect(ctx, cx, gy + 12, 38, 1, pal.near);
        rect(ctx, cx + 6, gy + 13, 26, 2, '#120e1c');
      }
    } else if (theme === 'frost') {
      for (var ix = Math.floor(x0 / 110) * 110; ix < x1; ix += 110) {
        ctx.globalAlpha = 0.30;
        poly(ctx, [[ix + 20, gy + 10], [ix + 40, gy + 14], [ix + 52, gy + 10]], pal.glow);
        ctx.globalAlpha = 1;
        rect(ctx, ix + 10, gy + 10, 2, 12, pal.accent, 0.25);
      }
    } else if (theme === 'bridge') {
      for (var bx = Math.floor(x0 / 34) * 34; bx < x1; bx += 34) {
        rect(ctx, bx, gy + 8, 1, 54, pal.sky);
        rect(ctx, bx + 12, gy + 8, 1, 30, pal.sky, 0.7);
      }
    } else if (theme === 'throne') {
      var gate = game.world.bossArena.gateX;
      var cl = Math.max(x0, gate);
      if (x1 > cl) {
        rect(ctx, cl, gy, x1 - cl, 5, '#4a101c');
        rect(ctx, cl, gy, x1 - cl, 2, '#8a2634');
        rect(ctx, cl, gy + 6, x1 - cl, 1, pal.accent, 0.7);
      }
      rect(ctx, x0, gy + 9, w, 1, pal.mid);
    } else {
      for (var rx = Math.floor(x0 / 26) * 26; rx < x1; rx += 26) {
        rect(ctx, rx, gy + 9, 1, 48, pal.sky);
        rect(ctx, rx + 13, gy + 30, 1, 18, pal.sky);
      }
    }
    // 章末出口光
    var clearX = game.world.clearX;
    if (clearX > viewL - 20 && clearX < viewR + 20) {
      ctx.globalAlpha = 0.22 + 0.08 * Math.sin(t * 2);
      rect(ctx, clearX - 16, gy - 60, 32, 60, pal.accent);
      ctx.globalAlpha = 1;
    }
  };

  Renderer.prototype.drawChapterProps = function (ctx, game, t, viewL, viewR) {
    var gy = game.world.groundY || 210;
    var theme = game.world.theme || 'ruins';
    var pal = game.world.palette;
    var i;
    if (theme === 'ruins') {
      var cols = [{ x: 120, h: 112, broken: false }, { x: 292, h: 76, broken: true }, { x: 540, h: 120, broken: false }, { x: 760, h: 68, broken: true }, { x: 1040, h: 96, broken: false }];
      for (i = 0; i < cols.length; i++) if (cols[i].x > viewL - 40 && cols[i].x < viewR + 40) this.drawColumn(ctx, cols[i].x, gy, cols[i].h, t, { broken: cols[i].broken });
      this.drawDeadTree(ctx, 210, gy, 1.10, '#0b0b16', t);
      this.drawDeadTree(ctx, 960, gy, 0.95, '#0b0b16', t);
    } else if (theme === 'bridge') {
      var posts = [660, 760, 860, 960, 1060, 1160, 1260, 1360, 1460];
      for (i = 0; i < posts.length; i++) if (posts[i] > viewL - 20 && posts[i] < viewR + 20) this.drawLanternPost(ctx, posts[i], gy, t, i + 1);
      for (i = 0; i < posts.length; i++) {
        if (posts[i] > viewL - 40 && posts[i] < viewR + 40) rect(ctx, posts[i] - 2, gy - 120, 3, 118, pal.mid);
      }
    } else if (theme === 'forge') {
      for (i = 0; i < 6; i++) {
        var fx = 200 + i * 260;
        if (fx < viewL - 40 || fx > viewR + 40) continue;
        rect(ctx, fx - 16, gy - 54, 32, 54, pal.mid);
        rect(ctx, fx - 10, gy - 62, 20, 10, pal.near);
        rect(ctx, fx - 6, gy - 58, 12, 4, pal.accent, 0.85);
        this.drawBrazier(ctx, fx + 34, gy, t, i + 2, true);
      }
    } else if (theme === 'crypt') {
      for (i = 0; i < 7; i++) {
        var cx = 150 + i * 250;
        if (cx < viewL - 40 || cx > viewR + 40) continue;
        rect(ctx, cx - 14, gy - 26, 28, 26, pal.mid);
        rect(ctx, cx - 18, gy - 32, 36, 6, pal.near);
        rect(ctx, cx - 3, gy - 22, 6, 10, pal.accent, 0.35);
        this.drawBrazier(ctx, cx + 44, gy, t, i + 3, false);
      }
    } else if (theme === 'frost') {
      for (i = 0; i < 6; i++) {
        var ix = 170 + i * 300;
        if (ix < viewL - 40 || ix > viewR + 40) continue;
        poly(ctx, [[ix - 18, gy], [ix, gy - 74], [ix + 18, gy]], pal.mid);
        poly(ctx, [[ix - 9, gy], [ix, gy - 54], [ix + 9, gy]], pal.accent, 0.35);
        if (i % 2 === 0) this.drawBrazier(ctx, ix + 40, gy, t, i + 1, true);
      }
    } else if (theme === 'throne') {
      this.drawColumn(ctx, 1330, gy, 168, t, { w: 22 });
      this.drawColumn(ctx, 1390, gy, 188, t, { w: 24 });
      this.drawColumn(ctx, 1560, gy, 188, t, { w: 24 });
      this.drawThrone(ctx, 1460, gy, t);
      this.drawBrazier(ctx, 1310, gy, t, 3, false);
      this.drawBrazier(ctx, 1600, gy, t, 7, true);
      this.drawBanner(ctx, 1352, -8, 22, 62, t + 0.2, '#571624', '#b58a45');
      this.drawBanner(ctx, 1520, -8, 22, 58, t + 2.0, '#571624', '#b58a45');
    }
  };

  Renderer.prototype.drawBackdrop = function (ctx, game, t, W) {
    if (game.chapterId && game.world && game.world.palette) { this.drawChapterBackdrop(ctx, game, t, W); return; }
    var center = game.camX + W / 2;
    var wRuins = 1 - smooth(610, 700, center);
    var t2 = smooth(1160, 1240, center);
    var wBridge = (1 - wRuins) * (1 - t2);
    var wThrone = t2;
    var layers = [
      { w: wRuins, fn: this.drawRuinsBackdrop },
      { w: wBridge, fn: this.drawBridgeBackdrop },
      { w: wThrone, fn: this.drawThroneBackdrop }
    ];
    if (wRuins > 0.995) { this.drawRuinsBackdrop(ctx, t, game.camX, W); return; }
    if (wBridge > 0.995) { this.drawBridgeBackdrop(ctx, t, game.camX, W); return; }
    if (wThrone > 0.995) { this.drawThroneBackdrop(ctx, t, game.camX, W); return; }
    // 区域切换时做短促交叉淡入
    ctx.fillStyle = '#07060f';
    ctx.fillRect(0, 0, W, 270);
    for (var i = 0; i < layers.length; i++) {
      if (layers[i].w <= 0.005) continue;
      ctx.save();
      ctx.globalAlpha = layers[i].w;
      layers[i].fn.call(this, ctx, t, game.camX, W);
      ctx.restore();
    }
  };

  /* =====================================================================
   * 世界：地面与场景道具
   * ===================================================================== */
  Renderer.prototype.drawFloor = function (ctx, game, t, viewL, viewR) {
    if (game.chapterId && game.world && game.world.palette) { this.drawChapterFloor(ctx, game, t, viewL, viewR); return; }
    var W = AV.CONFIG.world;
    var gy = W.groundY;
    var zones = W.zones;
    for (var z = 0; z < zones.length; z++) {
      var zone = zones[z];
      var x0 = Math.max(zone.start - 30, viewL - 10);
      var x1 = Math.min(zone.end + 30, viewR + 10);
      if (x1 <= x0) continue;
      var w = x1 - x0;
      if (zone.theme === 'ruins') {
        rect(ctx, x0, gy, w, 270 - gy, '#171828');
        rect(ctx, x0, gy, w, 4, '#3a3d5c');
        rect(ctx, x0, gy + 4, w, 3, '#262a43');
        rect(ctx, x0, gy + 7, w, 2, '#11121d');
        // 石砖缝
        for (var x = Math.floor(x0 / 26) * 26; x < x1; x += 26) {
          var off = (hash(x) > 0.5) ? 6 : 0;
          rect(ctx, x, gy + 9, 1, 50, '#10111b');
          rect(ctx, x + 13, gy + 28 + off, 1, 18, '#10111b');
          rect(ctx, x, gy + 48, 24, 1, '#10111b');
        }
        // 余烬裂缝
        for (var cx = Math.floor(x0 / 118) * 118 + 34; cx < x1; cx += 118) {
          if (cx < zone.start - 10) continue;
          var pulse = 0.35 + 0.35 * Math.abs(Math.sin(t * 1.8 + cx));
          ctx.globalAlpha = pulse;
          rect(ctx, cx, gy + 8, 12, 1, '#ff8a3d');
          rect(ctx, cx + 12, gy + 9, 6, 1, '#ffb347');
          rect(ctx, cx + 18, gy + 10, 4, 2, '#ff6a2a');
          rect(ctx, cx + 6, gy + 10, 2, 5, '#e5484d');
          ctx.globalAlpha = 1;
          // 青苔
          rect(ctx, cx - 46, gy + 5, 14, 2, '#2a3a36');
          rect(ctx, cx - 38, gy + 7, 8, 1, '#24322e');
        }
      } else if (zone.theme === 'bridge') {
        rect(ctx, x0, gy, w, 270 - gy, '#12131f');
        rect(ctx, x0, gy, w, 4, '#343654');
        rect(ctx, x0, gy + 4, w, 3, '#20223a');
        rect(ctx, x0, gy + 7, w, 2, '#0c0d16');
        for (var x2 = Math.floor(x0 / 34) * 34; x2 < x1; x2 += 34) {
          rect(ctx, x2, gy + 8, 1, 52, '#0b0c15');
          rect(ctx, x2 - 2, gy + 6, 5, 2, '#ff9a3c');
          var pl = 0.2 + 0.2 * Math.abs(Math.sin(t * 1.5 + x2 * 0.1));
          ctx.globalAlpha = pl;
          rect(ctx, x2 - 1, gy + 8, 2, 2, '#ffd166');
          ctx.globalAlpha = 1;
        }
        // 桥面符文
        for (var rx = Math.floor(x0 / 102) * 102 + 50; rx < x1; rx += 102) {
          if (rx < zone.start - 8) continue;
          var rp = 0.3 + 0.3 * Math.abs(Math.sin(t * 2.1 + rx));
          ctx.globalAlpha = rp;
          rect(ctx, rx, gy + 18, 20, 2, '#ff8a3d');
          rect(ctx, rx + 6, gy + 14, 2, 10, '#ffd166');
          rect(ctx, rx + 12, gy + 14, 2, 10, '#ffd166');
          rect(ctx, rx + 2, gy + 24, 16, 1, '#e5484d');
          ctx.globalAlpha = 1;
        }
      } else {
        rect(ctx, x0, gy, w, 270 - gy, '#130e19');
        rect(ctx, x0, gy, w, 4, '#4d3342');
        rect(ctx, x0, gy + 4, w, 3, '#2a1a28');
        rect(ctx, x0, gy + 7, w, 2, '#0d0911');
        for (var x3 = Math.floor(x0 / 40) * 40; x3 < x1; x3 += 40) {
          rect(ctx, x3, gy + 9, 1, 50, '#0d0911');
          rect(ctx, x3, gy + 34, 40, 1, '#1f1426', 0.7);
        }
        // 红毯从雾门铺向王座
        var cl = Math.max(x0, game.world.bossArena.gateX - 4);
        var cr = Math.min(x1, 1700);
        if (cr > cl) {
          rect(ctx, cl, gy, cr - cl, 6, '#4a101c');
          rect(ctx, cl, gy, cr - cl, 2, '#8a2634');
          rect(ctx, cl, gy + 6, cr - cl, 1, '#b58a45');
          rect(ctx, cl, gy + 11, cr - cl, 1, '#2a1420');
          for (var dx = Math.floor(cl / 28) * 28; dx < cr; dx += 28) {
            rect(ctx, dx, gy + 2, 1, 4, '#2a0b14');
          }
        }
        // 台阶
        var sx0 = Math.max(x0, 1588);
        var sx1 = Math.min(x1, 1740);
        if (sx1 > sx0) {
          for (var s = 0; s < 4; s++) {
            var sy = gy + 8 + s * 8;
            var inset = s * 9;
            rect(ctx, sx0 + 30 + inset, sy, sx1 - sx0 - 30 - inset * 2, 2, '#3a2638');
            rect(ctx, sx0 + 30 + inset, sy + 2, sx1 - sx0 - 30 - inset * 2, 6, '#1a1020');
          }
        }
      }
    }
    // 区域交界：断裂石阶
    var bounds = [680, 1210];
    for (var b = 0; b < bounds.length; b++) {
      var bx = bounds[b];
      if (bx > viewL - 20 && bx < viewR + 20) {
        rect(ctx, bx - 4, gy + 4, 8, 56, '#0b0b13');
        rect(ctx, bx - 6, gy + 2, 12, 3, '#31324b');
        rect(ctx, bx - 2, gy + 2, 3, 2, '#ffb347');
      }
    }
  };

  Renderer.prototype.drawColumn = function (ctx, x, baseY, h, t, opts) {
    opts = opts || {};
    var w = opts.w || 20;
    var broken = !!opts.broken;
    rect(ctx, x - w / 2, baseY - h, w, h, '#1d2034');
    rect(ctx, x - w / 2 + 2, baseY - h, 4, h, '#343958');
    rect(ctx, x - w / 2 + 8, baseY - h, 1, h, '#11121d');
    rect(ctx, x - w / 2 + 13, baseY - h, 1, h, '#11121d');
    rect(ctx, x - w / 2 - 3, baseY - 8, w + 6, 8, '#23273d');
    rect(ctx, x - w / 2 - 5, baseY - 10, w + 10, 3, '#3c4160');
    if (broken) {
      poly(ctx, [[x - w / 2, baseY - h], [x - w / 2 + 4, baseY - h - 7], [x - 1, baseY - h - 2], [x + 5, baseY - h - 9], [x + w / 2, baseY - h - 3], [x + w / 2, baseY - h]], '#2e3350');
    } else {
      rect(ctx, x - w / 2 - 4, baseY - h - 5, w + 8, 6, '#2e3350');
      rect(ctx, x - w / 2 - 6, baseY - h - 8, w + 12, 3, '#424869');
      rect(ctx, x - w / 2 - 2, baseY - h, 3, 3, '#b58a45');
      rect(ctx, x + w / 2 - 2, baseY - h, 3, 3, '#b58a45');
    }
    // 柱身裂纹余烬
    var fl = 0.25 + 0.25 * Math.abs(Math.sin(t * 1.6 + x));
    ctx.globalAlpha = fl;
    rect(ctx, x - 1, baseY - h * 0.55, 2, 7, '#ff8a3d');
    rect(ctx, x + 2, baseY - h * 0.48, 3, 1, '#ffd166');
    ctx.globalAlpha = 1;
  };

  Renderer.prototype.drawLanternPost = function (ctx, x, baseY, t, seed) {
    rect(ctx, x - 2, baseY - 46, 4, 46, '#161320');
    rect(ctx, x - 1, baseY - 46, 1, 46, '#3b344f');
    rect(ctx, x - 12, baseY - 48, 20, 3, '#1d182a');
    rect(ctx, x - 13, baseY - 44, 12, 2, '#0f0d17');
    // 灯笼
    var lx = x - 11, ly = baseY - 44;
    var fl = 0.7 + 0.3 * Math.sin(t * 5 + seed * 2.1);
    ellipse(ctx, lx, ly + 7, 20, 18, '#ff8a3d', 0.08 * fl);
    rect(ctx, lx - 4, ly, 8, 9, '#2b2118');
    rect(ctx, lx - 3, ly + 1, 6, 7, '#ff9a3c');
    rect(ctx, lx - 1, ly + 2, 2, 5, '#ffe9b0');
    rect(ctx, lx - 5, ly + 9, 10, 2, '#141018');
    rect(ctx, lx, baseY - 38, 1, 5, '#b58a45');
    // 铁链
    ctx.save();
    ctx.strokeStyle = '#211a2b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 2, baseY - 44);
    for (var k = 0; k <= 40; k += 4) {
      var px = x + 2 + k;
      var py = baseY - 44 + Math.sin((px + seed * 30) * 0.11) * 7 + (k / 40) * 8;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  };

  Renderer.prototype.drawBrazier = function (ctx, x, baseY, t, seed, big) {
    var s = big ? 1.25 : 1;
    ellipse(ctx, x, baseY - 28 * s, 30 * s, 26 * s, '#ff8a3d', 0.07);
    poly(ctx, [[x - 10 * s, baseY], [x - 7 * s, baseY - 24 * s], [x + 7 * s, baseY - 24 * s], [x + 10 * s, baseY]], '#1c1828');
    rect(ctx, x - 11 * s, baseY - 28 * s, 22 * s, 5 * s, '#2d283e');
    rect(ctx, x - 9 * s, baseY - 30 * s, 18 * s, 2 * s, '#4a4160');
    this.drawFlame(ctx, x, baseY - 29 * s, 8 * s, 17 * s, t, seed, ['#b3192c', '#ff6a2a', '#ffb347', '#ffe9b0']);
    for (var e = 0; e < 5; e++) {
      var ph = (t * (12 + e * 3) + e * 23 + seed * 10) % 34;
      ctx.globalAlpha = 0.6 * (1 - ph / 34);
      ctx.fillStyle = e % 2 ? '#ffd166' : '#ff8a3d';
      ctx.fillRect(R(x + Math.sin(t * 4 + e + seed) * 6), R(baseY - 36 * s - ph), e % 2 ? 2 : 1, e % 2 ? 2 : 1);
    }
    ctx.globalAlpha = 1;
  };

  Renderer.prototype.drawFlame = function (ctx, x, baseY, w, h, t, seed, colors) {
    var s1 = Math.sin(t * 8 + seed * 2.3) * 1.8;
    var s2 = Math.sin(t * 11.5 + seed * 1.1) * 1.3;
    poly(ctx, [[x - w, baseY], [x - w * 0.72 + s1 * 0.4, baseY - h * 0.36], [x - w * 0.3 + s1 * 0.8, baseY - h * 0.62], [x + s2, baseY - h], [x + w * 0.28 + s1, baseY - h * 0.66], [x + w * 0.78 + s1 * 0.3, baseY - h * 0.32], [x + w, baseY]], colors[0]);
    poly(ctx, [[x - w * 0.72, baseY], [x - w * 0.45 + s1 * 0.3, baseY - h * 0.32], [x - w * 0.08 + s1 * 0.6, baseY - h * 0.56], [x + s2 * 0.6, baseY - h * 0.78], [x + w * 0.25 + s1 * 0.7, baseY - h * 0.5], [x + w * 0.58 + s1 * 0.2, baseY - h * 0.24], [x + w * 0.72, baseY]], colors[1]);
    poly(ctx, [[x - w * 0.42, baseY], [x - w * 0.22 + s1 * 0.3, baseY - h * 0.3], [x + s2 * 0.3, baseY - h * 0.55], [x + w * 0.22 + s1 * 0.4, baseY - h * 0.28], [x + w * 0.42, baseY]], colors[2]);
    rect(ctx, x - w * 0.14 + s2 * 0.3, baseY - h * 0.34, Math.max(2, w * 0.28), h * 0.24, colors[3]);
  };

  Renderer.prototype.drawBonfire = function (ctx, x, baseY, t, active, seed) {
    // 光晕
    ellipse(ctx, x, baseY - 6, 44, 14, '#ff8a3d', 0.1);
    ellipse(ctx, x, baseY - 26, 30, 32, '#ffb347', 0.055);
    // 灰堆与石圈
    poly(ctx, [[x - 15, baseY], [x - 9, baseY - 7], [x + 8, baseY - 7], [x + 15, baseY]], '#17141d');
    for (var i = 0; i < 5; i++) {
      var sx = x - 14 + i * 7;
      rect(ctx, sx, baseY - 4 - (i % 2) * 2, 5, 3, i % 2 ? '#2b2636' : '#221d2b');
    }
    // 插在灰里的旧剑
    ctx.save();
    ctx.translate(R(x + 5), R(baseY - 2));
    ctx.rotate(-0.18);
    rect(ctx, -2, -34, 4, 34, '#232233');
    rect(ctx, -1, -34, 1, 31, '#4a4a66');
    rect(ctx, -6, -36, 12, 3, '#6b5a3a');
    rect(ctx, -2, -44, 4, 9, '#2f2a3a');
    rect(ctx, 1, -32, 1, 26, active ? '#ffb347' : '#9a5a30');
    ctx.restore();
    // 火焰
    this.drawFlame(ctx, x - 3, baseY - 5, 11, 24, t, seed, ['#a3192c', '#ff6a2a', '#ffb347', '#ffe9b0']);
    this.drawFlame(ctx, x - 7, baseY - 5, 6, 14, t + 0.12, seed + 2, ['#7a1020', '#e5484d', '#ffd166', '#fff8e0']);
    // 火星
    for (var e = 0; e < 9; e++) {
      var ph = (t * (13 + e * 2.2) + e * 19 + seed) % 42;
      ctx.globalAlpha = clamp(0.8 * (1 - ph / 42), 0, 1);
      ctx.fillStyle = e % 3 === 0 ? '#fff3c4' : '#ffb347';
      ctx.fillRect(R(x + Math.sin(t * 2.2 + e * 1.3) * (4 + e * 0.7)), R(baseY - 26 - ph), e % 3 === 0 ? 2 : 1, e % 3 === 0 ? 2 : 1);
    }
    ctx.globalAlpha = 1;
    if (active) {
      ring(ctx, x, baseY - 1, 21 + Math.sin(t * 2.4) * 2, 6, '#ffd166', 0.55, 1);
      rect(ctx, x - 1, baseY - 52, 2, 2, '#fff3c4');
    }
  };

  Renderer.prototype.drawLoreStone = function (ctx, x, baseY, t, read) {
    var c1 = read ? '#232236' : '#2d2c46';
    var c2 = read ? '#35344f' : '#565a80';
    if (!read) ellipse(ctx, x, baseY - 26, 22, 28, '#ffd166', 0.06);
    poly(ctx, [[x - 10, baseY], [x - 7, baseY - 12], [x - 6, baseY - 34], [x - 2, baseY - 42], [x + 5, baseY - 38], [x + 8, baseY - 14], [x + 11, baseY]], c1);
    poly(ctx, [[x - 5, baseY - 8], [x - 4, baseY - 32], [x - 1, baseY - 38], [x + 3, baseY - 35], [x + 4, baseY - 10]], c2);
    // 碑文发光
    var fl = read ? 0.35 : (0.6 + 0.3 * Math.sin(t * 2.6));
    ctx.globalAlpha = fl;
    rect(ctx, x - 1, baseY - 29, 2, 3, '#ffd166');
    rect(ctx, x - 3, baseY - 24, 6, 2, '#ffd166');
    rect(ctx, x - 1, baseY - 19, 2, 5, read ? '#8a7a55' : '#ffb347');
    rect(ctx, x - 4, baseY - 12, 8, 1, '#ff8a3d');
    ctx.globalAlpha = 1;
    for (var i = 0; i < 3; i++) {
      ctx.globalAlpha = 0.3 + 0.3 * Math.sin(t * 2 + i);
      rect(ctx, x - 1 + (i - 1) * 4, baseY - 40 - ((t * 7 + i * 12) % 22), 1, 1, '#fff3c4');
    }
    ctx.globalAlpha = 1;
  };

  Renderer.prototype.drawThrone = function (ctx, x, baseY, t) {
    var c = '#120d1b';
    ellipse(ctx, x, baseY - 70, 64, 80, '#ff8a3d', 0.055);
    // 高背王座（断冠造型）
    poly(ctx, [[x - 36, baseY], [x - 34, baseY - 92], [x - 26, baseY - 112], [x - 18, baseY - 100], [x - 12, baseY - 124], [x - 4, baseY - 108], [x, baseY - 128], [x + 4, baseY - 108], [x + 12, baseY - 124], [x + 18, baseY - 100], [x + 26, baseY - 112], [x + 34, baseY - 92], [x + 36, baseY]], c);
    poly(ctx, [[x - 26, baseY - 12], [x - 25, baseY - 88], [x - 17, baseY - 98], [x - 10, baseY - 86], [x, baseY - 104], [x + 10, baseY - 86], [x + 17, baseY - 98], [x + 25, baseY - 88], [x + 26, baseY - 12]], '#23172f');
    poly(ctx, [[x - 18, baseY - 18], [x - 17, baseY - 78], [x, baseY - 90], [x + 17, baseY - 78], [x + 18, baseY - 18]], '#2f1d3d');
    // 金边与纹章
    rect(ctx, x - 4, baseY - 80, 8, 34, '#0e0a15');
    rect(ctx, x - 2, baseY - 74, 4, 22, '#b58a45');
    rect(ctx, x - 6, baseY - 80, 12, 3, '#ffcf6b');
    poly(ctx, [[x - 14, baseY - 86], [x, baseY - 96], [x + 14, baseY - 86], [x, baseY - 90]], '#b58a45');
    // 扶手与座垫
    rect(ctx, x - 42, baseY - 40, 12, 6, '#2d1c38');
    rect(ctx, x - 44, baseY - 40, 14, 16, c);
    rect(ctx, x + 30, baseY - 40, 12, 6, '#2d1c38');
    rect(ctx, x + 30, baseY - 40, 14, 16, c);
    rect(ctx, x - 30, baseY - 34, 60, 9, '#5a1422');
    rect(ctx, x - 28, baseY - 36, 56, 3, '#8a2634');
    rect(ctx, x - 34, baseY - 25, 68, 25, c);
    rect(ctx, x - 36, baseY - 7, 72, 7, '#1c1228');
    rect(ctx, x - 30, baseY - 9, 60, 2, '#b58a45');
    // 王座上的余烬
    var fl = 0.5 + 0.3 * Math.sin(t * 2.3);
    ctx.globalAlpha = fl;
    rect(ctx, x - 1, baseY - 68, 3, 3, '#ffd166');
    rect(ctx, x - 8, baseY - 60, 2, 2, '#ff8a3d');
    rect(ctx, x + 7, baseY - 58, 2, 2, '#ff8a3d');
    ctx.globalAlpha = 1;
  };

  Renderer.prototype.drawProps = function (ctx, game, t, viewL, viewR) {
    if (game.chapterId && game.world && game.world.palette) { this.drawChapterProps(ctx, game, t, viewL, viewR); return; }
    var gy = AV.CONFIG.world.groundY;
    var i;
    // 灰烬回廊
    if (viewR > 0 && viewL < 700) {
      var cols = [{ x: 38, h: 122, broken: false }, { x: 286, h: 84, broken: true }, { x: 612, h: 132, broken: false }, { x: 668, h: 74, broken: true }];
      for (i = 0; i < cols.length; i++) if (cols[i].x > viewL - 30 && cols[i].x < viewR + 30) this.drawColumn(ctx, cols[i].x, gy, cols[i].h, t, { broken: cols[i].broken });
      this.drawDeadTree(ctx, 132, gy, 1.19, '#0b0b16', t);
      this.drawDeadTree(ctx, 548, gy, 1.05, '#0b0b16', t);
      this.drawBanner(ctx, 104, -6, 24, 66, t, '#4a1626', '#b58a45');
      this.drawBanner(ctx, 414, -8, 22, 58, t + 0.6, '#2f2248', '#9b8a5c');
    }
    // 断誓长桥
    if (viewR > 680 && viewL < 1220) {
      var posts = [704, 792, 892, 994, 1096, 1192];
      for (i = 0; i < posts.length; i++) if (posts[i] > viewL - 20 && posts[i] < viewR + 20) this.drawLanternPost(ctx, posts[i], gy, t, i + 1);
      // 远景点缀：残破石墩
      var stumps = [760, 852, 1048, 1160];
      for (i = 0; i < stumps.length; i++) {
        if (stumps[i] > viewL - 20 && stumps[i] < viewR + 20) {
          rect(ctx, stumps[i] - 8, gy - 14, 16, 14, '#1b1c2c');
          poly(ctx, [[stumps[i] - 9, gy - 14], [stumps[i] - 4, gy - 21], [stumps[i] + 3, gy - 16], [stumps[i] + 9, gy - 20], [stumps[i] + 9, gy - 14]], '#2a2c44');
        }
      }
    }
    // 王座前厅
    if (viewR > 1200) {
      this.drawColumn(ctx, 1224, gy, 160, t, { w: 22 });
      this.drawColumn(ctx, 1292, gy, 180, t, { w: 24 });
      this.drawColumn(ctx, 1584, gy, 180, t, { w: 24 });
      this.drawThrone(ctx, 1664, gy, t);
      this.drawBrazier(ctx, 1268, gy, t, 3, false);
      this.drawBrazier(ctx, 1612, gy, t, 7, true);
      this.drawBanner(ctx, 1352, -8, 22, 62, t + 0.2, '#571624', '#b58a45');
      this.drawBanner(ctx, 1420, -6, 24, 72, t + 1.1, '#3e1a46', '#b58a45');
      this.drawBanner(ctx, 1520, -8, 22, 58, t + 2.0, '#571624', '#b58a45');
    }
  };

  Renderer.prototype.drawFogGate = function (ctx, game, t) {
    if (game.progress.bossDefeated) return;
    var x = game.world.bossArena.gateX;
    var gy = AV.CONFIG.world.groundY;
    var active = game.bossActive;
    var topY = 104;
    var strong = active ? 1 : 0.72;
    ctx.save();
    ellipse(ctx, x, gy - 2, 34, 8, active ? '#ff6a4a' : '#ffd166', 0.12 * strong);
    for (var i = 0; i < 6; i++) {
      var off = Math.sin(t * (1.1 + i * 0.21) + i * 1.7) * 4;
      var w = 6 + (i % 3) * 3;
      var col = i % 3 === 0 ? '#ffe9b0' : (i % 3 === 1 ? '#ffb347' : '#e8d2a0');
      ctx.globalAlpha = (0.1 + 0.05 * i) * strong;
      ctx.fillStyle = active && i % 2 === 0 ? '#ff8a6a' : col;
      ctx.fillRect(R(x - 13 + i * 4 + off), topY + (i % 2) * 10, w, gy - topY - 2 - (i % 2) * 10);
    }
    for (var y = topY; y < gy; y += 7) {
      var wave = Math.sin((y + t * 40) * 0.13) * 4;
      ctx.globalAlpha = weak(0.3 + 0.2 * Math.sin(y * 0.2 + t * 3)) * strong;
      ctx.fillStyle = (active && (y / 7 | 0) % 3 === 0) ? '#ff8a7a' : '#fff3c4';
      ctx.fillRect(R(x - 10 + wave), R(y), 18, 2);
    }
    for (var e = 0; e < 8; e++) {
      var ph = (t * (16 + e * 4) + e * 17) % 90;
      ctx.globalAlpha = clamp(0.7 * (1 - ph / 90), 0, 1) * strong;
      ctx.fillStyle = active ? '#ffb347' : '#fff3c4';
      ctx.fillRect(R(x + Math.sin(t * 2.5 + e) * 11), R(gy - 8 - ph), 2, 2);
    }
    ctx.restore();
    function weak(v) { return clamp(v, 0.05, 0.55); }
  };

  Renderer.prototype.drawCorpse = function (ctx, corpse, t) {
    if (!corpse || !(corpse.souls > 0)) return;
    var x = corpse.x;
    var gy = AV.CONFIG.world.groundY;
    ellipse(ctx, x, gy - 4, 26, 8, '#7df9ff', 0.1);
    // 余火堆
    poly(ctx, [[x - 12, gy], [x - 7, gy - 6], [x + 7, gy - 6], [x + 12, gy]], '#181a28');
    for (var i = 0; i < 7; i++) {
      var bx = x - 9 + i * 3;
      var by = gy - 4 - Math.abs(Math.sin(t * 2.2 + i * 1.3)) * 9 - (i % 3) * 2;
      ctx.globalAlpha = 0.65 + 0.3 * Math.sin(t * 4 + i);
      ctx.fillStyle = i % 3 === 0 ? '#ffd166' : (i % 2 ? '#7df9ff' : '#fff3c4');
      ctx.fillRect(R(bx), R(by), 2, 2 + (i % 3 === 0 ? 1 : 0));
    }
    ctx.globalAlpha = 0.8;
    rect(ctx, x - 1 + Math.sin(t * 2.6) * 2, gy - 40 - Math.abs(Math.sin(t * 1.9)) * 8, 2, 5, '#fff3c4');
    ctx.globalAlpha = 1;
    if (AV.PixelFont) {
      AV.PixelFont.draw(ctx, 'SOUL ' + corpse.souls, R(x), R(gy - 56 - Math.sin(t * 2.2) * 2), { color: '#ffd166', outline: '#1a1116', scale: 1, align: 'center' });
    }
  };

  Renderer.prototype.drawTelegraphs = function (ctx, game, t) {
    var i;
    // Boss 余烬雨落点
    for (i = 0; i < game.delayedAoes.length; i++) {
      var a = game.delayedAoes[i];
      var ratio = clamp(1 - a.delay / Math.max(0.05, a.total), 0, 1);
      var gy = AV.CONFIG.world.groundY;
      ctx.save();
      ellipse(ctx, a.x, gy, a.radius + 3, (a.radius + 3) * 0.34, '#ff3b4e', 0.08 + 0.14 * ratio);
      ring(ctx, a.x, gy, a.radius + 3, (a.radius + 3) * 0.34, '#ff5d5d', 0.45 + 0.5 * ratio, 2);
      ring(ctx, a.x, gy, Math.max(4, a.radius * (1 - ratio * 0.78)), Math.max(2, a.radius * (1 - ratio * 0.78) * 0.34), '#ffd166', 0.5 + 0.4 * ratio, 1);
      // 垂直落点警示线
      ctx.globalAlpha = 0.12 + 0.2 * ratio;
      ctx.fillStyle = '#ff5d5a';
      ctx.fillRect(R(a.x - 1), R(gy - 140), 2, 138);
      ctx.restore();
    }
    // 敌人攻击预警：震地 / 突进
    var list = game.enemies.list;
    for (i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.dead || !e.attack) continue;
      var atk = e.attack;
      var hits = atk.hits;
      if (!hits || !hits.length) continue;
      var h = hits[0];
      var gy2 = AV.CONFIG.world.groundY;
      if (atk.kind === 'slam') {
        var t0 = h.at - 0.44;
        if (atk.t >= t0 && atk.t < h.at) {
          var r = (h.radius || 112) * (e.phase >= 2 ? 1.12 : 1);
          var pr = clamp((atk.t - t0) / 0.44, 0, 1);
          ctx.save();
          ellipse(ctx, e.x, gy2, r, r * 0.32, '#ff3b4e', 0.07 + 0.13 * pr);
          ring(ctx, e.x, gy2, r, r * 0.32, '#ff5d5d', 0.4 + 0.55 * pr, 2);
          ring(ctx, e.x, gy2, Math.max(4, r * (1 - pr * 0.8)), Math.max(2, r * (1 - pr * 0.8) * 0.32), '#ffd166', 0.55 + 0.3 * pr, 2);
          ctx.restore();
        }
      } else if (atk.kind === 'lunge') {
        var lw = 0.5;
        if (atk.t >= h.at - lw && atk.t < h.at) {
          var lpr = clamp((atk.t - (h.at - lw)) / lw, 0, 1);
          var endX = e.x + e.facing * ((h.dashSpeed || 240) * (h.active || 0.25) + (h.range || 44));
          ctx.save();
          ctx.globalAlpha = 0.25 + 0.45 * lpr;
          ctx.fillStyle = '#ff3b4e';
          var x1 = Math.min(e.x, endX), x2 = Math.max(e.x, endX);
          ctx.fillRect(R(x1), R(gy2 - 3), R(x2 - x1), 3);
          ctx.fillStyle = '#ffb347';
          for (var xx = x1; xx < x2; xx += 14) ctx.fillRect(R(xx + ((t * 60) % 14)), R(gy2 - 2), 6, 1);
          ctx.restore();
        }
      }
    }
  };

  /* =====================================================================
   * 角色 / 投射物 / HUD 小条
   * ===================================================================== */
  Renderer.prototype.drawPlayerEntity = function (ctx, game, t) {
    var p = game.player;
    var gy = AV.CONFIG.world.groundY;
    // 影子
    ellipse(ctx, p.x, gy, p.state === 'dodge' ? 15 : 12, 4, '#05050a', 0.5);
    // 复活无敌光环
    if (p.reviveInvuln > 0) {
      var a = 0.45 + 0.25 * Math.sin(t * 14);
      ellipse(ctx, p.x, p.y - 24, 24, 30, '#ffd166', 0.1 * a + 0.05);
      ring(ctx, p.x, p.y - 2, 20 + Math.sin(t * 9) * 2, 6, '#ffd166', a, 1);
      ring(ctx, p.x, p.y - 24, 20, 28, '#fff3c4', a * 0.6, 1);
    }
    if (p.perfectBuffTimer > 0) {
      ellipse(ctx, p.x, p.y - 20, 22, 28, '#66e6ff', 0.06);
    }
    if (AV.PixelArt) AV.PixelArt.drawPlayer(ctx, p.getDrawPose(), {});
  };

  Renderer.prototype.drawEnemyEntity = function (ctx, en, game, t) {
    if (!AV.PixelArt) return;
    var gy = AV.CONFIG.world.groundY;
    if (en.isBoss) {
      if (en.dead) {
        if (en.deathT > 3.6) return;
        if (game.progress.bossDefeated && !game.bossActive && en.deathT <= 0.01) return;
        AV.PixelArt.drawEnemy(ctx, en, {});
        return;
      }
      // Boss 气场与影子
      ellipse(ctx, en.x, gy, 27, 7, '#05050a', 0.55);
      if (en.phase >= 2) {
        ellipse(ctx, en.x, en.y - 34, 40, 44, '#ff3b4e', 0.07 + 0.03 * Math.sin(t * 5));
      }
      ellipse(ctx, en.x, en.y - 34, 36, 42, '#ff8a3d', 0.04);
      if (en.hitFlash > 0) AV.PixelArt.drawEnemy(ctx, en, { flash: true });
      else AV.PixelArt.drawEnemy(ctx, en, {});
      return;
    }
    if (en.dead) {
      if (en.type === 'sentinel') return;
      if (en.deathT > 1.8) return;
      AV.PixelArt.drawEnemy(ctx, en, {});
      return;
    }
    ellipse(ctx, en.x, gy, en.def.bodyHalf + 4, 4, '#05050a', 0.48);
    if (en.type === 'sentinel') {
      var rage = en.hp / en.maxHp <= 0.5;
      ellipse(ctx, en.x, en.y - 22, 26, 30, rage ? '#e5484d' : '#ffb347', ragoAlpha(rage, t));
    }
    if (en.hitFlash > 0) AV.PixelArt.drawEnemy(ctx, en, { flash: true });
    else AV.PixelArt.drawEnemy(ctx, en, {});
    function ragoAlpha(r, tt) { return r ? 0.07 + 0.025 * Math.sin(tt * 6) : 0.025; }
  };

  Renderer.prototype.drawEnemyBars = function (ctx, en) {
    if (en.dead || en.isBoss) return;
    if (!en.aggro && en.hp >= en.maxHp && !en.isElite) return;
    var w = en.isElite ? 46 : 26;
    var h = en.isElite ? 4 : 2;
    var bx = R(en.x - w / 2);
    var by = R(en.y - (en.def.height || 34) - 12);
    rect(ctx, bx - 1, by - 1, w + 2, h + 2, '#0b0a12');
    rect(ctx, bx, by, w, h, '#3a1620');
    var ratio = clamp(en.hp / en.maxHp, 0, 1);
    rect(ctx, bx, by, Math.max(1, w * ratio), h, en.isElite ? '#ff8a3d' : '#e5484d');
    if (en.isElite) {
      rect(ctx, bx, by, w, 1, '#ffd166', 0.8);
      rect(ctx, bx - 3, by - 2, 26, 1, '#0b0a12');
    }
  };

  Renderer.prototype.drawProjectiles = function (ctx, game, t) {
    for (var i = 0; i < game.projectiles.length; i++) {
      var p = game.projectiles[i];
      var dir = p.vx >= 0 ? 1 : -1;
      // 拖尾
      for (var k = 5; k >= 1; k--) {
        ctx.globalAlpha = 0.05 * (6 - k);
        ctx.fillStyle = p.color;
        var tx = p.x - dir * k * (p.radius + 2.2);
        var ty = p.y + Math.sin(t * 20 + k) * 1.2;
        ctx.fillRect(R(tx - p.radius * 0.6), R(ty - 1), R(p.radius * 1.2), 2);
      }
      ctx.globalAlpha = 1;
      ellipse(ctx, p.x, p.y, p.radius + 8, p.radius + 8, p.color, 0.12);
      ellipse(ctx, p.x, p.y, p.radius + 3, p.radius + 3, p.color, 0.35);
      rect(ctx, p.x - p.radius, p.y - p.radius + 1, p.radius * 2, p.radius * 2 - 2, p.color);
      rect(ctx, p.x - p.radius + 2, p.y - p.radius + 2, p.radius * 2 - 4, p.radius * 2 - 4, '#fff3c4');
      if (p.reflected) {
        rect(ctx, p.x - p.radius - 4, p.y - 1, 2, 2, '#7df9ff');
        rect(ctx, p.x + p.radius + 2, p.y - 1, 2, 2, '#7df9ff');
      } else {
        var fl = Math.sin(t * 22 + i) > 0 ? 1 : 0;
        rect(ctx, p.x - 1 + (fl ? 2 : -2), p.y - p.radius - 4, 2, 3, '#ffd166');
      }
    }
    ctx.globalAlpha = 1;
  };

  /* =====================================================================
   * 游戏世界渲染
   * ===================================================================== */
  Renderer.prototype.drawGame = function (ctx, game, t) {
    var W = this.lowW;
    var camX = Math.round(game.camX);
    var viewL = camX - 30, viewR = camX + W + 30;
    this.drawBackdrop(ctx, game, t, W);

    ctx.save();
    var cx = W / 2, cy = 135;
    ctx.translate(cx + game.shakeX, cy + game.shakeY);
    ctx.scale(game.zoom, game.zoom);
    ctx.translate(-cx, -cy);
    ctx.translate(-camX, 0);

    var gy = (game.world && game.world.groundY) || AV.CONFIG.world.groundY;
    this.drawFloor(ctx, game, t, viewL, viewR);
    this.drawProps(ctx, game, t, viewL, viewR);
    this.drawFogGate(ctx, game, t);

    // 祭坛、碑文、余火堆
    var cps = game.world.checkpoints;
    for (var c = 0; c < cps.length; c++) {
      var cp = cps[c];
      if (cp.x < viewL - 50 || cp.x > viewR + 50) continue;
      this.drawBonfire(ctx, cp.x, gy, t, cp.index === game.progress.checkpointIndex, c * 1.7 + 1);
    }
    for (var l = 0; l < game.world.lore.length; l++) {
      var lore = game.world.lore[l];
      if (lore.x < viewL - 30 || lore.x > viewR + 30) continue;
      this.drawLoreStone(ctx, lore.x, gy, t, game.progress.lore.indexOf(lore.id) >= 0);
    }
    this.drawCorpse(ctx, game.progress.corpse, t);

    // 地面贴花与残影
    if (game.fx && game.fx.renderBack) game.fx.renderBack(ctx);
    this.drawTelegraphs(ctx, game, t);

    // 实体（按 x 排序，玩家最后画）
    var list = game.enemies.list.slice().sort(function (a, b) { return a.x - b.x; });
    for (var i = 0; i < list.length; i++) {
      var en = list[i];
      if (en.x < viewL - 60 || en.x > viewR + 60) continue;
      this.drawEnemyEntity(ctx, en, game, t);
      this.drawEnemyBars(ctx, en);
    }
    this.drawPlayerEntity(ctx, game, t);
    this.drawProjectiles(ctx, game, t);

    // 前景飘字/刀光/粒子
    if (game.fx && game.fx.render) game.fx.render(ctx);
    ctx.restore();

    // 屏幕闪白/闪红
    if (game.flash) {
      var k = 1 - clamp(game.flash.t / game.flash.dur, 0, 1);
      ctx.save();
      ctx.globalAlpha = clamp(game.flash.alpha * k, 0, 1);
      ctx.fillStyle = game.flash.color;
      ctx.fillRect(0, 0, W, this.lowH);
      ctx.restore();
    }
    // 轻微底部/顶部按压暗角（低分辨率层）
    ctx.save();
    var vg = ctx.createLinearGradient(0, 0, 0, this.lowH);
    vg.addColorStop(0, 'rgba(4,4,10,0.35)');
    vg.addColorStop(0.18, 'rgba(4,4,10,0)');
    vg.addColorStop(0.82, 'rgba(4,4,10,0)');
    vg.addColorStop(1, 'rgba(4,4,10,0.5)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, this.lowH);
    ctx.restore();
  };

  /* =====================================================================
   * 入口
   * ===================================================================== */
  Renderer.prototype.render = function (game, app, timeSec) {
    var ctx = this.lowCtx;
    var W = this.lowW, H = this.lowH;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if (!app || app.scene === 'title') {
      this.drawTitle(ctx, timeSec || 0);
    } else {
      this.drawGame(ctx, game, timeSec || 0);
    }
    var d = this.ctx;
    d.setTransform(1, 0, 0, 1, 0, 0);
    d.globalAlpha = 1;
    d.imageSmoothingEnabled = false;
    d.drawImage(this.low, 0, 0, W, H, 0, 0, this.canvas.width, this.canvas.height);
  };

  AV.Renderer = Renderer;
  if (typeof module !== 'undefined' && module.exports) module.exports = Renderer;
})(typeof window !== 'undefined' ? window : globalThis);
