/**
 * v1.2 浏览器交互 E2E（真实点击，QA 句柄仅测试用）：
 *   营地 6 页签 / 武器升级与装备 / 技能升级 / 皮肤与特效切换 / 7 日签到领取 / 每日试炼进入与结算 /
 *   章节选择进入 ch1、通关后解锁 ch2 / 章节结算继续征程 / 无广告可通关路线不依赖广告。
 * 运行：node tests/e2e/v12-flows.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { launch, sleep, startFileServer } = require('./harness');
const ROOT = path.resolve(__dirname, '..', '..');
const SHOTS = path.join(ROOT, 'tests', 'qa', 'shots');
const res = { pass: 0, fail: 0, failures: [] };
function ok(name, cond, extra) {
  if (cond) { res.pass++; console.log('  ok  ' + name); }
  else { res.fail++; res.failures.push(name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); }
}
const FAKE_TAP = `(function(){window.__tapCalls={create:0,load:0,show:0,args:[]};window.tap={createRewardedVideoAd:function(o){window.__tapCalls.create++;window.__tapCalls.args.push(o);var c={};var ad={onLoad:function(f){c.l=f},onError:function(f){c.e=f},onClose:function(f){c.c=f},load:function(){return Promise.resolve()},show:function(){setTimeout(function(){c.c&&c.c({isEnded:true})},50);return Promise.resolve()},destroy:function(){}};return ad;}};})();`;

(async () => {
  const srv = await startFileServer(ROOT, 8173);
  const cdp = await launch({ port: 8173, debugPort: 9512, width: 1280, height: 720, mobile: false, clearStorage: false, shotsDir: SHOTS });
  try {
    await cdp.eval(FAKE_TAP);
    await cdp.mouseClick('#btn-consent-yes');
    await sleep(240);
    // BUG-V12-12：新鲜档入口红点 + 页签红点 2（征程/活动） + seen 持久化
    const entryDots0 = JSON.parse(await cdp.eval(`JSON.stringify({title:!document.querySelector('#btn-title-camp .red-dot').classList.contains('is-hidden'), hud:!document.querySelector('#btn-camp-hud .red-dot').classList.contains('is-hidden'), pause:!document.querySelector('#btn-pause-camp .red-dot').classList.contains('is-hidden')})`));
    ok('BUG-V12-12 红点：新鲜档标题/HUD/暂停菜单营地入口均显示红点', entryDots0.title && entryDots0.hud && entryDots0.pause, entryDots0);
    // 标题进入营地
    await cdp.mouseClick('#btn-title-camp');
    await cdp.waitFor("window.AshenVow.overlay === 'camp'", 3000, 'camp');
    await sleep(200);
    const dots0 = JSON.parse(await cdp.eval(`JSON.stringify({visible:Array.from(document.querySelectorAll('#camp-tabs .red-dot')).filter(function(d){return !d.classList.contains('is-hidden');}).map(function(d){return d.parentElement.getAttribute('data-camp-tab');}), total:document.querySelectorAll('#camp-tabs .red-dot').length})`));
    ok('BUG-V12-12 红点：新鲜档营地 6 页签含红点元素，可见 2 个（征程/活动）', dots0.total === 6 && JSON.stringify(dots0.visible) === JSON.stringify(['chapters','activity']), dots0);
    // 访问活动页签 → 活动红点消失；访问征程页签 → 征程红点消失
    await cdp.mouseClick('[data-camp-tab="activity"]'); await sleep(150);
    const actDot0 = await cdp.eval("document.querySelector('[data-camp-tab=\"activity\"] .red-dot').classList.contains('is-hidden')");
    await cdp.mouseClick('[data-camp-tab="chapters"]'); await sleep(150);
    const chDot0 = await cdp.eval("document.querySelector('[data-camp-tab=\"chapters\"] .red-dot').classList.contains('is-hidden')");
    ok('BUG-V12-12 红点：访问活动/征程页签后对应红点立即清除', actDot0 === true && chDot0 === true, { actDot0, chDot0 });
    await cdp.mouseClick('#btn-camp-back'); await sleep(220);
    const seenAfter = JSON.parse(await cdp.eval(`JSON.stringify({titleDot:!document.querySelector('#btn-title-camp .red-dot').classList.contains('is-hidden'), hudDot:!document.querySelector('#btn-camp-hud .red-dot').classList.contains('is-hidden'), seen:(JSON.parse(localStorage.getItem('ashen_vow_save_v1')||'{}').ui||{}).campSeen||{}})`));
    ok('BUG-V12-12 红点：全部已读后关闭营地，入口红点隐藏且 seen 写入存档', seenAfter.titleDot === false && seenAfter.hudDot === false && typeof seenAfter.seen.chapters === 'string' && seenAfter.seen.chapters.length > 0 && typeof seenAfter.seen.activity === 'string' && seenAfter.seen.activity.length > 0, seenAfter);
    // 刷新页面：seen 持久化，入口红点保持隐藏；重新进入营地继续后续流程
    await cdp.eval('location.reload()');
    await cdp.waitFor('window.__ASHEN_READY__ === true', 10000, 'reload ready');
    await sleep(350);
    const entryAfterReload = JSON.parse(await cdp.eval(`JSON.stringify({title:!document.querySelector('#btn-title-camp .red-dot').classList.contains('is-hidden'), hud:!document.querySelector('#btn-camp-hud .red-dot').classList.contains('is-hidden'), seen:(JSON.parse(localStorage.getItem('ashen_vow_save_v1')||'{}').ui||{}).campSeen||{}})`));
    ok('BUG-V12-12 红点：刷新后 seen 持久化，入口红点保持隐藏', entryAfterReload.title === false && entryAfterReload.hud === false && !!entryAfterReload.seen.chapters && !!entryAfterReload.seen.activity, entryAfterReload);
    await cdp.eval(FAKE_TAP);
    await cdp.mouseClick('#btn-title-camp');
    await cdp.waitFor("window.AshenVow.overlay === 'camp'", 3000, 'camp reopened');
    await sleep(200);
    const dotsReopen = await cdp.eval("Array.from(document.querySelectorAll('#camp-tabs .red-dot')).filter(function(d){return !d.classList.contains('is-hidden');}).length");
    ok('BUG-V12-12 红点：刷新后重开营地无未读红点', dotsReopen === 0, dotsReopen);
    // 给足资源（模拟已获得余火/材料；非广告/非付费）
    await cdp.eval(`(()=>{const p=AshenVow.save.progress; p.souls=1000; p.materials.ember_crystal=200; p.materials.shadow_dust=100; p.materials.frost_shard=100; p.materials.skill_shard=100; AshenVow.renderCamp('weapons'); return true;})()`);
    await sleep(160);
    // 武器升级
    const wBefore = JSON.parse(await cdp.eval("JSON.stringify({lv:AshenVow.save.progress.weapons.level.ember_longsword, souls:AshenVow.save.progress.souls, mat:AshenVow.save.progress.materials.ember_crystal})"));
    await cdp.mouseClick('[data-camp-action="upgrade-weapon"][data-id="ember_longsword"]');
    await sleep(200);
    const wAfter = JSON.parse(await cdp.eval("JSON.stringify({lv:AshenVow.save.progress.weapons.level.ember_longsword, souls:AshenVow.save.progress.souls, mat:AshenVow.save.progress.materials.ember_crystal, toast:document.getElementById('toast-stack').innerText})"));
    ok('营地·武器升级：余烬长剑 Lv1→2，扣余火 120 + 熔火晶 20，toast 提示', wBefore.lv === 1 && wAfter.lv === 2 && wAfter.souls === wBefore.souls - 120 && wAfter.mat === wBefore.mat - 20 && /升级完成/.test(wAfter.toast), { wBefore, wAfter });

    // 战技升级
    await cdp.mouseClick('[data-camp-tab="skills"]'); await sleep(160);
    await cdp.mouseClick('[data-camp-action="upgrade-skill"][data-id="ember_slash"]'); await sleep(200);
    const sAfter = JSON.parse(await cdp.eval("JSON.stringify({lv:AshenVow.save.progress.skills.ember_slash, shard:AshenVow.save.progress.materials.skill_shard, souls:AshenVow.save.progress.souls})"));
    ok('营地·战技升级：余烬斩 Lv1→2，扣余火 100 + 技能结晶 5', sAfter.lv === 2 && sAfter.shard === 95 && sAfter.souls === wAfter.souls - 100, sAfter);

    // 外观：给拥有权后装备皮肤/特效
    await cdp.eval(`(()=>{const p=AshenVow.save.progress; p.skins.owned.push('ashen_wanderer'); p.fxSkins.owned.push('fx_frost_azure'); AshenVow.renderCamp('appearance'); return true;})()`);
    await sleep(150);
    await cdp.mouseClick('[data-camp-action="equip-skin"][data-id="ashen_wanderer"]'); await sleep(180);
    const sk1 = JSON.parse(await cdp.eval("JSON.stringify({eq:AshenVow.save.progress.skins.equipped, playerSkin:AshenVow.game.player.skinDef().id})"));
    ok('营地·外观：装备灰烬旅人皮肤后进度与玩家外观同步切换', sk1.eq === 'ashen_wanderer' && sk1.playerSkin === 'ashen_wanderer', sk1);
    await cdp.eval("document.querySelector('[data-camp-action=\"equip-fx\"][data-id=\"fx_frost_azure\"]').scrollIntoView({block:'center'})"); await sleep(120);
    await cdp.mouseClick('[data-camp-action="equip-fx"][data-id="fx_frost_azure"]'); await sleep(180);
    const fx1 = JSON.parse(await cdp.eval("JSON.stringify({eq:AshenVow.save.progress.fxSkins.equipped, palette:AshenVow.game.fx.fxSkin})"));
    ok('营地·外观：装备霜蓝寒焰特效后刀光色板切换', fx1.eq === 'fx_frost_azure' && fx1.palette && fx1.palette.slash === '#7df9ff', fx1);

    // 签到
    await cdp.mouseClick('[data-camp-tab="activity"]'); await sleep(160);
    const siBefore = JSON.parse(await cdp.eval("JSON.stringify({souls:AshenVow.save.progress.souls, mat:AshenVow.save.progress.materials.ember_crystal, key:localStorage.getItem('ashen_vow_consent_v1')})"));
    await cdp.eval("document.querySelector('[data-camp-action=\"signin-claim\"]').scrollIntoView({block:'center'})"); await sleep(120);
    await cdp.mouseClick('[data-camp-action="signin-claim"]'); await sleep(220);
    const siAfter = JSON.parse(await cdp.eval("JSON.stringify({streak:AshenVow.save.progress.signIn.streak, last:AshenVow.save.progress.signIn.lastDate, souls:AshenVow.save.progress.souls, mat:AshenVow.save.progress.materials.ember_crystal, toast:document.getElementById('toast-stack').innerText, btnDisabled:document.querySelector('[data-camp-action=signin-claim]').disabled})"));
    ok('营地·7 日签到：领取第 1 天（余火 +80 + 熔火晶 +10）、记录本地日期与连续 1 天、按钮置灰', siAfter.streak === 1 && /^\d{4}-\d{2}-\d{2}$/.test(siAfter.last) && siAfter.souls === siBefore.souls + 80 && siAfter.mat === siBefore.mat + 10 && /签到成功/.test(siAfter.toast) && siAfter.btnDisabled === true, { siBefore, siAfter });
    const actDotAfterClaim = await cdp.eval("document.querySelector('[data-camp-tab=\"activity\"] .red-dot').classList.contains('is-hidden')");
    ok('BUG-V12-12 红点：签到领取后活动页签不重新冒红点（当前状态已读）', actDotAfterClaim === true, actDotAfterClaim);

    // 试炼进入 → 通关结算
    const trPre = JSON.parse(await cdp.eval("JSON.stringify({attempts:AshenVow.save.progress.trials.attemptsUsed, date:AshenVow.save.progress.trials.date, mods:AV.Activities.trialModifiers(AV.Activities.dateKey(Date.now())).map(m=>m.id), today:AV.Activities.dateKey(Date.now())})"));
    const AV_DATE_TODAY = trPre.today;
    await cdp.mouseClick('[data-camp-action="trial-start"]');
    await sleep(600);
    if (await cdp.eval("window.AshenVow.overlay === 'tutorial'")) { await cdp.mouseClick('#btn-tutorial-close'); await sleep(250); }
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'trial playing');
    const trRun = JSON.parse(await cdp.eval(`JSON.stringify({chapter:AshenVow.game.chapterId, trial:!!AshenVow.game.trial, mods:AshenVow.game.trialMods&&AshenVow.game.trialMods.ids, attempts:AshenVow.save.progress.trials.attemptsUsed, date:AshenVow.save.progress.trials.date})`));
    ok('每日试炼：从营地进入（第 1 章场地 + 今日 2 词条生效 + 次数 0→1）', trRun.chapter === 'ch1' && trRun.trial === true && trRun.mods.length === 2 && trRun.attempts === trPre.attempts + 1 && trRun.date === AV_DATE_TODAY, { trPre, trRun });
    // 直接推进终点通关试炼
    await cdp.eval(`(()=>{const g=AshenVow.game; g.player.x=(g.world.clearX||1330)+5; g.hitstopMs=0; g.slowmo=null; return true;})()`);
    await cdp.waitFor("window.AshenVow.overlay === 'chapter_clear'", 4000, 'trial clear');
    await sleep(200);
    const trClear = JSON.parse(await cdp.eval(`JSON.stringify({kicker:document.getElementById('chapter-clear-kicker').textContent,title:document.getElementById('chapter-clear-title').textContent,rewards:document.getElementById('chapter-clear-rewards').innerText,clears:AshenVow.save.progress.stats.trialClears,lastClear:AshenVow.save.progress.trials.lastClearDate,ch1Clear:AshenVow.save.progress.chapters.ch1.cleared})`));
    ok('每日试炼结算：显示试炼结算/奖励，trialClears=1，不误记为第 1 章首通', /TRIAL CLEAR/.test(trClear.kicker) && /余火试炼完成/.test(trClear.title) && /余火 ×60/.test(trClear.rewards) && /熔火晶|幽影尘|霜晶/.test(trClear.rewards) && trClear.clears === 1 && trClear.lastClear === AV_DATE_TODAY && trClear.ch1Clear === false, trClear);
    await cdp.mouseClick('#btn-chapter-camp'); // 试炼结算回营地
    await cdp.waitFor("window.AshenVow.overlay === 'camp'", 4000, 'camp after trial');
    await sleep(200);

    // 征程：进入 ch1
    await cdp.mouseClick('[data-camp-tab="chapters"]'); await sleep(150);
    const lockedCh2 = JSON.parse(await cdp.eval("JSON.stringify({disabled:!!document.querySelector('#camp-body [data-chapter=ch2] button[disabled]'), cards:document.querySelectorAll('#camp-body .camp-card').length})"));
    ok('征程：ch1 默认解锁、ch2 锁定并显示「通关第 1 章解锁」', lockedCh2.cards === 6 && lockedCh2.disabled === true, lockedCh2);
    await cdp.mouseClick('[data-camp-action="start-chapter"][data-chapter="ch1"]');
    await sleep(500);
    if (await cdp.eval("window.AshenVow.overlay === 'tutorial'")) { await cdp.mouseClick('#btn-tutorial-close'); await sleep(250); }
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'ch1 playing');
    const inCh1 = JSON.parse(await cdp.eval("JSON.stringify({chapter:AshenVow.game.chapterId, x:AshenVow.game.player.x, enemies:AshenVow.game.enemies.list.map(e=>e.type), tabs:!!document.getElementById('camp-body')})"));
    ok('征程进入第 1 章：ch1 加载、玩家在起点、波次 0 敌人（烬骸/投火侍从）', inCh1.chapter === 'ch1' && inCh1.x === 108 && inCh1.enemies.includes('husk') && inCh1.enemies.includes('acolyte'), inCh1);
    // 通关 ch1 → 结算 → 前往下一章
    await cdp.eval(`(()=>{const g=AshenVow.game; g.chapterRun={startedAt:0,deaths:0,hits:0,playTime:0}; g.time=30; g.player.x=(g.world.clearX||1330)+5; g.hitstopMs=0; g.slowmo=null; return true;})()`);
    await cdp.waitFor("window.AshenVow.overlay === 'chapter_clear'", 4000, 'ch1 clear');
    await sleep(220);
    const chClear = JSON.parse(await cdp.eval(`JSON.stringify({title:document.getElementById('chapter-clear-title').textContent,rank:document.getElementById('chapter-clear-rank').textContent,rewards:document.getElementById('chapter-clear-rewards').innerText,nextLabel:document.getElementById('btn-chapter-next').querySelector('.btn-main').textContent,cleared:AshenVow.save.progress.chapters.ch1.cleared,weapon:AshenVow.save.progress.weapons.owned,activeChapter:AshenVow.save.progress.activeChapter})`));
    ok('章节首通：结算 S 评、首通奖励（余火/熔火晶/赤焰双刃）、ch2 解锁', chClear.cleared === true && chClear.rank === 'S' && /首通奖励/.test(chClear.rewards) && /赤焰双刃/.test(chClear.rewards) && chClear.weapon.includes('cinder_twins') && chClear.activeChapter === 'ch2' && /前往下一章/.test(chClear.nextLabel), chClear);
    await cdp.mouseClick('#btn-chapter-next');
    await sleep(500);
    if (await cdp.eval("window.AshenVow.overlay === 'tutorial'")) { await cdp.mouseClick('#btn-tutorial-close'); await sleep(250); }
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'ch2 playing');
    const inCh2 = JSON.parse(await cdp.eval("JSON.stringify({chapter:AshenVow.game.chapterId, enemies:AshenVow.game.enemies.list.map(e=>e.type), x:AshenVow.game.player.x, worldHazards:AshenVow.game.hazards.map(h=>h.kind)})"));
    ok('继续征程进入第 2 章：独立地图/敌人（风火弩手）/横风飞弹机关', inCh2.chapter === 'ch2' && inCh2.enemies.includes('wind_bolter') && inCh2.worldHazards.includes('crosswind'), inCh2);
    // 武器切换（营地）：装备赤焰双刃并验证玩家武器变更
    await cdp.mouseClick('#btn-camp-hud'); await cdp.waitFor("window.AshenVow.overlay === 'camp'", 3000, 'camp in ch2'); await sleep(160);
    await cdp.mouseClick('[data-camp-tab="weapons"]'); await sleep(150);
    await cdp.mouseClick('[data-camp-action="equip-weapon"][data-id="cinder_twins"]'); await sleep(180);
    const eq = JSON.parse(await cdp.eval("JSON.stringify({eq:AshenVow.save.progress.weapons.equipped, playerWeapon:AshenVow.game.player.weapon().id})"));
    ok('营地·武器切换：装备赤焰双刃后玩家武器变为 cinder_twins', eq.eq === 'cinder_twins' && eq.playerWeapon === 'cinder_twins', eq);
    const wHp = JSON.parse(await cdp.eval("JSON.stringify({attackMul:AshenVow.game.player.weapon().attackMul.light1, heavyHits:AshenVow.game.player.weapon().heavyHits})"));
    ok('赤焰双刃差异生效：轻击 ×0.72、重击 2 段', wHp.attackMul === 0.72 && wHp.heavyHits === 2, wHp);
    await cdp.mouseClick('#btn-camp-back'); await sleep(200);
    ok('无页面/控制台异常', cdp.pageErrors.length === 0 && cdp.consoleErrors.filter(x => !/ERR_CONNECTION_RESET|ERR_SOCKET_NOT_CONNECTED/.test(x)).length === 0, { pe: cdp.pageErrors, ce: cdp.consoleErrors.slice(0, 3) });
  } finally { cdp.close(); cdp.cleanup(); await srv.close(); }
  console.log('\n==== V12-FLOWS RESULTS ====');
  console.log('pass=' + res.pass + ' fail=' + res.fail);
  if (res.failures.length) console.log('FAILURES:\n - ' + res.failures.join('\n - '));
  process.exitCode = res.fail ? 1 : 0;
})().catch((e) => { console.error('FATAL', e && e.stack || e); process.exitCode = 1; });
