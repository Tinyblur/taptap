/**
 * TapTap 商店版（无广告）冒烟验收：
 *   1) 直接加载 release/taptap-store/ashen-vow/（不带 QA 句柄），验证无广告文案/无同意弹窗/无 window.AshenVow，能真实点击开局；
 *   2) 使用临时副本注入 AV_STORE_RELEASE_QA（仅测试用），验证商店模式内部状态：无广告服务、无同意、隐私/设置隐藏广告项、
 *      死亡时只出现“放弃并回祭坛”，点击后正常回祭坛；全程无异常、无外网请求。
 * 运行：node tests/e2e/store-smoke.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const H = require('../e2e/harness');
const { sleep } = H;
const ROOT = path.resolve(__dirname, '..', '..');
const STORE = path.join(ROOT, 'release', 'taptap-store', 'ashen-vow');
const QA_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-store-qa-'));
const results = { pass: 0, fail: 0, failures: [] };
function check(name, cond, extra) {
  if (cond) { results.pass++; console.log('  ok  ' + name); }
  else { results.fail++; results.failures.push(name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); }
}
function copyDir(src, dst) { fs.mkdirSync(dst, { recursive: true }); for (const ent of fs.readdirSync(src, { withFileTypes: true })) { const s = path.join(src, ent.name), d = path.join(dst, ent.name); if (ent.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d); } }
async function startServer(root, port) {
  const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '-d', root], { stdio: 'ignore' });
  for (let i = 0; i < 30; i++) { try { const r = await fetch('http://127.0.0.1:' + port + '/index.html'); await r.arrayBuffer(); return srv; } catch (e) { await sleep(100); } }
  return srv;
}
function kill(srv) { try { if (srv) srv.kill('SIGKILL'); } catch (e) {} }

(async () => {
  copyDir(STORE, QA_ROOT);
  // 在测试临时副本中保留 QA 句柄（正式商店包没有）
  let qaHtml = fs.readFileSync(path.join(QA_ROOT, 'index.html'), 'utf8');
  qaHtml = qaHtml.replace("window.AV_STORE_RELEASE = true;", "window.AV_STORE_RELEASE = true; window.AV_STORE_RELEASE_QA = true;");
  fs.writeFileSync(path.join(QA_ROOT, 'index.html'), qaHtml);

  console.log('\n== 商店正式包（不注入 QA 句柄） ==');
  let srv = await startServer(STORE, 8162);
  let cdp = await H.launch({ port: 8162, debugPort: 9496, width: 844, height: 390, mobile: true, dpr: 2, clearStorage: true, shotsDir: path.join(ROOT, 'tests', 'qa', 'shots') });
  try {
    const boot = JSON.parse(await cdp.eval(`JSON.stringify({ready: window.__ASHEN_READY__===true, hasQA: typeof window.AshenVow !== 'undefined', consentHidden: document.getElementById('modal-consent').classList.contains('is-hidden'), title: document.getElementById('screen-title').classList.contains('is-hidden')===false, primaryVisible: !!document.getElementById('btn-primary').getClientRects().length})`));
    check('正式商店包可启动且不暴露 window.AshenVow 调试句柄', boot.ready && boot.hasQA === false && boot.primaryVisible, boot);
    check('正式商店包无首次广告同意弹窗，标题直接可见', boot.consentHidden && boot.title, boot);
    const visibleTitle = await cdp.eval(`document.getElementById('screen-title').innerText`);
    check('标题可见文案不含 Mock/测试占位/观看广告/广告冷却', !/Mock|测试占位|观看广告|广告冷却|本地测试/.test(visibleTitle) && /无广告/.test(visibleTitle), visibleTitle.slice(0, 200));
    await cdp.mouseClick('#btn-primary');
    await cdp.waitFor("window.AshenVow === undefined && window.__ASHEN_READY__ === true && window.AshenVow === undefined", 100, 'noop').catch(() => {});
    await cdp.waitFor("window.AshenVow === undefined", 200, 'noop2').catch(() => {});
    // 无 QA 句柄，只能通过 DOM 判断是否进入教学/游戏
    await sleep(450);
    const overlayOrGame = JSON.parse(await cdp.eval(`JSON.stringify({tutorialOpen: !document.getElementById('panel-tutorial').classList.contains('is-hidden'), tCloseVisible: !!document.getElementById('btn-tutorial-close').getClientRects().length, appScene: document.getElementById('app').getAttribute('data-scene'), primaryLabel: document.getElementById('btn-primary-label').textContent})`));
    check('无 QA 句柄时点击“踏入余烬”可真实进入教学/游戏流程（不依赖调试句柄）', overlayOrGame.tutorialOpen || overlayOrGame.appScene === 'game', overlayOrGame);
    if (overlayOrGame.tutorialOpen) {
      const tutText = await cdp.eval(`document.getElementById('panel-tutorial').innerText`);
      check('教学面板可见文案不含广告/测试占位', !/广告|Mock|测试占位/.test(tutText.replace(/不看广告/g, '')), tutText.slice(0, 160));
      await cdp.mouseClick('#btn-tutorial-close');
      await sleep(300);
      const playing = JSON.parse(await cdp.eval(`JSON.stringify({hudVisible: !document.getElementById('hud').classList.contains('is-hidden'), tutorialHidden: document.getElementById('panel-tutorial').classList.contains('is-hidden')})`));
      check('点击教学按钮后进入游玩（HUD 显示）', playing.hudVisible && playing.tutorialHidden, playing);
    }
    check('正式商店包无页面异常/console 错误', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { page: cdp.pageErrors, console: cdp.consoleErrors });
    const ext = cdp.requests.filter(u => !u.startsWith('http://127.0.0.1:8162/') && !u.startsWith('data:') && !u.startsWith('about:'));
    check('正式商店包无外网请求（全部本地静态资源/data URI）', ext.length === 0, ext);
    await cdp.screenshot(path.join(ROOT, 'tests', 'qa', 'shots', 'store-01-title.png'));
  } finally { cdp.close(); cdp.cleanup(); kill(srv); }

  console.log('\n== 商店模式行为（测试注入 QA 句柄） ==');
  srv = await startServer(QA_ROOT, 8163);
  cdp = await H.launch({ port: 8163, debugPort: 9497, width: 844, height: 390, mobile: true, dpr: 2, clearStorage: true, shotsDir: path.join(ROOT, 'tests', 'qa', 'shots') });
  try {
    const st = JSON.parse(await cdp.eval(`JSON.stringify({store: AshenVow.storeRelease===true, consentOpen: AshenVow.consentOpen, consent: AshenVow.save.consent, adSvc: AshenVow.adService, provider: AshenVow.adProviderName(), consentHidden: document.getElementById('modal-consent').classList.contains('is-hidden')})`));
    check('商店模式：storeRelease=true、无同意弹窗、consent=declined、无广告服务、provider=none', st.store && !st.consentOpen && st.consent === 'declined' && st.adSvc === null && st.provider === 'none' && st.consentHidden, st);
    // 隐私面板
    await cdp.mouseClick('#screen-title [data-panel="privacy"]');
    await cdp.waitFor("window.AshenVow.overlay === 'privacy'", 3000, 'privacy open');
    await sleep(120);
    const priv = JSON.parse(await cdp.eval(`JSON.stringify((()=>{const p=document.getElementById('panel-privacy'); const en=document.getElementById('btn-privacy-enable'); const dis=document.getElementById('btn-privacy-disable'); const met=document.querySelector('#panel-privacy .metrics-card'); const txt=p.innerText; return {txt, enDisplay:getComputedStyle(en).display, disDisplay:getComputedStyle(dis).display, metDisplay:getComputedStyle(met).display, status:document.getElementById('privacy-status').textContent};})())`));
    check('隐私面板：说明“不收集个人信息/无广告/无内购/本地存储”，不出现可点击的广告启用/停用或广告数据', /不收集/.test(priv.txt) && /无广告/.test(priv.txt) && /localStorage/.test(priv.txt) && priv.enDisplay === 'none' && priv.disDisplay === 'none' && priv.metDisplay === 'none' && !/同意并启用激励广告|本地测试广告|Mock/.test(priv.txt), { enDisplay: priv.enDisplay, disDisplay: priv.disDisplay, metDisplay: priv.metDisplay, status: priv.status, sample: priv.txt.slice(0, 160) });
    await cdp.mouseClick('#panel-privacy .close-x');
    await sleep(200);
    // 设置面板
    await cdp.mouseClick('#screen-title [data-panel="settings"]');
    await cdp.waitFor("window.AshenVow.overlay === 'settings'", 3000, 'settings open');
    await sleep(120);
    const set = JSON.parse(await cdp.eval(`JSON.stringify({rowDisplay:getComputedStyle(document.getElementById('setting-ad-mode-wrap')).display, note:document.getElementById('settings-note').textContent})`));
    check('设置面板隐藏“本地测试广告模拟”，说明仅本地存档且当前无广告/无内购', set.rowDisplay === 'none' && /无广告/.test(set.note) && !/Mock|本地测试/.test(set.note), set);
    await cdp.mouseClick('#panel-settings .close-x');
    await sleep(200);
    // 开始游戏
    await cdp.mouseClick('#btn-primary');
    await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 4000, 'tutorial');
    await sleep(150);
    const tutText = await cdp.eval(`document.getElementById('panel-tutorial').innerText`);
    check('教学无广告文案', !/广告|Mock|测试占位/.test(tutText), tutText.slice(0, 160));
    await cdp.mouseClick('#btn-tutorial-close');
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'playing');
    await sleep(200);
    // 击杀一只烬骸并真实死亡
    const prep = JSON.parse(await cdp.eval(`JSON.stringify((()=>{const g=AshenVow.game,p=g.player; const hs=g.enemies.list.filter(e=>e.type==='husk'&&!e.dead); const e=hs[0]; e.hp=1; g.hitstopMs=0; g.slowmo=null; p.state='idle'; p.action=null; p.x=Math.max(30,e.x-28); p.facing=1; p.invuln=0; p.reviveInvuln=0; g.resolvePlayerMelee({shape:'front',baseDamage:1,reach:70,poise:100,knockback:0,hitstop:1,shake:0,critChance:0,hitstun:0.2}); g.hitstopMs=0; g.slowmo=null; p.invuln=0;p.reviveInvuln=0;p.hurtInvuln=0;p.hp=1;p.state='idle';p.action=null; const src=g.enemies.list.find(x=>x.type==='husk'&&!x.dead)||g.enemies.list[0]; g.enemyStrike(src,{damage:999,sourceX:src.x,parryable:false}); return {souls:g.progress.souls,deaths:g.progress.stats.deaths,mode:AshenVow.mode};})())`));
    check('商店模式真实死亡：余火成堆、进入死亡结算', prep.deaths === 1 && prep.mode === 'dead', prep);
    await cdp.waitFor("window.AshenVow.mode === 'dead' && window.AshenVow.deathArmed === true", 3000, 'dead armed');
    await sleep(120);
    const dead = JSON.parse(await cdp.eval(`JSON.stringify((()=>{const r=document.getElementById('btn-revive'), d=document.getElementById('btn-drop-protect'), g=document.getElementById('btn-give-up'); const vis=el=>getComputedStyle(el).display!=='none' && !!el.getClientRects().length; const death=document.getElementById('screen-death'); const txt=death.innerText; const revStat=document.querySelector('.stat-revives'); const ev=AshenVow.analytics.data.events.map(e=>e.name); return {reviveVisible:vis(r), dropVisible:vis(d), giveVisible:vis(g), giveDisabled:g.disabled, revStatDisplay:getComputedStyle(revStat).display, txt, adOffer:ev.includes('ad_offer_show'), adClick:ev.includes('ad_click')};})())`));
    check('死亡结算只显示“放弃并回祭坛”：复活/守护按钮隐藏，余火复活统计隐藏，无广告展示/点击事件', dead.giveVisible && !dead.giveDisabled && !dead.reviveVisible && !dead.dropVisible && dead.revStatDisplay === 'none' && !dead.adOffer && !dead.adClick, dead);
    check('死亡结算可见文案不含观看广告/广告冷却/复活次数', !/观看广告|广告冷却|本次旅程复活|每次旅程最多/.test(dead.txt) && /放弃并回祭坛/.test(dead.txt), dead.txt.slice(0, 220));
    await cdp.screenshot(path.join(ROOT, 'tests', 'qa', 'shots', 'store-02-death.png'));
    await cdp.mouseClick('#btn-give-up');
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'playing after give up');
    await sleep(150);
    const after = JSON.parse(await cdp.eval(`JSON.stringify({mode:AshenVow.mode,x:AshenVow.game.player.x,hp:AshenVow.game.player.hp,souls:AshenVow.game.progress.souls,corpse:AshenVow.game.progress.corpse,ads:AshenVow.game.ads,runRevives:AshenVow.game.progress.stats.adRevives})`));
    check('放弃并回祭坛在商店模式可用：回 CP1 满状态、余火成堆、广告计数仍为 0', after.mode === 'playing' && after.hp === 100 && Math.abs(after.x - 112) < 2 && after.souls === 0 && after.corpse && after.corpse.souls > 0 && after.ads.runRevives === 0 && after.ads.lastRequestAt === 0 && after.runRevives === 0, after);
    // 商店版没有广告请求：直接尝试调用 requestRewarded 应无效
    const req = JSON.parse(await cdp.eval(`JSON.stringify((()=>{const p=AshenVow.game.player; p.invuln=0;p.reviveInvuln=0;p.hurtInvuln=0;p.hp=1;p.state='idle';p.action=null; const src=AshenVow.game.enemies.list.find(x=>x.type==='husk'&&!x.dead)||AshenVow.game.enemies.list[0]; AshenVow.game.enemyStrike(src,{damage:999,sourceX:src.x,parryable:false}); return {mode:AshenVow.mode};})())`));
    await cdp.waitFor("window.AshenVow.mode === 'dead' && window.AshenVow.deathArmed === true", 3000, 'dead2');
    const beforeReq = await cdp.eval('JSON.stringify({last:AshenVow.save.ads.lastRequestAt, clk:AshenVow.analytics.count("ad_click"), req:AshenVow.analytics.count("ad_request")})');
    await cdp.eval(`AshenVow.requestRewarded('revive'); AshenVow.requestRewarded('drop_protect');`);
    await sleep(250);
    const afterReq = JSON.parse(await cdp.eval(`JSON.stringify({mode:AshenVow.mode,last:AshenVow.save.ads.lastRequestAt,clk:AshenVow.analytics.count('ad_click'),req:AshenVow.analytics.count('ad_request'),overlay:!!document.querySelector('[data-testid="mock-ad-overlay"]')})`));
    check('商店模式：即使脚本调用 requestRewarded 也不会初始化广告/发起请求/弹 Mock 覆盖层', afterReq.mode === 'dead' && afterReq.last === 0 && afterReq.clk === 0 && afterReq.req === 0 && !afterReq.overlay, afterReq);
    check('商店模式全程无页面异常/console 错误', cdp.pageErrors.length === 0 && cdp.consoleErrors.length === 0, { page: cdp.pageErrors, console: cdp.consoleErrors });
    const ext2 = cdp.requests.filter(u => !u.startsWith('http://127.0.0.1:8163/') && !u.startsWith('data:') && !u.startsWith('about:'));
    check('商店模式无外网请求', ext2.length === 0, ext2);
  } finally { cdp.close(); cdp.cleanup(); kill(srv); try { fs.rmSync(QA_ROOT, { recursive: true, force: true }); } catch (e) {} }

  console.log('\n==== STORE-SMOKE RESULTS ====');
  console.log('pass=' + results.pass + ' fail=' + results.fail);
  if (results.failures.length) console.log('FAILURES:\n - ' + results.failures.join('\n - '));
  process.exitCode = results.fail ? 1 : 0;
})().catch(e => { console.error('EXCEPTION', e.stack || e); try { fs.rmSync(QA_ROOT, { recursive: true, force: true }); } catch (e2) {} process.exitCode = 1; });
