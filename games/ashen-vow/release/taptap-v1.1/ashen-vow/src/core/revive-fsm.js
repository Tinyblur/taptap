/*!
 * 《余火誓约 EMBER VOW》复活状态机（经典脚本，无 import/export，统一挂载到 globalThis.AV）
 *
 * 状态：
 *   ALIVE ──die()──▶ DEAD ──(自动)──▶ OFFER_REVIVE
 *   OFFER_REVIVE ──beginAd(placement)──▶ AD_PLAYING
 *   AD_PLAYING ──adSuccess()──▶ REVIVE（revive） / CHECKPOINT（drop_protect）
 *   AD_PLAYING ──adFail()/adCancel()──▶ OFFER_REVIVE（保留 offer，记录 error）
 *   OFFER_REVIVE | DEAD ──chooseCheckpoint(payload)──▶ CHECKPOINT
 *   REVIVE | CHECKPOINT ──respawnComplete()──▶ ALIVE
 *   任意状态 ──reset()──▶ ALIVE
 *
 * 本模块只负责状态与上下文；计费/冷却由 AdPolicy 负责，
 * 扣资源/发奖由调用方在观察到成功迁移（REVIVE / CHECKPOINT）后再做。
 */
(function (global) {
  'use strict';

  var AV = global.AV = global.AV || {};

  var REVIVE_STATES = {
    ALIVE: 'ALIVE',
    DEAD: 'DEAD',
    OFFER_REVIVE: 'OFFER_REVIVE',
    AD_PLAYING: 'AD_PLAYING',
    REVIVE: 'REVIVE',
    CHECKPOINT: 'CHECKPOINT',
    AD_BLESSING: 'AD_BLESSING'
  };

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function emptyContext() {
    return { offer: null, ad: null, result: null, error: null };
  }

  function ReviveFSM(options) {
    options = options || {};
    this.onChange = typeof options.onChange === 'function' ? options.onChange : null;
    this._now = typeof options.now === 'function' ? options.now : function () { return Date.now(); };
    this.state = REVIVE_STATES.ALIVE;
    this.history = [];
    this.context = emptyContext();
    this._lastOnChangeError = null;
  }

  // 非法迁移：抛错信息包含 from / to / event，且不改变任何状态。
  ReviveFSM.prototype._illegal = function (event, to) {
    throw new Error('ReviveFSM 非法迁移：from=' + this.state + ' to=' + to + ' event=' + event);
  };

  // 先更新状态、上下文与 history，再调用 onChange；onChange 抛错不会破坏状态一致性。
  ReviveFSM.prototype._commit = function (to, event) {
    var from = this.state;
    this.state = to;
    this.history.push({ from: from, to: to, event: event, at: this._now() });
    if (this.onChange) {
      this._lastOnChangeError = null;
      try {
        this.onChange({ from: from, to: to, event: event, context: this.context });
      } catch (err) {
        this._lastOnChangeError = err;
      }
    }
  };

  // 1. 玩家死亡：仅 ALIVE → DEAD → OFFER_REVIVE（两次迁移、两次 onChange）。
  ReviveFSM.prototype.die = function (payload) {
    if (this.state !== REVIVE_STATES.ALIVE) {
      this._illegal('die', REVIVE_STATES.OFFER_REVIVE);
    }
    if (payload === undefined) payload = {};
    this.context.offer = payload;
    this.context.ad = null;
    this.context.result = null;
    this.context.error = null;
    this._commit(REVIVE_STATES.DEAD, 'die');
    this._commit(REVIVE_STATES.OFFER_REVIVE, 'offer');
    return this.state;
  };

  // 2. 开始播放广告：仅 OFFER_REVIVE → AD_PLAYING；placement 仅 revive / drop_protect。
  ReviveFSM.prototype.beginAd = function (placement) {
    if (this.state !== REVIVE_STATES.OFFER_REVIVE) {
      this._illegal('beginAd', REVIVE_STATES.AD_PLAYING);
    }
    if (placement !== 'revive' && placement !== 'drop_protect') {
      throw new Error(
        'ReviveFSM 非法广告位：placement=' + placement +
        '（仅支持 revive / drop_protect）；from=' + this.state +
        ' to=' + REVIVE_STATES.AD_PLAYING + ' event=beginAd'
      );
    }
    this.context.ad = { placement: placement };
    this.context.error = null;
    this._commit(REVIVE_STATES.AD_PLAYING, 'beginAd');
    return this.state;
  };

  // 3. 广告成功：仅 AD_PLAYING；revive → REVIVE，drop_protect → CHECKPOINT。
  ReviveFSM.prototype.adSuccess = function (result) {
    if (this.state !== REVIVE_STATES.AD_PLAYING) {
      this._illegal('adSuccess', REVIVE_STATES.REVIVE);
    }
    var placement = this.context.ad && this.context.ad.placement;
    if (placement === 'revive') {
      this.context.result = { outcome: 'revive', reason: 'ad' };
      this._commit(REVIVE_STATES.REVIVE, 'adSuccess');
    } else if (placement === 'drop_protect') {
      this.context.result = { outcome: 'checkpoint', reason: 'drop_protected' };
      this._commit(REVIVE_STATES.CHECKPOINT, 'adSuccess');
    } else {
      this._illegal('adSuccess', REVIVE_STATES.REVIVE);
    }
    return this.state;
  };

  function makeAdErrorHandler(kind, event) {
    return function (result) {
      if (this.state !== REVIVE_STATES.AD_PLAYING) {
        this._illegal(event, REVIVE_STATES.OFFER_REVIVE);
      }
      var error = { kind: kind };
      if (result && typeof result === 'object') {
        for (var key in result) {
          if (hasOwn(result, key)) error[key] = result[key];
        }
      }
      this.context.error = error;
      this.context.ad = null;
      this._commit(REVIVE_STATES.OFFER_REVIVE, event);
      return this.state;
    };
  }

  // 4. 广告失败/取消：仅 AD_PLAYING → OFFER_REVIVE；保留 offer，清空 ad。
  ReviveFSM.prototype.adFail = makeAdErrorHandler('fail', 'adFail');
  ReviveFSM.prototype.adCancel = makeAdErrorHandler('cancel', 'adCancel');

  // 5. 选择在祭坛复活：仅 OFFER_REVIVE / DEAD → CHECKPOINT。
  ReviveFSM.prototype.chooseCheckpoint = function (payload) {
    if (this.state !== REVIVE_STATES.OFFER_REVIVE && this.state !== REVIVE_STATES.DEAD) {
      this._illegal('chooseCheckpoint', REVIVE_STATES.CHECKPOINT);
    }
    var result = { outcome: 'checkpoint', reason: 'player_choice' };
    if (payload && typeof payload === 'object') {
      for (var key in payload) {
        if (hasOwn(payload, key)) result[key] = payload[key];
      }
    }
    this.context.result = result;
    this.context.ad = null;
    this.context.error = null;
    this._commit(REVIVE_STATES.CHECKPOINT, 'chooseCheckpoint');
    return this.state;
  };

  // 6. 复活/回到祭坛完成：仅 REVIVE / CHECKPOINT → ALIVE。
  ReviveFSM.prototype.respawnComplete = function () {
    if (this.state !== REVIVE_STATES.REVIVE && this.state !== REVIVE_STATES.CHECKPOINT) {
      this._illegal('respawnComplete', REVIVE_STATES.ALIVE);
    }
    this.context.ad = null;
    this.context.result = null;
    this.context.error = null;
    this._commit(REVIVE_STATES.ALIVE, 'respawnComplete');
    return this.state;
  };


  // 8. 祭坛祝祷：仅 ALIVE → AD_BLESSING，成功/失败/取消都回到 ALIVE。
  ReviveFSM.prototype.beginBlessing = function () {
    if (this.state !== REVIVE_STATES.ALIVE) {
      this._illegal('beginBlessing', REVIVE_STATES.AD_BLESSING);
    }
    this.context.ad = { placement: 'altar_blessing' };
    this.context.error = null;
    this.context.result = null;
    this._commit(REVIVE_STATES.AD_BLESSING, 'beginBlessing');
    return this.state;
  };
  ReviveFSM.prototype.blessingSuccess = function (result) {
    if (this.state !== REVIVE_STATES.AD_BLESSING) {
      this._illegal('blessingSuccess', REVIVE_STATES.ALIVE);
    }
    var out = { outcome: 'blessing', placement: 'altar_blessing', reason: 'ad' };
    if (result && typeof result === 'object') {
      for (var key in result) {
        if (hasOwn(result, key)) out[key] = result[key];
      }
    }
    this.context.result = out;
    this.context.ad = null;
    this._commit(REVIVE_STATES.ALIVE, 'blessingSuccess');
    return this.state;
  };
  function makeBlessingErrorHandler(kind, event) {
    return function (result) {
      if (this.state !== REVIVE_STATES.AD_BLESSING) {
        this._illegal(event, REVIVE_STATES.ALIVE);
      }
      var error = { kind: kind };
      if (result && typeof result === 'object') {
        for (var key in result) {
          if (hasOwn(result, key)) error[key] = result[key];
        }
      }
      this.context.error = error;
      this.context.ad = null;
      this._commit(REVIVE_STATES.ALIVE, event);
      return this.state;
    };
  }
  ReviveFSM.prototype.blessingFail = makeBlessingErrorHandler('fail', 'blessingFail');
  ReviveFSM.prototype.blessingCancel = makeBlessingErrorHandler('cancel', 'blessingCancel');

  // 7. 重置：任意状态 → ALIVE，清空 context（history 记录 event='reset'）。
  ReviveFSM.prototype.reset = function () {
    this.context.offer = null;
    this.context.ad = null;
    this.context.result = null;
    this.context.error = null;
    this._commit(REVIVE_STATES.ALIVE, 'reset');
    return this.state;
  };

  AV.REVIVE_STATES = REVIVE_STATES;
  AV.ReviveFSM = ReviveFSM;
})(typeof window !== 'undefined' ? window : globalThis);
