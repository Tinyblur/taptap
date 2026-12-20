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
const Rewards = require('../src/js/core/rewards.js');
const Assets = require('../src/js/assets.js').DDX.Assets;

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
    totalDone: 1,
    maxStreak: 1,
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
  // 非法 dateKey 原样返回（容错；v1.7 只追加字段 totalDone/maxStreak 按旧档口径回填）
  const bad = Daily.updateDaily(prev, 'not-a-date', { stars: 3, timeMs: 1 });
  assert.deepStrictEqual(bad, {
    v: 1,
    lastDone: '2026-12-20',
    streak: 1,
    history: { '2026-12-20': { stars: 2, timeMs: 5000 } },
    totalDone: 1,
    maxStreak: 1,
  });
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
  // 默认空数据（v1.7 追加 totalDone/maxStreak 字段）
  let d = st.loadDaily();
  assert.deepStrictEqual(d, { v: 1, lastDone: null, streak: 0, history: {}, totalDone: 0, maxStreak: 0 });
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
    totalDone: 1,
    maxStreak: 1,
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
  assert.deepStrictEqual(st.loadDaily(), { v: 1, lastDone: null, streak: 0, history: {}, totalDone: 0, maxStreak: 0 });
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
  assert.deepStrictEqual(st.loadDaily(), {
    v: 1,
    lastDone: null,
    streak: 0,
    history: { '2026-12-20': { stars: 3, timeMs: 0 } },
    totalDone: 1,
    maxStreak: 0,
  });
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
  assert.deepStrictEqual(st2.loadDaily(), { v: 1, lastDone: null, streak: 0, history: {}, totalDone: 0, maxStreak: 0 });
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

// ============================================================ v1.7 视觉奖励 MVP（主题套装）
__file('v1.7 rewards（五主题定义/解锁条件/状态机）');

__register('REWARD_DEFS：五主题顺序/名称/说明/条件行逐字对齐 ued-spec v1.7 §18.1', () => {
  assert.deepStrictEqual(Rewards.THEME_IDS, ['default', 'starry', 'dawn', 'abyss', 'neon']);
  assert.deepStrictEqual(
    Rewards.REWARD_DEFS.map((d) => [d.id, d.name, d.desc, d.cond]),
    [
      ['default', '默认', '经典原版 · 奶油底牌面', '初始主题'],
      ['starry', '星夜', '深空星卡 · 星夜特效', '通关第 10 关解锁'],
      ['dawn', '晨曦', '奶油日光卡 · 晨曦天空', '通关第 5 关解锁'],
      ['abyss', '深海', '深蓝荧光卡 · 深海特效', '每日挑战累计打卡 7 天解锁'],
      ['neon', '霓虹', '暗夜霓虹卡 · 赛博特效', '单局达成 5 连消解锁'],
    ]
  );
  // 文案红线：无活动/限时/抽奖/免费/必得/绝版等表述，无第三方品牌/绝对化用语
  const banned = ['活动', '限时', '抽奖', '免费', '必得', '绝版', '限定', '最强', '第一', '唯一', '现金', '红包', '100%', '消消乐'];
  for (const d of Rewards.REWARD_DEFS) {
    for (const str of [d.name, d.desc, d.cond]) {
      for (const w of banned) assert.ok(str.indexOf(w) < 0, '文案含禁用词「' + w + '」：' + str);
    }
  }
  assert.strictEqual(Rewards.defById('starry').name, '星夜');
  assert.strictEqual(Rewards.defById('nope'), null);
});

