/**
 * tests/e2e/measure-theme-perf.js — 视觉奖励 MVP 性能/包体测量（无头 Chrome）。
 * 运行：node tests/e2e/measure-theme-perf.js
 * 输出：默认主题首屏耗时、已装备星夜首屏耗时、切换主题耗时（含主题资产懒加载）、
 *       JS 堆内存（若浏览器暴露）、运行期包体字节（src + 运行期 PNG，不含预览/SVG 母版/README/skin.json）。
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const PORT = Number(process.env.DDX_MEASURE_PORT) || 8155;
const DEBUG_PORT = Number(process.env.DDX_MEASURE_DEBUG_PORT) || 9455;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Cdp {
  constructor(ws) {
    this.ws = ws; this.nextId = 1; this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id !== undefined && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id); this.pending.delete(m.id);
        m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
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
}

function runtimeBytes() {
  const out = [];
  const walk = (dir, filter) => {
    for (const name of fs.readdirSync(dir)) {
      const fp = path.join(dir, name);
      const st = fs.statSync(fp);
      if (st.isDirectory()) walk(fp, filter);
      else if (filter(name)) out.push(fp);
    }
  };
  walk(path.join(ROOT, 'src'), (n) => /\.(js|html|css|json)$/.test(n));
  for (const d of ['achievements', 'backgrounds', 'fx', 'icons', 'pieces', 'ui', 'skins']) {
    const base = path.join(ROOT, 'assets', d);
    if (fs.existsSync(base)) walk(base, (n) => n.endsWith('.png'));
  }
  return { files: out.length, bytes: out.reduce((s, f) => s + fs.statSync(f).size, 0) };
}

(async () => {
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '-d', ROOT], { stdio: 'ignore' });
  const profile = fs.mkdtempSync('/tmp/ddx-measure-');
  const chrome = spawn(CHROME, ['--headless=new','--no-sandbox','--disable-setuid-sandbox','--disable-gpu','--no-first-run','--disable-dev-shm-usage','--remote-debugging-port=' + DEBUG_PORT,'--user-data-dir=' + profile,'--window-size=390,844','about:blank']);
  const cleanup = () => { try { chrome.kill('SIGKILL'); } catch (e) {} try { server.kill('SIGKILL'); } catch (e) {} };
  try {
    let target = null;
    for (let i = 0; i < 100; i++) {
      try { const r = await fetch('http://127.0.0.1:' + DEBUG_PORT + '/json/new?url=about:blank', { method: 'PUT' }); target = await r.json(); break; } catch (e) { await sleep(200); }
    }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
    const cdp = new Cdp(ws);
    await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    const waitReady = async () => {
      for (let i = 0; i < 150; i++) {
        if (await cdp.eval('window.__ready === true').catch(() => false)) return true;
        await sleep(50);
      }
      return false;
    };
    const load = async () => {
      const t0 = Date.now();
      await cdp.send('Page.reload', { ignoreCache: true });
      await waitReady();
      return Date.now() - t0;
    };
    // 1) 默认主题首屏（空存档，重复 3 次取中位）
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/src/` });
    await waitReady();
    await cdp.eval('localStorage.clear()');
    const bootDefault = [];
    for (let i = 0; i < 3; i++) bootDefault.push(await load());
    // 2) 已装备星夜首屏（启动懒加载 25 张 starry 图片）
    await cdp.eval(`(() => {
      localStorage.clear();
      localStorage.setItem('ddx_progress', '10');
      localStorage.setItem('ddx_stars', JSON.stringify({ 10: 3 }));
      localStorage.setItem('ddx_rewards', JSON.stringify({ v: 1, selected: { theme: 'starry' }, seen: { starry: 'T' } }));
    })()`);
    const bootStarry = [];
    for (let i = 0; i < 3; i++) bootStarry.push(await load());
    // 3) 切换主题耗时（默认→星夜→晨曦→深海→霓虹；含整套 25 张本地图片懒加载与渲染生效）
    const switchMs = {};
    await cdp.eval(`localStorage.setItem('ddx_progress','10'); localStorage.setItem('ddx_stars', JSON.stringify({5:3,10:3}));
      localStorage.setItem('ddx_achv', JSON.stringify({v:1,unlocked:{a_combo5:'T'}}));
      const hist={}; for(let i=1;i<=7;i++) hist['2026-12-0'+i]={stars:3,timeMs:1000};
      localStorage.setItem('ddx_daily', JSON.stringify({v:1,lastDone:'2026-12-07',streak:2,history:hist}));`);
    await load();
    for (const [from, to] of [['starry', 'dawn'], ['dawn', 'abyss'], ['abyss', 'neon'], ['neon', 'starry'], ['starry', 'default']]) {
      const ms = await cdp.eval(`(async () => {
        const I = window.__ddx.scenes._internals;
        I.equipTheme(${JSON.stringify(from)});
        await new Promise((res) => { const t = setInterval(() => { const s = I.getThemeState(); if (s.renderTheme === ${JSON.stringify(from)} && !s.loading) { clearInterval(t); res(); } }, 10); });
        const t0 = performance.now();
        I.equipTheme(${JSON.stringify(to)});
        await new Promise((res) => { const t = setInterval(() => { const s = I.getThemeState(); if (s.renderTheme === ${JSON.stringify(to)} && !s.loading) { clearInterval(t); res(); } }, 5); });
        return performance.now() - t0;
      })()`);
      switchMs[from + '->' + to] = +ms.toFixed(1);
    }
    const mem = await cdp.eval(`(performance.memory ? { used: performance.memory.usedJSHeapSize, total: performance.memory.totalJSHeapSize } : null)`);
    const pkg = runtimeBytes();
    const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
    const out = {
      bootDefaultMs: bootDefault.map((v) => +v.toFixed(1)),
      bootDefaultMedianMs: med(bootDefault),
      bootStarryMs: bootStarry.map((v) => +v.toFixed(1)),
      bootStarryMedianMs: med(bootStarry),
      switchMs,
      jsHeapUsedMB: mem ? +(mem.used / 1048576).toFixed(2) : null,
      runtimePackage: pkg,
      previewExcluded: true,
    };
    console.log(JSON.stringify(out, null, 2));
    fs.mkdirSync(path.join(ROOT, 'dist', 'visual-rewards-mvp'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'dist', 'visual-rewards-mvp', 'measure-theme-perf.json'), JSON.stringify(out, null, 2) + '\n');
    cleanup();
    process.exit(0);
  } catch (e) {
    console.error('measure-theme-perf 异常:', e);
    cleanup();
    process.exit(1);
  }
})();
