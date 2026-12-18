/**
 * game.js — 对局引擎（状态机 + 规则编排），浏览器端使用。
 *
 * 只依赖 core/*（纯逻辑）：generator（生成）、occlusion（遮挡）、slot（卡槽/临时区）、
 * items（道具规则）、stars（星级）、storage（存档）。
 * 渲染与 DOM 通过 deps 回调注入，引擎自身不触碰 Canvas/DOM。
 *
 * 规则要点（GDD）：
 * - 点击未遮挡的牌 → 入槽（归组）→ 3 同立即消除（先消后判）；
 * - 牌堆清空（槽与临时区也空）→ 胜利；槽满 7 且无 3 可消 → 失败；
 * - 撤销仅回退最近一步且该步未触发消除；洗牌保持各类型总数；
 * - 提示按「可点+卡槽中同类型 ≥2」优先；移出把槽前 3 张移入容量 3 的临时区。
 */
(function (root) {
  'use strict';
  const DDX = (root.DDX = root.DDX || {});
  const { Occlusion, Slot, Items, Stars, Generator, Rng } = DDX;

  const TEMP_CAPACITY = 3;
  const HINT_DURATION = 3000; // 提示高亮持续 3s
  const SHAKE_DURATION = 280; // 不可点牌抖动反馈

  class GameEngine {
    /**
     * @param {object} deps { storage: DDX.Storage 实例, audio, seed?, onEvent(evt) }
     */
    constructor(deps) {
      this.deps = deps || {};
      this.audio = this.deps.audio || null;
      this.storage = this.deps.storage || null;
      this.onEvent = this.deps.onEvent || function () {};
      this.rng = Rng.makeRng(this.deps.seed);
      this.reset('idle');
    }

    reset(status) {
      this.status = status || 'idle'; // idle | playing | won | lost
      this.config = null;
      this.levelId = 0;
      this.tiles = [];
      this.byId = new Map();
      this.slot = Slot.create(Slot.CAPACITY);
      this.temp = [];
      this.items = { undo: 0, shuffle: 0, hint: 0, out: 0 };
      this.itemsUsed = 0;
      this.history = [];
      this.covered = new Set();
      this.hint = null; // { tileId, until }
      this.bounds = { Gw: 10, Gh: 10 };
      this.pileCount = 0;
      this.starsEarned = 0;
    }

    // ---------------------------------------------------------------- 关卡

    /** 开始一局（按关卡配置生成牌堆）。配置格式见 GDD 3.6。 */
    startLevel(config) {
      this.reset('playing');
      this.config = config;
      this.levelId = config.level;
      const gen = Generator.generateLevel(config, { rng: this.rng });
      this.tiles = gen.tiles.map((t) => Object.assign(t, { state: 'pile', fx: null }));
      this.byId = new Map(this.tiles.map((t) => [t.id, t]));
      this.pileCount = this.tiles.length;
      this.bounds = { Gw: gen.meta.Gw, Gh: gen.meta.Gh };
      this.items = Object.assign({ undo: 0, shuffle: 0, hint: 0, out: 0 }, config.items);
      this.recomputeCovered();
      this.emit({ type: 'levelStart', level: this.levelId, tiles: this.tiles.length });
      return this.tiles.length;
    }

    /** 退出当前对局回主界面（放弃进度） */
    quitToMenu() {
      this.reset('idle');
      this.emit({ type: 'quit' });
    }

    // ---------------------------------------------------------------- 查询

    get state() {
      return {
        status: this.status,
        levelId: this.levelId,
        pileCount: this.pileCount,
        slotTypes: this.slot.tiles.map((t) => t.type),
        tempTypes: this.temp.map((t) => t.type),
        items: Object.assign({}, this.items),
        itemsUsed: this.itemsUsed,
        coveredCount: this.covered.size,
        starsEarned: this.starsEarned,
        hintTileId: this.hint ? this.hint.tileId : null,
      };
    }

    pileTiles() {
      return this.tiles.filter((t) => t.state === 'pile');
    }

    clickableTiles() {
      return this.pileTiles().filter((t) => !this.covered.has(t.id));
    }

    tileById(id) {
      return this.byId.get(id) || null;
    }

    // ---------------------------------------------------------------- 交互

    /**
     * 点击牌堆中的一张牌。
     * @returns {{ok:boolean, reason?:string, eliminated?:Array}}
     */
    tapPileTile(id) {
      if (this.status !== 'playing') return { ok: false, reason: 'notPlaying' };
      const tile = this.tileById(id);
      if (!tile || tile.state !== 'pile') return { ok: false, reason: 'notInPile' };
      if (this.covered.has(id)) {
        // GDD 4.2：不可点牌无响应（给轻微抖动反馈），不消耗任何东西
        tile.shakeUntil = now() + SHAKE_DURATION;
        this.emit({ type: 'rejected', tileId: id, reason: 'covered' });
        return { ok: false, reason: 'covered' };
      }
      this.clearHint();
      const res = Slot.insert(this.slot, tile);
      tile.state = 'slot';
      tile.fx = { kind: 'fly', from: 'pile', start: now() };
      this.history.push({ tileId: id, eliminated: res.eliminated });
      this.pileCount--;
      this.recomputeCovered();
      this.playSound('click');
      if (res.eliminated.length > 0) {
        this.markVanish(res.eliminated.map((t, i) => ({ tile: t, at: res.eliminatedAt[i] })), 'slot');
        this.playSound('match');
        this.emit({ type: 'eliminated', tiles: res.eliminated.map((t) => t.id) });
      }
      this.emit({ type: 'moved', tileId: id });
      this.checkEnd();
      return { ok: true, eliminated: res.eliminated };
    }

    /** 点击临时区中的一张牌 → 移回卡槽 */
    tapTempTile(id) {
      if (this.status !== 'playing') return { ok: false, reason: 'notPlaying' };
      const idx = this.temp.findIndex((t) => t.id === id);
      if (idx < 0) return { ok: false, reason: 'notInTemp' };
      const tile = this.temp[idx];
      this.temp.splice(idx, 1);
      const res = Slot.insert(this.slot, tile);
      tile.state = 'slot';
      tile.fx = { kind: 'fly', from: 'temp', fromTempIndex: idx, start: now() };
      this.playSound('click');
      if (res.eliminated.length > 0) {
        this.markVanish(res.eliminated.map((t, i) => ({ tile: t, at: res.eliminatedAt[i] })), 'slot');
        this.playSound('match');
        this.emit({ type: 'eliminated', tiles: res.eliminated.map((t) => t.id) });
      }
      this.checkEnd();
      return { ok: true, eliminated: res.eliminated };
    }

    /**
     * 使用道具。name: undo | shuffle | hint | out
     * @returns {{ok:boolean, reason?:string}}
     */
    useItem(name) {
      if (this.status !== 'playing') return { ok: false, reason: 'notPlaying' };
      switch (name) {
        case 'undo':
          return this.useUndo();
        case 'shuffle':
          return this.useShuffle();
        case 'hint':
          return this.useHint();
        case 'out':
          return this.useOut();
        default:
          return { ok: false, reason: 'unknownItem' };
      }
    }

    itemAvailability(name) {
      const charges = this.items[name];
      if (charges === undefined) return { usable: false, reason: 'unknownItem' };
      if (this.status !== 'playing') return { usable: false, reason: 'notPlaying' };
      if (charges <= 0) return { usable: false, reason: 'noCharge' };
      switch (name) {
        case 'undo':
          if (!Items.canUndo(this.history)) return { usable: false, reason: 'notUndoable' };
          return { usable: true };
        case 'shuffle':
          if (this.pileCount < 2) return { usable: false, reason: 'nothingToShuffle' };
          return { usable: true };
        case 'hint':
          if (this.clickableTiles().length === 0) return { usable: false, reason: 'noClickable' };
          return { usable: true };
        case 'out':
          if (!Items.canUseOut(charges, this.slot.tiles.length, this.temp.length, TEMP_CAPACITY))
            return { usable: false, reason: 'outUnavailable' };
          return { usable: true };
      }
    }

    useUndo() {
      if (!Items.canUndo(this.history)) return { ok: false, reason: 'notUndoable' };
      if (this.items.undo <= 0) return { ok: false, reason: 'noCharge' };
      const entry = this.history.pop();
      const tile = this.tileById(entry.tileId);
      // 从卡槽或临时区（边缘：入槽后又用「移出」移走）移回牌堆原位
      const si = this.slot.tiles.indexOf(tile);
      if (si >= 0) this.slot.tiles.splice(si, 1);
      const ti = this.temp.indexOf(tile);
      if (ti >= 0) this.temp.splice(ti, 1);
      tile.state = 'pile';
      tile.fx = null;
      this.pileCount++;
      this.recomputeCovered();
      this.consumeCharge('undo');
      this.clearHint();
      this.emit({ type: 'undone', tileId: tile.id });
      return { ok: true };
    }

    useShuffle() {
      if (this.items.shuffle <= 0) return { ok: false, reason: 'noCharge' };
      const pile = this.pileTiles();
      if (pile.length < 2) return { ok: false, reason: 'nothingToShuffle' };
      Items.shuffleTypes(pile, this.rng);
      this.consumeCharge('shuffle');
      this.clearHint();
      this.playSound('click');
      this.emit({ type: 'shuffled' });
      return { ok: true };
    }

    useHint() {
      if (this.items.hint <= 0) return { ok: false, reason: 'noCharge' };
      const clickable = this.clickableTiles();
      if (clickable.length === 0) return { ok: false, reason: 'noClickable' };
      const target = Items.computeHint(clickable, this.slot.tiles);
      this.hint = { tileId: target.id, until: now() + HINT_DURATION };
      this.consumeCharge('hint');
      this.emit({ type: 'hint', tileId: target.id });
      return { ok: true, tileId: target.id };
    }

    useOut() {
      if (this.items.out <= 0) return { ok: false, reason: 'noCharge' };
      if (!Items.canUseOut(this.items.out, this.slot.tiles.length, this.temp.length, TEMP_CAPACITY))
        return { ok: false, reason: 'outUnavailable' };
      const k = Items.outMoveCount(this.slot.tiles.length, this.temp.length, TEMP_CAPACITY);
      const frontTiles = this.slot.tiles.slice(0, k);
      const moved = frontTiles.map((tile, i) => ({ tile, slotIndex: i }));
      Slot.removeFront(this.slot, k);
      for (const m of moved) {
        m.tile.state = 'temp';
        m.tile.fx = { kind: 'fly', from: 'slot', fromSlotIndex: m.slotIndex, start: now() };
        this.temp.push(m.tile);
      }
      // 临时区内集齐 3 张相同同样消除（GDD 3.4）
      const eliminated = Slot.settleTemp(this.temp);
      if (eliminated.length > 0) {
        this.markVanish(eliminated, 'temp');
        this.playSound('match');
      }
      this.consumeCharge('out');
      this.clearHint();
      this.playSound('click');
      this.emit({ type: 'outMoved', tiles: moved.map((m) => m.tile.id) });
      this.checkEnd();
      return { ok: true, moved: moved.map((m) => m.tile.id) };
    }

    // ---------------------------------------------------------------- 内部

    /**
     * 标记消除：牌进入 gone 状态并挂消失动画（向消除组锚点聚拢缩小）。
     * @param {Array<{tile:object, at:number}>} list 被消牌及其消除前下标
     * @param {'slot'|'temp'} where
     */
    markVanish(list, where) {
      let anchor = Infinity;
      for (const e of list) anchor = Math.min(anchor, e.at);
      list.forEach((e, i) => {
        e.tile.state = 'gone';
        e.tile.fx = { kind: 'vanish', where, at: e.at, anchor, start: now(), seed: i };
      });
    }

    recomputeCovered() {
      this.covered = Occlusion.computeCovered(this.tiles);
    }

    consumeCharge(name) {
      this.items[name]--;
      this.itemsUsed++;
      this.emit({ type: 'itemUsed', item: name, itemsUsed: this.itemsUsed });
    }

    /** 胜负判定（GDD 3.3）：先消后判已在 insert 内保证 */
    checkEnd() {
      if (this.status !== 'playing') return;
      if (this.pileCount === 0 && this.slot.tiles.length === 0 && this.temp.length === 0) {
        this.status = 'won';
        this.starsEarned = Stars.fromItemUses(this.itemsUsed);
        if (this.storage && this.config) {
          const save = this.storage.load();
          this.storage.recordWin(save, this.levelId, this.starsEarned);
        }
        this.playSound('win');
        this.emit({ type: 'won', stars: this.starsEarned, itemsUsed: this.itemsUsed });
        return;
      }
      if (Slot.isLose(this.slot)) {
        this.status = 'lost';
        this.playSound('lose');
        this.emit({ type: 'lost' });
      }
    }

    clearHint() {
      this.hint = null;
    }

    playSound(name) {
      if (this.audio) this.audio.play(name);
    }

    emit(evt) {
      this.onEvent(evt);
    }

    /** 每帧调用：清理过期动画/提示 */
    update(nowMs) {
      if (this.hint && nowMs >= this.hint.until) this.hint = null;
      for (const t of this.tiles) {
        if (!t.fx) continue;
        const age = nowMs - t.fx.start;
        if (t.fx.kind === 'fly' && age > 300) t.fx = null;
        else if (t.fx.kind === 'vanish' && age > 400) t.fx = null;
      }
    }
  }

  function now() {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  }

  DDX.Game = { GameEngine };
})(typeof self !== 'undefined' ? self : this);