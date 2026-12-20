/**
 * main.js — 启动入口：加载视觉资产 → 组装 引擎/音频/存档/场景 → 启动主循环。
 * 纯前端、无构建、无网络请求（资产与关卡配置均为本地静态文件）。
 *
 * 部署形态：仓库根为静态根，入口 src/index.html，资产相对路径 ../assets/。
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

  /**
   * 每日挑战配置（R-101，v1.1）：独立文件 daily.json，不占关卡编号，LEVEL_COUNT 不变。
   * 加载失败不阻塞启动：场景层回落 DDX.Daily.getConfig()（与 daily.json 同内容的内嵌兜底），
   * 每日挑战入口仍可玩（仅配置来源降级），与存档容错降级风格一致。
   */
  async function loadDailyConfig() {
    try {
      const res = await fetch('config/levels/daily.json');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (e) {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[ddx] daily.json 加载失败，每日挑战使用内嵌兜底配置：', e && e.message);
      }
      return null;
    }
  }

  function showFatal(msg) {
    const el = document.getElementById('load-error');
    const msgEl = document.getElementById('load-error-msg');
    if (msgEl) msgEl.textContent = String(msg || '');
    if (el) el.hidden = false;
    const loading = document.getElementById('loading');
    if (loading) loading.hidden = true;
  }

  async function boot() {
    const storage = DDX.Storage.createStorage(root.localStorage);
    const save = storage.load();
    const audio = DDX.Audio.create();
    audio.setMuted(save.muted);

    // 关卡配置（JSON，fetch；需静态服务器，file:// 会被浏览器拦截）
    let levels;
    try {
      levels = await loadLevels();
    } catch (e) {
      showFatal((e && e.message) || e);
      return;
    }
    // 每日挑战配置（R-101）：失败不阻塞（场景层内嵌兜底）
    const dailyConfig = await loadDailyConfig();

    // 视觉资产（assets/，@2x PNG；相对入口页 ../assets/）
    const loadingEl = document.getElementById('loading');
    const loadingText = document.getElementById('loading-text');
    let assets;
    let basePath;
    try {
      basePath = new URL('../assets/', document.baseURI).href;
      DDX.Assets.configure(basePath);
      assets = await DDX.Assets.load(basePath, (loaded, total) => {
        if (loadingText) loadingText.textContent = '加载资源 ' + loaded + ' / ' + total;
      });
    } catch (e) {
      showFatal((e && e.message) || e);
      return;
    }

    // v1.7 视觉奖励 MVP：读取 ddx_rewards，仅当 selected 为非默认主题时按需懒加载当前主题；
    // 启动加载失败静默回退默认渲染（保留 selected，下次启动重试），不阻塞启动。
    let bootTheme = null;
    try {
      const rewardsRaw = storage.loadRewards();
      const rewardCtx = DDX.Rewards.ctxFrom(save, storage.loadDaily(), storage.loadAchv());
      const rewardsNorm = DDX.Rewards.normalizeState(rewardsRaw, rewardCtx);
      const selTheme = DDX.Rewards.selectedTheme(rewardsNorm);
      if (selTheme !== 'default') {
        try {
          const images = await DDX.Assets.loadTheme(selTheme);
          bootTheme = { id: selTheme, images };
        } catch (e) {
          if (typeof console !== 'undefined' && console.warn) {
            console.warn('[ddx] 主题启动加载失败，静默回退默认渲染：', e && e.message);
          }
        }
      }
    } catch (e) {
      bootTheme = null;
    }

    const canvas = document.getElementById('game');
    const engine = new DDX.Game.GameEngine({ storage, audio });

    let scenes = null;
    scenes = DDX.Scenes.create({ canvas, engine, assets, audio, storage, levels, dailyConfig, theme: bootTheme });
    scenes.start();
    if (loadingEl) loadingEl.hidden = true;

    // 切后台自动暂停（QA P2 / test-plan E-02）：对局进行中页面 hidden → 复用暂停流程
    // （引擎暂停 + 暂停弹窗，计时停止）；回前台不自动恢复，保持暂停弹窗由玩家点「继续」；
    // 对局外（主界面/结算）不处理，由 pauseOnHide 内部状态守卫保证。
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') scenes.pauseOnHide();
    });

    // 调试 / E2E 钩子（不参与正常玩法）
    root.__ddx = {
      version: '2.0.0',
      game: engine,
      scenes,
      audio,
      storage,
      assets,
      rewards: DDX.Rewards,
      levels,
      dailyConfig, // R-101 每日挑战配置（daily.json；加载失败为 null，场景层兜底）
      save: () => storage.load(),
      patterns: DDX.Assets.PATTERNS,
    };
    root.__ready = true;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(typeof self !== 'undefined' ? self : this);