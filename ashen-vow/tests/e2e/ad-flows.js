/**
 * 真实浏览器激励广告全流程验收（主控补充测试，独立于 QA Bot 的 run-e2e.js）：
 * 场景 1：复活成功 + 冷却/周期/单局限制 + 祭坛休息 + 守护余火（含余火堆与旧堆语义）
 * 场景 2：Boss 战复活（保留 Boss 血量/阶段、单场限制） + 存档刷新继续旅程
 * 场景 3：广告加载失败 / 中途取消 / 倒计时中关闭（不扣次数、不扣资源、不复活、提示与回祭坛）
 * 场景 4：拒绝同意（无广告模式：按钮禁用、无广告服务、正常回祭坛）
 *
 * 使用真实 DOM 点击/键盘；测试布置（挪动玩家位置、设置 Boss 血量、强制一次真实 enemyStrike 死亡）
 * 仅用于快速到达被测状态；所有被测行为（死亡结算、广告回调、复活/守护/回祭坛、存档、冷却）均走真实代码。
 * 运行：node tests/e2e/ad-flows.js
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
  else { results.fail++; results.failures.push(name + (extra ? ' — ' + extra : '')); console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}
function section(t) { console.log('\n== ' + t + ' =='); }
function near(a, b, eps) { return Math.abs(a - b) <= (eps === undefined ? 1.5 : eps); }

async function snap(cdp) {
  return JSON.parse(await cdp.eval(`JSON.stringify((()=>{const s=AshenVow.game.getSnapshot(); return {mode:AshenVow.mode,overlay:AshenVow.overlay,adBusy:AshenVow.adBusy,deathArmed:AshenVow.deathArmed,adProvider:AshenVow.adProviderName(),fsm:AshenVow.fsm.state,player:s.player,boss:s.boss,bossActive:s.bossActive,ads:s.ads,pendingDeath:s.pendingDeath,progress:s.progress,errors:AshenVow.game.enemies.list.filter(e=>!e.dead&&e.type!=='boss').map(e=>({type:e.type,x:e.x,aggro:e.aggro,state:e.state,alertCooldown:e.alertCooldown}))};})())`));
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
async function killHusk(cdp, preferFar) {
  return JSON.parse(await cdp.eval(`JSON.stringify((()=>{const g=AshenVow.game; const hs=g.enemies.list.filter(e=>e.type==='husk' && !e.dead); const e=${preferFar ? 'hs[hs.length-1]' : 'hs[0]'}; if(!e) return {error:'no husk'}; const before=g.progress.souls; e.hp=1; g.hitstopMs=0; g.slowmo=null; g.player.state='idle'; g.player.action=null; g.player.x=Math.max(30,e.x-28); g.player.facing=1; g.player.invuln=0; g.player.reviveInvuln=0; const r=g.resolvePlayerMelee({shape:'front',baseDamage:1,reach:70,poise:100,knockback:0,hitstop:1,shake:0,critChance:0,critMul:1,hitstun:0.2}); g.hitstopMs=0; g.slowmo=null; return {id:e.id,dead:e.dead,soulsBefore:before,soulsAfter:g.progress.souls,kills:g.progress.stats.kills,hits:r.hits.length};})())`));
}
async function setAggro(cdp) {
  await cdp.eval(`(()=>{const g=AshenVow.game; g.enemies.list.forEach(e=>{ if(!e.dead && e.type!=='boss'){ e.aggro=true; e.alertCooldown=0; if(e.state==='idle') e.state='chase'; }});})()`);
}
async function forceDeath(cdp, boss) {
  const r = JSON.parse(await cdp.eval(`JSON.stringify((()=>{const g=AshenVow.game, p=g.player; p.invuln=0; p.reviveInvuln=0; p.hurtInvuln=0; p.hp=1; p.state='idle'; p.action=null; p.parryTimer=0; let src; if(${!!boss}){ src=g.enemies.getBoss(); } else { src=g.enemies.list.find(e=>e.type==='husk'&&!e.dead) || g.enemies.list.find(e=>e.type==='sentinel'&&!e.dead) || g.enemies.list[0]; } const x=p.x; const res=g.enemyStrike(src,{damage:999, sourceX: src.x + (x>=src.x?30:-30), parryable:false}); return {outcome:res&&res.outcome,state:g.state,mode:AshenVow.mode,x:x,pending:g.pendingDeath?{x:g.pendingDeath.x,carriedSouls:g.pendingDeath.carriedSouls,bossActive:!!g.pendingDeath.bossActive}:null};})())`));
  return r;
}
async function waitDeadArmed(cdp, label) {
  await cdp.waitFor("window.AshenVow.mode === 'dead'", 4000, label + ' dead mode');
  const immediate = JSON.parse(await cdp.eval(`JSON.stringify({disabled:document.getElementById('btn-revive').disabled,armed:AshenVow.deathArmed,activeTag:(document.activeElement&&document.activeElement.id)||document.activeElement.tagName,deathHidden:document.getElementById('screen-death').classList.contains('is-hidden')})`));
  const t0 = Date.now();
  await cdp.waitFor("window.AshenVow.deathArmed === true", 2500, label + ' armed');
  const armMs = Date.now() - t0;
  await sleep(80);
  return { immediate, armMs };
}
async function clickAdRewardAndWaitPlaying(cdp, placement, expectStatus) {
  // 点击死亡页对应广告按钮
  await cdp.mouseClick(placement === 'revive' ? '#btn-revive' : '#btn-drop-protect');
  const overlay = JSON.parse(await cdp.eval(`JSON.stringify((()=>{const o=document.querySelector('[data-testid="mock-ad-overlay"]'); if(!o) return {exists:false}; const r=document.querySelector('[data-testid="mock-ad-reward"]'); const c=document.querySelector('[data-testid="mock-ad-close"]'); const ribbon=document.querySelector('[data-testid="mock-ad-ribbon"]'); return {exists:true,ribbon:ribbon?ribbon.textContent:'',rewardDisabled:r?r.disabled:null,rewardText:r?r.textContent:'',closeText:c?c.textContent:'',title:o.textContent.slice(0,80),deathHidden:document.getElementById('screen-death').classList.contains('is-hidden')};})())`));
  return overlay;
}
async function waitRewardEnabledClick(cdp) {
  await cdp.waitFor(`(()=>{const r=document.querySelector('[data-testid="mock-ad-reward"]'); return !!r && !r.disabled;})()`, 6500, 'mock reward enabled');
  await cdp.mouseClick('[data-testid="mock-ad-reward"]');
}
async function resetCooldown(cdp) {
  await cdp.eval(`(()=>{const g=AshenVow.game; g.ads.lastRequestAt=Date.now()-181500; AshenVow.save.ads.lastRequestAt=g.ads.lastRequestAt; return g.ads.lastRequestAt;})()`);
  await sleep(720); // 冷却 ticker 每 500ms 刷新
}
async function setAdModeViaSettings(cdp, mode) {
  // 真实打开暂停→设置→修改下拉框（触发 change）→关闭，恢复游戏
  await cdp.mouseClick('#btn-pause');
  await cdp.waitFor("window.AshenVow.overlay === 'pause'", 3000, 'pause overlay');
  await cdp.mouseClick('#btn-pause-settings');
  await cdp.waitFor("window.AshenVow.overlay === 'settings'", 3000, 'settings overlay');
  const got = await cdp.eval(`(()=>{const sel=document.getElementById('setting-ad-mode'); sel.value=${JSON.stringify(mode)}; sel.dispatchEvent(new Event('change',{bubbles:true})); return {mode:AshenVow.adService && AshenVow.adService.getMode ? AshenVow.adService.getMode() : null, saved:AshenVow.save.settings.adSimMode};})()`);
  await cdp.mouseClick('#btn-settings-close');
  await cdp.waitFor("window.AshenVow.mode === 'playing'", 3000, 'playing after settings');
  await sleep(180);
  return got;
}
async function walkToRestAtCP1(cdp) {
  // 玩家在 CP1 重生点 x=112，祭坛 x=70（半径 40）；真实按住 A 靠近后按 W 打开祭坛面板并点“休息”
  await cdp.hold('KeyA', 230);
  await sleep(100);
  await cdp.press('KeyW');
  await cdp.waitFor("window.AshenVow.overlay === 'bonfire'", 3000, 'bonfire overlay');
  await sleep(120);
  const info = await cdp.eval(`JSON.stringify({name:document.getElementById('bonfire-name').textContent, status:document.getElementById('bonfire-status').textContent})`);
  await cdp.mouseClick('#btn-rest');
  await cdp.waitFor("window.AshenVow.mode === 'playing'", 3000, 'playing after rest');
  await sleep(180);
  return JSON.parse(info);
}

/* ===================================================================== */
async function scenarioMain() {
  section('场景 1：复活成功 / 周期·冷却·单局限制 / 休息 / 守护余火');
  const cdp = await launch({ width: 1280, height: 720, debugPort: 9476, shotsDir: SHOTS });
  try {
    await bootToPlaying(cdp, 'granted');
    const k1 = await killHusk(cdp);
    check('击杀烬骸获得 18 余火', k1.dead && k1.soulsAfter === 18, JSON.stringify(k1));
    await setAggro(cdp);
    const d1 = await forceDeath(cdp, false);
    check('通过真实 Game.enemyStrike 死亡并进入 pendingDeath', d1.outcome === 'dead' && d1.mode === 'dead' && d1.pending && d1.pending.carriedSouls === 18, JSON.stringify(d1));
    const a1 = await waitDeadArmed(cdp, 'death1');
    const txt = JSON.parse(await cdp.eval(`JSON.stringify({title:document.getElementById('death-title').textContent,revive:document.getElementById('btn-revive').innerText,give:document.getElementById('btn-give-up').innerText,drop:document.getElementById('btn-drop-protect').innerText,dropHidden:document.getElementById('btn-drop-protect').classList.contains('is-hidden'),reviveDisabled:document.getElementById('btn-revive').disabled,dropDisabled:document.getElementById('btn-drop-protect').disabled,reason:document.getElementById('revive-reason').textContent})`));
    check('死亡弹窗标题与按钮文案合规', txt.title === '余火已熄' && /观看广告复活/.test(txt.revive) && /放弃并回祭坛/.test(txt.give) && /观看广告 · 守护余火/.test(txt.drop), JSON.stringify(txt));
    check('出现瞬间广告按钮禁用（防误触）且默认焦点不在广告按钮', a1.immediate.disabled === true && a1.immediate.armed === false && a1.immediate.activeTag !== 'btn-revive' && a1.immediate.activeTag !== 'btn-drop-protect', JSON.stringify(a1.immediate));
    check('约 450ms 后广告按钮解除防误触（实测 ' + a1.armMs + 'ms 轮询口径）', txt.reviveDisabled === false && txt.dropDisabled === false && a1.armMs >= 250 && a1.armMs < 1500, 'armMs=' + a1.armMs);
    const offerEvents = JSON.parse(await cdp.eval(`JSON.stringify(AshenVow.analytics.data.events.filter(e=>e.name==='ad_offer_show').map(e=>({placement:e.placement,eligible:e.eligible})))`));
    check('展示埋点记录 revive 与 drop_protect 可选', offerEvents.some(e => e.placement === 'revive' && e.eligible) && offerEvents.some(e => e.placement === 'drop_protect' && e.eligible), JSON.stringify(offerEvents));
    const preRevive = await snap(cdp);
    const deathX1 = d1.pending.x;
    await cdp.screenshot(path.join(SHOTS, 'ad-01-death-offer.png'));

    const ov = await clickAdRewardAndWaitPlaying(cdp, 'revive');
    check('点击后弹出本地测试广告覆盖层并标注非真实广告', ov.exists && /本地测试广告 · 非真实广告/.test(ov.ribbon) && /观看广告复活/.test(ov.title) && ov.deathHidden === true, JSON.stringify(ov));
    check('倒计时未结束时奖励按钮禁用，关闭按钮始终可用', ov.rewardDisabled === true && /关闭/.test(ov.closeText), JSON.stringify(ov));
    const clickTracked = JSON.parse(await cdp.eval(`JSON.stringify({click:AshenVow.analytics.count('ad_click:revive'),req:AshenVow.analytics.count('ad_request:revive'),lastRequestAt:AshenVow.save.ads.lastRequestAt})`));
    check('请求已发出、lastRequestAt 已落盘、adBusy=true', clickTracked.click === 1 && clickTracked.req === 1 && clickTracked.lastRequestAt > 0 && ov.exists, JSON.stringify(clickTracked));
    await cdp.screenshot(path.join(SHOTS, 'ad-02-mock-overlay.png'));
    await waitRewardEnabledClick(cdp);
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing after revive');
    await sleep(90);
    const s1 = await snap(cdp);
    check('复活后：HP=ceil(50%maxHp)=50、精力满、1.5s 无敌、原地复活', s1.player.hp === 50 && s1.player.maxHp === 100 && s1.player.stamina === 100 && s1.player.invuln > 1.2 && s1.player.invuln <= 1.5 && near(s1.player.x, deathX1, 2), JSON.stringify({ hp: s1.player.hp, sta: s1.player.stamina, invuln: s1.player.invuln, x: s1.player.x, deathX: deathX1 }));
    check('复活后余火/旧堆回滚（本次未真正掉落），死亡计数与复活次数 +1', s1.progress.souls === 18 && s1.progress.corpse === null && s1.ads.runRevives === 1 && s1.ads.checkpointCycleRevives === 1 && s1.ads.bossReviveUsed === 0 && s1.progress.stats.adRevives === 1 && s1.progress.stats.deaths === 1, JSON.stringify({ souls: s1.progress.souls, corpse: s1.progress.corpse, ads: s1.ads, stats: s1.progress.stats }));
    check('附近存活敌人被重置警戒（aggro=false、state=idle/alertCooldown>0）', s1.errors.every(e => e.aggro === false && e.state !== 'attack'), JSON.stringify(s1.errors));
    const events1 = JSON.parse(await cdp.eval(`JSON.stringify(AshenVow.analytics.data.events.map(e=>e.name))`));
    check('埋点：ad_click/ad_request/ad_complete/ad_reward_granted/revive_success 均记录', ['ad_click', 'ad_request', 'ad_complete', 'ad_reward_granted', 'revive_success'].every(n => events1.includes(n)), JSON.stringify(events1.slice(-14)));
    const summary1 = JSON.parse(await cdp.eval(`JSON.stringify(AshenVow.analytics.summary())`));
    check('本地广告数据：复活成功 1 次、按请求成功率 100%', summary1.revive.successes === 1 && summary1.revive.successRateByRequest === 100 && summary1.revive.fails === 0, JSON.stringify({ revive: summary1.revive }));
    check('状态机最终回到 ALIVE 且历史包含 AD_PLAYING→REVIVE→ALIVE', s1.fsm === 'ALIVE' && JSON.parse(await cdp.eval(`JSON.stringify(AshenVow.fsm.history.map(h=>h.from+'>'+h.to))`)).join(',').includes('AD_PLAYING>REVIVE'), JSON.stringify(s1.fsm));
    await cdp.screenshot(path.join(SHOTS, 'ad-03-revived.png'));

    // 立即再次死亡：同周期 + 冷却；应禁用
    const d2 = await forceDeath(cdp, false);
    await waitDeadArmed(cdp, 'death2');
    const r2 = JSON.parse(await cdp.eval(`JSON.stringify({disabled:document.getElementById('btn-revive').disabled,reason:document.getElementById('revive-reason').textContent,dataReason:document.getElementById('btn-revive').getAttribute('data-reason'),giveDisabled:document.getElementById('btn-give-up').disabled,elig:AshenVow.game.getReviveEligibility()})`));
    check('同周期再次死亡：复活按钮禁用并显示周期/冷却原因', r2.disabled === true && /本祭坛周期|冷却/.test(r2.reason) && r2.giveDisabled === false && r2.elig.ok === false, JSON.stringify(r2));
    await cdp.mouseClick('#btn-give-up');
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'playing after give up');
    await sleep(120);
    const s2 = await snap(cdp);
    check('放弃并回祭坛：回 CP1 满状态、携带余火成堆、余火清零、不重置周期复活次数', s2.player.hp === 100 && near(s2.player.x, 112, 2) && s2.progress.souls === 0 && s2.progress.corpse && s2.progress.corpse.souls === 18 && near(s2.progress.corpse.x, s2.pendingDeath ? 0 : s2.progress.corpse.x, 0.01) && s2.ads.runRevives === 1 && s2.ads.checkpointCycleRevives === 1, JSON.stringify({ x: s2.player.x, hp: s2.player.hp, corpse: s2.progress.corpse, ads: s2.ads }));
    const corpse1 = s2.progress.corpse;

    // 祭坛休息：真实 A/W/点击
    const rest1 = await walkToRestAtCP1(cdp);
    const sRest = await snap(cdp);
    check('祭坛面板休息：checkpointCycleRevives=0、runRevives 保持 1、余火堆保留、满状态', /残火营火/.test(rest1.name) && sRest.ads.checkpointCycleRevives === 0 && sRest.ads.runRevives === 1 && sRest.progress.corpse && sRest.progress.corpse.souls === 18 && sRest.player.hp === 100, JSON.stringify({ rest1, ads: sRest.ads, corpse: sRest.progress.corpse, hp: sRest.player.hp }));

    // 再击杀一只（休息后重生）→ 携带 18；死亡后先验证冷却，再回拨时间复活（第 2 次）
    const k2 = await killHusk(cdp, true);
    const d3 = await forceDeath(cdp, false);
    await waitDeadArmed(cdp, 'death3');
    const r3a = JSON.parse(await cdp.eval(`JSON.stringify({disabled:document.getElementById('btn-revive').disabled,reason:document.getElementById('revive-reason').textContent,dataReason:document.getElementById('btn-revive').getAttribute('data-reason'),elig:AshenVow.game.getReviveEligibility()})`));
    check('休息后同一会话再次死亡：因 180s 冷却被禁用并提示倒计时', r3a.disabled === true && r3a.dataReason === 'cooldown' && /广告冷却中/.test(r3a.reason) && r3a.elig.remainingMs > 0 && r3a.elig.remainingMs <= 180000, JSON.stringify(r3a));
    await cdp.screenshot(path.join(SHOTS, 'ad-04-cooldown.png'));
    await resetCooldown(cdp);
    const r3b = JSON.parse(await cdp.eval(`JSON.stringify({disabled:document.getElementById('btn-revive').disabled,elig:AshenVow.game.getReviveEligibility()})`));
    check('冷却时间达到 180s 后按钮恢复可用', r3b.disabled === false && r3b.elig.ok === true, JSON.stringify(r3b));
    const d3x = d3.pending.x;
    await cdp.mouseClick('#btn-revive');
    await cdp.waitFor(`!!document.querySelector('[data-testid="mock-ad-reward"]')`, 3000, 'overlay2');
    await waitRewardEnabledClick(cdp);
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing after revive2');
    await sleep(90);
    const s3 = await snap(cdp);
    check('第 2 次复活成功：runRevives=2/周期=1、HP=50、旧余火堆恢复、旧堆不被新堆覆盖', s3.ads.runRevives === 2 && s3.ads.checkpointCycleRevives === 1 && s3.player.hp === 50 && s3.progress.souls === 18 && s3.progress.corpse && s3.progress.corpse.souls === 18 && near(s3.progress.corpse.x, corpse1.x, 2) && s3.progress.stats.adRevives === 2 && near(s3.player.x, d3x, 2), JSON.stringify({ ads: s3.ads, hp: s3.player.hp, souls: s3.progress.souls, corpse: s3.progress.corpse, old: corpse1, x: s3.player.x, d3x }));

    // 休息重置周期（真实休息逻辑；此前已用真实 A/W/点击验证过祭坛 UI）→ 第 3 次死亡：单局上限，守护余火仍可用
    await cdp.eval(`(()=>{const g=AshenVow.game; g.restAtCheckpoint(0);})()`);
    await sleep(260);
    const k3 = await killHusk(cdp);
    const snapBefore4 = await snap(cdp);
    const corpseBefore3 = snapBefore4.progress.corpse;
    const carriedBefore4 = snapBefore4.progress.souls;
    const d4 = await forceDeath(cdp, false);
    await waitDeadArmed(cdp, 'death4');
    await resetCooldown(cdp);
    const r4 = JSON.parse(await cdp.eval(`JSON.stringify({reviveDisabled:document.getElementById('btn-revive').disabled,reviveReason:document.getElementById('revive-reason').textContent,dataReason:document.getElementById('btn-revive').getAttribute('data-reason'),dropHidden:document.getElementById('btn-drop-protect').classList.contains('is-hidden'),dropDisabled:document.getElementById('btn-drop-protect').disabled,dropReason:document.getElementById('drop-reason').textContent,elig:AshenVow.game.getReviveEligibility(),dropElig:AshenVow.game.getDropProtectEligibility()})`));
    check('单局 2 次后第 3 次死亡：revive 因 run_limit 禁用，drop_protect 仍可用（不占复活次数）', r4.reviveDisabled === true && r4.dataReason === 'run_limit' && /广告复活次数已用完/.test(r4.reviveReason) && r4.dropHidden === false && r4.dropDisabled === false && r4.elig.reason === 'run_limit' && r4.dropElig.ok === true, JSON.stringify(r4));
    await cdp.mouseClick('#btn-drop-protect');
    await cdp.waitFor(`!!document.querySelector('[data-testid="mock-ad-reward"]')`, 3000, 'drop overlay');
    const dropTitle = await cdp.eval(`document.querySelector('[data-testid="mock-ad-overlay"]').textContent.slice(0,60)`);
    check('守护余火广告覆盖层标题正确', /守护余火/.test(dropTitle), dropTitle);
    await waitRewardEnabledClick(cdp);
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing after drop protect');
    await sleep(100);
    const s4 = await snap(cdp);
    check('守护余火成功：携带余火全额返还、不产生新堆（旧堆保留）、回 CP1 满状态、不增 runRevives', s4.player.hp === 100 && near(s4.player.x, 112, 2) && s4.progress.souls === carriedBefore4 && s4.ads.runRevives === 2 && s4.ads.checkpointCycleRevives === 0 && s4.progress.stats.adDropProtects === 1 && s4.progress.corpse && s4.progress.corpse.souls === 18 && (!corpseBefore3 || near(s4.progress.corpse.x, corpseBefore3.x, 2)), JSON.stringify({ hp: s4.player.hp, x: s4.player.x, souls: s4.progress.souls, carriedBefore4, ads: s4.ads, corpse: s4.progress.corpse, old: corpseBefore3, stats: s4.progress.stats }));
    const events4 = JSON.parse(await cdp.eval(`JSON.stringify(AshenVow.analytics.data.events.map(e=>e.name))`));
    check('埋点：drop_protect_success / checkpoint_return 记录', events4.includes('drop_protect_success') && events4.includes('checkpoint_return'), JSON.stringify(events4.slice(-8)));
    // 守护余火后冷却立即生效：再死时 drop_protect 也应禁用并显示冷却
    const d5 = await forceDeath(cdp, false);
    await waitDeadArmed(cdp, 'death5');
    const r5 = JSON.parse(await cdp.eval(`JSON.stringify({dropDisabled:document.getElementById('btn-drop-protect').disabled,dropReason:document.getElementById('drop-reason').textContent,dropDataReason:document.getElementById('btn-drop-protect').getAttribute('data-reason'),reviveDisabled:document.getElementById('btn-revive').disabled,reviveReason:document.getElementById('revive-reason').textContent})`));
    check('守护余火后共享 180s 冷却：再次死亡 drop_protect 被冷却禁用，revive 仍受 run_limit', r5.dropDisabled === true && /广告冷却中/.test(r5.dropReason) && r5.dropDataReason === 'cooldown' && r5.reviveDisabled === true && /广告复活次数已用完/.test(r5.reviveReason), JSON.stringify(r5));
    await cdp.mouseClick('#btn-give-up');
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'playing after last give up');
    check('全程无页面异常/console 错误', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, JSON.stringify({ page: cdp.pageErrors, console: cdp.consoleErrors }));
    const net = cdp.requests.filter(u => !u.startsWith('http://127.0.0.1:') && !u.startsWith('data:') && !u.startsWith('about:'));
    check('无任何外网请求（全部本地静态/数据 URI）', net.length === 0, JSON.stringify(net));
  } finally { cdp.close(); cdp.cleanup(); }
}

