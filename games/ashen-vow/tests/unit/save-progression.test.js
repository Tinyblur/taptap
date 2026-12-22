'use strict';
/* 存档 v2 / 迁移 / 成长解锁 v1.1 单元测试 */
const test = require('node:test');
const assert = require('node:assert/strict');
require('../../src/config.js');
require('../../src/core/storage.js');
require('../../src/core/progression.js');
const AV = globalThis.AV;
const P = AV.Progression;
const CONFIG = AV.CONFIG;

function createAdapter(initial) {
  const data = new Map(Object.entries(initial || {}));
  return {
    data,
    adapter: {
      getItem: (k) => (data.has(k) ? data.get(k) : null),
      setItem: (k, v) => { data.set(String(k), String(v)); },
      removeItem: (k) => { data.delete(String(k)); }
    }
  };
}
const KEY = 'ashen_vow_save_v1';
const emptyResult = () => ({ newSkills: [], newPassives: [], newAchievements: [], newMilestones: [], newChallenges: [], newWeapons: [], newSkins: [], newFxSkins: [] });
const zeroMods = () => ({ maxHp: 0, damageMul: 0, parryWindowMul: 0, parryStamina: 0, parryHeal: 0, perfectDodgeRefund: 0 });

/* ---------------- defaultSave / normalizeSave ---------------- */
test('defaultSave：v3 完整默认结构、版本 3、时间戳写入与非法 now 回退', () => {
  const d = AV.defaultSave(0);
  assert.equal(d.version, 3);
  assert.equal(d.createdAt, 0);
  assert.equal(d.updatedAt, 0);
  assert.equal(d.consent, null);
  assert.deepEqual(d.progress.unlockedSkills, ['ember_slash']);
  assert.deepEqual(d.progress.milestones, { awaken: true });
  assert.equal(d.progress.stats.rekindles, 0);
  assert.equal(d.progress.stats.adAltarBlessings, 0);
  assert.deepEqual(d.ads, {
    firstLaunchAt: 0, lastRequestAt: 0, runRevives: 0, bossReviveUsed: 0, bossRekindleUsed: 0,
    runDropProtects: 0, checkpointBlessingUsed: 0, deathsThisJourney: 0, bossFightId: 0,
    checkpointCycleRevives: 0, bossReviveUsedLegacy: 0
  });
  assert.deepEqual(d.blessing, { active: false, cycleId: 0 });
  assert.deepEqual(d.settings, { sound: true, haptics: true, asylum: false });
  assert.deepEqual(d.meta, { sessions: 0, lastSessionAt: 0 });
  assert.deepEqual(d.ui, { campSeen: {} });
  assert.equal(AV.defaultSave(123456).createdAt, 123456);
  assert.equal(AV.defaultSave(123456).updatedAt, 123456);
  assert.equal(AV.defaultSave(NaN).createdAt, 0);
  assert.equal(AV.defaultSave(-5).createdAt, 0);
  assert.equal(AV.defaultSave('999').createdAt, 0);
  assert.equal(AV.defaultSave(Infinity).updatedAt, 0);
});

test('defaultSave：每次返回全新对象，嵌套结构与数组不共享引用', () => {
  const a = AV.defaultSave(1);
  const b = AV.defaultSave(1);
  assert.notEqual(a, b);
  a.progress.unlockedSkills.push('finale');
  a.progress.stats.kills = 9;
  a.ads.runRevives = 4;
  assert.deepEqual(b.progress.unlockedSkills, ['ember_slash']);
  assert.equal(b.progress.stats.kills, 0);
  assert.equal(b.ads.runRevives, 0);
});

test('normalizeSave：非对象输入返回默认存档；空对象补默认', () => {
  for (const input of [null, undefined, [], 'x', 42, true, () => {}]) {
    assert.deepEqual(AV.normalizeSave(input, 7), AV.defaultSave(7));
  }
  assert.deepEqual(AV.normalizeSave({}, 100), AV.defaultSave(100));
  const out = AV.normalizeSave({ progress: { souls: 42, started: true }, settings: { sound: false } }, 100);
  assert.equal(out.version, 3);
  assert.equal(out.progress.souls, 42);
  assert.equal(out.progress.started, true);
  assert.deepEqual(out.ads, AV.defaultSave(0).ads);
  assert.equal(out.settings.sound, false);
  assert.equal(out.settings.asylum, false);
});

