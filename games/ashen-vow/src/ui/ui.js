/*
 * App / UI 层：标题、HUD、触屏控制、死亡结算与广告流程、祭坛/碑文/余火殿堂/设置/隐私、
 * 解锁揭示、胜利结算、本地存档接入与主循环。与模拟层（Game）通过事件和轮询 HUD 交互。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  function $(id) { return document.getElementById(id); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtTime(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return pad2(m) + ':' + pad2(s);
  }
  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function pct(ratio) { return clamp(ratio, 0, 1) * 100; }

  var PANEL_IDS = {
    pause: 'screen-pause',
    codex: 'panel-codex',
    settings: 'panel-settings',
    privacy: 'panel-privacy',
    bonfire: 'panel-bonfire',
    lore: 'panel-lore',
    tutorial: 'panel-tutorial',
    help: 'panel-tutorial',
    victory: 'panel-victory',
    camp: 'panel-camp',
    chapter_clear: 'panel-chapter-clear'
  };

  function App(opts) {
    opts = opts || {};
    this.cfg = AV.CONFIG;
    this.window = global;
    this.document = document;
    this.storeRelease = !!global.AV_STORE_RELEASE;
    this.scene = 'title';
    this.mode = 'title';
    this.overlay = null;
    this.consentOpen = false;
    this.confirmOpen = false;
    this.confirmPrev = null;
    this.confirmCb = null;

    this.storage = null;
    this.consentStore = null;
    this.analytics = null;
    this.audio = null;
    this.input = null;
    this.adPolicy = null;
    this.adService = null;
    this.game = null;
    this.renderer = null;
    this.save = null;
    this.clock = function () { return Date.now(); };
    this.startedAt = 0;
    this.inputType = 'keyboard';
    this._bonfireArmAt = 0;
    this._bonfireArmTimer = null;
    this._bonfireOfferSession = 0;
    this._bonfireOfferTrackedKey = null;
    this._deathOfferRevKey = null;
    this._deathOfferDropKey = null;
    this._skillRefs = null;
    this._policyInitialized = false;
    this.privacyPolicyExpanded = false;

    this.fsm = new AV.ReviveFSM({});
    this.adBusy = false;
    this.adSettled = true;
    this.adPlacement = null;
    this.deathArmed = false;
    this._deathArmTimer = null;
    this._deathArmAt = 0;
    this._cooldownTimer = null;
    this._deathMsg = '';

    this.unlockQueue = [];
    this.unlockIndex = 0;
    this.unlockActive = false;
    this.unlockTotal = 0;
    this._victoryTimer = null;

    this._hpChunk = 0;
    this._bossChunk = 0;
    this._hpChunkInit = false;
    this._bossChunkInit = false;
    this._lastComboShown = 0;
    this._lastHud = {};
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this.fps = 60;
    this.frameMsAvg = 16.7;
    this._lastFrameMs = 0;
    this._zoneTimers = [];
    this._announceTimer = null;
    this._toastSeq = 0;
    this._tab = 'skills';
    this._bonfireIndex = 0;
    this._loreId = null;
    this._tutorialFirst = false;
    this._started = false;
    this._text = {};
    this.el = {};
  }

  /* ======================================================================
   * 初始化
   * ====================================================================== */
  App.prototype.init = function () {
    this.startedAt = this.clock();
    this.cacheEls();
    this.audio = new AV.AudioSys({ enabled: true });
    this.storage = new AV.Storage({ now: this.clock });
    this.consentStore = new AV.ConsentStore();
    this.analytics = new AV.Analytics({ now: this.clock });
    this.adPolicy = new AV.AdPolicy({
      cooldownMs: this.cfg.ads.cooldownMs, limits: this.cfg.ads.limits, now: this.clock
    });
    this.inputType = (AV.isTouchDevice && AV.isTouchDevice()) ? 'touch' : 'keyboard';
    this.el.app.setAttribute('data-input', this.inputType);
    this.input = new AV.InputManager({
      onGesture: this._onGesture.bind(this),
      onSystemKey: this._onSystemKey.bind(this),
      onInputType: this._setInputType.bind(this)
    });

    var loaded = this.storage.load();
    if (loaded && (loaded.progress.started || loaded.consent || loaded.ads.lastRequestAt)) {
      this.save = loaded;
    } else {
      this.save = AV.defaultSave(this.clock());
    }
    // 同意独立键权威：缺失 = 未决定（旧档绝不自动同意）
    var consent = this.consentStore.get();
    this.save.consent = consent;
    if (!this.save.ads.firstLaunchAt) this.save.ads.firstLaunchAt = this.clock();
    this.audio.setEnabled(this.save.settings.sound !== false);

    this.renderer = new AV.Renderer(this.el.canvas);
    this.game = new AV.Game({
      input: this.input, audio: this.audio, storage: this.storage, analytics: this.analytics,
      adPolicy: this.adPolicy, save: this.save, clock: this.clock,
      sessionStartedAt: this.startedAt, consentValue: this.save.consent,
      chapters: true, chapterId: (this.save.progress && this.save.progress.activeChapter) || 'ch1'
    });
    this.game.setViewWidth(this.renderer.lowW);
    this._bindGameEvents();
    this._bindDomEvents();
    this.input.bindAll(this.document);
    this.input.bindJoystick({
      zone: this.el['joystick-zone'], base: this.el['joystick-base'], knob: this.el['joystick-knob'],
      maxRadius: (typeof window !== 'undefined' && window.innerHeight >= 600) ? 46 : 40,
      deadzone: 0.15
    });

    this._lastSession();
    this._syncPolicyCopy();
    this._syncPrivacyPolicyUi();
    this.syncChrome();
    this.refreshTitle();
    this.refreshSoundButton();
    this.onResize();
    this.updateHUD(0.016, 0);

    if (this.save.consent === 'granted' || this.save.consent === 'declined') {
      if (this.save.consent === 'granted') this.ensureAdService();
      this.hideConsent();
    } else {
      this.showConsent();
    }
    this._started = true;
    return this;
  };

  App.prototype._setInputType = function (type) {
    if (type !== 'touch' && type !== 'keyboard') return;
    if (this.inputType === type) return;
    this.inputType = type;
    if (this.el.app) this.el.app.setAttribute('data-input', type);
    if (this.overlay === 'tutorial' || this.overlay === 'help') this.populateTutorial(false);
  };

  App.prototype._syncPolicyCopy = function () {
    if (this._policyInitialized) return;
    this._policyInitialized = true;
    var src = this.el['privacy-policy-body'];
    var dst = this.el['consent-policy-body'];
    if (src && dst && !dst.innerHTML.trim()) dst.innerHTML = src.innerHTML;
  };

  App.prototype.cacheEls = function () {
    var ids = [
      'app', 'game-canvas', 'hud', 'hp-bar', 'hp-chunk', 'hp-fill', 'hp-text', 'stamina-bar', 'stamina-fill',
      'soul-count', 'quench-level', 'zone-chip', 'blessing-chip', 'boss-bar', 'boss-chunk', 'boss-fill', 'boss-phase',
      'boss-parry', 'boss-hp-text', 'btn-sound', 'btn-codex-hud', 'btn-pause', 'combo', 'combo-num', 'combo-rank', 'combo-bonus',
      'zone-banner', 'zone-banner-name', 'zone-banner-sub', 'announce', 'touch-controls', 'flask-count',
      'joystick-zone', 'joystick-base', 'joystick-knob', 'btn-attack', 'btn-dodge', 'btn-guard', 'btn-heavy', 'btn-heal', 'skill-grid', 'skill-cluster',
      'interact-wrap', 'interact-label', 'interact-sub', 'btn-interact',
      'screen-title', 'btn-primary', 'btn-primary-label', 'btn-primary-sub', 'btn-new-game', 'save-summary',
      'btn-title-camp', 'btn-camp-hud', 'btn-pause-camp',
      'panel-camp', 'screen-camp', 'camp-tabs', 'camp-body', 'camp-actionbar', 'camp-resources', 'btn-camp-settings', 'btn-camp-privacy', 'btn-camp-back',
      'panel-chapter-clear', 'chapter-clear-title', 'chapter-clear-kicker', 'chapter-clear-rank', 'chapter-clear-rank-label',
      'chapter-clear-stats', 'chapter-clear-rewards', 'chapter-clear-next',
      'btn-chapter-retry', 'btn-chapter-camp', 'btn-chapter-next', 'cutin', 'cutin-text',
      'screen-death', 'death-title', 'death-sub', 'death-souls', 'death-place', 'death-revives', 'death-refire-banner',
      'death-refire-text', 'death-actions', 'btn-revive', 'revive-main', 'revive-desc', 'revive-reason',
      'btn-drop-protect', 'drop-desc', 'drop-reason', 'btn-give-up', 'death-message', 'death-foot',
      'screen-pause', 'pause-summary', 'btn-resume', 'btn-pause-codex', 'btn-pause-help', 'btn-pause-settings',
      'btn-pause-title', 'btn-pause-ngplus',
      'panel-codex', 'codex-tabs', 'codex-body',
      'panel-settings', 'setting-sound', 'setting-haptics', 'settings-note',
      'btn-settings-privacy', 'btn-clear-save', 'btn-settings-close',
      'panel-privacy', 'btn-privacy-toggle', 'btn-privacy-policy', 'privacy-status', 'privacy-policy-body', 'ad-metrics',
      'panel-bonfire', 'bonfire-name', 'bonfire-sub', 'bonfire-status', 'bonfire-souls', 'bonfire-quench-info',
      'btn-rest', 'btn-altar-blessing', 'altar-blessing-desc', 'blessing-reason', 'btn-quench', 'btn-ngplus', 'btn-bonfire-close',
      'panel-lore', 'lore-title', 'lore-lines', 'btn-lore-close',
      'panel-tutorial', 'tutorial-title', 'tutorial-desc', 'tutorial-lines', 'btn-tutorial-close',
      'panel-victory', 'victory-title', 'victory-sub', 'victory-stats', 'btn-victory-continue', 'btn-victory-ngplus', 'btn-victory-title',
      'screen-unlock', 'unlock-kicker', 'unlock-icon', 'unlock-kind', 'unlock-name', 'unlock-desc', 'unlock-reason',
      'unlock-dots', 'btn-unlock-continue', 'unlock-continue-sub',
      'modal-confirm', 'confirm-title', 'confirm-text', 'btn-confirm-cancel', 'btn-confirm-ok',
      'modal-consent', 'btn-consent-yes', 'btn-consent-no', 'btn-consent-close', 'btn-consent-policy', 'consent-policy-body',
      'toast-stack', 'rotate-gate', 'fatal-error', 'fatal-error-text'
    ];
    for (var i = 0; i < ids.length; i++) {
      var el = $(ids[i]);
      if (!el) throw new Error('缺少 DOM 元素 #' + ids[i]);
      this.el[ids[i]] = el;
    }
    this.el.canvas = this.el['game-canvas'];
    this.el.skillButtons = this.el['touch-controls'].querySelectorAll('.skill-btn[data-skill-id]');
    this.el.closePanelBtns = this.document.querySelectorAll('[data-close-panel]');
    if (this.el['skill-grid']) this.el['skill-grid'].classList.add('skill-rail');
    if (this.el['skill-cluster']) this.el['skill-cluster'].classList.add('skill-rail-wrap');
  };

  App.prototype._lastSession = function () {
    var save = this.save;
    save.meta = save.meta || { sessions: 0, lastSessionAt: 0 };
    var returning = save.meta.sessions > 0;
    this.analytics.track('session_start', { returning: returning });
    save.meta.sessions = (save.meta.sessions || 0) + 1;
    save.meta.lastSessionAt = this.clock();
    if (this.storage && this.storage.isAvailable()) this.storage.save(save);
  };

  /* ======================================================================
   * 广告服务与同意
   * ====================================================================== */
  App.prototype._hostAvailable = function () {
    if (!this.adService) return false;
    try {
      if (typeof this.adService.hasHost === 'function') return this.adService.hasHost();
      if (typeof this.adService.isAvailable === 'function') return !!this.adService.isAvailable('revive');
    } catch (e) { /* ignore */ }
    return false;
  };

  App.prototype.ensureAdService = function () {
    if (this.save.consent !== 'granted') return null;
    if (this.adService) return this.adService;
    try {
      var hasTap = !!(typeof window !== 'undefined' && window.tap && typeof window.tap.createRewardedVideoAd === 'function');
      var provider;
      if (this.storeRelease) provider = 'taptap';
      else if (hasTap) provider = 'taptap';
      /* BUILD:DEV-START */
      else if (typeof AV.MockAdService !== 'undefined') provider = 'mock';
      /* BUILD:DEV-END */
      else provider = 'taptap';
      this.adService = AV.createAdService({
        provider: provider,
        durationMs: this.cfg.ads.mockDurationMs, doc: this.document, clock: this.clock
      });
    } catch (e) {
      this.adService = null;
    }
    if (this.game) {
      this.game.consentValue = this.save.consent;
      this.game.hostAvailable = this._hostAvailable();
    }
    return this.adService;
  };

  App.prototype.releaseAdService = function () {
    if (this.adService) {
      try { if (typeof this.adService.destroy === 'function') this.adService.destroy(); } catch (e) { /* ignore */ }
    }
    this.adService = null;
    if (this.game) this.game.hostAvailable = false;
  };

  App.prototype.showConsent = function () {
    this.consentOpen = true;
    this.el['modal-consent'].classList.remove('is-hidden');
    this.el['consent-policy-body'].classList.add('is-hidden');
    this.el['btn-consent-policy'].setAttribute('aria-expanded', 'false');
    this.input.releaseAll();
    this.syncChrome();
  };

  App.prototype.hideConsent = function () {
    this.consentOpen = false;
    this.el['modal-consent'].classList.add('is-hidden');
    this.syncChrome();
  };

  App.prototype.applyConsent = function (choice) {
    if (choice !== 'granted' && choice !== 'declined') return false;
    this.save.consent = choice;
    if (this.consentStore) this.consentStore.set(choice);
    this.analytics.track('consent_set', { choice: choice });
    if (choice === 'granted') this.ensureAdService();
    else this.releaseAdService();
    if (this.consentOpen) this.hideConsent();
    if (this.game) {
      this.game.consentValue = this.save.consent;
      this.game.hostAvailable = (choice === 'granted') ? this._hostAvailable() : false;
    }
    if (this.scene === 'game' && this.mode === 'dead') this.updateDeathScreen(false);
    if (this.overlay === 'privacy') this.populatePrivacy();
    if (this.overlay === 'bonfire') this.populateBonfire(this._bonfireIndex);
    this.refreshTitle();
    this.game.saveProgress('consent');
    return true;
  };

  /* 广告入口状态：{ok, hidden, reason, remainingMs, message}；hidden=不渲染入口，!ok&&!hidden=置灰+原因 */
  App.prototype.getAdStatus = function (placement) {
    if (placement !== 'revive' && placement !== 'drop_protect' && placement !== 'altar_blessing') {
      return { ok: false, hidden: true, reason: 'unknown_placement', remainingMs: 0, message: '' };
    }
    if (this.storeRelease && !(typeof window !== 'undefined' && window.tap && typeof window.tap.createRewardedVideoAd === 'function')) {
      return { ok: false, hidden: true, reason: 'no_host', remainingMs: 0, message: this.cfg.ads.labels.noHost };
    }
    if (this.save.consent !== 'granted') {
      return { ok: false, hidden: true, reason: 'no_consent', remainingMs: 0, message: this.cfg.ads.labels.noConsent };
    }
    this.ensureAdService();
    var host = this._hostAvailable();
    if (this.game) {
      this.game.consentValue = 'granted';
      this.game.hostAvailable = host;
    }
    if (!host) return { ok: false, hidden: true, reason: 'no_host', remainingMs: 0, message: this.cfg.ads.labels.noHost };
    var res;
    if (placement === 'revive') res = this.game.getReviveEligibility();
    else if (placement === 'drop_protect') res = this.game.getDropProtectEligibility();
    else res = this.game.getBlessingEligibility();
    if (!res) res = { ok: false, reason: 'unavailable', remainingMs: 0, message: this.cfg.ads.labels.unavailable };
    var hiddenReasons = { first_launch_gate: 1, no_consent: 1, no_host: 1, unknown_placement: 1, no_souls: 1, no_death: 1, not_at_altar: 1 };
    if (!res.ok && hiddenReasons[res.reason]) {
      return { ok: false, hidden: true, reason: res.reason, remainingMs: res.remainingMs || 0, message: res.message || '' };
    }
    if (!res.ok) {
      return { ok: false, hidden: false, reason: res.reason, remainingMs: res.remainingMs || 0, message: res.message || this.cfg.ads.labels.unavailable };
    }
    if (!this.adService || typeof this.adService.isAvailable !== 'function' || !this.adService.isAvailable(placement)) {
      return { ok: false, hidden: false, reason: 'ad_unavailable', remainingMs: 0, message: this.cfg.ads.labels.unavailable };
    }
    return { ok: true, hidden: false, reason: null, remainingMs: 0, message: '' };
  };

  App.prototype.adProviderName = function () {
    if (!this.adService) return 'none';
    try { return this.adService.getProviderName ? this.adService.getProviderName() : 'unknown'; } catch (e) { return 'unknown'; }
  };

  /* ======================================================================
   * 场景与界面栈
   * ====================================================================== */
  App.prototype.syncChrome = function () {
    var app = this.el.app;
    app.setAttribute('data-scene', this.scene);
    app.setAttribute('data-mode', this.mode);
    app.setAttribute('data-overlay', this.overlay || (this.confirmOpen ? 'confirm' : ''));
    var title = this.scene === 'title';
    this.el['screen-title'].classList.toggle('is-hidden', !title);
    this.el.hud.classList.toggle('is-hidden', title);
    var playing = this.scene === 'game' && this.mode === 'playing' && !this.overlay && !this.consentOpen && !this.confirmOpen;
    this.el['touch-controls'].classList.toggle('is-hidden', !playing);
    var hasTarget = !!(this.game && this.game.interactTarget);
    this.el['interact-wrap'].classList.toggle('is-hidden', !(playing && hasTarget));
    this._layoutSkillRail();
    this._layoutJoystickZone();
    this.el.combo.classList.toggle('is-hidden', !(playing && this.game && this.game.combo.count >= 2));
    if (!playing) {
      this.el['zone-banner'].classList.add('is-hidden');
    }
    if (this.el['rotate-gate'] && this.window.innerHeight > this.window.innerWidth) {
      this.el['rotate-gate'].classList.remove('is-hidden');
    } else if (this.el['rotate-gate']) {
      this.el['rotate-gate'].classList.add('is-hidden');
    }
    if (this.game) this.game.paused = !(this.mode === 'playing' && this.scene === 'game' && !this.overlay && !this.confirmOpen);
    this._refreshCampBadges();
  };

  App.prototype.setMode = function (mode) {
    this.mode = mode;
    this.syncChrome();
  };

  App.prototype.hideAllPanels = function () {
    var ids = ['screen-pause', 'panel-codex', 'panel-settings', 'panel-privacy', 'panel-bonfire', 'panel-lore', 'panel-tutorial', 'panel-victory', 'panel-camp', 'panel-chapter-clear'];
    for (var i = 0; i < ids.length; i++) this.el[ids[i]].classList.add('is-hidden');
  };

  App.prototype.openOverlay = function (name, opts) {
    opts = opts || {};
    if (this.consentOpen || this.confirmOpen) return;
    if (this.mode === 'dead' || this.mode === 'ad' || this.mode === 'unlock') return;
    var panelId = PANEL_IDS[name];
    if (!panelId) return;
    if (name === 'victory') { this.showVictory(); return; }
    // 标题界面只允许 余火殿堂/设置/隐私；其他面板忽略
    if (this.scene === 'title') {
      if (['codex', 'camp', 'settings', 'privacy'].indexOf(name) < 0) return;
      this.overlay = name;
      this.hideAllPanels();
      this.el[panelId].classList.remove('is-hidden');
      this.game.paused = true;
      this.input.releaseAll();
      this._preparePanel(name, opts);
      this.syncChrome();
      return;
    }
    // 游戏内
    if (this.game.state !== 'playing' && this.mode !== 'paused') return;
    this.overlay = name;
    this.mode = 'paused';
    this.game.paused = true;
    this.input.releaseAll();
    this.hideAllPanels();
    this.el[panelId].classList.remove('is-hidden');
    this._preparePanel(name, opts);
    this.syncChrome();
    this.el.combo.classList.add('is-hidden');
  };

  App.prototype._preparePanel = function (name, opts) {
    if (name === 'pause') this.populatePause();
    else if (name === 'codex') this.renderCodex();
    else if (name === 'settings') this.populateSettings();
    else if (name === 'privacy') this.populatePrivacy();
    else if (name === 'bonfire') {
      var self = this;
      var armMs = this.cfg.ads.armDelayMs || 450;
      this._bonfireArmAt = this.clock() + armMs;
      this._bonfireOfferSession = (this._bonfireOfferSession || 0) + 1;
      this._bonfireOfferTrackedKey = null;
      if (this._bonfireArmTimer) { clearTimeout(this._bonfireArmTimer); this._bonfireArmTimer = null; }
      this.populateBonfire(opts.index, { trackOffer: true });
      this._bonfireArmTimer = setTimeout(function () {
        self._bonfireArmTimer = null;
        if (self.overlay === 'bonfire' && !self.adBusy) self.populateBonfire(self._bonfireIndex);
      }, armMs + 20);
      this.startCooldownTicker();
    }
    else if (name === 'camp') this.renderCamp(opts.tab || this._campTab || 'chapters');
    else if (name === 'lore') this.populateLore(opts.id);
    else if (name === 'tutorial' || name === 'help') this.populateTutorial(name === 'tutorial' && !!opts.first);
  };

  App.prototype.closeOverlay = function () {
    if (this.confirmOpen) { this.closeConfirm(); return; }
    if (!this.overlay) return;
    var name = this.overlay;
    if (name === 'chapter_clear') return; // 章节结算必须通过按钮关闭
    if (name === 'camp') this._markCampSeen(this._campTab);
    if (this._bonfireArmTimer) { clearTimeout(this._bonfireArmTimer); this._bonfireArmTimer = null; }
    if (name === 'bonfire' && !this.adBusy) this.stopCooldownTicker();
    this.hideAllPanels();
    this.overlay = null;
    this.input.releaseAll();
    if (this.scene === 'title') {
      this.mode = 'title';
      this.refreshTitle();
      this.syncChrome();
      return;
    }
    // 游戏内：回到可操作状态
    if (this.game.state === 'playing') {
      if (name === 'tutorial' && this._tutorialFirst) {
        this.save.progress.tutorialSeen = true;
        this.saveProgress('tutorial');
      }
      this._tutorialFirst = false;
      this.mode = 'playing';
      this.game.paused = false;
      this.syncChrome();
      this.game.grantGrace(0.65);
    } else if (this.game.state === 'dead') {
      this.mode = 'dead';
      this.syncChrome();
    } else {
      this.mode = 'playing';
      this.syncChrome();
    }
  };

  App.prototype.pauseGame = function () {
    if (this.scene !== 'game' || this.mode !== 'playing' || this.overlay || this.confirmOpen) return;
    this.openOverlay('pause');
  };

  App.prototype.returnToTitle = function () {
    this._clearTimersForLeave();
    this.overlay = null;
    this.hideAllPanels();
    this.hideDeath();
    this.hideUnlock();
    this.unlockQueue = [];
    this.unlockIndex = 0;
    this.unlockActive = false;
    this.confirmOpen = false;
    this.el['modal-confirm'].classList.add('is-hidden');
    this.stopCooldownTicker();
    this.scene = 'title';
    this.mode = 'title';
    this.game.state = 'title';
    this.game.paused = true;
    this.game.pendingVictory = false;
    this.input.releaseAll();
    this.audio.setEnabled(this.save.settings.sound !== false);
    if (this.game && this.game.state === 'title') { /* 只保留存档数据 */ }
    this.saveProgress('to_title');
    this.refreshTitle();
    this.syncChrome();
    this.el.combo.classList.add('is-hidden');
  };

  App.prototype._clearTimersForLeave = function () {
    if (this._deathArmTimer) { clearTimeout(this._deathArmTimer); this._deathArmTimer = null; }
    if (this._victoryTimer) { clearTimeout(this._victoryTimer); this._victoryTimer = null; }
    for (var i = 0; i < this._zoneTimers.length; i++) clearTimeout(this._zoneTimers[i]);
    this._zoneTimers = [];
    if (this._announceTimer) { clearTimeout(this._announceTimer); this._announceTimer = null; }
  };

  /* ======================================================================
   * 标题 / 旅程启停
   * ====================================================================== */
  App.prototype.refreshTitle = function () {
    var hasJourney = !!(this.save && this.save.progress && this.save.progress.started);
    var label = hasJourney ? '继续旅程' : '踏入余烬';
    var zone = this.game && this.game.currentZone ? this.game.currentZone : null;
    var cp = this.cfg.world.checkpoints[clamp((this.save.progress.checkpointIndex || 0), 0, this.cfg.world.checkpoints.length - 1)];
    this.el['btn-primary-label'].textContent = label;
    if (hasJourney) {
      this.el['btn-primary-sub'].textContent = cp.name + ' · ' + cp.zone + ' · 第 ' + ((this.save.progress.ngPlus || 0) + 1) + ' 周目 · 余火 ' + (this.save.progress.souls || 0);
      this.el['btn-new-game'].classList.remove('is-hidden');
      var achCount = Object.keys(this.save.progress.achievements || {}).length;
      var totalAch = this.cfg.achievements.length;
      this.el['save-summary'].innerHTML = '本地存档已就绪：<b>' + esc(cp.name) + '</b> · 已觉醒 <b>' + this.save.progress.unlockedSkills.length + ' / ' + this.cfg.skillOrder.length + '</b> 战技 · 成就 <b>' + achCount + ' / ' + totalAch + '</b>';
    } else {
      this.el['btn-primary-sub'].textContent = '开始新的旅程 · 单机本地存档';
      this.el['btn-new-game'].classList.add('is-hidden');
      this.el['save-summary'].textContent = '本地存档 · 单机可玩 · 激励视频仅在你主动点击时出现';
    }
    this.el['btn-new-game'].setAttribute('aria-hidden', hasJourney ? 'false' : 'true');
    this._refreshCampBadges();
  };

  App.prototype._freshSave = function () {
    var fresh = AV.defaultSave(this.clock());
    fresh.consent = this.save.consent;
    fresh.settings = Object.assign({}, this.save.settings);
    fresh.ads.lastRequestAt = (this.save.ads && this.save.ads.lastRequestAt) || 0;
    fresh.ads.firstLaunchAt = (this.save.ads && this.save.ads.firstLaunchAt) || this.clock();
    return fresh;
  };

  App.prototype.onPrimaryClick = function () {
    if (this.scene !== 'title' || this.overlay || this.consentOpen || this.confirmOpen) return;
    this.audio.unlock();
    this.audio.sfx('ui');
    if (this.save.progress.started) this.continueJourney();
    else this.startNewJourney();
  };

  App.prototype.onNewGameClick = function () {
    if (this.scene !== 'title' || this.overlay || this.consentOpen || this.confirmOpen) return;
    if (!this.save.progress.started) return;
    var self = this;
    this.openConfirm({
      title: '开始新旅程？',
      text: this.storeRelease ? '这会覆盖当前本地存档（技能、成就、余火、敌人进度与统计）并从头开始。设置保留。' : '这会覆盖当前本地存档（技能、成就、余火、敌人进度与广告计数）并从头开始。隐私同意、设置与广告冷却时间保留。',
      okLabel: '覆盖并开始',
      onOk: function () {
        self.save = self._freshSave();
        self.game.bindSave(self.save);
        self.startNewJourney();
      }
    });
  };

  App.prototype._enterGameScene = function () {
    this.scene = 'game';
    this.overlay = null;
    this.hideAllPanels();
    this.hideDeath();
    this.hideUnlock();
    this.el['screen-title'].classList.add('is-hidden');
    this.el.hud.classList.remove('is-hidden');
    this._resetHudCache();
    this.syncChrome();
  };

  App.prototype._resetHudCache = function () {
    this._hpChunkInit = false;
    this._bossChunkInit = false;
    this._lastHud = {};
    this._lastComboShown = 0;
    this.el.combo.classList.add('is-hidden');
    this.el['boss-bar'].classList.add('is-hidden');
  };

  App.prototype.startNewJourney = function () {
    this.game.bindSave(this.save);
    this.save.progress.started = true;
    this._enterGameScene();
    this.game.beginJourney('new');
    this._resetHudCache();
    if (!this.save.progress.tutorialSeen) {
      this.openOverlay('tutorial', { first: true });
    } else {
      this.setMode('playing');
    }
    this.refreshTitle();
  };

  App.prototype.continueJourney = function () {
    this.game.bindSave(this.save);
    this._enterGameScene();
    this.game.beginJourney('continue');
    this._resetHudCache();
    if (!this.save.progress.tutorialSeen) this.openOverlay('tutorial', { first: true });
    else this.setMode('playing');
  };

  App.prototype.startNgPlusFromUi = function () {
    if (this.unlockActive) return;
    this.overlay = null;
    this.hideAllPanels();
    this.hideDeath();
    if (this.scene !== 'game') { this._enterGameScene(); }
    this.scene = 'game';
    this.el.hud.classList.remove('is-hidden');
    this._resetHudCache();
    this.game.startNgPlus();
    this.setMode('playing');
    this.input.releaseAll();
    this.showToast('info', '新周目 · 余火重燃', 'Boss 生命 +20%，敌人伤害 +15%；你的战技、余火印记与成就全部保留。', 4200);
  };

  App.prototype.saveProgress = function (reason) {
    if (!this.save) return false;
    if (this.game) return this.game.saveProgress(reason || 'ui');
    try { return this.storage.save(this.save); } catch (e) { return false; }
  };

  /* ======================================================================
   * 系统按键 / 失焦 / 暂停
   * ====================================================================== */
  App.prototype._onSystemKey = function (e) {
    var target = e.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
      if (e.code === 'Escape') { target.blur(); }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape') {
      if (e.preventDefault) e.preventDefault();
      this.handleEscape();
    } else if (e.code === 'KeyP') {
      if (this.consentOpen || this.confirmOpen) return;
      if (this.mode === 'playing' && !this.overlay) { if (e.preventDefault) e.preventDefault(); this.pauseGame(); }
      else if (this.overlay === 'pause') { if (e.preventDefault) e.preventDefault(); this.closeOverlay(); }
    }
  };

  App.prototype.handleEscape = function () {
    if (this.consentOpen) return;
    if (this.confirmOpen) { this.closeConfirm(); return; }
    if (this.overlay === 'unlock' || this.unlockActive) { this.advanceUnlock(); return; }
    if (this.overlay) { this.closeOverlay(); return; }
    if (this.mode === 'playing') { this.pauseGame(); return; }
    if (this.mode === 'paused') { this.closeOverlay(); return; }
    // dead / ad / victory 顶层：不响应 Esc，避免误触放弃或跳过结算
  };

  App.prototype._onGesture = function () {
    if (this.audio) this.audio.unlock();
  };

  App.prototype._bindDomEvents = function () {
    var self = this;
    this.el['btn-primary'].addEventListener('click', function () { self.onPrimaryClick(); });
    this.el['btn-new-game'].addEventListener('click', function () { self.onNewGameClick(); });
    var titlePanelBtns = this.el['screen-title'].querySelectorAll('[data-panel]');
    for (var i = 0; i < titlePanelBtns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          self.audio.unlock(); self.audio.sfx('ui');
          self.openOverlay(btn.getAttribute('data-panel'));
        });
      })(titlePanelBtns[i]);
    }
    this.el['btn-sound'].addEventListener('click', function () { self.toggleSound(); });
    this.el['btn-codex-hud'].addEventListener('click', function () { self.openOverlay('codex'); });
    this.el['btn-pause'].addEventListener('click', function () { self.pauseGame(); });
    if (this.el['btn-camp-hud']) this.el['btn-camp-hud'].addEventListener('click', function () { self.openOverlay('camp'); });
    if (this.el['btn-pause-camp']) this.el['btn-pause-camp'].addEventListener('click', function () { self.openOverlay('camp'); });
    if (this.el['btn-camp-settings']) this.el['btn-camp-settings'].addEventListener('click', function () { self.openOverlay('settings'); });
    if (this.el['btn-camp-privacy']) this.el['btn-camp-privacy'].addEventListener('click', function () { self.openOverlay('privacy'); });
    if (this.el['btn-camp-back']) this.el['btn-camp-back'].addEventListener('click', function () { self.closeOverlay(); });

    this.el['btn-resume'].addEventListener('click', function () { self.closeOverlay(); });
    this.el['btn-pause-codex'].addEventListener('click', function () { self.openOverlay('codex'); });
    this.el['btn-pause-help'].addEventListener('click', function () { self.openOverlay('help'); });
    this.el['btn-pause-settings'].addEventListener('click', function () { self.openOverlay('settings'); });
    this.el['btn-pause-title'].addEventListener('click', function () { self.returnToTitle(); });
    this.el['btn-pause-ngplus'].addEventListener('click', function () { self.startNgPlusFromUi(); });

    var tabs = this.el['codex-tabs'].querySelectorAll('[data-tab]');
    for (var t = 0; t < tabs.length; t++) {
      (function (tab) {
        tab.addEventListener('click', function () {
          self._tab = tab.getAttribute('data-tab');
          for (var k = 0; k < tabs.length; k++) {
            var on = tabs[k] === tab;
            tabs[k].classList.toggle('is-active', on);
            tabs[k].setAttribute('aria-selected', on ? 'true' : 'false');
          }
          self.renderCodex();
        });
      })(tabs[t]);
    }
    var campTabs = this.el['camp-tabs'].querySelectorAll('[data-camp-tab]');
    for (var ct = 0; ct < campTabs.length; ct++) {
      (function (tab) {
        tab.addEventListener('click', function () {
          self._campTab = tab.getAttribute('data-camp-tab');
          for (var k = 0; k < campTabs.length; k++) {
            var on = campTabs[k] === tab;
            campTabs[k].classList.toggle('is-active', on);
            campTabs[k].setAttribute('aria-selected', on ? 'true' : 'false');
          }
          self._markCampSeen(self._campTab);
          self.renderCamp(self._campTab);
        });
      })(campTabs[ct]);
    }
    this.el['camp-body'].addEventListener('click', function (e) { self._onCampClick(e); });
    this.el['camp-actionbar'].addEventListener('click', function (e) {
      var jump = e && e.target && e.target.closest ? e.target.closest('[data-camp-tab-jump]') : null;
      if (jump) {
        self._campTab = jump.getAttribute('data-camp-tab-jump');
        self._markCampSeen(self._campTab);
        self.renderCamp(self._campTab);
        return;
      }
      self._onCampClick(e);
    });
    this.el['btn-chapter-next'].addEventListener('click', function () { self.onChapterNext(); });
    this.el['btn-chapter-retry'].addEventListener('click', function () { self.onChapterRetry(); });
    this.el['btn-chapter-camp'].addEventListener('click', function () { self.onChapterCamp(); });
    this.el.closePanelBtns.forEach(function (btn) {
      btn.addEventListener('click', function () { self.closeOverlay(); });
    });
    this.el['btn-settings-close'].addEventListener('click', function () { self.closeOverlay(); });
    this.el['btn-tutorial-close'].addEventListener('click', function () { self.closeOverlay(); });
    this.el['btn-lore-close'].addEventListener('click', function () { self.closeOverlay(); });
    this.el['btn-bonfire-close'].addEventListener('click', function () { self.closeOverlay(); });

    this.el['setting-sound'].addEventListener('change', function () { self._onSoundSettingChange(); });
    this.el['setting-haptics'].addEventListener('change', function () {
      self.save.settings.haptics = !!self.el['setting-haptics'].checked; self.saveProgress('settings');
    });
    this.el['btn-clear-save'].addEventListener('click', function () { self.onClearSaveClick(); });
    this.el['btn-settings-privacy'].addEventListener('click', function () { self.openOverlay('privacy'); });
    this.el['btn-privacy-toggle'].addEventListener('click', function () { self.togglePrivacyConsent(); });
    this.el['btn-privacy-policy'].addEventListener('click', function () { self.togglePrivacyPolicy(); });

    this.el['btn-rest'].addEventListener('click', function () { self.doRest(); });
    this.el['btn-altar-blessing'].addEventListener('click', function () { self.requestRewarded('altar_blessing'); });
    this.el['btn-quench'].addEventListener('click', function () { self.doQuench(); });
    this.el['btn-ngplus'].addEventListener('click', function () { self.startNgPlusFromUi(); });

    this.el['btn-victory-continue'].addEventListener('click', function () { self.leaveVictory(); });
    this.el['btn-victory-ngplus'].addEventListener('click', function () { self.startNgPlusFromUi(); });
    this.el['btn-victory-title'].addEventListener('click', function () { self.returnToTitle(); });
    this.el['btn-unlock-continue'].addEventListener('click', function () { self.advanceUnlock(); });

    this.el['btn-confirm-cancel'].addEventListener('click', function () { self.closeConfirm(); });
    this.el['btn-confirm-ok'].addEventListener('click', function () { self.confirmOk(); });
    this.el['btn-consent-yes'].addEventListener('click', function () { self.audio.unlock(); self.applyConsent('granted'); });
    this.el['btn-consent-no'].addEventListener('click', function () {
      self.audio.unlock(); self.applyConsent('declined');
      self.showToast('info', '仅游玩', self.cfg.ads.labels.declinedNote, 4200);
    });
    this.el['btn-consent-close'].addEventListener('click', function () { self.hideConsent(); });
    this.el['btn-consent-policy'].addEventListener('click', function () {
      var body = self.el['consent-policy-body'];
      var open = body.classList.toggle('is-hidden') === false;
      self.el['btn-consent-policy'].setAttribute('aria-expanded', open ? 'true' : 'false');
      self.el['btn-consent-policy'].textContent = open ? '收起《隐私政策》全文' : '查看《隐私政策》全文';
    });

    // 战技按钮触屏反馈：未觉醒抖动提示 / 精力不足瞬时抖动
    for (var sb = 0; sb < this.el.skillButtons.length; sb++) {
      (function (btn) {
        btn.addEventListener('pointerdown', function () {
          if (!self.game || !self.game.player) return;
          var sid = btn.getAttribute('data-skill-id');
          var def = self.cfg.skills[sid];
          if (!def) return;
          if (!self.game.hasSkill(sid)) {
            btn.classList.remove('is-shake'); void btn.offsetWidth; btn.classList.add('is-shake');
            setTimeout(function () { btn.classList.remove('is-shake'); }, 140);
          } else if ((self.game.player.cooldowns[sid] || 0) <= 0.001 && self.game.player.stamina < def.stamina) {
            btn.classList.remove('is-nopower'); void btn.offsetWidth; btn.classList.add('is-nopower');
            setTimeout(function () { btn.classList.remove('is-nopower'); }, 240);
          }
        });
      })(this.el.skillButtons[sb]);
    }

    // 死亡结算按钮
    this.el['btn-revive'].addEventListener('click', function () { self.requestRewarded('revive'); });
    this.el['btn-drop-protect'].addEventListener('click', function () { self.requestRewarded('drop_protect'); });
    this.el['btn-give-up'].addEventListener('click', function () { self.giveUpToCheckpoint(); });

    window.addEventListener('resize', function () { self.onResize(); });
    window.addEventListener('orientationchange', function () { setTimeout(function () { self.onResize(); }, 60); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && self.scene === 'game' && self.mode === 'playing' && !self.overlay) {
        self.pauseGame();
      }
    });
    document.addEventListener('pointerdown', function () { if (self.audio) self.audio.unlock(); }, { passive: true });
  };

  /* P0-1：--joy-zone-right = min(0.42*W, skillGrid.left - 16)（UED §4.3 公式）。
   * 仅当 #touch-controls 可见且 #skill-grid 已有布局（left>0）时写内联值；隐藏/未布局时移除内联值，
   * 回落到 CSS 默认公式，避免隐藏时 getBoundingClientRect().left=0 写入过大的 0.42*W 覆盖左列战技。 */
  App.prototype._layoutSkillRail = function () {
    if (!this.document || typeof window === 'undefined') return;
    var tc = this.el && this.el['touch-controls'];
    var grid = this.el && this.el['skill-grid'];
    var btns = this.el && this.el.skillButtons;
    if (!tc || !grid || !btns) return;
    var count = btns.length;
    tc.setAttribute('data-skill-count', String(count));
    grid.setAttribute('data-layout', count > 6 ? 'rail8' : 'rail6');
    var narrow = window.innerWidth <= 720 && window.innerHeight <= 500;
    var cols = count > 6 ? (narrow ? 3 : 4) : 3;
    var rows = Math.ceil(count / cols);
    for (var i = 0; i < count; i++) {
      var b = btns[i];
      var col = i % cols;
      var rowFromBottom = Math.floor(i / cols);
      var gridRow = rows - rowFromBottom;
      if (b.style) { b.style.gridRow = String(gridRow); b.style.gridColumn = String(col + 1); }
    }
    var empty = grid.querySelector('.skill-cell-empty');
    if (count > 6 && cols === 3) {
      if (!empty) {
        empty = this.document.createElement('span');
        empty.className = 'skill-cell-empty';
        empty.setAttribute('aria-hidden', 'true');
        grid.appendChild(empty);
      }
      empty.style.gridRow = '1'; empty.style.gridColumn = '3';
    } else if (empty && empty.parentNode) {
      empty.parentNode.removeChild(empty);
    }
  };

  App.prototype._layoutJoystickZone = function () {
    if (!this.document || typeof window === 'undefined') return;
    var tc = this.el && this.el['touch-controls'];
    var sg = this.document.getElementById('skill-grid');
    if (!tc || !sg) return;
    // UED v1.2：摇杆区固定 42vw（不再读取战技栏左缘，也不写内联 --joy-zone-right）
    tc.style.removeProperty('--joy-zone-right');
    if (this.input && typeof this.input._measureJoystick === 'function') {
      try { this.input._measureJoystick(); } catch (e) { /* ignore */ }
    }
  };

  App.prototype.onResize = function () {
    if (!this.renderer) return;
    this.renderer.resize();
    if (this.game) {
      this.game.setViewWidth(this.renderer.lowW);
      this.game.clampCamera();
    }
    this.syncChrome();
    this._layoutSkillRail();
    this._layoutJoystickZone();
    var self = this;
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(function () { self._layoutJoystickZone(); });
    }
  };

  /* ======================================================================
   * 游戏事件
   * ====================================================================== */
  App.prototype._bindGameEvents = function () {
    var self = this;
    var g = this.game;
    g.on('zone_enter', function (p) { self.showZoneBanner(p.zone); });
    g.on('interact_changed', function () { self.updateInteractPrompt(); });
    g.on('deny', function (p) { self.showAnnounce(p.text || '无法执行', 'is-warn', 800); });
    g.on('combo_milestone', function (p) {
      var mul = p && p.damageMul ? ' · 伤害 +' + Math.round(p.damageMul * 100) + '%' : '';
      self.showAnnounce(p.text + (p.count >= 5 ? '  ×' + p.count : '') + mul, p.count >= 10 ? '' : (p.count >= 5 ? 'is-warn' : ''), p.count >= 10 ? 1250 : 950);
    });
    g.on('unlocks', function (res) { self.onUnlocks(res); });
    g.on('boss_start', function (p) {
      self.showAnnounce('无冠者 · 厄瑞波斯', 'is-warn', 1500);
      self._bossChunkInit = false;
    });
    g.on('boss_roar', function () { self.showAnnounce('第二阶段 · 断冠之怒', 'is-warn', 1300); });
    g.on('boss_phase', function () { self._bossChunkInit = false; });
    g.on('boss_defeated', function () {
      if (self._victoryTimer) clearTimeout(self._victoryTimer);
      self._victoryTimer = setTimeout(function () {
        self._victoryTimer = null;
        if (self.scene === 'game' && self.game.pendingVictory && !self.unlockActive && self.unlockQueue.length === 0 && (self.mode === 'playing')) {
          self.showVictory();
        }
      }, 0);
    });
    g.on('elite_aggro', function () { self.showAnnounce('精英 · 灰铠哨兵', 'is-warn', 1000); });
    g.on('elite_defeated', function () { self.showAnnounce('断桥守卫已陨落', '', 1200); });
    g.on('corpse_reclaimed', function (p) { self.showToast('info', '余火已回收', '+' + p.souls + ' 余火已回到你手中。'); });
    g.on('quenched', function (p) { self.showToast('info', '淬火强化', '淬火等级提升至 Lv.' + p.level + '，最大生命与伤害提高。'); });
    g.on('death', function (p) { self.onDeath(p); });
    g.on('rest', function () { self.showToast('info', '余火已记录', '状态回满，祭坛周期已重置，临时祝祷已清除，进度已保存。'); });
    g.on('blessing_granted', function () { if (self.overlay === 'bonfire') self.populateBonfire(self._bonfireIndex); });
    g.on('chapter_start', function (p) {
      self._bossChunkInit = false;
      var ch = p && p.chapter;
      if (ch) self.showZoneBanner({ name: ch.name, subtitle: ch.subtitle || '', theme: ch.theme, id: ch.id });
      if (!self.save.progress.tutorialSeen && self.mode === 'playing' && !self.overlay) self.openOverlay('tutorial', { first: true });
    });
    g.on('wave_spawn', function (p) { if (p && p.index > 0) self.showAnnounce('第 ' + (p.index + 1) + ' 波', '', 900); });
    g.on('chapter_clear', function (p) { self.showChapterClear(p); });
    g.on('midboss_defeated', function (p) {
      var ch = AV.Chapters ? AV.Chapters.get(p.chapterId) : null;
      self.showAnnounce((ch ? ch.name + ' · ' : '') + '强敌已陨落', 'is-warn', 1500);
    });
    g.on('midboss_half', function (p) { if (p && p.notice) self.showAnnounce(p.notice, 'is-warn', 1200); });
    g.on('cold_wave', function () { self.showAnnounce('寒潮来袭 · 靠近火盆可免疫', 'is-warn', 1100); });
    g.on('combo_burst', function (p) {
      self.showAnnounce('不熄之怒 · 连击 ' + p.count, 'is-hot', 1300);
      if (self.el.combo) self.el.combo.classList.add('is-burst');
      self._cutin('不熄之怒', true);
    });
    g.on('combo_burst_end', function () { if (self.el.combo) self.el.combo.classList.remove('is-burst'); });
    g.on('cutin', function (p) { self._cutin(p && p.text ? p.text : '处决', p && p.style === 'gold'); });
    g.on('skill_chain', function () { self.showAnnounce('余火连携 · 伤害 +8%', 'is-warn', 800); self._cutin('连携', false); });
    g.on('aegis_start', function (p) { self.showAnnounce('余火壁垒 · 吸收 ' + p.absorbs, '', 900); });
    g.on('aegis_end', function () { self.showAnnounce('余火壁垒碎裂', '', 700); });
    g.on('novice_complete', function () {});
  };

  App.prototype._cutin = function (text, gold) {
    if (!this.el.cutin) return;
    this.el['cutin-text'].textContent = text || '';
    this.el.cutin.className = 'cutin' + (gold ? ' is-gold' : '');
    var self = this;
    if (this._cutinTimer) clearTimeout(this._cutinTimer);
    this._cutinTimer = setTimeout(function () { self.el.cutin.classList.add('is-hidden'); }, 900);
  };

  /* ======================================================================
   * v1.2 余火营地 / 章节选择 / 签到试炼 / 成长
   * ====================================================================== */
  App.prototype._campUnlocked = function (chapterId) {
    var order = AV.CONFIG.chapterOrder || [];
    var idx = order.indexOf(chapterId);
    if (idx <= 0) return true;
    var p = this.save.progress;
    var prev = p.chapters && p.chapters[order[idx - 1]];
    return !!(prev && prev.cleared);
  };

  App.prototype.startChapter = function (chapterId, opts) {
    opts = opts || {};
    if (!AV.Chapters || !AV.Chapters.get(chapterId)) return false;
    if (!this._campUnlocked(chapterId)) { this.showToast('warn', '章节未解锁', '通关前一章后解锁。'); return false; }
    this.audio.unlock();
    this.audio.sfx('ui');
    if (this.overlay === 'camp') this._markCampSeen(this._campTab);
    this.hideAllPanels();
    this.overlay = null;
    this.scene = 'game';
    this.mode = 'playing';
    this.el['screen-title'].classList.add('is-hidden');
    this.el.hud.classList.remove('is-hidden');
    this._resetHudCache();
    this.game.loadChapter(chapterId, opts);
    this.input.releaseAll();
    this.setMode('playing');
    if (!this.save.progress.tutorialSeen && !opts.trial) this.openOverlay('tutorial', { first: true });
    return true;
  };

  App.prototype.renderCamp = function (tab) {
    if (!this.save || !this.save.progress) return;
    this._campTab = tab || 'chapters';
    var p = this.save.progress;
    var tabs = this.el['camp-tabs'].querySelectorAll('[data-camp-tab]');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-camp-tab') === this._campTab;
      tabs[i].classList.toggle('is-active', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    this._refreshCampBadges();
    // 资源栏
    var mats = AV.CONFIG.materials || {};
    var resHtml = '<span class="camp-res"><i style="background:#ff8a3d">烬</i><span class="camp-res-label">余火</span> <b>' + (p.souls || 0) + '</b></span>';
    for (var mid in mats) {
      if (!Object.prototype.hasOwnProperty.call(mats, mid)) continue;
      resHtml += '<span class="camp-res"><i style="background:' + mats[mid].color + '">' + esc(mats[mid].icon) + '</i><span class="camp-res-label">' + esc(mats[mid].name) + '</span> <b>' + ((p.materials && p.materials[mid]) || 0) + '</b></span>';
    }
    this.el['camp-resources'].innerHTML = resHtml;
    var html = '';
    if (this._campTab === 'chapters') html = this._campJourneyHtml();
    else if (this._campTab === 'weapons') html = this._campWeaponsHtml();
    else if (this._campTab === 'skills') html = this._campSkillsHtml();
    else if (this._campTab === 'appearance') html = this._campLooksHtml();
    else if (this._campTab === 'activity') html = this._campEventsHtml();
    else if (this._campTab === 'codex') html = this._campCodexHtml();
    this.el['camp-body'].innerHTML = html;
    this.el['camp-actionbar'].innerHTML = this._campActionbarHtml();
  };

  /* BUG-V12-12：红点按「当前可行动状态 key」与已读 key 比较；访问页签/关闭营地/执行操作后写入 save.ui.campSeen 持久化 */
  App.prototype._campBadgeKeys = function () {
    var p = this.save.progress;
    var now = this.clock();
    var si = AV.Activities.signInStatus(p, now);
    var tr = AV.Activities.trialStatus(p, now);
    var weapons = AV.Progression.listWeapons(p);
    var skills = AV.Progression.listSkills(p);
    var looks = AV.Progression.listSkins(p).concat(AV.Progression.listFxSkins(p));
    var order = AV.CONFIG.chapterOrder || [];
    var chStates = [];
    var openChapter = false;
    for (var i = 0; i < order.length; i++) {
      var rec = (p.chapters && p.chapters[order[i]]) || {};
      var unlocked = this._campUnlocked(order[i]);
      if (unlocked && !rec.cleared) openChapter = true;
      chStates.push(unlocked ? (rec.cleared ? 'c' : 'o') : 'l');
    }
    var keys = {};
    keys.chapters = openChapter ? ('ch:' + chStates.join('')) : '';
    var wUp = weapons.filter(function (w) { return w.owned && w.upgrade && w.upgrade.canUpgrade; }).length;
    var wOwned = weapons.filter(function (w) { return w.owned; }).length;
    var wNew = weapons.filter(function (w) { return w.owned && !w.equipped; }).length;
    keys.weapons = wUp > 0 ? ('w:' + wUp + ':' + wOwned + ':' + wNew) : '';
    var sUp = skills.filter(function (s) { return s.unlocked && AV.Progression.skillUpgradeInfo(p, s.id).canUpgrade; }).length;
    keys.skills = sUp > 0 ? ('s:' + sUp + ':' + skills.filter(function (s) { return s.unlocked; }).length) : '';
    var lNew = looks.filter(function (x) { return x.owned && !x.equipped; }).length;
    keys.appearance = lNew > 0 ? ('a:' + lNew + ':' + looks.filter(function (x) { return x.owned; }).length) : '';
    keys.activity = (si.canClaim || tr.remaining > 0) ? ('act:' + si.date + ':' + si.streak + ':' + (si.canClaim ? '1' : '0') + ':' + tr.remaining) : '';
    keys.codex = '';
    return keys;
  };

  App.prototype._campBadges = function () {
    var keys = this._campBadgeKeys();
    var seen = this._campSeen();
    var out = {};
    for (var k in keys) {
      if (!Object.prototype.hasOwnProperty.call(keys, k)) continue;
      out[k] = !!keys[k] && seen[k] !== keys[k];
    }
    return out;
  };

  App.prototype._campSeen = function () {
    if (!this.save) return {};
    if (!this.save.ui || typeof this.save.ui !== 'object') this.save.ui = { campSeen: {} };
    if (!this.save.ui.campSeen || typeof this.save.ui.campSeen !== 'object') this.save.ui.campSeen = {};
    return this.save.ui.campSeen;
  };

  App.prototype._markCampSeen = function (tab) {
    if (!tab || !this.save || !this.save.progress) return false;
    var keys = this._campBadgeKeys();
    var key = keys[tab];
    if (!key) return false;
    var seen = this._campSeen();
    if (seen[tab] === key) return false;
    seen[tab] = key;
    this._refreshCampBadges();
    this.saveProgress('camp_seen');
    return true;
  };

  App.prototype._refreshCampBadges = function () {
    if (!this.el || !this.el['camp-tabs'] || !this.save || !this.save.progress) return;
    var badges = this._campBadges();
    var any = false;
    var tabs = this.el['camp-tabs'].querySelectorAll('[data-camp-tab]');
    for (var i = 0; i < tabs.length; i++) {
      var key = tabs[i].getAttribute('data-camp-tab');
      var dot = tabs[i].querySelector('.red-dot');
      var show = !!badges[key];
      if (show) any = true;
      if (dot) {
        dot.classList.toggle('is-hidden', !show);
        dot.setAttribute('data-show', show ? '1' : '0');
      }
      var baseAria = tabs[i].getAttribute('data-base-aria');
      if (!baseAria) { baseAria = tabs[i].textContent.trim(); tabs[i].setAttribute('data-base-aria', baseAria); }
      tabs[i].setAttribute('aria-label', baseAria + (show ? '（有新内容）' : ''));
    }
    // 标题/HUD/暂停菜单营地入口红点：任一新内容未读即显示
    var entries = ['btn-title-camp', 'btn-camp-hud', 'btn-pause-camp'];
    for (var e = 0; e < entries.length; e++) {
      var btn = this.el[entries[e]];
      if (!btn) continue;
      var edot = btn.querySelector('.red-dot');
      if (edot) {
        edot.classList.toggle('is-hidden', !any);
        edot.setAttribute('data-show', any ? '1' : '0');
      }
      var bbase = btn.getAttribute('data-base-aria');
      if (!bbase) { bbase = btn.getAttribute('aria-label') || btn.textContent.replace(/（有新内容）$/, '').trim(); btn.setAttribute('data-base-aria', bbase); }
      btn.setAttribute('aria-label', bbase + (any ? '（有新内容）' : ''));
    }
  };

  App.prototype._campActionbarHtml = function () {
    var p = this.save.progress;
    var html = '';
    if (this._campTab === 'chapters') {
      var order = AV.CONFIG.chapterOrder || [];
      if (!this._campSelectedChapter || order.indexOf(this._campSelectedChapter) < 0 || !this._campUnlocked(this._campSelectedChapter)) {
        this._campSelectedChapter = null;
        var active = p.activeChapter;
        if (active && order.indexOf(active) >= 0 && this._campUnlocked(active)) this._campSelectedChapter = active;
        if (!this._campSelectedChapter) {
          for (var i = 0; i < order.length; i++) { if (this._campUnlocked(order[i])) { this._campSelectedChapter = order[i]; break; } }
        }
        if (!this._campSelectedChapter) this._campSelectedChapter = order[0] || 'ch1';
      }
      var sel = this._campSelectedChapter;
      var ch = AV.Chapters.get(sel);
      var rec = (p.chapters && p.chapters[sel]) || {};
      var unlocked = this._campUnlocked(sel);
      var idx = order.indexOf(sel);
      var next = order[idx + 1];
      html += '<span class="camp-action-note">已选：<b>' + esc(ch ? ch.name : sel) + '</b> · ' + (rec.cleared ? ('最高评级 ' + esc(rec.bestRank || 'B')) : (unlocked ? '可挑战' : '未解锁')) + '</span>';
      if (unlocked) {
        html += '<button class="btn btn-primary" type="button" data-camp-action="start-chapter" data-chapter="' + sel + '"><span class="btn-main">' + (rec.cleared ? '重玩本章' : '进入章节') + '</span></button>';
        if (rec.cleared && next) html += '<button class="btn btn-ghost" type="button" data-camp-action="start-chapter" data-chapter="' + next + '"><span class="btn-main">前往下一章</span></button>';
      } else {
        html += '<button class="btn btn-primary" type="button" disabled><span class="btn-main">通关第 ' + idx + ' 章解锁</span></button>';
      }
      return html;
    }
    if (this._campTab === 'weapons') {
      var ws = AV.Progression.listWeapons(p);
      var eq = ws.filter(function (w) { return w.equipped; })[0] || ws.filter(function (w) { return w.owned; })[0];
      if (!eq) return '<span class="camp-action-note">暂无可升级武器</span>';
      var up = eq.upgrade || {};
      var costText = '';
      if (up.cost) {
        var matNames = AV.CONFIG.materials || {};
        var parts = [];
        if (up.cost.souls) parts.push('余火 ' + up.cost.souls);
        for (var k in up.cost) {
          if (!Object.prototype.hasOwnProperty.call(up.cost, k) || k === 'souls') continue;
          parts.push(((matNames[k] && matNames[k].name) || k) + ' ' + up.cost[k]);
        }
        costText = parts.join(' · ');
      }
      html += '<span class="camp-action-note">当前武器：<b>' + esc(eq.name) + '</b> Lv.' + eq.level + (up.maxed ? ' · 已满级' : (costText ? ' · 下一级 ' + esc(costText) : '')) + '</span>';
      html += up.maxed
        ? '<button class="btn btn-primary" type="button" disabled><span class="btn-main">已满级 Lv.5</span></button>'
        : '<button class="btn btn-primary" type="button" data-camp-action="upgrade-weapon" data-id="' + eq.id + '"' + (up.canUpgrade ? '' : ' disabled') + '><span class="btn-main">升级 ' + esc(eq.name) + ' Lv.' + (up.nextLevel || '') + '</span></button>';
      return html;
    }
    if (this._campTab === 'skills') {
      var sks = AV.Progression.listSkills(p);
      var pick = null;
      for (var si = 0; si < sks.length; si++) {
        if (!sks[si].unlocked) continue;
        if (AV.Progression.skillUpgradeInfo(p, sks[si].id).canUpgrade) { pick = sks[si]; break; }
        if (!pick) pick = sks[si];
      }
      if (!pick) return '<span class="camp-action-note">暂无可升级战技</span>';
      var sup = AV.Progression.skillUpgradeInfo(p, pick.id);
      html += '<span class="camp-action-note">可升级：<b>' + esc(pick.name) + '</b> Lv.' + AV.Progression.getSkillLevel(p, pick.id) + (sup.maxed ? ' · 已满级' : '') + '</span>';
      html += sup.maxed
        ? '<button class="btn btn-primary" type="button" disabled><span class="btn-main">已满级 Lv.5</span></button>'
        : '<button class="btn btn-primary" type="button" data-camp-action="upgrade-skill" data-id="' + pick.id + '"' + (sup.canUpgrade ? '' : ' disabled') + '><span class="btn-main">升级 ' + esc(pick.name) + ' Lv.' + (sup.nextLevel || '') + '</span></button>';
      return html;
    }
    if (this._campTab === 'appearance') {
      return '<span class="camp-action-note">皮肤与特效仅通过章节、成就、签到等游戏内玩法获取；无付费/广告解锁。</span><button class="btn btn-primary" type="button" data-camp-tab-jump="activity"><span class="btn-main">前往签到与活动</span></button>';
    }
    if (this._campTab === 'activity') {
      var now = this.clock();
      var si2 = AV.Activities.signInStatus(p, now);
      var tr2 = AV.Activities.trialStatus(p, now);
      html += '<span class="camp-action-note">' + (si2.broken ? '连续签到已中断' : ('连续签到 ' + si2.streak + ' 天')) + ' · 今日试炼剩余 ' + tr2.remaining + '/' + tr2.max + '</span>';
      if (si2.canClaim) html += '<button class="btn btn-primary" type="button" data-camp-action="signin-claim"><span class="btn-main">领取第 ' + si2.day + ' 天奖励</span></button>';
      else html += '<button class="btn btn-primary" type="button" disabled><span class="btn-main">今日已签到</span></button>';
      if (si2.broken) html += '<button class="btn btn-ghost" type="button" data-camp-action="signin-makeup"' + (si2.makeupAvailable ? '' : ' disabled') + '><span class="btn-main">补签（余火 ' + (AV.CONFIG.activities.signIn.makeupCostSouls || 200) + '）</span></button>';
      else if (tr2.canEnter) html += '<button class="btn btn-ghost" type="button" data-camp-action="trial-start"><span class="btn-main">进入试炼</span></button>';
      return html;
    }
    if (this._campTab === 'codex') {
      return '<span class="camp-action-note">成就、碑文与挑战记录</span><button class="btn btn-primary" type="button" data-camp-action="open-codex"><span class="btn-main">打开余火殿堂</span></button>';
    }
    return html;
  };

  App.prototype._campJourneyHtml = function () {
    var p = this.save.progress;
    var order = AV.CONFIG.chapterOrder || [];
    var self = this;
    if (!this._campSelectedChapter || order.indexOf(this._campSelectedChapter) < 0 || !this._campUnlocked(this._campSelectedChapter)) {
      this._campSelectedChapter = null;
      var active = p.activeChapter;
      if (active && order.indexOf(active) >= 0 && this._campUnlocked(active)) this._campSelectedChapter = active;
      if (!this._campSelectedChapter) {
        for (var oi = 0; oi < order.length; oi++) { if (this._campUnlocked(order[oi])) { this._campSelectedChapter = order[oi]; break; } }
      }
    }
    var html = '<div class="camp-grid camp-journey">';
    for (var i = 0; i < order.length; i++) {
      var ch = AV.Chapters.get(order[i]);
      if (!ch) continue;
      var rec = (p.chapters && p.chapters[ch.id]) || {};
      var unlocked = this._campUnlocked(ch.id);
      var stateKey = rec.cleared ? 'cleared' : (unlocked ? 'open' : 'locked');
      var selected = ch.id === this._campSelectedChapter;
      var rank = rec.bestRank || '';
      var rankCount = rank === 'S' ? 3 : (rank === 'A' ? 2 : (rank === 'B' ? 1 : 0));
      var flames = '';
      for (var rf = 0; rf < 3; rf++) flames += '<i class="' + (rf < rankCount ? 'on' : '') + '"></i>';
      var state = rec.cleared ? ('已通关 · 最高 ' + (rec.bestRank || 'B')) : (unlocked ? '可挑战' : '未解锁');
      var pal = ch.palette || {};
      var cardStyle = ' style="background:linear-gradient(135deg,' + (pal.sky2 || '#1c1428') + ' 0%,rgba(14,13,24,0.96) 72%,' + (pal.accent || '#ff8a3d') + ' 160%)"';
      html += '<div class="camp-card' + (unlocked ? '' : ' is-locked') + (selected ? ' is-selected' : '') + '" data-chapter="' + ch.id + '" data-state="' + stateKey + '" data-selected="' + (selected ? 'true' : 'false') + '" data-camp-action="select-chapter" role="button" tabindex="0"' + cardStyle + '>' +
        '<div class="camp-card-head"><span class="camp-card-icon" style="background:' + (pal.accent || '#ff8a3d') + '">' + (i + 1) + '</span>' +
        '<div><div class="camp-card-name">' + esc(ch.name) + '</div><div class="camp-card-sub">' + esc(ch.subtitle) + '</div></div></div>' +
        '<div class="camp-card-desc">' + esc(ch.desc) + '</div>' +
        '<div class="camp-meta"><span>状态 <b>' + esc(state) + '</b><span class="rank-flames" data-rank="' + esc(rank) + '" aria-label="' + (rank ? ('评级 ' + rank) : '未通关') + '">' + flames + '</span></span><span>推荐 武器 Lv' + ch.recPower.weapon + ' · 战技 Lv' + ch.recPower.skill + '</span>' +
        '<span>首通余火 ' + (ch.firstClear.souls || 0) + '</span></div>' +
        '<div class="camp-meta"><span>首通 <b>' + (rec.cleared ? '已领取' : '待领取') + '</b></span><span>' + esc(ch.firstClear.text || '') + '</span></div>' +
        '<div class="camp-card-actions">' +
        (unlocked
          ? '<button class="btn btn-primary" type="button" data-camp-action="start-chapter" data-chapter="' + ch.id + '"><span class="btn-main">' + (rec.cleared ? '重玩本章' : '进入章节') + '</span></button>'
          : '<button class="btn btn-ghost" type="button" disabled>通关第 ' + i + ' 章解锁</button>') +
        '</div></div>';
    }
    html += '</div>';
    html += '<p class="camp-note">点击章节卡片选中，底部操作栏可直接进入/重玩；每章 2 个祭坛；中 Boss/精英首杀永久。全部章节通关后可在祭坛开启新周目。推荐战力仅为参考，提前 1 级也能通关。</p>';
    void self;
    return html;
  };

  App.prototype._campWeaponsHtml = function () {
    var p = this.save.progress;
    var list = AV.Progression.listWeapons(p);
    var html = '<div class="camp-grid">';
    for (var i = 0; i < list.length; i++) {
      var w = list[i];
      var up = w.upgrade || {};
      var costText = '';
      if (up.cost) {
        var parts = [];
        var mats = AV.CONFIG.materials || {};
        if (up.cost.souls) parts.push('余火 ' + up.cost.souls);
        for (var k in up.cost) {
          if (!Object.prototype.hasOwnProperty.call(up.cost, k) || k === 'souls') continue;
          parts.push(((mats[k] && mats[k].name) || k) + ' ' + up.cost[k]);
        }
        costText = parts.join(' · ');
      }
      html += '<div class="camp-card' + (w.equipped ? ' is-equipped' : '') + (w.owned ? '' : ' is-locked') + '">' +
        '<div class="camp-card-head"><span class="camp-card-icon" style="background:' + w.color + '">' + esc(w.icon) + '</span>' +
        '<div><div class="camp-card-name">' + esc(w.name) + '</div><div class="camp-card-sub">' + (w.owned ? ('Lv.' + w.level + (w.equipped ? ' · 已装备' : '')) : '未解锁') + '</div></div></div>' +
        '<div class="camp-card-desc">' + esc(w.desc) + '</div>' +
        '<div class="camp-meta"><span>来源 <b>' + esc(w.unlock && w.unlock.short ? w.unlock.short : '') + '</b></span>' +
        (w.owned ? '<span>伤害 +<b>' + Math.round((AV.CONFIG.weaponLevels[w.level - 1] || {}).dmgMul * 100 || 0) + '%</b></span>' : '') + '</div>' +
        '<div class="camp-card-actions">' +
        (w.owned
          ? (w.equipped ? '<button class="btn btn-ghost" type="button" disabled>已装备</button>' : '<button class="btn btn-primary" type="button" data-camp-action="equip-weapon" data-id="' + w.id + '"><span class="btn-main">装备</span></button>') +
            (up.maxed ? '<button class="btn btn-ghost" type="button" disabled>已满级 Lv.5</button>' : '<button class="btn btn-ghost" type="button" data-camp-action="upgrade-weapon" data-id="' + w.id + '"' + (up.canUpgrade ? '' : ' disabled') + '><span class="btn-main">升级 Lv.' + (up.nextLevel || '') + '</span><span class="btn-sub">' + esc(costText) + '</span></button>')
          : '<button class="btn btn-ghost" type="button" disabled><span class="btn-main">未解锁</span><span class="btn-sub">' + esc(w.unlock && w.unlock.text ? w.unlock.text : '') + '</span></button>') +
        '</div></div>';
    }
    html += '</div><p class="camp-note">武器升级只消耗余火与章节材料；不提供付费/广告购买。战斗中途不可更换。</p>';
    return html;
  };

  App.prototype._campSkillsHtml = function () {
    var p = this.save.progress;
    var list = AV.Progression.listSkills(p);
    var html = '<div class="camp-grid">';
    for (var i = 0; i < list.length; i++) {
      var sk = list[i];
      var up = AV.Progression.skillUpgradeInfo(p, sk.id);
      var lv = AV.Progression.getSkillLevel(p, sk.id);
      var costText = '';
      if (up.cost) {
        var mats = AV.CONFIG.materials || {};
        var parts = [];
        if (up.cost.souls) parts.push('余火 ' + up.cost.souls);
        for (var k in up.cost) {
          if (!Object.prototype.hasOwnProperty.call(up.cost, k) || k === 'souls') continue;
          parts.push(((mats[k] && mats[k].name) || k) + ' ' + up.cost[k]);
        }
        costText = parts.join(' · ');
      }
      html += '<div class="camp-card' + (sk.unlocked ? '' : ' is-locked') + '">' +
        '<div class="camp-card-head"><span class="camp-card-icon" style="background:' + sk.color + '">' + esc(sk.icon) + '</span>' +
        '<div><div class="camp-card-name">' + esc(sk.name) + '</div><div class="camp-card-sub">' + (sk.unlocked ? ('Lv.' + lv + ' / 5') : '未觉醒') + '</div></div></div>' +
        '<div class="camp-card-desc">' + esc(sk.desc) + '</div>' +
        '<div class="camp-meta"><span>' + (sk.unlocked ? ('冷却 ' + AV.Progression.getSkillStats(sk.id, lv).cooldown + 's · 精力 ' + AV.Progression.getSkillStats(sk.id, lv).stamina) : ('解锁：' + (sk.unlock && sk.unlock.text ? sk.unlock.text : ''))) + '</span></div>' +
        '<div class="camp-card-actions">' +
        (sk.unlocked
          ? (up.maxed ? '<button class="btn btn-ghost" type="button" disabled>已满级 Lv.5</button>' : '<button class="btn btn-ghost" type="button" data-camp-action="upgrade-skill" data-id="' + sk.id + '"' + (up.canUpgrade ? '' : ' disabled') + '><span class="btn-main">升级 Lv.' + (up.nextLevel || '') + '</span><span class="btn-sub">' + esc(costText) + '</span></button>')
          : '<button class="btn btn-ghost" type="button" disabled>未觉醒</button>') +
        '</div></div>';
    }
    html += '</div><p class="camp-note">技能升级只提升表现，不改变解锁条件；Lv3/Lv5 有专属视觉进化。</p>';
    return html;
  };

  App.prototype._campLooksHtml = function () {
    var p = this.save.progress;
    var skins = AV.Progression.listSkins(p);
    var fxs = AV.Progression.listFxSkins(p);
    var sb = AV.Progression.computeSkinBonus(p);
    var html = '<h3 class="camp-section-title">角色皮肤</h3><div class="camp-grid">';
    for (var i = 0; i < skins.length; i++) {
      var sk = skins[i];
      html += '<div class="camp-card' + (sk.equipped ? ' is-equipped' : '') + (sk.owned ? '' : ' is-locked') + '">' +
        '<div class="camp-card-head"><span class="camp-card-icon" style="background:' + (sk.colors ? sk.colors.trim : '#ff8a3d') + '">衣</span>' +
        '<div><div class="camp-card-name">' + esc(sk.name) + '</div><div class="camp-card-sub">' + (sk.owned ? (sk.equipped ? '已装备' : '已拥有') : '未解锁') + '</div></div></div>' +
        '<div class="camp-meta"><span>来源 <b>' + esc(sk.unlock && sk.unlock.text ? sk.unlock.text : '') + '</b></span>' +
        (sk.bonus && Object.keys(sk.bonus).length ? '<span>收藏加成 <b>' + esc(Object.keys(sk.bonus).map(function (k) { return (k === 'maxHpPct' ? '生命' : (k === 'soulsGainPct' ? '余火' : (k === 'burnDmgPct' ? '灼烧' : '闪避'))) + ' +' + Math.round(sk.bonus[k] * 100) / 100 + (k === 'perfectDodgeRefund' ? '' : '%'); }).join(' · ')) + '</b></span>' : '') + '</div>' +
        '<div class="camp-card-actions">' + (sk.owned ? (sk.equipped ? '<button class="btn btn-ghost" type="button" disabled>已装备</button>' : '<button class="btn btn-primary" type="button" data-camp-action="equip-skin" data-id="' + sk.id + '"><span class="btn-main">装备</span></button>') : '<button class="btn btn-ghost" type="button" disabled>未拥有</button>') + '</div></div>';
    }
    html += '</div><h3 class="camp-section-title">战技特效</h3><div class="camp-grid">';
    for (var j = 0; j < fxs.length; j++) {
      var fx = fxs[j];
      html += '<div class="camp-card' + (fx.equipped ? ' is-equipped' : '') + (fx.owned ? '' : ' is-locked') + '">' +
        '<div class="camp-card-head"><span class="camp-card-icon" style="background:' + (fx.colors ? fx.colors.slash : '#ffd166') + '">焰</span>' +
        '<div><div class="camp-card-name">' + esc(fx.name) + '</div><div class="camp-card-sub">' + (fx.owned ? (fx.equipped ? '已装备' : '已拥有') : '未解锁') + '</div></div></div>' +
        '<div class="camp-meta"><span>来源 <b>' + esc(fx.unlock && fx.unlock.text ? fx.unlock.text : '') + '</b></span></div>' +
        '<div class="camp-card-actions">' + (fx.owned ? (fx.equipped ? '<button class="btn btn-ghost" type="button" disabled>已装备</button>' : '<button class="btn btn-primary" type="button" data-camp-action="equip-fx" data-id="' + fx.id + '"><span class="btn-main">装备</span></button>') : '<button class="btn btn-ghost" type="button" disabled>未拥有</button>') + '</div></div>';
    }
    html += '</div><p class="camp-note">收藏加成有上限（余火 +2% / 生命 +3% / 灼烧 +3% / 完美闪避返还 +1），当前：生命 +' + Math.round((sb.maxHpPct || 0) * 100) + '%、余火 +' + Math.round((sb.soulsGainPct || 0) * 100) + '%、灼烧 +' + Math.round((sb.burnDmgPct || 0) * 100) + '%、闪避 +' + (sb.perfectDodgeRefund || 0) + '。不拥有任何皮肤也可完整通关。</p>';
    return html;
  };

  App.prototype._campEventsHtml = function () {
    var p = this.save.progress;
    var now = this.clock();
    var si = AV.Activities.signInStatus(p, now);
    var tr = AV.Activities.trialStatus(p, now);
    var nov = AV.Activities.noviceStatus(p, AV.Progression.buildMetrics(p, { bossParryCount: this.game.bossParryCount }));
    var mats = AV.CONFIG.materials || {};
    var html = '<h3 class="camp-section-title">7 日连续签到（游戏内虚拟奖励 · 离线本地）</h3>';
    html += '<div class="camp-signin">';
    var rewards = AV.CONFIG.activities.signIn.rewards;
    for (var i = 0; i < rewards.length; i++) {
      var r = rewards[i];
      var claimed = si.claimed.indexOf(r.day) >= 0 && si.streak >= r.day;
      var today = si.day === r.day && !si.claimedToday;
      var desc = [];
      if (r.souls) desc.push('余火' + r.souls);
      for (var mk in mats) if (Object.prototype.hasOwnProperty.call(r, mk)) desc.push(mats[mk].name + r[mk]);
      if (r.skin) desc.push('限定皮肤');
      if (r.fxSkin) desc.push('限定特效');
      html += '<div class="camp-signin-day' + (claimed ? ' is-claimed' : '') + (today ? ' is-today' : '') + '"><b>第 ' + r.day + ' 天</b>' + esc(desc.join('<br>')) + '</div>';
    }
    html += '</div>';
    html += '<div class="camp-card-actions">' +
      '<button class="btn btn-primary" type="button" data-camp-action="signin-claim"' + (si.canClaim ? '' : ' disabled') + '><span class="btn-main">' + (si.claimedToday ? '今日已签到' : '领取第 ' + si.day + ' 天奖励') + '</span></button>' +
      (si.broken ? '<button class="btn btn-ghost" type="button" data-camp-action="signin-makeup"' + (si.makeupAvailable ? '' : ' disabled') + '><span class="btn-main">补签（余火 ' + (AV.CONFIG.activities.signIn.makeupCostSouls || 200) + '）</span>' +
        (si.makeupReason === 'no_souls' ? '<span class="btn-sub">余火不足，需要 200 余火</span>' : (si.makeupReason === 'week_used' ? '<span class="btn-sub">本周已补签，下周可再次补签</span>' : (si.makeupReason === 'window_expired' ? '<span class="btn-sub">已超过断签后 7 天补签期限</span>' : '<span class="btn-sub">每周 1 次 · 仅消耗游戏内余火</span>'))) + '</button>' : '') +
      '</div>';
    if (si.broken) html += '<p class="camp-note camp-signin-break">连续签到已中断，明日重新开始第 1 天；已获得的限定奖励会保留。' + (si.makeupExpired ? '断签已超过 7 天，无法补签，重新开始连续签到即可。' : '') + '</p>';
    html += '<p class="camp-note">连续签到第 3 天送限定特效「血月」、第 7 天送限定皮肤「血月誓约」；断签重置连续天数（已领取限定保留）；断签后 7 天内可补签，每自然周 1 次，仅消耗游戏内余火；已拥有对应限定时改为余火 ×80 + 技能结晶 ×4。</p>';

    html += '<h3 class="camp-section-title">每日余火试炼</h3><div class="camp-card"><div class="camp-meta"><span>今日词条</span></div><div class="camp-trial-mods">';
    for (var t = 0; t < tr.modifiers.length; t++) html += '<span class="camp-mod">' + esc(tr.modifiers[t].name) + '：' + esc(tr.modifiers[t].desc) + '</span>';
    html += '</div><div class="camp-meta"><span>剩余次数 <b>' + tr.remaining + ' / ' + tr.max + '</b></span><span>今日首通奖励 <b>' + esc(AV.Activities.trialRewardPreview(now).text) + '</b></span></div>' +
      '<div class="camp-card-actions"><button class="btn btn-primary" type="button" data-camp-action="trial-start"' + (tr.canEnter ? '' : ' disabled') + '><span class="btn-main">进入试炼</span><span class="btn-sub">每日 3 次 · 不看广告也可参与</span></button></div></div>';

    html += '<h3 class="camp-section-title">新手燃火计划（仅发放一次）</h3><div class="camp-grid">';
    for (var n = 0; n < nov.goals.length; n++) {
      var g = nov.goals[n];
      html += '<div class="camp-card' + (g.done ? '' : ' is-locked') + '"><div class="camp-card-name">' + esc(g.name) + '</div>' +
        '<div class="camp-card-desc">' + esc(g.desc) + '</div>' +
        '<div class="camp-meta"><span>进度 <b>' + Math.min(g.value, g.target) + ' / ' + g.target + '</b></span><span>' + (g.done ? '已领取' : '奖励 ' + esc(g.rewardText)) + '</span></div></div>';
    }
    html += '</div><p class="camp-note">全部奖励为游戏内虚拟资源，无付费/抽奖/实物；离线本地、不收集个人信息。</p>';
    return html;
  };

  App.prototype._campCodexHtml = function () {
    var p = this.save.progress;
    var ach = Object.keys(p.achievements || {}).length;
    var total = (AV.CONFIG.achievements || []).length;
    var quench = AV.Progression.quenchInfo(p);
    return '<div class="camp-grid">' +
      '<div class="camp-card"><div class="camp-card-name">余火殿堂</div><div class="camp-card-desc">成就、碑文、统计与挑战。</div>' +
      '<div class="camp-meta"><span>成就 <b>' + ach + ' / ' + total + '</b></span><span>碑文 <b>' + (p.lore || []).length + ' / 3</b></span></div>' +
      '<div class="camp-card-actions"><button class="btn btn-primary" type="button" data-camp-action="open-codex"><span class="btn-main">打开余火殿堂</span></button></div></div>' +
      '<div class="camp-card"><div class="camp-card-name">淬火强化</div><div class="camp-card-desc">消耗余火提升最大生命与伤害，规则与 v1.1 一致。</div>' +
      '<div class="camp-meta"><span>等级 <b>Lv.' + quench.level + ' / ' + quench.maxLevel + '</b></span><span>' + (quench.maxed ? '已满级' : '下一级 ' + quench.cost + ' 余火') + '</span></div>' +
      '<div class="camp-card-actions"><button class="btn btn-ghost" type="button" data-camp-action="open-bonfire"><span class="btn-main">前往祭坛淬火</span></button></div></div>' +
      '</div>';
  };

  App.prototype._onCampClick = function (e) {
    var btn = e && e.target && e.target.closest ? e.target.closest('[data-camp-action]') : null;
    if (!btn) return;
    var action = btn.getAttribute('data-camp-action');
    var id = btn.getAttribute('data-id');
    var p = this.save.progress;
    var res = null;
    if (action === 'select-chapter') { this._campSelectedChapter = btn.getAttribute('data-chapter'); this.renderCamp('chapters'); return; }
    if (action === 'start-chapter') { this.startChapter(btn.getAttribute('data-chapter')); return; }
    if (action === 'equip-weapon') res = AV.Progression.equipItem(p, 'weapon', id);
    else if (action === 'equip-skin') res = AV.Progression.equipItem(p, 'skin', id);
    else if (action === 'equip-fx') res = AV.Progression.equipItem(p, 'fx', id);
    else if (action === 'upgrade-weapon') res = AV.Progression.applyWeaponUpgrade(p, id);
    else if (action === 'upgrade-skill') res = AV.Progression.applySkillUpgrade(p, id);
    else if (action === 'signin-claim') res = AV.Activities.claimSignIn(p, this.clock());
    else if (action === 'signin-makeup') res = AV.Activities.makeupSignIn(p, this.clock());
    else if (action === 'trial-start') { this.startTrial(); return; }
    else if (action === 'open-codex') { this.openOverlay('codex'); return; }
    else if (action === 'open-bonfire') { this.showToast('info', '前往祭坛', '在章节中靠近祭坛按互动键即可淬火。'); return; }
    if (!res) return;
    if (!res.ok) {
      var reasonMap = { max: '已满级', souls: '余火不足', skill_shard: '技能结晶不足', ember_crystal: '熔火晶不足', shadow_dust: '幽影尘不足', frost_shard: '霜晶不足', locked: '未解锁', claimed: '今日已签到', not_broken: '当前未断签', week_used: '本周已补签', no_souls: '余火不足（需 200）', window_expired: '已超过断签后 7 天补签期限', limit: '今日试炼次数已用尽' };
      this.showToast('warn', '无法执行', reasonMap[res.reason] || '条件不足。');
      this.audio.sfx('deny');
      return;
    }
    this.audio.sfx('ui');
    if (action === 'signin-claim') this.showToast('info', '签到成功 · 第 ' + res.day + ' 天', res.text || '');
    else if (action === 'signin-makeup') this.showToast('info', '补签成功', res.text || '');
    else if (action === 'upgrade-weapon' || action === 'upgrade-skill') this.showToast('info', '升级完成', '已提升至 Lv.' + res.level);
    else if (action === 'equip-weapon' || action === 'equip-skin' || action === 'equip-fx') this.showToast('info', '已装备', '外观与数值立即生效。');
    this.game.bindSave(this.save);
    if (this.game._syncPlayerMods) this.game._syncPlayerMods(false);
    this.saveProgress('camp');
    this.renderCamp(this._campTab);
    this._markCampSeen(this._campTab);
  };

  App.prototype.startTrial = function () {
    var p = this.save.progress;
    var res = AV.Activities.beginTrial(p, this.clock());
    if (!res.ok) { this.showToast('warn', '无法进入试炼', '今日试炼次数已用尽。'); return; }
    if (this.overlay === 'camp') this._markCampSeen(this._campTab);
    this.saveProgress('trial_start');
    var mods = AV.Activities.trialModifierEffects(res.modifiers);
    this.hideAllPanels();
    this.overlay = null;
    this.scene = 'game';
    this.mode = 'playing';
    this.el['screen-title'].classList.add('is-hidden');
    this.el.hud.classList.remove('is-hidden');
    this._resetHudCache();
    this.game.loadChapter('ch1', { trial: true, trialMods: mods, checkpointIndex: 0 });
    this.input.releaseAll();
    this.setMode('playing');
    this.showToast('info', '余火试炼', res.modifiers.map(function (m) { return m.name; }).join(' · '), 3000);
  };

  App.prototype.showChapterClear = function (clear) {
    if (!clear) return;
    this.overlay = 'chapter_clear';
    this.mode = 'paused';
    this.hideAllPanels();
    this.el['panel-chapter-clear'].classList.remove('is-hidden');
    this.el['chapter-clear-kicker'].textContent = clear.trial ? 'TRIAL CLEAR' : 'CHAPTER CLEAR';
    this.el['chapter-clear-title'].textContent = clear.trial ? '余火试炼完成' : (clear.name + ' · 章节完成');
    this.el['chapter-clear-rank'].textContent = clear.rank;
    this.el['chapter-clear-rank'].className = 'chapter-rank rank-' + clear.rank;
    this.el['chapter-clear-rank-label'].textContent = clear.trial ? '试炼评级' : '章节评级';
    this.el['chapter-clear-stats'].innerHTML =
      '<div><span>用时</span><b>' + fmtTime(clear.elapsed) + '</b></div>' +
      '<div><span>死亡</span><b>' + clear.deaths + '</b></div>' +
      '<div><span>受击</span><b>' + clear.hits + '</b></div>';
    var mats = AV.CONFIG.materials || {};
    var parts = [];
    if (clear.rewards && clear.rewards.souls) parts.push('余火 ×' + clear.rewards.souls);
    if (clear.rewards && clear.rewards.materials) {
      for (var k in clear.rewards.materials) if (Object.prototype.hasOwnProperty.call(clear.rewards.materials, k)) parts.push(((mats[k] && mats[k].name) || k) + ' ×' + clear.rewards.materials[k]);
    }
    var ch = clear.chapterId && AV.Chapters ? AV.Chapters.get(clear.chapterId) : null;
    if (clear.first && ch && ch.firstClear && ch.firstClear.text) parts.push(ch.firstClear.text);
    this.el['chapter-clear-rewards'].innerHTML = parts.length ? ('<b>' + (clear.first ? '首通奖励：' : '通关奖励：') + '</b>' + esc(parts.join(' · '))) : '';
    this.el['chapter-clear-next'].textContent = clear.allCleared ? '全部章节已通关：可回营地开启新周目，或挑战章节评级。' : (clear.nextChapter ? ('下一章「' + (AV.Chapters.get(clear.nextChapter).name) + '」已解锁。') : '可回营地重玩本章或挑战更高评级。');
    this.el['btn-chapter-next'].classList.toggle('is-hidden', !clear.nextChapter && !clear.allCleared);
    this.el['btn-chapter-next'].querySelector('.btn-main').textContent = clear.nextChapter ? '前往下一章' : '返回营地';
    this.game.paused = true;
    this.input.releaseAll();
    this.syncChrome();
  };

  App.prototype.onChapterNext = function () {
    var clear = this.game.pendingChapterClear;
    this.hideAllPanels();
    this.overlay = null;
    this.mode = 'playing';
    this.game.paused = false;
    if (clear && clear.nextChapter) {
      this.game.loadChapter(clear.nextChapter, { checkpointIndex: 0 });
      this.setMode('playing');
      this.showZoneBanner(AV.Chapters.get(clear.nextChapter));
    } else {
      this.onChapterCamp();
    }
  };
  App.prototype.onChapterRetry = function () {
    var clear = this.game.pendingChapterClear;
    var id = (clear && clear.chapterId) || this.game.chapterId;
    this.hideAllPanels();
    this.overlay = null;
    this.mode = 'playing';
    this.game.paused = false;
    this.game.loadChapter(id, { checkpointIndex: 0 });
    this.setMode('playing');
  };
  App.prototype.onChapterCamp = function () {
    var clear = this.game.pendingChapterClear;
    var id = (clear && clear.trial) ? (this.save.progress.activeChapter || 'ch1') : ((clear && clear.chapterId) || this.game.chapterId);
    this.game.pendingChapterClear = null;
    this.hideAllPanels();
    this.overlay = null;
    this.mode = 'playing';
    this.game.paused = false;
    this.game.loadChapter(id, { checkpointIndex: 0 });
    this.setMode('playing');
    this.openOverlay('camp', { tab: 'chapters' });
  };

  App.prototype.showAnnounce = function (text, cls, ms) {
    var el = this.el.announce;
    el.textContent = text;
    el.className = 'announce ' + (cls || '');
    // 重新触发动画
    void el.offsetWidth;
    if (this._announceTimer) clearTimeout(this._announceTimer);
    this._announceTimer = setTimeout(function () { el.classList.add('is-hidden'); }, ms || 1000);
  };

  App.prototype.showZoneBanner = function (zone) {
    if (!zone || this.scene !== 'game') return;
    var self = this;
    var el = this.el['zone-banner'];
    this.el['zone-banner-name'].textContent = zone.name;
    this.el['zone-banner-sub'].textContent = zone.subtitle || '';
    el.classList.remove('is-hidden', 'leaving');
    void el.offsetWidth;
    for (var i = 0; i < this._zoneTimers.length; i++) clearTimeout(this._zoneTimers[i]);
    this._zoneTimers = [];
    this._zoneTimers.push(setTimeout(function () { el.classList.add('leaving'); }, 1700));
    this._zoneTimers.push(setTimeout(function () { el.classList.add('is-hidden'); el.classList.remove('leaving'); }, 2200));
  };

  App.prototype.updateInteractPrompt = function () {
    var t = this.game ? this.game.interactTarget : null;
    var show = !!(this.scene === 'game' && this.mode === 'playing' && !this.overlay && t);
    this.el['interact-wrap'].classList.toggle('is-hidden', !show);
    if (t) {
      this.el['interact-label'].textContent = t.label || '交互';
      this.el['interact-sub'].textContent = t.sub || (t.type === 'bonfire' ? '余火祭坛' : '余火碑文');
    }
  };

  App.prototype.handleInteract = function () {
    if (this.scene !== 'game' || this.mode !== 'playing' || this.overlay) return;
    var info = this.game.interact();
    if (!info) return;
    this.audio.sfx('ui');
    if (info.type === 'bonfire') {
      this.openOverlay('bonfire', { index: info.index });
    } else if (info.type === 'lore') {
      this.game.collectLore(info.id);
      this.openOverlay('lore', { id: info.id });
    }
  };

  /* ======================================================================
   * 死亡结算 / 广告复活 / 余火重燃 / 祭坛祝祷流程
   * ====================================================================== */
  App.prototype.onDeath = function (payload) {
    if (this.scene !== 'game') return;
    this.overlay = null;
    this.hideAllPanels();
    this.deathArmed = false;
    this.adBusy = false;
    this._deathMsg = '';
    this._deathOfferRevKey = null;
    this._deathOfferDropKey = null;
    this.mode = 'dead';
    this.game.paused = true;
    this.input.releaseAll();
    this.stopCooldownTicker();
    if (this._deathArmTimer) clearTimeout(this._deathArmTimer);
    var pd = this.game.pendingDeath;
    try { this.fsm.reset(); } catch (e0) { /* ignore */ }
    try { this.fsm.die(pd || {}); } catch (e) { /* 状态机自恢复 */ }
    var screen = this.el['screen-death'];
    screen.dataset.refire = (pd && pd.rekindle) ? 'true' : 'false';
    screen.dataset.adState = 'arming';
    screen.classList.remove('is-hidden');
    screen.classList.remove('screen-fade');
    void screen.offsetWidth;
    screen.classList.add('screen-fade');
    this.el['death-message'].classList.add('is-hidden');
    this.el['death-message'].textContent = '';
    this.el['death-actions'].classList.add('is-arming');
    this.updateDeathScreen(true);
    this.syncChrome();
    var self = this;
    var armMs = this.cfg.ads.armDelayMs || 450;
    this._deathArmAt = this.clock() + armMs;
    this._deathArmTimer = setTimeout(function () {
      self._deathArmTimer = null;
      if (self.mode === 'dead' && !self.adBusy) {
        self.deathArmed = true;
        self.el['death-actions'].classList.remove('is-arming');
        self.el['screen-death'].dataset.adState = 'armed';
        self.updateDeathScreen(false);
      }
    }, armMs);
    this.startCooldownTicker();
  };

  App.prototype.hideDeath = function () {
    this.el['screen-death'].classList.add('is-hidden');
    this.el['death-actions'].classList.remove('is-arming');
    if (this._deathArmTimer) { clearTimeout(this._deathArmTimer); this._deathArmTimer = null; }
  };

  App.prototype.setDeathMessage = function (text, show) {
    var el = this.el['death-message'];
    if (show && text) {
      el.textContent = text;
      el.classList.remove('is-hidden');
      this._deathMsg = text;
    } else {
      el.textContent = '';
      el.classList.add('is-hidden');
      this._deathMsg = '';
    }
  };

  App.prototype.setBlessingMessage = function (text) {
    var reasonEl = this.el['blessing-reason'];
    var btn = this.el['btn-altar-blessing'];
    if (reasonEl) reasonEl.textContent = text || '';
    if (btn) btn.classList.toggle('has-reason', !!text);
    if (text) this.showToast('warn', '焚香祝祷', text, 3200);
  };

  App.prototype._deathFootText = function (adsVisible) {
    if (adsVisible === false) {
      return '不看广告不会受到额外惩罚，可免费回祭坛继续 · 余火留在倒下处，可再次前往回收。';
    }
    var l = this.cfg.ads.limits;
    var bossTotal = l.perBoss + (this.cfg.ads.rekindle && this.cfg.ads.rekindle.perBossExtra !== undefined ? this.cfg.ads.rekindle.perBossExtra : 1);
    return '完整观看激励视频后发放奖励，广告时长以平台为准 · 不看广告不会受到额外惩罚，可免费回祭坛继续 · 每局复活上限 ' +
      l.perRun + ' 次（Boss 战常规 ' + l.perBoss + ' 次 + 重燃 ' + (bossTotal - l.perBoss) + ' 次）· 守护余火 ' + l.perRunDropProtect + ' 次';
  };

  App.prototype.updateDeathScreen = function (trackOffer) {
    var pd = this.game.pendingDeath;
    if (!pd) return;
    var ads = this.save.ads;
    var screen = this.el['screen-death'];
    var rekindle = !!pd.rekindle;
    screen.dataset.refire = rekindle ? 'true' : 'false';
    if (!this.adBusy) screen.dataset.adState = this.deathArmed ? 'armed' : 'arming';
    this.el['death-souls'].textContent = pd.carriedSouls + ' 余火';
    this.el['death-place'].textContent = (pd.zone || '灰烬回廊') + (pd.bossActive ? ' · Boss 战' : '');
    this.el['death-revives'].textContent = (ads.runRevives || 0) + ' / ' + this.cfg.ads.limits.perRun;
    if (rekindle) {
      this.el['death-sub'].classList.add('is-hidden');
      this.el['death-sub'].textContent = '';
    } else {
      this.el['death-sub'].classList.remove('is-hidden');
      this.el['death-sub'].textContent = '余火从指缝滑落，散在倒下的地方。';
    }
    var banner = this.el['death-refire-banner'];
    banner.classList.toggle('is-hidden', !rekindle);
    if (rekindle) this.el['death-refire-text'].textContent = '第 ' + (pd.deathCount || ads.deathsThisJourney || 3) + ' 次倒下 · 余火不灭';

    var armed = this.deathArmed && !this.adBusy;
    // ---- revive ----
    var rev = this.getAdStatus('revive');
    var reviveBtn = this.el['btn-revive'];
    var reviveVisible = !rev.hidden;
    reviveBtn.classList.toggle('is-hidden', !reviveVisible);
    reviveBtn.classList.toggle('is-refire', rekindle);
    reviveBtn.classList.toggle('has-reason', !!(armed && !rev.ok && reviveVisible));
    var revCan = !!rev.ok && armed;
    reviveBtn.disabled = !revCan;
    reviveBtn.setAttribute('aria-disabled', revCan ? 'false' : 'true');
    var placement = this.cfg.ads.placements.revive;
    var mainTxt = rekindle ? (placement.rekindleLabel || '观看激励视频 · 余火重燃（原地复活）') : (placement.label || '观看激励视频 · 原地复活');
    this.el['revive-main'].textContent = mainTxt;
    this.el['revive-desc'].textContent = rekindle ? (placement.rekindleDesc || '') : (placement.desc || '');
    reviveBtn.setAttribute('aria-label', mainTxt + '（激励视频广告）');
    var revReason = (armed && !rev.ok && reviveVisible) ? (rev.message || this.cfg.ads.labels.unavailable) : '';
    if (!armed && reviveVisible) reviveBtn.setAttribute('data-reason', 'arming');
    else reviveBtn.setAttribute('data-reason', rev.ok ? '' : (rev.reason || ''));
    this.el['revive-reason'].textContent = revReason;

    // ---- drop protect ----
    var dropBtn = this.el['btn-drop-protect'];
    var showDrop = pd.carriedSouls > 0;
    var drop = showDrop ? this.getAdStatus('drop_protect') : { ok: false, hidden: true, reason: 'no_souls', message: '' };
    var dropVisible = showDrop && !drop.hidden;
    dropBtn.classList.toggle('is-hidden', !dropVisible);
    var dropCan = !!drop.ok && armed;
    dropBtn.disabled = !dropCan;
    dropBtn.setAttribute('aria-disabled', dropCan ? 'false' : 'true');
    this.el['drop-desc'].textContent = '完整观看后：本次携带的 ' + pd.carriedSouls + ' 余火全额返还且不产生余火堆，回到最近祭坛并回满状态（每局最多 ' + this.cfg.ads.limits.perRunDropProtect + ' 次）。广告时长以平台为准。';
    var dropReason = (armed && !drop.ok && dropVisible) ? (drop.message || this.cfg.ads.labels.unavailable) : '';
    dropBtn.classList.toggle('has-reason', !!dropReason);
    dropBtn.setAttribute('data-reason', drop.ok ? '' : (drop.reason || ''));
    this.el['drop-reason'].textContent = dropReason;

    // ---- give up 始终可用 ----
    this.el['btn-give-up'].disabled = false;
    this.el['btn-give-up'].classList.remove('is-hidden');
    this.el['death-foot'].textContent = this._deathFootText(!reviveVisible && !dropVisible ? false : true);
    var animating = !armed;
    this.el['death-actions'].classList.toggle('is-arming', animating);

    // 展示埋点：仅真实展示/资格状态变化时记一次；500ms ticker（trackOffer=false）不重复上报
    if (trackOffer) {
      var revKey = (ads.deathsThisJourney || 0) + '|' + (rev.hidden ? 'hidden' : (rev.ok ? 'ready' : (rev.reason || 'ineligible'))) + '|rk' + (rekindle ? '1' : '0');
      if (this._deathOfferRevKey !== revKey) {
        this._deathOfferRevKey = revKey;
        if (!rev.hidden) {
          this.analytics.track('ad_offer_show', {
            placement: 'revive', eligible: !!rev.ok, reason: rev.ok ? null : (rev.reason || null),
            bossActive: !!pd.bossActive, carriedSouls: pd.carriedSouls, rekindle: rekindle
          });
        }
      }
      if (showDrop) {
        var dropKey = (ads.deathsThisJourney || 0) + '|' + (drop.hidden ? 'hidden' : (drop.ok ? 'ready' : (drop.reason || 'ineligible')));
        if (this._deathOfferDropKey !== dropKey) {
          this._deathOfferDropKey = dropKey;
          if (!drop.hidden) {
            this.analytics.track('ad_offer_show', {
              placement: 'drop_protect', eligible: !!drop.ok, reason: drop.ok ? null : (drop.reason || null),
              bossActive: !!pd.bossActive, carriedSouls: pd.carriedSouls
            });
          }
        }
      }
    }
  };

  App.prototype.startCooldownTicker = function () {
    var self = this;
    this.stopCooldownTicker();
    this._cooldownTimer = setInterval(function () {
      if (self.adBusy) return;
      if (self.scene === 'game' && self.mode === 'dead') self.updateDeathScreen(false);
      else if (self.mode === 'paused' && self.overlay === 'bonfire') self.populateBonfire(self._bonfireIndex);
      else if (self.mode !== 'dead' && self.overlay !== 'bonfire') self.stopCooldownTicker();
    }, 500);
  };

  App.prototype.stopCooldownTicker = function () {
    if (this._cooldownTimer) { clearInterval(this._cooldownTimer); this._cooldownTimer = null; }
  };

  App.prototype._bonfireArmed = function () {
    return this.clock() >= (this._bonfireArmAt || 0);
  };

  App.prototype.requestRewarded = function (placement) {
    if (this.adBusy) return;
    if (placement !== 'revive' && placement !== 'drop_protect' && placement !== 'altar_blessing') return;
    var isAltar = placement === 'altar_blessing';
    if (isAltar) {
      if (!(this.mode === 'paused' && this.overlay === 'bonfire')) return;
      if (!this._bonfireArmed()) return;
    } else {
      if (this.mode !== 'dead' || !this.deathArmed) return;
    }
    var status = this.getAdStatus(placement);
    if (!status.ok) {
      var msg = status.message || this.cfg.ads.labels.unavailable;
      if (isAltar) { this.setBlessingMessage(msg); this.populateBonfire(this._bonfireIndex); }
      else { this.setDeathMessage(msg, true); }
      return;
    }
    var svc = this.adService;
    if (!svc) {
      if (isAltar) this.setBlessingMessage(this.cfg.ads.labels.unavailable);
      else this.setDeathMessage(this.cfg.ads.labels.unavailable, true);
      return;
    }
    this.audio.sfx('ui');
    this.analytics.track('ad_click', {
      placement: placement,
      bossActive: isAltar ? false : !!(this.game.pendingDeath && this.game.pendingDeath.bossActive)
    });
    var req = this.game.beginAdRequest(placement);
    if (!req.ok) {
      if (isAltar) { this.setBlessingMessage(req.message || this.cfg.ads.labels.unavailable); this.populateBonfire(this._bonfireIndex); }
      else { this.setDeathMessage(req.message || this.cfg.ads.labels.unavailable, true); this.updateDeathScreen(false); }
      return;
    }
    try {
      if (isAltar) this.fsm.beginBlessing();
      else this.fsm.beginAd(placement);
    } catch (e) {
      var emsg = this.cfg.ads.labels.notCompleted;
      if (isAltar) this.setBlessingMessage(emsg);
      else this.setDeathMessage(emsg, true);
      return;
    }
    this.analytics.track('ad_request', {
      placement: placement,
      bossActive: isAltar ? false : !!(this.game.pendingDeath && this.game.pendingDeath.bossActive)
    });
    this.adBusy = true;
    this.adSettled = false;
    this.adPlacement = placement;
    if (isAltar) {
      this.setBlessingMessage('');
      this.el['panel-bonfire'].classList.add('is-hidden');
      this.overlayBeforeAd = 'bonfire';
    } else {
      this.setDeathMessage('', false);
      this.el['screen-death'].classList.add('is-hidden');
      this.el['screen-death'].dataset.adState = 'requesting';
    }
    this.el['touch-controls'].classList.add('is-hidden');
    this.el['interact-wrap'].classList.add('is-hidden');
    this.input.releaseAll();
    this.stopCooldownTicker();
    var self = this;
    var settle = function (kind, result) { self.onAdSettled(kind, placement, result || {}); };
    try {
      var ret = svc.showRewarded(placement, {
        onSuccess: function (r) { settle('success', r); },
        onFail: function (r) { settle('fail', r); },
        onCancel: function (r) { settle('cancel', r); }
      });
      if (ret && typeof ret.then === 'function') {
        ret.catch(function (err) { settle('fail', { error: { code: 'EXCEPTION', message: String((err && err.message) || err) } }); });
      }
    } catch (e) {
      settle('fail', { error: { code: 'EXCEPTION', message: String((e && e.message) || e) } });
    }
  };

  App.prototype.onAdSettled = function (kind, placement, result) {
    if (this.adSettled) return;
    this.adSettled = true;
    this.adBusy = false;
    var self = this;
    var isAltar = placement === 'altar_blessing';
    var errObj = result && result.error;
    var errCode = (errObj && errObj.code) || result.reason || (kind === 'cancel' ? 'USER_CANCELLED' : 'UNKNOWN');
    if (kind === 'success') {
      this.analytics.track('ad_complete', { placement: placement });
      this.analytics.track('ad_reward_granted', { placement: placement });
      if (placement === 'revive') {
        var pdBefore = this.game.pendingDeath;
        var rekindle = !!(pdBefore && pdBefore.rekindle);
        try { this.fsm.adSuccess({ placement: placement }); } catch (e) { /* fallthrough handled below */ }
        var ok = this.game.reviveFromDeath();
        if (ok) {
          try { this.fsm.respawnComplete(); } catch (e2) { this.fsm.reset(); }
          this.finishDeathResume({ revived: true });
          if (rekindle) {
            this.showToast('ad', '余火重燃', '余火重燃！回满生命与精力，获得 3 秒无敌，并清除敌方弹幕、落火与红圈。Boss 保留当前血量与阶段。', 4200);
          } else {
            this.showToast('ad', '已原地复活', '已原地复活：恢复 60% 生命与满精力，获得 2 秒无敌；Boss 保留当前血量与阶段。', 3800);
          }
        } else {
          this.analytics.track('revive_fail', { reason: 'state_error' });
          this.fallbackToCheckpoint(placement, 'state_error');
        }
      } else if (placement === 'drop_protect') {
        try { this.fsm.adSuccess({ placement: placement }); } catch (e3) { /* ignore */ }
        var pd = this.game.pendingDeath;
        var souls = pd ? pd.carriedSouls : 0;
        var ok2 = this.game.returnToCheckpointWithDropProtect();
        if (ok2) {
          try { this.fsm.respawnComplete(); } catch (e4) { this.fsm.reset(); }
          this.finishDeathResume({ checkpoint: true });
          this.showToast('ad', '余火已守护', '余火已守护。本次掉落的 ' + souls + ' 余火已全额返还，并已回到最近祭坛。', 4200);
        } else {
          this.fallbackToCheckpoint(placement, 'state_error');
        }
      } else if (isAltar) {
        try { this.fsm.blessingSuccess({ placement: placement }); } catch (e5) { this.fsm.reset(); }
        var granted = this.game.applyBlessingReward();
        this.analytics.track('altar_blessing_success', { placement: placement });
        if (granted) this.analytics.track('blessing_success', {});
        this._restoreBonfireAfterAd(true);
        if (granted) {
          this.showToast('ad', '祝祷生效', '伤害 +15%、受到伤害 -10%，持续至下次休息或放弃回祭坛。', 4200);
        } else {
          this.setBlessingMessage(this.cfg.ads.labels.blessingUsed);
        }
      }
    } else {
      var evt = kind === 'cancel' ? 'ad_cancel' : 'ad_fail';
      this.analytics.track(evt, { placement: placement, reason: errCode });
      if (placement === 'revive') this.analytics.track('revive_fail', { reason: errCode });
      if (isAltar) {
        try { if (kind === 'cancel') this.fsm.blessingCancel({ code: errCode }); else this.fsm.blessingFail({ code: errCode }); }
        catch (e6) { this.fsm.reset(); }
        var bmsg = kind === 'cancel' ? this.cfg.ads.labels.notCompleted : this.cfg.ads.labels.unavailable;
        this._restoreBonfireAfterAd(false, bmsg);
        this.audio.sfx('uiBack');
      } else {
        try { if (kind === 'cancel') this.fsm.adCancel({ code: errCode }); else this.fsm.adFail({ code: errCode }); }
        catch (e7) { /* 若状态异常则仍留在死亡页 */ }
        this.mode = 'dead';
        this.game.state = 'dead';
        this.game.paused = true;
        this.deathArmed = true;
        this.adBusy = false;
        this.el['screen-death'].classList.remove('is-hidden');
        this.el['screen-death'].dataset.adState = 'armed';
        this.setDeathMessage(kind === 'cancel' ? this.cfg.ads.labels.notCompleted : this.cfg.ads.labels.unavailable, true);
        this.updateDeathScreen(true);
        this.syncChrome();
        this.startCooldownTicker();
        this.audio.sfx('uiBack');
      }
    }
  };

  App.prototype._restoreBonfireAfterAd = function (success, message) {
    this.overlay = 'bonfire';
    this.overlayBeforeAd = null;
    this.mode = 'paused';
    this.game.paused = true;
    this.el['panel-bonfire'].classList.remove('is-hidden');
    this.el['touch-controls'].classList.add('is-hidden');
    this.input.releaseAll();
    this._bonfireArmAt = this.clock() + (this.cfg.ads.armDelayMs || 450);
    this.populateBonfire(this._bonfireIndex);
    if (!success && message) this.setBlessingMessage(message);
    this.syncChrome();
    this.startCooldownTicker();
  };

  App.prototype.fallbackToCheckpoint = function (placement, reason) {
    this.analytics.track('ad_fallback', { placement: placement, reason: reason });
    try { this.fsm.reset(); } catch (e) { /* ignore */ }
    this.hideDeath();
    this.game.returnToCheckpoint('fallback');
    this.finishDeathResume({ checkpoint: true });
    this.showToast('warn', '已回祭坛', this.cfg.ads.labels.notCompleted, 3600);
  };

  App.prototype.finishDeathResume = function (opts) {
    opts = opts || {};
    this.hideDeath();
    this.setDeathMessage('', false);
    this.deathArmed = false;
    this.adBusy = false;
    this.overlay = null;
    this.hideAllPanels();
    this.stopCooldownTicker();
    this.mode = 'playing';
    this.game.paused = false;
    this._resetHudCache();
    this.input.releaseAll();
    this.syncChrome();
    this.updateHUD(0.016, 0);
  };

  App.prototype.giveUpToCheckpoint = function () {
    if (this.adBusy || this.mode !== 'dead') return;
    try { this.fsm.chooseCheckpoint({ via: 'button' }); } catch (e) { /* ignore */ }
    this.game.returnToCheckpoint('give_up');
    try { this.fsm.respawnComplete(); } catch (e2) { this.fsm.reset(); }
    this.finishDeathResume({ checkpoint: true });
    this.showToast('info', '已回到祭坛', '余火堆留在倒下的地方，可再次前往回收；本次旅程的广告复活次数未被扣除。', 3800);
  };

  /* ======================================================================
   * 解锁 / 揭示 / 胜利
   * ====================================================================== */
  App.prototype.onUnlocks = function (res) {
    if (!res) return;
    var self = this;
    var i;
    for (i = 0; i < res.newAchievements.length; i++) {
      var a = this._achDef(res.newAchievements[i]);
      if (a) this.showToast('achv', '成就达成 · ' + a.name, a.desc, 4200);
    }
    for (i = 0; i < res.newChallenges.length; i++) {
      var ch = this.cfg.bossChallenge;
      this.showToast('achv', '试炼完成 · ' + ch.name, '解锁余火印记「' + this.cfg.passives[ch.passiveId].name + '」', 4200);
    }
    for (i = 0; i < res.newPassives.length; i++) {
      if (res.newChallenges.length && this.cfg.passives[res.newPassives[i]]) continue;
    }
    var cards = [];
    for (i = 0; i < res.newSkills.length; i++) cards.push({ kind: 'skill', id: res.newSkills[i] });
    for (i = 0; i < res.newPassives.length; i++) cards.push({ kind: 'passive', id: res.newPassives[i] });
    if (cards.length > 0) {
      this.unlockQueue = this.unlockQueue.concat(cards);
      if (!this.unlockActive) this.showNextUnlock();
    }
    if (this.scene === 'game' && this.mode === 'paused' && this.overlay && ['bonfire', 'lore', 'codex'].indexOf(this.overlay) >= 0 && !this.unlockActive && cards.length > 0) {
      // 面板内触发技能/被动解锁：先收起面板，再由解锁揭示接管（奖励已在 Game 中生效）
      this.overlay = null;
      this.hideAllPanels();
    }
  };

  App.prototype._achDef = function (id) {
    for (var i = 0; i < this.cfg.achievements.length; i++) if (this.cfg.achievements[i].id === id) return this.cfg.achievements[i];
    return null;
  };

  App.prototype.showNextUnlock = function () {
    if (!this.unlockQueue.length) return;
    this.unlockQueue = this.unlockQueue.slice(this.unlockIndex);
    this.unlockIndex = 0;
    this.unlockTotal = this.unlockQueue.length;
    var card = this.unlockQueue[0];
    var def = card.kind === 'skill' ? this.cfg.skills[card.id] : this.cfg.passives[card.id];
    if (!def) { this.advanceUnlock(); return; }
    this.unlockActive = true;
    this.overlay = 'unlock';
    this.mode = 'unlock';
    this.game.paused = true;
    this.hideAllPanels();
    this.hideDeath();
    this.input.releaseAll();
    this.el['unlock-kicker'].textContent = card.kind === 'skill' ? 'NEW SKILL AWAKENED' : 'EMBER MARK AWAKENED';
    this.el['unlock-icon'].textContent = def.icon;
    this.el['unlock-icon'].style.setProperty('--unlock-color', def.color || '#ffd166');
    this.el['unlock-icon'].style.setProperty('--unlock-glow', (def.color || '#ffd166') + 'AA');
    this.el['unlock-kind'].textContent = card.kind === 'skill' ? '主动技能 · 已觉醒' : '余火印记（被动） · 已觉醒';
    this.el['unlock-name'].textContent = def.name;
    this.el['unlock-desc'].textContent = def.desc;
    var reason = card.kind === 'skill' ? (def.unlock && def.unlock.text) : (def.unlock && def.unlock.text);
    this.el['unlock-reason'].textContent = '解锁条件：' + (reason || '余火认可了你');
    var isTouchUI = this.inputType === 'touch';
    if (card.kind === 'skill' && def.key) {
      this.el['unlock-continue-sub'].textContent = isTouchUI ? '已加入战技栏 · 点击继续' : ('已装备至 ' + def.key + ' 键 · 按 Esc 或点击继续');
    } else {
      this.el['unlock-continue-sub'].textContent = isTouchUI ? '点击继续' : '按 Esc 或点击继续';
    }
    var dots = '';
    for (var i = 0; i < this.unlockTotal; i++) dots += '<i class="' + (i === 0 ? 'is-on' : '') + '"></i>';
    this.el['unlock-dots'].innerHTML = dots;
    this.el['screen-unlock'].classList.remove('is-hidden');
    void this.el['screen-unlock'].offsetWidth;
    this.syncChrome();
    this.audio.sfx('unlock');
    this.analytics.track('unlock_reveal_show', { kind: card.kind, id: card.id });
  };

  App.prototype.advanceUnlock = function () {
    if (!this.unlockActive) return;
    this.audio.sfx('ui');
    this.el['screen-unlock'].classList.add('is-hidden');
    this.unlockIndex += 1;
    if (this.unlockIndex < this.unlockQueue.length) {
      var rest = this.unlockQueue.slice(this.unlockIndex);
      this.unlockQueue = rest;
      this.unlockIndex = 0;
      this.showNextUnlock();
      return;
    }
    this.unlockQueue = [];
    this.unlockIndex = 0;
    this.unlockTotal = 0;
    this.unlockActive = false;
    this.overlay = null;
    if (this.game.pendingVictory && this.game.state === 'playing') {
      this.showVictory();
      return;
    }
    if (this.game.state === 'playing') {
      this.mode = 'playing';
      this.game.paused = false;
      this.input.releaseAll();
      this.syncChrome();
      this.game.grantGrace(0.8);
    } else if (this.game.state === 'dead') {
      this.mode = 'dead';
      this.syncChrome();
    } else {
      this.mode = 'playing';
      this.syncChrome();
    }
  };

  App.prototype.hideUnlock = function () {
    this.unlockActive = false;
    this.el['screen-unlock'].classList.add('is-hidden');
  };

  App.prototype.showVictory = function () {
    this.hideAllPanels();
    this.el['screen-unlock'].classList.add('is-hidden');
    this.unlockActive = false;
    this.unlockQueue = [];
    this.unlockActive = false;
    this.overlay = 'victory';
    this.mode = 'victory';
    this.game.paused = true;
    this.input.releaseAll();
    var p = this.save.progress;
    var s = p.stats || {};
    var stats = [
      ['通关用时', fmtTime(s.playTimeSec || 0)],
      ['死亡次数', String(s.deaths || 0)],
      ['最高连击', String(s.maxCombo || 0)],
      ['成功弹反', String(s.parries || 0)],
      ['广告复活', String(s.adRevives || 0) + ' 次' + ((s.rekindles || 0) > 0 ? '（余火重燃 ' + s.rekindles + ' 次）' : '')],
      ['击败无冠者', String(s.bossDefeats || 0) + ' 次']
    ];
    var html = '';
    for (var i = 0; i < stats.length; i++) html += '<div><span>' + esc(stats[i][0]) + '</span><b>' + esc(stats[i][1]) + '</b></div>';
    this.el['victory-stats'].innerHTML = html;
    this.el['victory-sub'].textContent = '空悬的王冠碎成余烬，钟楼第一次听见了寂静。可余火还没烧尽——它在你手里。' +
      ((p.ngPlus || 0) > 0 ? '（第 ' + ((p.ngPlus || 0) + 1) + ' 周目）' : '');
    this.el['panel-victory'].classList.remove('is-hidden');
    this.el.hud.classList.add('is-hidden');
    this.el['boss-bar'].classList.add('is-hidden');
    this.el['touch-controls'].classList.add('is-hidden');
    this.el['interact-wrap'].classList.add('is-hidden');
    this.el.combo.classList.add('is-hidden');
    this.syncChrome();
    this.audio.sfx('unlock');
    this.analytics.track('victory_show', { ngPlus: p.ngPlus || 0, adRevives: s.adRevives || 0 });
  };

  App.prototype.leaveVictory = function () {
    if (this.mode !== 'victory') return;
    this.el['panel-victory'].classList.add('is-hidden');
    this.overlay = null;
    this.mode = 'playing';
    this.game.paused = false;
    this.game.pendingVictory = false;
    this.el.hud.classList.remove('is-hidden');
    this._resetHudCache();
    this.input.releaseAll();
    this.syncChrome();
    this.game.grantGrace(1.2);
    this.showToast('info', '王座前厅归于寂静', '你可以回到祭坛休息，或从暂停菜单 / 祭坛进入新周目。', 4200);
  };

  App.prototype._onSoundSettingChange = function () {
    this.save.settings.sound = !!this.el['setting-sound'].checked;
    this.audio.setEnabled(this.save.settings.sound);
    if (this.save.settings.sound) { this.audio.unlock(); this.audio.sfx('ui'); }
    this.refreshSoundButton();
    this.saveProgress('settings');
  };

  App.prototype.toggleSound = function () {
    this.save.settings.sound = !this.save.settings.sound;
    this.audio.setEnabled(this.save.settings.sound);
    if (this.save.settings.sound) { this.audio.unlock(); this.audio.sfx('ui'); }
    this.el['setting-sound'].checked = this.save.settings.sound;
    this.refreshSoundButton();
    this.saveProgress('settings');
  };

  App.prototype.refreshSoundButton = function () {
    var on = this.save.settings.sound !== false;
    this.el['btn-sound'].textContent = on ? '♪' : '静';
    this.el['btn-sound'].classList.toggle('is-off', !on);
    this.el['btn-sound'].setAttribute('aria-label', on ? '关闭音效' : '开启音效');
    this.el['btn-sound'].setAttribute('aria-pressed', on ? 'true' : 'false');
  };

  /* ======================================================================
   * 面板：暂停 / 余火殿堂 / 设置 / 隐私 / 祭坛 / 碑文 / 教学
   * ====================================================================== */
  App.prototype.populatePause = function () {
    var p = this.save.progress;
    var cp = this.cfg.world.checkpoints[clamp(p.checkpointIndex || 0, 0, this.cfg.world.checkpoints.length - 1)];
    var zone = this.game.currentZone ? this.game.currentZone.name : cp.zone;
    var stats = p.stats || {};
    this.el['pause-summary'].innerHTML = '<b>' + esc(cp.name) + '</b> · ' + esc(zone) + ' · 第 ' + ((p.ngPlus || 0) + 1) + ' 周目' +
      '<div class="pause-stats"><span>余火 <b>' + (p.souls || 0) + '</b></span><span>战技 <b>' + p.unlockedSkills.length + ' / ' + this.cfg.skillOrder.length + '</b></span><span>死亡 <b>' + (stats.deaths || 0) + '</b></span><span>本次复活 <b>' + (this.save.ads.runRevives || 0) + ' / ' + this.cfg.ads.limits.perRun + '</b></span></div>';
    this.el['btn-pause-ngplus'].classList.toggle('is-hidden', !p.bossDefeated);
  };

  App.prototype.populateSettings = function () {
    this.el['setting-sound'].checked = this.save.settings.sound !== false;
    this.el['setting-haptics'].checked = this.save.settings.haptics !== false;
    var provider = this.adProviderName();
    var devMock = false;
    /* BUILD:DEV-START */
    devMock = provider === 'mock';
    /* BUILD:DEV-END */
    var note = [];
    if (this.storeRelease) {
      note.push('当前为 TapTap 候选包：仅使用 TapTap 平台激励视频，不含开发构建专用广告组件。');
    }
    /* BUILD:DEV-START */
    else if (devMock) {
      note.push('当前为开发构建：广告由开发测试组件模拟，不是真实 TapTap 广告。');
    }
    /* BUILD:DEV-END */
    else if (provider === 'taptap') {
      note.push('当前广告提供方：TapTap 平台激励视频（由宿主 window.tap 提供）。');
    } else {
      note.push('当前环境未检测到 TapTap 激励视频能力；同意后无宿主时广告入口会隐藏，可完整游玩。');
    }
    note.push(this.storage.isAvailable() ? '本地存档可用。' : '当前浏览器限制本地存储：进度只会保留在本次会话内存中。');
    this.el['settings-note'].textContent = note.join(' ');
  };

  App.prototype.onClearSaveClick = function () {
    var self = this;
    this.openConfirm({
      title: '清除本地存档？',
      text: '这会删除本地进度、技能/成就、广告计数、本地统计与设置，并回到初始状态（需要重新选择隐私与广告同意）。此操作不可撤销。',
      okLabel: '确认清除',
      onOk: function () { self.clearLocalData(); }
    });
  };

  App.prototype.clearLocalData = function () {
    try { if (this.storage && this.storage.clear) this.storage.clear(); } catch (e) { /* ignore */ }
    try { if (this.consentStore && this.consentStore.clear) this.consentStore.clear(); } catch (e1) { /* ignore */ }
    try { if (this.analytics && this.analytics.clear) this.analytics.clear(); } catch (e2) { /* ignore */ }
    this._clearTimersForLeave();
    this.stopCooldownTicker();
    this.releaseAdService();
    this.hideDeath();
    this.hideUnlock();
    this.unlockQueue = [];
    this.unlockActive = false;
    this.overlay = null;
    this.hideAllPanels();
    this.confirmOpen = false;
    this.el['modal-confirm'].classList.add('is-hidden');
    this.save = AV.defaultSave(this.clock());
    this.save.consent = null;
    this.save.ads.firstLaunchAt = this.clock();
    this.game.sessionStartedAt = this.clock();
    this.startedAt = this.clock();
    this.game.bindSave(this.save);
    this.game.consentValue = null;
    this.game.hostAvailable = false;
    this.game.state = 'title';
    this.game.paused = true;
    this.fsm.reset();
    this.audio.setEnabled(true);
    this.refreshSoundButton();
    this.scene = 'title';
    this.mode = 'title';
    this.refreshTitle();
    this.syncChrome();
    this.el.combo.classList.add('is-hidden');
    this.el['boss-bar'].classList.add('is-hidden');
    this.el.hud.classList.add('is-hidden');
    this.showToast('info', '本地数据已清除', '已回到初始状态。', 3200);
    this.showConsent();
  };

  App.prototype.populatePrivacy = function () {
    this._syncPolicyCopy();
    var c = this.save.consent;
    var status;
    if (c === 'granted') {
      status = '当前状态：已同意并开启激励视频（仅在你主动点击广告入口时由 TapTap 平台加载展示）';
    } else if (c === 'declined') {
      status = '当前状态：未同意（已拒绝，广告入口隐藏；核心玩法完整可玩）';
    } else {
      status = '当前状态：未决定（视为未同意，广告入口隐藏；请选择是否开启激励视频）';
    }
    this.el['privacy-status'].textContent = status;
    var btn = this.el['btn-privacy-toggle'];
    if (c === 'granted') {
      btn.textContent = '撤回广告同意（关闭广告）';
      btn.classList.add('is-granted');
    } else {
      btn.textContent = '同意并开启激励视频';
      btn.classList.remove('is-granted');
    }
    if (this.adService && typeof this.adService.isAvailable === 'function' && c === 'granted') {
      this.el['privacy-status'].textContent += this._hostAvailable() ? '；当前环境已检测到 TapTap 激励视频能力。' : '；当前环境未检测到 TapTap 激励视频能力，广告入口将隐藏。';
    }
    this._syncPrivacyPolicyUi();
    this.el['ad-metrics'].innerHTML = this.buildAdMetricsHtml();
  };

  App.prototype.togglePrivacyConsent = function () {
    if (this.save.consent === 'granted') {
      this.applyConsent('declined');
      this.showToast('info', '已关闭广告', '广告入口已隐藏，核心玩法不受影响。', 3600);
    } else {
      this.applyConsent('granted');
      this.showToast('info', '已开启激励视频', '仅在你主动点击广告入口时加载，完整观看后发放奖励。', 3600);
      if (this.overlay === 'privacy') this.populatePrivacy();
    }
    this.audio.sfx('ui');
  };

  App.prototype._syncPrivacyPolicyUi = function () {
    var expanded = !!this.privacyPolicyExpanded;
    var body = this.el && this.el['privacy-policy-body'];
    var btn = this.el && this.el['btn-privacy-policy'];
    if (body) body.classList.toggle('is-hidden', !expanded);
    if (btn) {
      btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      btn.textContent = expanded ? '收起《隐私政策》全文' : '查看《隐私政策》全文';
    }
  };

  App.prototype.togglePrivacyPolicy = function () {
    this.privacyPolicyExpanded = !this.privacyPolicyExpanded;
    this._syncPrivacyPolicyUi();
  };

  App.prototype.buildAdMetricsHtml = function () {
    var s = this.analytics.summary();
    var t = s.totals, r = s.revive;
    function row(k, v) { return '<div class="m-row"><span>' + esc(k) + '</span><b>' + esc(v) + '</b></div>'; }
    function rate(v) { return v === null || v === undefined ? '—' : v + '%'; }
    return '' +
      row('复活广告展示次数', r.offers) +
      row('广告点击次数', r.clicks) +
      row('广告请求次数', r.requests) +
      row('完整观看次数', r.completes) +
      row('取消 / 失败次数', r.cancels + ' / ' + r.fails) +
      row('复活成功次数', r.successes) +
      row('余火重燃成功次数', t.rekindleSuccesses || 0) +
      row('复活成功率（按请求）', rate(r.successRateByRequest)) +
      '<div class="m-sep"></div>' +
      row('守护余火成功次数', s.dropProtect.successes) +
      row('焚香祝祷成功次数', t.altarBlessingSuccesses || 0) +
      row('死亡次数', t.deaths) +
      row('本地总会话数', t.sessions) +
      row('成就解锁 / Boss 击败', t.achievementsUnlocked + ' / ' + t.bossDefeats) +
      '<div class="m-sep"></div>' +
      '<div class="metrics-note">仅本机、不上传；真实留存与广告收益以平台/合规统计为准。</div>';
  };

  App.prototype.populateBonfire = function (index, opts) {
    opts = opts || {};
    var trackOffer = !!opts.trackOffer;
    var cps = this.cfg.world.checkpoints;
    index = clamp(index | 0, 0, cps.length - 1);
    this._bonfireIndex = index;
    var cp = cps[index];
    var p = this.save.progress;
    this.el['bonfire-name'].textContent = cp.name;
    this.el['bonfire-sub'].textContent = cp.subtitle + ' · ' + cp.zone;
    this.el['bonfire-status'].textContent = index === (p.checkpointIndex || 0) ? '当前重生点' : '尚未设为重生点（休息后生效）';
    this.el['bonfire-souls'].textContent = (p.souls || 0) + ' 余火';
    var info = AV.Progression.quenchInfo(p);
    var infoText = 'Lv.' + info.level + ' / ' + info.maxLevel;
    if (info.maxed) infoText += ' · 已满级';
    else infoText += ' · 需 ' + info.cost + ' 余火' + (info.canAfford ? '' : '（余火不足）');
    this.el['bonfire-quench-info'].textContent = infoText;
    var qBtn = this.el['btn-quench'];
    qBtn.disabled = !info.canQuench;
    qBtn.textContent = info.maxed ? '淬火已满级' : ('淬火强化（' + info.cost + ' 余火）');
    this.el['btn-ngplus'].classList.toggle('is-hidden', !p.bossDefeated);

    var btn = this.el['btn-altar-blessing'];
    var st = this.getAdStatus('altar_blessing');
    var armed = this._bonfireArmed() && !this.adBusy;
    btn.classList.toggle('is-hidden', !!st.hidden);
    if (st.hidden) {
      btn.disabled = true;
      btn.setAttribute('aria-disabled', 'true');
      btn.setAttribute('data-state', 'unavailable');
      btn.setAttribute('data-ad-armed', 'false');
      btn.classList.remove('has-reason');
      this.el['blessing-reason'].textContent = '';
    } else {
      var can = !!st.ok && armed;
      btn.disabled = !can;
      btn.setAttribute('aria-disabled', can ? 'false' : 'true');
      btn.setAttribute('data-ad-armed', armed ? 'true' : 'false');
      btn.setAttribute('data-state', st.ok ? 'ready' : (st.reason === 'blessing_limit' ? 'used' : 'unavailable'));
      var reason = st.ok ? '' : ((!armed && st.reason === 'cooldown') ? '' : (st.message || this.cfg.ads.labels.unavailable));
      this.el['blessing-reason'].textContent = reason;
      btn.classList.toggle('has-reason', !!reason);
      btn.setAttribute('data-reason', st.ok ? '' : (st.reason || ''));
      var placement = this.cfg.ads.placements.altar_blessing;
      btn.setAttribute('aria-label', (placement.label || '观看激励视频 · 焚香祝祷') + '（激励视频广告）');
      this.el['altar-blessing-desc'].textContent = placement.desc || '';
    }
    // 展示埋点：面板打开（trackOffer=true）或冷却结束等资格由不可用→可用时记一次；500ms ticker 不重复
    if (!st.hidden && this.overlay === 'bonfire') {
      var session = this._bonfireOfferSession || 0;
      var stateKey = session + '|' + (st.ok ? 'ready' : (st.reason || 'ineligible'));
      var prevKey = this._bonfireOfferTrackedKey;
      var shouldTrack = false;
      if (prevKey !== stateKey) {
        if (trackOffer) shouldTrack = true;
        else if (st.ok && typeof prevKey === 'string' && prevKey.indexOf(session + '|') === 0) shouldTrack = true;
      }
      if (shouldTrack) {
        this._bonfireOfferTrackedKey = stateKey;
        this.analytics.track('ad_offer_show', {
          placement: 'altar_blessing', eligible: !!st.ok, reason: st.ok ? null : (st.reason || null)
        });
        if (st.ok) this.analytics.track('blessing_offer_show', { placement: 'altar_blessing', eligible: true });
      }
    }
    var chip = this.el['blessing-chip'];
    if (chip) chip.classList.toggle('is-hidden', !this.game.isBlessingActive());
  };

  App.prototype.doRest = function () {
    var cp = this.game.restAtCheckpoint(this._bonfireIndex);
    this.closeOverlay();
    this.audio.sfx('heal');
  };

  App.prototype.doQuench = function () {
    var res = this.game.quench();
    if (res.ok) {
      this.populateBonfire(this._bonfireIndex);
    } else {
      this.audio.sfx('deny');
      this.showToast('warn', '无法淬火', res.reason === 'max' ? '淬火已达到最高等级。' : '余火不足，需要 ' + (AV.Progression.quenchInfo(this.save.progress).cost || 0) + ' 余火。');
    }
  };

  App.prototype.populateLore = function (id) {
    var lore = null;
    for (var i = 0; i < this.cfg.world.lore.length; i++) if (this.cfg.world.lore[i].id === id) lore = this.cfg.world.lore[i];
    this._loreId = id;
    if (!lore) { this.el['lore-title'].textContent = '余火碑文'; this.el['lore-lines'].innerHTML = ''; return; }
    this.el['lore-title'].textContent = lore.title;
    var html = '';
    for (var k = 0; k < lore.lines.length; k++) html += '<p>' + esc(lore.lines[k]) + '</p>';
    this.el['lore-lines'].innerHTML = html;
  };

  App.prototype.populateTutorial = function (first) {
    this._tutorialFirst = !!first;
    this.el['tutorial-title'].textContent = this.cfg.tutorial.title;
    this.el['tutorial-desc'].textContent = first ? '余火将熄。记住这些，然后去把王冠熄灭。' : '余火笔记 · 操作说明';
    var isTouchUI = this.inputType === 'touch';
    var lines = isTouchUI ? (this.cfg.tutorial.touchLines || this.cfg.tutorial.lines) : this.cfg.tutorial.lines;
    var html = '';
    for (var i = 0; i < lines.length; i++) html += '<li>' + esc(lines[i]) + '</li>';
    if (!isTouchUI) {
      html += '<li>格挡与弹反：按住 L 是格挡；在敌人攻击命中前的一瞬按下 L 触发弹反，使敌人露出破绽并强化你的下一击。</li>';
      html += '<li>死亡后余火会留在倒下处（与旧余火堆合并）；观看激励视频只是可选助力，不看也能完整通关；所有技能与印记都只能靠游戏内成就、强敌与挑战解锁。</li>';
    }
    this.el['tutorial-lines'].innerHTML = html;
    var keyGrid = this.document.querySelector('.key-grid');
    if (keyGrid) {
      keyGrid.classList.toggle('is-hidden', isTouchUI);
      keyGrid.style.display = isTouchUI ? 'none' : '';
    }
    this.el['btn-tutorial-close'].textContent = first ? '踏入余烬' : '返回';
  };

  App.prototype.renderCodex = function () {
    var p = this.save.progress;
    var extra = { bossParryCount: this.game.bossParryCount };
    var tab = this._tab || 'skills';
    var tabs = this.el['codex-tabs'].querySelectorAll('[data-tab]');
    for (var t = 0; t < tabs.length; t++) {
      var on = tabs[t].getAttribute('data-tab') === tab;
      tabs[t].classList.toggle('is-active', on);
      tabs[t].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    var html = '';
    if (tab === 'skills') {
      var list = AV.Progression.listSkills(p);
      html += '<div class="codex-grid">';
      for (var i = 0; i < list.length; i++) {
        var s = list[i];
        html += '<article class="codex-card ' + (s.unlocked ? 'is-unlocked' : 'is-locked') + '" style="--accent:' + esc(s.color) + '">' +
          '<div class="codex-icon">' + esc(s.icon) + '</div><div class="codex-info">' +
          '<div class="codex-title-row"><span class="codex-name">' + esc(s.name) + '</span><span class="codex-key">' + esc(s.key) + '</span>' +
          '<span class="codex-state ' + (s.unlocked ? '' : 'is-locked') + '">' + (s.unlocked ? '已觉醒' : '未觉醒') + '</span></div>' +
          '<p class="codex-desc">' + esc(s.desc) + '</p>' +
          '<div class="codex-condition ' + (s.unlocked ? 'is-met' : '') + '">' + (s.unlocked ? '已满足解锁条件' : '解锁条件：' + esc(s.unlock && s.unlock.text)) + '</div>' +
          '<div class="codex-meta"><span>精力 <b>' + s.stamina + '</b></span><span>冷却 <b>' + s.cooldown + 's</b></span><span>伤害 <b>' + (s.damage || 0) + (s.hits > 1 ? ' × ' + s.hits + ' 段' : '') + '</b></span></div>' +
          '</div></article>';
      }
      html += '</div>';
    } else if (tab === 'passives') {
      var plist = AV.Progression.listPassives(p);
      html += '<div class="codex-grid">';
      for (var j = 0; j < plist.length; j++) {
        var pa = plist[j];
        html += '<article class="codex-card ' + (pa.unlocked ? 'is-unlocked' : 'is-locked') + '" style="--accent:' + esc(pa.color || '#ffd166') + '">' +
          '<div class="codex-icon">' + esc(pa.icon) + '</div><div class="codex-info">' +
          '<div class="codex-title-row"><span class="codex-name">' + esc(pa.name) + '</span>' +
          '<span class="codex-state ' + (pa.unlocked ? '' : 'is-locked') + '">' + (pa.unlocked ? '已觉醒' : '未觉醒') + '</span></div>' +
          '<p class="codex-desc">' + esc(pa.desc) + '</p>' +
          '<div class="codex-condition ' + (pa.unlocked ? 'is-met' : '') + '">' + (pa.unlocked ? '已满足解锁条件' : '解锁条件：' + esc(pa.unlock && pa.unlock.text)) + '</div>' +
          '</div></article>';
      }
      html += '</div>';
      var ch = this.cfg.bossChallenge;
      var chDone = p.unlockedPassives.indexOf(ch.passiveId) >= 0;
      html += '<div class="challenge-row"><b>试炼 · ' + esc(ch.name) + '</b>：' + esc(ch.desc) + ' 当前进度：<b>' + (chDone ? '已完成' : (Math.min(this.game.bossParryCount || 0, ch.target) + ' / ' + ch.target)) + '</b></div>';
    } else if (tab === 'achievements') {
      var alist = AV.Progression.listAchievements(p, extra);
      html += '<div class="ach-list">';
      for (var k = 0; k < alist.length; k++) {
        var a = alist[k];
        var val = Number(a.value) || 0;
        var ratio = clamp(val / a.target, 0, 1);
        html += '<div class="ach-row ' + (a.unlocked ? 'is-unlocked' : '') + '">' +
          '<span class="ach-icon">' + esc(a.icon) + '</span>' +
          '<div class="ach-main"><div class="ach-name">' + esc(a.name) + '<span>' + esc(a.id) + '</span></div><div class="ach-desc">' + esc(a.desc) + '</div></div>' +
          '<div class="ach-progress"><b>' + esc(a.progressText || (val + ' / ' + a.target)) + '</b><div class="ach-bar"><i style="width:' + pct(ratio).toFixed(1) + '%"></i></div></div>' +
          '</div>';
      }
      html += '</div>';
    } else if (tab === 'lore') {
      html += '<div class="lore-list">';
      for (var l = 0; l < this.cfg.world.lore.length; l++) {
        var lo = this.cfg.world.lore[l];
        var read = p.lore.indexOf(lo.id) >= 0;
        html += '<div class="lore-row ' + (read ? 'is-unlocked' : 'is-locked') + '"><h4>' + (read ? esc(lo.title) : '未发现的余火碑文') + '</h4>';
        if (read) { for (var q = 0; q < lo.lines.length; q++) html += '<p>' + esc(lo.lines[q]) + '</p>'; }
        else html += '<p>在残城的某个角落，还有一段没说完的誓约。</p>';
        html += '</div>';
      }
      html += '</div>';
    }
    this.el['codex-body'].innerHTML = html;
    this.el['codex-body'].scrollTop = 0;
  };

  /* ======================================================================
   * 通用确认
   * ====================================================================== */
  App.prototype.openConfirm = function (opts) {
    opts = opts || {};
    this.confirmOpen = true;
    this.confirmCb = opts.onOk || null;
    this.el['confirm-title'].textContent = opts.title || '确认';
    this.el['confirm-text'].textContent = opts.text || '';
    this.el['btn-confirm-ok'].textContent = opts.okLabel || '确认';
    this.el['btn-confirm-cancel'].textContent = opts.cancelLabel || '再想想';
    this.el['modal-confirm'].classList.remove('is-hidden');
    this.input.releaseAll();
    this.syncChrome();
  };

  App.prototype.closeConfirm = function () {
    if (!this.confirmOpen) return;
    this.confirmOpen = false;
    this.confirmCb = null;
    this.el['modal-confirm'].classList.add('is-hidden');
    this.audio.sfx('uiBack');
    if (this.scene === 'title' && !this.overlay && !this.consentOpen) {
      this.mode = 'title';
    } else if (this.scene === 'game' && this.overlay) {
      this.mode = 'paused';
    }
    this.syncChrome();
  };

  App.prototype.confirmOk = function () {
    if (!this.confirmOpen) return;
    var cb = this.confirmCb;
    this.confirmOpen = false;
    this.confirmCb = null;
    this.el['modal-confirm'].classList.add('is-hidden');
    this.audio.sfx('ui');
    if (typeof cb === 'function') {
      try { cb(); } catch (e) { if (global.console && console.error) console.error(e); }
    }
    if (this.overlay && this.scene === 'game') { /* 确认后保留当前面板，由回调决定 */ }
    this.syncChrome();
  };

  /* ======================================================================
   * Toast
   * ====================================================================== */
  App.prototype.showToast = function (type, title, msg, ms) {
    type = type || 'info';
    var stack = this.el['toast-stack'];
    if (!stack) return;
    while (stack.children.length >= 4) stack.removeChild(stack.firstChild);
    var icon = type === 'achv' ? '成' : (type === 'warn' ? '!' : (type === 'ad' ? 'AD' : '火'));
    var div = document.createElement('div');
    div.className = 'toast toast-' + type;
    div.innerHTML = '<span class="t-icon">' + esc(icon) + '</span><div><b>' + esc(title || '') + '</b>' + (msg ? ' · ' + esc(msg) : '') + '</div>';
    stack.appendChild(div);
    var dur = ms || 3200;
    var timer = setTimeout(function () {
      div.classList.add('is-out');
      setTimeout(function () { if (div.parentNode) div.parentNode.removeChild(div); }, 300);
    }, dur);
    div.__avTimer = timer;
  };

  /* ======================================================================
   * HUD 每帧刷新
   * ====================================================================== */
  App.prototype.updateHUD = function (dt, now) {
    if (!this.game || this.scene !== 'game') return;
    var p = this.game.player;
    var save = this.save;
    var el = this.el;
    var hpRatio = clamp(p.hp / Math.max(1, p.maxHp), 0, 1);
    var stRatio = clamp(p.stamina / Math.max(1, p.maxStamina), 0, 1);
    if (!this._hpChunkInit) { this._hpChunk = p.hp; this._hpChunkInit = true; }
    if (p.hp > this._hpChunk) this._hpChunk = p.hp;
    else this._hpChunk = Math.max(p.hp, this._hpChunk - Math.max(p.maxHp * 0.38, 18) * Math.max(dt, 0.001));
    el['hp-fill'].style.transform = 'scaleX(' + hpRatio.toFixed(4) + ')';
    el['hp-chunk'].style.transform = 'scaleX(' + clamp(this._hpChunk / Math.max(1, p.maxHp), 0, 1).toFixed(4) + ')';
    el['hp-text'].textContent = Math.ceil(p.hp) + ' / ' + p.maxHp;
    el['hp-bar'].classList.toggle('is-low', hpRatio <= 0.3 && p.hp > 0);
    el['hp-bar'].setAttribute('aria-valuenow', String(Math.ceil(p.hp)));
    el['hp-bar'].setAttribute('aria-valuemax', String(p.maxHp));
    el['stamina-fill'].style.transform = 'scaleX(' + stRatio.toFixed(4) + ')';
    el['stamina-bar'].classList.toggle('is-low', stRatio <= 0.25);
    el['stamina-bar'].setAttribute('aria-valuenow', String(Math.round(p.stamina)));

    var soulText = String(save.progress.souls || 0);
    if (this._lastHud.souls !== soulText) { el['soul-count'].textContent = soulText; this._lastHud.souls = soulText; }
    var qText = 'Lv.' + (save.progress.quenchLevel || 0);
    if (this._lastHud.q !== qText) { el['quench-level'].textContent = qText; this._lastHud.q = qText; }
    var zoneName = this.game.currentZone ? this.game.currentZone.name : '';
    if (this._lastHud.zone !== zoneName) { el['zone-chip'].textContent = zoneName; this._lastHud.zone = zoneName; }

    // Boss 血条
    var boss = this.game.enemies.getBoss();
    var showBoss = !!(this.game.bossActive && boss && !boss.dead);
    if (this._lastHud.bossShow !== showBoss) { el['boss-bar'].classList.toggle('is-hidden', !showBoss); this._lastHud.bossShow = showBoss; }
    if (showBoss) {
      if (!this._bossChunkInit) { this._bossChunk = boss.hp; this._bossChunkInit = true; }
      if (boss.hp > this._bossChunk) this._bossChunk = boss.hp;
      else this._bossChunk = Math.max(boss.hp, this._bossChunk - Math.max(boss.maxHp * 0.22, 16) * Math.max(dt, 0.001));
      el['boss-fill'].style.transform = 'scaleX(' + clamp(boss.hp / Math.max(1, boss.maxHp), 0, 1).toFixed(4) + ')';
      el['boss-chunk'].style.transform = 'scaleX(' + clamp(this._bossChunk / Math.max(1, boss.maxHp), 0, 1).toFixed(4) + ')';
      var phase2 = boss.phase >= 2;
      if (this._lastHud.bossPhase !== boss.phase) {
        el['boss-phase'].textContent = phase2 ? '第二阶段 · 断冠之怒' : '第一阶段';
        el['boss-bar'].classList.toggle('phase-2', phase2);
        this._lastHud.bossPhase = boss.phase;
      }
      el['boss-hp-text'].textContent = Math.ceil(Math.max(0, boss.hp)) + ' / ' + boss.maxHp;
      var need = this.cfg.bossChallenge.target;
      var pc = Math.min(this.game.bossParryCount || 0, need);
      var pText = '逆火试炼：单场弹反 ' + pc + ' / ' + need;
      if (this._lastHud.bossParry !== pText) { el['boss-parry'].textContent = pText; this._lastHud.bossParry = pText; }
      el['boss-parry'].classList.toggle('is-ready', save.progress.unlockedPassives.indexOf('counter_ember') >= 0);
    }

    // 祝福 chip
    if (el['blessing-chip']) el['blessing-chip'].classList.toggle('is-hidden', !this.game.isBlessingActive());

    // 技能冷却 / 锁定 / 精力不足（缓存按钮内部元素，避免每帧 querySelector）
    if (!this._skillRefs) {
      this._skillRefs = [];
      var sbs = el.skillButtons;
      for (var si = 0; si < sbs.length; si++) {
        var sbtn = sbs[si];
        var ssid = sbtn.getAttribute('data-skill-id');
        var slvEl = sbtn.querySelector('.lv-badge');
        if (!slvEl) {
          slvEl = document.createElement('span');
          slvEl.className = 'lv-badge';
          slvEl.setAttribute('aria-hidden', 'true');
          sbtn.appendChild(slvEl);
        }
        this._skillRefs.push({
          btn: sbtn, sid: ssid, def: this.cfg.skills[ssid],
          cdEl: sbtn.querySelector('.skill-cd'), ring: sbtn.querySelector('.cd-ring'), lvEl: slvEl
        });
      }
    }
    var srefs = this._skillRefs;
    for (var i = 0; i < srefs.length; i++) {
      var ref = srefs[i];
      var btn2 = ref.btn, def2 = ref.def, sid2 = ref.sid;
      if (!def2) continue;
      var unlocked = this.game.hasSkill(sid2);
      var lv = unlocked ? AV.Progression.getSkillLevel(this.save.progress, sid2) : 1;
      var lvKey = 'lv_' + sid2;
      if (this._lastHud[lvKey] !== lv) {
        this._lastHud[lvKey] = lv;
        btn2.setAttribute('data-level', String(lv));
        btn2.classList.toggle('is-max', lv >= 5);
        btn2.style.setProperty('--lv-ratio', (lv / 5).toFixed(2));
        if (ref.lvEl) {
          ref.lvEl.textContent = lv >= 5 ? 'MAX' : ('Lv' + lv);
          ref.lvEl.classList.toggle('is-max', lv >= 5);
        }
      }
      if (this._lastHud['lock_' + sid2] !== unlocked) {
        this._lastHud['lock_' + sid2] = unlocked;
        btn2.classList.toggle('is-locked', !unlocked);
        btn2.setAttribute('data-locked', unlocked ? 'false' : 'true');
        btn2.setAttribute('aria-disabled', unlocked ? 'false' : 'true');
      }
      var cd = unlocked ? (p.cooldowns[sid2] || 0) : 0;
      var cooling = cd > 0.001;
      var coolKey = 'cool_' + sid2;
      if (this._lastHud[coolKey] !== cooling) {
        this._lastHud[coolKey] = cooling;
        btn2.classList.toggle('is-cooling', cooling);
        btn2.setAttribute('data-cd-state', cooling ? 'cooling' : 'ready');
      }
      var cdText = cooling ? String(Math.ceil(cd)) : '';
      if (ref.cdEl && ref.cdEl.textContent !== cdText) ref.cdEl.textContent = cdText;
      if (ref.ring) {
        var ratio = cooling ? clamp(cd / Math.max(0.01, def2.cooldown), 0, 1) : 0;
        ref.ring.style.setProperty('--cd-ratio', ratio.toFixed(2));
      }
      var lblKey = 'lbl_' + sid2;
      var lbl = unlocked
        ? (cooling ? (def2.name + '，Lv' + lv + '/5，冷却 ' + cdText + ' 秒') : (def2.name + '，Lv' + lv + '/5，已觉醒，可施放'))
        : (def2.name + '，Lv' + lv + '/5，未觉醒，' + (def2.unlock && def2.unlock.short ? def2.unlock.short : '未满足条件'));
      if (this._lastHud[lblKey] !== lbl) {
        this._lastHud[lblKey] = lbl;
        btn2.setAttribute('aria-label', lbl);
      }
      var lowPower = unlocked && !cooling && p.stamina < def2.stamina;
      var lpKey = 'lowp_' + sid2;
      if (this._lastHud[lpKey] !== lowPower) {
        this._lastHud[lpKey] = lowPower;
        btn2.setAttribute('data-low-power', lowPower ? 'true' : 'false');
      }
    }
    var flaskText = '×' + p.flasks;
    if (this._lastHud.flask !== flaskText) {
      el['flask-count'].textContent = flaskText;
      this.el['btn-heal'].setAttribute('aria-label', '饮用余火露，剩余 ' + p.flasks + ' 瓶');
      this._lastHud.flask = flaskText;
    }
    var healBtn = this.el['btn-heal'];
    if (healBtn) healBtn.classList.toggle('is-empty', p.flasks <= 0);

    // 连击（段位与加成由 config 派生）
    var c = this.game.combo;
    var showCombo = this.mode === 'playing' && c.count >= 2;
    el.combo.classList.toggle('is-hidden', !showCombo);
    if (showCombo) {
      if (this._lastComboShown !== c.count) {
        el['combo-num'].textContent = String(c.count);
        var ms = this.cfg.player.combo.milestones || [];
        var rank = '余火', bonus = 0;
        for (var mi = 0; mi < ms.length; mi++) {
          if (c.count >= ms[mi].count) { rank = ms[mi].text; bonus = ms[mi].damageMul || 0; }
        }
        el['combo-rank'].textContent = rank;
        if (el['combo-bonus']) el['combo-bonus'].textContent = bonus > 0 ? ('+' + Math.round(bonus * 100) + '%') : '';
        el.combo.classList.toggle('is-hot', c.count >= 5);
        el.combo.classList.remove('pop');
        void el.combo.offsetWidth;
        el.combo.classList.add('pop');
        this._lastComboShown = c.count;
      }
    } else {
      this._lastComboShown = 0;
    }

    // 交互提示
    var target = this.game.interactTarget;
    var playing = this.mode === 'playing' && !this.overlay && !this.confirmOpen;
    el['interact-wrap'].classList.toggle('is-hidden', !(playing && target));
    if (target) {
      var lab = target.label || '交互';
      if (this._lastHud.interact !== lab) {
        el['interact-label'].textContent = lab;
        el['interact-sub'].textContent = target.sub || (target.type === 'bonfire' ? '余火祭坛' : '余火碑文');
        this._lastHud.interact = lab;
      }
    }

    // 技能按钮中“精力不足”抖动类避免长期闪烁：若处于冷却/锁定则不显示特殊色
  };

  /* ======================================================================
   * 主循环
   * ====================================================================== */
  App.prototype.tick = function (nowMs) {
    if (!this._started) return;
    var now = nowMs / 1000;
    if (!this._lastTime) this._lastTime = now;
    var dt = now - this._lastTime;
    this._lastTime = now;
    if (!(dt > 0)) dt = 0.016;
    var rawDt = dt;
    if (dt > 0.1) dt = 0.1;
    // FPS / 帧耗时
    this._fpsFrames += 1;
    this._fpsAccum += rawDt;
    if (this._fpsAccum >= 0.5) {
      this.fps = Math.round(this._fpsFrames / this._fpsAccum);
      this.frameMsAvg = Math.round((this._fpsAccum / this._fpsFrames) * 10000) / 10;
      this._fpsFrames = 0;
      this._fpsAccum = 0;
    }
    if (this.scene === 'game' && this.mode === 'playing' && !this.overlay && !this.confirmOpen && !this.consentOpen) {
      if (this.input.consume('interact')) this.handleInteract();
    }
    if (this.scene === 'game') {
      this.game.update(dt);
      this.updateHUD(dt, now);
    } else if (this.game) {
      // 标题画面下仍更新镜头/闪光衰减等屏幕效果
      this.game._updateCameraFx(dt);
      if (this.game.fx) { /* 标题不跑粒子模拟 */ }
    }
    this.renderer.render(this.game, this, now);
  };

  App.prototype.start = function () {
    var self = this;
    function loop(ms) {
      self.tick(ms);
      self._raf = global.requestAnimationFrame(loop);
    }
    this._raf = global.requestAnimationFrame(loop);
  };

  /* ======================================================================
   * QA / 调试只读快照（不提供作弊接口；测试可读取应用状态）
   * ====================================================================== */
  App.prototype.getDebugState = function () {
    return {
      scene: this.scene, mode: this.mode, overlay: this.overlay, consentOpen: this.consentOpen,
      confirmOpen: this.confirmOpen, fps: this.fps, frameMsAvg: this.frameMsAvg,
      render: this.renderer ? this.renderer.metrics : null,
      adBusy: this.adBusy, deathArmed: this.deathArmed, adProvider: this.adProviderName(),
      unlockActive: this.unlockActive, unlockQueue: this.unlockQueue.slice(), unlockIndex: this.unlockIndex,
      save: this.save, analytics: this.analytics ? this.analytics.summary() : null,
      game: this.game ? this.game.getSnapshot() : null,
      fsm: { state: this.fsm.state, history: this.fsm.history.slice(-8) },
      viewport: { w: global.innerWidth, h: global.innerHeight, dpr: global.devicePixelRatio || 1 }
    };
  };

  AV.App = App;
})(typeof window !== 'undefined' ? window : globalThis);
