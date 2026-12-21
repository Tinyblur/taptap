/*!
 * 《余火誓约 EMBER VOW》成长/解锁纯逻辑（经典脚本，无 import/export，统一挂载到 globalThis.AV）
 *
 * 导出 AV.Progression：
 *   - createProgress(overrides)        新的 progress 结构（不共享默认引用）
 *   - buildMetrics(progress, extra)    成就/挑战判定用指标
 *   - refreshUnlocks(progress, extra)  原地刷新解锁（技能/被动/成就/挑战），返回本次新增
 *   - hasSkill / hasPassive
 *   - getStatModifiers(progress)       已解锁被动效果汇总
 *   - quenchInfo / applyQuench         余火淬火（只消耗 progress.souls，不提供任何广告购买或绕过途径）
 *   - listSkills / listPassives / listAchievements
 *   - milestoneSteps                   里程碑步骤完成状态（供 UI 展示）
 *
 * 说明：
 *   - 只做游戏内成长：技能、被动、成就、挑战与淬火；不涉及广告次数/冷却/付费。
 *   - 不触碰 DOM / localStorage，不依赖时间。
 *   - 所有解锁条件读取 AV.CONFIG（单一数据源），不写死文案与数值。
 */
(function (global) {
  'use strict';

  var AV = global.AV = global.AV || {};

  var MOD_KEYS = ['maxHp', 'damageMul', 'parryWindowMul', 'parryStamina', 'parryHeal', 'perfectDodgeRefund'];
  var DANGEROUS_KEYS = Object.create(null);
  DANGEROUS_KEYS['__proto__'] = true;
  DANGEROUS_KEYS['constructor'] = true;
  DANGEROUS_KEYS['prototype'] = true;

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

  function toNonNegInt(value, fallback) {
    if (!isFiniteNumber(value) || value < 0) return fallback;
    return Math.floor(value);
  }

  function toNonNegNumber(value, fallback) {
    if (!isFiniteNumber(value) || value < 0) return fallback;
    return value;
  }

  function config() {
    return isObject(AV.CONFIG) ? AV.CONFIG : {};
  }

  function cloneValue(value) {
    if (Array.isArray(value)) {
      var arr = [];
      for (var i = 0; i < value.length; i++) arr.push(cloneValue(value[i]));
      return arr;
    }
    if (isObject(value)) {
      var out = {};
      for (var k in value) {
        if (hasOwn(value, k) && !hasOwn(DANGEROUS_KEYS, k)) out[k] = cloneValue(value[k]);
      }
      return out;
    }
    return value;
  }

  function orderKeys(map, order) {
    var src = isObject(map) ? map : {};
    var out = [];
    var seen = Object.create(null);
    var i;
    if (Array.isArray(order)) {
      for (i = 0; i < order.length; i++) {
        var id = order[i];
        if (typeof id === 'string' && hasOwn(src, id) && !seen[id]) {
          seen[id] = true;
          out.push(id);
        }
      }
    }
    for (var k in src) {
      if (hasOwn(src, k) && !seen[k]) {
        seen[k] = true;
        out.push(k);
      }
    }
    return out;
  }

  /* ------------------------------------------------------------------ *
   * 1. createProgress
   * ------------------------------------------------------------------ */
  function fallbackDefaultProgress() {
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
      stats: {
        kills: 0, deaths: 0, rests: 0, parries: 0, perfectDodges: 0, maxCombo: 0,
        adRevives: 0, adDropProtects: 0, playTimeSec: 0, bossAttempts: 0, bossDefeats: 0,
        quenchCount: 0, totalSoulsEarned: 0, flasksUsed: 0, hitsTaken: 0
      }
    };
  }

  function freshDefaultProgress() {
    if (typeof AV.defaultSave === 'function') {
      try {
        var save = AV.defaultSave(0);
        if (save && isObject(save.progress)) return save.progress;
      } catch (e) { /* 退回本地默认结构 */ }
    }
    return fallbackDefaultProgress();
  }

  function mergeOverride(base, override) {
    if (!isObject(override)) return base;
    for (var key in override) {
      if (!hasOwn(override, key) || hasOwn(DANGEROUS_KEYS, key)) continue;
      var value = override[key];
      if (isObject(value) && isObject(base[key])) {
        mergeOverride(base[key], value);
      } else {
        base[key] = cloneValue(value);
      }
    }
    return base;
  }

  function createProgress(overrides) {
    var base = freshDefaultProgress();
    mergeOverride(base, overrides);
    // 与存档清洗规则保持一致（校验 id、clamp 数值、确保 ember_slash / awaken）
    if (typeof AV.normalizeSave === 'function') {
      try {
        return AV.normalizeSave({ progress: base }, 0).progress;
      } catch (e) { /* 退回下方最小兜底 */ }
    }
    if (!Array.isArray(base.unlockedSkills)) base.unlockedSkills = [];
    if (base.unlockedSkills.indexOf('ember_slash') < 0) base.unlockedSkills.unshift('ember_slash');
    if (!Array.isArray(base.unlockedPassives)) base.unlockedPassives = [];
    if (!isObject(base.achievements)) base.achievements = {};
    if (!isObject(base.milestones)) base.milestones = {};
    base.milestones.awaken = true;
    if (!Array.isArray(base.lore)) base.lore = [];
    return base;
  }

  /* ------------------------------------------------------------------ *
   * 2. buildMetrics
   * ------------------------------------------------------------------ */
  function buildMetrics(progress, extra) {
    var p = isObject(progress) ? progress : {};
    var stats = isObject(p.stats) ? p.stats : {};
    var ex = isObject(extra) ? extra : {};
    return {
      kills: toNonNegInt(stats.kills, 0),
      rests: toNonNegInt(stats.rests, 0),
      perfectDodges: toNonNegInt(stats.perfectDodges, 0),
      maxCombo: toNonNegInt(stats.maxCombo, 0),
      parries: toNonNegInt(stats.parries, 0),
      eliteDefeated: p.eliteDefeated === true ? 1 : 0,
      bossDefeated: p.bossDefeated === true ? 1 : 0,
      loreCount: Array.isArray(p.lore) ? p.lore.length : 0,
      quenchLevel: toNonNegInt(p.quenchLevel, 0),
      bossParryCount: toNonNegInt(ex.bossParryCount, 0)
    };
  }

  /* ------------------------------------------------------------------ *
   * 3. refreshUnlocks
   * ------------------------------------------------------------------ */
  function positiveTarget(value) {
    return (isFiniteNumber(value) && value > 0) ? value : null;
  }

  function challengeTarget(challenge) {
    if (!isObject(challenge)) return null;
    return positiveTarget(challenge.target);
  }

  function conditionMet(unlock, progress, metrics, challenge) {
    if (!isObject(unlock)) return false;
    switch (unlock.type) {
      case 'initial':
        return true;
      case 'elite':
        return progress.eliteDefeated === true;
      case 'boss':
        return progress.bossDefeated === true;
      case 'achievement':
        return typeof unlock.id === 'string' && progress.achievements[unlock.id] === true;
      case 'challenge':
        if (typeof unlock.id !== 'string') return false;
        if (progress.milestones[unlock.id] === true) return true;
        if (!challenge || challenge.id !== unlock.id) return false;
        var target = challengeTarget(challenge);
        if (target === null) return false;
        var key = typeof challenge.metric === 'string' ? challenge.metric : 'bossParryCount';
        return toNonNegInt(metrics[key], 0) >= target;
      default:
        return false;
    }
  }

  function refreshUnlocks(progress, extra) {
    var result = { newSkills: [], newPassives: [], newAchievements: [], newMilestones: [], newChallenges: [] };
    if (!isObject(progress)) return result;

    var cfg = config();
    var ex = isObject(extra) ? extra : {};

    // 就地补齐容器，避免调用方传入半成品 progress 时抛错
    if (!Array.isArray(progress.unlockedSkills)) progress.unlockedSkills = [];
    if (!Array.isArray(progress.unlockedPassives)) progress.unlockedPassives = [];
    if (!isObject(progress.achievements)) progress.achievements = {};
    if (!isObject(progress.milestones)) progress.milestones = {};
    if (!Array.isArray(progress.lore)) progress.lore = [];
    if (!isObject(progress.stats)) progress.stats = {};
    if (typeof progress.eliteDefeated !== 'boolean') progress.eliteDefeated = false;
    if (typeof progress.bossDefeated !== 'boolean') progress.bossDefeated = false;
    if (!isFiniteNumber(progress.quenchLevel) || progress.quenchLevel < 0) progress.quenchLevel = 0;

    /* 里程碑 awaken：缺失则补上（初始已解锁，不算“新获得”以外的情况时仍如实上报） */
    if (progress.milestones.awaken !== true) {
      progress.milestones.awaken = true;
      result.newMilestones.push('awaken');
    }

    /* ember_slash 必须始终在 unlockedSkills 中 */
    if (progress.unlockedSkills.indexOf('ember_slash') < 0) {
      progress.unlockedSkills.push('ember_slash');
      result.newSkills.push('ember_slash');
    }

    var metrics = buildMetrics(progress, ex);

    /* 成就：按 CONFIG.achievements 定义顺序，未解锁且 metric >= target */
    var achievements = Array.isArray(cfg.achievements) ? cfg.achievements : [];
    for (var i = 0; i < achievements.length; i++) {
      var ach = achievements[i];
      if (!isObject(ach) || typeof ach.id !== 'string') continue;
      if (progress.achievements[ach.id] === true) continue;
      var target = positiveTarget(ach.target);
      if (target === null) continue;
      var metricKey = typeof ach.metric === 'string' ? ach.metric : '';
      if (!metricKey) continue;
      var value = toNonNegInt(metrics[metricKey], 0);
      if (value >= target) {
        progress.achievements[ach.id] = true;
        result.newAchievements.push(ach.id);
      }
    }

    /* 挑战 boss_parry_2：单场 Boss 战弹反计数达到 target 才达成（普通弹反不计） */
    var challenge = isObject(cfg.bossChallenge) ? cfg.bossChallenge : null;
    if (challenge && typeof challenge.id === 'string' && progress.milestones[challenge.id] !== true) {
      var cTarget = challengeTarget(challenge);
      if (cTarget !== null) {
        var cKey = typeof challenge.metric === 'string' ? challenge.metric : 'bossParryCount';
        if (toNonNegInt(metrics[cKey], 0) >= cTarget) {
          progress.milestones[challenge.id] = true;
          result.newChallenges.push(challenge.id);
        }
      }
    }

    /* 技能：按 CONFIG.skillOrder 定义顺序 */
    var skillMap = isObject(cfg.skills) ? cfg.skills : {};
    var skillIds = orderKeys(skillMap, cfg.skillOrder);
    for (var s = 0; s < skillIds.length; s++) {
      var sid = skillIds[s];
      if (progress.unlockedSkills.indexOf(sid) >= 0) continue;
      if (!isObject(skillMap[sid])) continue;
      if (conditionMet(skillMap[sid].unlock, progress, metrics, challenge)) {
        progress.unlockedSkills.push(sid);
        result.newSkills.push(sid);
      }
    }

    /* 被动：按 CONFIG.passiveOrder 定义顺序 */
    var passiveMap = isObject(cfg.passives) ? cfg.passives : {};
    var passiveIds = orderKeys(passiveMap, cfg.passiveOrder);
    for (var p = 0; p < passiveIds.length; p++) {
      var pid = passiveIds[p];
      if (progress.unlockedPassives.indexOf(pid) >= 0) continue;
      if (!isObject(passiveMap[pid])) continue;
      if (conditionMet(passiveMap[pid].unlock, progress, metrics, challenge)) {
        progress.unlockedPassives.push(pid);
        result.newPassives.push(pid);
      }
    }

    return result;
  }

  /* ------------------------------------------------------------------ *
   * 4. hasSkill / hasPassive
   * ------------------------------------------------------------------ */
  function hasSkill(progress, id) {
    return !!(isObject(progress) && Array.isArray(progress.unlockedSkills) && progress.unlockedSkills.indexOf(id) >= 0);
  }

  function hasPassive(progress, id) {
    return !!(isObject(progress) && Array.isArray(progress.unlockedPassives) && progress.unlockedPassives.indexOf(id) >= 0);
  }

  /* ------------------------------------------------------------------ *
   * 5. getStatModifiers
   * ------------------------------------------------------------------ */
  function emptyModifiers() {
    return { maxHp: 0, damageMul: 0, parryWindowMul: 0, parryStamina: 0, parryHeal: 0, perfectDodgeRefund: 0 };
  }

  function getStatModifiers(progress) {
    var mods = emptyModifiers();
    var cfg = config();
    var passiveMap = isObject(cfg.passives) ? cfg.passives : {};
    var ids = orderKeys(passiveMap, cfg.passiveOrder);
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (!hasPassive(progress, id)) continue;
      var passive = passiveMap[id];
      if (!isObject(passive) || !isObject(passive.effects)) continue;
      for (var k = 0; k < MOD_KEYS.length; k++) {
        var key = MOD_KEYS[k];
        var value = passive.effects[key];
        if (isFiniteNumber(value)) mods[key] += value;
      }
    }
    return mods;
  }

  /* ------------------------------------------------------------------ *
   * 6/7. 淬火（只消耗 progress.souls；不可用广告购买或绕过消耗）
   * ------------------------------------------------------------------ */
  function upgradeConfig() {
    var cfg = config();
    var up = isObject(cfg.upgrade) ? cfg.upgrade : {};
    return {
      maxLevel: toNonNegInt(up.maxLevel, 0),
      baseCost: toNonNegInt(up.baseCost, 0),
      costStep: toNonNegInt(up.costStep, 0)
    };
  }

  function quenchInfo(progress) {
    var up = upgradeConfig();
    var p = isObject(progress) ? progress : {};
    var rawLevel = toNonNegInt(p.quenchLevel, 0);
    var level = rawLevel > up.maxLevel ? up.maxLevel : rawLevel;
    if (level >= up.maxLevel) {
      return { level: up.maxLevel, maxLevel: up.maxLevel, cost: null, maxed: true, canAfford: false, canQuench: false, reason: 'max' };
    }
    var cost = up.baseCost + level * up.costStep;
    var souls = toNonNegNumber(p.souls, 0);
    var canAfford = souls >= cost;
    return {
      level: level,
      maxLevel: up.maxLevel,
      cost: cost,
      maxed: false,
      canAfford: canAfford,
      canQuench: canAfford,
      reason: canAfford ? null : 'souls'
    };
  }

  function applyQuench(progress) {
    if (!isObject(progress)) return { ok: false, reason: 'invalid' };
    var info = quenchInfo(progress);
    if (!info.canQuench) return { ok: false, reason: info.reason };
    var stats = isObject(progress.stats) ? progress.stats : (progress.stats = {});
    var souls = toNonNegNumber(progress.souls, 0);
    progress.souls = souls - info.cost;
    if (progress.souls < 0) progress.souls = 0;
    progress.quenchLevel = info.level + 1;
    stats.quenchCount = toNonNegInt(stats.quenchCount, 0) + 1;
    return { ok: true, cost: info.cost, level: progress.quenchLevel };
  }

  /* ------------------------------------------------------------------ *
   * 8/9/10. 列表（按 CONFIG 顺序；返回副本，不修改 config 原对象）
   * ------------------------------------------------------------------ */
  function listSkills(progress) {
    var cfg = config();
    var skillMap = isObject(cfg.skills) ? cfg.skills : {};
    var ids = orderKeys(skillMap, cfg.skillOrder);
    var out = [];
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (!isObject(skillMap[id])) continue;
      var entry = cloneValue(skillMap[id]);
      entry.id = id;
      entry.unlocked = hasSkill(progress, id);
      out.push(entry);
    }
    return out;
  }

  function listPassives(progress) {
    var cfg = config();
    var passiveMap = isObject(cfg.passives) ? cfg.passives : {};
    var ids = orderKeys(passiveMap, cfg.passiveOrder);
    var out = [];
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (!isObject(passiveMap[id])) continue;
      var entry = cloneValue(passiveMap[id]);
      entry.id = id;
      entry.unlocked = hasPassive(progress, id);
      out.push(entry);
    }
    return out;
  }

  function listAchievements(progress, extra) {
    var cfg = config();
    var list = Array.isArray(cfg.achievements) ? cfg.achievements : [];
    var metrics = buildMetrics(progress, extra);
    var unlockedMap = (isObject(progress) && isObject(progress.achievements)) ? progress.achievements : {};
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var ach = list[i];
      if (!isObject(ach) || typeof ach.id !== 'string') continue;
      var target = toNonNegNumber(ach.target, 0);
      var metricKey = typeof ach.metric === 'string' ? ach.metric : '';
      var value = metricKey ? toNonNegInt(metrics[metricKey], 0) : 0;
      if (target > 0 && value > target) value = target;
      var entry = cloneValue(ach);
      entry.id = ach.id;
      entry.unlocked = unlockedMap[ach.id] === true;
      entry.value = value;
      entry.progressText = value + '/' + target;
      out.push(entry);
    }
    return out;
  }

  /* ------------------------------------------------------------------ *
   * 11. milestoneSteps（可选，供 UI 展示解锁步骤）
   * ------------------------------------------------------------------ */
  function findAchievement(cfg, id) {
    var list = Array.isArray(cfg.achievements) ? cfg.achievements : [];
    for (var i = 0; i < list.length; i++) {
      if (isObject(list[i]) && list[i].id === id) return list[i];
    }
    return null;
  }

  function milestoneSteps(progress, extra) {
    var cfg = config();
    var p = isObject(progress) ? progress : {};
    var milestones = isObject(p.milestones) ? p.milestones : {};
    var achievements = isObject(p.achievements) ? p.achievements : {};
    var metrics = buildMetrics(p, extra);
    var steps = [];

    /* awaken：初始里程碑 */
    var awakenCfg = (isObject(cfg.milestones) && isObject(cfg.milestones.awaken)) ? cfg.milestones.awaken : null;
    // awaken 为初始里程碑，默认即达成；仅显式 false 视为未达成（normalizeSave 会强制其为 true）
    var awakenDone = milestones.awaken !== false;
    steps.push({
      id: 'awaken',
      name: awakenCfg && typeof awakenCfg.name === 'string' ? awakenCfg.name : 'awaken',
      desc: awakenCfg && typeof awakenCfg.desc === 'string' ? awakenCfg.desc : '',
      done: awakenDone,
      value: awakenDone ? 1 : 0,
      target: 1
    });

    /* elite_sentinel：成就与（主控契约中的）里程碑共用同一解锁状态 */
    var eliteAch = findAchievement(cfg, 'elite_sentinel');
    var eliteDone = p.eliteDefeated === true || achievements.elite_sentinel === true || milestones.elite_sentinel === true;
    steps.push({
      id: 'elite_sentinel',
      name: eliteAch && typeof eliteAch.name === 'string' ? eliteAch.name : 'elite_sentinel',
      desc: eliteAch && typeof eliteAch.desc === 'string' ? eliteAch.desc : '',
      done: eliteDone,
      value: eliteDone ? 1 : 0,
      target: 1
    });

    /* combo_10：单次连击达到目标 */
    var comboAch = findAchievement(cfg, 'combo_10');
    var comboTarget = comboAch ? toNonNegNumber(comboAch.target, 0) : 0;
    var comboValue = metrics.maxCombo;
    if (comboTarget > 0 && comboValue > comboTarget) comboValue = comboTarget;
    var comboDone = achievements.combo_10 === true || (comboTarget > 0 && comboValue >= comboTarget);
    steps.push({
      id: 'combo_10',
      name: comboAch && typeof comboAch.name === 'string' ? comboAch.name : 'combo_10',
      desc: comboAch && typeof comboAch.desc === 'string' ? comboAch.desc : '',
      done: comboDone,
      value: comboValue,
      target: comboTarget
    });

    /* boss_slayer：击败 Boss */
    var bossAch = findAchievement(cfg, 'boss_slayer');
    var bossDone = p.bossDefeated === true || achievements.boss_slayer === true || milestones.boss_slayer === true;
    steps.push({
      id: 'boss_slayer',
      name: bossAch && typeof bossAch.name === 'string' ? bossAch.name : 'boss_slayer',
      desc: bossAch && typeof bossAch.desc === 'string' ? bossAch.desc : '',
      done: bossDone,
      value: bossDone ? 1 : 0,
      target: 1
    });

    /* boss_parry_2：单场 Boss 战成功弹反挑战 */
    var challenge = isObject(cfg.bossChallenge) ? cfg.bossChallenge : null;
    var cTarget = challenge ? (challengeTarget(challenge) || 0) : 0;
    var cValue = metrics.bossParryCount;
    if (cTarget > 0 && cValue > cTarget) cValue = cTarget;
    var cDone = (challenge && milestones[challenge.id] === true) || (cTarget > 0 && cValue >= cTarget);
    steps.push({
      id: challenge && typeof challenge.id === 'string' ? challenge.id : 'boss_parry_2',
      name: challenge && typeof challenge.name === 'string' ? challenge.name : 'boss_parry_2',
      desc: challenge && typeof challenge.desc === 'string' ? challenge.desc : '',
      done: cDone,
      value: cValue,
      target: cTarget
    });

    return steps;
  }

  AV.Progression = {
    createProgress: createProgress,
    buildMetrics: buildMetrics,
    refreshUnlocks: refreshUnlocks,
    hasSkill: hasSkill,
    hasPassive: hasPassive,
    getStatModifiers: getStatModifiers,
    quenchInfo: quenchInfo,
    applyQuench: applyQuench,
    listSkills: listSkills,
    listPassives: listPassives,
    listAchievements: listAchievements,
    milestoneSteps: milestoneSteps
  };
})(typeof window !== 'undefined' ? window : globalThis);
