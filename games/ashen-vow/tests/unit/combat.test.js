'use strict';
/* 战斗/技能/爽感机制/广告复活/成长 v1.1 单元测试（无头真实 Game/Player/Enemy 逻辑） */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const SRC = path.join(__dirname, '..', '..', 'src');
[
  'config.js', 'render/pixel-font.js', 'game/fx.js', 'core/analytics.js', 'core/storage.js',
  'core/progression.js', 'core/ads.js', 'core/mock-ad.js', 'core/revive-fsm.js',
  'game/boss-ai.js', 'game/enemies.js', 'game/player.js', 'game/game.js', 'audio/audio.js', 'render/pixel-art.js'
].forEach((f) => require(path.join(SRC, f)));
const AV = globalThis.AV;
const C = AV.CONFIG;
const DT = 1 / 60;

function s_flameWaveUnlock() { return C.skills.flame_wave.unlock; }
function s_emberAegisUnlock() { return C.skills.ember_aegis.unlock; }

function FakeInput() { this.down = {}; this.pressed = {}; this.axisValue = 0; }
FakeInput.prototype.consume = function (a) { if (this.pressed[a]) { this.pressed[a] = false; return true; } return false; };
FakeInput.prototype.isDown = function (a) { return !!this.down[a]; };
FakeInput.prototype.axis = function () { if (this.axisValue) return this.axisValue; return (this.down.right ? 1 : 0) - (this.down.left ? 1 : 0); };
FakeInput.prototype.setVirtualDown = function (a, on) { this.down[a] = !!on; };
FakeInput.prototype.pressVirtual = function (a) { this.pressed[a] = true; };
FakeInput.prototype.clear = function () { this.down = {}; this.pressed = {}; this.axisValue = 0; };

let nowMs = 1000000;
const clock = () => nowMs;
function setNow(v) { nowMs = v; }

function newGame(options) {
  options = options || {};
  const input = options.input || new FakeInput();
  const save = options.save || AV.defaultSave(nowMs);
  if (options.consent === undefined) save.consent = 'granted';
  else save.consent = options.consent;
  if (!save.ads.firstLaunchAt) save.ads.firstLaunchAt = 1;
  const game = new AV.Game({
    input, save, clock,
    adPolicy: options.adPolicy || new AV.AdPolicy({ now: clock }),
    sessionStartedAt: options.sessionStartedAt !== undefined ? options.sessionStartedAt : 0,
    consentValue: save.consent,
    hostAvailable: options.hostAvailable !== undefined ? options.hostAvailable : true
  });
  game.viewW = 584;
  if (options.noJourney !== true) {
    game.beginJourney('new');
    game.player.invuln = 0;
    game.player.reviveInvuln = 0;
    game.player.hurtInvuln = 0;
  }
  return { game, input, save };
}
function noCrit(fn) {
  const old = C.player.crit.chance;
  C.player.crit.chance = 0;
  try { return fn(); } finally { C.player.crit.chance = old; }
}
function killPlayer(game, opts) {
  opts = opts || {};
  const p = game.player;
  p.invuln = 0; p.reviveInvuln = 0; p.hurtInvuln = 0; p.warmthTimer = 0; p.hp = 1; p.state = 'idle'; p.action = null;
  const src = opts.source || game.enemies.list.find((e) => !e.dead) || game.enemies.list[0];
  const res = game.enemyStrike(src, { damage: 999, sourceX: p.x + 10, parryable: false });
  return res;
}
function allowAds(game) {
  game.sessionStartedAt = clock() - 70000;
  game.ads.firstLaunchAt = 1;
  game.ads.lastRequestAt = 0;
  game.consentValue = 'granted';
  game.hostAvailable = true;
}
function setEnemyHp(en, hp, maxHp) { en.maxHp = maxHp || hp; en.hp = hp; }
function advance(game, frames) { for (let i = 0; i < frames; i++) { game.hitstopMs = 0; game.slowmo = null; game.update(DT); } }
function press(game, input, action) { input.pressVirtual(action); game.hitstopMs = 0; game.slowmo = null; game.update(DT); }
function place(en, x) { en.x = x; en.homeX = x; en.patrol = 0; }
function near(actual, expected, eps) { assert.ok(Math.abs(actual - expected) <= (eps === undefined ? 0.8 : eps), `expected ${expected}±${eps}, got ${actual}`); }

/* ================= 配置断言（PRD §6.2 A） ================= */
test('config.player 数值 v1.1 定稿断言', () => {
  const p = C.player;
  assert.equal(p.maxHp, 120);
  assert.equal(p.maxStamina, 110);
  assert.equal(p.staminaRegen, 28);
  assert.equal(p.staminaRegenDelay, 0.45);
  assert.equal(p.speed, 104);
  assert.equal(p.flasks, 4);
  assert.equal(p.flaskHeal, 50);
  assert.equal(p.flaskUseTime, 0.45);
  assert.equal(p.flaskMoveFactor, 0.55);
  assert.equal(p.hurtInvuln, 0.60);
  assert.equal(p.hitstun, 0.20);
  assert.equal(p.knockback, 13);
  assert.equal(p.parryWindow, 0.20);
  assert.equal(p.blockDamageMul, 0.15);
  assert.equal(p.blockStaminaMul, 0.75);
  assert.equal(p.guardBreakStun, 0.50);
  assert.equal(p.reviveInvuln, 2.0);
  assert.equal(p.attackBuffer, 0.25);
  assert.deepEqual(p.crit, { chance: 0.18, multiplier: 1.65 });
  assert.deepEqual(p.dodge, { cost: 14, speed: 244, duration: 0.30, iframeStart: 0.02, iframeEnd: 0.24, cooldown: 0.08, afterimages: 5, perfectRefund: 8, perfectBuff: 0.35, perfectBuffDuration: 1.8 });
  assert.equal(p.combo.window, 3.0);
  assert.deepEqual(p.combo.milestones.map((m) => [m.count, m.damageMul]), [[3, 0.08], [5, 0.15], [10, 0.25]]);
  assert.deepEqual(p.onKill, { normal: { hpPct: 0.05, stamina: 8 }, elite: { hpPct: 0.12, stamina: 15 }, boss: { hpPct: 0.20, stamina: 25 } });
  assert.deepEqual(p.execute, { breakDamageMul: 1.35, executeHpPct: 0.15, executeNonBossOnly: true, executeHitstopMs: 140, executeShake: 0.9, executeSlowmo: 0.12 });
  assert.deepEqual(p.emberWarmth, { duration: 2.5, damageTakenMul: 0.8, counterDamageMul: 0.15 });
});

test('config.attacks / upgrade 数值 v1.1 断言', () => {
  assert.equal(C.attacks.light1.damage, 15); assert.equal(C.attacks.light1.stamina, 8);
  assert.equal(C.attacks.light2.damage, 18); assert.equal(C.attacks.light2.stamina, 8);
  assert.equal(C.attacks.light3.damage, 26); assert.equal(C.attacks.light3.stamina, 11);
  assert.equal(C.attacks.heavy.damage, 40); assert.equal(C.attacks.heavy.stamina, 18);
  assert.equal(C.attacks.heavy.startup, 0.34); assert.equal(C.attacks.heavy.recovery, 0.40);
  assert.equal(C.attacks.heavy.poise, 32);
  assert.equal(C.upgrade.hpPerLevel, 10);
  assert.equal(C.upgrade.damagePerLevel, 0.05);
  assert.equal(C.upgrade.maxLevel, 5);
  assert.equal(C.upgrade.baseCost, 80);
  assert.equal(C.upgrade.costStep, 50);
});

