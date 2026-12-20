# 02 战斗/复活规则验证 Bot 报告：战斗、技能、弹反与广告复活公平性独立测试

> 角色：《烬誓 ASHEN VOW》战斗程序 Bot（本轮负责战斗/复活规则验证与测试）。模型：bitto / deepseek v4.1 flash。
> 本报告只陈述真实执行结果；未修改任何游戏源码、`index.html`、`css/` 或其他 Bot 的文件。

## 任务卡

- **输入**：`games/ashen-vow/src/config.js`、`src/game/player.js`、`src/game/enemies.js`、`src/game/game.js`、`src/game/boss-ai.js`、`src/core/progression.js`、`src/core/ads.js`、`src/core/revive-fsm.js`、`src/core/storage.js`、`tests/qa/sim-playthrough.js`、`tests/qa/bot-core.js`、`README` / 设计文档（`docs/02-game-design.md`，只读）。
- **输出**：1 个 Node 测试文件 + 1 份报告。
- **修改文件范围（仅这 2 个文件）**：
  1. `games/ashen-vow/tests/unit/combat.test.js`
  2. `games/ashen-vow/docs/bot-reports/02-combat.md`
- **接口依赖**：沿用现有模块的 `globalThis.AV` 挂载方式（`require` 加载经典脚本，加载顺序见 `tests/qa/sim-playthrough.js` 顶部）；参考该脚本的 `FakeInput` 与 `BotCore` 用法；不安装任何 npm 依赖。
- **验收标准**：`node --test games/ashen-vow/tests/unit/combat.test.js` 可运行并真实通过（或如实列出失败项与复现）；测试总时长合理（建议 < 20 秒）；报告列出已覆盖规则、真实结果、Bug 清单与未覆盖项；不得修改游戏代码，不得伪造通过。

## 1. 产出文件

| 文件 | 行数 | 说明 |
| --- | --- | --- |
| `games/ashen-vow/tests/unit/combat.test.js` | 2539 | `node:test` + `node:assert/strict`，36 个用例全部通过（0 失败 / 0 `todo`）；只读驱动真实 `Player / Enemy / BossAI / Game / Progression / AdPolicy / ReviveFSM`，并调用 `sim-playthrough.run()` 回归 |
| `games/ashen-vow/docs/bot-reports/02-combat.md` | 本文件 | 报告 |

未改动：`src/**`、`index.html`、`css/**`、其他 Bot 的测试与报告、`tests/qa/sim-playthrough.js`、`tests/qa/bot-core.js`。

> 协作期间的事实记录：本轮发现并报告了 3 个真实实现缺陷（BUG-1 淬火最大生命 +8 未生效；BUG-2 闪避 0.1s 冷却未生效；BUG-3 精英哨兵被弹反削韧至 0 未进入 1.15s 破绽）。主控在协作期间修复了它们：**22:53:54** 修改 `src/game/player.js`（BUG-1），**23:03:24** 修改 `src/game/player.js` 与 `src/game/enemies.js`（BUG-2、BUG-3）。上述修复均**不是本 Bot 写入**；本 Bot 只写了测试与报告，并把 3 个缺陷都转成了回归用例（2.4、3.7、8.3、4.10）。本报告的最终测试结果基于修复后的当前源码；在 `/tmp` 副本回退任一修复都会使对应用例失败（见 §2.4）。除这些文件外，`src/` 其他文件在本次任务期间未被改动。

## 2. 测试命令与真实输出摘要

### 2.1 验收命令（仓库根目录执行，Node v24.22.0）

```sh
node --test games/ashen-vow/tests/unit/combat.test.js
```

```text
ℹ tests 36
ℹ suites 0
ℹ pass 36
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 91.695917
```

- 连续 5 次运行结果一致：`pass 36 / fail 0 / todo 0`，`duration_ms` 分别为 91.2 / 94.4 / 92.7 / 90.2 / 92.8ms（本机整条命令含 Node 启动约 0.12s，远低于 20s 建议）。
- 无真实等待：全部用固定步长 `game.update(1/60)` 推进；广告时钟用 `AV.AdPolicy({ now: clock })` 注入，只改测试内 `nowMs`；不调用 `setTimeout` / 不等待 180 秒。
- 确定性：暴击由 `Game.rngState`（固定种子）决定；单次伤害断言用集合 `∈ {round(base×倍率), round(base×倍率×1.6)}`，不写死非暴击/暴击。

### 2.2 全量单测回归

```sh
cd games/ashen-vow
node --test tests/unit/*.test.js
```

```text
ℹ tests 183
ℹ pass 183
ℹ fail 0
ℹ todo 0
ℹ duration_ms 4542.547125
```

> 备注（非本任务引入）：Node v24.22.0 下 README 写的 `node --test tests/unit/` 会把目录当模块加载而报 `MODULE_NOT_FOUND`；用 `node --test tests/unit/*.test.js` 可正常运行全部 5 个测试文件。建议主控更新 README 的测试命令（仅为观察，未改 README）。

### 2.3 通过用例清单（36 个，全部 PASS）

