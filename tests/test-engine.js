/**
 * tests/test-engine.js — 对局引擎（game.js）级测试。
 * game.js 为浏览器脚本（无 DOM 依赖），通过受控全局对象加载进 Node，
 * 验证完整对局流程：入槽→消除→胜负结算、道具生效与次数限制、撤销/洗牌/提示/移出、
 * 星级与存档落地、快速连续点击不丢输入。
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

// ---- 在 Node 中加载浏览器脚本 game.js ----
function loadGame() {
  const g = { DDX: { Rng, Occlusion: Occ, Slot, Items, Stars, Generator: Gen, Storage } };
  const code = fs.readFileSync(path.join(__dirname, '../src/js/game.js'), 'utf8');
  // eslint-disable-next-line no-new-func
  const fn = new Function('self', 'window', 'module', 'exports', '__filename', '__dirname', code);
  fn(g, g, undefined, undefined, '', '');
  return g.DDX.Game;
}
const { GameEngine } = loadGame();

function fakeStorageImpl() {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)) };
}

function makeEngine(levelConfig, opts) {
  const impl = fakeStorageImpl();
  const storage = Storage.createStorage(impl);
  const sounds = [];
  const audio = {
    play: (n) => sounds.push(n),
    setMuted: () => {},
    isMuted: () => false,
    unlock: () => {},
  };
  const events = [];
  const game = new GameEngine({
    storage,
    audio,
    seed: (opts && opts.seed) || 7,
    onEvent: (e) => events.push(e),
  });
  return { game, storage, impl, sounds, events };
}

const L1 = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/config/levels/level-01.json'), 'utf8'));
const L4 = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/config/levels/level-04.json'), 'utf8'));

/**
 * 简单会玩的策略：优先补成 3 消 > 槽内已有 1 张 > 可点中同类型最多。
 * 牌堆空而临时区有牌时，把临时区牌移回卡槽（优先能成 3 消的）。
 * 返回 { temp: true, tile } 表示应调用 tapTempTile，否则返回牌对象。
 */
