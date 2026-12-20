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
  const SHAKE_DURATION = 240; // 不可点牌抖动反馈（ued-spec §5.3：±8px、3 周期、240ms）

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
      this.mode = 'level'; // 'level' 普通关 | 'daily' 每日挑战（R-101）
      this.dateKey = null; // 每日挑战开局日期（跨日对局按开局日期结算）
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
      // 计时（ued-spec §3.3：用时仅结算展示；暂停期间停止）
      this._tStart = 0;
      this._tAccum = 0;
      this.paused = false;
      // 连消（ued-spec §5.4：2s 内连续消除）
      this.combo = 0;
      this.lastElimAt = 0;
      // R-102 成就墙结算上下文（不改玩法规则，仅记录）：
      // maxCombo = 本局最高连消（a_combo5）；rescuedThisRun = 本局是否用过挽救（a_rescue，
      // 需「挽救后本局通关」，由结算场景层在 win 时读取）。每局 startLevel/reset 复位。
      this.maxCombo = 0;
      this.rescuedThisRun = false;
      // R-105 快速连点保护（ued-spec §11.8）：同一 tileId 在途（已点击、尚未落位/消除
      // 判定）重复点击只处理第一次；重开（reset/startLevel）随状态一并清空。
      this.inFlight = new Set();
    }

    // ---------------------------------------------------------------- 关卡

    /**
     * 开始一局（按关卡配置生成牌堆）。配置格式见 GDD 3.6。
     * @param {object} config 关卡配置；config.mode==='daily' 时为每日挑战（R-101）
     * @param {object} [opts] { seed?, dateKey? }
     *   - seed：显式随机种子（每日挑战传 'daily-'+dateKey，保证同日期 deterministic）；
     *     缺省沿用构造时的 rng（普通关行为不变）。
     *   - dateKey：每日挑战开局日期（北京时间自然日），结算回调原样带回。
     */
    startLevel(config, opts) {
      opts = opts || {};
      this.reset('playing');
      this.config = config;
      this.mode = config && config.mode === 'daily' ? 'daily' : 'level';
      this.dateKey = opts.dateKey || null;
      this.levelId = config.level || 0;
      if (opts.seed !== undefined && opts.seed !== null) this.rng = Rng.makeRng(opts.seed);
      const gen = Generator.generateLevel(config, { rng: this.rng });
      this.tiles = gen.tiles.map((t) => Object.assign(t, { state: 'pile', fx: null }));
      this.byId = new Map(this.tiles.map((t) => [t.id, t]));
      this.pileCount = this.tiles.length;
      this.bounds = { Gw: gen.meta.Gw, Gh: gen.meta.Gh };
      this.items = Object.assign({ undo: 0, shuffle: 0, hint: 0, out: 0 }, config.items);
      this._tStart = now();
      this._tAccum = 0;
      this.paused = false;
      this.recomputeCovered();
      this.emit({
        type: 'levelStart',
        level: this.levelId,
        tiles: this.tiles.length,
        mode: this.mode,
        dateKey: this.dateKey,
      });
      return this.tiles.length;
    }

    /** 退出当前对局回主界面（放弃进度） */
    quitToMenu() {
      this.reset('idle');
      this.emit({ type: 'quit' });
    }

    // ---------------------------------------------------------------- 计时/暂停（ued-spec §3.3/§3.4）

    /** 暂停（仅对局中有效；计时停止） */
    pause() {
      if (this.status !== 'playing' || this.paused) return false;
      this.paused = true;
      this._tAccum += now() - this._tStart;
      this.emit({ type: 'paused' });
      return true;
    }

    resume() {
      if (!this.paused) return false;
      this.paused = false;
      this._tStart = now();
      this.emit({ type: 'resumed' });
      return true;
    }

    /** 本局累计用时（毫秒）；暂停期间不增长，结算后冻结 */
    getElapsedMs() {
      const live = this.status === 'playing' && !this.paused ? now() - this._tStart : 0;
      return this._tAccum + live;
    }

    /**
     * 结算时冻结计时（把当前未暂停段并入 _tAccum）。
     * 注意：必须在 status 仍为 'playing' 时调用——checkEnd 里要先于状态置
     * won/lost 调用，否则守卫拒绝累加、结算用时恒 0（item 23 时序 bug）。
     */
    finalizeTime() {
      if (this.status === 'playing' && !this.paused) {
        this._tAccum += now() - this._tStart;
      }
    }

    // ---------------------------------------------------------------- 挽救（ued-spec §3.3 失败态）

    /** 当前可执行的挽救道具（移出优先，其次撤回）；无则 null */
    rescueItem() {
      if (this.status !== 'lost') return null;
      // 移出可用 = 有次数 + 卡槽有牌 + 临时区有空位（与 Items.canUseOut / itemAvailability 同口径；
      // R-405 奖励位 A 的「移出可用（卡槽有牌且临时区有空位）」沿用该判定）。
      if (Items.canUseOut(this.items.out, this.slot.tiles.length, this.temp.length, TEMP_CAPACITY)) {
        return { item: 'out', count: this.items.out };
      }
      if (this.items.undo > 0 && Items.canUndo(this.history)) {
        return { item: 'undo', count: this.items.undo };
      }
      return null;
    }

    /**
     * 用道具挽救：关闭失败结算、回到对局并自动执行对应道具（次数照常扣减）。
     * 移出腾出 3 格、撤回腾出 1 格，执行后必然不再满足失败条件。
     */
    rescue() {
      if (this.status !== 'lost') return { ok: false, reason: 'notLost' };
      const r = this.rescueItem();
      if (!r) return { ok: false, reason: 'noRescueItem' };
      this.status = 'playing';
      // 计时：失败段已随结算 finalizeTime 冻结进 _tAccum，live 段从挽救时刻重新
      // 起算（_tStart 若停留在失败前会把同一段用时重复累计）。
      this._tStart = now();
      const res = r.item === 'out' ? this.useOut() : this.useUndo();
      if (!res.ok) {
        this.status = 'lost';
        return res;
      }
      this.rescuedThisRun = true; // R-102 a_rescue：本局用过挽救（是否通关由结算判定）
      this.emit({ type: 'rescued', item: r.item });
      return res;
    }

    // ---------------------------------------------------------------- 查询

    get state() {
      return {
        status: this.status,
        levelId: this.levelId,
        mode: this.mode,
        dateKey: this.dateKey,
        pileCount: this.pileCount,
        slotTypes: this.slot.tiles.map((t) => t.type),
        tempTypes: this.temp.map((t) => t.type),
        items: Object.assign({}, this.items),
        itemsUsed: this.itemsUsed,
        coveredCount: this.covered.size,
        starsEarned: this.starsEarned,
        hintTileId: this.hint ? this.hint.tileId : null,
        elapsedMs: this.getElapsedMs(),
        paused: this.paused,
        combo: this.combo,
        maxCombo: this.maxCombo, // R-102 结算上下文（a_combo5）
        rescuedThisRun: this.rescuedThisRun, // R-102 结算上下文（a_rescue）
      };
    }

    pileTiles() {
      return this.tiles.filter((t) => t.state === 'pile');
    }

    /**
     * 本局进度口径（ued-spec v1.4 §11.3 数值口径，R-103 失败面板信息卡）：
     * - total：本关总牌数 Y；
     * - eliminated：本局已被三消移除的牌数 X（state==='gone'；撤销回退的牌不计）；
     * - remaining：Z = Y − X（未消除牌总数 = 牌堆 + 槽位 + 临时区）。
     */
    getProgress() {
      const total = this.tiles.length;
      let eliminated = 0;
      for (const t of this.tiles) if (t.state === 'gone') eliminated++;
      return { total, eliminated, remaining: total - eliminated };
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
      // R-105 在途去重：同一 tileId 已点击且尚未落位/消除判定时，重复点击只处理第一次。
      // 牌状态已转移（撤销回堆/移出入临时区等）则旧在途记录失效，放行新的合法点击。
      if (this.inFlight.has(id)) {
        const inflightTile = this.tileById(id);
        if (inflightTile && inflightTile.state === 'slot') {
          return { ok: false, reason: 'inFlight' };
        }
        this.inFlight.delete(id);
      }
      const tile = this.tileById(id);
      if (!tile || tile.state !== 'pile') return { ok: false, reason: 'notInPile' };
      if (this.covered.has(id)) {
        // GDD 4.2：不可点牌无响应（给轻微抖动反馈），不消耗任何东西
        tile.shakeUntil = now() + SHAKE_DURATION;
        this.playSound('deny');
        this.emit({ type: 'rejected', tileId: id, reason: 'covered' });
        return { ok: false, reason: 'covered' };
      }
      this.clearHint();
      const res = Slot.insert(this.slot, tile);
      tile.state = 'slot';
      tile.fx = { kind: 'fly', from: 'pile', start: now() };
      this.inFlight.add(id);
      this.history.push({ tileId: id, eliminated: res.eliminated });
      this.pileCount--;
      this.recomputeCovered();
      this.playSound('click');
      if (res.eliminated.length > 0) {
        this.markVanish(res.eliminated.map((t, i) => ({ tile: t, at: res.eliminatedAt[i] })), 'slot');
        this.registerElimination(res.eliminated, 'slot');
      }
      this.emit({ type: 'moved', tileId: id });
      this.checkEnd();
      return { ok: true, eliminated: res.eliminated };
    }

    /** 点击临时区中的一张牌 → 移回卡槽 */
    tapTempTile(id) {
      if (this.status !== 'playing') return { ok: false, reason: 'notPlaying' };
      // R-105 在途去重（与 tapPileTile 同规则）：仅牌仍处落位态（slot）时拦截重复点击；
      // 状态已转移（移出入临时区等）则旧在途记录失效，放行
      if (this.inFlight.has(id)) {
        const st = this.tileById(id);
        if (st && st.state === 'slot') return { ok: false, reason: 'inFlight' };
        this.inFlight.delete(id);
      }
      const idx = this.temp.findIndex((t) => t.id === id);
      if (idx < 0) return { ok: false, reason: 'notInTemp' };
      // ued-spec §5.7：槽位无空位则不允许取回（牌抖动 + Toast「槽位已满」）
      if (this.slot.tiles.length >= this.slot.capacity) {
        return { ok: false, reason: 'slotFull' };
      }
      const tile = this.temp[idx];
      this.temp.splice(idx, 1);
      const res = Slot.insert(this.slot, tile);
      tile.state = 'slot';
      tile.fx = { kind: 'fly', from: 'temp', fromTempIndex: idx, start: now() };
      this.inFlight.add(id);
      this.playSound('click');
      if (res.eliminated.length > 0) {
        this.markVanish(res.eliminated.map((t, i) => ({ tile: t, at: res.eliminatedAt[i] })), 'slot');
        this.registerElimination(res.eliminated, 'slot');
      }
      this.emit({ type: 'moved', tileId: id, from: 'temp', fromTempIndex: idx });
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
      this.emit({ type: 'undone', tileId: tile.id, fromSlotIndex: si >= 0 ? si : -1, fromTempIndex: ti >= 0 ? ti : -1 });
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
        this.registerElimination(
          eliminated.map((e) => e.tile),
          'temp'
        );
      }
      this.consumeCharge('out');
      this.clearHint();
      this.playSound('click');
      this.emit({
        type: 'outMoved',
        moves: moved.map((m, i) => ({
          id: m.tile.id,
          slotIndex: m.slotIndex,
          tempIndex: this.temp.length - moved.length + i,
        })),
      });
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

    /**
     * 登记消除：连消计数（ued-spec §5.4，2s 内连续消除）+ 音效 + 事件。
     * @param {Array} tiles 被消除的牌
     * @param {'slot'|'temp'} where
     */
    registerElimination(tiles, where) {
      const t = now();
      this.combo = t - this.lastElimAt < 2000 ? this.combo + 1 : 1;
      this.lastElimAt = t;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo; // R-102 a_combo5 口径
      this.playSound('match', { combo: this.combo });
      this.emit({
        type: 'eliminated',
        tiles: tiles.map((x) => x.id),
        combo: this.combo,
        where,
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
        this.finalizeTime(); // 先冻结计时（守卫要求 status 仍为 playing），再置状态
        this.status = 'won';
        this.starsEarned = Stars.fromItemUses(this.itemsUsed);
        // 每日挑战不写普通关存档（ddx_progress/ddx_stars）：打卡记录由场景层按
        // dateKey 写 ddx_daily（R-101），道具每局按 daily.json 配给、独立重置。
        if (this.storage && this.config && this.mode !== 'daily') {
          const save = this.storage.load();
          this.storage.recordWin(save, this.levelId, this.starsEarned);
        }
        this.playSound('win'); // 结算旋律（星星逐颗音由表现层叠加 winStar）
        this.emit({
          type: 'won',
          stars: this.starsEarned,
          itemsUsed: this.itemsUsed,
          mode: this.mode,
          dateKey: this.dateKey, // 每日挑战结算归属日期（开局日期）；普通关为 null
          maxCombo: this.maxCombo, // R-102 结算上下文（a_combo5 口径）
          rescuedThisRun: this.rescuedThisRun, // R-102 结算上下文（a_rescue 口径）
        });
        return;
      }
      if (Slot.isLose(this.slot)) {
        this.finalizeTime(); // 先冻结计时（守卫要求 status 仍为 playing），再置状态
        this.status = 'lost';
        this.playSound('lose');
        this.emit({ type: 'lost' });
      }
    }

    clearHint() {
      this.hint = null;
    }

    playSound(name, opts) {
      if (this.audio) this.audio.play(name, opts);
    }

    emit(evt) {
      this.onEvent(evt);
    }

    /** 每帧调用：清理过期动画/提示/在途去重表 */
    update(nowMs) {
      if (this.hint && nowMs >= this.hint.until) this.hint = null;
      for (const t of this.tiles) {
        if (!t.fx) continue;
        const age = nowMs - t.fx.start;
        if (t.fx.kind === 'fly' && age > 300) t.fx = null;
        else if (t.fx.kind === 'vanish' && age > 400) t.fx = null;
      }
      // R-105 在途去重表清理：牌已离开落位态（gone/pile/temp）或动画结束（fx 已清）即出表
      if (this.inFlight.size > 0) {
        for (const id of this.inFlight) {
          const t = this.byId.get(id);
          if (!t || t.state !== 'slot' || !t.fx) this.inFlight.delete(id);
        }
      }
    }
  }

  function now() {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  }

  DDX.Game = { GameEngine };
})(typeof self !== 'undefined' ? self : this);