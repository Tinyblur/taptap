'use strict';
/* v1.2 新增：6 章 / 武器 / 皮肤 / 技能等级 / 新技能 / 活动签到试炼 / 存档 v3 / 爽感机制 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const SRC = path.join(__dirname, '..', '..', 'src');
[
  'config.js', 'render/pixel-font.js', 'game/fx.js', 'core/analytics.js', 'core/storage.js',
  'core/progression.js', 'core/activities.js', 'core/ads.js', 'core/revive-fsm.js',
  'game/chapters.js', 'game/boss-ai.js', 'game/enemies.js', 'game/player.js', 'game/game.js', 'audio/audio.js', 'render/pixel-art.js'
].forEach((f) => require(path.join(SRC, f)));
const AV = globalThis.AV;
const C = AV.CONFIG;
const DT = 1 / 60;

function FakeInput() { this.down = {}; this.pressed = {}; }
FakeInput.prototype.consume = function (a) { if (this.pressed[a]) { this.pressed[a] = false; return true; } return false; };
FakeInput.prototype.isDown = function (a) { return !!this.down[a]; };
FakeInput.prototype.axis = function () { return (this.down.right ? 1 : 0) - (this.down.left ? 1 : 0); };
FakeInput.prototype.setVirtualDown = function (a, on) { this.down[a] = !!on; };
FakeInput.prototype.pressVirtual = function (a) { this.pressed[a] = true; };

function newGame(opts) {
  opts = opts || {};
  const input = new FakeInput();
  let now = 1000000;
  const save = opts.save || AV.defaultSave(now);
  const game = new AV.Game({ input, save, clock: () => now, chapters: opts.chapters !== false });
  game.beginJourney(opts.mode || 'new');
  const p = game.player;
  p.invuln = 0; p.reviveInvuln = 0; p.hurtInvuln = 0;
  return { game, input, p, prog: save.progress, save };
}
function advance(game, frames) {
  for (let i = 0; i < frames; i++) { game.hitstopMs = 0; game.slowmo = null; game.update(DT); }
}

/* ---------------- 6 章配置与解锁 ---------------- */
test('chapters 配置：6 章 ch1–ch6、独立主题/波次/2 祭坛/机关/首通/评级线', () => {
  assert.equal(C.chapters.length, 6);
  assert.deepEqual(C.chapters.map((c) => c.id), ['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6']);
  const names = ['灰烬回廊', '断誓长桥', '熔炉深井', '幽影墓道', '霜烬高塔', '无冠王座'];
  assert.deepEqual(C.chapters.map((c) => c.name), names);
  C.chapters.forEach((ch) => {
    assert.equal(ch.checkpoints.length, 2, ch.id);
    assert.ok(ch.hazards && ch.hazards.length >= 1, ch.id + ' hazard');
    assert.ok(ch.waves && ch.waves.length >= 2, ch.id + ' waves');
    assert.ok(ch.firstClear && ch.firstClear.souls > 0, ch.id + ' firstClear');
    assert.ok(ch.sLine > 0 && ch.aLine > ch.sLine, ch.id + ' rank lines');
    assert.ok(ch.recPower && ch.recPower.weapon >= 1, ch.id + ' recPower');
    assert.ok(ch.theme && ch.bg && ch.palette, ch.id + ' theme');
  });
  assert.equal(C.chapters[2].midBossSpawn.type, 'forge_warden');
  assert.equal(C.chapters[4].midBossSpawn.type, 'frost_knight');
  assert.equal(C.chapters[5].bossSpawn.type, 'boss');
});

test('章节解锁：ch1 默认解锁；通关后解锁下一章；allCleared 标记', () => {
  const { game, p, prog } = newGame();
  const order = C.chapterOrder;
  assert.equal(p.x, C.chapters[0].spawnX);
  game.player.x = C.chapters[0].clearX + 5;
  game.update(DT);
  assert.ok(game.pendingChapterClear, 'ch1 clear');
  assert.equal(game.pendingChapterClear.chapterId, 'ch1');
  assert.equal(prog.chapters.ch1.cleared, true);
  assert.equal(prog.activeChapter, 'ch2');
  // 首通奖励只发一次
  const soulsAfter = prog.souls;
  const matsAfter = prog.materials.ember_crystal;
  assert.ok(prog.weapons.owned.includes('cinder_twins'));
  assert.ok(soulsAfter >= 120 && matsAfter >= 30);
  game.continueJourneyFromChapterClear();
  assert.equal(game.chapterId, 'ch2');
});

test('章节首通/重复/S 评级奖励：ch1 首通发赤焰双刃+熔火晶；S 评额外 20 材料+30 余火；重复给材料', () => {
  const { game, prog: p } = newGame();
  game.finishChapter();
  assert.deepEqual(p.chapters.ch1.bestRank, 'S');
  assert.equal(p.souls, 120 + 30);
  assert.equal(p.materials.ember_crystal, 30 + 20);
  assert.equal(p.chapters.ch1.sRewarded, true);
  // 重玩（不改 bestRank 为 S）：只给重复材料
  game.pendingChapterClear = null;
  game.chapterRun.startedAt = -500; // 超时 → B
  const soulsBefore = p.souls;
  const matBefore = p.materials.ember_crystal;
  game.finishChapter();
  assert.equal(game.pendingChapterClear.first, false);
  assert.equal(game.pendingChapterClear.rank, 'B');
  assert.equal(p.souls, soulsBefore + 30);
  assert.equal(p.materials.ember_crystal, matBefore + 12);
  assert.equal(p.chapters.ch1.bestRank, 'S', '重玩不降最高评级');
});

