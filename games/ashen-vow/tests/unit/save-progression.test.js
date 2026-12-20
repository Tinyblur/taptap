'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// 经典脚本挂到 globalThis.AV；测试按加载顺序 require（与浏览器 index.html 一致）
require('../../src/config.js');
require('../../src/core/storage.js');
require('../../src/core/progression.js');

const AV = globalThis.AV;
const CONFIG = AV.CONFIG;
const KEY = CONFIG.saveKey;
const P = AV.Progression;

/* ================================================================== *
 * 测试工具
 * ================================================================== */
function emptyResult() {
  return { newSkills: [], newPassives: [], newAchievements: [], newMilestones: [], newChallenges: [] };
}

function zeroMods() {
  return { maxHp: 0, damageMul: 0, parryWindowMul: 0, parryStamina: 0, parryHeal: 0, perfectDodgeRefund: 0 };
}

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function deepFreeze(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
  Object.freeze(obj);
  for (const k of Object.keys(obj)) deepFreeze(obj[k]);
  return obj;
}

/** 可注入的内存 adapter，可切换 get/set/remove 抛错 */
function createAdapter(initial = {}) {
  const data = new Map(Object.entries(initial));
  const calls = { get: 0, set: 0, remove: 0 };
  const adapter = {
    failGet: false,
    failSet: false,
    failRemove: false,
    getItem(key) {
      calls.get++;
      if (adapter.failGet) throw new Error('getItem failed');
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      calls.set++;
      if (adapter.failSet) throw new Error('setItem failed');
      data.set(String(key), String(value));
    },
    removeItem(key) {
      calls.remove++;
      if (adapter.failRemove) throw new Error('removeItem failed');
      data.delete(String(key));
    }
  };
  return { adapter, data, calls };
}

/** 模拟浏览器 localStorage（用于验证真实适配器路径与探测清理） */
function createFakeLocalStorage() {
  const map = new Map();
  const fake = {
    map,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(String(key), String(value));
    },
    removeItem(key) {
      map.delete(String(key));
    },
    clear() {
      map.clear();
    }
  };
  return fake;
}

/** 临时替换 globalThis 上的属性（如 localStorage），结束后恢复原状 */
function withGlobal(name, descriptor, fn) {
  const prev = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, descriptor);
  try {
    return fn();
  } finally {
    if (prev) Object.defineProperty(globalThis, name, prev);
    else delete globalThis[name];
  }
}

/* ================================================================== *
 * 一、defaultSave
 * ================================================================== */
test('defaultSave：返回任务书约定的完整默认结构，now 写入 createdAt/updatedAt', () => {
  const expected = {
    version: 1,
    createdAt: 0,
    updatedAt: 0,
    consent: null,
    progress: {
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
    },
    ads: { lastRequestAt: 0, runRevives: 0, checkpointCycleRevives: 0, bossReviveUsed: 0 },
    settings: { sound: true, haptics: true, adSimMode: 'complete' },
    meta: { sessions: 0, lastSessionAt: 0 }
  };
  assert.deepEqual(AV.defaultSave(), expected);
  assert.deepEqual(AV.defaultSave(0), expected);

  const withNow = AV.defaultSave(123456);
  assert.equal(withNow.createdAt, 123456);
  assert.equal(withNow.updatedAt, 123456);

  // 非法 now 回退 0，不抛错
  assert.equal(AV.defaultSave(NaN).createdAt, 0);
  assert.equal(AV.defaultSave(-5).createdAt, 0);
  assert.equal(AV.defaultSave('999').createdAt, 0);
  assert.equal(AV.defaultSave(Infinity).updatedAt, 0);
});

test('defaultSave：每次返回全新对象，嵌套结构与数组均不共享引用', () => {
  const a = AV.defaultSave(0);
  const b = AV.defaultSave(0);
  const c = AV.defaultSave(0);
  assert.notEqual(a, b);
  assert.notEqual(a.progress, b.progress);
  assert.notEqual(a.progress.stats, b.progress.stats);
  assert.notEqual(a.progress.unlockedSkills, b.progress.unlockedSkills);
  assert.notEqual(a.progress.unlockedPassives, b.progress.unlockedPassives);
  assert.notEqual(a.progress.achievements, b.progress.achievements);
  assert.notEqual(a.progress.milestones, b.progress.milestones);
  assert.notEqual(a.progress.lore, b.progress.lore);
  assert.notEqual(a.ads, b.ads);
  assert.notEqual(a.settings, b.settings);
  assert.notEqual(a.meta, b.meta);

  a.progress.souls = 999;
  a.progress.stats.kills = 7;
  a.progress.unlockedSkills.push('finale');
  a.progress.unlockedPassives.push('ember_heart');
  a.progress.achievements.first_blood = true;
  a.progress.milestones.boss_parry_2 = true;
  a.progress.lore.push('lore_1');
  a.ads.runRevives = 2;
  a.settings.sound = false;
  a.meta.sessions = 3;

  assert.equal(b.progress.souls, 0);
  assert.equal(b.progress.stats.kills, 0);
  assert.deepEqual(b.progress.unlockedSkills, ['ember_slash']);
  assert.deepEqual(b.progress.unlockedPassives, []);
  assert.deepEqual(b.progress.achievements, {});
  assert.deepEqual(b.progress.milestones, { awaken: true });
  assert.deepEqual(b.progress.lore, []);
  assert.equal(b.ads.runRevives, 0);
  assert.equal(b.settings.sound, true);
  assert.equal(b.meta.sessions, 0);
  assert.deepEqual(c, AV.defaultSave(0));
});

/* ================================================================== *
 * 二、normalizeSave
 * ================================================================== */
test('normalizeSave：非对象/数组/null 返回 defaultSave(now)', () => {
  for (const input of [null, undefined, [], ['x'], 'text', 42, true, false, () => {}]) {
    assert.deepEqual(AV.normalizeSave(input, 7), AV.defaultSave(7));
  }
  assert.deepEqual(AV.normalizeSave(undefined, 33).createdAt, 33);
  assert.deepEqual(AV.normalizeSave('bad', 33).updatedAt, 33);
});

test('normalizeSave：空对象/缺字段补默认值', () => {
  assert.deepEqual(AV.normalizeSave({}, 100), AV.defaultSave(100));

  const out = AV.normalizeSave({ progress: { souls: 42, started: true }, settings: { sound: false } }, 100);
  assert.equal(out.version, 1);
  assert.equal(out.createdAt, 100);
  assert.equal(out.updatedAt, 100);
  assert.equal(out.consent, null);
  assert.equal(out.progress.souls, 42);
  assert.equal(out.progress.started, true);
  assert.equal(out.progress.tutorialSeen, false);
  assert.deepEqual(out.progress.unlockedSkills, ['ember_slash']);
  assert.deepEqual(out.progress.milestones, { awaken: true });
  assert.deepEqual(out.progress.stats, AV.defaultSave(0).progress.stats);
  assert.deepEqual(out.ads, AV.defaultSave(0).ads);
  assert.deepEqual(out.settings, { sound: false, haptics: true, adSimMode: 'complete' });
  assert.deepEqual(out.meta, AV.defaultSave(0).meta);
});

test('normalizeSave：完整合法存档原样保留（version 固定 1）', () => {
  const full = {
    version: 9,
    createdAt: 111,
    updatedAt: 222.5,
    consent: 'granted',
    progress: {
      started: true,
      tutorialSeen: true,
      checkpointIndex: 1,
      checkpointCycleId: 4,
      bossDefeated: true,
      ngPlus: 2,
      eliteDefeated: true,
      souls: 321,
      quenchLevel: 3,
      unlockedSkills: ['ember_slash', 'shadow_raid', 'skyfall', 'finale'],
      unlockedPassives: ['ember_heart', 'counter_ember', 'read_eye'],
      achievements: { first_blood: true, combo_10: true },
      milestones: { awaken: true, boss_parry_2: true },
      lore: ['lore_1', 'lore_2', 'lore_3'],
      corpse: { x: 300, souls: 40, zone: '灰烬回廊' },
      stats: {
        kills: 12, deaths: 3, rests: 2, parries: 5, perfectDodges: 4, maxCombo: 11,
        adRevives: 1, adDropProtects: 1, playTimeSec: 600, bossAttempts: 2, bossDefeats: 1,
        quenchCount: 3, totalSoulsEarned: 700, flasksUsed: 9, hitsTaken: 20
      }
    },
    ads: { lastRequestAt: 123456.5, runRevives: 1, checkpointCycleRevives: 1, bossReviveUsed: 1 },
    settings: { sound: false, haptics: false, adSimMode: 'fail' },
    meta: { sessions: 4, lastSessionAt: 9999 }
  };
  const out = AV.normalizeSave(full, 555);
  assert.equal(out.version, 1);
  assert.deepEqual(out, { ...full, version: 1 });

  // 合法值：createdAt=0 保留 0（由 Storage.save 负责补 createdAt）
  assert.equal(AV.normalizeSave({ createdAt: 0, updatedAt: 0 }, 888).createdAt, 0);
  // 小数时间戳保留
  assert.equal(AV.normalizeSave({ createdAt: 12.5, updatedAt: 13.75 }, 888).updatedAt, 13.75);
  // consent declined 合法
  assert.equal(AV.normalizeSave({ consent: 'declined' }, 0).consent, 'declined');
  // adSimMode 三个合法值
  for (const mode of ['complete', 'fail', 'cancel']) {
    assert.equal(AV.normalizeSave({ settings: { adSimMode: mode } }, 0).settings.adSimMode, mode);
  }
});

test('normalizeSave：不修改入参（含深层冻结），未知字段被丢弃', () => {
  const raw = {
    version: 3,
    createdAt: 10,
    updatedAt: 20,
    consent: 'granted',
    unknownTop: { a: 1 },
    progress: {
      souls: 30,
      unknownProgress: 'x',
      unlockedSkills: ['finale', 'ember_slash', 'bogus'],
      unlockedPassives: ['read_eye', 'bogus'],
      achievements: { first_blood: true, bogus_ach: true },
      milestones: { awaken: true, bogus_ms: true },
      lore: ['lore_3', 'lore_1', 'bogus'],
      corpse: { x: 1, souls: 2, zone: 'z', extra: 'drop' },
      stats: { kills: 3, bogusStat: 99 }
    },
    ads: { runRevives: 1, bogusAd: 1 },
    settings: { sound: false, bogusSetting: true },
    meta: { sessions: 2, bogusMeta: 1 }
  };
  const snapshot = clone(raw);
  deepFreeze(raw);
  const out = AV.normalizeSave(raw, 77);
  assert.deepEqual(raw, snapshot);

  assert.equal('unknownTop' in out, false);
  assert.equal('unknownProgress' in out.progress, false);
  assert.equal('bogus' in out.progress.achievements, false);
  assert.equal('bogus_ach' in out.progress.achievements, false);
  assert.equal('bogus_ms' in out.progress.milestones, false);
  assert.equal('bogusStat' in out.progress.stats, false);
  assert.equal('bogusAd' in out.ads, false);
  assert.equal('bogusSetting' in out.settings, false);
  assert.equal('bogusMeta' in out.meta, false);
  assert.deepEqual(out.progress.unlockedSkills, ['ember_slash', 'finale']);
  assert.deepEqual(out.progress.unlockedPassives, ['read_eye']);
  assert.deepEqual(out.progress.achievements, { first_blood: true });
  assert.deepEqual(out.progress.milestones, { awaken: true });
  assert.deepEqual(out.progress.lore, ['lore_1', 'lore_3']);
  assert.deepEqual(out.progress.corpse, { x: 1, souls: 2, zone: 'z' });
  // 归一化结果与入参不共享引用
  out.progress.stats.kills = 1000;
  out.progress.unlockedSkills.push('skyfall');
  assert.deepEqual(raw, snapshot);

  // 幂等
  const once = AV.normalizeSave(raw, 77);
  const twice = AV.normalizeSave(once, 999);
  assert.deepEqual(twice, once);
  assert.notEqual(twice.progress, once.progress);
});

