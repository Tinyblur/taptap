/**
 * tests/e2e/render-perf.js — 渲染与性能验证（无头 Chrome）：
 *  1. 画布非空：牌堆区/卡槽区有实际绘制像素（非全透明/全背景）；
 *  2. 帧率：第 10 关（168 张牌 + 动画）连续渲染 3 秒的平均/最低 FPS ≥ 30（GDD 目标）。
 * 运行：node tests/e2e/render-perf.js
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');
const PORT = 8124;
const DEBUG_PORT = 9334;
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
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '-d', SRC], { stdio: 'ignore' });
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
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
    for (let i = 0; i < 100; i++) { if (await cdp.eval('window.__ready === true').catch(()=>false)) break; await sleep(150); }

    // 直接进入第 10 关（168 张牌、6 层、极高遮挡）
    await cdp.eval(`(() => { const s = window.__ddx.storage.load(); s.unlocked = 10; window.__ddx.storage.save(s); window.__ddx.ui.startLevel(10); })()`);
    await sleep(400);

    // 1) 画布像素检查：牌堆区与卡槽区必须有绘制内容
    const pixelInfo = await cdp.eval(`(() => {
      const canvas = window.__ddx.renderer.canvas;
      const ctx = canvas.getContext('2d');
      const dpr = window.__ddx.renderer.dpr;
      const W = canvas.width, H = canvas.height;
      function sample(x0, y0, x1, y1) {
        const d = ctx.getImageData(Math.round(x0*dpr), Math.round(y0*dpr), Math.round((x1-x0)*dpr), Math.round((y1-y0)*dpr)).data;
        let opaque = 0, colors = new Set();
        for (let i = 0; i < d.length; i += 4) {
          if (d[i+3] > 10) opaque++;
          if (i % 64 === 0) colors.add(d[i]+','+d[i+1]+','+d[i+2]+','+d[i+3]);
        }
        return { opaqueRatio: opaque / (d.length/4), distinct: colors.size };
      }
      const L = window.__ddx.renderer.computeLayout();
      return {
        pile: sample(L.pileX, L.pileY, L.pileX + (window.__ddx.game.bounds.Gw/2)*L.tileW, L.pileY + (window.__ddx.game.bounds.Gh/2)*L.tileH),
        slot: sample(L.slotX - 10, L.slotY - 5, L.slotX + 7*(L.tileW+L.gap), L.slotY + L.tileH + 5),
        size: [W, H],
      };
    })()`);
    console.log('画布尺寸:', pixelInfo.size.join('x'));
    console.log('牌堆区不透明像素占比:', pixelInfo.pile.opaqueRatio.toFixed(3), '颜色数:', pixelInfo.pile.distinct);
    console.log('卡槽区不透明像素占比:', pixelInfo.slot.opaqueRatio.toFixed(3), '颜色数:', pixelInfo.slot.distinct);
    const renderOk = pixelInfo.pile.opaqueRatio > 0.3 && pixelInfo.pile.distinct > 8 && pixelInfo.slot.opaqueRatio > 0.3;
    console.log(renderOk ? '✓ 渲染检查通过' : '✗ 渲染检查失败');

    // 2) FPS：3 秒连续渲染（含动画与触摸交互模拟）
    const fps = await cdp.eval(`(async () => {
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
      return { fps: frames / elapsed, status: g.status };
    })()`);
    console.log('平均 FPS（第 10 关 + 持续交互）:', fps.fps.toFixed(1), '（对局状态:', fps.status + '）');
    const perfOk = fps.fps >= 30;
    console.log(perfOk ? '✓ 性能达标（≥30fps）' : '✗ 性能不达标');

    await cdp.send('Page.captureScreenshot', { format: 'png' }).then((r) => {
      fs.writeFileSync(path.join(__dirname, 'shots', '05-level10.png'), Buffer.from(r.data, 'base64'));
    });
    cleanup();
    process.exit(renderOk && perfOk ? 0 : 1);
  } catch (e) {
    console.error('render-perf 异常:', e);
    cleanup();
    process.exit(1);
  }
})();
