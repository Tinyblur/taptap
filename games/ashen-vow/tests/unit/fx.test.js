'use strict';

/**
 * 《烬誓 ASHEN VOW》表现/特效 Bot 单元测试
 * 运行：node --test ashen-vow/tests/unit/fx.test.js
 * 仅使用 node:test + node:assert/strict，不依赖真实 Canvas。
 */

const test = require('node:test');
const assert = require('node:assert/strict');

require('../../src/render/pixel-font.js');
require('../../src/game/fx.js');

const AV = globalThis.AV;
const PixelFont = AV.PixelFont;
const FXSystem = AV.FXSystem;

// ---------------------------------------------------------------------------
// 假 ctx：只实现本模块用到的 Canvas 2D 方法并记录调用；任何未实现方法都会直接抛错。
// 同时维护 save/restore 栈与状态恢复，用于断言“不泄漏 ctx 状态 / 不改变调用方状态”。
// ---------------------------------------------------------------------------
const SENTINEL_FILL = '#123456';
const SENTINEL_STROKE = '#654321';
const SENTINEL_ALPHA = 0.75;
const SENTINEL_OP = 'multiply';

function createFakeCtx() {
  const calls = [];
  const stack = [];
  const ctx = {
    calls: calls,
    depth: 0,
    maxDepth: 0,
    fillStyle: SENTINEL_FILL,
    strokeStyle: SENTINEL_STROKE,
    globalAlpha: SENTINEL_ALPHA,
    globalCompositeOperation: SENTINEL_OP,
    lineWidth: 6,
    lineCap: 'butt',
    lineJoin: 'miter',

    save() {
      calls.push({ m: 'save' });
      stack.push({
        fillStyle: ctx.fillStyle,
        strokeStyle: ctx.strokeStyle,
        globalAlpha: ctx.globalAlpha,
        globalCompositeOperation: ctx.globalCompositeOperation,
        lineWidth: ctx.lineWidth,
        lineCap: ctx.lineCap,
        lineJoin: ctx.lineJoin
      });
      ctx.depth++;
      if (ctx.depth > ctx.maxDepth) ctx.maxDepth = ctx.depth;
    },
    restore() {
      calls.push({ m: 'restore' });
      const s = stack.pop();
      if (!s) throw new Error('restore() without matching save()');
      ctx.fillStyle = s.fillStyle;
      ctx.strokeStyle = s.strokeStyle;
      ctx.globalAlpha = s.globalAlpha;
      ctx.globalCompositeOperation = s.globalCompositeOperation;
      ctx.lineWidth = s.lineWidth;
      ctx.lineCap = s.lineCap;
      ctx.lineJoin = s.lineJoin;
      ctx.depth--;
    },
    fillRect(x, y, w, h) {
      calls.push({
        m: 'fillRect', x: x, y: y, w: w, h: h,
        fillStyle: ctx.fillStyle, alpha: ctx.globalAlpha, op: ctx.globalCompositeOperation
      });
    },
    beginPath() { calls.push({ m: 'beginPath' }); },
    closePath() { calls.push({ m: 'closePath' }); },
    arc(x, y, r, s, e) { calls.push({ m: 'arc', x: x, y: y, r: r, s: s, e: e }); },
    ellipse(x, y, rx, ry, rot, s, e) {
      calls.push({ m: 'ellipse', x: x, y: y, rx: rx, ry: ry, rot: rot, s: s, e: e });
    },
    moveTo(x, y) { calls.push({ m: 'moveTo', x: x, y: y }); },
    lineTo(x, y) { calls.push({ m: 'lineTo', x: x, y: y }); },
    stroke() {
      calls.push({
        m: 'stroke', strokeStyle: ctx.strokeStyle, lineWidth: ctx.lineWidth,
        alpha: ctx.globalAlpha, op: ctx.globalCompositeOperation
      });
    },
    fill() {
      calls.push({ m: 'fill', fillStyle: ctx.fillStyle, alpha: ctx.globalAlpha, op: ctx.globalCompositeOperation });
    },
    translate(x, y) { calls.push({ m: 'translate', x: x, y: y }); },
    scale(x, y) { calls.push({ m: 'scale', x: x, y: y }); },
    rotate(a) { calls.push({ m: 'rotate', a: a }); }
  };
  return ctx;
}

function assertCtxRestored(ctx, label) {
  const tag = label ? ' [' + label + ']' : '';
  assert.equal(ctx.depth, 0, 'save/restore 未配对' + tag);
  assert.equal(ctx.fillStyle, SENTINEL_FILL, 'fillStyle 泄漏' + tag);
  assert.equal(ctx.strokeStyle, SENTINEL_STROKE, 'strokeStyle 泄漏' + tag);
  assert.equal(ctx.globalAlpha, SENTINEL_ALPHA, 'globalAlpha 泄漏' + tag);
  assert.equal(ctx.globalCompositeOperation, SENTINEL_OP, 'globalCompositeOperation 泄漏' + tag);
  assert.equal(ctx.lineWidth, 6, 'lineWidth 泄漏' + tag);
  const saves = ctx.calls.filter((c) => c.m === 'save').length;
  const restores = ctx.calls.filter((c) => c.m === 'restore').length;
  assert.equal(saves, restores, 'save/restore 次数不等' + tag);
}

function newFX(opts) {
  return new FXSystem(Object.assign({ seed: 1234 }, opts || {}));
}

function drawRects(text, opts) {
  const ctx = createFakeCtx();
  PixelFont.draw(ctx, text, 10, 10, opts || { color: '#ffffff' });
  const rects = ctx.calls
    .filter((c) => c.m === 'fillRect')
    .map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h }));
  assertCtxRestored(ctx, 'PixelFont.draw ' + JSON.stringify(text));
  return rects;
}

function countLit(ch) {
  return PixelFont.GLYPHS[ch].join('').split('#').length - 1;
}

function spawnEverything(fx) {
  fx.spawnHitSpark(120, 120, 1, { crit: true });
  fx.spawnSlash(120, 120, { style: 'heavy', facing: 1 });
  fx.spawnSlash(160, 120, { style: 'skill_ember', facing: -1 });
  fx.spawnSlash(200, 120, { style: 'skill_shadow', facing: 1 });
  fx.spawnSlash(240, 120, { style: 'skill_skyfall', facing: 1 });
  fx.spawnSlash(280, 120, { style: 'skill_finale', facing: -1 });
  fx.spawnSlash(320, 120, { style: 'boss', radius: 90, facing: 1 });
  fx.spawnAfterimage((c) => c.fillRect(10, 10, 2, 2), { delay: 0.05, life: 0.25 });
  fx.spawnEmbers(150, 200, 14);
  fx.spawnDust(150, 200, 1);
  fx.spawnSouls(150, 200, 9, { targetX: 100, targetY: 100 });
  fx.spawnExplosion(220, 180);
  fx.spawnShockwave(260, 180, { radius: 80 });
  fx.spawnPillar(280, 200);
  fx.spawnMeteor(300, 190, { delay: 0.15 });
  fx.spawnScorch(180, 210);
  fx.spawnDamageText(200, 120, 'CRIT', { crit: true });
  fx.spawnText(240, 120, 'PARRY');
}

function checkFinite(fx) {
  for (const p of fx.particles) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), '粒子坐标出现非有限数');
    assert.ok(Number.isFinite(p.vx) && Number.isFinite(p.vy), '粒子速度出现非有限数');
    assert.ok(p.life > 0 && p.maxLife > 0, '粒子残留非正 life: ' + p.life);
  }
  for (const key of ['slashes', 'shockwaves', 'pillars', 'decals', 'meteors', 'afterimages']) {
    for (const o of fx[key]) {
      assert.ok(o.life > 0 && o.maxLife > 0, key + ' 残留非正 life: ' + o.life);
      assert.ok(Number.isFinite(o.life) && Number.isFinite(o.delay || 0), key + ' 出现非有限计时');
    }
  }
  for (const t of fx.texts) {
    assert.ok(t.life > 0 && t.maxLife > 0, '飘字残留非正 life');
    assert.ok(Number.isFinite(t.x) && Number.isFinite(t.y), '飘字坐标出现非有限数');
  }
}

// ===========================================================================
// 一、PixelFont
// ===========================================================================
const REQUIRED_CHARS = (
  '0123456789' +
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ' +
  ' ' +
  '+-!?.,:;/%#*()<>[]='
).split('');

