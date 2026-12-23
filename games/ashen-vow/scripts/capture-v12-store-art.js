#!/usr/bin/env node
/*
 * 生成 v1.2 商店宣传图主视觉底图（真实游戏画面、无 HUD、无飘字/伤害数字）：
 *   release/taptap-v1.2/art/keyart-1920x1080.png
 * 说明：1:1 宣传图由 build-v12-store-images.js 基于同一主视觉裁切排版（横屏游戏 1440×1440 直接截图会触发竖屏提示）。
 * 仅在临时副本注入 QA 句柄用于场景布置；正式商店候选包不含 QA 句柄。
 * 运行：node scripts/capture-v12-store-art.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const H = require('../tests/e2e/harness');
const { sleep } = H;
const ROOT = path.resolve(__dirname, '..');
const STAGE = path.join(ROOT, 'release', 'taptap-v1.2', 'ashen-vow');
const OUT = path.join(ROOT, 'release', 'taptap-v1.2', 'art');
const QA_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-v12-art-qa-'));
function copyDir(src, dst) { fs.mkdirSync(dst, { recursive: true }); for (const ent of fs.readdirSync(src, { withFileTypes: true })) { const s = path.join(src, ent.name), d = path.join(dst, ent.name); if (ent.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d); } }
async function startServer(root, port) { return H.startFileServer(root, port); }
async function shoot(width, height, debugPort, name) {
  const port = 8177 + (debugPort - 9501);
  const srv = await startServer(QA_ROOT, port);
  const cdp = await H.launch({ port, debugPort, width, height, mobile: false, dpr: 1, clearStorage: true, shotsDir: OUT });
  try {
    await sleep(400);
    await cdp.eval(`(()=>{const a=AshenVow; a.applyConsent('declined'); a.save.progress.tutorialSeen=true; a.hideAllPanels(); a.overlay=null; a.scene='game'; a.mode='playing'; document.getElementById('screen-title').classList.add('is-hidden'); document.getElementById('hud').classList.remove('is-hidden'); a.game.loadChapter('ch6',{checkpointIndex:1}); a.setMode('playing'); a.input.releaseAll(); return true;})()`);
    await sleep(350);
    await cdp.eval(`(()=>{const a=AshenVow,g=a.game,p=g.player; g.progress.unlockedSkills=(AV.CONFIG.skillOrder||[]).slice(); p.x=1336; p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=99; p.state='idle'; p.action=null; return true;})()`);
    await cdp.eval(`AshenVow.input.setVirtualDown('right', true)`);
    await cdp.waitFor('window.AshenVow.game.bossActive === true', 8000, 'bossActive');
    await cdp.eval(`AshenVow.input.setVirtualDown('right', false)`);
    await sleep(300);
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player,b=g.enemies.getBoss(); if(!b) return false; p.x=1392; p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=99; p.state='idle'; p.action=null; b.hp=Math.floor(b.maxHp*0.45); return true;})()`);
    await cdp.waitFor('window.AshenVow.game.enemies.getBoss().phase === 2', 12000, 'phase2');
    await sleep(750);
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player,b=g.enemies.getBoss(); p.x=1372; p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=99; p.state='idle'; p.action=null; p.cooldowns={}; g.progress.unlockedSkills=(AV.CONFIG.skillOrder||[]).slice(); b.x=1482; b.state='idle'; b.attackTimer=99; b.hp=Math.floor(b.maxHp*0.6); b.phase=2; g.flash=null; if(g.enemies){g.enemies.list.forEach(function(e){e.hitFlash=0;e.hurtFlash=0;});} g.snapCamera(); if(g.fx){g.fx.spawnEmbers(p.x+10, p.y-24, 10, {colors:['#fff8e0','#ffd166','#ff8a3d','#ff5a3c'], spread:80, rise:60, life:1.4, size:2});} p._startSkill('ember_slash'); return true;})()`);
    await sleep(95);
    await cdp.eval(`(()=>{const st=document.createElement('style'); st.id='art-hide-ui'; st.textContent='#hud,#touch-controls,#interact-wrap,#boss-bar,#zone-banner,#toast-stack,.combo,.vignette,.scanlines,#cutin,#screen-death,#screen-pause,.overlay-screen,#modal-consent,#panel-tutorial,.screen-title{display:none!important}'; document.head.appendChild(st); const g=AshenVow.game; if(g.fx){g.fx.texts.length=0;} if(g.enemies){g.enemies.list.forEach(function(e){e.hitFlash=0;e.hurtFlash=0;});} g.flash=null; const p=g.player; if(p){p.guardFlash=0;p.reviveInvuln=0;p.hurtInvuln=0;} g.paused=true; return true;})()`);
    await sleep(140);
    await cdp.screenshot(path.join(OUT, name));
    console.log('captured', name);
  } finally { cdp.close(); cdp.cleanup(); try { srv.close(); } catch (e) {} }
}
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  copyDir(STAGE, QA_ROOT);
  let main = fs.readFileSync(path.join(QA_ROOT, 'src/main.js'), 'utf8');
  main = main.replace('/* 商店候选包：不暴露调试句柄 */', 'global.AshenVow = app;');
  if (!/global\.AshenVow = app/.test(main)) throw new Error('临时副本注入 QA 句柄失败');
  fs.writeFileSync(path.join(QA_ROOT, 'src/main.js'), main);
  try {
    await shoot(1920, 1080, 9501, 'keyart-1920x1080.png');
  } catch (e) { console.error('ART ERROR', e.stack || e); process.exitCode = 1; }
  finally { try { fs.rmSync(QA_ROOT, { recursive: true, force: true }); } catch (e) {} }
})();
