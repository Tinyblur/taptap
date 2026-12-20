/**
 * share.js — 成绩分享卡生成与剪贴板（roadmap §三 R-104，v1.1；ued-spec v1.4 §11.4）。
 *
 * 全程离线：离屏 Canvas 750×1000 绘制 → toDataURL('image/jpeg', 0.92)，零网络请求、零新权限。
 * 浏览器挂 DDX.Share（scenes.js 调用；Node 侧不加载，文案纯函数在 core/share-text.js 单测）：
 *   drawCard(ctx, data, assets)   在 750×1000 上下文绘制分享图（share_bg 铺底 + 文字/星组叠加）
 *   renderDataURL(data, assets)   离屏渲染 → { dataURL, bytes }（bytes = JPEG 字节数，≤250KB 目标）
 *   buildText(data)              按四模板生成复制文案（DDX.ShareText）
 *   copyText(text)               复制回退链：navigator.clipboard.writeText →
 *                                隐藏 textarea + document.execCommand('copy') → 'manual'（只读选中文本）
 *   desktopPointer()             桌面指针环境（pointer: fine）→ 分享面板显示「下载图片」文字链
 *
 * data 契约（scenes.js buildShareData 提供）：
 *   { mode:'normal'|'daily', dateKey, level, win, stars, bestStars,
 *     timeMs, eliminated, total, remaining, streak }
 *   - win：stars=本局星数；lose：bestStars=本关/今日历史最佳（0=无记录/暗星）
 *   - streak：每日挑战连续打卡天数（0=不展示「连续打卡」行）；X/Y/Z 口径同 §11.3。
 *
 * 版式（ued-spec v1.4 §11.4「分享图版式」）：安全边距 x48..702/y40..960、文字最小 26px、
 * 单行宽 ≤600（超宽每次 −2px 最低 26，不换行）；share_bg 已含渐变/装饰星/短横线/信息卡/
 * 底部形状行（assets/README.md §4），本模块只叠文字与星组。
 */