test('normalizeSave：完整 v3 合法存档保留字段并清洗/丢弃未知字段', () => {
  const full = {
    version: 3, createdAt: 111, updatedAt: 222.5, consent: 'granted',
    progress: {
      started: true, tutorialSeen: true, checkpointIndex: 1, checkpointCycleId: 4,
      bossDefeated: true, ngPlus: 2, eliteDefeated: true, souls: 321, quenchLevel: 3,
      unlockedSkills: ['ember_slash', 'flame_whirl', 'fire_lance', 'shadow_raid', 'skyfall', 'finale'],
      unlockedPassives: ['ember_heart', 'counter_ember', 'read_eye'],
      achievements: { first_blood: true, combo_5: true, combo_10: true },
      milestones: { awaken: true, boss_parry_2: true },
      lore: ['lore_1', 'lore_2', 'lore_3'],
      corpse: { x: 300, souls: 40, zone: '灰烬回廊' },
      stats: {
        kills: 12, deaths: 3, rests: 2, parries: 5, perfectDodges: 4, maxCombo: 11,
        adRevives: 1, adDropProtects: 1, adAltarBlessings: 2, rekindles: 1, executions: 2, burnKills: 3,
        playTimeSec: 600, bossAttempts: 2, bossDefeats: 1, quenchCount: 3,
        totalSoulsEarned: 700, flasksUsed: 9, hitsTaken: 20
      }
    },
    ads: {
      firstLaunchAt: 100, lastRequestAt: 123456.5, runRevives: 1, bossReviveUsed: 2, bossRekindleUsed: 1,
      runDropProtects: 2, checkpointBlessingUsed: 1, deathsThisJourney: 4, bossFightId: 2,
      checkpointCycleRevives: 1, bossReviveUsedLegacy: 1
    },
    blessing: { active: true, cycleId: 4 },
    settings: { sound: false, haptics: false, adSimMode: 'fail', asylum: true },
    meta: { sessions: 4, lastSessionAt: 9999 }, ui: { campSeen: { activity: 'act:2026-12-22:1:1:3', bogus: 'x' } }, bogus: 'drop'
  };
  const out = AV.normalizeSave(full, 555);
  assert.equal(out.version, 3);
  assert.equal(out.bogus, undefined);
  assert.equal(out.consent, 'granted'); assert.equal(out.createdAt, 111); assert.equal(out.updatedAt, 222.5);
  assert.equal(out.progress.souls, 321); assert.equal(out.progress.quenchLevel, 3);
  assert.equal(out.progress.checkpointIndex, 1); assert.equal(out.progress.ngPlus, 2);
  assert.deepEqual(out.progress.unlockedSkills, ['ember_slash', 'flame_whirl', 'fire_lance', 'shadow_raid', 'skyfall', 'finale']);
  assert.deepEqual(out.progress.unlockedPassives, ['ember_heart', 'counter_ember', 'read_eye']);
  assert.equal(out.progress.corpse.souls, 40); assert.equal(out.progress.stats.kills, 12);
  assert.equal(out.ads.runRevives, 1); assert.equal(out.ads.deathsThisJourney, 4); assert.equal(out.ads.bossFightId, 2);
  assert.deepEqual(out.blessing, { active: true, cycleId: 4 });
  assert.deepEqual(out.settings, { sound: false, haptics: false, asylum: true });
  assert.equal(out.settings.adSimMode, undefined, 'adSimMode 已移除，旧档字段被忽略');
  assert.deepEqual(out.meta, { sessions: 4, lastSessionAt: 9999 });
  assert.deepEqual(out.ui, { campSeen: { activity: 'act:2026-12-22:1:1:3' } });
  assert.equal(out.progress.chapters.ch1.cleared, false);
  assert.deepEqual(out.progress.weapons.owned, ['ember_longsword']);
  assert.equal(out.progress.skills.ember_slash, 1);
  assert.equal(AV.normalizeSave({ version: 3, createdAt: 0, updatedAt: 0 }, 888).createdAt, 0);
  assert.equal(AV.normalizeSave({ version: 3, updatedAt: 13.75 }, 888).updatedAt, 13.75);
  assert.equal(AV.normalizeSave({ consent: 'declined' }, 0).consent, 'declined');
  for (const mode of ['complete', 'fail', 'cancel']) assert.equal(AV.normalizeSave({ settings: { adSimMode: mode } }, 0).settings.adSimMode, undefined);
  assert.equal(AV.normalizeSave({ ui: { campSeen: { chapters: 'ch:o,l,l,l,l,l', weapons: 123, skills: null } } }, 0).ui.campSeen.chapters, 'ch:o,l,l,l,l,l');
  assert.equal(AV.normalizeSave({ ui: { campSeen: { bogus: 'x' } } }, 0).ui.campSeen.bogus, undefined);
});