| # | 用例 | 结果 |
| --- | --- | --- |
| 1 | 1.1 轻击三连 light1→light2→light3：配置伤害、精力 10/10/14、combo 递增、三段后链重置回 light1 | PASS |
| 2 | 1.2 重击：总时长/后摇长于轻击、伤害更高、耗精力 22，且不接续轻击链 | PASS |
| 3 | 1.3 精力：不足时轻击/重击/闪避/技能均无法起手；闪避耗 18；回复 24/s、延迟 0.55s、格挡 ×0.55 | PASS |
| 4 | 2.1 闪避 0.28s / 无敌帧 0.02–0.20s：i 帧内首次完美闪避返 6 精力 + 1.5s 增益、同次不重复；帧外命中 | PASS |
| 5 | 2.2 真实烬骸 slash 在闪避无敌帧内落空（enemyStrike 路径）：完美闪避统计/成就/返精力/buff | PASS |
| 6 | 2.3 完美闪避增益：1.5s 内下一次伤害 +30% | PASS |
| 7 | 2.4 闪避 0.1s 收招冷却：闪避结束后冷却中再次按闪避被拒（闪避冷却中）；0.1s 后可再次闪避；fullRestore 清零冷却 | PASS |
| 8 | 3.1 弹反：不扣血、精力 +8、counterTimer=1.25；按住不松只挡；松开重按可再弹反；parryable:false 只能挡 | PASS |
| 9 | 3.2 普通格挡取整：精力 −ceil(伤害×0.85)、生命 −floor(伤害×0.2)；精力不足破防：65% 伤害 + 0.65s 长硬直 | PASS |
| 10 | 3.3 真实 enemyStrike 路径：单场 Boss 战弹反 2 次解锁 counter_ember / boss_parry_2，第 3 次解锁 parry_3 / read_eye（parryDuration=0.2）；弹反 +10 精力 +6 生命、完美闪避额外 +8 | PASS |
| 11 | 3.4 真实敌人攻击路径：烬骸 slash 起手 → 按下 guard 弹反，敌人硬直、玩家不掉血、不计入 Boss 挑战 | PASS |
| 12 | 3.5 非 Boss 战弹反不计入 boss_parry_2；进入 Boss 战后计数从 0 开始，再弹反 2 次才解锁 counter_ember | PASS |
| 13 | 3.6 单场 Boss 战计数边界：广告复活后已累计的弹反次数保留（1+1→解锁 counter_ember）；放弃回祭坛后重新进场从 0 开始 | PASS |
| 14 | 3.7 精英「灰铠哨兵」被弹反削韧至 0：立即进入 1.15s 破绽并发出 poise_break；首次弹反仍为 0.95s 硬直；普通烬骸保持 0.95s 硬直 | PASS |
| 15 | 4.1 未解锁技能按技能键被拒绝且不扣精力/不进冷却；ember_slash 初始可用 | PASS |
| 16 | 4.2 ember_slash（Q）：命中 28 基础伤害并回复 6 精力；未命中不回精力；耗 22 / 冷却 6s / 无敌 0.22s | PASS |
| 17 | 4.3 真实击杀精英「灰铠哨兵」解锁 shadow_raid（E），3 段各 12 基础伤害；耗 20 / 冷却 5s / 无敌 0.36s | PASS |
| 18 | 4.4 skyfall（R）：combo_10 解锁后可用；半径 82 范围伤害 48，同时命中范围内多个敌人；耗 40 / 冷却 12s / 无敌 0.5s | PASS |
| 19 | 4.5 finale（F）：首次击败 Boss 解锁后可用；5 段（4×18 + 终段 46）在余火之心 +10% 下总伤害高于其他技能 | PASS |
| 20 | 4.6 技能通用规则：扣精力、进入冷却、释放瞬间无敌（enemyStrike 返回 invulnerable）、冷却期拒绝再次释放 | PASS |
| 21 | 4.7 真实连打木桩 10 连击：3/5/10 里程碑、combo_10 成就并解锁 skyfall（无广告参与） | PASS |
| 22 | 4.8 真实击杀 Boss 解锁 finale / ember_heart / boss_slayer；ember_heart 最大生命 +20、全伤害 +10% | PASS |
| 23 | 4.9 技能命中 Boss 正常结算；Boss roar 转场中不可被破绽打断、仍可受伤；转场结束 phase=2 | PASS |
| 24 | 4.10 新周目 startNgPlus：Boss 最大生命 round(380×1.2)=456；保留技能/被动/成就/淬火/碑文；重置余火/检查点/广告周期计数 | PASS |
| 25 | 6.1 死亡掉落：携带余火成新余火堆（替换旧堆）、souls 清零、pendingDeath 记录；放弃回祭坛保留新堆；无携带余火时地图无堆 | PASS |
| 26 | 6.2 普通战广告复活（含余火之心最大生命 120）：50% 向上取整=60、满精力、1.5s 无敌、原地复活、冷却清零/药瓶不补、旧堆与 souls 回滚、已死敌人保持死亡、存活 aggro 敌人重置 | PASS |
| 27 | 6.3 Boss 战广告复活：保留 Boss HP/phase=2、原地复活、计数 +1；同场第二次复活被拒（周期/单局有余量时为 boss_limit）；冷却后仍可守护余火并重置 Boss | PASS |
| 28 | 6.4 频次：同周期第二次被 checkpoint_limit；rest 后周期清零但 runRevives 保留；单局 2 次后 run_limit；drop_protect 不占 revive 配额 | PASS |
| 29 | 6.5 失败/取消只消耗 180s 冷却、不扣次数/资源；no_souls 的守护请求不写冷却；冷却边界 179999ms → remainingMs=1 | PASS |
| 30 | 6.6 AdPolicy 纯逻辑：权威顺序 周期→Boss→单局→冷却；180000ms 边界；drop_protect 仅看余火与冷却；计数函数 | PASS |
| 31 | 6.7 ReviveFSM + AdPolicy + Game 协作（UI 编排逻辑）：成功复活路径与广告失败→回祭坛路径 | PASS |
| 32 | 6.8 Boss 在 roar 转场中玩家死亡 → 广告复活：转场被正确收尾（phase=2、AI 不卡死）、Boss 保留血量、Boss 战继续 | PASS |
| 33 | 7.1 无广告通关回归：sim-playthrough.run() → victory=true、adRevives=0、4 个技能全解锁、bossDefeated=true | PASS |
| 34 | 8.1 饮药：0.5s 读条后回复 40 生命并消耗 1 瓶；满血/无药瓶时按键被拒绝且不消耗 | PASS |
| 35 | 8.2 玩家受击不清空连击（设计 2.1）；弹反后反击窗口 +50% 伤害且命中后消耗 | PASS |
| 36 | 8.3 淬火：消耗余火 80/130/180、每级最大生命 +8 且当前生命同步增加、伤害 +4%/级、Lv.3 解锁 quench_3；Lv.3 广告复活 HP=62，+余火之心（maxHp 144）复活 HP=72 | PASS |

### 2.4 测试灵敏度（变异验证，仅在 `/tmp` 副本执行，未改真实源码）

为了确认用例不是“空跑通过”，把项目复制到 `/tmp` 后逐项注入变异并运行 `combat.test.js`（基准 36 pass / 0 fail）：

| 注入的变异（/tmp 副本） | 结果 |
| --- | --- |
| `blockDamageMul` 0.2 → 0.25 | 2 fail（3.1 / 3.2） |
| 弹反条件去掉 `attack.parryable !== false` | 1 fail（3.1） |
| `handleBossDefeated` 不置 `progress.bossDefeated = true` | 4 fail（4.8 / 4.10 / 6.2 / 7.1） |
| 闪避消耗 18 → 16 | 3 fail（1.3 / 2.1 / 2.2） |
| 广告冷却 180000 → 1000 | 2 fail（6.5 / 6.6） |
| 回退 BUG-1 修复：去掉 `+ quench × hpPerLevel` | 2 fail（8.3 / 4.10） |
| 回退 BUG-2 修复：去掉 `_startDodge` 的 `dodgeCooldown` 拒绝分支 | 1 fail（2.4） |
| 回退 BUG-2 修复：闪避结束不设置 `dodgeCooldown` | 1 fail（2.4） |
| 回退 BUG-3 修复：精英弹反韧性归零不再走 `_enterPoiseBreak` | 1 fail（3.7） |
| `AdPolicy` perRun 2 → 1 | 2 fail（6.4 / 6.6） |
| 仅移除 `_resetRuntime` 与 `startBossEncounter` 的 `bossParryCount = 0` | 1 fail（3.6） |

## 3. 已覆盖规则清单（按任务卡编号）

> 所有“真实路径”均指通过真实 `Game` / `Player` / `Enemy` / `BossAI` / `Progression` / `AdPolicy` / `ReviveFSM` 方法与事件驱动；木桩是真实 `AV.Enemy` 实例，仅改数值（打不死、不还手、不被击退），用于稳定采样玩家输出。

### 3.1 轻击三连 / 重击 / 精力（任务卡 1 → 用例 1.1–1.3）

| 规则 | 实测结果（全部 PASS） |
| --- | --- |
| 轻击三连段数递进 | `input light` → `light1` → 后摇末尾预输入 → `light2` → `light3`；起手序列 `['light1','light2','light3']`，三段后 `chainNext=null`、`chainTimer=0`；再按轻击立即回 `light1`；单段 `light1` 结束挂起 `light2`（0.46s 窗口），窗口过期后再按回 `light1` |
| 配置伤害 + 暴击集合 | light1 ∈ {13,21}（本次采样 21，暴击）；light2 ∈ {15,24}（15）；light3 ∈ {22,35}（22）；重击 ∈ {32,51}；均 ≥ 基础值且等于 `round(base)` 或 `round(base×1.6)` |
| 精力消耗 | light1/2/3 起手精力 90 / 80 / 66（10 / 10 / 14）；重击 90→68（−22） |
| combo 计数 | 三连命中后 combo = 1→2→3，`stats.maxCombo=3`，里程碑事件 `3:余火渐盛`；重击清空轻击链 |
| combo 10 解锁 skyfall | 真实连打木桩 10 次（每次间隔 1s 回精力，仍 < 2.2s 连击窗）：combo 连续 1..10，里程碑 `['3:余火渐盛','5:烈焰缠身','10:不熄之怒']`，`achievements.combo_10=true`，同一次 `unlocks` 事件 `newSkills:['skyfall']`；`stats.adRevives=0`、`stats.parries=0`（无广告/无作弊） |
| 重击后摇/时长/伤害 | 无目标帧数：light1 26 帧（≈0.433s）、heavy 57 帧（≈0.95s）；配置 recovery 0.24 vs 0.44；heavy 伤害 ≥32 > light1 伤害 ≤21 |
| 精力不足无法起手 | 精力 9：light 拒绝并保持 idle；21：heavy 拒绝；17：dodge 拒绝；21：`skill:ember_slash` 拒绝（不进冷却）；4 次均发 `deny('精力不足')`，精力不变 |
| 闪避消耗 | 100→82（−18） |
| 回复 24/s 与 0.55s 延迟 | 40 + 1.0s（无延迟）→ 64（63.9999999999999）；`staminaDelay=0.55` 时 0.5s 仍 40，1.0s → 50.8（= 40 + 24×0.45）；攻击起手会重置 0.55s 延迟；格挡状态 40 + 1.0s → 53.2（24×0.55=13.2） |

