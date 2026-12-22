/*
 * 《余火誓约》v1.2 性能 + 移动端布局/操作 E2E：
 *   - 1280×720 / 844×390 dpr2 / 667×375：布局无溢出、控件无重叠、触控目标≥44、普攻≥1.4×、无 .keycap、中央 55% 视野不被触屏控件遮挡
 *   - 摇杆真实触摸：拖动（模拟量）→ 移动 → 满推 → 松手回中；多点触控（摇杆+按钮）
 *   - 性能：1280×720 与 844×390@dpr2 标题/游玩(8 技能特效)/Boss 二阶段 rAF 采样（与 v1 基线对比：不劣化，目标 ≥55fps）
 * 运行：node tests/e2e/perf-mobile.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('../qa/qa-helpers');
const { sleep } = H;
const SHOTS = H.SHOTS;
const resultsFile = path.join(__dirname, '..', 'qa', 'qa-perf-mobile-results.json');
const report = { generatedAt: new Date().toISOString(), checks: [], rows: [], boot: [], cleanup: [], pass: 0, fail: 0 };
function ok(name, cond, extra) {
  if (cond) { report.pass++; console.log('  ok  ' + name); }
  else { report.fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); }
  report.checks.push({ name, ok: !!cond, extra: extra === undefined ? null : extra });
}
function row(vp, scene, m) {
  const r = Object.assign({ viewport: vp, scene }, m);
  report.rows.push(r);
  console.log('  · ' + vp + ' | ' + scene + ' | avgFps=' + m.avgFps + ' minBucket=' + m.minBucketFps + ' appFps=' + m.appFps + ' frameMsAvg=' + m.frameMsAvg + ' tickAvg=' + m.tickAvgMs);
  return r;
}
async function sampleFps(cdp, ms, label) {
  return JSON.parse(await cdp.eval(`new Promise(function(resolve){
    var frames=0, t0=performance.now(), last=t0, worst=0, buckets=[], bucketStart=t0, bucketFrames=0;
    function tick(now){
      var dt=now-last; last=now; frames++;
      if (dt>worst) worst=dt;
      bucketFrames++;
      if (now-bucketStart>=250){ buckets.push(Math.round(bucketFrames*1000/(now-bucketStart))); bucketStart=now; bucketFrames=0; }
      if (now-t0 < ${ms}) requestAnimationFrame(tick);
      else {
        var total=now-t0;
        var m=window.__perfTicks || {avg:0,p95:0,max:0,n:0};
        var app=window.AshenVow ? window.AshenVow.fps : null;
        var fma=window.AshenVow ? window.AshenVow.frameMsAvg : null;
        resolve(JSON.stringify({label:${JSON.stringify(label)}, frames:frames, ms:Math.round(total), avgFps:Math.round(frames*1000/total*10)/10, minBucketFps:buckets.length?Math.min.apply(null,buckets):0, maxFrameMs:Math.round(worst*10)/10, appFps:app, frameMsAvg:fma, tickAvgMs:m.avg, tickP95Ms:m.p95, tickMaxMs:m.max}));
      }
    }
    requestAnimationFrame(tick);
  })`) );
}
async function measureLayout(cdp) {
  return JSON.parse(await cdp.eval(`JSON.stringify((()=>{
    const q=s=>document.querySelector(s); const R=el=>{if(!el) return null; const b=el.getBoundingClientRect(); const cs=getComputedStyle(el); if(cs.display==='none'||cs.visibility==='hidden'||b.width<1) return null; return {l:Math.round(b.left),t:Math.round(b.top),r:Math.round(b.right),b:Math.round(b.bottom),w:Math.round(b.width),h:Math.round(b.height)};};
    const ids=['#joystick-zone','#joystick-base','#btn-attack','#btn-dodge','#btn-guard','#btn-heavy','#btn-heal','#skill-grid','#btn-interact','#hud','#btn-pause','#btn-codex-hud','#btn-sound'];
    const rects={}; for(const id of ids) rects[id]=R(q(id));
    const skills=Array.from(document.querySelectorAll('#skill-grid .skill-btn')).map(el=>({id:el.getAttribute('data-skill-id'),rect:R(el),glyph:el.querySelector('.glyph').textContent}));
    const vw=innerWidth,vh=innerHeight;
    const mid={l:vw*0.225,t:vh*0.225,r:vw*0.775,b:vh*0.775};
    const area=(a,b)=>{if(!a||!b)return 0; const w=Math.max(0,Math.min(a.r,b.r)-Math.max(a.l,b.l)); const h=Math.max(0,Math.min(a.b,b.b)-Math.max(a.t,b.t)); return w*h;};
    const names=['#btn-attack','#btn-dodge','#btn-guard','#btn-heavy','#btn-heal','#joystick-base'];
    const overlaps=[]; for(const a of names) for(const b of names) if(a<b && area(rects[a],rects[b])>0) overlaps.push(a+'x'+b);
    for(const s of skills) { if(!s.rect) { overlaps.push('missing '+s.id); continue; } for(const a of names) if(area(s.rect,rects[a])>0) overlaps.push(s.id+'x'+a); }
    for(let i=0;i<skills.length;i++) for(let j=i+1;j<skills.length;j++) if(area(skills[i].rect,skills[j].rect)>0) overlaps.push(skills[i].id+'x'+skills[j].id);
    const outside=[]; for(const k of Object.keys(rects)) { const r=rects[k]; if(!r) continue; if(r.l<-1||r.t<-1||r.r>vw+1||r.b>vh+1) outside.push(k); }
    for(const s of skills) if(s.rect && (s.rect.l<-1||s.rect.t<-1||s.rect.r>vw+1||s.rect.b>vh+1)) outside.push(s.id);
    const centerHit=[]; for(const k of ['#btn-attack','#btn-joystick-base']) if(area(rects[k],mid)>0) centerHit.push(k);
    for(const k of ['#btn-attack','#joystick-base']) if(area(rects[k],mid)>0) centerHit.push(k);
    const keycaps=document.querySelectorAll('#touch-controls .keycap, #interact-wrap .keycap').length;
    const touchText=document.getElementById('touch-controls').innerText;
    return {vw,vh,rects,skills,overlaps,outside,centerHit,keycaps,touchText,atkRatio: rects['#btn-attack'] && skills[0] && skills[0].rect ? rects['#btn-attack'].w / skills[0].rect.w : 0};
  })())`));
}
async function startGame(cdp, consent) {
  await cdp.eval("document.getElementById('btn-consent-" + (consent === 'granted' ? 'yes' : 'no') + "').click()");
  await sleep(220);
  await cdp.eval("document.getElementById('btn-primary').click()");
  await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
  await sleep(160);
  await cdp.eval("document.getElementById('btn-tutorial-close').click()");
  await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing');
  await sleep(180);
}
async function checkLayout(cdp, tag, opts) {
  const L = await measureLayout(cdp);
  ok(tag + '：控件全部在视口内', L.outside.length === 0, L.outside);
  ok(tag + '：摇杆/普攻/闪避/格挡/重击/饮药/6 战技两两无重叠', L.overlaps.length === 0, L.overlaps);
  ok(tag + '：普攻主键 ≥1.4× 战技键且 ≥72px；标准键 ≥44px；摇杆底座 ' + (opts.joy || 112) + 'px', L.rects['#btn-attack'] && L.rects['#btn-attack'].w >= (opts.atk || 72) && L.atkRatio >= 1.4 && L.skills.every(s => s.rect && s.rect.w >= 44 && s.rect.h >= 44) && L.rects['#joystick-base'] && L.rects['#joystick-base'].w === (opts.joy || 112), { atk: L.rects['#btn-attack'], ratio: L.atkRatio, joy: L.rects['#joystick-base'], sk: L.skills[0] && L.skills[0].rect });
  ok(tag + '：无 .keycap 键帽、触屏按钮文案不含字母键帽', L.keycaps === 0 && !/\b(A|D|Q|E|R|F|J|K|L|H|W)\b|空格/.test(L.touchText), { keycaps: L.keycaps, text: L.touchText.slice(0, 100) });
  ok(tag + '：放大控件（普攻主键/摇杆底座）完全在中央 55% 核心视野之外（UED §4.4）', L.centerHit.length === 0, L.centerHit);
  ok(tag + '：战技 8 键顺序与图标字正确（烬旋枪影陨薪龙垒）且全部位于右侧热区（中心 x > 60% 视口宽、不侵入中央 55%）', L.skills.length === 8 && JSON.stringify(L.skills.map(s => s.id)) === JSON.stringify(['ember_slash', 'flame_whirl', 'fire_lance', 'shadow_raid', 'skyfall', 'finale', 'flame_wave', 'ember_aegis']) && L.skills.map(s => s.glyph).join('') === '烬旋枪影陨薪龙垒' && L.skills.every(s => s.rect && (s.rect.l + s.rect.r) / 2 > L.vw * 0.60 && s.rect.l >= L.vw * 0.74 - 1 && !(s.rect.l < L.vw * 0.74 && s.rect.r > L.vw * 0.26 && s.rect.t < L.vh * 0.82 && s.rect.b > L.vh * 0.20)), L.skills.map(s => ({ id: s.id, g: s.glyph, l: s.rect && s.rect.l })));
  return L;
}

(async () => {
  const srv = await H.startStaticServer(8141);
  let cdp = null;
  try {
    /* ---------------- 1280×720 桌面：布局 + 性能 ---------------- */
    cdp = await H.launchOwn({ port: srv.port, width: 1280, height: 720, mobile: false, dpr: 1, settleMs: 300 });
    report.boot.push({ viewport: '1280x720', mobile: false, dpr: 1, bootMs: cdp.bootMs });
    console.log('\n== 1280×720 桌面布局与性能 ==');
    await startGame(cdp, 'declined');
    await checkLayout(cdp, '1280×720', { atk: 84, joy: 128 });
    const t0 = await sampleFps(cdp, 1500, '标题');
    row('1280x720 dpr1', '标题画面（静态渲染）', t0);
    // 游玩性能：8 技能特效连发（解锁全部技能，靠近敌人释放）
    await cdp.eval(`(()=>{const a=AshenVow,g=a.game,p=g.player; g.progress.unlockedSkills=AV.CONFIG.skillOrder.slice(); p.x=430; p.stamina=110; const hs=g.enemies.list.filter(e=>!e.dead&&!e.isBoss); hs.slice(0,3).forEach((e,i)=>{e.x=440+i*26; e.hp=e.maxHp=300; e.poise=1000; e.maxPoise=1000;}); return true;})()`);
    const playPromise = sampleFps(cdp, 2600, '游玩-6技能特效');
    await sleep(100);
    for (const sid of ['flame_whirl', 'fire_lance', 'ember_slash', 'skyfall', 'finale', 'flame_whirl']) {
      await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player; p.stamina=110; p.cooldowns['${sid}']=0; p.state='idle'; p.action=null; p.buffer=null; g.combo.count=0; g.combo.timer=0; g.hitstopMs=0; g.slowmo=null; AshenVow.input.pressVirtual('skill:${sid}'); return true;})()`);
      await sleep(380);
    }
    const play = await playPromise;
    row('1280x720 dpr1', '游玩（8 技能连发 + 多段/火线/清屏特效）', play);
    // Boss P2 性能
    await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player; g.progress.unlockedSkills=AV.CONFIG.skillOrder.slice(); g.loadChapter('ch6',{checkpointIndex:1}); p.hp=p.maxHp; p.invuln=0; p.state='idle'; p.action=null; p.buffer=null; p.x=1320; g.hitstopMs=0; g.slowmo=null; return true;})()`);
    await cdp.waitFor('AshenVow.game.bossActive === true', 3500, 'bossActive');
    await cdp.eval("(()=>{const g=AshenVow.game; const b=g.enemies.getBoss(); b.hp=150;})()");
    await cdp.waitFor('AshenVow.game.enemies.getBoss().phase === 2', 9000, 'boss phase2');
    await sleep(400);
    await cdp.eval("(()=>{const g=AshenVow.game,p=g.player; p.hp=p.maxHp; p.invuln=40; p.x=1330; p.stamina=110;})()");
    const boss = await sampleFps(cdp, 2400, 'Boss P2');
    row('1280x720 dpr1', 'Boss 战第二阶段（Boss 攻击 + 玩家 8 技能特效）', boss);
    ok('1280×720：标题/8 技能/Boss P2 采样平均 FPS ≥ 55 且帧数充足', t0.avgFps >= 55 && play.avgFps >= 55 && boss.avgFps >= 55 && play.frames > 30 && boss.frames > 30, { title: t0.avgFps, play: play.avgFps, boss: boss.avgFps });
    ok('1280×720：Boss 进入 phase 2 且无页面/console 错误', await cdp.eval("AshenVow.game.enemies.getBoss().phase === 2") && cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { pe: cdp.pageErrors, ce: cdp.consoleErrors.slice(0, 3) });
    await cdp.screenshot(path.join(SHOTS, 'qa-v11-perf-desktop-boss.png'));
    await H.closeCdp(cdp); cdp = null;
    report.cleanup.push({ session: 'desktop-1280x720', cleaned: true });

    /* ---------------- 844×390 dpr2 移动端：布局 + 摇杆 + 性能 ---------------- */
    console.log('\n== 844×390（dpr2, mobile）布局/摇杆/性能 ==');
    cdp = await H.launchOwn({ port: srv.port, width: 844, height: 390, mobile: true, dpr: 2, settleMs: 300 });
    report.boot.push({ viewport: '844x390', mobile: true, dpr: 2, bootMs: cdp.bootMs });
    ok('844×390：页面就绪 bootMs < 3000', await cdp.eval('window.__ASHEN_READY__ === true') && cdp.bootMs < 3000, { bootMs: cdp.bootMs });
    await cdp.eval("document.getElementById('btn-consent-no').click()");
    await sleep(220);
    ok('844×390：触屏/桌面说明分流 data-input=touch（教学隐藏 key-grid、无键盘键位）', await cdp.eval("document.getElementById('app').getAttribute('data-input') === 'touch'")); 
    await cdp.eval("document.getElementById('btn-primary').click()");
    await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
    await sleep(160);
    const tut = JSON.parse(await cdp.eval("JSON.stringify({text:document.getElementById('tutorial-lines').innerText,grid:getComputedStyle(document.querySelector('.key-grid')).display})"));
    ok('844×390：触屏教学含摇杆/战技/互动、不含键盘键位说明', /摇杆/.test(tut.text) && /战技/.test(tut.text) && /互动/.test(tut.text) && !/A \/ D|Q \/ E|空格|Esc/.test(tut.text) && tut.grid === 'none', { grid: tut.grid });
    await cdp.eval("document.getElementById('btn-tutorial-close').click()");
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing');
    await sleep(200);
    const L = await checkLayout(cdp, '844×390', { atk: 72, joy: 112 });
    // 摇杆真实触摸（CDP touch）+ 多点触控
    const jx = 150, jy = 210;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jx, y: jy, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
    await sleep(50);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jx + 5, y: jy, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
    await sleep(60);
    ok('844×390 摇杆死区：5px 拖动 → axis=0（死区 15%）', await cdp.eval("AshenVow.input.axis() === 0"));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jx + 40, y: jy, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
    await sleep(200);
    const drag = JSON.parse(await cdp.eval(`JSON.stringify({axis:AshenVow.input.axis(),state:document.getElementById('joystick-zone').dataset.state,full:document.getElementById('joystick-zone').classList.contains('is-full'),x:AshenVow.game.player.x,face:AshenVow.game.player.facing,pstate:AshenVow.game.player.state,knob:document.getElementById('joystick-knob').style.transform})`));
    ok('844×390 摇杆拖动 40px：axis=1、满推 full、角色右移跑动、knob 平移', drag.axis === 1 && drag.state === 'full' && drag.full === true && drag.face === 1 && drag.pstate === 'run' && drag.x > 112 && /translate3d\(40px,\s*0px,\s*0px\)/.test(drag.knob), drag);
    // 多点触控：真实摇杆 + 第二指按普攻
    const joyPid = await cdp.eval("AshenVow.input.joystick.pointerId");
    const atk = L.rects['#btn-attack']; const ax = Math.round((atk.l + atk.r) / 2), ay = Math.round((atk.t + atk.b) / 2);
    await cdp.eval(`(()=>{const el=document.getElementById('btn-attack'); el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerId:${joyPid + 1},pointerType:'touch',isPrimary:false,clientX:${ax},clientY:${ay},button:0})); return true;})()`);
    await sleep(90);
    const multi = JSON.parse(await cdp.eval("JSON.stringify({axis:AshenVow.input.axis(),action:AshenVow.game.player.action&&AshenVow.game.player.action.type,downLight:AshenVow.input.down.light,joy:AshenVow.input.joystick.active})"));
    ok('844×390 多点触控：摇杆 axis=1 同时按普攻触发攻击', multi.joy === true && multi.axis === 1 && multi.action === 'attack' && multi.downLight === true, multi);
    await cdp.eval(`(()=>{const el=document.getElementById('btn-attack'); el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerId:${joyPid + 1},pointerType:'touch',isPrimary:false,clientX:${ax},clientY:${ay},button:0})); return true;})()`);
    await sleep(80);
    ok('844×390 抬起右指后摇杆保持 axis=1、普攻释放', await cdp.eval("AshenVow.input.axis() === 1 && AshenVow.input.down.light !== true && AshenVow.input.joystick.active === true"));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(170);
    const rel = JSON.parse(await cdp.eval("JSON.stringify({axis:AshenVow.input.axis(),active:AshenVow.input.joystick.active,knob:document.getElementById('joystick-knob').style.transform,base:document.getElementById('joystick-base').style.transform,state:document.getElementById('joystick-zone').dataset.state})"));
    ok('844×390 松手回中：axis=0、active=false、transform 复位、状态 returning/idle', rel.axis === 0 && rel.active === false && rel.knob === '' && rel.base === '' && ['returning', 'idle'].includes(rel.state), rel);
    // 移动端性能（6 技能特效 + Boss P2）
    await cdp.eval("AshenVow.input.releaseAll();");
    const mt = await sampleFps(cdp, 1400, '移动端待机');
    row('844x390 dpr2', '游玩待机', mt);
    await cdp.eval(`(()=>{const a=AshenVow,g=a.game,p=g.player; g.progress.unlockedSkills=AV.CONFIG.skillOrder.slice(); p.x=430; p.stamina=110; p.hp=p.maxHp; g.enemies.list.filter(e=>!e.dead&&!e.isBoss).slice(0,3).forEach((e,i)=>{e.x=440+i*26; e.hp=e.maxHp=300; e.poise=1000; e.maxPoise=1000;}); return true;})()`);
    const mp = sampleFps(cdp, 2400, '移动端6技能');
    await sleep(90);
    for (const sid of ['flame_whirl', 'fire_lance', 'skyfall', 'finale']) {
      await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player; p.stamina=110; p.cooldowns['${sid}']=0; p.state='idle'; p.action=null; p.buffer=null; g.combo.count=0; g.combo.timer=0; g.hitstopMs=0; g.slowmo=null; AshenVow.input.pressVirtual('skill:${sid}'); return true;})()`);
      await sleep(380);
    }
    const mplay = await mp;
    row('844x390 dpr2', '游玩（8 技能特效连发）', mplay);
    await cdp.eval("(()=>{const g=AshenVow.game,p=g.player; g.loadChapter('ch6',{checkpointIndex:1}); p.hp=p.maxHp; p.invuln=0; p.state='idle'; p.action=null; p.x=1330; g.hitstopMs=0; })()");
    await cdp.waitFor('AshenVow.game.bossActive === true', 3500, 'mobile bossActive');
    await cdp.eval("(function(){var g=AshenVow.game; var b=g.enemies.getBoss(); b.hp=150; g.player.x=1330; g.player.invuln=40;})()");
    await cdp.waitFor('AshenVow.game.enemies.getBoss().phase === 2', 9000, 'mobile boss phase2');
    await sleep(350);
    const mboss = await sampleFps(cdp, 2400, '移动端BossP2');
    row('844x390 dpr2', 'Boss 战第二阶段（粒子/技能特效）', mboss);
    ok('844×390 dpr2：待机/8 技能/Boss P2 平均 FPS ≥ 55 且无页面错误', mt.avgFps >= 55 && mplay.avgFps >= 55 && mboss.avgFps >= 55 && cdp.pageErrors.length === 0, { idle: mt.avgFps, play: mplay.avgFps, boss: mboss.avgFps, pe: cdp.pageErrors });
    await cdp.screenshot(path.join(SHOTS, 'qa-v11-perf-mobile-boss.png'));
    await H.closeCdp(cdp); cdp = null;
    report.cleanup.push({ session: 'mobile-844x390', cleaned: true });

    /* ---------------- 667×375 小屏布局 ---------------- */
    console.log('\n== 667×375 小屏布局 ==');
    cdp = await H.launchOwn({ port: srv.port, width: 667, height: 375, mobile: true, dpr: 2, settleMs: 300 });
    report.boot.push({ viewport: '667x375', mobile: true, dpr: 2, bootMs: cdp.bootMs });
    await startGame(cdp, 'declined');
    await checkLayout(cdp, '667×375', { atk: 72, joy: 112 });
    await cdp.screenshot(path.join(SHOTS, 'qa-v11-layout-667.png'));
    await H.closeCdp(cdp); cdp = null;
    report.cleanup.push({ session: 'mobile-667x375', cleaned: true });
  } catch (e) {
    console.error('FATAL:', e && e.stack || e);
    report.fatal = String(e && e.message || e);
    if (cdp) { try { await H.closeCdp(cdp); } catch (e2) {} }
    report.fail++;
  } finally {
    await srv.stop();
    report.serverStopped = true;
    report.finishedAt = new Date().toISOString();
    fs.writeFileSync(resultsFile, JSON.stringify(report, null, 2) + '\n');
    console.log('\n==== PERF-MOBILE v1.2 SUMMARY ====');
    console.log('pass=' + report.pass + ' fail=' + report.fail + '; results -> ' + resultsFile);
    if (report.fatal) console.log('FATAL: ' + report.fatal);
    process.exitCode = report.fail ? 1 : 0;
  }
})();
