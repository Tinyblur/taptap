/**
 * v1.1 TapTap 商店候选包冒烟验收：
 *   1) 静态/包体/哈希：release/taptap-v1.1/ashen-vow/ + zip + build-info；排除 mock-ad.js；无 Mock/本地测试/10 秒/window.AshenVow/AV_STORE_RELEASE_QA/测试开关；旧归档 hash 不变。
 *   2) 正式候选包（无 QA 句柄）：可启动、显示同意弹窗、可开局、无 window.AshenVow、无 Mock、无外网请求。
 *   3) 临时副本注入 QA 句柄：storeRelease 模式 + 无 tap → 广告入口隐藏、0 请求、可完整游玩、设置无模拟项；
 *      注入 fake window.tap → 同意后真实适配复活（isEnded=true 才发奖，isEnded=false 不发奖），请求参数为 {}。
 * 运行：node tests/e2e/store-v11-smoke.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const H = require('./harness');
const { sleep } = H;
const ROOT = path.resolve(__dirname, '..', '..');
const OUT_ROOT = path.join(ROOT, 'release', 'taptap-v1.1');
const STAGE = path.join(OUT_ROOT, 'ashen-vow');
const ZIP = path.join(OUT_ROOT, 'ashen-vow-h5-v1.1.zip');
const OLD_ZIP = path.join(ROOT, 'release', 'taptap-store', 'ashen-vow-h5-store.zip');
const OLD_SHA = '95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962';
const results = { pass: 0, fail: 0, failures: [] };
function check(name, cond, extra) {
  if (cond) { results.pass++; console.log('  ok  ' + name); }
  else { results.fail++; results.failures.push(name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); }
}
function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function copyDir(src, dst) { fs.mkdirSync(dst, { recursive: true }); for (const ent of fs.readdirSync(src, { withFileTypes: true })) { const s = path.join(src, ent.name), d = path.join(dst, ent.name); if (ent.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d); } }
function walk(dir, base, out) { out = out || []; base = base || dir; for (const ent of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, ent.name); if (ent.isDirectory()) walk(p, base, out); else out.push(path.relative(base, p).split(path.sep).join('/')); } return out; }
async function startServer(root, port) { return H.startFileServer(root, port); }
function kill(srv) { try { if (srv) srv.close(); } catch (e) {} }

(async () => {
  console.log('\n== 1. 静态 / 包体 / 旧归档 ==');
  const b64 = (p) => fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : Buffer.from('');
  const info = JSON.parse(fs.readFileSync(path.join(OUT_ROOT, 'build-info.json'), 'utf8'));
  check('候选包 stage/目录存在', fs.existsSync(path.join(STAGE, 'index.html')) && fs.existsSync(path.join(STAGE, 'README.txt')));
  check('候选包 zip 存在且 sha256/字节数与 build-info 一致', fs.existsSync(ZIP) && sha256(ZIP) === info.zip.sha256 && fs.statSync(ZIP).size === info.zip.bytes, { zip: info.zip });
  const zipList = require('child_process').execFileSync('unzip', ['-Z1', ZIP]).toString().trim().split('\n');
  check('zip 顶层只有 ashen-vow/ 目录且入口存在', zipList.every(n => n.startsWith('ashen-vow/')) && zipList.includes('ashen-vow/index.html'), zipList.slice(0, 3));
  const files = walk(STAGE);
  check('候选包不含 mock-ad.js', !files.some(f => /mock-ad/.test(f)) && !fs.existsSync(path.join(STAGE, 'src/core/mock-ad.js')));
  check('build-info 排除清单包含 mock-ad 且文件清单与实际一致', info.excluded.includes('src/core/mock-ad.js') && info.files.length === files.length && files.every(f => info.files.includes(f)), { excluded: info.excluded, count: files.length });
  const forbidden = [/MockAdService/, /mock-ad/, /本地测试/, /测试占位/, /测试广告/, /AV_STORE_RELEASE_QA/, /window\.AshenVow/, /10\s*秒/, /免费领取/, /点击即得/, /setting-ad-mode/, /无广告/];
  // 注意：隐私政策全文中会有“历史版本 v1（无广告版）”这一句法务要求保留的说明，逐文件检查时仅对该句做豁免
  const violations = [];
  for (const rel of files) {
    let text = fs.readFileSync(path.join(STAGE, rel), 'utf8');
    if (rel === 'index.html') text = text.replace('历史版本 v1（无广告版）在含广告版本生效后由本版本替代。', '');
    for (const re of forbidden) if (re.test(text)) violations.push(rel + ' 命中 ' + re);
  }
  check('候选包无 Mock/本地测试/测试开关/10 秒/调试句柄/旧无广告口径', violations.length === 0, violations.slice(0, 6));
  const index = fs.readFileSync(path.join(STAGE, 'index.html'), 'utf8');
  check('候选包 index 注入 AV_STORE_RELEASE=true 与 store-release 类，且保留同意弹窗/隐私面板/广告入口', /AV_STORE_RELEASE = true/.test(index) && /classList\.add\('store-release'\)/.test(index) && /id="modal-consent"/.test(index) && /id="panel-privacy"/.test(index) && /id="btn-revive"/.test(index) && /id="btn-altar-blessing"/.test(index));
  check('候选包 index 已整段移除本地测试广告模拟设置行、无 mock-ad script', !/setting-ad-mode/.test(index) && !/mock-ad\.js/.test(index));
  check('候选包 main.js 不暴露 AshenVow/QA 逃逸口', !/AshenVow\s*=\s*app/.test(fs.readFileSync(path.join(STAGE, 'src/main.js'), 'utf8')) && !/AV_STORE_RELEASE_QA/.test(fs.readFileSync(path.join(STAGE, 'src/main.js'), 'utf8')));
  check('旧归档 release/taptap-store zip 未改动（SHA-256 一致）', fs.existsSync(OLD_ZIP) && sha256(OLD_ZIP) === OLD_SHA, { got: fs.existsSync(OLD_ZIP) ? sha256(OLD_ZIP) : null });
  const oldZipEntries = require('child_process').execFileSync('unzip', ['-Z1', OLD_ZIP]).toString().trim().split('\n');
  check('旧归档 zip 仍为 29 项且 README/stage 存在', oldZipEntries.length === 29 && oldZipEntries.includes('ashen-vow/index.html') && fs.existsSync(path.join(ROOT, 'release/taptap-store/README.md')) && fs.existsSync(path.join(ROOT, 'release/taptap-store/ashen-vow/index.html')), oldZipEntries.length);
  const css = fs.readFileSync(path.join(STAGE, 'css/style.css'), 'utf8');
  check('候选包 CSS 不再一刀切隐藏同意/广告/隐私入口（仅隐藏开发项）', !/store-release #modal-consent/.test(css) && !/store-release #btn-revive/.test(css) && !/store-release #btn-drop-protect/.test(css));

  /* ================= 2. 正式候选包（无 QA 句柄） ================= */
  console.log('\n== 2. 正式候选包（无 QA 句柄、无宿主） ==');
  let srv = await startServer(STAGE, 8162);
  let cdp = await H.launch({ port: 8162, debugPort: 9498, width: 844, height: 390, mobile: true, dpr: 2, clearStorage: false, shotsDir: path.join(ROOT, 'tests', 'qa', 'shots') });
  try {
    const boot = JSON.parse(await cdp.eval(`JSON.stringify({ready:window.__ASHEN_READY__===true, hasQA:typeof window.AshenVow!=='undefined', consentShown:!document.getElementById('modal-consent').classList.contains('is-hidden'), hasMockGlobal: typeof AV.MockAdService !== 'undefined', hasMockScript: Array.from(document.scripts).some(s=>/mock-ad/.test(s.src)), settingRow: !!document.getElementById('setting-ad-mode-wrap'), storeFlag: window.AV_STORE_RELEASE === true, title:!document.getElementById('screen-title').classList.contains('is-hidden')})`));
    check('正式候选包可启动、无 window.AshenVow 调试句柄、无 Mock 组件/脚本', boot.ready && boot.hasQA === false && boot.hasMockGlobal === false && boot.hasMockScript === false, boot);
    check('正式候选包显示同意弹窗（v1.1 含广告版口径），无本地测试设置行', boot.consentShown && boot.title && boot.storeFlag && boot.settingRow === false, boot);
    const consentTxt = await cdp.eval("document.getElementById('modal-consent').innerText");
    check('正式包同意弹窗为 TapTap 激励视频口径且无违禁/旧 Mock 文案', /TapTap/.test(consentTxt) && /激励视频/.test(consentTxt) && /完整观看/.test(consentTxt) && !/10\s*秒|本地测试|Mock|占位|无广告/.test(consentTxt), consentTxt.slice(0, 120));
    // 拒绝同意 → 进入游戏（无 QA 句柄只能 DOM 判断）
    await cdp.touchTap('#btn-consent-no');
    await sleep(260);
    await cdp.touchTap('#btn-primary');
    await sleep(500);
    const entered = JSON.parse(await cdp.eval(`JSON.stringify({tutorialOpen:!document.getElementById('panel-tutorial').classList.contains('is-hidden'), closeVisible:!!document.getElementById('btn-tutorial-close').getClientRects().length, scene:document.getElementById('app').getAttribute('data-scene'), hasQA:typeof window.AshenVow!=='undefined', keycaps:document.querySelectorAll('#touch-controls .keycap, #interact-wrap .keycap').length, consentKey:localStorage.getItem('ashen_vow_consent_v1')})`));
    check('正式包无 QA 句柄时可通过真实触摸进入教学/游戏，触屏无键帽、同意键=declined', (entered.tutorialOpen || entered.scene === 'game') && entered.closeVisible && entered.hasQA === false && entered.keycaps === 0 && entered.consentKey === 'declined', entered);
    // 资源请求均为本地 http://127.0.0.1:8162，无外网
    const reqs = cdp.requests.slice();
    check('正式包加载无外网请求（仅本地静态资源）', reqs.length > 10 && reqs.every(u => u.startsWith('http://127.0.0.1:8162/')), reqs.filter(u => !u.startsWith('http://127.0.0.1:8162/')).slice(0, 5));
    const txt = await cdp.eval("document.getElementById('app').innerText");
    check('正式包界面无 Mock/本地测试/测试占位/10 秒文案', !/Mock|本地测试|测试占位|10\s*秒/.test(txt), txt.slice(0, 120));
    check('正式包无页面异常', cdp.pageErrors.length === 0 && cdp.consoleErrors.filter(x => !/ERR_CONNECTION_RESET|ERR_SOCKET_NOT_CONNECTED/.test(x)).length === 0, { pe: cdp.pageErrors, ce: cdp.consoleErrors.slice(0, 3) });
  } finally { cdp.close(); cdp.cleanup(); kill(srv); }

  /* ================= 3. 临时副本注入 QA 句柄：无宿主降级 + fake window.tap 真实流 ================= */
  console.log('\n== 3. 临时副本（注入 QA 句柄）：storeRelease 模式 ==');
  const qaRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-store-v11-qa-'));
  copyDir(STAGE, qaRoot);
  let mainSrc = fs.readFileSync(path.join(qaRoot, 'src/main.js'), 'utf8');
  mainSrc = mainSrc.replace('/* 商店候选包：不暴露调试句柄 */', 'global.AshenVow = app;');
  if (!/global\.AshenVow = app/.test(mainSrc)) throw new Error('临时副本注入 QA 句柄失败');
  fs.writeFileSync(path.join(qaRoot, 'src/main.js'), mainSrc);
  srv = await startServer(qaRoot, 8163);
  cdp = await H.launch({ port: 8163, debugPort: 9499, width: 1280, height: 720, mobile: false, dpr: 1, clearStorage: false, shotsDir: path.join(ROOT, 'tests', 'qa', 'shots') });
  try {
    // 3a. 无 tap：存储模式 + 拒绝/未同意 → 入口隐藏、0 请求、可玩
    await cdp.mouseClick('#btn-consent-no');
    await sleep(220);
    const decl = JSON.parse(await cdp.eval(`JSON.stringify({store:AshenVow.storeRelease, provider:AshenVow.adProviderName(), adSvc:AshenVow.adService, consentKey:localStorage.getItem('ashen_vow_consent_v1'), hasMock:typeof AV.MockAdService!=='undefined'})`));
    check('候选包 storeRelease=true、无 Mock 组件、拒绝后不初始化广告服务', decl.store === true && decl.hasMock === false && decl.adSvc === null && decl.provider === 'none' && decl.consentKey === 'declined', decl);
    await cdp.mouseClick('#btn-primary');
    await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
    await cdp.mouseClick('#btn-tutorial-close');
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 5000, 'playing');
    await cdp.eval(`(()=>{const a=AshenVow; a.startedAt=Date.now()-70000; a.game.sessionStartedAt=a.startedAt; a.game.ads.firstLaunchAt=1; a.save.ads.firstLaunchAt=1; const g=a.game,p=g.player; p.x=700; p.hp=1; p.invuln=0;p.reviveInvuln=0;p.state='idle';p.action=null; const src=g.enemies.list.find(e=>!e.dead&&!e.isBoss); g.enemyStrike(src,{damage:999,sourceX:src.x,parryable:false}); return true;})()`);
    await cdp.waitFor("window.AshenVow.mode === 'dead' && window.AshenVow.deathArmed === true", 3000, 'dead armed');
    await sleep(80);
    const hidden = JSON.parse(await cdp.eval(`JSON.stringify({reviveHidden:document.getElementById('btn-revive').classList.contains('is-hidden'),dropHidden:document.getElementById('btn-drop-protect').classList.contains('is-hidden'),giveDisabled:document.getElementById('btn-give-up').disabled,provider:AshenVow.adProviderName(),adSvc:AshenVow.adService})`));
    check('候选包 storeRelease 无 window.tap：广告入口隐藏、不创建/请求、可免费回祭坛', hidden.reviveHidden && hidden.dropHidden && hidden.giveDisabled === false && hidden.provider === 'none' && hidden.adSvc === null, hidden);
    await cdp.mouseClick('#btn-give-up');
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'giveup');
    // 设置面板：无测试模拟项；隐私面板有同意按钮
    await cdp.mouseClick('#btn-pause');
    await cdp.waitFor("window.AshenVow.overlay === 'pause'", 3000, 'pause');
    await cdp.mouseClick('#btn-pause-settings');
    await cdp.waitFor("window.AshenVow.overlay === 'settings'", 3000, 'settings');
    const st = JSON.parse(await cdp.eval(`JSON.stringify({rowExists:!!document.getElementById('setting-ad-mode-wrap'), note:document.getElementById('settings-note').textContent, privacyBtn:!!document.getElementById('btn-settings-privacy')})`));
    check('候选包设置面板：无本地测试模拟项、说明为 TapTap 口径、有隐私入口', st.rowExists === false && /TapTap/.test(st.note) && !/本地测试|Mock/.test(st.note) && st.privacyBtn === true, st);
    // 3b. 注入 fake window.tap → 同意 → 死亡 → isEnded=false 不发奖 → 冷却重置 → isEnded=true 复活
    await cdp.eval(`(function(){window.__tapCalls={create:0,load:0,show:0,args:[]}; window.__tapMode='notEnded'; window.tap={createRewardedVideoAd:function(opts){window.__tapCalls.create++; window.__tapCalls.args.push(opts); var cbs={}; var ad={onLoad:function(f){cbs.load=f;},onError:function(f){cbs.error=f;},onClose:function(f){cbs.close=f;},load:function(){window.__tapCalls.load++; return Promise.resolve();},show:function(){window.__tapCalls.show++; setTimeout(function(){ if(window.__tapMode==='complete'){cbs.close&&cbs.close({isEnded:true});} else {cbs.close&&cbs.close({isEnded:false});} },60); return Promise.resolve();},destroy:function(){}}; return ad;}};})()`);
    await cdp.eval("AshenVow.applyConsent('granted');");
    await sleep(200);
    const granted = JSON.parse(await cdp.eval(`JSON.stringify({store:AshenVow.storeRelease, provider:AshenVow.adProviderName(), consentKey:localStorage.getItem('ashen_vow_consent_v1'), status:document.getElementById('privacy-status').textContent})`));
    check('候选包注入 window.tap 并同意后：provider=taptap（非 Mock），同意键 granted', granted.store === true && granted.provider === 'taptap' && granted.consentKey === 'granted', granted);
    await cdp.eval(`(()=>{const a=AshenVow,g=a.game,p=g.player; a.closeOverlay(); a.overlay=null; a.hideAllPanels(); a.mode='playing'; g.state='playing'; g.paused=false; a.syncChrome(); g.ads.lastRequestAt=0; a.save.ads.lastRequestAt=0; p.x=700; p.hp=1; p.invuln=0;p.reviveInvuln=0;p.state='idle';p.action=null; const src=g.enemies.list.find(e=>!e.dead&&!e.isBoss); g.enemyStrike(src,{damage:999,sourceX:src.x,parryable:false}); return true;})()`);
    await cdp.waitFor("window.AshenVow.mode === 'dead' && window.AshenVow.deathArmed === true", 3000, 'dead2');
    await sleep(80);
    await cdp.mouseClick('#btn-revive');
    await cdp.waitFor("window.AshenVow.mode === 'dead' && window.AshenVow.adBusy === false && !document.getElementById('screen-death').classList.contains('is-hidden')", 4000, 'notEnded return');
    await sleep(100);
    const ne = JSON.parse(await cdp.eval(`JSON.stringify({calls:window.__tapCalls,msg:document.getElementById('death-message').textContent,runRevives:AshenVow.game.ads.runRevives,hp:AshenVow.game.player.hp})`));
    check('候选包 fake window.tap：isEnded=false 不发奖、提示「广告未完成…」、请求参数为空对象（无 adUnitId）', ne.calls.create === 1 && ne.calls.load === 1 && ne.calls.show === 1 && JSON.stringify(ne.calls.args) === '[{}]' && ne.msg === '广告未完成，可回祭坛继续。' && ne.runRevives === 0 && ne.hp === 0, ne);
    await cdp.eval("window.__tapMode='complete'; AshenVow.game.ads.lastRequestAt=0; AshenVow.save.ads.lastRequestAt=0;");
    await sleep(620);
    const ready = JSON.parse(await cdp.eval(`JSON.stringify({disabled:document.getElementById('btn-revive').disabled,reason:document.getElementById('btn-revive').getAttribute('data-reason'),text:document.getElementById('btn-revive').innerText})`));
    check('候选包冷却 20s 后可再次点击复活（isEnded=true 路径）', ready.disabled === false && /观看激励视频 · 原地复活/.test(ready.text), ready);
    await cdp.mouseClick('#btn-revive');
    await cdp.waitFor("window.AshenVow.mode === 'playing'", 4000, 'revived store');
    await sleep(100);
    const rv = JSON.parse(await cdp.eval(`JSON.stringify({hp:AshenVow.game.player.hp,runRevives:AshenVow.game.ads.runRevives,invuln:Math.max(AshenVow.game.player.invuln,AshenVow.game.player.reviveInvuln),calls:window.__tapCalls,toast:document.getElementById('toast-stack').innerText})`));
    check('候选包 fake window.tap：isEnded=true 复活成功（60% 血/2s 无敌/runRevives=1），单例 create({}) 1 次、load/show 各 2 次', rv.hp === 72 && rv.runRevives === 1 && rv.invuln > 1.5 && rv.calls.create === 1 && rv.calls.load === 2 && rv.calls.show === 2 && /已原地复活/.test(rv.toast), rv);
    check('候选包无页面异常/控制台错误', cdp.pageErrors.length === 0 && cdp.consoleErrors.filter(x => !/ERR_CONNECTION_RESET|ERR_SOCKET_NOT_CONNECTED/.test(x)).length === 0, { pe: cdp.pageErrors, ce: cdp.consoleErrors.slice(0, 3) });
    // 新临时副本无 QA 句柄经真实触摸已测；此处结束
  } finally { cdp.close(); cdp.cleanup(); kill(srv); try { fs.rmSync(qaRoot, { recursive: true, force: true }); } catch (e) {} }

  console.log('\n==== STORE-V11-SMOKE RESULTS ====');
  console.log('pass=' + results.pass + ' fail=' + results.fail);
  if (results.failures.length) console.log('FAILURES:\n - ' + results.failures.join('\n - '));
  process.exitCode = results.fail ? 1 : 0;
})().catch((e) => { console.error('EXCEPTION', e && e.stack || e); process.exitCode = 1; });
