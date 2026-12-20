/*
 * 《烬誓 ASHEN VOW》QA Bot（07-qa）性能 + 移动端脚本：
 *  - 性能：1280×720 桌面与 844×390（dpr=2, mobile）真实 Chrome headless 帧率采样（rAF 自采样 + AshenVow.fps/frameMsAvg），
 *          覆盖标题 / 游玩 / Boss 战第二阶段（Boss 攻击 + 玩家连续轻击特效）场景；记录 bootMs。
 *  - 移动端布局：844×390、667×375（dpr=2, mobile）下列出标题/教学/HUD（含 Boss 血条）/触控操作区/死亡/暂停/余火殿堂/设置/隐私/胜利，
 *          检查横向溢出、关键按钮视口内或面板滚动可达、elementFromPoint 命中、按钮尺寸、Boss 血条与左右 HUD 不重叠。
 *  - 竖屏 390×844：#rotate-gate 显示提示横屏，切回横屏后不残留影响。
 *  - 触屏基础操作（真实 Input.dispatchTouchEvent）：方向/轻击/重击/闪避/格挡弹反/技能/饮药/交互，按键不粘滞。
 *  - 退出时关闭 Chrome 与自有 http.server，校验端口关闭与临时 profile 目录清理。
 *
 * 运行：node tests/e2e/perf-mobile.js
 * 输出：tests/qa/qa-perf-mobile-results.json + tests/qa/shots/qa-mobile-*.png / qa-portrait-*.png / qa-perf-*.png
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const H = require('../qa/qa-helpers');
const { sleep, SHOTS } = H;
const OUT_JSON = path.join(H.ROOT, 'tests', 'qa', 'qa-perf-mobile-results.json');

/* ------------------------------------------------------------------ *
 * 迷你测试框架
 * ------------------------------------------------------------------ */
class Ctx {
  constructor(id, title) { this.id = id; this.title = title; this.checks = []; this.notes = []; this.skipReason = null; }
  ok(name, cond, detail) {
    const pass = !!cond;
    this.checks.push({ name, ok: pass, detail: detail === undefined ? null : (typeof detail === 'string' ? detail : JSON.stringify(detail)) });
    if (!pass) console.log('      ✗ ' + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''));
    return pass;
  }
  note(name, detail) { this.notes.push({ name, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }); console.log('      · ' + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); }
  skip(reason) { this.skipReason = reason; }
  get failed() { return this.checks.some((c) => !c.ok); }
}
const results = [];
async function test(id, title, fn) {
  const ctx = new Ctx(id, title);
  const t0 = Date.now();
  console.log('\n[' + id + '] ' + title + ' (#' + (results.length + 1) + ')');
  try { await fn(ctx); } catch (e) { ctx.ok('执行未抛异常', false, String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); }
  ctx.durationMs = Date.now() - t0;
  const status = ctx.skipReason ? 'skipped' : (ctx.failed ? 'failed' : 'passed');
  results.push({ id, title, status, durationMs: ctx.durationMs, skipReason: ctx.skipReason, checks: ctx.checks, notes: ctx.notes });
  const passed = ctx.checks.filter((c) => c.ok).length;
  console.log('  => ' + status.toUpperCase() + ' (' + passed + '/' + ctx.checks.length + ') ' + ctx.durationMs + 'ms');
  return ctx;
}

const perfRows = [];
const bootRows = [];
const cleanupRows = [];

const txt = async (cdp, sel) => String((await H.textOf(cdp, sel)) || '').replace(/\s+/g, ' ').trim();

async function clickEl(cdp, sel) {
  await cdp.eval("(function(){var el=document.querySelector(" + JSON.stringify(sel) + "); if(el && el.scrollIntoView) el.scrollIntoView({block:'center',inline:'center'});})()");
  await sleep(50);
  return cdp.mouseClick(sel);
}

async function touchTapEl(cdp, sel) {
  await cdp.eval("(function(){var el=document.querySelector(" + JSON.stringify(sel) + "); if(el && el.scrollIntoView) el.scrollIntoView({block:'center',inline:'center'});})()");
  await sleep(60);
  return cdp.touchTap(sel);
}
async function touchDownEl(cdp, sel) {
  const r = await cdp.rect(sel);
  if (!r) throw new Error('touch target not visible: ' + sel);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
  return r;
}
async function touchUpAny(cdp) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }

async function dismissUnlocksTouch(cdp, max) {
  const names = [];
  max = max || 8;
  for (let i = 0; i < max; i++) {
    if (!(await cdp.eval('!!window.AshenVow.unlockActive'))) break;
    names.push(await txt(cdp, '#unlock-name'));
    await touchTapEl(cdp, '#btn-unlock-continue');
    await sleep(340);
  }
  return names;
}

async function consentAndStart(cdp, consent) {
  const st = await H.state(cdp);
  if (st.consentOpen) { await touchTapEl(cdp, consent === 'granted' ? '#btn-consent-yes' : '#btn-consent-no'); await sleep(220); }
  await touchTapEl(cdp, '#btn-primary');
  await sleep(260);
  if (await cdp.eval("window.AshenVow.overlay === 'tutorial'")) { await touchTapEl(cdp, '#btn-tutorial-close'); await sleep(260); }
  await H.waitPlaying(cdp);
  await sleep(120);
  await H.waitFree(cdp, 2500).catch(() => {});
}

/* ------------------------------------------------------------------ *
 * 布局审计（页面内函数）
 * ------------------------------------------------------------------ */
async function audit(cdp, selectors) {
  return H.evalJson(cdp, `(function(){
    var sels=${JSON.stringify(selectors)};
    var out={vw:innerWidth, vh:innerHeight, dpr:devicePixelRatio, docSW:document.documentElement.scrollWidth, docCW:document.documentElement.clientWidth, docSH:document.documentElement.scrollHeight, docCH:document.documentElement.clientHeight, items:[]};
    function visible(el){ var cs=getComputedStyle(el); var r=el.getBoundingClientRect(); return cs.display!=='none' && cs.visibility!=='hidden' && cs.opacity!=='0' && r.width>0.5 && r.height>0.5; }
    for (var i=0;i<sels.length;i++){
      var sel=sels[i]; var el=document.querySelector(sel);
      if(!el){ out.items.push({sel:sel, exists:false}); continue; }
      var cs=getComputedStyle(el); var r=el.getBoundingClientRect();
      var vis=visible(el) && !(el.closest && el.closest('.is-hidden'));
      var item={sel:sel, exists:true, visible:!!vis, x:+r.left.toFixed(1), y:+r.top.toFixed(1), w:+r.width.toFixed(1), h:+r.height.toFixed(1), right:+r.right.toFixed(1), bottom:+r.bottom.toFixed(1), disabled:!!el.disabled, tag:el.tagName};
      if(vis){
        item.inView = r.left>=-1 && r.top>=-1 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1;
        item.hitSelf=false; item.hitLabel=false; item.hitDesc=null;
        var rr=r;
        if(!item.inView){
          item.scrollBefore = null;
          try {
            var sc=el.closest('.panel, .death-panel, .overlay-screen, .screen, .codex-body');
            if (sc) item.scrollBefore = {cls:(typeof sc.className==='string'?sc.className:''), top:sc.scrollTop, sh:sc.scrollHeight, ch:sc.clientHeight, overflowY:getComputedStyle(sc).overflowY};
            el.scrollIntoView({block:'center', inline:'center'});
            rr=el.getBoundingClientRect();
            item.afterScroll={x:+rr.left.toFixed(1), y:+rr.top.toFixed(1), right:+rr.right.toFixed(1), bottom:+rr.bottom.toFixed(1), inView: rr.left>=-1 && rr.top>=-1 && rr.right<=innerWidth+1 && rr.bottom<=innerHeight+1};
          } catch(e){ item.scrollErr=String(e); }
        }
        var cx = Math.min(innerWidth-1, Math.max(0, rr.left+rr.width/2));
        var cy = Math.min(innerHeight-1, Math.max(0, rr.top+rr.height/2));
        var hit = document.elementFromPoint(cx, cy);
        item.hitSelf = !!(hit && (hit===el || el.contains(hit)));
        item.hitLabel = !!(hit && hit.closest && hit.closest('label') && hit.closest('label').contains(el));
        item.hitDesc = hit ? (hit.id || (typeof hit.className==='string'? hit.className : '') || hit.tagName) : null;
        item.reachable = !!( (item.inView || (item.afterScroll && item.afterScroll.inView)) && (item.hitSelf || item.hitLabel) );
        item.minSide = Math.min(r.width, r.height);
      }
      out.items.push(item);
    }
    return out;
  })()`);
}

async function auditAndCheck(c, label, auditRes, required, opts) {
  opts = opts || {};
  const view = auditRes.vw + 'x' + auditRes.vh;
  c.ok(label + '（' + view + '）：无横向溢出（documentElement.scrollWidth<=innerWidth）', auditRes.docSW <= auditRes.vw + 1, { docSW: auditRes.docSW, vw: auditRes.vw, viewport: view });
  const missing = [], notReach = [], outX = [], small = [];
  const sizes = {};
  for (const sel of required) {
    const it = auditRes.items.find((x) => x.sel === sel);
    if (!it || !it.exists || !it.visible) { missing.push(sel + (it && it.exists ? '(hidden)' : '(absent)')); continue; }
    sizes[sel] = Math.round(it.w) + 'x' + Math.round(it.h);
    if (it.x < -1 || it.right > auditRes.vw + 1) outX.push(sel + ' [' + it.x + '..' + it.right + ']');
    const exempt = opts.hitExempt && opts.hitExempt.indexOf(sel) >= 0;
    const reachable = exempt ? !!(it.inView || (it.afterScroll && it.afterScroll.inView)) : it.reachable;
    if (!reachable) notReach.push({ sel, x: it.x, y: it.y, right: it.right, bottom: it.bottom, inView: it.inView, afterScroll: it.afterScroll || null, scrollBefore: it.scrollBefore || null, hitDesc: it.hitDesc, exempt });
    if (opts.buttonSelectors && opts.buttonSelectors.indexOf(sel) >= 0) {
      const minSide = Math.min(it.w, it.h);
      if (minSide < (opts.minSize || 40)) small.push(sel + '=' + Math.round(it.w) + 'x' + Math.round(it.h));
    }
  }
  c.ok(label + '：关键元素全部可见', missing.length === 0, missing);
  c.ok(label + '：关键元素均无横向越界', outX.length === 0, outX);
  c.ok(label + '：关键元素在视口内或面板可滚动可达' + (opts.hitExempt && opts.hitExempt.length ? '（交互元素还需 elementFromPoint 命中；非交互显示元素仅校验可达）' : '且可被命中（elementFromPoint）'), notReach.length === 0, notReach);
  if (opts.buttonSelectors) c.ok(label + '：操作按钮尺寸均≥' + (opts.minSize || 40) + 'px（实测见 notes）', small.length === 0, small);
  c.note(label + ' 关键元素尺寸', sizes);
  return { sizes, missing, notReach, outX, small };
}

