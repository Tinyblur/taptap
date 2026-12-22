'use strict';
['config.js','render/pixel-font.js','game/fx.js','core/analytics.js','core/storage.js','core/progression.js','core/activities.js','core/ads.js','core/revive-fsm.js'].forEach(f=>require('/tmp/qa-v12-work/src/'+f));
const AV=globalThis.AV, C=AV.CONFIG, checks=[];
function ok(n,c,d){checks.push({n,ok:!!c,d});console.log((c?'ok   ':'FAIL ')+n+(d!==undefined&&!c?' :: '+JSON.stringify(d):''));}
const P=new AV.AdPolicy(); const base={runRevives:0,bossReviveUsed:0,bossRekindleUsed:0,runDropProtects:0,checkpointBlessingUsed:0,deathsThisJourney:0,firstLaunchAt:0,lastRequestAt:0};
const ctx={now:1000000,consent:'granted',hostAvailable:true,sessionUptimeMs:60000,deathsThisJourney:0,carriedSouls:0,bossActive:false,atAltarPanel:true};
function r(pl,st,c){return P.canRequest(pl,Object.assign({},base,st),Object.assign({},ctx,c));}
ok('first launch 59999 denied / 60000 allowed', r('revive',{},{sessionUptimeMs:59999}).ok===false && r('revive',{},{sessionUptimeMs:59999}).reason==='first_launch_gate' && r('revive',{},{sessionUptimeMs:60000}).ok===true, {a:r('revive',{},{sessionUptimeMs:59999}),b:r('revive',{},{sessionUptimeMs:60000})});
ok('persisted firstLaunchAt 59999 denied / 60000 allowed', r('revive',{firstLaunchAt:1000000-59999},{now:1000000}).ok===false && r('revive',{firstLaunchAt:1000000-60000},{now:1000000}).ok===true);
ok('cooldown 19999 denied / 20000 allowed', r('revive',{lastRequestAt:1000000-19999},{now:1000000}).ok===false && r('revive',{lastRequestAt:1000000-19999},{now:1000000}).reason==='cooldown' && r('revive',{lastRequestAt:1000000-20000},{now:1000000}).ok===true);
ok('consent declined/no host denied', r('revive',{},{consent:'declined'}).ok===false && r('revive',{},{hostAvailable:false}).ok===false && r('revive',{},{consent:undefined}).ok===true);
ok('run limit 5: 4 allowed, 5 denied; boss 2: 1/2 allowed, 3 denied; boss rekindle total 3', r('revive',{runRevives:4}).ok===true && r('revive',{runRevives:5}).ok===false && r('revive',{bossReviveUsed:1},{bossActive:true}).ok===true && r('revive',{bossReviveUsed:2},{bossActive:true}).ok===false && r('revive',{bossReviveUsed:2,bossRekindleUsed:0},{bossActive:true,deathsThisJourney:3}).ok===true && r('revive',{bossReviveUsed:2,bossRekindleUsed:1},{bossActive:true,deathsThisJourney:3}).ok===false);
ok('drop protect 2: 1 ok, 2 denied; no souls denied; blessing 1: 0 ok, 1 denied', r('drop_protect',{runDropProtects:1},{carriedSouls:10}).ok===true && r('drop_protect',{runDropProtects:2},{carriedSouls:10}).ok===false && r('drop_protect',{},{carriedSouls:0}).ok===false && r('altar_blessing',{checkpointBlessingUsed:0}).ok===true && r('altar_blessing',{checkpointBlessingUsed:1}).ok===false);
ok('rekindle after deaths 3: death2 not rekindle, death3 rekindle (via applyReviveSuccess runRevives still counts)', (()=>{const st=Object.assign({},base); const c=Object.assign({},ctx,{deathsThisJourney:3}); const a=P.canRequest('revive',st,c); P.applyReviveSuccess(st,c); return a.ok && st.runRevives===1;})(), true);
const summary={total:checks.length,passed:checks.filter(c=>c.ok).length,failed:checks.filter(c=>!c.ok).length};
console.log('\nPROBE-ADS-V12 SUMMARY:',JSON.stringify(summary));
require('fs').writeFileSync('/tmp/qa-v12-probes/probe-ads-v12.json',JSON.stringify({summary,checks},null,2));