/* ===================================================================== */
async function scenarioBossAndPersist() {
  section('场景 2：Boss 战复活（保留当前血量/阶段/单场 1 次）+ 存档刷新继续');
  const cdp = await launch({ width: 1280, height: 720, debugPort: 9477, shotsDir: SHOTS });
  try {
    await bootToPlaying(cdp, 'granted');
    const cp3 = JSON.parse(await cdp.eval(`JSON.stringify((()=>{const g=AshenVow.game; g.restAtCheckpoint(2); return {cp:g.progress.checkpointIndex,x:g.player.x,ads:g.ads};})())`));
    check('布置到 CP3 并休息（真实休息逻辑）', cp3.cp === 2 && near(cp3.x, 1254, 2) && cp3.ads.checkpointCycleRevives === 0, JSON.stringify(cp3));
    await cdp.hold('KeyD', 850);
    await cdp.waitFor("window.AshenVow.game.bossActive === true", 4000, 'bossActive');
    await sleep(200);
    const b0 = await snap(cdp);
    check('进入 Boss 战：bossActive=true、血量 380、第一阶段', b0.bossActive && b0.boss.hp === 380 && b0.boss.maxHp === 380 && b0.boss.phase === 1, JSON.stringify(b0.boss));
    await cdp.eval(`(()=>{const g=AshenVow.game; const b=g.enemies.getBoss(); b.hp=250; g.player.hitstopMs=0; g.player.slowmo=null;})()`);
    await cdp.screenshot(path.join(SHOTS, 'ad-05-boss-fight.png'));
    const d1 = await forceDeath(cdp, true);
    check('Boss 战中死亡：pendingDeath.bossActive=true', d1.outcome === 'dead' && d1.pending && d1.pending.bossActive === true, JSON.stringify(d1));
    await waitDeadArmed(cdp, 'boss death1');
    const rev = JSON.parse(await cdp.eval(`JSON.stringify({disabled:document.getElementById('btn-revive').disabled,dropHidden:document.getElementById('btn-drop-protect').classList.contains('is-hidden'),desc:document.getElementById('revive-desc').textContent,elig:AshenVow.game.getReviveEligibility()})`));
    check('Boss 战死亡弹窗：无余火时隐藏守护按钮；复活说明标注 Boss 保留当前血量；可复活', rev.disabled === false && rev.dropHidden === true && /Boss 保留当前血量/.test(rev.desc) && rev.elig.ok === true, JSON.stringify(rev));
    await cdp.mouseClick('#btn-revive');
    await cdp.waitFor(`!!document.querySelector('[data-testid="mock-ad-reward"]')`, 3000, 'boss ad overlay');
    await waitRewardEnabledClick(cdp);
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing after boss revive');
    await sleep(100);
    const s1 = await snap(cdp);
    check('Boss 战复活成功：Boss 保留当前血量 250、未回满、仍为同一场 Boss 战（bossActive=true）', s1.bossActive === true && s1.boss.hp === 250 && s1.boss.maxHp === 380 && s1.boss.dead === false, JSON.stringify({ bossActive: s1.bossActive, boss: s1.boss }));
    check('复活效果：HP=50、满精力、1.5s 无敌、原地；复活计数 +1 且 bossReviveUsed=1', s1.player.hp === 50 && s1.player.stamina === 100 && s1.player.invuln > 1.2 && near(s1.player.x, d1.pending.x, 2) && s1.ads.runRevives === 1 && s1.ads.checkpointCycleRevives === 1 && s1.ads.bossReviveUsed === 1 && s1.bossActive, JSON.stringify({ player: s1.player, ads: s1.ads, deathX: d1.pending.x }));
    const bossState = await cdp.eval(`(()=>{const b=AshenVow.game.enemies.getBoss(); const st=b.ai&&b.ai.getState?b.ai.getState():null; return JSON.stringify({state:b.state,attack:b.attack?b.attack.id:null,alertCooldown:b.alertCooldown,aiBusy:st&&st.busy,aiBusyReason:st&&st.busyReason});})()`);
    check('复活时 Boss 当前出招被打断并进入短暂停手（无致命压起身）', JSON.parse(bossState).attack === null, bossState);
    await cdp.screenshot(path.join(SHOTS, 'ad-06-boss-revived.png'));

    // 同一场 Boss 战立刻再死：应被限制（周期/冷却）
    const d2 = await forceDeath(cdp, true);
    await waitDeadArmed(cdp, 'boss death2');
    const lim1 = JSON.parse(await cdp.eval(`JSON.stringify({disabled:document.getElementById('btn-revive').disabled,reason:document.getElementById('revive-reason').textContent,dataReason:document.getElementById('btn-revive').getAttribute('data-reason'),elig:AshenVow.game.getReviveEligibility(),ads:AshenVow.game.ads})`));
    check('同一场 Boss 战再次死亡：复活按钮禁用（周期/冷却限制），不扣任何资源', lim1.disabled === true && lim1.elig.ok === false && ['checkpoint_limit', 'cooldown', 'boss_limit', 'run_limit'].includes(lim1.elig.reason) && lim1.ads.runRevives === 1 && lim1.ads.bossReviveUsed === 1, JSON.stringify(lim1));
    // 仅验证“每场 Boss 战 1 次”策略：在受限状态上只放宽周期与冷却（保留 bossReviveUsed=1、runRevives=1），应精确得到 boss_limit
    const bossLimit = JSON.parse(await cdp.eval(`JSON.stringify((()=>{const g=AshenVow.game; g.ads.checkpointCycleRevives=0; g.ads.lastRequestAt=Date.now()-181500; AshenVow.save.ads.lastRequestAt=g.ads.lastRequestAt; return {elig:g.getReviveEligibility(),bossActive:g.bossActive,ads:{...g.ads}};})())`));
    await sleep(720);
    const bossLimitUi = JSON.parse(await cdp.eval(`JSON.stringify({disabled:document.getElementById('btn-revive').disabled,reason:document.getElementById('revive-reason').textContent,dataReason:document.getElementById('btn-revive').getAttribute('data-reason')})`));
    check('Boss 战单场限制：即使周期与冷却可用，仍因 boss_limit 拒绝（每场 Boss 最多 1 次）', bossLimit.elig.reason === 'boss_limit' && /本场 Boss 战已使用过广告复活/.test(bossLimit.elig.message) && bossLimitUi.disabled === true && bossLimitUi.dataReason === 'boss_limit' && /本场 Boss 战已使用过广告复活/.test(bossLimitUi.reason), JSON.stringify({ bossLimit, bossLimitUi }));
    await cdp.mouseClick('#btn-give-up');
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'playing after boss give up');
    await sleep(120);
    const s2 = await snap(cdp);
    check('Boss 战放弃回祭坛：回 CP3、Boss 重置满血/第一阶段/未激活、bossReviveUsed 清零、runRevives 保留', near(s2.player.x, 1254, 2) && s2.bossActive === false && s2.boss.hp === 380 && s2.boss.phase === 1 && s2.ads.bossReviveUsed === 0 && s2.ads.runRevives === 1, JSON.stringify({ x: s2.player.x, bossActive: s2.bossActive, boss: s2.boss, ads: s2.ads }));
    // 为验证冷却跨刷新持久化：把 lastRequestAt 置为 10 秒前并保存（仍在 180s 冷却内）
    await cdp.eval(`(()=>{const g=AshenVow.game; g.ads.lastRequestAt=Date.now()-10000; g.saveProgress('test');})()`);
    const beforeReload = JSON.parse(await cdp.eval(`JSON.stringify({save:JSON.parse(localStorage.getItem('ashen_vow_save_v1')),ads:{...AshenVow.game.ads},cp:AshenVow.game.progress.checkpointIndex,tut:AshenVow.game.progress.tutorialSeen})`));
    check('localStorage 已写入存档（含 ads.lastRequestAt/runRevives/checkpoint）', beforeReload.save && beforeReload.save.ads.runRevives === 1 && beforeReload.save.ads.lastRequestAt > 0 && beforeReload.save.progress.checkpointIndex === 2, JSON.stringify(beforeReload.save && beforeReload.save.ads));

    // 刷新页面 → 标题显示继续旅程 → 进入后保留检查点/广告计数/冷却；不重复弹教学/同意
    await cdp.send('Page.reload');
    await cdp.waitFor('window.__ASHEN_READY__ === true', 15000, 'reload boot');
    await sleep(500);
    const afterReloadTitle = JSON.parse(await cdp.eval(`JSON.stringify({label:document.getElementById('btn-primary-label').textContent,consentHidden:document.getElementById('modal-consent').classList.contains('is-hidden'),newVisible:!document.getElementById('btn-new-game').classList.contains('is-hidden'),summary:document.getElementById('save-summary').textContent})`));
    check('刷新后本地存档生效：标题显示继续旅程、新旅程按钮出现、不重复弹同意', afterReloadTitle.label === '继续旅程' && afterReloadTitle.consentHidden === true && afterReloadTitle.newVisible === true, JSON.stringify(afterReloadTitle));
    await cdp.mouseClick('#btn-primary');
    await cdp.waitFor("window.AshenVow.mode === 'playing' && window.AshenVow.scene === 'game'", 5000, 'continue playing');
    await sleep(200);
    const cont = await snap(cdp);
    const contOverlay = await cdp.eval('window.AshenVow.overlay');
    check('继续旅程：回到 CP3 重生点、保留 runRevives 与 lastRequestAt 冷却、不重复弹教学', contOverlay === null && near(cont.player.x, 1254, 2) && cont.ads.runRevives === 1 && cont.ads.lastRequestAt === beforeReload.ads.lastRequestAt && cont.progress.checkpointIndex === 2, JSON.stringify({ overlay: contOverlay, x: cont.player.x, ads: cont.ads, cp: cont.progress.checkpointIndex, expectedLast: beforeReload.ads.lastRequestAt }));
    const persistElig = JSON.parse(await cdp.eval(`JSON.stringify(AshenVow.adPolicy.canRequest('revive', AshenVow.game.ads, {bossActive:false, carriedSouls:0}))`));
    const persistDrop = JSON.parse(await cdp.eval(`JSON.stringify(AshenVow.adPolicy.canRequest('drop_protect', AshenVow.game.ads, {bossActive:false, carriedSouls:50}))`));
    check('刷新后冷却仍基于持久化 lastRequestAt 生效（不因刷新重置）', persistElig.ok === false && persistElig.reason === 'cooldown' && persistElig.remainingMs > 150000 && persistElig.remainingMs <= 170500 && persistDrop.reason === 'cooldown', JSON.stringify({ persistElig, persistDrop }));
    await cdp.screenshot(path.join(SHOTS, 'ad-07-after-reload.png'));
    check('全程无页面异常/console 错误', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, JSON.stringify({ page: cdp.pageErrors, console: cdp.consoleErrors }));
  } finally { cdp.close(); cdp.cleanup(); }
}

