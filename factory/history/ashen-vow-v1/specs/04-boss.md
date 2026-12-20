你是《烬誓 ASHEN VOW》项目的「关卡/Boss Bot」。请为最终 Boss「无冠者·厄瑞波斯」实现一个纯逻辑、可单测的 AI 决策模块（不直接绘制、不依赖 DOM/Canvas），并写单元测试。**只允许修改下列文件**，不要改其他 Bot 或主控的文件，不要安装 npm 依赖。

## 任务卡（先写进报告开头）
- 输入：本任务书；主控已确定 Boss 规格（两阶段、招式 id、竞技场约束、直接用途：主控 `src/game/enemies.js` 会实例化本模块并按返回值驱动 Boss 实体）。
- 输出：1 个源码文件 + 1 个单元测试文件 + 1 份报告。
- 修改文件范围（仅这 3 个文件）：
  1. `ashen-vow/src/game/boss-ai.js`
  2. `ashen-vow/tests/unit/boss-ai.test.js`
  3. `ashen-vow/docs/bot-reports/04-level-boss.md`
- 接口依赖：不依赖 config/DOM；纯函数式状态机 + 注入 seed 的确定性随机。经典脚本 IIFE 挂 `globalThis.AV`，Node 24 `require` 可用。
- 验收标准：`node --check` 通过；`node --test ashen-vow/tests/unit/boss-ai.test.js` 全绿；相同 seed 与相同输入序列产生相同决策；没有随机数导致测试不稳定；不虚报真机/集成测试。

## Boss 设计基线（主控实现会用这些招式 id 与帧数据）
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

## 必须实现的 API（`AV.BossAI` 与 `AV.BOSS_CHALLENGE`）
```js
new AV.BossAI({
  seed = 20260717,
  maxHp = 380,
  phase2Threshold = 0.5,
  moveSpeed = 46,
  idleMinP1 = 0.65, idleMaxP1 = 0.95,
  idleMinP2 = 0.35, idleMaxP2 = 0.60,
  attacks = [ {id:'double_slash', phases:[1,2], minRange:35, maxRange:95, weight:3, cooldown:1.2}, ... ], // 可覆盖；默认内置上表 5 招
  arena = { left: 1300, right: 1565 }
} = {})
```
- `reset()`：恢复初始状态（phase=1、清 busy、重置内部计时器与随机种子序列）。相同 seed 下 reset 后重放相同输入应得到相同序列。
- `update(dt, ctx)`：每帧调用（dt 秒，内部 clamp 0.001–0.1 防大跳）。`ctx`：`{ bossX, playerX, hp, maxHp, poise? }`（可缺省字段要有安全默认值），返回一个意图对象：
  - `{ action:'dead' }`：hp ≤ 0（终态，不再出招）。
  - `{ action:'roar', phase:2, duration:1.15 }`：首次检测到 `hp/maxHp <= phase2Threshold` 且当前 phase=1 时返回一次；返回后 AI 进入 busy，直到主控调用 `onRoarFinished()`。在 roar 完成前，后续 update 返回 `{action:'busy'}`。
  - `{ action:'busy' }`：正在出招 / roar / 受击硬直 / 尚未完成上一动作。
  - `{ action:'attack', attackId, facing, phase }`：选择并开始一个招式；返回后 AI 进入 busy，直到主控调用 `onAttackFinished({hp, maxHp})`（或 `notifyAttackEnd` 别名）。`facing` 为 ±1（玩家相对 Boss 的方向；玩家重合时为 1）。
  - `{ action:'idle', facing, phase }`：冷却等待中（不移动）。
  - `{ action:'move', dir, speed, facing, phase }`：朝玩家移动（`dir` = ±1，`speed` = 当前移速，P2 可 ×1.25）。当距离大于所选招式射程/仍需接近，或所有可用招式冷却中时返回。
