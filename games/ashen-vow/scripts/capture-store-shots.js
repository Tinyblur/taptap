#!/usr/bin/env node
/*
 * 从 TapTap 商店版（无广告）真实运行画面生成 1920×1080 商店截图：
 *   release/taptap-store/screenshots/store-01-title.png … store-06-victory.png
 * 说明：使用临时副本注入 AV_STORE_RELEASE_QA（仅测试用）以布置战斗场景；正式商店包不包含该开关。
 * 运行：node scripts/capture-store-shots.js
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
const OUT = path.join(ROOT, 'release', 'taptap-store', 'screenshots');
const QA_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-store-shot-'));
function copyDir(src, dst) { fs.mkdirSync(dst, { recursive: true }); for (const ent of fs.readdirSync(src, { withFileTypes: true })) { const s = path.join(src, ent.name), d = path.join(dst, ent.name); if (ent.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d); } }
async function startServer(root, port) {
  const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '-d', root], { stdio: 'ignore' });
  for (let i = 0; i < 30; i++) { try { const r = await fetch('http://127.0.0.1:' + port + '/index.html'); await r.arrayBuffer(); return srv; } catch (e) { await sleep(100); } }
  return srv;
}
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  copyDir(STORE, QA_ROOT);
  let html = fs.readFileSync(path.join(QA_ROOT, 'index.html'), 'utf8');
  html = html.replace('window.AV_STORE_RELEASE = true;', 'window.AV_STORE_RELEASE = true; window.AV_STORE_RELEASE_QA = true;');
  fs.writeFileSync(path.join(QA_ROOT, 'index.html'), html);
  const srv = await startServer(QA_ROOT, 8164);
  const cdp = await H.launch({ port: 8164, debugPort: 9498, width: 1920, height: 1080, mobile: false, dpr: 1, clearStorage: true, shotsDir: OUT });
  const shot = async (name) => { const p = path.join(OUT, name); await cdp.screenshot(p); console.log('shot', name); };
  try {
    await sleep(500);
    await shot('store-01-title.png');
    // 开始游戏
    await cdp.mouseClick('#btn-primary');
    await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
    await sleep(180);
    await cdp.mouseClick('#btn-tutorial-close');
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing');
    await sleep(350);

    // 1) 灰烬回廊：余烬斩（Q）命中多只敌人
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player; const hs=g.enemies.list.filter(e=>e.type==='husk'&&!e.dead); const ac=g.enemies.list.find(e=>e.type==='acolyte'&&!e.dead); p.x=455; p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=1.2; p.state='idle'; p.action=null; p.cooldowns.ember_slash=0; if(hs[0]){hs[0].x=490;hs[0].hp=Math.max(1,hs[0].hp);} if(hs[1]){hs[1].x=525;hs[1].hp=Math.max(1,hs[1].hp);} if(ac){ac.x=545;ac.hp=Math.max(1,ac.hp);} g.snapCamera();})()`);
    await sleep(120);
    await cdp.eval(`AshenVow.input.pressVirtual('skill:ember_slash')`);
    await sleep(170);
    await shot('store-02-ember-slash.png');
    await sleep(700);

    // 2) 断誓长桥：归烬·天陨（R）落在灰铠哨兵与侍从之间
    await cdp.eval(`(()=>{const g=AshenVow.game; g.restAtCheckpoint(1); if(g.progress.unlockedSkills.indexOf('skyfall')<0) g.progress.unlockedSkills.push('skyfall'); if(g.progress.unlockedSkills.indexOf('shadow_raid')<0) g.progress.unlockedSkills.push('shadow_raid'); const p=g.player; p.x=1048; p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=1.5; p.state='idle'; p.action=null; p.cooldowns.skyfall=0; const sen=g.enemies.list.find(e=>e.type==='sentinel'&&!e.dead); const ac=g.enemies.list.find(e=>e.type==='acolyte'&&!e.dead); if(sen){sen.x=1094; sen.state='idle'; sen.aggro=false; sen.hp=Math.max(1,Math.min(sen.hp,165));} if(ac){ac.x=1128; ac.hp=Math.max(1,ac.hp);} g.snapCamera();})()`);
    await sleep(200);
    await cdp.eval(`AshenVow.input.pressVirtual('skill:skyfall')`);
    await sleep(230);
    await shot('store-03-skyfall.png');
    await sleep(900);

    // 3) Boss 战：无冠者第一阶段
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player; g.restAtCheckpoint(2); p.x=1304; p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=2.0; p.state='idle'; p.action=null;})()`);
    await sleep(260);
    await cdp.eval(`AshenVow.input.setVirtualDown('right', true)`);
    await cdp.waitFor('window.AshenVow.game.bossActive === true', 5000, 'bossActive');
    await cdp.eval(`AshenVow.input.setVirtualDown('right', false)`);
    await sleep(420);
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player,b=g.enemies.getBoss(); p.x=1388; p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=2.0; p.state='idle'; p.action=null; p.buffer=null; p.cooldowns.ember_slash=0; b.hp=b.maxHp; b.x=1468; g.snapCamera();})()`);
    await sleep(350);
    await cdp.eval(`AshenVow.input.pressVirtual('skill:ember_slash')`);
    await sleep(200);
    await shot('store-04-boss-phase1.png');
    await sleep(900);

    // 4) Boss 战：无冠者第二阶段（真实 roar 转场后）
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player,b=g.enemies.getBoss(); p.hp=p.maxHp; p.invuln=3.0; p.state='idle'; p.action=null; b.hp=Math.floor(b.maxHp*0.45);})()`);
    await cdp.waitFor('window.AshenVow.game.enemies.getBoss().phase === 2', 6000, 'boss phase2');
    await sleep(350);
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player,b=g.enemies.getBoss(); p.x=1402; p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=3.0; p.state='idle'; p.action=null; p.buffer=null; p.cooldowns.ember_slash=0; p.cooldowns.skyfall=0; g.snapCamera();})()`);
    await sleep(320);
    await cdp.eval(`AshenVow.input.pressVirtual('skill:ember_slash')`);
    await sleep(210);
    await shot('store-05-boss-phase2.png');
    await sleep(500);

    // 5) 真实击杀 Boss → 解锁揭示 → 胜利结算
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player,b=g.enemies.getBoss(); p.x=Math.max(b.x-54,1300); p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=3.0; p.state='idle'; p.action=null; p.buffer=null; b.hp=1; g.snapCamera();})()`);
    await sleep(200);
    await cdp.eval(`AshenVow.input.pressVirtual('light')`);
    await cdp.waitFor("window.AshenVow.overlay === 'unlock' || window.AshenVow.overlay === 'victory' || window.AshenVow.mode === 'victory'", 5000, 'boss killed unlock/victory');
    // 关闭解锁揭示直到胜利面板出现
    for (let i = 0; i < 12; i++) {
      const st = JSON.parse(await cdp.eval(`JSON.stringify({overlay:AshenVow.overlay,mode:AshenVow.mode,btn:(()=>{const b=document.getElementById('btn-unlock-continue'); return b && !!b.getClientRects().length;})()})`));
      if (st.overlay === 'victory' || st.mode === 'victory') break;
      if (st.overlay === 'unlock') { await cdp.mouseClick('#btn-unlock-continue'); await sleep(320); }
      else { await sleep(250); }
    }
    await cdp.waitFor("window.AshenVow.overlay === 'victory' || window.AshenVow.mode === 'victory'", 6000, 'victory');
    await sleep(550);
    await shot('store-06-victory.png');
    console.log('done');
  } catch (e) {
    console.error('CAPTURE ERROR', e.stack || e);
    process.exitCode = 1;
  } finally {
    try { cdp.close(); cdp.cleanup(); } catch (e) {}
    try { srv.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(QA_ROOT, { recursive: true, force: true }); } catch (e) {}
  }
})();