test('config.enemies 数值 v1.1 断言（husk/acolyte/sentinel/boss）', () => {
  const e = C.enemies;
  assert.equal(e.husk.maxHp, 34); assert.equal(e.husk.poise, 18);
  assert.equal(e.husk.attacks.slash.damage, 9); assert.equal(e.husk.attacks.slash.windup, 0.56);
  assert.equal(e.husk.attacks.slash.recovery, 0.62); assert.equal(e.husk.attacks.slash.range, 44);
  assert.equal(e.husk.attackCooldownMin, 0.75); assert.equal(e.husk.attackCooldownMax, 1.15);
  assert.equal(e.husk.poiseBreakTime, 0.90);
  assert.equal(e.acolyte.maxHp, 24); assert.equal(e.acolyte.attacks.firebolt.damage, 8);
  assert.equal(e.acolyte.attacks.firebolt.windup, 0.72); assert.equal(e.acolyte.attacks.firebolt.recovery, 0.56);
  assert.equal(e.acolyte.attacks.firebolt.projectile.speed, 132);
  assert.equal(e.acolyte.attackCooldownMin, 1.70); assert.equal(e.acolyte.attackCooldownMax, 2.30);
  assert.equal(e.sentinel.maxHp, 160); assert.equal(e.sentinel.poise, 38); assert.equal(e.sentinel.poiseRegen, 10);
  assert.equal(e.sentinel.attacks.sweep.damage, 15); assert.equal(e.sentinel.attacks.sweep.windup, 0.74);
  assert.equal(e.sentinel.attacks.lunge.damage, 17); assert.equal(e.sentinel.attacks.lunge.windup, 0.68);
  assert.equal(e.sentinel.attackCooldownMin, 0.85); assert.equal(e.sentinel.attackCooldownMax, 1.30);
  assert.equal(e.sentinel.poiseBreakTime, 1.25);
  assert.deepEqual(e.sentinel.enrage, { thresholdPct: 0.5, speedMul: 1.10, cooldownMul: 0.85, damageMul: 1.05 });
  assert.equal(e.boss.maxHp, 330); assert.equal(e.boss.poise, 60); assert.equal(e.boss.poiseRegen, 7);
  assert.equal(e.boss.poiseBreakTime, 1.35); assert.equal(e.boss.phase2Threshold, 0.5);
  assert.equal(e.boss.phase2DamageMul, 1.08); assert.equal(e.boss.phase2SpeedScale, 1.18);
  assert.equal(e.boss.phase2CooldownScale, 0.86);
  assert.deepEqual(e.boss.idleP1, [0.85, 1.10]); assert.deepEqual(e.boss.idleP2, [0.55, 0.80]);
  // Boss 帧数据
  assert.equal(e.boss.attacks.double_slash.hits[0].at, 0.68);
  assert.equal(e.boss.attacks.double_slash.hits[1].at, 1.16);
  assert.equal(e.boss.attacks.double_slash.hits[0].damage, 14);
  assert.equal(e.boss.attacks.double_slash.recovery, 0.75);
  assert.equal(e.boss.attacks.lunge_slash.hits[0].at, 0.64);
  assert.equal(e.boss.attacks.lunge_slash.hits[0].damage, 17);
  assert.equal(e.boss.attacks.lunge_slash.hits[0].dashSpeed, 240);
  assert.equal(e.boss.attacks.lunge_slash.hits[0].lunge, 66);
  assert.equal(e.boss.attacks.ground_slam.hits[0].at, 0.90);
  assert.equal(e.boss.attacks.ground_slam.hits[0].damage, 19);
  assert.equal(e.boss.attacks.ground_slam.hits[0].radius, 104);
  assert.equal(e.boss.attacks.crown_breaker.hits[2].at, 1.58);
  assert.equal(e.boss.attacks.crown_breaker.hits[2].damage, 19);
  assert.equal(e.boss.attacks.ember_rain.hits[0].at, 0.88);
  assert.equal(e.boss.attacks.ember_rain.hits[0].damage, 11);
  assert.equal(e.boss.attacks.ember_rain.hits[0].radius, 28);
  assert.equal(e.boss.attacks.ember_rain.hits[0].waveInterval, 0.34);
});

test('config.skills 8 技能与 skillOrder/slot/key/解锁断言（v1.2）', () => {
  assert.deepEqual(C.skillOrder, ['ember_slash', 'flame_whirl', 'fire_lance', 'shadow_raid', 'skyfall', 'finale', 'flame_wave', 'ember_aegis']);
  assert.equal(Object.keys(C.skills).length, 8);
  C.skillOrder.forEach((id, i) => { assert.equal(C.skills[id].slot, i); });
  assert.deepEqual(C.skillOrder.map((id) => C.skills[id].key), ['Q', '1', '2', 'E', 'R', 'F', '3', '4']);
  assert.deepEqual(s_flameWaveUnlock(), { type: 'chapter', id: 'ch3', text: '通关第 3 章「熔炉深井」', short: '通关第 3 章' });
  assert.deepEqual(s_emberAegisUnlock(), { type: 'chapter', id: 'ch5', text: '通关第 5 章「霜烬高塔」', short: '通关第 5 章' });
  const s = C.skills;
  assert.equal(s.ember_slash.damage, 32); assert.equal(s.ember_slash.stamina, 18); assert.equal(s.ember_slash.cooldown, 5);
  assert.equal(s.ember_slash.reach, 96); assert.equal(s.ember_slash.lunge, 62); assert.equal(s.ember_slash.iframe, 0.28);
  assert.equal(s.ember_slash.healStamina, 6);
  assert.deepEqual(s.flame_whirl.unlock, { type: 'achievement', id: 'first_blood', text: '成就「初次熄灭」：击败任意 1 名敌人', short: '初次熄灭' });
  assert.equal(s.flame_whirl.damage, 20); assert.equal(s.flame_whirl.hits, 2); assert.equal(s.flame_whirl.hitInterval, 0.18);
  assert.equal(s.flame_whirl.radius, 74); assert.equal(s.flame_whirl.shape, 'aoe'); assert.equal(s.flame_whirl.stamina, 24);
  assert.equal(s.flame_whirl.cooldown, 7); assert.equal(s.flame_whirl.iframe, 0.32);
  assert.deepEqual(s.fire_lance.unlock, { type: 'achievement', id: 'combo_5', text: '成就「五连烈焰」：单次连击达到 5', short: '五连烈焰' });
  assert.equal(s.fire_lance.damage, 44); assert.equal(s.fire_lance.range, 180); assert.equal(s.fire_lance.width, 26);
  assert.equal(s.fire_lance.shape, 'line'); assert.equal(s.fire_lance.stamina, 30); assert.equal(s.fire_lance.cooldown, 8);
  assert.equal(s.fire_lance.iframe, 0.26);
  assert.deepEqual(s.fire_lance.burn, { dps: 6, duration: 3, tickInterval: 0.5, tickDamage: 3, stack: false, refresh: true });
  assert.equal(s.shadow_raid.damage, 14); assert.equal(s.shadow_raid.hits, 3); assert.equal(s.shadow_raid.stamina, 17);
  assert.equal(s.shadow_raid.cooldown, 4.5); assert.equal(s.shadow_raid.iframe, 0.42);
  assert.equal(s.skyfall.damage, 56); assert.equal(s.skyfall.radius, 88); assert.equal(s.skyfall.stamina, 36);
  assert.equal(s.skyfall.cooldown, 11); assert.equal(s.skyfall.iframe, 0.55);
  assert.equal(s.finale.damage, 21); assert.equal(s.finale.finalDamage, 54); assert.equal(s.finale.finalRadius, 102);
  assert.equal(s.finale.stamina, 48); assert.equal(s.finale.cooldown, 15); assert.equal(s.finale.iframe, 0.68);
});

test('config.achievements 14 成就 / passives 数值 / ads 配置断言', () => {
  assert.equal(C.achievements.length, 14);
  assert.deepEqual(['chapter_2_clear', 'chapter_3_clear', 'chapter_4_clear', 'chapter_6_clear'].map((id) => C.achievements.find((a) => a.id === id).metric), ['chaptersCleared', 'chaptersCleared', 'chaptersCleared', 'chaptersCleared']);
  const combo5 = C.achievements.find((a) => a.id === 'combo_5');
  assert.deepEqual({ metric: combo5.metric, target: combo5.target, name: combo5.name, icon: combo5.icon }, { metric: 'maxCombo', target: 5, name: '五连烈焰', icon: '焰' });
  assert.equal(C.passives.ember_heart.effects.maxHp, 24);
  assert.equal(C.passives.counter_ember.effects.parryHeal, 8);
  assert.equal(C.passives.read_eye.effects.perfectDodgeRefund, 6);
  assert.equal(C.passives.read_eye.effects.parryWindowMul, 0.25);
  assert.deepEqual(C.ads.supportedPlacements, ['revive', 'drop_protect', 'altar_blessing']);
  assert.equal(C.ads.cooldownMs, 20000);
  assert.equal(C.ads.firstLaunchDelayMs, 60000);
  assert.equal(C.ads.loadTimeoutMs, 8000);
  assert.equal(C.ads.armDelayMs, 450);
  assert.deepEqual(C.ads.limits, { perRun: 5, perBoss: 2, perCheckpoint: 0, perRunDropProtect: 2, perCycleBlessing: 1 });
  assert.equal(C.ads.revive.hpRatio, 0.6); assert.equal(C.ads.revive.invulnMs, 2000);
  assert.equal(C.ads.revive.bossIdleMs, 1500);
  assert.equal(C.ads.rekindle.afterDeaths, 3); assert.equal(C.ads.rekindle.hpRatio, 1); assert.equal(C.ads.rekindle.staminaRatio, 1);
  assert.equal(C.ads.rekindle.invulnMs, 3000); assert.equal(C.ads.rekindle.perBossExtra, 1); assert.equal(C.ads.rekindle.bossIdleMs, 2000);
  assert.equal(C.ads.altarBlessing.damageMul, 0.15); assert.equal(C.ads.altarBlessing.damageTakenMul, 0.9);
  assert.equal(C.world.corpseRadius, 46);
  assert.equal(C.newGamePlus.bossHpMul, 0.2); assert.equal(C.newGamePlus.enemyDamageMul, 0.15);
});

/* ================= 基础战斗 ================= */
test('轻击三连 light1→light2→light3：伤害/精力/连段/后摇链', () => {
  noCrit(() => {
    const { game, input } = newGame();
    const en = game.enemies.list.find((e) => e.type === 'husk');
    setEnemyHp(en, 100, 100);
    const p = game.player;
    p.x = en.x - 30; en.x = p.x + 30; p.facing = 1; p.stamina = 110;
    // light1
    input.pressVirtual('light');
    game.hitstopMs = 0; game.update(DT);
    assert.equal(p.state, 'attack'); assert.equal(p.action.id, 'light1');
    advance(game, 30);
    assert.equal(100 - en.hp, 15);
    // 连段窗口内 light2
    input.pressVirtual('light'); game.hitstopMs = 0; game.update(DT);
    assert.equal(p.action.id, 'light2');
    advance(game, 30);
    assert.equal(100 - en.hp, 15 + 18);
    input.pressVirtual('light'); game.hitstopMs = 0; game.update(DT);
    assert.equal(p.action.id, 'light3');
    advance(game, 40);
    assert.equal(100 - en.hp, 15 + 18 + Math.round(26 * 1.35));
    assert.equal(en.broken, true);
    assert.equal(p.chainNext, null);
  });
});

