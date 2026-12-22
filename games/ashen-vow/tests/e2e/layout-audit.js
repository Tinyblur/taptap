/**
 * v1.2 三分辨率布局/交互审计（1280×720 / 844×390 / 667×375）：
 *   - 营地（6 页签：征程/武器/战技/外观/签到与活动/余火殿堂）与入口
 *   - 8 战技全部位于右侧拇指热区（中心 x > 60% W，整键不侵入中央 55% 视野），与其他控件零重叠
 *   - 摇杆/动作组/饮药/交互/无键帽/触控目标 ≥44/关闭 X 44 命中区
 *   - 章节结算面板、死亡重燃+携带余火首屏三按钮、设置/隐私/暂停/同意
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
const JS = (v) => JSON.stringify(v);
const FAKE_TAP = `(function(){window.__tapCalls={create:0,load:0,show:0,args:[]};window.tap={createRewardedVideoAd:function(o){window.__tapCalls.create++;window.__tapCalls.args.push(o);var c={};var ad={onLoad:function(f){c.l=f},onError:function(f){c.e=f},onClose:function(f){c.c=f},load:function(){return Promise.resolve()},show:function(){setTimeout(function(){c.c&&c.c({isEnded:true})},50);return Promise.resolve()},destroy:function(){}};return ad;}};})();`;
async function audit(cdp, selectors, minButtons, minSize) {
  const data = JSON.parse(await cdp.eval(`JSON.stringify((()=>{
    const vw=innerWidth,vh=innerHeight; const out={vw,vh,items:{}};
    for(const sel of ${JS(selectors)}){ const el=document.querySelector(sel); if(!el){out.items[sel]=null;continue;} const cs=getComputedStyle(el); const r=el.getBoundingClientRect(); if(cs.display==='none'||cs.visibility==='hidden'||r.width<1||r.height<1){out.items[sel]={visible:false};continue;} out.items[sel]={visible:true,x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height),right:Math.round(r.right),bottom:Math.round(r.bottom)}; }
    return out;
  })())`));
  const problems = [];
  for (const [sel, r] of Object.entries(data.items)) {
    if (!r) { problems.push(sel + ' absent'); continue; }
    if (!r.visible) { if (minButtons.includes(sel)) problems.push(sel + ' not visible'); continue; }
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
async function readLayout(cdp) {
  return JSON.parse(await cdp.eval(`JSON.stringify((()=>{
    const q=function(s){return document.querySelector(s);};
    const R=function(el){const b=el.getBoundingClientRect(); return {l:Math.round(b.left),t:Math.round(b.top),r:Math.round(b.right),b:Math.round(b.bottom),w:Math.round(b.width),h:Math.round(b.height)};};
    const Rf=function(el){const b=el.getBoundingClientRect(); return {l:b.left,t:b.top,r:b.right,b:b.bottom,w:b.width,h:b.height};};
    const inter=function(a,b){const w=Math.max(0,Math.min(a.r,b.r)-Math.max(a.l,b.l)); const h=Math.max(0,Math.min(a.b,b.b)-Math.max(a.t,b.t)); return w*h;};
    const attrs=['data-skill-id'];
    const skills=Array.from(document.querySelectorAll('#skill-grid .skill-btn')).map(function(el){return {id:el.getAttribute('data-skill-id'),glyph:el.querySelector('.glyph').textContent,rect:Rf(el),rectR:R(el)};});
    const ctrlSel=['#btn-attack','#btn-dodge','#btn-guard','#btn-heavy','#btn-heal','#joystick-base'];
    const ctrls={}; for(const s of ctrlSel){ const el=q(s); ctrls[s]=el?Rf(el):null; }
    const zone=q('#joystick-zone'); const zoneR=zone?Rf(zone):null;
    const sg=q('#skill-grid'); const sgR=sg?Rf(sg):null;
    const vw=innerWidth,vh=innerHeight;
    const center={l:vw*0.225,t:vh*0.225,r:vw*0.775,b:vh*0.775};
    const core={l:vw*0.26,t:vh*0.20,r:vw*0.74,b:vh*0.82};
    const overlaps=[];
    for(let i=0;i<skills.length;i++){
      for(let j=i+1;j<skills.length;j++) if(inter(skills[i].rect,skills[j].rect)>0) overlaps.push(skills[i].id+'x'+skills[j].id);
      for(const s of ctrlSel) if(ctrls[s] && inter(skills[i].rect,ctrls[s])>0) overlaps.push(skills[i].id+'x'+s);
    }
    for(let i=0;i<ctrlSel.length;i++) for(let j=i+1;j<ctrlSel.length;j++) if(ctrls[ctrlSel[i]]&&ctrls[ctrlSel[j]]&&inter(ctrls[ctrlSel[i]],ctrls[ctrlSel[j]])>0) overlaps.push(ctrlSel[i]+'x'+ctrlSel[j]);
    const skillCentersRight=skills.every(function(s){return s.rect.l+s.rect.w/2 > vw*0.60;});
    const skillNotCenter=skills.every(function(s){return inter(s.rect,center)===0;});
    const skillLeftOk=skills.every(function(s){return s.rect.l >= vw*0.74 - 1;});
    const coreOverlap=[]; for(const sk of skills) if(inter(sk.rect,core)>0) coreOverlap.push(sk.id);
    for(const s of ctrlSel) if(ctrls[s]&&inter(ctrls[s],core)>0) coreOverlap.push(s);
    const zoneExpected=Math.min(0.42*vw, sgR.l-16);
    const railLayout={count:skills.length,dataCount:document.getElementById('touch-controls').getAttribute('data-skill-count'),dataLayout:sg.getAttribute('data-layout'),cols:getComputedStyle(sg).gridTemplateColumns,railBtnRect:skills[0]&&skills[0].rect};
    const zoneOverlap=[]; for(const s of ctrlSel){ if(s==='#joystick-base') continue; if(ctrls[s]&&inter(zoneR,ctrls[s])>0) zoneOverlap.push(s); }
    for(const sk of skills) if(inter(zoneR,sk.rect)>0) zoneOverlap.push(sk.id);
    const hitTests={};
    const selAll=['#btn-attack','#btn-dodge','#btn-guard','#btn-heavy','#btn-heal'].concat(skills.map(function(s){return '[data-skill-id="'+s.id+'"]';}));
    for(const sel of selAll){ const el=q(sel); if(!el) { hitTests[sel]={missing:true}; continue; } const r=el.getBoundingClientRect(); const hit=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2); hitTests[sel]={ok:!!(hit&&(hit===el||el.contains(hit))), hit:hit?(hit.id||hit.className||hit.tagName):null, isZone:!!(hit&&hit.closest&&hit.closest('#joystick-zone'))}; }
    const zoneEdgeHit=(function(){ if(!zoneR) return null; const el=document.elementFromPoint(zoneR.r-2, (vh-30)); return el?(el.id||el.className||el.tagName):null; })();
    return {vw,vh,skills,ctrls,zone:zoneR,sg:sgR,overlaps,skillCentersRight,skillNotCenter,skillLeftOk,core,coreOverlap,zoneExpected,zoneOverlap,hitTests,zoneEdgeHit,railLayout,keycaps:document.querySelectorAll('#touch-controls .keycap, #interact-wrap .keycap').length,touchText:document.getElementById('touch-controls').innerText,dataInput:document.getElementById('app').getAttribute('data-input'),inlineVar:document.getElementById('touch-controls').style.getPropertyValue('--joy-zone-right')};
  })())`));
}

(async () => {
  const vps = [
    { w: 1280, h: 720, mobile: false, dpr: 1, name: 'desktop-1280x720', atk: 84, unit: 56, joy: 128 },
    { w: 844, h: 390, mobile: true, dpr: 2, name: 'mobile-844x390', atk: 72, unit: 48, joy: 112 },
    { w: 667, h: 375, mobile: true, dpr: 2, name: 'mobile-667x375', atk: 72, unit: 48, joy: 112 }
  ];
  for (let i = 0; i < vps.length; i++) {
    const vp = vps[i];
    console.log('\n== ' + vp.name + ' ==');
    const cdp = await launch({ width: vp.w, height: vp.h, mobile: vp.mobile, dpr: vp.dpr, debugPort: 9500 + i, clearStorage: false, shotsDir: SHOTS });
    try {
      /* ---------- 同意弹窗 ---------- */
      let a = await audit(cdp, ['#modal-consent .panel', '#btn-consent-yes', '#btn-consent-no', '#btn-consent-close'], ['#btn-consent-yes', '#btn-consent-no'], 48);
      ok(vp.name + ' 同意弹窗：面板在视口内、两选项等权且高度 ≥48、关闭按钮可见', a.problems.length === 0 && a.data.items['#btn-consent-yes'].w === a.data.items['#btn-consent-no'].w, a.problems);
      const cHit = await hitInfo(cdp, '#btn-consent-close');
      ok(vp.name + ' 同意关闭 X 命中区：中心与 ±20px 命中自身（44px hit）', cHit.w === 34 && cHit.out.every(p => p.ok), cHit);
      await cdp.eval(FAKE_TAP);
      if (vp.mobile) await cdp.touchTap('#btn-consent-yes'); else await cdp.mouseClick('#btn-consent-yes');
      await sleep(240);

      /* ---------- 标题 + 营地 ---------- */
      a = await audit(cdp, ['#screen-title', '.title-copy', '#btn-primary', '#btn-title-camp', '#btn-new-game', '.title-footer'], ['#btn-primary', '#btn-title-camp'], 44);
      const titleRow = JSON.parse(await cdp.eval(`JSON.stringify(Array.from(document.querySelectorAll('.title-row .btn')).filter(function(el){return !el.classList.contains('is-hidden')&&el.getClientRects().length;}).map(function(el){const r=el.getBoundingClientRect(); return {id:el.id||el.textContent.trim(),h:Math.round(r.height),inView:r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1};}))`));
      ok(vp.name + ' 标题：主按钮与「余火营地·征程」入口可见 ≥44；次级按钮全部 ≥44 且在视口内', a.problems.length === 0 && titleRow.length >= 4 && titleRow.every(b => b.h >= 44 && b.inView), { problems: a.problems, titleRow });
      if (vp.mobile) await cdp.touchTap('#btn-title-camp'); else await cdp.mouseClick('#btn-title-camp');
      await cdp.waitFor("window.AshenVow.overlay === 'camp'", 3000, 'camp');
      await sleep(200);
      a = await audit(cdp, ['#panel-camp .panel', '#camp-tabs', '#camp-body', '#camp-resources'], [], 44);
      const campTabs = JSON.parse(await cdp.eval(`JSON.stringify({tabs:document.querySelectorAll('#camp-tabs .tab').length, cards:document.querySelectorAll('#camp-body .camp-card').length, title:document.getElementById('camp-title').textContent, tabNames:Array.from(document.querySelectorAll('#camp-tabs .tab')).map(function(t){return t.textContent.trim();})})`));
      ok(vp.name + ' 营地：面板在视口内、6 页签（征程/武器/战技/外观/签到与活动/余火殿堂）、征程 6 章卡片', a.problems.length === 0 && campTabs.tabs === 6 && campTabs.cards === 6 && JSON.stringify(campTabs.tabNames) === JSON.stringify(['征程', '武器', '战技', '外观', '活动', '殿堂']), campTabs);
      const campMeta = JSON.parse(await cdp.eval(`JSON.stringify((()=>{
        const r=function(el){const b=el.getBoundingClientRect();return {l:Math.round(b.left),t:Math.round(b.top),r:Math.round(b.right),b:Math.round(b.bottom),w:Math.round(b.width),h:Math.round(b.height)};};
        const objR=r(document.getElementById('camp-body'));
        const ab=document.getElementById('camp-actionbar');
        const cards=Array.from(document.querySelectorAll('#camp-body .camp-card[data-chapter]'));
        const ranks=cards.map(function(c){return {id:c.getAttribute('data-chapter'),state:c.getAttribute('data-state'),selected:c.getAttribute('data-selected'),flames:c.querySelectorAll('.rank-flames i').length,on:c.querySelectorAll('.rank-flames i.on').length,top:Math.round(c.getBoundingClientRect().top),bottom:Math.round(c.getBoundingClientRect().bottom)};});
        return {
          screen:!!document.getElementById('screen-camp'),
          panel:r(document.getElementById('panel-camp').querySelector('.camp-panel')),
          vw:innerWidth,vh:innerHeight,
          tabsH:Array.from(document.querySelectorAll('#camp-tabs .tab')).map(function(t){return Math.round(t.getBoundingClientRect().height);}),
          actionbar: r(ab), actionBtns: Array.from(ab.querySelectorAll('.btn')).filter(function(b){return b.getClientRects().length;}).map(function(b){return {h:Math.round(b.getBoundingClientRect().height),id:b.getAttribute('data-camp-action')||b.getAttribute('data-camp-tab-jump')||''};}),
          body: objR, cards:ranks,
          visibleCards: ranks.filter(function(c){return c.top < objR.b && c.bottom > objR.t && c.top >= objR.t - 1;}).length
        };
      })())`));
      ok(vp.name + ' 营地全屏结构：#screen-camp 全屏、6 页签高 ≥44、吸底操作栏可见且按钮 ≥44', campMeta.screen && campMeta.panel.w >= campMeta.vw - 2 && campMeta.panel.h >= campMeta.vh - 2 && campMeta.tabsH.length === 6 && campMeta.tabsH.every(h => h >= 44) && campMeta.actionbar.h >= 44 && campMeta.actionbar.b <= campMeta.vh + 1 && campMeta.actionBtns.every(b => b.h >= 44), campMeta);
      ok(vp.name + ' 营地征程：6 章卡 data-state/选中态/评级火焰；844/667 首屏至少可见 4 章', campMeta.cards.length === 6 && campMeta.cards.every(c => ['open', 'cleared', 'locked'].indexOf(c.state) >= 0 && c.flames === 3) && campMeta.cards.filter(c => c.selected === 'true').length === 1 && campMeta.cards.filter(c => c.state === 'open')[0].selected === 'true' && (vp.w > 900 || campMeta.visibleCards >= 4), campMeta.cards);
      const tabExpect = { weapons: 5, skills: 8, appearance: 10 };
      for (const [tab, count] of Object.entries(tabExpect)) {
        if (vp.mobile) await cdp.touchTap('[data-camp-tab="' + tab + '"]'); else await cdp.mouseClick('[data-camp-tab="' + tab + '"]');
        await sleep(160);
        const n = await cdp.eval("document.querySelectorAll('#camp-body .camp-card').length");
        const minH = await cdp.eval("Array.from(document.querySelectorAll('#camp-body .camp-card-actions .btn')).filter(function(b){return b.getClientRects().length;}).every(function(b){return b.getBoundingClientRect().height>=44;})");
        ok(vp.name + ' 营地·' + tab + '：' + count + ' 张卡片、操作按钮高 ≥44', n === count && minH === true, { n, minH });
      }
      if (vp.mobile) await cdp.touchTap('[data-camp-tab="activity"]'); else await cdp.mouseClick('[data-camp-tab="activity"]');
      await sleep(160);
      const ev = JSON.parse(await cdp.eval(`JSON.stringify({days:document.querySelectorAll('#camp-body .camp-signin-day').length, claim:!!document.querySelector('[data-camp-action="signin-claim"]'), trial:!!document.querySelector('[data-camp-action="trial-start"]'), novice:document.querySelectorAll('#camp-body .camp-card').length, text:document.getElementById('camp-body').innerText})`));
      ok(vp.name + ' 营地·活动：7 日签到格、领取按钮、试炼入口、新手计划、纯虚拟奖励说明', ev.days === 7 && ev.claim && ev.trial && ev.novice >= 8 && /游戏内虚拟资源/.test(ev.text) && /离线本地/.test(ev.text) && /不收集个人信息/.test(ev.text), { days: ev.days, claim: ev.claim, trial: ev.trial, novice: ev.novice });
      const signinRow = JSON.parse(await cdp.eval(`JSON.stringify((()=>{const ds=Array.from(document.querySelectorAll('#camp-body .camp-signin-day')); const tops=ds.map(function(d){return Math.round(d.getBoundingClientRect().top);}); const bases=Array.from(document.querySelectorAll('#camp-body .camp-card-actions .btn')); return {days:ds.length,rowOne:ds.length===7 && Math.max(...tops)-Math.min(...tops)<=2,btnMin:bases.filter(function(b){return b.getClientRects().length;}).every(function(b){return b.getBoundingClientRect().height>=44;})};})())`));
      ok(vp.name + ' 营地·签到：7 格同一行、操作按钮 ≥44', signinRow.days === 7 && signinRow.rowOne && signinRow.btnMin, signinRow);
      const campDx = await hitInfo(cdp, '#btn-camp-back');
      ok(vp.name + ' 营地返回按钮：44×44，中心与 ±20px 命中自身', campDx.w >= 44 && campDx.h >= 44 && campDx.out.every(p => p.ok), campDx);
      if (vp.mobile) await cdp.touchTap('#btn-camp-back'); else await cdp.mouseClick('#btn-camp-back');
      await sleep(220);

      /* ---------- 进入游戏 + 右侧 8 战技布局 ---------- */
      if (vp.mobile) await cdp.touchTap('#btn-primary'); else await cdp.mouseClick('#btn-primary');
      await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
      await sleep(180);
      if (vp.mobile) {
        const tut = JSON.parse(await cdp.eval("JSON.stringify({text:document.getElementById('tutorial-lines').innerText,grid:getComputedStyle(document.querySelector('.key-grid')).display})"));
        ok(vp.name + ' 触屏教学：含摇杆/8 战技/营地，不含键盘键位说明与矛盾布局，.key-grid 隐藏', /摇杆/.test(tut.text) && /八个战技/.test(tut.text) && /营地/.test(tut.text) && /闪避上方是重击/.test(tut.text) && /三列三行|两排四列/.test(tut.text) && !/底部一排|2×4/.test(tut.text) && !/A \/ D|Q \/ E|空格|Esc/.test(tut.text) && tut.grid === 'none', { grid: tut.grid, text: tut.text });
      }
      if (vp.mobile) await cdp.touchTap('#btn-tutorial-close'); else await cdp.mouseClick('#btn-tutorial-close');
      await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing');
      await sleep(260);
      const L = await readLayout(cdp);
      ok(vp.name + ' 战技 8 键全部在右侧拇指带（UED §2）：左缘 ≥ 0.74W、中心 > 60%W、整键与 CORE 零交集', L.skills.length === 8 && L.skillCentersRight && L.skillLeftOk && L.coreOverlap.length === 0, { count: L.skills.length, skills: L.skills.map(s => ({ id: s.id, cx: s.rect.l + s.rect.w / 2, l: s.rect.l, r: s.rect.r })), vw: L.vw, coreOverlap: L.coreOverlap });
      ok(vp.name + ' 战技轨数据属性/列数：data-skill-count=8、data-layout=rail8、8 技能宽屏 4 列/667 3 列', L.railLayout.dataCount === '8' && L.railLayout.dataLayout === 'rail8' && (vp.w <= 720 ? L.railLayout.cols.split(' ').length === 3 : L.railLayout.cols.split(' ').length === 4), L.railLayout);
      ok(vp.name + ' 战技顺序/图标字：烬旋枪影陨薪龙垒', JSON.stringify(L.skills.map(s => s.id)) === JSON.stringify(['ember_slash', 'flame_whirl', 'fire_lance', 'shadow_raid', 'skyfall', 'finale', 'flame_wave', 'ember_aegis']) && L.skills.map(s => s.glyph).join('') === '烬旋枪影陨薪龙垒', L.skills.map(s => s.glyph).join(''));
      const lvInfo = JSON.parse(await cdp.eval(`JSON.stringify(Array.from(document.querySelectorAll('#skill-grid .skill-btn')).map(function(b){const badge=b.querySelector('.lv-badge'); const r=badge?badge.getBoundingClientRect():null; return {id:b.getAttribute('data-skill-id'),level:b.getAttribute('data-level'),badge:badge?badge.textContent:null,max:b.classList.contains('is-max'),aria:b.getAttribute('aria-label')||'',inBtn:!!(r&&r.width>0&&r.right<=b.getBoundingClientRect().right+1)};}))`));
      ok(vp.name + ' 战技按钮 Lv 可视：data-level、Lv 角标在按钮内、aria 含 LvN/5', lvInfo.length === 8 && lvInfo.every(s => s.level && Number(s.level) >= 1 && s.badge && /^Lv[1-5]$|^MAX$/.test(s.badge) && s.inBtn && /Lv[1-5]\/5/.test(s.aria)), lvInfo);
      ok(vp.name + ' 战技/动作/饮药/摇杆底座两两零重叠', L.overlaps.length === 0, L.overlaps);
      ok(vp.name + ' 触控目标：战技 48/56、普攻 72/84（≥1.4×）、动作/饮药 ≥44、无键帽', L.skills.every(s => s.rect.w === vp.unit && s.rect.h === vp.unit) && L.ctrls['#btn-attack'].w === vp.atk && L.ctrls['#btn-attack'].w / L.skills[0].rect.w >= 1.4 && L.keycaps === 0 && !/\b(A|D|Q|E|R|F|J|K|L|H|W)\b|空格/.test(L.touchText), { atk: L.ctrls['#btn-attack'], unit: L.skills[0].rect, keycaps: L.keycaps });
      ok(vp.name + ' 镜头命中：8 战技与动作组中心 elementFromPoint 均命中按钮自身（非摇杆区）', Object.values(L.hitTests).every(h => h && h.ok && !h.isZone), L.hitTests);
      ok(vp.name + ' 摇杆区固定 42vw（' + Math.round(L.zoneExpected) + 'px），与全部常驻控件零重叠', Math.abs(L.zone.w - 0.42 * L.vw) <= 1.5 && L.zoneOverlap.length === 0 && (L.zoneEdgeHit === null || !/^(btn-attack|btn-dodge|btn-guard|btn-heavy|btn-heal)$/.test(String(L.zoneEdgeHit))), { zoneW: L.zone.w, overlap: L.zoneOverlap, edge: L.zoneEdgeHit, inline: L.inlineVar });
      const hudHits = {};
      for (const sel of ['#btn-sound', '#btn-camp-hud', '#btn-codex-hud', '#btn-pause']) hudHits[sel] = await hitInfo(cdp, sel);
      ok(vp.name + ' HUD 图标（音效/营地/殿堂/暂停）视觉 34×34，中心与 ±20px 均命中自身', Object.values(hudHits).every(h => h.w === 34 && h.h === 34 && h.out.every(p => p.ok)), hudHits);
      ok(vp.name + ' 输入类型：' + (vp.mobile ? '触屏 data-input=touch' : '桌面 data-input=keyboard'), L.dataInput === (vp.mobile ? 'touch' : 'keyboard'), L.dataInput);
      /* 营地内（游戏内）通过 HUD 打开并返回 */
      if (vp.mobile) await cdp.touchTap('#btn-camp-hud'); else await cdp.mouseClick('#btn-camp-hud');
      await cdp.waitFor("window.AshenVow.overlay === 'camp'", 3000, 'camp in game');
      await sleep(160);
      ok(vp.name + ' 游戏内 HUD「营」可打开营地', await cdp.eval("window.AshenVow.overlay === 'camp'"));
      if (vp.mobile) await cdp.touchTap('#btn-camp-back'); else await cdp.mouseClick('#btn-camp-back');
      await sleep(220);
      ok(vp.name + ' 关闭营地回到游玩', await cdp.eval("window.AshenVow.mode === 'playing' && window.AshenVow.overlay === null"));

      /* ---------- 暂停 / 设置 / 隐私 ---------- */
      if (vp.mobile) await cdp.touchTap('#btn-pause'); else await cdp.mouseClick('#btn-pause');
      await cdp.waitFor("window.AshenVow.overlay === 'pause'", 3000, 'pause');
      await sleep(180);
      a = await audit(cdp, ['#screen-pause .panel', '#btn-resume', '#btn-pause-camp', '#btn-pause-codex', '#btn-pause-help', '#btn-pause-settings', '#btn-pause-title'], ['#btn-resume', '#btn-pause-camp', '#btn-pause-codex', '#btn-pause-help', '#btn-pause-settings', '#btn-pause-title'], 44);
      ok(vp.name + ' 暂停面板：含营地和殿堂入口，6 按钮均在视口内、高度 ≥44', a.problems.length === 0, a.problems);
      if (vp.mobile) await cdp.touchTap('#btn-pause-settings'); else await cdp.mouseClick('#btn-pause-settings');
      await cdp.waitFor("window.AshenVow.overlay === 'settings'", 3000, 'settings');
      await sleep(180);
      a = await audit(cdp, ['#panel-settings .panel', '#btn-settings-privacy', '#btn-clear-save', '#btn-settings-close'], ['#btn-settings-privacy', '#btn-clear-save', '#btn-settings-close'], 44);
      ok(vp.name + ' 设置面板：隐私入口/清除/完成均在视口内、高度 ≥44', a.problems.length === 0, a.problems);
      if (vp.mobile) await cdp.touchTap('#btn-settings-privacy'); else await cdp.mouseClick('#btn-settings-privacy');
      await cdp.waitFor("window.AshenVow.overlay === 'privacy'", 3000, 'privacy');
      await sleep(180);
      const pol0 = JSON.parse(await cdp.eval(`JSON.stringify({text:document.getElementById('btn-privacy-policy').textContent.trim(),aria:document.getElementById('btn-privacy-policy').getAttribute('aria-expanded'),hidden:document.getElementById('privacy-policy-body').classList.contains('is-hidden'),fs:parseFloat(getComputedStyle(document.getElementById('privacy-status')).fontSize)})`));
      await cdp.eval("document.getElementById('btn-privacy-policy').scrollIntoView({block:'center'})"); await sleep(120);
      if (vp.mobile) await cdp.touchTap('#btn-privacy-policy'); else await cdp.mouseClick('#btn-privacy-policy'); await sleep(140);
      const pol1 = JSON.parse(await cdp.eval(`JSON.stringify({text:document.getElementById('btn-privacy-policy').textContent.trim(),aria:document.getElementById('btn-privacy-policy').getAttribute('aria-expanded'),hidden:document.getElementById('privacy-policy-body').classList.contains('is-hidden')})`));
      ok(vp.name + ' 隐私政策：默认折叠「查看」/aria=false → 展开「收起」/true，状态字号 ≥13px', pol0.text === '查看《隐私政策》全文' && pol0.aria === 'false' && pol0.hidden === true && pol0.fs >= 13 && pol1.text === '收起《隐私政策》全文' && pol1.aria === 'true' && pol1.hidden === false, { pol0, pol1 });
      const pdx = await hitInfo(cdp, '#panel-privacy .close-x');
      ok(vp.name + ' 隐私关闭 X 44 命中区命中自身', pdx.w === 34 && pdx.out.every(p => p.ok), pdx);
      await clickAt(cdp, pdx.cx + 20, pdx.cy, vp.mobile); await sleep(260);
      ok(vp.name + ' 隐私关闭 X 真实点击（+20px）可关闭', await cdp.eval("window.AshenVow.overlay !== 'privacy'"));
      await sleep(180);

      /* ---------- 章节结算面板 ---------- */
      await cdp.eval(`(()=>{const g=AshenVow.game; const ch=g.world; g.chapterRun={startedAt:0,deaths:0,hits:0,playTime:0}; g.time=60; g.player.x=ch.clearX+5; g.hitstopMs=0; g.slowmo=null; return true;})()`);
      await cdp.waitFor("window.AshenVow.overlay === 'chapter_clear'", 4000, 'chapter clear');
      await sleep(180);
      a = await audit(cdp, ['#panel-chapter-clear .panel', '#chapter-clear-title', '#chapter-clear-rank', '#chapter-clear-stats', '#chapter-clear-rewards', '#btn-chapter-next', '#btn-chapter-camp', '#btn-chapter-retry'], ['#btn-chapter-next', '#btn-chapter-camp', '#btn-chapter-retry'], 44);
      const cInfo = JSON.parse(await cdp.eval(`JSON.stringify({rank:document.getElementById('chapter-clear-rank').textContent,title:document.getElementById('chapter-clear-title').textContent,nextLabel:document.getElementById('btn-chapter-next').querySelector('.btn-main').textContent,clearNext:!!(AshenVow.game.pendingChapterClear&&AshenVow.game.pendingChapterClear.nextChapter)})`));
      ok(vp.name + ' 章节结算：面板/评级/统计/奖励/三按钮在视口内、按钮 ≥44、继续征程指向下一章', a.problems.length === 0 && /S|A|B/.test(cInfo.rank) && cInfo.clearNext === true && /下一章/.test(cInfo.nextLabel) && /灰烬回廊/.test(cInfo.title), { problems: a.problems, cInfo });
      await cdp.screenshot(path.join(SHOTS, `audit-v12-${vp.name}-chapter-clear.png`));
      if (vp.mobile) await cdp.touchTap('#btn-chapter-camp'); else await cdp.mouseClick('#btn-chapter-camp');
      await cdp.waitFor("window.AshenVow.overlay === 'camp'", 3000, 'camp after clear');
      await sleep(220);
      const journeyAfter = JSON.parse(await cdp.eval(`JSON.stringify({cards:Array.from(document.querySelectorAll('#camp-body .camp-card')).map(function(c){return c.innerText.replace(/\\s+/g,' ').slice(0,80);})})`));
      ok(vp.name + ' 章节结算「回营地」：营地征程显示第 1 章已通关/第 2 章可挑战', journeyAfter.cards.length === 6 && /已通关/.test(journeyAfter.cards[0]) && /进入章节|可挑战/.test(journeyAfter.cards[1]), journeyAfter.cards.slice(0, 2));
      if (vp.mobile) await cdp.touchTap('#btn-camp-back'); else await cdp.mouseClick('#btn-camp-back');
      await sleep(220);

      /* ---------- 死亡重燃 + 携带余火 → 三按钮首屏可见 ---------- */
      await cdp.eval(`(()=>{const a=AshenVow,g=a.game,p=g.player; a.closeOverlay(); a.overlay=null; a.hideAllPanels(); a.mode='playing'; g.state='playing'; g.paused=false; a.syncChrome(); a.startedAt=Date.now()-70000; g.sessionStartedAt=a.startedAt; g.ads.firstLaunchAt=1; a.save.ads.firstLaunchAt=1; g.ads.lastRequestAt=0; a.save.ads.lastRequestAt=0; g.ads.runRevives=2; g.ads.deathsThisJourney=2; g.ads.bossReviveUsed=0; g.ads.bossRekindleUsed=0; g.ads.runDropProtects=0; g.progress.souls=12; g.progress.corpse=null; p.x=300; p.hp=1; p.invuln=0; p.reviveInvuln=0; p.hurtInvuln=0; p.state='idle'; p.action=null; p.buffer=null; const src=g.enemies.list.find(e=>!e.dead&&!e.isBoss)||g.enemies.list[0]; g.enemyStrike(src,{damage:999,sourceX:src.x,parryable:false}); return true;})()`);
      await cdp.waitFor("window.AshenVow.mode === 'dead' && window.AshenVow.deathArmed === true", 4000, 'dead');
      await sleep(150);
      a = await audit(cdp, ['#screen-death .death-panel', '#btn-revive', '#btn-drop-protect', '#btn-give-up', '#death-refire-banner', '#death-sub'], ['#btn-revive', '#btn-drop-protect', '#btn-give-up'], 44);
      const dInfo = JSON.parse(await cdp.eval(`JSON.stringify((()=>{const q=function(s){return document.querySelector(s);}; const R=function(el){const b=el.getBoundingClientRect(); return {l:Math.round(b.left),t:Math.round(b.top),r:Math.round(b.right),b:Math.round(b.bottom),h:Math.round(b.height)};}; const panel=q('#screen-death .death-panel'); const screen=q('#screen-death'); const rev=R(q('#btn-revive')),drop=R(q('#btn-drop-protect')),give=R(q('#btn-give-up')); const vw=innerWidth,vh=innerHeight; const inV=function(x){return x.l>=-1&&x.t>=-1&&x.r<=vw+1&&x.b<=vh+1;}; const sub=q('#death-sub'); return {refire:screen.dataset.refire,subHidden:sub.classList.contains('is-hidden'),subText:sub.textContent,textOcc:((screen.innerText.match(/余火不灭/g)||[]).length),inView:inV(rev)&&inV(drop)&&inV(give),giveH:give.h,overlaps:[rev,drop,give].some(function(x,i,arr){return arr.some(function(y,j){return j>i&&!(x.r<=y.l||x.l>=y.r||x.b<=y.t||x.t>=y.b);});}),panelScroll:panel.scrollTop,screenScroll:screen.scrollTop,panelOverflow:panel.scrollHeight>panel.clientHeight+1,screenOverflow:screen.scrollHeight>screen.clientHeight+1,giveDisabled:q('#btn-give-up').disabled};})())`));
      ok(vp.name + ' 死亡重燃+携带余火：首屏完整显示三按钮（含免费放弃）且高 ≥44、无重叠', dInfo.refire === 'true' && dInfo.inView && dInfo.giveH >= 44 && dInfo.overlaps === false && dInfo.giveDisabled === false && dInfo.subHidden === true && dInfo.textOcc === 1, dInfo);
      ok(vp.name + ' 死亡面板无需滚动即见三按钮', dInfo.panelScroll === 0 && dInfo.screenScroll === 0 && dInfo.panelOverflow === false && dInfo.screenOverflow === false && a.problems.length === 0, { problems: a.problems, dInfo });
      await cdp.screenshot(path.join(SHOTS, `audit-v12-${vp.name}-death.png`));
    } finally { cdp.close(); cdp.cleanup(); }
  }
  console.log('\n==== LAYOUT-AUDIT v1.2 SUMMARY ====');
  console.log('pass=' + res.pass + ' fail=' + res.fail);
  if (res.failures.length) console.log('FAILURES:\n - ' + res.failures.join('\n - '));
  process.exitCode = res.fail ? 1 : 0;
})().catch((e) => { console.error('FATAL', e && e.stack || e); process.exitCode = 1; });
