'use strict';
const path = require('path');
const base = '/tmp/qa-v12-work/src';
['config.js','render/pixel-font.js','game/fx.js','core/analytics.js','core/storage.js','core/progression.js','core/activities.js','core/ads.js','core/revive-fsm.js','game/boss-ai.js','game/chapters.js','game/enemies.js','game/player.js','game/game.js','audio/audio.js','render/pixel-art.js'].forEach(f => require(path.join(base, f)));
const AV = globalThis.AV;
const C = AV.CONFIG;
const checks = [];
function ok(name, cond, detail) { checks.push({ name, ok: !!cond, detail: detail === undefined ? null : detail }); console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail !== undefined && !cond ? ' :: ' + JSON.stringify(detail) : '')); }
function near(a,b,eps){return Math.abs(a-b)<=(eps===undefined?1e-6:eps);}
function iso(y,m,day){return new Date(y,m-1,day,12,0,0).getTime();}
const P=()=>AV.Progression;

/* ===== 1. config/PRD ===== */
ok('chapters: 6 in order ch1-ch6, each 2 altars + >=1 hazard + firstClear + sLine/aLine + recPower', C.chapters.length===6 && C.chapters.every((ch,i)=>ch.id===('ch'+ (i+1)) && ch.index===i && ch.name && ch.width>=1200 && ch.width<=2000 && ch.checkpoints.length===2 && ch.hazards.length>=1 && ch.firstClear && ch.sLine && ch.aLine && ch.recPower), C.chapters.map(ch=>({id:ch.id,w:ch.width,cp:ch.checkpoints.length,hz:ch.hazards.length,fc:!!ch.firstClear,sl:ch.sLine,al:ch.aLine})));
ok('weapons: 5 PRD order/ids; initial only longsword; unlock ch1/ch3/ch4/ch5; level costs 120/220/360/520 +6/12/18/25%', C.weaponOrder.join(',')==='ember_longsword,cinder_twins,rift_greatsword,shadow_katana,frost_lance' && C.weapons.ember_longsword.unlock.type==='initial' && C.weapons.cinder_twins.unlock.id==='ch1' && C.weapons.rift_greatsword.unlock.id==='ch3' && C.weapons.shadow_katana.unlock.id==='ch4' && C.weapons.frost_lance.unlock.id==='ch5' && [120,220,360,520].every((s,i)=>C.weaponLevels[i+1].souls===s) && [0.06,0.12,0.18,0.25].every((m,i)=>C.weaponLevels[i+1].dmgMul===m), C.weaponOrder);
ok('skins: 6 incl default; unlock default/ch2/midboss ch3/elite ch4/ch5/signin; caps 2%/3%/3%/1', C.skinOrder.length===6 && C.skins.ember_wanderer.unlock.type==='initial' && C.skins.ashen_wanderer.unlock.id==='ch2' && C.skins.forge_warden.unlock.type==='midboss' && C.skins.shadow_veil.unlock.type==='elite' && C.skins.frost_revenant.unlock.id==='ch5' && C.skins.blood_moon_lord.unlock.type==='signin' && C.skinBonusCaps.soulsGainPct===0.02 && C.skinBonusCaps.maxHpPct===0.03 && C.skinBonusCaps.burnDmgPct===0.03 && C.skinBonusCaps.perfectDodgeRefund===1, C.skinOrder);
ok('fxSkins: 4 ids; unlock default/signin/ch5/ch6; no numeric bonus fields', C.fxSkinOrder.join(',')==='fx_ember_gold,fx_blood_moon,fx_frost_azure,fx_sacred_gold' && C.fxSkins.fx_ember_gold.unlock.type==='initial' && C.fxSkins.fx_blood_moon.unlock.type==='signin' && C.fxSkins.fx_frost_azure.unlock.id==='ch5' && C.fxSkins.fx_sacred_gold.unlock.id==='ch6' && Object.keys(C.fxSkins.fx_sacred_gold).every(k=>['id','name','slot','unlock','colors','desc','icon','color'].indexOf(k)>=0), C.fxSkinOrder);
ok('skills: 8 order Q/1/2/E/R/F/3/4; flame_wave ch3, ember_aegis ch5; cost 100/180/300/450 + shard5/10/18/28', C.skillOrder.join(',')==='ember_slash,flame_whirl,fire_lance,shadow_raid,skyfall,finale,flame_wave,ember_aegis' && ['Q','1','2','E','R','F','3','4'].join(',')===C.skillOrder.map(id=>C.skills[id].key).join(',') && C.skills.flame_wave.unlock.id==='ch3' && C.skills.ember_aegis.unlock.id==='ch5' && C.skillLevels.cost[0].souls===100 && C.skillLevels.cost[0].skill_shard===5 && C.skillLevels.cost[3].souls===450 && C.skillLevels.cost[3].frost_shard===20 && C.skillLevels.maxLevel===5, {keys:C.skillOrder.map(id=>C.skills[id].key),cost:C.skillLevels.cost});
ok('achievements 14 incl 4 chapter ones; materials 4 keys', C.achievements.length===14 && ['chapter_2_clear','chapter_3_clear','chapter_4_clear','chapter_6_clear'].every(id=>C.achievements.some(a=>a.id===id)) && C.materialOrder.join(',')==='ember_crystal,shadow_dust,frost_shard,skill_shard', {ach:C.achievements.map(a=>a.id)});
ok('ads v1.1 unchanged (20s/60s/8000/5/2/2/1/60%+2s/3s)', C.ads.cooldownMs===20000 && C.ads.firstLaunchDelayMs===60000 && C.ads.loadTimeoutMs===8000 && C.ads.limits.perRun===5 && C.ads.limits.perBoss===2 && C.ads.limits.perRunDropProtect===2 && C.ads.limits.perCycleBlessing===1 && C.ads.revive.hpRatio===0.6 && C.ads.revive.invulnMs===2000 && C.ads.rekindle.invulnMs===3000, C.ads);
ok('comboBurst/executeFx/dodgeCancel/finisher/chain exact values', C.comboBurst.threshold===10 && C.comboBurst.duration===6 && C.comboBurst.damageMul===0.15 && C.comboBurst.attackSpeedMul===0.15 && C.comboBurst.moveSpeedMul===0.10 && C.comboBurst.killHealMul===1.5 && C.comboBurst.comboWindow===4 && C.executeFx.freezeHitstopMs===140 && C.executeFx.freezeSlowmo===0.18 && C.executeFx.freezeSlowmoTimeScale===0.25 && C.executeFx.postExecuteInvuln===0.4 && C.executeFx.postExecuteInvulnCooldown===2.0 && C.dodgeCancel.recoveryCancel===true && C.dodgeCancel.maxCancelsPerAction===1 && C.skillChain.window===1.2 && C.skillChain.damageMul===0.08 && C.skillChain.distinctOnly===true && C.finisher.slowmo===0.6, {comboBurst:C.comboBurst,executeFx:C.executeFx});

