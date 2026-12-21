# 《余火誓约》v1.1「爽快觉醒版」产品需求文档（PRD）

- 版本：v1.1（开发代号 `ashen-vow-v1.1`）
- 角色：游戏产品经理
- 状态：Wave 1 产品需求定稿（供 UED / 美术 / 法务 / 运营 / H5 研发 / QA 对齐；数值与规则以本文件为准）
- 上游依据：`games/ashen-vow/docs/v1.1/00-lead-plan.md`（owner 已授权本轮迭代与广告接入开发）
- 基线事实：`src/config.js`、`src/core/progression.js`、`src/core/ads.js`、`src/core/revive-fsm.js`、`src/game/player.js`、`src/game/enemies.js`、`src/game/boss-ai.js`、`docs/02-game-design.md`（v1 实现校准版）
- 落地接口：所有数值统一写入 `src/config.js`（`player`、`attacks`、`skills`、`skillOrder`、`achievements`、`passives`、`upgrade`、`enemies`、`ads`、`tutorial`、`credits`）；解锁走 `src/core/progression.js` 的 config 驱动规则；广告规则走 `src/core/ads.js` / `revive-fsm.js`，由 H5 研发实现。
- 范围声明：本文件只定义“做什么、数值多少、如何判定、如何验收”；摇杆/键位坐标以 UED `02-ued-mobile-controls.md` 为准，视觉/粒子/音效以美术 `03-art-vfx.md` 为准，广告/隐私文案以法务 `04-compliance-ads.md` 为准（若法务措辞更严，采用法务文本但不得改变本文件奖励/频控语义）。本轮不发布、不上传、不提交审核。
- **2026-12-21 Wave3 勘误（修复 BUG-V11-04 文档口径）**：按实现基线 `f0f87fc`（H5 修复）与 QA 回归 `7ad8637` 核对后更新——§1.5/§6.2 明确击杀数量与验收口径（`stats.kills` 含休息重置后重复击杀，`sim=9`、浏览器双端 `=11` 属正常计数，**不作为硬性验收数**）；§5 补充首启 60s「会话计时 + 持久化 `ads.firstLaunchAt`」最严合并口径与最终字段名；§7.4 更新未决项/落地事实状态（含「受击无敌 0.60s 已在 `f0f87fc` 生效」「可选 P1 余火庇护本期未做」）。其余数值目标与实现事实不变。详见 `docs/v1.1/06-implementation.md`、`docs/v1.1/07-qa-report.md`、`docs/qa-bug-list.md` BUG-V11-04。

---

## 0. 一页总览（v1 问题 → v1.1 解法）

| v1 问题 | v1.1 解法（本 PRD 范围） |
|---|---|
| 难度偏高、易劝退 | 玩家生命 100→120、药瓶 3→4 且每瓶 40→50、受击无敌 0.42→0.60s、闪避/弹反窗口放宽；普通怪血量/伤害降 20–26%，精英/Boss 血量降 12–13%、伤害降 20–27%；Boss 二阶段不再陡然加压（攻速/冷却/伤害全面下调） |
| 死了没动力继续 | 死亡第 1–2 次可看激励视频 60% 血原地复活；**累计第 3 次倒下起**复活升级为「余火重燃」（满血+满精力+3s 无敌+清弹幕/落火，Boss 保留血量阶段）；余火堆不丢旧堆（合并）、拾取半径 26→46；始终保留免费「放弃并回祭坛」；无广告可通关 |
| 技能只有 4 个、解锁偏晚 | 扩到 **6 个主动技能**：新增 `flame_whirl` 炽焰回旋（首次击杀即觉醒，开局早期）与 `fire_lance` 贯日炎枪（单次连击 5 即觉醒，前中期）；其余 4 个保留并强化数值/无敌帧/特效参数 |
| 不够爽 | 落地 5 项爽感机制：击杀余烬回复、连击增伤（3/5/10 档 +8%/+15%/+25%）、破防/处决（破防受伤 ×1.35、非 Boss ≤15% 生命处决）、受击后「余火余温」（减伤 20% + 下次命中 +15%）、Boss/精英终结与破防反馈强化；普攻三连/重击数值与顿帧/震屏提升 |
| 广告缺失 | 真实接入 TapTap H5 宿主激励视频 `window.tap.createRewardedVideoAd({})`；3 个点位：`revive` 原地复活、`drop_protect` 守护余火、`altar_blessing` 祭坛焚香祝祷；频控从 v1 的 180s/每周期 1 次放宽为 20s/每局 5 次/每 Boss 2 次+重燃 1 次；首次启动 60s 内不展示入口；无宿主/未同意/失败/取消全部降级不阻断；不承诺固定 10 秒、不卖永久数值、不解锁成就技能 |
| 触屏是 PC 键帽映射 | 本 PRD 只固定逻辑动作与技能 id/数量；摇杆、6 技能键位布局、无键帽文案由 UED `02-ued-mobile-controls.md` 定义并由研发实现（v1 键盘 A/D/←→、J/K/空格/L/Q/E/R/F/H/W、Esc 保留；新增技能建议键位见 §2.1） |

**目标体验指标（设计目标，非线上承诺）**：
- 普通水平新玩家首次无广告通关：**30–45 分钟**；总死亡 **0–2 次**（设计目标：0–2 次；允许 3 次以上但第 3 次起有「余火重燃」兜底）；Boss 尝试 ≤4 次。
- 自动模拟 Bot（`tests/qa/sim-playthrough.js`）无广告：`victory=true`、**死亡 ≤2 次**（v1 为 0 次，v1.1 允许 0–2 次但不得 >2）、6 技能全解锁、`adRevives=0`、Boss `phase=2`（二阶段不可跳过）；击杀数 `kills` 随休息重置重复计（实测 `sim=9`、浏览器双端 `=11`，配置为 7 普通/精英 + 1 Boss = 8 个），**不作为硬性验收数**（见 §1.5、§6.2 C7）。
- Boss 不得变成木桩：二阶段仍必须经历转场、仍有两套 P2 专属招式；模拟 Bot 需至少完成一次 P2 转场；`hitsTaken` 记录非 0 属正常。

---

## 1. 数值调整总表（改前 → 改后 → 理由）

> 所有“改前”取自当前 `src/config.js` 与 `src/game/boss-ai.js` 常量（v1 实现）；“改后”为 v1.1 必须写入的目标值。字段名即 config 路径，方便研发直接落盘与单测断言。

### 1.1 玩家基础属性（`config.player`）

| 字段 | 改前（v1） | 改后（v1.1） | 理由 |
|---|---|---|---|
| `maxHp` | 100 | **120** | 提高容错；等效多扛 1–2 次普通怪攻击，Boss 战多一次失误空间 |
| `maxStamina` | 100 | **110** | 支持更频繁闪避/技能而不频频空精 |
| `staminaRegen` | 24/s | **28/s** | 精力循环更宽裕，鼓励进攻与技能连发 |
| `staminaRegenDelay` | 0.55s | **0.45s** | 缩短“喘气”空窗，提升手感跟手度 |
| `speed` | 98 | **104** | 走位与追击略快，减少“够不到”挫败 |
| `flasks` | 3 | **4** | 一瓶留给 Boss 战的容错 |
| `flaskHeal` | 40 | **50** | 一瓶约回 42% 最大生命，喝药更有价值 |
| `flaskUseTime` | 0.5s | **0.45s** | 降低喝药被打断的挫败 |
| `flaskMoveFactor` | 0.45 | **0.55** | 喝药时走位更从容 |
| `hurtInvuln` | 0.42s | **0.60s** | 防止被连续锁血/多段秒杀，明显提升生存。**落地确认（`f0f87fc` 修复 BUG-V11-01）**：受击无敌已在玩家受击入口真正生效（`outcome='invulnerable'`、0 伤害、不刷新余温/不重置硬直/不击退）；按**游戏时间**倒计时（hitstop 冻结期间不扣减），格挡削血/弹反/闪避不设置该无敌 |
| `hitstun` | 0.26s | **0.20s** | 受击后更快夺回操作权 |
| `knockback` | 18 | **13** | 被击退更短，减少被推出安全位置 |
| `parryWindow` | 0.16s | **0.20s** | 弹反窗口接近 v1 +识破之眼水平，降低学习门槛 |
| `blockDamageMul` | 0.2 | **0.15** | 格挡削血降低，鼓励用格挡学习 Boss 招 |
| `blockStaminaMul` | 0.85 | **0.75** | 格挡更省精力，不易破防 |
| `guardBreakStun` | 0.65s | **0.50s** | 破防惩罚缩短 |
| `reviveInvuln` | 1.5s | **2.0s** | 与广告复活基础无敌统一（§4.2） |
| `attackBuffer` | 0.20s | **0.25s** | 输入容错略放宽（手游摇杆+按键更友好） |
| `crit.chance` / `crit.multiplier` | 0.15 / 1.6 | **0.18 / 1.65** | 小提升暴击爽感与数值方差 |
| `dodge.cost` | 18 | **14** | 闪避更频繁，配合精力回复放宽 |
| `dodge.speed` | 236 | **244** | 位移更快，拉开 Boss 范围 |
| `dodge.duration` | 0.28s | **0.30s** | 无敌帧与位移更稳 |
| `dodge.iframeStart` / `iframeEnd` | 0.02 / 0.20 | **0.02 / 0.24** | 无敌帧 0.18→0.22s，容错提升 |
| `dodge.cooldown` | 0.10s | **0.08s** | 连闪更顺 |
| `dodge.perfectRefund` | 6 | **8** | 完美闪避奖励更足 |
| `dodge.perfectBuff` | 0.30 | **0.35** | 完美闪避后反击更爽（1.5s→1.8s） |
| `dodge.perfectBuffDuration` | 1.5s | **1.8s** | 给足连续进攻窗口 |
| `combo.window` | 2.2s | **3.0s** | 更容易维持高连击（配合连击增伤，§3.2） |
| 新增 `player.onKill` | 无 | `normal:{hpPct:0.05,stamina:8}`, `elite:{hpPct:0.12,stamina:15}`, `boss:{hpPct:0.20,stamina:25}` | 击杀余烬回复（§3.1） |
| 新增 `player.execute` | 无 | `breakDamageMul:1.35`, `executeHpPct:0.15`, `executeNonBossOnly:true`, `executeHitstopMs:140`, `executeShake:0.9`, `executeSlowmo:0.12` | 破防/处决（§3.3） |
| 新增 `player.emberWarmth` | 无 | `duration:2.5`, `damageTakenMul:0.8`, `counterDamageMul:0.15` | 余火余温（§3.4） |
| 可选新增 `player.asylum`（P1） | 无 | `{enabledByDefault:false, damageTakenMul:0.75, staminaCostMul:0.85}` | 「余火庇护」易玩开关，可选不阻塞验收（§3.6） |

> 派生数值：标准最大生命 `120`；解锁 `ember_heart` 后最大生命 `120+24=144`；再淬火 Lv.5 后 `144+5×10=194`。标准药瓶 4 瓶 × 50 = 200 点回复；标准闪避无敌 0.22s；标准弹反窗口 0.20s，解锁 `read_eye` 后 `0.20×1.25=0.25s`。

### 1.2 普攻与重击（`config.attacks`）

| 攻击 | 伤害 | 精力 | 前摇/判定/后摇(s) | 距离 | 击退 | 削韧 | 顿帧 | 震屏 | 变化说明 |
|---|---|---|---|---|---|---|---|---|---|
| `light1` | 13→**15** | 10→**8** | 0.10/0.09/0.24（不变） | 44→**46** | 16（不变） | 10（不变） | 45→**50ms** | 0.18→**0.20** | 普攻更轻快有力、精力更宽松 |
| `light2` | 15→**18** | 10→**8** | 0.11/0.09/0.25（不变） | 46→**48** | 18（不变） | 12（不变） | 50→**55ms** | 0.22→**0.24** | 同上 |
| `light3` | 22→**26** | 14→**11** | 0.16/0.11/0.36（不变） | 52→**54** | 34（不变） | 22（不变） | 75→**85ms** | 0.36→**0.40** | 连段终结更爽、削韧不变 |
| `heavy` | 32→**40** | 22→**18** | 0.38/0.13/0.44 → **0.34/0.13/0.40** | 58→**60** | 44（不变） | 28→**32** | 95→**110ms** | 0.50→**0.55** | 重击更快更重，可一击清普通怪；削韧提高配合破防 |

- 三连总计 `15+18+26=59`（v1 `50`），可 2 击破烬骸韧（10+12=22 ≥ 新韧 18）并在第 3 击击杀普通怪。
- `heavy.critBonus` 0.05 保留（重击暴击率 = 0.18 + 0.05 = 0.23）。
- 保留每击顿帧/震屏/缩放/火花/伤害数字/暴击星爆；v1.1 强化：暴击星爆粒子数 +30%、命中音效音高区分普攻/技能（见 `03-art-vfx.md`）。

### 1.3 淬火强化（`config.upgrade`）

| 字段 | 改前 | 改后 | 理由 |
|---|---|---|---|
| `maxLevel` | 5 | 5（不变） | 不改结构 |
| `baseCost` / `costStep` | 80 / 50（80/130/180/230/280，合计 900） | 不变 | 余火经济总量不变，避免与现有存档/成就冲突 |
| `hpPerLevel` | 8 | **10** | 淬火收益略提高（每级 +10 生命，Lv.5 +50） |
| `damagePerLevel` | 0.04 | **0.05** | 每级 +5% 伤害（Lv.5 +25%），强化成长正反馈 |
| `quench_3` 成就 | 淬火 Lv.3 | 不变 | — |

### 1.4 敌人（`config.enemies`）

#### 1.4.1 普通敌人与精英