- `onAttackFinished(result = {})`：允许在任意非死亡状态调用；清除 busy，依据当前 hp 更新 phase（若在出招期间血量跌破 50%，下一次 update 应先返回 roar，而不是直接出招），并设置下一次决策前的短暂等待（P1 0.65–0.95s、P2 0.35–0.60s，由 seeded rng 决定），返回新的内部状态快照。若 `result.hp` 传入则更新内部记录的 HP。
- `onRoarFinished()`：仅当处于 roar busy 时清除 busy 并把 phase 置为 2；返回状态。之后不再触发 roar。
- `onParry(result = {})`：主控在 Boss 被弹反时调用。效果：若 AI 正在等待/空闲，令下一次出招额外延迟 0.25s；若正在 busy，记录 `parryPressure += 1`，在 `onAttackFinished` 时转化为少量额外延迟（每次 +0.12s，最多 +0.36s，之后清零）。返回 `{nextDelayBonus, parryPressure}`。
- `onStagger(duration = 1.0)`：主控在破绽/破防时调用，令 AI 进入 busy 至少 `duration` 秒（内部计硬直计时）；update 在硬直结束前返回 `{action:'busy'}`，结束后恢复空闲并设置一次决策等待。返回状态。
- `notifyHit(hp, ctx = {})` 或 `onHit(hp)`：仅记录最新 HP（可选，update 每次也会读 ctx.hp），不直接触发 roar。
- `getState()`：返回纯数据快照 `{phase, busy, busyReason, mode, currentAttack, timer, idleTimer, parryPressure, seedState, attacksUsed, roarDone, lastAttackId}`（字段可等价，但要足以断言状态）。返回副本，外部修改不影响内部。
- 招式选择规则（必须实现且有测试）：
  - 当前阶段可用：P1 只有 phases 含 1 的招；P2 含 2 的招。
  - 距离过滤：`minRange <= |playerX - bossX| <= maxRange`。
  - 冷却：每招有独立 `cooldown` 秒，出招结束后才开始计时；冷却未到的招不选。
  - 避免连续重复同一招（除非只有一个可选）；用权重轮盘（weights）在候选中选择，随机数来自 seeded PRNG（mulberry32 或等价），不得用 `Math.random()`。若没有候选：距离在任一可用招范围内但都在冷却 → `idle`；否则 → `move` 朝玩家（`dir = sign(playerX - bossX)`；若已越过玩家，dir 反转；不得把 Boss 移出 arena？AI 返回意图即可，lead 会 clamp，但 AI 应知道边界并可返回 idle）。当距离非常近（< 28）且没有近战招可用时也返回 idle/等待，不要无限贴脸。
  - 上次出招后至少等待 idleMin/idleMax 才再次决策；不是每帧连续出招。
  - `ember_rain` 与 `lunge_slash` 等远程招式不应在贴脸时选（由 minRange 保证）。
  - 二阶段：冷却时长可 ×0.8（在 attack.cooldown 上），移动速度 ×1.25；roar 完成后才启用。
- `AV.BOSS_CHALLENGE = { id: 'boss_parry_2', name: '逆火之躯', requiredParries: 2, passiveId: 'counter_ember', description: '在单场无冠者 Boss 战中成功弹反 2 次，解锁被动「逆火之躯」' }`。
- 代码健壮性：`ctx` 缺字段/NaN 时使用安全默认（不要产生 NaN 意图）；`dt<=0` 不推进或 clamp；连续大 dt 调用不崩。

## 测试 `tests/unit/boss-ai.test.js`
至少覆盖：
1. 构造默认与 `AV.BOSS_CHALLENGE` 导出。
2. 初始远距离（如 bossX=1450, playerX=1320, hp=380）预期 `move` 朝玩家（dir=-1），到达攻击范围并等待后能返回合法 `attack`（可能是 lunge_slash 等，由种子决定；不要写死第一招，可循环调用并断言集合）。
3. 确定性：两个同 seed 实例喂相同输入序列（例如 1000 步、每步固定 ctx 或脚本化移动）得到完全相同的动作/招式序列；不同 seed 至少可不同（不强制，但可测某个 seed 下序列差异）。
4. 范围约束：近距离（35px）不会选 `ember_rain`/`lunge_slash`；贴脸且招式冷却时返回 idle 或合法近战；P1 不会选 `crown_breaker`/`ember_rain`。
5. 冷却与 busy：返回 attack 后不调用 `onAttackFinished` 时一直返回 busy；调用后进入等待，不会立刻再出招；等待结束后才出现下一招。
6. 阶段转换：HP 降到 50% 及以下后下一次 update 返回 `roar`（一次）；roar 期间 busy；`onRoarFinished()` 后 phase=2、解锁 P2 招式；之后不再 roar；死亡时返回 dead。
7. `onParry` 与 `onStagger`：stagger 期间 busy，结束后恢复；onParry 增加延迟/压力，且不会造成非法状态。
8. 2000 步随机/脚本化对局压力测试：所有返回动作均在合法集合、无 NaN、Boss 不“每帧出招”（两次 attack 之间至少有等待时间）。
使用 `node:test` + `node:assert/strict`；测试总时长 < 2 秒。

## 报告 `docs/bot-reports/04-level-boss.md`
- 开头完整任务卡。
- 实际实现的 API、默认招式表、AI 参数、给主控集成用的调用顺序伪代码（如何驱动 busy / onAttackFinished / onRoarFinished / onParry / onStagger）。
- 关卡/Boss 设计建议（三段式遭遇、Boss 两阶段、挑战目标、对玩家公平性），明确标注哪些是建议、哪些已由本模块实现。
- 与任务书偏差、测试命令与真实输出摘要、未完成/风险（如真机平衡性、未与完整游戏集成前的有效性）。
- `git status --short ashen-vow` 确认只改自己的 3 个文件。
