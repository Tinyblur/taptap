/**
 * tests/e2e/render-perf.js — 渲染与性能验证（无头 Chrome）：
 *  1. 画布非空：牌堆区/卡槽区有实际绘制像素（非全透明/全背景）；
 *  2. 帧率：第 10 关（168 张牌 + 动画）连续渲染 3 秒的平均 FPS ≥ 30（GDD 目标）；
 *  3. v1.7 五主题（默认/星夜/晨曦/深海/霓虹）：逐套在相同第 10 关持续交互下测帧率
 *     （均须 ≥30fps；记录相对默认主题降幅），并记录 JS 堆内存（若浏览器暴露）。
 * 运行：node tests/e2e/render-perf.js（DDX_PERF_PORT / DDX_PERF_DEBUG_PORT 可覆盖端口）
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');
const PORT = Number(process.env.DDX_PERF_PORT) || 8124;
const DEBUG_PORT = Number(process.env.DDX_PERF_DEBUG_PORT) || 9334;
// 静态根 = 仓库根，入口 /src/（资产相对路径 ../assets/）
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Cdp {
  constructor(ws) {
    this.ws = ws; this.nextId = 1; this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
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
  eval(expression) {
    return this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }).then((r) => {
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    });
  }
}

(async () => {
  try {
    const probe = await fetch('http://127.0.0.1:' + PORT + '/', { method: 'GET' });
    await probe.arrayBuffer();
    throw new Error('静态端口 ' + PORT + ' 已被占用，请先关闭残留的 http.server');
  } catch (e) {
    if (/已被占用/.test(e.message)) throw e;
  }
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '-d', path.join(ROOT)], { stdio: 'ignore' });
  const profile = fs.mkdtempSync('/tmp/ddx-perf-');
  const chrome = spawn(CHROME, ['--headless=new','--no-sandbox','--disable-setuid-sandbox','--disable-gpu','--no-first-run','--disable-dev-shm-usage','--remote-debugging-port='+DEBUG_PORT,'--user-data-dir='+profile,'--window-size=390,844','about:blank']);
  const cleanup = () => { try{chrome.kill('SIGKILL');}catch(e){} try{server.kill('SIGKILL');}catch(e){} };
  let cdp;
  try {
    await sleep(700);
    const target = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?url=about:blank`, { method: 'PUT' })).json();
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res, {once:true}); ws.addEventListener('error', rej, {once:true}); });
    cdp = new Cdp(ws);
    await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/src/` });
    for (let i = 0; i < 100; i++) { if (await cdp.eval('window.__ready === true').catch(()=>false)) break; await sleep(150); }

    const waitReady = async () => {
      for (let i = 0; i < 120; i++) {
        if (await cdp.eval('window.__ready === true').catch(() => false)) return true;
        await sleep(150);
      }
      return false;
    };
    const measurePixels = () => cdp.eval(`(() => {
      const canvas = document.getElementById('game');
      const ctx = canvas.getContext('2d');
      const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let opaque = 0; const colors = new Set();
      for (let i = 0; i < d.length; i += 4 * 97) {
        if (d[i+3] > 10) opaque++;
        colors.add((d[i]>>4)+','+(d[i+1]>>4)+','+(d[i+2]>>4));
      }
      return { size: [canvas.width, canvas.height], opaqueRatio: opaque / (d.length/(4*97)), distinct: colors.size };
    })()`);
    const measureFps = () => cdp.eval(`(async () => {
      const g = window.__ddx.game;
      let frames = 0; const t0 = performance.now();
      // 每 ~120ms 点一张牌，制造持续的飞入/消除动画
      const tapTimer = setInterval(() => {
        const c = g.clickableTiles();
        if (c.length) g.tapPileTile(c[(Math.random()*c.length)|0].id);
      }, 120);
      await new Promise((resolve) => {
        function loop() {
          frames++;
          if (performance.now() - t0 < 3000) requestAnimationFrame(loop);
          else resolve();
        }
        requestAnimationFrame(loop);
      });
      clearInterval(tapTimer);
      const elapsed = (performance.now() - t0) / 1000;
      return { fps: frames / elapsed, status: g.status, heap: (performance.memory && performance.memory.usedJSHeapSize) || 0 };
    })()`);
    const seedTheme = async (tid) => {
      await cdp.eval(`(() => {
        localStorage.clear();
        localStorage.setItem('ddx_progress', '10');
        localStorage.setItem('ddx_stars', JSON.stringify({ 5: 3, 10: 3 }));
        const hist = {}; for (let i = 1; i <= 7; i++) hist['2026-12-0' + i] = { stars: 3, timeMs: 1000 };
        localStorage.setItem('ddx_daily', JSON.stringify({ v: 1, lastDone: '2026-12-07', streak: 2, history: hist }));
        localStorage.setItem('ddx_achv', JSON.stringify({ v: 1, unlocked: { a_combo5: '2026-12-20T00:00:00.000Z' } }));
        ${tid === 'default' ? '' : `localStorage.setItem('ddx_rewards', JSON.stringify({ v: 1, selected: { theme: '${tid}' }, seen: { ${tid}: 'T' } }));`}
      })()`);
      await cdp.send('Page.reload', { ignoreCache: true });
      await waitReady();
    };

    const themeResults = {};
    let renderOk = true;
    let perfOk = true;
    const THEMES = ['default', 'starry', 'dawn', 'abyss', 'neon'];
    for (const tid of THEMES) {
      await seedTheme(tid);
      // 直接进入第 10 关（168 张牌、6 层、极高遮挡）
      await cdp.eval('window.__ddx.scenes.startLevel(10)');
      await sleep(400);
      const applied = await cdp.eval(`(() => ({ render: window.__ddx.scenes._internals.getThemeState().renderTheme, selected: window.__ddx.scenes._internals.getThemeState().selected }))()`);
      // 1) 画布像素检查：画面必须有丰富绘制内容（背景板 + 牌堆 + UI）
      const pixelInfo = await measurePixels();
      const pxOk = pixelInfo.opaqueRatio > 0.5 && pixelInfo.distinct > 80;
      // 2) FPS：3 秒连续渲染（含动画与连续交互模拟）
      const fps = await measureFps();
      const fpsOk = fps.fps >= 30;
      themeResults[tid] = { fps: fps.fps, status: fps.status, heap: fps.heap, pixel: pixelInfo, applied, pxOk, fpsOk };
      renderOk = renderOk && pxOk;
      perfOk = perfOk && fpsOk;
      console.log(
        '主题 ' + tid + '：平均 FPS ' + fps.fps.toFixed(1) + '（状态 ' + fps.status + '，画布颜色桶 ' + pixelInfo.distinct +
          '，堆内存 ' + (fps.heap ? (fps.heap / 1048576).toFixed(1) + 'MB' : 'n/a') + '）' +
          (pxOk ? ' ✓' : ' ✗ 渲染检查失败') + ' ' + (fpsOk ? '✓' : '✗ 性能不达标')
      );
      if (tid === 'default') {
        console.log('画布尺寸:', pixelInfo.size.join('x'));
        console.log('不透明像素占比:', pixelInfo.opaqueRatio.toFixed(3), '颜色桶数:', pixelInfo.distinct);
      }
      if (tid === 'starry') {
        await cdp.send('Page.captureScreenshot', { format: 'png' }).then((r) => {
          fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
          fs.writeFileSync(path.join(__dirname, 'shots', '05-level10-starry.png'), Buffer.from(r.data, 'base64'));
        });
      }
    }
    const baseFps = themeResults.default.fps;
    for (const tid of THEMES) {
      if (tid === 'default') continue;
      const drop = baseFps - themeResults[tid].fps;
      console.log('主题 ' + tid + ' 相对默认 FPS 变化：' + (drop <= 0 ? '+' : '-') + Math.abs(drop).toFixed(1));
    }
    console.log('五主题 FPS 汇总:', THEMES.map((t) => t + '=' + themeResults[t].fps.toFixed(1)).join(', '));
    cleanup();
    process.exit(renderOk && perfOk ? 0 : 1);
  } catch (e) {
    console.error('render-perf 异常:', e);
    cleanup();
    process.exit(1);
  }
})();
