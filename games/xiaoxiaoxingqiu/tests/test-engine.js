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

__file('engine/计时与暂停（ued-spec §3.3/§3.4）');
function busyWait(ms) {
  const t = Date.now();
  while (Date.now() - t < ms);
}

__register('计时：对局中增长，暂停停止，恢复继续，结算冻结', () => {
  const { game } = makeEngine(L1, { seed: 101 });
  game.startLevel(L1);
  busyWait(40);
  const e1 = game.getElapsedMs();
  assert.ok(e1 >= 30, '用时应在增长: ' + e1);
  assert.ok(game.pause());
  const e2 = game.getElapsedMs();
  busyWait(40);
  assert.ok(Math.abs(game.getElapsedMs() - e2) < 5, '暂停期间计时应停止');
  assert.ok(game.resume());
  busyWait(40);
  assert.ok(game.getElapsedMs() > e2 + 20, '恢复后计时继续');
  // 结算后冻结
  let guard = 0;
  while (game.status === 'playing' && guard++ < 500) playStep(game);
  assert.strictEqual(game.status, 'won');
  const eWin = game.getElapsedMs();
  busyWait(40);
  assert.strictEqual(game.getElapsedMs(), eWin, '结算后用时冻结');
});

// item 23：结算面板「用时」恒 0s——finalizeTime 在 status 置 won/lost 之后才被调用，
// 守卫（status==='playing'）拒绝累加。以下用例钉住「结算保留真实累计用时」。
__register('item23·胜利结算：getElapsedMs 保留真实累计用时且冻结', () => {
  const { game } = makeEngine(L1, { seed: 201 });
  const t0 = Date.now();
  game.startLevel(L1);
  busyWait(80);
  let guard = 0;
  while (game.status === 'playing' && guard++ < 500) playStep(game);
  assert.strictEqual(game.status, 'won');
  const eWin = game.getElapsedMs();
  const wall = Date.now() - t0;
  assert.ok(eWin >= 60, '胜利结算应保留真实累计用时（≈试玩时长），实际 ' + eWin);
  assert.ok(eWin <= wall + 5, '结算用时不应超过墙钟时长: ' + eWin + ' > ' + wall);
  busyWait(40);
  assert.strictEqual(game.getElapsedMs(), eWin, '胜利结算后用时保持冻结');
});

__register('item23·失败结算：getElapsedMs 保留真实累计用时且冻结', () => {
  const { game } = makeEngine(L1, { seed: 202 });
  game.startLevel(L1);
  busyWait(80);
  forceLose(game);
  assert.strictEqual(game.status, 'lost');
  const eLost = game.getElapsedMs();
  assert.ok(eLost >= 60, '失败结算应保留真实累计用时，实际 ' + eLost);
  busyWait(40);
  assert.strictEqual(game.getElapsedMs(), eLost, '失败结算后用时保持冻结');
});

__register('item23·挽救后计时连续：失败段不重复累计', () => {
  const { game } = makeEngine(L1, { seed: 203 });
  game.startLevel(L1);
  busyWait(150);
  forceLose(game);
  const eLost = game.getElapsedMs();
  assert.ok(eLost >= 100, '失败结算已冻结真实用时: ' + eLost);
  assert.ok(game.rescue().ok);
  assert.strictEqual(game.status, 'playing');
  const eRescue = game.getElapsedMs();
  assert.ok(Math.abs(eRescue - eLost) < 20, '挽救瞬间用时不应跳变: ' + eLost + ' → ' + eRescue);
  busyWait(60);
  const eAfter = game.getElapsedMs();
  assert.ok(eAfter >= eLost + 30, '挽救后计时应继续增长: ' + eLost + ' → ' + eAfter);
  // 若 live 段从失败前 _tStart 起算会把失败段重复计入（≈2×eLost），此处上界拦截
  assert.ok(eAfter < eLost + 150, '挽救后不应重复累计失败段: ' + eLost + ' → ' + eAfter);
});