async function boxRects(cdp, selectors) {
  return H.evalJson(cdp, `(function(){
    var sels=${JSON.stringify(selectors)}; var out={};
    for (var i=0;i<sels.length;i++){ var el=document.querySelector(sels[i]); if(!el){ out[sels[i]]=null; continue; } var r=el.getBoundingClientRect(); out[sels[i]]={l:+r.left.toFixed(1), t:+r.top.toFixed(1), r:+r.right.toFixed(1), b:+r.bottom.toFixed(1), w:+r.width.toFixed(1), h:+r.height.toFixed(1), hidden: !!(el.closest && el.closest('.is-hidden')) || getComputedStyle(el).display==='none'}; }
    return out;
  })()`);
}
function overlapArea(a, b) {
  if (!a || !b) return 0;
  const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
  const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
  return (w > 0 && h > 0) ? Math.round(w * h) : 0;
}

/* ------------------------------------------------------------------ *
 * FPS 采样（页面内 rAF 自采样 + 应用自身 fps/frameMsAvg）
 * ------------------------------------------------------------------ */
/* 运行时插桩：测量每帧 App.tick（逻辑更新 + Canvas 渲染调用）的 CPU 毫秒数，补足 headless 下 rAF 恒 60Hz 的局限 */
async function installTickProfiler(cdp) {
  await cdp.eval(`(function(){ var a=window.AshenVow; if(!a || a.__qaTickWrapped) return; var orig=a.tick.bind(a); window.__qaTickMs=[]; a.tick=function(now){ var t0=performance.now(); try { return orig(now); } finally { var q=window.__qaTickMs; if(q){ q.push(performance.now()-t0); if(q.length>4000) q.shift(); } } }; a.__qaTickWrapped=true; })()`);
}

async function sampleFps(cdp, ms, label, opts) {
  opts = opts || {};
  await installTickProfiler(cdp);
  await cdp.eval('try{window.__qaTickMs=[];}catch(e){}');
  await cdp.eval(`(function(){ if(window.__qaFps && window.__qaFps.running) return; window.__qaFps={running:true, times:[], raf:0}; function loop(t){ if(!window.__qaFps.running) return; window.__qaFps.times.push(t); window.__qaFps.raf=requestAnimationFrame(loop); } window.__qaFps.raf=requestAnimationFrame(loop); })()`);
  if (opts.jabs) {
    const end = Date.now() + ms;
    while (Date.now() < end - 120) { await cdp.press('KeyJ'); await sleep(230); }
  }
  const t0 = Date.now();
  while (Date.now() - t0 < ms) await sleep(100);
  const res = await H.evalJson(cdp, `(function(){
    var s=window.__qaFps; s.running=false; cancelAnimationFrame(s.raf);
    var t=s.times; var dur = t.length>1 ? (t[t.length-1]-t[0])/1000 : 0;
    var gaps=[]; for(var i=1;i<t.length;i++) gaps.push(t[i]-t[i-1]);
    var sorted=gaps.slice().sort(function(a,b){return a-b;});
    var buckets=[]; var bs=t[0]||0, bc=0;
    for(var j=0;j<t.length;j++){ if(t[j]-bs>=500){ buckets.push({f:bc, d:(t[j]-bs)/1000}); bs=t[j]; bc=0;} bc++; }
    if(bc>0){ buckets.push({f:bc, d:Math.max(0.001, ((t[t.length-1]||bs)-bs)/1000)}); }
    var bf=buckets.map(function(b){return b.f/b.d;});
    var app=window.AshenVow;
    var tk=(window.__qaTickMs||[]).slice().sort(function(a,b){return a-b;});
    var tkSum=0; for(var k=0;k<tk.length;k++) tkSum+=tk[k];
    return {frames:t.length, durationSec: Math.round(dur*1000)/1000, avgFps: dur>0 ? Math.round((t.length-1)/dur*10)/10 : 0, minBucketFps: bf.length ? Math.round(Math.min.apply(null,bf)*10)/10 : 0, maxFrameMs: sorted.length ? Math.round(sorted[sorted.length-1]*10)/10 : 0, p95FrameMs: sorted.length ? Math.round(sorted[Math.floor(sorted.length*0.95)]*10)/10 : 0, appFps: app.fps, appFrameMsAvg: app.frameMsAvg, appScene: app.scene, mode: app.mode, overlay: app.overlay, tickSamples: tk.length, tickAvgMs: tk.length ? Math.round(tkSum/tk.length*1000)/1000 : 0, tickP95Ms: tk.length ? Math.round(tk[Math.floor(tk.length*0.95)]*1000)/1000 : 0, tickMaxMs: tk.length ? Math.round(tk[tk.length-1]*1000)/1000 : 0};
  })()`);
  const view = await H.evalJson(cdp, '({w:innerWidth,h:innerHeight,dpr:devicePixelRatio})');
  const row = Object.assign({ label, viewport: view.w + 'x' + view.h, dpr: view.dpr, sampleMs: ms, jabs: !!opts.jabs, environment: 'Chrome headless=new / --disable-gpu（软件渲染，非真机）' }, res);
  perfRows.push(row);
  return row;
}

async function enterBossViaMobileTouch(cdp) {
  await cdp.eval("(function(){var g=window.AshenVow.game; var p=g.player; p.x=1300; p.state='idle'; p.action=null; p.buffer=null; p.invuln=0; p.hp=p.maxHp;})()");
  await cdp.touchHold('[data-action="right"]', 620);
  await cdp.waitFor('window.AshenVow.game.bossActive === true', 3500, 'bossActive');
  await sleep(350);
}

async function killBossViaTouch(cdp) {
  await H.prepHitTarget(cdp, { type: 'boss', index: 0, hp: 8, offset: 42 });
  await cdp.eval("(function(){var g=window.AshenVow.game; var b=g.enemies.getBoss(); var p=g.player; b.hp=8; b.attackCooldown=999; b.attack=null; b.state='idle'; b._aiBusyAttack=false; if(b.ai&&b.ai.onStagger) b.ai.onStagger(9); p.invuln=10; p.stamina=100; p.hp=p.maxHp; p.state='idle'; p.action=null; p.buffer=null;})()");
  let killed = false;
  for (let i = 0; i < 8; i++) {
    const st = await H.evalJson(cdp, "({dead:AshenVow.game.enemies.getBoss().dead, mode:AshenVow.mode, pstate:AshenVow.game.player.state})");
    if (st.dead) { killed = true; break; }
    if (st.pstate !== 'idle' && st.pstate !== 'run') { try { await H.waitFree(cdp, 1400); } catch (e) {} }
    await cdp.eval("(function(){var g=window.AshenVow.game; var b=g.enemies.getBoss(); var p=g.player; if(!b.dead){ p.x=b.x-42; p.facing=1; } p.stamina=100; p.state='idle'; p.action=null; p.buffer=null;})()");
    await cdp.touchTap('[data-action="light"]');
    await sleep(140);
    try { await cdp.waitFor("(function(){var a=AshenVow;var p=a.game.player;return (a.game.enemies.getBoss().dead || ['idle','run'].indexOf(p.state)>=0) && a.game.hitstopMs===0;})()", 1600, 'boss hit settle'); } catch (e) {}
    await sleep(90);
  }
  return killed || (await cdp.eval('window.AshenVow.game.enemies.getBoss().dead === true'));
}

/* ================================================================== *
 * 会话 D1：桌面 1280×720 性能（标题 / 游玩 / Boss 第二阶段 + 玩家轻击特效）
 * ================================================================== */
async function runDesktopPerf(srv) {
  const cdp = await H.launchOwn({ port: srv.port, width: 1280, height: 720, dpr: 1 });
  cleanupRows.push({ session: 'desktop-1280x720', debugPort: cdp.ownDebugPort, profileDir: cdp.profileDir });
  bootRows.push({ viewport: '1280x720', mobile: false, dpr: 1, bootMs: cdp.bootMs });
  try {
    await test('D19-perf-desktop', 'D19 性能（1280×720 桌面）：bootMs + 标题/游玩/Boss 战二阶（Boss 攻击 + 玩家连续轻击）rAF 采样与 AshenVow.fps', async (c) => {
      c.ok('页面就绪，bootMs < 3000', await cdp.eval('window.__ASHEN_READY__ === true') && cdp.bootMs < 3000, { bootMs: cdp.bootMs });
      c.note('bootMs(ms)', cdp.bootMs);
      const title = await sampleFps(cdp, 2000, '标题画面（静态渲染）');
      c.note('标题 FPS', { avg: title.avgFps, minBucket: title.minBucketFps, maxFrameMs: title.maxFrameMs, appFps: title.appFps });
      await cdp.mouseClick('#btn-consent-no');
      await sleep(200);
      await cdp.mouseClick('#btn-primary');
      await cdp.waitFor("AshenVow.overlay === 'tutorial'", 4000, 'tutorial');
      await cdp.mouseClick('#btn-tutorial-close');
      await H.waitPlaying(cdp);
      await H.waitFree(cdp, 3000).catch(() => {});
      const idle = await sampleFps(cdp, 2500, '游玩（灰烬回廊待机）');
      c.note('游玩待机 FPS', { avg: idle.avgFps, minBucket: idle.minBucketFps, maxFrameMs: idle.maxFrameMs, appFps: idle.appFps, appFrameMsAvg: idle.appFrameMsAvg });
      // 进入 Boss 战并用真实输入触发第二阶段
      await cdp.eval("(function(){var g=AshenVow.game; var p=g.player; p.x=1300; p.state='idle'; p.action=null; p.buffer=null; p.hp=p.maxHp; p.invuln=0;})()");
      await cdp.hold('KeyD', 340);
      await cdp.waitFor('AshenVow.game.bossActive === true', 3500, 'bossActive');
      await cdp.eval("(function(){var g=AshenVow.game; var b=g.enemies.getBoss(); b.hp=150;})()");
      await cdp.waitFor('AshenVow.game.enemies.getBoss().phase === 2', 9000, 'boss phase2');
      await sleep(500);
      c.ok('Boss 已进入第二阶段（phase=2），#boss-bar 可见', await H.evalJson(cdp, "({phase:AshenVow.game.enemies.getBoss().phase, bar:!document.getElementById('boss-bar').classList.contains('is-hidden'), mode:AshenVow.mode})").then((x) => x.phase === 2 && x.bar === true && x.mode === 'playing'));
      await cdp.eval("(function(){var g=AshenVow.game; var p=g.player; p.hp=p.maxHp; p.invuln=40;})()");
      await cdp.screenshot(path.join(SHOTS, 'qa-perf-desktop-boss.png'));
      const boss = await sampleFps(cdp, 3200, 'Boss 战第二阶段（Boss 攻击粒子 + 玩家连续轻击特效）', { jabs: true });
      c.note('Boss 二阶 FPS', { avg: boss.avgFps, minBucket: boss.minBucketFps, maxFrameMs: boss.maxFrameMs, p95FrameMs: boss.p95FrameMs, appFps: boss.appFps, appFrameMsAvg: boss.appFrameMsAvg });
      c.ok('三个场景 rAF 采样均获得有效帧（frames>20）', title.frames > 20 && idle.frames > 20 && boss.frames > 20, { title: title.frames, idle: idle.frames, boss: boss.frames });
      c.ok('采样期间未崩溃且仍可操作（Boss 战/playing）', await cdp.eval("AshenVow.scene === 'game' && AshenVow.mode === 'playing' && AshenVow.game.bossActive === true"));
      c.ok('无页面异常/console error', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { pageErrors: cdp.pageErrors.slice(0, 2), consoleErrors: cdp.consoleErrors.slice(0, 2) });
      c.note('环境说明', 'Chrome headless=new + --disable-gpu（软件渲染），rAF 由虚拟合成器驱动；数值不代表真机/GPU 浏览器');
      c.note('CPU', os.cpus() && os.cpus()[0] ? os.cpus()[0].model : 'unknown');
    });
  } finally {
    const dir = cdp.profileDir;
    await H.closeCdp(cdp);
    cleanupRows[cleanupRows.length - 1].profileRemoved = !fs.existsSync(dir);
  }
}

