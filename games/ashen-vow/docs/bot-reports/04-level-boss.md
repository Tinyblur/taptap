# 04 · 关卡/Boss Bot 报告：无冠者·厄瑞波斯 AI 决策模块

## 任务卡

- **输入**：本任务书；主控已确定 Boss 规格（两阶段、招式 id、竞技场约束、直接用途：主控 `src/game/enemies.js` 会实例化本模块并按返回值驱动 Boss 实体）。
- **输出**：1 个源码文件 + 1 个单元测试文件 + 1 份报告。
- **修改文件范围（仅这 3 个文件）**：
  1. `games/ashen-vow/src/game/boss-ai.js`
  2. `games/ashen-vow/tests/unit/boss-ai.test.js`
  3. `games/ashen-vow/docs/bot-reports/04-level-boss.md`
- **接口依赖**：不依赖 config/DOM；纯函数式状态机 + 注入 seed 的确定性随机。经典脚本 IIFE 挂 `globalThis.AV`，Node 24 `require` 可用。
- **验收标准**：`node --check` 通过；`node --test games/ashen-vow/tests/unit/boss-ai.test.js` 全绿；相同 seed 与相同输入序列产生相同决策；没有随机数导致测试不稳定；不虚报真机/集成测试。

### Boss 设计基线（主控实现使用这些招式 id 与帧数据）

Boss id `boss`，名称「无冠者·厄瑞波斯」，HP 380，竞技场低分辨率世界坐标 x∈[1300,1565]（约 265 宽），玩家移速约 98 px/s，Boss 移速约 46 px/s（二阶段 ×1.25）。所有攻击必须可学习：有前摇、有输出窗口。伤害与帧数据最终由主控 config 决定，这里只约定 id 与 AI 选用逻辑。

| attackId | 阶段 | 前摇 windup | 判定 active | 后摇 recovery | 伤害 | 范围/说明 |
|---|---|---|---|---|---|---|
| `double_slash` | P1/P2 | 0.62s | 0.12s + 间隔 0.30s + 0.12s | 0.65s | 每段 18 | 近中距离 35–95，两段横斩，可弹反 |
| `lunge_slash` | P1/P2 | 0.55s（红线预警） | 冲刺 0.26s | 0.80s | 22 | 中距离 85–220，突进斩，可弹反/闪避 |
| `ground_slam` | P1/P2 | 0.80s | 0.14s | 0.90s | 24 | 自身周围 0–115 范围震地，可闪避；弹反可但更难（P2 范围 +15%） |
| `crown_breaker` | P2 only | 0.55s | 3 段：0.11s / 间隔 0.28s / 0.11s / 间隔 0.32s / 0.14s | 0.95s | 16 / 16 / 24 | 近中距离 30–100，三连「断冠斩」，最后一段带小冲击环；可弹反 |
| `ember_rain` | P2 only | 0.75s | 0.90s（3 轮延迟落火，每轮 0.30s） | 0.80s | 每发 15 | 远中距离 70–320；在玩家当前位置及左右邻位标记 3 个半径 32 的落火圈，玩家可走位/闪避；不可弹反（红色圈预警） |

- 二阶段：HP 首次 ≤ 50% 时进入；先播放一次 `roar`（约 1.15s，不造成伤害，主控播放爆发特效），之后所有招式解锁、移动/决策更快。`roar` 只触发一次。
- 行为循环：空闲时朝玩家移动或等待；冷却结束后根据距离与权重选招；出招期间 AI 返回 busy，直到主控调用 `onAttackFinished`。
- 设计原则：不要无限连招；每招后可被玩家反击；二阶段更有压迫感但不无理；不要根据玩家按键作弊；只用 `bossX / playerX / hp / maxHp` 等合法信息。

---

## 0. 结论速览

- 交付 3 个文件：`src/game/boss-ai.js`（867 行）、`tests/unit/boss-ai.test.js`（1905 行，24 个测试）、本报告。
- `node --check games/ashen-vow/src/game/boss-ai.js` 与测试文件的 `node --check` 均通过。
- `node --test games/ashen-vow/tests/unit/boss-ai.test.js`：**24 tests / 24 pass / 0 fail**，`duration_ms ≈ 64ms`（Node v24.22.0，要求 < 2s）。
- 相同 seed + 相同输入序列（含 `onParry` / `onStagger` / 阶段转换 / 死亡）连续跑两实例，意图与 `getState()` 快照逐步完全一致；`reset()` 后重放也完全一致；确定性测试期间把 `Math.random` 替换为抛错函数，模块未触碰它。
- **额外（非任务书要求）**：用真实 `config.js + boss-ai.js + enemies.js` 在 Node 中做了假 game 对象的集成冒烟（非浏览器/真机），主控已能正常驱动本模块；发现 2 个主控侧集成问题（`lunge_slash` 实际命中距离短于 AI 选招上限、主控硬直期间不调用 `update` 造成硬直叠加），详见 §7。未修改任何主控文件。

---

## 1. 交付物与修改范围

| 文件 | 行数 | 说明 |
|---|---|---|
| `games/ashen-vow/src/game/boss-ai.js` | 867 | 唯一源码文件：`AV.BossAI`、`AV.BOSS_CHALLENGE`、`AV.BOSS_DEFAULT_ATTACKS` |
| `games/ashen-vow/tests/unit/boss-ai.test.js` | 1905 | `node:test` + `node:assert/strict`，24 个测试 |
| `games/ashen-vow/docs/bot-reports/04-level-boss.md` | 本文件 | 报告 |

- 没有安装任何 npm 依赖；没有新增/修改其他 Bot、主控、config、页面文件。
- 测试过程中在内存中 `require` 过 `config.js` / `enemies.js` 做只读集成冒烟（见 §7），没有写入或改动它们。
- 本工作区的 `games/ashen-vow/` 整体处于未跟踪状态（`git status --short ashen-vow` 输出 `?? games/ashen-vow/`），无法用 git 逐文件 diff 证明范围；本次会话的写操作仅落在上述 3 个路径（见 §10）。

---

## 2. 已实现的 API 与默认参数

### 2.1 加载与导出

```js
// 浏览器 classic script：<script src="src/game/boss-ai.js"></script> 后
AV.BossAI               // 构造器（可 new，也可直接调用）
AV.BOSS_CHALLENGE       // 挑战目标数据（冻结）
AV.BOSS_DEFAULT_ATTACKS // 默认 5 招表（冻结，只读参考/可传入 attacks 覆盖）

// Node 24：
const { BossAI, BOSS_CHALLENGE, BOSS_DEFAULT_ATTACKS } =
  require('./games/ashen-vow/src/game/boss-ai.js');
// globalThis.AV.BossAI 等同样可用
```

- 经典脚本 IIFE `(function (global) { ... })(globalThis)`，不依赖 config、DOM、Canvas、定时器、`Math.random`。
- 随机源为注入 seed 的 **mulberry32**，状态保存在内部 `_rngState`（uint32），可通过 `getState().seedState` 观察。
- 纯逻辑：无 I/O、无副作用（除实例内部状态）；所有返回意图与快照都是新对象。

`AV.BOSS_CHALLENGE`（与任务书逐字段一致）：

