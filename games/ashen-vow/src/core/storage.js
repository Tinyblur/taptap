/*!
 * 《余火誓约 EMBER VOW》本地存档模块（v3，兼容 v1/v2 平滑迁移）
 * 导出：AV.defaultSave / AV.normalizeSave / AV.migrateSaveV1 / AV.migrateSaveV3 / AV.Storage / AV.ConsentStore
 * 说明：只做本地单槽存档（localStorage 或内存兜底）；consent 独立键 ashen_vow_consent_v1 为权威，save.consent 仅镜像。
 */
(function (global) {
  'use strict';

  var AV = global.AV = global.AV || {};

  var SAVE_VERSION = 3;
  var DEFAULT_SAVE_KEY = 'ashen_vow_save_v1';
  var DEFAULT_CONSENT_KEY = 'ashen_vow_consent_v1';
  var CONSENT_VALUES = { granted: true, declined: true };
  var STAT_KEYS = [
    'kills', 'deaths', 'rests', 'parries', 'perfectDodges', 'maxCombo', 'adRevives', 'adDropProtects',
    'adAltarBlessings', 'rekindles', 'executions', 'burnKills',
    'playTimeSec', 'bossAttempts', 'bossDefeats', 'quenchCount', 'totalSoulsEarned', 'flasksUsed', 'hitsTaken',
    'chaptersCleared', 'midBossDefeats', 'trialClears', 'trialAttempts', 'signInTotal', 'weaponUpgrades', 'skillUpgrades'
  ];
  var CHAPTER_IDS = ['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6'];
  var WEAPON_IDS = ['ember_longsword', 'cinder_twins', 'rift_greatsword', 'shadow_katana', 'frost_lance'];
  var SKIN_IDS = ['ember_wanderer', 'ashen_wanderer', 'forge_warden', 'shadow_veil', 'frost_revenant', 'blood_moon_lord'];
  var FX_SKIN_IDS = ['fx_ember_gold', 'fx_blood_moon', 'fx_frost_azure', 'fx_sacred_gold'];
  var MATERIAL_IDS = ['ember_crystal', 'shadow_dust', 'frost_shard', 'skill_shard'];
  var CAMP_TAB_IDS = ['chapters', 'weapons', 'skills', 'appearance', 'activity', 'codex'];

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
      playTimeSec: 0, bossAttempts: 0, bossDefeats: 0, quenchCount: 0, totalSoulsEarned: 0, flasksUsed: 0, hitsTaken: 0,
      chaptersCleared: 0, midBossDefeats: 0, trialClears: 0, trialAttempts: 0, signInTotal: 0, weaponUpgrades: 0, skillUpgrades: 0
    };
  }
  function defaultChapters() {
    var out = {};
    for (var i = 0; i < CHAPTER_IDS.length; i++) {
      out[CHAPTER_IDS[i]] = { cleared: false, bossDefeated: false, bestRank: null, clearedAt: 0, sRewarded: false, playCount: 0 };
    }
    return out;
  }
  function defaultWeapons() { return { owned: ['ember_longsword'], level: { ember_longsword: 1 }, equipped: 'ember_longsword' }; }
  function defaultSkins() { return { owned: ['ember_wanderer'], equipped: 'ember_wanderer' }; }
  function defaultFxSkins() { return { owned: ['fx_ember_gold'], equipped: 'fx_ember_gold' }; }
  function defaultMaterials() { return { ember_crystal: 0, shadow_dust: 0, frost_shard: 0, skill_shard: 0 }; }
  function defaultSignIn() { return { lastDate: '', streak: 0, claimed: [], makeupWeek: '', makeupUsed: 0, totalDays: 0 }; }
  function defaultTrials() { return { date: '', attemptsUsed: 0, clearsToday: 0, lastClearDate: '' }; }
  function defaultProgress() {
    return {
      started: false, tutorialSeen: false,
      checkpointIndex: 0, checkpointCycleId: 1,
      bossDefeated: false, ngPlus: 0, eliteDefeated: false,
      souls: 0, quenchLevel: 0,
      unlockedSkills: ['ember_slash'], unlockedPassives: [],
      achievements: {}, milestones: { awaken: true }, lore: [], corpse: null,
      stats: defaultStats(),
      chapters: defaultChapters(), activeChapter: 'ch1', emberTier: 0, allCleared: false,
      weapons: defaultWeapons(), skins: defaultSkins(), fxSkins: defaultFxSkins(),
      skills: { ember_slash: 1 }, materials: defaultMaterials(),
      signIn: defaultSignIn(), trials: defaultTrials(), novicePlan: { done: {} }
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
    return { sound: true, haptics: true, asylum: false };
  }
  function defaultUi() { return { campSeen: {} }; }
  function normalizeUi(raw) {
    var out = defaultUi();
    if (!isObject(raw) || !isObject(raw.campSeen)) return out;
    for (var i = 0; i < CAMP_TAB_IDS.length; i++) {
      var k = CAMP_TAB_IDS[i];
      var v = raw.campSeen[k];
      if (typeof v === 'string' && v.length <= 120) out.campSeen[k] = v;
    }
    return out;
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
  function normalizeChapterIds(raw) {
    var out = defaultChapters();
    if (!isObject(raw)) return out;
    for (var i = 0; i < CHAPTER_IDS.length; i++) {
      var id = CHAPTER_IDS[i]; var src = isObject(raw[id]) ? raw[id] : null;
      if (!src) continue;
      out[id].cleared = toBool(src.cleared, false);
      out[id].bossDefeated = toBool(src.bossDefeated, false);
      out[id].bestRank = (src.bestRank === 'S' || src.bestRank === 'A' || src.bestRank === 'B') ? src.bestRank : null;
      out[id].clearedAt = toNonNegNumber(src.clearedAt, 0);
      out[id].sRewarded = toBool(src.sRewarded, false);
      out[id].playCount = toNonNegInt(src.playCount, 0);
    }
    return out;
  }
  function normalizeWeapons(raw) {
    var out = defaultWeapons();
    if (!isObject(raw)) return out;
    var owned = [];
    for (var i = 0; i < WEAPON_IDS.length; i++) {
      var id = WEAPON_IDS[i];
      if (Array.isArray(raw.owned) && raw.owned.indexOf(id) >= 0) owned.push(id);
    }
    if (owned.indexOf('ember_longsword') < 0) owned.unshift('ember_longsword');
    out.owned = owned;
    out.level = {};
    for (var j = 0; j < owned.length; j++) {
      var lid = owned[j];
      var lv = (isObject(raw.level) && hasOwn(raw.level, lid)) ? toNonNegInt(raw.level[lid], 1) : 1;
      if (lv < 1) lv = 1; if (lv > 5) lv = 5;
      out.level[lid] = lv;
    }
    out.equipped = (typeof raw.equipped === 'string' && owned.indexOf(raw.equipped) >= 0) ? raw.equipped : 'ember_longsword';
    return out;
  }
  function normalizeLook(raw, ids, defaultId) {
    var out = { owned: [defaultId], equipped: defaultId };
    if (!isObject(raw)) return out;
    var owned = [];
    for (var i = 0; i < ids.length; i++) if (Array.isArray(raw.owned) && raw.owned.indexOf(ids[i]) >= 0) owned.push(ids[i]);
    if (owned.indexOf(defaultId) < 0) owned.unshift(defaultId);
    out.owned = owned;
    out.equipped = (typeof raw.equipped === 'string' && owned.indexOf(raw.equipped) >= 0) ? raw.equipped : defaultId;
    return out;
  }
  function normalizeMaterials(raw) {
    var out = defaultMaterials();
    if (!isObject(raw)) return out;
    for (var i = 0; i < MATERIAL_IDS.length; i++) out[MATERIAL_IDS[i]] = toNonNegInt(raw[MATERIAL_IDS[i]], 0);
    return out;
  }
  function normalizeSkillLevels(raw, unlocked) {
    var cfg = getConfig();
    var valid = skillMapOf(cfg);
    var out = {};
    for (var i = 0; i < unlocked.length; i++) {
      var id = unlocked[i];
      var lv = (isObject(raw) && hasOwn(raw, id)) ? toNonNegInt(raw[id], 1) : 1;
      if (lv < 1) lv = 1;
      var max = (isObject(cfg.skillLevels) && isFiniteNumber(cfg.skillLevels.maxLevel)) ? cfg.skillLevels.maxLevel : 5;
      if (lv > max) lv = max;
      out[id] = lv;
    }
    if (!hasOwn(out, 'ember_slash')) out.ember_slash = 1;
    return out;
  }
  function normalizeSignIn(raw) {
    var out = defaultSignIn();
    if (!isObject(raw)) return out;
    out.lastDate = (typeof raw.lastDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.lastDate)) ? raw.lastDate : '';
    out.streak = Math.min(7, toNonNegInt(raw.streak, 0));
    out.claimed = Array.isArray(raw.claimed) ? raw.claimed.filter(function (d) { return isFiniteNumber(d) && d >= 1 && d <= 7; }).map(function (d) { return Math.floor(d); }) : [];
    out.makeupWeek = (typeof raw.makeupWeek === 'string' && /^\d{4}-W\d{2}$/.test(raw.makeupWeek)) ? raw.makeupWeek : '';
    out.makeupUsed = toNonNegInt(raw.makeupUsed, 0);
    out.totalDays = toNonNegInt(raw.totalDays, 0);
    return out;
  }
  function normalizeTrials(raw) {
    var out = defaultTrials();
    if (!isObject(raw)) return out;
    out.date = (typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date)) ? raw.date : '';
    out.attemptsUsed = toNonNegInt(raw.attemptsUsed, 0);
    out.clearsToday = toNonNegInt(raw.clearsToday, 0);
    out.lastClearDate = (typeof raw.lastClearDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.lastClearDate)) ? raw.lastClearDate : '';
    return out;
  }
  function normalizeNovicePlan(raw) {
    var out = { done: {} };
    if (!isObject(raw) || !isObject(raw.done)) return out;
    var cfg = getConfig(); var goals = (isObject(cfg.activities) && isObject(cfg.activities.novicePlan) && Array.isArray(cfg.activities.novicePlan.goals)) ? cfg.activities.novicePlan.goals : [];
    for (var i = 0; i < goals.length; i++) if (goals[i] && raw.done[goals[i].id]) out.done[goals[i].id] = true;
    return out;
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
      stats: normalizeStats(src.stats),
      chapters: normalizeChapterIds(src.chapters),
      activeChapter: (typeof src.activeChapter === 'string' && CHAPTER_IDS.indexOf(src.activeChapter) >= 0) ? src.activeChapter : 'ch1',
      emberTier: toNonNegInt(src.emberTier, 0) ? 1 : 0,
      allCleared: toBool(src.allCleared, false),
      weapons: normalizeWeapons(src.weapons),
      skins: normalizeLook(src.skins, SKIN_IDS, 'ember_wanderer'),
      fxSkins: normalizeLook(src.fxSkins, FX_SKIN_IDS, 'fx_ember_gold'),
      skills: normalizeSkillLevels(src.skills, normalizeSkillIds(src.unlockedSkills)),
      materials: normalizeMaterials(src.materials),
      signIn: normalizeSignIn(src.signIn),
      trials: normalizeTrials(src.trials),
      novicePlan: normalizeNovicePlan(src.novicePlan)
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
    return {
      sound: toBool(src.sound, true),
      haptics: toBool(src.haptics, true),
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
      meta: defaultMeta(),
      ui: defaultUi()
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
      meta: normalizeMeta(raw.meta),
      ui: normalizeUi(raw.ui)
    };
  }

  /* v1/v2 → v3：保留既有进度，按已通章节补发解锁与折算材料（幂等：仅 version<3 时执行一次） */
  function migrateSaveV3(raw) {
    if (!isObject(raw)) return defaultSave(0);
    var nowVal = toNonNegNumber(raw.updatedAt, 0);
    var base = {
      version: SAVE_VERSION,
      createdAt: toNonNegNumber(raw.createdAt, 0),
      updatedAt: nowVal,
      consent: toConsent(raw.consent),
      progress: normalizeProgress(raw.progress),
      ads: normalizeAds(raw.ads),
      blessing: normalizeBlessing(raw.blessing),
      settings: normalizeSettings(raw.settings),
      meta: normalizeMeta(raw.meta),
      ui: normalizeUi(raw.ui)
    };
    var p = base.progress;
    var oldBoss = p.bossDefeated === true;
    var clearedCount = 0;
    var i;
    if (oldBoss) {
      for (i = 0; i < CHAPTER_IDS.length; i++) {
        p.chapters[CHAPTER_IDS[i]].cleared = true;
        p.chapters[CHAPTER_IDS[i]].bossDefeated = true;
      }
      clearedCount = 6;
    } else {
      if (p.checkpointIndex >= 1) { p.chapters.ch1.cleared = true; clearedCount = 1; }
      if (p.eliteDefeated) { p.chapters.ch2.cleared = true; clearedCount = Math.max(clearedCount, 2); }
    }
    function addOwned(list, id) { if (list.indexOf(id) < 0) list.push(id); }
    function unlockFor(n) {
      if (n >= 1) { addOwned(p.weapons.owned, 'cinder_twins'); p.weapons.level.cinder_twins = p.weapons.level.cinder_twins || 1; }
      if (n >= 2) addOwned(p.skins.owned, 'ashen_wanderer');
      if (n >= 3) {
        addOwned(p.weapons.owned, 'rift_greatsword'); p.weapons.level.rift_greatsword = p.weapons.level.rift_greatsword || 1;
        p.chapters.ch3.bossDefeated = p.chapters.ch3.bossDefeated || oldBoss;
        addOwned(p.skins.owned, 'forge_warden');
        if (p.unlockedSkills.indexOf('flame_wave') < 0) p.unlockedSkills.push('flame_wave');
      }
      if (n >= 4) {
        addOwned(p.weapons.owned, 'shadow_katana'); p.weapons.level.shadow_katana = p.weapons.level.shadow_katana || 1;
        addOwned(p.skins.owned, 'shadow_veil');
        p.chapters.ch4.bossDefeated = p.chapters.ch4.bossDefeated || oldBoss;
      }
      if (n >= 5) {
        addOwned(p.weapons.owned, 'frost_lance'); p.weapons.level.frost_lance = p.weapons.level.frost_lance || 1;
        addOwned(p.skins.owned, 'frost_revenant');
        addOwned(p.fxSkins.owned, 'fx_frost_azure');
        p.chapters.ch5.bossDefeated = p.chapters.ch5.bossDefeated || oldBoss;
        if (p.unlockedSkills.indexOf('ember_aegis') < 0) p.unlockedSkills.push('ember_aegis');
      }
      if (n >= 6) addOwned(p.fxSkins.owned, 'fx_sacred_gold');
    }
    unlockFor(clearedCount);
    if (p.unlockedSkills.indexOf('finale') >= 0) p.materials.skill_shard += 20;
    if (clearedCount > 0) {
      p.materials.ember_crystal += 30 * Math.min(clearedCount, 3);
      p.materials.shadow_dust += 40 * Math.max(0, Math.min(clearedCount - 3, 1));
      p.materials.frost_shard += 40 * Math.max(0, clearedCount - 4);
      p.materials.skill_shard += 5 * clearedCount;
    }
    p.stats.chaptersCleared = clearedCount;
    p.allCleared = clearedCount >= 6;
    p.activeChapter = clearedCount >= 6 ? 'ch6' : ('ch' + Math.min(6, clearedCount + 1));
    return base;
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
        return migrateSaveV3(migrated);
      }
      if (version < 3) {
        var migrated3 = migrateSaveV3(raw);
        migrated3.createdAt = migrated3.createdAt || t;
        migrated3.updatedAt = migrated3.updatedAt || t;
        return migrated3;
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
        meta: normalizeMeta(raw.meta),
        ui: normalizeUi(raw.ui)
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
  AV.migrateSaveV3 = migrateSaveV3;
  AV.Storage = Storage;
  AV.ConsentStore = ConsentStore;
  AV.CONSENT_VALUES = CONSENT_VALUES;
})(typeof window !== 'undefined' ? window : globalThis);