| 敌人 | 字段 | 改前 | 改后 | 理由 |
|---|---|---|---|---|
| `husk` 烬骸 | `maxHp` | 46 | **34** | -26%，普攻 2–3 下击杀，降低前期疲劳 |
| | `poise` | 22 | **18** | 轻击两下即破防，爽感更直接 |
| | `attacks.slash.damage` | 12 | **9** | -25%，容错提升 |
| | `attacks.slash.windup` / `active` / `recovery` | 0.50 / 0.12 / 0.55 | **0.56 / 0.12 / 0.62** | 前摇+0.06s，更易读更易弹反；后摇+0.07s 给反击窗口 |
| | `attacks.slash.range` | 48 | **44** | 攻击距离略收，减少“明明躲开还被打” |
| | `attackCooldownMin` / `Max` | 0.55 / 0.95 | **0.75 / 1.15** | 出招间隔放慢，玩家能喘气/喝药 |
| | `staggerTime` / `poiseBreakTime` | 0.28 / 0.80 | **0.28 / 0.90** | 破防窗口略延长，便于处决 |
| | `speed` / `soulValue` / `aggroRange` | 40 / 18 / 145 | 不变 | 经济不变 |
| `acolyte` 投火侍从 | `maxHp` | 30 | **24** | -20%，可被重击 40 一击带走 |
| | `attacks.firebolt.damage` | 11 | **8** | -27%，远程骚扰伤害大降 |
| | `attacks.firebolt.windup` / `active` / `recovery` | 0.62 / 0.05 / 0.46 | **0.72 / 0.05 / 0.56** | 前摇+0.10s，火弹更易预判/弹反 |
| | `attacks.firebolt.projectile.speed` / `life` | 146 / 3.6 | **132 / 3.6** | 弹道略慢，弹反与走位更容易 |
| | `attackCooldownMin` / `Max` | 1.35 / 1.85 | **1.70 / 2.30** | 火弹频率降低约 25% |
| | `attacks.firebolt.projectile.reflectDamage` | 24 | 24（不变） | 弹反反射仍是高收益 |
| | `poise` / `soulValue` / `preferredMin/Max` | 12 / 16 / 92–155 | 不变 | — |
| `sentinel` 灰铠哨兵（精英） | `maxHp` | 185 | **160** | -13.5%，精英战约 25–35 秒 |
| | `poise` | 42 | **38** | 更快进入破防，奖励弹反/重击 |
| | `poiseRegen` | 13 | **10** | 破防积累更稳定 |
| | `attacks.sweep.damage` / `windup` | 20 / 0.68 | **15 / 0.74** | 伤害 -25%，前摇更清晰 |
| | `attacks.lunge.damage` / `windup` | 22 / 0.60 | **17 / 0.68** | 伤害 -23%，突刺更可读 |
| | `attackCooldownMin` / `Max` | 0.65 / 1.05 | **0.85 / 1.30** | 出招频率降低约 25% |
| | `poiseBreakTime` | 1.15 | **1.25** | 破防/处决窗口更宽 |
| | 半血激怒（`enemies.js` 硬编码，迁到 `config.enemies.sentinel.enrage`） | 移速×1.15、冷却×0.8、伤害×1.1 | **移速×1.10、冷却×0.85、伤害×1.05、阈值 0.5** | 半血压力更低，不变成二阶段小 Boss |
| | `soulValue` / `arena` | 70 / 1064–1198 | 不变 | 经济/场地不变 |

#### 1.4.2 Boss 无冠者·厄瑞波斯（`config.enemies.boss` + `src/game/boss-ai.js`）

**基础属性**

| 字段 | 改前 | 改后 | 理由 |
|---|---|---|---|
| `maxHp` | 380 | **330** | -13%，单场约 60–100 秒（人类），不拖沓 |
| `poise` | 60 | 60（不变） | 仍为弹反 3 次（每次 -20）破防，模型不变 |
| `poiseRegen` | 9/s | **7/s** | 破防更可达 |
| `poiseBreakTime` | 1.2s | **1.35s** | 破防惩罚窗口更长，玩家可放心输出 |
| `phase2Threshold` | 0.5 | 0.5（不变） | 二阶段仍为半血转场，保留仪式感 |
| `phase2DamageMul` | 1.15 | **1.08** | 二阶段伤害不再陡增 |
| `ground_slam` 判定半径 | 112 | **104** | 近身震地圈略小，更好躲 |
| `ember_rain` 落点半径 | 31 | **28** | 落火圈略小，走位更宽松 |
| 二阶段移速倍率（`boss-ai.js PHASE2_SPEED_SCALE`，建议迁入 config：`boss.phase2SpeedScale`） | 1.25 | **1.18** | 二阶段追击压力下调 |
| 二阶段出招冷却倍率（`PHASE2_COOLDOWN_SCALE`，建议迁入 config：`boss.phase2CooldownScale`） | 0.8 | **0.86** | 二阶段连招频率下调 |
| 出招间等待（`DEFAULT_IDLE_P1/P2`，建议迁入 config：`boss.idleP1/idleP2`） | P1 0.65–0.95 / P2 0.35–0.60 | **P1 0.85–1.10 / P2 0.55–0.80** | 给玩家更多喝药/调整站位/反击窗口 |
| `roar` 转场时长 | 1.15s | 1.15s（不变） | 保留阶段仪式感且不可打断 |
| 新周目 `newGamePlus.bossHpMul` / `enemyDamageMul` | 0.20 / 0.15 | 不变 | NG+ 在新基准上叠加：NG+1 Boss = round(330×1.2)=396 |

**Boss 招式表（`config.enemies.boss.attacks` 与 `boss-ai.js DEFAULT_ATTACKS` 必须同步）**

| 招式 id | 阶段 | 改前（前摇/判定/后摇；伤害；冷却/范围） | 改后 | 理由 |
|---|---|---|---|---|
| `double_slash` | P1/P2 | 第 1/2 击 0.62/1.04s，判定 0.12s×2，后摇 0.65s；伤害 18×2；AI 冷却 1.2s；范围 35–95 | 命中时刻 **0.68 / 1.16s**，判定 0.12s×2，后摇 **0.75s**；伤害 **14×2**；AI 冷却 **1.5s**；范围 35–95 | 伤害 -22%，连段更慢更可读 |
| `lunge_slash` | P1/P2 | 前摇 0.55s，冲刺判定 0.26s（270 速、位移 72），后摇 0.80s；伤害 22；AI 冷却 1.8s；范围 85–220 | 前摇 **0.64s**，判定 0.26s（**240 速、位移 66**），后摇 **0.88s**；伤害 **17**；AI 冷却 **2.2s**；范围 85–220 | 冲刺预警更久、伤害 -23% |
| `ground_slam` | P1/P2 | 前摇 0.80s，判定 0.14s，后摇 0.90s；伤害 24；半径 112；AI 冷却 2.0s；范围 0–115（P2 132.25） | 前摇 **0.90s**，判定 0.14s，后摇 **0.95s**；伤害 **19**；半径 **104**；AI 冷却 **2.4s**；范围 0–110（`maxRangeP2` 124） | 震地更易躲，伤害 -21%，仍不可弹反但可格挡/闪避 |
| `crown_breaker` | P2 | 三段 0.55/0.94/1.37s，判定 0.11/0.11/0.14s，后摇 0.95s；伤害 16/16/24；AI 冷却 2.4s；范围 30–100 | 三段 **0.64/1.10/1.58s**，判定 0.11/0.11/0.14s，后摇 **1.05s**；伤害 **13/13/19**；AI 冷却 **2.9s**；范围 30–100 | 三连可弹反但更慢；伤害 -21% |
| `ember_rain` | P2 | 前摇 0.75s；0.90s 内 3 轮落火（间隔 0.30s，落点延迟 0.50/0.80/1.10s）；后摇 0.80s；每发 15；半径 31；AI 冷却 3.0s；范围 70–320 | 前摇 **0.88s**；3 轮落火（间隔 **0.34s**，落点延迟 **0.58/0.92/1.26s**）；后摇 **0.88s**；每发 **11**；半径 **28**；AI 冷却 **3.6s**；范围 70–320 | 落火更慢更小，伤害 -27%，给走位/闪避时间 |
| 权重 | — | double 3 / lunge 2 / slam 2 / crown 3 / rain 2 | 不变 | 保持招式多样性 |
| `parryPressure` | — | 每次弹反累加延迟 0.12s，上限 3 层 | 不变 | 保留弹反正反馈 |
| 连招不重复门槛 | — | 避免连续同招（除非唯一可选） | 不变 | 防“复读”也防“随机无解” |

- 所有招式保留可弹反/可闪避/可格挡语义与预警线/红圈；Boss 战仍锁场（玩家活动 [1308,1570]）。
- Boss AI 测试（`tests/unit/boss-ai.test.js`）中硬编码的默认伤害/前摇/冷却断言必须随本表更新。

### 1.5 难度曲线与经验目标

| 阶段 | 区域 | 敌人构成 | 预期解锁 | 设计死亡次数（无广告首次） | 预期耗时（首次人类） |
|---|---|---|---|---|---|
| 开局教学 | 灰烬回廊 0–350 | 无（教学/碑文 1） | `ember_slash`（初始） | 0 | 2–4 分钟 |
| 前期战斗 | 灰烬回廊 350–680（CP2） | 烬骸×2、投火侍从×1 | 首次击杀→`flame_whirl`；连击 5→`fire_lance`；若 3 连击 10 提前达成则 `skyfall` | 0–1 | 6–10 分钟 |
| 断桥与精英 | 断誓长桥 680–1210（CP3） | 烬骸×2、投火侍从×1、灰铠哨兵（x≈1130） | 击败精英→`shadow_raid` | 0–1 | 10–15 分钟 |
| Boss 与收尾 | 王座前厅 / 雾门 1210–1770 | 无冠者两阶段 | 首杀→`finale`、`ember_heart`、`boss_slayer` | 1–2（允许用 1–2 次广告复活；第 3 次起「余火重燃」） | 15–20 分钟 |
| 合计 | 三区域 | **8 个配置**：普通/精英 7 个（烬骸×4、投火侍从×2、灰铠哨兵×1）+ Boss 1 个 | 6 主动 + 3 被动 + 10 成就 | **0–2 次** | **30–45 分钟** |

- 「不无聊」约束：单次无伤战斗不超过 35 秒；Boss 战二阶段必须触发（血量 >50% 转 <50% 强制进入 `roar`，转场不可打断，不能一套秒杀跳过）；每 20–30 秒至少一次击杀/破防/连击里程碑/完美闪避/弹反等正反馈（见 §3.7）。
- 若 QA 模拟 Bot 死亡 >2 次或单局 >45 分钟：优先微调 Boss `maxHp`（330→300）、`ember_rain` 间隔、玩家 `hurtInvuln`，不得靠加广告复活来掩盖难度问题（无广告必须可过）。
- **击杀计数口径（2026-12-21 Wave3 勘误，修复 BUG-V11-04 文档口径）**：`config.world.enemySpawns` 固定为 7 个普通/精英（烬骸×4、投火侍从×2、灰铠哨兵×1）+ Boss 1 个 = **8 个配置**（不是 11 个）。`stats.kills` 按每次击杀事件累计，回祭坛休息会重置普通敌人、重复击杀照常计入，因此无广告模拟 `tests/qa/sim-playthrough.js` 实测 `kills=9`（休息 2 次）、浏览器 `tests/e2e/playthrough.js` 桌面/移动双端实测 `kills=11`（休息后重清）均属正常计数差异，**不是配置数量变化**；`kills` 不写入硬性验收数（硬性验收见 §6.2 C7），消除“配置 8 / 表格写 11”的口径矛盾。

---

## 2. 六个主动技能完整表

### 2.1 技能总表（`config.skills` + `config.skillOrder`）

`skillOrder` 改为：`['ember_slash', 'flame_whirl', 'fire_lance', 'shadow_raid', 'skyfall', 'finale']`（同时决定 `slot` 0–5 与 `progression.listSkills()` 顺序、UI 技能按钮顺序）。**原有 4 个技能 id 不变（存档兼容），新增 2 个固定 id：`flame_whirl`、`fire_lance`。**

| 槽位 / 键位（桌面） | id | 名称 | 图标字 | 色相（config.color） | 解锁条件（progression 判定） | 精力 | 冷却 | 伤害与机制 | 范围 | 无敌帧 | 特效要点（详见 03-art-vfx） |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 / `Q` | `ember_slash` | 余烬斩 | 烬 | `#ff8a3d` 橙红 | `unlock:{type:'initial'}` 初始觉醒（里程碑 `awaken`） | 18 | 5s | 单段 **32**；突进 62；命中回复 **6 精力**（`healStamina:6`）；削韧 28；击退 32 | 突进 62，前方范围 96 | 0.28s | 炽焰多层弧光（`skill_ember`）、橙色残影、火星拖尾、顿帧 85ms、震屏 0.50 |
| 1 / `1` | `flame_whirl` | 炽焰回旋 | 旋 | `#ff5a3c` 赤橙 | `unlock:{type:'achievement', id:'first_blood'}` ← 成就「初次熄灭」（metric `kills` ≥ 1，击败任意 1 名敌人） | 24 | 7s | **2 段 × 20**（合计 40）；以自身为中心 360° AOE；每段削韧 20、击退 34；施放中自身不位移 | 半径 74（`shape:'aoe', centerX=self.x`） | 0.32s | 环身火轮旋转刀光（`skill_whirl`）、2 次爆发火星与热浪环、红橙残影、末段顿帧 85ms、震屏 0.50 |
| 2 / `2` | `fire_lance` | 贯日炎枪 | 枪 | `#fff0b3` 金白 | `unlock:{type:'achievement', id:'combo_5'}` ← 新增成就「五连烈焰」（metric `maxCombo` ≥ 5，单次连击达到 5） | 30 | 8s | 直线 **44** + 灼烧（3 秒内每 0.5 秒 3 点，共 6 跳 18 点，不叠加可刷新）；**穿透路径上所有敌人**；削韧 30；击退 18；前压位移 16 | 直线长 180、宽 26（新增 `shape:'line'`） | 0.26s | 金白炎枪火线贯穿 + 枪尖爆点 + 灼烧余烬、直线残影、顿帧 70ms、震屏 0.45 |
| 3 / `E` | `shadow_raid` | 影袭 | 影 | `#9b6bff` 紫 | `unlock:{type:'elite'}` 击败精英「灰铠哨兵」（`progress.eliteDefeated` / 成就 `elite_sentinel`） | 17 | 4.5s | **3 段 × 14**（合计 42）；间隔 0.10s；末段慢动作 0.20s、末段顿帧 95ms；削韧 10/段；击退 10 | 突进 70，前方范围 108 | 0.42s | 紫黑三道残影交叉刀光（`skill_shadow`）、紫青残影链、末段慢动作 0.20s |
| 4 / `R` | `skyfall` | 归烬·天陨 | 陨 | `#ffd166` 金 | `unlock:{type:'achievement', id:'combo_10'}` ← 成就「十连余火」（metric `maxCombo` ≥ 10，不变） | 36 | 11s | 单段 **56**；跃起 0.30s 后砸地；削韧 55；击退 54；跃起前压 70 | 中心半径 88（`shape:'aoe'`） | 0.55s | 金橙陨星拖尾、双冲击环、火柱、焦痕、顿帧 130ms、震屏 0.82、缩放脉冲 |
| 5 / `F` | `finale` | 终式·薪火 | 薪 | `#fff3c4` 白金 | `unlock:{type:'boss'}` 首次击败 Boss「无冠者·厄瑞波斯」（`progress.bossDefeated`） | 48 | 15s | 5 段：4 段 × **21** + 终段 **54**（合计 138）；终段 AoE 半径 **102**；突进 88；每段削韧（前 4 段 18、终段 64）；终段慢动作 0.26s、顿帧 150ms | 范围 116，终段半径 102 | 0.68s | 金白五连斩 + 终末爆裂（`skill_finale`）、白金残影、火柱、爆炸、顿帧 150ms |

