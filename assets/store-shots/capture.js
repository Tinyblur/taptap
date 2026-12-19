'use strict';
// 商店页实机截图捕获（基于 tests/e2e/run-e2e.js 的零依赖 CDP 模式）
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = '/Users/tinyblur/orca/projects/taptap';
const OUT = '/tmp/xxqx-shots';
const PORT = 8127;
const DEBUG_PORT = 9337;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Cdp {
  constructor(ws) { this.ws = ws; this.nextId = 1; this.pending = new Map();
    ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data);
      if (m.id !== undefined && this.pending.has(m.id)) { const { resolve, reject } = this.pending.get(m.id); this.pending.delete(m.id);
        m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result); } }); }
  send(method, params) { const id = this.nextId++;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('timeout ' + method)); } }, 15000); }); }
  async eval(expression) { const res = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) { const d = res.exceptionDetails; throw new Error('eval: ' + (d.exception ? d.exception.description : d.text)); }
    return res.result.value; }
  async touch(x, y) { await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  async touchAt(kind, arg) { const pos = await this.eval(`window.__ddx.scenes.clientPos(${JSON.stringify(kind)}, ${JSON.stringify(arg)})`);
    if (!pos) throw new Error('clientPos: ' + kind + ' ' + arg); await this.touch(pos.x, pos.y); }
  async screenshot(file) { const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(file, Buffer.from(res.data, 'base64')); console.log('shot:', file); }
  close() { try { this.ws.close(); } catch (e) {} }
}

const HELPERS = `
  window.__e2e = {
    bestTileId() {
      const g = window.__ddx.game;
      const slotCount = {};
      for (const t of g.slot.tiles) slotCount[t.type] = (slotCount[t.type]||0)+1;
      const clickable = g.clickableTiles();
      if (!clickable.length) { if (g.temp.length) return g.temp[0].id; return null; }
      const clickCount = {};
      for (const t of clickable) clickCount[t.type] = (clickCount[t.type]||0)+1;
      let best = null, bestScore = -1;
      for (const t of clickable) {
        const sc = slotCount[t.type] || 0;
        let score = clickCount[t.type] || 0;
        if (sc >= 2) score += 1000; else if (sc === 1) score += 100;
        if (score > bestScore) { bestScore = score; best = t; }
      }
      return best.id;
    },
    state() { return window.__ddx.game.state; },
    sceneState() { return { screen: window.__ddx.scenes.screen, dialog: window.__ddx.scenes.dialog, result: window.__ddx.scenes.result ? { win: window.__ddx.scenes.result.win } : null }; },
  };
  true;
`;

async function fetchJson(url, method) { const r = await fetch(url, { method: method || 'GET' }); if (!r.ok) throw new Error(url + ' -> ' + r.status); return r.json(); }
async function waitForDebugger(ms) { const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { return await fetchJson('http://127.0.0.1:' + DEBUG_PORT + '/json/version'); } catch (e) { await sleep(250); } }
  throw new Error('debugger unreachable'); }

async function waitReady(cdp, ms = 20000) { const t0 = Date.now();
  while (Date.now() - t0 < ms) { const ok = await cdp.eval('window.__ready === true').catch(() => false); if (ok) return true; await sleep(150); }
  return false; }