test('normalizeSave：数值字段非法（NaN/负值/字符串/Infinity）回退默认或被 clamp', () => {
  const out = AV.normalizeSave({
    createdAt: -5,
    updatedAt: '123',
    progress: {
      started: 'yes',
      tutorialSeen: 1,
      checkpointIndex: 99,
      checkpointCycleId: -3,
      bossDefeated: 1,
      ngPlus: '2',
      eliteDefeated: 0,
      souls: -10,
      quenchLevel: 99,
      stats: {
        kills: -1, deaths: '3', rests: NaN, parries: Infinity, perfectDodges: 3.9,
        maxCombo: -0.5, adRevives: '2', adDropProtects: null, playTimeSec: 12.8,
        bossAttempts: -2, bossDefeats: undefined, quenchCount: '5', totalSoulsEarned: -100,
        flasksUsed: 4.2, hitsTaken: -1
      }
    },
    ads: { lastRequestAt: -100, runRevives: -1, checkpointCycleRevives: '2', bossReviveUsed: 5 },
    settings: { sound: 'false', haptics: 0, adSimMode: 'invalid' },
    meta: { sessions: -1, lastSessionAt: 'x' }
  }, 777);

  assert.equal(out.createdAt, 777);
  assert.equal(out.updatedAt, 777);
  assert.equal(out.progress.started, false);
  assert.equal(out.progress.tutorialSeen, false);
  assert.equal(out.progress.checkpointIndex, CONFIG.world.checkpoints.length - 1);
  assert.equal(out.progress.checkpointIndex, 2);
  assert.equal(out.progress.checkpointCycleId, 1);
  assert.equal(out.progress.bossDefeated, false);
  assert.equal(out.progress.ngPlus, 0);
  assert.equal(out.progress.eliteDefeated, false);
  assert.equal(out.progress.souls, 0);
  assert.equal(out.progress.quenchLevel, CONFIG.upgrade.maxLevel);
  assert.deepEqual(out.progress.stats, {
    kills: 0, deaths: 0, rests: 0, parries: 0, perfectDodges: 3, maxCombo: 0,
    adRevives: 0, adDropProtects: 0, playTimeSec: 12, bossAttempts: 0, bossDefeats: 0,
    quenchCount: 0, totalSoulsEarned: 0, flasksUsed: 4, hitsTaken: 0
  });
  assert.deepEqual(out.ads, { lastRequestAt: 0, runRevives: 0, checkpointCycleRevives: 0, bossReviveUsed: 1 });
  assert.deepEqual(out.settings, { sound: true, haptics: true, adSimMode: 'complete' });
  assert.deepEqual(out.meta, { sessions: 0, lastSessionAt: 0 });

  // checkpointIndex / checkpointCycleId / quenchLevel 的边界
  const edge = (patch) => AV.normalizeSave({ progress: patch }, 0).progress;
  assert.equal(edge({ checkpointIndex: 0 }).checkpointIndex, 0);
  assert.equal(edge({ checkpointIndex: 1 }).checkpointIndex, 1);
  assert.equal(edge({ checkpointIndex: 5 }).checkpointIndex, 2);
  assert.equal(edge({ checkpointIndex: 1.9 }).checkpointIndex, 1);
  assert.equal(edge({ checkpointIndex: -1 }).checkpointIndex, 0);
  assert.equal(edge({ checkpointIndex: '1' }).checkpointIndex, 0);
  assert.equal(edge({ checkpointIndex: NaN }).checkpointIndex, 0);
  assert.equal(edge({ checkpointCycleId: 0 }).checkpointCycleId, 1);
  assert.equal(edge({ checkpointCycleId: 3.9 }).checkpointCycleId, 3);
  assert.equal(edge({ checkpointCycleId: 'abc' }).checkpointCycleId, 1);
  assert.equal(edge({ quenchLevel: -1 }).quenchLevel, 0);
  assert.equal(edge({ quenchLevel: 5 }).quenchLevel, 5);
  assert.equal(edge({ quenchLevel: 4.7 }).quenchLevel, 4);
  assert.equal(edge({ quenchLevel: '3' }).quenchLevel, 0);
  assert.equal(edge({ ngPlus: -2 }).ngPlus, 0);
  assert.equal(edge({ ngPlus: 3 }).ngPlus, 3);

  // ads 计数：lastRequestAt 为非负数字（可小数），bossReviveUsed 只能 0/1
  const ads = (patch) => AV.normalizeSave({ ads: patch }, 0).ads;
  assert.equal(ads({ lastRequestAt: 1234.5 }).lastRequestAt, 1234.5);
  assert.equal(ads({ lastRequestAt: '1234' }).lastRequestAt, 0);
  assert.equal(ads({ lastRequestAt: NaN }).lastRequestAt, 0);
  assert.equal(ads({ runRevives: 2.9 }).runRevives, 2);
  assert.equal(ads({ checkpointCycleRevives: -1 }).checkpointCycleRevives, 0);
  assert.equal(ads({ bossReviveUsed: 0 }).bossReviveUsed, 0);
  assert.equal(ads({ bossReviveUsed: 1 }).bossReviveUsed, 1);
  assert.equal(ads({ bossReviveUsed: 2 }).bossReviveUsed, 1);
  assert.equal(ads({ bossReviveUsed: 1.9 }).bossReviveUsed, 1);
  assert.equal(ads({ bossReviveUsed: 0.5 }).bossReviveUsed, 0);
  assert.equal(ads({ bossReviveUsed: -1 }).bossReviveUsed, 0);
  assert.equal(ads({ bossReviveUsed: '1' }).bossReviveUsed, 0);
  assert.equal(ads({ bossReviveUsed: NaN }).bossReviveUsed, 0);

  // meta：sessions 非负整数；lastSessionAt 非负数字
  const meta = (patch) => AV.normalizeSave({ meta: patch }, 0).meta;
  assert.equal(meta({ sessions: 3.7 }).sessions, 3);
  assert.equal(meta({ lastSessionAt: 1234.5 }).lastSessionAt, 1234.5);
  assert.equal(meta({ lastSessionAt: -1 }).lastSessionAt, 0);
  assert.equal(meta({ lastSessionAt: '99' }).lastSessionAt, 0);
});

test('normalizeSave：consent / adSimMode 白名单', () => {
  const consent = (v) => AV.normalizeSave({ consent: v }, 0).consent;
  assert.equal(consent(null), null);
  assert.equal(consent('granted'), 'granted');
  assert.equal(consent('declined'), 'declined');
  for (const bad of ['GRANTED', 'yes', 'unset', '', 1, true, {}, [], 'toString', '__proto__']) {
    assert.equal(consent(bad), null, `consent=${String(bad)}`);
  }

  const mode = (v) => AV.normalizeSave({ settings: { adSimMode: v } }, 0).settings.adSimMode;
  for (const good of ['complete', 'fail', 'cancel']) assert.equal(mode(good), good);
  for (const bad of ['COMPLETE', 'ok', '', 1, null, undefined, 'toString', 'constructor']) {
    assert.equal(mode(bad), 'complete', `adSimMode=${String(bad)}`);
  }
});

test('normalizeSave：unlockedSkills 只保留合法技能且必含 ember_slash，按 skillOrder 规范顺序', () => {
  const skills = (v) => AV.normalizeSave({ progress: { unlockedSkills: v } }, 0).progress.unlockedSkills;

  assert.deepEqual(skills(undefined), ['ember_slash']);
  assert.deepEqual(skills([]), ['ember_slash']);
  assert.deepEqual(skills('ember_slash'), ['ember_slash']);
  assert.deepEqual(skills({ 0: 'finale' }), ['ember_slash']);
  assert.deepEqual(skills(['finale', 'ember_slash', 'ghost', 'finale', 7, null]), ['ember_slash', 'finale']);
  assert.deepEqual(skills(['skyfall']), ['ember_slash', 'skyfall']);
  assert.deepEqual(skills(['shadow_raid']), ['ember_slash', 'shadow_raid']);
  assert.deepEqual(skills(['finale', 'skyfall', 'shadow_raid', 'ember_slash', 'bogus']), ['ember_slash', 'shadow_raid', 'skyfall', 'finale']);
  assert.deepEqual(skills(['read_eye', 'ember_heart', 'combo_10']), ['ember_slash']);
  // 只保留 config 中存在的技能
  const knownSkills = Object.keys(CONFIG.skills);
  assert.deepEqual(skills(knownSkills), CONFIG.skillOrder.slice());
});

test('normalizeSave：unlockedPassives / lore / achievements / milestones 清洗', () => {
  const norm = (progress) => AV.normalizeSave({ progress }, 0).progress;

  // 被动：只保留合法 id，去重，按 passiveOrder 排序
  assert.deepEqual(norm({ unlockedPassives: ['read_eye', 'ember_heart', 'bogus', 'read_eye', 3] }).unlockedPassives, ['ember_heart', 'read_eye']);
  assert.deepEqual(norm({ unlockedPassives: 'ember_heart' }).unlockedPassives, []);
  assert.deepEqual(norm({ unlockedPassives: ['counter_ember'] }).unlockedPassives, ['counter_ember']);

  // 碑文：只保留合法 lore id，去重，按 config.world.lore 顺序
  assert.deepEqual(norm({ lore: ['lore_3', 'lore_9', 'lore_1', 'lore_1', null] }).lore, ['lore_1', 'lore_3']);
  assert.deepEqual(norm({ lore: 'lore_1' }).lore, []);
  assert.deepEqual(norm({ lore: [] }).lore, []);

  // 成就：仅保留 truthy 的合法成就 id 映射为 true
  assert.deepEqual(
    norm({ achievements: { first_blood: 1, combo_10: false, parry_3: 'yes', elite_sentinel: 0, not_an_achievement: true, lore_3: null } }).achievements,
    { first_blood: true, parry_3: true }
  );
  assert.deepEqual(norm({ achievements: [] }).achievements, {});
  assert.deepEqual(norm({ achievements: 'first_blood' }).achievements, {});
  // 按 config 顺序输出 key
  assert.deepEqual(Object.keys(norm({ achievements: { quench_3: true, first_blood: true } }).achievements), ['first_blood', 'quench_3']);

  // 里程碑：awaken 始终为 true；保留 config.milestones / bossChallenge / 成就 id 的 truthy 标记，其余丢弃
  assert.deepEqual(norm({ milestones: { awaken: false, boss_parry_2: 1, elite_sentinel: 'yes', made_up: true, combo_10: false, first_blood: 0 } }).milestones, {
    awaken: true, boss_parry_2: true, elite_sentinel: true
  });
  assert.deepEqual(norm({ milestones: null }).milestones, { awaken: true });
  assert.deepEqual(norm({ milestones: [] }).milestones, { awaken: true });
  assert.deepEqual(norm({ milestones: 'awaken' }).milestones, { awaken: true });
  assert.deepEqual(norm({ milestones: { awaken: true, bogus: true } }).milestones, { awaken: true });
});