**技能字段落地清单（`src/config.js` → `skills[id]`）**

```js
ember_slash: {
  id:'ember_slash', name:'余烬斩', key:'Q', icon:'烬', color:'#ff8a3d', slot:0,
  unlock:{ type:'initial', text:'初始觉醒', short:'初始' },
  desc:'向前突进并斩出炽焰弧光，造成 32 点伤害；突进瞬间无敌，命中回复 6 精力。',
  stamina:18, cooldown:5, damage:32, reach:96, lunge:62, poise:28, knockback:32,
  hitstop:85, shake:0.50, iframe:0.28, slashStyle:'skill_ember', recover:0.26, hits:1, healStamina:6
},
flame_whirl: {
  id:'flame_whirl', name:'炽焰回旋', key:'1', icon:'旋', color:'#ff5a3c', slot:1,
  unlock:{ type:'achievement', id:'first_blood', text:'成就「初次熄灭」：击败任意 1 名敌人', short:'初次熄灭' },
  desc:'以自身为中心旋出 360° 烈焰火轮，两段各造成 20 点伤害并击退；施放期间无敌。',
  stamina:24, cooldown:7, damage:20, hits:2, hitInterval:0.18, shape:'aoe', radius:74,
  poise:20, knockback:34, hitstop:55, finalHitstop:85, shake:0.50, iframe:0.32,
  slashStyle:'skill_whirl', recover:0.30
},
fire_lance: {
  id:'fire_lance', name:'贯日炎枪', key:'2', icon:'枪', color:'#fff0b3', slot:2,
  unlock:{ type:'achievement', id:'combo_5', text:'成就「五连烈焰」：单次连击达到 5', short:'五连烈焰' },
  desc:'向前方贯出炎枪火线，穿透所有敌人造成 44 点伤害并附加灼烧（3 秒共 18 点）；施放瞬间无敌。',
  stamina:30, cooldown:8, damage:44, range:180, width:26, pierce:true, shape:'line',
  lunge:16, poise:30, knockback:18, hitstop:70, shake:0.45, iframe:0.26,
  burn:{ dps:6, duration:3, tickInterval:0.5, tickDamage:3, stack:false, refresh:true },
  slashStyle:'skill_lance', recover:0.30, hits:1
},
shadow_raid: { /* 保留 id/name/icon/color/key:'E'/unlock；slot:3；stamina:17,cooldown:4.5,damage:14,hits:3,reach:108,dash:70,poise:10,knockback:10,finalHitstop:95,finalSlowmo:0.20,iframe:0.42,hitInterval:0.10,recover:0.28,hitstop:40 */ },
skyfall:     { /* 保留 id/name/icon:'陨'/color:'#ffd166'/key:'R'/unlock；slot:4；stamina:36,cooldown:11,damage:56,radius:88,targetRange:90,lunge:70,poise:55,knockback:54,hitstop:130,shake:0.82,iframe:0.55,leapTime:0.30,recover:0.34,hits:1 */ },
finale:      { /* 保留 id/name/icon:'薪'/color:'#fff3c4'/key:'F'/unlock；slot:5；stamina:48,cooldown:15,damage:21,hits:5,finalDamage:54,finalRadius:102,reach:116,dash:88,poise:64,knockback:30,hitstop:40,finalHitstop:150,finalSlowmo:0.26,iframe:0.68,hitInterval:0.085,recover:0.34 */ }
```

- 键位说明：保留 v1 的 `Q/E/R/F` 映射（老玩家肌肉记忆与桌面说明不变），新增技能使用数字键 `1`（炽焰回旋）与 `2`（贯日炎枪）；`input.js` 的键位表应改为从 `config.skills[id].key` 推导（`Q`→`KeyQ`、`1`→`Digit1`…），并把 `Digit1/Digit2` 加入 preventDefault 列表。触屏按钮不显示键帽，以 `slot` 顺序排布（具体布局见 `02-ued-mobile-controls.md`）。
- 所有技能通用规则（保留）：精力不足/冷却中/未解锁时拒绝并飘字+音效；释放瞬间立即获得 `iframe`；冷却在死亡重生/广告复活/休息时清零；多段技能每段对每个命中目标分别计连击 +1；技能命中同样享受连击增伤、破防增伤、处决判定与祝祷加成。
- `flame_whirl` 实现要点：`_startSkill` 时长 `=(hits-1)*hitInterval + 0.10 + recover`（2 段时 0.58s）；`_updateSkill` 在 `firstHitAt=0.08` 与 `0.08+0.18=0.26` 各触发一次 `_skillHit(a, idx, {shape:'aoe', radius:74, centerX:this.x, ...})`；期间玩家 `x` 不位移、朝向锁定；每次命中触发环身火轮弧光（`spawnSlash` 或新增环形 VFX）与震屏 0.5；末段触发 `finalHitstop`。
- `fire_lance` 实现要点：`_startSkill` 时长 `0.14 + recover`；`_updateSkill` 在 `hitAt=0.10` 触发一次直线判定：在 `Game.resolvePlayerMelee` 新增 `shape:'line'` 分支——敌人 hitbox 与从 `player.x` 沿 `facing` 延伸 `range=180`、半宽 `width/2=13` 的矩形相交即命中，**不因命中第一个敌人中断**；每个命中敌人应用 `burn` 状态（`enemy.burn={remaining:3, tickTimer:0.5, tickDamage:3}`；每 0.5 秒扣 3 点，优先结算灼烧；重复命中刷新 `remaining=3` 不叠加；灼烧伤害不吃连击/破防倍率，但击杀时照常触发 `handleEnemyKilled` 的余火入账与击杀余烬回复）。直线视觉由美术 `03-art-vfx.md` 定义（火线长 180/宽 26，金白核心+橙色外焰）。
- 解锁判定（`progression.refreshUnlocks`，**无需新增 unlock type**）：
  - `flame_whirl`：`conditionMet` 走 `case 'achievement'`，检查 `progress.achievements.first_blood === true`；成就按 metric `kills >= 1` 先于技能在同一轮 `refreshUnlocks` 中结算，因此首次击杀后同一帧即解锁并触发解锁揭示。
  - `fire_lance`：`case 'achievement'` 检查 `progress.achievements.combo_5 === true`；新增成就 `combo_5` 按 metric `maxCombo >= 5` 结算。
  - `shadow_raid` / `skyfall` / `finale`：维持 `elite` / `achievement(combo_10)` / `boss`，不改。
  - 旧存档兼容：`refreshUnlocks` 读 `stats.maxCombo`/`kills` 已有值，旧存档若已达成 `first_blood` 或 `maxCombo>=5`，下次刷新自动补发 `flame_whirl` / `fire_lance`；`unlockedSkills` 保留。`saveKey` 保持 `ashen_vow_save_v1`。
  - **广告不参与任何解锁**：`progression.js` 仍不读 `ads`/`consent`；`refreshUnlocks` 的解锁来源只有游戏内里程碑/成就/精英/Boss/挑战。

### 2.2 解锁链汇总（同步调整见 §6）

| 解锁顺序 | 目标 | 触发条件（游戏内） | progression 判定 | 备注 |
|---|---|---|---|---|
| 1 | `ember_slash` | 初始 | `unlock.type='initial'` | 不变 |
| 2 | `flame_whirl` | 首次击杀任意敌人 | `achievement:first_blood`（`kills>=1`） | **新增**，开局 1 分钟内可达 |
| 3 | `fire_lance` | 单次连击达到 5 | `achievement:combo_5`（`maxCombo>=5`） | **新增成就 `combo_5`**，前中期（灰烬回廊/断桥）可达 |
| 4 | `shadow_raid` | 击败精英灰铠哨兵 | `type:'elite'`（`eliteDefeated` / `elite_sentinel`） | 不变 |
| 5 | `skyfall` | 单次连击达到 10 | `achievement:combo_10`（`maxCombo>=10`） | 不变（连击窗口放宽后更易达成） |
| 6 | `finale` | 首次击败 Boss | `type:'boss'`（`bossDefeated`） | 不变（首周目 Boss 前不可用） |

> 被动解锁链不变：`read_eye`（`parry_3`：累计弹反 3 次）、`counter_ember`（`boss_parry_2`：单场 Boss 战弹反 2 次）、`ember_heart`（首次击败 Boss）。被动数值调整见 §6.1。

---

## 3. 爽感机制可实现规格（5 项 + 1 项可选）

> 以下机制全部为**游戏内机制**，不依赖广告、不影响成就/技能解锁。数值统一放 `config.player`，实现集中在 `Game.resolvePlayerMelee`、`Game.handleEnemyKilled`、`Player.receiveAttack`、`Enemy.takeHit`、`Game.update`。

### 3.1 机制一：击杀余烬回复（Ember Siphon）

- **规则**：玩家（含技能、灼烧、被弹反的火弹）击杀敌人时，立即按敌人类型回复生命与精力：
  - 普通敌人（husk / acolyte）：回复 `ceil(maxHp × 5%)` 生命（120 血时 +6，144 血时 +8，194 血时 +10）与 **+8 精力**。
  - 精英（sentinel）：回复 `ceil(maxHp × 12%)` 生命（120 血时 +15）与 **+15 精力**。
  - Boss：回复 `ceil(maxHp × 20%)` 生命（120 血时 +24）与 **+25 精力**（击杀即胜利，仍结算）。
- **上限与边界**：生命不超过 `maxHp`（`Player.heal(amount)` 夹取），精力不超过 `maxStamina`；不复活、不补药瓶、不产生护盾；每次击杀结算 1 次；非玩家来源击杀（无）不触发。
- **配置**：`config.player.onKill = { normal:{hpPct:0.05,stamina:8}, elite:{hpPct:0.12,stamina:15}, boss:{hpPct:0.20,stamina:25} }`；取整用 `Math.ceil(maxHp * hpPct)`，最小 1。
- **UI/反馈**：击杀位置余烬爆散 + 3–5 颗绿色余烬粒子沿弧线吸入玩家（美术 `03-art-vfx.md`）；玩家头顶飘字 `+6`（`#8ef0a4`）；精力条轻微高亮；HP 条恢复段暖绿闪一次；音效 `soul` 后接轻量 `heal`；不弹大横幅、不打断操作。
- **验收**：单测 `handleEnemyKilled` 后 `player.hp` 增加 `ceil(maxHp*0.05)`（限制到 maxHp），`player.stamina` 增加 8；Boss/精英按表；满血时不溢出、无报错。

### 3.2 机制二：连击增伤（Combo Momentum）

- **规则**：连击窗口 `player.combo.window = 3.0s`（v1 2.2s）；窗口内每次对敌人造成伤害实例（普攻/重击/技能每段每目标/反射火弹）连击 +1；窗口到期未造成伤害则清零（玩家受击**不**清零，沿用 v1）。连击数对应伤害加成（取最高档，10 以上封顶）：
  - 3 连：**+8%**，提示「余火渐盛」
  - 5 连：**+15%**，提示「烈焰缠身」
  - 10 连：**+25%**，提示「不熄之怒」（并解锁成就 `combo_10` → `skyfall`）
- **配置**：`config.player.combo = { window:3.0, milestones:[{count:3,text:'余火渐盛',damageMul:0.08},{count:5,text:'烈焰缠身',damageMul:0.15},{count:10,text:'不熄之怒',damageMul:0.25}] }`；新增 `Game.getComboDamageMul()` 返回当前档位 `damageMul`（无则 0）。
- **伤害公式（统一，H5 研发按此实现）**：
  `amount = Math.max(1, Math.round(baseDamage × player.attackMul × (1 + tempBonus) × (1 + comboBonus) × breakMul × (crit ? critMul : 1)))`
  - `player.attackMul = 1 + 被动 damageMul + quenchLevel × 0.05`；
  - `tempBonus = 反击窗口 0.50（1.25s，命中消耗）+ 完美闪避 0.35（1.8s）+ 余火余温反击 0.15 + 祭坛祝祷 0.15`（加算）；
  - `comboBonus ∈ {0, 0.08, 0.15, 0.25}`（乘算，单列一项）；
  - `breakMul = 1.35`（目标处于破防/破绽状态且非处决时；见 §3.3），其余 1.0；
  - 灼烧持续伤害不吃 `comboBonus`/`breakMul`/暴击，只按技能释放瞬间的 `player.attackMul` 结算固定 3 点/跳。