```js
{
  id: 'boss_parry_2',
  name: '逆火之躯',
  requiredParries: 2,
  passiveId: 'counter_ember',
  description: '在单场无冠者 Boss 战中成功弹反 2 次，解锁被动「逆火之躯」'
}
```

### 2.2 构造函数参数

```js
new AV.BossAI({
  seed = 20260717,
  maxHp = 380,
  phase2Threshold = 0.5,
  moveSpeed = 46,
  idleMinP1 = 0.65, idleMaxP1 = 0.95,
  idleMinP2 = 0.35, idleMaxP2 = 0.60,
  attacks = [ /* 默认 5 招 */ ],
  arena = { left: 1300, right: 1565 }
} = {})
```

| 参数 | 默认值 | 说明 / 清洗规则 |
|---|---|---|
| `seed` | `20260717` | 任意有限数；`>>> 0` 成 uint32；非数字回退默认 |
| `maxHp` | `380` | 非正/非法回退 380；`reset()` 会把 HP 恢复为该值 |
| `phase2Threshold` | `0.5` | clamp 到 `[0,1]`；非有限回退 0.5 |
| `moveSpeed` | `46` | px/s，非负有限；P2 实际返回 `moveSpeed × 1.25` |
| `idleMinP1 / idleMaxP1` | `0.65 / 0.95` | 出招结束后的决策等待区间（秒），非法回退、min>max 自动交换 |
| `idleMinP2 / idleMaxP2` | `0.35 / 0.60` | 同上，P2 使用 |
| `attacks` | 内置 5 招 | **整体替换**（不合并）；空/非法回退默认；重复 id 只取第一个；非法 phase 条目跳过 |
| `arena` | `{left:1300, right:1565}` | 仅用于移动边界判断；主控可传实际竞技场（`enemies.js` 现在传 `{left: arena.left, right: arena.right}`，即 config 的 `1300..1578`） |
| `phase2SpeedScale`（额外） | `1.25` | P2 移速倍率 |
| `phase2CooldownScale`（额外） | `0.8` | P2 招式冷却倍率 |
| `roarDuration`（额外） | `1.15` | roar 意图的 `duration` 与内部计时 |
| `openingDuration`（额外） | `0.6` | 开场接近窗口；`0` 可关闭（见 §6 偏差 1） |

`attacks` 自定义条目字段：

- 必用：`id`（非空字符串）、`phases`（含 1/2 的数组，缺省 `[1,2]`）、`minRange`（≥0，缺省 0）、`maxRange`（缺省 `minRange`，小于 minRange 时取 minRange）、`weight`（>0，缺省 1）、`cooldown`（≥0，缺省 1.5）。
- 可选：`minRangeP2`、`maxRangeP2`、`phase2RangeScale`。P2 时优先 `maxRangeP2`，其次 `maxRange × phase2RangeScale`，否则 `maxRange`；`minRangeP2` 同理。

### 2.3 默认招式表（内置 5 招）

| attackId | phases | AI 选招范围（P1） | AI 选招范围（P2） | weight | cooldown（P1 / P2 实际） | 基线前摇/判定/后摇与伤害（仅信息字段，不参与 AI 决策） |
|---|---|---|---|---|---|---|
| `double_slash` | `[1,2]` | 35–95 | 35–95 | 3 | 1.2 / 0.96 | windup 0.62；active 0.12 + gap 0.30 + active2 0.12；recovery 0.65；伤害 [18,18] |
| `lunge_slash` | `[1,2]` | 85–220 | 85–220 | 2 | 1.8 / 1.44 | windup 0.55；active 0.26；recovery 0.80；伤害 [22] |
| `ground_slam` | `[1,2]` | 0–115 | 0–132.25（+15%） | 2 | 2.0 / 1.6 | windup 0.80；active 0.14；recovery 0.90；伤害 [24] |
| `crown_breaker` | `[2]` | —（P1 不可用） | 30–100 | 3 | 2.4 / 1.92 | windup 0.55；active 0.11 / gap 0.28 / active 0.11 / gap 0.32 / active 0.14；recovery 0.95；伤害 [16,16,24] |
| `ember_rain` | `[2]` | —（P1 不可用） | 70–320 | 2 | 3.0 / 2.4 | windup 0.75；active 0.90（3 轮 ×0.30）；recovery 0.80；伤害 [15,15,15]；`parryable: false` |

说明：

- 默认表里的 `windup/active/recovery/damage/parryable` 等只是基线信息的拷贝；**实际伤害与帧数据以主控 config 为准**，AI 只消费 `phases / minRange / maxRange / weight / cooldown`（以及可选的 P2 范围字段）。
- `weight` 与 `cooldown` 是 AI 侧参数（主控 config 未提供权重/冷却），主控如要调手感可在构造时覆盖 `attacks`。
- `ground_slam` 内置 `maxRangeP2: 132.25`（115×1.15）；P2 冷却 = `cooldown × 0.8`，在招式结束时按当时阶段写入。

### 2.4 返回的意图（精确字段）

| action | 形状 | 何时返回 |
|---|---|---|
| `dead` | `{ action: 'dead' }` | HP ≤ 0 后进入终态；之后每次 `update` 都返回 dead，直到 `reset()` |
| `busy` | `{ action: 'busy' }` | 正在出招 / roar / 硬直（或异常 busy 未清） |
| `roar` | `{ action: 'roar', phase: 2, duration: 1.15 }` | 首次检测到 HP ≤50% 且当前 phase=1 且未 busy；只返回一次，之后 busy 直到 `onRoarFinished()` |
| `attack` | `{ action: 'attack', attackId, facing, phase }` | 选中并开始一招；之后 busy 直到 `onAttackFinished()` / `notifyAttackEnd()` |
| `idle` | `{ action: 'idle', facing, phase }` | 决策等待中（不移动）；或范围内招式全在冷却；或贴脸（<28px）无招可用；或已在竞技场边界不能继续前压 |
| `move` | `{ action: 'move', dir, speed, facing, phase }` | 朝玩家移动；`dir`/`facing` ∈ {−1,1}（重合时 +1）；`speed` 为当前移速（P1 46，P2 57.5） |

所有意图字段均为有限数；`ctx` 缺字段/NaN 时不会产生 NaN。

### 2.5 方法一览

