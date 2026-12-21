'use strict';

/*
 * Unit tests for AV.BossAI (src/game/boss-ai.js).
 * Run with: node --test ashen-vow/tests/unit/boss-ai.test.js
 *
 * These are pure logic tests: no DOM, no Canvas, no real game loop, no timers.
 * The harness below simulates the main controller (enemies.js) by feeding
 * ctx, moving the boss from `move` intents, and acknowledging finished
 * attacks / roars with the public callbacks.
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const MODULE_PATH = path.resolve(__dirname, '../../src/game/boss-ai.js');
const required = require(MODULE_PATH);
const { BossAI, BOSS_CHALLENGE, BOSS_DEFAULT_ATTACKS } = required;
const AV = globalThis.AV;

const DT = 1 / 60;
const P1_IDS = ['double_slash', 'lunge_slash', 'ground_slam'];
const P2_ONLY_IDS = ['crown_breaker', 'ember_rain'];
const ALL_DEFAULT_IDS = [...P1_IDS, ...P2_ONLY_IDS];

// Baseline total action time used only by this test harness to decide when
// the simulated main controller acknowledges an attack.
const ATTACK_BUSY_SECONDS = {
  double_slash: 0.62 + 0.12 + 0.30 + 0.12 + 0.65,
  lunge_slash: 0.55 + 0.26 + 0.80,
  ground_slam: 0.80 + 0.14 + 0.90,
  crown_breaker: 0.55 + 0.11 + 0.28 + 0.11 + 0.32 + 0.14 + 0.95,
  ember_rain: 0.75 + 0.90 + 0.80
};

// AI selection ranges from the design baseline. ground_slam's P2 range is
// +15% (115 -> 132.25).
const DEFAULT_RANGES = {
  double_slash: [35, 95],
  lunge_slash: [85, 220],
  ground_slam: [0, 115],
  crown_breaker: [30, 100],
  ember_rain: [70, 320]
};

function effectiveRange(attackId, phase) {
  if (attackId === 'ground_slam' && phase === 2) return [0, 115 * 1.15];
  return DEFAULT_RANGES[attackId];
}

function ctxOf(overrides = {}) {
  return { bossX: 1400, playerX: 1450, hp: 380, maxHp: 380, ...overrides };
}

function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}

function assertFiniteNumbers(intent) {
  for (const key of Object.keys(intent)) {
    const value = intent[key];
    if (typeof value === 'number') {
      assert.ok(Number.isFinite(value), `intent.${key} must be finite, got ${value}`);
    }
    assert.ok(!(typeof value === 'string' && value.includes('NaN')), `intent.${key} must not be NaN`);
  }
}

function sortedKeys(intent) {
  return Object.keys(intent).sort();
}

function assertIntentShape(intent, allowedIds = ALL_DEFAULT_IDS, opts = {}) {
  assert.ok(intent && typeof intent === 'object', 'intent must be an object');
  const legalActions = ['dead', 'busy', 'roar', 'attack', 'idle', 'move'];
  assert.ok(legalActions.includes(intent.action), `illegal action: ${JSON.stringify(intent)}`);
  assertFiniteNumbers(intent);

  if (intent.action === 'dead' || intent.action === 'busy') {
    assert.deepEqual(sortedKeys(intent), ['action']);
  } else if (intent.action === 'roar') {
    assert.deepEqual(intent, {
      action: 'roar',
      phase: 2,
      duration: opts.roarDuration ?? 1.15
    });
  } else if (intent.action === 'attack') {
    assert.deepEqual(sortedKeys(intent), ['action', 'attackId', 'facing', 'phase']);
    assert.ok(allowedIds.includes(intent.attackId), `unexpected attackId: ${intent.attackId}`);
    assert.ok(intent.facing === 1 || intent.facing === -1, `bad facing: ${intent.facing}`);
    assert.ok(intent.phase === 1 || intent.phase === 2, `bad phase: ${intent.phase}`);
  } else if (intent.action === 'idle') {
    assert.deepEqual(sortedKeys(intent), ['action', 'facing', 'phase']);
    assert.ok(intent.facing === 1 || intent.facing === -1);
    assert.ok(intent.phase === 1 || intent.phase === 2);
  } else if (intent.action === 'move') {
    assert.deepEqual(sortedKeys(intent), ['action', 'dir', 'facing', 'phase', 'speed']);
    assert.ok(intent.dir === 1 || intent.dir === -1);
    assert.ok(intent.facing === 1 || intent.facing === -1);
    assert.ok(intent.phase === 1 || intent.phase === 2);
    assert.ok(Number.isFinite(intent.speed) && intent.speed > 0);
  }
}

function assertStateSane(state) {
  assert.ok(state.phase === 1 || state.phase === 2, `bad phase ${state.phase}`);
  assert.equal(typeof state.busy, 'boolean');
  assert.ok(['ready', 'waiting', 'opening', 'attack', 'roar', 'stagger', 'dead'].includes(state.mode));
  assert.ok(['attack', 'roar', 'stagger', null].includes(state.busyReason));
  for (const field of ['timer', 'idleTimer', 'parryPressure', 'seedState', 'attacksUsed', 'hp', 'maxHp', 'pendingDelayBonus', 'openingTimer']) {
    assert.ok(Number.isFinite(state[field]), `state.${field} must be finite, got ${state[field]}`);
  }
  assert.ok(Array.isArray(state.attackHistory));
  for (const id of Object.keys(state.cooldowns)) {
    assert.ok(Number.isFinite(state.cooldowns[id]) && state.cooldowns[id] >= 0, `cooldown ${id}`);
  }
}

function makeLcg(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/*
 * Compact simulated main controller for a scripted fight.
 * - `playerStep({t, i, bossX, playerX, rng, arena})` -> new playerX
 * - `hpStep({t, i, hp, maxHp, ai})` -> new hp
 * - parrySteps / staggerSteps fire callbacks at given frame indices
 * - attacks are acknowledged via onAttackFinished after their baseline busy time
 * - roars are acknowledged via onRoarFinished after `duration` busy frames
 */
function driveFight(ai, options = {}) {
  const dt = options.dt ?? DT;
  const steps = options.steps ?? 600;
  const arena = options.arena ?? { left: 1300, right: 1565 };
  const maxHp = options.maxHp ?? 380;
  const allowedIds = options.allowedIds ?? ALL_DEFAULT_IDS;
  const checkRanges = options.checkRanges !== false;
  const rng = makeLcg(options.scriptSeed ?? 20260717);
  const parryAt = new Set(options.parrySteps ?? []);
  const staggerAt = new Map(options.staggerSteps ?? []);
  const minWaitP1 = options.minWaitP1 ?? 0.65;
  const minWaitP2 = options.minWaitP2 ?? 0.35;
  const busyFor = options.busyFor ?? ((id) => ATTACK_BUSY_SECONDS[id] ?? 1.0);

  let bossX = options.bossX ?? 1450;
  let playerX = options.playerX ?? 1320;
  let hp = options.hp ?? maxHp;
  let t = 0;
  let pendingAttack = null;
  let busyLeft = 0;
  let lastFinish = null; // {t, phase} of the latest acknowledged action
  const log = [];
  const states = [];
  const attacks = [];
  const roars = [];

  for (let i = 0; i < steps; i++) {
    if (options.playerStep) {
      playerX = options.playerStep({ t, i, bossX, playerX, rng, arena });
      playerX = clamp(playerX, arena.left, arena.right);
    }
    if (options.hpStep) hp = options.hpStep({ t, i, hp, maxHp, ai });

    if (staggerAt.has(i)) {
      ai.onStagger(staggerAt.get(i));
      pendingAttack = null;
    }
    if (parryAt.has(i)) ai.onParry();

    const intent = ai.update(dt, { bossX, playerX, hp, maxHp });
    t += dt;
    const state = ai.getState();
    log.push(intent);
    states.push(state);
    assertIntentShape(intent, allowedIds, { roarDuration: options.roarDuration });

    if (intent.action === 'move') {
      bossX = clamp(bossX + intent.dir * intent.speed * dt, arena.left, arena.right);
    } else if (intent.action === 'attack') {
      const dist = Math.abs(playerX - bossX);
      if (checkRanges && Object.prototype.hasOwnProperty.call(DEFAULT_RANGES, intent.attackId)) {
        const range = effectiveRange(intent.attackId, intent.phase);
        assert.ok(
          dist >= range[0] - 1e-9 && dist <= range[1] + 1e-9,
          `attack ${intent.attackId} out of range: dist=${dist}, range=${range}`
        );
        if (intent.phase === 1) {
          assert.ok(!P2_ONLY_IDS.includes(intent.attackId), `P1 used ${intent.attackId}`);
        }
      }
      if (lastFinish) {
        const minWait = lastFinish.phase === 2 ? minWaitP2 : minWaitP1;
        assert.ok(
          t - lastFinish.t >= minWait - 1e-6,
          `attack started too soon after finish: ${(t - lastFinish.t).toFixed(4)}s < ${minWait}s`
        );
      }
      attacks.push({
        step: i,
        t,
        id: intent.attackId,
        phase: intent.phase,
        dist,
        bossX,
        playerX,
        hp
      });
      pendingAttack = intent.attackId;
      busyLeft = busyFor(intent.attackId, intent.phase);
    } else if (intent.action === 'busy') {
      if (pendingAttack && state.busyReason === 'attack') {
        busyLeft -= dt;
        if (busyLeft <= 1e-9) {
          ai.onAttackFinished({ hp, maxHp });
          lastFinish = { t, phase: ai.getState().phase };
          pendingAttack = null;
        }
      }
    } else if (intent.action === 'roar') {
      roars.push({ step: i, t });
      let left = intent.duration;
      while (left > 1e-9 && i < steps - 1) {
        const busy = ai.update(dt, { bossX, playerX, hp, maxHp });
        i += 1;
        t += dt;
        log.push(busy);
        states.push(ai.getState());
        assert.deepEqual(busy, { action: 'busy' });
        left -= dt;
      }
      ai.onRoarFinished();
      // The post-roar decision wait uses the (now) phase-2 range.
      lastFinish = { t, phase: 2 };
      pendingAttack = null;
    } else if (intent.action === 'dead') {
      pendingAttack = null;
    }
  }

  return {
    log,
    states,
    attacks,
    roars,
    ai,
    t,
    bossX,
    playerX,
    hp,
    finalState: ai.getState()
  };
}

/* ------------------------------------------------------------------ */
/* 1. Exports, defaults, snapshots                                     */
/* ------------------------------------------------------------------ */