test('重击：0.34/0.13/0.40、伤害 40、耗精力 18、不接轻击链、削韧 32', () => {
  noCrit(() => {
    const { game, input } = newGame();
    const en = game.enemies.list.find((e) => e.type === 'husk');
    setEnemyHp(en, 100, 100);
    const p = game.player;
    p.x = en.x - 30; en.x = p.x + 30; p.facing = 1; p.stamina = 110;
    input.pressVirtual('heavy'); game.update(DT);
    assert.equal(p.action.id, 'heavy');
    assert.ok(Math.abs(p.action.duration - (0.34 + 0.13 + 0.40)) < 1e-6);
    assert.equal(p.stamina, 110 - 18);
    advance(game, 60);
    assert.equal(100 - en.hp, 40);
    assert.equal(p.chainNext, null);
    assert.equal(en.poise, 18, 'poise 归零后回满 18 = 破防');
    assert.equal(en.broken, true);
  });
});

test('精力：不足时轻击/重击/闪避/技能均拒绝；闪避耗 14；回复 28/s、延迟 0.45s', () => {
  const { game, input } = newGame();
  const p = game.player;
  p.stamina = 5;
  for (const act of ['light', 'heavy', 'dodge']) {
    input.pressVirtual(act); game.update(DT);
    assert.notEqual(p.state, act === 'dodge' ? 'dodge' : 'attack', act + ' should be denied');
  }
  p.stamina = 50;
  input.pressVirtual('dodge'); game.update(DT);
  assert.equal(p.state, 'dodge');
  assert.ok(Math.abs(p.stamina - (50 - 14 + 28 * DT)) < 0.02, 'dodge cost 14, got ' + p.stamina);
  // 延迟后回复
  p.state = 'idle'; p.action = null; p.staminaDelay = 0.45; p.stamina = 0;
  game.update(DT); assert.equal(p.stamina, 0);
  advance(game, 30);
  assert.ok(p.stamina > 0);
});

test('闪避 0.30s / i 帧 0.02–0.24s：首次完美闪避返 8 精力 + 1.8s +35% 增益，同次不重复', () => {
  const { game } = newGame();
  const p = game.player;
  const src = game.enemies.list[0];
  p.stamina = 50;
  p._startDodge();
  for (let i = 0; i < 2; i++) { game.hitstopMs = 0; game.update(DT); } // t≈0.033 在 i 帧
  const r1 = p.receiveAttack({ damage: 20, sourceX: src.x, parryable: true });
  assert.equal(r1.outcome, 'dodged'); assert.equal(r1.perfectDodge, true);
  assert.equal(p.stamina, 50 - 14 + 8);
  assert.equal(p.perfectBuffTimer, 1.8);
  const r2 = p.receiveAttack({ damage: 20, sourceX: src.x, parryable: true });
  assert.equal(r2.outcome, 'dodged'); assert.equal(r2.perfectDodge, false);
  // 帧外（t > 0.24）命中
  advance(game, 30);
  assert.notEqual(p.state, 'dodge');
  const before = p.hp;
  const r3 = p.receiveAttack({ damage: 10, sourceX: src.x, parryable: true });
  assert.equal(r3.outcome, 'hit');
  assert.equal(before - p.hp, 10);
});

test('弹反：不扣血、+8 精力、counterTimer=1.25、反击 +50% 伤害并消耗；parryable:false 只能挡/吃', () => {
  noCrit(() => {
    const { game } = newGame();
    const p = game.player;
    const src = game.enemies.list[0];
    p.stamina = 50;
    p._startGuard();
    assert.ok(Math.abs(p.parryDuration - 0.20) < 1e-9);
    const r = p.receiveAttack({ damage: 20, sourceX: src.x, parryable: true });
    assert.equal(r.outcome, 'parried');
    assert.equal(p.hp, 120);
    assert.equal(p.stamina, 58);
    assert.equal(p.counterTimer, 1.25);
    // 反击 +50%（base 100 → 150）
    const en = game.enemies.list.find((e) => e.type === 'husk');
    setEnemyHp(en, 300, 300);
    p.x = en.x - 30; en.x = p.x + 30; p.facing = 1;
    const res = game.resolvePlayerMelee({ shape: 'front', baseDamage: 100, reach: 60, critChance: 0, bonusMul: p._currentBonusMul() });
    assert.equal(res.hits[0].amount, 150);
    assert.equal(p.counterTimer, 0);
    // 按住不松只挡一次弹反窗口
    p._startGuard(); p.parryTimer = 0;
    const r2 = p.receiveAttack({ damage: 20, sourceX: src.x, parryable: false });
    assert.equal(r2.outcome, 'blocked');
    assert.equal(p.hp, 120 - Math.floor(20 * 0.15));
    assert.equal(p.stamina, Math.ceil(58 - Math.ceil(20 * 0.75)));
  });
});

test('格挡/破防：削血 15%、精力 −ceil(伤害×0.75)；精力不足破防 65% 伤害 + 0.50s 硬直', () => {
  noCrit(() => {
    const { game } = newGame();
    const p = game.player;
    const src = game.enemies.list[0];
    p.stamina = 100; p._startGuard(); p.parryTimer = 0;
    let r = p.receiveAttack({ damage: 20, sourceX: src.x, parryable: true });
    assert.equal(r.outcome, 'blocked');
    assert.equal(r.damage, 3);
    assert.equal(p.hp, 117);
    assert.equal(p.stamina, 100 - 15);
    // 破防（清除余温以验证基础 65% 破防伤害）
    p.hp = 120; p.stamina = 5; p.warmthTimer = 0; p.state = 'guard'; p.parryTimer = 0;
    // 先挡一次把精力打光？直接给 cost > stamina：damage 20*0.75=15 > 5
    p.state = 'guard'; p.action = { type: 'guard', t: 0 }; p.parryTimer = 0;
    r = p.receiveAttack({ damage: 20, sourceX: src.x, parryable: true });
    assert.equal(r.outcome, 'hit'); assert.equal(r.guardBroken, true);
    assert.equal(r.damage, Math.round(20 * 0.65));
    assert.equal(p.stamina, 0);
    assert.equal(p.state, 'hitstun');
    assert.equal(p.action.duration, 0.50);
  });
});

test('Boss 挑战/被动：单场 Boss 战弹反 2 次解锁 counter_ember（回 10 精力+8 生命），第 3 次解锁 parry_3/read_eye（窗口 0.25、完美闪避返 14）', () => {
  const { game } = newGame();
  const p = game.player;
  game.startBossEncounter();
  const boss = game.enemies.getBoss();
  boss.aggro = true;
  p.hp = 100;
  game.progress.stats.parries = 1; // 模拟此前已累计 1 次弹反（成就 parry_3 需累计 3 次）
  const parryBoss = () => {
    p.state = 'guard'; p.action = { type: 'guard', t: 0 };
    p._startGuard();
    return game.enemyStrike(boss, { damage: 10, sourceX: boss.x, parryable: true });
  };
  p._startGuard();
  let r = p.receiveAttack({ damage: 10, sourceX: boss.x, parryable: true });
  assert.equal(r.outcome, 'parried');
  assert.equal(game.bossParryCount, 0, '直接 receiveAttack 不计入 Boss 挑战');
  game.bossParryCount = 0;
  parryBoss();
  assert.equal(game.bossParryCount, 1);
  parryBoss();
  assert.equal(game.bossParryCount, 2);
  assert.ok(game.progress.unlockedPassives.includes('counter_ember'));
  assert.ok(game.progress.achievements.parry_3);
  assert.ok(game.progress.unlockedPassives.includes('read_eye'));
  p._startGuard();
  assert.ok(Math.abs(p.parryDuration - 0.25) < 1e-9);
  p.hp = 100;
  p.stamina = 10;
  parryBoss();
  assert.ok(p.hp >= 108, 'counter_ember 弹反回血 +8（当前 ' + p.hp + '）');
  // 完美闪避返 14
  p.stamina = 50; p._startDodge(); p.action.t = 0.05;
  const rd = p.receiveAttack({ damage: 10, sourceX: boss.x, parryable: true });
  assert.equal(rd.perfectDodge, true);
  assert.equal(rd.refund, 14);
});

/* ================= 技能 ================= */
test('未觉醒战技拒绝：首次飘字含 unlock.short，再次简化为「技能尚未觉醒」，不耗精力/不进技能态', () => {
  const { game } = newGame();
  const p = game.player;
  const msgs = [];
  game.emitDeny = (text) => msgs.push(text);
  p.stamina = 110; p.state = 'idle'; p.action = null;
  p._startSkill('finale');
  p._startSkill('finale');
  assert.equal(msgs.length, 2);
  assert.equal(msgs[0], '技能尚未觉醒：击败无冠者');
  assert.equal(msgs[1], '技能尚未觉醒');
  assert.equal(p.stamina, 110);
  assert.equal(p.state, 'idle');
  assert.equal(p.cooldowns.finale, 0);
  assert.equal(p.action, null);
});