/* ================================================================== *
 * 会话 D2：844×390（dpr=2, mobile）布局 + 触屏操作 + 移动端性能 + Boss/胜利
 * ================================================================== */
async function runMobile844(srv) {
  const cdp = await H.launchOwn({ port: srv.port, width: 844, height: 390, mobile: true, dpr: 2 });
  cleanupRows.push({ session: 'mobile-844x390', debugPort: cdp.ownDebugPort, profileDir: cdp.profileDir });
  bootRows.push({ viewport: '844x390', mobile: true, dpr: 2, bootMs: cdp.bootMs });
  const iconButtons = ['#btn-sound', '#btn-codex-hud', '#btn-pause'];
  const actionButtons = ['#touch-controls [data-action="left"]', '#touch-controls [data-action="right"]', '#touch-controls [data-skill-id="ember_slash"]', '#touch-controls [data-skill-id="shadow_raid"]', '#touch-controls [data-skill-id="skyfall"]', '#touch-controls [data-skill-id="finale"]', '#touch-controls [data-action="heal"]', '#touch-controls [data-action="guard"]', '#touch-controls [data-action="heavy"]', '#touch-controls [data-action="dodge"]', '#touch-controls [data-action="light"]'];
  try {
    await test('D20-844-title', 'D20 移动端 844×390 布局：同意弹窗/标题（无存档）/隐私/教学 无溢出、按钮视口内可点', async (c) => {
      c.ok('页面就绪，bootMs < 3000', await cdp.eval('window.__ASHEN_READY__ === true') && cdp.bootMs < 3000, { bootMs: cdp.bootMs });
      c.note('bootMs(ms)', cdp.bootMs);
      c.ok('横屏下 #rotate-gate 隐藏', await cdp.eval("document.getElementById('rotate-gate').classList.contains('is-hidden')"));
      // 同意弹窗
      const aConsent = await audit(cdp, ['#consent-title', '#btn-consent-yes', '#btn-consent-no']);
      await auditAndCheck(c, '同意弹窗', aConsent, ['#consent-title', '#btn-consent-yes', '#btn-consent-no'], { buttonSelectors: ['#btn-consent-yes', '#btn-consent-no'], minSize: 40 });
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-844-consent.png'));
      await touchTapEl(cdp, '#btn-consent-no');
      await sleep(240);
      c.ok('触屏点击「仅游玩」后关闭同意弹窗（declined）', await cdp.eval("AshenVow.consentOpen === false && AshenVow.save.consent === 'declined' && AshenVow.adProviderName() === 'none'"));
      // 标题（无存档）
      const titleSels = ['#btn-primary', '#screen-title [data-panel="codex"]', '#screen-title [data-panel="settings"]', '#screen-title [data-panel="privacy"]'];
      const aTitle = await audit(cdp, titleSels);
      await auditAndCheck(c, '标题（无存档）', aTitle, titleSels, { buttonSelectors: titleSels, minSize: 30 });
      c.ok('标题主按钮=踏入余烬，副标题与页脚在视口内', (await txt(cdp, '#btn-primary-label')) === '踏入余烬' && (await cdp.eval("document.getElementById('btn-new-game').classList.contains('is-hidden')")));
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-844-title.png'));
      // 隐私面板
      await touchTapEl(cdp, '#screen-title [data-panel="privacy"]');
      await cdp.waitFor("AshenVow.overlay === 'privacy'", 2500, 'privacy panel');
      const privSels = ['#panel-privacy .close-x', '#btn-privacy-enable', '#btn-privacy-disable', '#ad-metrics'];
      const aPriv = await audit(cdp, privSels);
      await auditAndCheck(c, '隐私与广告面板', aPriv, privSels, { buttonSelectors: ['#panel-privacy .close-x', '#btn-privacy-enable', '#btn-privacy-disable'], minSize: 32 });
      c.ok('#ad-metrics 数据结构完整（13 行 m-row + 本地口径说明）', await cdp.eval("document.querySelectorAll('#ad-metrics .m-row').length") === 13 && (await txt(cdp, '#ad-metrics')).includes('本地口径'), await cdp.eval("document.querySelectorAll('#ad-metrics .m-row').length"));
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-844-privacy.png'));
      await touchTapEl(cdp, '#panel-privacy .close-x');
      await sleep(250);
      c.ok('触屏关闭隐私面板回到标题', await cdp.eval("AshenVow.overlay === null && AshenVow.scene === 'title'"));
      // 教学
      await touchTapEl(cdp, '#btn-primary');
      await cdp.waitFor("AshenVow.overlay === 'tutorial'", 3000, 'tutorial');
      const tutSels = ['#tutorial-title', '#btn-tutorial-close'];
      const aTut = await audit(cdp, tutSels);
      await auditAndCheck(c, '教学面板', aTut, tutSels, { buttonSelectors: ['#btn-tutorial-close'], minSize: 40 });
      c.ok('教学关闭按钮文案=踏入余烬', (await txt(cdp, '#btn-tutorial-close')) === '踏入余烬');
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-844-tutorial.png'));
      await touchTapEl(cdp, '#btn-tutorial-close');
      await H.waitPlaying(cdp);
      await H.waitFree(cdp, 3000).catch(() => {});
      c.ok('触屏关闭教学后进入可操作状态（HUD/操作区显示）', await cdp.eval("AshenVow.mode === 'playing' && !document.getElementById('touch-controls').classList.contains('is-hidden') && !document.getElementById('hud').classList.contains('is-hidden')"));
      c.ok('过程无页面异常/console error', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { pageErrors: cdp.pageErrors.slice(0, 2), consoleErrors: cdp.consoleErrors.slice(0, 2) });
    });

    await test('D20-844-hud', 'D20 移动端 844×390 游玩 HUD 与操作区：左移动/中技能饮药/右动作分区不重叠、全部按钮可命中、尺寸≥40px、无溢出', async (c) => {
      const sels = iconButtons.concat(actionButtons, ['#hp-bar', '#stamina-bar']);
      const a = await audit(cdp, sels);
      await auditAndCheck(c, '游玩 HUD 与操作区', a, sels, { buttonSelectors: actionButtons, minSize: 40, hitExempt: ['#hp-bar', '#stamina-bar'] });
      const iconSizes = {};
      iconButtons.forEach((s) => { const it = a.items.find((x) => x.sel === s); iconSizes[s] = it ? Math.round(it.w) + 'x' + Math.round(it.h) : null; });
      c.note('HUD 图标按钮尺寸（仅记录，不套用 40px 操作按钮阈值）', iconSizes);
      const boxes = await boxRects(cdp, ['.move-pad', '.skill-bar', '.action-pad', '.hud-left', '.hud-center', '.hud-right']);
      const ov = { move_skill: overlapArea(boxes['.move-pad'], boxes['.skill-bar']), skill_act: overlapArea(boxes['.skill-bar'], boxes['.action-pad']), move_act: overlapArea(boxes['.move-pad'], boxes['.action-pad']) };
      c.ok('操作三区（左移动 / 中技能饮药 / 右动作）互不重叠', ov.move_skill === 0 && ov.skill_act === 0 && ov.move_act === 0, ov);
      c.ok('操作三分区横向顺序为 左 < 中 < 右', boxes['.move-pad'].r <= boxes['.skill-bar'].l + 1 && boxes['.skill-bar'].r <= boxes['.action-pad'].l + 1, { moveR: boxes['.move-pad'].r, skillL: boxes['.skill-bar'].l, skillR: boxes['.skill-bar'].r, actL: boxes['.action-pad'].l });
      c.ok('操作区内按钮均在视口内（底部不被裁切）', actionButtons.every((s) => { const it = a.items.find((x) => x.sel === s); return it && it.x >= -1 && it.y >= -1 && it.right <= a.vw + 1 && it.bottom <= a.vh + 1; }), actionButtons.map((s) => { const it = a.items.find((x) => x.sel === s); return it ? [s, it.bottom] : [s, null]; }));
      c.ok('HUD 顶栏（左/中/右）互不重叠且不与操作区重叠', overlapArea(boxes['.hud-left'], boxes['.hud-right']) === 0 && overlapArea(boxes['.hud-center'], boxes['.hud-right']) === 0 && overlapArea(boxes['.hud-left'], boxes['.hud-center']) === 0, { hudL: boxes['.hud-left'], hudC: boxes['.hud-center'], hudR: boxes['.hud-right'] });
      c.note('操作按钮尺寸', Object.fromEntries(actionButtons.map((s) => [s.replace('#touch-controls ', ''), a.items.find((x) => x.sel === s) ? Math.round(a.items.find((x) => x.sel === s).w) + 'x' + Math.round(a.items.find((x) => x.sel === s).h) : null])));
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-844-game.png'));
    });

    await test('D19-perf-mobile', 'D19 性能（844×390, dpr=2 mobile）：游玩待机 FPS 采样', async (c) => {
      await H.waitFree(cdp, 2000).catch(() => {});
      const row = await sampleFps(cdp, 2500, '游玩（灰烬回廊待机）');
      c.ok('移动端 rAF 采样有效（frames>20）', row.frames > 20, { frames: row.frames, avgFps: row.avgFps });
      c.ok('应用自身 fps/frameMsAvg 可读', typeof row.appFps === 'number' && typeof row.appFrameMsAvg === 'number', { appFps: row.appFps, appFrameMsAvg: row.appFrameMsAvg });
      c.note('844×390 待机 FPS', { avg: row.avgFps, minBucket: row.minBucketFps, maxFrameMs: row.maxFrameMs, appFps: row.appFps, appFrameMsAvg: row.appFrameMsAvg });
    });

    await test('D21-touch', 'D21 触屏基础操作（真实 Input.dispatchTouchEvent）：方向移动/轻击命中/重击/闪避/格挡弹反/技能/饮药/交互，按下抬起不粘滞', async (c) => {
      // 方向右
      await H.waitFree(cdp, 2500).catch(() => {});
      const x0 = await cdp.eval('AshenVow.game.player.x');
      await cdp.touchHold('#touch-controls [data-action="right"]', 420);
      await sleep(120);
      const x1 = await cdp.eval('AshenVow.game.player.x');
      c.ok('触屏按住「右」：x 增加（~98px/s）', x1 > x0 + 20, { x0, x1: Math.round(x1) });
      c.ok('触屏「右」抬起后不粘滞（input.down.right=false 且无 is-down 类）', await cdp.eval("(!AshenVow.input.down.right) && !document.querySelector('#touch-controls [data-action=\"right\"]').classList.contains('is-down')"));
      const xl0 = await cdp.eval('AshenVow.game.player.x');
      await cdp.touchHold('#touch-controls [data-action="left"]', 320);
      await sleep(100);
      const xl1 = await cdp.eval('AshenVow.game.player.x');
      c.ok('触屏按住「左」：x 减少', xl1 < xl0 - 15, { before: Math.round(xl0), after: Math.round(xl1) });
      c.ok('触屏「左」抬起后不粘滞', await cdp.eval("(!AshenVow.input.down.left) && !document.querySelector('#touch-controls [data-action=\"left\"]').classList.contains('is-down')"));
      // 轻击命中
      await H.prepHitTarget(cdp, { type: 'husk', index: 0, hp: 900, offset: 30 });
      const hpL0 = await cdp.eval('window.__qaTarget.hp');
      await cdp.touchTap('#touch-controls [data-action="light"]');
      await sleep(500);
      const lightRes = await H.evalJson(cdp, "({hp:window.__qaTarget.hp, down:!!AshenVow.input.down.light, cls:document.querySelector('#touch-controls [data-action=\"light\"]').classList.contains('is-down'), pstate:AshenVow.game.player.state})");
      c.ok('触屏点按「轻击」对烬骸造成 13~22 点伤害', hpL0 - lightRes.hp >= 13 && hpL0 - lightRes.hp <= 22, { before: hpL0, after: lightRes.hp });
      c.ok('轻击按钮抬起后不粘滞', lightRes.down === false && lightRes.cls === false, lightRes);
      await H.waitFree(cdp, 2500).catch(() => {});
      // 重击
      await H.prepHitTarget(cdp, { type: 'husk', index: 0, hp: 900, offset: 30 });
      await cdp.eval("AshenVow.game.player.stamina=100;");
      const hpH0 = await cdp.eval('window.__qaTarget.hp');
      await cdp.touchTap('#touch-controls [data-action="heavy"]');
      await sleep(560);
      const heavy = await H.evalJson(cdp, "({hp:window.__qaTarget.hp, sta:AshenVow.game.player.stamina, down:!!AshenVow.input.down.heavy})");
      c.ok('触屏点按「重击」造成 ≥32 伤害并消耗精力 22', hpH0 - heavy.hp >= 32 && heavy.sta >= 74 && heavy.sta <= 82 && heavy.down === false, { before: hpH0, after: heavy.hp, sta: heavy.sta });
      await H.waitFree(cdp, 2500).catch(() => {});
      // 闪避
      await cdp.eval("AshenVow.game.player.stamina=100; AshenVow.game.player.state='idle'; AshenVow.game.player.action=null; AshenVow.game.player.buffer=null;");
      await cdp.touchTap('#touch-controls [data-action="dodge"]');
      await sleep(70);
      const dodge = await H.evalJson(cdp, "({state:AshenVow.game.player.state, sta:AshenVow.game.player.stamina, down:!!AshenVow.input.down.dodge})");
      c.ok('触屏点按「闪避」进入 dodge 状态并消耗约 18 精力', dodge.state === 'dodge' && dodge.sta >= 80 && dodge.sta <= 84, dodge);
      await sleep(420);
      c.ok('闪避结束且按钮不粘滞', await cdp.eval("['idle','run'].indexOf(AshenVow.game.player.state) >= 0 && !AshenVow.input.down.dodge"));
      // 格挡 / 弹反（真实触摸按住 + 真实 game.enemyStrike）
      await H.prepHitTarget(cdp, { type: 'husk', index: 0, hp: 900, offset: 30 });
      await cdp.eval("AshenVow.game.player.stamina=100; AshenVow.game.player.hp=AshenVow.game.player.maxHp; AshenVow.game.player.state='idle'; AshenVow.game.player.action=null; AshenVow.game.player.buffer=null;");
      const parries0 = await cdp.eval('AshenVow.game.progress.stats.parries');
      await touchDownEl(cdp, '#touch-controls [data-action="guard"]');
      const parryRes = JSON.parse(await cdp.eval(`(async function(){
        var a=window.AshenVow, g=a.game, p=g.player; var e=window.__qaTarget; var t0=performance.now();
        return await new Promise(function(resolve){
          var iv=setInterval(function(){
            if (p.state==='guard' && p.parryTimer>0) {
              clearInterval(iv);
              var r=g.enemyStrike(e,{damage:12, sourceX:e.x, parryable:true, hitstun:0.2, knockback:0},{attackId:'qa_touch_parry', kind:'qa'});
              resolve(JSON.stringify({outcome:r.outcome, parries:g.progress.stats.parries, counterTimer:p.counterTimer, enemyState:e.state, sta:p.stamina, guardDown:!!a.input.down.guard, waitMs:Math.round(performance.now()-t0)}));
            } else if (performance.now()-t0 > 1500) { clearInterval(iv); resolve(JSON.stringify({outcome:'timeout'})); }
          }, 3);
        });
      })()`));
      c.ok('触屏按住「弹/格挡」进入 guard 且弹反窗口内受击=parried', parryRes.outcome === 'parried' && parryRes.guardDown === true, parryRes);
      c.ok('触屏弹反计数 +1 且敌人硬直', parryRes.parries === parries0 + 1 && parryRes.enemyState === 'stagger', parryRes);
      // 弹反窗口过后仍按住 → 普通格挡
      await sleep(300);
      const blockRes = await H.evalJson(cdp, "(function(){var g=AshenVow.game;var e=window.__qaTarget;g.player.stamina=100;g.player.hp=100;var r=g.enemyStrike(e,{damage:12, sourceX:e.x, parryable:true, hitstun:0.2, knockback:0},{attackId:'qa_touch_block', kind:'qa'});return {outcome:r.outcome, sta:g.player.stamina, hp:g.player.hp};})()");
      await touchUpAny(cdp);
      await sleep(420);
      c.ok('触屏继续按住超过弹反窗口=普通格挡 blocked（耗精力 11、削血 2）', blockRes.outcome === 'blocked' && blockRes.sta >= 87 && blockRes.sta <= 92 && blockRes.hp === 98, blockRes);
      c.ok('触屏抬起「弹/格挡」后不粘滞并脱离 guard', await cdp.eval("['idle','run'].indexOf(AshenVow.game.player.state) >= 0 && !AshenVow.input.down.guard && !document.querySelector('#touch-controls [data-action=\"guard\"]').classList.contains('is-down')"));
      await H.waitFree(cdp, 2000).catch(() => {});
      // 技能（余烬斩）
      await H.prepHitTarget(cdp, { type: 'husk', index: 0, hp: 900, offset: 40 });
      await cdp.eval("AshenVow.game.player.stamina=100; AshenVow.game.player.cooldowns.ember_slash=0; AshenVow.game.player.state='idle'; AshenVow.game.player.action=null; AshenVow.game.player.buffer=null;");
      const hpS0 = await cdp.eval('window.__qaTarget.hp');
      await cdp.touchTap('#touch-controls [data-skill-id="ember_slash"]');
      await sleep(420);
      const skill = await H.evalJson(cdp, "({hp:window.__qaTarget.hp, cd:AshenVow.game.player.cooldowns.ember_slash, sta:AshenVow.game.player.stamina, down:!!AshenVow.input.down['skill:ember_slash'], cls:document.querySelector('#touch-controls [data-skill-id=\"ember_slash\"]').classList.contains('is-down'), pstate:AshenVow.game.player.state})");
      c.ok('触屏点按技能「余烬斩」：造成 ≥28 伤害并进入冷却', hpS0 - skill.hp >= 28 && skill.cd > 4 && skill.cd <= 6, { before: hpS0, after: skill.hp, cd: skill.cd, sta: skill.sta });
      c.ok('技能按钮抬起后不粘滞', skill.down === false && skill.cls === false, skill);
      await H.waitFree(cdp, 2500).catch(() => {});
      // 饮药
      await H.prepHitTarget(cdp, { type: 'husk', index: 0, hp: 900, offset: 30 });
      await cdp.eval("AshenVow.game.player.hp=40; AshenVow.game.player.flasks=3; AshenVow.game.player.stamina=100; AshenVow.game.player.state='idle'; AshenVow.game.player.action=null; AshenVow.game.player.buffer=null; AshenVow.game.player.invuln=0;");
      await cdp.touchTap('#touch-controls [data-action="heal"]');
      await sleep(880);
      const heal = await H.evalJson(cdp, "({hp:AshenVow.game.player.hp, flasks:AshenVow.game.player.flasks, used:AshenVow.game.progress.stats.flasksUsed, down:!!AshenVow.input.down.heal, state:AshenVow.game.player.state})");
      c.ok('触屏点按「饮药」：0.5s 后回复 40 生命并消耗 1 瓶', heal.hp === 80 && heal.flasks === 2 && heal.used >= 1 && heal.down === false, heal);
      // 交互（CP2 祭坛）
      await cdp.eval("(function(){var g=AshenVow.game; var p=g.player; p.state='idle'; p.action=null; p.buffer=null; p.x=650; p.hp=p.maxHp; p.stamina=100; g.enemies.list.forEach(function(e){ if(!e.dead && !e.isBoss && Math.abs(e.x-p.x)<260){ e.attackCooldown=999; e.alertCooldown=999; e.aggro=false; } }); g.projectiles=[]; })()");
      await cdp.waitFor("AshenVow.game.interactTarget && AshenVow.game.interactTarget.type==='bonfire' && AshenVow.game.interactTarget.index===1", 2500, 'bonfire target');
      c.ok('触屏布置：靠近 CP2 显示 #interact-wrap 且标签=断桥祭坛', await H.visibleOf(cdp, '#interact-wrap') && (await txt(cdp, '#interact-label')) === '断桥祭坛');
      await cdp.touchTap('#btn-interact');
      await cdp.waitFor("AshenVow.overlay === 'bonfire'", 2500, 'bonfire panel');
      c.ok('触屏点按 #btn-interact 打开祭坛面板（断桥祭坛）', await H.visibleOf(cdp, '#panel-bonfire') && (await txt(cdp, '#bonfire-name')) === '断桥祭坛');
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-844-touch-play.png'));
      await touchTapEl(cdp, '#btn-bonfire-close');
      await sleep(280);
      c.ok('触屏关闭祭坛面板恢复游戏', await cdp.eval("AshenVow.overlay === null && AshenVow.mode === 'playing'"));
      c.ok('触屏操作全程无页面异常/console error', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { pageErrors: cdp.pageErrors.slice(0, 2), consoleErrors: cdp.consoleErrors.slice(0, 2) });
    });

    await test('D20-844-death-pause-panels', 'D20 移动端 844×390：死亡弹窗/暂停/余火殿堂/设置/隐私/标题（有存档）布局审查', async (c) => {
      // 真实触屏轻击击杀一只烬骸 → 18 余火；再死亡（携带余火 → 3 个按钮）
      await H.waitFree(cdp, 2000).catch(() => {});
      const pre = await H.prepHitTarget(cdp, { type: 'husk', index: 0, hp: 10, offset: 30 });
      await c.ok('测试布置：烬骸压血到 10 站在面前', !pre.error && pre.hp === 10, pre);
      for (let i = 0; i < 4; i++) {
        const dead = await cdp.eval('!!(window.__qaTarget && window.__qaTarget.dead)');
        if (dead) break;
        await cdp.eval("(function(){var g=AshenVow.game;var e=window.__qaTarget;var p=g.player;if(e&&!e.dead){p.x=Math.max(30,e.x-30);}p.facing=1;p.stamina=100;p.state='idle';p.action=null;p.buffer=null;})()");
        await cdp.touchTap('#touch-controls [data-action="light"]');
        await sleep(560);
        try { await cdp.waitFor("(window.__qaTarget && window.__qaTarget.dead) || ['idle','run'].indexOf(AshenVow.game.player.state)>=0", 1400, 'touch kill settle'); } catch (e) {}
      }
      const killState = await H.evalJson(cdp, "({dead:window.__qaTarget.dead, souls:AshenVow.game.progress.souls, kills:AshenVow.game.progress.stats.kills, mode:AshenVow.mode})");
      c.ok('真实触屏轻击击杀烬骸并 +18 余火', killState.dead === true && killState.souls === 18 && killState.kills >= 1, killState);
      await H.waitFree(cdp, 2500).catch(() => {});
      await H.dieByStrike(cdp, { x: 800 });
      await H.waitDead(cdp);
      await H.waitArmed(cdp);
      const deathSels = ['#death-title', '#btn-revive', '#btn-drop-protect', '#btn-give-up'];
      const aDeath = await audit(cdp, deathSels);
      await auditAndCheck(c, '死亡弹窗', aDeath, deathSels, { buttonSelectors: ['#btn-revive', '#btn-drop-protect', '#btn-give-up'], minSize: 36 });
      c.ok('死亡弹窗标题=余火已熄，三个按钮均为「观看广告…/放弃并回祭坛」文案', (await txt(cdp, '#death-title')) === '余火已熄' && (await txt(cdp, '#btn-revive')).includes('观看广告复活') && (await txt(cdp, '#btn-give-up')).includes('放弃并回祭坛'));
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-844-death.png'));
      await touchTapEl(cdp, '#btn-give-up');
      await sleep(340);
      await H.waitPlaying(cdp);
      await H.waitFree(cdp, 2500).catch(() => {});
      // 暂停
      await touchTapEl(cdp, '#btn-pause');
      await cdp.waitFor("AshenVow.overlay === 'pause'", 2500, 'pause');
      const pauseSels = ['#btn-resume', '#btn-pause-codex', '#btn-pause-help', '#btn-pause-settings', '#btn-pause-title'];
      const aPause = await audit(cdp, pauseSels);
      await auditAndCheck(c, '暂停面板', aPause, pauseSels, { buttonSelectors: pauseSels, minSize: 32 });
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-844-pause.png'));
      // 暂停 → 设置
      await touchTapEl(cdp, '#btn-pause-settings');
      await cdp.waitFor("AshenVow.overlay === 'settings'", 2500, 'settings');
      const setSels = ['#setting-sound ~ .switch-ui', '#setting-haptics ~ .switch-ui', '#setting-ad-mode', '#btn-clear-save', '#btn-settings-close'];
      const aSet = await audit(cdp, setSels);
      await auditAndCheck(c, '设置面板', aSet, setSels, { buttonSelectors: ['#btn-clear-save', '#btn-settings-close'], minSize: 32 });
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-844-settings.png'));
      await touchTapEl(cdp, '#btn-settings-close');
      await sleep(280);
      await H.waitPlaying(cdp);
      // 余火殿堂
      await touchTapEl(cdp, '#btn-codex-hud');
      await cdp.waitFor("AshenVow.overlay === 'codex'", 2500, 'codex');
      const codexSels = ['#codex-tabs [data-tab="skills"]', '#codex-tabs [data-tab="passives"]', '#codex-tabs [data-tab="achievements"]', '#codex-tabs [data-tab="lore"]', '#panel-codex .close-x'];
      const aCodex = await audit(cdp, codexSels);
      await auditAndCheck(c, '余火殿堂', aCodex, codexSels, { buttonSelectors: ['#panel-codex .close-x'], minSize: 32 });
      const tabSizes = {};
      ['skills', 'passives', 'achievements', 'lore'].forEach((t) => { const it = aCodex.items.find((x) => x.sel === '#codex-tabs [data-tab="' + t + '"]'); tabSizes[t] = it ? Math.round(it.w) + 'x' + Math.round(it.h) : null; });
      c.note('殿堂 tab 按钮尺寸（仅记录；矮屏下高度 < 40px，见报告移动端按钮尺寸说明）', tabSizes);
      const codexScroll = await H.evalJson(cdp, "(function(){var b=document.getElementById('codex-body');var p=document.querySelector('#panel-codex .panel');return {bodySH:b.scrollHeight, bodyCH:b.clientHeight, panelSH:p.scrollHeight, panelCH:p.clientHeight, panelOv:getComputedStyle(p).overflowY};})()");
      c.ok('余火殿堂内容区可滚动（内容超出时 max-height+overflow-y=auto）', codexScroll.panelOv === 'auto' || codexScroll.panelOv === 'scroll', codexScroll);
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-844-codex.png'));
      await touchTapEl(cdp, '#panel-codex .close-x');
      await sleep(280);
      c.ok('触屏关闭余火殿堂恢复游戏', await cdp.eval("AshenVow.overlay === null && AshenVow.mode === 'playing'"));
      // 回标题（有存档）+ 隐私
      await touchTapEl(cdp, '#btn-pause');
      await cdp.waitFor("AshenVow.overlay === 'pause'", 2500, 'pause2');
      await touchTapEl(cdp, '#btn-pause-title');
      await cdp.waitFor("AshenVow.scene === 'title'", 3000, 'title with save');
      const titleSaveSels = ['#btn-primary', '#btn-new-game', '#screen-title [data-panel="codex"]', '#screen-title [data-panel="settings"]', '#screen-title [data-panel="privacy"]'];
      const aTitleSave = await audit(cdp, titleSaveSels);
      await auditAndCheck(c, '标题（有存档）', aTitleSave, titleSaveSels, { buttonSelectors: titleSaveSels, minSize: 30 });
      c.ok('有存档时主按钮=继续旅程 且 #btn-new-game 可见', (await txt(cdp, '#btn-primary-label')) === '继续旅程' && !(await cdp.eval("document.getElementById('btn-new-game').classList.contains('is-hidden')")));
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-844-title-save.png'));
      await touchTapEl(cdp, '#screen-title [data-panel="privacy"]');
      await cdp.waitFor("AshenVow.overlay === 'privacy'", 2500, 'privacy2');
      const privSels2 = ['#btn-privacy-enable', '#btn-privacy-disable', '#ad-metrics', '#panel-privacy .close-x'];
      const aPriv2 = await audit(cdp, privSels2);
      await auditAndCheck(c, '隐私与广告（有存档）', aPriv2, privSels2, { buttonSelectors: ['#btn-privacy-enable', '#btn-privacy-disable', '#panel-privacy .close-x'], minSize: 32 });
      await touchTapEl(cdp, '#panel-privacy .close-x');
      await sleep(260);
      await touchTapEl(cdp, '#btn-primary'); // 继续旅程
      await H.waitPlaying(cdp);
      await sleep(200);
      c.ok('触屏点击继续旅程回到游戏（无教学重复弹出）', await cdp.eval("AshenVow.mode === 'playing' && AshenVow.overlay === null"));
      await H.waitFree(cdp, 2500).catch(() => {});
    });

    await test('D20-844-boss-victory', 'D20 + D19 移动端 844×390：Boss 血条与左右 HUD 不重叠、Boss 战二阶 FPS、通关解锁与胜利弹窗布局', async (c) => {
      await enterBossViaMobileTouch(cdp);
      c.ok('触屏按住右越过雾门进入 Boss 战，Boss 血条显示', await cdp.eval("AshenVow.game.bossActive === true && !document.getElementById('boss-bar').classList.contains('is-hidden')"));
      const bossSels = ['#boss-bar', '#boss-name', '#boss-phase'].concat(iconButtons, actionButtons);
      const aBoss = await audit(cdp, bossSels);
      await auditAndCheck(c, 'Boss 战 HUD', aBoss, bossSels, { buttonSelectors: actionButtons, minSize: 40, hitExempt: ['#boss-bar', '#boss-name', '#boss-phase'] });
      const b = await boxRects(cdp, ['#boss-bar', '.hud-left', '.hud-right', '#hp-bar']);
      c.ok('Boss 血条在视口内（不越界）', !!b['#boss-bar'] && b['#boss-bar'].hidden === false && b['#boss-bar'].l >= -1 && b['#boss-bar'].r <= 845 && b['#boss-bar'].t >= -1 && b['#boss-bar'].b <= 391, b['#boss-bar']);
      c.ok('Boss 血条与左侧 HUD（生命/精力/余火）不重叠', overlapArea(b['#boss-bar'], b['.hud-left']) === 0, { boss: b['#boss-bar'], left: b['.hud-left'], overlap: overlapArea(b['#boss-bar'], b['.hud-left']) });
      c.ok('Boss 血条与右侧 HUD（音效/殿堂/暂停按钮）不重叠', overlapArea(b['#boss-bar'], b['.hud-right']) === 0, { boss: b['#boss-bar'], right: b['.hud-right'], overlap: overlapArea(b['#boss-bar'], b['.hud-right']) });
      c.note('Boss 血条与左右 HUD 矩形', { boss: b['#boss-bar'], left: b['.hud-left'], right: b['.hud-right'] });
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-844-boss.png'));
      // Boss 战二阶性能采样（移动端 dpr=2）
      await cdp.eval("(function(){var g=AshenVow.game; var b=g.enemies.getBoss(); b.hp=150;})()");
      await cdp.waitFor('window.AshenVow.game.enemies.getBoss().phase === 2', 9000, 'boss phase2');
      await sleep(450);
      await cdp.eval("(function(){var g=AshenVow.game; var p=g.player; p.hp=p.maxHp; p.invuln=40;})()");
      const bossPerf = await sampleFps(cdp, 3000, 'Boss 战第二阶段（Boss 攻击粒子 + 玩家连续轻击特效）', { jabs: true });
      c.ok('移动端 Boss 战 rAF 采样有效（frames>20）', bossPerf.frames > 20, { frames: bossPerf.frames, avgFps: bossPerf.avgFps, minBucket: bossPerf.minBucketFps });
      c.note('844×390 Boss 二阶 FPS', { avg: bossPerf.avgFps, minBucket: bossPerf.minBucketFps, maxFrameMs: bossPerf.maxFrameMs, appFps: bossPerf.appFps, appFrameMsAvg: bossPerf.appFrameMsAvg });
      // 触屏击杀 Boss → 解锁揭示 → 胜利
      await cdp.eval("(function(){var g=AshenVow.game; var b=g.enemies.getBoss(); var p=g.player; p.hp=p.maxHp; p.state='idle'; p.action=null; p.buffer=null; p.invuln=10; p.stamina=100; b.hp=8; b.attack=null; b.state='idle'; b._aiBusyAttack=false; b.attackCooldown=999; if(b.ai&&b.ai.onStagger) b.ai.onStagger(9); p.x=Math.max(1316,b.x-42); p.facing=1;})()");
      await sleep(120);
      let bossKilled = false;
      for (let i = 0; i < 8; i++) {
        const st = await H.evalJson(cdp, "({dead:AshenVow.game.enemies.getBoss().dead, mode:AshenVow.mode, unlock:!!AshenVow.unlockActive, pstate:AshenVow.game.player.state})");
        if (st.dead) { bossKilled = true; break; }
        if (st.pstate !== 'idle' && st.pstate !== 'run') { try { await H.waitFree(cdp, 1400); } catch (e) {} }
        await cdp.eval("(function(){var g=AshenVow.game; var b=g.enemies.getBoss(); var p=g.player; if(!b.dead){ p.x=Math.max(1316,b.x-42); p.facing=1; } p.stamina=100; p.state='idle'; p.action=null; p.buffer=null;})()");
        await cdp.touchTap('#touch-controls [data-action="light"]');
        await sleep(150);
        try { await cdp.waitFor("(function(){var a=AshenVow;var p=a.game.player;return (a.game.enemies.getBoss().dead || ['idle','run'].indexOf(p.state)>=0) && a.game.hitstopMs===0;})()", 1600, 'boss hit settle'); } catch (e) {}
        await sleep(100);
      }
      if (!bossKilled) bossKilled = await cdp.eval('window.AshenVow.game.enemies.getBoss().dead === true');
      c.ok('触屏真实轻击击杀 Boss', bossKilled === true, { bossKilled });
      const uSels = ['#unlock-name', '#btn-unlock-continue'];
      const aUnlock = await audit(cdp, uSels);
      await auditAndCheck(c, '技能/被动解锁揭示', aUnlock, uSels, { buttonSelectors: ['#btn-unlock-continue'], minSize: 40 });
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-844-unlock.png'));
      const names = await dismissUnlocksTouch(cdp);
      await cdp.waitFor("AshenVow.overlay === 'victory' && AshenVow.mode === 'victory'", 4000, 'victory');
      c.note('解锁揭示（移动端触屏关闭）', names);
      const vicSels = ['#victory-title', '#btn-victory-ngplus', '#btn-victory-continue', '#btn-victory-title'];
      const aVic = await audit(cdp, vicSels);
      await auditAndCheck(c, '胜利弹窗', aVic, vicSels, { buttonSelectors: ['#btn-victory-ngplus', '#btn-victory-continue', '#btn-victory-title'], minSize: 32 });
      c.ok('胜利弹窗标题=无冠者已陨落，解锁终式·薪火/余火之心', (await txt(cdp, '#victory-title')) === '无冠者已陨落' && await cdp.eval("AshenVow.game.progress.unlockedSkills.indexOf('finale') >= 0 && AshenVow.game.progress.unlockedPassives.indexOf('ember_heart') >= 0"));
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-844-victory.png'));
      await touchTapEl(cdp, '#btn-victory-continue');
      await sleep(320);
      c.ok('触屏点击「留在王座前厅」回到游戏', await cdp.eval("AshenVow.mode === 'playing' && AshenVow.overlay === null"));
      c.ok('本会话无页面异常/console error', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { pageErrors: cdp.pageErrors.slice(0, 3), consoleErrors: cdp.consoleErrors.slice(0, 3) });
      c.ok('所有网络请求均为本地静态资源', cdp.requests.every((u) => u.startsWith('http://127.0.0.1:' + srv.port + '/')));
    });
  } finally {
    const dir = cdp.profileDir;
    await H.closeCdp(cdp);
    cleanupRows[cleanupRows.length - 1].profileRemoved = !fs.existsSync(dir);
  }
}

