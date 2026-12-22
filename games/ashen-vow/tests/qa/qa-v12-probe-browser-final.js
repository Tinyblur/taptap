'use strict';
const fs = require('fs');
const H = require('/tmp/qa-v12-final/tests/e2e/harness');
const { sleep } = H;
const checks = [];
function ok(name, cond, detail) { checks.push({ name, ok: !!cond, detail: detail === undefined ? null : detail }); console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail !== undefined && !cond ? ' :: ' + JSON.stringify(detail) : '')); }
const FAKE_TAP = `(function(){
  window.__TAP_LOG__={create:0,loads:0,shows:0,closes:0,errors:0};
  window.__TAP_MODE__='ended';
  window.tap={createRewardedVideoAd:function(opts){window.__TAP_LOG__.create++; var cbs={close:[],error:[]}; return {load:function(){window.__TAP_LOG__.loads++;return Promise.resolve();},show:function(){window.__TAP_LOG__.shows++; var m=window.__TAP_MODE__; setTimeout(function(){ if(m==='ended'){cbs.close.forEach(function(f){f({isEnded:true});});} else if(m==='cancelled'){cbs.close.forEach(function(f){f({isEnded:false});});} else if(m==='error'){cbs.error.forEach(function(f){f({errCode:'1004'});});} },30); return Promise.resolve();},onClose:function(f){cbs.close.push(f);},onError:function(f){cbs.error.push(f);},onLoad:function(){},destroy:function(){}};}};
})();`;
function rectScript(sels) {
  return `JSON.stringify((()=>{const R=(el)=>{if(!el) return null; const cs=getComputedStyle(el); const b=el.getBoundingClientRect(); if(cs.display==='none'||cs.visibility==='hidden'||b.width<1||b.height<1) return null; return {l:Math.round(b.left*10)/10,t:Math.round(b.top*10)/10,r:Math.round(b.right*10)/10,b:Math.round(b.bottom*10)/10,w:Math.round(b.width*10)/10,h:Math.round(b.height*10)/10};};
  const out={vw:innerWidth,vh:innerHeight,docW:document.documentElement.scrollWidth,items:{},skills:[],keycaps:document.querySelectorAll('#touch-controls .keycap, #interact-wrap .keycap').length,touchText:document.getElementById('touch-controls').innerText};
  ${JSON.stringify(sels)}.forEach(s=>{out.items[s]=R(document.querySelector(s));});
  Array.from(document.querySelectorAll('#skill-grid .skill-btn')).forEach(el=>{out.skills.push({id:el.getAttribute('data-skill-id'),r:R(el),row:el.getAttribute('data-row'),col:el.getAttribute('data-col'),level:el.getAttribute('data-level')});});
  out.skillCount=document.getElementById('touch-controls').getAttribute('data-skill-count');
  return out;})())`;
}
function overlap(a,b){if(!a||!b)return 0;const w=Math.min(a.r,b.r)-Math.max(a.l,b.l),h=Math.min(a.b,b.b)-Math.max(a.t,b.t);return w>0&&h>0?w*h:0;}
function coreRect(L){return {l:0.26*L.vw,r:0.74*L.vw,t:0.20*L.vh,b:0.82*L.vh};}
async function enter(cdp, mobile, consent) {
  await (mobile?cdp.touchTap('#btn-consent-no'):cdp.mouseClick('#btn-consent-no')); await sleep(220);
  await (mobile?cdp.touchTap('#btn-primary'):cdp.mouseClick('#btn-primary'));
  await cdp.waitFor("AshenVow.overlay === 'tutorial'", 5000, 'tutorial'); await sleep(150);
  await (mobile?cdp.touchTap('#btn-tutorial-close'):cdp.mouseClick('#btn-tutorial-close'));
  await cdp.waitFor("AshenVow.mode === 'playing'", 5000, 'playing'); await sleep(220);
}
async function forceDeath(cdp) {
  return JSON.parse(await cdp.eval(`JSON.stringify((()=>{const a=AshenVow,g=a.game,p=g.player; if(a.mode==='playing'){ p.invuln=0;p.reviveInvuln=0;p.hurtInvuln=0;p.warmthTimer=0;p.hp=1;p.state='idle';p.action=null; let src=g.enemies.list.find(e=>e.type==='husk'&&!e.dead)||g.enemies.list.find(e=>!e.dead&&!e.isBoss); if(!src){src=g.enemies.list.find(e=>!e.isBoss&&!e.isMidBoss); src.dead=false; src.hp=src.maxHp; src.state='idle';} g.state='playing'; g.enemyStrike(src,{damage:999,sourceX:src.x,parryable:false}); } return {mode:a.mode};})())`));
}
(async () => {
  const vps=[{w:844,h:390,port:8230,dbg:9490,mobile:true,dpr:2},{w:667,h:375,port:8231,dbg:9491,mobile:true,dpr:2},{w:1280,h:720,port:8232,dbg:9492,mobile:false,dpr:1}];
  for (const vp of vps) {
    const tag=vp.w+'x'+vp.h;
    const srv=await H.startFileServer('/tmp/qa-v12-final', vp.port);
    const cdp=await H.launch({port:vp.port,debugPort:vp.dbg,width:vp.w,height:vp.h,mobile:vp.mobile,dpr:vp.dpr,clearStorage:false,shotsDir:'/tmp/qa-v12-probes/shots'});
    try {
      await cdp.send('Page.addScriptToEvaluateOnNewDocument',{source:FAKE_TAP});
      await cdp.eval('localStorage.clear()');
      await cdp.send('Page.navigate',{url:'http://127.0.0.1:'+vp.port+'/index.html'});
      await cdp.waitFor('window.__ASHEN_READY__ === true',15000,'boot'); await sleep(350);
      await enter(cdp, vp.mobile);
      await cdp.eval(`(()=>{const a=AshenVow,g=a.game; a.startedAt=Date.now()-70000; g.sessionStartedAt=a.startedAt; g.ads.firstLaunchAt=1; a.save.ads.firstLaunchAt=1; g.ads.lastRequestAt=0; a.save.ads.lastRequestAt=0; return true;})()`);
      const sels=['#joystick-zone','#joystick-base','#btn-attack','#btn-dodge','#btn-guard','#btn-heavy','#btn-heal','#skill-grid','#interact-wrap','#btn-interact','#skill-cluster','#combo','#hud','.hud-right','#boss-bar'];
      const L=JSON.parse(await cdp.eval(rectScript(sels)));
      const C=coreRect(L);
      const skills=L.skills.map(s=>s.r).filter(Boolean);
      const all=L.skills.map(s=>({id:'skill:'+s.id,r:s.r})).concat(['#joystick-base','#btn-attack','#btn-dodge','#btn-guard','#btn-heavy','#btn-heal'].map(i=>({id:i,r:L.items[i]})));
      const missing=all.filter(x=>!x.r).map(x=>x.id);
      const outside=all.filter(x=>x.r&&(x.r.l<-1||x.r.t<-1||x.r.r>L.vw+1||x.r.b>L.vh+1)).map(x=>x.id);
      const ov=[]; for(let i=0;i<all.length;i++) for(let j=i+1;j<all.length;j++){const a=overlap(all[i].r,all[j].r); if(a>0) ov.push([all[i].id,all[j].id,a]);}
      const coreOv=L.skills.filter(s=>s.r&&overlap(s.r,C)>0).map(s=>s.id);
      const leftOk=L.skills.every(s=>s.r && s.r.l >= 0.74*L.vw - 0.5);
      const centerDist=L.skills.map(s=>s.r?Math.hypot((s.r.l+s.r.r)/2-L.vw/2,(s.r.t+s.r.b)/2-L.vh/2)/L.vw:0);
      const minCenter=Math.min.apply(null,centerDist);
      ok(tag+' 8 skills: all visible, left>=0.74W, CORE intersection 0, center dist>=0.25W', L.skills.length===8 && skills.length===8 && missing.length===0 && outside.length===0 && L.skillCount==='8' && leftOk && coreOv.length===0 && minCenter>=0.25, {n:L.skills.length,leftOk,coreOv,minCenter,lefts:L.skills.map(s=>[s.id,s.r&&s.r.l]),order:L.skills.map(s=>s.id).join(',')});
      ok(tag+' no overlap among joystick/attack/dodge/guard/heavy/heal/8 skills; all in viewport', ov.length===0 && missing.length===0 && outside.length===0, {ov,missing,outside});
      ok(tag+' sizes: skills>=44, attack>=72 & >=1.4x skill, others>=44, joystick base 112/128, no keycaps', L.skills.every(s=>s.r.w>=44&&s.r.h>=44) && L.items['#btn-attack'].w>=72 && L.items['#btn-attack'].w/L.skills[0].r.w>=1.4 && ['#btn-dodge','#btn-guard','#btn-heavy','#btn-heal'].every(i=>L.items[i]&&L.items[i].w>=44&&L.items[i].h>=44) && [112,128].indexOf(L.items['#joystick-base'].w)>=0 && L.keycaps===0, {skills:L.skills.map(s=>[s.id,s.r.w,s.r.h]),atk:L.items['#btn-attack'],joy:L.items['#joystick-base'],keycaps:L.keycaps});
      // UED final layout comparison (4x2 wide / 3x3 667)
      const expected = vp.w===844?{l:628,t:142,r:832,b:242}: (vp.w===667?{l:503,t:77,r:655,b:229}:{l:1016,t:424,r:1264,b:544});
      const sg=L.items['#skill-grid'];
      const layoutMatch=Math.abs(sg.l-expected.l)<=1&&Math.abs(sg.t-expected.t)<=1&&Math.abs(sg.r-expected.r)<=1&&Math.abs(sg.b-expected.b)<=1;
      checks.push({name:tag+' INFO skill-grid vs UED final',ok:true,detail:{actual:sg,expected}});
      console.log('INFO '+tag+' skill-grid actual vs UED expected:',JSON.stringify({actual:sg,expected,match:layoutMatch,cols:vp.w===667?3:4}));
      // action group vs UED final expected (L-shape positions from §2.3)
      const uedAct = vp.w===844?{'#btn-attack':[760,308,832,380],'#btn-dodge':[704,332,752,380],'#btn-heavy':[704,278,752,326],'#btn-guard':[772,254,820,302],'#btn-heal':[646,332,694,380]}: (vp.w===667?{'#btn-attack':[583,293,655,365],'#btn-dodge':[527,317,575,365],'#btn-heavy':[527,263,575,311],'#btn-guard':[595,239,643,287],'#btn-heal':[469,317,517,365]}:{'#btn-attack':[1180,620,1264,704],'#btn-dodge':[1114,648,1170,704],'#btn-heavy':[1114,584,1170,640],'#btn-guard':[1194,556,1250,612],'#btn-heal':[1046,648,1102,704]});
      const actDevs={};
      for(const k in uedAct){const r=L.items[k]; if(!r) continue; const e=uedAct[k]; if(Math.abs(r.l-e[0])>1||Math.abs(r.t-e[1])>1||Math.abs(r.r-e[2])>1||Math.abs(r.b-e[3])>1) actDevs[k]={actual:[r.l,r.t,r.r,r.b],ued:e};}
      checks.push({name:tag+' INFO action group vs UED final',ok:true,detail:actDevs});
      console.log('INFO '+tag+' action-group deviates from UED final:',JSON.stringify(actDevs));
      // elementFromPoint hit
      const hits=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const out={}; for(const el of document.querySelectorAll('#skill-grid .skill-btn, #btn-attack, #btn-dodge, #btn-guard, #btn-heavy, #btn-heal')){const r=el.getBoundingClientRect(); const x=r.left+r.width/2,y=r.top+r.height/2; const h=document.elementFromPoint(x,y); out[(el.getAttribute('data-skill-id')||el.id)]={hit:!!h&&(h===el||el.contains(h)),zone:!!h&&!!h.closest&&!!h.closest('#joystick-zone')};} return out;})())`));
      ok(tag+' elementFromPoint: all 8 skills + 5 action buttons centers hit themselves (not joystick-zone)', Object.keys(hits).length===13 && Object.values(hits).every(x=>x.hit&&!x.zone), hits);
      const joyW=await cdp.eval(`document.getElementById('joystick-zone').getBoundingClientRect().width`);
      ok(tag+' joystick zone width = 0.42W (±2px)', Math.abs(joyW-0.42*vp.w)<=2, {joyW,exp:0.42*vp.w});
      ok(tag+' skill order = config skillOrder; touch no keycap text', L.skills.map(s=>s.id).join(',')==='ember_slash,flame_whirl,fire_lance,shadow_raid,skyfall,finale,flame_wave,ember_aegis' && L.keycaps===0 && !/\b(W|A|D|Q|E|R|F|J|K|L|H)\b|空格/.test(L.touchText.replace(/余火|余烬|余温|余火露|余火壁垒|余火难度/g,'')), {order:L.skills.map(s=>s.id),text:L.touchText.slice(0,80)});
      // real click on leftmost skill (ember_slash) via touch/mouse
      await cdp.eval(`(()=>{const g=AshenVow.game,p=g.player; p.cooldowns={}; p.stamina=110; p.state='idle'; p.action=null; return true;})()`);
      const elSel='.skill-btn[data-skill-id="ember_slash"]';
      const er=await cdp.rect(elSel);
      if (vp.mobile) { await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:er.x,y:er.y,id:1,radiusX:4,radiusY:4,force:1}]}); await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); }
      else await cdp.mouseClick(elSel);
      await sleep(180);
      const cast=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const p=AshenVow.game.player; return {cd:p.cooldowns.ember_slash||0,sta:p.stamina,state:p.state};})())`));
      ok(tag+' real click/tap on ember_slash casts skill (cd>0, stamina 110->92)', cast.cd>0 && cast.sta===92, cast);

      // camp panel via pause? use openOverlay('camp') but also test title entry with reload later. First camp tabs & content:
      await cdp.eval(`(()=>{const a=AshenVow; a.openOverlay('camp'); return true;})()`);
      await cdp.waitFor("AshenVow.overlay === 'camp'",3000,'camp'); await sleep(220);
      const camp=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const p=document.getElementById('panel-camp'); const body=document.getElementById('camp-body'); const tabs=Array.from(document.querySelectorAll('#camp-tabs [data-camp-tab]')); const cards=Array.from(document.querySelectorAll('#camp-body .camp-card[data-chapter]')); return {open:!p.classList.contains('is-hidden'),bodyW:body.scrollWidth,clientW:body.clientWidth,bodyH:Math.round(body.getBoundingClientRect().height),bodyClientH:body.clientHeight,bodyScrollH:body.scrollHeight,tabsBodyH:0,tabCount:tabs.length,tabs:tabs.map(t=>({id:t.getAttribute('data-camp-tab'),h:Math.round(t.getBoundingClientRect().height),w:Math.round(t.getBoundingClientRect().width)})),cardCount:cards.length,chapters:cards.map(c=>({id:c.getAttribute('data-chapter'),state:c.getAttribute('data-state'),selected:c.getAttribute('data-selected'),rankFlames:c.querySelectorAll('.rank-flames,.rank-flame').length,locked:c.classList.contains('is-locked'),text:c.innerText.slice(0,60)})),redDots:Array.from(document.querySelectorAll('#panel-camp .red-dot')).filter(function(e){return !e.classList.contains('is-hidden') && getComputedStyle(e).display!=='none';}).length,rankFlamesEls:document.querySelectorAll('#camp-body .rank-flames').length,sticky:document.querySelectorAll('#panel-camp #camp-actionbar,#panel-camp .camp-actionbar').length,backH:Math.round(document.getElementById('btn-camp-back').getBoundingClientRect().height)};})())`));
      ok(tag+' camp opens: 6 tabs, no horizontal overflow, 6 chapter cards, ch1 open & ch2-6 locked, back>=44', camp.open && camp.tabCount===6 && camp.bodyW<=camp.clientW+1 && camp.cardCount===6 && camp.chapters.length===6 && camp.chapters[0].locked===false && camp.chapters.slice(1).every(c=>c.locked===true) && camp.backH>=44, camp);
      const bodyTarget=vp.w===844?242:(vp.w===667?231:552);
      ok(tag+' UED camp P0: tabs>=44, sticky actionbar, full-screen camp body>=target, chapter data-state/selected/rank-flames, visible red dots', camp.tabs.every(t=>t.h>=44) && camp.sticky>0 && camp.bodyH>=bodyTarget-2 && camp.chapters.every(c=>c.state) && camp.chapters.some(c=>c.selected==='true') && camp.rankFlamesEls===6 && camp.redDots>0, {tabs:camp.tabs,sticky:camp.sticky,bodyH:camp.bodyH,bodyTarget,states:camp.chapters.map(c=>[c.id,c.state,c.selected,c.rankFlames]),flamesEls:camp.rankFlamesEls,redDots:camp.redDots});
      // click locked ch2 button disabled / card locked; start ch1 enters game ch1
      const lockedClick=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const a=AshenVow; const c=document.querySelector('#camp-body [data-chapter="ch2"]'); a._campTab='chapters'; const before=a.scene; c.click(); return {scene:a.scene,overlay:a.overlay,chapter:a.game.chapterId};})())`));
      ok(tag+' locked ch2 cannot be entered (click card stays camp, chapterId remains ch1)', lockedClick.overlay==='camp' && lockedClick.chapter==='ch1', lockedClick);
      // start ch1 via real click
      await cdp.eval(`(()=>{document.querySelector('#camp-body [data-camp-action="start-chapter"][data-chapter="ch1"]').scrollIntoView({block:'center'});})()`); await sleep(100);
      await (vp.mobile?cdp.touchTap('#camp-body [data-camp-action="start-chapter"][data-chapter="ch1"]'):cdp.mouseClick('#camp-body [data-camp-action="start-chapter"][data-chapter="ch1"]'));
      await cdp.waitFor("AshenVow.overlay === null && AshenVow.mode === 'playing'",4000,'start ch1'); await sleep(250);
      const started=JSON.parse(await cdp.eval(`JSON.stringify({chapter:AshenVow.game.chapterId,scene:AshenVow.scene,skills:document.querySelectorAll('#skill-grid .skill-btn').length,cp:AshenVow.game.world.checkpoints.length})`));
      ok(tag+' start ch1 from camp enters ch1 (2 checkpoints, 8 skill buttons)', started.chapter==='ch1' && started.skills===8 && started.cp===2, started);
      // camp weapons/skills/appearance/activity panels counts
      await cdp.eval(`AshenVow.openOverlay('camp')`); await sleep(220);
      const tabData={};
      for (const tab of ['weapons','skills','appearance','activity','codex']) {
        await (vp.mobile?cdp.touchTap('#camp-tabs [data-camp-tab="'+tab+'"]'):cdp.mouseClick('#camp-tabs [data-camp-tab="'+tab+'"]')); await sleep(180);
        tabData[tab]=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const b=document.getElementById('camp-body'); return {cards:b.querySelectorAll('.camp-card').length,overflow:b.scrollWidth>b.clientWidth+1,textLen:b.innerText.length,signin:b.querySelectorAll('.camp-signin-day').length,mods:b.querySelectorAll('.camp-mod').length,disabledBtn:b.querySelectorAll('button[disabled]').length,actions:Array.from(b.querySelectorAll('button')).map(x=>x.getAttribute('data-camp-action')).filter(Boolean)};})())`));
      }
      ok(tag+' camp panels: weapons 5 cards, skills 8 cards, appearance 6 skin+4 fx cards, signin 7 cells, trial >=1 modifier, no overflow', tabData.weapons.cards===5 && tabData.skills.cards===8 && tabData.appearance.cards===10 && tabData.activity.signin===7 && tabData.activity.mods>=1 && Object.values(tabData).every(t=>!t.overflow), tabData);
      // UED P0-2: skill Lv badge/data-level/aria
      const lv=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const btns=Array.from(document.querySelectorAll('#skill-grid .skill-btn')); return {n:btns.length,levels:btns.map(b=>b.getAttribute('data-level')),badges:document.querySelectorAll('#skill-grid .lv-badge').length,ariaLv:btns.filter(b=>{const a=b.getAttribute('aria-label')||''; return a.indexOf('Lv')>=0 && a.indexOf('/5')>=0;}).length,lv5Max:btns.filter(b=>b.classList.contains('is-max')).length};})())`));
      ok(tag+' UED P0-2 skill Lv visible: data-level on 8, .lv-badge, aria LvN/5', lv.n===8 && lv.levels.every(x=>x!==null&&x>=1) && lv.badges>=8 && lv.ariaLv===8, lv);
      // UED P0-4 teaching copy contradiction
      const teach=JSON.parse(await cdp.eval(`JSON.stringify(AV.CONFIG.tutorial.touchLines)`));
      ok(tag+' UED P0-4 teaching copy matches L-shape/4x2:3x3 (no bottom-row/2x4 contradiction)', !teach.some(x=>/底部一排是闪避、格挡、重击/.test(x)) && !teach.some(x=>/2×4/.test(x)), teach);
      // signin cells single row (UED P2-1); switch to activity tab first
      await (vp.mobile?cdp.touchTap('#camp-tabs [data-camp-tab="activity"]'):cdp.mouseClick('#camp-tabs [data-camp-tab="activity"]')); await sleep(180);
      const si=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const els=Array.from(document.querySelectorAll('.camp-signin-day')); const tops=Array.from(new Set(els.map(e=>Math.round(e.getBoundingClientRect().top)))); return {n:els.length,rows:tops.length,tops:tops};})())`));
      ok(tag+' sign-in 7 cells single row (UED P2-1; 667 requirement)', si.n===7 && (vp.w!==667 || si.rows===1), si);
      // privacy policy v1.1 + local data
      const pol=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const t=document.getElementById('privacy-policy-body').innerText; return {v11:/隐私政策（v1\.1）/.test(t),signIn:/签到/.test(t),trial:/试炼/.test(t),notBound:/互不绑定|不看广告/.test(t)};})())`));
      ok(tag+' legal P1: privacy policy v1.1 with signIn/trial local data + not-bound-to-ads clause', pol.v11 && pol.signIn && pol.trial && pol.notBound, pol);
      // sign-in claim real click in activity tab
      await (vp.mobile?cdp.touchTap('#camp-tabs [data-camp-tab="activity"]'):cdp.mouseClick('#camp-tabs [data-camp-tab="activity"]')); await sleep(150);
      const claimBtnDisabled=await cdp.eval(`document.querySelector('#camp-body [data-camp-action="signin-claim"]').disabled`);
      await (vp.mobile?cdp.touchTap('#camp-body [data-camp-action="signin-claim"]'):cdp.mouseClick('#camp-body [data-camp-action="signin-claim"]')); await sleep(250);
      const signState=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const p=AshenVow.save.progress; return {streak:p.signIn.streak,souls:p.souls,ember:p.materials.ember_crystal,last:p.signIn.lastDate,claimedBtn:document.querySelector('#camp-body [data-camp-action="signin-claim"]').disabled,tap:window.__TAP_LOG__};})())`));
      ok(tag+' signin claim real click: streak1, +80 souls +10 crystal, button disabled after, 0 tap calls', claimBtnDisabled===false && signState.streak===1 && signState.souls===80 && signState.ember===10 && signState.claimedBtn===true && signState.tap.create===0, signState);
      // trial start real click → enters trial in ch1
      await cdp.eval(`(()=>{const b=document.querySelector('#camp-body [data-camp-action="trial-start"]'); if(b) b.scrollIntoView({block:'center'}); return true;})()`); await sleep(100);
      await (vp.mobile?cdp.touchTap('#camp-body [data-camp-action="trial-start"]'):cdp.mouseClick('#camp-body [data-camp-action="trial-start"]'));
      await cdp.waitFor("AshenVow.overlay === null && AshenVow.mode === 'playing'",4000,'trial start'); await sleep(250);
      const trial=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const g=AshenVow.game; return {chapter:g.chapterId,trial:!!g.trial,used:AshenVow.save.progress.trials.attemptsUsed,remaining:g.trial?AV.Activities.trialStatus(AshenVow.save.progress,Date.now()).remaining:null};})())`));
      ok(tag+' trial start real click: enters trial mode in ch1, attemptsUsed 1 / remaining 2', trial.trial===true && trial.chapter==='ch1' && trial.used===1 && trial.remaining===2, trial);
      // leave trial: return to camp via pause? force back to camp
      await cdp.eval(`(()=>{const a=AshenVow; a.game.finishTrialRun(false); return true;})()`); await sleep(200);
      const trialEnd=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const g=AshenVow.game; return {pending:!!g.pendingChapterClear,rank:g.pendingChapterClear&&g.pendingChapterClear.rank,trial:g.pendingChapterClear&&g.pendingChapterClear.trial};})())`));
      ok(tag+' trial fail settlement: pending trial result, rank B, not chapter clear', trialEnd.pending && trialEnd.trial===true && trialEnd.rank==='B', trialEnd);
      // close chapter clear / camp if visible
      await cdp.eval(`(()=>{const a=AshenVow; a.game.pendingChapterClear=null; if(a.overlay) a.closeOverlay(); return true;})()`); await sleep(150);

      /* death panel (rekindle + carried) regression */
      await cdp.eval(`(()=>{const a=AshenVow; a.applyConsent('granted'); const g=a.game; if(g.chapterId!=='ch1') g.loadChapter('ch1',{checkpointIndex:0}); g.progress.souls=12; g.progress.corpse=null; g.ads.deathsThisJourney=2; g.ads.lastRequestAt=0; a.save.ads.lastRequestAt=0; g.player.hp=120; g.player.invuln=0; g.player.reviveInvuln=0; g.player.hurtInvuln=0; g.player.state='idle'; g.player.action=null; g.state='playing'; g.paused=false; a.mode='playing'; a.scene='game'; if(a.overlay) a.closeOverlay(); return true;})()`);
      await forceDeath(cdp);
      await cdp.waitFor("AshenVow.mode === 'dead'",4000,'dead'); await cdp.waitFor("AshenVow.deathArmed === true",2500,'armed'); await sleep(150);
      const dk=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const q=s=>document.querySelector(s); const R=el=>{const r=el.getBoundingClientRect(); const cs=getComputedStyle(el); return {l:Math.round(r.left),t:Math.round(r.top),r:Math.round(r.right),b:Math.round(r.bottom),w:Math.round(r.width),h:Math.round(r.height),vis:cs.display!=='none'&&cs.visibility!=='hidden'&&r.width>0};}; const sd=q('#screen-death'),dp=q('.death-panel'); const gy=q('#btn-give-up'),rev=q('#btn-revive'),drop=q('#btn-drop-protect'); return {refire:sd.dataset.refire,rev:R(rev),drop:R(drop),give:R(gy),subHidden:getComputedStyle(q('#death-sub')).display==='none'||q('#death-sub').classList.contains('is-hidden'),occ:(sd.innerText.match(/余火不灭/g)||[]).length,screenScroll:[sd.scrollTop,sd.scrollHeight,sd.clientHeight],panelScroll:[dp.scrollTop,dp.scrollHeight,dp.clientHeight],vw:innerWidth,vh:innerHeight};})())`));
      const inVp=r=>r.vis&&r.l>=-0.5&&r.t>=-0.5&&r.r<=dk.vw+0.5&&r.b<=dk.vh+0.5;
      ok(tag+' v1.1 death regression (rekindle+carried): 3 buttons first-screen visible >=44, no scroll, #death-sub hidden, single banner', dk.refire==='true' && inVp(dk.rev)&&inVp(dk.drop)&&inVp(dk.give)&&dk.rev.h>=44&&dk.drop.h>=44&&dk.give.h>=44&&dk.subHidden&&dk.occ===1&&dk.screenScroll[1]<=dk.screenScroll[2]+1&&dk.panelScroll[1]<=dk.panelScroll[2]+1, dk);
      // give up to checkpoint
      await (vp.mobile?cdp.touchTap('#btn-give-up'):cdp.mouseClick('#btn-give-up')); await cdp.waitFor("AshenVow.mode === 'playing'",4000,'giveup'); await sleep(200);

      /* privacy policy sync regression */
      await cdp.eval(`AshenVow.openOverlay('privacy')`); await cdp.waitFor("AshenVow.overlay === 'privacy'",3000,'privacy'); await sleep(180);
      const pr0=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const b=document.getElementById('btn-privacy-policy'),body=document.getElementById('privacy-policy-body'); return {t:b.textContent,a:b.getAttribute('aria-expanded'),h:getComputedStyle(body).display==='none'||body.classList.contains('is-hidden')};})())`));
      await (vp.mobile?cdp.touchTap('#btn-privacy-policy'):cdp.mouseClick('#btn-privacy-policy')); await sleep(180);
      const pr1=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const b=document.getElementById('btn-privacy-policy'),body=document.getElementById('privacy-policy-body'); return {t:b.textContent,a:b.getAttribute('aria-expanded'),h:getComputedStyle(body).display==='none'||body.classList.contains('is-hidden'),len:body.innerText.length};})())`));
      ok(tag+' privacy policy three-state sync regression (collapsed -> expanded)', /查看《隐私政策》全文/.test(pr0.t)&&pr0.a==='false'&&pr0.h&&/收起《隐私政策》全文/.test(pr1.t)&&pr1.a==='true'&&!pr1.h&&pr1.len>1000, {pr0,pr1:{t:pr1.t,a:pr1.a,h:pr1.h,len:pr1.len}});
      ok(tag+' no page errors/console errors (excluding socket reset)', cdp.pageErrors.length===0 && cdp.consoleErrors.filter(x=>!/ERR_CONNECTION_RESET|ERR_SOCKET_NOT_CONNECTED/.test(x)).length===0, {pe:cdp.pageErrors,ce:cdp.consoleErrors.slice(0,3)});
    } catch(e) { console.error('V12 PROBE '+tag+' ERROR', e&&e.stack||e); ok(tag+' probe executed without exception', false, String(e&&e.stack||e)); }
    finally { cdp.close(); cdp.cleanup(); srv.close(); }
  }
  const summary={total:checks.length,passed:checks.filter(c=>c.ok).length,failed:checks.filter(c=>!c.ok).length};
  console.log('\nPROBE-BROWSER-V12 SUMMARY:',JSON.stringify(summary));
  if(summary.failed) console.log('FAILED:',checks.filter(c=>!c.ok).map(c=>c.name));
  fs.writeFileSync('/tmp/qa-v12-probes/probe-browser-v12.json',JSON.stringify({summary,failedNames:checks.filter(c=>!c.ok).map(c=>c.name),checks},null,2));
})().catch(e=>{console.error('PROBE ERROR',e&&e.stack||e);process.exitCode=2;});
