/*
 * QA Bot（07-qa）自用测试辅助：自有端口静态服务器、Chrome 启停封装、状态读取与常用等待。
 * 只读复用 tests/e2e/harness.js 的 launch()（不修改它），测试期间使用 8140–8149 / 9480–9499 端口段，
 * 不触碰 lead 的 8137 或其它 Bot 的进程。
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SHOTS = path.join(ROOT, 'tests', 'qa', 'shots');
const harness = require('../e2e/harness');
const { sleep } = harness;

function portFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, '127.0.0.1');
  });
}

async function pickFreePort(start, end) {
  for (let p = start; p <= end; p++) {
    if (await portFree(p)) return p;
  }
  throw new Error('没有空闲端口: ' + start + '-' + end);
}

async function waitHttp(url, timeoutMs) {
  const t0 = Date.now();
  let lastErr = null;
  while (Date.now() - t0 < (timeoutMs || 5000)) {
    try {
      const res = await fetch(url);
      await res.arrayBuffer();
      if (res.ok) return true;
      lastErr = new Error('HTTP ' + res.status);
    } catch (e) { lastErr = e; }
    await sleep(120);
  }
  throw new Error('静态服务器未就绪: ' + url + ' (' + (lastErr && lastErr.message) + ')');
}

/* 启动本 Bot 自己的静态服务器（python3 -m http.server，仅 127.0.0.1） */
async function startStaticServer(portStart) {
  const start = portStart || 8140;
  const port = await pickFreePort(start, start + 9);
  const proc = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '-d', ROOT], { stdio: 'ignore' });
  proc.on('exit', () => {});
  await waitHttp('http://127.0.0.1:' + port + '/index.html', 6000);
  const srv = {
    port,
    proc,
    pid: proc.pid,
    async stop() {
      try { proc.kill('SIGKILL'); } catch (e) { /* ignore */ }
      await sleep(180);
    }
  };
  return srv;
}

/* 启动 Chrome（通过 harness.launch），用自有 debug 端口；profile 由 harness 创建并在 cleanup 中删除 */
async function launchOwn(opts) {
  opts = opts || {};
  const port = opts.port || 8140;
  const debugPort = opts.debugPort || await pickFreePort(9480, 9499);
  const cdp = await harness.launch({
    width: opts.width || 1280,
    height: opts.height || 720,
    mobile: !!opts.mobile,
    dpr: opts.dpr || 1,
    port,
    debugPort,
    urlPath: opts.urlPath || '/index.html',
    shotsDir: opts.shotsDir || SHOTS,
    clearStorage: opts.clearStorage === true, // 新 profile 天然空存储；false = 只导航一次，避免首次导航被打断产生假错误
    settleMs: opts.settleMs === undefined ? 420 : opts.settleMs
  });
  cdp.ownDebugPort = debugPort;
  cdp.ownPort = port;
  cdp.bootMs = cdp.bootMs;
  return cdp;
}