test('normalizeSave：corpse 合法保留、非法置 null，且不共享引用', () => {
  const corpseOf = (v) => AV.normalizeSave({ progress: { corpse: v } }, 0).progress.corpse;

  const input = { x: 300.5, souls: 40, zone: '灰烬回廊', extra: 'ignored' };
  const kept = corpseOf(input);
  assert.deepEqual(kept, { x: 300.5, souls: 40, zone: '灰烬回廊' });
  assert.notEqual(kept, input);
  assert.equal('extra' in kept, false);

  // 合法：souls 小数向下取整；x 为 0；zone 为任意字符串（含空串，主控在无区域场景会写入 ''）
  assert.deepEqual(corpseOf({ x: 0, souls: 12.9, zone: 'z' }), { x: 0, souls: 12, zone: 'z' });
  assert.deepEqual(corpseOf({ x: 10, souls: 5, zone: '' }), { x: 10, souls: 5, zone: '' });

  // 非法
  const badCases = [
    null, undefined, 'corpse', 42, [],
    { x: '300', souls: 10, zone: 'z' },
    { x: NaN, souls: 10, zone: 'z' },
    { x: Infinity, souls: 10, zone: 'z' },
    { x: 1, souls: 0, zone: 'z' },
    { x: 1, souls: -5, zone: 'z' },
    { x: 1, souls: 0.5, zone: 'z' },
    { x: 1, souls: '10', zone: 'z' },
    { x: 1, souls: NaN, zone: 'z' },
    { x: 1, souls: 10, zone: 5 },
    { x: 1, souls: 10, zone: null },
    { x: 1, souls: 10, zone: {} },
    { x: 1, souls: 10 },
    { x: 1, zone: 'z' },
    { souls: 10, zone: 'z' }
  ];
  for (const bad of badCases) {
    assert.equal(corpseOf(bad), null, `corpse=${JSON.stringify(bad)}`);
  }
});

/* ================================================================== *
 * 三、Storage
 * ================================================================== */
test('Storage：使用注入的 adapter 正常读写、更新 updatedAt、clear 与 hasSave', () => {
  const { adapter, data } = createAdapter();
  let clock = 1000;
  const storage = new AV.Storage({ adapter, now: () => clock });

  assert.equal(storage.key, KEY);
  assert.equal(storage.key, 'ashen_vow_save_v1');
  assert.equal(storage.getAdapterName(), 'memory');
  assert.equal(storage.isAvailable(), false);
  assert.equal(storage.lastError, null);

  // 无 key → null
  assert.equal(storage.load(), null);
  assert.equal(storage.lastError, null);
  assert.equal(storage.hasSave(), false);
  assert.equal(data.size, 0);

  // 第一次保存：createdAt / updatedAt 都补当前时间，只写入 saveKey 一个 key
  const save = AV.defaultSave(0);
  assert.equal(storage.save(save), true);
  assert.equal(storage.lastError, null);
  assert.equal(save.createdAt, 1000);
  assert.equal(save.updatedAt, 1000);
  assert.deepEqual([...data.keys()], [KEY]);
  const stored = JSON.parse(data.get(KEY));
  assert.equal(stored.version, 1);
  assert.equal(stored.createdAt, 1000);
  assert.equal(stored.updatedAt, 1000);
  assert.deepEqual(stored, AV.normalizeSave({ ...save, createdAt: 1000, updatedAt: 1000 }, 0));

  assert.equal(storage.hasSave(), true);

  // 第二次保存：updatedAt 刷新，createdAt 保持
  clock = 2500;
  save.progress.souls = 77;
  save.progress.unlockedSkills.push('finale');
  assert.equal(storage.save(save), true);
  assert.equal(save.updatedAt, 2500);
  assert.equal(save.createdAt, 1000);

  const loaded = storage.load();
  assert.equal(storage.lastError, null);
  assert.equal(loaded.createdAt, 1000);
  assert.equal(loaded.updatedAt, 2500);
  assert.equal(loaded.progress.souls, 77);
  assert.deepEqual(loaded.progress.unlockedSkills, ['ember_slash', 'finale']);
  // 每次 load 返回新对象
  const loadedAgain = storage.load();
  assert.notEqual(loaded, loadedAgain);
  assert.deepEqual(loaded, loadedAgain);

  // clear 移除内存值
  assert.equal(storage.clear(), true);
  assert.equal(storage.lastError, null);
  assert.equal(data.size, 0);
  assert.equal(storage.load(), null);
  assert.equal(storage.hasSave(), false);
  assert.equal(storage.clear(), true); // 重复 clear 也成功

  // 存回一次供后续使用
  assert.equal(storage.save(save), true);
  assert.equal(storage.hasSave(), true);
});

test('Storage：支持自定义 key；只写入该 key', () => {
  const { adapter, data } = createAdapter();
  const storage = new AV.Storage({ adapter, key: 'my_custom_save', now: () => 5 });
  assert.equal(storage.key, 'my_custom_save');
  assert.equal(storage.save(AV.defaultSave(0)), true);
  assert.deepEqual([...data.keys()], ['my_custom_save']);
  assert.equal(storage.load().updatedAt, 5);
  assert.equal(storage.clear(), true);
  assert.equal(data.size, 0);
});

test('Storage.save：先 normalize 再写入（清洗非法值/未知字段），createdAt 为 0 时补当前时间', () => {
  const { adapter, data } = createAdapter();
  let clock = 500;
  const storage = new AV.Storage({ adapter, now: () => clock });

  const raw = {
    createdAt: 0,
    updatedAt: 0,
    consent: 'maybe',
    bogusTop: true,
    progress: {
      souls: 'nope',
      quenchLevel: 99,
      unlockedSkills: ['finale', 'ghost'],
      unlockedPassives: ['ember_heart', 'ghost'],
      achievements: { first_blood: 1, ghost_ach: true },
      stats: { kills: -3 }
    },
    ads: { bossReviveUsed: 9, runRevives: -2 },
    settings: { adSimMode: 'weird' }
  };
  assert.equal(storage.save(raw), true);
  assert.equal(raw.createdAt, 500);
  assert.equal(raw.updatedAt, 500);
  // 只同步时间戳，不把调用方对象替换/清洗
  assert.equal(raw.progress.souls, 'nope');
  assert.equal(raw.bogusTop, true);

  const stored = JSON.parse(data.get(KEY));
  assert.equal(stored.createdAt, 500);
  assert.equal(stored.updatedAt, 500);
  assert.equal(stored.consent, null);
  assert.equal('bogusTop' in stored, false);
  assert.equal(stored.progress.souls, 0);
  assert.equal(stored.progress.quenchLevel, CONFIG.upgrade.maxLevel);
  assert.deepEqual(stored.progress.unlockedSkills, ['ember_slash', 'finale']);
  assert.deepEqual(stored.progress.unlockedPassives, ['ember_heart']);
  assert.deepEqual(stored.progress.achievements, { first_blood: true });
  assert.equal(stored.progress.stats.kills, 0);
  assert.deepEqual(stored.ads, { lastRequestAt: 0, runRevives: 0, checkpointCycleRevives: 0, bossReviveUsed: 1 });
  assert.equal(stored.settings.adSimMode, 'complete');

  // 再次保存：保留原 createdAt，仅更新 updatedAt
  clock = 900;
  assert.equal(storage.save(stored), true);
  assert.equal(stored.createdAt, 500);
  assert.equal(stored.updatedAt, 900);
  assert.equal(storage.load().createdAt, 500);
  assert.equal(storage.load().updatedAt, 900);
});

test('Storage.load：损坏 JSON / 非对象 JSON 返回 null 并设 lastError=corrupt，不抛错', () => {
  const { adapter } = createAdapter();
  const storage = new AV.Storage({ adapter, now: () => 1 });

  for (const broken of ['{not json', '', 'undefined', '{"progress":', 'null', '42', '"text"', 'true', '[1,2,3]']) {
    adapter.setItem(KEY, broken);
    let result;
    assert.doesNotThrow(() => { result = storage.load(); });
    assert.equal(result, null, `payload=${broken}`);
    assert.equal(storage.lastError, 'corrupt', `payload=${broken}`);
  }
  // 非字符串（异常 adapter 返回对象/数字）也按 corrupt 处理
  adapter.getItem = () => ({ hacked: true });
  assert.equal(storage.load(), null);
  assert.equal(storage.lastError, 'corrupt');
  adapter.getItem = () => 123;
  assert.equal(storage.load(), null);
  assert.equal(storage.lastError, 'corrupt');
  adapter.getItem = () => null;
  assert.equal(storage.load(), null);
  assert.equal(storage.lastError, null);

  // hasSave 对损坏存档返回 false
  adapter.getItem = undefined;
  const { adapter: adapter2 } = createAdapter({ [KEY]: '{bad' });
  const storage2 = new AV.Storage({ adapter: adapter2 });
  assert.equal(storage2.hasSave(), false);
  assert.equal(storage2.lastError, 'corrupt');

  // 覆盖为合法 JSON 后恢复
  adapter2.setItem(KEY, JSON.stringify(AV.defaultSave(5)));
  assert.equal(storage2.load() !== null, true);
  assert.equal(storage2.lastError, null);
});

test('Storage：读取异常（getItem 抛错）返回 null 且 lastError=unavailable，不抛错', () => {
  const { adapter, data } = createAdapter();
  adapter.setItem(KEY, JSON.stringify(AV.defaultSave(10)));
  const storage = new AV.Storage({ adapter, now: () => 2000 });
  assert.equal(storage.hasSave(), true);

  adapter.failGet = true;
  let result;
  assert.doesNotThrow(() => { result = storage.load(); });
  assert.equal(result, null);
  assert.equal(storage.lastError, 'unavailable');
  assert.equal(storage.hasSave(), false);
  assert.equal(storage.lastError, 'unavailable');

  adapter.failGet = false;
  assert.ok(storage.load());
  assert.equal(storage.lastError, null);
  assert.equal(data.size, 1);
});

test('Storage：write/remove 异常返回 false 且不抛错；失败不破坏旧存档、不同步 updatedAt', () => {
  const { adapter, data } = createAdapter();
  let clock = 100;
  const storage = new AV.Storage({ adapter, now: () => clock });
  const old = AV.defaultSave(0);
  old.progress.souls = 55;
  assert.equal(storage.save(old), true);
  assert.equal(old.createdAt, 100);
  assert.equal(old.updatedAt, 100);

  // setItem 抛错
  clock = 300;
  const save = AV.defaultSave(0);
  save.progress.souls = 999;
  adapter.failSet = true;
  let ok;
  assert.doesNotThrow(() => { ok = storage.save(save); });
  assert.equal(ok, false);
  assert.equal(storage.lastError, 'unavailable');
  assert.equal(save.updatedAt, 0);
  assert.equal(save.createdAt, 0);
  // 旧存档未被破坏
  assert.equal(JSON.parse(data.get(KEY)).progress.souls, 55);
  assert.equal(storage.load().progress.souls, 55);
  assert.equal(storage.lastError, null);

  // 恢复后可写入并同步时间戳
  adapter.failSet = false;
  assert.equal(storage.save(save), true);
  assert.equal(storage.lastError, null);
  assert.equal(save.createdAt, 300);
  assert.equal(save.updatedAt, 300);
  assert.equal(storage.load().progress.souls, 999);

  // removeItem 抛错
  adapter.failRemove = true;
  let cleared;
  assert.doesNotThrow(() => { cleared = storage.clear(); });
  assert.equal(cleared, false);
  assert.equal(storage.lastError, 'unavailable');
  assert.equal(storage.hasSave(), true);
  adapter.failRemove = false;
  assert.equal(storage.clear(), true);
  assert.equal(storage.lastError, null);
  assert.equal(storage.load(), null);

  // 注入非法 adapter → 内存适配器兜底，不抛错
  let broken;
  assert.doesNotThrow(() => { broken = new AV.Storage({ adapter: {}, now: () => 8 }); });
  assert.equal(broken.getAdapterName(), 'memory');
  assert.equal(broken.isAvailable(), false);
  assert.equal(broken.lastError, 'unavailable');
  assert.equal(broken.save(AV.defaultSave(0)), true);
  assert.equal(broken.load().updatedAt, 8);
  assert.equal(broken.clear(), true);
});

