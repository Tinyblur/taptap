/**
 * v1.1 真实 TapTap 宿主激励视频 E2E（fake window.tap，浏览器真实点击 + CDP）：
 *   覆盖：同意门禁 / 首启 60s / 20s 冷却 / 450ms 防误触 / 常规复活 / 第 3 次重燃 / Boss 保留血量阶段
 *   / 失败·取消·超时降级 / 守护余火 / 祭坛焚香祝祷 / 次数上限 / 撤回同意 / 无宿主 / 拒绝同意 / 无自动播放。
 * 运行：node tests/e2e/ad-flows.js [all|main|limits|bonus]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { launch, sleep } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const SHOTS = path.join(ROOT, 'tests', 'qa', 'shots');
const results = { pass: 0, fail: 0, failures: [], notes: [] };
function check(name, cond, extra) {
  if (cond) { results.pass++; console.log('  ok  ' + name); }
  else { results.fail++; results.failures.push(name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); }
}
function section(t) { console.log('\n== ' + t + ' =='); }
function near(a, b, eps) { return Math.abs(a - b) <= (eps === undefined ? 1.5 : eps); }

const FAKE_TAP_SCRIPT = `
(function(){
  if (window.__tapInstalled) return;
  window.__tapInstalled = true;
  window.__tapMode = 'complete';
  window.__tapCalls = { create: 0, load: 0, show: 0, destroy: 0, args: [] };
  window.__tapLastAd = null;
  window.tap = {
    createRewardedVideoAd: function (opts) {
      window.__tapCalls.create++;
      window.__tapCalls.args.push(opts === undefined ? '<undefined>' : JSON.parse(JSON.stringify(opts)));
      var cbs = {};
      var ad = {
        onLoad: function (fn) { cbs.load = fn; },
        onError: function (fn) { cbs.error = fn; },
        onClose: function (fn) { cbs.close = fn; },
        load: function () {
          window.__tapCalls.load++;
          if (window.__tapMode === 'loadReject') return Promise.reject({ errCode: 2004, errMsg: 'no fill' });
          return Promise.resolve();
        },
        show: function () {
          window.__tapCalls.show++;
          if (window.__tapMode === 'showReject') return Promise.reject({ errCode: 2005, errMsg: 'show fail' });
          setTimeout(function () {
            if (window.__tapMode === 'complete') { if (cbs.close) cbs.close({ isEnded: true }); }
            else if (window.__tapMode === 'notEnded') { if (cbs.close) cbs.close({ isEnded: false }); }
            else if (window.__tapMode === 'noField') { if (cbs.close) cbs.close({}); }
            else if (window.__tapMode === 'stringTrue') { if (cbs.close) cbs.close({ isEnded: 'true' }); }
            else if (window.__tapMode === 'error') { if (cbs.error) cbs.error({ errCode: 2004, errMsg: 'ad error' }); }
            else if (window.__tapMode === 'hang') { /* 等待超时/安全兜底 */ }
          }, 60);
          return Promise.resolve();
        },
        destroy: function () { window.__tapCalls.destroy++; }
      };
      window.__tapLastAd = ad;
      return ad;
    }
  };
})();
`;
async function installTap(cdp, mode) {
  await cdp.eval(FAKE_TAP_SCRIPT);
  await cdp.eval(`window.__tapMode = ${JSON.stringify(mode || 'complete')}`);
}
async function tapMode(cdp, mode) { await cdp.eval(`window.__tapMode = ${JSON.stringify(mode)}`); }
async function tapCalls(cdp) { return JSON.parse(await cdp.eval("window.__tapCalls ? JSON.stringify(window.__tapCalls) : JSON.stringify({create:0,load:0,show:0,destroy:0,args:[]})")); }
async function snap(cdp) {
  return JSON.parse(await cdp.eval(`JSON.stringify((()=>{const s=AshenVow.game.getSnapshot(); return {mode:AshenVow.mode,overlay:AshenVow.overlay,adBusy:AshenVow.adBusy,deathArmed:AshenVow.deathArmed,adProvider:AshenVow.adProviderName(),fsm:AshenVow.fsm.state,player:s.player,boss:s.boss,bossActive:s.bossActive,ads:s.ads,pendingDeath:s.pendingDeath,progress:s.progress,blessing:s.blessing,projectiles:s.projectiles,delayedAoes:s.delayedAoes,consent:AshenVow.save.consent};})())`));
}
async function bootToPlaying(cdp, consent) {
  await cdp.mouseClick(consent === 'declined' ? '#btn-consent-no' : '#btn-consent-yes');
  await sleep(220);
  await cdp.mouseClick('#btn-primary');
  await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
  await sleep(160);
  await cdp.mouseClick('#btn-tutorial-close');
  await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing after tutorial');
  await sleep(160);
}
async function bypassGate(cdp) {
  await cdp.eval(`(()=>{const a=AshenVow; a.startedAt=Date.now()-70000; a.game.sessionStartedAt=a.startedAt; a.game.ads.firstLaunchAt=1; a.save.ads.firstLaunchAt=1; a.game.ads.lastRequestAt=0; a.save.ads.lastRequestAt=0;})()`);
}
async function killHusk(cdp) {
  const res = JSON.parse(await cdp.eval(`JSON.stringify((()=>{const g=AshenVow.game; const hs=g.enemies.list.filter(e=>e.type==='husk' && !e.dead); const e=hs[0]; if(!e) return {error:'no husk'}; const before=g.progress.souls; e.hp=1; g.hitstopMs=0; g.slowmo=null; g.player.state='idle'; g.player.action=null; g.player.x=Math.max(30,e.x-28); g.player.facing=1; g.player.invuln=0; g.player.reviveInvuln=0; g.resolvePlayerMelee({shape:'front',baseDamage:1,reach:70,poise:100,knockback:0,hitstop:1,shake:0,critChance:0,critMul:1,hitstun:0.2}); g.hitstopMs=0; g.slowmo=null; return {id:e.id,dead:e.dead,soulsBefore:before,soulsAfter:g.progress.souls,kills:g.progress.stats.kills};})())`));
  await sleep(200);
  // 击杀首个敌人会触发 flame_whirl 解锁揭示；关闭揭示后再继续
  for (let i = 0; i < 4; i++) {
    const active = await cdp.eval("window.AshenVow.unlockActive === true");
    if (!active) break;
    await cdp.mouseClick('#btn-unlock-continue');
    await sleep(220);
  }
  await cdp.waitFor("window.AshenVow.mode === 'playing' && window.AshenVow.overlay === null", 4000, 'after unlock');
  return res;
}
async function forceDeath(cdp, boss) {
  return JSON.parse(await cdp.eval(`JSON.stringify((()=>{const g=AshenVow.game, p=g.player; p.invuln=0; p.reviveInvuln=0; p.hurtInvuln=0; p.warmthTimer=0; p.hp=1; p.state='idle'; p.action=null; p.parryTimer=0; let src; if(${!!boss}){ src=g.enemies.getBoss(); } else { src=g.enemies.list.find(e=>e.type==='husk'&&!e.dead) || g.enemies.list.find(e=>e.type==='sentinel'&&!e.dead) || g.enemies.list[0]; } const x=p.x; const res=g.enemyStrike(src,{damage:999, sourceX: src.x + (x>=src.x?30:-30), parryable:false}); return {outcome:res&&res.outcome,state:g.state,mode:AshenVow.mode,pending:g.pendingDeath?{x:g.pendingDeath.x,carriedSouls:g.pendingDeath.carriedSouls,bossActive:!!g.pendingDeath.bossActive,rekindle:!!g.pendingDeath.rekindle,deathCount:g.pendingDeath.deathCount}:null};})())`));
}
async function waitDeadArmed(cdp, label) {
  await cdp.waitFor("window.AshenVow.mode === 'dead'", 4000, label + ' dead mode');
  const immediate = JSON.parse(await cdp.eval(`JSON.stringify({disabled:document.getElementById('btn-revive').disabled,armed:AshenVow.deathArmed,activeTag:(document.activeElement&&document.activeElement.id)||document.activeElement.tagName,deathHidden:document.getElementById('screen-death').classList.contains('is-hidden'),adState:document.getElementById('screen-death').dataset.adState,hideRevive:document.getElementById('btn-revive').classList.contains('is-hidden'),hideDrop:document.getElementById('btn-drop-protect').classList.contains('is-hidden'),giveDisabled:document.getElementById('btn-give-up').disabled})`));
  const t0 = Date.now();
  await cdp.waitFor("window.AshenVow.deathArmed === true", 2500, label + ' armed');
  const armMs = Date.now() - t0;
  await sleep(90);
  return { immediate, armMs };
}
async function resetCooldown(cdp) {
  await cdp.eval(`(()=>{const g=AshenVow.game; g.ads.lastRequestAt=0; AshenVow.save.ads.lastRequestAt=0; return true;})()`);
  await sleep(620);
}
async function clearAdState(cdp, patch) {
  await cdp.eval(`(()=>{const g=AshenVow.game; g.ads.lastRequestAt=0; AshenVow.save.ads.lastRequestAt=0; Object.assign(g.ads, ${JSON.stringify(patch || {})}); AshenVow.save.ads = g.ads; return true;})()`);
  await sleep(620);
}
async function openBonfire(cdp) {
  // 玩家从 CP1 出生点 x=112 向左走到祭坛 x=70（半径 40）后按 W
  await cdp.hold('KeyA', 230);
  await sleep(120);
  await cdp.press('KeyW');
  await cdp.waitFor("window.AshenVow.overlay === 'bonfire'", 3000, 'bonfire overlay');
  await sleep(120);
}

(async () => {
  const arg = process.argv[2] || 'all';
  const doMain = arg === 'all' || arg === 'main';
  const doLimits = arg === 'all' || arg === 'limits';
  const doBonus = arg === 'all' || arg === 'bonus';

  /* ================= 场景 1：同意/拒绝/无宿主/60s 门控/首启 ================= */
  if (doMain) {
    section('场景 1：无宿主 + 60s 门控 + 同意门禁 + 无自动播放');
    let cdp = await launch({ width: 1280, height: 720, debugPort: 9476, clearStorage: false, shotsDir: SHOTS });
    try {
      const pre = await tapCalls(cdp);
      check('未安装宿主时 tap 调用为 0', pre.create === 0 && pre.load === 0 && pre.show === 0, pre);
      // 未同意：直接点“踏入余烬”应被同意弹窗阻挡
      const consentShown = await cdp.eval("!document.getElementById('modal-consent').classList.contains('is-hidden')");
      check('首次进入弹出同意弹窗（未决定）', consentShown);
      check('同意按钮未默认聚焦', await cdp.eval("document.activeElement.id !== 'btn-consent-yes' && document.activeElement.id !== 'btn-consent-no'"));
      const consentText = await cdp.eval("document.getElementById('modal-consent').innerText");
      check('同意弹窗文案含法务必要披露点且无违禁词', /TapTap 平台激励视频/.test(consentText) && /完整观看/.test(consentText) && /拒绝不影响游玩/.test(consentText) && /12\+/.test(consentText) && !/10\s*秒|本地测试|Mock|未接入真实/.test(consentText), consentText.slice(0, 120));
      await cdp.eval("document.getElementById('btn-consent-policy').click()");
      await sleep(120);
      const policyOpen = await cdp.eval("!document.getElementById('consent-policy-body').classList.contains('is-hidden') && /隐私政策/.test(document.getElementById('consent-policy-body').innerText)");
      check('同意弹窗可展开隐私政策全文', policyOpen);
      // 同意（无宿主；模拟商店构建：仅 TapTap，不回退开发 Mock）→ 入口应隐藏且 0 请求
      await cdp.eval('AshenVow.storeRelease = true');
      await cdp.mouseClick('#btn-consent-yes');
      await sleep(200);
      check('同意写入独立键 ashen_vow_consent_v1=granted', await cdp.eval("localStorage.getItem('ashen_vow_consent_v1') === 'granted'"));
      await cdp.mouseClick('#btn-primary');
      await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
      await cdp.mouseClick('#btn-tutorial-close');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing');
      await bypassGate(cdp);
      // 无宿主：死亡后广告按钮隐藏
      await forceDeath(cdp, false);
      const w = await waitDeadArmed(cdp, 'no-host death');
      check('无 window.tap：复活/守护按钮隐藏，放弃按钮可用', w.immediate.hideRevive && w.immediate.hideDrop && w.immediate.giveDisabled === false, w.immediate);
      await cdp.mouseClick('#btn-give-up');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'playing after give up');
      check('无宿主回祭坛正常且 tap 调用仍为 0', (await tapCalls(cdp)).create === 0);
    } finally { cdp.close(); cdp.cleanup(); }

    cdp = await launch({ width: 1280, height: 720, debugPort: 9477, clearStorage: false, shotsDir: SHOTS });
    try {
      await installTap(cdp, 'complete');
      await bootToPlaying(cdp, 'granted');
      await sleep(120);
      const t0 = await tapCalls(cdp);
      check('未点击广告入口前：0 创建 / 0 load / 0 show（无自动播放）', t0.create === 0 && t0.load === 0 && t0.show === 0, t0);
      // 首启 60s 门控：会话未满 60s，即使已同意+有宿主，入口隐藏且无倒计时文案
      await forceDeath(cdp, false);
      const w = await waitDeadArmed(cdp, 'gate death');
      const gateTxt = await cdp.eval("document.getElementById('screen-death').innerText");
      check('首启 60s 内：死亡面板隐藏广告按钮与奖励说明（仅免费路径）', w.immediate.hideRevive && w.immediate.hideDrop && /放弃并回祭坛/.test(gateTxt) && !/观看激励视频/.test(gateTxt), { imm: w.immediate, txt: gateTxt.slice(0, 160) });
      // 持久化 firstLaunchAt 未满 60s（即使会话已过 60s）仍隐藏
      await cdp.eval(`(()=>{const a=AshenVow; a.startedAt=Date.now()-70000; a.game.sessionStartedAt=a.startedAt; a.game.ads.firstLaunchAt=Date.now(); a.save.ads.firstLaunchAt=a.game.ads.firstLaunchAt; a.updateDeathScreen(false);})()`);
      await sleep(120);
      const gatePersist = await cdp.eval("document.getElementById('btn-revive').classList.contains('is-hidden')");
      check('持久化 firstLaunchAt 未满 60s：即使会话已满仍隐藏入口', gatePersist === true);
      // 满 60s 后入口出现
      await cdp.eval(`(()=>{const a=AshenVow; a.game.ads.firstLaunchAt=1; a.save.ads.firstLaunchAt=1; a.updateDeathScreen(false);})()`);
      await sleep(150);
      const gateOver = JSON.parse(await cdp.eval(`JSON.stringify({hidden:document.getElementById('btn-revive').classList.contains('is-hidden'),disabled:document.getElementById('btn-revive').disabled,text:document.getElementById('btn-revive').innerText,adState:document.getElementById('screen-death').dataset.adState})`));
      check('满 60s 后：复活按钮出现且可点（armed）', !gateOver.hidden && gateOver.disabled === false && /观看激励视频 · 原地复活/.test(gateOver.text) && /AD/.test(gateOver.text) && !/10\s*秒|免费领取|点击即得/.test(gateOver.text), gateOver);
      // 450ms 防误触 + 无默认聚焦：重新死亡一次，立刻点击不应触发
      await cdp.mouseClick('#btn-give-up');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'playing2');
      await resetCooldown(cdp);
      const deathReady = cdp.eval(`(()=>{const g=AshenVow.game,p=g.player; p.invuln=0;p.reviveInvuln=0;p.hurtInvuln=0;p.hp=1;p.state='idle';p.action=null; const src=g.enemies.list.find(e=>!e.dead&&!e.isBoss); g.enemyStrike(src,{damage:999,sourceX:src.x,parryable:false}); return AshenVow.mode;})()`);
      await deathReady;
      await sleep(40);
      const instant = JSON.parse(await cdp.eval(`JSON.stringify({disabled:document.getElementById('btn-revive').disabled,adState:document.getElementById('screen-death').dataset.adState,active:(document.activeElement&&document.activeElement.id)||document.activeElement.tagName,req:AshenVow.analytics.count('ad_request')})`));
      check('死亡后 450ms 内：按钮禁用、data-ad-state=arming、未默认聚焦、点击不产生请求', instant.disabled === true && instant.adState === 'arming' && !['btn-revive', 'btn-drop-protect', 'btn-give-up'].includes(instant.active), instant);
      await cdp.mouseClick('#btn-revive');
      await sleep(120);
      const reqEarly = await cdp.eval("AshenVow.analytics.count('ad_request')");
      check('防误触期内点击复活不发起广告请求', reqEarly === 0, reqEarly);
      await cdp.waitFor("window.AshenVow.deathArmed === true", 2500, 'armed');
      await cdp.screenshot(path.join(SHOTS, 'ad11-01-death-armed.png'));
    } finally { cdp.close(); cdp.cleanup(); }

    /* ================= 场景 2：常规复活 / 失败降级 / 冷却 / 重燃 / 守护 ================= */
    section('场景 2：常规复活 + 失败降级 + 冷却 + 第 3 次重燃 + 守护余火');
    cdp = await launch({ width: 1280, height: 720, debugPort: 9478, clearStorage: false, shotsDir: SHOTS });
    try {
      await installTap(cdp, 'complete');
      await bootToPlaying(cdp, 'granted');
      await bypassGate(cdp);
      // BUG-V11-01 浏览器真实路径：0.60s 受击无敌
      const hurt1 = JSON.parse(await cdp.eval(`JSON.stringify((()=>{const g=AshenVow.game,p=g.player; p.invuln=0;p.reviveInvuln=0;p.hurtInvuln=0;p.warmthTimer=0;p.warmthCounterAvailable=false;p.hp=120;p.state='idle';p.action=null; const src=g.enemies.list.find(e=>!e.dead&&!e.isBoss); const r1=g.enemyStrike(src,{damage:10,sourceX:src.x,parryable:false}); const hp1=p.hp; const hi=p.hurtInvuln; const r2=g.enemyStrike(src,{damage:10,sourceX:src.x,parryable:false}); return {o1:r1.outcome,hp1,hi,o2:r2.outcome,hp2:p.hp,warmth:p.warmthTimer,state:p.state};})())`));
      check('BUG-V11-01 浏览器：首次命中 hp 120→110/hurtInvuln=0.60；紧接第二击 invulnerable 0 伤害', hurt1.o1 === 'hit' && hurt1.hp1 === 110 && near(hurt1.hi, 0.60, 0.02) && hurt1.o2 === 'invulnerable' && hurt1.hp2 === 110, hurt1);
      // 受击 hitstop 会冻结玩家计时（游戏时间语义）：等受击无敌计时归零后再验证恢复命中
      await cdp.waitFor('window.AshenVow.game.player.hurtInvuln === 0', 2500, 'hurtInvuln expired');
      const hurt2 = JSON.parse(await cdp.eval(`JSON.stringify((()=>{const g=AshenVow.game,p=g.player; const src=g.enemies.list.find(e=>!e.dead&&!e.isBoss); const hp0=p.hp; const r3=g.enemyStrike(src,{damage:10,sourceX:src.x,parryable:false}); return {o3:r3.outcome,dmg:r3.damage,hp0,hp1:p.hp,hi:p.hurtInvuln};})())`));
      check('BUG-V11-01 浏览器：受击无敌计时归零（>0.60s）后恢复命中（余温减伤后伤害 8，重新进入 0.60s 无敌）', hurt2.o3 === 'hit' && hurt2.dmg === 8 && hurt2.hp1 === hurt2.hp0 - 8 && near(hurt2.hi, 0.60, 0.02), hurt2);
      await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player; p.hurtInvuln=0;p.warmthTimer=0;p.warmthCounterAvailable=false;p.hp=120;p.state='idle';p.action=null; return true;})()`);
      const k = await killHusk(cdp);
      check('击杀烬骸获得 18 余火（+ 新手计划 30）并解锁 flame_whirl', k.soulsAfter >= 18 && await cdp.eval("AshenVow.game.hasSkill('flame_whirl')"), k);
      // 常规复活（第 1 次倒下）
      await forceDeath(cdp, false);
      await waitDeadArmed(cdp, 'death1');
      const pre = await snap(cdp);
      const preCalls = await tapCalls(cdp);
      // BUG-V11-02 死亡面板静置 ≥1.5s：ticker 不重复上报 ad_offer_show
      const dOfferBefore = JSON.parse(await cdp.eval("JSON.stringify({total:AshenVow.analytics.count('ad_offer_show'),revive:AshenVow.analytics.count('ad_offer_show:revive'),drop:AshenVow.analytics.count('ad_offer_show:drop_protect')})"));
      await sleep(1600);
      const dOfferAfter = JSON.parse(await cdp.eval("JSON.stringify({total:AshenVow.analytics.count('ad_offer_show'),revive:AshenVow.analytics.count('ad_offer_show:revive'),drop:AshenVow.analytics.count('ad_offer_show:drop_protect')})"));
      check('BUG-V11-02 死亡面板静置 ≥1.5s：ad_offer_show 不再增加（ticker 不上报）', dOfferAfter.total === dOfferBefore.total && dOfferAfter.revive === dOfferBefore.revive && dOfferAfter.drop === dOfferBefore.drop, { before: dOfferBefore, after: dOfferAfter });
      await cdp.mouseClick('#btn-revive');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'revived');
      await sleep(120);
      const post = await snap(cdp);
      const calls1 = await tapCalls(cdp);
      check('点击复活：create({}) 一次、无 adUnitId、load/show 各一次', calls1.create === preCalls.create + 1 && calls1.load === preCalls.load + 1 && calls1.show === preCalls.show + 1 && JSON.stringify(calls1.args) === JSON.stringify([{}]), calls1);
      check('常规复活奖励：60% 血(ceil 72) + 满精力 + 2.0s 无敌 + 原地 + 不补药瓶', post.mode === 'playing' && post.player.hp === Math.ceil(post.player.maxHp * 0.6) && post.player.hp === 72 && post.player.stamina === 110 && near(post.player.invuln, 2.0, 0.25) && post.player.flasks === pre.player.flasks, { pre: pre.player, post: post.player });
      check('常规复活：余火返还、余火堆回滚、runRevives+1、Boss 未激活', post.progress.souls === k.soulsAfter && post.progress.corpse === null && post.ads.runRevives === 1 && post.ads.deathsThisJourney === 1 && post.projectiles === 0 && post.delayedAoes === 0, { souls: post.progress.souls, corpse: post.progress.corpse, ads: post.ads });
      check('复活成功 toast 文案（无 10 秒/固定时长承诺）', /已原地复活/.test(await cdp.eval("document.getElementById('toast-stack').innerText")));
      // 冷却 20s：立刻再死 → 按钮禁用 cooldown + 剩余秒数；失败/取消也写冷却
      await forceDeath(cdp, false);
      await waitDeadArmed(cdp, 'death-cooldown');
      const cool = JSON.parse(await cdp.eval(`JSON.stringify({disabled:document.getElementById('btn-revive').disabled,reason:document.getElementById('btn-revive').getAttribute('data-reason'),text:document.getElementById('revive-reason').textContent})`));
      check('立即再死：冷却中按钮禁用并显示「广告冷却中，还剩 00:1x」', cool.disabled === true && cool.reason === 'cooldown' && /广告冷却中，还剩 00:(20|1\d)/.test(cool.text), cool);
      await cdp.mouseClick('#btn-give-up');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'playing after giveup');
      // 失败/取消降级：notEnded / error / loadReject / showReject / stringTrue 均不发奖不扣次数
      for (const [label, mode, expectMsg] of [
        ['isEnded=false', 'notEnded', '广告未完成，可回祭坛继续。'],
        ['isEnded 缺失', 'noField', '广告未完成，可回祭坛继续。'],
        ['isEnded 字符串 "true"', 'stringTrue', '广告未完成，可回祭坛继续。'],
        ['onError(2004)', 'error', '广告当前不可用，可正常回祭坛继续。'],
        ['loadReject(2004)', 'loadReject', '广告当前不可用，可正常回祭坛继续。'],
        ['showReject(2005)', 'showReject', '广告当前不可用，可正常回祭坛继续。']
      ]) {
        await resetCooldown(cdp);
        await tapMode(cdp, mode);
        const before = await snap(cdp);
        await forceDeath(cdp, false);
        await waitDeadArmed(cdp, 'death-' + mode);
        await cdp.mouseClick('#btn-revive');
        await cdp.waitFor("window.AshenVow.mode === 'dead' && window.AshenVow.adBusy === false && !document.getElementById('screen-death').classList.contains('is-hidden')", 4000, 'fail return ' + mode);
        await sleep(150);
        const after = await snap(cdp);
        const msg = await cdp.eval("document.getElementById('death-message').textContent");
        const stillDead = await cdp.eval("document.getElementById('screen-death').classList.contains('is-hidden') === false && document.getElementById('btn-give-up').disabled === false");
        const cool2 = await cdp.eval("document.getElementById('btn-revive').disabled === true && document.getElementById('btn-revive').getAttribute('data-reason') === 'cooldown'");
        check('降级[' + label + ']：不发奖不扣次数/资源，提示「' + expectMsg + '」，写 20s 冷却', after.mode === 'dead' && after.ads.runRevives === before.ads.runRevives && after.progress.souls === before.progress.souls && after.player.flasks === before.player.flasks && msg === expectMsg && stillDead && cool2, { msg, ads: after.ads, before: before.ads });
        await cdp.mouseClick('#btn-give-up');
        await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'giveup ' + mode);
      }
      await tapMode(cdp, 'complete');
      // 第 3 次倒下余火重燃（Boss 战保留血量阶段 + AI 停 2.0s）
      await clearAdState(cdp, { runRevives: 2, deathsThisJourney: 2, bossReviveUsed: 0, bossRekindleUsed: 0, runDropProtects: 0, checkpointBlessingUsed: 0 });
      await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player; g.loadChapter('ch6',{checkpointIndex:1}); p.invuln=0; p.hurtInvuln=0; p.x=1420; g.startBossEncounter(); g.bossActive=true; const b=g.enemies.getBoss(); b.hp=160; b.phase=2; b.broken=true; p.flasks=1; p.stamina=10; g.projectiles.push({x:1,y:1,vx:0,vy:0,faction:'enemy',radius:5,life:3}); g.delayedAoes.push({x:1,y:1,radius:30,delay:1}); return true;})()`);
      await forceDeath(cdp, true);
      await waitDeadArmed(cdp, 'death-rekindle');
      const ref = JSON.parse(await cdp.eval(`JSON.stringify({refire:document.getElementById('screen-death').dataset.refire,bannerVisible:!document.getElementById('death-refire-banner').classList.contains('is-hidden'),banner:document.getElementById('death-refire-banner').innerText,btnClass:document.getElementById('btn-revive').className,btnText:document.getElementById('btn-revive').innerText,desc:document.getElementById('revive-desc').textContent,sub:document.getElementById('death-sub').textContent,subHidden:document.getElementById('death-sub').classList.contains('is-hidden'),subDisplay:getComputedStyle(document.getElementById('death-sub')).display,screenText:document.getElementById('screen-death').innerText})`));
      check('第 3 次倒下：死亡面板显示余火重燃徽标/文案（第 3 次倒下·余火不灭，满血/满精力/3 秒/清屏）；#death-sub 隐藏且无重复文案', ref.refire === 'true' && ref.bannerVisible && /余火重燃/.test(ref.banner) && /第 3 次倒下/.test(ref.banner) && /余火不灭/.test(ref.banner) && /余火重燃（原地复活）/.test(ref.btnText) && /is-refire/.test(ref.btnClass) && /3 秒/.test(ref.desc) && ref.sub === '' && ref.subHidden === true && ref.subDisplay === 'none' && (ref.screenText.match(/余火不灭/g) || []).length === 1, ref);
      await cdp.screenshot(path.join(SHOTS, 'ad11-02-rekindle.png'));
      await cdp.mouseClick('#btn-revive');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'rekindled');
      await sleep(120);
      const rk = await snap(cdp);
      check('重燃奖励：满血 120 + 满精力 + 3.0s 无敌 + 清弹幕/落火 + 药瓶不补', rk.player.hp === rk.player.maxHp && rk.player.hp === 120 && rk.player.stamina === 110 && near(rk.player.invuln, 3.0, 0.25) && rk.projectiles === 0 && rk.delayedAoes === 0 && rk.player.flasks === 1 && rk.progress.stats.rekindles === 1, rk.player);
      check('重燃：Boss 保留血量 160/阶段 2、AI 停手 2.0s、parryPressure 清 0、runRevives=3、bossRekindleUsed=1', rk.bossActive && rk.boss.hp === 160 && rk.boss.phase === 2 && rk.boss.ai && rk.boss.ai.busyReason === 'stagger' && rk.boss.ai.parryPressure === 0 && rk.ads.runRevives === 3 && rk.ads.bossRekindleUsed === 1, { boss: rk.boss, ads: rk.ads });
      check('重燃成功 toast 文案正确', /余火重燃/.test(await cdp.eval("document.getElementById('toast-stack').innerText")));
      // 守护余火：Boss 战外，携带余火
      await cdp.eval(`(()=>{const g=AshenVow.game; g.returnToCheckpoint('give_up'); g.progress.souls=17; g.progress.corpse={x:600,souls:18,zone:'灰烬回廊'}; const p=g.player; p.x=700; p.flasks=1; p.hp=1; p.invuln=0; p.reviveInvuln=0; p.state='idle'; p.action=null; return true;})()`);
      await clearAdState(cdp, { runDropProtects: 0, lastRequestAt: 0 });
      await forceDeath(cdp, false);
      await waitDeadArmed(cdp, 'death-drop');
      const dropInfo = JSON.parse(await cdp.eval(`JSON.stringify({hidden:document.getElementById('btn-drop-protect').classList.contains('is-hidden'),disabled:document.getElementById('btn-drop-protect').disabled,text:document.getElementById('btn-drop-protect').innerText})`));
      check('携带余火时显示守护余火按钮（含具体余火数与每局上限）', !dropInfo.hidden && dropInfo.disabled === false && /观看激励视频 · 守护余火/.test(dropInfo.text) && /17 余火/.test(dropInfo.text), dropInfo);
      await cdp.mouseClick('#btn-drop-protect');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'drop protected');
      await sleep(100);
      const dp = await snap(cdp);
      check('守护余火：携带 17 全额返还、旧堆保留 18、不产生新合并堆、回祭坛满状态、runDropProtects=1、runRevives 不变', dp.mode === 'playing' && dp.progress.souls === 17 && dp.progress.corpse && dp.progress.corpse.souls === 18 && dp.progress.corpse.x === 600 && dp.player.hp === dp.player.maxHp && dp.player.flasks === 4 && dp.ads.runDropProtects === 1 && dp.ads.runRevives === 3, { souls: dp.progress.souls, corpse: dp.progress.corpse, ads: dp.ads });
      check('守护余火成功 toast', /余火已守护/.test(await cdp.eval("document.getElementById('toast-stack').innerText")));
    } finally { cdp.close(); cdp.cleanup(); }
  }

  /* ================= 场景 3：次数上限 / 冷却边界 / 祝祷 / 撤回同意 / 无宿主可通关 ================= */
  if (doLimits) {
    section('场景 3：次数上限（run_limit / boss_limit / drop_limit）+ 祝祷 + 撤回同意');
    const cdp = await launch({ width: 1280, height: 720, debugPort: 9479, clearStorage: false, shotsDir: SHOTS });
    try {
      await installTap(cdp, 'complete');
      await bootToPlaying(cdp, 'granted');
      await bypassGate(cdp);
      // run_limit：runRevives=5
      await clearAdState(cdp, { runRevives: 5, deathsThisJourney: 1, bossReviveUsed: 0, bossRekindleUsed: 0 });
      await forceDeath(cdp, false);
      await waitDeadArmed(cdp, 'run-limit');
      let st = JSON.parse(await cdp.eval(`JSON.stringify({disabled:document.getElementById('btn-revive').disabled,reason:document.getElementById('btn-revive').getAttribute('data-reason'),text:document.getElementById('revive-reason').textContent})`));
      check('每局 5 次用尽：按钮禁用 + data-reason=run_limit + 正确原因文案', st.disabled === true && st.reason === 'run_limit' && st.text === '本次旅程的复活次数已用尽，可回祭坛继续。', st);
      await cdp.mouseClick('#btn-give-up');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'giveup runlimit');
      // boss_limit：Boss 战常规 2 次用尽、deaths<3（startBossEncounter 会重置 Boss 计数，先开战再设计数）
      await cdp.eval(`(()=>{const g=AshenVow.game; g.loadChapter('ch6',{checkpointIndex:1}); g.player.invuln=0; g.player.hurtInvuln=0; g.player.x=1420; g.startBossEncounter(); g.bossActive=true; const b=g.enemies.getBoss(); b.hp=200; b.phase=1; return true;})()`);
      await clearAdState(cdp, { runRevives: 2, deathsThisJourney: 1, bossReviveUsed: 2, bossRekindleUsed: 0 });
      await forceDeath(cdp, true);
      await waitDeadArmed(cdp, 'boss-limit');
      st = JSON.parse(await cdp.eval(`JSON.stringify({disabled:document.getElementById('btn-revive').disabled,reason:document.getElementById('btn-revive').getAttribute('data-reason'),text:document.getElementById('revive-reason').textContent})`));
      check('Boss 常规 2 次用尽（非重燃）：按钮禁用 + data-reason=boss_limit + 文案', st.disabled === true && st.reason === 'boss_limit' && st.text === '本场 Boss 战的复活次数已用尽，可回祭坛继续。', st);
      await cdp.mouseClick('#btn-give-up');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'giveup bosslimit');
      // drop_limit：runDropProtects=2
      await clearAdState(cdp, { runDropProtects: 2 });
      await cdp.eval(`(()=>{const g=AshenVow.game; g.progress.souls=10; const p=g.player; p.x=700; p.hp=1; p.invuln=0; p.reviveInvuln=0; p.state='idle'; p.action=null; return true;})()`);
      await forceDeath(cdp, false);
      await waitDeadArmed(cdp, 'drop-limit');
      st = JSON.parse(await cdp.eval(`JSON.stringify({hidden:document.getElementById('btn-drop-protect').classList.contains('is-hidden'),disabled:document.getElementById('btn-drop-protect').disabled,reason:document.getElementById('btn-drop-protect').getAttribute('data-reason'),text:document.getElementById('drop-reason').textContent})`));
      check('守护余火 2 次用尽：按钮显示但禁用 + drop_limit 文案', !st.hidden && st.disabled === true && st.reason === 'drop_limit' && st.text === '本次旅程的守护余火次数已用尽。', st);
      await cdp.mouseClick('#btn-give-up');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'giveup droplimit');
      // 祭坛焚香祝祷
      await resetCooldown(cdp);
      const bOffBefore = JSON.parse(await cdp.eval("JSON.stringify({total:AshenVow.analytics.count('ad_offer_show'),altar:AshenVow.analytics.count('ad_offer_show:altar_blessing'),blessing:AshenVow.analytics.count('blessing_offer_show')})"));
      await openBonfire(cdp);
      const armInfo = JSON.parse(await cdp.eval(`JSON.stringify({hidden:document.getElementById('btn-altar-blessing').classList.contains('is-hidden'),armed:document.getElementById('btn-altar-blessing').getAttribute('data-ad-armed'),disabled:document.getElementById('btn-altar-blessing').disabled,text:document.getElementById('btn-altar-blessing').innerText})`));
      check('祭坛面板：祝祷按钮含 AD 与「观看激励视频 · 焚香祝祷」文案、非隐藏', armInfo.hidden === false && /观看激励视频 · 焚香祝祷/.test(armInfo.text) && /AD/.test(armInfo.text), armInfo);
      await sleep(1700);
      const bOffAfter1 = JSON.parse(await cdp.eval("JSON.stringify({total:AshenVow.analytics.count('ad_offer_show'),altar:AshenVow.analytics.count('ad_offer_show:altar_blessing'),blessing:AshenVow.analytics.count('blessing_offer_show'),disabled:document.getElementById('btn-altar-blessing').disabled,armed:document.getElementById('btn-altar-blessing').getAttribute('data-ad-armed')})"));
      check('BUG-V11-02 祭坛面板打开+静置 1.7s：ad_offer_show 仅 +1（面板打开记一次），不随 500ms ticker 累加', bOffAfter1.total - bOffBefore.total === 1 && bOffAfter1.altar - bOffBefore.altar === 1 && bOffAfter1.blessing - bOffBefore.blessing === 1, { before: bOffBefore, after: bOffAfter1 });
      await sleep(1600);
      const bOffAfter2 = JSON.parse(await cdp.eval("JSON.stringify({total:AshenVow.analytics.count('ad_offer_show'),altar:AshenVow.analytics.count('ad_offer_show:altar_blessing'),blessing:AshenVow.analytics.count('blessing_offer_show'),disabled:document.getElementById('btn-altar-blessing').disabled})"));
      check('BUG-V11-02 祭坛面板继续静置 1.6s：ad_offer_show 增量为 0，按钮状态仍正常刷新为可点', bOffAfter2.total === bOffAfter1.total && bOffAfter2.altar === bOffAfter1.altar && bOffAfter2.blessing === bOffAfter1.blessing && bOffAfter2.disabled === false, { first: bOffAfter1, second: bOffAfter2 });
      await cdp.waitFor("document.getElementById('btn-altar-blessing').disabled === false", 2000, 'blessing armed');
      await cdp.mouseClick('#btn-altar-blessing');
      await cdp.waitFor("window.AshenVow.game.isBlessingActive() === true", 4000, 'blessing active');
      await sleep(150);
      const bl = await snap(cdp);
      check('祝祷生效：伤害 +15%、受伤 ×0.9、本周期已用、chip 可见、不占复活/守护次数', near(bl.blessing.damageMul, 0.15, 1e-9) && near(bl.blessing.damageTakenMul, 0.9, 1e-9) && bl.ads.checkpointBlessingUsed === 1 && bl.ads.runRevives === 2 && bl.ads.runDropProtects === 2 && await cdp.eval("!document.getElementById('blessing-chip').classList.contains('is-hidden')"), bl.blessing);
      const used = JSON.parse(await cdp.eval(`JSON.stringify({disabled:document.getElementById('btn-altar-blessing').disabled,state:document.getElementById('btn-altar-blessing').getAttribute('data-state'),reason:document.getElementById('blessing-reason').textContent,text:document.getElementById('toast-stack').innerText})`));
      check('祝祷已用：按钮禁用 + data-state=used + 「本祭坛周期已使用祝祷…」+ 成功 toast', used.disabled === true && used.state === 'used' && used.reason === '本祭坛周期已使用祝祷，休息后可再次祈愿。' && /祝祷生效/.test(used.text), used);
      // 休息重置周期并清除临时祝福
      await cdp.mouseClick('#btn-rest');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'playing after rest');
      await sleep(120);
      const afterRest = await snap(cdp);
      check('祭坛休息：清除临时祝祷增益并重置本周期已用标记（可再次祈愿）', afterRest.blessing.active === false && afterRest.ads.checkpointBlessingUsed === 0 && afterRest.progress.checkpointCycleId >= 2, afterRest.blessing);
      // 撤回同意：立即隐藏入口、销毁广告实例、状态更新、可重新开启
      await cdp.mouseClick('#btn-pause');
      await cdp.waitFor("window.AshenVow.overlay === 'pause'", 3000, 'pause');
      await cdp.mouseClick('#btn-pause-settings');
      await cdp.waitFor("window.AshenVow.overlay === 'settings'", 3000, 'settings');
      const settingRow = await cdp.eval("JSON.stringify({wrap: document.getElementById('setting-ad-mode-wrap') === null, select: document.getElementById('setting-ad-mode') === null, settings: JSON.stringify(AshenVow.save.settings)})");
      const sr = JSON.parse(settingRow);
      check('BUG-V12-09 设置面板：本地测试广告模拟行与 adSimMode 已彻底移除（无死字段/无死 UI）', sr.wrap && sr.select && !/adSimMode/.test(sr.settings), sr);
      await cdp.mouseClick('#btn-settings-privacy');
      await cdp.waitFor("window.AshenVow.overlay === 'privacy'", 3000, 'privacy');
      await sleep(150);
      const privacy = JSON.parse(await cdp.eval(`JSON.stringify({status:document.getElementById('privacy-status').textContent,toggle:document.getElementById('btn-privacy-toggle').textContent,body:document.getElementById('privacy-policy-body').innerText,statusVisible:!!document.getElementById('privacy-status').getClientRects().length,toggleRect:document.getElementById('btn-privacy-toggle').getBoundingClientRect().height})`));
      check('隐私面板：状态可见、含《隐私政策 v1.1》全文（含 v1.2 本地数据/签到与广告解耦条款）、按钮为「撤回广告同意（关闭广告）」、无冲突旧表述', /已同意/.test(privacy.status) && /隐私政策（v1\.1）/.test(privacy.body) && /progress\.signIn/.test(privacy.body) && /签到.*广告互不绑定/.test(privacy.body) && /撤回广告同意（关闭广告）/.test(privacy.toggle) && privacy.toggleRect >= 44 && !/本地测试广告占位|未接入真实 SDK|没有任何网络上传/.test(privacy.body), { status: privacy.status, toggle: privacy.toggle, h: privacy.toggleRect });
      await cdp.mouseClick('#btn-privacy-toggle');
      await sleep(250);
      const revoked = await cdp.eval(`JSON.stringify({key:localStorage.getItem('ashen_vow_consent_v1'), status:document.getElementById('privacy-status').textContent, toggle:document.getElementById('btn-privacy-toggle').textContent, provider:AshenVow.adProviderName(), adSvc:AshenVow.adService})`);
      check('撤回同意：写入 declined、释放广告实例(provider=none)、状态变未同意、可重新开启', JSON.parse(revoked).key === 'declined' && JSON.parse(revoked).provider === 'none' && JSON.parse(revoked).adSvc === null && /未同意/.test(JSON.parse(revoked).status) && /同意并开启激励视频/.test(JSON.parse(revoked).toggle), revoked);
      await cdp.mouseClick('#btn-privacy-toggle');
      await sleep(250);
      const regranted = JSON.parse(await cdp.eval(`JSON.stringify({key:localStorage.getItem('ashen_vow_consent_v1'), provider:AshenVow.adProviderName(), status:document.getElementById('privacy-status').textContent})`));
      check('重新同意：写入 granted、恢复 TapTap 广告服务、无需重启', regranted.key === 'granted' && regranted.provider === 'taptap' && /已同意/.test(regranted.status), regranted);
      await cdp.mouseClick('#panel-privacy .close-x');
      await sleep(200);
      // 拒绝同意路径：清档后重新进入选择仅游玩
      await cdp.mouseClick('#btn-pause');
      await cdp.waitFor("window.AshenVow.overlay === 'pause'", 3000, 'pause2');
      await cdp.mouseClick('#btn-pause-title');
      await cdp.waitFor("window.AshenVow.scene === 'title'", 3000, 'title');
      await cdp.eval("localStorage.clear(); location.reload();");
      await cdp.waitFor('window.__ASHEN_READY__ === true', 10000, 'reload');
      await sleep(200);
      await installTap(cdp, 'complete');
      const preDecline = await tapCalls(cdp);
      await cdp.mouseClick('#btn-consent-no');
      await sleep(200);
      const decl = JSON.parse(await cdp.eval(`JSON.stringify({key:localStorage.getItem('ashen_vow_consent_v1'), modalHidden:document.getElementById('modal-consent').classList.contains('is-hidden'), toast:document.getElementById('toast-stack').innerText, provider:AshenVow.adProviderName(), adSvc:AshenVow.adService})`));
      check('拒绝同意：写入 declined、弹窗关闭、toast 说明、不初始化广告服务、0 请求', decl.key === 'declined' && decl.modalHidden && /已选择不启用广告/.test(decl.toast) && decl.adSvc === null && decl.provider === 'none' && (await tapCalls(cdp)).create === preDecline.create, decl);
      await cdp.mouseClick('#btn-primary');
      await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial-declined');
      await cdp.mouseClick('#btn-tutorial-close');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing-declined');
      await bypassGate(cdp);
      await forceDeath(cdp, false);
      const wd = await waitDeadArmed(cdp, 'declined death');
      check('已拒绝：死亡面板复活/守护按钮隐藏，0 create/load/show，可免费回祭坛', wd.immediate.hideRevive && wd.immediate.hideDrop && wd.immediate.giveDisabled === false && (await tapCalls(cdp)).create === preDecline.create, wd.immediate);
      await cdp.mouseClick('#btn-give-up');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'playing-declined-giveup');
    } finally { cdp.close(); cdp.cleanup(); }
  }

  if (doBonus) {
    section('场景 4：移动端 844×390 摇杆/布局/无键帽/教学分流/触屏广告流');
    const cdp = await launch({ width: 844, height: 390, mobile: true, dpr: 2, debugPort: 9480, clearStorage: false, shotsDir: SHOTS });
    try {
      await installTap(cdp, 'complete');
      const dataInput = await cdp.eval("document.getElementById('app').getAttribute('data-input')");
      check('移动端检测为触屏输入 #app[data-input=touch]', dataInput === 'touch', dataInput);
      const keycaps = await cdp.eval("document.querySelectorAll('#touch-controls .keycap, #interact-wrap .keycap').length");
      check('触屏/交互按钮内无 .keycap 键帽', keycaps === 0, keycaps);
      await cdp.touchTap('#btn-consent-no');
      await sleep(220);
      await cdp.touchTap('#btn-primary');
      await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
      await sleep(150);
      const tut = JSON.parse(await cdp.eval(`JSON.stringify({text:document.getElementById('tutorial-lines').innerText,keyGridDisplay:getComputedStyle(document.querySelector('.key-grid')).display})`));
      check('触屏教学文案：含摇杆/战技/互动，不含键盘键位/空格/Esc，.key-grid 隐藏', /摇杆/.test(tut.text) && /八个战技/.test(tut.text) && /营地/.test(tut.text) && /互动/.test(tut.text) && !/A \/ D|Q \/ E|空格|Esc/.test(tut.text) && tut.keyGridDisplay === 'none', tut);
      await cdp.touchTap('#btn-tutorial-close');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing');
      await bypassGate(cdp);
      await sleep(200);
      // 布局/触控尺寸/无重叠/核心视野
      const layout = JSON.parse(await cdp.eval(`JSON.stringify((()=>{
        const q=s=>document.querySelector(s); const r=s=>{const el=q(s); if(!el) return null; const b=el.getBoundingClientRect(); return {l:Math.round(b.left),t:Math.round(b.top),r:Math.round(b.right),b:Math.round(b.bottom),w:Math.round(b.width),h:Math.round(b.height)};};
        const ids=['#joystick-base','#btn-attack','#btn-dodge','#btn-guard','#btn-heavy','#btn-heal','#skill-grid','#btn-interact'];
        const rects={}; for(const id of ids) rects[id]=r(id);
        const skills=Array.from(document.querySelectorAll('#skill-grid .skill-btn')).map(el=>{const b=el.getBoundingClientRect();return {id:el.getAttribute('data-skill-id'),l:Math.round(b.left),t:Math.round(b.top),w:Math.round(b.width),h:Math.round(b.height),glyph:el.querySelector('.glyph').textContent,name:el.querySelector('.skill-name').textContent};});
        const overlap=(a,b)=>{ if(!a||!b) return 0; const w=Math.max(0,Math.min(a.r,b.r)-Math.max(a.l,b.l)); const h=Math.max(0,Math.min(a.b,b.b)-Math.max(a.t,b.t)); return w*h; };
        const names=['#btn-attack','#btn-dodge','#btn-guard','#btn-heavy','#btn-heal']; const base=['#joystick-base'];
        let overlaps=[]; for(const a of names.concat(base)) for(const b of names.concat(base)) { if(a<b){ const area=overlap(rects[a],rects[b]); if(area>0) overlaps.push(a+'x'+b+':'+area); } }
        const skillRects=Array.from(document.querySelectorAll('#skill-grid .skill-btn')).map(el=>{const b=el.getBoundingClientRect();return {l:b.left,t:b.top,r:b.right,b:b.bottom};});
        for(const sr of skillRects){ for(const a of names.concat(base)){ if(overlap(sr,rects[a])>0) overlaps.push('skillx'+a); } for(const other of skillRects){ if(sr!==other && overlap(sr,other)>0) overlaps.push('skillxskill'); } }
        const vw=innerWidth,vh=innerHeight; const out=[]; for(const id of ids){ const b=rects[id]; if(!b) continue; if(b.l<-1||b.t<-1||b.r>vw+1||b.b>vh+1) out.push(id); }
        const mid={l:vw*0.225,t:vh*0.225,r:vw*0.775,b:vh*0.775};
        return {vw,vh,rects,skills,overlaps,outside:out,attackMidOverlap:overlap(rects['#btn-attack'],mid),joyMidOverlap:overlap(rects['#joystick-base'],mid),interact:rects['#btn-interact'],attackOverSkills: rects['#btn-attack'].w / skills[0].w, text:document.getElementById('touch-controls').innerText};
      })())`));
      check('844×390 布局：常驻控件均在视口内', layout.outside.length === 0, layout.outside);
      check('844×390 布局：摇杆/普攻/闪避/格挡/重击/饮药/6 战技两两无重叠', layout.overlaps.length === 0, layout.overlaps);
      check('844×390 控件尺寸：普攻 72≥1.4×战技 48，其余 ≥44；摇杆底座 112；无键帽/字母键名', layout.rects['#btn-attack'].w === 72 && layout.rects['#btn-attack'].h === 72 && layout.attackOverSkills >= 1.4 && layout.skills.every(s=>s.w>=44&&s.h>=44) && layout.rects['#joystick-base'].w === 112 && layout.text.length > 0 && !/\b(A|D|Q|E|R|F|J|K|L|H|W)\b|空格/.test(layout.text), { atk: layout.rects['#btn-attack'], sk: layout.skills[0], joy: layout.rects['#joystick-base'], text: layout.text.slice(0,80) });
      check('844×390 核心视野：普攻主键与摇杆常驻底座均不侵入中央 55% 矩形', layout.attackMidOverlap === 0 && layout.joyMidOverlap === 0, { atk: layout.attackMidOverlap, joy: layout.joyMidOverlap });
      check('战技 8 键顺序固定 skillOrder 且短名/图标正确（烬旋枪影陨薪龙垒）', JSON.stringify(layout.skills.map(s=>s.id)) === JSON.stringify(['ember_slash','flame_whirl','fire_lance','shadow_raid','skyfall','finale','flame_wave','ember_aegis']) && layout.skills.map(s=>s.glyph).join('') === '烬旋枪影陨薪龙垒', layout.skills);
      const skillCenterBad = layout.skills.filter(s => { const cx = s.l + s.w / 2; return cx > layout.vw * 0.40 && cx < layout.vw * 0.60; });
      const skillLeftOfRightZone = layout.skills.filter(s => s.l < layout.vw * 0.74 - 1);
      const coreBad = layout.skills.filter(s => { const core = { l: layout.vw * 0.26, t: layout.vh * 0.20, r: layout.vw * 0.74, b: layout.vh * 0.82 }; return !(s.l >= core.r || s.l + s.w <= core.l || s.t >= core.b || s.t + s.h <= core.t); });
      check('v1.2 战技键全部移出屏幕中央（UED CORE）：中心不在 40%–60% 区间、左缘 ≥0.74W、整键与 CORE 零交集', skillCenterBad.length === 0 && skillLeftOfRightZone.length === 0 && coreBad.length === 0 && layout.skills.every(s => s.l + s.w / 2 > layout.vw * 0.60), { centerBad: skillCenterBad, leftOfZone: skillLeftOfRightZone, coreBad });
      // 摇杆真实触摸：拖动 → axis 连续量、移动、满推、dataset full/active；松手回中
      const zoneRect = await cdp.rect('#joystick-zone');
      const jx = 150, jy = 200;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jx, y: jy, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
      await sleep(60);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jx + 5, y: jy, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
      await sleep(60);
      const deadzone = JSON.parse(await cdp.eval("JSON.stringify({axis:AshenVow.input.axis(),state:document.getElementById('joystick-zone').dataset.state})"));
      check('摇杆死区：拖动 5px（<15%×40=6px）→ axis=0、不移动', deadzone.axis === 0, deadzone);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jx + 40, y: jy, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
      await sleep(180);
      const drag = JSON.parse(await cdp.eval(`JSON.stringify({axis:AshenVow.input.axis(),state:document.getElementById('joystick-zone').dataset.state,full:document.getElementById('joystick-zone').classList.contains('is-full'),knob:document.getElementById('joystick-knob').style.transform,base:document.getElementById('joystick-base').style.transform,x:AshenVow.game.player.x,face:AshenVow.game.player.facing,pstate:AshenVow.game.player.state,downL:AshenVow.input.down.left,downR:AshenVow.input.down.right,zoneRight:Math.round(document.getElementById('joystick-zone').getBoundingClientRect().right),baseRight:Math.round(document.getElementById('joystick-base').getBoundingClientRect().right)})`));
      check('摇杆拖动 40px：axis=1、满推/full、角色向右移动、knob 平移 40px、浮动底座在摇杆区内', drag.axis === 1 && drag.state === 'full' && drag.full === true && /translate3d\(40px,\s*0px,\s*0px\)/.test(drag.knob) && drag.x > 112 && drag.face === 1 && drag.pstate === 'run' && drag.downR === true && drag.downL === false && drag.baseRight <= drag.zoneRight, drag);
      // 多点触控：左指（真实触摸）拖摇杆同时右指（独立 pointerId 触摸事件）按普攻
      const joyPid = await cdp.eval("AshenVow.input.joystick.pointerId");
      const atk = layout.rects['#btn-attack']; const atkX = Math.round((atk.l + atk.r) / 2); const atkY = Math.round((atk.t + atk.b) / 2);
      await cdp.eval(`(()=>{const el=document.getElementById('btn-attack'); el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerId:${joyPid + 1},pointerType:'touch',isPrimary:false,clientX:${atkX},clientY:${atkY},button:0})); return true;})()`);
      await sleep(90);
      const multi = JSON.parse(await cdp.eval(`JSON.stringify({axis:AshenVow.input.axis(),pstate:AshenVow.game.player.state,action:AshenVow.game.player.action&&AshenVow.game.player.action.type,downLight:AshenVow.input.down.light,joyActive:AshenVow.input.joystick.active,joyPid:AshenVow.input.joystick.pointerId})`));
      check('多点触控：摇杆保持 axis=1 时第二指点击普攻触发攻击，互不干扰', multi.joyActive === true && multi.joyPid === joyPid && multi.axis === 1 && multi.action === 'attack' && multi.downLight === true, multi);
      await cdp.eval(`(()=>{const el=document.getElementById('btn-attack'); el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerId:${joyPid + 1},pointerType:'touch',isPrimary:false,clientX:${atkX},clientY:${atkY},button:0})); return true;})()`);
      await sleep(120);
      const afterFinger2 = JSON.parse(await cdp.eval("JSON.stringify({axis:AshenVow.input.axis(),downLight:AshenVow.input.down.light,joyActive:AshenVow.input.joystick.active})"));
      check('抬起右指后：普攻释放，左摇杆仍保持 axis=1', afterFinger2.axis === 1 && !afterFinger2.downLight && afterFinger2.joyActive === true, afterFinger2);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(160);
      const released = JSON.parse(await cdp.eval(`JSON.stringify({axis:AshenVow.input.axis(),state:document.getElementById('joystick-zone').dataset.state,knob:document.getElementById('joystick-knob').style.transform,base:document.getElementById('joystick-base').style.transform,pstate:AshenVow.game.player.state,active:AshenVow.input.joystick.active})`));
      check('松手回中：axis=0、active=false、knob/base transform 清空、摇杆状态 returning→idle', released.axis === 0 && released.active === false && released.knob === '' && released.base === '' && ['returning', 'idle'].includes(released.state), released);
      // 战技按钮状态：未觉醒锁态点击提示；已觉醒点击进入技能态/冷却秒数；无 keycap
      await cdp.eval("AshenVow.game.player.x=112; AshenVow.game.player.stamina=110; AshenVow.game.player.state='idle'; AshenVow.game.player.action=null;");
      const lockedInfo = JSON.parse(await cdp.eval("JSON.stringify({cls:document.querySelector('[data-skill-id=finale]').className,aria:document.querySelector('[data-skill-id=finale]').getAttribute('aria-label'),lock:document.querySelector('[data-skill-id=finale] .lock').textContent})"));
      check('未觉醒战技按钮：.is-locked + aria-disabled + 未觉醒标签 + 点击提示条件', /is-locked/.test(lockedInfo.cls) && lockedInfo.lock === '未觉醒' && /击败无冠者/.test(lockedInfo.aria), lockedInfo);
      await cdp.touchTap('[data-skill-id="finale"]');
      await sleep(160);
      const lockDeny = await cdp.eval("document.getElementById('announce').textContent");
      const lockState1 = JSON.parse(await cdp.eval("JSON.stringify({stamina:AshenVow.game.player.stamina,state:AshenVow.game.player.state,cd:AshenVow.game.player.cooldowns.finale||0})"));
      check('点击未觉醒战技（首次）：不耗精力不进攻击态，飘字显示解锁条件「技能尚未觉醒：击败无冠者」', lockDeny.indexOf('技能尚未觉醒：击败无冠者') >= 0 && lockState1.stamina >= 109 && lockState1.state !== 'skill' && lockState1.cd === 0, { lockDeny, lockState1 });
      await sleep(260);
      await cdp.touchTap('[data-skill-id="finale"]');
      await sleep(160);
      const lockDeny2 = await cdp.eval("document.getElementById('announce').textContent");
      check('点击未觉醒战技（再次）：简化为「技能尚未觉醒」，仍不施放', lockDeny2.trim() === '技能尚未觉醒' && await cdp.eval("AshenVow.game.player.stamina >= 109 && AshenVow.game.player.state !== 'skill'"), lockDeny2);
      await sleep(600);
      await cdp.touchTap('[data-skill-id="ember_slash"]');
      await sleep(140);
      const castInfo = JSON.parse(await cdp.eval(`JSON.stringify({state:AshenVow.game.player.state,cd:AshenVow.game.player.cooldowns.ember_slash,cls:document.querySelector('[data-skill-id=ember_slash]').className,cdText:document.querySelector('[data-skill-id=ember_slash] .skill-cd').textContent,aria:document.querySelector('[data-skill-id=ember_slash]').getAttribute('aria-label')})`));
      check('已觉醒战技点击：进入技能态、冷却中 .is-cooling、整数秒显示、aria 含冷却秒数', castInfo.state === 'skill' && castInfo.cd > 4 && /is-cooling/.test(castInfo.cls) && /^[1-5]$/.test(castInfo.cdText) && /冷却/.test(castInfo.aria), castInfo);
      // 触屏死亡广告流程（复用 fake tap，granted + 满 60s）
      await cdp.eval("AshenVow.applyConsent('granted')");
      await sleep(100);
      await cdp.eval("AshenVow.applyConsent('granted')");
      await cdp.eval("(()=>{const g=AshenVow.game,p=g.player; p.x=700; p.stamina=110; p.state='idle'; p.action=null; g.state='playing'; })()");
      await cdp.eval("AshenVow.refreshTitle()");
      // consent 已经是 declined，这里手动同意并绕过门控
      await cdp.eval("AshenVow.save.consent='granted'; localStorage.setItem('ashen_vow_consent_v1','granted'); AshenVow.ensureAdService();");
      await bypassGate(cdp);
      await forceDeath(cdp, false);
      const wm = await waitDeadArmed(cdp, 'mobile death');
      check('移动端死亡面板：复活按钮可见、450ms 防误触后可用、免费按钮可用', wm.immediate.hideRevive === false && wm.immediate.giveDisabled === false && wm.armMs >= 300, { imm: wm.immediate, armMs: wm.armMs });
      await cdp.screenshot(path.join(SHOTS, 'ad11-03-mobile-death.png'));
      await cdp.touchTap('#btn-revive');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'mobile revived');
      check('移动端触屏观看广告复活成功', true);
    } finally { cdp.close(); cdp.cleanup(); }
  }

  console.log('\n==== AD-FLOWS v1.1 RESULTS ====');
  console.log('pass=' + results.pass + ' fail=' + results.fail);
  if (results.failures.length) console.log('FAILURES:\n - ' + results.failures.join('\n - '));
  process.exitCode = results.fail ? 1 : 0;
})().catch((e) => { console.error('EXCEPTION', e && e.stack || e); process.exitCode = 1; });
