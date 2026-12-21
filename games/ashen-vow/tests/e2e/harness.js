/**
 * 零依赖 CDP 测试辅助：启动/复用静态服务器、启动本机 Chrome headless、真实点击/键盘/触摸、截图。
 * 仅用于本地验收；不引入 npm 依赖。
 */
'use strict';
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

const ROOT = path.resolve(__dirname, '..', '..');
const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  'google-chrome',
  'chromium'
];
const KEY_DEFS = {
  KeyJ: { key: 'j', vk: 74, text: 'j' },
  KeyK: { key: 'k', vk: 75, text: 'k' },
  KeyL: { key: 'l', vk: 76, text: 'l' },
  KeyQ: { key: 'q', vk: 81, text: 'q' },
  KeyE: { key: 'e', vk: 69, text: 'e' },
  KeyR: { key: 'r', vk: 82, text: 'r' },
  KeyF: { key: 'f', vk: 70, text: 'f' },
  KeyH: { key: 'h', vk: 72, text: 'h' },
  KeyW: { key: 'w', vk: 87, text: 'w' },
  KeyA: { key: 'a', vk: 65, text: 'a' },
  KeyD: { key: 'd', vk: 68, text: 'd' },
  KeyP: { key: 'p', vk: 80, text: 'p' },
  Escape: { key: 'Escape', vk: 27, text: '' },
  Enter: { key: 'Enter', vk: 13, text: '\r' },
  Space: { key: ' ', vk: 32, text: ' ' },
  ArrowLeft: { key: 'ArrowLeft', vk: 37, text: '' },
  ArrowRight: { key: 'ArrowRight', vk: 39, text: '' }
};

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function fetchJson(url, method) {
  const res = await fetch(url, { method: method || 'GET' });
  if (!res.ok) throw new Error(url + ' -> HTTP ' + res.status);
  return res.json();
}

