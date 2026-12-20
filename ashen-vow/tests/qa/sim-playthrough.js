/*
 * Node 无头模拟通关（QA 调试用）：使用与浏览器 Bot 相同的 BotCore 决策 + 真实 Player/Enemy/Game 逻辑。
 * 不启用广告：死亡后回祭坛继续；验证核心流程与平衡。运行：node tests/qa/sim-playthrough.js
 */
'use strict';
const path = require('path');
const base = path.join(__dirname, '..', '..', 'src');
['config.js', 'render/pixel-font.js', 'game/fx.js', 'core/analytics.js', 'core/storage.js', 'core/progression.js', 'core/ads.js', 'core/revive-fsm.js', 'game/boss-ai.js', 'game/enemies.js', 'game/player.js', 'game/game.js', 'audio/audio.js', 'render/pixel-art.js'].forEach(f => require(path.join(base, f)));
const BotCore = require('./bot-core.js');
const AV = globalThis.AV;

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
  const clock = () => 1000000 + simTime * 1000;
  let simTime = 0;
  const save = AV.defaultSave(1000);
  save.consent = 'declined';
  const game = new AV.Game({ input, save, adPolicy: new AV.AdPolicy({ now: clock }) });
  game.viewW = 584;
  game.beginJourney('new');
  game.on('boss_start', p => log.push('[event] boss_start hp=' + Math.round(p.boss.hp) + ' max=' + p.boss.maxHp));
  game.on('boss_roar', p => log.push('[event] boss_roar hp=' + Math.round(p.boss.hp)));
  game.on('boss_phase', p => log.push('[event] boss_phase phase=' + p.phase + ' hp=' + Math.round(p.boss.hp)));
  game.on('poise_break', p => log.push('[event] poise_break ' + (p.enemy && p.enemy.type) + ' @' + game.time.toFixed(1)));
  const mem = { handled: {} };
  const maxSim = options.maxSim || 600;
  const dt = 1 / 60;
  const log = [];
  let lastLog = -1, lastZone = null, lastDeaths = 0, restDone = [];
  let god = !!options.god;
  const origTakeHit = game.player.receiveAttack.bind(game.player);
  if (god) {
    game.player.receiveAttack = function (attack) {
      const wasFull = this.hp;
      this.hp = this.maxHp; // 仅诊断用：忽略伤害
      const res = origTakeHit(attack);
      if (res.outcome === 'hit' || res.outcome === 'dead') return { outcome: 'invulnerable', damage: 0 };
      return res;
    };
  }
  let steps = 0;
  let peakEnemies = 0;
  while (steps < maxSim * 60) {
    steps++;
    simTime += dt;
    // 死亡：无广告模式 → 回祭坛（模拟玩家点“放弃并回祭坛”）
    if (game.state === 'dead') {
      if (log.length < 400) log.push(`[${game.time.toFixed(1)}s] 死亡 @x=${game.player.x.toFixed(0)} zone=${game.currentZone && game.currentZone.id} boss=${Math.round(game.bossActive ? game.enemies.getBoss().hp : 0)} deaths=${game.progress.stats.deaths}`);
      game.returnToCheckpoint('give_up');
      game.player.invuln = 0.8;
      input.clear(); mem.handled = {};
      lastLog = -1;
      continue;
    }
    // 玩家暂停? 无。
    if (game.pendingVictory) break;
    // 检查点休息（真实 UI 中通过 W → 面板“休息”完成；这里直接调用同一逻辑）
    if (!game.bossActive) {
      const p = game.player;
      const cps = AV.CONFIG.world.checkpoints;
      for (let ci = 1; ci < cps.length; ci++) {
        const cp = cps[ci];
        if (ci <= game.progress.checkpointIndex) continue;
        if (Math.abs(p.x - cp.x) <= 34) {
          let threat = false;
          for (const e of game.enemies.list) {
            if (!e.dead && e.type !== 'boss' && e.aggro && Math.abs(e.x - p.x) < 230) { threat = true; break; }
          }
          if (!threat) {
            game.restAtCheckpoint(ci);
            input.clear(); mem.handled = {};
            restDone.push(ci);
            log.push(`[${game.time.toFixed(1)}s] 休息 @${cp.name} (CP${ci + 1})`);
            lastLog = -1;
            break;
          }
        }
      }
    }
    // 避免长时间卡住：如果没在休息/未进 Boss，正常驱动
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
      log.push(`[${s.time.toFixed(1)}s] x=${s.player.x.toFixed(0)} hp=${s.player.hp}/${s.player.maxHp} fl=${s.player.flasks} st=${s.player.stamina} zone=${s.zone} souls=${s.progress.souls} kill=${s.progress.stats.kills} unlock=[${s.progress.unlockedSkills.join(',')}] pass=[${s.progress.unlockedPassives.join(',')}] boss=${s.bossActive ? Math.round(s.boss.hp) + '/' + s.boss.maxHp + ' p' + s.boss.phase : '-'}`);
    }
    if (game.progress.bossDefeated) break;
  }
  return { game, steps, simTime, log, restDone, victory: game.progress.bossDefeated, save, input };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const god = args.includes('--god');
  const r = run({ maxSim: 900, god });
  console.log('==== LOG ====');
  for (const l of r.log) console.log(l);
  const p = r.game.progress;
  console.log('==== RESULT ====');
  console.log(JSON.stringify({
    victory: r.victory, simTime: +r.game.time.toFixed(1), steps: r.steps, god,
    zone: r.game.currentZone && r.game.currentZone.id, x: Math.round(r.game.player.x), hp: Math.round(r.game.player.hp),
    checkpoint: p.checkpointIndex, rests: p.stats.rests, restDone: r.restDone,
    stats: p.stats, skills: p.unlockedSkills, passives: p.unlockedPassives, ach: Object.keys(p.achievements),
    boss: { hp: Math.round(r.game.enemies.getBoss().hp), maxHp: r.game.enemies.getBoss().maxHp, dead: r.game.enemies.getBoss().dead, phase: r.game.enemies.getBoss().phase }
  }, null, 2));
  if (!r.victory) process.exitCode = 2;
}
module.exports = { run };