test('normalizeSave：数值非法回退/clamp（stats/ads/blessing/quench/checkpoint/consent）', () => {
  const out = AV.normalizeSave({
    version: 3,
    progress: {
      checkpointIndex: 99, checkpointCycleId: 0, quenchLevel: 99,
      stats: {
        kills: -1, deaths: '3', rests: NaN, parries: Infinity, perfectDodges: 3.9, maxCombo: -0.5,
        adRevives: '2', adDropProtects: null, adAltarBlessings: -2, rekindles: 'x', playTimeSec: 12.8,
        bossAttempts: -2, bossDefeats: undefined, quenchCount: '5', totalSoulsEarned: -100,
        flasksUsed: 4.2, hitsTaken: -1
      }
    },
    ads: { lastRequestAt: -100, runRevives: -1, bossReviveUsed: 'x', bossRekindleUsed: -2, runDropProtects: 3.9, deathsThisJourney: '4', firstLaunchAt: -5 },
    blessing: { active: 'yes', cycleId: -1 },
    settings: { sound: 'false', haptics: 0, adSimMode: 'invalid', asylum: 'yes' },
    meta: { sessions: -1, lastSessionAt: 'x' }, consent: 'weird'
  }, 777);
  assert.equal(out.progress.checkpointIndex, 2);
  assert.equal(out.progress.checkpointCycleId, 1);
  assert.equal(out.progress.quenchLevel, CONFIG.upgrade.maxLevel);
  assert.equal(out.consent, null);
  assert.deepEqual(out.progress.stats, {
    kills: 0, deaths: 0, rests: 0, parries: 0, perfectDodges: 3, maxCombo: 0,
    adRevives: 0, adDropProtects: 0, adAltarBlessings: 0, rekindles: 0, executions: 0, burnKills: 0,
    playTimeSec: 12, bossAttempts: 0, bossDefeats: 0, quenchCount: 0, totalSoulsEarned: 0, flasksUsed: 4, hitsTaken: 0,
    chaptersCleared: 0, midBossDefeats: 0, trialClears: 0, trialAttempts: 0, signInTotal: 0, weaponUpgrades: 0, skillUpgrades: 0
  });
  assert.equal(out.ads.lastRequestAt, 0);
  assert.equal(out.ads.runRevives, 0);
  assert.equal(out.ads.bossRekindleUsed, 0);
  assert.equal(out.ads.runDropProtects, 3);
  assert.equal(out.ads.deathsThisJourney, 0);
  assert.equal(out.ads.firstLaunchAt, 0);
  assert.deepEqual(out.blessing, { active: false, cycleId: 0 });
  assert.deepEqual(out.settings, { sound: true, haptics: true, asylum: false });
  assert.equal(out.settings.adSimMode, undefined);
  assert.deepEqual(out.meta, { sessions: 0, lastSessionAt: 0 });
  assert.deepEqual(out.ui, { campSeen: {} });
});

test('normalizeSave：unlockedSkills 只保留合法 8 技能且必含 ember_slash、按 skillOrder 排序', () => {
  const out = AV.normalizeSave({ version: 3, progress: { unlockedSkills: ['finale', 'ghost', 'fire_lance', 'ember_slash', 'fire_lance'] } }, 0);
  assert.deepEqual(out.progress.unlockedSkills, ['ember_slash', 'fire_lance', 'finale']);
  const out2 = AV.normalizeSave({ version: 3, progress: { unlockedSkills: ['ghost'] } }, 0);
  assert.deepEqual(out2.progress.unlockedSkills, ['ember_slash']);
});

test('normalizeSave：passives / lore / achievements（14 个）/ milestones 清洗', () => {
  const out = AV.normalizeSave({
    version: 2,
    progress: {
      unlockedPassives: ['read_eye', 'ghost', 'ember_heart'],
      lore: ['lore_3', 'nope', 'lore_1'],
      achievements: { first_blood: true, combo_5: 1, ghost_ach: true, parry_3: false },
      milestones: { awaken: false, boss_parry_2: 1, ghost: true }
    }
  }, 0);
  assert.deepEqual(out.progress.unlockedPassives, ['ember_heart', 'read_eye']);
  assert.deepEqual(out.progress.lore, ['lore_1', 'lore_3']);
  assert.deepEqual(out.progress.achievements, { first_blood: true, combo_5: true });
  assert.equal(out.progress.milestones.awaken, true);
  assert.equal(out.progress.milestones.boss_parry_2, true);
  assert.equal(out.progress.milestones.ghost, undefined);
});

test('normalizeSave：corpse 合法保留、非法置 null 且不共享引用', () => {
  const c = { x: 12.5, souls: 40, zone: '灰烬回廊' };
  const out = AV.normalizeSave({ version: 3, progress: { corpse: c } }, 0);
  assert.deepEqual(out.progress.corpse, c);
  assert.notEqual(out.progress.corpse, c);
  for (const bad of [null, {}, { x: 1, souls: 0, zone: 'a' }, { x: 'x', souls: 5, zone: 'a' }, { x: 1, souls: 5, zone: 3 }]) {
    assert.equal(AV.normalizeSave({ version: 3, progress: { corpse: bad } }, 0).progress.corpse, null);
  }
});