__register('提示高亮最终色（§18.3）：默认 #FFC400 / 星夜 #8FE3FF / 晨曦 #FF7A3D / 深海 #8CF4FA / 霓虹 #3DF5FF', () => {
  assert.strictEqual(Rewards.hintFor('default').color, '#FFC400');
  assert.strictEqual(Rewards.hintFor('default').glow, 'rgba(255,196,0,0.9)');
  assert.strictEqual(Rewards.hintFor('default').outline, null);
  assert.strictEqual(Rewards.hintFor('default').pulse, true);
  assert.strictEqual(Rewards.hintFor('default').width, 3);
  assert.strictEqual(Rewards.hintFor('starry').color, '#8FE3FF');
  assert.strictEqual(Rewards.hintFor('starry').glow, 'rgba(143,227,255,0.9)');
  assert.strictEqual(Rewards.hintFor('starry').width, 4);
  assert.strictEqual(Rewards.hintFor('dawn').color, '#FF7A3D');
  assert.strictEqual(Rewards.hintFor('dawn').glow, 'rgba(255,122,61,0.9)');
  assert.deepStrictEqual(Rewards.hintFor('dawn').outline, { color: '#5D4037', width: 2 });
  assert.strictEqual(Rewards.hintFor('abyss').color, '#8CF4FA');
  assert.strictEqual(Rewards.hintFor('abyss').glow, 'rgba(140,244,250,0.9)');
  assert.strictEqual(Rewards.hintFor('neon').color, '#3DF5FF');
  assert.strictEqual(Rewards.hintFor('neon').glow, 'rgba(61,245,255,0.9)');
  assert.deepStrictEqual(Rewards.hintFor('neon').outline, { color: '#120A24', width: 2 });
  // 告急红五主题不变
  assert.strictEqual(Rewards.DANGER_RED, '#FF6B6B');
  for (const id of Rewards.THEME_IDS) assert.strictEqual(Rewards.vfxFor(id) ? Rewards.vfxFor(id).hint.color : '#FFC400', Rewards.hintFor(id).color);
});

__register('五主题 VFX 色板/参数与 §18.4 表一致（取自 skin.json.vfx；default=null 保持 v1.1）', () => {
  assert.strictEqual(Rewards.vfxFor('default'), null);
  for (const id of ['starry', 'dawn', 'abyss', 'neon']) {
    const v = Rewards.vfxFor(id);
    assert.ok(v && v.particles && v.ring && v.confetti && v.trail && v.ambient, id + ' VFX 配置缺失');
    assert.strictEqual(v.particles.perBurst, 12);
    assert.strictEqual(v.particles.perBurstCombo, 14);
    assert.strictEqual(v.particles.maxPerBurst, 16);
    assert.strictEqual(v.particles.lifeMs, 380);
    assert.strictEqual(v.particles.images.length, 4);
    assert.ok(v.particles.colors.length >= 4);
    assert.strictEqual(v.confetti.count, 60);
    assert.strictEqual(v.confetti.images.length, 4);
    assert.strictEqual(v.confetti.colors.length, 4);
    assert.strictEqual(v.ring.durationMs, 180);
    assert.strictEqual(v.ring.colors.length, 2);
    assert.strictEqual(v.trail.maxActive, 8);
    assert.strictEqual(v.trail.lifeMs, 120);
    assert.strictEqual(v.ambient.count, 12);
    assert.strictEqual(v.ambient.alphaMax, 0.35);
    assert.strictEqual(v.ambient.updateHz, 24);
  }
  assert.deepStrictEqual(Rewards.vfxFor('starry').particles.colors, ['#FFE08A', '#9AE8FF', '#FFF6D8', '#FFA8DD']);
  assert.deepStrictEqual(Rewards.vfxFor('starry').ring.colors, ['#FFE08A', '#8FE3FF']);
  assert.strictEqual(Rewards.vfxFor('starry').comboText.fill, '#FFE066');
  assert.strictEqual(Rewards.vfxFor('starry').comboText.stroke, '#1E2258');
  assert.deepStrictEqual(Rewards.vfxFor('dawn').particles.images, ['particle_sun', 'particle_petal', 'particle_puff', 'particle_spark']);
  assert.strictEqual(Rewards.vfxFor('dawn').comboText.fill, '#FF5E4A');
  assert.strictEqual(Rewards.vfxFor('dawn').flashTint, '#FFF3D6');
  assert.deepStrictEqual(Rewards.vfxFor('abyss').ring.colors, ['#7FF0F5', '#FFB48A']);
  assert.strictEqual(Rewards.vfxFor('abyss').comboText.stroke, '#092238');
  assert.deepStrictEqual(Rewards.vfxFor('neon').confetti.colors, ['#3DF5FF', '#FF4FD8', '#FFE83B', '#A56BFF']);
  assert.strictEqual(Rewards.vfxFor('neon').flashTint, '#EDE4FF');
});