- **UI/反馈**：HUD 连击数字在 3/5/10 档位换色放大（金→橙→白金）并显示 `+8% / +15% / +25%` 伤害小标；达到档位时飘字里程碑文本 + 音阶升调；10 连时角色周身常驻金橙火焰描边；连击清零时数字淡出、不报错。
- **验收**：单测在 `combo.count = 3/5/10` 时 `resolvePlayerMelee` 伤害分别为基础 × 1.08 / 1.15 / 1.25（同暴击/加成条件下）；窗口 3.0s 过期后重置；玩家受击后连击不清零（沿用 v1）；`combo_5` 成就于 5 连解锁、`combo_10` 于 10 连解锁。

### 3.3 机制三：破防 / 处决（Break & Execute）

- **破防状态定义**：敌人处于 `state === 'poisebreak'`（精英/Boss 韧性归零）或 `state === 'stagger'` 且由韧性归零触发（普通敌人韧性归零）时为「破防」。
  - 普通敌人：任何命中削韧使其 `poise <= 0` 时进入破防硬直 `max(hitstun, poiseBreakTime)`（husk 0.90s / acolyte 0.90s），并置破防标记（复用 `stagger` 状态 + 返回 `brokePoise:true`）；破防结束后普通敌人韧性回满。
  - 精英：`poiseBreakTime` 1.25s；Boss：1.35s；转场 `roar` 期间不进入破防（沿用 v1）。
- **破防增伤**：对处于破防状态的敌人，玩家直接伤害（普攻/重击/技能直接命中，不含灼烧跳伤）× **1.35**（`player.execute.breakDamageMul`）。
- **处决**：非 Boss 敌人（普通/精英）处于破防状态且当前 `hp / maxHp <= 0.15` 时，下一次玩家直接命中改为**直接击杀**（处决）：
  - 处决无视防御/暴击，显示为敌人剩余生命等值并标注「处决」；不消耗额外资源；对 Boss 不生效（Boss 仅享受 ×1.35 破防增伤，不可处决）。
  - 处决击杀照常触发余火入账、击杀余烬回复、连击 +1。
- **UI/反馈**：破防瞬间敌人脚下金色碎裂环 + 头顶「破防」飘字（`#fff3c4`，替代/补充 v1 `BREAK`）；破防期间敌人轮廓金色描边/晕眩星；满足处决阈值时敌人头顶显示小型「处决」脉动红金标记；处决命中播放红金大弧光 + 顿帧 140ms + 震屏 0.9 + 慢动作 0.12s + 「处决」大字。
- **配置**：`config.player.execute = { breakDamageMul:1.35, executeHpPct:0.15, executeNonBossOnly:true, executeHitstopMs:140, executeShake:0.9, executeSlowmo:0.12 }`；破防时长沿用 `enemies[id].poiseBreakTime`（husk/acolyte 0.80→**0.90**；sentinel 1.15→1.25；boss 1.2→1.35）。
- **验收**：单测：破防中 `resolvePlayerMelee` 伤害 ×1.35；非 Boss 在破防且 hp ≤15% 时下一次直接命中直接 `killed=true`（无论原始伤害是否足够）；Boss 在破防且 hp ≤15% 时不处决、仍按伤害结算；`roar` 中不进入破防。

### 3.4 机制四：余火余温（Ember Warmth）

- **规则**：玩家受到一次实际伤害（`hit` 或 `guardBroken` 且未死亡，格挡削血也算）后，获得 **2.5 秒**「余火余温」：
  - 持续期间受到的后续伤害 × **0.8**（减伤 20%）；
  - 持续期间玩家下一次直接命中敌人（普攻/重击/技能直接命中，不含灼烧跳伤）伤害 × **1.15**（+15%），命中后消耗该反击加成（减伤部分保留到计时结束）；
  - 不叠加：再次受击刷新剩余时间与反击可用标记；死亡/休息/回祭坛/进入新周目清除；被击瞬间触发的那次伤害不享受余温减伤。
- **配置**：`config.player.emberWarmth = { duration:2.5, damageTakenMul:0.8, counterDamageMul:0.15 }`；玩家状态新增 `warmthTimer`、`warmthCounter`（布尔）。
- **UI/反馈**：触发时角色身上暖橙描边/余烬火星（不遮挡动作）、HUD 出现「余火余温」小图标+倒计时环；飘字「余火余温」（`#ffb347`）；减伤生效时伤害数字偏暗/较小；反击命中时额外金色火花 + 「余温反击」小字。
- **验收**：单测：受击后 2.5s 内第二次受击伤害为 `round(原伤害×0.8)`；2.5s 内下一次命中伤害含 +15% 且消耗；超时后失效；刷新不叠加。

### 3.5 机制五：更温和的死亡惩罚（余火不白丢）

- **余火堆合并**：死亡时掉落携带余火为新余火堆；若地图上已有旧余火堆且本次未使用 `drop_protect`，新堆金额 = `本次携带余火 + 旧堆余火`，位置为新死亡处（**不再让旧堆直接消散**）；若本次携带为 0 则旧堆保留原地不动（不生成新堆，避免“空死清堆”）。
- **更容易回收**：余火堆自动拾取半径 `world.corpseRadius` 26 → **46 px**；靠近自动回收逻辑不变。
- **不扣成长**：死亡不扣等级/淬火/技能/被动/成就/碑文/余火露上限；回祭坛满状态（生命/精力/4 瓶余火露），休息重置普通敌人；`drop_protect` 见 §5。
- **配置**：`config.world.corpseRadius: 46`；余火堆合并规则写入 `Game.handlePlayerDeath`/`returnToCheckpoint`/`ad drop_protect` 回滚逻辑。
- **UI/反馈**：死亡面板显示「余火已留在倒下处（+旧余火共 N）」；回收余火时除 v1 魂吸外新增金色余火环与音效。
- **验收**：单测：先死一次掉 18 余火，再携带 16 余火死亡 → 地图余火堆 = 34（旧 18 + 新 16）；携带 0 死亡 → 旧堆保持 18；`corpseRadius=46` 时距离 40 可自动回收、47 不可；`drop_protect` 不回滚合并（照常返还携带、旧堆保留）。

### 3.6 （可选 P1）机制六：余火庇护易玩开关

- **范围（2026-12-21 最终状态：本期未做）**：工期允许则做，**不阻塞本轮验收**；实际 `f0f87fc` 仅预留 `config.player.asylum` 与存档 `settings.asylum` 字段，**无设置入口/UI 文案/伤害或精力消耗生效逻辑**（BUG-V11-05 判定为 P3 范围说明 Accepted，非缺陷）；默认关闭（标准模式）；入口放设置/暂停面板「余火庇护（更容易）」，本地存档 `settings.asylum`；后续由 owner 决定是否在小版本补做。
- **效果**：开启后玩家受到伤害 ×0.75（-25%）、所有精力消耗（普攻/重击/闪避/技能/格挡）×0.85（向上取整）；不改变敌人血量、不自动弹反、不解锁/跳过任何内容、不影响成就与解锁；开启时 HUD 显示小标记「庇护」。
- **配置**：`config.player.asylum = { enabledByDefault:false, damageTakenMul:0.75, staminaCostMul:0.85 }`。
- **验收**（若实现）：开启后同一攻击伤害为 `round(原伤害×0.75)`，技能精力消耗 `ceil(cost×0.85)`，成就/解锁与标准模式一致。

### 3.7 打击反馈与爽感节奏强化（汇总给美术/研发）

- 普攻三连弧光差异化、暴击星爆、破防/处决、完美闪避青色脉冲、弹反火花与冲击环、击杀余烬爆散+吸取、余火余温暖橙、Boss 转场/击杀慢动作、复活「余火重燃」清屏火环——视觉/音效细节以 `03-art-vfx.md` 为准。
- 节奏目标（沿用并加严）：<1s 命中反馈；5–15s 击杀/破防/处决；20–30s 连击里程碑/弹反/完美闪避/区域横幅/碑文/祭坛；5–10 分钟解锁新技能/新被动/Boss/成就。

---

## 4. 死亡 / 复活 / 难度曲线与「累计第 3 次倒下 → 余火重燃」

### 4.1 死亡流程（保持 v1 主流程顺序）

1. `player.hp <= 0` → 进入死亡动画；**先结算死亡惩罚并存档**：`stats.deaths +1`、`ads.deathsThisJourney +1`（本次旅程累计倒下次数）、携带余火按 §3.5 掉落/合并为余火堆、`souls=0`；立即 `saveProgress`（刷新不可绕过）。
2. 弹出死亡面板（标题「余火已熄」；若 `deathsThisJourney >= 3` 则显示「余火重燃」标识/副标题「第 N 次倒下 · 余火不灭」，按钮升级为「观看激励视频 · 余火重燃」）。
3. 面板按可用性展示广告按钮（受同意、宿主可用、首次启动 60s、冷却、次数约束；见 §5）；**始终展示并可用**的免费按钮「放弃并回祭坛」。
4. 广告成功/失败/取消/不可用/未同意 → 按 §5 结算；无任何广告的玩家点击「放弃并回祭坛」正常回最近祭坛，满状态继续，不丢档、不重置成长。

### 4.2 复活档位（两种）

| 档位 | 触发条件 | 生命 | 精力 | 无敌 | 其他 |
|---|---|---|---|---|---|
| 常规复活（`revive`） | 本次旅程累计倒下次数 `deathsThisJourney` 为 1–2 | `ceil(maxHp × 60%)`（120 血→72；144→87；194→117） | 回满 `maxStamina` | **2.0s** | 原地复活；清除敌方弹幕/落火；Boss 保留当前血量与阶段（AI 停手 1.5s）；已击败小怪不重生、存活敌人重置警戒 1.5s；技能冷却清零；不补药瓶；余火堆回滚为死亡前状态（携带余火返还，旧堆不变） |
| **余火重燃**（`revive` 升级版） | 本次旅程累计倒下次数 `deathsThisJourney >= 3`（第 3 次及以后每次倒下） | **回满 100% `maxHp`**（含被动/淬火加成后的 `maxHp`） | 回满 `maxStamina` | **3.0s** | 原地复活；**清屏**：清除所有敌方弹幕、Boss 落火/红圈判定、敌方持续伤害区域；Boss 保留当前血量与阶段（AI 停手 **2.0s**，清空 `parryPressure`）；已击败小怪不重生、存活敌人重置警戒 2.0s；技能冷却清零；不补药瓶；余火堆回滚；额外播放「余火重燃」清屏火环演出（全屏暖橙冲击环+屏幕闪色+音效） |

- **计数口径**：`ads.deathsThisJourney` 每次死亡 +1；仅在**新旅程**（新游戏 `beginJourney('new')` 或新周目 `startNgPlus`）时归零；休息、回祭坛、广告复活、刷新页面均不重置；持久化到存档（刷新不可绕过）。`stats.deaths` 继续记录累计死亡（埋点/统计用），不作为重燃判定。
- 「第 3 次倒下」= 该旅程第 3 次死亡；`deathsThisJourney=3` 时若成功观看激励视频即触发「余火重燃」，第 4、5 次同样为余火重燃（并受 §5 次数上限约束）。
- 免费路径（放弃并回祭坛）始终不变：回最近祭坛、满状态、保留余火堆、重置 Boss/普通敌人、不消耗任何广告次数；**不因拒绝/无法观看广告而受额外惩罚**。

### 4.3 难度曲线与容错兜底

- 阶段难度与死亡目标见 §1.5；全局容错由 §1 数值 + §3 五项爽感机制 + §4 复活档位共同组成。
- 第 1–2 次倒下：60% 血 + 2s 无敌原地复活（可选广告）；放弃回祭坛可满状态重试。
- 第 3 次起：余火重燃（满血满精 + 3s 无敌 + 清屏），保证“被 NPC 打死仍有继续玩的动力”；同时保留免费回祭坛。
- 死亡不会重置成长、存档、淬火、技能、成就、碑文；Boss 战死亡回祭坛后 Boss 满血重置但保留永久击杀状态（精英已永久击败不重生）。
- 无广告/拒绝同意/广告失败/超出次数/冷却中：仍可回祭坛继续并通关（模拟 Bot/浏览器 declined 路线必须 `victory=true`）。

---

## 5. 广告经济与频控总表（TapTap H5 激励视频）

### 5.1 平台事实与通用规则（所有点位共同遵守）