### 3.2 闪避 / 完美闪避（任务卡 2 → 用例 2.1–2.4）

| 规则 | 实测结果（全部 PASS） |
| --- | --- |
| 闪避时长与 i 帧边界 | 闪避 17 帧（0.28s）后回 idle；起手后第 2 帧 t=0.0167s（<0.02）受击 → `outcome:'hit'`、HP 100→80；t=0.05s 与 t=0.20s（端点含）→ `dodged`；t=0.2167s（仍在 0.28s 闪避动作中）→ `hit`、HP 100→80 |
| 完美闪避首次返还 | 用 `game.enemyStrike(null,{damage:20,parryable:true})`：`{outcome:'dodged',damage:0,perfectDodge:true,refund:6}`；精力 82→88；HP 不变 100；`stats.perfectDodges=1`、成就 `perfect_dodge_1`；`perfect_dodge` 事件 1 次 |
| 完美闪避增益 1.5s | `player.perfectBuffTimer === 1.5`（`receiveAttack` 返回值不含 `perfectBuff` 字段，增益状态挂在玩家上，见 §5） |
| 同一次闪避不重复返还 | 同一次闪避第 2 次攻击 → `dodged`、`perfectDodge:false`、`refund:0`、精力不变、`stats.perfectDodges` 仍 1 |
| 真实敌人攻击 | 烬骸 `slash`（windup 0.5s）在 t≥0.44s 按闪避：真实命中帧落在 i 帧内 → `perfect_dodge` 事件、HP 100、精力 88、`perfectBuffTimer=1.5`、`state='dodge'`，敌人出招继续播放不被打断 |
| 完美闪避 +30% 伤害（1.5s 内） | 完美闪避后立即轻击木桩：伤害 17 = round(13×1.3)（或暴击 27 = round(13×1.3×1.6)），命中时 `perfectBuffTimer>0` |
| 闪避 0.1s 收招冷却（BUG-2 修复后） | 闪避结束瞬间 `dodgeCooldown=0.1`；立刻再按 → 保持 idle、不扣精力、`deny('闪避冷却中')`；结束后 3 帧（≈0.05s）再按仍被拒；等待至 8 帧（≈0.133s ≥ 0.1s）后按 → 再次进入 `dodge`、精力 100→82；`fullRestore()` 与 `reviveAt()` 均把 `dodgeCooldown` 清零（6.2 验证复活后为 0） |

### 3.3 格挡 / 弹反（任务卡 3 → 用例 3.1–3.7）

| 规则 | 实测结果（全部 PASS） |
| --- | --- |
| 弹反基础 | `guard` 按下瞬间 `parryTimer=0.16`；`receiveAttack` → `{outcome:'parried',damage:0,staminaRestored:8,healed:0}`；HP 100 不变；精力 50→58；`counterTimer=1.25`；`parryTimer=0`；`stats.parries=1`、`bossParryCount=0` |
| 按住不松只挡 | 同一 guard 不再按：第二次受击 → `blocked`、掉血 4、耗精力 17、`counterTimer` 保持 1.25、不增加弹反次数 |
| 松开重按再弹反 | 松开退出 guard 后重新按下 → 新 `parryTimer=0.16`、再次 `parried`、`counterTimer` 重新 1.25、`stats.parries=2` |
| `parryable:false` | 即使 `parryTimer>0` 也只 `blocked`（−4 HP / −17 精力），不计弹反；`unblockable:true` → 直接 `hit`（−20 HP、进入 `hitstun`） |
| 普通格挡取整 | 伤害 21 → 精力 `ceil(21×0.85)=18`、生命 `floor(21×0.2)=4`；伤害 24 → 精力 21、生命 4；精力 100→82→61，HP 100→96→92 |
| 破防 | 精力 16 < 本次所需 17 → `{outcome:'hit',guardBroken:true,damage:13}`；HP −13；精力 0；进入 `hitstun`，`action.duration=0.65`、`hurtInvuln=0.42`；模拟时间 0.63–0.68s 后结束 |
| 真实烬骸 slash 弹反 | 真实起手跟踪到 `husk.attack.id='slash'`，在 `attack.t≥0.44` 按下 guard → `parry` 事件、HP 100、`stats.parries=1`；烬骸 `state='stagger'`、`attack=null`、`staggerDuration=0.95`；`bossParryCount=0` |
| 精英被弹反破绽（BUG-3 修复后） | 哨兵 poise=42：第 1 次弹反 → poise 12、`state='stagger'`、`staggerDuration=0.95`、无 `poise_break` 事件；第 2 次弹反 → poise 归零立即 `state='poisebreak'`、`staggerDuration=1.15`、poise 重置为 42、`attack=null`、`poise_break` 事件 1 次且 `{enemy: sentinel, reason: 'parry'}`；破绽按模拟时间约 1.15s（实测 1.12–1.19s）结束；普通烬骸被弹反仍为 0.95s `stagger`、不触发 `poise_break` |
| `game.enemyStrike` Boss 战 3 连弹反 | 第 1 次：+8 精力、`bossParryCount=1`、Boss 韧性 40；第 2 次：+8 精力（不追溯新被动）、`bossParryCount=2`、韧性 20、里程碑 `boss_parry_2=true`、`counter_ember` 解锁（`unlocks.newChallenges` 含 `boss_parry_2`、`newPassives` 含 `counter_ember`）、`mods.parryStamina=10 / parryHeal=6`；第 3 次：`staminaRestored=18`（8+10）、`healed=6`（HP 50→56、精力 40→58）、`stats.parries=3`、`bossParryCount=3`、Boss 韧性归零进入 `poisebreak`（Boss 分支正常重置韧性为 60）、成就 `parry_3`、`read_eye` 解锁、`parryDuration=0.2`、`mods.parryWindowMul=0.25 / perfectDodgeRefund=8`；下一次新按下 guard 的 `parryTimer=0.20` |
| 识破之眼完美闪避返 14 | 解锁后完美闪避：`{outcome:'dodged',perfectDodge:true,refund:14}`；精力实际 +14；`perfectBuffTimer=1.5`；`stats.parries` 仍 3 |
| 非 Boss 战不计入挑战 | 对烬骸弹反 2 次：`stats.parries=2`、`bossParryCount=0`、无 `boss_parry_2` / `counter_ember`；进入 Boss 战后 `bossParryCount=0`，第 1 次 Boss 弹反 → `stats.parries=3` 解锁 `parry_3/read_eye` 但无 `counter_ember`，第 2 次 Boss 弹反（`bossParryCount=2`）才解锁 `counter_ember` |
| 单场计数跨广告复活保留 | 弹反 1 次（`bossParryCount=1`）→ 死亡 → 广告复活 → 仍为 1 → 再弹反 1 次 → 2 → 解锁 `boss_parry_2/counter_ember`；回祭坛后 `bossParryCount=0`，重新进 Boss 战只弹反 1 次 → 1 且不解锁 |