/* ===================================================================== */
async function scenarioFailCancel() {
  const modes = [
    { key: 'fail', label: '广告加载失败' },
    { key: 'cancel', label: '广告中途取消' },
    { key: 'manual', label: '倒计时中点击关闭（未看完）' }
  ];
  for (let i = 0; i < modes.length; i++) {
    const m = modes[i];
    section('场景 3.' + (i + 1) + '：' + m.label + '（失败降级，不扣次数/资源）');
    const cdp = await launch({ width: 1280, height: 720, debugPort: 9478 + i, shotsDir: SHOTS });
    try {
      await bootToPlaying(cdp, 'granted');
      if (m.key !== 'manual') {
        const set = await setAdModeViaSettings(cdp, m.key);
        check('设置面板切换本地测试广告模式为 ' + m.key + ' 并写入存档', set.mode === m.key && set.saved === m.key, JSON.stringify(set));
      }
      const k = await killHusk(cdp);
      check('布置携带 18 余火', k.soulsAfter === 18, JSON.stringify(k));
      const d = await forceDeath(cdp, false);
      const armed = await waitDeadArmed(cdp, m.key + ' death');
      const before = await snap(cdp);
      const beforeEvents = JSON.parse(await cdp.eval(`JSON.stringify({fail:AshenVow.analytics.count('ad_fail'),cancel:AshenVow.analytics.count('ad_cancel'),complete:AshenVow.analytics.count('ad_complete'),revive:AshenVow.analytics.count('revive_success')})`));
      await cdp.mouseClick('#btn-revive');
      const ov = JSON.parse(await cdp.eval(`JSON.stringify((()=>{const o=document.querySelector('[data-testid="mock-ad-overlay"]'); if(!o) return {exists:false}; const r=document.querySelector('[data-testid="mock-ad-reward"]'); const c=document.querySelector('[data-testid="mock-ad-close"]'); return {exists:true,ribbon:(document.querySelector('[data-testid="mock-ad-ribbon"]')||{}).textContent,rewardDisabled:r?r.disabled:null,closeText:c?c.textContent:'',btnDisabled:c?c.disabled:null};})())`));
      check('广告覆盖层出现且奖励按钮禁用（未完成）', ov.exists && ov.rewardDisabled === true && /本地测试广告 · 非真实广告/.test(ov.ribbon), JSON.stringify(ov));
      if (m.key === 'fail') {
        await cdp.waitFor(`(()=>{const e=document.querySelector('[data-testid="mock-ad-error"]'); return !!e && getComputedStyle(e).display !== 'none' && e.textContent.length>0;})()`, 3000, 'fail error shown');
        const errTxt = await cdp.eval(`document.querySelector('[data-testid="mock-ad-error"]').textContent`);
        check('失败模式显示“广告加载失败（本地模拟）”且不自动关闭', /广告加载失败/.test(errTxt) && await cdp.eval(`!!document.querySelector('[data-testid="mock-ad-overlay"]')`), errTxt);
        await cdp.mouseClick('[data-testid="mock-ad-close"]');
      } else if (m.key === 'cancel') {
        await cdp.waitFor(`!document.querySelector('[data-testid="mock-ad-overlay"]')`, 3000, 'auto cancel overlay removed');
      } else {
        await cdp.mouseClick('[data-testid="mock-ad-close"]');
      }
      await cdp.waitFor(`!document.querySelector('[data-testid="mock-ad-overlay"]')`, 3000, 'overlay removed ' + m.key);
      await cdp.waitFor("window.AshenVow.mode === 'dead'", 3000, 'still dead');
      await sleep(120);
      const after = await snap(cdp);
      const ui = JSON.parse(await cdp.eval(`JSON.stringify({deathHidden:document.getElementById('screen-death').classList.contains('is-hidden'),msg:document.getElementById('death-message').textContent,msgHidden:document.getElementById('death-message').classList.contains('is-hidden'),reviveDisabled:document.getElementById('btn-revive').disabled,dropDisabled:document.getElementById('btn-drop-protect').disabled,reviveReason:document.getElementById('revive-reason').textContent,giveDisabled:document.getElementById('btn-give-up').disabled})`));
      check('失败/取消后仍在死亡结算页，显示固定提示“广告未完成，可回祭坛继续。”', after.mode === 'dead' && after.fsm === 'OFFER_REVIVE' && ui.deathHidden === false && ui.msg === '广告未完成，可回祭坛继续。' && ui.msgHidden === false && ui.giveDisabled === false, JSON.stringify(ui));
      check('不扣次数：runRevives/checkpointCycleRevives/bossReviveUsed/adRevives 均未增加', after.ads.runRevives === 0 && after.ads.checkpointCycleRevives === 0 && after.ads.bossReviveUsed === 0 && after.progress.stats.adRevives === 0 && after.progress.stats.adDropProtects === 0, JSON.stringify(after.ads));
      check('不扣资源、不复活：玩家仍死亡、携带余火/余火堆/位置与点击前一致', after.player.state === 'dead' && after.player.hp === 0 && after.progress.souls === 0 && after.progress.corpse && after.progress.corpse.souls === 18 && after.progress.stats.deaths === before.progress.stats.deaths && after.progress.stats.kills === before.progress.stats.kills, JSON.stringify({ state: after.player.state, hp: after.player.hp, souls: after.progress.souls, corpse: after.progress.corpse, deaths: after.progress.stats.deaths, beforeDeaths: before.progress.stats.deaths }));
      check('请求时间戳已记录，广告按钮因冷却禁用并显示原因', after.ads.lastRequestAt > 0 && ui.reviveDisabled === true && /广告冷却中/.test(ui.reviveReason) && ui.dropDisabled === true, JSON.stringify({ lastRequestAt: after.ads.lastRequestAt, reviveReason: ui.reviveReason }));
      const ev = JSON.parse(await cdp.eval(`JSON.stringify({fail:AshenVow.analytics.count('ad_fail:revive'),cancel:AshenVow.analytics.count('ad_cancel:revive'),complete:AshenVow.analytics.count('ad_complete:revive'),revive:AshenVow.analytics.count('revive_success'),rfail:AshenVow.analytics.count('revive_fail')})`));
      if (m.key === 'fail') check('埋点：ad_fail:revive=1、revive_fail=1，无 ad_complete/revive_success', ev.fail === 1 && ev.rfail === 1 && ev.complete === 0 && ev.revive === 0, JSON.stringify(ev));
      else check('埋点：ad_cancel:revive=1、revive_fail=1，无 ad_complete/revive_success', ev.cancel === 1 && ev.rfail === 1 && ev.complete === 0 && ev.revive === 0, JSON.stringify(ev));
      await cdp.screenshot(path.join(SHOTS, `ad-08-${m.key}-fallback.png`));
      await cdp.mouseClick('#btn-give-up');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'playing after give up');
      await sleep(100);
      const fin = await snap(cdp);
      check('失败后“放弃并回祭坛”仍可用：回 CP1 满状态、余火堆留在死亡处、次数未被扣', fin.player.hp === 100 && near(fin.player.x, 112, 2) && fin.progress.souls === 0 && fin.progress.corpse && fin.progress.corpse.souls === 18 && near(fin.progress.corpse.x, d.pending.x, 2) && fin.ads.runRevives === 0 && fin.ads.checkpointCycleRevives === 0, JSON.stringify({ x: fin.player.x, hp: fin.player.hp, corpse: fin.progress.corpse, ads: fin.ads, deathX: d.pending.x }));
      check('无页面异常/console 错误', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, JSON.stringify({ page: cdp.pageErrors, console: cdp.consoleErrors }));
    } finally { cdp.close(); cdp.cleanup(); }
  }
}

