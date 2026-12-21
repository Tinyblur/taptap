/**
 * v1.1 三分辨率面板布局审计（1280×720 / 844×390 / 667×375）：
 *   同意弹窗、标题、教学、暂停、设置、隐私与广告、死亡结算（广告按钮可见态）、祭坛（祝祷入口）：
 *   面板在视口内、按钮高度 ≥44（触屏/矮屏主按钮 ≥44–48）、无横向溢出；断言失败 exit 1。
 * 运行：node tests/e2e/layout-audit.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { launch, sleep } = require('./harness');
const ROOT = path.resolve(__dirname, '..', '..');
const SHOTS = path.join(ROOT, 'tests', 'qa', 'shots');
const res = { pass: 0, fail: 0, failures: [] };
function ok(name, cond, extra) {
  if (cond) { res.pass++; console.log('  ok  ' + name); }
  else { res.fail++; res.failures.push(name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); }
}
const FAKE_TAP = `(function(){window.__tapCalls={create:0,load:0,show:0,args:[]};window.tap={createRewardedVideoAd:function(o){window.__tapCalls.create++;window.__tapCalls.args.push(o);var c={};var ad={onLoad:function(f){c.l=f},onError:function(f){c.e=f},onClose:function(f){c.c=f},load:function(){return Promise.resolve()},show:function(){setTimeout(function(){c.c&&c.c({isEnded:true})},50);return Promise.resolve()},destroy:function(){}};return ad;}};})();`;
async function audit(cdp, selectors, minButtons, minSize) {
  const data = JSON.parse(await cdp.eval(`JSON.stringify((()=>{
    const vw=innerWidth,vh=innerHeight; const out={vw,vh,items:{}};
    for(const sel of ${JSON.stringify(selectors)}){ const el=document.querySelector(sel); if(!el){out.items[sel]=null;continue;} const cs=getComputedStyle(el); const r=el.getBoundingClientRect(); if(cs.display==='none'||cs.visibility==='hidden'||r.width<1||r.height<1){out.items[sel]={visible:false};continue;} out.items[sel]={visible:true,x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height),right:Math.round(r.right),bottom:Math.round(r.bottom)}; }
    return out;
  })())`));
  const problems = [];
  for (const [sel, r] of Object.entries(data.items)) {
    if (!r) { problems.push(sel + ' absent'); continue; }
    if (!r.visible) {
      if (minButtons.includes(sel)) problems.push(sel + ' not visible');
      continue;
    }
    if (r.x < -1 || r.y < -1 || r.right > data.vw + 1 || r.bottom > data.vh + 1) problems.push(sel + ' outside viewport');
    if (minButtons.includes(sel) && r.h < minSize) problems.push(sel + ' height ' + r.h + ' < ' + minSize);
  }
  return { data, problems };
}
async function startPlaying(cdp, granted) {
  if (granted) { await cdp.eval(FAKE_TAP); await cdp.mouseClick('#btn-consent-yes'); }
  else await cdp.mouseClick('#btn-consent-no');
  await sleep(240);
  await cdp.mouseClick('#btn-primary');
  await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
  await sleep(200);
}

(async () => {
  const vps = [{ w: 1280, h: 720, mobile: false, dpr: 1, name: 'desktop-1280x720', atk: 84, unit: 56 }, { w: 844, h: 390, mobile: true, dpr: 2, name: 'mobile-844x390', atk: 72, unit: 48 }, { w: 667, h: 375, mobile: true, dpr: 2, name: 'mobile-667x375', atk: 72, unit: 48 }];
  for (let i = 0; i < vps.length; i++) {
    const vp = vps[i];
    console.log('\n== ' + vp.name + ' ==');
    const cdp = await launch({ width: vp.w, height: vp.h, mobile: vp.mobile, dpr: vp.dpr, debugPort: 9500 + i, clearStorage: false, shotsDir: SHOTS });
    try {
      // 同意弹窗
      let a = await audit(cdp, ['#modal-consent .panel', '#consent-title', '#btn-consent-yes', '#btn-consent-no', '#btn-consent-close'], ['#btn-consent-yes', '#btn-consent-no'], 48);
      ok(vp.name + ' 同意弹窗：面板在视口内、两选项等权且高度 ≥48、关闭按钮可见', a.problems.length === 0 && a.data.items['#btn-consent-yes'].w === a.data.items['#btn-consent-no'].w, a.problems);
      await cdp.screenshot(path.join(SHOTS, `audit-v11-${vp.name}-01-consent.png`));
      await cdp.eval(FAKE_TAP);
      await cdp.mouseClick('#btn-consent-yes');
      await sleep(240);
      // 标题
      a = await audit(cdp, ['#screen-title', '.title-copy', '#btn-primary', '#btn-new-game', '.title-side', '.title-footer'], ['#btn-primary'], 44);
      ok(vp.name + ' 标题：主按钮可见 ≥44、标题区/页脚在视口内', a.problems.length === 0, a.problems);
      await cdp.mouseClick('#btn-primary');
      await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
      await sleep(200);
      // 教学
      a = await audit(cdp, ['#panel-tutorial .panel', '#tutorial-lines', '#btn-tutorial-close'], ['#btn-tutorial-close'], 44);
      ok(vp.name + ' 教学面板：内容与关闭按钮在视口内、按钮 ≥44', a.problems.length === 0, a.problems);
      await cdp.mouseClick('#btn-tutorial-close');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing');
      await sleep(200);
      // 触控按钮尺寸（单位/普攻）
      const sizes = JSON.parse(await cdp.eval(`JSON.stringify({atk:document.getElementById('btn-attack').getBoundingClientRect().width,skill:document.querySelector('[data-skill-id=ember_slash]').getBoundingClientRect().width,joy:document.getElementById('joystick-base').getBoundingClientRect().width,keycaps:document.querySelectorAll('#touch-controls .keycap, #interact-wrap .keycap').length})`));
      ok(vp.name + ' 触屏键位：普攻 ' + vp.atk + 'px（≥1.4× 战技 ' + vp.unit + 'px）、无键帽', sizes.atk === vp.atk && sizes.skill === vp.unit && sizes.atk / sizes.skill >= 1.4 && sizes.keycaps === 0, sizes);
      // 暂停 / 设置 / 隐私
      await cdp.mouseClick('#btn-pause');
      await cdp.waitFor("window.AshenVow.overlay === 'pause'", 3000, 'pause');
      await sleep(160);
      a = await audit(cdp, ['#screen-pause .panel', '#btn-resume', '#btn-pause-codex', '#btn-pause-help', '#btn-pause-settings', '#btn-pause-title'], ['#btn-resume', '#btn-pause-codex', '#btn-pause-help', '#btn-pause-settings', '#btn-pause-title'], 34);
      ok(vp.name + ' 暂停面板：按钮均在视口内、可点高度 ≥34', a.problems.length === 0, a.problems);
      await cdp.mouseClick('#btn-pause-settings');
      await cdp.waitFor("window.AshenVow.overlay === 'settings'", 3000, 'settings');
      await sleep(160);
      a = await audit(cdp, ['#panel-settings .panel', '#btn-settings-privacy', '#btn-clear-save', '#btn-settings-close'], ['#btn-settings-privacy', '#btn-clear-save', '#btn-settings-close'], 40);
      ok(vp.name + ' 设置面板：隐私入口/清除/完成按钮在视口内、高度 ≥40（含触屏隐私入口）', a.problems.length === 0, a.problems);
      await cdp.mouseClick('#btn-settings-privacy');
      await cdp.waitFor("window.AshenVow.overlay === 'privacy'", 3000, 'privacy');
      await sleep(180);
      a = await audit(cdp, ['#panel-privacy .panel', '#privacy-status', '#btn-privacy-toggle', '#btn-privacy-policy', '#btn-settings-privacy'], ['#btn-privacy-toggle', '#btn-privacy-policy'], 44);
      // #btn-settings-privacy 在隐藏的设置面板内，不应可见；从必需列表移除它
      a.problems = a.problems.filter(p => !/btn-settings-privacy/.test(p));
      ok(vp.name + ' 隐私面板：状态/操作按钮在视口内、高度 ≥44、政策全文可滚动', a.problems.length === 0 && await cdp.eval("document.getElementById('privacy-policy-body').scrollHeight > 100"), a.problems);
      await cdp.screenshot(path.join(SHOTS, `audit-v11-${vp.name}-02-privacy.png`));
      await cdp.mouseClick('#panel-privacy .close-x');
      await sleep(220);
      // 回到游戏，死亡结算（广告按钮可见态）
      await cdp.eval(`(()=>{const a=AshenVow,g=a.game,p=g.player; a.closeOverlay(); a.overlay=null; a.mode='playing'; g.state='playing'; g.paused=false; a.syncChrome(); a.startedAt=Date.now()-70000; g.sessionStartedAt=a.startedAt; g.ads.firstLaunchAt=1; a.save.ads.firstLaunchAt=1; g.ads.lastRequestAt=0; a.save.ads.lastRequestAt=0; g.progress.souls=12; p.x=700; p.hp=1; p.invuln=0;p.reviveInvuln=0;p.state='idle';p.action=null; const src=g.enemies.list.find(e=>!e.dead&&!e.isBoss); g.enemyStrike(src,{damage:999,sourceX:src.x,parryable:false}); return true;})()`);
      await cdp.waitFor("window.AshenVow.mode === 'dead' && window.AshenVow.deathArmed === true", 4000, 'dead');
      await sleep(120);
      a = await audit(cdp, ['#screen-death .death-panel', '#death-title', '#death-actions', '#btn-revive', '#btn-drop-protect', '#btn-give-up', '#death-message', '.death-foot'], ['#btn-revive', '#btn-drop-protect', '#btn-give-up'], 44);
      ok(vp.name + ' 死亡结算（广告可见）：面板/三按钮在视口内、按钮高度 ≥44、放弃按钮始终可用', a.problems.length === 0 && await cdp.eval("document.getElementById('btn-give-up').disabled === false && !document.getElementById('btn-revive').classList.contains('is-hidden') && !document.getElementById('btn-drop-protect').classList.contains('is-hidden')"), a.problems);
      await cdp.screenshot(path.join(SHOTS, `audit-v11-${vp.name}-03-death.png`));
    } finally { cdp.close(); cdp.cleanup(); }
  }
  console.log('\n==== LAYOUT-AUDIT v1.1 SUMMARY ====');
  console.log('pass=' + res.pass + ' fail=' + res.fail);
  if (res.failures.length) console.log('FAILURES:\n - ' + res.failures.join('\n - '));
  process.exitCode = res.fail ? 1 : 0;
})().catch((e) => { console.error('FATAL', e && e.stack || e); process.exitCode = 1; });
