/* ==========================================================================
 * H5 消除小游戏 · 游戏骨架（阶段一）
 * 单文件、无外网依赖、无构建工具。模块划分：
 *   - Renderer：Canvas 尺寸/DPR/安全区管理与绘制工具
 *   - Input   ：触摸 + 鼠标统一单击输入（坐标映射到游戏逻辑坐标系）
 *   - Scenes  ：场景（主菜单/对局/结算）注册与切换 —— 阶段二填充
 *   - Game    ：游戏循环（requestAnimationFrame）与状态机
 * 本地预览：见 src/index.html 内注释（直接打开或 python3 -m http.server）。
 * ========================================================================== */
'use strict';

/* ------------------------------ Renderer ------------------------------ */
const Renderer = (() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let dpr = 1;
  let width = 0;   // CSS 像素
  let height = 0;
  let safeTop = 0; // 刘海屏安全区（px）

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // env(safe-area-inset-top) 由 CSS 变量注入时读取，否则取 0
    safeTop = parseInt(
      getComputedStyle(document.documentElement).getPropertyValue('--safe-top'), 10) || 0;
  }

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 100));
  resize();

  return {
    ctx,
    get width() { return width; },
    get height() { return height; },
    get safeTop() { return safeTop; },
    clear(color) { ctx.fillStyle = color || '#1a1a2e'; ctx.fillRect(0, 0, width, height); },
    roundRect(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    },
    text(str, x, y, size, color, align) {
      ctx.fillStyle = color || '#fff';
      ctx.font = `${size}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = align || 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(str, x, y);
    },
  };
})();

/* ------------------------------- Input -------------------------------- */
/* 统一「单击」输入：触摸与鼠标都只产生一次 tap（x, y），坐标为 CSS 像素。
 * 阶段二在此之上做命中测试；快速连点不阻塞、不丢输入。 */
const Input = (() => {
  const listeners = [];
  let lastTouchTime = 0;

  function emit(x, y) {
    for (const fn of listeners) fn(x, y);
  }

  document.getElementById('game').addEventListener('touchstart', (e) => {
    e.preventDefault();
    const t = e.changedTouches[0];
    lastTouchTime = Date.now();
    emit(t.clientX, t.clientY);
  }, { passive: false });

  document.getElementById('game').addEventListener('mousedown', (e) => {
    // 触摸后 500ms 内的鼠标事件是合成事件，忽略，避免双触发
    if (Date.now() - lastTouchTime < 500) return;
    emit(e.clientX, e.clientY);
  });

  return {
    onTap(fn) { listeners.push(fn); },
  };
})();

/* ------------------------------- Scenes ------------------------------- */
/* 场景接口：{ enter(params), exit(), update(dt), render(ctx), onTap(x, y) }
 * 阶段二实现：MenuScene（主界面/关卡选择）、PlayScene（牌堆+卡槽+道具）、
 * ResultScene（胜利/失败结算）。此处先放一个占位场景验证循环与输入。 */
const Scenes = (() => {
  const registry = {};
  let current = null;

  function switchTo(name, params) {
    if (current && current.exit) current.exit();
    current = registry[name];
    if (current) {
      if (current.enter) current.enter(params || {});
    }
  }

  return {
    register(name, scene) { registry[name] = scene; },
    switchTo,
    get current() { return current; },
  };
})();

/* 占位场景：验证渲染循环、resize 与点击输入链路 */
Scenes.register('boot', {
  taps: 0,
  enter() { this.taps = 0; },
  onTap(x, y) {
    this.taps += 1;
    console.log(`[boot] tap at ${Math.round(x)},${Math.round(y)}`);
  },
  render() {
    Renderer.clear('#1a1a2e');
    Renderer.text('H5 消除小游戏', Renderer.width / 2, Renderer.height * 0.4, 28, '#ffffff');
    Renderer.text('骨架就绪 · 点击画布测试输入', Renderer.width / 2, Renderer.height * 0.4 + 48, 14, '#8888aa');
    Renderer.text(`taps: ${this.taps}`, Renderer.width / 2, Renderer.height * 0.4 + 76, 14, '#8888aa');
  },
});

Input.onTap((x, y) => {
  const s = Scenes.current;
  if (s && s.onTap) s.onTap(x, y);
});

/* -------------------------------- Game -------------------------------- */
/* 主循环：rAF 驱动，dt 上限 50ms 防止切后台后大步长。 */
const Game = (() => {
  let last = performance.now();
  let running = true;

  function frame(now) {
    if (!running) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const scene = Scenes.current;
    if (scene) {
      if (scene.update) scene.update(dt);
      scene.render(Renderer.ctx, dt);
    }
    requestAnimationFrame(frame);
  }

  document.addEventListener('visibilitychange', () => {
    // 切回前台时重置时间基准，避免 dt 跳变
    last = performance.now();
  });

  return {
    start() {
      Scenes.switchTo('boot');
      requestAnimationFrame(frame);
    },
    stop() { running = false; },
  };
})();

Game.start();