test('PixelFont.GLYPHS 覆盖全部要求字符，每个字形为 7 行 × 5 列', () => {
  assert.equal(REQUIRED_CHARS.length, 56);
  for (const ch of REQUIRED_CHARS) {
    const g = PixelFont.GLYPHS[ch];
    assert.ok(g, '缺少字形 ' + JSON.stringify(ch));
    assert.equal(g.length, 7, ch + ' 应为 7 行');
    let lit = 0;
    for (const row of g) {
      assert.equal(typeof row, 'string', ch + ' 行应为字符串');
      assert.equal(row.length, 5, ch + ' 每行应为 5 列');
      assert.match(row, /^[#.]+$/, ch + ' 行只能包含 # 与 .');
      for (const c of row) if (c === '#') lit++;
    }
    if (ch === ' ') assert.equal(lit, 0, '空格不应有亮像素');
    else assert.ok(lit >= 4, '字形 ' + ch + ' 亮像素过少: ' + lit);
  }
  // 小写字母作为别名存在，且与对应大写字形共享同一份 7×5 定义（渲染时统一按大写处理）
  for (let i = 0; i < 26; i++) {
    const up = String.fromCharCode(65 + i);
    const low = String.fromCharCode(97 + i);
    assert.ok(PixelFont.GLYPHS[low], '缺少小写别名 ' + low);
    assert.deepEqual(PixelFont.GLYPHS[low], PixelFont.GLYPHS[up], '小写别名应与大写字形一致: ' + low);
  }
  // 风格清晰：36 个字母数字字形互不相同，I/1、O/0、S/5 等易混字形可区分
  const keys = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const signatures = new Set(keys.map((k) => PixelFont.GLYPHS[k].join('')));
  assert.equal(signatures.size, 36, '字母数字字形应互不相同');
  assert.notEqual(PixelFont.GLYPHS['O'].join(''), PixelFont.GLYPHS['0'].join(''));
  assert.notEqual(PixelFont.GLYPHS['I'].join(''), PixelFont.GLYPHS['1'].join(''));
  assert.notEqual(PixelFont.GLYPHS['S'].join(''), PixelFont.GLYPHS['5'].join(''));
});

test('PixelFont.measure 宽度公式：n*5*scale + (n-1)*scale，空串为 0', () => {
  assert.equal(PixelFont.measure(''), 0);
  assert.equal(PixelFont.measure('A'), 5);
  assert.equal(PixelFont.measure('AB'), 11);
  assert.equal(PixelFont.measure('CRIT'), 23);
  assert.equal(PixelFont.measure('PARRY'), 29);
  assert.equal(PixelFont.measure('128!'), 23);
  assert.equal(PixelFont.measure('+18'), 17);
  assert.equal(PixelFont.measure('SOUL'), 23);
  assert.equal(PixelFont.measure('A B'), 17);
  assert.equal(PixelFont.measure(' '), 5);
  // scale
  assert.equal(PixelFont.measure('CRIT', 2), 46);
  assert.equal(PixelFont.measure('SOUL', 3), 69);
  assert.equal(PixelFont.measure('AB', 0.5), 5.5);
  // 小写 / 未知字符 / 空格宽度一致（按 5*scale 兜底）
  assert.equal(PixelFont.measure('abc'), PixelFont.measure('ABC'));
  assert.equal(PixelFont.measure('~'), PixelFont.measure('?'));
  assert.equal(PixelFont.measure('@#'), PixelFont.measure('??'));
  assert.equal(PixelFont.measure('?'), 5);
  // 可选第三参数 letterSpacing
  assert.equal(PixelFont.measure('AB', 1, 2), 12);
  assert.equal(PixelFont.measure('AB', 2, 2), 24);
  assert.equal(PixelFont.measure('ABCDEFGHIJ', 1), 59);
  assert.equal(PixelFont.measure('ABCDEFGHIJ', 2), 118);
});

test('PixelFont.draw 空串 / 全空白 / null 安全返回且不触碰 ctx', () => {
  const ctx = createFakeCtx();
  for (const t of ['', '   ', ' \t ', null, undefined]) {
    assert.equal(PixelFont.draw(ctx, t, 0, 0, { color: '#fff', outline: '#000', shadow: '#000' }), 0);
  }
  assert.equal(ctx.calls.length, 0, '空文本不应调用任何 ctx 方法');
  assertCtxRestored(ctx, '空串');
  // 未传 opts 也不抛错
  assert.equal(PixelFont.draw(ctx, '   ', 10, 10), 0);
  assert.equal(ctx.calls.length, 0);
});

test('PixelFont.draw：每个亮像素一次 fillRect，颜色/alpha 正确，save/restore 平衡', () => {
  const ctx = createFakeCtx();
  const ret = PixelFont.draw(ctx, 'A', 10, 20, { color: '#ffd166' });
  const rects = ctx.calls.filter((c) => c.m === 'fillRect');
  const lit = countLit('A');
  assert.equal(lit, 18);
  assert.equal(rects.length, lit);
  assert.equal(ret, 5, 'draw 可返回渲染宽度');
  for (const r of rects) {
    assert.equal(r.w, 1);
    assert.equal(r.h, 1);
    assert.equal(r.fillStyle, '#ffd166');
    assert.equal(r.alpha, 1);
    assert.ok(r.x >= 10 && r.x < 15, 'x 应在 10..14');
    assert.ok(r.y >= 20 && r.y < 27, 'y 应在 20..26');
  }
  assertCtxRestored(ctx, 'draw A');
  // 不改变调用方 transform（本实现根本不调用这些方法）
  assert.equal(ctx.calls.some((c) => ['translate', 'scale', 'rotate'].includes(c.m)), false);
  assert.equal(ctx.maxDepth, 1, '单次 draw 只需一层 save');
});

test('PixelFont.draw：多字符按 5*scale 字宽 + 1*scale 间距推进，末尾不计间距', () => {
  const ctx = createFakeCtx();
  PixelFont.draw(ctx, 'CRIT', 100, 50, { color: '#fff', scale: 2 });
  const rects = ctx.calls.filter((c) => c.m === 'fillRect');
  assert.ok(rects.length > 0);
  for (const r of rects) {
    assert.equal(r.w, 2);
    assert.equal(r.h, 2);
  }
  const minX = Math.min(...rects.map((r) => r.x));
  const maxX = Math.max(...rects.map((r) => r.x + r.w));
  const minY = Math.min(...rects.map((r) => r.y));
  const maxY = Math.max(...rects.map((r) => r.y + r.h));
  assert.equal(minX, 100, '左边界对齐 x');
  assert.equal(maxX, 100 + PixelFont.measure('CRIT', 2), '右边界 = x + measure');
  assert.equal(minY, 50, 'y 始终为顶部');
  assert.equal(maxY, 50 + 7 * 2, '底部 = y + 7*scale');
  assertCtxRestored(ctx, 'draw CRIT x2');
});

test('PixelFont.draw：小写按大写渲染，未知字符按 ? 兜底', () => {
  assert.deepEqual(drawRects('soul'), drawRects('SOUL'));
  assert.deepEqual(drawRects('a'), drawRects('A'));
  assert.deepEqual(drawRects('Zz'), drawRects('ZZ'));
  assert.deepEqual(drawRects('~'), drawRects('?'));
  assert.deepEqual(drawRects('@'), drawRects('?'));
  assert.deepEqual(drawRects('{'), drawRects('?'));
  assert.deepEqual(drawRects('C~T'), drawRects('C?T'));
  // 未知字符不抛错且仍占位
  assert.equal(drawRects('~').length, countLit('?'));
  assert.deepEqual(PixelFont.GLYPHS['~'], undefined);
});

test('PixelFont.draw：outline 8 邻域 1*scale、shadow (+scale,+scale)，顺序 shadow → outline → 正文', () => {
  const ctx = createFakeCtx();
  PixelFont.draw(ctx, 'A', 10, 20, { color: '#ffffff', outline: '#1a1116', shadow: '#000000', alpha: 0.5 });
  const rects = ctx.calls.filter((c) => c.m === 'fillRect');
  const lit = countLit('A');
  assert.equal(rects.length, lit * (1 + 8 + 1), 'shadow 1 份 + outline 8 份 + 正文 1 份');
  const shadow = rects.slice(0, lit);
  const outline = rects.slice(lit, lit * 9);
  const body = rects.slice(lit * 9);
  // 正文
  body.forEach((r) => assert.equal(r.fillStyle, '#ffffff'));
  // 阴影 = 正文偏移 (+1, +1)，且在 outline 之前绘制
  shadow.forEach((r, i) => {
    assert.equal(r.fillStyle, '#000000');
    assert.equal(r.x, body[i].x + 1);
    assert.equal(r.y, body[i].y + 1);
  });
  // outline 8 邻域
  outline.forEach((r) => {
    assert.equal(r.fillStyle, '#1a1116');
    assert.ok(r.x >= 9 && r.x <= 10 + 4 + 1, 'outline x 应在正文包围盒 ±1 内');
    assert.ok(r.y >= 19 && r.y <= 20 + 6 + 1, 'outline y 应在正文包围盒 ±1 内');
  });
  const outlineSet = new Set(outline.map((r) => r.x + ',' + r.y));
  for (const b of body) {
    assert.ok(outlineSet.has((b.x - 1) + ',' + b.y), '缺少左邻描边');
    assert.ok(outlineSet.has((b.x + 1) + ',' + b.y), '缺少右邻描边');
    assert.ok(outlineSet.has(b.x + ',' + (b.y - 1)), '缺少上邻描边');
    assert.ok(outlineSet.has(b.x + ',' + (b.y + 1)), '缺少下邻描边');
    assert.ok(outlineSet.has((b.x - 1) + ',' + (b.y - 1)), '缺少左上描边');
    assert.ok(outlineSet.has((b.x + 1) + ',' + (b.y + 1)), '缺少右下描边');
  }
  // 所有 pass 的 alpha 均为 opts.alpha
  assert.ok(rects.every((r) => r.alpha === 0.5));
  assert.ok(rects.every((r) => r.x >= 9 && r.y >= 19), '描边/阴影不得越出 ±1*scale 范围');
  assertCtxRestored(ctx, 'draw outline+shadow');
  // 仅 shadow 时只多 1 份
  const ctx2 = createFakeCtx();
  PixelFont.draw(ctx2, 'A', 10, 20, { color: '#fff', shadow: '#000' });
  assert.equal(ctx2.calls.filter((c) => c.m === 'fillRect').length, lit * 2);
  assertCtxRestored(ctx2, 'draw shadow only');
  // 仅 outline 时多 8 份
  const ctx3 = createFakeCtx();
  PixelFont.draw(ctx3, 'A', 10, 20, { color: '#fff', outline: '#000' });
  assert.equal(ctx3.calls.filter((c) => c.m === 'fillRect').length, lit * 9);
  assertCtxRestored(ctx3, 'draw outline only');
});

test('PixelFont.draw：align left/center/right 与 measure 一致，y 始终为顶部', () => {
  const text = 'CRIT';
  const scale = 2;
  const w = PixelFont.measure(text, scale); // 46
  const bounds = (align) => {
    const ctx = createFakeCtx();
    PixelFont.draw(ctx, text, 200, 50, { align: align, scale: scale, color: '#fff' });
    const rects = ctx.calls.filter((c) => c.m === 'fillRect');
    const b = {
      minX: Math.min(...rects.map((r) => r.x)),
      maxX: Math.max(...rects.map((r) => r.x + r.w)),
      minY: Math.min(...rects.map((r) => r.y)),
      maxY: Math.max(...rects.map((r) => r.y + r.h))
    };
    assertCtxRestored(ctx, 'align ' + align);
    return b;
  };
  const left = bounds('left');
  const center = bounds('center');
  const right = bounds('right');
  assert.equal(left.minX, 200);
  assert.equal(left.maxX, 200 + w);
  assert.equal(right.maxX, 200);
  assert.equal(right.minX, 200 - w);
  assert.equal(center.minX, 200 - w / 2);
  assert.equal(center.maxX, 200 + w / 2);
  for (const b of [left, center, right]) {
    assert.equal(b.minY, 50, 'y 始终为顶部');
    assert.equal(b.maxY, 50 + 7 * scale);
  }
  // 未知 align 值按 left 处理
  assert.deepEqual(bounds('bogus'), left);
});

test('PixelFont.draw：scale 与 letterSpacing 生效，坐标按 scale 取整', () => {
  const ctx = createFakeCtx();
  PixelFont.draw(ctx, 'AB', 100, 40, { scale: 3, color: '#ff0000', alpha: 0.4, letterSpacing: 2 });
  const rects = ctx.calls.filter((c) => c.m === 'fillRect');
  assert.ok(rects.length > 0);
  for (const r of rects) {
    assert.equal(r.w, 3);
    assert.equal(r.h, 3);
    assert.equal((r.x - 100) % 3, 0, 'x 坐标应为 3 的整数倍偏移');
    assert.equal((r.y - 40) % 3, 0, 'y 坐标应为 3 的整数倍偏移');
    assert.equal(r.alpha, 0.4);
    assert.equal(r.fillStyle, '#ff0000');
  }
  const minX = Math.min(...rects.map((r) => r.x));
  const maxX = Math.max(...rects.map((r) => r.x + r.w));
  assert.equal(maxX - minX, PixelFont.measure('AB', 3, 2), 'letterSpacing=2 时总宽 36');
  assert.equal(PixelFont.measure('AB', 3, 2), 36);
  assert.equal(Math.max(...rects.map((r) => r.y + r.h)), 40 + 7 * 3);
  assertCtxRestored(ctx, 'scale+letterSpacing');
  // 分数 scale 也使用四舍五入坐标（不产生非整数 fillRect 坐标）
  const ctx2 = createFakeCtx();
  PixelFont.draw(ctx2, '9', 10.4, 20.6, { scale: 1.5, color: '#fff' });
  const rects2 = ctx2.calls.filter((c) => c.m === 'fillRect');
  assert.ok(rects2.length > 0);
  for (const r of rects2) {
    assert.ok(Number.isInteger(r.x) && Number.isInteger(r.y), '坐标取整');
    assert.equal(r.w, 1.5);
    assert.equal(r.h, 1.5);
  }
  assertCtxRestored(ctx2, 'fractional scale');
});

test('PixelFont.draw：不改变调用方 fillStyle / globalAlpha（经 save/restore 还原）', () => {
  const ctx = createFakeCtx();
  ctx.fillStyle = '#abcdef';
  ctx.globalAlpha = 0.33;
  PixelFont.draw(ctx, '128!', 0, 0, { color: '#ffd166', outline: '#000', shadow: '#111', alpha: 0.9 });
  assert.equal(ctx.fillStyle, '#abcdef');
  assert.equal(ctx.globalAlpha, 0.33);
  assert.equal(ctx.depth, 0);
  // drawWidth 辅助等价于 measure
  assert.equal(PixelFont.drawWidth('128!', 2), PixelFont.measure('128!', 2));
});

// ===========================================================================
// 二、FXSystem 基础
// ===========================================================================
test('FXSystem 构造：默认 width/height/maxParticles 与初始为空', () => {
  const fx = new FXSystem();
  assert.equal(fx.width, 584);
  assert.equal(fx.height, 270);
  assert.equal(fx.maxParticles, 480);
  for (const key of ['particles', 'slashes', 'texts', 'afterimages', 'shockwaves', 'pillars', 'decals', 'meteors', 'beams']) {
    assert.ok(Array.isArray(fx[key]), key + ' 应为数组');
    assert.equal(fx[key].length, 0, key + ' 初始应为空');
  }
  assert.deepEqual(fx.getCounts(), {
    particles: 0, slashes: 0, texts: 0, afterimages: 0,
    shockwaves: 0, pillars: 0, decals: 0, meteors: 0, beams: 0,
    totalParticles: 0, total: 0
  });
  // 自定义
  const custom = new FXSystem({ width: 480, height: 270, maxParticles: 120, seed: 7 });
  assert.equal(custom.width, 480);
  assert.equal(custom.height, 270);
  assert.equal(custom.maxParticles, 120);
  // 空实例渲染安全
  const ctx = createFakeCtx();
  custom.renderBack(ctx);
  custom.render(ctx);
  custom.renderAll(ctx);
  assert.equal(ctx.calls.length, 0);
  assertCtxRestored(ctx, 'empty fx');
});

test('FXSystem.resize 与 clear：resize 更新尺寸、非法值忽略；clear 清空且保持数组引用', () => {
  const fx = newFX();
  fx.resize(600, 300);
  assert.equal(fx.width, 600);
  assert.equal(fx.height, 300);
  fx.resize(0, -10);
  assert.equal(fx.width, 600);
  assert.equal(fx.height, 300);
  fx.resize('abc', NaN);
  assert.equal(fx.width, 600);
  assert.equal(fx.height, 300);
  fx.resize(480, 270);
  assert.equal(fx.width, 480);
  assert.equal(fx.height, 270);

  spawnEverything(fx);
  fx.spawnBossBurst(100, 150);
  assert.ok(fx.getCounts().total > 0);
  const refs = {
    particles: fx.particles, slashes: fx.slashes, texts: fx.texts, afterimages: fx.afterimages,
    shockwaves: fx.shockwaves, pillars: fx.pillars, decals: fx.decals, meteors: fx.meteors, beams: fx.beams
  };
  fx.clear();
  assert.deepEqual(fx.getCounts(), {
    particles: 0, slashes: 0, texts: 0, afterimages: 0,
    shockwaves: 0, pillars: 0, decals: 0, meteors: 0, beams: 0,
    totalParticles: 0, total: 0
  });
  for (const k of Object.keys(refs)) assert.equal(fx[k], refs[k], 'clear 应复用原数组引用: ' + k);
  // clear 后可继续使用
  fx.spawnHitSpark(10, 10, 1);
  assert.ok(fx.particles.length > 0);
  fx.update(5);
  assert.equal(fx.getCounts().total, 0);
});

test('各 spawn 方法调用后对应计数增加', () => {
  const cases = [
    ['spawnHitSpark', (f) => f.spawnHitSpark(10, 10, 1), ['particles']],
    ['spawnSlash', (f) => f.spawnSlash(10, 10), ['slashes']],
    ['spawnAfterimage', (f) => f.spawnAfterimage((c) => c.fillRect(0, 0, 1, 1)), ['afterimages']],
    ['spawnEmbers', (f) => f.spawnEmbers(10, 10, 5), ['particles']],
    ['spawnDust', (f) => f.spawnDust(10, 10, 1), ['particles']],
    ['spawnSouls', (f) => f.spawnSouls(10, 10, 5), ['particles']],
    ['spawnExplosion', (f) => f.spawnExplosion(10, 10), ['particles', 'shockwaves']],
    ['spawnShockwave', (f) => f.spawnShockwave(10, 10), ['shockwaves']],
    ['spawnPillar', (f) => f.spawnPillar(10, 10), ['pillars', 'particles']],
    ['spawnMeteor', (f) => f.spawnMeteor(10, 10), ['meteors']],
    ['spawnScorch', (f) => f.spawnScorch(10, 10), ['decals']],
    ['spawnDamageText', (f) => f.spawnDamageText(10, 10, '12'), ['texts']],
    ['spawnText', (f) => f.spawnText(10, 10, 'SOUL'), ['texts']],
    ['spawnBossBurst', (f) => f.spawnBossBurst(10, 10), ['particles', 'shockwaves', 'pillars', 'decals']],
    ['spawnReviveBurst', (f) => f.spawnReviveBurst(10, 10), ['particles', 'shockwaves', 'pillars']]
  ];
  for (const [name, fn, keys] of cases) {
    const fx = newFX();
    assert.equal(fx.getCounts().total, 0);
    fn(fx);
    const after = fx.getCounts();
    for (const k of keys) assert.ok(after[k] > 0, name + ' 应增加 ' + k);
    assert.ok(after.total > 0, name + ' total 应增加');
    assert.equal(after.totalParticles, after.particles);
  }
});

// ===========================================================================
// 三、生成方法细节
// ===========================================================================
test('spawnHitSpark：普通 8–10 个、heavy 16 个、crit 再 +6，朝 dir 方向扇形飞溅', () => {
  // 普通：多种子验证范围与方向
  for (let seed = 1; seed <= 25; seed++) {
    const fx = new FXSystem({ seed: seed });
    fx.spawnHitSpark(100, 100, 1);
    const sparks = fx.particles.filter((p) => p.kind === 'spark');
    const cores = fx.particles.filter((p) => p.kind === 'core');
    assert.ok(sparks.length >= 8 && sparks.length <= 10, '普通火花数 ' + sparks.length);
    assert.ok(cores.length >= 2 && cores.length <= 4, '核心闪点数 ' + cores.length);
    assert.equal(fx.particles.length, sparks.length + cores.length);
    for (const p of sparks) {
      assert.ok(p.life >= 0.12 && p.life <= 0.35, '火花寿命 ' + p.life);
      assert.equal(p.colors[0], '#ffffff', '由白起');
      assert.ok(p.vx > 0, 'dir=1 应向右飞溅');
      assert.ok(p.x >= 98 && p.x <= 102 && p.y >= 98 && p.y <= 102, '从命中点附近出发');
    }
    for (const p of cores) {
      assert.ok(p.life >= 0.12 && p.life <= 0.2, '核心闪点寿命 ' + p.life);
      assert.equal(p.colors[0], '#ffffff', '白色核心闪点');
    }
  }
  // heavy：恰好 16 个火花（+ 4 核心闪点），更快
  const fxH = new FXSystem({ seed: 5 });
  fxH.spawnHitSpark(100, 100, 1, { heavy: true });
  assert.equal(fxH.particles.filter((p) => p.kind === 'spark').length, 16);
  assert.equal(fxH.particles.filter((p) => p.kind === 'core').length, 4);
  assert.ok(fxH.particles.every((p) => p.life > 0 && p.life <= 0.35));
  // crit：同种子下火花比普通多 6
  const fxN = new FXSystem({ seed: 9 });
  fxN.spawnHitSpark(100, 100, 1);
  const fxC = new FXSystem({ seed: 9 });
  fxC.spawnHitSpark(100, 100, 1, { crit: true });
  assert.equal(
    fxC.particles.filter((p) => p.kind === 'spark').length,
    fxN.particles.filter((p) => p.kind === 'spark').length + 6
  );
  assert.equal(fxC.particles.filter((p) => p.kind === 'core').length, 4);
  // heavy + crit = 16 + 6
  const fxHC = new FXSystem({ seed: 11 });
  fxHC.spawnHitSpark(100, 100, 1, { heavy: true, crit: true });
  assert.equal(fxHC.particles.filter((p) => p.kind === 'spark').length, 22);
  // dir=-1 向左飞溅
  const fxL = new FXSystem({ seed: 3 });
  fxL.spawnHitSpark(100, 100, -1);
  assert.ok(fxL.particles.filter((p) => p.kind === 'spark').every((p) => p.vx < 0), 'dir=-1 应向左飞溅');
  // opts.count 覆盖基础数量；自定义颜色参与调色板
  const fxCount = new FXSystem({ seed: 1 });
  fxCount.spawnHitSpark(0, 0, 1, { count: 3, color: '#66e6ff' });
  assert.equal(fxCount.particles.filter((p) => p.kind === 'spark').length, 3);
  assert.ok(fxCount.particles.some((p) => p.colors.includes('#66e6ff')));
  // 大 dt 后全部过期
  fxCount.update(5);
  assert.equal(fxCount.particles.length, 0);
});

test('spawnSlash：内置全部 style 预设（半径/层数/寿命/配色/残弧/错位交叉）', () => {
  const fx = newFX();
  fx.spawnSlash(100, 100); // 默认 style='light'
  assert.equal(fx.slashes.length, 1);
  const light = fx.slashes[0];
  assert.equal(light.style, 'light');
  assert.equal(light.radius, 40);
  assert.equal(light.layers, 3);
  assert.ok(light.life >= 0.12 && light.life <= 0.18);
  assert.deepEqual(light.colors, ['#ff8a3d', '#ffd166', '#fff8e0'], '外橙、中金、内白');
  assert.equal(light.facing, 1);
  assert.equal(light.delay, 0);

  fx.clear();
  fx.spawnSlash(100, 100, { style: 'light3' });
  assert.equal(fx.slashes[0].radius, 50);
  assert.equal(fx.slashes[0].layers, 3);
  assert.ok(fx.slashes[0].life >= 0.12 && fx.slashes[0].life <= 0.18);
  assert.ok(fx.particles.length > 0, 'light3 带少量拖尾火星');

  fx.clear();
  fx.spawnSlash(100, 100, { style: 'heavy' });
  assert.equal(fx.slashes.length, 2, 'heavy 带一条延迟残弧');
  assert.equal(fx.slashes[0].radius, 56);
  assert.ok(fx.slashes[0].width > light.width * 2, 'heavy 更宽');
  assert.equal(fx.slashes[0].delay, 0);
  assert.equal(fx.slashes[1].delay, 0.03, '残弧延迟 0.03s');
  assert.equal(fx.slashes[0].colors[0], '#ff9a3c');
  assert.equal(fx.slashes[0].colors[fx.slashes[0].colors.length - 1], '#ffffff', 'heavy 偏白金色');

  fx.clear();
  fx.spawnSlash(100, 100, { style: 'skill_ember' });
  assert.equal(fx.slashes.length, 1);
  assert.equal(fx.slashes[0].radius, 62);
  assert.ok(fx.slashes[0].width >= 10, '余烬斩更厚');
  assert.ok(fx.slashes[0].layers >= 4);
  assert.ok(fx.slashes[0].colors.includes('#e5484d') || fx.slashes[0].colors.includes('#b3121f'), '炽橙→赤红');
  assert.ok(fx.slashes[0].colors.includes('#ffd166'), '金色高光');
  assert.ok(fx.particles.filter((p) => p.kind === 'ember').length >= 5, '金色火星拖尾');

  fx.clear();
  fx.spawnSlash(100, 100, { style: 'skill_shadow' });
  assert.ok(fx.slashes.length >= 2 && fx.slashes.length <= 3, '影袭 2–3 道错位交叉弧');
  assert.ok(fx.slashes[0].colors.includes('#9b6bff') || fx.slashes[0].colors.includes('#66e6ff'));
  assert.ok(fx.slashes.every((s) => s.width <= 4), '影袭弧线细长锐利');
  assert.ok(fx.slashes[1].radius !== fx.slashes[0].radius, '错位半径');
  assert.ok(fx.slashes[1].delay > 0, '错位延迟');

  fx.clear();
  fx.spawnSlash(100, 100, { style: 'skill_skyfall' });
  assert.equal(fx.slashes[0].radius, 92);
  assert.ok(fx.slashes[0].width >= 12);
  assert.ok(fx.slashes[0].colors.includes('#ffffff'), '金白亮芯');
  assert.ok(fx.slashes[0].life > 0.3, '大招停留更久');

  fx.clear();
  fx.spawnSlash(100, 100, { style: 'skill_finale' });
  assert.ok(fx.slashes.length >= 2, '终式多层 + 残弧');
  assert.equal(fx.slashes[0].radius, 84);
  assert.ok(fx.slashes[0].colors.includes('#e5484d'), '赤红层');
  assert.ok(fx.slashes[0].colors.includes('#ffffff'), '白金层');

  fx.clear();
  fx.spawnSlash(100, 100, { style: 'boss' });
  assert.equal(fx.slashes[0].radius, 80);
  assert.ok(fx.slashes[0].colors.some((c) => ['#3d0a14', '#7a1020', '#c81e32'].includes(c)), '暗红/血色系');
  fx.clear();
  fx.spawnSlash(100, 100, { style: 'boss', radius: 95 });
  assert.equal(fx.slashes[0].radius, 95, 'Boss 半径可由调用方传入');

  // 未知 style 回退 light 不抛错
  fx.clear();
  fx.spawnSlash(0, 0, { style: 'nope' });
  assert.equal(fx.slashes[0].style, 'nope');
  assert.equal(fx.slashes[0].radius, 40);
});

test('spawnSlash：facing 水平镜像、自定义角度/life/color/innerColor/layers/tilt', () => {
  const fx = newFX();
  fx.spawnSlash(100, 100, { style: 'light', facing: 1 });
  const right = fx.slashes[0];
  fx.clear();
  fx.spawnSlash(100, 100, { style: 'light', facing: -1 });
  const left = fx.slashes[0];
  assert.equal(left.facing, -1);
  assert.ok(Math.abs(left.startAngle - (Math.PI - right.startAngle)) < 1e-9, 'startAngle 水平镜像');
  assert.ok(Math.abs(left.endAngle - (Math.PI - right.endAngle)) < 1e-9, 'endAngle 水平镜像');
  assert.ok(Math.abs(Math.cos(left.startAngle) + Math.cos(right.startAngle)) < 1e-9, 'x 分量反向');
  assert.ok(Math.abs(Math.sin(left.startAngle) - Math.sin(right.startAngle)) < 1e-9, 'y 分量相同');
  // 默认弧从后上方扫到前下方（facing=1：起点在圆心左上，终点在圆心右下）
  const sx = 100 + Math.cos(right.startAngle) * right.radius;
  const sy = 100 + Math.sin(right.startAngle) * right.radius;
  const ex = 100 + Math.cos(right.endAngle) * right.radius;
  const ey = 100 + Math.sin(right.endAngle) * right.radius;
  assert.ok(sx < 100 && sy < 100, 'facing=1 起点应在后上方');
  assert.ok(ex > 100 && ey > 100, 'facing=1 终点应在下前方');
  assert.ok(Math.abs(right.endAngle - right.startAngle) > 2, '默认扫过明显弧长');

  // 自定义
  fx.clear();
  fx.spawnSlash(10, 20, {
    startAngle: 0, endAngle: Math.PI, radius: 30, life: 0.5, width: 6,
    color: '#112233', innerColor: '#ffffff', layers: 4, tilt: 0.25, facing: 1
  });
  const custom = fx.slashes[0];
  assert.equal(custom.startAngle, 0.25);
  assert.equal(custom.endAngle, Math.PI + 0.25);
  assert.equal(custom.radius, 30);
  assert.equal(custom.life, 0.5);
  assert.equal(custom.width, 6);
  assert.equal(custom.colors.length, 4);
  assert.equal(custom.colors[3], '#ffffff', 'innerColor 指定最内层');
  // 提供 color 时按主色合成渐变：外层比主色暗，次内层即主色
  assert.notEqual(custom.colors[0], '#112233');
  assert.ok(parseInt(custom.colors[0].slice(1, 3), 16) < parseInt('11', 16) + 1, '外层应更暗');
  assert.equal(custom.colors[2], '#112233', '次内层为主色');
  // 主开发的实际调用方式：boss + color + innerColor → 外暗内亮、主色在次内层
  fx.clear();
  fx.spawnSlash(0, 0, { style: 'boss', radius: 80, facing: -1, color: '#ff5d5d', innerColor: '#ffe9d6' });
  const bossTinted = fx.slashes[0].colors;
  assert.equal(bossTinted.length, 4);
  assert.equal(bossTinted[2], '#ff5d5d');
  assert.equal(bossTinted[3], '#ffe9d6');
  assert.ok(parseInt(bossTinted[0].slice(1, 3), 16) < 0xff, '外层暗于主色');
  // 非 hex 颜色回退：只替换外层
  fx.clear();
  fx.spawnSlash(0, 0, { style: 'light', color: 'crimson' });
  assert.equal(fx.slashes[0].colors[0], 'crimson');
  // 整圆（0 → 2π）允许调用方指定
  fx.clear();
  fx.spawnSlash(0, 0, { style: 'light', startAngle: 0, endAngle: Math.PI * 2 });
  assert.ok(Math.abs(fx.slashes[0].endAngle - fx.slashes[0].startAngle - Math.PI * 2) < 1e-9);
  // update 后刀光会过期
  fx.update(5);
  assert.equal(fx.slashes.length, 0);
});

test('spawnAfterimage：延迟期间不绘制、按寿命淡出、回调参数正确、上限 32', () => {
  const fx = newFX();
  const seen = [];
  const fn = (ctx, info) => {
    seen.push({ depth: ctx.depth, info: info, alpha: ctx.globalAlpha });
    ctx.fillRect(1, 1, 2, 2);
  };
  fx.spawnAfterimage(fn, { tint: '#66e6ff', life: 0.22, delay: 0.1, alpha: 0.55 });
  assert.equal(fx.afterimages.length, 1);
  const ctx = createFakeCtx();

  fx.renderBack(ctx);
  assert.equal(seen.length, 0, 'delay 期间不绘制');
  assertCtxRestored(ctx, 'afterimage delay');

  fx.update(0.05);
  fx.renderBack(ctx);
  assert.equal(seen.length, 0, '延迟未结束仍不绘制');

  fx.update(0.07); // 累计 0.12：delay 0.1 已过，life = 0.22 - 0.02 = 0.20
  fx.renderBack(ctx);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].info.ghost, true);
  assert.equal(seen[0].info.tint, '#66e6ff');
  assert.ok(Math.abs(seen[0].info.alpha - 0.55 * (0.2 / 0.22)) < 1e-9, 'alpha = alpha * life/maxLife');
  assert.ok(Math.abs(seen[0].alpha - SENTINEL_ALPHA * seen[0].info.alpha) < 1e-9, 'ctx.globalAlpha 叠加调用方原值');
  assert.ok(seen[0].depth >= 1, '回调期间应处于 save 保护中');
  assertCtxRestored(ctx, 'afterimage drawn');

  fx.update(0.1); // life = 0.1
  fx.renderBack(ctx);
  assert.equal(seen.length, 2);
  assert.ok(seen[1].info.alpha < seen[0].info.alpha, '随寿命淡出');
  assert.ok(Math.abs(seen[1].info.alpha - 0.55 * (0.1 / 0.22)) < 1e-9);

  fx.update(0.2);
  assert.equal(fx.afterimages.length, 0, '过期移除');
  fx.renderBack(ctx);
  assert.equal(seen.length, 2, '过期后不再调用 drawFn');

  // 默认参数
  const fxD = newFX();
  fxD.spawnAfterimage(fn);
  const a = fxD.afterimages[0];
  assert.equal(a.tint, '#66e6ff');
  assert.equal(a.life, 0.22);
  assert.equal(a.maxLife, 0.22);
  assert.equal(a.alpha, 0.55);
  assert.equal(a.delay, 0);
  // 连续生成 5–10 个残影全部保留
  const fx5 = newFX();
  for (let i = 0; i < 10; i++) fx5.spawnAfterimage(fn, { life: 0.2 });
  assert.equal(fx5.afterimages.length, 10, '应支持连续生成 10 个残影');
  // 上限 32：超出淘汰最旧
  const fx40 = newFX();
  for (let i = 0; i < 40; i++) {
    const ghost = (c) => c.fillRect(0, 0, 1, 1);
    ghost.id = i;
    fx40.spawnAfterimage(ghost, { life: 1 });
  }
  assert.equal(fx40.afterimages.length, 32);
  assert.equal(fx40.afterimages[0].drawFn.id, 8, '最旧 8 个被淘汰');
  assert.equal(fx40.afterimages[31].drawFn.id, 39);
  // 非法 drawFn 安全
  assert.equal(fx40.spawnAfterimage(null), null);
  assert.equal(fx40.spawnAfterimage('nope'), null);
  assert.equal(fx40.afterimages.length, 32);
});