test('评级规则：S=用时≤S线且死亡0且受击≤2；A=用时≤A线且死亡≤1；否则 B', () => {
  const { game } = newGame();
  const ch = C.chapters[0];
  game.chapterRun = { startedAt: 0, deaths: 0, hits: 3, playTime: 0 };
  game.time = ch.sLine - 1;
  game.finishChapter();
  assert.equal(game.pendingChapterClear.rank, 'A', '受击 3 不能 S');
  game.pendingChapterClear = null;
  game.chapterRun = { startedAt: 0, deaths: 1, hits: 0, playTime: 0 };
  game.time = ch.sLine;
  game.finishChapter();
  assert.equal(game.pendingChapterClear.rank, 'A', '1 次死亡不能 S');
  game.pendingChapterClear = null;
  game.chapterRun = { startedAt: 0, deaths: 2, hits: 0, playTime: 0 };
  game.time = ch.sLine;
  game.finishChapter();
  assert.equal(game.pendingChapterClear.rank, 'B', '2 次死亡只能 B');
});

test('每章独立机制：ch1 落火、ch3 地火喷口、ch4 毒雾+影刺、ch5 冰锥+寒潮+滑地、ch6 王座雷火 可被加载并触发', () => {
  const { game } = newGame();
  game.loadChapter('ch1', { checkpointIndex: 0 });
  assert.equal(game.hazards[0].kind, 'ember_rain');
  game.loadChapter('ch3', { checkpointIndex: 1 });
  assert.equal(game.hazards[0].kind, 'fire_vents');
  game.loadChapter('ch4', { checkpointIndex: 0 });
  assert.deepEqual(game.hazards.map((h) => h.kind), ['poison_mist', 'shadow_spikes']);
  game.loadChapter('ch5', { checkpointIndex: 0 });
  assert.deepEqual(game.hazards.map((h) => h.kind), ['ice_spikes', 'cold_wave', 'slippery']);
  game.loadChapter('ch6', { checkpointIndex: 1 });
  assert.equal(game.hazards[0].kind, 'throne_fire');
});

/* ---------------- 敌人/中 Boss ---------------- */
test('新敌人与中 Boss 数值：熔铸傀儡58/影仆30/幽火祭司28/霜甲卫62/冰晶术士24/风火弩手26；熔炉守卫240/55 霜影骑士260/58', () => {
  assert.equal(C.enemies.forge_golem.maxHp, 58);
  assert.equal(C.enemies.shadow_thrall.maxHp, 30);
  assert.equal(C.enemies.ember_priest.maxHp, 28);
  assert.equal(C.enemies.frost_guard.maxHp, 62);
  assert.equal(C.enemies.ice_warlock.maxHp, 24);
  assert.equal(C.enemies.wind_bolter.maxHp, 26);
  assert.equal(C.enemies.shadow_knight.maxHp, 210);
  assert.equal(C.enemies.shadow_knight.poise, 40);
  assert.equal(C.enemies.forge_warden.maxHp, 240); assert.equal(C.enemies.forge_warden.poise, 55);
  assert.equal(C.enemies.frost_knight.maxHp, 260); assert.equal(C.enemies.frost_knight.poise, 58);
});

test('中 Boss 遭遇/首杀永久/波次与章节终点门槛', () => {
  const { game, p, prog } = newGame();
  game.loadChapter('ch3', { checkpointIndex: 0 });
  assert.equal(game.enemies.getMidBoss().type, 'forge_warden');
  assert.equal(game.enemies.getBoss(), null, 'ch3 无终 Boss');
  // 未击败中 Boss 时到达终点不结算
  p.x = 1725;
  game.update(DT);
  assert.equal(game.pendingChapterClear, null);
  // 触发中 Boss
  p.x = 1510;
  game.update(DT);
  assert.equal(game.bossActive, true);
  assert.equal(game.getActiveBoss().type, 'forge_warden');
  const mb = game.getActiveBoss();
  mb.hp = 0; mb.dead = true; mb.state = 'dead'; game.hitstopMs = 0;
  game.handleEnemyKilled(mb);
  assert.equal(prog.chapters.ch3.bossDefeated, true);
  assert.ok(prog.materials.ember_crystal >= 40, '中 Boss 首杀材料 ≥40（含新手计划）');
  game.bossActive = false;
  p.x = 1725;
  game.hitstopMs = 0; game.slowmo = null;
  game.update(DT);
  assert.ok(game.pendingChapterClear, '到达章节终点且中 Boss 已败 → 结算');
  assert.equal(game.pendingChapterClear.chapterId, 'ch3');
  assert.equal(prog.unlockedSkills.includes('flame_wave'), true);
  assert.equal(prog.weapons.owned.includes('rift_greatsword'), true);
});

