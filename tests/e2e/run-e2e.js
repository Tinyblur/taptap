/**
 * tests/e2e/run-e2e.js — 无头浏览器端到端自测（Chrome DevTools Protocol，零依赖）。
 *
 * 运行：node tests/e2e/run-e2e.js
 * 前置：本机 Chrome + python3。静态根 = 仓库根，入口 /src/（资产相对路径 ../assets/）。
 *
 * 覆盖 GDD 第 7 节验收标准 + ued-spec 检查点的真实浏览器流程：
 *   主界面（含启动页合规落位：12+ 适龄标识 / 健康游戏忠告 compliance.md 4.1/4.3；
 *   隐私政策入口与弹层逐字文案 compliance.md §3.1/5.2-G3；
 *   底部栏自绘「TapTap」标识移除校验 compliance.md 清单第 15 项）
 *   → 真实触摸点牌 → 胜利结算（星级）→ 进度写 localStorage（ddx_progress/ddx_stars）
 *   → 刷新页面进度保留 → 失败结算 → 道具（提示/撤销/洗牌/移出）→ 挽救 → 暂停/规则弹窗
 *   → 退出确认 → 连续快速点击
 *   → item 23 结算用时（胜利面板渲染「用时 Xs」非 0 且与对局时长量级相符；失败路径引擎
 *     getElapsedMs() 结算冻结为真实值；失败面板按 ued-spec §3.3 失败态表不含用时元素）
 *   → ued-spec v1.4 §11.1 S1 布局三档复验（375×667/390×844/428×926：start_bg 恒 1:1 落位、
 *     卖点/按钮间距保证、高屏弹性分配 shift、底部色带无缝、跨档牌匾恒定；每日卡 40,848+shift,
 *     670×136、icon_daily 88×88、选关标题/进度行合并、圆钮 76、怎么玩入底部栏左侧）。
 *   → v1.1 R-101 每日挑战（test-plan §8.1 D-02~D-14、U1-01/02/12 相关项）：入口卡片三态/
 *     确定性/打卡状态机（连续/同日最高星/失败不打卡）/跨日结算归属与入口刷新（返回 S1、
 *     visibilitychange+pageshow）/每日结算变体（胜 620×820 表2、败 620×840 顶部小标签）/
 *     存档损坏降级/全程无外网请求。
 *   → 端口可用环境变量 DDX_E2E_PORT / DDX_E2E_DEBUG_PORT 覆盖（多 worker 并行时避免占用冲突）。
 */
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
// 端口可用环境变量覆盖（多 worker 并行跑 E2E 时避免端口占用冲突；默认 8123/9333 不变）
const PORT = Number(process.env.DDX_E2E_PORT) || 8123;
const DEBUG_PORT = Number(process.env.DDX_E2E_DEBUG_PORT) || 9333;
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

/** 从 docs/compliance.md §3.1 提取隐私政策逐字文案（去 markdown 引用符/加粗标记，与游戏内文案同源比对） */
function privacyPolicyFromDocs() {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'compliance.md'), 'utf8');
  const m = doc.match(/### 3\.1[^\n]*\n([\s\S]*?)\n### 3\.2/);
  if (!m) throw new Error('docs/compliance.md 未找到 §3.1 隐私政策条款');
  const lines = [];
  for (let ln of m[1].split('\n')) {
    ln = ln.replace(/^>\s?/, '').replace(/\*\*/g, '').trim();
    if (ln) lines.push(ln);
  }
  return lines;
}