test('exports: AV.BossAI, AV.BOSS_CHALLENGE and default attack table match the contract', () => {
  assert.ok(AV && typeof AV === 'object', 'globalThis.AV must exist after require');
  assert.equal(typeof AV.BossAI, 'function');
  assert.equal(AV.BossAI, BossAI);
  assert.equal(required.BossAI, BossAI);
  assert.equal(AV.BOSS_CHALLENGE, BOSS_CHALLENGE);

  assert.deepEqual(BOSS_CHALLENGE, {
    id: 'boss_parry_2',
    name: '逆火之躯',
    requiredParries: 2,
    passiveId: 'counter_ember',
    description: '在单场无冠者 Boss 战中成功弹反 2 次，解锁被动「逆火之躯」'
  });
  assert.equal(BOSS_CHALLENGE.requiredParries, 2);
  assert.equal(BOSS_CHALLENGE.passiveId, 'counter_ember');

  assert.equal(BOSS_DEFAULT_ATTACKS.length, 5);
  const byId = Object.fromEntries(BOSS_DEFAULT_ATTACKS.map((a) => [a.id, a]));
  assert.deepEqual(Object.keys(byId).sort(), [...ALL_DEFAULT_IDS].sort());

  assert.deepEqual(byId.double_slash.phases, [1, 2]);
  assert.equal(byId.double_slash.minRange, 35);
  assert.equal(byId.double_slash.maxRange, 95);
  assert.equal(byId.double_slash.weight, 3);
  assert.equal(byId.double_slash.cooldown, 1.5);

  assert.deepEqual(byId.lunge_slash.phases, [1, 2]);
  assert.equal(byId.lunge_slash.minRange, 85);
  assert.equal(byId.lunge_slash.maxRange, 220);
  assert.ok(byId.lunge_slash.cooldown > 0 && byId.lunge_slash.weight > 0);

  assert.deepEqual(byId.ground_slam.phases, [1, 2]);
  assert.equal(byId.ground_slam.minRange, 0);
  assert.equal(byId.ground_slam.maxRange, 110);
  assert.equal(byId.ground_slam.maxRangeP2, 124);
  assert.ok(byId.ground_slam.cooldown > 0 && byId.ground_slam.weight > 0);

  assert.deepEqual(byId.crown_breaker.phases, [2]);
  assert.equal(byId.crown_breaker.minRange, 30);
  assert.equal(byId.crown_breaker.maxRange, 100);
  assert.ok(byId.crown_breaker.cooldown > 0 && byId.crown_breaker.weight > 0);

  assert.deepEqual(byId.ember_rain.phases, [2]);
  assert.equal(byId.ember_rain.minRange, 70);
  assert.equal(byId.ember_rain.maxRange, 320);
  assert.equal(byId.ember_rain.parryable, false);
  assert.ok(byId.ember_rain.cooldown > 0 && byId.ember_rain.weight > 0);

  // Default table must be immutable / not shared with instance internals.
  assert.ok(Object.isFrozen(BOSS_DEFAULT_ATTACKS));
  assert.ok(Object.isFrozen(BOSS_DEFAULT_ATTACKS[0]));
});

test('constructor defaults and option overrides are reflected in a defensive getState snapshot', () => {
  const ai = new BossAI();
  const s = ai.getState();

  // Required snapshot fields.
  for (const field of [
    'phase', 'busy', 'busyReason', 'mode', 'currentAttack', 'timer', 'idleTimer',
    'parryPressure', 'seedState', 'attacksUsed', 'roarDone', 'lastAttackId'
  ]) {
    assert.ok(Object.prototype.hasOwnProperty.call(s, field), `getState missing ${field}`);
  }
  assert.equal(s.phase, 1);
  assert.equal(s.busy, false);
  assert.equal(s.busyReason, null);
  assert.equal(s.currentAttack, null);
  assert.equal(s.timer, 0);
  assert.equal(s.idleTimer, 0);
  assert.equal(s.parryPressure, 0);
  assert.equal(s.seedState, 20260717);
  assert.equal(s.attacksUsed, 0);
  assert.equal(s.roarDone, false);
  assert.equal(s.lastAttackId, null);
  assert.equal(s.hp, 330);
  assert.equal(s.maxHp, 330);
  assert.equal(s.dead, false);
  assert.equal(s.attackHistory.length, 0);
  for (const id of ALL_DEFAULT_IDS) assert.equal(s.cooldowns[id], 0);

  // getState is a copy: mutating it must not leak into internal state.
  s.phase = 2;
  s.busy = true;
  s.hp = 1;
  s.cooldowns.double_slash = 99;
  s.attackHistory.push('hacked');
  const clean = ai.getState();
  assert.equal(clean.phase, 1);
  assert.equal(clean.busy, false);
  assert.equal(clean.hp, 330);
  assert.equal(clean.cooldowns.double_slash, 0);
  assert.deepEqual(clean.attackHistory, []);

  // Option overrides.
  const custom = new BossAI({
    seed: 7,
    maxHp: 500,
    phase2Threshold: 0.4,
    moveSpeed: 10,
    idleMinP1: 0.1,
    idleMaxP1: 0.2,
    idleMinP2: 0.05,
    idleMaxP2: 0.08,
    attacks: [{ id: 'only', phases: [1], minRange: 0, maxRange: 100, weight: 1, cooldown: 0.4 }],
    arena: { left: 0, right: 100 }
  });
  const cs = custom.getState();
  assert.equal(cs.maxHp, 500);
  assert.equal(cs.hp, 500);
  assert.equal(cs.seedState, 7);
  assert.deepEqual(Object.keys(cs.cooldowns), ['only']);
  assert.equal(cs.attackHistory.length, 0);

  assert.equal(new BossAI({ seed: 0 }).getState().seedState, 0);
  assert.equal(new BossAI({ seed: 'not-a-seed' }).getState().seedState, 20260717);
});

/* ------------------------------------------------------------------ */
/* 2. Initial approach + first attack                                  */
/* ------------------------------------------------------------------ */

test('initial 1450/1320 fight: opens with move(-1), closes in, then attacks with a legal P1 move', () => {
  const firstAi = new BossAI();
  const first = firstAi.update(DT, { bossX: 1450, playerX: 1320, hp: 380, maxHp: 380 });
  assert.deepEqual(first, { action: 'move', dir: -1, speed: 46, facing: -1, phase: 1 });
  assert.equal(firstAi.getState().busy, false);
  assertIntentShape(first);

  // Simulate the lead moving the boss from the returned move intents.
  const ai = new BossAI();
  let bossX = 1450;
  let attack = null;
  const actions = [];
  for (let i = 0; i < 240; i++) {
    const r = ai.update(DT, { bossX, playerX: 1320, hp: 380, maxHp: 380 });
    actions.push(r.action);
    assertIntentShape(r);
    if (r.action === 'move') {
      assert.equal(r.dir, -1);
      bossX = Math.max(1300, bossX + r.dir * r.speed * DT);
    }
    if (r.action === 'attack') {
      attack = { r, dist: Math.abs(1320 - bossX), bossX };
      break;
    }
  }
  assert.ok(attack, 'boss should attack after closing in');
  assert.ok(P1_IDS.includes(attack.r.attackId), `P1 attack expected, got ${attack.r.attackId}`);
  const range = DEFAULT_RANGES[attack.r.attackId];
  assert.ok(attack.dist >= range[0] && attack.dist <= range[1], `dist ${attack.dist} not in ${range}`);
  assert.equal(attack.r.phase, 1);
  assert.equal(attack.r.facing, -1);
  assert.ok(actions.slice(0, 5).every((a) => a === 'move'), 'opening should walk in, not idle or attack');
  assert.ok(actions.filter((a) => a === 'move').length >= 10);
  assert.ok(bossX < 1450);

  // Same start, but the lead keeps bossX fixed: the opening timer expires and
  // the boss attacks from 130px (lunge_slash / ground_slam are in range there).
  const fixedAi = new BossAI();
  const fixedActions = [];
  let fixedAttack = null;
  for (let i = 0; i < 240; i++) {
    const r = fixedAi.update(DT, { bossX: 1450, playerX: 1320, hp: 380, maxHp: 380 });
    fixedActions.push(r.action);
    if (r.action === 'attack') {
      fixedAttack = r;
      break;
    }
  }
  assert.ok(fixedAttack, 'fixed-position boss should still attack after the opening window');
  assert.ok(P1_IDS.includes(fixedAttack.attackId));
  assert.equal(fixedActions[0], 'move');
  assert.ok(fixedActions.slice(0, 10).every((a) => a === 'move'));
});

/* ------------------------------------------------------------------ */
/* 3. Determinism                                                      */
/* ------------------------------------------------------------------ */

test('same seed + same 1000-step scripted fight => identical intents/states; reset replays identically; Math.random is never used', () => {
  const fightOptions = {
    steps: 1000,
    bossX: 1450,
    playerX: 1320,
    seed: 20260717,
    playerStep: ({ t, bossX, playerX, rng, arena }) =>
      clamp(bossX + Math.sin(t * 1.9) * 110 + (rng() - 0.5) * 50, arena.left, arena.right),
    hpStep: ({ t, hp }) => {
      if (t > 4.5 && hp > 185) return 185;
      if (t > 11.0 && hp > 100) return 100;
      if (t > 14.5 && hp > 0) return 0;
      return hp;
    },
    parrySteps: [90, 150, 151, 300, 480, 700, 820, 821, 900],
    staggerSteps: [[420, 0.7], [760, 0.5]],
    scriptSeed: 24680
  };

  const makeAi = () => new BossAI({ seed: fightOptions.seed });
  const originalRandom = Math.random;
  Math.random = () => {
    throw new Error('BossAI must not call Math.random()');
  };

  try {
    const aiA = makeAi();
    const runA1 = driveFight(aiA, fightOptions);
    const aiB = makeAi();
    const runB = driveFight(aiB, fightOptions);

    assert.equal(runA1.log.length, 1000);
    assert.ok(runA1.attacks.length >= 4, 'scripted fight should contain attacks');
    assert.equal(runA1.roars.length, 1, 'scripted fight should trigger exactly one roar');
    assert.ok(runA1.log.some((r) => r.action === 'dead'), 'scripted fight should end in dead');
    assert.deepEqual(runA1.log, runB.log);
    assert.deepEqual(runA1.states, runB.states);
    assert.deepEqual(runA1.attacks, runB.attacks);
    assert.deepEqual(runA1.finalState, runB.finalState);

    // reset() must restore the PRNG sequence and every timer.
    aiA.reset();
    const afterReset = aiA.getState();
    assert.equal(afterReset.phase, 1);
    assert.equal(afterReset.busy, false);
    assert.equal(afterReset.dead, false);
    assert.equal(afterReset.hp, 380);
    assert.equal(afterReset.attacksUsed, 0);
    assert.equal(afterReset.seedState, fightOptions.seed);
    assert.deepEqual(afterReset.cooldowns, makeAi().getState().cooldowns);

    const runA2 = driveFight(aiA, fightOptions);
    assert.deepEqual(runA2.log, runA1.log);
    assert.deepEqual(runA2.states, runA1.states);
    assert.deepEqual(runA2.finalState, runA1.finalState);
  } finally {
    Math.random = originalRandom;
  }
});

test('different seeds can produce different sequences, and the weighted roulette follows weights', () => {
  // Same input, different seeds -> at least two distinct sequences.
  const sequences = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const ai = new BossAI({ seed });
    let bossX = 1400;
    const seq = [];
    const ctx = { bossX, playerX: 1450, hp: 380, maxHp: 380 };
    for (let i = 0; i < 600; i++) {
      const r = ai.update(DT, { ...ctx, bossX });
      assertIntentShape(r);
      if (r.action === 'move') bossX = clamp(bossX + r.dir * r.speed * DT, 1300, 1565);
      if (r.action === 'attack') {
        seq.push(r.attackId);
        ai.onAttackFinished({ hp: 380, maxHp: 380 });
      } else if (r.action === 'busy') {
        // Acknowledge immediately after a couple of busy frames.
        const st = ai.getState();
        if (st.busyReason === 'attack' && st.timer >= 0.05) ai.onAttackFinished({ hp: 380, maxHp: 380 });
      }
    }
    sequences.add(JSON.stringify(seq));
  }
  assert.ok(sequences.size > 1, 'different seeds should be able to diverge');

  // First-attack distribution for weights 5:1:1 (all three in range).
  const attacks = [
    { id: 'weighted_a', phases: [1, 2], minRange: 0, maxRange: 200, weight: 5, cooldown: 1 },
    { id: 'weighted_b', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 1 },
    { id: 'weighted_c', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 1 }
  ];
  const counts = { weighted_a: 0, weighted_b: 0, weighted_c: 0 };
  const total = 700;
  for (let seed = 1; seed <= total; seed++) {
    const ai = new BossAI({ seed, attacks, openingDuration: 0 });
    const r = ai.update(DT, ctxOf({ hp: 380 }));
    assert.equal(r.action, 'attack');
    counts[r.attackId] += 1;
  }
  assert.ok(counts.weighted_a > counts.weighted_b * 2, `counts=${JSON.stringify(counts)}`);
  assert.ok(counts.weighted_a > counts.weighted_c * 2, `counts=${JSON.stringify(counts)}`);
  assert.ok(counts.weighted_b > 0 && counts.weighted_c > 0, `all candidates should be reachable: ${JSON.stringify(counts)}`);
  const ratio = counts.weighted_a / total;
  assert.ok(ratio > 0.6 && ratio < 0.83, `weight 5/7 should win ~71%, got ${ratio.toFixed(3)}`);
});