### 3.4 技能（任务卡 4 → 用例 4.1–4.9）

| 规则 | 实测结果（全部 PASS） |
| --- | --- |
| 未解锁拒绝 | 初始 `unlockedSkills=['ember_slash']`；按 `skill:shadow_raid/skyfall/finale` 均保持 idle、不扣精力、冷却 0，`deny` 文案 `'技能尚未觉醒'`；`ember_slash` 初始可用（起手 skill、精力 78、冷却 6）；键位映射 Q/E/R/F 与 `config.skills` 一致 |
| `ember_slash`（Q） | 命中木桩伤害 ∈ {28,45}（本次 45 暴击）；起手精力 78、冷却 6、无敌 0.22；命中回复 6 → 精力 84、combo+1；未命中同技能：动作结束后精力仍 78（不回 6），`combo=0` |
| `shadow_raid`（E） | 真实击杀哨兵（哨兵 5 血，`resolvePlayerMelee` 击杀）→ `eliteDefeated=true`、`shadow_raid` 解锁、成就 `elite_sentinel`、余火 +70；释放：精力 80、冷却 5、无敌 0.36；3 段命中，每段 ∈ {12,19}（且 ≥12），combo +3，末段命中时已触发 `game.slowmo` |
| `skyfall`（R） | 指标 `stats.maxCombo=10` 经真实 `refreshUnlocks` → `combo_10` 成就 + `skyfall` 解锁；释放：精力 60、冷却 12、无敌 0.5；落地 AoE 同时命中半径 82 内两个木桩（185、235），各 ∈ {48,77}（≥48），combo +2；落地后 `airOffset=0` |
| `finale`（F） | `bossDefeated=true` 经 `_checkProgress` 解锁 `finale + ember_heart + boss_slayer`；`attackMul=1.1`、`maxHp=120`；释放：精力 45、冷却 16、无敌 0.62；5 段，本次采样 `[32,20,20,20,51]`（前 4 段 ∈ {20,32}、终段 ∈ {51,81}），总伤害 143 ≥ 非暴击下限 131，且 > 余火之心下其他技能全暴击上界（ember 49 / shadow 63 / skyfall 84）；combo +5 |
| 精力 / 冷却 / 无敌 / 冷却拒绝 | 对 4 个技能逐一验证：起手扣精力（−22/−20/−40/−55）、冷却等于配置（6/5/12/16）、`invuln` 等于配置 iframe（0.22/0.36/0.5/0.62）；起手后同步 `enemyStrike(30)` → `invulnerable`、HP 不变；等技能结束仍在冷却时再按 → idle、不扣精力、冷却不重置、`deny('技能冷却中')` |
| 技能命中 Boss 正常结算 | ember_slash 命中 Boss（AI 长硬直）：伤害 ∈ {28,45}、韧性 60→36、combo+1、命中回 6 精力（78→84）、`bossActive=true`、Boss 未死 |
| roar 转场 | 195 血被一击压到 ≤50% → 约 6 帧后进入 `roar`（`boss_roar` 事件，phase 1）；把 Boss 韧性压到 5 后在 roar 中用真实 `skill:ember_slash` 命中 → Boss 掉血 ∈ {28,45}、`state` 仍为 `roar`、`phase=1`、poise 保持 5、无 `poise_break` 事件、玩家无伤；转场结束（1.15s）→ `state='chase'`、`phase=2`、`ai.phase=2`、`ai.roarDone=true`、`boss_phase(2)` 事件；全程无 `poise_break` |

### 3.5 Boss 挑战 / 被动解锁（任务卡 5 → 用例 3.3、3.5、3.6、4.8、4.10）

| 规则 | 实测结果（全部 PASS） |
| --- | --- |
| 单场 Boss 弹反 2 次 | 第 2 次 Boss 弹反后 `milestones.boss_parry_2=true`、`unlockedPassives` 含 `counter_ember`（用例 3.3 / 3.5 / 3.6） |
| 普通弹反不计入 | 非 Boss 战对烬骸弹反 2 次不计入 `bossParryCount`，不解锁挑战（3.5）；进入 Boss 战后重新从 0 计（3.5 / 3.6） |
| 弹反回复被动 | 解锁后弹反：`staminaRestored=18`（8 + 10）、`healed=6`（3.3） |
| 首次击败 Boss | 真实击杀 Boss（`resolvePlayerMelee`，Boss 5 血）：`boss_defeated` 事件、`progress.bossDefeated=true`、`pendingVictory=true`、`bossActive=false`、`boss.dead=true`、`boss.encounterActive=false`、`stats.bossDefeats=1`、`kills=1`、余火 +150；`finale`、`ember_heart`、成就 `boss_slayer`（`newSkills:['finale']`、`newPassives:['ember_heart']`、`newAchievements` 含 `boss_slayer`；同次也解锁 `first_blood`）；`maxHp=120`、HP 50→70（+20）、`attackMul=1.10`；base 100 命中 → 110（非暴击）或 176（暴击） |
| 新周目 `startNgPlus` | 新周目前：真实淬火 2 次、`collectLore('lore_1')`、精英击败、`combo_10`、击杀 Boss；并填入 `souls=77`、`corpse`、`checkpointIndex=2`、`ads.runRevives=2 / checkpointCycleRevives=1 / bossReviveUsed=1 / lastRequestAt=123456`。执行后：`ngPlus=1`，Boss `maxHp=hp=456`（`round(380×1.2)`）、`dead=false`、`phase=1`，再进 Boss 战 `ai._maxHp=456`、`_attackDamageMul=1.15`；保留：4 技能、`ember_heart`、`boss_slayer/combo_10/elite_sentinel` 成就、`quenchLevel=2`、`lore=['lore_1']`、`maxHp=136`（100+20+2×8）、`attackMul=1.18`、`lastRequestAt=123456`；重置：`souls=0`、`corpse=null`、`checkpointIndex=0`、`checkpointCycleId+1`、`bossDefeated=false`、`eliteDefeated=false`、`ads.runRevives=0 / checkpointCycleRevives=0 / bossReviveUsed=0`、`pendingVictory=false`、`bossActive=false`；玩家回到 CP1（x=112）满状态（HP 136/136、精力、3 瓶），发出 `ngplus_start {ngPlus:1}` |

### 3.6 广告复活公平性（任务卡 6 → 用例 6.1–6.8）

