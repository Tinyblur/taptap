'use strict';
/*
 * 《烬誓 ASHEN VOW》— 战斗 / 技能 / 弹反 / 广告复活公平性 独立验证测试
 *
 * 运行：node --test ashen-vow/tests/unit/combat.test.js
 *
 * 说明：
 *   - 只通过 require 经典脚本加载真实 src 模块（挂载 globalThis.AV），不修改任何游戏源码。
 *   - 无 Canvas / DOM：AV.Game 以 fake input + 固定步长 game.update(1/60) 驱动，
 *     AudioSys/FXSystem 在 Node 下可安全运行（audio 传 null）。
 *   - 广告时钟通过 AV.AdPolicy({ now: clock }) 注入，不等待真实 180 秒。
 *   - 暴击 15% 随机：对单次伤害断言“∈ {round(base×倍率), round(base×倍率×1.6)}”，不写死非暴击/暴击。
 *   - 本轮发现并报告 3 个实现缺陷（淬火最大生命 +8 未生效 / 闪避 0.1s 冷却未生效 / 精英被弹反削韧至 0
 *     未进入 1.15s 破绽），协作期间均由主控修复；2.4、3.7、8.3、4.10 为对应回归断言，详见本文件
 *     对应段落与 docs/bot-reports/02-combat.md。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const SRC = path.join(__dirname, '..', '..', 'src');
[
  'config.js',
  'render/pixel-font.js',
  'game/fx.js',
  'core/analytics.js',
  'core/storage.js',
  'core/progression.js',
  'core/ads.js',
  'core/revive-fsm.js',
  'game/boss-ai.js',
  'game/enemies.js',
  'game/player.js',
  'game/game.js',
  'audio/audio.js',
  'render/pixel-art.js'
].forEach((f) => require(path.join(SRC, f)));

const AV = globalThis.AV;
const CONFIG = AV.CONFIG;
const DT = 1 / 60;

// QA 无广告通关脚本（导出 run()；复用同一套真实 Player/Enemy/Game 逻辑与 BotCore）
const simPlaythrough = require(path.join(__dirname, '..', 'qa', 'sim-playthrough.js'));

/* ================================================================== *
 * 测试基础设施
 * ================================================================== */

/* 与 tests/qa/sim-playthrough.js 一致的 FakeInput：动作名与 Player._readInput 对齐 */
function FakeInput() {
  this.down = {};
  this.pressed = {};
}
FakeInput.prototype.consume = function (a) {
  if (this.pressed[a]) { this.pressed[a] = false; return true; }
  return false;
};
FakeInput.prototype.isDown = function (a) { return !!this.down[a]; };
FakeInput.prototype.axis = function () {
  return (this.down.right ? 1 : 0) - (this.down.left ? 1 : 0);
};
FakeInput.prototype.setVirtualDown = function (a, on) { this.down[a] = !!on; };
FakeInput.prototype.pressVirtual = function (a) { this.pressed[a] = true; };
FakeInput.prototype.clear = function () { this.down = {}; this.pressed = {}; };

/* 可控广告时钟（毫秒）：测试内部只推进 nowMs，不做真实等待 */
let nowMs = 1000000;
function clock() { return nowMs; }
function setNow(v) { nowMs = v; }

function newGame(options) {
  options = options || {};
  const input = options.input || new FakeInput();
  const save = options.save || AV.defaultSave(nowMs);
  save.consent = 'declined';
  const adPolicy = options.adPolicy || new AV.AdPolicy({
    cooldownMs: CONFIG.ads.cooldownMs,
    limits: CONFIG.ads.limits,
    now: clock
  });
  const game = new AV.Game({
    input: input,
    save: save,
    clock: clock,
    adPolicy: adPolicy,
    storage: options.storage || null
  });
  game.beginJourney(options.mode || 'new');
  // beginJourney 会给出 0.8s 出生保护；战斗/受击用例里手动清掉，避免干扰断言
  game.player.invuln = 0;
  return { game: game, input: input, save: save, adPolicy: adPolicy };
}

function clearInvuln(player) {
  player.invuln = 0;
  player.reviveInvuln = 0;
  player.hurtInvuln = 0;
}

/*
 * 训练木桩：真实 AV.Enemy 实例（真实 takeHit / 受击硬直 / update），
 * 仅把数值改成“打不死、不还手、不被击退”，用于稳定采样玩家输出。
 */
function addDummy(game, x, options) {
  options = options || {};
  const def = Object.assign({}, CONFIG.enemies.husk, {
    maxHp: 6000,
    poise: 100000,
    poiseRegen: 0,
    knockbackResist: 1,
    aggroRange: 0,
    speed: 0,
    patrol: 0,
    soulValue: 0
  }, options.def || {});
  const dummy = new AV.Enemy(
    game,
    def,
    { id: options.id || 'dummy', x: x, patrol: 0 },
    options.uid || ('e_dummy_' + game.enemies.list.length)
  );
  dummy.alertCooldown = 1e9;
  game.enemies.list.push(dummy);
  return dummy;
}

function step(game, frames) {
  const n = frames === undefined ? 1 : frames;
  for (let i = 0; i < n; i++) game.update(DT);
}

/* 至少推进 1 帧，直到 pred() 为真；超时直接失败并给出上下文 */
function stepUntil(game, pred, maxFrames, label) {
  const max = maxFrames || 1200;
  for (let f = 1; f <= max; f++) {
    game.update(DT);
    if (pred(f)) return f;
  }
  assert.fail('stepUntil 超时（' + max + ' 帧）' + (label ? '：' + label : ''));
}

function assertClose(actual, expected, eps, label) {
  const e = eps === undefined ? 1e-9 : eps;
  assert.ok(Math.abs(actual - expected) <= e,
    (label || '数值') + ' 期望 ≈ ' + expected + '（±' + e + '），实际 ' + actual);
}

/* 伤害 ∈ { round(base×mul)（非暴击）, round(base×mul×1.6)（暴击） } */
function assertDamage(amount, base, mul, label) {
  const m = mul === undefined ? 1 : mul;
  const nonCrit = Math.round(base * m);
  const crit = Math.round(base * m * CONFIG.player.crit.multiplier);
  assert.ok(amount === nonCrit || amount === crit,
    (label || '伤害') + ' = ' + amount + '，应为 ' + nonCrit + '（非暴击）或 ' + crit + '（暴击）');
}

/* 进入格挡并获得一次全新的弹反窗口（按住 guard + 按下瞬间） */
function guardUp(game, input, player) {
  input.setVirtualDown('guard', true);
  input.pressVirtual('guard');
  let n = 0;
  while (!(player.state === 'guard' && player.parryTimer > 0) && n++ < 1200) game.update(DT);
  assert.ok(player.state === 'guard' && player.parryTimer > 0,
    '应进入 guard 并获得 parryTimer>0（当前 state=' + player.state + ' parryTimer=' + player.parryTimer + '）');
  return n;
}

/* 松开格挡并等待退出 guard（会经过顿帧/guardHit 结束） */
function guardDown(game, input, player) {
  input.setVirtualDown('guard', false);
  let n = 0;
  while (player.state === 'guard' && n++ < 1200) game.update(DT);
  assert.notEqual(player.state, 'guard', '松开后应退出 guard 状态');
  return n;
}

function enterBossArena(game, x) {
  const p = game.player;
  p.x = x === undefined ? 1320 : x;
  p.facing = 1;
  clearInvuln(p);
  game.update(DT);
  assert.equal(game.bossActive, true, '越过雾门 x>=1312 应触发 Boss 战');
  return game.enemies.getBoss();
}

/* 让真实 BossAI 进入长硬直（仍走真实 AV.BossAI），避免测试期间 Boss 偷招干扰断言 */
function staggerBossAi(boss, seconds) {
  boss.ai.onStagger(seconds === undefined ? 10 : seconds);
}

/* 用真实敌方攻击击杀玩家（enemyStrike → receiveAttack → handlePlayerDeath），不掉击退 */
function killPlayer(game, source) {
  const p = game.player;
  clearInvuln(p);
  return game.enemyStrike(source || null, {
    damage: 9999, sourceX: p.x + 40, parryable: true, knockback: 0
  });
}

/* 推进直到顿帧与慢动作都结束（击杀精英/弹反/转场后常见），便于后续按固定条件断言 */
function flushCinematics(game) {
  let n = 0;
  while ((game.hitstopMs > 0 || game.slowmo) && n++ < 900) game.update(DT);
  assert.ok(n < 900, 'flushCinematics 超时');
}

/* 模拟玩家在普通战中死亡并停在死亡结算页（可指定死亡位置 / 旧余火堆 / 携带余火） */
function dieInNormalBattle(game, opts) {
  opts = opts || {};
  const p = game.player;
  p.x = opts.x === undefined ? 300 : opts.x;
  p.facing = 1;
  game._updateZone(true, false);
  if (opts.souls !== undefined) game.progress.souls = opts.souls;
  if (opts.oldCorpse !== undefined) game.progress.corpse = opts.oldCorpse;
  return killPlayer(game, opts.source || null);
}

/* ================================================================== *
 * 1. 轻击三连 / 重击 / 精力
 * ================================================================== */

test('1.1 轻击三连 light1→light2→light3：配置伤害、精力 10/10/14、combo 递增、三段后链重置回 light1', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 100; p.facing = 1; game.snapCamera();
  const dummy = addDummy(game, 130);

  const milestones = [];
  game.on('combo_milestone', (d) => milestones.push(d.count + ':' + d.text));

  const starts = [];
  const staminaAtStart = [];
  const hits = [];
  let serialSeen = 0;
  let pressedSerial = -1;
  let lastHp = dummy.hp;
  let frames = 0;

  input.pressVirtual('light');
  while (frames < 1500) {
    game.update(DT);
    frames++;
    if (p.action && p.action.type === 'attack' && p.action.serial !== serialSeen) {
      serialSeen = p.action.serial;
      starts.push(p.action.id);
      staminaAtStart.push(p.stamina);
    }
    if (dummy.hp < lastHp) {
      hits.push({ action: starts[starts.length - 1], amount: lastHp - dummy.hp, combo: game.combo.count });
      lastHp = dummy.hp;
    }
    // 在后摇末尾 0.15s 内预输入下一段轻击（攻击缓冲 0.2s）
    if (p.state === 'attack' && p.action && p.action.serial !== pressedSerial &&
        p.action.t >= p.action.duration - 0.15) {
      input.pressVirtual('light');
      pressedSerial = p.action.serial;
    }
    if (hits.length === 3 && p.state === 'idle') break;
  }

  assert.ok(frames < 1500, '轻击三连应在限定帧内完成');
  assert.deepEqual(starts, ['light1', 'light2', 'light3']);
  assert.deepEqual(hits.map((h) => h.action), ['light1', 'light2', 'light3']);

  assertDamage(hits[0].amount, CONFIG.attacks.light1.damage, 1, 'light1');
  assertDamage(hits[1].amount, CONFIG.attacks.light2.damage, 1, 'light2');
  assertDamage(hits[2].amount, CONFIG.attacks.light3.damage, 1, 'light3');
  assert.ok(hits[0].amount >= 13 && hits[1].amount >= 15 && hits[2].amount >= 22, '伤害不低于基础值');

  // 精力：light1 -10、light2 -10、light3 -14（每段起手瞬间采样；延迟 0.55s 内不回复）
  assertClose(staminaAtStart[0], 90, 0.75, 'light1 起手精力');
  assertClose(staminaAtStart[1], 80, 0.75, 'light2 起手精力');
  assertClose(staminaAtStart[2], 66, 0.75, 'light3 起手精力');
  assertClose(CONFIG.attacks.light1.stamina, 10, 0);
  assertClose(CONFIG.attacks.light2.stamina, 10, 0);
  assertClose(CONFIG.attacks.light3.stamina, 14, 0);

  // 连击计数与里程碑
  assert.deepEqual(hits.map((h) => h.combo), [1, 2, 3]);
  assert.equal(game.combo.count, 3);
  assert.equal(game.progress.stats.maxCombo, 3);
  assert.deepEqual(milestones, ['3:余火渐盛']);

  // 三段终结后链重置
  assert.equal(p.state, 'idle');
  assert.equal(p.chainNext, null, 'light3 后 chainNext 应清空');
  assert.equal(p.chainTimer, 0, 'light3 后 chainTimer 应为 0');

  // 再按轻击回到 light1
  p.x = 100; p.facing = 1;
  input.clear();
  input.pressVirtual('light');
  game.update(DT);
  assert.equal(p.state, 'attack');
  assert.equal(p.action.id, 'light1', '三连结束后再按轻击应从 light1 重新开始');

  // 单段轻击后，连段窗口（0.46s）过期再按轻击同样回 light1
  let guard = 0;
  while (p.state === 'attack' && guard++ < 300) game.update(DT);
  assert.equal(p.chainNext, 'light2', 'light1 正常结束后应挂起 light2');
  step(game, 45); // 0.75s > chain 0.46s；期间无输入
  assert.equal(p.chainNext, null, '连段窗口过期后 chainNext 应清空');
  input.clear();
  input.pressVirtual('light');
  game.update(DT);
  assert.equal(p.action.id, 'light1', '窗口过期后按轻击应回到 light1');
});

test('1.2 重击：总时长/后摇长于轻击、伤害更高、耗精力 22，且不接续轻击链', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 100; p.facing = 1;

  // --- 帧时长（无目标，不触发顿帧）
  input.pressVirtual('light');
  game.update(DT);
  assert.equal(p.state, 'attack');
  assert.equal(p.action.id, 'light1');
  assertClose(p.stamina, 90, 1e-9, 'light1 起手精力');
  let lightFrames = 1;
  while (p.state === 'attack' && lightFrames < 300) { game.update(DT); lightFrames++; }
  assert.equal(p.state, 'idle');
  assert.equal(p.chainNext, 'light2');

  input.pressVirtual('heavy');
  game.update(DT);
  assert.equal(p.state, 'attack');
  assert.equal(p.action.id, 'heavy');
  assertClose(p.stamina, 90 - 22, 1e-9, 'heavy 起手精力（轻击后延迟内未回复）');
  let heavyFrames = 1;
  while (p.state === 'attack' && heavyFrames < 400) { game.update(DT); heavyFrames++; }
  assert.equal(p.state, 'idle');
  assert.equal(p.chainNext, null, '重击后不接续轻击链');
  assert.equal(p.chainTimer, 0);

  assert.ok(heavyFrames > lightFrames + 20,
    '重击应明显长于轻击：heavy ' + heavyFrames + ' 帧 vs light ' + lightFrames + ' 帧');
  assert.ok(CONFIG.attacks.heavy.recovery > CONFIG.attacks.light1.recovery);
  assert.ok(CONFIG.attacks.heavy.startup + CONFIG.attacks.heavy.active + CONFIG.attacks.heavy.recovery >
    CONFIG.attacks.light1.startup + CONFIG.attacks.light1.active + CONFIG.attacks.light1.recovery);
  assertClose(lightFrames, 26, 2, 'light1 总帧数（≈0.43s）');
  assertClose(heavyFrames, 57, 2, 'heavy 总帧数（≈0.95s）');

  // --- 伤害对比（真实命中木桩）
  const dummy = addDummy(game, 130);

  p.x = 100; p.facing = 1; p.stamina = 100; p.staminaDelay = 999;
  let lastHp = dummy.hp;
  input.pressVirtual('light');
  game.update(DT);
  stepUntil(game, () => dummy.hp < lastHp, 120, '轻击命中木桩');
  const lightDmg = lastHp - dummy.hp;
  assertDamage(lightDmg, CONFIG.attacks.light1.damage, 1, '轻击');
  let idle = 0;
  while (p.state === 'attack' && idle++ < 300) game.update(DT);
  assert.equal(p.chainNext, 'light2');

  // 轻击后直接按重击：应起手 heavy，且清空轻击链
  p.x = 100; p.facing = 1; p.stamina = 100; p.staminaDelay = 999;
  lastHp = dummy.hp;
  input.clear();
  input.pressVirtual('heavy');
  game.update(DT);
  assert.equal(p.action.id, 'heavy');
  assert.equal(p.chainNext, null, '重击应清空轻击链');
  stepUntil(game, () => dummy.hp < lastHp, 200, '重击命中木桩');
  const heavyDmg = lastHp - dummy.hp;
  assertDamage(heavyDmg, CONFIG.attacks.heavy.damage, 1, '重击');
  assert.ok(heavyDmg > lightDmg,
    '重击伤害应高于轻击：heavy=' + heavyDmg + ' light=' + lightDmg);
  idle = 0;
  while (p.state === 'attack' && idle++ < 400) game.update(DT);
  assert.equal(p.chainNext, null);

  // 重击后再按轻击：从 light1 重新开始
  p.x = 100; p.facing = 1; p.stamina = 100; p.staminaDelay = 999;
  input.clear();
  input.pressVirtual('light');
  game.update(DT);
  assert.equal(p.action.id, 'light1');
});

