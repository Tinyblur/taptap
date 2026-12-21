/**
 * v1.1 三分辨率布局/交互审计（1280×720 / 844×390 / 667×375）：
 *   基础：同意/标题/教学/暂停/设置/隐私/死亡面板在视口内、按钮高度、无溢出；
 *   UED 走查回归：P0-1 摇杆区宽度/层级/命中/左列点击施放；P1-1 重燃+携带余火死亡面板首屏三按钮；
 *   P1-2 次级触控目标 44px 命中区（HUD/关闭 X ±20px elementFromPoint/click）；P1-3 隐私政策折叠文案/aria 同步；
 *   P2 余火殿堂触屏隐藏键位 chip、鼠标拖动摇杆不切 data-input。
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
const JS = (v) => JSON.stringify(v);
async function audit(cdp, selectors, minButtons, minSize) {
  const data = JSON.parse(await cdp.eval(`JSON.stringify((()=>{
    const vw=innerWidth,vh=innerHeight; const out={vw,vh,items:{}};
    for(const sel of ${JS(selectors)}){ const el=document.querySelector(sel); if(!el){out.items[sel]=null;continue;} const cs=getComputedStyle(el); const r=el.getBoundingClientRect(); if(cs.display==='none'||cs.visibility==='hidden'||r.width<1||r.height<1){out.items[sel]={visible:false};continue;} out.items[sel]={visible:true,x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height),right:Math.round(r.right),bottom:Math.round(r.bottom)}; }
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
async function hitInfo(cdp, selector) {
  return JSON.parse(await cdp.eval(`JSON.stringify((()=>{
    const el=document.querySelector(${JS(selector)}); if(!el) return {missing:true};
    const cs=getComputedStyle(el); const r=el.getBoundingClientRect();
    if(cs.display==='none'||cs.visibility==='hidden'||r.width<1) return {hidden:true};
    const cx=r.left+r.width/2, cy=r.top+r.height/2;
    const pts=[[0,0],[-20,0],[20,0],[0,-20],[0,20]];
    const out=pts.map(function(p){ const x=cx+p[0], y=cy+p[1]; const hit=document.elementFromPoint(x,y); return {dx:p[0],dy:p[1],hitId:hit?(hit.id||hit.className||hit.tagName):null,ok:!!(hit&&(hit===el||el.contains(hit)))}; });
    return {cx:Math.round(cx),cy:Math.round(cy),w:Math.round(r.width),h:Math.round(r.height),out:out};
  })())`));
}
async function clickAt(cdp, x, y, mobile) {
  x = Math.round(x); y = Math.round(y);
  if (mobile) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
    await sleep(30);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
}
async function joystickAudit(cdp, vp) {
  // 靠近 CP1 祭坛以显示交互胶囊
  await cdp.eval(`(()=>{const a=AshenVow,g=a.game,p=g.player; p.x=100; p.state='idle'; p.action=null; p.buffer=null; g._updateInteractions(); if(a.updateInteractPrompt) a.updateInteractPrompt(); a.syncChrome(); return true;})()`);
  await sleep(180);
  const info = JSON.parse(await cdp.eval(`JSON.stringify((()=>{
    const q=function(s){return document.querySelector(s);};
    const R=function(el){const b=el.getBoundingClientRect(); return {l:b.left,t:b.top,r:b.right,b:b.bottom,w:b.width,h:b.height};};
    const zone=R(q('#joystick-zone')), sg=R(q('#skill-grid')), base=R(q('#joystick-base'));
    const expected=Math.min(0.42*innerWidth, sg.l-16);
    const skillSels=Array.from(document.querySelectorAll('#skill-grid .skill-btn')).map(function(el){return '[data-skill-id="'+el.getAttribute('data-skill-id')+'"]';});
    const selAll=['#btn-attack','#btn-dodge','#btn-guard','#btn-heavy','#btn-heal','#btn-interact'].concat(skillSels);
    const hitTest=function(sel){const el=q(sel); if(!el) return {sel:sel,missing:true}; const cs=getComputedStyle(el); const r=el.getBoundingClientRect(); if(cs.display==='none'||cs.visibility==='hidden'||r.width<1) return {sel:sel,hidden:true}; const cx=r.left+r.width/2, cy=r.top+r.height/2; const hit=document.elementFromPoint(cx,cy); return {sel:sel,ok:!!(hit&&(hit===el||el.contains(hit))),isZone:!!(hit&&hit.closest&&hit.closest('#joystick-zone')),hit:hit?(hit.id||hit.className||hit.tagName):null};};
    const hits={}; for(const s of selAll) hits[s]=hitTest(s);
    const inter=function(a,b){const w=Math.max(0,Math.min(a.r,b.r)-Math.max(a.l,b.l)); const h=Math.max(0,Math.min(a.b,b.b)-Math.max(a.t,b.t)); return w*h;};
    const overlaps=[]; for(const s of selAll){ const el=q(s); if(!el) continue; const r=R(el); if(inter(zone,r)>0) overlaps.push(s+':'+Math.round(inter(zone,r))); }
    const edgeY=sg.t+sg.h/2; const edgeAtSkill=document.elementFromPoint(zone.r-1,edgeY);
    const healR=R(q('#btn-heal')); const edgeAtHeal=document.elementFromPoint(zone.r-1,healR.t+healR.h/2);
    const edgeHitSkill=!!(edgeAtSkill&&edgeAtSkill.closest&&edgeAtSkill.closest('#skill-grid'));
    const edgeHitHeal=!!(edgeAtHeal&&(edgeAtHeal.id==='btn-heal'||(edgeAtHeal.closest&&edgeAtHeal.closest('#btn-heal'))));
    const inlineVar=q('#touch-controls').style.getPropertyValue('--joy-zone-right');
    return {vw:innerWidth,vh:innerHeight,zone:zone,sg:sg,base:base,expected:expected,overlaps:overlaps,hits:hits,baseMaxRight:zone.r-8,edgeHitSkill:edgeHitSkill,edgeHitHeal:edgeHitHeal,edgeHitId:edgeAtSkill?(edgeAtSkill.id||edgeAtSkill.className):null,inlineVar:inlineVar,interactVisible:!!(q('#btn-interact')&&q('#btn-interact').getClientRects().length),baseFits:base.r<=sg.l-16+0.5};
  })())`));
  // 浮动底座拖到摇杆区最右缘，验证底座不压战技栏
  const pointerType = vp.mobile ? 'touch' : 'mouse';
  const pid = 77;
  await cdp.eval(`(()=>{const zone=document.getElementById('joystick-zone'); const zr=zone.getBoundingClientRect(); const x=zr.right-3, y=Math.max(zr.top+30, zr.bottom-80); zone.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerId:${pid},pointerType:'${pointerType}',button:0,clientX:x,clientY:y})); zone.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,cancelable:true,pointerId:${pid},pointerType:'${pointerType}',button:0,clientX:x,clientY:y})); return true;})()`);
  await sleep(170);
  const dragInfo = JSON.parse(await cdp.eval(`JSON.stringify((()=>{
    const q=function(s){return document.querySelector(s);}; const R=function(el){const b=el.getBoundingClientRect(); return {l:b.left,t:b.top,r:b.right,b:b.bottom,w:b.width,h:b.height};};
    const base=R(q('#joystick-base')), sg=R(q('#skill-grid')), zone=R(q('#joystick-zone'));
    const baseOverlapSkills=Array.from(document.querySelectorAll('#skill-grid .skill-btn')).filter(function(el){const r=el.getBoundingClientRect(); return !(base.r<=r.left||base.l>=r.right||base.b<=r.top||base.t>=r.bottom);}).map(function(el){return el.getAttribute('data-skill-id');});
    const hitAtBase=document.elementFromPoint(base.l+base.w/2, base.t+base.h/2);
    return {base:base,sg:sg,zone:zone,axis:AshenVow.input.axis(),baseOverlapSkills:baseOverlapSkills,baseRightOk:base.r<=sg.l-16+0.75,zoneRightOk:Math.abs(zone.r-zone.r)<999,hitAtBaseIsZone:!!(hitAtBase&&hitAtBase.closest&&hitAtBase.closest('#joystick-zone')),inputType:document.getElementById('app').getAttribute('data-input')};
  })())`));
  await cdp.eval(`(()=>{const zone=document.getElementById('joystick-zone'); zone.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerId:${pid},pointerType:'${pointerType}',button:0})); zone.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,cancelable:true,pointerId:${pid},pointerType:'${pointerType}',button:0})); return true;})()`);
  await sleep(160);
  return { info, drag: dragInfo };
}
async function tapFor(cdp, vp, sel) { if (vp.mobile) return cdp.touchTap(sel); return cdp.mouseClick(sel); }

(async () => {
  const vps = [
    { w: 1280, h: 720, mobile: false, dpr: 1, name: 'desktop-1280x720', atk: 84, unit: 56, joyRight: 532 },
    { w: 844, h: 390, mobile: true, dpr: 2, name: 'mobile-844x390', atk: 72, unit: 48, joyRight: 328 },
    { w: 667, h: 375, mobile: true, dpr: 2, name: 'mobile-667x375', atk: 72, unit: 48, joyRight: 239.5 }
  ];
  for (let i = 0; i < vps.length; i++) {
    const vp = vps[i];
    console.log('\n== ' + vp.name + ' ==');
    const cdp = await launch({ width: vp.w, height: vp.h, mobile: vp.mobile, dpr: vp.dpr, debugPort: 9500 + i, clearStorage: false, shotsDir: SHOTS });
    try {
      /* ---------- 同意弹窗 + 关闭 X + 同意内政策切换 ---------- */
      let a = await audit(cdp, ['#modal-consent .panel', '#consent-title', '#btn-consent-yes', '#btn-consent-no', '#btn-consent-close'], ['#btn-consent-yes', '#btn-consent-no'], 48);
      ok(vp.name + ' 同意弹窗：面板在视口内、两选项等权且高度 ≥48、关闭按钮可见', a.problems.length === 0 && a.data.items['#btn-consent-yes'].w === a.data.items['#btn-consent-no'].w, a.problems);
      const cHit = await hitInfo(cdp, '#btn-consent-close');
      ok(vp.name + ' P1-2 同意关闭 X 命中区：中心及 ±20px elementFromPoint 命中按钮（44px hit）', cHit.w === 34 && cHit.out.every(p => p.ok), cHit);
      const cp0 = JSON.parse(await cdp.eval(`JSON.stringify({text:document.getElementById('btn-consent-policy').textContent.trim(),aria:document.getElementById('btn-consent-policy').getAttribute('aria-expanded'),hidden:document.getElementById('consent-policy-body').classList.contains('is-hidden')})`));
      // 真实用户需将页脚政策按钮滚入视口（避免被吸底操作栏/折叠线遮挡）
      await cdp.eval("document.getElementById('btn-consent-policy').scrollIntoView({block:'center'})"); await sleep(140);
      await tapFor(cdp, vp, '#btn-consent-policy'); await sleep(140);
      const cp1 = JSON.parse(await cdp.eval(`JSON.stringify({text:document.getElementById('btn-consent-policy').textContent.trim(),aria:document.getElementById('btn-consent-policy').getAttribute('aria-expanded'),hidden:document.getElementById('consent-policy-body').classList.contains('is-hidden'),len:document.getElementById('consent-policy-body').innerText.length})`));
      await cdp.eval("document.getElementById('btn-consent-policy').scrollIntoView({block:'center'})"); await sleep(140);
      await tapFor(cdp, vp, '#btn-consent-policy'); await sleep(140);
      const cp2 = JSON.parse(await cdp.eval(`JSON.stringify({text:document.getElementById('btn-consent-policy').textContent.trim(),aria:document.getElementById('btn-consent-policy').getAttribute('aria-expanded'),hidden:document.getElementById('consent-policy-body').classList.contains('is-hidden')})`));
      ok(vp.name + ' P1-3 同意弹窗政策按钮：初始折叠「查看」aria=false → 展开「收起」aria=true → 再点恢复，正文可读', cp0.text === '查看《隐私政策》全文' && cp0.aria === 'false' && cp0.hidden === true && cp1.text === '收起《隐私政策》全文' && cp1.aria === 'true' && cp1.hidden === false && cp1.len > 500 && cp2.text === '查看《隐私政策》全文' && cp2.aria === 'false' && cp2.hidden === true, { cp0, cp1, cp2 });
      await cdp.screenshot(path.join(SHOTS, `audit-v11-${vp.name}-01-consent.png`));
      await cdp.eval(FAKE_TAP);
      await tapFor(cdp, vp, '#btn-consent-yes');
      await sleep(240);
      /* ---------- 标题 ---------- */
      a = await audit(cdp, ['#screen-title', '.title-copy', '#btn-primary', '#btn-new-game', '.title-side', '.title-footer'], ['#btn-primary'], 44);
      const titleRow = JSON.parse(await cdp.eval(`JSON.stringify(Array.from(document.querySelectorAll('.title-row .btn')).filter(function(el){return !el.classList.contains('is-hidden')&&el.getClientRects().length;}).map(function(el){const r=el.getBoundingClientRect(); return {id:el.id||el.textContent.trim(),w:Math.round(r.width),h:Math.round(r.height),inView:r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1};}))`));
      ok(vp.name + ' 标题：主按钮可见 ≥44、标题区/页脚在视口内、次级按钮全部高度 ≥44 且在视口内', a.problems.length === 0 && titleRow.length >= 3 && titleRow.every(b => b.h >= 44 && b.inView), { problems: a.problems, titleRow });
      await tapFor(cdp, vp, '#btn-primary');
      await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
      await sleep(200);
      /* ---------- 教学 ---------- */
      a = await audit(cdp, ['#panel-tutorial .panel', '#tutorial-lines', '#btn-tutorial-close'], ['#btn-tutorial-close'], 44);
      ok(vp.name + ' 教学面板：内容与关闭按钮在视口内、按钮 ≥44', a.problems.length === 0, a.problems);
      await tapFor(cdp, vp, '#btn-tutorial-close');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing');
      await sleep(240);
      /* ---------- 触控尺寸 + HUD 图标 44 命中区 ---------- */
      const sizes = JSON.parse(await cdp.eval(`JSON.stringify({atk:document.getElementById('btn-attack').getBoundingClientRect().width,skill:document.querySelector('[data-skill-id=ember_slash]').getBoundingClientRect().width,joy:document.getElementById('joystick-base').getBoundingClientRect().width,keycaps:document.querySelectorAll('#touch-controls .keycap, #interact-wrap .keycap').length,dataInput:document.getElementById('app').getAttribute('data-input')})`));
      ok(vp.name + ' 触屏键位：普攻 ' + vp.atk + 'px（≥1.4× 战技 ' + vp.unit + 'px）、无键帽', sizes.atk === vp.atk && sizes.skill === vp.unit && sizes.atk / sizes.skill >= 1.4 && sizes.keycaps === 0, sizes);
      ok(vp.name + ' 输入类型：' + (vp.mobile ? '触屏 data-input=touch' : '桌面 data-input=keyboard'), sizes.dataInput === (vp.mobile ? 'touch' : 'keyboard'), sizes.dataInput);
      const hudHits = {};
      for (const sel of ['#btn-sound', '#btn-codex-hud', '#btn-pause']) hudHits[sel] = await hitInfo(cdp, sel);
      ok(vp.name + ' P1-2 HUD 图标命中区：音效/殿堂/暂停 视觉 34×34，中心与 ±20px 均命中自身（44 hit）', ['#btn-sound', '#btn-codex-hud', '#btn-pause'].every(s => hudHits[s].w === 34 && hudHits[s].h === 34 && hudHits[s].out.every(p => p.ok)), hudHits);
      // HUD 音效按钮 ±20px 真实点击切换（验证可点，而不是仅 elementFromPoint）
      const sndBefore = await cdp.eval("document.getElementById('btn-sound').getAttribute('aria-pressed')");
      const snd = hudHits['#btn-sound'];
      await clickAt(cdp, snd.cx + 20, snd.cy, vp.mobile); await sleep(110);
      const sndAfter = await cdp.eval("document.getElementById('btn-sound').getAttribute('aria-pressed')");
      await clickAt(cdp, snd.cx - 20, snd.cy, vp.mobile); await sleep(110);
      ok(vp.name + ' P1-2 HUD 图标 ±20px 点击生效：音效中心+20 切换状态并恢复', sndAfter !== sndBefore, { sndBefore, sndAfter });
      /* ---------- P0-1 摇杆区宽度/层级/命中/左列点击/底座不压战技栏 ---------- */
      const j = await joystickAudit(cdp, vp);
      ok(vp.name + ' P0-1 摇杆区右边界 = min(0.42W, skillGrid.left-16) = ' + vp.joyRight + 'px（非回退值 0.42W）', Math.abs(j.info.zone.r - j.info.expected) <= 0.75 && Math.abs(j.info.zone.r - vp.joyRight) <= 0.75 && j.info.inlineVar !== '' && j.info.zone.r <= j.info.sg.l - 16 + 0.75, { zoneRight: j.info.zone.r, expected: j.info.expected, inlineVar: j.info.inlineVar, sgLeft: j.info.sg.l });
      const hitOk = Object.values(j.info.hits).every(h => h && !h.missing && !h.hidden && h.ok && !h.isZone);
      ok(vp.name + ' P0-1 命中：6 战技 + 普攻/闪避/格挡/重击/饮药/交互中心 elementFromPoint 均命中按钮本身（非 joystick-zone）', hitOk && j.info.interactVisible === true, j.info.hits);
      ok(vp.name + ' P0-1 摇杆区与全部常驻控件 AABB 零交集；最右缘不命中战技/饮药', j.info.overlaps.length === 0 && j.info.edgeHitSkill === false && j.info.edgeHitHeal === false, { overlaps: j.info.overlaps, edgeHitSkill: j.info.edgeHitSkill, edgeHitHeal: j.info.edgeHitHeal, edgeHitId: j.info.edgeHitId });
      ok(vp.name + ' P0-1 浮动底座最大范围不压战技栏（拖到摇杆区最右缘仍 < skillGrid.left-16）', j.drag.baseRightOk && j.drag.baseOverlapSkills.length === 0 && j.drag.axis === 1 && j.drag.hitAtBaseIsZone === true, j.drag);
      if (!vp.mobile) ok('desktop-1280x720 P2 鼠标拖动摇杆不把 data-input 从 keyboard 切到 touch', j.drag.inputType === 'keyboard', j.drag.inputType);
      // 左列战技真实鼠标点击施放（667 必测；三分辨率均验证）
      await cdp.eval(`(()=>{const a=AshenVow,g=a.game,p=g.player; g.progress.unlockedSkills=AV.CONFIG.skillOrder.slice(); p.x=120; p.facing=1; p.stamina=110; p.staminaDelay=0; p.state='idle'; p.action=null; p.buffer=null; p.cooldowns={}; g.hitstopMs=0; g.slowmo=null; return true;})()`);
      await sleep(80);
      await cdp.mouseClick('[data-skill-id="ember_slash"]'); await sleep(130);
      const cast1 = JSON.parse(await cdp.eval(`JSON.stringify({cd:AshenVow.game.player.cooldowns.ember_slash||0,state:AshenVow.game.player.state,stamina:AshenVow.game.player.stamina})`));
      ok(vp.name + ' P0-1 左列余烬斩中心真实鼠标点击可施放（冷却启动/精力扣除）', cast1.cd > 0 && cast1.stamina < 110, cast1);
      await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player; p.state='idle'; p.action=null; p.stamina=110; p.staminaDelay=0; p.cooldowns={}; g.hitstopMs=0; g.slowmo=null; return true;})()`);
      await sleep(60);
      await cdp.mouseClick('[data-skill-id="shadow_raid"]'); await sleep(130);
      const cast2 = JSON.parse(await cdp.eval(`JSON.stringify({cd:AshenVow.game.player.cooldowns.shadow_raid||0,state:AshenVow.game.player.state})`));
      ok(vp.name + ' P0-1 左列影袭中心真实鼠标点击可施放（667 左列遮挡回归）', cast2.cd > 0, cast2);
      await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player; p.state='idle'; p.action=null; p.hurtInvuln=0; p.warmthTimer=0; p.stamina=110; g.hitstopMs=0; g.slowmo=null; return true;})()`);
      /* ---------- P2 余火殿堂触屏隐藏键位 chip + 关闭 X 命中 ---------- */
      await sleep(120);
      await tapFor(cdp, vp, '#btn-codex-hud');
      await cdp.waitFor("window.AshenVow.overlay === 'codex'", 3000, 'codex');
      await sleep(180);
      const codexInfo = JSON.parse(await cdp.eval(`JSON.stringify({overlay:AshenVow.overlay,keys:Array.from(document.querySelectorAll('#codex-body .codex-key')).map(function(el){return getComputedStyle(el).display;}),dataInput:document.getElementById('app').getAttribute('data-input')})`));
      ok(vp.name + ' P2 余火殿堂键位 chip：' + (vp.mobile ? '触屏隐藏（display:none）' : '桌面显示'), codexInfo.overlay === 'codex' && (vp.mobile ? codexInfo.keys.length > 0 && codexInfo.keys.every(d => d === 'none') : codexInfo.keys.some(d => d !== 'none')), codexInfo);
      const cdx = await hitInfo(cdp, '#panel-codex .close-x');
      ok(vp.name + ' P1-2 余火殿堂关闭 X：中心与 ±20px 命中自身', cdx.w === 34 && cdx.out.every(p => p.ok), cdx);
      await tapFor(cdp, vp, '#panel-codex .close-x');
      await sleep(220);
      /* ---------- 暂停 / 设置 / 隐私 ---------- */
      await tapFor(cdp, vp, '#btn-pause');
      await cdp.waitFor("window.AshenVow.overlay === 'pause'", 3000, 'pause');
      await sleep(180);
      a = await audit(cdp, ['#screen-pause .panel', '#btn-resume', '#btn-pause-codex', '#btn-pause-help', '#btn-pause-settings', '#btn-pause-title'], ['#btn-resume', '#btn-pause-codex', '#btn-pause-help', '#btn-pause-settings', '#btn-pause-title'], 44);
      ok(vp.name + ' P1-2 暂停面板：5 按钮均在视口内、高度 ≥44', a.problems.length === 0, a.problems);
      await tapFor(cdp, vp, '#btn-pause-settings');
      await cdp.waitFor("window.AshenVow.overlay === 'settings'", 3000, 'settings');
      await sleep(180);
      a = await audit(cdp, ['#panel-settings .panel', '#btn-settings-privacy', '#btn-clear-save', '#btn-settings-close'], ['#btn-settings-privacy', '#btn-clear-save', '#btn-settings-close'], 44);
      ok(vp.name + ' P1-2 设置面板：隐私入口/清除/完成按钮在视口内、高度 ≥44', a.problems.length === 0, a.problems);
      const sdx = await hitInfo(cdp, '#panel-settings .close-x');
      ok(vp.name + ' P1-2 设置关闭 X：中心与 ±20px 命中自身', sdx.w === 34 && sdx.out.every(p => p.ok), sdx);
      await tapFor(cdp, vp, '#btn-settings-privacy');
      await cdp.waitFor("window.AshenVow.overlay === 'privacy'", 3000, 'privacy');
      await sleep(180);
      /* ---------- P1-3 隐私政策默认折叠/文案/aria/正文同步 + 13px 状态 ---------- */
      const pol0 = JSON.parse(await cdp.eval(`JSON.stringify({text:document.getElementById('btn-privacy-policy').textContent.trim(),aria:document.getElementById('btn-privacy-policy').getAttribute('aria-expanded'),hidden:document.getElementById('privacy-policy-body').classList.contains('is-hidden'),display:getComputedStyle(document.getElementById('privacy-policy-body')).display,statusFs:parseFloat(getComputedStyle(document.getElementById('privacy-status')).fontSize)})`));
      ok(vp.name + ' P1-3 隐私面板初始：政策默认折叠、「查看《隐私政策》全文」、aria-expanded=false；状态字号 ≥13px', pol0.text === '查看《隐私政策》全文' && pol0.aria === 'false' && pol0.hidden === true && pol0.display === 'none' && pol0.statusFs >= 13, pol0);
      await tapFor(cdp, vp, '#btn-privacy-policy'); await sleep(120);
      const pol1 = JSON.parse(await cdp.eval(`JSON.stringify({text:document.getElementById('btn-privacy-policy').textContent.trim(),aria:document.getElementById('btn-privacy-policy').getAttribute('aria-expanded'),hidden:document.getElementById('privacy-policy-body').classList.contains('is-hidden'),display:getComputedStyle(document.getElementById('privacy-policy-body')).display,sh:document.getElementById('privacy-policy-body').scrollHeight,len:document.getElementById('privacy-policy-body').innerText.length,panelOverflow:getComputedStyle(document.querySelector('#panel-privacy .panel')).overflowY})`));
      ok(vp.name + ' P1-3 展开：文案切为「收起《隐私政策》全文」、aria-expanded=true、正文可见且可读/可滚动', pol1.text === '收起《隐私政策》全文' && pol1.aria === 'true' && pol1.hidden === false && pol1.display !== 'none' && pol1.len > 1000 && pol1.sh > 200 && ['auto', 'scroll'].includes(pol1.panelOverflow), pol1);
      await tapFor(cdp, vp, '#btn-privacy-policy'); await sleep(120);
      const pol2 = JSON.parse(await cdp.eval(`JSON.stringify({text:document.getElementById('btn-privacy-policy').textContent.trim(),aria:document.getElementById('btn-privacy-policy').getAttribute('aria-expanded'),hidden:document.getElementById('privacy-policy-body').classList.contains('is-hidden'),display:getComputedStyle(document.getElementById('privacy-policy-body')).display})`));
      ok(vp.name + ' P1-3 再点收起：文案恢复「查看《隐私政策》全文」、aria-expanded=false、正文隐藏（三者一致）', pol2.text === '查看《隐私政策》全文' && pol2.aria === 'false' && pol2.hidden === true && pol2.display === 'none', pol2);
      a = await audit(cdp, ['#panel-privacy .panel', '#privacy-status', '#btn-privacy-toggle', '#btn-privacy-policy', '#btn-settings-privacy'], ['#btn-privacy-toggle', '#btn-privacy-policy'], 44);
      a.problems = a.problems.filter(p => !/btn-settings-privacy/.test(p));
      ok(vp.name + ' 隐私面板：状态/操作按钮在视口内、高度 ≥44', a.problems.length === 0, a.problems);
      const pdx = await hitInfo(cdp, '#panel-privacy .close-x');
      ok(vp.name + ' P1-2 隐私关闭 X：中心与 ±20px 命中自身', pdx.w === 34 && pdx.out.every(p => p.ok), pdx);
      await clickAt(cdp, pdx.cx + 20, pdx.cy, vp.mobile); await sleep(260);
      const closedByHit = await cdp.eval("AshenVow.overlay !== 'privacy' && document.getElementById('panel-privacy').classList.contains('is-hidden')");
      ok(vp.name + ' P1-2 关闭 X 真实点击（中心 +20px 命中扩展区）可关闭隐私面板', closedByHit === true);
      await cdp.screenshot(path.join(SHOTS, `audit-v11-${vp.name}-02-privacy.png`));
      /* ---------- P1-1 重燃态 + 携带余火死亡面板 ---------- */
      await cdp.eval(`(()=>{const a=AshenVow,g=a.game,p=g.player; a.closeOverlay(); a.overlay=null; a.hideAllPanels(); a.mode='playing'; g.state='playing'; g.paused=false; a.syncChrome(); a.startedAt=Date.now()-70000; g.sessionStartedAt=a.startedAt; g.ads.firstLaunchAt=1; a.save.ads.firstLaunchAt=1; g.ads.lastRequestAt=0; a.save.ads.lastRequestAt=0; g.ads.runRevives=2; g.ads.deathsThisJourney=2; g.ads.bossReviveUsed=0; g.ads.bossRekindleUsed=0; g.ads.runDropProtects=0; g.progress.souls=12; g.progress.corpse=null; p.x=700; p.hp=1; p.invuln=0; p.reviveInvuln=0; p.hurtInvuln=0; p.state='idle'; p.action=null; p.buffer=null; const src=g.enemies.list.find(e=>!e.dead&&!e.isBoss); g.enemyStrike(src,{damage:999,sourceX:src.x,parryable:false}); return true;})()`);
      await cdp.waitFor("window.AshenVow.mode === 'dead' && window.AshenVow.deathArmed === true", 4000, 'dead refire');
      await sleep(160);
      a = await audit(cdp, ['#screen-death .death-panel', '#death-title', '#death-actions', '#btn-revive', '#btn-drop-protect', '#btn-give-up', '#death-refire-banner', '#death-sub', '#death-message', '.death-foot'], ['#btn-revive', '#btn-drop-protect', '#btn-give-up'], 44);
      const dInfo = JSON.parse(await cdp.eval(`JSON.stringify((()=>{
        const q=function(s){return document.querySelector(s);};
        const R=function(el){const b=el.getBoundingClientRect(); return {l:Math.round(b.left),t:Math.round(b.top),r:Math.round(b.right),b:Math.round(b.bottom),w:Math.round(b.width),h:Math.round(b.height)};};
        const panel=q('#screen-death .death-panel'); const screen=q('#screen-death');
        const r={revive:R(q('#btn-revive')),drop:R(q('#btn-drop-protect')),give:R(q('#btn-give-up'))};
        const inter=function(a,b){const w=Math.max(0,Math.min(a.r,b.r)-Math.max(a.l,b.l)); const h=Math.max(0,Math.min(a.b,b.b)-Math.max(a.t,b.t)); return w*h;};
        const overlaps=[]; const keys=['revive','drop','give']; for(let i=0;i<keys.length;i++) for(let j=i+1;j<keys.length;j++) if(inter(r[keys[i]],r[keys[j]])>0) overlaps.push(keys[i]+'x'+keys[j]);
        const vw=innerWidth,vh=innerHeight;
        const inView=function(x){return x.l>=-1&&x.t>=-1&&x.r<=vw+1&&x.b<=vh+1;};
        const sub=q('#death-sub'); const banner=q('#death-refire-banner');
        const txt=screen.innerText;
        return {refire:screen.dataset.refire,bannerVisible:!banner.classList.contains('is-hidden'),bannerText:banner.innerText.trim(),subDisplay:getComputedStyle(sub).display,subText:sub.textContent,subHidden:sub.classList.contains('is-hidden'),textOccurrences:(txt.match(/余火不灭/g)||[]).length,rects:r,overlaps:overlaps,inView:inView(r.revive)&&inView(r.drop)&&inView(r.give),giveH:r.give.h,panelTop:Math.round(panel.getBoundingClientRect().top),panelBottom:Math.round(panel.getBoundingClientRect().bottom),panelClientH:panel.clientHeight,panelScrollH:panel.scrollHeight,panelScrollTop:panel.scrollTop,screenClientH:screen.clientHeight,screenScrollH:screen.scrollHeight,screenScrollTop:screen.scrollTop,dropVisible:!q('#btn-drop-protect').classList.contains('is-hidden'),reviveVisible:!q('#btn-revive').classList.contains('is-hidden'),giveDisabled:q('#btn-give-up').disabled,dropDisabled:q('#btn-drop-protect').disabled};
      })())`));
      ok(vp.name + ' P1-1 重燃态+携带余火：面板为重燃态、横幅可见、#death-sub 隐藏且无重复「余火不灭」', dInfo.refire === 'true' && dInfo.bannerVisible && /第 3 次倒下 · 余火不灭/.test(dInfo.bannerText) && dInfo.subHidden && dInfo.subDisplay === 'none' && dInfo.subText === '' && dInfo.textOccurrences === 1, dInfo);
      ok(vp.name + ' P1-1 死亡结算三按钮首屏可见：revive/drop_protect/give-up 均在视口内、无重叠、高 ≥44（give-up 完整可点）', dInfo.reviveVisible && dInfo.dropVisible && dInfo.inView && dInfo.overlaps.length === 0 && dInfo.giveH >= 44 && dInfo.giveDisabled === false && dInfo.dropDisabled === false, dInfo);
      ok(vp.name + ' P1-1 死亡面板无需滚动即可见三按钮（panel/screen scrollTop=0 且内容不溢出）', dInfo.panelScrollTop === 0 && dInfo.screenScrollTop === 0 && dInfo.panelScrollH <= dInfo.panelClientH + 1 && dInfo.screenScrollH <= dInfo.screenClientH + 1 && a.problems.length === 0, { problems: a.problems, panel: { ch: dInfo.panelClientH, sh: dInfo.panelScrollH }, screen: { ch: dInfo.screenClientH, sh: dInfo.screenScrollH } });
      await cdp.screenshot(path.join(SHOTS, `audit-v11-${vp.name}-03-death.png`));
    } finally { cdp.close(); cdp.cleanup(); }
  }
  console.log('\n==== LAYOUT-AUDIT v1.1 SUMMARY ====');
  console.log('pass=' + res.pass + ' fail=' + res.fail);
  if (res.failures.length) console.log('FAILURES:\n - ' + res.failures.join('\n - '));
  process.exitCode = res.fail ? 1 : 0;
})().catch((e) => { console.error('FATAL', e && e.stack || e); process.exitCode = 1; });
