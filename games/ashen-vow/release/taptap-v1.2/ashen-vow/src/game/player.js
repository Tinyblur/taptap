/*
 * 玩家控制器（余烬行者）：移动 / 轻击三连 / 重击 / 闪避 / 格挡·弹反 / 技能 / 饮药 / 受击 / 死亡。
 * 只做模拟，不直接绘制；坐标与时间单位均为低分辨率世界像素与秒。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function nowSec() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() / 1000 : Date.now() / 1000; }

  function Player(game, x, facing) {
    this.game = game;
    this.input = game.input;
    this.cfg = AV.CONFIG.player;
    this.x = x;
    this.y = AV.CONFIG.world.groundY;
    this.facing = facing || 1;
    this.maxHp = this.cfg.maxHp;
    this.hp = this.maxHp;
    this.maxStamina = this.cfg.maxStamina;
    this.stamina = this.maxStamina;
    this.maxFlasks = this.cfg.flasks;
    this.flasks = this.maxFlasks;
    this.state = 'idle';
    this.action = null;
    this.animT = 0;
    this.invuln = 0;
    this.reviveInvuln = 0;
    this.hurtInvuln = 0;
    this.burstTimer = 0;
    this.aegis = null;
    this.coldTimer = 0;
    this.staminaDelay = 0;
    this.buffer = null;
    this.chainNext = null;
    this.chainTimer = 0;
    this.counterTimer = 0;
    this.perfectBuffTimer = 0;
    this.cooldowns = {};
    this.mods = { maxHp: 0, damageMul: 0, parryWindowMul: 0, parryStamina: 0, parryHeal: 0, perfectDodgeRefund: 0 };
    this._unlockHintSeen = {};
    this.attackMul = 1;
    this.parryDuration = this.cfg.parryWindow;
    this.parryTimer = 0;
    this.guardFlash = 0;
    this.guardHit = 0;
    this.dodgeJustified = false;
    this.dodgeCooldown = 0;
    this.airOffset = 0;
    this.stepTimer = 0;
    this.actionSerial = 0;
    this.warmthTimer = 0;
    this.warmthCounterAvailable = false;
    this.burstTimer = 0;
    this.aegis = null;
    this.coldTimer = 0;
    this.slowTimer = 0;
    this.lastSkillId = null;
    this.lastSkillTime = -99;
    this._lastPostExecAt = -99;
    this.times = { lastHitTakenAt: -99, lastParryAt: -99, lastDodgeAt: -99, lastAttackAt: -99 };
    this.resetCooldowns();
  }

  Player.prototype.resetCooldowns = function () {
    this.cooldowns = {};
    var skills = AV.CONFIG.skillOrder || [];
    for (var i = 0; i < skills.length; i++) this.cooldowns[skills[i]] = 0;
  };

  Player.prototype.applyModifiers = function (mods, opts) {
    opts = opts || {};
    var oldMax = this.maxHp;
    this.mods = {
      maxHp: mods.maxHp || 0,
      damageMul: mods.damageMul || 0,
      parryWindowMul: mods.parryWindowMul || 0,
      parryStamina: mods.parryStamina || 0,
      parryHeal: mods.parryHeal || 0,
      perfectDodgeRefund: mods.perfectDodgeRefund || 0
    };
    var quench = (this.game.progress && this.game.progress.quenchLevel) || 0;
    var skin = (AV.Progression && AV.Progression.computeSkinBonus) ? AV.Progression.computeSkinBonus(this.game.progress) : { maxHpPct: 0 };
    // 皮肤收藏加成只放大基础生命（不放大被动/淬火）
    var baseHp = Math.round(this.cfg.maxHp * (1 + (skin.maxHpPct || 0)));
    this.maxHp = baseHp + this.mods.maxHp + quench * AV.CONFIG.upgrade.hpPerLevel;
    this.skinBonus = skin;
    this.parryDuration = this.cfg.parryWindow * (1 + this.mods.parryWindowMul);
    this.attackMul = 1 + this.mods.damageMul + quench * AV.CONFIG.upgrade.damagePerLevel;
    if (this.game && this.game.trialMods && this.game.trialMods.playerMaxHpMul) {
      this.maxHp = Math.max(1, Math.round(this.maxHp * this.game.trialMods.playerMaxHpMul));
    }
    if (opts.healDelta) {
      var delta = Math.max(0, this.maxHp - oldMax);
      this.hp = Math.min(this.maxHp, this.hp + delta);
    }
    if (this.hp > this.maxHp) this.hp = this.maxHp;
    return this;
  };

  /* ---------- v1.2 成长/外观读取 ---------- */
  Player.prototype.weapon = function () {
    var p = this.game && this.game.progress;
    var id = (p && p.weapons && p.weapons.equipped) || 'ember_longsword';
    return (AV.CONFIG.weapons && AV.CONFIG.weapons[id]) || (AV.CONFIG.weapons && AV.CONFIG.weapons.ember_longsword) || null;
  };
  Player.prototype.weaponLevel = function () {
    var p = this.game && this.game.progress;
    var id = (p && p.weapons && p.weapons.equipped) || 'ember_longsword';
    var lv = (p && p.weapons && p.weapons.level && p.weapons.level[id]) || 1;
    return Math.max(1, Math.min(5, lv));
  };
  Player.prototype.weaponRow = function () {
    var rows = AV.CONFIG.weaponLevels || [];
    var lv = this.weaponLevel();
    for (var i = 0; i < rows.length; i++) if (rows[i].level === lv) return rows[i];
    return rows[0] || { level: 1, dmgMul: 0, startupReduce: 0, poiseMul: 0, crit: 0 };
  };
  Player.prototype.skinDef = function () {
    var p = this.game && this.game.progress;
    var id = (p && p.skins && p.skins.equipped) || 'ember_wanderer';
    return (AV.CONFIG.skins && AV.CONFIG.skins[id]) || (AV.CONFIG.skins && AV.CONFIG.skins.ember_wanderer) || null;
  };
  Player.prototype.fxSkinDef = function () {
    var p = this.game && this.game.progress;
    var id = (p && p.fxSkins && p.fxSkins.equipped) || 'fx_ember_gold';
    return (AV.CONFIG.fxSkins && AV.CONFIG.fxSkins[id]) || (AV.CONFIG.fxSkins && AV.CONFIG.fxSkins.fx_ember_gold) || null;
  };
  Player.prototype.getCosmetics = function () {
    return { skin: this.skinDef(), fx: this.fxSkinDef(), weapon: this.weapon() };
  };
  Player.prototype.skillStats = function (id) {
    var prog = this.game && this.game.progress;
    if (AV.Progression) {
      var lv = AV.Progression.getSkillLevel(prog, id);
      var st = AV.Progression.getSkillStats(id, lv);
      if (st) return this._applyWeaponSkillBonus(st);
    }
    var def = AV.CONFIG.skills[id];
    return def ? this._applyWeaponSkillBonus(def) : null;
  };
  Player.prototype._applyWeaponSkillBonus = function (stats) {
    var w = this.weapon();
    var b = (w && w.skillBonus) ? w.skillBonus : null;
    var out = stats;
    if (!b) return out;
    if (b.cooldownMul) out.cooldown = Math.round(out.cooldown * (1 - b.cooldownMul) * 10) / 10;
    if (b.damageMul) out.damage = Math.round(out.damage * (1 + b.damageMul));
    if (b.poiseMul) out.poise = Math.round((out.poise || 0) * (1 + b.poiseMul));
    if (b.rangeMul && out.range) out.range = Math.round(out.range * (1 + b.rangeMul));
    if (b.critChance) out.critChanceBonus = (out.critChanceBonus || 0) + b.critChance;
    return out;
  };
  Player.prototype.getBurnDmgMul = function () {
    var skin = (AV.Progression && AV.Progression.computeSkinBonus) ? AV.Progression.computeSkinBonus(this.game.progress) : null;
    var mul = 1;
    if (skin && skin.burnDmgPct) mul *= (1 + skin.burnDmgPct);
    if (this.game.trialMods && this.game.trialMods.burnDmgMul) mul *= this.game.trialMods.burnDmgMul;
    return mul;
  };
  Player.prototype.tryPostExecuteInvuln = function (sec, cd) {
    var now = this.animT;
    var lastAt = (this._lastPostExecAt === undefined || this._lastPostExecAt === null) ? -99 : this._lastPostExecAt;
    if (now - lastAt < (cd || 2.0)) return false;
    this._lastPostExecAt = now;
    this.invuln = Math.max(this.invuln, sec || 0.4);
    return true;
  };
  Player.prototype._attackSpeedMul = function () {
    var mul = 1;
    var burst = AV.CONFIG.comboBurst || {};
    if (this.burstTimer > 0) mul *= (1 + (burst.attackSpeedMul || 0.15));
    if (this.game.trialMods && this.game.trialMods.playerAttackSpeedMul) mul *= this.game.trialMods.playerAttackSpeedMul;
    if (this.coldTimer > 0) mul *= 0.85;
    return mul;
  };
  Player.prototype._moveSpeedMul = function () {
    var mul = 1;
    var burst = AV.CONFIG.comboBurst || {};
    if (this.burstTimer > 0) mul *= (1 + (burst.moveSpeedMul || 0.10));
    if (this.game.trialMods && this.game.trialMods.playerSpeedMul) mul *= this.game.trialMods.playerSpeedMul;
    if (this.coldTimer > 0) mul *= 0.85;
    return mul;
  };
  Player.prototype._tryDodgeCancel = function (a) {
    var dc = AV.CONFIG.dodgeCancel || {};
    if (!dc.recoveryCancel || !a || a.cancelUsed) return false;
    if (a.recoveryStart === undefined || a.t < a.recoveryStart) return false;
    if (this.dodgeCooldown > 0 || this.stamina < this.cfg.dodge.cost) return false;
    if (!(this.buffer && this.buffer.action === 'dodge')) return false;
    this.buffer = null;
    a.cancelUsed = true;
    this._startDodge();
    if (this.game.emit) this.game.emit('dodge_cancel', { from: a.type });
    return true;
  };

  Player.prototype.getDrawPose = function () {
    var a = this.action;
    return {
      x: this.x, y: this.y, facing: this.facing, state: this.state,
      actionType: a ? a.type : null, actionId: a ? (a.id || a.skillId || a.attackId) : null,
      actionT: a ? a.t : 0, actionDur: a ? (a.duration || 0.3) : 0.3,
      animT: this.animT, airOffset: this.airOffset || 0,
      guardFlash: this.guardFlash, parryActive: this.parryTimer > 0,
      reviving: this.reviveInvuln > 0, invulnerable: this.invuln > 0 || this.reviveInvuln > 0,
      counterTimer: this.counterTimer, perfectBuff: this.perfectBuffTimer > 0,
      hitstun: this.state === 'hitstun', warmth: this.warmthTimer > 0,
      burst: this.burstTimer > 0, aegis: !!this.aegis, cold: this.coldTimer > 0,
      skinId: (this.skinDef() || {}).id || null, fxId: (this.fxSkinDef() || {}).id || null
    };
  };

  Player.prototype.isDead = function () { return this.state === 'dead'; };

  Player.prototype.getBounds = function () {
    return this.game.getPlayerBounds();
  };

  /* 清空动作、回到待机（不改变 x/hp） */
  Player.prototype._toIdle = function () {
    this.state = 'idle';
    this.action = null;
    this.airOffset = 0;
    this.parryTimer = 0;
  };

  Player.prototype.fullRestore = function () {
    this.hp = this.maxHp;
    this.stamina = this.maxStamina;
    this.flasks = this.maxFlasks;
    this.invuln = 0;
    this.reviveInvuln = 0;
    this.hurtInvuln = 0;
    this.staminaDelay = 0;
    this.counterTimer = 0;
    this.perfectBuffTimer = 0;
    this.warmthTimer = 0;
    this.warmthCounterAvailable = false;
    this.parryTimer = 0;
    this.guardFlash = 0;
    this.guardHit = 0;
    this.buffer = null;
    this.chainNext = null;
    this.chainTimer = 0;
    this.dodgeCooldown = 0;
    this.resetCooldowns();
    this._toIdle();
  };

  Player.prototype.spawnAt = function (x, opts) {
    opts = opts || {};
    this.x = x;
    this.y = AV.CONFIG.world.groundY;
    this.facing = opts.facing || 1;
    this.fullRestore();
    this.invuln = opts.invuln || 0;
  };

  /* 广告复活/余火重燃：opts.hpRatio（默认 config.ads.revive.hpRatio）；opts.full=true 满血满精力（重燃） */
  Player.prototype.reviveAt = function (x, invulnSec, opts) {
    opts = opts || {};
    var ads = AV.CONFIG.ads;
    this.x = x;
    this.facing = this.facing || 1;
    var quench = (this.game.progress && this.game.progress.quenchLevel) || 0;
    this.maxHp = this.cfg.maxHp + this.mods.maxHp + quench * AV.CONFIG.upgrade.hpPerLevel;
    var ratio = opts.hpRatio !== undefined ? opts.hpRatio : ads.revive.hpRatio;
    this.hp = opts.full ? this.maxHp : Math.ceil(this.maxHp * ratio);
    this.stamina = this.maxStamina;
    this.invuln = 0;
    this.hurtInvuln = 0;
    this.burstTimer = 0;
    this.aegis = null;
    this.coldTimer = 0;
    var invulnMs = invulnSec === undefined ? ads.revive.invulnMs : invulnSec * 1000;
    this.reviveInvuln = invulnMs / 1000;
    this.staminaDelay = 0;
    this.counterTimer = 0;
    this.perfectBuffTimer = 0;
    this.warmthTimer = 0;
    this.warmthCounterAvailable = false;
    this.buffer = null;
    this.chainNext = null;
    this.chainTimer = 0;
    this.dodgeCooldown = 0;
    this.resetCooldowns();
    this._toIdle();
  };

  Player.prototype.heal = function (amount) {
    var n = Math.max(0, Math.round(Number(amount) || 0));
    if (n <= 0) return 0;
    var before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + n);
    return this.hp - before;
  };

  Player.prototype._readInput = function () {
    var input = this.input;
    if (!input) return;
    var actions = ['dodge', 'light', 'heavy', 'guard', 'heal'];
    var order = (AV.CONFIG.skillOrder || []);
    for (var k = 0; k < order.length; k++) actions.push('skill:' + order[k]);
    for (var i = 0; i < actions.length; i++) {
      if (input.consume(actions[i])) {
        this.buffer = { action: actions[i], ttl: this.cfg.attackBuffer };
      }
    }
  };

  Player.prototype._deny = function (text) {
    if (this.game.emitDeny) this.game.emitDeny(text || '精力不足');
    if (this.game.sfx) this.game.sfx('deny');
  };

  Player.prototype._setBufferFromAction = function (action) {
    this.buffer = { action: action, ttl: this.cfg.attackBuffer };
  };

  Player.prototype.update = function (dt) {
    if (this.state === 'dead') return;
    var cfg = this.cfg;
    this.animT += dt;

    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    if (this.reviveInvuln > 0) this.reviveInvuln = Math.max(0, this.reviveInvuln - dt);
    if (this.hurtInvuln > 0) {
      this.hurtInvuln = Math.max(0, this.hurtInvuln - dt);
      if (this.hurtInvuln < 1e-6) this.hurtInvuln = 0;
    }
    if (this.guardFlash > 0) this.guardFlash = Math.max(0, this.guardFlash - dt);
    if (this.guardHit > 0) this.guardHit = Math.max(0, this.guardHit - dt);
    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.counterTimer > 0) this.counterTimer = Math.max(0, this.counterTimer - dt);
    if (this.perfectBuffTimer > 0) this.perfectBuffTimer = Math.max(0, this.perfectBuffTimer - dt);
    if (this.warmthTimer > 0) this.warmthTimer = Math.max(0, this.warmthTimer - dt);
    if (this.coldTimer > 0) this.coldTimer = Math.max(0, this.coldTimer - dt);
    if (this.slowTimer > 0) this.slowTimer = Math.max(0, this.slowTimer - dt);
    if (this.aegis) {
      this.aegis.remaining -= dt;
      if (this.aegis.remaining <= 0) this._expireAegis(true);
    }
    if (this.chainTimer > 0) {
      this.chainTimer = Math.max(0, this.chainTimer - dt);
      if (this.chainTimer <= 0 && this.state === 'idle') this.chainNext = null;
    }
    for (var sid in this.cooldowns) {
      if (Object.prototype.hasOwnProperty.call(this.cooldowns, sid) && this.cooldowns[sid] > 0) {
        this.cooldowns[sid] = Math.max(0, this.cooldowns[sid] - dt);
      }
    }
    // 精力回复
    if (this.staminaDelay > 0) this.staminaDelay = Math.max(0, this.staminaDelay - dt);
    if (this.staminaDelay <= 0 && this.stamina < this.maxStamina) {
      var rate = cfg.staminaRegen * (this.state === 'guard' ? 0.55 : 1);
      this.stamina = Math.min(this.maxStamina, this.stamina + rate * dt);
    }

    // 输入采集
    this._readInput();
    if (this.buffer) {
      this.buffer.ttl -= dt;
      if (this.buffer.ttl <= 0) this.buffer = null;
    }

    // 计时器：格挡/弹反窗口
    if (this.state === 'guard') {
      if (this.parryTimer > 0) this.parryTimer = Math.max(0, this.parryTimer - dt);
    }

    switch (this.state) {
      case 'idle':
      case 'run':
        this._updateFree(dt);
        break;
      case 'attack':
        this._updateAttack(dt);
        break;
      case 'dodge':
        this._updateDodge(dt);
        break;
      case 'guard':
        this._updateGuard(dt);
        break;
      case 'heal':
        this._updateHeal(dt);
        break;
      case 'skill':
        this._updateSkill(dt);
        break;
      case 'hitstun':
        this._updateHitstun(dt);
        break;
      default:
        break;
    }
  };

  Player.prototype._updateFree = function (dt) {
    var cfg = this.cfg;
    var input = this.input;
    var axis = input ? input.axis() : 0;
    var a = this.buffer ? this.buffer.action : null;
    if (a) {
      // 具体能否执行（精力/CD/药瓶/解锁）由各 _start* 自行校验并给出提示
      this.buffer = null;
      this._startAction(a);
      return;
    }
    // 移动
    if (axis !== 0) {
      this.facing = axis > 0 ? 1 : -1;
      var b = this.getBounds();
      this.x = clamp(this.x + axis * cfg.speed * this._moveSpeedMul() * dt, b.left, b.right);
      this.state = 'run';
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = 0.27;
        if (this.game.sfx) this.game.sfx('step');
      }
    } else {
      this.state = 'idle';
    }
    // 按住格挡：进入格挡并获得一次弹反窗口
    if (input && input.isDown('guard') && !(this.buffer && this.buffer.action === 'guard')) {
      this._startGuard();
    }
  };

  Player.prototype._canStart = function (action) {
    if (action === 'guard') return true;
    if (action === 'light' || action === 'heavy') return true;
    if (action === 'dodge') return this.stamina >= this.cfg.dodge.cost;
    if (action === 'heal') return this.flasks > 0 && this.hp < this.maxHp;
    if (action.indexOf('skill:') === 0) {
      var sid = action.slice(6);
      var sdef = this.skillStats(sid);
      if (!sdef) return false;
      if (!this.game.hasSkill(sid)) return false;
      if ((this.cooldowns[sid] || 0) > 0) return false;
      return this.stamina >= sdef.stamina;
    }
    return false;
  };

  Player.prototype._startAction = function (action) {
    var cfg = this.cfg;
    if (action === 'light') {
      var id = 'light1';
      if (this.chainNext && this.chainTimer > 0) id = this.chainNext;
      this.chainNext = null;
      this.chainTimer = 0;
      this._startAttack(id);
    } else if (action === 'heavy') {
      // 重击不接续轻击连段
      this.chainNext = null;
      this.chainTimer = 0;
      this._startAttack('heavy');
    } else if (action === 'dodge') {
      this._startDodge();
    } else if (action === 'guard') {
      this._startGuard();
    } else if (action === 'heal') {
      if (this.flasks <= 0) { this._deny('余火露已用尽'); return; }
      if (this.hp >= this.maxHp) { this._deny('生命已满'); return; }
      this._startHeal();
    } else if (action.indexOf('skill:') === 0) {
      this._startSkill(action.slice(6));
    }
  };

  /* ---------- 轻击 / 重击 ---------- */
  Player.prototype._startAttack = function (attackId) {
    var base = AV.CONFIG.attacks[attackId];
    if (!base) return;
    if (this.stamina < base.stamina) {
      this._deny('精力不足');
      this._toIdle();
      return;
    }
    var w = this.weapon();
    var row = this.weaponRow();
    var speed = this._attackSpeedMul();
    var startupMul = (w && w.startupMul && w.startupMul[attackId]) || 1;
    var recoveryMul = (w && w.recoveryMul && w.recoveryMul[attackId]) || 1;
    var atkMul = (w && w.attackMul && w.attackMul[attackId]) || 1;
    var startup = (base.startup * startupMul) * (1 - (row.startupReduce || 0)) / speed;
    var recovery = (base.recovery * recoveryMul) * (1 - (row.startupReduce || 0)) / speed;
    var def = {
      id: base.id, label: base.label, startup: startup, active: base.active, recovery: recovery,
      damage: base.damage * atkMul * (1 + (row.dmgMul || 0)),
      stamina: base.stamina, reach: base.reach * ((w && w.reachMul) || 1) + (attackId === 'heavy' ? ((w && w.heavyReachBonus) || 0) : 0),
      lunge: base.lunge, poise: base.poise * (attackId === 'heavy' ? ((w && w.heavyPoiseMul) || 1) : 1) * (1 + (row.poiseMul || 0)),
      knockback: (attackId === 'heavy' && w && w.heavyKnockback) ? w.heavyKnockback : base.knockback,
      hitstop: base.hitstop, shake: base.shake, hitstun: base.hitstun,
      slashStyle: base.slashStyle, slashRadius: base.slashRadius, next: base.next,
      critBonus: (base.critBonus || 0) + ((w && w.critChanceBonus) || 0) + (row.crit || 0) + (attackId === 'heavy' ? ((w && w.heavyCritBonus) || 0) : 0)
    };
    this.stamina -= base.stamina;
    this.staminaDelay = this.cfg.staminaRegenDelay;
    this.facing = this.input && this.input.axis() !== 0 ? (this.input.axis() > 0 ? 1 : -1) : this.facing;
    this.actionSerial++;
    this.state = 'attack';
    var hitsTotal = (attackId === 'heavy' && w && w.heavyHits) ? w.heavyHits : 1;
    this.action = {
      type: 'attack', id: attackId, def: def, t: 0, hitDone: false, serial: this.actionSerial,
      hitsTotal: hitsTotal, hitsDone: 0, recoveryStart: def.startup + def.active,
      duration: def.startup + def.active + def.recovery
    };
    this.times.lastAttackAt = this.animT;
  };

  Player.prototype._updateAttack = function (dt) {
    var a = this.action;
    if (!a) { this._toIdle(); return; }
    var def = a.def;
    a.t += dt;
    var activeAt = def.startup;
    var activeEnd = def.startup + def.active;
    var total = activeEnd + def.recovery;
    var input = this.input;
    var axis = input ? input.axis() : 0;

    if (this._tryDodgeCancel(a)) return;

    if (!a.hitDone && a.t >= activeAt - 0.0001) {
      a.hitDone = true;
      // 挥砍时的小步突进
      if (def.lunge) {
        var b = this.getBounds();
        this.x = clamp(this.x + this.facing * def.lunge, b.left, b.right);
      }
      var wdef = this.weapon();
      var wBurn = (def.id !== 'heavy' || !wdef || !wdef.burn) ? ((wdef && wdef.burn) || null) : wdef.burn;
      var totalHits = a.hitsTotal || 1;
      for (var hh = 0; hh < totalHits; hh++) {
        var bonus = this._currentBonusMul();
        var res = this.game.resolvePlayerMelee({
          source: 'attack', attackId: def.id, hitIndex: hh, shape: 'front',
          baseDamage: def.damage, bonusMul: bonus, critChance: AV.CONFIG.player.crit.chance + (def.critBonus || 0),
          critMul: AV.CONFIG.player.crit.multiplier, reach: def.reach,
          poise: def.poise, knockback: def.knockback, hitstun: def.hitstun,
          hitstop: def.hitstop, shake: def.shake,
          skillId: null, isSkill: false,
          executeHpPct: (wdef && wdef.executeHpPct) || undefined,
          burn: wBurn
        });
        var hitCount = res && res.hits ? res.hits.length : 0;
        if (hitCount > 0 && this.counterTimer > 0) this.counterTimer = 0;
      }
      this.game.spawnSlash(this.x, this.y - 24, def.slashStyle || 'light', this.facing, def.slashRadius || 44);
      if (totalHits > 1) this.game.spawnSlash(this.x + this.facing * 8, this.y - 30, def.slashStyle || 'light', -this.facing, (def.slashRadius || 44) * 0.85);
      this.game.sfx(def.id === 'heavy' ? 'heavy' : 'light');
    }
    // 后摇阶段可轻微转向，便于调整下一击
    if (a.t > activeEnd && axis !== 0 && a.t < total - 0.06) this.facing = axis > 0 ? 1 : -1;

    if (a.t >= total) {
      this._toIdle();
      if (def.next) {
        this.chainNext = def.next;
        this.chainTimer = 0.46;
      } else {
        this.chainNext = null;
        this.chainTimer = 0;
      }
      if (this.buffer) {
        // 不在这里直接启动，下一帧 _updateFree 处理（保留缓冲）
      }
    }
  };

  Player.prototype._currentBonusMul = function () {
    var b = 0;
    if (this.counterTimer > 0) b += 0.5;
    if (this.perfectBuffTimer > 0) b += AV.CONFIG.player.dodge.perfectBuff;
    return b;
  };

  /* ---------- 闪避 ---------- */
  Player.prototype._startDodge = function () {
    var cfg = this.cfg.dodge;
    if (this.dodgeCooldown > 0) { this._deny('闪避冷却中'); return; }
    if (this.stamina < cfg.cost) { this._deny('精力不足'); return; }
    this.stamina -= cfg.cost;
    this.staminaDelay = this.cfg.staminaRegenDelay;
    this.facing = this.input && this.input.axis() !== 0 ? (this.input.axis() > 0 ? 1 : -1) : this.facing;
    this.action = { type: 'dodge', t: 0, duration: cfg.duration, ghostT: 0 };
    this.state = 'dodge';
    this.dodgeJustified = false;
    this.chainNext = null;
    this.chainTimer = 0;
    this.times.lastDodgeAt = this.animT;
    this.game.spawnDodgeDust(this.x, this.y, -this.facing);
    this.game.sfx('dodge');
    // 首个残影
    this.game.spawnPlayerAfterimage(this.getDrawPose(), { tint: '#66e6ff', life: 0.24, alpha: 0.5 });
  };

  Player.prototype._updateDodge = function (dt) {
    var a = this.action;
    var cfg = this.cfg.dodge;
    if (!a) { this._toIdle(); return; }
    a.t += dt;
    var b = this.getBounds();
    this.x = clamp(this.x + this.facing * cfg.speed * dt, b.left, b.right);
    a.ghostT -= dt;
    if (a.ghostT <= 0 && a.t < cfg.duration - 0.03) {
      a.ghostT = 0.045;
      this.game.spawnPlayerAfterimage(this.getDrawPose(), { tint: '#66e6ff', life: 0.24, alpha: 0.48 });
    }
    if (a.t >= cfg.duration) {
      this.dodgeCooldown = cfg.cooldown || 0;   // 闪避结束后的 0.1s 收招冷却
      this._toIdle();
    }
  };

  /* ---------- 格挡 / 弹反 ---------- */
  Player.prototype._startGuard = function () {
    if (this.stamina <= 0) { this._deny('精力不足'); return; }
    this.state = 'guard';
    this.action = { type: 'guard', t: 0 };
    this.parryTimer = this.parryDuration;
    this.chainNext = null;
    this.chainTimer = 0;
    this.airOffset = 0;
  };

  Player.prototype._updateGuard = function (dt) {
    var a = this.action;
    if (a) a.t += dt;
    var held = this.input && this.input.isDown('guard');
    if (!held && this.parryTimer <= 0 && this.guardHit <= 0) {
      this._toIdle();
    }
  };

  /* ---------- 饮药 ---------- */
  Player.prototype._startHeal = function () {
    this.action = { type: 'heal', t: 0, applied: false, duration: this.cfg.flaskUseTime };
    this.state = 'heal';
    this.game.sfx('heal');
  };

  Player.prototype._updateHeal = function (dt) {
    var a = this.action;
    if (!a) { this._toIdle(); return; }
    var input = this.input;
    var axis = input ? input.axis() : 0;
    a.t += dt;
    if (axis !== 0) {
      var b = this.getBounds();
      this.facing = axis > 0 ? 1 : -1;
      this.x = clamp(this.x + axis * this.cfg.speed * this.cfg.flaskMoveFactor * this._moveSpeedMul() * dt, b.left, b.right);
    }
    if (a.t >= a.duration) {
      if (!a.applied && this.flasks > 0) {
        this.flasks -= 1;
        var healAmt = this.cfg.flaskHeal * ((this.game.trialMods && this.game.trialMods.flaskHealMul) || 1);
        this.hp = Math.min(this.maxHp, this.hp + healAmt);
        a.applied = true;
        this.game.emitHeal(this.x, this.y);
      }
      this._toIdle();
    }
  };

  /* ---------- 技能 ---------- */
  Player.prototype._startSkill = function (id) {
    var def = this.skillStats(id);
    if (!def) return;
    if (!this.game.hasSkill(id)) {
      var short = (def.unlock && def.unlock.short) ? def.unlock.short : '';
      var firstHint = !this._unlockHintSeen[id];
      this._unlockHintSeen[id] = true;
      this._deny(firstHint && short ? ('技能尚未觉醒：' + short) : '技能尚未觉醒');
      return;
    }
    if ((this.cooldowns[id] || 0) > 0) { this._deny('技能冷却中'); return; }
    if (this.stamina < def.stamina) { this._deny('精力不足'); return; }
    var axis = this.input && this.input.axis() !== 0 ? (this.input.axis() > 0 ? 1 : -1) : 0;
    if (axis !== 0) this.facing = axis;
    this.stamina -= def.stamina;
    this.staminaDelay = this.cfg.staminaRegenDelay;
    this.cooldowns[id] = def.cooldown;
    this.chainNext = null;
    this.chainTimer = 0;
    // 技能连携：1.2s 内连续释放两个不同主动技能，第二段伤害 ×1.08
    var chainCfg = AV.CONFIG.skillChain || {};
    var chainMul = 1;
    if (this.lastSkillId && (this.game.time - this.lastSkillTime) <= (chainCfg.window || 1.2)) {
      if (!chainCfg.distinctOnly || this.lastSkillId !== id) chainMul = 1 + (chainCfg.damageMul || 0.08);
    }
    this.lastSkillId = id;
    this.lastSkillTime = this.game.time;
    // 余火壁垒：施放即获得护盾
    if (id === 'ember_aegis') {
      var absorb = Math.ceil(this.maxHp * (def.shieldPct || 0.20));
      var prev = this.aegis;
      this.aegis = {
        remaining: def.shieldDuration || 5,
        absorbs: Math.max(absorb, prev ? prev.absorbs : 0),
        maxAbsorbs: Math.max(absorb, prev ? prev.maxAbsorbs : 0),
        radius: def.radius || 70, burst: def.damage || 18, poise: def.poise || 16,
        knockback: def.knockback || 30, finalDamage: def.finalDamage || 14,
        lastBurstAt: prev ? prev.lastBurstAt : -99
      };
      if (this.game.fx) this.game.fx.spawnShockwave(this.x, this.y - 24, { radius: (def.radius || 70) * 0.8, life: 0.4, color: '#ffd166', width: 3, flattened: 0.72 });
      this.game.sfx('blessing');
      this.game.emit('aegis_start', { absorbs: this.aegis.absorbs });
    }

    var duration;
    var firstHitAt = 0.06;
    if (id === 'ember_slash') { duration = 0.16 + def.recover; firstHitAt = 0.07; }
    else if (id === 'flame_whirl') { duration = (def.hits - 1) * def.hitInterval + 0.10 + def.recover; firstHitAt = 0.08; }
    else if (id === 'fire_lance') { duration = 0.14 + def.recover; firstHitAt = 0.10; }
    else if (id === 'shadow_raid') { duration = (def.hits - 1) * def.hitInterval + 0.06 + def.recover; firstHitAt = 0.06; }
    else if (id === 'skyfall') { duration = def.leapTime + 0.12 + def.recover; firstHitAt = def.leapTime; }
    else { duration = (def.hits - 1) * def.hitInterval + 0.08 + def.recover; firstHitAt = 0.06; }

    if (id === 'flame_wave') { duration = 0.16 + def.recover; firstHitAt = 0.12; }
    if (id === 'ember_aegis') { duration = 0.22 + def.recover; firstHitAt = 0.06; }
    this.action = {
      type: 'skill', skillId: id, def: def, t: 0, duration: duration,
      nextHit: 0, hitFlags: {}, iframeSet: false, ghostT: 0, dashDone: false,
      lungeTarget: 0, hitAny: false, success: false, recoveryStart: 0, chainMul: chainMul
    };
    if (id === 'ember_slash') {
      this.action.hitAt = firstHitAt; this.action.recoveryStart = 0.16;
    } else if (id === 'flame_whirl') {
      this.action.firstHitAt = firstHitAt;
      this.action.recoveryStart = (def.hits - 1) * def.hitInterval + 0.10 + 0.04;
    } else if (id === 'fire_lance') {
      this.action.hitAt = firstHitAt;
      this.action.recoveryStart = 0.14 + 0.04;
    } else if (id === 'shadow_raid') {
      this.action.firstHitAt = firstHitAt;
      this.action.recoveryStart = (def.hits - 1) * def.hitInterval + 0.06 + 0.05;
    } else if (id === 'skyfall') {
      this.action.slamAt = def.leapTime;
      this.action.recoveryStart = def.leapTime + 0.12;
    } else if (id === 'flame_wave') {
      this.action.hitAt = firstHitAt;
      this.action.recoveryStart = 0.16 + 0.04;
    } else if (id === 'ember_aegis') {
      this.action.recoveryStart = 0.22;
    } else {
      this.action.firstHitAt = firstHitAt;
      this.action.recoveryStart = (def.hits - 1) * def.hitInterval + 0.06 + 0.08;
    }
    this.state = 'skill';
    this.airOffset = 0;
    this.invuln = Math.max(this.invuln, def.iframe || 0);
    if (id === 'ember_slash') this.game.sfx('skill');
    else if (id === 'flame_whirl') this.game.sfx('whirl');
    else if (id === 'fire_lance') this.game.sfx('lance');
    else if (id === 'shadow_raid') this.game.sfx('shadow');
    else this.game.sfx('skill');
    this.game.spawnPlayerAfterimage(this.getDrawPose(), {
      tint: def.color, life: 0.3, alpha: 0.55
    });
    this.times.lastSkillAt = this.animT;
  };

  Player.prototype._skillHit = function (a, hitIndex, opts) {
    opts = opts || {};
    var def = a.def;
    var id = a.skillId;
    var bonus = this._currentBonusMul();
    var base = opts.baseDamage !== undefined ? opts.baseDamage : def.damage;
    var res = this.game.resolvePlayerMelee({
      source: 'skill', skillId: id, attackId: id, hitIndex: hitIndex, shape: opts.shape || 'front',
      baseDamage: base, bonusMul: bonus, critChance: AV.CONFIG.player.crit.chance,
      critMul: AV.CONFIG.player.crit.multiplier, reach: opts.reach || def.reach,
      radius: opts.radius || def.radius || 0, centerX: opts.centerX,
      width: opts.width !== undefined ? opts.width : def.width,
      poise: opts.poise !== undefined ? opts.poise : def.poise,
      knockback: opts.knockback !== undefined ? opts.knockback : def.knockback,
      hitstun: opts.hitstun || 0.32,
      hitstop: opts.hitstop !== undefined ? opts.hitstop : def.hitstop,
      shake: opts.shake !== undefined ? opts.shake : def.shake,
      skillIdForLog: id, isSkill: true, skillHitIndex: hitIndex,
      burn: opts.burn || def.burn,
      chainMul: a.chainMul || 1,
      chillS: (this.weapon() && this.weapon().skillBonus && this.weapon().skillBonus.chillOnHit) ? this.weapon().skillBonus.chillOnHit.duration : 0,
      executeHpPct: (this.weapon() && this.weapon().executeHpPct) || undefined
    });
    var hits = res && res.hits ? res.hits : [];
    if (hits.length > 0) {
      a.hitAny = true;
      if (this.counterTimer > 0) this.counterTimer = 0;
    }
    return { res: res, hits: hits };
  };

  Player.prototype._updateSkill = function (dt) {
    var a = this.action;
    if (!a) { this._toIdle(); return; }
    var def = a.def;
    var id = a.skillId;
    var cfg = this.cfg;
    a.t += dt;
    var b = this.getBounds();
    var input = this.input;
    var axis = input ? input.axis() : 0;

    if (this._tryDodgeCancel(a)) return;

    if (id === 'ember_aegis') {
      // 护盾已在施放瞬间生效；动作仅做收招
    } else if (id === 'flame_wave') {
      if (a.t <= 0.16 && def.lunge) {
        this.x = clamp(this.x + this.facing * (def.lunge / 0.16) * dt, b.left, b.right);
      }
      a.ghostT -= dt;
      if (a.ghostT <= 0) {
        a.ghostT = 0.045;
        this.game.spawnPlayerAfterimage(this.getDrawPose(), { tint: def.color || '#ff7b2c', life: 0.26, alpha: 0.55 });
      }
      if (!a.hitFlags[0] && a.t >= a.hitAt) {
        a.hitFlags[0] = true;
        this._skillHit(a, 0, {
          shape: 'line', reach: def.range, width: def.width,
          poise: def.poise, knockback: def.knockback, hitstop: def.hitstop, shake: def.shake
        });
        if (this.game.spawnLanceFx) this.game.spawnLanceFx(this.x, this.y, this.facing, def);
        else this.game.spawnSlash(this.x, this.y - 24, 'skill_lance', this.facing, 130);
        this.game.sfx('lance');
        this.game.shake(0.5);
      }
    } else if (id === 'ember_slash') {
      if (a.t <= 0.16) {
        var step = (def.lunge / 0.16) * dt;
        this.x = clamp(this.x + this.facing * step, b.left, b.right);
      }
      a.ghostT -= dt;
      if (a.ghostT <= 0) {
        a.ghostT = 0.05;
        this.game.spawnPlayerAfterimage(this.getDrawPose(), { tint: def.color || '#ff8a3d', life: 0.24, alpha: 0.5 });
      }
      if (!a.hitFlags[0] && a.t >= a.hitAt) {
        a.hitFlags[0] = true;
        var r0 = this._skillHit(a, 0, {});
        if (r0.hits.length > 0) {
          var gain = def.healStamina !== undefined ? def.healStamina : 6;
          this.stamina = Math.min(this.maxStamina, this.stamina + gain);
          this.staminaDelay = Math.min(this.staminaDelay, 0.25);
        }
        this.game.spawnSlash(this.x, this.y - 24, 'skill_ember', this.facing, 66);
        this.game.spawnDodgeDust(this.x, this.y, -this.facing);
      }
    } else if (id === 'flame_whirl') {
      // 以自身为中心 360° 火轮，2 段伤害；施放中不位移、朝向锁定
      a.ghostT -= dt;
      if (a.ghostT <= 0) {
        a.ghostT = 0.08;
        this.game.spawnPlayerAfterimage(this.getDrawPose(), { tint: def.color || '#ff5a3c', life: 0.20, alpha: 0.42 });
      }
      for (var wi = 0; wi < def.hits; wi++) {
        if (a.hitFlags[wi]) continue;
        var wAt = a.firstHitAt + wi * def.hitInterval;
        if (a.t >= wAt - 0.0001) {
          a.hitFlags[wi] = true;
          var wLast = wi === def.hits - 1;
          this._skillHit(a, wi, {
            shape: 'aoe', radius: def.radius, centerX: this.x,
            poise: def.poise, knockback: def.knockback,
            hitstop: wLast ? (def.finalHitstop || def.hitstop) : def.hitstop,
            shake: wLast ? 0.50 : 0.42
          });
          if (this.game.spawnWhirlFx) this.game.spawnWhirlFx(this.x, this.y, wi, def);
          else this.game.spawnSlash(this.x, this.y - 24, 'skill_whirl', this.facing, def.radius);
          this.game.sfx('whirl');
          if (wLast && a.hitAny) this.game.flashScreen('#ff8a3d', 0.18, 0.12);
        }
      }
    } else if (id === 'fire_lance') {
      // 前压位移 0.10s；hitAt 触发直线贯穿判定
      if (a.t <= 0.10 && def.lunge) {
        this.x = clamp(this.x + this.facing * (def.lunge / 0.10) * dt, b.left, b.right);
      }
      a.ghostT -= dt;
      if (a.ghostT <= 0) {
        a.ghostT = 0.05;
        this.game.spawnPlayerAfterimage(this.getDrawPose(), { tint: def.color || '#fff0b3', life: 0.24, alpha: 0.5 });
      }
      if (!a.hitFlags[0] && a.t >= a.hitAt) {
        a.hitFlags[0] = true;
        this._skillHit(a, 0, {
          shape: 'line', reach: def.range, width: def.width,
          poise: def.poise, knockback: def.knockback,
          hitstop: def.hitstop, shake: def.shake
        });
        if (this.game.spawnLanceFx) this.game.spawnLanceFx(this.x, this.y, this.facing, def);
        else this.game.spawnSlash(this.x, this.y - 24, 'skill_lance', this.facing, 110);
        this.game.sfx('lance');
      }
    } else if (id === 'shadow_raid') {
      var hitGap = def.hitInterval;
      var hitAt = a.firstHitAt + a.nextHit * hitGap;
      if (a.nextHit < def.hits && a.t <= hitAt) {
        var totalDash = def.dash;
        var deltaMove = totalDash * dt / (hitGap * def.hits + 0.03);
        this.x = clamp(this.x + this.facing * deltaMove, b.left, b.right);
      }
      a.ghostT -= dt;
      if (a.ghostT <= 0) {
        a.ghostT = 0.04;
        this.game.spawnPlayerAfterimage(this.getDrawPose(), { tint: def.color || '#9b6bff', life: 0.26, alpha: 0.55 });
      }
      if (a.nextHit < def.hits && a.t >= hitAt) {
        var idx = a.nextHit;
        a.nextHit++;
        var isFinal = idx === def.hits - 1;
        var r1 = this._skillHit(a, idx, {
          hitstop: isFinal ? def.finalHitstop : def.hitstop,
          reach: def.reach, poise: def.poise, knockback: def.knockback
        });
        this.game.spawnSlash(this.x, this.y - 24, 'skill_shadow', idx % 2 === 0 ? this.facing : -this.facing, 72);
        this.game.sfx('shadow');
        if (isFinal) {
          if (r1.hits.length > 0) this.game.triggerSlowmo(def.finalSlowmo || 0.20, 0.35);
          a.recoveryStart = a.t + 0.05;
        }
      }
    } else if (id === 'skyfall') {
      var leap = def.leapTime;
      if (a.t < leap) {
        var p = a.t / leap;
        this.airOffset = Math.sin(Math.PI * p) * 58;
        var moveStep = (def.lunge / leap) * dt;
        this.x = clamp(this.x + this.facing * moveStep, b.left, b.right);
        a.ghostT -= dt;
        if (a.ghostT <= 0) {
          a.ghostT = 0.06;
          this.game.spawnPlayerAfterimage(this.getDrawPose(), { tint: def.color || '#ffd166', life: 0.3, alpha: 0.45 });
        }
      } else if (!a.hitFlags[0] && a.t >= a.slamAt) {
        a.hitFlags[0] = true;
        this.airOffset = 0;
        this.game.spawnSkyfallFx(this.x, this.y, this.facing);
        this._skillHit(a, 0, { shape: 'aoe', radius: def.radius, centerX: this.x, poise: def.poise, knockback: def.knockback, hitstop: def.hitstop, shake: def.shake });
        var extraMeteors = Math.max(0, (def.meteors || 1) - 1);
        for (var mi = 0; mi < extraMeteors; mi++) {
          var offX = this.x + (mi % 2 === 0 ? 1 : -1) * (56 + mi * 18);
          this._skillHit(a, 10 + mi, { shape: 'aoe', radius: def.subRadius || 56, centerX: offX, baseDamage: Math.round(def.damage * (def.subMul || 0.5)), poise: 20, knockback: 30, hitstop: 60, shake: 0.5 });
          if (this.game.fx) this.game.fx.spawnExplosion(offX, this.y - 6, { radius: def.subRadius || 56, count: 18, colors: ['#fff3c4', '#ffd166', '#ff5d3a'], life: 0.4 });
        }
        this.game.sfx('explosion');
      }
      if (a.t >= a.recoveryStart && this.airOffset !== 0) this.airOffset = 0;
    } else if (id === 'finale') {
      var fgap = def.hitInterval;
      var fat = a.firstHitAt + a.nextHit * fgap;
      if (a.nextHit < def.hits && a.t <= fat) {
        var fstep = (def.dash / (fgap * def.hits + 0.06)) * dt;
        this.x = clamp(this.x + this.facing * fstep, b.left, b.right);
      }
      a.ghostT -= dt;
      if (a.ghostT <= 0) {
        a.ghostT = 0.035;
        this.game.spawnPlayerAfterimage(this.getDrawPose(), { tint: def.color || '#fff3c4', life: 0.28, alpha: 0.5 });
      }
      if (a.nextHit < def.hits && a.t >= fat) {
        var fi = a.nextHit;
        a.nextHit++;
        var last = fi === def.hits - 1;
        var extraIdx = def.hits === 6 ? 4 : -1;
        var r2 = this._skillHit(a, fi, {
          shape: last ? 'aoe' : 'front',
          baseDamage: last ? def.finalDamage : (fi === extraIdx ? (def.extraHit || Math.round(def.damage * 0.85)) : def.damage),
          radius: last ? (def.finalRadius || 98) : 0, centerX: last ? this.x : undefined,
          reach: def.reach, hitstop: last ? def.finalHitstop : def.hitstop,
          poise: last ? def.poise : 18, knockback: last ? def.knockback : 14,
          shake: last ? 0.8 : 0.32
        });
        var dir = fi % 2 === 0 ? this.facing : -this.facing;
        this.game.spawnSlash(this.x, this.y - 24, 'skill_finale', dir, last ? 90 : 76);
        if (last) {
          this.game.spawnPillar(this.x, this.y, '#fff3c4');
          this.game.sfx('explosion');
          if (r2.hits.length > 0) this.game.triggerSlowmo(def.finalSlowmo || 0.26, 0.32);
          a.recoveryStart = a.t + 0.05;
        } else {
          this.game.sfx('light');
        }
      }
    }

    if (a.t >= a.duration) {
      this.airOffset = 0;
      this._toIdle();
    }
  };

  /* ---------- 受击 ---------- */
  Player.prototype._enterHitstun = function (duration) {
    this.state = 'hitstun';
    this.action = { type: 'hitstun', t: 0, duration: duration };
    this.parryTimer = 0;
    this.chainNext = null;
    this.chainTimer = 0;
    this.airOffset = 0;
    this.buffer = null;
  };

  Player.prototype._updateHitstun = function (dt) {
    var a = this.action;
    if (!a) { this._toIdle(); return; }
    a.t += dt;
    if (a.t >= a.duration) this._toIdle();
  };

  /*
   * 敌方攻击到达玩家时的统一入口。
   * attack: { damage, sourceX, parryable, hitstun, knockback, unblockable? }
   * 返回 { outcome: 'hit'|'blocked'|'parried'|'dodged'|'invulnerable'|'dead', damage, perfectDodge?, guardBroken? }
   */
  Player.prototype._expireAegis = function (explode) {
    if (!this.aegis) return;
    var a = this.aegis;
    this.aegis = null;
    if (explode && this.game && this.game.aegisBurst) {
      this.game.aegisBurst(this, a.radius, a.finalDamage, a.poise, a.knockback, { final: true });
      if (this.game.emit) this.game.emit('aegis_end', {});
    }
  };
  Player.prototype._absorbAegis = function (attack) {
    var a = this.aegis;
    if (!a || a.absorbs <= 0) return null;
    var dmg = Math.max(1, Math.round(attack.damage || 1));
    a.absorbs -= dmg;
    if (this.game.registerPlayerHurt) {
      // 仍给一次受击反馈，但不掉血/不进入余温/受击无敌
      this.game.sfx('guard');
      this.game.shake(0.16);
      if (this.game.fx) this.game.fx.spawnShockwave(this.x, this.y - 22, { radius: a.radius * 0.7, life: 0.25, color: '#ffd166', width: 2, flattened: 0.72 });
    }
    if (this.game.time - (a.lastBurstAt || -99) >= (AV.CONFIG.skills.ember_aegis.burstInterval || 0.5)) {
      a.lastBurstAt = this.game.time;
      this.game.aegisBurst(this, a.radius, a.burst, a.poise, a.knockback, {});
    }
    var hpLoss = 0;
    if (a.absorbs < 0) {
      hpLoss = -a.absorbs;
      a.absorbs = 0;
      this.hp -= hpLoss;
      if (this.hp <= 0) {
        this.hp = 0;
        this.state = 'dead';
        this.action = null;
        return { outcome: 'dead', damage: hpLoss };
      }
      this._expireAegis(true);
    }
    return { outcome: 'aegis', damage: 0, absorbed: dmg - hpLoss, hpLoss: hpLoss };
  };

  Player.prototype.receiveAttack = function (attack) {
    attack = attack || {};
    var cfg = this.cfg;
    if (this.state === 'dead') return { outcome: 'dead', damage: 0 };
    if (this.invuln > 0 || this.reviveInvuln > 0) return { outcome: 'invulnerable', damage: 0 };

    var warmthMul = this.warmthTimer > 0 ? (cfg.emberWarmth ? cfg.emberWarmth.damageTakenMul : 0.8) : 1;
    if (this.game && this.game.getBlessingDamageTakenMul) warmthMul *= this.game.getBlessingDamageTakenMul();
    var self = this;
    function triggerWarmth() {
      if (!cfg.emberWarmth || self.hp <= 0) return;
      self.warmthTimer = cfg.emberWarmth.duration;
      self.warmthCounterAvailable = true;
    }

    // 闪避无敌帧
    if (this.state === 'dodge' && this.action) {
      var dcfg = cfg.dodge;
      if (this.action.t >= dcfg.iframeStart && this.action.t <= dcfg.iframeEnd) {
        var perfect = !this.dodgeJustified;
        if (perfect) {
          this.dodgeJustified = true;
          var refund = dcfg.perfectRefund + (this.mods.perfectDodgeRefund || 0);
          this.stamina = Math.min(this.maxStamina, this.stamina + refund);
          this.perfectBuffTimer = dcfg.perfectBuffDuration;
        }
        return { outcome: 'dodged', damage: 0, perfectDodge: perfect, refund: perfect ? (dcfg.perfectRefund + (this.mods.perfectDodgeRefund || 0)) : 0 };
      }
    }

    // 格挡 / 弹反
    if (this.state === 'guard') {
      if (attack.parryable !== false && this.parryTimer > 0) {
        this.parryTimer = 0;
        this.guardFlash = 0.22;
        this.counterTimer = 1.25;
        var restored = 8 + (this.mods.parryStamina || 0);
        this.stamina = Math.min(this.maxStamina, this.stamina + restored);
        var healed = 0;
        if (this.mods.parryHeal) {
          var before = this.hp;
          this.hp = Math.min(this.maxHp, this.hp + this.mods.parryHeal);
          healed = this.hp - before;
        }
        this.staminaDelay = Math.min(this.staminaDelay, 0.2);
        return { outcome: 'parried', damage: 0, staminaRestored: restored, healed: healed };
      }
      if (!attack.unblockable) {
        var cost = Math.ceil((attack.damage || 0) * cfg.blockStaminaMul);
        if (this.stamina >= cost) {
          this.stamina -= cost;
          this.staminaDelay = cfg.staminaRegenDelay;
          var chip = Math.max(0, Math.floor((attack.damage || 0) * cfg.blockDamageMul * warmthMul));
          if (chip > 0) this.hp -= chip;
          this.guardHit = 0.16;
          this.game.registerBlock(this.x, this.y, chip);
          if (this.hp <= 0) {
            this.hp = 0;
            this.state = 'dead';
            this.action = null;
            return { outcome: 'dead', damage: chip, guardBroken: true, blocked: true };
          }
          if (chip > 0) triggerWarmth();
          return { outcome: 'blocked', damage: chip, staminaCost: cost };
        }
        // 破防：吃 65% 伤害并长硬直（余温减伤生效）
        var breakDmg = Math.max(1, Math.round((attack.damage || 1) * 0.65 * warmthMul));
        this.stamina = 0;
        this.staminaDelay = cfg.staminaRegenDelay;
        this.hp -= breakDmg;
        this._enterHitstun(cfg.guardBreakStun);
        this.hurtInvuln = cfg.hurtInvuln;
        this._applyKnockback(attack, 1);
        this.game.registerPlayerHurt(this.x, this.y, breakDmg);
        if (this.hp <= 0) {
          this.hp = 0;
          this.state = 'dead';
          this.action = null;
          return { outcome: 'dead', damage: breakDmg, guardBroken: true };
        }
        triggerWarmth();
        return { outcome: 'hit', damage: breakDmg, guardBroken: true };
      }
    }

    // 受击无敌 hurtInvuln（PRD 0.60s）：首次实际受伤（普通受击/破防）后的 0.60s 内，
    // 后续普通可造成伤害的攻击返回 invulnerable（0 伤害、不刷新余温/不进入硬直/不击退）。
    // 优先级：死亡 → invuln/reviveInvuln → 闪避 i 帧 → 格挡/弹反/破防 → hurtInvuln → 普通受击。
    if (this.hurtInvuln > 1e-6) {
      return { outcome: 'invulnerable', damage: 0, hurtInvuln: true };
    }

    // 余火壁垒护盾：优先吸收实际命中（不掉血、不置受击无敌、不触发余温）
    if (this.aegis && this.aegis.absorbs > 0 && !attack.ignoreAegis) {
      var ab = this._absorbAegis(attack);
      if (ab) return ab;
    }

    // 普通受击（余温减伤只作用于本次受击之后的伤害；当次触发不给自己减伤）
    var dmg = Math.max(1, Math.round((attack.damage || 1) * warmthMul));
    this.hp -= dmg;
    this.hurtInvuln = cfg.hurtInvuln;
    this.staminaDelay = cfg.staminaRegenDelay;
    this.chainNext = null;
    this.chainTimer = 0;
    this.airOffset = 0;
    this._enterHitstun(attack.hitstun || cfg.hitstun);
    this._applyKnockback(attack, 1);
    this.game.registerPlayerHurt(this.x, this.y, dmg);
    if (this.hp <= 0) {
      this.hp = 0;
      this.state = 'dead';
      this.action = null;
      return { outcome: 'dead', damage: dmg };
    }
    triggerWarmth();
    return { outcome: 'hit', damage: dmg };
  };

  Player.prototype._applyKnockback = function (attack, factor) {
    var b = this.getBounds();
    var dir = 1;
    if (typeof attack.sourceX === 'number') dir = this.x >= attack.sourceX ? 1 : -1;
    else dir = -this.facing;
    var kb = (attack.knockback === undefined ? cfgFallback(this.cfg) : attack.knockback) * (factor || 1);
    if (kb) this.x = clamp(this.x + dir * kb, b.left, b.right);
  };

  function cfgFallback(cfg) { return cfg.knockback || 18; }

  AV.Player = Player;
  if (typeof module !== 'undefined' && module.exports) module.exports = Player;
})(typeof window !== 'undefined' ? window : globalThis);