test('1.3 精力：不足时轻击/重击/闪避/技能均无法起手；闪避耗 18；回复 24/s、延迟 0.55s、格挡 ×0.55', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 100; p.facing = 1;
  const denies = [];
  game.on('deny', (d) => denies.push(d.text));

  p.staminaDelay = 999; // 冻结自然回复，便于观察拒绝/扣费
  p.stamina = 9;
  input.pressVirtual('light');
  game.update(DT);
  assert.equal(p.state, 'idle', '精力 9 < 10 不能起手轻击');
  assert.equal(p.action, null);
  assertClose(p.stamina, 9, 1e-9);

  p.stamina = 21;
  input.pressVirtual('heavy');
  game.update(DT);
  assert.equal(p.state, 'idle', '精力 21 < 22 不能起手重击');
  assertClose(p.stamina, 21, 1e-9);

  p.stamina = 17;
  input.pressVirtual('dodge');
  game.update(DT);
  assert.equal(p.state, 'idle', '精力 17 < 18 不能闪避');
  assertClose(p.stamina, 17, 1e-9);

  // 初始已解锁的 ember_slash 需要 22 精力；21 时被拒绝且不进冷却
  p.stamina = 21;
  input.pressVirtual('skill:ember_slash');
  game.update(DT);
  assert.equal(p.state, 'idle', '精力 21 < 22 不能释放余烬斩');
  assert.equal(p.cooldowns.ember_slash, 0);
  assertClose(p.stamina, 21, 1e-9);
  assert.deepEqual(denies, ['精力不足', '精力不足', '精力不足', '精力不足']);

  // 闪避成功：-18 精力
  p.stamina = 100;
  input.pressVirtual('dodge');
  game.update(DT);
  assert.equal(p.state, 'dodge');
  assertClose(p.stamina, 82, 1e-9, '闪避消耗 18 精力');
  let guard = 0;
  while (p.state === 'dodge' && guard++ < 100) game.update(DT);
  assert.equal(p.state, 'idle');

  // 自然回复：24/s（不受延迟影响时，1s 回复 24）
  p.stamina = 40; p.staminaDelay = 0;
  step(game, 60);
  assertClose(p.stamina, 64, 1e-6, '无延迟 1s 回复 24（40→64）');

  // 延迟 0.55s：0.5s 时仍未回复；1.0s 时只回复 (1.0-0.55)*24 = 10.8
  p.stamina = 40; p.staminaDelay = 0.55;
  step(game, 30);
  assertClose(p.stamina, 40, 1e-9, '0.55s 延迟期间不回复');
  step(game, 30);
  assertClose(p.stamina, 50.8, 1e-6, '1.0s 时回复 24×(1.0−0.55)=10.8');

  // 消耗精力会重新触发 0.55s 延迟（按真实攻击起手验证）
  p.stamina = 100; p.staminaDelay = 0;
  input.clear();
  input.pressVirtual('light');
  game.update(DT);
  assert.equal(p.state, 'attack');
  assertClose(p.stamina, 90, 1e-9);
  assertClose(p.staminaDelay, CONFIG.player.staminaRegenDelay, 1e-9, '起手后进入 0.55s 回复延迟');
  while (p.state === 'attack') game.update(DT);
  p.stamina = 60; // 覆盖为可控值，保持当前 staminaDelay（约 0.1s 剩余）
  const remainDelay = p.staminaDelay;
  assert.ok(remainDelay > 0 && remainDelay <= CONFIG.player.staminaRegenDelay);
  step(game, 30); // 0.5s：延迟早已结束，回复量 = 24×(0.5−remainDelay)
  assertClose(p.stamina, 60 + CONFIG.player.staminaRegen * (0.5 - remainDelay), 1e-6, '延迟结束后按 24/s 回复');

  // 格挡状态回复 ×0.55：1s 只回复 13.2
  p.stamina = 100; p.staminaDelay = 0;
  guardUp(game, input, p);
  p.parryTimer = 0;
  p.stamina = 40; p.staminaDelay = 0;
  step(game, 60);
  assert.equal(p.state, 'guard');
  assertClose(p.stamina, 53.2, 1e-6, '格挡状态回复 24×0.55=13.2/s');
  guardDown(game, input, p);
});

/* ================================================================== *
 * 2. 闪避 / 完美闪避
 * ================================================================== */

test('2.1 闪避 0.28s / 无敌帧 0.02–0.20s：i 帧内首次完美闪避返 6 精力 + 1.5s 增益、同次不重复；帧外命中', () => {
  setNow(1000000);

  // (a) 无敌帧开始前（t < 0.02s）被命中
  let h = newGame();
  let p = h.game.player;
  p.x = 100; p.facing = 1;
  h.input.pressVirtual('dodge');
  h.game.update(DT);
  h.game.update(DT);
  assert.equal(p.state, 'dodge');
  assert.ok(p.action.t > 0 && p.action.t < CONFIG.player.dodge.iframeStart, 't=' + p.action.t);
  let r = p.receiveAttack({ damage: 20, parryable: true });
  assert.equal(r.outcome, 'hit');
  assert.equal(r.damage, 20);
  assert.equal(p.hp, 80);
  assert.equal(p.state, 'hitstun');

  // (b) i 帧内（0.02–0.20s）：首次完美闪避
  h = newGame();
  p = h.game.player;
  p.x = 100; p.facing = 1; p.stamina = 100; p.staminaDelay = 0;
  h.game.save.consent = 'declined';
  h.input.pressVirtual('dodge');
  h.game.update(DT);
  assert.equal(p.state, 'dodge');
  assertClose(p.stamina, 82, 1e-9, '闪避起手扣 18');
  assert.equal(p.action.duration, CONFIG.player.dodge.duration);
  assertClose(p.action.duration, 0.28, 1e-9);
  const perfectEvents = [];
  h.game.on('perfect_dodge', () => perfectEvents.push(1));
  stepUntil(h.game, () => p.action && p.action.t >= 0.05, 30, '闪避进入无敌帧');
  assert.ok(p.action.t >= CONFIG.player.dodge.iframeStart && p.action.t <= CONFIG.player.dodge.iframeEnd,
    '应在 0.02–0.20s 无敌帧内，实际 t=' + p.action.t);
  const staminaBefore = p.stamina;
  const r1 = h.game.enemyStrike(null, { damage: 20, sourceX: 200, parryable: true });
  assert.equal(r1.outcome, 'dodged');
  assert.equal(r1.damage, 0);
  assert.equal(r1.perfectDodge, true, '一次闪避中首次以无敌帧落空应为完美闪避');
  assert.equal(r1.refund, 6, '基础返还 6 精力');
  assert.equal(p.hp, 100);
  assertClose(p.stamina, staminaBefore + 6, 1e-9, '完美闪避返还 6 精力');
  assert.equal(p.perfectBuffTimer, 1.5, '完美闪避增益持续 1.5s（player.perfectBuffTimer）');
  assert.equal(h.game.progress.stats.perfectDodges, 1);
  assert.equal(h.game.progress.achievements.perfect_dodge_1, true);
  assert.equal(perfectEvents.length, 1);

  // 同一次闪避内第二次命中：仍无敌，但不再返还
  const r2 = p.receiveAttack({ damage: 20, parryable: true });
  assert.equal(r2.outcome, 'dodged');
  assert.equal(r2.perfectDodge, false);
  assert.equal(r2.refund, 0);
  assertClose(p.stamina, staminaBefore + 6, 1e-9, '同一次闪避不重复返还');
  assert.equal(p.perfectBuffTimer, 1.5);
  assert.equal(p.hp, 100);
  assert.equal(h.game.progress.stats.perfectDodges, 1);

  // (c) 端点 t=0.20s（含）：仍处于无敌帧
  h = newGame();
  p = h.game.player;
  p.x = 100; p.facing = 1;
  h.input.pressVirtual('dodge');
  h.game.update(DT);
  step(h.game, 12); // 12 × (1/60) = 0.2s
  assert.equal(p.state, 'dodge');
  assertClose(p.action.t, CONFIG.player.dodge.iframeEnd, 1e-9, 't 应为 0.20s');
  r = p.receiveAttack({ damage: 20, parryable: true });
  assert.equal(r.outcome, 'dodged', 'iframeEnd 含端点，0.20s 仍无敌');
  assert.equal(r.perfectDodge, true);
  assert.equal(p.hp, 100);

  // (d) 超过 0.20s（仍在 0.28s 闪避动作中）：无敌帧结束，被命中
  h = newGame();
  p = h.game.player;
  p.x = 100; p.facing = 1;
  h.input.pressVirtual('dodge');
  h.game.update(DT);
  step(h.game, 13); // 13/60 ≈ 0.2167s
  assert.equal(p.state, 'dodge', '仍在闪避动作中');
  assert.ok(p.action.t > CONFIG.player.dodge.iframeEnd, 't=' + p.action.t);
  r = p.receiveAttack({ damage: 20, parryable: true });
  assert.equal(r.outcome, 'hit');
  assert.equal(r.damage, 20);
  assert.equal(p.hp, 80);
  assert.equal(p.state, 'hitstun');
});

test('2.2 真实烬骸 slash 在闪避无敌帧内落空（enemyStrike 路径）：完美闪避统计/成就/返精力/buff', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 100; p.facing = 1;
  const husk = game.enemies.list[0];
  assert.equal(husk.type, 'husk');
  husk.x = 135; husk.homeX = 135; husk.alertCooldown = 0; husk.attackCooldown = 0;

  stepUntil(game, () => !!husk.attack, 300, '等待烬骸起手 slash');
  assert.equal(husk.attack.id, 'slash');

  const events = [];
  game.on('perfect_dodge', () => events.push('perfect'));
  game.on('player_hurt', () => events.push('hurt'));
  let pressed = false;
  let frames = 0;
  while (events.length === 0 && frames++ < 600) {
    // 在 slash 命中前约 0.06s 按下闪避（windup 0.5s，active 内命中）
    if (!pressed && husk.attack && husk.attack.t >= 0.44) {
      input.pressVirtual('dodge');
      pressed = true;
    }
    game.update(DT);
  }
  assert.ok(pressed, '应已按下闪避');
  assert.deepEqual(events, ['perfect'], '真实敌人攻击应被无敌帧闪避并判定完美闪避');
  assert.equal(p.hp, 100);
  assert.equal(game.progress.stats.perfectDodges, 1);
  assert.equal(game.progress.achievements.perfect_dodge_1, true);
  assertClose(p.stamina, 100 - 18 + 6, 0.01, '闪避 -18、完美闪避 +6');
  assert.equal(p.perfectBuffTimer, 1.5);
  assert.equal(p.state, 'dodge');
  assert.ok(husk.attack, '闪避不打断敌人出招（攻击继续播放）');
});

test('2.3 完美闪避增益：1.5s 内下一次伤害 +30%', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 100; p.facing = 1; p.stamina = 100; p.staminaDelay = 0;
  const dummy = addDummy(game, 130);

  input.pressVirtual('dodge');
  game.update(DT);
  stepUntil(game, () => p.state === 'dodge' && p.action.t >= 0.05, 30, '闪避进入无敌帧');
  const r = game.enemyStrike(null, { damage: 5, sourceX: 200, parryable: true });
  assert.equal(r.outcome, 'dodged');
  assert.equal(r.perfectDodge, true);
  assert.equal(p.perfectBuffTimer, 1.5);

  // 等闪避结束（会经历完美闪避慢动作），立刻轻击木桩
  stepUntil(game, () => p.state !== 'dodge', 240, '闪避结束');
  p.x = 100; p.facing = 1; p.stamina = 100; p.staminaDelay = 999;
  const before = dummy.hp;
  input.pressVirtual('light');
  stepUntil(game, () => dummy.hp < before, 200, '轻击命中木桩');
  const amount = before - dummy.hp;
  // 13 × 1.3 = 16.9 → 17；暴击 27.04 → 27
  assertDamage(amount, CONFIG.attacks.light1.damage, 1 + CONFIG.player.dodge.perfectBuff, '完美闪避增益轻击');
  assert.ok(p.perfectBuffTimer > 0, '命中时完美闪避增益仍在 1.5s 内');
});

test('2.4 闪避 0.1s 收招冷却：闪避结束后冷却中再次按闪避被拒（闪避冷却中）；0.1s 后可再次闪避；fullRestore 清零冷却', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 100; p.facing = 1;
  const denies = [];
  game.on('deny', (d) => denies.push(d.text));

  input.pressVirtual('dodge');
  game.update(DT);
  assert.equal(p.state, 'dodge');
  assert.equal(p.dodgeCooldown, 0, '闪避动作中尚未进入收招冷却');
  let frames = 0;
  while (p.state === 'dodge' && frames++ < 100) game.update(DT);
  assert.equal(p.state, 'idle', '闪避 0.28s 后结束');
  assertClose(p.dodgeCooldown, CONFIG.player.dodge.cooldown, 1e-9, '闪避结束后进入 0.1s 冷却');
  assert.equal(p.dodgeCooldown, 0.1);
  const staminaAfterDodge = p.stamina; // 82

  // 结束后立刻再按：被拒绝，不扣精力、不起手
  input.pressVirtual('dodge');
  game.update(DT);
  assert.equal(p.state, 'idle', '冷却中按闪避不应起手');
  assert.equal(p.action, null);
  assertClose(p.stamina, staminaAfterDodge, 1e-9, '冷却拒绝不扣精力');
  assert.deepEqual(denies, ['闪避冷却中']);
  assert.ok(p.dodgeCooldown > 0);

  // 距闪避结束约 0.05s（3 帧）仍应被拒
  step(game, 2);
  input.pressVirtual('dodge');
  game.update(DT);
  assert.equal(p.state, 'idle', '结束后 0.05s 仍在 0.1s 冷却内');
  assert.deepEqual(denies, ['闪避冷却中', '闪避冷却中']);
  assertClose(p.stamina, staminaAfterDodge, 1e-9);

  // 继续等待至冷却结束（总等待 8 帧 ≈0.133s ≥ 0.1s）：可再次闪避
  step(game, 4);
  assert.equal(p.dodgeCooldown, 0, '冷却应已归零');
  p.stamina = 100; p.staminaDelay = 999;
  input.pressVirtual('dodge');
  game.update(DT);
  assert.equal(p.state, 'dodge', '冷却结束后可再次闪避');
  assertClose(p.stamina, 100 - CONFIG.player.dodge.cost, 1e-9, '再次闪避正常扣 18 精力');

  // fullRestore / 回祭坛 清空闪避冷却
  frames = 0;
  while (p.state === 'dodge' && frames++ < 100) game.update(DT);
  assertClose(p.dodgeCooldown, 0.1, 1e-9);
  p.fullRestore();
  assert.equal(p.dodgeCooldown, 0, 'fullRestore 清空闪避冷却');
});

/* ================================================================== *
 * 3. 格挡 / 弹反
 * ================================================================== */