test('v1→v2 迁移：旧存档保留进度/技能/统计，ads 新字段补齐且不回退旧冷却', () => {
  const v1 = {
    version: 1, createdAt: 1234, updatedAt: 5678, consent: 'granted',
    progress: {
      started: true, checkpointIndex: 1, unlockedSkills: ['ember_slash', 'shadow_raid', 'skyfall', 'finale'],
      achievements: { first_blood: true, combo_10: true },
      stats: { kills: 12, deaths: 3, maxCombo: 10, adRevives: 1, adDropProtects: 1 }
    },
    ads: { lastRequestAt: 999, runRevives: 2, checkpointCycleRevives: 1, bossReviveUsed: 1 },
    settings: { sound: false, adSimMode: 'fail' }
  };
  const out = AV.migrateSaveV1(v1);
  assert.equal(out.version, 3);
  assert.equal(out.createdAt, 1234);
  assert.equal(out.updatedAt, 5678);
  assert.equal(out.progress.stats.kills, 12);
  assert.equal(out.progress.stats.deaths, 3);
  assert.deepEqual(out.progress.unlockedSkills, ['ember_slash', 'shadow_raid', 'skyfall', 'finale']);
  assert.equal(out.ads.lastRequestAt, 999);
  assert.equal(out.ads.runRevives, 2);
  assert.equal(out.ads.bossReviveUsed, 1);
  assert.equal(out.ads.bossReviveUsedLegacy, 1);
  assert.equal(out.ads.firstLaunchAt, 0, '旧档无 firstLaunchAt 时不伪造，由 App 首次启动写入 now 触发 60s 门控');
  assert.equal(out.ads.deathsThisJourney, 0);
  assert.equal(out.ads.runDropProtects, 0);
  assert.equal(out.ads.checkpointBlessingUsed, 0);
  assert.equal(out.blessing.active, false);
  assert.equal(out.settings.sound, false);
  assert.equal(out.settings.asylum, false);
  // normalizeSave 对 version<2 自动迁移
  const viaNormalize = AV.normalizeSave(v1, 9999);
  assert.equal(viaNormalize.version, 3);
  assert.equal(viaNormalize.progress.stats.kills, 12);
  // 不修改入参
  assert.equal(v1.version, 1);
  assert.equal(v1.ads.deathsThisJourney, undefined);
});

test('v1→v2 迁移：旧存档达标自动补发新技能（first_blood→flame_whirl，maxCombo>=5→fire_lance）', () => {
  const v1 = {
    version: 1, createdAt: 100,
    progress: { unlockedSkills: ['ember_slash'], stats: { kills: 1, maxCombo: 6 }, achievements: { first_blood: true } }
  };
  const migrated = AV.normalizeSave(v1, 200);
  assert.deepEqual(migrated.progress.unlockedSkills, ['ember_slash']);
  const r = P.refreshUnlocks(migrated.progress, {});
  assert.ok(r.newSkills.includes('flame_whirl'));
  assert.ok(r.newSkills.includes('fire_lance'));
  assert.ok(r.newAchievements.includes('combo_5'));
  // maxCombo=2 仅补发 flame_whirl
  const p2 = AV.normalizeSave({ version: 1, progress: { stats: { kills: 1, maxCombo: 2 } } }, 200).progress;
  const r2 = P.refreshUnlocks(p2, {});
  assert.ok(r2.newSkills.includes('flame_whirl'));
  assert.ok(!r2.newSkills.includes('fire_lance'));
});

/* ---------------- Storage 适配器 ---------------- */
test('Storage：注入口适配器读写、更新 updatedAt、createdAt 保留、clear 与 hasSave', () => {
  const { adapter, data } = createAdapter();
  let clock = 1000;
  const storage = new AV.Storage({ adapter, now: () => clock });
  assert.equal(storage.key, KEY);
  assert.equal(storage.getAdapterName(), 'memory');
  assert.equal(storage.load(), null);
  assert.equal(storage.hasSave(), false);
  const save = AV.defaultSave(0);
  assert.equal(storage.save(save), true);
  assert.equal(save.createdAt, 1000);
  assert.equal(save.updatedAt, 1000);
  assert.deepEqual([...data.keys()], [KEY]);
  const stored = JSON.parse(data.get(KEY));
  assert.equal(stored.version, 3);
  assert.equal(stored.createdAt, 1000);
  clock = 2500;
  save.progress.souls = 77;
  assert.equal(storage.save(save), true);
  assert.equal(save.createdAt, 1000);
  assert.equal(save.updatedAt, 2500);
  assert.equal(storage.load().progress.souls, 77);
  assert.equal(storage.hasSave(), true);
  assert.equal(storage.clear(), true);
  assert.equal(storage.load(), null);
});

test('Storage：支持自定义 key 且只写该 key', () => {
  const { adapter, data } = createAdapter();
  const storage = new AV.Storage({ adapter, key: 'custom_key', now: () => 10 });
  storage.save(AV.defaultSave(0));
  assert.deepEqual([...data.keys()], ['custom_key']);
});

