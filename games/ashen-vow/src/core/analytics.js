/*
 * 本地广告/留存埋点（无后端，纯 localStorage；不向任何服务器发送数据）
 * 事件名：session_start / ad_offer_show / ad_click / ad_request / ad_complete / ad_fail / ad_cancel
 *        ad_reward_granted / revive_success / revive_offer_dismissed / drop_protect_success
 *        checkpoint_return / player_death / enemy_kill / skill_unlock / passive_unlock
 *        achievement_unlock / boss_start / boss_phase / boss_defeat / lore_collect / quench
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  function safeParse(str) {
    try { return JSON.parse(str); } catch (e) { return null; }
  }

  function Analytics(options) {
    options = options || {};
    this.key = options.key || (AV.CONFIG && AV.CONFIG.analyticsKey) || 'ashen_vow_analytics_v1';
    this.now = options.now || function () { return Date.now(); };
    this.maxEvents = options.maxEvents || 300;
    this.adapter = options.adapter || null;
    if (!this.adapter) {
      try {
        if (typeof global.localStorage !== 'undefined') this.adapter = global.localStorage;
      } catch (e) { this.adapter = null; }
    }
    this.data = this._load();
  }

  Analytics.prototype._blank = function () {
    return {
      version: 1,
      createdAt: this.now(),
      updatedAt: this.now(),
      counters: {},
      events: [],
      flags: { sessions: 0, revivedSinceLastSession: false, lastSessionAt: 0 }
    };
  };

  Analytics.prototype._load = function () {
    if (!this.adapter) return this._blank();
    try {
      var raw = this.adapter.getItem(this.key);
      if (!raw) return this._blank();
      var parsed = safeParse(raw);
      if (!parsed || typeof parsed !== 'object') return this._blank();
      var blank = this._blank();
      var data = {
        version: 1,
        createdAt: parsed.createdAt || blank.createdAt,
        updatedAt: parsed.updatedAt || blank.updatedAt,
        counters: (parsed.counters && typeof parsed.counters === 'object') ? parsed.counters : {},
        events: Array.isArray(parsed.events) ? parsed.events.slice(-this.maxEvents) : [],
        flags: {
          sessions: Number(parsed.flags && parsed.flags.sessions) || 0,
          revivedSinceLastSession: !!(parsed.flags && parsed.flags.revivedSinceLastSession),
          lastSessionAt: Number(parsed.flags && parsed.flags.lastSessionAt) || 0
        }
      };
      return data;
    } catch (e) {
      return this._blank();
    }
  };

  Analytics.prototype._persist = function () {
    if (!this.adapter) return false;
    try {
      this.adapter.setItem(this.key, JSON.stringify(this.data));
      return true;
    } catch (e) { return false; }
  };

  Analytics.prototype._bump = function (key, amount) {
    var c = this.data.counters;
    c[key] = (Number(c[key]) || 0) + (amount === undefined ? 1 : amount);
  };

  Analytics.prototype.track = function (name, props) {
    try {
      props = props || {};
      var evt = { t: this.now(), name: name };
      for (var k in props) {
        if (Object.prototype.hasOwnProperty.call(props, k) && props[k] !== undefined) evt[k] = props[k];
      }
      this.data.events.push(evt);
      if (this.data.events.length > this.maxEvents) {
        this.data.events.splice(0, this.data.events.length - this.maxEvents);
      }
      this._bump(name);
      if (props.placement) this._bump(name + ':' + props.placement);
      if (name === 'ad_offer_show') {
        if (props.eligible) this._bump('ad_offer_eligible:' + (props.placement || 'unknown'));
        else this._bump('ad_offer_ineligible:' + (props.placement || 'unknown'));
      }
      if (name === 'session_start') {
        if (this.data.flags.sessions > 0) this._bump('session_returning');
        if (this.data.flags.revivedSinceLastSession) this._bump('session_after_revive');
        this.data.flags.revivedSinceLastSession = false;
        this.data.flags.sessions += 1;
        this.data.flags.lastSessionAt = this.now();
      }
      if (name === 'revive_success') this.data.flags.revivedSinceLastSession = true;
      this.data.updatedAt = this.now();
      this._persist();
    } catch (e) { /* 埋点永不阻断游戏 */ }
    return this;
  };

  Analytics.prototype.count = function (key) {
    return Number(this.data.counters[key]) || 0;
  };

  Analytics.prototype.events = function (name) {
    if (!name) return this.data.events.slice();
    return this.data.events.filter(function (e) { return e.name === name; });
  };

  Analytics.prototype.summary = function () {
    var self = this;
    function rate(a, b) { return b > 0 ? Math.round((a / b) * 1000) / 10 : null; }
    function funnel(placement) {
      var offers = self.count('ad_offer_show:' + placement);
      var eligibleOffers = self.count('ad_offer_eligible:' + placement);
      var clicks = self.count('ad_click:' + placement);
      var requests = self.count('ad_request:' + placement);
      var completes = self.count('ad_complete:' + placement);
      var fails = self.count('ad_fail:' + placement);
      var cancels = self.count('ad_cancel:' + placement);
      var rewards = self.count('ad_reward_granted:' + placement);
      var successes = placement === 'revive' ? self.count('revive_success')
        : (placement === 'drop_protect' ? self.count('drop_protect_success')
          : (self.count('altar_blessing_success') || self.count('blessing_success')));
      return {
        offers: offers, eligibleOffers: eligibleOffers, clicks: clicks, requests: requests,
        completes: completes, fails: fails, cancels: cancels, rewards: rewards, successes: successes,
        completeRateByRequest: rate(completes, requests),
        successRateByRequest: rate(successes, requests),
        successRateByOffer: rate(successes, offers),
        rewardRate: rate(rewards, completes)
      };
    }
    var revive = funnel('revive');
    var drop = funnel('drop_protect');
    return {
      totals: {
        adOffers: self.count('ad_offer_show'),
        adClicks: self.count('ad_click'),
        adRequests: self.count('ad_request'),
        adCompletes: self.count('ad_complete'),
        adFails: self.count('ad_fail'),
        adCancels: self.count('ad_cancel'),
        adRewards: self.count('ad_reward_granted'),
        reviveSuccesses: self.count('revive_success'),
        dropProtectSuccesses: self.count('drop_protect_success'),
        altarBlessingSuccesses: self.count('altar_blessing_success') || self.count('blessing_success'),
        rekindleSuccesses: self.count('rekindle_success'),
        deaths: self.count('player_death'),
        sessions: self.count('session_start'),
        returningSessions: self.count('session_returning'),
        sessionsAfterRevive: self.count('session_after_revive'),
        skillsUnlocked: self.count('skill_unlock'),
        achievementsUnlocked: self.count('achievement_unlock'),
        bossDefeats: self.count('boss_defeat')
      },
      revive: revive,
      dropProtect: drop,
      altarBlessing: funnel('altar_blessing'),
      retention: {
        sessions: self.count('session_start'),
        returningSessions: self.count('session_returning'),
        returningRate: rate(self.count('session_returning'), Math.max(0, self.count('session_start') - 1)),
        sessionsAfterRevive: self.count('session_after_revive'),
        afterReviveReturnRate: rate(self.count('session_after_revive'), Math.max(0, self.count('revive_success'))),
        note: '本地口径：sessionsAfterRevive 表示“上次会话曾广告复活、本次又回来”的会话数；非线上真实留存，无后端归因。'
      },
      counters: JSON.parse(JSON.stringify(self.data.counters)),
      recentEvents: self.data.events.slice(-60)
    };
  };

  Analytics.prototype.clear = function () {
    this.data = this._blank();
    this._persist();
  };

  AV.Analytics = Analytics;
  if (typeof module !== 'undefined' && module.exports) module.exports = Analytics;
})(typeof window !== 'undefined' ? window : globalThis);
