/**
 * fx.js — 动画与粒子系统（ued-spec §5 时序/缓动 + v1.7 §16/§18 五主题 VFX 分层）。
 *
 * 缓动基线（§5.1）：easeOutCubic（位移/飞行）、easeOutBack（落位/弹窗）、
 * easeInOutSine（呼吸/抖动）、linear（彩带）。
 * 所有动画均为表现层：引擎逻辑即时变更，动画不阻塞输入（GDD §4.2）。
 *
 * v1.7 分层（自下而上）：
 *   L0a 氛围星点（仅 S1、仅非默认主题、空白带裁剪、≤12、α≤0.35、24Hz）
 *   L0b 飞牌拖尾/落位星点（牌层之下，≤2/帧、活动 ≤8、≤120ms）
 *   L1a 牌堆局部 VFX（消除双环/粒子/连消浮字/闪光 tint；非默认主题裁剪在牌堆区）
 *   L1b 提示高亮（由 render.js 绘制，位于 L1a 之上）
 *   L2a 胜利彩带（结算遮层之上、结算面板之下）
 * 默认主题保持 v1.1 既有参数/观感（仅层序归位：不再绘制于弹窗/Toast/面板之上）。
 */
(function (root) {
  'use strict';
  const DDX = (root.DDX = root.DDX || {});

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }
  function easeOutBack(t) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
  function easeInOutSine(t) {
    return -(Math.cos(Math.PI * t) - 1) / 2;
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  const PARTICLE_IMGS = ['particle_circle', 'particle_square', 'particle_star', 'particle_triangle'];
  const MAX_ACTIVE_PARTICLES = 100;

  function create() {
    const flies = []; // 入槽/移回/移出/撤回飞行
    const vanishes = []; // 消除聚拢+闪光+粒子
    const flips = []; // 洗牌翻面
    const particles = []; // 消除粒子
    const confetti = { active: false, parts: [] };
    const floats = []; // 连消文字
    const rings = []; // 主题消除双环（L1a）
    const trails = []; // 主题拖尾/落位星点（L0b）
    const ambient = { seeded: false, parts: [], lastUpdate: 0, activeCount: 0 };
    let themeId = 'default';
    let themeVfx = null;
    let themeImages = null;
    let quality = { reduced: false, lowfx: false };
    let tintCache = {};

    function isTheme() {
      return themeId !== 'default' && !!themeVfx;
    }

    function setTheme(id, vfx, images) {
      themeId = id || 'default';
      themeVfx = themeId === 'default' ? null : vfx || null;
      themeImages = themeId === 'default' ? null : images || null;
      tintCache = {}; // 切主题释放离屏 tint 缓存
    }

    function setQuality(q) {
      if (!q) return;
      quality.reduced = !!q.reduced;
      quality.lowfx = !!q.lowfx;
    }

    function addFly(f) {
      flies.push(f);
    }

    /** 入槽飞行（§5.2）：160ms 弧线 + 80ms 落位弹跳 */
    function flyToSlot(tileId, from, to, t0, opts) {
      flies.push({
        kind: 'slot',
        tileId,
        from,
        to,
        t0,
        dur: 160,
        bounce: 80,
        arc: (opts && opts.arc) || 60,
      });
    }

    /** 直线飞行（撤回 200ms / 移出 250ms，§5.7） */
    function flyLinear(tileId, from, to, t0, dur, delay) {
      flies.push({ kind: 'linear', tileId, from, to, t0: t0 + (delay || 0), dur: dur || 200 });
    }

    /**
     * R-105 减少动效（§11.7）：牌在目标位置 80ms 淡入（alpha 0→1），
     * 不飞行、不缩放插值、无落位弹跳。入槽/取回/撤回/移出共用。
     */
    function fadeIn(tileId, rect, t0, dur) {
      flies.push({ kind: 'fade', tileId, from: rect, to: rect, t0: t0 || 0, dur: dur || 80 });
    }

    /**
     * 消除（§5.4）：聚拢 120ms → 闪光 80ms → 消散粒子 300ms；reduced=减少动效静态替代。
     * burstRect：主题牌堆局部 VFX 的锚点矩形（被消三牌在原牌堆区的包围盒/临时区格），
     * 缺省沿用 anchorRect（默认主题 v1.1 行为不变）。
     */
    function addVanish(tiles, anchorRect, t0, combo, reduced, burstRect) {
      vanishes.push({
        tiles,
        anchorRect,
        burstRect: burstRect || anchorRect,
        t0,
        combo: combo || 1,
        particleSpawned: false,
        reduced: !!reduced,
      });
    }

    /** 洗牌翻面（§5.7）：scaleX 1→0→1 300ms，stagger 0-150ms，中点换图案 */
    function addFlip(tileId, fromType, t0, staggerSeed) {
      const stagger = ((staggerSeed * 2654435761) >>> 0) % 151; // 0..150 确定
      flips.push({ tileId, fromType, t0: t0 + stagger, dur: 300 });
    }

    function spawnParticles(x, y, t0, combo) {
      if (isTheme()) {
        // 主题VFX：R-209 降档 / 减少动效关闭粒子
        if (quality.reduced || quality.lowfx) return;
        const cfg = themeVfx.particles;
        if (!cfg) return;
        const n = Math.min(cfg.maxPerBurst || 16, combo >= 2 ? cfg.perBurstCombo || 14 : cfg.perBurst || 12);
        const speedBase = combo >= 2 ? cfg.comboSpeedMul || 1.5 : 1;
        const lo = (cfg.speed && cfg.speed[0]) || 140;
        const hi = (cfg.speed && cfg.speed[1]) || 280;
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * Math.PI * 2 + Math.random() * 0.5;
          const sp = (lo + Math.random() * (hi - lo)) * speedBase;
          particles.push({
            img: cfg.images[i % cfg.images.length],
            color: cfg.colors[i % cfg.colors.length],
            x,
            y,
            vx: Math.cos(ang) * sp,
            vy: Math.sin(ang) * sp - 60,
            size: 12 + Math.random() * 6, // 单颗逻辑 ≤18px
            t0,
            dur: cfg.lifeMs || 380,
          });
        }
        while (particles.length > MAX_ACTIVE_PARTICLES) particles.shift();
        return;
      }
      // 默认主题：v1.1 现状（12 颗、4 图、size 18..34、寿命 380）
      const n = 12;
      const speedBase = combo >= 2 ? 1.5 : 1;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2 + Math.random() * 0.5;
        const sp = (140 + Math.random() * 140) * speedBase;
        particles.push({
          img: PARTICLE_IMGS[i % PARTICLE_IMGS.length],
          x,
          y,
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp - 60,
          size: 18 + Math.random() * 16,
          t0,
          dur: 380,
        });
      }
      while (particles.length > MAX_ACTIVE_PARTICLES) particles.shift();
    }

    function startConfetti(t0) {
      if (quality.reduced || quality.lowfx) return;
      confetti.active = true;
      confetti.parts = [];
      const count = isTheme() && themeVfx.confetti && themeVfx.confetti.count ? themeVfx.confetti.count : 60;
      for (let i = 0; i < count; i++) {
        confetti.parts.push(newConfettiPart(true));
      }
    }

    function newConfettiPart(anywhere) {
      const part = {
        img: 'confetti_' + (1 + Math.floor(Math.random() * 4)),
        x: Math.random() * 750,
        y: anywhere ? -Math.random() * 900 : -40 - Math.random() * 120,
        vx: (Math.random() - 0.5) * 80,
        vy: 130 + Math.random() * 130,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 6,
        size: 26 + Math.random() * 18,
      };
      if (isTheme() && themeVfx.confetti && themeVfx.confetti.colors) {
        const cols = themeVfx.confetti.colors;
        part.color = cols[(parseInt(part.img.slice(-1), 10) - 1) % cols.length];
      }
      return part;
    }

    function stopConfetti() {
      confetti.active = false;
      confetti.parts = [];
    }

    /**
     * 清空全部动画/粒子状态（R-103 重开复位清单「粒子与特效状态」）。
     * 清空全部主题新增状态（rings/trails/ambient 等）并归零 _debug 计数。
     */
    function clearAll() {
      flies.length = 0;
      vanishes.length = 0;
      flips.length = 0;
      particles.length = 0;
      floats.length = 0;
      rings.length = 0;
      trails.length = 0;
      ambient.seeded = false;
      ambient.parts.length = 0;
      ambient.activeCount = 0;
      ambient.lastUpdate = 0;
      stopConfetti();
    }

    function addComboFloat(text, x, y, t0, reduced) {
      // R-105 减少动效（§11.7）：「连消 ×N」静态显示 600ms（80ms 淡入/80ms 淡出），不上飘、不放大
      // 主题同屏 1 个（§18.4）；默认主题保持 v1.1 行为。
      if (isTheme() && floats.length >= 1) floats.length = 0;
      floats.push(reduced ? { text, x, y, t0, dur: 600, static: true } : { text, x, y, t0, dur: 400 });
    }

    function flyFlightPos(f, now) {
      const age = now - f.t0;
      if (age < 0) return null;
      if (f.kind === 'slot') {
        if (age > f.dur) return null; // 仅飞行段喷拖尾（落位另有星点）
        const p = easeOutCubic(age / f.dur);
        const cx = (f.from.x + f.to.x) / 2;
        const cy = Math.min(f.from.y, f.to.y) - f.arc;
        const x = (1 - p) * (1 - p) * f.from.x + 2 * (1 - p) * p * cx + p * p * f.to.x;
        const y = (1 - p) * (1 - p) * f.from.y + 2 * (1 - p) * p * cy + p * p * f.to.y;
        const w = lerp(f.from.w, f.to.w, p);
        const h = lerp(f.from.h, f.to.h, p);
        return { x: x + w / 2, y: y + h / 2 };
      }
      if (f.kind === 'linear') {
        if (age > f.dur) return null;
        const p = easeOutCubic(age / f.dur);
        const x = lerp(f.from.x, f.to.x, p);
        const y = lerp(f.from.y, f.to.y, p);
        const w = lerp(f.from.w, f.to.w, p);
        const h = lerp(f.from.h, f.to.h, p);
        return { x: x + w / 2, y: y + h / 2 };
      }
      return null;
    }

    /**
     * 某牌当前的动画覆盖（渲染层查询）。
     * @returns {null | {x,y,w,h,scaleX,alpha,typeOverride,flash?}}
     */
    function tileOverride(tileId, now) {
      for (const f of flies) {
        if (f.tileId !== tileId) continue;
        if (now < f.t0) continue;
        if (f.kind === 'fade') {
          // R-105 减少动效：目标位置 80ms 淡入（alpha 0→1），不飞行不缩放
          const age = now - f.t0;
          if (age > f.dur) continue;
          return { x: f.to.x, y: f.to.y, w: f.to.w, h: f.to.h, scaleX: 1, alpha: age / f.dur };
        }
        if (f.kind === 'slot') {
          const total = f.dur + f.bounce;
          const age = now - f.t0;
          if (age > total) continue;
          if (age <= f.dur) {
            const p = easeOutCubic(age / f.dur);
            // 二次贝塞尔弧线（控制点：起点上方 arc px）
            const cx = (f.from.x + f.to.x) / 2;
            const cy = Math.min(f.from.y, f.to.y) - f.arc;
            const x = (1 - p) * (1 - p) * f.from.x + 2 * (1 - p) * p * cx + p * p * f.to.x;
            const y = (1 - p) * (1 - p) * f.from.y + 2 * (1 - p) * p * cy + p * p * f.to.y;
            return { x, y, w: lerp(f.from.w, f.to.w, p), h: lerp(f.from.h, f.to.h, p), scaleX: 1, alpha: 1 };
          }
          // 落位弹跳 1.0→1.08→1.0
          const bp = (age - f.dur) / f.bounce;
          const s = bp < 0.5 ? lerp(1, 1.08, bp * 2) : lerp(1.08, 1, (bp - 0.5) * 2);
          const cxr = f.to.x + f.to.w / 2;
          const cyr = f.to.y + f.to.h / 2;
          const w = f.to.w * s;
          const h = f.to.h * s;
          return { x: cxr - w / 2, y: cyr - h / 2, w, h, scaleX: 1, alpha: 1 };
        }
        // linear
        const age = now - f.t0;
        if (age < 0 || age > f.dur) continue;
        const p = easeOutCubic(age / f.dur);
        return {
          x: lerp(f.from.x, f.to.x, p),
          y: lerp(f.from.y, f.to.y, p),
          w: lerp(f.from.w, f.to.w, p),
          h: lerp(f.from.h, f.to.h, p),
          scaleX: 1,
          alpha: 1,
        };
      }
      for (const v of vanishes) {
        const found = v.tiles.find((t) => t.tileId === tileId);
        if (!found) continue;
        const age = now - v.t0;
        if (age < 0 || age > 500) continue;
        if (v.reduced) {
          // R-105 减少动效（§11.7）：三牌高亮 ≤120ms 后直接消失
          // （高亮 = 白覆盖 alpha 0→0.5→0；无粒子、无聚拢、无位移）
          if (age >= 120) continue;
          const hp = age < 60 ? age / 60 : 1 - (age - 60) / 60; // 0→1→0
          return {
            x: found.rect.x,
            y: found.rect.y,
            w: found.rect.w,
            h: found.rect.h,
            scaleX: 1,
            alpha: 1,
            flash: hp * 0.5,
          };
        }
        if (age <= 120) {
          const p = easeOutCubic(age / 120);
          const s = lerp(1, 0.9, p);
          const w = found.rect.w * s;
          const h = found.rect.h * s;
          const cx = lerp(found.rect.x + found.rect.w / 2, v.anchorRect.x + v.anchorRect.w / 2, p);
          const cy = lerp(found.rect.y + found.rect.h / 2, v.anchorRect.y + v.anchorRect.h / 2, p);
          return { x: cx - w / 2, y: cy - h / 2, w, h, scaleX: 1, alpha: 1 };
        }
        // 聚拢后保持锚点位置，200-500ms 淡出
        const p = Math.max(0, (age - 200) / 300);
        const s = 0.9 * (1 - 0.3 * p);
        const w = v.anchorRect.w * s;
        const h = v.anchorRect.h * s;
        return {
          x: v.anchorRect.x + (v.anchorRect.w - w) / 2,
          y: v.anchorRect.y + (v.anchorRect.h - h) / 2,
          w,
          h,
          scaleX: 1,
          alpha: 1 - p,
        };
      }
      for (const f of flips) {
        if (f.tileId !== tileId) continue;
        const age = now - f.t0;
        if (age < 0 || age > f.dur) continue;
        const p = age / f.dur;
        return {
          x: null, // 位置不变，仅 scaleX
          y: null,
          w: null,
          h: null,
          scaleX: Math.abs(1 - 2 * p),
          alpha: 1,
          typeOverride: p < 0.5 ? f.fromType : null,
        };
      }
      return null;
    }

    /**
     * R-105 减少动效：某牌的消除是否已结束高亮窗口（≤120ms）——
     * 渲染层据此不再兜底绘制该牌（直接消失，无残留静态帧）。
     */
    function vanishEnded(tileId, now) {
      for (const v of vanishes) {
        if (!v.reduced) continue;
        const found = v.tiles.find((t) => t.tileId === tileId);
        if (!found) continue;
        return now - v.t0 >= 120;
      }
      return false;
    }

    // ------------------------------------------------------------ 主界面氛围星点（L0a）
    // 仅非默认主题、仅 S1 空白带（Zone A 顶部带 safeTop+76..204；Zone B 左右窄带 x6..30/720..744，
    // y204..bottomY-12）；≤12 颗、α 0.12–0.35、24Hz 更新；对局内恒 0（clearAll/场景不调用即 0）。
    function seedAmbient(layout) {
      const cfg = (themeVfx && themeVfx.ambient) || { colors: ['#FFFFFF'], count: 12, alphaMax: 0.35, updateHz: 24 };
      const safeTop = layout.safeTopL || 0;
      const topY0 = safeTop + 76;
      const topY1 = 204;
      const bottomY = layout.logicalH - (layout.safeBottomL || 0) - 76;
      const zoneA = Math.max(0, topY1 - topY0);
      const sideH = Math.max(0, bottomY - 12 - 204);
      let nTop = zoneA >= 20 ? 6 : 0;
      let nSide = sideH >= 40 ? 3 : 0;
      if (zoneA < 80) nTop = Math.min(nTop, 4); // 小屏空带面积减量
      if (sideH < 180) nSide = Math.min(nSide, 2);
      const total = Math.min(cfg.count || 12, nTop + nSide * 2);
      ambient.parts = [];
      let seed = 0x9e3779b1;
      const rnd = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const colors = cfg.colors || ['#FFFFFF'];
      for (let i = 0; i < total; i++) {
        let zone, x, y;
        if (i < nTop) {
          zone = 'top';
          x = 20 + rnd() * (750 - 40);
          y = topY0 + rnd() * zoneA;
        } else if (i < nTop + nSide) {
          zone = 'left';
          x = 8 + rnd() * 20; // 6..30 窄带内（留 2px 半径余量）
          y = 204 + rnd() * sideH;
        } else {
          zone = 'right';
          x = 722 + rnd() * 20; // 720..744
          y = 204 + rnd() * sideH;
        }
        ambient.parts.push({
          zone,
          x0: x,
          y0: y,
          x,
          y,
          alpha: 0.12,
          r: 2 + rnd() * 2.5, // 圆点 2–4.5px
          star: rnd() < 0.35,
          size: 4 + rnd() * 5, // 四角星 4–9px
          color: colors[Math.floor(rnd() * colors.length)],
          driftAmp: 4 + rnd() * 8, // ≤12px/6s
          driftPeriod: 4500 + rnd() * 3000,
          phase: rnd() * Math.PI * 2,
          twinklePeriod: 3000 + rnd() * 3000,
          twinklePhase: rnd() * Math.PI * 2,
          alphaBase: 0.14 + rnd() * 0.14,
        });
      }
      ambient.parts.forEach((p) => {
        p.alpha = Math.max(0.12, Math.min(cfg.alphaMax || 0.35, p.alphaBase + 0.07));
      });
      ambient.seeded = true;
      ambient.lastUpdate = 0;
      ambient.activeCount = ambient.parts.length;
    }

    function updateAmbient(now) {
      const hz = (themeVfx && themeVfx.ambient && themeVfx.ambient.updateHz) || 24;
      const step = 1000 / hz;
      if (ambient.lastUpdate && now - ambient.lastUpdate < step) return;
      ambient.lastUpdate = now;
      const alphaMax = (themeVfx && themeVfx.ambient && themeVfx.ambient.alphaMax) || 0.35;
      for (const p of ambient.parts) {
        const t = now / 1000;
        const dx = Math.sin((now / p.driftPeriod) * Math.PI * 2 + p.phase) * (p.driftAmp / 2);
        const dy = Math.cos((now / p.driftPeriod) * Math.PI * 2 + p.phase * 1.3) * (p.driftAmp / 2);
        p.x = p.x0 + dx;
        p.y = p.y0 + dy;
        const tw = 0.5 + 0.5 * Math.sin((now / p.twinklePeriod) * Math.PI * 2 + p.twinklePhase);
        p.alpha = Math.max(0.12, Math.min(alphaMax, 0.12 + (alphaMax - 0.12) * (0.35 + 0.65 * tw)));
      }
    }

    /** L0a：绘制 S1 空白带氛围星点；返回当前活动数（非 S1/主题/减少动效/降档外由调用方控制） */
    function drawAmbient(ctx, now, layout, active) {
      if (!active || !isTheme() || quality.reduced || quality.lowfx || !themeVfx || !themeVfx.ambient) {
        ambient.activeCount = 0;
        return 0;
      }
      if (!ambient.seeded) seedAmbient(layout);
      updateAmbient(now);
      const safeTop = layout.safeTopL || 0;
      const topY0 = safeTop + 76;
      const bottomY = layout.logicalH - (layout.safeBottomL || 0) - 76;
      ctx.save();
      ctx.beginPath();
      // 仅空白带裁剪：Zone A 顶部带 + Zone B 左右窄带
      ctx.rect(0, topY0, layout.W, Math.max(0, 204 - topY0));
      if (bottomY - 12 > 204) {
        ctx.rect(6, 204, 24, bottomY - 12 - 204);
        ctx.rect(720, 204, 24, bottomY - 12 - 204);
      }
      ctx.clip();
      for (const p of ambient.parts) {
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        if (p.star) {
          // 四角星（4–9px）
          const s = p.size / 2;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - s);
          ctx.quadraticCurveTo(p.x + s * 0.22, p.y - s * 0.22, p.x + s, p.y);
          ctx.quadraticCurveTo(p.x + s * 0.22, p.y + s * 0.22, p.x, p.y + s);
          ctx.quadraticCurveTo(p.x - s * 0.22, p.y + s * 0.22, p.x - s, p.y);
          ctx.quadraticCurveTo(p.x - s * 0.22, p.y - s * 0.22, p.x, p.y - s);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      ambient.activeCount = ambient.parts.length;
      return ambient.parts.length;
    }

    // ------------------------------------------------------------ 更新
    /** 每帧更新：粒子物理、彩带循环、消除粒子/双环生成、拖尾/落位星点、过期清理 */
    function update(now, dt, logicalH) {
      for (const v of vanishes) {
        if (v.reduced) continue; // 减少动效：无消除粒子/双环
        if (!v.particleSpawned && now - v.t0 >= 120) {
          v.particleSpawned = true;
          const br = v.burstRect || v.anchorRect;
          const cx = br.x + br.w / 2;
          const cy = br.y + br.h / 2;
          if (isTheme()) {
            // 双环（每消除 1 组 180ms；R-209 降档保留；减少动效无）
            if (themeVfx.ring) {
              while (rings.length >= 1) rings.shift(); // 同一时刻仅 1 组双环（§18.4）
              rings.push({
                x: cx,
                y: cy,
                R0: br.w * 0.45,
                t0: now,
                dur: themeVfx.ring.durationMs || 180,
                colors: themeVfx.ring.colors,
                maxScale: themeVfx.ring.maxScale || 1.4,
                width: themeVfx.ring.width || 5,
              });
            }
            // 粒子（降档/减少动效关闭）
            spawnParticles(cx, cy, now, v.combo);
          } else {
            spawnParticles(cx, cy, now, v.combo);
          }
        }
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        const age = now - p.t0;
        if (age > p.dur) {
          particles.splice(i, 1);
          continue;
        }
        const s = age / 1000;
        p.x += p.vx * (dt / 1000);
        p.y += p.vy * (dt / 1000) + 150 * s * (dt / 1000);
        p.vy += 300 * (dt / 1000);
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        if (now - rings[i].t0 > rings[i].dur) rings.splice(i, 1);
      }
      if (confetti.active) {
        for (const c of confetti.parts) {
          c.x += c.vx * (dt / 1000);
          c.y += c.vy * (dt / 1000);
          c.rot += c.vr * (dt / 1000);
          if (c.y > (logicalH || 1334) + 60) {
            const np = newConfettiPart(false);
            Object.assign(c, np);
          }
        }
      }
      // 主题拖尾/落位星点（L0b）：仅非默认主题且非减少动效/降档
      if (isTheme() && !quality.reduced && !quality.lowfx && themeVfx.trail) {
        const tcfg = themeVfx.trail;
        const maxActive = tcfg.maxActive || 8;
        const perFrame = tcfg.perFrame || 2;
        const life = tcfg.lifeMs || 120;
        let spawned = 0;
        for (const f of flies) {
          if (spawned >= perFrame) break;
          if (f.kind !== 'slot' && f.kind !== 'linear') continue;
          const pos = flyFlightPos(f, now);
          if (!pos) continue;
          const color = tcfg.colors[spawned % tcfg.colors.length];
          trails.push({ x: pos.x, y: pos.y, t0: now, life, color, size: 4 + (spawned % 2) * 1.5 });
          spawned++;
        }
        // 落位星点 ≤4 颗（飞行结束时刻）
        for (const f of flies) {
          if (f.sparkSpawned) continue;
          if (f.kind !== 'slot' && f.kind !== 'linear') continue;
          const end = f.kind === 'slot' ? f.t0 + f.dur + f.bounce : f.t0 + f.dur;
          if (now >= end && now <= end + 40) {
            f.sparkSpawned = true;
            const n = Math.min(4, tcfg.landingSparks || 4);
            for (let i = 0; i < n; i++) {
              const ang = (i / n) * Math.PI * 2;
              trails.push({
                x: f.to.x + f.to.w / 2 + Math.cos(ang) * 10,
                y: f.to.y + f.to.h / 2 + Math.sin(ang) * 10,
                t0: now,
                life: tcfg.lifeMs || 120,
                color: tcfg.colors[i % tcfg.colors.length],
                size: 3.5,
              });
            }
          }
        }
        while (trails.length > maxActive) trails.shift();
        for (let i = trails.length - 1; i >= 0; i--) {
          if (now - trails[i].t0 > trails[i].life) trails.splice(i, 1);
        }
      } else if (trails.length) {
        trails.length = 0;
      }
      // 清理过期
      for (let i = flies.length - 1; i >= 0; i--) {
        const f = flies[i];
        const end = f.t0 + (f.kind === 'slot' ? f.dur + f.bounce : f.dur) + 50;
        if (now > end) flies.splice(i, 1);
      }
      for (let i = vanishes.length - 1; i >= 0; i--) if (now - vanishes[i].t0 > 560) vanishes.splice(i, 1);
      for (let i = flips.length - 1; i >= 0; i--) if (now - flips[i].t0 > flips[i].dur + 50) flips.splice(i, 1);
      for (let i = floats.length - 1; i >= 0; i--) if (now - floats[i].t0 > floats[i].dur + 100) floats.splice(i, 1);
    }

    // ------------------------------------------------------------ 离屏 tint 缓存（闪光/光晕；切主题释放）
    function tintedImage(key, srcImg, color) {
      if (!srcImg || typeof document === 'undefined') return null;
      const cacheKey = themeId + ':' + key + ':' + color;
      if (tintCache[cacheKey]) return tintCache[cacheKey];
      try {
        const c = document.createElement('canvas');
        c.width = srcImg.width || 220;
        c.height = srcImg.height || 220;
        const g = c.getContext('2d');
        g.drawImage(srcImg, 0, 0);
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = color;
        g.fillRect(0, 0, c.width, c.height);
        tintCache[cacheKey] = c;
        return c;
      } catch (e) {
        return null;
      }
    }

    // ------------------------------------------------------------ L1a 牌堆局部 VFX
    /**
     * 绘制消除闪光/粒子/双环/连消浮字。
     * 主题：强制裁剪在 opts.clip（默认 layout.pile）；默认主题：v1.1 原样（不裁剪，锚点在槽位）。
     */
    function drawPileVfx(ctx, now, layout, assets, opts) {
      opts = opts || {};
      const themed = isTheme();
      const clip = themed ? (opts.clip || (layout && layout.pile)) : null;
      ctx.save();
      if (clip) {
        ctx.beginPath();
        ctx.rect(clip.x, clip.y, clip.w, clip.h);
        ctx.clip();
      }
      // 消除闪光（§5.4：120-200ms，白覆盖 alpha 0→1→0；连消半径 ×1.5）
      for (const v of vanishes) {
        if (v.reduced) continue; // R-105 减少动效：无闪光图（高亮已在牌面覆盖层内）
        const age = now - v.t0;
        if (age < 120 || age > 200) continue;
        const br = themed ? v.burstRect || v.anchorRect : v.anchorRect;
        const p = (age - 120) / 80;
        const alpha = p < 0.5 ? p * 2 : (1 - p) * 2;
        const size = 220 * (v.combo >= 2 ? 1.5 : 1);
        if (themed) {
          if (quality.lowfx) continue; // R-209 降档关闭闪光 tint
          const tint = themeVfx.flashTint || '#FFF1C9';
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
          const tinted = assets && assets.flash ? tintedImage('flash', assets.flash, tint) : null;
          if (tinted) {
            ctx.drawImage(tinted, br.x + br.w / 2 - size / 2, br.y + br.h / 2 - size / 2, size, size);
          } else {
            const grd = ctx.createRadialGradient(
              br.x + br.w / 2, br.y + br.h / 2, 0,
              br.x + br.w / 2, br.y + br.h / 2, size / 2
            );
            grd.addColorStop(0, tint);
            grd.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grd;
            ctx.fillRect(br.x + br.w / 2 - size / 2, br.y + br.h / 2 - size / 2, size, size);
          }
          ctx.restore();
          continue;
        }
        if (!assets.flash) continue;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.drawImage(
          assets.flash,
          br.x + br.w / 2 - size / 2,
          br.y + br.h / 2 - size / 2,
          size,
          size
        );
        ctx.restore();
      }
      // 双环（仅主题；减少动效无环，R-209 降档保留）
      for (const ring of rings) {
        const age = now - ring.t0;
        if (age < 0 || age > ring.dur) continue;
        const p = age / ring.dur;
        const cols = ring.colors || ['#FFE08A', '#8FE3FF'];
        ctx.save();
        // 外环：lw5 / 主色 r=R0×(0.6+0.8p) α=1−p
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.R0 * (0.6 + 0.8 * p), 0, Math.PI * 2);
        ctx.globalAlpha = Math.max(0, 1 - p);
        ctx.strokeStyle = cols[0];
        ctx.lineWidth = ring.width || 5;
        ctx.stroke();
        // 内环：lw3 / 辅色 r=R0×(0.8+1.0p) α=0.7×(1−p)
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.R0 * (0.8 + 1.0 * p), 0, Math.PI * 2);
        ctx.globalAlpha = Math.max(0, 0.7 * (1 - p));
        ctx.strokeStyle = cols[1];
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }
      // 粒子
      for (const p of particles) {
        const age = now - p.t0;
        const alpha = Math.max(0, 1 - age / p.dur);
        const s = p.size * (1 - 0.4 * (age / p.dur));
        const img = themed
          ? themeImages && themeImages[p.img]
          : assets[p.img];
        ctx.save();
        ctx.globalAlpha = alpha;
        if (img) {
          ctx.drawImage(img, p.x - s / 2, p.y - s / 2, s, s);
        } else if (themed && p.color) {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1.5, s / 2), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      // 连消文字（默认：48px #FF6B6B 上飘 400ms；主题：comboText 配置；减少动效静态 600ms 不上飘）
      for (const f of floats) {
        const age = now - f.t0;
        if (age < 0 || age > f.dur) continue;
        let alpha;
        let dy = 0;
        if (f.static) {
          alpha = age < 80 ? age / 80 : age > f.dur - 80 ? (f.dur - age) / 80 : 1;
        } else {
          const p = age / f.dur;
          alpha = p > 0.7 ? (1 - p) / 0.3 : 1;
          dy = 40 * easeOutCubic(p);
        }
        const ct = themed && themeVfx.comboText ? themeVfx.comboText : null;
        let fy = f.y - dy;
        if (themed && clip) {
          // y 不越过牌堆区上下边
          fy = Math.max(clip.y + 34, Math.min(clip.y + clip.h - 34, fy));
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.font = 'bold ' + (ct ? ct.fontSize || 48 : 48) + 'px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        if (ct && ct.stroke) {
          ctx.lineWidth = ct.strokeWidth || 6;
          ctx.strokeStyle = ct.stroke;
          ctx.strokeText(f.text, f.x, fy);
          ctx.fillStyle = ct.fill || '#FFE066';
        } else {
          ctx.fillStyle = '#FF6B6B';
        }
        ctx.fillText(f.text, f.x, fy);
        ctx.restore();
      }
      ctx.restore();
    }

    /** L0b：牌下拖尾/落位星点（画在 board_bg 之上、牌层之前） */
    function drawTrails(ctx, now) {
      if (!isTheme() || quality.reduced || quality.lowfx) return;
      for (const t of trails) {
        const age = now - t.t0;
        if (age < 0 || age > t.life) continue;
        const alpha = Math.max(0, 0.5 * (1 - age / t.life));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = t.color;
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.size * (1 - 0.3 * (age / t.life)), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    /** L2a：胜利彩带（结算遮层之上、结算面板之下；模态打开时由场景清空/跳过） */
    function drawConfetti(ctx, now, assets, logicalH) {
      if (!confetti.active) return;
      if (quality.reduced || quality.lowfx) return;
      for (const c of confetti.parts) {
        const img = isTheme() ? themeImages && themeImages[c.img] : assets[c.img];
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        if (img) {
          ctx.drawImage(img, -c.size / 2, -c.size / 4, c.size, c.size / 1.6);
        } else if (isTheme() && c.color) {
          ctx.fillStyle = c.color;
          ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 1.6);
        }
        ctx.restore();
      }
    }

    /** 兼容旧调用：等价于 drawPileVfx（不裁剪默认主题路径）；新场景按层分别调用 */
    function drawTop(ctx, now, assets, logicalH) {
      drawPileVfx(ctx, now, null, assets);
    }

    function hasFlips() {
      return flips.length > 0;
    }

    /** E2E/自检测试钩子：各类动画/粒子当前数量与彩带状态（断言复位用，clearAll 后全 0） */
    function _debug() {
      return {
        flies: flies.length,
        flyKinds: flies.map((f) => f.kind),
        vanishes: vanishes.length,
        vanishReduced: vanishes.map((v) => !!v.reduced),
        flips: flips.length,
        particles: particles.length,
        rings: rings.length,
        floats: floats.length,
        floatStatic: floats.map((f) => !!f.static),
        trails: trails.length,
        ambient: ambient.activeCount,
        confetti: confetti.active ? confetti.parts.length : 0,
        confettiActive: !!confetti.active,
        theme: themeId,
        lowfx: !!quality.lowfx,
        reduced: !!quality.reduced,
      };
    }

    return {
      addFly,
      flyToSlot,
      flyLinear,
      fadeIn,
      addVanish,
      addFlip,
      startConfetti,
      stopConfetti,
      clearAll,
      addComboFloat,
      tileOverride,
      vanishEnded,
      update,
      drawPileVfx,
      drawTrails,
      drawConfetti,
      drawAmbient,
      drawTop,
      hasFlips,
      setTheme,
      setQuality,
      tintedImage,
      _debug,
      easeOutCubic,
      easeOutBack,
      easeInOutSine,
    };
  }

  DDX.Fx = { create, easeOutCubic, easeOutBack, easeInOutSine };
})(typeof self !== 'undefined' ? self : this);