| 规则 | 实测结果（全部 PASS） |
| --- | --- |
| 死亡掉落 | 真实 `enemyStrike` 致死：`handlePlayerDeath` → `state='dead'`、`player.state='dead'`、HP 0、`stats.deaths=1`；携带 50 → `corpse={x:300,souls:50,zone:'灰烬回廊'}`、`souls=0`、`pendingDeath` 精确含 `{x,carriedSouls,oldCorpse(420/35),newCorpse,bossActive:false,zone}`；旧堆被新堆替换 |
| 放弃回祭坛 | `returnToCheckpoint('give_up')`：新堆保留、旧堆消散、`souls` 仍 0、玩家回 CP1 满状态、`pendingDeath=null`；`runRevives/checkpointCycleRevives` 不变、`bossReviveUsed=0`、`lastRequestAt` 不清除；无携带余火时再次死亡 → `corpse=null`（地图无堆，符合设计 6.4），`oldCorpse` 记录旧堆；此时广告复活仍能回滚旧堆 |
| 普通战广告复活（余火之心 maxHp 120） | 先真实击败 Boss 解锁 `ember_heart` 并回 CP1 休息；构造 husk 存活并 `startAttack('slash')`、另一只 husk 已死、1 发敌方弹幕、1 个延迟落火；携带 120、旧堆（420/35）、HP 40、精力 10、药瓶 1、技能冷却 3/5、闪避冷却 0.08。`beginAdRequest('revive')` → 记录 `lastRequestAt=now`、仍为 dead；`reviveFromDeath()` → `state='playing'`、`player.state='idle'`、`x=deathX(300)`、`maxHp=120`、`hp=60=ceil(0.5×120)`、精力 100、`reviveInvuln=1.5`、药瓶 1（不补）、技能冷却清零、`dodgeCooldown=0`、`pendingDeath=null`、`souls=120`、`corpse=旧堆`、`stats.adRevives=1`、`ads={lastRequestAt:now,runRevives:1,checkpointCycleRevives:1,bossReviveUsed:0}`；存活 husk → `aggro=false,state='idle',attack=null`，已死 husk 保持 `dead`；弹幕/落火清空；立即受击返回 `invulnerable`、HP 仍 60 |
| Boss 战广告复活 | 真实打到二阶段：Boss 195 血 → 一击 ≤50% → `roar` → 转场结束 `phase=2/chase`；随后 Boss 停手、HP 设 150、玩家 HP 67/精力 12/药瓶 2/`finale` 冷却 7、携带 40 → 死亡（`pendingDeath.bossActive=true`、`corpse={x:1400,souls:40,zone:'王座前厅'}`）。广告复活 → `x=1400`、`hp=50`、精力 100、`reviveInvuln=1.5`、药瓶 2、技能冷却清零；`bossActive=true`、`boss.encounterActive=true`、Boss `hp=150`、`phase=2`、`attack=null`、`state='idle'`、`ai.phase=2`、`ai.busyReason='stagger'`；`ads={lastRequestAt,runRevives:1,checkpointCycleRevives:1,bossReviveUsed:1}`、`stats.adRevives=1`、`souls=40`、`corpse=null`（旧堆为 null） |
| Boss 战同场第 2 次死亡 | 自然状态下 `getReviveEligibility()` → `{ok:false, reason:'checkpoint_limit'}`（权威顺序 周期→Boss→单局→冷却，先命中周期）；构造“周期/单局仍有额度、冷却已过”（`checkpointCycleRevives=0, runRevives=0, lastRequestAt=0` 且 `pendingDeath.bossActive=true`）→ `reason:'boss_limit'`；还原真实计数并推进 180s+1ms → `checkpoint_limit`；此时 `getDropProtectEligibility()` 仍 `ok:true` → `returnToCheckpointWithDropProtect()` 成功：`bossActive=false`、Boss 重置 380/phase 1/`dead=false`/`encounterActive=false`、玩家回 CP1 满状态、`souls=20` 全额返还、`corpse=null`、`stats.adDropProtects=1`，`runRevives=1`、`checkpointCycleRevives=1` 不变、`bossReviveUsed=0`、`lastRequestAt` 保留 |
| 频次：周期 / 休息 / 单局 | 第 1 次复活成功（run 1 / cycle 1）→ 同周期再死 → `checkpoint_limit`；`give_up` 后余火堆保留、配额不变；推进 180000ms 并 `restAtCheckpoint(1)` → `cycle=0`、`runRevives=1`（保留）、玩家回 CP2、`checkpointIndex=1`；恰好 180000ms 时 `ok:true`（边界可请求）→ 第 2 次复活成功（run 2 / cycle 1）；同周期再死 → `checkpoint_limit`；`give_up` → 再推进 180s → 休息 → `cycle=0`、`runRevives=2`；携带 15 再死 → `run_limit`；此时 `drop_protect` 仍可请求并成功：`souls=15` 返还、`stats.adDropProtects=1`、`runRevives=2 / checkpointCycleRevives=0` 不变、回 CP2 满状态 |
| 失败/取消只耗冷却 | `beginAdRequest('revive')` 后模拟失败/取消（不调用 `reviveFromDeath`）：立即 `cooldown remainingMs=180000`；`state='dead'`、`player.state='dead'`、`pendingDeath` 保留、`souls=0`、`corpse` 不变、`stats.adRevives=0`、`ads` 计数全 0；T+1000ms → `remainingMs=179000`；T+179999ms → `ok:false, remainingMs:1`；T+180000ms → `ok:true`；再次请求并复活成功 → `runRevives=1 / checkpointCycleRevives=1 / stats.adRevives=1`（未预扣次数） |
| `no_souls` 守护请求 | 携带 0 余火：`getDropProtectEligibility()` → `no_souls`；`beginAdRequest('drop_protect')` → `no_souls` 且 `ads.lastRequestAt` 仍 0（不写冷却）；`returnToCheckpointWithDropProtect()` → `false`；随后 `beginAdRequest('revive')` 正常可请求并复活 |
| AdPolicy 权威顺序与边界 | 冷却边界：`T−179999 → remainingMs=1`；`T−180000 → ok`。周期→Boss→单局→冷却逐级命中；`bossReviveUsed=1,bossActive=true` 且周期/单局有余量 → `boss_limit`；`bossActive=false` 时不触发 boss_limit。`drop_protect`：`carriedSouls=0` → `no_souls`；配额全满但冷却中 → `cooldown`；冷却满足且配额全满 → `ok:true`。`beginRequest` 仅成功时写 `lastRequestAt`；`applyReviveSuccess` 仅 `bossActive` 时 `bossReviveUsed+1`；`applyDropProtectSuccess` 不增任何 revive 计数 |
| ReviveFSM + AdPolicy + Game 协作 | 模拟 UI 编排（参照 `src/ui/ui.js` 流程）：`game.on('death') → fsm.die(pendingDeath)` → `OFFER_REVIVE`；`beginAdRequest('revive')` ok → `fsm.beginAd` → `AD_PLAYING` → `fsm.adSuccess` → `REVIVE` → `game.reviveFromDeath()` true → `fsm.respawnComplete` → `ALIVE`（history：die, offer, beginAd, adSuccess, respawnComplete）。失败分支：`fsm.adFail` → `OFFER_REVIVE`、`error.kind='fail'`，Game 仍在死亡页、资源/次数未动、eligibility=cooldown；`fsm.chooseCheckpoint` → `game.returnToCheckpoint('give_up')`（余火堆保留、冷却保留）→ `respawnComplete` → `ALIVE` |
| roar 转场中死亡→复活 | 玩家在 Boss `roar` 中死亡（`pendingDeath.bossActive=true`、携带 5）→ 广告复活：仍在 Boss 战、`x=1320`、HP 50、Boss HP 保留（≤190）、`boss.state='idle'`（不滞留 roar）、`phase=2`、`ai.phase=2`、`ai.roarDone=true`、`ai.busyReason='stagger'`、`attack=null`、`ads 1/1/1`、`souls=5`、`stats.adRevives=1`；停手结束后 Boss 恢复出招（`attack` 非空），不卡死，`progress.bossDefeated=false` |

### 3.7 无广告通关回归（任务卡 7 → 用例 7.1）

- 直接 `require('tests/qa/sim-playthrough.js').run({ maxSim: 900 })`（不启用广告，BotCore 决策 + 真实 Game/Player/Enemy）。
- 结果：`victory=true`、`bossDefeated=true`、`stats.adRevives=0`、`stats.adDropProtects=0`、`stats.deaths=0`、`unlockedSkills` 排序后为 `['ember_slash','finale','shadow_raid','skyfall']`、`achievements.boss_slayer=true`、`eliteDefeated=true`、`restDone=[1,2]`、Boss `dead=true / maxHp=380 / phase=2`。
- 同进程重复运行两次：`victory` 与 `steps` 完全一致（确定性），且为独立 Game 实例；本用例耗时约 24ms。