async function main() {
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '-d', ROOT], { stdio: 'ignore' });
  await sleep(600);
  const profileDir = fs.mkdtempSync('/tmp/xxqx-chrome-');
  const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu',
    '--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage',
    '--remote-debugging-port=' + DEBUG_PORT, '--user-data-dir=' + profileDir, '--window-size=390,694', 'about:blank']);
  const cleanup = () => { try { chrome.kill('SIGKILL'); } catch (e) {} try { server.kill('SIGKILL'); } catch (e) {} };
  let cdp = null;
  try {
    await waitForDebugger(20000);
    let target;
    try { target = await fetchJson('http://127.0.0.1:' + DEBUG_PORT + '/json/new?url=about:blank', 'PUT'); }
    catch (e) { target = await fetchJson('http://127.0.0.1:' + DEBUG_PORT + '/json/new?url=about:blank', 'GET'); }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
    cdp = new Cdp(ws);
    await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
    // 基准屏比 390x694（≈1.779，与逻辑分辨率 750x1334 同比例）；高屏启动页布局问题未裁定，不用 390x844
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 694, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await cdp.send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/src/' });
    if (!await waitReady(cdp)) throw new Error('not ready');
    await cdp.eval(HELPERS);
    await sleep(500);

    // 1 启动页（新 LOGO《消消星球》）
    await cdp.screenshot(path.join(OUT, 'store-1-menu.png'));

    // 2 对局画面（第 4 关）
    await cdp.eval('window.__ddx.scenes.startLevel(4)');
    await sleep(600);
    await cdp.screenshot(path.join(OUT, 'store-2-gameplay.png'));

    // 3 槽位剩 1 格（6/7，第 4 关取 6 种不同图案，不凑三）
    const danger = await cdp.eval(`(() => {
      const g = window.__ddx.game;
      const seen = new Set(); let picked = 0;
      for (const t of g.clickableTiles()) {
        if (seen.has(t.type)) continue;
        seen.add(t.type);
        g.tapPileTile(t.id);
        if (++picked === 6) break;
      }
      return { slot: g.slot.tiles.length, status: g.state.status };
    })()`);
    console.log('danger state:', JSON.stringify(danger));
    await sleep(600); // 红色呼吸描边动画相位
    await cdp.screenshot(path.join(OUT, 'store-3-danger.png'));

    // 重载 → 第 1 关：消除瞬间 + 胜利
    await cdp.send('Page.reload', { ignoreCache: true });
    if (!await waitReady(cdp)) throw new Error('reload not ready');
    await cdp.eval(HELPERS);
    await cdp.eval('window.__ddx.scenes.startLevel(1)');
    await sleep(400);
    let elimShot = false, taps = 0, st = null;
    while (taps < 80) {
      const info = await cdp.eval(`(() => {
        const g = window.__ddx.game;
        const id = window.__e2e.bestTileId();
        if (id == null) return { id: null };
        const pool = g.clickableTiles().concat(g.temp || []);
        const t = pool.find(x => x.id === id);
        const cnt = t ? g.slot.tiles.filter(x => x.type === t.type).length : -1;
        return { id, cnt };
      })()`);
      if (info.id == null) break;
      await cdp.touchAt('tile', info.id);
      taps++;
      if (!elimShot && info.cnt === 2) {
        await sleep(150); // 消除动画进行中：三牌聚拢/闪光
        await cdp.screenshot(path.join(OUT, 'store-4-elim.png'));
        elimShot = true;
        console.log('elim shot at tap', taps);
      }
      st = await cdp.eval('window.__e2e.state()');
      if (st.status !== 'playing') break;
      await sleep(30);
    }
    console.log('level1 end:', JSON.stringify(st), 'elimShot:', elimShot);
    await sleep(1000); // 结算面板 + 星星动画
    await cdp.screenshot(path.join(OUT, 'store-5-win.png'));

    // 6 第 10 关
    await cdp.send('Page.reload', { ignoreCache: true });
    if (!await waitReady(cdp)) throw new Error('reload2 not ready');
    await cdp.eval('window.__ddx.scenes.startLevel(10)');
    await sleep(900);
    await cdp.screenshot(path.join(OUT, 'store-6-level10.png'));

    console.log('DONE');
  } catch (e) {
    console.error('FAIL:', e.message);
    if (cdp) { try { await cdp.screenshot(path.join(OUT, 'error.png')); } catch (e2) {} }
    process.exitCode = 1;
  } finally {
    if (cdp) cdp.close();
    cleanup();
  }
}
main();