test('3.1 弹反：不扣血、精力 +8、counterTimer=1.25；按住不松只挡；松开重按可再弹反；parryable:false 只能挡', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 100; p.facing = 1; p.stamina = 50; p.staminaDelay = 999;

  guardUp(game, input, p);
  assertClose(p.parryTimer, CONFIG.player.parryWindow, 1e-9, '按下 guard 瞬间 parryTimer=0.16');

  const r1 = game.enemyStrike(null, { damage: 20, sourceX: 200, parryable: true });
  assert.equal(r1.outcome, 'parried');
  assert.equal(r1.damage, 0);
  assert.equal(r1.staminaRestored, 8);
  assert.equal(r1.healed, 0, '未解锁逆火之躯时不回血');
  assert.equal(p.hp, 100, '弹反不扣血');
  assertClose(p.stamina, 58, 1e-9, '弹反返还 8 精力（50→58）');
  assertClose(p.counterTimer, 1.25, 1e-9, '弹反后 counterTimer=1.25s');
  assert.equal(p.parryTimer, 0, '弹反消耗本次窗口');
  assert.equal(p.state, 'guard');
  assert.equal(game.progress.stats.parries, 1);
  assert.equal(game.bossActive, false);
  assert.equal(game.bossParryCount, 0, '非 Boss 战不计入 Boss 弹反挑战');

  // 按住不松：同一窗口已消耗，第二次攻击只能普通格挡
  const r2 = game.enemyStrike(null, { damage: 20, sourceX: 200, parryable: true });
  assert.equal(r2.outcome, 'blocked', '按住不松不会再触发第二次弹反');
  assert.equal(r2.damage, 4);
  assert.equal(r2.staminaCost, 17);
  assert.equal(p.hp, 96);
  assertClose(p.stamina, 41, 1e-9, '58 − ceil(20×0.85)=41');
  assert.equal(p.state, 'guard');
  assert.equal(game.progress.stats.parries, 1);
  assertClose(p.counterTimer, 1.25, 1e-9, '普通格挡不消耗反击窗口');

  // 松开后重新按下：获得新的弹反窗口
  guardDown(game, input, p);
  guardUp(game, input, p);
  assertClose(p.parryTimer, CONFIG.player.parryWindow, 1e-9);
  p.stamina = 50;
  const r3 = game.enemyStrike(null, { damage: 20, sourceX: 200, parryable: true });
  assert.equal(r3.outcome, 'parried');
  assert.equal(p.hp, 96, '弹反不扣血');
  assertClose(p.stamina, 58, 1e-9);
  assertClose(p.counterTimer, 1.25, 1e-9, '再次弹反重新设置 counterTimer');
  assert.equal(game.progress.stats.parries, 2);

  // parryable:false：即使弹反窗口仍在（parryTimer>0），也只能格挡
  guardDown(game, input, p);
  guardUp(game, input, p);
  assert.ok(p.parryTimer > 0);
  p.stamina = 100; p.staminaDelay = 999;
  const hp0 = p.hp;
  const r4 = game.enemyStrike(null, { damage: 20, sourceX: 200, parryable: false });
  assert.equal(r4.outcome, 'blocked', '不可弹反攻击只能格挡或吃伤害');
  assert.equal(r4.damage, 4);
  assert.equal(r4.staminaCost, 17);
  assert.equal(p.hp, hp0 - 4);
  assertClose(p.stamina, 83, 1e-9);
  assert.equal(game.progress.stats.parries, 2, 'parryable:false 不计弹反次数');

  // unblockable：不可格挡 → 直接受击
  guardDown(game, input, p);
  guardUp(game, input, p);
  const hp1 = p.hp;
  const r5 = game.enemyStrike(null, { damage: 20, sourceX: 200, parryable: false, unblockable: true });
  assert.equal(r5.outcome, 'hit');
  assert.equal(r5.damage, 20);
  assert.equal(p.hp, hp1 - 20);
  assert.equal(p.state, 'hitstun');
  assert.equal(game.progress.stats.parries, 2);
});

test('3.2 普通格挡取整：精力 −ceil(伤害×0.85)、生命 −floor(伤害×0.2)；精力不足破防：65% 伤害 + 0.65s 长硬直', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 100; p.facing = 1;

  guardUp(game, input, p);
  // 保持按住，等 0.16s 弹反窗口自然过去 → 之后只触发普通格挡
  stepUntil(game, () => p.parryTimer <= 0, 60, '弹反窗口过期');
  assert.equal(p.state, 'guard');
  assert.equal(p.parryTimer, 0);

  p.stamina = 100; p.staminaDelay = 999;
  const r1 = game.enemyStrike(null, { damage: 21, sourceX: 200, parryable: true });
  assert.equal(r1.outcome, 'blocked');
  assert.equal(r1.staminaCost, Math.ceil(21 * CONFIG.player.blockStaminaMul), 'ceil(21×0.85)=18');
  assert.equal(r1.staminaCost, 18);
  assert.equal(r1.damage, Math.floor(21 * CONFIG.player.blockDamageMul), 'floor(21×0.2)=4');
  assert.equal(r1.damage, 4);
  assertClose(p.stamina, 82, 1e-9);
  assert.equal(p.hp, 96);
  assert.equal(p.state, 'guard');

  const r2 = game.enemyStrike(null, { damage: 24, sourceX: 200, parryable: true });
  assert.equal(r2.outcome, 'blocked');
  assert.equal(r2.staminaCost, 21, 'ceil(24×0.85)=21');
  assert.equal(r2.damage, 4, 'floor(24×0.2)=4');
  assertClose(p.stamina, 61, 1e-9);
  assert.equal(p.hp, 92);

  // 破防：剩余精力 16 < 本次格挡所需 17
  p.stamina = 16; p.parryTimer = 0;
  const hp0 = p.hp;
  const r3 = game.enemyStrike(null, { damage: 20, sourceX: 200, parryable: true });
  assert.equal(r3.outcome, 'hit');
  assert.equal(r3.guardBroken, true);
  assert.equal(r3.damage, Math.round(20 * 0.65), '破防受 65% 伤害 = 13');
  assert.equal(r3.damage, 13);
  assert.equal(p.hp, hp0 - 13);
  assert.equal(p.stamina, 0, '破防后精力归零');
  assert.equal(p.state, 'hitstun');
  assert.equal(p.action.duration, CONFIG.player.guardBreakStun, '长硬直 0.65s');
  assert.equal(p.action.duration, 0.65);
  assertClose(p.hurtInvuln, CONFIG.player.hurtInvuln, 1e-9, '破防受击无敌 0.42s');

  // 硬直按模拟时间约 0.65s 结束（顿帧不计入模拟时间）
  const t0 = game.time;
  let frames = 0;
  while (p.state === 'hitstun' && frames++ < 300) game.update(DT);
  assert.notEqual(p.state, 'hitstun', '破防长硬直应结束');
  const elapsed = game.time - t0;
  assert.ok(elapsed >= 0.63 && elapsed <= 0.68, '破防硬直模拟时长应≈0.65s，实际 ' + elapsed.toFixed(3));
  input.setVirtualDown('guard', false);
});

test('3.3 真实 enemyStrike 路径：单场 Boss 战弹反 2 次解锁 counter_ember / boss_parry_2，第 3 次解锁 parry_3 / read_eye（parryDuration=0.2）；弹反 +10 精力 +6 生命、完美闪避额外 +8', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 1320; p.facing = 1;
  const unlockEvents = [];
  game.on('unlocks', (r) => unlockEvents.push(r));

  const boss = enterBossArena(game, 1320);
  staggerBossAi(boss, 10);
  assert.equal(game.bossParryCount, 0);
  assert.deepEqual(game.progress.unlockedPassives, []);
  assertClose(p.parryDuration, 0.16, 1e-9);

  // 第 1 次弹反
  p.hp = 50; p.stamina = 40; p.staminaDelay = 999;
  guardUp(game, input, p);
  const r1 = game.enemyStrike(boss, { damage: 18, sourceX: boss.x, parryable: true });
  assert.equal(r1.outcome, 'parried');
  assert.equal(r1.staminaRestored, 8, '基础弹反返 8 精力（尚未解锁逆火之躯）');
  assert.equal(r1.healed, 0);
  assert.equal(p.hp, 50);
  assertClose(p.stamina, 48, 1e-9);
  assertClose(p.counterTimer, 1.25, 1e-9);
  assert.equal(game.progress.stats.parries, 1);
  assert.equal(game.bossParryCount, 1);
  assert.equal(boss.poise, 40, 'Boss 每次被弹反削 20 韧性（60→40）');
  assert.equal(game.progress.unlockedPassives.includes('counter_ember'), false);
  assert.notEqual(game.progress.milestones.boss_parry_2, true);

  // 第 2 次弹反：解锁 挑战 boss_parry_2 + 被动 counter_ember
  guardDown(game, input, p);
  guardUp(game, input, p);
  p.hp = 50; p.stamina = 40; p.staminaDelay = 999;
  const r2 = game.enemyStrike(boss, { damage: 18, sourceX: boss.x, parryable: true });
  assert.equal(r2.outcome, 'parried');
  assert.equal(r2.staminaRestored, 8, '本次结算时被动刚解锁，不追溯');
  assert.equal(r2.healed, 0);
  assert.equal(p.hp, 50);
  assertClose(p.stamina, 48, 1e-9);
  assert.equal(game.progress.stats.parries, 2);
  assert.equal(game.bossParryCount, 2);
  assert.equal(boss.poise, 20);
  assert.equal(game.progress.milestones.boss_parry_2, true, '挑战里程碑 boss_parry_2 应记录');
  assert.equal(game.progress.unlockedPassives.includes('counter_ember'), true);
  assertClose(p.mods.parryStamina, 10, 0);
  assertClose(p.mods.parryHeal, 6, 0);
  assertClose(p.parryDuration, 0.16, 1e-9, '识破之眼尚未解锁，弹反窗口仍 0.16s');
  const ev2 = unlockEvents.find((r) => r.newChallenges.includes('boss_parry_2'));
  assert.ok(ev2, '应发出挑战完成 unlocks 事件');
  assert.ok(ev2.newPassives.includes('counter_ember'));

  // 第 3 次弹反：逆火之躯生效（+10 精力、+6 生命），累计弹反 3 次 → 成就 parry_3 → read_eye、parryDuration=0.2
  guardDown(game, input, p);
  guardUp(game, input, p);
  p.hp = 50; p.stamina = 40; p.staminaDelay = 999;
  const r3 = game.enemyStrike(boss, { damage: 18, sourceX: boss.x, parryable: true });
  assert.equal(r3.outcome, 'parried');
  assert.equal(r3.staminaRestored, 18, '8 基础 + 10 逆火之躯');
  assert.equal(r3.healed, 6, '逆火之躯回复 6 生命');
  assert.equal(p.hp, 56);
  assertClose(p.stamina, 58, 1e-9, '40 + 8 + 10');
  assert.equal(p.counterTimer, 1.25);
  assert.equal(game.progress.stats.parries, 3);
  assert.equal(game.bossParryCount, 3);
  assert.equal(boss.state, 'poisebreak', '第 3 次弹反将 Boss 韧性削至 0 → 进入破绽');
  assert.equal(boss.poise, boss.maxPoise, '进入破绽时韧性重置为上限 60');
  assert.equal(game.progress.achievements.parry_3, true);
  assert.equal(game.progress.unlockedPassives.includes('read_eye'), true);
  assertClose(p.parryDuration, 0.2, 1e-9, '0.16 × 1.25 = 0.20s');
  assertClose(p.mods.parryWindowMul, 0.25, 0);
  assertClose(p.mods.perfectDodgeRefund, 8, 0);
  assert.equal(p.mods.parryStamina, 10);
  assert.equal(p.mods.parryHeal, 6);
  const ev3 = unlockEvents.find((r) => r.newAchievements.includes('parry_3'));
  assert.ok(ev3 && ev3.newPassives.includes('read_eye'));

  // 下一次按下格挡获得的新窗口变为 0.2s
  guardDown(game, input, p);
  guardUp(game, input, p);
  assertClose(p.parryTimer, 0.2, 1e-9, '识破之眼后新弹反窗口为 0.20s');
  guardDown(game, input, p);

  // 完美闪避：识破之眼额外返还 8 精力（6+8=14）
  clearInvuln(p);
  p.hurtInvuln = 0;
  p.stamina = 50; p.staminaDelay = 0;
  input.pressVirtual('dodge');
  game.update(DT);
  stepUntil(game, () => p.state === 'dodge' && p.action.t >= 0.05, 120, '闪避进入无敌帧');
  const before = p.stamina;
  const dr = game.enemyStrike(boss, { damage: 18, sourceX: boss.x, parryable: true });
  assert.equal(dr.outcome, 'dodged');
  assert.equal(dr.perfectDodge, true);
  assert.equal(dr.refund, 14, '6 基础 + 8 识破之眼');
  assertClose(p.stamina - before, 14, 1e-9, '完美闪避实际到账 14 精力');
  assert.equal(p.perfectBuffTimer, 1.5);
  assert.equal(game.progress.stats.perfectDodges, 1);
  assert.equal(game.progress.stats.parries, 3, '闪避不计弹反');
});

test('3.4 真实敌人攻击路径：烬骸 slash 起手 → 按下 guard 弹反，敌人硬直、玩家不掉血、不计入 Boss 挑战', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 100; p.facing = 1;
  const husk = game.enemies.list[0];
  husk.x = 135; husk.homeX = 135; husk.alertCooldown = 0; husk.attackCooldown = 0;

  stepUntil(game, () => !!husk.attack, 300, '等待烬骸起手 slash');
  assert.equal(husk.attack.id, 'slash');
  assertClose(husk.attack.def.windup, CONFIG.enemies.husk.attacks.slash.windup, 1e-9);

  const events = [];
  game.on('parry', (d) => events.push(d));
  game.on('player_hurt', () => events.push('hurt'));
  let pressed = false;
  let frames = 0;
  while (events.length === 0 && frames++ < 600) {
    if (!pressed && husk.attack && husk.attack.t >= 0.44) {
      input.setVirtualDown('guard', true);
      input.pressVirtual('guard');
      pressed = true;
    }
    game.update(DT);
  }
  assert.equal(events.length, 1, '应发生一次弹反（或受击）事件');
  assert.notEqual(events[0], 'hurt', '不应被命中');
  assert.equal(events[0].outcome.outcome, 'parried');
  assert.equal(p.hp, 100);
  assert.equal(game.progress.stats.parries, 1);
  assert.equal(game.bossActive, false);
  assert.equal(game.bossParryCount, 0);
  assert.equal(husk.state, 'stagger', '普通敌人被弹反进入硬直');
  assert.equal(husk.attack, null, '被弹反后出招取消');
  assert.equal(husk.staggerDuration, 0.95);
  assert.equal(game.progress.unlockedPassives.includes('counter_ember'), false);
  input.setVirtualDown('guard', false);
});

test('3.5 非 Boss 战弹反不计入 boss_parry_2；进入 Boss 战后计数从 0 开始，再弹反 2 次才解锁 counter_ember', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 100; p.facing = 1; p.stamina = 100;

  const husk = game.enemies.list[0];
  guardUp(game, input, p);
  let r = game.enemyStrike(husk, { damage: 12, sourceX: 135, parryable: true });
  assert.equal(r.outcome, 'parried');
  guardDown(game, input, p);
  guardUp(game, input, p);
  r = game.enemyStrike(husk, { damage: 12, sourceX: 135, parryable: true });
  assert.equal(r.outcome, 'parried');

  assert.equal(game.progress.stats.parries, 2);
  assert.equal(game.bossActive, false);
  assert.equal(game.bossParryCount, 0, '非 Boss 战弹反不计入 Boss 挑战');
  assert.notEqual(game.progress.milestones.boss_parry_2, true);
  assert.equal(game.progress.unlockedPassives.includes('counter_ember'), false);

  // 进入 Boss 战：bossParryCount 归零
  guardDown(game, input, p);
  const boss = enterBossArena(game, 1320);
  staggerBossAi(boss, 10);
  assert.equal(game.bossParryCount, 0);

  guardUp(game, input, p);
  r = game.enemyStrike(boss, { damage: 18, sourceX: boss.x, parryable: true });
  assert.equal(r.outcome, 'parried');
  assert.equal(game.bossParryCount, 1);
  assert.equal(game.progress.stats.parries, 3);
  assert.equal(game.progress.achievements.parry_3, true, '累计 3 次弹反解锁 parry_3');
  assert.equal(game.progress.unlockedPassives.includes('read_eye'), true);
  assert.equal(game.progress.unlockedPassives.includes('counter_ember'), false, '第 1 次 Boss 弹反不足以完成挑战');
  assert.notEqual(game.progress.milestones.boss_parry_2, true);

  guardDown(game, input, p);
  guardUp(game, input, p);
  r = game.enemyStrike(boss, { damage: 18, sourceX: boss.x, parryable: true });
  assert.equal(r.outcome, 'parried');
  assert.equal(game.bossParryCount, 2);
  assert.equal(game.progress.milestones.boss_parry_2, true);
  assert.equal(game.progress.unlockedPassives.includes('counter_ember'), true);
});

