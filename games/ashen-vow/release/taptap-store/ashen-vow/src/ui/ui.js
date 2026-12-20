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
    victory: 'panel-victory'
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
    this.analytics = null;
    this.audio = null;
    this.input = null;
    this.adPolicy = null;
    this.adService = null;
    this.game = null;
    this.renderer = null;
    this.save = null;
    this.clock = function () { return Date.now(); };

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
    this.cacheEls();
    this.audio = new AV.AudioSys({ enabled: true });
    this.storage = new AV.Storage({ now: this.clock });
    this.analytics = new AV.Analytics({ now: this.clock });
    this.adPolicy = new AV.AdPolicy({
      cooldownMs: this.cfg.ads.cooldownMs, limits: this.cfg.ads.limits, now: this.clock
    });
    this.input = new AV.InputManager({
      onGesture: this._onGesture.bind(this),
      onSystemKey: this._onSystemKey.bind(this)
    });

    var loaded = this.storage.load();
    if (loaded && loaded.progress && (loaded.progress.started || loaded.consent)) {
      this.save = loaded;
    } else {
      this.save = AV.defaultSave(this.clock());
      if (loaded && loaded.consent) this.save.consent = loaded.consent;
    }
    this.audio.setEnabled(this.save.settings.sound !== false);

    this.renderer = new AV.Renderer(this.el.canvas);
    this.game = new AV.Game({
      input: this.input, audio: this.audio, storage: this.storage, analytics: this.analytics,
      adPolicy: this.adPolicy, save: this.save, clock: this.clock
    });
    this.game.setViewWidth(this.renderer.lowW);
    this._bindGameEvents();
    this._bindDomEvents();
    this.input.bindAll(this.document);

    this._lastSession();
    this.applyAdModeToService();
    this.syncChrome();
    this.refreshTitle();
    this.refreshSoundButton();
    this.updateHUD(0.016, 0);

    if (this.storeRelease) {
      // 商店版：无广告、无 Mock、无同意弹窗；只保留本地单机进度
      this.save.consent = 'declined';
      this.hideConsent();
    } else if (this.save.consent === 'granted' || this.save.consent === 'declined') {
      if (this.save.consent === 'granted') this.ensureAdService();
      this.hideConsent();
    } else {
      this.showConsent();
    }
    this._started = true;
    return this;
  };

  App.prototype.cacheEls = function () {
    var ids = [
      'app', 'game-canvas', 'hud', 'hp-bar', 'hp-chunk', 'hp-fill', 'hp-text', 'stamina-bar', 'stamina-fill',
      'soul-count', 'quench-level', 'zone-chip', 'boss-bar', 'boss-chunk', 'boss-fill', 'boss-phase',
      'boss-parry', 'boss-hp-text', 'btn-sound', 'btn-codex-hud', 'btn-pause', 'combo', 'combo-num', 'combo-rank',
      'zone-banner', 'zone-banner-name', 'zone-banner-sub', 'announce', 'touch-controls', 'flask-count',
      'interact-wrap', 'interact-label', 'interact-sub', 'btn-interact',
      'screen-title', 'btn-primary', 'btn-primary-label', 'btn-primary-sub', 'btn-new-game', 'save-summary',
      'screen-death', 'death-souls', 'death-place', 'death-revives', 'death-actions', 'btn-revive', 'btn-drop-protect',
      'btn-give-up', 'revive-desc', 'revive-reason', 'drop-reason', 'death-message', 'death-sub',
      'screen-pause', 'pause-summary', 'btn-resume', 'btn-pause-codex', 'btn-pause-help', 'btn-pause-settings',
      'btn-pause-title', 'btn-pause-ngplus',
      'panel-codex', 'codex-tabs', 'codex-body',
      'panel-settings', 'setting-sound', 'setting-haptics', 'setting-ad-mode-wrap', 'setting-ad-mode', 'settings-note',
      'btn-clear-save', 'btn-settings-close',
      'panel-privacy', 'btn-privacy-enable', 'btn-privacy-disable', 'privacy-status', 'ad-metrics',
      'panel-bonfire', 'bonfire-name', 'bonfire-sub', 'bonfire-status', 'bonfire-souls', 'bonfire-quench-info',
      'btn-rest', 'btn-quench', 'btn-ngplus', 'btn-bonfire-close',
      'panel-lore', 'lore-title', 'lore-lines', 'btn-lore-close',
      'panel-tutorial', 'tutorial-title', 'tutorial-desc', 'tutorial-lines', 'btn-tutorial-close',
      'panel-victory', 'victory-title', 'victory-sub', 'victory-stats', 'btn-victory-continue', 'btn-victory-ngplus', 'btn-victory-title',
      'screen-unlock', 'unlock-kicker', 'unlock-icon', 'unlock-kind', 'unlock-name', 'unlock-desc', 'unlock-reason',
      'unlock-dots', 'btn-unlock-continue', 'unlock-continue-sub',
      'modal-confirm', 'confirm-title', 'confirm-text', 'btn-confirm-cancel', 'btn-confirm-ok',
      'modal-consent', 'btn-consent-yes', 'btn-consent-no',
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
  App.prototype.applyAdModeToService = function () {
    if (this.adService && typeof this.adService.setMode === 'function') {
      try { this.adService.setMode(this.save.settings.adSimMode || 'complete'); } catch (e) { /* ignore */ }
    }
  };

  App.prototype.ensureAdService = function () {
    if (this.storeRelease) { this.releaseAdService(); return null; }
    if (this.adService) { this.applyAdModeToService(); return this.adService; }
    try {
      this.adService = AV.createAdService({
        provider: 'auto', mode: this.save.settings.adSimMode || 'complete',
        durationMs: this.cfg.ads.mockDurationMs, doc: this.document, clock: this.clock
      });
    } catch (e) {
      this.adService = null;
    }
    return this.adService;
  };

  /* 撤回同意 / 清档时释放广告服务：Mock 销毁覆盖层与计时器；若未来接入真实 SDK，也应在此释放实例并停止后续请求 */
  App.prototype.releaseAdService = function () {
    if (this.adService) {
      try { if (typeof this.adService.destroy === 'function') this.adService.destroy(); } catch (e) { /* ignore */ }
    }
    this.adService = null;
  };

  App.prototype.showConsent = function () {
    if (this.storeRelease) return;
    this.consentOpen = true;
    this.el['modal-consent'].classList.remove('is-hidden');
    this.syncChrome();
  };

  App.prototype.hideConsent = function () {
    this.consentOpen = false;
    this.el['modal-consent'].classList.add('is-hidden');
    this.syncChrome();
  };

  App.prototype.applyConsent = function (choice) {
    if (this.storeRelease) return;
    if (choice !== 'granted' && choice !== 'declined') return;
    this.save.consent = choice;
    this.analytics.track('consent_set', { choice: choice });
    if (choice === 'granted') this.ensureAdService();
    else this.releaseAdService();
    if (this.consentOpen) this.hideConsent();
    if (this.scene === 'game' && this.mode === 'dead') this.updateDeathScreen(false);
    if (this.overlay === 'privacy') this.populatePrivacy();
    this.refreshTitle();
    this.game.saveProgress('consent');
  };

  App.prototype.getAdStatus = function (placement) {
    if (this.storeRelease) return { ok: false, reason: 'no_ads', remainingMs: 0, message: '当前版本未开放广告，可回祭坛继续。' };
    var res = placement === 'revive' ? this.game.getReviveEligibility() : this.game.getDropProtectEligibility();
    if (!res || !res.ok) return res || { ok: false, reason: 'unavailable', remainingMs: 0, message: this.cfg.ads.labels.unavailable };
    if (this.save.consent !== 'granted') {
      return { ok: false, reason: 'no_consent', remainingMs: 0, message: this.cfg.ads.labels.noConsent };
    }
    if (!this.adService) this.ensureAdService();
    if (!this.adService || !this.adService.isAvailable(placement)) {
      return { ok: false, reason: 'ad_unavailable', remainingMs: 0, message: this.cfg.ads.labels.unavailable };
    }
    return res;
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
  };

  App.prototype.setMode = function (mode) {
    this.mode = mode;
    this.syncChrome();
  };

  App.prototype.hideAllPanels = function () {
    var ids = ['screen-pause', 'panel-codex', 'panel-settings', 'panel-privacy', 'panel-bonfire', 'panel-lore', 'panel-tutorial', 'panel-victory'];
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
      if (['codex', 'settings', 'privacy'].indexOf(name) < 0) return;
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
    else if (name === 'bonfire') this.populateBonfire(opts.index);
    else if (name === 'lore') this.populateLore(opts.id);
    else if (name === 'tutorial' || name === 'help') this.populateTutorial(name === 'tutorial' && !!opts.first);
  };

  App.prototype.closeOverlay = function () {
    if (this.confirmOpen) { this.closeConfirm(); return; }
    if (!this.overlay) return;
    var name = this.overlay;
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
      this.el['save-summary'].innerHTML = '本地存档已就绪：<b>' + esc(cp.name) + '</b> · 已觉醒 <b>' + this.save.progress.unlockedSkills.length + ' / 4</b> 战技 · 成就 <b>' + achCount + ' / ' + totalAch + '</b>';
    } else {
      this.el['btn-primary-sub'].textContent = '开始新的旅程 · 单机本地存档';
      this.el['btn-new-game'].classList.add('is-hidden');
      this.el['save-summary'].textContent = this.storeRelease ? '本地存档 · 无后端 · 无广告 · 无内购' : '本地存档 · 无后端 · 无强制广告 · 当前广告为本地测试占位';
    }
    this.el['btn-new-game'].setAttribute('aria-hidden', hasJourney ? 'false' : 'true');
  };

  App.prototype._freshSave = function () {
    var fresh = AV.defaultSave(this.clock());
    fresh.consent = this.save.consent;
    fresh.settings = Object.assign({}, this.save.settings);
    fresh.ads.lastRequestAt = (this.save.ads && this.save.ads.lastRequestAt) || 0;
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
    this.save.consent = this.save.consent || 'declined';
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
    this.el['setting-ad-mode'].addEventListener('change', function () {
      var v = self.el['setting-ad-mode'].value;
      if (['complete', 'fail', 'cancel'].indexOf(v) < 0) v = 'complete';
      self.save.settings.adSimMode = v;
      self.applyAdModeToService();
      self.saveProgress('settings');
    });
    this.el['btn-clear-save'].addEventListener('click', function () { self.onClearSaveClick(); });
    this.el['btn-privacy-enable'].addEventListener('click', function () { self.applyConsent('granted'); self.audio.sfx('ui'); });
    this.el['btn-privacy-disable'].addEventListener('click', function () { self.applyConsent('declined'); self.audio.sfx('uiBack'); });

    this.el['btn-rest'].addEventListener('click', function () { self.doRest(); });
    this.el['btn-quench'].addEventListener('click', function () { self.doQuench(); });
    this.el['btn-ngplus'].addEventListener('click', function () { self.startNgPlusFromUi(); });

    this.el['btn-victory-continue'].addEventListener('click', function () { self.leaveVictory(); });
    this.el['btn-victory-ngplus'].addEventListener('click', function () { self.startNgPlusFromUi(); });
    this.el['btn-victory-title'].addEventListener('click', function () { self.returnToTitle(); });
    this.el['btn-unlock-continue'].addEventListener('click', function () { self.advanceUnlock(); });

    this.el['btn-confirm-cancel'].addEventListener('click', function () { self.closeConfirm(); });
    this.el['btn-confirm-ok'].addEventListener('click', function () { self.confirmOk(); });
    this.el['btn-consent-yes'].addEventListener('click', function () { self.audio.unlock(); self.applyConsent('granted'); });
    this.el['btn-consent-no'].addEventListener('click', function () { self.applyConsent('declined'); });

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

  App.prototype.onResize = function () {
    if (!this.renderer) return;
    this.renderer.resize();
    if (this.game) {
      this.game.setViewWidth(this.renderer.lowW);
      this.game.clampCamera();
    }
    this.syncChrome();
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
      self.showAnnounce(p.text + (p.count >= 10 ? '  ×' + p.count : ''), p.count >= 10 ? '' : (p.count >= 5 ? 'is-warn' : ''), p.count >= 10 ? 1250 : 950);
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
    g.on('rest', function () { self.showToast('info', '余火已记录', '状态回满，祭坛周期已重置，进度已保存。'); });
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
   * 死亡结算 / 广告复活流程
   * ====================================================================== */
  App.prototype.onDeath = function (payload) {
    if (this.scene !== 'game') return;
    this.overlay = null;
    this.hideAllPanels();
    this.deathArmed = false;
    this.adBusy = false;
    this._deathMsg = '';
    this.mode = 'dead';
    this.game.paused = true;
    this.input.releaseAll();
    this.stopCooldownTicker();
    if (this._deathArmTimer) clearTimeout(this._deathArmTimer);
    try { this.fsm.die(payload && payload.pendingDeath ? payload.pendingDeath : {}); } catch (e) { /* 状态机自恢复 */ }
    this.el['screen-death'].classList.remove('is-hidden');
    this.el['screen-death'].classList.remove('screen-fade');
    void this.el['screen-death'].offsetWidth;
    this.el['screen-death'].classList.add('screen-fade');
    this.el['death-message'].classList.add('is-hidden');
    this.el['death-message'].textContent = '';
    this.el['death-actions'].classList.add('is-arming');
    this.updateDeathScreen(true);
    this.syncChrome();
    var self = this;
    var armMs = this.cfg.ads.armDelayMs || 450;
    this._deathArmAt = Date.now() + armMs;
    this._deathArmTimer = setTimeout(function () {
      self._deathArmTimer = null;
      if (self.mode === 'dead' && !self.adBusy) {
        self.deathArmed = true;
        self.el['death-actions'].classList.remove('is-arming');
        self.updateDeathScreen(false);
      }
    }, armMs);
    this.startCooldownTicker();
  };

  App.prototype.hideDeath = function () {
    this.el['screen-death'].classList.add('is-hidden');
    this.el['death-actions'].classList.remove('is-arming');
    this.stopCooldownTicker();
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

  App.prototype.updateDeathScreen = function (trackOffer) {
    var pd = this.game.pendingDeath;
    if (!pd) return;
    var stats = this.save.progress.stats;
    var ads = this.save.ads;
    this.el['death-souls'].textContent = pd.carriedSouls + ' 余火';
    this.el['death-place'].textContent = (pd.zone || '灰烬回廊') + (pd.bossActive ? ' · Boss 战' : '');
    this.el['death-revives'].textContent = (ads.runRevives || 0) + ' / ' + this.cfg.ads.limits.perRun;
    if (this.storeRelease) {
      // 商店版不展示/不提供广告复活与守护；只保留“放弃并回祭坛”
      this.el['btn-revive'].disabled = true;
      this.el['btn-revive'].classList.add('is-hidden');
      this.el['btn-drop-protect'].disabled = true;
      this.el['btn-drop-protect'].classList.add('is-hidden');
      this.el['btn-give-up'].disabled = false;
      this.el['death-actions'].classList.toggle('is-arming', !this.deathArmed || this.adBusy);
      return;
    }

    var rev = this.getAdStatus('revive');
    var armed = this.deathArmed && !this.adBusy;
    var revCan = !!rev.ok && armed;
    this.el['btn-revive'].disabled = !revCan;
    this.el['revive-desc'].textContent = '恢复 50% 生命 + 满精力，原地复活并获得 1.5 秒无敌' + (pd.bossActive ? ' · Boss 保留当前血量' : ' · 已击败的小怪不会重生');
    var revReason = '';
    if (this.deathArmed && !rev.ok) revReason = rev.message || this.cfg.ads.labels.unavailable;
    this.el['revive-reason'].textContent = revReason;
    this.el['btn-revive'].classList.toggle('has-reason', !!revReason);
    this.el['btn-revive'].setAttribute('data-reason', rev.ok ? '' : (rev.reason || ''));

    var dropBtn = this.el['btn-drop-protect'];
    var showDrop = pd.carriedSouls > 0;
    dropBtn.classList.toggle('is-hidden', !showDrop);
    var drop = null, dropCan = false, dropReason = '';
    if (showDrop) {
      drop = this.getAdStatus('drop_protect');
      dropCan = !!drop.ok && armed;
      dropBtn.disabled = !dropCan;
      if (this.deathArmed && !drop.ok) dropReason = drop.message || this.cfg.ads.labels.unavailable;
      this.el['drop-reason'].textContent = dropReason;
      dropBtn.classList.toggle('has-reason', !!dropReason);
      dropBtn.setAttribute('data-reason', drop.ok ? '' : (drop.reason || ''));
    }
    var animating = !this.deathArmed || this.adBusy;
    this.el['death-actions'].classList.toggle('is-arming', animating);

    if (trackOffer) {
      this.analytics.track('ad_offer_show', {
        placement: 'revive', eligible: !!rev.ok, reason: rev.ok ? null : (rev.reason || null),
        bossActive: !!pd.bossActive, carriedSouls: pd.carriedSouls
      });
      if (showDrop && drop) {
        this.analytics.track('ad_offer_show', {
          placement: 'drop_protect', eligible: !!drop.ok, reason: drop.ok ? null : (drop.reason || null),
          bossActive: !!pd.bossActive, carriedSouls: pd.carriedSouls
        });
      }
    }
  };

  App.prototype.startCooldownTicker = function () {
    if (this.storeRelease) return;
    var self = this;
    this.stopCooldownTicker();
    this._cooldownTimer = setInterval(function () {
      if (self.scene === 'game' && self.mode === 'dead' && !self.adBusy) self.updateDeathScreen(false);
      else if (self.mode !== 'dead') self.stopCooldownTicker();
    }, 500);
  };

  App.prototype.stopCooldownTicker = function () {
    if (this._cooldownTimer) { clearInterval(this._cooldownTimer); this._cooldownTimer = null; }
  };

  App.prototype.requestRewarded = function (placement) {
    if (this.storeRelease) return;
    if (this.adBusy || this.mode !== 'dead' || !this.deathArmed) return;
    if (placement !== 'revive' && placement !== 'drop_protect') return;
    var status = this.getAdStatus(placement);
    if (!status.ok) {
      this.setDeathMessage(status.message || this.cfg.ads.labels.unavailable, true);
      return;
    }
    var svc = this.adService;
    if (!svc) {
      this.setDeathMessage(this.cfg.ads.labels.unavailable, true);
      return;
    }
    this.audio.sfx('ui');
    this.analytics.track('ad_click', { placement: placement, bossActive: !!this.game.pendingDeath.bossActive });
    var req = this.game.beginAdRequest(placement);
    if (!req.ok) {
      this.setDeathMessage(req.message || this.cfg.ads.labels.unavailable, true);
      this.updateDeathScreen(false);
      return;
    }
    try { this.fsm.beginAd(placement); }
    catch (e) {
      this.setDeathMessage(this.cfg.ads.labels.notCompleted, true);
      return;
    }
    this.analytics.track('ad_request', { placement: placement, bossActive: !!this.game.pendingDeath.bossActive });
    this.adBusy = true;
    this.adSettled = false;
    this.adPlacement = placement;
    this.setDeathMessage('', false);
    this.el['screen-death'].classList.add('is-hidden');
    this.el['touch-controls'].classList.add('is-hidden');
    this.el['interact-wrap'].classList.add('is-hidden');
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
    var errCode = (result && result.error && result.error.code) || result.reason || (kind === 'cancel' ? 'USER_CANCELLED' : 'UNKNOWN');
    if (kind === 'success') {
      this.analytics.track('ad_complete', { placement: placement });
      this.analytics.track('ad_reward_granted', { placement: placement });
      if (placement === 'revive') {
        try { this.fsm.adSuccess({ placement: placement }); } catch (e) { /* fallthrough handled below */ }
        var ok = this.game.reviveFromDeath();
        if (ok) {
          try { this.fsm.respawnComplete(); } catch (e2) { this.fsm.reset(); }
          this.finishDeathResume({ revived: true });
          this.showToast('ad', '余火重燃', '获得 50% 生命、满精力与 1.5 秒无敌。' + (this.game.bossActive ? 'Boss 保留当前血量。' : ''), 3800);
        } else {
          this.analytics.track('revive_fail', { reason: 'state_error' });
          this.fallbackToCheckpoint(placement, 'state_error');
        }
      } else {
        try { this.fsm.adSuccess({ placement: placement }); } catch (e3) { /* ignore */ }
        var pd = this.game.pendingDeath;
        var souls = pd ? pd.carriedSouls : 0;
        var ok2 = this.game.returnToCheckpointWithDropProtect();
        if (ok2) {
          try { this.fsm.respawnComplete(); } catch (e4) { this.fsm.reset(); }
          this.finishDeathResume({ checkpoint: true });
          this.showToast('ad', '余火已守护', '本次掉落的 ' + souls + ' 余火已全额返还，并已回到最近祭坛。', 4200);
        } else {
          this.fallbackToCheckpoint(placement, 'state_error');
        }
      }
    } else {
      var evt = kind === 'cancel' ? 'ad_cancel' : 'ad_fail';
      this.analytics.track(evt, { placement: placement, reason: errCode });
      if (placement === 'revive') this.analytics.track('revive_fail', { reason: errCode });
      try { if (kind === 'cancel') this.fsm.adCancel({ code: errCode }); else this.fsm.adFail({ code: errCode }); }
      catch (e5) { /* 若状态异常则仍留在死亡页，由下一步恢复 */ }
      // 失败/取消/未完成：不扣次数、不扣资源、不触发复活或守护
      this.mode = 'dead';
      this.game.state = 'dead';
      this.game.paused = true;
      this.deathArmed = true;
      this.adBusy = false;
      this.el['screen-death'].classList.remove('is-hidden');
      this.setDeathMessage(this.cfg.ads.labels.notCompleted, true);
      this.deathArmed = true;
      this.updateDeathScreen(true);
      this.syncChrome();
      this.startCooldownTicker();
      this.audio.sfx('uiBack');
    }
  };

  App.prototype.fallbackToCheckpoint = function (placement, reason) {
    // 极端状态不一致兜底：撤销本次未生效的广告奖励，按“不看广告回祭坛”处理，不扣资源
    if (placement === 'revive' && this.fsm.state === 'REVIVE') {
      // 复活已实际发生则直接恢复游玩；否则尝试回祭坛
    }
    this.analytics.track('ad_fallback', { placement: placement, reason: reason });
    try { this.fsm.reset(); } catch (e) { /* ignore */ }
    this.pendingDeath = null;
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
    this.showToast('info', '已回到祭坛', this.storeRelease ? '余火堆留在倒下的地方，可再次前往回收。' : '余火堆留在倒下的地方，可再次前往回收；本次旅程的广告复活次数未被扣除。', 3800);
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
    this.el['unlock-continue-sub'].textContent = card.kind === 'skill' && def.key ? '已装备至 ' + def.key + ' 键 · 按 Esc 或点击继续' : '按 Esc 或点击继续';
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
      ['广告复活', String(s.adRevives || 0) + ' 次'],
      ['击败无冠者', String(s.bossDefeats || 0) + ' 次']
    ];
    if (this.storeRelease) stats = stats.filter(function (row) { return row[0] !== '广告复活'; });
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
      '<div class="pause-stats"><span>余火 <b>' + (p.souls || 0) + '</b></span><span>战技 <b>' + p.unlockedSkills.length + ' / 4</b></span><span>死亡 <b>' + (stats.deaths || 0) + '</b></span>' + (this.storeRelease ? '' : '<span>本次复活 <b>' + (this.save.ads.runRevives || 0) + ' / ' + this.cfg.ads.limits.perRun + '</b></span>') + '</div>';
    this.el['btn-pause-ngplus'].classList.toggle('is-hidden', !p.bossDefeated);
  };

  App.prototype.populateSettings = function () {
    this.el['setting-sound'].checked = this.save.settings.sound !== false;
    this.el['setting-haptics'].checked = this.save.settings.haptics !== false;
    if (this.storeRelease) {
      this.el['setting-ad-mode-wrap'].classList.add('is-hidden');
      this.el['settings-note'].textContent = (this.storage.isAvailable() ? '本地存档可用。' : '当前浏览器限制本地存储：进度只会保留在本次会话内存中。') + ' 当前版本无广告、无内购。';
      return;
    }
    var mode = this.save.settings.adSimMode || 'complete';
    this.el['setting-ad-mode'].value = ['complete', 'fail', 'cancel'].indexOf(mode) >= 0 ? mode : 'complete';
    var provider = this.adProviderName();
    var isMock = provider === 'mock' || (provider === 'none' && this.save.consent !== 'granted');
    this.el['setting-ad-mode-wrap'].classList.toggle('is-hidden', !isMock);
    var note = [];
    if (provider === 'mock') note.push('当前广告提供方：本地测试占位（Mock），不是真实 TapTap 广告，不产生任何收益。');
    else if (provider === 'taptap') note.push('已检测到 TapTap 激励视频 SDK（当前环境未完成真机验证，请以真机测试为准）。');
    else note.push('广告尚未启用：在“隐私与广告”中同意后才会初始化本地测试广告服务。');
    note.push(this.storage.isAvailable() ? '本地存档可用。' : '当前浏览器限制本地存储：进度只会保留在本次会话内存中。');
    this.el['settings-note'].textContent = note.join(' ');
  };

  App.prototype.onClearSaveClick = function () {
    var self = this;
    this.openConfirm({
      title: '清除本地存档？',
      text: this.storeRelease ? '这会删除本地进度、技能/成就、统计、本地埋点与设置，并回到初始状态。此操作不可撤销。' : '这会删除本地进度、技能/成就、广告计数、本地广告埋点与设置，并回到首次进入状态（需要重新选择隐私与广告同意）。此操作不可撤销。',
      okLabel: '确认清除',
      onOk: function () { self.clearLocalData(); }
    });
  };

  App.prototype.clearLocalData = function () {
    try { if (this.storage && this.storage.clear) this.storage.clear(); } catch (e) { /* ignore */ }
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
    if (this.storeRelease) this.save.consent = 'declined';
    this.game.bindSave(this.save);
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
    if (this.storeRelease) this.hideConsent(); else this.showConsent();
  };

  App.prototype.populatePrivacy = function () {
    if (this.storeRelease) {
      if (this.el['privacy-status']) this.el['privacy-status'].textContent = '当前版本：单机离线，无广告、无内购、不收集个人信息。';
      return;
    }
    var c = this.save.consent;
    var status = c === 'granted'
      ? '当前状态：已同意并启用激励广告（' + (this.adProviderName() === 'taptap' ? 'TapTap SDK / 未真机验证' : '本地测试占位 Mock') + '）。'
      : (c === 'declined' ? '当前状态：仅游玩（已停用广告）。死亡后可正常回祭坛，游戏可完整通关。' : '当前状态：尚未选择。');
    this.el['privacy-status'].textContent = status;
    this.el['btn-privacy-enable'].classList.toggle('btn-primary', c === 'granted');
    this.el['btn-privacy-enable'].classList.toggle('btn-ghost', c !== 'granted');
    this.el['btn-privacy-disable'].classList.toggle('btn-primary', c === 'declined');
    this.el['btn-privacy-disable'].classList.toggle('btn-ghost', c !== 'declined');
    this.el['ad-metrics'].innerHTML = this.buildAdMetricsHtml();
  };

  App.prototype.buildAdMetricsHtml = function () {
    var s = this.analytics.summary();
    var t = s.totals, r = s.revive;
    function row(k, v) { return '<div class="m-row"><span>' + esc(k) + '</span><b>' + esc(v) + '</b></div>'; }
    function rate(v) { return v === null || v === undefined ? '—' : v + '%'; }
    return '' +
      row('广告展示次数（复活）', r.offers) +
      row('广告点击次数', r.clicks) +
      row('广告请求次数', r.requests) +
      row('完整观看次数', r.completes) +
      row('取消 / 失败次数', r.cancels + ' / ' + r.fails) +
      row('复活成功次数', r.successes) +
      row('复活成功率（按请求）', rate(r.successRateByRequest)) +
      row('复活成功率（按展示）', rate(r.successRateByOffer)) +
      '<div class="m-sep"></div>' +
      row('守护余火成功次数', s.dropProtect.successes) +
      row('死亡次数', t.deaths) +
      row('曾复活后再次回访会话', s.retention.sessionsAfterRevive) +
      row('本地总会话数', t.sessions) +
      row('成就解锁 / Boss 击败', t.achievementsUnlocked + ' / ' + t.bossDefeats) +
      '<div class="m-sep"></div>' +
      '<div class="metrics-note">本地口径，仅存于本机；真实留存与广告收益需后续接入合规统计/后端归因。</div>';
  };

  App.prototype.populateBonfire = function (index) {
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
    // 已读碑文/技能解锁状态可在此处一览（不占额外空间）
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
    var lines = this.cfg.tutorial.lines;
    var html = '';
    for (var i = 0; i < lines.length; i++) html += '<li>' + esc(lines[i]) + '</li>';
    html += '<li>格挡与弹反：按住 <b>L</b> 是格挡；在敌人攻击命中前的一瞬按下 <b>L</b> 触发弹反，使敌人露出破绽并强化你的下一击。</li>';
    html += this.storeRelease
      ? '<li>死亡后余火会留在原地，可回祭坛重整或再次前往回收；所有技能与印记都只能靠游戏内成就、强敌与挑战解锁。</li>'
      : '<li>广告只提供可选的复活与守护掉落；不看广告也能完整通关，所有技能与印记都只能靠游戏内成就、强敌与挑战解锁。</li>';
    this.el['tutorial-lines'].innerHTML = html;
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

    // 技能冷却 / 锁定 / 精力不足
    var btns = el.skillButtons;
    for (var i = 0; i < btns.length; i++) {
      var btn = btns[i];
      var sid = btn.getAttribute('data-skill-id');
      var def = this.cfg.skills[sid];
      if (!def) continue;
      var unlocked = this.game.hasSkill(sid);
      btn.classList.toggle('is-locked', !unlocked);
      btn.setAttribute('aria-disabled', unlocked ? 'false' : 'true');
      var cd = unlocked ? (p.cooldowns[sid] || 0) : 0;
      var cooling = cd > 0.001;
      btn.classList.toggle('is-cooling', cooling);
      var cdEl = btn.querySelector('.skill-cd');
      if (cdEl) cdEl.textContent = cooling ? String(Math.ceil(cd)) : '';
      var mask = btn.querySelector('.cd-mask');
      if (mask) mask.style.height = cooling ? (clamp(cd / def.cooldown, 0, 1) * 100).toFixed(1) + '%' : '0%';
      btn.classList.toggle('is-nopower', unlocked && !cooling && p.stamina < def.stamina);
    }
    var flaskText = '×' + p.flasks;
    if (this._lastHud.flask !== flaskText) { el['flask-count'].textContent = flaskText; this._lastHud.flask = flaskText; }
    var healBtn = el['touch-controls'].querySelector('.heal-btn');
    if (healBtn) healBtn.classList.toggle('is-empty', p.flasks <= 0);

    // 连击
    var c = this.game.combo;
    var showCombo = this.mode === 'playing' && c.count >= 2;
    el.combo.classList.toggle('is-hidden', !showCombo);
    if (showCombo) {
      if (this._lastComboShown !== c.count) {
        el['combo-num'].textContent = String(c.count);
        var rank = c.count >= 20 ? '不熄之怒' : (c.count >= 10 ? '烈焰缠身' : (c.count >= 5 ? '余火渐盛' : '余火'));
        el['combo-rank'].textContent = rank;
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