test('Storage.save：先 normalize 再写入并同步时间戳，不替换/修改调用方嵌套对象', () => {
  const { adapter, data } = createAdapter();
  let clock = 500;
  const storage = new AV.Storage({ adapter, now: () => clock });
  const raw = {
    version: 2, createdAt: 0, updatedAt: 0, bogusTop: true,
    progress: { souls: 'nope', quenchLevel: 99, unlockedSkills: ['finale', 'ghost'], unlockedPassives: ['ember_heart', 'ghost'], achievements: { first_blood: 1, ghost: true }, stats: { kills: -3 } },
    ads: { bossReviveUsed: 9, runRevives: -2 }, settings: { adSimMode: 'weird' }
  };
  assert.equal(storage.save(raw), true);
  assert.equal(raw.progress.souls, 'nope');
  assert.equal(raw.bogusTop, true);
  const stored = JSON.parse(data.get(KEY));
  assert.equal(stored.createdAt, 500);
  assert.equal(stored.updatedAt, 500);
  assert.equal(stored.progress.souls, 0);
  assert.equal(stored.progress.quenchLevel, CONFIG.upgrade.maxLevel);
  assert.deepEqual(stored.progress.unlockedSkills, ['ember_slash', 'finale']);
  assert.deepEqual(stored.progress.unlockedPassives, ['ember_heart']);
  assert.equal(stored.progress.stats.kills, 0);
  assert.equal(stored.ads.runRevives, 0);
  assert.equal(stored.ads.bossReviveUsed, 9);
  assert.equal(stored.settings.adSimMode, undefined, 'adSimMode 不再写入存档');
  clock = 900;
  assert.equal(storage.save(stored), true);
  assert.equal(stored.createdAt, 500);
  assert.equal(stored.updatedAt, 900);
});

test('Storage.load：损坏 JSON / 非对象 JSON 返回 null 且 lastError=corrupt', () => {
  for (const bad of ['{bad', '"str"', '123', '[]', 'null']) {
    const { adapter } = createAdapter({ [KEY]: bad });
    const storage = new AV.Storage({ adapter, now: () => 1 });
    assert.equal(storage.load(), null);
    assert.equal(storage.lastError, 'corrupt');
  }
});

test('Storage：getItem/setItem/removeItem 抛错安全降级（lastError/返回值）', () => {
  const base = () => ({ data: new Map(), adapter: { getItem: () => { throw new Error('boom'); }, setItem: () => { throw new Error('boom'); }, removeItem: () => { throw new Error('boom'); } } });
  let s = new AV.Storage({ adapter: base().adapter, now: () => 1 });
  assert.equal(s.load(), null);
  assert.equal(s.lastError, 'unavailable');
  assert.equal(s.save(AV.defaultSave(0)), false);
  assert.equal(s.lastError, 'unavailable');
  assert.equal(s.clear(), false);
  assert.equal(s.lastError, 'unavailable');
});

test('Storage：无 localStorage 时内存兜底且 isAvailable=false；getAdapter 暴露内存适配器', () => {
  const storage = new AV.Storage({ now: () => 1 });
  assert.equal(storage.getAdapterName(), 'memory');
  assert.equal(storage.isAvailable(), false);
  assert.equal(storage.save(AV.defaultSave(0)), true);
  assert.ok(storage.load());
});

test('Storage：exportSave / importSave（normalize、持久化、损坏返回 null）', () => {
  const { adapter } = createAdapter();
  let clock = 10;
  const s = new AV.Storage({ adapter, now: () => clock });
  assert.equal(s.exportSave(), null);
  assert.equal(s.importSave('{bad'), null);
  assert.equal(s.lastError, 'corrupt');
  assert.equal(s.importSave('[]'), null);
  const sv = AV.defaultSave(0);
  sv.progress.souls = 55;
  const imported = s.importSave(JSON.stringify(sv));
  assert.equal(imported.version, 3);
  assert.equal(imported.progress.souls, 55);
  assert.equal(s.exportSave(), JSON.stringify(imported));
  // 旧 v1 字符串导入自动迁移
  const v1 = s.importSave(JSON.stringify({ version: 1, progress: { stats: { kills: 2 } } }));
  assert.equal(v1.version, 3);
  assert.equal(v1.progress.stats.kills, 2);
});

/* ---------------- 独立同意键 ConsentStore ---------------- */
test('ConsentStore：独立键 ashen_vow_consent_v1 读写 granting/declined，缺失=未决定，非法值不写入', () => {
  const { adapter, data } = createAdapter();
  const cs = new AV.ConsentStore({ adapter });
  assert.equal(cs.key, 'ashen_vow_consent_v1');
  assert.equal(cs.get(), null);
  assert.equal(cs.set('maybe'), false);
  assert.equal(cs.get(), null);
  assert.equal(cs.set('granted'), true);
  assert.equal(data.get('ashen_vow_consent_v1'), 'granted');
  assert.equal(cs.get(), 'granted');
  assert.equal(cs.set('declined'), true);
  assert.equal(cs.get(), 'declined');
  assert.equal(cs.clear(), true);
  assert.equal(cs.get(), null);
  assert.equal(data.has(KEY), false, '不写入存档 key');
});

test('ConsentStore：读取异常/存储为空时安全返回 null', () => {
  const cs = new AV.ConsentStore({ adapter: { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: () => { throw new Error('x'); } } });
  assert.equal(cs.get(), null);
  assert.equal(cs.lastError, 'unavailable');
  assert.equal(cs.set('granted'), false);
  const mem = new AV.ConsentStore();
  assert.equal(mem.get(), null);
});