__register('解锁条件：default 恒解锁；starry 第 10 关；dawn 第 5 关；abyss 累计打卡 7 天；neon a_combo5；a_rescue 不映射', () => {
  const ctx0 = { progress: 1, stars: {}, daily: { totalDone: 0 }, achv: {} };
  assert.strictEqual(Rewards.isUnlocked('default', ctx0), true);
  assert.strictEqual(Rewards.isUnlocked('starry', ctx0), false);
  assert.strictEqual(Rewards.isUnlocked('dawn', ctx0), false);
  assert.strictEqual(Rewards.isUnlocked('abyss', ctx0), false);
  assert.strictEqual(Rewards.isUnlocked('neon', ctx0), false);
  // starry：只认 stars['10']>=1；progress=10 在通关第 9 关后成立，不得提前解锁
  assert.strictEqual(Rewards.isUnlocked('starry', { progress: 10, stars: {} }), false);
  assert.strictEqual(Rewards.isUnlocked('starry', { progress: 10, stars: { 10: 0 } }), false);
  assert.strictEqual(Rewards.isUnlocked('starry', { progress: 9, stars: { 10: 1 } }), true);
  assert.strictEqual(Rewards.isUnlocked('starry', { progress: 10, stars: { 10: 1 } }), true);
  // dawn：stars['5']>=1 为主、progress>=6 兜底
  assert.strictEqual(Rewards.isUnlocked('dawn', { progress: 5, stars: { 5: 1 } }), true);
  assert.strictEqual(Rewards.isUnlocked('dawn', { progress: 6, stars: {} }), true);
  assert.strictEqual(Rewards.isUnlocked('dawn', { progress: 5, stars: { 5: 0 } }), false);
  assert.strictEqual(Rewards.isUnlocked('dawn', { progress: 4, stars: { 5: 2 } }), true);
  // abyss：totalDone>=7（不要求连续）；缺失字段时按 history/streak 保守派生
  assert.strictEqual(Rewards.isUnlocked('abyss', { daily: { totalDone: 7 } }), true);
  assert.strictEqual(Rewards.isUnlocked('abyss', { daily: { totalDone: 6 } }), false);
  assert.strictEqual(Rewards.isUnlocked('abyss', { daily: { totalDone: 3, streak: 3 } }), false);
  assert.strictEqual(
    Rewards.isUnlocked('abyss', { daily: { streak: 2, history: { '2026-12-01': {}, '2026-12-02': {}, '2026-12-03': {} } } }),
    false
  );
  assert.strictEqual(
    Rewards.isUnlocked('abyss', { daily: { streak: 2, history: { '2026-12-01': {}, '2026-12-02': {}, '2026-12-03': {}, '2026-12-04': {}, '2026-12-05': {}, '2026-12-06': {}, '2026-12-07': {} } } }),
    true
  );
  // neon：a_combo5 存在即解锁；a_rescue 不映射；无记录不推测
  assert.strictEqual(Rewards.isUnlocked('neon', { achv: { a_combo5: '2026-12-20T00:00:00.000Z' } }), true);
  assert.strictEqual(Rewards.isUnlocked('neon', { achv: { a_rescue: '2026-12-20T00:00:00.000Z' } }), false);
  assert.strictEqual(Rewards.isUnlocked('neon', { achv: { unlocked: { a_combo5: 'x' } } }), true);
  assert.strictEqual(Rewards.isUnlocked('neon', { achv: {} }), false);
  // 未知主题 / a_rescue 永不映射
  assert.strictEqual(Rewards.isUnlocked('a_rescue', { progress: 10, stars: { 10: 3 } }), false);
  assert.strictEqual(Rewards.isUnlocked('warm', { progress: 10 }), false);
  // 固定顺序返回
  assert.deepStrictEqual(
    Rewards.unlockedIds({
      progress: 10,
      stars: { 5: 3, 10: 3 },
      daily: { totalDone: 7 },
      achv: { a_combo5: 't' },
    }),
    ['default', 'starry', 'dawn', 'abyss', 'neon']
  );
  assert.strictEqual(Rewards.unlockedCount(ctx0), 1);
});