test('attack selection avoids repeating the last attack (alternates with two choices, never repeats with three)', () => {
  const two = [
    { id: 'dup_a', phases: [1, 2], minRange: 0, maxRange: 200, weight: 3, cooldown: 0.1 },
    { id: 'dup_b', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.1 }
  ];
  const runTwo = driveFight(new BossAI({
    seed: 42,
    attacks: two,
    openingDuration: 0,
    idleMinP1: 0.05,
    idleMaxP1: 0.05,
    idleMinP2: 0.05,
    idleMaxP2: 0.05
  }), {
    steps: 600,
    bossX: 1400,
    playerX: 1450,
    allowedIds: ['dup_a', 'dup_b'],
    busyFor: () => 0.1,
    minWaitP1: 0.05,
    minWaitP2: 0.05
  });
  assert.ok(runTwo.attacks.length >= 20, `expected many attacks, got ${runTwo.attacks.length}`);
  const idsTwo = runTwo.attacks.map((a) => a.id);
  for (let i = 1; i < idsTwo.length; i++) {
    assert.notEqual(idsTwo[i], idsTwo[i - 1], `two-attack pool repeated ${idsTwo[i]} at index ${i}`);
  }
  // With exactly two candidates the other attack is forced every time.
  assert.deepEqual(idsTwo.slice(0, 6), idsTwo.slice(0, 2).concat(idsTwo.slice(0, 2), idsTwo.slice(0, 2)));

  const three = [
    { id: 'tri_a', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.1 },
    { id: 'tri_b', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.1 },
    { id: 'tri_c', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.1 }
  ];
  const runThree = driveFight(new BossAI({
    seed: 4242,
    attacks: three,
    openingDuration: 0,
    idleMinP1: 0.02,
    idleMaxP1: 0.02,
    idleMinP2: 0.02,
    idleMaxP2: 0.02
  }), {
    steps: 600,
    bossX: 1400,
    playerX: 1450,
    allowedIds: ['tri_a', 'tri_b', 'tri_c'],
    busyFor: () => 0.05,
    minWaitP1: 0.02,
    minWaitP2: 0.02
  });
  assert.ok(runThree.attacks.length >= 30);
  const idsThree = runThree.attacks.map((a) => a.id);
  for (let i = 1; i < idsThree.length; i++) {
    assert.notEqual(idsThree[i], idsThree[i - 1], `three-attack pool repeated ${idsThree[i]} at index ${i}`);
  }
  assert.equal(new Set(idsThree).size, 3, 'all three candidates should be used over time');
});

/* ------------------------------------------------------------------ */
/* 4. Range / phase constraints                                        */
/* ------------------------------------------------------------------ */

test('at 35px the boss never selects ember_rain or lunge_slash; P1 never selects P2-only attacks', () => {
  // Phase 1, 35px away, stationary player.
  const p1 = driveFight(new BossAI({ seed: 20260717 }), {
    steps: 1500,
    bossX: 1400,
    playerX: 1435,
    hp: 380
  });
  assert.ok(p1.attacks.length >= 5, `expected several P1 attacks, got ${p1.attacks.length}`);
  const p1Ids = new Set(p1.attacks.map((a) => a.id));
  for (const id of p1Ids) {
    assert.ok(P1_IDS.includes(id), `35px P1 used illegal attack ${id}`);
    assert.ok(!P2_ONLY_IDS.includes(id), `P1 used P2-only attack ${id}`);
    assert.ok(id !== 'lunge_slash' && id !== 'ember_rain');
  }
  assert.ok(p1Ids.has('double_slash') && p1Ids.has('ground_slam'), `unexpected P1 set ${[...p1Ids]}`);
  assert.ok(p1.attacks.every((a) => a.phase === 1));
  assert.equal(p1.roars.length, 0);

  // Phase 2, 35px away. crown_breaker is allowed (30-100) but lunge/ember are not.
  const p2 = driveFight(new BossAI({ seed: 20260717 }), {
    steps: 1800,
    bossX: 1400,
    playerX: 1435,
    hp: 165
  });
  assert.equal(p2.roars.length, 1, 'entering at 50% HP should roar once first');
  assert.ok(p2.attacks.length >= 5, `expected several P2 attacks, got ${p2.attacks.length}`);
  const p2Ids = new Set(p2.attacks.map((a) => a.id));
  for (const id of p2Ids) {
    assert.ok(['double_slash', 'ground_slam', 'crown_breaker'].includes(id), `35px P2 used illegal attack ${id}`);
  }
  assert.ok(p2Ids.has('crown_breaker'), `crown_breaker should be reachable at 35px: ${[...p2Ids]}`);
  assert.ok(p2.attacks.every((a) => a.phase === 2));
});

test('phase filtering and P2-only unlocks are enforced with custom attack tables', () => {
  const table = [
    { id: 'double_slash', phases: [1], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.2 },
    { id: 'lunge_slash', phases: [1], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.2 },
    { id: 'ground_slam', phases: [1], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.2 },
    { id: 'crown_breaker', phases: [2], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.2 },
    { id: 'ember_rain', phases: [2], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.2 }
  ];
  const aiOpts = {
    seed: 99,
    attacks: table,
    openingDuration: 0,
    idleMinP1: 0.05,
    idleMaxP1: 0.05,
    idleMinP2: 0.05,
    idleMaxP2: 0.05
  };
  const common = {
    steps: 900,
    bossX: 1400,
    playerX: 1450,
    busyFor: () => 0.1,
    minWaitP1: 0.05,
    minWaitP2: 0.05,
    checkRanges: false // this table deliberately overrides all ranges to 0-200
  };

  const runP1 = driveFight(new BossAI(aiOpts), { ...common, hp: 380 });
  assert.ok(runP1.attacks.length >= 10);
  for (const a of runP1.attacks) {
    assert.ok(P1_IDS.includes(a.id), `P1 picked ${a.id}`);
    assert.equal(a.phase, 1);
  }

  const runP2 = driveFight(new BossAI(aiOpts), { ...common, hp: 160 });
  assert.equal(runP2.roars.length, 1);
  assert.ok(runP2.attacks.length >= 10);
  for (const a of runP2.attacks) {
    assert.ok(P2_ONLY_IDS.includes(a.id), `P2 picked ${a.id}`);
    assert.equal(a.phase, 2);
  }
  const ids = new Set(runP2.attacks.map((a) => a.id));
  assert.ok(ids.has('crown_breaker') && ids.has('ember_rain'), `both P2 moves should appear: ${[...ids]}`);
});

test('phase 2 extends ground_slam reach by 15% (115 -> 132.25)', () => {
  const attacks = [{
    id: 'slam2',
    phases: [1, 2],
    minRange: 0,
    maxRange: 115,
    maxRangeP2: 115 * 1.15,
    weight: 1,
    cooldown: 0.1
  }];
  const opts = {
    seed: 5,
    attacks,
    openingDuration: 0,
    idleMinP1: 0.05,
    idleMaxP1: 0.05,
    idleMinP2: 0.05,
    idleMaxP2: 0.05
  };
  const farCtx = { bossX: 1400, playerX: 1520, hp: 380, maxHp: 380 }; // 120px away

  // P1: 120 > 115, so the boss must close in instead of attacking.
  const p1 = new BossAI(opts);
  const p1First = p1.update(DT, farCtx);
  assert.deepEqual(p1First, { action: 'move', dir: 1, speed: 46, facing: 1, phase: 1 });

  // P2: 120 <= 132.25, so ground_slam is selectable from the same distance.
  const p2 = new BossAI(opts);
  const roar = p2.update(DT, { ...farCtx, hp: 160 });
  assert.deepEqual(roar, { action: 'roar', phase: 2, duration: 1.15 });
  p2.onRoarFinished();
  let attack = null;
  for (let i = 0; i < 60; i++) {
    const r = p2.update(DT, { ...farCtx, hp: 160 });
    if (r.action === 'attack') {
      attack = r;
      break;
    }
    assert.equal(r.action, 'idle');
  }
  assert.ok(attack, 'P2 ground_slam should reach 120px');
  assert.deepEqual(attack, { action: 'attack', attackId: 'slam2', facing: 1, phase: 2 });

  // In P1 the same attack is not selectable until the boss closes in.
  const p1b = new BossAI(opts);
  let p1Attack = null;
  let bossX = 1400;
  for (let i = 0; i < 120; i++) {
    const r = p1b.update(DT, { ...farCtx, bossX });
    if (r.action === 'move') bossX += r.dir * r.speed * DT;
    if (r.action === 'attack') {
      p1Attack = r;
      break;
    }
  }
  assert.ok(p1Attack);
  assert.ok(120 - (bossX - 1400) <= 115 + 1e-6, 'P1 must close to within 115px before slamming');
});

/* ------------------------------------------------------------------ */
/* 5. Cooldown / idle / move / close-range fallbacks                   */
/* ------------------------------------------------------------------ */

