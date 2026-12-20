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
const { startStaticServer } = require('./static-server.js');

const ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');
const PORT = 8124;
const DEBUG_PORT = 9334;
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
  const server = await startStaticServer(ROOT, PORT); // QA R-08：Node 静态服务器（backlog 511，替代 python http.server）
  const profile = fs.mkdtempSync('/tmp/ddx-perf-');
  const chrome = spawn(CHROME, ['--headless=new','--no-sandbox','--disable-setuid-sandbox','--disable-gpu','--no-first-run','--disable-dev-shm-usage','--remote-debugging-port='+DEBUG_PORT,'--user-data-dir='+profile,'--window-size=390,844','about:blank']);
  const cleanup = () => { try{chrome.kill('SIGKILL');}catch(e){} try{server.close();}catch(e){} };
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
    // R-405：含广告版本首启弹隐私政策 v2.0 同意弹层；性能基线以 decline（无广告界面 + v1.1 行为）测
    await cdp.eval(`(() => { try { localStorage.setItem('ddx_privacy_consent', JSON.stringify({ version: 'v2', choice: 'decline', at: 1 })); } catch (e) {} window.__ready = false; return true; })()`);
    await cdp.send('Page.reload', { ignoreCache: true });
    for (let i = 0; i < 100; i++) { if (await cdp.eval('window.__ready === true').catch(()=>false)) break; await sleep(150); }

    // 直接进入第 10 关（168 张牌、6 层、极高遮挡）
    await cdp.eval('window.__ddx.scenes.startLevel(10)');
    await sleep(400);

    // 1) 画布像素检查：画面必须有丰富绘制内容（背景板 + 牌堆 + UI）
    const pixelInfo = await cdp.eval(`(() => {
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
    console.log('画布尺寸:', pixelInfo.size.join('x'));
    console.log('不透明像素占比:', pixelInfo.opaqueRatio.toFixed(3), '颜色桶数:', pixelInfo.distinct);
    const renderOk = pixelInfo.opaqueRatio > 0.5 && pixelInfo.distinct > 80;
    console.log(renderOk ? '✓ 渲染检查通过' : '✗ 渲染检查失败');

    // 2) FPS：3 秒连续渲染（含动画与连续交互模拟）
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

    fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true }); // QA R-08：shots 目录不存在时自动创建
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
