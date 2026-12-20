/**
 * scenes.js — 界面编排（ued-spec §3 三界面 + §3.4 弹窗 + Toast + 输入路由）。
 *
 * 全部界面绘制在单一 Canvas（逻辑分辨率 750×1334，§2 缩放策略），
 * 按钮命中区 ≥88×88 逻辑像素（§7），Pointer Events 统一触摸/鼠标，
 * 点击判定：down+up 位移 <10px 且时长 <500ms。
 *
 * 与 GDD 的取舍（详见报告）：
 * - 道具保留 4 种（GDD §3.4/§7 验收含「提示」，UED 原稿仅 3 个按钮位，此处 4×120 居中排布）；
 * - 动画不锁输入（GDD §4.2「动画可被快速点击跳过」优先于 UED §1.3 的反馈锁）。
 */
(function (root) {
  'use strict';
  const DDX = (root.DDX = root.DDX || {});
  const { Layout, Render, Assets, Fx, Daily, Achievements, Rewards } = DDX;

  const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif';
  const ITEM_ORDER = ['out', 'undo', 'shuffle', 'hint'];
  const ITEM_NAMES = { out: '移出', undo: '撤销', shuffle: '洗牌', hint: '提示' };

  // R-101 每日挑战入口卡片（ued-spec v1.4 §11.1）：x=40、y=848+shift、670×136、圆角 24，
  // 整卡命中；与选关块整体下移 shift（menuShift）。坐标常量不含 shift（绘制/命中时叠加）。
  const DAILY_CARD = { x: 40, y: 848, w: 670, h: 136 };

  // R-102 成就入口胶囊（ued-spec v1.4 §11.1）：196×52、圆角 26，x=32、y=顶部安全区+20；
  // 命中区 (24, 安全区+2, 212, 88)。y 以顶部安全区为基准（绘制/命中时叠加 safeTopL）。
  const ACHV_CAPSULE = { x: 32, y: 20, w: 196, h: 52 };
  const ACHV_CAPSULE_HIT = { x: 24, y: 2, w: 212, h: 88 }; // 同上，y 基准=安全区

  // R-102 成就面板（ued-spec v1.4 §11.6）：690×1180、圆角 32、居中 (375, logicalH/2)；
  // 网格起点 (25, 176)，单元格 310×204、列距 20、行距 16，2 列×4 行（第 7 项第 4 行左格）；
  // 底部「关闭」次按钮 300×88 @(195, 1060)。坐标均为面板内原点（绘制时叠加面板左上角）。
  const ACHV_PANEL = {
    w: 690,
    h: 1180,
    radius: 32,
    grid: { x: 25, y: 176, cw: 310, ch: 204, gapX: 20, gapY: 16 },
    closeBtn: { x: 195, y: 1060, w: 300, h: 88 },
    closeX: { x: 614, y: 20, size: 56 },
  };

  // v1.7 视觉奖励 MVP 主题入口胶囊（ued-spec §16.3）：176×52 @(x=252, 安全区+20) 圆角 26；
  // 命中区 (244, 安全区+2, 192, 88)；与成就胶囊并列，不重叠 12+/健康忠告/隐私入口/底部栏。
  const THEME_CAPSULE = { x: 252, y: 20, w: 176, h: 52 };
  const THEME_CAPSULE_HIT = { x: 244, y: 2, w: 192, h: 88 };

  // v1.7 主题面板（ued-spec §18.2）：680×H、x=35、顶 y=380 固定；H=min(1040, bottomY-20-380)；
  // 固定头/底 + 单列纵向滚动列表（行 620×248、行距 16、缩略图 200×200、按钮 180×88）。
  const THEME_PANEL = {
    w: 680,
    x: 35,
    topY: 380,
    radius: 32,
    rowW: 620,
    rowH: 248,
    rowGap: 16,
    rowX: 30,
    viewX: 25,
    viewW: 630,
    viewTop: 124,
    viewBottomInset: 128,
    thumb: { x: 16, y: 16, w: 200, h: 200 },
    btn: { x: 232, y: 144, w: 180, h: 88 },
    closeX: { x: 604, y: 20, w: 56, h: 56 },
    closeBtn: { x: 190, w: 300, h: 88, bottom: 24 },
    scrollbar: { x: 659, w: 6, trackTop: 132, trackBottomInset: 136, hitX: 644, hitW: 32 },
  };

  // R-104 分享面板（ued-spec v1.4 §11.4）：660×1180、圆角 32、居中 (375, logicalH/2)；
  // 分享图 528×704 @(66,100)（750×1000 按 0.704 等比，DOM <img> 叠加）；保存提示两行
  // y=846/884；「复制文案」主按钮 300×88 @(180,916)；「关闭」次按钮 300×88 @(180,1024)；
  // 关闭 X 56×56 @(584,20) 命中外扩 88×88；「下载图片」文字链 y=1148（仅桌面指针环境）；
  // 手动复制回退 textarea 560×280 面板中央 @(50,312) 覆盖在分享图上。坐标均为面板内原点。
  const SHARE_PANEL = {
    w: 660,
    h: 1180,
    radius: 32,
    img: { x: 66, y: 100, w: 528, h: 704 },
    copyBtn: { x: 180, y: 916, w: 300, h: 88 },
    closeBtn: { x: 180, y: 1024, w: 300, h: 88 },
    closeX: { x: 584, y: 20, size: 56 },
    downloadY: 1148,
    downloadHit: { w: 200, h: 60 },
    manual: { x: 50, y: 312, w: 560, h: 280 },
  };

  // R-102 解锁 Toast（ued-spec v1.4 §11.6）：670×96 横幅 @(x=40, 安全区+100)，圆角 20；
  // 滑入 200ms（y−16→y + 淡入）→ 停留 1400ms → 滑出 200ms（上滑 + 淡出），单次约 1.8s；
  // 同屏最多 1 个、FIFO；全屏模态打开时队列暂停（当前项先淡出 150ms，未播完回到队首）。
  const ACHV_TOAST = { w: 670, h: 96, in: 200, hold: 1400, out: 200, dismiss: 150 };
  ACHV_TOAST.total = ACHV_TOAST.in + ACHV_TOAST.hold + ACHV_TOAST.out; // 1800ms

  // 暂停弹窗 v1.4 几何（ued-spec §11.5，R-103/R-105）：面板 560×720，面板内坐标。
  // 按钮垂直间距均 ≥24（继续底 228 → 重新开始顶 252 → 回主页顶 364 → 音效行顶 476
  // → 减少动效行顶 580）；开关行高 80、命中区外扩为 88（rowY−4 起）。
  const PAUSE_LAYOUT = {
    w: 560,
    h: 720,
    titleY: 84,
    resume: { x: 100, y: 132, w: 360, h: 96 }, // 继续（主，40 bold 白字）
    restart: { x: 100, y: 252, w: 360, h: 88 }, // 重新开始（次；立即重开不确认）
    menu: { x: 100, y: 364, w: 360, h: 88 }, // 回主页（次；先弹放弃确认）
    soundRow: { x: 100, y: 476, w: 360, h: 80, hitY: 472, hitH: 88 },
    motionRow: { x: 100, y: 580, w: 360, h: 80, hitY: 576, hitH: 88 }, // R-105 启用
  };

  // 启动页合规落位（compliance.md 4.1 健康游戏忠告 / 4.3 适龄提示「12+」，终审整改 G1/G2）。
  // 文案逐字引用 compliance.md 4.1，勿改动一字；适龄标注以法务定论「12+」为准。
  const HEALTH_ADVICE = [
    '健康游戏忠告：',
    '抵制不良游戏，拒绝盗版游戏。',
    '注意自我保护，谨防受骗上当。',
    '适度游戏益脑，沉迷游戏伤身。',
    '合理安排时间，享受健康生活。',
  ];
  const AGE_RATING = '12+';

  // G3 隐私政策入口（compliance.md 5.2 法务裁定：启动页底部文字链接 + 页内弹层展示 §3.1 全文；
  // 不新建设置页，暂停菜单维持不变）。文案逐字引用 docs/compliance.md §3.1（仅去除 markdown
  // 引用符/加粗标记，文字一字未改）；第 0 段为弹层标题，其余为正文条款。
  const PRIVACY_PARAGRAPHS = [
    '隐私政策（草案 v1）',
    '本游戏（以下简称「本游戏」）为单机休闲小游戏，我们高度重视用户隐私：',
    '1. 不收集个人信息：本游戏不联网、不注册、不登录，不收集您的姓名、手机号、位置信息、设备标识符等任何个人信息。',
    '2. 本地数据：游戏进度、最高分等数据仅保存在您的设备本地（浏览器本地存储），我们无法访问。卸载或清除浏览器数据后该数据将被删除。',
    '3. 不申请敏感权限：本游戏不申请摄像头、麦克风、通讯录、位置等任何系统权限。',
    '4. 第三方 SDK：本游戏当前未接入任何第三方 SDK（含广告、统计、支付 SDK）。',
    '5. 政策更新：如本政策发生重大变化（如新增联网功能），我们将通过游戏内公告及商店页更新说明提前告知。',
    '发布日期：2026-12-19 · 版本：v1',
  ];

  function create(opts) {
    const { canvas, engine, assets, audio, storage, levels, dailyConfig } = opts;
    const ctx = canvas.getContext('2d');
    const fx = Fx.create();

    // ------------------------------------------------------------ 状态
    let screen = 'menu'; // menu | game
    let dialog = null; // null | 'rules' | 'confirmQuit' | 'pause'
    let quitFrom = null; // confirmQuit 来源：'s2'（对局返回按钮）| 'pause'（暂停弹窗回主页）
    let result = null; // null | { win, t0, starsPlayed, confetti }
    let toastState = null; // { text, t0 }
    let transition = null; // { t0 }
    let save = storage.load();
    // R-101 每日挑战：打卡数据（ddx_daily）与最近一次每日结算信息（结算面板展示用）
    let dailyData = storage.loadDaily();
    let dailyResultInfo = null; // { dateKey, streak, stars }（每日胜利结算时写入）
    // R-102 成就墙：解锁数据（ddx_achv，首次时间戳不覆盖）+ 解锁 Toast 队列（§11.6：
    // 同屏 1 个、FIFO、全屏模态暂停；队列跨场景不丢失——startLevel/goMenu 不清空）
    let achvData = storage.loadAchv();
    let achvQueue = []; // 待展示的新解锁 id（evaluate 返回顺序）
    let achvToast = null; // { id, t0, dismissAt? } 当前展示项（null = 无）
    // R-104 分享面板状态：{ data, dataURL, bytes, text, copiedAt, manual }（打开时快照生成，
    // 关闭即清空回原结算状态；copiedAt=复制成功时刻，1200ms 内按钮显示「已复制」；
    // manual=两级回退均失败时的只读选中 textarea 状态）
    let shareState = null;
    // R-104 分享面板 DOM 覆盖层（index.html #share-layer；位置/尺寸按逻辑坐标换算，见 updateShareDom）
    const shareDom = {
      layer: document.getElementById('share-layer'),
      wrap: document.getElementById('share-img-wrap'),
      img: document.getElementById('share-img'),
      manual: document.getElementById('share-manual'),
      download: document.getElementById('share-download'),
      visible: false, // 当前是否已显示（避免每帧重复写 hidden）
      lastSrc: '', // 已设置的 img src（避免重复赋值触发重新解码）
      applied: {}, // el.id:prop → 已写入值（去重，减少样式重算）
    };
    let layout = null;
    let regions = []; // 每帧重建的命中区
    // 命中区绘制归属（drawDialog 期间 = 当前 dialog id）：弹窗打开时仅其自身命中区生效，
    // 底层对局/结算按钮不可误触（R-104 SH-08；与 §11.5「弹窗打开时 S2 全部输入锁定」一致）。
    let regionOwner = null;
    let pressedRegion = null; // { id, t0 }
    let pressedTile = null; // { id, t0 }
    let downInfo = null; // { x, y, t }
    let cssW = 0, cssH = 0, dpr = 1;
    let lastFrame = 0;
    let running = false;
    let dialogT0 = 0;
    // R-103 极速重开：重开幂等守卫（连点只开一局）与暂停弹窗开关切换动画起点
    const RESTART_GUARD_MS = 400; // 守卫窗口：窗口内的重复重开请求只处理第一次
    let lastRestartAt = -1e9;
    let soundSwitchAnim = null; // { t0, from }（音效开关 150ms 过渡起点，§11.5）
    // R-105 减少动效（ued-spec §11.5/§11.7）：ddx_motion "1"=完整动效（UI「减少动效」关，
    // 默认，保持 v1 观感）/ "0"=减少动效（UI 开）。切换即时生效并持久化；与音效互相独立。
    let motionReduced = storage.loadMotion() === '0';
    let motionSwitchAnim = null; // { t0, from }（减少动效开关切换动画起点）

    // v1.7 视觉奖励 MVP：五套主题（ddx_rewards + 懒加载 + 面板/红点/解锁提示队列）
    let rewardsState = storage.loadRewards();
    // 当前装备（selected）与当前实际渲染主题（启动加载失败时渲染回退默认，保留 selected 下次重试）
    let themeId = opts.theme && opts.theme.id && opts.theme.id !== 'default' && opts.theme.images ? opts.theme.id : 'default';
    let themeAssets = themeId === 'default' ? null : opts.theme.images;
    let themeLoading = null; // 正在加载/装备的主题 id（防连点；按钮「加载中…」）
    let themeThumbs = {}; // 面板内缩略图缓存（面板关闭即释放）: id -> {status,images,loadedAt}
    let themePanelScroll = 0; // 主题面板滚动位置（逻辑像素）
    let themeDrag = null; // 主题面板拖拽/滚动条拖动状态
    let themePendingSet = new Set(); // 已入队/展示中尚未 seen 的主题（防重复入队）
    // R-209 帧率自适应降档（仅内存态 ddx_lowfx，不持久化/不弹窗/不提示）
    let lowfx = false;
    let fpsMocked = false; // E2E mock 模式（_simulateFps 驱动，禁用真实帧采样）
    const fpsWindow = { frames: 0, elapsed: 0 };
    let wasDialogOpen = false; // 模态关闭 → 仍在胜利结算时恢复彩带
    rewardsState = Rewards.normalizeState(rewardsState, Rewards.ctxFrom(save, dailyData, achvData));
    fx.setTheme(themeId, Rewards.vfxFor(themeId), themeAssets);

    // 安全区探针（env(safe-area-inset-*) → JS）
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;';
    const probeTop = document.createElement('div');
    probeTop.style.cssText = 'position:absolute;top:0;left:0;height:env(safe-area-inset-top);';
    const probeBottom = document.createElement('div');
    probeBottom.style.cssText = 'position:absolute;bottom:0;left:0;height:env(safe-area-inset-bottom);';
    probe.appendChild(probeTop);
    probe.appendChild(probeBottom);
    document.body.appendChild(probe);

    function safeInsets() {
      return { top: probeTop.offsetHeight || 0, bottom: probeBottom.offsetHeight || 0 };
    }

    // ------------------------------------------------------------ 画布尺寸
    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      cssW = Math.max(1, rect.width);
      cssH = Math.max(1, rect.height);
      dpr = Math.min(root.devicePixelRatio || 1, 3); // §2：dpr 上限 3
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      const ins = safeInsets();
      layout = Layout.compute(cssW, cssH, ins.top, ins.bottom);
    }

    // ------------------------------------------------------------ 小工具
    function nowMs() {
      return performance.now();
    }

    function clamp01(v) {
      return Math.max(0, Math.min(1, v));
    }

    function text(str, x, y, o) {
      o = o || {};
      ctx.save();
      ctx.font = (o.weight ? o.weight + ' ' : '') + (o.size || 32) + 'px ' + FONT;
      ctx.textAlign = o.align || 'center';
      ctx.textBaseline = o.baseline || 'middle';
      if (o.stroke) {
        ctx.lineWidth = o.strokeW || 4;
        ctx.strokeStyle = o.stroke;
        ctx.lineJoin = 'round';
        ctx.strokeText(str, x, y);
      }
      ctx.fillStyle = o.color || '#5D4037';
      ctx.fillText(str, x, y);
      ctx.restore();
    }

    function textWidth(str, size, weight) {
      ctx.save();
      ctx.font = (weight ? weight + ' ' : '') + size + 'px ' + FONT;
      const w = ctx.measureText(str).width;
      ctx.restore();
      return w;
    }

    function addRegion(id, x, y, w, h, cb, disabled) {
      regions.push({ id, x, y, w, h, cb, disabled: !!disabled, owner: regionOwner });
    }

    function hitRegion(x, y) {
      for (let i = regions.length - 1; i >= 0; i--) {
        const r = regions[i];
        // 命中区扩展至 ≥88×88（§7）
        const ex = Math.max(0, (88 - r.w) / 2);
        const ey = Math.max(0, (88 - r.h) / 2);
        if (x >= r.x - ex && x <= r.x + r.w + ex && y >= r.y - ey && y <= r.y + r.h + ey) {
          return r;
        }
      }
      return null;
    }

    function showToast(str, total) {
      toastState = { text: str, t0: nowMs(), total: total || 0 };
    }

    function openDialog(name) {
      dialog = name;
      dialogT0 = nowMs();
      // 任意模态打开（L3）：立即清空/隐藏全部瞬态 VFX（L0a/L0b/L1a/L2a），关闭后不补播
      fx.clearAll();
    }

    function toggleSound() {
      audio.play('button');
      const prevMuted = audio.isMuted();
      audio.setMuted(!prevMuted);
      save = storage.setMuted(save, audio.isMuted());
      // §11.5 开关 150ms 过渡：记录切换前「开」状态作动画起点（on = !muted）
      soundSwitchAnim = { t0: nowMs(), from: !prevMuted };
    }

    /**
     * R-105 减少动效开关（暂停弹窗「减少动效」行）：切换立即写入 ddx_motion 并即时生效
     * （无需重进）；与音效开关互相独立。UI「开」= ddx_motion "0" = 减少动效。
     */
    function toggleMotion() {
      audio.play('button');
      const prev = motionReduced;
      motionReduced = !motionReduced;
      storage.saveMotion(motionReduced ? '0' : '1');
      motionSwitchAnim = { t0: nowMs(), from: prev };
    }

    /**
     * R-105 触感反馈（渐进增强，§11.8）：navigator.vibrate 不支持则静默忽略、无界面提示；
     * ddx_sound 关闭（muted）时不触发。触感不是视觉反馈的替代。
     * @param {number|number[]} pattern 8=入槽 / 15=三消 / [30,40,30]=失败
     */
    function haptic(pattern) {
      if (audio.isMuted()) return;
      try {
        if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
        // 尚无用户手势时 Chrome 会拦截 vibrate 并在控制台报错（如自动化测试/首屏程序化触发）：
        // 此时静默跳过；真实点击后 hasBeenActive 为 true 正常触发（渐进增强）。
        if (navigator.userActivation && navigator.userActivation.hasBeenActive === false) return;
        navigator.vibrate(pattern);
      } catch (e) {
        /* 不支持/被拒绝：静默忽略 */
      }
    }

    // ------------------------------------------------------------ 按钮绘制
    function imgButton(id, x, y, w, h, label, kind, cb, opts) {
      opts = opts || {};
      const pressed = pressedRegion && pressedRegion.id === id;
      // §4：按下缩放 0.96；R-105 减少动效（§11.7）取消缩放、保留按下态底色变化
      const scale = pressed && !opts.disabled && !motionReduced ? 0.96 : 1;
      const ww = w * scale;
      const hh = h * scale;
      const xx = x + (w - ww) / 2;
      const yy = y + (h - hh) / 2;
      ctx.save();
      if (kind === 'custom') {
        Render.roundRectPath(ctx, xx, yy, ww, hh, hh / 2);
        ctx.fillStyle = opts.bg || '#FF6B6B';
        ctx.fill();
      } else {
        const imgName =
          kind === 'primary' ? 'btn_primary' : kind === 'disabled' ? 'btn_disabled' : 'btn_secondary';
        const img = assets[imgName];
        if (img) ctx.drawImage(img, xx, yy, ww, hh);
        if (pressed && kind === 'primary' && !opts.disabled) {
          Render.roundRectPath(ctx, xx, yy, ww, hh, hh / 2);
          ctx.fillStyle = 'rgba(232,139,46,0.35)'; // 按下态加深（#E88B2E 近似）
          ctx.fill();
        }
      }
      ctx.restore();
      if (label) {
        text(label, xx + ww / 2, yy + hh / 2 + 2, {
          size: opts.labelSize || Math.round(hh * 0.38),
          weight: 'bold',
          color:
            kind === 'primary'
              ? '#FFFFFF'
              : kind === 'disabled'
                ? '#B8AFA3'
                : opts.labelColor || '#FF9F43',
        });
      }
      addRegion(id, x, y, w, h, cb, opts.disabled);
    }

    function iconButton(id, r, imgName, drawGlyph, cb) {
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      const pressed = pressedRegion && pressedRegion.id === id;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r.w / 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,' + (pressed ? 0.72 : 0.9) + ')';
      ctx.fill();
      ctx.restore();
      const img = imgName ? assets[imgName] : null;
      if (img) {
        const s = r.w * 0.56;
        ctx.drawImage(img, cx - s / 2, cy - s / 2, s, s);
      } else if (drawGlyph) {
        drawGlyph(cx, cy, r.w);
      }
      addRegion(id, r.x, r.y, r.w, r.h, cb);
    }

    function drawPauseGlyph(cx, cy, size) {
      ctx.save();
      ctx.fillStyle = '#5D4037';
      const bw = size * 0.12;
      const bh = size * 0.34;
      Render.roundRectPath(ctx, cx - size * 0.16 - bw / 2, cy - bh / 2, bw, bh, bw / 2);
      ctx.fill();
      Render.roundRectPath(ctx, cx + size * 0.16 - bw / 2, cy - bh / 2, bw, bh, bw / 2);
      ctx.fill();
      ctx.restore();
    }

    function drawHintGlyph(cx, cy, size) {
      // 提示道具图标（无美术资产，程序绘制灯泡，与 icon 系列同风格）
      ctx.save();
      const r = size * 0.3;
      ctx.beginPath();
      ctx.arc(cx, cy - size * 0.06, r, 0, Math.PI * 2);
      ctx.fillStyle = '#FFC93C';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#E29E00';
      ctx.stroke();
      ctx.fillStyle = '#E29E00';
      const bw = size * 0.22;
      Render.roundRectPath(ctx, cx - bw / 2, cy + r * 0.72, bw, size * 0.14, 3);
      ctx.fill();
      ctx.strokeStyle = '#FFC93C';
      ctx.lineWidth = 3;
      for (const ang of [-0.6, 0, 0.6]) {
        ctx.beginPath();
        ctx.moveTo(cx + Math.sin(ang) * (r + 4), cy - size * 0.06 - Math.cos(ang) * (r + 4));
        ctx.lineTo(cx + Math.sin(ang) * (r + 10), cy - size * 0.06 - Math.cos(ang) * (r + 10));
        ctx.stroke();
      }
      ctx.restore();
    }

    // ------------------------------------------------------------ 开关组件（ued-spec v1.4 §11.5）
    /** 两个 [r,g,b] 颜色线性插值 → css rgb() */
    function lerpColor(c1, c2, t) {
      const r = Math.round(c1[0] + (c2[0] - c1[0]) * t);
      const g = Math.round(c1[1] + (c2[1] - c1[1]) * t);
      const b = Math.round(c1[2] + (c2[2] - c1[2]) * t);
      return 'rgb(' + r + ',' + g + ',' + b + ')';
    }
    const SWITCH_OFF_TRACK = [224, 213, 195]; // #E0D5C3
    const SWITCH_ON_TRACK = [255, 159, 67]; // #FF9F43

    /**
     * 开关（Switch）：轨道 88×48 圆角 24、滑块 40×40 白色圆（关 x=4 / 开 x=44，轨道内）。
     * 切换过渡 150ms easeOutCubic（anim={t0, from}：from 为切换前 on 状态）。
     * @param {number} x 轨道左上 x（逻辑坐标）
     * @param {number} y 轨道左上 y
     * @param {boolean} on 当前开状态
     * @param {?object} anim 切换动画起点（null=直接按当前状态绘制）
     */
    function drawSwitch(x, y, on, anim) {
      const W = 88;
      const H = 48;
      let p = 1;
      let fromOn = on;
      // R-105 减少动效（§11.7）：开关切换无过渡、直接切换
      if (anim && !motionReduced) {
        fromOn = anim.from;
        p = clamp01((nowMs() - anim.t0) / 150);
      }
      const eased = Fx.easeOutCubic(p);
      // 轨道色与滑块位置同步过渡（关→开 / 开→关）
      const track = lerpColor(
        fromOn ? SWITCH_ON_TRACK : SWITCH_OFF_TRACK,
        on ? SWITCH_ON_TRACK : SWITCH_OFF_TRACK,
        eased
      );
      const knobX0 = fromOn ? 44 : 4;
      const knobX1 = on ? 44 : 4;
      const knobX = knobX0 + (knobX1 - knobX0) * eased;
      ctx.save();
      Render.roundRectPath(ctx, x, y, W, H, 24);
      ctx.fillStyle = track;
      ctx.fill();
      // 滑块 40×40 白色圆 + 投影 rgba(93,64,55,0.18)
      const kx = x + knobX;
      const ky = y + 4;
      ctx.beginPath();
      ctx.arc(kx + 20, ky + 21, 20, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(93,64,55,0.18)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(kx + 20, ky + 20, 20, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.restore();
    }

    // ------------------------------------------------------------ R-103 失败面板组件（§11.3 表3）
    /**
     * 小五角星（失败面板信息卡 24×24）：得星 #FFD93D / 未得 #DDD5C8（§11.3 表3 色值，
     * 程序绘制——与 v1 已验收的 star_full/star_empty 美术资产色板解耦，不动旧资产）。
     */
    function drawMiniStar(x, y, s, filled) {
      const cx = x + s / 2;
      const cy = y + s / 2 + s * 0.05;
      const rOut = s * 0.48;
      const rIn = rOut * 0.52;
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? rOut : rIn;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = filled ? '#FFD93D' : '#DDD5C8';
      ctx.fill();
      ctx.restore();
    }

    /**
     * 失败面板信息行 1（§11.3 表3）：「本关最佳/今日最佳」+ 3 星 24×24 间距 4
     * +「 · 已消除 X/Y 张 · 剩余 Z 张」，整体居中组合（28 #5D4037）。
     * 组合超信息卡宽（540）时先压缩标签与星组间距，保证不越卡。
     */
    function drawFailInfoLine1(cx, cy, prefix, bestStars, prog) {
      const size = 28;
      const tail =
        ' · 已消除 ' + prog.eliminated + '/' + prog.total + ' 张 · 剩余 ' + prog.remaining + ' 张';
      const labelW = textWidth(prefix, size);
      const tailW = textWidth(tail, size);
      const starS = 24;
      const starGap = 4;
      const starsW = 3 * starS + 2 * starGap;
      const maxW = 540 - 16; // 信息卡 540 宽，两侧各留 8
      let gap = 8;
      if (labelW + gap + starsW + tailW > maxW) {
        gap = Math.max(0, maxW - labelW - starsW - tailW);
      }
      const totalW = labelW + gap + starsW + tailW;
      let x = cx - totalW / 2;
      text(prefix, x, cy, { size, color: '#5D4037', align: 'left' });
      x += labelW + gap;
      for (let k = 0; k < 3; k++) {
        drawMiniStar(x + k * (starS + starGap), cy - starS / 2, starS, k < bestStars);
      }
      x += starsW;
      text(tail, x, cy, { size, color: '#5D4037', align: 'left' });
    }

    /**
     * 挽救按钮（§11.3：460×88 圆角 44、白底、描边 3px #FF6B6B、文字 34 #FF6B6B；
     * 按下底 #FFF6E9 同次按钮）。仅挽救可用时绘制（不可用整行不显示不占位）。
     */
    function drawRescueButton(id, x, y, w, h, label, cb) {
      const pressed = pressedRegion && pressedRegion.id === id;
      ctx.save();
      Render.roundRectPath(ctx, x, y, w, h, h / 2);
      ctx.fillStyle = pressed ? '#FFF6E9' : '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#FF6B6B';
      ctx.stroke();
      ctx.restore();
      text(label, x + w / 2, y + h / 2 + 2, { size: 34, color: '#FF6B6B' });
      addRegion(id, x, y, w, h, cb);
    }

    /**
     * 暂停弹窗开关行（§11.5）：行 x=100..460（面板内）、高 80；命中区外扩为高 88
     * （y=rowTop−4 起）。左侧标签 32 #5D4037（面板内 x=120 左对齐）；右侧状态文字
     * 28 #8D6E63（「开」/「关」，右对齐面板内 x=352）+ 开关 88×48（面板内 x=372..460，
     * 垂直居中）。整行任意位置可点。
     * @param {number} rowTop 行顶边（屏幕坐标，= py + 面板内行 y）
     */
    function drawPauseToggleRow(id, px, py, rowTop, labelText, on, anim, cb) {
      addRegion(id, px + 100, py + rowTop - 4, 360, 88, cb);
      const midY = py + rowTop + 40; // 80 高行的垂直中心
      text(labelText, px + 120, midY, { size: 32, color: '#5D4037', align: 'left' });
      text(on ? '开' : '关', px + 352, midY, { size: 28, color: '#8D6E63', align: 'right' });
      drawSwitch(px + 372, py + rowTop + 16, on, anim); // (80−48)/2 = 16
    }

    // ------------------------------------------------------------ R-101 每日挑战（入口/标题/结算变体）
    /** dateKey → "MM月DD日"（两位补零，ued-spec v1.4 §11.1：如 12月20日、01月05日） */
    function fmtMonthDay(key) {
      if (!key || key.length < 10) return '';
      return key.slice(5, 7) + '月' + key.slice(8, 10) + '日';
    }

    /** 毫秒 → "mm:ss"（今日最佳用时展示） */
    function fmtMsTime(ms) {
      const total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
      const m = Math.floor(total / 60);
      const s = total % 60;
      return (m < 10 ? '0' + m : String(m)) + ':' + (s < 10 ? '0' + s : String(s));
    }

    /**
     * 今日态（每帧重算：跨日/回主界面/回前台自动刷新，roadmap R-101 跨日边界）。
     * - doneToday：今日已通关（history 有记录）；
     * - doneYesterday：昨日已打卡且今日未打卡 → 显示「连续 N 天 · 今日待打卡」，
     *   不提前清零（零点后才按断签处理）；
     * - liveStreak：展示用连续天数——仅当 lastDone 为今日/昨日时有效，
     *   断签（lastDone 更早）后不再展示旧连续数（下次通关自然重置为 1）。
     */
    function dailyStatusInfo() {
      const todayKey = Daily.dateKey();
      const today = (dailyData.history && dailyData.history[todayKey]) || null;
      const doneToday = !!today;
      const doneYesterday =
        !doneToday && !!dailyData.lastDone && dailyData.lastDone === Daily.addDays(todayKey, -1);
      const liveStreak =
        dailyData.lastDone === todayKey || doneYesterday ? dailyData.streak : 0;
      return { todayKey, today, doneToday, doneYesterday, liveStreak };
    }

    /**
     * 主界面「每日挑战」入口卡片（ued-spec v1.4 §11.1 版式）：
     * 卡片 670×136 @(40, 848+shift) 圆角 24 整卡命中；图标 icon_daily 88×88 @(56, 872+shift)；
     * 文字区 x=160：第一行 34 bold「每日挑战 · MM月DD日」（两位补零），第二行 26 三态互斥
     * （A 连续 N 天 · 今日待打卡 / B 今日未完成 · 连续打卡 0 天 / C 今日已通关 + 星组 + 连续 N 天 · 最佳 mm:ss，
     * C 态整行不超 x=668，超宽按规范精简为星组 + 尾串）；右侧箭头 24×24 #B8AFA3 @x=668..692。
     * 今日态每帧重算（跨日/回 S1/回前台自动刷新，无过渡动画）。
     */
    function drawDailyCard(now, shift) {
      const info = dailyStatusInfo();
      const c = DAILY_CARD;
      const cx = c.x;
      const cy = c.y + (shift || 0); // 高屏弹性位移（§11.1：与选关块同步下移）
      const pressed = pressedRegion && pressedRegion.id === 'dailyEntry';
      // 按下：缩放 0.98 + 底 #FFF6E9（§11.1）；常态白底，今日已通关内底渐变（§11.1 可选项）
      const scale = pressed ? 0.98 : 1;
      const ww = c.w * scale;
      const hh = c.h * scale;
      const xx = cx + (c.w - ww) / 2;
      const yy = cy + (c.h - hh) / 2;
      ctx.save();
      Render.roundRectPath(ctx, xx, yy, ww, hh, 24);
      if (pressed) {
        ctx.fillStyle = '#FFF6E9';
      } else if (info.doneToday) {
        const g = ctx.createLinearGradient(0, yy, 0, yy + hh);
        g.addColorStop(0, '#FFFFFF');
        g.addColorStop(1, '#FFF3E0');
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = '#FFFFFF';
      }
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#FF9F43';
      ctx.stroke();
      ctx.restore();
      // 图标：美术正式资产 icon_daily 88×88 @(56, 872+shift)（§11.1；资产缺失回退星星占位）
      const icon = assets.icon_daily || assets.star_full;
      if (icon) ctx.drawImage(icon, 56, cy + 24, 88, 88);
      // 文字区左对齐 x=160；第一行 y=882+shift 34 bold；第二行 y=930+shift 26
      const tx = 160;
      text('每日挑战 · ' + fmtMonthDay(info.todayKey), tx, cy + 34, {
        size: 34,
        weight: 'bold',
        color: '#5D4037',
        align: 'left',
      });
      const row2y = cy + 82;
      if (info.doneToday) {
        // C 今日已通关：「今日已通关」+ 3 星（22×22 间距 4，今日最佳星级）+「 · 连续 N 天 · 最佳 mm:ss」
        const sw = 22;
        const starsW = 3 * sw + 2 * 4;
        const t1 = '今日已通关';
        const w1 = textWidth(t1, 26);
        const bestStr = '最佳 ' + (info.today.timeMs > 0 ? fmtMsTime(info.today.timeMs) : '--:--');
        const tail = '连续 ' + info.liveStreak + ' 天 · ' + bestStr;
        const fullW = w1 + 10 + starsW + 8 + textWidth(' · ' + tail, 26);
        const sy = row2y - sw / 2;
        const drawStars = (sx) => {
          for (let k = 0; k < 3; k++) {
            const img = assets[k < info.today.stars ? 'star_full' : 'star_empty'];
            if (img) ctx.drawImage(img, sx + k * (sw + 4), sy, sw, sw);
          }
        };
        if (fullW <= 668 - tx) {
          text(t1, tx, row2y, { size: 26, color: '#8D6E63', align: 'left' });
          drawStars(tx + w1 + 10);
          text(' · ' + tail, tx + w1 + 10 + starsW + 8, row2y, { size: 26, color: '#8D6E63', align: 'left' });
        } else {
          // §11.1 超宽精简口径：星组 +「连续 N 天 · 最佳 mm:ss」
          drawStars(tx);
          text(tail, tx + starsW + 10, row2y, { size: 26, color: '#8D6E63', align: 'left' });
        }
      } else if (info.doneYesterday) {
        // A 今日未完成 · 昨日已打卡（连签中，不提前清零）
        text('连续 ' + info.liveStreak + ' 天 · 今日待打卡', tx, row2y, { size: 26, color: '#8D6E63', align: 'left' });
      } else {
        // B 今日未完成 · 首次/断签（连续天数按 0 展示，下次通关归 1 起算）
        text('今日未完成 · 连续打卡 0 天', tx, row2y, { size: 26, color: '#8D6E63', align: 'left' });
      }
      // 右侧箭头「>」24×24 #B8AFA3 @x=668..692 垂直居中（§11.1）
      ctx.save();
      ctx.strokeStyle = '#B8AFA3';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(674, cy + 57);
      ctx.lineTo(686, cy + 68);
      ctx.lineTo(674, cy + 79);
      ctx.stroke();
      ctx.restore();
      addRegion('dailyEntry', cx, cy, c.w, c.h, () => {
        audio.play('button');
        startDaily();
      });
    }

    /** 进入每日挑战：今日 dateKey + seed='daily-'+dateKey 开局（同日期牌局全服一致）。 */
    function startDaily(opts) {
      const config = dailyConfig || Daily.getConfig();
      const dk = Daily.dateKey(); // 开局日期（跨日对局按此日期结算，R-101 跨日边界）
      engine.startLevel(config, { seed: Daily.seedFor(dk), dateKey: dk });
      dailyResultInfo = null;
      enterGame(opts);
    }

    /**
     * 进入对局（S2）统一入口：复位对局相关界面状态。
     * R-103 复位清单（§11.5，与引擎 startLevel 的牌堆/槽位/临时区/撤销历史/道具次数/
     * 计时/连消/成败标记复位共用）：结算/弹窗/Toast/按压/输入起点/粒子特效全清。
     * @param {object} [opts] { noTransition } 极速重开不播转场（§11.3「再试一次」≤200ms 可操作）
     */
    function enterGame(opts) {
      opts = opts || {};
      screen = 'game';
      dialog = null;
      quitFrom = null;
      result = null;
      shareState = null; // R-104：分享面板状态随场景复位
      toastState = null;
      pressedTile = null;
      pressedRegion = null;
      downInfo = null;
      fx.clearAll();
      transition = opts.noTransition ? null : { t0: nowMs() };
    }

    /**
     * 极速重开当前对局（R-103；「再试一次」/暂停「重新开始」/结算「重玩」「再玩一次」
     * 共用同一幂等路径，ued-spec §11.5 复位清单）。
     * - 幂等：守卫窗口内的重复请求只处理第一次（连点 5 次只开一局）；
     * - 引擎侧 startLevel 从本关配置重新生成并完整复位（每日挑战仍按当日/开局日期种子，
     *   沿用 R-101 startDaily 实现）；
     * - 场景侧 enterGame 完整复位（fx/结算/弹窗/输入），不播转场、不等失败动画、不经过 S1。
     * @returns {boolean} 是否实际执行了重开（false=被幂等守卫忽略）
     */
    function restartCurrent() {
      const t = nowMs();
      if (t - lastRestartAt < RESTART_GUARD_MS) return false;
      lastRestartAt = t;
      if (engine.mode === 'daily') startDaily({ noTransition: true });
      else startLevel(engine.levelId, { noTransition: true });
      return true;
    }

    // ------------------------------------------------------------ R-102 成就墙（入口/面板/Toast）

    /** 已解锁计数（仅统计 DEFS 内 id；ddx_achv 容错保留的未知 id 不计入 X/7）。 */
    function achvUnlockedCount() {
      let n = 0;
      for (const d of Achievements.DEFS) if (achvData.unlocked[d.id]) n++;
      return n;
    }

    /**
     * 本次新解锁写存档并入队 Toast（R-102 / test-plan A-08 幂等）：
     * - 首次解锁时间戳写入 ddx_achv（ISO），已解锁的不覆盖；
     * - 只有真正新增的 id 入队（重复达成不重复弹）；
     * - 入队顺序 = evaluate 返回顺序（DEFS 顺序，§11.6「同一事件解锁多个按 evaluate 返回顺序排队」）。
     */
    function unlockAchievements(ids) {
      if (!ids || !ids.length) return;
      const iso = new Date().toISOString();
      let changed = false;
      for (const id of ids) {
        if (achvData.unlocked[id]) continue; // 首次时间戳不覆盖、不重复弹
        achvData.unlocked[id] = iso;
        achvQueue.push({ kind: 'achv', id });
        changed = true;
      }
      if (changed) storage.saveAchv(achvData);
    }

    // ------------------------------------------------------------ v1.7 主题奖励状态/提示/面板
    function currentThemeCtx() {
      return Rewards.ctxFrom(save, dailyData, achvData);
    }

    /** 实时派生解锁集合：已满足条件且未 seen 的主题按固定顺序入队（幂等，不重复弹） */
    function refreshRewards() {
      rewardsState = Rewards.normalizeState(rewardsState, currentThemeCtx());
      const ids = Rewards.newUnlockIds(rewardsState, currentThemeCtx());
      for (const id of ids) {
        if (themePendingSet.has(id)) continue;
        themePendingSet.add(id);
        achvQueue.push({ kind: 'theme', id });
      }
    }

    function unlockedThemeCount() {
      return Rewards.unlockedCount(currentThemeCtx());
    }

    /** 切换实际渲染主题（整套：牌面 16 + board_bg + VFX 色板/小图）；切主题立即清旧瞬态 VFX */
    function applyEffectiveTheme(id, images) {
      themeId = id;
      themeAssets = images || null;
      fx.setTheme(themeId, Rewards.vfxFor(themeId), themeAssets);
      fx.clearAll();
      fx.setQuality({ reduced: motionReduced, lowfx });
    }

    function defaultThumbImages() {
      return {
        board_bg: assets.board_bg,
        tile_circle: assets.tile_circle,
        tile_star: assets.tile_star,
        tile_heart: assets.tile_heart,
        tile_circle_dark: assets.tile_circle_dark,
      };
    }

    /** 主题面板几何（ued-spec §18.2）：外框 680×H@(35,380)，视口 630×viewH，内容高 1304 */
    function themePanelGeom() {
      const L = layout;
      const bottomY = L.logicalH - L.safeBottomL - 76;
      const h = Math.max(0, Math.min(1040, bottomY - 20 - THEME_PANEL.topY));
      const viewH = Math.max(0, h - THEME_PANEL.viewTop - THEME_PANEL.viewBottomInset);
      const n = Rewards.THEME_IDS.length;
      const contentH = n * THEME_PANEL.rowH + (n - 1) * THEME_PANEL.rowGap;
      return {
        x: THEME_PANEL.x,
        y: THEME_PANEL.topY,
        w: THEME_PANEL.w,
        h,
        viewY: THEME_PANEL.viewTop,
        viewH,
        contentH,
        maxScroll: Math.max(0, contentH - viewH),
      };
    }

    function initialThemeScroll(geo) {
      const sel = Rewards.selectedTheme(rewardsState);
      const idx = Rewards.THEME_IDS.indexOf(sel);
      if (idx <= 0) return 0;
      const top = idx * (THEME_PANEL.rowH + THEME_PANEL.rowGap);
      const bottom = top + THEME_PANEL.rowH;
      // 完全位于视口外 → 行顶对齐视口顶；已在视口内/默认（第 1 行）→ 0
      if (top >= geo.viewH || bottom <= 0) return Math.max(0, Math.min(geo.maxScroll, top));
      return 0;
    }

    function openThemePanel() {
      const geo = themePanelGeom();
      themePanelScroll = initialThemeScroll(geo);
      themeDrag = null;
      // 面板缩略图按需加载（默认用默认资产；其余主题仅加载 5 张小图，不预加载整套）
      themeThumbs = { default: { status: 'loaded', images: defaultThumbImages(), loadedAt: nowMs() } };
      for (const id of Rewards.THEME_IDS) {
        if (id === 'default') continue;
        const req = id;
        themeThumbs[req] = { status: 'loading', images: null, loadedAt: 0 };
        Assets.loadThumb(req)
          .then((images) => {
            if (!themeThumbs[req]) return;
            themeThumbs[req] = { status: 'loaded', images, loadedAt: nowMs() };
          })
          .catch(() => {
            if (!themeThumbs[req]) return;
            themeThumbs[req] = { status: 'error', images: null, loadedAt: 0 };
          });
      }
      // 打开面板：当前所有已解锁主题标 seen（红点消失），移除队列中未播放的主题解锁提示
      const ids = Rewards.unlockedIds(currentThemeCtx());
      rewardsState = Rewards.markSeen(rewardsState, ids, new Date().toISOString());
      storage.saveRewards(rewardsState);
      themePendingSet.clear();
      achvQueue = achvQueue.filter((e) => !(e && e.kind === 'theme'));
      if (achvToast && achvToast.kind === 'theme') achvToast = null;
      openDialog('themes');
    }

    function closeThemePanel() {
      dialog = null;
      themeDrag = null;
      themeThumbs = {};
      themeLoading = null;
    }

    /** 整套装备（加载成功才应用并写 selected；失败保持原主题 + Toast 2000ms） */
    function equipTheme(id) {
      if (themeLoading) return;
      const ctx = currentThemeCtx();
      if (!Rewards.isUnlocked(id, ctx)) return;
      const def = Rewards.defById(id);
      if (!def) return;
      const sel = Rewards.selectedTheme(rewardsState);
      if (id === sel && (id === 'default' || (themeId === id && themeAssets))) return;
      if (id === 'default') {
        rewardsState = Rewards.equip(rewardsState, 'default', ctx);
        storage.saveRewards(rewardsState);
        applyEffectiveTheme('default', null);
        showToast('已装备「默认」主题', 2000);
        return;
      }
      if (themeId === id && themeAssets) {
        rewardsState = Rewards.equip(rewardsState, id, ctx);
        rewardsState = Rewards.markSeen(rewardsState, [id], new Date().toISOString());
        storage.saveRewards(rewardsState);
        applyEffectiveTheme(id, themeAssets);
        showToast('已装备「' + def.name + '」主题', 2000);
        return;
      }
      themeLoading = id;
      const reqId = id;
      Assets.loadTheme(reqId)
        .then((images) => {
          if (themeLoading !== reqId) return;
          themeLoading = null;
          const c = currentThemeCtx();
          rewardsState = Rewards.equip(rewardsState, reqId, c);
          rewardsState = Rewards.markSeen(rewardsState, [reqId], new Date().toISOString());
          storage.saveRewards(rewardsState);
          applyEffectiveTheme(reqId, images);
          showToast('已装备「' + def.name + '」主题', 2000);
        })
        .catch(() => {
          if (themeLoading !== reqId) return;
          themeLoading = null;
          showToast('主题加载失败，请稍后再试', 2000);
        });
    }

    /** 全屏模态（成就面板/规则/隐私/暂停/放弃确认/主题面板/分享面板 R-104 同此机制）打开时 Toast 队列暂停。 */
    function achvModalOpen() {
      return !!dialog;
    }

    function toastTiming(entry) {
      if (entry && entry.kind === 'theme' && motionReduced) {
        return { in: 80, hold: 1400, out: 80, total: 1560, dy: 0 };
      }
      return { in: ACHV_TOAST.in, hold: ACHV_TOAST.hold, out: ACHV_TOAST.out, total: ACHV_TOAST.total, dy: 16 };
    }

    /** 主题提示条展示完成：写入 seen 时间（不覆盖已有值），红点消失、不重复弹 */
    function completeThemeToast(entry) {
      if (!entry || entry.kind !== 'theme') return;
      rewardsState = Rewards.markSeen(rewardsState, [entry.id], new Date().toISOString());
      storage.saveRewards(rewardsState);
      themePendingSet.delete(entry.id);
    }

    /**
     * 解锁提示状态机（每帧调用，§11.6；成就与主题解锁共用同一 FIFO 队列）：
     * - 同屏最多 1 个、FIFO：上一项完全消失后下一项才开始；
     * - 全屏模态打开 → 当前项先淡出（150ms，无位移）；未播完的回到队首，模态关闭后继续；
     * - 队列不因场景切换丢失。
     */
    function updateAchvToasts(now) {
      if (achvToast) {
        const timing = toastTiming(achvToast);
        if (achvModalOpen()) {
          if (achvToast.dismissAt === undefined) achvToast.dismissAt = now;
          if (now - achvToast.dismissAt >= ACHV_TOAST.dismiss) {
            if (now - achvToast.t0 < timing.total) achvQueue.unshift(achvToast);
            achvToast = null;
          }
          return; // 模态期间不弹新项（队列暂停）
        }
        achvToast.dismissAt = undefined;
        if (now - achvToast.t0 >= timing.total) {
          completeThemeToast(achvToast);
          achvToast = null;
        }
      }
      if (!achvToast && achvQueue.length > 0 && !achvModalOpen()) {
        const next = achvQueue.shift();
        achvToast = typeof next === 'string' ? { kind: 'achv', id: next } : next;
        achvToast.t0 = now;
      }
    }

    /** 主题解锁提示条左侧主题图标 56×56（主题色圆底 + 白色星芒） */
    function drawThemeToastIcon(cx, cy, size, id) {
      const hint = Rewards.hintFor(id);
      const col = id === 'default' ? '#FF9F43' : hint.color;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.stroke();
      // 五角星
      const R = size * 0.28;
      const r = R * 0.42;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? R : r;
        const px = cx + Math.cos(ang) * rad;
        const py = cy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.restore();
    }

    /**
     * 解锁 Toast 绘制（§11.6 / §16.4 / §18.5 全局覆盖层）：670×96 @(x=40, 安全区+100)，圆角 20，
     * 底 rgba(93,64,55,0.94)；成就：左侧徽章 56×56 + 上行「成就解锁」+ 下行成就名；
     * 主题：左侧主题图标 56×56 + 上行「主题解锁」24 #FFD93D + 下行主题名 30 bold #FFFFFF。
     * 不注册任何命中区 → pointer-events: none，不阻塞任何输入；绘制在场景/结算/彩带之上。
     */
    function drawAchvToast(now) {
      updateAchvToasts(now);
      if (!achvToast) return;
      const entry = achvToast;
      const isThemeToast = entry.kind === 'theme';
      const def = isThemeToast ? Rewards.defById(entry.id) : Achievements.defById(entry.id);
      if (!def) {
        completeThemeToast(entry);
        achvToast = null;
        return;
      }
      const timing = toastTiming(entry);
      const L = layout;
      let alpha = 1;
      let dy = 0; // 纵向位移（滑入自 y−16、滑出上滑 16；减少动效主题条无位移）
      if (entry.dismissAt !== undefined) {
        // 模态暂停：当前项先淡出（150ms，无位移）
        alpha = clamp01(1 - (now - entry.dismissAt) / ACHV_TOAST.dismiss);
      } else {
        const a = now - entry.t0;
        if (a < timing.in) {
          const p = Fx.easeOutCubic(a / timing.in);
          alpha = p;
          dy = -timing.dy * (1 - p);
        } else if (a > timing.total - timing.out) {
          const p = clamp01((a - (timing.total - timing.out)) / timing.out);
          alpha = 1 - p;
          dy = -timing.dy * p;
        }
      }
      const t = ACHV_TOAST;
      const x = (L.W - t.w) / 2; // 水平居中 x=40
      const y = L.safeTopL + 100 + dy; // y=顶部安全区+100（按当前场景安全区计算）
      ctx.save();
      ctx.globalAlpha = alpha;
      Render.roundRectPath(ctx, x, y, t.w, t.h, 20);
      ctx.fillStyle = 'rgba(93,64,55,0.94)';
      ctx.fill();
      if (isThemeToast) {
        drawThemeToastIcon(x + 20 + 28, y + t.h / 2, 56, entry.id);
        text('主题解锁', x + 92, y + 34, { size: 24, color: '#FFD93D', align: 'left' });
        text(def.name, x + 92, y + 68, { size: 30, weight: 'bold', color: '#FFFFFF', align: 'left' });
      } else {
        // 左侧徽章 56×56（解锁态；资产缺失回退奖杯图标）
        const badge = assets['badge_' + def.id] || assets.icon_trophy;
        if (badge) ctx.drawImage(badge, x + 20, y + (t.h - 56) / 2, 56, 56);
        // 文字区 x+92 左对齐：上行「成就解锁」24 #FFD93D @(y+34)；下行名称 30 bold #FFFFFF @(y+68)
        text('成就解锁', x + 92, y + 34, { size: 24, color: '#FFD93D', align: 'left' });
        text(def.name, x + 92, y + 68, { size: 30, weight: 'bold', color: '#FFFFFF', align: 'left' });
      }
      ctx.restore();
    }

    /** S1 成就入口胶囊（ued-spec v1.4 §11.1）：196×52 @(32, 安全区+20) 圆角 26，白底 92% +
     * 3px #FF9F43 描边；icon_trophy 32×32 @(x+14, 垂直居中) +「成就」30 bold #5D4037 @(x+56) +
     * 计数「X/7」26 #8D6E63 右对齐 @(x+180)；按下底 #FFF6E9 + 缩放 0.96（80ms）。
     * 命中区 (24, 安全区+2, 212, 88)；与健康忠告（y=210）不重叠（安全区 ≤88 → 命中底 ≤178）。 */
    function drawAchvCapsule(now) {
      const L = layout;
      const c = ACHV_CAPSULE;
      const h = ACHV_CAPSULE_HIT;
      const pressed = pressedRegion && pressedRegion.id === 'achvEntry';
      const scale = pressed ? 0.96 : 1;
      const ww = c.w * scale;
      const hh = c.h * scale;
      const xx = c.x + (c.w - ww) / 2;
      const yy = L.safeTopL + c.y + (c.h - hh) / 2;
      ctx.save();
      Render.roundRectPath(ctx, xx, yy, ww, hh, hh / 2); // 圆角 26 = h/2
      ctx.fillStyle = pressed ? '#FFF6E9' : 'rgba(255,255,255,0.92)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#FF9F43';
      ctx.stroke();
      ctx.restore();
      // 奖杯图标 32×32 @(x+14) 垂直居中（美术正式资产 icon_trophy；缺失时程序兜底绘制）
      const iy = L.safeTopL + c.y + (c.h - 32) / 2;
      const trophy = assets.icon_trophy;
      if (trophy) ctx.drawImage(trophy, c.x + 14, iy, 32, 32);
      else drawTrophyGlyph(c.x + 14 + 16, iy + 16, 26);
      text('成就', c.x + 56, L.safeTopL + c.y + c.h / 2 + 1, {
        size: 30,
        weight: 'bold',
        color: '#5D4037',
        align: 'left',
      });
      text(achvUnlockedCount() + '/' + Achievements.TOTAL, c.x + c.w - 16, L.safeTopL + c.y + c.h / 2 + 1, {
        size: 26,
        color: '#8D6E63',
        align: 'right',
      });
      addRegion('achvEntry', h.x, L.safeTopL + h.y, h.w, h.h, () => {
        audio.play('button');
        openDialog('achievements');
      });
    }

    /**
     * S1「主题」入口胶囊（ued-spec §16.3）：176×52 @(252, 安全区+20) 圆角 26，白底 92% +
     * 3px #FF9F43 描边；主题图标 32×32 @(x+14, 垂直居中) +「主题」30 bold #5D4037 @x+54 +
     * 计数「X/N」24 #8D6E63 右对齐 x+162（X=已解锁主题数，含默认）；按下底 #FFF6E9 + 缩放 0.96。
     * 红点：存在已解锁未查看主题时，直径 14 #FF6B6B @(x+168=420, 安全区+28) 压边 3px 白描边。
     * 命中区 (244, 安全区+2, 192, 88)；与成就胶囊/12+/健康忠告/底部栏无重叠。
     */
    function drawThemeCapsule(now) {
      const L = layout;
      const c = THEME_CAPSULE;
      const h = THEME_CAPSULE_HIT;
      const pressed = pressedRegion && pressedRegion.id === 'themeEntry';
      const scale = pressed ? 0.96 : 1;
      const ww = c.w * scale;
      const hh = c.h * scale;
      const xx = c.x + (c.w - ww) / 2;
      const yy = L.safeTopL + c.y + (c.h - hh) / 2;
      ctx.save();
      Render.roundRectPath(ctx, xx, yy, ww, hh, hh / 2);
      ctx.fillStyle = pressed ? '#FFF6E9' : 'rgba(255,255,255,0.92)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#FF9F43';
      ctx.stroke();
      ctx.restore();
      // 主题图标 32×32 @(x+14, 垂直居中)：复用 star_full（缺失时程序绘制星芒）
      const iy = L.safeTopL + c.y + (c.h - 32) / 2;
      const star = assets.star_full;
      if (star) ctx.drawImage(star, c.x + 14, iy, 32, 32);
      else {
        ctx.save();
        ctx.fillStyle = '#FF9F43';
        ctx.beginPath();
        ctx.arc(c.x + 14 + 16, iy + 16, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      text('主题', c.x + 54, L.safeTopL + c.y + c.h / 2 + 1, {
        size: 30,
        weight: 'bold',
        color: '#5D4037',
        align: 'left',
      });
      text(unlockedThemeCount() + '/' + Rewards.THEME_IDS.length, c.x + 162, L.safeTopL + c.y + c.h / 2 + 1, {
        size: 24,
        color: '#8D6E63',
        align: 'right',
      });
      // 红点（14px #FF6B6B 压边 3px 白描边）
      if (Rewards.hasNewUnlock(rewardsState, currentThemeCtx())) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(c.x + c.w - 8, L.safeTopL + c.y + 8, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#FF6B6B';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
        ctx.restore();
      }
      addRegion('themeEntry', h.x, L.safeTopL + h.y, h.w, h.h, () => {
        audio.play('button');
        openThemePanel();
      });
    }

    /** 奖杯兜底图形（icon_trophy 资产缺失时使用；与 icon 系列同风格的程序绘制）。 */
    function drawTrophyGlyph(cx, cy, size) {
      ctx.save();
      ctx.fillStyle = '#FF9F43';
      const w = size * 0.62;
      const h = size * 0.5;
      // 杯身（上宽下窄圆角）
      Render.roundRectPath(ctx, cx - w / 2, cy - h / 2 - size * 0.08, w, h, size * 0.12);
      ctx.fill();
      // 双耳
      ctx.strokeStyle = '#FF9F43';
      ctx.lineWidth = size * 0.09;
      ctx.beginPath();
      ctx.arc(cx - w / 2 - size * 0.06, cy - h / 2 + size * 0.06, size * 0.14, Math.PI * 0.5, Math.PI * 1.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + w / 2 + size * 0.06, cy - h / 2 + size * 0.06, size * 0.14, Math.PI * 1.5, Math.PI * 0.5);
      ctx.stroke();
      // 底座
      const bw = size * 0.4;
      Render.roundRectPath(ctx, cx - bw / 2, cy + h / 2 - size * 0.06, bw, size * 0.1, size * 0.04);
      ctx.fill();
      ctx.restore();
    }

    /**
     * 成就面板内容（ued-spec v1.4 §11.6；面板 690×1180 由 dialogConf/drawDialog 提供）：
     * 标题「成就」44 bold @(345, 84)；副标题「已解锁 X / 7」28 #8D6E63 @(345, 134)；
     * 关闭 X 56×56 @(614, 20) 命中 88×88；网格 2 列×4 行（单元格 310×204、列距 20、行距 16，
     * 起点 (25, 176)，第 7 项第 4 行左格）；底部「关闭」次按钮 300×88 @(195, 1060)。
     * 坐标均为面板左上角 (px, py) 偏移。
     */
    function drawAchvPanel(px, py) {
      text('成就', px + ACHV_PANEL.w / 2, py + 84, { size: 44, weight: 'bold', color: '#5D4037' });
      text(
        '已解锁 ' + achvUnlockedCount() + ' / ' + Achievements.TOTAL,
        px + ACHV_PANEL.w / 2,
        py + 134,
        { size: 28, color: '#8D6E63' }
      );
      // 关闭 X（iconButton 命中区自动扩至 ≥88×88，§7）
      iconButton('achvClose', { x: px + ACHV_PANEL.closeX.x, y: py + ACHV_PANEL.closeX.y, w: 56, h: 56 }, null, drawDialogCloseX, () => {
        audio.play('button');
        dialog = null;
      });
      // 网格：2 列×4 行，第 7 项占第 4 行左格（右格留空）
      const g = ACHV_PANEL.grid;
      Achievements.DEFS.forEach((def, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const cx = px + g.x + col * (g.cw + g.gapX);
        const cy = py + g.y + row * (g.ch + g.gapY);
        drawAchvCell(def, cx, cy, !!achvData.unlocked[def.id]);
      });
      // 底部「关闭」次按钮（次样式；关闭返回 S1）
      const b = ACHV_PANEL.closeBtn;
      imgButton('achvCloseBtn', px + b.x, py + b.y, b.w, b.h, '关闭', 'secondary', () => {
        audio.play('button');
        dialog = null;
      });
    }

    /**
     * 成就单元格（310×204、圆角 20，§11.6）：
     * 已解锁——底 #FFFFFF、描边 2px #FF9F43，徽章 badge_<id> 96×96 @(x+16, y+16)，
     * 右下角解锁标记 28×28（绿圆底 #6BCB77 + 白对勾）压徽章角；
     * 未解锁——底 #F2ECE2、描边 2px #EADFCF，徽章 badge_<id>_locked（已预烘焙灰度+60% 不透明，
     * 勿再叠加 alpha），右下角锁定标记 28×28（#B8AFA3 小锁）；
     * 名称 30 bold @(x+124, y+52) 左对齐（解锁 #5D4037 / 未解锁 #8D6E63）；
     * 条件文案 24 @(x+16, y+132) 起、行高 30、最大宽 278、最多 2 行（锁定态同样显示，roadmap 要求）。
     */
    function drawAchvCell(def, x, y, unlocked) {
      ctx.save();
      Render.roundRectPath(ctx, x, y, ACHV_PANEL.grid.cw, ACHV_PANEL.grid.ch, 20);
      ctx.fillStyle = unlocked ? '#FFFFFF' : '#F2ECE2';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = unlocked ? '#FF9F43' : '#EADFCF';
      ctx.stroke();
      ctx.restore();
      // 徽章 96×96 @(x+16, y+16)（@2x 源图按逻辑尺寸绘制，assets/README.md 用法要点 1）
      const img = assets[unlocked ? 'badge_' + def.id : 'badge_' + def.id + '_locked'];
      if (img) ctx.drawImage(img, x + 16, y + 16, 96, 96);
      // 角标 28×28 压在徽章右下角（徽章角点 = (x+112, y+112)）
      drawAchvMark(x + 112, y + 112, unlocked);
      // 名称
      text(def.name, x + 124, y + 52, {
        size: 30,
        weight: 'bold',
        align: 'left',
        color: unlocked ? '#5D4037' : '#8D6E63',
      });
      // 条件文案（≤2 行；固定 7 条文案按 278 宽换行均 ≤2 行，超出部分并尾防截断）
      const lines = wrapParagraph(def.cond, 278, 24);
      const shown = lines.slice(0, 2);
      if (lines.length > 2 && shown.length === 2) shown[1] += lines.slice(2).join('');
      shown.forEach((ln, i) => {
        text(ln, x + 16, y + 132 + i * 30, {
          size: 24,
          align: 'left',
          color: unlocked ? '#8D6E63' : '#B8AFA3',
        });
      });
    }

    /** 徽章角标 28×28：解锁=绿圆底 #6BCB77 + 白对勾；锁定=#B8AFA3 圆底 + 白小锁（§11.6）。 */
    function drawAchvMark(cx, cy, unlocked) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.fillStyle = unlocked ? '#6BCB77' : '#B8AFA3';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.fillStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (unlocked) {
        ctx.beginPath();
        ctx.moveTo(cx - 6, cy);
        ctx.lineTo(cx - 1.5, cy + 5);
        ctx.lineTo(cx + 6.5, cy - 5);
        ctx.stroke();
      } else {
        // 小锁：锁体 + 锁梁（上半圆）
        Render.roundRectPath(ctx, cx - 6, cy - 2, 12, 9, 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx, cy - 2, 3.5, Math.PI, 0);
        ctx.stroke();
      }
      ctx.restore();
    }

    // ------------------------------------------------------------ R-104 成绩分享卡（分享面板/生成/复制）
    /**
     * 结算数据快照（分享图与复制文案共用；打开分享面板时取一次，关闭后数据不变）：
     * - win：stars=本局星数；lose：bestStars=本关历史最佳（普通）/ 今日最佳（每日，0=未通关 3 暗星）
     * - X/Y/Z 口径同 §11.3（引擎 getProgress：已消除/总牌数/剩余）；用时=引擎冻结计时
     * - streak（每日）：胜利=本次打卡后的连续天数；失败=仅今日/昨日已打卡才展示（断签不展示旧值）
     */
    function buildShareData() {
      const isDaily = engine.mode === 'daily' && !!engine.dateKey;
      const prog = engine.getProgress();
      const data = {
        mode: isDaily ? 'daily' : 'normal',
        dateKey: isDaily ? engine.dateKey : null,
        level: engine.levelId,
        win: !!(result && result.win),
        stars: engine.starsEarned,
        bestStars: 0,
        timeMs: engine.getElapsedMs(),
        eliminated: prog.eliminated,
        total: prog.total,
        remaining: prog.remaining,
        streak: 0,
      };
      if (!data.win) {
        if (isDaily) {
          const h = dailyData.history ? dailyData.history[engine.dateKey] : null;
          data.bestStars = h ? h.stars : 0;
        } else {
          data.bestStars = save.best[String(engine.levelId)] || 0;
        }
      }
      if (isDaily) {
        if (data.win) {
          data.streak = dailyResultInfo ? dailyResultInfo.streak : dailyData.streak;
        } else {
          const dk = engine.dateKey;
          const valid =
            dailyData.lastDone === dk || dailyData.lastDone === Daily.addDays(dk, -1);
          data.streak = valid ? dailyData.streak : 0;
        }
      }
      return data;
    }

    /** 打开分享面板（§11.4）：快照数据 → 离屏 Canvas 生成 750×1000 JPEG → 模态打开。 */
    function openSharePanel() {
      const data = buildShareData();
      const txt = DDX.Share.buildText(data);
      const rendered = DDX.Share.renderDataURL(data, assets);
      shareState = {
        data,
        dataURL: rendered ? rendered.dataURL : null,
        bytes: rendered ? rendered.bytes : 0,
        text: txt,
        copiedAt: 0,
        manual: false,
      };
      openDialog('share');
      updateShareDom(nowMs());
    }

    /** 关闭分享面板：清空面板状态回原结算（§11.4「关闭后回到原结算状态，数据不变」）。 */
    function closeSharePanel() {
      dialog = null;
      shareState = null;
    }

    /** 关闭 X / 「关闭」按钮：手动复制态先退出该态（U1-08），否则关闭面板。 */
    function closeShareOrManual() {
      audio.play('button');
      if (shareState && shareState.manual) {
        shareState.manual = false;
        return;
      }
      closeSharePanel();
    }

    /** 「复制文案」：三级回退链（clipboard → execCommand → 只读选中文本），成功后按钮「已复制」1200ms。 */
    function onShareCopy() {
      if (!shareState) return;
      audio.play('button');
      const st = shareState;
      DDX.Share.copyText(st.text).then((level) => {
        if (shareState !== st) return; // 等待期间面板已关闭：丢弃结果
        if (level === 'manual') {
          st.manual = true; // §11.4：面板中央只读选中 textarea + 提示（updateShareDom 同步显示）
        } else {
          st.copiedAt = nowMs();
        }
      });
    }

    /** 分享面板内容（§11.4；面板 660×1180 由 dialogConf/drawDialog 提供，坐标为面板内原点）。 */
    function drawSharePanel(px, py) {
      const s = shareState;
      // 标题「分享成绩」40 bold #5D4037 居中 y=64
      text('分享成绩', px + SHARE_PANEL.w / 2, py + 64, { size: 40, weight: 'bold', color: '#5D4037' });
      // 关闭 X 56×56 @(584,20)，命中区外扩 88×88（iconButton 自动扩展，§7）
      iconButton(
        'shareCloseX',
        { x: px + SHARE_PANEL.closeX.x, y: py + SHARE_PANEL.closeX.y, w: 56, h: 56 },
        null,
        drawDialogCloseX,
        closeShareOrManual
      );
      // 分享图区域：DOM <img> 叠加（updateShareDom 定位）；画布仅绘制失败兜底占位
      if (!s || !s.dataURL) {
        ctx.save();
        Render.roundRectPath(ctx, px + SHARE_PANEL.img.x, py + SHARE_PANEL.img.y, SHARE_PANEL.img.w, SHARE_PANEL.img.h, 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#EADFCF';
        ctx.stroke();
        ctx.restore();
        text('分享图生成失败', px + SHARE_PANEL.w / 2, py + SHARE_PANEL.img.y + SHARE_PANEL.img.h / 2, {
          size: 30,
          color: '#8D6E63',
        });
      }
      // 保存提示两行 26 #8D6E63（roadmap R-104.3 原文）：y=846 / y=884
      text('长按图片保存，截图发布到 TapTap 社区话题', px + SHARE_PANEL.w / 2, py + 846, {
        size: 26,
        color: '#8D6E63',
      });
      text('#通关报站', px + SHARE_PANEL.w / 2, py + 884, { size: 26, color: '#8D6E63' });
      // 「复制文案」主按钮 300×88 @(180,916)（底 #FF9F43、字 36 bold 白）；成功「已复制」1200ms 恢复
      const copied = !!(s && s.copiedAt && nowMs() - s.copiedAt < 1200);
      imgButton(
        'shareCopy',
        px + SHARE_PANEL.copyBtn.x,
        py + SHARE_PANEL.copyBtn.y,
        SHARE_PANEL.copyBtn.w,
        SHARE_PANEL.copyBtn.h,
        copied ? '已复制' : '复制文案',
        'primary',
        onShareCopy,
        { labelSize: 36 }
      );
      // 「关闭」次按钮 300×88 @(180,1024)
      imgButton(
        'shareCloseBtn',
        px + SHARE_PANEL.closeBtn.x,
        py + SHARE_PANEL.closeBtn.y,
        SHARE_PANEL.closeBtn.w,
        SHARE_PANEL.closeBtn.h,
        '关闭',
        'secondary',
        closeShareOrManual
      );
      // 手动复制回退提示（textarea 为 DOM，覆盖在分享图上；提示画在 textarea 下方）
      if (s && s.manual) {
        text('已选中文本，请长按或按 Ctrl+C 复制', px + SHARE_PANEL.w / 2, py + SHARE_PANEL.manual.y + SHARE_PANEL.manual.h + 36, {
          size: 26,
          color: '#8D6E63',
        });
      }
      // 「下载图片」文字链：仅桌面指针环境显示（DOM <a>，updateShareDom 定位/隐藏；触屏不显示不占位）
    }

    /** 写 DOM 样式（去重：同值不重复写，避免每帧样式重算）。 */
    function setShareStyle(el, prop, val) {
      const key = el.id + ':' + prop;
      if (shareDom.applied[key] === val) return;
      shareDom.applied[key] = val;
      el.style[prop] = val;
    }

    /**
     * 分享面板 DOM 覆盖层同步（每帧 draw 调用）：容器显隐、分享图定位/src、弹入动画同步
     * （与画布面板同为居中缩放，0.9→1 easeOutBack 200ms；减少动效 80ms 淡入）、手动复制
     * textarea、桌面「下载图片」链。容器 pointer-events:none，子元素 auto（不挡画布其余输入）。
     */
    function updateShareDom(now) {
      const d = shareDom;
      if (!d.layer) return;
      const open = dialog === 'share' && !!shareState;
      if (open !== d.visible) {
        d.visible = open;
        d.layer.hidden = !open;
        if (!open) {
          // 复位 DOM（防残留）：下次打开重新应用全部样式
          d.applied = {};
          d.lastSrc = '';
          if (d.img) d.img.removeAttribute('src');
          if (d.manual) {
            d.manual.style.display = 'none';
            d.manual.value = '';
          }
          if (d.download) d.download.removeAttribute('href');
        }
      }
      if (!open || !layout) return;
      const L = layout;
      const s = shareState;
      const px = (L.W - SHARE_PANEL.w) / 2;
      const py = (L.logicalH - SHARE_PANEL.h) / 2;
      const age = now - (dialogT0 || now);
      // 弹入动画同步（drawDialog 同曲线；面板与覆盖层同以屏幕中心为基准 → 居中缩放对齐）
      const p = clamp01(age / 200);
      const scale = motionReduced ? 1 : 0.9 + 0.1 * Fx.easeOutBack(p);
      if (d.wrap) {
        setShareStyle(d.wrap, 'transform', 'scale(' + scale.toFixed(4) + ')');
        setShareStyle(d.wrap, 'opacity', motionReduced ? clamp01(age / 80).toFixed(3) : '1');
        setShareStyle(d.wrap, 'left', (L.offX + (px + SHARE_PANEL.img.x) * L.scale).toFixed(2) + 'px');
        setShareStyle(d.wrap, 'top', (L.offY + (py + SHARE_PANEL.img.y) * L.scale).toFixed(2) + 'px');
        setShareStyle(d.wrap, 'width', (SHARE_PANEL.img.w * L.scale).toFixed(2) + 'px');
        setShareStyle(d.wrap, 'height', (SHARE_PANEL.img.h * L.scale).toFixed(2) + 'px');
      }
      // 分享图 <img>：JPEG dataURL(0.92) 展示（长按保存由 CSS -webkit-touch-callout 放开）
      if (d.img) {
        if (s.dataURL) {
          if (d.lastSrc !== s.dataURL) {
            d.img.src = s.dataURL;
            d.lastSrc = s.dataURL;
          }
          setShareStyle(d.img, 'display', 'block');
        } else {
          setShareStyle(d.img, 'display', 'none');
        }
      }
      // 手动复制回退：只读 textarea 560×280 覆盖在分享图上（值=文案，全选待复制）
      if (d.manual) {
        const showManual = !!(s && s.manual);
        setShareStyle(d.manual, 'display', showManual ? 'block' : 'none');
        if (showManual) {
          setShareStyle(d.manual, 'left', (L.offX + (px + SHARE_PANEL.manual.x) * L.scale).toFixed(2) + 'px');
          setShareStyle(d.manual, 'top', (L.offY + (py + SHARE_PANEL.manual.y) * L.scale).toFixed(2) + 'px');
          setShareStyle(d.manual, 'width', (SHARE_PANEL.manual.w * L.scale).toFixed(2) + 'px');
          setShareStyle(d.manual, 'height', (SHARE_PANEL.manual.h * L.scale).toFixed(2) + 'px');
          setShareStyle(d.manual, 'fontSize', Math.max(10, 26 * L.scale).toFixed(2) + 'px');
          setShareStyle(d.manual, 'padding', (16 * L.scale).toFixed(2) + 'px');
          if (d.manual.value !== s.text) {
            d.manual.value = s.text;
            try {
              d.manual.setSelectionRange(0, s.text.length);
            } catch (e) {
              /* 老内核无选区 API：不影响只读展示 */
            }
          }
        }
      }
      // 「下载图片」文字链：仅桌面指针环境（pointer: fine）显示；href=当前 dataURL（本地下载，无网络）
      if (d.download) {
        const showDl = DDX.Share.desktopPointer() && !!s.dataURL;
        setShareStyle(d.download, 'display', showDl ? 'block' : 'none');
        if (showDl) {
          const hit = SHARE_PANEL.downloadHit;
          setShareStyle(d.download, 'left', (L.offX + (px + SHARE_PANEL.w / 2 - hit.w / 2) * L.scale).toFixed(2) + 'px');
          setShareStyle(d.download, 'top', (L.offY + (py + SHARE_PANEL.downloadY - hit.h / 2) * L.scale).toFixed(2) + 'px');
          setShareStyle(d.download, 'width', (hit.w * L.scale).toFixed(2) + 'px');
          setShareStyle(d.download, 'height', (hit.h * L.scale).toFixed(2) + 'px');
          setShareStyle(d.download, 'fontSize', Math.max(10, 26 * L.scale).toFixed(2) + 'px');
          setShareStyle(d.download, 'lineHeight', (hit.h * L.scale).toFixed(2) + 'px');
          if (d.download.getAttribute('href') !== s.dataURL) d.download.setAttribute('href', s.dataURL);
        }
      }
    }

    // ------------------------------------------------------------ S1 主界面
    /**
     * 高屏弹性分配（ued-spec v1.3 §3.1）：extra = logicalH − 1334（仅竖屏高屏 > 0），
     * 选关块（标题 + 两行圆钮）与「怎么玩」入口整体下移 extra/2；其余元素（适龄标识/
     * 忠告面板/牌匾/卖点/开始按钮/进度行）保持顶部固定，底部栏保持底部锚定。
     * 间距保证对任意 extra ≥ 0 成立（§3.1「间距保证」）；drawMenu 与 clientPos 共用，
     * 命中区与绘制位置恒一致。
     */
    function menuShift() {
      if (!layout || !layout.portrait) return 0;
      return Math.max(0, (layout.logicalH - Layout.H) / 2);
    }

    function drawMenu(now) {
      const L = layout;
      const bg = assets.start_bg;
      // ued-spec v1.3 §3.1 高屏适配：start_bg「宽适配 + 顶部锚定」恒 1:1 绘制（bgS ≡ 1），
      // 不再按屏高 cover 拉伸——牌匾/LOGO 全竖屏比例恒定（修正高屏下卖点落入牌匾下部、
      // 开始按钮距牌匾底缘仅 ~6px 的既有问题）。绘制前全屏先填 #FFF6E9，资产覆盖逻辑
      // y 0–1334，其下区域（y > 1334）露底色——资产底边实测均匀 #FFF6E9、y1200–1334
      // 无装饰，衔接无缝（tests/e2e/run-e2e.js 高屏色带扫描断言）。无资产回退渐变背景。
      ctx.fillStyle = '#FFF6E9';
      ctx.fillRect(0, 0, L.W, L.logicalH);
      if (bg) {
        const nw = bg.width / 2;
        const nh = bg.height / 2;
        const bgS = L.W / nw; // 宽适配：资产逻辑宽 750 = L.W → 恒 1:1
        ctx.drawImage(bg, 0, 0, nw * bgS, nh * bgS);
      } else {
        gradBackground();
      }
      // L0a 氛围星点（仅非默认主题且 S1、空白带裁剪、≤12、α≤0.35、24Hz；对局内 0）
      fx.drawAmbient(ctx, now, L, screen === 'menu' && !dialog && !result);
      // 高屏弹性位移（选关块 + 怎么玩，§3.1）
      const shift = menuShift();
      if (!L.portrait) {
        text('竖屏体验最佳', L.W / 2, 44, { size: 26, color: '#B8AFA3' });
      }

      // 启动页合规落位：健康游戏忠告 + 「12+」适龄标识（compliance.md 4.1/4.3，整改 G1/G2）
      drawCompliance();
      // R-102 成就入口胶囊（ued-spec v1.4 §11.1：32, 安全区+20, 196×52；命中 (24, 安全区+2, 212, 88)，
      // icon_trophy 32×32 +「成就」+「X/7」；点击打开成就面板 §11.6）。与 12+ 徽标（x626..718）及
      // 忠告面板（y210 起）不冲突：真实刘海机安全区 ≤88 → 命中区底 ≤178 < 210，合规落位不被遮挡。
      drawAchvCapsule(now);
      // v1.7 主题入口胶囊（x=252..428，命中 192×88；与成就胶囊并列，不重叠合规落位）
      drawThemeCapsule(now);

      // LOGO（牌匾为 start_bg 资产元素：图像 rect 140,400 470×170 → 中心 375,485；
      // colors.md §6：主色 + 深棕描边）。ued-spec v1.3 §3.1：背景宽适配 + 顶部锚定恒
      // 1:1，牌匾在所有竖屏比例下恒定，LOGO 固定 (375,487) 96 bold + 6px #5D4037 描边
      // （lineJoin round），不再随屏比缩放。「消消星球」为 4 字：4×96=384px < 牌匾内宽
      // 450px，两侧各余约 30px（ued-spec v1.2 实测）；多分辨率牌匾适配校验见
      // tests/e2e/run-e2e.js 启动页 LOGO 断言。v1.4 §11.1：坐标不变。
      text('消消星球', 375, 487, {
        size: 96,
        weight: 'bold',
        color: '#FF9F43',
        stroke: '#5D4037',
        strokeW: 6,
      });

      // 卖点（GDD §1；v1.4 §11.1 坐标不变）
      text('点击堆叠的牌收入卡槽，集齐 3 张相同即可消除', 375, 616, { size: 34, color: '#8D6E63' });
      text('清空牌堆获胜 —— 7 格卡槽塞满则失败', 375, 662, { size: 34, color: '#8D6E63' });

      // 开始按钮（进入当前进度关；v1.4 §11.1 坐标不变 135,700 480×120）
      imgButton('start', 135, 700, 480, 120, '开始游戏', 'primary', () => {
        audio.play('button');
        startLevel(save.unlocked);
      }, { labelSize: 48 });

      // R-101 每日挑战入口卡片（ued-spec v1.4 §11.1：40, 848+shift, 670×136；
      // 今日态每帧重算，跨日自动刷新；与选关块整体下移 shift）
      drawDailyCard(now, shift);

      // 选关标题行（v1.4 §11.1：左对齐 x=40 y=1012+shift）+ 进度行并入右端（x=710 y=1014+shift）
      const totalStars = Object.values(save.best).reduce((a, b) => a + b, 0);
      text('选择关卡', 40, 1012 + shift, { size: 32, weight: 'bold', color: '#8D6E63', align: 'left' });
      text('已解锁 ' + save.unlocked + '/10 · ★ ' + totalStars + '/30', 710, 1014 + shift, {
        size: 26,
        color: '#B8AFA3',
        align: 'right',
      });

      // 选关（2 行 × 5，圆钮 76、圆心距 100、行距 102；v1.4 §11.1；高屏整块下移 shift）
      const circle = 76;
      for (let i = 1; i <= 10; i++) {
        const row = Math.floor((i - 1) / 5);
        const col = (i - 1) % 5;
        const cx = 175 + col * 100;
        const cy = 1080 + shift + row * 102;
        drawLevelCircle(i, cx, cy, circle, now);
      }

      // 底部栏（v1.4 §11.1）：怎么玩（左，原独立行移入）+ 隐私政策（中，不变）+ 音效（右，不变）
      // 法务终审建议（compliance.md 清单第 15 项）：无自绘平台标识；如需平台徽标，
      // 上线提交时改用 TapTap 官方徽标规范（不在本次范围）。
      // 设置图标位（x=566..630，命中 550..638）为 v1.2 预留（§12），v1.1 不绘制。
      const bottomY = L.logicalH - L.safeBottomL - 76;
      // 「怎么玩」：? 圆图标 32×32（x=40..72）+ 文字 30 bold（x=80 左对齐）；命中 (32, bottomY−12, 178, 88)
      const rulesCy = bottomY + 32;
      ctx.save();
      ctx.beginPath();
      ctx.arc(56, rulesCy, 16, 0, Math.PI * 2);
      ctx.strokeStyle = '#8D6E63';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
      text('?', 56, rulesCy + 1, { size: 22, color: '#8D6E63' });
      text('怎么玩', 80, rulesCy, { size: 30, color: '#8D6E63', weight: 'bold', align: 'left' });
      addRegion('rulesEntry', 32, bottomY - 12, 178, 88, () => {
        audio.play('button');
        openDialog('rules');
      });
      // 「隐私政策」文字链接（G3 法务裁定：启动页底部；居中排布，与右端音效开关不重叠）
      const pvLabel = '隐私政策';
      const pvW = textWidth(pvLabel, 28);
      text(pvLabel, L.W / 2, bottomY + 32, { size: 28, color: '#8D6E63' });
      ctx.save(); // 下划线示链接
      ctx.strokeStyle = '#8D6E63';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(L.W / 2 - pvW / 2, bottomY + 32 + 19);
      ctx.lineTo(L.W / 2 + pvW / 2, bottomY + 32 + 19);
      ctx.stroke();
      ctx.restore();
      addRegion('privacyEntry', L.W / 2 - pvW / 2 - 24, bottomY - 12, pvW + 48, 88, () => {
        audio.play('button');
        openDialog('privacy');
      });
      iconButton(
        'soundMenu',
        { x: L.W - 40 - 64, y: bottomY, w: 64, h: 64 },
        audio.isMuted() ? 'icon_sound_off' : 'icon_sound_on',
        null,
        toggleSound
      );
    }

    // ------------------------------------------------------------ 启动页合规元素（整改 G1/G2）
    function drawCompliance() {
      const L = layout;
      // 「12+」适龄标识：右上角小徽标（距顶 ≥ 安全区+20，ued-spec §2；右上角无功能元素，不遮挡）
      const bw = 92;
      const bh = 52;
      const bx = L.W - 32 - bw;
      const by = L.safeTopL + 20;
      ctx.save();
      Render.roundRectPath(ctx, bx, by, bw, bh, 14);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#FF9F43';
      ctx.stroke();
      ctx.restore();
      text(AGE_RATING, bx + bw / 2, by + bh / 2 + 1, { size: 30, weight: 'bold', color: '#FF9F43' });

      // 健康游戏忠告：LOGO 牌匾上方小字面板（文案逐字 compliance.md 4.1；配色字号见 ued-spec §6）
      const pw = 520;
      const ph = 158;
      const px = (L.W - pw) / 2;
      const py = 210;
      ctx.save();
      Render.roundRectPath(ctx, px, py, pw, ph, 20);
      ctx.fillStyle = 'rgba(255,253,248,0.94)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#EADFCF';
      ctx.stroke();
      ctx.restore();
      HEALTH_ADVICE.forEach((ln, i) => {
        const isTitle = i === 0;
        text(ln, L.W / 2, py + (isTitle ? 28 : 60 + (i - 1) * 28), {
          size: isTitle ? 28 : 26,
          weight: isTitle ? 'bold' : undefined,
          color: isTitle ? '#5D4037' : '#8D6E63',
        });
      });
    }

    // ------------------------------------------------------------ G3 隐私政策弹层排版
    // 行首标点禁排（中文排版惯例）：溢出的标点随上行尾，不单起一行
    const NO_LINE_START = '。，、；：！？）》」』】…·';

    function wrapParagraph(str, maxW, size) {
      ctx.save();
      ctx.font = size + 'px ' + FONT;
      const out = [];
      let cur = '';
      for (const ch of str) {
        if (cur && ctx.measureText(cur + ch).width > maxW) {
          if (NO_LINE_START.indexOf(ch) >= 0) {
            out.push(cur + ch); // 标点挂尾（允许微量超宽），不放行首
            cur = '';
          } else {
            out.push(cur);
            cur = ch;
          }
        } else {
          cur += ch;
        }
      }
      if (cur) out.push(cur);
      ctx.restore();
      return out;
    }

    // 隐私弹层排版（静态文案，首帧计算后缓存）：面板宽 640（同规则弹窗），正文 26px（ued-spec §6.2 下限）
    let privacyLay = null;
    function privacyLayout() {
      if (privacyLay) return privacyLay;
      const size = 26;
      const lineH = 36;
      const panelW = 640;
      const padX = 48;
      const maxW = panelW - padX * 2;
      const blocks = PRIVACY_PARAGRAPHS.slice(1).map((p, idx) => ({
        lines: wrapParagraph(p, maxW, size),
        gapBefore: idx > 0 ? 14 : 0, // 段间距（引言/条款/落款之间）
      }));
      const bodyH = blocks.reduce((h, b) => h + b.gapBefore + b.lines.length * lineH, 0);
      const bodyTop = 124; // 标题区高度
      const btnH = 88;
      const h = bodyTop + bodyH + 28 + btnH + 32;
      privacyLay = { size, lineH, panelW, padX, bodyTop, btnH, blocks, bodyH, h };
      return privacyLay;
    }

    function drawLevelCircle(i, cx, cy, d, now) {
      const unlocked = i <= save.unlocked;
      const isCurrent = unlocked && i === save.unlocked;
      const stars = save.best[String(i)] || 0;
      let scale = 1;
      if (isCurrent) {
        // 当前进度关：呼吸放大 1.0→1.06，周期 1200ms（§3.1）
        const p = (now % 1200) / 1200;
        const tri = 1 - Math.abs(2 * p - 1);
        scale = 1 + 0.06 * Fx.easeInOutSine(tri);
      }
      if (pressedRegion && pressedRegion.id === 'level' + i) scale *= 0.96;
      const r = (d / 2) * scale;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      if (!unlocked) {
        ctx.fillStyle = '#EDE6DA';
        ctx.fill();
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = isCurrent ? '#FF6B6B' : '#FF9F43';
        ctx.stroke();
      }
      ctx.restore();
      text(unlocked ? String(i) : '🔒', cx, cy + 2, {
        size: unlocked ? 36 : 30, // v1.4 §11.1：圆钮 76，数字 36 bold
        weight: 'bold',
        color: unlocked ? '#5D4037' : '#B8AFA3',
      });
      if (unlocked && stars > 0) {
        // v1.4 §11.1：已通关星 14×14、间距 4，居中于圆下方 y=cy+44..+58
        const sw = 14;
        const sx = cx - (3 * sw + 2 * 4) / 2;
        for (let k = 0; k < 3; k++) {
          const img = assets[k < stars ? 'star_full' : 'star_empty'];
          if (img) ctx.drawImage(img, sx + k * (sw + 4), cy + 44, sw, sw);
        }
      }
      if (unlocked) {
        addRegion('level' + i, cx - d / 2, cy - d / 2, d, d, () => {
          audio.play('button');
          startLevel(i);
        });
      }
    }

    // ------------------------------------------------------------ S2 对局界面
    function gradBackground() {
      const g = ctx.createLinearGradient(0, 0, 0, layout.logicalH);
      g.addColorStop(0, '#FFF6E9');
      g.addColorStop(1, '#FFE8CC');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, layout.W, layout.logicalH);
    }

    function drawGame(now) {
      const L = layout;
      gradBackground();
      const tf = Layout.pileTransform(L, engine.bounds);

      // 顶栏：返回 / 暂停 / 音效（§3.2）
      iconButton('back', L.topBar.back, 'icon_back', null, () => {
        audio.play('button');
        if (engine.status === 'playing') {
          engine.pause();
          quitFrom = 's2'; // 取消→恢复对局（§3.4 放弃确认原行为）
          openDialog('confirmQuit');
        } else {
          goMenu();
        }
      });
      iconButton('pause', L.topBar.pause, null, drawPauseGlyph, () => {
        audio.play('button');
        if (engine.status === 'playing' && !engine.paused) {
          engine.pause();
          openDialog('pause');
        }
      });
      iconButton(
        'soundGame',
        L.topBar.sound,
        audio.isMuted() ? 'icon_sound_off' : 'icon_sound_on',
        null,
        toggleSound
      );
      // 标题行：普通关「第 N 关」；每日挑战「每日挑战 · MM月DD日」（按开局日期，R-101；
      // 字号 30 bold 见 ued-spec v1.4 §11.2 顶栏标题槽位）
      if (engine.mode === 'daily' && engine.dateKey) {
        text('每日挑战 · ' + fmtMonthDay(engine.dateKey), L.W / 2, L.topBar.back.y + 36, {
          size: 30,
          weight: 'bold',
        });
      } else {
        text('第 ' + engine.levelId + ' 关', L.W / 2, L.topBar.back.y + 36, {
          size: 34,
          weight: 'bold',
        });
      }

      // 牌堆区：背景板 → L0b 拖尾/落位星点（牌层之下）→ 牌堆 → 消除收尾
      Render.drawPile(ctx, engine, L, assets, fx, {
        tf,
        pressedId: pressedTile ? pressedTile.id : null,
        pressT0: pressedTile ? pressedTile.t0 : 0,
        now,
        reduced: motionReduced, // R-105 §11.7：取消按下缩放/暗牌抖动改红描边
        themeAssets,
        onAfterBg: (c) => fx.drawTrails(c, now),
      });
      Render.drawVanished(ctx, engine, L, assets, fx, now, themeAssets);

      // L1a 牌堆局部 VFX（非默认主题：裁剪在牌堆区，位于牌层之上、槽位栏/道具/顶栏/面板之下）
      if (themeId !== 'default') fx.drawPileVfx(ctx, now, L, assets);

      // 临时区
      Render.drawTempArea(ctx, engine, L, assets, fx, { now, themeAssets });

      // 卡槽栏（失败碎裂阶段：抖动 + 裂纹 + 灰化，§5.6）
      const slotFx =
        result && !result.win && now - result.t0 < 600
          ? {
              shakeAmp: Math.max(0, 6 * (1 - (now - result.t0) / 400)),
              cracks: clamp01((now - result.t0) / 250),
              gray: now - result.t0 > 150,
            }
          : {};
      Render.drawSlotBar(ctx, engine, L, assets, fx, {
        now,
        slotFx,
        reduced: motionReduced,
        themeAssets,
      });

      // 道具区
      drawItemBar(now);

      // 默认主题：v1.1 现状参数/观感（层序归位：位于结算/弹窗/Toast 之下，槽位之上）
      if (themeId === 'default') fx.drawPileVfx(ctx, now, L, assets);

      // L1b 提示高亮层（高于 L1a 瞬态 VFX；低于模态/Toast/面板；五主题最终色 §18.3）
      Render.drawHint(ctx, engine, L, assets, fx, {
        tf,
        now,
        themeId,
        reduced: motionReduced,
        hintFor: Rewards.hintFor,
      });
    }

    function drawItemBar(now) {
      const L = layout;
      const bw = Layout.ITEM_BTN;
      const totalW = 4 * bw + 3 * 40;
      const x0 = (L.W - totalW) / 2;
      for (let i = 0; i < ITEM_ORDER.length; i++) {
        const name = ITEM_ORDER[i];
        const x = x0 + i * (bw + 40);
        const y = L.items.y;
        const charges = engine.items[name] || 0;
        const avail = engine.itemAvailability(name);
        const usable = avail.usable && charges > 0 && engine.status === 'playing' && !engine.paused;
        const exhausted = charges <= 0;
        const pressed = pressedRegion && pressedRegion.id === 'item_' + name;

        // 按钮底：可用白底橙描边；用尽/不可用灰底（§3.2/§4）
        ctx.save();
        const scale = pressed && usable ? 0.96 : 1;
        const ww = bw * scale;
        const xx = x + (bw - ww) / 2;
        Render.roundRectPath(ctx, xx, y, ww, bw, 24);
        if (usable || exhausted === false) {
          ctx.fillStyle = usable ? '#FFFFFF' : '#F7F1E6';
        } else {
          ctx.fillStyle = '#EDE6DA';
        }
        ctx.fill();
        if (usable) {
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#FF9F43';
          ctx.stroke();
        }
        ctx.restore();

        // 图标 64×64（用尽降 alpha 0.4，colors.md §5）
        ctx.save();
        if (exhausted || !usable) ctx.globalAlpha = 0.4;
        const ico = 64;
        const ix = x + bw / 2 - ico / 2;
        const iy = y + bw / 2 - ico / 2 - 6;
        const imgName = name === 'hint' ? null : name === 'out' ? 'icon_remove' : name === 'undo' ? 'icon_undo' : 'icon_shuffle';
        const img = imgName ? assets[imgName] : null;
        if (img) ctx.drawImage(img, ix, iy, ico, ico);
        else drawHintGlyph(x + bw / 2, iy + ico / 2, ico);
        ctx.restore();

        // 次数徽标 44×44（用尽不显示，§3.2）
        if (!exhausted) {
          const bx = x + bw - 14;
          const by = y + bw - 14;
          ctx.save();
          ctx.beginPath();
          ctx.arc(bx, by, 22, 0, Math.PI * 2);
          ctx.fillStyle = '#FF6B6B';
          ctx.fill();
          ctx.restore();
          text(String(charges), bx, by + 1, { size: 26, weight: 'bold', color: '#FFFFFF' });
        }

        addRegion('item_' + name, x, y, bw, bw, () => useItem(name));
      }
    }

    // R-105 道具按钮自身动画期间锁定（§11.8/U1-10）：防重复扣次/重复执行。
    // 窗口 = 对应道具动画时长 + 余量（移出 250+120stagger / 撤销 200 / 洗牌 300+150stagger / 提示高亮即生效）。
    const ITEM_LOCK_MS = { out: 450, undo: 280, shuffle: 520, hint: 320 };
    const itemLockUntil = { out: 0, undo: 0, shuffle: 0, hint: 0 };

    function useItem(name) {
      const charges = engine.items[name] || 0;
      // 道具按钮自身动画期间锁定：连点忽略（不重复扣次/不重复执行）
      if (nowMs() < itemLockUntil[name]) return;
      if (charges <= 0) {
        // §4：用尽即禁用态，点击无响应且播轻提示 + Toast（穷举场景之一）
        audio.play('button');
        showToast(ITEM_NAMES[name] + '次数已用完');
        return;
      }
      const avail = engine.itemAvailability(name);
      if (!avail.usable) return; // 暂不可用（如无可撤销步骤）：按钮已置灰，静默
      audio.play('button');
      if (name === 'shuffle') {
        // 洗牌翻面动画：先快照旧类型（§5.7 中点换图案）；
        // R-105 减少动效（§11.7）：图案直接替换（无翻面）
        const snap = {};
        for (const t of engine.pileTiles()) snap[t.id] = t.type;
        const r = engine.useItem('shuffle');
        if (r.ok) {
          itemLockUntil[name] = nowMs() + ITEM_LOCK_MS[name];
          if (!motionReduced) {
            const now = nowMs();
            for (const t of engine.pileTiles()) fx.addFlip(t.id, snap[t.id], now, t.id);
          }
        }
        return;
      }
      const r = engine.useItem(name);
      if (r.ok) itemLockUntil[name] = nowMs() + ITEM_LOCK_MS[name];
    }

    // ------------------------------------------------------------ 引擎事件 → 动画
    function bindEngine() {
      engine.onEvent = (evt) => {
        const now = nowMs();
        switch (evt.type) {
          case 'moved': {
            // 入槽/取回飞行（§5.2）；R-105 减少动效改 80ms 淡入（§11.7）+ 触感 8ms
            const tile = engine.tileById(evt.tileId);
            if (!tile) break;
            if (evt.from !== 'temp') haptic(8); // 可点牌成功入槽 8ms（§11.8）
            const to = layout.slotCell(engine.slot.tiles.indexOf(tile));
            if (motionReduced) {
              if (tile.state === 'gone') {
                // 本步触发消除：淡入目标 = 消除前所在格（tile.fx.at），随后高亮消失
                const atRect =
                  tile.fx && tile.fx.where === 'temp'
                    ? render_tempCell(tile.fx.at)
                    : tile.fx
                      ? layout.slotCell(tile.fx.at)
                      : to;
                fx.fadeIn(evt.tileId, atRect, now, 80);
              } else {
                fx.fadeIn(evt.tileId, to, now, 80);
              }
              break;
            }
            if (tile.state === 'gone') {
              // 本步触发消除：先补飞行动画（160ms），消除动画在 'eliminated' 中带延迟注册
              const tfGone = Layout.pileTransform(layout, engine.bounds);
              const fromGone =
                evt.from === 'temp'
                  ? render_tempCell(evt.fromTempIndex)
                  : Render.pileTileRect(tile, tfGone);
              fx.flyLinear(evt.tileId, fromGone, to, now, 160);
            } else if (evt.from === 'temp') {
              const from = render_tempCell(evt.fromTempIndex);
              fx.flyLinear(evt.tileId, from, to, now, 200);
            } else {
              const tf = Layout.pileTransform(layout, engine.bounds);
              const from = Render.pileTileRect(tile, tf);
              fx.flyToSlot(evt.tileId, from, to, now);
            }
            break;
          }
          case 'eliminated': {
            // 消除动画由 markVanish 的 tile.fx 驱动收尾；这里挂粒子/闪光/连消
            // R-105 触感：三消 15ms（§11.8）
            haptic(15);
            const first = engine.tileById(evt.tiles[0]);
            if (!first || !first.fx) break;
            const where = first.fx.where;
            const at = first.fx.at;
            const anchor = first.fx.anchor;
            const anchorRect = where === 'temp' ? render_tempCell(anchor) : layout.slotCell(anchor);
            // 主题牌堆局部 VFX 锚点（L1a 裁剪在牌堆区）：取被消三牌在原牌堆区的包围盒 / 临时区格
            const tfNow = Layout.pileTransform(layout, engine.bounds);
            const burstRects = evt.tiles
              .map((id) => {
                const t = engine.tileById(id);
                const fxInfo = t && t.fx;
                if (!t) return null;
                if (fxInfo && fxInfo.where === 'temp') return render_tempCell(fxInfo.at);
                return Render.pileTileRect(t, tfNow);
              })
              .filter(Boolean);
            let burstRect = anchorRect;
            if (burstRects.length) {
              let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
              for (const r of burstRects) {
                bx0 = Math.min(bx0, r.x);
                by0 = Math.min(by0, r.y);
                bx1 = Math.max(bx1, r.x + r.w);
                by1 = Math.max(by1, r.y + r.h);
              }
              burstRect = { x: bx0, y: by0, w: bx1 - bx0, h: by1 - by0 };
            }
            // 减少动效（§11.7）：高亮 ≤120ms 后直接消失；时序衔接 80ms 淡入
            const vanishDelay = motionReduced ? 80 : where === 'temp' ? 0 : 160;
            fx.addVanish(
              evt.tiles.map((id) => {
                const t = engine.tileById(id);
                const fxInfo = t && t.fx;
                const r =
                  fxInfo && fxInfo.where === 'temp'
                    ? render_tempCell(fxInfo.at)
                    : layout.slotCell(fxInfo ? fxInfo.at : at);
                return { tileId: id, rect: r };
              }),
              anchorRect,
              now + vanishDelay,
              evt.combo,
              motionReduced,
              burstRect
            );
            if (evt.combo >= 2) {
              fx.addComboFloat(
                '连消 ×' + evt.combo,
                layout.W / 2,
                layout.slotBar.y - 160,
                now + vanishDelay + (motionReduced ? 0 : 120),
                motionReduced
              );
            }
            // R-102 成就：对局中 5 连消（a_combo5，2 秒连消窗口内 maxCombo≥5）
            unlockAchievements(
              Achievements.evaluate({ event: 'combo', maxCombo: engine.maxCombo }, achvData.unlocked)
            );
            refreshRewards(); // 霓虹（a_combo5）等确定性解锁即时入队
            break;
          }
          case 'undone': {
            // 撤回：沿原路径飞回牌堆原位（§5.7，200ms）；
            // R-105 减少动效（§11.7）：牌在目标位置 80ms 淡入（无飞行）
            const tile = engine.tileById(evt.tileId);
            if (!tile) break;
            const tf = Layout.pileTransform(layout, engine.bounds);
            const to = Render.pileTileRect(tile, tf);
            if (motionReduced) {
              fx.fadeIn(evt.tileId, to, now, 80);
              break;
            }
            let from;
            if (evt.fromSlotIndex >= 0) from = layout.slotCell(evt.fromSlotIndex);
            else if (evt.fromTempIndex >= 0) from = render_tempCell(evt.fromTempIndex);
            else from = to;
            fx.flyLinear(evt.tileId, from, to, now, 200);
            break;
          }
          case 'outMoved': {
            // 移出：槽前 3 张依次飞向临时区（§5.7，250ms、60ms stagger）；
            // R-105 减少动效（§11.7）：牌在目标位置 80ms 淡入（无飞行、无 stagger）
            if (motionReduced) {
              for (const m of evt.moves) {
                fx.fadeIn(m.id, render_tempCell(m.tempIndex), now, 80);
              }
              break;
            }
            for (const m of evt.moves) {
              const from = layout.slotCell(m.slotIndex);
              const to = render_tempCell(m.tempIndex);
              fx.flyLinear(m.id, from, to, now, 250, m.slotIndex * 60);
            }
            break;
          }
          case 'won': {
            result = { win: true, t0: now + 250, starsPlayed: 0, confetti: false };
            // 引擎已 recordWin 写存档：重读保持场景 save 最新（失败面板「本关最佳」口径）
            save = storage.load();
            // R-101 每日挑战打卡：按「开局日期」写 ddx_daily（跨日对局记到开局日期）；
            // 同日重玩取最高星/最佳用时（updateDaily 内合并）；普通关不走此分支。
            if (engine.mode === 'daily' && evt.dateKey) {
              dailyData = Daily.updateDaily(dailyData, evt.dateKey, {
                stars: engine.starsEarned,
                timeMs: engine.getElapsedMs(),
              });
              storage.saveDaily(dailyData);
              dailyResultInfo = {
                dateKey: evt.dateKey,
                streak: dailyData.streak,
                stars: engine.starsEarned,
              };
              // R-102 成就：每日打卡连续 3 天（a_daily3；每日挑战只走 daily 事件，不触发关卡系成就）
              unlockAchievements(
                Achievements.evaluate({ event: 'daily', streak: dailyData.streak }, achvData.unlocked)
              );
            } else if (engine.mode !== 'daily') {
              // R-102 成就：普通关胜利（a_first_win / a_level10 / a_pure3 / a_all_star /
              // a_rescue（rescuedThisRun）/ a_combo5（maxCombo））
              unlockAchievements(
                Achievements.evaluate(
                  {
                    event: 'win',
                    level: engine.levelId,
                    stars: engine.starsEarned,
                    itemUses: engine.itemsUsed,
                    rescued: !!engine.rescuedThisRun,
                    maxCombo: engine.maxCombo,
                    streak: dailyData.streak,
                    bestStars: save.best,
                  },
                  achvData.unlocked
                )
              );
            }
            refreshRewards(); // 第 5/10 关、每日累计/五连消等主题解锁即时入队（幂等）
            break;
          }
          case 'lost': {
            result = { win: false, t0: now, starsPlayed: 0, confetti: false };
            haptic([30, 40, 30]); // R-105 触感：失败 [30,40,30]（§11.8）
            break;
          }
          case 'rescued': {
            showToast('已用「' + (evt.item === 'out' ? '移出' : '撤销') + '」挽救');
            break;
          }
        }
      };
    }

    function render_tempCell(i) {
      // 与 render.js 临时区牌绘制位置一致（80×104 格内居中 72×96）
      const rect = layout.tempCell(i);
      return { x: rect.x + (rect.w - 72) / 2, y: rect.y + (rect.h - 96) / 2, w: 72, h: 96 };
    }

    // ------------------------------------------------------------ S3 结算
    /**
     * @param {number} now
     * @param {object} [opts] { noMask } R-104：分享面板打开时遮层由 drawDialog 统一绘制
     *        （§11.4 遮层 0.55 淡入 150ms），结算面板不再叠加自身遮层（避免双重压暗）。
     */
    function drawResult(now, opts) {
      const L = layout;
      const r = result;
      const age = now - r.t0;
      if (age < 0) return;

      // 失败：碎裂阶段（0-600ms）不弹面板（§5.6）
      const panelDelay = r.win ? 0 : 600;
      if (age < panelDelay) return;

      const pAge = age - panelDelay;
      // 失败结算面板打开：清空/暂停全部对局 VFX 与氛围/拖尾（无彩带；§16.2）
      if (!r.win && !r.failCleared) {
        r.failCleared = true;
        fx.clearAll();
      }
      // 遮层淡入 150ms（§3.3）；R-105 减少动效（§11.7）：80ms 淡入
      if (!opts || !opts.noMask) {
        const maskA = clamp01(pAge / (motionReduced ? 80 : 150)) * 0.55;
        ctx.fillStyle = 'rgba(93,64,55,' + maskA.toFixed(3) + ')';
        ctx.fillRect(0, 0, L.W, L.logicalH);
      }
      // L2a 胜利彩带：结算遮层之上、结算面板之下；任一模态打开时隐藏（Q2）
      if (r.win) {
        if (!r.confetti && pAge >= 1300) {
          r.confetti = true;
          if (!motionReduced && !lowfx && !dialog) fx.startConfetti(now);
        }
        if (!dialog) fx.drawConfetti(ctx, now, assets, L.logicalH);
      }

      // 面板尺寸（弹入 0.8→1）：普通胜 620×940（v1.4 §11.3 表1，R-104 加「分享成绩」次按钮）/
      // 每日胜 620×820（v1.4 §11.3 表2）/ 失败 620×840（v1.4 §11.3 表3/表4；R-103）
      const isDailyWin = r.win && engine.mode === 'daily' && !!engine.dateKey;
      const isDailyLose = !r.win && engine.mode === 'daily' && !!engine.dateKey;
      const pw = 620;
      const ph = r.win ? (isDailyWin ? 820 : 940) : 840;
      const px = (L.W - pw) / 2;
      const py = (L.logicalH - ph) / 2;
      const popP = clamp01(pAge / 250);
      const scale = motionReduced ? 1 : 0.8 + 0.2 * Fx.easeOutBack(popP);
      ctx.save();
      if (motionReduced) ctx.globalAlpha = clamp01(pAge / 80);
      ctx.translate(L.W / 2, L.logicalH / 2);
      ctx.scale(scale, scale);
      ctx.translate(-L.W / 2, -L.logicalH / 2);
      Render.roundRectPath(ctx, px, py, pw, ph, 32);
      ctx.fillStyle = '#FFF6E9';
      ctx.fill();
      ctx.strokeStyle = 'rgba(93,64,55,0.12)';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (r.win) {
        // v1.4 §11.3 表2：每日胜利面板顶部小标签「每日挑战 · MM月DD日」28 #8D6E63 y=64
        if (isDailyWin) {
          text('每日挑战 · ' + fmtMonthDay(engine.dateKey), L.W / 2, py + 64, {
            size: 28,
            color: '#8D6E63',
          });
        }
        // v1.4 §11.3 表1/表2：标题「通关！」居中 y=136、星组顶 y=206（普通关面板已重排 620×940）
        text('通关！', L.W / 2, py + 136, { size: 88, weight: 'bold', color: '#FF9F43' });
        // 星星逐颗点亮（§5.5：自 400ms 起，每颗间隔 300ms；星 120×120、间距 40，顶 y=206）
        const stars = engine.starsEarned;
        const sw = 120;
        const sgap = 40;
        const sx0 = L.W / 2 - (3 * sw + 2 * sgap) / 2;
        const starTop = py + 206;
        for (let k = 0; k < 3; k++) {
          const litAt = 400 + k * 300;
          const sx = sx0 + k * (sw + sgap);
          const sy = starTop;
          // 底星（未点亮态）
          const emptyImg = assets.star_empty;
          if (emptyImg) ctx.drawImage(emptyImg, sx, sy, sw, sw);
          if (k < stars) {
            if (motionReduced) {
              const fullImg = assets.star_full;
              if (fullImg) ctx.drawImage(fullImg, sx, sy, sw, sw);
              continue;
            }
            if (pAge >= litAt && r.starsPlayed <= k) {
              r.starsPlayed = k + 1;
              audio.play('winStar', { star: k });
            }
            if (pAge >= litAt) {
              const sp = clamp01((pAge - litAt) / 200);
              const ss = sp < 0.5 ? Fx.easeOutBack(sp * 2) * 1.3 : 1.3 - 0.3 * ((sp - 0.5) * 2);
              const w = sw * Math.min(ss, 1.3);
              // 星芒底光（主题：glowTint 离屏 tint 一次；默认不变）
              if (assets.glow) {
                ctx.save();
                ctx.globalAlpha = Math.max(0, 0.8 - sp * 0.6);
                let glowImg = assets.glow;
                if (themeId !== 'default' && themeAssets && !lowfx && fx.tintedImage) {
                  const tint = (Rewards.vfxFor(themeId) || {}).glowTint;
                  if (tint) glowImg = fx.tintedImage('glow', assets.glow, tint) || assets.glow;
                }
                ctx.drawImage(glowImg, sx + sw / 2 - 90, sy + sw / 2 - 90, 180, 180);
                ctx.restore();
              }
              const fullImg = assets.star_full;
              if (fullImg) {
                ctx.drawImage(fullImg, sx + (sw - w) / 2, sy + (sw - w) / 2, w, w);
              }
            }
          }
        }
        // 用时/信息行（§9：用时仅展示，不参与星级；v1.4 §11.3 通用：时间格式统一 mm:ss）。
        // 表1/表2：「用时 mm:ss」y=396 + 信息行 y=444（每日=「连续打卡 N 天」替换普通关「剩余槽位」）。
        text('用时 ' + fmtMsTime(engine.getElapsedMs()), L.W / 2, py + 396, {
          size: 40,
          color: '#5D4037',
        });
        if (isDailyWin) {
          const streak = dailyResultInfo ? dailyResultInfo.streak : dailyData.streak;
          text('连续打卡 ' + streak + ' 天', L.W / 2, py + 444, { size: 30, color: '#8D6E63' });
        } else {
          text('剩余槽位 ' + (7 - engine.slot.tiles.length) + ' / 7', L.W / 2, py + 444, {
            size: 30,
            color: '#8D6E63',
          });
        }
        // 彩带：星星点完启动（已在遮层之上、面板之下绘制；§5.5 / §16.2 L2a）
        // R-101：每日挑战无「下一关」——主按钮「再玩一次」y=496..600（v1.4 §11.3 表2），
        // 次按钮「重玩」省略；普通关按 v1.4 §11.3 表1 重排（620×940，R-104 加「分享成绩」）。
        // 重开统一走幂等 restartCurrent（R-103）。
        if (isDailyWin) {
          // 表2：「再玩一次」y=496..600 →「分享成绩」次按钮 y=620..708（R-104）→ 文字链 y=758
          imgButton('resultNext', L.W / 2 - 150, py + 496, 300, 104, '再玩一次', 'primary', () => {
            audio.play('button');
            restartCurrent();
          });
          imgButton('resultShare', L.W / 2 - 150, py + 620, 300, 88, '分享成绩', 'secondary', () => {
            audio.play('button');
            openSharePanel();
          });
          text('返回主界面', L.W / 2, py + 758, { size: 32, color: '#8D6E63' });
          addRegion('resultMenuWin', L.W / 2 - 110, py + 714, 220, 88, () => {
            audio.play('button');
            engine.quitToMenu();
            goMenu(true);
          });
        } else {
          // 表1（v1.4 重排 620×940）：「下一关」y=496..600 →「重玩」y=620..708 →
          //「分享成绩」y=728..816（R-104）→ 文字链 y=866（命中 822..910）
          imgButton('resultNext', L.W / 2 - 150, py + 496, 300, 104, '下一关', 'primary', () => {
            audio.play('button');
            startLevel(engine.levelId + 1);
          });
          imgButton('resultReplay', L.W / 2 - 150, py + 620, 300, 88, '重玩', 'secondary', () => {
            audio.play('button');
            restartCurrent();
          });
          imgButton('resultShare', L.W / 2 - 150, py + 728, 300, 88, '分享成绩', 'secondary', () => {
            audio.play('button');
            openSharePanel();
          });
          text('返回主界面', L.W / 2, py + 866, { size: 32, color: '#8D6E63' });
          addRegion('resultMenuWin', L.W / 2 - 110, py + 822, 220, 88, () => {
            audio.play('button');
            engine.quitToMenu();
            goMenu(true);
          });
        }
      } else {
        if (isDailyLose) {
          text('每日挑战 · ' + fmtMonthDay(engine.dateKey), L.W / 2, py + 64, {
            size: 28,
            color: '#8D6E63',
          });
        }
        text('槽位已满', L.W / 2, py + 136, { size: 72, weight: 'bold', color: '#FF6B6B' });
        text('差一点！调整顺序再试试', L.W / 2, py + 204, { size: 32, color: '#8D6E63' });
        // 进度信息卡 (40,236,540×112)：行1 最佳+星组+已消除/总/剩余；行2 本局用时
        ctx.save();
        Render.roundRectPath(ctx, px + 40, py + 236, 540, 112, 20);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#EADFCF';
        ctx.stroke();
        ctx.restore();
        // 最佳星级口径（§11.3）：普通关=本关历史最佳（从未通关 3 暗星）；
        // 每日=开局日期的今日最佳（ddx_daily.history[dateKey]，未通关 3 暗星）。
        let bestStars = 0;
        if (engine.mode === 'daily') {
          const h = engine.dateKey && dailyData.history ? dailyData.history[engine.dateKey] : null;
          bestStars = h ? h.stars : 0;
        } else {
          bestStars = save.best[String(engine.levelId)] || 0;
        }
        const prefix = engine.mode === 'daily' ? '今日最佳' : '本关最佳';
        drawFailInfoLine1(L.W / 2, py + 274, prefix, bestStars, engine.getProgress());
        // 用时=本局从开局到失败（失败瞬间停表，与结算 600ms 延迟无关；引擎已冻结）
        text('本局用时 ' + fmtMsTime(engine.getElapsedMs()), L.W / 2, py + 316, {
          size: 26,
          color: '#8D6E63',
        });
        // 「再试一次」主按钮（y 384..488）：≤200ms 回本关可操作状态；连点幂等只开一局
        imgButton('resultRetry', L.W / 2 - 150, py + 384, 300, 104, '再试一次', 'primary', () => {
          audio.play('button');
          restartCurrent();
        });
        // 挽救按钮（460×88，y 508..596）：仅还有可用挽救次数时显示（移出优先，其次撤销）；
        // 两者都不可用则整行不显示不占位（§11.3 表3）。点击：关结算回 S2 自动执行道具。
        const rescue = engine.rescueItem();
        if (rescue) {
          const label =
            rescue.item === 'out'
              ? '用移出挽救（剩 ' + rescue.count + ' 次）'
              : '用撤销挽救（剩 ' + rescue.count + ' 次）';
          drawRescueButton('resultRescue', px + 80, py + 508, 460, 88, label, () => {
            audio.play('button');
            const rr = engine.rescue();
            if (rr.ok) {
              result = null; // 关闭结算回到 S2（引擎事件会播放道具动画）
            } else {
              showToast('挽救失败');
            }
          });
        }
        // 「分享成绩」次按钮（300×88，y 616..704，§11.3 表3/表4；R-104 → 打开分享面板 §11.4）
        imgButton('resultShare', L.W / 2 - 150, py + 616, 300, 88, '分享成绩', 'secondary', () => {
          audio.play('button');
          openSharePanel();
        });
        // 「回主页」文字链：居中 y=752（命中 708..796，220×88）
        text('回主页', L.W / 2, py + 752, { size: 32, color: '#8D6E63' });
        addRegion('resultMenu', L.W / 2 - 110, py + 708, 220, 88, () => {
          audio.play('button');
          engine.quitToMenu();
          goMenu(true);
        });
      }
      ctx.restore();
    }

    // ------------------------------------------------------------ v1.7 主题面板绘制（ued-spec §18.2）
    function drawLockGlyph(cx, cy, size, color) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = Math.max(2.5, size * 0.1);
      ctx.lineCap = 'round';
      const bw = size * 0.62;
      const bh = size * 0.48;
      const bx = cx - bw / 2;
      const by = cy - bh / 2 + size * 0.1;
      Render.roundRectPath(ctx, bx, by, bw, bh, size * 0.1);
      ctx.fill();
      // 锁梁
      ctx.beginPath();
      ctx.arc(cx, by, bw * 0.3, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    function drawCheckGlyph(cx, cy, size, color) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2.5, size * 0.12);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - size * 0.3, cy);
      ctx.lineTo(cx - size * 0.06, cy + size * 0.24);
      ctx.lineTo(cx + size * 0.32, cy - size * 0.26);
      ctx.stroke();
      ctx.restore();
    }

    /** 主题行缩略图（200×200：该主题 board_bg cover + 暗牌 + circle/star/heart 明牌） */
    function drawThemeThumb(x, y, def, locked, now) {
      const tx = x + THEME_PANEL.thumb.x;
      const ty = y + THEME_PANEL.thumb.y;
      const tw = THEME_PANEL.thumb.w;
      const th = THEME_PANEL.thumb.h;
      const info = themeThumbs[def.id];
      const images = info && info.status === 'loaded' ? info.images : null;
      let fade = 1;
      if (images && info.loadedAt && !motionReduced) {
        fade = Fx.easeOutCubic(clamp01((now - info.loadedAt) / 100));
      }
      ctx.save();
      Render.roundRectPath(ctx, tx, ty, tw, th, 16);
      ctx.clip();
      if (images) {
        ctx.globalAlpha = fade * (locked ? 0.45 : 1);
        if (locked && 'filter' in ctx) ctx.filter = 'grayscale(1)';
        if (images.board_bg) {
          const s = Math.max(tw / 710, th / 880); // cover 裁切 710×880 → 200×200 居中
          const dw = 710 * s;
          const dh = 880 * s;
          ctx.drawImage(images.board_bg, tx + (tw - dw) / 2, ty + (th - dh) / 2, dw, dh);
        }
        // 先绘 1 张暗牌 54×72 @(73,98)，后绘 3 张明牌 @(22,58)/(73,46)/(124,58)
        if (images.tile_circle_dark) ctx.drawImage(images.tile_circle_dark, tx + 73, ty + 98, 54, 72);
        if (images.tile_circle) ctx.drawImage(images.tile_circle, tx + 22, ty + 58, 54, 72);
        if (images.tile_star) ctx.drawImage(images.tile_star, tx + 73, ty + 46, 54, 72);
        if (images.tile_heart) ctx.drawImage(images.tile_heart, tx + 124, ty + 58, 54, 72);
      } else {
        // 加载中/失败：浅底骨架 #F2ECE2（无 shimmer 动画）
        ctx.fillStyle = '#F2ECE2';
        ctx.fillRect(tx, ty, tw, th);
      }
      ctx.restore();
      // 描边 2px #EADFCF
      ctx.save();
      Render.roundRectPath(ctx, tx, ty, tw, th, 16);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#EADFCF';
      ctx.stroke();
      ctx.restore();
      // 锁定态：居中锁定圆标 56×56 @(x+116, y+116)（白 90% 圆底 + 锁图标 32 #8D6E63）
      if (locked) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x + 116, y + 116, 28, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.fill();
        ctx.restore();
        drawLockGlyph(x + 116, y + 116, 32, '#8D6E63');
      }
    }

    /** 主题行卡片（620×248，圆角 24；行左上为原点） */
    function drawThemeRow(x, y, def, now) {
      const ctxR = currentThemeCtx();
      const unlocked = Rewards.isUnlocked(def.id, ctxR);
      const selected = Rewards.selectedTheme(rewardsState) === def.id;
      const loading = themeLoading === def.id;
      const anyLoading = !!themeLoading;
      const pw = THEME_PANEL.rowW;
      const ph = THEME_PANEL.rowH;
      ctx.save();
      Render.roundRectPath(ctx, x, y, pw, ph, 24);
      ctx.fillStyle = selected ? '#FFF6E9' : unlocked ? '#FFFFFF' : '#F2ECE2';
      ctx.fill();
      ctx.lineWidth = selected ? 3 : 2;
      ctx.strokeStyle = selected ? '#FF9F43' : '#EADFCF';
      ctx.stroke();
      ctx.restore();

      drawThemeThumb(x, y, def, !unlocked, now);

      // 名称 x=232 基线 y=48，34 bold（锁定态 #8D6E63）
      text(def.name, x + 232, y + 48, {
        size: 34,
        weight: 'bold',
        align: 'left',
        baseline: 'alphabetic',
        color: unlocked ? '#5D4037' : '#8D6E63',
      });
      // 说明 x=232 基线 y=86，24（锁定态 #B8AFA3）
      text(def.desc, x + 232, y + 86, {
        size: 24,
        align: 'left',
        baseline: 'alphabetic',
        color: unlocked ? '#8D6E63' : '#B8AFA3',
      });
      // 条件行：图标 24×24 @x232..256 中心 y=120；文字 x=264 基线 y=128，24
      if (unlocked) drawCheckGlyph(x + 244, y + 120, 24, '#6BCB77');
      else drawLockGlyph(x + 244, y + 120, 24, '#B8AFA3');
      text(def.cond, x + 264, y + 128, {
        size: 24,
        align: 'left',
        baseline: 'alphabetic',
        color: unlocked ? '#5D4037' : '#8D6E63',
      });

      // 操作按钮 180×88 圆角 44 @(232,144)
      const b = THEME_PANEL.btn;
      const bx = x + b.x;
      const by = y + b.y;
      let label, fill, stroke, textColor, size, weight, disabled;
      if (loading) {
        label = '加载中…';
        fill = '#EDE6DA';
        stroke = null;
        textColor = '#8D6E63';
        size = 32;
        weight = 'bold';
        disabled = true;
      } else if (selected) {
        label = '使用中';
        fill = '#FFF6E9';
        stroke = '#FF9F43';
        textColor = '#FF9F43';
        size = 32;
        weight = 'bold';
        disabled = true;
      } else if (unlocked) {
        label = '装备';
        fill = '#FF9F43';
        stroke = null;
        textColor = '#FFFFFF';
        size = 34;
        weight = 'bold';
        disabled = anyLoading;
      } else {
        label = '未解锁';
        fill = '#EDE6DA';
        stroke = null;
        textColor = '#B8AFA3';
        size = 32;
        weight = 'bold';
        disabled = true;
      }
      const pressed = pressedRegion && pressedRegion.id === 'themeEquip_' + def.id;
      const scale = pressed && !disabled && !motionReduced ? 0.96 : 1;
      const ww = b.w * scale;
      const hh = b.h * scale;
      const bxx = bx + (b.w - ww) / 2;
      const byy = by + (b.h - hh) / 2;
      ctx.save();
      Render.roundRectPath(ctx, bxx, byy, ww, hh, hh / 2);
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = stroke;
        ctx.stroke();
      }
      if (pressed && !disabled && !motionReduced) {
        Render.roundRectPath(ctx, bxx, byy, ww, hh, hh / 2);
        ctx.fillStyle = 'rgba(232,139,46,0.28)';
        ctx.fill();
      }
      ctx.restore();
      text(label, bxx + ww / 2, byy + hh / 2 + 1, {
        size,
        weight,
        color: textColor,
      });
      const defId = def.id;
      addRegion(
        'themeEquip_' + defId,
        bx,
        by,
        b.w,
        b.h,
        () => {
          audio.play('button');
          equipTheme(defId);
        },
        disabled
      );
    }

    /** 主题面板内容（ued-spec §18.2：固定头/底 + 单列纵向滚动 5 卡） */
    function drawThemesPanel(px, py, now) {
      const geo = themePanelGeom();
      const H = geo.h;
      const viewY = geo.viewY;
      const viewH = geo.viewH;
      themePanelScroll = Math.max(0, Math.min(geo.maxScroll, themePanelScroll));

      // 固定头部：标题 / 解锁进度 / 副标题 / 关闭 X
      text('主题', px + 340, py + 54, { size: 44, weight: 'bold', color: '#5D4037' });
      text('已解锁 ' + unlockedThemeCount() + ' / ' + Rewards.THEME_IDS.length, px + 650, py + 54, {
        size: 24,
        color: '#8D6E63',
        align: 'right',
      });
      text('整套装备：牌面、对局背景与特效一起切换', px + 340, py + 96, {
        size: 24,
        color: '#8D6E63',
      });
      iconButton(
        'themeClose',
        { x: px + THEME_PANEL.closeX.x, y: py + THEME_PANEL.closeX.y, w: 56, h: 56 },
        null,
        drawDialogCloseX,
        () => {
          audio.play('button');
          closeThemePanel();
        }
      );

      // 滚动视口裁剪 x=25..655, y=124..H−128
      ctx.save();
      ctx.beginPath();
      ctx.rect(px + THEME_PANEL.viewX, py + viewY, THEME_PANEL.viewW, viewH);
      ctx.clip();
      const step = THEME_PANEL.rowH + THEME_PANEL.rowGap;
      for (let i = 0; i < Rewards.REWARD_DEFS.length; i++) {
        const def = Rewards.REWARD_DEFS[i];
        const rowTop = py + viewY - themePanelScroll + i * step;
        if (rowTop + THEME_PANEL.rowH <= py + viewY || rowTop >= py + viewY + viewH) continue;
        drawThemeRow(px + THEME_PANEL.rowX, rowTop, def, now);
      }
      ctx.restore();

      // 滚动条（右侧 x=659..665 宽 6；内容 ≤ 视口时隐藏）
      if (geo.contentH > viewH && geo.maxScroll > 0) {
        const trackY = py + THEME_PANEL.scrollbar.trackTop;
        const trackH = H - THEME_PANEL.scrollbar.trackTop - THEME_PANEL.scrollbar.trackBottomInset;
        const thumbH = Math.max(40, (viewH * viewH) / geo.contentH);
        const thumbY = trackY + (trackH - thumbH) * (themePanelScroll / geo.maxScroll);
        ctx.save();
        Render.roundRectPath(ctx, px + THEME_PANEL.scrollbar.x, trackY, 6, trackH, 3);
        ctx.fillStyle = 'rgba(234,223,207,0.55)';
        ctx.fill();
        Render.roundRectPath(ctx, px + THEME_PANEL.scrollbar.x, thumbY, 6, thumbH, 3);
        ctx.fillStyle = '#E0D5C3';
        ctx.fill();
        ctx.restore();
      }

      // 底部提示行 + 底部「关闭」次按钮 300×88 @(190, H−112)
      text('主题为整套装备，切换后立即生效', px + 340, py + H - 166, { size: 24, color: '#8D6E63' });
      imgButton(
        'themeCloseBtn',
        px + THEME_PANEL.closeBtn.x,
        py + H - 112,
        THEME_PANEL.closeBtn.w,
        THEME_PANEL.closeBtn.h,
        '关闭',
        'secondary',
        () => {
          audio.play('button');
          closeThemePanel();
        }
      );
    }

    // ------------------------------------------------------------ 弹窗
    function drawDialog(now) {
      const L = layout;
      // 遮层（§3.4：rgba(93,64,55,0.45)；R-104 §11.4 分享面板：0.55 淡入 150ms）；点击遮层不关闭
      let maskA = 0.45;
      if (dialog === 'share') maskA = 0.55 * clamp01((now - (dialogT0 || now)) / 150);
      else if (dialog === 'themes') maskA = 0.45 * clamp01((now - (dialogT0 || now)) / (motionReduced ? 80 : 150));
      ctx.fillStyle = 'rgba(93,64,55,' + maskA.toFixed(3) + ')';
      ctx.fillRect(0, 0, L.W, L.logicalH);

      const conf = dialogConf();
      const pw = conf.w;
      const ph = conf.h;
      const px = conf.x !== undefined ? conf.x : (L.W - pw) / 2;
      const py = conf.y !== undefined ? conf.y : (L.logicalH - ph) / 2;
      // 面板缩放 0.9→1（easeOutBack 200ms）；R-105 减少动效（§11.7）：80ms 淡入、无缩放
      const p = clamp01((now - (dialogT0 || now)) / 200);
      const scale = motionReduced ? 1 : 0.9 + 0.1 * Fx.easeOutBack(p);
      ctx.save();
      if (motionReduced) ctx.globalAlpha = clamp01((now - (dialogT0 || now)) / 80);
      const ccx = px + pw / 2;
      const ccy = py + ph / 2;
      ctx.translate(ccx, ccy);
      ctx.scale(scale, scale);
      ctx.translate(-ccx, -ccy);
      Render.roundRectPath(ctx, px, py, pw, ph, conf.radius || 28);
      ctx.fillStyle = '#FFF6E9';
      ctx.fill();

      // R-102 成就面板（§11.6）：标题/副标题/关闭 X/2×4 网格/底部关闭按钮（面板内坐标）
      if (dialog === 'achievements') {
        drawAchvPanel(px, py);
      } else if (dialog === 'themes') {
        drawThemesPanel(px, py, now);
      } else if (dialog === 'share') {
        // R-104 分享面板（§11.4）：标题/关闭 X/分享图（DOM 叠加）/保存提示/复制文案/关闭/下载链
        drawSharePanel(px, py);
      } else if (dialog === 'rules') {
        text('怎么玩', L.W / 2, py + 80, { size: 44, weight: 'bold' });
        const lines = [
          '玩法：点击未被遮挡的明牌收入下方卡槽，',
          '集齐 3 张相同即可消除，清空牌堆获胜。',
          '',
          '槽位规则：卡槽共 7 格，塞满且',
          '无法消除时本关失败。',
          '',
          '道具：撤销 = 回退最近一步收牌',
          '洗牌 = 牌堆类型重排（总数不变）',
          '提示 = 高亮一张值得点的牌',
          '移出 = 槽前 3 张移入临时区（可取回）',
        ];
        lines.forEach((ln, i) => {
          if (ln) text(ln, L.W / 2, py + 170 + i * 52, { size: 30, color: '#5D4037' });
        });
        // 关闭 56×56
        iconButton('rulesClose', { x: px + pw - 76, y: py + 20, w: 56, h: 56 }, null, drawDialogCloseX, () => {
          audio.play('button');
          dialog = null;
        });
      } else if (dialog === 'privacy') {
        // G3 隐私政策弹层：§3.1 条款全文（逐字），标题 + 左对齐正文 + 关闭按钮（ued-spec §3.4 弹窗规范）
        const lay = privacyLayout();
        text(PRIVACY_PARAGRAPHS[0], L.W / 2, py + 66, { size: 44, weight: 'bold' });
        let ly = py + lay.bodyTop;
        lay.blocks.forEach((b) => {
          ly += b.gapBefore;
          b.lines.forEach((ln) => {
            text(ln, px + lay.padX, ly + lay.lineH / 2, { size: lay.size, color: '#5D4037', align: 'left' });
            ly += lay.lineH;
          });
        });
        // 关闭 56×56（右上，同规则弹窗）
        iconButton('privacyClose', { x: px + pw - 76, y: py + 20, w: 56, h: 56 }, null, drawDialogCloseX, () => {
          audio.play('button');
          dialog = null;
        });
        // 底部「关闭」按钮（移动端可点区域 ≥88，§7）
        imgButton('privacyCloseBtn', L.W / 2 - 150, py + conf.h - lay.btnH - 32, 300, lay.btnH, '关闭', 'secondary', () => {
          audio.play('button');
          dialog = null;
        });
      } else if (dialog === 'confirmQuit') {
        text('放弃本关？', L.W / 2, py + 100, { size: 44, weight: 'bold' });
        text('本局进度将丢失', L.W / 2, py + 160, { size: 30, color: '#8D6E63' });
        imgButton('quitNo', px + 60, py + 210, 200, 88, '继续', 'secondary', () => {
          audio.play('button');
          if (quitFrom === 'pause') {
            // 取消 → 回到暂停弹窗且保持暂停（计时仍停，§11.5/U1-05）
            quitFrom = null;
            openDialog('pause');
          } else {
            // S2 返回按钮进入：取消回对局并恢复
            quitFrom = null;
            dialog = null;
            engine.resume();
          }
        });
        imgButton('quitYes', px + pw - 260, py + 210, 200, 88, '放弃', 'custom', () => {
          audio.play('button');
          quitFrom = null;
          engine.quitToMenu();
          goMenu(true);
        }, { bg: '#FF6B6B', labelColor: '#FFFFFF' });
      } else if (dialog === 'pause') {
        // 暂停弹窗 v1.4（§11.5）：560×720；继续/重新开始/回主页 垂直间距均 ≥24；
        // 「重新开始」立即重开不弹二次确认；「回主页」先弹原放弃确认。
        text('已暂停', L.W / 2, py + 84, { size: 44, weight: 'bold' });
        imgButton('pauseResume', px + 100, py + 132, 360, 96, '继续', 'primary', () => {
          audio.play('button');
          dialog = null;
          engine.resume();
        }, { labelSize: 40 });
        imgButton('pauseRestart', px + 100, py + 252, 360, 88, '重新开始', 'secondary', () => {
          audio.play('button');
          restartCurrent(); // 立即重开本关、不弹二次确认（幂等复位，§11.5）
        });
        imgButton('pauseMenu', px + 100, py + 364, 360, 88, '回主页', 'secondary', () => {
          audio.play('button');
          // 「回主页」仍走原放弃确认：取消→回暂停保持暂停，放弃→S1（§11.5）
          quitFrom = 'pause';
          openDialog('confirmQuit');
        });
        // 音效开关行（y 476..556，命中 y 472..560）
        drawPauseToggleRow('pauseSound', px, py, 476, '音效', !audio.isMuted(), soundSwitchAnim, toggleSound);
        // 减少动效行（y 580..660，命中 y 576..664；R-105）：UI「开」= ddx_motion "0"
        drawPauseToggleRow('pauseMotion', px, py, 580, '减少动效', motionReduced, motionSwitchAnim, toggleMotion);
      }
      ctx.restore();
    }

    function drawDialogCloseX(cx, cy) {
      ctx.save();
      ctx.strokeStyle = '#5D4037';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy - 12);
      ctx.lineTo(cx + 12, cy + 12);
      ctx.moveTo(cx + 12, cy - 12);
      ctx.lineTo(cx - 12, cy + 12);
      ctx.stroke();
      ctx.restore();
    }

    function dialogConf() {
      if (dialog === 'rules') return { w: 640, h: 900, radius: 32 };
      if (dialog === 'privacy') {
        const lay = privacyLayout();
        return { w: lay.panelW, h: lay.h, radius: 32 };
      }
      if (dialog === 'confirmQuit') return { w: 560, h: 340, radius: 28 };
      // R-102 成就面板（§11.6：690×1180、圆角 32、居中；弹入 0.9→1 复用 drawDialog 200ms 机制）
      if (dialog === 'achievements') return { w: ACHV_PANEL.w, h: ACHV_PANEL.h, radius: ACHV_PANEL.radius };
      // R-104 分享面板（§11.4：660×1180、圆角 32、居中；弹入 0.9→1 同机制，DOM 分享图同步缩放）
      if (dialog === 'share') return { w: SHARE_PANEL.w, h: SHARE_PANEL.h, radius: SHARE_PANEL.radius };
      // v1.7 主题面板：680×H 固定顶 y=380（不遮挡 12+/健康忠告/隐私入口/底部栏）
      if (dialog === 'themes') {
        const geo = themePanelGeom();
        return { w: geo.w, h: geo.h, radius: THEME_PANEL.radius, x: geo.x, y: geo.y };
      }
      // 暂停弹窗 v1.4：560×720（§11.5，含「重新开始」与开关行）
      return { w: PAUSE_LAYOUT.w, h: PAUSE_LAYOUT.h, radius: 28 };
    }

    // ------------------------------------------------------------ Toast
    function drawToast(now) {
      if (!toastState) return;
      const age = now - toastState.t0;
      // §4：150 入 + 1500 停 + 200 出；R-105 减少动效（§11.7）：无位移，80ms 淡入/淡出
      const TOTAL = motionReduced ? 1660 : 1850;
      if (age > TOTAL) {
        toastState = null;
        return;
      }
      let alpha = 1;
      let rise = 0;
      if (motionReduced) {
        if (age < 80) alpha = age / 80;
        else if (age > TOTAL - 80) alpha = (TOTAL - age) / 80;
      } else if (age < 150) {
        alpha = age / 150;
        rise = 12 * (1 - age / 150);
      } else if (age > TOTAL - 200) {
        alpha = (TOTAL - age) / 200;
      }
      const L = layout;
      const y = L.slotBar.y - 70 + rise;
      ctx.save();
      ctx.globalAlpha = alpha;
      const tw = textWidth(toastState.text, 30) + 48;
      Render.roundRectPath(ctx, L.W / 2 - tw / 2, y - 30, tw, 60, 16);
      ctx.fillStyle = 'rgba(93,64,55,0.85)';
      ctx.fill();
      text(toastState.text, L.W / 2, y + 1, { size: 30, color: '#FFFFFF' });
      ctx.restore();
    }

    // ------------------------------------------------------------ 屏幕控制
    function startLevel(n, opts) {
      const config = levels[n];
      if (!config) return;
      engine.startLevel(config);
      enterGame(opts);
    }

    function goMenu(savedToast) {
      screen = 'menu';
      dialog = null;
      quitFrom = null;
      result = null;
      shareState = null; // R-104：分享面板状态随场景复位
      pressedTile = null;
      pressedRegion = null;
      downInfo = null;
      fx.clearAll();
      save = storage.load(); // 重新读取（胜利/挽救后已写入）
      dailyData = storage.loadDaily(); // R-101：回主界面重读打卡数据（今日态随今日 dateKey 每帧重算）
      dailyResultInfo = null;
      rewardsState = Rewards.normalizeState(rewardsState, currentThemeCtx());
      refreshRewards(); // 回到 S1 补评估（幂等；已解锁未 seen → 红点/提示条队列）
      transition = { t0: nowMs() };
      if (savedToast) showToast('进度已保存');
    }

    /**
     * 切后台自动暂停（main.js 的 visibilitychange 入口调用；QA P2 / test-plan E-02）。
     * 复用顶栏暂停按钮同一流程：仅对局进行中生效（engine.pause + 暂停弹窗，计时停止、结算不受影响）；
     * 已暂停/弹窗已开/对局外（主界面/结算）一律不处理，返回 false。
     * 回前台不自动恢复：保持暂停弹窗，由玩家点「继续」。
     */
    function pauseOnHide() {
      if (screen !== 'game' || dialog || result) return false;
      if (engine.status !== 'playing' || engine.paused) return false;
      engine.pause();
      openDialog('pause');
      return true;
    }

    // ------------------------------------------------------------ R-209 帧率自适应降档
    // 连续 2 秒平均帧率 <45fps → 自动降档（内存态 ddx_lowfx，不持久化/不弹窗/不提示）；
    // 降档后连续 5 秒平均 ≥50fps → 恢复。切主题/重开/切后台不清除降档，刷新重置。
    function resetFpsWindow() {
      fpsWindow.frames = 0;
      fpsWindow.elapsed = 0;
    }

    function sampleFps(dt, force) {
      if (!force && fpsMocked) return;
      if (!(dt > 0) || dt > 250) return; // 切后台/卡顿尖峰不计入
      fpsWindow.frames++;
      fpsWindow.elapsed += dt;
      if (!lowfx) {
        if (fpsWindow.elapsed >= 2000) {
          const avg = fpsWindow.frames / (fpsWindow.elapsed / 1000);
          if (avg < 45) lowfx = true;
          resetFpsWindow();
        }
      } else if (fpsWindow.elapsed >= 5000) {
        const avg = fpsWindow.frames / (fpsWindow.elapsed / 1000);
        if (avg >= 50) lowfx = false;
        resetFpsWindow();
      }
    }

    /** E2E mock：以固定 fps 注入 ms 时长帧间隔（仅驱动降档状态机，不产生真实帧） */
    function simulateFps(fps, ms) {
      fpsMocked = true;
      resetFpsWindow();
      const f = Math.max(1, Number(fps) || 60);
      const dt = 1000 / f;
      const n = Math.max(1, Math.round((Number(ms) || 0) / dt));
      for (let i = 0; i < n; i++) sampleFps(dt, true);
      return { lowfx, frames: n, avg: f };
    }

    /** 主题面板内逻辑坐标（面板左上为原点） */
    function themePointerLocal(p) {
      if (dialog !== 'themes') return null;
      const geo = themePanelGeom();
      return { lx: p.x - geo.x, ly: p.y - geo.y, geo };
    }

    // ------------------------------------------------------------ 输入（Pointer Events，§7）
    function toLogical(e) {
      const rect = canvas.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      return { x: (cx - layout.offX) / layout.scale, y: (cy - layout.offY) / layout.scale };
    }

    function bindInput() {
      canvas.addEventListener(
        'pointerdown',
        (e) => {
          e.preventDefault();
          audio.unlock(); // iOS/微信内核：首次手势解锁（§7）
          const p = toLogical(e);
          downInfo = { x: p.x, y: p.y, t: nowMs() };
          pressedRegion = null;
          pressedTile = null;
          if (screen === 'game' && !dialog && !result && engine.status === 'playing' && !engine.paused) {
            const tf = Layout.pileTransform(layout, engine.bounds);
            const tile = Render.hitTestPile(engine, tf, p.x, p.y);
            if (tile && !engine.covered.has(tile.id)) {
              pressedTile = { id: tile.id, t0: nowMs() };
            }
          }
          const r = hitRegion(p.x, p.y);
          // 弹窗打开时仅其自身命中区有按压反馈（底层按钮不可误触，R-104 SH-08 / §11.5 输入锁）
          if (r && !r.disabled && (!dialog || r.owner === dialog)) pressedRegion = { id: r.id, t0: nowMs() };
          // v1.7 主题面板：视口拖拽/滚动条拖拽起点（垂直位移 >10px 不触发点击）
          if (dialog === 'themes') {
            const loc = themePointerLocal(p);
            if (loc) {
              const lx = loc.lx, ly = loc.ly, geo = loc.geo;
              const inViewport = lx >= THEME_PANEL.viewX && lx <= THEME_PANEL.viewX + THEME_PANEL.viewW &&
                ly >= geo.viewY && ly <= geo.h - THEME_PANEL.viewBottomInset;
              const sb = THEME_PANEL.scrollbar;
              const inScrollbar = geo.maxScroll > 0 && lx >= sb.hitX && lx <= sb.hitX + sb.hitW &&
                ly >= sb.trackTop && ly <= geo.h - sb.trackBottomInset;
              if (inViewport || inScrollbar) {
                const drag = {
                  startY: p.y,
                  startScroll: themePanelScroll,
                  active: false,
                  scrollbar: inScrollbar,
                  draggingThumb: false,
                };
                if (inScrollbar) {
                  const trackH = geo.h - sb.trackTop - sb.trackBottomInset;
                  const thumbH = Math.max(40, (geo.viewH * geo.viewH) / geo.contentH);
                  const thumbY = sb.trackTop + (trackH - thumbH) * (geo.maxScroll > 0 ? themePanelScroll / geo.maxScroll : 0);
                  drag.draggingThumb = true;
                  drag.grabOffset = ly >= thumbY && ly <= thumbY + thumbH ? ly - thumbY : thumbH / 2;
                  drag.trackY = sb.trackTop;
                  drag.trackH = trackH;
                  drag.thumbH = thumbH;
                }
                themeDrag = drag;
              }
            }
          }
        },
        { passive: false }
      );

      canvas.addEventListener(
        'pointermove',
        (e) => {
          if (!themeDrag || dialog !== 'themes') return;
          const p = toLogical(e);
          const loc = themePointerLocal(p);
          if (!loc) return;
          const geo = loc.geo;
          const dy = p.y - themeDrag.startY;
          if (themeDrag.scrollbar) {
            if (Math.abs(dy) >= 1) themeDrag.active = true;
            if (themeDrag.draggingThumb) {
              e.preventDefault();
              let thumbTop = loc.ly - themeDrag.grabOffset - themeDrag.trackY;
              const range = themeDrag.trackH - themeDrag.thumbH;
              thumbTop = Math.max(0, Math.min(range, thumbTop));
              themePanelScroll = range > 0 ? (thumbTop / range) * geo.maxScroll : 0;
              themePanelScroll = Math.max(0, Math.min(geo.maxScroll, themePanelScroll));
              pressedRegion = null;
              if (downInfo) downInfo.dragged = true;
            }
          } else {
            if (!themeDrag.active && Math.abs(dy) > 10) themeDrag.active = true;
            if (themeDrag.active) {
              e.preventDefault();
              themePanelScroll = Math.max(0, Math.min(geo.maxScroll, themeDrag.startScroll - dy));
              pressedRegion = null;
              if (downInfo) downInfo.dragged = true;
            }
          }
        },
        { passive: false }
      );

      // 鼠标滚轮：仅指针位于主题面板视口内生效，每格 60 逻辑像素（不穿透到底层 S1）
      canvas.addEventListener(
        'wheel',
        (e) => {
          if (dialog !== 'themes') return;
          const p = toLogical(e);
          const loc = themePointerLocal(p);
          if (!loc) return;
          if (
            loc.lx < THEME_PANEL.viewX ||
            loc.lx > THEME_PANEL.viewX + THEME_PANEL.viewW ||
            loc.ly < loc.geo.viewY ||
            loc.ly > loc.geo.h - THEME_PANEL.viewBottomInset
          ) {
            return;
          }
          e.preventDefault();
          const dir = e.deltaY > 0 ? 1 : e.deltaY < 0 ? -1 : 0;
          themePanelScroll = Math.max(0, Math.min(loc.geo.maxScroll, themePanelScroll + dir * 60));
        },
        { passive: false }
      );

      canvas.addEventListener(
        'pointerup',
        (e) => {
          e.preventDefault();
          if (!downInfo) return;
          const p = toLogical(e);
          const dist = Math.hypot(p.x - downInfo.x, p.y - downInfo.y);
          const dur = nowMs() - downInfo.t;
          const wasThemeDrag = !!(themeDrag && themeDrag.active);
          themeDrag = null;
          downInfo = null;
          const wasPressedRegion = pressedRegion;
          const wasPressedTile = pressedTile;
          pressedRegion = null;
          pressedTile = null;
          // 点击判定：位移 <10px 且时长 <500ms（§7）；主题面板拖拽 >10px 不触发按钮点击
          if (wasThemeDrag || dist >= 10 || dur >= 500) return;

          if (dialog) {
            // 弹窗期间底层输入锁定（§3.4/§11.5）：仅弹窗自身命中区响应，遮层/底层按钮点击穿透无效
            const r = hitRegion(p.x, p.y);
            if (r && r.owner === dialog && !r.disabled && wasPressedRegion && r.id === wasPressedRegion.id && r.cb) {
              // 主题面板：被视口裁剪的按钮区域不响应点击
              if (r.id.indexOf('themeEquip_') === 0) {
                const loc = themePointerLocal(p);
                if (
                  !loc ||
                  loc.lx < THEME_PANEL.viewX ||
                  loc.lx > THEME_PANEL.viewX + THEME_PANEL.viewW ||
                  loc.ly < loc.geo.viewY ||
                  loc.ly > loc.geo.h - THEME_PANEL.viewBottomInset
                ) {
                  return;
                }
              }
              r.cb();
            }
            return;
          }
          if (result) {
            const r = hitRegion(p.x, p.y);
            if (r && !r.disabled && wasPressedRegion && r.id === wasPressedRegion.id && r.cb) r.cb();
            return; // 结算期间游戏输入锁定（§1.3 SETTLE）
          }
          if (screen === 'menu') {
            const r = hitRegion(p.x, p.y);
            if (r && !r.disabled && wasPressedRegion && r.id === wasPressedRegion.id && r.cb) r.cb();
            return;
          }
          // S2：先按钮后牌
          const r = hitRegion(p.x, p.y);
          if (r && !r.disabled && wasPressedRegion && r.id === wasPressedRegion.id) {
            if (r.cb) r.cb();
            return;
          }
          if (engine.status !== 'playing' || engine.paused) return;
          const tf = Layout.pileTransform(layout, engine.bounds);
          const tempTile = Render.hitTestTemp(engine, layout, p.x, p.y);
          if (tempTile) {
            const res = engine.tapTempTile(tempTile.id);
            if (!res.ok && res.reason === 'slotFull') {
              showToast('槽位已满');
              audio.play('deny');
            }
            return;
          }
          const tile = Render.hitTestPile(engine, tf, p.x, p.y);
          if (tile) {
            const res = engine.tapPileTile(tile.id);
            if (res.ok && !res.eliminated.length) {
              // 飞行动画在 'moved' 事件里统一创建
            }
          }
        },
        { passive: false }
      );

      canvas.addEventListener('pointercancel', () => {
        downInfo = null;
        pressedRegion = null;
        pressedTile = null;
        themeDrag = null;
      });
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    // ------------------------------------------------------------ E2E 调试钩子
    /** 逻辑坐标 → 客户端坐标（CDP 触摸用） */
    function clientPos(kind, arg) {
      const rect = canvas.getBoundingClientRect();
      const toClient = (lx, ly) => ({
        x: rect.left + layout.offX + lx * layout.scale,
        y: rect.top + layout.offY + ly * layout.scale,
      });
      if (kind === 'level') {
        // v1.4 §11.1：圆钮 76，圆心 x=175/275/375/475/575、y=1080/1182+shift（行距 102）
        const row = Math.floor((arg - 1) / 5);
        const col = (arg - 1) % 5;
        return toClient(175 + col * 100, 1080 + menuShift() + row * 102);
      }
      if (kind === 'start') return toClient(375, 760);
      if (kind === 'themeEntry') {
        // v1.7 S1 主题入口胶囊：176×52 @(252, 安全区+20)，命中 (244, 安全区+2, 192, 88)
        return toClient(THEME_CAPSULE.x + THEME_CAPSULE.w / 2, layout.safeTopL + THEME_CAPSULE.y + THEME_CAPSULE.h / 2);
      }
      if (kind === 'themeViewport') {
        // 主题面板视口中心（拖拽/滚轮测试用）
        const geo = themePanelGeom();
        return toClient(geo.x + THEME_PANEL.viewX + THEME_PANEL.viewW / 2, geo.y + geo.viewY + geo.viewH / 2);
      }
      if (kind === 'dailyEntry') {
        // R-101 每日挑战入口卡片中心（v1.4 §11.1：40, 848+shift, 670×136）
        return toClient(
          DAILY_CARD.x + DAILY_CARD.w / 2,
          DAILY_CARD.y + menuShift() + DAILY_CARD.h / 2
        );
      }
      if (kind === 'rulesEntry') {
        // v1.4 §11.1：「怎么玩」移入底部栏左侧，命中 (32, bottomY−12, 178, 88)
        const bottomY = layout.logicalH - layout.safeBottomL - 76;
        return toClient(32 + 178 / 2, bottomY - 12 + 44);
      }
      if (kind === 'privacyEntry') {
        const bottomY = layout.logicalH - layout.safeBottomL - 76;
        return toClient(layout.W / 2, bottomY + 32);
      }
      if (kind === 'item') {
        const i = ITEM_ORDER.indexOf(arg);
        const bw = Layout.ITEM_BTN;
        const totalW = 4 * bw + 3 * 40;
        const x0 = (layout.W - totalW) / 2;
        return toClient(x0 + i * (bw + 40) + bw / 2, layout.items.y + bw / 2);
      }
      if (kind === 'topbar') {
        const r = layout.topBar[arg];
        return toClient(r.x + r.w / 2, r.y + r.h / 2);
      }
      if (kind === 'tile') {
        const tile = engine.tileById(arg);
        if (!tile) return null;
        if (tile.state === 'pile') {
          const tf = Layout.pileTransform(layout, engine.bounds);
          const r = Render.pileTileRect(tile, tf);
          return toClient(r.x + r.w / 2, r.y + r.h / 2);
        }
        if (tile.state === 'temp') {
          const i = engine.temp.indexOf(tile);
          const r = render_tempCell(i);
          return toClient(r.x + r.w / 2, r.y + r.h / 2);
        }
        return null;
      }
      if (kind === 'result') {
        const map = {
          next: ['resultNext', 0],
          replay: ['resultReplay', 0],
          retry: ['resultRetry', 0],
          rescue: ['resultRescue', 0],
          menu: ['resultMenu', 0],
          menuWin: ['resultMenuWin', 0], // 胜利面板「返回主界面」（普通关/每日挑战同区域 id）
          share: ['resultShare', 0], // R-104：结算「分享成绩」次按钮（四路径同区域 id）
        };
        const entry = map[arg];
        if (!entry) return null;
        const r = regions.find((rg) => rg.id === entry[0]);
        if (!r) return null;
        return toClient(r.x + r.w / 2, r.y + r.h / 2);
      }
      if (kind === 'dialog') {
        const r = regions.find((rg) => rg.id === arg);
        if (!r) return null;
        return toClient(r.x + r.w / 2, r.y + r.h / 2);
      }
      return null;
    }

    // ------------------------------------------------------------ 主循环
    function frame(t) {
      if (!running) return;
      const now = t;
      const rawDt = lastFrame ? now - lastFrame : 0;
      const dt = Math.min(50, now - (lastFrame || now));
      lastFrame = now;
      // R-209 帧率采样（连续 2s <45fps 降档 / ≥50fps 5s 恢复；仅内存态）
      sampleFps(rawDt, false);
      engine.update(now);
      fx.setQuality({ reduced: motionReduced, lowfx });
      fx.update(now, dt, layout ? layout.logicalH : 1334);
      draw(now);
      root.requestAnimationFrame(frame);
    }

    function draw(now) {
      // 模态关闭：若仍在胜利结算且彩带已开始，重新开始彩带（模态期间已清空/隐藏，不补播其他瞬态）
      const dialogNowOpen = !!dialog;
      if (wasDialogOpen && !dialogNowOpen) {
        if (result && result.win && result.confetti && !motionReduced && !lowfx && screen === 'game') {
          fx.startConfetti(now);
        }
      }
      wasDialogOpen = dialogNowOpen;
      fx.setQuality({ reduced: motionReduced, lowfx });
      regions = [];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#FFF6E9'; // letterbox 填充（§2）
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(
        dpr * layout.scale, 0, 0, dpr * layout.scale,
        dpr * layout.offX, dpr * layout.offY
      );
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, layout.W, layout.logicalH);
      ctx.clip();

      if (screen === 'menu') drawMenu(now);
      else drawGame(now);

      // R-104：分享面板打开时结算遮层由 drawDialog 统一绘制（避免双重压暗）
      if (result) drawResult(now, { noMask: dialog === 'share' });
      regionOwner = dialog || null; // 弹窗命中区归属（SH-08：弹窗期间底层按钮不可误触）
      if (dialog) drawDialog(now);
      regionOwner = null;
      updateShareDom(now); // R-104：分享面板 DOM 覆盖层（img/textarea/下载链）同步
      drawToast(now);
      drawAchvToast(now); // R-102 解锁提示条（§11.6）：覆盖在场景/结算/特效之上，不注册命中区

      if (transition) {
        // 界面转场 200ms 淡入；R-105 减少动效（§11.7）：≤120ms（取 80ms）直接淡入、无位移/缩放
        const p = (now - transition.t0) / (motionReduced ? 80 : 200);
        if (p >= 1) transition = null;
        else {
          ctx.fillStyle = 'rgba(255,246,233,' + (1 - p).toFixed(3) + ')';
          ctx.fillRect(0, 0, layout.W, layout.logicalH);
        }
      }
      ctx.restore();
    }

    function start() {
      if (running) return;
      running = true;
      resize();
      refreshRewards(); // 启动/进入 S1：旧存档补评估（幂等，不重复弹）
      fx.setQuality({ reduced: motionReduced, lowfx });
      bindEngine();
      bindInput();
      root.addEventListener('resize', resize);
      if (root.ResizeObserver) {
        new ResizeObserver(resize).observe(canvas.parentElement);
      }
      root.requestAnimationFrame(frame);
    }

    return {
      start,
      get screen() {
        return screen;
      },
      get dialog() {
        return dialog;
      },
      get result() {
        return result;
      },
      startLevel,
      startDaily, // R-101：每日挑战开局（E2E/自检钩子）
      goMenu,
      pauseOnHide,
      useItem,
      resize,
      clientPos,
      showToast,
      // 启动页合规落位内容（E2E/自检断言用：适龄标识、忠告文案、隐私政策条款）
      compliance: {
        ageRating: AGE_RATING,
        healthAdvice: HEALTH_ADVICE,
        privacyPolicy: PRIVACY_PARAGRAPHS,
      },
      _internals: {
        fx,
        getLayout: () => layout,
        getSave: () => save,
        getPrivacyLayout: () => privacyLayout(),
        // R-101：入口卡片几何与今日态（E2E 布局/状态断言用）
        getDailyCard: () => DAILY_CARD,
        getDailyStatus: () => dailyStatusInfo(),
        getDailyData: () => dailyData,
        // R-103：暂停弹窗几何 / 命中区查询 / 重开（E2E 布局与复位断言用）
        getPauseLayout: () => PAUSE_LAYOUT,
        getRegions: () => regions.map((r) => ({ id: r.id, x: r.x, y: r.y, w: r.w, h: r.h, disabled: r.disabled })),
        hitRegionAt: (x, y) => {
          const r = hitRegion(x, y);
          return r ? r.id : null;
        },
        restartCurrent,
        getRestartGuardMs: () => RESTART_GUARD_MS,
        // R-105：减少动效状态（E2E 断言用；UI「减少动效」开 ⇔ ddx_motion="0"）
        isMotionReduced: () => motionReduced,
        getMotionKey: () => storage.loadMotion(),
        // R-102：成就胶囊/面板几何与成就状态（E2E 断言用）
        getAchvCapsule: () => ({ capsule: ACHV_CAPSULE, hit: ACHV_CAPSULE_HIT }),
        getAchvPanel: () => ACHV_PANEL,
        getAchvData: () => achvData,
        getAchvToast: () => (achvToast ? { id: achvToast.id, kind: achvToast.kind } : null),
        getAchvQueue: () => achvQueue.filter((e) => e && e.kind === 'achv').map((e) => e.id),
        achvUnlockedCount,
        // v1.7 视觉奖励 MVP：主题状态/面板几何/解锁队列/降档（E2E 断言用）
        getRewardsState: () => JSON.parse(JSON.stringify(rewardsState)),
        getThemeState: () => ({
          selected: Rewards.selectedTheme(rewardsState),
          renderTheme: themeId,
          loading: themeLoading,
          lowfx,
          unlocked: Rewards.unlockedIds(currentThemeCtx()),
          unseen: Rewards.newUnlockIds(rewardsState, currentThemeCtx()),
        }),
        getThemeCapsule: () => ({ capsule: THEME_CAPSULE, hit: THEME_CAPSULE_HIT }),
        getThemePanel: () => {
          const geo = themePanelGeom();
          return {
            ...geo,
            scrollTop: themePanelScroll,
            panel: THEME_PANEL,
            rows: Rewards.REWARD_DEFS.map((d, i) => ({
              id: d.id,
              y: geo.y + geo.viewY - themePanelScroll + i * (THEME_PANEL.rowH + THEME_PANEL.rowGap),
              x: geo.x + THEME_PANEL.rowX,
              w: THEME_PANEL.rowW,
              h: THEME_PANEL.rowH,
            })),
          };
        },
        getThemeScroll: () => themePanelScroll,
        getThemeThumbs: () => {
          const out = {};
          for (const k in themeThumbs) out[k] = themeThumbs[k] ? themeThumbs[k].status : null;
          return out;
        },
        getThemeToast: () => (achvToast && achvToast.kind === 'theme' ? { id: achvToast.id } : null),
        getThemeQueue: () => achvQueue.filter((e) => e && e.kind === 'theme').map((e) => e.id),
        getToastQueueRaw: () => achvQueue.map((e) => ({ kind: e.kind, id: e.id })),
        getLowFx: () => lowfx,
        _simulateFps: (fps, ms) => simulateFps(fps, ms),
        _resetFpsMock: () => {
          fpsMocked = false;
          resetFpsWindow();
          lowfx = false;
        },
        equipTheme,
        openThemePanel,
        closeThemePanel,
        // R-104：分享面板几何/状态/分享图 dataURL 与文案（E2E 版式与内容断言用）
        getSharePanel: () => SHARE_PANEL,
        getShareState: () =>
          shareState
            ? {
                data: shareState.data,
                bytes: shareState.bytes,
                manual: shareState.manual,
                hasImage: !!shareState.dataURL,
                copied: !!(shareState.copiedAt && nowMs() - shareState.copiedAt < 1200),
              }
            : null,
        getShareDataURL: () => (shareState ? shareState.dataURL : null),
        getShareText: () => (shareState ? shareState.text : null),
        desktopPointer: () => DDX.Share.desktopPointer(),
      },
    };
  }

  DDX.Scenes = { create };
})(typeof self !== 'undefined' ? self : this);