test('close-range and cooldown fallbacks: face-hugging and in-range cooldowns idle, out-of-range moves, arena edges idle', () => {
  // Only a 35-95 attack: at 20px there is no candidate and moving closer would
  // be pointless, so the boss waits (never returns move / attack).
  const onlyDouble = [{
    id: 'double_slash', phases: [1, 2], minRange: 35, maxRange: 95, weight: 1, cooldown: 5
  }];
  const hugAi = new BossAI({
    seed: 11,
    attacks: onlyDouble,
    openingDuration: 0,
    idleMinP1: 0.05,
    idleMaxP1: 0.05
  });
  for (let i = 0; i < 120; i++) {
    const r = hugAi.update(DT, ctxOf({ bossX: 1400, playerX: 1420, hp: 380 }));
    assert.deepEqual(r, { action: 'idle', facing: 1, phase: 1 });
  }

  // At 35px: attack, finish, then every in-range attack is on cooldown -> idle
  // (not move) until the 5s cooldown expires, then attack again.
  const cdAi = new BossAI({
    seed: 11,
    attacks: onlyDouble,
    openingDuration: 0,
    idleMinP1: 0.05,
    idleMaxP1: 0.05
  });
  const cdCtx = ctxOf({ bossX: 1400, playerX: 1435, hp: 380 });
  const first = cdAi.update(DT, cdCtx);
  assert.deepEqual(first, { action: 'attack', attackId: 'double_slash', facing: 1, phase: 1 });
  const fin = cdAi.onAttackFinished({ hp: 380, maxHp: 380 });
  assert.equal(fin.cooldowns.double_slash, 5);
  assert.equal(fin.busy, false);

  let elapsed = 0;
  let nextAttackAt = null;
  let idleFrames = 0;
  for (let i = 0; i < 400; i++) {
    const r = cdAi.update(DT, cdCtx);
    elapsed += DT;
    if (r.action === 'attack') {
      nextAttackAt = elapsed;
      assert.equal(r.attackId, 'double_slash');
      break;
    }
    assert.deepEqual(r, { action: 'idle', facing: 1, phase: 1 }, 'in-range cooldown must idle, not move');
    idleFrames += 1;
  }
  assert.ok(nextAttackAt !== null, 'attack should come back after cooldown');
  assert.ok(nextAttackAt >= 5 - 1e-6, `cooldown started after attack end; got ${nextAttackAt}`);
  assert.ok(nextAttackAt < 5.2, `cooldown should not be much longer than 5s; got ${nextAttackAt}`);
  assert.ok(idleFrames >= 290, `expected idle during cooldown, got ${idleFrames} frames`);

  // Face-hugging with a melee slam cooling down and a 35-95 slash out of range.
  const slamAndDouble = [
    { id: 'ground_slam', phases: [1, 2], minRange: 0, maxRange: 100, weight: 1, cooldown: 5 },
    { id: 'double_slash', phases: [1, 2], minRange: 35, maxRange: 95, weight: 1, cooldown: 0.1 }
  ];
  const slamAi = new BossAI({
    seed: 12,
    attacks: slamAndDouble,
    openingDuration: 0,
    idleMinP1: 0.05,
    idleMaxP1: 0.05
  });
  const slamCtx = ctxOf({ bossX: 1400, playerX: 1420, hp: 380 });
  const slamFirst = slamAi.update(DT, slamCtx);
  assert.deepEqual(slamFirst, { action: 'attack', attackId: 'ground_slam', facing: 1, phase: 1 });
  slamAi.onAttackFinished({ hp: 380, maxHp: 380 });
  for (let i = 0; i < 120; i++) {
    const r = slamAi.update(DT, slamCtx);
    assert.deepEqual(r, { action: 'idle', facing: 1, phase: 1 }, 'face-hug + cooldown must idle, not lunge in');
  }

  // Out of every range -> move toward the player.
  const farAi = new BossAI({
    seed: 13,
    attacks: onlyDouble,
    openingDuration: 0,
    idleMinP1: 0.05,
    idleMaxP1: 0.05
  });
  assert.deepEqual(
    farAi.update(DT, ctxOf({ bossX: 1400, playerX: 1550, hp: 380 })),
    { action: 'move', dir: 1, speed: 46, facing: 1, phase: 1 }
  );
  // Boss already passed the player (boss on the right, player on the left,
  // still outside the 35-95 range) -> direction flips to -1.
  assert.deepEqual(
    farAi.update(DT, ctxOf({ bossX: 1500, playerX: 1380, hp: 380 })),
    { action: 'move', dir: -1, speed: 46, facing: -1, phase: 1 }
  );

  // Arena edges: would move outward -> idle instead; not at edge -> move.
  const farOnly = [{
    id: 'far_only', phases: [1, 2], minRange: 200, maxRange: 300, weight: 1, cooldown: 1
  }];
  const edgeAi = new BossAI({ seed: 14, attacks: farOnly, openingDuration: 0 });
  assert.deepEqual(
    edgeAi.update(DT, { bossX: 1300, playerX: 1200, hp: 380, maxHp: 380 }),
    { action: 'idle', facing: -1, phase: 1 },
    'at left arena edge, dir=-1 must not move'
  );
  assert.deepEqual(
    edgeAi.update(DT, { bossX: 1305, playerX: 1205, hp: 380, maxHp: 380 }),
    { action: 'move', dir: -1, speed: 46, facing: -1, phase: 1 }
  );
  assert.deepEqual(
    edgeAi.update(DT, { bossX: 1565, playerX: 1665, hp: 380, maxHp: 380 }),
    { action: 'idle', facing: 1, phase: 1 },
    'at right arena edge, dir=+1 must not move'
  );
  assert.deepEqual(
    edgeAi.update(DT, { bossX: 1560, playerX: 1660, hp: 380, maxHp: 380 }),
    { action: 'move', dir: 1, speed: 46, facing: 1, phase: 1 }
  );
  // Outside the left edge but the player is to the right: moving back in is fine.
  assert.deepEqual(
    edgeAi.update(DT, { bossX: 1290, playerX: 1400, hp: 380, maxHp: 380 }),
    { action: 'move', dir: 1, speed: 46, facing: 1, phase: 1 }
  );
});

test('attack stays busy until onAttackFinished/notifyAttackEnd, then waits before the next attack', () => {
  const attacks = [{ id: 'jab', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.6 }];
  const ai = new BossAI({
    seed: 21,
    attacks,
    openingDuration: 0,
    idleMinP1: 0.65,
    idleMaxP1: 0.95
  });
  const ctx = ctxOf({ bossX: 1400, playerX: 1450, hp: 380 });

  const first = ai.update(DT, ctx);
  assert.deepEqual(first, { action: 'attack', attackId: 'jab', facing: 1, phase: 1 });
  let st = ai.getState();
  assert.equal(st.busy, true);
  assert.equal(st.busyReason, 'attack');
  assert.equal(st.currentAttack, 'jab');
  assert.equal(st.lastAttackId, 'jab');
  assert.equal(st.attacksUsed, 1);
  assert.deepEqual(st.attackHistory, ['jab']);
  assert.equal(st.idleTimer, 0);

  // No acknowledgement -> busy forever, no extra attacks, no cooldown yet.
  for (let i = 0; i < 240; i++) {
    assert.deepEqual(ai.update(DT, ctx), { action: 'busy' });
  }
  st = ai.getState();
  assert.equal(st.busy, true);
  assert.equal(st.attacksUsed, 1);
  assert.equal(st.cooldowns.jab, 0, 'cooldown must only start once the attack has finished');

  const fin = ai.onAttackFinished({ hp: 380, maxHp: 380 });
  assert.deepEqual(fin, ai.getState());
  assert.equal(fin.busy, false);
  assert.equal(fin.busyReason, null);
  assert.equal(fin.currentAttack, null);
  assert.equal(fin.mode, 'waiting');
  assert.ok(fin.idleTimer >= 0.65 - 1e-9 && fin.idleTimer <= 0.95 + 1e-9, `idleTimer=${fin.idleTimer}`);
  assert.equal(fin.cooldowns.jab, 0.6);

  let elapsed = 0;
  let idleFrames = 0;
  let secondAt = null;
  for (let i = 0; i < 200; i++) {
    const r = ai.update(DT, ctx);
    elapsed += DT;
    if (r.action === 'attack') {
      secondAt = elapsed;
      assert.deepEqual(r, { action: 'attack', attackId: 'jab', facing: 1, phase: 1 });
      break;
    }
    assert.deepEqual(r, { action: 'idle', facing: 1, phase: 1 });
    idleFrames += 1;
  }
  assert.ok(secondAt !== null, 'a second attack should appear after the wait');
  assert.ok(secondAt >= fin.idleTimer - 1e-6, `second attack at ${secondAt}, wait was ${fin.idleTimer}`);
  assert.ok(secondAt < fin.idleTimer + 0.05, `second attack came too late: ${secondAt} vs ${fin.idleTimer}`);
  assert.ok(idleFrames >= 39, `expected at least ~0.65s of idle frames, got ${idleFrames}`);
  assert.equal(ai.getState().attacksUsed, 2);

  // notifyAttackEnd is an alias of onAttackFinished.
  const aliasFin = ai.notifyAttackEnd({ hp: 380, maxHp: 380 });
  assert.deepEqual(aliasFin, ai.getState());
  assert.equal(aliasFin.busy, false);
  assert.ok(aliasFin.idleTimer >= 0.65 - 1e-9 && aliasFin.idleTimer <= 0.95 + 1e-9);
  assert.equal(typeof BossAI.prototype.notifyAttackEnd, 'function');
});

test('phase 2: idle wait 0.55-0.80s, cooldown x0.86 and move speed x1.18 apply only after roar', () => {
  const attacks = [{ id: 'jab', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 2.0 }];
  const ai = new BossAI({
    seed: 31,
    attacks,
    openingDuration: 0,
    idleMinP1: 0.5,
    idleMaxP1: 0.5,
    idleMinP2: 0.4,
    idleMaxP2: 0.4
  });
  const ctx = { bossX: 1400, playerX: 1450, hp: 330, maxHp: 330 };

  // P1 attack -> finish with HP crossing 50% -> cooldown is still full (P1).
  let r = ai.update(DT, ctx);
  assert.deepEqual(r, { action: 'attack', attackId: 'jab', facing: 1, phase: 1 });
  let st = ai.onAttackFinished({ hp: 150 });
  assert.equal(st.phase, 1);
  assert.equal(st.idleTimer, 0.5);
  assert.equal(st.cooldowns.jab, 2.0, 'P1 cooldown is not discounted');
  assert.equal(st.roarPending, true);

  // Next update: roar; busy for the full duration (~1.15s) while cooldown ticks.
  r = ai.update(DT, { ...ctx, hp: 150 });
  assert.deepEqual(r, { action: 'roar', phase: 2, duration: 1.15 });
  let busyFrames = 0;
  for (let i = 0; i < 90; i++) {
    const b = ai.update(DT, { ...ctx, hp: 150 });
    assert.deepEqual(b, { action: 'busy' });
    busyFrames += 1;
  }
  assert.equal(busyFrames, 90, 'roar stays busy until onRoarFinished, even past 1.15s');
  st = ai.getState();
  assert.equal(st.busy, true);
  assert.equal(st.busyReason, 'roar');
  assert.equal(st.timer, 0, 'roar timer stops at 0 while waiting for acknowledgement');
  assert.ok(st.cooldowns.jab < 0.9, 'cooldowns keep ticking during the roar');

  st = ai.onRoarFinished();
  assert.equal(st.phase, 2);
  assert.equal(st.busy, false);
  assert.equal(st.roarDone, true);
  assert.equal(st.idleTimer, 0.4);
  const cdAtRoarEnd = st.cooldowns.jab;
  assert.ok(cdAtRoarEnd > 0.4, `remaining P1 cooldown should outlast the 0.4s idle wait, got ${cdAtRoarEnd}`);

  // After the roar: P2 idle wait is 0.4s, but the remaining P1 cooldown still gates.
  let elapsed = 0;
  let p2Attack = null;
  for (let i = 0; i < 200; i++) {
    r = ai.update(DT, { ...ctx, hp: 150 });
    elapsed += DT;
    if (r.action === 'attack') {
      p2Attack = r;
      break;
    }
    assert.deepEqual(r, { action: 'idle', facing: 1, phase: 2 });
  }
  assert.ok(p2Attack, 'P2 attack should happen');
  assert.equal(p2Attack.phase, 2);
  assert.ok(
    elapsed >= cdAtRoarEnd - 1e-6 && elapsed < cdAtRoarEnd + 0.05,
    `expected cooldown-gated attack after ${cdAtRoarEnd.toFixed(4)}s, got ${elapsed.toFixed(4)}s`
  );

  // P2 finish -> cooldown x0.8 and P2 idle wait.
  st = ai.onAttackFinished({ hp: 150 });
  assert.equal(st.busy, false);
  assert.ok(Math.abs(st.cooldowns.jab - 2.0 * 0.86) < 1e-9, `P2 cooldown=${st.cooldowns.jab}`);
  assert.equal(st.idleTimer, 0.4);

  elapsed = 0;
  let secondP2 = null;
  for (let i = 0; i < 200; i++) {
    r = ai.update(DT, { ...ctx, hp: 150 });
    elapsed += DT;
    if (r.action === 'attack') {
      secondP2 = r;
      break;
    }
    assert.equal(r.action, 'idle');
  }
  assert.ok(secondP2);
  assert.ok(elapsed >= 2.0 * 0.86 - 1e-6 && elapsed < 2.0 * 0.86 + 0.1, `P2 cooldown 1.72s should gate the next attack, got ${elapsed}`);

  // P2 move speed x1.25 once roar is done.
  const shortAttack = [{
    id: 'short', phases: [1, 2], minRange: 0, maxRange: 50, weight: 1, cooldown: 5
  }];
  const moveOpts = {
    seed: 32,
    attacks: shortAttack,
    openingDuration: 0,
    idleMinP1: 0.1,
    idleMaxP1: 0.1,
    idleMinP2: 0.1,
    idleMaxP2: 0.1
  };
  const farCtx = { bossX: 1350, playerX: 1550, hp: 380, maxHp: 380 }; // 200px, out of 0-50
  const p1Mover = new BossAI(moveOpts);
  assert.deepEqual(
    p1Mover.update(DT, farCtx),
    { action: 'move', dir: 1, speed: 46, facing: 1, phase: 1 }
  );

  const p2Mover = new BossAI(moveOpts);
  const roar = p2Mover.update(DT, { ...farCtx, hp: 160 });
  assert.equal(roar.action, 'roar');
  p2Mover.onRoarFinished();
  let moveIntent = null;
  for (let i = 0; i < 30; i++) {
    const m = p2Mover.update(DT, { ...farCtx, hp: 160 });
    if (m.action === 'move') {
      moveIntent = m;
      break;
    }
    assert.deepEqual(m, { action: 'idle', facing: 1, phase: 2 });
  }
  assert.deepEqual(moveIntent, { action: 'move', dir: 1, speed: 46 * 1.18, facing: 1, phase: 2 });
});