1. **唯一广告形态**：TapTap H5 宿主激励视频 `window.tap.createRewardedVideoAd({})`（单例、无 adUnitId、无第三方 SDK、无 Banner/插屏/开屏、游戏不新增网络请求、不使用外部链接）。参考《消消星球》已验证接入方式。
2. **发奖唯一条件**：`onClose(res)` 且 `res && res.isEnded === true` 才发奖；`isEnded` 为 false/缺失/提前关闭/无回调/`onError`/加载超时（`loadTimeoutMs: 8000`）均不发奖、不扣次数、不扣资源。
3. **广告时长**：由 TapTap 平台与广告联盟决定；游戏代码与文案**不得写死、不得承诺「10 秒」**。所有对外/游戏内文案统一写「观看激励视频」或「观看视频广告」「完整观看后获得奖励」，不出现「看 10 秒」「固定 10 秒」。
4. **不承诺/不售卖**：不出售或通过广告解锁永久技能、被动、永久数值、成就、淬火等级；所有技能/被动/成就只走游戏内解锁；广告只提供**临时/一次性**复活、余火保留、本周期祝祷。`progression.js` 不读任何广告字段。
5. **用户主动**：仅在死亡面板/祭坛面板由用户主动点击「观看激励视频 · …」按钮触发；不自动播放、不默认聚焦广告按钮、不设倒计时催促、不使用「免费领取」「点击即得」等模糊文案；按钮带「广告/视频」标识与奖励说明。
6. **同意与隐私**：沿用 `ashen_vow_consent_v1`（`granted` / `declined`）；`consent !== 'granted'` 时不初始化广告服务、不展示任何广告入口、不发起任何广告请求；拒绝后可完整游玩；可在隐私面板随时重新开启。同意弹窗/隐私面板/商店说明的最终文案以法务 `04-compliance-ads.md` 为准。
7. **宿主/环境可用性**：商店包只使用真实 `window.tap` 适配；`window.tap` 缺失/不可用/无填充时广告入口隐藏或禁用并说明原因（`noHost`/`ad_unavailable`），不阻断「放弃并回祭坛」「休息/淬火」等核心操作；**商店包不得包含 MockAdService 或开发测试开关**（Mock 仅开发/测试构建）。
8. **首次启动 60s 不展示入口（最终落地：会话计时 + 持久化最严合并口径，`f0f87fc`/lead C1 裁定）**：`ads.firstLaunchDelayMs = 60000`。必须**同时**满足两个门控才展示入口：①**会话门控**——从本次应用启动/首页可交互时刻 `sessionStartedAt`（`ui.startedAt`）起算满 60s（使用与 `AdPolicy` 同一可注入 `now` 时钟）；②**持久化门控**——`save.ads.firstLaunchAt` 距当前 ≥60s（缺失时由 App 首次启动写入 `now`，升级后的首次启动也适用）。任一未满 60s 时**隐藏全部广告入口**（不渲染/不占位/不显示奖励说明/不显示倒计时催促；死亡面板仅保留免费「放弃并回祭坛」，祭坛面板不显示祝祷按钮）；新游戏/新周目不重置 `firstLaunchAt`；刷新页面会话计时重计 60s（持久化项继续生效）；正式包不得提供缩短 60s 的测试开关（E2E 通过注入时钟/QA 句柄修改时间戳验证）。
9. **冷却与持久化**：所有点位共用请求冷却 `ads.cooldownMs = 20000`（20 秒，15–30s 区间取中值）；以发出请求的时间戳 `ads.lastRequestAt` 计；冷却中入口禁用并显示剩余秒数（如「广告冷却中，还剩 MM:SS」）；失败/取消/超时/未完成同样写入 `lastRequestAt` 并进入 20s 冷却（请求已发出），但**不消耗**任何点位次数与资源；`lastRequestAt` 持久化并跨刷新/新周目保留（防刷新绕过）。
10. **失败/取消/无广告降级**：
    - 广告过程中隐藏面板与操作按钮，禁止重复请求；结算幂等（一次请求最多发奖一次）。
    - 完成观看但 `isEnded !== true`：按未完成处理，提示固定文案 `notCompleted`「广告未完成，可回祭坛继续。」，留在死亡面板/祭坛面板，可点免费路径。
    - 加载失败/无填充/超时/宿主异常：提示 `unavailable`「广告当前不可用，可正常回祭坛继续。」不扣次数/资源。
    - 未同意：不展示入口/禁用，提示 `noConsent`「未开启广告，可正常回祭坛继续。」
    - 无宿主（商店环境未注入 `window.tap`）：不展示入口/禁用，提示 `noHost`「当前环境未提供激励视频，可正常游玩。」
    - 防误触：面板/按钮出现后 **450ms** 内广告按钮禁用（`ads.armDelayMs:450`）；不自动聚焦。
11. **持久化字段（`save.ads`，localStorage；最终字段名以 `f0f87fc` 实现为准）**：`lastRequestAt`、`runRevives`、`bossReviveUsed`、`bossRekindledUsed`（PRD 草案曾写 `bossRekindleUsed`，落地字段含 d）、`runDropProtects`、`checkpointBlessingUsed`、`deathsThisJourney`、`firstLaunchAt`、`bossFightId`，兼容旧存档缺失字段按 0 处理；同意状态以独立键 `ashen_vow_consent_v1` 为权威（`save.consent` 镜像）。旧档 v1→v2 迁移并自动补发新技能。

### 5.2 三个点位总表

| 点位 id | 名称/按钮文案（基线，法务可微调措辞） | 展示位置与条件 | 完成奖励（仅 `isEnded===true`） | 每局（perRun） | 每 Boss 战（perBoss） | 每祭坛周期（perCheckpoint） | 其他约束 | 免费替代 |
|---|---|---|---|---|---|---|---|---|
| `revive` | 常规：「观看激励视频 · 原地复活」；第 3 次倒下起：「观看激励视频 · 余火重燃（原地复活）」 | 死亡面板；条件：`consent==='granted'`、宿主可用、会话与持久化首启均满 60s、冷却满足、`runRevives < 5`、若在 Boss 战 `bossReviveUsed < 2`（或重燃额外机会可用，见 5.3） | 常规：`ceil(maxHp×60%)` 生命 + 满精力 + 2.0s 无敌 + 原地复活 + 清敌方弹幕/落火 + Boss 保留血量/阶段（AI 停 1.5s）+ 冷却清零；余火堆回滚为死亡前（携带余火返还，旧堆不变）；不补药瓶。重燃（`deathsThisJourney≥3`）：**满血 + 满精力 + 3.0s 无敌** + 清屏（弹幕/落火/红圈）+ Boss 保留血量/阶段（AI 停 2.0s、清 `parryPressure`）+ 清屏火环演出；其余同常规 | 成功复活 ≤ **5 次** | 常规 ≤ **2 次**；重燃额外机会 ≤ **1 次**（仅 `deathsThisJourney≥3`，且本场已用满 2 次常规复活时可用；每场总复活 ≤3 次） | 不单独限次（`perCheckpoint: 0` 表示不设上限；保证第 3 次倒下在 Boss 战也可触发重燃） | 冷却 20s；失败/取消不扣次数；Boss 再战/回祭坛后 `bossReviveUsed/bossRekindledUsed` 重置；新旅程重置 `runRevives` | 「放弃并回祭坛」始终可用（回祭坛满状态、余火堆保留） |
| `drop_protect` | 「观看激励视频 · 守护余火」 | 死亡面板；**仅当本次携带余火 `carriedSouls > 0`** 时显示；条件：同意、宿主可用、满 60s、冷却满足、`runDropProtects < 2` | 本次携带余火立即全额返还（`progress.souls` 恢复携带值），**不产生新余火堆**（旧余火堆保持原样/不回滚合并）；回到最近祭坛并回满生命/精力/4 瓶余火露；若在 Boss 战则 Boss 重置（满血回场）；普通敌人重置；`stats.adDropProtects+1`；不占 `revive` 次数 | 成功 ≤ **2 次** | 不单独限次（计入每局 2 次） | 不单独限次 | 冷却 20s；与 `revive` 共用冷却；不占用 `revive` 的 `runRevives` | 放弃并回祭坛（余火变成余火堆留在死亡处，可回去拾取） |
| `altar_blessing` | 「观看激励视频 · 焚香祝祷」 | 祭坛交互面板（走到祭坛按交互打开的面板，CP1/CP2/CP3）；条件：同意、宿主可用、已满 60s、冷却满足、`checkpointBlessingUsed === 0`（本祭坛周期未用过） | 获得本祭坛周期临时祝祷 `blessing`：玩家伤害 **+15%**（计入 `tempBonus` 加算项）、受到伤害 **×0.9（-10%）**；持续到**下一次祭坛休息**或**死亡后放弃回祭坛**；进入新周目/新游戏/中途刷新保留状态按存档；不卖永久数值、不回复药瓶、不直接回血；不占 `revive`/`drop_protect` 次数；入账 `stats.adAltarBlessings+1` 与埋点 | 不单独限次（每周期 1 次，靠周期重置约束） | 不适用 | **1 次**（`checkpointBlessingUsed` 仅在**祭坛休息** `restAtCheckpoint` 时清零，新旅程也清零） | 冷却 20s；祝祷不叠加（重复不可点，需等下次休息重置）；广告复活后祝祷保留；放弃回祭坛后增益消失但本周期已用标记保留到下次休息，防刷 | 直接休息/淬火/继续探索（无惩罚） |

### 5.3 频控重置与权威校验顺序

| 计数器 | 初值 | 增加时机 | 清零/重置时机 | 持久化 |
|---|---|---|---|---|
| `ads.lastRequestAt` | 0 | 每次发起广告请求（成功/失败/取消都写） | 永不主动清零（新旅程保留） | 是 |
| `ads.runRevives` | 0 | `revive` 成功发奖一次 +1（含重燃） | 新旅程（新游戏/新周目） | 是 |
| `ads.bossReviveUsed` | 0 | 在 Boss 战内常规 `revive` 成功发奖一次 +1 | 进入/开始新一场 Boss 战（进入雾门触发 `boss_start`）时清零；`restAtCheckpoint` 时清零；新旅程 | 是 |
| `ads.bossRekindledUsed` | 0 | 在 Boss 战内使用「余火重燃」成功发奖一次 +1 | 同上（新 Boss 战/休息/新旅程） | 是 |
| `ads.runDropProtects` | 0 | `drop_protect` 成功发奖一次 +1 | 新旅程 | 是 |
| `ads.checkpointBlessingUsed` | 0 | `altar_blessing` 成功发奖一次 +1 | 仅在 `restAtCheckpoint`（祭坛休息）成功时清零；新旅程 | 是 |
| `ads.deathsThisJourney` | 0 | 每次死亡 +1 | 仅新旅程（新游戏/新周目） | 是 |
| `ads.firstLaunchAt` | 缺失时 App 首次启动写 now | — | 永不主动清零（升级后首次启动适用；新游戏/新周目不重置） | 是 |
| 会话 `startedAt`（`ui.startedAt`） | App 启动/首页可交互时刻 | — | 刷新页面重新计 60s | 否（会话内） |
| `blessing` 增益状态 | 无 | 观看祝祷成功 | 祭坛休息 / 死亡后放弃回祭坛（`give_up`）/ 新旅程；广告复活保留；刷新按存档保留 | 是 |

- **`revive` 权威判定顺序**（任一项不满足即返回对应 reason，并按 UI 展示）：
  1. `consent !== 'granted'` → `no_consent`（入口不展示/禁用）
  2. 宿主/广告服务不可用 → `ad_unavailable` / `no_host`
  3. 会话未满 60s 或持久化 `firstLaunchAt` 未满 60s → `first_launch_gate`（**隐藏入口**，不显示倒计时）
  4. `deathsThisJourney >= 3` 且本场 Boss 战已用 2 次常规复活：允许 1 次重燃（若 `bossRekindledUsed < 1`）；否则走常规校验
  5. `runRevives >= 5` → `run_limit`
  6. `bossActive && bossReviveUsed >= 2`：若 `deathsThisJourney >= 3 && bossRekindledUsed < 1 && rekindle.perBossExtra > 0` 则放行重燃（不占常规 boss 名额，但仍占 `runRevives` 与 `lastRequestAt`）；否则 `boss_limit`
  7. `now - lastRequestAt < 20000` → `cooldown`（显示剩余秒数）
  8. 全部通过 → 允许；请求发出即写 `lastRequestAt`；仅在 `isEnded===true` 时按档位发奖并更新计数。
  - 说明：`runRevives` 统计所有成功的 `revive`（含重燃），每局上限 5；Boss 战常规 2 次 + 重燃 1 次，故 Boss 战最多 3 次成功复活；第 1–2 次为 60% 复活，第 3 次起为余火重燃。
- **`drop_protect` 判定**：同意/宿主/满 60s → `carriedSouls > 0`（否则不展示）→ `runDropProtects < 2` → 冷却 20s；不检查 `bossReviveUsed`/`runRevives`。
- **`altar_blessing` 判定**：同意/宿主/满 60s → 在祭坛面板 → `checkpointBlessingUsed < 1` → 冷却 20s；不检查死亡相关计数。
- 所有 reason 与提示文案映射由 `config.ads.labels` 提供：`notCompleted`「广告未完成，可回祭坛继续。」、`unavailable`「广告当前不可用，可正常回祭坛继续。」、`noConsent`「未开启广告，可正常回祭坛继续。」、`noHost`「当前环境未提供激励视频，可正常游玩。」、`cooldown`「广告冷却中，还剩 {time}」、`runLimit`「本次旅程的复活次数已用尽，可回祭坛继续。」、`bossLimit`「本场 Boss 战的复活次数已用尽，可回祭坛继续。」、`dropLimit`「本次旅程的守护余火次数已用尽。」、`blessingUsed`「本祭坛周期已使用祝祷，休息后可再次祈愿。」；`first_launch_gate` 不展示入口、无文案。

### 5.4 广告配置落地（`src/config.js` → `config.ads`）

```js
ads: {
  placements: {
    revive: {
      id:'revive', label:'观看激励视频 · 原地复活', short:'原地复活', rekindleLabel:'观看激励视频 · 余火重燃',
      desc:'完整观看激励视频后，恢复 60% 生命并回满精力，原地复活并获得 2 秒无敌、清除敌方弹幕；Boss 保留当前血量与阶段。',
      rekindleDesc:'余火重燃：完整观看激励视频后，回满生命与精力，原地复活并获得 3 秒无敌，清除敌方弹幕与落火；Boss 保留当前血量与阶段。'
    },
    drop_protect: { id:'drop_protect', label:'观看激励视频 · 守护余火', short:'守护余火', desc:'完整观看激励视频后，本次携带的余火全额返还且不产生余火堆，并回到最近的余火祭坛。' },
    altar_blessing: { id:'altar_blessing', label:'观看激励视频 · 焚香祝祷', short:'焚香祝祷', desc:'完整观看激励视频后，获得本祭坛周期的临时祝祷：伤害 +15%、受到伤害 -10%，持续到下次休息或回祭坛。' }
  },
  supportedPlacements: ['revive','drop_protect','altar_blessing'],
  provider: 'auto',                 // 商店包只允许真实 TapTap 宿主适配；Mock 仅 dev/test 显式开启
  cooldownMs: 20000,
  firstLaunchDelayMs: 60000,
  loadTimeoutMs: 8000,
  armDelayMs: 450,
  limits: { perRun: 5, perBoss: 2, perCheckpoint: 0, perRunDropProtect: 2, perCycleBlessing: 1 },
  revive: { hpRatio: 0.6, invulnMs: 2000, clearHazards: true, bossIdleMs: 1500 },
  rekindle: { afterDeaths: 3, hpRatio: 1.0, staminaRatio: 1.0, invulnMs: 3000, clearHazards: true, bossIdleMs: 2000, perBossExtra: 1 },
  altarBlessing: { damageMul: 0.15, damageTakenMul: 0.9, duration: 'checkpointCycle' },
  labels: { notCompleted:'广告未完成，可回祭坛继续。', unavailable:'广告当前不可用，可正常回祭坛继续。', noConsent:'未开启广告，可正常回祭坛继续。', noHost:'当前环境未提供激励视频，可正常游玩。', cooldown:'广告冷却中，还剩 {time}' },
  mockDurationMs: 3000                // 仅开发/测试 Mock 使用，商店包不得包含
}
```

