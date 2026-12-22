/*
 * 敌人与 Boss 控制器：烬骸（近战）、投火侍从（远程）、灰铠哨兵（精英）、无冠者·厄瑞波斯（Boss）。
 * Boss 的选招/阶段决策由 AV.BossAI 完成；本文件负责帧数据执行、受击/弹反/破绽、与 Game 的交互。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }
  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function Enemy(game, def, spawn, uid) {
    this.game = game;
    this.def = def;
    this.type = def.id;
    this.id = spawn.id || uid;
    this.uid = uid;
    this.x = spawn.x;
    this.homeX = spawn.x;
    this.y = (game && game.world && game.world.groundY) || AV.CONFIG.world.groundY;
    this.facing = -1;
    this.patrol = spawn.patrol !== undefined ? spawn.patrol : (def.patrol || 0);
    this.patrolDir = 1;
    this._rng = rng(hash(uid) || 7);
    this.animT = this._rng() * 3;
    this.isBoss = !!def.boss;
    this.isMidBoss = !!def.midBoss;
    this.isElite = !!def.elite;
    this.wave = spawn.wave || 0;
    this._halfNoticed = false;
    this._halfHpMul = 1;
    this.permanent = !!def.permanent;
    this.dead = false;
    this.deathT = 0;
    this.hp = def.maxHp;
    this.maxHp = def.maxHp;
    this.poise = def.poise;
    this.maxPoise = def.poise;
    this.poiseRegenDelay = 0;
    this.state = 'idle';
    this.stateTime = 0;
    this.aggro = false;
    this.alertCooldown = 0.4;
    this.hitFlash = 0;
    this.hurtDuration = 0;
    this.staggerDuration = 0;
    this.roarDuration = 0;
    this.attack = null;
    this.attackCooldown = 0.6 + this._rng() * 0.6;
    this.lastAttackId = null;
    this.phase = 1;
    this.broken = false;
    this.burn = null;
    this.ai = null;
    this._aiBusyAttack = false;
    this.encounterActive = false;
    this.spawnT = 0;
    this.damageDealt = 0;
    this._forceFullHp = true;
    this._applyScaling(game);
    this._forceFullHp = false;
    this.hp = this.maxHp;
    if (this.isBoss || this.isMidBoss) {
      var bsp = (game && game.world && game.world.bossArena) || AV.CONFIG.world.bossArena;
      if (!(def.arena && spawn && typeof spawn.x === 'number')) this.x = bsp.bossX;
      this.homeX = this.x;
    }
  }

  Enemy.prototype._applyScaling = function (game) {
    var ng = (game && game.progress && game.progress.ngPlus) || 0;
    var hpMul = 1;
    if (this.isBoss || this.isMidBoss) hpMul = 1 + ng * AV.CONFIG.newGamePlus.bossHpMul;
    var world = game && game.world;
    if (world && world.enemyHpMul && !this.isBoss && !this.isMidBoss) hpMul *= world.enemyHpMul;
    var tier = (game && game.progress && game.progress.emberTier) ? 1 : 0;
    var cfg = AV.CONFIG.emberTier || {};
    if (tier && (this.isBoss || this.isMidBoss)) hpMul *= 1 + (cfg.bossHpMul || 0.2);
    this.maxHp = Math.max(1, Math.round(this.def.maxHp * hpMul));
    if (this.hp > this.maxHp || this.hp <= 0 || this._forceFullHp) this.hp = this.maxHp;
    var poiseMul = (world && world.enemyPoiseMul) ? world.enemyPoiseMul : 1;
    if (game && game.trialMods && game.trialMods.enemyPoiseMul) poiseMul *= game.trialMods.enemyPoiseMul;
    this.maxPoise = Math.round((this.def.poise || 0) * poiseMul);
    this.poise = this.maxPoise;
  };

  Enemy.prototype.getBounds = function () {
    var world = (this.game && this.game.world) || AV.CONFIG.world;
    var arena = (world && world.bossArena) || AV.CONFIG.world.bossArena;
    if (this.isMidBoss && this.def.arena) return this.def.arena;
    if (this.isBoss) return arena;
    if (this.def.arena) return this.def.arena;
    return { left: 24, right: Math.min(world.width - 24, arena.trigger ? arena.trigger - 14 : world.width - 24) };
  };

  Enemy.prototype.getCenterY = function () {
    return this.y - (this.def.height || 34) * 0.5;
  };

  /* 重置到初始状态（新游戏/继续游戏/回祭坛） */
  Enemy.prototype.resetForCheckpoint = function (game, opts) {
    opts = opts || {};
    if (this.permanent && opts.permanentDead) {
      this.dead = true; this.hp = 0; this.aggro = false; this.attack = null; this.state = 'dead';
      this.deathT = 99; this.encounterActive = false; this._aiBusyAttack = false; this.ai = null;
      return;
    }
    this.dead = false;
    this.deathT = 0;
    this._forceFullHp = true;
    this._applyScaling(game);
    this._forceFullHp = false;
    this.hp = this.maxHp;
    this.poise = this.maxPoise;
    this.poiseRegenDelay = 0;
    this.x = this.homeX;
    this.facing = this.isBoss ? -1 : -1;
    this.state = 'idle';
    this.stateTime = 0;
    this.aggro = false;
    this.alertCooldown = 0.5;
    this.hitFlash = 0;
    this.attack = null;
    this.attackCooldown = 0.6 + this._rng() * 0.6;
    this.lastAttackId = null;
    this.phase = 1;
    this.broken = false;
    this.burn = null;
    this.encounterActive = false;
    this._aiBusyAttack = false;
    this._halfNoticed = false;
    this._halfHpMul = 1;
    if (this.isBoss || this.isMidBoss) {
      this.ai = null;
      this.x = this.homeX;
    }
  };

  /* 广告复活/重燃后：存活附近敌人重置警戒；Boss 保留血量/阶段，重置当前出招并停手 bossIdleMs */
  Enemy.prototype.resetAlert = function (game, opts) {
    opts = opts || {};
    var bossIdleMs = opts.bossIdleMs !== undefined ? opts.bossIdleMs : 1500;
    var graceMs = opts.graceMs !== undefined ? opts.graceMs : bossIdleMs;
    if (this.dead) return;
    if (this.isBoss) {
      var wasRoar = this.state === 'roar';
      if (this._aiBusyAttack && this.ai) {
        this.ai.onAttackFinished({ hp: this.hp, maxHp: this.maxHp });
        this._aiBusyAttack = false;
      }
      if (wasRoar && this.ai && this.ai.onRoarFinished) {
        this.ai.onRoarFinished();
        this.phase = 2;
      }
      this.attack = null;
      this.state = 'idle';
      this.stateTime = 0;
      this.broken = false;
      this.alertCooldown = graceMs / 1000;
      if (this.ai) {
        if (this.ai.clearParryPressure) this.ai.clearParryPressure();
        this.ai.onStagger(bossIdleMs / 1000);
        if (this.ai.clearParryPressure) this.ai.clearParryPressure();
      }
      this.facing = game.player.x >= this.x ? 1 : -1;
      return;
    }
    this.attack = null;
    this.state = 'idle';
    this.stateTime = 0;
    this.broken = false;
    this.aggro = false;
    this.alertCooldown = graceMs / 1000;
    this.attackCooldown = Math.max(this.attackCooldown, graceMs / 1000);
  };

  Enemy.prototype._enrage = function () {
    var e = (AV.CONFIG.enemies.sentinel && AV.CONFIG.enemies.sentinel.enrage) || {};
    return {
      thresholdPct: e.thresholdPct !== undefined ? e.thresholdPct : 0.5,
      speedMul: e.speedMul !== undefined ? e.speedMul : 1.10,
      cooldownMul: e.cooldownMul !== undefined ? e.cooldownMul : 0.85,
      damageMul: e.damageMul !== undefined ? e.damageMul : 1.05
    };
  };

  /* ---------- 燃烧 DoT（fire_lance） ---------- */
  Enemy.prototype.applyBurn = function (game, burn, source) {
    if (this.dead || !burn) return;
    var dur = burn.duration !== undefined ? burn.duration : 3;
    var iv = burn.tickInterval !== undefined ? burn.tickInterval : 0.5;
    var tickDamage = burn.tickDamage !== undefined ? burn.tickDamage
      : Math.max(1, Math.round((burn.dps !== undefined ? burn.dps : 6) * iv));
    if (!this.burn) {
      this.burn = { remaining: dur, tickTimer: iv, tickInterval: iv, tickDamage: tickDamage, source: source || (game && game.player) };
    } else {
      this.burn.remaining = dur;
      this.burn.tickTimer = Math.min(this.burn.tickTimer, iv);
      this.burn.tickDamage = tickDamage;
    }
  };
  Enemy.prototype._updateBurn = function (dt, game) {
    if (!this.burn) return;
    if (this.dead) { this.burn = null; return; }
    var b = this.burn;
    b.remaining -= dt;
    b.tickTimer -= dt;
    while (b.tickTimer <= 0 && !this.dead && b.remaining > -0.25) {
      b.tickTimer += b.tickInterval || 0.5;
      var dmg = Math.max(1, Math.round(b.tickDamage || 3));
      this.hp -= dmg;
      this.hitFlash = Math.max(this.hitFlash, 0.05);
      if (game && game.fx) {
        game.fx.spawnEmbers(this.x, this.y - (this.def.height || 34) * 0.5, 2, { colors: ['#ffb347', '#ffc46b'], spread: 8, rise: 14, life: 0.35, size: 1 });
        game.fx.spawnDamageText(this.x, this.getCenterY() - 8, String(dmg), { color: '#ffb347', scale: 1, life: 0.4, vy: -18 });
      }
      if (this.hp <= 0) {
        this.hp = 0; this.dead = true; this.deathT = 0; this.attack = null;
        this.state = 'dead'; this.aggro = false; this.broken = false;
        if (game && game.progress && game.progress.stats) game.progress.stats.burnKills = (game.progress.stats.burnKills || 0) + 1;
        if (game && game.handleEnemyKilled) game.handleEnemyKilled(this);
        b.remaining = 0; b.tickTimer = 0;
        break;
      }
    }
    if (b.remaining <= 0 || this.dead) this.burn = null;
  };

  /* ---------- 开始遭遇（Boss） ---------- */
  Enemy.prototype.beginBossEncounter = function (game) {
    var arena = (this.isMidBoss && this.def.arena) ? this.def.arena : ((game && game.world && game.world.bossArena) || AV.CONFIG.world.bossArena);
    this.encounterActive = true;
    this.aggro = true;
    this.state = 'idle';
    this.stateTime = 0;
    this.attack = null;
    this.alertCooldown = 0;
    this._aiBusyAttack = false;
    this.phase = 1;
    if (AV.BossAI) {
      var aiCfg = this.def.ai || {};
      var aiAttacks = Array.isArray(aiCfg.attacks) ? aiCfg.attacks : (this.def.attacksAi || undefined);
      this.ai = new AV.BossAI({
        seed: 20260717 + (game.progress.ngPlus || 0) * 131 + (game.progress.stats.bossAttempts || 0) * 17,
        maxHp: this.maxHp,
        arena: { left: arena.left, right: arena.right },
        phase2Threshold: this.def.phase2Threshold !== undefined ? this.def.phase2Threshold : aiCfg.phase2Threshold,
        idleMinP1: aiCfg.idleMinP1, idleMaxP1: aiCfg.idleMaxP1,
        idleMinP2: aiCfg.idleMinP2, idleMaxP2: aiCfg.idleMaxP2,
        phase2SpeedScale: this.def.phase2SpeedScale !== undefined ? this.def.phase2SpeedScale : aiCfg.phase2SpeedScale,
        phase2CooldownScale: this.def.phase2CooldownScale !== undefined ? this.def.phase2CooldownScale : aiCfg.phase2CooldownScale,
        roarDuration: aiCfg.roarDuration,
        openingDuration: aiCfg.openingDuration,
        moveSpeed: aiCfg.moveSpeed,
        attacks: aiAttacks
      });
    } else {
      this.ai = null;
    }
    this.facing = game.player.x >= this.x ? 1 : -1;
  };

  /* 结束 Boss 遭遇（回祭坛/重开）时清理 AI 状态 */
  Enemy.prototype.abortEncounter = function () {
    if (this.ai && this._aiBusyAttack) {
      this.ai.onAttackFinished({ hp: this.hp, maxHp: this.maxHp });
    }
    this._aiBusyAttack = false;
    this.encounterActive = false;
    this.aggro = false;
    this.attack = null;
    this.state = 'idle';
    this.broken = false;
    this.burn = null;
    this.alertCooldown = 0.5;
  };

  /* ---------- 攻击构建与执行 ---------- */
  function buildHits(def) {
    if (def.hits) {
      return def.hits.map(function (h) {
        return {
          at: h.at, active: h.active, damage: h.damage, range: h.range, radius: h.radius,
          poise: h.poise || 0, lunge: h.lunge || 0, dashSpeed: h.dashSpeed || 0,
          parryable: h.parryable !== false, shake: h.shake || 0,
          waves: h.waves, waveInterval: h.waveInterval, kind: def.kind
        };
      });
    }
    return [{
      at: def.windup, active: def.active, damage: def.damage, range: def.range, radius: def.radius,
      poise: def.poise || 0, lunge: def.lunge || 0, dashSpeed: def.dashSpeed || 0,
      parryable: def.parryable !== false, shake: def.shake || 0, kind: def.kind || 'melee',
      projectile: def.projectile, minRange: def.minRange, maxRange: def.maxRange
    }];
  }

  Enemy.prototype.startAttack = function (attackId) {
    var def = this.def.attacks[attackId];
    if (!def) return false;
    var hits = buildHits(def);
    var kind = def.kind || 'melee';
    var end = 0;
    for (var i = 0; i < hits.length; i++) {
      var h = hits[i];
      var hitEnd;
      if (kind === 'rain') hitEnd = h.at + h.active + 0.5;
      else hitEnd = h.at + (h.active || 0.1);
      if (hitEnd > end) end = hitEnd;
    }
    end += def.recovery || 0.6;
    this.attack = {
      id: attackId, def: def, kind: kind, t: 0, hits: hits, hitDone: {}, endAt: end,
      dash: null, slashPlayed: {}, finished: false
    };
    this.state = 'attack';
    this.stateTime = 0;
    this.facing = this.game.player.x >= this.x ? 1 : -1;
    this.lastAttackId = attackId;
    if (this.isBoss) this._aiBusyAttack = true;
    // 长前摇提示音：让玩家感知
    if (this.isElite || this.isBoss) this.game.sfx('gate');
    return true;
  };

  Enemy.prototype._attackDamageMul = function (game) {
    var ng = (game.progress && game.progress.ngPlus) || 0;
    var mul = 1 + ng * AV.CONFIG.newGamePlus.enemyDamageMul;
    if (game.world && game.world.enemyDamageMul) mul *= game.world.enemyDamageMul;
    if (game.trialMods && game.trialMods.enemyDamageMul) mul *= game.trialMods.enemyDamageMul;
    if (game.progress && game.progress.emberTier) mul *= 1 + ((AV.CONFIG.emberTier && AV.CONFIG.emberTier.enemyDamageMul) || 0.25);
    if (this._halfHpMul && this._halfHpMul !== 1) mul *= this._halfHpMul;
    if (this.isBoss && this.phase >= 2) mul *= this.def.phase2DamageMul || 1.08;
    if (this.def.id === 'sentinel') {
      var enr = this._enrage();
      if (this.hp / this.maxHp <= enr.thresholdPct) mul *= enr.damageMul;
    }
    return mul;
  };

  Enemy.prototype._finishAttack = function (game) {
    if (!this.attack) return;
    var wasBossAttack = this.isBoss && this._aiBusyAttack;
    this.attack = null;
    this.state = this.aggro ? 'chase' : 'idle';
    this.stateTime = 0;
    var cmin = this.def.attackCooldownMin || 0.6;
    var cmax = this.def.attackCooldownMax || 1.0;
    if (this.isBoss) {
      if (this.phase >= 2) { cmin *= 0.75; cmax *= 0.75; }
      this.attackCooldown = 0.25; // 实际由 BossAI 的 idleTimer 控制
    } else {
      if (this.def.id === 'sentinel') {
        var enr2 = this._enrage();
        if (this.hp / this.maxHp <= enr2.thresholdPct) { cmin *= enr2.cooldownMul; cmax *= enr2.cooldownMul; }
      }
      this.attackCooldown = cmin + this._rng() * (cmax - cmin);
    }
    if (wasBossAttack && this.ai) {
      this.ai.onAttackFinished({ hp: this.hp, maxHp: this.maxHp });
    }
    if (this.isBoss) this._aiBusyAttack = false;
  };

  Enemy.prototype._enemyStrike = function (game, hit, extra) {
    extra = extra || {};
    var mul = this._attackDamageMul(game);
    var payload = {
      damage: hit.damage * mul,
      sourceX: extra.sourceX !== undefined ? extra.sourceX : this.x,
      parryable: hit.parryable !== false,
      hitstun: extra.hitstun,
      knockback: extra.knockback
    };
    return game.enemyStrike(this, payload, Object.assign({ attackId: this.attack ? this.attack.id : 'unknown', kind: this.attack ? this.attack.kind : 'melee', hitDef: hit }, extra));
  };

  Enemy.prototype._executeHit = function (game, hit, hitIndex) {
    var atk = this.attack;
    game = game || this.game;
    var player = game.player;
    var fxCtx = { x: this.x, y: this.y - (this.def.height || 34) * 0.52 };
    var slashStyle = atk.def.slashStyle || 'boss';
    var self = this;
    var result = null;

    if (atk.kind === 'projectile') {
      var p = hit.projectile || atk.def.projectile;
      game.spawnProjectile({
        x: this.x + this.facing * 10, y: this.y - 28, vx: this.facing * p.speed, vy: 0,
        faction: 'enemy', ownerUid: this.uid, ownerEnemy: this, damage: hit.damage * this._attackDamageMul(game),
        radius: p.radius || 5, life: p.life || 3.5, color: p.color || '#ff7b3a',
        parryable: true, reflectDamage: p.reflectDamage || 24, reflectSpeed: p.reflectSpeed || 210, kind: 'firebolt'
      });
      if (game.fx) game.fx.spawnEmbers(this.x + this.facing * 12, this.y - 30, 6, { colors: ['#ff7b3a', '#ffd166', '#fff3c4'], spread: 8, rise: 16, life: 0.35, size: 1 });
      game.sfx('shadow');
      return null;
    }

    if (atk.kind === 'slam') {
      var slamRadius = hit.radius || 112;
      if (this.phase >= 2) slamRadius *= 1.12;
      if (game.fx) {
        game.fx.spawnExplosion(this.x, this.y - 4, { radius: slamRadius, colors: ['#fff3c4', '#ffd166', '#ff5d3a', '#b3152b'], count: 30, life: 0.5 });
        game.fx.spawnShockwave(this.x, this.y - 2, { radius: slamRadius * 1.15, life: 0.38, color: this.phase >= 2 ? '#ff5d5d' : '#ffb347', width: 4 });
        game.fx.spawnScorch(this.x, this.y, { radius: slamRadius * 0.7, life: 2.2 });
      }
      game.shake(0.75);
      game.sfx('explosion');
      if (Math.abs(player.x - this.x) <= slamRadius + 7) {
        result = this._enemyStrike(game, hit, { sourceX: this.x, hitstun: hit.kind === 'slam' ? 0.36 : 0.3, knockback: 28 });
      }
      return result;
    }

    if (atk.kind === 'rain') {
      // 3 轮延迟落火：位置在施法瞬间锁定，给玩家走位窗口
      var waves = hit.waves || 3;
      var interval = hit.waveInterval || 0.3;
      var arena = game.getBossArena ? game.getBossArena() : AV.CONFIG.world.bossArena;
      var offsets = [0, -46, 46];
      for (var w = 0; w < waves; w++) {
        var tx = clamp(player.x + offsets[w % offsets.length], arena.left + 14, arena.right - 14);
        game.scheduleDelayedAoe({
          x: tx, radius: hit.radius || 31, delay: 0.5 + w * interval, total: 0.5 + w * interval,
          damage: hit.damage * this._attackDamageMul(game), owner: this, sourceX: tx, parryable: false,
          color: '#ff5d3a', hitstun: 0.3, knockback: 20, kind: 'ember_rain'
        });
      }
      if (game.fx) game.fx.spawnEmbers(player.x, this.y - 120, 18, { colors: ['#ff7b3a', '#ffd166'], spread: 60, rise: 10, life: 1.0, size: 2 });
      return null;
    }

    // 近战 / 连段 / 突进（单次判定）
    var reach = hit.range || 48;
    if (hit.lunge) {
      var b = this.getBounds();
      this.x = clamp(this.x + this.facing * hit.lunge, b.left, b.right);
    }
    // 挥砍特效与音效（即使未命中也要让玩家看到前摇结束）
    if (this.attack && !this.attack.slashPlayed[hitIndex]) {
      this.attack.slashPlayed[hitIndex] = true;
      var radius = Math.max(44, Math.min(104, reach * 0.95 + 8));
      if (game.fx) {
        game.fx.spawnSlash(fxCtx.x + this.facing * 6, fxCtx.y, {
          style: slashStyle, facing: this.facing, radius: radius,
          color: this.phase >= 2 ? '#ff5d5d' : (this.isBoss ? '#ff7b5d' : (this.isElite ? '#ff9b6b' : '#ffb38a')),
          innerColor: '#ffe9d6'
        });
      }
      game.sfx(this.isBoss || this.isElite ? 'heavy' : 'light');
    }
    var dxToPlayer = (player.x - this.x) * this.facing;
    if (dxToPlayer >= -6 && dxToPlayer <= reach + 8) {
      result = this._enemyStrike(game, hit, { sourceX: this.x, hitstun: this.isBoss ? 0.3 : 0.26, knockback: this.isBoss ? 26 : (this.isElite ? 24 : 20) });
    }
    return result;
  };

  Enemy.prototype._updateAttack = function (game, dt) {
    var atk = this.attack;
    if (!atk) { this._toChaseOrIdle(); return; }
    atk.t += dt;
    var def = atk.def;
    var hits = atk.hits;

    // 突进类攻击（灰铠哨兵 lunge / Boss lunge_slash）
    if (atk.kind === 'lunge') {
      var lh = hits[0];
      var dash = atk.dash;
      if (!dash && atk.t >= lh.at) {
        atk.dash = dash = { active: lh.active || 0.25, hitLanded: false, hitAttempted: false, parried: false, stopped: false, slashShown: false };
      }
      if (dash && !dash.stopped) {
        var arena = this.getBounds();
        this.x = clamp(this.x + this.facing * (lh.dashSpeed || 240) * dt, arena.left, arena.right);
        if (!dash.slashShown) {
          dash.slashShown = true;
          if (game.fx) game.fx.spawnSlash(this.x + this.facing * 12, this.y - (this.def.height || 34) * 0.5, { style: atk.def.slashStyle || 'boss', facing: this.facing, radius: 70, color: this.phase >= 2 ? '#ff5d5d' : '#ff8f6b' });
          game.sfx('heavy');
        }
        if (!dash.hitLanded) {
          var dx = game.player.x - this.x;
          if (dx * this.facing >= -8 && Math.abs(dx) <= (lh.range || 44) + 10 + (lh.dashSpeed || 240) * dt) {
            var lr = this._executeHit(game, lh, 0);
            if (!this.attack) return; // 被弹反触发破绽/硬直，攻击已被取消
            dash.hitAttempted = true;
            if (lr && lr.outcome === 'dodged') {
              // 闪避无敌：冲刺继续，但本次不再判定
              dash.hitLanded = true;
            } else if (lr && lr.outcome === 'invulnerable') {
              // 复活无敌保护期间不消耗命中
            } else if (lr) {
              dash.hitLanded = true;
              dash.stopped = true;
            }
          }
        }
        dash.active -= dt;
        if (dash.active <= 0 && !dash.stopped) dash.stopped = true;
        if (atk.t >= lh.at + (lh.active || 0.25)) {
          atk.hitDone[0] = true;
          dash.stopped = true;
        }
      }
    } else {
      for (var i = 0; i < hits.length; i++) {
        var h = hits[i];
        if (atk.hitDone[i]) continue;
        if (atk.t >= h.at - 0.0001) {
          atk.hitDone[i] = true;
          this._executeHit(game, h, i);
          if (!this.attack) return; // 被弹反/破绽取消
        }
      }
    }

    if (atk.t >= atk.endAt && !atk.finished) {
      atk.finished = true;
      this._finishAttack(game);
    }
  };

  Enemy.prototype._toChaseOrIdle = function () {
    this.attack = null;
    this.state = this.aggro ? 'chase' : 'idle';
    this.stateTime = 0;
    this.broken = false;
  };

  /* ---------- 被弹反 / 破绽 ---------- */
  Enemy.prototype._cancelAttackByParry = function (game) {
    if (this.isBoss) {
      if (this._aiBusyAttack && this.ai) { this.ai.onAttackFinished({ hp: this.hp, maxHp: this.maxHp }); this._aiBusyAttack = false; }
      this.attack = null;
      this._enterStagger(0.75);
      return;
    }
    this.attack = null;
    this._enterStagger(0.95);
  };

  Enemy.prototype._enterStagger = function (duration, broken) {
    this.attack = null;
    this.state = 'stagger';
    this.stateTime = 0;
    this.staggerDuration = duration;
    this.alertCooldown = 0;
    this.broken = !!broken;
  };

  Enemy.prototype._enterPoiseBreak = function (game, reason) {
    if (this.isBoss && this.state === 'roar') return; // 二阶段怒吼转场不可打断
    var dur = this.def.poiseBreakTime || 1.0;
    if (this.isBoss) {
      if (this._aiBusyAttack && this.ai) { this.ai.onAttackFinished({ hp: this.hp, maxHp: this.maxHp }); this._aiBusyAttack = false; }
      if (this.ai) this.ai.onStagger(dur);
    }
    this.attack = null;
    this.state = 'poisebreak';
    this.stateTime = 0;
    this.staggerDuration = dur;
    this.poise = this.maxPoise;
    this.poiseRegenDelay = 2.2;
    this.broken = true;
    if (game && game.onEnemyPoiseBreak) game.onEnemyPoiseBreak(this, reason || 'hit');
  };

  Enemy.prototype.onParried = function (game) {
    if (this.dead) return;
    if (this.isBoss) {
      if (this.state === 'roar') return;
      this.poise = Math.max(0, this.poise - 20);
      if (this.ai) this.ai.onParry({ hp: this.hp, maxHp: this.maxHp });
      this.poiseRegenDelay = 2.2;
      if (this.poise <= 0) {
        this._enterPoiseBreak(game, 'parry');
      } else if (this.attack && this.attack.kind === 'lunge' && this.attack.dash) {
        this.attack.dash.stopped = true;
        this.attack.dash.hitLanded = true;
      }
      return;
    }
    this.poise = Math.max(0, this.poise - 30);
    this.poiseRegenDelay = 2.2;
    if (this.isElite && this.poise <= 0) {
      // 精英被弹反削韧至 0：进入更长的破绽并触发 BREAK 反馈
      this._enterPoiseBreak(game, 'parry');
    } else {
      this._cancelAttackByParry(game);
    }
  };

  /*
   * 玩家命中敌人。opts: { poise, knockback, hitstun, fromX?, facing? }
   * 返回 { killed, damage, overkill, brokePoise, stagger }
   */
  Enemy.prototype.takeHit = function (game, amount, opts) {
    opts = opts || {};
    if (this.dead) return { killed: false, damage: 0, alreadyDead: true };
    amount = Math.max(1, Math.round(amount));
    // Boss 二阶段必须触发：P1（含 roar 转场中）不能被一击跳过二阶段
    if (this.isBoss && this.ai && this.phase === 1) {
      if (this.hp - amount <= 0) {
        amount = Math.max(0, this.hp - 1);
        if (amount <= 0) {
          this.hitFlash = this.def.hitFlashTime || 0.07;
          return { killed: false, damage: 0, brokePoise: false, phaseGuard: true };
        }
      }
    }
    this.hp -= amount;
    this.hitFlash = this.def.hitFlashTime || 0.08;
    this.poiseRegenDelay = 2.2;
    var dir = 1;
    if (typeof opts.fromX === 'number') dir = this.x >= opts.fromX ? 1 : -1;
    else if (game && game.player) dir = this.x >= game.player.x ? 1 : -1;
    var kb = (opts.knockback || 0) * (1 - (this.def.knockbackResist || 0));

    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      this.deathT = 0;
      this.attack = null;
      this.state = 'dead';
      this.aggro = false;
      return { killed: true, damage: amount, overkill: -this.hp, brokePoise: false };
    }

    if (this.isBoss || this.isElite) {
      var broke = false;
      // 转场怒吼（roar）与已处于破绽/硬直时不再累计破绽，避免打断转场或无限压制
      if (this.state !== 'poisebreak' && this.state !== 'stagger' && !(this.isBoss && this.state === 'roar')) {
        this.poise -= (opts.poise || 0);
        if (this.poise <= 0) {
          broke = true;
          this._enterPoiseBreak(game, 'hit');
        }
      }
      if (kb) {
        var b = this.getBounds();
        this.x = clamp(this.x + dir * kb, b.left, b.right);
      }
      return { killed: false, damage: amount, brokePoise: broke };
    }

    // 普通敌人：受击硬直，打断前摇/后摇
    var hb = this.getBounds();
    this.x = clamp(this.x + dir * kb, hb.left, hb.right);
    this.poise = Math.max(0, this.poise - (opts.poise || 0));
    var stun = opts.hitstun || 0.24;
    if (this.poise <= 0) {
      this.poise = this.maxPoise;
      this.broken = true;
      this._enterStagger(Math.max(stun, this.def.poiseBreakTime || 0.90), true);
      if (game && game.onEnemyPoiseBreak) game.onEnemyPoiseBreak(this, 'hit');
      return { killed: false, damage: amount, brokePoise: true, stagger: true };
    }
    this.attack = null;
    this.state = 'hurt';
    this.stateTime = 0;
    this.hurtDuration = stun;
    this.broken = false;
    return { killed: false, damage: amount, brokePoise: false, stagger: true };
  };

  /* ---------- 每帧更新 ---------- */
  Enemy.prototype.update = function (dt, game) {
    game = game || this.game;
    this.animT += dt;
    this.spawnT += dt;
    if (!this.dead) this._updateBurn(dt, game || this.game);
    if (this.dead) { this.deathT += dt; return; }
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
    if (this.poiseRegenDelay > 0) this.poiseRegenDelay = Math.max(0, this.poiseRegenDelay - dt);
    else if ((this.isBoss || this.isElite) && this.poise < this.maxPoise && this.state !== 'poisebreak') {
      this.poise = Math.min(this.maxPoise, this.poise + (this.def.poiseRegen || 8) * dt);
    }

    if (this.def.halfHp && !this._halfNoticed && this.hp > 0 && this.hp <= this.maxHp * 0.5) {
      this._halfNoticed = true;
      var hh = this.def.halfHp;
      if (hh.speedMul && this.def.ai) {
        if (this.ai) this.ai.speedScale = (this.ai.speedScale || 1) * hh.speedMul;
        this._halfHpMul = hh.speedMul;
      }
      if (hh.cooldownMul && this.ai) this.ai.cooldownScale = (this.ai.cooldownScale || 1) * hh.cooldownMul;
      if (game && game.onMidBossHalfHp) game.onMidBossHalfHp(this, hh);
    }
    if (this.isBoss) { this._updateBoss(dt, game); return; }

    if (this.state === 'attack') { this._updateAttack(game, dt); return; }
    if (this.state === 'hurt') {
      this.stateTime += dt;
      if (this.stateTime >= this.hurtDuration) this._toChaseOrIdle();
      return;
    }
    if (this.state === 'stagger' || this.state === 'poisebreak') {
      this.stateTime += dt;
      if (this.stateTime >= this.staggerDuration) {
        this.stateTime = 0;
        this.broken = false;
        this.attackCooldown = Math.max(this.attackCooldown, 0.35);
        this._toChaseOrIdle();
      }
      return;
    }

    var player = game.player;
    var playerDead = !player || player.isDead();
    var dx = player ? player.x - this.x : 0;
    var dist = Math.abs(dx);
    if (this.alertCooldown > 0) this.alertCooldown = Math.max(0, this.alertCooldown - dt);
    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    var bounds = this.getBounds();

    if (!this.aggro) {
      // 巡逻
      if (this.patrol > 0) {
        this.x += this.patrolDir * (this.def.speed * 0.35) * dt;
        if (this.x > this.homeX + this.patrol) { this.x = this.homeX + this.patrol; this.patrolDir = -1; }
        if (this.x < this.homeX - this.patrol) { this.x = this.homeX - this.patrol; this.patrolDir = 1; }
        this.facing = this.patrolDir;
      } else {
        this.x += (this.homeX - this.x) * Math.min(1, dt * 4);
        this.facing = dx >= 0 ? 1 : -1;
      }
      this.state = 'idle';
      if (!playerDead && this.alertCooldown <= 0 && dist <= this.def.aggroRange && !(game.bossActive && !this.isBoss)) {
        this.aggro = true;
        this.state = 'chase';
        if (this.isElite) game.onEliteAggro && game.onEliteAggro(this);
      }
      return;
    }

    if (playerDead) { this.aggro = false; this.state = 'idle'; return; }
    if (dist > (this.def.deaggroRange || 400)) {
      this.aggro = false; this.state = 'idle';
      return;
    }

    this.facing = dx >= 0 ? 1 : -1;
    this.state = 'chase';

    if (this.type === 'acolyte') {
      // 远程：保持距离，火弹冷却好就施法
      var prefMin = this.def.preferredMin || 92;
      var prefMax = this.def.preferredMax || 155;
      if (dist < this.def.keepAway || dist < prefMin - 18) {
        this.x = clamp(this.x - this.facing * this.def.backstepSpeed * dt, bounds.left, bounds.right);
      } else if (dist > prefMax) {
        this.x = clamp(this.x + this.facing * this.def.speed * dt, bounds.left, bounds.right);
      }
      if (this.attackCooldown <= 0 && dist <= prefMax + 24 && dist >= 30) {
        this.startAttack('firebolt');
      }
      return;
    }

    if (this.type === 'sentinel') {
      // 精英：远程距离用突刺，近身横扫；半血后更激进
      var canSweep = dist <= 80;
      var canLunge = dist >= 66 && dist <= 150;
      if (this.attackCooldown <= 0) {
        var pick = null;
        if (canSweep && canLunge) pick = (this.lastAttackId === 'sweep' || this._rng() > 0.42) ? 'lunge' : 'sweep';
        else if (canSweep) pick = 'sweep';
        else if (canLunge) pick = 'lunge';
        if (pick) { this.startAttack(pick); return; }
      }
      if (dist > 62) {
        var enr3 = this._enrage();
        var spMul = this.hp / this.maxHp <= enr3.thresholdPct ? enr3.speedMul : 1;
        this.x = clamp(this.x + this.facing * this.def.speed * spMul * dt, bounds.left, bounds.right);
      } else if (dist < 38) {
        this.x = clamp(this.x - this.facing * this.def.speed * 0.4 * dt, bounds.left, bounds.right);
      }
      return;
    }

    // 烬骸：贴近后挥砍
    if (this.attackCooldown <= 0 && dist <= 56) {
      this.startAttack('slash');
      return;
    }
    if (dist > 42) {
      this.x = clamp(this.x + this.facing * this.def.speed * dt, bounds.left, bounds.right);
    }
  };

  Enemy.prototype._updateBoss = function (dt, game) {
    if (!game.bossActive || !this.encounterActive) {
      // 未进入战斗：站在王座前，面向玩家方向
      this.facing = game.player && game.player.x < this.x ? -1 : 1;
      this.state = 'idle';
      return;
    }
    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);

    if (this.state === 'attack') { this._updateAttack(game, dt); return; }

    if (this.state === 'roar') {
      this.stateTime += dt;
      if (this.stateTime >= this.roarDuration) {
        this.stateTime = 0;
        this.state = 'chase';
        this.phase = 2;
        if (this.ai) this.ai.onRoarFinished();
        if (game.onBossPhase2) game.onBossPhase2(this);
      }
      return;
    }
    if (this.state === 'poisebreak' || this.state === 'stagger') {
      this.stateTime += dt;
      if (this.stateTime >= this.staggerDuration) {
        this.stateTime = 0;
        this.broken = false;
        this.state = 'chase';
        this.attackCooldown = 0.15;
      }
      return;
    }

    if (!this.ai) {
      // 没有 AI 模块时的极简兜底：不会导致崩溃
      this.state = 'idle';
      return;
    }
    var intent = this.ai.update(dt, {
      bossX: this.x, playerX: game.player.x, hp: this.hp, maxHp: this.maxHp, poise: this.poise
    });
    if (!intent) return;
    switch (intent.action) {
      case 'dead':
        break;
      case 'busy':
        // roar 前的 busy 不会出现（AI 先返回 roar）；这里保持 idle 等待
        break;
      case 'roar': {
        this.state = 'roar';
        this.broken = false;
        this.stateTime = 0;
        this.roarDuration = intent.duration || 1.15;
        this.attack = null;
        this.facing = game.player.x >= this.x ? 1 : -1;
        game.onBossRoar(this);
        break;
      }
      case 'attack': {
        this.startAttack(intent.attackId);
        break;
      }
      case 'move': {
        this.state = 'chase';
        this.facing = intent.facing || (game.player.x >= this.x ? 1 : -1);
        var a = this.getBounds();
        var sp = intent.speed || this.def.speed;
        this.x = clamp(this.x + (intent.dir || 0) * sp * dt, a.left, a.right);
        break;
      }
      case 'idle':
      default: {
        this.state = 'idle';
        this.facing = intent.facing || (game.player.x >= this.x ? 1 : -1);
        break;
      }
    }
  };

  /* 工厂：按主线生成全部敌人；普通敌人永远重置，精英/Boss 按永久击杀状态处理 */
  Enemy.prototype.markPermanentDead = function () {
    this.dead = true; this.hp = 0; this.aggro = false; this.attack = null; this.state = 'dead';
    this._hpInit = false;
  };

  AV.Enemy = Enemy;

  function EnemyManager(game) {
    this.game = game;
    this.list = [];
    this._build();
  }

  EnemyManager.prototype._build = function () {
    var world = (this.game && this.game.world) || AV.CONFIG.world;
    this.list = [];
    var i;
    if (Array.isArray(world.waves)) {
      // 章节波次：仅构建第 0 波；后续波次在玩家到达触发点时动态 spawn
      var w0 = world.waves[0];
      var s0 = (w0 && w0.spawns) || [];
      for (i = 0; i < s0.length; i++) {
        var sp0 = Object.assign({ wave: 0 }, s0[i]);
        var def0 = AV.CONFIG.enemies[sp0.type];
        if (!def0) continue;
        this.list.push(new Enemy(this.game, def0, sp0, 'e_' + (sp0.id || (sp0.type + '_' + i))));
      }
    } else {
      for (i = 0; i < world.enemySpawns.length; i++) {
        var sp = world.enemySpawns[i];
        var def = AV.CONFIG.enemies[sp.type];
        if (!def) continue;
        this.list.push(new Enemy(this.game, def, sp, 'e_' + (sp.id || (sp.type + '_' + i))));
      }
    }
    var bs = world.bossSpawn || (world.chapterId ? null : ((AV.CONFIG.world && AV.CONFIG.world.bossSpawn) || null));
    if (bs) {
      var bdef = AV.CONFIG.enemies[bs.type];
      if (bdef) this.list.push(new Enemy(this.game, bdef, bs, 'e_' + bs.id));
    }
    if (world.midBossSpawn) {
      var ms = world.midBossSpawn;
      var mdef = AV.CONFIG.enemies[ms.type];
      if (mdef) this.list.push(new Enemy(this.game, mdef, ms, 'e_' + ms.id));
    }
  };

  EnemyManager.prototype.spawn = function (spawn) {
    if (!spawn) return null;
    var def = AV.CONFIG.enemies[spawn.type];
    if (!def) return null;
    var e = new Enemy(this.game, def, spawn, 'e_' + (spawn.id || (spawn.type + '_' + this.list.length + '_' + Math.floor(Math.random() * 1e6))));
    this.list.push(e);
    return e;
  };

  EnemyManager.prototype.removeWaveEnemies = function () {
    this.list = this.list.filter(function (e) { return e.isBoss || e.isMidBoss || e.permanent; });
  };

  EnemyManager.prototype.resetBosses = function (game) {
    var p = (game && game.progress) || {};
    var chapters = p.chapters || {};
    for (var i = 0; i < this.list.length; i++) {
      var e = this.list[i];
      if (!(e.isBoss || e.isMidBoss)) continue;
      var permDead = false;
      if (e.type === 'boss') permDead = p.bossDefeated === true;
      else if (e.type === 'forge_warden') permDead = !!(chapters.ch3 && chapters.ch3.bossDefeated);
      else if (e.type === 'frost_knight') permDead = !!(chapters.ch5 && chapters.ch5.bossDefeated);
      else if (e.type === 'shadow_knight') permDead = !!(chapters.ch4 && chapters.ch4.bossDefeated);
      else if (e.type === 'sentinel') permDead = p.eliteDefeated === true;
      e.resetForCheckpoint(game, { permanentDead: permDead });
    }
  };

  EnemyManager.prototype.getBoss = function () {
    for (var i = 0; i < this.list.length; i++) if (this.list[i].isBoss && !this.list[i].isMidBoss) return this.list[i];
    return null;
  };

  EnemyManager.prototype.getMidBoss = function () {
    for (var i = 0; i < this.list.length; i++) if (this.list[i].isMidBoss) return this.list[i];
    return null;
  };

  EnemyManager.prototype.resetForCheckpoint = function (game, opts) {
    var world = (game && game.world) || AV.CONFIG.world;
    if (world && Array.isArray(world.waves)) {
      this.resetBosses(game);
      return;
    }
    for (var i = 0; i < this.list.length; i++) {
      var e = this.list[i];
      var permDead = false;
      if (e.type === 'sentinel' && ((game && game.progress && game.progress.eliteDefeated) || (opts && opts.eliteDefeated))) permDead = true;
      if (e.isBoss && ((game && game.progress && game.progress.bossDefeated) || (opts && opts.bossDefeated))) permDead = true;
      e.resetForCheckpoint(game, { permanentDead: permDead });
    }
  };

  EnemyManager.prototype.resetAlert = function (game, opts) {
    for (var i = 0; i < this.list.length; i++) this.list[i].resetAlert(game, opts);
  };

  EnemyManager.prototype.update = function (dt, game) {
    for (var i = 0; i < this.list.length; i++) this.list[i].update(dt, game);
  };

  EnemyManager.prototype.aliveEnemies = function () {
    return this.list.filter(function (e) { return !e.dead; });
  };

  AV.EnemyManager = EnemyManager;
  if (typeof module !== 'undefined' && module.exports) module.exports = { Enemy: Enemy, EnemyManager: EnemyManager };
})(typeof window !== 'undefined' ? window : globalThis);