/* ------------------------------------------------------------------ */
/* 6. Phase transition / roar / death                                  */
/* ------------------------------------------------------------------ */

test('HP <= 50% triggers a single roar; onRoarFinished sets phase 2 and unlocks P2-only attacks', () => {
  const ai = new BossAI({ seed: 20260717 });
  const farCtx = { bossX: 1450, playerX: 1320, hp: 330, maxHp: 330 };

  // Above threshold: no roar.
  const above = ai.update(DT, { ...farCtx, hp: 166 });
  assert.notEqual(above.action, 'roar');
  assert.equal(ai.getState().phase, 1);

  // Exactly 50%: roar on the very next update.
  const roar = ai.update(DT, { ...farCtx, hp: 165 });
  assert.deepEqual(roar, { action: 'roar', phase: 2, duration: 1.15 });
  let st = ai.getState();
  assert.equal(st.busy, true);
  assert.equal(st.busyReason, 'roar');
  assert.equal(st.mode, 'roar');
  assert.equal(st.phase, 1, 'internal phase flips only in onRoarFinished');
  assert.equal(st.roarDone, false);

  // Roar busy, even past its 1.15s duration.
  for (let i = 0; i < 90; i++) {
    assert.deepEqual(ai.update(0.05, { ...farCtx, hp: 165 }), { action: 'busy' });
  }
  st = ai.getState();
  assert.equal(st.busy, true);
  assert.equal(st.timer, 0);

  // onAttackFinished and onStagger do not interrupt the roar.
  ai.onAttackFinished({ hp: 165 });
  assert.equal(ai.getState().busy, true);
  assert.equal(ai.getState().busyReason, 'roar');
  ai.onStagger(1);
  assert.equal(ai.getState().busy, true);
  assert.equal(ai.getState().busyReason, 'roar');

  // onRoarFinished clears busy, flips phase, sets a P2 wait.
  st = ai.onRoarFinished();
  assert.equal(st.phase, 2);
  assert.equal(st.busy, false);
  assert.equal(st.busyReason, null);
  assert.equal(st.roarDone, true);
  assert.equal(st.roarPending, false);
  assert.equal(st.mode, 'waiting');
  assert.ok(st.idleTimer >= 0.55 - 1e-9 && st.idleTimer <= 0.80 + 1e-9, `P2 idleTimer=${st.idleTimer}`);

  // Calling it again is a no-op.
  const before = ai.getState();
  const again = ai.onRoarFinished();
  assert.equal(again.phase, 2);
  assert.equal(again.idleTimer, before.idleTimer);
  assert.equal(again.seedState, before.seedState);
  assert.equal(again.busy, false);

  // P2 fight from 85px: every attack is phase 2 and both P2-only moves appear;
  // toggling HP around the threshold never roars again.
  const p2Ai = new BossAI({ seed: 20260717 });
  assert.equal(p2Ai.update(DT, { bossX: 1400, playerX: 1485, hp: 165, maxHp: 380 }).action, 'roar');
  assert.equal(p2Ai.onRoarFinished().phase, 2);
  const p2Fight = driveFight(p2Ai, {
    steps: 1400,
    bossX: 1400,
    playerX: 1485,
    hp: 165,
    hpStep: ({ t, hp }) => {
      const cycle = Math.floor(t / 2) % 3;
      if (t < 1) return hp;
      return cycle === 0 ? 190 : cycle === 1 ? 100 : 380;
    }
  });
  assert.equal(p2Fight.roars.length, 0, 'already in phase 2: roar must never fire again');
  assert.ok(p2Fight.attacks.length >= 8);
  assert.ok(p2Fight.attacks.every((a) => a.phase === 2));
  const ids = new Set(p2Fight.attacks.map((a) => a.id));
  assert.ok(ids.has('crown_breaker'), `crown_breaker missing: ${[...ids]}`);
  assert.ok(ids.has('ember_rain'), `ember_rain missing: ${[...ids]}`);
  assert.ok(p2Fight.finalState.phase === 2 && p2Fight.finalState.roarDone === true);
});

test('HP crossing 50% during an attack roars right after onAttackFinished, never mid-attack; idle drops roar immediately', () => {
  const ai = new BossAI({ seed: 20260717 });
  const closeCtx = { bossX: 1400, playerX: 1460, hp: 330, maxHp: 330 };

  const attack = ai.update(DT, closeCtx);
  assert.equal(attack.action, 'attack');
  assert.ok(P1_IDS.includes(attack.attackId));

  // HP drops mid-attack: still busy, no roar interruption.
  for (let i = 0; i < 10; i++) {
    assert.deepEqual(ai.update(DT, { ...closeCtx, hp: 160 }), { action: 'busy' });
  }
  let st = ai.getState();
  assert.equal(st.phase, 1);
  assert.equal(st.roarPending, true);

  // Attack finishes with low HP: next update roars before any new attack.
  st = ai.onAttackFinished({ hp: 160, maxHp: 330 });
  assert.equal(st.busy, false);
  assert.equal(st.phase, 1);
  assert.equal(st.roarPending, true);
  assert.ok(st.idleTimer >= 0.85 - 1e-9 && st.idleTimer <= 1.10 + 1e-9);
  const roar = ai.update(DT, { ...closeCtx, hp: 160 });
  assert.deepEqual(roar, { action: 'roar', phase: 2, duration: 1.15 });
  assert.equal(ai.getState().busyReason, 'roar');
  st = ai.onRoarFinished();
  assert.equal(st.phase, 2);
  assert.equal(st.roarDone, true);

  // Idle wait interrupted by a threshold drop: next update roars, not idle.
  const ai2 = new BossAI({ seed: 5 });
  const first = ai2.update(DT, closeCtx);
  assert.equal(first.action, 'attack');
  ai2.onAttackFinished({ hp: 330, maxHp: 330 });
  assert.deepEqual(ai2.update(DT, { ...closeCtx, hp: 330 }), { action: 'idle', facing: 1, phase: 1 });
  const roar2 = ai2.update(DT, { ...closeCtx, hp: 165 });
  assert.deepEqual(roar2, { action: 'roar', phase: 2, duration: 1.15 });

  // onRoarFinished before any roar does nothing.
  const fresh = new BossAI({ seed: 5 });
  const seedBefore = fresh.getState().seedState;
  const noop = fresh.onRoarFinished();
  assert.equal(noop.phase, 1);
  assert.equal(noop.busy, false);
  assert.equal(noop.roarDone, false);
  assert.equal(noop.idleTimer, 0);
  assert.equal(noop.seedState, seedBefore);

  // onRoarFinished during an attack does nothing.
  const attacker = new BossAI({ seed: 5 });
  assert.equal(attacker.update(DT, closeCtx).action, 'attack');
  const duringAttack = attacker.onRoarFinished();
  assert.equal(duringAttack.busy, true);
  assert.equal(duringAttack.busyReason, 'attack');
  assert.equal(duringAttack.phase, 1);
  assert.equal(duringAttack.roarDone, false);
});

test('death is terminal ({action:"dead"}), ignores every callback, and reset() revives', () => {
  const ai = new BossAI({ seed: 20260717 });
  ai.update(DT, { bossX: 1400, playerX: 1460, hp: 380, maxHp: 380 });

  const dead = ai.update(DT, { bossX: 1400, playerX: 1460, hp: 0, maxHp: 380 });
  assert.deepEqual(dead, { action: 'dead' });
  let st = ai.getState();
  assert.equal(st.dead, true);
  assert.equal(st.busy, false);
  assert.equal(st.mode, 'dead');
  assert.equal(st.currentAttack, null);
  assert.equal(st.hp, 0);

  // Terminal: restoring HP / feeding ctx or callbacks does not revive.
  for (const hp of [380, 100, 0, -5]) {
    assert.deepEqual(ai.update(DT, { bossX: 1400, playerX: 1460, hp, maxHp: 380 }), { action: 'dead' });
  }
  assert.equal(ai.update(DT).action, 'dead');
  ai.notifyHit(380);
  ai.onHit(380);
  ai.onAttackFinished({ hp: 380, maxHp: 380 });
  ai.onRoarFinished();
  ai.onStagger(1);
  assert.deepEqual(ai.onParry(), { nextDelayBonus: 0, parryPressure: 0 });
  st = ai.getState();
  assert.equal(st.dead, true);
  assert.equal(st.phase, 1);
  assert.equal(st.busy, false);
  assert.deepEqual(ai.update(DT, { hp: 380, bossX: 1400, playerX: 1460 }), { action: 'dead' });

  // reset() revives to the initial snapshot.
  st = ai.reset();
  assert.equal(st.dead, false);
  assert.equal(st.hp, 380);
  assert.equal(st.phase, 1);
  assert.equal(st.busy, false);
  assert.equal(st.attacksUsed, 0);
  assert.equal(st.lastAttackId, null);
  assert.equal(st.seedState, 20260717);
  assert.deepEqual(st.attackHistory, []);
  assert.equal(ai.update(DT, { bossX: 1450, playerX: 1320, hp: 380, maxHp: 380 }).action, 'move');

  // Negative HP is also dead; death during a roar clears busy.
  const ai2 = new BossAI({ seed: 9 });
  assert.equal(ai2.update(DT, { bossX: 1400, playerX: 1460, hp: 160, maxHp: 330 }).action, 'roar');
  assert.deepEqual(ai2.update(DT, { bossX: 1400, playerX: 1460, hp: -3, maxHp: 380 }), { action: 'dead' });
  st = ai2.getState();
  assert.equal(st.dead, true);
  assert.equal(st.busy, false);
  assert.equal(st.busyReason, null);
  assert.equal(ai2.onRoarFinished().phase, 1, 'dead boss cannot finish roar');

  // Death reported through onAttackFinished({hp: 0}) is terminal immediately.
  const ai3 = new BossAI({ seed: 10 });
  assert.equal(ai3.update(DT, { bossX: 1400, playerX: 1460, hp: 380, maxHp: 380 }).action, 'attack');
  const deadFin = ai3.onAttackFinished({ hp: 0, maxHp: 380 });
  assert.equal(deadFin.dead, true);
  assert.equal(deadFin.busy, false);
  assert.equal(deadFin.phase, 1);
  assert.deepEqual(ai3.update(DT, { hp: 380, maxHp: 380 }), { action: 'dead' });
  assert.equal(ai3.getState().dead, true);
});

/* ------------------------------------------------------------------ */
/* 7. onParry / onStagger                                              */
/* ------------------------------------------------------------------ */