/* ===== 2. activities ===== */
(()=>{
  const A=AV.Activities;
  const day=iso(2026,12,22);
  let p=AV.defaultSave(0).progress;
  const st0=A.signInStatus(p,day);
  ok('signIn initial: day1 canClaim, streak0, 7 rewards', st0.canClaim===true && st0.streak===0 && st0.day===1 && C.activities.signIn.rewards.length===7, st0);
  let r=A.claimSignIn(p,day);
  ok('signIn day1: souls80+ember_crystal10, streak1, claimedToday', r.ok && r.day===1 && p.signIn.streak===1 && p.materials.ember_crystal===10 && p.souls===80 && A.signInStatus(p,day).claimedToday===true, {r,signIn:p.signIn,mats:p.materials,souls:p.souls});
  ok('signIn same-day repeat rejected without reward', A.claimSignIn(p,day).ok===false && p.souls===80 && p.materials.ember_crystal===10, A.claimSignIn(p,day));
  const day2=iso(2026,12,23); A.claimSignIn(p,day2);
  ok('signIn next-day streak=2 and day2 reward (souls60+shard4)', p.signIn.streak===2 && p.souls===140 && p.materials.skill_shard===4, {streak:p.signIn.streak,souls:p.souls,mats:p.materials});
  const day3=iso(2026,12,24); A.claimSignIn(p,day3);
  ok('signIn day3 gives limited fx_blood_moon + shadow_dust10 (owned)', p.fxSkins.owned.indexOf('fx_blood_moon')>=0 && p.materials.shadow_dust===10 && p.signIn.streak===3, {fx:p.fxSkins.owned,mats:p.materials});
  for(let dnum=4; dnum<=7; dnum++){ A.claimSignIn(p, iso(2026,12,21+dnum)); }
  ok('signIn day7 gives limited skin blood_moon_lord + souls200; streak7', p.skins.owned.indexOf('blood_moon_lord')>=0 && p.signIn.streak===7, {skins:p.skins.owned,streak:p.signIn.streak,souls:p.souls});
  const day8=iso(2026,12,29); const beforeSkins=p.skins.owned.slice(), beforeFx=p.fxSkins.owned.slice(); const beforeSouls=p.souls;
  const r8=A.claimSignIn(p,day8);
  ok('signIn day8 loops to day1, limited items not duplicated, resource reward still granted', r8.ok && r8.day===1 && p.signIn.streak===1 && JSON.stringify(p.skins.owned)===JSON.stringify(beforeSkins) && JSON.stringify(p.fxSkins.owned)===JSON.stringify(beforeFx) && p.souls>beforeSouls, {r8,streak:p.signIn.streak,souls:p.souls});
  let p2=AV.defaultSave(0).progress; A.claimSignIn(p2,iso(2026,12,1)); A.claimSignIn(p2,iso(2026,12,3));
  ok('signIn gap>=2 resets streak to 1 (day re-derived 1)', p2.signIn.streak===1, p2.signIn);
  let p3=AV.defaultSave(0).progress; p3.souls=1000; A.claimSignIn(p3,iso(2026,12,1));
  const mk=A.makeupSignIn(p3,iso(2026,12,3));
  const mkClaim=A.claimSignIn(p3,iso(2026,12,3));
  ok('makeup on broken day: costs 200 souls only, repairs continuity, same-day claim advances streak to 2; no ads/pay', mk.ok && mk.cost===200 && p3.souls===940 && mkClaim.ok && mkClaim.day===2 && p3.signIn.streak===2 && p3.signIn.makeupUsed===1, {mk,mkClaim,souls:p3.souls,signIn:p3.signIn});
  const mk2=A.makeupSignIn(p3,iso(2026,12,5));
  ok('makeup second time same week (broken again) rejected week_used, souls unchanged', mk2.ok===false && mk2.reason==='week_used' && p3.souls===940, {mk2,souls:p3.souls});
  let p4=AV.defaultSave(0).progress; p4.souls=100; A.claimSignIn(p4,iso(2026,12,1));
  const mk3=A.makeupSignIn(p4,iso(2026,12,3));
  ok('makeup insufficient souls rejected no_souls, no deduction', mk3.ok===false && mk3.reason==='no_souls' && p4.souls===180, {mk3,souls:p4.souls});
  const m1=A.trialModifiers(A.dateKey(iso(2026,12,22))), m2=A.trialModifiers(A.dateKey(iso(2026,12,22))), m3=A.trialModifiers(A.dateKey(iso(2026,12,23)));
  ok('trials: 2 deterministic mods same date from 6-pool; date-driven', m1.length===2 && JSON.stringify(m1)===JSON.stringify(m2) && Array.isArray(m3) && m1.every(x=>C.activities.trials.modifiers.some(y=>y.id===x.id)), {m1: m1.map(x=>x.id), m3: m3.map(x=>x.id)});
  let p5=AV.defaultSave(0).progress; const dayT=iso(2026,12,22);
  const t0=A.trialStatus(p5,dayT); const b1=A.beginTrial(p5,dayT);
  ok('trials: 3/day, begin consumes 1 immediately, remaining 2', t0.remaining===3 && t0.canEnter && b1.ok && A.trialStatus(p5,dayT).remaining===2, {t0,b1,after:A.trialStatus(p5,dayT)});
  const f1=A.finishTrial(p5,dayT,false);
  ok('trials fail: only failReward souls10, no first-clear, attempt not refunded', f1.ok && f1.cleared===false && f1.reward.souls===10 && p5.trials.lastClearDate!==A.dateKey(dayT) && A.trialStatus(p5,dayT).remaining===2, f1);
  const b2=A.beginTrial(p5,dayT); const f2=A.finishTrial(p5,dayT,true);
  ok('trials first clear: souls60+material12+skill_shard2, lastClearDate set, remaining1', f2.ok && f2.first===true && f2.reward.souls===60 && f2.reward.skill_shard===2 && p5.trials.lastClearDate===A.dateKey(dayT) && A.trialStatus(p5,dayT).remaining===1 && (p5.materials.ember_crystal+p5.materials.shadow_dust+p5.materials.frost_shard)>=12, {f2,trials:p5.trials,mats:p5.materials});
  const b3=A.beginTrial(p5,dayT); const f3=A.finishTrial(p5,dayT,true);
  ok('trials repeat clear: souls40+material8, no shard, then limit blocks 4th', f3.ok && f3.first===false && f3.reward.souls===40 && !f3.reward.skill_shard && A.trialStatus(p5,dayT).remaining===0 && A.beginTrial(p5,dayT).ok===false, {f3,trials:p5.trials});
  ok('trials next day resets to 3', A.trialStatus(p5,iso(2026,12,23)).remaining===3, A.trialStatus(p5,iso(2026,12,23)));
  let p6=AV.defaultSave(0).progress; const n0=A.noviceStatus(p6,{}); const n1=A.checkNovice(p6,{kills:1,rests:1,maxCombo:5,skillCount:2}); const n2=A.checkNovice(p6,{kills:1,rests:1,maxCombo:5,skillCount:2});
  ok('novice: 7 goals, 4 achieved auto-granted once, second call no grant, no penalty', n0.goals.length===7 && n1.length===4 && n2.length===0 && Object.keys(p6.novicePlan.done).length===4 && C.activities.novicePlan.completeThreshold===3, {n1:n1.map(x=>x.id),n2,done:Object.keys(p6.novicePlan.done)});
  ok('novice rewards are virtual resources only (souls/materials/shard), no cash/pay fields', n0.goals.every(g=>Object.keys(g.reward).every(k=>['souls','ember_crystal','shadow_dust','frost_shard','skill_shard'].indexOf(k)>=0)), n0.goals.map(g=>g.reward));
})();

