/*!
 * 《余火誓约 EMBER VOW》本地存档模块（v2，兼容 v1 平滑迁移）
 * 导出：AV.defaultSave / AV.normalizeSave / AV.migrateSaveV1 / AV.Storage / AV.ConsentStore
 * 说明：只做本地单槽存档（localStorage 或内存兜底）；consent 独立键 ashen_vow_consent_v1 为权威，save.consent 仅镜像。
 */
(function (global) {
  'use strict';

  var AV = global.AV = global.AV || {};

  var SAVE_VERSION = 2;
  var DEFAULT_SAVE_KEY = 'ashen_vow_save_v1';
  var DEFAULT_CONSENT_KEY = 'ashen_vow_consent_v1';
  var CONSENT_VALUES = { granted: true, declined: true };
  var AD_SIM_MODES = { complete: true, fail: true, cancel: true, unavailable: true };
  var STAT_KEYS = [
    'kills', 'deaths', 'rests', 'parries', 'perfectDodges', 'maxCombo', 'adRevives', 'adDropProtects',
    'adAltarBlessings', 'rekindles', 'executions', 'burnKills',
    'playTimeSec', 'bossAttempts', 'bossDefeats', 'quenchCount', 'totalSoulsEarned', 'flasksUsed', 'hitsTaken'
  ];

  function hasOwn(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
  function isObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function isFiniteNumber(v) { return typeof v === 'number' && isFinite(v); }
  function getConfig() { return isObject(AV.CONFIG) ? AV.CONFIG : {}; }
  function safeNow(now) { return (isFiniteNumber(now) && now >= 0) ? now : 0; }
  function toBool(v, fallback) { return typeof v === 'boolean' ? v : fallback; }
  function toNonNegInt(v, fallback) { if (!isFiniteNumber(v) || v < 0) return fallback; return Math.floor(v); }
  function toNonNegNumber(v, fallback) { if (!isFiniteNumber(v) || v < 0) return fallback; return v; }
  function toConsent(v) { return (typeof v === 'string' && hasOwn(CONSENT_VALUES, v)) ? v : null; }

  function skillMapOf(cfg) { return isObject(cfg.skills) ? cfg.skills : {}; }
  function passiveMapOf(cfg) { return isObject(cfg.passives) ? cfg.passives : {}; }
  function achievementListOf(cfg) { return Array.isArray(cfg.achievements) ? cfg.achievements : []; }
  function loreListOf(cfg) { var w = isObject(cfg.world) ? cfg.world : {}; return Array.isArray(w.lore) ? w.lore : []; }
  function checkpointCountOf(cfg) { var w = isObject(cfg.world) ? cfg.world : {}; return Array.isArray(w.checkpoints) ? w.checkpoints.length : 0; }
  function maxQuenchLevelOf(cfg) { var u = isObject(cfg.upgrade) ? cfg.upgrade : {}; return toNonNegInt(u.maxLevel, 0); }

  function collectValidIds(raw, validMap) {
    var picked = []; var seen = Object.create(null);
    if (!Array.isArray(raw)) return picked;
    for (var i = 0; i < raw.length; i++) {
      var id = raw[i];
      if (typeof id === 'string' && hasOwn(validMap, id) && !seen[id]) { seen[id] = true; picked.push(id); }
    }
    return picked;
  }
  function orderIds(picked, order) {
    var out = []; var seen = Object.create(null); var i;
    if (Array.isArray(order)) {
      for (i = 0; i < order.length; i++) {
        var id = order[i];
        if (typeof id === 'string' && picked.indexOf(id) >= 0 && !seen[id]) { seen[id] = true; out.push(id); }
      }
    }
    for (i = 0; i < picked.length; i++) {
      var pid = picked[i];
      if (!seen[pid]) { seen[pid] = true; out.push(pid); }
    }
    return out;
  }
  function normalizeSkillIds(raw) {
    var cfg = getConfig(); var valid = skillMapOf(cfg);
    var order = Array.isArray(cfg.skillOrder) ? cfg.skillOrder : Object.keys(valid);
    var picked = collectValidIds(raw, valid);
    if (picked.indexOf('ember_slash') < 0 && hasOwn(valid, 'ember_slash')) picked.push('ember_slash');
    var ordered = orderIds(picked, order);
    if (ordered.indexOf('ember_slash') < 0) ordered.unshift('ember_slash');
    return ordered;
  }
  function normalizePassiveIds(raw) {
    var cfg = getConfig(); var valid = passiveMapOf(cfg);
    var order = Array.isArray(cfg.passiveOrder) ? cfg.passiveOrder : Object.keys(valid);
    return orderIds(collectValidIds(raw, valid), order);
  }
  function normalizeLoreIds(raw) {
    var list = loreListOf(getConfig()); var valid = {}; var order = [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (isObject(it) && typeof it.id === 'string' && !hasOwn(valid, it.id)) { valid[it.id] = true; order.push(it.id); }
    }
    return orderIds(collectValidIds(raw, valid), order);
  }
  function normalizeAchievements(raw) {
    var out = {};
    if (!isObject(raw)) return out;
    var list = achievementListOf(getConfig());
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (!isObject(a) || typeof a.id !== 'string') continue;
      if (hasOwn(raw, a.id) && raw[a.id]) out[a.id] = true;
    }
    return out;
  }
  function normalizeMilestones(raw) {
    var cfg = getConfig(); var out = { awaken: true }; var order = []; var k;
    if (isObject(cfg.milestones)) for (k in cfg.milestones) if (hasOwn(cfg.milestones, k)) order.push(k);
    if (isObject(cfg.bossChallenge) && typeof cfg.bossChallenge.id === 'string') order.push(cfg.bossChallenge.id);
    var list = achievementListOf(cfg);
    for (var i = 0; i < list.length; i++) if (isObject(list[i]) && typeof list[i].id === 'string') order.push(list[i].id);
    if (isObject(raw)) {
      for (var j = 0; j < order.length; j++) {
        var id = order[j];
        if (id !== 'awaken' && hasOwn(raw, id) && raw[id]) out[id] = true;
      }
    }
    out.awaken = true;
    return out;
  }

  function defaultStats() {
    return {
      kills: 0, deaths: 0, rests: 0, parries: 0, perfectDodges: 0, maxCombo: 0,
      adRevives: 0, adDropProtects: 0, adAltarBlessings: 0, rekindles: 0, executions: 0, burnKills: 0,
      playTimeSec: 0, bossAttempts: 0, bossDefeats: 0, quenchCount: 0, totalSoulsEarned: 0, flasksUsed: 0, hitsTaken: 0
    };
  }
  function defaultProgress() {
    return {
      started: false, tutorialSeen: false,
      checkpointIndex: 0, checkpointCycleId: 1,
      bossDefeated: false, ngPlus: 0, eliteDefeated: false,
      souls: 0, quenchLevel: 0,
      unlockedSkills: ['ember_slash'], unlockedPassives: [],
      achievements: {}, milestones: { awaken: true }, lore: [], corpse: null,
      stats: defaultStats()
    };
  }
  function defaultAds() {
    return {
      firstLaunchAt: 0,
      lastRequestAt: 0,
      runRevives: 0,
      bossReviveUsed: 0,
      bossRekindleUsed: 0,
      runDropProtects: 0,
      checkpointBlessingUsed: 0,
      deathsThisJourney: 0,
      bossFightId: 0,
      /* 旧 v1 字段：保留清洗兼容，但不再参与新判定 */
      checkpointCycleRevives: 0,
      bossReviveUsedLegacy: 0
    };
  }
  function defaultBlessing() {
    return { active: false, cycleId: 0 };
  }
  function defaultSettings() {
    return { sound: true, haptics: true, adSimMode: 'complete', asylum: false };
  }
  function defaultMeta() { return { sessions: 0, lastSessionAt: 0 }; }

  function normalizeStats(raw) {
    var src = isObject(raw) ? raw : null; var out = {};
    for (var i = 0; i < STAT_KEYS.length; i++) {
      var key = STAT_KEYS[i];
      out[key] = (src && hasOwn(src, key)) ? toNonNegInt(src[key], 0) : 0;
    }
    return out;
  }
  function normalizeCorpse(raw) {
    if (!isObject(raw)) return null;
    if (!isFiniteNumber(raw.x)) return null;
    if (!isFiniteNumber(raw.souls) || raw.souls <= 0) return null;
    var soulsInt = Math.floor(raw.souls);
    if (soulsInt <= 0) return null;
    if (typeof raw.zone !== 'string') return null;
    return { x: raw.x, souls: soulsInt, zone: raw.zone };
  }
  function normalizeProgress(raw) {
    var cfg = getConfig(); var src = isObject(raw) ? raw : {};
    var cpCount = checkpointCountOf(cfg);
    var cpIndex = toNonNegInt(src.checkpointIndex, 0);
    if (cpCount > 0 && cpIndex > cpCount - 1) cpIndex = cpCount - 1;
    if (cpCount === 0) cpIndex = 0;
    var cycleId = toNonNegInt(src.checkpointCycleId, 1);
    if (cycleId < 1) cycleId = 1;
    var maxLevel = maxQuenchLevelOf(cfg);
    var quench = toNonNegInt(src.quenchLevel, 0);
    if (quench > maxLevel) quench = maxLevel;
    return {
      started: toBool(src.started, false),
      tutorialSeen: toBool(src.tutorialSeen, false),
      checkpointIndex: cpIndex,
      checkpointCycleId: cycleId,
      bossDefeated: toBool(src.bossDefeated, false),
      ngPlus: toNonNegInt(src.ngPlus, 0),
      eliteDefeated: toBool(src.eliteDefeated, false),
      souls: toNonNegInt(src.souls, 0),
      quenchLevel: quench,
      unlockedSkills: normalizeSkillIds(src.unlockedSkills),
      unlockedPassives: normalizePassiveIds(src.unlockedPassives),
      achievements: normalizeAchievements(src.achievements),
      milestones: normalizeMilestones(src.milestones),
      lore: normalizeLoreIds(src.lore),
      corpse: normalizeCorpse(src.corpse),
      stats: normalizeStats(src.stats)
    };
  }
  function normalizeAds(raw) {
    var src = isObject(raw) ? raw : {};
    var legacyBoss = toNonNegInt(src.bossReviveUsed, 0);
    return {
      firstLaunchAt: toNonNegNumber(src.firstLaunchAt, 0),
      lastRequestAt: toNonNegNumber(src.lastRequestAt, 0),
      runRevives: toNonNegInt(src.runRevives, 0),
      bossReviveUsed: toNonNegInt(legacyBoss, 0),
      bossRekindleUsed: toNonNegInt(src.bossRekindleUsed, 0),
      runDropProtects: toNonNegInt(src.runDropProtects, 0),
      checkpointBlessingUsed: toNonNegInt(src.checkpointBlessingUsed, 0),
      deathsThisJourney: toNonNegInt(src.deathsThisJourney, 0),
      bossFightId: toNonNegInt(src.bossFightId, 0),
      checkpointCycleRevives: toNonNegInt(src.checkpointCycleRevives, 0),
      bossReviveUsedLegacy: legacyBoss >= 1 ? 1 : 0
    };
  }
  function normalizeBlessing(raw) {
    var src = isObject(raw) ? raw : {};
    return { active: toBool(src.active, false), cycleId: toNonNegInt(src.cycleId, 0) };
  }
  function normalizeSettings(raw) {
    var src = isObject(raw) ? raw : {};
    var mode = (typeof src.adSimMode === 'string' && hasOwn(AD_SIM_MODES, src.adSimMode)) ? src.adSimMode : 'complete';
    return {
      sound: toBool(src.sound, true),
      haptics: toBool(src.haptics, true),
      adSimMode: mode,
      asylum: toBool(src.asylum, false)
    };
  }
  function normalizeMeta(raw) {
    var src = isObject(raw) ? raw : {};
    return { sessions: toNonNegInt(src.sessions, 0), lastSessionAt: toNonNegNumber(src.lastSessionAt, 0) };
  }

  function defaultSave(now) {
    var t = safeNow(now);
    return {
      version: SAVE_VERSION, createdAt: t, updatedAt: t,
      consent: null,
      progress: defaultProgress(),
      ads: defaultAds(),
      blessing: defaultBlessing(),
      settings: defaultSettings(),
      meta: defaultMeta()
    };
  }

  /* 旧 v1 存档 → v2 兼容迁移（纯函数，不修改入参） */
  function migrateSaveV1(raw) {
    if (!isObject(raw)) return defaultSave(0);
    var adsIn = isObject(raw.ads) ? raw.ads : {};
    /* v1 只有 lastRequestAt/runRevives/checkpointCycleRevives/bossReviveUsed(0|1) */
    var ads = {
      firstLaunchAt: toNonNegNumber(adsIn.firstLaunchAt, 0),
      lastRequestAt: toNonNegNumber(adsIn.lastRequestAt, 0),
      runRevives: toNonNegInt(adsIn.runRevives, 0),
      bossReviveUsed: Math.min(toNonNegInt(adsIn.bossReviveUsed, 0), 2),
      bossRekindleUsed: toNonNegInt(adsIn.bossRekindleUsed, 0),
      runDropProtects: toNonNegInt(adsIn.runDropProtects, 0),
      checkpointBlessingUsed: toNonNegInt(adsIn.checkpointBlessingUsed, 0),
      deathsThisJourney: toNonNegInt(adsIn.deathsThisJourney, 0),
      bossFightId: toNonNegInt(adsIn.bossFightId, 0),
      checkpointCycleRevives: toNonNegInt(adsIn.checkpointCycleRevives, 0),
      bossReviveUsedLegacy: toNonNegInt(adsIn.bossReviveUsed, 0)
    };
    return {
      version: SAVE_VERSION,
      createdAt: toNonNegNumber(raw.createdAt, 0),
      updatedAt: toNonNegNumber(raw.updatedAt, 0),
      consent: toConsent(raw.consent),
      progress: normalizeProgress(raw.progress),
      ads: ads,
      blessing: normalizeBlessing(raw.blessing),
      settings: normalizeSettings(raw.settings),
      meta: normalizeMeta(raw.meta)
    };
  }

  function normalizeSave(raw, now) {
    var t = safeNow(now);
    if (!isObject(raw)) return defaultSave(t);
    try {
      var version = toNonNegInt(raw.version, 1);
      if (version < 2) {
        var migrated = migrateSaveV1(raw);
        migrated.createdAt = migrated.createdAt || t;
        migrated.updatedAt = migrated.updatedAt || t;
        return migrated;
      }
      return {
        version: SAVE_VERSION,
        createdAt: toNonNegNumber(raw.createdAt, t),
        updatedAt: toNonNegNumber(raw.updatedAt, t),
        consent: toConsent(raw.consent),
        progress: normalizeProgress(raw.progress),
        ads: normalizeAds(raw.ads),
        blessing: normalizeBlessing(raw.blessing),
        settings: normalizeSettings(raw.settings),
        meta: normalizeMeta(raw.meta)
      };
    } catch (e) {
      return defaultSave(t);
    }
  }

  /* ---------- 适配器 ---------- */
  function createMemoryAdapter() {
    var store = Object.create(null);
    return {
      name: 'memory',
      getItem: function (k) { return hasOwn(store, k) ? store[k] : null; },
      setItem: function (k, v) { store[String(k)] = String(v); },
      removeItem: function (k) { delete store[String(k)]; }
    };
  }
  function isValidAdapter(a) { return !!a && typeof a.getItem === 'function' && typeof a.setItem === 'function' && typeof a.removeItem === 'function'; }
  function getGlobalLocalStorage() {
    try { var ls = global.localStorage; return isValidAdapter(ls) ? ls : null; } catch (e) { return null; }
  }
  function probeAdapter(ls, key) {
    if (!ls) return false;
    var pk = String(key || DEFAULT_SAVE_KEY) + '__av_probe__';
    try { ls.setItem(pk, '1'); var ok = ls.getItem(pk) === '1'; ls.removeItem(pk); return ok; } catch (e) {
      try { ls.removeItem(pk); } catch (e2) {}
      return false;
    }
  }

  function Storage(opts) {
    if (!(this instanceof Storage)) return new Storage(opts);
    opts = isObject(opts) ? opts : {};
    var cfg = getConfig();
    this.key = (typeof opts.key === 'string' && opts.key) ? opts.key
      : ((typeof cfg.saveKey === 'string' && cfg.saveKey) ? cfg.saveKey : DEFAULT_SAVE_KEY);
    this.now = typeof opts.now === 'function' ? opts.now : function () { return Date.now(); };
    this.lastError = null; this._adapter = null; this._adapterName = 'memory'; this._available = false;
    if (opts.adapter !== undefined && opts.adapter !== null) {
      if (isValidAdapter(opts.adapter)) {
        this._adapter = opts.adapter;
        var realInjected = getGlobalLocalStorage();
        if (realInjected && opts.adapter === realInjected && probeAdapter(realInjected, this.key)) {
          this._adapterName = 'localStorage'; this._available = true;
        } else { this._adapterName = 'memory'; this._available = false; }
      } else {
        this.lastError = 'unavailable'; this._adapter = createMemoryAdapter();
      }
      return;
    }
    var ls = getGlobalLocalStorage();
    if (ls && probeAdapter(ls, this.key)) { this._adapter = ls; this._adapterName = 'localStorage'; this._available = true; }
    else { this._adapter = createMemoryAdapter(); this._adapterName = 'memory'; this._available = false; }
  }
  Storage.prototype.isAvailable = function () { return this._available === true; };
  Storage.prototype.getAdapterName = function () { return this._adapterName; };
  Storage.prototype.getAdapter = function () { return this._adapter; };
  Storage.prototype.load = function () {
    this.lastError = null; var raw;
    try { raw = this._adapter.getItem(this.key); } catch (e) { this.lastError = 'unavailable'; return null; }
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== 'string') { this.lastError = 'corrupt'; return null; }
    var parsed;
    try { parsed = JSON.parse(raw); } catch (e) { this.lastError = 'corrupt'; return null; }
    if (!isObject(parsed)) { this.lastError = 'corrupt'; return null; }
    var nowVal = 0; try { nowVal = safeNow(this.now()); } catch (e) { nowVal = 0; }
    try { return AV.normalizeSave(parsed, nowVal); } catch (e) { this.lastError = 'corrupt'; return null; }
  };
  Storage.prototype.save = function (save) {
    this.lastError = null; var nowVal, normalized, json;
    try {
      nowVal = safeNow(this.now());
      normalized = AV.normalizeSave(save, nowVal);
      normalized.updatedAt = nowVal;
      if (!normalized.createdAt) normalized.createdAt = nowVal;
      json = JSON.stringify(normalized);
    } catch (e) { this.lastError = 'unavailable'; return false; }
    try { this._adapter.setItem(this.key, json); } catch (e) { this.lastError = 'unavailable'; return false; }
    if (isObject(save)) {
      try { save.updatedAt = normalized.updatedAt; save.createdAt = normalized.createdAt; } catch (e) {}
    }
    return true;
  };
  Storage.prototype.clear = function () {
    this.lastError = null;
    try { this._adapter.removeItem(this.key); } catch (e) { this.lastError = 'unavailable'; return false; }
    return true;
  };
  Storage.prototype.hasSave = function () { return this.load() !== null; };
  Storage.prototype.exportSave = function () {
    var save = this.load(); if (!save) return null;
    try { return JSON.stringify(save); } catch (e) { this.lastError = 'unavailable'; return null; }
  };
  Storage.prototype.importSave = function (str) {
    this.lastError = null; var parsed;
    if (typeof str === 'string') { try { parsed = JSON.parse(str); } catch (e) { this.lastError = 'corrupt'; return null; } }
    else if (isObject(str)) parsed = str;
    else { this.lastError = 'corrupt'; return null; }
    if (!isObject(parsed)) { this.lastError = 'corrupt'; return null; }
    var nowVal = 0; try { nowVal = safeNow(this.now()); } catch (e) { nowVal = 0; }
    var normalized = AV.normalizeSave(parsed, nowVal);
    if (!this.save(normalized)) return null;
    return normalized;
  };

  /* ---------- 独立同意存储：ashen_vow_consent_v1（权威） ---------- */
  function ConsentStore(opts) {
    if (!(this instanceof ConsentStore)) return new ConsentStore(opts);
    opts = isObject(opts) ? opts : {};
    var cfg = getConfig();
    this.key = (typeof opts.key === 'string' && opts.key) ? opts.key
      : ((typeof cfg.consentKey === 'string' && cfg.consentKey) ? cfg.consentKey : DEFAULT_CONSENT_KEY);
    this.lastError = null;
    this._adapter = null; this._available = false;
    if (opts.adapter !== undefined && opts.adapter !== null) {
      if (isValidAdapter(opts.adapter)) { this._adapter = opts.adapter; this._available = true; }
      else { this.lastError = 'unavailable'; this._adapter = createMemoryAdapter(); }
      return;
    }
    var ls = getGlobalLocalStorage();
    if (ls && probeAdapter(ls, this.key)) { this._adapter = ls; this._available = true; }
    else { this._adapter = createMemoryAdapter(); this._available = false; }
  }
  ConsentStore.prototype.get = function () {
    this.lastError = null; var raw;
    try { raw = this._adapter.getItem(this.key); } catch (e) { this.lastError = 'unavailable'; return null; }
    if (!hasOwn(CONSENT_VALUES, raw)) return null;
    return raw;
  };
  ConsentStore.prototype.set = function (value) {
    this.lastError = null;
    if (!hasOwn(CONSENT_VALUES, value)) return false;
    try { this._adapter.setItem(this.key, value); return true; } catch (e) { this.lastError = 'unavailable'; return false; }
  };
  ConsentStore.prototype.clear = function () {
    this.lastError = null;
    try { this._adapter.removeItem(this.key); return true; } catch (e) { this.lastError = 'unavailable'; return false; }
  };
  ConsentStore.prototype.isAvailable = function () { return this._available; };

  AV.SAVE_VERSION = SAVE_VERSION;
  AV.defaultSave = defaultSave;
  AV.normalizeSave = normalizeSave;
  AV.migrateSaveV1 = migrateSaveV1;
  AV.Storage = Storage;
  AV.ConsentStore = ConsentStore;
  AV.CONSENT_VALUES = CONSENT_VALUES;
})(typeof window !== 'undefined' ? window : globalThis);