| 方法 | 行为 | 返回 |
|---|---|---|
| `reset()` | 恢复初始：phase=1、busy 清空、hp=maxHp、所有冷却 0、计时器 0、历史清空、PRNG 状态回到 seed、开场接近计时重置 | 新状态快照 |
| `update(dt, ctx)` | 每帧推进并返回意图。`dt` 有限且 >0 时 clamp 到 `[0.001, 0.1]`；`dt ≤ 0 / NaN / ±Infinity / 非数字` 按 0 处理（不推进）；`ctx` 缺省/非法字段沿用上一次合法值 | 意图对象 |
| `onAttackFinished(result = {})` | 主控确认当前攻击结束。允许在任意非死亡状态调用；若在出招中则清 busy、为该招写入冷却（P2 按 ×0.8）、按当前阶段用 seeded RNG 采样下一次决策等待并加上弹反压力补偿；可传 `{hp, maxHp}` 更新 HP | 新状态快照 |
| `notifyAttackEnd(result)` | `onAttackFinished` 的别名 | 同上 |
| `onRoarFinished()` | 仅在 `busy && busyReason==='roar'` 时生效：清 busy、`phase=2`、`roarDone=true`、清压力、按 P2 采样一次决策等待；其它状态调用为 no-op | 新状态快照 |
| `onParry(result = {})` | 主控在 Boss 被弹反时调用。空闲/等待：下一次决策等待额外 +0.25s；busy：内部 `parryPressure += 1` | `{ nextDelayBonus, parryPressure }` |
| `onStagger(duration = 1.0)` | 令 AI 进入硬直 busy 至少 `duration` 秒（内部计时，`update` 递减）；会打断当前攻击；roar 演出期间忽略；硬直结束恢复空闲并采样一次决策等待；已处于硬直时取 `max(剩余, duration)` | 新状态快照 |
| `notifyHit(hp, ctx = {})` | 仅记录最新 HP（可选记录 `ctx.maxHp`），不直接触发 roar、不改变 busy/阶段 | 新状态快照 |
| `onHit(hp)` | `notifyHit` 的别名 | 新状态快照 |
| `getState()` | 纯数据快照（深拷贝 cooldowns / attackHistory），外部修改不影响内部 | 状态对象 |

### 2.6 `getState()` 字段

任务书要求字段全部提供：

`phase`(1/2)、`busy`(bool)、`busyReason`(`'attack'|'roar'|'stagger'|null`)、`mode`、`currentAttack`(id|null)、`timer`、`idleTimer`、`parryPressure`、`seedState`(uint32)、`attacksUsed`(已开始攻击次数，number)、`roarDone`(bool)、`lastAttackId`(id|null)。

额外便于断言的字段：

`hp`、`maxHp`、`dead`、`facing`、`pendingDelayBonus`、`openingDone`、`openingTimer`、`roarPending`、`cooldowns`（`{id: 剩余秒}` 副本）、`attackHistory`（按开始顺序的 id 数组副本）。

`mode` 取值：`'opening'`（开场接近）、`'waiting'`（决策等待中）、`'ready'`（等待已结束、每帧评估选招/移动/冷却等待）、`'attack'`、`'roar'`、`'stagger'`、`'dead'`。`timer` 语义：attack 时为本次出招已持续秒数；roar/stagger 时为剩余秒数（roar 到 0 后仍 busy 直到 `onRoarFinished`）；其余为 0。

### 2.7 每帧状态机顺序（`update`）

1. 若已 `dead` → 直接返回 `{action:'dead'}`（不再读 ctx，终态冻结）。
2. `dt` 归一化；读取 ctx（`hp/maxHp/bossX/playerX/poise` 逐个做有限数校验；计算 `facing`，重合取 +1）；若 HP ≤0 → 进入 dead 并返回 dead。
3. HP ≤ 50% 且 phase=1 时锁存 `roarPending`（出招期间也算“首次检测到”）。
4. 冷却与开场接近计时递减（按 clamp 后的 dt）。
5. busy 分支：
   - `roar`：递减 roar 计时并返回 busy（不自动结束，等 `onRoarFinished`）；
   - `attack`：累计 `timer` 并返回 busy（不自动结束，等 `onAttackFinished`）；
   - `stagger`：递减计时，未到 0 返回 busy；到 0 则清 busy、按当前阶段采样决策等待（若期间 HP 跌破 50% 则先返回 roar）。
6. 若 `roarPending` 或 `hp/maxHp ≤ phase2Threshold`（且 phase=1、未 roarDone）→ 返回 roar 并进入 roar busy。
7. 若 `idleTimer > 0`：递减；仍 >0 返回 idle；本次归零则继续往下决策。
8. 若开场接近未结束：若与玩家距离 ≤ 当前阶段所有已解锁招式中最短的 `maxRange`（默认表 P1/P2 都是 95），立即结束接近；否则朝玩家 move（边界则 idle）。超过 `openingDuration`（默认 0.6s）也会结束接近。
9. 正常选招（见 2.8）；无候选时按规则返回 idle 或 move。

### 2.8 选招算法（`_decide`）

1. 计算 `dist = |playerX - bossX|`。
2. 对每招：阶段过滤（`phases` 含当前 phase）→ 距离过滤（`minRange ≤ dist ≤ maxRange`，含边界；P2 用 P2 范围）→ 记录 `anyInRange`；冷却 ≤0 才进入候选。
3. 无候选：若 `anyInRange`（范围内但有招在冷却）或 `dist < 28` → `idle`；否则 `move` 朝玩家（已在竞技场左/右边界且方向朝外 → `idle`）。
4. 避免连续重复：候选数 >1 时排除 `lastAttackId`（若排除后为空则保留，即“只有一个可选”时允许重复）。
5. 权重轮盘：候选只剩 1 个直接选；否则用 mulberry32 抽一次 `roll = rng() * Σweight`，按 `attacks` 数组顺序累加，取第一个 `roll < 累计和` 的候选。
6. 开始攻击：`busy=true, busyReason='attack', currentAttack=id, lastAttackId=id, timer=0, idleTimer=0, parryPressure=0, pendingDelayBonus=0, attacksUsed++, attackHistory.push(id)`，返回 attack 意图。**该招冷却此时不启动**，直到 `onAttackFinished` 才写入 `cooldown × (phase===2 ? 0.8 : 1)`。
7. 冷却对所有招式在每次存活 `update` 时递减（包括 busy 期间）；`decay` 对 `≤1e-9` 的浮点残差归零，避免 60Hz 下多等一帧。

### 2.9 阶段、roar、弹反、硬直的精确语义

- **二阶段入口**：`phase` 在 `onRoarFinished()` 才变为 2；roar 意图固定 `phase: 2` 表示“即将进入 P2”，但 `getState().phase` 在 roar 演出期间仍为 1（与“`onRoarFinished` 把 phase 置为 2”一致）。roar 的 `phase:2` 仅返回一次；`roarDone=true` 后任何 HP 变化都不再触发。
- **出招期间 HP 跌破 50%**：出招 busy 期间 `update` 仍返回 `{action:'busy'}`（不打断主控正在播放的招式）；`onAttackFinished` 会记录 `roarPending` 并设置短等待，但**下一次 `update` 优先返回 roar**，不会直接选下一招。`onAttackFinished({hp: 0})` 直接进入 dead。
- **冷却**：每招独立；仅在该招结束（`onAttackFinished` 且当时 busyReason 为 attack）时写入；P2 倍率按“结束时所在阶段”取（P1 出招、结束时仍 P1 → 不缩放；进入 P2 后不会追溯缩放已有冷却）。
- **等待**：每次 `onAttackFinished` / `onRoarFinished` / 硬直结束 / 空闲弹反都会采样 `[idleMin, idleMax]`；P1 0.65–0.95s，P2 0.35–0.60s；`onAttackFinished` 的等待再加弹反压力补偿（`min(parryPressure,3) × 0.12`）。
- **`onParry`**：空闲/等待/开场状态 → `idleTimer += 0.25`、`pendingDelayBonus += 0.25`（可叠加），返回 `{nextDelayBonus: 累计待生效加成, parryPressure: 当前值(通常0)}`；攻击 busy → `parryPressure += 1`，返回 `{nextDelayBonus: min(pressure,3)×0.12 (+pending), parryPressure}`，在 `onAttackFinished` 转为等待加成后清零。roar/stagger 期间调用也会记录 `parryPressure`，但分别在 `onRoarFinished` / 硬直结束时清零，不产生延迟。
- **`onStagger`**：打断当前攻击（`currentAttack=null`，被取消的招不进入冷却），硬直结束后按当前阶段采样一次等待；若硬直期间 HP 跌破 50%，在硬直结束的那次 `update` 直接返回 roar；roar 演出中调用忽略；`duration` 缺省/非法/负数回退 1.0，`0` 合法（下一次 update 立即结束）。
- **`onAttackFinished` 的边界**：roar/stagger busy 中调用为 no-op（不清 busy，不打断演出/硬直），仅更新 HP；空闲/ready 中调用等同于“结束一次动作”：清 busy 并采样一次等待；dead 中调用为 no-op 且不改 HP。`result.hp` / `result.maxHp` 合法时更新内部记录。
- **`notifyHit/onHit`**：只记录 HP（及可选 maxHp），不设置 `roarPending`、不判死；下一次 `update` 读取（或沿用）该 HP 后按正常流程进入 roar/dead。dead 后调用忽略。
- **`reset()`**：清空上述所有状态与 RNG；`getState().seedState` 回到 `seed >>> 0`。
- **裁判/防作弊**：只读 `bossX, playerX, hp, maxHp, poise`；不读按键、不读时间、不用全局随机。