__register('ddx_rewards 状态：默认结构、非法/锁定 selected 回退 default、旧三字段结构兼容、seen 只追加不覆盖', () => {
  assert.deepStrictEqual(Rewards.defaultState(), { v: 1, selected: { theme: 'default' }, seen: {} });
  const ctx5 = { progress: 6, stars: { 5: 3 } };
  assert.deepStrictEqual(Rewards.normalizeState(null, ctx5), Rewards.defaultState());
  assert.deepStrictEqual(Rewards.normalizeState('broken', ctx5), Rewards.defaultState());
  assert.deepStrictEqual(Rewards.normalizeState({ selected: { theme: 'nope' } }, ctx5).selected, { theme: 'default' });
  // selected 仅允许已解锁主题
  assert.deepStrictEqual(Rewards.normalizeState({ selected: { theme: 'dawn' } }, ctx5).selected, { theme: 'dawn' });
  assert.deepStrictEqual(Rewards.normalizeState({ selected: { theme: 'starry' } }, ctx5).selected, { theme: 'default' });
  assert.deepStrictEqual(Rewards.normalizeState({ selected: { theme: 'neon' } }, ctx5).selected, { theme: 'default' });
  // v1.6 三字段结构兼容（三字段一致才等价识别）
  assert.strictEqual(
    Rewards.normalizeState({ selected: { tile: 'dawn', bg: 'dawn', fx: 'dawn' } }, ctx5).selected.theme,
    'dawn'
  );
  assert.strictEqual(
    Rewards.normalizeState({ selected: { tile: 'dawn', bg: 'dawn', fx: 'default' } }, ctx5).selected.theme,
    'default'
  );
  // seen 保留合法值、丢弃非法项、不覆盖已有
  const raw = { v: 1, selected: { theme: 'dawn' }, seen: { dawn: 'T1', bad: 'x', starry: 123 } };
  const norm = Rewards.normalizeState(raw, ctx5);
  assert.deepStrictEqual(norm.seen, { dawn: 'T1' });
  assert.strictEqual(Rewards.markSeen(norm, ['dawn', 'default'], 'T2').seen.dawn, 'T1', '已有 seen 时间不覆盖');
  assert.strictEqual(Rewards.markSeen(norm, ['default'], 'T2').seen.default, 'T2');
  // 纯函数不修改入参
  assert.deepStrictEqual(raw.seen, { dawn: 'T1', bad: 'x', starry: 123 });
});

__register('新解锁/红点：默认主题不弹；已解锁未 seen 按固定顺序；markSeen 后幂等；equip 仅允许已解锁', () => {
  const ctx = {
    progress: 10,
    stars: { 5: 3, 10: 3 },
    daily: { totalDone: 7 },
    achv: { a_combo5: 't' },
  };
  const st = Rewards.defaultState();
  // 默认初始主题不作为新解锁提示/红点
  assert.deepStrictEqual(Rewards.newUnlockIds(st, { progress: 1, stars: {}, daily: {}, achv: {} }), []);
  assert.deepStrictEqual(Rewards.newUnlockIds(st, ctx), ['starry', 'dawn', 'abyss', 'neon']);
  assert.strictEqual(Rewards.hasNewUnlock(st, ctx), true);
  const seen = Rewards.markSeen(st, ['starry', 'dawn'], 'T1');
  assert.deepStrictEqual(Rewards.newUnlockIds(seen, ctx), ['abyss', 'neon']);
  assert.strictEqual(Rewards.hasNewUnlock(seen, ctx), true);
  const allSeen = Rewards.markSeen(seen, Rewards.unlockedIds(ctx), 'T2');
  assert.deepStrictEqual(Rewards.newUnlockIds(allSeen, ctx), []);
  assert.strictEqual(Rewards.hasNewUnlock(allSeen, ctx), false);
  assert.strictEqual(allSeen.seen.starry, 'T1', '不覆盖已查看时间');
  // 重复 markSeen 幂等
  assert.deepStrictEqual(Rewards.markSeen(allSeen, ['starry'], 'T3'), allSeen);
  // equip：仅已解锁可装备，保留 seen
  const eq = Rewards.equip(st, 'starry', ctx);
  assert.strictEqual(Rewards.selectedTheme(eq), 'starry');
  assert.strictEqual(Rewards.selectedTheme(Rewards.equip(st, 'warm', ctx)), 'default');
  assert.strictEqual(Rewards.selectedTheme(Rewards.equip(st, 'starry', { progress: 1, stars: {}, daily: {}, achv: {} })), 'default');
  assert.deepStrictEqual(eq.seen, {});
  const eq2 = Rewards.equip(seen, 'dawn', ctx);
  assert.strictEqual(eq2.seen.starry, 'T1');
  // 同输入重复判定结果一致（无随机）
  assert.deepStrictEqual(Rewards.newUnlockIds(st, ctx), Rewards.newUnlockIds(st, ctx));
});

