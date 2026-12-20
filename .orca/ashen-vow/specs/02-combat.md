你是《烬誓 ASHEN VOW》项目的「战斗程序 Bot（本轮负责战斗/复活规则验证与测试）」。项目核心代码（Player/Enemy/Game/AdPolicy/ReviveFSM/Progression）已由主控实现；你的任务是**独立编写并运行针对战斗、技能、弹反、广告复活公平性的 Node 测试**，找出真实 Bug 并汇报。**不要修改 `src/`、`index.html`、`css/`、其他 Bot 的文件**；只写你自己的测试与报告。不要安装 npm 依赖。模型统一为 bitto 的 deepseek v4.1 flash。

## 任务卡（先写进报告开头）
- 输入：`ashen-vow/src/config.js`、`src/game/player.js`、`src/game/enemies.js`、`src/game/game.js`、`src/game/boss-ai.js`、`src/core/progression.js`、`src/core/ads.js`、`src/core/revive-fsm.js`、`src/core/storage.js`、`tests/qa/sim-playthrough.js`、`tests/qa/bot-core.js`、`README`/设计文档（可读）。
- 输出：1 个 Node 测试文件 + 1 份报告。
- 修改文件范围（仅这 2 个文件）：
  1. `ashen-vow/tests/unit/combat.test.js`
  2. `ashen-vow/docs/bot-reports/02-combat.md`
- 接口依赖：沿用现有模块的 `globalThis.AV` 挂载方式（用 `require` 加载经典脚本；加载顺序见 `tests/qa/sim-playthrough.js` 顶部）。可参考 `tests/qa/sim-playthrough.js` 的 FakeInput 与 `BotCore` 用法。
- 验收标准：`node --test ashen-vow/tests/unit/combat.test.js` 可运行并真实通过（或如实列出失败项与复现）；测试总时长合理（建议 < 20 秒，可在测试里避免真实等待，直接用固定步长 `game.update(1/60)` 推进）；报告列出已覆盖规则、真实结果、Bug 清单（如发现）与未覆盖项。不得修改游戏代码，不得伪造通过。

## 必须覆盖的测试点（尽量直接驱动真实 Player/Enemy/Game 逻辑，而非只测纯函数）
说明：运行 Node 测试时不会加载 Canvas/DOM；`AV.Game` 可在无 DOM 下运行（`FXSystem` 的 update/spawn 不依赖 Canvas，`AudioSys` 可传 `null` 或新建后不调用；见 sim-playthrough.js）。
1. **轻击三连 / 重击 / 精力**：
   - 轻击命中 3 连（light1→light2→light3）造成配置伤害（注意 15% 暴击会随机放大；测试可多次采样或通过 `rngState`/直接设置 `player.crit` 逻辑无法关闭时断言“伤害 ≥ 基础值且暴击时 = round(base*1.6)”，或者在安全条件下统计非暴击/暴击数值集合）；连击段数升级与 combo 计数增加；combo 10 触发 `skyfall` 解锁（可让玩家连打木桩/敌人，或用 `resolvePlayerMelee` 累积）。
   - 精力不足时无法起手（E/技能返回 deny 或保持 idle）；闪避消耗 18 精力；精力随时间回复且受 `staminaDelay` 影响。
   - 重击后摇长于轻击、伤害更高；轻击 3 连后 chain 重置（再按轻击回到 light1）。
2. **闪避 / 完美闪避**：
   - 闪避 0.28s 内 0.02–0.20s 为无敌帧；构造一个敌人攻击在闪避 i 帧期间命中：`Player.receiveAttack` 返回 `dodged` 且首次触发 `perfectDodge:true`，返还精力 = 6 + 被动加成；返回 `perfectBuff` 1.5s。
   - 非 i 帧期间同一攻击命中玩家。
3. **格挡 / 弹反**：
   - guard 按下瞬间 `parryTimer>0` 时，可弹反攻击：`receiveAttack` 返回 `parried`，不扣血、返还精力 8（+被动）、设置 counterTimer≈1.25；连续弹反需在窗口过后重新按下（测试按住不松不会再触发第二次弹反，只挡）。
   - 普通格挡：扣精力 = ceil(伤害×0.85)、掉血 = floor(伤害×0.2)；精力不足时破防并受 65% 伤害/进入长硬直。
   - `parryable:false` 的攻击不能被弹反（只能格挡或吃伤害）。
   - 在真实 `game.enemyStrike` 路径下弹反 3 次：`progress.stats.parries=3`、成就 `parry_3` 与被动 `read_eye` 解锁、`player.parryDuration` 增加到 0.2（0.16×1.25）。
   - 完美闪避额外返还 8 精力（解锁 `read_eye` 后）；弹反成功回复 10 精力与 6 生命（解锁 `counter_ember` 后）。
