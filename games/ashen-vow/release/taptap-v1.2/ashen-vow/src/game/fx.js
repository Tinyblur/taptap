/*!
 * AV.FXSystem — 《余火誓约 EMBER VOW》低分辨率像素战斗特效系统
 *
 * 约定：
 *  - 所有坐标均为低分辨率世界坐标（1 单位 = 1 像素，原点 = 画布左上角，调用方已做相机变换）。
 *  - 主控调用顺序：fx.renderBack(ctx) → 画角色/敌人 → fx.render(ctx) → 画塔/雾等。
 *  - 经典脚本 IIFE，挂载 globalThis.AV.FXSystem；浏览器 classic script 与 Node require 均可用。
 *  - 不依赖 DOM / 外部图片 / 网络 / 其他模块（飘字渲染时若 AV.PixelFont 不存在则安全跳过）。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  var TAU = Math.PI * 2;
  // 非有限 dt（Infinity）按极长步长处理：所有有限寿命特效都会正常过期，且不产生 Infinity/NaN 运算
  var HUGE_DT = 1e9;

  // 各类对象数量上限（防止调用方异常刷屏导致内存无限增长；远高于正常战斗用量）
  var MAX_SLASHES = 96;
  var MAX_SHOCKWAVES = 64;
  var MAX_PILLARS = 32;
  var MAX_METEORS = 32;
  var MAX_DECALS = 48;
  var MAX_TEXTS = 96;
  var MAX_AFTERIMAGES = 32;        // 残影上限（支持连续 5–10 个，超出淘汰最旧）

  // 陨火落地后的小爆闪寿命（rem 扣减用）
  var METEOR_BURST_LIFE = 0.3;

  // ---------------------------------------------------------------------------
  // 刀光预设（颜色按“外→内”排列；start/end 为 facing=1 时弧度，facing=-1 时按 π-θ 水平镜像）
  // 角度约定：0 = 右，π/2 = 下；facing=1 默认从后上方(-2.35)顺时针扫到前下方(+0.55)。
  // ---------------------------------------------------------------------------
  var SLASH_STYLES = {
    light: {
      radius: 40, life: 0.15, width: 3, layers: 3,
      colors: ['#ff8a3d', '#ffd166', '#fff8e0'],
      start: -2.35, end: 0.55, sparks: 0
    },
    light3: {
      radius: 50, life: 0.17, width: 3, layers: 3,
      colors: ['#ff8a3d', '#ffd166', '#fff8e0'],
      start: -2.35, end: 0.55, sparks: 2
    },
    heavy: {
      radius: 56, life: 0.2, width: 8, layers: 4,
      colors: ['#ff9a3c', '#ffd166', '#fff3c4', '#ffffff'],
      start: -2.5, end: 0.7, sparks: 5, flash: 7,
      residual: {
        delay: 0.03, radius: 6, widthMul: 0.5, layers: 2,
        colors: ['#ffd166', '#fff8e0'], lead: 0.16, lifeMul: 0.8, alpha: 0.6
      }
    },
    skill_ember: {
      radius: 62, life: 0.3, width: 11, layers: 5,
      colors: ['#b3121f', '#e5484d', '#ff6a2a', '#ffb347', '#ffd166'],
      start: -2.65, end: 0.85, sparks: 12, embers: 8, flash: 9
    },
    skill_shadow: {
      radius: 64, life: 0.24, width: 3, layers: 3,
      colors: ['#5b3bd6', '#9b6bff', '#66e6ff'],
      start: -2.45, end: 0.6, sparks: 5, flash: 5,
      echoes: [
        {
          delay: 0.022, radius: -9, startDelta: 0.12, endDelta: 0.2, lifeMul: 0.86,
          widthMul: 1, layers: 2, colors: ['#9b6bff', '#66e6ff'], alpha: 0.85
        },
        {
          delay: 0.04, radius: 8, startDelta: 0.34, endDelta: 0.12, lifeMul: 0.72,
          widthMul: 0.8, layers: 2, colors: ['#5b3bd6', '#9b6bff'], alpha: 0.7
        }
      ]
    },
    skill_skyfall: {
      radius: 92, life: 0.42, width: 15, layers: 5,
      colors: ['#ffb347', '#ffd166', '#fff3c4', '#ffffff', '#ffffff'],
      start: -2.95, end: 1.05, sparks: 16, embers: 10, flash: 16
    },
    skill_finale: {
      radius: 84, life: 0.36, width: 13, layers: 5,
      colors: ['#e5484d', '#ff5a2a', '#ffb347', '#fff3c4', '#ffffff'],
      start: -2.85, end: 0.95, sparks: 12, embers: 8, flash: 12,
      residual: {
        delay: 0.045, radius: 9, widthMul: 0.45, layers: 2,
        colors: ['#e5484d', '#ffd166'], lead: 0.2, lifeMul: 0.8, alpha: 0.6
      }
    },
    boss: {
      radius: 80, life: 0.4, width: 9, layers: 4,
      colors: ['#3d0a14', '#7a1020', '#c81e32', '#ff6a2a'],
      start: -2.6, end: 0.8, sparks: 6, flash: 7
    }
  };

  // v1.1 追加预设（不改变既有预设默认值，避免破坏既有单测）
  SLASH_STYLES.light1 = {
    radius: 40, life: 0.15, width: 3, layers: 3,
    colors: ['#ff8a3d', '#ffd166', '#fff8e0'], start: -2.35, end: 0.55, sparks: 0
  };
  SLASH_STYLES.light2 = {
    radius: 44, life: 0.16, width: 3, layers: 3,
    colors: ['#ff8a3d', '#ffd166', '#fff3c4'], start: -2.45, end: 0.65, sparks: 2
  };
  SLASH_STYLES.skill_whirl = {
    radius: 74, life: 0.34, width: 12, layers: 4,
    colors: ['#7a1020', '#b3121f', '#ff5a3c', '#ff8a3d'], start: 0, end: Math.PI * 2, sparks: 12, embers: 8, flash: 8
  };
  SLASH_STYLES.skill_lance = {
    radius: 108, life: 0.26, width: 12, layers: 4,
    colors: ['#ff8a3d', '#ffb347', '#fff0b3', '#ffffff'], start: -0.5, end: 0.5, sparks: 10, flash: 8
  };

  // ---------------------------------------------------------------------------
  // 小工具
  // ---------------------------------------------------------------------------
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function isNum(v) {
    return typeof v === 'number' && isFinite(v);
  }

  // '#rgb' / '#rrggbb' → [r,g,b]；不可解析返回 null
  function parseHexColor(str) {
    if (typeof str !== 'string' || str.charAt(0) !== '#') return null;
    var h = str.slice(1);
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    if (h.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  function hex2(n) {
    var v = n < 0 ? 0 : (n > 255 ? 255 : Math.round(n));
    return (v < 16 ? '0' : '') + v.toString(16);
  }

  // 两个 rgb 数组按 t（0→a，1→b）混色，返回 '#rrggbb'
  function mixColor(a, b, t) {
    return '#' + hex2(a[0] + (b[0] - a[0]) * t) + hex2(a[1] + (b[1] - a[1]) * t) + hex2(a[2] + (b[2] - a[2]) * t);
  }

  // 椭圆路径：优先 ctx.ellipse；不存在时退化为 translate+scale+arc（只改路径，不残留变换）
  function ellipsePath(ctx, x, y, rx, ry) {
    if (typeof ctx.ellipse === 'function') {
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    } else {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, ry / rx);
      ctx.arc(0, 0, rx, 0, TAU);
      ctx.restore();
    }
  }

  // 推进带 delay/life 的简单对象；delay 消耗完的那一帧剩余时间继续作用在 life 上
  function ageArray(arr, dt) {
    for (var i = arr.length - 1; i >= 0; i--) {
      var o = arr[i];
      var d = dt;
      if (o.delay > 0) {
        o.delay -= d;
        if (o.delay > 0) continue;
        d = -o.delay;
        o.delay = 0;
      }
      o.life -= d;
      if (!(o.life > 0)) arr.splice(i, 1);
    }
  }

  // ---------------------------------------------------------------------------
  // 构造 / 基础
  // ---------------------------------------------------------------------------
  function FXSystem(options) {
    options = options || {};
    this.width = isNum(options.width) && options.width > 0 ? options.width : 584;
    this.height = isNum(options.height) && options.height > 0 ? options.height : 270;
    var mp = options.maxParticles !== undefined && options.maxParticles !== null
      ? Math.floor(Number(options.maxParticles)) : 480;
    if (!(mp >= 0)) mp = 0;
    this.maxParticles = mp;

    this.particles = [];
    this.slashes = [];
    this.texts = [];
    this.afterimages = [];
    this.shockwaves = [];
    this.pillars = [];
    this.decals = [];
    this.meteors = [];
    this.beams = [];
    this.quality = 1;

    this._time = 0;
    this._seed = options.seed !== undefined && options.seed !== null
      ? (options.seed >>> 0)
      : ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);
    this._rng = mulberry32(this._seed);
  }

  FXSystem.prototype.resize = function (w, h) {
    if (isNum(w) && w > 0) this.width = w;
    if (isNum(h) && h > 0) this.height = h;
    return this;
  };

  FXSystem.prototype.clear = function () {
    this.particles.length = 0;
    this.slashes.length = 0;
    this.texts.length = 0;
    this.afterimages.length = 0;
    this.shockwaves.length = 0;
    this.pillars.length = 0;
    this.decals.length = 0;
    this.meteors.length = 0;
    this.beams.length = 0;
    return this;
  };

  // 重置内部随机数种子（可选；同一 seed 的生成序列可复现）
  FXSystem.prototype.seed = function (n) {
    this._seed = (Number(n) || 0) >>> 0;
    this._rng = mulberry32(this._seed);
    return this;
  };

  FXSystem.prototype.getCounts = function () {
    return {
      particles: this.particles.length,
      slashes: this.slashes.length,
      texts: this.texts.length,
      afterimages: this.afterimages.length,
      shockwaves: this.shockwaves.length,
      pillars: this.pillars.length,
      decals: this.decals.length,
      meteors: this.meteors.length,
      beams: this.beams.length,
      totalParticles: this.particles.length,
      total: this.particles.length + this.slashes.length + this.texts.length +
        this.afterimages.length + this.shockwaves.length + this.pillars.length +
        this.decals.length + this.meteors.length + this.beams.length
    };
  };

  FXSystem.prototype._range = function (a, b) {
    return a + (b - a) * this._rng();
  };

  // 加入粒子池：硬上限 maxParticles，满时淘汰最旧（shift）
  FXSystem.prototype._addParticle = function (p) {
    if (this.maxParticles <= 0) return null;
    var list = this.particles;
    while (list.length >= this.maxParticles) list.shift();
    list.push(p);
    return p;
  };

  // ---------------------------------------------------------------------------
  // update(dt)：推进所有计时器 / 粒子物理 / 陨火落地；大 dt 也能全部过期
  // ---------------------------------------------------------------------------
  FXSystem.prototype.update = function (dt) {
    if (typeof dt !== 'number' || !(dt > 0)) return; // 0 / 负数 / NaN 均安全忽略
    if (dt === Infinity) dt = HUGE_DT;               // 非有限 dt 视为极长时间，全部过期

    this._time += dt;

    var i, d, o, p, arr, t;
    var impacts = null;

    // 1) 陨火：延迟后下落，life 用尽即落地（记录落地时刻之后剩余的 dt）
    arr = this.meteors;
    for (i = arr.length - 1; i >= 0; i--) {
      o = arr[i];
      d = dt;
      if (o.delay > 0) {
        o.delay -= d;
        if (o.delay > 0) continue;
        d = -o.delay;
        o.delay = 0;
      }
      if (!(o.life > d)) {
        var rem = d - (o.life > 0 ? o.life : 0);
        arr.splice(i, 1);
        if (!impacts) impacts = [];
        impacts.push({ x: o.x, y: o.y, color: o.color, rem: rem, radius: o.radius, colors: o.colors });
      } else {
        o.life -= d;
      }
    }

    // 2) 简单计时对象
    ageArray(this.afterimages, dt);
    ageArray(this.slashes, dt);
    ageArray(this.shockwaves, dt);
    ageArray(this.pillars, dt);
    ageArray(this.decals, dt);
    ageArray(this.beams, dt);

    // 3) 飘字：从原始出生点 + 位移计算位置
    arr = this.texts;
    for (i = arr.length - 1; i >= 0; i--) {
      o = arr[i];
      d = dt;
      if (o.delay > 0) {
        o.delay -= d;
        if (o.delay > 0) continue;
        d = -o.delay;
        o.delay = 0;
      }
      o.life -= d;
      if (!(o.life > 0)) {
        arr.splice(i, 1);
        continue;
      }
      if (d > 0) {
        o.age += d;
        o.x = o.baseX + o.vx * o.age;
        o.y = o.baseY + o.vy * o.age + 0.5 * o.gravity * o.age * o.age;
      }
    }

    // 4) 粒子
    arr = this.particles;
    for (i = arr.length - 1; i >= 0; i--) {
      p = arr[i];
      d = dt;
      if (p.delay > 0) {
        p.delay -= d;
        if (p.delay > 0) continue;
        d = -p.delay;
        p.delay = 0;
      }
      if (!(d > 0)) continue;
      p.life -= d;
      if (!(p.life > 0)) {
        arr.splice(i, 1);
        continue;
      }
      if (p.home) {
        // 追踪魂火：外抛位移逐渐收回，沿二次加速曲线汇聚到目标点
        t = 1 - p.life / p.maxLife;
        var e = t * t;
        var k = (1 - t) * (1 - t);
        p.x = p.hsx + (p.hx - p.hsx) * e + p.hox * k;
        p.y = p.hsy + (p.hy - p.hsy) * e + p.hoy * k;
      } else {
        if (p.gravity) p.vy += p.gravity * d;
        if (p.drag) {
          var f = 1 / (1 + p.drag * d);
          p.vx *= f;
          p.vy *= f;
        }
        p.x += p.vx * d;
        p.y += p.vy * d;
      }
    }

    // 5) 陨火落地的小爆闪：新生成的对象扣除落地后已经流逝的 rem，避免 update(5) 留残影
    if (impacts) {
      for (i = 0; i < impacts.length; i++) this._spawnMeteorImpact(impacts[i]);
    }
  };

  // ---------------------------------------------------------------------------
  // 生成方法
  // ---------------------------------------------------------------------------

  // 1. 命中火花
  FXSystem.prototype.spawnHitSpark = function (x, y, dir, opts) {
    opts = opts || {};
    if (dir === undefined || dir === null || dir !== dir) dir = 1;
    var facing = dir >= 0 ? 1 : -1;
    var color = opts.color || '#ffd166';
    var heavy = !!opts.heavy;
    var crit = !!opts.crit;

    var base = opts.count !== undefined && opts.count !== null
      ? Math.max(0, Math.floor(opts.count))
      : (heavy ? 16 : 8 + Math.floor(this._rng() * 3)); // 普通 8–10，heavy 16
    var sparkCount = base + (crit ? 6 : 0);
    var coreCount = crit ? 4 : (heavy ? 4 : 2 + Math.floor(this._rng() * 3)); // 2–4 个核心闪点
    var baseAngle = facing > 0 ? 0 : Math.PI;

    var i, a, sp, life;
    for (i = 0; i < sparkCount; i++) {
      a = baseAngle + this._range(-1.0, 1.0); // ±57° 扇形
      sp = this._range(heavy ? 130 : 90, heavy ? 300 : 215);
      if (crit) sp *= 1.15;
      life = this._range(0.12, 0.35);
      this._addParticle({
        kind: 'spark',
        x: x + this._range(-2, 2), y: y + this._range(-2, 2),
        vx: Math.cos(a) * sp + facing * 12,
        vy: Math.sin(a) * sp - 12,
        life: life, maxLife: life, delay: 0,
        size: heavy ? 2 : (this._rng() < 0.35 ? 2 : 1),
        colors: ['#ffffff', '#fff3c4', color, '#ff8a3d', '#e5484d'],
        gravity: 70, drag: 2.2, alpha: 1
      });
    }
    for (i = 0; i < coreCount; i++) {
      life = this._range(0.12, 0.2);
      this._addParticle({
        kind: 'core',
        x: x + this._range(-5, 5), y: y + this._range(-6, 4),
        vx: this._range(-24, 24), vy: this._range(-30, 8),
        life: life, maxLife: life, delay: 0,
        size: (heavy ? 6 : 4) + Math.floor(this._rng() * 4),
        colors: ['#ffffff', '#fff3c4', color],
        gravity: 0, drag: 0, alpha: 1
      });
    }
    return sparkCount + coreCount;
  };

  // 2. 刀光弧
  FXSystem.prototype._addSlash = function (s) {
    if (this.slashes.length >= MAX_SLASHES) this.slashes.shift();
    this.slashes.push(s);
    return s;
  };

  FXSystem.prototype.setFxSkin = function (colors) {
    this.fxSkin = colors || null;
  };

  FXSystem.prototype.spawnSlash = function (x, y, opts) {
    opts = Object.assign({}, opts || {});
    var style = opts.style || 'light';
    // 特效皮肤：仅覆盖玩家刀光（light/技能），不改敌人预警与受击颜色
    if (this.fxSkin && (style.indexOf('light') === 0 || style === 'heavy' || style.indexOf('skill_') === 0) && !opts.keepColor) {
      if (!opts.color) opts.color = (style === 'light2' || style === 'skill_whirl' || style === 'skill_finale') ? (this.fxSkin.slash2 || this.fxSkin.slash) : this.fxSkin.slash;
      if (!opts.innerColor) opts.innerColor = this.fxSkin.core || '#fff3c4';
    }
    var pre = SLASH_STYLES[style] || SLASH_STYLES.light;
    var facing = (opts.facing !== undefined && opts.facing !== null && opts.facing < 0) ? -1 : 1;
    var radius = opts.radius !== undefined && opts.radius !== null ? opts.radius : pre.radius;
    var life = opts.life !== undefined && opts.life !== null ? opts.life : pre.life;
    var width = opts.width !== undefined && opts.width !== null ? opts.width : pre.width;
    var tilt = opts.tilt || 0;

    // 默认从角色后上方扫到前下方；facing=-1 时水平镜像（θ → π-θ）
    var rawStart = opts.startAngle !== undefined && opts.startAngle !== null ? opts.startAngle : pre.start;
    var rawEnd = opts.endAngle !== undefined && opts.endAngle !== null ? opts.endAngle : pre.end;
    var a0 = (facing < 0 ? Math.PI - rawStart : rawStart) + tilt;
    var a1 = (facing < 0 ? Math.PI - rawEnd : rawEnd) + tilt;

    // 配色：预设为「外暗 → 内亮」；opts.color 提供主色时按主色合成同色系渐变（外暗 → 主色 → 内亮），
    // 保证调用方传 color / innerColor 后仍满足“中心亮、边缘暗”。非 hex 颜色回退为只替换外层。
    var baseColors = pre.colors.slice();
    var nBase = baseColors.length;
    if (opts.color) {
      var baseRgb = parseHexColor(opts.color);
      if (baseRgb) {
        var darkRgb = [baseRgb[0] * 0.42, baseRgb[1] * 0.42, baseRgb[2] * 0.42];
        var whiteRgb = [255, 255, 255];
        for (var ci = 0; ci < nBase; ci++) {
          if (ci === nBase - 1) {
            // 最内层：innerColor 优先，否则主色向白色提亮
            baseColors[ci] = opts.innerColor || mixColor(baseRgb, whiteRgb, 0.72);
          } else if (nBase === 1) {
            baseColors[ci] = opts.color;
          } else if (nBase === 2) {
            baseColors[ci] = mixColor(darkRgb, baseRgb, 0.6); // 只有两层时外层略暗于主色
          } else {
            // 外层(dark) → … → 次内层(主色本身)，线性提亮
            baseColors[ci] = mixColor(darkRgb, baseRgb, ci / (nBase - 2));
          }
        }
      } else {
        baseColors[0] = opts.color;
        if (opts.innerColor) baseColors[nBase - 1] = opts.innerColor;
      }
    } else if (opts.innerColor) {
      baseColors[nBase - 1] = opts.innerColor;
    }

    var layerCount = opts.layers !== undefined && opts.layers !== null
      ? Math.max(1, Math.min(6, Math.floor(opts.layers))) : pre.layers;
    var layerColors = [];
    for (var li = 0; li < layerCount; li++) {
      var idx = layerCount > 1
        ? Math.round(li * (baseColors.length - 1) / (layerCount - 1))
        : baseColors.length - 1;
      layerColors.push(baseColors[idx]);
    }

    var main = this._addSlash({
      x: x, y: y, facing: facing, style: style, radius: radius,
      startAngle: a0, endAngle: a1,
      life: life, maxLife: life, delay: 0,
      width: width, layers: layerCount, colors: layerColors, alpha: 1
    });

    // 延迟残弧（heavy / skill_finale）
    var res = pre.residual;
    if (res) {
      var rl = life * res.lifeMul;
      this._addSlash({
        x: x, y: y, facing: facing, style: style, radius: radius + res.radius,
        startAngle: a0 + res.lead, endAngle: a1 + res.lead * 0.6,
        life: rl, maxLife: rl, delay: res.delay,
        width: Math.max(2, Math.round(width * res.widthMul)),
        layers: res.layers, colors: res.colors.slice(), alpha: res.alpha
      });
    }

    // 错位交叉弧（skill_shadow）
    var echoes = pre.echoes;
    if (echoes) {
      for (var ei = 0; ei < echoes.length; ei++) {
        var ec = echoes[ei];
        var el = life * ec.lifeMul;
        this._addSlash({
          x: x, y: y, facing: facing, style: style,
          radius: Math.max(4, radius + ec.radius),
          startAngle: a0 + ec.startDelta, endAngle: a1 + ec.endDelta,
          life: el, maxLife: el, delay: ec.delay,
          width: Math.max(2, Math.round(width * ec.widthMul)),
          layers: ec.layers, colors: ec.colors.slice(), alpha: ec.alpha
        });
      }
    }

    // 刀光枢轴闪斑
    if (pre.flash) {
      var fl = 0.13;
      this._addParticle({
        kind: 'core', x: x, y: y, vx: 0, vy: 0,
        life: fl, maxLife: fl, delay: 0, size: pre.flash,
        colors: ['#ffffff', baseColors[baseColors.length - 1], baseColors[Math.max(0, baseColors.length - 2)]],
        gravity: 0, drag: 0, alpha: 1
      });
    }

    // 拖尾火星（沿弧线切向甩出，略微错开延迟形成拖尾）
    var sparks = pre.sparks || 0;
    if (sparks > 0) {
      var dirSign = a1 >= a0 ? 1 : -1;
      for (var si = 0; si < sparks; si++) {
        var sa = this._range(a0, a1);
        var sr = radius * this._range(0.82, 1.04);
        var sx = x + Math.cos(sa) * sr;
        var sy = y + Math.sin(sa) * sr;
        var tanX = -Math.sin(sa) * dirSign;
        var tanY = Math.cos(sa) * dirSign;
        var sp2 = this._range(40, 130);
        var sl = this._range(0.16, 0.34);
        this._addParticle({
          kind: 'spark', x: sx, y: sy,
          vx: Math.cos(sa) * this._range(20, 70) + tanX * sp2,
          vy: Math.sin(sa) * this._range(20, 70) + tanY * sp2 - 14,
          life: sl, maxLife: sl, delay: this._range(0, 0.07),
          size: this._rng() < 0.5 ? 2 : 1,
          colors: [
            baseColors[baseColors.length - 1],
            baseColors[Math.max(0, baseColors.length - 2)],
            baseColors[0], '#e5484d'
          ],
          gravity: 30, drag: 1.6, alpha: 1
        });
      }
    }

    // 技能余烬（飘散火星）
    var embers = pre.embers || 0;
    if (embers > 0) {
      var emCols = ['#ffd166', baseColors[Math.max(0, baseColors.length - 2)], baseColors[0], '#e5484d'];
      for (var mi = 0; mi < embers; mi++) {
        var ma = this._range(a0, a1);
        var mr = radius * this._range(0.7, 1.02);
        var ml = this._range(0.35, 0.7);
        this._addParticle({
          kind: 'ember',
          x: x + Math.cos(ma) * mr, y: y + Math.sin(ma) * mr,
          vx: this._range(-18, 18), vy: this._range(-58, -18),
          life: ml, maxLife: ml, delay: this._range(0, 0.12),
          size: this._rng() < 0.4 ? 2 : 1,
          colors: emCols, gravity: -22, drag: 0.6, alpha: 1
        });
      }
    }

    return main;
  };

  // 3. 残影
  FXSystem.prototype.spawnAfterimage = function (drawFn, opts) {
    if (typeof drawFn !== 'function') return null;
    opts = opts || {};
    var life = opts.life !== undefined && opts.life !== null ? opts.life : 0.22;
    var a = {
      drawFn: drawFn,
      tint: opts.tint || '#66e6ff',
      alpha: opts.alpha !== undefined && opts.alpha !== null ? opts.alpha : 0.55,
      delay: opts.delay !== undefined && opts.delay !== null ? opts.delay : 0,
      life: life,
      maxLife: life
    };
    while (this.afterimages.length >= MAX_AFTERIMAGES) this.afterimages.shift();
    this.afterimages.push(a);
    return a;
  };

  // 4. 余烬粒子
  FXSystem.prototype.spawnEmbers = function (x, y, count, opts) {
    opts = opts || {};
    if (count === undefined || count === null) count = 10;
    count = Math.max(0, Math.floor(count));
    var colors = (opts.colors && opts.colors.length ? opts.colors : ['#ffb347', '#ff7b3a', '#ffd166']).slice();
    var spread = opts.spread !== undefined && opts.spread !== null ? opts.spread : 26;
    var rise = opts.rise !== undefined && opts.rise !== null ? opts.rise : 42;
    var lifeOpt = opts.life !== undefined && opts.life !== null ? opts.life : 0.8;
    var sizeOpt = opts.size !== undefined && opts.size !== null ? opts.size : 2;
    var gravity = opts.gravity !== undefined && opts.gravity !== null ? opts.gravity : -18;
    var delayOpt = opts.delay !== undefined && opts.delay !== null ? opts.delay : 0;
    var added = 0;
    for (var i = 0; i < count; i++) {
      var life = Math.max(0.05, lifeOpt * this._range(0.65, 1.0));
      var size = Math.max(1, Math.round(sizeOpt));
      if (sizeOpt >= 2 && this._rng() < 0.35) size = size - 1;
      var p = this._addParticle({
        kind: 'ember',
        x: x + this._range(-spread * 0.6, spread * 0.6),
        y: y + this._range(-4, 4),
        vx: this._range(-spread, spread),
        vy: -rise * this._range(0.45, 1.05),
        life: life, maxLife: life,
        delay: delayOpt + this._range(0, 0.12),
        size: size,
        colors: colors,
        gravity: gravity,
        drag: 0.35,
        alpha: 1
      });
      if (p) added++;
    }
    return added;
  };

  // 5. 冲刺 / 落地尘
  FXSystem.prototype.spawnDust = function (x, y, dir, opts) {
    opts = opts || {};
    var facing = (dir !== undefined && dir !== null && dir < 0) ? -1 : 1;
    var count = opts.count !== undefined && opts.count !== null
      ? Math.max(0, Math.floor(opts.count))
      : 6 + Math.floor(this._rng() * 3);
    var colors = (opts.colors && opts.colors.length ? opts.colors : ['#d8cfc8', '#a79bb0', '#7a6b88']).slice();
    var spread = opts.spread !== undefined && opts.spread !== null ? opts.spread : 34;
    for (var i = 0; i < count; i++) {
      var life = this._range(0.25, 0.45);
      this._addParticle({
        kind: 'dust',
        x: x + this._range(-4, 4) - facing * this._range(0, 6),
        y: y + this._range(-10, 4),
        vx: -facing * this._range(spread * 0.35, spread * 1.6),
        vy: -this._range(2, 20),
        life: life, maxLife: life, delay: this._range(0, 0.04),
        size: 2 + Math.floor(this._rng() * 3),
        colors: colors,
        gravity: 26, drag: 1.4, alpha: 0.55
      });
    }
    return count;
  };

  // 6. 余火 / 魂吸收
  FXSystem.prototype.spawnSouls = function (x, y, count, opts) {
    opts = opts || {};
    if (count === undefined || count === null) count = 8;
    count = Math.max(0, Math.floor(count));
    var colors = (opts.colors && opts.colors.length ? opts.colors : ['#66e6ff', '#b8f4ff', '#fff3c4']).slice();
    var spread = opts.spread !== undefined && opts.spread !== null ? opts.spread : 20;
    var rise = opts.rise !== undefined && opts.rise !== null ? opts.rise : 30;
    var hasTarget = isNum(opts.targetX) && isNum(opts.targetY);
    var lifeOpt = opts.life !== undefined && opts.life !== null && opts.life > 0 ? opts.life : null;
    for (var i = 0; i < count; i++) {
      // 默认 0.5–0.8s；调用方传 life 时以该值附近（85%–100%）随机
      var life = lifeOpt !== null ? Math.max(0.05, lifeOpt * this._range(0.85, 1.0)) : this._range(0.5, 0.8);
      var size = this._rng() < 0.5 ? 1 : 2;
      if (hasTarget) {
        var sx = x + this._range(-spread, spread);
        var sy = y + this._range(-spread * 0.4, spread * 0.4);
        var oa = this._range(0, TAU);
        var om = this._range(spread * 0.8, spread * 1.8 + 8);
        this._addParticle({
          kind: 'soul', x: sx, y: sy, vx: 0, vy: 0,
          home: true,
          hsx: sx, hsy: sy, hx: opts.targetX, hy: opts.targetY,
          hox: Math.cos(oa) * om, hoy: Math.sin(oa) * om - rise * 0.5,
          life: life, maxLife: life, delay: this._range(0, 0.1),
          size: size, colors: colors, gravity: 0, drag: 0, alpha: 1
        });
      } else {
        this._addParticle({
          kind: 'soul',
          x: x + this._range(-spread, spread),
          y: y + this._range(-spread * 0.4, spread * 0.4),
          vx: this._range(-spread, spread) * 0.7,
          vy: -rise * this._range(0.5, 1.3),
          home: false,
          life: life, maxLife: life, delay: this._range(0, 0.1),
          size: size, colors: colors, gravity: -10, drag: 0.2, alpha: 1
        });
      }
    }
    return count;
  };

  // 7. 爆发
  FXSystem.prototype.spawnExplosion = function (x, y, opts) {
    opts = opts || {};
    var radius = opts.radius !== undefined && opts.radius !== null ? opts.radius : 56;
    var colors = (opts.colors && opts.colors.length
      ? opts.colors : ['#fff3c4', '#ffd166', '#ff8a3d', '#e5484d']).slice();
    var count = opts.count !== undefined && opts.count !== null ? Math.max(0, Math.floor(opts.count)) : 26;
    var ring = opts.ring !== false;
    var lifeOpt = opts.life !== undefined && opts.life !== null ? opts.life : 0.42;
    var scale = radius / 56;
    var lifeScale = Math.max(0.6, Math.min(1.2, lifeOpt / 0.42));
    var i, a, sp, sl;

    // 白金色核心闪斑（3 层）
    for (i = 0; i < 3; i++) {
      var cl = Math.max(0.05, this._range(0.1, 0.18) * lifeScale);
      this._addParticle({
        kind: 'core',
        x: x + this._range(-4, 4) * scale, y: y + this._range(-4, 4) * scale,
        vx: 0, vy: 0,
        life: cl, maxLife: cl, delay: 0,
        size: (10 + i * 5) * scale + Math.floor(this._rng() * 4),
        colors: ['#ffffff', colors[0], colors[1] || '#ffd166'],
        gravity: 0, drag: 0, alpha: 1
      });
    }

    // 向外放射的火花 / 碎片
    for (i = 0; i < count; i++) {
      a = (i / Math.max(1, count)) * TAU + this._range(-0.25, 0.25) + this._range(0, 0.3);
      sp = this._range(110, 300) * scale;
      sl = Math.max(0.08, this._range(0.25, 0.6) * lifeScale);
      var isShard = i % 3 === 0;
      this._addParticle({
        kind: isShard ? 'shard' : 'spark',
        x: x + Math.cos(a) * this._range(2, 8) * scale,
        y: y + Math.sin(a) * this._range(2, 8) * scale,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp * 0.85 - 12,
        life: sl, maxLife: sl, delay: 0,
        size: isShard ? 3 : 2,
        colors: colors,
        gravity: 160, drag: 2.0, alpha: 1
      });
    }

    // 余烬上升
    this.spawnEmbers(x, y, 8, {
      colors: [colors[2] || '#ff8a3d', colors[1] || '#ffd166', colors[3] || '#e5484d', '#ffb347'],
      spread: 44 * scale, rise: 48, life: 0.56, size: 2, gravity: -14, delay: 0
    });

    // 少量烟尘
    for (i = 0; i < 4; i++) {
      sl = this._range(0.45, 0.6) * lifeScale;
      this._addParticle({
        kind: 'smoke',
        x: x + this._range(-12, 12) * scale, y: y + this._range(-10, 4),
        vx: this._range(-22, 22), vy: -this._range(8, 26),
        life: sl, maxLife: sl, delay: 0,
        size: 5 + Math.floor(this._rng() * 5),
        colors: ['#3a2a30', '#241a20', '#161014'],
        gravity: -6, drag: 1.0, alpha: 0.38
      });
    }

    // 冲击环（椭圆压扁）
    if (ring) {
      this.spawnShockwave(x, y, {
        radius: radius * 1.25, life: 0.34, color: colors[1] || '#ffd166',
        width: 3, flattened: 0.35, fill: 0.12, delay: 0
      });
    }
    return count + 15;
  };

  // 8. 冲击环
  FXSystem.prototype.spawnShockwave = function (x, y, opts) {
    opts = opts || {};
    var life = opts.life !== undefined && opts.life !== null ? opts.life : 0.32;
    var w = {
      x: x, y: y,
      radius: opts.radius !== undefined && opts.radius !== null ? opts.radius : 90,
      life: life, maxLife: life,
      delay: opts.delay !== undefined && opts.delay !== null ? opts.delay : 0,
      color: opts.color || '#ffd166',
      width: opts.width !== undefined && opts.width !== null ? opts.width : 3,
      flattened: opts.flattened !== undefined && opts.flattened !== null ? opts.flattened : 0.35,
      fill: opts.fill !== undefined && opts.fill !== null ? opts.fill : 0.12
    };
    if (this.shockwaves.length >= MAX_SHOCKWAVES) this.shockwaves.shift();
    this.shockwaves.push(w);
    return w;
  };

  // 9. 火柱 / 光柱
  FXSystem.prototype.spawnPillar = function (x, y, opts) {
    opts = opts || {};
    var colors = (opts.colors && opts.colors.length ? opts.colors : ['#fff3c4', '#ffd166', '#ff7b3a']).slice();
    var life = opts.life !== undefined && opts.life !== null ? opts.life : 0.45;
    var ph = {
      x: x, y: y,
      height: opts.height !== undefined && opts.height !== null ? opts.height : 110,
      width: opts.width !== undefined && opts.width !== null ? opts.width : 26,
      life: life, maxLife: life,
      delay: opts.delay !== undefined && opts.delay !== null ? opts.delay : 0,
      colors: colors,
      seed: this._rng() * 100,
      embers: opts.embers !== undefined && opts.embers !== null ? opts.embers : 8
    };
    if (this.pillars.length >= MAX_PILLARS) this.pillars.shift();
    this.pillars.push(ph);

    var emberCount = Math.max(0, Math.floor(ph.embers));
    var riseBase = ph.height / 110;
    for (var i = 0; i < emberCount; i++) {
      var el = this._range(0.3, 0.6);
      this._addParticle({
        kind: 'ember',
        x: x + this._range(-ph.width * 0.45, ph.width * 0.45),
        y: y - this._range(0, ph.height * 0.35),
        vx: this._range(-10, 10),
        vy: this._range(-84, -36) * riseBase,
        life: el, maxLife: el,
        delay: ph.delay + this._range(0, 0.28),
        size: this._rng() < 0.45 ? 2 : 1,
        colors: [colors[0], colors[Math.min(1, colors.length - 1)], colors[colors.length - 1], '#e5484d'],
        gravity: -20, drag: 0.4, alpha: 1
      });
    }
    return ph;
  };

  // 10. 陨落余烬剑 / 火球
  FXSystem.prototype.spawnMeteor = function (x, y, opts) {
    opts = opts || {};
    var life = opts.life !== undefined && opts.life !== null ? opts.life : 0.22;
    var color = opts.color || '#ffd166';
    var m = {
      x: x, y: y,
      startX: opts.startX !== undefined && opts.startX !== null
        ? opts.startX : x + (opts.slant !== undefined && opts.slant !== null ? opts.slant : 18),
      startY: opts.startY !== undefined && opts.startY !== null ? opts.startY : y - 140,
      life: life, maxLife: life,
      delay: opts.delay !== undefined && opts.delay !== null ? opts.delay : 0,
      color: color,
      size: opts.size !== undefined && opts.size !== null ? opts.size : 6,
      radius: opts.radius !== undefined && opts.radius !== null ? opts.radius : 30,
      colors: ['#ffffff', '#fff3c4', color, '#ff8a3d', '#e5484d']
    };
    if (this.meteors.length >= MAX_METEORS) this.meteors.shift();
    this.meteors.push(m);
    return m;
  };

  // 落地小爆闪：新生成对象扣除 rem（落地后已流逝的时间）
  FXSystem.prototype._spawnMeteorImpact = function (imp) {
    var rem = imp.rem || 0;
    var color = imp.color || '#ffd166';
    var radius = imp.radius || 30;
    var colors = imp.colors || ['#ffffff', '#fff3c4', color, '#ff8a3d', '#e5484d'];
    var i, cl, sl, a, sp;
    for (i = 0; i < 2; i++) {
      cl = this._range(0.1, 0.16) - rem;
      if (cl > 0.01) {
        this._addParticle({
          kind: 'core', x: imp.x, y: imp.y, vx: 0, vy: 0,
          life: cl, maxLife: cl, delay: 0, size: i === 0 ? 11 : 6,
          colors: [colors[0], colors[1], color], gravity: 0, drag: 0, alpha: 1
        });
      }
    }
    for (i = 0; i < 8; i++) {
      a = (i / 8) * TAU + this._range(-0.2, 0.2);
      sp = this._range(70, 180) * (radius / 30);
      sl = this._range(0.14, METEOR_BURST_LIFE) - rem;
      if (sl > 0.01) {
        this._addParticle({
          kind: 'spark', x: imp.x, y: imp.y,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.8 - 14,
          life: sl, maxLife: sl, delay: 0, size: 2,
          colors: colors, gravity: 140, drag: 2, alpha: 1
        });
      }
    }
    var rlife = 0.2 - rem;
    if (rlife > 0.01) {
      this.spawnShockwave(imp.x, imp.y, {
        radius: radius, life: rlife, color: color,
        width: 3, flattened: 0.35, fill: 0.16, delay: 0
      });
    }
  };

  // 11. 地面焦痕
  FXSystem.prototype.spawnScorch = function (x, y, opts) {
    opts = opts || {};
    var life = opts.life !== undefined && opts.life !== null ? opts.life : 2.2;
    var radius = opts.radius !== undefined && opts.radius !== null ? opts.radius : 42;
    var cracks = [];
    var n = 4 + Math.floor(this._rng() * 2); // 4–5 道裂纹
    var i, a;
    for (i = 0; i < n; i++) {
      a = (i / n) * TAU + this._range(-0.4, 0.4);
      cracks.push({
        a: a,
        len: this._range(0.5, 0.95),
        bend: this._range(-0.5, 0.5),
        w: this._rng() < 0.4 ? 2 : 1
      });
    }
    var specks = [];
    for (i = 0; i < 6; i++) {
      specks.push({
        a: this._range(0, TAU),
        r: this._range(0.15, 0.85),
        ph: this._range(0, TAU),
        s: this._rng() < 0.5 ? 2 : 1
      });
    }
    var d = {
      x: x, y: y, radius: radius,
      life: life, maxLife: life,
      delay: opts.delay !== undefined && opts.delay !== null ? opts.delay : 0,
      color: opts.color || '#ff7b3a',
      flattened: opts.flattened !== undefined && opts.flattened !== null ? opts.flattened : 0.4,
      cracks: cracks,
      specks: specks,
      ringOnly: !!opts.ringOnly,
      innerRatio: opts.innerRatio !== undefined ? opts.innerRatio : 0.55,
      style: opts.style || null
    };
    if (this.decals.length >= MAX_DECALS) this.decals.shift();
    this.decals.push(d);
    return d;
  };

  // 12. 飘字
  FXSystem.prototype._spawnText = function (x, y, text, opts, isDamage) {
    opts = opts || {};
    var crit = isDamage && !!opts.crit;
    var scale = opts.scale !== undefined && opts.scale !== null ? opts.scale : (crit ? 2 : 1);
    var color = opts.color !== undefined && opts.color !== null ? opts.color : (crit ? '#ffd166' : '#ffe9b0');
    var life = opts.life !== undefined && opts.life !== null ? opts.life : 0.72;
    var vy = opts.vy !== undefined && opts.vy !== null ? opts.vy : (crit ? -48 : -26);
    var vx = opts.vx !== undefined && opts.vx !== null ? opts.vx : 0;
    var gravity = opts.gravity !== undefined && opts.gravity !== null ? opts.gravity : 40;
    var t = {
      x: x, y: y, baseX: x, baseY: y,
      text: text === null || text === undefined ? '' : String(text),
      kind: isDamage ? 'damage' : 'text',
      color: color,
      outline: opts.outline !== undefined && opts.outline !== null ? opts.outline : '#1a1116',
      outline2: opts.outline2 !== undefined && opts.outline2 !== null
        ? opts.outline2 : (crit ? '#fff3c4' : null), // 暴击：白色外圈 + 深色内圈（双描边）
      shadow: opts.shadow !== undefined && opts.shadow !== null ? opts.shadow : '#000000',
      scale: scale, crit: crit,
      life: life, maxLife: life,
      delay: opts.delay !== undefined && opts.delay !== null ? opts.delay : 0,
      vx: vx, vy: vy, gravity: gravity, age: 0
    };
    if (this.texts.length >= MAX_TEXTS) this.texts.shift();
    this.texts.push(t);
    return t;
  };

  FXSystem.prototype.spawnDamageText = function (x, y, text, opts) {
    return this._spawnText(x, y, text, opts, true);
  };

  FXSystem.prototype.spawnText = function (x, y, text, opts) {
    return this._spawnText(x, y, text, opts, false);
  };

  // 13. Boss 二阶段爆发（总粒子 ≤ 120）
  FXSystem.prototype.spawnBossBurst = function (x, y, opts) {
    opts = opts || {};
    var radius = opts.radius !== undefined && opts.radius !== null ? opts.radius : 110;

    // 暗红 / 金橙大冲击环
    this.spawnShockwave(x, y, {
      radius: radius, life: 0.5, color: '#e5484d', width: 5, flattened: 0.32, fill: 0.14, delay: 0
    });
    this.spawnShockwave(x, y, {
      radius: radius * 0.78, life: 0.42, color: '#ffb347', width: 4, flattened: 0.34, fill: 0.1, delay: 0.07
    });
    this.spawnShockwave(x, y, {
      radius: radius * 1.28, life: 0.56, color: '#ff7b3a', width: 2, flattened: 0.3, fill: 0.04, delay: 0.14
    });

    // 2–3 道火柱（中心 + 左右错位）；余烬由下面统一计入预算
    this.spawnPillar(x, y, {
      height: 150, width: 34, life: 0.6, delay: 0,
      colors: ['#fff3c4', '#ffd166', '#e5484d'], embers: 0
    });
    this.spawnPillar(x - 30, y + 2, {
      height: 112, width: 26, life: 0.52, delay: 0.06,
      colors: ['#ffd166', '#ff7b3a', '#a1122a'], embers: 0
    });
    this.spawnPillar(x + 32, y + 2, {
      height: 118, width: 26, life: 0.52, delay: 0.1,
      colors: ['#ffd166', '#ff7b3a', '#a1122a'], embers: 0
    });

    // 地面焦痕
    this.spawnScorch(x, y, { radius: radius * 0.7, life: 2.0, color: '#ff7b3a', delay: 0.15 });

    // 粒子预算（≤ 120）：44 余烬 + 34 碎屑 + 18 金火星 + 4 闪斑 + 5 烟尘 = 105
    this.spawnEmbers(x, y, 44, {
      colors: ['#ffd166', '#ff7b3a', '#ffb347', '#e5484d'], spread: 70, rise: 72,
      life: 0.95, size: 3, gravity: -24, delay: 0
    });
    this.spawnEmbers(x, y, 18, {
      colors: ['#fff3c4', '#ffd166', '#ffb347'], spread: 52, rise: 92,
      life: 0.8, size: 2, gravity: -30, delay: 0.04
    });

    var i, a, sp, sl;
    for (i = 0; i < 34; i++) {
      a = (i / 34) * TAU + this._range(-0.3, 0.3);
      sp = this._range(120, 360);
      sl = this._range(0.3, 0.62);
      this._addParticle({
        kind: i % 2 === 0 ? 'shard' : 'spark',
        x: x + Math.cos(a) * this._range(4, 24), y: y + Math.sin(a) * this._range(3, 16),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6 - this._range(20, 90),
        life: sl, maxLife: sl, delay: 0, size: i % 3 === 0 ? 3 : 2,
        colors: ['#fff3c4', '#ffd166', '#ff7b3a', '#e5484d', '#7a1020'],
        gravity: 200, drag: 1.2, alpha: 1
      });
    }
    for (i = 0; i < 4; i++) {
      sl = this._range(0.14, 0.22);
      this._addParticle({
        kind: 'core',
        x: x + this._range(-18, 18), y: y - this._range(6, 40),
        vx: 0, vy: 0, life: sl, maxLife: sl, delay: i * 0.03,
        size: 14 + i * 3,
        colors: ['#ffffff', '#fff3c4', '#e5484d'],
        gravity: 0, drag: 0, alpha: 1
      });
    }
    for (i = 0; i < 5; i++) {
      sl = this._range(0.5, 0.7);
      this._addParticle({
        kind: 'smoke',
        x: x + this._range(-40, 40), y: y + this._range(-12, 4),
        vx: this._range(-30, 30), vy: -this._range(10, 34),
        life: sl, maxLife: sl, delay: 0,
        size: 6 + Math.floor(this._rng() * 6),
        colors: ['#3a1a20', '#241218', '#160c10'],
        gravity: -6, drag: 1.0, alpha: 0.45
      });
    }
    return 105;
  };

  // 14. 复活重生（总粒子 ≤ 100）
  FXSystem.prototype.spawnReviveBurst = function (x, y, opts) {
    opts = opts || {};

    // 金白光柱（中心粗 + 两侧细）
    this.spawnPillar(x, y, {
      height: 150, width: 30, life: 0.7, delay: 0,
      colors: ['#ffffff', '#fff3c4', '#ffd166'], embers: 0
    });
    this.spawnPillar(x - 17, y + 1, {
      height: 100, width: 14, life: 0.6, delay: 0.06,
      colors: ['#fff3c4', '#ffd166', '#ffb347'], embers: 0
    });
    this.spawnPillar(x + 17, y + 1, {
      height: 104, width: 14, life: 0.6, delay: 0.1,
      colors: ['#fff3c4', '#ffd166', '#ffb347'], embers: 0
    });

    // 扩散光环（暖金 → 白金）
    this.spawnShockwave(x, y, {
      radius: 70, life: 0.5, color: '#fff3c4', width: 4, flattened: 0.3, fill: 0.16, delay: 0
    });
    this.spawnShockwave(x, y, {
      radius: 105, life: 0.55, color: '#ffd166', width: 3, flattened: 0.32, fill: 0.08, delay: 0.1
    });
    this.spawnShockwave(x, y, {
      radius: 140, life: 0.6, color: '#ffb347', width: 2, flattened: 0.3, fill: 0.04, delay: 0.2
    });

    // 粒子预算（≤ 100）：56 升腾余烬 + 24 地面光点 + 12 汇聚魂火 + 4 闪斑 = 96
    this.spawnEmbers(x, y - 4, 56, {
      colors: ['#ffd166', '#fff3c4', '#ffb347', '#ffffff'], spread: 34, rise: 82,
      life: 0.95, size: 2, gravity: -22, delay: 0
    });
    this.spawnEmbers(x, y, 24, {
      colors: ['#fff3c4', '#ffffff', '#ffd166'], spread: 44, rise: 58,
      life: 0.8, size: 1, gravity: -16, delay: 0.05
    });
    this.spawnSouls(x, y - 6, 12, {
      colors: ['#fff3c4', '#ffd166', '#ffffff'], spread: 34, rise: 48,
      targetX: x, targetY: y - 38
    });
    var i, cl;
    for (i = 0; i < 4; i++) {
      cl = this._range(0.16, 0.26);
      this._addParticle({
        kind: 'core',
        x: x + this._range(-8, 8), y: y - this._range(10, 44),
        vx: 0, vy: 0, life: cl, maxLife: cl, delay: i * 0.04,
        size: 12 + i * 3,
        colors: ['#ffffff', '#fff3c4', '#ffd166'],
        gravity: 0, drag: 0, alpha: 1
      });
    }
    return 96;
  };

  // ---------------------------------------------------------------------------
  // 渲染（所有分段 save/restore，绝不改变调用方的 transform / composite / alpha / fillStyle）
  // ---------------------------------------------------------------------------

  // 后层：地面焦痕 / 贴花 + 残影
  FXSystem.prototype.renderBack = function (ctx) {
    if (!ctx) return;
    var i, d, a, ratio, alpha;
    for (i = 0; i < this.decals.length; i++) {
      d = this.decals[i];
      if (d.delay > 0 || !(d.life > 0) || !(d.maxLife > 0)) continue;
      ctx.save();
      try {
        this._drawDecal(ctx, d);
      } finally {
        ctx.restore();
      }
    }
    for (i = 0; i < this.afterimages.length; i++) {
      a = this.afterimages[i];
      if (a.delay > 0) continue;
      if (!(a.maxLife > 0)) continue;
      ratio = a.life / a.maxLife;
      if (!(ratio > 0)) continue;
      alpha = a.alpha * ratio;
      ctx.save();
      try {
        ctx.globalAlpha = ctx.globalAlpha * alpha;
        a.drawFn(ctx, { ghost: true, tint: a.tint, alpha: alpha });
      } finally {
        ctx.restore();
      }
    }
  };

  // 前层：刀光 → 冲击环 → 火柱 → 陨火 → 粒子 → 飘字
  FXSystem.prototype.render = function (ctx) {
    if (!ctx) return;
    var i, s, w, m, p, t;

    if (this.beams.length) {
      ctx.save();
      try {
        for (i = 0; i < this.beams.length; i++) {
          var bm = this.beams[i];
          if (bm.delay > 0 || !(bm.life > 0) || !(bm.maxLife > 0)) continue;
          this._drawBeam(ctx, bm);
        }
      } finally { ctx.restore(); }
    }

    if (this.slashes.length) {
      ctx.save();
      try {
        for (i = 0; i < this.slashes.length; i++) {
          s = this.slashes[i];
          if (s.delay > 0 || !(s.life > 0) || !(s.maxLife > 0)) continue;
          this._drawSlash(ctx, s);
        }
      } finally {
        ctx.restore();
      }
    }

    if (this.shockwaves.length) {
      ctx.save();
      try {
        for (i = 0; i < this.shockwaves.length; i++) {
          w = this.shockwaves[i];
          if (w.delay > 0 || !(w.life > 0) || !(w.maxLife > 0)) continue;
          this._drawShockwave(ctx, w);
        }
      } finally {
        ctx.restore();
      }
    }

    if (this.pillars.length) {
      ctx.save();
      try {
        for (i = 0; i < this.pillars.length; i++) {
          w = this.pillars[i];
          if (w.delay > 0 || !(w.life > 0) || !(w.maxLife > 0)) continue;
          this._drawPillar(ctx, w);
        }
      } finally {
        ctx.restore();
      }
    }

    if (this.meteors.length) {
      ctx.save();
      try {
        for (i = 0; i < this.meteors.length; i++) {
          m = this.meteors[i];
          if (m.delay > 0 || !(m.life > 0) || !(m.maxLife > 0)) continue;
          this._drawMeteor(ctx, m);
        }
      } finally {
        ctx.restore();
      }
    }

    if (this.particles.length) {
      ctx.save();
      try {
        for (i = 0; i < this.particles.length; i++) {
          p = this.particles[i];
          if (p.delay > 0 || !(p.life > 0) || !(p.maxLife > 0)) continue;
          this._drawParticle(ctx, p);
        }
      } finally {
        ctx.restore();
      }
    }

    if (this.texts.length) {
      ctx.save();
      try {
        ctx.globalCompositeOperation = 'source-over';
        for (i = 0; i < this.texts.length; i++) {
          t = this.texts[i];
          if (t.delay > 0 || !(t.life > 0) || !(t.maxLife > 0)) continue;
          this._drawText(ctx, t);
        }
      } finally {
        ctx.restore();
      }
    }
  };

  // 可选：先 back 再 front（测试 / 预览用）
  FXSystem.prototype.renderAll = function (ctx) {
    if (!ctx) return;
    this.renderBack(ctx);
    this.render(ctx);
  };

  // ---------------------------------------------------------------------------
  // 内部绘制
  // ---------------------------------------------------------------------------

  FXSystem.prototype._drawSlash = function (ctx, s) {
    var p = 1 - s.life / s.maxLife;
    if (p < 0) p = 0; else if (p > 1) p = 1;
    var ease = 1 - (1 - p) * (1 - p);                // 快速扫出后缓停
    var span = (s.endAngle - s.startAngle) * ease;
    var alpha = (p < 0.5 ? 1 : (1 - (p - 0.5) / 0.5)) * s.alpha; // 结束前淡出
    if (alpha <= 0) return;
    var R = s.radius;
    var start = s.startAngle;
    var arcLen = Math.abs(span) * R;
    if (arcLen < 1) return;

    var L = s.layers;
    var width = s.width;
    ctx.globalCompositeOperation = 'lighter';
    for (var li = 0; li < L; li++) {
      var fi = L > 1 ? li / (L - 1) : 0;
      var th = Math.max(1, Math.round(width * (1 - 0.74 * fi))); // 外层最粗，内层最细最亮
      ctx.fillStyle = s.colors[li];
      ctx.globalAlpha = alpha;
      var steps = Math.ceil(arcLen / Math.max(1.8, th * 0.85));
      if (steps > 84) steps = 84;
      if (steps < 1) steps = 1;
      for (var k = 0; k <= steps; k++) {
        var a = start + span * (k / steps);
        ctx.fillRect(
          Math.round(s.x + Math.cos(a) * R - th * 0.5),
          Math.round(s.y + Math.sin(a) * R - th * 0.5),
          th, th
        );
      }
    }
  };

  FXSystem.prototype._drawShockwave = function (ctx, w) {
    var p = 1 - w.life / w.maxLife;
    if (p < 0) p = 0; else if (p > 1) p = 1;
    var ease = 1 - (1 - p) * (1 - p);
    var r = w.radius * (0.12 + 0.88 * ease);
    if (r <= 0.5) return;
    var alpha = 1 - p;
    if (alpha <= 0) return;
    var ry = Math.max(0.5, r * w.flattened);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = w.color;
    ctx.strokeStyle = w.color;
    ctx.lineWidth = Math.max(1, w.width * (1 - 0.55 * p));
    ctx.beginPath();
    ellipsePath(ctx, w.x, w.y, r, ry);
    if (w.fill > 0) {
      ctx.globalAlpha = alpha * w.fill;
      ctx.fill();
    }
    ctx.globalAlpha = alpha * 0.95;
    ctx.stroke();
  };

  FXSystem.prototype._drawPillar = function (ctx, pl) {
    var p = 1 - pl.life / pl.maxLife;
    if (p < 0) p = 0; else if (p > 1) p = 1;
    var grow = p < 0.15 ? p / 0.15 : 1;                                   // 自下而上窜起
    var widthK = (0.5 + 0.5 * grow) * (1 - 0.6 * Math.max(0, (p - 0.2) / 0.8));
    var heightK = grow * (1 - 0.22 * Math.max(0, (p - 0.5) / 0.5));
    var alpha = p < 0.6 ? 1 : Math.max(0, 1 - (p - 0.6) / 0.4);
    var h = pl.height * heightK;
    var w = pl.width * widthK;
    if (h < 1 || w < 1 || alpha <= 0) return;

    var cols = pl.colors;
    var L = cols.length;
    var SEG = 6;
    var segH = h / SEG;
    var t = this._time;
    var li, si, k, layerK, sw, jitter, x, y0, y1, sh;

    ctx.globalCompositeOperation = 'lighter';

    // 地面光晕
    ctx.fillStyle = cols[Math.min(1, L - 1)];
    ctx.globalAlpha = alpha * 0.4;
    ctx.beginPath();
    ellipsePath(ctx, Math.round(pl.x), Math.round(pl.y), Math.round(w * 0.95), Math.max(1, Math.round(w * 0.28)));
    ctx.fill();

    // 从外（暗）到内（亮）叠层；下宽上窄 + 抖动像素边
    for (li = 0; li < L; li++) {
      var fi = L > 1 ? li / (L - 1) : 0;
      layerK = 1 - 0.68 * fi;
      ctx.fillStyle = cols[L - 1 - li];
      ctx.globalAlpha = alpha * (li === 0 ? 0.85 : 1);
      for (si = 0; si < SEG; si++) {
        k = SEG > 1 ? si / (SEG - 1) : 0;
        sw = w * layerK * (1 - 0.5 * k);
        if (sw < 1) sw = 1;
        jitter = Math.round(Math.sin(t * 46 + si * 1.7 + pl.seed) * (1.2 + li * 0.2));
        x = Math.round(pl.x + jitter - sw * 0.5);
        y0 = Math.round(pl.y - (si + 1) * segH);
        y1 = Math.round(pl.y - si * segH);
        sh = y1 - y0 + 1;
        if (sh > 0) ctx.fillRect(x, y0, Math.max(1, Math.round(sw)), sh);
      }
    }
  };

  FXSystem.prototype._drawMeteor = function (ctx, m) {
    if (m.delay > 0) return;
    var p = 1 - m.life / m.maxLife;
    if (p < 0) p = 0; else if (p > 1) p = 1;
    var e = p * p; // 加速下坠
    var dx = m.x - m.startX;
    var dy = m.y - m.startY;
    var px = m.startX + dx * e;
    var py = m.startY + dy * e;
    var TRAIL = 9;
    var i, tp, tx, ty, sz;

    ctx.globalCompositeOperation = 'lighter';
    // 拖尾：沿轨迹越靠后越小越暗，颜色 暗红→金→亮金
    for (i = TRAIL; i >= 1; i--) {
      tp = e - i * 0.035;
      if (tp < 0) continue;
      tx = m.startX + dx * tp;
      ty = m.startY + dy * tp;
      sz = Math.max(1, Math.round(m.size * (1 - i / (TRAIL + 1))));
      ctx.globalAlpha = (1 - i / (TRAIL + 1)) * 0.95;
      ctx.fillStyle = i > 5 ? '#e5484d' : (i > 2 ? m.color : '#fff3c4');
      ctx.fillRect(Math.round(tx - sz * 0.5), Math.round(ty - sz * 0.5), sz, sz);
    }
    // 头部：彩色光核 + 白色亮芯
    ctx.globalAlpha = 1;
    ctx.fillStyle = m.color;
    ctx.fillRect(Math.round(px - 4), Math.round(py - 4), 8, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(px - 2), Math.round(py - 2), 4, 4);
  };

  FXSystem.prototype._drawParticle = function (ctx, p) {
    var t = p.life / p.maxLife;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    var cols = p.colors;
    var n = cols.length;
    var ci = Math.floor((1 - t) * n);
    if (ci < 0) ci = 0; else if (ci >= n) ci = n - 1;
    var alpha = p.alpha * t;
    var x = Math.round(p.x);
    var y = Math.round(p.y);
    var s = p.size;
    var kind = p.kind;
    var w, half, f, ss, sp2, inv, tx, ty, grow, dw;

    if (kind === 'spark') {
      ctx.globalCompositeOperation = 'lighter';
      sp2 = p.vx * p.vx + p.vy * p.vy;
      if (sp2 > 400) {
        inv = 1 / Math.sqrt(sp2);
        tx = p.vx * inv;
        ty = p.vy * inv;
        // 两段渐暗拖尾
        ctx.fillStyle = cols[Math.min(n - 1, ci + 1)];
        ctx.globalAlpha = alpha * 0.5;
        ctx.fillRect(
          Math.round(p.x - tx * (s * 2.2 + 1)),
          Math.round(p.y - ty * (s * 2.2 + 1)),
          Math.max(1, s - 1), Math.max(1, s - 1)
        );
        ctx.fillStyle = cols[ci];
        ctx.globalAlpha = alpha * 0.85;
        ctx.fillRect(
          Math.round(p.x - tx * (s + 1)),
          Math.round(p.y - ty * (s + 1)),
          s, s
        );
      }
      ctx.fillStyle = cols[ci];
      ctx.globalAlpha = alpha;
      ctx.fillRect(x - (s >> 1), y - (s >> 1), s, s);
    } else if (kind === 'core') {
      ctx.globalCompositeOperation = 'lighter';
      f = 0.35 + 0.85 * t; // 出生最大，随后收缩
      w = Math.max(1, Math.round(p.size * f));
      half = w >> 1;
      ctx.fillStyle = cols[Math.min(n - 1, ci + 1)] || cols[0];
      ctx.globalAlpha = Math.min(1, alpha * 0.8);
      ctx.fillRect(x - half - 1, y - half - 1, w + 2, w + 2);
      ctx.fillStyle = cols[ci];
      ctx.globalAlpha = Math.min(1, alpha * 1.2);
      ctx.fillRect(x - half, y - half, w, w);
      if (p.size >= 8) {
        // 大闪斑加十字星芒
        ctx.fillStyle = cols[0];
        ctx.globalAlpha = alpha * 0.9;
        var arm = Math.max(2, w + 2);
        ctx.fillRect(x - arm, y, arm * 2, 1);
        ctx.fillRect(x, y - arm, 1, arm * 2);
      }
    } else if (kind === 'soul') {
      ctx.globalCompositeOperation = 'lighter';
      ss = p.size;
      ctx.fillStyle = cols[Math.min(n - 1, ci + 1)] || cols[0];
      ctx.globalAlpha = alpha * 0.35;
      ctx.fillRect(x - ss, y - ss, ss * 2 + 2, ss * 2 + 2); // 柔光晕
      ctx.fillStyle = cols[ci];
      ctx.globalAlpha = alpha;
      ctx.fillRect(x - (ss >> 1), y - (ss >> 1), ss, ss);
    } else if (kind === 'dust' || kind === 'smoke') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = cols[ci];
      grow = 0.7 + 0.6 * (1 - t); // 尘/烟随时间扩散
      dw = Math.max(1, Math.round(s * grow));
      ctx.globalAlpha = alpha;
      ctx.fillRect(x - (dw >> 1), y - (dw >> 1), dw, dw);
    } else {
      // ember / shard：单像素感方块，随调色板变暗 + alpha 渐暗
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = cols[ci];
      ctx.globalAlpha = alpha;
      ctx.fillRect(x - (s >> 1), y - (s >> 1), s, s);
    }
  };

  FXSystem.prototype._drawDecal = function (ctx, d) {
    // 最后 0.4s 淡出
    var alpha = d.life < 0.4 ? Math.max(0, d.life / 0.4) : 1;
    if (alpha <= 0) return;
    if (d.kind === 'line') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55 * alpha;
      ctx.fillStyle = d.color;
      var lx = Math.min(d.x, d.x2), ly = Math.min(d.y, d.y2);
      var lw = Math.max(2, Math.abs(d.x2 - d.x) || 2);
      var lh = Math.max(2, d.radius || 6);
      ctx.fillRect(Math.round(lx), Math.round(ly - lh / 2), Math.round(lw), Math.round(lh));
      ctx.globalAlpha = 0.8 * alpha;
      ctx.fillStyle = '#fff3c4';
      ctx.fillRect(Math.round(lx), Math.round(ly - 1), Math.round(lw), 2);
      return;
    }
    var flat = d.flattened;
    var r = d.radius;
    var x = Math.round(d.x);
    var y = Math.round(d.y);
    var i, c, ca, sa, px, py, r0, r1, midR, bend, sp, fx, fy, flick;

    ctx.globalCompositeOperation = 'source-over';

    if (d.style === 'shadow') {
      ctx.fillStyle = '#1a1030';
      ctx.globalAlpha = 0.45 * alpha;
      ctx.beginPath();
      ellipsePath(ctx, x, y, r, Math.max(1, r * flat));
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#9b6bff';
      ctx.globalAlpha = 0.55 * alpha;
      ctx.lineWidth = 1;
      for (i = 0; i < 2; i++) {
        var sa2 = i === 0 ? 0.35 : -0.45;
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(sa2) * r * 0.6, y - Math.sin(sa2) * r * flat * 0.6);
        ctx.lineTo(x + Math.cos(sa2) * r * 0.6, y + Math.sin(sa2) * r * flat * 0.6);
        ctx.stroke();
      }
      return;
    }
    if (d.ringOnly) {
      ctx.strokeStyle = d.color;
      ctx.globalAlpha = 0.5 * alpha;
      ctx.lineWidth = Math.max(3, r * 0.28);
      ctx.beginPath();
      ellipsePath(ctx, x, y, r * 0.86, Math.max(1, r * flat * 0.86));
      ctx.stroke();
      ctx.fillStyle = '#120b10';
      ctx.globalAlpha = 0.25 * alpha;
      ctx.beginPath();
      ellipsePath(ctx, x, y, r * (d.innerRatio || 0.55), Math.max(1, r * flat * (d.innerRatio || 0.55)));
      ctx.fill();
      return;
    }

    // 外层焦黑椭圆
    ctx.fillStyle = '#120b10';
    ctx.globalAlpha = 0.58 * alpha;
    ctx.beginPath();
    ellipsePath(ctx, x, y, r, Math.max(1, r * flat));
    ctx.fill();
    // 内层更深的焦心
    ctx.fillStyle = '#050305';
    ctx.globalAlpha = 0.55 * alpha;
    ctx.beginPath();
    ellipsePath(ctx, x, y, r * 0.62, Math.max(1, r * flat * 0.62));
    ctx.fill();

    // 发光余烬裂纹
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = d.color;
    ctx.globalAlpha = 0.85 * alpha;
    for (i = 0; i < d.cracks.length; i++) {
      c = d.cracks[i];
      ca = Math.cos(c.a);
      sa = Math.sin(c.a);
      px = -sa;
      py = ca;
      r0 = r * 0.12;
      r1 = r * c.len;
      midR = (r0 + r1) * 0.5;
      bend = r * 0.12 * c.bend;
      ctx.lineWidth = c.w;
      ctx.beginPath();
      ctx.moveTo(Math.round(x + ca * r0), Math.round(y + sa * r0 * flat));
      ctx.lineTo(Math.round(x + ca * midR + px * bend), Math.round(y + (sa * midR + py * bend) * flat));
      ctx.lineTo(Math.round(x + ca * r1 - px * bend * 0.5), Math.round(y + (sa * r1 - py * bend * 0.5) * flat));
      ctx.stroke();
    }

    // 裂纹上的余烬碎光（时间相位闪烁）
    for (i = 0; i < d.specks.length; i++) {
      sp = d.specks[i];
      fx = Math.round(x + Math.cos(sp.a) * r * sp.r);
      fy = Math.round(y + Math.sin(sp.a) * r * sp.r * flat);
      flick = 0.45 + 0.55 * Math.abs(Math.sin(this._time * 7.3 + sp.ph));
      ctx.fillStyle = i % 2 === 0 ? '#ffd166' : d.color;
      ctx.globalAlpha = alpha * flick;
      ctx.fillRect(fx, fy, sp.s, sp.s);
    }
  };

  FXSystem.prototype._drawText = function (ctx, t) {
    var PF = AV.PixelFont;
    if (!PF || typeof PF.draw !== 'function') return; // 无字体时安全跳过
    var ratio = t.life / t.maxLife;
    var alpha = ratio < 0.4 ? ratio / 0.4 : 1;       // 后 40% 寿命淡出
    if (alpha <= 0) return;
    var yTop = Math.round(t.y - (PF.GLYPH_H || 7) * t.scale); // (x, y) 为底部中点
    var opts = {
      color: t.color,
      scale: t.scale,
      align: 'center',
      outline: t.outline,
      shadow: t.shadow,
      alpha: alpha,
      letterSpacing: 1
    };
    if (t.outline2) opts.outline2 = t.outline2;
    PF.draw(ctx, t.text, Math.round(t.x), yTop, opts);
  };


  /* ======================= v1.1 新特效 ======================= */
  FXSystem.prototype.setQuality = function (level) {
    var q = Number(level);
    this.quality = (q === 0.4 || q === 0.65 || q === 1) ? q : 1;
    return this.quality;
  };

  FXSystem.prototype.spawnBeam = function (x, y, len, dir, opts) {
    opts = opts || {};
    var life = opts.life !== undefined && opts.life !== null ? opts.life : 0.30;
    var width = opts.width !== undefined && opts.width !== null ? opts.width : 26;
    var colors = (opts.colors && opts.colors.length ? opts.colors : ['#ff8a3d', '#fff0b3', '#ffffff']).slice();
    var bm = {
      x: x, y: y, len: Math.max(8, len || 180), dir: dir < 0 ? -1 : 1,
      width: Math.max(4, width), life: life, maxLife: life,
      delay: opts.delay !== undefined ? opts.delay : 0,
      colors: colors
    };
    if (this.beams.length >= 16) this.beams.shift();
    this.beams.push(bm);
    return bm;
  };
  FXSystem.prototype._drawBeam = function (ctx, bm) {
    var p = 1 - bm.life / bm.maxLife;
    if (p < 0) p = 0; else if (p > 1) p = 1;
    var expand = p < 0.34 ? (1 - Math.pow(1 - p / 0.34, 2)) : 1;
    var alpha = p < 0.7 ? 1 : Math.max(0, 1 - (p - 0.7) / 0.3);
    var len = Math.round(bm.len * expand);
    if (len < 2) return;
    var x0 = bm.dir >= 0 ? Math.round(bm.x) : Math.round(bm.x - len);
    var cy = Math.round(bm.y);
    var wOuter = bm.width;
    var wMid = Math.max(4, Math.round(bm.width * 0.46));
    var wCore = Math.max(2, Math.round(bm.width * 0.15));
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.42 * alpha; ctx.fillStyle = bm.colors[0] || '#ff8a3d';
    ctx.fillRect(x0, cy - Math.round(wOuter / 2), len, wOuter);
    ctx.globalAlpha = 0.9 * alpha; ctx.fillStyle = bm.colors[1] || '#fff0b3';
    ctx.fillRect(x0, cy - Math.round(wMid / 2), len, wMid);
    ctx.globalAlpha = 1 * alpha; ctx.fillStyle = bm.colors[2] || '#ffffff';
    ctx.fillRect(x0, cy - Math.round(wCore / 2), len, wCore);
    // 枪尖楔形
    var tipX = bm.dir >= 0 ? x0 + len : x0;
    ctx.globalAlpha = 0.9 * alpha;
    ctx.fillStyle = bm.colors[2] || '#ffffff';
    ctx.beginPath();
    ctx.moveTo(tipX + bm.dir * 18, cy);
    ctx.lineTo(tipX - bm.dir * 10, cy - 10);
    ctx.lineTo(tipX - bm.dir * 10, cy + 10);
    ctx.closePath();
    ctx.fill();
    // 流动高光
    var flow = (p * 2.4) % 1;
    var fx = x0 + (bm.dir >= 0 ? 1 : -1) * 0 + len * flow;
    ctx.globalAlpha = 0.7 * alpha;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(x0 + len * flow) - 3, cy - 1, 6, 2);
    ctx.fillRect(Math.round(x0 + len * ((flow + 0.4) % 1)) - 3, cy - 2, 6, 1);
  };

  FXSystem.prototype.spawnWheel = function (x, y, opts) {
    opts = opts || {};
    var idx = opts.pulseIndex || 0;
    var outerR = opts.outerR !== undefined ? opts.outerR : 56;
    var innerR = opts.innerR !== undefined ? opts.innerR : 34;
    var colors = (opts.colors && opts.colors.length ? opts.colors : ['#7a1020', '#b3121f', '#ff5a3c', '#ff8a3d']).slice();
    var life = opts.life !== undefined ? opts.life : (idx === 0 ? 0.34 : 0.28);
    var radius = (opts.radius ? opts.radius * 0.76 : outerR) + (idx === 1 ? 6 : 0);
    // 外环整圆
    if (this.slashes.length < MAX_SLASHES) {
      this._addSlash({
        x: x, y: y, facing: 1, style: 'skill_whirl', radius: radius,
        startAngle: 0, endAngle: Math.PI * 2, life: life, maxLife: life, delay: 0,
        width: 12, layers: 4, colors: colors.slice(), alpha: 1
      });
    }
    // 内环反向
    if (this.slashes.length < MAX_SLASHES) {
      this._addSlash({
        x: x, y: y, facing: 1, style: 'skill_whirl', radius: innerR + (idx === 1 ? 4 : 0),
        startAngle: Math.PI * 2, endAngle: 0, life: life * 0.82, maxLife: life * 0.82, delay: 0,
        width: 6, layers: 3, colors: ['#b3121f', '#ff8a3d', '#fff8e0'], alpha: 0.9
      });
    }
    // 4 条火焰轮辐
    var spokes = 4;
    for (var i = 0; i < spokes; i++) {
      if (this.slashes.length >= MAX_SLASHES) break;
      var a = (i / spokes) * Math.PI * 2 + idx * 0.9 + (this._time || 0) * 0.3;
      this._addSlash({
        x: x, y: y, facing: 1, style: 'skill_whirl', radius: radius * 0.78,
        startAngle: a - 0.21, endAngle: a + 0.21, life: life * 0.9, maxLife: life * 0.9, delay: 0,
        width: 7, layers: 3, colors: ['#ff8a3d', '#ffd166', '#fff8e0'], alpha: 0.95
      });
    }
    // 切向火星与闪斑
    var fx = this;
    var n = idx === 0 ? 6 : 6;
    for (var k = 0; k < n; k++) {
      var ang = this._range(0, TAU);
      var r = radius * this._range(0.75, 1.05);
      var tx = x + Math.cos(ang) * r, ty = y + Math.sin(ang) * r;
      this._addParticle({
        kind: 'spark', x: tx, y: ty,
        vx: -Math.sin(ang) * this._range(80, 160), vy: Math.cos(ang) * this._range(80, 160) * 0.4,
        life: 0.26, maxLife: 0.26, delay: 0, size: 2,
        colors: ['#fff8e0', '#ffd166', '#ff8a3d', '#ff5a3c'], gravity: 60, drag: 0.2, alpha: 1
      });
    }
    this._addParticle({
      kind: 'core', x: x, y: y, vx: 0, vy: 0,
      life: 0.12, maxLife: 0.12, delay: 0, size: 6,
      colors: ['#ffffff', '#fff8e0', '#ffd166'], gravity: 0, drag: 0, alpha: 1
    });
    return true;
  };

  FXSystem.prototype.spawnScorchLine = function (x1, y1, x2, y2, opts) {
    opts = opts || {};
    var life = opts.life !== undefined ? opts.life : 1.8;
    var d = {
      kind: 'line', x: x1, y: y1, x2: x2, y2: y2,
      radius: opts.width !== undefined ? opts.width : 6,
      life: life, maxLife: life, delay: opts.delay !== undefined ? opts.delay : 0,
      color: opts.color || '#ffb347', cracks: [], specks: [], flattened: 0.4
    };
    if (this.decals.length >= MAX_DECALS) this.decals.shift();
    this.decals.push(d);
    return d;
  };

  FXSystem.prototype.spawnBreakBurst = function (x, y) {
    this.spawnShockwave(x, y, { radius: 44, life: 0.28, color: '#fff3c4', width: 3, flattened: 0.8 });
    this.spawnEmbers(x, y, 10, { colors: ['#fff3c4', '#ffd166', '#ffb347'], spread: 24, rise: 28, life: 0.5, size: 2 });
    for (var i = 0; i < 6; i++) {
      var a = this._range(0, TAU);
      this._addParticle({
        kind: 'spark', x: x, y: y, vx: Math.cos(a) * this._range(70, 130), vy: Math.sin(a) * this._range(70, 130),
        life: 0.22, maxLife: 0.22, delay: 0, size: 2, colors: ['#fff3c4', '#ffd166'], gravity: 80, drag: 0.2, alpha: 1
      });
    }
  };

  FXSystem.prototype.spawnExecute = function (x, y, dir) {
    var facing = dir < 0 ? -1 : 1;
    this.spawnSlash(x, y, { style: 'heavy', facing: facing, radius: 64, color: '#ffb347', innerColor: '#ffffff' });
    this.spawnShockwave(x, y, { radius: 60, life: 0.32, color: '#ffd166', width: 4, flattened: 0.72 });
    this.spawnShockwave(x, y, { radius: 34, life: 0.22, color: '#e5484d', width: 3, flattened: 0.86 });
    this.spawnEmbers(x, y, 16, { colors: ['#fff3c4', '#ffd166', '#ff5a2a', '#e5484d'], spread: 30, rise: 30, life: 0.6, size: 2 });
    this.spawnText(x, y - 48, '处决', { color: '#fff3c4', scale: 1.2, life: 0.85, vy: -22 });
  };

  FXSystem.prototype.spawnCritBurst = function (x, y, dir) {
    var facing = dir < 0 ? -1 : 1;
    for (var i = 0; i < 8; i++) {
      var a = (i / 8) * TAU + 0.2;
      this._addParticle({
        kind: 'core', x: x, y: y, vx: Math.cos(a) * this._range(90, 150) * (i % 2 ? 0.8 : 1),
        vy: Math.sin(a) * this._range(80, 140), life: 0.2, maxLife: 0.2, delay: 0, size: 2,
        colors: ['#ffffff', '#ffd166', '#ffb347'], gravity: 40, drag: 0.15, alpha: 1
      });
    }
    this.spawnShockwave(x, y, { radius: 26, life: 0.18, color: '#fff3c4', width: 2, flattened: 0.85 });
    void facing;
  };

  FXSystem.prototype.spawnKillHeal = function (x, y, targetX, targetY, opts) {
    opts = opts || {};
    var n = opts.count || 5;
    this.spawnSouls(x, y, n, { targetX: targetX, targetY: targetY, colors: ['#8ef0a4', '#ffd166', '#fff3c4'], spread: 18, rise: 24, life: 0.55 });
    this.spawnShockwave(targetX, targetY + 22, { radius: 24, life: 0.24, color: '#8ef0a4', width: 2, flattened: 0.35 });
    this.spawnEmbers(x, y, 3, { colors: ['#8ef0a4', '#ffd166'], spread: 12, rise: 18, life: 0.4, size: 1 });
  };

  FXSystem.prototype.spawnWarmthAura = function (x, y) {
    this.spawnShockwave(x, y, { radius: 32, life: 0.3, color: '#ffb347', width: 2, flattened: 0.75, fill: 0.08 });
    this.spawnEmbers(x, y, 6, { colors: ['#ffb347', '#ff8a3d', '#fff3c4'], spread: 18, rise: 24, life: 0.5, size: 1 });
  };

  FXSystem.prototype.spawnRebirthNova = function (x, y, opts) {
    opts = opts || {};
    var groundY = opts.groundY !== undefined ? opts.groundY : y;
    this.spawnReviveBurst(x, y, {});
    this.spawnShockwave(x, groundY - 2, { radius: 150, life: 0.55, color: '#fff3c4', width: 5, flattened: 0.3 });
    this.spawnShockwave(x, groundY - 2, { radius: 110, life: 0.45, delay: 0.08, color: '#ffd166', width: 4, flattened: 0.32 });
    this.spawnShockwave(x, groundY - 2, { radius: 74, life: 0.36, delay: 0.16, color: '#ff8a3d', width: 3, flattened: 0.36 });
    this.spawnPillar(x, groundY, { height: 150, width: 32, life: 0.65, delay: 0.04, colors: ['#fff3c4', '#ffd166', '#ff8a3d'] });
    this.spawnPillar(x - 34, groundY, { height: 96, width: 18, life: 0.5, delay: 0.12, colors: ['#ffd166', '#ff8a3d', '#e5484d'] });
    this.spawnPillar(x + 34, groundY, { height: 96, width: 18, life: 0.5, delay: 0.12, colors: ['#ffd166', '#ff8a3d', '#e5484d'] });
    this.spawnEmbers(x, groundY - 18, 24, { colors: ['#fff3c4', '#ffd166', '#ff8a3d', '#e5484d'], spread: 64, rise: 62, life: 0.9, size: 2 });
    this.spawnText(x, y - 70, '余火重燃', { color: '#fff3c4', scale: 1.3, life: 1.0, vy: -22 });
  };

  AV.FXSystem = FXSystem;
})(typeof window !== 'undefined' ? window : globalThis);
