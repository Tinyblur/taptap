/*!
 * 《余火誓约 EMBER VOW》v1.2 活动纯逻辑（签到 / 每日试炼 / 新手燃火计划）
 * 全部离线本地、无联网、不收集个人信息、无付费/抽奖；奖励仅游戏内虚拟资源。
 * 导出 AV.Activities：日期工具 + 签到状态/领取/补签 + 试炼词条/次数/奖励 + 新手计划检查。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  function cfg() { return (AV.CONFIG && typeof AV.CONFIG === 'object') ? AV.CONFIG : {}; }
  function activitiesCfg() { var c = cfg(); return (c.activities && typeof c.activities === 'object') ? c.activities : {}; }
  function signInCfg() { return activitiesCfg().signIn || {}; }
  function trialsCfg() { return activitiesCfg().trials || {}; }
  function noviceCfg() { return activitiesCfg().novicePlan || {}; }
  function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  /* 本地日期 YYYY-MM-DD（不联网、不做防作弊） */
  function dateKey(now) {
    var d = (now instanceof Date) ? now : new Date((typeof now === 'number' && isFinite(now)) ? now : Date.now());
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function dayNumber(dateStr) {
    if (typeof dateStr !== 'string') return NaN;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!m) return NaN;
    return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000);
  }
  function daysBetween(a, b) {
    var na = dayNumber(a), nb = dayNumber(b);
    if (!isFinite(na) || !isFinite(nb)) return NaN;
    return nb - na;
  }
  /* 自然周 key：YYYY-Wxx（ISO 近似，本地日期即可，仅用于每周补签次数） */
  function weekKey(dateStr) {
    var n = dayNumber(dateStr);
    if (!isFinite(n)) return '';
    var d = new Date(n * 86400000);
    var day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - day);
    var year = d.getUTCFullYear();
    var yearStart = Date.UTC(year, 0, 1);
    var week = Math.ceil((((d.getTime() - yearStart) / 86400000) + 1) / 7);
    return year + '-W' + pad2(week);
  }
  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rewardText(reward) {
    if (!reward || typeof reward !== 'object') return '';
    var parts = [];
    var c = cfg();
    if (reward.souls) parts.push('余火 ×' + reward.souls);
    var mats = (c.materials && typeof c.materials === 'object') ? c.materials : {};
    for (var id in mats) {
      if (hasOwn(mats, id) && reward[id]) parts.push(mats[id].name + ' ×' + reward[id]);
    }
    if (reward.skin) parts.push('皮肤「' + ((c.skins && c.skins[reward.skin] && c.skins[reward.skin].name) || reward.skin) + '」');
    if (reward.fxSkin) parts.push('特效「' + ((c.fxSkins && c.fxSkins[reward.fxSkin] && c.fxSkins[reward.fxSkin].name) || reward.fxSkin) + '」');
    return parts.join(' · ');
  }

  /* 发放奖励（原地修改 progress；皮肤/特效已拥有时按签到重复规则处理）
   * 重复限定奖励：按 PRD/法务口径改为「余火×80 + 技能结晶×4」（同一条奖励只发一次替代）。 */
  function applyRewards(progress, reward, opts) {
    opts = opts || {};
    if (!progress || !reward) return { granted: [], duplicates: [] };
    var granted = [], duplicates = [];
    var duplicateGranted = false;
    function grantDuplicateBonus() {
      if (duplicateGranted) return;
      duplicateGranted = true;
      var s = signInCfg();
      progress.souls += (s.duplicateSouls || 80);
      if (!progress.materials) progress.materials = {};
      progress.materials.skill_shard = (progress.materials.skill_shard || 0) + (s.duplicateSkillShard || 4);
    }
    progress.souls = Math.max(0, Math.floor(progress.souls || 0)) + (reward.souls || 0);
    var mats = (cfg().materials && typeof cfg().materials === 'object') ? cfg().materials : {};
    if (!progress.materials) progress.materials = {};
    for (var id in mats) {
      if (hasOwn(mats, id) && reward[id]) {
        progress.materials[id] = Math.max(0, Math.floor(progress.materials[id] || 0)) + reward[id];
        granted.push(id);
      }
    }
    if (reward.skin) {
      if (!progress.skins) progress.skins = { owned: ['ember_wanderer'], equipped: 'ember_wanderer' };
      if (progress.skins.owned.indexOf(reward.skin) < 0) { progress.skins.owned.push(reward.skin); granted.push(reward.skin); }
      else { duplicates.push(reward.skin); grantDuplicateBonus(); }
    }
    if (reward.fxSkin) {
      if (!progress.fxSkins) progress.fxSkins = { owned: ['fx_ember_gold'], equipped: 'fx_ember_gold' };
      if (progress.fxSkins.owned.indexOf(reward.fxSkin) < 0) { progress.fxSkins.owned.push(reward.fxSkin); granted.push(reward.fxSkin); }
      else { duplicates.push(reward.fxSkin); grantDuplicateBonus(); }
    }
    return { granted: granted, duplicates: duplicates };
  }

  /* ---------------- 7 日连续签到 ---------------- */
  function signInStatus(progress, now) {
    var today = dateKey(now);
    var st = (progress && progress.signIn) ? progress.signIn : { lastDate: '', streak: 0, claimed: [] };
    var last = st.lastDate || '';
    var gap = last ? daysBetween(last, today) : NaN;
    var claimedToday = last === today;
    var broken = !!last && !claimedToday && isFinite(gap) && gap >= 2;
    var nextStreak = claimedToday ? Math.min(7, st.streak || 1) : (claimedToday ? 1 : (last && gap === 1 ? ((st.streak || 0) % 7) + 1 : 1));
    var day = claimedToday ? Math.min(7, st.streak || 1) : (last && gap === 1 ? ((st.streak || 0) % 7) + 1 : 1);
    var reward = (signInCfg().rewards || []).filter(function (r) { return r.day === day; })[0] || null;
    var wk = weekKey(today);
    var makeupAvailable = broken && (st.makeupUsed === 0 || st.makeupWeek !== wk) && (progress.souls || 0) >= (signInCfg().makeupCostSouls || 200);
    var makeupExpired = broken && isFinite(gap) && gap > 7;
    var makeupWindow = broken && isFinite(gap) && gap >= 2 && gap <= 7;
    var makeupWeekUsed = st.makeupWeek === wk && (st.makeupUsed || 0) > 0;
    var makeupEnoughSouls = (progress.souls || 0) >= (signInCfg().makeupCostSouls || 200);
    makeupAvailable = makeupWindow && !makeupWeekUsed && makeupEnoughSouls;
    var makeupReason = !broken ? '' : (makeupExpired ? 'window_expired' : (makeupWeekUsed ? 'week_used' : (!makeupEnoughSouls ? 'no_souls' : '')));
    return {
      date: today, lastDate: last, streak: st.streak || 0, claimed: (st.claimed || []).slice(),
      claimedToday: claimedToday, broken: broken, day: day, reward: reward,
      canClaim: !claimedToday, makeupAvailable: !!makeupAvailable,
      makeupWindow: !!makeupWindow, makeupExpired: !!makeupExpired, makeupWeekUsed: !!makeupWeekUsed,
      makeupReason: makeupReason, gapDays: isFinite(gap) ? gap : null,
      makeupWeek: st.makeupWeek || '', makeupUsed: st.makeupUsed || 0,
      totalDays: st.totalDays || 0, week: wk
    };
  }

  function claimSignIn(progress, now) {
    var today = dateKey(now);
    if (!progress) return { ok: false, reason: 'unavailable' };
    if (!progress.signIn) progress.signIn = { lastDate: '', streak: 0, claimed: [], makeupWeek: '', makeupUsed: 0, totalDays: 0 };
    var st = progress.signIn;
    if (st.lastDate === today) return { ok: false, reason: 'claimed' };
    var gap = st.lastDate ? daysBetween(st.lastDate, today) : NaN;
    var day;
    if (st.lastDate && gap === 1) { day = ((st.streak || 0) % 7) + 1; st.streak = day; }
    else { day = 1; st.streak = 1; st.claimed = []; }
    var reward = (signInCfg().rewards || []).filter(function (r) { return r.day === day; })[0];
    if (!reward) return { ok: false, reason: 'no_reward' };
    st.lastDate = today;
    if (st.claimed.indexOf(day) < 0) st.claimed.push(day);
    st.totalDays = (st.totalDays || 0) + 1;
    if (progress.stats) progress.stats.signInTotal = (progress.stats.signInTotal || 0) + 1;
    var res = applyRewards(progress, reward);
    return { ok: true, day: day, reward: reward, granted: res.granted, duplicates: res.duplicates, text: rewardText(reward) };
  }

  /* 补签：断签 7 天内、每自然周 1 次、消耗余火 200；视为连续并推进 1 天（当日奖励随正常签到发放） */
  function makeupSignIn(progress, now) {
    var today = dateKey(now);
    var status = signInStatus(progress, now);
    var cost = signInCfg().makeupCostSouls || 200;
    if (!progress) return { ok: false, reason: 'unavailable' };
    if (!status.broken) return { ok: false, reason: 'not_broken' };
    if (status.makeupExpired) return { ok: false, reason: 'window_expired' };
    if (status.makeupWeekUsed) return { ok: false, reason: 'week_used' };
    if ((progress.souls || 0) < cost) return { ok: false, reason: 'no_souls' };
    progress.souls -= cost;
    var st = progress.signIn;
    st.makeupWeek = status.week;
    st.makeupUsed = 1;
    st.streak = Math.min(7, Math.max(1, st.streak || 1));
    st.lastDate = dateKey(new Date((typeof now === 'number' ? now : Date.now()) - 86400000));
    return { ok: true, cost: cost, streak: st.streak, text: '已补签，恢复连续 ' + st.streak + ' 天' };
  }

  /* ---------------- 每日余火试炼 ---------------- */
  function trialModifiers(dateStr) {
    var pool = trialsCfg().modifiers || [];
    if (!pool.length) return [];
    var count = Math.max(1, Math.min(pool.length, trialsCfg().modifierCount || 2));
    var h = hash('trial:' + (dateStr || ''));
    var idx = [];
    var used = Object.create(null);
    for (var i = 0; i < count; i++) {
      var pick = (h + i * 2654435761) % pool.length;
      var guard = 0;
      while (used[pick] && guard < pool.length) { pick = (pick + 1) % pool.length; guard++; }
      used[pick] = true;
      idx.push(pick);
    }
    return idx.map(function (n) { return pool[n]; });
  }
  function trialStatus(progress, now) {
    var today = dateKey(now);
    var tr = (progress && progress.trials) ? progress.trials : { date: '', attemptsUsed: 0, clearsToday: 0, lastClearDate: '' };
    var used = tr.date === today ? (tr.attemptsUsed || 0) : 0;
    var clears = tr.date === today ? (tr.clearsToday || 0) : 0;
    var max = trialsCfg().maxAttempts || 3;
    var mods = trialModifiers(today);
    return {
      date: today, attemptsUsed: used, remaining: Math.max(0, max - used), max: max,
      clearsToday: clears, modifiers: mods,
      firstClearAvailable: !(tr.lastClearDate === today && clears > 0),
      canEnter: used < max
    };
  }
  function beginTrial(progress, now) {
    var today = dateKey(now);
    var status = trialStatus(progress, now);
    if (!progress) return { ok: false, reason: 'unavailable' };
    if (!status.canEnter) return { ok: false, reason: 'limit' };
    if (!progress.trials) progress.trials = { date: '', attemptsUsed: 0, clearsToday: 0, lastClearDate: '' };
    if (progress.trials.date !== today) { progress.trials.date = today; progress.trials.attemptsUsed = 0; progress.trials.clearsToday = 0; }
    progress.trials.attemptsUsed += 1;
    if (progress.stats) progress.stats.trialAttempts = (progress.stats.trialAttempts || 0) + 1;
    return { ok: true, remaining: Math.max(0, status.max - progress.trials.attemptsUsed), modifiers: status.modifiers };
  }
  function finishTrial(progress, now, cleared) {
    var today = dateKey(now);
    var cfgT = trialsCfg();
    if (!progress) return { ok: false, reason: 'unavailable' };
    if (!progress.trials) progress.trials = { date: '', attemptsUsed: 0, clearsToday: 0, lastClearDate: '' };
    if (!cleared) {
      var fail = cfgT.failReward || { souls: 10 };
      progress.souls = (progress.souls || 0) + (fail.souls || 0);
      return { ok: true, cleared: false, reward: fail, text: '试炼失败 · ' + rewardText(fail) };
    }
    var firstToday = progress.trials.lastClearDate !== today;
    var reward;
    if (firstToday) {
      var fc = cfgT.firstClear || { souls: 60, material: 12, skill_shard: 2 };
      var cycle = cfgT.materialCycle || ['ember_crystal', 'shadow_dust', 'frost_shard'];
      var matId = cycle[hash('mat:' + today) % cycle.length];
      reward = { souls: fc.souls, skill_shard: fc.skill_shard };
      reward[matId] = fc.material;
      progress.trials.lastClearDate = today;
      if (progress.trials.date !== today) { progress.trials.date = today; progress.trials.clearsToday = 0; }
      progress.trials.clearsToday = (progress.trials.clearsToday || 0) + 1;
      if (progress.stats) progress.stats.trialClears = (progress.stats.trialClears || 0) + 1;
    } else {
      var rc = cfgT.repeatClear || { souls: 40, material: 8 };
      var cycle2 = cfgT.materialCycle || ['ember_crystal'];
      var matId2 = cycle2[hash('mat:' + today) % cycle2.length];
      reward = { souls: rc.souls };
      reward[matId2] = rc.material;
      progress.trials.clearsToday = (progress.trials.clearsToday || 0) + 1;
      if (progress.stats) progress.stats.trialClears = (progress.stats.trialClears || 0) + 1;
    }
    applyRewards(progress, reward);
    return { ok: true, cleared: true, first: firstToday, reward: reward, text: rewardText(reward) };
  }
  function trialRewardPreview(now) {
    var cfgT = trialsCfg();
    var today = dateKey(now);
    var fc = cfgT.firstClear || { souls: 60, material: 12, skill_shard: 2 };
    var cycle = cfgT.materialCycle || ['ember_crystal'];
    var matId = cycle[hash('mat:' + today) % cycle.length];
    var reward = { souls: fc.souls, skill_shard: fc.skill_shard };
    reward[matId] = fc.material;
    return { reward: reward, text: rewardText(reward) };
  }
  function trialModifierEffects(mods) {
    var out = {
      enemyDamageMul: 1, playerAttackSpeedMul: 1, playerMaxHpMul: 1, comboBonusAdd: 0,
      enemyCountMul: 1, soulsGainMul: 1, playerSpeedMul: 1, dodgeCooldownMul: 1,
      timerSec: 0, burnDmgMul: 1, enemyPoiseMul: 1, flaskHealMul: 1, killHealMul: 1,
      ids: []
    };
    (mods || []).forEach(function (m) {
      if (!m) return;
      out.ids.push(m.id);
      if (m.enemyDamageMul) out.enemyDamageMul *= m.enemyDamageMul;
      if (m.playerAttackSpeedMul) out.playerAttackSpeedMul *= m.playerAttackSpeedMul;
      if (m.playerMaxHpMul) out.playerMaxHpMul *= m.playerMaxHpMul;
      if (m.comboBonusAdd) out.comboBonusAdd += m.comboBonusAdd;
      if (m.enemyCountMul) out.enemyCountMul *= m.enemyCountMul;
      if (m.soulsGainMul) out.soulsGainMul *= m.soulsGainMul;
      if (m.playerSpeedMul) out.playerSpeedMul *= m.playerSpeedMul;
      if (m.dodgeCooldownMul) out.dodgeCooldownMul *= m.dodgeCooldownMul;
      if (m.timerSec) out.timerSec = Math.max(out.timerSec, m.timerSec);
      if (m.burnDmgMul) out.burnDmgMul *= m.burnDmgMul;
      if (m.enemyPoiseMul) out.enemyPoiseMul *= m.enemyPoiseMul;
      if (m.flaskHealMul) out.flaskHealMul *= m.flaskHealMul;
      if (m.killHealMul) out.killHealMul *= m.killHealMul;
    });
    return out;
  }

  /* ---------------- 新手燃火计划 ---------------- */
  function noviceStatus(progress, metrics) {
    var goals = noviceCfg().goals || [];
    var done = (progress && progress.novicePlan && progress.novicePlan.done) ? progress.novicePlan.done : {};
    var list = goals.map(function (g) {
      var v = metrics && typeof metrics[g.metric] === 'number' ? metrics[g.metric] : 0;
      return { id: g.id, name: g.name, desc: g.desc, metric: g.metric, target: g.target, value: v, achieved: v >= g.target, done: !!done[g.id], reward: g.reward, rewardText: rewardText(g.reward) };
    });
    var threshold = noviceCfg().completeThreshold || 3;
    return { goals: list, doneCount: list.filter(function (x) { return x.done; }).length, achievedCount: list.filter(function (x) { return x.achieved; }).length, completeThreshold: threshold };
  }
  /* 达成即自动发放（仅一次）；返回本次新发放列表 */
  function checkNovice(progress, metrics) {
    var out = [];
    if (!progress) return out;
    if (!progress.novicePlan) progress.novicePlan = { done: {} };
    var goals = noviceCfg().goals || [];
    for (var i = 0; i < goals.length; i++) {
      var g = goals[i];
      if (progress.novicePlan.done[g.id]) continue;
      var v = metrics && typeof metrics[g.metric] === 'number' ? metrics[g.metric] : 0;
      if (v >= g.target) {
        progress.novicePlan.done[g.id] = true;
        applyRewards(progress, g.reward);
        out.push({ id: g.id, name: g.name, reward: g.reward, text: rewardText(g.reward) });
      }
    }
    return out;
  }

  AV.Activities = {
    dateKey: dateKey, dayNumber: dayNumber, daysBetween: daysBetween, weekKey: weekKey, hash: hash,
    rewardText: rewardText, applyRewards: applyRewards,
    signInStatus: signInStatus, claimSignIn: claimSignIn, makeupSignIn: makeupSignIn,
    trialModifiers: trialModifiers, trialStatus: trialStatus, beginTrial: beginTrial, finishTrial: finishTrial,
    trialRewardPreview: trialRewardPreview, trialModifierEffects: trialModifierEffects,
    noviceStatus: noviceStatus, checkNovice: checkNovice
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = AV.Activities;
})(typeof window !== 'undefined' ? window : globalThis);