(function (root) {
  'use strict';
  const DDX = (root.DDX = root.DDX || {});

  const W = 750;
  const H = 1000;
  const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif';
  const SAFE_MAX_TEXT_W = 600; // 单行文本宽上限（§11.4：超宽优先 −2px 最低 26px，禁止换行溢出）
  const MIN_TEXT_SIZE = 26; // 文字最小 26px

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  /** 五角星路径（cx,cy 中心；rOut 外接圆半径）。与 scenes.drawMiniStar 同几何约定。 */
  function starPath(ctx, cx, cy, s) {
    const rOut = s * 0.48;
    const rIn = rOut * 0.52;
    const cyOff = cy + s * 0.05;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? rOut : rIn;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = cx + Math.cos(a) * r;
      const py = cyOff + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function fitFontSize(ctx, str, size, weight, maxW) {
    let s = size;
    ctx.save();
    while (s > MIN_TEXT_SIZE) {
      ctx.font = (weight ? weight + ' ' : '') + s + 'px ' + FONT;
      if (ctx.measureText(str).width <= maxW) break;
      s -= 2; // §11.4：超宽每次 −2px（最低 26px），不换行
    }
    ctx.restore();
    return s;
  }

  /** 单行居中文字（自动按 maxW 缩字号，不换行）。 */
  function fitText(ctx, str, cx, cy, size, weight, color, maxW) {
    const s = fitFontSize(ctx, str, size, weight, maxW === undefined ? SAFE_MAX_TEXT_W : maxW);
    ctx.save();
    ctx.font = (weight ? weight + ' ' : '') + s + 'px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(str, cx, cy);
    ctx.restore();
  }

  /** share_bg 缺失时的兜底底板（渐变 + 信息卡 + 短横线；正式资产存在时不走此分支）。 */
  function drawFallbackBg(ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#FFF6E9');
    g.addColorStop(1, '#FFE8CC');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // 橙色短横线 120×6 圆角 y=214（§11.4 顶部标题区）
    roundRectPath(ctx, (W - 120) / 2, 211, 120, 6, 3);
    ctx.fillStyle = '#FF9F43';
    ctx.fill();
    // 主体信息卡 (48,300,654,560) 圆角 32
    roundRectPath(ctx, 48, 300, 654, 560, 32);
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#EADFCF';
    ctx.stroke();
  }

  /**
   * 在 750×1000 上下文绘制分享图（§11.4 版式；坐标全部为逻辑像素，居中绘制）。
   * @param {CanvasRenderingContext2D} ctx 画布上下文（调用方保证 750×1000）
   * @param {object} data buildShareData 契约对象
   * @param {object} assets 已加载资产（share_bg 可选，缺失走兜底底板）
   */
  function drawCard(ctx, data, assets) {
    const ST = DDX.ShareText;
    // 1) 底板：share_bg 铺底（@2x 源图按 750×1000 目标尺寸绘制，assets/README.md 用法要点 1）
    const bg = assets && assets.share_bg;
    if (bg) ctx.drawImage(bg, 0, 0, W, H);
    else drawFallbackBg(ctx);

    // 2) 顶部 LOGO：「消消星球」96 bold 主色 + 6px 深棕描边（lineJoin round），中心 (375,150)。
    //    装饰星/短横线已含于 share_bg。
    ctx.save();
    ctx.font = 'bold 96px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#5D4037';
    ctx.strokeText('消消星球', 375, 150);
    ctx.fillStyle = '#FF9F43';
    ctx.fillText('消消星球', 375, 150);
    ctx.restore();

    // 3) 模式行（卡内居中 y=368，单行 ≤600）：普通「第 N 关」48 bold / 每日「每日挑战 · MM月DD日」44 bold
    const modeLine =
      data.mode === 'daily'
        ? '每日挑战 · ' + ST.monthDay(data.dateKey)
        : '第 ' + (data.level || 0) + ' 关';
    fitText(ctx, modeLine, 375, 368, data.mode === 'daily' ? 44 : 48, 'bold', '#5D4037');

    // 4) 星组：3 颗 132×132、间距 28（总宽 452 居中 x0=149）。
    //    胜利/每日胜=本局星数（星顶 y=424）；失败=历史最佳星数，星上方标签行 y=406、星组下移顶 y=436。
    const showStars = data.win ? data.stars : data.bestStars;
    const starS = 132;
    const starGap = 28;
    const starsW = 3 * starS + 2 * starGap;
    const sx0 = (W - starsW) / 2;
    let starTop = 424;
    if (!data.win) {
      fitText(ctx, data.mode === 'daily' ? '今日最佳' : '本关最佳', 375, 406, 30, '', '#8D6E63');
      starTop = 436;
    }
    for (let k = 0; k < 3; k++) {
      const x = sx0 + k * (starS + starGap);
      const filled = k < showStars;
      ctx.save();
      starPath(ctx, x + starS / 2, starTop, starS);
      if (filled) {
        ctx.fillStyle = '#FFD93D';
        ctx.fill();
        ctx.lineJoin = 'round';
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#F0A500';
        ctx.stroke();
      } else {
        ctx.fillStyle = '#EDE6DA';
        ctx.fill();
      }
      ctx.restore();
    }

    // 5) 数据行（卡内居中；X/Y/Z 口径同 §11.3）
    fitText(ctx, '用时 ' + ST.mmss(data.timeMs), 375, 624, 44, 'bold', '#5D4037');
    const clearedLine = data.win
      ? '已消除 ' + data.eliminated + '/' + data.total + ' 张'
      : '已消除 ' + data.eliminated + '/' + data.total + ' 张 · 剩余 ' + data.remaining + ' 张';
    fitText(ctx, clearedLine, 375, 692, 36, '', '#8D6E63');
    // 每日挑战额外行：胜利恒有（打卡成功）；失败仅在有连续打卡记录时（§11.4「每日若有连续打卡再加」）
    if (data.mode === 'daily' && data.win) {
      fitText(ctx, '连续打卡 ' + Math.max(1, data.streak) + ' 天', 375, 748, 36, '', '#8D6E63');
    } else if (data.mode === 'daily' && !data.win && data.streak >= 1) {
      fitText(ctx, '连续打卡 ' + data.streak + ' 天', 375, 748, 36, '', '#8D6E63');
    }

    // 6) 底部小字 y=952（安全边距内，不与 share_bg 形状行 y902 重叠）：玩家自报口径（roadmap §十.1）
    fitText(ctx, '《消消星球》· 玩家自报成绩', 375, 952, 26, '', '#B8AFA3');
  }

  /**
   * 离屏渲染分享图 → JPEG dataURL。
   * @returns {?{dataURL: string, bytes: number}} bytes 为 JPEG 字节数（整图目标 ≤250KB）；
   *          渲染异常返回 null（scenes 侧显示占位，不崩溃）。
   */
  function renderDataURL(data, assets) {
    try {
      if (typeof document === 'undefined') return null;
      const cv = document.createElement('canvas');
      cv.width = W;
      cv.height = H;
      const ctx = cv.getContext('2d');
      if (!ctx) return null;
      drawCard(ctx, data, assets);
      const dataURL = cv.toDataURL('image/jpeg', 0.92);
      // base64 字节数（去 padding 后 ×3/4；data: 头不计入图像字节）
      const b64 = dataURL.slice(dataURL.indexOf(',') + 1);
      const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
      const bytes = Math.round(((b64.length - pad) * 3) / 4);
      return { dataURL, bytes };
    } catch (e) {
      return null;
    }
  }

  /** 按 data 生成复制文案（四模板，roadmap R-104.4 定稿）。 */
  function buildText(data) {
    const ST = DDX.ShareText;
    if (data.mode === 'daily') {
      return data.win
        ? ST.dailyWinText(data.dateKey, data.stars, data.streak)
        : ST.dailyLoseText(data.dateKey, data.bestStars);
    }
    return data.win
      ? ST.winText(data.level, data.stars, data.timeMs)
      : ST.loseText(data.level, data.bestStars);
  }

  /**
   * 复制文案三级回退（roadmap R-104.4 / ued-spec §11.4，全程无网络）：
   * 1. navigator.clipboard.writeText；2. 隐藏 textarea + document.execCommand('copy')；
   * 3. 均失败返回 'manual'（scenes 显示只读选中 textarea + 提示手动复制）。
   * @returns {Promise<'clipboard'|'exec'|'manual'>} 实际生效的复制路径
   */
  async function copyText(text) {
    // ① 现代剪贴板 API（安全上下文；失败/不存在则回退）
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
      ) {
        await navigator.clipboard.writeText(text);
        return 'clipboard';
      }
    } catch (e) {
      /* 权限拒绝/非安全上下文：走回退 */
    }
    // ② 隐藏 textarea + execCommand('copy')
    try {
      if (typeof document !== 'undefined') {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        if (typeof ta.setSelectionRange === 'function') ta.setSelectionRange(0, text.length);
        let ok = false;
        try {
          ok = document.execCommand('copy');
        } catch (e2) {
          ok = false;
        }
        document.body.removeChild(ta);
        if (ok) return 'exec';
      }
    } catch (e) {
      /* DOM 不可用：走手动复制 */
    }
    // ③ 手动复制（scenes 负责展示只读选中文本与提示）
    return 'manual';
  }

  /**
   * 桌面指针环境判定（§11.4：「下载图片」文字链仅桌面显示，触屏不显示不占位）。
   * matchMedia 不可用（老内核）按桌面处理；触屏（pointer: coarse）不显示。
   */
  function desktopPointer() {
    try {
      if (typeof root.matchMedia !== 'function') return true;
      return root.matchMedia('(pointer: fine)').matches === true;
    } catch (e) {
      return true;
    }
  }

  DDX.Share = { W, H, drawCard, renderDataURL, buildText, copyText, desktopPointer };
})(typeof self !== 'undefined' ? self : this);