test('spawnEmbers：默认向上飘散、颜色/寿命默认值、delay 期间不可见、渐暗', () => {
  const fx = newFX();
  const added = fx.spawnEmbers(50, 60, 12);
  assert.equal(added, 12);
  assert.equal(fx.particles.length, 12);
  for (const p of fx.particles) {
    assert.equal(p.kind, 'ember');
    assert.ok(p.vy < 0, '向上');
    assert.ok(p.vx >= -26 && p.vx <= 26);
    assert.ok(p.life > 0 && p.life <= 0.8);
    assert.deepEqual(p.colors, ['#ffb347', '#ff7b3a', '#ffd166']);
    assert.equal(p.gravity, -18);
    assert.ok(p.size >= 1 && p.size <= 2);
  }
  // 向右上运动：update 后位置 y 减小，拖拽使 vx 衰减
  fx.update(0.1);
  for (const p of fx.particles) assert.ok(p.y < 60 + 5, '余烬应上升');
  assert.equal(fx.particles.length, 12);
  fx.update(1);
  assert.equal(fx.particles.length, 0, '全部过期');

  // 自定义参数 + delay
  fx.clear();
  fx.spawnEmbers(0, 0, 5, { colors: ['#fff3c4'], life: 0.5, size: 3, spread: 10, rise: 20, gravity: -10, delay: 0.2 });
  assert.equal(fx.particles.length, 5);
  assert.ok(fx.particles.every((p) => p.colors.length === 1 && p.colors[0] === '#fff3c4' && p.delay >= 0.2));
  const ctx = createFakeCtx();
  fx.render(ctx);
  assert.equal(ctx.calls.filter((c) => c.m === 'fillRect').length, 0, 'delay 期间不渲染');
  assertCtxRestored(ctx, 'embers delayed');
  fx.update(0.25);
  assert.ok(fx.particles.every((p) => p.vy < 0 && p.life > 0 && p.life < 0.5));
  ctx.calls.length = 0;
  fx.render(ctx);
  const rects = ctx.calls.filter((c) => c.m === 'fillRect');
  assert.ok(rects.length > 0);
  assert.ok(rects.every((r) => r.op === 'lighter'), '余烬使用 lighter 加色发亮');
  assert.ok(rects.every((r) => r.alpha > 0 && r.alpha <= 1));
  assertCtxRestored(ctx, 'embers rendered');
  fx.update(1);
  assert.equal(fx.particles.length, 0);
  assert.equal(fx.spawnEmbers(0, 0, 0), 0);
});

