/*!
 * 《余火誓约 EMBER VOW》本地存档模块（经典脚本，无 import/export，统一挂载到 globalThis.AV）
 *
 * 导出：
 *   - AV.defaultSave(now)        返回全新默认存档对象（深拷贝，不共享引用）
 *   - AV.normalizeSave(raw, now) 将任意读入对象深度合并并清洗为合法存档（不修改入参、不抛错）
 *   - AV.Storage                 本地存档读写（优先真实 localStorage，不可用时自动内存适配器兜底）
 *
 * 说明：
 *   - 只做本地单槽存档（localStorage 或内存兜底）；无账号、无后端、无云存档，不上传任何数据。
 *   - 存档 key 统一取自 AV.CONFIG.saveKey（默认 ashen_vow_save_v1），存档数据只写入该 key。
 *   - 所有读写均 try/catch；失败通过 lastError 记录并返回 false/null，不向外抛错。
 */
(function (global) {
  'use strict';

  var AV = global.AV = global.AV || {};

  var SAVE_VERSION = 1;
  var DEFAULT_SAVE_KEY = 'ashen_vow_save_v1';
  var CONSENT_VALUES = { granted: true, declined: true };
  var AD_SIM_MODES = { complete: true, fail: true, cancel: true };
  var STAT_KEYS = [
    'kills', 'deaths', 'rests', 'parries', 'perfectDodges', 'maxCombo', 'adRevives', 'adDropProtects',
    'playTimeSec', 'bossAttempts', 'bossDefeats', 'quenchCount', 'totalSoulsEarned', 'flasksUsed', 'hitsTaken'
  ];

  /* ------------------------------------------------------------------ *
   * 基础工具
   * ------------------------------------------------------------------ */
  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function getConfig() {
    return isObject(AV.CONFIG) ? AV.CONFIG : {};
  }

  function safeNow(now) {
    return (isFiniteNumber(now) && now >= 0) ? now : 0;
  }

  function toBool(value, fallback) {
    return typeof value === 'boolean' ? value : fallback;
  }

  function toNonNegInt(value, fallback) {
    if (!isFiniteNumber(value) || value < 0) return fallback;
    return Math.floor(value);
  }

  function toNonNegNumber(value, fallback) {
    if (!isFiniteNumber(value) || value < 0) return fallback;
    return value;
  }

  function toBossReviveFlag(value) {
    if (!isFiniteNumber(value) || value < 0) return 0;
    return Math.floor(value) >= 1 ? 1 : 0;
  }

  /* ------------------------------------------------------------------ *
   * 配置派生信息（统一从 AV.CONFIG 读取，不写死列表）
   * ------------------------------------------------------------------ */
  function skillMapOf(cfg) {
    return isObject(cfg.skills) ? cfg.skills : {};
  }

  function passiveMapOf(cfg) {
    return isObject(cfg.passives) ? cfg.passives : {};
  }

  function achievementListOf(cfg) {
    return Array.isArray(cfg.achievements) ? cfg.achievements : [];
  }

  function loreListOf(cfg) {
    var world = isObject(cfg.world) ? cfg.world : {};
    return Array.isArray(world.lore) ? world.lore : [];
  }

  function checkpointCountOf(cfg) {
    var world = isObject(cfg.world) ? cfg.world : {};
    return Array.isArray(world.checkpoints) ? world.checkpoints.length : 0;
  }

  function maxQuenchLevelOf(cfg) {
    var upgrade = isObject(cfg.upgrade) ? cfg.upgrade : {};
    return toNonNegInt(upgrade.maxLevel, 0);
  }

  /* ------------------------------------------------------------------ *
   * 数组字段清洗
   * ------------------------------------------------------------------ */
  function collectValidIds(raw, validMap) {
    var picked = [];
    var seen = Object.create(null);
    if (!Array.isArray(raw)) return picked;
    for (var i = 0; i < raw.length; i++) {
      var id = raw[i];
      if (typeof id === 'string' && hasOwn(validMap, id) && !seen[id]) {
        seen[id] = true;
        picked.push(id);
      }
    }
    return picked;
  }

  function orderIds(picked, order) {
    var out = [];
    var seen = Object.create(null);
    var i;
    if (Array.isArray(order)) {
      for (i = 0; i < order.length; i++) {
        var id = order[i];
        if (typeof id === 'string' && picked.indexOf(id) >= 0 && !seen[id]) {
          seen[id] = true;
          out.push(id);
        }
      }
    }
    for (i = 0; i < picked.length; i++) {
      var pid = picked[i];
      if (!seen[pid]) {
        seen[pid] = true;
        out.push(pid);
      }
    }
    return out;
  }

  function normalizeSkillIds(raw) {
    var cfg = getConfig();
    var valid = skillMapOf(cfg);
    var order = Array.isArray(cfg.skillOrder) ? cfg.skillOrder : Object.keys(valid);
    var picked = collectValidIds(raw, valid);
    if (picked.indexOf('ember_slash') < 0 && hasOwn(valid, 'ember_slash')) picked.push('ember_slash');
    var ordered = orderIds(picked, order);
    if (ordered.indexOf('ember_slash') < 0) ordered.unshift('ember_slash');
    return ordered;
  }

  function normalizePassiveIds(raw) {
    var cfg = getConfig();
    var valid = passiveMapOf(cfg);
    var order = Array.isArray(cfg.passiveOrder) ? cfg.passiveOrder : Object.keys(valid);
    return orderIds(collectValidIds(raw, valid), order);
  }

  function normalizeLoreIds(raw) {
    var cfg = getConfig();
    var list = loreListOf(cfg);
    var valid = {};
    var order = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (isObject(item) && typeof item.id === 'string' && !hasOwn(valid, item.id)) {
        valid[item.id] = true;
        order.push(item.id);
      }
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
    var cfg = getConfig();
    var out = { awaken: true };
    var order = [];
    var k;
    if (isObject(cfg.milestones)) {
      for (k in cfg.milestones) {
        if (hasOwn(cfg.milestones, k)) order.push(k);
      }
    }
    if (isObject(cfg.bossChallenge) && typeof cfg.bossChallenge.id === 'string') {
      order.push(cfg.bossChallenge.id);
    }
    var list = achievementListOf(cfg);
    for (var i = 0; i < list.length; i++) {
      if (isObject(list[i]) && typeof list[i].id === 'string') order.push(list[i].id);
    }
    if (isObject(raw)) {
      for (var j = 0; j < order.length; j++) {
        var id = order[j];
        if (id !== 'awaken' && hasOwn(raw, id) && raw[id]) out[id] = true;
      }
    }
    // awaken 为初始里程碑，始终视为已达成（不因脏数据被关闭）
    out.awaken = true;
    return out;
  }

  /* ------------------------------------------------------------------ *
   * 各子结构默认值与清洗
   * ------------------------------------------------------------------ */
  function defaultStats() {
    return {
      kills: 0, deaths: 0, rests: 0, parries: 0, perfectDodges: 0, maxCombo: 0,
      adRevives: 0, adDropProtects: 0, playTimeSec: 0, bossAttempts: 0, bossDefeats: 0,
      quenchCount: 0, totalSoulsEarned: 0, flasksUsed: 0, hitsTaken: 0
    };
  }

  function defaultProgress() {
    return {
      started: false,
      tutorialSeen: false,
      checkpointIndex: 0,
      checkpointCycleId: 1,
      bossDefeated: false,
      ngPlus: 0,
      eliteDefeated: false,
      souls: 0,
      quenchLevel: 0,
      unlockedSkills: ['ember_slash'],
      unlockedPassives: [],
      achievements: {},
      milestones: { awaken: true },
      lore: [],
      corpse: null,
      stats: defaultStats()
    };
  }

  function defaultAds() {
    return { lastRequestAt: 0, runRevives: 0, checkpointCycleRevives: 0, bossReviveUsed: 0 };
  }

  function defaultSettings() {
    return { sound: true, haptics: true, adSimMode: 'complete' };
  }

  function defaultMeta() {
    return { sessions: 0, lastSessionAt: 0 };
  }

  function normalizeStats(raw) {
    var src = isObject(raw) ? raw : null;
    var out = {};
    for (var i = 0; i < STAT_KEYS.length; i++) {
      var key = STAT_KEYS[i];
      out[key] = (src && hasOwn(src, key)) ? toNonNegInt(src[key], 0) : 0;
    }
    return out;
  }

  function normalizeCorpse(raw) {
    if (!isObject(raw)) return null;
    var x = raw.x;
    var souls = raw.souls;
    var zone = raw.zone;
    if (!isFiniteNumber(x)) return null;
    if (!isFiniteNumber(souls) || souls <= 0) return null;
    var soulsInt = Math.floor(souls);
    if (soulsInt <= 0) return null;
    // zone 只要求是字符串（主控在极少数无区域场景可能写入空串，不因此丢弃余火堆）
    if (typeof zone !== 'string') return null;
    return { x: x, souls: soulsInt, zone: zone };
  }

  function normalizeProgress(raw) {
    var cfg = getConfig();
    var src = isObject(raw) ? raw : {};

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
    return {
      lastRequestAt: toNonNegNumber(src.lastRequestAt, 0),
      runRevives: toNonNegInt(src.runRevives, 0),
      checkpointCycleRevives: toNonNegInt(src.checkpointCycleRevives, 0),
      bossReviveUsed: toBossReviveFlag(src.bossReviveUsed)
    };
  }

  function normalizeSettings(raw) {
    var src = isObject(raw) ? raw : {};
    var mode = (typeof src.adSimMode === 'string' && hasOwn(AD_SIM_MODES, src.adSimMode)) ? src.adSimMode : 'complete';
    return {
      sound: toBool(src.sound, true),
      haptics: toBool(src.haptics, true),
      adSimMode: mode
    };
  }

  function normalizeMeta(raw) {
    var src = isObject(raw) ? raw : {};
    return {
      sessions: toNonNegInt(src.sessions, 0),
      lastSessionAt: toNonNegNumber(src.lastSessionAt, 0)
    };
  }

  /* ------------------------------------------------------------------ *
   * AV.defaultSave / AV.normalizeSave
   * ------------------------------------------------------------------ */
  function defaultSave(now) {
    var t = safeNow(now);
    return {
      version: SAVE_VERSION,
      createdAt: t,
      updatedAt: t,
      consent: null,
      progress: defaultProgress(),
      ads: defaultAds(),
      settings: defaultSettings(),
      meta: defaultMeta()
    };
  }

  function normalizeSave(raw, now) {
    var t = safeNow(now);
    if (!isObject(raw)) return defaultSave(t);
    try {
      return {
        version: SAVE_VERSION,
        createdAt: toNonNegNumber(raw.createdAt, t),
        updatedAt: toNonNegNumber(raw.updatedAt, t),
        consent: (typeof raw.consent === 'string' && hasOwn(CONSENT_VALUES, raw.consent)) ? raw.consent : null,
        progress: normalizeProgress(raw.progress),
        ads: normalizeAds(raw.ads),
        settings: normalizeSettings(raw.settings),
        meta: normalizeMeta(raw.meta)
      };
    } catch (e) {
      // 极端脏数据（如 Proxy 抛错）也不向外抛错，退回默认存档
      return defaultSave(t);
    }
  }

  /* ------------------------------------------------------------------ *
   * 适配器：内存兜底 + 真实 localStorage 探测
   * ------------------------------------------------------------------ */
  function createMemoryAdapter() {
    var store = Object.create(null);
    return {
      name: 'memory',
      getItem: function (key) { return hasOwn(store, key) ? store[key] : null; },
      setItem: function (key, value) { store[String(key)] = String(value); },
      removeItem: function (key) { delete store[String(key)]; }
    };
  }

  function isValidAdapter(adapter) {
    return !!adapter &&
      typeof adapter.getItem === 'function' &&
      typeof adapter.setItem === 'function' &&
      typeof adapter.removeItem === 'function';
  }

  function getGlobalLocalStorage() {
    try {
      var ls = global.localStorage;
      if (!isValidAdapter(ls)) return null;
      return ls;
    } catch (e) {
      // 部分浏览器隐私模式下访问 window.localStorage 本身会抛 SecurityError
      return null;
    }
  }

  function probeLocalStorage(ls, key) {
    if (!ls) return false;
    var probeKey = String(key || DEFAULT_SAVE_KEY) + '__av_probe__';
    try {
      ls.setItem(probeKey, '1');
      var ok = ls.getItem(probeKey) === '1';
      ls.removeItem(probeKey);
      return ok;
    } catch (e) {
      try { ls.removeItem(probeKey); } catch (e2) { /* 忽略清理失败 */ }
      return false;
    }
  }

  /* ------------------------------------------------------------------ *
   * AV.Storage
   * ------------------------------------------------------------------ */
  function Storage(opts) {
    if (!(this instanceof Storage)) return new Storage(opts);
    opts = isObject(opts) ? opts : {};
    var cfg = getConfig();
    this.key = (typeof opts.key === 'string' && opts.key)
      ? opts.key
      : ((typeof cfg.saveKey === 'string' && cfg.saveKey) ? cfg.saveKey : DEFAULT_SAVE_KEY);
    this.now = typeof opts.now === 'function' ? opts.now : function () { return Date.now(); };
    this.lastError = null;
    this._adapter = null;
    this._adapterName = 'memory';
    this._available = false;

    if (opts.adapter !== undefined && opts.adapter !== null) {
      if (isValidAdapter(opts.adapter)) {
        this._adapter = opts.adapter;
        var realInjected = getGlobalLocalStorage();
        if (realInjected && opts.adapter === realInjected && probeLocalStorage(realInjected, this.key)) {
          this._adapterName = 'localStorage';
          this._available = true;
        } else {
          // 注入的适配器不是真实 localStorage：按内存适配器对待
          this._adapterName = 'memory';
          this._available = false;
        }
      } else {
        // 注入的 adapter 不合法：降级内存适配器并记录错误，不抛错
        this.lastError = 'unavailable';
        this._adapter = createMemoryAdapter();
      }
      return;
    }

    var ls = getGlobalLocalStorage();
    if (ls && probeLocalStorage(ls, this.key)) {
      this._adapter = ls;
      this._adapterName = 'localStorage';
      this._available = true;
    } else {
      this._adapter = createMemoryAdapter();
      this._adapterName = 'memory';
      this._available = false;
    }
  }

  Storage.prototype.isAvailable = function () {
    return this._available === true;
  };

  Storage.prototype.getAdapterName = function () {
    return this._adapterName;
  };

  Storage.prototype.load = function () {
    this.lastError = null;
    var raw;
    try {
      raw = this._adapter.getItem(this.key);
    } catch (e) {
      this.lastError = 'unavailable';
      return null;
    }
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== 'string') {
      this.lastError = 'corrupt';
      return null;
    }
    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      this.lastError = 'corrupt';
      return null;
    }
    if (!isObject(parsed)) {
      this.lastError = 'corrupt';
      return null;
    }
    var nowVal = 0;
    try { nowVal = safeNow(this.now()); } catch (e) { nowVal = 0; }
    try {
      return AV.normalizeSave(parsed, nowVal);
    } catch (e) {
      this.lastError = 'corrupt';
      return null;
    }
  };

  Storage.prototype.save = function (save) {
    this.lastError = null;
    var nowVal;
    var normalized;
    var json;
    try {
      nowVal = safeNow(this.now());
      normalized = AV.normalizeSave(save, nowVal);
      // 每次写入都刷新 updatedAt；createdAt 为 0/缺失时补上当前时间
      normalized.updatedAt = nowVal;
      if (!normalized.createdAt) normalized.createdAt = nowVal;
      json = JSON.stringify(normalized);
    } catch (e) {
      this.lastError = 'unavailable';
      return false;
    }
    try {
      this._adapter.setItem(this.key, json);
    } catch (e) {
      this.lastError = 'unavailable';
      return false;
    }
    // 写入成功后把归一化后的时间戳同步回调用方对象（不替换其引用）
    if (isObject(save)) {
      try {
        save.updatedAt = normalized.updatedAt;
        save.createdAt = normalized.createdAt;
      } catch (e) { /* 冻结对象等只读场景忽略同步失败 */ }
    }
    return true;
  };

  Storage.prototype.clear = function () {
    this.lastError = null;
    try {
      this._adapter.removeItem(this.key);
    } catch (e) {
      this.lastError = 'unavailable';
      return false;
    }
    return true;
  };

  Storage.prototype.hasSave = function () {
    return this.load() !== null;
  };

  /* 可选：导出/导入存档字符串（导入时会 normalize 并写入本地存档） */
  Storage.prototype.exportSave = function () {
    var save = this.load();
    if (!save) return null;
    try {
      return JSON.stringify(save);
    } catch (e) {
      this.lastError = 'unavailable';
      return null;
    }
  };

  Storage.prototype.importSave = function (str) {
    this.lastError = null;
    var parsed;
    if (typeof str === 'string') {
      try {
        parsed = JSON.parse(str);
      } catch (e) {
        this.lastError = 'corrupt';
        return null;
      }
    } else if (isObject(str)) {
      parsed = str;
    } else {
      this.lastError = 'corrupt';
      return null;
    }
    if (!isObject(parsed)) {
      this.lastError = 'corrupt';
      return null;
    }
    var nowVal = 0;
    try { nowVal = safeNow(this.now()); } catch (e) { nowVal = 0; }
    var normalized = AV.normalizeSave(parsed, nowVal);
    if (!this.save(normalized)) return null;
    return normalized;
  };

  AV.defaultSave = defaultSave;
  AV.normalizeSave = normalizeSave;
  AV.Storage = Storage;
})(typeof window !== 'undefined' ? window : globalThis);
