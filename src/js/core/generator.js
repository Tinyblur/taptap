/**
 * generator.js — 牌堆生成器（GDD 3.1 / 3.5 / 3.6）
 *
 * 坐标单位：牌宽 2、牌高 2（单位制）；位置为整数格点，相邻整数格点即「偏移半张牌」。
 *
 * 生成流程：
 *   1. 按遮挡程度参数决定层间覆盖倾向 coverBias、同层间距余量 padUnits；
 *   2. 底层在步长 2 的晶格上布点（同层必不重叠），上层按 coverBias 概率
 *      以「下层某牌位置 + ±1 抖动（约半张牌）」落点，制造堆叠遮挡；
 *   3. 类型袋（每种 tilesPerType 张，均为 3 的倍数）洗牌后分配；
 *   4. 校验：总数/3 的倍数/同层不重叠/越界/初始存在可点牌；
 *   5. 贪心通关模拟（死局校验）：模拟正常游玩能否清空牌堆，失败则重新生成。
 *
 * 输出 tile: { id, type, x, y, layer, w:2, h:2 }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./rng.js'), require('./occlusion.js'), require('./slot.js'));
  } else {
    root.DDX = root.DDX || {};
    root.DDX.Generator = factory(root.DDX.Rng, root.DDX.Occlusion, root.DDX.Slot);
  }
})(typeof self !== 'undefined' ? self : this, function (Rng, Occlusion, Slot) {
  'use strict';

  /**
   * 遮挡程度参数（GDD 3.5：none/low/medium/high/extreme，另加中高/很高两档过渡）。
   * coverBias：上层牌落在下层牌之上的概率权重；padUnits：牌堆四周留白（单位）。
   */
  const OCCLUSION_PARAMS = {
    none: { coverBias: 0.0, padUnits: 4 },
    low: { coverBias: 0.35, padUnits: 3 },
    medium: { coverBias: 0.55, padUnits: 2 },
    midHigh: { coverBias: 0.7, padUnits: 2 },
    high: { coverBias: 0.82, padUnits: 1 },
    veryHigh: { coverBias: 0.9, padUnits: 1 },
    extreme: { coverBias: 0.95, padUnits: 0 },
  };

  function getParams(occlusion) {
    return OCCLUSION_PARAMS[occlusion] || OCCLUSION_PARAMS.medium;
  }

  /** 各层牌数分配：底层多、顶层少（幂律权重），且总和精确等于 total */
  function distributeCounts(total, layers) {
    const weights = [];
    let sum = 0;
    for (let z = 0; z < layers; z++) {
      const w = Math.pow(layers - z, 1.2);
      weights.push(w);
      sum += w;
    }
    const counts = weights.map((w) => Math.max(1, Math.round((total * w) / sum)));
    // 修正总数
    let diff = total - counts.reduce((a, b) => a + b, 0);
    let zi = 0;
    while (diff !== 0) {
      if (diff > 0) {
        counts[zi % layers]++;
        diff--;
      } else if (counts[zi % layers] > 1) {
        counts[zi % layers]--;
        diff++;
      }
      zi++;
      if (zi > 10000) break; // 防御
    }
    return counts;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  /** 同层重叠检查：整数格点下，|dx|<2 且 |dy|<2 即矩形相交 */
  function overlapsSameLayer(x, y, placed) {
    for (const p of placed) {
      if (Math.abs(p.x - x) < 2 && Math.abs(p.y - y) < 2) return true;
    }
    return false;
  }

  /**
   * 单次尝试生成布局。失败（位置不够等极端情况）返回 null。
   */
  function tryGenerate(config, rng) {
    const layers = Math.max(1, config.layers | 0);
    const tileTypes = Math.max(1, config.tileTypes | 0 || 8);
    let tilesPerType = Math.max(0, config.tilesPerType | 0);
    let adjusted = false;
    if (tilesPerType % 3 !== 0) {
      // GDD 3.1：每种牌数量必须是 3 的倍数（保证可通关）
      tilesPerType = Math.floor(tilesPerType / 3) * 3;
      adjusted = true;
    }
    const total = tileTypes * tilesPerType;
    if (total === 0) return null;

    const params = getParams(config.occlusion);
    const counts = distributeCounts(total, layers);

    // 底层晶格尺寸
    const n0 = counts[0];
    const cols = Math.max(1, Math.ceil(Math.sqrt(n0 * 1.18)));
    const rows = Math.max(1, Math.ceil(n0 / cols));
    const pad = params.padUnits;
    const Gw = 2 * cols + 2 + pad;
    const Gh = 2 * rows + 2 + pad;
    const margin = 1 + Math.floor(pad / 2);

    const tiles = [];
    let id = 1;

    // ---- 第 0 层：晶格布点（同层间距 2，必不重叠）----
    const lattice = [];
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        lattice.push({ x: margin + 2 * i, y: margin + 2 * j });
      }
    }
    rng.shuffle(lattice);
    if (lattice.length < n0) return null;
    for (let i = 0; i < n0; i++) {
      tiles.push({ id: id++, type: 0, x: lattice[i].x, y: lattice[i].y, layer: 0, w: 2, h: 2 });
    }

    // ---- 第 1..layers-1 层 ----
    for (let z = 1; z < layers; z++) {
      const placed = [];
      const lower = tiles; // 所有已放置的低层牌
      const lowerByLayer = [];
      for (let t = 0; t < tiles.length; t++) {
        if (tiles[t].layer < z) lowerByLayer.push(tiles[t]);
      }
      const nz = counts[z];
      let ok = true;
      for (let k = 0; k < nz; k++) {
        let cand = null;
        // 优先压在低层牌上（制造遮挡）
        for (let a = 0; a < 10 && !cand; a++) {
          let x, y;
          if (lowerByLayer.length > 0 && rng.chance(params.coverBias)) {
            const base = rng.pick(lowerByLayer);
            x = clamp(base.x + rng.pick([-1, 0, 1]), 0, Gw - 2);
            y = clamp(base.y + rng.pick([-1, 0, 1]), 0, Gh - 2);
          } else {
            x = rng.int(Gw - 1);
            y = rng.int(Gh - 1);
          }
          if (!overlapsSameLayer(x, y, placed)) cand = { x, y };
        }
        if (!cand) {
          // 兜底：扫描全部格点找第一个合法位置
          outer: for (let y = 0; y <= Gh - 2; y++) {
            for (let x = 0; x <= Gw - 2; x++) {
              if (!overlapsSameLayer(x, y, placed)) {
                cand = { x, y };
                break outer;
              }
            }
          }
        }
        if (!cand) {
          ok = false;
          break;
        }
        placed.push(cand);
        tiles.push({ id: id++, type: 0, x: cand.x, y: cand.y, layer: z, w: 2, h: 2 });
      }
      if (!ok) return null;
    }

    // ---- 分配类型（3 的倍数袋，洗牌）----
    const bag = [];
    for (let t = 0; t < tileTypes; t++) {
      for (let n = 0; n < tilesPerType; n++) bag.push(t);
    }
    rng.shuffle(bag);
    for (let i = 0; i < tiles.length; i++) tiles[i].type = bag[i];

    return { tiles, meta: { Gw, Gh, counts, adjusted, total } };
  }

  /**
   * 结构校验：总数、3 的倍数、同层不重叠、越界、初始可点牌存在。
   * @returns {{ok:boolean, errors:Array}}
   */
  function validateLayout(tiles) {
    const errors = [];
    const byType = Object.create(null);
    const byLayer = Object.create(null);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const t of tiles) {
      byType[t.type] = (byType[t.type] || 0) + 1;
      const key = t.layer;
      byLayer[key] = byLayer[key] || [];
      for (const p of byLayer[key]) {
        if (Math.abs(p.x - t.x) < 2 && Math.abs(p.y - t.y) < 2) {
          errors.push('same-layer overlap: ' + p.id + '/' + t.id);
        }
      }
      byLayer[key].push(t);
      minX = Math.min(minX, t.x);
      minY = Math.min(minY, t.y);
      maxX = Math.max(maxX, t.x + (t.w || 2));
      maxY = Math.max(maxY, t.y + (t.h || 2));
    }
    for (const k in byType) {
      if (byType[k] % 3 !== 0) errors.push('type ' + k + ' count ' + byType[k] + ' not multiple of 3');
    }
    if (minX < 0 || minY < 0) errors.push('out of bounds');
    // 初始必须至少有一张可点牌（堆叠结构下顶层牌必然可点，这里仍做校验）
    const covered = Occlusion.computeCovered(tiles);
    if (covered.size === tiles.length && tiles.length > 0) errors.push('no clickable tile initially');
    return { ok: errors.length === 0, errors, bounds: { minX, minY, maxX, maxY } };
  }

  /**
   * 贪心通关模拟（死局校验的加强版）：模拟「会玩」的玩家能否清空牌堆。
   * 策略：优先补成 3 消的类型 > 卡槽已有 1 张的类型 > 可点牌中同类型最多者。
   * 同一布局做多次带随机 tie-break 的模拟，任意一次成功即认为可通关。
   * @returns {boolean}
   */
  function greedySolvable(tiles, rng, sims) {
    sims = sims || 3;
    for (let s = 0; s < sims; s++) {
      if (simulateOnce(tiles, rng)) return true;
    }
    return false;
  }

  function simulateOnce(tiles, rng) {
    const n = tiles.length;
    // 增量维护覆盖计数与可点计数
    const covers = new Array(n); // covers[i] = i 压住的牌下标列表
    for (let i = 0; i < n; i++) covers[i] = [];
    const coveredCount = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        if (tiles[i].layer > tiles[j].layer && Occlusion.rectsIntersect(tiles[i], tiles[j])) {
          covers[i].push(j);
          coveredCount[j]++;
        }
      }
    }
    // inPlay[i]=1 表示牌 i 仍在牌堆；coveredCount===0 即可点
    const inPlay = new Uint8Array(n).fill(1);
    const clickableCount = Object.create(null);
    let clickableLeft = 0;
    for (let i = 0; i < n; i++) {
      if (coveredCount[i] === 0) {
        const t = tiles[i].type;
        clickableCount[t] = (clickableCount[t] || 0) + 1;
        clickableLeft++;
      }
    }

    const slotCount = Object.create(null);
    let slotTotal = 0;
    let remaining = n;

    while (remaining > 0) {
      // 收集可点牌并按策略打分
      let bestScore = -1;
      let bestTies = [];
      for (let i = 0; i < n; i++) {
        if (!inPlay[i] || coveredCount[i] !== 0) continue;
        const type = tiles[i].type;
        const sc = slotCount[type] || 0;
        let score = clickableCount[type] || 0;
        if (sc >= 2) score += 1000;
        else if (sc === 1) score += 100;
        if (score > bestScore) {
          bestScore = score;
          bestTies = [i];
        } else if (score === bestScore) {
          bestTies.push(i);
        }
      }
      if (bestTies.length === 0) return false; // 无可点牌 → 死局
      const pick = bestTies.length === 1 ? bestTies[0] : rng.pick(bestTies);
      const type = tiles[pick].type;

      // 移入卡槽
      inPlay[pick] = 0;
      remaining--;
      clickableCount[type] = (clickableCount[type] || 1) - 1;
      clickableLeft--;
      // 被它压住的牌解锁
      for (const j of covers[pick]) {
        coveredCount[j]--;
        if (coveredCount[j] === 0) {
          const tj = tiles[j].type;
          clickableCount[tj] = (clickableCount[tj] || 0) + 1;
          clickableLeft++;
        }
      }

      slotCount[type] = (slotCount[type] || 0) + 1;
      slotTotal++;
      if (slotCount[type] >= 3) {
        slotCount[type] = 0;
        slotTotal -= 3;
      }
      if (slotTotal >= 7) return false; // 卡槽满且未消除 → 失败路径
    }
    return true;
  }

  /**
   * 生成一整关。
   * @param {object} config 关卡配置（GDD 3.6 格式）
   * @param {object} [opts] { rng, maxAttempts, greedySims }
   * @returns {{tiles:Array, meta:object}}
   */
  function generateLevel(config, opts) {
    opts = opts || {};
    const rng = opts.rng || Rng.makeRng(opts.seed);
    const maxAttempts = opts.maxAttempts || 40;
    const greedySims = opts.greedySims || 3;

    let fallback = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const gen = tryGenerate(config, rng);
      if (!gen) continue;
      const v = validateLayout(gen.tiles);
      if (!v.ok) continue;
      if (!fallback) fallback = gen;
      if (greedySolvable(gen.tiles, rng, greedySims)) {
        gen.meta.attempts = attempt;
        gen.meta.greedyOk = true;
        gen.meta.rngSeed = rng.seed;
        return gen;
      }
    }
    if (fallback) {
      fallback.meta.attempts = maxAttempts;
      fallback.meta.greedyOk = false;
      fallback.meta.rngSeed = rng.seed;
      return fallback;
    }
    throw new Error('generateLevel: no valid layout in ' + maxAttempts + ' attempts');
  }

  return {
    OCCLUSION_PARAMS,
    getParams,
    distributeCounts,
    tryGenerate,
    validateLayout,
    greedySolvable,
    generateLevel,
  };
});