test('Storage：now 抛错或返回非法值时 save 不抛错（返回 false）', () => {
  const { adapter } = createAdapter();
  const throwing = new AV.Storage({ adapter, now: () => { throw new Error('clock broke'); } });
  assert.equal(throwing.save(AV.defaultSave(0)), false);
  assert.equal(throwing.lastError, 'unavailable');
  // load 在时钟异常时仍可读取（时间字段回退 0）
  adapter.setItem(KEY, JSON.stringify({ progress: { souls: 4 } }));
  const loaded = throwing.load();
  assert.equal(loaded.progress.souls, 4);
  assert.equal(loaded.createdAt, 0);

  // now 返回非法值 → 按 0 处理
  const weird = new AV.Storage({ adapter, now: () => 'not-a-number' });
  assert.equal(weird.save(AV.defaultSave(0)), true);
  assert.equal(weird.load().updatedAt, 0);
});

test('Storage：无 localStorage 环境（Node）自动内存降级，isAvailable()===false 且仍可读写', () => {
  withGlobal('localStorage', { configurable: true, writable: true, value: undefined }, () => {
    let clock = 100;
    const storage = new AV.Storage({ now: () => clock });
    assert.equal(storage.key, KEY);
    assert.equal(storage.getAdapterName(), 'memory');
    assert.equal(storage.isAvailable(), false);
    assert.equal(storage.lastError, null);
    assert.equal(storage.load(), null);
    assert.equal(storage.hasSave(), false);

    const save = AV.defaultSave(0);
    assert.equal(storage.save(save), true);
    assert.equal(save.createdAt, 100);
    assert.equal(save.updatedAt, 100);
    assert.equal(storage.hasSave(), true);

    clock = 200;
    save.progress.souls = 30;
    save.progress.stats.kills = 2;
    assert.equal(storage.save(save), true);
    const loaded = storage.load();
    assert.equal(loaded.updatedAt, 200);
    assert.equal(loaded.createdAt, 100);
    assert.equal(loaded.progress.souls, 30);
    assert.equal(loaded.progress.stats.kills, 2);

    // 内存降级下也能 clear
    assert.equal(storage.clear(), true);
    assert.equal(storage.load(), null);
    assert.equal(storage.hasSave(), false);

    // 两个实例互不共享内存（同一实例内持久）
    const s2 = new AV.Storage({ now: () => 1 });
    assert.equal(s2.load(), null);
    assert.equal(s2.save(AV.defaultSave(0)), true);
    assert.equal(s2.hasSave(), true);
    assert.equal(storage.hasSave(), false);
  });
});

test('Storage：访问 globalThis.localStorage 抛 SecurityError 时降级内存适配器', () => {
  withGlobal('localStorage', {
    configurable: true,
    get() {
      const err = new Error('access denied');
      err.name = 'SecurityError';
      throw err;
    }
  }, () => {
    let storage;
    assert.doesNotThrow(() => { storage = new AV.Storage({ now: () => 42 }); });
    assert.equal(storage.getAdapterName(), 'memory');
    assert.equal(storage.isAvailable(), false);
    assert.equal(storage.lastError, null);
    assert.equal(storage.load(), null);
    assert.equal(storage.save(AV.defaultSave(0)), true);
    assert.equal(storage.hasSave(), true);
    assert.equal(storage.load().updatedAt, 42);
    assert.equal(storage.clear(), true);
    assert.equal(storage.load(), null);
  });
});

test('Storage：真实 localStorage 可用时使用 localStorage 适配器（探测 key 会被清理、不写其他 key）', () => {
  const fake = createFakeLocalStorage();
  withGlobal('localStorage', { configurable: true, writable: true, value: fake }, () => {
    let clock = 1234;
    const storage = new AV.Storage({ now: () => clock });
    assert.equal(storage.getAdapterName(), 'localStorage');
    assert.equal(storage.isAvailable(), true);
    assert.equal(storage.lastError, null);
    // 探测 key 已清理，无残留
    assert.equal(fake.map.size, 0);

    const save = AV.defaultSave(0);
    assert.equal(storage.save(save), true);
    assert.equal(save.createdAt, 1234);
    assert.equal(save.updatedAt, 1234);
    assert.deepEqual([...fake.map.keys()], [KEY]);
    const loaded = storage.load();
    assert.equal(loaded.updatedAt, 1234);
    assert.equal(storage.lastError, null);

    clock = 4321;
    save.progress.kills = 0;
    save.progress.stats.kills = 3;
    assert.equal(storage.save(save), true);
    assert.equal(storage.load().updatedAt, 4321);
    assert.equal(storage.load().progress.stats.kills, 3);

    // 损坏 JSON 也走真实适配器
    fake.setItem(KEY, '{broken');
    assert.equal(storage.load(), null);
    assert.equal(storage.lastError, 'corrupt');
    assert.equal(storage.hasSave(), false);

    assert.equal(storage.clear(), true);
    assert.equal(fake.map.size, 0);
    assert.equal(storage.isAvailable(), true);
  });
});

test('Storage：localStorage 写入探测失败（如隐私模式/配额）时降级内存适配器', () => {
  const fake = createFakeLocalStorage();
  fake.setItem = () => { throw new Error('QuotaExceededError'); };
  withGlobal('localStorage', { configurable: true, writable: true, value: fake }, () => {
    const storage = new AV.Storage({ now: () => 77 });
    assert.equal(storage.getAdapterName(), 'memory');
    assert.equal(storage.isAvailable(), false);
    assert.equal(storage.lastError, null);
    assert.equal(fake.map.size, 0);
    assert.equal(storage.save(AV.defaultSave(0)), true);
    assert.equal(storage.hasSave(), true);
    assert.equal(storage.load().updatedAt, 77);
    assert.equal(storage.clear(), true);
    assert.equal(storage.hasSave(), false);
  });
});

test('Storage：exportSave / importSave 可选 API（normalize、持久化、损坏返回 null）', () => {
  const { adapter } = createAdapter();
  let clock = 5000;
  const storage = new AV.Storage({ adapter, now: () => clock });
  assert.equal(storage.exportSave(), null);
  assert.equal(storage.lastError, null);

  const save = AV.defaultSave(0);
  save.progress.souls = 120;
  assert.equal(storage.save(save), true);
  const exported = storage.exportSave();
  assert.equal(typeof exported, 'string');
  assert.equal(JSON.parse(exported).progress.souls, 120);
  // 导出不修改存档
  assert.equal(storage.load().updatedAt, 5000);

  // 导入到另一个 Storage：normalize 并写入 updatedAt=now
  const otherData = createAdapter();
  const other = new AV.Storage({ adapter: otherData.adapter, now: () => 9000 });
  const imported = other.importSave(exported);
  assert.equal(imported.version, 1);
  assert.equal(imported.createdAt, 5000);
  assert.equal(imported.updatedAt, 9000);
  assert.equal(imported.progress.souls, 120);
  assert.equal(other.load().progress.souls, 120);
  assert.equal(other.load().updatedAt, 9000);

  // 导入脏数据会被清洗
  const dirty = JSON.stringify({ progress: { souls: -5, unlockedSkills: ['finale', 'ghost'], quenchLevel: 99 }, extra: 1 });
  const normalized = other.importSave(dirty);
  assert.equal(normalized.progress.souls, 0);
  assert.deepEqual(normalized.progress.unlockedSkills, ['ember_slash', 'finale']);
  assert.equal(normalized.progress.quenchLevel, CONFIG.upgrade.maxLevel);
  assert.equal('extra' in normalized, false);
  assert.equal(other.load().progress.souls, 0);

  // 损坏输入返回 null、lastError=corrupt，且不覆盖现有存档
  const before = other.exportSave();
  assert.equal(other.importSave('{oops'), null);
  assert.equal(other.lastError, 'corrupt');
  assert.equal(other.importSave('null'), null);
  assert.equal(other.importSave(42), null);
  assert.equal(other.exportSave(), before);

  // 写入失败时返回 null 并记录 unavailable
  const failing = createAdapter();
  failing.adapter.failSet = true;
  const s3 = new AV.Storage({ adapter: failing.adapter, now: () => 1 });
  assert.equal(s3.importSave('{"progress":{"souls":5}}'), null);
  assert.equal(s3.lastError, 'unavailable');
});

/* ================================================================== *
 * 四、Progression：createProgress / buildMetrics
 * ================================================================== */
test('Progression.createProgress：与 defaultSave(0).progress 一致且不共享引用', () => {
  const p1 = P.createProgress();
  assert.deepEqual(p1, AV.defaultSave(0).progress);

  const p2 = P.createProgress();
  assert.notEqual(p1, p2);
  assert.notEqual(p1.stats, p2.stats);
  assert.notEqual(p1.unlockedSkills, p2.unlockedSkills);
  assert.notEqual(p1.unlockedPassives, p2.unlockedPassives);
  assert.notEqual(p1.achievements, p2.achievements);
  assert.notEqual(p1.milestones, p2.milestones);
  assert.notEqual(p1.lore, p2.lore);

  p1.stats.kills = 9;
  p1.unlockedSkills.push('finale');
  p1.unlockedPassives.push('ember_heart');
  p1.achievements.first_blood = true;
  p1.milestones.boss_parry_2 = true;
  p1.lore.push('lore_1');
  assert.equal(p2.stats.kills, 0);
  assert.deepEqual(p2.unlockedSkills, ['ember_slash']);
  assert.deepEqual(p2.unlockedPassives, []);
  assert.deepEqual(p2.achievements, {});
  assert.deepEqual(p2.milestones, { awaken: true });
  assert.deepEqual(p2.lore, []);
  assert.deepEqual(AV.defaultSave(0).progress, P.createProgress());
});

