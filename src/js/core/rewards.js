/**
 * rewards.js — 视觉奖励 MVP：五套主题套装（ued-spec v1.7 §18 / skin-reward-plan）纯函数模块。
 *
 * 全部为可单测纯函数（浏览器挂 DDX.Rewards / Node module.exports），不触碰 DOM/存储：
 *   REWARD_DEFS            五套主题定义（顺序/名称/说明/解锁条件行逐字对齐 ued-spec v1.7 §18.1）
 *   THEME_IDS              ['default','starry','dawn','abyss','neon']（固定顺序）
 *   defById(id)            按 id 取定义（无则 null）
 *   hintFor(id)            提示高亮最终配置（§18.3）
 *   vfxFor(id)             主题 VFX 色板/参数（§18.4，取自各 skin.json.vfx；default 返回 null）
 *   isUnlocked(id, ctx)    确定性解锁判定
 *   unlockedIds(ctx)       已解锁主题 id 列表（固定顺序）
 *   defaultState()         ddx_rewards 默认结构 {"v":1,"selected":{"theme":"default"},"seen":{}}
 *   normalizeState(raw, ctx) 容错读取 + 旧三字段结构兼容 + selected 合法性（未解锁回退 default）
 *   selectedTheme(state)   当前装备主题 id
 *   newUnlockIds(state, ctx) 已解锁且未 seen 的新解锁主题（不含初始默认主题）
 *   hasNewUnlock(state, ctx) 是否存在待查看新解锁（入口红点）
 *   markSeen(state, ids, iso) 写入 seen 查看时间（只追加、不覆盖已有值）
 *   equip(state, id, ctx)  整套装备（仅允许已解锁主题）
 *
 * 解锁规则（确定性、本地、幂等；无随机/付费/广告/分享）：
 *   default 恒解锁；
 *   starry  ddx_stars['10']>=1（通关第 10 关；不得用 ddx_progress>=10——通关第 9 关后 progress 即为 10）；
 *   dawn    ddx_stars['5']>=1 || ddx_progress>=6（通关第 5 关）；
 *   abyss   ddx_daily.totalDone>=7（每日挑战累计打卡 7 天；旧档按 daily 回填口径）；
 *   neon    ddx_achv.unlocked.a_combo5（单局五连消；a_rescue 不映射）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DDX = root.DDX || {};
    root.DDX.Rewards = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const THEME_IDS = ['default', 'starry', 'dawn', 'abyss', 'neon'];

  // 名称/说明/解锁条件行逐字对齐 ued-spec v1.7 §18.1（勿改写！）。
  // 说明行单行 ≤15 字；条件行单行不折行（最长「每日挑战累计打卡 7 天解锁」）。
  const REWARD_DEFS = [
    {
      id: 'default',
      name: '默认',
      desc: '经典原版 · 奶油底牌面',
      cond: '初始主题',
    },
    {
      id: 'starry',
      name: '星夜',
      desc: '深空星卡 · 星夜特效',
      cond: '通关第 10 关解锁',
    },
    {
      id: 'dawn',
      name: '晨曦',
      desc: '奶油日光卡 · 晨曦天空',
      cond: '通关第 5 关解锁',
    },
    {
      id: 'abyss',
      name: '深海',
      desc: '深蓝荧光卡 · 深海特效',
      cond: '每日挑战累计打卡 7 天解锁',
    },
    {
      id: 'neon',
      name: '霓虹',
      desc: '暗夜霓虹卡 · 赛博特效',
      cond: '单局达成 5 连消解锁',
    },
  ];

  // 提示高亮最终色（ued-spec v1.7 §18.3；默认保持 v1.1 原样 #FFC400）
  const HINTS = {
    default: { color: '#FFC400', glow: 'rgba(255,196,0,0.9)', width: 3, outline: null, pulse: true },
    starry: { color: '#8FE3FF', glow: 'rgba(143,227,255,0.9)', width: 4, outline: null, pulse: false },
    dawn: {
      color: '#FF7A3D',
      glow: 'rgba(255,122,61,0.9)',
      width: 4,
      outline: { color: '#5D4037', width: 2 },
      pulse: false,
    },
    abyss: { color: '#8CF4FA', glow: 'rgba(140,244,250,0.9)', width: 4, outline: null, pulse: false },
    neon: {
      color: '#3DF5FF',
      glow: 'rgba(61,245,255,0.9)',
      width: 4,
      outline: { color: '#120A24', width: 2 },
      pulse: false,
    },
  };

  // 告急红五主题不变（§18.3/§18.4）
  const DANGER_RED = '#FF6B6B';

  // 五主题 VFX 色板/参数（ued-spec v1.7 §18.4；数据源 assets/skins/<id>/skin.json.vfx）。
  // default 返回 null：保持 v1.1 现状参数（fx.js 默认路径）。
  const VFX = {
    starry: {
      particles: {
        colors: ['#FFE08A', '#9AE8FF', '#FFF6D8', '#FFA8DD'],
        images: ['particle_star', 'particle_spark', 'particle_dot', 'particle_moon'],
        perBurst: 12,
        perBurstCombo: 14,
        maxPerBurst: 16,
        lifeMs: 380,
        speed: [140, 280],
        comboSpeedMul: 1.5,
      },
      ring: { colors: ['#FFE08A', '#8FE3FF'], durationMs: 180, maxScale: 1.4, width: 5 },
      flashTint: '#FFF1C9',
      glowTint: '#FFE9A8',
      comboText: { fill: '#FFE066', stroke: '#1E2258', strokeWidth: 6, fontSize: 48 },
      confetti: {
        colors: ['#FFE08A', '#8FE3FF', '#C9A8FF', '#FF9EDB'],
        images: ['confetti_1', 'confetti_2', 'confetti_3', 'confetti_4'],
        count: 60,
      },
      trail: { colors: ['#FFF2B8', '#9AD8FF'], lifeMs: 120, maxActive: 8, perFrame: 2, landingSparks: 4 },
      ambient: { colors: ['#FFFFFF', '#FFE9A8', '#9AD8FF'], count: 12, alphaMax: 0.35, updateHz: 24 },
      hint: HINTS.starry,
    },
    dawn: {
      particles: {
        colors: ['#FFE08A', '#FFB37A', '#FF9EB5', '#8FE3E8', '#FFF6DC'],
        images: ['particle_sun', 'particle_petal', 'particle_puff', 'particle_spark'],
        perBurst: 12,
        perBurstCombo: 14,
        maxPerBurst: 16,
        lifeMs: 380,
        speed: [140, 280],
        comboSpeedMul: 1.5,
      },
      ring: { colors: ['#FFD27A', '#FF9EB5'], durationMs: 180, maxScale: 1.4, width: 5 },
      flashTint: '#FFF3D6',
      glowTint: '#FFE6B0',
      comboText: { fill: '#FF5E4A', stroke: '#FFF6E6', strokeWidth: 6, fontSize: 48 },
      confetti: {
        colors: ['#FFB36B', '#FF8FB3', '#FFD96B', '#7FDCE3'],
        images: ['confetti_1', 'confetti_2', 'confetti_3', 'confetti_4'],
        count: 60,
      },
      trail: { colors: ['#FFE6A8', '#FFC2A0'], lifeMs: 120, maxActive: 8, perFrame: 2, landingSparks: 4 },
      ambient: { colors: ['#FFF6DF', '#FFC9A6', '#B9ECF2'], count: 12, alphaMax: 0.35, updateHz: 24 },
      hint: HINTS.dawn,
    },
    abyss: {
      particles: {
        colors: ['#7FF0F5', '#FFF3E0', '#FFB48A', '#A8E8FF', '#FF9EC4'],
        images: ['particle_bubble', 'particle_pearl', 'particle_drop', 'particle_spark'],
        perBurst: 12,
        perBurstCombo: 14,
        maxPerBurst: 16,
        lifeMs: 380,
        speed: [140, 280],
        comboSpeedMul: 1.5,
      },
      ring: { colors: ['#7FF0F5', '#FFB48A'], durationMs: 180, maxScale: 1.4, width: 5 },
      flashTint: '#E8FBFF',
      glowTint: '#9FF3F7',
      comboText: { fill: '#8CF4FA', stroke: '#092238', strokeWidth: 6, fontSize: 48 },
      confetti: {
        colors: ['#7FF0F5', '#FFB48A', '#FF9EC4', '#A8E8FF'],
        images: ['confetti_1', 'confetti_2', 'confetti_3', 'confetti_4'],
        count: 60,
      },
      trail: { colors: ['#9FF3F7', '#D6FAFD'], lifeMs: 120, maxActive: 8, perFrame: 2, landingSparks: 4 },
      ambient: { colors: ['#BFF8FB', '#FFF3E0', '#8FD8F5'], count: 12, alphaMax: 0.35, updateHz: 24 },
      hint: HINTS.abyss,
    },
    neon: {
      particles: {
        colors: ['#3DF5FF', '#FF4FD8', '#FFE83B', '#A56BFF', '#F4F0FF'],
        images: ['particle_bolt', 'particle_pixel', 'particle_ring', 'particle_spark'],
        perBurst: 12,
        perBurstCombo: 14,
        maxPerBurst: 16,
        lifeMs: 380,
        speed: [140, 280],
        comboSpeedMul: 1.5,
      },
      ring: { colors: ['#3DF5FF', '#FF4FD8'], durationMs: 180, maxScale: 1.4, width: 5 },
      flashTint: '#EDE4FF',
      glowTint: '#9FF6FF',
      comboText: { fill: '#FFE83B', stroke: '#3A0A6E', strokeWidth: 6, fontSize: 48 },
      confetti: {
        colors: ['#3DF5FF', '#FF4FD8', '#FFE83B', '#A56BFF'],
        images: ['confetti_1', 'confetti_2', 'confetti_3', 'confetti_4'],
        count: 60,
      },
      trail: { colors: ['#3DF5FF', '#FF4FD8'], lifeMs: 120, maxActive: 8, perFrame: 2, landingSparks: 4 },
      ambient: { colors: ['#3DF5FF', '#FF4FD8', '#FFE83B'], count: 12, alphaMax: 0.35, updateHz: 24 },
      hint: HINTS.neon,
    },
  };

  // 隐私政策 v2.0 本地数据说明待法务同步项（研发接口/报告用；不改政策正本）。
  const PRIVACY_LOCAL_DATA = {
    keys: ['ddx_rewards', 'ddx_daily'],
    pending: [
      {
        key: 'ddx_rewards',
        fields: 'selected.theme、seen.<主题id>（查看时间 ISO）；仅本地视觉奖励状态，不上传',
      },
      {
        key: 'ddx_daily',
        fields: '追加 totalDone（累计打卡天数）、maxStreak（历史最长连续天数）；仅本地计数，不上传',
      },
    ],
    note: '法务同步：隐私政策 v2.0 第一部分「本地数据」示例键名需补列 ddx_rewards 与 ddx_daily.totalDone/maxStreak（四处逐字一致）；研发侧已留实际键名/字段接口，不自行修改政策正本。',
  };

  function toInt(v) {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? n : 0;
  }

  function isValidThemeId(id) {
    return typeof id === 'string' && THEME_IDS.indexOf(id) >= 0;
  }

  function defById(id) {
    for (const d of REWARD_DEFS) if (d.id === id) return d;
    return null;
  }

  function hintFor(id) {
    return HINTS[id] || HINTS.default;
  }

  function vfxFor(id) {
    if (id === 'default' || !VFX[id]) return null;
    return VFX[id];
  }

  // ------------------------------------------------------------ 解锁判定

  function starsOf(ctx) {
    if (!ctx) return {};
    const s = ctx.bestStars || ctx.stars;
    return s && typeof s === 'object' ? s : {};
  }

  function achvUnlockedOf(ctx) {
    if (!ctx || !ctx.achv) return {};
    const a = ctx.achv;
    if (a.unlocked && typeof a.unlocked === 'object') return a.unlocked;
    return typeof a === 'object' ? a : {};
  }

  function dailyTotalDoneOf(ctx) {
    const d = ctx && ctx.daily;
    if (!d || typeof d !== 'object') return 0;
    if (Number.isFinite(Number(d.totalDone)) && d.totalDone !== null && d.totalDone !== '') {
      return Math.max(0, toInt(d.totalDone));
    }
    // 兜底：旧数据未带 totalDone 时按同一保守口径派生（不虚增）
    let hist = 0;
    if (d.history && typeof d.history === 'object') {
      for (const k in d.history) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && d.history[k] && typeof d.history[k] === 'object') hist++;
      }
    }
    return Math.max(hist, Math.max(0, toInt(d.streak)));
  }

  /** 确定性解锁判定（纯函数）。ctx = {progress, stars|bestStars, daily, achv} */
  function isUnlocked(id, ctx) {
    if (id === 'default') return true;
    const c = ctx || {};
    const stars = starsOf(c);
    const progress = toInt(c.progress);
    if (id === 'starry') return toInt(stars['10']) >= 1;
    if (id === 'dawn') return toInt(stars['5']) >= 1 || progress >= 6;
    if (id === 'abyss') return dailyTotalDoneOf(c) >= 7;
    if (id === 'neon') {
      const a = achvUnlockedOf(c);
      return typeof a.a_combo5 === 'string' ? a.a_combo5.length > 0 : !!a.a_combo5;
    }
    // a_rescue 不映射任何主题；未知主题恒不解锁
    return false;
  }

  /** 已解锁主题 id 列表（固定顺序：默认→星夜→晨曦→深海→霓虹） */
  function unlockedIds(ctx) {
    return THEME_IDS.filter((id) => isUnlocked(id, ctx));
  }

  function unlockedCount(ctx) {
    return unlockedIds(ctx).length;
  }

  // ------------------------------------------------------------ 存档状态（ddx_rewards）

  function defaultState() {
    return { v: 1, selected: { theme: 'default' }, seen: {} };
  }

  /**
   * 容错归一化 ddx_rewards（纯函数，返回新对象）：
   * - 非法/缺失 → 默认状态（selected default，seen 空）；
   * - 兼容 v1.6 三字段 selected:{tile,bg,fx}（三字段一致时等价识别，否则回退 default）；
   * - selected 仅允许已解锁主题（提供 ctx 时校验；未解锁/未知 → default）；
   * - seen 只保留已知主题 id + 非空字符串时间戳，不新增/不覆盖已有值。
   */
  function normalizeState(raw, ctx) {
    const out = defaultState();
    if (!raw || typeof raw !== 'object') return out;
    let sel = 'default';
    if (typeof raw.selected === 'string' && isValidThemeId(raw.selected)) {
      sel = raw.selected;
    } else if (raw.selected && typeof raw.selected === 'object') {
      if (typeof raw.selected.theme === 'string' && isValidThemeId(raw.selected.theme)) {
        sel = raw.selected.theme;
      } else {
        const t = raw.selected.tile;
        const b = raw.selected.bg;
        const f = raw.selected.fx;
        if (isValidThemeId(t) && t === b && t === f) sel = t;
      }
    }
    if (isValidThemeId(raw.theme)) sel = raw.theme; // 等价结构兼容
    if (raw.seen && typeof raw.seen === 'object') {
      for (const id of THEME_IDS) {
        const ts = raw.seen[id];
        if (typeof ts === 'string' && ts.length > 0) out.seen[id] = ts;
      }
    }
    if (sel !== 'default') {
      if (!ctx || isUnlocked(sel, ctx)) out.selected.theme = sel;
    }
    return out;
  }

  function selectedTheme(state) {
    if (state && state.selected && typeof state.selected.theme === 'string' && isValidThemeId(state.selected.theme)) {
      return state.selected.theme;
    }
    return 'default';
  }

  /**
   * 已解锁且未 seen 的新解锁主题（固定顺序）。
   * 默认主题为初始主题，不作为「新解锁」提示（不弹「主题解锁 默认」/不亮红点）。
   */
  function newUnlockIds(state, ctx) {
    const seen = (state && state.seen) || {};
    return unlockedIds(ctx).filter((id) => id !== 'default' && !seen[id]);
  }

  function hasNewUnlock(state, ctx) {
    return newUnlockIds(state, ctx).length > 0;
  }

  /** 写入 seen 查看时间（只追加、不覆盖已有值；返回新对象） */
  function markSeen(state, ids, iso) {
    const base = state && typeof state === 'object' ? state : defaultState();
    const out = {
      v: 1,
      selected: { theme: selectedTheme(base) },
      seen: Object.assign({}, base.seen && typeof base.seen === 'object' ? base.seen : {}),
    };
    const ts = typeof iso === 'string' && iso ? iso : new Date().toISOString();
    const list = Array.isArray(ids) ? ids : ids ? [ids] : [];
    for (const id of list) {
      if (!isValidThemeId(id)) continue;
      if (!out.seen[id]) out.seen[id] = ts;
    }
    return out;
  }

  /** 整套装备（纯函数）：仅允许已解锁主题；返回新状态；不可装备时返回原状态等价新对象 */
  function equip(state, id, ctx) {
    const base = normalizeState(state, ctx);
    if (!isValidThemeId(id)) return base;
    if (ctx && !isUnlocked(id, ctx)) return base;
    return { v: 1, selected: { theme: id }, seen: Object.assign({}, base.seen) };
  }

  /** 便捷：从现有场景数据构造判定上下文（不改既有 key） */
  function ctxFrom(save, dailyData, achvData) {
    const s = save || {};
    return {
      progress: s.unlocked,
      stars: s.best,
      daily: dailyData,
      achv: achvData && achvData.unlocked ? achvData.unlocked : achvData || {},
    };
  }

  return {
    THEME_IDS,
    REWARD_DEFS,
    HINTS,
    VFX,
    DANGER_RED,
    PRIVACY_LOCAL_DATA,
    defById,
    hintFor,
    vfxFor,
    isUnlocked,
    unlockedIds,
    unlockedCount,
    defaultState,
    normalizeState,
    selectedTheme,
    newUnlockIds,
    hasNewUnlock,
    markSeen,
    equip,
    ctxFrom,
  };
});