__register('旧存档补评估：无 ddx_rewards 时按现有进度/打卡/成就派生，幂等且不写旧 key', () => {
  const impl = fakeStorage();
  impl.setItem('ddx_progress', '10');
  impl.setItem('ddx_stars', JSON.stringify({ 5: 3, 10: 3 }));
  impl.setItem('ddx_daily', JSON.stringify({ v: 1, lastDone: '2026-12-20', streak: 7, history: { '2026-12-20': { stars: 3, timeMs: 1000 } } }));
  impl.setItem('ddx_achv', JSON.stringify({ v: 1, unlocked: { a_combo5: '2026-12-20T00:00:00.000Z' } }));
  const st = Storage.createStorage(impl);
  const save = st.load();
  const daily = st.loadDaily();
  const achv = st.loadAchv();
  const ctx = Rewards.ctxFrom(save, daily, achv);
  const rewards = Rewards.normalizeState(st.loadRewards(), ctx); // 旧档无 ddx_rewards → 默认
  assert.deepStrictEqual(rewards, { v: 1, selected: { theme: 'default' }, seen: {} });
  assert.deepStrictEqual(Rewards.unlockedIds(ctx), ['default', 'starry', 'dawn', 'abyss', 'neon']);
  assert.deepStrictEqual(Rewards.newUnlockIds(rewards, ctx), ['starry', 'dawn', 'abyss', 'neon']);
  // 旧 key 字节未变（仅读取派生，不写回）
  assert.strictEqual(impl.getItem('ddx_progress'), '10');
  assert.strictEqual(impl.getItem('ddx_stars'), JSON.stringify({ 5: 3, 10: 3 }));
  assert.strictEqual(impl.getItem('ddx_daily'), JSON.stringify({ v: 1, lastDone: '2026-12-20', streak: 7, history: { '2026-12-20': { stars: 3, timeMs: 1000 } } }));
  assert.strictEqual(impl.getItem('ddx_rewards'), null);
  // 写 seen 后只新增 ddx_rewards，不改其他 key
  const seen = Rewards.markSeen(rewards, Rewards.unlockedIds(ctx), 'T1');
  st.saveRewards(seen);
  assert.ok(impl.getItem('ddx_rewards').indexOf('"theme":"default"') >= 0);
  assert.strictEqual(impl.getItem('ddx_progress'), '10');
});

__file('v1.7 daily 追加字段 totalDone/maxStreak（旧档回填/同日只计 1 次/断签不清零/裁剪不丢）');