test('Progression.createProgress：overrides 覆盖字段并深合并 stats，非法值被清洗，不共享 override 引用', () => {
  const statsOverride = { kills: 5, maxCombo: 12 };
  const p = P.createProgress({
    started: true,
    souls: 100,
    quenchLevel: 2,
    checkpointIndex: 1,
    unlockedSkills: ['finale', 'ghost'],
    unlockedPassives: ['read_eye', 'bogus_passive'],
    lore: ['lore_2', 'lore_x'],
    achievements: { first_blood: true, nope: true },
    milestones: { elite_sentinel: true, made_up: true },
    corpse: { x: 10, souls: 5, zone: 'z' },
    stats: statsOverride
  });
  assert.equal(p.started, true);
  assert.equal(p.souls, 100);
  assert.equal(p.quenchLevel, 2);
  assert.equal(p.checkpointIndex, 1);
  assert.equal(p.stats.kills, 5);
  assert.equal(p.stats.maxCombo, 12);
  assert.equal(p.stats.deaths, 0);
  assert.equal(p.stats.hitsTaken, 0);
  assert.deepEqual(p.unlockedSkills, ['ember_slash', 'finale']);
  assert.deepEqual(p.unlockedPassives, ['read_eye']);
  assert.deepEqual(p.lore, ['lore_2']);
  assert.deepEqual(p.achievements, { first_blood: true });
  assert.equal(p.milestones.awaken, true);
  assert.equal(p.milestones.elite_sentinel, true);
  assert.equal('made_up' in p.milestones, false);
  assert.deepEqual(p.corpse, { x: 10, souls: 5, zone: 'z' });

  // 修改 override 不影响已创建的 progress
  statsOverride.kills = 999;
  assert.equal(p.stats.kills, 5);
  // 验证嵌套对象（corpse）与 override 不共享引用
  const corpseOverride = { x: 1, souls: 2, zone: 'z' };
  const p2 = P.createProgress({ corpse: corpseOverride });
  corpseOverride.souls = 50;
  assert.equal(p2.corpse.souls, 2);
  assert.notEqual(p2.corpse, corpseOverride);

  // 非法 override 值被清洗
  const dirty = P.createProgress({
    souls: -5,
    quenchLevel: 99,
    checkpointIndex: 99,
    checkpointCycleId: 0,
    unlockedSkills: 'not-array',
    stats: { kills: 'x', deaths: -1, parries: NaN }
  });
  assert.equal(dirty.souls, 0);
  assert.equal(dirty.quenchLevel, CONFIG.upgrade.maxLevel);
  assert.equal(dirty.checkpointIndex, CONFIG.world.checkpoints.length - 1);
  assert.equal(dirty.checkpointCycleId, 1);
  assert.deepEqual(dirty.unlockedSkills, ['ember_slash']);
  assert.equal(dirty.stats.kills, 0);
  assert.equal(dirty.stats.deaths, 0);
  assert.equal(dirty.stats.parries, 0);
  assert.equal(dirty.stats.maxCombo, 0);

  // 空/非法 overrides 等价于默认进度
  assert.deepEqual(P.createProgress(), P.createProgress(null));
  assert.deepEqual(P.createProgress(undefined), AV.defaultSave(0).progress);
  assert.deepEqual(P.createProgress('bad'), AV.defaultSave(0).progress);
  assert.deepEqual(P.createProgress({ stats: null }).stats, AV.defaultSave(0).progress.stats);
  assert.deepEqual(P.createProgress([]).stats, AV.defaultSave(0).progress.stats);
});

test('Progression.buildMetrics：汇总 stats/eliteDefeated/bossDefeated/lore/quenchLevel 与 extra.bossParryCount', () => {
  const fresh = P.createProgress();
  assert.deepEqual(P.buildMetrics(fresh), {
    kills: 0, rests: 0, perfectDodges: 0, maxCombo: 0, parries: 0,
    eliteDefeated: 0, bossDefeated: 0, loreCount: 0, quenchLevel: 0, bossParryCount: 0
  });

  const p = P.createProgress();
  p.stats.kills = 4;
  p.stats.rests = 2;
  p.stats.perfectDodges = 3;
  p.stats.maxCombo = 10;
  p.stats.parries = 3;
  p.eliteDefeated = true;
  p.bossDefeated = true;
  p.lore = ['lore_1', 'lore_2', 'lore_3'];
  p.quenchLevel = 2;
  assert.deepEqual(P.buildMetrics(p, { bossParryCount: 2 }), {
    kills: 4, rests: 2, perfectDodges: 3, maxCombo: 10, parries: 3,
    eliteDefeated: 1, bossDefeated: 1, loreCount: 3, quenchLevel: 2, bossParryCount: 2
  });

  // 没有 bossParryCount：一律 0；普通 parries 不会计入
  assert.equal(P.buildMetrics(p).bossParryCount, 0);
  assert.equal(P.buildMetrics(p).parries, 3);
  // 非法 extra
  assert.equal(P.buildMetrics(p, {}).bossParryCount, 0);
  assert.equal(P.buildMetrics(p, null).bossParryCount, 0);
  assert.equal(P.buildMetrics(p, { bossParryCount: -1 }).bossParryCount, 0);
  assert.equal(P.buildMetrics(p, { bossParryCount: '2' }).bossParryCount, 0);
  assert.equal(P.buildMetrics(p, { bossParryCount: NaN }).bossParryCount, 0);
  assert.equal(P.buildMetrics(p, { bossParryCount: 2.9 }).bossParryCount, 2);
  // 半成品/空 progress 不抛错
  assert.deepEqual(P.buildMetrics(null), P.buildMetrics(P.createProgress()));
  assert.deepEqual(P.buildMetrics({}), P.buildMetrics(P.createProgress()));
  assert.equal(P.buildMetrics({ stats: { kills: -5 } }).kills, 0);
});

/* ================================================================== *
 * 五、Progression.refreshUnlocks / hasSkill / hasPassive
 * ================================================================== */
test('Progression.refreshUnlocks：新进度只有 ember_slash，刷新返回全空且幂等', () => {
  const p = P.createProgress();
  const r = P.refreshUnlocks(p);
  assert.deepEqual(r, emptyResult());
  assert.deepEqual(P.refreshUnlocks(p), emptyResult());

  assert.deepEqual(p.unlockedSkills, ['ember_slash']);
  assert.deepEqual(p.unlockedPassives, []);
  assert.deepEqual(p.achievements, {});
  assert.deepEqual(p.milestones, { awaken: true });
  assert.equal(P.hasSkill(p, 'ember_slash'), true);
  for (const id of ['shadow_raid', 'skyfall', 'finale']) assert.equal(P.hasSkill(p, id), false, id);
  for (const id of CONFIG.passiveOrder) assert.equal(P.hasPassive(p, id), false, id);
  assert.equal(P.hasSkill(p, 'ember_slash'), true);
  assert.equal(P.hasSkill(null, 'ember_slash'), false);
  assert.equal(P.hasPassive(null, 'ember_heart'), false);
  assert.equal(P.hasSkill({ unlockedSkills: ['finale'] }, 'finale'), true);
  assert.equal(P.hasPassive({ unlockedPassives: ['read_eye'] }, 'read_eye'), true);
});

test('Progression.refreshUnlocks：缺失 awaken 与 ember_slash 时补回并上报', () => {
  const p = P.createProgress();
  p.unlockedSkills = [];
  delete p.milestones.awaken;
  const r = P.refreshUnlocks(p);
  assert.deepEqual(r.newMilestones, ['awaken']);
  assert.deepEqual(r.newSkills, ['ember_slash']);
  assert.deepEqual(r.newAchievements, []);
  assert.deepEqual(r.newPassives, []);
  assert.deepEqual(r.newChallenges, []);
  assert.deepEqual(p.unlockedSkills, ['ember_slash']);
  assert.equal(p.milestones.awaken, true);
  // 再次调用为空
  assert.deepEqual(P.refreshUnlocks(p), emptyResult());

  // 直接给半成品 progress 也不抛错
  assert.deepEqual(P.refreshUnlocks(null), emptyResult());
  assert.deepEqual(P.refreshUnlocks(undefined), emptyResult());
  assert.deepEqual(P.refreshUnlocks('bad'), emptyResult());

  const partial = { stats: { kills: 1 }, unlockedSkills: null, achievements: null, milestones: null, lore: null };
  const pr = P.refreshUnlocks(partial);
  assert.deepEqual(pr.newMilestones, ['awaken']);
  assert.deepEqual(pr.newSkills, ['ember_slash']);
  assert.deepEqual(pr.newAchievements, ['first_blood']);
  assert.equal(partial.milestones.awaken, true);
  assert.equal(partial.achievements.first_blood, true);
  assert.deepEqual(partial.unlockedSkills, ['ember_slash']);
  assert.deepEqual(partial.unlockedPassives, []);
});

test('Progression.refreshUnlocks：依次喂入进度，正确解锁成就/技能/被动，最终 4 技能 3 被动', () => {
  const p = P.createProgress();
  const totals = emptyResult();
  let quenchCalls = 0;

  function step(extra) {
    const r = P.refreshUnlocks(p, extra);
    // 每次解锁后立刻再调用，必须幂等（全部空数组）
    assert.deepEqual(P.refreshUnlocks(p, extra), emptyResult());
    for (const key of Object.keys(totals)) totals[key].push(...r[key]);
    return r;
  }

  // 初始
  assert.deepEqual(step(), emptyResult());

  // 1) kills = 1 → first_blood
  p.stats.kills = 1;
  let r = step();
  assert.deepEqual(r, { ...emptyResult(), newAchievements: ['first_blood'] });

  // 2) maxCombo = 10 → combo_10 + skyfall
  p.stats.maxCombo = 10;
  r = step();
  assert.deepEqual(r, { ...emptyResult(), newAchievements: ['combo_10'], newSkills: ['skyfall'] });
  assert.equal(P.hasSkill(p, 'skyfall'), true);

  // 3) parries = 3 → parry_3 + read_eye（普通弹反不解锁 counter_ember）
  p.stats.parries = 3;
  r = step();
  assert.deepEqual(r, { ...emptyResult(), newAchievements: ['parry_3'], newPassives: ['read_eye'] });
  assert.equal(P.hasPassive(p, 'read_eye'), true);
  assert.equal(P.hasPassive(p, 'counter_ember'), false);

  // 4) rests = 1 → first_rest
  p.stats.rests = 1;
  r = step();
  assert.deepEqual(r, { ...emptyResult(), newAchievements: ['first_rest'] });

  // 5) perfectDodges = 1 → perfect_dodge_1
  p.stats.perfectDodges = 1;
  r = step();
  assert.deepEqual(r, { ...emptyResult(), newAchievements: ['perfect_dodge_1'] });

  // 6) eliteDefeated → elite_sentinel + shadow_raid
  p.eliteDefeated = true;
  r = step();
  assert.deepEqual(r, { ...emptyResult(), newAchievements: ['elite_sentinel'], newSkills: ['shadow_raid'] });
  assert.equal(P.hasSkill(p, 'shadow_raid'), true);

  // 7) bossDefeated → boss_slayer + finale + ember_heart
  p.bossDefeated = true;
  r = step();
  assert.deepEqual(r, { ...emptyResult(), newAchievements: ['boss_slayer'], newSkills: ['finale'], newPassives: ['ember_heart'] });
  assert.equal(P.hasSkill(p, 'finale'), true);
  assert.equal(P.hasPassive(p, 'ember_heart'), true);

  // 8) lore 3 个 → lore_3
  p.lore = ['lore_1', 'lore_2', 'lore_3'];
  r = step();
  assert.deepEqual(r, { ...emptyResult(), newAchievements: ['lore_3'] });

  // 9) quench 3 次 → quench_3（applyQuench 本身不写成就，由 refreshUnlocks 结算）
  p.souls = 1000;
  const costs = [];
  for (let i = 0; i < 3; i++) {
    const res = P.applyQuench(p);
    assert.equal(res.ok, true);
    costs.push(res.cost);
  }
  quenchCalls = 3;
  assert.deepEqual(costs, [80, 130, 180]);
  assert.equal(p.souls, 610);
  assert.equal(p.quenchLevel, 3);
  assert.equal(p.stats.quenchCount, 3);
  assert.equal(p.achievements.quench_3, undefined);
  r = step();
  assert.deepEqual(r, { ...emptyResult(), newAchievements: ['quench_3'] });

  // 10) 单场 Boss 战弹反 2 次（extra.bossParryCount=2）→ counter_ember + 挑战 boss_parry_2
  r = step({ bossParryCount: 2 });
  assert.deepEqual(r, { ...emptyResult(), newPassives: ['counter_ember'], newChallenges: ['boss_parry_2'] });
  assert.equal(p.milestones.boss_parry_2, true);

  // 最终状态
  assert.equal(p.unlockedSkills.length, 4);
  assert.deepEqual([...p.unlockedSkills].sort(), [...CONFIG.skillOrder].sort());
  assert.equal(p.unlockedPassives.length, 3);
  assert.deepEqual([...p.unlockedPassives].sort(), [...CONFIG.passiveOrder].sort());
  for (const id of CONFIG.skillOrder) assert.equal(P.hasSkill(p, id), true, id);
  for (const id of CONFIG.passiveOrder) assert.equal(P.hasPassive(p, id), true, id);

  assert.equal(Object.keys(p.achievements).length, 9);
  assert.deepEqual(Object.keys(p.achievements).sort(), CONFIG.achievements.map((a) => a.id).sort());
  for (const id of Object.keys(p.achievements)) assert.equal(p.achievements[id], true, id);

  assert.deepEqual(p.milestones, { awaken: true, boss_parry_2: true });

  // 累计新增（跨多次调用的解锁顺序；同一批内按 config 定义顺序，见下一用例）
  assert.deepEqual(totals.newAchievements, [
    'first_blood', 'combo_10', 'parry_3', 'first_rest', 'perfect_dodge_1', 'elite_sentinel', 'boss_slayer', 'lore_3', 'quench_3'
  ]);
  assert.deepEqual(totals.newSkills, ['skyfall', 'shadow_raid', 'finale']);
  assert.deepEqual(totals.newPassives, ['read_eye', 'ember_heart', 'counter_ember']);
  assert.deepEqual(totals.newChallenges, ['boss_parry_2']);
  assert.deepEqual(totals.newMilestones, []);

  // 最后再调用两次仍为空且不改变状态
  const snapshot = clone(p);
  assert.deepEqual(P.refreshUnlocks(p), emptyResult());
  assert.deepEqual(P.refreshUnlocks(p, { bossParryCount: 5 }), emptyResult());
  assert.deepEqual(p, snapshot);
  assert.equal(quenchCalls, 3);
});

