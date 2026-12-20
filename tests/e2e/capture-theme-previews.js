/**
 * tests/e2e/capture-theme-previews.js — 视觉奖励 MVP 实机对比素材采集（无头 Chrome）。
 * 运行：node tests/e2e/capture-theme-previews.js
 * 产出（assets/preview/mvp/，仅验收素材、不入运行包）：
 *   menu-reddot-toast.png / menu-starry-ambient.png
 *   panel-themes-top.png / panel-themes-bottom.png / panel-themes-375x667.png
 *   theme-{default,starry,dawn,abyss,neon}.png（五主题同一关 8、同一固定种子同一静态状态）
 * 同时输出到 dist/visual-rewards-mvp/（本地验收目录，.gitignore 忽略）。
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'assets', 'preview', 'mvp');
const DIST = path.join(ROOT, 'dist', 'visual-rewards-mvp');
const PORT = Number(process.env.DDX_PREVIEW_PORT) || 8154;
const DEBUG_PORT = Number(process.env.DDX_PREVIEW_DEBUG_PORT) || 9454;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.errors = [];
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id !== undefined && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
      } else if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        this.errors.push(d.exception ? d.exception.description : d.text);
      }
    });
  }
  send(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
      setTimeout(() => this.pending.has(id) && (this.pending.delete(id), reject(new Error('timeout ' + method))), 15000);
    });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text);
    return r.result.value;
  }
  async touch(x, y) {
    await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  async tap(kind, arg) {
    const pos = await this.eval(`window.__ddx.scenes.clientPos(${JSON.stringify(kind)}, ${JSON.stringify(arg)})`);
    if (!pos) throw new Error('no pos ' + kind + ' ' + arg);
    await this.touch(pos.x, pos.y);
  }
  async shot(name) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    const buf = Buffer.from(r.data, 'base64');
    for (const dir of [OUT, DIST]) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, name), buf);
    }
  }
}

(async () => {
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '-d', ROOT], { stdio: 'ignore' });
  const profile = fs.mkdtempSync('/tmp/ddx-preview-');
  const chrome = spawn(CHROME, ['--headless=new','--no-sandbox','--disable-setuid-sandbox','--disable-gpu','--no-first-run','--disable-dev-shm-usage','--remote-debugging-port=' + DEBUG_PORT,'--user-data-dir=' + profile,'--window-size=390,844','about:blank']);
  const cleanup = () => { try { chrome.kill('SIGKILL'); } catch (e) {} try { server.kill('SIGKILL'); } catch (e) {} };
  try {
    let target = null;
    for (let i = 0; i < 100; i++) {
      try { const r = await fetch('http://127.0.0.1:' + DEBUG_PORT + '/json/new?url=about:blank', { method: 'PUT' }); target = await r.json(); break; } catch (e) { await sleep(200); }
    }
    if (!target) throw new Error('chrome not reachable');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
    const cdp = new Cdp(ws);
    await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/src/` });
    const waitReady = async () => {
      for (let i = 0; i < 120; i++) {
        if (await cdp.eval('window.__ready === true').catch(() => false)) return true;
        await sleep(150);
      }
      return false;
    };
    await waitReady();
    const seed = async (rewardsExpr) => {
      await cdp.eval(`(() => {
        localStorage.clear();
        localStorage.setItem('ddx_progress', '10');
        localStorage.setItem('ddx_stars', JSON.stringify({ 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3, 9: 3, 10: 3 }));
        const hist = {}; for (let i = 1; i <= 7; i++) hist['2026-12-0' + i] = { stars: 3, timeMs: 87000 };
        localStorage.setItem('ddx_daily', JSON.stringify({ v: 1, lastDone: '2026-12-07', streak: 7, history: hist }));
        localStorage.setItem('ddx_achv', JSON.stringify({ v: 1, unlocked: { a_first_win: 'T', a_level10: 'T', a_pure3: 'T', a_all_star: 'T', a_combo5: 'T', a_daily3: 'T' } }));
        ${rewardsExpr || ''}
      })()`);
      await cdp.send('Page.reload', { ignoreCache: true });
      await waitReady();
    };

    // 1) S1 旧档补评估：红点 + 主题解锁提示条
    await seed('');
    await sleep(500);
    await cdp.shot('menu-reddot-toast.png');

    // 2) 主题面板（全解锁）：顶部 / 滚动到底部
    await cdp.tap('themeEntry');
    await sleep(700);
    await cdp.shot('panel-themes-top.png');
    await cdp.eval(`(() => {
      const c = document.getElementById('game');
      const p = window.__ddx.scenes.clientPos('themeViewport', 0);
      for (let i = 0; i < 30; i++) c.dispatchEvent(new WheelEvent('wheel', { clientX: p.x, clientY: p.y, deltaY: 120, bubbles: true, cancelable: true }));
      return true;
    })()`);
    await sleep(300);
    await cdp.shot('panel-themes-bottom.png');
    await cdp.tap('dialog', 'themeCloseBtn');
    await sleep(250);

    // 3) 375×667 小屏主题面板
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 667, deviceScaleFactor: 2, mobile: true });
    await sleep(300);
    await cdp.eval('window.__ddx.scenes.resize()');
    await sleep(200);
    await cdp.tap('themeEntry');
    await sleep(650);
    await cdp.shot('panel-themes-375x667.png');
    await cdp.tap('dialog', 'themeCloseBtn');
    await sleep(200);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await sleep(300);
    await cdp.eval('window.__ddx.scenes.resize()');
    await sleep(200);

    // 4) 五主题同状态（第 8 关、固定 seed 'preview-8'）实机截图
    for (const tid of ['default', 'starry', 'dawn', 'abyss', 'neon']) {
      const seenAll = { default: 'T', starry: 'T', dawn: 'T', abyss: 'T', neon: 'T' };
      await seed(`localStorage.setItem('ddx_rewards', JSON.stringify({ v: 1, selected: { theme: '${tid}' }, seen: ${JSON.stringify(seenAll)} }));`);
      await sleep(400);
      await cdp.eval(`window.__ddx.scenes.startLevel(8); window.__ddx.game.startLevel(window.__ddx.levels[8], { seed: 'preview-8' });`);
      await sleep(500);
      await cdp.shot('theme-' + tid + '.png');
      if (tid === 'starry') {
        // 星夜 S1 主界面氛围星点
        await cdp.eval('window.__ddx.scenes.goMenu()');
        await sleep(500);
        await cdp.shot('menu-starry-ambient.png');
      }
    }
    console.log('预览已输出：');
    console.log(' - ' + OUT);
    console.log(' - ' + DIST);
    console.log('文件：', fs.readdirSync(OUT).sort().join(', '));
    if (cdp.errors.length) {
      console.error('页面错误：', cdp.errors.slice(0, 5));
      cleanup();
      process.exit(1);
    }
    cleanup();
    process.exit(0);
  } catch (e) {
    console.error('capture-theme-previews 异常:', e);
    cleanup();
    process.exit(1);
  }
})();