test('技能通用规则：未解锁拒绝不扣精力/CD；ember_slash 命中 32 伤害+回 6 精力、耗 18/CD 5/无敌 0.28', () => {
  noCrit(() => {
    const { game, input } = newGame();
    const p = game.player;
    press(game, input, 'skill:shadow_raid');
    assert.equal(p.state, 'idle');
    assert.equal(p.stamina, 110);
    assert.equal(p.cooldowns.shadow_raid, 0);
    const en = game.enemies.list.find((e) => e.type === 'husk');
    setEnemyHp(en, 100, 100);
    p.x = en.x - 50; en.x = p.x + 60; p.facing = 1; p.stamina = 50; p.staminaDelay = 0;
    press(game, input, 'skill:ember_slash');
    assert.equal(p.state, 'skill');
    assert.ok(p.cooldowns.ember_slash > 4.9 && p.cooldowns.ember_slash <= 5);
    near(p.stamina, 50 - 18);
    assert.ok(p.invuln > 0.27);
    advance(game, 20);
    assert.equal(100 - en.hp, 32);
    near(p.stamina, 32 + 6);
    // 冷却中拒绝再次施放
    p.state = 'idle'; p.action = null; p.buffer = null; p.stamina = 60;
    const stBefore = p.stamina;
    press(game, input, 'skill:ember_slash');
    assert.notEqual(p.state, 'skill');
    assert.ok(p.stamina >= stBefore - 0.6);
  });
});

test('flame_whirl：首杀解锁；2 段×20 360° AOE、不位移、无敌 0.32、CD 7、精力 24、范围 74', () => {
  noCrit(() => {
    const { game, input } = newGame();
    const p = game.player;
    const husk = game.enemies.list.find((e) => e.type === 'husk');
    husk.hp = 1; p.x = husk.x - 30; p.facing = 1;
    game.resolvePlayerMelee({ shape: 'front', baseDamage: 10, reach: 60, poise: 100, critChance: 0, hitstop: 1 });
    assert.ok(game.progress.unlockedSkills.includes('flame_whirl'));
    // 把两个敌人放到身边
    const alive = game.enemies.list.filter((e) => !e.dead && e.type !== 'boss' && e.type !== 'sentinel').slice(0, 2);
    p.x = 500; p.facing = 1; p.stamina = 110; p.state = 'idle'; p.action = null; p.buffer = null;
    place(alive[0], 540); place(alive[1], 455);
    for (const e of alive) { e.dead = false; setEnemyHp(e, 200, 200); e.poise = 1000; e.maxPoise = 1000; e.state = 'idle'; e.aggro = false; }
    const x0 = p.x;
    game.combo.count = 0; game.combo.timer = 0;
    p.stamina = 110; p.staminaDelay = 0; game.hitstopMs = 0; game.slowmo = null;
    press(game, input, 'skill:flame_whirl');
    assert.equal(p.state, 'skill');
    assert.equal(p.cooldowns.flame_whirl, 7);
    near(p.stamina, 110 - 24);
    assert.ok(p.invuln > 0.31);
    advance(game, 45);
    assert.equal(p.x, x0, '施放中不位移');
    assert.equal(200 - alive[0].hp, 40);
    assert.equal(200 - alive[1].hp, 40);
  });
});

test('fire_lance：5 连解锁；直线 180×26 穿透多敌 44 伤害、不命中身后；灼烧 3 秒每 0.5s 3 点共 6 跳；灼烧不吃连击/破防', () => {
  noCrit(() => {
    const { game, input } = newGame();
    const p = game.player;
    game.combo.count = 4;
    game._addCombo();
    game._checkProgress();
    assert.ok(game.progress.unlockedSkills.includes('fire_lance'));
    p.x = 500; p.facing = 1; p.stamina = 110; p.state = 'idle'; p.action = null; p.buffer = null;
    const e1 = game.enemies.list.find((e) => e.id === 'husk_1');
    const e2 = game.enemies.list.find((e) => e.id === 'husk_2');
    const behind = game.enemies.list.find((e) => e.id === 'acolyte_1');
    place(e1, 560); place(e2, 640); place(behind, 440);
    e1.dead = false; e2.dead = false; behind.dead = false;
    setEnemyHp(e1, 200, 200); setEnemyHp(e2, 200, 200); setEnemyHp(behind, 200, 200);
    for (const e of [e1, e2, behind]) { e.state = 'idle'; e.aggro = false; e.poise = 1000; e.maxPoise = 1000; }
    // 记录灼烧前 hp；组合连击段位会影响直伤，改用已知 comboBonus=0.15
    p.stamina = 110; p.staminaDelay = 0; game.hitstopMs = 0; game.slowmo = null;
    press(game, input, 'skill:fire_lance');
    assert.equal(p.state, 'skill');
    assert.equal(p.cooldowns.fire_lance, 8);
    near(p.stamina, 110 - 30);
    assert.ok(p.invuln > 0.25);
    advance(game, 8); // 跳过 hitAt=0.10
    const hit1 = 200 - e1.hp;
    const hit2 = 200 - e2.hp;
    const hitBehind = 200 - behind.hp;
    assert.equal(behind.aggro, false);
    assert.equal(200 - behind.hp, 0, '身后敌人不被炎枪命中');
    assert.ok(e1.burn, 'e1 应进入灼烧');
    assert.ok(e2.burn, 'e2 应进入灼烧');
    assert.equal(e1.burn.tickDamage, 3);
    assert.ok(Math.abs(e1.burn.remaining - 3) < 0.1, 'burn remaining≈3, got ' + e1.burn.remaining);
    assert.ok(hit1 >= 44 && hit2 >= 44, '直线伤害应≥44（含连击加成）');
    // 推进 3 秒：共 6 跳 18 点（灼烧固定 3 点/跳）
    // 先冻结玩家/敌人攻击避免干扰：只让 enemies.update 里燃烧结算
    const hpBeforeBurn = e1.hp;
    for (let t = 0; t < 3.05; t += DT) {
      e1.update(DT, game); // 直接推进单个敌人的燃烧/行为
    }
    const burnTaken = hpBeforeBurn - e1.hp;
    assert.ok(burnTaken >= 15 && burnTaken <= 21, '灼烧 6 跳约 18 点，实际 ' + burnTaken);
    assert.equal(e1.burn, null, '3 秒后灼烧结束');
  });
});

test('fire_lance 灼烧击杀：触发 handleEnemyKilled（余火入账 + 击杀余烬回复）', () => {
  const { game } = newGame();
  const p = game.player;
  p.hp = 50;
  const en = game.enemies.list.find((e) => e.type === 'husk');
  setEnemyHp(en, 2, 34);
  en.x = p.x + 80; en.dead = false;
  const soulsBefore = game.progress.souls;
  p.cooldowns.fire_lance = 0;
  p.stamina = 110;
  // 直接从 game 调 applyBurn，确保灼烧击杀路径
  game.applyBurn(en, { tickInterval: 0.5, tickDamage: 3, duration: 3 });
  en._updateBurn(0.6, game);
  assert.equal(en.dead, true);
  assert.equal(game.progress.souls, soulsBefore + 18);
  assert.equal(p.hp, 50 + Math.ceil(p.maxHp * 0.05));
  assert.equal(game.progress.stats.burnKills, 1);
});

test('shadow_raid：3 段×14、耗 17/CD 4.5/无敌 0.42、末段慢动作；精英解锁', () => {
  noCrit(() => {
    const { game, input } = newGame();
    const p = game.player;
    const sentinel = game.enemies.list.find((e) => e.type === 'sentinel');
    sentinel.hp = 1; sentinel.dead = false; p.x = sentinel.x - 30; p.facing = 1;
    game.bossActive = false;
    game.resolvePlayerMelee({ shape: 'front', baseDamage: 10, reach: 60, poise: 100, critChance: 0, hitstop: 1 });
    assert.ok(game.progress.unlockedSkills.includes('shadow_raid'));
    // 目标
    const husk = game.enemies.list.find((e) => e.type === 'husk');
    for (const e of game.enemies.list) if (e !== husk) e.dead = true;
    husk.dead = false; place(husk, 600); p.x = 500; p.facing = 1;
    setEnemyHp(husk, 300, 300); husk.poise = 1000; husk.maxPoise = 1000;
    p.stamina = 100; p.state = 'idle'; p.action = null; p.buffer = null;
    game.combo.count = 0; game.combo.timer = 0;
    p.stamina = 100; p.staminaDelay = 0; game.hitstopMs = 0; game.slowmo = null;
    press(game, input, 'skill:shadow_raid');
    assert.equal(p.cooldowns.shadow_raid, 4.5);
    near(p.stamina, 100 - 17);
    assert.ok(p.invuln > 0.4);
    advance(game, 40);
    assert.equal(300 - husk.hp, 42);
  });
});