__register('item23·边界：暂停中触发结算（白盒）→ 用时冻结在暂停时刻', () => {
  const { game } = makeEngine(L1, { seed: 204 });
  game.startLevel(L1);
  busyWait(60);
  assert.ok(game.pause());
  const ePaused = game.getElapsedMs();
  // 引擎层 tap 不受 paused 限制（UI 层输入已锁）：满槽触发失败
  forceLose(game);
  assert.strictEqual(game.status, 'lost');
  const eLost = game.getElapsedMs();
  assert.ok(Math.abs(eLost - ePaused) < 5, '暂停中结算应冻结在暂停时刻: ' + ePaused + ' → ' + eLost);
  busyWait(40);
  assert.strictEqual(game.getElapsedMs(), eLost, '冻结后不再增长');
});

__register('暂停只在 playing 状态有效', () => {
  const { game } = makeEngine(L1, { seed: 102 });
  assert.strictEqual(game.pause(), false); // idle
  game.startLevel(L1);
  assert.strictEqual(game.pause(), true);
  assert.strictEqual(game.pause(), false); // 已暂停
});

__file('engine/挽救（ued-spec §3.3 失败态）');
const L_CUSTOM_OUT = {
  level: 97, layers: 1, tileTypes: 8, tilesPerType: 3, occlusion: 'none',
  items: { undo: 0, shuffle: 0, hint: 0, out: 1 },
};

function forceLose(game) {
  // 第 1 关结构（全明牌、8 种各 3 张）：点 7 种不同类型各 1 张 → 满槽无消
  const seen = new Set();
  let picked = 0;
  for (const t of game.clickableTiles()) {
    if (seen.has(t.type)) continue;
    seen.add(t.type);
    game.tapPileTile(t.id);
    if (++picked === 7) break;
  }
  assert.strictEqual(game.status, 'lost');
}

__register('挽救·移出：失败后执行移出回到对局，次数扣减，槽位腾出', () => {
  const { game } = makeEngine(L_CUSTOM_OUT, { seed: 111 });
  game.startLevel(L_CUSTOM_OUT);
  forceLose(game);
  const r = game.rescueItem();
  assert.ok(r && r.item === 'out', '应可选移出挽救');
  const res = game.rescue();
  assert.ok(res.ok);
  assert.strictEqual(game.status, 'playing');
  assert.strictEqual(game.items.out, 0);
  assert.strictEqual(game.temp.length, 3);
  assert.strictEqual(game.slot.tiles.length, 4);
  assert.strictEqual(game.itemsUsed, 1, '挽救道具照常扣减（影响星级）');
  // 挽救后可继续游玩：取回临时区的牌
  const back = game.tapTempTile(game.temp[0].id);
  assert.ok(back.ok);
});

__register('挽救·撤回：移出无次数时可用撤回挽救', () => {
  const { game } = makeEngine(L1, { seed: 112 }); // L1: undo=1, out=0
  game.startLevel(L1);
  forceLose(game);
  const r = game.rescueItem();
  assert.ok(r && r.item === 'undo', '应可选撤回挽救');
  const res = game.rescue();
  assert.ok(res.ok);
  assert.strictEqual(game.status, 'playing');
  assert.strictEqual(game.slot.tiles.length, 6);
  assert.strictEqual(game.items.undo, 0);
});

__register('挽救：无可用道具时拒绝；非失败状态拒绝', () => {
  const cfgNoItem = {
    level: 96, layers: 1, tileTypes: 8, tilesPerType: 3, occlusion: 'none',
    items: { undo: 0, shuffle: 0, hint: 0, out: 0 },
  };
  const { game } = makeEngine(cfgNoItem, { seed: 113 });
  game.startLevel(cfgNoItem);
  forceLose(game);
  assert.strictEqual(game.rescueItem(), null);
  const res = game.rescue();
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.reason, 'noRescueItem');
  assert.strictEqual(game.status, 'lost', '挽救失败仍保持失败状态');
  // 非失败状态
  const { game: g2 } = makeEngine(L1, { seed: 114 });
  g2.startLevel(L1);
  assert.strictEqual(g2.rescue().ok, false);
});