---

## 3. 给主控的集成调用顺序

### 3.1 伪代码（与 `src/game/enemies.js` 现有接法一致）

```js
// 1) 开始遭遇：创建 AI（主控现在每次 beginBossEncounter 都会 new 一个新的）
const ai = new AV.BossAI({
  seed: 20260717 + ngPlus * 131 + bossAttempts * 17,
  maxHp: boss.maxHp,
  arena: { left: arena.left, right: arena.right }
});
boss.phase = 1;
boss.state = 'idle';

// 2) 每帧：只在 Boss 没有处于“主控自己播放的攻击/roar/硬直动作”时调用 update
function updateBoss(dt, game, boss, ai) {
  if (boss.dead) { /* 主控可不再调用 AI；如需 AI 同步 dead，可调用 ai.notifyHit(0) */ }
  if (boss.state === 'attack') { playBossAttack(dt); return; } // 主控帧数据执行
  if (boss.state === 'roar') {                               // 1.15s 演出
    boss.roarT += dt;
    if (boss.roarT >= boss.roarDuration) {
      boss.phase = 2;
      ai.onRoarFinished();                                   // 必须：清 roar busy、AI 置 phase=2
      game.onBossPhase2(boss);
      boss.state = 'chase';
    }
    return;
  }
  if (boss.state === 'stagger' || boss.state === 'poisebreak') {
    // 注意：这里不调用 ai.update 会让 AI 的 onStagger 计时在演出结束后才开始，见 §7.2
    boss.staggerT += dt;
    if (boss.staggerT >= boss.staggerDuration) boss.state = 'chase';
    return;
  }

  const intent = ai.update(dt, {
    bossX: boss.x, playerX: game.player.x, hp: boss.hp, maxHp: boss.maxHp, poise: boss.poise
  });

  switch (intent.action) {
    case 'dead':  boss.markDead(); break;
    case 'busy':  break;                                     // 等主控完成动作；不要重复出招
    case 'roar':
      boss.state = 'roar'; boss.roarT = 0; boss.roarDuration = intent.duration; boss.attack = null;
      game.onBossRoar(boss);                                 // 爆发特效/震屏/慢动作（无伤）
      break;                                                 // 演出结束调用 ai.onRoarFinished()
    case 'attack':
      boss.startAttack(intent.attackId, intent.facing, intent.phase);
      break;                                                 // 招式完整播完后调用 ai.onAttackFinished({hp, maxHp})
    case 'move':
      boss.state = 'chase';
      boss.facing = intent.facing;
      boss.x = clamp(boss.x + intent.dir * intent.speed * dt, arena.left, arena.right);
      break;
    case 'idle':
    default:
      boss.state = 'idle';
      boss.facing = intent.facing;
      break;
  }
}

// 3) 主控事件 → AI 回调
function finishBossAttack(boss, ai) {            // 攻击 endAt 到达（含被玩家弹反后自然结束）
  ai.onAttackFinished({ hp: boss.hp, maxHp: boss.maxHp });   // 或 ai.notifyAttackEnd(...)
}
function onBossParried(boss, ai) {               // 玩家弹反成功（每次）
  ai.onParry({ hp: boss.hp, maxHp: boss.maxHp });
  // 主控可继续当前出招（Boss 被弹反不取消出招，除非破绽）；若另加受创硬直，注意 §7.2 的硬直计时
}
function onBossPoiseBreak(boss, ai, dur) {       // 破绽/破防
  if (boss._aiBusyAttack) { ai.onAttackFinished({ hp: boss.hp, maxHp: boss.maxHp }); boss._aiBusyAttack = false; }
  ai.onStagger(dur);
}
function onBossDamaged(boss, ai) {               // 可选
  ai.notifyHit(boss.hp, { maxHp: boss.maxHp });  // 只记 HP；update 每次也会读 ctx.hp
}
```

### 3.2 回调触发点对照

| 主控时机 | 必须调用的 AI 方法 | 说明 |
|---|---|---|
| `update` 返回 `attack` 后，招式帧数据全部播完 | `onAttackFinished({hp, maxHp})` / `notifyAttackEnd` | 不调用则 AI 永远 busy；调用后进入决策等待，且从此刻开始计该招冷却 |
| `update` 返回 `roar` 后，约 1.15s 演出结束 | `onRoarFinished()` | 仅在 roar busy 时生效；清 busy 并把 phase 置 2 |
| 玩家弹反 Boss 成功 | `onParry({hp, maxHp})` | Boss 被弹反不取消出招（除非破绽）；本模块不改变主控动作，只在招式结束或空闲时转化为延迟 |
| 破绽/破防（主控想给 AI 也上锁） | `onStagger(duration)` | 仅当主控在硬直期间仍持续调用 `update` 时才是严格 duration（见 §7.2） |
| 造成伤害/死亡（可选） | `notifyHit(hp)` / `onHit(hp)` | 不调用也行：`update` 的 `ctx.hp` 会更新 |
| 重开/复活/新遭遇 | `reset()`（或直接 new 一个） | 主控现在每场 `beginBossEncounter` 都 new 新实例 |

---

## 4. 关卡 / Boss 设计建议

明确标注：**【已实现】= 本模块代码里已有且可单测；【建议】= 本模块未实现、需要主控/关卡/UI 落实的设计意见。**

### 4.1 已由本模块实现