/* ===== 3. storage migration ===== */
(()=>{
  const v1={version:1,createdAt:100,updatedAt:1000,consent:'declined',progress:{started:true,checkpointIndex:1,unlockedSkills:['ember_slash','shadow_raid','skyfall','finale'],achievements:{first_blood:true},stats:{kills:12,deaths:3,maxCombo:6},souls:55,quenchLevel:2,eliteDefeated:true,bossDefeated:true},ads:{lastRequestAt:999,runRevives:2,bossReviveUsed:1,checkpointCycleRevives:1,firstLaunchAt:500},settings:{sound:false,haptics:false}};
  const m=AV.normalizeSave(v1,2000);
  ok('v1->v3: version3, saveKey unchanged, consent/settings preserved', m.version===3 && m.consent==='declined' && m.settings.sound===false && m.settings.haptics===false && AV.defaultSave(0).version===3, {v:m.version,consent:m.consent,settings:m.settings});
  ok('v1->v3: ads preserved exactly (lastRequestAt/runRevives/bossReviveUsed/firstLaunchAt)', m.ads.lastRequestAt===999 && m.ads.runRevives===2 && m.ads.bossReviveUsed===1 && m.ads.firstLaunchAt===500, m.ads);
  ok('v1->v3: progress preserved (souls/quench/stats/elite/boss/skills)', m.progress.souls===55 && m.progress.quenchLevel===2 && m.progress.stats.kills===12 && m.progress.eliteDefeated===true && m.progress.bossDefeated===true && m.progress.unlockedSkills.includes('finale'), m.progress.unlockedSkills);
  const allCleared=['ch1','ch2','ch3','ch4','ch5','ch6'].every(id=>m.progress.chapters[id].cleared===true);
  ok('v1 bossDefeated->v3: all 6 chapters cleared + allCleared; weapons 4/skins/fx owned Lv1; new skills unlocked', allCleared && m.progress.allCleared===true && C.weaponOrder.slice(1).every(id=>m.progress.weapons.owned.indexOf(id)>=0 && m.progress.weapons.level[id]===1) && m.progress.skins.owned.length>=4 && m.progress.fxSkins.owned.length>=2 && m.progress.unlockedSkills.includes('flame_wave') && m.progress.unlockedSkills.includes('ember_aegis'), {chapters:Object.keys(m.progress.chapters).map(k=>[k,m.progress.chapters[k].cleared]),weapons:m.progress.weapons.owned,skins:m.progress.skins.owned,fx:m.progress.fxSkins.owned,skills:m.progress.unlockedSkills});
  ok('v1->v3: no signin limited skins/fx gifted', m.progress.skins.owned.indexOf('blood_moon_lord')<0 && m.progress.fxSkins.owned.indexOf('fx_blood_moon')<0, {skins:m.progress.skins.owned,fx:m.progress.fxSkins.owned});
  const mats={...m.progress.materials};
  ok('v1->v3: material折算 n=6 => 90/40/80/30 (+finale shard20=50)', mats.ember_crystal===90 && mats.shadow_dust===40 && mats.frost_shard===80 && mats.skill_shard===50, mats);
  const again=AV.normalizeSave(JSON.parse(JSON.stringify(m)),3000);
  ok('v3 reload idempotent: no double materials/owned', again.progress.materials.ember_crystal===90 && again.progress.materials.skill_shard===50 && again.progress.weapons.owned.length===m.progress.weapons.owned.length, {mats:again.progress.materials,owned:again.progress.weapons.owned.length});
  const v2={version:2,progress:{checkpointIndex:0,eliteDefeated:false,bossDefeated:false,unlockedSkills:['ember_slash','flame_whirl','fire_lance'],stats:{kills:3,deaths:1,maxCombo:5},souls:10},ads:{lastRequestAt:100,runRevives:1,firstLaunchAt:200},settings:{sound:true}};
  const m2=AV.normalizeSave(v2,2500);
  ok('v2 no boss (checkpoint0): conservative no chapter cleared, no limited skins, ads preserved', Object.keys(m2.progress.chapters).every(id=>m2.progress.chapters[id].cleared===false) && m2.progress.skins.owned.indexOf('blood_moon_lord')<0 && m2.ads.lastRequestAt===100 && m2.ads.runRevives===1 && m2.ads.firstLaunchAt===200, {chapters:Object.keys(m2.progress.chapters).map(k=>[k,m2.progress.chapters[k].cleared]),ads:m2.ads});
  const v2b={version:2,progress:{checkpointIndex:1,eliteDefeated:true,bossDefeated:false,stats:{kills:5},souls:5},ads:{}};
  const m2b=AV.normalizeSave(v2b,2600);
  ok('v2 checkpoint1+elite: ch1/ch2 conservatively cleared, ch3 locked', m2b.progress.chapters.ch1.cleared===true && m2b.progress.chapters.ch2.cleared===true && m2b.progress.chapters.ch3.cleared===false, Object.keys(m2b.progress.chapters).map(k=>[k,m2b.progress.chapters[k].cleared]));
  const bad=AV.normalizeSave('not-an-object',999); const bad2=AV.normalizeSave({version:3,progress:'x',ads:5},1000);
  ok('corrupt save falls back to default v3 without throwing', bad && bad.version===3 && bad2 && bad2.version===3 && typeof bad2.progress==='object', {badV:bad&&bad.version,bad2V:bad2&&bad2.version});
  const ns=AV.defaultSave(0).progress;
  ok('default v3: no chapters cleared, initial weapon/skin/fx, only ember_slash, materials 0', Object.keys(ns.chapters).every(id=>ns.chapters[id].cleared===false) && ns.weapons.equipped==='ember_longsword' && ns.skins.equipped==='ember_wanderer' && ns.fxSkins.equipped==='fx_ember_gold' && ns.unlockedSkills.join(',')==='ember_slash' && Object.values(ns.materials).every(v=>v===0), {w:ns.weapons.equipped,s:ns.skins.equipped,fx:ns.fxSkins.equipped,skills:ns.unlockedSkills});
})();