### 3.8 补充边界（任务卡 8 → 用例 8.1–8.3）

| 规则 | 实测结果（全部 PASS） |
| --- | --- |
| 饮药 | 3 瓶、HP 30 → 按 `heal` 进入 `heal`；10 帧后仍 30 血/3 瓶；读条结束后 HP 70（+40）、药瓶 2、`stats.flasksUsed=1`；满血按 heal → idle 不耗瓶；0 瓶按 heal → idle 不变 |
| 连击不被受击清空 | 轻击命中后 combo=1；受击 `hit` 后 combo 仍 1；`stats.parries` 等不受影响 |
| 弹反反击窗口 +50% 并消耗 | `counterTimer=1.25` 内轻击伤害 ∈ {20,31}（本次 31 暴击 = round(13×1.5×1.6)）；命中后 `counterTimer=0`；下一次轻击（light2）伤害 ∈ {15,24}，不再享受 +50% |
| 淬火（含 BUG-1 修复后的 maxHp 加成） | 余火 1000：三次 `game.quench()` 返回 `{ok:true,cost:80,level:1}` / `{130,2}` / `{180,3}`；`maxHp` 100→108→116→124，当前 HP 50→58→66→74（上限变化时当前生命同步增加）；余火 1000−390=610；`stats.quenchCount=3`、成就 `quench_3`；`attackMul=1.12`，base 100 命中 → 112（或暴击 179）；**淬火 Lv.3（无余火之心）死亡→广告复活：`maxHp=124`、HP=62=ceil(50%×124)、精力回满**；推进 180s 后回 CP1 休息 → HP 回满 124；再解锁 `ember_heart`：`maxHp=144`（100+20+24）、HP 124→144（同步 +20 并封顶）、`attackMul=1.22`；死亡→广告复活 HP=72=ceil(50%×144)；回祭坛休息 HP=144 满状态且 `quenchLevel` 保持 3 |

## 4. Bug 清单（3 个均已在协作期间由主控修复，并已转为回归用例）

### 4.0 已修复并复测汇总（回应主控 3 条消息：BUG-1 复测、BUG-2/3 TODO 改真实断言）

| Bug | 修复前实测（本 Bot 首轮探针） | 主控修复 | 修复后复测（当前源码，本 Bot 实测） | 回归用例 / 结果 |
| --- | --- | --- | --- | --- |
| BUG-1（P1）淬火每级最大生命 +8 未生效 | Lv.3：`maxHp=100`、`hp=50`、`attackMul=1.12`；复活 HP=50（应为 62） | 22:53:54 `src/game/player.js`：`applyModifiers`（72 行）与 `reviveAt`（146 行）补 `+ quench × hpPerLevel`；`Game.quench() → _syncPlayerMods(true)` 同步补当前生命 | Lv.1/2/3：`maxHp=108/116/124`，`hp` 每级 +8（50→58→66→74）；**Lv.3 无余火之心：复活 `maxHp=124`、`hp=62=ceil(50%×124)`、精力满**；+`ember_heart`：`maxHp=144`（100+20+24）、`hp=144`、`attackMul=1.22`；**复活 `hp=72=ceil(50%×144)`**；休息回满 144；新周目保留 `maxHp=136`、`attackMul=1.18` | 8.3、4.10：PASS；/tmp 回退该修复 → 2 fail |
| BUG-2（P2）闪避 0.1s 冷却未生效 | 闪避结束（0.28s）后下一帧再按立即进入 `dodge`、精力 82→64 | 23:03:24 `src/game/player.js`：新增 `dodgeCooldown`（45 行初始化；127 行 `fullRestore`、158 行 `reviveAt` 清零；193 行递减；408 行冷却中 `_deny('闪避冷却中')`；438 行结束时设为 `cfg.cooldown=0.1`） | 闪避结束 `dodgeCooldown=0.1`；立刻再按 → 保持 idle、精力仍 82、`deny('闪避冷却中')`；结束后 3 帧（≈0.05s）再按仍被拒；8 帧（≈0.133s）后可再次闪避（100→82）；`fullRestore` 与广告复活后均为 0 | 2.4、6.2：PASS；原 `test.todo` 已移除；/tmp 回退“拒绝分支”或“结束时设置冷却”任一 → 1 fail |
| BUG-3（P2）精英灰铠哨兵被弹反削韧至 0 未进入 1.15s 破绽 | 第 2 次弹反后 `poise=0` 但仍 `state='stagger'`、`staggerDuration=0.95`、无 `poise_break` 事件 | 23:03:24 `src/game/enemies.js` `onParried` 非 Boss 分支（486-493 行）：`if (this.isElite && this.poise <= 0) this._enterPoiseBreak(game,'parry'); else this._cancelAttackByParry(game)` | 第 1 次弹反：poise 12、`stagger` 0.95s；第 2 次弹反：立即 `poisebreak` 1.15s、韧性重置 42、`attack=null`、`poise_break` 事件 1 次 `{enemy: sentinel, reason:'parry'}`；破绽模拟时长实测 1.12–1.19s；普通烬骸仍为 0.95s `stagger`、无 `poise_break` | 3.7：PASS；原 `test.todo` 已移除；/tmp 回退该修复 → 1 fail |

> 结论：主控修复后的当前源码下，`combat.test.js` 36/36 全部通过、0 `todo`、0 失败；`sim-playthrough.run()` 仍 `victory=true`、`0 deaths`、`adRevives=0`。以下为 3 个 Bug 的完整记录（复现步骤、期望、实际、影响与修复位置），供归档。

### BUG-1（P1，已修复并复测）淬火每级最大生命 +8 未生效

- **规则依据**：`docs/02-game-design.md:106`「淬火强化…每级最大生命 +8、伤害 +4%」；`src/config.js:173` `upgrade.hpPerLevel: 8`。
- **修复前复现**：新建游戏 → `progress.souls=1000` → `game.quench()` ×3 → `quenchLevel=3`、`attackMul=1.12`（伤害生效），但 `player.maxHp=100`、`player.hp=50`（期望 `maxHp=124`、上限提升时当前生命同步 +8/级）；`beginAdRequest('revive')` + `reviveFromDeath()` 后 HP=50（期望 `ceil(0.5×124)=62`）。
- **修复前根因**：`src/game/player.js` 的 `applyModifiers`（旧 69 行）与 `reviveAt`（旧 142 行）只算 `cfg.maxHp + mods.maxHp`，没有加淬火生命；`attackMul` 已加 `quench × damagePerLevel`。
- **主控修复与当前验证**：主控在 **22:53:54** 于 `src/game/player.js` 的 `applyModifiers`（当前 72 行）与 `reviveAt`（当前 146 行）加入 `+ quench * AV.CONFIG.upgrade.hpPerLevel`（`applyModifiers` 的 `healDelta` 也随 `oldMax→newMax` 生效）。当前实测 Lv.1/2/3：`maxHp 108/116/124`、`hp 58/66/74`；+余火之心：`maxHp 144`、复活 HP `72`；新周目 `maxHp 136`、`attackMul 1.18`。
- **回归用例**：8.3（含 Lv.3 无余火之心复活 HP=62、+余火之心 maxHp=144 复活 HP=72）、4.10（回退该修复 → 2 fail）。**状态：已修复并复测通过，无残留问题。**

### BUG-2（P2，已修复）闪避 0.1s 冷却未生效