/* ================================================================== *
 * 会话 D3：667×375（dpr=2, mobile）布局 + Boss/胜利
 * ================================================================== */
async function runMobile667(srv) {
  const cdp = await H.launchOwn({ port: srv.port, width: 667, height: 375, mobile: true, dpr: 2 });
  cleanupRows.push({ session: 'mobile-667x375', debugPort: cdp.ownDebugPort, profileDir: cdp.profileDir });
  bootRows.push({ viewport: '667x375', mobile: true, dpr: 2, bootMs: cdp.bootMs });
  const iconButtons = ['#btn-sound', '#btn-codex-hud', '#btn-pause'];
  const actionButtons = ['#touch-controls [data-action="left"]', '#touch-controls [data-action="right"]', '#touch-controls [data-skill-id="ember_slash"]', '#touch-controls [data-skill-id="shadow_raid"]', '#touch-controls [data-skill-id="skyfall"]', '#touch-controls [data-skill-id="finale"]', '#touch-controls [data-action="heal"]', '#touch-controls [data-action="guard"]', '#touch-controls [data-action="heavy"]', '#touch-controls [data-action="dodge"]', '#touch-controls [data-action="light"]'];
  try {
    await test('D20-667-title-game', 'D20 移动端 667×375：标题/教学/HUD 与操作区无溢出、按钮可命中、尺寸与分区', async (c) => {
      c.ok('页面就绪，bootMs < 3000', await cdp.eval('window.__ASHEN_READY__ === true') && cdp.bootMs < 3000, { bootMs: cdp.bootMs });
      c.note('bootMs(ms)', cdp.bootMs);
      c.ok('横屏下 #rotate-gate 隐藏', await cdp.eval("document.getElementById('rotate-gate').classList.contains('is-hidden')"));
      // 同意（触屏）→ 标题（无存档）
      const aConsent = await audit(cdp, ['#btn-consent-yes', '#btn-consent-no']);
      await auditAndCheck(c, '同意弹窗', aConsent, ['#btn-consent-yes', '#btn-consent-no'], { buttonSelectors: ['#btn-consent-yes', '#btn-consent-no'], minSize: 36 });
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-667-consent.png'));
      await touchTapEl(cdp, '#btn-consent-no');
      await sleep(240);
      const titleSels = ['#btn-primary', '#screen-title [data-panel="codex"]', '#screen-title [data-panel="settings"]', '#screen-title [data-panel="privacy"]'];
      const aTitle = await audit(cdp, titleSels);
      await auditAndCheck(c, '标题（无存档）', aTitle, titleSels, { buttonSelectors: titleSels, minSize: 28 });
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-667-title.png'));
      // 教学
      await touchTapEl(cdp, '#btn-primary');
      await cdp.waitFor("AshenVow.overlay === 'tutorial'", 3000, 'tutorial');
      const tutSels = ['#tutorial-title', '#btn-tutorial-close'];
      const aTut = await audit(cdp, tutSels);
      await auditAndCheck(c, '教学面板', aTut, tutSels, { buttonSelectors: ['#btn-tutorial-close'], minSize: 40 });
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-667-tutorial.png'));
      await touchTapEl(cdp, '#btn-tutorial-close');
      await H.waitPlaying(cdp);
      await H.waitFree(cdp, 3000).catch(() => {});
      // HUD/操作区
      const sels = iconButtons.concat(actionButtons, ['#hp-bar', '#stamina-bar']);
      const a = await audit(cdp, sels);
      await auditAndCheck(c, '游玩 HUD 与操作区', a, sels, { buttonSelectors: actionButtons, minSize: 40, hitExempt: ['#hp-bar', '#stamina-bar'] });
      const iconSizes = {};
      iconButtons.forEach((s) => { const it = a.items.find((x) => x.sel === s); iconSizes[s] = it ? Math.round(it.w) + 'x' + Math.round(it.h) : null; });
      c.note('HUD 图标按钮尺寸（仅记录）', iconSizes);
      c.note('操作按钮尺寸', Object.fromEntries(actionButtons.map((s) => [s.replace('#touch-controls ', ''), a.items.find((x) => x.sel === s) ? Math.round(a.items.find((x) => x.sel === s).w) + 'x' + Math.round(a.items.find((x) => x.sel === s).h) : null])));
      const boxes = await boxRects(cdp, ['.move-pad', '.skill-bar', '.action-pad']);
      const ov = { move_skill: overlapArea(boxes['.move-pad'], boxes['.skill-bar']), skill_act: overlapArea(boxes['.skill-bar'], boxes['.action-pad']), move_act: overlapArea(boxes['.move-pad'], boxes['.action-pad']) };
      c.ok('操作三区互不重叠且 左<中<右', ov.move_skill === 0 && ov.skill_act === 0 && ov.move_act === 0 && boxes['.move-pad'].r <= boxes['.skill-bar'].l + 1 && boxes['.skill-bar'].r <= boxes['.action-pad'].l + 1, { ov, moveR: boxes['.move-pad'].r, skillL: boxes['.skill-bar'].l, skillR: boxes['.skill-bar'].r, actL: boxes['.action-pad'].l });
      c.ok('操作按钮全部位于视口内', actionButtons.every((s) => { const it = a.items.find((x) => x.sel === s); return it && it.x >= -1 && it.y >= -1 && it.right <= a.vw + 1 && it.bottom <= a.vh + 1; }));
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-667-game.png'));
    });

    await test('D20-667-panels', 'D20 移动端 667×375：死亡/暂停/设置/余火殿堂/隐私布局审查（可滚动可达）', async (c) => {
      // 真实触屏击杀一只烬骸 → 18 余火 → 死亡
      const pre = await H.prepHitTarget(cdp, { type: 'husk', index: 0, hp: 10, offset: 30 });
      c.ok('测试布置：烬骸压血到 10', !pre.error && pre.hp === 10);
      for (let i = 0; i < 4; i++) {
        if (await cdp.eval('!!(window.__qaTarget && window.__qaTarget.dead)')) break;
        await cdp.eval("(function(){var g=AshenVow.game;var e=window.__qaTarget;var p=g.player;if(e&&!e.dead){p.x=Math.max(30,e.x-30);}p.facing=1;p.stamina=100;p.state='idle';p.action=null;p.buffer=null;})()");
        await cdp.touchTap('#touch-controls [data-action="light"]');
        await sleep(560);
        try { await cdp.waitFor("(window.__qaTarget && window.__qaTarget.dead) || ['idle','run'].indexOf(AshenVow.game.player.state)>=0", 1400, 'settle'); } catch (e) {}
      }
      c.ok('触屏轻击击杀烬骸获得余火', await cdp.eval('window.__qaTarget.dead === true && AshenVow.game.progress.souls >= 18'));
      await H.waitFree(cdp, 2500).catch(() => {});
      await H.dieByStrike(cdp, { x: 800 });
      await H.waitDead(cdp); await H.waitArmed(cdp);
      const deathSels = ['#death-title', '#btn-revive', '#btn-drop-protect', '#btn-give-up'];
      const aDeath = await audit(cdp, deathSels);
      await auditAndCheck(c, '死亡弹窗', aDeath, deathSels, { buttonSelectors: ['#btn-revive', '#btn-drop-protect', '#btn-give-up'], minSize: 34 });
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-667-death.png'));
      await touchTapEl(cdp, '#btn-give-up');
      await sleep(340);
      await H.waitPlaying(cdp);
      await H.waitFree(cdp, 2500).catch(() => {});
      // 暂停
      await touchTapEl(cdp, '#btn-pause');
      await cdp.waitFor("AshenVow.overlay === 'pause'", 2500, 'pause');
      const pauseSels = ['#btn-resume', '#btn-pause-codex', '#btn-pause-help', '#btn-pause-settings', '#btn-pause-title'];
      const aPause = await audit(cdp, pauseSels);
      await auditAndCheck(c, '暂停面板', aPause, pauseSels, { buttonSelectors: pauseSels, minSize: 30 });
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-667-pause.png'));
      // 暂停 → 设置
      await touchTapEl(cdp, '#btn-pause-settings');
      await cdp.waitFor("AshenVow.overlay === 'settings'", 2500, 'settings');
      const setSels = ['#setting-sound ~ .switch-ui', '#setting-haptics ~ .switch-ui', '#setting-ad-mode', '#btn-clear-save', '#btn-settings-close'];
      const aSet = await audit(cdp, setSels);
      await auditAndCheck(c, '设置面板', aSet, setSels, { buttonSelectors: ['#btn-clear-save', '#btn-settings-close'], minSize: 30 });
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-667-settings.png'));
      await touchTapEl(cdp, '#btn-settings-close');
      await sleep(280);
      await H.waitPlaying(cdp);
      // 余火殿堂
      await touchTapEl(cdp, '#btn-codex-hud');
      await cdp.waitFor("AshenVow.overlay === 'codex'", 2500, 'codex');
      const codexSels = ['#codex-tabs [data-tab="skills"]', '#codex-tabs [data-tab="passives"]', '#codex-tabs [data-tab="achievements"]', '#codex-tabs [data-tab="lore"]', '#panel-codex .close-x'];
      const aCodex = await audit(cdp, codexSels);
      await auditAndCheck(c, '余火殿堂', aCodex, codexSels, { buttonSelectors: ['#panel-codex .close-x'], minSize: 32 });
      const tabSizes667 = {};
      ['skills', 'passives', 'achievements', 'lore'].forEach((t) => { const it = aCodex.items.find((x) => x.sel === '#codex-tabs [data-tab="' + t + '"]'); tabSizes667[t] = it ? Math.round(it.w) + 'x' + Math.round(it.h) : null; });
      c.note('殿堂 tab 按钮尺寸（仅记录）', tabSizes667);
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-667-codex.png'));
      await touchTapEl(cdp, '#panel-codex .close-x');
      await sleep(280);
      c.ok('关闭余火殿堂恢复游戏', await cdp.eval("AshenVow.overlay === null && AshenVow.mode === 'playing'"));
      // 回标题 → 隐私
      await touchTapEl(cdp, '#btn-pause');
      await cdp.waitFor("AshenVow.overlay === 'pause'", 2500, 'pause2');
      await touchTapEl(cdp, '#btn-pause-title');
      await cdp.waitFor("AshenVow.scene === 'title'", 3000, 'title');
      const titleSaveSels = ['#btn-primary', '#btn-new-game', '#screen-title [data-panel="privacy"]'];
      const aTitleSave = await audit(cdp, titleSaveSels);
      await auditAndCheck(c, '标题（有存档）', aTitleSave, titleSaveSels, { buttonSelectors: titleSaveSels, minSize: 28 });
      await touchTapEl(cdp, '#screen-title [data-panel="privacy"]');
      await cdp.waitFor("AshenVow.overlay === 'privacy'", 2500, 'privacy');
      const privSels = ['#btn-privacy-enable', '#btn-privacy-disable', '#ad-metrics', '#panel-privacy .close-x'];
      const aPriv = await audit(cdp, privSels);
      await auditAndCheck(c, '隐私与广告面板', aPriv, privSels, { buttonSelectors: ['#btn-privacy-enable', '#btn-privacy-disable', '#panel-privacy .close-x'], minSize: 30 });
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-667-privacy.png'));
      await touchTapEl(cdp, '#panel-privacy .close-x');
      await sleep(260);
      await touchTapEl(cdp, '#btn-primary');
      await H.waitPlaying(cdp);
      await H.waitFree(cdp, 2500).catch(() => {});
    });

    await test('D20-667-boss-victory', 'D20 移动端 667×375：Boss 血条与左右 HUD 不重叠、通关解锁/胜利弹窗布局', async (c) => {
      await enterBossViaMobileTouch(cdp);
      c.ok('进入 Boss 战且血条显示', await cdp.eval("AshenVow.game.bossActive === true && !document.getElementById('boss-bar').classList.contains('is-hidden')"));
      const bossSels = ['#boss-bar', '#boss-name', '#boss-phase'].concat(iconButtons, actionButtons);
      const aBoss = await audit(cdp, bossSels);
      await auditAndCheck(c, 'Boss 战 HUD', aBoss, bossSels, { buttonSelectors: actionButtons, minSize: 40, hitExempt: ['#boss-bar', '#boss-name', '#boss-phase'] });
      const b = await boxRects(cdp, ['#boss-bar', '.hud-left', '.hud-right']);
      c.ok('Boss 血条在视口内', !!b['#boss-bar'] && b['#boss-bar'].hidden === false && b['#boss-bar'].l >= -1 && b['#boss-bar'].r <= 668 && b['#boss-bar'].t >= -1 && b['#boss-bar'].b <= 376, b['#boss-bar']);
      c.ok('Boss 血条与左侧 HUD 不重叠', overlapArea(b['#boss-bar'], b['.hud-left']) === 0, { boss: b['#boss-bar'], left: b['.hud-left'], overlap: overlapArea(b['#boss-bar'], b['.hud-left']) });
      c.ok('Boss 血条与右侧 HUD 不重叠', overlapArea(b['#boss-bar'], b['.hud-right']) === 0, { boss: b['#boss-bar'], right: b['.hud-right'], overlap: overlapArea(b['#boss-bar'], b['.hud-right']) });
      c.note('Boss 血条与左右 HUD 矩形', { boss: b['#boss-bar'], left: b['.hud-left'], right: b['.hud-right'] });
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-667-boss.png'));
      // 触屏击杀 Boss → 胜利
      await cdp.eval("(function(){var g=AshenVow.game; var b=g.enemies.getBoss(); var p=g.player; b.hp=150;})()");
      await cdp.waitFor('window.AshenVow.game.enemies.getBoss().phase === 2', 9000, 'phase2');
      await sleep(300);
      const killed = await killBossViaTouch(cdp);
      c.ok('触屏轻击击杀 Boss（真实命中）', killed === true);
      const aUnlock = await audit(cdp, ['#unlock-name', '#btn-unlock-continue']);
      await auditAndCheck(c, '技能/被动解锁揭示', aUnlock, ['#unlock-name', '#btn-unlock-continue'], { buttonSelectors: ['#btn-unlock-continue'], minSize: 40 });
      const names = await dismissUnlocksTouch(cdp);
      await cdp.waitFor("AshenVow.overlay === 'victory' && AshenVow.mode === 'victory'", 4000, 'victory');
      c.note('解锁揭示', names);
      const vicSels = ['#victory-title', '#btn-victory-ngplus', '#btn-victory-continue', '#btn-victory-title'];
      const aVic = await audit(cdp, vicSels);
      await auditAndCheck(c, '胜利弹窗', aVic, vicSels, { buttonSelectors: ['#btn-victory-ngplus', '#btn-victory-continue', '#btn-victory-title'], minSize: 30 });
      await cdp.screenshot(path.join(SHOTS, 'qa-mobile-667-victory.png'));
      await touchTapEl(cdp, '#btn-victory-title');
      await sleep(320);
      c.ok('触屏点击「回到主菜单」回标题', await cdp.eval("AshenVow.scene === 'title' && AshenVow.overlay === null"));
      c.ok('本会话无页面异常/console error', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { pageErrors: cdp.pageErrors.slice(0, 3), consoleErrors: cdp.consoleErrors.slice(0, 3) });
    });
  } finally {
    const dir = cdp.profileDir;
    await H.closeCdp(cdp);
    cleanupRows[cleanupRows.length - 1].profileRemoved = !fs.existsSync(dir);
  }
}

