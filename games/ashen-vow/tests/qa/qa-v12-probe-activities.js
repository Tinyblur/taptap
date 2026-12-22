'use strict';
['config.js','render/pixel-font.js','game/fx.js','core/analytics.js','core/storage.js','core/progression.js','core/activities.js'].forEach(f=>require('/tmp/qa-v12-work/src/'+f));
const AV=globalThis.AV, A=AV.Activities; const checks=[];
function ok(n,c,d){checks.push({n,ok:!!c,d});console.log((c?'ok   ':'FAIL ')+n+(d!==undefined&&!c?' :: '+JSON.stringify(d):''));}
function iso(y,m,d){return new Date(y,m-1,d,12,0,0).getTime();}
// duplicate limited reward: own day3 fx then claim day3 on a fresh streak, check both souls80+shard4
let p=AV.defaultSave(0).progress; p.fxSkins.owned.push('fx_blood_moon');
// simulate day1/day2 claims then day3
A.claimSignIn(p,iso(2026,12,1)); A.claimSignIn(p,iso(2026,12,2));
const s0=p.souls, sh0=p.materials.skill_shard;
const r=A.claimSignIn(p,iso(2026,12,3));
ok('duplicate day3 limited fx: grants souls80+skill_shard4 (PRD), not single item', r.ok && r.duplicates && r.duplicates.length===1 && p.souls-s0===80 && p.materials.skill_shard-sh0===4, {r,souls:p.souls-s0,shard:p.materials.skill_shard-sh0});
// duplicate day7 skin
let q=AV.defaultSave(0).progress; q.skins.owned.push('blood_moon_lord');
for(let i=1;i<=6;i++) A.claimSignIn(q,iso(2026,12,1+i-1));
const s7=q.souls, sh7=q.materials.skill_shard;
const r7=A.claimSignIn(q,iso(2026,12,7));
ok('duplicate day7 limited skin: grants souls80+skill_shard4 + base souls200? (PRD says 余火80+结晶4 instead of skin, plus day7 souls200)', r7.ok && r7.duplicates && q.souls-s7>=80 && q.materials.skill_shard-sh7>=4, {r7,deltaSouls:q.souls-s7,deltaShard:q.materials.skill_shard-sh7});
// makeup 7-day window: last claim 8 days ago, broken -> should reject if 7-day window implemented; current behavior accepts
let m=AV.defaultSave(0).progress; m.souls=1000; A.claimSignIn(m,iso(2026,11,1));
const st=A.signInStatus(m,iso(2026,11,10)); // gap 9
const mk=A.makeupSignIn(m,iso(2026,11,10));
ok('makeup gap 9 days rejected per PRD "断签后 7 天内" (expected fixed); current implementation rejects?', mk.ok===false, {status:st.broken,makeup:mk});
// makeup gap 8/7 boundary
let m2=AV.defaultSave(0).progress; m2.souls=1000; A.claimSignIn(m2,iso(2026,11,1));
const mk7=A.makeupSignIn(m2,iso(2026,11,8)); // gap 7
const mk8=A.makeupSignIn((()=>{let x=AV.defaultSave(0).progress;x.souls=1000;A.claimSignIn(x,iso(2026,11,1));return x;})(),iso(2026,11,9)); // gap 8
ok('makeup boundary: gap7 accepted, gap8 rejected (PRD 7 天内); current', mk7.ok===true && mk8.ok===false, {gap7:mk7,gap8:mk8});
// local date/clock rollback: claiming future then past should not double grant
let d=AV.defaultSave(0).progress; A.claimSignIn(d,iso(2026,12,10));
const rb=A.claimSignIn(d,iso(2026,12,9));
ok('clock rollback (claim future then earlier date) does not double-grant same-day cycle', rb.ok===false || d.signIn.totalDays===1, {rb,total:d.signIn.totalDays,last:d.signIn.lastDate});
// ads/pay none in reward tables
const C=AV.CONFIG; const rewards=C.activities.signIn.rewards.concat(C.activities.trials.firstClear&&[C.activities.trials.firstClear],C.activities.trials.repeatClear&&[C.activities.trials.repeatClear]);
const keys=rewards.flatMap(r=>Object.keys(r||{}));
ok('all activity rewards only virtual resources/items (no cash/pay/ad keys)', keys.every(k=>['day','souls','ember_crystal','shadow_dust','frost_shard','skill_shard','fxSkin','skin','material'].indexOf(k)>=0), [...new Set(keys)]);
const summary={total:checks.length,passed:checks.filter(c=>c.ok).length,failed:checks.filter(c=>!c.ok).length};
console.log('\nPROBE-ACTIVITIES-EDGE SUMMARY:',JSON.stringify(summary));
require('fs').writeFileSync('/tmp/qa-v12-probes/probe-activities-edge.json',JSON.stringify({summary,checks},null,2));