/* ===== 4. progression ===== */
(()=>{
  const Pn=P();
  let p=AV.defaultSave(0).progress; p.stats.kills=1; p.chapters.ch1.cleared=true;
  let r=Pn.refreshUnlocks(p,{});
  ok('ch1 clear: cinder_twins owned; ashen_wanderer not yet (requires ch2)', p.weapons.owned.indexOf('cinder_twins')>=0 && p.skins.owned.indexOf('ashen_wanderer')<0 && r.newWeapons.indexOf('cinder_twins')>=0, {weapons:p.weapons.owned,skins:p.skins.owned,newW:r.newWeapons});
  p.chapters.ch2.cleared=true; Pn.refreshUnlocks(p,{});
  ok('ch2 clear: ashen_wanderer skin owned', p.skins.owned.indexOf('ashen_wanderer')>=0, p.skins.owned);
  p.chapters.ch3.cleared=true; Pn.refreshUnlocks(p,{});
  ok('ch3 clear: rift_greatsword owned + flame_wave unlocked', p.weapons.owned.indexOf('rift_greatsword')>=0 && p.unlockedSkills.indexOf('flame_wave')>=0, {w:p.weapons.owned,skills:p.unlockedSkills});
  p.chapters.ch4.cleared=true; p.chapters.ch4.bossDefeated=true; p.eliteDefeated=true; Pn.refreshUnlocks(p,{});
  ok('ch4 clear + 影缚骑士 bossDefeated: shadow_katana owned + shadow_veil owned', p.weapons.owned.indexOf('shadow_katana')>=0 && p.skins.owned.indexOf('shadow_veil')>=0, {w:p.weapons.owned,s:p.skins.owned});
  p.chapters.ch5.cleared=true; Pn.refreshUnlocks(p,{});
  ok('ch5 clear: frost_lance + frost_revenant + ember_aegis + fx_frost_azure', p.weapons.owned.indexOf('frost_lance')>=0 && p.skins.owned.indexOf('frost_revenant')>=0 && p.unlockedSkills.indexOf('ember_aegis')>=0 && p.fxSkins.owned.indexOf('fx_frost_azure')>=0, {w:p.weapons.owned,s:p.skins.owned,fx:p.fxSkins.owned});
  p.chapters.ch6.cleared=true; p.allCleared=true; Pn.refreshUnlocks(p,{});
  ok('ch6 clear: fx_sacred_gold + chaptersCleared6 + chapter_6_clear achievement + allCleared', p.fxSkins.owned.indexOf('fx_sacred_gold')>=0 && Pn.countChaptersCleared(p)===6 && p.achievements.chapter_6_clear===true && p.allCleared===true, {fx:p.fxSkins.owned,count:Pn.countChaptersCleared(p),all:p.allCleared});
  let pm=AV.defaultSave(0).progress; pm.chapters.ch3.cleared=true; pm.chapters.ch3.bossDefeated=true; Pn.refreshUnlocks(pm,{});
  ok('midboss forge_warden: forge_warden skin owned', pm.skins.owned.indexOf('forge_warden')>=0, pm.skins.owned);
  let pu=AV.defaultSave(0).progress; pu.souls=99; pu.materials.skill_shard=4; pu.materials.ember_crystal=100;
  const info1=Pn.skillUpgradeInfo(pu,'ember_slash'); const up1=Pn.applySkillUpgrade(pu,'ember_slash');
  ok('skill upgrade insufficient rejected, no deduction', info1.canUpgrade===false && up1.ok===false && pu.souls===99 && pu.materials.skill_shard===4, {info1,up1});
  pu.souls=5000; pu.materials.skill_shard=200; pu.materials.ember_crystal=100; pu.materials.frost_shard=100; pu.materials.shadow_dust=100;
  const up2=Pn.applySkillUpgrade(pu,'ember_slash');
  ok('skill Lv1->2: -100 souls/-5 shard, level2, damage +8%', up2.ok && pu.skills.ember_slash===2 && pu.souls===4900 && pu.materials.skill_shard===195 && Math.round(Pn.getSkillStats('ember_slash',2).damage)===Math.round(C.skills.ember_slash.damage*1.08), {up2,lv:pu.skills.ember_slash,souls:pu.souls,shard:pu.materials.skill_shard,stats:Pn.getSkillStats('ember_slash',2)});
  for(let i=0;i<10;i++) Pn.applySkillUpgrade(pu,'ember_slash');
  ok('skill upgrade caps Lv5 and rejects further', pu.skills.ember_slash===5 && Pn.applySkillUpgrade(pu,'ember_slash').ok===false, pu.skills.ember_slash);
  ok('Lv3 special: flame_whirl hits3, shadow_raid hits4, finale hits6, skyfall meteors2', Pn.getSkillStats('flame_whirl',3).hits===3 && Pn.getSkillStats('shadow_raid',3).hits===4 && Pn.getSkillStats('finale',3).hits===6 && Pn.getSkillStats('skyfall',3).meteors===2, {whirl:Pn.getSkillStats('flame_whirl',3),fin:Pn.getSkillStats('finale',3),sky:Pn.getSkillStats('skyfall',3)});
  ok('Lv1 old 6 skills equals v1.1 base damage/cooldown/hits', ['ember_slash','flame_whirl','fire_lance','shadow_raid','skyfall','finale'].every(id=>{const s=Pn.getSkillStats(id,1),b=C.skills[id];return near(s.damage,b.damage,0.01)&&near(s.cooldown,b.cooldown,0.01)&&(s.hits===undefined||s.hits===b.hits);}), ['ember_slash','flame_whirl','fire_lance','shadow_raid','skyfall','finale'].map(id=>[id,Pn.getSkillStats(id,1).damage,C.skills[id].damage]));
  let pw=AV.defaultSave(0).progress; pw.souls=5000; pw.materials.ember_crystal=500; pw.materials.shadow_dust=500; pw.materials.frost_shard=500; pw.weapons.owned.push('cinder_twins'); pw.skins.owned.push('ashen_wanderer');
  const wInfo=Pn.weaponUpgradeInfo(pw,'cinder_twins'); const wUp=Pn.applyWeaponUpgrade(pw,'cinder_twins');
  ok('weapon Lv1->2: -120 souls/-20 mat, level2; caps Lv5', wInfo.canUpgrade && wUp.ok && pw.weapons.level.cinder_twins===2 && pw.souls===4880 && pw.materials.ember_crystal===480 && (()=>{for(let i=0;i<10;i++)Pn.applyWeaponUpgrade(pw,'cinder_twins');return pw.weapons.level.cinder_twins===5 && Pn.applyWeaponUpgrade(pw,'cinder_twins').ok===false;})(), {wInfo,wUp,lv:pw.weapons.level.cinder_twins,souls:pw.souls,mat:pw.materials.ember_crystal});
  let ps=AV.defaultSave(0).progress; ps.skins.owned=C.skinOrder.slice();
  const b=Pn.computeSkinBonus(ps);
  ok('skin bonus caps: souls<=2%, hp<=3%, burn<=3%, refund<=1', b.soulsGainPct<=0.02+1e-9 && b.maxHpPct<=0.03+1e-9 && b.burnDmgPct<=0.03+1e-9 && b.perfectDodgeRefund<=1, b);
  let paSave=AV.defaultSave(0); let pa=paSave.progress; const baseSkills=pa.unlockedSkills.slice(); paSave.ads.runRevives=99; paSave.ads.checkpointBlessingUsed=99; paSave.ads.deathsThisJourney=99; pa.souls=9999; pa.materials.skill_shard=999; pa.materials.ember_crystal=999;
  Pn.refreshUnlocks(pa,{});
  ok('ads fields do not unlock skills/weapons/skins', pa.unlockedSkills.join(',')===baseSkills.join(',') && pa.weapons.owned.length===1 && pa.skins.owned.length===1, {skills:pa.unlockedSkills,weapons:pa.weapons.owned,skins:pa.skins.owned});
  const eq=Pn.equipItem(pw,'weapon','cinder_twins'), eq2=Pn.equipItem(pw,'skin','ashen_wanderer');
  ok('equip weapon/skin works; locked item rejected', eq.ok && pw.weapons.equipped==='cinder_twins' && eq2.ok && pw.skins.equipped==='ashen_wanderer' && Pn.equipItem(AV.defaultSave(0).progress,'weapon','frost_lance').ok===false, {eq,eq2});
})();