test('spawnDust：少量尘块向 dir 反方向低空飘散，寿命 0.25–0.45s', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const fx = new FXSystem({ seed: seed });
    fx.spawnDust(100, 100, 1);
    assert.ok(fx.particles.length >= 6 && fx.particles.length <= 8, '数量 ' + fx.particles.length);
    for (const p of fx.particles) {
      assert.equal(p.kind, 'dust');
      assert.ok(p.vx < 0, 'dir=1 时向反方向（左）飘散');
      assert.ok(p.life >= 0.25 && p.life <= 0.45);
      assert.ok(p.vy < 0, '低空微微扬起');
      assert.ok(p.alpha < 0.8, '半透明尘');
    }
    const fxL = new FXSystem({ seed: seed });
    fxL.spawnDust(100, 100, -1);
    assert.ok(fxL.particles.every((p) => p.vx > 0), 'dir=-1 时向右飘散');
  }
  // 默认 dir 按 1 处理；自定义颜色/数量
  const fx = newFX();
  fx.spawnDust(50, 50);
  assert.ok(fx.particles.every((p) => p.vx < 0));
  fx.clear();
  fx.spawnDust(50, 50, 1, { count: 2, colors: ['#9a8ea6'] });
  assert.equal(fx.particles.length, 2);
  assert.ok(fx.particles.every((p) => p.colors[0] === '#9a8ea6'));
});

test('spawnSouls：无 target 时上升；有 target 时后段沿加速曲线汇聚，寿命 0.5–0.8s', () => {
  const fx = newFX();
  fx.spawnSouls(100, 100, 9);
  assert.equal(fx.particles.length, 9);
  for (const p of fx.particles) {
    assert.equal(p.kind, 'soul');
    assert.ok(p.life >= 0.5 && p.life <= 0.8, '寿命 ' + p.life);
    assert.ok(p.vy < 0, '无 target 时向上');
    assert.ok(!p.home);
    assert.equal(p.colors[0], '#66e6ff', '青蓝起色');
  }
  assert.ok(fx.particles.every((p) => !('hx' in p)));
  fx.update(1.5);
  assert.equal(fx.particles.length, 0);

  // 可选 life 覆盖（主控实际会传 life: 0.7）
  fx.clear();
  fx.spawnSouls(10, 10, 20, { life: 0.7 });
  assert.ok(fx.particles.every((p) => p.life >= 0.7 * 0.85 - 1e-9 && p.life <= 0.7 + 1e-9));

  // 有 target：离散生成 12 个，向目标汇聚
  fx.clear();
  fx.spawnSouls(100, 100, 12, { targetX: 300, targetY: 40 });
  const startDist = fx.particles.map((p) => Math.hypot(p.x - 300, p.y - 40));
  const meanStart = startDist.reduce((a, b) => a + b, 0) / startDist.length;
  assert.ok(fx.particles.every((p) => p.home === true && p.hx === 300 && p.hy === 40));
  fx.update(0.3);
  const midDist = fx.particles.map((p) => Math.hypot(p.x - 300, p.y - 40));
  const meanMid = midDist.reduce((a, b) => a + b, 0) / midDist.length;
  assert.ok(midDist.every((d) => Number.isFinite(d)), '位置必须为有限数');
  assert.ok(meanMid < meanStart * 0.92, `魂火应整体靠近目标：${meanStart.toFixed(1)} → ${meanMid.toFixed(1)}`);
  const closer = midDist.filter((d, i) => d < startDist[i]).length;
  assert.ok(closer >= 9, `大部分魂火在靠近目标 (${closer}/12)`);

  // 精确轨迹：u = 0.9 时应走完 81% 位移（二次加速），并带外抛偏移的衰减项
  const fxT = newFX({ seed: 77 });
  fxT.spawnSouls(100, 100, 1, { targetX: 300, targetY: 40, spread: 20, rise: 30 });
  const q = fxT.particles[0];
  const L = q.life, D = q.delay;
  const u = 0.9;
  const expX = q.hsx + (q.hx - q.hsx) * u * u + q.hox * (1 - u) * (1 - u);
  const expY = q.hsy + (q.hy - q.hsy) * u * u + q.hoy * (1 - u) * (1 - u);
  fxT.update(D + L * u);
  assert.equal(fxT.particles.length, 1);
  assert.ok(Math.abs(q.x - expX) < 1e-6, 'x 轨迹 = 出生点 + 位移(二次加速) + 外抛偏移衰减');
  assert.ok(Math.abs(q.y - expY) < 1e-6, 'y 轨迹 = 出生点 + 位移(二次加速) + 外抛偏移衰减');
  const d09 = Math.hypot(q.x - 300, q.y - 40);
  const d00 = Math.hypot(q.hsx - 300, q.hsy - 40);
  assert.ok(d09 < d00 * 0.25, `u=0.9 时应已很接近目标 (${d09.toFixed(1)} vs ${d00.toFixed(1)})`);
  // 后段加速：u=0.8 → u=1.0 这最后 20% 寿命内扫过的位移 = (1 - 0.64) = 36% 全程，
  // 而最初 20% 寿命内只有 4% 全程（二次曲线），后段明显加速
  assert.ok((1 - 0.8 * 0.8) > 8 * (0.2 * 0.2));
  fxT.update(L * 0.2); // 越过寿命终点 → 吸收完成并移除
  assert.equal(fxT.particles.length, 0, '到达目标/寿命结束后移除');
});