/* ---------------- 武器/皮肤/特效/技能成长 ---------------- */
test('武器系统：5 把配置/解锁/升级公式；装备切换改变普攻伤害与帧', () => {
  assert.deepEqual(C.weaponOrder, ['ember_longsword', 'cinder_twins', 'rift_greatsword', 'shadow_katana', 'frost_lance']);
  const { game, prog: p } = newGame();
  assert.deepEqual(p.weapons.owned, ['ember_longsword']);
  const P = AV.Progression;
  // 未拥有不可升级/装备
  assert.equal(P.applyWeaponUpgrade(p, 'cinder_twins').reason, 'locked');
  assert.equal(P.equipItem(p, 'weapon', 'cinder_twins').reason, 'locked');
  // 首通解锁后升级
  p.chapters.ch1.cleared = true;
  P.refreshUnlocks(p, {});
  assert.ok(p.weapons.owned.includes('cinder_twins'));
  p.souls = 120; p.materials.ember_crystal = 20;
  const up = P.applyWeaponUpgrade(p, 'cinder_twins');
  assert.equal(up.ok, true);
  assert.equal(p.weapons.level.cinder_twins, 2);
  assert.equal(p.souls, 0); assert.equal(p.materials.ember_crystal, 0);
  // Lv1→5 消耗总和
  const rows = C.weaponLevels;
  assert.deepEqual(rows.map((r) => r.souls), [0, 120, 220, 360, 520]);
  assert.deepEqual(rows.map((r) => r.mat), [0, 20, 35, 55, 80]);
  assert.deepEqual(rows.map((r) => r.dmgMul), [0, 0.06, 0.12, 0.18, 0.25]);
  // 装备赤焰双刃：轻击伤害 ×0.72，Lv2 再 ×1.06
  P.equipItem(p, 'weapon', 'cinder_twins');
  game._syncPlayerMods(false);
  const p2 = game.player;
  p2.stamina = 110;
  p2._startAttack('light1');
  const dmg = p2.action.def.damage;
  assert.ok(Math.abs(dmg - 15 * 0.72 * 1.06) < 0.01, 'got ' + dmg);
  assert.ok(p2.action.def.startup < C.attacks.light1.startup, '帧更快');
  assert.equal(p2.action.hitsTotal, 1);
  p2._startAttack('heavy');
  assert.equal(p2.action.hitsTotal, 2, '双刃重击两段');
  // 裂地巨剑重击 1.45× / 破势 1.35× / 范围 +12
  p.weapons.owned.push('rift_greatsword'); p.weapons.level.rift_greatsword = 1;
  P.equipItem(p, 'weapon', 'rift_greatsword'); game._syncPlayerMods(false);
  p2._startAttack('heavy');
  assert.ok(Math.abs(p2.action.def.damage - 40 * 1.45) < 0.01);
  assert.ok(Math.abs(p2.action.def.poise - 32 * 1.35) < 0.01);
  assert.equal(p2.action.def.reach, 72);
  // 幽影太刀处决阈值 18% + 暴击
  p.weapons.owned.push('shadow_katana'); p.weapons.level.shadow_katana = 1;
  P.equipItem(p, 'weapon', 'shadow_katana'); game._syncPlayerMods(false);
  assert.equal(game.player.weapon().executeHpPct, 0.18);
  assert.equal(game.player.weapon().attackMul.light1, 0.9);
  // 霜烬长枪范围 1.25× 与霜灼
  p.weapons.owned.push('frost_lance'); p.weapons.level.frost_lance = 1;
  P.equipItem(p, 'weapon', 'frost_lance'); game._syncPlayerMods(false);
  assert.equal(game.player.weapon().attackMul.light1, 0.85);
  assert.ok(game.player.weapon().burn);
});

test('皮肤系统：6 套、收藏加成累加有上限且只放大基础生命；签到限定不自动补发', () => {
  assert.equal(C.skinOrder.length, 6);
  const { game, prog: p } = newGame();
  const P = AV.Progression;
  let b = P.computeSkinBonus(p);
  assert.deepEqual(b, { soulsGainPct: 0, maxHpPct: 0, burnDmgPct: 0, perfectDodgeRefund: 0 });
  p.skins.owned = C.skinOrder.slice();
  // 全部累加：生命 2%+1%=3% 上限 3%；余火 2%；灼烧 3%；闪避 1
  b = P.computeSkinBonus(p);
  assert.equal(b.soulsGainPct, 0.02);
  assert.equal(b.maxHpPct, 0.03);
  assert.equal(b.burnDmgPct, 0.03);
  assert.equal(b.perfectDodgeRefund, 1);
  // 超过上限被裁剪
  C.skins.ashen_wanderer.bonus.maxHpPct = 0.5;
  b = P.computeSkinBonus(p);
  assert.equal(b.maxHpPct, 0.03, '生命加成封顶 3%');
  C.skins.ashen_wanderer.bonus.maxHpPct = 0.02;
  // 最大生命按基础 120 放大，不放大被动/淬火
  p.unlockedPassives = ['ember_heart'];
  p.quenchLevel = 2;
  p.skins.owned = ['ember_wanderer', 'blood_moon_lord'];
  game._syncPlayerMods(false);
  assert.equal(game.player.maxHp, Math.round(120 * 1.01) + 24 + 2 * 10);
  // 不拥有任何皮肤也能正常计算（基础值）
  p.skins.owned = ['ember_wanderer'];
  p.unlockedPassives = [];
  p.quenchLevel = 0;
  game._syncPlayerMods(false);
  assert.equal(game.player.maxHp, 120);
});

test('特效皮肤：4 套与解锁路径；装备后刀光色板切换，不影响数值', () => {
  assert.deepEqual(C.fxSkinOrder, ['fx_ember_gold', 'fx_blood_moon', 'fx_frost_azure', 'fx_sacred_gold']);
  const { game, prog: p } = newGame();
  const P = AV.Progression;
  p.chapters.ch5.cleared = true; p.chapters.ch6.cleared = true;
  P.refreshUnlocks(p, {});
  assert.ok(p.fxSkins.owned.includes('fx_frost_azure'));
  assert.ok(p.fxSkins.owned.includes('fx_sacred_gold'));
  assert.equal(p.fxSkins.owned.includes('fx_blood_moon'), false, '血月只能签到第 3 天');
  P.equipItem(p, 'fx', 'fx_frost_azure');
  game._syncPlayerMods(false);
  assert.deepEqual(game.fx.fxSkin, C.fxSkins.fx_frost_azure.colors);
  assert.equal(game.player.attackMul, 1, '特效不影响数值');
});