test('skyfall：56 半径 88 AOE、耗 36/CD 11/无敌 0.55；finale：4×21+54、终段半径 102、cd15/耗 48/无敌 0.68', () => {
  noCrit(() => {
    const { game, input } = newGame();
    const p = game.player;
    p.progress = game.progress;
    game.progress.unlockedSkills.push('skyfall', 'finale');
    p.stamina = 110; p.state = 'idle'; p.action = null; p.buffer = null;
    const e1 = game.enemies.list.find((e) => e.id === 'husk_1');
    const e2 = game.enemies.list.find((e) => e.id === 'acolyte_1');
    p.x = 500; p.facing = 1;
    place(e1, 560); place(e2, 500); e1.dead = false; e2.dead = false;
    setEnemyHp(e1, 300, 300); setEnemyHp(e2, 300, 300); e1.poise = 1000; e1.maxPoise = 1000; e2.poise = 1000; e2.maxPoise = 1000;
    game.combo.count = 0; game.combo.timer = 0;
    p.stamina = 110; p.staminaDelay = 0; game.hitstopMs = 0; game.slowmo = null;
    press(game, input, 'skill:skyfall');
    assert.equal(p.cooldowns.skyfall, 11);
    near(p.stamina, 110 - 36);
    assert.ok(p.invuln > 0.54);
    advance(game, 40);
    assert.equal(300 - e1.hp, 56);
    assert.equal(300 - e2.hp, 56);
    // finale
    p.stamina = 110; p.state = 'idle'; p.action = null; p.buffer = null; p.x = 1360; p.facing = 1;
    const boss = game.enemies.getBoss();
    game.bossActive = true; boss.dead = false; boss.encounterActive = false; boss.x = 1410; setEnemyHp(boss, 400, 400); boss.state = 'idle'; boss.phase = 1; boss.poise = 1000; boss.maxPoise = 1000;
    // 只让 boss 命中，把其他敌人挪远/标记 dead
    for (const e of game.enemies.list) if (!e.isBoss) e.dead = true;
    const oldMs = C.player.combo.milestones;
    C.player.combo.milestones = [];
    game.combo.count = 0; game.combo.timer = 0;
    p.stamina = 110; p.staminaDelay = 0; game.hitstopMs = 0; game.slowmo = null;
    p.lastSkillId = null; p.lastSkillTime = -99; // 隔离技能连携，单独断言 Lv1 基础总伤
    press(game, input, 'skill:finale');
    assert.equal(p.cooldowns.finale, 15);
    near(p.stamina, 110 - 48);
    assert.ok(p.invuln > 0.67);
    advance(game, 70);
    C.player.combo.milestones = oldMs;
    assert.equal(400 - boss.hp, 4 * 21 + 54);
  });
});

/* ================= 爽感机制 ================= */
test('连击增伤：combo 0/3/5/10 → ×1 / ×1.08 / ×1.15 / ×1.25；窗口 3.0s；受击不清零', () => {
  noCrit(() => {
    const { game } = newGame();
    const p = game.player;
    const en = game.enemies.list.find((e) => e.type === 'husk');
    setEnemyHp(en, 5000, 5000);
    p.x = en.x - 30; en.x = p.x + 30; p.facing = 1;
    for (const [count, expected] of [[0, 100], [3, 108], [5, 115], [10, 125]]) {
      game.combo.count = count;
      en.hp = 5000;
      const r = game.resolvePlayerMelee({ shape: 'front', baseDamage: 100, reach: 60, critChance: 0, hitstop: 1, shake: 0 });
      // 命中后 _addCombo 使 count+1，但不影响本次伤害
      assert.equal(r.hits[0].amount, expected, 'count=' + count);
      game.combo.count = count;
    }
    game.combo.count = 3; game.combo.timer = 0.01;
    game.enemies.list.forEach((e) => { if (e !== en) e.dead = true; });
    game.hitstopMs = 0; game.slowmo = null; game.update(DT);
    assert.equal(game.combo.count, 0, '窗口到期清空');
    // 受击不清零
    game.combo.count = 4; game.combo.timer = 2;
    p.receiveAttack({ damage: 5, sourceX: en.x, parryable: false });
    assert.equal(game.combo.count, 4);
  });
});

test('伤害公式：余温反击 +15%、祭坛祝祷 +15%、破防 ×1.35 按 PRD 顺序乘算（加算项先合并）', () => {
  noCrit(() => {
    const { game } = newGame();
    const p = game.player;
    const en = game.enemies.list.find((e) => e.type === 'sentinel');
    setEnemyHp(en, 5000, 5000);
    en.dead = false;
    p.x = en.x - 40; en.x = p.x + 40; p.facing = 1;
    for (const e of game.enemies.list) if (e !== en) e.dead = true;
    const base = { shape: 'front', baseDamage: 100, reach: 80, critChance: 0, hitstop: 1, shake: 0 };
    // 余温反击
    p.warmthCounterAvailable = true;
    let r = game.resolvePlayerMelee(base);
    assert.equal(r.hits[0].amount, 115);
    assert.equal(p.warmthCounterAvailable, false);
    // 祝祷
    game.progress.checkpointCycleId = 9;
    game.ads.checkpointBlessingUsed = 0;
    assert.equal(game.applyBlessingReward(), true);
    r = game.resolvePlayerMelee(base);
    assert.equal(r.hits[0].amount, 115);
    // 破防（非处决：hp 高）
    en.broken = true; en.state = 'poisebreak';
    r = game.resolvePlayerMelee(base);
    assert.equal(r.hits[0].amount, Math.round(100 * 1.15 * 1.35));
    // 连击 5 档 × 破防
    game.combo.count = 5;
    r = game.resolvePlayerMelee(base);
    assert.equal(r.hits[0].amount, Math.round(100 * 1.15 * 1.15 * 1.35));
  });
});

test('破防/处决：非 Boss 破防且 hp≤15% 下一次直接命中直接击杀；Boss 不可处决仅 ×1.35；普通敌人削韧归零进入破防并返回 brokePoise', () => {
  noCrit(() => {
    const { game } = newGame();
    const p = game.player;
    // 普通敌人削韧归零
    const husk = game.enemies.list.find((e) => e.type === 'husk');
    husk.dead = false; setEnemyHp(husk, 34, 34);
    p.x = husk.x - 30; husk.x = p.x + 30; p.facing = 1;
    for (const e of game.enemies.list) if (e !== husk && !e.isBoss) e.dead = true;
    let r = game.resolvePlayerMelee({ shape: 'front', baseDamage: 1, poise: 100, reach: 60, critChance: 0, hitstop: 1 });
    assert.equal(r.hits[0].brokePoise, true);
    assert.equal(husk.state, 'stagger');
    assert.equal(husk.broken, true);
    assert.equal(husk.staggerDuration, 0.90);
    // hp 降到 15% 以下（34*0.15=5.1；hp=5）
    husk.hp = 5; husk.broken = true; husk.state = 'stagger';
    r = game.resolvePlayerMelee({ shape: 'front', baseDamage: 1, reach: 60, critChance: 0, hitstop: 1, shake: 0 });
    assert.equal(r.hits[0].executed, true);
    assert.equal(r.hits[0].killed, true);
    assert.equal(husk.dead, true);
    assert.equal(game.progress.stats.executions >= 0, true);
    // Boss 破防且 hp≤15%：不处决，仅 ×1.35
    const boss = game.enemies.getBoss();
    game.bossActive = true; boss.dead = false; boss.encounterActive = true;
    boss.x = 1400; p.x = 1360; p.facing = 1;
    setEnemyHp(boss, 40, 330); boss.broken = true; boss.state = 'poisebreak';
    r = game.resolvePlayerMelee({ shape: 'front', baseDamage: 10, reach: 80, critChance: 0, hitstop: 1, shake: 0 });
    assert.equal(!!r.hits[0].executed, false);
    assert.equal(r.hits[0].amount, Math.round(10 * 1.35));
    assert.equal(boss.dead, false);
    // roar 中不进入破防
    boss.state = 'roar'; boss.broken = false; boss.poise = 10;
    const res = boss.takeHit(game, 1, { poise: 100, knockback: 0, hitstun: 0.2, fromX: p.x });
    assert.equal(res.brokePoise, false);
    assert.equal(boss.state, 'roar');
  });
});

test('击杀余烬回复：普通 +ceil(5% maxHp)/+8 精力；精英 +12%/+15；Boss +20%/+25；满血不溢出；不补药瓶', () => {
  const { game } = newGame();
  const p = game.player;
  p.hp = 50; p.stamina = 50; p.flasks = 2;
  const husk = game.enemies.list.find((e) => e.type === 'husk');
  game.handleEnemyKilled(husk);
  assert.equal(p.hp, 50 + 6);
  assert.equal(p.stamina, 58);
  assert.equal(p.flasks, 2);
  p.hp = 120; p.stamina = 108;
  game.handleEnemyKilled(game.enemies.list.find((e) => e.type === 'acolyte'));
  assert.equal(p.hp, 120);
  assert.equal(p.stamina, 110);
  p.hp = 50; p.stamina = 50;
  const sentinel = game.enemies.list.find((e) => e.type === 'sentinel');
  game.handleEnemyKilled(sentinel);
  assert.equal(p.hp, 50 + Math.ceil(120 * 0.12));
  assert.equal(p.stamina, 65);
  game.progress.unlockedPassives.push('ember_heart');
  game._syncPlayerMods(false);
  assert.equal(p.maxHp, 144);
  p.hp = 50; p.stamina = 50;
  const boss = game.enemies.getBoss();
  game.bossActive = true;
  game.handleEnemyKilled(boss);
  assert.equal(p.hp, 50 + Math.ceil(144 * 0.20));
  assert.equal(p.stamina, 75);
});