- `AdPolicy` 构造函数默认值必须同步：`cooldownMs` 默认 20000；`limits.perRun=5`、`perBoss=2`、`perCheckpoint=0`（0=不限）；新增 `perRunDropProtect=2`、`perCycleBlessing=1`；`canRequest(placement, adState, ctx)` 按 §5.3 判定，`ctx` 需支持 `{ now, bossActive, carriedSouls, consent, hostAvailable, sessionUptimeMs, sessionStartedAt, deathsThisJourney, atAltarPanel, blessingActive }`，`adState` 需含 `firstLaunchAt`（`f0f87fc` 已实现为 `AdPolicy` 读取 `cfg` 与 `adState.firstLaunchAt` + `ctx.sessionUptimeMs`）。
- **落盘核对（`f0f87fc`，与 `06-implementation.md` §6.8 一致）**：`config.ads` 实装 `cooldownMs=20000`、`firstLaunchDelayMs=60000`、`loadTimeoutMs=8000`、`closeSafetyMs=120000`、`armDelayMs=450`、`limits={perRun:5,perBoss:2,perCheckpoint:0,perRunDropProtect:2,perCycleBlessing:1}`、`revive={hpRatio:0.6,invulnMs:2000,bossIdleMs:1500}`、`rekindle={afterDeaths:3,hpRatio:1,staminaRatio:1,invulnMs:3000,bossIdleMs:2000,perBossExtra:1}`、`altarBlessing={damageMul:0.15,damageTakenMul:0.9}`；`revive.rekindleLabel` 实际文案为「观看激励视频 · 余火重燃（原地复活）」；`labels` 另有 `declinedNote`「已选择不启用广告：广告入口已隐藏，核心玩法不受影响；可随时在「隐私与广告」中重新选择。」；`save.ads` 实际字段为 `bossRekindledUsed`、`firstLaunchAt`、`bossFightId` 等（详见 §5.1 第 11 条）。
- `revive-fsm.js` / `Game` 死亡与祭坛流程：发奖前先确认 `isEnded===true` 与幂等锁；重燃时调用统一 `clearEnemyHazards()`（清 `enemy.projectiles`、Boss `ember_rain` 落点队列与红圈判定、延迟伤害队列）并设置 `player.reviveInvuln = 3.0 / 2.0`、`player.hp = maxHp 或 ceil(maxHp*0.6)`、`player.stamina = maxStamina`；`boss.ai` 调用停手（`forceIdle`/等价）1.5s/2.0s 且保留 `phase` 与 `hp`。
- TapTap 适配器（给研发）：`TapTapAdService` 按 `window.tap` 检测；调用 `window.tap.createRewardedVideoAd({})`（单例复用，不传 adUnitId）；绑定 `onClose(onCloseCb)`、`onError(onErrorCb)`（`onError` 可能返回或抛出，需 try/catch 与去重结算）；`ad.show()` 前如 `ad.load()` 可用则按平台推荐流程；`onClose` 回调 `res && res.isEnded === true` 才 `onSuccess`，否则 `onCancel`/`onFail`；8s 加载超时按 `TIMEOUT` 失败；同一会话/请求只结算一次；`createAdService` 在 `provider==='auto'` 时：有 `window.tap` → TapTap 适配器；无宿主 → 返回不可用服务（**严禁自动回退 Mock**）；仅当显式测试/开发模式才允许 `MockAdService`。
- 广告进行中状态（`adBusy`）：隐藏死亡/祭坛面板按钮，忽略重复点击，`onClose`/`onError` 后按结果恢复面板或继续流程。
- 埋点（本地，`ashen_vow_analytics_v1`）：保留 v1 事件并新增 `rekindle_success`、`altar_blessing_success`，`ad_offer_show` 的 `reason` 增加 `first_launch_gate`/`no_host`/`blessing_used`/`drop_limit`，`player_death` 带 `deathsThisJourney`；`revive_success` 带 `rekindle:true/false`。不改数据收集范围（仅本地 localStorage，无新增网络请求/个人信息）。

---

## 6. v1 成就 / 被动 / 锁定逻辑同步调整与验收标准

### 6.1 v1 成就、被动与成长同步调整清单

| 项目 | v1 现状 | v1.1 调整 | 需同步的文件/测试 |
|---|---|---|---|
| 技能数量 | 4（`ember_slash`/`shadow_raid`/`skyfall`/`finale`） | **6**（`skillOrder` 插入 `flame_whirl`、`fire_lance`；`slot` 0–5） | `config.skills/skillOrder`、`player.js` 技能分支、`ui.js` 技能按钮渲染（6 键）、`tests/unit/combat.test.js`、`tests/e2e/playthrough.js`、`tests/qa/sim-playthrough.js`、`tests/qa/bot-core.js`（需会用新技能） |
| 成就数量 | 9 | **10**：新增 `combo_5`「五连烈焰」`{metric:'maxCombo', target:5, icon:'焰', desc:'单次连击达到 5'}`，作为 `fire_lance` 解锁依据 | `config.achievements`、`save-progression.test.js` 成就计数/列表断言、余火殿堂 UI（10 成就）、`milestoneSteps`（可选补 `combo_5` 步骤） |
| `first_blood` | 仅成就徽章 | 保持 `metric:'kills', target:1`；同时成为 `flame_whirl` 解锁依据（可在描述或技能解锁 text 说明） | `config.achievements`、解锁链单测 |
| `combo_10` | 解锁 `skyfall` | 不变（仍 `maxCombo>=10`） | 回归 |
| `elite_sentinel` / `boss_slayer` / `parry_3` | 解锁 `shadow_raid` / `finale`+`ember_heart` / `read_eye` | 条件与奖励不变；`skyfall`/`finale` 数值更新 | 回归 |
| `ember_heart` 被动 | `maxHp +20`、`damageMul +0.10` | `maxHp +24`（120→144）、`damageMul +0.10` 不变 | `config.passives`、`combat.test.js`/`save-progression.test.js` 中 120/144 断言 |
| `counter_ember` 被动 | 弹反回复 10 精力 + 6 生命 | 弹反回复 **10 精力 + 8 生命** | `config.passives`、相关单测 |
| `read_eye` 被动 | 弹反窗口 +25%（0.16→0.20s）、完美闪避额外返还 8 精力（6→14） | 弹反窗口 +25%（**0.20→0.25s**，`parryWindowMul:0.25` 不变）、完美闪避额外返还 **6** 精力（基础 8 + 6 = **14**，总量与 v1 相同） | `config.passives`、combat 单测（窗口 0.25、返还 14） |
| `bossChallenge`/`counter_ember` 解锁条件 | 单场 Boss 战弹反 2 次 | 不变（广告复活后同场累计保留；回祭坛重进从 0 开始） | `progression.js` 不变 |
| 淬火 | 每级 +8 血/+4% 伤害 | 每级 **+10 血/+5% 伤害**，费用/等级/成就不变 | `config.upgrade`、`progression` 单测 |
| 解锁判定逻辑 | `conditionMet` 支持 `initial/elite/boss/achievement/challenge` | **无需新增 type**；新技能走 `achievement`（`first_blood`、`combo_5`）；`refreshUnlocks` 先结算成就再结算技能（已有顺序，保持） | `progression.js` 基本不改；`tests/unit/save-progression.test.js` 增加 6 技能/10 成就/新解锁链断言 |
| 锁定/未解锁文案 | 4 技能 | 6 技能：未解锁按钮显示锁态与条件（`unlock.short`：`初次熄灭`/`五连烈焰`/`击败灰铠哨兵`/`十连余火`/`击败无冠者`）；触屏不显示键帽 | `ui.js`、`input.js`（键位从 config 推导，新增 `Digit1/Digit2`） |
| 广告解锁审计 | 无广告分支 | 保持无分支；新增单测：把 `ads` 计数/`lastRequestAt`/`consent` 设为任意值，`refreshUnlocks` 结果只取决于游戏内进度 | `save-progression.test.js` / `ads.test.js` |
| 旧存档 | `saveKey` v1 | 保持 `ashen_vow_save_v1`；`normalizeSave` 补齐新增 `ads` 字段默认 0、`settings.asylum` 默认 false；旧存档 `unlockedSkills` 保留，`refreshUnlocks` 自动补发 `flame_whirl`/`fire_lance`（若 `first_blood`/`maxCombo>=5` 已达成） | `save-progression.test.js`、`storage.js`（研发） |
| `config.version` | 1 | **已实施为 2**（仅配置标识）；`saveKey` 保持 `ashen_vow_save_v1`；旧档 v1→v2 迁移自动补发新技能 | `config.js`、`storage.js` |
| 受击无敌 `hurtInvuln` 0.60s | 仅在 config/倒计时，未在受击入口生效（BUG-V11-01） | **已在 `f0f87fc` 修复并生效**：受击入口检查 `hurtInvuln`，窗口内后续攻击 `invulnerable`/0 伤害/不刷新余温/不重置硬直/不击退；按游戏时间倒计时（hitstop 冻结期间不扣减）；格挡削血/弹反/闪避不设置；QA 回归通过（BUG-V11-01 Closed） | `player.js`、`combat.test.js`、`ad-flows.js` |
| 首启 60s 门控 | PRD 初稿仅按会话计时 | **最终采用会话 + 持久化最严合并口径**：`sessionStartedAt` 满 60s 且 `ads.firstLaunchAt` 满 60s 才展示入口；无宿主/未同意/首启未满时隐藏入口；新游戏/新周目不重置 `firstLaunchAt`；刷新重计会话 60s | `ads.js`、`ui.js`、`storage.js`、`ad-flows.js` |
| 可选 P1「余火庇护」 | PRD 标为可选不阻塞 | **本期未实现**：仅预留 `config.player.asylum` / 存档 `settings.asylum` 字段，无 UI/效果/文案（BUG-V11-05 Accepted，P3 范围说明，非缺陷）；后续由 owner 决定是否补做 | `config.js`、`storage.js` |
| `tutorial`/`credits` 文案 | 键鼠 4 技能、Mock 广告说明 | 更新：普攻/重击/闪避/格挡/饮药/6 技能；触屏教学用触屏说法（`matchMedia('(pointer: coarse)')` 或触控事件分流，文案交 UED/法务）；credits 删除/改写「Mock 测试广告」表述，改为 TapTap 平台激励视频口径（商店包不得出现 Mock/本地测试字样） | `config.tutorial/credits`、`ui.js`、`index.html` |
| 广告规则默认值 | 180000ms；1/1/2；2 点位 | 20000ms；perRun 5/perBoss 2/perCheckpoint 0（不限）；3 点位；`firstLaunchDelayMs 60000`；`rekindle.afterDeaths 3` | `config.ads`、`ads.js`、`revive-fsm.js`、`tests/unit/ads.test.js`（大量旧断言需更新）、`tests/e2e/ad-flows.js`、`tests/qa/qa-ad-policy.js` |
| 余火堆 | 旧堆被新堆替换；拾取半径 26 | 旧堆与新堆合并；携带 0 不覆盖旧堆；`corpseRadius 46` | `game.js`、`config.world.corpseRadius`、`tests/unit/combat.test.js`、`ads.test.js` |
| 余烬回复/连击/破防/余温 | 无 | 按 §3 实现；`handleEnemyKilled`、`resolvePlayerMelee`、`takeHit`、`receiveAttack` | 新增单测（§6.2） |

### 6.2 可测验收标准（数值 / 流程 / 文案口径）

**A. 数值配置断言（单测可逐项复核）**
1. `config.player`：`maxHp=120`、`maxStamina=110`、`staminaRegen=28`、`staminaRegenDelay=0.45`、`speed=104`、`flasks=4`、`flaskHeal=50`、`flaskUseTime=0.45`、`flaskMoveFactor=0.55`、`hurtInvuln=0.6`、`hitstun=0.2`、`knockback=13`、`parryWindow=0.2`、`blockDamageMul=0.15`、`blockStaminaMul=0.75`、`guardBreakStun=0.5`、`reviveInvuln=2.0`、`attackBuffer=0.25`；`crit={chance:0.18,multiplier:1.65}`；`dodge.cost=14/speed=244/duration=0.3/iframeEnd=0.24/cooldown=0.08/perfectRefund=8/perfectBuff=0.35/perfectBuffDuration=1.8`；`combo.window=3.0` 且 3/5/10 档 `damageMul=0.08/0.15/0.25`；`onKill`/`execute`/`emberWarmth` 字段存在且值如 §3。
2. `config.attacks`：`light1.damage=15, stamina=8`；`light2.damage=18, stamina=8`；`light3.damage=26, stamina=11`；`heavy.damage=40, stamina=18, startup=0.34, recovery=0.40, poise=32`。
3. `config.upgrade`：`hpPerLevel=10`、`damagePerLevel=0.05`，`maxLevel=5`、`baseCost=80`、`costStep=50`。
4. `config.enemies`：husk `maxHp=34, poise=18, slash.damage=9, slash.windup=0.56, slash.recovery=0.62, slash.range=44, cooldown=0.75–1.15, poiseBreakTime=0.90`；acolyte `maxHp=24, firebolt.damage=8, windup=0.72, recovery=0.56, projectile.speed=132, cooldown=1.70–2.30`；sentinel `maxHp=160, poise=38, poiseRegen=10, sweep.damage=15, sweep.windup=0.74, lunge.damage=17, lunge.windup=0.68, cooldown=0.85–1.30, poiseBreakTime=1.25, enrage={thresholdPct:0.5,speedMul:1.10,cooldownMul:0.85,damageMul:1.05}`；boss `maxHp=330, poise=60, poiseRegen=7, poiseBreakTime=1.35, phase2Threshold=0.5, phase2DamageMul=1.08`；Boss 五招伤害/前摇/后摇/AI 冷却/半径与 §1.4.2 完全一致（同时断言 `config.enemies.boss.attacks` 与 `boss-ai.js` 默认表一致，避免两处漂移）。
5. `config.skills` + `skillOrder`：长度 6、顺序 `['ember_slash','flame_whirl','fire_lance','shadow_raid','skyfall','finale']`、`slot` 0–5、`key` 为 `Q/1/2/E/R/F`；逐项断言 §2.1 的伤害/范围/冷却/精力/无敌/解锁字段；`flame_whirl.unlock={type:'achievement',id:'first_blood'}`、`fire_lance.unlock={type:'achievement',id:'combo_5'}`。
6. `config.achievements`：长度 10，含 `combo_5` `{metric:'maxCombo',target:5}`；`config.passives`：`ember_heart.effects.maxHp=24`、`counter_ember.effects.parryHeal=8`、`read_eye.effects.perfectDodgeRefund=6`、`parryWindowMul=0.25`。
7. `config.ads`：`supportedPlacements` 长度 3、`cooldownMs=20000`、`firstLaunchDelayMs=60000`、`loadTimeoutMs=8000`、`armDelayMs=450`、`limits={perRun:5,perBoss:2,perCheckpoint:0,perRunDropProtect:2,perCycleBlessing:1}`、`revive={hpRatio:0.6,invulnMs:2000}`、`rekindle={afterDeaths:3,hpRatio:1,staminaRatio:1,invulnMs:3000,perBossExtra:1}`、`altarBlessing={damageMul:0.15,damageTakenMul:0.9}`。
8. `config.world.corpseRadius=46`；`newGamePlus.bossHpMul=0.2`/`enemyDamageMul=0.15` 不变；NG+1 Boss `maxHp=396`。

