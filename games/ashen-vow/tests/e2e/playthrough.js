/**
 * 真实浏览器无广告通关 Bot（QA 验收用）：
 * - 通过真实 UI 点击完成同意/开始/关闭教学/放弃回祭坛/解锁继续/胜利；
 * - 通过 InputManager 的虚拟输入接口 + BotCore 决策驱动真实 Player/Enemy/Game 逻辑（无任何数值修改）；
 * - 验证：拒绝广告路线可完整通关（击败精英、Boss 两阶段、解锁技能）并生成通关截图。
 * 运行：node tests/e2e/playthrough.js [width] [height] [mobile:0|1]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { launch, sleep } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const SHOTS = path.join(ROOT, 'tests', 'qa', 'shots');

function injectBot() {
  const coreSrc = fs.readFileSync(path.join(ROOT, 'tests', 'qa', 'bot-core.js'), 'utf8');
  const installer = `
    (function(){
      ${coreSrc}
      var app = window.AshenVow;
      var core = window.AshenQA.BotCore;
      var qa = window.__qaBot = {
        running: false, finished: false, failed: null, mem: { handled: {} },
        events: [], stepCount: 0, lastActionAt: 0, mode: '', overlay: '', overlayAt: 0,
        deaths: 0, rests: [], unlocks: [], interactArmedFor: -1, lastZone: null, lastBossHp: null,
        lastStepAt: performance.now()
      };
      app.game.on('boss_start', function(p){ qa.events.push({t: app.game.time, type:'boss_start', hp: p.boss.hp}); });
      app.game.on('boss_roar', function(p){ qa.events.push({t: app.game.time, type:'boss_roar', hp: Math.round(p.boss.hp)}); });
      app.game.on('boss_phase', function(p){ qa.events.push({t: app.game.time, type:'boss_phase', hp: Math.round(p.boss.hp)}); });
      app.game.on('unlocks', function(r){ qa.events.push({t: app.game.time, type:'unlocks', skills:r.newSkills.slice(), passives:r.newPassives.slice(), ach:r.newAchievements.slice()}); });
      app.game.on('boss_defeated', function(){ qa.events.push({t: app.game.time, type:'boss_defeated'}); });
      app.game.on('zone_enter', function(p){ qa.events.push({t: app.game.time, type:'zone', zone:p.zone.id}); });
      var origTick = app.tick.bind(app);
      function click(sel){ var el = document.querySelector(sel); if (el && !el.disabled && el.getClientRects().length > 0) { el.click(); return true; } return false; }
      qa.step = function(app, now) {
        var g = app.game;
        var t = now / 1000;
        qa.stepCount++;
        if (app.scene !== 'game') return;
        if (qa.mode !== app.mode || qa.overlay !== app.overlay) {
          qa.mode = app.mode; qa.overlay = app.overlay; qa.overlayAt = t;
        }
        var mode = app.mode;
        if (mode === 'victory' || g.progress.allCleared) {
          if (!qa.finished) { qa.finished = true; qa.running = false; qa.victoryAt = t; }
          return;
        }
        if (mode === 'paused' && app.overlay === 'chapter_clear') {
          clearHolds(app);
          if (now - qa.overlayAt > 220 && now - qa.lastActionAt > 260) {
            if (click('#btn-chapter-next')) { qa.lastActionAt = now; qa.interactArmedFor = -1; qa.mem.handled = {}; qa.chapterClears = (qa.chapterClears || 0) + 1; }
          }
          return;
        }
        if (mode === 'unlock') {
          clearHolds(app);
          if (now - qa.lastActionAt > 260) { if (click('#btn-unlock-continue')) { qa.lastActionAt = now; } }
          return;
        }
        if (mode === 'dead') {
          clearHolds(app);
          if (app.deathArmed && now - qa.lastActionAt > 380) {
            if (click('#btn-give-up')) {
              qa.deaths++; qa.lastActionAt = now; qa.mem.handled = {};
              qa.events.push({t: g.time, type:'give_up', checkpointIndex:g.progress.checkpointIndex});
            }
          }
          return;
        }
        if (mode === 'paused' && app.overlay === 'lore') {
          clearHolds(app);
          if (now - qa.overlayAt > 160 && now - qa.lastActionAt > 220) {
            if (click('#btn-lore-close')) { qa.lastActionAt = now; }
          }
          return;
        }
        if (mode === 'paused' && app.overlay === 'bonfire') {
          clearHolds(app);
          if (now - qa.overlayAt > 160 && now - qa.lastActionAt > 220) {
            if (click('#btn-rest')) {
              qa.lastActionAt = now;
              qa.rests.push(g.progress.checkpointIndex + 1);
              qa.events.push({t: g.time, type:'rest', checkpointIndex:g.progress.checkpointIndex});
            }
          }
          return;
        }
        if (mode !== 'playing') { clearHolds(app); return; }
        qa.lastStepAt = now;

        // 1) 祭坛休息：到达下一个检查点且周围无仇恨敌人 → 走真实交互按键（W）
        var p = g.player;
        if (!g.bossActive) {
          var cps = g.world.checkpoints;
          var nextIdx = g.progress.checkpointIndex + 1;
          if (nextIdx < cps.length && qa.interactArmedFor !== nextIdx) {
            var cp = cps[nextIdx];
            if (g.interactTarget && g.interactTarget.type === 'bonfire' && g.interactTarget.index === nextIdx) {
              var threat = false;
              for (var i = 0; i < g.enemies.list.length; i++) {
                var e = g.enemies.list[i];
                if (!e.dead && e.type !== 'boss' && e.aggro && Math.abs(e.x - p.x) < 230) { threat = true; break; }
              }
              if (!threat) {
                clearHolds(app);
                app.input.pressVirtual('interact');
                qa.interactArmedFor = nextIdx;
                qa.lastActionAt = now;
                return;
              }
            }
          }
          if (g.progress.checkpointIndex >= nextIdx) qa.interactArmedFor = -1;
        }

        // 2) BotCore 决策 → 虚拟输入（与真实键盘/触屏走同一 InputManager）
        var snap = g.getSnapshot();
        var d = core.decide(snap, qa.mem);
        app.input.setVirtualDown('left', !!d.left);
        app.input.setVirtualDown('right', !!d.right);
        app.input.setVirtualDown('guard', !!d.guard);
        for (var k = 0; k < d.taps.length; k++) app.input.pressVirtual(d.taps[k]);
      };
      function clearHolds(app) {
        app.input.setVirtualDown('left', false);
        app.input.setVirtualDown('right', false);
        app.input.setVirtualDown('guard', false);
      }
      app.tick = function(now) {
        if (qa.running) {
          try { qa.step(app, now); } catch (err) { qa.failed = String(err && err.stack || err); qa.running = false; }
        }
        return origTick(now);
      };
      qa.start = function(){ qa.running = true; qa.finished = false; qa.failed = null; qa.lastActionAt = 0; };
    })();
  `;
  return installer;
}

async function runPlaythrough(opts) {
  opts = opts || {};
  const width = opts.width || 1280, height = opts.height || 720;
  const mobile = !!opts.mobile;
  const maxMs = opts.maxMs || 420000;
  const cdp = await launch({ width, height, mobile, dpr: mobile ? 2 : 1, debugPort: opts.debugPort || 9460, shotsDir: SHOTS });
  const consent = opts.consent || 'granted';
  const result = { ok: false, width, height, mobile, consent, bootMs: cdp.bootMs, log: [], errors: [] };
  try {
    await cdp.mouseClick(consent === 'declined' ? '#btn-consent-no' : '#btn-consent-yes');
    await sleep(220);
    await cdp.mouseClick('#btn-primary');
    await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial overlay');
    await sleep(180);
    await cdp.screenshot(path.join(SHOTS, `pt-${width}x${height}-01-tutorial.png`));
    await cdp.mouseClick('#btn-tutorial-close');
    await sleep(250);
    await cdp.eval(injectBot());
    await cdp.eval('window.__qaBot.start()');
    const t0 = Date.now();
    let lastLog = 0, shotBoss = false, shots = 0;
    while (Date.now() - t0 < maxMs) {
      const st = await cdp.eval('JSON.stringify({finished:window.__qaBot.finished,failed:window.__qaBot.failed,mode:window.AshenVow.mode,overlay:window.AshenVow.overlay,scene:window.AshenVow.scene,fps:window.AshenVow.fps,deaths:window.__qaBot.deaths,rests:window.__qaBot.rests,snap:(function(){var s=window.AshenVow.game.getSnapshot();return {t:s.time,x:Math.round(s.player.x),hp:s.player.hp,maxHp:s.player.maxHp,fl:s.player.flasks,st:Math.round(s.player.stamina),zone:s.zone,souls:s.progress.souls,kills:s.progress.stats.kills,skills:s.progress.unlockedSkills,passives:s.progress.unlockedPassives,bossActive:s.bossActive,bossHp:s.boss?Math.round(s.boss.hp):null,bossMax:s.boss?s.boss.maxHp:null,bossPhase:s.boss?s.boss.phase:null,bossDead:s.boss?s.boss.dead:null};})()})');
      const s = JSON.parse(st);
      if (Date.now() - lastLog > 5000) {
        lastLog = Date.now();
        result.log.push(`[${((Date.now()-t0)/1000).toFixed(1)}s real | ${s.snap.t.toFixed(1)}s sim] mode=${s.mode} overlay=${s.overlay} x=${s.snap.x} hp=${s.snap.hp}/${s.snap.maxHp} fl=${s.snap.fl} kills=${s.snap.kills} deaths=${s.deaths} skills=${s.snap.skills.length} boss=${s.snap.bossActive ? s.snap.bossHp + '/' + s.snap.bossMax + ' p' + s.snap.bossPhase : '-'} fps=${s.fps}`);
        console.log(result.log[result.log.length - 1]);
      }
      if (s.snap.bossActive && !shotBoss) {
        shotBoss = true;
        await cdp.screenshot(path.join(SHOTS, `pt-${width}x${height}-02-boss.png`));
      }
      if (s.snap.bossActive && s.snap.bossPhase === 2 && shots < 1) {
        shots++;
        await cdp.screenshot(path.join(SHOTS, `pt-${width}x${height}-03-boss-phase2.png`));
      }
      if (s.failed) { result.errors.push('bot failed: ' + s.failed); break; }
      if (s.finished) { result.ok = true; break; }
      await sleep(240);
    }
    if (result.ok) {
      await sleep(500);
      await cdp.screenshot(path.join(SHOTS, `pt-${width}x${height}-04-victory.png`));
      const dbg = JSON.parse(await cdp.eval('JSON.stringify(window.AshenVow.getDebugState())'));
      result.debug = dbg;
      result.fps = dbg.fps;
      result.progress = dbg.game.progress;
      result.ads = dbg.game.ads;
      result.victoryEvents = JSON.parse(await cdp.eval('JSON.stringify(window.__qaBot.events)'));
      result.rests = JSON.parse(await cdp.eval('JSON.stringify(window.__qaBot.rests)'));
      result.victoryEvents2 = result.victoryEvents;
      const adTotals = dbg.analytics ? dbg.analytics.totals : null;
      result.adRequests = adTotals ? adTotals.adRequests : null;
      result.adClicks = adTotals ? adTotals.adClicks : null;
      result.skills8 = result.progress.unlockedSkills.length === 8;
      result.allCleared = !!result.progress.allCleared;
      result.noAdEvents = result.ads.runRevives === 0 && result.ads.runDropProtects === 0 && result.ads.checkpointBlessingUsed === 0 && (!adTotals || (adTotals.adRequests === 0 && adTotals.adClicks === 0));
      result.deathsOk = (result.progress.stats.deaths || 0) <= 2;
      result.verdict = result.ok && result.skills8 && result.allCleared && result.noAdEvents && result.deathsOk;
    } else {
      await cdp.screenshot(path.join(SHOTS, `pt-${width}x${height}-99-stuck.png`));
      result.final = JSON.parse(await cdp.eval('JSON.stringify(window.AshenVow.getDebugState())'));
    }
    result.pageErrors = cdp.pageErrors.slice();
    result.consoleErrors = cdp.consoleErrors.slice();
    result.requests = cdp.requests.slice();
    return result;
  } finally {
    cdp.close();
    cdp.cleanup();
  }
}

if (require.main === module) {
  const w = parseInt(process.argv[2] || '1280', 10);
  const h = parseInt(process.argv[3] || '720', 10);
  const mobile = process.argv[4] === '1';
  const consent = process.argv[5] === 'declined' ? 'declined' : 'granted';
  runPlaythrough({ width: w, height: h, mobile, consent }).then(r => {
    console.log('==== PLAYTHROUGH RESULT ====');
    console.log(JSON.stringify({
      ok: r.ok, verdict: r.verdict, skills8: r.skills8, allCleared: r.allCleared, noAdEvents: r.noAdEvents, deathsOk: r.deathsOk, adRequests: r.adRequests, adClicks: r.adClicks,
      width: r.width, height: r.height, mobile: r.mobile, consent: r.consent, bootMs: r.bootMs, fps: r.fps,
      rests: r.rests, pageErrors: r.pageErrors, consoleErrors: r.consoleErrors,
      progress: r.progress ? { bossDefeated: r.progress.bossDefeated, allCleared: r.progress.allCleared, eliteDefeated: r.progress.eliteDefeated, skills: r.progress.unlockedSkills, passives: r.progress.unlockedPassives, achievements: r.progress.achievements, chapters: r.progress.chapters, weapons: r.progress.weapons, skins: r.progress.skins, stats: r.progress.stats } : null,
      ads: r.ads, errors: r.errors, finalMode: r.final ? { mode: r.final.mode, overlay: r.final.overlay, error: r.final.error } : null
    }, null, 2));
    const cleanConsole = r.consoleErrors.filter(x => !/ERR_CONNECTION_RESET|ERR_SOCKET_NOT_CONNECTED/.test(x));
    const passed = r.verdict && r.pageErrors.length === 0 && cleanConsole.length === 0;
    if (!passed) {
      console.error('VERDICT FAILED:', JSON.stringify({ ok: r.ok, skills8: r.skills8, allCleared: r.allCleared, noAdEvents: r.noAdEvents, deathsOk: r.deathsOk, pageErrors: r.pageErrors, cleanConsole }));
      if (r.final && r.final.game) console.log('FINAL GAME', JSON.stringify(r.final.game.player), JSON.stringify(r.final.game.boss), JSON.stringify(r.final.game.enemies.map(e => ({t:e.type,x:e.x,hp:e.hp,dead:e.dead,st:e.state,agg:e.aggro}))));
      process.exitCode = 1;
    }
  }).catch(e => { console.error(e.stack || e); process.exitCode = 1; });
}
module.exports = { runPlaythrough };