async function closeCdp(cdp) {
  if (!cdp) return;
  try { cdp.close(); } catch (e) { /* ignore */ }
  try { cdp.cleanup(); } catch (e) { /* ignore */ }
  await sleep(220);
  // 兜底清理：Chrome 被 SIGKILL 后可能尚未退出就写回 profile 目录，重试删除临时用户目录
  if (cdp.profileDir) {
    for (let i = 0; i < 6; i++) {
      try { if (!fs.existsSync(cdp.profileDir)) break; fs.rmSync(cdp.profileDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
      await sleep(160);
    }
  }
}

async function evalJson(cdp, expr) {
  const raw = await cdp.eval('JSON.stringify(' + expr + ')');
  return JSON.parse(raw);
}

function state(cdp) { return evalJson(cdp, 'window.AshenVow.getDebugState()'); }
function snap(cdp) { return evalJson(cdp, 'window.AshenVow.game.getSnapshot()'); }
function saveLocal(cdp) {
  return evalJson(cdp, "(function(){try{return JSON.parse(localStorage.getItem('ashen_vow_save_v1')||'null');}catch(e){return null;}})()");
}
function analyticsSummary(cdp) { return evalJson(cdp, 'window.AshenVow.analytics.summary()'); }
function analyticsEventNames(cdp) {
  return evalJson(cdp, 'window.AshenVow.analytics.data.events.map(function(e){return e.name;})');
}
function textOf(cdp, sel) {
  return cdp.eval("(function(){var el=document.querySelector(" + JSON.stringify(sel) + ");return el?el.textContent:null;})()");
}
function visibleOf(cdp, sel) {
  return cdp.eval("(function(){var el=document.querySelector(" + JSON.stringify(sel) + ");if(!el)return false;var r=el.getBoundingClientRect();var cs=getComputedStyle(el);return cs.display!=='none'&&cs.visibility!=='hidden'&&r.width>0.5&&r.height>0.5&&!el.classList.contains('is-hidden');})()");
}

async function reload(cdp, opts) {
  opts = opts || {};
  if (opts.clearStorage) await cdp.eval('try{localStorage.clear()}catch(e){}');
  await cdp.eval('try{window.__ASHEN_READY__=false;}catch(e){}');
  if (!opts.keepErrors) { cdp.pageErrors.length = 0; cdp.consoleErrors.length = 0; }
  if (opts.keepRequests === false) cdp.requests.length = 0;
  const t0 = Date.now();
  await cdp.send('Page.navigate', { url: 'http://127.0.0.1:' + cdp.ownPort + (opts.urlPath || '/index.html') });
  await cdp.waitFor('window.__ASHEN_READY__ === true && !!window.AshenVow', 15000, 'page reload ready');
  const ms = Date.now() - t0;
  await sleep(opts.settleMs === undefined ? 320 : opts.settleMs);
  return ms;
}

async function waitPlaying(cdp, timeout) {
  await cdp.waitFor("window.AshenVow.mode === 'playing' && !window.AshenVow.overlay && window.AshenVow.game.state === 'playing'", timeout || 5000, 'mode=playing');
}

async function waitFree(cdp, timeout) {
  await cdp.waitFor("window.AshenVow.mode === 'playing' && !window.AshenVow.overlay && ['idle','run'].indexOf(window.AshenVow.game.player.state) >= 0 && !window.AshenVow.game.slowmo && window.AshenVow.game.hitstopMs === 0", timeout || 4000, 'player free');
}

/* 首次同意弹窗 → 开始新旅程（如出现教学）→ 可操作状态 */
async function enterGame(cdp, consent) {
  const st = await state(cdp);
  if (st.consentOpen) {
    await cdp.mouseClick(consent === 'granted' ? '#btn-consent-yes' : '#btn-consent-no');
    await sleep(180);
  }
  await cdp.mouseClick('#btn-primary');
  await sleep(220);
  const ov = await cdp.eval('window.AshenVow.overlay');
  if (ov === 'tutorial') {
    await cdp.mouseClick('#btn-tutorial-close');
    await sleep(220);
  }
  await waitPlaying(cdp);
  await sleep(120);
}

/* 点击所有排队中的解锁卡片，直到回到 playing/victory/dead；返回已展示的解锁名 */
async function dismissUnlocks(cdp, max) {
  const names = [];
  max = max || 8;
  for (let i = 0; i < max; i++) {
    const active = await cdp.eval('!!window.AshenVow.unlockActive');
    if (!active) break;
    const name = await textOf(cdp, '#unlock-name');
    names.push(name);
    await cdp.mouseClick('#btn-unlock-continue');
    await sleep(320);
  }
  return names;
}

/* 通过设置面板 #setting-ad-mode 的真实 change 处理器切换本地 Mock 广告模式 */
async function setAdModeViaUi(cdp, mode) {
  return evalJson(cdp, "(function(){var sel=document.getElementById('setting-ad-mode');sel.value=" + JSON.stringify(mode) + ";sel.dispatchEvent(new Event('change',{bubbles:true}));var a=window.AshenVow;return {saved:a.save.settings.adSimMode,service:a.adService&&a.adService.getMode?a.adService.getMode():null};})()");
}

/* 回拨广告冷却：同时写 save.ads.lastRequestAt（与 game.ads 为同一对象） */
async function backdateCooldown(cdp, ms) {
  return evalJson(cdp, "(function(){var a=window.AshenVow;var t=Date.now()-" + Number(ms || 181000) + ";a.save.ads.lastRequestAt=t;if(a.game&&a.game.ads)a.game.ads.lastRequestAt=t;return {lastRequestAt:a.save.ads.lastRequestAt, gameAds:a.game.ads.lastRequestAt};})()");
}

/* 准备一个可被真实轻击击杀的敌人：站位到其左侧、压血、停手（仅测试布置，不改奖励/完成状态） */
async function prepHitTarget(cdp, opts) {
  opts = opts || {};
  const type = opts.type || 'husk';
  const index = opts.index || 0;
  const hp = opts.hp === undefined ? 10 : opts.hp;
  const offset = opts.offset === undefined ? 32 : opts.offset;
  return evalJson(cdp, `(function(){
    var g=window.AshenVow.game;
    var list=g.enemies.list.filter(function(e){return e.type===${JSON.stringify(type)} && !e.dead;});
    var e=list[${index}] || list[0];
    if(!e) return {error:'no enemy', type:${JSON.stringify(type)}};
    window.__qaTarget=e;
    // 受控命中测试：让全部非 Boss 敌人停手并清掉场上残余投射物，避免测试期间被第三方干扰（不改奖励/完成状态）
    g.enemies.list.forEach(function(en){ if(!en.isBoss && !en.dead){ en.attackCooldown=999; en.alertCooldown=999; en.aggro=false; en.state='idle'; en.attack=null; en.stateTime=0; } });
    g.projectiles=[];
    e.hp=${Number(hp)};
    var p=g.player;
    p.x=Math.max(30, e.x-${Number(offset)}); p.facing=1; p.state='idle'; p.action=null; p.buffer=null; p.chainNext=null; p.chainTimer=0;
    p.invuln=0; p.hurtInvuln=0;
    return {uid:e.uid, type:e.type, x:e.x, hp:e.hp, maxHp:e.maxHp, px:p.x, dead:e.dead};
  })()`);
}

async function repositionForHit(cdp) {
  await cdp.eval(`(function(){
    var g=window.AshenVow.game; var e=window.__qaTarget; var p=g.player;
    if(e && !e.dead){ p.x=Math.max(30, e.x-32); }
    p.facing=1;
    if(p.state!=='dead'){ p.state='idle'; p.action=null; p.buffer=null; p.chainNext=null; p.chainTimer=0; }
  })()`);
}

/* 真实按 J 击杀目标：每次按前重新贴近（敌人会被击退），每次只按一下并等待出手结束 */
async function killTargetWithLight(cdp, opts) {
  opts = opts || {};
  const maxTries = opts.maxTries || 7;
  let dead = false;
  for (let i = 0; i < maxTries; i++) {
    const info = await evalJson(cdp, "({dead:!!(window.__qaTarget&&window.__qaTarget.dead), hp:window.__qaTarget?window.__qaTarget.hp:null, mode:window.AshenVow.mode, unlock:!!window.AshenVow.unlockActive})");
    if (info.dead) { dead = true; break; }
    await repositionForHit(cdp);
    await cdp.press('KeyJ');
    await sleep(90);
    try {
      await cdp.waitFor("(function(){var a=window.AshenVow;var p=a.game.player;return (['idle','run'].indexOf(p.state)>=0 || a.mode==='unlock' || a.mode==='dead' || a.mode==='victory') && a.game.hitstopMs===0;})()", 1600, 'light attack settle');
    } catch (e) { /* 下一次循环重试 */ }
    await sleep(70);
    dead = await cdp.eval('!!(window.__qaTarget&&window.__qaTarget.dead)');
    if (dead) break;
  }
  return evalJson(cdp, "({dead:!!(window.__qaTarget&&window.__qaTarget.dead), hp:window.__qaTarget?window.__qaTarget.hp:null, px:window.AshenVow.game.player.x, mode:window.AshenVow.mode, overlay:window.AshenVow.overlay, unlock:!!window.AshenVow.unlockActive, skills:window.AshenVow.game.progress.unlockedSkills.slice(), kills:window.AshenVow.game.progress.stats.kills, souls:window.AshenVow.game.progress.souls})");
}

/* 击杀第一个存活的指定类型敌人（真实 J 轻击）；返回击杀后的进度摘要 */
async function killEnemyType(cdp, opts) {
  opts = opts || {};
  const info = await prepHitTarget(cdp, { type: opts.type || 'husk', index: opts.index || 0, hp: opts.hp === undefined ? 10 : opts.hp, offset: opts.offset === undefined ? 32 : opts.offset });
  if (info.error) throw new Error('killEnemyType: ' + info.error);
  const res = await killTargetWithLight(cdp, { maxTries: opts.maxTries || 7 });
  return Object.assign({ prep: info }, res);
}

/* 死亡计时观察器：5ms 轮询记录首次进入 dead 与 deathArmed 的时间（页面内 performance.now） */
async function installArmObserver(cdp) {
  await cdp.eval(`(function(){
    if (window.__qaArmStop) { try { window.__qaArmStop(); } catch(e){} }
    window.__qaArm = { tDead: 0, tArmed: 0, armAt: 0, deathAt: 0, armedAt: 0, disabledAtDeath: null, focusAtDeath: null, adBusyAtDeath: null, overlayAtDeath: null };
    var iv = setInterval(function(){
      var a = window.AshenVow; if (!a || !a.game) return;
      if (!window.__qaArm.tDead && a.mode === 'dead') {
        window.__qaArm.tDead = performance.now();
        window.__qaArm.armAt = a._deathArmAt;
        window.__qaArm.deathAt = Date.now();
        window.__qaArm.disabledAtDeath = document.getElementById('btn-revive').disabled;
        window.__qaArm.focusAtDeath = (document.activeElement && (document.activeElement.id || document.activeElement.tagName)) || 'none';
        window.__qaArm.adBusyAtDeath = a.adBusy;
        window.__qaArm.overlayAtDeath = !!document.querySelector('[data-testid="mock-ad-overlay"]');
      }
      if (window.__qaArm.tDead && !window.__qaArm.tArmed && a.deathArmed) {
        window.__qaArm.tArmed = performance.now();
        window.__qaArm.armedAt = Date.now();
        clearInterval(iv);
      }
    }, 5);
    window.__qaArmStop = function(){ clearInterval(iv); };
  })()`);
}

function readArmObserver(cdp) {
  return evalJson(cdp, 'window.__qaArm || null');
}

/* 真实敌人攻击击杀：布置低血量 + 让一只烬骸主动挥砍（真实 AI/攻击判定/伤害/死亡管线） */
async function dieByRealEnemyAttack(cdp) {
  return evalJson(cdp, `(function(){
    var g=window.AshenVow.game; var p=g.player;
    var list=g.enemies.list.filter(function(e){return e.type==='husk' && !e.dead;});
    if(!list.length) return {error:'no husk'};
    var e=list[0];
    window.__qaKiller=e;
    e.attackCooldown=0; e.alertCooldown=0; e.aggro=true; e.state='idle'; e.attack=null; e.stateTime=0;
    if(e.x<40) e.x=40;
    p.hp=5; p.stamina=100; p.state='idle'; p.action=null; p.buffer=null; p.chainNext=null; p.chainTimer=0;
    p.invuln=0; p.reviveInvuln=0; p.hurtInvuln=0;
    p.x=Math.max(30, e.x-30); p.facing=1;
    return {killerX:e.x, px:p.x, hp:p.hp};
  })()`);
}

/* 受控死亡：真实 game.enemyStrike → Player.receiveAttack → handlePlayerDeath（可指定死亡位置 x，免受击退位移） */
async function dieByStrike(cdp, opts) {
  opts = opts || {};
  const x = opts.x === undefined ? null : opts.x;
  const isBoss = opts.boss ? 'true' : 'false';
  return evalJson(cdp, `(function(){
    var g=window.AshenVow.game; var p=g.player;
    var e=null;
    if (${isBoss}) { e=g.enemies.getBoss(); } else { e=(window.__qaTarget && !window.__qaTarget.dead) ? window.__qaTarget : (g.enemies.list.find(function(en){return !en.dead && !en.isBoss;}) || g.enemies.getBoss()); }
    if(!e) return {error:'no enemy'};
    ${x !== null ? 'p.x=' + Number(x) + ';' : ''}
    p.hp=10; p.stamina=100; p.state='idle'; p.action=null; p.buffer=null; p.chainNext=null; p.chainTimer=0;
    p.invuln=0; p.reviveInvuln=0; p.hurtInvuln=0;
    var res=g.enemyStrike(e, {damage:999, sourceX:e.x, parryable:true, hitstun:0.2, knockback:0}, {attackId:'qa_strike', kind:'qa'});
    return {px:p.x, hp:p.hp, outcome:res && res.outcome, state:g.state, enemy:e.type, bossActive:!!g.bossActive};
  })()`);
}

async function bossStrikeKill(cdp) {
  return evalJson(cdp, `(function(){
    var g=window.AshenVow.game; var p=g.player; var b=g.enemies.getBoss();
    p.hp=10; p.stamina=100; p.state='idle'; p.action=null; p.buffer=null; p.chainNext=null; p.chainTimer=0;
    p.invuln=0; p.reviveInvuln=0; p.hurtInvuln=0;
    b.attackCooldown=999; b.attack=null; b.state='idle'; b._aiBusyAttack=false;
    if (b.ai && b.ai.onStagger) b.ai.onStagger(5);
    var res=g.enemyStrike(b, {damage:50, sourceX:b.x, parryable:true, hitstun:0.2, knockback:0}, {attackId:'double_slash', kind:'combo'});
    return {px:p.x, hp:p.hp, outcome:res && res.outcome, state:g.state, mode:window.AshenVow.mode};
  })()`);
}

async function waitDead(cdp, timeout) {
  await cdp.waitFor("window.AshenVow.mode === 'dead' && window.AshenVow.game.state === 'dead'", timeout || 9000, 'mode=dead');
}

async function waitArmed(cdp, timeout) {
  await cdp.waitFor("window.AshenVow.mode === 'dead' && window.AshenVow.deathArmed === true", timeout || 3000, 'deathArmed');
}

/* 在死亡页点击广告按钮并等待 Mock 覆盖层 */
async function openMockAd(cdp, buttonSel) {
  await cdp.mouseClick(buttonSel || '#btn-revive');
  await cdp.waitFor("!!document.querySelector('[data-testid=\"mock-ad-overlay\"]')", 2500, 'mock ad overlay');
  return evalJson(cdp, `(function(){
    var ov=document.querySelector('[data-testid="mock-ad-overlay"]');
    var rb=document.querySelector('[data-testid="mock-ad-ribbon"]');
    var tt=document.querySelector('[data-testid="mock-ad-title"]');
    var cd=document.querySelector('[data-testid="mock-ad-countdown"]');
    var rw=document.querySelector('[data-testid="mock-ad-reward"]');
    var cl=document.querySelector('[data-testid="mock-ad-close"]');
    return {overlay:!!ov, ribbon:rb&&rb.textContent, title:tt&&tt.textContent, countdown:cd&&cd.textContent, rewardDisabled:rw?!!rw.disabled:null, rewardText:rw&&rw.textContent, closeText:cl&&cl.textContent, mode:window.AshenVow.mode, adBusy:window.AshenVow.adBusy, deathHidden:document.getElementById('screen-death').classList.contains('is-hidden')};
  })()`);
}

/* 等待 reward 可点（约 3s 倒计时），返回等待毫秒；不自动点击 */
async function waitRewardEnabled(cdp, timeout) {
  const t0 = Date.now();
  await cdp.waitFor("(function(){var b=document.querySelector('[data-testid=\"mock-ad-reward\"]');return !!b && !b.disabled && !b.hasAttribute('disabled');})()", timeout || 7000, 'mock ad reward enabled');
  return Date.now() - t0;
}

async function clickReward(cdp) {
  await cdp.mouseClick('[data-testid="mock-ad-reward"]');
  await cdp.waitFor("!document.querySelector('[data-testid=\"mock-ad-overlay\"]')", 2500, 'mock ad overlay closed');
  await sleep(120);
}

/* 点击 Mock 广告关闭按钮（提前取消 / fail 模式关闭） */
async function clickMockClose(cdp) {
  await cdp.mouseClick('[data-testid="mock-ad-close"]');
  await cdp.waitFor("!document.querySelector('[data-testid=\"mock-ad-overlay\"]')", 2500, 'mock ad overlay closed');
  await sleep(180);
}

/* 真实按住 L 后，在页面内 3ms 轮询到 guard 且 parryTimer>0 的同一 tick 调 game.enemyStrike，避免 80ms 轮询误差导致弹反窗口过期 */
async function parryStrike(cdp, opts) {
  opts = opts || {};
  const enemyExpr = opts.enemyExpr || "(function(){var g=window.AshenVow.game; return g.enemies.getBoss();})()";
  const payload = opts.payload || { damage: 12, parryable: true, hitstun: 0.2, knockback: 0 };
  const meta = opts.meta || { attackId: 'qa_parry', kind: 'qa' };
  await cdp.eval("(function(){var g=window.AshenVow.game; var p=g.player; p.stamina=100; p.hp=p.maxHp; p.state='idle'; p.action=null; p.buffer=null; p.invuln=0; p.hurtInvuln=0;})()");
  await cdp.keyDown('KeyL');
  try {
    const raw = await cdp.eval(`(async function(){
      var a=window.AshenVow, g=a.game, p=g.player;
      var e = ${enemyExpr};
      var t0=performance.now();
      return await new Promise(function(resolve){
        var iv=setInterval(function(){
          if (p.state==='guard' && p.parryTimer>0) {
            clearInterval(iv);
            var r=g.enemyStrike(e, Object.assign(${JSON.stringify(payload)}, {sourceX:(typeof e.x==='number'? e.x : 0)}), ${JSON.stringify(meta)});
            resolve(JSON.stringify({outcome:r.outcome, parries:g.progress.stats.parries, bossParry:g.bossParryCount||0, counterTimer:p.counterTimer, enemyState:e.state, stamina:p.stamina, hp:p.hp, unlock:!!a.unlockActive, queue:a.unlockQueue.slice(), name:document.getElementById('unlock-name').textContent, passives:g.progress.unlockedPassives.slice(), skills:g.progress.unlockedSkills.slice(), ach:Object.keys(g.progress.achievements), milestones:Object.assign({},g.progress.milestones), overlay:a.overlay, mode:a.mode, waitMs: Math.round(performance.now()-t0)}));
          } else if (performance.now()-t0 > 1500) {
            clearInterval(iv);
            resolve(JSON.stringify({outcome:'timeout', pstate:p.state, parryTimer:p.parryTimer, waitMs: Math.round(performance.now()-t0)}));
          }
        }, 3);
      });
    })()`);
    return JSON.parse(raw);
  } finally { await cdp.keyUp('KeyL'); }
}

function near(a, b, tol) { return Math.abs(Number(a) - Number(b)) <= (tol === undefined ? 0.6 : tol); }

function rectsOverlap(a, b, tol) {
  if (!a || !b) return false;
  const t = tol || 0;
  return !(a.right <= b.left + t || a.left >= b.right - t || a.bottom <= b.top + t || a.top >= b.bottom - t);
}

module.exports = {
  ROOT, SHOTS, sleep, harness, pickFreePort, startStaticServer, launchOwn, closeCdp,
  evalJson, state, snap, saveLocal, analyticsSummary, analyticsEventNames, textOf, visibleOf,
  reload, waitPlaying, waitFree, enterGame, dismissUnlocks, setAdModeViaUi, backdateCooldown,
  prepHitTarget, repositionForHit, killTargetWithLight, killEnemyType,
  installArmObserver, readArmObserver, dieByRealEnemyAttack, dieByStrike, bossStrikeKill, parryStrike,
  waitDead, waitArmed, openMockAd, waitRewardEnabled, clickReward, clickMockClose,
  near, rectsOverlap
};