__file('engine/连消（ued-spec §5.4）');
__register('连消：2 秒内连续两次消除 → combo 累加', () => {
  const { game, events } = makeEngine(L1, { seed: 121 });
  game.startLevel(L1);
  const byType = {};
  for (const t of game.clickableTiles()) (byType[t.type] = byType[t.type] || []).push(t);
  const groups = Object.values(byType).filter((g) => g.length >= 3);
  // 连续消除两组（同步执行，间隔 <2s）
  for (const g of [groups[0], groups[1]]) {
    for (const t of g.slice(0, 3)) game.tapPileTile(t.id);
  }
  const elimEvents = events.filter((e) => e.type === 'eliminated');
  assert.strictEqual(elimEvents.length, 2);
  assert.strictEqual(elimEvents[1].combo, 2, '第二次消除应为连消 ×2');
  assert.strictEqual(game.combo, 2);
});

__file('engine/临时区取回边界');
__register('槽位满时临时区牌不可取回（防御性 guard）', () => {
  const { game } = makeEngine(L4, { seed: 131 });
  game.startLevel(L4);
  // 白盒构造：槽位 7 张 + 临时区 1 张（正常流程下满槽即败，此处验证 guard 本身）
  const fake = (id, type) => ({ id, type, state: 'slot', x: 0, y: 0, layer: 0, w: 72, h: 96 });
  game.slot.tiles = [fake(9001, 'a'), fake(9002, 'a'), fake(9003, 'b'), fake(9004, 'b'), fake(9005, 'c'), fake(9006, 'c'), fake(9007, 'd')];
  game.temp = [fake(9008, 'd')];
  const r = game.tapTempTile(9008);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'slotFull');
  assert.strictEqual(game.temp.length, 1);
});
// ============================================================ R-101 每日挑战（引擎层，v1.1）
const DAILY_CFG = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../src/config/levels/daily.json'), 'utf8')
);

__file('engine/每日挑战（R-101）');

function tileSig(game) {
  return game.tiles.map((t) => [t.id, t.type, t.x, t.y, t.layer].join(':')).join('|');
}

__register('D-04 每日开局：mode=daily、96 张、道具按 daily.json 发放、levelId 不占编号', () => {
  const { game } = makeEngine(DAILY_CFG, { seed: 1 });
  const dk = '2026-12-20';
  const n = game.startLevel(DAILY_CFG, { seed: 'daily-' + dk, dateKey: dk });
  assert.strictEqual(n, 96);
  assert.strictEqual(game.mode, 'daily');
  assert.strictEqual(game.dateKey, dk);
  assert.strictEqual(game.levelId, 0, '每日挑战不占 1–10 关编号');
  assert.deepStrictEqual(game.items, { undo: 1, shuffle: 1, hint: 2, out: 1 });
  assert.strictEqual(game.state.mode, 'daily');
  assert.strictEqual(game.state.dateKey, dk);
});

__register('D-02 引擎级确定性：同 seed 两个独立引擎实例牌面逐一相同', () => {
  const dk = '2026-12-21';
  const a = makeEngine(DAILY_CFG, { seed: 1 });
  const b = makeEngine(DAILY_CFG, { seed: 999 }); // 构造 seed 不同，开局 seed 相同 → 结果应相同
  a.game.startLevel(DAILY_CFG, { seed: 'daily-' + dk, dateKey: dk });
  b.game.startLevel(DAILY_CFG, { seed: 'daily-' + dk, dateKey: dk });
  assert.strictEqual(tileSig(a.game), tileSig(b.game), '同一 dateKey 牌面逐一相同');
  // 不同日期不同
  const c = makeEngine(DAILY_CFG, { seed: 1 });
  c.game.startLevel(DAILY_CFG, { seed: 'daily-2026-12-22', dateKey: '2026-12-22' });
  assert.notStrictEqual(tileSig(a.game), tileSig(c.game), '不同日期牌面不同');
});