__register('旧档回填：totalDone=max(history 有效条目, streak)、maxStreak=max(maxStreak, streak)，只追加不虚增', () => {
  // 情况 A：history 5 条、streak 2 → totalDone=5, maxStreak=2
  const oldA = {
    v: 1,
    lastDone: '2026-12-20',
    streak: 2,
    history: {
      '2026-12-16': { stars: 3, timeMs: 1000 },
      '2026-12-17': { stars: 2, timeMs: 1000 },
      '2026-12-18': { stars: 1, timeMs: 1000 },
      '2026-12-19': { stars: 3, timeMs: 1000 },
      '2026-12-20': { stars: 3, timeMs: 1000 },
    },
  };
  const impl = fakeStorage();
  impl.setItem('ddx_daily', JSON.stringify(oldA));
  const st = Storage.createStorage(impl);
  const loaded = st.loadDaily();
  assert.strictEqual(loaded.totalDone, 5);
  assert.strictEqual(loaded.maxStreak, 2);
  // 读取不写回（不改旧档原字段）
  assert.strictEqual(impl.getItem('ddx_daily'), JSON.stringify(oldA));
  // 同日重玩不加 totalDone
  const same = Daily.updateDaily(loaded, '2026-12-20', { stars: 3, timeMs: 500 });
  assert.strictEqual(same.totalDone, 5);
  assert.strictEqual(same.streak, 2);
  assert.strictEqual(same.maxStreak, 2);
  // 新的一天 +1
  const next = Daily.updateDaily(same, '2026-12-21', { stars: 3, timeMs: 500 });
  assert.strictEqual(next.totalDone, 6);
  assert.strictEqual(next.streak, 3);
  assert.strictEqual(next.maxStreak, 3);
  // 情况 B：history 2 条、streak 9 → totalDone=max(2,9)=9, maxStreak=9
  const oldB = { v: 1, lastDone: '2026-12-20', streak: 9, history: { '2026-12-19': {}, '2026-12-20': {} } };
  const implB = fakeStorage();
  implB.setItem('ddx_daily', JSON.stringify(oldB));
  const lb = Storage.createStorage(implB).loadDaily();
  assert.strictEqual(lb.totalDone, 9);
  assert.strictEqual(lb.maxStreak, 9);
  // 已有合法 totalDone/maxStreak 不被回填降低
  const implC = fakeStorage();
  implC.setItem('ddx_daily', JSON.stringify({ v: 1, lastDone: '2026-12-20', streak: 1, history: {}, totalDone: 20, maxStreak: 8 }));
  const lc = Storage.createStorage(implC).loadDaily();
  assert.strictEqual(lc.totalDone, 20);
  assert.strictEqual(lc.maxStreak, 8);
});

__register('累计打卡：同日多次只计 1 次、断签不清零、回拨不增加、maxStreak 只增不减', () => {
  let d = null;
  for (let day = 1; day <= 7; day++) {
    const key = '2026-12-0' + day;
    d = Daily.updateDaily(d, key, { stars: 3, timeMs: 1000 });
    // 同日重玩 3 次
    d = Daily.updateDaily(d, key, { stars: 2, timeMs: 900 });
    d = Daily.updateDaily(d, key, { stars: 3, timeMs: 800 });
    d = Daily.updateDaily(d, key, { stars: 1, timeMs: 700 });
    assert.strictEqual(d.totalDone, day, '第 ' + day + ' 天同日多次只计 1 次');
    assert.strictEqual(d.maxStreak, day);
  }
  assert.strictEqual(d.totalDone, 7);
  assert.strictEqual(d.streak, 7);
  // 断签（隔两天）：streak 归 1，totalDone 不清零
  d = Daily.updateDaily(d, '2026-12-10', { stars: 1, timeMs: 1000 });
  assert.strictEqual(d.streak, 1);
  assert.strictEqual(d.totalDone, 8);
  assert.strictEqual(d.maxStreak, 7, '断签后历史最长连续天数保留');
  // 回拨时间：totalDone/maxStreak 不增加、不覆盖
  const snap = JSON.parse(JSON.stringify(d));
  d = Daily.updateDaily(d, '2026-12-09', { stars: 3, timeMs: 100 });
  assert.deepStrictEqual(d, snap);
  d = Daily.updateDaily(d, 'not-a-date', { stars: 3, timeMs: 100 });
  assert.deepStrictEqual(d, snap);
  // 再连续 8 天 → maxStreak 超过旧值
  let key = '2026-12-11';
  for (let i = 0; i < 8; i++) {
    d = Daily.updateDaily(d, key, { stars: 2, timeMs: 100 });
    key = Daily.addDays(key, 1);
  }
  assert.strictEqual(d.streak, 9);
  assert.strictEqual(d.maxStreak, 9);
  assert.strictEqual(d.totalDone, 16);
});

