'use strict';
// 《消消星球》商店页 6 张截图终版捕获脚本（与 assets/store-shots/ 成品一致）
// 方法要点（QA item 20 两轮核验结论）：
//  - 视口 390×694@2x（基准屏比 1.779）；
//  - 消除帧：三连触发后 fire-and-forget 派发触摸、~25ms 发起截图（聚拢相 0-120ms 三牌可见）；
//  - 胜利帧：结算后 +1.8s 捕获（星星 400/700/1000ms 点亮、彩带 1300ms 启动，三金星+彩带齐备窗口；用时为真实秒数，d1abd95 修复后）。
// 运行：node capture-final.js（需本机 Chrome 与 python3；输出 OUT 目录）
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = '/Users/tinyblur/orca/projects/taptap';
const OUT = process.env.OUT_DIR || '/tmp/xxqx3';
const PORT = 8130;
const DEBUG_PORT = 9340;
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
  async posOf(kind, arg) { return this.eval(`window.__ddx.scenes.clientPos(${JSON.stringify(kind)}, ${JSON.stringify(arg)})`); }
  async screenshot(file) { const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(file, Buffer.from(res.data, 'base64')); console.log('shot:', path.basename(file)); }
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
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '-d', ROOT], { stdio: 'ignore' });
  await sleep(600);
  const profileDir = fs.mkdtempSync('/tmp/xxqx3-chrome-');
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
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 694, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await cdp.send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/src/' });
    if (!await waitReady(cdp)) throw new Error('not ready');
    await cdp.eval(HELPERS);
    await sleep(500);

    // 1 启动页
    await cdp.screenshot(path.join(OUT, 'store-1-menu.png'));

    // 2 第 4 关对局
    await cdp.eval('window.__ddx.scenes.startLevel(4)');
    await sleep(600);
    await cdp.screenshot(path.join(OUT, 'store-2-gameplay.png'));

    // 3 槽位剩 1 格（第 4 关取 6 种不同图案）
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
    if (danger.slot !== 6) throw new Error('danger state not reached: ' + JSON.stringify(danger));
    await sleep(600);
    await cdp.screenshot(path.join(OUT, 'store-3-danger.png'));

    // 重载 → 第 1 关：消除聚拢相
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
      const pos = await cdp.posOf('tile', info.id);
      if (!elimShot && info.cnt === 2) {
        const t0 = Date.now();
        cdp.touch(pos.x, pos.y).catch(() => {}); // fire-and-forget：回执往返会把帧推入闪光相
        await sleep(25);
        await cdp.screenshot(path.join(OUT, 'store-4-elim.png'));
        console.log('elim captured at ~' + (Date.now() - t0) + 'ms from touch dispatch (聚拢相 0-120ms)');
        elimShot = true;
      } else {
        await cdp.touch(pos.x, pos.y);
      }
      taps++;
      st = await cdp.eval('window.__e2e.state()');
      if (st.status !== 'playing') break;
      await sleep(15);
    }
    if (!elimShot || !st || st.status !== 'won' || st.starsEarned !== 3) throw new Error('level1 win failed: ' + JSON.stringify(st));
    console.log('level1 won, 3 stars, elapsedMs:', st.elapsedMs);

    // 胜利帧：结算后 +1.8s（三金星 + 彩带齐备窗口；用时真实秒数）
    await sleep(1800);
    await cdp.screenshot(path.join(OUT, 'store-5-win.png'));

    // 6 第 10 关
    await cdp.send('Page.reload', { ignoreCache: true });
    if (!await waitReady(cdp)) throw new Error('reload2 not ready');
    await cdp.eval('window.__ddx.scenes.startLevel(10)');
    await sleep(900);
    await cdp.screenshot(path.join(OUT, 'store-6-level10.png'));

    console.log('DONE: 6 shots in ' + OUT);
  } catch (e) {
    console.error('FAIL:', e.message);
    process.exitCode = 1;
  } finally {
    if (cdp) cdp.close();
    cleanup();
  }
}
main();