test('技能 Lv1–5 数据与升级：Lv1 与 v1.1 一致；升级消耗与特殊成长（3/4 段、双陨石、6 段）', () => {
  const P = AV.Progression;
  const { prog: p } = newGame();
  assert.equal(P.getSkillStats('ember_slash', 1).damage, 32);
  assert.equal(P.getSkillStats('ember_slash', 5).damage, 42);
  assert.equal(P.getSkillStats('ember_slash', 5).cooldown, 4.2);
  assert.equal(P.getSkillStats('flame_whirl', 3).hits, 3);
  assert.equal(P.getSkillStats('shadow_raid', 3).hits, 4);
  assert.equal(P.getSkillStats('skyfall', 3).meteors, 2);
  assert.equal(P.getSkillStats('finale', 3).hits, 6);
  assert.equal(P.getSkillStats('flame_wave', 1).damage, 48);
  assert.equal(P.getSkillStats('flame_wave', 5).damage, 63);
  assert.equal(P.getSkillStats('ember_aegis', 1).shieldPct, 0.20);
  assert.equal(P.getSkillStats('ember_aegis', 5).shieldPct, 0.26);
  assert.equal(P.getSkillStats('fire_lance', 5).burn.tickDamage, 4);
  assert.equal(P.getSkillStats('fire_lance', 5).burn.tickInterval, 0.5, 'Lv 表覆盖时保留基础 burn 字段');
  // 升级消耗
  p.souls = 100; p.materials.skill_shard = 5;
  assert.equal(P.applySkillUpgrade(p, 'ember_slash').ok, true);
  assert.equal(p.skills.ember_slash, 2);
  assert.equal(p.souls, 0); assert.equal(p.materials.skill_shard, 0);
  // Lv2→3 需要 余火180 + 结晶10 + 熔火晶15
  assert.equal(P.applySkillUpgrade(p, 'ember_slash').reason, 'souls');
  p.souls = 180; p.materials.skill_shard = 10; p.materials.ember_crystal = 15;
  assert.equal(P.applySkillUpgrade(p, 'ember_slash').ok, true);
  assert.equal(p.skills.ember_slash, 3);
  assert.equal(p.materials.ember_crystal, 0);
  // 未解锁技能不可升级
  assert.equal(P.applySkillUpgrade(p, 'flame_wave').reason, 'locked');
});

test('新增技能解锁：flame_wave 仅 ch3 通关解锁、ember_aegis 仅 ch5；广告字段不影响解锁', () => {
  const P = AV.Progression;
  const p = P.createProgress({ ads: { runRevives: 99, lastRequestAt: 1, firstLaunchAt: 1 } });
  P.refreshUnlocks(p, {});
  assert.equal(p.unlockedSkills.includes('flame_wave'), false);
  assert.equal(p.unlockedSkills.includes('ember_aegis'), false);
  p.chapters.ch3.cleared = true;
  P.refreshUnlocks(p, {});
  assert.equal(p.unlockedSkills.includes('flame_wave'), true);
  assert.equal(p.unlockedSkills.includes('ember_aegis'), false);
  p.chapters.ch5.cleared = true;
  P.refreshUnlocks(p, {});
  assert.equal(p.unlockedSkills.includes('ember_aegis'), true);
});

test('flame_wave 实施：伤害 48/CD10/精力34/无敌0.34/直线贯穿/灼烧 3×6', () => {
  const { game, input, p, prog } = newGame();
  prog.unlockedSkills.push('flame_wave');
  p.stamina = 110; p.x = 400; p.facing = 1;
  const en1 = game.enemies.list.find((e) => e.type === 'husk');
  const en2 = game.enemies.list.find((e) => e.type === 'acolyte');
  for (const e of game.enemies.list) if (e !== en1 && e !== en2) e.dead = true;
  en1.dead = false; en2.dead = false;
  en1.x = 520; en2.x = 590; en1.hp = 300; en1.maxHp = 300; en2.hp = 300; en2.maxHp = 300;
  en1.poise = 1000; en1.maxPoise = 1000; en2.poise = 1000; en2.maxPoise = 1000;
  en1.state = 'stagger'; en1.staggerDuration = 5; en1.stateTime = 0;
  en2.state = 'stagger'; en2.staggerDuration = 5; en2.stateTime = 0;
  const origCrit = game._critRoll; game._critRoll = () => 0.99;
  p.cooldowns = {}; game.combo.count = 0; game.hitstopMs = 0; game.slowmo = null;
  input.pressVirtual('skill:flame_wave');
  game.update(DT);
  assert.equal(p.state, 'skill');
  assert.equal(p.cooldowns.flame_wave, 10);
  assert.ok(p.invuln > 0.33);
  assert.ok(Math.abs(p.stamina - (110 - 34)) < 0.5);
  advance(game, 22);
  assert.equal(en1.hp, 300 - 48);
  assert.equal(en2.hp, 300 - 48, '直线穿透');
  assert.ok(en1.burn);
  assert.equal(en1.burn.tickDamage, 3);
  game._critRoll = origCrit;
});