- 【已实现】5 个默认招式的 id、阶段、选招范围、权重、冷却；P1 仅 3 招，P2 解锁 `crown_breaker` / `ember_rain`。
- 【已实现】二阶段 50% 阈值、一次性 `roar`（1.15s、无伤、busy 等主控确认）、P2 移速 ×1.25、冷却 ×0.8、决策等待 0.65–0.95s → 0.35–0.60s、`ground_slam` 范围 +15%。
- 【已实现】每个招式结束后的强制等待（不允许每帧连招）、权重轮盘、避免连续重复同一招、冷却门控、距离门控（贴脸不选 `lunge_slash`/`ember_rain`，<28px 不继续贴脸）。
- 【已实现】弹反反馈：空闲弹反 +0.25s、出招中每次弹反压力 +0.12s（最多 +0.36s）并清零。
- 【已实现】硬直 busy、受击 HP 记录、死亡终态、可复现的 seeded 随机、`reset()`。
- 【已实现】竞技场边界感知（会推离边界时返回 idle，交由主控 clamp）。
- 【已实现】`AV.BOSS_CHALLENGE` 数据（`boss_parry_2` / `逆火之躯` / 2 次弹反 / `counter_ember`）。

### 4.2 关卡与遭遇结构【建议】

1. **三段式遭遇**（建议，模块不负责场景/镜头/门）：
   - 第一段「王座前厅」（约 x=1242–1312）：存放余火碑文/祭坛检查点，铺设“无冠者”叙事（空王座、褪色誓言），不刷杂兵，降低进入 Boss 战前的资源压力。
   - 第二段「雾门/王座门槛」（约 x=1300–1312，`bossArena.trigger`）：玩家跨过 `trigger` 后关门（`gateX=1300` 边界）、锁定镜头到 1440 中轴；Boss 从王座前 `bossX=1480` 起身，播一次出场（非战斗）动作后进入 AI 循环。现在 AI 的开场接近窗口（0.6s / ≤95px）天然承担“起身压近”的节奏。
   - 第三段「王座决战」（竞技场 x∈[1300,1578]）：P1 教学与读招 → 50% 一次 roar 转阶段 → P2 压力测试 → 击杀结算（成就 `boss_slayer`、挑战 `bossParryCount`、击败后存档/回祭坛）。
2. **Boss 两阶段节奏**：
   - P1（100%–50%）：只用 `double_slash` / `ground_slam` / `lunge_slash`，让玩家学习“前摇 → 弹反/闪避 → 后摇反击”的节奏；0.65–0.95s 决策等待 + 1.2–2.0s 冷却已经留出反击窗口。
   - 转阶段：HP 首次 ≤50% 时由 `update` 返回 `roar`，主控播放 1.15s 无伤爆发演出（参考 `game.onBossRoar`：慢动作、震屏、闪白、Boss 爆发特效、冲击环），在演出结束调用 `onRoarFinished()` 并把 `phase` 设为 2。建议演出期间给玩家一个“后撤/调整站位”的心理提示（如冲击波把玩家轻推或镜头拉远），但**不要造成伤害**。
   - P2（≤50%）：解锁 `crown_breaker`（30–100 三连斩，第三段带小冲击环）与 `ember_rain`（70–320，3 个半径 32 的延迟落火圈，红圈预警、不可弹反）；移速 57.5 px/s、冷却 ×0.8、决策等待 0.35–0.60s。压迫感来自“更快 + 更多选择”，但仍保留每招后等待与可弹反/可走位窗口。
3. **挑战目标「逆火之躯」**：
   - 数据已实现为 `AV.BOSS_CHALLENGE`；建议 UI 在 Boss 血条下方显示“弹反 0/2”，只在同一场 Boss 战内累计（主控 `game.js` 现已有 `bossParryCount`；死亡重置、过关结算），达成 2 次后解锁被动 `counter_ember`（在配置中已存在），并弹出与 `BOSS_CHALLENGE.name/description` 一致的提示。
   - **注意命名差异**：任务书要求 `AV.BOSS_CHALLENGE.name = '逆火之躯'`，而 `config.js` 的 `bossChallenge` 目前是 `name: '逆火试炼'`、描述带句号且用 `desc` 字段。本模块严格按任务书导出；建议主控统一二者文案（或确认以 config 为准后由协调者更新任务口径）。
4. **对玩家公平性**：
   - 所有招式都有 0.55–0.80s 前摇与 0.65–0.95s 后摇；本模块在每招后强制等待（P1 0.65–0.95s、P2 0.35–0.60s）且避免连续同招（只有唯一候选才允许重复），所以不会出现“零帧连招”。
   - 远程 `ember_rain` 只从 70px 外释放（不贴脸），落点在玩家当前位置及左右邻位并提前红圈预警，玩家可走位或闪避；它不可弹反（`parryable:false`）。
   - `lunge_slash` 只从 85px 外释放并在前摇给红线；`ground_slam` 是近身范围技、前摇 0.8s，可闪避（P2 范围 +15% 但仍是 0.8s 前摇）。建议 P2 用更醒目的冲击环/红色范围提示。
   - AI 只使用 `bossX/playerX/hp/maxHp/poise` 等合法信息，不读玩家按键、不读输入缓冲、不读真实时间；相同 seed 完全可复现，便于 QA 与回放。
   - 二阶段不是“无理加速”：P2 的最小决策等待仍有 0.35s，且冷却仍独立门控；若实测偏难，可优先调 `weight/MaxRange` 或 `phase2CooldownScale`，而不是砍掉等待。

### 4.3 可调参数与调优建议【建议】

- 若主控想要每场不同的手感：`new AV.BossAI({ seed, maxHp, arena, attacks, idleMinP1, ... })`；`attacks` 会整体替换默认表。
- 建议值（可作为起点，需实机试玩确认）：`double_slash` 权重 3、冷却 1.2；`lunge_slash` 权重 2、冷却 1.8；`ground_slam` 权重 2、冷却 2.0；`crown_breaker` 权重 3、冷却 2.4；`ember_rain` 权重 2、冷却 3.0（本模块默认即此）。
- `openingDuration` 可设为 `0` 关闭开场接近，或设为 `0.4–0.8` 调整 Boss 入场压迫感。
- NG+：主控已用 `seed = 20260717 + ngPlus*131 + attempts*17` 与 `maxHp` 缩放；AI 会随 `maxHp` 自动按比例判断 50% 阈值，无需改 AI。

---

## 5. 测试说明

### 5.1 命令与真实输出摘要

环境：Node v24.22.0，macOS，工作目录为仓库根 `合金弹头类游戏/`。

