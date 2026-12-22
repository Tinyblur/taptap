/*
 * Node 无头模拟通关（QA 调试用）：使用与浏览器 Bot 相同的 BotCore 决策 + 真实 Player/Enemy/Game 逻辑。
 * v1.2：依次无广告通关 6 章（ch1–ch6），含中 Boss/精英/终 Boss/章节机关/首通奖励/技能解锁。
 * 不启用广告：死亡后回祭坛继续。运行：node tests/qa/sim-playthrough.js [--god] [--chapter ch3]
 */
'use strict';
const path = require('path');
const base = path.join(__dirname, '..', '..', 'src');
['config.js', 'render/pixel-font.js', 'game/fx.js', 'core/analytics.js', 'core/storage.js', 'core/progression.js', 'core/activities.js', 'core/ads.js', 'core/revive-fsm.js', 'game/chapters.js', 'game/boss-ai.js', 'game/enemies.js', 'game/player.js', 'game/game.js', 'audio/audio.js', 'render/pixel-art.js'].forEach(f => require(path.join(base, f)));
const BotCore = require('./bot-core.js');
const AV = globalThis.AV;
const CONFIG = AV.CONFIG;
const DT = 1 / 60;

function FakeInput() { this.down = {}; this.pressed = {}; }
FakeInput.prototype.consume = function (a) { if (this.pressed[a]) { this.pressed[a] = false; return true; } return false; };
FakeInput.prototype.isDown = function (a) { return !!this.down[a]; };
FakeInput.prototype.axis = function () { return (this.down.right ? 1 : 0) - (this.down.left ? 1 : 0); };
FakeInput.prototype.setVirtualDown = function (a, on) { this.down[a] = !!on; };
FakeInput.prototype.pressVirtual = function (a) { this.pressed[a] = true; };
FakeInput.prototype.clear = function () { this.down = {}; this.pressed = {}; };