__register('D-13 每日通关不写普通关存档（ddx_progress/ddx_stars），won 事件带 dateKey', () => {
  const { game, storage, impl, events } = makeEngine(DAILY_CFG, { seed: 5 });
  const dk = '2026-12-20';
  game.startLevel(DAILY_CFG, { seed: 'daily-' + dk, dateKey: dk });
  // 会玩策略走完整局（生成器保证贪心可通关）
  let guard = 0;
  while (game.status === 'playing' && guard++ < 400) playStep(game);
  assert.strictEqual(game.status, 'won', '每日牌局应可通关');
  const won = events.filter((e) => e.type === 'won');
  assert.strictEqual(won.length, 1);
  assert.strictEqual(won[0].mode, 'daily');
  assert.strictEqual(won[0].dateKey, dk, '结算回调带开局 dateKey');
  assert.ok(won[0].stars >= 1 && won[0].stars <= 3);
  // 普通关存档键完全未写入
  assert.strictEqual(impl.getItem('ddx_progress'), null, '每日挑战不写 ddx_progress');
  assert.strictEqual(impl.getItem('ddx_stars'), null, '每日挑战不写 ddx_stars');
  // storage 层存档对象保持默认
  const save = storage.load();
  assert.deepStrictEqual(save, { v: 1, unlocked: 1, best: {}, muted: false });
});

__register('每日道具每局独立重置：重开一局次数回到 daily.json 配给', () => {
  const { game } = makeEngine(DAILY_CFG, { seed: 6 });
  const dk = '2026-12-20';
  game.startLevel(DAILY_CFG, { seed: 'daily-' + dk, dateKey: dk });
  game.useItem('hint');
  assert.strictEqual(game.items.hint, 1);
  game.startLevel(DAILY_CFG, { seed: 'daily-' + dk, dateKey: dk }); // 同日重开
  assert.deepStrictEqual(game.items, { undo: 1, shuffle: 1, hint: 2, out: 1 }, '每局按配置重置');
});

__register('回归：普通关行为不变（无 opts 开局、胜利仍写存档、mode=level）', () => {
  const { game, impl, events } = makeEngine(L1, { seed: 7 });
  game.startLevel(L1);
  assert.strictEqual(game.mode, 'level');
  assert.strictEqual(game.dateKey, null);
  let guard = 0;
  while (game.status === 'playing' && guard++ < 100) playStep(game);
  assert.strictEqual(game.status, 'won');
  const won = events.filter((e) => e.type === 'won');
  assert.strictEqual(won[0].dateKey, null);
  assert.strictEqual(impl.getItem('ddx_progress'), '2', '普通关胜利仍写解锁');
  assert.deepStrictEqual(JSON.parse(impl.getItem('ddx_stars')), { 1: won[0].stars });
});

__file('engine/R-103 失败页进度口径与极速重开复位');

__register('getProgress：X/Y/Z 口径（已消除/总/剩余），消除与撤销下守恒', () => {
  const { game } = makeEngine(L1, { seed: 7 });
  game.startLevel(L1);
  let p = game.getProgress();
  assert.deepStrictEqual(p, { total: 24, eliminated: 0, remaining: 24 }, '开局 X=0/Y=24/Z=24');
  // 会玩策略：边打边校验守恒（X + Z ≡ Y；Z = 牌堆 + 槽 + 临时区）
  let guard = 0;
  let sawEliminated = false;
  while (game.status === 'playing' && guard++ < 100) {
    playStep(game);
    p = game.getProgress();
    assert.strictEqual(p.eliminated + p.remaining, p.total, '守恒 X+Z=Y');
    const liveCount = game.pileCount + game.slot.tiles.length + game.temp.length;
    assert.strictEqual(p.remaining, liveCount, 'Z = 牌堆+槽位+临时区');
    if (p.eliminated > 0) sawEliminated = true;
  }
  assert.ok(sawEliminated, '对局中应发生过消除');
  p = game.getProgress();
  assert.strictEqual(p.eliminated, 24, '通关后 X=Y');
  assert.strictEqual(p.remaining, 0, '通关后 Z=0');
});