```text
$ node --check games/ashen-vow/src/game/boss-ai.js
（无输出，exit=0）

$ node --test games/ashen-vow/tests/unit/boss-ai.test.js
✔ exports: AV.BossAI, AV.BOSS_CHALLENGE and default attack table match the contract
✔ constructor defaults and option overrides are reflected in a defensive getState snapshot
✔ initial 1450/1320 fight: opens with move(-1), closes in, then attacks with a legal P1 move
✔ same seed + same 1000-step scripted fight => identical intents/states; reset replays identically; Math.random is never used
✔ different seeds can produce different sequences, and the weighted roulette follows weights
✔ attack selection avoids repeating the last attack (alternates with two choices, never repeats with three)
✔ at 35px the boss never selects ember_rain or lunge_slash; P1 never selects P2-only attacks
✔ phase filtering and P2-only unlocks are enforced with custom attack tables
✔ phase 2 extends ground_slam reach by 15% (115 -> 132.25)
✔ close-range and cooldown fallbacks: face-hugging and in-range cooldowns idle, out-of-range moves, arena edges idle
✔ attack stays busy until onAttackFinished/notifyAttackEnd, then waits before the next attack
✔ phase 2: idle wait 0.35-0.60s, cooldown x0.8 and move speed x1.25 apply only after roar
✔ HP <= 50% triggers a single roar; onRoarFinished sets phase 2 and unlocks P2-only attacks
✔ HP crossing 50% during an attack roars right after onAttackFinished, never mid-attack; idle drops roar immediately
✔ death is terminal ({action:"dead"}), ignores every callback, and reset() revives
✔ onParry while idle/waiting adds 0.25s; while attacking converts pressure at +0.12s each (cap +0.36s)
✔ onParry edge cases: dead, roar and stagger states stay legal
✔ onStagger holds busy for at least the duration, then recovers with a decision wait
✔ HP crossing 50% during a stagger roars as soon as the stagger ends (not before)
✔ custom attack table sanitisation and defensive copies isolate the AI from caller mutations
✔ 2000-step scripted fight stress: legal intents, legal attacks, waits between attacks, single roar, terminal death
✔ robustness: missing/NaN ctx, invalid dt, huge dt and weird values never produce NaN intents or crashes
✔ player overlap faces +1; facing always follows the player side; update/position inputs are not corrupted
✔ onAttackFinished is safe in any non-dead state (idle/ready, roar, stagger) and tolerates bad args
ℹ tests 24
ℹ suites 0
ℹ pass 24
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 64.033334
```

补充：单独跑同目录其它 Bot 的测试文件也全绿；`node --test games/ashen-vow/tests/unit/*.test.js` 合并运行 107 tests / 107 pass（约 4.56s，其中大部分是 FX 测试），本文件自身约 0.065s，满足“测试总时长 < 2 秒”。

### 5.2 覆盖矩阵（对应任务书 8 项必测）

| 任务书要求 | 对应测试（文件内名称） |
|---|---|
| 1. 构造默认与 `AV.BOSS_CHALLENGE` 导出 | `exports: AV.BossAI, AV.BOSS_CHALLENGE ...`、`constructor defaults and option overrides ...` |
| 2. 初始 1450/1320 → move(−1)，接近并等待后出合法 attack | `initial 1450/1320 fight: opens with move(-1), closes in, then attacks with a legal P1 move`（同时测了主控移动 Boss 与 Boss 固定两种路径；移动时首个攻击由种子在 `lunge_slash` / `ground_slam` 间决定） |
| 3. 确定性（相同 seed 1000 步；reset 重放；不同 seed 可不同） | `same seed + same 1000-step scripted fight ...`（含 roaring、parry、stagger、死亡，逐步 `deepEqual` 意图与状态；`Math.random` 被替换为 throw）、`different seeds can produce different sequences, and the weighted roulette follows weights`、`attack selection avoids repeating...` |
| 4. 范围约束（35px 不选 ember/lunge；贴脸冷却 idle；P1 不选 P2 招） | `at 35px the boss never selects ember_rain or lunge_slash; P1 never selects P2-only attacks`、`phase filtering and P2-only unlocks...`、`phase 2 extends ground_slam reach by 15%...`、`close-range and cooldown fallbacks...`、`player overlap faces +1...` |
| 5. 冷却与 busy（不回调一直 busy；回调后等待；等待结束才下一招） | `attack stays busy until onAttackFinished/notifyAttackEnd, then waits before the next attack`、`phase 2: idle wait 0.35-0.60s, cooldown x0.8 ...`、`close-range and cooldown fallbacks...` |
| 6. 阶段转换（≤50% → 一次 roar；roar 期间 busy；onRoarFinished 后 phase=2 解锁 P2；不再 roar；死亡 dead） | `HP <= 50% triggers a single roar ...`、`HP crossing 50% during an attack roars right after onAttackFinished ...`、`HP crossing 50% during a stagger ...`、`death is terminal ...` |
| 7. onParry 与 onStagger（硬直 busy / 结束恢复；弹反延迟/压力；不产生非法状态） | `onParry while idle/waiting adds 0.25s; while attacking converts pressure ...`、`onParry edge cases ...`、`onStagger holds busy for at least the duration ...`、`onAttackFinished is safe in any non-dead state ...` |
| 8. 2000 步脚本化压力测试（合法动作、无 NaN、不每帧出招、间隔等待） | `2000-step scripted fight stress: legal intents, legal attacks, waits between attacks, single roar, terminal death` |
| 额外健壮性 | `robustness: missing/NaN ctx, invalid dt, huge dt ...`、`custom attack table sanitisation and defensive copies ...` |

### 5.3 测试方法说明

- 测试不依赖真实计时器、不依赖浏览器；用 `driveFight(ai, options)` 模拟主控：根据返回的 `move` 移动 Boss（并 clamp 到 arena）、按基线帧时长累计 busy、在结束时调用 `onAttackFinished`、roar 时逐帧 busy 后调用 `onRoarFinished`、按帧号注入 `onParry` / `onStagger`、按时间函数改 HP 与玩家位置。
- 确定性测试临时把 `Math.random` 设为 `throw`，并在 `finally` 里恢复，证明模块内部不触碰全局随机；测试文件自身只用固定 LCG（`makeLcg`）与 `Math.sin` 生成脚本化输入。
- 轮盘权重测试用 700 个固定 seed（1..700）的首次选招统计：权重 5:1:1，断言最高权重出现次数 > 次高 ×2、三者都出现、最高占比落在 0.6–0.83（期望 5/7≈0.714），是确定性测试而非概率抖动。
- 所有测试步骤均无 `Math.random`、无网络、无文件 I/O；总时长约 64–68ms。

---

## 6. 与任务书的偏差 / 补充（重要）

1. **新增开场接近窗口 `openingDuration`（默认 0.6s）**——**这是有意的行为补充**。
   - 原因：任务书测试要求 2 写“初始远距离（如 bossX=1450, playerX=1320）预期 move 朝玩家”。但 1450/1320 相距 130px，按基线 `lunge_slash` 射程 85–220 已经可出招；若严格只按“在射程且冷却好 → attack”，首个意图会是 attack 而不是 move。
   - 实现：`reset()` 后 0.6s 内（或直到与玩家距离 ≤ 当前阶段最短招式射程，默认表为 95px）不选招，只朝玩家 move（<28px 或边界则 idle）；到点或到位后进入常规循环。`openingDuration: 0` 可完全关闭。
   - 影响：开局最多延迟 0.6s 出招；对固定 1450/1320 场景，0.6s 后以 `lunge_slash` 出招（距离 130）；若主控把 Boss 推近到 ≤95px，则到位立即出招（通常有 2–3 个候选，由种子决定）。单测 `initial 1450/1320 ...` 同时覆盖主控移动与 Boss 固定两种路径。