test('Progression：一次满足多个条件时按 config 定义顺序解锁（成就/技能/被动）', () => {
  const p = P.createProgress();
  p.stats.kills = 1;
  p.stats.rests = 1;
  p.stats.perfectDodges = 1;
  p.stats.maxCombo = 10;
  p.stats.parries = 3;
  p.eliteDefeated = true;
  p.bossDefeated = true;
  p.lore = ['lore_1', 'lore_2', 'lore_3'];
  p.quenchLevel = 3;

  const r = P.refreshUnlocks(p, { bossParryCount: 2 });
  assert.deepEqual(r.newAchievements, [
    'first_blood', 'first_rest', 'perfect_dodge_1', 'combo_10', 'parry_3', 'elite_sentinel', 'boss_slayer', 'lore_3', 'quench_3'
  ]);
  assert.deepEqual(r.newSkills, ['shadow_raid', 'skyfall', 'finale']);
  assert.deepEqual(r.newPassives, ['ember_heart', 'counter_ember', 'read_eye']);
  assert.deepEqual(r.newChallenges, ['boss_parry_2']);
  assert.deepEqual(r.newMilestones, []);
  assert.deepEqual(p.unlockedSkills, ['ember_slash', 'shadow_raid', 'skyfall', 'finale']);
  assert.deepEqual(p.unlockedPassives, ['ember_heart', 'counter_ember', 'read_eye']);
  assert.deepEqual(P.refreshUnlocks(p, { bossParryCount: 2 }), emptyResult());
});

test('Progression：counter_ember 只由单场 Boss 战弹反挑战解锁，普通弹反次数不触发', () => {
  const p = P.createProgress();
  p.stats.kills = 0;
  p.stats.parries = 99; // 生涯累计弹反 99 次，但没有 Boss 战弹反计数

  let r = P.refreshUnlocks(p);
  assert.deepEqual(r.newAchievements, ['parry_3']);
  assert.deepEqual(r.newPassives, ['read_eye']);
  assert.equal(P.hasPassive(p, 'counter_ember'), false);
  assert.equal(p.milestones.boss_parry_2, undefined);

  // 不传 bossParryCount（或 0/1）都不解锁 counter_ember 与挑战
  r = P.refreshUnlocks(p);
  assert.deepEqual(r, emptyResult());
  r = P.refreshUnlocks(p, { bossParryCount: 0 });
  assert.deepEqual(r, emptyResult());
  r = P.refreshUnlocks(p, { bossParryCount: 1 });
  assert.deepEqual(r, emptyResult());
  assert.equal(P.hasPassive(p, 'counter_ember'), false);
  assert.equal(p.milestones.boss_parry_2, undefined);

  // 仅 extra.bossParryCount=2 即可解锁（记入 milestones 挑战 id）
  r = P.refreshUnlocks(p, { bossParryCount: 2 });
  assert.deepEqual(r.newPassives, ['counter_ember']);
  assert.deepEqual(r.newChallenges, ['boss_parry_2']);
  assert.deepEqual(r.newAchievements, []);
  assert.deepEqual(r.newSkills, []);
  assert.deepEqual(r.newMilestones, []);
  assert.equal(p.milestones.boss_parry_2, true);
  assert.equal(P.hasPassive(p, 'counter_ember'), true);

  // 幂等：不重复记录挑战/被动；extra 继续增大也不重复
  assert.deepEqual(P.refreshUnlocks(p, { bossParryCount: 2 }), emptyResult());
  assert.deepEqual(P.refreshUnlocks(p, { bossParryCount: 5 }), emptyResult());
  assert.deepEqual(p.unlockedPassives, ['read_eye', 'counter_ember']);

  // 全新进度：只给 extra.bossParryCount=2，不改 stats.parries，也能解锁 counter_ember
  const fresh = P.createProgress();
  const fr = P.refreshUnlocks(fresh, { bossParryCount: 2 });
  assert.deepEqual(fr.newPassives, ['counter_ember']);
  assert.deepEqual(fr.newChallenges, ['boss_parry_2']);
  assert.deepEqual(fr.newAchievements, []);
  assert.deepEqual(fr.newSkills, []);
  assert.equal(fresh.milestones.boss_parry_2, true);
  assert.deepEqual(fresh.unlockedPassives, ['counter_ember']);
  assert.deepEqual(fresh.unlockedSkills, ['ember_slash']);
  assert.deepEqual(fresh.achievements, {});
});

test('Progression：已解锁内容不会被撤销（bossDefeated 之后始终保留）', () => {
  const p = P.createProgress();
  p.bossDefeated = true;
  p.eliteDefeated = true;
  p.stats.parries = 3;
  let r = P.refreshUnlocks(p, { bossParryCount: 2 });
  assert.deepEqual(r.newSkills, ['shadow_raid', 'finale']);
  assert.deepEqual(r.newPassives, ['ember_heart', 'counter_ember', 'read_eye']);
  assert.equal(r.newAchievements.includes('boss_slayer'), true);
  assert.equal(r.newAchievements.includes('elite_sentinel'), true);

  // 后续数据被重置/回退，也不应删除已有解锁
  p.bossDefeated = false;
  p.eliteDefeated = false;
  p.stats.parries = 0;
  r = P.refreshUnlocks(p);
  assert.deepEqual(r, emptyResult());
  assert.equal(P.hasSkill(p, 'shadow_raid'), true);
  assert.equal(P.hasSkill(p, 'skyfall'), false); // 之前也未满足 combo_10
  assert.equal(P.hasSkill(p, 'finale'), true);
  assert.equal(P.hasPassive(p, 'ember_heart'), true);
  assert.equal(P.hasPassive(p, 'counter_ember'), true);
  assert.equal(P.hasPassive(p, 'read_eye'), true);
  assert.equal(p.achievements.boss_slayer, true);
  assert.equal(p.achievements.elite_sentinel, true);
  assert.equal(p.achievements.parry_3, true);
  assert.equal(p.milestones.boss_parry_2, true);
});

test('Progression：广告相关字段/计数不参与任何解锁、加成或淬火', () => {
  const save = AV.defaultSave(0);
  save.ads = { lastRequestAt: 1, runRevives: 99, checkpointCycleRevives: 99, bossReviveUsed: 1 };
  save.progress.stats.adRevives = 99;
  save.progress.stats.adDropProtects = 99;

  const r = P.refreshUnlocks(save.progress, { ads: { runRevives: 99 }, adRevives: 99 });
  assert.deepEqual(r, emptyResult());
  assert.deepEqual(save.progress.unlockedSkills, ['ember_slash']);
  assert.deepEqual(save.progress.unlockedPassives, []);
  assert.deepEqual(save.progress.achievements, {});
  assert.deepEqual(P.getStatModifiers(save.progress), zeroMods());

  // 广告次数不能当余火用，也不能绕过淬火消耗
  const p = P.createProgress({ souls: 0, stats: { adRevives: 99, adDropProtects: 99 } });
  const res = P.applyQuench(p, { ads: { runRevives: 99 } });
  assert.deepEqual(res, { ok: false, reason: 'souls' });
  assert.equal(p.quenchLevel, 0);
  assert.equal(p.souls, 0);
  assert.equal(p.stats.quenchCount, 0);

  // 广告字段不会出现在任何列表/指标里
  const metrics = P.buildMetrics(save.progress, { ads: { runRevives: 99 } });
  assert.equal('adRevives' in metrics, false);
  assert.equal('adDropProtects' in metrics, false);
  const achIds = P.listAchievements(save.progress).map((a) => a.id);
  assert.deepEqual(achIds, CONFIG.achievements.map((a) => a.id));
  for (const a of CONFIG.achievements) {
    assert.equal(a.metric.indexOf('ad'), -1, `成就 ${a.id} 不应依赖广告字段`);
  }
});

/* ================================================================== *
 * 六、Progression：被动效果 / 淬火
 * ================================================================== */
test('Progression.getStatModifiers：只累加已解锁被动的 effects', () => {
  assert.deepEqual(P.getStatModifiers(P.createProgress()), zeroMods());
  assert.deepEqual(P.getStatModifiers(null), zeroMods());
  assert.deepEqual(P.getStatModifiers({}), zeroMods());

  const p1 = P.createProgress({ unlockedPassives: ['read_eye'] });
  assert.deepEqual(P.getStatModifiers(p1), { ...zeroMods(), parryWindowMul: 0.25, perfectDodgeRefund: 8 });

  const p2 = P.createProgress({ unlockedPassives: ['ember_heart'] });
  assert.deepEqual(P.getStatModifiers(p2), { ...zeroMods(), maxHp: 20, damageMul: 0.1 });

  const p3 = P.createProgress({ unlockedPassives: ['counter_ember'] });
  assert.deepEqual(P.getStatModifiers(p3), { ...zeroMods(), parryStamina: 10, parryHeal: 6 });

  // 全部 3 个
  const all = P.createProgress({ unlockedPassives: ['read_eye', 'counter_ember', 'ember_heart', 'ghost_passive', 'read_eye'] });
  assert.deepEqual(P.getStatModifiers(all), {
    maxHp: 20, damageMul: 0.1, parryWindowMul: 0.25, parryStamina: 10, parryHeal: 6, perfectDodgeRefund: 8
  });

  // 未解锁为空数组、非法 id 与重复 id 不重复累加
  assert.deepEqual(P.getStatModifiers({ unlockedPassives: [] }), zeroMods());
  assert.deepEqual(P.getStatModifiers({ unlockedPassives: ['bogus'] }), zeroMods());
  assert.deepEqual(P.getStatModifiers({ unlockedPassives: ['ember_heart', 'ember_heart', 'bogus', 'read_eye'] }), {
    maxHp: 20, damageMul: 0.1, parryWindowMul: 0.25, parryStamina: 0, parryHeal: 0, perfectDodgeRefund: 8
  });

  // 通过 refreshUnlocks 解锁后加成生效
  const p = P.createProgress();
  p.bossDefeated = true;
  p.stats.parries = 3;
  P.refreshUnlocks(p, { bossParryCount: 2 });
  assert.deepEqual(P.getStatModifiers(p), {
    maxHp: 20, damageMul: 0.1, parryWindowMul: 0.25, parryStamina: 10, parryHeal: 6, perfectDodgeRefund: 8
  });

  // 结果与 CONFIG 数值一致（非写死）
  assert.equal(CONFIG.passives.ember_heart.effects.maxHp, 20);
  assert.equal(CONFIG.passives.read_eye.effects.parryWindowMul, 0.25);
  assert.equal(CONFIG.passives.counter_ember.effects.parryHeal, 6);
});

