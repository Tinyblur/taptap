#!/usr/bin/env node
/*
 * 生成无 HUD/无操作 UI 的商店主视觉底图（真实游戏画面，由像素渲染器绘制）：
 *   release/taptap-store/art/art-boss-1920x1080.png
 *   release/taptap-store/art/art-boss-1440.png
 * 仅在临时副本注入 AV_STORE_RELEASE_QA 做场景布置；正式商店包不含 QA 句柄。
 * 运行：node scripts/capture-store-art.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const H = require('../tests/e2e/harness');
const { sleep } = H;
const ROOT = path.resolve(__dirname, '..');
const STORE = path.join(ROOT, 'release', 'taptap-store', 'ashen-vow');
const OUT = path.join(ROOT, 'release', 'taptap-store', 'art');
const QA_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-art-qa-'));
function copyDir(src, dst) { fs.mkdirSync(dst, { recursive: true }); for (const ent of fs.readdirSync(src, { withFileTypes: true })) { const s = path.join(src, ent.name), d = path.join(dst, ent.name); if (ent.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d); } }
async function startServer(root, port) { const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '-d', root], { stdio: 'ignore' }); for (let i = 0; i < 30; i++) { try { const r = await fetch('http://127.0.0.1:' + port + '/index.html'); await r.arrayBuffer(); return srv; } catch (e) { await sleep(100); } } return srv; }
async function shoot(width, height, debugPort, name) {
  const cdp = await H.launch({ port: 8167, debugPort, width, height, mobile: false, dpr: 1, clearStorage: true, shotsDir: OUT });
  try {
    await sleep(350);
    await cdp.mouseClick('#btn-primary');
    await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
    await sleep(150);
    await cdp.mouseClick('#btn-tutorial-close');
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing');
    await sleep(250);
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player; g.restAtCheckpoint(2); p.x=1304; p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=3.0; p.state='idle'; p.action=null;})()`);
    await sleep(200);
    await cdp.eval(`AshenVow.input.setVirtualDown('right', true)`);
    await cdp.waitFor('window.AshenVow.game.bossActive === true', 5000, 'bossActive');
    await cdp.eval(`AshenVow.input.setVirtualDown('right', false)`);
    await sleep(500);
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player,b=g.enemies.getBoss(); p.hp=p.maxHp; p.invuln=5.0; p.state='idle'; p.action=null; p.buffer=null; b.hp=Math.floor(b.maxHp*0.45);})()`);
    await cdp.waitFor('window.AshenVow.game.enemies.getBoss().phase === 2', 7000, 'phase2');
    await sleep(350);
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player,b=g.enemies.getBoss(); p.x=1392; p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=5.0; p.state='idle'; p.action=null; p.buffer=null; p.cooldowns.ember_slash=0; b.x=1464; g.snapCamera();})()`);
    await sleep(280);
    await sleep(650);
    await cdp.eval(`(()=>{const st=document.createElement('style'); st.id='art-hide-ui'; st.textContent='#hud,#touch-controls,#interact-wrap,#boss-bar,#zone-banner,#toast-stack,.combo,.vignette,.scanlines{display:none!important} #screen-death,#screen-pause,.overlay-screen{display:none!important}'; document.head.appendChild(st);})()`);
    await sleep(90);
    await cdp.screenshot(path.join(OUT, name));
    console.log('art', name);
  } finally { cdp.close(); cdp.cleanup(); }
}
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  copyDir(STORE, QA_ROOT);
  let html = fs.readFileSync(path.join(QA_ROOT, 'index.html'), 'utf8');
  html = html.replace('window.AV_STORE_RELEASE = true;', 'window.AV_STORE_RELEASE = true; window.AV_STORE_RELEASE_QA = true;');
  fs.writeFileSync(path.join(QA_ROOT, 'index.html'), html);
  const srv = await startServer(QA_ROOT, 8167);
  try {
    await shoot(1920, 1080, 9495, 'art-boss-idle-1920x1080.png');
  } catch (e) { console.error('ART ERROR', e.stack || e); process.exitCode = 1; }
  finally { try { srv.kill('SIGKILL'); } catch (e) {} try { fs.rmSync(QA_ROOT, { recursive: true, force: true }); } catch (e) {} }
})();