**B. 解锁与成长流程**
1. 首杀任一敌人（`kills=1`）→ `first_blood` + `flame_whirl` 在同一轮 `refreshUnlocks` 解锁；`ember_slash` 始终在 `unlockedSkills`。
2. 单次连击达 5 → `combo_5` + `fire_lance` 解锁；达 10 → `combo_10` + `skyfall` 解锁；`flame_whirl` 2 段、`fire_lance` 命中均能叠加连击（每段每目标 +1）。
3. 击败精英 → `shadow_raid`；Boss 首杀 → `finale` + `ember_heart` + `boss_slayer`；`finale` 首周目 Boss 前拒绝释放；`read_eye`/`counter_ember` 条件与数值按 §6.1。
4. 广告计数/同意状态任意取值不影响任何解锁（`ads.runRevives=99` 等仍不解锁）；未解锁技能/被动无法通过广告或存档字段绕过。
5. 旧存档迁移：v1 存档（4 技能、9 成就、`first_blood=true`、`maxCombo=6`）加载后自动获得 `flame_whirl` + `fire_lance`；`maxCombo=2` 仅获 `flame_whirl`；`stats`/淬火/成就/碑文保留。

**C. 战斗与爽感机制**
1. 伤害公式：同敌人/无暴击条件下，连击 0/3/5/10 时伤害比分别为 `1 : 1.08 : 1.15 : 1.25`；破防目标额外 ×1.35；余温反击 +15%；祝祷 +15%；各加算项（反击 0.50/完美闪避 0.35/余温 0.15/祝祷 0.15）先加算再与连击、破防、暴击乘算；数值四舍五入与现有 `Math.max(1, Math.round(...))` 一致。
2. 击杀回复：击杀 husk 后 `hp` 增加 `ceil(maxHp*0.05)`（120 血=6）、精力 +8（不超过上限）；sentinel 12%/+15；Boss 20%/+25；灼烧击杀也触发；满血时不溢出。
3. 破防/处决：husk 被削韧至 0 进入 0.90s 破防并提示「破防」；破防期伤害 ×1.35；husk hp 降至 `≤ ceil(34×0.15)=6` 且处于破防时下一次直接命中直接处决击杀；Boss 处于破防且 hp≤15% 不会被处决；`roar` 中不进入破防。
4. 余火余温：受击后 2.5s 内再次受击伤害 ×0.8；下一次直接命中 +15% 并消耗；刷新不叠加；触发受击当次不吃减伤。
5. 闪避/弹反/格挡：标准闪避无敌 0.02–0.24s、消耗 14；标准弹反窗口 0.20s、`read_eye` 后 0.25s；完美闪避返还 8（`read_eye` 后 14）并 +35%（1.8s）；格挡削血 15%、破防硬直 0.50s。
6. Boss 二阶段：HP ≤50% 后下一次可决策进入 `roar`（1.15s 不可打断、不进入破防）；转场后伤害 ×1.08、移速 ×1.18、冷却 ×0.86、出招间等待 0.55–0.80s；`finale` 首周目 Boss 前不可用。
7. `node tests/qa/sim-playthrough.js`（**2026-12-21 Wave3 勘误，修复 BUG-V11-04 文档口径**）：硬性验收为 `victory=true`、`deaths` 0–2（读 RESULT JSON 的 `stats.deaths`；实测 `deaths=0`）、`skills` 含全部 6 个、`adRevives=0`、Boss `phase=2`（二阶段不可跳过）、无广告事件；**`kills` 不作为硬性验收数**——配置固定 8 个（7 普通/精英 + 1 Boss），`stats.kills` 含休息重置后重复击杀，实测 `sim=9`、浏览器双端 `=11` 均正常（详见 §1.5 口径说明）。若 >2 次死亡按 §1.5 调参后回归（接受调参迭代，不接受放宽验收为 >2）。
8. 受击无敌 0.60s（**BUG-V11-01 修复回归**）：首次受击后 `hurtInvuln=0.60`；窗口内紧接第二击返回 `outcome='invulnerable'`、0 伤害、不刷新余温/不重置硬直/不击退；按游戏时间 0.60s 边界（0.583s 仍无敌、0.617s 恢复命中）；格挡削血/弹反/闪避不设置该无敌；`f0f87fc` 已生效，QA 独立探针与 `ad-flows.js` 浏览器路径回归通过。

**D. 广告流程（单元 + 浏览器 E2E，使用 fake `window.tap`，无需真机）**
1. **适配器**：存在 `window.tap.createRewardedVideoAd` 时调用（单例、无 adUnitId、无额外网络请求）；`onClose({isEnded:true})` 才发奖；`isEnded:false`/缺失/提前关闭/`onError`/8s 超时均不发奖、不扣次数/资源、固定提示 `notCompleted`（或 `unavailable`），可回祭坛；重复点击/重复回调只结算一次；广告进行中不重复 show。
2. **宿主缺失与同意**：`window.tap` 缺失时三入口均不展示/禁用，不发请求，`noHost` 说明，无广告可通关；`consent='declined'` 时同（`noConsent`），重新同意后可用；`provider==='auto'` 无宿主**不回退 Mock**；商店包 `release/taptap-v1.1/` 中搜索不到 `MockAdService`/`本地测试广告`/测试开关泄漏（`store-smoke.js` 覆盖）。
3. **首次 60s（会话 + 持久化最严合并口径）**：以可注入时钟/QA 句柄验证：①`sessionUptime=59999ms` 时三入口不展示（即使 `firstLaunchAt` 已满、冷却/次数都满足）；②`sessionUptime≥60000ms` 但 `now - firstLaunchAt < 60000ms` 时仍不展示；③两者均满 60001ms 后按其余规则出现；④新游戏/新周目不重置 `firstLaunchAt`，刷新页面会话重计 60s；⑤正式包无缩短 60s 的测试开关。
4. **冷却 20s**：发出请求后 `now+19999ms` 被 `cooldown` 拦截且显示剩余秒数，`now+20000ms` 放行；成功/失败/取消均写 `lastRequestAt`；失败不扣次数/资源；`lastRequestAt` 刷新/新周目保留。
5. **`revive`**：第 1、2 次倒下成功观看 → `hp=ceil(maxHp*0.6)`、满精力、`invuln=2.0s`、原地、清弹幕/落火、Boss 保留血量阶段（AI 停 1.5s）、余火堆回滚、冷却清零、不补药瓶、`runRevives+1`；Boss 战 `bossReviveUsed+1`。
6. **第 3 次倒下余火重燃**：`deathsThisJourney=3`（含在 Boss 战中第 3 次倒下）时面板显示「余火重燃」，成功观看 → `hp=maxHp`、`stamina=maxStamina`、`invuln=3.0s`、弹幕/落火/红圈判定全部清空、Boss 保留血量与阶段（AI 停 2.0s、`parryPressure` 0）、余火堆回滚、冷却清零、不补药瓶、`runRevives+1`；E2E 断言无残留 `projectiles`/延迟落火；第 4、5 次仍为重燃档；第 6 次被 `run_limit` 拦截；免费回祭坛路径始终可用。
7. **Boss 次数与重燃额外机会**：同一场 Boss 战常规复活 2 次后，若 `deathsThisJourney>=3` 且重燃未用，可再用 1 次重燃（总 3 次）；否则返回 `boss_limit`；进入新 Boss 战/祭坛休息后 `bossReviveUsed/bossRekindledUsed` 清零（字段名以 `f0f87fc` 为准）。
8. **每局 5 次**：`runRevives=5` 后 `revive` 返回 `run_limit`；新旅程（新游戏/新周目）清零；守护余火成功不占 `runRevives`。
9. **`drop_protect`**：仅携带余火 >0 显示；奖励=携带余火全额返还、不产生新堆（旧堆保留）、回最近祭坛满状态、Boss/普通敌人重置；每局 ≤2；不占 `runRevives`；`carriedSouls=0` 时入口不显示；失败/取消不扣次数。
10. **`altar_blessing`**：仅祭坛面板、满 60s、本周期未用、冷却满足时显示；成功 → 伤害 +15%、受伤 ×0.9，持续到下次休息或放弃回祭坛；广告复活后保留；每祭坛周期 ≤1（仅 `restAtCheckpoint` 后重置）；不占 `revive`/`drop_protect` 次数；失败/取消不扣次数；不改变永久数值/淬火/解锁。
11. **死亡惩罚无广告路径**：不观看广告、拒绝同意、无宿主、广告失败、超次数、冷却中任一情况，玩家均可「放弃并回祭坛」并最终 `victory=true`；死亡不掉档/不重置成长；旧堆合并与 `corpseRadius=46` 生效。
12. **防误触与合规**：死亡面板出现后 450ms 内广告按钮 disabled；不自动聚焦；不自动播放；E2E 检查广告按钮不遮挡免费「放弃并回祭坛」；无倒计时催促。
13. **文案口径检查**（对 `index.html`、`src/ui/ui.js`、`src/config.js`、`release/taptap-v1.1/`、商店说明）：不出现「10 秒」「10s」「固定 10 秒」「免费领取」「点击即得」；广告按钮含「观看激励视频」或「观看视频广告」及奖励说明；失败文案与 `config.ads.labels` 完全一致；商店包无「本地测试」「Mock」「占位」广告字样。

**E. 验收命令口径（从 `games/ashen-vow/` 执行）**

```bash
cd games/ashen-vow
node --test tests/unit/*.test.js          # 全部单测通过（含 §6.2 A/B/C 新增断言；v1 旧断言按 §6.1 更新）
node tests/qa/sim-playthrough.js           # 无广告模拟通关：victory=true，deaths 0–2，6 技能全解锁，adRevives=0，Boss phase=2
node tests/e2e/playthrough.js 1280 720 0 granted    # 桌面无广告路线通关（6 技能；广告事件 0）
node tests/e2e/playthrough.js 844 390 0 declined    # 移动 declined 路线通关（0 广告事件；6 技能）
node tests/e2e/ad-flows.js all             # fake window.tap 三入口 + 60s + 20s + 重燃 + 失败/取消/无宿主 + 防误触
node tests/e2e/perf-mobile.js              # 844×390 dpr2 与基线对比不劣化（headless 口径如实记录）
node tests/qa/qa-ad-policy.js              # 广告策略矩阵（三入口/频控/重置）
node scripts/build-store-package.js && node tests/e2e/store-smoke.js  # 候选包：无 Mock、无测试开关；window.tap 缺失时入口隐藏/降级
```

> 说明：以上命令为最终验收口径；PM 本轮只修订文档，不重跑测试/构建。已落盘的实施与 QA 记录（`06-implementation.md` §6.8、`07-qa-report.md`、`f0f87fc`/`7ad8637`）为：unit **188/188**、`sim-playthrough` `victory=true/deaths=0/kills=9/6 技能/adRevives=0/Boss phase=2/simTime=26.1s`、`playthrough` 桌面 1280×720 granted 与移动 844×390 dpr2 declined 均 `verdict=true/skills6=true/noAdEvents=true/deathsOk=true/kills=11`（数值口径见 §1.5；headless 结果非真人体验）、`ad-flows.js all` **69/69**、`perf-mobile` 29/29（六场景 avg 60.2–60.5）、`store-v11-smoke` 27/27、`layout-audit` 24/24；旧 v1 脚本（`run-e2e.js`/`qa-ad-policy.js`）未迁移属 BUG-V11-03 测试债；候选包 `release/taptap-v1.1/`（21 文件、zip 185,473 B、SHA-256 `958258934d7c425ec8f2cf6885c58b90747dbf55ddc63239632106395176eb3a`，重建核对一致，旧 `release/taptap-store/` 未被覆盖）。上述为文档核对记录，不替代 lead/QA 最终复核；外部/真机项仍未验证（§7.4）。

**F. 文案口径（配置与 UI 基线，法务 `04-compliance-ads.md` 可收紧措辞）**
- 死亡面板：标题「余火已熄」；重燃态显示「余火重燃」标识/副标题；常规按钮「观看激励视频 · 原地复活」；重燃按钮「观看激励视频 · 余火重燃」；守护按钮「观看激励视频 · 守护余火」；免费按钮「放弃并回祭坛」。
- 祭坛面板：按钮「观看激励视频 · 焚香祝祷」+ 说明（伤害 +15%、减伤 10%、持续到下次休息或回祭坛）；休息/淬火/新周目不变。
- 失败/不可用提示：严格使用 §5.4 `labels`（`notCompleted`/`unavailable`/`noConsent`/`noHost`/`cooldown` 等）；不写「10 秒」；不写「看广告免费复活」等模糊表述。
- 同意/隐私/商店版/credits 文案以法务文档为准；商店包不得出现「本地测试占位」「Mock」「未接入真实广告」等开发期表述；credits 改为真实平台激励视频口径。