2. **`phase` 只在 `onRoarFinished()` 置 2；roar 意图的 `phase:2` 是“即将进入 P2”**。`onAttackFinished` 在 HP 跌破 50% 时只锁存 `roarPending`，不提前改 `phase`，确保下一次 `update` 先返回 roar、且不会在 roar 前用 P2 招/冷却倍率。`getState().phase` 在 roar 演出期间为 1；若主控希望状态立即显示 2，可读意图的 `phase` 字段或 `roarPending`。
3. **`onAttackFinished` 在 roar/stagger busy 期间不清 busy**（只更新 HP）。任务书说“清除 busy”，但如果 roar 期间清 busy，roar 就不再是“直到 onRoarFinished”，且会破坏阶段转换；硬直同理。正常出招、空闲、ready 状态调用均按任务书清除/设置等待。
4. **`onRoarFinished()` 额外给一次 P2 决策等待（0.35–0.60s，消耗一次 seeded RNG）**。任务书只写“清除 busy 并把 phase 置为 2”；额外等待是为了避免 1.15s 演出结束瞬间贴脸出招，并让“P2 决策更快”体现在数值上。若主控希望演出后立刻行动，可反馈调整（当前测试与 §8 风险中已注明）。
5. **`onParry` 在 roar/stagger 期间**：按字面 `busy → parryPressure += 1` 记录，但在 `onRoarFinished` / 硬直结束时清零，不转化为延迟（避免把 roar 期间的“弹反”延迟带到下一招）。空闲/等待时 +0.25s 可多次叠加；返回的 `nextDelayBonus` 是“累计/预计将生效的额外延迟”，`parryPressure` 是当前压力层数。
6. **“所有可用招式冷却中时返回 move” vs 详细规则“范围内但都在冷却 → idle”**：实现采纳详细规则（更具体）：只要距离落在任一当前阶段已解锁招式的范围内但无可用候选（或在 <28px 贴脸）→ `idle`；不在任何射程内才 `move`。因此不会出现“在近战范围却因冷却中而主动贴脸”的情况。若所有招都在冷却且玩家在射程外，返回 `move` 接近。
7. **`ground_slam` 的 P2 范围 +15%**：默认表实现为 `maxRangeP2: 132.25`；自定义 `attacks` 需要显式给 `maxRangeP2` 或 `phase2RangeScale`（否则 P2 仍用原 `maxRange`）。`parryable` 等字段不参与 AI 决策。
8. **新增导出/选项/状态字段**：`AV.BOSS_DEFAULT_ATTACKS`、`openingDuration`、`phase2SpeedScale`、`phase2CooldownScale`、`roarDuration`；`getState()` 在要求字段之外附带 `hp/maxHp/dead/facing/pendingDelayBonus/openingDone/openingTimer/roarPending/cooldowns/attackHistory`；`attacksUsed` 为 number（已开始攻击次数），另有 `attackHistory` 数组。
9. **死亡终态冻结**：`dead` 后忽略一切 ctx/回调（`notifyHit`、`onAttackFinished` 均不改 HP），只有 `reset()` 复活；`update` 在 dead 后不再读取 ctx，保证终端稳定。
10. **`onAttackFinished` 在空闲/ready 状态调用**：按“结束一次动作”处理，会采样一次等待；允许重复调用、允许 `null`/非对象参数，不抛错。
11. **`onStagger` 的 duration 规则**：缺省/`NaN`/负数 → 1.0；`0` 合法；已有硬直时取较大值；roar 中忽略；dead 中忽略。
12. **与主控 config 的观察差异（未修改主控）**：`config.js` 中 `ground_slam.parryable` 为 `false`（任务书基线写“弹反可但更难”）、`world.bossArena.right=1578`（任务书基线 1565；主控会作为 `arena` 传入，AI 以传入为准）、`bossChallenge.name='逆火试炼'` 且描述带句号（任务书要求 `AV.BOSS_CHALLENGE.name='逆火之躯'`，本模块按任务书）。这些属于主控数据/口径差异，供协调者决定是否统一。

---

## 7. Node 级集成冒烟（非真机、非浏览器）与发现

在仓库根目录用 `node` 临时 heredoc（**未写入任何文件**）加载真实的 `games/ashen-vow/src/config.js`、`src/game/boss-ai.js`、`src/game/enemies.js`，用 stub 的 `game` 对象（`fx` 为全 no-op Proxy、`enemyStrike` 返回 `{outcome:'dodged'}` 或计数、`scheduleDelayedAoe`/`sfx`/`shake`/`onBossRoar`/`onBossPhase2`/`onEnemyPoiseBreak` 为桩）实例化 `AV.Enemy`，调用 `beginBossEncounter` 后按 `dt=1/60` 驱动真实的 `boss.update(dt, game)`。这只是逻辑级集成冒烟，**不是浏览器/真机/完整游戏运行**，也没覆盖渲染、输入、音频、存档。

### 7.1 冒烟结果（真实 `enemies.js` + `config.js`）

- 40 秒（2400 帧）脚本化对局：玩家在竞技场内正弦移动；t>7.0s 时 `boss.takeHit(game, 200, {poise:0})` 把 HP 打到 180；t≈3.17s 与 t≈9.22s 各调用一次 `boss.onParried(game)`。
- 结果：无异常；共 14 次攻击，**5 个招式 id 全部出现**（P1 `double_slash/ground_slam/lunge_slash`，P2 解锁 `ground_slam/ember_rain/crown_breaker/double_slash` 等）；t≈7.30s 主控收到 roar 意图并触发 `onBossRoar`，t≈8.45s 进入 P2 并触发 `onBossPhase2`；AI 最终 `phase=2, roarDone=true`；弹反压力在 `_finishAttack` 的 `onAttackFinished` 中按 +0.12s 生效。
- 说明：主控现在的调用方式（`beginBossEncounter` 构造参数、`_updateBoss` 的 switch、`_finishAttack`/`onParried`/`_enterPoiseBreak`/`resetAlert` 回调）与本模块 API 完全兼容。

### 7.2 集成发现（需要主控/协调者决策；我未改主控文件）

**发现 A（平衡/命中一致性）：`lunge_slash` 实际命中距离短于 AI 选招上限。**
- 在真实 `enemies.js` 的帧逻辑下用静止玩家测得实际命中距离（从出招瞬间 Boss 位置算起）：

| 招式 | 主控实测命中范围（静止玩家，假 game 计数） | AI 默认选招范围 | 结论 |
|---|---|---|---|
| `double_slash` | 4–124 | 35–95（P1/P2） | AI 范围在实测内，能命中 |
| `lunge_slash` | **71–144** | **85–220**（P1/P2） | **145–220px 被 AI 选中时，即使玩家不动也会空挥** |
| `ground_slam` | P1 0–119；P2 0–132 | P1 0–115；P2 0–132.25 | 基本对齐（主控 P2 实际 `112×1.12+7≈132.4`） |
| `crown_breaker` | 4–148 | P2 30–100 | AI 范围在实测内，能命中 |
| `ember_rain` | 以施法瞬间玩家位置 ±46 落 3 个半径 31 的圈（主控 `scheduleDelayedAoe`） | P2 70–320 | 竞技场宽 278，选招时总在 70–320 内；靠走位/闪避 |

- 原因：AI 默认严格采用任务书基线 `lunge_slash` 85–220；而当前 `config.js` 的 lunge 为 `hits[0] = {range:58, dashSpeed:270, active:0.26}`（`enemies.js` 冲刺约 270×0.26≈70px，加判定约 58+10+单帧位移），实测总够得着约 144px。
- 建议（任选其一，由协调者/主控决定）：
  1. 主控 `config.js` 增强 lunge：提高 `dashSpeed`（例如 ~560–600 或相应增加 `active`/`range`），使实际命中达到 ~220px；或
  2. 主控在 `beginBossEncounter` 里给 `new AV.BossAI` 传 `attacks` 覆盖，把 `lunge_slash.maxRange` 设为实测 ~140；或
  3. 若协调者确认以实际手感为准，可授权我把默认 `lunge_slash.maxRange` 从 220 下调到 ~140（会偏离任务书基线，且需同步更新默认表/测试，所以本 Bot 没有擅自改）。