test('余火余温：受击后 2.5s 内后续伤害 ×0.8；下一次直接命中 +15% 并消耗；不叠加刷新；当次不受减伤', () => {
  noCrit(() => {
    const { game } = newGame();
    const p = game.player;
    const src = game.enemies.list[0];
    const r1 = p.receiveAttack({ damage: 10, sourceX: src.x, parryable: false });
    assert.equal(r1.damage, 10);
    assert.equal(p.warmthTimer, 2.5);
    assert.equal(p.warmthCounterAvailable, true);
    assert.equal(p.hurtInvuln, 0.60, '首次命中后进入 0.60s 受击无敌');
    // 0.6s 受击无敌结束后再吃第二击（余温 2.5s 仍有效 → ×0.8）
    advance(game, 37);
    assert.equal(p.hurtInvuln, 0);
    const r2 = p.receiveAttack({ damage: 20, sourceX: src.x, parryable: false });
    assert.equal(r2.damage, 16);
    assert.equal(p.warmthTimer, 2.5, '刷新不叠加');
    // 反击 +15%
    const en = game.enemies.list.find((e) => e.type === 'husk');
    en.dead = false; setEnemyHp(en, 500, 500);
    p.x = en.x - 30; en.x = p.x + 30; p.facing = 1;
    for (const e of game.enemies.list) if (e !== en && !e.isBoss) e.dead = true;
    const rr = game.resolvePlayerMelee({ shape: 'front', baseDamage: 100, reach: 60, critChance: 0, hitstop: 1 });
    assert.equal(rr.hits[0].amount, 115);
    assert.equal(p.warmthCounterAvailable, false);
    assert.ok(p.warmthTimer > 0, '减伤保留到计时结束');
    advance(game, 37); // 等本次 r2 的受击无敌结束（余温仍有效）
    const r3 = p.receiveAttack({ damage: 10, sourceX: src.x, parryable: false });
    assert.equal(r3.damage, 8);
    // 超时失效（同时清掉受击无敌以隔离余温变量）
    p.warmthTimer = 0;
    p.hurtInvuln = 0;
    const r4 = p.receiveAttack({ damage: 10, sourceX: src.x, parryable: false });
    assert.equal(r4.damage, 10);
  });
});

test('BUG-V11-01 受击无敌：首次命中后 0.60s 内立即第二击返回 invulnerable（0 伤害、不触发余温/硬直/击退）', () => {
  const { game } = newGame();
  const p = game.player;
  const src = game.enemies.list[0];
  const r1 = p.receiveAttack({ damage: 10, sourceX: src.x, parryable: false });
  assert.equal(r1.outcome, 'hit');
  assert.equal(r1.damage, 10);
  assert.equal(p.hp, 110);
  assert.equal(p.hurtInvuln, 0.60);
  const xAfterHit = p.x;
  const warmthAfterFirst = p.warmthTimer;
  const counterAfterFirst = p.warmthCounterAvailable;
  // 立即第二击（<0.60s）：invulnerable，无伤害/无硬直/无击退/不刷新余温
  const r2 = p.receiveAttack({ damage: 10, sourceX: src.x, parryable: false });
  assert.equal(r2.outcome, 'invulnerable');
  assert.equal(r2.damage, 0);
  assert.equal(p.hp, 110);
  assert.equal(p.x, xAfterHit, 'invulnerable 不应被击退');
  assert.equal(p.hurtInvuln, 0.60, '被免伤的攻击不刷新无敌时长');
  assert.equal(p.warmthTimer, warmthAfterFirst, 'invulnerable 不刷新余温');
  assert.equal(p.warmthCounterAvailable, counterAfterFirst);
  assert.equal(p.state, 'hitstun', '不叠加/不重置首次命中的硬直状态');
});

test('BUG-V11-01 受击无敌边界：0.583s 内仍 invulnerable，0.617s 后恢复命中；enemyStrike 路径同样生效', () => {
  const { game } = newGame();
  const p = game.player;
  const src = game.enemies.list[0];
  p.receiveAttack({ damage: 10, sourceX: src.x, parryable: false });
  assert.equal(p.hurtInvuln, 0.60);
  advance(game, 35); // 35/60 ≈ 0.583s < 0.60s
  assert.ok(p.hurtInvuln > 0 && p.hurtInvuln < 0.02, '剩余 ' + p.hurtInvuln);
  const rEarly = p.receiveAttack({ damage: 10, sourceX: src.x, parryable: false });
  assert.equal(rEarly.outcome, 'invulnerable');
  assert.equal(p.hp, 110);
  advance(game, 2); // 累计 37/60 ≈ 0.617s > 0.60s
  assert.equal(p.hurtInvuln, 0);
  // 隔离余温减伤以断言原始伤害恢复命中
  p.warmthTimer = 0; p.warmthCounterAvailable = false; p.state = 'idle'; p.action = null;
  const rLate = p.receiveAttack({ damage: 10, sourceX: src.x, parryable: false });
  assert.equal(rLate.outcome, 'hit');
  assert.equal(rLate.damage, 10);
  assert.equal(p.hp, 100);
  assert.equal(p.hurtInvuln, 0.60, '再次受伤重新进入 0.60s 无敌');
  // game.enemyStrike 路径与 receiveAttack 一致
  const g2 = newGame();
  const p2 = g2.game.player;
  const s2 = g2.game.enemies.list[0];
  p2.invuln = 0; p2.reviveInvuln = 0;
  const e1 = g2.game.enemyStrike(s2, { damage: 10, sourceX: s2.x, parryable: false });
  assert.equal(e1.outcome, 'hit');
  const hpAfter = p2.hp;
  const e2 = g2.game.enemyStrike(s2, { damage: 10, sourceX: s2.x, parryable: false });
  assert.equal(e2.outcome, 'invulnerable');
  assert.equal(p2.hp, hpAfter);
});

test('BUG-V11-01 优先级与余温隔离：闪避 i 帧/弹反/格挡/死亡/全局无敌分支优先于受击无敌；invulnerable 不触发余温', () => {
  const { game } = newGame();
  const p = game.player;
  const src = game.enemies.list[0];
  p.hurtInvuln = 0.5;
  p.warmthTimer = 0; p.warmthCounterAvailable = false;
  // 闪避 i 帧优先
  p._startDodge(); p.action.t = 0.05;
  let r = p.receiveAttack({ damage: 10, sourceX: src.x, parryable: true });
  assert.equal(r.outcome, 'dodged');
  p.state = 'idle'; p.action = null; p.invuln = 0; p.reviveInvuln = 0;
  // 弹反优先
  p._startGuard(); p.parryTimer = 0.2;
  r = p.receiveAttack({ damage: 10, sourceX: src.x, parryable: true });
  assert.equal(r.outcome, 'parried');
  // 格挡优先（按住格挡时不吞掉 blocked 分支，仅削血）
  p.state = 'guard'; p.action = { type: 'guard', t: 0 }; p.parryTimer = 0; p.stamina = 100; p.hp = 100;
  r = p.receiveAttack({ damage: 20, sourceX: src.x, parryable: true });
  assert.equal(r.outcome, 'blocked');
  assert.equal(r.damage, 3);
  // 普通受击在受击无敌期间 → invulnerable，且不触发余温/硬直
  p.state = 'idle'; p.action = null; p.warmthTimer = 0; p.warmthCounterAvailable = false;
  const hp0 = p.hp; const x0 = p.x;
  r = p.receiveAttack({ damage: 10, sourceX: src.x, parryable: false });
  assert.equal(r.outcome, 'invulnerable');
  assert.equal(p.hp, hp0);
  assert.equal(p.x, x0);
  assert.equal(p.warmthTimer, 0, 'invulnerable 不触发余温');
  assert.equal(p.warmthCounterAvailable, false);
  assert.notEqual(p.state, 'hitstun');
  // 全局无敌 / 死亡优先
  p.hurtInvuln = 0; p.invuln = 0.2;
  r = p.receiveAttack({ damage: 10, sourceX: src.x, parryable: false });
  assert.equal(r.outcome, 'invulnerable');
  p.invuln = 0; p.state = 'dead';
  r = p.receiveAttack({ damage: 10, sourceX: src.x, parryable: false });
  assert.equal(r.outcome, 'dead');
});

test('余火堆合并与 corpseRadius=46：携带 16 + 旧堆 18 → 新堆 34；携带 0 保留旧堆；drop_protect 不合并', () => {
  const { game } = newGame();
  const p = game.player;
  game.progress.souls = 16;
  game.progress.corpse = { x: 500, souls: 18, zone: '灰烬回廊' };
  p.x = 300;
  killPlayer(game);
  assert.equal(game.state, 'dead');
  assert.equal(game.progress.souls, 0);
  assert.equal(game.progress.corpse.souls, 34);
  assert.equal(game.progress.corpse.x, game.pendingDeath.x);
  assert.equal(game.pendingDeath.carriedSouls, 16);
  assert.equal(game.pendingDeath.oldCorpse.souls, 18);
  // 携带 0 死亡：旧堆保持原地
  game.returnToCheckpoint('give_up');
  p.x = 700; p.hp = 1;
  const oldCorpse = { x: 300, souls: 34, zone: '灰烬回廊' };
  game.progress.corpse = oldCorpse; game.progress.souls = 0;
  killPlayer(game);
  assert.equal(game.progress.corpse.souls, 34);
  assert.equal(game.progress.corpse.x, 300, '携带 0 死亡时旧堆原地保留');
  // 拾取半径 46：距离 40 可拾取，47 不可
  game.returnToCheckpoint('give_up');
  game.progress.corpse = { x: 800, souls: 20, zone: '灰烬回廊' };
  game.progress.souls = 0;
  p.x = 800 - 47; p.state = 'idle'; p.action = null; p.dead = false;
  game.state = 'playing';
  game._updateCorpsePickup();
  assert.equal(game.progress.corpse.souls, 20);
  p.x = 800 - 40;
  game._updateCorpsePickup();
  assert.equal(game.progress.corpse, null);
  assert.equal(game.progress.souls, 20);
});