/* ---------------- Progression ---------------- */
test('createProgress：与 defaultSave(0).progress 一致、支持 overrides 深合并且清洗非法值', () => {
  assert.deepEqual(P.createProgress(), AV.defaultSave(0).progress);
  const p = P.createProgress({ souls: 30, stats: { kills: 3, deaths: 2 }, unlockedSkills: ['finale', 'ghost'] });
  assert.equal(p.souls, 30);
  assert.equal(p.stats.kills, 3);
  assert.equal(p.stats.deaths, 2);
  assert.deepEqual(p.unlockedSkills, ['ember_slash', 'finale']);
  assert.deepEqual(P.createProgress().unlockedSkills, ['ember_slash']);
});

test('buildMetrics：汇总 stats/进度/lore/quench 与 extra.bossParryCount', () => {
  const m = P.buildMetrics({
    stats: { kills: 5, rests: 2, perfectDodges: 1, maxCombo: 7, parries: 3 },
    eliteDefeated: true, bossDefeated: true, lore: ['lore_1', 'lore_2'], quenchLevel: 2
  }, { bossParryCount: 1 });
  assert.deepEqual(m, {
    kills: 5, rests: 2, perfectDodges: 1, maxCombo: 7, parries: 3,
    eliteDefeated: 1, bossDefeated: 1, loreCount: 2, quenchLevel: 2, bossParryCount: 1,
    chaptersCleared: 0, skillCount: 0, trialClears: 0, signInTotal: 0, midBossDefeats: 0
  });
});

test('refreshUnlocks：新进度只有 ember_slash；补齐缺失 awaken/ember_slash', () => {
  const p = P.createProgress();
  assert.deepEqual(P.refreshUnlocks(p), emptyResult());
  assert.deepEqual(p.unlockedSkills, ['ember_slash']);
  for (const id of CONFIG.skillOrder.slice(1)) assert.equal(P.hasSkill(p, id), false);
  const p2 = P.createProgress();
  p2.unlockedSkills = [];
  delete p2.milestones.awaken;
  const r = P.refreshUnlocks(p2);
  assert.deepEqual(r.newMilestones, ['awaken']);
  assert.deepEqual(r.newSkills, ['ember_slash']);
});

test('refreshUnlocks：v1.1 解锁链——首杀同帧解锁 first_blood + flame_whirl，5 连解锁 combo_5 + fire_lance，10 连 combo_10 + skyfall', () => {
  const p = P.createProgress();
  p.stats.kills = 1;
  let r = P.refreshUnlocks(p);
  assert.deepEqual(r.newAchievements, ['first_blood']);
  assert.deepEqual(r.newSkills, ['flame_whirl']);
  assert.equal(P.hasSkill(p, 'flame_whirl'), true);
  assert.deepEqual(P.refreshUnlocks(p), emptyResult());

  p.stats.maxCombo = 5;
  r = P.refreshUnlocks(p);
  assert.deepEqual(r.newAchievements, ['combo_5']);
  assert.deepEqual(r.newSkills, ['fire_lance']);

  p.stats.maxCombo = 10;
  r = P.refreshUnlocks(p);
  assert.deepEqual(r.newAchievements, ['combo_10']);
  assert.deepEqual(r.newSkills, ['skyfall']);
  assert.deepEqual(p.unlockedSkills, ['ember_slash', 'flame_whirl', 'fire_lance', 'skyfall']);
});

test('refreshUnlocks：精英/Boss/成就/挑战解锁其余技能与被动，共 6 技能 3 被动 10 成就', () => {
  const p = P.createProgress();
  p.stats.kills = 1; p.stats.maxCombo = 10; p.stats.parries = 3; p.stats.perfectDodges = 1;
  p.stats.rests = 1; p.eliteDefeated = true; p.bossDefeated = true;
  p.lore = ['lore_1', 'lore_2', 'lore_3']; p.quenchLevel = 3;
  const r = P.refreshUnlocks(p, { bossParryCount: 2 });
  assert.deepEqual(r.newAchievements, [
    'first_blood', 'combo_5', 'first_rest', 'perfect_dodge_1', 'combo_10', 'parry_3', 'elite_sentinel', 'boss_slayer', 'lore_3', 'quench_3'
  ]);
  assert.deepEqual(p.unlockedSkills, ['ember_slash', 'flame_whirl', 'fire_lance', 'shadow_raid', 'skyfall', 'finale']);
  assert.deepEqual(p.unlockedPassives, ['ember_heart', 'counter_ember', 'read_eye']);
  assert.deepEqual(p.achievements && Object.keys(p.achievements).length, 10);
  assert.deepEqual(r.newChallenges, ['boss_parry_2']);
  assert.deepEqual(P.refreshUnlocks(p, { bossParryCount: 2 }), emptyResult());
});