test('3.6 单场 Boss 战计数边界：广告复活后已累计的弹反次数保留（1+1→解锁 counter_ember）；放弃回祭坛后重新进场从 0 开始', () => {
  // --- A. 同一场 Boss 战：弹反 1 次 → 死亡 → 广告复活 → 再弹反 1 次 = 2 次 → 解锁挑战
  {
    setNow(1000000);
    const { game, input } = newGame();
    const p = game.player;
    p.x = 1320; p.facing = 1;
    const boss = enterBossArena(game, 1320);
    staggerBossAi(boss, 12);

    guardUp(game, input, p);
    let r = game.enemyStrike(boss, { damage: 18, sourceX: boss.x, parryable: true });
    assert.equal(r.outcome, 'parried');
    assert.equal(game.bossParryCount, 1);
    assert.equal(game.progress.stats.parries, 1);
    guardDown(game, input, p);

    // 死亡（广告复活路径）
    game.progress.souls = 5;
    const dead = killPlayer(game, boss);
    assert.equal(dead.outcome, 'dead');
    assert.equal(game.pendingDeath.bossActive, true);
    assert.equal(game.bossParryCount, 1, '死亡不重置本场 Boss 弹反计数（同一场广告复活后保留）');
    assert.equal(game.beginAdRequest('revive').ok, true);
    assert.equal(game.reviveFromDeath(), true);
    assert.equal(game.bossActive, true);
    assert.equal(game.bossParryCount, 1, '广告复活不清空本场已累计的弹反次数');
    assert.equal(boss.hp, 380, 'Boss 血量保留（未被打伤）');
    assert.equal(boss.phase, 1);

    // 复活后再弹反 1 次 → 单场达到 2 次 → 解锁 boss_parry_2 / counter_ember
    clearInvuln(p); // 清掉 1.5s 复活无敌（无敌优先于格挡/弹反），便于验证弹反计数
    guardUp(game, input, p);
    r = game.enemyStrike(boss, { damage: 18, sourceX: boss.x, parryable: true });
    assert.equal(r.outcome, 'parried');
    assert.equal(game.bossParryCount, 2);
    assert.equal(game.progress.stats.parries, 2);
    assert.equal(game.progress.milestones.boss_parry_2, true);
    assert.equal(game.progress.unlockedPassives.includes('counter_ember'), true);
    guardDown(game, input, p);
  }

  // --- B. 放弃回祭坛后重新进入 Boss 战：计数从 0 开始，需重新累计 2 次
  {
    setNow(1000000);
    const { game, input } = newGame();
    const p = game.player;
    p.x = 1320; p.facing = 1;
    let boss = enterBossArena(game, 1320);
    staggerBossAi(boss, 12);

    guardUp(game, input, p);
    let r = game.enemyStrike(boss, { damage: 18, sourceX: boss.x, parryable: true });
    assert.equal(r.outcome, 'parried');
    assert.equal(game.bossParryCount, 1);
    guardDown(game, input, p);

    // 死亡后放弃回祭坛
    killPlayer(game, boss);
    assert.equal(game.pendingDeath.bossActive, true);
    game.returnToCheckpoint('give_up');
    assert.equal(game.bossActive, false);
    assert.equal(game.bossParryCount, 0, '回祭坛重置本场 Boss 弹反计数');
    assert.equal(boss.hp, 380);
    assert.equal(boss.phase, 1);

    // 重新进入 Boss 战（新的一场）
    boss = enterBossArena(game, 1320);
    staggerBossAi(boss, 12);
    assert.equal(game.bossParryCount, 0, '新一场 Boss 战从 0 开始');
    guardUp(game, input, p);
    r = game.enemyStrike(boss, { damage: 18, sourceX: boss.x, parryable: true });
    assert.equal(r.outcome, 'parried');
    assert.equal(game.bossParryCount, 1, '新一场只弹反 1 次，不应累计上一场');
    assert.equal(game.progress.stats.parries, 2, 'stats.parries 仍为全局累计');
    assert.notEqual(game.progress.milestones.boss_parry_2, true);
    assert.equal(game.progress.unlockedPassives.includes('counter_ember'), false);
    guardDown(game, input, p);
  }
});

test('3.7 精英「灰铠哨兵」被弹反削韧至 0：立即进入 1.15s 破绽并发出 poise_break；首次弹反仍为 0.95s 硬直；普通烬骸保持 0.95s 硬直', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 1100; p.facing = 1;
  const sentinel = game.enemies.list.find((e) => e.type === 'sentinel');
  const husk = game.enemies.list[0];
  sentinel.x = 1130; sentinel.homeX = 1130;
  sentinel.alertCooldown = 999; sentinel.aggro = false; // 防止哨兵在步进期间自行出招干扰采样
  const events = [];
  game.on('poise_break', (d) => events.push(d));

  // 第 1 次弹反：削 30 韧性（42→12），仍是 0.95s 普通硬直
  guardUp(game, input, p);
  let r = game.enemyStrike(sentinel, { damage: 20, sourceX: sentinel.x, parryable: true });
  assert.equal(r.outcome, 'parried');
  assert.equal(sentinel.poise, 12, '哨兵韧性 42−30=12');
  assert.equal(sentinel.state, 'stagger');
  assert.equal(sentinel.staggerDuration, 0.95);
  assert.equal(events.length, 0);
  assert.equal(sentinel.attack, null, '被弹反取消出招');

  // 第 2 次弹反：韧性归零 → 立即进入 1.15s 破绽并触发 poise_break
  guardDown(game, input, p);
  guardUp(game, input, p);
  sentinel.alertCooldown = 999; sentinel.aggro = false;
  r = game.enemyStrike(sentinel, { damage: 20, sourceX: sentinel.x, parryable: true });
  assert.equal(r.outcome, 'parried');
  assert.equal(sentinel.state, 'poisebreak', '精英被弹反削韧至 0 应立即进入破绽');
  assert.equal(sentinel.staggerDuration, CONFIG.enemies.sentinel.poiseBreakTime, '破绽时长 1.15s');
  assert.equal(sentinel.staggerDuration, 1.15);
  assert.equal(sentinel.poise, sentinel.maxPoise, '进入破绽时韧性重置为上限 42');
  assert.equal(sentinel.attack, null);
  assert.equal(events.length, 1, '应发出 1 次 poise_break 事件');
  assert.equal(events[0].enemy, sentinel);
  assert.equal(events[0].reason, 'parry');
  assert.equal(game.progress.stats.parries, 2);
  assert.equal(game.bossActive, false);
  assert.notEqual(game.progress.milestones.boss_parry_2, true, '非 Boss 战弹反不计入挑战');

  // 破绽持续约 1.15s 模拟时间后回到正常状态
  const t0 = game.time;
  let frames = 0;
  while (sentinel.state === 'poisebreak' && frames++ < 200) game.update(DT);
  assert.notEqual(sentinel.state, 'poisebreak');
  const elapsed = game.time - t0;
  assert.ok(elapsed >= 1.12 && elapsed <= 1.19, '破绽模拟时长应≈1.15s，实际 ' + elapsed.toFixed(3));

  // 普通烬骸（非精英）被弹反：韧性虽归零仍走 0.95s 硬直，不触发 poise_break
  guardDown(game, input, p);
  guardUp(game, input, p);
  r = game.enemyStrike(husk, { damage: 12, sourceX: husk.x, parryable: true });
  assert.equal(r.outcome, 'parried');
  assert.equal(husk.state, 'stagger');
  assert.equal(husk.staggerDuration, 0.95);
  assert.equal(events.length, 1, '普通敌人不进入精英破绽流程');
  input.setVirtualDown('guard', false);
});

/* ================================================================== *
 * 4. 技能
 * ================================================================== */

test('4.1 未解锁技能按技能键被拒绝且不扣精力/不进冷却；ember_slash 初始可用', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  const denies = [];
  game.on('deny', (d) => denies.push(d.text));

  assert.deepEqual(Array.from(game.progress.unlockedSkills), ['ember_slash']);
  assert.equal(CONFIG.skills.ember_slash.key, 'Q');
  assert.equal(CONFIG.skills.shadow_raid.key, 'E');
  assert.equal(CONFIG.skills.skyfall.key, 'R');
  assert.equal(CONFIG.skills.finale.key, 'F');

  for (const id of ['shadow_raid', 'skyfall', 'finale']) {
    p.stamina = 100; p.staminaDelay = 999;
    input.pressVirtual('skill:' + id);
    game.update(DT);
    assert.equal(p.state, 'idle', id + ' 未解锁时应保持 idle');
    assert.equal(p.action, null);
    assertClose(p.stamina, 100, 1e-9, id + ' 不应扣精力');
    assert.equal(p.cooldowns[id], 0, id + ' 不应进入冷却');
  }
  assert.deepEqual(denies, ['技能尚未觉醒', '技能尚未觉醒', '技能尚未觉醒']);

  // 初始技能 ember_slash 直接可用
  p.stamina = 100; p.staminaDelay = 999;
  input.pressVirtual('skill:ember_slash');
  game.update(DT);
  assert.equal(p.state, 'skill');
  assert.equal(p.action.skillId, 'ember_slash');
  assertClose(p.stamina, 78, 1e-9);
  assertClose(p.cooldowns.ember_slash, 6, 1e-9);
});

test('4.2 ember_slash（Q）：命中 28 基础伤害并回复 6 精力；未命中不回精力；耗 22 / 冷却 6s / 无敌 0.22s', () => {
  setNow(1000000);
  // --- 命中
  let h = newGame();
  let game = h.game;
  let input = h.input;
  let p = game.player;
  p.x = 100; p.facing = 1; game.snapCamera();
  let dummy = addDummy(game, 145);
  const before = dummy.hp;

  input.pressVirtual('skill:ember_slash');
  game.update(DT);
  assert.equal(p.state, 'skill');
  assert.equal(p.action.skillId, 'ember_slash');
  const def = CONFIG.skills.ember_slash;
  assertClose(p.stamina, 100 - def.stamina, 1e-9, '技能起手扣 22 精力');
  assertClose(p.cooldowns.ember_slash, def.cooldown, 1e-9, '进入 6s 冷却');
  assertClose(p.invuln, def.iframe, 1e-9, '释放瞬间获得 0.22s 无敌');

  const hitFrame = stepUntil(game, () => dummy.hp < before, 120, '余烬斩命中木桩');
  assert.ok(hitFrame > 0);
  const amount = before - dummy.hp;
  assertDamage(amount, def.damage, 1, '余烬斩');
  assert.ok(amount >= 28, '伤害不低于基础 28');
  assertClose(p.stamina, 78 + 6, 1e-9, '命中回复 6 精力（78→84，顿帧中无自然回复）');
  assert.equal(game.combo.count, 1);

  // --- 未命中：不回精力
  h = newGame();
  game = h.game; input = h.input; p = game.player;
  p.x = 100; p.facing = 1;
  input.pressVirtual('skill:ember_slash');
  game.update(DT);
  assertClose(p.stamina, 78, 1e-9);
  stepUntil(game, () => p.state !== 'skill', 200, '余烬斩动作结束');
  assert.equal(p.state, 'idle');
  assertClose(p.stamina, 78, 1e-9, '未命中不回复 6 精力（冷却延迟期间也无自然回复）');
  assert.equal(game.combo.count, 0);
  assert.ok(p.cooldowns.ember_slash > 5.4 && p.cooldowns.ember_slash <= 6);
});

test('4.3 真实击杀精英「灰铠哨兵」解锁 shadow_raid（E），3 段各 12 基础伤害；耗 20 / 冷却 5s / 无敌 0.36s', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;

  // 真实击杀：哨兵 5 血 → resolvePlayerMelee 击杀 → handleEnemyKilled
  const sentinel = game.enemies.list.find((e) => e.type === 'sentinel');
  assert.ok(sentinel);
  const souls0 = game.progress.souls;
  sentinel.hp = 5;
  p.x = 1120; p.facing = 1;
  const killRes = game.resolvePlayerMelee({
    source: 'test', baseDamage: 20, shape: 'front', reach: 40, poise: 0, knockback: 0,
    hitstun: 0.2, fromX: p.x
  });
  assert.equal(killRes.hits.length, 1);
  assert.equal(killRes.hits[0].killed, true);
  assert.equal(sentinel.dead, true);
  assert.equal(game.progress.eliteDefeated, true);
  assert.equal(game.progress.souls, souls0 + CONFIG.enemies.sentinel.soulValue, '首次击杀哨兵 +70 余火');
  assert.ok(game.progress.unlockedSkills.includes('shadow_raid'), '击败精英解锁 shadow_raid');
  assert.equal(game.progress.achievements.elite_sentinel, true);
  assert.equal(game.progress.achievements.boss_slayer, undefined);

  // 击杀精英触发顿帧/慢动作；先让其播完，再按固定条件测试影袭
  flushCinematics(game);
  const comboBefore = game.combo.count; // 击杀哨兵本身 +1 连击
  assert.equal(comboBefore, 1);

  // 释放影袭：3 段命中木桩
  p.x = 100; p.facing = 1; game.snapCamera();
  const dummy = addDummy(game, 185);
  clearInvuln(p);
  p.stamina = 100; p.staminaDelay = 999;
  input.clear();
  input.pressVirtual('skill:shadow_raid');
  game.update(DT);
  assert.equal(p.state, 'skill');
  assert.equal(p.action.skillId, 'shadow_raid');
  const def = CONFIG.skills.shadow_raid;
  assertClose(p.stamina, 100 - def.stamina, 1e-9, '耗 20 精力');
  assertClose(p.cooldowns.shadow_raid, def.cooldown, 1e-9, '冷却 5s');
  assertClose(p.invuln, def.iframe, 1e-9, '无敌 0.36s');

  const hits = [];
  let lastHp = dummy.hp;
  let slowmoOnFinal = false;
  let frames = 0;
  while (frames++ < 300) {
    game.update(DT);
    if (dummy.hp < lastHp) {
      hits.push(lastHp - dummy.hp);
      lastHp = dummy.hp;
      if (hits.length === 3) slowmoOnFinal = !!game.slowmo;
    }
    if (hits.length === 3 && p.state === 'idle') break;
  }
  assert.equal(hits.length, 3, '影袭应命中 3 段');
  hits.forEach((amount, i) => assertDamage(amount, def.damage, 1, '影袭第 ' + (i + 1) + ' 段'));
  assert.ok(hits.every((a) => a >= 12), '每段不低于基础 12');
  assert.equal(game.combo.count, comboBefore + 3, '3 段各计 1 连击');
  assert.equal(game.progress.stats.maxCombo, comboBefore + 3);
  assert.equal(slowmoOnFinal, true, '末段命中触发短暂慢动作');
});

test('4.4 skyfall（R）：combo_10 解锁后可用；半径 82 范围伤害 48，同时命中范围内多个敌人；耗 40 / 冷却 12s / 无敌 0.5s', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 100; p.facing = 1; game.snapCamera();
  const d1 = addDummy(game, 185, { uid: 'e_dummy_sky_1' });
  const d2 = addDummy(game, 235, { uid: 'e_dummy_sky_2' });

  // 模拟“已达成单次连击 10”的指标，通过真实 refreshUnlocks 解锁 skyfall（真实连打路径见 4.7）
  assert.equal(game.hasSkill('skyfall'), false);
  game.progress.stats.maxCombo = 10;
  game._checkProgress();
  assert.equal(game.progress.achievements.combo_10, true);
  assert.ok(game.progress.unlockedSkills.includes('skyfall'));

  p.stamina = 100; p.staminaDelay = 999;
  input.pressVirtual('skill:skyfall');
  game.update(DT);
  const def = CONFIG.skills.skyfall;
  assert.equal(p.state, 'skill');
  assert.equal(p.action.skillId, 'skyfall');
  assertClose(p.stamina, 100 - def.stamina, 1e-9, '耗 40 精力');
  assertClose(p.cooldowns.skyfall, def.cooldown, 1e-9, '冷却 12s');
  assertClose(p.invuln, def.iframe, 1e-9, '无敌 0.5s');

  const h1 = d1.hp, h2 = d2.hp;
  stepUntil(game, () => p.state !== 'skill', 300, '天陨落地并结束');
  assert.equal(p.state, 'idle');
  assertClose(p.airOffset, 0, 1e-9, '落地后离地偏移归零');
  const dmg1 = h1 - d1.hp;
  const dmg2 = h2 - d2.hp;
  assertDamage(dmg1, def.damage, 1, '天陨命中 d1');
  assertDamage(dmg2, def.damage, 1, '天陨命中 d2');
  assert.ok(dmg1 >= 48 && dmg2 >= 48, '范围内两个木桩均受到至少 48 基础伤害');
  assert.equal(game.combo.count, 2, 'AoE 每命中 1 个敌人 +1 连击');
});

