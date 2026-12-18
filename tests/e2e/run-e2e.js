/**
 * tests/e2e/run-e2e.js — 无头浏览器端到端自测（Chrome DevTools Protocol，零依赖）。
 *
 * 运行：node tests/e2e/run-e2e.js
 * 前置：本机 Chrome（/Applications/Google Chrome.app）+ python3（静态服务器）。
 *
 * 覆盖 GDD 第 7 节验收标准的真实浏览器流程：
 *   进入关卡 → 真实触摸点牌 → 入槽/消除 → 胜利结算（星级）→ 进度写 localStorage
 *   → 刷新页面进度保留 → 失败结算 → 道具（提示/洗牌/撤销/移出）生效 → 连续快速点击 → 退出确认。
 */
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');
const PORT = 8123;
const DEBUG_PORT = 9333;
const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  'google-chrome',
  'chromium',
];
const SHOT_DIR = path.join(__dirname, 'shots');

const results = { pass: 0, fail: 0, failures: [] };
function check(name, cond, extra) {
  if (cond) {
    results.pass++;
    console.log('  ok  ' + name);
  } else {
    results.fail++;
    results.failures.push(name);
    console.log('  FAIL ' + name + (extra ? ' — ' + extra : ''));
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ---------------------------------------------------------------- CDP

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.pageErrors = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.method + ': ' + JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
        if (msg.method === 'Runtime.exceptionThrown') {
          const d = msg.params.exceptionDetails;
          this.pageErrors.push(d.exception ? d.exception.description || d.text : d.text);
        }
        if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
          this.pageErrors.push(msg.params.entry.text);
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
      }, 15000);
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      const d = res.exceptionDetails;
      throw new Error('page eval error: ' + (d.exception ? d.exception.description || d.text : d.text));
    }
    return res.result.value;
  }
  async touch(x, y) {
    await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  async screenshot(file) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
  }
  close() {
    try {
      this.ws.close();
    } catch (e) {}
  }
}

async function fetchJson(url, method) {
  const res = await fetch(url, { method: method || 'GET' });
  if (!res.ok) throw new Error(url + ' -> HTTP ' + res.status);
  return res.json();
}

async function waitForDebugger(timeoutMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      return await fetchJson('http://127.0.0.1:' + DEBUG_PORT + '/json/version');
    } catch (e) {
      await sleep(250);
    }
  }
  throw new Error('Chrome debugger not reachable');
}

// ---------------------------------------------------------------- 主流程

const E2E_HELPERS = `
      window.__e2e = {
        // 会玩的策略：补 3 消 > 槽内对子 > 同类型最多；返回最佳可点牌中心坐标
        bestTileCenter() {
          const g = window.__ddx.game, r = window.__ddx.renderer;
          const clickable = g.clickableTiles();
          if (!clickable.length) {
            if (g.temp.length) {
              const slotCount = {};
              for (const t of g.slot.tiles) slotCount[t.type] = (slotCount[t.type]||0)+1;
              const t = g.temp.find((x) => (slotCount[x.type]||0) >= 2) || g.temp[0];
              const tr = r.tempCellRect(g.temp.indexOf(t));
              const rect = r.canvas.getBoundingClientRect();
              return { x: rect.left + tr.x + tr.w/2, y: rect.top + tr.y + tr.h/2, kind: 'temp', id: t.id };
            }
            return null;
          }
          const slotCount = {};
          for (const t of g.slot.tiles) slotCount[t.type] = (slotCount[t.type]||0)+1;
          const clickCount = {};
          for (const t of clickable) clickCount[t.type] = (clickCount[t.type]||0)+1;
          let best = null, bestScore = -1;
          for (const t of clickable) {
            const sc = slotCount[t.type] || 0;
            let score = clickCount[t.type] || 0;
            if (sc >= 2) score += 1000; else if (sc === 1) score += 100;
            if (score > bestScore) { bestScore = score; best = t; }
          }
          const pr = r.pileRect(best);
          const rect = r.canvas.getBoundingClientRect();
          return { x: rect.left + pr.x + pr.w/2, y: rect.top + pr.y + pr.h/2, kind: 'pile', id: best.id };
        },
        state() { return window.__ddx.game.state; },
        tapTileByCenter(c) {
          const g = window.__ddx.game;
          if (c.kind === 'temp') return g.tapTempTile(c.id);
          return g.tapPileTile(c.id);
        },
      };
      true;
`;