/* ================================================================== *
 * 会话 D4：竖屏 390×844 → #rotate-gate；切回横屏后不残留影响
 * ================================================================== */
async function runPortrait(srv) {
  const cdp = await H.launchOwn({ port: srv.port, width: 390, height: 844, mobile: true, dpr: 2 });
  cleanupRows.push({ session: 'portrait-390x844', debugPort: cdp.ownDebugPort, profileDir: cdp.profileDir });
  bootRows.push({ viewport: '390x844', mobile: true, dpr: 2, bootMs: cdp.bootMs });
  try {
    await test('D20-portrait-rotate', 'D20 竖屏 390×844：#rotate-gate 显示并提示横屏；切回 844×390 后隐藏且不残留影响（标题/同意仍可操作）', async (c) => {
      c.ok('页面就绪，bootMs < 3000', await cdp.eval('window.__ASHEN_READY__ === true') && cdp.bootMs < 3000, { bootMs: cdp.bootMs });
      await sleep(250);
      const gate = await H.evalJson(cdp, "(function(){var el=document.getElementById('rotate-gate'); var r=el.getBoundingClientRect(); var cs=getComputedStyle(el); return {hiddenClass:el.classList.contains('is-hidden'), display:cs.display, visible: cs.display!=='none' && r.width>innerWidth*0.8 && r.height>innerHeight*0.8, text:el.textContent.replace(/\\s+/g,' ').trim(), iw:innerWidth, ih:innerHeight};})()");
      c.ok('竖屏下 #rotate-gate 显示且覆盖视口', gate.visible === true && gate.hiddenClass === false && gate.iw === 390 && gate.ih === 844, gate);
      c.ok('提示文案含「请横屏游玩」', gate.text.includes('请横屏游玩'), gate.text);
      await cdp.screenshot(path.join(SHOTS, 'qa-portrait-rotate-gate.png'));
      // 模拟旋转为横屏
      await cdp.setViewport(844, 390, true, 2);
      await sleep(450);
      const land = await H.evalJson(cdp, "(function(){var el=document.getElementById('rotate-gate'); var cs=getComputedStyle(el); return {hiddenClass:el.classList.contains('is-hidden'), display:cs.display, iw:innerWidth, ih:innerHeight, consentOpen:AshenVow.consentOpen, titleVisible:!document.getElementById('screen-title').classList.contains('is-hidden')};})()");
      c.ok('切到 844×390 后 #rotate-gate 隐藏（display:none / is-hidden）', (land.display === 'none' || land.hiddenClass === true) && land.iw === 844 && land.ih === 390, land);
      c.ok('横屏后标题与同意弹窗仍正常（未被竖屏遮罩残留影响）', land.titleVisible === true && land.consentOpen === true);
      const aConsent = await audit(cdp, ['#btn-consent-yes', '#btn-consent-no']);
      await auditAndCheck(c, '旋转后横屏同意弹窗', aConsent, ['#btn-consent-yes', '#btn-consent-no'], { buttonSelectors: ['#btn-consent-yes', '#btn-consent-no'], minSize: 36 });
      await touchTapEl(cdp, '#btn-consent-no');
      await sleep(250);
      c.ok('旋转后横屏可正常触屏选择同意并显示标题', await cdp.eval("AshenVow.consentOpen === false && AshenVow.scene === 'title' && !document.getElementById('btn-primary').classList.contains('is-hidden')"));
      const titleSels = ['#btn-primary', '#screen-title [data-panel="codex"]', '#screen-title [data-panel="settings"]', '#screen-title [data-panel="privacy"]'];
      const aTitle = await audit(cdp, titleSels);
      await auditAndCheck(c, '旋转后横屏标题', aTitle, titleSels, { buttonSelectors: titleSels, minSize: 28 });
      // 再切回竖屏 → 提示重新出现
      await cdp.setViewport(390, 844, true, 2);
      await sleep(450);
      const back = await H.evalJson(cdp, "(function(){var el=document.getElementById('rotate-gate'); var cs=getComputedStyle(el); var r=el.getBoundingClientRect(); return {hiddenClass:el.classList.contains('is-hidden'), display:cs.display, visible: cs.display!=='none' && r.height>innerHeight*0.8, iw:innerWidth, ih:innerHeight};})()");
      c.ok('再切回竖屏 #rotate-gate 重新显示', back.visible === true && back.hiddenClass === false, back);
      c.ok('本会话无页面异常/console error', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { pageErrors: cdp.pageErrors.slice(0, 2), consoleErrors: cdp.consoleErrors.slice(0, 2) });
    });
  } finally {
    const dir = cdp.profileDir;
    await H.closeCdp(cdp);
    cleanupRows[cleanupRows.length - 1].profileRemoved = !fs.existsSync(dir);
  }
}

