/*
 * 《余火誓约 EMBER VOW》 - final boss "The Uncrowned - Erebus" decision module.
 *
 * Pure logic: no DOM / Canvas / config dependency, no timers, no unseeded randomness.
 * Classic script (IIFE) that attaches AV.BossAI / AV.BOSS_CHALLENGE to globalThis
 * and also exports the same symbols through CommonJS (`require`) in Node.
 *
 * The main controller (`src/game/enemies.js`) is expected to instantiate
 * `new AV.BossAI(...)` and drive it by calling `update(dt, ctx)` every frame,
 * then acknowledging finished actions with `onAttackFinished` / `onRoarFinished`.
 */
(function (global) {
  'use strict';

  var DEFAULT_SEED = 20260717;
  var DEFAULT_MAX_HP = 330;
  var DEFAULT_PHASE2_THRESHOLD = 0.5;
  var DEFAULT_MOVE_SPEED = 46;
  var DEFAULT_IDLE_P1 = [0.85, 1.10];
  var DEFAULT_IDLE_P2 = [0.55, 0.80];
  var DEFAULT_ARENA = { left: 1300, right: 1565 };

  var ROAR_DURATION = 1.15;
  var PHASE2_SPEED_SCALE = 1.18;
  var PHASE2_COOLDOWN_SCALE = 0.86;

  var PARRY_IDLE_DELAY = 0.25;
  var PARRY_PRESSURE_DELAY = 0.12;
  var PARRY_PRESSURE_MAX_STACKS = 3;

  var CLOSE_RANGE = 28;
  var DEFAULT_OPENING_DURATION = 0.6;
  var DEFAULT_ATTACK_COOLDOWN = 1.5;

  var MIN_DT = 0.001;
  var MAX_DT = 0.1;
  var EPSILON = 1e-9;
  var EMPTY_CTX = {};

  /*
   * Default attack table. `phases / minRange / maxRange / weight / cooldown`
   * are consumed by the AI; the remaining fields are informational copies of
   * the design baseline (final frame data / damage live in the main config).
   */
  var DEFAULT_ATTACKS = [
    {
      id: 'double_slash',
      phases: [1, 2],
      minRange: 35,
      maxRange: 95,
      weight: 3,
      cooldown: 1.5,
      windup: 0.68,
      active: 0.12,
      gap: 0.36,
      active2: 0.12,
      recovery: 0.75,
      damage: [14, 14],
      parryable: true
    },
    {
      id: 'lunge_slash',
      phases: [1, 2],
      minRange: 85,
      maxRange: 220,
      weight: 2,
      cooldown: 2.2,
      windup: 0.64,
      active: 0.26,
      recovery: 0.88,
      damage: [17],
      parryable: true,
      redLineTelegraph: true
    },
    {
      id: 'ground_slam',
      phases: [1, 2],
      minRange: 0,
      maxRange: 110,
      // Phase 2 shockwave radius: 110 * 1.127... => PRD maxRangeP2 124.
      maxRangeP2: 124,
      weight: 2,
      cooldown: 2.4,
      windup: 0.90,
      active: 0.14,
      recovery: 0.95,
      damage: [19],
      parryable: true
    },
    {
      id: 'crown_breaker',
      phases: [2],
      minRange: 30,
      maxRange: 100,
      weight: 3,
      cooldown: 2.9,
      windup: 0.64,
      active: 0.11,
      gap: 0.35,
      active2: 0.11,
      gap2: 0.37,
      active3: 0.14,
      recovery: 1.05,
      damage: [13, 13, 19],
      parryable: true
    },
    {
      id: 'ember_rain',
      phases: [2],
      minRange: 70,
      maxRange: 320,
      weight: 2,
      cooldown: 3.6,
      windup: 0.88,
      active: 0.90,
      waveInterval: 0.34,
      recovery: 0.88,
      damage: [11, 11, 11],
      parryable: false
    }
  ];

  var BOSS_CHALLENGE = Object.freeze({
    id: 'boss_parry_2',
    name: '逆火之躯',
    requiredParries: 2,
    passiveId: 'counter_ember',
    description: '在单场无冠者 Boss 战中成功弹反 2 次，解锁被动「逆火之躯」'
  });

  /* ------------------------------------------------------------------ */
  /* Small safe-number / data helpers                                    */
  /* ------------------------------------------------------------------ */

  function toNumber(value) {
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim() !== '') return Number(value);
    return NaN;
  }

  function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  function finiteOr(value, fallback) {
    var n = toNumber(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function positiveOr(value, fallback) {
    var n = toNumber(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }

  function nonNegativeOr(value, fallback) {
    var n = toNumber(value);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  }

  function clamp(value, lo, hi) {
    return value < lo ? lo : value > hi ? hi : value;
  }

  function sanitizeSeed(value) {
    var n = toNumber(value);
    if (!Number.isFinite(n)) n = DEFAULT_SEED;
    return n >>> 0;
  }

  function sanitizeIdleRange(minValue, maxValue, fallback) {
    var min = toNumber(minValue);
    var max = toNumber(maxValue);
    if (!Number.isFinite(min) || min < 0) min = fallback[0];
    if (!Number.isFinite(max) || max < 0) max = fallback[1];
    if (min > max) {
      var tmp = min;
      min = max;
      max = tmp;
    }
    return [min, max];
  }

  function sanitizeArena(arena) {
    var a = arena && typeof arena === 'object' ? arena : {};
    var left = finiteOr(a.left, DEFAULT_ARENA.left);
    var right = finiteOr(a.right, DEFAULT_ARENA.right);
    if (left > right) {
      var tmp = left;
      left = right;
      right = tmp;
    }
    return { left: left, right: right };
  }

  function cloneDefaultAttack(attack) {
    var copy = {};
    var keys = Object.keys(attack);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var value = attack[key];
      copy[key] = Array.isArray(value) ? value.slice() : value;
    }
    copy.phases = attack.phases.slice();
    return copy;
  }

  function cloneDefaultAttacks() {
    return DEFAULT_ATTACKS.map(cloneDefaultAttack);
  }

  function sanitizeAttacks(input) {
    if (!Array.isArray(input) || input.length === 0) {
      return cloneDefaultAttacks();
    }
    var seen = Object.create(null);
    var out = [];
    for (var i = 0; i < input.length; i++) {
      var raw = input[i];
      if (!raw || typeof raw !== 'object') continue;
      var id = typeof raw.id === 'string' ? raw.id.trim() : '';
      if (!id || seen[id]) continue;

      var phases = [];
      var rawPhases = Array.isArray(raw.phases) ? raw.phases : [1, 2];
      if (rawPhases.indexOf(1) !== -1) phases.push(1);
      if (rawPhases.indexOf(2) !== -1) phases.push(2);
      if (phases.length === 0) continue;

      var minRange = nonNegativeOr(raw.minRange, 0);
      var maxRange = finiteOr(raw.maxRange, minRange);
      if (maxRange < minRange) maxRange = minRange;

      var weight = positiveOr(raw.weight, 1);
      var cooldown = nonNegativeOr(raw.cooldown, DEFAULT_ATTACK_COOLDOWN);

      var attack = {
        id: id,
        phases: phases,
        minRange: minRange,
        maxRange: maxRange,
        weight: weight,
        cooldown: cooldown
      };

      var minRangeP2 = toNumber(raw.minRangeP2);
      if (Number.isFinite(minRangeP2) && minRangeP2 >= 0) {
        attack.minRangeP2 = minRangeP2;
      }
      var maxRangeP2 = toNumber(raw.maxRangeP2);
      if (Number.isFinite(maxRangeP2)) {
        attack.maxRangeP2 = Math.max(minRangeP2 >= 0 ? minRangeP2 : minRange, maxRangeP2);
      } else {
        var rangeScale = toNumber(raw.phase2RangeScale);
        if (Number.isFinite(rangeScale) && rangeScale > 0) {
          attack.phase2RangeScale = rangeScale;
        }
      }

      seen[id] = true;
      out.push(attack);
    }
    return out.length > 0 ? out : cloneDefaultAttacks();
  }

  function attackMinRange(attack, phase) {
    if (phase === 2 && isFiniteNumber(attack.minRangeP2)) return attack.minRangeP2;
    return attack.minRange;
  }

  function attackMaxRange(attack, phase) {
    if (phase === 2) {
      if (isFiniteNumber(attack.maxRangeP2)) return attack.maxRangeP2;
      if (isFiniteNumber(attack.phase2RangeScale)) {
        return attack.maxRange * attack.phase2RangeScale;
      }
    }
    return attack.maxRange;
  }

  /* Decrement a timer by dt, snapping tiny floating-point residue to zero. */
  function decay(value, dt) {
    if (!(dt > 0)) return value;
    var next = value - dt;
    return next > EPSILON ? next : 0;
  }

  function normalizeDt(dt) {
    var n = toNumber(dt);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return clamp(n, MIN_DT, MAX_DT);
  }

  function deepFreeze(value) {
    if (value && typeof value === 'object') {
      Object.freeze(value);
      var keys = Object.keys(value);
      for (var i = 0; i < keys.length; i++) deepFreeze(value[keys[i]]);
    }
    return value;
  }

  /* ------------------------------------------------------------------ */
  /* BossAI                                                              */
  /* ------------------------------------------------------------------ */

  function BossAI(options) {
    if (!(this instanceof BossAI)) return new BossAI(options);
    var opts = options && typeof options === 'object' ? options : {};

    this._seed = sanitizeSeed(opts.seed);
    this._maxHp = positiveOr(opts.maxHp, DEFAULT_MAX_HP);
    var threshold = toNumber(opts.phase2Threshold);
    this._phase2Threshold = Number.isFinite(threshold)
      ? clamp(threshold, 0, 1)
      : DEFAULT_PHASE2_THRESHOLD;
    this._moveSpeed = nonNegativeOr(opts.moveSpeed, DEFAULT_MOVE_SPEED);
    this._idleP1 = sanitizeIdleRange(opts.idleMinP1, opts.idleMaxP1, DEFAULT_IDLE_P1);
    this._idleP2 = sanitizeIdleRange(opts.idleMinP2, opts.idleMaxP2, DEFAULT_IDLE_P2);
    this._attacks = sanitizeAttacks(opts.attacks);
    this._arena = sanitizeArena(opts.arena);
    this._phase2SpeedScale = positiveOr(opts.phase2SpeedScale, PHASE2_SPEED_SCALE);
    this._phase2CooldownScale = positiveOr(opts.phase2CooldownScale, PHASE2_COOLDOWN_SCALE);
    this._roarDuration = positiveOr(opts.roarDuration, ROAR_DURATION);
    this._openingDuration = nonNegativeOr(opts.openingDuration, DEFAULT_OPENING_DURATION);

    this._attackById = Object.create(null);
    for (var i = 0; i < this._attacks.length; i++) {
      this._attackById[this._attacks[i].id] = this._attacks[i];
    }

    this.reset();
  }

  /* Restore the complete initial state, including the PRNG sequence. */
  BossAI.prototype.reset = function reset() {
    this._phase = 1;
    this._busy = false;
    this._busyReason = null;
    this._currentAttack = null;
    this._timer = 0;
    this._idleTimer = 0;
    this._pendingDelayBonus = 0;
    this._parryPressure = 0;
    this._rngState = this._seed >>> 0;
    this._attacksUsed = 0;
    this._attackHistory = [];
    this._roarDone = false;
    this._roarPending = false;
    this._lastAttackId = null;
    this._dead = false;
    this._hp = this._maxHp;

    this._cooldowns = Object.create(null);
    for (var i = 0; i < this._attacks.length; i++) {
      this._cooldowns[this._attacks[i].id] = 0;
    }

    this._poise = 0;
    var center = (this._arena.left + this._arena.right) / 2;
    this._bossX = center;
    this._playerX = Math.min(this._arena.right, center + 130);
    this._facing = this._playerX >= this._bossX ? 1 : -1;

    this._openingTimer = this._openingDuration;
    this._openingDone = !(this._openingDuration > 0);
    this._mode = this._openingDone ? 'ready' : 'opening';

    return this.getState();
  };

  /* Deterministic mulberry32 PRNG seeded by the constructor; no global RNG. */
  BossAI.prototype._nextRandom = function _nextRandom() {
    this._rngState = (this._rngState + 0x6D2B79F5) >>> 0;
    var t = this._rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  BossAI.prototype._sampleIdleWait = function _sampleIdleWait() {
    var range = this._phase === 2 ? this._idleP2 : this._idleP1;
    var roll = this._nextRandom();
    var wait = range[0] + roll * (range[1] - range[0]);
    return wait > 0 ? wait : 0;
  };

  BossAI.prototype._moveSpeedNow = function _moveSpeedNow() {
    return this._moveSpeed * (this._phase === 2 ? this._phase2SpeedScale : 1);
  };

  BossAI.prototype._shouldRoar = function _shouldRoar() {
    if (this._phase !== 1 || this._roarDone) return false;
    if (this._roarPending) return true;
    return this._hp / this._maxHp <= this._phase2Threshold;
  };

  /* Read ctx defensively; missing / NaN fields keep the last known value. */
  BossAI.prototype._ingestCtx = function _ingestCtx(ctx) {
    var c = ctx && typeof ctx === 'object' ? ctx : EMPTY_CTX;

    var hp = toNumber(c.hp);
    if (Number.isFinite(hp)) this._hp = hp;
    var maxHp = toNumber(c.maxHp);
    if (Number.isFinite(maxHp) && maxHp > 0) this._maxHp = maxHp;
    var bossX = toNumber(c.bossX);
    if (Number.isFinite(bossX)) this._bossX = bossX;
    var playerX = toNumber(c.playerX);
    if (Number.isFinite(playerX)) this._playerX = playerX;
    var poise = toNumber(c.poise);
    if (Number.isFinite(poise)) this._poise = poise;

    this._facing = this._playerX >= this._bossX ? 1 : -1;

    if (
      this._phase === 1 &&
      !this._roarDone &&
      this._hp > 0 &&
      this._hp / this._maxHp <= this._phase2Threshold
    ) {
      this._roarPending = true;
    }
  };

  BossAI.prototype._tickCooldowns = function _tickCooldowns(dt) {
    if (!(dt > 0)) return;
    for (var i = 0; i < this._attacks.length; i++) {
      var id = this._attacks[i].id;
      var remaining = this._cooldowns[id] || 0;
      if (remaining > 0) this._cooldowns[id] = decay(remaining, dt);
    }
  };

  BossAI.prototype._tickOpening = function _tickOpening(dt) {
    if (this._openingDone) return;
    if (!(dt > 0)) return;
    this._openingTimer = decay(this._openingTimer, dt);
    if (this._openingTimer <= 0) {
      this._openingTimer = 0;
      this._openingDone = true;
    }
  };

  /*
   * Opening engagement range: shortest reach among attacks unlocked in the
   * current phase. The boss walks in until it can use its shortest-range
   * attack (or the opening timer expires), then behaves normally.
   */
  BossAI.prototype._openingRange = function _openingRange() {
    var best = Infinity;
    for (var i = 0; i < this._attacks.length; i++) {
      var attack = this._attacks[i];
      if (attack.phases.indexOf(this._phase) === -1) continue;
      var reach = attackMaxRange(attack, this._phase);
      if (reach < best) best = reach;
    }
    return Number.isFinite(best) ? best : 0;
  };

  BossAI.prototype._markDead = function _markDead() {
    this._dead = true;
    this._busy = false;
    this._busyReason = null;
    this._currentAttack = null;
    this._mode = 'dead';
    this._timer = 0;
    this._idleTimer = 0;
    this._pendingDelayBonus = 0;
    this._parryPressure = 0;
  };

  BossAI.prototype._startRoar = function _startRoar() {
    this._busy = true;
    this._busyReason = 'roar';
    this._currentAttack = null;
    this._mode = 'roar';
    this._timer = this._roarDuration;
    this._idleTimer = 0;
    this._pendingDelayBonus = 0;
    this._parryPressure = 0;
    this._roarPending = false;
    return { action: 'roar', phase: 2, duration: this._roarDuration };
  };

  BossAI.prototype._startAttack = function _startAttack(attack, facing) {
    this._busy = true;
    this._busyReason = 'attack';
    this._currentAttack = attack.id;
    this._lastAttackId = attack.id;
    this._mode = 'attack';
    this._timer = 0;
    this._idleTimer = 0;
    this._pendingDelayBonus = 0;
    this._parryPressure = 0;
    this._attacksUsed += 1;
    this._attackHistory.push(attack.id);
    return { action: 'attack', attackId: attack.id, facing: facing, phase: this._phase };
  };

  BossAI.prototype._moveIntent = function _moveIntent(facing) {
    var dir = facing;
    var blockedLeft = dir < 0 && this._bossX <= this._arena.left;
    var blockedRight = dir > 0 && this._bossX >= this._arena.right;
    if (blockedLeft || blockedRight) {
      return { action: 'idle', facing: facing, phase: this._phase };
    }
    return {
      action: 'move',
      dir: dir,
      speed: this._moveSpeedNow(),
      facing: facing,
      phase: this._phase
    };
  };

  /* Normal, non-busy attack decision (range -> cooldown -> repeat gate -> wheel). */
  BossAI.prototype._decide = function _decide(facing) {
    var dist = Math.abs(this._playerX - this._bossX);
    var phase = this._phase;
    var anyInRange = false;
    var candidates = [];

    for (var i = 0; i < this._attacks.length; i++) {
      var attack = this._attacks[i];
      if (attack.phases.indexOf(phase) === -1) continue;
      if (dist < attackMinRange(attack, phase) || dist > attackMaxRange(attack, phase)) continue;
      anyInRange = true;
      if ((this._cooldowns[attack.id] || 0) <= 0) candidates.push(attack);
    }

    if (candidates.length === 0) {
      if (anyInRange || dist < CLOSE_RANGE) {
        return { action: 'idle', facing: facing, phase: phase };
      }
      return this._moveIntent(facing);
    }

    var pool = candidates;
    if (candidates.length > 1) {
      var withoutLast = [];
      for (var j = 0; j < candidates.length; j++) {
        if (candidates[j].id !== this._lastAttackId) withoutLast.push(candidates[j]);
      }
      if (withoutLast.length > 0) pool = withoutLast;
    }

    var chosen;
    if (pool.length === 1) {
      chosen = pool[0];
    } else {
      var totalWeight = 0;
      for (var k = 0; k < pool.length; k++) totalWeight += pool[k].weight;
      var roll = this._nextRandom() * totalWeight;
      var acc = 0;
      chosen = pool[pool.length - 1];
      for (var m = 0; m < pool.length; m++) {
        acc += pool[m].weight;
        if (roll < acc) {
          chosen = pool[m];
          break;
        }
      }
    }

    return this._startAttack(chosen, facing);
  };

  /*
   * Advance one frame and return the boss intent.
   * Intent shapes (exact keys):
   *   {action:'dead'}
   *   {action:'busy'}
   *   {action:'roar', phase:2, duration}
   *   {action:'attack', attackId, facing, phase}
   *   {action:'idle', facing, phase}
   *   {action:'move', dir, speed, facing, phase}
   */
  BossAI.prototype.update = function update(dt, ctx) {
    // Terminal state: ignore further input until reset().
    if (this._dead) return { action: 'dead' };

    var step = normalizeDt(dt);
    this._ingestCtx(ctx);
    var facing = this._facing;

    if (this._hp <= 0) {
      this._markDead();
      return { action: 'dead' };
    }

    this._tickCooldowns(step);
    this._tickOpening(step);

    if (this._busy) {
      if (this._busyReason === 'roar') {
        this._timer = decay(this._timer, step);
        return { action: 'busy' };
      }
      if (this._busyReason === 'attack') {
        if (step > 0) this._timer += step;
        return { action: 'busy' };
      }
      if (this._busyReason === 'stagger') {
        this._timer = decay(this._timer, step);
        if (this._timer > 0) return { action: 'busy' };

        // Stagger finished: recover to a fresh decision wait.
        this._busy = false;
        this._busyReason = null;
        this._currentAttack = null;
        this._parryPressure = 0;
        this._mode = 'waiting';
        this._idleTimer = this._sampleIdleWait();
        this._pendingDelayBonus = 0;

        if (this._shouldRoar()) return this._startRoar();
        return { action: 'idle', facing: facing, phase: this._phase };
      }

      // Unknown busy reason (defensive): clear it and continue.
      this._busy = false;
      this._busyReason = null;
      this._mode = 'ready';
    }

    // Phase transition always wins over waiting / moving / attacking.
    if (this._shouldRoar()) return this._startRoar();

    if (this._idleTimer > 0) {
      this._idleTimer = decay(this._idleTimer, step);
      if (this._idleTimer > 0) {
        this._mode = 'waiting';
        return { action: 'idle', facing: facing, phase: this._phase };
      }
      this._pendingDelayBonus = 0;
    }

    this._mode = 'ready';

    // Opening approach: walk until the shortest-reach attack connects, or
    // until the opening timer runs out, before allowing the first attack.
    if (!this._openingDone) {
      var dist = Math.abs(this._playerX - this._bossX);
      var engageRange = this._openingRange();
      if (dist <= engageRange) {
        this._openingDone = true;
        this._openingTimer = 0;
      } else if (dist < CLOSE_RANGE) {
        this._mode = 'opening';
        return { action: 'idle', facing: facing, phase: this._phase };
      } else {
        this._mode = 'opening';
        return this._moveIntent(facing);
      }
    }

    return this._decide(facing);
  };

  /*
   * Acknowledge the end of the current attack (alias: notifyAttackEnd).
   * Valid in any non-dead state. Roar / stagger busy are never cleared here.
   */
  BossAI.prototype.onAttackFinished = function onAttackFinished(result) {
    if (this._dead) return this.getState();

    var res = result && typeof result === 'object' ? result : EMPTY_CTX;
    var hp = toNumber(res.hp);
    if (Number.isFinite(hp)) this._hp = hp;
    var maxHp = toNumber(res.maxHp);
    if (Number.isFinite(maxHp) && maxHp > 0) this._maxHp = maxHp;

    if (this._hp <= 0) {
      this._markDead();
      return this.getState();
    }
    if (this._phase === 1 && !this._roarDone && this._hp / this._maxHp <= this._phase2Threshold) {
      this._roarPending = true;
    }

    // Do not cut a cinematic roar or an external stagger short.
    if (this._busy && (this._busyReason === 'roar' || this._busyReason === 'stagger')) {
      return this.getState();
    }

    var wasAttacking = this._busy && this._busyReason === 'attack';
    if (wasAttacking && this._currentAttack) {
      var attack = this._attackById[this._currentAttack];
      if (attack) {
        var scale = this._phase === 2 ? this._phase2CooldownScale : 1;
        this._cooldowns[attack.id] = attack.cooldown * scale;
      }
    }

    var pressureBonus =
      Math.min(this._parryPressure, PARRY_PRESSURE_MAX_STACKS) * PARRY_PRESSURE_DELAY;
    this._parryPressure = 0;

    this._busy = false;
    this._busyReason = null;
    this._currentAttack = null;
    this._timer = 0;
    this._mode = 'waiting';

    // Bonus already queued while idle (rare) plus pressure converted now.
    var queued = wasAttacking ? 0 : this._pendingDelayBonus;
    var extra = pressureBonus + queued;
    this._idleTimer = this._sampleIdleWait() + extra;
    this._pendingDelayBonus = extra;

    return this.getState();
  };

  /* Alias requested by the integration contract. */
  BossAI.prototype.notifyAttackEnd = function notifyAttackEnd(result) {
    return this.onAttackFinished(result);
  };

  /* Finish the one-time phase-2 roar. No-op unless currently roaring. */
  BossAI.prototype.onRoarFinished = function onRoarFinished() {
    if (this._dead) return this.getState();
    if (!this._busy || this._busyReason !== 'roar') return this.getState();

    this._busy = false;
    this._busyReason = null;
    this._currentAttack = null;
    this._phase = 2;
    this._roarDone = true;
    this._roarPending = false;
    this._parryPressure = 0;
    this._timer = 0;

    this._mode = 'waiting';
    this._idleTimer = this._sampleIdleWait();
    this._pendingDelayBonus = 0;

    return this.getState();
  };

  /*
   * Called when the player parries the boss.
   * - Not busy: queue +0.25s on the next decision wait.
   * - Busy: accumulate parryPressure; onAttackFinished converts each stack to
   *   +0.12s, up to +0.36s, then clears the pressure.
   */
  BossAI.prototype.onParry = function onParry(result) {
    void result;
    if (this._dead) return { nextDelayBonus: 0, parryPressure: 0 };

    if (this._busy) {
      this._parryPressure += 1;
      var projected = 0;
      if (this._busyReason === 'attack') {
        projected =
          Math.min(this._parryPressure, PARRY_PRESSURE_MAX_STACKS) * PARRY_PRESSURE_DELAY;
      }
      return {
        nextDelayBonus: projected + this._pendingDelayBonus,
        parryPressure: this._parryPressure
      };
    }

    this._pendingDelayBonus += PARRY_IDLE_DELAY;
    this._idleTimer += PARRY_IDLE_DELAY;
    if (this._mode === 'ready' || this._mode === 'opening') this._mode = 'waiting';
    return {
      nextDelayBonus: this._pendingDelayBonus,
      parryPressure: this._parryPressure
    };
  };

  /*
   * Put the boss into a stagger (busy) for at least `duration` seconds.
   * Interrupts an attack; ignored during the cinematic roar.
   */
  BossAI.prototype.onStagger = function onStagger(duration) {
    if (this._dead) return this.getState();
    if (this._busy && this._busyReason === 'roar') return this.getState();

    var d = toNumber(duration);
    if (duration === undefined) d = 1.0;
    if (!Number.isFinite(d) || d < 0) d = 1.0;

    if (this._busy && this._busyReason === 'stagger') {
      if (d > this._timer) this._timer = d;
    } else {
      this._busy = true;
      this._busyReason = 'stagger';
      this._mode = 'stagger';
      this._timer = d;
    }

    this._currentAttack = null;
    this._idleTimer = 0;
    this._pendingDelayBonus = 0;
    this._parryPressure = 0;

    return this.getState();
  };

  BossAI.prototype.clearParryPressure = function clearParryPressure() {
    this._parryPressure = 0;
    return this.getState();
  };

  /* Record the latest HP without triggering any transition by itself. */
  BossAI.prototype.notifyHit = function notifyHit(hp, ctx) {
    if (this._dead) return this.getState();
    var value = toNumber(hp);
    if (Number.isFinite(value)) this._hp = value;
    if (ctx && typeof ctx === 'object') {
      var maxHp = toNumber(ctx.maxHp);
      if (Number.isFinite(maxHp) && maxHp > 0) this._maxHp = maxHp;
    }
    return this.getState();
  };

  BossAI.prototype.onHit = function onHit(hp) {
    return this.notifyHit(hp);
  };

  /* Pure data snapshot; mutation by callers cannot affect internal state. */
  BossAI.prototype.getState = function getState() {
    var cooldowns = {};
    for (var i = 0; i < this._attacks.length; i++) {
      var id = this._attacks[i].id;
      cooldowns[id] = this._cooldowns[id] || 0;
    }
    return {
      phase: this._phase,
      busy: this._busy,
      busyReason: this._busyReason,
      mode: this._mode,
      currentAttack: this._currentAttack,
      timer: this._timer,
      idleTimer: this._idleTimer,
      parryPressure: this._parryPressure,
      seedState: this._rngState,
      attacksUsed: this._attacksUsed,
      roarDone: this._roarDone,
      lastAttackId: this._lastAttackId,
      hp: this._hp,
      maxHp: this._maxHp,
      dead: this._dead,
      facing: this._facing,
      pendingDelayBonus: this._pendingDelayBonus,
      openingDone: this._openingDone,
      openingTimer: this._openingTimer,
      roarPending: this._roarPending,
      cooldowns: cooldowns,
      attackHistory: this._attackHistory.slice()
    };
  };

  /* ------------------------------------------------------------------ */
  /* Exports                                                             */
  /* ------------------------------------------------------------------ */

  var BOSS_DEFAULT_ATTACKS = deepFreeze(cloneDefaultAttacks());

  var av = global.AV = global.AV || {};
  av.BossAI = BossAI;
  av.BOSS_CHALLENGE = BOSS_CHALLENGE;
  av.BOSS_DEFAULT_ATTACKS = BOSS_DEFAULT_ATTACKS;
  av.BOSS_AI_DEFAULTS = {
    maxHp: DEFAULT_MAX_HP,
    phase2Threshold: DEFAULT_PHASE2_THRESHOLD,
    idleP1: DEFAULT_IDLE_P1.slice(),
    idleP2: DEFAULT_IDLE_P2.slice(),
    phase2SpeedScale: PHASE2_SPEED_SCALE,
    phase2CooldownScale: PHASE2_COOLDOWN_SCALE,
    roarDuration: ROAR_DURATION,
    openingDuration: DEFAULT_OPENING_DURATION,
    moveSpeed: DEFAULT_MOVE_SPEED
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      BossAI: BossAI,
      BOSS_CHALLENGE: BOSS_CHALLENGE,
      BOSS_DEFAULT_ATTACKS: BOSS_DEFAULT_ATTACKS,
      BOSS_AI_DEFAULTS: av.BOSS_AI_DEFAULTS
    };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