__register('40 天连续打卡：history 裁剪 31 天但 totalDone/maxStreak 不丢（累计 40）', () => {
  let d = null;
  let key = '2026-11-01';
  for (let i = 0; i < 40; i++) {
    d = Daily.updateDaily(d, key, { stars: 1 + (i % 3), timeMs: 1000 + i });
    key = Daily.addDays(key, 1);
  }
  assert.strictEqual(Object.keys(d.history).length, 31);
  assert.strictEqual(d.totalDone, 40);
  assert.strictEqual(d.maxStreak, 40);
  assert.strictEqual(d.streak, 40);
});

__register('daily 损坏/非法新字段：totalDone/maxStreak 保守回退不抛错', () => {
  const impl = fakeStorage();
  impl.setItem('ddx_daily', JSON.stringify({ v: 1, lastDone: '2026-12-20', streak: 3, history: {}, totalDone: -5, maxStreak: 'x' }));
  const st = Storage.createStorage(impl);
  const d = st.loadDaily();
  assert.strictEqual(d.totalDone, 3, '非法 totalDone 按 max(history=0, streak=3) 回填');
  assert.strictEqual(d.maxStreak, 3, '非法 maxStreak 按 streak 回填');
  // 非对象/损坏
  impl.setItem('ddx_daily', '[]');
  assert.strictEqual(Storage.createStorage(impl).loadDaily().totalDone, 0);
  assert.strictEqual(Storage.createStorage(impl).loadDaily().maxStreak, 0);
});

__file('v1.7 storage ddx_rewards（新增 key/旧档/损坏/隐私模式降级/不覆盖旧 key）');

__register('ddx_rewards 键名与结构：默认 default、写入/读回一致、不触碰既有 key、ddx_skin 不启用', () => {
  assert.strictEqual(Storage.KEY_REWARDS, 'ddx_rewards');
  const impl = fakeStorage();
  const st = Storage.createStorage(impl);
  assert.deepStrictEqual(st.loadRewards(), { v: 1, selected: { theme: 'default' }, seen: {} });
  const data = { v: 1, selected: { theme: 'starry' }, seen: { starry: '2026-12-20T12:00:00.000Z' } };
  st.saveRewards(data);
  assert.ok(impl._map.has('ddx_rewards'));
  assert.ok(!impl._map.has('ddx_skin'), '不写 ddx_skin');
  assert.deepStrictEqual(st.loadRewards(), data);
  // 不触碰既有 key
  assert.ok(!impl._map.has('ddx_progress') && !impl._map.has('ddx_stars') && !impl._map.has('ddx_achv') && !impl._map.has('ddx_daily'));
  // 旧三字段 selected 结构读取兼容（三字段一致等价识别）
  const impl2 = fakeStorage();
  impl2.setItem('ddx_rewards', JSON.stringify({ v: 1, selected: { tile: 'starry', bg: 'starry', fx: 'starry' }, seen: {} }));
  assert.strictEqual(Storage.createStorage(impl2).loadRewards().selected.theme, 'starry');
  impl2.setItem('ddx_rewards', JSON.stringify({ v: 1, selected: { tile: 'starry', bg: 'dawn', fx: 'starry' }, seen: {} }));
  assert.strictEqual(Storage.createStorage(impl2).loadRewards().selected.theme, 'default');
  // 旧 ddx_skin 仅忽略不报错
  impl2.setItem('ddx_skin', 'starry');
  assert.doesNotThrow(() => Storage.createStorage(impl2).loadRewards());
  assert.strictEqual(Storage.createStorage(impl2).loadRewards().selected.theme, 'default');
});