test('onParry while idle/waiting adds 0.25s; while attacking converts pressure at +0.12s each (cap +0.36s)', () => {
  const attacks = [{ id: 'jab', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.2 }];
  const mkAi = (seed) => new BossAI({
    seed,
    attacks,
    openingDuration: 0,
    idleMinP1: 0.5,
    idleMaxP1: 0.5,
    idleMinP2: 0.3,
    idleMaxP2: 0.3
  });
  const ctx = ctxOf({ bossX: 1400, playerX: 1450, hp: 380 });

  // --- Idle/waiting parry: +0.25s on the next attack.
  const a = mkAi(41);
  const b = mkAi(41);
  assert.equal(a.update(DT, ctx).action, 'attack');
  assert.equal(b.update(DT, ctx).action, 'attack');
  a.onAttackFinished({ hp: 380, maxHp: 380 });
  b.onAttackFinished({ hp: 380, maxHp: 380 });
  assert.equal(a.getState().idleTimer, 0.5);
  assert.equal(b.getState().idleTimer, 0.5);

  const parryIdle = a.onParry();
  assert.deepEqual(parryIdle, { nextDelayBonus: 0.25, parryPressure: 0 });
  assert.ok(Math.abs(a.getState().idleTimer - 0.75) < 1e-9);
  assert.equal(a.getState().parryPressure, 0);

  let framesA = null;
  let framesB = null;
  for (let i = 1; i <= 120; i++) {
    const ra = a.update(DT, ctx);
    const rb = b.update(DT, ctx);
    if (ra.action === 'attack' && framesA === null) framesA = i;
    if (rb.action === 'attack' && framesB === null) framesB = i;
  }
  assert.equal(framesB, 30, 'baseline 0.5s wait = 30 frames');
  assert.equal(framesA, 45, '0.75s wait = 45 frames');
  assert.equal(framesA - framesB, 15, 'idle parry delays the next attack by exactly 0.25s');

  // A parry while still waiting (just before the wait expires) adds 0.25s more.
  const lateAi = mkAi(43);
  lateAi.update(DT, ctx);
  lateAi.onAttackFinished({ hp: 380, maxHp: 380 });
  for (let i = 0; i < 29; i++) assert.equal(lateAi.update(DT, ctx).action, 'idle');
  const beforeParry = lateAi.getState().idleTimer;
  assert.ok(beforeParry > 0 && beforeParry < 0.02, `expected almost-expired wait, got ${beforeParry}`);
  const lateParry = lateAi.onParry();
  assert.deepEqual(lateParry, { nextDelayBonus: 0.25, parryPressure: 0 });
  assert.ok(Math.abs(lateAi.getState().idleTimer - (beforeParry + 0.25)) < 1e-9);
  let lateIdleFrames = 0;
  for (let i = 0; i < 40; i++) {
    const r = lateAi.update(DT, ctx);
    if (r.action === 'attack') break;
    lateIdleFrames += 1;
  }
  assert.ok(lateIdleFrames >= 14 && lateIdleFrames <= 16, `0.25s extra wait is ~15 frames, got ${lateIdleFrames}`);

  // A parry while "ready" (idleTimer 0, waiting on a long cooldown) queues 0.25s.
  const slowAi = new BossAI({
    seed: 46,
    attacks: [{ id: 'slow', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 5 }],
    openingDuration: 0,
    idleMinP1: 0.1,
    idleMaxP1: 0.1
  });
  assert.equal(slowAi.update(DT, ctx).action, 'attack');
  slowAi.onAttackFinished({ hp: 380, maxHp: 380 });
  for (let i = 0; i < 6; i++) assert.equal(slowAi.update(DT, ctx).action, 'idle');
  const readyState = slowAi.getState();
  assert.equal(readyState.mode, 'ready');
  assert.equal(readyState.idleTimer, 0);
  assert.ok(readyState.cooldowns.slow > 4);
  assert.deepEqual(slowAi.onParry(), { nextDelayBonus: 0.25, parryPressure: 0 });
  const afterReadyParry = slowAi.getState();
  assert.equal(afterReadyParry.mode, 'waiting');
  assert.ok(Math.abs(afterReadyParry.idleTimer - 0.25) < 1e-9);

  // --- Busy parry: pressure accumulates and converts at onAttackFinished.
  const c = mkAi(44);
  const d = mkAi(44);
  assert.equal(c.update(DT, ctx).action, 'attack');
  assert.equal(d.update(DT, ctx).action, 'attack');
  const p1 = c.onParry();
  assert.deepEqual(p1, { nextDelayBonus: 0.12, parryPressure: 1 });
  const p2 = c.onParry();
  assert.deepEqual(p2, { nextDelayBonus: 0.24, parryPressure: 2 });
  assert.equal(c.getState().busy, true);
  assert.equal(c.getState().parryPressure, 2);
  const cFin = c.onAttackFinished({ hp: 380, maxHp: 380 });
  const dFin = d.onAttackFinished({ hp: 380, maxHp: 380 });
  assert.equal(cFin.parryPressure, 0, 'pressure clears after conversion');
  assert.equal(cFin.pendingDelayBonus, 0.24);
  assert.equal(cFin.idleTimer, dFin.idleTimer + 0.24);

  // Timing difference in the next attack: ~0.24s (frame-quantised to 15 frames).
  let cFrames = null;
  let dFrames = null;
  for (let i = 1; i <= 120; i++) {
    const rc = c.update(DT, ctx);
    const rd = d.update(DT, ctx);
    if (rc.action === 'attack' && cFrames === null) cFrames = i;
    if (rd.action === 'attack' && dFrames === null) dFrames = i;
  }
  assert.equal(dFrames, 30);
  assert.equal(cFrames, 45, '0.5 + 0.24 = 0.74s -> 45 frames at 60Hz');
  assert.ok((cFrames - dFrames) * DT >= 0.24 - 1e-9 && (cFrames - dFrames) * DT <= 0.24 + 1 / 60);

  // Cap: 5 parries -> +0.36s max, pressure cleared.
  const e = mkAi(45);
  const f = mkAi(45);
  e.update(DT, ctx);
  f.update(DT, ctx);
  let lastParry = null;
  for (let i = 0; i < 5; i++) lastParry = e.onParry();
  assert.equal(lastParry.parryPressure, 5);
  assert.equal(lastParry.nextDelayBonus, 0.36);
  const eFin = e.onAttackFinished({ hp: 380, maxHp: 380 });
  const fFin = f.onAttackFinished({ hp: 380, maxHp: 380 });
  assert.equal(eFin.parryPressure, 0);
  assert.ok(Math.abs(eFin.pendingDelayBonus - 0.36) < 1e-9);
  assert.ok(Math.abs(eFin.idleTimer - (fFin.idleTimer + 0.36)) < 1e-9);
  assert.equal(eFin.idleTimer, 0.86);
});

test('onParry edge cases: dead, roar and stagger states stay legal', () => {
  // Dead.
  const deadAi = new BossAI({ seed: 51 });
  deadAi.update(DT, { bossX: 1400, playerX: 1460, hp: 0, maxHp: 330 });
  assert.deepEqual(deadAi.onParry(), { nextDelayBonus: 0, parryPressure: 0 });
  assert.equal(deadAi.getState().parryPressure, 0);

  // Roar: busy -> pressure is recorded, cleared on onRoarFinished with no extra delay.
  const roarAi = new BossAI({ seed: 52 });
  assert.equal(roarAi.update(DT, { bossX: 1400, playerX: 1460, hp: 160, maxHp: 330 }).action, 'roar');
  assert.deepEqual(roarAi.onParry(), { nextDelayBonus: 0, parryPressure: 1 });
  assert.deepEqual(roarAi.onParry(), { nextDelayBonus: 0, parryPressure: 2 });
  const afterRoar = roarAi.onRoarFinished();
  assert.equal(afterRoar.parryPressure, 0);
  assert.equal(afterRoar.phase, 2);
  assert.ok(afterRoar.idleTimer >= 0.55 - 1e-9 && afterRoar.idleTimer <= 0.80 + 1e-9, 'roar parries must not add delay');

  // Stagger: busy -> pressure recorded, cleared when stagger ends.
  const attacks = [{ id: 'jab', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.2 }];
  const staggerAi = new BossAI({
    seed: 53,
    attacks,
    openingDuration: 0,
    idleMinP1: 0.5,
    idleMaxP1: 0.5
  });
  staggerAi.update(DT, ctxOf({ hp: 380 }));
  const s0 = staggerAi.onStagger(0.2);
  assert.equal(s0.busy, true);
  const pr = staggerAi.onParry();
  assert.equal(pr.parryPressure, 1);
  assert.equal(pr.nextDelayBonus, 0);
  // 0.2s = 12 frames: 11 more busy frames, then the 12th recovers to idle.
  for (let i = 0; i < 11; i++) {
    assert.deepEqual(staggerAi.update(DT, ctxOf({ hp: 380 })), { action: 'busy' });
  }
  const recovered = staggerAi.update(DT, ctxOf({ hp: 380 }));
  assert.deepEqual(recovered, { action: 'idle', facing: 1, phase: 1 });
  const s1 = staggerAi.getState();
  assert.equal(s1.busy, false);
  assert.equal(s1.parryPressure, 0, 'pressure recorded during stagger is cleared');
  assert.equal(s1.idleTimer, 0.5, 'no stale pressure delay after stagger');
});

test('onStagger holds busy for at least the duration, then recovers with a decision wait', () => {
  const attacks = [{ id: 'jab', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.1 }];
  const ai = new BossAI({
    seed: 61,
    attacks,
    openingDuration: 0,
    idleMinP1: 0.5,
    idleMaxP1: 0.5,
    idleMinP2: 0.3,
    idleMaxP2: 0.3
  });
  const ctx = ctxOf({ bossX: 1400, playerX: 1450, hp: 380 });

  let st = ai.onStagger(1.0);
  assert.equal(st.busy, true);
  assert.equal(st.busyReason, 'stagger');
  assert.equal(st.mode, 'stagger');
  assert.equal(st.currentAttack, null);
  assert.equal(st.timer, 1.0);
  assert.equal(st.attacksUsed, 0);

  // 59 frames busy (0.983s), the 60th update completes 1.0s and recovers.
  for (let i = 1; i <= 59; i++) {
    assert.deepEqual(ai.update(DT, ctx), { action: 'busy' }, `frame ${i} should be busy`);
    assert.equal(ai.getState().busy, true);
  }
  const recovered = ai.update(DT, ctx);
  assert.deepEqual(recovered, { action: 'idle', facing: 1, phase: 1 });
  st = ai.getState();
  assert.equal(st.busy, false);
  assert.equal(st.busyReason, null);
  assert.equal(st.mode, 'waiting');
  assert.equal(st.idleTimer, 0.5);
  assert.ok(59 * DT < 1.0 && 60 * DT >= 1.0);

  // The fresh 0.5s wait still applies before the next attack.
  for (let i = 0; i < 29; i++) {
    assert.deepEqual(ai.update(DT, ctx), { action: 'idle', facing: 1, phase: 1 });
  }
  const attack = ai.update(DT, ctx);
  assert.deepEqual(attack, { action: 'attack', attackId: 'jab', facing: 1, phase: 1 });

  // onStagger overrides an in-progress attack; the canceled attack's cooldown
  // does not start, and the boss attacks again after stagger + wait.
  const ai2 = new BossAI({
    seed: 62,
    attacks: [{ id: 'jab', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 5 }],
    openingDuration: 0,
    idleMinP1: 0.2,
    idleMaxP1: 0.2
  });
  assert.equal(ai2.update(DT, ctx).action, 'attack');
  st = ai2.onStagger(0.3);
  assert.equal(st.busy, true);
  assert.equal(st.busyReason, 'stagger');
  assert.equal(st.currentAttack, null);
  assert.equal(st.cooldowns.jab, 0);
  // onAttackFinished during stagger must not clear the stagger.
  ai2.onAttackFinished({ hp: 380, maxHp: 380 });
  assert.equal(ai2.getState().busy, true);
  assert.equal(ai2.getState().busyReason, 'stagger');
  let sawBusy = 0;
  let next = null;
  for (let i = 0; i < 80; i++) {
    const r = ai2.update(DT, ctx);
    if (r.action === 'busy') sawBusy += 1;
    if (r.action === 'attack') {
      next = r;
      break;
    }
  }
  assert.ok(sawBusy >= 17, `stagger 0.3s = 18 busy frames, got ${sawBusy}`);
  assert.ok(next, 'boss should attack again after stagger + wait');
  assert.equal(next.attackId, 'jab');

  // Duration sanitisation and stagger extension.
  const ai3 = new BossAI({ seed: 63, attacks, openingDuration: 0 });
  assert.equal(ai3.onStagger().timer, 1.0, 'default duration is 1.0s');
  // NaN falls back to the 1.0s default, which does not shorten an equal timer.
  assert.equal(ai3.onStagger(NaN).timer, 1.0, 'NaN duration -> default, existing stagger kept');
  assert.equal(ai3.getState().timer, 1.0);
  assert.equal(ai3.onStagger(0.3).timer, 1.0, 'smaller duration does not shorten');
  assert.equal(ai3.onStagger(1.5).timer, 1.5, 'larger duration extends');
  assert.equal(new BossAI({ attacks, openingDuration: 0 }).onStagger(-2).timer, 1.0, 'negative duration -> default');
  assert.equal(new BossAI({ attacks, openingDuration: 0 }).onStagger(0).timer, 0, 'zero duration is honoured');
  // onStagger while dead is ignored.
  const deadAi = new BossAI({ attacks, openingDuration: 0 });
  deadAi.update(DT, { bossX: 1400, playerX: 1450, hp: 0, maxHp: 380 });
  assert.equal(deadAi.onStagger(1).busy, false);
});

