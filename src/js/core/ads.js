/**
 * ads.js — R-405 TapTap 激励视频广告（方案 A）核心纯逻辑（可 Node 单测 / 浏览器挂 DDX.AdsCore）。
 *
 * 本模块只做纯计算与本地计数，不触碰 DOM、不发起任何网络请求、不调用宿主 tap：
 *   - dateKey(now)：北京时间（UTC+8）自然日 YYYY-MM-DD，与 core/daily.js 同口径；
 *   - ddx_ads 默认/解析/容错/跨日重置；
 *   - 隐私同意状态解析（ddx_privacy_consent 仅接受 v2 正本 JSON：{version:'v2',choice:'agree'|'decline',at}；
 *     旧原型字符串/缺失/非法/版本不符一律视为未决定）；
 *   - 频控与显隐判定：首启 60s、第 1 关/未通关第 1 关、仅普通关、每日 ≤4（仅成功发奖 +1）、
 *     每次尝试终止更新 lastAt → 间隔 ≥60s、每局 A≤1/B≤1、连续失败 2 次/平台频控 2004/2005
 *     置灰冷却 30s；
 *   - 错误码统一 Number(err.errCode ?? err.errno) 归一（兼容 iOS 字符串 / Android {errno,errCode}）；
 *   - 面向用户的冻结文案常量（roadmap 2026-12-20 产品冻结，逐字对齐）。
 *
 * ddx_ads 结构（仅计数/日期/时间戳，不存广告内容、不存个人信息、不上传）：
 *   { v:1, day:'YYYY-MM-DD', dayCount:0, lastAt:0, firstLaunchAt:0, runCount:{ a:0, b:0 } }
 * 旧存档/损坏/隐私模式不可用一律静默降级为默认值，不抛出。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DDX = root.DDX || {};
    root.DDX.AdsCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KEY_ADS = 'ddx_ads';
  const KEY_CONSENT = 'ddx_privacy_consent';

  // 隐私同意状态：缺失/非法一律视为未决定（undecided），与拒绝/撤回同样视为未同意。
  const CONSENT_AGREED = 'agreed';
  const CONSENT_REFUSED = 'refused';
  const CONSENT_WITHDRAWN = 'withdrawn';
  const CONSENT_UNDECIDED = 'undecided';

  // 频控参数（roadmap §三·补 R-405 PM 确认值 + 2026-12-20 产品冻结显隐规则）
  const DAILY_LIMIT = 4; // 每日成功发奖上限（北京时间自然日）
  const INTERVAL_MS = 60000; // 两次广告尝试最小间隔（lastAt 在每次尝试终止时更新）
  const FIRST_LAUNCH_MS = 60000; // 首次启动 60s 内无入口
  const FAIL_LIMIT = 2; // 同一局同一入口连续失败 2 次 → 置灰冷却
  const COOLDOWN_MS = 30000; // 置灰冷却 30s；30s 后若 60s 间隔未满回隐藏，60s 后可重试
  const TIMEOUT_MS = 3000; // 真实墙钟超时 3s（load/show 启动阶段）
  const RUN_LIMIT = { a: 1, b: 1 }; // 每局 A≤1、B≤1（合计 ≤2）

  const BJ_OFFSET_MS = 8 * 3600 * 1000;
  const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

  const ITEM_NAMES = { out: '移出', undo: '撤销', shuffle: '洗牌', hint: '提示' };

  // 面向用户文案（逐字冻结，勿改）
  const TOAST_UNAVAILABLE = '广告暂时不可用，请稍后再试';
  const TOAST_NOT_COMPLETED = '需完整观看视频才可获得奖励';
  const RESCUE_LABELS = {
    out: '看视频广告 · 用移出挽救（本局剩 1 次）',
    undo: '看视频广告 · 用撤销挽救（本局剩 1 次）',
  };
  const CONFIRM_TITLE_PREFIX = '看视频广告 · 获得 +1 次';
  const CONFIRM_BODY_HEAD = '观看完整视频广告，可获得 1 次';
  const CONFIRM_BODY_TAIL =
    '（本局剩 1 次）。使用该道具将计入本局道具使用次数，影响星级。仅完整观看后发放；中途关闭或加载失败不发放，也不扣除任何道具。';

  // 状态机原因码（供单测/适配层/日志核对，不面向用户）
  const REASONS = {
    OK: 'ok',
    NO_CAPABILITY: 'noCapability',
    OFFLINE: 'offline',
    NO_CONSENT: 'noConsent',
    FIRST_LAUNCH: 'firstLaunch',
    NOT_NORMAL_LEVEL: 'notNormalLevel',
    LEVEL_1: 'level1',
    FIRST_LEVEL_NOT_CLEARED: 'firstLevelNotCleared',
    DAILY_LIMIT: 'dailyLimit',
    RUN_LIMIT: 'runLimit',
    INTERVAL: 'interval',
    COOLDOWN: 'cooldown',
  };

  function toTime(now) {
    let t = now === undefined || now === null ? Date.now() : Number(now);
    if (!Number.isFinite(t)) t = Date.now();
    return Math.floor(t);
  }

  /** 北京时间自然日键（UTC+8，与 core/daily.js dateKey 完全一致）。 */
  function dateKey(now) {
    let t = now === undefined || now === null ? Date.now() : Number(now);
    if (!Number.isFinite(t)) t = Date.now();
    return new Date(t + BJ_OFFSET_MS).toISOString().slice(0, 10);
  }

  function isValidKey(k) {
    return typeof k === 'string' && DATE_KEY_RE.test(k);
  }

  function defaultAds(now) {
    return {
      v: 1,
      day: dateKey(now),
      dayCount: 0,
      lastAt: 0,
      firstLaunchAt: 0,
      runCount: { a: 0, b: 0 },
    };
  }

  /** 宽容解析任意来源的 ddx_ads（对象或 JSON 字符串）；非法字段回落默认值。 */
  function normalizeAds(raw, now) {
    let data = raw;
    if (typeof raw === 'string') {
      try {
        data = JSON.parse(raw);
      } catch (e) {
        data = null;
      }
    }
    const out = defaultAds(now);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return out;
    if (isValidKey(data.day)) out.day = data.day;
    const dc = Math.floor(Number(data.dayCount));
    if (Number.isFinite(dc) && dc >= 0) out.dayCount = dc;
    const la = Number(data.lastAt);
    if (Number.isFinite(la) && la > 0) out.lastAt = Math.floor(la);
    const fl = Number(data.firstLaunchAt);
    if (Number.isFinite(fl) && fl > 0) out.firstLaunchAt = Math.floor(fl);
    if (data.runCount && typeof data.runCount === 'object') {
      const a = Math.floor(Number(data.runCount.a));
      const b = Math.floor(Number(data.runCount.b));
      if (Number.isFinite(a) && a >= 0) out.runCount.a = a;
      if (Number.isFinite(b) && b >= 0) out.runCount.b = b;
    }
    return out;
  }

  /** 仅保留 ddx_ads 规范字段的干净副本（用于落盘，防止夹带其它字段）。 */
  function cleanAds(data, now) {
    const d = normalizeAds(data, now);
    return {
      v: 1,
      day: d.day,
      dayCount: d.dayCount,
      lastAt: d.lastAt,
      firstLaunchAt: d.firstLaunchAt,
      runCount: { a: d.runCount.a, b: d.runCount.b },
    };
  }

  /** 北京时间跨日重置：day 变化 → day=newDay、dayCount=0；其余保留。 */
  function rolloverDay(raw, now) {
    const d = normalizeAds(raw, now);
    const today = dateKey(now);
    if (d.day !== today) {
      d.day = today;
      d.dayCount = 0;
    }
    return d;
  }

  /** 首次启动记录：firstLaunchAt 仅在缺失/非法(<=0)时写入，已有值不覆盖；并做跨日重置。 */
  function ensureFirstLaunch(raw, now) {
    const d = rolloverDay(raw, now);
    if (!(d.firstLaunchAt > 0)) d.firstLaunchAt = toTime(now);
    return d;
  }

  /** 首启 60s 是否已满：时钟回拨（now < firstLaunchAt）按未满处理。 */
  function firstLaunchReady(raw, now) {
    const d = normalizeAds(raw, now);
    const t = toTime(now);
    if (!(d.firstLaunchAt > 0)) return false;
    if (t < d.firstLaunchAt) return false;
    return t - d.firstLaunchAt >= FIRST_LAUNCH_MS;
  }

  /** 距上次尝试终止是否已满 60s：lastAt<=0 视为从未尝试（可）；时钟回拨按未满处理。 */
  function intervalReady(raw, now) {
    const d = normalizeAds(raw, now);
    const t = toTime(now);
    if (!(d.lastAt > 0)) return true;
    if (t < d.lastAt) return false;
    return t - d.lastAt >= INTERVAL_MS;
  }

  /**
   * 隐私同意状态归一（UED v1.5/隐私政策 v2.0 正本 JSON 结构）：
   *   合法正本写为 {version:'v2', choice:'agree'|'decline', at:ts}（也接受已 JSON.stringify 的字符串）。
   *   门禁仅看 version 与 choice 两个字段：
   *   - version==='v2' && choice==='agree' → agreed；
   *   - version==='v2' && choice==='decline' → refused；
   *   - 旧原型字符串 'agreed'/'agree'/'refused'/'withdrawn'、choice:'agreed' 等旧字段、
   *     version 缺省/不符（如 v3）、损坏/缺失 → 一律 undecided（未决定/未同意）。
   *   容忍多余字段（忽略，不参与门禁、不绕过 version/choice）；at 缺失/非法时
   *   loadConsentRecord 归一化为 0（QA R-06 口径，见交付报告）。
   *   线上 v1/v1.1 从未写入 ddx_privacy_consent，无存量兼容影响。
   * 返回 canonical：'agreed' | 'refused' | 'undecided'。
   */
  function normalizeConsent(v) {
    if (v === null || v === undefined) return CONSENT_UNDECIDED;
    let rec = v;
    if (typeof v === 'string') {
      const str = v.trim();
      // 仅接受 v2 JSON 正本；旧原型裸字符串（'agreed'/'agree'/'refused'/'withdrawn'）不再兼容。
      if (str.charAt(0) !== '{') return CONSENT_UNDECIDED;
      try {
        rec = JSON.parse(str);
      } catch (e) {
        return CONSENT_UNDECIDED;
      }
    }
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return CONSENT_UNDECIDED;
    if (rec.version !== 'v2') return CONSENT_UNDECIDED;
    if (rec.choice === 'agree') return CONSENT_AGREED;
    if (rec.choice === 'decline') return CONSENT_REFUSED;
    return CONSENT_UNDECIDED;
  }

  /** 读取规范化同意记录；未决定/非法 → null。 */
  function loadConsentRecord(storage) {
    try {
      if (!storage) return null;
      const raw = storage.getItem(KEY_CONSENT);
      if (!raw) return null;
      const canonical = normalizeConsent(raw);
      if (canonical === CONSENT_UNDECIDED) return null;
      let rec = raw;
      if (typeof raw === 'string' && raw.trim().charAt(0) === '{') {
        try {
          rec = JSON.parse(raw);
        } catch (e) {
          rec = null;
        }
      }
      const at = rec && typeof rec === 'object' && Number.isFinite(Number(rec.at)) ? Number(rec.at) : 0;
      return {
        version: 'v2',
        choice: canonical === CONSENT_AGREED ? 'agree' : 'decline',
        at: at,
      };
    } catch (e) {
      return null;
    }
  }

  /** 读取隐私同意状态（canonical 'agreed'|'refused'|'undecided'）；缺失/非法/读取失败 → undecided。 */
  function loadConsent(storage) {
    try {
      if (!storage) return CONSENT_UNDECIDED;
      return normalizeConsent(storage.getItem(KEY_CONSENT));
    } catch (e) {
      return CONSENT_UNDECIDED;
    }
  }

  /** 是否需要在本次启动弹出隐私政策 v2.0 首启同意弹层（未决定/旧版本/读取失败 → true）。 */
  function needsConsentPrompt(storage) {
    return loadConsent(storage) === CONSENT_UNDECIDED;
  }

  /**
   * 写入隐私同意状态（UED v1.5/隐私政策 v2.0 正本 JSON 结构）：
   *   {version:'v2', choice:'agree'|'decline', at:<时间戳>}
   * 写入命令接受 'agree'/'decline'（及 v2 正本对象/JSON）；'undecided'/旧原型字符串/非法清除 key。
   * 返回 canonical 'agreed'|'refused'|'undecided'。
   */
  function saveConsent(storage, v, now) {
    let c = CONSENT_UNDECIDED;
    if (v === 'agree') c = CONSENT_AGREED;
    else if (v === 'decline') c = CONSENT_REFUSED;
    else if (v !== 'undecided') c = normalizeConsent(v);
    try {
      if (!storage) return c;
      if (c === CONSENT_UNDECIDED) {
        storage.removeItem(KEY_CONSENT);
      } else {
        const at = now === undefined || now === null ? Date.now() : Math.floor(Number(now));
        storage.setItem(
          KEY_CONSENT,
          JSON.stringify({
            version: 'v2',
            choice: c === CONSENT_AGREED ? 'agree' : 'decline',
            at: Number.isFinite(at) ? at : Date.now(),
          })
        );
      }
    } catch (e) {
      /* 隐私模式/配额满：静默降级为内存态 */
    }
    return c;
  }

  /** 读取 ddx_ads（storage 兼容 localStorage）；缺失/损坏/读取失败 → 默认值。 */
  function loadAds(storage, now) {
    try {
      if (!storage) return defaultAds(now);
      return normalizeAds(storage.getItem(KEY_ADS), now);
    } catch (e) {
      return defaultAds(now);
    }
  }

  /** 写入 ddx_ads（只写 6 个规范字段）；失败静默。 */
  function saveAds(storage, data, now) {
    try {
      if (!storage) return;
      storage.setItem(KEY_ADS, JSON.stringify(cleanAds(data, now)));
    } catch (e) {
      /* 静默降级为内存态 */
    }
  }

  /** 每局运行态（仅内存，不落盘）：连续失败计数、冷却截止时间戳、最近结果/错误码。 */
  function defaultRuntime() {
    return {
      failure: { a: 0, b: 0 },
      cooldownUntil: { a: 0, b: 0 },
      greyUntil: { a: 0, b: 0 },
      lastOutcome: null,
      lastErrorCode: null,
    };
  }

  function normalizeRuntime(rt) {
    const out = defaultRuntime();
    if (!rt || typeof rt !== 'object') return out;
    for (const slot of ['a', 'b']) {
      const f = Math.floor(Number(rt.failure && rt.failure[slot]));
      if (Number.isFinite(f) && f > 0) out.failure[slot] = f;
      const c = Number(rt.cooldownUntil && rt.cooldownUntil[slot]);
      if (Number.isFinite(c) && c > 0) out.cooldownUntil[slot] = Math.floor(c);
      const g = Number(rt.greyUntil && rt.greyUntil[slot]);
      if (Number.isFinite(g) && g > 0) out.greyUntil[slot] = Math.floor(g);
    }
    if (rt.lastOutcome === 'rewarded' || rt.lastOutcome === 'cancelled' || rt.lastOutcome === 'failed') {
      out.lastOutcome = rt.lastOutcome;
    }
    if (typeof rt.lastErrorCode === 'number' && Number.isFinite(rt.lastErrorCode)) {
      out.lastErrorCode = rt.lastErrorCode;
    }
    return out;
  }

  function cloneRuntime(rt) {
    const r = normalizeRuntime(rt);
    return {
      failure: { a: r.failure.a, b: r.failure.b },
      cooldownUntil: { a: r.cooldownUntil.a, b: r.cooldownUntil.b },
      greyUntil: { a: r.greyUntil.a, b: r.greyUntil.b },
      lastOutcome: r.lastOutcome,
      lastErrorCode: r.lastErrorCode,
    };
  }

  /** 新开局实例：重置每局 runCount（a/b=0）；不动 day/dayCount/lastAt/firstLaunchAt。 */
  function resetRun(prevData, now) {
    const d = normalizeAds(prevData, now);
    d.runCount = { a: 0, b: 0 };
    return d;
  }

  /** 错误码归一：Number(err.errCode ?? err.errno)（兼容 iOS 字符串 / Android {errno,errCode}）。 */
  function normalizeErrorCode(err) {
    if (err === null || err === undefined) return NaN;
    if (typeof err === 'number') return Number.isFinite(err) ? err : NaN;
    if (typeof err === 'string') {
      const n = Number(err);
      return Number.isFinite(n) ? n : NaN;
    }
    if (typeof err === 'object') {
      let v;
      if (err.errCode !== undefined && err.errCode !== null) v = err.errCode;
      else if (err.errno !== undefined && err.errno !== null) v = err.errno;
      const n = Number(v);
      return Number.isFinite(n) ? n : NaN;
    }
    return NaN;
  }

  function isNoFillCode(code) {
    return Number(code) === 1004;
  }

  function isFrequencyErrorCode(code) {
    return Number(code) === 2004 || Number(code) === 2005;
  }

  function classifyError(err) {
    const code = normalizeErrorCode(err);
    return {
      code: code,
      noFill: isNoFillCode(code),
      frequency: isFrequencyErrorCode(code),
      other: !isNoFillCode(code) && !isFrequencyErrorCode(code),
    };
  }

  /**
   * 入口状态判定（纯函数）。返回：
   *   { slot, visible, state:'hidden'|'grey'|'active', reason, cooldownUntil, greyUntil, failureCount }
   * - hidden：不渲染、不占位、无提示（能力/在线/同意/首启/关卡/每日上限/每局上限/60s 间隔）
   * - grey：置灰冷却（连续失败 2 次或平台频控 2004/2005 后的冷却期），点击显示失败 Toast；
   * - active：可发起（完整观看才发奖）。
   * 注意：60s 间隔未到默认隐藏；但连续失败 2 次/2004/2005 触发的冷却期（greyUntil 覆盖
   *     30s 冷却与 60s 间隔的较大值）优先显示置灰态。
   *
   * @param {object} prevData ddx_ads 原始/已解析对象
   * @param {string} consent canonical 状态（loadConsent 结果）：仅 'agreed' 允许广告；其余=未同意
   * @param {object} opts { slot:'a'|'b', now, capability:boolean, online:boolean, mode:'level'|'daily'|'endless',
   *                        levelId, clearedFirst:boolean, runtime }
   */
  function entryState(prevData, consent, opts) {
    opts = opts || {};
    const now = toTime(opts.now);
    const slot = opts.slot === 'b' ? 'b' : 'a';
    const data = rolloverDay(prevData, now);
    const rt = normalizeRuntime(opts.runtime);
    const base = {
      slot: slot,
      visible: false,
      state: 'hidden',
      reason: REASONS.OK,
      cooldownUntil: rt.cooldownUntil[slot] || 0,
      greyUntil: rt.greyUntil[slot] || 0,
      failureCount: rt.failure[slot] || 0,
      ok: false,
    };
    const hide = (reason) => Object.assign(base, { reason: reason });

    if (opts.capability !== true) return hide(REASONS.NO_CAPABILITY);
    if (opts.online === false) return hide(REASONS.OFFLINE);
    // consent 为 loadConsent 归一后的 canonical 状态（'agreed'|'refused'|'undecided'）；
    // 旧原型字符串已由 normalizeConsent 拒绝，不会到达此处的 agreed。
    if (consent !== CONSENT_AGREED) return hide(REASONS.NO_CONSENT);
    if (!firstLaunchReady(data, now)) return hide(REASONS.FIRST_LAUNCH);
    if (opts.mode !== undefined && opts.mode !== null && opts.mode !== 'level') {
      return hide(REASONS.NOT_NORMAL_LEVEL);
    }
    if (!(Number(opts.levelId) >= 2)) return hide(REASONS.LEVEL_1);
    if (opts.clearedFirst !== true) return hide(REASONS.FIRST_LEVEL_NOT_CLEARED);
    if (data.dayCount >= DAILY_LIMIT) return hide(REASONS.DAILY_LIMIT);
    if ((data.runCount[slot] || 0) >= RUN_LIMIT[slot]) return hide(REASONS.RUN_LIMIT);

    // 连续失败 2 次 / 2004/2005 冷却：30s 内置灰（优先于间隔隐藏）；30s 后若间隔未满回隐藏。
    if ((rt.greyUntil[slot] || 0) > now) {
      return Object.assign(base, {
        visible: true,
        state: 'grey',
        reason: REASONS.COOLDOWN,
        ok: false,
      });
    }
    // 60s 间隔未到（含单次失败/中途关闭后）：隐藏，不置灰占位、不弹提示。
    if (!intervalReady(data, now)) return hide(REASONS.INTERVAL);

    return Object.assign(base, {
      visible: true,
      state: 'active',
      reason: REASONS.OK,
      ok: true,
    });
  }

  /**
   * 记录一次广告尝试的终止结果并更新 ddx_ads / 运行态（纯函数，返回新对象，不改输入）。
   * evt: { slot:'a'|'b', outcome:'rewarded'|'cancelled'|'failed', now, error?, errorCode? }
   * - 每次终止都更新 lastAt=now；
   * - 仅 rewarded：dayCount+1（跨日后先重置）、runCount[slot]+1、该入口失败计数/冷却清零；
   * - cancelled：不计失败、不计每日/每局次数，仅更新 lastAt；
   * - failed：该入口失败计数 +1；达到 2 次或错误码 2004/2005 → 置灰冷却 30s（cooldownUntil/greyUntil=now+30s）；
   *   30s 后若 60s 最小间隔未到按隐藏（条件 3）处理，到 60s 后可重试。
   */
  function applyResult(prevData, prevRuntime, evt) {
    evt = evt || {};
    const now = toTime(evt.now);
    const slot = evt.slot === 'b' ? 'b' : 'a';
    const data = rolloverDay(prevData, now);
    const rt = cloneRuntime(prevRuntime);
    const outcome = evt.outcome;

    data.lastAt = now;
    rt.lastErrorCode = null;

    if (outcome === 'rewarded') {
      data.dayCount = Math.max(0, data.dayCount) + 1;
      data.runCount[slot] = (data.runCount[slot] || 0) + 1;
      rt.failure[slot] = 0;
      rt.cooldownUntil[slot] = 0;
      rt.greyUntil[slot] = 0;
      rt.lastOutcome = 'rewarded';
    } else if (outcome === 'cancelled') {
      // 中途关闭：不计失败计数，也不重置既有失败计数；仅 lastAt 更新。
      rt.lastOutcome = 'cancelled';
    } else {
      const code =
        evt.errorCode !== undefined && evt.errorCode !== null
          ? Number(evt.errorCode)
          : normalizeErrorCode(evt.error);
      if (Number.isFinite(code)) rt.lastErrorCode = code;
      rt.failure[slot] = (rt.failure[slot] || 0) + 1;
      const freq = isFrequencyErrorCode(code);
      const limitReached = rt.failure[slot] >= FAIL_LIMIT;
      if (freq || limitReached) {
        const cd = now + COOLDOWN_MS;
        rt.cooldownUntil[slot] = cd;
        // 置灰冷却 30s（UED v1.5 §14.1 条件 4）；30s 后若 60s 最小间隔未到则回隐藏
        // （条件 3），到 60s 后可重试（条件 5）。
        rt.greyUntil[slot] = cd;
      }
      rt.lastOutcome = 'failed';
    }

    return { data: cleanAds(data, now), runtime: cloneRuntime(rt) };
  }

  function adConfirmTitle(item) {
    return CONFIRM_TITLE_PREFIX + (ITEM_NAMES[item] || '');
  }

  function adConfirmBody(item) {
    return CONFIRM_BODY_HEAD + (ITEM_NAMES[item] || '') + CONFIRM_BODY_TAIL;
  }

  return {
    KEY_ADS,
    KEY_CONSENT,
    CONSENT_AGREED,
    CONSENT_REFUSED,
    CONSENT_WITHDRAWN,
    CONSENT_UNDECIDED,
    DAILY_LIMIT,
    INTERVAL_MS,
    FIRST_LAUNCH_MS,
    FAIL_LIMIT,
    COOLDOWN_MS,
    TIMEOUT_MS,
    RUN_LIMIT,
    ITEM_NAMES,
    TOAST_UNAVAILABLE,
    TOAST_NOT_COMPLETED,
    RESCUE_LABELS,
    CONFIRM_TITLE_PREFIX,
    CONFIRM_BODY_HEAD,
    CONFIRM_BODY_TAIL,
    REASONS,
    dateKey,
    defaultAds,
    normalizeAds,
    cleanAds,
    rolloverDay,
    ensureFirstLaunch,
    firstLaunchReady,
    intervalReady,
    normalizeConsent,
    loadConsentRecord,
    loadConsent,
    needsConsentPrompt,
    saveConsent,
    loadAds,
    saveAds,
    defaultRuntime,
    normalizeRuntime,
    cloneRuntime,
    resetRun,
    normalizeErrorCode,
    isNoFillCode,
    isFrequencyErrorCode,
    classifyError,
    entryState,
    applyResult,
    adConfirmTitle,
    adConfirmBody,
  };
});