test('spawnExplosion：核心闪斑 + 20–30 放射火花/碎片 + 余烬 + 烟尘 + 冲击环', () => {
  const fx = newFX();
  fx.spawnExplosion(200, 140);
  const c = fx.getCounts();
  assert.equal(c.shockwaves, 1);
  assert.ok(c.particles >= 30 && c.particles <= 60, '粒子总数 ' + c.particles);
  const kinds = new Set(fx.particles.map((p) => p.kind));
  for (const k of ['core', 'spark', 'shard', 'ember', 'smoke']) {
    assert.ok(kinds.has(k), '缺少 ' + k);
  }
  const radial = fx.particles.filter((p) => p.kind === 'spark' || p.kind === 'shard');
  assert.ok(radial.length >= 20 && radial.length <= 30, '放射火花/碎片 ' + radial.length);
  assert.ok(radial.some((p) => p.vx > 0) && radial.some((p) => p.vx < 0), '左右放射');
  assert.ok(radial.some((p) => p.vy > 0) && radial.some((p) => p.vy < 0), '上下放射');
  for (const p of radial) {
    assert.ok(p.life >= 0.25 && p.life <= 0.6, '火花/碎片寿命 ' + p.life);
    assert.ok(p.x >= 200 - 12 && p.x <= 200 + 12);
    assert.ok(p.y >= 140 - 12 && p.y <= 140 + 12);
  }
  for (const p of fx.particles) {
    assert.ok(p.life > 0 && p.life <= 0.6, '所有元素寿命上限 0.6s: ' + p.kind + ' ' + p.life);
    if (p.kind !== 'core') assert.ok(p.life >= 0.25, p.kind + ' 寿命应 ≥ 0.25: ' + p.life);
  }
  const cores = fx.particles.filter((p) => p.kind === 'core');
  assert.equal(cores.length, 3, '白金色核心闪斑');
  assert.equal(cores[0].colors[0], '#ffffff');
  const ring = fx.shockwaves[0];
  assert.equal(ring.color, '#ffd166');
  assert.equal(ring.flattened, 0.35, '冲击环椭圆压扁');
  assert.equal(ring.x, 200);
  assert.equal(ring.y, 140);
  assert.ok(ring.radius > 56 && ring.radius <= 90);

  // 自定义：radius / count / ring=false / colors / life
  fx.clear();
  fx.spawnExplosion(0, 0, { radius: 80, count: 10, ring: false, colors: ['#ffffff', '#ffd166', '#ff8a3d', '#e5484d'], life: 0.3 });
  assert.equal(fx.shockwaves.length, 0, 'ring=false 不生成冲击环');
  const radial2 = fx.particles.filter((p) => p.kind === 'spark' || p.kind === 'shard');
  assert.equal(radial2.length, 10, 'count 指定放射火花数');
  assert.ok(radial2.every((p) => p.life > 0 && p.life <= 0.6));
  assert.ok(radial2.every((p) => p.colors[0] === '#ffffff'));
  // 更大半径 → 更快飞散
  const fxSmall = newFX();
  fxSmall.spawnExplosion(0, 0, { radius: 28 });
  const speedOf = (f) => {
    const r = f.particles.filter((p) => p.kind === 'spark' || p.kind === 'shard');
    return r.reduce((a, p) => a + Math.hypot(p.vx, p.vy), 0) / r.length;
  };
  assert.ok(speedOf(fx) > speedOf(fxSmall) * 1.1, '半径越大火花越快');
  fx.update(5);
  assert.equal(fx.getCounts().total, 0);
});

test('spawnShockwave：默认参数入队，按 delay/life 正确过期', () => {
  const fx = newFX();
  fx.spawnShockwave(10, 20);
  assert.equal(fx.shockwaves.length, 1);
  const w = fx.shockwaves[0];
  assert.equal(w.x, 10);
  assert.equal(w.y, 20);
  assert.equal(w.radius, 90);
  assert.equal(w.life, 0.32);
  assert.equal(w.maxLife, 0.32);
  assert.equal(w.color, '#ffd166');
  assert.equal(w.width, 3);
  assert.equal(w.flattened, 0.35);
  assert.equal(w.fill, 0.12);
  assert.equal(w.delay, 0);
  fx.spawnShockwave(0, 0, { radius: 50, life: 0.2, color: '#66e6ff', width: 2, flattened: 0.3, fill: 0, delay: 0.15 });
  assert.equal(fx.shockwaves.length, 2);
  assert.equal(fx.shockwaves[1].color, '#66e6ff');
  assert.equal(fx.shockwaves[1].fill, 0);
  fx.update(0.31);
  assert.equal(fx.shockwaves.length, 2, '第一个还剩 0.01，第二个 delay 已过还剩 0.04');
  assert.equal(fx.shockwaves[1].delay, 0);
  fx.update(0.02);
  assert.equal(fx.shockwaves.length, 1, '第一个过期');
  assert.equal(fx.shockwaves[0].color, '#66e6ff', '第二个仍在');
  fx.update(0.5);
  assert.equal(fx.shockwaves.length, 0);
});

test('spawnPillar：默认尺寸/寿命/颜色、向上喷余烬，delay 期间不绘制', () => {
  const fx = newFX();
  fx.spawnPillar(120, 200);
  assert.equal(fx.pillars.length, 1);
  const pl = fx.pillars[0];
  assert.equal(pl.x, 120);
  assert.equal(pl.y, 200);
  assert.equal(pl.height, 110);
  assert.equal(pl.width, 26);
  assert.equal(pl.life, 0.45);
  assert.equal(pl.delay, 0);
  assert.deepEqual(pl.colors, ['#fff3c4', '#ffd166', '#ff7b3a']);
  assert.ok(fx.particles.length > 0, '应向上喷余烬');
  assert.ok(fx.particles.every((p) => p.kind === 'ember' && p.vy < 0));

  const ctx = createFakeCtx();
  fx.update(0.1); // 生成当帧 p=0（高度为 0）不可见；推进一点后才窜起
  fx.render(ctx);
  const rects = ctx.calls.filter((c) => c.m === 'fillRect');
  assert.ok(rects.length > 0, '火柱应绘制多层矩形');
  assert.ok(ctx.calls.some((c) => c.m === 'ellipse' && c.x === 120 && c.y === 200), '底部应有地面光晕');
  assert.ok(ctx.calls.filter((c) => c.m === 'fillRect' && c.op === 'lighter').length > 0, '火柱使用加色发亮');
  assert.ok(rects.every((r) => r.x < 120 + 14 && r.x + r.w > 120 - 14), '围绕底部中心');
  assert.ok(rects.some((r) => r.fillStyle === '#fff3c4'), '含白金亮芯');
  assert.ok(rects.some((r) => r.fillStyle === '#ff7b3a'), '含外层橙');
  // 火柱中轴：底部更宽、顶部更窄
  const y200 = ctx.calls.filter((c) => c.m === 'fillRect' && c.fillStyle === '#ff7b3a');
  const bottom = y200.filter((r) => r.y > 200 - 25 && r.y <= 200);
  const top = y200.filter((r) => r.y < 200 - 80);
  assert.ok(bottom.length > 0 && top.length > 0);
  assert.ok(Math.max(...bottom.map((r) => r.w)) > Math.max(...top.map((r) => r.w)), '底部更宽');
  assertCtxRestored(ctx, 'pillar');

  // 自定义 + delay 期间不绘制
  fx.clear();
  fx.spawnPillar(10, 20, { height: 160, width: 40, life: 0.7, delay: 0.2, colors: ['#ffffff', '#ff0000'], embers: 0 });
  assert.equal(fx.pillars[0].height, 160);
  assert.equal(fx.pillars[0].width, 40);
  assert.equal(fx.pillars[0].life, 0.7);
  assert.equal(fx.pillars[0].delay, 0.2);
  assert.equal(fx.pillars[0].colors.length, 2);
  assert.equal(fx.particles.length, 0);
  ctx.calls.length = 0;
  fx.render(ctx);
  const drawCalls = ctx.calls.filter((c) => ['fillRect', 'fill', 'stroke', 'ellipse', 'arc', 'beginPath'].includes(c.m));
  assert.equal(drawCalls.length, 0, 'delay 期间不绘制');
  assertCtxRestored(ctx, 'pillar delayed');
  fx.update(0.25);
  ctx.calls.length = 0;
  fx.render(ctx);
  assert.ok(ctx.calls.some((c) => c.m === 'fillRect'));
  assertCtxRestored(ctx, 'pillar visible');
  fx.update(1);
  assert.equal(fx.pillars.length, 0);
});

test('spawnMeteor：delay 期间不可见，落地后移除并产生小爆闪；大 dt 不留残影', () => {
  const fx = newFX();
  fx.spawnMeteor(300, 200, { delay: 0.3, startY: 60, life: 0.22, color: '#ff8a3d' });
  assert.equal(fx.meteors.length, 1);
  const m = fx.meteors[0];
  assert.equal(m.x, 300);
  assert.equal(m.y, 200);
  assert.equal(m.startY, 60);
  assert.equal(m.startX, 318, '默认略微斜向（右上 → 落点）');
  assert.equal(m.life, 0.22);
  assert.equal(m.delay, 0.3);

  const ctx = createFakeCtx();
  fx.render(ctx);
  assert.equal(ctx.calls.filter((c) => c.m === 'fillRect').length, 0, 'delay 期间不可见');
  assertCtxRestored(ctx, 'meteor delayed');

  fx.update(0.3); // 恰好到延迟：本帧剩余 0s
  assert.equal(fx.meteors.length, 1);
  assert.equal(fx.meteors[0].delay, 0);
  assert.equal(fx.meteors[0].life, 0.22);
  ctx.calls.length = 0;
  fx.render(ctx);
  assert.ok(ctx.calls.filter((c) => c.m === 'fillRect').length > 0, '延迟结束即出现头部亮核');
  assertCtxRestored(ctx, 'meteor appears');

  fx.update(0.15); // 下落中（life: 0.22 → 0.07，p ≈ 0.68，拖尾已拉开）
  assert.equal(fx.meteors.length, 1);
  assert.ok(fx.meteors[0].life > 0 && fx.meteors[0].life < 0.22);
  assert.equal(fx.particles.length, 0, '未落地前不爆闪');
  ctx.calls.length = 0;
  fx.render(ctx);
  const trailRects = ctx.calls.filter((c) => c.m === 'fillRect');
  assert.ok(trailRects.length > 8, '可见明亮拖尾 + 亮核: ' + trailRects.length);
  assert.ok(trailRects.some((r) => r.fillStyle === '#ffffff'), '白色亮芯');
  assert.ok(trailRects.every((r) => r.op === 'lighter'));
  assert.ok(trailRects.every((r) => r.x >= 280 && r.x <= 330 && r.y >= 40 && r.y <= 210), '轨迹在 start → 落点附近');
  assert.ok(trailRects.some((r) => r.fillStyle === '#ff8a3d'), '火球颜色');
  assertCtxRestored(ctx, 'meteor visible');

  fx.update(0.1); // 剩余 life 0.07，d=0.1 → 落地，rem = 0.03
  assert.equal(fx.meteors.length, 0, '落地后移除');
  assert.ok(fx.particles.length > 0, '落地小爆闪粒子');
  assert.equal(fx.shockwaves.length, 1, '落地小冲击环');
  assert.ok(fx.particles.every((p) => p.life > 0 && p.life <= 0.3), '爆闪寿命已扣除 rem');
  assert.ok(fx.shockwaves[0].life > 0 && fx.shockwaves[0].life <= 0.2);
  fx.update(5);
  assert.equal(fx.getCounts().total, 0, '爆闪也会过期');

  // 大 dt 直接越过整个陨落：不应留下任何爆闪
  fx.clear();
  fx.spawnMeteor(300, 200, { delay: 0.5, life: 0.22 });
  fx.update(5);
  assert.equal(fx.getCounts().total, 0, 'update(5) 不应留下落地爆闪');

  // 恰好落地（rem=0）→ 完整爆闪
  fx.clear();
  fx.spawnMeteor(300, 200, { delay: 0, life: 0.22 });
  fx.update(0.22);
  assert.equal(fx.meteors.length, 0);
  assert.ok(fx.particles.length >= 8);
  assert.equal(fx.shockwaves.length, 1);
  // 垂直下落：startX 默认为 x（slant=0）
  fx.clear();
  const mv = fx.spawnMeteor(100, 150, { slant: 0 });
  assert.equal(mv.startX, 100);
  assert.equal(mv.startY, 10);
  // 大 dt / Infinity 直接清空
  fx.update(Infinity);
  assert.equal(fx.getCounts().total, 0);
});

