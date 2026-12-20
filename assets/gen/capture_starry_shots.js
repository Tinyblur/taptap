'use strict';
/**
 * capture_starry_shots.js — 视觉奖励 MVP「星夜」主题实机对比截图（仅美术验证/预览用，不改游戏逻辑与资产）。
 *
 * 做什么：启动本地静态服务 + 无头 Chrome（750×1334 CSS、DPR=1 → 750×1334 逻辑像素 1:1 截图，JPEG q92），
 *   进入第 8 关并点 5 张牌（槽位 5 张：两对 + 一单），先截默认主题（shot_default.jpg），
 *   再在页面内把 __ddx.assets 的 tile_* / tile_*_dark / board_bg 换成 assets/skins/starry/ 下同名资产
 *   （等价于研发 applySkin 后的渲染结果，场景/槽位/按钮等其余 UI 保持默认，符合 MVP 范围），
 *   同状态再截星夜主题（shot_starry.jpg）。全程不写任何游戏文件。
 *
 * 运行：node assets/gen/capture_starry_shots.js
 * 前置：本机 Chrome + python3；先运行 python3 assets/gen/generate_assets.py 生成星夜资产。
 * 输出（不带参数）：assets/preview/shot_default.jpg、assets/preview/shot_<theme>.jpg（theme 默认 starry）
 * 仅截指定主题一张到指定文件（不改动已有 shot_default/shot_starry）：
 *   node assets/gen/capture_starry_shots.js --starry-out assets/preview/shot_starry_motifs_v2.jpg
 *   node assets/gen/capture_starry_shots.js --theme dawn --out assets/preview/shot_dawn.jpg
 *   node assets/gen/capture_starry_shots.js --theme abyss --out assets/preview/shot_abyss.jpg
 *   node assets/gen/capture_starry_shots.js --theme neon --out assets/preview/shot_neon.jpg
 *   （--theme <starry|dawn|abyss|neon> 选主题包 assets/skins/<theme>/；--out 指定输出文件并跳过默认主题截图；
 *     --starry-out 为 --out 的兼容写法，等价 --theme starry --out <file>）
 * 环境变量：DDX_PORT（默认 8899）、DDX_DEBUG_PORT（默认 9444）、DDX_LEVEL（默认 8）。
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PORT = Number(process.env.DDX_PORT) || 8899;
const DEBUG_PORT = Number(process.env.DDX_DEBUG_PORT) || 9444;
const OUT = path.join(ROOT, 'assets', 'preview');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const LEVEL = Number(process.env.DDX_LEVEL) || 8;
// 参数：--theme <starry|dawn>（默认 starry）；--out <路径>（仅截主题图一张）；--starry-out <路径>（兼容旧写法）
const ARGV = process.argv.slice(2);
function argVal(name) {
  const i = ARGV.indexOf(name);
  return i >= 0 ? ARGV[i + 1] : null;
}
const THEME = argVal('--theme') || process.env.DDX_THEME || 'starry';
const LEGACY_OUT = argVal('--starry-out') || process.env.DDX_STARRY_OUT || null;
const OUT_ARG = argVal('--out') || LEGACY_OUT;
const ONE_SHOT_OUT = OUT_ARG ? (path.isAbsolute(OUT_ARG) ? OUT_ARG : path.join(ROOT, OUT_ARG)) : null;
if (!['starry', 'dawn', 'abyss', 'neon'].includes(THEME)) { console.error('unknown --theme: ' + THEME); process.exit(1); }

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
async function fetchJson(url, method) {
  const res = await fetch(url, { method: method || 'GET' });
  return res.json();
}

class Cdp {
  constructor(ws) {
    this.ws = ws; this.nextId = 1; this.pending = new Map(); this.errors = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error))); else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        this.errors.push(d.exception ? d.exception.description || d.text : d.text);
      }
    });
  }
  send(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('timeout ' + method)); } }, 20000);
    });
  }
  async eval(expr) {
    const res = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error('page eval: ' + JSON.stringify(res.exceptionDetails).slice(0, 400));
    return res.result.value;
  }
  async touch(x, y) {
    await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  async shot(file) {
    const res = await this.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
  }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '-d', ROOT], { stdio: 'ignore' });
  await sleep(700);
  const profile = fs.mkdtempSync('/tmp/ddx-shot-');
  const chrome = spawn(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu',
    '--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage',
    '--remote-debugging-port=' + DEBUG_PORT, '--user-data-dir=' + profile, '--window-size=750,1334', 'about:blank',
  ], { stdio: 'ignore' });
  const cleanup = () => { try { chrome.kill('SIGKILL'); } catch (e) {} try { server.kill('SIGKILL'); } catch (e) {} };
  try {
    let ver = null;
    for (let i = 0; i < 80 && !ver; i++) { try { ver = await fetchJson('http://127.0.0.1:' + DEBUG_PORT + '/json/version'); } catch (e) { await sleep(250); } }
    if (!ver) throw new Error('chrome debugger not reachable');
    let target;
    try { target = await fetchJson('http://127.0.0.1:' + DEBUG_PORT + '/json/new?url=about:blank', 'PUT'); }
    catch (e) { target = await fetchJson('http://127.0.0.1:' + DEBUG_PORT + '/json/new?url=about:blank', 'GET'); }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
    const cdp = new Cdp(ws);
    await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 750, height: 1334, deviceScaleFactor: 1, mobile: true });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await cdp.send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/src/' });
    const waitReady = async () => { for (let i = 0; i < 120; i++) { if (await cdp.eval('window.__ready === true').catch(() => false)) return true; await sleep(150); } return false; };
    if (!(await waitReady())) throw new Error('game not ready');
    // 预置存档（解锁 8 关 + 前 7 关星级）
    await cdp.eval(`localStorage.setItem('ddx_progress','8');localStorage.setItem('ddx_stars',JSON.stringify({1:3,2:3,3:2,4:3,5:2,6:3,7:2}))`);
    await cdp.send('Page.reload', {});
    await sleep(300);
    if (!(await waitReady())) throw new Error('game not ready after reload');
    await sleep(400);
    // 进入第 LEVEL 关
    const pos = await cdp.eval(`JSON.stringify(window.__ddx.scenes.clientPos('level', ${LEVEL}))`);
    const p = JSON.parse(pos);
    await cdp.touch(p.x, p.y);
    await sleep(1300);
    let st = JSON.parse(await cdp.eval(`JSON.stringify({screen: window.__ddx.scenes._debug ? window.__ddx.scenes._debug().screen : (window.__ddx.scenes.state ? '' : ''), status: window.__ddx.game.status, level: window.__ddx.game.levelId, slot: window.__ddx.game.slot.tiles.length})`));
    // 没有 _debug 时用 engine 状态判断
    if (st.status !== 'playing') {
      // 也许点在已通关关卡上弹了什么：尝试直接点开始按钮
      const sp = JSON.parse(await cdp.eval(`JSON.stringify(window.__ddx.scenes.clientPos('start'))`));
      await cdp.touch(sp.x, sp.y);
      await sleep(1300);
      st = JSON.parse(await cdp.eval(`JSON.stringify({status: window.__ddx.game.status, level: window.__ddx.game.levelId, slot: window.__ddx.game.slot.tiles.length})`));
    }
    console.log('entered:', JSON.stringify(st));
    if (st.status !== 'playing') throw new Error('not in gameplay: ' + JSON.stringify(st));
    // 选牌：凑两对 + 1 单张（不触发消除）
    await cdp.eval(`window.__pick = function(){
      const g = window.__ddx.game;
      const cnt = {};
      for (const t of g.slot.tiles) cnt[t.type] = (cnt[t.type]||0)+1;
      const cand = g.clickableTiles().filter(t => (cnt[t.type]||0) < 2);
      cand.sort((a,b) => ((cnt[b.type]||0)-(cnt[a.type]||0)) || (b.layer-a.layer));
      return cand.length ? cand[0].id : null;
    }`);
    for (let i = 0; i < 5; i++) {
      const id = await cdp.eval('window.__pick()');
      if (id == null) break;
      const tp = JSON.parse(await cdp.eval(`JSON.stringify(window.__ddx.scenes.clientPos('tile', ${JSON.stringify(id)}))`));
      if (!tp) { console.log('tile pos null for', id); break; }
      await cdp.touch(tp.x, tp.y);
      await sleep(320);
    }
    await sleep(700);
    const state = JSON.parse(await cdp.eval(`JSON.stringify({status: window.__ddx.game.status, level: window.__ddx.game.levelId, slot: window.__ddx.game.slot.tiles.map(t=>t.type), temp: window.__ddx.game.temp.length, covered: window.__ddx.game.covered.size, pile: window.__ddx.game.pileTiles().length})`));
    console.log('state:', JSON.stringify(state));
    if (!ONE_SHOT_OUT) await cdp.shot(path.join(OUT, 'shot_default.jpg'));
    // 切换资产到星夜主题（等价于研发 applySkin 的渲染结果）
    const swapped = await cdp.eval(`(async () => {
      const base = new URL('../assets/skins/' + ${JSON.stringify(THEME)} + '/', document.baseURI).href;
      const A = window.__ddx.assets;
      const P = window.__ddx.patterns || ['circle','triangle','square','star','heart','diamond','hexagon','cross'];
      const load = (u) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('load ' + u)); im.src = u; });
      for (const p of P) {
        A['tile_' + p] = await load(base + 'pieces/tile_' + p + '.png');
        A['tile_' + p + '_dark'] = await load(base + 'pieces/tile_' + p + '_dark.png');
      }
      A.board_bg = await load(base + 'backgrounds/board_bg.png');
      return Object.keys(A).filter(k => k.indexOf('tile_') === 0 || k === 'board_bg').length;
    })()`);
    console.log('swapped asset keys:', swapped);
    await sleep(500);
    const state2 = JSON.parse(await cdp.eval(`JSON.stringify({status: window.__ddx.game.status, slot: window.__ddx.game.slot.tiles.map(t=>t.type)})`));
    console.log('state after swap:', JSON.stringify(state2));
    const themeShot = ONE_SHOT_OUT || path.join(OUT, 'shot_' + THEME + '.jpg');
    await cdp.shot(themeShot);
    console.log('shots written:', themeShot);
    console.log('page errors:', cdp.errors.length ? cdp.errors : 'none');
    ws.close();
  } finally {
    cleanup();
  }
})().catch((e) => { console.error('ERR', e); process.exit(1); });