4. **技能**：
   - 未解锁技能无法释放（`ember_slash` 初始可用，其余在满足条件前按技能键被拒绝）。
   - 每个技能满足解锁后可用：`ember_slash`（Q）命中至少 1 次造成 28 基础伤害并回复 6 精力；`shadow_raid`（E）3 段各 12 基础伤害；`skyfall`（R）范围伤害 48；`finale`（F）在 Boss 解锁后可用且总伤害高于其他技能。
   - 技能扣精力、进入冷却、释放期间获得无敌（可用一次同步攻击验证）；冷却期间不可再次释放。
   - 技能命中 Boss 时正常结算；Boss 在 `roar` 转场中不可被破绽打断、转场结束后 phase=2（构造：直接驱动真实 Boss AI/Enemy，直到 roar → onRoarFinished/状态结束；可参考工程实现）。
5. **Boss 挑战 / 被动解锁**：
   - 单场 Boss 战成功弹反 2 次 → 解锁 `counter_ember`（挑战 `boss_parry_2`）与里程碑记录；普通弹反（非 Boss 战）不计入该挑战。
   - 首次击败 Boss → 解锁 `finale`、`ember_heart` 与成就 `boss_slayer`；`ember_heart` 使最大生命 +20、全伤害 +10%。
   - Boss 战 `game.progress.bossDefeated=true` 后新周目 `startNgPlus`：Boss 最大生命 = round(380 × 1.2)，保留技能/被动/成就/淬火，重置余火与检查点/广告周期计数。
6. **广告复活公平性（Game 层 + AdPolicy/FSM 协作）**：
   - 构造玩家死亡（直接调用 `game.handlePlayerDeath` 或让敌人击杀，确保通过真实逻辑）：死亡后携带余火掉落为 corpse、souls 清零、`pendingDeath` 记录。
   - 复活成功路径（`beginAdRequest('revive')` 记录冷却 → `reviveFromDeath()`）：HP = ceil(50%×maxHp)（含 ember_heart 最大生命时也要正确）、精力满、`reviveInvuln≈1.5`、位置为死亡处；`bossActive` 时 Boss HP 与 phase 保持、`ads.bossReviveUsed+1`、`ads.runRevives+1`、`ads.checkpointCycleRevives+1`；普通战已击败敌人保持 dead，存活且 aggro 的敌人被重置（aggro=false、state='idle'、attack=null）；死亡时掉落的余火与旧余火堆恢复，`corpse` 回到旧堆。
   - 频次：同一检查点周期第二次 `getReviveEligibility()` 被 `checkpoint_limit` 拒绝；在祭坛 `restAtCheckpoint` 后 `checkpointCycleRevives=0` 可再次请求但 `runRevives` 保留；单局（旅程）成功复活 2 次后被 `run_limit` 拒绝；Boss 战中已用 1 次后同一场再被 `boss_limit` 拒绝（即使周期/单局还有额度）；180 秒冷却（`lastRequestAt`）优先/组合按 AdPolicy；失败/取消只消耗冷却不扣次数。
   - 守护余火：`returnToCheckpointWithDropProtect()` 返还全部携带余火、不产生新余火堆（保留旧堆）、回到最近祭坛且满状态；不增加 `runRevives/checkpointCycleRevives`；不清除 `drop_protect` 冷却。
   - 放弃回祭坛：`returnToCheckpoint('give_up')` 不清除余火堆、不足的配额不被扣除、回到检查点。
7. **无广告通关回归**：运行 `tests/qa/sim-playthrough.js`（可子进程执行或直接 require 其 `run()`）并断言 `victory === true`、`adRevives === 0`、`unlockedSkills` 含 4 个技能、`bossDefeated=true`（测试总时长应很短，脚本约一两秒）。
8. 可自行补充其它边界（如治疗药瓶、死亡掉落旧堆覆盖、Boss 战复活后 `bossReviveUsed` 与新周目重置等）。

## 注意
- 测试应确定性、可重复；不要依赖真实时间 `setTimeout`/等待 180 秒；通过固定 dt 步进与 `AdPolicy({ now: ... })` 注入可控时间。
- 对随机暴击：测试断言要容忍 `amount ∈ {round(base), round(base*1.6)}` 或通过多次试验收窄；不要写死会偶发失败的断言。
- 如果现有实现与你的预期不符，先判断是测试预期错误还是实现 Bug：确实为 Bug 的写入报告“Bug 清单”（含复现步骤/期望/实际/影响/文件行号），**不要修改源码**；也可在测试中用 `test.todo` 或宽松断言避免阻塞其余覆盖，但报告必须如实说明哪些通过、哪些失败或未覆盖。禁止把失败说成通过。
- 若某规则无法通过公开接口测试，可备注“未覆盖原因”，不得虚构。

## 报告 `docs/bot-reports/02-combat.md`
- 开头完整任务卡（输入/输出/修改文件范围/接口依赖/验收标准）。
- 测试命令与真实输出摘要（pass/fail 数字、失败名称）。
- 已覆盖规则清单（对应上述编号）、Bug 清单（如有）、未覆盖/风险、给主控的修复建议。
- `git status --short ashen-vow` 确认只改了你的 2 个文件。
