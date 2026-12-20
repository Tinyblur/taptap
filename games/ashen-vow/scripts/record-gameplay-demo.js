#!/usr/bin/env node
/*
 * 用真实商店版（临时 QA 副本）录制约 22 秒实机演示视频：
 *   - Chrome headless CDP Page.startScreencast 抓真实画面帧（JPEG）
 *   - 按 30fps 采样成帧序列，再用 scripts/encode-demo.swift（AVFoundation）编码成 H.264 MP4
 *   - 输出 release/taptap-store/assets/gameplay-demo-1280x720.mp4
 * 视频内容：标题 → 踏入余烬 → 灰烬回廊战斗（轻击/重击/闪避/格挡/余烬斩）→ 断誓长桥（归烬·天陨/影袭）→
 *          无冠者一阶段与二阶段（真实 roar 转场）→ 击败 Boss → 胜利结算；无配音、无字幕、无设备 UI。
 * 前置：本机 Chrome + swift（AVFoundation）；脚本不引入 npm 依赖。
 * 运行：node scripts/record-gameplay-demo.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFileSync } = require('child_process');
const H = require('../tests/e2e/harness');
const { sleep } = H;
const ROOT = path.resolve(__dirname, '..');
const STORE = path.join(ROOT, 'release', 'taptap-store', 'ashen-vow');
const OUT_DIR = path.join(ROOT, 'release', 'taptap-store', 'assets');
const OUT = path.join(OUT_DIR, 'gameplay-demo-1280x720.mp4');
const QA_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-demo-qa-'));
const FRAMES = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-demo-frames-'));
const SEQ = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-demo-seq-'));
const FPS = 30;
function copyDir(src, dst) { fs.mkdirSync(dst, { recursive: true }); for (const ent of fs.readdirSync(src, { withFileTypes: true })) { const s = path.join(src, ent.name), d = path.join(dst, ent.name); if (ent.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d); } }
async function startServer(root, port) { const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '-d', root], { stdio: 'ignore' }); for (let i = 0; i < 30; i++) { try { const r = await fetch('http://127.0.0.1:' + port + '/index.html'); await r.arrayBuffer(); return srv; } catch (e) { await sleep(100); } } return srv; }

(async () => {
  copyDir(STORE, QA_ROOT);
  let html = fs.readFileSync(path.join(QA_ROOT, 'index.html'), 'utf8');
  html = html.replace('window.AV_STORE_RELEASE = true;', 'window.AV_STORE_RELEASE = true; window.AV_STORE_RELEASE_QA = true;');
  fs.writeFileSync(path.join(QA_ROOT, 'index.html'), html);
  const srv = await startServer(QA_ROOT, 8166);
  const cdp = await H.launch({ port: 8166, debugPort: 9499, width: 1280, height: 720, mobile: false, dpr: 1, clearStorage: true, shotsDir: FRAMES });
  const frames = [];
  let recording = false, recT0 = 0;
  cdp.ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (m.method === 'Page.screencastFrame' && m.params) {
      const p = m.params; const ts = Date.now() - recT0;
      if (recording) {
        const file = path.join(FRAMES, 'f-' + String(frames.length).padStart(5, '0') + '.jpg');
        fs.writeFileSync(file, Buffer.from(p.data, 'base64'));
        frames.push({ file, ts });
      }
      cdp.send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {});
    }
  });
  const tap = async (action) => { await cdp.eval(`AshenVow.input.pressVirtual(${JSON.stringify(action)})`); };
  const hold = async (action, on) => { await cdp.eval(`AshenVow.input.setVirtualDown(${JSON.stringify(action)}, ${on ? 'true' : 'false'})`); };
  try {
    await sleep(500);
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 82, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
    recT0 = Date.now(); recording = true;
    // 1) 标题 1.2s
    await sleep(1200);
    await cdp.mouseClick('#btn-primary');
    await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
    await sleep(160);
    await cdp.mouseClick('#btn-tutorial-close');
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing');
    await sleep(260);
    // 2) 灰烬回廊战斗
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player; if(g.progress.unlockedSkills.indexOf('skyfall')<0) g.progress.unlockedSkills.push('skyfall'); if(g.progress.unlockedSkills.indexOf('shadow_raid')<0) g.progress.unlockedSkills.push('shadow_raid'); p.x=292; p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=2.0; p.state='idle'; p.action=null; p.cooldowns.ember_slash=0; const hs=g.enemies.list.filter(e=>e.type==='husk'&&!e.dead); if(hs[0]){hs[0].x=352;hs[0].hp=Math.max(18,hs[0].hp);hs[0].aggro=true;hs[0].alertCooldown=0;} if(hs[1]){hs[1].x=392;hs[1].hp=Math.max(18,hs[1].hp);hs[1].aggro=true;hs[1].alertCooldown=0;} const ac=g.enemies.list.find(e=>e.type==='acolyte'&&!e.dead); if(ac){ac.x=430;ac.hp=Math.max(18,ac.hp);ac.aggro=true;ac.alertCooldown=0;} g.snapCamera();})()`);
    await sleep(260);
    await hold('right', true); await sleep(1050); await hold('right', false);
    await sleep(120);
    await tap('light'); await sleep(240);
    await tap('light'); await sleep(240);
    await tap('light'); await sleep(280);
    await tap('skill:ember_slash'); await sleep(560);
    await tap('heavy'); await sleep(520);
    await tap('dodge'); await sleep(380);
    await hold('guard', true); await sleep(560); await hold('guard', false);
    await sleep(220);
    // 3) 断誓长桥：天陨 + 影袭
    await cdp.eval(`(()=>{const g=AshenVow.game; g.restAtCheckpoint(1); const p=g.player; p.x=1034; p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=2.5; p.state='idle'; p.action=null; p.cooldowns.skyfall=0; p.cooldowns.shadow_raid=0; const sen=g.enemies.list.find(e=>e.type==='sentinel'&&!e.dead); const ac=g.enemies.list.find(e=>e.type==='acolyte'&&!e.dead); if(sen){sen.x=1088;sen.hp=Math.max(80,sen.hp);sen.state='idle';sen.aggro=false;sen.alertCooldown=9;} if(ac){ac.x=1124;ac.hp=Math.max(10,ac.hp);} g.snapCamera();})()`);
    await sleep(260);
    await tap('skill:skyfall'); await sleep(920);
    await tap('skill:shadow_raid'); await sleep(900);
    // 4) Boss 一阶段
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player; g.restAtCheckpoint(2); p.x=1304; p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=3.0; p.state='idle'; p.action=null;})()`);
    await sleep(200);
    await hold('right', true);
    await cdp.waitFor('window.AshenVow.game.bossActive === true', 5000, 'bossActive');
    await hold('right', false);
    await sleep(450);
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player,b=g.enemies.getBoss(); p.x=1386; p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=3.0; p.state='idle'; p.action=null; p.buffer=null; p.cooldowns.ember_slash=0; p.cooldowns.skyfall=0; b.hp=b.maxHp; b.x=1468; g.snapCamera();})()`);
    await sleep(260);
    await tap('skill:skyfall'); await sleep(660);
    await tap('skill:ember_slash'); await sleep(460);
    await tap('light'); await sleep(250); await tap('light'); await sleep(250); await tap('heavy'); await sleep(460);
    await tap('dodge'); await sleep(380);
    await hold('guard', true); await sleep(520); await hold('guard', false);
    await sleep(200);
    // 5) Boss 二阶段（真实 roar 转场）
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player,b=g.enemies.getBoss(); p.hp=p.maxHp; p.invuln=4.0; p.state='idle'; p.action=null; p.buffer=null; b.hp=Math.floor(b.maxHp*0.45);})()`);
    await cdp.waitFor('window.AshenVow.game.enemies.getBoss().phase === 2', 7000, 'boss phase2');
    await sleep(420);
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player,b=g.enemies.getBoss(); p.x=1398; p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=4.0; p.state='idle'; p.action=null; p.buffer=null; p.cooldowns.ember_slash=0; p.cooldowns.skyfall=0; p.cooldowns.shadow_raid=0; b.x=1468; g.snapCamera();})()`);
    await sleep(260);
    await tap('skill:shadow_raid'); await sleep(700);
    await tap('skill:ember_slash'); await sleep(450);
    await tap('skill:skyfall'); await sleep(680);
    // 6) 击杀 Boss → 解锁揭示 → 胜利面板
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player,b=g.enemies.getBoss(); p.x=Math.max(b.x-54,1300); p.facing=1; p.hp=p.maxHp; p.stamina=100; p.invuln=4.0; p.state='idle'; p.action=null; p.buffer=null; b.hp=1; g.snapCamera();})()`);
    await sleep(260);
    await tap('light');
    await cdp.waitFor("window.AshenVow.overlay === 'unlock' || window.AshenVow.overlay === 'victory' || window.AshenVow.mode === 'victory'", 5000, 'boss kill');
    for (let i = 0; i < 12; i++) {
      const st = JSON.parse(await cdp.eval(`JSON.stringify({overlay:AshenVow.overlay,mode:AshenVow.mode})`));
      if (st.overlay === 'victory' || st.mode === 'victory') break;
      if (st.overlay === 'unlock') { await cdp.mouseClick('#btn-unlock-continue'); await sleep(520); }
      else await sleep(240);
    }
    await cdp.waitFor("window.AshenVow.overlay === 'victory' || window.AshenVow.mode === 'victory'", 6000, 'victory');
    await sleep(1700);
    recording = false;
    await cdp.send('Page.stopScreencast').catch(() => {});
    const duration = (Date.now() - recT0) / 1000;
    console.log('recorded frames', frames.length, 'duration', duration.toFixed(2) + 's');
    if (frames.length < 60) throw new Error('screencast 帧数过少：' + frames.length);
    // 采样为 30fps 恒定序列（取 <= 目标时间的最后一帧）
    const total = Math.max(15 * FPS, Math.round(duration * FPS));
    let fi = 0;
    for (let i = 0; i < total; i++) {
      const t = (i / FPS) * 1000;
      while (fi + 1 < frames.length && frames[fi + 1].ts <= t) fi++;
      const dst = path.join(SEQ, 'frame-' + String(i).padStart(5, '0') + '.jpg');
      fs.copyFileSync(frames[Math.min(fi, frames.length - 1)].file, dst);
    }
    console.log('sequence frames', total, 'fps', FPS);
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.rmSync(OUT, { force: true });
    const enc = spawn('swift', [path.join(__dirname, 'encode-demo.swift'), SEQ, OUT, String(FPS), '1280', '720'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let encOut = '', encErr = '';
    enc.stdout.on('data', d => { encOut += d; process.stdout.write(d); });
    enc.stderr.on('data', d => { encErr += d; });
    const code = await new Promise(res => enc.on('close', res));
    if (code !== 0) throw new Error('swift encoder exit ' + code + ': ' + encErr.slice(-800));
    const st = fs.statSync(OUT);
    console.log('encoded', OUT, st.size, 'bytes');
  } catch (e) {
    console.error('RECORD ERROR', e.stack || e);
    process.exitCode = 1;
  } finally {
    recording = false;
    try { cdp.close(); cdp.cleanup(); } catch (e) {}
    try { srv.kill('SIGKILL'); } catch (e) {}
    for (const d of [QA_ROOT, FRAMES, SEQ]) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) {} }
  }
})();