- **规则依据**：`docs/02-game-design.md:74`「闪避：消耗 18 精力；…持续 0.28s；0.02–0.20s 无敌帧；**冷却 0.1s**」；`src/config.js:63` `dodge.cooldown: 0.1`。
- **修复前根因**：`src/game/player.js` 的 `_startDodge` / `_updateDodge` 没有冷却字段、校验或计时；全仓 `src/` 检索 `dodge.cooldown` / `cooldowns.dodge` 无引用（配置项为死字段）。
- **修复前复现步骤**（Node，真实输入/步进）：
  1. `newGame()`，`player.x=100`，精力 100；
  2. `input.pressVirtual('dodge'); game.update(1/60)` → `state='dodge'`、精力 82；
  3. 继续 `game.update(1/60)` 17 帧 → `state='idle'`（0.28s 闪避结束）；
  4. 紧接着 `input.pressVirtual('dodge'); game.update(1/60)`。
- **修复前实际**：第 4 步当帧立刻再次进入 `state='dodge'`，精力 82→64（无任何 0.1s 限制）。**期望**：闪避结束后的 0.1s 内再次按闪避应被拒绝或延迟到冷却结束。
- **影响（修复前）**：连续闪避间隔从“0.38s”缩为“0.28s”，无敌帧覆盖率从约 47% 升到 64%；配合精力 18/次与 24/s 回复，玩家可在短时间内用 5 次连闪（1.4s）覆盖约 0.9s 无敌，比设计更容易规避 Boss 连段/落火，削弱魂类节奏与“精力管理”约束。
- **主控修复与当前验证**：主控在 **23:03:24** 修改 `src/game/player.js`：新增 `dodgeCooldown`（45 行初始化；127 行 `fullRestore`、158 行 `reviveAt` 清零；193 行每帧递减；408 行 `_startDodge` 冷却中 `_deny('闪避冷却中')`；438 行闪避结束时设为 `cfg.cooldown`）。当前实测：闪避结束瞬间 `dodgeCooldown=0.1`；立刻再按 → 保持 idle、精力仍 82、`deny('闪避冷却中')`；结束后 3 帧（≈0.05s）再按仍被拒；等待至 8 帧（≈0.133s）后可再次闪避（精力 100→82）；`fullRestore` / 复活后冷却清零。
- **回归用例**：2.4（并见 6.2 复活后 `dodgeCooldown=0`）；回退“拒绝分支”或“结束时设置冷却”任一 → 1 fail。**状态：已修复并复测通过，无残留问题。**

### BUG-3（P2，已修复）精英「灰铠哨兵」被弹反削韧至 0 时未进入 1.15s 破绽

- **规则依据**：`docs/02-game-design.md:130`「`sentinel` … 被弹反：削 30 韧性并进入 0.95s 硬直，**韧性归零进入 1.15s 破绽**」；`config.enemies.sentinel.poise=42`、`poiseBreakTime=1.15`。
- **修复前根因**：`src/game/enemies.js` 的 `onParried` 非 Boss 分支（修复前 486-488 行）只做 `poise = max(0, poise-30); poiseRegenDelay=2.2; this._cancelAttackByParry(game)`；`_cancelAttackByParry`（436-445 行）对非 Boss 一律 `_enterStagger(0.95)`，不检查韧性归零。对照 Boss 分支（现 478-479 行）在 `poise<=0` 时会 `_enterPoiseBreak(game,'parry')`。
- **修复前复现步骤**（Node，真实 `enemyStrike` 弹反路径）：
  1. `newGame()`，取 `game.enemies.list.find(e=>e.type==='sentinel')`（poise 42）；
  2. `guardUp` → `game.enemyStrike(sentinel,{damage:20, sourceX:sentinel.x, parryable:true})` → `parried`；`sentinel.poise=12`、`state='stagger'`、`staggerDuration=0.95`（符合规则）；
  3. `guardDown` → `guardUp` → 再次 `enemyStrike` → `parried`。
- **修复前实际**：第 2 次弹反后 `sentinel.poise=0`，但 `state` 仍为 `'stagger'`、`staggerDuration=0.95`，无 `poise_break` 事件；硬直 0.95s 结束后回到 idle（韧性仍 0），要等**下一次受击**才由 `takeHit` 的 `poise<=0` 分支触发 `_enterPoiseBreak`（1.15s）并发出 `poise_break`。**期望**：第 2 次弹反把韧性削到 0 时立即进入 `state='poisebreak'`、`staggerDuration=1.15` 并触发 `poise_break` 事件。
- **影响（修复前）**：哨兵被“弹反 → 破绽”的核心奖励缩水：破绽窗口少 0.2s，且下一击才破绽，玩家按设计预期在弹反后打输出会先遇到 0.95s 硬直而非 1.15s 破绽；不影响 Boss（Boss 路径正确）与通关回归。
- **主控修复与当前验证**：主控在 **23:03:24** 修改 `src/game/enemies.js` 的 `onParried` 非 Boss 分支（当前 486-493 行）：`if (this.isElite && this.poise <= 0) { this._enterPoiseBreak(game, 'parry'); } else { this._cancelAttackByParry(game); }`。当前实测：第 1 次弹反 → poise 12、`stagger` 0.95s；第 2 次弹反 → 立即 `poisebreak` 1.15s、韧性重置 42、`attack=null`、`poise_break` 事件 1 次 `{enemy: sentinel, reason:'parry'}`；破绽按模拟时间约 1.15s 结束；普通烬骸被弹反仍为 0.95s `stagger` 且不触发 `poise_break`。
- **回归用例**：3.7；回退该修复 → 1 fail（3.4 对普通烬骸的断言仍绿）。**状态：已修复并复测通过，无残留问题。**

## 5. 设计口径待确认 / 非阻塞观察（非 Bug 清单）

1. **完美闪避增益的消耗方式**：`docs/02-game-design.md:75` 写“1.5s「完美闪避」增益（**下次伤害 +30%**）”，而 `:67` 写“完美闪避后 1.5s 内 +0.3”。实现（`player.js:_currentBonusMul`）在 1.5s 内对**所有**命中都 +30%，不像 `counterTimer` 那样命中后清零。探针实测：完美闪避后 3 连轻击伤害为 27 / 20 / 29（三段均按 +30% 结算，暴击/非暴击混合）。测试 2.3 只断言第一击 +30%，两种口径都可兼容；请主控确认是否需要“仅下一次命中消耗”。
2. **`boss_limit` 与 `checkpoint_limit` 的显示优先级**：设计 `docs/02-game-design.md:221` 权威顺序为“周期 → Boss → 单局 → 冷却”。Boss 战广告复活 1 次后同一场再死，自然状态下 `checkpointCycleRevives` 也已是 1，因此 `getReviveEligibility()` 先返回 `checkpoint_limit`；只有构造/历史存档中“周期与单局仍有额度、`bossReviveUsed=1`”时才返回 `boss_limit`（用例 6.3 两者均验证；6.6 直接验证 AdPolicy）。这符合设计文本，但若 UI 想对 Boss 战提示“本场已复活过”，需自行按 `pendingDeath.bossActive && ads.bossReviveUsed>=1` 优先展示或调整 AdPolicy 顺序——请主控确认文案口径。
3. **`receiveAttack` 的返回字段**：任务卡写“返回 `perfectBuff` 1.5s”；实际 `Player.receiveAttack` 返回 `{outcome:'dodged', damage, perfectDodge, refund}`，1.5s 增益记录为 `player.perfectBuffTimer=1.5`（`_currentBonusMul` 读取）。测试按状态字段断言；如要求返回值带 `perfectBuff`，需在 `player.js` 补字段。
4. **配置死字段/表现小差异**（不影响行为，供清理）：
   - `config.player.reviveInvuln: 1.5` 未被读取（实际使用 `config.ads.revive.invulnMs/1000`，两者同为 1.5）。
   - `config.player.dodge.afterimages: 5` 未被读取；实测一次闪避生成 6 个残影（起步 1 + 过程 5），与设计“5 个残影”差 1 个（纯表现）。
   - `config.player.bodyHalf: 8` 未被读取（玩家判定未使用；敌人 `bodyHalf` 正常使用）；`bossChallenge.name`（`config` 为“逆火试炼”，`AV.BOSS_CHALLENGE` 为“逆火之躯”，后者 04 号报告已记录）为文案差异。
