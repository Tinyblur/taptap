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
  const { Layout, Render, Assets, Fx, Daily } = DDX;

  const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif';
  const ITEM_ORDER = ['out', 'undo', 'shuffle', 'hint'];
  const ITEM_NAMES = { out: '移出', undo: '撤销', shuffle: '洗牌', hint: '提示' };

  // R-101 每日挑战入口卡片（ued-spec v1.4 §11.1）：x=40、y=848+shift、670×136、圆角 24，
  // 整卡命中；与选关块整体下移 shift（menuShift）。坐标常量不含 shift（绘制/命中时叠加）。
  const DAILY_CARD = { x: 40, y: 848, w: 670, h: 136 };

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
    let layout = null;
    let regions = []; // 每帧重建的命中区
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
      regions.push({ id, x, y, w, h, cb, disabled: !!disabled });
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

    function showToast(str) {
      toastState = { text: str, t0: nowMs() };
    }

    function openDialog(name) {
      dialog = name;
      dialogT0 = nowMs();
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
      // 高屏弹性位移（选关块 + 怎么玩，§3.1）
      const shift = menuShift();
      if (!L.portrait) {
        text('竖屏体验最佳', L.W / 2, 44, { size: 26, color: '#B8AFA3' });
      }

      // 启动页合规落位：健康游戏忠告 + 「12+」适龄标识（compliance.md 4.1/4.3，整改 G1/G2）
      drawCompliance();
      // 成就入口胶囊位（ued-spec v1.4 §11.1：x=32, y=顶部安全区+20, 196×52，命中 (24, 安全区+2, 212, 88)，
      // 图标 icon_trophy 32×32 +「成就」+「X/7」）——R-102 所属；R-101 不绘制功能，仅预留位置：
      // 该区（x 24..236, y 安全区+2..安全区+90）当前为空白，与 12+ 徽标（x626..718）及忠告面板
      // （y210 起，真实刘海机安全区 ≤88 → 命中区底 ≤178 < 210）均不冲突，R-102 可直接补上。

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

      // 牌堆区：背景板 + 牌堆 + 消除收尾
      Render.drawPile(ctx, engine, L, assets, fx, {
        tf,
        pressedId: pressedTile ? pressedTile.id : null,
        pressT0: pressedTile ? pressedTile.t0 : 0,
        now,
        reduced: motionReduced, // R-105 §11.7：取消按下缩放/暗牌抖动改红描边
      });
      Render.drawVanished(ctx, engine, L, assets, fx, now);

      // 临时区
      Render.drawTempArea(ctx, engine, L, assets, fx, { now });

      // 卡槽栏（失败碎裂阶段：抖动 + 裂纹 + 灰化，§5.6）
      const slotFx =
        result && !result.win && now - result.t0 < 600
          ? {
              shakeAmp: Math.max(0, 6 * (1 - (now - result.t0) / 400)),
              cracks: clamp01((now - result.t0) / 250),
              gray: now - result.t0 > 150,
            }
          : {};
      Render.drawSlotBar(ctx, engine, L, assets, fx, { now, slotFx, reduced: motionReduced });

      // 道具区
      drawItemBar(now);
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
              motionReduced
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
            }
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
    function drawResult(now) {
      const L = layout;
      const r = result;
      const age = now - r.t0;
      if (age < 0) return;

      // 失败：碎裂阶段（0-600ms）不弹面板（§5.6）
      const panelDelay = r.win ? 0 : 600;
      if (age < panelDelay) return;

      const pAge = age - panelDelay;
      // 遮层淡入 150ms（§3.3）；R-105 减少动效（§11.7）：80ms 淡入
      const maskA = clamp01(pAge / (motionReduced ? 80 : 150)) * 0.55;
      ctx.fillStyle = 'rgba(93,64,55,' + maskA.toFixed(3) + ')';
      ctx.fillRect(0, 0, L.W, L.logicalH);

      // 面板尺寸（弹入 0.8→1）：普通胜 620×800（v1，GDD §4.1）/ 每日胜 620×820（v1.4 §11.3 表2）/
      // 失败 620×840（v1.4 §11.3 表3/表4；R-103）
      const isDailyWin = r.win && engine.mode === 'daily' && !!engine.dateKey;
      const isDailyLose = !r.win && engine.mode === 'daily' && !!engine.dateKey;
      const pw = 620;
      const ph = r.win ? (isDailyWin ? 820 : 800) : 840;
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
        text('通关！', L.W / 2, py + (isDailyWin ? 136 : 110), { size: 88, weight: 'bold', color: '#FF9F43' });
        // 星星逐颗点亮（§5.5：自 400ms 起，每颗间隔 300ms；每日面板星顶 y=206，普通 y=220）
        const stars = engine.starsEarned;
        const sw = 120;
        const sgap = 40;
        const sx0 = L.W / 2 - (3 * sw + 2 * sgap) / 2;
        const starTop = py + (isDailyWin ? 206 : 220);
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
              // 星芒底光
              if (assets.glow) {
                ctx.save();
                ctx.globalAlpha = Math.max(0, 0.8 - sp * 0.6);
                ctx.drawImage(assets.glow, sx + sw / 2 - 90, sy + sw / 2 - 90, 180, 180);
                ctx.restore();
              }
              const fullImg = assets.star_full;
              if (fullImg) {
                ctx.drawImage(fullImg, sx + (sw - w) / 2, sy + (sw - w) / 2, w, w);
              }
            }
          }
        }
        // 用时/信息行（§9：用时仅展示，不参与星级）。
        // 每日（表2）：「用时 mm:ss」y=396 + 「连续打卡 N 天」y=444（替换普通关「剩余槽位」）；
        // 普通关维持 v1「用时 Xs」y=400 + 「剩余槽位」y=448。
        if (isDailyWin) {
          text('用时 ' + fmtMsTime(engine.getElapsedMs()), L.W / 2, py + 396, {
            size: 40,
            color: '#5D4037',
          });
          const streak = dailyResultInfo ? dailyResultInfo.streak : dailyData.streak;
          text('连续打卡 ' + streak + ' 天', L.W / 2, py + 444, { size: 30, color: '#8D6E63' });
        } else {
          const secs = Math.round(engine.getElapsedMs() / 1000);
          text('用时 ' + secs + 's', L.W / 2, py + 400, { size: 40, color: '#5D4037' });
          text('剩余槽位 ' + (7 - engine.slot.tiles.length) + ' / 7', L.W / 2, py + 448, {
            size: 30,
            color: '#8D6E63',
          });
        }
        // 彩带：星星点完启动，持续至离开结算（§5.5）
        if (!r.confetti && pAge >= 1300) {
          r.confetti = true;
          if (!motionReduced) fx.startConfetti(now);
        }
        // R-101：每日挑战无「下一关」——主按钮「再玩一次」y=496..600（v1.4 §11.3 表2），
        // 次按钮「重玩」省略；普通关维持 v1「下一关/重玩」与文字链坐标。重开统一走幂等 restartCurrent（R-103）。
        if (isDailyWin) {
          imgButton('resultNext', L.W / 2 - 150, py + 496, 300, 104, '再玩一次', 'primary', () => {
            audio.play('button');
            restartCurrent();
          });
          text('返回主界面', L.W / 2, py + 758, { size: 32, color: '#8D6E63' });
          addRegion('resultMenuWin', L.W / 2 - 110, py + 714, 220, 88, () => {
            audio.play('button');
            engine.quitToMenu();
            goMenu(true);
          });
        } else {
          imgButton('resultNext', L.W / 2 - 150, py + 500, 300, 104, '下一关', 'primary', () => {
            audio.play('button');
            startLevel(engine.levelId + 1);
          });
          imgButton('resultReplay', L.W / 2 - 150, py + 616, 300, 104, '重玩', 'secondary', () => {
            audio.play('button');
            restartCurrent();
          });
          text('返回主界面', L.W / 2, py + 756, { size: 32, color: '#8D6E63' });
          addRegion('resultMenuWin', L.W / 2 - 110, py + 716, 220, 80, () => {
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
        // 「分享成绩」次按钮位（y 616..704）属 R-104，本版本不绘制不占位。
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

    // ------------------------------------------------------------ 弹窗
    function drawDialog(now) {
      const L = layout;
      // 遮层（§3.4：rgba(93,64,55,0.45) 淡入 150ms；点击遮层不关闭）
      ctx.fillStyle = 'rgba(93,64,55,0.45)';
      ctx.fillRect(0, 0, L.W, L.logicalH);

      const conf = dialogConf();
      const pw = conf.w;
      const ph = conf.h;
      const px = (L.W - pw) / 2;
      const py = (L.logicalH - ph) / 2;
      // 面板缩放 0.9→1（easeOutBack 200ms）；R-105 减少动效（§11.7）：80ms 淡入、无缩放
      const p = clamp01((now - (dialogT0 || now)) / 200);
      const scale = motionReduced ? 1 : 0.9 + 0.1 * Fx.easeOutBack(p);
      ctx.save();
      if (motionReduced) ctx.globalAlpha = clamp01((now - (dialogT0 || now)) / 80);
      ctx.translate(L.W / 2, L.logicalH / 2);
      ctx.scale(scale, scale);
      ctx.translate(-L.W / 2, -L.logicalH / 2);
      Render.roundRectPath(ctx, px, py, pw, ph, conf.radius || 28);
      ctx.fillStyle = '#FFF6E9';
      ctx.fill();

      if (dialog === 'rules') {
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
      pressedTile = null;
      pressedRegion = null;
      downInfo = null;
      fx.clearAll();
      save = storage.load(); // 重新读取（胜利/挽救后已写入）
      dailyData = storage.loadDaily(); // R-101：回主界面重读打卡数据（今日态随今日 dateKey 每帧重算）
      dailyResultInfo = null;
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
          if (r && !r.disabled) pressedRegion = { id: r.id, t0: nowMs() };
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
          downInfo = null;
          const wasPressedRegion = pressedRegion;
          const wasPressedTile = pressedTile;
          pressedRegion = null;
          pressedTile = null;
          // 点击判定：位移 <10px 且时长 <500ms（§7）
          if (dist >= 10 || dur >= 500) return;

          if (dialog) {
            const r = hitRegion(p.x, p.y);
            if (r && !r.disabled && wasPressedRegion && r.id === wasPressedRegion.id && r.cb) r.cb();
            return; // 弹窗期间 S2 输入锁定（§3.4）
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
      const dt = Math.min(50, now - (lastFrame || now));
      lastFrame = now;
      engine.update(now);
      fx.update(now, dt, layout ? layout.logicalH : 1334);
      draw(now);
      root.requestAnimationFrame(frame);
    }

    function draw(now) {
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

      if (result) drawResult(now);
      if (dialog) drawDialog(now);
      drawToast(now);
      fx.drawTop(ctx, now, assets, layout.logicalH);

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
      },
    };
  }

  DDX.Scenes = { create };
})(typeof self !== 'undefined' ? self : this);