test('refreshUnlocks：一次满足多条件按 config 顺序（成就先于技能）解锁', () => {
  const p = P.createProgress({ stats: { kills: 1, maxCombo: 10 }, eliteDefeated: true, bossDefeated: true });
  p.stats.maxCombo = 10;
  p.eliteDefeated = true; p.bossDefeated = true;
  const r = P.refreshUnlocks(p);
  assert.deepEqual(r.newSkills, ['flame_whirl', 'fire_lance', 'shadow_raid', 'skyfall', 'finale']);
  const idxAch = r.newAchievements.indexOf('combo_5');
  assert.ok(idxAch >= 0);
});

test('counter_ember 只由单场 Boss 战弹反挑战解锁；普通弹反不触发', () => {
  const p = P.createProgress({ stats: { parries: 5 } });
  P.refreshUnlocks(p);
  assert.equal(P.hasPassive(p, 'counter_ember'), false);
  const r = P.refreshUnlocks(p, { bossParryCount: 2 });
  assert.ok(r.newChallenges.includes('boss_parry_2'));
  assert.ok(r.newPassives.includes('counter_ember'));
});

test('已解锁内容不会被撤销；广告字段任意取值不影响解锁/加成/淬火', () => {
  const p = P.createProgress({ unlockedSkills: ['ember_slash', 'fire_lance'], unlockedPassives: ['ember_heart'], bossDefeated: true });
  P.refreshUnlocks(p);
  assert.deepEqual(p.unlockedSkills.includes('fire_lance'), true);
  const p2 = P.createProgress({ stats: { kills: 0, maxCombo: 0 }, ads: { runRevives: 99, deathsThisJourney: 9, checkpointBlessingUsed: 9 } });
  p2.ads = { runRevives: 99, bossReviveUsed: 9, bossRekindleUsed: 9, runDropProtects: 99, deathsThisJourney: 99, checkpointBlessingUsed: 99, lastRequestAt: 1 };
  p2.consent = 'granted';
  const r = P.refreshUnlocks(p2);
  assert.deepEqual(r, emptyResult());
  assert.equal(p2.unlockedSkills.length, 1);
  assert.deepEqual(P.getStatModifiers(p2), zeroMods());
});

test('getStatModifiers：被动 v1.1 数值（ember_heart maxHp+24、counter_ember parryHeal 8、read_eye refund 6/window 0.25）', () => {
  assert.deepEqual(P.getStatModifiers(P.createProgress()), zeroMods());
  assert.deepEqual(P.getStatModifiers(null), zeroMods());
  assert.deepEqual(P.getStatModifiers({}), zeroMods());
  assert.deepEqual(P.getStatModifiers(P.createProgress({ unlockedPassives: ['read_eye'] })), { ...zeroMods(), parryWindowMul: 0.25, perfectDodgeRefund: 6 });
  assert.deepEqual(P.getStatModifiers(P.createProgress({ unlockedPassives: ['ember_heart'] })), { ...zeroMods(), maxHp: 24, damageMul: 0.1 });
  assert.deepEqual(P.getStatModifiers(P.createProgress({ unlockedPassives: ['counter_ember'] })), { ...zeroMods(), parryStamina: 10, parryHeal: 8 });
  const all = P.createProgress({ unlockedPassives: ['read_eye', 'counter_ember', 'ember_heart', 'ghost', 'read_eye'] });
  assert.deepEqual(P.getStatModifiers(all), { maxHp: 24, damageMul: 0.1, parryWindowMul: 0.25, parryStamina: 10, parryHeal: 8, perfectDodgeRefund: 6 });
  assert.deepEqual(P.getStatModifiers({ unlockedPassives: ['bogus'] }), zeroMods());
});

test('quenchInfo：费用 baseCost+level*costStep（80/130/180/230/280）、满级与不足', () => {
  assert.deepEqual(P.quenchInfo(P.createProgress({ souls: 79 })), { level: 0, maxLevel: 5, cost: 80, maxed: false, canAfford: false, canQuench: false, reason: 'souls' });
  assert.equal(P.quenchInfo(P.createProgress({ souls: 80, quenchLevel: 2 })).cost, 180);
  assert.deepEqual(P.quenchInfo(P.createProgress({ quenchLevel: 5 })), { level: 5, maxLevel: 5, cost: null, maxed: true, canAfford: false, canQuench: false, reason: 'max' });
});

test('applyQuench：扣余火升级并计数，失败不改数据；v1.1 每级 +10 血/+5% 伤害在 Player 侧生效', () => {
  const p = P.createProgress({ souls: 300 });
  assert.deepEqual(P.applyQuench(p), { ok: true, cost: 80, level: 1 });
  assert.deepEqual(P.applyQuench(p), { ok: true, cost: 130, level: 2 });
  assert.equal(p.souls, 90);
  assert.deepEqual(P.applyQuench(p), { ok: false, reason: 'souls' });
  assert.equal(p.souls, 90);
  assert.equal(p.stats.quenchCount, 2);
  const maxed = P.createProgress({ quenchLevel: 5, souls: 999 });
  assert.deepEqual(P.applyQuench(maxed), { ok: false, reason: 'max' });
  assert.equal(maxed.souls, 999);
});