__register('getProgress：撤销回退的牌不计入已消除（X 随撤销减少）', () => {
  const { game } = makeEngine(L4, { seed: 11 });
  game.startLevel(L4);
  // 先打出一张未消除的牌并入槽，再撤销 → 牌回牌堆
  const before = game.getProgress();
  const c = game.clickableTiles()[0];
  game.tapPileTile(c.id);
  assert.strictEqual(game.getProgress().eliminated, before.eliminated, '入槽未消除 X 不变');
  const r = game.useItem('undo');
  assert.ok(r.ok, '撤销应成功');
  const after = game.getProgress();
  assert.strictEqual(after.eliminated, before.eliminated, '撤销不影响 X');
  assert.strictEqual(after.remaining, before.remaining, '撤销后 Z 不变（牌回牌堆）');
  assert.strictEqual(after.total, before.total);
});

__register('R-103 重开复位：脏状态（道具/入槽/连消/计时）后 startLevel 完整清空', () => {
  const { game } = makeEngine(L4, { seed: 11 });
  game.startLevel(L4);
  // 脏状态：用提示、点几张牌、移动几秒
  game.useItem('hint');
  for (let i = 0; i < 3; i++) {
    const c = game.clickableTiles();
    if (c.length) game.tapPileTile(c[0].id);
  }
  game.useItem('shuffle');
  assert.ok(game.itemsUsed > 0 && game.items.hint === 1, '前置：道具已用');
  assert.ok(game.slot.tiles.length + game.pileCount !== 72 || game.history.length > 0, '前置：状态已脏');
  // 重开（restartLevel 路径 = startLevel 同配置重新生成）
  game.startLevel(L4);
  assert.strictEqual(game.status, 'playing');
  assert.strictEqual(game.pileCount, 72, '牌堆重置');
  assert.strictEqual(game.tiles.length, 72);
  assert.strictEqual(game.slot.tiles.length, 0, '槽位清空');
  assert.strictEqual(game.temp.length, 0, '临时区清空');
  assert.deepStrictEqual(game.history, [], '撤销历史清空');
  assert.deepStrictEqual(game.items, { undo: 1, shuffle: 1, hint: 2, out: 1 }, '道具次数重置为本关配置');
  assert.strictEqual(game.itemsUsed, 0, '道具使用计数清零');
  assert.strictEqual(game.combo, 0, '连消计数清零');
  assert.strictEqual(game.lastElimAt, 0, '连消窗口清零');
  assert.strictEqual(game.hint, null, '提示高亮清空');
  assert.strictEqual(game.starsEarned, 0, '星级结算状态清零');
  assert.ok(game.getElapsedMs() < 50, '计时自复位起算');
  assert.strictEqual(game.paused, false);
  const p = game.getProgress();
  assert.deepStrictEqual(p, { total: 72, eliminated: 0, remaining: 72 }, '进度口径复位');
});

__register('R-103 每日重开：同种子重开牌面逐一相同（重开仍用当日/开局日期种子）', () => {
  const { game } = makeEngine(DAILY_CFG, { seed: 3 });
  const dk = '2026-12-21';
  game.startLevel(DAILY_CFG, { seed: 'daily-' + dk, dateKey: dk });
  const sig1 = tileSig(game);
  // 打几张弄脏
  for (let i = 0; i < 5; i++) {
    const c = game.clickableTiles();
    if (c.length) game.tapPileTile(c[0].id);
  }
  // 重开（同日期种子）
  game.startLevel(DAILY_CFG, { seed: 'daily-' + dk, dateKey: dk });
  assert.strictEqual(tileSig(game), sig1, '重开牌面与开局逐一相同');
  assert.strictEqual(game.dateKey, dk);
  assert.strictEqual(game.pileCount, 96);
  assert.deepStrictEqual(game.items, { undo: 1, shuffle: 1, hint: 2, out: 1 }, '每日道具重开重置');
});