test('4.5 finale（F）：首次击败 Boss 解锁后可用；5 段（4×18 + 终段 46）在余火之心 +10% 下总伤害高于其他技能', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 100; p.facing = 1; game.snapCamera();
  const dummy = addDummy(game, 185);

  assert.equal(game.hasSkill('finale'), false);
  game.progress.bossDefeated = true;
  game._checkProgress(); // 解锁 finale + ember_heart + boss_slayer
  assert.ok(game.progress.unlockedSkills.includes('finale'));
  assert.ok(game.progress.unlockedPassives.includes('ember_heart'));
  assert.equal(p.maxHp, 120);
  assertClose(p.attackMul, 1.1, 1e-9, '余火之心全伤害 +10%');

  p.stamina = 100; p.staminaDelay = 999;
  input.pressVirtual('skill:finale');
  game.update(DT);
  const def = CONFIG.skills.finale;
  assert.equal(p.state, 'skill');
  assert.equal(p.action.skillId, 'finale');
  assertClose(p.stamina, 100 - def.stamina, 1e-9, '耗 55 精力');
  assertClose(p.cooldowns.finale, def.cooldown, 1e-9, '冷却 16s');
  assertClose(p.invuln, def.iframe, 1e-9, '无敌 0.62s');

  const hits = [];
  let lastHp = dummy.hp;
  let frames = 0;
  while (frames++ < 400) {
    game.update(DT);
    if (dummy.hp < lastHp) {
      hits.push(lastHp - dummy.hp);
      lastHp = dummy.hp;
    }
    if (hits.length >= def.hits && p.state === 'idle') break;
  }
  assert.equal(p.state, 'idle', '终式动作应已结束');
  assert.equal(hits.length, def.hits, '终式应为 5 段');
  for (let i = 0; i < 4; i++) {
    assertDamage(hits[i], def.damage, 1.1, '终式第 ' + (i + 1) + ' 段（18×1.1）');
  }
  assertDamage(hits[4], def.finalDamage, 1.1, '终式终段（46×1.1）');
  const total = hits.reduce((a, b) => a + b, 0);
  const minTotal = 4 * Math.round(def.damage * 1.1) + Math.round(def.finalDamage * 1.1);
  assert.ok(total >= minTotal, '总伤害应≥非暴击下限 ' + minTotal + '，实际 ' + total);

  // 对比其余技能在余火之心下的单次最高伤害上界（全暴击）
  const crit = CONFIG.player.crit.multiplier;
  const maxEmber = Math.round(CONFIG.skills.ember_slash.damage * 1.1 * crit); // 49
  const maxShadow = 3 * Math.round(CONFIG.skills.shadow_raid.damage * 1.1 * crit); // 63
  const maxSkyfall = Math.round(CONFIG.skills.skyfall.damage * 1.1 * crit); // 84
  assert.ok(total > maxEmber && total > maxShadow && total > maxSkyfall,
    '终式总伤害 ' + total + ' 应高于其他技能全暴击上界：' + [maxEmber, maxShadow, maxSkyfall].join('/'));
  assert.equal(game.combo.count, 5, '5 段各计 1 连击');
});

test('4.6 技能通用规则：扣精力、进入冷却、释放瞬间无敌（enemyStrike 返回 invulnerable）、冷却期拒绝再次释放', () => {
  setNow(1000000);
  for (const id of ['ember_slash', 'shadow_raid', 'skyfall', 'finale']) {
    const { game, input } = newGame();
    const p = game.player;
    p.x = 100; p.facing = 1; game.snapCamera();
    // 打开三个解锁开关后走真实 refreshUnlocks（各技能真实解锁路径见 4.2–4.5、5.2–5.3）
    game.progress.eliteDefeated = true;
    game.progress.stats.maxCombo = 10;
    game.progress.bossDefeated = true;
    game._checkProgress();
    assert.ok(game.hasSkill(id), id + ' 应已解锁');
    const def = CONFIG.skills[id];

    clearInvuln(p);
    p.stamina = 100; p.staminaDelay = 999;
    const denies = [];
    game.on('deny', (d) => denies.push(d.text));

    input.pressVirtual('skill:' + id);
    game.update(DT);
    assert.equal(p.state, 'skill', id + ' 应起手');
    assert.equal(p.action.skillId, id);
    assertClose(p.stamina, 100 - def.stamina, 1e-9, id + ' 扣精力 ' + def.stamina);
    assertClose(p.cooldowns[id], def.cooldown, 1e-9, id + ' 进入冷却 ' + def.cooldown + 's');
    assertClose(p.invuln, def.iframe, 1e-9, id + ' 无敌帧 ' + def.iframe + 's');

    // 同步敌方攻击：释放瞬间处于无敌
    const hp0 = p.hp;
    const r = game.enemyStrike(null, { damage: 30, sourceX: 300, parryable: true });
    assert.equal(r.outcome, 'invulnerable', id + ' 释放瞬间应无敌');
    assert.equal(r.damage, 0);
    assert.equal(p.hp, hp0);

    // 等技能动作结束（仍在冷却内）
    stepUntil(game, () => p.state !== 'skill', 300, id + ' 技能结束');
    assert.equal(p.state, 'idle');
    const cdBefore = p.cooldowns[id];
    assert.ok(cdBefore > 0, id + ' 结束后冷却仍未结束');

    // 冷却期再次按键：拒绝、不扣精力、不重置冷却
    clearInvuln(p);
    p.stamina = 100; p.staminaDelay = 999;
    input.clear();
    input.pressVirtual('skill:' + id);
    game.update(DT);
    assert.equal(p.state, 'idle', id + ' 冷却期按技能键不应起手');
    assert.equal(p.action, null);
    assertClose(p.stamina, 100, 1e-9, id + ' 冷却期拒绝不应扣精力');
    assert.ok(p.cooldowns[id] > 0 && p.cooldowns[id] <= cdBefore + 1e-9, id + ' 冷却不应被重置');
    assert.deepEqual(denies, ['技能冷却中'], id + ' deny 文案');
  }
});

test('4.7 真实连打木桩 10 连击：3/5/10 里程碑、combo_10 成就并解锁 skyfall（无广告参与）', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 100; p.facing = 1; game.snapCamera();
  const dummy = addDummy(game, 130);
  const milestones = [];
  const unlockEvents = [];
  game.on('combo_milestone', (d) => milestones.push(d.count + ':' + d.text));
  game.on('unlocks', (r) => unlockEvents.push(r));

  let hits = 0;
  let lastHp = dummy.hp;
  let frames = 0;
  let idleWait = 0;
  input.pressVirtual('light');
  while (hits < 10 && frames < 3000) {
    game.update(DT);
    frames++;
    if (dummy.hp < lastHp) {
      hits++;
      lastHp = dummy.hp;
      idleWait = 0;
      assert.equal(game.combo.count, hits, '连击数应连续累计（不因等待 1s 回复精力而中断）');
    }
    if (p.state === 'idle') {
      idleWait++;
      if (idleWait >= 60) { // 每次命中后停 1s 回精力（< 2.2s 连击窗口）
        p.x = 100; p.facing = 1; // 轻击带 8px 突进，复位站位让木桩始终在攻击距离内
        input.pressVirtual('light');
        idleWait = 0;
      }
    } else {
      idleWait = 0;
    }
  }
  assert.equal(hits, 10, '应命中 10 次');
  assert.ok(frames < 3000);
  assert.equal(game.combo.count, 10);
  assert.equal(game.progress.stats.maxCombo, 10);
  assert.deepEqual(milestones, ['3:余火渐盛', '5:烈焰缠身', '10:不熄之怒']);
  assert.equal(game.progress.achievements.combo_10, true);
  assert.ok(game.progress.unlockedSkills.includes('skyfall'), 'combo_10 应解锁 skyfall');
  const ev = unlockEvents.find((r) => r.newAchievements.includes('combo_10'));
  assert.ok(ev, '应发出 combo_10 解锁事件');
  assert.ok(ev.newSkills.includes('skyfall'), '同一次刷新解锁 skyfall');
  assert.equal(game.progress.stats.adRevives, 0, '解锁过程不依赖广告');
  assert.equal(game.progress.stats.parries, 0, '解锁 skyfall 无需弹反/广告');
});

test('4.8 真实击杀 Boss 解锁 finale / ember_heart / boss_slayer；ember_heart 最大生命 +20、全伤害 +10%', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 1320; p.facing = 1;
  const boss = enterBossArena(game, 1320);
  staggerBossAi(boss, 10);
  const events = [];
  game.on('boss_defeated', () => events.push('boss_defeated'));
  let unlockPayload = null;
  game.on('unlocks', (r) => { unlockPayload = r; });

  p.x = 1440; p.facing = 1; p.hp = 50;
  boss.hp = 5;
  const res = game.resolvePlayerMelee({
    source: 'test', baseDamage: 20, shape: 'front', reach: 100, poise: 0, knockback: 0,
    hitstun: 0.2, fromX: p.x
  });
  assert.equal(res.hits.length, 1);
  assert.equal(res.hits[0].type, 'boss');
  assert.equal(res.hits[0].killed, true);

  assert.deepEqual(events, ['boss_defeated']);
  assert.equal(game.progress.bossDefeated, true);
  assert.equal(game.pendingVictory, true);
  assert.equal(game.bossActive, false);
  assert.equal(boss.dead, true);
  assert.equal(boss.encounterActive, false);
  assert.equal(game.progress.stats.bossDefeats, 1);
  assert.equal(game.progress.stats.kills, 1);
  assert.equal(game.progress.souls, CONFIG.enemies.boss.soulValue, '击杀 Boss +150 余火');

  // 解锁内容
  assert.ok(game.progress.unlockedSkills.includes('finale'));
  assert.ok(game.progress.unlockedPassives.includes('ember_heart'));
  assert.equal(game.progress.achievements.boss_slayer, true);
  assert.ok(unlockPayload, '应发出 unlocks 事件');
  assert.ok(unlockPayload.newSkills.includes('finale'));
  assert.ok(unlockPayload.newPassives.includes('ember_heart'));
  assert.ok(unlockPayload.newAchievements.includes('boss_slayer'));

  // 余火之心：最大生命 100→120；解锁时当前生命同步 +20（50→70，不超过新上限）
  assert.equal(p.maxHp, 120);
  assert.equal(p.hp, 70);
  assertClose(p.mods.maxHp, 20, 0);
  assertClose(p.mods.damageMul, 0.10, 1e-9);
  assertClose(p.attackMul, 1.10, 1e-9);

  // 全伤害 +10%：用真实命中验证（base 100 → 110 或 176）
  p.x = 100; p.facing = 1; game.snapCamera();
  const dummy = addDummy(game, 130);
  const before = dummy.hp;
  game.resolvePlayerMelee({
    source: 'test', baseDamage: 100, shape: 'front', reach: 60, poise: 0, knockback: 0,
    hitstun: 0.2, fromX: p.x
  });
  const amount = before - dummy.hp;
  assert.equal(amount === 110 || amount === 176, true,
    '余火之心后 base 100 应为 110（非暴击）或 176（暴击），实际 ' + amount);
  assert.equal(game.progress.stats.parries, 0);
});

test('4.9 技能命中 Boss 正常结算；Boss roar 转场中不可被破绽打断、仍可受伤；转场结束 phase=2', () => {
  // --- A. 普通状态下 ember_slash 命中 Boss：正常结算伤害 / 韧性 / 连击 / 命中回精
  {
    setNow(1000000);
    const { game, input } = newGame();
    const p = game.player;
    p.x = 1320; p.facing = 1;
    const boss = enterBossArena(game, 1320);
    staggerBossAi(boss, 10);
    const def = CONFIG.skills.ember_slash;

    p.x = boss.x - 70; p.facing = 1; p.invuln = 0;
    p.stamina = 100; p.staminaDelay = 999;
    const hp0 = boss.hp;
    input.pressVirtual('skill:ember_slash');
    game.update(DT);
    assert.equal(p.state, 'skill');
    assertClose(p.stamina, 100 - def.stamina, 1e-9);
    stepUntil(game, () => boss.hp < hp0, 120, '技能命中 Boss');
    const dmg = hp0 - boss.hp;
    assertDamage(dmg, def.damage, 1, 'ember_slash 对 Boss');
    assert.ok(dmg >= 28, '对 Boss 伤害不低于基础 28');
    assert.equal(boss.poise, boss.maxPoise - def.poise, 'Boss 韧性 60−24=36');
    assert.equal(game.combo.count, 1);
    assertClose(p.stamina, 78 + 6, 1e-9, '命中 Boss 同样回复 6 精力');
    assert.equal(boss.dead, false);
    assert.equal(game.bossActive, true);
  }

  // --- B. 50% 以下触发 roar：转场中不可被破绽打断但可受伤；结束 phase=2（真实 BossAI / Enemy / 技能）
  {
    setNow(1000000);
    const { game, input } = newGame();
    const p = game.player;
    p.x = 1320; p.facing = 1;
    const boss = enterBossArena(game, 1320);
    const def = CONFIG.skills.ember_slash;
    const events = [];
    game.on('boss_roar', () => events.push('roar'));
    game.on('boss_phase', (d) => events.push('phase:' + d.phase));
    game.on('poise_break', () => events.push('poise_break'));

    boss.hp = 195; // 51.3%
    game.resolvePlayerMelee({
      source: 'test', baseDamage: 10, shape: 'front', reach: 2000, poise: 0, knockback: 0,
      hitstun: 0.2, fromX: p.x
    });
    assert.ok(boss.hp <= boss.maxHp * CONFIG.enemies.boss.phase2Threshold, 'Boss 应已≤50%');
    stepUntil(game, () => boss.state === 'roar', 300, 'Boss 进入 roar 转场');
    assert.equal(boss.phase, 1, '转场开始时仍为 phase 1');
    assert.ok(events.includes('roar'), '应触发 boss_roar 事件');

    // 转场中：把 Boss 韧性压到 5，用真实技能命中（24 削韧，若允许破绽必定打断）
    p.x = boss.x - 70; p.facing = 1; p.stamina = 100; p.staminaDelay = 999;
    boss.poise = 5;
    const hpBefore = boss.hp;
    input.pressVirtual('skill:ember_slash');
    // onBossRoar 会写入 120ms 顿帧：技能起手发生在顿帧结束后的第一帧
    stepUntil(game, () => p.state === 'skill', 60, 'roar 转场中起手余烬斩');
    assert.equal(p.action.skillId, 'ember_slash');
    stepUntil(game, () => boss.hp < hpBefore, 120, 'roar 转场中技能命中 Boss');
    const dmgRoar = hpBefore - boss.hp;
    assertDamage(dmgRoar, def.damage, 1, 'roar 中 ember_slash 对 Boss');
    assert.equal(boss.state, 'roar', 'roar 转场中不可被破绽打断');
    assert.equal(boss.phase, 1, 'roar 结束前 phase 保持 1');
    assert.equal(boss.poise, 5, 'roar 中不结算破绽削韧（韧性保持 5）');
    assert.equal(events.includes('poise_break'), false, 'roar 中不得触发 poise_break');
    assert.equal(p.hp, 100, 'roar 转场无伤害');

    // 转场结束 → phase 2
    stepUntil(game, () => boss.state !== 'roar', 400, 'Boss roar 转场结束');
    assert.equal(boss.state, 'chase');
    assert.equal(boss.phase, 2);
    assert.equal(boss.ai.getState().phase, 2);
    assert.equal(boss.ai.getState().roarDone, true);
    assert.ok(events.includes('phase:2'), '应触发 boss_phase(phase=2) 事件');
    assert.equal(events.includes('poise_break'), false);
    assert.equal(game.bossActive, true);
  }
});