test('spawnScorch：焦痕入队，renderBack 画暗色椭圆 + 发光裂纹，最后 0.4s 淡出', () => {
  const fx = newFX();
  fx.spawnScorch(150, 180, { radius: 50, life: 2.2, color: '#ff7b3a' });
  assert.equal(fx.decals.length, 1);
  const d = fx.decals[0];
  assert.equal(d.x, 150);
  assert.equal(d.y, 180);
  assert.equal(d.radius, 50);
  assert.equal(d.life, 2.2);
  assert.equal(d.maxLife, 2.2);
  assert.equal(d.color, '#ff7b3a');
  assert.equal(d.flattened, 0.4);
  assert.ok(d.cracks.length >= 4 && d.cracks.length <= 5);

  const ctx = createFakeCtx();
  fx.renderBack(ctx);
  const ellipses = ctx.calls.filter((c) => c.m === 'ellipse');
  assert.ok(ellipses.length >= 2, '暗色焦痕椭圆');
  assert.ok(ellipses.every((e) => e.ry < e.rx), '焦痕压扁为椭圆');
  assert.ok(ellipses.some((e) => e.rx === 50 && Math.abs(e.ry - 20) < 1e-9), '外圈半径与压扁比');
  const fills = ctx.calls.filter((c) => c.m === 'fill');
  assert.ok(fills.some((f) => f.op === 'source-over'), '暗色焦痕用 source-over');
  const strokes = ctx.calls.filter((c) => c.m === 'stroke');
  assert.ok(strokes.length >= 4, '4–5 道余烬裂纹');
  assert.ok(strokes.every((s) => s.op === 'lighter' && s.strokeStyle === '#ff7b3a'));
  assert.ok(ctx.calls.some((c) => c.m === 'fillRect' && c.op === 'lighter'), '裂纹上余烬碎光');
  assertCtxRestored(ctx, 'scorch renderBack');
  // render() 前层不重复绘制焦痕
  ctx.calls.length = 0;
  fx.render(ctx);
  assert.equal(ctx.calls.length, 0, '焦痕只在 renderBack 绘制');
  assertCtxRestored(ctx, 'scorch not in front');

  // 前期不淡出：首个 fill 的 alpha = 0.58
  ctx.calls.length = 0;
  fx.update(1.0);
  fx.renderBack(ctx);
  const a1 = ctx.calls.find((c) => c.m === 'fill').alpha;
  assert.ok(Math.abs(a1 - 0.58) < 1e-9, 'life 1.2 > 0.4 不淡出');
  // 最后 0.4s 线性淡出：life 0.1 → 0.25 倍
  ctx.calls.length = 0;
  fx.update(1.1);
  assert.equal(fx.decals.length, 1);
  assert.ok(Math.abs(fx.decals[0].life - 0.1) < 1e-9);
  fx.renderBack(ctx);
  const a2 = ctx.calls.find((c) => c.m === 'fill').alpha;
  assert.ok(Math.abs(a2 - 0.58 * 0.25) < 1e-9, '淡出 alpha = 0.58 * life/0.4');
  assert.ok(a2 < a1);
  assertCtxRestored(ctx, 'scorch fading');
  fx.update(0.2);
  assert.equal(fx.decals.length, 0, '过期移除');
  ctx.calls.length = 0;
  fx.renderBack(ctx);
  assert.equal(ctx.calls.length, 0);
  assertCtxRestored(ctx, 'scorch gone');
  // update(5) 清空
  fx.spawnScorch(0, 0, { life: 2.2, delay: 1 });
  fx.update(5);
  assert.equal(fx.decals.length, 0);
});

test('spawnDamageText：默认/暴击状态、颜色、弹跳与 opts 覆盖', () => {
  const fx = newFX();
  fx.spawnDamageText(100, 80, '128!');
  let t = fx.texts[0];
  assert.equal(t.text, '128!');
  assert.equal(t.kind, 'damage');
  assert.equal(t.scale, 1);
  assert.equal(t.crit, false);
  assert.equal(t.color, '#ffe9b0');
  assert.equal(t.outline, '#1a1116');
  assert.equal(t.outline2, null);
  assert.equal(t.shadow, '#000000');
  assert.equal(t.life, 0.72);
  assert.equal(t.vy, -26);
  assert.equal(t.vx, 0);
  assert.equal(t.gravity, 40);
  assert.equal(t.delay, 0);
  assert.equal(t.x, 100);
  assert.equal(t.y, 80);
  assert.equal(t.baseX, 100);
  assert.equal(t.baseY, 80);

  fx.clear();
  fx.spawnDamageText(100, 80, 'CRIT', { crit: true });
  t = fx.texts[0];
  assert.equal(t.crit, true);
  assert.equal(t.scale, 2, '暴击默认 scale=2');
  assert.equal(t.color, '#ffd166', '暴击默认更亮颜色');
  assert.ok(t.vy < -26, '暴击弹跳更高');
  assert.equal(t.gravity, 40);
  assert.ok(t.outline2, '暴击带白色外圈（双描边）');
  assert.notEqual(t.outline2, t.color);

  // 自定义覆盖
  fx.clear();
  fx.spawnDamageText(10, 20, 'PARRY', {
    crit: true, scale: 3, color: '#66e6ff', life: 1.0, vy: -10, vx: 12, gravity: 5, delay: 0.2,
    outline: '#000000', shadow: '#111111', outline2: '#ffffff'
  });
  t = fx.texts[0];
  assert.equal(t.scale, 3);
  assert.equal(t.color, '#66e6ff');
  assert.equal(t.life, 1.0);
  assert.equal(t.vy, -10);
  assert.equal(t.vx, 12);
  assert.equal(t.gravity, 5);
  assert.equal(t.delay, 0.2);
  assert.equal(t.outline, '#000000');
  assert.equal(t.shadow, '#111111');
  assert.equal(t.outline2, '#ffffff');
  // 暴击但显式给 scale=1 时以调用方为准
  fx.clear();
  fx.spawnDamageText(0, 0, 'CRIT', { crit: true, scale: 1 });
  assert.equal(fx.texts[0].scale, 1);
  assert.equal(fx.texts[0].color, '#ffd166');
  assert.ok(fx.texts[0].vy < -26);
});

test('spawnText：默认 scale=1 不因暴击放大，颜色可覆盖，支持任意 ASCII', () => {
  const fx = newFX();
  fx.spawnText(50, 60, 'BREAK');
  assert.equal(fx.texts[0].kind, 'text');
  assert.equal(fx.texts[0].scale, 1);
  assert.equal(fx.texts[0].crit, false);
  assert.equal(fx.texts[0].vy, -26);
  assert.equal(fx.texts[0].color, '#ffe9b0');
  assert.equal(fx.texts[0].life, 0.72);
  fx.clear();
  fx.spawnText(50, 60, '+18', { color: '#66e6ff', crit: true, scale: 1 });
  assert.equal(fx.texts[0].scale, 1, 'spawnText 不因 crit 放大');
  assert.equal(fx.texts[0].crit, false);
  assert.equal(fx.texts[0].color, '#66e6ff');
  assert.equal(fx.texts[0].vy, -26);
  assert.equal(fx.texts[0].outline2, null);
  for (const s of ['36!', 'PARRY', 'BREAK', '+18', 'CRIT', 'SOUL', '?', '~', '[[123]]', 'a-z', '中文']) {
    fx.spawnText(0, 0, s);
    assert.equal(fx.texts[fx.texts.length - 1].text, s, '任意文本原样保存: ' + s);
  }
  fx.spawnText(0, 0, null);
  assert.equal(fx.texts[fx.texts.length - 1].text, '');
});

test('飘字运动：出生点 + 位移（上升减速 + 重力 + 水平偏移），后 40% 寿命淡出', () => {
  const fx = newFX();
  const t = fx.spawnDamageText(100, 80, '36!', { vx: 20, vy: -30, gravity: 60, life: 1 });
  fx.update(0.25);
  assert.ok(Math.abs(t.x - (100 + 20 * 0.25)) < 1e-9, '水平位移 = vx * t');
  assert.ok(Math.abs(t.y - (80 - 30 * 0.25 + 0.5 * 60 * 0.25 * 0.25)) < 1e-9, '竖直位移 = vy*t + 0.5*g*t²');
  // 上升减速：0.25s 时竖直速度 vy + g*t 比初速更接近 0
  assert.ok(t.vy + t.gravity * 0.25 > t.vy);
  assert.equal(t.baseX, 100);
  assert.equal(t.baseY, 80);

  const alphasOf = () => {
    const c = createFakeCtx();
    fx.render(c);
    const vals = c.calls.filter((x) => x.m === 'fillRect').map((x) => x.alpha);
    assertCtxRestored(c, 'text alpha');
    return vals;
  };
  // life/maxLife = 0.75 → 不淡出
  let vals = alphasOf();
  assert.ok(vals.length > 0);
  assert.ok(vals.every((a) => a === 1), '前 60% 寿命 alpha=1');
  // life/maxLife = 0.3 → 淡出 alpha = 0.75
  fx.update(0.45);
  vals = alphasOf();
  assert.ok(vals.length > 0);
  assert.ok(vals.every((a) => Math.abs(a - 0.75) < 1e-9), '后 40% 寿命 alpha = ratio/0.4');
  // life/maxLife = 0.1 → alpha = 0.25
  fx.update(0.2);
  vals = alphasOf();
  assert.ok(vals.every((a) => Math.abs(a - 0.25) < 1e-9));
  // 再推进 → 过期
  fx.update(0.2);
  assert.equal(fx.texts.length, 0, '寿命结束移除');
  const c = createFakeCtx();
  fx.render(c);
  assert.equal(c.calls.filter((x) => x.m === 'fillRect').length, 0);
  assertCtxRestored(c, 'text expired');

  // 暴击字默认更大（scale=2 → 亮像素块 2x2）
  fx.clear();
  fx.spawnDamageText(200, 150, 'CRIT', { crit: true });
  const c2 = createFakeCtx();
  fx.render(c2);
  const rects = c2.calls.filter((x) => x.m === 'fillRect');
  assert.ok(rects.length > 0);
  assert.ok(rects.some((r) => r.w === 2 && r.h === 2), '暴击字使用 scale=2');
  assert.ok(rects.some((r) => r.fillStyle === '#ffd166'), '暴击主色 #ffd166');
  assert.ok(rects.some((r) => r.fillStyle === '#fff3c4'), '暴击外描边白色');
  assert.ok(rects.some((r) => r.fillStyle === '#1a1116'), '深色内描边');
  assert.ok(rects.some((r) => r.fillStyle === '#000000'), '阴影');
  assertCtxRestored(c2, 'crit text');

  // delay 期间不绘制
  fx.clear();
  fx.spawnDamageText(100, 100, 'X', { delay: 0.2 });
  const c3 = createFakeCtx();
  fx.render(c3);
  assert.equal(c3.calls.filter((x) => x.m === 'fillRect').length, 0, 'delay 期间不绘制');
  fx.update(0.25);
  c3.calls.length = 0;
  fx.render(c3);
  assert.ok(c3.calls.filter((x) => x.m === 'fillRect').length > 0);
  assertCtxRestored(c3, 'delayed text');
});

test('飘字在 AV.PixelFont 缺失时安全跳过渲染、不抛错', () => {
  const fx = newFX();
  fx.spawnDamageText(100, 100, '36!', { crit: true });
  fx.spawnText(120, 100, 'PARRY');
  const saved = AV.PixelFont;
  AV.PixelFont = undefined;
  const ctx = createFakeCtx();
  try {
    assert.doesNotThrow(() => fx.render(ctx));
    assert.equal(ctx.calls.filter((c) => c.m === 'fillRect').length, 0, '无字体时跳过文字');
    assertCtxRestored(ctx, 'no font');
  } finally {
    AV.PixelFont = saved;
  }
  // 恢复字体后正常绘制
  fx.render(ctx);
  assert.ok(ctx.calls.filter((c) => c.m === 'fillRect').length > 0);
  assertCtxRestored(ctx, 'font restored');
});

test('spawnBossBurst：暗红/金橙大冲击环 + 2–3 道错位火柱 + 大量余烬/碎屑，总粒子 ≤ 120', () => {
  for (const seed of [1, 7, 42]) {
    const fx = new FXSystem({ seed: seed });
    fx.spawnBossBurst(300, 200);
    const c = fx.getCounts();
    assert.ok(c.shockwaves >= 1 && c.shockwaves <= 4, '冲击环 ' + c.shockwaves);
    assert.ok(c.pillars >= 2 && c.pillars <= 3, '火柱 ' + c.pillars);
    assert.ok(c.particles >= 60, '大量粒子: ' + c.particles);
    assert.ok(c.particles <= 120, '总粒子 ' + c.particles + ' 超过 120');
    assert.ok(fx.pillars.every((p) => p.embers === 0), '余烬统一计入预算，避免火柱重复计数');
    assert.ok(fx.particles.some((p) => p.kind === 'core'), '中心闪斑');
    assert.ok(fx.particles.some((p) => p.kind === 'shard' || p.kind === 'spark'), '碎屑');
    assert.ok(fx.particles.some((p) => p.kind === 'ember'), '余烬');
    assert.ok(fx.particles.some((p) => p.kind === 'smoke'), '烟尘');
    assert.ok(fx.shockwaves.some((w) => w.color === '#e5484d'), '暗红冲击环');
    assert.ok(fx.shockwaves.some((w) => w.color === '#ffb347'), '金橙冲击环');
    assert.ok(fx.shockwaves.some((w) => w.flattened < 0.4), '椭圆压扁');
    const xs = fx.pillars.map((p) => p.x);
    assert.ok(xs.includes(300) && xs.some((x) => x < 300) && xs.some((x) => x > 300), '火柱左右错位');
    assert.ok(fx.pillars.some((p) => p.delay > 0), '火柱错峰');
    assert.equal(c.decals, 1, '附带地面焦痕');
    // 更新后不超上限，最终清空
    fx.update(0.1);
    assert.ok(fx.particles.length <= 120);
    fx.update(5);
    assert.equal(fx.getCounts().total, 0);
  }
});