function run(options) {
  options = options || {};
  const input = new FakeInput();
  let simTime = 0;
  const clock = () => 1000000 + simTime * 1000;
  const save = AV.defaultSave(1000);
  save.consent = 'declined';
  const game = new AV.Game({ input, save, adPolicy: new AV.AdPolicy({ now: clock }), clock, chapters: true });
  game.viewW = 584;
  const mem = { handled: {} };
  const log = [];
  const chapterResults = [];
  const restDone = [];
  const events = [];
  const god = !!options.god;
  const dt = DT;
  let lastLog = -1;
  const maxSim = options.maxSim || 1500;
  const chaptersToRun = options.chapter ? [options.chapter] : CONFIG.chapterOrder.slice();
  game.on('boss_start', p => events.push('boss_start:' + (p.boss.type || 'boss')));
  game.on('boss_phase', p => events.push('boss_phase:' + p.phase));
  game.on('midboss_defeated', p => events.push('midboss_defeated:' + p.boss.type));
  game.on('elite_defeated', p => events.push('elite_defeated'));
  game.on('chapter_clear', p => events.push('chapter_clear:' + p.chapterId + ':' + p.rank));

  let first = true;
  function autoGrow(prog) {
    // 模拟玩家在营地用游戏内资源升级：优先把已装备武器升到当前章节推荐档，再升主力技能
    const P = AV.Progression;
    for (let guard = 0; guard < 40; guard++) {
      let acted = false;
      // 技能升级（已解锁）
      for (const sid of prog.unlockedSkills) {
        const up = P.skillUpgradeInfo(prog, sid);
        if (up.canUpgrade) { P.applySkillUpgrade(prog, sid); acted = true; }
      }
      // 武器升级：优先当前装备，其次拥有的其它武器
      const order = [prog.weapons.equipped].concat(prog.weapons.owned);
      for (const wid of order) {
        const up = P.weaponUpgradeInfo(prog, wid);
        if (up.canUpgrade) { P.applyWeaponUpgrade(prog, wid); acted = true; }
      }
      if (!acted) break;
    }
  }
  for (const chId of chaptersToRun) {
    autoGrow(game.progress);
    // 选择已拥有中最高等级/最高伤害的武器
    (function pickWeapon(prog) {
      const P = AV.Progression;
      let best = prog.weapons.equipped, bestScore = -1;
      for (const wid of prog.weapons.owned) {
        const def = AV.CONFIG.weapons[wid];
        const lv = prog.weapons.level[wid] || 1;
        const dmg = (def.attackMul.light1 || 1) * (1 + (AV.CONFIG.weaponLevels[lv - 1] || {}).dmgMul || 0.05);
        const score = dmg + lv * 0.15 + (wid === 'shadow_katana' ? 0.1 : 0);
        if (score > bestScore) { bestScore = score; best = wid; }
      }
      P.equipItem(prog, 'weapon', best);
    })(game.progress);
    game.loadChapter(chId, { checkpointIndex: 0 });
    // 跳过教学以外：给 0.6s 无敌起手
    game.player.invuln = 0.8;
    input.clear(); mem.handled = {}; lastLog = -1;
    let steps = 0;
    const maxSteps = (options.maxSimPerChapter || 420) * 60;
    while (steps < maxSteps) {
      steps++;
      simTime += dt;
      if (game.state === 'dead') {
        log.push(`[${chId} ${game.time.toFixed(1)}s] 死亡 @x=${game.player.x.toFixed(0)} deaths=${game.progress.stats.deaths} boss=${Math.round(game.bossActive && game.getActiveBoss() ? game.getActiveBoss().hp : 0)}`);
        game.returnToCheckpoint('give_up');
        game.player.invuln = 0.8;
        input.clear(); mem.handled = {}; lastLog = -1;
        continue;
      }
      if (game.pendingChapterClear) break;
      if (god && game.player.hp < game.player.maxHp) game.player.hp = game.player.maxHp;
      // 非 Boss 战时在到达新祭坛后休息（与真实 UI 的 W→休息 等价）
      if (!game.bossActive) {
        const p = game.player;
        const cps = game.world.checkpoints || [];
        for (let ci = 1; ci < cps.length; ci++) {
          const cp = cps[ci];
          if (ci <= game.progress.checkpointIndex) continue;
          if (Math.abs(p.x - cp.x) <= 34) {
            let threat = false;
            for (const e of game.enemies.list) {
              if (!e.dead && !e.isBoss && e.aggro && Math.abs(e.x - p.x) < 230) { threat = true; break; }
            }
            if (!threat) {
              game.restAtCheckpoint(ci);
              input.clear(); mem.handled = {};
              restDone.push(chId + ':' + ci);
              log.push(`[${chId} ${game.time.toFixed(1)}s] 休息 @${cp.name} (CP${ci + 1})`);
              lastLog = -1;
              break;
            }
          }
        }
      }
      const snap = game.getSnapshot();
      const decision = BotCore.decide(snap, mem);
      input.setVirtualDown('left', !!decision.left);
      input.setVirtualDown('right', !!decision.right);
      input.setVirtualDown('guard', !!decision.guard);
      for (const tap of (decision.taps || [])) input.pressVirtual(tap);
      game.update(dt);
      const intSec = Math.floor(game.time / 5);
      if (intSec !== lastLog) {
        lastLog = intSec;
        const s = game.getSnapshot();
        const b = s.bossActive && s.boss ? (Math.round(s.boss.hp) + '/' + s.boss.maxHp + ' p' + s.boss.phase) : '-';
        log.push(`[${chId} ${s.time.toFixed(1)}s] x=${s.player.x.toFixed(0)}/${s.chapter.width} hp=${s.player.hp}/${s.player.maxHp} fl=${s.player.flasks} st=${s.player.stamina} souls=${s.progress.souls} kill=${s.progress.stats.kills} w=${s.player.weapon}:Lv${s.player.weaponLevel} sk=${s.progress.unlockedSkills.length} boss=${b}`);
      }
    }
    const clear = game.pendingChapterClear;
    const rec = {
      chapter: chId,
      cleared: !!clear,
      rank: clear ? clear.rank : null,
      elapsed: clear ? clear.elapsed : null,
      deaths: clear ? clear.deaths : null,
      hits: clear ? clear.hits : null,
      first: clear ? clear.first : false,
      rewards: clear ? clear.rewards : null,
      steps,
      x: Math.round(game.player.x),
      bossAlive: game.bossActive && game.getActiveBoss() ? Math.round(game.getActiveBoss().hp) : null
    };
    chapterResults.push(rec);
    log.push(`[${chId}] RESULT cleared=${rec.cleared} rank=${rec.rank} elapsed=${rec.elapsed}s deaths=${rec.deaths} hits=${rec.hits} first=${rec.first}`);
    if (!rec.cleared) break;
    if (chId !== chaptersToRun[chaptersToRun.length - 1]) {
      const next = clear.nextChapter || CONFIG.chapterOrder[CONFIG.chapterOrder.indexOf(chId) + 1];
      game.pendingChapterClear = null;
      game.paused = false;
      first = false;
      if (!next) break;
      // 下一轮 loadChapter
      game._nextChapterId = next;
    } else {
      game.pendingChapterClear = null;
      game.paused = false;
    }
    if (game._nextChapterId) { /* handled by for loop; nothing */ }
  }
  return { game, simTime, log, restDone, chapterResults, events, victory: chapterResults.length === chaptersToRun.length && chapterResults.every(c => c.cleared), save, input };
}

function runAll(options) {
  options = options || {};
  // 多章连续：for 循环中每章重新 loadChapter（使用 chaptersToRun 顺序）
  return run(options);
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const god = args.includes('--god');
  const chIdx = args.indexOf('--chapter');
  const chapter = chIdx >= 0 ? args[chIdx + 1] : null;
  const r = runAll({ maxSim: 1800, maxSimPerChapter: 480, god, chapter });
  console.log('==== LOG ====');
  for (const l of r.log) console.log(l);
  const p = r.game.progress;
  const last = r.chapterResults[r.chapterResults.length - 1] || {};
  console.log('==== RESULT ====');
  console.log(JSON.stringify({
    victory: r.victory, simTime: +r.game.time.toFixed(1), god, chapter,
    chapters: r.chapterResults,
    totalDeaths: p.stats.deaths, kills: p.stats.kills,
    skills: p.unlockedSkills, passives: p.unlockedPassives, ach: Object.keys(p.achievements),
    weapons: p.weapons.owned, weaponLevels: p.weapons.level, skins: p.skins.owned, fxSkins: p.fxSkins.owned,
    materials: p.materials, souls: p.souls, chaptersCleared: p.stats.chaptersCleared,
    bossDefeated: p.bossDefeated, allCleared: !!p.allCleared,
    boss: (() => { const b = r.game.enemies.getBoss(); return b ? { hp: Math.round(b.hp), maxHp: b.maxHp, dead: b.dead, phase: b.phase } : null; })(),
    events: r.events
  }, null, 2));
  if (!r.victory) process.exitCode = 2;
}
module.exports = { run, runAll };