__register('ddx_rewards 损坏/隐私模式/不可用静默回退默认主题（不抛错、不阻塞）', () => {
  const impl = fakeStorage();
  const st = Storage.createStorage(impl);
  for (const bad of ['{broken json!!', '[]', 'null', '"str"', JSON.stringify({ selected: { theme: 'evil' }, seen: { evil: 'T' } })]) {
    impl.setItem('ddx_rewards', bad);
    const d = st.loadRewards();
    assert.deepStrictEqual(d, { v: 1, selected: { theme: 'default' }, seen: {} });
  }
  const throwing = {
    getItem: () => {
      throw new Error('denied');
    },
    setItem: () => {
      throw new Error('denied');
    },
  };
  const st2 = Storage.createStorage(throwing);
  assert.deepStrictEqual(st2.loadRewards(), { v: 1, selected: { theme: 'default' }, seen: {} });
  assert.doesNotThrow(() => st2.saveRewards({ v: 1, selected: { theme: 'starry' }, seen: {} }));
});

__register('assets 主题清单：默认 manifest 完全不变；四套 skin manifest 16 牌面 + board_bg + 8 fx；缩略图 5 张', () => {
  const def = Assets.manifest();
  // 默认键/路径保持不变（v1/v1.1 回归）
  assert.strictEqual(def.tile_circle, 'pieces/tile_circle.png');
  assert.strictEqual(def.tile_circle_dark, 'pieces/tile_circle_dark.png');
  assert.strictEqual(def.board_bg, 'backgrounds/board_bg.png');
  assert.strictEqual(def.start_bg, 'backgrounds/start_bg.png');
  assert.strictEqual(def.share_bg, 'backgrounds/share_bg.png');
  assert.strictEqual(def.confetti_1, 'fx/confetti_1.png');
  assert.strictEqual(def.particle_circle, 'fx/particle_circle.png');
  assert.strictEqual(Object.keys(def).length, 59);
  assert.ok(!Object.keys(def).some((k) => k.indexOf('skins/') >= 0), '默认 manifest 不含主题资产（不预加载全部）');
  assert.deepStrictEqual(Assets.SKIN_IDS, ['starry', 'dawn', 'abyss', 'neon']);
  assert.strictEqual(Assets.skinManifest('default'), null);
  assert.strictEqual(Assets.skinManifest('nope'), null);
  for (const id of Assets.SKIN_IDS) {
    const m = Assets.skinManifest(id);
    assert.strictEqual(Object.keys(m).length, 25, id + ' manifest 应为 16 牌面 + board_bg + 8 fx');
    for (const p of Assets.PATTERNS) {
      assert.strictEqual(m['tile_' + p], 'skins/' + id + '/pieces/tile_' + p + '.png');
      assert.strictEqual(m['tile_' + p + '_dark'], 'skins/' + id + '/pieces/tile_' + p + '_dark.png');
    }
    assert.strictEqual(m.board_bg, 'skins/' + id + '/backgrounds/board_bg.png');
    for (let i = 1; i <= 4; i++) assert.strictEqual(m['confetti_' + i], 'skins/' + id + '/fx/confetti_' + i + '.png');
    assert.strictEqual(Object.keys(m).filter((k) => k.indexOf('particle_') === 0).length, 4);
    const thumb = Assets.skinThumbManifest(id);
    assert.strictEqual(Object.keys(thumb).length, 5);
    assert.ok(thumb.board_bg && thumb.tile_circle && thumb.tile_star && thumb.tile_heart && thumb.tile_circle_dark);
    // manifest 声明的文件全部真实存在（不新增外网/不引用缺失文件）
    const root = path.join(__dirname, '..', 'assets');
    for (const k in m) {
      assert.ok(fs.existsSync(path.join(root, m[k])), '资产缺失：' + m[k]);
    }
  }
});

__register('隐私本地数据接口：列出 ddx_rewards 与 ddx_daily.totalDone/maxStreak（待法务文本，研发不改正本）', () => {
  assert.deepStrictEqual(Rewards.PRIVACY_LOCAL_DATA.keys, ['ddx_rewards', 'ddx_daily']);
  const ids = Rewards.PRIVACY_LOCAL_DATA.pending.map((p) => p.key);
  assert.ok(ids.indexOf('ddx_rewards') >= 0);
  assert.ok(Rewards.PRIVACY_LOCAL_DATA.pending.some((p) => p.key === 'ddx_daily' && /totalDone/.test(p.fields) && /maxStreak/.test(p.fields)));
});