__file('engine/R-105 快速连点保护与命中容差（ued-spec §11.8）');

// render.js 为浏览器脚本（无 DOM 依赖的纯命中函数），受控加载进 Node 做命中单测
function loadRender() {
  const g = { DDX: {} };
  const code = fs.readFileSync(path.join(__dirname, '../src/js/render.js'), 'utf8');
  // eslint-disable-next-line no-new-func
  const fn = new Function('self', 'window', 'module', 'exports', '__filename', '__dirname', code);
  fn(g, g, undefined, undefined, '', '');
  return g.DDX.Render;
}
const RenderMod = loadRender();

/** 合成牌堆引擎替身：hitTestPile 只依赖 pileTiles()/covered/牌矩形 */
function fakePile(tiles, coveredIds) {
  return {
    pileTiles: () => tiles.filter((t) => t.state === 'pile'),
    covered: new Set(coveredIds || []),
  };
}
function mkTile(id, x, y, layer, extra) {
  return Object.assign({ id, x, y, w: 72, h: 96, layer, jx: 0, jy: 0, state: 'pile', type: 0 }, extra || {});
}
const TF_ID = { s: 1, ox: 0, oy: 0 }; // 1:1 无偏移，牌矩形 = (x, y, 72, 96)

__register('R-105 明牌命中外扩 6px（取代旧 8px）：6px 内可命中、>6px 不命中', () => {
  const t = mkTile(1, 0, 0, 0);
  const g = fakePile([t]);
  // 右缘 x=72：内缩 5px 命中；外扩 5px（≤78=72+6）命中；外扩 7px（>78）不命中（旧 8px 会命中）
  assert.strictEqual(RenderMod.hitTestPile(g, TF_ID, 67, 48), t, '牌内可命中');
  assert.strictEqual(RenderMod.hitTestPile(g, TF_ID, 77, 48), t, '外扩 5px 命中（6px 容差内）');
  assert.strictEqual(RenderMod.hitTestPile(g, TF_ID, 78, 48), t, '外扩 6px 边界命中');
  assert.strictEqual(RenderMod.hitTestPile(g, TF_ID, 79, 48), null, '外扩 7px 不命中（旧 8px 容差已作废）');
  assert.strictEqual(RenderMod.hitTestPile(g, TF_ID, 36, -5), t, '上缘外扩 5px 命中');
  assert.strictEqual(RenderMod.hitTestPile(g, TF_ID, 36, -7), null, '上缘外扩 7px 不命中');
  assert.strictEqual(RenderMod.HIT_TOL_LIGHT, 6, '容差常量为 6px');
});

__register('R-105 暗牌扩展区不生效：外扩区不命中暗牌、牌本体仍可命中（无效反馈）', () => {
  const t = mkTile(1, 0, 0, 0);
  const g = fakePile([t], [1]); // covered → 暗牌
  assert.strictEqual(RenderMod.hitTestPile(g, TF_ID, 36, 48), t, '暗牌本体可命中（引擎给无效反馈）');
  assert.strictEqual(RenderMod.hitTestPile(g, TF_ID, 77, 48), null, '暗牌外扩区不生效（6px 扩边只让明牌更易点中）');
  assert.strictEqual(RenderMod.hitTestPile(g, TF_ID, 36, -5), null, '暗牌上缘外扩区不生效');
});