- 在当前状态下，Boss 在 145–220px 选中 lunge 时仍会播 0.55s 红线前摇并冲刺，玩家不移动也不会受伤（相当于“空挥”），会削弱招式威胁与可学习性。

**发现 B（节奏/硬直叠加）：主控不调用 `ai.update` 的时段会让 `onStagger` 计时延后开始。**
- `enemies.js` 的 `_updateBoss` 在 `state === 'attack'/'roar'/'poisebreak'/'stagger'` 时直接 `return`，不调用 `ai.update`。
- 破绽流程实测（真实 `enemies.js`，t≈7.02s 在三连 `onParried` 后触发 poisebreak）：`_enterPoiseBreak` 先 `ai.onAttackFinished` 再 `ai.onStagger(1.2)`；主控自身 poisebreak 持续 1.2s 后于 t≈8.22s 回到 chase；但 AI 的 1.2s 计时从 8.22s 才开始走（期间 `update` 返回 busy、主控 switch 忽略），到 t≈9.42s 才结束，再等 `idleTimer≈0.74s`，下一次攻击要到 t≈10.17s 才开始。即从破绽触发到 Boss 下次出招约 **3.15s**，而不是主控设计的 1.2s + 一次短等待。
- 弹反但未破绽（主控只调 `onParry`、不取消出招）：这条路径正常、无硬直叠加。实测 t≈3.10s 弹反 `double_slash` 后，Boss 继续把招式播完，t≈4.58s `_finishAttack` 调用 `onAttackFinished` 把压力转为 +0.12s 等待（`idleTimer≈1.01s`），下一招在 t≈5.68s 开始（间隔约 2.5s，含当前招式剩余时间）。
- 建议（任选其一）：
  1. 主控在自身 `poisebreak/stagger`（以及 roar）期间也每帧调用 `ai.update`（对返回的 `busy` 不重复演出即可）——这样 `update` 会照常递减 AI 硬直计时，结束后自然采样等待；或
  2. 主控只在自身硬直开始时调用 `onStagger(0.01)` 之类的占位/不调用 `onStagger`，由主控独自计时；或
  3. 保留现状，把破绽窗口当作约 3s 的“大输出窗”，但建议在 `poiseBreakTime` 上相应缩短（例如 0.6s）以接近设计节奏。
- 本 Bot 未改 `enemies.js`（任务范围限制）；`boss-ai.js` 的 `onStagger` 行为严格按任务书“至少 duration 秒（内部计时）”。

**发现 C（AI 死亡状态未同步，不影响玩法）**：`Enemy.update` 在 `this.dead` 时直接 `return`，`takeHit` 击杀时不调用 `ai.onAttackFinished`/`notifyHit`，因此游戏内 Boss 死亡后 AI 的 `getState().dead` 可能仍为 false、busy 可能仍为 true。主控不再驱动它，所以不影响战斗；若协调者希望 AI 状态与实体一致（例如用于结算/调试），可在击杀时调用 `ai.notifyHit(0)`，或继续 `update` 一帧。

**发现 D（与 `config.js` 的数据口径差异）**：`ground_slam.parryable=false`（基线“可弹反但更难”）、`world.bossArena.right=1578`（基线 1565，主控会作为 `arena` 传入，AI 以传入值为准）、`bossChallenge.name='逆火试炼'`/描述带句号（`AV.BOSS_CHALLENGE` 按任务书为 `逆火之躯`/无句号）。均为主控数据，未修改；建议协调者统一文案与弹反规则口径。

---

## 8. 未完成 / 风险

- **真机/浏览器未验证**：本 Bot 只做了 `node --check`、`node:test` 单测和 §7 的 Node 假 game 集成冒烟；没有在浏览器里实际游玩，渲染/输入/音频/存档/移动端触控均不在本次验证范围。Boss 的实际难度、手感、帧数据与 P2 压迫感需要真机试玩与主控联合调参。
- **`lunge_slash` 145–220px 空挥**（§7.2 发现 A）：当前 AI 默认范围按任务书 85–220，而主控实际命中约 71–144；在主控调整 lunge 或传入覆盖前，该距离段的突进斩会空挥。
- **硬直叠加**（§7.2 发现 B）：主控硬直期间不 `update`，导致破绽/硬直窗长于主控设计（破绽约 3.15s 才下一次出招）。
- **AI dead 状态不同步**（§7.2 发现 C）：仅影响 AI 自身状态查询，不影响游戏流程。
- **`onRoarFinished` 后 P2 等待**（§6 偏差 4）：本模块额外给 0.35–0.60s 等待；若主控希望演出结束立即行动，需要调整（当前 `enemies.js` 能正常循环）。
- **开场接近窗口**（§6 偏差 1）：属于满足测试要求 2 的补充行为；若协调者认为开局应允许 130px 直接 lunge，可在构造参数传 `openingDuration: 0`，或让我改回严格规则（会与当前测试要求 2 冲突，需同步改测试口径）。
- **`ctx` 约定**：`enemies.js` 只传 `bossX/playerX/hp/maxHp/poise`；`attacks` 由本模块默认表决定，主控 config 的招式改动（新增/改名/改距离）不会自动同步到 AI，除非在构造时传入覆盖 `attacks`。当前 5 个 id 已核对一致。
- **挑战文案/口径**：`AV.BOSS_CHALLENGE` 与 `config.bossChallenge` 名称/描述不一致（§7.2 发现 D）；主控目前 UI/进度走的是 config，本导出未被主控引用。
- **未做真实存档/中途恢复**：AI 不序列化/恢复内部状态；主控每场 `beginBossEncounter` 新建实例，符合当前用法。

---

## 9. 复现命令

```sh
# 在仓库根目录执行
node --check games/ashen-vow/src/game/boss-ai.js
node --check games/ashen-vow/tests/unit/boss-ai.test.js
node --test games/ashen-vow/tests/unit/boss-ai.test.js
```

（§7 的集成冒烟使用同目录 `node` heredoc 临时脚本，仅加载并驱动现有文件，不修改任何文件；可按需向协调者索取完整脚本。）

---

## 10. git status 与修改范围确认

```text
$ git status --short ashen-vow
?? games/ashen-vow/
```

说明：本工作区中 `games/ashen-vow/` 整个目录在本次任务开始时未被 git 跟踪（由多个 Bot 并行新建文件），因此 `git status --short ashen-vow` 只能显示目录级的 `?? games/ashen-vow/`，无法逐文件区分。本 Bot 的写操作只针对范围允许的 3 个文件：

- `games/ashen-vow/src/game/boss-ai.js`
- `games/ashen-vow/tests/unit/boss-ai.test.js`
- `games/ashen-vow/docs/bot-reports/04-level-boss.md`

其它同目录文件（`enemies.js`、`config.js`、`game.js`、`player.js`、`fx.js` 等）均为其它 Bot 创建，本 Bot 只读访问过 `config.js` / `enemies.js` 做 §7 冒烟，未写入、未安装依赖。
