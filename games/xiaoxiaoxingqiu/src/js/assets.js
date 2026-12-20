/**
 * assets.js — 视觉资产清单与加载（assets/ 目录，美术交付 3c31fd8）。
 *
 * 路径策略：入口为 src/index.html，仓库根部署 → 资源相对路径 '../assets/...'。
 * 全部本地资源、无外网依赖；加载完成后游戏才启动。
 * 资产勿手改（调整走 assets/gen/generate_assets.py）。
 */
(function (root) {
  'use strict';
  const DDX = (root.DDX = root.DDX || {});

  /** 8 种图案（取代 GDD 初稿 emoji；产品决定 7f6ea1e）+ 对应色板（assets/spec/colors.md §2） */
  const PATTERNS = ['circle', 'triangle', 'square', 'star', 'heart', 'diamond', 'hexagon', 'cross'];
  const PATTERN_COLORS = ['#FF6B6B', '#FFA502', '#FFD93D', '#6BCB77', '#F15BB5', '#9B5DE5', '#4D96FF', '#00BBF9'];

  function manifest() {
    const m = {};
    // 牌面：明牌 + 暗牌（35% 蒙层已内置，勿再叠加变暗）
    for (const p of PATTERNS) {
      m['tile_' + p] = 'pieces/tile_' + p + '.png';
      m['tile_' + p + '_dark'] = 'pieces/tile_' + p + '_dark.png';
    }
    // 背景
    m.board_bg = 'backgrounds/board_bg.png';
    m.start_bg = 'backgrounds/start_bg.png';
    // v1.1 R-104 分享卡底板（ued-spec v1.4 §11.4；美术 c584fbf）：已含渐变/装饰星/短横线/
    // 信息卡/底部形状行（无文字），LOGO/模式行/星组/数据行/底部小字由研发端叠加
    // （assets/README.md「v1.1 新增资产用法」§4）。
    m.share_bg = 'backgrounds/share_bg.png';
    // 槽位栏三态 + 按钮 + 星星
    m.slot_bar = 'ui/slot_bar.png';
    m.slot_bar_danger = 'ui/slot_bar_danger.png';
    m.slot_bar_gray = 'ui/slot_bar_gray.png';
    m.btn_primary = 'ui/btn_primary.png';
    m.btn_secondary = 'ui/btn_secondary.png';
    m.btn_disabled = 'ui/btn_disabled.png';
    m.star_full = 'ui/star_full.png';
    m.star_empty = 'ui/star_empty.png';
    // 图标（96×96 @2x）
    m.icon_back = 'icons/icon_back.png';
    m.icon_remove = 'icons/icon_remove.png';
    m.icon_undo = 'icons/icon_undo.png';
    m.icon_shuffle = 'icons/icon_shuffle.png';
    m.icon_sound_on = 'icons/icon_sound_on.png';
    m.icon_sound_off = 'icons/icon_sound_off.png';
    // v1.1 R-101 每日挑战入口图标（ued-spec §11.1，卡片左侧 88×88；美术 c584fbf）
    m.icon_daily = 'icons/icon_daily.png';
    // v1.1 R-102 成就墙（ued-spec §11.1/§11.6；美术 c584fbf）：入口胶囊图标 + 7 枚徽章。
    // id 与 core/achievements.js DEFS 一一对应；_locked 已预烘焙「灰度 + 60% 不透明」，
    // 绘制时直接按逻辑尺寸画，勿再叠加灰度/globalAlpha（assets/README.md「v1.1 新增资产用法」）。
    m.icon_trophy = 'icons/icon_trophy.png';
    for (const achvId of [
      'a_first_win',
      'a_level10',
      'a_pure3',
      'a_all_star',
      'a_rescue',
      'a_combo5',
      'a_daily3',
    ]) {
      m['badge_' + achvId] = 'achievements/badge_' + achvId + '.png';
      m['badge_' + achvId + '_locked'] = 'achievements/badge_' + achvId + '_locked.png';
    }
    // 特效
    for (let i = 1; i <= 4; i++) m['confetti_' + i] = 'fx/confetti_' + i + '.png';
    m.particle_circle = 'fx/particle_circle.png';
    m.particle_square = 'fx/particle_square.png';
    m.particle_star = 'fx/particle_star.png';
    m.particle_triangle = 'fx/particle_triangle.png';
    m.flash = 'fx/flash.png';
    m.glow = 'fx/glow.png';
    return m;
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('资产加载失败: ' + url));
      img.src = url;
    });
  }

  /**
   * 加载全部资产。
   * @param {string} basePath 资源根（含尾斜杠），如 '../assets/'
   * @param {function} [onProgress] (loaded, total) => void
   * @returns {Promise<object>} name -> HTMLImageElement
   */
  async function load(basePath, onProgress) {
    const m = manifest();
    const names = Object.keys(m);
    let loaded = 0;
    const out = {};
    await Promise.all(
      names.map((name) =>
        loadImage(basePath + m[name]).then((img) => {
          out[name] = img;
          loaded++;
          if (onProgress) onProgress(loaded, names.length);
        })
      )
    );
    return out;
  }

  DDX.Assets = { PATTERNS, PATTERN_COLORS, manifest, load };
})(typeof self !== 'undefined' ? self : this);