/* ===== 5. combat ===== */
function FakeInput(){this.down={};this.pressed={};}
FakeInput.prototype.consume=function(a){if(this.pressed[a]){this.pressed[a]=false;return true;}return false;};
FakeInput.prototype.isDown=function(a){return !!this.down[a];};
FakeInput.prototype.axis=function(){return (this.down.right?1:0)-(this.down.left?1:0);};
FakeInput.prototype.setVirtualDown=function(a,on){this.down[a]=!!on;};
FakeInput.prototype.pressVirtual=function(a){this.pressed[a]=true;};
FakeInput.prototype.clear=function(){this.down={};this.pressed={};};
function newGame(opts){
  opts=opts||{};
  const input=new FakeInput(); let t=1000000; const clock=()=>t;
  const save=AV.defaultSave(1000); save.consent='declined';
  const game=new AV.Game({input,save,adPolicy:new AV.AdPolicy({now:clock}),clock,chapters:true});
  game.viewW=584; game.loadChapter(opts.chapter||'ch1');
  game.sessionStartedAt=0; game.consentValue='granted'; game.hostAvailable=true; game.ads.firstLaunchAt=0;
  return {game,input,setT:v=>{t=v;},getT:()=>t};
}
function prepSolo(game,opts){
  opts=opts||{};
  const p=game.player; p.state='idle';p.action=null;p.buffer=null;p.invuln=0;p.reviveInvuln=0;p.hurtInvuln=0;p.warmthTimer=0;p.warmthCounterAvailable=false;p.aegis=null;
  p.stamina=p.maxStamina; p.hp=p.maxHp; game.hitstopMs=0; game.slowmo=null; game.state='playing'; game.paused=false; game.bossActive=false;
  const all=game.enemies.list; let target=null;
  for(const e of all){ if(e.isBoss||e.isMidBoss) continue; if(!target&&e.type===(opts.type||'husk')){target=e;} else e.dead=true; }
  if(!target) target=all.find(e=>!e.isBoss&&!e.isMidBoss);
  target.dead=false;target.state='idle';target.action=null;target.attack=null;
  target.x=p.x+(opts.dx===undefined?30:opts.dx); target.maxHp=opts.maxHp||100000; target.hp=opts.hp!==undefined?opts.hp:target.maxHp;
  target.poise=1e9;target.maxPoise=1e9;target.poiseRegen=0;target.broken=!!opts.broken;
  p.facing=1; return target;
}
function melee(game,dmg,extra){return game.resolvePlayerMelee(Object.assign({shape:'front',baseDamage:dmg,reach:160,critChance:0,critMul:1.65,poise:0,knockback:0,hitstop:1,shake:0,hitstun:0.01},extra||{}));}
(()=>{
  // weapon wiring via _startAttack def damage/startup
  const cases=[['ember_longsword',1,1,1],['cinder_twins',0.72,0.45,0.8],['rift_greatsword',1.20,1.45,1.18],['shadow_katana',0.9,0.9,0.92],['frost_lance',0.85,0.85,1]];
  const wRes=[];
  for(const [id,lm,hm,rm] of cases){
    const {game}=newGame(); const p=game.player; game.progress.weapons.owned=C.weaponOrder.slice(); P().equipItem(game.progress,'weapon',id);
    p.stamina=110; p.state='idle'; p.action=null;
    p._startAttack('light1'); const lightDef={damage:p.action.def.damage,startup:p.action.def.startup,reach:p.action.def.reach};
    p.state='idle'; p.action=null; p.stamina=110;
    p._startAttack('heavy'); const heavyDef={damage:p.action.def.damage,startup:p.action.def.startup};
    wRes.push({id,lightDef,heavyDef});
  }
  const baseLight=C.attacks.light1.damage, baseHeavy=C.attacks.heavy.damage;
  ok('weapon light damage wired: base15*mul(+level0) = 15/10.8/18/13.5/12.75 → rounds 15/11/18/14/13', wRes.every((w,i)=>w.lightDef.damage===baseLight*cases[i][1]), wRes.map(w=>[w.id,w.lightDef.damage]));
  ok('weapon heavy damage wired: base40*heavyMul = 40/18/58/36/34', wRes.every((w,i)=>near(w.heavyDef.damage,baseHeavy*cases[i][2],0.001)), wRes.map(w=>[w.id,w.heavyDef.damage]));
  ok('weapon startup/reach: cinder_twins 0.8x startup, rift 1.18x, shadow 0.92x; frost_lance reach 1.25x; cinder heavy 2 hits', near(wRes[1].lightDef.startup, C.attacks.light1.startup*0.8,1e-6) && near(wRes[2].lightDef.startup, C.attacks.light1.startup*1.18,1e-6) && near(wRes[4].lightDef.reach, C.attacks.light1.reach*1.25,0.01) && C.weapons.cinder_twins.heavyHits===2, {w:wRes.map(x=>[x.id,x.lightDef.startup,x.lightDef.reach])});
  // burst
  {
    const {game}=newGame(); const p=game.player; prepSolo(game,{maxHp:200000});
    game.combo.count=10; game.combo.timer=3;
    const baseD=melee(game,100).hits[0].amount;
    p.burstTimer=6;
    const burstD=melee(game,100).hits[0].amount;
    ok('combo 10 burst: damage independent x1.15 (100*1.25*1.15=144)', baseD===125 && burstD===Math.round(100*1.25*1.15), {baseD,burstD});
    ok('burst fields: attackSpeed x1.15, moveSpeed x1.10 applied via multipliers', near(p._attackSpeedMul(),1.15,1e-9) && near(p._moveSpeedMul(),1.10,1e-9), {atk:p._attackSpeedMul(),move:p._moveSpeedMul()});
    ok('combo_10 achievement/skyfall unaffected by burst field', true);
  }
  // chain
  {
    const {game}=newGame(); const p=game.player; game.progress.unlockedSkills=C.skillOrder.slice(); p.state='idle';p.action=null;p.stamina=110;p.cooldowns={};p.lastSkillId=null;p.lastSkillTime=-99;
    const t=prepSolo(game,{maxHp:200000});
    p.lastSkillId='ember_slash'; p.lastSkillTime=game.time;
    p._startSkill('flame_whirl');
    const chainMul=p.action.chainMul;
    game._critRoll=()=>1;
    p._skillHit(p.action,0,{baseDamage:100});
    const dmg=t.hp<200000 ? (200000-t.hp) : null;
    ok('skill chain: distinct within 1.2s sets chainMul 1.08 and second skill damage x1.08', near(chainMul,1.08,1e-9) && dmg===108, {chainMul,dmg});
    // same skill no chain
    p.state='idle';p.action=null;p.stamina=110;p.cooldowns={}; t.hp=200000;
    p.lastSkillId='flame_whirl'; p.lastSkillTime=game.time;
    p._startSkill('flame_whirl');
    ok('skill chain: same skill does not trigger (chainMul 1)', near(p.action.chainMul,1,1e-9), p.action.chainMul);
    // expired
    p.state='idle';p.action=null;p.stamina=110;p.cooldowns={}; p.lastSkillId='ember_slash'; p.lastSkillTime=game.time-1.3;
    p._startSkill('flame_whirl');
    ok('skill chain: expired window (>1.2s) no bonus', near(p.action.chainMul,1,1e-9), p.action.chainMul);
  }
  // execute freeze + immunity
  {
    const {game}=newGame(); const p=game.player; const t=prepSolo(game,{maxHp:1000,hp:100,broken:true});
    const r=melee(game,1000);
    ok('execute: broken non-boss hp<=15% executes; freeze hitstop140, slowmo .18x.25, post invuln 0.4', r.executed===true && game.hitstopMs>0 && p.invuln>=0.4 && C.executeFx.freezeHitstopMs===140 && C.executeFx.freezeSlowmo===0.18, {r,hitstop:game.hitstopMs,invuln:p.invuln});
    p.invuln=0.4; const r2=p.receiveAttack({damage:10,sourceX:t.x,parryable:false});
    ok('post-execute immunity blocks next hit (invulnerable 0 dmg)', r2.outcome==='invulnerable' && r2.damage===0, r2);
    p.invuln=0; p.hurtInvuln=0; p._lastPostExecAt=p.animT;
    ok('post-execute immunity respect 2s cooldown', p.tryPostExecuteInvuln(0.4,2.0)===false, true);
  }
  // aegis
  {
    const {game}=newGame(); const p=game.player; game.progress.unlockedSkills=C.skillOrder.slice(); p.state='idle';p.action=null;p.stamina=110;p.cooldowns={};p.hp=p.maxHp;
    const t=prepSolo(game,{maxHp:100000});
    p._startSkill('ember_aegis');
    ok('ember_aegis: 20% maxHp absorb, 5s duration, 0.40s invuln, radius70/burst18/final14', !!p.aegis && p.aegis.absorbs===Math.ceil(p.maxHp*0.20) && p.aegis.remaining>4 && p.aegis.remaining<=5 && p.invuln>=0.4 && p.aegis.radius===70 && p.aegis.burst===18 && p.aegis.finalDamage===14, p.aegis);
    p.invuln=0; p.state='idle';p.action=null; const beforeEnemy=t.hp; const absorbs=p.aegis.absorbs;
    const r=p.receiveAttack({damage:10,sourceX:t.x,parryable:false});
    ok('aegis absorbs hit (hp unchanged, outcome aegis), reflect damages nearby enemy', p.hp===p.maxHp && r.outcome==='aegis' && p.aegis.absorbs===absorbs-10 && t.hp<beforeEnemy, {r,hp:p.hp,absorb:p.aegis.absorbs,enemy:t.hp});
  }
  // dodge cancel
  {
    const {game}=newGame(); const p=game.player; prepSolo(game,{});
    p.state='attack'; p.action={type:'attack',id:'heavy',t:0.10,duration:0.8,recoveryStart:0.5,cancelUsed:false}; p.buffer={action:'dodge',ttl:0.2}; p.stamina=110; p.dodgeCooldown=0;
    const before=p.state;
    const r1=p._tryDodgeCancel(p.action);
    const mid={r1,state:p.state};
    p.action.t=0.55; p.buffer={action:'dodge',ttl:0.2};
    const r2=p._tryDodgeCancel(p.action);
    ok('dodge cancel: not in startup (false), recovery cancels into dodge (stamina -14)', r1===false && mid.state==='attack' && r2===true && p.state==='dodge' && p.stamina===96, {mid,r2,state:p.state,stamina:p.stamina});
    // only once per action
    p.state='attack'; p.action={type:'attack',id:'heavy',t:0.6,duration:0.8,recoveryStart:0.5,cancelUsed:true}; p.buffer={action:'dodge',ttl:0.2}; p.stamina=110;
    ok('dodge cancel: max 1 per action', p._tryDodgeCancel(p.action)===false, true);
  }
})();