test('ember_aegis 实施：护盾 20% maxHp/5s/反伤与爆裂；吸收不掉血不置无敌；冷却 12/精力 30/无敌 0.4', () => {
  const { game, input, p, prog } = newGame();
  prog.unlockedSkills.push('ember_aegis');
  p.stamina = 110; p.x = 400;
  const husk = game.enemies.list.find((e) => e.type === 'husk');
  for (const e of game.enemies.list) if (e !== husk) e.dead = true;
  husk.dead = false; husk.x = 470; husk.hp = 300; husk.maxHp = 300; husk.poise = 1000; husk.maxPoise = 1000;
  husk.state = 'stagger'; husk.staggerDuration = 8; husk.stateTime = 0;
  const origCrit = game._critRoll; game._critRoll = () => 0.99;
  p.cooldowns = {}; game.hitstopMs = 0; game.slowmo = null;
  input.pressVirtual('skill:ember_aegis');
  game.update(DT);
  assert.ok(p.aegis, '护盾已生成');
  assert.equal(p.aegis.absorbs, Math.ceil(p.maxHp * 0.20));
  assert.equal(p.aegis.remaining, 5);
  assert.equal(p.cooldowns.ember_aegis, 12);
  assert.ok(p.invuln > 0.39);
  advance(game, 40); // 等施放无敌结束，专测护盾吸收
  // 护盾吸收：不掉血、不置受击无敌
  const hp0 = p.hp;
  const r = p.receiveAttack({ damage: 10, sourceX: 440, parryable: false });
  assert.equal(r.outcome, 'aegis');
  assert.equal(p.hp, hp0);
  assert.equal(p.hurtInvuln, 0);
  assert.equal(p.warmthTimer, 0);
  assert.ok(p.aegis.absorbs === Math.ceil(p.maxHp * 0.20) - 10);
  assert.equal(300 - husk.hp, 18, '吸收时爆发反伤 18');
  // 到期爆裂 14（一次性；把目标拉回护盾爆裂范围内）
  husk.x = p.x + 30; husk.state = 'stagger'; husk.staggerDuration = 8; husk.stateTime = 0;
  p.aegis.remaining = 0.01;
  advance(game, 3);
  assert.equal(p.aegis, null);
  assert.equal(300 - husk.hp, 18 + 14, '护盾结束再爆裂 14');
  game._critRoll = origCrit;
});

/* ---------------- 爽感机制 ---------------- */
test('不熄之怒：连击 10 触发 6.0s、伤害 ×1.15 独立乘区、窗口 4.0s、再次 10 连刷新不叠加、死亡清空', () => {
  const { game, p } = newGame();
  const en = game.enemies.list.find((e) => e.type === 'husk');
  for (const e of game.enemies.list) if (e !== en) e.dead = true;
  en.dead = false; en.x = 450; en.hp = 9999; en.maxHp = 9999; en.poise = 9999; en.maxPoise = 9999;
  p.x = 420; p.facing = 1;
  game.combo.count = 9; game.combo.timer = 1;
  game.resolvePlayerMelee({ shape: 'front', baseDamage: 10, reach: 80, poise: 0, hitstop: 1 });
  assert.equal(game.combo.count, 10);
  assert.equal(p.burstTimer, 6.0);
  assert.equal(game.combo.window, 4.0);
  // 爆发态伤害 ×1.15（与连击 ×1.25 乘算）
  p.warmthTimer = 0; p.warmthCounterAvailable = false; p.attackMul = 1;
  game.combo.count = 0; game.combo.timer = 0; // 隔离连击档位
  const hpBefore = en.hp;
  const origCrit = game._critRoll;
  game._critRoll = () => 0.99;
  game.resolvePlayerMelee({ shape: 'front', baseDamage: 100, reach: 80, poise: 0, hitstop: 1 });
  game._critRoll = origCrit;
  assert.equal(hpBefore - en.hp, 115, '爆发 ×1.15');
  // 在爆发中再次达到 10 连：刷新为 6.0 不叠加倍率
  p.burstTimer = 2.0;
  game.combo.count = 9; game.combo.timer = 1;
  game.resolvePlayerMelee({ shape: 'front', baseDamage: 1, reach: 80, poise: 0, hitstop: 1 });
  assert.equal(p.burstTimer, 6.0);
  // 死亡清空
  game.combo.count = 14;
  p.burstTimer = 5;
  game.handlePlayerDeath(null);
  assert.equal(p.burstTimer, 0);
  assert.equal(game.combo.count, 0);
});

test('处决定格：140ms 顿帧 + 0.18s×0.25 慢动作 + 0.4s 免疫（2s 冷却）；Boss 不可处决仍 ×1.35', () => {
  const { game, p } = newGame();
  for (const e of game.enemies.list) e.dead = true;
  const en = game.enemies.list.find((e) => e.type === 'husk');
  en.dead = false; en.x = 450; en.hp = 10; en.maxHp = 100; en.broken = true; en.state = 'poisebreak'; en.poise = 0; en.poiseBreakTime = 5; en.staggerDuration = 5; en.stateTime = 0;
  p.x = 420; p.facing = 1;
  game.hitstopMs = 0; game.slowmo = null;
  const res = game.resolvePlayerMelee({ shape: 'front', baseDamage: 10, reach: 80, poise: 0, hitstop: 45 });
  assert.equal(res.executed, true);
  assert.ok(game.hitstopMs >= 140, '顿帧 140ms');
  assert.ok(game.slowmo && game.slowmo.scale === 0.25 && game.slowmo.t >= 0.17, '慢动作 0.18s×0.25');
  assert.ok(p.invuln >= 0.39, '处决后 0.4s 免疫');
  // 2s 冷却内再次处决不重复给免疫
  p.invuln = 0;
  const en2 = game.enemies.list.find((e) => e.type === 'acolyte');
  en2.dead = false; en2.x = 450; en2.hp = 5; en2.maxHp = 100; en2.broken = true; en2.state = 'poisebreak';
  game.resolvePlayerMelee({ shape: 'front', baseDamage: 10, reach: 80, poise: 0, hitstop: 45 });
  assert.equal(p.invuln, 0, '冷却内不重复给免疫');
});

test('闪避取消后摇：仅后摇可取消、每动作 1 次、消耗正常；前摇/判定不能取消', () => {
  const { game, input, p } = newGame();
  p.x = 400; p.stamina = 110;
  p._startAttack('heavy');
  const a = p.action;
  // 前摇阶段按闪避 → 不取消
  input.pressVirtual('dodge'); game.update(DT);
  assert.equal(p.state, 'attack', '前摇不可取消');
  input.pressVirtual('dodge');
  // 推到后摇
  a.t = C.attacks.heavy.startup + C.attacks.heavy.active + 0.01;
  const stBefore = p.stamina;
  game.update(DT);
  assert.equal(p.state, 'dodge', '后摇被闪避取消');
  assert.equal(a.cancelUsed, true);
  assert.ok(p.stamina < stBefore);
  // 已取消的动作不会再取消（进入闪避后）
  assert.equal(p.action.type, 'dodge');
});