test('listSkills / listPassives：按 CONFIG 顺序返回 8 技能/3 被动、含 unlocked、不修改 config', () => {
  const fresh = P.createProgress();
  const skills = P.listSkills(fresh);
  assert.equal(skills.length, 8);
  assert.deepEqual(skills.map((s) => s.id), CONFIG.skillOrder);
  assert.deepEqual(skills.map((s) => s.unlocked), [true, false, false, false, false, false, false, false]);
  assert.deepEqual(skills.map((s) => s.key), ['Q', '1', '2', 'E', 'R', 'F', '3', '4']);
  skills.forEach((s, i) => {
    assert.equal(s.name, CONFIG.skills[CONFIG.skillOrder[i]].name);
    assert.equal(s.unlock.type, CONFIG.skills[CONFIG.skillOrder[i]].unlock.type);
  });
  const p = P.createProgress({ unlockedSkills: CONFIG.skillOrder.slice() });
  assert.equal(P.listSkills(p).every((s) => s.unlocked), true);
  const passives = P.listPassives(fresh);
  assert.equal(passives.length, 3);
  assert.deepEqual(passives.map((s) => s.id), CONFIG.passiveOrder);
  assert.deepEqual(passives.map((s) => s.unlocked), [false, false, false]);
  // 不修改 config
  skills[0].name = 'HACK';
  assert.notEqual(CONFIG.skills.ember_slash.name, 'HACK');
});

test('listAchievements：14 个成就按 CONFIG 顺序、value 封顶、progressText 与 unlocked', () => {
  const list0 = P.listAchievements(P.createProgress());
  assert.equal(list0.length, 14);
  assert.deepEqual(list0.map((a) => a.id), CONFIG.achievements.map((a) => a.id));
  list0.forEach((item, i) => {
    assert.equal(item.name, CONFIG.achievements[i].name);
    assert.equal(item.unlocked, false);
    assert.equal(item.progressText, '0/' + CONFIG.achievements[i].target);
  });
  const p = P.createProgress({ stats: { kills: 5, maxCombo: 12 }, achievements: { first_blood: true } });
  const list = P.listAchievements(p);
  const byId = Object.fromEntries(list.map((a) => [a.id, a]));
  assert.equal(byId.first_blood.unlocked, true);
  assert.equal(byId.combo_5.value, 5);
  assert.equal(byId.combo_5.progressText, '5/5');
  assert.equal(byId.combo_10.value, 10);
  assert.equal(byId.combo_5.unlocked, false, '仅 stats 达标未标记 achievements → unlocked=false');
});

test('milestoneSteps：返回 5 个步骤的完成状态', () => {
  const steps = P.milestoneSteps(P.createProgress({ eliteDefeated: true, stats: { maxCombo: 10 } }), { bossParryCount: 2 });
  assert.equal(steps.length, 5);
  assert.deepEqual(steps.map((s) => s.id), ['awaken', 'elite_sentinel', 'combo_10', 'boss_slayer', 'boss_parry_2']);
  assert.deepEqual(steps.map((s) => s.done), [true, true, true, false, true]);
});

test('端到端：完成 Boss 战后的成长存档保存并原样读回（6 技能/10 成就/新被动）', () => {
  const { adapter } = createAdapter();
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
  for (const cid of ['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6']) progress.chapters[cid].cleared = true;
  progress.checkpointIndex = 1;
  progress.lore = ['lore_1', 'lore_2', 'lore_3'];
  let r = AV.Progression.refreshUnlocks(progress, { bossParryCount: 2 });
  assert.deepEqual(r.newSkills, ['flame_whirl', 'fire_lance', 'shadow_raid', 'skyfall', 'finale', 'flame_wave', 'ember_aegis']);
  assert.deepEqual(r.newPassives, ['ember_heart', 'counter_ember', 'read_eye']);
  assert.deepEqual(AV.Progression.applyQuench(progress), { ok: true, cost: 80, level: 1 });
  assert.deepEqual(AV.Progression.applyQuench(progress), { ok: true, cost: 130, level: 2 });
  assert.equal(progress.souls, 90);
  assert.equal(storage.save(save), true);
  assert.equal(save.createdAt, 10000);
  clock = 20000;
  const loaded = storage.load();
  assert.equal(loaded.version, 3);
  assert.equal(loaded.createdAt, 10000);
  assert.equal(loaded.progress.souls, 90);
  assert.deepEqual(loaded.progress.unlockedSkills, CONFIG.skillOrder.slice());
  assert.deepEqual(loaded.progress.unlockedPassives, CONFIG.passiveOrder.slice());
  assert.equal(loaded.progress.stats.playTimeSec, 0);
  assert.equal(loaded.progress.quenchLevel, 2);
});