test('spawnReviveBurst：金白光柱 + 扩散光环 + 升腾余烬 + 中心闪斑，总粒子 ≤ 100', () => {
  const fx = newFX();
  fx.spawnReviveBurst(240, 180);
  const c = fx.getCounts();
  assert.ok(c.pillars >= 1 && c.pillars <= 3, '光柱 ' + c.pillars);
  assert.ok(c.shockwaves >= 2 && c.shockwaves <= 4, '扩散光环 ' + c.shockwaves);
  assert.ok(c.particles >= 50 && c.particles <= 100, '粒子数 ' + c.particles);
  assert.ok(fx.particles.some((p) => p.kind === 'core'), '中心闪斑');
  assert.ok(fx.particles.filter((p) => p.kind === 'ember' && p.vy < 0).length >= 40, '大量升腾余烬');
  assert.ok(fx.particles.some((p) => p.kind === 'soul' && p.home === true), '汇聚魂火');
  assert.ok(fx.pillars[0].colors[0].toLowerCase() === '#ffffff', '金白光柱');
  assert.ok(fx.pillars[0].height >= 120, '光柱够高');
  assert.ok(fx.shockwaves.some((s) => s.color === '#fff3c4'));
  assert.ok(fx.pillars.every((p) => p.embers === 0));
  fx.update(0.2);
  assert.ok(fx.particles.length <= 100);
  fx.update(5);
  assert.equal(fx.getCounts().total, 0);
});

// ===========================================================================
// 四、上限 / 过期 / 渲染 / 稳定性
// ===========================================================================
test('maxParticles 硬上限：小上限（40）实例连续/单次大特效后仍 ≤ 40', () => {
  const fx = newFX({ maxParticles: 40 });
  fx.spawnExplosion(100, 100);
  assert.ok(fx.particles.length <= 40);
  fx.spawnBossBurst(100, 100);
  assert.equal(fx.particles.length, 40, '满上限即淘汰最旧，保持 40');
  fx.spawnEmbers(0, 0, 100);
  assert.equal(fx.particles.length, 40);
  fx.spawnReviveBurst(100, 100);
  assert.equal(fx.particles.length, 40);
  fx.spawnSlash(100, 100, { style: 'skill_skyfall' });
  assert.equal(fx.particles.length, 40);
  fx.spawnHitSpark(100, 100, 1, { crit: true, heavy: true });
  assert.equal(fx.particles.length, 40);
  fx.spawnPillar(100, 100);
  assert.equal(fx.particles.length, 40);
  fx.update(0.1);
  assert.ok(fx.particles.length <= 40);
  fx.update(5);
  assert.equal(fx.particles.length, 0);

  // 每个生成方法单独调用都不得突破上限
  const calls = [
    ['spawnHitSpark', (f) => f.spawnHitSpark(0, 0, 1, { crit: true, heavy: true })],
    ['spawnSlash', (f) => f.spawnSlash(0, 0, { style: 'skill_skyfall' })],
    ['spawnEmbers', (f) => f.spawnEmbers(0, 0, 200)],
    ['spawnDust', (f) => f.spawnDust(0, 0, 1, { count: 100 })],
    ['spawnSouls', (f) => f.spawnSouls(0, 0, 100)],
    ['spawnExplosion', (f) => f.spawnExplosion(0, 0, { count: 200 })],
    ['spawnPillar', (f) => f.spawnPillar(0, 0, { embers: 200 })],
    ['spawnBossBurst', (f) => f.spawnBossBurst(0, 0)],
    ['spawnReviveBurst', (f) => f.spawnReviveBurst(0, 0)]
  ];
  for (const [name, fn] of calls) {
    fx.clear();
    fn(fx);
    assert.ok(fx.particles.length <= 40, name + ' 单次调用超过 40: ' + fx.particles.length);
    assert.ok(fx.particles.length > 0, name + ' 应产生粒子');
  }

  // 默认 480 上限下：Boss / 复活总粒子分别 ≤ 120 / ≤ 100（单次大特效也不超上限）
  const big = new FXSystem({ maxParticles: 480, seed: 1 });
  big.spawnBossBurst(0, 0);
  assert.ok(big.particles.length <= 120, 'Boss 爆发 ≤ 120');
  big.clear();
  big.spawnReviveBurst(0, 0);
  assert.ok(big.particles.length <= 100, '复活爆发 ≤ 100');

  // 淘汰最旧：小上限下最新粒子仍在
  const tiny = newFX({ maxParticles: 3 });
  tiny.spawnEmbers(0, 0, 3, { life: 1, delay: 0, colors: ['#111111'] });
  assert.equal(tiny.particles.length, 3);
  const oldest = tiny.particles[0];
  tiny.spawnEmbers(0, 0, 1, { life: 1, delay: 0, colors: ['#222222'] });
  assert.equal(tiny.particles.length, 3);
  assert.ok(!tiny.particles.includes(oldest), '最旧粒子应被淘汰');
  assert.ok(tiny.particles.some((p) => p.colors[0] === '#222222'), '最新粒子应保留');

  // maxParticles = 0 / 负数安全：不产生粒子，也不抛错
  for (const mp of [0, -5]) {
    const zero = newFX({ maxParticles: mp });
    assert.equal(zero.maxParticles, 0);
    zero.spawnExplosion(0, 0);
    zero.spawnEmbers(0, 0, 5);
    zero.spawnBossBurst(100, 100);
    zero.spawnHitSpark(0, 0, 1);
    assert.equal(zero.particles.length, 0);
    zero.update(0.05);
    const ctx = createFakeCtx();
    assert.doesNotThrow(() => zero.renderAll(ctx));
    assertCtxRestored(ctx, 'zero particles');
    zero.update(5);
    assert.equal(zero.getCounts().total, 0);
  }
});

test('update(5) 后所有特效全部清空（含延迟中的陨火/焦痕/飘字/残影），无负 life 残留', () => {
  const fx = newFX();
  spawnEverything(fx);
  // 额外加入带延迟的长寿命对象
  fx.spawnMeteor(400, 200, { delay: 2.0, life: 0.22 });
  fx.spawnDamageText(200, 100, 'SOUL', { delay: 1.0, life: 0.72 });
  fx.spawnScorch(100, 200, { life: 2.2, delay: 0.3 });
  fx.spawnAfterimage(() => {}, { life: 0.3, delay: 0.5 });
  fx.spawnShockwave(100, 100, { delay: 0.4, life: 0.5 });
  fx.spawnPillar(100, 100, { delay: 0.5, life: 0.5 });
  fx.spawnText(100, 100, 'BREAK', { delay: 2.5, life: 1.2 });
  assert.ok(fx.getCounts().total > 0);

  fx.update(5);
  const c = fx.getCounts();
  for (const k of ['particles', 'slashes', 'texts', 'afterimages', 'shockwaves', 'pillars', 'decals', 'meteors', 'totalParticles', 'total']) {
    assert.equal(c[k], 0, k + ' 应为 0');
  }
  checkFinite(fx);
  // 再推进也稳定
  fx.update(5);
  fx.update(0.016);
  assert.equal(fx.getCounts().total, 0);
});

test('大 dt / 非法 dt / 多次 update 稳定：无 NaN、无负 life、逐帧渲染不抛错', () => {
  const fx = newFX();
  const ctx = createFakeCtx();

  // 空状态 update(5) 安全
  fx.update(5);
  assert.equal(fx.getCounts().total, 0);

  // 非法 dt 不改变状态
  spawnEverything(fx);
  const before = fx.getCounts();
  fx.update(0);
  fx.update(-1);
  fx.update(-0.5);
  fx.update(NaN);
  fx.update(undefined);
  fx.update(null);
  fx.update('abc');
  fx.update({});
  assert.deepEqual(fx.getCounts(), before, '非法 dt 不应改变状态');
  assertCtxRestored(ctx, 'invalid dt');

  // 长时间逐帧推进 + 周期生成 + 每帧渲染
  fx.spawnMeteor(300, 200, { delay: 1.5, life: 0.3 });
  fx.spawnScorch(300, 200, { life: 2.2, delay: 0.5 });
  for (let i = 0; i < 400; i++) {
    if (i % 37 === 0) {
      fx.spawnHitSpark(100, 100, i % 2 ? 1 : -1);
      fx.spawnSlash(100, 100, { style: ['light', 'heavy', 'skill_shadow', 'skill_skyfall'][i % 4] });
      fx.spawnEmbers(120, 120, 6);
      fx.spawnDamageText(120, 100, 'CRIT', { crit: true });
      fx.spawnMeteor(200, 150, { delay: 0.1 });
      fx.spawnAfterimage((c) => c.fillRect(0, 0, 1, 1), { delay: 0.02, life: 0.1 });
    }
    fx.update(i % 11 === 0 ? 0.5 : 0.016);
    fx.renderAll(ctx);
    checkFinite(fx);
    assert.ok(fx.particles.length <= fx.maxParticles, '粒子数超上限');
    assertCtxRestored(ctx, 'frame ' + i);
  }
  assert.ok(ctx.maxDepth >= 1);
  // 收尾：一次性推进 10 秒，应全部过期
  fx.update(10);
  assert.equal(fx.getCounts().total, 0, 'update(10) 后应清空');

  // 极大 dt / Infinity 不抛错且清空
  spawnEverything(fx);
  fx.spawnMeteor(300, 200, { delay: 0.4, life: 0.3 });
  assert.doesNotThrow(() => fx.update(1e9));
  assert.equal(fx.getCounts().total, 0, 'update(1e9) 后应清空');
  assertCtxRestored(ctx, 'huge dt');
  spawnEverything(fx);
  assert.doesNotThrow(() => fx.update(Infinity));
  assert.equal(fx.getCounts().total, 0, 'update(Infinity) 后应清空');
  // 之后再次生成仍正常
  fx.spawnHitSpark(10, 10, 1);
  assert.ok(fx.particles.length > 0);
  fx.update(0.05);
  fx.renderAll(ctx);
  checkFinite(fx);
  assertCtxRestored(ctx, 'after huge dt');
});

test('renderBack / render / renderAll 在假 ctx 下不抛错，save/restore 配对且状态不泄漏', () => {
  const fx = newFX();
  const ctx = createFakeCtx();

  // 空状态：不调用任何 ctx 方法
  fx.renderBack(ctx);
  fx.render(ctx);
  fx.renderAll(ctx);
  assert.equal(ctx.calls.length, 0);
  assertCtxRestored(ctx, 'empty render');
  // null / undefined ctx 安全
  assert.doesNotThrow(() => { fx.renderBack(null); fx.render(undefined); fx.renderAll(null); });

  // 全类型特效
  spawnEverything(fx);
  fx.update(0.05);
  for (const method of ['renderBack', 'render', 'renderAll']) {
    ctx.calls.length = 0;
    assert.doesNotThrow(() => fx[method](ctx), method + ' 不应抛错');
    assert.ok(ctx.calls.some((c) => c.m === 'fillRect'), method + ' 应有 fillRect 调用');
    assertCtxRestored(ctx, method);
  }
  // 每个绘制方法都只使用受支持方法（假 ctx 未实现的方法会抛错，这里再确认没有意外调用）
  const allowed = new Set([
    'save', 'restore', 'fillRect', 'beginPath', 'closePath', 'arc', 'ellipse',
    'moveTo', 'lineTo', 'stroke', 'fill', 'translate', 'scale', 'rotate'
  ]);
  ctx.calls.length = 0;
  fx.renderAll(ctx);
  for (const c of ctx.calls) assert.ok(allowed.has(c.m), '未预期的方法调用: ' + c.m);
  // 渲染不改变相机变换（不调用 translate/scale/rotate）
  assert.equal(ctx.calls.some((c) => ['translate', 'scale', 'rotate'].includes(c.m)), false);
  // 使用了 lighter 加色发光，但结束后恢复为调用方状态
  assert.ok(ctx.calls.some((c) => c.op === 'lighter' || c.op === 'source-over'));
  assertCtxRestored(ctx, 'all effect types');

  // renderAll 等价于 renderBack + render（调用序列拼接一致）
  const ctxA = createFakeCtx();
  fx.renderBack(ctxA);
  const nBack = ctxA.calls.length;
  const ctxB = createFakeCtx();
  fx.render(ctxB);
  const nFront = ctxB.calls.length;
  const ctxC = createFakeCtx();
  fx.renderAll(ctxC);
  assert.equal(ctxC.calls.length, nBack + nFront);
  assert.equal(ctxC.maxDepth, Math.max(ctxA.maxDepth, ctxB.maxDepth));
  assertCtxRestored(ctxA, 'renderBack alone');
  assertCtxRestored(ctxB, 'render alone');
  assertCtxRestored(ctxC, 'renderAll');
  assert.ok(ctxB.calls.some((c) => c.op === 'lighter'), '前层使用 lighter 发光');
  assert.ok(ctxA.calls.some((c) => c.m === 'fill'), '后层绘制焦痕');

  // 每层内部 save/restore：分别渲染时全局状态始终还原
  // 极端：只生成粒子并逐帧渲染，确认 lighter 不泄漏
  const fx2 = newFX();
  fx2.spawnEmbers(10, 10, 5);
  const ctx2 = createFakeCtx();
  fx2.update(0.05);
  fx2.render(ctx2);
  assertCtxRestored(ctx2, 'embers only');
  assert.ok(ctx2.calls.some((c) => c.op === 'lighter'));
  // 只生成飘字：不使用 lighter
  const fx3 = newFX();
  fx3.spawnDamageText(50, 50, 'SOUL');
  const ctx3 = createFakeCtx();
  fx3.render(ctx3);
  assertCtxRestored(ctx3, 'text only');
  assert.ok(ctx3.calls.filter((c) => c.m === 'fillRect').every((c) => c.op === 'source-over'));
});