5. **Game 层不对广告结算二次校验**：`Game.reviveFromDeath()` 与 `returnToCheckpointWithDropProtect()` 只检查 `pendingDeath` 与状态，不检查 `AdPolicy` 冷却/配额，也不校验 `beginAdRequest` 是否成功；正常 UI 流程（`src/ui/ui.js:887 beginAdRequest → :934/:947 结算`）顺序正确。Node 探针显示：即使 `beginAdRequest` 因 `checkpoint_limit` 被拒，直接调用 `reviveFromDeath()` 仍会复活并 +1 计数。该路径在浏览器 UI 中不可达，但属于“信任调用方”的边界，见 §6 风险。
6. **Node 24 测试命令**：见 §2.2 备注（`node --test tests/unit/` 在 Node v24.22.0 报 `MODULE_NOT_FOUND`，用 `tests/unit/*.test.js` 正常）。

## 6. 未覆盖项与风险

- **未覆盖（环境/范围限制）**：
  - Canvas / DOM / 真实浏览器输入与 UI 文案：测试用 `FakeInput` 直接投递动作名（`light/heavy/guard/dodge/heal/skill:*`），未经过 `InputManager` 键位映射与触屏按钮；广告 Mock 覆盖层、倒计时、按钮禁用/冷却文案由 05/06/03 号 Bot 的测试与 E2E 覆盖。
  - `MockAdService.showRewarded` 的真实 3s 计时/DOM 结算、`TapTapAdService` 占位适配器：由 `ads.test.js` 覆盖；本文件只用 `AdPolicy` + `beginAdRequest/reviveFromDeath` 的编排层验证。
  - `ReviveFSM` 的非法迁移全集、`onChange` 抛错等：由 `ads.test.js` 覆盖；本文件只覆盖成功复活、失败→回祭坛、Boss 战中死亡复活三条编排路径。
  - Boss 二阶段新招式 `crown_breaker` / `ember_rain` 的完整帧数据、延迟落火命中/走位：由 `boss-ai.test.js` 与 `04-level-boss` 报告覆盖；本文件只验证 roar 不可被破绽打断、转场结束 `phase=2`、技能命中 Boss 结算与复活后不卡死。
  - 投火侍从火弹的弹反·反射（`_updateProjectiles` 反射为玩家阵营、命中 24 伤害并 +1 连击）：未纳入自动化；属战斗范围但不在任务卡必测项。
  - Boss `ground_slam` / `ember_rain` 等 `parryable:false` 攻击在真实 Boss 攻击路径下的“不可弹反”：规则由 3.1 直接 `enemyStrike` 覆盖，未逐一跑 Boss 招式。
  - 普通敌人（烬骸/侍从）的受击硬直/破绽时长逐帧、精英 `sweep/lunge` 帧数据与 ≤50% 强化：未覆盖（属 04 号范围）。
  - 跨真实刷新/多标签页的 `localStorage` 持久化广告冷却：未覆盖（`AdPolicy` 纯逻辑 + `Storage` 由 05/06 覆盖）。
- **风险**：
  - 伤害断言刻意容忍暴击（集合断言），因此若主控调整 `crit.chance` 本身（非倍率）不会失败；若调整基础伤害或 `crit.multiplier`，多数断言会从 `CONFIG` 自动读取，但部分“实测采样值”注释/硬编码预期（如 13/15/22、0.16/0.2、0.1、180000ms、80/130/180）需随设计同步。
  - 6.2/6.3/6.8 为了构造“余火之心已解锁 / Boss 二阶段 / roar 中死亡”使用了真实路径 + 少量测试夹具（直接设置 `boss.hp`、`progress.souls`、清 `invuln`），但死亡、复活、弹反、解锁、AI 状态机仍全部走真实逻辑；若主控更改 `Enemy.takeHit` / `handlePlayerDeath` 的字段名（`pendingDeath`、`oldCorpse` 等），需同步更新断言。
  - `boss.ai.onStagger(10)` 只用于防止 Boss 偷招干扰数值采样（3.3、3.5、3.6、4.3、4.8、4.9A、4.10 等），Boss AI 本体仍为真实 `AV.BossAI`；4.9B、6.3、6.8 完全未使用长硬直，真实驱动到 roar/phase 2。
  - 测试直接调用 `beginAdRequest`/`reviveFromDeath`（未经过 `MockAdService` 3s 计时与 UI 防误触 450ms）；真实 UI 的 armDelay/冷却倒计时由 05/06/E2E 覆盖。
  - 直接 Node 调用 `reviveFromDeath()` 可绕过 AdPolicy（见 §5.5）；生产路径靠 UI 顺序保证，若后续新增其他调用入口（如调试面板、重连恢复），应在 Game 层补 `adPolicy` 校验或引入一次性 request token。
  - 3.7 为防哨兵在步进期间自行出招，临时把 `sentinel.alertCooldown=999` / `aggro=false`；弹反与破绽逻辑本身完全走真实 `enemyStrike → Player.receiveAttack → Enemy.onParried → _enterPoiseBreak`。

## 7. 给主控的建议

1. **BUG-1 / BUG-2 / BUG-3 均已修复并回归覆盖**：无需再改；请保留 2.4、3.7、8.3、4.10 作为回归守护（回退任一修复都会使对应用例失败）。其中 BUG-2 的实现同时覆盖了 `fullRestore` 与 `reviveAt` 清冷却，行为一致；`Player._canStart('dodge')` 仍未检查 `dodgeCooldown`，当前该方法未被调用，若后续启用请补 `&& this.dodgeCooldown <= 0`。
2. **口径确认**：§5.1 完美闪避增益是否应“仅下一次命中消耗”；§5.2 Boss 战第 2 次死亡时希望显示 `checkpoint_limit` 还是 `boss_limit`；§5.3 是否需要在 `receiveAttack` 返回值中补 `perfectBuff`。
3. **可选加固**：在 `Game.reviveFromDeath` / `returnToCheckpointWithDropProtect` 增加“本次请求已通过 `beginAdRequest` 且未结算”的一次性标记校验，避免非 UI 入口绕过配额/冷却（当前 UI 流程正确）。
4. **可选清理**：移除或启用 `config.player.reviveInvuln`、`dodge.afterimages`、`player.bodyHalf` 等死字段；更新 README 的 Node 24 测试命令为 `node --test tests/unit/*.test.js`。

## 8. `git status --short ashen-vow` 核对

仓库根目录执行（`games/ashen-vow/` 整体尚未纳入 git 跟踪，因此普通模式只显示一行）：

```text
$ git status --short ashen-vow
?? games/ashen-vow/

$ git status --short --untracked-files=all ashen-vow | grep -E "combat|02-combat"
?? games/ashen-vow/tests/unit/combat.test.js
?? games/ashen-vow/docs/bot-reports/02-combat.md
```

- 本任务实际写入的仅有 `games/ashen-vow/tests/unit/combat.test.js` 与 `games/ashen-vow/docs/bot-reports/02-combat.md` 两个文件；未修改 `src/**`、`index.html`、`css/**` 或其他 Bot 的文件/报告。`src/game/player.js`（22:53:54、23:03:24）与 `src/game/enemies.js`（23:03:24）的改动由主控完成（分别修复 BUG-1 与 BUG-2 / BUG-3），不是本 Bot 写入。
- 本轮新增的临时探针与变异副本均在 `/tmp`（未落在仓库内），且已清理。
