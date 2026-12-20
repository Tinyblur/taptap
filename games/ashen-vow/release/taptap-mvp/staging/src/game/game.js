/*
 * 游戏主模拟：世界状态、战斗判定、死亡掉落/复活、祭坛、Boss 战、进度解锁、镜头与命中反馈参数。
 * 不触碰 DOM；所有表现通过 FXSystem 与 emit 事件与 UI 层解耦。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function roundRectNum(v) { return Math.round(v * 100) / 100; }

  function Game(opts) {
    opts = opts || {};
    this.input = opts.input || null;
    this.audio = opts.audio || null;
    this.storage = opts.storage || null;
    this.analytics = opts.analytics || null;
    this.cfg = AV.CONFIG;
    this.world = AV.CONFIG.world;
    this.clock = opts.clock || function () { return Date.now(); };
    this.adPolicy = opts.adPolicy || (AV.AdPolicy ? new AV.AdPolicy({
      cooldownMs: AV.CONFIG.ads.cooldownMs, limits: AV.CONFIG.ads.limits, now: this.clock
    }) : null);

    this.save = null;
    this.progress = null;
    this.ads = null;
    this.settings = { sound: true, haptics: true, adSimMode: 'complete' };
    if (opts.save) this.bindSave(opts.save);
    else this.bindSave(this._fallbackSave());

    this.fx = opts.fx || (AV.FXSystem ? new AV.FXSystem({ width: 584, height: AV.CONFIG.design.lowH, seed: 1337 }) : null);
    this.enemies = new AV.EnemyManager(this);
    this.player = new AV.Player(this, this.world.spawnX, 1);
    this.listeners = {};

    this.state = 'title'; // 'title' | 'playing' | 'dead'
    this.paused = false;
    this.viewW = 584;
    this.camX = 0;
    this.camLocked = false;
    this.trauma = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.zoom = 1;
    this.flash = null;
    this.hitstopMs = 0;
    this.slowmo = null;
    this.time = 0;
    this.realTime = 0;
    this.rngState = (20260717 ^ 0x9e3779b9) >>> 0;
    this.combo = { count: 0, timer: 0, window: AV.CONFIG.player.combo.window, pulse: 0 };
    this.projectiles = [];
    this.delayedAoes = [];
    this.bossActive = false;
    this.bossParryCount = 0;
    this.pendingDeath = null;
    this.pendingVictory = false;
    this.currentZone = null;
    this.interactTarget = null;
    this._interactSignature = '';
    this._playAccum = 0;
    this._autosaveT = 0;
    this._stepBannerT = 0;
    this.run = { startedAt: this.clock(), deathCount: 0, adFailStreak: 0 };
    this.snapCamera();
  }

  Game.prototype._fallbackSave = function () {
    var base = { lastRequestAt: 0, runRevives: 0, checkpointCycleRevives: 0, bossReviveUsed: 0 };
    var now = this.clock();
    if (AV.defaultSave) {
      var s = AV.defaultSave(now);
      s.ads = base;
      return s;
    }
    return {
      version: 1, createdAt: now, updatedAt: now, consent: null,
      progress: {
        started: false, tutorialSeen: false, checkpointIndex: 0, checkpointCycleId: 1,
        bossDefeated: false, ngPlus: 0, eliteDefeated: false, souls: 0, quenchLevel: 0,
        unlockedSkills: ['ember_slash'], unlockedPassives: [], achievements: {}, milestones: { awaken: true },
        lore: [], corpse: null,
        stats: {
          kills: 0, deaths: 0, rests: 0, parries: 0, perfectDodges: 0, maxCombo: 0, adRevives: 0,
          adDropProtects: 0, playTimeSec: 0, bossAttempts: 0, bossDefeats: 0, quenchCount: 0,
          totalSoulsEarned: 0, flasksUsed: 0, hitsTaken: 0
        }
      },
      ads: base,
      settings: { sound: true, haptics: true, adSimMode: 'complete' },
      meta: { sessions: 0, lastSessionAt: 0 }
    };
  };

  Game.prototype.bindSave = function (save) {
    this.save = save;
    this.progress = save.progress;
    this.ads = save.ads;
    this.settings = save.settings || this.settings;
    if (this.player) this._syncPlayerMods(false);
  };

  /* ---------- 事件 ---------- */
  Game.prototype.on = function (event, fn) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(fn);
    return this;
  };
  Game.prototype.off = function (event, fn) {
    var arr = this.listeners[event];
    if (!arr) return this;
    this.listeners[event] = arr.filter(function (f) { return f !== fn; });
    return this;
  };
  Game.prototype.emit = function (event, payload) {
    var arr = this.listeners[event];
    if (!arr) return;
    for (var i = 0; i < arr.length; i++) {
      try { arr[i](payload); } catch (e) {
        if (global.console && console.error) console.error('[Game listener error]', event, e);
      }
    }
  };
  Game.prototype.track = function (name, props) {
    if (this.analytics) this.analytics.track(name, props);
  };
  Game.prototype.sfx = function (name, opts) {
    if (this.audio && this.settings.sound !== false) this.audio.sfx(name, opts || {});
  };

  /* ---------- 存档 ---------- */
  Game.prototype.saveProgress = function (reason) {
    if (!this.storage || !this.save) return false;
    this.save.updatedAt = this.clock();
    var ok = false;
    try { ok = this.storage.save(this.save); } catch (e) { ok = false; }
    return ok;
  };

  /* ---------- 镜头 / 屏幕反馈 ---------- */
  Game.prototype.setViewWidth = function (w) {
    this.viewW = clamp(Math.round(w), 420, 660);
    if (this.fx && this.fx.resize) this.fx.resize(this.viewW, AV.CONFIG.design.lowH);
    if (this.state === 'playing') this.clampCamera();
  };
  Game.prototype._cameraTarget = function () {
    var arena = this.world.bossArena;
    if (this.bossActive) {
      return clamp(arena.center - this.viewW / 2, 0, this.world.width - this.viewW);
    }
    var look = (this.player.facing || 1) * this.world.camera.lookAhead;
    return clamp(this.player.x - this.viewW * 0.42 + look, 0, this.world.width - this.viewW);
  };
  Game.prototype.clampCamera = function () {
    var maxX = Math.max(0, this.world.width - this.viewW);
    this.camX = clamp(this.camX, 0, maxX);
  };
  Game.prototype.snapCamera = function () {
    this.camX = this._cameraTarget();
    this.clampCamera();
  };
  Game.prototype._updateCamera = function (dt) {
    var target = this._cameraTarget();
    var k = 1 - Math.exp(-this.world.camera.smooth * dt);
    this.camX = lerp(this.camX, target, k);
    this.clampCamera();
  };
  Game.prototype._updateCameraFx = function (realDt) {
    this.trauma = Math.max(0, this.trauma - realDt * 1.9);
    var power = this.trauma * this.trauma;
    var amp = power * 14;
    this.shakeX = Math.round(Math.sin(this.realTime * 91) * amp + Math.sin(this.realTime * 53.3) * amp * 0.5);
    this.shakeY = Math.round(Math.cos(this.realTime * 79) * amp * 0.65);
    this.zoom += (1 - this.zoom) * Math.min(1, realDt * 9);
    if (Math.abs(this.zoom - 1) < 0.0005) this.zoom = 1;
    if (this.flash) {
      this.flash.t += realDt;
      if (this.flash.t >= this.flash.dur) this.flash = null;
    }
    if (this.combo.pulse > 0) this.combo.pulse = Math.max(0, this.combo.pulse - realDt);
  };
  Game.prototype.shake = function (amount) {
    if (!amount) return;
    this.trauma = Math.min(1, this.trauma + amount);
  };
  Game.prototype.zoomPulse = function (amount) {
    if (!amount) return;
    this.zoom = Math.min(1.12, Math.max(this.zoom, 1 + amount));
  };
  Game.prototype.flashScreen = function (color, alpha, dur) {
    this.flash = { color: color || '#ffffff', alpha: alpha === undefined ? 0.4 : alpha, t: 0, dur: dur || 0.2 };
  };
  Game.prototype.hitstop = function (ms) {
    if (!ms) return;
    this.hitstopMs = Math.max(this.hitstopMs, ms);
  };
  Game.prototype.triggerSlowmo = function (duration, scale) {
    if (!duration) return;
    if (!this.slowmo || duration >= this.slowmo.t) {
      this.slowmo = { t: duration, dur: duration, scale: scale === undefined ? 0.35 : scale };
    }
  };

  /* ---------- 玩家属性与技能查询 ---------- */
  Game.prototype.hasSkill = function (id) {
    return !!(this.progress && this.progress.unlockedSkills && this.progress.unlockedSkills.indexOf(id) >= 0);
  };
  Game.prototype._syncPlayerMods = function (healDelta) {
    if (!this.player || !this.progress) return;
    var mods = AV.Progression ? AV.Progression.getStatModifiers(this.progress) : {
      maxHp: 0, damageMul: 0, parryWindowMul: 0, parryStamina: 0, parryHeal: 0, perfectDodgeRefund: 0
    };
    this.player.applyModifiers(mods, { healDelta: !!healDelta });
  };
  Game.prototype.getPlayerBounds = function () {
    if (this.bossActive) {
      var a = this.world.bossArena;
      return { left: a.left + 8, right: a.right - 8 };
    }
    return { left: 22, right: this.world.width - 22 };
  };
  Game.prototype.getBossArena = function () { return this.world.bossArena; };

  /* ---------- 旅程启停 ---------- */
  Game.prototype._resetRuntime = function () {
    this.projectiles = [];
    this.delayedAoes = [];
    this.hitstopMs = 0;
    this.slowmo = null;
    this.flash = null;
    this.trauma = 0;
    this.zoom = 1;
    this.combo = { count: 0, timer: 0, window: AV.CONFIG.player.combo.window, pulse: 0 };
    this.bossActive = false;
    this.bossParryCount = 0;
    this.pendingDeath = null;
    this.currentZone = null;
    this.interactTarget = null;
    this._interactSignature = '';
    this._playAccum = 0;
    this._autosaveT = 0;
  };

  Game.prototype._placeAtCheckpoint = function (cpIndex, opts) {
    opts = opts || {};
    var cps = this.world.checkpoints;
    cpIndex = clamp(cpIndex | 0, 0, cps.length - 1);
    var cp = cps[cpIndex];
    this._resetRuntime();
    this.enemies.resetForCheckpoint(this, {
      eliteDefeated: this.progress.eliteDefeated,
      bossDefeated: this.progress.bossDefeated
    });
    this._syncPlayerMods(false);
    this.player.spawnAt(cp.spawnX, { facing: 1, invuln: opts.invuln === undefined ? 0.6 : opts.invuln });
    this.state = 'playing';
    this.paused = false;
    this.snapCamera();
    this._updateZone(true, true);
  };

  Game.prototype.beginJourney = function (mode) {
    mode = mode || 'continue';
    this.progress.started = true;
    if (mode === 'new') {
      // 新旅程：只重置复活计数，保留真实时间冷却（防止通过重开绕过 180 秒）
      var keepLast = this.ads.lastRequestAt || 0;
      this.ads.lastRequestAt = keepLast;
      this.ads.runRevives = 0;
      this.ads.checkpointCycleRevives = 0;
      this.ads.bossReviveUsed = 0;
    }
    this.ads.bossReviveUsed = 0;
    this.pendingVictory = false;
    this._placeAtCheckpoint(this.progress.checkpointIndex, { invuln: 0.8 });
    this.track('game_start', { mode: mode, ngPlus: this.progress.ngPlus || 0 });
    this.saveProgress('begin');
    return this;
  };

  Game.prototype.startNgPlus = function () {
    this.progress.ngPlus = (this.progress.ngPlus || 0) + 1;
    this.progress.checkpointIndex = 0;
    this.progress.checkpointCycleId = (this.progress.checkpointCycleId || 1) + 1;
    this.progress.bossDefeated = false;
    this.progress.eliteDefeated = false;
    this.progress.souls = 0;
    this.progress.corpse = null;
    this.ads.runRevives = 0;
    this.ads.checkpointCycleRevives = 0;
    this.ads.bossReviveUsed = 0;
    this.pendingVictory = false;
    this._placeAtCheckpoint(0, { invuln: 0.8 });
    this.track('game_start', { mode: 'ngplus', ngPlus: this.progress.ngPlus });
    this.emit('ngplus_start', { ngPlus: this.progress.ngPlus });
    this.saveProgress('ngplus');
    return this;
  };

  /* ---------- 交互点 ---------- */
  Game.prototype._zoneForX = function (x) {
    var zs = this.world.zones;
    for (var i = 0; i < zs.length; i++) if (x >= zs[i].start && x < zs[i].end) return zs[i];
    return zs[zs.length - 1];
  };
  Game.prototype._updateZone = function (force, showBanner) {
    if (!this.player) return;
    var z = this._zoneForX(this.player.x);
    if (!z) return;
    if (force || !this.currentZone || this.currentZone.id !== z.id) {
      var changed = !this.currentZone || this.currentZone.id !== z.id;
      this.currentZone = z;
      if (changed || showBanner) {
        if (showBanner !== false) {
          this.emit('zone_enter', { zone: z });
          this.track('zone_enter', { zone: z.id });
        }
      }
    }
  };
  Game.prototype._updateInteractions = function () {
    var p = this.player;
    var target = null;
    if (this.state === 'playing' && !this.bossActive && !p.isDead()) {
      var best = 1e9;
      var i;
      for (i = 0; i < this.world.checkpoints.length; i++) {
        var cp = this.world.checkpoints[i];
        var d = Math.abs(p.x - cp.x);
        if (d <= this.world.checkpointRadius && d < best) {
          best = d;
          target = {
            type: 'bonfire', key: 'bonfire:' + i, index: i, x: cp.x,
            label: cp.name, sub: cp.index === this.progress.checkpointIndex ? '当前重生点' : '尚未设为重生点'
          };
        }
      }
      for (i = 0; i < this.world.lore.length; i++) {
        var lore = this.world.lore[i];
        var dl = Math.abs(p.x - lore.x);
        if (dl <= this.world.loreRadius && dl + 6 < best) {
          best = dl;
          target = {
            type: 'lore', key: 'lore:' + lore.id, id: lore.id, x: lore.x,
            label: lore.title, sub: this.progress.lore.indexOf(lore.id) >= 0 ? '已读碑文' : '未读碑文'
          };
        }
      }
    }
    var sig = target ? target.key : '';
    if (sig !== this._interactSignature) {
      this._interactSignature = sig;
      this.interactTarget = target;
      this.emit('interact_changed', { target: target });
    }
  };

  /* 供 App 在玩家按互动键时调用：返回需要打开的面板信息 */
  Game.prototype.interact = function () {
    var t = this.interactTarget;
    if (!t) return null;
    if (t.type === 'bonfire') return { type: 'bonfire', index: t.index, checkpoint: this.world.checkpoints[t.index] };
    if (t.type === 'lore') return { type: 'lore', id: t.id, lore: this._findLore(t.id) };
    return null;
  };
  Game.prototype._findLore = function (id) {
    for (var i = 0; i < this.world.lore.length; i++) if (this.world.lore[i].id === id) return this.world.lore[i];
    return null;
  };

  Game.prototype.collectLore = function (id) {
    var lore = this._findLore(id);
    if (!lore) return null;
    var first = this.progress.lore.indexOf(id) < 0;
    if (first) {
      this.progress.lore.push(id);
      this.track('lore_collect', { id: id, count: this.progress.lore.length });
      this.sfx('pickup');
      this._checkProgress();
      this.saveProgress('lore');
      this.emit('lore_collected', { lore: lore, first: first });
    }
    return { lore: lore, first: first };
  };

  /* 在祭坛休息：回满状态、设重生点、重置普通敌人与 Boss、开启新的检查点周期（重置广告复活周期次数） */
  Game.prototype.restAtCheckpoint = function (index) {
    var cps = this.world.checkpoints;
    index = clamp(index | 0, 0, cps.length - 1);
    var cp = cps[index];
    this.progress.checkpointIndex = index;
    this.progress.checkpointCycleId = (this.progress.checkpointCycleId || 1) + 1;
    this.ads.checkpointCycleRevives = 0;
    this.ads.bossReviveUsed = 0;
    this.progress.stats.rests = (this.progress.stats.rests || 0) + 1;
    this.pendingVictory = false;
    this._syncPlayerMods(false);
    this._resetRuntime();
    this.enemies.resetForCheckpoint(this, {
      eliteDefeated: this.progress.eliteDefeated,
      bossDefeated: this.progress.bossDefeated
    });
    this.player.spawnAt(cp.spawnX, { facing: 1, invuln: 0.6 });
    this.player.fullRestore();
    this.state = 'playing';
    this.paused = false;
    this.snapCamera();
    this._updateZone(true, true);
    this.sfx('heal');
    if (this.fx) {
      this.fx.spawnEmbers(cp.x, this.world.groundY - 10, 14, { colors: ['#ffd166', '#ff8a3d', '#fff3c4'], spread: 24, rise: 42, life: 0.9, size: 2 });
      this.fx.spawnShockwave(cp.x, this.world.groundY - 2, { radius: 46, life: 0.4, color: '#ffd166', width: 2, flattened: 0.35 });
    }
    this.track('checkpoint_rest', { checkpoint: index });
    this.emit('rest', { checkpoint: cp, index: index });
    this._checkProgress();
    this.saveProgress('rest');
    return cp;
  };

  Game.prototype.quench = function () {
    if (!AV.Progression) return { ok: false, reason: 'unavailable' };
    var res = AV.Progression.applyQuench(this.progress);
    if (res.ok) {
      this._syncPlayerMods(true);
      this.sfx('unlock');
      this.emit('quenched', res);
      this.track('quench', { level: res.level, cost: res.cost });
      this._checkProgress();
      this.saveProgress('quench');
    } else {
      this.sfx('deny');
    }
    return res;
  };

  /* ---------- 战斗：玩家命中 ---------- */
  Game.prototype._critRoll = function () {
    this.rngState = (this.rngState + 0x6D2B79F5) | 0;
    var t = this.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  Game.prototype.resolvePlayerMelee = function (params) {
    params = params || {};
    var player = this.player;
    var hits = [];
    if (this.state !== 'playing' || player.isDead()) return { hits: hits };
    var base = params.baseDamage || 0;
    var bonus = params.bonusMul || 0;
    var critChance = params.critChance !== undefined ? params.critChance : AV.CONFIG.player.crit.chance;
    var critMul = params.critMul || AV.CONFIG.player.crit.multiplier;
    var list = this.enemies.list;
    for (var i = 0; i < list.length; i++) {
      var en = list[i];
      if (en.dead) continue;
      if (en.isBoss && !this.bossActive) continue;
      var half = en.def.bodyHalf || 9;
      var inRange = false;
      if (params.shape === 'aoe') {
        var cx = params.centerX !== undefined ? params.centerX : player.x;
        inRange = Math.abs(en.x - cx) <= (params.radius || 60) + half;
      } else {
        if (player.facing >= 0) inRange = (en.x + half >= player.x - 4) && (en.x - half <= player.x + (params.reach || 44));
        else inRange = (en.x - half <= player.x + 4) && (en.x + half >= player.x - (params.reach || 44));
      }
      if (!inRange) continue;
      var crit = this._critRoll() < critChance;
      var amount = Math.max(1, Math.round(base * player.attackMul * (1 + bonus) * (crit ? critMul : 1)));
      var res = en.takeHit(this, amount, {
        poise: params.poise || 0, knockback: params.knockback || 0, hitstun: params.hitstun || 0.24,
        fromX: params.shape === 'aoe' ? (params.centerX !== undefined ? params.centerX : player.x) : player.x
      });
      if (res.alreadyDead) continue;
      hits.push({ uid: en.uid, type: en.type, amount: amount, crit: crit, killed: !!res.killed, brokePoise: !!res.brokePoise });
      var cy = en.getCenterY();
      var heavy = (params.hitstop || 0) >= 70 || !!params.isSkill;
      if (this.fx) {
        this.fx.spawnHitSpark(en.x, cy, player.facing, { heavy: heavy, crit: crit });
        this.fx.spawnDamageText(en.x, cy - 14, String(amount) + (crit ? '!' : ''), { crit: crit, life: crit ? 0.9 : 0.68 });
        if (crit) this.fx.spawnText(en.x, cy - 34, 'CRIT', { color: '#ffd166', scale: 1, life: 0.55 });
        if (en.isBoss || en.isElite) this.fx.spawnEmbers(en.x, cy, crit ? 10 : 5, { colors: ['#ffd166', '#ff8a3d', '#fff3c4'], spread: 20, rise: 24, life: 0.45, size: 1 });
      }
      this.sfx(crit ? 'crit' : (heavy ? 'hitHeavy' : 'hit'));
      this.hitstop((params.hitstop || 45) + (crit ? 28 : 0));
      this.shake((params.shake || 0.22) + (crit ? 0.1 : 0));
      this.zoomPulse(heavy ? 0.028 : 0.012);
      if (res.brokePoise) {
        if (this.fx) this.fx.spawnText(en.x, cy - 40, 'BREAK', { color: '#fff3c4', scale: 1, life: 0.7 });
      }
      this._addCombo();
      if (res.killed) this.handleEnemyKilled(en);
    }
    if (hits.length > 0) {
      this._checkProgress();
    }
    return { hits: hits };
  };

  Game.prototype._addCombo = function () {
    var c = this.combo;
    c.count += 1;
    c.timer = c.window;
    c.pulse = 0.16;
    if (c.count > (this.progress.stats.maxCombo || 0)) this.progress.stats.maxCombo = c.count;
    var ms = AV.CONFIG.player.combo.milestones;
    for (var i = 0; i < ms.length; i++) {
      if (c.count === ms[i].count) {
        this.emit('combo_milestone', { count: c.count, text: ms[i].text });
        this.sfx(c.count >= 10 ? 'unlock' : 'pickup');
      }
    }
  };

  Game.prototype._updateCombo = function (dt) {
    var c = this.combo;
    if (c.count > 0) {
      c.timer -= dt;
      if (c.timer <= 0) { c.count = 0; c.timer = 0; this.emit('combo_reset'); }
    }
  };

  /* ---------- 击倒处理 ---------- */
  Game.prototype.handleEnemyKilled = function (en) {
    var stats = this.progress.stats;
    var val = en.def.soulValue || 0;
    stats.kills = (stats.kills || 0) + 1;
    stats.totalSoulsEarned = (stats.totalSoulsEarned || 0) + val;
    this.progress.souls = (this.progress.souls || 0) + val;
    var cy = en.getCenterY();
    if (this.fx) {
      this.fx.spawnSouls(en.x, cy, Math.min(16, 7 + Math.floor(val / 12)), { colors: ['#7df9ff', '#ffd166', '#fff3c4'], spread: 22, rise: 34, life: 0.7 });
      this.fx.spawnEmbers(en.x, cy, en.isElite ? 22 : 10, { colors: ['#ffd166', '#ff8a3d'], spread: 24, rise: 36, life: 0.7, size: 2 });
      this.fx.spawnText(en.x, cy - 22, '+' + val, { color: '#ffd166', scale: 1, life: 0.8, vy: -30 });
      this.fx.spawnShockwave(en.x, this.world.groundY - 2, { radius: en.isElite ? 62 : 30, life: 0.3, color: '#ffd166', width: 2, flattened: 0.3 });
    }
    this.sfx('soul');
    this.emit('enemy_killed', { enemy: en, souls: val });
    this.track('enemy_kill', { type: en.type, souls: val, boss: !!en.isBoss, elite: !!en.isElite });

    if (en.type === 'sentinel') {
      this.progress.eliteDefeated = true;
      this.hitstop(150);
      this.triggerSlowmo(0.35, 0.3);
      this.shake(0.7);
      this.flashScreen('#ffd166', 0.45, 0.28);
      this.sfx('crit');
      if (this.fx) {
        this.fx.spawnExplosion(en.x, cy, { radius: 64, count: 26, colors: ['#fff3c4', '#ffd166', '#ff8a3d'] });
        this.fx.spawnPillar(en.x, this.world.groundY, { height: 100, width: 26, life: 0.5, colors: ['#fff3c4', '#ffd166', '#ff8a3d'] });
      }
      this.emit('elite_defeated', { enemy: en });
      this.track('elite_defeat', {});
    }
    if (en.isBoss) {
      this.handleBossDefeated(en);
    }
    this._checkProgress();
    this.saveProgress('kill');
  };

  Game.prototype.handleBossDefeated = function (boss) {
    this.bossActive = false;
    boss.encounterActive = false;
    this.progress.bossDefeated = true;
    this.progress.stats.bossDefeats = (this.progress.stats.bossDefeats || 0) + 1;
    this.pendingVictory = true;
    this.hitstop(200);
    this.triggerSlowmo(1.0, 0.2);
    this.shake(1);
    this.flashScreen('#fff3c4', 0.9, 0.6);
    this.zoomPulse(0.09);
    this.sfx('explosion');
    this.sfx('victory');
    var cy = boss.getCenterY();
    if (this.fx) {
      this.fx.spawnExplosion(boss.x, cy, { radius: 96, count: 48, colors: ['#fff3c4', '#ffd166', '#ff8a3d', '#e5484d'], life: 0.7 });
      this.fx.spawnExplosion(boss.x - 30, cy + 10, { radius: 54, count: 22, colors: ['#ffd166', '#ff8a3d', '#e5484d'] });
      this.fx.spawnShockwave(boss.x, this.world.groundY - 2, { radius: 150, life: 0.6, color: '#fff3c4', width: 5, flattened: 0.32 });
      this.fx.spawnPillar(boss.x, this.world.groundY, { height: 160, width: 40, life: 0.8, colors: ['#fff3c4', '#ffd166', '#ff8a3d'] });
      this.fx.spawnBossBurst(boss.x, cy, {});
      this.fx.spawnEmbers(boss.x, cy, 36, { colors: ['#fff3c4', '#ffd166', '#7df9ff'], spread: 60, rise: 70, life: 1.3, size: 2 });
    }
    this.emit('boss_defeated', { boss: boss });
    this.track('boss_defeat', { ngPlus: this.progress.ngPlus || 0, parriesInFight: this.bossParryCount });
    this.saveProgress('boss_defeat');
  };

  /* ---------- 受击/格挡反馈 ---------- */
  Game.prototype.registerPlayerHurt = function (x, y, dmg) {
    this.progress.stats.hitsTaken = (this.progress.stats.hitsTaken || 0) + 1;
    this.sfx('hurt');
    this.hitstop(80);
    this.shake(0.55);
    this.flashScreen('#e5484d', 0.28, 0.22);
    this.zoomPulse(0.03);
    if (this.fx) {
      this.fx.spawnHitSpark(x, y - 24, -this.player.facing, { color: '#ff5d5d', heavy: true });
      this.fx.spawnEmbers(x, y - 24, 8, { colors: ['#ff5d5d', '#e5484d', '#ffb347'], spread: 18, rise: 20, life: 0.45, size: 2 });
      this.fx.spawnText(x, y - 46, '-' + dmg, { color: '#ff7b6b', scale: 1, life: 0.7 });
    }
    if (this.settings.haptics && typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(28); } catch (e) { /* ignore */ }
    }
    this.emit('player_hurt', { damage: dmg });
  };

  Game.prototype.registerBlock = function (x, y, chip) {
    this.sfx('hit');
    this.hitstop(40);
    this.shake(0.2);
    if (this.fx) {
      this.fx.spawnHitSpark(x + this.player.facing * 9, y - 24, -this.player.facing, { color: '#9fd8ff', heavy: false });
      this.fx.spawnShockwave(x + this.player.facing * 8, y - 24, { radius: 22, life: 0.2, color: '#9fd8ff', width: 2, flattened: 0.85 });
    }
    if (chip > 0 && this.fx) this.fx.spawnDamageText(x, y - 40, String(chip), { color: '#9fd8ff', scale: 1, life: 0.55 });
    this.emit('player_block', { chip: chip });
  };

  /* 敌方攻击抵达玩家的统一处理。payload 的 damage 已按 NG+/阶段缩放。 */
  Game.prototype.enemyStrike = function (enemy, payload, meta) {
    if (this.state !== 'playing' || this.player.isDead()) return { outcome: 'dead', damage: 0 };
    payload = payload || {};
    var player = this.player;
    var px = player.x, py = player.y - 24;
    var result = player.receiveAttack({
      damage: payload.damage, sourceX: payload.sourceX, parryable: payload.parryable !== false,
      unblockable: !!payload.unblockable, hitstun: payload.hitstun, knockback: payload.knockback
    });
    meta = meta || {};
    if (result.outcome === 'parried') {
      this.sfx('parry');
      this.hitstop(120);
      this.triggerSlowmo(0.16, 0.35);
      this.shake(0.42);
      this.zoomPulse(0.04);
      this.flashScreen('#fff3c4', 0.3, 0.16);
      if (this.fx) {
        var dir = (payload.sourceX !== undefined && payload.sourceX > px) ? 1 : (player.facing >= 0 ? 1 : -1);
        this.fx.spawnHitSpark(px + player.facing * 6, py, dir, { color: '#fff3c4', heavy: true, crit: true });
        this.fx.spawnShockwave(px, py, { radius: 46, life: 0.28, color: '#fff3c4', width: 3, flattened: 0.75 });
        this.fx.spawnEmbers(px, py, 12, { colors: ['#fff3c4', '#ffd166', '#ffffff'], spread: 32, rise: 28, life: 0.5, size: 2 });
        this.fx.spawnText(px, py - 32, 'PARRY', { color: '#fff3c4', scale: 1, life: 0.6, vy: -30 });
        if (result.healed > 0) this.fx.spawnText(px, py - 48, '+' + Math.round(result.healed), { color: '#8ef0a4', scale: 1, life: 0.6 });
      }
      this.progress.stats.parries = (this.progress.stats.parries || 0) + 1;
      if (this.bossActive) {
        this.bossParryCount += 1;
        this.track('boss_parry', { count: this.bossParryCount });
      }
      this.emit('parry', { enemy: enemy, outcome: result, meta: meta, bossParryCount: this.bossParryCount });
      if (enemy && typeof enemy.onParried === 'function') enemy.onParried(this);
      this._checkProgress();
      return result;
    }
    if (result.outcome === 'blocked') { this.emit('blocked', { damage: result.damage }); return result; }
    if (result.outcome === 'dodged') {
      if (result.perfectDodge) {
        this.progress.stats.perfectDodges = (this.progress.stats.perfectDodges || 0) + 1;
        this.triggerSlowmo(0.16, 0.3);
        this.flashScreen('#66e6ff', 0.22, 0.14);
        this.sfx('dodge');
        if (this.fx) {
          this.fx.spawnShockwave(px, py, { radius: 36, life: 0.25, color: '#66e6ff', width: 2, flattened: 0.82 });
          this.fx.spawnEmbers(px, py, 10, { colors: ['#7df9ff', '#9b6bff', '#ffffff'], spread: 24, rise: 22, life: 0.45, size: 1 });
          this.fx.spawnText(px, py - 30, 'DODGE', { color: '#7df9ff', scale: 1, life: 0.55, vy: -28 });
          if (result.refund > 0) this.fx.spawnText(px, py - 46, '+' + result.refund, { color: '#7df9ff', scale: 1, life: 0.55 });
        }
        this.track('perfect_dodge', {});
        this.emit('perfect_dodge', {});
        this._checkProgress();
      }
      return result;
    }
    if (result.outcome === 'invulnerable') return result;
    if (result.outcome === 'dead') {
      this.handlePlayerDeath(enemy);
      return result;
    }
    // hit / guardBroken 的受击反馈由 Player.receiveAttack 内的 registerPlayerHurt 触发
    return result;
  };

  Game.prototype.onEnemyPoiseBreak = function (enemy, reason) {
    this.hitstop(120);
    this.shake(0.42);
    this.sfx('crit');
    if (this.fx) {
      this.fx.spawnShockwave(enemy.x, enemy.getCenterY(), { radius: 44, life: 0.28, color: '#fff3c4', width: 3, flattened: 0.8 });
      this.fx.spawnText(enemy.x, enemy.getCenterY() - 42, 'BREAK', { color: '#fff3c4', scale: 1, life: 0.72, vy: -26 });
    }
    this.emit('poise_break', { enemy: enemy, reason: reason });
  };

  Game.prototype.onBossRoar = function (boss) {
    this.sfx('roar');
    this.shake(0.95);
    this.flashScreen('#ff3b4e', 0.5, 0.5);
    this.triggerSlowmo(0.32, 0.35);
    this.zoomPulse(0.055);
    this.hitstop(120);
    if (this.fx) {
      this.fx.spawnBossBurst(boss.x, boss.getCenterY(), {});
      this.fx.spawnShockwave(boss.x, this.world.groundY - 2, { radius: 150, life: 0.55, color: '#ff3b4e', width: 4, flattened: 0.3 });
    }
    this.track('boss_phase', { phase: 2, hp: Math.round(boss.hp), maxHp: boss.maxHp });
    this.emit('boss_roar', { boss: boss });
  };
  Game.prototype.onBossPhase2 = function (boss) {
    this.emit('boss_phase', { boss: boss, phase: 2 });
    this.saveProgress('boss_phase');
  };
  Game.prototype.onEliteAggro = function (enemy) {
    this.emit('elite_aggro', { enemy: enemy });
  };

  /* ---------- 敌方投射物 ---------- */
  Game.prototype.spawnProjectile = function (opts) {
    if (this.projectiles.length >= 36) this.projectiles.shift();
    var p = {
      x: opts.x, y: opts.y, vx: opts.vx, vy: opts.vy || 0, faction: opts.faction || 'enemy',
      ownerUid: opts.ownerUid || null, ownerEnemy: opts.ownerEnemy || null, damage: opts.damage || 10,
      radius: opts.radius || 5, life: opts.life || 3.5, color: opts.color || '#ff7b3a',
      parryable: opts.parryable !== false, reflectDamage: opts.reflectDamage || 24,
      reflectSpeed: opts.reflectSpeed || 210, kind: opts.kind || 'firebolt', reflected: false, dead: false, trailT: 0
    };
    this.projectiles.push(p);
    return p;
  };

  Game.prototype._findEnemyByUid = function (uid) {
    if (this._tempOwner) return this._tempOwner;
    for (var i = 0; i < this.enemies.list.length; i++) {
      if (this.enemies.list[i].uid === uid || this.enemies.list[i].id === uid) return this.enemies.list[i];
    }
    return null;
  };

  Game.prototype._updateProjectiles = function (dt) {
    var arr = this.projectiles;
    for (var i = arr.length - 1; i >= 0; i--) {
      var p = arr[i];
      if (p.dead) { arr.splice(i, 1); continue; }
      p.life -= dt;
      if (p.life <= 0) { arr.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < -40 || p.x > this.world.width + 40) { arr.splice(i, 1); continue; }

      if (p.faction === 'enemy') {
        if (this.state !== 'playing' || this.player.isDead()) continue;
        var pl = this.player;
        if (Math.abs(p.x - pl.x) <= (p.radius || 5) + 11 && Math.abs(p.y - (pl.y - 24)) <= 26) {
          var owner = p.ownerEnemy || this._findEnemyByUid(p.ownerUid) || this._makeProjectileOwner(p);
          var result = this.enemyStrike(owner, {
            damage: p.damage, sourceX: p.x, parryable: p.parryable, hitstun: 0.24, knockback: 20
          }, { kind: 'projectile', attackId: 'firebolt', projectile: p });
          if (result.outcome === 'parried') {
            // 反射：变为玩家阵营，追踪最近的敌人
            p.faction = 'player';
            p.reflected = true;
            p.vx = p.vx > 0 ? -(p.reflectSpeed || 210) : (p.reflectSpeed || 210);
            p.damage = p.reflectDamage || 24;
            p.radius = Math.max(6, p.radius);
            p.color = '#7df9ff';
            p.life = 2.6;
            var target = this._nearestLivingEnemy(p.x, p.vx > 0 ? 1 : -1, 300);
            if (target) {
              p.vx = (target.x >= p.x ? 1 : -1) * Math.abs(p.vx);
              p.ownerUid = target.uid;
            } else {
              p.ownerUid = null;
            }
            if (this.fx) {
              this.fx.spawnShockwave(p.x, p.y, { radius: 30, life: 0.24, color: '#7df9ff', width: 2, flattened: 0.8 });
              this.fx.spawnEmbers(p.x, p.y, 8, { colors: ['#7df9ff', '#fff3c4'], spread: 18, rise: 16, life: 0.4, size: 1 });
            }
            continue;
          } else if (result.outcome === 'dodged') {
            // 完美闪避/无敌帧穿过：投射物继续飞行
            continue;
          } else {
            arr.splice(i, 1);
            continue;
          }
        }
      } else {
        // 玩家反射的火弹
        var hitEnemy = null;
        var list = this.enemies.list;
        for (var j = 0; j < list.length; j++) {
          var en = list[j];
          if (en.dead) continue;
          if (en.isBoss && !this.bossActive) continue;
          if (Math.abs(en.x - p.x) <= (p.radius || 6) + (en.def.bodyHalf || 9) + 2) { hitEnemy = en; break; }
        }
        if (hitEnemy) {
          var dmg = Math.max(1, Math.round(p.damage * (1 + (this.player.mods.damageMul || 0))));
          var cres = hitEnemy.takeHit(this, dmg, { poise: 30, knockback: 26, hitstun: 0.36, fromX: p.x });
          var cy = hitEnemy.getCenterY();
          if (this.fx) {
            this.fx.spawnHitSpark(hitEnemy.x, cy, p.vx >= 0 ? 1 : -1, { heavy: true, crit: true, color: '#7df9ff' });
            this.fx.spawnDamageText(hitEnemy.x, cy - 14, String(dmg) + '!', { crit: true, color: '#7df9ff' });
          }
          this.sfx('hitHeavy');
          this.hitstop(95);
          this.shake(0.4);
          this._addCombo();
          if (cres.killed) this.handleEnemyKilled(hitEnemy);
          this._checkProgress();
          p.dead = true;
          arr.splice(i, 1);
          continue;
        }
      }
    }
  };

  Game.prototype._makeProjectileOwner = function (p) {
    var self = this;
    this._tempOwner = {
      uid: p.ownerUid || 'projectile', type: 'acolyte', isBoss: false, isElite: false, phase: 1, dead: false,
      _attackDamageMul: function () { return 1; }
    };
    return this._tempOwner;
  };

  Game.prototype._nearestLivingEnemy = function (x, preferDir, maxDist) {
    var best = null, bestD = maxDist || 300;
    var list = this.enemies.list;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.dead) continue;
      if (e.isBoss && !this.bossActive) continue;
      var d = Math.abs(e.x - x);
      if (preferDir && (e.x - x) * preferDir < 0) d += 90;
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  };

  /* ---------- Boss 延迟落火 ---------- */
  Game.prototype.scheduleDelayedAoe = function (opts) {
    if (this.delayedAoes.length >= 24) this.delayedAoes.shift();
    this.delayedAoes.push({
      x: opts.x, radius: opts.radius || 31, delay: opts.delay, total: opts.total || opts.delay,
      damage: opts.damage, owner: opts.owner, sourceX: opts.sourceX !== undefined ? opts.sourceX : opts.x,
      parryable: false, color: opts.color || '#ff5d3a', hitstun: opts.hitstun || 0.3,
      knockback: opts.knockback || 20, kind: opts.kind || 'ember_rain', exploded: false
    });
  };

  Game.prototype._updateDelayedAoes = function (dt) {
    var arr = this.delayedAoes;
    for (var i = arr.length - 1; i >= 0; i--) {
      var a = arr[i];
      a.delay -= dt;
      if (a.delay > 0) continue;
      a.exploded = true;
      if (this.fx) {
        this.fx.spawnExplosion(a.x, this.world.groundY - 6, { radius: a.radius + 8, count: 16, colors: ['#fff3c4', '#ffd166', '#ff5d3a', '#e5484d'], life: 0.36 });
        this.fx.spawnShockwave(a.x, this.world.groundY - 2, { radius: a.radius + 12, life: 0.3, color: '#ff8a3d', width: 3, flattened: 0.32 });
        this.fx.spawnScorch(a.x, this.world.groundY, { radius: a.radius * 0.7, life: 1.6 });
        this.fx.spawnMeteor(a.x, this.world.groundY - 6, { startY: this.world.groundY - 150, life: 0.18, color: '#ffb347' });
      }
      this.sfx('hitHeavy');
      this.shake(0.3);
      if (this.state === 'playing' && !this.player.isDead() && Math.abs(this.player.x - a.x) <= a.radius + 7) {
        this.enemyStrike(a.owner, { damage: a.damage, sourceX: a.sourceX, parryable: false, hitstun: a.hitstun, knockback: a.knockback }, { kind: 'aoe', attackId: a.kind });
      }
      arr.splice(i, 1);
    }
  };

  /* ---------- 余火堆回收 ---------- */
  Game.prototype._updateCorpsePickup = function () {
    var c = this.progress.corpse;
    if (!c || !(c.souls > 0)) return;
    var p = this.player;
    if (p.isDead()) return;
    if (Math.abs(p.x - c.x) <= this.world.corpseRadius) {
      this.progress.souls = (this.progress.souls || 0) + c.souls;
      if (this.fx) {
        this.fx.spawnSouls(c.x, this.world.groundY - 18, 18, { colors: ['#7df9ff', '#ffd166', '#fff3c4'], spread: 26, rise: 36, life: 0.75 });
        this.fx.spawnText(p.x, p.y - 52, '+' + c.souls, { color: '#ffd166', scale: 1, life: 0.9, vy: -32 });
        this.fx.spawnShockwave(c.x, this.world.groundY - 2, { radius: 38, life: 0.32, color: '#7df9ff', width: 2, flattened: 0.35 });
      }
      this.sfx('pickup');
      this.emit('corpse_reclaimed', { souls: c.souls });
      this.track('soul_reclaim', { souls: c.souls });
      this.progress.corpse = null;
      this.saveProgress('corpse');
    }
  };

  /* ---------- 死亡与复活 ---------- */
  Game.prototype.handlePlayerDeath = function (source) {
    if (this.state === 'dead') return;
    if (this.player.state !== 'dead') { this.player.state = 'dead'; this.player.action = null; this.player.hp = 0; }
    this.state = 'dead';
    this.bossParryCount = this.bossParryCount; // 保留到本次死亡结算（同一场 Boss 挑战可继续累计）
    var stats = this.progress.stats;
    stats.deaths = (stats.deaths || 0) + 1;
    this.combo.count = 0;
    this.combo.timer = 0;
    var deathX = clamp(this.player.x, 28, this.world.width - 28);
    var carried = this.progress.souls || 0;
    var oldCorpse = this.progress.corpse ? { x: this.progress.corpse.x, souls: this.progress.corpse.souls, zone: this.progress.corpse.zone } : null;
    var newCorpse = carried > 0 ? { x: deathX, souls: carried, zone: this.currentZone ? this.currentZone.name : '' } : null;
    // 先落盘死亡掉落，刷新页面也无法绕过（回祭坛/读档后余火堆仍在死亡处）
    this.progress.corpse = newCorpse;
    this.progress.souls = 0;
    this.pendingDeath = {
      x: deathX, carriedSouls: carried, oldCorpse: oldCorpse, newCorpse: newCorpse,
      bossActive: this.bossActive, zone: this.currentZone ? this.currentZone.name : ''
    };
    this.projectiles = [];
    this.delayedAoes = [];
    this.hitstopMs = 0;
    this.slowmo = { t: 0.8, dur: 0.8, scale: 0.25 };
    this.shake(0.8);
    this.flashScreen('#7a1020', 0.5, 0.45);
    this.sfx('death');
    if (this.fx) {
      this.fx.spawnEmbers(deathX, this.world.groundY - 24, 26, { colors: ['#ff7b3a', '#e5484d', '#ffd166'], spread: 34, rise: 60, life: 1.2, size: 2 });
      this.fx.spawnShockwave(deathX, this.world.groundY - 2, { radius: 56, life: 0.6, color: '#b3152b', width: 4, flattened: 0.32 });
    }
    this.track('player_death', { bossActive: this.pendingDeath.bossActive, carriedSouls: carried, checkpointIndex: this.progress.checkpointIndex, runRevives: this.ads.runRevives || 0 });
    this.emit('death', { pendingDeath: this.pendingDeath });
    this.saveProgress('death');
  };

  Game.prototype._aliveCards = function () {
    // 占位：保持结构清晰，无实际操作
  };

  Game.prototype.getReviveEligibility = function () {
    if (!this.adPolicy || !this.pendingDeath) return { ok: false, reason: 'no_death', remainingMs: 0, message: '当前无法复活' };
    return this.adPolicy.canRequest('revive', this.ads, {
      bossActive: !!this.pendingDeath.bossActive,
      carriedSouls: this.pendingDeath.carriedSouls
    });
  };
  Game.prototype.getDropProtectEligibility = function () {
    if (!this.adPolicy || !this.pendingDeath) return { ok: false, reason: 'no_death', remainingMs: 0, message: '当前无法守护余火' };
    return this.adPolicy.canRequest('drop_protect', this.ads, {
      bossActive: !!this.pendingDeath.bossActive,
      carriedSouls: this.pendingDeath.carriedSouls
    });
  };
  Game.prototype._adContext = function () {
    var pd = this.pendingDeath;
    return { bossActive: pd ? !!pd.bossActive : this.bossActive, carriedSouls: pd ? pd.carriedSouls : 0 };
  };
  /* 请求广告前调用：校验并立即记录请求时间戳（失败/取消也计入 180s 冷却，但不扣复活/守护次数） */
  Game.prototype.beginAdRequest = function (placement) {
    if (!this.adPolicy || !this.pendingDeath) return { ok: false, reason: 'no_death', remainingMs: 0, message: '当前无法请求广告' };
    var res = this.adPolicy.beginRequest(placement, this.ads, this._adContext());
    if (res.ok) {
      this.saveProgress('ad_request');
      this.emit('ads_changed', { placement: placement, phase: 'requested' });
    }
    return res;
  };

  /* 激励视频完成 → 原地复活：50% 生命 + 满精力 + 1.5s 无敌；Boss 保留血量；普通战已击败小怪不清空，附近存活敌人重置警戒 */
  Game.prototype.reviveFromDeath = function () {
    var pd = this.pendingDeath;
    if (!pd || this.state !== 'dead') return false;
    var p = this.player;
    // 恢复死亡时掉落的余火与旧余火堆；本次复活视为“没有真正掉落”
    this.progress.souls = (this.progress.souls || 0) + pd.carriedSouls;
    this.progress.corpse = pd.oldCorpse;
    this.progress.stats.adRevives = (this.progress.stats.adRevives || 0) + 1;
    if (this.adPolicy) this.adPolicy.applyReviveSuccess(this.ads, { bossActive: !!pd.bossActive });
    this.pendingDeath = null;
    this._syncPlayerMods(false);
    p.reviveAt(pd.x, AV.CONFIG.ads.revive.invulnMs / 1000);
    p.x = clamp(p.x, this.getPlayerBounds().left, this.getPlayerBounds().right);
    this.state = 'playing';
    this.hitstopMs = 0;
    this.slowmo = { t: 0.55, dur: 0.55, scale: 0.4 };
    this.trauma = 0;
    this.zoom = 1;
    this.combo.count = 0;
    this.combo.timer = 0;
    this.flash = null;
    // 清场：子弹与延迟落火失效；存活敌人重置警戒；Boss 保留当前血量/阶段
    this.projectiles = [];
    this.delayedAoes = [];
    this.enemies.resetAlert(this);
    // 重新贴地并限制在竞技场/世界内
    p.x = clamp(p.x, this.getPlayerBounds().left, this.getPlayerBounds().right);
    this.sfx('revive');
    this.flashScreen('#ffd166', 0.55, 0.4);
    this.shake(0.35);
    this.zoomPulse(0.04);
    if (this.fx) {
      this.fx.spawnReviveBurst(p.x, p.y, {});
      this.fx.spawnPillar(p.x, p.y, { height: 130, width: 30, life: 0.6, colors: ['#fff3c4', '#ffd166', '#ff8a3d'] });
      this.fx.spawnShockwave(p.x, p.y - 2, { radius: 74, life: 0.5, color: '#ffd166', width: 3, flattened: 0.32 });
      this.fx.spawnText(p.x, p.y - 60, 'REVIVE', { color: '#ffd166', scale: 1, life: 0.9, vy: -24 });
    }
    this.track('revive_success', {
      bossActive: !!pd.bossActive, hp: p.hp, maxHp: p.maxHp, carriedSouls: pd.carriedSouls,
      runRevives: this.ads.runRevives, checkpointCycleRevives: this.ads.checkpointCycleRevives
    });
    this.emit('revived', { pendingDeath: pd, bossActive: !!pd.bossActive });
    this.saveProgress('revive');
    return true;
  };

  /* 放弃并回祭坛（不看广告）：死亡时已落盘的余火堆保留，旧余火堆已消散 */
  Game.prototype.returnToCheckpoint = function (reason) {
    if (this.state !== 'dead' && !this.pendingDeath) {
      // 也允许从暂停等状态直接回祭坛（例如测试/异常恢复）
    }
    var pd = this.pendingDeath;
    this.pendingDeath = null;
    this.ads.bossReviveUsed = 0;
    this.track('checkpoint_return', {
      reason: reason || 'give_up', afterDeath: !!pd,
      carriedSouls: pd ? pd.carriedSouls : 0, bossActive: pd ? !!pd.bossActive : false
    });
    if (reason === 'give_up') {
      this.track('revive_offer_dismissed', { bossActive: pd ? !!pd.bossActive : false, via: 'checkpoint' });
    }
    this._placeAtCheckpoint(this.progress.checkpointIndex, { invuln: 0.8 });
    this.emit('checkpoint_returned', { reason: reason || 'give_up' });
    this.saveProgress('checkpoint_return');
  };

  /* 守护余火广告完成：本次携带余火全额返还（不产生余火堆），回最近祭坛 */
  Game.prototype.returnToCheckpointWithDropProtect = function () {
    var pd = this.pendingDeath;
    if (!pd) return false;
    if (!pd.carriedSouls) return false;
    this.progress.souls = (this.progress.souls || 0) + pd.carriedSouls;
    this.progress.corpse = pd.oldCorpse;
    this.progress.stats.adDropProtects = (this.progress.stats.adDropProtects || 0) + 1;
    if (this.adPolicy) this.adPolicy.applyDropProtectSuccess(this.ads);
    var protectedSouls = pd.carriedSouls;
    this.pendingDeath = null;
    this.track('drop_protect_success', { souls: protectedSouls, bossActive: !!pd.bossActive });
    this.track('checkpoint_return', { reason: 'drop_protect', afterDeath: true, carriedSouls: protectedSouls, bossActive: !!pd.bossActive });
    this.ads.bossReviveUsed = 0;
    this._placeAtCheckpoint(this.progress.checkpointIndex, { invuln: 0.8 });
    this.emit('drop_protected', { souls: protectedSouls });
    this.emit('checkpoint_returned', { reason: 'drop_protect' });
    this.saveProgress('drop_protect');
    return true;
  };

  /* ---------- Boss 战 ---------- */
  Game.prototype._checkBossTrigger = function () {
    if (this.bossActive || this.progress.bossDefeated) return;
    var arena = this.world.bossArena;
    if (this.player.x >= arena.trigger) {
      var boss = this.enemies.getBoss();
      if (boss && !boss.dead) this.startBossEncounter();
    }
  };

  Game.prototype.startBossEncounter = function () {
    var boss = this.enemies.getBoss();
    if (!boss || boss.dead) return;
    var arena = this.world.bossArena;
    this.bossActive = true;
    this.bossParryCount = 0;
    this.ads.bossReviveUsed = 0;
    this.progress.stats.bossAttempts = (this.progress.stats.bossAttempts || 0) + 1;
    boss.beginBossEncounter(this);
    this.player.x = clamp(this.player.x, arena.left + 8, arena.right - 8);
    this.zoomPulse(0.03);
    this.shake(0.3);
    this.flashScreen('#7a1020', 0.35, 0.35);
    this.sfx('gate');
    this.emit('boss_start', { boss: boss, arena: arena });
    this.track('boss_start', { ngPlus: this.progress.ngPlus || 0, attempt: this.progress.stats.bossAttempts });
    this.saveProgress('boss_start');
  };

  /* 弹窗关闭后的公平性宽限：玩家短暂无敌，Boss 中断当前出招并短暂停手 */
  Game.prototype.grantGrace = function (seconds) {
    seconds = seconds || 0.7;
    if (this.state !== 'playing') return;
    this.player.invuln = Math.max(this.player.invuln, seconds);
    var boss = this.enemies.getBoss();
    if (this.bossActive && boss && !boss.dead) {
      if (boss._aiBusyAttack && boss.ai) { boss.ai.onAttackFinished({ hp: boss.hp, maxHp: boss.maxHp }); boss._aiBusyAttack = false; }
      boss.attack = null;
      boss.state = 'idle';
      boss.stateTime = 0;
      boss.alertCooldown = 0;
      if (boss.ai) boss.ai.onStagger(seconds);
    }
    for (var i = 0; i < this.enemies.list.length; i++) {
      var e = this.enemies.list[i];
      if (!e.dead && !e.isBoss) e.alertCooldown = Math.max(e.alertCooldown || 0, Math.min(seconds, 0.6));
    }
  };

  /* ---------- 解锁检查 ---------- */
  Game.prototype._checkProgress = function () {
    if (!AV.Progression) return null;
    var res = AV.Progression.refreshUnlocks(this.progress, { bossParryCount: this.bossParryCount });
    var hasAny = res.newSkills.length || res.newPassives.length || res.newAchievements.length || res.newMilestones.length || res.newChallenges.length;
    if (!hasAny) return res;
    this._syncPlayerMods(true);
    for (var i = 0; i < res.newAchievements.length; i++) this.track('achievement_unlock', { id: res.newAchievements[i] });
    for (var j = 0; j < res.newSkills.length; j++) this.track('skill_unlock', { id: res.newSkills[j] });
    for (var k = 0; k < res.newPassives.length; k++) this.track('passive_unlock', { id: res.newPassives[k] });
    for (var m = 0; m < res.newChallenges.length; m++) this.track('challenge_complete', { id: res.newChallenges[m] });
    this.saveProgress('unlock');
    this.emit('unlocks', res);
    return res;
  };

  /* ---------- 主循环更新 ---------- */
  Game.prototype.update = function (realDt) {
    if (!(realDt > 0)) realDt = 0;
    realDt = Math.min(realDt, 0.05);
    this.realTime += realDt;
    this._updateCameraFx(realDt);
    if (this.state !== 'playing' || this.paused) return;
    if (this.hitstopMs > 0) {
      this.hitstopMs = Math.max(0, this.hitstopMs - realDt * 1000);
      return;
    }
    var dt = realDt;
    if (this.slowmo) {
      this.slowmo.t -= realDt;
      dt *= this.slowmo.scale;
      if (this.slowmo.t <= 0) this.slowmo = null;
    }
    this.time += dt;
    this._playAccum += dt;
    if (this._playAccum >= 1) {
      var whole = Math.floor(this._playAccum);
      this._playAccum -= whole;
      this.progress.stats.playTimeSec = (this.progress.stats.playTimeSec || 0) + whole;
      this._autosaveT += whole;
      if (this._autosaveT >= 5) { this._autosaveT = 0; this.saveProgress('autosave'); }
    }

    this.player.update(dt);
    if (this.state !== 'playing' || this.paused) { if (this.fx) this.fx.update(dt); return; }
    this.enemies.update(dt, this);
    if (this.state !== 'playing' || this.paused) { if (this.fx) this.fx.update(dt); return; }
    this._updateProjectiles(dt);
    if (this.state !== 'playing' || this.paused) { if (this.fx) this.fx.update(dt); return; }
    this._updateDelayedAoes(dt);
    if (this.state !== 'playing' || this.paused) { if (this.fx) this.fx.update(dt); return; }
    this._updateCombo(dt);
    this._updateCorpsePickup();
    this._updateInteractions();
    this._updateZone(false);
    this._checkBossTrigger();
    this._updateCamera(dt);
    if (this.fx) this.fx.update(dt);
  };

  /* ---------- 表现辅助（调用 FXSystem） ---------- */
  Game.prototype.spawnSlash = function (x, y, style, facing, radius, opts) {
    if (!this.fx || !this.fx.spawnSlash) return;
    var o = { style: style || 'light', facing: facing >= 0 ? 1 : -1 };
    if (radius) o.radius = radius;
    if (opts) for (var k in opts) if (Object.prototype.hasOwnProperty.call(opts, k)) o[k] = opts[k];
    this.fx.spawnSlash(x, y, o);
  };
  Game.prototype.spawnPlayerAfterimage = function (pose, opts) {
    if (!this.fx || !this.fx.spawnAfterimage) return;
    opts = opts || {};
    var ghostOpts = { tint: opts.tint || '#66e6ff', life: opts.life || 0.22, alpha: opts.alpha || 0.5 };
    var ghostPose = pose;
    this.fx.spawnAfterimage(function (ctx, o) {
      if (AV.PixelArt && AV.PixelArt.drawPlayer) {
        AV.PixelArt.drawPlayer(ctx, ghostPose, { ghost: true, tint: o.tint, alpha: o.alpha });
      }
    }, ghostOpts);
  };
  Game.prototype.spawnDodgeDust = function (x, y, dir) {
    if (this.fx && this.fx.spawnDust) this.fx.spawnDust(x, y, dir, {});
  };
  Game.prototype.spawnPillar = function (x, y, color) {
    if (!this.fx || !this.fx.spawnPillar) return;
    this.fx.spawnPillar(x, y, { height: 112, width: 28, life: 0.5, colors: [color || '#fff3c4', '#ffd166', '#ff7b3a'] });
  };
  Game.prototype.spawnSkyfallFx = function (x, y, facing) {
    if (!this.fx) return;
    var fx = this.fx;
    fx.spawnMeteor(x, y - 4, { startY: y - 170, life: 0.2, color: '#ffd166' });
    fx.spawnExplosion(x, y - 8, { radius: 80, count: 34, colors: ['#fff3c4', '#ffd166', '#ff8a3d', '#e5484d'], life: 0.55 });
    fx.spawnShockwave(x, y - 2, { radius: 108, life: 0.42, color: '#ffd166', width: 4, flattened: 0.32 });
    fx.spawnShockwave(x, y - 2, { radius: 66, life: 0.3, color: '#fff3c4', width: 3, flattened: 0.32 });
    fx.spawnPillar(x, y, { height: 140, width: 34, life: 0.55, colors: ['#fff3c4', '#ffd166', '#ff8a3d'] });
    fx.spawnScorch(x, y, { radius: 56, life: 2.4 });
    fx.spawnSlash(x, y - 24, { style: 'skill_skyfall', facing: facing >= 0 ? 1 : -1, radius: 92 });
    fx.spawnEmbers(x, y - 10, 26, { colors: ['#fff3c4', '#ffd166', '#ff8a3d'], spread: 64, rise: 60, life: 0.9, size: 2 });
    this.shake(0.7);
    this.zoomPulse(0.055);
    this.flashScreen('#fff3c4', 0.3, 0.22);
  };
  Game.prototype.emitHeal = function (x, y) {
    this.progress.stats.flasksUsed = (this.progress.stats.flasksUsed || 0) + 1;
    this.sfx('heal');
    if (this.fx) {
      this.fx.spawnEmbers(x, y - 22, 12, { colors: ['#8ef0a4', '#58c97a', '#ffe9b0'], spread: 18, rise: 32, life: 0.65, size: 2 });
      this.fx.spawnShockwave(x, y - 2, { radius: 30, life: 0.3, color: '#8ef0a4', width: 2, flattened: 0.35 });
      this.fx.spawnText(x, y - 52, '+' + AV.CONFIG.player.flaskHeal, { color: '#8ef0a4', scale: 1, life: 0.7, vy: -28 });
    }
    this.emit('healed', { hp: this.player.hp });
  };
  Game.prototype.emitDeny = function (text) {
    this.emit('deny', { text: text || '无法执行' });
  };

  /* 测试/QA 用只读快照（不提供作弊接口） */
  Game.prototype.getSnapshot = function () {
    var boss = this.enemies.getBoss();
    var self = this;
    function attackInfo(e) {
      if (!e.attack) return null;
      var atk = e.attack;
      return {
        id: atk.id, kind: atk.kind, t: roundRectNum(atk.t), endAt: roundRectNum(atk.endAt),
        hits: atk.hits.map(function (h) { return { at: h.at, active: h.active, damage: h.damage, range: h.range || 0, radius: h.radius || 0, parryable: h.parryable !== false }; }),
        dash: atk.dash ? { active: roundRectNum(atk.dash.active), hitLanded: !!atk.dash.hitLanded, stopped: !!atk.dash.stopped } : null
      };
    }
    function enemySnap(e) {
      return {
        id: e.id, uid: e.uid, type: e.type, x: roundRectNum(e.x), hp: Math.round(e.hp), maxHp: e.maxHp,
        state: e.state, dead: e.dead, aggro: e.aggro, attack: e.attack ? e.attack.id : null,
        attackInfo: attackInfo(e), poise: roundRectNum(e.poise), phase: e.phase, facing: e.facing,
        alertCooldown: roundRectNum(e.alertCooldown), attackCooldown: roundRectNum(e.attackCooldown)
      };
    }
    var pa = this.player.action;
    return {
      state: this.state, paused: this.paused, time: roundRectNum(this.time),
      zone: this.currentZone ? this.currentZone.id : null,
      player: {
        x: roundRectNum(this.player.x), hp: Math.round(this.player.hp), maxHp: this.player.maxHp,
        stamina: Math.round(this.player.stamina), flasks: this.player.flasks, state: this.player.state,
        facing: this.player.facing, invuln: roundRectNum(Math.max(this.player.invuln, this.player.reviveInvuln)),
        cooldowns: Object.assign({}, this.player.cooldowns),
        action: pa ? { type: pa.type, id: pa.id || pa.skillId || pa.type, t: roundRectNum(pa.t || 0), duration: roundRectNum(pa.duration || 0) } : null,
        counterTimer: roundRectNum(this.player.counterTimer), perfectBuff: roundRectNum(this.player.perfectBuffTimer)
      },
      bossActive: this.bossActive,
      boss: {
        x: roundRectNum(boss.x), hp: Math.round(boss.hp), maxHp: boss.maxHp, dead: boss.dead,
        phase: boss.phase, state: boss.state, alive: this.bossActive, attack: boss.attack ? boss.attack.id : null,
        attackInfo: attackInfo(boss), poise: roundRectNum(boss.poise), alertCooldown: roundRectNum(boss.alertCooldown), facing: boss.facing
      },
      enemies: this.enemies.list.map(enemySnap),
      delayedAoes: this.delayedAoes.map(function (a) { return { x: roundRectNum(a.x), radius: a.radius, delay: roundRectNum(a.delay) }; }),
      projectilesList: this.projectiles.map(function (p) { return { x: roundRectNum(p.x), y: roundRectNum(p.y), vx: roundRectNum(p.vx), faction: p.faction, radius: p.radius }; }),
      combo: this.combo.count, comboTimer: roundRectNum(this.combo.timer),
      progress: {
        checkpointIndex: this.progress.checkpointIndex, checkpointCycleId: this.progress.checkpointCycleId,
        bossDefeated: this.progress.bossDefeated, ngPlus: this.progress.ngPlus || 0, eliteDefeated: this.progress.eliteDefeated,
        souls: this.progress.souls, quenchLevel: this.progress.quenchLevel,
        unlockedSkills: this.progress.unlockedSkills.slice(), unlockedPassives: this.progress.unlockedPassives.slice(),
        achievements: Object.keys(this.progress.achievements), lore: this.progress.lore.slice(),
        corpse: this.progress.corpse ? Object.assign({}, this.progress.corpse) : null,
        stats: Object.assign({}, this.progress.stats)
      },
      ads: Object.assign({}, this.ads),
      pendingDeath: this.pendingDeath ? {
        x: roundRectNum(this.pendingDeath.x), carriedSouls: this.pendingDeath.carriedSouls, bossActive: !!this.pendingDeath.bossActive
      } : null,
      interactTarget: this.interactTarget ? { type: this.interactTarget.type, label: this.interactTarget.label, index: this.interactTarget.index, id: this.interactTarget.id } : null,
      projectiles: this.projectiles.length, delayedAoes: this.delayedAoes.length,
      viewW: this.viewW, camX: roundRectNum(this.camX)
    };
  };

  AV.Game = Game;
  if (typeof module !== 'undefined' && module.exports) module.exports = Game;
})(typeof window !== 'undefined' ? window : globalThis);