test('spawnSlash 渲染：facing=1 在右侧、facing=-1 水平镜像，分层颜色由外到内由暗到亮', () => {
  const fxR = newFX();
  fxR.spawnSlash(200, 150, { style: 'skill_ember', facing: 1 });
  fxR.update(fxR.slashes[0].maxLife * 0.45);
  const ctxR = createFakeCtx();
  fxR.render(ctxR);
  const rectsR = ctxR.calls.filter((c) => c.m === 'fillRect');
  assert.ok(rectsR.length > 60, '刀光应绘制大量像素块: ' + rectsR.length);
  const meanR = rectsR.reduce((a, r) => a + r.x, 0) / rectsR.length;
  assert.ok(meanR > 200, '朝右弧线重心应在圆心右侧: ' + meanR.toFixed(1));
  const stylesR = new Set(rectsR.map((r) => r.fillStyle));
  assert.ok(stylesR.size >= 4, '多层颜色（赤红→橙→金）');
  assert.ok(stylesR.has('#ffd166'));
  assert.ok(rectsR.every((r) => r.op === 'lighter'), '刀光使用 lighter 发光');
  assert.ok(rectsR.every((r) => r.alpha > 0 && r.alpha <= 1));
  assertCtxRestored(ctxR, 'slash right');

  const fxL = newFX();
  fxL.spawnSlash(200, 150, { style: 'skill_ember', facing: -1 });
  fxL.update(fxL.slashes[0].maxLife * 0.45);
  const ctxL = createFakeCtx();
  fxL.render(ctxL);
  const rectsL = ctxL.calls.filter((c) => c.m === 'fillRect');
  const meanL = rectsL.reduce((a, r) => a + r.x, 0) / rectsL.length;
  assert.ok(meanL < 200, '朝左弧线重心应在圆心左侧: ' + meanL.toFixed(1));
  assertCtxRestored(ctxL, 'slash left');

  // 镜像：以 x=200 为轴，包围盒对称、上下范围一致
  const bbox = (rs) => ({
    minX: Math.min(...rs.map((r) => r.x)),
    maxX: Math.max(...rs.map((r) => r.x + r.w)),
    minY: Math.min(...rs.map((r) => r.y)),
    maxY: Math.max(...rs.map((r) => r.y + r.h))
  });
  const bR = bbox(rectsR);
  const bL = bbox(rectsL);
  assert.ok(Math.abs((bR.minX - 200) + (bL.maxX - 200)) <= 3, '左右镜像包围盒应对称');
  assert.ok(Math.abs((bR.maxX - 200) + (bL.minX - 200)) <= 3, '左右镜像包围盒应对称');
  assert.ok(Math.abs(bR.minY - bL.minY) <= 1, '上下范围一致（不垂直翻转）');
  assert.ok(Math.abs(bR.maxY - bL.maxY) <= 1, '上下范围一致（不垂直翻转）');
  // 刀光自身不出现整圆：无粒子的 light 弧线所有像素都在半径 40 ± 描边厚度内
  const fxLight = newFX();
  fxLight.spawnSlash(200, 150, { style: 'light', facing: 1 });
  fxLight.update(fxLight.slashes[0].maxLife * 0.45);
  const ctxLight = createFakeCtx();
  fxLight.render(ctxLight);
  const lightRects = ctxLight.calls.filter((c) => c.m === 'fillRect');
  assert.ok(lightRects.length > 20);
  for (const r of lightRects) {
    const cx = r.x + r.w / 2 - 200;
    const cy = r.y + r.h / 2 - 150;
    const dist = Math.hypot(cx, cy);
    assert.ok(dist >= 40 - 3 && dist <= 40 + 3, 'light 弧线像素应在半径 40 附近: ' + dist.toFixed(1));
  }
  assertCtxRestored(ctxLight, 'slash light only');

  // 结束前淡出：生命周期末尾 alpha 明显降低
  const fxAlpha = newFX();
  fxAlpha.spawnSlash(100, 100, { style: 'light' });
  const life = fxAlpha.slashes[0].life;
  fxAlpha.update(life * 0.3);
  const c1 = createFakeCtx();
  fxAlpha.render(c1);
  const a1 = Math.max(...c1.calls.filter((c) => c.m === 'fillRect').map((c) => c.alpha));
  fxAlpha.update(life * 0.5); // p = 0.8
  const c2 = createFakeCtx();
  fxAlpha.render(c2);
  const a2 = Math.max(...c2.calls.filter((c) => c.m === 'fillRect').map((c) => c.alpha));
  assert.ok(a2 < a1, '结束前淡出');
  assert.ok(Math.abs(a2 - (1 - (0.8 - 0.5) / 0.5)) < 1e-9, 'p=0.8 → alpha=0.4');
  assertCtxRestored(c1, 'slash fade 1');
  assertCtxRestored(c2, 'slash fade 2');
});

test('冲击环 / 火柱 / 陨火 / 焦痕渲染几何特征（整数像素感 + lighter 发光）', () => {
  const fx = newFX();
  fx.spawnShockwave(100, 80, { radius: 90, life: 0.32, color: '#ffd166', width: 3, flattened: 0.35, fill: 0.12 });
  const ctx = createFakeCtx();
  fx.update(0.1);
  fx.render(ctx);
  const e = ctx.calls.find((c) => c.m === 'ellipse');
  assert.ok(e, '冲击环使用椭圆');
  assert.equal(e.x, 100);
  assert.equal(e.y, 80);
  assert.ok(e.rx > 0 && e.rx < 90, '由小到大扩散中');
  assert.ok(Math.abs(e.ry / e.rx - 0.35) < 1e-9, '压扁比 flattened');
  const f = ctx.calls.find((c) => c.m === 'fill');
  const s = ctx.calls.find((c) => c.m === 'stroke');
  assert.ok(f && f.fillStyle === '#ffd166' && f.alpha > 0 && f.alpha < 0.12 + 1e-9);
  assert.ok(s && s.strokeStyle === '#ffd166' && s.alpha > 0 && s.alpha <= 0.95);
  assert.ok(f.op === 'lighter' && s.op === 'lighter');
  assert.ok(s.lineWidth >= 1);
  assertCtxRestored(ctx, 'shockwave');
  fx.update(5);
  assert.equal(fx.shockwaves.length, 0);

  // 火柱：竖直、多层矩形整数坐标、抖动像素边
  fx.clear();
  fx.spawnPillar(100, 150, { height: 120, width: 30, life: 0.5, embers: 0 });
  fx.update(0.12);
  const c2 = createFakeCtx();
  fx.render(c2);
  const rects = c2.calls.filter((c) => c.m === 'fillRect');
  assert.ok(rects.length >= 6, '多层分段矩形');
  for (const r of rects) {
    assert.ok(Number.isInteger(r.x) && Number.isInteger(r.y) && Number.isInteger(r.w) && Number.isInteger(r.h), '火柱使用整数矩形');
    assert.ok(r.y >= 150 - 125 && r.y + r.h <= 151, '火焰自底部向上');
    assert.ok(r.x + r.w >= 100 - 35 && r.x <= 100 + 35);
  }
  assert.ok(c2.calls.some((c) => c.m === 'fillRect' && c.fillStyle === '#fff3c4' && c.h > 0));
  assertCtxRestored(c2, 'pillar geometry');
});

test('两个 FXSystem 实例状态互相隔离；seed 可复现', () => {
  const a = new FXSystem({ seed: 99 });
  const b = new FXSystem({ seed: 99 });
  a.spawnHitSpark(10, 10, 1);
  assert.ok(a.particles.length > 0);
  assert.equal(b.particles.length, 0, '实例之间不共享粒子池');
  b.spawnHitSpark(10, 10, 1);
  assert.deepEqual(
    a.particles.map((p) => [p.x, p.y, p.vx, p.vy, p.life]),
    b.particles.map((p) => [p.x, p.y, p.vx, p.vy, p.life]),
    '相同 seed 生成序列一致'
  );
  a.clear();
  assert.equal(a.particles.length, 0);
  assert.ok(b.particles.length > 0, 'clear 一个实例不影响另一个');
  // seed() 重设后序列复现
  const c = new FXSystem({ seed: 1 });
  c.spawnEmbers(0, 0, 3);
  const first = c.particles.map((p) => p.x);
  c.clear();
  c.seed(1);
  c.spawnEmbers(0, 0, 3);
  assert.deepEqual(c.particles.map((p) => p.x), first);
});


/* ================= v1.1 新特效与上限 ================= */
test('v1.1 spawnWheel：火轮外环/内环/轮辐入 slashes 且粒子受 maxParticles 约束，update(5) 清空', () => {
  const fx = new AV.FXSystem({ maxParticles: 480, seed: 11 });
  fx.spawnWheel(100, 100, { pulseIndex: 0, radius: 74 });
  assert.ok(fx.slashes.length >= 6);
  assert.ok(fx.particles.length <= 60);
  fx.update(5);
  assert.deepEqual(fx.getCounts(), { particles: 0, slashes: 0, texts: 0, afterimages: 0, shockwaves: 0, pillars: 0, decals: 0, meteors: 0, beams: 0, totalParticles: 0, total: 0 });
});

test('v1.1 spawnBeam：光束入 beams 上限 16，寿命结束清空，_drawBeam 假 ctx 不抛错', () => {
  const fx = new AV.FXSystem({ maxParticles: 480, seed: 12 });
  for (let i = 0; i < 20; i++) fx.spawnBeam(10, 50, 180, 1, { width: 26 });
  assert.equal(fx.beams.length, 16);
  const ctx = createFakeCtx();
  fx.render(ctx);
  fx.update(5);
  assert.equal(fx.beams.length, 0);
});

test('v1.1 spawnScorch 扩展：ringOnly / style shadow 与 spawnScorchLine，clear 清空', () => {
  const fx = new AV.FXSystem({ seed: 13 });
  const ring = fx.spawnScorch(50, 200, { ringOnly: true, innerRatio: 0.55 });
  const shadow = fx.spawnScorch(60, 200, { style: 'shadow' });
  const line = fx.spawnScorchLine(10, 200, 190, 200, { width: 6 });
  assert.equal(ring.ringOnly, true);
  assert.equal(shadow.style, 'shadow');
  assert.equal(line.kind, 'line');
  fx.update(5);
  assert.equal(fx.decals.length, 0);
});

test('v1.1 spawnExecute / spawnCritBurst / spawnKillHeal / spawnWarmthAura / spawnRebirthNova 上限内且可清理', () => {
  const fx = new AV.FXSystem({ maxParticles: 480, seed: 14 });
  fx.spawnExecute(100, 100, 1);
  assert.ok(fx.particles.length <= 60);
  fx.spawnCritBurst(100, 100, 1);
  fx.spawnKillHeal(80, 100, 120, 100, { count: 5 });
  fx.spawnWarmthAura(100, 100);
  const before = fx.particles.length;
  fx.spawnRebirthNova(100, 200, {});
  assert.ok(fx.particles.length <= 480);
  assert.ok(fx.shockwaves.length >= 3);
  assert.ok(fx.pillars.length >= 3);
  assert.ok(before > 0);
  const ctx = createFakeCtx();
  fx.renderAll(ctx);
  fx.update(5);
  assert.equal(fx.particles.length, 0);
  assert.equal(fx.shockwaves.length, 0);
  assert.equal(fx.pillars.length, 0);
});

test('v1.1 setQuality：仅接受 1 / 0.65 / 0.4，非法值回落 1', () => {
  const fx = new AV.FXSystem({ seed: 15 });
  assert.equal(fx.setQuality(0.65), 0.65);
  assert.equal(fx.setQuality(0.4), 0.4);
  assert.equal(fx.setQuality(0.77), 1);
});