test('HP crossing 50% during a stagger roars as soon as the stagger ends (not before)', () => {
  const attacks = [{ id: 'jab', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.5 }];
  const ai = new BossAI({ seed: 91, attacks, openingDuration: 0, idleMinP1: 0.5, idleMaxP1: 0.5 });
  const ctx = ctxOf({ bossX: 1400, playerX: 1450, hp: 380 });
  assert.equal(ai.update(DT, ctx).action, 'attack');
  ai.onStagger(0.5); // 30 frames
  assert.equal(ai.getState().busyReason, 'stagger');

  let atFrame29 = null;
  let atFrame30 = null;
  for (let i = 1; i <= 30; i++) {
    const r = ai.update(DT, { ...ctx, hp: 160 });
    if (i < 30) {
      assert.deepEqual(r, { action: 'busy' }, `stagger must stay busy at frame ${i}`);
    } else {
      atFrame30 = r;
    }
    if (i === 29) atFrame29 = { intent: r, state: ai.getState() };
  }
  assert.deepEqual(atFrame29.intent, { action: 'busy' });
  assert.equal(atFrame29.state.busy, true);
  assert.equal(atFrame29.state.phase, 1);
  assert.deepEqual(atFrame30, { action: 'roar', phase: 2, duration: 1.15 });
  const st = ai.getState();
  assert.equal(st.busy, true);
  assert.equal(st.busyReason, 'roar');
  assert.equal(st.phase, 1);
  assert.equal(ai.onRoarFinished().phase, 2);
});

test('custom attack table sanitisation and defensive copies isolate the AI from caller mutations', () => {
  // Empty / invalid tables fall back to the default five attacks.
  const emptyAi = new BossAI({ attacks: [], openingDuration: 0 });
  assert.deepEqual(Object.keys(emptyAi.getState().cooldowns).sort(), [...ALL_DEFAULT_IDS].sort());
  const badAi = new BossAI({ attacks: 'nope', openingDuration: 0 });
  assert.deepEqual(Object.keys(badAi.getState().cooldowns).sort(), [...ALL_DEFAULT_IDS].sort());

  // Duplicate / invalid entries are skipped; valid ones survive.
  const sanitized = new BossAI({
    seed: 5,
    attacks: [
      { id: 'x', phases: [1], minRange: 0, maxRange: 100, weight: 1, cooldown: 0.5 },
      { id: 'x', phases: [2], minRange: 0, maxRange: 1000, weight: 9, cooldown: 0.1 },
      { id: '', phases: [1], minRange: 0, maxRange: 100 },
      null,
      { id: 'wrong_phase', phases: [3], minRange: 0, maxRange: 100 },
      { id: 'y', phases: [1, 2], minRange: 0, maxRange: 100 }
    ],
    openingDuration: 0
  });
  assert.deepEqual(Object.keys(sanitized.getState().cooldowns).sort(), ['x', 'y']);
  const atk = sanitized.update(DT, ctxOf({ bossX: 1400, playerX: 1450, hp: 380 }));
  assert.equal(atk.action, 'attack');
  assert.ok(['x', 'y'].includes(atk.attackId), 'duplicate/invalid ids must not leak in');
  const fin = sanitized.onAttackFinished({ hp: 380, maxHp: 380 });
  // The first duplicate of 'x' wins (phases [1], cooldown 0.5); 'y' has no
  // cooldown in the config and falls back to 1.5s.
  if (atk.attackId === 'x') {
    assert.equal(fin.cooldowns.x, 0.5, 'first duplicate wins and keeps its cooldown');
    assert.equal(fin.cooldowns.y, 0, 'unused attack keeps cooldown 0');
  } else {
    assert.equal(atk.attackId, 'y');
    assert.equal(fin.cooldowns.y, 1.5, 'missing cooldown defaults to 1.5s');
    assert.equal(fin.cooldowns.x, 0);
  }

  // Missing weight -> 1, missing cooldown -> 1.5s default.
  const onlyY = new BossAI({
    seed: 6,
    attacks: [{ id: 'y', phases: [1, 2], minRange: 0, maxRange: 100 }],
    openingDuration: 0
  });
  const yAtk = onlyY.update(DT, ctxOf({ bossX: 1400, playerX: 1450, hp: 380 }));
  assert.equal(yAtk.action, 'attack');
  assert.equal(yAtk.attackId, 'y');
  assert.equal(onlyY.onAttackFinished().cooldowns.y, 1.5);

  // Caller mutating the attacks / arena objects after construction must not change the AI.
  const attacks = [{ id: 'z', phases: [1], minRange: 0, maxRange: 100, weight: 1, cooldown: 0.5 }];
  const arena = { left: 1300, right: 1565 };
  const optsAi = new BossAI({ seed: 7, attacks, arena, openingDuration: 0 });
  attacks[0].maxRange = 9999;
  attacks[0].phases.push(2);
  attacks[0].cooldown = 0;
  attacks.push({ id: 'injected', phases: [1, 2], minRange: 0, maxRange: 9999, weight: 100, cooldown: 0 });
  arena.left = -9999;
  arena.right = 9999;
  assert.deepEqual(Object.keys(optsAi.getState().cooldowns), ['z']);

  // 150px is outside z's original 0-100 range even though the caller raised it.
  assert.deepEqual(
    optsAi.update(DT, { bossX: 1400, playerX: 1550, hp: 380, maxHp: 380 }),
    { action: 'move', dir: 1, speed: 46, facing: 1, phase: 1 }
  );
  // The original left arena edge (1300) still applies to optsAi too: moving
  // left with the player at 1100 would leave the arena, so the boss idles.
  assert.deepEqual(
    optsAi.update(DT, { bossX: 1300, playerX: 1100, hp: 380, maxHp: 380 }),
    { action: 'idle', facing: -1, phase: 1 }
  );
  // Same check on a dedicated instance using far-only attacks.
  const arenaAi = new BossAI({
    seed: 8,
    attacks: [{ id: 'far', phases: [1, 2], minRange: 200, maxRange: 300, weight: 1, cooldown: 1 }],
    arena: { left: 1300, right: 1565 },
    openingDuration: 0
  });
  assert.deepEqual(
    arenaAi.update(DT, { bossX: 1300, playerX: 1200, hp: 380, maxHp: 380 }),
    { action: 'idle', facing: -1, phase: 1 }
  );
});

/* ------------------------------------------------------------------ */
/* 8. Stress / robustness                                              */
/* ------------------------------------------------------------------ */

test('2000-step scripted fight stress: legal intents, legal attacks, waits between attacks, single roar, terminal death', () => {
  const ai = new BossAI({ seed: 777001 });
  const run = driveFight(ai, {
    steps: 2000,
    bossX: 1432,
    playerX: 1320,
    scriptSeed: 987654,
    hpStep: ({ t, hp }) => {
      if (t > 5.0 && hp > 180) return 180;
      if (t > 27.5 && hp > 0) return 0;
      return hp;
    },
    playerStep: ({ t, bossX, rng, arena }) => {
      const side = Math.sin(t * 0.45) >= 0 ? 1 : -1;
      const offset = 35 + (0.5 + 0.5 * Math.sin(t * 1.1)) * 120 + (rng() - 0.5) * 60;
      return clamp(bossX + side * offset, arena.left, arena.right);
    },
    parrySteps: [150, 400, 401, 700, 1001, 1300, 1301, 1600],
    staggerSteps: [[520, 0.6], [1100, 0.4]]
  });

  assert.equal(run.log.length, 2000);
  assert.equal(run.states.length, 2000);
  assert.ok(run.attacks.length >= 8, `expected a busy fight, got ${run.attacks.length} attacks`);
  assert.equal(run.roars.length, 1, 'exactly one roar across the whole fight');
  assert.ok(run.finalState.dead, 'boss should be dead by the end');
  assert.equal(run.finalState.mode, 'dead');
  assert.equal(run.finalState.attacksUsed, run.attacks.length);
  assert.deepEqual(run.finalState.attackHistory, run.attacks.map((a) => a.id));
  assert.equal(run.finalState.phase, 2);

  // Every intent is legal and every state is finite/sane.
  for (let i = 0; i < run.log.length; i++) {
    assertIntentShape(run.log[i]);
    if (i % 25 === 0 || i === run.log.length - 1) assertStateSane(run.states[i]);
  }
  for (const i of [0, 1, 2, 100, 500, 1000, 1500, 1999]) assertStateSane(run.states[i]);
  assert.equal(run.states[0].phase, 1);
  assert.equal(run.states[run.states.length - 1].phase, 2);

  // Both phases actually produced attacks; P1/P2 legality is also checked in driveFight.
  assert.ok(run.attacks.some((a) => a.phase === 1), 'phase 1 attacks expected before the roar');
  assert.ok(run.attacks.some((a) => a.phase === 2), 'phase 2 attacks expected after the roar');
  const p2Ids = new Set(run.attacks.filter((a) => a.phase === 2).map((a) => a.id));
  assert.ok(p2Ids.has('crown_breaker') || p2Ids.has('ember_rain'), 'P2-only moves should be used');

  // Between any two attacks there is at least the phase idle minimum wait:
  // the driver asserts it at attack time; cross-check the log explicitly for
  // "no attack on two consecutive frames".
  let attackFrames = 0;
  for (let i = 1; i < run.log.length; i++) {
    if (run.log[i].action === 'attack') {
      attackFrames += 1;
      assert.ok(run.log[i - 1].action !== 'attack', 'attacks cannot start on consecutive frames');
      // At least 20 non-attack frames (~0.33s) must separate attack starts.
      let gap = 1;
      for (let j = i - 1; j >= 0 && run.log[j].action !== 'attack'; j--) gap += 1;
      assert.ok(gap >= 20, `attacks too close: gap=${gap} frames at step ${i}`);
    }
  }
  assert.equal(attackFrames, run.attacks.length - (run.log[0].action === 'attack' ? 1 : 0));

  // Death became terminal at the end.
  const firstDead = run.log.findIndex((r) => r.action === 'dead');
  assert.ok(firstDead > 0, 'death should happen near the end');
  for (let i = firstDead; i < run.log.length; i++) {
    assert.deepEqual(run.log[i], { action: 'dead' }, `intent after death at step ${i}`);
    assert.equal(run.states[i].busy, false, 'dead boss is never busy');
  }
  assert.ok(run.attacks.every((a) => a.step < firstDead), 'no attacks after death');
});