test('Progression.quenchInfo：费用公式 baseCost + level*costStep、余火不足与满级', () => {
  const base = CONFIG.upgrade.baseCost;
  const step = CONFIG.upgrade.costStep;
  const maxLevel = CONFIG.upgrade.maxLevel;

  const p = P.createProgress({ souls: 0 });
  assert.deepEqual(P.quenchInfo(p), {
    level: 0, maxLevel, cost: base, maxed: false, canAfford: false, canQuench: false, reason: 'souls'
  });
  assert.deepEqual(P.quenchInfo({}), {
    level: 0, maxLevel, cost: base, maxed: false, canAfford: false, canQuench: false, reason: 'souls'
  });

  // 余火不足
  p.souls = base - 1;
  assert.deepEqual(P.quenchInfo(p), {
    level: 0, maxLevel, cost: base, maxed: false, canAfford: false, canQuench: false, reason: 'souls'
  });
  // 刚好够
  p.souls = base;
  assert.deepEqual(P.quenchInfo(p), {
    level: 0, maxLevel, cost: base, maxed: false, canAfford: true, canQuench: true, reason: null
  });

  // 每一级的费用与可否支付
  const expectedCosts = [80, 130, 180, 230, 280];
  assert.equal(base, 80);
  assert.equal(step, 50);
  assert.equal(maxLevel, 5);
  for (let level = 0; level < maxLevel; level++) {
    const cost = base + level * step;
    assert.equal(cost, expectedCosts[level]);
    p.quenchLevel = level;

    p.souls = cost - 1;
    let info = P.quenchInfo(p);
    assert.equal(info.level, level);
    assert.equal(info.cost, cost);
    assert.equal(info.maxed, false);
    assert.equal(info.canAfford, false);
    assert.equal(info.canQuench, false);
    assert.equal(info.reason, 'souls');

    p.souls = cost;
    info = P.quenchInfo(p);
    assert.equal(info.canAfford, true);
    assert.equal(info.canQuench, true);
    assert.equal(info.reason, null);

    p.souls = 100000;
    info = P.quenchInfo(p);
    assert.equal(info.cost, cost);
    assert.equal(info.canAfford, true);
    assert.equal(info.canQuench, true);
    assert.equal(info.reason, null);
  }

  // 满级：cost=null, maxed=true, canQuench=false, reason='max'（即使余火充足）
  p.quenchLevel = maxLevel;
  p.souls = 100000;
  assert.deepEqual(P.quenchInfo(p), {
    level: maxLevel, maxLevel, cost: null, maxed: true, canAfford: false, canQuench: false, reason: 'max'
  });
  // 超界等级按满级处理
  p.quenchLevel = maxLevel + 4;
  assert.deepEqual(P.quenchInfo(p), {
    level: maxLevel, maxLevel, cost: null, maxed: true, canAfford: false, canQuench: false, reason: 'max'
  });
  // 非法余火/等级
  assert.deepEqual(P.quenchInfo({ quenchLevel: -2, souls: -100 }), {
    level: 0, maxLevel, cost: base, maxed: false, canAfford: false, canQuench: false, reason: 'souls'
  });
  assert.deepEqual(P.quenchInfo({ quenchLevel: 'x', souls: '100' }), {
    level: 0, maxLevel, cost: base, maxed: false, canAfford: false, canQuench: false, reason: 'souls'
  });
});

test('Progression.applyQuench：成功扣余火升级并计数，失败不改数据，满级与余火不足', () => {
  // 余火不足：失败且不改数据
  const p = P.createProgress({ souls: 79 });
  const snapshot = clone(p);
  assert.deepEqual(P.applyQuench(p), { ok: false, reason: 'souls' });
  assert.deepEqual(p, snapshot);

  // 连续成功 5 次到满级
  p.souls = 1000;
  const costs = [];
  for (let i = 0; i < 5; i++) {
    const before = p.souls;
    const res = P.applyQuench(p);
    assert.deepEqual(res, { ok: true, cost: 80 + i * 50, level: i + 1 });
    assert.equal(p.souls, before - res.cost);
    assert.equal(p.quenchLevel, i + 1);
    assert.equal(p.stats.quenchCount, i + 1);
    costs.push(res.cost);
    // 淬火本身不写成就（由主控调用 refreshUnlocks 结算）
    assert.equal(p.achievements.quench_3, undefined);
  }
  assert.deepEqual(costs, [80, 130, 180, 230, 280]);
  assert.equal(p.souls, 100);
  assert.equal(p.quenchLevel, 5);
  assert.equal(p.stats.quenchCount, 5);

  // 满级后失败且不改数据
  const maxedSnapshot = clone(p);
  assert.deepEqual(P.applyQuench(p), { ok: false, reason: 'max' });
  assert.deepEqual(p, maxedSnapshot);
  p.souls = 99999;
  assert.deepEqual(P.applyQuench(p), { ok: false, reason: 'max' });
  assert.equal(p.quenchLevel, 5);
  assert.equal(p.stats.quenchCount, 5);

  // 3 次淬火后 refreshUnlocks 解锁 quench_3；不误解锁其他成就/技能
  const q = P.createProgress({ souls: 1000 });
  assert.deepEqual(P.applyQuench(q), { ok: true, cost: 80, level: 1 });
  assert.deepEqual(P.applyQuench(q), { ok: true, cost: 130, level: 2 });
  assert.deepEqual(P.applyQuench(q), { ok: true, cost: 180, level: 3 });
  assert.equal(q.quenchLevel, 3);
  assert.equal(q.stats.quenchCount, 3);
  assert.equal(q.souls, 610);
  assert.equal(q.achievements.quench_3, undefined);
  const r = P.refreshUnlocks(q);
  assert.deepEqual(r.newAchievements, ['quench_3']);
  assert.deepEqual(r.newSkills, []);
  assert.deepEqual(r.newPassives, []);
  assert.equal(P.hasSkill(q, 'skyfall'), false);
  assert.equal(q.achievements.combo_10, undefined);

  // 余火刚好够 / 差 1
  const exact = P.createProgress({ souls: 80 });
  assert.deepEqual(P.applyQuench(exact), { ok: true, cost: 80, level: 1 });
  assert.equal(exact.souls, 0);
  assert.equal(exact.stats.quenchCount, 1);
  assert.deepEqual(P.applyQuench(exact), { ok: false, reason: 'souls' });
  assert.equal(exact.quenchLevel, 1);
  assert.equal(exact.stats.quenchCount, 1);

  // 非法入参不抛错
  assert.deepEqual(P.applyQuench(null), { ok: false, reason: 'invalid' });
  assert.deepEqual(P.applyQuench(undefined), { ok: false, reason: 'invalid' });
  // stats 缺失时成功淬火仍正确计数
  const noStats = { souls: 100, quenchLevel: 0 };
  assert.deepEqual(P.applyQuench(noStats), { ok: true, cost: 80, level: 1 });
  assert.equal(noStats.souls, 20);
  assert.equal(noStats.stats.quenchCount, 1);
});

/* ================================================================== *
 * 七、Progression：列表与里程碑步骤
 * ================================================================== */
test('Progression.listSkills / listPassives：按 CONFIG 顺序、含 unlocked 标记、不修改 config', () => {
  const fresh = P.createProgress();
  const skills = P.listSkills(fresh);
  assert.equal(skills.length, 4);
  assert.equal(skills.length, CONFIG.skillOrder.length);
  assert.deepEqual(skills.map((s) => s.id), CONFIG.skillOrder);
  assert.deepEqual(skills.map((s) => s.unlocked), [true, false, false, false]);
  skills.forEach((s, i) => {
    const cfgSkill = CONFIG.skills[s.id];
    assert.equal(s.id, CONFIG.skillOrder[i]);
    assert.equal(s.name, cfgSkill.name);
    assert.equal(s.desc, cfgSkill.desc);
    assert.equal(s.key, cfgSkill.key);
    assert.equal(s.damage, cfgSkill.damage);
    assert.equal(s.cooldown, cfgSkill.cooldown);
    assert.equal(s.unlock.type, cfgSkill.unlock.type);
  });

  const freshPassives = P.listPassives(fresh);
  assert.equal(freshPassives.length, 3);
  assert.equal(freshPassives.length, CONFIG.passiveOrder.length);
  assert.deepEqual(freshPassives.map((s) => s.id), CONFIG.passiveOrder);
  assert.deepEqual(freshPassives.map((s) => s.unlocked), [false, false, false]);
  freshPassives.forEach((s) => {
    const cfgPassive = CONFIG.passives[s.id];
    assert.equal(s.name, cfgPassive.name);
    assert.equal(s.desc, cfgPassive.desc);
    assert.equal(s.unlock.type, cfgPassive.unlock.type);
  });

  // 全部解锁后 unlocked 全为 true
  const p = P.createProgress({
    unlockedSkills: ['ember_slash', 'shadow_raid', 'skyfall', 'finale'],
    unlockedPassives: ['ember_heart', 'counter_ember', 'read_eye']
  });
  const allSkills = P.listSkills(p);
  assert.equal(allSkills.length, 4);
  assert.ok(allSkills.every((s) => s.unlocked === true));
  const allPassives = P.listPassives(p);
  assert.equal(allPassives.length, 3);
  assert.ok(allPassives.every((s) => s.unlocked === true));
  assert.deepEqual(allSkills.map((s) => s.id), CONFIG.skillOrder);
  assert.deepEqual(allPassives.map((s) => s.id), CONFIG.passiveOrder);

  // 返回的是副本：修改返回项不会影响 CONFIG，也不影响后续列表结果
  const skillsSnapshot = JSON.stringify(CONFIG.skills);
  const passivesSnapshot = JSON.stringify(CONFIG.passives);
  allSkills[0].name = 'HACKED';
  allSkills[0].unlock.text = 'HACKED';
  allSkills[0].unlocked = false;
  allPassives[0].name = 'HACKED';
  allPassives[0].effects.maxHp = 9999;
  allPassives[0].effects.damageMul = 9;
  assert.equal(JSON.stringify(CONFIG.skills), skillsSnapshot);
  assert.equal(JSON.stringify(CONFIG.passives), passivesSnapshot);
  assert.equal(CONFIG.passives.ember_heart.name, '余火之心');
  assert.equal(CONFIG.passives.ember_heart.effects.maxHp, 20);
  const again = P.listSkills(p);
  assert.equal(again[0].unlocked, true);
  assert.equal(again[0].name, CONFIG.skills.ember_slash.name);
  assert.equal(P.getStatModifiers(p).maxHp, 20);

  // 非法 progress 也安全：列表长度不变，均视为未解锁
  const nullSkills = P.listSkills(null);
  assert.equal(nullSkills.length, 4);
  assert.equal(nullSkills.filter((s) => s.unlocked).length, 0);
  const nullPassives = P.listPassives(null);
  assert.equal(nullPassives.length, 3);
  assert.equal(nullPassives.filter((s) => s.unlocked).length, 0);
});