__register('R-105 多候选优先级：层级高 → 距离牌中心近', () => {
  // 同层两牌扩展区/本体均覆盖点 (66,48)：取距中心更近者
  const a = mkTile(1, 0, 0, 0);
  const b = mkTile(2, 60, 0, 0);
  let g = fakePile([a, b]);
  assert.strictEqual(RenderMod.hitTestPile(g, TF_ID, 70, 48), b, '同层：距中心近者优先（70 距 b 中心 26 < 距 a 中心 34）');
  // 跨层：高层牌优先，即使距离更远
  const top = mkTile(3, 0, 0, 1);
  const bottom = mkTile(2, 60, 0, 0);
  g = fakePile([bottom, top]);
  assert.strictEqual(RenderMod.hitTestPile(g, TF_ID, 66, 48), top, '层级高者优先（即使距离中心更远）');
  // 相邻牌边界情形：点位于两牌交界 → 取层级高者，不误选下层
  const l0 = mkTile(4, 0, 0, 0);
  const l1 = mkTile(5, 66, 0, 1);
  g = fakePile([l0, l1]);
  assert.strictEqual(RenderMod.hitTestPile(g, TF_ID, 69, 48), l1, '边界情形取最上层');
});

__register('R-105 同一 tileId 在途去重：落位态重复点击只处理第一次', () => {
  const { game } = makeEngine(L1, { seed: 7 });
  game.startLevel(L1);
  const id = game.clickableTiles()[0].id;
  const r1 = game.tapPileTile(id);
  assert.ok(r1.ok, '第一次点击应处理');
  assert.ok(game.inFlight.has(id), '点击后进入在途去重表');
  const r2 = game.tapPileTile(id); // 在途重复点击（牌仍在槽位态）
  assert.strictEqual(r2.ok, false);
  assert.strictEqual(r2.reason, 'inFlight', '重复点击返回 inFlight');
  assert.strictEqual(game.slot.tiles.length, 1, '不重复入槽');
  // 动画窗口结束（update 清理 fx）→ 出表
  game.update(Date.now() + 10000);
  assert.strictEqual(game.inFlight.has(id), false, '动画结束后出去重表');
});

__register('R-105 状态转移后旧在途记录失效：移出入临时区可立即取回（不被去重拦截）', () => {
  const { game } = makeEngine(L4, { seed: 61 });
  game.startLevel(L4);
  for (let i = 0; i < 4; i++) {
    game.tapPileTile(game.clickableTiles()[0].id);
  }
  const r = game.useItem('out');
  assert.ok(r.ok);
  const t = game.temp[0];
  assert.ok(game.inFlight.has(t.id), '移出的牌仍在旧在途表内（状态已转移）');
  const back = game.tapTempTile(t.id); // 立即取回（同一时刻，动画窗口内）
  assert.ok(back.ok, '取回应放行（状态转移使旧在途记录失效）');
  assert.strictEqual(t.state, 'slot');
  // 取回本身成为新的在途点击（牌回槽位态）；动画窗口结束后出表
  game.update(Date.now() + 10000);
  assert.strictEqual(game.inFlight.has(t.id), false, '动画结束后出去重表');
});

__register('R-105 重开清空在途去重表（§11.5 复位清单）', () => {
  const { game } = makeEngine(L1, { seed: 7 });
  game.startLevel(L1);
  const id = game.clickableTiles()[0].id;
  game.tapPileTile(id);
  assert.ok(game.inFlight.size > 0);
  game.startLevel(L1); // 重开
  assert.strictEqual(game.inFlight.size, 0, '重开清空空在途去重表');
  // 重开后该牌可正常再点（新局）
  const again = game.tapPileTile(id);
  assert.ok(again.ok, '重开后牌可再次点击');
});

__register('R-105 消除动画期间不锁其他卡牌输入（按牌去重，非全局锁）', () => {
  const { game } = makeEngine(L1, { seed: 7 });
  game.startLevel(L1);
  const ids = game.clickableTiles().slice(0, 3).map((t) => t.id);
  const r1 = game.tapPileTile(ids[0]);
  assert.ok(r1.ok);
  // 第一张的消除/飞行动画窗口内，点其他牌不受锁（不同 tileId 正常处理）
  const r2 = game.tapPileTile(ids[1]);
  assert.ok(r2.ok, '消除动画期间其他牌可点（不锁卡牌输入）');
  const r3 = game.tapPileTile(ids[2]);
  assert.ok(r3.ok);
  assert.strictEqual(game.slot.tiles.length + game.tiles.filter((t) => t.state === 'gone').length, 3);
});