---

## 7. 版本范围 / 不做项 / 风险与未决项

### 7.1 v1.1 必做范围（P0）

1. 6 主动技能（新增 `flame_whirl`、`fire_lance` 及完整解锁链）与数值/特效强化。
2. 玩家/普攻/淬火/敌人/精英/Boss 数值调整（§1），目标无广告通关 0–2 次死亡、30–45 分钟。
3. 爽感机制 5 项：击杀余烬回复、连击增伤、破防/处决、余火余温、温和死亡惩罚（余火堆合并+拾取半径）。
4. 死亡/复活两档 + 累计第 3 次倒下「余火重燃」规则（§4）。
5. 广告 3 点位（`revive`/`drop_protect`/`altar_blessing`）+ 频控/冷却/60s 首启门控/降级/持久化/埋点 + 真实 TapTap 宿主适配器（§5）。
6. 手游摇杆与键位（UED `02-ued-mobile-controls.md`）、6 技能/普攻区分与 VFX（美术 `03-art-vfx.md`）、合规与文案（法务 `04-compliance-ads.md`）、运营与平台清单（运营 `05-ops-ads-plan.md`）。
7. 测试与候选包：单测、模拟通关、桌面/移动 E2E、fake `window.tap` 广告 E2E、性能、`release/taptap-v1.1/` 候选包（不动 `release/taptap-store/`）。

### 7.2 明确不做（Out of Scope）

- 不新增区域/敌人/Boss/新周目词条/排行榜/后端/账号/云存档/联机；不改《消消星球》与 `release/taptap-store/` 归档。
- 不做 Banner/插屏/开屏/强制广告/自动播放/广告倒计时催促；不做第三方广告 SDK、外链、个人信息收集、付费/内购/去广告购买。
- 不卖永久数值/技能/被动；不出售或广告解锁成就/技能/淬火；不做技能试玩 30 秒/每日挑战券等辅助点位（留待后续评审）。
- 不做实物奖品、现金红包、抽奖/随机奖励、网赚；不改已发布商店/社区内容。
- 不修改已提审的商店包 908896 与隐私声明（平台侧更新需 owner 授权，本轮只列清单）。
- 不要求真机验收/真实广告填充验证（本轮以单测 + 模拟/浏览器 E2E + fake `window.tap` 为验收口径；真机与平台开通列入上线前门禁）。
- 「余火庇护」为 P1 可选，不阻塞本轮验收。

### 7.3 风险与缓解

| # | 风险 | 概率 | 影响 | 缓解/验证 |
|---|---|---|---|---|
| 1 | 真实 TapTap 宿主激励视频无法在本环境验证（`window.tap` 实际行为、`onClose` 字段、`onError` 形态、填充率、时长） | 高 | 高 | 适配器参考《消消星球》已上线实现；仅 `isEnded===true` 发奖；8s 超时与幂等结算；无宿主降级不回退 Mock；平台开通与真机联调列为上线前硬门禁（owner 授权后执行），本轮不宣称已真机验证 |
| 2 | 数值改动多，可能导致 Boss 过弱变木桩或局部过强 | 中 | 中 | 所有数值集中 `config.js`；单测断言与模拟 Bot（deaths 0–2、Boss 必进 P2、时长监控）双回归；预留调参项（Boss 血量 330→300、落火间隔、`hurtInvuln`）；不做真人承诺 |
| 3 | 现有 v1 单测/E2E 大量硬编码旧值（4 技能/9 成就/180s/1-1-2 次数/旧血量）导致回归面大 | 高 | 中 | §6.1 给出逐项同步清单；研发与 QA 按命令全套重跑；旧断言按语义更新而不是删除覆盖面 |
| 4 | 第 3 次重燃与 Boss 2 次上限的边界（同一场 Boss 第 3 次倒下）易实现出错 | 中 | 中 | 显式 `deathsThisJourney`/`bossReviveUsed`/`bossRekindledUsed` 三计数与「常规 2 次 + 重燃额外 1 次」规则；单测 + E2E 覆盖第 1/2/3/4/5/6 次倒下与 Boss/非 Boss 两路 |
| 5 | 60s 首启门控导致广告 E2E 与短会话变现受影响 | 中 | 低–中 | 可注入时钟/QA 句柄测试；采用会话 + 持久化 `firstLaunchAt` 最严合并口径，门控期间隐藏入口且不阻断；上线后观察展示/成功率（本地埋点，非线上承诺） |
| 6 | 6 技能在 844×390 小屏拥挤、触控目标/不遮挡视野冲突 | 中 | 中 | 由 UED `02-ued-mobile-controls.md` 给出坐标与重叠论证；触目标 ≥44–48px；QA 布局审计复核；本 PRD 只固定顺序与逻辑 |
| 7 | 文字/广告合规（出现「10 秒」承诺、诱导、未标注广告、商店包含 Mock） | 中 | 高 | 文案基线 §5.4 + 法务最终文本；E2E 文案扫描 + 商店包 smoke；上线前法务复核与平台隐私声明更新（owner 授权） |
| 8 | 旧存档兼容/新技能补发遗漏 | 低–中 | 中 | `normalizeSave` 默认字段与 `refreshUnlocks` 补发测试；`saveKey` 不变 |
| 9 | 性能：新技能/新粒子导致低端设备掉帧 | 中 | 中 | 美术给出粒子上限/池化；`perf-mobile.js` 对比基线；降级策略（粒子上限/关闭部分特效） |
| 10 | 选择「余火庇护」若工期不足未做，部分轻度玩家仍觉难 | 低 | 低 | 标为 P1 可选；标准模式已显著变易；上线后按反馈决定是否下版本补 |
| 11 | 模拟 Bot 需要学会 6 技能与新连击/破防策略，可能出现脚本笨导致数据失真 | 中 | 中 | QA/研发更新 `bot-core.js` 使用新技能（至少 `flame_whirl`/`fire_lance`）并记录；区分“逻辑回归”与“真人难度”口径 |

### 7.4 未决项与最终落地状态（2026-12-21 Wave3 更新，修复 BUG-V11-04 文档口径）

**A. 最终落地事实核对（实现基线 `f0f87fc`、QA 回归 `7ad8637`；详见 `docs/v1.1/06-implementation.md`、`docs/v1.1/07-qa-report.md`、`docs/qa-bug-list.md`）**

| 项目 | PRD 目标/草案 | 最终落地状态（核对结果） | 状态 |
|---|---|---|---|
| 余火重燃（第 3 次起） | 满血 + 满精力 + 3.0s 无敌 + 清弹幕/落火/红圈；Boss 保留血量阶段、AI 停 2.0s、清 `parryPressure` | 已按 3.0s 实装；QA `ad-flows` 第 3/4/5 次重燃与第 6 次 `run_limit` 回归通过 | **已落地** |
| 常规复活（第 1–2 次） | `ceil(maxHp×60%)` + 满精力 + 2.0s 无敌 + 清弹幕/落火 + Boss 保留阶段（AI 停 1.5s） | 已按 60% + 2.0s 实装；QA 回归通过（hp72/满精力/2s/余火回滚/不补药瓶） | **已落地** |
| 冷却/加载超时/防误触 | 20s 冷却；加载超时 8000ms；450ms 防误触 | 实装 `cooldownMs=20000`、`loadTimeoutMs=8000`、`armDelayMs=450`、`closeSafetyMs=120000`；失败/取消/超时写 `lastRequestAt` 不扣次数资源；QA 回归通过 | **已落地** |
| 首启 60s 不展示入口 | 会话计时满 60s；草案曾写“按会话计算” | **最终采用会话 + 持久化最严合并口径**：`sessionStartedAt` 60s 且 `save.ads.firstLaunchAt` 60s 双门控；新游戏/新周目不重置 `firstLaunchAt`；刷新页面会话重计 60s；正式包无缩短测试开关 | **已落地** |
| Boss/局/周期限次 | 每局复活 ≤5；Boss 常规 2 + 重燃额外 1（总 3）；守护 2；祝祷 1（伤害 +15% / 受伤 ×0.9） | 已按 `limits={perRun:5,perBoss:2,perCheckpoint:0,perRunDropProtect:2,perCycleBlessing:1}`、`rekindle.perBossExtra=1`、`altarBlessing={damageMul:0.15,damageTakenMul:0.9}` 实装；QA 覆盖 | **已落地** |
| 受击无敌 0.60s | `hurtInvuln` 0.42→0.60s，防止连续锁血 | **`f0f87fc` 修复 BUG-V11-01 后已真正生效**：受击入口检查 `hurtInvuln`，窗口内后续攻击 `invulnerable`/0 伤害/不刷新余温/不重置硬直/不击退；按游戏时间 0.60s（hitstop 冻结期间不扣减）；格挡削血/弹反/闪避不设置；QA 回归通过（Closed） | **已落地（Closed）** |
| 可选 P1「余火庇护」 | 工期允许则做、可选不阻塞 | **本期未做**：仅预留 `config.player.asylum` 与存档 `settings.asylum` 字段，无入口/UI/效果/文案；BUG-V11-05 判定 P3 范围说明（Accepted，非缺陷）；不阻塞本轮验收，后续由 owner 决定 | **未做（范围说明）** |
| 击杀数 `kills` 口径 | §1.5 曾写“11 击杀”，与配置 8 个矛盾 | **本次已勘误（修复 BUG-V11-04 文档口径）**：配置 7 普通/精英 + 1 Boss = 8 个；`stats.kills` 含休息重置重复击杀（sim=9、浏览器双端=11）；不作硬性验收数，硬性验收见 §6.2 C7 | **已勘误** |
| 同意键/存档字段 | 独立同意键；字段 `bossRekindleUsed` 等 | 独立同意键 `ashen_vow_consent_v1` 为权威 + save 镜像；`save.ads` 实际字段含 `bossRekindledUsed`、`firstLaunchAt`、`bossFightId`；`config.version=2`、`saveKey` 不变、旧档 v1→v2 自动补发新技能 | **已落地** |
| 测试与候选包 | 单测/模拟/E2E/性能/打包 | 落盘记录：unit **188/188**、sim `victory=true/deaths=0/kills=9/6 技能/adRevives=0/Boss phase=2/simTime=26.1s`、playthrough 双端 `verdict=true/skills6=true/noAdEvents=true/deathsOk=true/kills=11`、`ad-flows.js all` **69/69**、`perf-mobile` 29/29、`store-v11-smoke` 27/27、`layout-audit` 24/24；候选包 `release/taptap-v1.1/`（21 文件、zip 185,473 B、SHA-256 `958258934d7c425ec8f2cf6885c58b90747dbf55ddc63239632106395176eb3a`，重建一致；旧 `release/taptap-store/` 未覆盖） | **已落盘**（PM 文档核对，未重跑） |

**B. 剩余未决/外部项（如实列出）**

1. **真实 TapTap 激励视频宿主行为与平台开通（仍为外部未验证，OBS-V11-07）**：本环境无真机与真实广告填充，`window.tap.createRewardedVideoAd({})` 的实际回调差异、广告时长、无填充策略未验证；app 1187769 的小游戏广告能力开通、隐私声明由「不处理个人信息/无广告」更新、新包提审、真机矩阵与真人体验均需 owner 另行授权与外部执行（本轮只产出候选包，不上传、不提审、不改平台）。
2. **6 技能桌面键位（已关闭）**：已按 `Q/1/2/E/R/F` 落地（`config.skills[*].key` 派生，`input.js` 实现），触屏不显示键帽；详见 `06-implementation.md`。
3. **法务/UED 文档旧占位同步（BUG-V11-06，外部文档项）**：代码/配置/候选包已按最终值 `3.0s / 20s / 8000ms` 与法务终稿口径落地且文案一致；法务 `04-compliance-ads.md` §4.4 / UED 文档中仍留 `2.5s / 15s / 3s` 旧占位，属法务/UED 提审前终稿同步项（非本 PRD 范围，不阻塞本轮内部验收）。若法务最终文案更严，以法务文本为准，但奖励/频控/60s 双门控/`isEnded===true` 发奖/不承诺 10 秒等语义不得改动。
4. **Boss 每场复活上限（已按 PRD 落地）**：`常规 2 次 + 重燃额外 1 次（总 3 次）` 已实装并经 QA 覆盖；如 owner 后续要求严格 2 次，可设 `rekindle.perBossExtra=0` 并同步验收标准（当前不阻塞）。
5. **真人难度/时长验证（部分外部未验证）**：数值/逻辑已由 188 单测、模拟通关（`deaths=0`，PRD 目标 0–2）、双端 E2E 验证；`simTime=26.1s` 为模拟倍速非真人时长，30–45 分钟通关时长、手感与挫败感仍待种子玩家/真机试玩确认（上线前门禁）。
6. **可选 P1「余火庇护」（本期未做，范围说明）**：仅预留字段，无 UI/效果/文案；BUG-V11-05 Accepted；如 owner 决定后续小版本补做，需补设置入口 + 受伤 ×0.75/精力消耗 `ceil(cost×0.85)` + HUD 标记 + 单测/E2E，且不影响成就/解锁。
7. **`config.version`（已关闭）**：已升为 `2`，`saveKey` 保持 `ashen_vow_save_v1`。
8. **`milestoneSteps` 是否新增 `combo_5` 展示步骤（可选优化）**：当前未单列，不影响解锁正确性。
9. **测试债/观察项（非阻塞）**：BUG-V11-03 旧 v1 脚本（`run-e2e.js`/`qa-ad-policy.js`）未迁移（测试债，由 QA/H5 后续处理）；OBS-V11-08（死亡面板冷却到期不补记 `ad_offer_show` 的统计边缘）与 OBS-V11-09（headless 偶发 visibilitychange 自动暂停，重跑通过）为 P3 观察项。
10. **BUG-V11-04（文档口径）**：本文件已按 Wave3 勘误修订（§1.5/§6.2/§7.4），待 QA/lead 复核后归档关闭。