test('Progression.listAchievements：按 CONFIG 顺序、value 封顶到 target、progressText 与 unlocked 标记', () => {
  const list0 = P.listAchievements(P.createProgress());
  assert.equal(list0.length, 9);
  assert.equal(list0.length, CONFIG.achievements.length);
  assert.deepEqual(list0.map((a) => a.id), CONFIG.achievements.map((a) => a.id));
  list0.forEach((item, i) => {
    const cfgAch = CONFIG.achievements[i];
    assert.equal(item.id, cfgAch.id);
    assert.equal(item.name, cfgAch.name);
    assert.equal(item.desc, cfgAch.desc);
    assert.equal(item.icon, cfgAch.icon);
    assert.equal(item.metric, cfgAch.metric);
    assert.equal(item.target, cfgAch.target);
    assert.equal(item.unlocked, false);
    assert.equal(item.value, 0);
    assert.equal(item.progressText, '0/' + cfgAch.target);
  });

  const p = P.createProgress({ lore: ['lore_1', 'lore_2', 'lore_3'] });
  p.stats.kills = 5;
  p.stats.rests = 1;
  p.stats.perfectDodges = 2;
  p.stats.maxCombo = 12;
  p.stats.parries = 2;
  p.eliteDefeated = true;
  p.bossDefeated = true;
  p.quenchLevel = 2;

  // refresh 之前：unlocked 仍为 false，但 value/progressText 已反映当前指标
  const before = Object.fromEntries(P.listAchievements(p).map((a) => [a.id, a]));
  assert.equal(before.first_blood.value, 1); // 5 封顶到 1
  assert.equal(before.first_blood.progressText, '1/1');
  assert.equal(before.first_blood.unlocked, false);
  assert.equal(before.first_rest.value, 1);
  assert.equal(before.first_rest.progressText, '1/1');
  assert.equal(before.perfect_dodge_1.value, 1);
  assert.equal(before.perfect_dodge_1.progressText, '1/1');
  assert.equal(before.combo_10.value, 10); // 12 封顶到 10
  assert.equal(before.combo_10.progressText, '10/10');
  assert.equal(before.parry_3.value, 2);
  assert.equal(before.parry_3.progressText, '2/3');
  assert.equal(before.elite_sentinel.value, 1);
  assert.equal(before.elite_sentinel.progressText, '1/1');
  assert.equal(before.boss_slayer.value, 1);
  assert.equal(before.boss_slayer.progressText, '1/1');
  assert.equal(before.lore_3.value, 3);
  assert.equal(before.lore_3.progressText, '3/3');
  assert.equal(before.quench_3.value, 2);
  assert.equal(before.quench_3.progressText, '2/3');

  // refresh 之后：已记录的成就 unlocked=true（parry_3、quench_3 未达标仍为 false）
  const r = P.refreshUnlocks(p);
  assert.deepEqual(r.newAchievements, ['first_blood', 'first_rest', 'perfect_dodge_1', 'combo_10', 'elite_sentinel', 'boss_slayer', 'lore_3']);
  const after = P.listAchievements(p);
  const byId = Object.fromEntries(after.map((a) => [a.id, a]));
  const expectedUnlocked = ['combo_10', 'elite_sentinel', 'boss_slayer', 'first_blood', 'first_rest', 'lore_3', 'perfect_dodge_1'];
  assert.deepEqual(after.filter((a) => a.unlocked).map((a) => a.id).sort(), expectedUnlocked.slice().sort());
  assert.equal(byId.parry_3.unlocked, false);
  assert.equal(byId.parry_3.progressText, '2/3');
  assert.equal(byId.quench_3.unlocked, false);
  assert.equal(byId.quench_3.progressText, '2/3');
  assert.equal(byId.combo_10.unlocked, true);
  assert.equal(byId.combo_10.value, 10);
  assert.equal(byId.combo_10.progressText, '10/10');

  // 待解锁时按文字进度展示
  const partial = P.createProgress();
  partial.stats.parries = 2;
  const parryEntry = P.listAchievements(partial).find((a) => a.id === 'parry_3');
  assert.equal(parryEntry.unlocked, false);
  assert.equal(parryEntry.value, 2);
  assert.equal(parryEntry.progressText, '2/3');
  partial.stats.parries = 3;
  P.refreshUnlocks(partial);
  const parryDone = P.listAchievements(partial).find((a) => a.id === 'parry_3');
  assert.equal(parryDone.unlocked, true);
  assert.equal(parryDone.value, 3);
  assert.equal(parryDone.progressText, '3/3');

  // 返回副本：修改不会影响 CONFIG
  const snapshot = JSON.stringify(CONFIG.achievements);
  after[0].name = 'HACKED';
  after[0].desc = 'HACKED';
  assert.equal(JSON.stringify(CONFIG.achievements), snapshot);
  assert.equal(CONFIG.achievements[0].name, '初次熄灭');
  assert.equal(P.listAchievements(partial)[0].name, '初次熄灭');

  // 非法 progress 安全
  assert.equal(P.listAchievements(null).length, 9);
  assert.ok(P.listAchievements(null).every((a) => a.unlocked === false));
});

test('Progression.milestoneSteps：返回 awaken/elite_sentinel/combo_10/boss_slayer/boss_parry_2 的完成状态', () => {
  const fresh = P.createProgress();
  const steps0 = P.milestoneSteps(fresh);
  assert.equal(steps0.length, 5);
  assert.deepEqual(steps0.map((s) => s.id), ['awaken', 'elite_sentinel', 'combo_10', 'boss_slayer', 'boss_parry_2']);

  const by0 = Object.fromEntries(steps0.map((s) => [s.id, s]));
  assert.equal(by0.awaken.done, true);
  assert.equal(by0.awaken.value, 1);
  assert.equal(by0.awaken.target, 1);
  assert.equal(by0.awaken.name, CONFIG.milestones.awaken.name);
  assert.equal(by0.elite_sentinel.done, false);
  assert.equal(by0.elite_sentinel.name, CONFIG.achievements.find((a) => a.id === 'elite_sentinel').name);
  assert.equal(by0.combo_10.done, false);
  assert.equal(by0.combo_10.value, 0);
  assert.equal(by0.combo_10.target, 10);
  assert.equal(by0.boss_slayer.done, false);
  assert.equal(by0.boss_parry_2.done, false);
  assert.equal(by0.boss_parry_2.value, 0);
  assert.equal(by0.boss_parry_2.target, CONFIG.bossChallenge.target);
  assert.equal(by0.boss_parry_2.name, CONFIG.bossChallenge.name);

  // 部分进度
  const p = P.createProgress();
  p.stats.maxCombo = 6;
  let by = Object.fromEntries(P.milestoneSteps(p, { bossParryCount: 1 }).map((s) => [s.id, s]));
  assert.equal(by.combo_10.done, false);
  assert.equal(by.combo_10.value, 6);
  assert.equal(by.combo_10.target, 10);
  assert.equal(by.boss_parry_2.done, false);
  assert.equal(by.boss_parry_2.value, 1);
  assert.equal(by.boss_parry_2.target, 2);

  // 全部达成（value 封顶到 target）
  p.stats.maxCombo = 15;
  p.eliteDefeated = true;
  p.bossDefeated = true;
  by = Object.fromEntries(P.milestoneSteps(p, { bossParryCount: 3 }).map((s) => [s.id, s]));
  assert.equal(by.awaken.done, true);
  assert.equal(by.elite_sentinel.done, true);
  assert.equal(by.elite_sentinel.value, 1);
  assert.equal(by.combo_10.done, true);
  assert.equal(by.combo_10.value, 10);
  assert.equal(by.boss_slayer.done, true);
  assert.equal(by.boss_slayer.value, 1);
  assert.equal(by.boss_parry_2.done, true);
  assert.equal(by.boss_parry_2.value, 2);

  // refresh 后 elite_sentinel 成就记录为 true，不额外写入 milestones.elite_sentinel（config.milestones 仅 awaken）
  P.refreshUnlocks(p, { bossParryCount: 3 });
  assert.equal(p.achievements.elite_sentinel, true);
  assert.equal(p.milestones.elite_sentinel, undefined);
  assert.equal(Object.fromEntries(P.milestoneSteps(p).map((s) => [s.id, s])).elite_sentinel.done, true);

  // 非法 progress 安全
  const stepsNull = P.milestoneSteps(null);
  assert.equal(stepsNull.length, 5);
  assert.equal(Object.fromEntries(stepsNull.map((s) => [s.id, s])).awaken.done, true);
  assert.equal(Object.fromEntries(stepsNull.map((s) => [s.id, s])).boss_parry_2.done, false);
});

/* ================================================================== *
 * 八、端到端：Storage + Progression 串联
 * ================================================================== */
test('端到端：完成一场 Boss 战后的成长存档可保存并原样读回', () => {
  const { adapter, data } = createAdapter();
  let clock = 10000;
  const storage = new AV.Storage({ adapter, now: () => clock });

  const save = AV.defaultSave(0);
  const progress = save.progress;
  progress.started = true;
  progress.stats.kills = 4;
  progress.stats.rests = 1;
  progress.stats.perfectDodges = 1;
  progress.stats.parries = 3;
  progress.stats.maxCombo = 10;
  progress.stats.bossAttempts = 1;
  progress.stats.bossDefeats = 1;
  progress.stats.totalSoulsEarned = 300;
  progress.souls = 300;
  progress.eliteDefeated = true;
  progress.bossDefeated = true;
  progress.checkpointIndex = 2;
  progress.lore = ['lore_1', 'lore_2', 'lore_3'];

  let r = AV.Progression.refreshUnlocks(progress, { bossParryCount: 2 });
  assert.deepEqual(r.newSkills, ['shadow_raid', 'skyfall', 'finale']);
  assert.deepEqual(r.newPassives, ['ember_heart', 'counter_ember', 'read_eye']);
  // 3 次淬火消耗 390 > 300，只能淬火 2 次（80 + 130 = 210）
  assert.deepEqual(AV.Progression.applyQuench(progress), { ok: true, cost: 80, level: 1 });
  assert.deepEqual(AV.Progression.applyQuench(progress), { ok: true, cost: 130, level: 2 });
  assert.equal(progress.souls, 90);
  assert.deepEqual(AV.Progression.applyQuench(progress), { ok: false, reason: 'souls' });
  r = AV.Progression.refreshUnlocks(progress, { bossParryCount: 2 });
  assert.deepEqual(r, emptyResult()); // 淬火 2 次未到 quench_3

  assert.equal(storage.save(save), true);
  assert.equal(save.createdAt, 10000);
  assert.equal(save.updatedAt, 10000);
  assert.equal([...data.keys()].length, 1);

  clock = 20000;
  const loaded = storage.load();
  assert.equal(loaded.updatedAt, 10000);
  assert.deepEqual(loaded, AV.normalizeSave({ ...save, createdAt: 10000, updatedAt: 10000 }, 0));
  assert.equal(loaded.progress.quenchLevel, 2);
  assert.equal(loaded.progress.souls, 90);
  assert.deepEqual(loaded.progress.unlockedSkills, ['ember_slash', 'shadow_raid', 'skyfall', 'finale']);
  assert.deepEqual(loaded.progress.unlockedPassives, ['ember_heart', 'counter_ember', 'read_eye']);
  assert.deepEqual(loaded.progress.milestones, { awaken: true, boss_parry_2: true });
  assert.deepEqual(AV.Progression.getStatModifiers(loaded.progress), {
    maxHp: 20, damageMul: 0.1, parryWindowMul: 0.25, parryStamina: 10, parryHeal: 6, perfectDodgeRefund: 8
  });
  assert.equal(AV.Progression.listSkills(loaded.progress).filter((s) => s.unlocked).length, 4);
  assert.equal(AV.Progression.listPassives(loaded.progress).filter((s) => s.unlocked).length, 3);
  assert.equal(AV.Progression.listAchievements(loaded.progress).filter((a) => a.unlocked).length, 8); // 除 quench_3 外全部解锁
});