function pickTile(game) {
  const slotCount = {};
  for (const t of game.slot.tiles) slotCount[t.type] = (slotCount[t.type] || 0) + 1;
  const clickable = game.clickableTiles();
  if (clickable.length === 0) {
    if (game.temp.length > 0) {
      const t = game.temp.find((x) => (slotCount[x.type] || 0) >= 2) || game.temp[0];
      return { temp: true, tile: t };
    }
    assert.fail('应有可点牌（或临时区可移回的牌）');
  }
  const clickCount = {};
  for (const t of clickable) clickCount[t.type] = (clickCount[t.type] || 0) + 1;
  let best = null;
  let bestScore = -1;
  for (const t of clickable) {
    const sc = slotCount[t.type] || 0;
    let score = clickCount[t.type] || 0;
    if (sc >= 2) score += 1000;
    else if (sc === 1) score += 100;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

/** 按 pickTile 策略走一步 */
function playStep(game) {
  const p = pickTile(game);
  if (p.temp) return game.tapTempTile(p.tile.id);
  return game.tapPileTile(p.id);
}

__file('engine/关卡启动');
__register('startLevel：状态/牌数/道具次数按配置发放', () => {
  const { game } = makeEngine(L4);
  const n = game.startLevel(L4);
  assert.strictEqual(game.status, 'playing');
  assert.strictEqual(n, 72);
  assert.strictEqual(game.tiles.length, 72);
  assert.deepStrictEqual(game.items, { undo: 1, shuffle: 1, hint: 2, out: 1 });
  assert.strictEqual(game.itemsUsed, 0);
  assert.ok(game.clickableTiles().length > 0);
});

__file('engine/点击与消除');
__register('点击可点牌 → 入槽；牌堆数减少；遮挡判定生效', () => {
  const { game } = makeEngine(L4, { seed: 11 });
  game.startLevel(L4);
  const before = game.pileCount;
  const clickable = game.clickableTiles();
  const r = game.tapPileTile(clickable[0].id);
  assert.ok(r.ok);
  assert.strictEqual(game.pileCount, before - 1);
  assert.strictEqual(game.slot.tiles.length, 1);
  assert.strictEqual(clickable[0].state, 'slot');
  // 被压住的牌点击 → 拒绝且无状态变化
  const coveredTile = game.pileTiles().find((t) => game.covered.has(t.id));
  if (coveredTile) {
    const pileBefore = game.pileCount;
    const r2 = game.tapPileTile(coveredTile.id);
    assert.strictEqual(r2.ok, false);
    assert.strictEqual(r2.reason, 'covered');
    assert.strictEqual(game.pileCount, pileBefore);
    assert.strictEqual(coveredTile.state, 'pile');
  }
});

__register('3 消触发：连续点 3 张同类型 → 消除、槽空、音效 match', () => {
  const { game, sounds } = makeEngine(L1, { seed: 3 });
  game.startLevel(L1);
  // 第 1 关全部明牌且每种 3 张：找同类型的 3 张可点牌
  const byType = {};
  for (const t of game.clickableTiles()) (byType[t.type] = byType[t.type] || []).push(t);
  const group = Object.values(byType).find((g) => g.length >= 3);
  assert.ok(group, '应有同类型 3 张');
  sounds.length = 0;
  game.tapPileTile(group[0].id);
  game.tapPileTile(group[1].id);
  const r = game.tapPileTile(group[2].id);
  assert.strictEqual(r.eliminated.length, 3);
  assert.strictEqual(game.slot.tiles.length, 0);
  assert.ok(sounds.includes('match'));
  assert.strictEqual(group[2].state, 'gone');
});

__file('engine/胜负结算（GDD 3.3）');
__register('胜利：清空牌堆 → won、3 星、存档解锁下一关', () => {
  const { game, storage, impl } = makeEngine(L1, { seed: 21 });
  game.startLevel(L1);
  let guard = 0;
  while (game.status === 'playing' && guard++ < 500) {
    playStep(game);
  }
  assert.strictEqual(game.status, 'won', '应通关（guard=' + guard + '）');
  assert.strictEqual(game.pileCount, 0);
  assert.strictEqual(game.slot.tiles.length, 0);
  assert.strictEqual(game.temp.length, 0);
  assert.strictEqual(game.starsEarned, 3, '未用道具 → 3 星');
  const save = storage.load();
  assert.strictEqual(save.unlocked, 2, '应解锁第 2 关');
  assert.strictEqual(save.best['1'], 3);
});

__register('失败：槽满 7 且无 3 可消 → lost；存档不变', () => {
  const { game, storage } = makeEngine(L1, { seed: 22 });
  game.startLevel(L1);
  // 第 1 关 8 种各 3 张全明牌：点 7 种不同类型各 1 张 → 满槽无消
  const seen = new Set();
  let picked = 0;
  for (const t of game.clickableTiles()) {
    if (seen.has(t.type)) continue;
    seen.add(t.type);
    game.tapPileTile(t.id);
    picked++;
    if (picked === 7) break;
  }
  assert.strictEqual(game.status, 'lost');
  assert.strictEqual(game.slot.tiles.length, 7);
  const save = storage.load();
  assert.strictEqual(save.unlocked, 1, '失败不解锁');
  assert.deepStrictEqual(save.best, {});
});

__register('失败后输入锁定：lost 状态下点击牌不再响应', () => {
  const { game } = makeEngine(L1, { seed: 22 });
  game.startLevel(L1);
  const seen = new Set();
  let picked = 0;
  for (const t of game.clickableTiles()) {
    if (seen.has(t.type)) continue;
    seen.add(t.type);
    game.tapPileTile(t.id);
    if (++picked === 7) break;
  }
  assert.strictEqual(game.status, 'lost');
  const anyTile = game.clickableTiles()[0];
  if (anyTile) {
    const r = game.tapPileTile(anyTile.id);
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.reason, 'notPlaying');
  }
});

__file('engine/撤销（GDD 3.4 撤销）');
__register('撤销：最近一步未消除 → 牌回牌堆原位，次数扣减', () => {
  const { game } = makeEngine(L1, { seed: 31 });
  game.startLevel(L1);
  const tile = game.clickableTiles()[0];
  const posBefore = { x: tile.x, y: tile.y, layer: tile.layer };
  game.tapPileTile(tile.id);
  assert.strictEqual(game.slot.tiles.length, 1);
  const r = game.useItem('undo');
  assert.ok(r.ok);
  assert.strictEqual(tile.state, 'pile');
  assert.strictEqual(tile.x, posBefore.x);
  assert.strictEqual(tile.y, posBefore.y);
  assert.strictEqual(game.pileCount, 24);
  assert.strictEqual(game.slot.tiles.length, 0);
  assert.strictEqual(game.items.undo, 0);
  assert.strictEqual(game.itemsUsed, 1);
  // 历史已空 → 再次撤销不可用且不扣次数
  const r2 = game.useItem('undo');
  assert.strictEqual(r2.ok, false);
  assert.strictEqual(r2.reason, 'notUndoable');
  assert.strictEqual(game.itemsUsed, 1);
});

__register('撤销：若最近一步触发了消除 → 不可撤销（按钮置灰依据）', () => {
  const { game } = makeEngine(L1, { seed: 32 });
  game.startLevel(L1);
  const byType = {};
  for (const t of game.clickableTiles()) (byType[t.type] = byType[t.type] || []).push(t);
  const group = Object.values(byType).find((g) => g.length >= 3);
  game.tapPileTile(group[0].id);
  game.tapPileTile(group[1].id);
  game.tapPileTile(group[2].id); // 触发消除
  const avail = game.itemAvailability('undo');
  assert.strictEqual(avail.usable, false);
  assert.strictEqual(avail.reason, 'notUndoable');
  const r = game.useItem('undo');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(game.items.undo, 1, '不可用时不扣次数');
});

__file('engine/洗牌（GDD 3.4 洗牌）');
__register('洗牌：牌堆剩余牌类型重排、各类型总数不变、位置不变', () => {
  const { game } = makeEngine(L4, { seed: 41 });
  game.startLevel(L4);
  // 先移走几张，模拟「剩余牌」
  const c = game.clickableTiles();
  game.tapPileTile(c[0].id);
  const pile = game.pileTiles();
  const posBefore = pile.map((t) => t.id + ':' + t.x + ',' + t.y).sort();
  const typesBefore = {};
  pile.forEach((t) => (typesBefore[t.type] = (typesBefore[t.type] || 0) + 1));
  const r = game.useItem('shuffle');
  assert.ok(r.ok);
  const typesAfter = {};
  game.pileTiles().forEach((t) => (typesAfter[t.type] = (typesAfter[t.type] || 0) + 1));
  assert.deepStrictEqual(typesAfter, typesBefore, '各类型总数不变');
  const posAfter = game.pileTiles().map((t) => t.id + ':' + t.x + ',' + t.y).sort();
  assert.deepStrictEqual(posAfter, posBefore, '位置不变');
  assert.strictEqual(game.items.shuffle, 0);
  assert.strictEqual(game.itemsUsed, 1);
});

__file('engine/提示（GDD 3.4 提示）');
__register('提示：高亮可点牌、扣次数；点击后高亮清除', () => {
  const { game } = makeEngine(L4, { seed: 51 });
  game.startLevel(L4);
  const r = game.useItem('hint');
  assert.ok(r.ok);
  assert.ok(game.clickableTiles().some((t) => t.id === r.tileId), '提示目标必须可点');
  assert.strictEqual(game.hint.tileId, r.tileId);
  assert.strictEqual(game.items.hint, 1);
  // 点击任意可点牌后提示清除
  game.tapPileTile(game.clickableTiles()[0].id);
  assert.strictEqual(game.hint, null);
  // 次数用尽 → noCharge
  game.useItem('hint');
  const r3 = game.useItem('hint');
  assert.strictEqual(r3.ok, false);
  assert.strictEqual(r3.reason, 'noCharge');
});

__register('提示目标选择：槽内已有 2 张同类型时优先提示该类型', () => {
  const { game } = makeEngine(L1, { seed: 52 });
  game.startLevel(L1);
  // 构造：先把某类型的 2 张移入槽（不消除），再找第 3 张可点牌
  const byType = {};
  for (const t of game.clickableTiles()) (byType[t.type] = byType[t.type] || []).push(t);
  const type = Object.keys(byType).find((k) => byType[k].length >= 3);
  game.tapPileTile(byType[type][0].id);
  game.tapPileTile(byType[type][1].id);
  const r = game.useItem('hint');
  assert.ok(r.ok);
  const hinted = game.tileById(r.tileId);
  assert.strictEqual(hinted.type, +type, '应提示槽内对子的第 3 张');
});

__file('engine/移出（GDD 3.4 P1）');
__register('移出：槽前 3 张 → 临时区；临时区牌可点回卡槽', () => {
  const { game } = makeEngine(L4, { seed: 61 });
  game.startLevel(L4);
  // 移入 4 张（确保槽前 3 张确定）
  for (let i = 0; i < 4; i++) {
    const t = game.clickableTiles()[0];
    game.tapPileTile(t.id);
  }
  const front3 = game.slot.tiles.slice(0, 3).map((t) => t.id);
  const r = game.useItem('out');
  assert.ok(r.ok);
  assert.deepStrictEqual(game.temp.map((t) => t.id), front3);
  assert.strictEqual(game.slot.tiles.length, 1);
  assert.ok(game.temp.every((t) => t.state === 'temp'));
  assert.strictEqual(game.items.out, 0);
  // 点回一张 → 回到卡槽
  const tempTile = game.temp[0];
  const back = game.tapTempTile(tempTile.id);
  assert.ok(back.ok);
  assert.strictEqual(game.temp.length, 2);
  assert.strictEqual(game.slot.tiles.length, 2);
  assert.strictEqual(tempTile.state, 'slot');
  // 次数用尽 → 移出不可用
  const avail = game.itemAvailability('out');
  assert.strictEqual(avail.usable, false, '次数用尽后移出不可用');
});

__register('移出：临时区容量 3（临时区满时即使有次数也不可用）', () => {
  // v1 正式关卡 out 次数均为 0/1；用配置驱动能力构造 out=2 验证容量规则本身
  const L8 = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/config/levels/level-08.json'), 'utf8'));
  const cfg = JSON.parse(JSON.stringify(L8));
  cfg.items.out = 2;
  const { game } = makeEngine(cfg, { seed: 62 });
  game.startLevel(cfg);
  for (let i = 0; i < 3; i++) game.tapPileTile(game.clickableTiles()[0].id);
  const r = game.useItem('out');
  assert.ok(r.ok);
  assert.strictEqual(game.temp.length, 3);
  // 再凑 3 张入槽，第二次移出：临时区已满 → 不可用（且不应扣次数）
  for (let i = 0; i < 3; i++) {
    const t = game.clickableTiles()[0];
    if (t) game.tapPileTile(t.id);
  }
  const r2 = game.useItem('out');
  assert.strictEqual(r2.ok, false);
  assert.strictEqual(r2.reason, 'outUnavailable');
  assert.strictEqual(game.items.out, 1, '不可用时不扣次数');
});

__file('engine/星级与道具次数（GDD 3.3/3.4）');
__register('用 1 次道具通关 → 2 星；存档取历史最佳', () => {
  const { game, storage } = makeEngine(L1, { seed: 71 });
  game.startLevel(L1);
  game.useItem('hint'); // 用 1 次道具
  let guard = 0;
  while (game.status === 'playing' && guard++ < 500) playStep(game);
  assert.strictEqual(game.status, 'won');
  assert.strictEqual(game.itemsUsed, 1);
  assert.strictEqual(game.starsEarned, 2);
  assert.strictEqual(storage.load().best['1'], 2);
  // 同一关再打一次不用道具 → 3 星覆盖
  const { game: g2, storage: s2 } = makeEngine(L1, { seed: 72 });
  // 模拟已有 2 星记录
  let save = s2.load();
  s2.recordWin(save, 1, 2);
  g2.startLevel(L1);
  guard = 0;
  while (g2.status === 'playing' && guard++ < 500) playStep(g2);
  assert.strictEqual(g2.starsEarned, 3);
  assert.strictEqual(s2.load().best['1'], 3, '最佳星级取最大');
});

__register('用 ≥2 次道具通关 → 1 星', () => {
  const { game } = makeEngine(L4, { seed: 73 });
  game.startLevel(L4);
  game.useItem('hint');
  game.useItem('hint');
  // L4 牌多，直接验证星级函数映射（完整通关交给 L1 用例）
  assert.strictEqual(Stars.fromItemUses(game.itemsUsed), 1);
});

__file('engine/连续快速点击');
__register('快速连续点击不丢输入、状态守恒（牌堆+槽+临时+已消=总数）', () => {
  const { game } = makeEngine(L4, { seed: 81 });
  game.startLevel(L4);
  const total = game.tiles.length;
  // 模拟一帧内连点多张可点牌（不等待动画）
  for (let i = 0; i < 12; i++) {
    const c = game.clickableTiles();
    if (!c.length) break;
    game.tapPileTile(c[i % c.length].id);
  }
  const goneCount = game.tiles.filter((t) => t.state === 'gone').length;
  assert.strictEqual(
    game.pileCount + game.slot.tiles.length + game.temp.length + goneCount,
    total,
    '状态守恒'
  );
  // 重复点击同一张已入槽的牌 → 拒绝，不重复入槽
  const inSlot = game.slot.tiles[0];
  if (inSlot) {
    const lenBefore = game.slot.tiles.length;
    const r = game.tapPileTile(inSlot.id);
    assert.strictEqual(r.ok, false);
    assert.strictEqual(game.slot.tiles.length, lenBefore);
  }
  // 点击不存在的 id → 拒绝
  assert.strictEqual(game.tapPileTile(999999).ok, false);
});

__register('退出本局：quitToMenu 后状态复位', () => {
  const { game } = makeEngine(L1, { seed: 91 });
  game.startLevel(L1);
  game.tapPileTile(game.clickableTiles()[0].id);
  game.quitToMenu();
  assert.strictEqual(game.status, 'idle');
  assert.strictEqual(game.pileCount, 0);
  assert.strictEqual(game.slot.tiles.length, 0);
});