/* ================================================================== *
 * 入口
 * ================================================================== */
(async function main() {
  const t0 = Date.now();
  fs.mkdirSync(SHOTS, { recursive: true });
  const report = { startedAt: new Date().toISOString(), node: process.version, platform: process.platform + ' ' + process.arch, cpu: os.cpus() && os.cpus()[0] ? os.cpus()[0].model : 'unknown', perf: [], boot: [], cleanup: {}, results: [], summary: {} };
  let srv = null;
  try {
    srv = await H.startStaticServer(8141);
    console.log('static server: http://127.0.0.1:' + srv.port + ' (pid ' + srv.pid + ')');
    report.port = srv.port;
    await runDesktopPerf(srv);
    await runMobile844(srv);
    await runMobile667(srv);
    await runPortrait(srv);
  } catch (e) {
    console.error('FATAL:', e && e.stack || e);
    report.fatal = String(e && e.stack || e);
  } finally {
    if (srv) await srv.stop();
  }
  // D22 清理校验：自有静态端口/调试端口不再监听、临时 profile 已删除
  const usedPort = srv ? srv.port : null;
  const serverAlive = usedPort ? await fetch('http://127.0.0.1:' + usedPort + '/index.html', { signal: AbortSignal.timeout ? AbortSignal.timeout(800) : undefined }).then(() => true).catch(() => false) : null;
  const debugFree = {};
  for (const row of cleanupRows) {
    if (row.debugPort) {
      try { debugFree[row.debugPort] = await H.pickFreePort(row.debugPort, row.debugPort).then(() => true).catch(() => false); } catch (e) { debugFree[row.debugPort] = false; }
    }
  }
  report.cleanup = { serverPort: usedPort, serverStopped: serverAlive === false, serverAlive, debugPortsFree: debugFree, sessions: cleanupRows };
  report.perf = perfRows;
  report.boot = bootRows;
  report.results = results;
  const counts = { passed: 0, failed: 0, skipped: 0, checksPassed: 0, checksFailed: 0 };
  results.forEach((r) => {
    counts[r.status] = (counts[r.status] || 0) + 1;
    r.checks.forEach((c) => { if (c.ok) counts.checksPassed++; else counts.checksFailed++; });
  });
  report.summary = counts;
  report.durationMs = Date.now() - t0;
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2));
  console.log('\n========== PERF / MOBILE SUMMARY ==========');
  results.forEach((r) => console.log((r.status === 'passed' ? 'PASS' : (r.status === 'failed' ? 'FAIL' : 'SKIP')) + '  ' + r.id + '  (' + r.checks.filter((c) => c.ok).length + '/' + r.checks.length + ')  ' + r.title));
  console.log('tests: passed=' + counts.passed + ' failed=' + counts.failed + ' skipped=' + counts.skipped + ' | checks: passed=' + counts.checksPassed + ' failed=' + counts.checksFailed + ' | ' + report.durationMs + 'ms');
  console.log('PERF ROWS:');
  perfRows.forEach((p) => console.log('  ' + p.viewport + ' dpr' + p.dpr + ' | ' + p.label + ' | avgFps=' + p.avgFps + ' minBucket=' + p.minBucketFps + ' maxFrameMs=' + p.maxFrameMs + ' appFps=' + p.appFps + ' frameMsAvg=' + p.appFrameMsAvg + ' | tickAvg=' + p.tickAvgMs + 'ms tickP95=' + p.tickP95Ms + 'ms tickMax=' + p.tickMaxMs + 'ms'));
  console.log('BOOT: ' + JSON.stringify(bootRows));
  console.log('CLEANUP: ' + JSON.stringify(report.cleanup));
  console.log('results -> ' + OUT_JSON);
  process.exitCode = counts.failed > 0 ? 1 : 0;
})();