test('技能连携：1.2s 内不同技能第二段 ×1.08；同技能不触发；超过窗口不触发', () => {
  const { game, p, prog } = newGame();
  prog.unlockedSkills.push('flame_wave', 'ember_aegis', 'fire_lance');
  const en = game.enemies.list.find((e) => e.type === 'husk');
  for (const e of game.enemies.list) if (e !== en) e.dead = true;
  en.dead = false; en.x = 470; en.hp = 999; en.maxHp = 999; en.poise = 9999; en.maxPoise = 9999;
  p.x = 420; p.facing = 1; p.stamina = 110;
  game.combo.count = 0; game.combo.timer = 0; game.hitstopMs = 0; game.slowmo = null;
  const origCrit = game._critRoll; game._critRoll = () => 0.99;
  p._startSkill('flame_wave');
  assert.equal(p.action.chainMul, 1, '首个技能不触发连携');
  p.cooldowns = {}; p.stamina = 110; p._toIdle();
  p._startSkill('fire_lance');
  assert.ok(p.action.chainMul === 1.08, '不同技能触发连携');
  p.cooldowns = {}; p.stamina = 110; p._toIdle();
  p.lastSkillTime = game.time - 2; // 超出 1.2s 窗口
  p._startSkill('flame_wave');
  assert.equal(p.action.chainMul, 1);
  // 同技能（窗口内）不触发
  p.cooldowns = {}; p.stamina = 110; p._toIdle();
  p._startSkill('flame_wave');
  assert.equal(p.action.chainMul, 1);
  game._critRoll = origCrit;
});

/* ---------------- 活动 ---------------- */
test('7 日签到：第 1–7 天奖励正确（第3天血月/第7天血月誓约）；连续递增、同日拒绝、断签归零', () => {
  const A = AV.Activities;
  const p = AV.defaultSave(0).progress;
  const day = (d) => new Date(2026, 11, d, 10, 0, 0).getTime();
  assert.equal(A.claimSignIn(p, day(1)).day, 1);
  assert.equal(A.claimSignIn(p, day(1)).reason, 'claimed');
  assert.equal(p.souls, 80); assert.equal(p.materials.ember_crystal, 10);
  assert.equal(A.claimSignIn(p, day(2)).day, 2);
  assert.equal(p.materials.skill_shard, 4);
  const d3 = A.claimSignIn(p, day(3));
  assert.equal(d3.day, 3);
  assert.ok(p.fxSkins.owned.includes('fx_blood_moon'), '第 3 天血月特效');
  assert.equal(p.materials.shadow_dust, 10);
  assert.equal(A.claimSignIn(p, day(4)).day, 4);
  assert.equal(p.materials.frost_shard, 10);
  assert.equal(A.claimSignIn(p, day(5)).day, 5);
  assert.equal(p.materials.skill_shard, 4 + 6);
  assert.equal(p.materials.ember_crystal, 10 + 20);
  assert.equal(A.claimSignIn(p, day(6)).day, 6);
  assert.equal(A.claimSignIn(p, day(7)).day, 7);
  assert.ok(p.skins.owned.includes('blood_moon_lord'), '第 7 天血月誓约皮肤');
  // 第 8 天循环回第 1 天（连续），限定不重复发放
  const d8 = A.claimSignIn(p, day(8));
  assert.equal(d8.day, 1, '第 8 天循环回第 1 天');
  assert.equal(p.skins.owned.filter((x) => x === 'blood_moon_lord').length, 1);
  // 断签（隔 2 天）重置
  const p2 = AV.defaultSave(0).progress;
  A.claimSignIn(p2, day(10));
  A.claimSignIn(p2, day(11));
  assert.equal(p2.signIn.streak, 2);
  const broken = A.claimSignIn(p2, day(13));
  assert.equal(broken.day, 1);
  assert.equal(p2.signIn.streak, 1);
});

test('签到补签：断签后余火 200 恢复连续、每自然周 1 次、余火不足拒绝；不看广告也能领', () => {
  const A = AV.Activities;
  const p = AV.defaultSave(0).progress;
  const day = (d) => new Date(2026, 11, d, 10, 0, 0).getTime();
  A.claimSignIn(p, day(1));
  A.claimSignIn(p, day(2));
  const status = A.signInStatus(p, day(5));
  assert.equal(status.broken, true);
  assert.equal(status.makeupAvailable, false, '余火不足不可补签');
  p.souls = 250;
  const r = A.makeupSignIn(p, day(5));
  assert.equal(r.ok, true);
  assert.equal(p.souls, 50);
  assert.equal(r.streak, 2);
  // 同周再次断签补签拒绝
  const r2 = A.makeupSignIn(p, day(6));
  assert.equal(r2.ok, false);
  assert.ok(['week_used', 'not_broken'].includes(r2.reason));
  // 补签后当日签到可正常领
  const claim = A.claimSignIn(p, day(5));
  assert.equal(claim.ok, true);
  assert.equal(claim.day, 3);
});