// ---------------------------------------------------------------- CDP

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.pageErrors = [];
    this.requests = []; // Network.requestWillBeSent URL 记录（R-101 D-14 无外网请求断言）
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
          this.pageErrors.push(d.exception ? d.exception.description || d.text : d.text);
        }
        if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
          this.pageErrors.push(msg.params.entry.text);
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
  /** 通过页面钩子取客户端坐标后真实触摸 */
  async touchAt(kind, arg) {
    const pos = await this.eval(`window.__ddx.scenes.clientPos(${JSON.stringify(kind)}, ${JSON.stringify(arg)})`);
    if (!pos) throw new Error('clientPos 未找到: ' + kind + ' ' + arg);
    await this.touch(pos.x, pos.y);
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

// 页面内策略钩子（会玩的一步 + 状态查询），刷新后需重新注入
const INJECT_HELPERS = `
  window.__e2e = {
    bestTileId() {
      const g = window.__ddx.game;
      const slotCount = {};
      for (const t of g.slot.tiles) slotCount[t.type] = (slotCount[t.type]||0)+1;
      const clickable = g.clickableTiles();
      if (!clickable.length) {
        if (g.temp.length) return g.temp[0].id;
        return null;
      }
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
    // R-101 每日挑战：生成器贪心通关模拟的页内移植（与 core/generator.js simulateOnce 同规则），
    // 返回一条可通关的出牌序列（tile id，按序真实触摸即可复现通关）。确定性贪心单策略在
    // 96 张高遮挡局可能死局，故按多个 tie-break 种子模拟，取首个可通关序列。
    dailyWinMoves(maxSeeds) {
      const D = window.DDX;
      const tiles = window.__ddx.game.tiles;
      const Occ = D.Occlusion;
      function simMoves(tiles, rng) {
        const n = tiles.length;
        const covers = new Array(n);
        for (let i = 0; i < n; i++) covers[i] = [];
        const coveredCount = new Int32Array(n);
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            if (i === j) continue;
            if (tiles[i].layer > tiles[j].layer && Occ.rectsIntersect(tiles[i], tiles[j])) {
              covers[i].push(j);
              coveredCount[j]++;
            }
          }
        }
        const inPlay = new Uint8Array(n).fill(1);
        const clickableCount = Object.create(null);
        for (let i = 0; i < n; i++) {
          if (coveredCount[i] === 0) {
            const t = tiles[i].type;
            clickableCount[t] = (clickableCount[t] || 0) + 1;
          }
        }
        const slotCount = Object.create(null);
        let slotTotal = 0;
        let remaining = n;
        const moves = [];
        while (remaining > 0) {
          let bestScore = -1;
          let bestTies = [];
          for (let i = 0; i < n; i++) {
            if (!inPlay[i] || coveredCount[i] !== 0) continue;
            const type = tiles[i].type;
            const sc = slotCount[type] || 0;
            let score = clickableCount[type] || 0;
            if (sc >= 2) score += 1000;
            else if (sc === 1) score += 100;
            if (score > bestScore) { bestScore = score; bestTies = [i]; }
            else if (score === bestScore) bestTies.push(i);
          }
          if (bestTies.length === 0) return null;
          const pick = bestTies.length === 1 ? bestTies[0] : rng.pick(bestTies);
          const type = tiles[pick].type;
          inPlay[pick] = 0;
          remaining--;
          moves.push(tiles[pick].id);
          clickableCount[type] = (clickableCount[type] || 1) - 1;
          for (const j of covers[pick]) {
            coveredCount[j]--;
            if (coveredCount[j] === 0) {
              const tj = tiles[j].type;
              clickableCount[tj] = (clickableCount[tj] || 0) + 1;
            }
          }
          slotCount[type] = (slotCount[type] || 0) + 1;
          slotTotal++;
          if (slotCount[type] >= 3) { slotCount[type] = 0; slotTotal -= 3; }
          if (slotTotal >= 7) return null;
        }
        return moves;
      }
      for (let s = 1; s <= (maxSeeds || 8); s++) {
        const moves = simMoves(tiles, D.Rng.makeRng(s * 7919 + 17));
        if (moves) return { won: true, seed: s, moves: moves };
      }
      return { won: false };
    },
  };
  true;
`;

// item 23：E2E 侧文本记录补丁——patch fillText 记录所有绘制字符串，用于断言结算面板
// 渲染出的「用时 Xs」（不改 src；刷新页面后补丁丢失，需重新注入）。
// v1.4 增补：__fillTextsXY 同步记录绘制坐标（逻辑像素），用于每日结算变体/版式定位断言。
const TEXT_RECORDER = `(() => {
  const proto = CanvasRenderingContext2D.prototype;
  if (!proto.__ddxFillTextPatched) {
    proto.__ddxFillTextPatched = true;
    const orig = proto.fillText;
    proto.fillText = function (s) {
      try {
        window.__fillTexts.push(String(s));
        window.__fillTextsXY.push({ s: String(s), x: arguments[1], y: arguments[2] });
      } catch (e) {}
      return orig.apply(this, arguments);
    };
  }
  window.__fillTexts = window.__fillTexts || [];
  window.__fillTexts.length = 0; // 清零重新记录
  window.__fillTextsXY = window.__fillTextsXY || [];
  window.__fillTextsXY.length = 0;
  return true;
})()`;

// R-101 每日挑战 E2E 页内助手：强制满槽失败 / Date.now 平移（通关走 INJECT_HELPERS.dailyWinMoves 模拟-回放）。
const DAILY_FORCE_LOSE = `(() => {
  const g = window.__ddx.game;
  const slotCount = {};
  let guard = 0;
  while (g.status === 'playing' && guard++ < 300) {
    const clickable = g.clickableTiles();
    if (!clickable.length) break;
    // 只挑槽内计数 <2 的牌：7 张塞满且无 3 可消 → 失败
    const target = clickable.find((t) => (slotCount[t.type] || 0) < 2);
    if (!target) break;
    slotCount[target.type] = (slotCount[target.type] || 0) + 1;
    g.tapPileTile(target.id);
  }
  return { status: g.status, slotLen: g.slot.tiles.length };
})()`;

const DATE_SHIFT_SET = `(shiftMs) => {
  if (!window.__ddxDateOrig) window.__ddxDateOrig = Date.now;
  Date.now = () => window.__ddxDateOrig() + (shiftMs || 0);
  return true;
}`;

// R-103 E2E 页内助手：普通关强制满槽失败（slotCount 以当前槽内牌初始化，兼容已有残留牌/已消除牌），
// 并返回失败瞬间的引擎进度（getProgress）与冻结用时，供失败面板数值断言。
const NORMAL_FORCE_LOSE = `(() => {
  const g = window.__ddx.game;
  const slotCount = {};
  for (const t of g.slot.tiles) slotCount[t.type] = (slotCount[t.type] || 0) + 1;
  let guard = 0;
  while (g.status === 'playing' && guard++ < 300) {
    const clickable = g.clickableTiles();
    if (!clickable.length) break;
    const target = clickable.find((t) => (slotCount[t.type] || 0) < 2);
    if (!target) break;
    slotCount[target.type] = (slotCount[target.type] || 0) + 1;
    g.tapPileTile(target.id);
  }
  return {
    status: g.status,
    slotLen: g.slot.tiles.length,
    progress: g.getProgress(),
    elapsedMs: g.getElapsedMs(),
  };
})()`;

// ---------------- S1 布局扫描表达式（ued-spec v1.3 §3.1；主流程与三档复验复用） ----------------

/** 启动页 LOGO 牌匾像素扫描：v1.3 恒定 1:1 落位（背景宽适配+顶部锚定，rect 140,400 470×170，
 * 不再计算 cover 变换）。返回牌匾尺寸与 fill/stroke bbox（牌匾内相对逻辑像素，3×3 腐蚀去噪）。
 * 容差说明：牌匾边框/内框为半透明橙混色（与纯 #FF9F43 差 ≥59），三角图案橙 (255,165,2)
 * 差 71、星金 (255,201,60) 差 49，均不会被 40/60 容差误报；装饰卡与星在牌匾 x 范围之外。
 * 牌匾圆角处重采样可能产生个别越界混色像素（实测与 #FF9F43 差 38~40），用 3×3 邻域
 * 腐蚀（≥3 邻域才计入）剔除孤立噪点，不影响稠密文字区 bbox。 */
const LOGO_PLAQUE_SCAN = `(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const L = window.__ddx.scenes._internals.getLayout();
  const k = L.scale * Math.min(window.devicePixelRatio || 1, 3);
  // ued-spec v1.3 §3.1：宽适配 + 顶部锚定恒 1:1，牌匾落位固定（所有竖屏比例一致）
  const plx = 140, ply = 400, plw = 470, plh = 170;
  const x0 = Math.max(0, Math.floor((plx + L.offX) * k));
  const y0 = Math.max(0, Math.floor((ply + L.offY) * k));
  const x1 = Math.min(canvas.width, Math.ceil((plx + plw + L.offX) * k));
  const y1 = Math.min(canvas.height, Math.ceil((ply + plh + L.offY) * k));
  if (x1 <= x0 || y1 <= y0) return null;
  const d = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
  const sw = x1 - x0, sh = y1 - y0;
  const fillMask = new Uint8Array(sw * sh);
  const strokeMask = new Uint8Array(sw * sh);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const r = d[i], g = d[i+1], b = d[i+2];
    if (Math.abs(r-255) + Math.abs(g-159) + Math.abs(b-67) <= 40) fillMask[p] = 1;
    else if (Math.abs(r-93) + Math.abs(g-64) + Math.abs(b-55) <= 60) strokeMask[p] = 1;
  }
  // 3×3 邻域腐蚀：孤立噪点（牌匾圆角重采样混色）剔除，稠密文字区保留
  function erode(mask) {
    const out = new Uint8Array(mask.length);
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const i = y * sw + x;
        if (!mask[i]) continue;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = x + dx, ny = y + dy;
            if (nx >= 0 && nx < sw && ny >= 0 && ny < sh && mask[ny * sw + nx]) n++;
          }
        }
        if (n >= 3) out[i] = 1;
      }
    }
    return out;
  }
  function bboxOf(mask) {
    let n = 0, minX = 1e9, minY = 1e9, maxX = -1, maxY = -1;
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        if (!mask[y * sw + x]) continue;
        n++;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
    return { n, minX, minY, maxX, maxY };
  }
  const f = bboxOf(erode(fillMask));
  const st = bboxOf(erode(strokeMask));
  const toS = (v) => v / k; // 设备像素 → 牌匾内相对逻辑像素
  return {
    plaqueW: plw, plaqueH: plh,
    fill: { n: f.n, l: toS(f.minX), t: toS(f.minY), r: toS(f.maxX + 1), b: toS(f.maxY + 1) },
    stroke: { n: st.n, l: toS(st.minX), t: toS(st.minY), r: toS(st.maxX + 1), b: toS(st.maxY + 1) },
  };
})()`;

/** S1 间距扫描（v1.3 §3.1）：卖点行 1 墨迹顶、开始按钮顶（均以牌匾底缘 570 为基准）。
 * 卖点墨迹 = #8D6E63 像素（带 572–698：资产该带实测无同色干扰，软装饰为 (255,241,221) 系奶油色）；
 * 按钮 = btn_primary 橙系像素（带 575–840：资产该带实测 0 干扰，背景奶油 g>190 / 卖点深棕 r<235 /
 * 牌匾深棕 r<235 均不命中）。 */
const S1_GAP_SCAN = `(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const L = window.__ddx.scenes._internals.getLayout();
  const k = L.scale * Math.min(window.devicePixelRatio || 1, 3);
  const near = (r, g, b, R, G, B, tol) => Math.abs(r-R) <= tol && Math.abs(g-G) <= tol && Math.abs(b-B) <= tol;
  // 逻辑坐标带扫描 → 最上命中 y（逻辑）与命中数
  function scanTop(lx, ly, lw, lh, match) {
    const x0 = Math.max(0, Math.floor((lx + L.offX) * k));
    const y0 = Math.max(0, Math.floor((ly + L.offY) * k));
    const x1 = Math.min(canvas.width, Math.ceil((lx + lw + L.offX) * k));
    const y1 = Math.min(canvas.height, Math.ceil((ly + lh + L.offY) * k));
    if (x1 <= x0 || y1 <= y0) return { top: -1, n: 0 };
    const w = x1 - x0;
    const d = ctx.getImageData(x0, y0, w, y1 - y0).data;
    let top = -1, n = 0;
    for (let y = 0; y < y1 - y0; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = (row + x) * 4;
        if (match(d[i], d[i+1], d[i+2])) {
          n++;
          if (top < 0) top = y;
        }
      }
    }
    return { top: top < 0 ? -1 : (y0 + top) / k, n };
  }
  const PLAQUE_BOTTOM = 570; // 牌匾 rect 140,400 470×170 底缘（v1.3 1:1 恒定）
  const sell = scanTop(0, 572, 750, 126, (r, g, b) => near(r, g, b, 141, 110, 99, 46));
  const btn = scanTop(100, 575, 550, 265, (r, g, b) => r >= 235 && g >= 110 && g <= 190 && b <= 120);
  return {
    logicalH: L.logicalH,
    sellTop: sell.top, sellN: sell.n, sellGap: sell.top - PLAQUE_BOTTOM,
    btnTop: btn.top, btnN: btn.n, btnGap: btn.top - PLAQUE_BOTTOM,
  };
})()`;

/** 高屏底部色带无缝扫描（v1.3 §3.1 高屏适配；v1.4 §11.1 修订）：资产底边内 4px（1330）至
 * 底部栏上方 24px（避开底部栏 UI）整区应均匀 #FFF6E9——资产底边实测均匀 #FFF6E9 且
 * y1200–1334 无装饰，y>1334 露底色，衔接无缝。v1.4 起「怎么玩」移入底部栏（不再落在扫描带），
 * 选关块（圆钮+星）随 shift 下移落入带内，按选关块列区（x 127..623、圆钮行区 +42/+62 余量）排除。 */
const SEAMLESS_SCAN = `(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const L = window.__ddx.scenes._internals.getLayout();
  const k = L.scale * Math.min(window.devicePixelRatio || 1, 3);
  const bottomY = L.logicalH - L.safeBottomL - 76;
  const yTop = 1330, yBot = Math.max(yTop + 2, bottomY - 24);
  // 选关块排除区（v1.4 §11.1：圆钮 x=175..575 ±38 + 星 cy+58；随 shift 下移）
  const shift = L.portrait ? Math.max(0, (L.logicalH - 1334) / 2) : 0;
  const exL = 127, exR = 623;
  const exT = 1080 + shift - 42, exB = 1182 + shift + 62;
  const x0 = Math.max(0, Math.floor((0 + L.offX) * k));
  const y0 = Math.max(0, Math.floor((yTop + L.offY) * k));
  const x1 = Math.min(canvas.width, Math.ceil((750 + L.offX) * k));
  const y1 = Math.min(canvas.height, Math.ceil((yBot + L.offY) * k));
  if (x1 <= x0 || y1 <= y0) return { bad: -1, n: 0 };
  const d = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
  const w = x1 - x0;
  let bad = 0, n = 0;
  for (let y = 0; y < y1 - y0; y++) {
    const ly = (y0 + y) / k;
    for (let x = 0; x < w; x++) {
      const lx = (x0 + x) / k;
      if (lx >= exL && lx <= exR && ly >= exT && ly <= exB) continue;
      const i = (y * w + x) * 4;
      n++;
      if (Math.abs(d[i]-255) > 8 || Math.abs(d[i+1]-246) > 8 || Math.abs(d[i+2]-233) > 8) bad++;
    }
  }
  return { bad, n, yTop, yBot, bottomY };
})()`;

/** 高屏弹性分配校验（v1.4 §11.1）：clientPos 命中位（反算回逻辑坐标）应与绘制位一致——
 * 选关行 1 圆心 (175, 1080+shift)、行 2 (275, 1182+shift)、每日卡中心 (375, 916+shift)、
 * 「怎么玩」底部栏命中中心 (121, bottomY+32)；并校验 §11.1 间距保证：开始按钮底 820 →
 * 每日卡顶 848+shift ≥ 28；行2星底 1240+shift → 底部栏顶 ≥ 18（无安全区）。 */
const SHIFT_GEOM = `(() => {
  const canvas = document.getElementById('game');
  const rect = canvas.getBoundingClientRect();
  const L = window.__ddx.scenes._internals.getLayout();
  const toLogical = (p) => ({ x: (p.x - rect.left - L.offX) / L.scale, y: (p.y - rect.top - L.offY) / L.scale });
  const shift = L.portrait ? Math.max(0, (L.logicalH - 1334) / 2) : 0;
  const lvl1 = toLogical(window.__ddx.scenes.clientPos('level', 1));
  const lvl6 = toLogical(window.__ddx.scenes.clientPos('level', 6));
  const daily = toLogical(window.__ddx.scenes.clientPos('dailyEntry'));
  const rules = toLogical(window.__ddx.scenes.clientPos('rulesEntry'));
  const bottomY = L.logicalH - L.safeBottomL - 76;
  return {
    shift,
    lvl1: { x: lvl1.x, y: lvl1.y },
    lvl6: { x: lvl6.x, y: lvl6.y },
    daily: { x: daily.x, y: daily.y },
    rules: { x: rules.x, y: rules.y },
    bottomY,
    cardGap: 848 + shift - 820,
    levelBlockGap: bottomY - (1240 + shift),
  };
})()`;

// ---------------------------------------------------------------- 主流程

async function main() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });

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

  try {
    await fetchJson('http://127.0.0.1:' + DEBUG_PORT + '/json/version');
    throw new Error('调试端口 ' + DEBUG_PORT + ' 已被占用，请先关闭残留的 headless Chrome');
  } catch (e) {
    if (/已被占用/.test(e.message)) throw e;
  }

  // 端口占用检查（避免连到残留实例）
  try {
    const probe = await fetch('http://127.0.0.1:' + PORT + '/', { method: 'GET' });
    await probe.arrayBuffer();
    throw new Error('静态端口 ' + PORT + ' 已被占用，请先关闭残留的 http.server');
  } catch (e) {
    if (/已被占用/.test(e.message)) throw e;
  }

  // 静态服务器：仓库根（入口 /src/，资产 /assets/）
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '-d', ROOT], {
    stdio: 'ignore',
  });
  await sleep(600);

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
  chrome.on('exit', () => {});

  const cleanup = () => {
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
  };

  let cdp = null;
  try {
    await waitForDebugger(20000);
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
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
    });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });

    await cdp.send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/src/' });

    const t0 = Date.now();
    let ready = false;
    while (Date.now() - t0 < 20000) {
      ready = await cdp.eval('window.__ready === true').catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    check('页面加载并初始化（window.__ready）', ready === true);
    if (!ready) throw new Error('游戏未就绪，终止 E2E');

    // 页面内策略：会玩的一步（返回牌 id；pile 空时取临时区）
    await cdp.eval(INJECT_HELPERS);

    // ---------------- S1 主界面 ----------------
    console.log('\n[E2E 主界面]');
    let sceneState = await cdp.eval('window.__e2e.sceneState()');
    check('主界面可见', sceneState.screen === 'menu', JSON.stringify(sceneState));
    await sleep(300);
    await cdp.screenshot(path.join(SHOT_DIR, '01-menu.png'));

    // 启动页合规落位（compliance.md 4.1/4.3，整改 G1/G2）：12+ 标识 + 健康游戏忠告
    const compliance = await cdp.eval('window.__ddx.scenes.compliance');
    check('适龄标识为「12+」（法务定论，compliance.md 4.3）', !!compliance && compliance.ageRating === '12+', JSON.stringify(compliance));
    const ADVICE_41 = [
      '健康游戏忠告：',
      '抵制不良游戏，拒绝盗版游戏。',
      '注意自我保护，谨防受骗上当。',
      '适度游戏益脑，沉迷游戏伤身。',
      '合理安排时间，享受健康生活。',
    ];
    check(
      '健康游戏忠告文案与 compliance.md 4.1 逐字一致',
      !!compliance && JSON.stringify(compliance.healthAdvice) === JSON.stringify(ADVICE_41),
      JSON.stringify(compliance && compliance.healthAdvice)
    );
    const compliancePix = await cdp.eval(`(() => {
      const canvas = document.getElementById('game');
      const ctx = canvas.getContext('2d');
      const L = window.__ddx.scenes._internals.getLayout();
      const k = L.scale * Math.min(window.devicePixelRatio || 1, 3);
      const near = (r, g, b, R, G, B, tol) => Math.abs(r-R) <= tol && Math.abs(g-G) <= tol && Math.abs(b-B) <= tol;
      function scan(lx, ly, lw, lh, match) {
        const x0 = Math.max(0, Math.floor((lx + L.offX) * k));
        const y0 = Math.max(0, Math.floor((ly + L.offY) * k));
        const x1 = Math.min(canvas.width, Math.ceil((lx + lw + L.offX) * k));
        const y1 = Math.min(canvas.height, Math.ceil((ly + lh + L.offY) * k));
        if (x1 <= x0 || y1 <= y0) return -1;
        const d = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (match(d[i], d[i+1], d[i+2])) n++;
        return n;
      }
      return {
        // 右上角徽标区（逻辑 626,20 92×52）：白底 + 主色描边/文字
        badgeWhite: scan(626, 20, 92, 52, (r, g, b) => r > 240 && g > 235 && b > 228),
        badgeOrange: scan(626, 20, 92, 52, (r, g, b) => near(r, g, b, 255, 159, 67, 42)),
        // 忠告面板区（逻辑 115,210 520×158）：正文 #8D6E63 / 标题 #5D4037 文字像素
        adviceInk: scan(115, 210, 520, 158, (r, g, b) => near(r, g, b, 141, 110, 99, 46) || near(r, g, b, 93, 64, 55, 42)),
      };
    })()`);
    check(
      '启动页「12+」适龄标识已实际绘制（徽标区含白底与主色像素）',
      compliancePix.badgeWhite > 500 && compliancePix.badgeOrange > 100,
      JSON.stringify(compliancePix)
    );
    check(
      '启动页健康游戏忠告已实际绘制（面板区含文字像素）',
      compliancePix.adviceInk > 800,
      JSON.stringify(compliancePix)
    );

    // ---------------- 启动页 LOGO 牌匾适配（定名《消消星球》4 字，旧名 3 字；改名任务） ----------------
    // ued-spec v1.3 §3.1：start_bg「宽适配 + 顶部锚定」恒 1:1 绘制（bgS ≡ 1），牌匾不再随
    // 屏比放大下移——落位固定为逻辑 rect 140,400 470×170（中心 375,485），所有竖屏比例一致
    // （375×667/390×844/428×926 三档复验与跨档一致性断言见下方「S1 布局三档复验」节）。
    // 扫描表达式与容差说明见 LOGO_PLAQUE_SCAN。
    const logoPix = await cdp.eval(LOGO_PLAQUE_SCAN);
    check(
      '启动页 LOGO《消消星球》橙填充已绘制且完整落在牌匾内（4 字不溢出，边距 ≥6）',
      !!logoPix && logoPix.fill.n > 800 &&
        logoPix.fill.l >= 6 && logoPix.fill.r <= logoPix.plaqueW - 6 &&
        logoPix.fill.t >= 6 && logoPix.fill.b <= logoPix.plaqueH - 6,
      JSON.stringify(logoPix)
    );
    check(
      '启动页 LOGO 水平居中于牌匾（中心偏差 ≤6 逻辑像素）',
      !!logoPix && Math.abs((logoPix.fill.l + logoPix.fill.r) / 2 - logoPix.plaqueW / 2) <= 6,
      logoPix ? 'centerX=' + ((logoPix.fill.l + logoPix.fill.r) / 2).toFixed(1) + ' plaqueW/2=' + (logoPix.plaqueW / 2).toFixed(1) : 'null'
    );
    check(
      '启动页 LOGO 深棕描边完整（描边像素存在且包裹填充四边，±3 容差）',
      !!logoPix && logoPix.stroke.n > 400 &&
        logoPix.stroke.l <= logoPix.fill.l + 3 && logoPix.stroke.r >= logoPix.fill.r - 3 &&
        logoPix.stroke.t <= logoPix.fill.t + 3 && logoPix.stroke.b >= logoPix.fill.b - 3,
      logoPix ? JSON.stringify(logoPix.stroke) : 'null'
    );

    // ---------------- 底部栏左侧：v1.4 §11.1「怎么玩」移入（原 TapTap 标识位） ----------------
    // 法务终审建议（compliance.md 清单第 15 项）：自绘「TapTap」文字标识已移除；v1.4 起该位由
    // 「怎么玩」入口占用（? 圆图标 x=40..72 + 文字 x=80 左对齐 30 bold #8D6E63，命中 (32, bottomY−12, 178, 88)）。
    // 断言：① 主界面全部绘制文本均不含 TapTap 字样（无自绘平台标识）② 底部栏左侧实际绘制「怎么玩」墨迹。
    await cdp.eval(TEXT_RECORDER);
    await sleep(350);
    const bottomBarInfo = await cdp.eval(`(() => {
      const canvas = document.getElementById('game');
      const ctx = canvas.getContext('2d');
      const L = window.__ddx.scenes._internals.getLayout();
      const k = L.scale * Math.min(window.devicePixelRatio || 1, 3);
      const bottomY = L.logicalH - L.safeBottomL - 76;
      const x0 = Math.max(0, Math.floor((32 + L.offX) * k));
      const y0 = Math.max(0, Math.floor((bottomY + 8 + L.offY) * k));
      const x1 = Math.min(canvas.width, Math.ceil((210 + L.offX) * k));
      const y1 = Math.min(canvas.height, Math.ceil((bottomY + 56 + L.offY) * k));
      let ink = 0;
      if (x1 > x0 && y1 > y0) {
        const d = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
        for (let i = 0; i < d.length; i += 4) {
          // #8D6E63 文字/描边墨迹（与奶油底 #FFF6E9 区分）
          if (Math.abs(d[i]-141) <= 42 && Math.abs(d[i+1]-110) <= 42 && Math.abs(d[i+2]-99) <= 42) ink++;
        }
      }
      const tapTexts = window.__fillTexts.filter((t) => t.toLowerCase().indexOf('taptap') >= 0);
      return { ink, tapTexts, hasRules: window.__fillTexts.some((t) => t === '怎么玩') };
    })()`);
    check(
      '底部栏左侧为 v1.4「怎么玩」入口（无自绘 TapTap 平台文字；合规清单第 15 项）',
      bottomBarInfo.tapTexts.length === 0 && bottomBarInfo.hasRules && bottomBarInfo.ink > 300,
      JSON.stringify(bottomBarInfo)
    );
    // 音效开关命中区未受移除影响（图标位置/点击不变）：真实触摸 → 静音态翻转 → 再触还原
    const soundInfo = await cdp.eval(`(() => {
      const canvas = document.getElementById('game');
      const rect = canvas.getBoundingClientRect();
      const L = window.__ddx.scenes._internals.getLayout();
      const bottomY = L.logicalH - L.safeBottomL - 76;
      const toClient = (lx, ly) => ({ x: rect.left + L.offX + lx * L.scale, y: rect.top + L.offY + ly * L.scale });
      return { pos: toClient(L.W - 40 - 64 + 32, bottomY + 32), muted: window.__ddx.audio.isMuted() };
    })()`);
    await cdp.touch(soundInfo.pos.x, soundInfo.pos.y);
    await sleep(150);
    const mutedToggled = await cdp.eval('window.__ddx.audio.isMuted()');
    await cdp.touch(soundInfo.pos.x, soundInfo.pos.y);
    await sleep(150);
    const mutedRestored = await cdp.eval('window.__ddx.audio.isMuted()');
    check(
      '底部栏音效开关命中区完好（触摸翻转静音并还原）',
      mutedToggled !== soundInfo.muted && mutedRestored === soundInfo.muted,
      JSON.stringify({ before: soundInfo.muted, toggled: mutedToggled, restored: mutedRestored })
    );

    // ---------------- G3 隐私政策入口（compliance.md 5.2 裁定：启动页底部文字链接 + 页内弹层） ----------------
    const privacyDocs = privacyPolicyFromDocs();
    const privacyPage = await cdp.eval('window.__ddx.scenes.compliance.privacyPolicy');
    check(
      '隐私政策文案与 compliance.md §3.1 逐字一致',
      Array.isArray(privacyPage) && JSON.stringify(privacyPage) === JSON.stringify(privacyDocs),
      JSON.stringify(privacyPage)
    );
    await cdp.touchAt('privacyEntry');
    await sleep(300); // 弹层 pop 动画 200ms
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    check('启动页底部「隐私政策」链接打开弹层', sceneState.dialog === 'privacy', JSON.stringify(sceneState));
    const privacyGeom = await cdp.eval(`(() => {
      const L = window.__ddx.scenes._internals.getLayout();
      const lay = window.__ddx.scenes._internals.getPrivacyLayout();
      const px = (L.W - lay.panelW) / 2;
      const py = (L.logicalH - lay.h) / 2;
      return { logicalH: L.logicalH, panelW: lay.panelW, panelH: lay.h, px, py, bottom: py + lay.h, bodyH: lay.bodyH };
    })()`);
    check(
      '隐私弹层面板完整位于屏幕内（不裁切）',
      privacyGeom.px >= 0 && privacyGeom.py >= 0 && privacyGeom.bottom <= privacyGeom.logicalH,
      JSON.stringify(privacyGeom)
    );
    const privacyPix = await cdp.eval(`(() => {
      const canvas = document.getElementById('game');
      const ctx = canvas.getContext('2d');
      const L = window.__ddx.scenes._internals.getLayout();
      const lay = window.__ddx.scenes._internals.getPrivacyLayout();
      const k = L.scale * Math.min(window.devicePixelRatio || 1, 3);
      const px = (L.W - lay.panelW) / 2;
      const py = (L.logicalH - lay.h) / 2;
      // 面板内部（跳过标题行与底部按钮区）扫描正文 #5D4037 文字像素
      const x0 = Math.floor((px + 40) * k), y0 = Math.floor((py + lay.bodyTop) * k);
      const x1 = Math.ceil((px + lay.panelW - 40) * k), y1 = Math.ceil((py + lay.bodyTop + lay.bodyH) * k);
      const d = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i+1], b = d[i+2];
        if (Math.abs(r-93) <= 42 && Math.abs(g-64) <= 42 && Math.abs(b-55) <= 42) n++;
      }
      return { ink: n, area: (x1-x0)*(y1-y0) };
    })()`);
    check('隐私弹层 §3.1 条款已实际绘制（正文区含文字像素）', privacyPix.ink > 2000, JSON.stringify(privacyPix));
    await cdp.touchAt('dialog', 'privacyCloseBtn');
    await sleep(200);
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    check('弹层「关闭」返回启动页', sceneState.dialog === null && sceneState.screen === 'menu', JSON.stringify(sceneState));

    // 规则弹窗
    await cdp.touchAt('rulesEntry');
    await sleep(250);
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    check('「怎么玩」打开规则弹窗', sceneState.dialog === 'rules', JSON.stringify(sceneState));
    await cdp.touchAt('dialog', 'rulesClose');
    await sleep(200);
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    check('规则弹窗可关闭', sceneState.dialog === null);

    // ---------------- 进入第 1 关（真实触摸关卡圆钮） ----------------
    console.log('\n[E2E 第 1 关：真实触摸点牌 → 胜利]');
    const winLevelWall0 = Date.now(); // item 23：对局墙钟基准（引擎计时自 startLevel 起）
    await cdp.touchAt('level', 1);
    await sleep(300);
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    let st = await cdp.eval('window.__e2e.state()');
    check('触摸关卡圆钮进入对局', sceneState.screen === 'game' && st.status === 'playing' && st.pileCount === 24, JSON.stringify(st));
    check('道具次数按配置发放', st.items.undo === 1 && st.items.hint === 2 && st.items.out === 0);
    // item 23：安装文本记录器；保证对局时长 ≥1s，使「用时」显示非 0 秒（断言前置）
    await cdp.eval(TEXT_RECORDER);
    await sleep(1100);

    // 真实触摸点牌直到胜利
    let taps = 0;
    while (taps < 80) {
      const id = await cdp.eval('window.__e2e.bestTileId()');
      if (id == null) break;
      await cdp.touchAt('tile', id);
      taps++;
      st = await cdp.eval('window.__e2e.state()');
      if (st.status !== 'playing') break;
      await sleep(10);
    }
    check('触摸点牌驱动对局（发生真实消除）', taps >= 24 && st.pileCount === 0, 'taps=' + taps);
    const winLevelWall1 = Date.now(); // 胜利检测时刻（结算用时已在此前冻结）
    check('胜利：status=won、3 星', st.status === 'won' && st.starsEarned === 3, JSON.stringify(st));
    // R-103·F-02（胜利路径）：引擎进度口径——通关后 X=Y、Z=0
    const winProg = await cdp.eval('window.__ddx.game.getProgress()');
    check(
      'R-103·F-02 胜利路径进度口径：已消除=总牌数、剩余 0',
      winProg.total === 24 && winProg.eliminated === 24 && winProg.remaining === 0,
      JSON.stringify(winProg)
    );
    await sleep(900); // 结算面板延迟 + 星星动画
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    check('胜利结算面板显示', sceneState.result && sceneState.result.win === true, JSON.stringify(sceneState));
    // item 23（UI 层验证）：胜利面板渲染的「用时 Xs」非 0 秒且与真实对局时长量级相符
    const winTimeTexts = await cdp.eval(`window.__fillTexts.filter((s) => /^用时 \\d+s$/.test(s))`);
    const winSecs = winTimeTexts.length ? parseInt(winTimeTexts[winTimeTexts.length - 1].replace(/\D/g, ''), 10) : -1;
    const winWallSecs = (winLevelWall1 - winLevelWall0) / 1000;
    check(
      'item23·胜利面板「用时」渲染非 0 秒且与对局时长量级相符',
      winSecs >= 1 && Math.abs(winSecs - winWallSecs) <= 2,
      'drawn=' + JSON.stringify(winTimeTexts.slice(-2)) + ' wall=' + winWallSecs.toFixed(2) + 's'
    );
    await cdp.screenshot(path.join(SHOT_DIR, '02-win.png'));

    // ---------------- localStorage 持久化（ued-spec §7 键名） ----------------
    console.log('\n[E2E 持久化：刷新不丢]');
    const save1 = await cdp.eval(`({
      progress: localStorage.getItem('ddx_progress'),
      stars: localStorage.getItem('ddx_stars'),
    })`);
    check('胜利写入 ddx_progress/ddx_stars', save1.progress === '2' && JSON.parse(save1.stars)['1'] === 3, JSON.stringify(save1));

    await cdp.send('Page.reload', { ignoreCache: true });
    const t1 = Date.now();
    let ready2 = false;
    while (Date.now() - t1 < 20000) {
      ready2 = await cdp.eval('window.__ready === true').catch(() => false);
      if (ready2) break;
      await sleep(150);
    }
    await cdp.eval(`
      window.__e2e = window.__e2e || {};
      true;
    `);
    const afterReload = await cdp.eval(`({
      ready: window.__ready === true,
      screen: window.__ddx.scenes.screen,
      progress: localStorage.getItem('ddx_progress'),
      stars: localStorage.getItem('ddx_stars'),
    })`);
    check(
      '刷新后进度保留（第 2 关解锁、第 1 关 3 星）',
      ready2 && afterReload.screen === 'menu' && afterReload.progress === '2' && JSON.parse(afterReload.stars)['1'] === 3,
      JSON.stringify(afterReload)
    );
    // 重新注入策略钩子（刷新后页面脚本重建）
    await cdp.eval(INJECT_HELPERS);

    // ---------------- 失败流程 + 挽救 ----------------
    console.log('\n[E2E 失败结算与挽救]');
    await cdp.eval('window.__ddx.scenes.startLevel(4)'); // 第 4 关：out=1, undo=1
    await cdp.eval(TEXT_RECORDER); // item 23：重挂文本记录器（页面刷新后补丁丢失）
    await sleep(250);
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
      return { status: g.status, slotLen: g.slot.tiles.length, rescue: g.rescueItem() };
    })()`);
    check('满槽无消 → 失败', loseInfo.status === 'lost' && loseInfo.slotLen === 7, JSON.stringify(loseInfo));
    check('失败时可选挽救道具（移出优先）', loseInfo.rescue && loseInfo.rescue.item === 'out', JSON.stringify(loseInfo.rescue));
    await sleep(900); // 碎裂 600ms + 面板
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    check('失败结算面板显示', sceneState.result && sceneState.result.win === false, JSON.stringify(sceneState));
    await cdp.screenshot(path.join(SHOT_DIR, '03-lose.png'));
    // item 23（方案 B）：失败路径引擎层验证——用时冻结为真实值（非 0 且不增长）。
    // ued-spec v1.4 §11.3 表3（R-103）：失败面板新增信息卡，行2「本局用时 mm:ss」
    // （失败瞬间停表，与结算 600ms 延迟无关）——旧「失败面板不含用时元素」口径已作废。
    const loseElapsed1 = await cdp.eval('window.__ddx.game.getElapsedMs()');
    await sleep(300);
    const loseElapsed2 = await cdp.eval('window.__ddx.game.getElapsedMs()');
    check(
      'item23·失败结算：引擎 getElapsedMs 冻结为真实值（非 0 且不增长）',
      loseElapsed1 >= 150 && loseElapsed2 === loseElapsed1,
      loseElapsed1 + ' → ' + loseElapsed2
    );
    const loseTimeTexts = await cdp.eval(`window.__fillTexts.filter((s) => /^本局用时 \\d{2}:\\d{2}$/.test(s))`);
    check(
      'R-103·失败面板信息卡行2「本局用时 mm:ss」（v1.4 §11.3 表3，失败瞬间停表）',
      loseTimeTexts.length > 0,
      JSON.stringify(loseTimeTexts.slice(-2))
    );

    // 挽救：真实触摸「用移出挽救」
    await cdp.touchAt('result', 'rescue');
    await sleep(400);
    const rescued = await cdp.eval('window.__e2e.state()');
    check('挽救后回到对局（移出执行、槽位腾出）', rescued.status === 'playing' && rescued.slotTypes.length === 4 && rescued.tempTypes.length === 3, JSON.stringify(rescued));

    // 重试按钮
    await cdp.eval(`(() => { const g = window.__ddx.game; const seen = new Set(); let picked = 0;
      for (const t of g.clickableTiles()) { if (seen.has(t.type)) continue; seen.add(t.type); g.tapPileTile(t.id); if (++picked === 7) break; } })()`);
    await sleep(900);
    await cdp.touchAt('result', 'retry');
    await sleep(300);
    st = await cdp.eval('window.__e2e.state()');
    check('「再来一次」重新开局', st.status === 'playing' && st.pileCount === 72, JSON.stringify(st));

    // ---------------- 道具：提示 / 撤销 / 洗牌 ----------------
    console.log('\n[E2E 道具：提示/撤销/洗牌（第 2 关）]');
    await cdp.eval('window.__ddx.scenes.startLevel(2)');
    await sleep(250);
    // 提示（真实触摸道具按钮）
    await cdp.touchAt('item', 'hint');
    await sleep(150);
    st = await cdp.eval('window.__e2e.state()');
    check('提示：高亮可点牌、次数 2→1', st.hintTileId !== null && st.items.hint === 1, JSON.stringify(st));
    // 撤销：先点一张（未消除），再真实触摸撤销按钮
    await cdp.eval(`(() => { const c = window.__ddx.game.clickableTiles()[0]; window.__undoTargetId = c.id; window.__ddx.game.tapPileTile(c.id); })()`);
    await cdp.touchAt('item', 'undo');
    await sleep(250);
    const undoAfter = await cdp.eval(`({
      state: window.__e2e.state(),
      tileBack: window.__ddx.game.tileById(window.__undoTargetId).state,
    })`);
    check(
      '撤销：牌回牌堆、次数 1→0',
      undoAfter.tileBack === 'pile' && undoAfter.state.items.undo === 0,
      JSON.stringify(undoAfter)
    );
    // 洗牌：前后各类型总数不变（经按钮触发，带翻面动画）
    const shuffleInfo = await cdp.eval(`(() => {
      const g = window.__ddx.game;
      const before = {};
      g.pileTiles().forEach((t) => before[t.type] = (before[t.type]||0)+1);
      const posBefore = g.pileTiles().map((t) => t.id + ':' + t.x + ',' + t.y).sort().join('|');
      return { before, posBefore };
    })()`);
    await cdp.touchAt('item', 'shuffle');
    await sleep(500);
    const shuffleAfter = await cdp.eval(`(() => {
      const g = window.__ddx.game;
      const after = {};
      g.pileTiles().forEach((t) => after[t.type] = (after[t.type]||0)+1);
      const posAfter = g.pileTiles().map((t) => t.id + ':' + t.x + ',' + t.y).sort().join('|');
      return { after, posAfter, left: g.items.shuffle };
    })()`);
    check(
      '洗牌：类型总数不变、位置不变、次数 1→0',
      JSON.stringify(shuffleAfter.after) === JSON.stringify(shuffleInfo.before) &&
        shuffleAfter.posAfter === shuffleInfo.posBefore &&
        shuffleAfter.left === 0,
      JSON.stringify(shuffleAfter)
    );

    // ---------------- 道具：移出（第 4 关） ----------------
    console.log('\n[E2E 道具：移出（第 4 关）]');
    await cdp.eval('window.__ddx.scenes.startLevel(4)');
    await sleep(250);
    const outInfo = await cdp.eval(`(() => {
      const g = window.__ddx.game;
      for (let i = 0; i < 3; i++) g.tapPileTile(g.clickableTiles()[0].id);
      const front3 = g.slot.tiles.slice(0, 3).map((t) => t.id);
      return { front3 };
    })()`);
    await cdp.touchAt('item', 'out');
    await sleep(500);
    const outAfter = await cdp.eval(`({ temp: window.__ddx.game.temp.map((t) => t.id), slotLen: window.__ddx.game.slot.tiles.length, outLeft: window.__ddx.game.items.out })`);
    check(
      '移出：槽前 3 张 → 临时区、次数扣减',
      JSON.stringify(outAfter.temp) === JSON.stringify(outInfo.front3) && outAfter.slotLen === 0 && outAfter.outLeft === 0,
      JSON.stringify(outAfter)
    );
    // 真实触摸临时区的牌 → 移回卡槽
    await cdp.touchAt('tile', outAfter.temp[0]);
    await sleep(300);
    const backInfo = await cdp.eval(`({ tempLen: window.__ddx.game.temp.length, slotLen: window.__ddx.game.slot.tiles.length })`);
    check('临时区的牌可触摸移回卡槽', backInfo.tempLen === 2 && backInfo.slotLen === 1, JSON.stringify(backInfo));
    await cdp.screenshot(path.join(SHOT_DIR, '04-gameplay-l4.png'));

    // ---------------- 暂停弹窗 ----------------
    console.log('\n[E2E 暂停]');
    await cdp.touchAt('topbar', 'pause');
    await sleep(250);
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    const pausedState = await cdp.eval('window.__e2e.state()');
    check('暂停弹窗打开、计时暂停', sceneState.dialog === 'pause' && pausedState.paused === true, JSON.stringify(sceneState));
    await cdp.touchAt('dialog', 'pauseResume');
    await sleep(200);
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    check('继续后关闭暂停弹窗', sceneState.dialog === null);

    // ---------------- 切后台自动暂停（QA P2 / test-plan E-02） ----------------
    // 取舍说明：CDP 无直接设置页面可见性的命令，这里覆写 document.visibilityState/hidden
    // getter 后派发真实 visibilitychange 事件来模拟切后台/回前台（覆盖本修复的事件接线与状态流）。
    console.log('\n[E2E 切后台自动暂停]');
    const simulateVisibility = async (state) => {
      await cdp.eval(`(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => '${state}' });
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${state === 'hidden'} });
        document.dispatchEvent(new Event('visibilitychange'));
      })()`);
    };
    await simulateVisibility('hidden');
    await sleep(250);
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    const hidState = await cdp.eval('window.__e2e.state()');
    check(
      '对局中 hidden → 自动暂停并弹暂停框',
      sceneState.dialog === 'pause' && hidState.paused === true,
      JSON.stringify(sceneState)
    );
    const eHidden1 = await cdp.eval('window.__ddx.game.getElapsedMs()');
    await sleep(350);
    const eHidden2 = await cdp.eval('window.__ddx.game.getElapsedMs()');
    check('后台期间计时停止（elapsed 不增长）', Math.abs(eHidden2 - eHidden1) < 5, eHidden1 + ' → ' + eHidden2);
    await simulateVisibility('visible');
    await sleep(250);
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    check('回前台不自动恢复（暂停弹窗保持）', sceneState.dialog === 'pause', JSON.stringify(sceneState));
    await cdp.touchAt('dialog', 'pauseResume');
    await sleep(200);
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    const resumedState = await cdp.eval('window.__e2e.state()');
    check('点「继续」恢复对局', sceneState.dialog === null && resumedState.paused === false, JSON.stringify(sceneState));
    const eResume1 = await cdp.eval('window.__ddx.game.getElapsedMs()');
    await sleep(250);
    const eResume2 = await cdp.eval('window.__ddx.game.getElapsedMs()');
    check('恢复后计时继续增长', eResume2 > eResume1 + 50, eResume1 + ' → ' + eResume2);

    // ---------------- 连续快速点击 ----------------
    console.log('\n[E2E 连续快速点击]');
    await cdp.eval('window.__ddx.scenes.startLevel(5)');
    await sleep(250);
    const errCountBefore = cdp.pageErrors.length;
    for (let i = 0; i < 18; i++) {
      const id = await cdp.eval('window.__e2e.bestTileId()');
      if (id == null) break;
      await cdp.touchAt('tile', id); // 不等待，连续快速点
    }
    await sleep(400);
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
    await cdp.touchAt('topbar', 'back');
    await sleep(250);
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    check('返回按钮弹放弃确认（并暂停）', sceneState.dialog === 'confirmQuit', JSON.stringify(sceneState));
    await cdp.touchAt('dialog', 'quitNo');
    await sleep(200);
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    check('「继续」后留在对局', sceneState.screen === 'game' && sceneState.dialog === null);
    await cdp.touchAt('topbar', 'back');
    await sleep(200);
    await cdp.touchAt('dialog', 'quitYes');
    await sleep(300);
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    check('「放弃」回主界面、对局复位', sceneState.screen === 'menu', JSON.stringify(sceneState));

    // ---------------- 对局外切后台不处理（主界面/结算无需暂停） ----------------
    console.log('\n[E2E 对局外切后台]');
    await simulateVisibility('hidden');
    await sleep(250);
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    check('主界面切后台：不暂停、不弹窗', sceneState.screen === 'menu' && sceneState.dialog === null, JSON.stringify(sceneState));
    await simulateVisibility('visible'); // 还原可见性覆写
    await sleep(150);

    // ---------------- R-101 每日挑战（v1.1）：入口/确定性/打卡/失败/跨日/无网络 ----------------
    console.log('\n[E2E 每日挑战 R-101]');
    const localBase = 'http://127.0.0.1:' + PORT + '/';
    const LOCAL_REQ = (u) => u.indexOf(localBase) === 0 || /^(data|blob):/.test(u);

    // D-14 无网络请求：开启 Network 监控 + 注入「昨日已打卡」存档后重载，捕获完整启动请求
    await cdp.send('Network.enable');
    const seeded = await cdp.eval(`(() => {
      const D = window.DDX.Daily;
      const today = D.dateKey();
      const y = D.addDays(today, -1);
      localStorage.setItem('ddx_daily', JSON.stringify({
        v: 1, lastDone: y, streak: 5, history: { [y]: { stars: 3, timeMs: 61000 } },
      }));
      return { today, y };
    })()`);
    await cdp.send('Page.reload', { ignoreCache: true });
    let readyD = false;
    const tD0 = Date.now();
    while (Date.now() - tD0 < 20000) {
      readyD = await cdp.eval('window.__ready === true').catch(() => false);
      if (readyD) break;
      await sleep(150);
    }
    await cdp.eval(INJECT_HELPERS);
    await cdp.eval(TEXT_RECORDER);
    check('每日挑战段：重载就绪', readyD === true);
    const bootReqs = cdp.requests.slice();
    cdp.requests.length = 0;
    check(
      'D-14 启动全部请求均为本地资源（无外网请求）',
      bootReqs.length > 5 && bootReqs.every(LOCAL_REQ),
      bootReqs.filter((u) => !LOCAL_REQ(u)).slice(0, 3).join(' | ')
    );

    // D-05/D-11 入口卡片：昨日已打卡 → 「连续 5 天 · 今日待打卡」；进度行保留
    await sleep(400);
    let menuTexts = await cdp.eval('window.__fillTexts');
    const mdSeeded = seeded.today.slice(5, 7) + '月' + seeded.today.slice(8, 10) + '日';
    check(
      'D-05/D-11 入口卡片：昨日已打卡未打卡今日 → 「连续 5 天 · 今日待打卡」',
      menuTexts.some((t) => t === '连续 5 天 · 今日待打卡') &&
        menuTexts.some((t) => t === '每日挑战 · ' + mdSeeded),
      JSON.stringify(menuTexts.filter((t) => t.indexOf('每日挑战') === 0 || t.indexOf('连续') === 0 || t.indexOf('待打卡') >= 0))
    );
    // v1.4 §11.1：进度行并入选关标题行右端「已解锁 X/10 · ★ Y/30」
    check(
      'v1.4 进度行并入标题行（「已解锁 X/10 · ★ Y/30」）',
      menuTexts.some((t) => /^已解锁 \d+\/10 · ★ \d+\/30$/.test(t)),
      JSON.stringify(menuTexts.filter((t) => t.indexOf('已解锁') === 0 || t.indexOf('进度') === 0))
    );
    check(
      'v1.4 选关标题左对齐「选择关卡」',
      menuTexts.some((t) => t === '选择关卡')
    );

    // G-06/U1-01 入口卡片几何（v1.4 §11.1：40, 848+shift, 670×136）：不与合规落位
    // （12+ 徽标/忠告面板）及开始按钮重叠、不出屏、与开始按钮间距 ≥28
    const cardGeom = await cdp.eval(`(() => {
      const c0 = window.__ddx.scenes._internals.getDailyCard();
      const L = window.__ddx.scenes._internals.getLayout();
      const shift = L.portrait ? Math.max(0, (L.logicalH - 1334) / 2) : 0;
      const c = { x: c0.x, y: c0.y + shift, w: c0.w, h: c0.h };
      const badge = { x: L.W - 32 - 92, y: L.safeTopL + 20, w: 92, h: 52 };
      const advice = { x: 115, y: 210, w: 520, h: 158 };
      const start = { x: 135, y: 700, w: 480, h: 120 };
      const inter = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      return {
        card: c,
        overlapBadge: inter(c, badge),
        overlapAdvice: inter(c, advice),
        overlapStart: inter(c, start),
        startGap: c.y - 820,
        onScreen: c.y >= 0 && c.y + c.h <= L.logicalH && c.x >= 0 && c.x + c.w <= L.W,
      };
    })()`);
    check(
      'G-06 每日入口卡片（v1.4 版式）不与合规落位/开始按钮重叠、间距 ≥28、完整在屏内',
      cardGeom.onScreen && !cardGeom.overlapBadge && !cardGeom.overlapAdvice && !cardGeom.overlapStart &&
        cardGeom.startGap >= 27,
      JSON.stringify(cardGeom)
    );
    // 卡片实际绘制像素：白底 + 主色描边 + 正式图标 icon_daily（88×88 @(56, 872+shift)）
    const cardPix = await cdp.eval(`(() => {
      const canvas = document.getElementById('game');
      const ctx = canvas.getContext('2d');
      const L = window.__ddx.scenes._internals.getLayout();
      const c0 = window.__ddx.scenes._internals.getDailyCard();
      const shift = L.portrait ? Math.max(0, (L.logicalH - 1334) / 2) : 0;
      const c = { x: c0.x, y: c0.y + shift };
      const k = L.scale * Math.min(window.devicePixelRatio || 1, 3);
      const near = (r, g, b, R, G, B, tol) => Math.abs(r-R) <= tol && Math.abs(g-G) <= tol && Math.abs(b-B) <= tol;
      function scan(lx, ly, lw, lh, match) {
        const x0 = Math.max(0, Math.floor((lx + L.offX) * k));
        const y0 = Math.max(0, Math.floor((ly + L.offY) * k));
        const x1 = Math.min(canvas.width, Math.ceil((lx + lw + L.offX) * k));
        const y1 = Math.min(canvas.height, Math.ceil((ly + lh + L.offY) * k));
        if (x1 <= x0 || y1 <= y0) return -1;
        const d = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (match(d[i], d[i+1], d[i+2])) n++;
        return n;
      }
      return {
        iconLoaded: !!window.__ddx.assets.icon_daily,
        // 卡片底部白带（避开图标/文字带；A 态纯白底）
        white: scan(c.x + 40, c.y + 104, c0.w - 80, 24, (r, g, b) => r > 244 && g > 240 && b > 232),
        // 描边带（顶边 3px 主色）
        stroke: scan(c.x, c.y, c0.w, 6, (r, g, b) => near(r, g, b, 255, 159, 67, 42)),
        // 图标区（56..144, 872+shift..960+shift）非白像素 = icon_daily 已绘制
        iconInk: scan(56, c.y + 24, 88, 88, (r, g, b) => !(r > 244 && g > 240 && b > 232)),
      };
    })()`);
    check(
      'D-05/U1-01 每日卡片已绘制（白底 + 主色描边 + 正式图标 icon_daily 88×88）',
      cardPix.iconLoaded === true && cardPix.white > 8000 && cardPix.stroke > 300 && cardPix.iconInk > 200,
      JSON.stringify(cardPix)
    );

    // D-04 daily.json 不占关卡编号：levels 仍 1–10，dailyConfig.mode='daily'
    const cfgInfo = await cdp.eval(`(() => {
      const keys = Object.keys(window.__ddx.levels).sort();
      const dc = window.__ddx.dailyConfig;
      return { keys, mode: dc && dc.mode, total: dc && dc.tileTypes * dc.tilesPerType };
    })()`);
    check(
      'D-04 LEVEL_COUNT 不变（1–10 关）且 daily.json 独立加载',
      cfgInfo.keys.length === 10 &&
        ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].every((k) => cfgInfo.keys.indexOf(k) >= 0) &&
        cfgInfo.mode === 'daily' && cfgInfo.total === 96,
      JSON.stringify(cfgInfo)
    );

    // D-05 点击入口 → 每日对局：种子/牌数/道具/开局日期
    const todayKey = seeded.today;
    await cdp.touchAt('dailyEntry');
    await sleep(300);
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    st = await cdp.eval('window.__e2e.state()');
    check(
      'D-05 点击入口即用今日种子开局（daily 模式、96 张、道具按 daily.json）',
      sceneState.screen === 'game' && st.mode === 'daily' && st.dateKey === todayKey &&
        st.pileCount === 96 && st.items.undo === 1 && st.items.shuffle === 1 &&
        st.items.hint === 2 && st.items.out === 1,
      JSON.stringify(st)
    );
    await cdp.eval(TEXT_RECORDER); // 重挂（开局后帧文本）
    await sleep(350);
    const gameTexts = await cdp.eval('window.__fillTexts');
    const mdNow = todayKey.slice(5, 7) + '月' + todayKey.slice(8, 10) + '日'; // 两位补零（ued-spec v1.4 §11.1）
    check(
      'D-06 对局标题行「每日挑战 · MM月DD日」（按开局日期）',
      gameTexts.some((t) => t === '每日挑战 · ' + mdNow),
      JSON.stringify(gameTexts.filter((t) => t.indexOf('每日挑战') === 0))
    );

    // D-02 确定性：引擎牌面 == 今日种子直接生成的牌面（逐一相同）
    const sigInfo = await cdp.eval(`(() => {
      const D = window.DDX.Daily;
      const g = window.__ddx.game;
      const sig = (tiles) => tiles.map((t) => [t.id, t.type, t.x, t.y, t.layer].join(':')).join('|');
      const gen = window.DDX.Generator.generateLevel(window.__ddx.dailyConfig || D.getConfig(), {
        seed: D.seedFor(D.dateKey()),
      });
      const other = window.DDX.Generator.generateLevel(window.__ddx.dailyConfig || D.getConfig(), {
        seed: D.seedFor(D.addDays(D.dateKey(), 1)),
      });
      return { same: sig(g.tiles) === sig(gen.tiles), diffDay: sig(gen.tiles) !== sig(other.tiles) };
    })()`);
    check('D-02 牌面确定性：引擎牌面与今日种子生成逐一相同', sigInfo.same === true);
    check('D-03 不同日期牌面不同', sigInfo.diffDay === true);

    // D-13 普通关存档基线（每日流程前后比对）
    const normalSaveBefore = await cdp.eval(`({
      p: localStorage.getItem('ddx_progress'),
      s: localStorage.getItem('ddx_stars'),
    })`);

    // D-07/D-08 真实触摸通关 → 打卡：streak 5→6、lastDone=今日、history 写入；普通关存档不变
    await sleep(1100); // 保证对局时长 ≥1s（结算「用时」非 0）
    // 模拟-回放通关：生成器贪心模拟（同规则）算出可通关序列后逐张真实触摸。
    // 确定性单策略贪心在 96 张高遮挡局可能死局，故按多个 tie-break 种子取首个可通关序列。
    const dailySimWin = async () => {
      const sim = await cdp.eval('window.__e2e.dailyWinMoves(8)');
      if (!sim || !sim.won) return { error: '模拟未找到通关序列' };
      for (const id of sim.moves) {
        await cdp.touchAt('tile', id);
        await sleep(6);
      }
      await sleep(150);
      return cdp.eval('window.__e2e.state()');
    };
    const wonInfo = await dailySimWin();
    check('D-07 每日挑战真实触摸通关（status=won）', !!wonInfo && wonInfo.status === 'won', JSON.stringify(wonInfo));
    await sleep(1200); // 结算面板 + 星星动画
    const dailyAfterWin = await cdp.eval(`JSON.parse(localStorage.getItem('ddx_daily') || 'null')`);
    check(
      'D-08 首次连续打卡：streak 5→6、lastDone=今日、history 记录星级/用时',
      !!dailyAfterWin && dailyAfterWin.lastDone === todayKey && dailyAfterWin.streak === 6 &&
        !!dailyAfterWin.history[todayKey] && dailyAfterWin.history[todayKey].stars >= 1 &&
        dailyAfterWin.history[todayKey].timeMs > 0,
      JSON.stringify(dailyAfterWin)
    );
    const normalSaveAfter = await cdp.eval(`({
      p: localStorage.getItem('ddx_progress'),
      s: localStorage.getItem('ddx_stars'),
    })`);
    check(
      'D-13 每日通关不影响普通关解锁/星级存档',
      normalSaveAfter.p === normalSaveBefore.p && normalSaveAfter.s === normalSaveBefore.s,
      JSON.stringify({ before: normalSaveBefore, after: normalSaveAfter })
    );
    // D-06/U1-12 每日胜利结算变体（ued-spec v1.4 §11.3 表2：620×820）：顶部小标签 y=64、
    // 「用时 mm:ss」y=396、「连续打卡 N 天」y=444、「再玩一次」主按钮、「返回主界面」文字链；无「下一关」
    await cdp.eval(TEXT_RECORDER);
    await sleep(400);
    const winPanel = await cdp.eval(`(() => {
      const L = window.__ddx.scenes._internals.getLayout();
      const py = (L.logicalH - 820) / 2; // 每日胜利面板顶（620×820 居中）
      const at = (s, y, tol) => window.__fillTextsXY.some((e) => e.s === s && Math.abs(e.y - y) <= (tol || 3));
      return {
        panelH: 820,
        py,
        label: at('每日挑战 · ${mdNow}', py + 64),
        time: window.__fillTextsXY.some((e) => /^用时 \\d{2}:\\d{2}$/.test(e.s) && Math.abs(e.y - (py + 396)) <= 3),
        streak: at('连续打卡 6 天', py + 444),
        replay: window.__fillTextsXY.some((e) => e.s === '再玩一次' && Math.abs(e.y - (py + 548)) <= 6),
        menu: at('返回主界面', py + 758),
        hasNext: window.__fillTexts.some((t) => t === '下一关'),
        winTitle: at('通关！', py + 136),
      };
    })()`);
    check(
      'D-06 每日胜利面板（v1.4 表2）：标签 y64/用时 mm:ss y396/连续打卡 y444/再玩一次/返回主界面，无「下一关」',
      winPanel.label && winPanel.time && winPanel.streak && winPanel.replay && winPanel.menu &&
        !winPanel.hasNext && winPanel.winTitle,
      JSON.stringify(winPanel)
    );
    check(
      'item23 口径回归：每日结算「用时 mm:ss」非 0 秒',
      winPanel.time,
      JSON.stringify(winPanel)
    );

    // D-05 C 态：通关后回主界面 → 卡片显示今日已通关（星组 + 连续 N 天 · 最佳 mm:ss，v1.4 §11.1）
    await cdp.touchAt('result', 'menuWin');
    await sleep(300);
    await cdp.eval(TEXT_RECORDER);
    await sleep(400);
    const menuCTexts = await cdp.eval('window.__fillTexts');
    check(
      'D-05/U1-01 入口卡片 C 态：今日已通关（星组 + 连续 6 天 · 最佳 mm:ss，完整或规范精简口径）',
      menuCTexts.some((t) => /连续 6 天 · 最佳 \d{2}:\d{2}/.test(t)),
      JSON.stringify(menuCTexts.filter((t) => t.indexOf('连续') >= 0 || t.indexOf('每日挑战') === 0 || t === '今日已通关'))
    );

    // D-07 同日重玩取最高星：从入口再入（同一今日种子局），再用 1 次道具通关（2 星）→ history 仍 3 星、用时取最佳
    await cdp.touchAt('dailyEntry');
    await sleep(300);
    st = await cdp.eval('window.__e2e.state()');
    check('D-07 重入每日挑战仍为今日同一种子局', st.status === 'playing' && st.mode === 'daily' && st.pileCount === 96, JSON.stringify(st));
    const timeBefore = dailyAfterWin.history[todayKey].timeMs;
    await cdp.touchAt('item', 'hint'); // 用 1 次提示 → 本局 2 星
    await sleep(200);
    const hintUsed = await cdp.eval('window.__e2e.state()');
    check('每日道具按局发放可用（提示 2→1）', hintUsed.items.hint === 1, JSON.stringify(hintUsed.items));
    const replayWin = await dailySimWin();
    check('重玩局通关（模拟-回放，真实触摸）', !!replayWin && replayWin.status === 'won' && replayWin.starsEarned === 2, JSON.stringify(replayWin));
    await sleep(300);
    const dailyAfterReplay = await cdp.eval(`JSON.parse(localStorage.getItem('ddx_daily'))`);
    check(
      'D-07 同日重玩：streak 不变（6）、history 取最高星（3）、最佳用时不劣于上次',
      dailyAfterReplay.streak === 6 && dailyAfterReplay.lastDone === todayKey &&
        dailyAfterReplay.history[todayKey].stars === 3 &&
        dailyAfterReplay.history[todayKey].timeMs > 0 &&
        dailyAfterReplay.history[todayKey].timeMs <= timeBefore,
      JSON.stringify(dailyAfterReplay.history[todayKey]) + ' timeBefore=' + timeBefore
    );

    // D-07 失败不打卡：重开后强制满槽失败 → ddx_daily 原样、失败面板每日变体
    await cdp.touchAt('result', 'next');
    await sleep(300);
    const loseSnap = await cdp.eval(`localStorage.getItem('ddx_daily')`);
    const loseRes = await cdp.eval(DAILY_FORCE_LOSE);
    check('每日挑战可失败（满槽无消）', loseRes.status === 'lost', JSON.stringify(loseRes));
    await sleep(900); // 碎裂 600ms + 面板
    const loseDaily = await cdp.eval(`localStorage.getItem('ddx_daily')`);
    check('D-07 失败不打卡：ddx_daily 原样不变', loseDaily === loseSnap);
    await cdp.eval(TEXT_RECORDER);
    await sleep(400);
    const loseTexts = await cdp.eval('window.__fillTexts');
    const mdToday = todayKey.slice(5, 7) + '月' + todayKey.slice(8, 10) + '日';
    check(
      'D-06 失败面板每日变体（v1.4 表4）：顶部小标签「每日挑战 · MM月DD日」+ 信息行前缀「今日最佳」',
      loseTexts.some((t) => t === '每日挑战 · ' + mdToday) && loseTexts.some((t) => t === '今日最佳'),
      JSON.stringify(loseTexts.filter((t) => t.indexOf('每日挑战') === 0 || t === '今日最佳'))
    );
    check(
      'D-06 每日失败面板不再含旧「可立即重试」提示（v1.4 表4 仅保留小标签行）',
      !loseTexts.some((t) => t.indexOf('可立即重试') > 0),
      JSON.stringify(loseTexts.filter((t) => t.indexOf('可立即重试') > 0))
    );

    // D-10/D-11 跨日：按开局日期结算 + 回主界面重算今日态
    await cdp.touchAt('result', 'menu'); // 回主页
    await sleep(300);
    await cdp.touchAt('dailyEntry'); // 以「真实今日」开局
    await sleep(300);
    st = await cdp.eval('window.__e2e.state()');
    const startKey = st.dateKey;
    check('跨日用例前置：以真实今日开局', st.status === 'playing' && startKey === todayKey, JSON.stringify(st));
    await cdp.eval('(' + DATE_SHIFT_SET + ')(24 * 3600 * 1000)'); // 系统时间 +24h（跨过北京零点）
    const crossWin = await dailySimWin();
    check('跨日对局通关（模拟-回放）', !!crossWin && crossWin.status === 'won', JSON.stringify(crossWin));
    await sleep(300);
    const dailyCross = await cdp.eval(`JSON.parse(localStorage.getItem('ddx_daily'))`);
    // 注意：此刻页面 Date.now 已被平移 +24h，次日键须在 Node 侧由开局日期推算
    const tomorrowKey = new Date(Date.parse(startKey + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
    check(
      'D-10 跨日对局按开局日期结算：记到开局日（不错误记到次日）',
      dailyCross.lastDone === startKey && !dailyCross.history[tomorrowKey] &&
        !!dailyCross.history[startKey] && dailyCross.streak === 6,
      JSON.stringify({ lastDone: dailyCross.lastDone, startKey, tomorrowKey, streak: dailyCross.streak })
    );
    // D-11 回主界面（时间已 +24h）：入口重算为「新一日」，显示连续 N 天 · 今日待打卡
    await cdp.touchAt('result', 'menuWin'); // 胜利面板「返回主界面」
    await sleep(300);
    await cdp.eval(TEXT_RECORDER);
    await sleep(400);
    const crossMenuTexts = await cdp.eval('window.__fillTexts');
    const mdTomorrow = tomorrowKey.slice(5, 7) + '月' + tomorrowKey.slice(8, 10) + '日';
    check(
      'D-11 跨日回主界面：入口刷新为次日日期 + 「连续 6 天 · 今日待打卡」（不提前清零）',
      crossMenuTexts.some((t) => t === '连续 6 天 · 今日待打卡') &&
        crossMenuTexts.some((t) => t.indexOf('每日挑战 · ' + mdTomorrow) === 0),
      JSON.stringify(crossMenuTexts.filter((t) => t.indexOf('每日挑战') === 0 || t.indexOf('待打卡') >= 0))
    );

    // U1-02 跨日刷新时机②：S1 可见期间时间再前进（D+1 → D+2）+ visibilitychange/pageshow
    // 重算今日 dateKey：入口直接刷新为新日期 + B 态「今日未完成 · 连续打卡 0 天」（断签），无过渡动画
    await cdp.eval('(' + DATE_SHIFT_SET + ')(48 * 3600 * 1000)');
    await cdp.eval(`(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pageshow'));
    })()`);
    await cdp.eval(TEXT_RECORDER);
    await sleep(350);
    const visTexts = await cdp.eval('window.__fillTexts');
    const day2Key = new Date(Date.parse(startKey + 'T00:00:00Z') + 2 * 86400000).toISOString().slice(0, 10);
    const mdDay2 = day2Key.slice(5, 7) + '月' + day2Key.slice(8, 10) + '日';
    check(
      'U1-02 回前台（visibilitychange/pageshow）跨日刷新：入口直接变为 D+2 日期 + B 态「今日未完成 · 连续打卡 0 天」',
      visTexts.some((t) => t === '每日挑战 · ' + mdDay2) &&
        visTexts.some((t) => t === '今日未完成 · 连续打卡 0 天'),
      JSON.stringify(visTexts.filter((t) => t.indexOf('每日挑战') === 0 || t.indexOf('今日') === 0 || t.indexOf('连续') >= 0))
    );
    await cdp.eval('(' + DATE_SHIFT_SET + ')(0)'); // 还原时间

    // D-12③ 存档损坏静默降级：ddx_daily 非法 → 入口仍可玩、不崩溃
    const errBefore = cdp.pageErrors.length;
    await cdp.eval(`localStorage.setItem('ddx_daily', '{{{broken json!!')`);
    await cdp.send('Page.reload', { ignoreCache: true });
    let readyC = false;
    const tC0 = Date.now();
    while (Date.now() - tC0 < 20000) {
      readyC = await cdp.eval('window.__ready === true').catch(() => false);
      if (readyC) break;
      await sleep(150);
    }
    await cdp.eval(INJECT_HELPERS);
    await cdp.eval(TEXT_RECORDER);
    await sleep(400);
    sceneState = await cdp.eval('window.__e2e.sceneState()');
    const corruptTexts = await cdp.eval('window.__fillTexts');
    check(
      'D-12③ ddx_daily 损坏：静默降级不崩溃，入口显示未完成态',
      readyC && sceneState.screen === 'menu' &&
        corruptTexts.some((t) => t === '今日未完成 · 连续打卡 0 天'),
      JSON.stringify({ readyC, sceneState })
    );
    await cdp.touchAt('dailyEntry');
    await sleep(300);
    st = await cdp.eval('window.__e2e.state()');
    check('D-12③ 损坏存档下每日挑战仍可开局（只是不记忆）', st.status === 'playing' && st.pileCount === 96, JSON.stringify(st));
    await cdp.touchAt('topbar', 'back');
    await sleep(250);
    await cdp.touchAt('dialog', 'quitYes');
    await sleep(300);
    check(
      'D-12③ 全程无新增页面 JS 错误',
      cdp.pageErrors.length === errBefore,
      cdp.pageErrors.slice(errBefore, errBefore + 3).join(' | ')
    );

    // D-14 每日挑战全流程无外网请求
    const dailyReqs = cdp.requests.slice();
    check(
      'D-14 每日挑战全流程请求均为本地资源',
      dailyReqs.every(LOCAL_REQ),
      dailyReqs.filter((u) => !LOCAL_REQ(u)).slice(0, 3).join(' | ')
    );
    await cdp.screenshot(path.join(SHOT_DIR, '06-daily-menu.png'));

    // ---------------- ued-spec v1.4 §11.1：S1 布局三档复验（375×667 / 390×844 / 428×926） ----------------
    // v1.3 基础（start_bg 宽适配 + 顶部锚定恒 1:1、LOGO/牌匾恒定、卖点与按钮间距）保留；
    // v1.4 §11.1 修订：每日卡 848+shift、选关标题/进度行合并 1012+shift、圆钮 76（圆心
    // 1080/1182+shift）、「怎么玩」入底部栏左；高屏 extra=logicalH−1334，每日卡+选关块整体
    // 下移 extra/2（shift）；间距保证（开始按钮底 820→卡顶 ≥28；行2星底→底部栏 ≥18）。
    // 截图留档 tests/e2e/shots/s1-*.png（不入库，.gitignore）。
    console.log('\n[E2E S1 布局三档复验（ued-spec v1.4 §11.1）]');
    const S1_SIZES = [
      { w: 375, h: 667 },
      { w: 390, h: 844 },
      { w: 428, h: 926 },
    ];
    const s1BySize = {};
    for (const sz of S1_SIZES) {
      const key = sz.w + 'x' + sz.h;
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: sz.w, height: sz.h, deviceScaleFactor: 2, mobile: true,
      });
      await sleep(500); // resize → 布局重算 → 重绘
      const layInfo = await cdp.eval(`(() => {
        const L = window.__ddx.scenes._internals.getLayout();
        return { portrait: L.portrait, logicalH: L.logicalH, expectH: (${sz.h} / ${sz.w}) * 750 };
      })()`);
      check(
        key + '：竖屏宽适配布局（logicalH = 屏高/屏宽 × 750）',
        layInfo.portrait === true && Math.abs(layInfo.logicalH - layInfo.expectH) < 1,
        JSON.stringify(layInfo)
      );
      const dailyGeom = await cdp.eval(`(() => {
        const c = window.__ddx.scenes._internals.getDailyCard();
        const L = window.__ddx.scenes._internals.getLayout();
        const p = window.__ddx.scenes.clientPos('dailyEntry');
        const rect = document.getElementById('game').getBoundingClientRect();
        const inViewport = p.x >= rect.left && p.x <= rect.right && p.y >= rect.top && p.y <= rect.bottom;
        return {
          onScreen: c.y >= 0 && c.y + c.h <= L.logicalH && c.x >= 0 && c.x + c.w <= L.W,
          hitInViewport: inViewport,
        };
      })()`);
      check(
        key + '：每日挑战入口卡片完整在屏内且命中区在视口内（G-06 不破版）',
        dailyGeom.onScreen && dailyGeom.hitInViewport,
        JSON.stringify(dailyGeom)
      );
      const logo = await cdp.eval(LOGO_PLAQUE_SCAN);
      check(
        key + '：LOGO 橙填充 1:1 落位完整在牌匾内（4 字不溢出，边距 ≥6）',
        !!logo && logo.fill.n > 800 &&
          logo.fill.l >= 6 && logo.fill.r <= logo.plaqueW - 6 &&
          logo.fill.t >= 6 && logo.fill.b <= logo.plaqueH - 6,
        JSON.stringify(logo && logo.fill)
      );
      check(
        key + '：LOGO 水平居中于牌匾（中心偏差 ≤6 逻辑像素）',
        !!logo && Math.abs((logo.fill.l + logo.fill.r) / 2 - logo.plaqueW / 2) <= 6,
        logo ? 'centerX=' + ((logo.fill.l + logo.fill.r) / 2).toFixed(1) : 'null'
      );
      check(
        key + '：LOGO 深棕描边完整（描边像素存在且包裹填充四边，±3 容差）',
        !!logo && logo.stroke.n > 400 &&
          logo.stroke.l <= logo.fill.l + 3 && logo.stroke.r >= logo.fill.r - 3 &&
          logo.stroke.t <= logo.fill.t + 3 && logo.stroke.b >= logo.fill.b - 3,
        logo ? JSON.stringify(logo.stroke) : 'null'
      );
      const gap = await cdp.eval(S1_GAP_SCAN);
      check(
        key + '：卖点行1墨迹顶 − 牌匾底 ≥ 20px（v1.3 修正核心；现 ~29）',
        gap.sellTop > 0 && gap.sellGap >= 20 && gap.sellGap <= 45 && gap.sellN > 200,
        JSON.stringify(gap)
      );
      check(
        key + '：开始按钮顶 − 牌匾底 = 130px（±4；旧 cover 方案高屏仅 ~6px）',
        gap.btnTop > 0 && Math.abs(gap.btnGap - 130) <= 4 && gap.btnN > 2000,
        JSON.stringify(gap)
      );
      const geom = await cdp.eval(SHIFT_GEOM);
      check(
        key + '：选关/每日卡/「怎么玩」命中位与 v1.4 §11.1 版式一致（与绘制位一致）',
        Math.abs(geom.lvl1.y - (1080 + geom.shift)) < 0.5 &&
          Math.abs(geom.lvl1.x - 175) < 0.5 &&
          Math.abs(geom.lvl6.y - (1182 + geom.shift)) < 0.5 &&
          Math.abs(geom.lvl6.x - 175) < 0.5 &&
          Math.abs(geom.daily.y - (916 + geom.shift)) < 0.5 &&
          Math.abs(geom.daily.x - 375) < 0.5 &&
          Math.abs(geom.rules.x - 121) < 0.5 &&
          Math.abs(geom.rules.y - (geom.bottomY + 32)) < 0.5,
        JSON.stringify(geom)
      );
      check(
        key + '：§11.1 间距保证（开始按钮底→每日卡顶 ≥28；行2星底→底部栏 ≥18）',
        geom.cardGap >= 27 && geom.levelBlockGap >= 17,
        JSON.stringify(geom)
      );
      if (layInfo.logicalH > 1335) {
        const seam = await cdp.eval(SEAMLESS_SCAN);
        check(
          key + '：高屏底部色带与资产底边无缝（1330 → 底部栏上方整区均匀 #FFF6E9，选关块列区除外）',
          seam.bad === 0 && seam.n > 10000,
          JSON.stringify(seam)
        );
      }
      await cdp.screenshot(path.join(SHOT_DIR, 's1-' + key + '.png'));
      s1BySize[key] = { layInfo, logo, gap };
    }
    // 跨档一致性：v1.3 牌匾/LOGO 全比例恒定——fill bbox（牌匾相对）三档应一致（1:1，设备像素量化容差 2px）
    const sizeKeys = Object.keys(s1BySize);
    let plaqueConst = true;
    const constDetail = [];
    for (let i = 1; i < sizeKeys.length; i++) {
      const a = s1BySize[sizeKeys[0]].logo.fill;
      const b = s1BySize[sizeKeys[i]].logo.fill;
      const dev = Math.max(Math.abs(a.l - b.l), Math.abs(a.t - b.t), Math.abs(a.r - b.r), Math.abs(a.b - b.b));
      constDetail.push(sizeKeys[0] + '→' + sizeKeys[i] + ':' + dev.toFixed(2));
      if (dev > 2) plaqueConst = false;
    }
    check('牌匾/LOGO 落位三档恒定（fill bbox 相对偏差 ≤2 逻辑像素，v1.3 全比例恒定）', plaqueConst, constDetail.join(', '));

    // ---------------- R-102 成就墙（入口胶囊/面板/解锁 Toast/持久化） ----------------
    console.log('\n[E2E R-102 成就墙]');
    await cdp.eval(`(() => {
      localStorage.removeItem('ddx_progress');
      localStorage.removeItem('ddx_stars');
      localStorage.removeItem('ddx_achv');
      return true;
    })()`);
    await cdp.send('Page.reload', { ignoreCache: true });
    let readyA = false;
    const tA0 = Date.now();
    while (Date.now() - tA0 < 20000) {
      readyA = await cdp.eval('window.__ready === true').catch(() => false);
      if (readyA) break;
      await sleep(150);
    }
    check('R-102 段：清理进度/成就存档后重载就绪', readyA === true);
    await cdp.eval(INJECT_HELPERS);
    await cdp.eval(TEXT_RECORDER);
    await sleep(400);
    const achvMenu = await cdp.eval(`(() => {
      const I = window.__ddx.scenes._internals;
      const L = I.getLayout();
      const reg = I.getRegions().find((r) => r.id === 'achvEntry');
      return {
        capsule: I.getAchvCapsule(),
        region: reg || null,
        safeTopL: L.safeTopL,
        texts: window.__fillTexts.slice(-40),
        unlocked: I.achvUnlockedCount(),
      };
    })()`);
    check(
      'R-102·A-12 成就胶囊：196×52 @(32,安全区+20)，命中 (24,安全区+2,212,88)，计数 0/7',
      achvMenu.capsule.capsule.w === 196 && achvMenu.capsule.capsule.h === 52 &&
        achvMenu.capsule.capsule.x === 32 && achvMenu.capsule.capsule.y === 20 &&
        achvMenu.region && achvMenu.region.x === 24 &&
        Math.abs(achvMenu.region.y - (achvMenu.safeTopL + 2)) < 0.01 &&
        achvMenu.region.w === 212 && achvMenu.region.h === 88 &&
        achvMenu.unlocked === 0 &&
        achvMenu.texts.includes('成就') && achvMenu.texts.includes('0/7'),
      JSON.stringify({ c: achvMenu.capsule, r: achvMenu.region, u: achvMenu.unlocked })
    );
    await cdp.touchAt('dialog', 'achvEntry');
    await sleep(350);
    await cdp.eval(TEXT_RECORDER);
    await sleep(350);
    let achvState = await cdp.eval('window.__e2e.sceneState()');
    const achvTexts = await cdp.eval('window.__fillTexts');
    const achvNames = ['初次启程', '星球通关者', '零道具三星', '全三星收藏家', '绝处逢生', '五连消', '打卡三天'];
    check(
      'R-102·A-12 成就面板：7 项名称齐全、副标题「已解锁 0 / 7」、条件文案显示',
      achvState.dialog === 'achievements' &&
        achvTexts.includes('成就') && achvTexts.includes('已解锁 0 / 7') &&
        achvNames.every((n) => achvTexts.includes(n)) &&
        achvTexts.includes('任意关卡通关') &&
        achvTexts.includes('通关第 10 关'),
      JSON.stringify(achvTexts.filter((t) => achvNames.includes(t) || /已解锁/.test(t)))
    );
    await cdp.touchAt('dialog', 'achvCloseBtn');
    await sleep(300);
    achvState = await cdp.eval('window.__e2e.sceneState()');
    check('R-102 成就面板可关闭回 S1', achvState.dialog === null && achvState.screen === 'menu', JSON.stringify(achvState));

    // 触发成就：通关第 1 关（3 星零道具 → a_first_win + a_pure3）
    await cdp.touchAt('level', 1);
    await sleep(300);
    let aTaps = 0;
    let stA = await cdp.eval('window.__e2e.state()');
    while (aTaps < 80) {
      const id = await cdp.eval('window.__e2e.bestTileId()');
      if (id == null) break;
      await cdp.touchAt('tile', id);
      aTaps++;
      stA = await cdp.eval('window.__e2e.state()');
      if (stA.status !== 'playing') break;
      // 每 3 次消除（9 次点击）后等待 >2s 连消窗口，避免自动化解题触发 a_combo5，
      // 从而专注验证通关解锁 a_first_win + a_pure3 与 Toast FIFO 顺序（A-01/A-03/A-13）。
      await sleep(aTaps % 9 === 0 ? 2200 : 10);
    }
    check('R-102 段：第 1 关通关（3 星零道具）', stA.status === 'won' && stA.starsEarned === 3, JSON.stringify({ taps: aTaps, status: stA.status }));
    await sleep(500);
    const achvWin = await cdp.eval(`(() => {
      const I = window.__ddx.scenes._internals;
      const raw = localStorage.getItem('ddx_achv');
      const d = raw ? JSON.parse(raw) : null;
      const t = I.getAchvToast();
      return { data: d, toast: t ? t.id : null, queue: I.getAchvQueue(), count: I.achvUnlockedCount() };
    })()`);
    check(
      'R-102·A-01/A-03 胜利解锁 a_first_win + a_pure3 并写入 ddx_achv（ISO 时间戳）',
      achvWin.data && achvWin.data.unlocked.a_first_win && achvWin.data.unlocked.a_pure3 &&
        !isNaN(Date.parse(achvWin.data.unlocked.a_first_win)) &&
        achvWin.count === 2,
      JSON.stringify({ data: achvWin.data, count: achvWin.count })
    );
    check(
      'R-102·A-13 解锁 Toast 展示（同屏 1 个 FIFO，队列中下一项）',
      achvWin.toast === 'a_first_win' && achvWin.queue.indexOf('a_pure3') >= 0,
      JSON.stringify({ toast: achvWin.toast, queue: achvWin.queue })
    );
    await sleep(2200);
    const achvToast2 = await cdp.eval(`(() => {
      const I = window.__ddx.scenes._internals;
      const t = I.getAchvToast();
      return { toast: t ? t.id : null, queue: I.getAchvQueue() };
    })()`);
    check(
      'R-102·A-13 Toast 队列按 FIFO 播完（第二项 a_pure3 随后展示并清空）',
      achvToast2.toast === 'a_pure3' && achvToast2.queue.length === 0,
      JSON.stringify(achvToast2)
    );

    // 刷新后持久化 + 胶囊计数即时更新
    await cdp.send('Page.reload', { ignoreCache: true });
    let readyB = false;
    const tB0 = Date.now();
    while (Date.now() - tB0 < 20000) {
      readyB = await cdp.eval('window.__ready === true').catch(() => false);
      if (readyB) break;
      await sleep(150);
    }
    await cdp.eval(INJECT_HELPERS);
    await cdp.eval(TEXT_RECORDER);
    await sleep(500);
    const achvPersist = await cdp.eval(`(() => {
      const I = window.__ddx.scenes._internals;
      return { count: I.achvUnlockedCount(), data: I.getAchvData(), texts: window.__fillTexts.slice(-60), screen: window.__ddx.scenes.screen };
    })()`);
    check(
      'R-102·A-11 刷新后成就保留、主界面胶囊计数 2/7',
      achvPersist.screen === 'menu' && achvPersist.count === 2 &&
        !!achvPersist.data.unlocked.a_first_win && !!achvPersist.data.unlocked.a_pure3 &&
        achvPersist.texts.includes('2/7'),
      JSON.stringify({ count: achvPersist.count, screen: achvPersist.screen })
    );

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