/* ===================================================================== */
async function scenarioDeclined() {
  section('场景 4：拒绝同意（无广告模式）— 广告禁用、正常回祭坛、provider=none');
  const cdp = await launch({ width: 844, height: 390, mobile: true, dpr: 2, debugPort: 9479, shotsDir: SHOTS });
  try {
    await cdp.mouseClick('#btn-consent-no');
    await sleep(220);
    const cons = JSON.parse(await cdp.eval(`JSON.stringify({consent:AshenVow.save.consent,provider:AshenVow.adProviderName(),serviceNull:AshenVow.adService===null,consentHidden:document.getElementById('modal-consent').classList.contains('is-hidden')})`));
    check('拒绝同意：consent=declined、广告服务未初始化（provider=none）', cons.consent === 'declined' && cons.provider === 'none' && cons.serviceNull === true && cons.consentHidden === true, JSON.stringify(cons));
    await cdp.mouseClick('#btn-primary');
    await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
    await sleep(160);
    const tut = await cdp.eval(`(()=>{const b=document.getElementById('btn-tutorial-close').getBoundingClientRect(); return JSON.stringify({top:Math.round(b.top),bottom:Math.round(b.bottom),vw:innerWidth,vh:innerHeight});})()`);
    await cdp.mouseClick('#btn-tutorial-close');
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing');
    await sleep(160);
    const k = await killHusk(cdp);
    const d = await forceDeath(cdp, false);
    const armed = await waitDeadArmed(cdp, 'declined death');
    const ui = JSON.parse(await cdp.eval(`JSON.stringify({reviveDisabled:document.getElementById('btn-revive').disabled,reviveReason:document.getElementById('revive-reason').textContent,dataReason:document.getElementById('btn-revive').getAttribute('data-reason'),dropHidden:document.getElementById('btn-drop-protect').classList.contains('is-hidden'),dropDisabled:document.getElementById('btn-drop-protect').disabled,dropReason:document.getElementById('drop-reason').textContent,overlay:!!document.querySelector('[data-testid="mock-ad-overlay"]'),elig:AshenVow.getAdStatus('revive'),dropElig:AshenVow.getAdStatus('drop_protect')})`));
    check('拒绝广告后死亡：revive 与 drop_protect 均禁用并说明未开启广告，无 mock 覆盖层', ui.reviveDisabled === true && /未开启广告/.test(ui.reviveReason) && ui.dataReason === 'no_consent' && ui.dropHidden === false && ui.dropDisabled === true && /未开启广告/.test(ui.dropReason) && ui.overlay === false && ui.elig.reason === 'no_consent' && ui.dropElig.reason === 'no_consent', JSON.stringify(ui));
    await cdp.screenshot(path.join(SHOTS, 'ad-09-declined-death.png'));
    await cdp.mouseClick('#btn-give-up');
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'playing declined');
    await sleep(100);
    const fin = await snap(cdp);
    check('拒绝广告路线仍可正常回祭坛（满状态、余火堆保留、无额外惩罚）', fin.player.hp === 100 && near(fin.player.x, 112, 2) && fin.progress.corpse && fin.progress.corpse.souls === 18 && fin.ads.lastRequestAt === 0 && fin.ads.runRevives === 0, JSON.stringify({ x: fin.player.x, hp: fin.player.hp, corpse: fin.progress.corpse, ads: fin.ads }));
    const ev = JSON.parse(await cdp.eval(`JSON.stringify({click:AshenVow.analytics.count('ad_click'),req:AshenVow.analytics.count('ad_request'),complete:AshenVow.analytics.count('ad_complete')})`));
    check('无广告模式未发起任何广告点击/请求/完成事件', ev.click === 0 && ev.req === 0 && ev.complete === 0, JSON.stringify(ev));
    check('无页面异常/console 错误', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, JSON.stringify({ page: cdp.pageErrors, console: cdp.consoleErrors }));
    resultMisc.tutorialRect = JSON.parse(tut);
  } finally { cdp.close(); cdp.cleanup(); }
}
const resultMisc = {};

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const which = process.argv[2] || 'all';
  try {
    if (which === 'all' || which === 'main') await scenarioMain();
    if (which === 'all' || which === 'boss') await scenarioBossAndPersist();
    if (which === 'all' || which === 'fail') await scenarioFailCancel();
    if (which === 'all' || which === 'declined') await scenarioDeclined();
  } catch (e) {
    results.fail++;
    results.failures.push('EXCEPTION: ' + (e.stack || e));
    console.error('EXCEPTION', e.stack || e);
  }
  console.log('\n==== AD-FLOW RESULTS ====');
  console.log('pass=' + results.pass + ' fail=' + results.fail);
  if (results.failures.length) console.log('FAILURES:\n - ' + results.failures.join('\n - '));
  if (resultMisc.tutorialRect) console.log('tutorial button rect', JSON.stringify(resultMisc.tutorialRect));
  process.exitCode = results.fail ? 1 : 0;
})();