function loadPlaywright() {
  // 不使用 Playwright；保留占位以防止误引入
  return null;
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.pageErrors = [];
    this.consoleErrors = [];
    this.requests = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.method + ': ' + JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        if (msg.method === 'Runtime.exceptionThrown') {
          const d = msg.params.exceptionDetails;
          this.pageErrors.push(d.exception ? (d.exception.description || d.text) : d.text);
        }
        if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
          this.consoleErrors.push(msg.params.args.map(a => a.value !== undefined ? String(a.value) : (a.description || '')).join(' '));
        }
        if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
          this.consoleErrors.push(msg.params.entry.text);
        }
        if (msg.method === 'Network.requestWillBeSent' && msg.params && msg.params.request) {
          this.requests.push(msg.params.request.url);
        }
      }
    });
  }
  send(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error('timeout: ' + method));
        }
      }, 20000);
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) {
      const d = res.exceptionDetails;
      throw new Error('page eval error: ' + (d.exception ? (d.exception.description || d.text) : d.text));
    }
    return res.result.value;
  }
  async waitFor(expression, timeoutMs, label) {
    const t0 = Date.now();
    let last;
    while (Date.now() - t0 < (timeoutMs || 10000)) {
      try {
        last = await this.eval(expression);
        if (last) return last;
      } catch (e) { last = 'ERR:' + e.message; }
      await sleep(80);
    }
    throw new Error('waitFor timeout: ' + (label || expression) + ' last=' + JSON.stringify(last));
  }
  async screenshot(file) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
    return file;
  }
  async setViewport(width, height, mobile, dpr) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: dpr || 1, mobile: !!mobile,
      screenWidth: width, screenHeight: height
    });
    if (mobile) {
      await this.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    } else {
      await this.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    }
  }
  async rect(selector) {
    return this.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return null; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return null; return {x:r.left+r.width/2, y:r.top+r.height/2, w:r.width, h:r.height, left:r.left, top:r.top, right:r.right, bottom:r.bottom}; })()`);
  }
  async mouseClick(selector) {
    const r = await this.rect(selector);
    if (!r) throw new Error('click target not visible: ' + selector);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    return r;
  }
  async touchTap(selector) {
    const r = await this.rect(selector);
    if (!r) throw new Error('touch target not visible: ' + selector);
    await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
    await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return r;
  }
  async touchHold(selector, ms) {
    const r = await this.rect(selector);
    if (!r) throw new Error('touch target not visible: ' + selector);
    await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
    await sleep(ms);
    await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return r;
  }
  async keyDown(code) {
    const d = KEY_DEFS[code] || { key: code, vk: 0, text: '' };
    await this.send('Input.dispatchKeyEvent', { type: d.text ? 'keyDown' : 'rawKeyDown', code, key: d.key, windowsVirtualKeyCode: d.vk, nativeVirtualKeyCode: d.vk, text: d.text });
  }
  async keyUp(code) {
    const d = KEY_DEFS[code] || { key: code, vk: 0, text: '' };
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: d.key, windowsVirtualKeyCode: d.vk, nativeVirtualKeyCode: d.vk });
  }
  async press(code, holdMs) {
    await this.keyDown(code);
    if (holdMs) await sleep(holdMs);
    await this.keyUp(code);
  }
  async hold(code, ms) {
    await this.keyDown(code);
    await sleep(ms);
    await this.keyUp(code);
  }
  close() { try { this.ws.close(); } catch (e) {} }
}

async function launch(options) {
  options = options || {};
  const port = options.port || 8137;
  const debugPort = options.debugPort || 9444;
  const width = options.width || 1280;
  const height = options.height || 720;
  const mobile = options.mobile !== undefined ? options.mobile : false;
  const dpr = options.dpr || 1;
  const urlPath = options.urlPath || '/index.html';
  const shotsDir = options.shotsDir || path.join(ROOT, 'tests', 'qa', 'shots');
  fs.mkdirSync(shotsDir, { recursive: true });

  // 若端口已提供同项目静态服务则复用；否则起一个
  let server = null;
  try {
    const probe = await fetch('http://127.0.0.1:' + port + '/index.html');
    await probe.arrayBuffer();
  } catch (e) {
    server = await startFileServer(ROOT, port);
    await sleep(120);
  }

  const chromeBin = CHROME_CANDIDATES.find((p) => {
    if (p.startsWith('/')) return fs.existsSync(p);
    try { execSync('command -v ' + p, { stdio: 'ignore' }); return true; } catch (e) { return false; }
  });
  if (!chromeBin) throw new Error('未找到 Chrome/Chromium');

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-vow-e2e-'));
  const args = [
    '--headless=new', '--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--disable-dev-shm-usage', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=' + debugPort, '--user-data-dir=' + profileDir,
    '--window-size=' + width + ',' + height, 'about:blank'
  ];
  const chrome = spawn(chromeBin, args, { stdio: 'ignore' });
  chrome.on('exit', () => {});

  const cleanup = () => {
    try { chrome.kill('SIGKILL'); } catch (e) {}
    if (server) { try { if (typeof server.close === 'function') server.close(); else server.kill('SIGKILL'); } catch (e) {} }
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch (e) {}
  };

  let cdp = null;
  try {
    const t0 = Date.now();
    while (Date.now() - t0 < 20000) {
      try { await fetchJson('http://127.0.0.1:' + debugPort + '/json/version'); break; } catch (e) { await sleep(200); }
    }
    let target;
    try { target = await fetchJson('http://127.0.0.1:' + debugPort + '/json/new?url=about:blank', 'PUT'); }
    catch (e) { target = await fetchJson('http://127.0.0.1:' + debugPort + '/json/new?url=about:blank', 'GET'); }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    cdp = new Cdp(ws);
    cdp.port = port; cdp.debugPort = debugPort; cdp.shotsDir = shotsDir;
    cdp.profileDir = profileDir;
    cdp.cleanup = cleanup;
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Network.enable');
    await cdp.setViewport(width, height, mobile, dpr);
    if (options.clearStorage !== false) {
      await cdp.send('Page.navigate', { url: 'http://127.0.0.1:' + port + urlPath });
      // 等待页面加载后清空本地存储（首次导航时页面可能已经弹出 consent，重载保证干净）
      await sleep(350);
      await cdp.eval('try{localStorage.clear()}catch(e){}');
    }
    const navStart = Date.now();
    await cdp.send('Page.navigate', { url: 'http://127.0.0.1:' + port + urlPath });
    try {
      await cdp.waitFor('window.__ASHEN_READY__ === true', 15000, 'game boot');
    } catch (bootErr) {
      let diag = '';
      try {
        diag = JSON.stringify({
          href: await cdp.eval('location.href'),
          readyState: await cdp.eval('document.readyState'),
          bootErr: await cdp.eval('window.__ASHEN_BOOT_ERROR__ || null'),
          body: (await cdp.eval('(document.body && document.body.innerText || "").slice(0,200)')),
          errors: cdp.pageErrors.slice(0, 2),
          consoleErrors: cdp.consoleErrors.slice(0, 3)
        });
      } catch (de) { diag = 'diag-eval-failed:' + (de && de.message); }
      throw new Error(bootErr.message + ' | diag=' + diag);
    }
    cdp.bootMs = Date.now() - navStart;
    await sleep(options.settleMs === undefined ? 450 : options.settleMs);
    return cdp;
  } catch (e) {
    cleanup();
    throw e;
  }
}


const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.zip': 'application/zip' };
function startFileServer(rootDir, port) {
  const server = http.createServer((req, res) => {
    try {
      const u = decodeURIComponent((req.url || '/').split('?')[0]);
      let file = path.join(rootDir, u === '/' ? '/index.html' : u);
      if (!file.startsWith(path.resolve(rootDir))) { res.writeHead(403); res.end('forbidden'); return; }
      fs.readFile(file, (err, buf) => {
        if (err) { res.writeHead(404); res.end('not found'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(buf);
      });
    } catch (e) { res.writeHead(500); res.end('err'); }
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({ server, port, close() { try { server.close(); } catch (e) {} } }));
  });
}

module.exports = { launch, Cdp, sleep, ROOT, KEY_DEFS, startFileServer };