test('4.10 新周目 startNgPlus：Boss 最大生命 round(380×1.2)=456；保留技能/被动/成就/淬火/碑文；重置余火/检查点/广告周期计数', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;

  // 准备保留内容：真实淬火 2 次、碑文 1、精英击败、combo_10、Boss 击败
  game.progress.souls = 1000;
  assert.equal(game.quench().ok, true);
  assert.equal(game.quench().ok, true);
  assert.equal(game.progress.quenchLevel, 2);
  assert.equal(game.progress.souls, 1000 - 80 - 130);
  assert.equal(game.collectLore('lore_1').first, true);
  game.progress.eliteDefeated = true;
  game.progress.stats.maxCombo = 10;
  game._checkProgress();
  p.x = 1320; p.facing = 1;
  const boss = enterBossArena(game, 1320);
  staggerBossAi(boss, 10);
  p.x = 1440; p.facing = 1;
  boss.hp = 5;
  game.resolvePlayerMelee({
    source: 'test', baseDamage: 20, shape: 'front', reach: 100, poise: 0, knockback: 0,
    hitstun: 0.2, fromX: p.x
  });
  assert.equal(game.progress.bossDefeated, true);
  assert.deepEqual(Array.from(game.progress.unlockedSkills).sort(),
    ['ember_slash', 'finale', 'shadow_raid', 'skyfall']);
  assert.ok(game.progress.unlockedPassives.includes('ember_heart'));
  assert.ok(game.progress.achievements.boss_slayer);
  assert.equal(game.progress.stats.bossDefeats, 1);

  // 构造新周目前的状态（将应被重置的字段填满）
  game.progress.souls = 77;
  game.progress.corpse = { x: 900, souls: 9, zone: '断誓长桥' };
  game.progress.checkpointIndex = 2;
  const cycleBefore = game.progress.checkpointCycleId;
  game.ads.runRevives = 2;
  game.ads.checkpointCycleRevives = 1;
  game.ads.bossReviveUsed = 1;
  game.ads.lastRequestAt = 123456;
  game.progress.stats.adRevives = 2;

  const ngEvents = [];
  game.on('ngplus_start', (d) => ngEvents.push(d));

  game.startNgPlus();

  // 保留
  assert.equal(game.progress.ngPlus, 1);
  assert.deepEqual(Array.from(game.progress.unlockedSkills).sort(),
    ['ember_slash', 'finale', 'shadow_raid', 'skyfall'], '技能保留');
  assert.ok(game.progress.unlockedPassives.includes('ember_heart'), '被动保留');
  assert.ok(game.progress.achievements.boss_slayer && game.progress.achievements.combo_10 &&
    game.progress.achievements.elite_sentinel, '成就保留');
  assert.equal(game.progress.quenchLevel, 2, '淬火保留');
  assert.deepEqual(Array.from(game.progress.lore), ['lore_1'], '碑文保留');
  assertClose(p.attackMul, 1 + 0.10 + 2 * CONFIG.upgrade.damagePerLevel, 1e-9, '余火之心+淬火伤害保留');
  assert.equal(game.ads.lastRequestAt, 123456, '广告冷却时间戳保留（防刷新绕过）');

  // 重置
  assert.equal(game.progress.bossDefeated, false);
  assert.equal(game.progress.eliteDefeated, false);
  assert.equal(game.progress.checkpointIndex, 0);
  assert.equal(game.progress.checkpointCycleId, cycleBefore + 1);
  assert.equal(game.progress.souls, 0, '余火重置');
  assert.equal(game.progress.corpse, null, '余火堆清除');
  assert.equal(game.ads.runRevives, 0);
  assert.equal(game.ads.checkpointCycleRevives, 0);
  assert.equal(game.ads.bossReviveUsed, 0);
  assert.equal(game.pendingVictory, false);
  assert.equal(game.bossActive, false);
  assert.equal(game.state, 'playing');
  assert.equal(p.x, CONFIG.world.checkpoints[0].spawnX, '回到 CP1 重生点');
  assert.equal(p.maxHp, 100 + 20 + 2 * CONFIG.upgrade.hpPerLevel, '余火之心(+20)与淬火 Lv.2(+16) 的最大生命保留 = 136');
  assert.equal(p.maxHp, 136);
  assert.equal(p.hp, p.maxHp, '满状态开始新周目');
  assert.equal(p.stamina, p.maxStamina);
  assert.equal(p.flasks, p.maxFlasks);
  assert.deepEqual(ngEvents, [{ ngPlus: 1 }]);

  // 新周目 Boss：最大生命 = round(380 × 1.2) = 456（Enemy._applyScaling 依据 ngPlus）
  assert.equal(boss.dead, false, 'Boss 在新周目重生（非永久死亡）');
  assert.equal(boss.phase, 1);
  assert.equal(boss.maxHp, Math.round(CONFIG.enemies.boss.maxHp * (1 + 1 * CONFIG.newGamePlus.bossHpMul)));
  assert.equal(boss.maxHp, 456);
  assert.equal(boss.hp, 456);
  // 新周目重新进入 Boss 战：BossAI 使用 456 上限，敌人伤害 ×(1+0.15)=1.15
  p.x = 1320; p.facing = 1;
  clearInvuln(p);
  game.update(DT);
  assert.equal(game.bossActive, true);
  assert.equal(boss.ai._maxHp, 456);
  assertClose(boss._attackDamageMul(game), 1 + CONFIG.newGamePlus.enemyDamageMul, 1e-9, '新周目敌人伤害 ×1.15');
});

/* ================================================================== *
 * 6. 广告复活公平性（Game 层 + AdPolicy / ReviveFSM 协作；对应任务卡第 6 项）
 * ================================================================== */

test('6.1 死亡掉落：携带余火成新余火堆（替换旧堆）、souls 清零、pendingDeath 记录；放弃回祭坛保留新堆；无携带余火时地图无堆', () => {
  setNow(1000000);
  const { game } = newGame();
  const p = game.player;
  const oldCorpse = { x: 420, souls: 35, zone: '灰烬回廊' };
  const res = dieInNormalBattle(game, { x: 300, souls: 50, oldCorpse: oldCorpse });
  assert.equal(res.outcome, 'dead');
  assert.equal(game.state, 'dead');
  assert.equal(game.player.state, 'dead');
  assert.equal(game.player.hp, 0);
  assert.equal(game.progress.stats.deaths, 1);
  assert.deepEqual(game.progress.corpse, { x: 300, souls: 50, zone: '灰烬回廊' }, '新余火堆落在死亡位置');
  assert.equal(game.progress.souls, 0, 'souls 清零');
  assert.deepEqual(game.pendingDeath, {
    x: 300, carriedSouls: 50, oldCorpse: oldCorpse,
    newCorpse: { x: 300, souls: 50, zone: '灰烬回廊' },
    bossActive: false, zone: '灰烬回廊'
  });

  // 放弃并回祭坛：新堆保留、旧堆已消散、souls 仍为 0；回检查点满状态
  game.returnToCheckpoint('give_up');
  assert.equal(game.state, 'playing');
  assert.equal(game.pendingDeath, null);
  assert.deepEqual(game.progress.corpse, { x: 300, souls: 50, zone: '灰烬回廊' });
  assert.equal(game.progress.souls, 0);
  assert.equal(p.x, CONFIG.world.checkpoints[0].spawnX);
  assert.equal(p.hp, p.maxHp);
  assert.equal(p.stamina, p.maxStamina);
  assert.equal(p.flasks, p.maxFlasks);

  // 再次死亡且未携带余火：按设计“旧堆被替换，本次携带为 0 则地图无堆”
  const old2 = { x: 300, souls: 50, zone: '灰烬回廊' };
  dieInNormalBattle(game, { x: 300, souls: 0 });
  assert.equal(game.progress.corpse, null, '身上 0 余火时旧堆被替换为无堆');
  assert.equal(game.progress.souls, 0);
  assert.equal(game.pendingDeath.carriedSouls, 0);
  assert.deepEqual(game.pendingDeath.oldCorpse, old2);
  assert.equal(game.pendingDeath.newCorpse, null);
  assert.equal(game.pendingDeath.x, 300);

  // 看广告复活：即使本次携带 0 余火，也应回滚到旧堆（视为本次未掉落）
  assert.equal(game.getReviveEligibility().ok, true);
  assert.equal(game.getDropProtectEligibility().ok, false);
  assert.equal(game.getDropProtectEligibility().reason, 'no_souls');
  assert.equal(game.beginAdRequest('revive').ok, true);
  assert.equal(game.reviveFromDeath(), true);
  assert.deepEqual(game.progress.corpse, old2, '复活后 corpse 回滚为旧堆');
  assert.equal(game.progress.souls, 0);
  assert.equal(game.state, 'playing');
});

test('6.2 普通战广告复活（含余火之心最大生命 120）：50% 向上取整=60、满精力、1.5s 无敌、原地复活、冷却清零/药瓶不补、旧堆与 souls 回滚、已死敌人保持死亡、存活 aggro 敌人重置', () => {
  setNow(1000000);
  const { game } = newGame();
  const p = game.player;

  // 余火之心已解锁：走真实路径先击败 Boss（详见 4.8），再回 CP1 祭坛休息
  p.x = 1320; p.facing = 1;
  const boss = enterBossArena(game, 1320);
  staggerBossAi(boss, 10);
  p.x = 1440; p.facing = 1;
  boss.hp = 5;
  game.resolvePlayerMelee({
    source: 'test', baseDamage: 20, shape: 'front', reach: 100, poise: 0, knockback: 0,
    hitstun: 0.2, fromX: p.x
  });
  assert.equal(game.progress.bossDefeated, true);
  assert.ok(game.progress.unlockedPassives.includes('ember_heart'));
  game.restAtCheckpoint(0); // 重置普通敌人与运行时；Boss 因已永久击败保持死亡
  assert.equal(boss.dead, true);
  assert.equal(p.maxHp, 120);
  assert.equal(p.hp, 120);

  p.x = 300; p.facing = 1;
  game._updateZone(true, false);
  game.progress.souls = 120;
  const oldCorpse = { x: 420, souls: 35, zone: '灰烬回廊' };
  game.progress.corpse = oldCorpse;
  p.hp = 40; p.stamina = 10; p.flasks = 1;
  p.cooldowns.ember_slash = 3; p.cooldowns.skyfall = 5;
  p.dodgeCooldown = 0.08;

  // 存活且正在出招的敌人（真实 startAttack），以及一只已击败的敌人
  const husk1 = game.enemies.list[0];
  assert.equal(husk1.type, 'husk');
  husk1.x = 330; husk1.aggro = true;
  assert.equal(husk1.startAttack('slash'), true);
  assert.equal(husk1.state, 'attack');
  const husk2 = game.enemies.list[2];
  assert.equal(husk2.type, 'husk');
  husk2.dead = true; husk2.hp = 0; husk2.state = 'dead'; husk2.aggro = false; husk2.attack = null;

  // 敌方弹幕与延迟落火（复活时应清空）
  game.spawnProjectile({ x: 320, y: 180, vx: -100, faction: 'enemy', damage: 11 });
  game.scheduleDelayedAoe({ x: 300, radius: 31, delay: 0.5, damage: 15, owner: husk1 });
  assert.equal(game.projectiles.length, 1);
  assert.equal(game.delayedAoes.length, 1);

  // 真实受击致死
  const deathRes = killPlayer(game, husk1);
  assert.equal(deathRes.outcome, 'dead');
  assert.equal(game.state, 'dead');
  const deathX = game.pendingDeath.x;
  assert.equal(deathX, 300);
  assert.equal(game.pendingDeath.bossActive, false);
  assert.equal(game.pendingDeath.carriedSouls, 120);
  assert.equal(game.progress.souls, 0);
  assert.deepEqual(game.progress.corpse, { x: 300, souls: 120, zone: '灰烬回廊' });

  // 申请广告：记录请求时间戳（冷却起点），此时尚未复活
  assert.equal(game.getReviveEligibility().ok, true);
  const req = game.beginAdRequest('revive');
  assert.equal(req.ok, true);
  assert.equal(game.ads.lastRequestAt, nowMs, 'beginAdRequest 立即记录 lastRequestAt');
  assert.equal(game.state, 'dead', '仅请求广告不会改变死亡状态');
  assert.ok(game.pendingDeath);

  // 广告完成 → 原地复活
  assert.equal(game.reviveFromDeath(), true);
  assert.equal(game.state, 'playing');
  assert.equal(p.state, 'idle');
  assert.equal(p.x, deathX, '位置为死亡处');
  assert.equal(p.maxHp, 120);
  assert.equal(p.hp, Math.ceil(120 * CONFIG.ads.revive.hpRatio), 'HP=ceil(50%×120)=60');
  assert.equal(p.hp, 60);
  assert.equal(p.stamina, p.maxStamina, '精力回满');
  assertClose(p.reviveInvuln, CONFIG.ads.revive.invulnMs / 1000, 1e-9, '复活无敌 1.5s');
  assert.equal(p.reviveInvuln, 1.5);
  assert.equal(p.flasks, 1, '不补药瓶');
  assert.equal(p.cooldowns.ember_slash, 0, '技能冷却清零');
  assert.equal(p.cooldowns.skyfall, 0);
  assert.equal(p.dodgeCooldown, 0, '闪避冷却清零');
  assert.equal(game.pendingDeath, null);
  assert.equal(game.progress.souls, 120, '携带余火全额恢复');
  assert.deepEqual(game.progress.corpse, oldCorpse, 'corpse 回到旧堆');
  assert.equal(game.progress.stats.adRevives, 1);
  assert.deepEqual(game.ads, {
    lastRequestAt: nowMs, runRevives: 1, checkpointCycleRevives: 1, bossReviveUsed: 0
  });

  // 敌人与弹幕
  assert.equal(husk1.dead, false);
  assert.equal(husk1.aggro, false, '存活 aggro 敌人重置警戒');
  assert.equal(husk1.state, 'idle');
  assert.equal(husk1.attack, null);
  assert.equal(husk2.dead, true, '已击败敌人保持死亡');
  assert.equal(husk2.state, 'dead');
  assert.equal(game.projectiles.length, 0, '敌方弹幕清空');
  assert.equal(game.delayedAoes.length, 0, '延迟落火清空');

  // 1.5s 复活无敌：立即受击返回 invulnerable
  const hit = game.enemyStrike(husk1, { damage: 30, sourceX: 400, parryable: true });
  assert.equal(hit.outcome, 'invulnerable');
  assert.equal(p.hp, 60);
});

test('6.3 Boss 战广告复活：保留 Boss HP/phase=2、原地复活、计数 +1；同场第二次复活被拒（周期/单局有余量时为 boss_limit）；冷却后仍可守护余火并重置 Boss', () => {
  setNow(1000000);
  const { game } = newGame();
  const p = game.player;
  p.x = 1320; p.facing = 1;
  const boss = enterBossArena(game, 1320);

  // 真实打到二阶段：195 血 → 一次攻击压到 50% 以下 → roar → phase 2
  boss.hp = 195;
  game.resolvePlayerMelee({
    source: 'test', baseDamage: 10, shape: 'front', reach: 2000, poise: 0, knockback: 0,
    hitstun: 0.2, fromX: p.x
  });
  stepUntil(game, () => boss.state === 'roar', 300, 'Boss 进入 roar');
  stepUntil(game, () => boss.phase === 2 && boss.state === 'chase', 400, 'Boss 进入二阶段');
  assert.equal(boss.phase, 2);
  assert.equal(boss.ai.getState().phase, 2);
  assert.equal(game.bossActive, true);

  // 二阶段中玩家死亡（Boss 停手长硬直，避免干扰）
  boss.ai.onStagger(12);
  boss.hp = 150;
  p.x = 1400; p.facing = 1; p.hp = 67; p.stamina = 12; p.flasks = 2;
  p.cooldowns.finale = 7;
  game.progress.souls = 40;
  const deathRes = killPlayer(game, boss);
  assert.equal(deathRes.outcome, 'dead');
  const deathX = game.pendingDeath.x;
  assert.equal(deathX, 1400);
  assert.equal(game.pendingDeath.bossActive, true, 'pendingDeath 记录 Boss 战');
  assert.equal(game.pendingDeath.carriedSouls, 40);
  assert.deepEqual(game.progress.corpse, { x: 1400, souls: 40, zone: '王座前厅' });
  assert.equal(game.progress.souls, 0);

  // 广告复活
  assert.equal(game.getReviveEligibility().ok, true);
  assert.equal(game.beginAdRequest('revive').ok, true);
  assert.equal(game.reviveFromDeath(), true);
  assert.equal(game.state, 'playing');
  assert.equal(p.x, deathX, '位置为死亡处');
  assert.equal(p.hp, Math.ceil(100 * 0.5), '50% 生命');
  assert.equal(p.stamina, 100);
  assert.equal(p.reviveInvuln, 1.5);
  assert.equal(p.flasks, 2, '不补药瓶');
  assert.equal(p.cooldowns.finale, 0, '技能冷却清零');
  // Boss 保留 HP 与阶段，清空出招并短暂停手
  assert.equal(game.bossActive, true);
  assert.equal(boss.encounterActive, true);
  assert.equal(boss.hp, 150, 'Boss 当前血量保留');
  assert.equal(boss.phase, 2, 'Boss 阶段保留');
  assert.equal(boss.attack, null);
  assert.equal(boss.state, 'idle');
  assert.equal(boss.ai.getState().phase, 2);
  assert.equal(boss.ai.getState().busyReason, 'stagger', '复活后 Boss 停手，避免起身即被杀');
  // 计数：runRevives / checkpointCycleRevives / bossReviveUsed 各 +1
  assert.deepEqual(game.ads, {
    lastRequestAt: nowMs, runRevives: 1, checkpointCycleRevives: 1, bossReviveUsed: 1
  });
  assert.equal(game.progress.stats.adRevives, 1);
  assert.equal(game.progress.souls, 40);
  assert.equal(game.progress.corpse, null);

  // 同一场 Boss 战再次死亡：自然状态下按权威顺序先命中 checkpoint_limit
  game.progress.souls = 20;
  killPlayer(game, boss);
  assert.equal(game.pendingDeath.bossActive, true);
  assert.equal(game.pendingDeath.carriedSouls, 20);
  const eligNatural = game.getReviveEligibility();
  assert.equal(eligNatural.ok, false);
  assert.equal(eligNatural.reason, 'checkpoint_limit', '权威顺序：周期 → Boss → 单局 → 冷却');

  // 周期仍有额度（构造 ads.checkpointCycleRevives=0、runRevives=0，冷却也已过）时：被 boss_limit 拒绝
  game.ads.checkpointCycleRevives = 0;
  game.ads.runRevives = 0;
  game.ads.lastRequestAt = 0;
  const eligBoss = game.getReviveEligibility();
  assert.equal(eligBoss.ok, false);
  assert.equal(eligBoss.reason, 'boss_limit', '本场 Boss 已用 1 次复活 → boss_limit（即使周期/单局还有额度）');
  // 还原真实计数（同场已用 1 次复活），推进 180s 冷却
  game.ads.checkpointCycleRevives = 1;
  game.ads.runRevives = 1;
  game.ads.lastRequestAt = nowMs;
  setNow(nowMs + CONFIG.ads.cooldownMs + 1);
  const eligAfterCd = game.getReviveEligibility();
  assert.equal(eligAfterCd.ok, false);
  assert.equal(eligAfterCd.reason, 'checkpoint_limit', '冷却结束后仍被本周期复活配额拒绝');

  // 但同一场仍可用守护余火（仅受余火与冷却限制）
  const dpElig = game.getDropProtectEligibility();
  assert.equal(dpElig.ok, true, 'Boss 战复活次数用尽后，drop_protect 仍可用（不占 revive 配额）');
  assert.equal(game.beginAdRequest('drop_protect').ok, true);
  assert.equal(game.returnToCheckpointWithDropProtect(), true);
  // 守护成功：回祭坛满状态；Boss 重置；revive 计数不变；bossReviveUsed 归零；冷却时间戳保留
  assert.equal(game.state, 'playing');
  assert.equal(game.bossActive, false, '守护余火回祭坛后退出 Boss 战');
  assert.equal(boss.hp, 380, 'Boss 重置满血');
  assert.equal(boss.phase, 1);
  assert.equal(boss.dead, false);
  assert.equal(boss.encounterActive, false);
  assert.equal(p.x, CONFIG.world.checkpoints[0].spawnX);
  assert.equal(p.hp, p.maxHp);
  assert.equal(p.stamina, p.maxStamina);
  assert.equal(p.flasks, p.maxFlasks);
  assert.equal(game.progress.souls, 20, '本次携带余火全额返还');
  assert.equal(game.progress.corpse, null, '不产生新余火堆（旧堆为 null）');
  assert.equal(game.progress.stats.adDropProtects, 1);
  assert.equal(game.ads.runRevives, 1, 'revive 单局计数不变');
  assert.equal(game.ads.checkpointCycleRevives, 1, 'revive 周期计数不变');
  assert.equal(game.ads.bossReviveUsed, 0);
  assert.equal(game.ads.lastRequestAt, nowMs, '请求时间戳保留（drop_protect 冷却未被清除）');
});