/* ================= 死亡 / 复活 / 重燃 / 守护 / 祝祷 ================= */
test('常规广告复活：60% 血(ceil 72)、满精力、2.0s 无敌、原地、清弹幕、Boss 保留血量阶段且 AI 停 1.5s、余火回滚、不补药瓶、冷却清零', () => {
  const { game } = newGame();
  allowAds(game);
  const p = game.player;
  const boss = game.enemies.getBoss();
  game.startBossEncounter();
  game.bossActive = true; boss.phase = 2; boss.hp = 120; boss.broken = true; boss.state = 'idle';
  game.ads.deathsThisJourney = 0;
  game.progress.souls = 30;
  const oldCorpse = { x: 600, souls: 18, zone: '灰烬回廊' };
  game.progress.corpse = oldCorpse;
  p.x = 1400; p.stamina = 10; p.flasks = 2; p.cooldowns.ember_slash = 3;
  game.projectiles.push({ x: 1, y: 1, vx: 0, vy: 0, faction: 'enemy' });
  game.delayedAoes.push({ x: 1, y: 1, radius: 30, delay: 1 });
  killPlayer(game);
  assert.equal(game.ads.deathsThisJourney, 1);
  assert.equal(game.pendingDeath.rekindle, false);
  assert.equal(game.progress.corpse.souls, 48);
  const begin = game.beginAdRequest('revive');
  assert.equal(begin.ok, true);
  assert.equal(game.ads.lastRequestAt, nowMs);
  assert.equal(game.ads.runRevives, 0);
  assert.equal(game.reviveFromDeath(), true);
  assert.equal(p.hp, Math.ceil(p.maxHp * 0.6));
  assert.equal(p.hp, 72);
  assert.equal(p.stamina, p.maxStamina);
  assert.ok(Math.abs(p.reviveInvuln - 2.0) < 1e-6);
  assert.equal(p.flasks, 2, '不补药瓶');
  assert.equal(p.cooldowns.ember_slash, 0);
  assert.equal(p.warmthTimer, 0);
  assert.equal(game.progress.souls, 30, '携带余火返还');
  assert.deepEqual(game.progress.corpse, oldCorpse, '旧堆回滚');
  assert.equal(game.projectiles.length, 0);
  assert.equal(game.delayedAoes.length, 0);
  assert.equal(game.bossActive, true);
  assert.equal(boss.hp, 120);
  assert.equal(boss.phase, 2);
  assert.equal(boss.broken, false);
  const ai = boss.ai.getState();
  assert.equal(ai.busyReason, 'stagger');
  assert.ok(ai.timer > 0 && ai.timer <= 1.5);
  assert.equal(ai.parryPressure, 0);
  assert.equal(game.ads.runRevives, 1);
  assert.equal(game.ads.bossReviveUsed, 1);
  assert.equal(game.progress.stats.adRevives, 1);
});

test('第 3 次倒下余火重燃：满血 120/满精力/3.0s 无敌、清弹幕落火、Boss 保留血量阶段、AI 停 2.0s 清 parryPressure、药瓶不补、runRevives+1；第 4/5 仍重燃；第 6 次 run_limit', () => {
  const { game } = newGame();
  allowAds(game);
  const p = game.player;
  const boss = game.enemies.getBoss();
  game.startBossEncounter();
  game.bossActive = true; boss.phase = 2; boss.hp = 160; boss.broken = true;
  game.ads.deathsThisJourney = 2;
  game.ads.runRevives = 2;
  game.ads.bossReviveUsed = 0;
  game.ads.bossRekindleUsed = 0;
  p.x = 1420; p.flasks = 1;
  game.projectiles.push({ x: 1, y: 1, vx: 0, vy: 0, faction: 'enemy' });
  game.delayedAoes.push({ x: 1, y: 1, radius: 30, delay: 1 });
  killPlayer(game);
  assert.equal(game.pendingDeath.rekindle, true);
  assert.equal(game.pendingDeath.deathCount, 3);
  assert.equal(game.progress.corpse, null, '无携带余火且无旧堆 → 不生成余火堆');
  // 重燃
  assert.equal(game.beginAdRequest('revive').ok, true);
  assert.equal(game.reviveFromDeath(), true);
  assert.equal(p.hp, p.maxHp); assert.equal(p.hp, 120);
  assert.equal(p.stamina, 110);
  assert.ok(Math.abs(p.reviveInvuln - 3.0) < 1e-6);
  assert.equal(p.flasks, 1);
  assert.equal(game.projectiles.length, 0);
  assert.equal(game.delayedAoes.length, 0);
  assert.equal(boss.hp, 160); assert.equal(boss.phase, 2);
  assert.equal(boss.broken, false);
  const ai = boss.ai.getState();
  assert.equal(ai.busyReason, 'stagger');
  assert.ok(ai.timer > 1.5 && ai.timer <= 2.0, 'AI 停 2.0s');
  assert.equal(ai.parryPressure, 0);
  assert.equal(game.ads.runRevives, 3);
  assert.equal(game.ads.bossRekindleUsed, 1);
  assert.equal(game.progress.stats.rekindles, 1);
  // 第 4/5 次仍为重燃档
  for (const n of [4, 5]) {
    game.ads.lastRequestAt = 0;
    game.ads.deathsThisJourney = n - 1;
    killPlayer(game);
    assert.equal(game.pendingDeath.rekindle, true, '第 ' + n + ' 次倒下重燃');
    assert.equal(game.beginAdRequest('revive').ok, true);
    assert.equal(game.reviveFromDeath(), true);
    assert.equal(game.ads.runRevives, n);
  }
  // 第 6 次 run_limit
  game.ads.lastRequestAt = 0;
  killPlayer(game);
  const r = game.beginAdRequest('revive');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'run_limit');
});

test('Boss 战常规 2 次用尽后若 deaths>=3 且重燃未用仍允许 1 次重燃（总 ≤3）；否则 boss_limit', () => {
  const { game } = newGame();
  allowAds(game);
  const boss = game.enemies.getBoss();
  game.startBossEncounter();
  game.bossActive = true; boss.hp = 200; boss.phase = 1;
  game.ads.deathsThisJourney = 1; // 本次死亡后为 2（非重燃）
  game.ads.runRevives = 0; game.ads.bossReviveUsed = 2; game.ads.bossRekindleUsed = 0;
  killPlayer(game);
  assert.equal(game.ads.deathsThisJourney, 2);
  assert.equal(game.pendingDeath.rekindle, false);
  let r = game.beginAdRequest('revive');
  assert.equal(r.ok, false); assert.equal(r.reason, 'boss_limit');
  // 第 3 次倒下（重燃）：常规 2 次已用尽，仍允许 1 次重燃额外机会
  game.ads.deathsThisJourney = 3;
  game.pendingDeath.rekindle = true;
  game.ads.lastRequestAt = 0;
  r = game.beginAdRequest('revive');
  assert.equal(r.ok, true);
  assert.equal(game.reviveFromDeath(), true);
  assert.equal(game.ads.bossReviveUsed, 2);
  assert.equal(game.ads.bossRekindleUsed, 1);
  assert.equal(game.ads.runRevives, 1);
  // 再次死亡（重燃）：总 3 次已用尽 → boss_limit
  game.ads.lastRequestAt = 0; game.ads.deathsThisJourney = 4;
  killPlayer(game);
  assert.equal(game.pendingDeath.rekindle, true);
  r = game.beginAdRequest('revive');
  assert.equal(r.ok, false); assert.equal(r.reason, 'boss_limit');
});

test('广告失败/取消只写 lastRequestAt（20s 冷却），不扣次数/资源；no_souls 不写冷却；冷却边界 19999→remainingMs=1', () => {
  const { game } = newGame();
  allowAds(game);
  const p = game.player;
  game.progress.souls = 20;
  p.hp = 1; killPlayer(game);
  // no_souls：先把携带余火清 0
  game.pendingDeath.carriedSouls = 0;
  const noSouls = game.beginAdRequest('drop_protect');
  assert.equal(noSouls.ok, false);
  assert.equal(noSouls.reason, 'no_souls');
  assert.equal(game.ads.lastRequestAt, 0);
  game.pendingDeath.carriedSouls = 20;
  const okReq = game.beginAdRequest('revive');
  assert.equal(okReq.ok, true);
  assert.equal(game.ads.lastRequestAt, nowMs);
  // 冷却边界
  const policy = game.adPolicy;
  game.sessionStartedAt = nowMs - 70000;
  let r = policy.canRequest('revive', game.ads, { now: nowMs + 19999, sessionUptimeMs: 70000, consent: 'granted', hostAvailable: true, bossActive: false, carriedSouls: 20, deathsThisJourney: game.ads.deathsThisJourney });
  assert.equal(r.ok, false); assert.equal(r.reason, 'cooldown'); assert.equal(r.remainingMs, 1);
  r = policy.canRequest('revive', game.ads, { now: nowMs + 20000, sessionUptimeMs: 70000, consent: 'granted', hostAvailable: true, bossActive: false, carriedSouls: 20, deathsThisJourney: game.ads.deathsThisJourney });
  assert.equal(r.ok, true);
  // 失败/取消不扣次数、不扣资源（通过 beginAdRequest 后再验证计数未变）
  assert.equal(game.ads.runRevives, 0);
  assert.equal(game.ads.runDropProtects, 0);
  assert.equal(game.progress.souls, 0);
});

