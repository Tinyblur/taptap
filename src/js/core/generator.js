/**
 * generator.js — 牌堆生成器（GDD 3.1/3.5/3.6 + ued-spec §3.2 卡牌规格）
 *
 * 坐标：Canvas 逻辑像素（ued-spec §2，750 宽基准）。
 *   牌 72×96；层间偏移每升一层 x+8、y−8（生成时烘焙进坐标，逻辑与渲染一致）；
 *   同层抖动 ±4px 为纯视觉（tile.jx/jy，按 id 确定性生成），不参与覆盖判定。
 *
 * 生成流程：
 *   1. 遮挡程度参数决定上层压下层的倾向 coverBias 与牌堆留白；
 *   2. 底层在步长 76×100 的晶格上布点（同层必不重叠），上层按 coverBias 概率
 *      以「下层某牌位置 + 半牌抖动（±36/±48px）」落点，制造堆叠遮挡；
 *   3. 类型袋（每种 tilesPerType 张，均为 3 的倍数）洗牌后分配；
 *   4. 烘焙层间偏移并归一化包围盒；
 *   5. 校验：总数/3 的倍数/同层不重叠/越界/初始存在可点牌；
 *   6. 贪心通关模拟（死局校验）：模拟正常游玩能否清空牌堆，失败则重新生成。
 *
 * 输出 tile: { id, type, x, y, layer, w:72, h:96, jx, jy }
 * 牌堆区目标包围盒 ≤ 710×810（ued-spec §3.2），渲染层再按区域缩放兜底。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./rng.js'), require('./occlusion.js'));
  } else {
    root.DDX = root.DDX || {};
    root.DDX.Generator = factory(root.DDX.Rng, root.DDX.Occlusion);
  }
})(typeof self !== 'undefined' ? self : this, function (Rng, Occlusion) {
  'use strict';

  const TILE_W = 72;
  const TILE_H = 96;
  const LAYER_DX = 8; // 每升一层 x+8
  const LAYER_DY = -8; // 每升一层 y−8
  const STEP_X = 76; // 晶格步长（72 + 4 间隙）
  const STEP_Y = 100; // 晶格步长（96 + 4 间隙）
  const HALF_X = 36; // 半牌宽（上层落点抖动）
  const HALF_Y = 48; // 半牌高
  const JITTER = 4; // 同层视觉抖动 ±4（不参与覆盖判定）

  /**
   * 遮挡程度参数（GDD 3.5：none/low/medium/high/extreme，另加中高/很高两档过渡）。
   * coverBias：上层牌落在下层牌之上的概率权重；padUnits：牌堆四周留白档位。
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
    let diff = total - counts.reduce((a, b) => a + b, 0);
    let zi = 0;
    while (diff !== 0 && zi < 10000) {
      if (diff > 0) {
        counts[zi % layers]++;
        diff--;
      } else if (counts[zi % layers] > 1) {
        counts[zi % layers]--;
        diff++;
      }
      zi++;
    }
    return counts;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  /** 同层重叠检查（矩形相交，72×96） */
  function overlapsSameLayer(x, y, placed) {
    for (const p of placed) {
      if (Math.abs(p.x - x) < TILE_W && Math.abs(p.y - y) < TILE_H) return true;
    }
    return false;
  }

  /** 确定性视觉抖动 ±4（按 id 哈希，重进一致；不影响覆盖判定） */
  function visualJitter(id) {
    const a = Math.imul(id, 2654435761) >>> 0;
    const b = Math.imul(id ^ 0x9e3779b9, 40503) >>> 8;
    return { jx: (a % (2 * JITTER + 1)) - JITTER, jy: (b % (2 * JITTER + 1)) - JITTER };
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
    const sidePad = 8 + params.padUnits * 8;
    // 基础空间 = 底层晶格 + 留白；上层落点空间再向外扩 EXPAND，
    // 避免「上层牌数接近同层装箱容量」时抖动导致布点饱和（渲染层会按牌堆区缩放兜底）。
    const EXPAND = 32;
    const BW = (cols - 1) * STEP_X + TILE_W + 2 * sidePad + 2 * EXPAND;
    const BH = (rows - 1) * STEP_Y + TILE_H + 2 * sidePad + 2 * EXPAND;

    const placedBase = []; // {x, y, layer} 基础坐标（未加层偏移）
    let id = 1;

    // ---- 第 0 层：晶格布点（同层间距 ≥ 牌尺寸，必不重叠）----
    const lattice = [];
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        lattice.push({ x: sidePad + i * STEP_X, y: sidePad + j * STEP_Y });
      }
    }
    rng.shuffle(lattice);
    if (lattice.length < n0) return null;
    for (let i = 0; i < n0; i++) {
      placedBase.push({ x: lattice[i].x, y: lattice[i].y, layer: 0 });
    }
    // 底层足迹范围（随机落点优先限制在其外围 48px 内，保持牌堆紧凑）
    const latX1 = sidePad + (cols - 1) * STEP_X;
    const latY1 = sidePad + (rows - 1) * STEP_Y;

    // ---- 第 1..layers-1 层 ----
    for (let z = 1; z < layers; z++) {
      const placedZ = [];
      const lower = placedBase.slice(); // 所有低层牌（基础坐标）
      const nz = counts[z];
      let ok = true;
      for (let k = 0; k < nz; k++) {
        let cand = null;
        for (let a = 0; a < 10 && !cand; a++) {
          let x, y;
          if (lower.length > 0 && rng.chance(params.coverBias)) {
            const base = rng.pick(lower);
            x = clamp(base.x + rng.pick([-HALF_X, 0, HALF_X]), 0, BW - TILE_W);
            y = clamp(base.y + rng.pick([-HALF_Y, 0, HALF_Y]), 0, BH - TILE_H);
          } else {
            // 随机落点：底层足迹外围 48px 内优先（紧凑），越界时收缩回合法区
            x = clamp(sidePad - 48 + rng.int(latX1 - sidePad + TILE_W + 97), 0, BW - TILE_W);
            y = clamp(sidePad - 48 + rng.int(latY1 - sidePad + TILE_H + 97), 0, BH - TILE_H);
          }
          if (!overlapsSameLayer(x, y, placedZ)) cand = { x, y };
        }
        if (!cand) {
          // 兜底：随机起点扫描全部格点找第一个合法位置（避免左上角聚集造成饱和）
          const x0 = rng.int(Math.max(1, Math.floor((BW - TILE_W) / 4)));
          const y0 = rng.int(Math.max(1, Math.floor((BH - TILE_H) / 4)));
          outer: for (let yy = 0; yy <= BH - TILE_H; yy += 4) {
            const y = (yy + y0 * 4) % (BH - TILE_H + 4);
            for (let xx = 0; xx <= BW - TILE_W; xx += 4) {
              const x = (xx + x0 * 4) % (BW - TILE_W + 4);
              if (!overlapsSameLayer(x, y, placedZ)) {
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
        placedZ.push(cand);
        placedBase.push({ x: cand.x, y: cand.y, layer: z });
      }
      if (!ok) return null;
    }

    // ---- 烘焙层间偏移 + 归一化包围盒 ----
    const shifted = placedBase.map((p) => ({
      x: p.x + p.layer * LAYER_DX,
      y: p.y + p.layer * LAYER_DY,
      layer: p.layer,
    }));
    let minX = Infinity, minY = Infinity;
    for (const p of shifted) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
    }
    const M = 8; // 抖动余量
    const tiles = shifted.map((p, i) => {
      const j = visualJitter(id + i);
      return {
        id: id + i,
        type: 0,
        x: p.x - minX + M,
        y: p.y - minY + M,
        layer: p.layer,
        w: TILE_W,
        h: TILE_H,
        jx: j.jx,
        jy: j.jy,
      };
    });
    id += tiles.length;

    let maxX = 0, maxY = 0;
    for (const t of tiles) {
      maxX = Math.max(maxX, t.x + TILE_W);
      maxY = Math.max(maxY, t.y + TILE_H);
    }
    const Gw = maxX + M;
    const Gh = maxY + M;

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
        if (Occlusion.rectsIntersect(t, p)) {
          errors.push('same-layer overlap: ' + p.id + '/' + t.id);
        }
      }
      byLayer[key].push(t);
      minX = Math.min(minX, t.x);
      minY = Math.min(minY, t.y);
      maxX = Math.max(maxX, t.x + (t.w || TILE_W));
      maxY = Math.max(maxY, t.y + (t.h || TILE_H));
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
    const covers = new Array(n);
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
    for (let i = 0; i < n; i++) {
      if (coveredCount[i] === 0) {
        const t = tiles[i].type;
        clickableCount[t] = (clickableCount[t] || 0) + 1;
      }
    }

    const slotCount = Object.create(null);
    let slotTotal = 0;
    let remaining = n;

    while (remaining > 0) {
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

      inPlay[pick] = 0;
      remaining--;
      clickableCount[type] = (clickableCount[type] || 1) - 1;
      for (const j of covers[pick]) {
        coveredCount[j]--;
        if (coveredCount[j] === 0) {
          const tj = tiles[j].type;
          clickableCount[tj] = (clickableCount[tj] || 0) + 1;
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
    TILE_W,
    TILE_H,
    LAYER_DX,
    LAYER_DY,
    OCCLUSION_PARAMS,
    getParams,
    distributeCounts,
    tryGenerate,
    validateLayout,
    greedySolvable,
    generateLevel,
  };
});