test('6.4 频次：同周期第二次被 checkpoint_limit；rest 后周期清零但 runRevives 保留；单局 2 次后 run_limit；drop_protect 不占 revive 配额', () => {
  setNow(1000000);
  const { game } = newGame();
  const p = game.player;
  const second = CONFIG.ads.cooldownMs;

  // 第 1 次死亡 → 复活成功
  game.progress.souls = 10;
  dieInNormalBattle(game, { x: 300 });
  assert.equal(game.getReviveEligibility().ok, true);
  assert.equal(game.beginAdRequest('revive').ok, true);
  assert.equal(game.reviveFromDeath(), true);
  assert.equal(game.ads.runRevives, 1);
  assert.equal(game.ads.checkpointCycleRevives, 1);

  // 同周期再次死亡：即使冷却也过了也先被周期拒绝
  killPlayer(game);
  const elig2 = game.getReviveEligibility();
  assert.equal(elig2.ok, false);
  assert.equal(elig2.reason, 'checkpoint_limit', '同一检查点周期第 2 次复活被拒绝');

  // 放弃回祭坛：余火堆保留、配额不被扣/不变
  const corpseAfterDeath = JSON.parse(JSON.stringify(game.progress.corpse));
  game.returnToCheckpoint('give_up');
  assert.deepEqual(game.progress.corpse, corpseAfterDeath, '放弃回祭坛不清除余火堆');
  assert.equal(game.ads.runRevives, 1, '放弃不扣/不改 runRevives');
  assert.equal(game.ads.checkpointCycleRevives, 1, '放弃不清零周期计数');
  assert.equal(game.progress.souls, 0);
  assert.equal(p.x, CONFIG.world.checkpoints[0].spawnX);

  // 祭坛休息：仅周期清零，runRevives 保留；冷却边界 now - lastRequestAt == 180000 可请求
  setNow(nowMs + second);
  game.restAtCheckpoint(1);
  assert.equal(game.ads.checkpointCycleRevives, 0, '休息清零 checkpointCycleRevives');
  assert.equal(game.ads.runRevives, 1, '休息保留 runRevives');
  assert.equal(game.progress.checkpointIndex, 1);
  assert.equal(p.x, CONFIG.world.checkpoints[1].spawnX);

  // 第 2 次复活（恰好 180000ms，边界允许）
  p.x = 900; game._updateZone(true, false); game.progress.souls = 15;
  killPlayer(game);
  const elig3 = game.getReviveEligibility();
  assert.equal(elig3.ok, true, 'now − lastRequestAt == 180000ms 即可请求');
  assert.equal(game.beginAdRequest('revive').ok, true);
  assert.equal(game.reviveFromDeath(), true);
  assert.equal(game.ads.runRevives, 2);
  assert.equal(game.ads.checkpointCycleRevives, 1);

  // 同周期第 3 次死亡：被周期限制
  killPlayer(game);
  assert.equal(game.getReviveEligibility().reason, 'checkpoint_limit');
  game.returnToCheckpoint('give_up');

  // 休息重置周期 + 推进 180s（此时单局已用 2 次）
  setNow(nowMs + second);
  game.restAtCheckpoint(1);
  assert.equal(game.ads.runRevives, 2);
  assert.equal(game.ads.checkpointCycleRevives, 0);
  game.progress.souls = 15;
  p.x = 900; game._updateZone(true, false);
  killPlayer(game);
  const elig4 = game.getReviveEligibility();
  assert.equal(elig4.ok, false);
  assert.equal(elig4.reason, 'run_limit', '单局（旅程）成功复活 2 次后第 3 次被 run_limit 拒绝');
  assert.equal(game.pendingDeath.carriedSouls, 15);

  // 改看守护余火：不占 revive 配额，仍可成功
  const dp = game.getDropProtectEligibility();
  assert.equal(dp.ok, true, 'run_limit 下仍可用 drop_protect');
  assert.equal(game.beginAdRequest('drop_protect').ok, true);
  assert.equal(game.returnToCheckpointWithDropProtect(), true);
  assert.equal(game.progress.souls, 15, '守护余火全额返还');
  assert.equal(game.progress.stats.adDropProtects, 1);
  assert.equal(game.ads.runRevives, 2, 'drop_protect 不增加 runRevives');
  assert.equal(game.ads.checkpointCycleRevives, 0, 'drop_protect 不增加 checkpointCycleRevives');
  assert.equal(game.ads.bossReviveUsed, 0);
  assert.equal(p.x, CONFIG.world.checkpoints[1].spawnX);
  assert.equal(p.hp, p.maxHp);
  assert.equal(p.stamina, p.maxStamina);
  assert.equal(p.flasks, p.maxFlasks);
});

test('6.5 失败/取消只消耗 180s 冷却、不扣次数/资源；no_souls 的守护请求不写冷却；冷却边界 179999ms → remainingMs=1', () => {
  setNow(1000000);
  const { game } = newGame();
  const p = game.player;
  game.progress.souls = 33;
  dieInNormalBattle(game, { x: 300 });
  const corpse = JSON.parse(JSON.stringify(game.progress.corpse));
  assert.equal(game.getReviveEligibility().ok, true);

  // UI 点击广告：记录请求时间戳（之后模拟广告加载失败/用户取消，不调用 reviveFromDeath）
  assert.equal(game.beginAdRequest('revive').ok, true);
  assert.equal(game.ads.lastRequestAt, nowMs);
  const elig = game.getReviveEligibility();
  assert.equal(elig.ok, false);
  assert.equal(elig.reason, 'cooldown');
  assert.equal(elig.remainingMs, 180000, '请求后立即进入 180s 冷却');
  // 失败/取消：仍死亡、余火/尸体/计数/资源不变
  assert.equal(game.state, 'dead');
  assert.equal(p.state, 'dead');
  assert.ok(game.pendingDeath, 'pendingDeath 保留，可重试或回祭坛');
  assert.equal(game.progress.stats.adRevives, 0);
  assert.deepEqual(game.ads, { lastRequestAt: nowMs, runRevives: 0, checkpointCycleRevives: 0, bossReviveUsed: 0 });
  assert.equal(game.progress.souls, 0);
  assert.deepEqual(game.progress.corpse, corpse);

  const T0 = nowMs;
  setNow(T0 + 1000);
  let e = game.getReviveEligibility();
  assert.equal(e.reason, 'cooldown');
  assert.equal(e.remainingMs, 179000);
  setNow(T0 + 179999);
  e = game.getReviveEligibility();
  assert.equal(e.ok, false);
  assert.equal(e.reason, 'cooldown');
  assert.equal(e.remainingMs, 1, '180000ms 前 1ms 仍冷却');
  setNow(T0 + 180000); // 距请求恰好 180000ms
  e = game.getReviveEligibility();
  assert.equal(e.ok, true, '冷却结束（≥180000ms）后可重新请求');
  assert.equal(game.beginAdRequest('revive').ok, true);
  assert.equal(game.reviveFromDeath(), true);
  assert.equal(game.ads.runRevives, 1, '失败/取消没有预扣次数，成功后才 +1');
  assert.equal(game.ads.checkpointCycleRevives, 1);
  assert.equal(game.progress.stats.adRevives, 1);

  // --- no_souls 的守护请求被拒时不写冷却
  setNow(2000000);
  const h2 = newGame();
  const g2 = h2.game;
  const p2 = g2.player;
  killPlayer(g2); // 携带 0 余火
  assert.equal(g2.pendingDeath.carriedSouls, 0);
  const dp0 = g2.getDropProtectEligibility();
  assert.equal(dp0.ok, false);
  assert.equal(dp0.reason, 'no_souls');
  const reqDp = g2.beginAdRequest('drop_protect');
  assert.equal(reqDp.ok, false);
  assert.equal(reqDp.reason, 'no_souls');
  assert.equal(g2.ads.lastRequestAt, 0, '被拒绝的请求不写 lastRequestAt（不进入冷却）');
  assert.equal(g2.getDropProtectEligibility().ok, false);
  assert.equal(g2.returnToCheckpointWithDropProtect(), false, '携带 0 余火时守护结算返回 false');
  // 复活请求仍可用
  assert.equal(g2.getReviveEligibility().ok, true);
  assert.equal(g2.beginAdRequest('revive').ok, true);
  assert.equal(g2.ads.lastRequestAt, nowMs);
  assert.equal(g2.reviveFromDeath(), true);
  assert.equal(p2.hp, Math.ceil(p2.maxHp * 0.5));
});

test('6.6 AdPolicy 纯逻辑：权威顺序 周期→Boss→单局→冷却；180000ms 边界；drop_protect 仅看余火与冷却；计数函数', () => {
  const T = 5000000;
  const policy = new AV.AdPolicy({ cooldownMs: CONFIG.ads.cooldownMs, limits: CONFIG.ads.limits, now: () => T });
  assert.equal(policy.limits.perCheckpoint, 1);
  assert.equal(policy.limits.perBoss, 1);
  assert.equal(policy.limits.perRun, 2);

  const base = { lastRequestAt: 0, runRevives: 0, checkpointCycleRevives: 0, bossReviveUsed: 0 };
  const st = (over) => Object.assign({}, base, over || {});

  // 冷却边界
  let r = policy.canRequest('revive', st({ lastRequestAt: T - 179999 }), { bossActive: false });
  assert.equal(r.ok, false); assert.equal(r.reason, 'cooldown'); assert.equal(r.remainingMs, 1);
  r = policy.canRequest('revive', st({ lastRequestAt: T - 180000 }), { bossActive: false });
  assert.equal(r.ok, true);
  assert.equal(r.remainingMs, 0);

  // 权威顺序：周期 → Boss → 单局 → 冷却（全部不满足时命中最靠前者）
  const allBad = { lastRequestAt: T - 179999, runRevives: 2, checkpointCycleRevives: 1, bossReviveUsed: 1 };
  r = policy.canRequest('revive', st(allBad), { bossActive: true });
  assert.equal(r.reason, 'checkpoint_limit');
  r = policy.canRequest('revive', st(Object.assign({}, allBad, { checkpointCycleRevives: 0 })), { bossActive: true });
  assert.equal(r.reason, 'boss_limit');
  r = policy.canRequest('revive', st(Object.assign({}, allBad, { checkpointCycleRevives: 0, bossReviveUsed: 0 })), { bossActive: true });
  assert.equal(r.reason, 'run_limit');
  r = policy.canRequest('revive', st(Object.assign({}, allBad, { checkpointCycleRevives: 0, bossReviveUsed: 0, runRevives: 1 })), { bossActive: true });
  assert.equal(r.reason, 'cooldown');
  assert.equal(r.remainingMs, 1);

  // Boss 配额独立：周期/单局都还有额度，但本场 Boss 已用 → boss_limit（即使冷却已过）
  r = policy.canRequest('revive', st({ bossReviveUsed: 1, lastRequestAt: 0 }), { bossActive: true });
  assert.equal(r.ok, false); assert.equal(r.reason, 'boss_limit');
  // 非 Boss 战同一份计数不触发 boss_limit
  r = policy.canRequest('revive', st({ bossReviveUsed: 1, lastRequestAt: 0 }), { bossActive: false });
  assert.equal(r.ok, true);

  // drop_protect：仅“有余火”与冷却；忽略 revive 配额
  const quotasFull = st({ lastRequestAt: T - 179999, runRevives: 2, checkpointCycleRevives: 1, bossReviveUsed: 1 });
  r = policy.canRequest('drop_protect', quotasFull, { bossActive: true, carriedSouls: 0 });
  assert.equal(r.reason, 'no_souls');
  r = policy.canRequest('drop_protect', quotasFull, { bossActive: true, carriedSouls: 10 });
  assert.equal(r.reason, 'cooldown');
  r = policy.canRequest('drop_protect', Object.assign({}, quotasFull, { lastRequestAt: T - 180000 }), { bossActive: true, carriedSouls: 10 });
  assert.equal(r.ok, true, 'drop_protect 不受周期/Boss/单局配额限制');

  // beginRequest：成功才写 lastRequestAt；失败不动
  const ads = st({ lastRequestAt: T - 180000 });
  let begin = policy.beginRequest('revive', ads, { bossActive: false });
  assert.equal(begin.ok, true);
  assert.equal(ads.lastRequestAt, T);
  assert.equal(begin.requestAt, T);
  // 冷却中再次 beginRequest：失败且不刷新时间戳
  const before = ads.lastRequestAt;
  begin = policy.beginRequest('revive', ads, { bossActive: false });
  assert.equal(begin.ok, false);
  assert.equal(begin.reason, 'cooldown');
  assert.equal(ads.lastRequestAt, before);

  // applyReviveSuccess / applyDropProtectSuccess
  const a1 = st();
  policy.applyReviveSuccess(a1, { bossActive: false });
  assert.deepEqual(a1, { lastRequestAt: 0, runRevives: 1, checkpointCycleRevives: 1, bossReviveUsed: 0 });
  policy.applyReviveSuccess(a1, { bossActive: true });
  assert.deepEqual(a1, { lastRequestAt: 0, runRevives: 2, checkpointCycleRevives: 2, bossReviveUsed: 1 });
  const a2 = st({ lastRequestAt: 123 });
  const out = policy.applyDropProtectSuccess(a2);
  assert.equal(out, a2);
  assert.deepEqual(a2, { lastRequestAt: 123, runRevives: 0, checkpointCycleRevives: 0, bossReviveUsed: 0 }, '守护余火不占 revive 配额');
});

