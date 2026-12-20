/**
 * fx.js — 动画与粒子系统（ued-spec §5 时序/缓动）。
 *
 * 缓动基线（§5.1）：easeOutCubic（位移/飞行）、easeOutBack（落位/弹窗）、
 * easeInOutSine（呼吸/抖动）、linear（彩带）。
 * 所有动画均为表现层：引擎逻辑即时变更，动画不阻塞输入（GDD §4.2）。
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

  function create() {
    const flies = []; // 入槽/移回/移出/撤回飞行
    const vanishes = []; // 消除聚拢+闪光+粒子
    const flips = []; // 洗牌翻面
    const particles = []; // 消除粒子
    const confetti = { active: false, parts: [] };
    const floats = []; // 连消文字
    let confettiStart = 0;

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

    /** 消除（§5.4）：聚拢 120ms → 闪光 80ms → 消散粒子 300ms；reduced=减少动效静态替代 */
    function addVanish(tiles, anchorRect, t0, combo, reduced) {
      vanishes.push({
        tiles,
        anchorRect,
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
    }

    function startConfetti(t0) {
      confetti.active = true;
      confettiStart = t0;
      confetti.parts = [];
      for (let i = 0; i < 60; i++) {
        confetti.parts.push(newConfettiPart(true));
      }
    }

    function newConfettiPart(anywhere) {
      return {
        img: 'confetti_' + (1 + Math.floor(Math.random() * 4)),
        x: Math.random() * 750,
        y: anywhere ? -Math.random() * 900 : -40 - Math.random() * 120,
        vx: (Math.random() - 0.5) * 80,
        vy: 130 + Math.random() * 130,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 6,
        size: 26 + Math.random() * 18,
      };
    }

    function stopConfetti() {
      confetti.active = false;
      confetti.parts = [];
    }

    /**
     * 清空全部动画/粒子状态（R-103 重开复位清单「粒子与特效状态」）。
     * 重开新局时调用，避免上一局的飞行/消除/彩带残留到新一局。
     */
    function clearAll() {
      flies.length = 0;
      vanishes.length = 0;
      flips.length = 0;
      particles.length = 0;
      floats.length = 0;
      stopConfetti();
    }

    function addComboFloat(text, x, y, t0, reduced) {
      // R-105 减少动效（§11.7）：「连消 ×N」静态显示 600ms（80ms 淡入/80ms 淡出），不上飘、不放大闪光
      floats.push(reduced ? { text, x, y, t0, dur: 600, static: true } : { text, x, y, t0, dur: 400 });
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

    /** 每帧更新：粒子物理、彩带循环、消除粒子生成、过期清理 */
    function update(now, dt, logicalH) {
      for (const v of vanishes) {
        if (v.reduced) continue; // 减少动效：无消除粒子
        if (!v.particleSpawned && now - v.t0 >= 120) {
          v.particleSpawned = true;
          spawnParticles(
            v.anchorRect.x + v.anchorRect.w / 2,
            v.anchorRect.y + v.anchorRect.h / 2,
            now,
            v.combo
          );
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

    /** 顶层绘制：闪光、粒子、彩带、连消文字（在牌与 UI 之上） */
    function drawTop(ctx, now, assets, logicalH) {
      // 消除闪光（§5.4：120-200ms，白覆盖 alpha 0→1→0；连消半径 ×1.5）
      for (const v of vanishes) {
        if (v.reduced) continue; // R-105 减少动效：无闪光图（高亮已在牌面覆盖层内）
        const age = now - v.t0;
        if (age < 120 || age > 200 || !assets.flash) continue;
        const p = (age - 120) / 80;
        const alpha = p < 0.5 ? p * 2 : (1 - p) * 2;
        const size = 220 * (v.combo >= 2 ? 1.5 : 1);
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.drawImage(
          assets.flash,
          v.anchorRect.x + v.anchorRect.w / 2 - size / 2,
          v.anchorRect.y + v.anchorRect.h / 2 - size / 2,
          size,
          size
        );
        ctx.restore();
      }
      // 粒子
      for (const p of particles) {
        const img = assets[p.img];
        if (!img) continue;
        const age = now - p.t0;
        const alpha = Math.max(0, 1 - age / p.dur);
        const s = p.size * (1 - 0.4 * (age / p.dur));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.drawImage(img, p.x - s / 2, p.y - s / 2, s, s);
        ctx.restore();
      }
      // 彩带（§5.5：星星点完后持续至离开结算）
      if (confetti.active) {
        for (const c of confetti.parts) {
          const img = assets[c.img];
          if (!img) continue;
          ctx.save();
          ctx.translate(c.x, c.y);
          ctx.rotate(c.rot);
          ctx.drawImage(img, -c.size / 2, -c.size / 4, c.size, c.size / 1.6);
          ctx.restore();
        }
      }
      // 连消文字（§5.4：48px #FF6B6B 上飘 400ms；R-105 减少动效：静态 600ms 不上飘）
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
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.font = 'bold 48px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#FF6B6B';
        ctx.fillText(f.text, f.x, f.y - dy);
        ctx.restore();
      }
    }

    function hasFlips() {
      return flips.length > 0;
    }

    /** E2E/自检测试钩子：各类动画/粒子当前数量与彩带状态（断言重开复位用）。 */
    function _debug() {
      return {
        flies: flies.length,
        flyKinds: flies.map((f) => f.kind),
        vanishes: vanishes.length,
        vanishReduced: vanishes.map((v) => !!v.reduced),
        flips: flips.length,
        particles: particles.length,
        floats: floats.length,
        floatStatic: floats.map((f) => !!f.static),
        confetti: confetti.active,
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
      drawTop,
      hasFlips,
      _debug,
      easeOutCubic,
      easeOutBack,
      easeInOutSine,
    };
  }

  DDX.Fx = { create, easeOutCubic, easeOutBack, easeInOutSine };
})(typeof self !== 'undefined' ? self : this);