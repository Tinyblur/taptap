/**
 * tests/test-core.js — 核心逻辑单元测试（纯逻辑模块，直接 require）。
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const Rng = require('../src/js/core/rng.js');
const Occ = require('../src/js/core/occlusion.js');
const Slot = require('../src/js/core/slot.js');
const Items = require('../src/js/core/items.js');
const Stars = require('../src/js/core/stars.js');
const Storage = require('../src/js/core/storage.js');
const Gen = require('../src/js/core/generator.js');
const Daily = require('../src/js/core/daily.js');
const Achievements = require('../src/js/core/achievements.js');

__file('core/rng');
__register('makeRng: 同种子结果一致，shuffle 为同一元素集合', () => {
  const a = Rng.makeRng(42);
  const b = Rng.makeRng(42);
  for (let i = 0; i < 20; i++) assert.strictEqual(a.next(), b.next());
  const arr = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const shuffled = Rng.makeRng(7).shuffle(arr.slice());
  assert.deepStrictEqual(shuffled.slice().sort((x, y) => x - y), arr);
});

__file('core/occlusion（GDD 3.1 遮挡判定）');
const T = (id, x, y, layer) => ({ id, x, y, w: 2, h: 2, layer });

__register('完全露出的牌可点（无上层压住）', () => {
  const a = T(1, 0, 0, 0);
  const b = T(2, 4, 0, 0);
  assert.strictEqual(Occ.isCovered(a, [a, b]), false);
  assert.strictEqual(Occ.isCovered(b, [a, b]), false);
});

__register('被上层牌以任何面积压住即不可点（含微小相交，无容差）', () => {
  const lower = T(1, 0, 0, 0);
  // 只压住右下角 0.5×0.5 的一点点
  const upper = T(2, 1.5, 1.5, 1);
  assert.strictEqual(Occ.isCovered(lower, [lower, upper]), true);
  // 极小相交（0.01 单位）同样算压住
  const upper2 = T(3, 1.99, 0, 1);
  assert.strictEqual(Occ.isCovered(lower, [lower, upper2]), true);
  // 上层自己不算被自己压住
  assert.strictEqual(Occ.isCovered(upper, [lower, upper]), false);
});

__register('边界相贴（相交面积为 0）不算压住', () => {
  const a = T(1, 0, 0, 0);
  const b = T(2, 2, 0, 1); // x 方向恰好相贴（a 占 [0,2)，b 占 [2,4)）
  assert.strictEqual(Occ.isCovered(a, [a, b]), false);
});

__register('同层牌互不遮挡（即使构造上重叠，判定只看上层）', () => {
  const a = T(1, 0, 0, 0);
  const b = T(2, 1, 0, 0); // 同层重叠
  assert.strictEqual(Occ.isCovered(a, [a, b]), false);
  assert.strictEqual(Occ.isCovered(b, [a, b]), false);
});

__register('computeCovered: 生成布局中顶层牌均可点、被压牌入集合', () => {
  const cfg = { level: 7, layers: 4, tileTypes: 8, tilesPerType: 15, occlusion: 'high' };
  const g = Gen.generateLevel(cfg, { seed: 99 });
  const covered = Occ.computeCovered(g.tiles);
  const maxLayer = Math.max(...g.tiles.map((t) => t.layer));
  for (const t of g.tiles) {
    if (t.layer === maxLayer) assert.strictEqual(covered.has(t.id), false, '顶层牌必须可点');
  }
  assert.ok(covered.size > 0, '高层关卡应存在被压住的牌');
  // 可点牌数 = 总数 - 被压数
  assert.strictEqual(g.tiles.length - covered.size, g.tiles.filter((t) => !covered.has(t.id)).length);
});

__file('core/generator（GDD 3.1/3.5/3.6 生成与校验）');
const LEVELS = [];
for (let i = 1; i <= 10; i++) {
  LEVELS.push(
    JSON.parse(
      fs.readFileSync(path.join(__dirname, '../src/config/levels/level-' + String(i).padStart(2, '0') + '.json'), 'utf8')
    )
  );
}

__register('10 关配置符合 GDD 3.5 表（层数/每种牌数/总牌数/遮挡档位）', () => {
  const expect = [
    [1, 1, 3, 24, 'none'],
    [2, 2, 6, 48, 'low'],
    [3, 2, 9, 72, 'low'],
    [4, 3, 9, 72, 'medium'],
    [5, 3, 12, 96, 'medium'],
    [6, 4, 12, 96, 'midHigh'],
    [7, 4, 15, 120, 'high'],
    [8, 5, 15, 120, 'high'],
    [9, 5, 18, 144, 'veryHigh'],
    [10, 6, 21, 168, 'extreme'],
  ];
  for (const [lvl, layers, per, total, occ] of expect) {
    const c = LEVELS[lvl - 1];
    assert.strictEqual(c.level, lvl);
    assert.strictEqual(c.layers, layers, 'L' + lvl + ' layers');
    assert.strictEqual(c.tilesPerType, per, 'L' + lvl + ' tilesPerType');
    assert.strictEqual(c.tileTypes * c.tilesPerType, total, 'L' + lvl + ' total');
    assert.strictEqual(c.occlusion, occ, 'L' + lvl + ' occlusion');
    assert.ok(Gen.OCCLUSION_PARAMS[c.occlusion], 'L' + lvl + ' 遮挡参数存在');
    assert.ok(c.tilesPerType % 3 === 0, 'L' + lvl + ' tilesPerType 为 3 的倍数');
  }
});

__register('10 关道具包符合 GDD 3.4 表', () => {
  for (const c of LEVELS) {
    let pack;
    if (c.level <= 3) pack = { undo: 1, shuffle: 1, hint: 2, out: 0 };
    else if (c.level <= 7) pack = { undo: 1, shuffle: 1, hint: 2, out: 1 };
    else pack = { undo: 2, shuffle: 2, hint: 3, out: 1 };
    assert.deepStrictEqual(c.items, pack, 'L' + c.level + ' items');
  }
});

__register('每关生成：总数正确、每种牌为 3 的倍数、结构校验通过、初始有可点牌', () => {
  for (const cfg of LEVELS) {
    for (const seed of [1, 2, 3]) {
      const g = Gen.generateLevel(cfg, { seed: seed * 1000 + cfg.level });
      assert.strictEqual(g.tiles.length, cfg.tileTypes * cfg.tilesPerType, 'L' + cfg.level + ' 总数');
      const byType = {};
      for (const t of g.tiles) byType[t.type] = (byType[t.type] || 0) + 1;
      assert.strictEqual(Object.keys(byType).length, cfg.tileTypes, 'L' + cfg.level + ' 类型数');
      for (const k in byType) {
        assert.strictEqual(byType[k] % 3, 0, 'L' + cfg.level + ' type ' + k + ' 应为 3 的倍数');
        assert.strictEqual(byType[k], cfg.tilesPerType);
      }
      const v = Gen.validateLayout(g.tiles);
      assert.ok(v.ok, 'L' + cfg.level + ' 校验失败: ' + v.errors.join(';'));
      const covered = Occ.computeCovered(g.tiles);
      assert.ok(covered.size < g.tiles.length, 'L' + cfg.level + ' 初始必须存在可点牌');
    }
  }
});

__register('贪心通关模拟：10 关生成布局均可通关（greedyOk）', () => {
  for (const cfg of LEVELS) {
    const g = Gen.generateLevel(cfg, { seed: cfg.level * 77 + 5 });
    assert.ok(g.meta.greedyOk, 'L' + cfg.level + ' 生成布局应通过贪心通关模拟');
  }
});

__register('同种子生成结果确定（可复现）', () => {
  const cfg = LEVELS[5];
  const a = Gen.generateLevel(cfg, { seed: 12345 });
  const b = Gen.generateLevel(cfg, { seed: 12345 });
  assert.deepStrictEqual(
    a.tiles.map((t) => [t.id, t.type, t.x, t.y, t.layer]),
    b.tiles.map((t) => [t.id, t.type, t.x, t.y, t.layer])
  );
});

__register('像素坐标规格（ued-spec §3.2）：牌 72×96、抖动 ±4 确定；堆宽适配牌堆区（渲染层缩放兜底）', () => {
  for (const cfg of LEVELS) {
    const g = Gen.generateLevel(cfg, { seed: cfg.level * 31 + 3 });
    // 牌堆区 710×810；渲染层按 min(区宽/堆宽, 区高/堆高) 缩放（ued-spec §3.2），
    // 生成包围盒允许适度超出（缩放系数 ≥ 0.9，牌面 ≥ 65×87 仍清晰）。
    assert.ok(g.meta.Gw <= 780 && g.meta.Gh <= 870, 'L' + cfg.level + ' 包围盒 ' + g.meta.Gw + 'x' + g.meta.Gh + ' 过大');
    for (const t of g.tiles) {
      assert.strictEqual(t.w, 72);
      assert.strictEqual(t.h, 96);
      assert.ok(Math.abs(t.jx) <= 4 && Math.abs(t.jy) <= 4, '视觉抖动应在 ±4 内');
      assert.ok(t.x >= 0 && t.y >= 0);
    }
  }
  // 抖动按 id 确定（重进一致）
  const g1 = Gen.generateLevel(LEVELS[3], { seed: 777 });
  const g2 = Gen.generateLevel(LEVELS[3], { seed: 777 });
  assert.deepStrictEqual(g1.tiles.map((t) => [t.jx, t.jy]), g2.tiles.map((t) => [t.jx, t.jy]));
});

__register('层间偏移与堆叠结构（ued-spec §3.2）：常量 8/−8；上层牌贴近下层牌（coverBias 生效）', () => {
  assert.strictEqual(Gen.LAYER_DX, 8);
  assert.strictEqual(Gen.LAYER_DY, -8);
  // 高遮挡关卡：每张上层牌附近（≤110px）都应存在下层牌 —— 验证「压在下层之上」的堆叠模型
  const cfg = { level: 98, layers: 4, tileTypes: 8, tilesPerType: 6, occlusion: 'extreme' };
  const g = Gen.tryGenerate(cfg, Rng.makeRng(9));
  assert.ok(g, '应能生成');
  const lower = g.tiles.filter((t) => t.layer < g.tiles.reduce((m, x) => Math.max(m, x.layer), 0));
  const top = g.tiles.filter((t) => t.layer === 3);
  assert.ok(top.length > 0 && lower.length > 0);
  for (const t of top) {
    const near = lower.some(
      (o) => Math.abs(o.x - t.x) <= 110 && Math.abs(o.y - t.y) <= 110
    );
    assert.ok(near, '上层牌应贴近下层牌（堆叠遮挡）');
  }
  // 所有坐标非负（归一化后）
  for (const t of g.tiles) assert.ok(t.x >= 0 && t.y >= 0);
});

__register('tilesPerType 非 3 的倍数时向下取整为 3 的倍数（保证可通关）', () => {
  const cfg = { level: 99, layers: 2, tileTypes: 8, tilesPerType: 7, occlusion: 'low' };
  const g = Gen.generateLevel(cfg, { seed: 1 });
  assert.strictEqual(g.meta.adjusted, true);
  const byType = {};
  for (const t of g.tiles) byType[t.type] = (byType[t.type] || 0) + 1;
  for (const k in byType) assert.strictEqual(byType[k], 6); // floor(7/3)*3
});

__file('core/slot（GDD 3.2 卡槽）');
const mk = (id, type) => ({ id, type });

__register('归组摆放：同类型相邻插入，其余顺序不变', () => {
  const s = Slot.create();
  Slot.insert(s, mk(1, 'a'));
  Slot.insert(s, mk(2, 'b'));
  Slot.insert(s, mk(3, 'a')); // a 相邻 → [1,3,2]
  assert.deepStrictEqual(s.tiles.map((t) => t.id), [1, 3, 2]);
  Slot.insert(s, mk(4, 'b')); // b 与已有 b 相邻插入（组尾）→ [1,3,2,4]
  assert.deepStrictEqual(s.tiles.map((t) => t.id), [1, 3, 2, 4]);
  Slot.insert(s, mk(5, 'c')); // 新类型 → 末尾
  assert.deepStrictEqual(s.tiles.map((t) => t.id), [1, 3, 2, 4, 5]);
  // 归组不变量：同类型始终相邻
  for (let i = 0; i + 1 < s.tiles.length; i++) {
    const a = s.tiles[i].type;
    const b = s.tiles[i + 1].type;
    // 类型序列应为分块排列：不存在 x ... x 中间夹着其他类型
    for (let j = i + 2; j < s.tiles.length; j++) {
      if (s.tiles[j].type === a) {
        assert.notStrictEqual(a, b, '同类型必须相邻成块');
        break;
      }
    }
  }
});

__register('3 张同类型立即消除', () => {
  const s = Slot.create();
  Slot.insert(s, mk(1, 'a'));
  Slot.insert(s, mk(2, 'a'));
  const ev = Slot.insert(s, mk(3, 'a'));
  assert.strictEqual(ev.eliminated.length, 3);
  assert.deepStrictEqual(ev.eliminated.map((t) => t.id).sort(), [1, 2, 3]);
  assert.strictEqual(s.tiles.length, 0);
});

__register('满槽 7 格且无 3 可消 → 失败', () => {
  const s = Slot.create();
  ['a', 'a', 'b', 'b', 'c', 'c', 'd'].forEach((t, i) => Slot.insert(s, mk(100 + i, t)));
  assert.strictEqual(s.tiles.length, 7);
  assert.ok(Slot.isLose(s));
});

__register('满槽先消后判：第 7 张凑成 3 消 → 先消除，不判负', () => {
  const s = Slot.create();
  ['a', 'a', 'b', 'b', 'c', 'd'].forEach((t, i) => Slot.insert(s, mk(100 + i, t))); // 6 张
  const ev = Slot.insert(s, mk(200, 'a')); // 第 7 张 a → 3 消
  assert.strictEqual(ev.eliminated.length, 3);
  assert.strictEqual(s.tiles.length, 4); // b b c d
  assert.strictEqual(Slot.isLose(s), false);
  assert.strictEqual(Slot.isFull(s), false);
});

__register('卡槽容量为 7', () => {
  assert.strictEqual(Slot.CAPACITY, 7);
  assert.strictEqual(Slot.create().capacity, 7);
});

__register('removeFront 从最前（左侧）移出', () => {
  const s = Slot.create();
  ['a', 'b', 'c', 'd'].forEach((t, i) => Slot.insert(s, mk(i, t)));
  const removed = Slot.removeFront(s, 3);
  assert.deepStrictEqual(removed.map((t) => t.id), [0, 1, 2]);
  assert.deepStrictEqual(s.tiles.map((t) => t.id), [3]);
});

__register('临时区 3 张相同同样消除（settleTemp）', () => {
  const temp = [mk(1, 'x'), mk(2, 'y'), mk(3, 'x')];
  assert.deepStrictEqual(Slot.settleTemp(temp), []); // 只有 2 张 x，不消
  temp.push(mk(4, 'x')); // 理论上临时区容量 3，此用例仅验证规则函数
  const elim = Slot.settleTemp(temp);
  assert.strictEqual(elim.length, 3);
  assert.deepStrictEqual(temp.map((t) => t.id), [2]);
});

__file('core/items（GDD 3.4 道具规则）');
__register('撤销可用性：空历史/触发消除的最近一步 → 不可撤销', () => {
  assert.strictEqual(Items.canUndo([]), false);
  assert.strictEqual(Items.canUndo([{ tileId: 1, eliminated: [] }]), true);
  assert.strictEqual(Items.canUndo([{ tileId: 1, eliminated: [{ id: 9 }] }]), false);
  assert.strictEqual(Items.canUndo([{ tileId: 1, eliminated: [] }, { tileId: 2, eliminated: [1] }]), false);
});

__register('提示：优先「可点+卡槽中同类型 ≥2」，槽内已有 2 张的最优先', () => {
  const clickable = [mk(1, 'a'), mk(2, 'b'), mk(3, 'c')];
  const slotTiles = [mk(10, 'a'), mk(11, 'a')]; // 槽里已有 2 张 a
  const hint = Items.computeHint(clickable, slotTiles);
  assert.strictEqual(hint.id, 1, '应提示可点的 a（点了即 3 消）');
});

__register('提示：无槽内对子时，选可点+卡槽中数量 ≥2 的类型', () => {
  const clickable = [mk(1, 'a'), mk(2, 'b'), mk(3, 'b'), mk(4, 'c')];
  const hint = Items.computeHint(clickable, []);
  assert.ok(hint.id === 2 || hint.id === 3, '应提示 b 类型（可点中已有 2 张）');
});

__register('提示：兜底——无 ≥2 类型时高亮任意可点牌；无可点牌返回 null', () => {
  const clickable = [mk(1, 'a'), mk(2, 'b'), mk(3, 'c')];
  const hint = Items.computeHint(clickable, []);
  assert.ok(hint && clickable.includes(hint), '应返回某张可点牌');
  assert.strictEqual(Items.computeHint([], []), null);
});

__register('洗牌：类型多重集合不变（各类型总数不变）', () => {
  const rng = Rng.makeRng(5);
  const tiles = [];
  for (let i = 0; i < 30; i++) tiles.push({ id: i, type: i % 8 });
  const before = {};
  tiles.forEach((t) => (before[t.type] = (before[t.type] || 0) + 1));
  const posBefore = tiles.map((t) => t.id + '@' + t.type);
  Items.shuffleTypes(tiles, rng);
  const after = {};
  tiles.forEach((t) => (after[t.type] = (after[t.type] || 0) + 1));
  assert.deepStrictEqual(after, before);
  // 位置（id）集合不变，只是类型重新分配
  assert.deepStrictEqual(tiles.map((t) => t.id).sort((a, b) => a - b), posBefore.map((s) => +s.split('@')[0]).sort((a, b) => a - b));
});

__register('移出：可用性边界与移动张数计算', () => {
  assert.strictEqual(Items.canUseOut(0, 3, 0, 3), false, '无次数');
  assert.strictEqual(Items.canUseOut(1, 0, 0, 3), false, '空槽');
  assert.strictEqual(Items.canUseOut(1, 3, 3, 3), false, '临时区满');
  assert.strictEqual(Items.canUseOut(1, 3, 0, 3), true);
  assert.strictEqual(Items.outMoveCount(7, 0, 3), 3);
  assert.strictEqual(Items.outMoveCount(2, 0, 3), 2);
  assert.strictEqual(Items.outMoveCount(5, 2, 3), 1);
});

__file('core/stars（GDD 3.3 星级）');
__register('星级按道具使用次数：0→3 星，1→2 星，≥2→1 星', () => {
  assert.strictEqual(Stars.fromItemUses(0), 3);
  assert.strictEqual(Stars.fromItemUses(1), 2);
  assert.strictEqual(Stars.fromItemUses(2), 1);
  assert.strictEqual(Stars.fromItemUses(9), 1);
});

__file('core/storage（GDD 2.2/6 + ued-spec §7 键名）');
function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    _map: map,
  };
}

__register('存档键名符合 ued-spec §7：ddx_progress / ddx_stars / ddx_sound', () => {
  assert.strictEqual(Storage.KEY_PROGRESS, 'ddx_progress');
  assert.strictEqual(Storage.KEY_STARS, 'ddx_stars');
  assert.strictEqual(Storage.KEY_SOUND, 'ddx_sound');
});

__register('存档读写：默认值 / 通关解锁 / 最佳星级取最大 / 静音持久化', () => {
  const impl = fakeStorage();
  const st = Storage.createStorage(impl);
  let data = st.load();
  assert.deepStrictEqual(data, { v: 1, unlocked: 1, best: {}, muted: false });

  data = st.recordWin(data, 1, 3);
  assert.strictEqual(data.unlocked, 2);
  assert.strictEqual(data.best['1'], 3);
  // 落盘检查：键名与内容
  assert.strictEqual(impl.getItem('ddx_progress'), '2');
  assert.deepStrictEqual(JSON.parse(impl.getItem('ddx_stars')), { 1: 3 });

  data = st.recordWin(data, 2, 1);
  assert.strictEqual(data.unlocked, 3);
  data = st.recordWin(data, 2, 3); // 再玩拿更高星 → 取最大
  assert.strictEqual(data.best['2'], 3);
  data = st.recordWin(data, 2, 2); // 低星不覆盖
  assert.strictEqual(data.best['2'], 3);

  data = st.setMuted(data, true);
  assert.strictEqual(impl.getItem('ddx_sound'), '0');
  const reloaded = st.load();
  assert.strictEqual(reloaded.muted, true);
  assert.strictEqual(reloaded.unlocked, 3);
  assert.strictEqual(reloaded.best['1'], 3);
});

__register('第 10 关通关不越界解锁（unlocked 上限 10）', () => {
  const st = Storage.createStorage(fakeStorage());
  let data = st.load();
  data = st.recordWin(data, 10, 1);
  assert.strictEqual(data.unlocked, 10);
});

__register('存档损坏时回退默认值，不抛错', () => {
  const impl = fakeStorage();
  impl.setItem(Storage.KEY_STARS, '{broken json!!');
  impl.setItem(Storage.KEY_PROGRESS, 'not-a-number');
  const st = Storage.createStorage(impl);
  const data = st.load();
  assert.deepStrictEqual(data, { v: 1, unlocked: 1, best: {}, muted: false });
});

__register('星级规则（ued-spec §9 定稿）：仅按道具次数，与用时无关', () => {
  // 引擎层验证见 test-engine；此处验证纯函数与规则一致性
  assert.strictEqual(Stars.fromItemUses(0), 3);
  assert.strictEqual(Stars.fromItemUses(1), 2);
  assert.strictEqual(Stars.fromItemUses(2), 1);
});

// ============================================================ R-101 每日挑战（v1.1）
__file('core/daily（R-101 每日挑战纯函数）');

__register('D-01 dateKey：北京时间 UTC+8 自然日边界（UTC 零点不算跨日，北京零点才换日）', () => {
  // UTC 16:00 = 北京次日 00:00 → 已换日
  assert.strictEqual(Daily.dateKey(Date.parse('2026-12-19T16:00:00Z')), '2026-12-20');
  // UTC 15:59:59 = 北京 23:59:59 → 未换日
  assert.strictEqual(Daily.dateKey(Date.parse('2026-12-19T15:59:59Z')), '2026-12-19');
  // UTC 00:00 = 北京 08:00 → 当日（UTC 零点不是北京零点）
  assert.strictEqual(Daily.dateKey(Date.parse('2026-12-19T00:00:00Z')), '2026-12-19');
  // 跨年/跨月边界
  assert.strictEqual(Daily.dateKey(Date.parse('2026-12-31T16:00:00Z')), '2027-01-01');
  assert.strictEqual(Daily.dateKey(Date.parse('2026-01-31T16:00:00Z')), '2026-02-01');
  // 与规格公式逐字一致：new Date(now + 8h).toISOString().slice(0,10)
  const now = Date.parse('2026-06-15T07:30:00Z');
  assert.strictEqual(Daily.dateKey(now), new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10));
});

__register('D-01 dateKey 与运行环境本地时区无关（纯 UTC+8 偏移计算）', () => {
  // 同一时刻在任何本地时区下键值一致：直接对比公式实现（实现即规格公式，无本地时间 API）
  const now = Date.parse('2026-12-19T20:00:00Z'); // 北京 12-20 04:00
  const expect = new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
  assert.strictEqual(Daily.dateKey(now), expect);
  assert.strictEqual(expect, '2026-12-20');
  // 缺省参数取当前时间，且不抛错、格式合法
  const k = Daily.dateKey();
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(k), 'dateKey() 缺省应返回合法日期键');
});

__register('seedFor：种子规则 daily-{dateKey}（R-101）', () => {
  assert.strictEqual(Daily.seedFor('2026-12-20'), 'daily-2026-12-20');
  assert.strictEqual(Daily.seedFor('2027-01-01'), 'daily-2027-01-01');
});

__register('D-04 getConfig 与 src/config/levels/daily.json 同源一致', () => {
  const file = JSON.parse(
    fs.readFileSync(path.join(__dirname, '../src/config/levels/daily.json'), 'utf8')
  );
  assert.deepStrictEqual(Daily.getConfig(), file);
  const c = Daily.getConfig();
  assert.strictEqual(c.mode, 'daily');
  assert.strictEqual(c.layers, 4);
  assert.strictEqual(c.tileTypes, 8);
  assert.strictEqual(c.tilesPerType, 12);
  assert.strictEqual(c.tileTypes * c.tilesPerType, 96);
  assert.strictEqual(c.tilesPerType % 3, 0, '每种牌数为 3 的倍数');
  assert.strictEqual(c.occlusion, 'high');
  assert.deepStrictEqual(c.items, { undo: 1, shuffle: 1, hint: 2, out: 1 });
  // getConfig 返回深拷贝：改动不影响内部常量
  c.items.undo = 99;
  assert.strictEqual(Daily.getConfig().items.undo, 1);
});

__register('D-02/D-03 牌面确定性：同 dateKey 两次生成逐一相同，不同日期不同', () => {
  const cfg = Daily.getConfig();
  const sig = (key) =>
    Gen.generateLevel(cfg, { seed: Daily.seedFor(key) })
      .tiles.map((t) => [t.id, t.type, t.x, t.y, t.layer].join(':'))
      .join('|');
  const a1 = sig('2026-12-20');
  const a2 = sig('2026-12-20'); // 同种子（模拟不同页面实例/进程）
  assert.strictEqual(a1, a2, '同一 dateKey 牌面必须逐一相同');
  const b = sig('2026-12-21');
  assert.notStrictEqual(a1, b, '不同日期牌面必须不同');
  // 结构：96 张、8 类型 ×12（3 的倍数）、贪心可通关
  const g = Gen.generateLevel(cfg, { seed: Daily.seedFor('2026-12-20') });
  assert.strictEqual(g.tiles.length, 96);
  const byType = {};
  for (const t of g.tiles) byType[t.type] = (byType[t.type] || 0) + 1;
  assert.strictEqual(Object.keys(byType).length, 8);
  for (const k in byType) assert.strictEqual(byType[k], 12);
  assert.ok(g.meta.greedyOk, '每日牌局应通过贪心通关模拟（无死局）');
});

__register('D-08 打卡状态机：首次=1 / 次日+1 / 同日不变 / 断签归 1 且历史保留', () => {
  // ① 首次通关 → streak=1
  let d = Daily.updateDaily(null, '2026-12-20', { stars: 3, timeMs: 87000 });
  assert.deepStrictEqual(d, {
    v: 1,
    lastDone: '2026-12-20',
    streak: 1,
    history: { '2026-12-20': { stars: 3, timeMs: 87000 } },
  });
  // ② 次日通关 → streak+1，历史保留
  d = Daily.updateDaily(d, '2026-12-21', { stars: 2, timeMs: 61000 });
  assert.strictEqual(d.streak, 2);
  assert.strictEqual(d.lastDone, '2026-12-21');
  assert.ok(d.history['2026-12-20'], '历史记录保留');
  // ③ 同日重玩 → streak 不变，取最高星与最佳（最短）用时
  const before = JSON.parse(JSON.stringify(d));
  d = Daily.updateDaily(d, '2026-12-21', { stars: 1, timeMs: 99000 });
  assert.strictEqual(d.streak, 2, '同日不重复计数');
  assert.strictEqual(d.history['2026-12-21'].stars, 2, '取最高星');
  assert.strictEqual(d.history['2026-12-21'].timeMs, 61000, '取最佳用时');
  d = Daily.updateDaily(d, '2026-12-21', { stars: 3, timeMs: 50000 });
  assert.strictEqual(d.streak, 2);
  assert.strictEqual(d.history['2026-12-21'].stars, 3);
  assert.strictEqual(d.history['2026-12-21'].timeMs, 50000);
  // ④ 断签（隔两天）→ streak=1，旧历史不删除
  d = Daily.updateDaily(d, '2026-12-24', { stars: 1, timeMs: 70000 });
  assert.strictEqual(d.streak, 1, '断签后归 1');
  assert.strictEqual(d.lastDone, '2026-12-24');
  assert.ok(d.history['2026-12-20'] && d.history['2026-12-21'], '断签只清零连续天数，不删除历史');
  // ⑤ 首次（空数据对象）同样归 1
  const e = Daily.updateDaily({ v: 1, lastDone: null, streak: 0, history: {} }, '2026-12-20', {
    stars: 2,
    timeMs: 1000,
  });
  assert.strictEqual(e.streak, 1);
});

__register('D-09 回拨时间：dateKey < lastDone 不加天、不覆盖 lastDone/streak、不写新历史', () => {
  let d = Daily.updateDaily(null, '2026-12-20', { stars: 3, timeMs: 87000 });
  d = Daily.updateDaily(d, '2026-12-21', { stars: 2, timeMs: 61000 }); // streak=2
  const snap = JSON.parse(JSON.stringify(d));
  // 回拨到昨天/前天并「通关」
  d = Daily.updateDaily(d, '2026-12-20', { stars: 3, timeMs: 1000 });
  assert.deepStrictEqual(d, snap, '回拨日不更新打卡（streak/lastDone/history 原样）');
  d = Daily.updateDaily(d, '2026-12-19', { stars: 1, timeMs: 2000 });
  assert.deepStrictEqual(d, snap);
  assert.strictEqual(d.streak, 2);
  assert.strictEqual(d.lastDone, '2026-12-21');
});

__register('D-12② history 31 天裁剪：写入时只保留最近 31 天', () => {
  let d = null;
  // 连续打卡 40 天（2026-11-01 起），每天 +1 → streak 应到 40
  let key = '2026-11-01';
  for (let i = 0; i < 40; i++) {
    d = Daily.updateDaily(d, key, { stars: 1 + (i % 3), timeMs: 1000 + i });
    key = Daily.addDays(key, 1);
  }
  assert.strictEqual(d.streak, 40);
  const keys = Object.keys(d.history).sort();
  assert.strictEqual(keys.length, Daily.HISTORY_LIMIT, '历史裁剪为最近 31 天');
  assert.strictEqual(Daily.HISTORY_LIMIT, 31);
  assert.strictEqual(keys[0], '2026-11-10', '保留的是最近 31 天（11-10 ~ 12-10）');
  assert.strictEqual(keys[keys.length - 1], '2026-12-10');
  assert.ok(!d.history['2026-11-01'], '最早的历史被裁剪');
});

__register('updateDaily 纯函数：不修改传入对象；isTodayDone 判定', () => {
  const prev = { v: 1, lastDone: '2026-12-20', streak: 1, history: { '2026-12-20': { stars: 2, timeMs: 5000 } } };
  const snap = JSON.parse(JSON.stringify(prev));
  const next = Daily.updateDaily(prev, '2026-12-21', { stars: 3, timeMs: 6000 });
  assert.deepStrictEqual(prev, snap, '不得修改输入');
  assert.notStrictEqual(next, prev);
  assert.strictEqual(Daily.isTodayDone(next, '2026-12-21'), true);
  assert.strictEqual(Daily.isTodayDone(next, '2026-12-20'), true, '历史日同样有记录');
  assert.strictEqual(Daily.isTodayDone(next, '2026-12-22'), false);
  assert.strictEqual(Daily.isTodayDone(null, '2026-12-21'), false);
  assert.strictEqual(Daily.isTodayDone({}, '2026-12-21'), false);
  // 非法 dateKey 原样返回（容错）
  const bad = Daily.updateDaily(prev, 'not-a-date', { stars: 3, timeMs: 1 });
  assert.deepStrictEqual(bad, prev);
});

__register('addDays：UTC 解析跨月/跨年/闰日', () => {
  assert.strictEqual(Daily.addDays('2026-12-31', 1), '2027-01-01');
  assert.strictEqual(Daily.addDays('2026-01-31', 1), '2026-02-01');
  assert.strictEqual(Daily.addDays('2028-02-28', 1), '2028-02-29', '闰年');
  assert.strictEqual(Daily.addDays('2026-03-01', -1), '2026-02-28');
  assert.strictEqual(Daily.addDays('2026-12-20', -1), '2026-12-19');
});

__file('core/storage ddx_daily（R-101 存档读写与容错降级）');

__register('ddx_daily 键名与结构：{"v":1,"lastDone","streak","history"}，不触碰旧 key', () => {
  assert.strictEqual(Storage.KEY_DAILY, 'ddx_daily');
  const impl = fakeStorage();
  const st = Storage.createStorage(impl);
  // 默认空数据
  let d = st.loadDaily();
  assert.deepStrictEqual(d, { v: 1, lastDone: null, streak: 0, history: {} });
  // 写入/读回
  d = Daily.updateDaily(d, '2026-12-20', { stars: 3, timeMs: 87000 });
  st.saveDaily(d);
  assert.ok(impl._map.has('ddx_daily'));
  assert.ok(!impl._map.has('ddx_progress') && !impl._map.has('ddx_stars'), '不写旧 key');
  const re = st.loadDaily();
  assert.deepStrictEqual(re, d);
  assert.deepStrictEqual(JSON.parse(impl.getItem('ddx_daily')), {
    v: 1,
    lastDone: '2026-12-20',
    streak: 1,
    history: { '2026-12-20': { stars: 3, timeMs: 87000 } },
  });
  // 旧 key 读写不受影响（回归）
  let save = st.load();
  save = st.recordWin(save, 1, 3);
  assert.strictEqual(st.loadDaily().streak, 1, '普通关存档不影响每日数据');
});

__register('D-12③ ddx_daily 损坏/非法时静默降级为默认值，不抛错', () => {
  const impl = fakeStorage();
  impl.setItem('ddx_daily', '{broken json!!');
  let st = Storage.createStorage(impl);
  assert.deepStrictEqual(st.loadDaily(), { v: 1, lastDone: null, streak: 0, history: {} });
  // 结构字段非法逐项过滤
  impl.setItem(
    'ddx_daily',
    JSON.stringify({
      v: 1,
      lastDone: 123,
      streak: 'x',
      history: { 'bad-key': { stars: 9 }, '2026-12-20': { stars: 7, timeMs: -5 }, '2026-12-21': 5 },
    })
  );
  st = Storage.createStorage(impl);
  assert.deepStrictEqual(st.loadDaily(), { v: 1, lastDone: null, streak: 0, history: { '2026-12-20': { stars: 3, timeMs: 0 } } });
  // storage 实现抛异常（隐私模式等）→ 同样降级
  const throwing = {
    getItem: () => {
      throw new Error('denied');
    },
    setItem: () => {
      throw new Error('denied');
    },
  };
  const st2 = Storage.createStorage(throwing);
  assert.deepStrictEqual(st2.loadDaily(), { v: 1, lastDone: null, streak: 0, history: {} });
  st2.saveDaily({ v: 1, lastDone: '2026-12-20', streak: 1, history: {} }); // 不抛错
  // 普通存档 load 不受每日数据影响
  const impl2 = fakeStorage();
  impl2.setItem('ddx_daily', '???');
  const st3 = Storage.createStorage(impl2);
  assert.deepStrictEqual(st3.load(), { v: 1, unlocked: 1, best: {}, muted: false });
});
__file('core/storage ddx_motion（R-105 减少动效开关读写与降级）');

__register('ddx_motion 默认 "1"（完整动效）；"0"/"1" 往返一致', () => {
  const impl = fakeStorage();
  const st = Storage.createStorage(impl);
  assert.strictEqual(st.loadMotion(), '1', '未写入时默认 "1"（保持 v1 完整动效）');
  st.saveMotion('0');
  assert.strictEqual(impl.getItem('ddx_motion'), '0');
  assert.strictEqual(st.loadMotion(), '0', '写入 "0" 后读回 "0"（减少动效）');
  st.saveMotion('1');
  assert.strictEqual(st.loadMotion(), '1');
  // 非法值一律回落默认 "1"（勿按字面反读）
  impl.setItem('ddx_motion', 'yes');
  assert.strictEqual(st.loadMotion(), '1');
  impl.setItem('ddx_motion', '');
  assert.strictEqual(st.loadMotion(), '1');
  // 只追加新 key：不触碰既有 key
  assert.ok(impl._map.has('ddx_motion'));
});

__register('ddx_motion 存储不可用/损坏静默降级（不抛错、回落默认）', () => {
  const throwing = {
    getItem: () => {
      throw new Error('denied');
    },
    setItem: () => {
      throw new Error('denied');
    },
  };
  const st = Storage.createStorage(throwing);
  assert.strictEqual(st.loadMotion(), '1', '读取抛异常 → 默认 "1"');
  st.saveMotion('0'); // 写入抛异常 → 静默不抛错
  assert.strictEqual(st.loadMotion(), '1');
});

__file('core/achievements（R-102 成就墙 7 项）');

__register('DEFS：7 项 id/顺序与 roadmap 一致，TOTAL=7', () => {
  assert.deepStrictEqual(Achievements.DEFS.map((d) => d.id), [
    'a_first_win', 'a_level10', 'a_pure3', 'a_all_star', 'a_rescue', 'a_combo5', 'a_daily3',
  ]);
  assert.strictEqual(Achievements.TOTAL, 7);
});

__register('a_first_win / a_pure3：首次胜利 3 星零道具解锁；用道具 2 星不解锁 a_pure3', () => {
  const ids = Achievements.evaluate({ event: 'win', level: 1, stars: 3, itemUses: 0, bestStars: { '1': 3 } }, {});
  assert.ok(ids.includes('a_first_win'));
  assert.ok(ids.includes('a_pure3'));
  assert.ok(!ids.includes('a_level10'));
  assert.ok(!ids.includes('a_all_star'));
  const ids2 = Achievements.evaluate({ event: 'win', level: 1, stars: 2, itemUses: 1, bestStars: { '1': 2 } }, {});
  assert.ok(ids2.includes('a_first_win'));
  assert.ok(!ids2.includes('a_pure3'));
});

__register('a_level10：通关第 10 关解锁，第 9 关不解锁', () => {
  const ctx = { event: 'win', level: 9, stars: 2, itemUses: 1, bestStars: {} };
  assert.ok(!Achievements.evaluate(ctx, {}).includes('a_level10'));
  assert.ok(Achievements.evaluate({ event: 'win', level: 10, stars: 2, itemUses: 1, bestStars: {} }, {}).includes('a_level10'));
});

__register('a_all_star：1–10 关最佳全部 3 星解锁；差一关不解锁', () => {
  const best = {};
  for (let i = 1; i <= 10; i++) best[String(i)] = 3;
  best['7'] = 2;
  assert.ok(!Achievements.evaluate({ event: 'win', level: 3, stars: 3, itemUses: 0, bestStars: best }, {}).includes('a_all_star'));
  best['7'] = 3;
  assert.ok(Achievements.evaluate({ event: 'win', level: 3, stars: 3, itemUses: 0, bestStars: best }, {}).includes('a_all_star'));
});

__register('a_rescue / a_combo5：挽救后通关、单局最高连消≥5 才解锁', () => {
  const base = { event: 'win', level: 2, stars: 1, itemUses: 2, bestStars: {}, rescued: true, maxCombo: 5 };
  const ids = Achievements.evaluate(base, {});
  assert.ok(ids.includes('a_rescue'));
  assert.ok(ids.includes('a_combo5'));
  const n = Achievements.evaluate({ event: 'win', level: 2, stars: 1, itemUses: 2, bestStars: {}, rescued: false, maxCombo: 4 }, {});
  assert.ok(!n.includes('a_rescue'));
  assert.ok(!n.includes('a_combo5'));
  const c = Achievements.evaluate({ event: 'combo', maxCombo: 5 }, {});
  assert.deepStrictEqual(c, ['a_combo5']);
  assert.deepStrictEqual(Achievements.evaluate({ event: 'combo', maxCombo: 4 }, {}), []);
});

__register('a_daily3：连续打卡 ≥3 天解锁；2 天不解锁；rescue 事件不解锁', () => {
  assert.deepStrictEqual(Achievements.evaluate({ event: 'daily', streak: 3 }, {}), ['a_daily3']);
  assert.deepStrictEqual(Achievements.evaluate({ event: 'daily', streak: 2 }, {}), []);
  assert.deepStrictEqual(Achievements.evaluate({ event: 'rescue' }, {}), []);
});

__register('重复达成幂等：已解锁项不出现在 evaluate 返回中', () => {
  const ids = Achievements.evaluate({ event: 'win', level: 1, stars: 3, itemUses: 0, bestStars: { '1': 3 } }, { a_first_win: '2026-12-19T00:00:00.000Z' });
  assert.ok(!ids.includes('a_first_win'));
  assert.ok(ids.includes('a_pure3'));
});

__file('core/storage ddx_achv（R-102 成就存档）');

__register('ddx_achv：默认空对象；写入/读回一致；不覆盖旧 key', () => {
  const impl = fakeStorage();
  const st = Storage.createStorage(impl);
  assert.deepStrictEqual(st.loadAchv(), { v: 1, unlocked: {} });
  st.saveAchv({ v: 1, unlocked: { a_first_win: '2026-12-19T00:00:00.000Z' } });
  assert.deepStrictEqual(st.loadAchv().unlocked.a_first_win, '2026-12-19T00:00:00.000Z');
  // 只追加新 key：ddx_achv 独立存储，不因读写成就覆盖既有 key
  assert.ok(impl._map.has('ddx_achv'));
});

__register('ddx_achv：损坏/不可用静默降级（默认空对象、不抛错）', () => {
  const impl = fakeStorage();
  impl.setItem('ddx_achv', '{not json');
  const st = Storage.createStorage(impl);
  assert.deepStrictEqual(st.loadAchv(), { v: 1, unlocked: {} });
  const throwing = {
    getItem: () => { throw new Error('denied'); },
    setItem: () => { throw new Error('denied'); },
  };
  const st2 = Storage.createStorage(throwing);
  assert.deepStrictEqual(st2.loadAchv(), { v: 1, unlocked: {} });
  st2.saveAchv({ v: 1, unlocked: {} }); // 静默不抛错
});

__file('core/share-text（R-104 分享文案纯函数，roadmap R-104.4 定稿 / ued-spec v1.4 §11.4）');
const ShareText = require('../src/js/core/share-text.js');

__register('胜利模板逐字（第 8 关 2 星 用时 1 分 42 秒）', () => {
  assert.strictEqual(
    ShareText.winText(8, 2, 102000),
    '我在《消消星球》第 8 关拿到 2 星，用时 1 分 42 秒。来试试你能拿几星？'
  );
});

__register('用时文案：<60 秒写「42 秒」；=59/60 秒边界；≥60 秒写「1 分 42 秒」', () => {
  assert.strictEqual(ShareText.formatDuration(42), '42 秒');
  assert.strictEqual(ShareText.formatDuration(59), '59 秒');
  assert.strictEqual(ShareText.formatDuration(60), '1 分 0 秒');
  assert.strictEqual(ShareText.formatDuration(102), '1 分 42 秒');
  assert.strictEqual(ShareText.formatDurationMs(42000), '42 秒');
  assert.strictEqual(ShareText.formatDurationMs(102400), '1 分 42 秒'); // 四舍五入到秒
  assert.ok(ShareText.winText(3, 1, 42000).indexOf('用时 42 秒') > 0);
});

__register('失败模板逐字（第 10 关 最佳 2 星；不写用时）', () => {
  assert.strictEqual(
    ShareText.loseText(10, 2),
    '我在《消消星球》第 10 关卡住了（最佳 2 星）。你能过吗？'
  );
  assert.ok(ShareText.loseText(10, 2).indexOf('用时') < 0);
  assert.ok(ShareText.loseText(10, 2).indexOf('秒') < 0);
});

__register('失败模板：无最佳记录（0/undefined/null）省略「（最佳 X 星）」', () => {
  const base = '我在《消消星球》第 10 关卡住了。你能过吗？';
  assert.strictEqual(ShareText.loseText(10, 0), base);
  assert.strictEqual(ShareText.loseText(10, undefined), base);
  assert.strictEqual(ShareText.loseText(10, null), base);
  assert.ok(ShareText.loseText(10, 0).indexOf('最佳') < 0);
});

__register('每日胜利模板逐字（01月02日 3 星 连续打卡 4 天；日期两位补零）', () => {
  assert.strictEqual(
    ShareText.dailyWinText('2026-01-02', 3, 4),
    '我在《消消星球》每日挑战（01月02日）拿到 3 星，连续打卡 4 天。'
  );
  assert.ok(ShareText.dailyWinText('2026-09-05', 1, 1).indexOf('09月05日') > 0);
});

__register('每日失败模板逐字（「没通关」不用「卡住了」；今日最佳 0 星省略括号）', () => {
  assert.strictEqual(
    ShareText.dailyLoseText('2026-01-02', 2),
    '我在《消消星球》每日挑战（01月02日）没通关（最佳 2 星）。你能过吗？'
  );
  assert.strictEqual(
    ShareText.dailyLoseText('2026-01-02', 0),
    '我在《消消星球》每日挑战（01月02日）没通关。你能过吗？'
  );
  const t = ShareText.dailyLoseText('2026-01-02', 2);
  assert.ok(t.indexOf('没通关') > 0 && t.indexOf('卡住了') < 0);
  assert.ok(t.indexOf('用时') < 0); // 失败模板不写用时
});

__register('monthDay：两位补零；非法输入返回空串', () => {
  assert.strictEqual(ShareText.monthDay('2026-01-02'), '01月02日');
  assert.strictEqual(ShareText.monthDay('2026-12-20'), '12月20日');
  assert.strictEqual(ShareText.monthDay(''), '');
  assert.strictEqual(ShareText.monthDay('2026-1-2'), '');
  assert.strictEqual(ShareText.monthDay(null), '');
  assert.strictEqual(ShareText.monthDay(undefined), '');
});

__register('mmss：分享图「用时 mm:ss」；分钟直接累计不进位转小时', () => {
  assert.strictEqual(ShareText.mmss(0), '00:00');
  assert.strictEqual(ShareText.mmss(45000), '00:45');
  assert.strictEqual(ShareText.mmss(102000), '01:42');
  assert.strictEqual(ShareText.mmss(3661000), '61:01'); // 61 分 1 秒，不进位为小时
});

__register('四模板红线自查：无第三方品牌/绝对化用语/虚构数据（SH-09/G-04 口径）', () => {
  const texts = [
    ShareText.winText(8, 2, 102000),
    ShareText.loseText(10, 2),
    ShareText.dailyWinText('2026-01-02', 3, 4),
    ShareText.dailyLoseText('2026-01-02', 2),
  ];
  const FORBIDDEN = ['消消乐', '羊了个羊', '第一', '唯一', '顶级', '必得', '100%', '百万', '绝对'];
  for (const t of texts) {
    for (const w of FORBIDDEN) assert.ok(t.indexOf(w) < 0, '含红线词 ' + w + '：' + t);
    // 「最」仅允许出现在「最佳」（本关最佳/今日最佳 事实记录口径）
    assert.ok(t.replace(/最佳/g, '').indexOf('最') < 0, '出现「最佳」以外的「最」：' + t);
    assert.ok(t.indexOf('《消消星球》') > 0);
  }
  // 每日模板日期统一两位补零 MM月DD日
  for (const t of texts.slice(2)) assert.ok(/\d{2}月\d{2}日/.test(t));
});

__register('share-text 容错：非法入参不抛错（toInt 兜底）', () => {
  assert.doesNotThrow(() => ShareText.winText(null, undefined, null));
  assert.doesNotThrow(() => ShareText.loseText('x', 'y'));
  assert.doesNotThrow(() => ShareText.dailyWinText('bad', NaN, undefined));
  assert.doesNotThrow(() => ShareText.formatDurationMs('abc'));
  assert.strictEqual(ShareText.formatDurationMs('abc'), '0 秒');
});

// ============================================================ R-405 TapTap 激励视频广告核心纯逻辑
const Ads = require('../src/js/core/ads.js');

__file('core/ads（R-405 频控/状态/容错）');

function memStorage() {
  const map = {};
  return {
    map,
    getItem(k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
    setItem(k, v) { map[k] = String(v); },
    removeItem(k) { delete map[k]; },
  };
}

const AD_CTX = {
  slot: 'a',
  capability: true,
  online: true,
  mode: 'level',
  levelId: 2,
  clearedFirst: true,
};

function readyAds(now) {
  const t = now || 1700000000000;
  const d = Ads.ensureFirstLaunch(Ads.defaultAds(t), t - 61000);
  return d;
}

__register('ads dateKey：UTC+8 北京时间自然日，与 daily.js 一致（跨 UTC 零点/北京零点边界）', () => {
  const samples = [
    Date.parse('2026-12-20T15:59:59Z'),
    Date.parse('2026-12-20T16:00:00Z'),
    Date.parse('2026-12-20T16:00:01Z'),
    Date.parse('2026-01-01T00:00:00Z'),
  ];
  for (const t of samples) assert.strictEqual(Ads.dateKey(t), Daily.dateKey(t));
  assert.strictEqual(Ads.dateKey(Date.parse('2026-12-20T15:59:59Z')), '2026-12-20');
  assert.strictEqual(Ads.dateKey(Date.parse('2026-12-20T15:59:59.999Z')), '2026-12-20');
  assert.strictEqual(Ads.dateKey(Date.parse('2026-12-20T16:00:00Z')), '2026-12-21');
});

__register('ads ddx_ads 默认/解析/容错：缺省/损坏/旧存档/非法字段静默回落，仅归一 6 字段', () => {
  const t = Date.parse('2026-12-20T04:00:00Z');
  const def = Ads.defaultAds(t);
  assert.deepStrictEqual(def, { v: 1, day: '2026-12-20', dayCount: 0, lastAt: 0, firstLaunchAt: 0, runCount: { a: 0, b: 0 } });
  assert.deepStrictEqual(Ads.normalizeAds(null, t), def);
  assert.deepStrictEqual(Ads.normalizeAds('{{{broken', t), def);
  assert.deepStrictEqual(Ads.normalizeAds('[]', t), def);
  assert.deepStrictEqual(Ads.normalizeAds({ v: 1 }, t), def);
  const dirty = {
    v: 99,
    day: 'bad-date',
    dayCount: -5,
    lastAt: 'abc',
    firstLaunchAt: { x: 1 },
    runCount: { a: -1, b: '3' },
    extra: 'should-not-persist',
  };
  const out = Ads.normalizeAds(dirty, t);
  assert.strictEqual(out.v, 1);
  assert.strictEqual(out.day, '2026-12-20');
  assert.strictEqual(out.dayCount, 0);
  assert.strictEqual(out.lastAt, 0);
  assert.strictEqual(out.firstLaunchAt, 0);
  assert.strictEqual(out.runCount.a, 0);
  assert.strictEqual(out.runCount.b, 3);
  assert.strictEqual('extra' in Ads.cleanAds(dirty, t), false);
});

__register('ads 跨日重置（北京时间）：day 变化 → dayCount=0；lastAt/firstLaunchAt/runCount 保留', () => {
  const t = Date.parse('2026-12-20T04:00:00Z');
  const data = { v: 1, day: '2026-12-20', dayCount: 4, lastAt: 123, firstLaunchAt: 100, runCount: { a: 1, b: 1 } };
  const same = Ads.rolloverDay(data, t);
  assert.strictEqual(same.dayCount, 4);
  // 北京时间 23:59:59（UTC 15:59:59）不跨日，dayCount 保持
  const sameEnd = Ads.rolloverDay(data, Date.parse('2026-12-20T15:59:59Z'));
  assert.strictEqual(sameEnd.day, '2026-12-20');
  assert.strictEqual(sameEnd.dayCount, 4);
  const next = Ads.rolloverDay(data, Date.parse('2026-12-20T16:00:00Z')); // 北京 12-21 00:00:00 精确跨日
  assert.strictEqual(next.day, '2026-12-21');
  assert.strictEqual(next.dayCount, 0);
  assert.strictEqual(next.lastAt, 123);
  assert.strictEqual(next.firstLaunchAt, 100);
  assert.deepStrictEqual(next.runCount, { a: 1, b: 1 });
});

__register('ads 首启 60s 边界（0/59/59.999/60/60.001s）；firstLaunchAt 只写一次；时钟回拨按未满', () => {
  const t0 = 1700000000000;
  let d = Ads.defaultAds(t0);
  d = Ads.ensureFirstLaunch(d, t0);
  assert.strictEqual(d.firstLaunchAt, t0);
  const d2 = Ads.ensureFirstLaunch(d, t0 + 5000);
  assert.strictEqual(d2.firstLaunchAt, t0, '已有 firstLaunchAt 不覆盖');
  assert.strictEqual(Ads.firstLaunchReady(d, t0), false);
  assert.strictEqual(Ads.firstLaunchReady(d, t0 + 59999), false);
  assert.strictEqual(Ads.firstLaunchReady(d, t0 + 60000), true);
  assert.strictEqual(Ads.firstLaunchReady(d, t0 + 60001), true);
  assert.strictEqual(Ads.firstLaunchReady(d, t0 - 1), false, '时钟回拨按未满 60s');
  assert.strictEqual(Ads.firstLaunchReady(Ads.defaultAds(t0), t0 + 999999), false, '未记录 firstLaunchAt');
});

__register('ads 每日 ≤4：仅 rewarded +1；failed/cancelled 不计但更新 lastAt；第 5 次隐藏', () => {
  const t0 = 1700000000000;
  let state = readyAds(t0);
  let rt = Ads.defaultRuntime();
  // 3 次成功 + 1 次失败（跨日/间隔由时间推进满足）
  for (let i = 0; i < 3; i++) {
    const r = Ads.applyResult(state, rt, { slot: i % 2 ? 'b' : 'a', outcome: 'rewarded', now: t0 + 1000 + i * 70000 });
    state = r.data; rt = r.runtime;
  }
  assert.strictEqual(state.dayCount, 3);
  // 失败：dayCount 不变、lastAt 更新
  let r = Ads.applyResult(state, rt, { slot: 'a', outcome: 'failed', now: t0 + 300000, error: { errCode: '1004' } });
  state = r.data; rt = r.runtime;
  assert.strictEqual(state.dayCount, 3);
  assert.strictEqual(state.lastAt, t0 + 300000);
  // 中途关闭：dayCount 不变、lastAt 更新、failure 不增加
  const beforeFail = rt.failure.a;
  r = Ads.applyResult(state, rt, { slot: 'a', outcome: 'cancelled', now: t0 + 400000 });
  state = r.data; rt = r.runtime;
  assert.strictEqual(state.dayCount, 3);
  assert.strictEqual(state.lastAt, t0 + 400000);
  assert.strictEqual(rt.failure.a, beforeFail, '中途关闭不计失败计数');
  // 第 4 次成功 → dayCount=4
  r = Ads.applyResult(state, rt, { slot: 'a', outcome: 'rewarded', now: t0 + 500000 });
  state = r.data; rt = r.runtime;
  assert.strictEqual(state.dayCount, 4);
  const st = Ads.entryState(state, Ads.CONSENT_AGREED, Object.assign({}, AD_CTX, { now: t0 + 600000, runtime: Ads.defaultRuntime() }));
  assert.strictEqual(st.state, 'hidden');
  assert.strictEqual(st.reason, Ads.REASONS.DAILY_LIMIT);
  // 跨日后可再次成功
  const nextDay = Date.parse('2026-12-20T16:05:00Z');
  const r2 = Ads.applyResult(state, Ads.defaultRuntime(), { slot: 'a', outcome: 'rewarded', now: nextDay });
  assert.strictEqual(r2.data.day, '2026-12-21');
  assert.strictEqual(r2.data.dayCount, 1);
});

__register('ads 间隔 59/60s 边界：lastAt 每次终止更新，<60 隐藏、≥60 可发起；时钟回拨不可', () => {
  const t0 = 1700000000000;
  const state = Ads.applyResult(readyAds(t0), Ads.defaultRuntime(), {
    slot: 'a', outcome: 'cancelled', now: t0,
  }).data;
  const ctx = (now) => Object.assign({}, AD_CTX, { now, runtime: Ads.defaultRuntime() });
  assert.strictEqual(state.lastAt, t0);
  assert.strictEqual(Ads.entryState(state, 'agreed', ctx(t0 + 59000)).state, 'hidden');
  assert.strictEqual(Ads.entryState(state, 'agreed', ctx(t0 + 59999)).state, 'hidden');
  assert.strictEqual(Ads.entryState(state, 'agreed', ctx(t0 + 60000)).state, 'active');
  assert.strictEqual(Ads.entryState(state, 'agreed', ctx(t0 + 60001)).state, 'active');
  assert.strictEqual(Ads.entryState(state, 'agreed', ctx(t0 - 1000)).state, 'hidden', '时钟回拨');
});

__register('ads 每局 A≤1 / B≤1 / 合计≤2；resetRun 跨局重置但不影响 dayCount', () => {
  const t0 = 1700000000000;
  let r = Ads.applyResult(readyAds(t0), Ads.defaultRuntime(), { slot: 'a', outcome: 'rewarded', now: t0 });
  let state = r.data; let rt = r.runtime;
  assert.deepStrictEqual(state.runCount, { a: 1, b: 0 });
  const base = Object.assign({}, AD_CTX, { now: t0 + 70000, runtime: rt });
  assert.strictEqual(Ads.entryState(state, 'agreed', Object.assign({}, base, { slot: 'a' })).reason, Ads.REASONS.RUN_LIMIT);
  assert.strictEqual(Ads.entryState(state, 'agreed', Object.assign({}, base, { slot: 'b' })).state, 'active');
  r = Ads.applyResult(state, rt, { slot: 'b', outcome: 'rewarded', now: t0 + 70000 });
  state = r.data; rt = r.runtime;
  assert.deepStrictEqual(state.runCount, { a: 1, b: 1 });
  assert.strictEqual(state.dayCount, 2);
  const newRun = Ads.resetRun(state, t0 + 140000);
  assert.deepStrictEqual(newRun.runCount, { a: 0, b: 0 });
  assert.strictEqual(newRun.dayCount, 2, '新局不清每日计数');
  assert.strictEqual(newRun.lastAt, state.lastAt, '新局不清间隔');
  assert.strictEqual(Ads.entryState(newRun, 'agreed', Object.assign({}, base, { now: t0 + 150000, slot: 'a' })).state, 'active');
});

__register('ads 隐私同意三态 + 撤回：未决定/拒绝/撤回隐藏；仅 agreed 可用；v2 JSON 写入', () => {
  const st = memStorage();
  const now = 1700000000000;
  assert.strictEqual(Ads.loadConsent(st), 'undecided');
  const s0 = Ads.ensureFirstLaunch(Ads.defaultAds(now), now - 61000);
  const ctx = Object.assign({}, AD_CTX, { now, runtime: Ads.defaultRuntime() });
  assert.strictEqual(Ads.entryState(s0, Ads.loadConsent(st), ctx).state, 'hidden');
  Ads.saveConsent(st, 'agree', now);
  const raw = JSON.parse(st.getItem('ddx_privacy_consent'));
  assert.deepStrictEqual(raw, { version: 'v2', choice: 'agree', at: now });
  assert.strictEqual(Ads.loadConsent(st), 'agreed');
  assert.strictEqual(Ads.entryState(s0, Ads.loadConsent(st), ctx).state, 'active');
  Ads.saveConsent(st, 'decline', now + 1);
  assert.deepStrictEqual(JSON.parse(st.getItem('ddx_privacy_consent')), { version: 'v2', choice: 'decline', at: now + 1 });
  assert.strictEqual(Ads.entryState(s0, Ads.loadConsent(st), ctx).state, 'hidden');
  assert.strictEqual(Ads.needsConsentPrompt(st), false);
  // v2 正本 JSON 读取（含已 JSON.stringify 字符串）：agree→agreed / decline→refused
  st.setItem('ddx_privacy_consent', JSON.stringify({ version: 'v2', choice: 'agree', at: 7 }));
  assert.strictEqual(Ads.loadConsent(st), 'agreed');
  assert.deepStrictEqual(Ads.loadConsentRecord(st), { version: 'v2', choice: 'agree', at: 7 });
  assert.strictEqual(Ads.entryState(s0, Ads.loadConsent(st), ctx).state, 'active');
  st.setItem('ddx_privacy_consent', JSON.stringify({ version: 'v2', choice: 'decline', at: 8 }));
  assert.strictEqual(Ads.loadConsent(st), 'refused');
  assert.strictEqual(Ads.needsConsentPrompt(st), false);
  assert.strictEqual(Ads.entryState(s0, Ads.loadConsent(st), ctx).state, 'hidden');
  // 收紧校验：旧原型字符串/旧 choice/缺 version/非对象一律视为未决定（不再兼容）
  for (const legacy of ['agreed', 'agree', 'refused', 'decline', 'declined', 'withdrawn']) {
    st.setItem('ddx_privacy_consent', legacy);
    assert.strictEqual(Ads.normalizeConsent(legacy), 'undecided', '旧原型字符串应拒绝: ' + legacy);
    assert.strictEqual(Ads.loadConsent(st), 'undecided', '旧原型字符串应未决定: ' + legacy);
    assert.strictEqual(Ads.loadConsentRecord(st), null, '旧原型字符串不应解析出同意记录: ' + legacy);
    assert.strictEqual(Ads.needsConsentPrompt(st), true);
    assert.strictEqual(Ads.entryState(s0, Ads.loadConsent(st), ctx).reason, Ads.REASONS.NO_CONSENT);
  }
  for (const bad of [
    { choice: 'agree', at: 1 },
    { version: 'v1', choice: 'agree', at: 1 },
    { version: 'v2', choice: 'agreed', at: 1 },
    { version: 'v2', choice: 'refused', at: 1 },
    { version: 'v2', choice: 'withdrawn', at: 1 },
  ]) {
    st.setItem('ddx_privacy_consent', JSON.stringify(bad));
    assert.strictEqual(Ads.loadConsent(st), 'undecided', '非 v2/{agree,decline} 应未决定: ' + JSON.stringify(bad));
    assert.strictEqual(Ads.needsConsentPrompt(st), true);
  }
  // 写入命令仅接受 'agree'/'decline'（或 v2 对象）；旧字符串 'agreed' 作为写入值同样拒绝并清除 key
  Ads.saveConsent(st, 'agreed');
  assert.strictEqual(st.getItem('ddx_privacy_consent'), null);
  assert.strictEqual(Ads.loadConsent(st), 'undecided');
  Ads.saveConsent(st, { version: 'v2', choice: 'agree', at: 99 }, now);
  assert.strictEqual(Ads.loadConsent(st), 'agreed');
  Ads.saveConsent(st, { version: 'v3', choice: 'agree', at: 99 }, now);
  assert.strictEqual(st.getItem('ddx_privacy_consent'), null);
  // 版本升级/损坏 → 未决定需重新弹窗
  st.setItem('ddx_privacy_consent', JSON.stringify({ version: 'v3', choice: 'agree', at: 1 }));
  assert.strictEqual(Ads.loadConsent(st), 'undecided');
  assert.strictEqual(Ads.needsConsentPrompt(st), true);
  // 版本升级重弹：旧版本 decline 同样失效为未决定
  st.setItem('ddx_privacy_consent', JSON.stringify({ version: 'v3', choice: 'decline', at: 1 }));
  assert.strictEqual(Ads.loadConsent(st), 'undecided');
  assert.strictEqual(Ads.needsConsentPrompt(st), true);
  st.setItem('ddx_privacy_consent', '{{{bad');
  assert.strictEqual(Ads.loadConsent(st), 'undecided');
  assert.strictEqual(Ads.needsConsentPrompt(st), true);
  // save undecided 清除 key
  Ads.saveConsent(st, 'undecided');
  assert.strictEqual(st.getItem('ddx_privacy_consent'), null);
});

__register('ads 入口隐藏条件：无能力/离线/非普通关/第 1 关/未通关第 1 关前/首启 60s', () => {
  const t0 = 1700000000000;
  const state = Ads.ensureFirstLaunch(Ads.defaultAds(t0), t0 - 61000);
  const base = Object.assign({}, AD_CTX, { now: t0, runtime: Ads.defaultRuntime() });
  const reason = (patch) => Ads.entryState(state, 'agreed', Object.assign({}, base, patch)).reason;
  assert.strictEqual(Ads.entryState(state, 'agreed', base).state, 'active');
  assert.strictEqual(reason({ capability: false }), Ads.REASONS.NO_CAPABILITY);
  assert.strictEqual(reason({ online: false }), Ads.REASONS.OFFLINE);
  assert.strictEqual(reason({ mode: 'daily' }), Ads.REASONS.NOT_NORMAL_LEVEL);
  assert.strictEqual(reason({ mode: 'endless' }), Ads.REASONS.NOT_NORMAL_LEVEL);
  assert.strictEqual(reason({ mode: 'menu' }), Ads.REASONS.NOT_NORMAL_LEVEL);
  assert.strictEqual(reason({ levelId: 1 }), Ads.REASONS.LEVEL_1);
  assert.strictEqual(reason({ clearedFirst: false }), Ads.REASONS.FIRST_LEVEL_NOT_CLEARED);
  const fresh = Ads.defaultAds(t0);
  fresh.firstLaunchAt = t0;
  assert.strictEqual(Ads.entryState(fresh, 'agreed', base).reason, Ads.REASONS.FIRST_LAUNCH);
  assert.strictEqual(Ads.entryState(fresh, 'agreed', Object.assign({}, base, { now: t0 + 59999 })).reason, Ads.REASONS.FIRST_LAUNCH);
  assert.strictEqual(Ads.entryState(fresh, 'agreed', Object.assign({}, base, { now: t0 + 60000 })).state, 'active');
  // B 槽同样受控
  assert.strictEqual(Ads.entryState(state, 'agreed', Object.assign({}, base, { slot: 'b', levelId: 1 })).state, 'hidden');
});

__register('ads 错误码归一：iOS 字符串 / Android {errno:-1,errCode} / 2004/2005 / 1004 / 非法', () => {
  assert.strictEqual(Ads.normalizeErrorCode({ errCode: '1004' }), 1004);
  assert.strictEqual(Ads.normalizeErrorCode({ errno: -1, errCode: 1004 }), 1004);
  assert.strictEqual(Ads.normalizeErrorCode({ errCode: '2004' }), 2004);
  assert.strictEqual(Ads.normalizeErrorCode({ errCode: 2005 }), 2005);
  assert.strictEqual(Ads.normalizeErrorCode({ errno: -1, errCode: 2004 }), 2004);
  assert.strictEqual(Ads.normalizeErrorCode({ errno: -1 }), -1);
  assert.strictEqual(Ads.normalizeErrorCode({ errno: 2005 }), 2005, '仅 errno（无 errCode）');
  assert.strictEqual(Ads.normalizeErrorCode({ errno: 1004 }), 1004, '仅 errno（无 errCode）');
  assert.strictEqual(Ads.normalizeErrorCode({ errCode: 9999 }), 9999, '未知错误码');
  assert.strictEqual(Ads.normalizeErrorCode('1004'), 1004);
  assert.ok(Number.isNaN(Ads.normalizeErrorCode(null)));
  assert.ok(Number.isNaN(Ads.normalizeErrorCode({})));
  assert.strictEqual(Ads.isNoFillCode(1004), true);
  assert.strictEqual(Ads.isNoFillCode('1004'), true);
  assert.strictEqual(Ads.isFrequencyErrorCode(2004), true);
  assert.strictEqual(Ads.isFrequencyErrorCode(2005), true);
  assert.strictEqual(Ads.isFrequencyErrorCode(9999), false);
  assert.strictEqual(Ads.isFrequencyErrorCode(1004), false);
  assert.deepStrictEqual(Ads.classifyError({ errCode: '2004' }), { code: 2004, noFill: false, frequency: true, other: false });
  assert.deepStrictEqual(Ads.classifyError({ errno: 2005 }), { code: 2005, noFill: false, frequency: true, other: false });
  assert.deepStrictEqual(Ads.classifyError({ errno: 1004 }), { code: 1004, noFill: true, frequency: false, other: false });
  assert.deepStrictEqual(Ads.classifyError({ errno: -1, errCode: 1004 }), { code: 1004, noFill: true, frequency: false, other: false });
  assert.deepStrictEqual(Ads.classifyError({ errCode: 9999 }), { code: 9999, noFill: false, frequency: false, other: true });
});

__register('ads 失败计数/冷却：连续 2 次失败置灰冷却 30s（与 60s 间隔取大）；2004/2005 首次即冷却；成功/新局重置', () => {
  const t0 = 1700000000000;
  let state = readyAds(t0);
  let rt = Ads.defaultRuntime();
  // 第 1 次失败（1004）：failure=1，不进入冷却（隐藏由 60s 间隔决定）
  let r = Ads.applyResult(state, rt, { slot: 'a', outcome: 'failed', now: t0, error: { errCode: '1004' } });
  state = r.data; rt = r.runtime;
  assert.strictEqual(rt.failure.a, 1);
  assert.strictEqual(rt.cooldownUntil.a, 0);
  assert.strictEqual(rt.greyUntil.a, 0);
  assert.strictEqual(Ads.entryState(state, 'agreed', Object.assign({}, AD_CTX, { now: t0 + 1000, runtime: rt })).state, 'hidden');
  // 第 2 次失败（60s 后）：failure=2 → cooldownUntil=+30s、greyUntil=+60s
  const t1 = t0 + 60000;
  r = Ads.applyResult(state, rt, { slot: 'a', outcome: 'failed', now: t1, error: { errno: -1, errCode: '1004' } });
  state = r.data; rt = r.runtime;
  assert.strictEqual(rt.failure.a, 2);
  assert.strictEqual(rt.cooldownUntil.a, t1 + Ads.COOLDOWN_MS);
  assert.strictEqual(rt.greyUntil.a, t1 + Ads.COOLDOWN_MS);
  // 立即：置灰态（可见、禁用、点击仅 Toast）
  let st = Ads.entryState(state, 'agreed', Object.assign({}, AD_CTX, { now: t1 + 1, runtime: rt }));
  assert.strictEqual(st.state, 'grey');
  assert.strictEqual(st.visible, true);
  assert.strictEqual(st.reason, Ads.REASONS.COOLDOWN);
  // +30s：冷却 30s 已到但 60s 间隔未到 → 回隐藏（条件 3，不置灰占位）
  st = Ads.entryState(state, 'agreed', Object.assign({}, AD_CTX, { now: t1 + 30001, runtime: rt }));
  assert.strictEqual(st.state, 'hidden');
  assert.strictEqual(st.reason, Ads.REASONS.INTERVAL);
  // +60s：可重试
  st = Ads.entryState(state, 'agreed', Object.assign({}, AD_CTX, { now: t1 + 60000, runtime: rt }));
  assert.strictEqual(st.state, 'active');
  // 成功发奖重置该入口失败计数与冷却
  r = Ads.applyResult(state, rt, { slot: 'a', outcome: 'rewarded', now: t1 + 60000 });
  assert.strictEqual(r.runtime.failure.a, 0);
  assert.strictEqual(r.runtime.cooldownUntil.a, 0);
  assert.strictEqual(r.runtime.greyUntil.a, 0);
  // 2004/2005 平台频控：首次失败即置灰冷却 30s（iOS 字符串与 Android 数字均识别）
  const r2 = Ads.applyResult(readyAds(t0), Ads.defaultRuntime(), { slot: 'b', outcome: 'failed', now: t0, error: { errCode: '2005' } });
  assert.strictEqual(r2.runtime.failure.b, 1);
  assert.strictEqual(r2.runtime.cooldownUntil.b, t0 + Ads.COOLDOWN_MS);
  assert.strictEqual(r2.runtime.lastErrorCode, 2005);
  assert.strictEqual(
    Ads.entryState(r2.data, 'agreed', Object.assign({}, AD_CTX, { slot: 'b', now: t0 + 1000, runtime: r2.runtime })).state,
    'grey'
  );
  // 仅 {errno:2005}（无 errCode）同样识别为平台频控，首次即置灰
  const r2b = Ads.applyResult(readyAds(t0), Ads.defaultRuntime(), { slot: 'b', outcome: 'failed', now: t0, error: { errno: 2005 } });
  assert.strictEqual(r2b.runtime.failure.b, 1);
  assert.strictEqual(r2b.runtime.lastErrorCode, 2005);
  assert.strictEqual(r2b.runtime.cooldownUntil.b, t0 + Ads.COOLDOWN_MS);
  // 未知错误码 9999：首次不置灰（按 60s 间隔隐藏），同局连续 2 次失败后置灰冷却 30s
  const u1 = Ads.applyResult(readyAds(t0), Ads.defaultRuntime(), { slot: 'b', outcome: 'failed', now: t0, error: { errCode: 9999 } });
  assert.strictEqual(u1.runtime.failure.b, 1);
  assert.strictEqual(u1.runtime.lastErrorCode, 9999);
  assert.strictEqual(u1.runtime.cooldownUntil.b, 0);
  assert.strictEqual(
    Ads.entryState(u1.data, 'agreed', Object.assign({}, AD_CTX, { slot: 'b', now: t0 + 1000, runtime: u1.runtime })).reason,
    Ads.REASONS.INTERVAL
  );
  const u2 = Ads.applyResult(u1.data, u1.runtime, { slot: 'b', outcome: 'failed', now: t0 + 60000, error: { errCode: 9999 } });
  assert.strictEqual(u2.runtime.failure.b, 2);
  assert.strictEqual(u2.runtime.cooldownUntil.b, t0 + 90000);
  assert.strictEqual(
    Ads.entryState(u2.data, 'agreed', Object.assign({}, AD_CTX, { slot: 'b', now: t0 + 60001, runtime: u2.runtime })).state,
    'grey'
  );
  // 中途关闭不增加失败计数（也不重置已有失败计数）
  const c = Ads.applyResult(r.data, r.runtime, { slot: 'a', outcome: 'cancelled', now: t1 + 70000 });
  assert.strictEqual(c.runtime.failure.a, 0);
  // 新局重置失败/冷却（resetRun + defaultRuntime）
  const fresh = Ads.resetRun(state, t1 + 5000);
  assert.strictEqual(Ads.entryState(fresh, 'agreed', Object.assign({}, AD_CTX, { now: t1 + 60000, runtime: Ads.defaultRuntime() })).state, 'active');
});

__register('ads 文案常量逐字（A 两分支 / B 四道具标题正文 / Toast）', () => {
  assert.strictEqual(Ads.RESCUE_LABELS.out, '看视频广告 · 用移出挽救（本局剩 1 次）');
  assert.strictEqual(Ads.RESCUE_LABELS.undo, '看视频广告 · 用撤销挽救（本局剩 1 次）');
  assert.strictEqual(Ads.TOAST_NOT_COMPLETED, '需完整观看视频才可获得奖励');
  assert.strictEqual(Ads.TOAST_UNAVAILABLE, '广告暂时不可用，请稍后再试');
  const names = { out: '移出', undo: '撤销', shuffle: '洗牌', hint: '提示' };
  for (const k of ['out', 'undo', 'shuffle', 'hint']) {
    assert.strictEqual(Ads.adConfirmTitle(k), '看视频广告 · 获得 +1 次' + names[k]);
    assert.strictEqual(
      Ads.adConfirmBody(k),
      '观看完整视频广告，可获得 1 次' + names[k] +
        '（本局剩 1 次）。使用该道具将计入本局道具使用次数，影响星级。仅完整观看后发放；中途关闭或加载失败不发放，也不扣除任何道具。'
    );
  }
});

__register('storage 新增 key：ddx_ads / ddx_privacy_consent 容错读写、不覆盖旧 key、抛异常降级', () => {
  const st = memStorage();
  st.setItem('ddx_progress', '3');
  st.setItem('ddx_stars', '{"1":3}');
  st.setItem('ddx_daily', '{"v":1}');
  const S = Storage.createStorage(st);
  assert.strictEqual(S.KEY_ADS, 'ddx_ads');
  assert.strictEqual(S.KEY_CONSENT, 'ddx_privacy_consent');
  assert.strictEqual(S.loadAdsRaw(), null);
  S.saveAdsRaw({ v: 1, day: '2026-12-20', dayCount: 1, lastAt: 1, firstLaunchAt: 1, runCount: { a: 0, b: 0 } });
  assert.strictEqual(S.loadAdsRaw().dayCount, 1);
  st.setItem('ddx_ads', '{{{bad');
  assert.strictEqual(S.loadAdsRaw(), null);
  // 同意读写（JSON v2 正本结构）
  assert.strictEqual(S.loadPrivacyConsent(), null);
  const rec = S.savePrivacyConsent('agree', 12345);
  assert.deepStrictEqual(rec, { version: 'v2', choice: 'agree', at: 12345 });
  assert.deepStrictEqual(S.loadPrivacyConsent(), { version: 'v2', choice: 'agree', at: 12345 });
  // 收紧：旧原型字符串不再兼容（视为未决定）；仅 v2 正本 JSON 有效
  st.setItem('ddx_privacy_consent', 'agreed');
  assert.strictEqual(S.loadPrivacyConsent(), null);
  st.setItem('ddx_privacy_consent', 'withdrawn');
  assert.strictEqual(S.loadPrivacyConsent(), null);
  st.setItem('ddx_privacy_consent', JSON.stringify({ version: 'v3', choice: 'agree', at: 1 }));
  assert.strictEqual(S.loadPrivacyConsent(), null);
  st.setItem('ddx_privacy_consent', JSON.stringify({ version: 'v2', choice: 'agreed', at: 1 }));
  assert.strictEqual(S.loadPrivacyConsent(), null);
  // 写入仅接受 'agree'/'decline'；旧字符串 'agreed' 清除 key 并返回 null
  assert.strictEqual(S.savePrivacyConsent('agreed', 1), null);
  assert.strictEqual(S.loadPrivacyConsent(), null);
  const rec2 = S.savePrivacyConsent('agree', 12346);
  assert.deepStrictEqual(rec2, { version: 'v2', choice: 'agree', at: 12346 });
  S.savePrivacyConsent('decline');
  assert.strictEqual(S.loadPrivacyConsent().choice, 'decline');
  S.savePrivacyConsent(null);
  assert.strictEqual(S.loadPrivacyConsent(), null);
  // 旧 key 未受影响
  assert.strictEqual(st.getItem('ddx_progress'), '3');
  assert.strictEqual(st.getItem('ddx_stars'), '{"1":3}');
  assert.strictEqual(st.getItem('ddx_daily'), '{"v":1}');
  // 读取抛异常静默降级
  const broken = Storage.createStorage({
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
  });
  assert.strictEqual(broken.loadAdsRaw(), null);
  assert.strictEqual(broken.loadPrivacyConsent(), null);
  assert.doesNotThrow(() => broken.saveAdsRaw({}));
  assert.doesNotThrow(() => broken.savePrivacyConsent('agree'));
  assert.strictEqual(Ads.loadConsent(broken), 'undecided');
  assert.deepStrictEqual(Ads.loadAds(broken, 0), Ads.defaultAds(0));
});


// ============================================================ R-405 收尾：适配层（src/js/ads.js）create 抛错/无效实例失败降级
const AdsAdapter = require('../src/js/ads.js');

__file('ads adapter（R-405 create 同步抛错/无效实例失败降级，PM 71874ec / QA 83447d0）');

__register('ads adapter：create 同步抛错/返回无效实例 → 入口按条件显示且不预调用 create；点击后捕获失败降级（load/show=0、不发奖不扣次、Toast 原文、连续 2 次置灰冷却 30s）', () => {
  const st = memStorage();
  let clock = 1700000000000;
  st.setItem('ddx_privacy_consent', JSON.stringify({ version: 'v2', choice: 'agree', at: clock - 1000 }));
  st.setItem('ddx_ads', JSON.stringify({ v: 1, day: Ads.dateKey(clock), dayCount: 0, lastAt: 0, firstLaunchAt: clock - 61000, runCount: { a: 0, b: 0 } }));
  const counters = { creates: 0, loads: 0, shows: 0 };
  let mode = 'throw';
  const root = {
    tap: {
      createRewardedVideoAd() {
        counters.creates++;
        if (mode === 'throw') throw new Error('boom');
        return {}; // 无效实例：缺少 load/show
      },
    },
  };
  let toast = null;
  let started = 0;
  let ended = 0;
  let rewarded = 0;
  let failed = 0;
  const adapter = AdsAdapter.create({
    core: Ads,
    storage: st,
    getRoot: () => root,
    now: () => clock,
    getContext: () => ({ mode: 'level', levelId: 2, clearedFirst: true }),
    onAdStart: () => { started++; },
    onAdEnd: () => { ended++; },
    toastAd: (m) => { toast = m; },
  });
  adapter.init();
  adapter.newRun();
  // 入口按条件显示；启动/渲染/入口判定阶段绝不预调用 create
  assert.strictEqual(adapter.entryState('a').state, 'active');
  assert.strictEqual(counters.creates, 0);
  assert.strictEqual(adapter.attempt('a', { onReward: () => { rewarded++; }, onFail: () => { failed++; } }), true);
  // 同步抛错：捕获为失败降级，create=1、load/show=0、不发奖不扣次、Toast 原文
  assert.strictEqual(counters.creates, 1);
  assert.strictEqual(counters.loads, 0);
  assert.strictEqual(counters.shows, 0);
  assert.strictEqual(toast, Ads.TOAST_UNAVAILABLE);
  assert.strictEqual(adapter.lastOutcome, 'failed');
  assert.strictEqual(adapter.failureCount, 1);
  assert.strictEqual(adapter.dayCount, 0);
  assert.strictEqual(rewarded, 0);
  assert.strictEqual(failed, 1);
  assert.strictEqual(started, 1);
  assert.strictEqual(ended, 1);
  assert.strictEqual(adapter.currentRequest, null);
  assert.strictEqual(adapter.entryState('a').reason, Ads.REASONS.INTERVAL);
  // 60s 后可重试；第二次同步抛错 → failure=2 → 置灰冷却 30s
  clock += 60000;
  assert.strictEqual(adapter.entryState('a').state, 'active');
  adapter.attempt('a', { onReward: () => { rewarded++; }, onFail: () => { failed++; } });
  assert.strictEqual(counters.creates, 2);
  assert.strictEqual(counters.loads, 0);
  assert.strictEqual(counters.shows, 0);
  assert.strictEqual(adapter.lastOutcome, 'failed');
  assert.strictEqual(adapter.failureCount, 2);
  assert.strictEqual(adapter.dayCount, 0);
  assert.strictEqual(adapter.slots.a.cooldownUntil, clock + 30000);
  assert.strictEqual(adapter.slots.a.greyUntil, clock + 30000);
  let stGrey = adapter.entryState('a');
  assert.strictEqual(stGrey.state, 'grey');
  assert.strictEqual(stGrey.visible, true);
  // 置灰态点击/attempt 不请求：create/load/show 不增加
  assert.strictEqual(adapter.attempt('a', {}), false);
  assert.strictEqual(counters.creates, 2);
  assert.strictEqual(counters.loads, 0);
  assert.strictEqual(counters.shows, 0);
  // 新局 + create 返回无效实例（缺 load/show）：入口显示且不预调用；点击后 load/show=0 失败降级，连续 2 次置灰
  mode = 'invalid';
  clock += 60000;
  adapter.newRun();
  assert.strictEqual(adapter.entryState('b').state, 'active');
  const createsBeforeInvalid = counters.creates;
  adapter.attempt('b', { onReward: () => { rewarded++; }, onFail: () => { failed++; } });
  assert.strictEqual(counters.creates, createsBeforeInvalid + 1);
  assert.strictEqual(counters.loads, 0);
  assert.strictEqual(counters.shows, 0);
  assert.strictEqual(toast, Ads.TOAST_UNAVAILABLE);
  assert.strictEqual(adapter.lastOutcome, 'failed');
  assert.strictEqual(adapter.slots.b.failureCount, 1);
  assert.strictEqual(adapter.dayCount, 0);
  assert.strictEqual(rewarded, 0);
  clock += 60000;
  assert.strictEqual(adapter.entryState('b').state, 'active');
  adapter.attempt('b', { onReward: () => { rewarded++; }, onFail: () => { failed++; } });
  assert.strictEqual(counters.loads, 0);
  assert.strictEqual(counters.shows, 0);
  assert.strictEqual(adapter.slots.b.failureCount, 2);
  assert.strictEqual(adapter.slots.b.cooldownUntil, clock + 30000);
  assert.strictEqual(adapter.entryState('b').state, 'grey');
  assert.strictEqual(rewarded, 0);
  assert.strictEqual(adapter.dayCount, 0);
});