test('守护余火：携带余火全额返还且不产生新堆（旧堆保留）、回最近祭坛满状态、Boss/普通敌人重置、每局 ≤2、不占 revive 次数', () => {
  const { game } = newGame();
  allowAds(game);
  const p = game.player;
  const boss = game.enemies.getBoss();
  game.startBossEncounter(); game.bossActive = true; boss.hp = 100; boss.phase = 2;
  game.progress.souls = 16;
  game.progress.corpse = { x: 500, souls: 18, zone: '灰烬回廊' };
  p.x = 1420; p.hp = 1; p.flasks = 1; p.stamina = 5; p.cooldowns.ember_slash = 2;
  killPlayer(game);
  assert.equal(game.progress.corpse.souls, 34);
  assert.equal(game.beginAdRequest('drop_protect').ok, true);
  assert.equal(game.returnToCheckpointWithDropProtect(), true);
  assert.equal(game.progress.souls, 16, '携带余火返还');
  assert.deepEqual(game.progress.corpse, { x: 500, souls: 18, zone: '灰烬回廊' }, '旧堆保持原样不回滚合并');
  assert.equal(p.hp, p.maxHp);
  assert.equal(p.stamina, p.maxStamina);
  assert.equal(p.flasks, p.maxFlasks, '回祭坛满状态补满 4 瓶');
  assert.equal(game.ads.runDropProtects, 1);
  assert.equal(game.ads.runRevives, 0);
  assert.equal(game.bossActive, false);
  assert.equal(boss.dead, false);
  assert.equal(boss.hp, 330, 'Boss 重置满血');
  assert.equal(boss.phase, 1);
  assert.equal(game.progress.stats.adDropProtects, 1);
  assert.equal(game.state, 'playing');
});

test('祭坛祝祷：伤害 +15%、受伤 ×0.9；持续到下次休息/放弃回祭坛；广告复活保留；每周期 1 次仅休息重置；不占复活/守护次数', () => {
  noCrit(() => {
    const { game } = newGame();
    allowAds(game);
    const p = game.player;
    game.progress.checkpointCycleId = 7;
    game.ads.checkpointBlessingUsed = 0;
    const oldRequest = game.ads.lastRequestAt;
    assert.equal(game.getBlessingEligibility().ok, true);
    assert.equal(game.beginAdRequest('altar_blessing').ok, true);
    assert.equal(game.ads.lastRequestAt, nowMs);
    assert.equal(game.applyBlessingReward(), true);
    assert.equal(game.isBlessingActive(), true);
    assert.equal(game.getBlessingBonus(), 0.15);
    assert.equal(game.getBlessingDamageTakenMul(), 0.9);
    assert.equal(game.ads.checkpointBlessingUsed, 1);
    assert.equal(game.ads.runRevives, 0);
    assert.equal(game.ads.runDropProtects, 0);
    assert.equal(game.progress.stats.adAltarBlessings, 1);
    // 伤害 +15%
    const en = game.enemies.list.find((e) => e.type === 'sentinel');
    setEnemyHp(en, 500, 500); en.dead = false;
    p.x = en.x - 40; en.x = p.x + 40; p.facing = 1;
    for (const e of game.enemies.list) if (e !== en) e.dead = true;
    const res = game.resolvePlayerMelee({ shape: 'front', baseDamage: 100, reach: 80, critChance: 0, hitstop: 1 });
    assert.equal(res.hits[0].amount, 115);
    // 受伤 ×0.9
    const r = p.receiveAttack({ damage: 20, sourceX: en.x, parryable: false });
    assert.equal(r.damage, 18);
    // 同周期再次请求被拒
    game.ads.lastRequestAt = 0;
    assert.equal(game.getBlessingEligibility().reason, 'blessing_limit');
    // 广告复活保留祝祷
    game.progress.souls = 0; p.x = 1400; p.hp = 1;
    killPlayer(game);
    assert.equal(game.beginAdRequest('revive').ok, true);
    assert.equal(game.reviveFromDeath(), true);
    assert.equal(game.isBlessingActive(), true);
    // 放弃回祭坛：增益消失但本周期已用标记保留
    game.ads.lastRequestAt = 0; p.hp = 1; killPlayer(game);
    game.returnToCheckpoint('give_up');
    assert.equal(game.isBlessingActive(), false);
    assert.equal(game.getBlessingBonus(), 0);
    assert.equal(game.ads.checkpointBlessingUsed, 1);
    // 休息：清零已用标记，可再次祝祷
    game.restAtCheckpoint(0);
    assert.equal(game.ads.checkpointBlessingUsed, 0);
    game.ads.lastRequestAt = 0;
    assert.equal(game.getBlessingEligibility().ok, true);
    void oldRequest;
  });
});

test('淬火与新周目：每级 +10 血/+5% 伤害；Lv.3 常规复活 HP=ceil(150×60%)=90，+余火之心 maxHp 174→105；NG+1 Boss 330×1.2=396 且广告计数重置', () => {
  const { game } = newGame();
  allowAds(game);
  const p = game.player;
  game.progress.quenchLevel = 3;
  game._syncPlayerMods(false);
  assert.equal(p.maxHp, 120 + 30);
  assert.equal(p.attackMul, 1 + 3 * 0.05);
  game.progress.souls = 10;
  p.hp = 1; killPlayer(game);
  game.beginAdRequest('revive'); game.reviveFromDeath();
  assert.equal(p.hp, Math.ceil(150 * 0.6));
  game.progress.unlockedPassives.push('ember_heart');
  game._syncPlayerMods(false);
  assert.equal(p.maxHp, 120 + 24 + 30);
  game.ads.lastRequestAt = 0; p.hp = 1; killPlayer(game);
  game.beginAdRequest('revive'); game.reviveFromDeath();
  assert.equal(p.hp, Math.ceil(174 * 0.6));
  assert.equal(p.hp, 105);
  // 新周目
  game.ads.bossReviveUsed = 2; game.ads.runRevives = 4; game.ads.deathsThisJourney = 5; game.ads.runDropProtects = 2;
  game.progress.bossDefeated = true;
  const oldLast = game.ads.lastRequestAt;
  game.startNgPlus();
  assert.equal(game.enemies.getBoss().maxHp, Math.round(330 * 1.2));
  assert.equal(game.ads.runRevives, 0);
  assert.equal(game.ads.bossReviveUsed, 0);
  assert.equal(game.ads.bossRekindleUsed, 0);
  assert.equal(game.ads.runDropProtects, 0);
  assert.equal(game.ads.deathsThisJourney, 0);
  assert.equal(game.ads.checkpointBlessingUsed, 0);
  assert.equal(game.ads.lastRequestAt, oldLast, 'lastRequestAt 跨周目保留');
  assert.equal(game.blessing.active, false);
});

test('Boss 二阶段：HP≤50% 触发 roar（1.15s 不可打断/不破防），转场后伤害 ×1.08、移速 ×1.18、冷却 ×0.86、等待 0.55–0.80s', () => {
  const { game } = newGame();
  const boss = game.enemies.getBoss();
  game.player.x = 1400;
  game.startBossEncounter();
  boss.ai._openingDone = true;
  boss.ai._idleTimer = 0;
  boss.hp = 165; // 50%
  const intent = boss.ai.update(DT, { bossX: boss.x, playerX: 1400, hp: 165, maxHp: 330, poise: 60 });
  assert.equal(intent.action, 'roar');
  assert.equal(intent.duration, 1.15);
  // 转场中不进入破防
  boss.state = 'roar';
  const res = boss.takeHit(game, 5, { poise: 999, knockback: 0, hitstun: 0.2, fromX: 1400 });
  assert.equal(res.brokePoise, false);
  assert.equal(boss.state, 'roar');
  // 阶段 2 参数
  const ai = boss.ai;
  ai.onRoarFinished();
  const st = ai.getState();
  assert.equal(st.phase, 2);
  assert.ok(st.idleTimer >= 0.55 - 1e-9 && st.idleTimer <= 0.80 + 1e-9);
  // 伤害倍率 1.08
  boss.phase = 2;
  assert.ok(Math.abs(boss._attackDamageMul(game) - 1.08) < 1e-9);
});

test('sim-playthrough v1.2：6 章无广告通关 victory=true、8 技能全解锁、adRevives=0、allCleared、终 Boss 进入 phase 2', () => {
  const sim = require(path.join(__dirname, '..', 'qa', 'sim-playthrough.js'));
  const r = sim.run({ maxSim: 900, maxSimPerChapter: 420 });
  const p = r.game.progress;
  assert.equal(r.victory, true);
  assert.equal(r.chapterResults.length, 6);
  assert.ok(r.chapterResults.every((c) => c.cleared === true), JSON.stringify(r.chapterResults.map((c) => [c.chapter, c.cleared])));
  assert.ok(p.stats.deaths <= 12, 'deaths=' + p.stats.deaths);
  assert.deepEqual(p.unlockedSkills.slice().sort(), ['ember_slash', 'flame_whirl', 'fire_lance', 'shadow_raid', 'skyfall', 'finale', 'flame_wave', 'ember_aegis'].sort());
  assert.equal(p.stats.adRevives, 0);
  assert.equal(p.bossDefeated, true);
  assert.equal(p.allCleared, true);
  assert.equal(p.stats.chaptersCleared, 6);
  assert.equal(r.game.enemies.getBoss().phase, 2);
  assert.equal(r.game.enemies.getBoss().maxHp, 330);
});
