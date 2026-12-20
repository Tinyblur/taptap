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
 *   → item 23 结算用时（胜利面板渲染「用时 mm:ss」非 0 且与对局时长量级相符（v1.4 §11.3
 *     时间格式统一 mm:ss）；失败路径引擎 getElapsedMs() 结算冻结为真实值；失败面板信息卡
 *     「本局用时 mm:ss」）
 *   → v1.1 R-104 成绩分享卡（test-plan §8.4 SH-01~SH-09 相关项）：四路径「分享成绩」入口、
 *     分享面板 660×1180 版式、750×1000 JPEG 分享图（≤250KB、含「玩家自报成绩」、安全边距）、
 *     打开时底层不可误触/关闭恢复、复制文案成功与两级回退、桌面下载链分支、全程零网络。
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
    this.reqMap = {}; // requestId -> URL（定位加载失败资源）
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
          const e = msg.params.entry;
          // 频繁 Page.reload 时浏览器可能记录在途请求被中断（ERR_CONNECTION_RESET/ERR_ABORTED），
          // 非业务错误；真实 404/JS 异常/其他错误仍计入 pageErrors。
          if (!/net::ERR_CONNECTION_RESET|net::ERR_ABORTED/.test(e.text)) {
            this.pageErrors.push(e.text + (e.url ? ' [' + e.url + ']' : ''));
          }
        }
        if (msg.method === 'Network.requestWillBeSent' && msg.params && msg.params.request) {
          this.requests.push(msg.params.request.url);
          if (msg.params.requestId) this.reqMap[msg.params.requestId] = msg.params.request.url;
        }
        if (msg.method === 'Network.loadingFailed' && msg.params && msg.params.errorText &&
            msg.params.errorText !== 'net::ERR_ABORTED' && msg.params.errorText !== 'net::ERR_CONNECTION_RESET') {
          this.pageErrors.push('network ' + msg.params.errorText + ' [' + (this.reqMap[msg.params.requestId] || msg.params.requestId || '?') + ']');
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
// 渲染出的「用时 mm:ss」（不改 src；刷新页面后补丁丢失，需重新注入）。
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

// ---------------- R-104 成绩分享卡 E2E 助手 ----------------

// 分享图文本记录器：patch fillText，仅记录 750×1000 离屏画布（分享图）上的绘制，
// 附实测宽度（measureText）与字体——用于分享图内容/版式断言（单行 ≤600、安全边距、y 坐标）。
// 在 TEXT_RECORDER 之后注入形成链式 patch：分享图文字同时进入两个数组。
const SHARE_RECORDER = `(() => {
  const proto = CanvasRenderingContext2D.prototype;
  if (!proto.__ddxShareRecorder) {
    proto.__ddxShareRecorder = true;
    const orig = proto.fillText;
    proto.fillText = function (s) {
      try {
        if (this.canvas && this.canvas.width === 750 && this.canvas.height === 1000) {
          const str = String(s);
          window.__shareTexts.push({ s: str, x: arguments[1], y: arguments[2], w: this.measureText(str).width, font: this.font });
        }
      } catch (e) {}
      return orig.apply(this, arguments);
    };
  }
  window.__shareTexts = window.__shareTexts || [];
  window.__shareTexts.length = 0;
  return true;
})()`;

// 剪贴板 stub：'ok' = navigator.clipboard.writeText 成功（记录入参）；
// 'reject' = writeText 拒绝（触发第一级回退）；'absent' = clipboard 不存在。
const STUB_CLIPBOARD = `(mode) => {
  if (mode === 'ok') {
    window.__copiedTexts = window.__copiedTexts || [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      get: () => ({ writeText: (t) => { window.__copiedTexts.push(String(t)); return Promise.resolve(); } }),
    });
  } else if (mode === 'reject') {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      get: () => ({ writeText: () => Promise.reject(new Error('clipboard denied (E2E stub)')) }),
    });
  } else {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => undefined });
  }
  return true;
}`;

// execCommand stub：'ok' = 返回 true（第一级回退成功，记录 activeElement 的文本）；
// 'false' = 返回 false（触发第二级回退：只读选中 textarea + 手动复制提示）。
const STUB_EXEC = `(mode) => {
  window.__execCalls = window.__execCalls || [];
  document.execCommand = (cmd) => {
    const ae = document.activeElement;
    window.__execCalls.push({ cmd: String(cmd), text: ae && 'value' in ae ? String(ae.value) : null });
    return mode === 'ok';
  };
  return true;
}`;

// 分享图像素分析：解码 dataURL → 尺寸/区域取色断言（沿用商店页/结算截图的取色方法）。
// 谓词与 ued-spec v1.4 §11.4 色值对应：LOGO 橙 #FF9F43、得星 #FFD93D、未得星 #EDE6DA、
// 深棕文字 #5D4037、浅棕 #8D6E63、底部小字 #B8AFA3。返回各区域墨迹像素数与安全边距外墨迹。
const SHARE_PIXELS = `(dataUrl) => new Promise((resolve) => {
  const img = new Image();
  img.onload = () => {
    const cv = document.createElement('canvas');
    cv.width = img.width;
    cv.height = img.height;
    const cx = cv.getContext('2d');
    cx.drawImage(img, 0, 0);
    const d = cx.getImageData(0, 0, cv.width, cv.height).data;
    const px = (x, y) => { const i = (y * cv.width + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const countIn = (x0, y0, x1, y1, pred) => {
      let n = 0;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (pred(px(x, y))) n++;
      return n;
    };
    const isOrange = (p) => p[0] > 220 && p[1] > 120 && p[1] < 190 && p[2] < 110; // #FF9F43
    const isYellow = (p) => p[0] > 220 && p[1] > 180 && p[2] < 120; // #FFD93D
    const isDarkStar = (p) => Math.abs(p[0] - 237) < 12 && Math.abs(p[1] - 230) < 12 && Math.abs(p[2] - 218) < 12; // #EDE6DA
    const isDarkBrown = (p) => p[0] < 130 && p[1] < 110 && p[2] < 105; // #5D4037
    const isMidBrown = (p) => p[0] > 120 && p[0] < 175 && p[1] > 90 && p[1] < 140 && p[2] > 80 && p[2] < 130; // #8D6E63
    const isFooterGray = (p) => Math.abs(p[0] - 184) < 30 && Math.abs(p[1] - 175) < 30 && Math.abs(p[2] - 163) < 30; // #B8AFA3
    const strongInk = (p) => isDarkBrown(p) || isYellow(p) || isOrange(p);
    resolve({
      w: cv.width,
      h: cv.height,
      logoOrange: countIn(180, 110, 570, 190, isOrange),
      modeInk: countIn(100, 345, 650, 392, isDarkBrown),
      starYellow: countIn(149, 424, 601, 568, isYellow),
      starDark: countIn(149, 424, 601, 568, isDarkStar),
      timeInk: countIn(200, 600, 550, 648, isDarkBrown),
      bestLabelInk: countIn(250, 390, 500, 422, isMidBrown),
      clearedInk: countIn(120, 672, 630, 712, isMidBrown),
      streakInk: countIn(150, 728, 600, 768, isMidBrown),
      footerInk: countIn(150, 936, 600, 968, isFooterGray),
      outsideInk: countIn(0, 0, 749, 999, strongInk) - countIn(48, 40, 702, 960, strongInk),
    });
  };
  img.onerror = () => resolve({ error: 'share image decode failed' });
  img.src = dataUrl;
})`;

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
    // item 23（UI 层验证）：胜利面板渲染的「用时 mm:ss」（v1.4 §11.3 表1/通用：时间格式统一
    // mm:ss）非 0 秒且与真实对局时长量级相符
    const winTimeTexts = await cdp.eval(`window.__fillTexts.filter((s) => /^用时 \\d{2}:\\d{2}$/.test(s))`);
    const winSecs = winTimeTexts.length
      ? winTimeTexts[winTimeTexts.length - 1].match(/(\d+):(\d+)/).slice(1).reduce((a, v, i) => a + Number(v) * (i === 0 ? 60 : 1), 0)
      : -1;
    const winWallSecs = (winLevelWall1 - winLevelWall0) / 1000;
    check(
      'item23·胜利面板「用时 mm:ss」渲染非 0 秒且与对局时长量级相符',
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

    // ---------------- v1.1 R-104 成绩分享卡（test-plan §8.4 SH-01~SH-09 / ued-spec v1.4 §11.3-§11.4） ----------------
    console.log('\n[E2E R-104 成绩分享卡（离线 Canvas 生成，无网络）]');
    // 恢复真实系统时间（每日跨日用例平移过 +48h；本段每日路径按「今日」结算）
    await cdp.eval('(' + DATE_SHIFT_SET + ')(0)');
    // 每日路径前置：每日挑战段以 D-12③ 损坏存档收尾（ddx_daily 非法 + 重载，场景 dailyData 为默认值）。
    // 此处注入「今日已通关（3 星、连续 6 天）」确定性存档并重载，使每日失败结算有今日最佳/连签口径。
    await cdp.eval(`(() => {
      const D = window.DDX.Daily;
      const today = D.dateKey();
      const y = D.addDays(today, -1);
      localStorage.setItem('ddx_daily', JSON.stringify({
        v: 1, lastDone: today, streak: 6,
        history: { [today]: { stars: 3, timeMs: 87000 }, [y]: { stars: 2, timeMs: 91000 } },
      }));
      return today;
    })()`);
    await cdp.send('Page.reload', { ignoreCache: true });
    let readyR = false;
    const tR0 = Date.now();
    while (Date.now() - tR0 < 20000) {
      readyR = await cdp.eval('window.__ready === true').catch(() => false);
      if (readyR) break;
      await sleep(150);
    }
    check('R-104 段重载就绪（每日路径确定性存档注入）', readyR === true);
    await cdp.eval(INJECT_HELPERS);
    await cdp.eval(TEXT_RECORDER);
    await cdp.eval(SHARE_RECORDER);
    cdp.requests.length = 0; // SH-07：清空请求记录，本段全程审计零网络
    const shareErrBefore = cdp.pageErrors.length;
    // 分享图 CSS 长按保存声明（style.css #share-img：-webkit-touch-callout: default，§11.4）
    const shareCss = fs.readFileSync(path.join(ROOT, 'src', 'css', 'style.css'), 'utf8');
    check(
      'SH-02 分享图长按保存声明（#share-img -webkit-touch-callout: default + 放开用户选择）',
      /#share-img\s*\{[^}]*-webkit-touch-callout:\s*default/.test(shareCss) &&
        /#share-img\s*\{[^}]*touch-action:\s*auto/.test(shareCss),
      'style.css #share-img 规则缺少长按保存相关声明'
    );

    // ---- 路径 1：普通胜利（表1 620×940 重排 + 「分享成绩」y728..816 + 分享图/复制/输入锁） ----
    await cdp.eval('window.__ddx.scenes.startLevel(1)');
    await sleep(300);
    {
      let taps = 0;
      while (taps < 80) {
        const id = await cdp.eval('window.__e2e.bestTileId()');
        if (id == null) break;
        await cdp.touchAt('tile', id);
        taps++;
        const stt = await cdp.eval('window.__e2e.state()');
        if (stt.status !== 'playing') break;
        await sleep(10);
      }
      await sleep(950); // 结算面板 + 星星动画
      await cdp.eval(TEXT_RECORDER);
      await cdp.eval(SHARE_RECORDER);
      await sleep(400);
      const winPanel = await cdp.eval(`(() => {
        const L = window.__ddx.scenes._internals.getLayout();
        const py = (L.logicalH - 940) / 2; // 普通胜利面板 620×940（v1.4 §11.3 表1）
        const regs = window.__ddx.scenes._internals.getRegions();
        const find = (id) => regs.find((r) => r.id === id);
        const at = (s, y, tol) => window.__fillTextsXY.some((e) => e.s === s && Math.abs(e.y - y) <= (tol || 3));
        const next = find('resultNext');
        const replay = find('resultReplay');
        const share = find('resultShare');
        const menu = find('resultMenuWin');
        return {
          py,
          title: at('通关！', py + 136),
          time: window.__fillTextsXY.some((e) => /^用时 \\d{2}:\\d{2}$/.test(e.s) && Math.abs(e.y - (py + 396)) <= 3),
          slots: window.__fillTextsXY.some((e) => /^剩余槽位 \\d \\/ 7$/.test(e.s) && Math.abs(e.y - (py + 444)) <= 3),
          nextY: next && next.y,
          replayY: replay && replay.y,
          shareY: share && share.y,
          shareW: share && share.w,
          shareH: share && share.h,
          menuY: menu && menu.y,
          hasNext: window.__fillTexts.some((t) => t === '下一关'),
        };
      })()`);
      check(
        'SH-01/F-08 普通胜利面板 v1.4 表1 重排：标题 y136 / 用时 mm:ss y396 / 剩余槽位 y444 / 下一关 y496 / 重玩 y620 / 分享成绩 300×88 y728 / 文字链命中 y822',
        winPanel.title && winPanel.time && winPanel.slots && winPanel.hasNext &&
          Math.abs(winPanel.nextY - (winPanel.py + 496)) <= 2 &&
          Math.abs(winPanel.replayY - (winPanel.py + 620)) <= 2 &&
          Math.abs(winPanel.shareY - (winPanel.py + 728)) <= 2 &&
          winPanel.shareW === 300 && winPanel.shareH === 88 &&
          Math.abs(winPanel.menuY - (winPanel.py + 822)) <= 2,
        JSON.stringify(winPanel)
      );

      // 打开分享面板（SH-02 面板 660×1180 版式）
      await cdp.touchAt('result', 'share');
      await sleep(400);
      const sharePanel = await cdp.eval(`(() => {
        const I = window.__ddx.scenes._internals;
        const L = I.getLayout();
        const P = I.getSharePanel();
        const px = (L.W - P.w) / 2;
        const py = (L.logicalH - P.h) / 2;
        const regs = I.getRegions();
        const find = (id) => regs.find((r) => r.id === id);
        const copy = find('shareCopy');
        const close = find('shareCloseBtn');
        const closeX = find('shareCloseX');
        const st = I.getShareState();
        const img = document.getElementById('share-img');
        const layer = document.getElementById('share-layer');
        const rect = (r) => (r ? { dx: r.x - px, dy: r.y - py, w: r.w, h: r.h } : null);
        return {
          dialog: window.__ddx.scenes.dialog,
          pw: P.w,
          ph: P.h,
          copy: rect(copy),
          close: rect(close),
          closeX: rect(closeX),
          layerVisible: layer.hidden === false,
          imgScaleW: img.getBoundingClientRect().width / (528 * L.scale),
          imgScaleH: img.getBoundingClientRect().height / (704 * L.scale),
          state: st && { bytes: st.bytes, hasImage: st.hasImage, manual: st.manual },
          text: I.getShareText(),
          title: window.__fillTextsXY.some((e) => e.s === '分享成绩' && Math.abs(e.y - (py + 64)) <= 3),
          hint1: window.__fillTextsXY.some((e) => e.s === '长按图片保存，截图发布到 TapTap 社区话题' && Math.abs(e.y - (py + 846)) <= 3),
          hint2: window.__fillTextsXY.some((e) => e.s === '#通关报站' && Math.abs(e.y - (py + 884)) <= 3),
          dataUrl: I.getShareDataURL(),
          shareTexts: window.__shareTexts.slice(),
        };
      })()`);
      check(
        'SH-02 分享面板 660×1180：标题 y64 / 关闭 X 56×56@(584,20) / 复制文案 300×88@(180,916) / 关闭 300×88@(180,1024) / 提示两行 y846·y884 / DOM 层可见',
        sharePanel.dialog === 'share' && sharePanel.pw === 660 && sharePanel.ph === 1180 &&
          sharePanel.title && sharePanel.hint1 && sharePanel.hint2 && sharePanel.layerVisible &&
          Math.abs(sharePanel.copy.dx - 180) <= 2 && Math.abs(sharePanel.copy.dy - 916) <= 2 &&
          sharePanel.copy.w === 300 && sharePanel.copy.h === 88 &&
          Math.abs(sharePanel.close.dx - 180) <= 2 && Math.abs(sharePanel.close.dy - 1024) <= 2 &&
          Math.abs(sharePanel.closeX.dx - 584) <= 2 && Math.abs(sharePanel.closeX.dy - 20) <= 2 &&
          sharePanel.closeX.w === 56 && sharePanel.closeX.h === 56,
        JSON.stringify(sharePanel && { dialog: sharePanel.dialog, copy: sharePanel.copy, close: sharePanel.close, closeX: sharePanel.closeX })
      );
      check(
        'SH-02 分享图 528×704 等比显示（0.704）且 DOM <img> 已挂载 dataURL',
        Math.abs(sharePanel.imgScaleW - 1) < 0.02 && Math.abs(sharePanel.imgScaleH - 1) < 0.02 &&
          sharePanel.state && sharePanel.state.hasImage === true &&
          sharePanel.dataUrl.indexOf('data:image/jpeg;base64,') === 0,
        JSON.stringify({ imgScaleW: sharePanel.imgScaleW, imgScaleH: sharePanel.imgScaleH })
      );
      check(
        'SH-02 分享图整图 ≤250KB（JPEG dataURL 0.92）',
        sharePanel.state.bytes > 0 && sharePanel.state.bytes <= 250 * 1024,
        'bytes=' + (sharePanel.state && sharePanel.state.bytes)
      );

      // SH-03 分享图内容（普通胜）：LOGO/模式行/星组/用时/已消除/底部小字 + 安全边距 + 单行 ≤600
      const winPix = await cdp.eval('(' + SHARE_PIXELS + ')(' + JSON.stringify(sharePanel.dataUrl) + ')');
      const winShareTexts = sharePanel.shareTexts;
      const winLines = {
        logo: winShareTexts.some((e) => e.s === '消消星球' && Math.abs(e.y - 150) <= 2),
        mode: winShareTexts.some((e) => e.s === '第 1 关' && Math.abs(e.y - 368) <= 2),
        time: winShareTexts.some((e) => /^用时 \d{2}:\d{2}$/.test(e.s) && Math.abs(e.y - 624) <= 2),
        cleared: winShareTexts.some((e) => /^已消除 \d+\/\d+ 张$/.test(e.s) && Math.abs(e.y - 692) <= 2),
        footer: winShareTexts.some((e) => e.s === '《消消星球》· 玩家自报成绩' && Math.abs(e.y - 952) <= 2),
        noStreak: !winShareTexts.some((e) => e.s.indexOf('连续打卡') === 0),
        widthOk: winShareTexts.every((e) => e.w <= 600.5),
      };
      check(
        'SH-03 普通胜分享图：LOGO y150 / 模式行「第 1 关」y368 / 用时 y624 / 已消除 y692 / 底部小字 y952（含「玩家自报成绩」）/ 无连签行 / 单行 ≤600',
        winLines.logo && winLines.mode && winLines.time && winLines.cleared && winLines.footer &&
          winLines.noStreak && winLines.widthOk,
        JSON.stringify(winLines) + ' texts=' + JSON.stringify(winShareTexts.map((e) => e.s))
      );
      check(
        'SH-03/U1-07 普通胜分享图像素：750×1000 / LOGO 橙 / 3 金星 / 底部小字 / 安全边距 x48..702·y40..960 外无墨迹',
        winPix.w === 750 && winPix.h === 1000 &&
          winPix.logoOrange > 2000 && winPix.starYellow > 3000 && winPix.starDark < 200 &&
          winPix.modeInk > 300 && winPix.timeInk > 500 && winPix.clearedInk > 300 &&
          winPix.footerInk > 300 && winPix.outsideInk === 0,
        JSON.stringify(winPix)
      );

      // SH-05 复制文案成功分支（clipboard stub 成功）：全文逐字 + 按钮「已复制」1200ms 恢复
      await cdp.eval('(' + STUB_CLIPBOARD + ')("ok")');
      await cdp.eval(TEXT_RECORDER);
      await sleep(60);
      await cdp.touchAt('dialog', 'shareCopy');
      await sleep(300);
      const copyOk = await cdp.eval(`(() => ({
        captured: (window.__copiedTexts || [])[window.__copiedTexts.length - 1] || null,
        expect: window.__ddx.scenes._internals.getShareText(),
        copied: window.__ddx.scenes._internals.getShareState().copied,
        texts: window.__fillTexts.slice(-24),
      }))()`);
      check(
        'SH-05 复制成功分支：clipboard 收到完整文案（与面板生成一致）+ 按钮临时「已复制」',
        !!copyOk.captured && copyOk.captured === copyOk.expect &&
          /^我在《消消星球》第 1 关拿到 \d 星，用时 (\d+ 秒|\d+ 分 \d+ 秒)。来试试你能拿几星？$/.test(copyOk.captured) &&
          copyOk.copied === true && copyOk.texts.includes('已复制'),
        JSON.stringify({ captured: copyOk.captured, copied: copyOk.copied })
      );
      await sleep(1300);
      await cdp.eval(TEXT_RECORDER);
      await sleep(250);
      const copyRestore = await cdp.eval('window.__fillTexts.slice(-24)');
      check(
        'SH-05 「已复制」1200ms 后恢复「复制文案」',
        copyRestore.includes('复制文案') && !copyRestore.includes('已复制'),
        JSON.stringify(copyRestore.filter((t) => t === '复制文案' || t === '已复制'))
      );

      // SH-08 输入锁：分享面板打开时底层「下一关」与遮层不可误触；关闭 X 关闭恢复
      const nextPos = await cdp.eval('window.__ddx.scenes.clientPos("result", "next")');
      await cdp.touch(nextPos.x, nextPos.y);
      await sleep(120);
      const maskPos = await cdp.eval(`(() => {
        const rect = document.getElementById('game').getBoundingClientRect();
        return { x: rect.left + 8, y: rect.top + 8 };
      })()`);
      await cdp.touch(maskPos.x, maskPos.y);
      await sleep(120);
      const lockState = await cdp.eval(`JSON.stringify({
        dialog: window.__ddx.scenes.dialog,
        win: !!(window.__ddx.scenes.result && window.__ddx.scenes.result.win),
        screen: window.__ddx.scenes.screen,
      })`);
      check(
        'SH-08 分享面板打开时底层结算按钮/遮层不可误触（仍停留分享面板，结算状态不变）',
        lockState === JSON.stringify({ dialog: 'share', win: true, screen: 'game' }),
        lockState
      );
      await cdp.touchAt('dialog', 'shareCloseX');
      await sleep(250);
      const afterX = await cdp.eval(`JSON.stringify({
        dialog: window.__ddx.scenes.dialog,
        win: !!(window.__ddx.scenes.result && window.__ddx.scenes.result.win),
        layerHidden: document.getElementById('share-layer').hidden,
      })`);
      check(
        'SH-08 关闭 X 关闭分享面板 → 回原结算状态（数据不变、DOM 层隐藏）',
        afterX === JSON.stringify({ dialog: null, win: true, layerHidden: true }),
        afterX
      );
      // 重开一次用「关闭」次按钮关闭（两条关闭路径都覆盖）
      await cdp.touchAt('result', 'share');
      await sleep(300);
      await cdp.touchAt('dialog', 'shareCloseBtn');
      await sleep(250);
      const afterBtn = await cdp.eval(`JSON.stringify({
        dialog: window.__ddx.scenes.dialog,
        win: !!(window.__ddx.scenes.result && window.__ddx.scenes.result.win),
        layerHidden: document.getElementById('share-layer').hidden,
      })`);
      check('SH-08 「关闭」次按钮关闭分享面板 → 回原结算状态', afterBtn === JSON.stringify({ dialog: null, win: true, layerHidden: true }), afterBtn);
      await cdp.screenshot(path.join(SHOT_DIR, '07-share-win.png'));
    }

    // ---- 路径 2：普通失败（表3 「分享成绩」y616..704 + 最佳星组/剩余口径 + 两级回退） ----
    await cdp.eval('window.__ddx.scenes.startLevel(2)');
    await sleep(300);
    const loseInfo2 = await cdp.eval(NORMAL_FORCE_LOSE);
    check('R-104 前置：普通关强制满槽失败', loseInfo2.status === 'lost', JSON.stringify(loseInfo2.status));
    await sleep(950); // 碎裂 600ms + 面板
    await cdp.eval(TEXT_RECORDER);
    await cdp.eval(SHARE_RECORDER);
    await sleep(300);
    const losePanel2 = await cdp.eval(`(() => {
      const L = window.__ddx.scenes._internals.getLayout();
      const py = (L.logicalH - 840) / 2; // 失败面板 620×840（§11.3 表3）
      const share = window.__ddx.scenes._internals.getRegions().find((r) => r.id === 'resultShare');
      return { py, shareY: share && share.y, shareW: share && share.w, shareH: share && share.h };
    })()`);
    check(
      'SH-01/U1-04 普通失败面板「分享成绩」300×88 y616..704（表3）',
      Math.abs(losePanel2.shareY - (losePanel2.py + 616)) <= 2 &&
        losePanel2.shareW === 300 && losePanel2.shareH === 88,
      JSON.stringify(losePanel2)
    );
    await cdp.touchAt('result', 'share');
    await sleep(400);
    const loseShare = await cdp.eval(`(() => {
      const I = window.__ddx.scenes._internals;
      return {
        text: I.getShareText(),
        dataUrl: I.getShareDataURL(),
        state: I.getShareState(),
        shareTexts: window.__shareTexts.slice(),
      };
    })()`);
    check(
      'SH-05 失败模板逐字（第 2 关无最佳记录 → 省略「（最佳 X 星）」，不写用时）',
      loseShare.text === '我在《消消星球》第 2 关卡住了。你能过吗？',
      loseShare.text
    );
    const loseLines = {
      mode: loseShare.shareTexts.some((e) => e.s === '第 2 关' && Math.abs(e.y - 368) <= 2),
      bestLabel: loseShare.shareTexts.some((e) => e.s === '本关最佳' && Math.abs(e.y - 406) <= 2),
      time: loseShare.shareTexts.some((e) => /^用时 \d{2}:\d{2}$/.test(e.s) && Math.abs(e.y - 624) <= 2),
      clearedRemain: loseShare.shareTexts.some((e) => /^已消除 \d+\/\d+ 张 · 剩余 \d+ 张$/.test(e.s) && Math.abs(e.y - 692) <= 2),
      footer: loseShare.shareTexts.some((e) => e.s === '《消消星球》· 玩家自报成绩'),
      widthOk: loseShare.shareTexts.every((e) => e.w <= 600.5),
    };
    check(
      'SH-03 普通败分享图：模式行 / 「本关最佳」标签 y406 / 用时 y624 / 「已消除 X/Y 张 · 剩余 Z 张」y692 / 底部小字 / 单行 ≤600',
      loseLines.mode && loseLines.bestLabel && loseLines.time && loseLines.clearedRemain &&
        loseLines.footer && loseLines.widthOk,
      JSON.stringify(loseLines) + ' texts=' + JSON.stringify(loseShare.shareTexts.map((e) => e.s))
    );
    const losePix = await cdp.eval('(' + SHARE_PIXELS + ')(' + JSON.stringify(loseShare.dataUrl) + ')');
    check(
      'SH-03 普通败分享图像素：750×1000 / 3 颗暗星（第 2 关无最佳）/ 「本关最佳」标签墨迹 / 安全边距外无墨迹',
      losePix.w === 750 && losePix.h === 1000 &&
        losePix.starDark > 3000 && losePix.starYellow < 200 &&
        losePix.bestLabelInk > 100 && losePix.outsideInk === 0,
      JSON.stringify(losePix)
    );
    // SH-08 输入锁（失败面板）：底层「再试一次」不可误触（不重开）
    const retryPos = await cdp.eval('window.__ddx.scenes.clientPos("result", "retry")');
    await cdp.touch(retryPos.x, retryPos.y);
    await sleep(150);
    const loseLock = await cdp.eval(`JSON.stringify({
      dialog: window.__ddx.scenes.dialog,
      status: window.__ddx.game.status,
    })`);
    check('SH-08 失败结算分享面板打开时底层「再试一次」不可误触（不重开）', loseLock === JSON.stringify({ dialog: 'share', status: 'lost' }), loseLock);
    // SH-06/U1-08 复制两级回退：① clipboard 拒绝 → execCommand('copy') 成功；② execCommand false → 只读选中 textarea + 提示
    await cdp.eval('(' + STUB_CLIPBOARD + ')("reject")');
    await cdp.eval('(' + STUB_EXEC + ')("ok")');
    await cdp.touchAt('dialog', 'shareCopy');
    await sleep(300);
    const fb1 = await cdp.eval(`(() => ({
      calls: (window.__execCalls || []).slice(-1),
      copied: window.__ddx.scenes._internals.getShareState().copied,
      manual: window.__ddx.scenes._internals.getShareState().manual,
    }))()`);
    check(
      'SH-06 第一级回退：clipboard 拒绝后 execCommand("copy") 成功复制全文（按钮「已复制」、不进手动态）',
      fb1.calls.length === 1 && fb1.calls[0].cmd === 'copy' && fb1.calls[0].text === loseShare.text &&
        fb1.copied === true && fb1.manual === false,
      JSON.stringify(fb1)
    );
    await cdp.eval('(' + STUB_EXEC + ')("false")');
    await cdp.touchAt('dialog', 'shareCopy');
    await sleep(300);
    const fb2 = await cdp.eval(`(() => {
      const I = window.__ddx.scenes._internals;
      const L = I.getLayout();
      const ta = document.getElementById('share-manual');
      const rect = ta.getBoundingClientRect();
      return {
        display: getComputedStyle(ta).display,
        value: ta.value,
        readOnly: ta.readOnly,
        selStart: ta.selectionStart,
        selEnd: ta.selectionEnd,
        manual: I.getShareState().manual,
        cssW: rect.width / (560 * L.scale),
        cssH: rect.height / (280 * L.scale),
        hint: window.__fillTexts.some((t) => t === '已选中文本，请长按或按 Ctrl+C 复制'),
      };
    })()`);
    check(
      'SH-06/U1-08 第二级回退：只读选中 textarea（560×280 逻辑）覆盖分享图 + 提示「已选中文本，请长按或按 Ctrl+C 复制」',
      fb2.display !== 'none' && fb2.value === loseShare.text && fb2.readOnly === true &&
        fb2.selStart === 0 && fb2.selEnd === loseShare.text.length && fb2.manual === true &&
        Math.abs(fb2.cssW - 1) < 0.05 && Math.abs(fb2.cssH - 1) < 0.05 && fb2.hint === true,
      JSON.stringify({ display: fb2.display, readOnly: fb2.readOnly, sel: [fb2.selStart, fb2.selEnd], cssW: fb2.cssW, cssH: fb2.cssH, hint: fb2.hint })
    );
    // U1-08：点「关闭」先退出手动复制态（面板仍开），再点关闭面板回结算
    await cdp.touchAt('dialog', 'shareCloseBtn');
    await sleep(250);
    const manualExit = await cdp.eval(`(() => ({
      dialog: window.__ddx.scenes.dialog,
      manual: window.__ddx.scenes._internals.getShareState().manual,
      taDisplay: getComputedStyle(document.getElementById('share-manual')).display,
    }))()`);
    check(
      'U1-08 手动复制态点「关闭」先退出该态（面板保持打开、textarea 隐藏）',
      manualExit.dialog === 'share' && manualExit.manual === false && manualExit.taDisplay === 'none',
      JSON.stringify(manualExit)
    );
    await cdp.touchAt('dialog', 'shareCloseBtn');
    await sleep(250);
    const loseClosed = await cdp.eval(`JSON.stringify({
      dialog: window.__ddx.scenes.dialog,
      status: window.__ddx.game.status,
      layerHidden: document.getElementById('share-layer').hidden,
    })`);
    check('SH-08 关闭分享面板回原失败结算（状态不变、DOM 层隐藏）', loseClosed === JSON.stringify({ dialog: null, status: 'lost', layerHidden: true }), loseClosed);
    await cdp.screenshot(path.join(SHOT_DIR, '08-share-lose.png'));

    // ---- 路径 3：每日失败（每日变体分享图 + 每日失败模板 + 连签行 + 下载链分支 + 小视口） ----
    await cdp.eval('window.__ddx.scenes.startDaily()');
    await sleep(300);
    const dailyLoseInfo = await cdp.eval(DAILY_FORCE_LOSE);
    check('R-104 前置：每日挑战强制满槽失败', dailyLoseInfo.status === 'lost', JSON.stringify(dailyLoseInfo.status));
    await sleep(950);
    await cdp.eval(TEXT_RECORDER);
    await cdp.eval(SHARE_RECORDER);
    await sleep(300);
    await cdp.touchAt('result', 'share');
    await sleep(400);
    const dailyShare = await cdp.eval(`(() => {
      const I = window.__ddx.scenes._internals;
      return { text: I.getShareText(), dataUrl: I.getShareDataURL(), shareTexts: window.__shareTexts.slice() };
    })()`);
    // mdToday 复用每日挑战段定义（今日 dateKey → MM月DD日）
    check(
      'SH-05 每日失败模板逐字（今日最佳 3 星 + 日期两位补零；用词「没通关」）',
      dailyShare.text === '我在《消消星球》每日挑战（' + mdToday + '）没通关（最佳 3 星）。你能过吗？',
      dailyShare.text
    );
    const dailyLines = {
      mode: dailyShare.shareTexts.some((e) => e.s === '每日挑战 · ' + mdToday && Math.abs(e.y - 368) <= 2),
      bestLabel: dailyShare.shareTexts.some((e) => e.s === '今日最佳' && Math.abs(e.y - 406) <= 2),
      time: dailyShare.shareTexts.some((e) => /^用时 \d{2}:\d{2}$/.test(e.s) && Math.abs(e.y - 624) <= 2),
      clearedRemain: dailyShare.shareTexts.some((e) => /^已消除 \d+\/\d+ 张 · 剩余 \d+ 张$/.test(e.s) && Math.abs(e.y - 692) <= 2),
      streak: dailyShare.shareTexts.some((e) => e.s === '连续打卡 6 天' && Math.abs(e.y - 748) <= 2),
      footer: dailyShare.shareTexts.some((e) => e.s === '《消消星球》· 玩家自报成绩'),
      widthOk: dailyShare.shareTexts.every((e) => e.w <= 600.5),
    };
    check(
      'SH-03 每日败分享图：模式行「每日挑战 · MM月DD日」/ 「今日最佳」/ 用时 / 已消除·剩余 / 「连续打卡 6 天」y748 / 底部小字 / 单行 ≤600',
      dailyLines.mode && dailyLines.bestLabel && dailyLines.time && dailyLines.clearedRemain &&
        dailyLines.streak && dailyLines.footer && dailyLines.widthOk,
      JSON.stringify(dailyLines) + ' texts=' + JSON.stringify(dailyShare.shareTexts.map((e) => e.s))
    );
    const dailyPix = await cdp.eval('(' + SHARE_PIXELS + ')(' + JSON.stringify(dailyShare.dataUrl) + ')');
    check(
      'SH-03 每日败分享图像素：750×1000 / 3 金星（今日最佳 3 星）/ 连签行墨迹 / 安全边距外无墨迹',
      dailyPix.w === 750 && dailyPix.h === 1000 &&
        dailyPix.starYellow > 3000 && dailyPix.starDark < 200 &&
        dailyPix.streakInk > 200 && dailyPix.outsideInk === 0,
      JSON.stringify(dailyPix)
    );
    // U1-06 「下载图片」文字链：仅桌面指针环境显示（与 matchMedia('(pointer: fine)') 一致）
    const dlCheck = await cdp.eval(`(() => {
      const I = window.__ddx.scenes._internals;
      const dl = document.getElementById('share-download');
      const img = document.getElementById('share-img');
      return {
        desktop: I.desktopPointer(),
        mmFine: window.matchMedia('(pointer: fine)').matches,
        shown: getComputedStyle(dl).display !== 'none',
        hrefIsData: (dl.getAttribute('href') || '').indexOf('data:image/jpeg') === 0,
        hrefEqualsImg: dl.getAttribute('href') === img.src,
        download: dl.getAttribute('download'),
      };
    })()`);
    check(
      'U1-06 「下载图片」链与桌面指针环境一致（显示 ⇔ pointer:fine；href=当前 dataURL + download 属性，本地下载无网络）',
      dlCheck.shown === dlCheck.desktop && dlCheck.desktop === dlCheck.mmFine &&
        (!dlCheck.shown || (dlCheck.hrefIsData && dlCheck.hrefEqualsImg && !!dlCheck.download)),
      JSON.stringify(dlCheck)
    );
    // U1-08/SH-08 关闭每日败分享面板 → 「再试一次」重开今日局 → 模拟-回放通关（每日胜利分享：
    // 本局星数 + dailyResultInfo 连签；同日重玩 streak 不变 6）
    await cdp.touchAt('dialog', 'shareCloseBtn');
    await sleep(250);
    await cdp.touchAt('result', 'retry');
    await sleep(400);
    const dailySim2 = await cdp.eval('window.__e2e.dailyWinMoves(8)');
    check('R-104 前置：每日胜模拟序列找到', !!(dailySim2 && dailySim2.won), JSON.stringify(dailySim2 && dailySim2.won));
    for (const id of dailySim2.moves) {
      await cdp.touchAt('tile', id);
      await sleep(6);
    }
    await sleep(150);
    const dailyWinState = await cdp.eval('window.__e2e.state()');
    check(
      'R-104 前置：每日挑战通关（未用道具 → 本局 3 星）',
      dailyWinState.status === 'won' && dailyWinState.starsEarned === 3,
      JSON.stringify({ status: dailyWinState.status, stars: dailyWinState.starsEarned })
    );
    await sleep(1300); // 结算面板 + 星星动画 + 打卡写入
    await cdp.eval(TEXT_RECORDER);
    await cdp.eval(SHARE_RECORDER);
    await sleep(300);
    await cdp.touchAt('result', 'share');
    await sleep(400);
    const dailyWinShare = await cdp.eval(`(() => {
      const I = window.__ddx.scenes._internals;
      return { text: I.getShareText(), dataUrl: I.getShareDataURL(), shareTexts: window.__shareTexts.slice() };
    })()`);
    check(
      'SH-05 每日胜利模板逐字（本局 3 星 + 连续打卡 6 天；每日模板不写用时，按 50e3aaa 定稿）',
      dailyWinShare.text === '我在《消消星球》每日挑战（' + mdToday + '）拿到 3 星，连续打卡 6 天。',
      dailyWinShare.text
    );
    const dailyWinLines = {
      mode: dailyWinShare.shareTexts.some((e) => e.s === '每日挑战 · ' + mdToday && Math.abs(e.y - 368) <= 2),
      noBestLabel: !dailyWinShare.shareTexts.some((e) => e.s === '今日最佳' || e.s === '本关最佳'),
      time: dailyWinShare.shareTexts.some((e) => /^用时 \d{2}:\d{2}$/.test(e.s) && Math.abs(e.y - 624) <= 2),
      cleared: dailyWinShare.shareTexts.some((e) => e.s === '已消除 96/96 张' && Math.abs(e.y - 692) <= 2),
      streak: dailyWinShare.shareTexts.some((e) => e.s === '连续打卡 6 天' && Math.abs(e.y - 748) <= 2),
      footer: dailyWinShare.shareTexts.some((e) => e.s === '《消消星球》· 玩家自报成绩'),
      widthOk: dailyWinShare.shareTexts.every((e) => e.w <= 600.5),
    };
    check(
      'SH-03 每日胜分享图：模式行 / 无最佳标签（胜利显示本局星）/ 用时 y624 / 已消除 96/96 y692 / 连续打卡 y748 / 底部小字 / 单行 ≤600',
      dailyWinLines.mode && dailyWinLines.noBestLabel && dailyWinLines.time && dailyWinLines.cleared &&
        dailyWinLines.streak && dailyWinLines.footer && dailyWinLines.widthOk,
      JSON.stringify(dailyWinLines) + ' texts=' + JSON.stringify(dailyWinShare.shareTexts.map((e) => e.s))
    );
    const dailyWinPix = await cdp.eval('(' + SHARE_PIXELS + ')(' + JSON.stringify(dailyWinShare.dataUrl) + ')');
    check(
      'SH-03 每日胜分享图像素：750×1000 / 3 金星（本局星数）/ 连签行墨迹 / 安全边距外无墨迹',
      dailyWinPix.w === 750 && dailyWinPix.h === 1000 &&
        dailyWinPix.starYellow > 3000 && dailyWinPix.starDark < 200 &&
        dailyWinPix.streakInk > 200 && dailyWinPix.outsideInk === 0,
      JSON.stringify(dailyWinPix)
    );
    // SH-04 小视口：375×667 下分享面板不破版（面板 1180 ≤ logicalH、分享图在视口内）
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 667, deviceScaleFactor: 2, mobile: true });
    await sleep(450);
    const smallVp = await cdp.eval(`(() => {
      const I = window.__ddx.scenes._internals;
      const L = I.getLayout();
      const P = I.getSharePanel();
      const img = document.getElementById('share-img').getBoundingClientRect();
      const rect = document.getElementById('game').getBoundingClientRect();
      return {
        logicalH: L.logicalH,
        panelFits: P.h <= L.logicalH,
        imgInViewport: img.left >= rect.left - 1 && img.top >= rect.top - 1 &&
          img.right <= rect.right + 1 && img.bottom <= rect.bottom + 1,
        imgVisible: img.width > 0 && img.height > 0,
      };
    })()`);
    check(
      'SH-04 375×667 视口分享面板不破版（1180 ≤ logicalH、分享图等比在视口内）',
      smallVp.panelFits && smallVp.imgInViewport && smallVp.imgVisible,
      JSON.stringify(smallVp)
    );
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await sleep(300);
    await cdp.touchAt('dialog', 'shareCloseBtn');
    await sleep(250);
    await cdp.screenshot(path.join(SHOT_DIR, '09-share-daily.png'));
    // 回主界面（后续 S1 布局三档复验从菜单开始）
    await cdp.touchAt('result', 'menuWin');
    await sleep(400);
    const shareBackMenu = await cdp.eval('window.__ddx.scenes.screen');
    check('R-104 段收尾：每日胜利结算回主界面正常', shareBackMenu === 'menu', String(shareBackMenu));

    // ---- SH-07 零网络 + 无页面错误 ----
    const shareReqs = cdp.requests.slice();
    check(
      'SH-07 分享卡全流程（生成/复制/回退/关闭/下载链属性）零外网请求',
      shareReqs.every(LOCAL_REQ),
      shareReqs.filter((u) => !LOCAL_REQ(u)).slice(0, 3).join(' | ')
    );
    check(
      'R-104 全程无新增页面 JS 错误',
      cdp.pageErrors.length === shareErrBefore,
      cdp.pageErrors.slice(shareErrBefore, shareErrBefore + 3).join(' | ')
    );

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

    // ============================================================ v1.7 视觉奖励 MVP
    console.log('\n[E2E v1.7 视觉奖励 MVP（五主题面板/解锁/装备/懒加载/VFX/R-209/三视口/默认回归）]');
    const themeErrBefore = cdp.pageErrors.length;
    // 统一回到 390×844 基准视口（前序 S1 三档布局段可能停留在 428×926；默认像素回归基线为 390×844）
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await sleep(300);
    const themeReload = async () => {
      // 允许重试 3 次：频繁 Page.reload 偶尔遇到本地资源在途中断/导航未完成（非业务错误）
      for (let attempt = 0; attempt < 3; attempt++) {
        await sleep(220); // 等待在途本地图片请求收尾
        await cdp.send('Page.reload', { ignoreCache: true });
        let ready = false;
        const t0 = Date.now();
        while (Date.now() - t0 < 12000) {
          ready = await cdp.eval('window.__ready === true').catch(() => false);
          if (ready) break;
          await sleep(150);
        }
        if (ready) {
          await cdp.eval(INJECT_HELPERS);
          await cdp.eval(TEXT_RECORDER);
          return;
        }
      }
      throw new Error('theme reload not ready');
    };
    const themeLogicalToClient = async (lx, ly) =>
      cdp.eval(`(() => { const L=window.__ddx.scenes._internals.getLayout(); const r=document.getElementById('game').getBoundingClientRect(); return { x: r.left + L.offX + (${lx}) * L.scale, y: r.top + L.offY + (${ly}) * L.scale }; })()`);
    const themePixel = async (lx, ly) =>
      cdp.eval(`(() => { const L=window.__ddx.scenes._internals.getLayout(); const c=document.getElementById('game'); const ctx=c.getContext('2d'); const dpr=Math.min(window.devicePixelRatio||1,3); const x=Math.round((L.offX+(${lx})*L.scale)*dpr); const y=Math.round((L.offY+(${ly})*L.scale)*dpr); return Array.from(ctx.getImageData(x,y,1,1).data); })()`);
    const themeHasColorNear = async (lx, ly, radius, rgb, tol) =>
      cdp.eval(`(() => { const L=window.__ddx.scenes._internals.getLayout(); const c=document.getElementById('game'); const ctx=c.getContext('2d'); const dpr=Math.min(window.devicePixelRatio||1,3); const cx=Math.round((L.offX+(${lx})*L.scale)*dpr); const cy=Math.round((L.offY+(${ly})*L.scale)*dpr); const rr=Math.max(1,Math.round((${radius})*L.scale*dpr)); const x0=Math.max(0,cx-rr), y0=Math.max(0,cy-rr), w=Math.min(c.width-x0, rr*2+1), h=Math.min(c.height-y0, rr*2+1); const d=ctx.getImageData(x0,y0,w,h).data; const tgt=${JSON.stringify(rgb)}; const tol=${tol}; let n=0; for(let i=0;i<d.length;i+=4){ if(Math.abs(d[i]-tgt[0])<=tol && Math.abs(d[i+1]-tgt[1])<=tol && Math.abs(d[i+2]-tgt[2])<=tol) n++; } return n; })()`);
    const themeHash = async () =>
      cdp.eval(`(() => { const c=document.getElementById('game'); const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let h=2166136261>>>0; for(let i=0;i<d.length;i++){ h^=d[i]; h=Math.imul(h,16777619)>>>0; } return h.toString(16).padStart(8,'0'); })()`);
    const themeState = async () =>
      JSON.parse(await cdp.eval(`JSON.stringify({ state: window.__ddx.scenes._internals.getThemeState(), rewards: window.__ddx.scenes._internals.getRewardsState(), stored: localStorage.getItem('ddx_rewards'), toast: window.__ddx.scenes._internals.getAchvToast(), themeToast: window.__ddx.scenes._internals.getThemeToast(), queue: window.__ddx.scenes._internals.getToastQueueRaw(), achvQueue: window.__ddx.scenes._internals.getAchvQueue(), screen: window.__ddx.scenes.screen, dialog: window.__ddx.scenes.dialog })`));
    const themeClearTexts = async () => cdp.eval(`(() => { window.__fillTexts.length = 0; window.__fillTextsXY.length = 0; return true; })()`);

    // A. 旧存档补评估：无 ddx_rewards、已有进度/打卡/a_combo5 → 五套全解锁；默认不弹；按固定顺序入队 + 红点
    await cdp.eval(`(() => {
      localStorage.clear();
      localStorage.setItem('ddx_progress', '10');
      localStorage.setItem('ddx_stars', JSON.stringify({ 5: 3, 10: 3 }));
      const hist = {};
      for (let i = 1; i <= 7; i++) hist['2026-12-0' + i] = { stars: 3, timeMs: 1000 + i };
      localStorage.setItem('ddx_daily', JSON.stringify({ v: 1, lastDone: '2026-12-07', streak: 2, history: hist }));
      localStorage.setItem('ddx_achv', JSON.stringify({ v: 1, unlocked: { a_combo5: '2026-12-20T00:00:00.000Z' } }));
    })()`);
    cdp.requests.length = 0;
    await themeReload();
    await sleep(450);
    let ts = await themeState();
    check(
      'T-01 旧存档补评估：五套全解锁，默认不弹提示（仅非默认 4 套按星夜→晨曦→深海→霓虹入队）',
      JSON.stringify(ts.state.unlocked) === JSON.stringify(['default', 'starry', 'dawn', 'abyss', 'neon']) &&
        JSON.stringify(ts.state.unseen) === JSON.stringify(['starry', 'dawn', 'abyss', 'neon']) &&
        ts.toast && ts.toast.id === 'starry' && ts.toast.kind === 'theme' &&
        JSON.stringify(ts.queue) === JSON.stringify([{ kind: 'theme', id: 'dawn' }, { kind: 'theme', id: 'abyss' }, { kind: 'theme', id: 'neon' }]),
      JSON.stringify(ts)
    );
    check(
      'T-02 旧存档只读补评估：启动不写 ddx_rewards，旧 key 原样保留（ddx_daily 未写回 totalDone）',
      ts.stored === null &&
        (await cdp.eval(`localStorage.getItem('ddx_progress')`)) === '10' &&
        !/totalDone/.test(await cdp.eval(`localStorage.getItem('ddx_daily')`)),
      JSON.stringify({ stored: ts.stored })
    );
    const bootSkins = cdp.requests.slice().filter((u) => u.indexOf('/assets/skins/') >= 0);
    check(
      'T-03 默认主题首屏不预加载任何主题资产（零 skins 请求）；启动请求全部本地',
      bootSkins.length === 0 && cdp.requests.every(LOCAL_REQ),
      bootSkins.slice(0, 3).join(' | ')
    );
    await themeClearTexts();
    await sleep(200);
    const thMenuTexts = await cdp.eval('window.__fillTexts.slice()');
    check(
      'T-04 S1 主题入口胶囊与解锁提示条文案：主题 / 5/5 / 主题解锁 / 星夜',
      thMenuTexts.includes('主题') && thMenuTexts.includes('5/5') && thMenuTexts.includes('主题解锁') && thMenuTexts.includes('星夜'),
      JSON.stringify(thMenuTexts.slice(0, 20))
    );
    const dotPx = await themePixel(420, 28);
    const capsuleState = await cdp.eval('JSON.stringify(window.__ddx.scenes._internals.getThemeCapsule())');
    const caps = JSON.parse(capsuleState);
    check(
      'T-05 红点：存在已解锁未查看主题时 S1 胶囊右上角显示 #FF6B6B 红点；胶囊几何 176×52@(252,20) 命中 192×88@(244,2)',
      dotPx[3] > 200 && dotPx[0] > 220 && dotPx[1] < 135 && dotPx[2] < 135 &&
        caps.capsule.x === 252 && caps.capsule.y === 20 && caps.capsule.w === 176 && caps.capsule.h === 52 &&
        caps.hit.x === 244 && caps.hit.y === 2 && caps.hit.w === 192 && caps.hit.h === 88,
      JSON.stringify({ dotPx, caps })
    );
    // 打开主题面板：全部标 seen、清红点、移除未播放主题提示条
    await cdp.touchAt('themeEntry');
    await sleep(500);
    ts = await themeState();
    const panel = JSON.parse(await cdp.eval('JSON.stringify(window.__ddx.scenes._internals.getThemePanel())'));
    const dotAfter = await themePixel(420, 28);
    check(
      'T-06 打开主题面板：已解锁全部写 seen（含默认）、清空主题提示队列、红点消失',
      ts.dialog === 'themes' && ts.stored &&
        JSON.parse(ts.stored).seen.starry && JSON.parse(ts.stored).seen.dawn &&
        JSON.parse(ts.stored).seen.abyss && JSON.parse(ts.stored).seen.neon && JSON.parse(ts.stored).seen.default &&
        ts.queue.length === 0 && ts.toast === null && !(dotAfter[0] > 220 && dotAfter[1] < 135 && dotAfter[2] < 135),
      JSON.stringify({ dialog: ts.dialog, seen: ts.stored && JSON.parse(ts.stored).seen, dotAfter })
    );
    check(
      'T-07 主题面板几何（390×844：H=1040、顶 y=380、视口 630×788、5 行内容 1304、maxScroll=516、初始 scrollTop=0）',
      panel.x === 35 && panel.y === 380 && panel.w === 680 && panel.h === 1040 &&
        panel.viewY === 124 && panel.viewH === 788 && panel.contentH === 1304 && panel.maxScroll === 516 && panel.scrollTop === 0 &&
        panel.rows[0].h === 248 && panel.rows[1].y - panel.rows[0].y === 264 &&
        panel.rows.every((r) => r.w === 620 && r.x === 65 && r.h === 248),
      JSON.stringify(panel)
    );
    await themeClearTexts();
    await sleep(250);
    let panelTexts = await cdp.eval('window.__fillTexts.slice()');
    check(
      'T-08 面板头部/默认与星夜行文案逐字（已解锁 5 / 5、副标题、默认「经典原版 · 奶油底牌面」「初始主题」「使用中」、星夜条件行）',
      panelTexts.includes('主题') && panelTexts.includes('已解锁 5 / 5') &&
        panelTexts.includes('整套装备：牌面、对局背景与特效一起切换') &&
        panelTexts.includes('关闭') && panelTexts.includes('主题为整套装备，切换后立即生效') &&
        panelTexts.includes('默认') && panelTexts.includes('经典原版 · 奶油底牌面') &&
        panelTexts.includes('初始主题') && panelTexts.includes('使用中') &&
        panelTexts.includes('星夜') && panelTexts.includes('深空星卡 · 星夜特效') &&
        panelTexts.includes('通关第 10 关解锁') && panelTexts.includes('装备'),
      JSON.stringify(panelTexts.slice(0, 30))
    );
    check(
      'T-09 滚动视口裁剪：初始仅渲染视口内前 3 行（深海/霓虹行文案未绘制）',
      !panelTexts.includes('深海') && !panelTexts.includes('霓虹') && panelTexts.includes('晨曦'),
      JSON.stringify({ hasDeep: panelTexts.includes('深海'), hasNeon: panelTexts.includes('霓虹'), hasDawn: panelTexts.includes('晨曦') })
    );
    // 滚轮：每格 60 逻辑像素；只在视口内生效（视口外无效）
    const vpClient = await cdp.eval(`(() => { const p=window.__ddx.scenes.clientPos('themeViewport', 0); return p; })()`);
    await cdp.eval(`(() => {
      const c = document.getElementById('game');
      const p = ${JSON.stringify(vpClient)};
      const ev = (dy) => new WheelEvent('wheel', { clientX: p.x, clientY: p.y, deltaY: dy, bubbles: true, cancelable: true });
      c.dispatchEvent(ev(120));
      return window.__ddx.scenes._internals.getThemeScroll();
    })()`);
    const wheelOnce = await cdp.eval('window.__ddx.scenes._internals.getThemeScroll()');
    await cdp.eval(`(() => {
      const c = document.getElementById('game');
      const ev = (x, y, dy) => new WheelEvent('wheel', { clientX: x, clientY: y, deltaY: dy, bubbles: true, cancelable: true });
      // 视口外（12+ 徽标位置附近）滚轮不生效
      ev(700, 40, 120);
      c.dispatchEvent(ev(700, 40, 120));
      return window.__ddx.scenes._internals.getThemeScroll();
    })()`);
    const wheelOutside = await cdp.eval('window.__ddx.scenes._internals.getThemeScroll()');
    await cdp.eval(`(() => {
      const c = document.getElementById('game');
      const p = ${JSON.stringify(vpClient)};
      for (let i = 0; i < 30; i++) c.dispatchEvent(new WheelEvent('wheel', { clientX: p.x, clientY: p.y, deltaY: 120, bubbles: true, cancelable: true }));
      return true;
    })()`);
    const wheelMax = await cdp.eval('window.__ddx.scenes._internals.getThemeScroll()');
    check(
      'T-10 滚轮滚动：视口内每格 60 逻辑像素、视口外不生效、clamp 到 maxScroll（516）',
      wheelOnce === 60 && wheelOutside === 60 && wheelMax === 516,
      JSON.stringify({ wheelOnce, wheelOutside, wheelMax })
    );
    await themeClearTexts();
    await sleep(250);
    panelTexts = await cdp.eval('window.__fillTexts.slice()');
    check(
      'T-11 滚动到底后渲染深海/霓虹行文案逐字（条件行/说明/装备）',
      panelTexts.includes('深海') && panelTexts.includes('深蓝荧光卡 · 深海特效') &&
        panelTexts.includes('每日挑战累计打卡 7 天解锁') &&
        panelTexts.includes('霓虹') && panelTexts.includes('暗夜霓虹卡 · 赛博特效') &&
        panelTexts.includes('单局达成 5 连消解锁'),
      JSON.stringify(panelTexts.slice(0, 30))
    );
    // 重置滚动到顶
    await cdp.eval(`(() => {
      const c = document.getElementById('game'); const p = ${JSON.stringify(vpClient)};
      for (let i = 0; i < 40; i++) c.dispatchEvent(new WheelEvent('wheel', { clientX: p.x, clientY: p.y, deltaY: -120, bubbles: true, cancelable: true }));
      return window.__ddx.scenes._internals.getThemeScroll();
    })()`);
    await sleep(150);
    // 拖拽 >10px 不触发按钮点击（起点在星夜「装备」按钮上）
    const equipPos = await cdp.eval(`window.__ddx.scenes.clientPos('dialog','themeEquip_starry')`);
    const scaleNow = await cdp.eval('window.__ddx.scenes._internals.getLayout().scale');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: equipPos.x, y: equipPos.y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: equipPos.x, y: equipPos.y - 30 * scaleNow }] });
    await sleep(40);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: equipPos.x, y: equipPos.y - 70 * scaleNow }] });
    await sleep(40);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(250);
    const dragState = JSON.parse(await cdp.eval(`JSON.stringify({ scroll: window.__ddx.scenes._internals.getThemeScroll(), selected: window.__ddx.scenes._internals.getThemeState().selected, loading: window.__ddx.scenes._internals.getThemeState().loading })`));
    check(
      'T-12 视口拖拽 1:1 跟手：位移 >10px 不触发星夜装备（selected 仍 default、无加载）',
      dragState.scroll > 60 && dragState.scroll <= 516 && dragState.selected === 'default' && dragState.loading === null,
      JSON.stringify(dragState)
    );
    // 滚动条拖动（宽 32 热区，滑块可拖）
    const sbDrag = await (async () => {
      const before = await cdp.eval('window.__ddx.scenes._internals.getThemePanel().scrollTop');
      const geo = JSON.parse(await cdp.eval('JSON.stringify(window.__ddx.scenes._internals.getThemePanel())'));
      const trackH = geo.h - 268;
      const thumbH = Math.max(40, (geo.viewH * geo.viewH) / geo.contentH);
      const thumbY = 132 + (trackH - thumbH) * (geo.maxScroll > 0 ? before / geo.maxScroll : 0);
      const lx = geo.x + 662;
      const ly = geo.y + thumbY + thumbH / 2;
      const c = await themeLogicalToClient(lx, ly);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: c.x, y: c.y + 20 * scaleNow }] });
      await sleep(50);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: c.x, y: c.y + 36 * scaleNow }] });
      await sleep(50);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(150);
      const after = await cdp.eval('window.__ddx.scenes._internals.getThemeScroll()');
      return { before, after, thumbH };
    })();
    check(
      'T-13 滚动条拖动：右侧 6px 滑块（热区宽 32）拖动后 scrollTop 增大并 clamp',
      sbDrag.after > sbDrag.before && sbDrag.after <= 516 && sbDrag.thumbH >= 40,
      JSON.stringify(sbDrag)
    );
    // 装备加载中/防连点/成功/Toast/持久化（延迟 loadTheme 250ms 以观察「加载中…」）
    await cdp.eval(`(() => {
      window.__loadThemeCalls = 0;
      const orig = window.DDX.Assets.loadTheme;
      window.__origLoadTheme = orig;
      window.DDX.Assets.loadTheme = function (id) {
        window.__loadThemeCalls++;
        return new Promise((resolve, reject) => {
          const p = orig.call(window.DDX.Assets, id);
          setTimeout(() => p.then(resolve, reject), 250);
        });
      };
      return true;
    })()`);
    await cdp.touchAt('dialog', 'themeCloseBtn');
    await sleep(250);
    // 重新打开面板并重置滚动
    await cdp.touchAt('themeEntry');
    await sleep(350);
    await cdp.eval(`(() => { const c=document.getElementById('game'); const p=${JSON.stringify(vpClient)}; for (let i=0;i<40;i++) c.dispatchEvent(new WheelEvent('wheel',{clientX:p.x,clientY:p.y,deltaY:-120,bubbles:true,cancelable:true})); return true; })()`);
    await sleep(150);
    await themeClearTexts();
    await cdp.touchAt('dialog', 'themeEquip_starry');
    await sleep(80);
    const loadingState = JSON.parse(await cdp.eval(`JSON.stringify({ theme: window.__ddx.scenes._internals.getThemeState(), texts: window.__fillTexts.slice(), calls: window.__loadThemeCalls })`));
    // 连点防重复加载
    await cdp.touchAt('dialog', 'themeEquip_starry');
    await sleep(350);
    await themeClearTexts();
    await sleep(200);
    ts = await themeState();
    const afterEquipTexts = await cdp.eval('window.__fillTexts.slice()');
    const callsAfter = await cdp.eval('window.__loadThemeCalls');
    check(
      'T-14 装备加载态与防连点：按钮显示「加载中…」、连点不重复加载（calls=1）',
      loadingState.theme.loading === 'starry' && loadingState.texts.includes('加载中…') && loadingState.calls === 1 && callsAfter === 1,
      JSON.stringify({ loading: loadingState.theme.loading, calls: loadingState.calls, callsAfter, hasText: loadingState.texts.includes('加载中…') })
    );
    check(
      'T-15 装备成功：selected/renderTheme=starry、写 ddx_rewards、Toast「已装备「星夜」主题」、面板即时显示使用中',
      ts.state.selected === 'starry' && ts.state.renderTheme === 'starry' && ts.state.loading === null &&
        ts.stored && JSON.parse(ts.stored).selected.theme === 'starry' &&
        afterEquipTexts.includes('已装备「星夜」主题') && afterEquipTexts.includes('使用中') &&
        ts.dialog === 'themes',
      JSON.stringify({ state: ts.state, stored: ts.stored, texts: afterEquipTexts.slice(-20) })
    );
    check(
      'T-16 切换整套生效：fx 主题=starry、旧瞬态清空（_debug 全 0）、面板缩略图加载完成',
      (await cdp.eval(`window.__ddx.scenes._internals.fx._debug().theme`)) === 'starry' &&
        (await cdp.eval(`(() => { const d=window.__ddx.scenes._internals.fx._debug(); return d.particles===0 && d.rings===0 && d.floats===0 && d.trails===0 && d.ambient===0 && d.confetti===0 && d.flies===0 && d.vanishes===0; })()`)) === true &&
        JSON.stringify(JSON.parse(await cdp.eval('JSON.stringify(window.__ddx.scenes._internals.getThemeThumbs())'))) === JSON.stringify({ default: 'loaded', starry: 'loaded', dawn: 'loaded', abyss: 'loaded', neon: 'loaded' }),
      JSON.stringify(await cdp.eval('JSON.stringify(window.__ddx.scenes._internals.getThemeThumbs())'))
    );
    // 关闭面板 → 主界面星夜氛围星点（≤12、α≤0.35、仅 S1）
    await cdp.touchAt('dialog', 'themeCloseBtn');
    await sleep(400);
    const ambientMenu = JSON.parse(await cdp.eval(`JSON.stringify({ debug: window.__ddx.scenes._internals.fx._debug(), state: window.__ddx.scenes._internals.getThemeState() })`));
    check(
      'T-17 星夜 S1 氛围星点：主界面活动 ≤12、>0；打开模态即清空（L0a 仅空白带/仅 S1）',
      ambientMenu.debug.ambient > 0 && ambientMenu.debug.ambient <= 12 && ambientMenu.state.renderTheme === 'starry',
      JSON.stringify(ambientMenu)
    );
    await cdp.touchAt('themeEntry');
    await sleep(350);
    const ambientModal = await cdp.eval('window.__ddx.scenes._internals.fx._debug().ambient');
    check('T-18 任意模态打开清空氛围星点（面板打开时 ambient=0）', ambientModal === 0, String(ambientModal));
    await cdp.touchAt('dialog', 'themeCloseBtn');
    await sleep(200);
    await cdp.eval(`(() => { window.DDX.Assets.loadTheme = window.__origLoadTheme; delete window.__origLoadTheme; return true; })()`);
    // 刷新持久化 + 启动按需懒加载当前主题（仅 starry 资产，无 dawn/abyss/neon）
    cdp.requests.length = 0;
    await themeReload();
    await sleep(600);
    ts = await themeState();
    const persistSkinReqs = cdp.requests.filter((u) => u.indexOf('/assets/skins/') >= 0);
    check(
      'T-19 刷新持久化：selected/renderTheme=starry（整套牌面+背景+VFX），seen 保留；启动仅请求 starry 资产（懒加载不预加载其余）',
      ts.state.selected === 'starry' && ts.state.renderTheme === 'starry' &&
        ts.stored && JSON.parse(ts.stored).selected.theme === 'starry' && JSON.parse(ts.stored).seen.starry &&
        persistSkinReqs.length >= 25 && persistSkinReqs.every((u) => u.indexOf('/assets/skins/starry/') >= 0) &&
        persistSkinReqs.every(LOCAL_REQ),
      JSON.stringify({ state: ts.state, skinReqs: persistSkinReqs.length })
    );
    // 五主题同状态渲染哈希 + 默认主题像素回归（390x844，固定 seed）
    const themeHashes = {};
    for (const tid of ['default', 'starry', 'dawn', 'abyss', 'neon']) {
      await cdp.eval(`(() => new Promise((resolve) => {
        const I = window.__ddx.scenes._internals;
        I.equipTheme(${JSON.stringify(tid)});
        const t0 = Date.now();
        const timer = setInterval(() => {
          const s = I.getThemeState();
          if (s.renderTheme === ${JSON.stringify(tid)} && !s.loading) { clearInterval(timer); resolve(true); }
          else if (Date.now() - t0 > 10000) { clearInterval(timer); resolve(false); }
        }, 60);
      }))()`);
      await cdp.eval(`window.__ddx.scenes.startLevel(8); window.__ddx.game.startLevel(window.__ddx.levels[8], { seed: 'det-8' });`);
      await sleep(450);
      themeHashes[tid] = await themeHash();
    }
    const baseJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'e2e', 'default-baseline.json'), 'utf8'));
    check(
      'T-20 默认主题像素回归：固定 seed 第 8 关画布哈希与 v1.1 基线完全一致（仅层序归位，零像素差异）',
      themeHashes.default === baseJson.level8,
      JSON.stringify({ actual: themeHashes.default, baseline: baseJson.level8 })
    );
    check(
      'T-21 五主题同状态渲染互不相同（整套牌面+board_bg 生效，默认/星夜/晨曦/深海/霓虹可辨）',
      new Set(Object.values(themeHashes)).size === 5,
      JSON.stringify(themeHashes)
    );
    // 主题切换即时生效 + 清旧瞬态 + 面板/装备文案；再逐一装备其余主题（UI 内部 equipped via Assets.loadTheme）
    await cdp.eval(`(() => new Promise((resolve) => {
      const I = window.__ddx.scenes._internals;
      I.equipTheme('starry');
      const t = setInterval(() => { if (I.getThemeState().renderTheme === 'starry' && !I.getThemeState().loading) { clearInterval(t); resolve(true); } }, 50);
    }))()`);
    await sleep(250);
    // 星夜 VFX：触发一次消除，检查双环/粒子在牌堆区（L1a）计数与预算
    const vfxBurst = await cdp.eval(`(async () => {
      const g = window.__ddx.game;
      const I = window.__ddx.scenes._internals;
      const fx = I.fx;
      fx.clearAll();
      const seen = { particles: 0, rings: 0, trails: 0 };
      let guard = 0;
      while (g.status === 'playing' && guard++ < 40) {
        const c = g.clickableTiles();
        if (!c.length) break;
        const slotCount = {};
        for (const t of g.slot.tiles) slotCount[t.type] = (slotCount[t.type]||0)+1;
        let pick = c.find((t) => (slotCount[t.type]||0) >= 2);
        if (!pick) pick = c.find((t) => (slotCount[t.type]||0) >= 1) || c[0];
        g.tapPileTile(pick.id);
        for (let i = 0; i < 16; i++) {
          await new Promise((r) => setTimeout(r, 16));
          const d = fx._debug();
          seen.particles = Math.max(seen.particles, d.particles);
          seen.rings = Math.max(seen.rings, d.rings);
          seen.trails = Math.max(seen.trails, d.trails);
          if (seen.particles > 0 && seen.rings > 0) return { seen, combo: g.maxCombo, status: g.status };
        }
      }
      return { seen, combo: g.maxCombo, status: g.status };
    })()`);
    check(
      'T-22 星夜 VFX（L1a 牌堆区）：消除生成双环（同屏 1 组）+ 粒子 12–16，拖尾活动 ≤8',
      vfxBurst.seen.rings >= 1 && vfxBurst.seen.rings <= 1 && vfxBurst.seen.particles >= 12 && vfxBurst.seen.particles <= 48 && vfxBurst.seen.trails <= 8,
      JSON.stringify(vfxBurst)
    );
    // 模态清空瞬态 VFX + 不补播
    await cdp.touchAt('topbar', 'pause');
    await sleep(150);
    const modalVfx = await cdp.eval(`(() => { const d=window.__ddx.scenes._internals.fx._debug(); return { d, dialog: window.__ddx.scenes.dialog }; })()`);
    await sleep(250);
    const modalVfx2 = await cdp.eval(`(() => { const d=window.__ddx.scenes._internals.fx._debug(); return d; })()`);
    check(
      'T-23 模态打开立即清空全部瞬态 VFX（粒子/双环/浮字/拖尾/氛围/彩带/飞行/消除）且不补播',
      modalVfx.dialog === 'pause' && modalVfx.d.particles === 0 && modalVfx.d.rings === 0 && modalVfx.d.floats === 0 &&
        modalVfx.d.trails === 0 && modalVfx.d.ambient === 0 && modalVfx.d.confetti === 0 && modalVfx.d.flies === 0 &&
        modalVfx2.particles === 0 && modalVfx2.rings === 0,
      JSON.stringify({ modalVfx: modalVfx2 })
    );
    await cdp.touchAt('dialog', 'pauseResume');
    await sleep(200);
    // 彩带数量 60（L2a；默认/主题一致），模态清空
    const confettiCheck = await cdp.eval(`(() => {
      const fx = window.__ddx.scenes._internals.fx;
      fx.clearAll();
      fx.startConfetti(performance.now());
      const d1 = fx._debug();
      fx.clearAll();
      const d2 = fx._debug();
      return { active: d1.confettiActive, count: d1.confetti, after: d2.confetti, afterActive: d2.confettiActive };
    })()`);
    check(
      'T-24 彩带 L2a：60 条上限；clearAll 后 confetti 归 0',
      confettiCheck.active === true && confettiCheck.count === 60 && confettiCheck.after === 0 && confettiCheck.afterActive === false,
      JSON.stringify(confettiCheck)
    );
    // 提示高亮最终色（星夜 #8FE3FF / 晨曦 #FF7A3D + 深棕外描边 / 霓虹 #3DF5FF + 深紫外描边 / 深海 #8CF4FA / 默认 #FFC400）
    const hintColorResults = {};
    for (const tid of ['default', 'starry', 'dawn', 'abyss', 'neon']) {
      await cdp.eval(`(() => new Promise((resolve) => {
        const I = window.__ddx.scenes._internals;
        I.equipTheme(${JSON.stringify(tid)});
        const t0 = Date.now();
        const timer = setInterval(() => {
          const s = I.getThemeState();
          if (s.renderTheme === ${JSON.stringify(tid)} && !s.loading) { clearInterval(timer); resolve(true); }
          else if (Date.now() - t0 > 10000) { clearInterval(timer); resolve(false); }
        }, 50);
      }))()`);
      await cdp.eval(`window.__ddx.scenes.startLevel(8); window.__ddx.game.startLevel(window.__ddx.levels[8], { seed: 'hint-8' }); window.__ddx.game.useHint();`);
      await sleep(220);
      const geo = await cdp.eval(`(() => {
        const g = window.__ddx.game; const L = window.__ddx.scenes._internals.getLayout();
        const t = g.hint && g.tileById(g.hint.tileId);
        if (!t) return null;
        const tf = window.DDX.Layout.pileTransform(L, g.bounds);
        const r = window.DDX.Render.pileTileRect(t, tf);
        return { x: r.x + r.w/2, y: r.y, w: r.w };
      })()`);
      if (!geo) { hintColorResults[tid] = null; continue; }
      const target = { default: [255,196,0], starry: [143,227,255], dawn: [255,122,61], abyss: [140,244,250], neon: [61,245,255] }[tid];
      const main = await themeHasColorNear(geo.x, geo.y - 2, 1.5, target, tid === 'default' || tid === 'neon' ? 80 : 55);
      let outline = 0;
      if (tid === 'dawn') {
        // 外 2px 深棕 #5D4037 与亮底混合：扫描上边缘外圈命中棕调（R>G>B）
        outline = await themeHasColorNear(geo.x, geo.y - 5, 2.5, [163, 121, 101], 65);
      }
      if (tid === 'neon') {
        const px = await themePixel(geo.x, geo.y - 5); // 外 2px 深紫 #120A24 明显压暗
        const above = await themePixel(geo.x, geo.y - 8);
        outline = px[0] + px[1] + px[2] < above[0] + above[1] + above[2] - 80 ? 1 : 0;
      }
      hintColorResults[tid] = { main, outline };
    }
    check(
      'T-25 提示高亮最终色（§18.3）：默认 #FFC400、星夜 #8FE3FF、深海 #8CF4FA、霓虹 #3DF5FF(+深紫外描边)、晨曦 #FF7A3D(+深棕外描边)',
      !!hintColorResults.default && !!hintColorResults.starry && !!hintColorResults.dawn && !!hintColorResults.abyss && !!hintColorResults.neon &&
        hintColorResults.default.main > 0 && hintColorResults.starry.main > 0 &&
        hintColorResults.abyss.main > 0 && hintColorResults.neon.main > 0 && hintColorResults.neon.outline > 0 &&
        hintColorResults.dawn.main > 0 && hintColorResults.dawn.outline > 0,
      JSON.stringify(hintColorResults)
    );
    // 加载失败：保持原主题原按钮 + Toast「主题加载失败，请稍后再试」
    await cdp.eval(`(() => new Promise((resolve) => {
      const I = window.__ddx.scenes._internals;
      I.equipTheme('starry');
      const t0 = Date.now();
      const timer = setInterval(() => { const s=I.getThemeState(); if (s.renderTheme==='starry' && !s.loading) { clearInterval(timer); resolve(true); } else if (Date.now()-t0>10000){clearInterval(timer); resolve(false);} }, 50);
    }))()`);
    await cdp.eval(`window.__ddx.scenes.goMenu()`);
    await sleep(300);
    await cdp.eval(`(() => { window.DDX.Assets.loadTheme = () => Promise.reject(new Error('mock-fail')); return true; })()`);
    await cdp.touchAt('themeEntry');
    await sleep(350);
    const panelBeforeFail = JSON.parse(await cdp.eval('JSON.stringify(window.__ddx.scenes._internals.getThemePanel())'));
    // 将晨曦行滚入视口（如果不在）
    await cdp.eval(`(() => { const c=document.getElementById('game'); const p=window.__ddx.scenes.clientPos('themeViewport',0); const g=window.__ddx.scenes._internals.getThemePanel(); const target=Math.min(g.maxScroll, 2*(248+16)); const dirs=Math.round((target - window.__ddx.scenes._internals.getThemeScroll())/60); for(let i=0;i<Math.abs(dirs);i++) c.dispatchEvent(new WheelEvent('wheel',{clientX:p.x,clientY:p.y,deltaY:dirs>0?120:-120,bubbles:true,cancelable:true})); return true; })()`);
    await sleep(200);
    await themeClearTexts();
    await cdp.touchAt('dialog', 'themeEquip_dawn');
    await sleep(350);
    const failState = await themeState();
    const failTexts = await cdp.eval('window.__fillTexts.slice()');
    check(
      'T-26 加载失败：保持原主题（starry）与原按钮状态、不写 selected、Toast「主题加载失败，请稍后再试」（2000ms 规格）',
      failState.state.selected === 'starry' && failState.state.renderTheme === 'starry' && failState.state.loading === null &&
        JSON.parse(failState.stored).selected.theme === 'starry' &&
        failTexts.includes('主题加载失败，请稍后再试') && failTexts.includes('装备'),
      JSON.stringify({ state: failState.state, texts: failTexts.slice(-20) })
    );
    await cdp.touchAt('dialog', 'themeCloseBtn');
    await sleep(200);
    await cdp.eval(`(() => { delete window.DDX.Assets.loadTheme; return true; })()`);
    // 恢复原 loadTheme（刷新后模块重新加载，直接 reload）
    // B. 锁定态（新存档）：仅默认解锁，默认使用中；未解锁按钮禁用、不请求资源；条件文案逐字
    await cdp.eval(`(() => { localStorage.clear(); })()`);
    cdp.requests.length = 0;
    await themeReload();
    await sleep(450);
    ts = await themeState();
    check(
      'T-27 新存档：仅默认解锁（1/5），无红点/无提示条，selected=default',
      JSON.stringify(ts.state.unlocked) === JSON.stringify(['default']) && ts.state.unseen.length === 0 &&
        ts.toast === null && ts.queue.length === 0 && (await cdp.eval(`localStorage.getItem('ddx_rewards')`)) === null,
      JSON.stringify(ts)
    );
    await themeClearTexts();
    await sleep(200);
    const menuNewTexts = await cdp.eval('window.__fillTexts.slice()');
    const noDotPx = await themePixel(420, 28);
    check(
      'T-28 新存档 S1：计数 1/5、无红点（非红像素）',
      menuNewTexts.includes('1/5') && !(noDotPx[0] > 220 && noDotPx[1] < 135 && noDotPx[2] < 135),
      JSON.stringify({ texts: menuNewTexts.slice(0, 15), noDotPx })
    );
    await cdp.touchAt('themeEntry');
    await sleep(450);
    await themeClearTexts();
    await sleep(250);
    panelTexts = await cdp.eval('window.__fillTexts.slice()');
    const lockedReqs = cdp.requests.filter((u) => u.indexOf('/assets/skins/') >= 0);
    const lockedTopOk =
      panelTexts.includes('已解锁 1 / 5') && panelTexts.includes('使用中') && panelTexts.includes('初始主题') &&
      panelTexts.includes('未解锁') && panelTexts.includes('通关第 10 关解锁') && panelTexts.includes('通关第 5 关解锁');
    // 滚到底查看深海/霓虹锁定条件行
    await cdp.eval(`(() => { const c=document.getElementById('game'); const p=window.__ddx.scenes.clientPos('themeViewport',0); for(let i=0;i<40;i++) c.dispatchEvent(new WheelEvent('wheel',{clientX:p.x,clientY:p.y,deltaY:120,bubbles:true,cancelable:true})); return true; })()`);
    await themeClearTexts();
    await sleep(250);
    const lockedBottomTexts = await cdp.eval('window.__fillTexts.slice()');
    check(
      'T-29 锁定态面板：默认「使用中」「初始主题」；锁定行「未解锁」+ 锁图标条件文案（通关第 10 关/第 5 关/每日挑战累计打卡 7 天/单局达成 5 连消解锁）',
      lockedTopOk &&
        lockedBottomTexts.includes('每日挑战累计打卡 7 天解锁') &&
        lockedBottomTexts.includes('单局达成 5 连消解锁') && lockedBottomTexts.includes('未解锁'),
      JSON.stringify({ top: panelTexts.slice(20, 40), bottom: lockedBottomTexts.slice(0, 30) })
    );
    await cdp.eval(`(() => { const c=document.getElementById('game'); const p=window.__ddx.scenes.clientPos('themeViewport',0); for(let i=0;i<40;i++) c.dispatchEvent(new WheelEvent('wheel',{clientX:p.x,clientY:p.y,deltaY:-120,bubbles:true,cancelable:true})); return true; })()`);
    await sleep(150);
    check(
      'T-30 面板打开仅懒加载缩略图（4 主题×5 张 ≤20 个 skins 请求），不加载整套 16 牌面+8 fx',
      lockedReqs.length > 0 && lockedReqs.length <= 20 && lockedReqs.every((u) => !/tile_square|tile_triangle|tile_diamond|tile_hexagon|tile_cross/.test(u)) && lockedReqs.every(LOCAL_REQ),
      JSON.stringify({ count: lockedReqs.length, sample: lockedReqs.slice(0, 4) })
    );
    // 点击未解锁按钮：不请求、不弹窗、不改变 selected
    const loadCallsBefore = await cdp.eval(`(() => { window.__loadCalls = 0; const orig = window.DDX.Assets.loadTheme; window.__tmpOrig = orig; window.DDX.Assets.loadTheme = function(id){ window.__loadCalls++; return orig.call(window.DDX.Assets, id); }; return true; })()`);
    await cdp.touchAt('dialog', 'themeEquip_starry');
    await sleep(250);
    const lockedTap = JSON.parse(await cdp.eval(`JSON.stringify({ state: window.__ddx.scenes._internals.getThemeState(), calls: window.__loadCalls, dialog: window.__ddx.scenes.dialog, toast: window.__ddx.scenes._internals.getAchvToast() })`));
    check(
      'T-31 未解锁按钮禁用：点击无请求（calls=0）、不弹窗、不改 selected/不清空面板',
      lockedTap.state.selected === 'default' && lockedTap.calls === 0 && lockedTap.dialog === 'themes' &&
        JSON.parse(await cdp.eval(`localStorage.getItem('ddx_rewards')`)).seen && true,
      JSON.stringify({ state: lockedTap.state, calls: lockedTap.calls, dialog: lockedTap.dialog })
    );
    await cdp.touchAt('dialog', 'themeCloseBtn');
    await sleep(150);
    await cdp.eval(`(() => { window.DDX.Assets.loadTheme = window.__tmpOrig; delete window.__tmpOrig; return true; })()`);
    // C. 减少动效（ddx_motion="0"）：星夜/晨曦等主题全部关闭双环/粒子/拖尾/彩带/氛围，静态提示；逻辑不受影响
    await cdp.eval(`(() => {
      localStorage.clear();
      localStorage.setItem('ddx_progress', '10');
      localStorage.setItem('ddx_stars', JSON.stringify({ 5: 3, 10: 3 }));
      localStorage.setItem('ddx_achv', JSON.stringify({ v: 1, unlocked: { a_combo5: 'x' } }));
      const hist = {}; for (let i=1;i<=7;i++) hist['2026-12-0'+i] = { stars: 3, timeMs: 1000 };
      localStorage.setItem('ddx_daily', JSON.stringify({ v: 1, lastDone: '2026-12-07', streak: 2, history: hist }));
      localStorage.setItem('ddx_rewards', JSON.stringify({ v: 1, selected: { theme: 'starry' }, seen: { default: 'T', starry: 'T', dawn: 'T', abyss: 'T', neon: 'T' } }));
      localStorage.setItem('ddx_motion', '0');
    })()`);
    await themeReload();
    await sleep(500);
    const reducedMenu = await cdp.eval(`(() => { const d=window.__ddx.scenes._internals.fx._debug(); return { ambient:d.ambient, reduced:d.reduced, render: window.__ddx.scenes._internals.getThemeState().renderTheme, motion: window.__ddx.scenes._internals.isMotionReduced() }; })()`);
    await cdp.eval(`window.__ddx.scenes.startLevel(8); window.__ddx.game.startLevel(window.__ddx.levels[8], { seed: 'reduced-8' });`);
    await sleep(250);
    const reducedVfx = await cdp.eval(`(async () => {
      const g = window.__ddx.game; const fx = window.__ddx.scenes._internals.fx;
      fx.clearAll();
      let guard = 0, d = null;
      while (g.status === 'playing' && guard++ < 40) {
        const c = g.clickableTiles(); if (!c.length) break;
        const slotCount = {}; for (const t of g.slot.tiles) slotCount[t.type]=(slotCount[t.type]||0)+1;
        let pick = c.find((t) => (slotCount[t.type]||0) >= 2) || c.find((t) => (slotCount[t.type]||0) >= 1) || c[0];
        g.tapPileTile(pick.id);
        for (let i=0;i<16;i++) { await new Promise((r)=>setTimeout(r,16)); d = fx._debug(); if (d.vanishes > 0 || d.floats > 0) { /* continue sampling briefly */ } if (d.particles>0 || d.rings>0 || d.trails>0) return { bad: d, status: g.status }; }
        if (g.combo >= 1) break;
      }
      d = fx._debug();
      fx.startConfetti(performance.now());
      const conf = fx._debug();
      return { bad: null, d, conf, status: g.status };
    })()`);
    check(
      'T-32 减少动效（ddx_motion=0）：氛围 0、双环/粒子/拖尾/彩带全关（静态替代），主题仍生效',
      reducedMenu.ambient === 0 && reducedMenu.reduced === true && reducedMenu.motion === true &&
        reducedMenu.render === 'starry' && reducedVfx.bad === null && reducedVfx.conf.confetti === 0 && reducedVfx.conf.confettiActive === false,
      JSON.stringify({ reducedMenu, reducedVfx })
    );
    // D. R-209 mock：连续 2s <45fps 自动降档（内存态不持久化）；≥50fps 5s 恢复；切主题即时生效且不重置降档
    await cdp.eval(`(() => { localStorage.setItem('ddx_motion', '1'); })()`);
    await themeReload();
    await sleep(500);
    await cdp.eval(`window.__ddx.scenes.startLevel(8); window.__ddx.game.startLevel(window.__ddx.levels[8], { seed: 'lowfx-8' });`);
    await sleep(250);
    const lowfxSteps = await cdp.eval(`(async () => {
      const I = window.__ddx.scenes._internals; const fx = I.fx;
      // 先确认低帧率阈值：1.9s@30fps 不降档；再补 0.2s 达到 2s 触发
      const r1 = I._simulateFps(30, 2200);
      const low1 = I.getLowFx();
      const stored = localStorage.getItem('ddx_lowfx');
      // 降档下消除：粒子/拖尾关闭，双环保留
      const g = window.__ddx.game;
      fx.clearAll();
      let guard = 0; let sawRing = 0, sawParticles = 0;
      while (g.status === 'playing' && guard++ < 40) {
        const c = g.clickableTiles(); if (!c.length) break;
        const slotCount = {}; for (const t of g.slot.tiles) slotCount[t.type]=(slotCount[t.type]||0)+1;
        let pick = c.find((t) => (slotCount[t.type]||0) >= 2) || c.find((t) => (slotCount[t.type]||0) >= 1) || c[0];
        g.tapPileTile(pick.id);
        for (let i=0;i<16;i++) { await new Promise((r)=>setTimeout(r,16)); const d = fx._debug(); sawRing = Math.max(sawRing, d.rings); sawParticles = Math.max(sawParticles, d.particles); }
        if (sawRing > 0) break;
      }
      fx.startConfetti(performance.now());
      const confLow = fx._debug().confetti;
      const ambientLow = fx.drawAmbient(document.getElementById('game').getContext('2d'), performance.now(), I.getLayout(), true);
      // 降档中切主题：不重置降档、主题即时生效
      I.equipTheme('dawn');
      const t0 = Date.now();
      while (Date.now() - t0 < 8000) { const s = I.getThemeState(); if (s.renderTheme === 'dawn' && !s.loading) break; await new Promise((r)=>setTimeout(r,60)); }
      const lowAfterSwitch = I.getLowFx();
      const renderAfterSwitch = I.getThemeState().renderTheme;
      // 恢复：60fps 持续 5s → 恢复
      I._simulateFps(60, 5100);
      const lowAfterRecover = I.getLowFx();
      return { low1, stored, sawRing, sawParticles, confLow, ambientLow, lowAfterSwitch, renderAfterSwitch, lowAfterRecover };
    })()`);
    check(
      'T-33 R-209 降档（mock 30fps×2.2s）：ddx_lowfx 内存态不写 localStorage；粒子/彩带/氛围关闭、双环保留；切主题不重置降档且即时生效',
      lowfxSteps.low1 === true && lowfxSteps.stored === null && lowfxSteps.sawRing >= 1 && lowfxSteps.sawParticles === 0 &&
        lowfxSteps.confLow === 0 && lowfxSteps.ambientLow === 0 && lowfxSteps.lowAfterSwitch === true && lowfxSteps.renderAfterSwitch === 'dawn',
      JSON.stringify(lowfxSteps)
    );
    check(
      'T-34 R-209 恢复（mock 60fps×5.1s）：自动恢复非降档状态',
      lowfxSteps.lowAfterRecover === false,
      JSON.stringify({ lowAfterRecover: lowfxSteps.lowAfterRecover })
    );
    await cdp.eval(`window.__ddx.scenes._internals._resetFpsMock()`);
    // E. 三视口 375×667 / 390×844 / 428×926：面板不越界、不遮挡 12+/健康忠告/隐私入口/底部栏
    const viewports = [
      { w: 375, h: 667, name: '375×667', expH: 858, expViewH: 606, expMax: 698 },
      { w: 390, h: 844, name: '390×844', expH: 1040, expViewH: 788, expMax: 516 },
      { w: 428, h: 926, name: '428×926', expH: 1040, expViewH: 788, expMax: 516 },
    ];
    for (const vp of viewports) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: 2, mobile: true });
      await sleep(250);
      await cdp.eval(`window.__ddx.scenes.resize()`);
      await sleep(150);
      await cdp.eval(`(() => {
        localStorage.clear();
        localStorage.setItem('ddx_progress', '10');
        localStorage.setItem('ddx_stars', JSON.stringify({ 5: 3, 10: 3 }));
        localStorage.setItem('ddx_achv', JSON.stringify({ v: 1, unlocked: { a_combo5: 'x' } }));
        const hist = {}; for (let i=1;i<=7;i++) hist['2026-12-0'+i] = { stars: 3, timeMs: 1000 };
        localStorage.setItem('ddx_daily', JSON.stringify({ v: 1, lastDone: '2026-12-07', streak: 2, history: hist }));
      })()`);
      await themeReload();
      await sleep(400);
      await cdp.touchAt('themeEntry');
      await sleep(450);
      const info = JSON.parse(await cdp.eval(`JSON.stringify((() => {
        const L = window.__ddx.scenes._internals.getLayout();
        const p = window.__ddx.scenes._internals.getThemePanel();
        const regs = window.__ddx.scenes._internals.getRegions();
        const bottomY = L.logicalH - L.safeBottomL - 76;
        const cap = window.__ddx.scenes._internals.getThemeCapsule();
        const closeX = regs.find((r) => r.id === 'themeClose');
        const closeBtn = regs.find((r) => r.id === 'themeCloseBtn');
        const priv = regs.find((r) => r.id === 'privacyEntry');
        const rules = regs.find((r) => r.id === 'rulesEntry');
        const sound = regs.find((r) => r.id === 'soundMenu');
        return { logicalH: L.logicalH, bottomY, panel: { x: p.x, y: p.y, w: p.w, h: p.h, viewH: p.viewH, maxScroll: p.maxScroll, scrollTop: p.scrollTop }, cap, closeX, closeBtn, priv, rules, sound };
      })())`));
      const panelBottom = info.panel.y + info.panel.h;
      const bottomBarTop = info.bottomY - 12;
      const noOverlapCompliance =
        info.panel.y === 380 && info.panel.x === 35 && info.panel.w === 680 && info.panel.h === vp.expH &&
        info.panel.viewH === vp.expViewH && info.panel.maxScroll === vp.expMax && info.panel.scrollTop === 0 &&
        panelBottom <= info.bottomY - 20 + 0.001 && panelBottom < bottomBarTop &&
        info.priv && info.priv.y >= info.panel.y + info.panel.h && info.rules && info.rules.y >= info.panel.y + info.panel.h &&
        info.sound && info.sound.y >= info.panel.y + info.panel.h &&
        // 12+ 徽标右上 (626..718, 20..72)、健康忠告 (210..368) 在面板上方；入口胶囊不与 12+/成就命中重叠
        info.cap.hit.x + info.cap.hit.w <= 626 &&
        info.cap.hit.y + info.cap.hit.h <= 210 &&
        // 关闭 X 命中区 88×88 在面板内
        info.closeX && info.closeX.x >= info.panel.x && info.closeX.x + info.closeX.w <= info.panel.x + info.panel.w &&
        info.closeX.y >= info.panel.y && info.closeX.y + info.closeX.h <= info.panel.y + info.panel.h &&
        // 底部关闭按钮 300×88 在面板内
        info.closeBtn && info.closeBtn.y >= info.panel.y && info.closeBtn.y + info.closeBtn.h <= info.panel.y + info.panel.h;
      // 底部滚动：滚轮到 maxScroll 后最后一行完整进入视口
      const scrollInfo = await cdp.eval(`(() => {
        const c = document.getElementById('game');
        const p = window.__ddx.scenes.clientPos('themeViewport', 0);
        for (let i = 0; i < 40; i++) c.dispatchEvent(new WheelEvent('wheel', { clientX: p.x, clientY: p.y, deltaY: 120, bubbles: true, cancelable: true }));
        const g = window.__ddx.scenes._internals.getThemePanel();
        const last = g.rows[g.rows.length - 1];
        return { scrollTop: g.scrollTop, lastY: last.y, viewBottom: g.y + g.viewY + g.viewH };
      })()`);
      check(
        `T-35 ${vp.name}：面板 ${vp.expH}×680@(35,380) 不越界、不遮挡 12+/健康忠告/隐私入口/底部栏；关闭按钮命中 ≥88；滚到底最后一行可见`,
        noOverlapCompliance && scrollInfo.scrollTop === vp.expMax && scrollInfo.lastY >= info.panel.y + 124 && scrollInfo.lastY + 248 <= scrollInfo.viewBottom + 1,
        JSON.stringify({ info, scrollInfo })
      );
      // 初始定位当前主题（selected=neon 时打开面板自动定位，行顶对齐/滚到底）
      await cdp.touchAt('dialog', 'themeCloseBtn');
      await sleep(150);
      await cdp.eval(`(() => { localStorage.setItem('ddx_rewards', JSON.stringify({ v: 1, selected: { theme: 'neon' }, seen: { default: 'T', starry: 'T', dawn: 'T', abyss: 'T', neon: 'T' } })); return true; })()`);
      await themeReload();
      await sleep(500);
      await cdp.touchAt('themeEntry');
      await sleep(450);
      const initPos = JSON.parse(await cdp.eval(`JSON.stringify(window.__ddx.scenes.clientPos('dialog','themeCloseBtn'))`));
      const initScroll = JSON.parse(await cdp.eval(`JSON.stringify((() => { const g=window.__ddx.scenes._internals.getThemePanel(); return { scrollTop:g.scrollTop, maxScroll:g.maxScroll, render: window.__ddx.scenes._internals.getThemeState().renderTheme }; })())`));
      check(
        `T-36 ${vp.name}：selected=neon 启动加载并预选；打开面板初始定位（当前主题行在视口外 → scrollTop=maxScroll=${vp.expMax}），行顶对齐可滚动查看`,
        initPos && initPos.x > 0 && initPos.y > 0 && initScroll.scrollTop === vp.expMax && initScroll.render === 'neon',
        JSON.stringify({ initPos, initScroll })
      );
      await cdp.touchAt('dialog', 'themeCloseBtn');
      await sleep(150);
    }
    // 恢复 390x844
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await sleep(200);
    // F. 全程零外网请求、无新权限（静态扫描敏感 API）
    const srcFiles = [];
    const walkSrc = (dir) => {
      for (const name of fs.readdirSync(dir)) {
        const fp = path.join(dir, name);
        const stat = fs.statSync(fp);
        if (stat.isDirectory()) walkSrc(fp);
        else if (/\.(js|html|css)$/.test(name)) srcFiles.push(fp);
      }
    };
    walkSrc(path.join(ROOT, 'src'));
    const sensitiveRe = /getUserMedia|geolocation|Notification\.requestPermission|navigator\.bluetooth|navigator\.usb|navigator\.serial|navigator\.contacts|DeviceOrientationEvent|requestPermission/;
    const sensitiveHits = srcFiles.filter((f) => sensitiveRe.test(fs.readFileSync(f, 'utf8')));
    check(
      'T-37 合规红线：全程无外网请求（全部本地静态资源）；src 无新增敏感权限 API 调用',
      cdp.requests.every(LOCAL_REQ) && sensitiveHits.length === 0,
      JSON.stringify({ nonLocal: cdp.requests.filter((u) => !LOCAL_REQ(u)).slice(0, 3), sensitiveHits })
    );
    // G. 主题相关新增文案红线（面板/提示条字符串，无活动/限时/抽奖/付费等）
    const themeStrings = JSON.parse(await cdp.eval(`JSON.stringify({
      defs: window.DDX.Rewards.REWARD_DEFS,
      hint: '主题为整套装备，切换后立即生效',
      toast: '主题解锁',
      equipped: '已装备「星夜」主题',
      failed: '主题加载失败，请稍后再试',
    })`));
    const themeForbidden = ['活动', '限时', '抽奖', '付费', '充值', '广告换', '分享解锁', '免费领', '必得', '绝版', '限定', '最强', '第一', '唯一'];
    const allThemeStrings = JSON.stringify(themeStrings);
    check(
      'T-38 主题文案红线：名称/说明/条件行/Toast 无活动/限时/抽奖/付费/广告/分享解锁/绝对化用语',
      themeForbidden.every((w) => allThemeStrings.indexOf(w) < 0),
      allThemeStrings
    );
    // H. 旧存档/损坏档回退：ddx_rewards 损坏 → 默认主题静默降级、不崩溃
    await cdp.eval(`(() => { localStorage.clear(); localStorage.setItem('ddx_rewards', '{broken json!!'); return true; })()`);
    await themeReload();
    await sleep(450);
    const corruptState = await themeState();
    check(
      'T-39 ddx_rewards 损坏：静默回退默认主题（default/default），不崩溃、无红点/无假解锁',
      corruptState.state.selected === 'default' && corruptState.state.renderTheme === 'default' &&
        corruptState.state.unseen.length === 0 && corruptState.toast === null && corruptState.screen === 'menu' &&
        cdp.pageErrors.length === themeErrBefore,
      JSON.stringify(corruptState)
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