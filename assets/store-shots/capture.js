'use strict';
// 《消消星球》商店页 6 张截图终版捕获脚本（与 assets/store-shots/ 成品一致）
// 方法要点（QA item 20 两轮核验结论）：
//  - 视口 390×694@2x（基准屏比 1.779）；
//  - 消除帧：三连触发后 fire-and-forget 派发触摸、~25ms 发起截图（聚拢相 0-120ms 三牌可见）；
//  - 胜利帧：面板基准——结算面板出现后 +1.6~2.0s（QA 二轮建议窗口）内捕获，取 1800ms 中值
//    （星星 400/700/1000ms 点亮、1200ms 三金齐备；彩带 1300ms 启动；用时为真实秒数，d1abd95 修复后）。
//    基准取 scenes.result.t0（'won' 事件同步创建，= 面板开始绘制时刻），而非状态检测时刻
//    （后者早于面板出现 250ms，会落向窗口下沿）。截图前门控：won + starsEarned=3 + starsPlayed=3
//    + confetti 启动 + elapsedMs>0；渲染层经 fillText 记录核验「用时 Xs」非 0 且与墙钟相符
//    （同 tests/e2e/run-e2e.js item23 口径）。任一不满足即失败退出、不出图（用时仍 0s 说明修复
//    未生效或复现路径不对——不改游戏逻辑，失败报告）。
// 运行：node capture.js（需本机 Chrome 与 python3；输出 OUT 目录）
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

// 仓库根 = 本脚本所在 checkout（assets/store-shots/../..）：QA 在任意工作树复现时，
// 服务与捕获的都是运行脚本的这份代码（硬编码共享仓库路径换 checkout 即失效）。
const ROOT = path.resolve(__dirname, '..', '..');
const OUT = process.env.OUT_DIR || '/tmp/xxqx3';
const PORT = 8130;
const DEBUG_PORT = 9340;

// store-5-win 捕获时序（QA 二轮建议窗口：结算面板出现后 +1.6~2.0s）
const WIN_CAPTURE_WINDOW_MS = [1600, 2000];
const WIN_CAPTURE_DELAY_MS = 1800;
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

// 文本记录补丁（同 tests/e2e/run-e2e.js item23）：patch fillText 记录所有绘制字符串，
// 用于断言结算面板实际渲染出的「用时 Xs」（不改 src）。页面刷新后补丁丢失，需重新注入。
const TEXT_RECORDER = `(() => {
  const proto = CanvasRenderingContext2D.prototype;
  if (!proto.__ddxFillTextPatched) {
    proto.__ddxFillTextPatched = true;
    const orig = proto.fillText;
    proto.fillText = function (s) {
      try { window.__fillTexts.push(String(s)); } catch (e) {}
      return orig.apply(this, arguments);
    };
  }
  window.__fillTexts = window.__fillTexts || [];
  window.__fillTexts.length = 0; // 清零重新记录
  return true;
})()`;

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
    await cdp.eval(TEXT_RECORDER); // 记录 fillText：结算「用时 Xs」渲染值门控用
    const winWall0 = Date.now(); // 墙钟基准（引擎计时自 startLevel 起，与 getElapsedMs 对照）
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
    const winWall1 = Date.now(); // 胜利检测时刻（结算用时已在此前 finalizeTime 冻结）
    console.log('level1 won, 3 stars, elapsedMs:', st.elapsedMs, 'combo:', st.combo);

    // 胜利帧：面板基准 result.t0 + 1.8s（QA 窗口 1.6~2.0s 中值；三金齐备 1200ms + 彩带 1300ms 启动）
    let panelT0 = null;
    for (let i = 0; i < 100 && panelT0 === null; i++) {
      panelT0 = await cdp.eval('(() => { const r = window.__ddx.scenes.result; return r && r.win ? r.t0 : null; })()');
      if (panelT0 === null) await sleep(30);
    }
    if (panelT0 === null) throw new Error('result panel not shown');
    const winDueAt = panelT0 + WIN_CAPTURE_DELAY_MS;
    while ((await cdp.eval('performance.now()')) < winDueAt) await sleep(25);
    // 截图前门控：三金全亮 + 彩带已启动 + 用时已冻结非 0；任一不满足即失败退出、不出图
    const pre = await cdp.eval(`(() => {
      const g = window.__ddx.game, r = window.__ddx.scenes.result;
      return { status: g.state.status, starsEarned: g.starsEarned, starsPlayed: r.starsPlayed,
               confetti: r.confetti, elapsedMs: g.getElapsedMs(), combo: g.combo };
    })()`);
    if (!(pre.status === 'won' && pre.starsEarned === 3 && pre.starsPlayed === 3 && pre.confetti === true && pre.elapsedMs > 0)) {
      throw new Error('win capture gate failed: ' + JSON.stringify(pre));
    }
    await cdp.screenshot(path.join(OUT, 'store-5-win.png'));
    const shotDelayMs = Math.round((await cdp.eval('performance.now()')) - panelT0); // 面板出现→截图完成实际延时
    // 渲染层门控：面板「用时 Xs」非 0 秒且与本次试玩墙钟量级相符（同 e2e item23 断言口径）
    const winTimeTexts = await cdp.eval('window.__fillTexts.filter((s) => /^用时 \\d+s$/.test(s))');
    const winSecs = winTimeTexts.length ? parseInt(winTimeTexts[winTimeTexts.length - 1].replace(/\D/g, ''), 10) : -1;
    const winWallSecs = (winWall1 - winWall0) / 1000;
    if (!(winSecs >= 1 && Math.abs(winSecs - winWallSecs) <= 2)) {
      throw new Error('win time gate failed: drawn=' + JSON.stringify(winTimeTexts.slice(-2)) +
        ' wall=' + winWallSecs.toFixed(2) + 's elapsedMs=' + pre.elapsedMs);
    }
    console.log('win shot: panel->shot ' + shotDelayMs + 'ms (window ' + WIN_CAPTURE_WINDOW_MS.join('~') +
      '), 用时 ' + winSecs + 's (wall ' + winWallSecs.toFixed(2) + 's), stars 3/3 gold, confetti on, combo=' + pre.combo);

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
