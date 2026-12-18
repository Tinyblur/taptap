/**
 * main.js — 启动入口：读取关卡配置（JSON）、组装 引擎/渲染/UI/音频、主循环。
 * 纯前端、无构建、无网络请求（关卡配置为本地静态 JSON）。
 */
(function (root) {
  'use strict';
  const DDX = root.DDX;
  const LEVEL_COUNT = 10;

  async function loadLevels() {
    const levels = {};
    for (let i = 1; i <= LEVEL_COUNT; i++) {
      const url = 'config/levels/level-' + String(i).padStart(2, '0') + '.json';
      const res = await fetch(url);
      if (!res.ok) throw new Error('加载 ' + url + ' 失败：HTTP ' + res.status);
      levels[i] = await res.json();
    }
    return levels;
  }

  async function boot() {
    const storage = DDX.Storage.createStorage(root.localStorage);
    const save = storage.load();
    const audio = DDX.Audio.create();
    audio.setMuted(save.muted);

    let levels;
    try {
      levels = await loadLevels();
    } catch (e) {
      // 直接以 file:// 打开时 fetch 会被浏览器拦截：给出明确提示
      const el = document.getElementById('load-error');
      const msg = document.getElementById('load-error-msg');
      if (msg) msg.textContent = String((e && e.message) || e);
      if (el) el.hidden = false;
      return;
    }

    const canvas = document.getElementById('board');
    const renderer = new DDX.Renderer.Renderer(canvas);

    let ui = null;
    const game = new DDX.Game.GameEngine({
      storage,
      audio,
      onEvent: (evt) => ui && ui.handleGameEvent(evt),
    });

    ui = DDX.UI.create({ game, renderer, audio, storage, levels });
    ui.init();

    // 主循环：逻辑推进 + 渲染（rAF，中端手机目标 60fps）
    function frame(t) {
      game.update(t);
      renderer.draw(game, t);
      root.requestAnimationFrame(frame);
    }
    root.requestAnimationFrame(frame);

    // 调试 / E2E 钩子（不参与正常玩法）
    root.__ddx = {
      version: '1.0.0',
      game,
      renderer,
      ui,
      audio,
      storage,
      levels,
      save: () => storage.load(),
    };
    root.__ready = true;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(typeof self !== 'undefined' ? self : this);