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
    this.useChapters = !!opts.chapters;
    this.chapterId = opts.chapterId || null;
    this.world = (this.useChapters && AV.Chapters) ? (AV.Chapters.buildWorld(opts.chapterId || 'ch1') || AV.CONFIG.world) : AV.CONFIG.world;
    if (this.chapterId) this.world = (AV.Chapters && AV.Chapters.buildWorld(this.chapterId)) || this.world;
    this.hazards = [];
    this._hazardSeq = 0;
    this.clock = opts.clock || function () { return Date.now(); };
    this.adPolicy = opts.adPolicy || (AV.AdPolicy ? new AV.AdPolicy({
      cooldownMs: AV.CONFIG.ads.cooldownMs, limits: AV.CONFIG.ads.limits, now: this.clock
    }) : null);
    this.sessionStartedAt = opts.sessionStartedAt !== undefined ? opts.sessionStartedAt : null;
    this.consentValue = opts.consentValue !== undefined ? opts.consentValue : undefined;
    this.hostAvailable = opts.hostAvailable !== undefined ? opts.hostAvailable : undefined;
    this.blessing = { active: false, cycleId: 0 };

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
    this.activeBoss = null;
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
    this.chapterRun = { chapterId: this.chapterId, startedAt: 0, deaths: 0, hits: 0, playTime: 0 };
    this.trial = null;
    this.pendingChapterClear = null;
    this._waveTriggered = {};
    this._halfNoticed = {};
    this.snapCamera();
  }

  Game.prototype._fallbackSave = function () {
    var now = this.clock();
    if (AV.defaultSave) return AV.defaultSave(now);
    return {
      version: 2, createdAt: now, updatedAt: now, consent: null,
      progress: {
        started: false, tutorialSeen: false, checkpointIndex: 0, checkpointCycleId: 1,
        bossDefeated: false, ngPlus: 0, eliteDefeated: false, souls: 0, quenchLevel: 0,
        unlockedSkills: ['ember_slash'], unlockedPassives: [], achievements: {}, milestones: { awaken: true },
        lore: [], corpse: null,
        stats: {
          kills: 0, deaths: 0, rests: 0, parries: 0, perfectDodges: 0, maxCombo: 0, adRevives: 0,
          adDropProtects: 0, adAltarBlessings: 0, rekindles: 0, executions: 0, burnKills: 0,
          playTimeSec: 0, bossAttempts: 0, bossDefeats: 0, quenchCount: 0,
          totalSoulsEarned: 0, flasksUsed: 0, hitsTaken: 0
        }
      },
      ads: {
        firstLaunchAt: 0, lastRequestAt: 0, runRevives: 0, bossReviveUsed: 0, bossRekindleUsed: 0,
        runDropProtects: 0, checkpointBlessingUsed: 0, deathsThisJourney: 0, bossFightId: 0,
        checkpointCycleRevives: 0, bossReviveUsedLegacy: 0
      },
      blessing: { active: false, cycleId: 0 },
      settings: { sound: true, haptics: true, adSimMode: 'complete', asylum: false },
      meta: { sessions: 0, lastSessionAt: 0 }
    };
  };

  Game.prototype.bindSave = function (save) {
    this.save = save;
    this.progress = save.progress;
    this.ads = save.ads;
    this.blessing = save.blessing || (save.blessing = { active: false, cycleId: 0 });
    this.settings = save.settings || this.settings;
    if (this.player) this._syncPlayerMods(false);
  };

  /* ---------- 爽感机制/祝福辅助 ---------- */
  Game.prototype.isBlessingActive = function () {
    return !!(this.blessing && this.blessing.active && this.blessing.cycleId === this.progress.checkpointCycleId);
  };
  Game.prototype.getBlessingBonus = function () {
    if (!this.isBlessingActive()) return 0;
    var b = AV.CONFIG.ads.altarBlessing || {};
    return b.damageMul !== undefined ? b.damageMul : 0.15;
  };
  Game.prototype.getBlessingDamageTakenMul = function () {
    if (!this.isBlessingActive()) return 1;
    var b = AV.CONFIG.ads.altarBlessing || {};
    return b.damageTakenMul !== undefined ? b.damageTakenMul : 0.9;
  };
  Game.prototype.getComboDamageMul = function () {
    var c = this.combo;
    var ms = (AV.CONFIG.player.combo && AV.CONFIG.player.combo.milestones) || [];
    var mul = 0;
    for (var i = 0; i < ms.length; i++) {
      if (ms[i] && c.count >= ms[i].count) {
        var m = ms[i].damageMul !== undefined ? ms[i].damageMul : 0;
        if (m > mul) mul = m;
      }
    }
    if (this.trialMods && this.trialMods.comboBonusAdd && c.count >= 3) mul += this.trialMods.comboBonusAdd;
    return mul;
  };
  Game.prototype.clearEnemyHazards = function () {
    this.projectiles = [];
    this.delayedAoes = [];
  };
  Game.prototype.applyBurn = function (en, burn) {
    if (!en || en.dead || !burn) return;
    if (typeof en.applyBurn === 'function') en.applyBurn(this, burn, this.player);
  };
  Game.prototype.applyBlessingReward = function () {
    if (!this.progress || !this.ads) return false;
    var perCycle = (AV.CONFIG.ads.limits && AV.CONFIG.ads.limits.perCycleBlessing !== undefined) ? AV.CONFIG.ads.limits.perCycleBlessing : 1;
    if ((this.ads.checkpointBlessingUsed || 0) >= perCycle) return false;
    if (this.adPolicy) this.adPolicy.applyBlessingSuccess(this.ads);
    this.blessing = { active: true, cycleId: this.progress.checkpointCycleId };
    this.save.blessing = this.blessing;
    this.progress.stats.adAltarBlessings = (this.progress.stats.adAltarBlessings || 0) + 1;
    this.sfx('blessing');
    if (this.fx) {
      this.fx.spawnPillar(this.player.x, this.world.groundY, { height: 120, width: 26, life: 0.55, colors: ['#fff3c4', '#ffd166', '#ff8a3d'] });
      this.fx.spawnShockwave(this.player.x, this.world.groundY - 2, { radius: 70, life: 0.45, color: '#ffd166', width: 3, flattened: 0.32 });
      this.fx.spawnEmbers(this.player.x, this.world.groundY - 24, 16, { colors: ['#fff3c4', '#ffd166', '#ff8a3d'], spread: 26, rise: 46, life: 0.8, size: 2 });
    }
    this.track('altar_blessing_success', { cycleId: this.progress.checkpointCycleId });
    this.emit('blessing_granted', { damageMul: this.getBlessingBonus(), damageTakenMul: this.getBlessingDamageTakenMul() });
    this.saveProgress('blessing');
    return true;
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
    if (this.fx && this.fx.setFxSkin) {
      var fxp = this.progress && this.progress.fxSkins ? this.progress.fxSkins.equipped : null;
      var fxd = (fxp && AV.CONFIG.fxSkins && AV.CONFIG.fxSkins[fxp]) || null;
      this.fx.setFxSkin(fxd && !fxd.default ? fxd.colors : null);
    }
  };
  Game.prototype.getPlayerBounds = function () {
    if (this.bossActive) {
      var ab = this.getActiveBoss ? this.getActiveBoss() : null;
      var a = (ab && ab.def && ab.def.arena) || this.world.bossArena;
      if (!a || !(a.right > a.left)) a = { left: 22, right: this.world.width - 22 };
      return { left: a.left + 8, right: a.right - 8 };
    }
    return { left: 22, right: this.world.width - 22 };
  };
  Game.prototype.getBossArena = function () { return this.world.bossArena; };

  /* ---------- 旅程启停 ---------- */
  /* ---------- v1.2 章节加载 / 波次 / 机关 ---------- */
  Game.prototype.loadChapter = function (chapterId, opts) {
    opts = opts || {};
    var ch = AV.Chapters ? AV.Chapters.get(chapterId) : null;
    if (!ch) return false;
    this.chapterId = ch.id;
    this.world = AV.Chapters.buildWorld(ch);
    if (opts.trialMods && opts.trialMods.enemyCountMul && opts.trialMods.enemyCountMul > 1 && Array.isArray(this.world.waves) && this.world.waves[0]) {
      var w0 = this.world.waves[0];
      var extraCount = Math.floor(w0.spawns.length * (opts.trialMods.enemyCountMul - 1));
      var baseCopy = w0.spawns.slice();
      for (var ei = 0; ei < extraCount; ei++) {
        var sp = Object.assign({}, baseCopy[ei % baseCopy.length]);
        sp.id = (sp.id || sp.type) + '_extra' + ei;
        sp.x = Math.min(this.world.width - 80, (sp.x || 200) + 40 + ei * 26);
        w0.spawns.push(sp);
      }
    }
    this.trialTimer = (opts.trialMods && opts.trialMods.timerSec) || 0;
    if (!opts.trial) this.progress.activeChapter = ch.id;
    this.enemies = new AV.EnemyManager(this);
    this.player.world = this.world;
    this._resetRuntime();
    this._initHazards();
    this._waveTriggered = {};
    this._halfNoticed = {};
    this._activateWave(0);
    var cpIndex = clamp(opts.checkpointIndex || 0, 0, this.world.checkpoints.length - 1);
    this.progress.checkpointIndex = cpIndex;
    this._placeAtCheckpoint(cpIndex, { invuln: opts.invuln === undefined ? 0.8 : opts.invuln });
    this.chapterRun = { chapterId: ch.id, startedAt: this.time, deaths: 0, hits: 0, playTime: 0 };
    this.pendingChapterClear = null;
    this.trial = opts.trial || null;
    this.trialMods = opts.trialMods || null;
    this.emit('chapter_start', { chapter: ch });
    this.track('chapter_start', { chapter: ch.id, replay: AV.Progression ? AV.Progression.chapterCleared(this.progress, ch.id) : false });
    this.saveProgress('chapter_start');
    return true;
  };

  Game.prototype.chapterCfg = function () {
    return (AV.Chapters && this.chapterId) ? AV.Chapters.get(this.chapterId) : null;
  };

  Game.prototype._initHazards = function () {
    this.hazards = [];
    var list = (this.world && this.world.hazards) || [];
    for (var i = 0; i < list.length; i++) {
      var h = list[i];
      var rt = {};
      for (var k in h) if (Object.prototype.hasOwnProperty.call(h, k)) rt[k] = h[k];
      rt.id = 'hz_' + (i + 1);
      rt.t = 0; rt.nextAt = (rt.interval || 4) * 0.5;
      rt.activeUntil = 0; rt.lastColdAt = -999;
      if (rt.kind === 'poison_mist' || rt.kind === 'slippery') { rt.zones = rt.zones || null; rt.mistList = []; }
      this.hazards.push(rt);
    }
  };

  Game.prototype._activateWave = function (idx) {
    if (!this.world || !Array.isArray(this.world.waves)) return;
    var w = this.world.waves[idx];
    if (!w) return;
    this._waveTriggered[idx] = true;
    var spawns = w.spawns || [];
    for (var i = 0; i < spawns.length; i++) {
      var sp = Object.assign({}, spawns[i]);
      sp.wave = idx;
      this.enemies.spawn(sp);
    }
    if (spawns.length) this.emit('wave_spawn', { index: idx, count: spawns.length });
  };

  Game.prototype._updateWaves = function () {
    if (!this.world || !Array.isArray(this.world.waves)) return;
    var px = this.player.x;
    for (var i = 0; i < this.world.waves.length; i++) {
      if (this._waveTriggered[i]) continue;
      var w = this.world.waves[i];
      if (px >= (w.trigger || 0)) this._activateWave(i);
    }
  };

  Game.prototype._resetWaves = function () {
    if (!this.world || !Array.isArray(this.world.waves)) return;
    this._waveTriggered = {};
    this.enemies.removeWaveEnemies();
    this.enemies.resetBosses(this);
    this._activateWave(0);
  };

  Game.prototype._hazardSource = function (h) {
    return { x: this.player.x, y: this.world.groundY, type: 'hazard', isBoss: false, isElite: false, def: { soulValue: 0 }, onParried: function () {}, _hazard: h };
  };

  Game.prototype._hazardDamage = function (h, x) {
    var src = this._hazardSource(h);
    src.x = x;
    this.enemyStrike(src, { damage: h.damage || 8, sourceX: x, parryable: false, hitstun: 0.25, knockback: 18 }, { kind: 'hazard', attackId: h.kind });
  };

  Game.prototype._updateHazards = function (dt) {
    if (!this.hazards || !this.hazards.length) return;
    if (this.state !== 'playing' || this.player.isDead()) return;
    var px = this.player.x;
    var p = this.player;
    for (var i = 0; i < this.hazards.length; i++) {
      var h = this.hazards[i];
      h.t += dt;
      if (h.kind === 'ember_rain' || h.kind === 'ice_spikes' || h.kind === 'shadow_spikes' || h.kind === 'throne_fire') {
        if (h.t >= h.nextAt) {
          h.nextAt = h.t + (h.interval || 4);
          var count = h.count || 1;
          for (var c = 0; c < count; c++) {
            var x;
            if (h.kind === 'throne_fire') {
              x = (h.sides && h.sides.length) ? h.sides[(this._hazardSeq++) % h.sides.length] : px;
            } else if (h.kind === 'ice_spikes' || h.kind === 'shadow_spikes') {
              x = px + ((this._hazardSeq % 2) ? 40 : -40) * (1 + (this._hazardSeq % 3));
              x = clamp(x, h.minX || 40, h.maxX || (this.world.width - 40));
            } else {
              x = (h.minX || 40) + this._rng01() * Math.max(1, (h.maxX || (this.world.width - 40)) - (h.minX || 40));
            }
            this._hazardSeq++;
            this.scheduleDelayedAoe({
              x: x, radius: h.radius || 26, delay: h.warn || 0.7, total: h.warn || 0.7,
              damage: h.damage || 10, owner: this._hazardSource(h), sourceX: x, parryable: false,
              hitstun: 0.3, knockback: 20, color: h.kind === 'ice_spikes' ? '#7df9ff' : (h.kind === 'shadow_spikes' ? '#9b6bff' : '#ff5d3a'),
              kind: h.kind
            });
          }
          if (this.fx) this.fx.spawnEmbers(px, this.world.groundY - 100, 4, { colors: ['#ffb347', '#ff5d3a'], spread: 30, rise: 10, life: 0.7, size: 1 });
        }
      } else if (h.kind === 'fire_vents') {
        var vents = h.vents || [px];
        if (h.t >= h.nextAt) {
          h.nextAt = h.t + (h.interval || 2.5);
          var vent = vents[(this._hazardSeq++) % vents.length];
          var delay = h.warn || 0.8;
          this.scheduleDelayedAoe({ x: vent, radius: h.radius || 34, delay: delay, total: delay, damage: h.damage || 12, owner: this._hazardSource(h), sourceX: vent, parryable: false, hitstun: 0.32, knockback: 22, color: '#ff5a3c', kind: 'fire_vent' });
          if (this.fx) this.fx.spawnScorch(vent, this.world.groundY, { radius: 30, life: 1.0, color: '#ff5a3c' });
        }
      } else if (h.kind === 'crosswind') {
        if (h.t >= h.nextAt) {
          h.nextAt = h.t + (h.interval || 5);
          var lanes = h.lanes || [190];
          var lane = lanes[(this._hazardSeq++) % lanes.length];
          this.spawnProjectile({
            x: (h.minX || 600) + (h.maxX || this.world.width) - (h.minX || 600), y: lane - 30, vx: -(h.speed || 150), vy: 0,
            faction: 'enemy', damage: h.damage || 8, radius: h.radius || 7, life: 6, color: '#ff9b3a',
            parryable: true, reflectDamage: 20, reflectSpeed: 220, kind: 'crosswind'
          });
        }
      } else if (h.kind === 'poison_mist') {
        if (h.t >= h.nextAt) {
          h.nextAt = h.t + (h.interval || 6);
          for (var m = 0; m < (h.count || 2); m++) {
            var mx = clamp(px + (m === 0 ? -70 : 80) + (this._rng01() * 30 - 15), h.minX || 60, h.maxX || (this.world.width - 60));
            this.scheduleDelayedAoe({ x: mx, radius: h.radius || 40, delay: 0.1, total: 0.1, damage: 0, owner: this._hazardSource(h), sourceX: mx, parryable: false, color: '#5a8a3a', kind: 'poison_spawn' });
            h.mistList.push({ x: mx, until: this.time + (h.duration || 4), nextTick: this.time + 0.5, nextDamageAt: this.time + 0.5 });
          }
        }
        for (var mi = h.mistList.length - 1; mi >= 0; mi--) {
          var mist = h.mistList[mi];
          if (this.time > mist.until) { h.mistList.splice(mi, 1); continue; }
          if (this.time >= mist.nextDamageAt) {
            mist.nextDamageAt = this.time + (h.tickInterval || 0.5);
            if (Math.abs(px - mist.x) <= (h.radius || 40)) {
              this.enemyStrike(this._hazardSource(h), { damage: h.tickDamage || 3, sourceX: mist.x, parryable: false, hitstun: 0.1, knockback: 0 }, { kind: 'poison' });
              if (p && h.slowMul) p.slowTimer = Math.max(p.slowTimer || 0, 0.6);
            }
          }
        }
      } else if (h.kind === 'cold_wave') {
        if (h.t >= h.nextAt) {
          h.nextAt = h.t + (h.interval || 12);
          var nearBrazier = false;
          var brs = h.braziers || [];
          for (var b = 0; b < brs.length; b++) if (Math.abs(px - brs[b]) <= (h.immuneRadius || 30)) { nearBrazier = true; break; }
          if (!nearBrazier) {
            p.coldTimer = Math.max(p.coldTimer || 0, h.duration || 3);
            this.flashScreen('#7df9ff', 0.22, 0.5);
            this.shake(0.25);
            this.emit('cold_wave', { duration: h.duration || 3 });
          }
        }
      } else if (h.kind === 'slippery') {
        // 冰面：玩家经过时提高惯性（由 player 读取 world 判断，这里只做视觉）
        var zones = h.zones || [];
        for (var z = 0; z < zones.length; z++) {
          if (Math.abs(px - zones[z].x) < zones[z].width / 2 && this._rng01() < dt * 3) {
            if (this.fx) this.fx.spawnEmbers(px, this.world.groundY - 2, 1, { colors: ['#c8f5f0'], spread: 8, rise: 6, life: 0.3, size: 1 });
          }
        }
      }
    }
  };

  Game.prototype._rng01 = function () {
    this.rngState ^= this.rngState << 13; this.rngState >>>= 0;
    this.rngState ^= this.rngState >>> 17;
    this.rngState ^= this.rngState << 5; this.rngState >>>= 0;
    return this.rngState / 4294967296;
  };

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
    if (this.world && Array.isArray(this.world.waves)) this._resetWaves();
    else this.enemies.resetForCheckpoint(this, {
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
      // 新旅程：重置本次旅程广告计数与倒下次数；保留真实时间冷却与首启时间（防刷新绕过）
      this.ads.runRevives = 0;
      this.ads.bossReviveUsed = 0;
      this.ads.bossRekindleUsed = 0;
      this.ads.runDropProtects = 0;
      this.ads.checkpointBlessingUsed = 0;
      this.ads.deathsThisJourney = 0;
      this.blessing = { active: false, cycleId: this.progress.checkpointCycleId };
      this.save.blessing = this.blessing;
    }
    this.ads.bossReviveUsed = 0;
    this.ads.bossRekindleUsed = 0;
    this.pendingVictory = false;
    if (this.useChapters && AV.Chapters) {
      var chId = (this.progress.activeChapter && AV.Chapters.get(this.progress.activeChapter)) ? this.progress.activeChapter : 'ch1';
      if (mode === 'new') this.progress.checkpointIndex = 0;
      this.loadChapter(chId, { checkpointIndex: this.progress.checkpointIndex, invuln: 0.8 });
    } else {
      this._placeAtCheckpoint(this.progress.checkpointIndex, { invuln: 0.8 });
    }
    this.track('game_start', { mode: mode, ngPlus: this.progress.ngPlus || 0 });
    this._checkProgress();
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
    this.ads.bossReviveUsed = 0;
    this.ads.bossRekindleUsed = 0;
    this.ads.runDropProtects = 0;
    this.ads.checkpointBlessingUsed = 0;
    this.ads.deathsThisJourney = 0;
    this.blessing = { active: false, cycleId: this.progress.checkpointCycleId };
    this.save.blessing = this.blessing;
    this.pendingVictory = false;
    if (this.progress.chapters) {
      for (var cid in this.progress.chapters) if (Object.prototype.hasOwnProperty.call(this.progress.chapters, cid)) {
        this.progress.chapters[cid].bossDefeated = false;
      }
    }
    if (this.useChapters && AV.Chapters) {
      this.progress.activeChapter = 'ch1';
      this.loadChapter('ch1', { checkpointIndex: 0, invuln: 0.8 });
    } else {
      this._placeAtCheckpoint(0, { invuln: 0.8 });
    }
    this.track('game_start', { mode: 'ngplus', ngPlus: this.progress.ngPlus });
    this.emit('ngplus_start', { ngPlus: this.progress.ngPlus });
    this._checkProgress();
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
    this.ads.bossReviveUsed = 0;
    this.ads.bossRekindleUsed = 0;
    this.ads.checkpointBlessingUsed = 0;
    this.blessing = { active: false, cycleId: this.progress.checkpointCycleId };
    this.save.blessing = this.blessing;
    this.progress.stats.rests = (this.progress.stats.rests || 0) + 1;
    this.pendingVictory = false;
    this._syncPlayerMods(false);
    this._resetRuntime();
    this._initHazards();
    if (this.world && Array.isArray(this.world.waves)) this._resetWaves();
    else this.enemies.resetForCheckpoint(this, {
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
    if (this.state !== 'playing' || player.isDead()) return { hits: hits, executed: false };
    var cfg = AV.CONFIG.player;
    var exe = cfg.execute || {};
    var base = params.baseDamage || 0;
    var critChance = params.critChance !== undefined ? params.critChance : cfg.crit.chance;
    var critMul = params.critMul || cfg.crit.multiplier;
    var list = this.enemies.list;
    var warmthBonus = player.warmthCounterAvailable ? ((cfg.emberWarmth && cfg.emberWarmth.counterDamageMul) || 0.15) : 0;
    var blessingBonus = this.getBlessingBonus();
    var comboBonus = this.getComboDamageMul();
    var burstCfg = AV.CONFIG.comboBurst || {};
    var burstMul = (player.burstTimer > 0) ? (1 + (burstCfg.damageMul || 0.15)) : 1;
    var chainMul = params.chainMul || 1;
    var tempBonus = (params.bonusMul || 0) + warmthBonus + blessingBonus;
    var execPct = params.executeHpPct !== undefined ? params.executeHpPct : exe.executeHpPct;
    var burnDef = params.burn ? Object.assign({}, params.burn) : null;
    if (burnDef && player.getBurnDmgMul) {
      var bm = player.getBurnDmgMul();
      if (bm !== 1) {
        burnDef.tickDamage = Math.max(1, Math.round((burnDef.tickDamage || 3) * bm));
        burnDef.dps = (burnDef.dps || 6) * bm;
      }
    }
    var consumedWarmth = false;
    var executedAny = false;
    for (var i = 0; i < list.length; i++) {
      var en = list[i];
      if (en.dead) continue;
      if (en.isBoss && !this.bossActive) continue;
      var half = en.def.bodyHalf || 9;
      var inRange = false;
      if (params.shape === 'aoe') {
        var cx = params.centerX !== undefined ? params.centerX : player.x;
        inRange = Math.abs(en.x - cx) <= (params.radius || 60) + half;
      } else if (params.shape === 'line') {
        var reachLine = params.reach || params.range || 180;
        var x1 = player.x;
        var x2 = player.x + player.facing * reachLine;
        var left = Math.min(x1, x2);
        var right = Math.max(x1, x2);
        inRange = (en.x + half >= left) && (en.x - half <= right);
      } else {
        if (player.facing >= 0) inRange = (en.x + half >= player.x - 4) && (en.x - half <= player.x + (params.reach || 44));
        else inRange = (en.x - half <= player.x + 4) && (en.x + half >= player.x - (params.reach || 44));
      }
      if (!inRange) continue;
      var broken = !!(en.broken || en.state === 'poisebreak');
      var canExecute = exe.executeNonBossOnly !== false ? (!en.isBoss) : true;
      var willExecute = !!(execPct && broken && canExecute && en.hp / en.maxHp <= execPct);
      var breakMul = 1;
      if (broken) {
        if (willExecute) breakMul = 1;
        else breakMul = exe.breakDamageMul !== undefined ? exe.breakDamageMul : 1.35;
      }
      var crit = false;
      var amount;
      var hitstopMs = params.hitstop || 45;
      var shakeAmt = params.shake || 0.2;
      if (willExecute) {
        amount = en.hp;
        executedAny = true;
        hitstopMs = exe.executeHitstopMs !== undefined ? exe.executeHitstopMs : 140;
        shakeAmt = exe.executeShake !== undefined ? exe.executeShake : 0.9;
        var efx = AV.CONFIG.executeFx || {};
        if (efx.freezeHitstopMs) this.hitstop(efx.freezeHitstopMs);
        if (efx.freezeSlowmo) this.triggerSlowmo(efx.freezeSlowmo, efx.freezeSlowmoTimeScale || 0.25);
        this.flashScreen('#ffb347', 0.42, 0.2);
        this.shake(0.9);
        this.zoomPulse(0.06);
        if (player.tryPostExecuteInvuln) player.tryPostExecuteInvuln(efx.postExecuteInvuln || 0.4, efx.postExecuteInvulnCooldown || 2.0);
        this.emit('cutin', { text: '处决', style: 'execute' });
      } else {
        crit = this._critRoll() < critChance;
        amount = Math.max(1, Math.round(base * player.attackMul * (1 + tempBonus) * (1 + comboBonus) * breakMul * burstMul * chainMul * (crit ? critMul : 1)));
      }
      var takeOpts = {
        poise: (params.poise || 0) + (broken && exe.extraPoise ? exe.extraPoise : 0),
        knockback: params.knockback || 0,
        hitstun: params.hitstun || 0.24,
        fromX: params.shape === 'aoe' ? (params.centerX !== undefined ? params.centerX : player.x) : player.x
      };
      var res = en.takeHit(this, amount, takeOpts);
      if (res.alreadyDead) continue;
      if (res.brokePoise) {
        if (this.fx) this.fx.spawnText(en.x, en.getCenterY() - 42, '破防', { color: '#fff3c4', scale: 1, life: 0.8, vy: -26 });
        this.emit('poise_break', { enemy: en, reason: 'hit' });
      }
      if (burnDef && !res.killed && typeof en.applyBurn === 'function') en.applyBurn(this, burnDef, player);
      if (params.chillS && !res.killed) en.chillTimer = Math.max(en.chillTimer || 0, params.chillS);
      hits.push({
        uid: en.uid, type: en.type, amount: amount, crit: crit, killed: !!res.killed,
        brokePoise: !!res.brokePoise, executed: willExecute, broken: broken, comboBonus: comboBonus
      });
      if (consumedWarmth === false) { consumedWarmth = true; }
      var cy = en.getCenterY();
      var heavy = (params.hitstop || 0) >= 70 || !!params.isSkill || willExecute;
      if (this.fx) {
        if (willExecute && this.fx.spawnExecute) this.fx.spawnExecute(en.x, cy, player.facing);
        else if (crit && this.fx.spawnCritBurst) this.fx.spawnCritBurst(en.x, cy, player.facing);
        this.fx.spawnHitSpark(en.x, cy, player.facing, { heavy: heavy, crit: crit });
        this.fx.spawnDamageText(en.x, cy - 14, String(amount) + (willExecute ? '' : (crit ? '!' : '')), { crit: crit || willExecute, color: willExecute ? '#fff3c4' : undefined, life: willExecute ? 0.95 : (crit ? 0.9 : 0.68) });
        if (willExecute) this.fx.spawnText(en.x, cy - 34, '处决', { color: '#ffd166', scale: 1.2, life: 0.9 });
        else if (crit) this.fx.spawnText(en.x, cy - 34, 'CRIT', { color: '#ffd166', scale: 1, life: 0.55 });
        if (en.isBoss || en.isElite) this.fx.spawnEmbers(en.x, cy, crit ? 10 : 5, { colors: ['#ffd166', '#ff8a3d', '#fff3c4'], spread: 20, rise: 24, life: 0.45, size: 1 });
      }
      this.sfx(willExecute ? 'exec' : (crit ? 'crit' : (heavy ? 'hitHeavy' : 'hit')));
      this.hitstop(hitstopMs + (crit && !willExecute ? 28 : 0));
      this.shake(shakeAmt + (crit && !willExecute ? 0.1 : 0));
      this.zoomPulse(heavy ? 0.028 : 0.012);
      if (willExecute) this.flashScreen('#ffb347', 0.35, 0.18);
      this._addCombo();
      if (res.killed) this.handleEnemyKilled(en);
    }
    if (hits.length > 0 && player.counterTimer > 0) player.counterTimer = 0;
    if (consumedWarmth && player.warmthCounterAvailable) {
      player.warmthCounterAvailable = false;
      if (this.fx) this.fx.spawnText(player.x, player.y - 58, '余温反击', { color: '#ffd166', scale: 1, life: 0.6, vy: -24 });
    }
    if (hits.length > 0) {
      if (params.chainMul && params.chainMul > 1) this.emit('skill_chain', { mul: params.chainMul, skillId: params.skillId });
      this._checkProgress();
    }
    return { hits: hits, executed: executedAny, comboBonus: comboBonus };
  };

  Game.prototype._addCombo = function () {
    var c = this.combo;
    c.count += 1;
    c.timer = c.window;
    c.pulse = 0.16;
    if (c.count > (this.progress.stats.maxCombo || 0)) this.progress.stats.maxCombo = c.count;
    var ms = AV.CONFIG.player.combo.milestones || [];
    for (var i = 0; i < ms.length; i++) {
      if (c.count === ms[i].count) {
        this.emit('combo_milestone', { count: c.count, text: ms[i].text, damageMul: ms[i].damageMul || 0 });
        this.sfx(c.count >= 10 ? 'unlock' : 'pickup');
      }
    }
    // v1.2 不熄之怒：连击达到 10 的倍数触发/刷新爆发态（Boss roar 期间不刷新不延长）
    var burst = AV.CONFIG.comboBurst || {};
    var th = burst.threshold || 10;
    var boss = this.getActiveBoss ? this.getActiveBoss() : (this.enemies ? this.enemies.getBoss() : null);
    var roaring = !!(boss && !boss.dead && boss.state === 'roar');
    if (th > 0 && c.count >= th && c.count % th === 0 && !roaring) {
      var pl = this.player;
      if (pl) {
        pl.burstTimer = burst.duration || 6.0;
        c.window = burst.comboWindow || 4.0;
        this._burstCount = (this._burstCount || 0) + 1;
        if (this.fx && this.fx.spawnRebirthNova) this.fx.spawnRebirthNova(pl.x, pl.y - 24, { color: '#ffd166', radius: 64 });
        this.flashScreen('#ffd166', 0.24, 0.2);
        this.shake(0.35);
        this.sfx('rekindle');
        this.emit('combo_burst', { count: c.count, duration: pl.burstTimer });
        this.track('combo_burst', { count: c.count });
      }
    }
  };

  Game.prototype._updateCombo = function (dt) {
    var c = this.combo;
    if (c.count > 0) {
      c.timer -= dt;
      if (c.timer <= 0) { c.count = 0; c.timer = 0; this.emit('combo_reset'); }
    }
    if (this.player && this.player.burstTimer > 0) {
      this.player.burstTimer = Math.max(0, this.player.burstTimer - dt);
      if (this.player.burstTimer <= 0) {
        c.window = AV.CONFIG.player.combo.window;
        this.emit('combo_burst_end');
      }
    }
    if (this._burstFade > 0) this._burstFade = Math.max(0, this._burstFade - dt);
  };

  /* ---------- 击倒处理 ---------- */
  Game.prototype.handleEnemyKilled = function (en) {
    var stats = this.progress.stats;
    var val = en.def.soulValue || 0;
    var skinBonus = AV.Progression ? AV.Progression.computeSkinBonus(this.progress) : null;
    if (skinBonus && skinBonus.soulsGainPct) val = Math.round(val * (1 + skinBonus.soulsGainPct));
    if (this.trialMods && this.trialMods.soulsGainMul) val = Math.round(val * this.trialMods.soulsGainMul);
    if (this.progress.emberTier) val = Math.round(val * (((AV.CONFIG.emberTier && AV.CONFIG.emberTier.dropMul) || 1.3)));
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
    // 击杀余烬回复（Ember Siphon）：按敌人类型回复 ceil(maxHp*hpPct) 生命与精力
    if (this.player && !this.player.isDead() && this.state === 'playing') {
      var onk = (AV.CONFIG.player && AV.CONFIG.player.onKill) || null;
      if (onk) {
        var tier = en.isBoss ? onk.boss : (en.isElite ? onk.elite : onk.normal);
        if (tier) {
          var hpPct = tier.hpPct || 0;
          var burstCfg2 = AV.CONFIG.comboBurst || {};
          if (this.player.burstTimer > 0) hpPct *= (burstCfg2.killHealMul || 1.5);
          if (this.trialMods && this.trialMods.killHealMul) hpPct *= this.trialMods.killHealMul;
          var healAmt = Math.max(1, Math.ceil(this.player.maxHp * hpPct));
          var healed = this.player.heal(healAmt);
          this.player.stamina = Math.min(this.player.maxStamina, this.player.stamina + (tier.stamina || 0));
          if (this.fx) {
            if (this.fx.spawnKillHeal) this.fx.spawnKillHeal(en.x, cy, this.player.x, this.player.y - 24, { heal: healed, count: en.isElite || en.isBoss ? 8 : 5 });
            else this.fx.spawnSouls(en.x, cy, 5, { targetX: this.player.x, targetY: this.player.y - 24, colors: ['#8ef0a4', '#ffd166', '#fff3c4'], spread: 18, rise: 24, life: 0.55 });
            this.fx.spawnText(this.player.x, this.player.y - 54, '+' + healed, { color: '#8ef0a4', scale: 1, life: 0.7, vy: -26 });
          }
          this.track('kill_heal', { type: en.type, hp: healed, stamina: tier.stamina || 0 });
          this.emit('kill_heal', { hp: healed, stamina: tier.stamina || 0 });
        }
      }
    }
    this.emit('enemy_killed', { enemy: en, souls: val });
    this.track('enemy_kill', { type: en.type, souls: val, boss: !!en.isBoss, elite: !!en.isElite });

    if (en.type === 'sentinel') {
      this.progress.eliteDefeated = true;
      if (this.chapterId === 'ch2' && this.progress.chapters && this.progress.chapters.ch2) this.progress.chapters.ch2.bossDefeated = true;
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
    if (en.isMidBoss) {
      this.handleMidBossDefeated(en);
    } else if (en.isBoss) {
      this.handleBossDefeated(en);
    }
    this._checkProgress();
    this.saveProgress('kill');
  };

  /* 中 Boss / 章节精英首杀：永久标记 + 首杀材料 + 终结演出（不触发终章结算） */
  Game.prototype.handleMidBossDefeated = function (mb) {
    if (this.activeBoss === mb) this.activeBoss = null;
    var ch = this.chapterCfg();
    if (this.progress.chapters && ch && this.progress.chapters[ch.id]) {
      this.progress.chapters[ch.id].bossDefeated = true;
    }
    if (ch && ch.id === 'ch4') this.progress.chapters.ch4.bossDefeated = true;
    var stats = this.progress.stats;
    stats.midBossDefeats = (stats.midBossDefeats || 0) + 1;
    var bonus = { ember_crystal: 0, shadow_dust: 0, frost_shard: 0 };
    if (mb.type === 'forge_warden') bonus.ember_crystal = 40;
    if (mb.type === 'frost_knight') bonus.frost_shard = 50;
    if (mb.type === 'shadow_knight') bonus.shadow_dust = 30;
    if (!this.progress.materials) this.progress.materials = { ember_crystal: 0, shadow_dust: 0, frost_shard: 0, skill_shard: 0 };
    for (var k in bonus) if (bonus[k]) this.progress.materials[k] = (this.progress.materials[k] || 0) + bonus[k];
    if (this.progress.chapters && ch && this.progress.chapters[ch.id]) this.progress.chapters[ch.id].bossDefeated = true;
    this.bossActive = false;
    mb.encounterActive = false;
    // 终结演出：慢动作 + 全屏暖白 + 震屏 + 清屏火环
    var fin = AV.CONFIG.finisher || {};
    this.hitstop(fin.hitstopMs || 180);
    this.triggerSlowmo(fin.slowmo || 0.6, fin.timeScale || 0.25);
    this.shake(fin.shake || 1.0);
    this.flashScreen('#fff3c4', 0.85, (fin.flashMs || 120) / 1000);
    this.zoomPulse(0.08);
    this.sfx('explosion');
    this.sfx('victory');
    var cy = mb.getCenterY();
    if (this.fx) {
      this.fx.spawnExplosion(mb.x, cy, { radius: 84, count: 40, colors: ['#fff3c4', '#ffd166', '#ff8a3d'], life: 0.7 });
      this.fx.spawnShockwave(mb.x, this.world.groundY - 2, { radius: 130, life: 0.55, color: '#fff3c4', width: 4, flattened: 0.32 });
      this.fx.spawnPillar(mb.x, this.world.groundY, { height: 140, width: 34, life: 0.7, colors: ['#fff3c4', '#ffd166', '#ff8a3d'] });
      if (this.fx.spawnBossBurst) this.fx.spawnBossBurst(mb.x, cy, {});
    }
    this.emit('midboss_defeated', { boss: mb, chapterId: this.chapterId, bonus: bonus });
    this.track('midboss_defeat', { type: mb.type, chapter: this.chapterId });
    this._checkProgress();
    this.saveProgress('midboss_defeat');
  };

  Game.prototype.onMidBossHalfHp = function (boss, halfHp) {
    this.shake(0.55);
    this.zoomPulse(0.03);
    this.triggerSlowmo(0.22, 0.35);
    this.emit('midboss_half', { boss: boss, notice: halfHp.notice || '' });
    this.track('midboss_half', { type: boss.type });
  };

  /* ---------- 章节通关 / 评级 / 首通奖励 ---------- */
  Game.prototype.isChapterEligibleToClear = function () {
    var w = this.world;
    if (!w || !this.chapterId) return false;
    if (w.requireBoss) {
      return !!(this.progress.bossDefeated && this.progress.chapters && this.progress.chapters[this.chapterId] && this.progress.chapters[this.chapterId].cleared);
    }
    if (w.requireMidBoss) {
      var ch = this.progress.chapters ? this.progress.chapters[this.chapterId] : null;
      if (!(ch && ch.bossDefeated)) return false;
    }
    if (w.requireElite) {
      if (w.requireElite === 'shadow_knight') {
        var c4 = this.progress.chapters ? this.progress.chapters.ch4 : null;
        if (!(c4 && c4.bossDefeated)) return false;
      } else if (!this.progress.eliteDefeated) return false;
    }
    return this.player && this.player.x >= (w.clearX || w.width - 40);
  };

  Game.prototype._checkChapterClear = function () {
    if (!this.chapterId || !this.world || this.pendingChapterClear) return;
    if (this.chapterId === 'ch6') return; // 终章由 Boss 击杀结算
    if (!this.isChapterEligibleToClear()) return;
    this.finishChapter('reach_end');
  };

  Game.prototype.finishTrialRun = function (cleared) {
    if (this.pendingChapterClear) return null;
    var run = this.chapterRun || { startedAt: this.time, deaths: 0, hits: 0 };
    var elapsed = Math.max(0, Math.round(this.time - (run.startedAt || 0)));
    var res = { ok: false };
    if (AV.Activities) res = AV.Activities.finishTrial(this.progress, Date.now(), cleared);
    var raw = res && res.reward ? res.reward : {};
    var rewards = { souls: raw.souls || 0, materials: {} };
    for (var rk in raw) {
      if (!Object.prototype.hasOwnProperty.call(raw, rk) || rk === 'souls') continue;
      rewards.materials[rk] = raw[rk];
    }
    this.pendingChapterClear = {
      trial: true, cleared: !!cleared, chapterId: this.chapterId || 'ch1', name: '余火试炼',
      rank: cleared ? 'A' : 'B', elapsed: elapsed, deaths: run.deaths || 0, hits: run.hits || 0,
      first: !!(res && res.first), rewards: rewards, nextChapter: null, allCleared: false
    };
    this.state = 'playing';
    this.paused = true;
    this.player.invuln = Math.max(this.player.invuln, 1.2);
    this.emit('chapter_clear', this.pendingChapterClear);
    this.track('trial_finish', { cleared: !!cleared });
    this._checkProgress();
    this.saveProgress('trial_finish');
    return this.pendingChapterClear;
  };

  Game.prototype.finishChapter = function (reason) {
    if (this.trial) return this.finishTrialRun(true);
    var ch = this.chapterCfg();
    if (!ch || this.pendingChapterClear) return null;
    var run = this.chapterRun || { startedAt: this.time, deaths: 0, hits: 0 };
    var elapsed = Math.max(0, Math.round(this.time - (run.startedAt || 0)));
    var deaths = run.deaths || 0;
    var hits = run.hits || 0;
    var rank = 'B';
    if (elapsed <= (ch.sLine || 180) && deaths === 0 && hits <= 2) rank = 'S';
    else if (elapsed <= (ch.aLine || 300) && deaths <= 1) rank = 'A';
    var p = this.progress;
    if (!p.chapters) p.chapters = {};
    var rec = p.chapters[ch.id] || (p.chapters[ch.id] = { cleared: false, bossDefeated: false, bestRank: null, clearedAt: 0, sRewarded: false, playCount: 0 });
    var first = rec.cleared !== true;
    var rewards = { souls: 0, materials: {}, detail: [] };
    if (!p.materials) p.materials = { ember_crystal: 0, shadow_dust: 0, frost_shard: 0, skill_shard: 0 };
    if (first) {
      var fc = ch.firstClear || {};
      rewards.souls += fc.souls || 0;
      if (fc.materials) for (var mk in fc.materials) if (Object.prototype.hasOwnProperty.call(fc.materials, mk)) {
        p.materials[mk] = (p.materials[mk] || 0) + fc.materials[mk];
        rewards.materials[mk] = (rewards.materials[mk] || 0) + fc.materials[mk];
      }
      rec.cleared = true;
      rec.clearedAt = this.clock ? this.clock() : Date.now();
      if (fc.weapon && p.weapons) {
        if (p.weapons.owned.indexOf(fc.weapon) < 0) p.weapons.owned.push(fc.weapon);
        if (p.weapons.level[fc.weapon] === undefined) p.weapons.level[fc.weapon] = 1;
      }
      if (fc.skin && p.skins && p.skins.owned.indexOf(fc.skin) < 0) p.skins.owned.push(fc.skin);
      if (fc.fxSkin && p.fxSkins && p.fxSkins.owned.indexOf(fc.fxSkin) < 0) p.fxSkins.owned.push(fc.fxSkin);
      if (fc.skill && p.unlockedSkills.indexOf(fc.skill) < 0) p.unlockedSkills.push(fc.skill);
      if (ch.id === 'ch6' && fc.skillShardIfOwned && p.unlockedSkills.indexOf('finale') >= 0) {
        p.materials.skill_shard = (p.materials.skill_shard || 0) + fc.skillShardIfOwned;
        rewards.materials.skill_shard = (rewards.materials.skill_shard || 0) + fc.skillShardIfOwned;
      }
    } else {
      var rm = ch.repeatMaterials || {};
      for (var rk in rm) if (Object.prototype.hasOwnProperty.call(rm, rk)) {
        p.materials[rk] = (p.materials[rk] || 0) + rm[rk];
        rewards.materials[rk] = (rewards.materials[rk] || 0) + rm[rk];
      }
      rewards.souls += 30;
    }
    // S 评首达额外奖励（每章一次）
    if (rank === 'S' && !rec.sRewarded) {
      rec.sRewarded = true;
      rewards.souls += 30;
      var matId = (ch.repeatMaterials && Object.keys(ch.repeatMaterials)[0]) || 'ember_crystal';
      var extra = 20;
      p.materials[matId] = (p.materials[matId] || 0) + extra;
      rewards.materials[matId] = (rewards.materials[matId] || 0) + extra;
      rewards.detail.push('S 评级额外奖励');
    }
    if (rewards.souls) p.souls = (p.souls || 0) + rewards.souls;
    if (!rec.bestRank || this._rankValue(rank) > this._rankValue(rec.bestRank)) rec.bestRank = rank;
    rec.playCount = (rec.playCount || 0) + 1;
    p.stats.chaptersCleared = AV.Progression ? AV.Progression.countChaptersCleared(p) : 0;
    // 解锁下一章并推进当前章节
    var order = (AV.CONFIG.chapterOrder || []);
    var idx = order.indexOf(ch.id);
    var nextId = idx >= 0 && idx < order.length - 1 ? order[idx + 1] : null;
    if (nextId) p.activeChapter = nextId;
    if (ch.id === 'ch6') p.allCleared = true;
    this.pendingChapterClear = {
      chapterId: ch.id, name: ch.name, rank: rank, elapsed: elapsed, deaths: deaths, hits: hits,
      first: first, rewards: rewards, nextChapter: nextId,
      allCleared: ch.id === 'ch6'
    };
    this.state = 'playing';
    this.paused = true;
    this.bossActive = false;
    this.player.invuln = Math.max(this.player.invuln, 1.2);
    this.emit('chapter_clear', this.pendingChapterClear);
    this.track('chapter_clear', { chapter: ch.id, rank: rank, elapsed: elapsed, deaths: deaths, hits: hits, first: first });
    this._checkProgress();
    this.saveProgress('chapter_clear');
    return this.pendingChapterClear;
  };

  Game.prototype._rankValue = function (r) { return r === 'S' ? 3 : (r === 'A' ? 2 : (r === 'B' ? 1 : 0)); };

  Game.prototype.continueJourneyFromChapterClear = function () {
    var clear = this.pendingChapterClear;
    this.pendingChapterClear = null;
    if (!clear) return false;
    this.paused = false;
    if (clear.nextChapter) {
      this.loadChapter(clear.nextChapter, { checkpointIndex: 0 });
      return true;
    }
    return false;
  };

  Game.prototype.returnToCamp = function () {
    this.pendingChapterClear = null;
    this.paused = true;
    this.state = 'playing';
    this.emit('chapter_camp', {});
    return true;
  };

  Game.prototype.handleBossDefeated = function (boss) {
    this.bossActive = false;
    if (this.activeBoss === boss) this.activeBoss = null;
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
    this.progress.bossDefeated = true;
    if (this.progress.chapters && this.progress.chapters.ch6) this.progress.chapters.ch6.bossDefeated = true;
    this.saveProgress('boss_defeat');
    if (this.chapterId === 'ch6') {
      var self = this;
      this.pendingVictory = true;
      this.finishChapter('boss');
    }
  };

  /* ---------- 受击/格挡反馈 ---------- */
  Game.prototype.aegisBurst = function (pl, radius, damage, poise, knockback, opts) {
    opts = opts || {};
    if (!pl || !this.state || this.state !== 'playing') return { hits: [] };
    var res = this.resolvePlayerMelee({
      source: 'aegis', shape: 'aoe', centerX: pl.x, radius: radius || 70,
      baseDamage: damage || 14, poise: poise || 0, knockback: knockback || 0,
      hitstop: opts.final ? 90 : 50, shake: opts.final ? 0.5 : 0.3,
      critChance: 0, critMul: 1, isSkill: true, noCombo: true
    });
    if (this.fx) {
      this.fx.spawnShockwave(pl.x, pl.y - 20, { radius: radius || 70, life: 0.32, color: '#ffd166', width: 3, flattened: 0.7 });
      this.fx.spawnEmbers(pl.x, pl.y - 24, 12, { colors: ['#ffd166', '#fff3c4', '#ff8a3d'], spread: 34, rise: 24, life: 0.5, size: 2 });
    }
    this.sfx('explosion');
    this.shake(0.3);
    return res;
  };

  Game.prototype.registerPlayerHurt = function (x, y, dmg) {
    this.progress.stats.hitsTaken = (this.progress.stats.hitsTaken || 0) + 1;
    if (this.chapterRun) this.chapterRun.hits = (this.chapterRun.hits || 0) + 1;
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
      this.fx.spawnText(enemy.x, enemy.getCenterY() - 42, '破防', { color: '#fff3c4', scale: 1, life: 0.8, vy: -26 });
      if (this.fx.spawnBreakBurst) this.fx.spawnBreakBurst(enemy.x, enemy.getCenterY());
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
    var stats = this.progress.stats;
    stats.deaths = (stats.deaths || 0) + 1;
    if (this.chapterRun) this.chapterRun.deaths = (this.chapterRun.deaths || 0) + 1;
    this.ads.deathsThisJourney = (this.ads.deathsThisJourney || 0) + 1;
    var deathsJourney = this.ads.deathsThisJourney;
    var rekindleCfg = AV.CONFIG.ads.rekindle || { afterDeaths: 3 };
    var rekindle = deathsJourney >= (rekindleCfg.afterDeaths || 3);
    this.combo.count = 0;
    this.combo.timer = 0;
    this.combo.window = AV.CONFIG.player.combo.window;
    if (this.player) { this.player.burstTimer = 0; this.player.aegis = null; }
    var deathX = clamp(this.player.x, 28, this.world.width - 28);
    var carried = this.progress.souls || 0;
    var oldCorpse = this.progress.corpse ? { x: this.progress.corpse.x, souls: this.progress.corpse.souls, zone: this.progress.corpse.zone } : null;
    // 余火堆合并：携带 >0 时新堆 = 携带 + 旧堆；携带 0 时旧堆原地保留
    var newCorpse;
    if (carried > 0) {
      var mergedSouls = carried + (oldCorpse ? oldCorpse.souls : 0);
      newCorpse = { x: deathX, souls: mergedSouls, zone: this.currentZone ? this.currentZone.name : '' };
    } else {
      newCorpse = oldCorpse ? { x: oldCorpse.x, souls: oldCorpse.souls, zone: oldCorpse.zone } : null;
    }
    this.progress.corpse = newCorpse;
    this.progress.souls = 0;
    this.pendingDeath = {
      x: deathX, carriedSouls: carried, oldCorpse: oldCorpse, newCorpse: newCorpse,
      bossActive: this.bossActive, zone: this.currentZone ? this.currentZone.name : '',
      rekindle: rekindle, deathCount: deathsJourney
    };
    this.clearEnemyHazards();
    this.hitstopMs = 0;
    this.slowmo = { t: 0.8, dur: 0.8, scale: 0.25 };
    this.shake(0.8);
    this.flashScreen('#7a1020', 0.5, 0.45);
    this.sfx('death');
    if (this.fx) {
      this.fx.spawnEmbers(deathX, this.world.groundY - 24, 26, { colors: ['#ff7b3a', '#e5484d', '#ffd166'], spread: 34, rise: 60, life: 1.2, size: 2 });
      this.fx.spawnShockwave(deathX, this.world.groundY - 2, { radius: 56, life: 0.6, color: '#b3152b', width: 4, flattened: 0.32 });
    }
    this.track('player_death', {
      bossActive: this.pendingDeath.bossActive, carriedSouls: carried,
      checkpointIndex: this.progress.checkpointIndex, runRevives: this.ads.runRevives || 0,
      deathsThisJourney: deathsJourney, rekindle: rekindle
    });
    this.emit('death', { pendingDeath: this.pendingDeath });
    this.saveProgress('death');
  };

  Game.prototype._aliveCards = function () {
    // 占位：保持结构清晰，无实际操作
  };

  Game.prototype._adContext = function (extra) {
    var pd = this.pendingDeath;
    var ctx = {
      bossActive: extra && extra.bossActive !== undefined ? extra.bossActive : (pd ? !!pd.bossActive : this.bossActive),
      carriedSouls: extra && extra.carriedSouls !== undefined ? extra.carriedSouls : (pd ? pd.carriedSouls : 0),
      deathsThisJourney: this.ads.deathsThisJourney || 0,
      checkpointCycleId: this.progress.checkpointCycleId,
      atAltarPanel: extra && extra.atAltarPanel !== undefined ? extra.atAltarPanel : false
    };
    if (this.sessionStartedAt !== null) ctx.sessionStartedAt = this.sessionStartedAt;
    if (this.consentValue !== undefined) ctx.consent = this.consentValue;
    if (this.hostAvailable !== undefined) ctx.hostAvailable = this.hostAvailable;
    return ctx;
  };
  Game.prototype.getReviveEligibility = function () {
    if (!this.adPolicy || !this.pendingDeath) return { ok: false, reason: 'no_death', remainingMs: 0, message: '当前无法复活' };
    return this.adPolicy.canRequest('revive', this.ads, this._adContext());
  };
  Game.prototype.getDropProtectEligibility = function () {
    if (!this.adPolicy || !this.pendingDeath) return { ok: false, reason: 'no_death', remainingMs: 0, message: '当前无法守护余火' };
    return this.adPolicy.canRequest('drop_protect', this.ads, this._adContext());
  };
  Game.prototype.getBlessingEligibility = function () {
    if (!this.adPolicy) return { ok: false, reason: 'unavailable', remainingMs: 0, message: AV.CONFIG.ads.labels.unavailable };
    return this.adPolicy.canRequest('altar_blessing', this.ads, this._adContext({ atAltarPanel: true }));
  };
  /* 请求广告前调用：校验并立即记录请求时间戳（失败/取消也计入 20s 冷却，但不扣次数/资源） */
  Game.prototype.beginAdRequest = function (placement) {
    if (!this.adPolicy) return { ok: false, reason: 'unavailable', remainingMs: 0, message: AV.CONFIG.ads.labels.unavailable };
    if (placement === 'altar_blessing') {
      var resA = this.adPolicy.beginRequest(placement, this.ads, this._adContext({ atAltarPanel: true }));
      if (resA.ok) {
        this.saveProgress('ad_request');
        this.emit('ads_changed', { placement: placement, phase: 'requested' });
      }
      return resA;
    }
    if (!this.pendingDeath) return { ok: false, reason: 'no_death', remainingMs: 0, message: '当前无法请求广告' };
    var res = this.adPolicy.beginRequest(placement, this.ads, this._adContext());
    if (res.ok) {
      this.saveProgress('ad_request');
      this.emit('ads_changed', { placement: placement, phase: 'requested' });
    }
    return res;
  };

  /* 激励视频完成 → 原地复活 / 余火重燃；Boss 保留血量阶段并停手 1.5s/2.0s；余火堆回滚；不补药瓶 */
  Game.prototype.reviveFromDeath = function () {
    var pd = this.pendingDeath;
    if (!pd || this.state !== 'dead') return false;
    var p = this.player;
    var revCfg = AV.CONFIG.ads.revive;
    var rekCfg = AV.CONFIG.ads.rekindle;
    var rekindle = !!pd.rekindle;
    this.progress.souls = (this.progress.souls || 0) + pd.carriedSouls;
    this.progress.corpse = pd.oldCorpse;
    if (rekindle) this.progress.stats.rekindles = (this.progress.stats.rekindles || 0) + 1;
    this.progress.stats.adRevives = (this.progress.stats.adRevives || 0) + 1;
    if (this.adPolicy) this.adPolicy.applyReviveSuccess(this.ads, { bossActive: !!pd.bossActive, rekindle: rekindle });
    this.pendingDeath = null;
    this._syncPlayerMods(false);
    var invulnMs = rekindle ? rekCfg.invulnMs : revCfg.invulnMs;
    p.reviveAt(pd.x, invulnMs / 1000, { hpRatio: rekindle ? rekCfg.hpRatio : revCfg.hpRatio, full: rekindle });
    p.x = clamp(p.x, this.getPlayerBounds().left, this.getPlayerBounds().right);
    this.state = 'playing';
    this.hitstopMs = 0;
    this.slowmo = rekindle ? { t: 0.7, dur: 0.7, scale: 0.35 } : { t: 0.55, dur: 0.55, scale: 0.4 };
    this.trauma = 0;
    this.zoom = 1;
    this.combo.count = 0;
    this.combo.timer = 0;
    this.flash = null;
    this.clearEnemyHazards();
    var bossIdleMs = rekindle ? (rekCfg.bossIdleMs || 2000) : (revCfg.bossIdleMs || 1500);
    this.enemies.resetAlert(this, { bossIdleMs: bossIdleMs, graceMs: bossIdleMs });
    p.x = clamp(p.x, this.getPlayerBounds().left, this.getPlayerBounds().right);
    this.sfx(rekindle ? 'rekindle' : 'revive');
    this.flashScreen(rekindle ? '#fff3c4' : '#ffd166', rekindle ? 0.75 : 0.55, rekindle ? 0.5 : 0.4);
    this.shake(rekindle ? 0.6 : 0.35);
    this.zoomPulse(rekindle ? 0.06 : 0.04);
    if (this.fx) {
      if (rekindle && this.fx.spawnRebirthNova) this.fx.spawnRebirthNova(p.x, p.y, {});
      else this.fx.spawnReviveBurst(p.x, p.y, {});
      this.fx.spawnPillar(p.x, p.y, { height: 130, width: 30, life: 0.6, colors: ['#fff3c4', '#ffd166', '#ff8a3d'] });
      this.fx.spawnShockwave(p.x, p.y - 2, { radius: rekindle ? 120 : 74, life: rekindle ? 0.6 : 0.5, color: rekindle ? '#fff3c4' : '#ffd166', width: rekindle ? 4 : 3, flattened: 0.32 });
      this.fx.spawnText(p.x, p.y - 60, rekindle ? '余火重燃' : 'REVIVE', { color: '#ffd166', scale: 1, life: 0.95, vy: -24 });
    }
    this.track('revive_success', {
      bossActive: !!pd.bossActive, hp: p.hp, maxHp: p.maxHp, carriedSouls: pd.carriedSouls,
      runRevives: this.ads.runRevives, deathsThisJourney: this.ads.deathsThisJourney, rekindle: rekindle
    });
    if (rekindle) this.track('rekindle_success', { bossActive: !!pd.bossActive, deathsThisJourney: this.ads.deathsThisJourney });
    this.emit('revived', { pendingDeath: pd, bossActive: !!pd.bossActive, rekindle: rekindle });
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
    this.ads.bossRekindleUsed = 0;
    // 放弃回祭坛：临时祝祷增益消失，但本周期已用标记保留到下次休息
    this.blessing = { active: false, cycleId: this.progress.checkpointCycleId };
    this.save.blessing = this.blessing;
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
    this.ads.bossReviveUsed = 0;
    this.ads.bossRekindleUsed = 0;
    // 守护余火返回祭坛不视为休息/放弃：祭坛祝祷增益保留到下次休息或放弃回祭坛（PRD §5.2）
    this.track('drop_protect_success', { souls: protectedSouls, bossActive: !!pd.bossActive });
    this.track('checkpoint_return', { reason: 'drop_protect', afterDeath: true, carriedSouls: protectedSouls, bossActive: !!pd.bossActive });
    this._placeAtCheckpoint(this.progress.checkpointIndex, { invuln: 0.8 });
    this.emit('drop_protected', { souls: protectedSouls });
    this.emit('checkpoint_returned', { reason: 'drop_protect' });
    this.saveProgress('drop_protect');
    return true;
  };

  /* ---------- Boss 战 ---------- */
  Game.prototype.getActiveBoss = function () {
    if (this.activeBoss && !this.activeBoss.dead) return this.activeBoss;
    return this.enemies ? this.enemies.getBoss() : null;
  };

  Game.prototype._checkBossTrigger = function () {
    if (this.bossActive || !this.player) return;
    var boss = this.enemies.getBoss();
    if (boss && !boss.dead && !this.progress.bossDefeated) {
      var arena = this.world.bossArena;
      if (this.player.x >= arena.trigger) { this.startBossEncounter(boss); return; }
    }
    var mb = this.enemies.getMidBoss ? this.enemies.getMidBoss() : null;
    if (mb && !mb.dead && !mb.encounterActive) {
      var mbArena = mb.def.arena || this.world.bossArena;
      if (this.player.x >= (mbArena.trigger || mbArena.left + 8)) this.startBossEncounter(mb);
    }
  };

  Game.prototype.startBossEncounter = function (target) {
    var boss = target || this.enemies.getBoss();
    if (!boss || boss.dead) return;
    var arena = boss.def.arena || this.world.bossArena;
    this.activeBoss = boss;
    this.bossActive = true;
    this.bossParryCount = 0;
    this.ads.bossReviveUsed = 0;
    this.ads.bossRekindleUsed = 0;
    this.ads.bossFightId = (this.ads.bossFightId || 0) + 1;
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
    var boss = this.getActiveBoss();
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
    // 新手燃火计划：达成即自动发放一次（纯游戏内资源）
    if (AV.Activities) {
      try {
        var metrics = AV.Progression.buildMetrics(this.progress, { bossParryCount: this.bossParryCount });
        var novice = AV.Activities.checkNovice(this.progress, metrics);
        if (novice && novice.length) {
          res.newNovice = novice;
          for (var ni = 0; ni < novice.length; ni++) this.track('novice_reward', { id: novice[ni].id });
        }
      } catch (e) { /* ignore */ }
    }
    var hasAny = res.newSkills.length || res.newPassives.length || res.newAchievements.length || res.newMilestones.length || res.newChallenges.length || (res.newWeapons && res.newWeapons.length) || (res.newSkins && res.newSkins.length) || (res.newFxSkins && res.newFxSkins.length) || (res.newNovice && res.newNovice.length);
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
    if (this.trial && this.trialMods && this.trialMods.timerSec > 0) {
      this.trialTimer = Math.max(0, (this.trialTimer === undefined ? this.trialMods.timerSec : this.trialTimer) - dt);
      if (this.trialTimer <= 0) { this.finishTrialRun(false); return; }
    }
    this._updateWaves();
    this._updateHazards(dt);
    this._checkBossTrigger();
    this._checkChapterClear();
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
    var skinTint = null;
    if (this.progress && this.progress.skins && AV.CONFIG.skins) {
      var sk = AV.CONFIG.skins[this.progress.skins.equipped];
      if (sk && !sk.default) skinTint = (opts.tint === '#66e6ff' || !opts.tint) ? (sk.colors.dodge || sk.colors.afterimage) : sk.colors.afterimage;
    }
    var ghostOpts = { tint: skinTint || opts.tint || '#66e6ff', life: opts.life || 0.22, alpha: opts.alpha || 0.5 };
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
  Game.prototype.spawnWhirlFx = function (x, y, idx, def) {
    if (!this.fx) return;
    var fx = this.fx;
    var color = (def && def.color) || '#ff5a3c';
    if (fx.spawnWheel) fx.spawnWheel(x, y - 24, { radius: def && def.radius || 74, pulseIndex: idx, colors: ['#7a1020', '#b3121f', '#ff5a3c', '#ff8a3d', '#fff8e0'] });
    else fx.spawnSlash(x, y - 24, { style: 'skill_whirl', facing: idx % 2 === 0 ? 1 : -1, radius: (def && def.radius) || 74, color: color });
    fx.spawnShockwave(x, y - 2, { radius: (def && def.radius) || 74, life: 0.28, color: idx === 1 ? '#ff8a3d' : '#ff5a3c', width: 4, flattened: 0.5, fill: 0.1 });
    fx.spawnEmbers(x, y - 20, idx === 1 ? 10 : 6, { colors: ['#fff8e0', '#ffd166', '#ff8a3d', '#ff5a3c'], spread: 44, rise: 40, life: 0.6, size: 2 });
    this.shake(idx === 1 ? 0.5 : 0.42);
    this.zoomPulse(0.03);
  };
  Game.prototype.spawnLanceFx = function (x, y, facing, def) {
    if (!this.fx) return;
    var fx = this.fx;
    var len = (def && def.range) || 180;
    var width = (def && def.width) || 26;
    var originY = y - 24;
    if (fx.spawnBeam) fx.spawnBeam(x, originY, len, facing >= 0 ? 1 : -1, { width: width, life: 0.30, colors: ['#ff8a3d', '#fff0b3', '#ffffff'] });
    else fx.spawnSlash(x, originY, { style: 'skill_lance', facing: facing >= 0 ? 1 : -1, radius: Math.min(130, len * 0.7), color: '#fff0b3', innerColor: '#ffffff' });
    fx.spawnShockwave(x, y - 2, { radius: 26, life: 0.22, color: '#fff0b3', width: 2, flattened: 0.6 });
    fx.spawnEmbers(x + (facing >= 0 ? 8 : -8), originY, 8, { colors: ['#fff0b3', '#ffb347', '#ffffff'], spread: 14, rise: 16, life: 0.4, size: 1 });
    this.shake(0.45);
    this.zoomPulse(0.04);
    this.flashScreen('#fff3c4', 0.16, 0.12);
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
    var boss = (this.bossActive && this.getActiveBoss()) ? this.getActiveBoss() : this.enemies.getBoss();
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
        isBoss: !!e.isBoss, isMidBoss: !!e.isMidBoss, isElite: !!e.isElite, wave: e.wave || 0,
        state: e.state, dead: e.dead, aggro: e.aggro, attack: e.attack ? e.attack.id : null, broken: !!e.broken,
        burn: e.burn ? { remaining: roundRectNum(e.burn.remaining || 0), tickDamage: e.burn.tickDamage || 0 } : null,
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
        counterTimer: roundRectNum(this.player.counterTimer), perfectBuff: roundRectNum(this.player.perfectBuffTimer),
        warmth: roundRectNum(this.player.warmthTimer), warmthCounter: !!this.player.warmthCounterAvailable,
        flasksMax: this.player.maxFlasks, warmthMax: AV.CONFIG.player.emberWarmth.duration,
        comboBonus: this.getComboDamageMul(), blessingBonus: this.getBlessingBonus(),
        burstTimer: roundRectNum(this.player.burstTimer || 0),
        aegis: this.player.aegis ? { remaining: roundRectNum(this.player.aegis.remaining), absorbs: this.player.aegis.absorbs, maxAbsorbs: this.player.aegis.maxAbsorbs } : null,
        cold: roundRectNum(this.player.coldTimer || 0),
        weapon: (this.player.weapon() || {}).id || null,
        weaponLevel: this.player.weaponLevel ? this.player.weaponLevel() : 1,
        skin: (this.player.skinDef() || {}).id || null,
        fxSkin: (this.player.fxSkinDef() || {}).id || null
      },
      bossActive: this.bossActive,
      chapter: this.chapterId ? {
        id: this.chapterId, name: (this.chapterCfg() || {}).name, clearX: this.world.clearX, width: this.world.width,
        arena: this.world.bossArena, groundY: this.world.groundY,
        checkpoints: (this.world.checkpoints || []).map(function (cp) { return { index: cp.index, name: cp.name, x: cp.x, spawnX: cp.spawnX }; })
      } : null,
      trialMods: this.trialMods ? { ids: (this.trialMods.ids || []).slice(), timerSec: this.trialMods.timerSec || 0 } : null,
      boss: boss ? {
        x: roundRectNum(boss.x), hp: Math.round(boss.hp), maxHp: boss.maxHp, dead: boss.dead,
        phase: boss.phase, state: boss.state, alive: this.bossActive, attack: boss.attack ? boss.attack.id : null,
        ai: boss.ai ? { busy: !!boss.ai.getState().busy, busyReason: boss.ai.getState().busyReason, parryPressure: boss.ai.getState().parryPressure, mode: boss.ai.getState().mode } : null,
        attackInfo: attackInfo(boss), poise: roundRectNum(boss.poise), alertCooldown: roundRectNum(boss.alertCooldown), facing: boss.facing
      } : null,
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
        stats: Object.assign({}, this.progress.stats),
        chapters: JSON.parse(JSON.stringify(this.progress.chapters || {})),
        activeChapter: this.progress.activeChapter || 'ch1',
        weapons: JSON.parse(JSON.stringify(this.progress.weapons || {})),
        skins: JSON.parse(JSON.stringify(this.progress.skins || {})),
        fxSkins: JSON.parse(JSON.stringify(this.progress.fxSkins || {})),
        skills: JSON.parse(JSON.stringify(this.progress.skills || {})),
        materials: JSON.parse(JSON.stringify(this.progress.materials || {})),
        signIn: JSON.parse(JSON.stringify(this.progress.signIn || {})),
        trials: JSON.parse(JSON.stringify(this.progress.trials || {})),
        novicePlan: JSON.parse(JSON.stringify(this.progress.novicePlan || {})),
        emberTier: this.progress.emberTier || 0,
        allCleared: !!this.progress.allCleared
      },
      chapterClear: this.pendingChapterClear ? JSON.parse(JSON.stringify(this.pendingChapterClear)) : null,
      ads: Object.assign({}, this.ads),
      pendingDeath: this.pendingDeath ? {
        x: roundRectNum(this.pendingDeath.x), carriedSouls: this.pendingDeath.carriedSouls,
        bossActive: !!this.pendingDeath.bossActive, rekindle: !!this.pendingDeath.rekindle,
        deathCount: this.pendingDeath.deathCount, oldCorpse: this.pendingDeath.oldCorpse ? Object.assign({}, this.pendingDeath.oldCorpse) : null,
        newCorpse: this.pendingDeath.newCorpse ? Object.assign({}, this.pendingDeath.newCorpse) : null
      } : null,
      blessing: { active: this.isBlessingActive(), damageMul: this.getBlessingBonus(), damageTakenMul: this.getBlessingDamageTakenMul() },
      interactTarget: this.interactTarget ? { type: this.interactTarget.type, label: this.interactTarget.label, index: this.interactTarget.index, id: this.interactTarget.id } : null,
      projectiles: this.projectiles.length, delayedAoes: this.delayedAoes.length,
      viewW: this.viewW, camX: roundRectNum(this.camX)
    };
  };

  AV.Game = Game;
  if (typeof module !== 'undefined' && module.exports) module.exports = Game;
})(typeof window !== 'undefined' ? window : globalThis);