test('6.7 ReviveFSM + AdPolicy + Game 协作（UI 编排逻辑）：成功复活路径与广告失败→回祭坛路径', () => {
  setNow(1000000);
  const S = AV.REVIVE_STATES;

  // --- 路径 A：ALIVE →(death) OFFER_REVIVE → AD_PLAYING → REVIVE → ALIVE
  {
    const { game } = newGame();
    const fsm = new AV.ReviveFSM();
    assert.equal(fsm.state, S.ALIVE);
    game.on('death', (payload) => { fsm.die(payload.pendingDeath); });
    dieInNormalBattle(game, { x: 300, souls: 25 });
    assert.equal(fsm.state, S.OFFER_REVIVE, '死亡事件驱动 FSM 进入 OFFER_REVIVE');
    assert.equal(fsm.context.offer.x, game.pendingDeath.x);

    const elig = game.getReviveEligibility();
    assert.equal(elig.ok, true);
    assert.equal(game.beginAdRequest('revive').ok, true);
    assert.equal(fsm.beginAd('revive'), S.AD_PLAYING);
    // 广告成功回调
    assert.equal(fsm.adSuccess({ placement: 'revive' }), S.REVIVE);
    assert.equal(game.reviveFromDeath(), true);
    assert.equal(fsm.respawnComplete(), S.ALIVE);
    assert.equal(game.state, 'playing');
    assert.equal(game.progress.stats.adRevives, 1);
    assert.equal(fsm.context.ad, null);
    assert.equal(fsm.context.result, null);
    assert.deepEqual(fsm.history.map((h) => h.event), ['die', 'offer', 'beginAd', 'adSuccess', 'respawnComplete']);
  }

  // --- 路径 B：广告失败 → 保留 OFFER_REVIVE → 放弃并回祭坛（冷却仍被消耗，不扣次数/资源）
  {
    setNow(1000000);
    const { game } = newGame();
    const fsm = new AV.ReviveFSM();
    game.on('death', (payload) => { fsm.die(payload.pendingDeath); });
    game.progress.souls = 10;
    dieInNormalBattle(game, { x: 300 });
    assert.equal(fsm.state, S.OFFER_REVIVE);
    const corpse = JSON.parse(JSON.stringify(game.progress.corpse));
    assert.equal(game.beginAdRequest('revive').ok, true);
    assert.equal(fsm.beginAd('revive'), S.AD_PLAYING);
    assert.equal(fsm.adFail({ code: 'SIMULATED_FAIL' }), S.OFFER_REVIVE, '失败回到 OFFER_REVIVE 保留 offer');
    assert.equal(fsm.context.error.kind, 'fail');
    // 失败后：Game 仍在死亡页，计数/资源未动，但冷却已写入
    assert.equal(game.state, 'dead');
    assert.ok(game.pendingDeath);
    assert.equal(game.progress.stats.adRevives, 0);
    assert.deepEqual(game.progress.corpse, corpse);
    assert.equal(game.progress.souls, 0);
    assert.deepEqual(game.ads, { lastRequestAt: nowMs, runRevives: 0, checkpointCycleRevives: 0, bossReviveUsed: 0 });
    const afterFail = game.getReviveEligibility();
    assert.equal(afterFail.ok, false);
    assert.equal(afterFail.reason, 'cooldown');

    // 选择回祭坛
    assert.equal(fsm.chooseCheckpoint({ via: 'button' }), S.CHECKPOINT);
    game.returnToCheckpoint('give_up');
    assert.equal(fsm.respawnComplete(), S.ALIVE);
    assert.equal(game.state, 'playing');
    assert.equal(game.pendingDeath, null);
    assert.deepEqual(game.progress.corpse, corpse, '放弃回祭坛保留新余火堆');
    assert.equal(game.ads.lastRequestAt, nowMs, '放弃回祭坛不清除广告冷却');
    assert.equal(game.ads.runRevives, 0);
    assert.equal(game.ads.checkpointCycleRevives, 0);
    assert.deepEqual(fsm.history.map((h) => h.event), ['die', 'offer', 'beginAd', 'adFail', 'chooseCheckpoint', 'respawnComplete']);
  }
});

test('6.8 Boss 在 roar 转场中玩家死亡 → 广告复活：转场被正确收尾（phase=2、AI 不卡死）、Boss 保留血量、Boss 战继续', () => {
  setNow(1000000);
  const { game } = newGame();
  const p = game.player;
  p.x = 1320; p.facing = 1;
  const boss = enterBossArena(game, 1320);
  boss.hp = 195;
  game.resolvePlayerMelee({
    source: 'test', baseDamage: 10, shape: 'front', reach: 2000, poise: 0, knockback: 0,
    hitstun: 0.2, fromX: p.x
  });
  stepUntil(game, () => boss.state === 'roar', 300, 'Boss 进入 roar 转场');
  assert.equal(boss.state, 'roar');
  assert.equal(boss.phase, 1);

  // 转场中玩家死亡（真实致死路径）
  game.progress.souls = 5;
  const dead = killPlayer(game, boss);
  assert.equal(dead.outcome, 'dead');
  assert.equal(game.pendingDeath.bossActive, true);
  assert.equal(boss.state, 'roar', '玩家死亡瞬间 Boss 仍在转场中');
  assert.equal(game.progress.corpse.souls, 5);

  // 广告复活
  assert.equal(game.getReviveEligibility().ok, true);
  assert.equal(game.beginAdRequest('revive').ok, true);
  assert.equal(game.reviveFromDeath(), true);
  assert.equal(game.state, 'playing');
  assert.equal(game.bossActive, true, '复活后仍在 Boss 战');
  assert.equal(p.x, 1320, '复活位置为死亡处（在 Boss 场地 [1308,1570] 内）');
  assert.equal(p.hp, 50);
  // 转场被收尾为二阶段：不滞留在 roar，AI 同步完成 onRoarFinished 并短暂停手
  assert.equal(boss.state, 'idle', '复活后不应滞留在 roar 状态');
  assert.equal(boss.phase, 2, 'roar 转场中死亡→复活应直接完成二阶段转场');
  assert.equal(boss.ai.getState().phase, 2);
  assert.equal(boss.ai.getState().roarDone, true);
  assert.equal(boss.ai.getState().busyReason, 'stagger');
  assert.ok(boss.hp <= 190 && boss.hp > 0, 'Boss 保留当前血量：' + boss.hp);
  assert.equal(boss.attack, null);
  assert.equal(game.progress.souls, 5);
  assert.equal(game.progress.stats.adRevives, 1);
  assert.deepEqual(game.ads, {
    lastRequestAt: nowMs, runRevives: 1, checkpointCycleRevives: 1, bossReviveUsed: 1
  });

  // Boss 不停摆：停手结束后能继续出招（真实 BossAI）
  stepUntil(game, () => !!boss.attack, 500, '复活后 Boss 恢复出招');
  assert.ok(boss.attack && boss.attack.id, 'Boss 应恢复攻击，不卡死');
  assert.equal(boss.phase, 2);
  assert.equal(game.progress.bossDefeated, false);
});

/* ================================================================== *
 * 7. 无广告通关回归（对应任务卡第 7 项）
 * ================================================================== */

test('7.1 无广告通关回归：sim-playthrough.run() → victory=true、adRevives=0、4 个技能全解锁、bossDefeated=true', () => {
  const result = simPlaythrough.run({ maxSim: 900 });
  const progress = result.game.progress;
  assert.equal(result.victory, true, '无广告 Bot 应通关');
  assert.equal(progress.bossDefeated, true, 'bossDefeated=true');
  assert.equal(progress.stats.adRevives, 0, '全程未使用广告复活');
  assert.equal(progress.stats.adDropProtects, 0, '全程未使用守护余火');
  assert.equal(progress.ngPlus, 0);
  assert.equal(progress.stats.deaths, 0, '模拟通关过程 0 死亡');
  assert.deepEqual(Array.from(progress.unlockedSkills).sort(),
    ['ember_slash', 'finale', 'shadow_raid', 'skyfall'], '4 个主动技能全部解锁');
  assert.equal(progress.achievements.boss_slayer, true);
  assert.equal(progress.eliteDefeated, true);
  assert.deepEqual(result.restDone, [1, 2], '在 CP2、CP3 各休息一次');
  const boss = result.game.enemies.getBoss();
  assert.equal(boss.dead, true);
  assert.equal(boss.maxHp, 380);
  assert.equal(boss.phase, 2);
  assert.ok(result.steps < 900 * 60, '模拟步数合理');
  // 回归脚本确定性：同进程再跑一次结果一致
  const again = simPlaythrough.run({ maxSim: 900 });
  assert.equal(again.victory, true);
  assert.equal(again.steps, result.steps);
  assert.equal(again.game.progress.bossDefeated, true);
  assert.notEqual(again.game, result.game, '两次运行应为独立 Game 实例');
});

/* ================================================================== *
 * 8. 补充边界（任务卡第 8 项）
 * ================================================================== */

test('8.1 饮药：0.5s 读条后回复 40 生命并消耗 1 瓶；满血/无药瓶时按键被拒绝且不消耗', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 1000; // 远离敌人
  assert.equal(p.flasks, CONFIG.player.flasks);
  assert.equal(p.flasks, 3);
  p.hp = 30;

  input.pressVirtual('heal');
  game.update(DT);
  assert.equal(p.state, 'heal');
  // 读条期间尚未生效
  step(game, 10);
  assert.equal(p.state, 'heal');
  assert.equal(p.hp, 30);
  assert.equal(p.flasks, 3);
  stepUntil(game, () => p.state !== 'heal', 120, '饮药结束');
  assert.equal(p.state, 'idle');
  assert.equal(p.hp, 30 + CONFIG.player.flaskHeal);
  assert.equal(p.hp, 70);
  assert.equal(p.flasks, 2);
  assert.equal(game.progress.stats.flasksUsed, 1);

  // 满血拒绝
  p.hp = p.maxHp;
  input.pressVirtual('heal');
  game.update(DT);
  assert.equal(p.state, 'idle');
  assert.equal(p.flasks, 2);
  // 无药瓶拒绝
  p.flasks = 0; p.hp = 10;
  input.pressVirtual('heal');
  game.update(DT);
  assert.equal(p.state, 'idle');
  assert.equal(p.hp, 10);
  assert.equal(p.flasks, 0);
});

test('8.2 玩家受击不清空连击（设计 2.1）；弹反后反击窗口 +50% 伤害且命中后消耗', () => {
  setNow(1000000);
  const { game, input } = newGame();
  const p = game.player;
  p.x = 100; p.facing = 1; game.snapCamera();
  const dummy = addDummy(game, 130);

  // 先命中一次建立连击
  let lastHp = dummy.hp;
  input.pressVirtual('light');
  game.update(DT);
  stepUntil(game, () => dummy.hp < lastHp, 120, '轻击命中');
  const firstDmg = lastHp - dummy.hp;
  assertDamage(firstDmg, 13, 1, '首次轻击');
  assert.equal(game.combo.count, 1);
  while (p.state === 'attack') game.update(DT);

  // 受击：连击数不清空
  clearInvuln(p);
  const hurt = game.enemyStrike(null, { damage: 5, sourceX: 200, parryable: true });
  assert.equal(hurt.outcome, 'hit');
  assert.equal(game.combo.count, 1, '玩家受击不清空连击');
  assert.equal(p.state, 'hitstun');
  stepUntil(game, () => p.state === 'idle', 120, '受击硬直结束');

  // 弹反获得 1.25s 反击窗口（下次伤害 +50%，命中后消耗）
  p.x = 100; p.facing = 1; p.stamina = 50; p.staminaDelay = 999;
  guardUp(game, input, p);
  const pr = game.enemyStrike(null, { damage: 20, sourceX: 200, parryable: true });
  assert.equal(pr.outcome, 'parried');
  assertClose(p.counterTimer, 1.25, 1e-9);
  guardDown(game, input, p);

  p.x = 100; p.facing = 1; p.stamina = 100; p.staminaDelay = 999;
  lastHp = dummy.hp;
  input.clear();
  input.pressVirtual('light');
  game.update(DT);
  stepUntil(game, () => dummy.hp < lastHp, 200, '反击窗口轻击命中');
  const counterDmg = lastHp - dummy.hp;
  assertDamage(counterDmg, 13, 1.5, '反击窗口轻击（13×1.5）');
  assert.equal(p.counterTimer, 0, '命中后消耗反击窗口');
  while (p.state === 'attack') game.update(DT);

  // 下一击（light2）不再享受 +50%
  p.x = 100; p.facing = 1; p.stamina = 100; p.staminaDelay = 999;
  lastHp = dummy.hp;
  input.clear();
  input.pressVirtual('light');
  game.update(DT);
  stepUntil(game, () => dummy.hp < lastHp, 120, '后续轻击命中');
  const nextDmg = lastHp - dummy.hp;
  assertDamage(nextDmg, CONFIG.attacks.light2.damage, 1, '反击窗口消耗后的下一击');
});

test('8.3 淬火：消耗余火 80/130/180、每级最大生命 +8 且当前生命同步增加、伤害 +4%/级、Lv.3 解锁 quench_3；Lv.3 广告复活 HP=62，+余火之心（maxHp 144）复活 HP=72', () => {
  setNow(1000000);
  const { game } = newGame();
  const p = game.player;
  game.progress.souls = 1000;
  p.hp = 50;

  const r1 = game.quench();
  assert.deepEqual(r1, { ok: true, cost: 80, level: 1 });
  assert.equal(p.maxHp, 100 + CONFIG.upgrade.hpPerLevel, '淬火 Lv.1 最大生命 +8');
  assert.equal(p.maxHp, 108);
  assert.equal(p.hp, 58, '上限提升时当前生命同步 +8（不超过新上限）');
  assertClose(p.attackMul, 1 + CONFIG.upgrade.damagePerLevel, 1e-9, 'Lv.1 伤害 +4%');

  const r2 = game.quench();
  assert.deepEqual(r2, { ok: true, cost: 130, level: 2 });
  assert.equal(p.maxHp, 116);
  assert.equal(p.hp, 66);

  const r3 = game.quench();
  assert.deepEqual(r3, { ok: true, cost: 180, level: 3 });
  assert.equal(p.maxHp, 124);
  assert.equal(p.hp, 74);
  assert.equal(game.progress.quenchLevel, 3);
  assert.equal(game.progress.souls, 1000 - 80 - 130 - 180);
  assert.equal(game.progress.stats.quenchCount, 3);
  assert.equal(game.progress.achievements.quench_3, true, 'Lv.3 解锁炉火纯青');
  assertClose(p.attackMul, 1 + 3 * CONFIG.upgrade.damagePerLevel, 1e-9, '伤害倍率随淬火线性 +4%/级');

  // 伤害验证：base 100 × 1.12 = 112（暴击 179.2 → 179）
  p.x = 100; p.facing = 1; game.snapCamera();
  const dummy = addDummy(game, 130);
  const before = dummy.hp;
  game.resolvePlayerMelee({
    source: 'test', baseDamage: 100, shape: 'front', reach: 60, poise: 0, knockback: 0,
    hitstun: 0.2, fromX: p.x
  });
  const amount = before - dummy.hp;
  assert.equal(amount === 112 || amount === 179, true, '淬火 Lv.3 后 base 100 应为 112 或 179，实际 ' + amount);

  // 淬火 Lv.3（无余火之心，maxHp 124）→ 死亡 → 广告复活：HP = ceil(50% × 124) = 62
  dieInNormalBattle(game, { x: 300, souls: 5 });
  assert.equal(game.getReviveEligibility().ok, true);
  assert.equal(game.beginAdRequest('revive').ok, true);
  assert.equal(game.reviveFromDeath(), true);
  assert.equal(p.maxHp, 124, '复活后 maxHp 仍为 124（含淬火 +24）');
  assert.equal(p.hp, Math.ceil(124 * CONFIG.ads.revive.hpRatio), '复活 HP = ceil(50%×124) = 62');
  assert.equal(p.hp, 62);
  assert.equal(p.stamina, p.maxStamina, '复活精力回满');

  // 推进 180s 并回 CP1 祭坛休息（重置检查点周期复活额度并回满到 124）
  setNow(nowMs + CONFIG.ads.cooldownMs);
  game.restAtCheckpoint(0);
  assert.equal(p.maxHp, 124);
  assert.equal(p.hp, 124, '休息回满到当前上限 124（淬火加成保留）');
  assert.equal(game.progress.quenchLevel, 3);

  // 余火之心(+20) 与淬火 Lv.3(+24) 加算：最大生命 144，当前生命同步 +20（124→144），伤害倍率 1.10+0.12=1.22
  game.progress.bossDefeated = true;
  game._checkProgress();
  assert.ok(game.progress.unlockedPassives.includes('ember_heart'));
  assert.equal(p.maxHp, 144, '100 + 余火之心 20 + 淬火 Lv.3×8');
  assert.equal(p.hp, 144, '上限提升时当前生命同步 +20 并封顶');
  assertClose(p.attackMul, 1 + 0.10 + 3 * CONFIG.upgrade.damagePerLevel, 1e-9);
  assertClose(p.attackMul, 1.22, 1e-9);

  // 死亡 → 广告复活：HP = ceil(50% × 144) = 72；maxHp 保持 144
  dieInNormalBattle(game, { x: 300, souls: 5 });
  assert.equal(game.getReviveEligibility().ok, true);
  assert.equal(game.beginAdRequest('revive').ok, true);
  assert.equal(game.reviveFromDeath(), true);
  assert.equal(p.maxHp, 144);
  assert.equal(p.hp, Math.ceil(144 * CONFIG.ads.revive.hpRatio), '复活 HP = ceil(50%×144)=72');
  assert.equal(p.hp, 72);
  assert.equal(p.stamina, p.maxStamina);

  // 回祭坛休息：满状态恢复到新上限（144），淬火/余火之心加成不被重置
  game.restAtCheckpoint(0);
  assert.equal(p.maxHp, 144);
  assert.equal(p.hp, 144);
  assert.equal(game.progress.quenchLevel, 3);
});