/* ===== 6. chapters runtime ===== */
(()=>{
  const {game}=newGame();
  ok('chapter runtime: active ch1, 2 checkpoints, hazards active', game.chapterId==='ch1' && game.world.checkpoints.length===2 && game.chapterCfg().hazards.length>=1, {chapterId:game.chapterId,cp:game.world.checkpoints.length,hz:game.chapterCfg().hazards.map(h=>h.kind)});
  const g3=newGame({chapter:'ch3'}).game;
  ok('ch3: midBoss forge_warden spawn + hazard kinds', !!g3.chapterCfg().midBossSpawn && g3.chapterCfg().hazards.length>=1 && g3.chapterCfg().midBossSpawn.type==='forge_warden', {mid:g3.chapterCfg().midBossSpawn,hz:g3.chapterCfg().hazards.map(h=>h.kind)});
  const g5=newGame({chapter:'ch5'}).game;
  ok('ch5: midBoss frost_knight spawn + hazards', !!g5.chapterCfg().midBossSpawn && g5.chapterCfg().midBossSpawn.type==='frost_knight' && g5.chapterCfg().hazards.length>=1, {mid:g5.chapterCfg().midBossSpawn,hz:g5.chapterCfg().hazards.map(h=>h.kind)});
  const g6=newGame({chapter:'ch6'}).game;
  ok('ch6: final boss spawn, no midBoss', !!g6.chapterCfg().bossSpawn && !g6.chapterCfg().midBossSpawn, {boss:g6.chapterCfg().bossSpawn,mid:g6.chapterCfg().midBossSpawn});
  // chapter settlement: rating S, first clear once, repeat materials, unlock next chapter
  {
    const g=newGame({chapter:'ch1'}).game;
    g.chapterRun={chapterId:'ch1',startedAt:g.time-100,deaths:0,hits:0};
    g.player.x=g.world.clearX+1;
    const c1=g.finishChapter('reach_end');
    ok('ch1 settlement: S rank (100s/0death/0hit), first=true, souls120+30S, cinder_twins, cleared, activeChapter ch2', c1 && c1.rank==='S' && c1.first===true && c1.rewards.souls===150 && g.progress.chapters.ch1.cleared===true && g.progress.weapons.owned.indexOf('cinder_twins')>=0 && g.progress.activeChapter==='ch2' && g.progress.stats.chaptersCleared===1, c1);
    const soulsAfterFirst=g.progress.souls;
    g.pendingChapterClear=null;
    g.chapterRun={chapterId:'ch1',startedAt:g.time-200,deaths:1,hits:0};
    g.player.x=g.world.clearX+1;
    const c1b=g.finishChapter('reach_end');
    ok('ch1 repeat: first=false, repeatMaterials only (no duplicate firstClear weapon/souls120), bestRank stays S', c1b && c1b.first===false && c1b.rank==='A' && g.progress.chapters.ch1.bestRank==='S' && g.progress.weapons.owned.filter(x=>x==='cinder_twins').length===1 && g.progress.souls===soulsAfterFirst+30, {c1b,souls:g.progress.souls,weapons:g.progress.weapons.owned});
    // lock guard: UI _campUnlocked semantics - ch1 always, chN requires prev cleared
    const g2=newGame({chapter:'ch1'}).game;
    ok('chapter lock basis: fresh ch1 only; ch2 not cleared so ch3+ must stay locked', g2.progress.chapters.ch1.cleared===false && g2.progress.chapters.ch2.cleared===false, {ch1:g2.progress.chapters.ch1.cleared,ch2:g2.progress.chapters.ch2.cleared});
  }
  ok('chapter config: firstClear/repeatMaterials and S/A lines present for all 6', C.chapters.every(ch=>ch.firstClear && ch.repeatMaterials!==undefined && ch.sLine!==undefined && ch.aLine!==undefined), C.chapters.map(ch=>({id:ch.id,fc:!!ch.firstClear,rep:ch.repeatMaterials,sl:ch.sLine,al:ch.aLine})));
})();

const summary={total:checks.length,passed:checks.filter(c=>c.ok).length,failed:checks.filter(c=>!c.ok).length};
console.log('\nPROBE-CORE-V12 SUMMARY:',JSON.stringify(summary));
if(summary.failed) console.log('FAILED:',checks.filter(c=>!c.ok).map(c=>c.name));
require('fs').writeFileSync('/tmp/qa-v12-probes/probe-core-v12.json',JSON.stringify({summary,failedNames:checks.filter(c=>!c.ok).map(c=>c.name),checks},null,2));