test('签到补签 7 天窗口与重复限定奖励：超过 7 天拒绝补签；重复皮肤/特效应发余火80+技能结晶4', () => {
  const A = AV.Activities;
  const p = AV.defaultSave(0).progress;
  const day = (d) => new Date(2026, 11, d, 10, 0, 0).getTime();
  A.claimSignIn(p, day(1));
  A.claimSignIn(p, day(2));
  p.souls = 500;
  // 断签后 7 天内（lastDate=day2，day9 差 7 天）可补签
  const st7 = A.signInStatus(p, day(9));
  assert.equal(st7.broken, true);
  assert.equal(st7.makeupWindow, true);
  assert.equal(st7.makeupAvailable, true);
  // 断签超过 7 天（day10 差 8 天）拒绝补签，不扣余火
  const st8 = A.signInStatus(p, day(10));
  assert.equal(st8.makeupWindow, false);
  assert.equal(st8.makeupExpired, true);
  assert.equal(st8.makeupAvailable, false);
  assert.equal(st8.makeupReason, 'window_expired');
  const before = p.souls;
  const rExpired = A.makeupSignIn(p, day(10));
  assert.equal(rExpired.ok, false);
  assert.equal(rExpired.reason, 'window_expired');
  assert.equal(p.souls, before, '过期补签不扣余火');

  // 重复限定：重走 7 天，已拥有血月特效/皮肤时改为 余火×80 + 技能结晶×4
  const q = AV.defaultSave(0).progress;
  for (let d = 1; d <= 7; d++) A.claimSignIn(q, day(d));
  assert.ok(q.fxSkins.owned.includes('fx_blood_moon'));
  assert.ok(q.skins.owned.includes('blood_moon_lord'));
  const sBefore = q.souls, mBefore = q.materials.skill_shard;
  const loop1 = A.claimSignIn(q, day(8));
  const loop2 = A.claimSignIn(q, day(9));
  const loop3 = A.claimSignIn(q, day(10)); // day3 重复血月特效：+80 余火 +4 结晶（另加第3天基础奖励）
  assert.equal(loop3.day, 3);
  assert.equal(q.souls, sBefore + (loop1.reward.souls || 0) + (loop2.reward.souls || 0) + (loop3.reward.souls || 0) + 80);
  assert.equal(q.materials.skill_shard, mBefore + (loop1.reward.skill_shard || 0) + (loop2.reward.skill_shard || 0) + (loop3.reward.skill_shard || 0) + 4);
  // 第 14 天（循环第 7 天）重复血月誓约皮肤：同样 +80 余火 +4 结晶 + 基础奖励
  for (let d = 11; d <= 13; d++) A.claimSignIn(q, day(d));
  const sBeforeSkin = q.souls, mBeforeSkin = q.materials.skill_shard;
  const loop7 = A.claimSignIn(q, day(14));
  assert.equal(loop7.day, 7);
  assert.equal(q.souls, sBeforeSkin + (loop7.reward.souls || 0) + 80);
  assert.equal(q.materials.skill_shard, mBeforeSkin + (loop7.reward.skill_shard || 0) + 4);
});

test('每日试炼：日期确定性 2 词条、3 次/日、首通/重复/失败奖励、次日重置', () => {
  const A = AV.Activities;
  const p = AV.defaultSave(0).progress;
  const day = (d) => new Date(2026, 11, d, 10, 0, 0).getTime();
  const m1 = A.trialModifiers('2026-12-21');
  const m2 = A.trialModifiers('2026-12-21');
  const m3 = A.trialModifiers('2026-12-22');
  assert.equal(m1.length, 2);
  assert.deepEqual(m1.map((m) => m.id), m2.map((m) => m.id), '同日期确定性');
  assert.notDeepEqual(m1.map((m) => m.id), m3.map((m) => m.id), '不同日期词条不同');
  const st = A.trialStatus(p, day(21));
  assert.equal(st.remaining, 3);
  assert.equal(A.beginTrial(p, day(21)).ok, true);
  assert.equal(A.beginTrial(p, day(21)).ok, true);
  assert.equal(A.beginTrial(p, day(21)).ok, true);
  assert.equal(A.beginTrial(p, day(21)).ok, false);
  assert.equal(A.beginTrial(p, day(21)).reason, 'limit');
  // 首通奖励 余火60 + 材料12 + 结晶2
  const first = A.finishTrial(p, day(21), true);
  assert.equal(first.first, true);
  assert.equal(first.reward.souls, 60);
  assert.equal(first.reward.skill_shard, 2);
  assert.equal(p.stats.trialClears, 1);
  // 第二次通关 余火40 + 材料8
  const second = A.finishTrial(p, day(21), true);
  assert.equal(second.first, false);
  assert.equal(second.reward.souls, 40);
  // 失败安慰 余火 10
  const soulsBefore = p.souls;
  A.finishTrial(p, day(21), false);
  assert.equal(p.souls, soulsBefore + 10);
  // 次日重置次数
  assert.equal(A.trialStatus(p, day(22)).remaining, 3);
});

test('新手燃火计划：7 目标、达成自动发一次、不重复、与签到限定可叠加', () => {
  const A = AV.Activities;
  const p = AV.defaultSave(0).progress;
  const metrics = { rests: 1, kills: 1, maxCombo: 5, skillCount: 2, chaptersCleared: 2, trialClears: 1, signInTotal: 3 };
  const first = A.checkNovice(p, metrics);
  assert.equal(first.length, 7);
  assert.equal(p.souls, 50 + 30 + 80 + 120);
  assert.equal(p.materials.ember_crystal, 10 + 15);
  assert.equal(p.materials.skill_shard, 3 + 3);
  assert.equal(A.checkNovice(p, metrics).length, 0, '仅发一次');
  const st = A.noviceStatus(p, metrics);
  assert.equal(st.doneCount, 7);
  assert.ok(st.completeThreshold === 3);
});

