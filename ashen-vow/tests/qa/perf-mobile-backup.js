/**
 * 性能与移动端横屏/触屏验收（主控备份脚本；独立自带静态服务器与 Chrome，端口 8150 / 9490-9492）。
 * 覆盖：1280×720、844×390(mobile dpr2)、667×375(mobile dpr2) 的标题/教学/游戏 HUD/Boss 血条布局与 FPS；
 * 真实触摸事件操作方向/轻击/闪避/技能/格挡；竖屏 rotate-gate；无异常/无外网。
 * 运行：node tests/qa/perf-mobile-backup.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const H = require('../e2e/harness');
const { sleep } = H;
const ROOT = path.resolve(__dirname, '..', '..');
const SHOTS = path.join(ROOT, 'tests', 'qa', 'shots');
const PORT = 8150;
const OUT = path.join(ROOT, 'tests', 'qa', 'lead-perf-results.json');
const results = { pass: 0, fail: 0, failures: [], metrics: {}, shots: [] };
function check(name, cond, extra) {
  if (cond) { results.pass++; console.log('  ok  ' + name); }
  else { results.fail++; results.failures.push(name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); }
}
async function startServer() {
  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '-d', ROOT], { stdio: 'ignore' });
  for (let i = 0; i < 30; i++) { try { const r = await fetch('http://127.0.0.1:' + PORT + '/index.html'); await r.arrayBuffer(); return srv; } catch (e) { await sleep(120); } }
  return srv;
}
async function getRect(cdp, sel) {
  return JSON.parse(await cdp.eval(`JSON.stringify((()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return null; const cs=getComputedStyle(el); const r=el.getBoundingClientRect(); return {x:r.left,y:r.top,w:r.width,h:r.height,right:r.right,bottom:r.bottom,display:cs.display,visible:cs.display!=='none'&&cs.visibility!=='hidden'&&r.width>0&&r.height>0&&!el.classList.contains('is-hidden')};})())`));
}
async function getRects(cdp, sels) {
  const out = {};
  for (const s of sels) out[s] = await getRect(cdp, s);
  return out;
}
function inside(r, vw, vh, tol) { tol = tol || 1.5; return r && r.x >= -tol && r.y >= -tol && r.right <= vw + tol && r.bottom <= vh + tol; }
async function measureFps(cdp, ms) {
  const raw = await cdp.eval(`new Promise(function(res){var frames=0,start=performance.now(),last=start,worst=0; function loop(now){frames++; var d=now-last; if(d>worst) worst=d; last=now; if(now-start<${ms}) requestAnimationFrame(loop); else res(JSON.stringify({fps: Math.round(frames/((now-start)/1000)*10)/10, frames:frames, elapsedMs: Math.round(now-start), worstFrameMs: Math.round(worst*10)/10, appFps: AshenVow.fps, frameMsAvg: AshenVow.frameMsAvg}));} requestAnimationFrame(loop);})`);
  return JSON.parse(raw);
}

async function runViewport(vp, idx) {
  console.log('\n== 视口 ' + vp.name + ' ' + vp.w + 'x' + vp.h + ' mobile=' + vp.mobile + ' dpr=' + vp.dpr + ' ==');
  const cdp = await H.launch({ port: PORT, debugPort: 9490 + idx, width: vp.w, height: vp.h, mobile: vp.mobile, dpr: vp.dpr, clearStorage: true, shotsDir: SHOTS });
  try {
    const m = results.metrics[vp.name] = { viewport: { w: vp.w, h: vp.h, mobile: vp.mobile, dpr: vp.dpr }, bootMs: cdp.bootMs, render: JSON.parse(await cdp.eval('JSON.stringify(AshenVow.getDebugState().render)')) };
    // 同意并到标题
    await cdp.mouseClick('#btn-consent-yes'); await sleep(220);
    const titleRects = await getRects(cdp, ['.title-copy', '#btn-primary', '.title-row', '.title-footer', '#save-summary', '.title-side']);
    m.title = titleRects;
    check(vp.name + ' 标题：主按钮/按钮行/页脚/存档摘要均在视口内（无溢出）', inside(titleRects['#btn-primary'], vp.w, vp.h) && inside(titleRects['.title-row'], vp.w, vp.h) && inside(titleRects['.title-footer'], vp.w, vp.h) && inside(titleRects['#save-summary'], vp.w, vp.h), titleRects);
    check(vp.name + ' 标题：无横向滚动溢出', (await cdp.eval('document.documentElement.scrollWidth')) <= vp.w + 1);
    await cdp.screenshot(path.join(SHOTS, `lead-perf-${vp.name}-01-title.png`)); results.shots.push(`lead-perf-${vp.name}-01-title.png`);
    // 新游戏 → 教学
    await cdp.mouseClick('#btn-primary');
    await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
    await sleep(200);
    const tut = await getRects(cdp, ['#panel-tutorial .panel', '#btn-tutorial-close', '#tutorial-lines']);
    m.tutorial = tut;
    check(vp.name + ' 教学：主按钮在视口内且可直接点击（无需滚动）', inside(tut['#btn-tutorial-close'], vp.w, vp.h) && inside(tut['#panel-tutorial .panel'], vp.w, vp.h), tut);
    await cdp.screenshot(path.join(SHOTS, `lead-perf-${vp.name}-02-tutorial.png`)); results.shots.push(`lead-perf-${vp.name}-02-tutorial.png`);
    await cdp.mouseClick('#btn-tutorial-close');
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing');
    await sleep(400);
    // HUD + 控件布局
    const hud = await getRects(cdp, ['.hud-left', '.hud-right', '.hud-center', '#touch-controls', '.move-pad', '.skill-bar', '.action-pad', '.light-btn', '.parry-btn', '.heal-btn', '[data-skill-id="ember_slash"]', '.move-btn', '#zone-banner', '.combo']);
    m.hud = hud;
    const overlap = (a, b) => a && b && a.visible && b.visible && !(a.right <= b.x || b.right <= a.x || a.bottom <= b.y || b.bottom <= a.y);
    check(vp.name + ' HUD：左/右信息区不重叠，均在视口内', inside(hud['.hud-left'], vp.w, vp.h) && inside(hud['.hud-right'], vp.w, vp.h) && !overlap(hud['.hud-left'], hud['.hud-right']), { left: hud['.hud-left'], right: hud['.hud-right'] });
    check(vp.name + ' 操作区：左移动 / 中技能栏 / 右动作三组均显示、在视口内且互不重叠', ['.move-pad', '.skill-bar', '.action-pad'].every(s => hud[s] && hud[s].visible && inside(hud[s], vp.w, vp.h)) && !overlap(hud['.move-pad'], hud['.skill-bar']) && !overlap(hud['.skill-bar'], hud['.action-pad']) && !overlap(hud['.move-pad'], hud['.action-pad']), { move: hud['.move-pad'], skill: hud['.skill-bar'], act: hud['.action-pad'] });
    const ctrlSizes = JSON.parse(await cdp.eval(`JSON.stringify(Array.from(document.querySelectorAll('#touch-controls .ctrl-btn')).map(b=>{const r=b.getBoundingClientRect(); return {a:b.dataset.action+(b.dataset.skill?':'+b.dataset.skill:''), w:Math.round(r.width), h:Math.round(r.height)};}))`));
    m.controls = ctrlSizes;
    check(vp.name + ' 操作按钮触控尺寸：所有按钮宽高 ≥ 40px（技能/动作/移动/饮药）', ctrlSizes.length >= 11 && ctrlSizes.every(c => c.w >= 40 && c.h >= 40), ctrlSizes);
    await cdp.screenshot(path.join(SHOTS, `lead-perf-${vp.name}-03-game.png`)); results.shots.push(`lead-perf-${vp.name}-03-game.png`);
    // IDLE FPS
    await sleep(300);
    const idleFps = await measureFps(cdp, 2200);
    m.idleFps = idleFps;
    check(vp.name + ' 空闲场景 FPS ≥ 55（实测 ' + idleFps.fps + '，app.fps=' + idleFps.appFps + '，最差帧 ' + idleFps.worstFrameMs + 'ms）', idleFps.fps >= 55, idleFps);
    // 触发 Boss 战并测 Boss 战 FPS + Boss 血条布局
    if (vp.name !== 'desktop') {
      // 移动端用真实触屏完成操作测试（此时玩家在 CP1 附近，先在旁边生成一个低血量烬骸目标）
      await cdp.eval(`(()=>{const g=AshenVow.game; g.player.invuln=0; g.player.x=180; g.player.hp=100; g.player.stamina=100; const e=g.enemies.list.find(e=>e.type==='husk'); e.x=214; e.hp=10; e.aggro=false; e.alertCooldown=999; e.attackCooldown=999; e.state='idle'; g.enemies.list.forEach(x=>{if(x!==e&&!x.isBoss){x.aggro=false;x.attackCooldown=999;x.alertCooldown=999;}}); g.snapCamera();})()`);
      await sleep(150);
      const x0 = await cdp.eval('AshenVow.game.player.x');
      await cdp.touchHold('[data-action="right"]', 320);
      await sleep(80);
      const x1 = await cdp.eval('AshenVow.game.player.x');
      check(vp.name + ' 触屏：按住「▶」真实触摸移动（x 增加 ' + (x1 - x0).toFixed(1) + 'px）', x1 - x0 > 8, { x0, x1 });
      // 轻击（触屏点「斩」）击杀/伤害目标
      await cdp.eval(`(()=>{const g=AshenVow.game; const e=g.enemies.list.find(e=>e.type==='husk'&&!e.dead); e.x=g.player.x+30; e.facing=-1; e.hp=10; e.aggro=false; e.alertCooldown=999; e.attackCooldown=999; g.player.facing=1; g.player.state='idle'; g.player.action=null; g.player.stamina=100; g.hitstopMs=0;})()`);
      const hp0 = await cdp.eval(`AshenVow.game.enemies.list.find(e=>e.type==='husk'&&!e.dead).hp`);
      await cdp.touchHold('[data-action="light"]', 50);
      await sleep(330);
      const hp1 = await cdp.eval(`(()=>{const e=AshenVow.game.enemies.list.find(e=>e.id==='husk_1'); return {hp:e.hp, dead:e.dead, combo:AshenVow.game.combo.count, kills:AshenVow.game.progress.stats.kills};})()`);
      check(vp.name + ' 触屏：点按「斩」真实命中并造成伤害/击杀（hp ' + hp0 + '→' + hp1.hp + '）', (hp1.hp < hp0 || hp1.dead), hp1);
      // 技能 Q（触屏点「烬」）
      await cdp.eval(`(()=>{const g=AshenVow.game; const e=g.enemies.list.find(e=>e.type==='husk2'&&!e.dead) || g.enemies.list.find(e=>e.type==='husk'&&!e.dead); if(e){e.x=g.player.x+50; e.hp=30; e.aggro=false; e.alertCooldown=999; e.attackCooldown=999;} g.player.facing=1; g.player.state='idle'; g.player.action=null; g.player.stamina=100; g.player.cooldowns.ember_slash=0; g.hitstopMs=0; g.slowmo=null;})()`);
      await cdp.touchHold('[data-skill-id="ember_slash"]', 50);
      await sleep(160);
      const skill = JSON.parse(await cdp.eval(`JSON.stringify({cd:AshenVow.game.player.cooldowns.ember_slash, state:AshenVow.game.player.state, action:AshenVow.game.player.actionType})`));
      check(vp.name + ' 触屏：点按「烬」释放余烬斩并进入冷却（cd=' + (skill.cd || 0).toFixed(1) + 's）', skill.cd > 4, skill);
      await cdp.waitFor("AshenVow.game.player.state === 'idle' || AshenVow.game.player.state === 'run'", 2500, 'idle after skill').catch(() => {});
      await sleep(200);
      // 闪避（触屏点「闪」）
      await cdp.eval(`(()=>{const g=AshenVow.game; g.player.state='idle'; g.player.action=null; g.player.stamina=100; g.player.hitstopMs=0; g.player.dodgeCooldown=0;})()`);
      const dx0 = await cdp.eval('AshenVow.game.player.x');
      await cdp.touchHold('[data-action="dodge"]', 40);
      await sleep(90);
      const dodge = JSON.parse(await cdp.eval(`JSON.stringify({state:AshenVow.game.player.state, stamina:AshenVow.game.player.stamina, x:AshenVow.game.player.x})`));
      check(vp.name + ' 触屏：点按「闪」进入闪避并消耗约 18 精力', (dodge.state === 'dodge' || Math.abs(dodge.x - dx0) > 4) && dodge.stamina <= 86, { dx0, dodge });
      await sleep(500);
      // 格挡按住（真实 touchStart 保持）
      const gRect = await getRect(cdp, '[data-action="guard"]');
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: gRect.x + gRect.w / 2, y: gRect.y + gRect.h / 2, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
      await sleep(160);
      const gHold = await cdp.eval('AshenVow.game.player.state');
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(420);
      const gAfter = await cdp.eval('AshenVow.game.player.state');
      check(vp.name + ' 触屏：按住「弹」进入格挡、松开后脱离格挡（不粘键）', gHold === 'guard' && gAfter !== 'guard', { gHold, gAfter });
      await cdp.screenshot(path.join(SHOTS, `lead-perf-${vp.name}-04-touch.png`)); results.shots.push(`lead-perf-${vp.name}-04-touch.png`);
    }
    // 进入 Boss 战
    await cdp.eval(`(()=>{const g=AshenVow.game; g.restAtCheckpoint(2); g.player.invuln=0; g.player.hp=g.player.maxHp; g.player.stamina=g.player.maxStamina; g.hitstopMs=0; g.slowmo=null; g.player.state='idle'; g.player.action=null; g.player.buffer=null;})()`);
    await sleep(250);
    // 用虚拟输入越过雾门（避免真实按住受慢动作/输入焦点影响）
    await cdp.eval(`(()=>{const g=AshenVow.game; g.player.x=1306; AshenVow.input.setVirtualDown('right', true);})()`);
    await cdp.waitFor('window.AshenVow.game.bossActive === true', 5000, 'bossActive');
    await cdp.eval(`AshenVow.input.setVirtualDown('right', false)`);
    await sleep(650);
    const bossHud = await getRects(cdp, ['.hud-left', '.hud-right', '.hud-center', '#boss-bar', '#boss-fill', '#boss-parry']);
    m.bossHud = bossHud;
    check(vp.name + ' Boss 血条在视口内且与左/右 HUD 不重叠', inside(bossHud['#boss-bar'], vp.w, vp.h) && bossHud['#boss-bar'].visible && bossHud['.hud-left'].right <= bossHud['#boss-bar'].x + 1 && bossHud['#boss-bar'].right <= bossHud['.hud-right'].x + 1, bossHud);
    check(vp.name + ' Boss 血条在按下后高度/位置不遮挡操作区（bottom=' + Math.round(bossHud['#boss-bar'].bottom) + 'px）', bossHud['#boss-bar'].bottom < (vp.mobile ? 190 : 260), bossHud['#boss-bar']);
    await cdp.screenshot(path.join(SHOTS, `lead-perf-${vp.name}-05-boss.png`)); results.shots.push(`lead-perf-${vp.name}-05-boss.png`);
    // Boss 战开始阶段 FPS（Boss 接近/出招，不强制技能特效）
    const bossFps = await measureFps(cdp, 2600);
    m.bossFps = bossFps;
    check(vp.name + ' Boss 战 FPS ≥ 55（实测 ' + bossFps.fps + '，app.fps=' + bossFps.appFps + '，最差帧 ' + bossFps.worstFrameMs + 'ms）', bossFps.fps >= 55, bossFps);
    check(vp.name + ' 无页面异常/console 错误', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { page: cdp.pageErrors, console: cdp.consoleErrors });
    const ext = cdp.requests.filter(u => !u.startsWith('http://127.0.0.1:' + PORT) && !u.startsWith('data:') && !u.startsWith('about:'));
    check(vp.name + ' 无外网请求', ext.length === 0, ext);
  } finally { cdp.close(); cdp.cleanup(); }
}

async function runPortrait() {
  console.log('\n== 竖屏 390×844 mobile dpr2：rotate-gate ==');
  const cdp = await H.launch({ port: PORT, debugPort: 9493, width: 390, height: 844, mobile: true, dpr: 2, clearStorage: true, shotsDir: SHOTS });
  try {
    const info = JSON.parse(await cdp.eval(`JSON.stringify((()=>{const el=document.getElementById('rotate-gate'); const cs=getComputedStyle(el); const r=el.getBoundingClientRect(); return {display:cs.display, visible:cs.display!=='none'&&cs.visibility!=='hidden'&&r.width>10&&r.height>10, text:el.innerText.replace(/\\s+/g,' ').trim()};})())`));
    check('竖屏显示 #rotate-gate（请横屏提示）', info.display !== 'none' && info.visible && /请横屏/.test(info.text), info);
    await cdp.screenshot(path.join(SHOTS, 'lead-perf-portrait-rotate.png')); results.shots.push('lead-perf-portrait-rotate.png');
    check('竖屏无页面异常', cdp.pageErrors.length === 0, cdp.pageErrors);
  } finally { cdp.close(); cdp.cleanup(); }
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  let srv = null;
  try {
    srv = await startServer();
    const vps = [
      { name: 'desktop', w: 1280, h: 720, mobile: false, dpr: 1 },
      { name: 'mobile', w: 844, h: 390, mobile: true, dpr: 2 },
      { name: 'mobile-small', w: 667, h: 375, mobile: true, dpr: 2 }
    ];
    for (let i = 0; i < vps.length; i++) await runViewport(vps[i], i);
    await runPortrait();
  } catch (e) {
    results.fail++; results.failures.push('EXCEPTION: ' + (e.stack || e));
    console.error('EXCEPTION', e.stack || e);
  } finally {
    if (srv) { try { srv.kill('SIGKILL'); } catch (e) {} }
  }
  results.generatedAt = new Date().toISOString();
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
  console.log('\n==== PERF-MOBILE-BACKUP RESULTS ====');
  console.log('pass=' + results.pass + ' fail=' + results.fail + ' -> ' + OUT);
  if (results.failures.length) console.log('FAILURES:\n - ' + results.failures.join('\n - '));
  console.log('METRICS ' + JSON.stringify(Object.fromEntries(Object.entries(results.metrics).map(([k, v]) => [k, { bootMs: v.bootMs, idleFps: v.idleFps && v.idleFps.fps, bossFps: v.bossFps && v.bossFps.fps, render: v.render }]))));
  process.exitCode = results.fail ? 1 : 0;
})();