test('robustness: missing/NaN ctx, invalid dt, huge dt and weird values never produce NaN intents or crashes', () => {
  const ai = new BossAI();
  const weirdCtxs = [
    undefined,
    null,
    {},
    { hp: NaN, maxHp: NaN, bossX: NaN, playerX: NaN },
    { hp: 'abc', maxHp: null, bossX: undefined, playerX: {} },
    { hp: Infinity, maxHp: -5, bossX: Infinity, playerX: -Infinity },
    { hp: '380', maxHp: '380', bossX: '1400', playerX: '1460' }
  ];
  const weirdDts = [DT, 0, -1, NaN, Infinity, -Infinity, 0.000001, 0.999, 100, '0.016', undefined, null];

  let checked = 0;
  for (let round = 0; round < 6; round++) {
    for (const ctx of weirdCtxs) {
      for (const dt of weirdDts) {
        const r = ai.update(dt, ctx);
        assertIntentShape(r);
        assertFiniteNumbers(r);
        checked += 1;
        const st = ai.getState();
        assertStateSane(st);
        if (r.action === 'attack') {
          ai.onAttackFinished({ hp: 380, maxHp: 380 });
        }
        if (r.action === 'roar') ai.onRoarFinished();
      }
    }
  }
  assert.ok(checked > 400);
  assert.equal(ai.getState().dead, false, 'invalid/NaN hp must never kill the boss');

  // Empty/garbage ctx keeps the last known HP and positions.
  const ai2 = new BossAI({ seed: 3 });
  ai2.update(DT, { bossX: 1450, playerX: 1320, hp: 380, maxHp: 380 });
  const before = ai2.getState();
  ai2.update(DT, {});
  ai2.update(DT, null);
  ai2.update(DT, { hp: NaN, bossX: NaN, playerX: NaN, maxHp: NaN });
  const after = ai2.getState();
  assert.equal(after.hp, 380);
  assert.equal(after.maxHp, 380);
  assert.equal(after.facing, before.facing);
  assert.ok(Number.isFinite(after.hp) && Number.isFinite(after.idleTimer));

  // dt clamp: timers advance by at most 0.1s per call, and dt <= 0 does not advance.
  const attacks = [{ id: 'jab', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.5 }];
  const clampAi = new BossAI({ seed: 4, attacks, openingDuration: 0 });
  clampAi.onStagger(1.0);
  const timerNow = () => clampAi.getState().timer;
  assert.equal(timerNow(), 1.0);
  clampAi.update(0, ctxOf());
  assert.equal(timerNow(), 1.0, 'dt=0 does not advance');
  clampAi.update(-3, ctxOf());
  assert.equal(timerNow(), 1.0, 'negative dt does not advance');
  clampAi.update(NaN, ctxOf());
  assert.equal(timerNow(), 1.0, 'NaN dt does not advance');
  clampAi.update(Infinity, ctxOf());
  assert.equal(timerNow(), 1.0, 'infinite dt does not advance');
  clampAi.update(50, ctxOf());
  assert.ok(Math.abs(timerNow() - 0.9) < 1e-9, 'huge dt clamps to 0.1s');
  clampAi.update(0.0000001, ctxOf());
  assert.ok(Math.abs(timerNow() - 0.899) < 1e-9, 'tiny dt clamps to 0.001s');
  // 0.899s remaining / 0.1s per clamped call: 8 more busy frames, the 9th ends it.
  let staggerEndedAt = null;
  for (let i = 0; i < 10; i++) {
    const r = clampAi.update(10, ctxOf());
    if (r.action !== 'busy') {
      staggerEndedAt = i;
      break;
    }
  }
  assert.equal(staggerEndedAt, 8, 'stagger ends on the 9th clamped 0.1s update');
  assert.equal(clampAi.getState().busy, false, 'stagger ends after repeated large dt calls');
  assert.equal(clampAi.getState().busyReason, null);

  // Repeated huge dt calls never crash and never return NaN.
  for (let i = 0; i < 300; i++) {
    const r = clampAi.update(5, ctxOf({ hp: 380 }));
    assertIntentShape(r, ['jab']);
    if (r.action === 'attack') clampAi.onAttackFinished({ hp: 380, maxHp: 380 });
  }

  // Huge integer/negative seed is accepted and deterministic.
  const seeded = new BossAI({ seed: -12345 });
  assert.equal(seeded.getState().seedState, (-12345 >>> 0));
  assert.ok(Number.isFinite(seeded.getState().seedState));
});

test('player overlap faces +1; facing always follows the player side; update/position inputs are not corrupted', () => {
  const attacks = [{ id: 'jab', phases: [1, 2], minRange: 0, maxRange: 120, weight: 1, cooldown: 0.5 }];
  const opts = { attacks, openingDuration: 0 };

  // Overlap: facing is +1 and the attack intent reports +1.
  const overlap = new BossAI({ ...opts, seed: 71 });
  assert.deepEqual(
    overlap.update(DT, { bossX: 1432, playerX: 1432, hp: 380, maxHp: 380 }),
    { action: 'attack', attackId: 'jab', facing: 1, phase: 1 }
  );

  // Player to the right / left.
  const right = new BossAI({ ...opts, seed: 71 });
  assert.deepEqual(
    right.update(DT, { bossX: 1400, playerX: 1430, hp: 380, maxHp: 380 }),
    { action: 'attack', attackId: 'jab', facing: 1, phase: 1 }
  );
  const left = new BossAI({ ...opts, seed: 71 });
  assert.deepEqual(
    left.update(DT, { bossX: 1400, playerX: 1370, hp: 380, maxHp: 380 }),
    { action: 'attack', attackId: 'jab', facing: -1, phase: 1 }
  );

  // Facing updates while busy? State facing follows ctx on every update.
  const busy = new BossAI({ ...opts, seed: 71 });
  busy.update(DT, { bossX: 1400, playerX: 1430, hp: 380, maxHp: 380 });
  busy.update(DT, { bossX: 1400, playerX: 1350, hp: 380, maxHp: 380 });
  assert.equal(busy.getState().facing, -1);

  // Overlap with no attack in reach (minRange 200): idle with facing +1, never NaN/0 dir.
  const noReach = new BossAI({
    seed: 72,
    attacks: [{ id: 'far', phases: [1, 2], minRange: 200, maxRange: 300, weight: 1, cooldown: 1 }],
    openingDuration: 0
  });
  assert.deepEqual(
    noReach.update(DT, { bossX: 1432, playerX: 1432, hp: 380, maxHp: 380 }),
    { action: 'idle', facing: 1, phase: 1 }
  );
});

test('onAttackFinished is safe in any non-dead state (idle/ready, roar, stagger) and tolerates bad args', () => {
  const attacks = [{ id: 'jab', phases: [1, 2], minRange: 0, maxRange: 200, weight: 1, cooldown: 0.2 }];
  const ctx = ctxOf({ hp: 380, bossX: 1400, playerX: 1450 });

  // Before any attack: sets a decision wait and clears busy (already false).
  const idleAi = new BossAI({ seed: 81, attacks, openingDuration: 0, idleMinP1: 0.5, idleMaxP1: 0.5 });
  const st = idleAi.onAttackFinished();
  assert.equal(st.busy, false);
  assert.equal(st.mode, 'waiting');
  assert.equal(st.idleTimer, 0.5);
  assert.equal(st.attacksUsed, 0);
  assert.equal(idleAi.update(DT, ctx).action, 'idle');
  // Calling it again while waiting resets the wait but keeps state valid.
  const st2 = idleAi.onAttackFinished(null);
  assert.equal(st2.busy, false);
  assert.equal(st2.idleTimer, 0.5);
  const st3 = idleAi.onAttackFinished(42);
  assert.equal(st3.busy, false);
  assert.equal(st3.idleTimer, 0.5);
  // And the boss can still attack afterwards.
  let attack = null;
  for (let i = 0; i < 40; i++) {
    const r = idleAi.update(DT, ctx);
    if (r.action === 'attack') {
      attack = r;
      break;
    }
  }
  assert.ok(attack);
  assert.equal(attack.attackId, 'jab');

  // During roar: ignored (roar busy preserved, phase unchanged).
  const roarAi = new BossAI({ seed: 82, attacks, openingDuration: 0 });
  assert.equal(roarAi.update(DT, { bossX: 1400, playerX: 1460, hp: 160, maxHp: 330 }).action, 'roar');
  const roarState = roarAi.onAttackFinished({ hp: 160, maxHp: 330 });
  assert.equal(roarState.busy, true);
  assert.equal(roarState.busyReason, 'roar');
  assert.equal(roarState.phase, 1);
  assert.equal(roarAi.onRoarFinished().phase, 2);

  // During stagger: ignored (stagger busy and timer preserved).
  const staggerAi = new BossAI({ seed: 83, attacks, openingDuration: 0 });
  staggerAi.onStagger(0.8);
  const before = staggerAi.getState();
  const during = staggerAi.onAttackFinished({ hp: 380, maxHp: 380 });
  assert.equal(during.busy, true);
  assert.equal(during.busyReason, 'stagger');
  assert.equal(during.timer, before.timer);
});


/* ================= v1.1 config ↔ BossAI 默认值 parity ================= */
test('v1.1 parity：config.enemies.boss.ai 与 BossAI 默认表/参数一致（防止两处漂移）', () => {
  require('../../src/config.js');
  const cfg = globalThis.AV.CONFIG.enemies.boss;
  const defaults = required.BOSS_AI_DEFAULTS || globalThis.AV.BOSS_AI_DEFAULTS;
  assert.ok(defaults, 'BOSS_AI_DEFAULTS 必须导出');
  assert.equal(defaults.maxHp, cfg.maxHp);
  assert.equal(defaults.phase2Threshold, cfg.phase2Threshold);
  assert.equal(defaults.phase2SpeedScale, cfg.phase2SpeedScale);
  assert.equal(defaults.phase2CooldownScale, cfg.phase2CooldownScale);
  assert.deepEqual(defaults.idleP1, cfg.idleP1);
  assert.deepEqual(defaults.idleP2, cfg.idleP2);
  assert.equal(cfg.ai.attacks.length, BOSS_DEFAULT_ATTACKS.length);
  for (const a of BOSS_DEFAULT_ATTACKS) {
    const c = cfg.ai.attacks.find((x) => x.id === a.id);
    assert.ok(c, 'config ai attacks missing ' + a.id);
    assert.deepEqual(c.phases, a.phases);
    assert.equal(c.minRange, a.minRange);
    assert.equal(c.maxRange, a.maxRange);
    if (a.id === 'ground_slam') assert.equal(c.maxRangeP2, a.maxRangeP2);
    assert.equal(c.weight, a.weight);
    assert.equal(c.cooldown, a.cooldown);
  }
  // config 帧数据（damage/windup）与 AI 表信息字段保持一致
  assert.equal(cfg.attacks.double_slash.hits[0].damage, 14);
  assert.equal(cfg.attacks.lunge_slash.hits[0].damage, 17);
  assert.equal(cfg.attacks.ground_slam.hits[0].radius, 104);
  assert.equal(cfg.attacks.ember_rain.hits[0].radius, 28);
});