/* ---------------- 存档 v1/v2 → v3 ---------------- */
test('存档 v2→v3 迁移：v1.1 通关档补发章节/武器/皮肤/特效/技能/折算材料；不丢余火/淬火/成就/广告/设置；幂等', () => {
  const v2 = {
    version: 2, createdAt: 100, updatedAt: 200, consent: 'granted',
    progress: {
      started: true, checkpointIndex: 2, bossDefeated: true, eliteDefeated: true,
      souls: 321, quenchLevel: 3, ngPlus: 0,
      unlockedSkills: ['ember_slash', 'flame_whirl', 'fire_lance', 'shadow_raid', 'skyfall', 'finale'],
      unlockedPassives: ['ember_heart'], achievements: { first_blood: true, boss_slayer: true },
      lore: ['lore_1', 'lore_2', 'lore_3'], stats: { kills: 50, deaths: 4, maxCombo: 12 }
    },
    ads: { firstLaunchAt: 111, lastRequestAt: 222, runRevives: 2, bossReviveUsed: 1, deathsThisJourney: 3 },
    settings: { sound: false, haptics: true, asylum: false }
  };
  const out = AV.normalizeSave(v2, 999);
  assert.equal(out.version, 3);
  for (const cid of ['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6']) assert.equal(out.progress.chapters[cid].cleared, true, cid);
  assert.deepEqual(out.progress.weapons.owned.slice().sort(), ['cinder_twins', 'ember_longsword', 'frost_lance', 'rift_greatsword', 'shadow_katana']);
  assert.ok(out.progress.skins.owned.includes('ashen_wanderer'));
  assert.ok(out.progress.skins.owned.includes('forge_warden'));
  assert.ok(out.progress.skins.owned.includes('shadow_veil'));
  assert.ok(out.progress.skins.owned.includes('frost_revenant'));
  assert.equal(out.progress.skins.owned.includes('blood_moon_lord'), false, '不自动赠送签到限定');
  assert.equal(out.progress.fxSkins.owned.includes('fx_blood_moon'), false, '不自动赠送签到限定特效');
  assert.ok(out.progress.fxSkins.owned.includes('fx_frost_azure'));
  assert.ok(out.progress.fxSkins.owned.includes('fx_sacred_gold'));
  assert.ok(out.progress.unlockedSkills.includes('flame_wave'));
  assert.ok(out.progress.unlockedSkills.includes('ember_aegis'));
  // 折算材料：ember 30*3=90, shadow 40*1=40, frost 40*2=80, skill 5*6+20=50
  assert.deepEqual(out.progress.materials, { ember_crystal: 90, shadow_dust: 40, frost_shard: 80, skill_shard: 50 });
  assert.equal(out.progress.souls, 321);
  assert.equal(out.progress.quenchLevel, 3);
  assert.equal(out.progress.achievements.boss_slayer, true);
  assert.equal(out.ads.runRevives, 2);
  assert.equal(out.ads.firstLaunchAt, 111);
  assert.equal(out.settings.sound, false);
  assert.equal(out.settings.adSimMode, undefined);
  assert.deepEqual(out.ui, { campSeen: {} });
  assert.equal(out.consent, 'granted');
  // 幂等
  const out2 = AV.normalizeSave(out, 1000);
  assert.deepEqual(out2.progress.materials, out.progress.materials);
  assert.deepEqual(out2.progress.weapons, out.progress.weapons);
});

test('存档 v1/v2→v3 未通关档：按 checkpointIndex/eliteDefeated 保守推断；未达成不补发；新档默认值完整', () => {
  const out = AV.normalizeSave({ version: 2, progress: { checkpointIndex: 1, souls: 42 } }, 100);
  assert.equal(out.version, 3);
  assert.equal(out.progress.chapters.ch1.cleared, true);
  assert.equal(out.progress.chapters.ch2.cleared, false);
  assert.deepEqual(out.progress.weapons.owned, ['ember_longsword', 'cinder_twins']);
  assert.ok(out.progress.skins.owned.includes('ashen_wanderer') === false, 'ch2 未通不解锁灰烬旅人');
  const d = AV.defaultSave(0);
  assert.deepEqual(d.progress.chapters.ch1, { cleared: false, bossDefeated: false, bestRank: null, clearedAt: 0, sRewarded: false, playCount: 0 });
  assert.deepEqual(d.progress.weapons, { owned: ['ember_longsword'], level: { ember_longsword: 1 }, equipped: 'ember_longsword' });
  assert.deepEqual(d.progress.skins, { owned: ['ember_wanderer'], equipped: 'ember_wanderer' });
  assert.deepEqual(d.progress.fxSkins, { owned: ['fx_ember_gold'], equipped: 'fx_ember_gold' });
  assert.deepEqual(d.progress.materials, { ember_crystal: 0, shadow_dust: 0, frost_shard: 0, skill_shard: 0 });
  assert.deepEqual(d.progress.skills, { ember_slash: 1 });
  assert.equal(d.progress.signIn.streak, 0);
  assert.equal(d.progress.trials.attemptsUsed, 0);
});

test('v1.2 不卖数值：progression 不读取 ads/consent；广告字段任意值不影响武器/技能升级与解锁', () => {
  const P = AV.Progression;
  const pA = P.createProgress({ ads: { runRevives: 100, lastRequestAt: 1, firstLaunchAt: 1 }, consent: 'granted' });
  const pB = P.createProgress({ ads: { runRevives: 0, lastRequestAt: 0, firstLaunchAt: 0 }, consent: null });
  pA.chapters.ch1.cleared = true; pB.chapters.ch1.cleared = true;
  const rA = P.refreshUnlocks(pA, {}); const rB = P.refreshUnlocks(pB, {});
  assert.deepEqual(rA.newSkills, rB.newSkills);
  assert.deepEqual(pA.weapons.owned, pB.weapons.owned);
  assert.equal(P.applyWeaponUpgrade(pA, 'ember_longsword').ok, false);
  assert.equal(P.applySkillUpgrade(pA, 'ember_slash').ok, false);
});