async function main() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });

  // 0) 找到 Chrome
  const chromeBin = CHROME_CANDIDATES.find((p) => {
    if (p.startsWith('/')) return fs.existsSync(p);
    try {
      require('child_process').execSync('command -v ' + p, { stdio: 'ignore' });
      return true;
    } catch (e) {
      return false;
    }
  });
  if (!chromeBin) throw new Error('未找到 Chrome/Chromium');

  // 端口占用检查（避免连到残留的调试实例）
  try {
    await fetchJson('http://127.0.0.1:' + DEBUG_PORT + '/json/version');
    throw new Error('调试端口 ' + DEBUG_PORT + ' 已被占用，请先关闭残留的 headless Chrome');
  } catch (e) {
    if (/已被占用/.test(e.message)) throw e;
    // 连接失败 = 端口空闲，正常
  }

  // 1) 静态服务器
  const server = spawn(
    'python3',
    ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '-d', SRC],
    { stdio: 'ignore' }
  );
  await sleep(600);

  // 2) 无头 Chrome
  const profileDir = fs.mkdtempSync('/tmp/ddx-e2e-');
  const chrome = spawn(chromeBin, [
    '--headless=new',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-dev-shm-usage',
    '--remote-debugging-port=' + DEBUG_PORT,
    '--user-data-dir=' + profileDir,
    '--window-size=390,844',
    'about:blank',
  ]);
  let chromeExited = null;
  chrome.on('exit', (code) => (chromeExited = code));

  const cleanup = () => {
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
  };

  let cdp = null;
  try {
    await waitForDebugger(20000);
    // 新建页面目标
    let target;
    try {
      target = await fetchJson('http://127.0.0.1:' + DEBUG_PORT + '/json/new?url=about:blank', 'PUT');
    } catch (e) {
      target = await fetchJson('http://127.0.0.1:' + DEBUG_PORT + '/json/new?url=about:blank', 'GET');
    }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    cdp = new Cdp(ws);

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    // 模拟 390×844 移动端竖屏（iPhone 14 尺寸，DPR 2）
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
    });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });

    await cdp.send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/' });

    // 等待游戏就绪
    const t0 = Date.now();
    let ready = false;
    while (Date.now() - t0 < 15000) {
      ready = await cdp.eval('window.__ready === true').catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    check('页面加载并初始化（window.__ready）', ready === true);
    if (!ready) throw new Error('游戏未就绪，终止 E2E');

    // 注入 E2E 辅助函数（页面内策略 + 坐标换算）
    await cdp.eval(E2E_HELPERS);

    // ---------------- S1 主界面 ----------------
    console.log('\n[E2E 主界面]');
    const menuInfo = await cdp.eval(`({
      menuVisible: !document.getElementById('screen-menu').hidden,
      title: document.querySelector('.title').textContent,
      levelButtons: document.querySelectorAll('.level-btn').length,
      locked: document.querySelectorAll('.level-btn.locked').length,
      progress: document.getElementById('menu-progress').textContent,
    })`);
    check('主界面可见、标题正确', menuInfo.menuVisible && menuInfo.title === '叠叠消');
    check('关卡列表 10 关', menuInfo.levelButtons === 10, JSON.stringify(menuInfo));
    check('初始仅第 1 关解锁（9 关置灰）', menuInfo.locked === 9);
    check('进度文案存在', /已解锁 1 \/ 10/.test(menuInfo.progress), menuInfo.progress);
    await cdp.screenshot(path.join(SHOT_DIR, '01-menu.png'));

    // ---------------- 进入第 1 关 ----------------
    console.log('\n[E2E 第 1 关：真实触摸点牌 → 胜利]');
    await cdp.eval('document.querySelectorAll(".level-btn")[0].click()');
    await sleep(200);
    let st = await cdp.eval('window.__e2e.state()');
    check('进入对局：状态 playing、24 张牌', st.status === 'playing' && st.pileCount === 24, JSON.stringify(st));
    check('道具次数按配置发放', st.items.undo === 1 && st.items.hint === 2 && st.items.out === 0);

    // 真实触摸事件点牌直到胜利（策略在页面内计算，坐标经 canvas rect 换算）
    let taps = 0;
    let lastCenter = null;
    while (taps < 60) {
      const center = await cdp.eval('window.__e2e.bestTileCenter()');
      if (!center) break;
      lastCenter = center;
      await cdp.touch(center.x, center.y);
      taps++;
      st = await cdp.eval('window.__e2e.state()');
      if (st.status !== 'playing') break;
      await sleep(12);
    }
    check('触摸点牌驱动对局（发生真实消除）', taps >= 24 && st.pileCount === 0, 'taps=' + taps);
    check('胜利结算：status=won、3 星', st.status === 'won' && st.starsEarned === 3, JSON.stringify(st));
    await sleep(800); // 结算弹窗有 550ms 延迟
    const resultVisible = await cdp.eval(`({
      visible: !document.getElementById('overlay-result').hidden,
      title: document.getElementById('result-title').textContent,
      starsOn: document.querySelectorAll('#result-stars .star.on').length,
    })`);
    check('胜利弹窗显示、3 星', resultVisible.visible && resultVisible.starsOn === 3, JSON.stringify(resultVisible));
    await cdp.screenshot(path.join(SHOT_DIR, '02-win.png'));

    // ---------------- localStorage 持久化 ----------------
    console.log('\n[E2E 持久化：刷新不丢]');
    const save1 = await cdp.eval(`JSON.parse(localStorage.getItem('ddx_save_v1'))`);
    check('胜利写入存档：解锁第 2 关、第 1 关 3 星', save1.unlocked === 2 && save1.best['1'] === 3, JSON.stringify(save1));

    await cdp.send('Page.reload', { ignoreCache: true });
    const t1 = Date.now();
    let ready2 = false;
    while (Date.now() - t1 < 15000) {
      ready2 = await cdp.eval('window.__ready === true').catch(() => false);
      if (ready2) break;
      await sleep(150);
    }
    if (ready2) await cdp.eval(E2E_HELPERS); // 刷新后重新注入辅助函数
    const menuAfter = await cdp.eval(`({
      locked: document.querySelectorAll('.level-btn.locked').length,
      firstStars: document.querySelectorAll('.level-btn')[0].querySelectorAll('.lv-stars')[0].textContent,
      secondLocked: document.querySelectorAll('.level-btn')[1].classList.contains('locked'),
    })`);
    check('刷新后进度保留：第 2 关解锁、第 1 关显示 ★★★', ready2 && !menuAfter.secondLocked && menuAfter.firstStars.trim() === '★★★', JSON.stringify(menuAfter));

    // ---------------- 失败流程 ----------------
    console.log('\n[E2E 失败结算]');
    await cdp.eval('window.__ddx.ui.startLevel(1)');
    await sleep(150);
    // 点 7 种不同类型各 1 张 → 满槽无消
    const loseInfo = await cdp.eval(`(() => {
      const g = window.__ddx.game;
      const seen = new Set();
      let picked = 0;
      for (const t of g.clickableTiles()) {
        if (seen.has(t.type)) continue;
        seen.add(t.type);
        g.tapPileTile(t.id);
        if (++picked === 7) break;
      }
      return { status: g.status, slotLen: g.slot.tiles.length };
    })()`);
    check('满槽无消 → 失败', loseInfo.status === 'lost' && loseInfo.slotLen === 7, JSON.stringify(loseInfo));
    await sleep(800);
    const loseUi = await cdp.eval(`({
      visible: !document.getElementById('overlay-result').hidden,
      title: document.getElementById('result-title').textContent,
      primary: document.getElementById('btn-result-primary').textContent,
    })`);
    check('失败弹窗：重试按钮', loseUi.visible && loseUi.primary === '重试', JSON.stringify(loseUi));
    await cdp.screenshot(path.join(SHOT_DIR, '03-lose.png'));

    // 重试 → 重新开局
    await cdp.eval(`document.getElementById('btn-result-primary').click()`);
    await sleep(150);
    st = await cdp.eval('window.__e2e.state()');
    check('重试后重新开局', st.status === 'playing' && st.pileCount === 24);

    // ---------------- 道具：提示 / 撤销 / 洗牌 ----------------
    console.log('\n[E2E 道具：提示/撤销/洗牌（第 2 关）]');
    await cdp.eval('window.__ddx.ui.startLevel(2)');
    await sleep(150);
    // 提示
    await cdp.eval(`document.querySelector('.item-btn[data-item="hint"]').click()`);
    const hintState = await cdp.eval('window.__e2e.state()');
    check('提示：高亮可点牌、次数 2→1', hintState.hintTileId !== null && hintState.items.hint === 1, JSON.stringify(hintState));
    // 撤销：先点一张（未消除），再撤销
    const undoBefore = await cdp.eval('window.__e2e.state()');
    await cdp.eval(`(() => { const c = window.__ddx.game.clickableTiles()[0]; window.__undoTargetId = c.id; window.__ddx.game.tapPileTile(c.id); })()`);
    await cdp.eval(`document.querySelector('.item-btn[data-item="undo"]').click()`);
    const undoAfter = await cdp.eval(`({
      state: window.__e2e.state(),
      tileBack: window.__ddx.game.tileById(window.__undoTargetId).state,
      undoBtnDisabled: document.querySelector('.item-btn[data-item="undo"]').disabled,
    })`);
    check(
      '撤销：牌回牌堆、次数 1→0、按钮置灰',
      undoAfter.tileBack === 'pile' &&
        undoAfter.state.pileCount === undoBefore.pileCount &&
        undoAfter.state.items.undo === 0 &&
        undoAfter.undoBtnDisabled === true,
      JSON.stringify(undoAfter)
    );
    // 洗牌：前后各类型总数不变
    const shuffleInfo = await cdp.eval(`(() => {
      const g = window.__ddx.game;
      const before = {};
      g.pileTiles().forEach((t) => before[t.type] = (before[t.type]||0)+1);
      const posBefore = g.pileTiles().map((t) => t.id + ':' + t.x + ',' + t.y).sort().join('|');
      document.querySelector('.item-btn[data-item="shuffle"]').click();
      const after = {};
      g.pileTiles().forEach((t) => after[t.type] = (after[t.type]||0)+1);
      const posAfter = g.pileTiles().map((t) => t.id + ':' + t.x + ',' + t.y).sort().join('|');
      return { same: JSON.stringify(before) === JSON.stringify(after), posSame: posBefore === posAfter, left: g.items.shuffle };
    })()`);
    check('洗牌：类型总数不变、位置不变、次数 1→0', shuffleInfo.same && shuffleInfo.posSame && shuffleInfo.left === 0, JSON.stringify(shuffleInfo));

    // ---------------- 道具：移出（第 4 关） ----------------
    console.log('\n[E2E 道具：移出（第 4 关）]');
    await cdp.eval(`(() => { const s = window.__ddx.storage.load(); s.unlocked = 10; window.__ddx.storage.save(s); })()`);
    await cdp.eval('window.__ddx.ui.startLevel(4)');
    await sleep(150);
    const outInfo = await cdp.eval(`(() => {
      const g = window.__ddx.game;
      for (let i = 0; i < 3; i++) g.tapPileTile(g.clickableTiles()[0].id);
      const front3 = g.slot.tiles.slice(0, 3).map((t) => t.id);
      document.querySelector('.item-btn[data-item="out"]').click();
      return {
        temp: g.temp.map((t) => t.id),
        front3,
        slotLen: g.slot.tiles.length,
        outLeft: g.items.out,
        outBtnDisabled: document.querySelector('.item-btn[data-item="out"]').disabled,
      };
    })()`);
    check(
      '移出：槽前 3 张 → 临时区、次数扣减、按钮置灰',
      JSON.stringify(outInfo.temp) === JSON.stringify(outInfo.front3) &&
        outInfo.slotLen === 0 &&
        outInfo.outLeft === 0 &&
        outInfo.outBtnDisabled === true,
      JSON.stringify(outInfo)
    );
    // 点临时区的牌移回卡槽（真实触摸）
    const tempCenter = await cdp.eval(`(() => {
      const g = window.__ddx.game, r = window.__ddx.renderer;
      const tr = r.tempCellRect(0);
      const rect = r.canvas.getBoundingClientRect();
      return { x: rect.left + tr.x + tr.w/2, y: rect.top + tr.y + tr.h/2 };
    })()`);
    await cdp.touch(tempCenter.x, tempCenter.y);
    const backInfo = await cdp.eval(`({ tempLen: window.__ddx.game.temp.length, slotLen: window.__ddx.game.slot.tiles.length })`);
    check('临时区的牌可触摸移回卡槽', backInfo.tempLen === 2 && backInfo.slotLen === 1, JSON.stringify(backInfo));
    await cdp.screenshot(path.join(SHOT_DIR, '04-gameplay-l4.png'));

    // ---------------- 连续快速点击 ----------------
    console.log('\n[E2E 连续快速点击]');
    await cdp.eval('window.__ddx.ui.startLevel(5)');
    await sleep(150);
    const errCountBefore = cdp.pageErrors.length;
    for (let i = 0; i < 18; i++) {
      const c = await cdp.eval('window.__e2e.bestTileCenter()');
      if (!c) break;
      await cdp.touch(c.x, c.y); // 不等待，连续快速点
    }
    await sleep(300);
    const fastInfo = await cdp.eval(`(() => {
      const g = window.__ddx.game;
      const gone = g.tiles.filter((t) => t.state === 'gone').length;
      return {
        conserve: g.pileCount + g.slot.tiles.length + g.temp.length + gone === g.tiles.length,
        status: g.status,
      };
    })()`);
    check('连续快速点击：状态守恒、无异常', fastInfo.conserve && cdp.pageErrors.length === errCountBefore, JSON.stringify(fastInfo));

    // ---------------- 退出确认 ----------------
    console.log('\n[E2E 退出确认]');
    await cdp.eval(`document.getElementById('btn-exit').click()`);
    const confirmVisible = await cdp.eval(`!document.getElementById('overlay-confirm').hidden`);
    check('退出按钮弹确认框', confirmVisible === true);
    await cdp.eval(`document.getElementById('btn-confirm-no').click()`);
    const stillGame = await cdp.eval(`!document.getElementById('screen-game').hidden`);
    check('取消后留在对局', stillGame === true);
    await cdp.eval(`document.getElementById('btn-exit').click()`);
    await cdp.eval(`document.getElementById('btn-confirm-yes').click()`);
    await sleep(100);
    const backMenu = await cdp.eval(`!document.getElementById('screen-menu').hidden && window.__ddx.game.status === 'idle'`);
    check('确认后回主界面、对局复位', backMenu === true);

    // ---------------- 页面错误 ----------------
    console.log('\n[E2E 运行时错误]');
    check('无页面 JS 错误', cdp.pageErrors.length === 0, cdp.pageErrors.slice(0, 3).join(' | '));
  } catch (e) {
    results.fail++;
    results.failures.push('EXCEPTION: ' + e.message);
    console.error('\nE2E 异常：', e);
    if (cdp) {
      try {
        await cdp.screenshot(path.join(SHOT_DIR, 'error.png'));
      } catch (e2) {}
    }
  } finally {
    if (cdp) cdp.close();
    cleanup();
  }

  console.log('\n========================================');
  console.log('E2E 通过 ' + results.pass + ' / ' + (results.pass + results.fail));
  if (results.failures.length) {
    console.log('失败项：\n - ' + results.failures.join('\n - '));
    process.exit(1);
  }
  console.log('E2E 全部通过 ✓（截图在 tests/e2e/shots/）');
  process.exit(0);
}

main().catch((e) => {
  console.error('E2E  fatal:', e);
  process.exit(1);
});