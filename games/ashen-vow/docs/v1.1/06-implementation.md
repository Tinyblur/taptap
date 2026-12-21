# 《余火誓约》v1.1「爽快觉醒版」· H5 实现报告（Wave 2）

- 编写：H5游戏研发
- 日期：2026-12-21
- 状态：**P0 实现完成，本地测试/E2E/候选包构建全部通过；未上传 TapTap、未提审、未改平台后台、未覆盖旧归档**
- 输入口径：`00-lead-plan.md`、`01-prd.md`（唯一数值源）、`02-ued-mobile-controls.md`（操作/布局/DOM）、`03-art-vfx.md`、`04-compliance-ads.md`（唯一法务口径）、`05-ops-ads-plan.md`、`06-impl-plan.md`，以及 lead 对 C1–C14 的裁定（3.0s 重燃/60%+2.0s 常规/20s 冷却/8000ms 加载超时/5·2+1·2·1 限次/首启 60s 最严合并口径/独立同意键等）。

## 1. 交付摘要

- **手游操控**：左侧 `#joystick-zone/#joystick-base/#joystick-knob` 常驻底座 + 左半屏浮动触发（死区 15%、`axis = ±(0.55+0.45t)` 连续 -1..1、松手 120ms 回中、多点触控/pointer capture/pointercancel/失焦/页面隐藏归零）；右侧 `#btn-attack` 暖金大主键（72/84）+ `#btn-dodge/#btn-guard/#btn-heavy` L 形弧线 + `#btn-heal` 独立生存列；底部 `#skill-grid` 2×3 六战技；`#interact-wrap` 悬浮战技栏上方；触屏与交互按钮无 `.keycap`；教学按 `data-input` 分流；新增 `#btn-settings-privacy`；隐私面板/同意弹窗触屏可读性与吸底按钮。
- **6 技能 + 爽感机制**：`ember_slash / flame_whirl / fire_lance / shadow_raid / skyfall / finale`（`skillOrder`/slot/Q·1·2·E·R·F 键位/数值/解锁/特效/音效全量实装）；击杀余烬回复、连击 3/5/10 档 +8/15/25%、破防 ×1.35 与非 Boss ≤15% 处决、余火余温 2.5s 减伤 20% + 下次命中 +15%、余火堆合并与 `corpseRadius 46`、余火重燃、Boss 二阶段不可跳过。
- **数值与敌人/Boss**：`config.js` 与 `boss-ai.js` 默认表/二阶段参数按 PRD §1 全量同步并加 parity 单测（不漂移）；玩家 120 血/110 精力/4 瓶×50/受击无敌 0.60s、精英与 Boss 下调、Boss 330 血/二阶段 ×1.08 伤害/×1.18 移速/×0.86 冷却/等待 0.85–1.10 与 0.55–0.80s。
- **真实 TapTap 激励视频**：`window.tap.createRewardedVideoAd({})` 单例/无 adUnitId/无 `tt`/无 units/无外部 SDK/无新增网络请求；`load()`→`show()`、`onClose` 严格 `res && res.isEnded === true` 发奖、`onError`/load/show 失败/8s 加载超时/120s 关闭兜底均降级、一次请求恰好结算一次、hooks/handlers 不重复、`destroy()` 释放；`createAdService('auto')` 无宿主返回不可用服务，**绝不回退 Mock**；`MockAdService` 拆到 `src/core/mock-ad.js`（仅开发构建加载，商店候选包不包含）。
- **三广告点位 + 状态机/持久化/埋点**：`revive`（常规 60%+2.0s；第 3 次起余火重燃满血满精力 3.0s+清弹幕/落火/红圈；Boss 保留血量阶段、AI 停 1.5s/2.0s 并清 parryPressure；每局 ≤5；Boss 常规 ≤2 + 重燃额外 ≤1 总 ≤3）、`drop_protect`（每局 ≤2，全额返还携带余火+旧堆保留+回祭坛满状态/Boss 重置）、`altar_blessing`（每周期 ≤1，伤害 +15%/受伤 ×0.9，持续到下次休息或放弃回祭坛，广告复活/守护保留）；共用 20s 冷却（失败/取消/超时也写 `lastRequestAt` 但不扣次数资源）；首启 60s 失焦；450ms 防误触、无默认聚焦、无自动播放；`save.ads` 字段 `lastRequestAt/runRevives/bossReviveUsed/bossRekindledUsed/runDropProtects/checkpointBlessingUsed/deathsThisJourney/firstLaunchAt/bossFightId`；余火堆合并/回滚；`ashen_vow_consent_v1` 独立权威同意键 + save 镜像；旧档 v1→v2 迁移并自动补发新技能。
- **商店候选包**：新脚本 `scripts/build-taptap-v1.1-package.js` → `release/taptap-v1.1/ashen-vow/` + `ashen-vow-h5-v1.1.zip` + `build-info.json` + `README.md`；`release/taptap-store/` 冻结未动；旧 `scripts/build-store-package.js` 已加冻结保护（拒绝运行）。

## 2. 文件与接口变更

### 2.1 源码（新增/修改）

| 文件 | 主要变更 |
|---|---|
| `src/config.js` | 全量 v1.1 数值/6 技能/10 成就/被动/敌人/Boss 帧数据 + BossAI `ai` 参数；`ads` 配置（placement/20s/60s/8000ms/450ms/limits/rekindle/altarBlessing/labels）；`tutorial.lines` + `touchLines`；`credits` 去 Mock 口径；`version:2`；`world.corpseRadius:46` |
| `src/core/storage.js` | v2 存档：`SAVE_VERSION=2`、`migrateSaveV1`、新 `ads`/`stats`/`blessing` 字段清洗、旧 v1 字段兼容；独立 `AV.ConsentStore`（`ashen_vow_consent_v1`，`granted/declined`，缺失=未决定）；保留同一存档 key `ashen_vow_save_v1` |
| `src/core/ads.js` | 真实 `TapTapAdService`（`window.tap` 单例、`load→show`、严格 `isEnded===true`、onError/错误码归一、`loadTimeoutMs` 8000、`closeSafetyMs` 120000、幂等/单请求、destroy）；`NullAdService`；`createAdService`（auto 无宿主→Null，绝不回退开发组件；`mock` 仅显式且非商店构建）；`AdPolicy` 三 点位/首启 60s/20s 冷却/5·2+1·2·1/重燃判定/`apply*Success` |
| `src/core/mock-ad.js`（新） | 开发/测试专用 Mock 激励视频（从原 ads.js 拆出，独立加载；商店构建剔除） |
| `src/core/revive-fsm.js` | 保留死亡/复活/守护状态机；新增 `AD_BLESSING` 祝祷支线（`beginBlessing/blessingSuccess/blessingFail/blessingCancel`） |
| `src/core/progression.js` | 复用 config 驱动（成就先于技能；`flame_whirl`←`first_blood`，`fire_lance`←`combo_5`，无需新增 unlock type）；仅注释清理 |
| `src/core/analytics.js` | 新增 `altarBlessing`/`rekindleSuccesses`/`altarBlessingSuccesses` 本地统计；事件 `rekindle_success/altar_blessing_success/ad_offer_show(...)` 等 |
| `src/ui/input.js` | 重写：摇杆（模拟量/死区/浮动原点钳制/回中状态/多点 pointerId 隔离/异常释放/可见性失焦归零/setVirtualAxis）；键位从 `CONFIG.skills[*].key` 派生（`Q/1/2/E/R/F`）；`isTouchDevice`；按钮 `.is-held`/`aria-pressed`/禁用保护；onInputType 触屏/桌面分流 |
| `index.html` | UED v1.1 触屏结构、6 战技、无键帽、重燃横幅/按钮文案、祭坛祝祷入口、设置隐私入口、同意弹窗（法务 §4.1）/隐私政策 v1.0 全文（§4.2）/教学分流、开发版额外加载 `mock-ad.js` |
| `css/style.css` | UED 三档 CSS 公式（`--ctl-btn/atk/gap/m`、摇杆 112/128、`--joy-r`、L 形动作组、2×3 战技、交互胶囊、安全区）；按钮/冷却环/锁态/精力不足/重燃/祝祷/同意/隐私样式；商店版仅隐藏开发项；面板按钮高度兜底 |
| `src/game/player.js` | 6 技能 `_startSkill/_updateSkill`（配置驱动时长/ hit 时机；flame_whirl 2 段 360° AOE 不位移/无敌；fire_lance 圆弧前压+直线贯穿+burn；ember_slash 命中回 6 精力；shadow/skyfall/finale 新数值）；`reviveAt(x, invuln, {hpRatio, full})`；`heal`；`warmthTimer/warmthCounter`（受击触发、×0.8 减伤、下次直接命中 +15% 消耗、刷新不叠加）；祝祷受伤倍率接入 |
| `src/game/game.js` | 统一伤害公式（attackMul × (1+tempBonus) × (1+comboBonus) × breakMul × crit）、`shape:'line'` 直线判定、`burn` 施加、破防 ×1.35/非 Boss 处决直接击杀、击杀余烬回复、连击档位、余火堆合并/回滚、`deathsThisJourney`/重燃、`clearEnemyHazards`、`reviveFromDeath`（Boss 保留血量阶段+停手 1.5/2.0s+清 parryPressure）、`returnToCheckpointWithDropProtect`、`applyBlessingReward`、`getComboDamageMul/getBlessingBonus/getBlessingDamageTakenMul`、`_adContext`/`getReviveEligibility/getDropProtectEligibility/getBlessingEligibility/beginAdRequest`、新 FX 调用、快照字段 |
| `src/game/enemies.js` | `applyBurn/_updateBurn`（每 0.5s 3 点、3 秒 6 跳、不叠加重置、灼烧击杀入账/回复）；`broken` 破防标记（普通敌人削韧归零进入破防+`brokePoise`；精英/Boss `poisebreak`）；`enrage` 配置化；`beginBossEncounter` 传 config 给 BossAI；`resetAlert(game,{bossIdleMs,graceMs})` 透传（EnemyManager 同步）；Boss P1 不可被一击跳过二阶段（留 1 血强制转场） |
| `src/game/boss-ai.js` | 默认表/二阶段参数按 PRD 同步（330/0.85–1.10/0.55–0.80/1.18/0.86/新帧数据）；`clearParryPressure()`；导出 `AV.BOSS_AI_DEFAULTS` 供 parity 单测 |
| `src/game/fx.js` | 新增 `light1/light2/skill_whirl/skill_lance` 预设（不改旧预设默认值）；`beams` 数组上限 16；`spawnBeam/spawnWheel/spawnScorchLine/spawnScorch(ringOnly/style:'shadow')/spawnBreakBurst/spawnExecute/spawnCritBurst/spawnKillHeal/spawnWarmthAura/spawnRebirthNova/setQuality`；`update/clear/render/getCounts` 同步；仍受 maxParticles 480 与各数组上限约束 |
| `src/audio/audio.js` | 新增 `whirl/skill_whirl/lance/skill_lance/exec/rekindle/blessing/meteor_fall/finale_hit/finale_burst/killHeal` 合成音效 |
| `src/render/pixel-art.js` | 玩家余温暖色微光等（其余新技能姿态复用现有动作/残影/特效） |
| `src/ui/ui.js` | 初始化摇杆/触屏分流/独立同意键/首启时间/广告服务选择；`getAdStatus` 显示/隐藏/禁用矩阵；死亡面板重燃态/广告按钮/原因/防误触/450ms arm；`requestRewarded` 三入口；`onAdSettled` 成功/失败/取消/唤醒祝祷/重燃/守护；`populateBonfire` 祝祷状态机；`populatePrivacy/togglePrivacyConsent/togglePrivacyPolicy/buildAdMetricsHtml`；`populateSettings`（dev Mock 行仅 mock provider 显示；store 移除）；`populateTutorial` 触屏/桌面分流；`clearLocalData` 清独立同意键并重新弹窗；HUD 6 技能缓存/CD 环/整数秒/锁态/精力不足/连击加成/祝祷 chip；删除旧 4 技能硬编码/`/4` 文案 |
| `scripts/build-taptap-v1.1-package.js`（新） | v1.1 候选包构建：排除 `mock-ad.js`、剔除开发代码块（`BUILD:DEV-START/END`）、移除测试设置行、剥离调试句柄/QA 逃逸口、静态门禁、zip 单目录、build-info、候选 README、`--check-archive` 校验旧归档 SHA-256 |
| `scripts/build-store-package.js` | 冻结保护：默认拒绝运行并提示使用新脚本（避免误覆盖 `release/taptap-store/`） |

> 未改：`games/xiaoxiaoxingqiu/**`、`factory/**`、根 README/FACTORY、`docs/v1.1` 其他角色文档、`docs/qa-bug-list.md`、`release/taptap-store/**`；`src/main.js` 源码未改（商店构建在 stage 剥离调试句柄）。

### 2.2 测试/脚本（新增或更新）

- 单测：`tests/unit/ads.test.js`（重写 32）、`combat.test.js`（重写 33）、`save-progression.test.js`（重写 34）、`input.test.js`（新 18）、`boss-ai.test.js`（更新+parity，共 28）、`fx.test.js`（更新+新特效，共 40）→ **185 用例**。
- 模拟通关：`tests/qa/bot-core.js` 适配 6 技能/配置费用（优先 flame_whirl/fire_lance/天陨/终式/影袭/余烬斩，破防重击）。
- E2E：`tests/e2e/ad-flows.js`（重写，fake `window.tap`，64 checks）、`store-v11-smoke.js`（新 27 checks）、`playthrough.js`（增强 6 技能/0 广告事件/死亡≤2/无错误 verdict）、`layout-audit.js`（重写 24 checks）、`perf-mobile.js`（重写 29 checks + 性能行）、`harness.js`（Node 并发静态服务器 + 启动失败诊断）、`qa-helpers.js`（Node 静态服务器）、`store-smoke.js`（旧归档沿用，Node 服务器）。
- 证据日志：`games/ashen-vow/tests/qa/v11/*.log`；性能 JSON：`tests/qa/qa-perf-mobile-results.json`；新截图：`tests/qa/shots/ad11-*.png`、`audit-v11-*.png`、`qa-v11-*.png`。

## 3. 数值/文案口径与冲突裁定落地（C1–C14）

- **C1 首启 60s**：合并最严口径——会话启动计时 `startedAt` 60s 内隐藏全部广告入口（无文案/无倒计时），同时持久化 `ads.firstLaunchAt`（缺失时 App 首次启动写 now，升级后首次启动适用）；刷新页会话重计 60s；新游戏/新周目不重置。正式包无缩短 60s 的测试开关（E2E 通过 QA 句柄改时间戳验证）。
- **C2/C3/C4 数值/文案**：重燃 3.0s 无敌、常规 60% + 2.0s、冷却 20000ms、加载超时 8000ms、Boss 常规 2 + 重燃额外 1（总 3）、每局 5、守护 2、祝祷 1；UI 文案由 `config.ads` 派生（含死亡面板描述/footer、`labels`），未出现「10 秒/固定时长/免费领取/点击即得」；法务/UED 文档中 2.5s/15s/3s 占位未改（文档非本角色修改范围），代码以 PRD/config 为准，请 QA/法务在终稿同步。
- **C5 显示/禁用矩阵**：隐藏（不渲染/不占位/不显示奖励说明）=未同意/已拒绝/已撤回、首启 60s、无宿主（商店包无 `window.tap`）、`drop_protect` 携带 0；显示但禁用+原因=冷却中/每局或 Boss 次数用尽/守护次数用尽/本周期已祝祷/广告服务不可用（`labels`/PRD §5.3）；免费「放弃并回祭坛」始终显示可用。死亡页在全部广告入口隐藏时 footer 也隐藏广告奖励说明（仅保留免费路径提示）。
- **C6 同意键**：独立 `ashen_vow_consent_v1` 权威（`granted/declined`，缺失=未决定必弹窗，旧档不自动同意）；save.consent 仅镜像；撤回立即隐藏入口/释放实例/不要求重启/可重新开启；清档清除独立键与广告实例并回到首次同意；拒绝/未决定 0 创建/0 加载/0 展示。
- **C7 UED**：按 `02-ued-mobile-controls.md` 实现 DOM/尺寸/坐标公式/三档布局；`#joystick-zone/#joystick-base/#joystick-knob`、`#btn-attack/#btn-dodge/#btn-guard/#btn-heavy/#btn-heal`、`#skill-grid` 2×3、`#interact-wrap` 居中于战技栏上方、`#btn-settings-privacy`；E2E 实测 844×390/667×375/1280×720 控件无重叠/在视口内/普攻 ≥1.4×/标准键 ≥44/无键帽/放大控件不侵入中央 55% 视野。
- **C8–C12**：`player.onKill/execute/emberWarmth/combo.milestones(damageMul)` 及公式按 PRD；6 技能/10 成就/被动数值（`ember_heart` +24、`counter_ember` parryHeal 8、`read_eye` 窗口 +25% 与完美闪避返还 +6）；`boss-ai.js` 默认表/选招冷却/二阶段参数与 `config.enemies.boss` 同步并有 parity 单测；旧存档平滑迁移并补发新技能；`fire_lance` 新增 `shape:'line'`（180×26 矩形穿透）；燃烧/灼烧击杀/连击全部实装。
- **C13 旧归档**：`release/taptap-store/**` 未改动（zip SHA-256 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`，29 项）；旧构建脚本已冻结。
- **C14 文案清理**：源码/候选包无 Mock/本地测试/占位/旧无广告口径（仅保留法务隐私政策中「历史版本 v1（无广告版）…」一句法定说明）；开发构建 Mock 文案仅在 `BUILD:DEV-START/END` 块内，商店构建剔除。
- **未做（可选 P1）**：`player.asylum` 易玩开关未实现（PRD 明示可选、不阻塞验收；config/存档保留默认 false 字段）；`spawnWheel` LOD 自动降级未启用（`fx.setQuality` 接口已留；实测性能均 ≥55fps，未触发降级）。

## 4. 商店候选包与旧归档证据

- 构建命令：`cd games/ashen-vow && node scripts/build-taptap-v1.1-package.js --check-archive`
- 产物：
  - `release/taptap-v1.1/ashen-vow/`（21 个文件，入口 `ashen-vow/index.html`）
  - `release/taptap-v1.1/ashen-vow-h5-v1.1.zip`：**184,758 B**，SHA-256 **`f5fc5c61b21d3aec9a60a8120f737d6609d583d2b7bbccc36d2177e4967a1b88`**（zip 顶层仅 `ashen-vow/`）
  - `release/taptap-v1.1/build-info.json`（文件清单/排除清单/哈希）、`release/taptap-v1.1/README.md`
- 静态门禁（build 脚本 + store smoke 双重）：无 `mock-ad.js`、无 `MockAdService/mock-ad/本地测试/测试占位/测试广告/10 秒/免费领取/点击即得/setting-ad-mode`、无 `window.AshenVow`/`AV_STORE_RELEASE_QA`、无 `false` 回退 Mock；设置测试行整段移除；CSS 不再隐藏同意/广告/隐私入口。
- 候选包模式：`AV_STORE_RELEASE=true` + `.store-release`；保留同意弹窗/隐私面板/三广告入口；仅真实 `window.tap`；无 tap 时入口隐藏、0 请求、可完整游玩；无 Mock 组件与测试开关。
- **旧归档未动证据**：`release/taptap-store/ashen-vow-h5-store.zip` SHA-256 仍为 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`（29 个 zip 项）；`release/taptap-store/README.md` 与 `ashen-vow/` 未修改；旧 `tests/e2e/store-smoke.js` 复跑 19/19 通过。日志：`tests/qa/v11/build-v11.log`、`tests/qa/v11/old-store-smoke.log`。

## 5. 真实测试结果（全部在本机实际执行）

| # | 命令（`cd games/ashen-vow`） | 结果 | 日志 |
|---|---|---|---|
| 1 | `node --test tests/unit/*.test.js` | **185 tests / 185 pass / 0 fail**（ads 32、boss-ai 28、combat 33、fx 40、save-progression 34、input 18） | `tests/qa/v11/unit-v11.log` |
| 2 | `node tests/qa/sim-playthrough.js` | exit 0；`victory=true`、`deaths=0`、`kills=9`、6 技能全解锁、`adRevives=0`、`boss.phase=2`、`boss.hp=0/maxHp=330`、`simTime=26.8s`（模拟倍速，非真人时长） | `tests/qa/v11/sim-v11.log` |
| 3 | `node tests/e2e/playthrough.js 1280 720 0 granted` | exit 0；`verdict=true`、`skills6=true`、`noAdEvents=true`、`deathsOk=true`、`adRequests=0`、`adClicks=0`、`bootMs=136`、`fps=60`、无页面/console 错误 | `tests/qa/v11/pt-desktop.log` |
| 4 | `node tests/e2e/playthrough.js 844 390 1 declined` | exit 0；`verdict=true`、`skills6=true`、`noAdEvents=true`、`deathsOk=true`、`adRequests=0`、`adClicks=0`、`bootMs=107`、`fps=60`、无页面/console 错误 | `tests/qa/v11/pt-mobile.log` |
| 5 | `node tests/e2e/ad-flows.js all`（fake `window.tap`） | exit 0；**pass=64 / fail=0**（main 33 + limits 13 + bonus 18）：同意/拒绝/无宿主/60s 双口径/450ms 防误触/无默认聚焦/无自动播放；常规复活 60%+2s+原地+余火回滚+不补药瓶+冷却 20s；isEnded=false/缺失/"true"/onError/loadReject/showReject 均降级不发奖不扣资源；第 3 次重燃满血/满精力/3s/清弹幕落火/Boss 保留血量阶段/AI 停 2.0s/parryPressure 0；守护余火全额返还+旧堆保留+回祭坛满状态；祝祷 +15%/×0.9/每周期 1 次/休息重置/放弃回祭坛清除/广告复活保留；各上限原因；撤回/重新同意/拒绝同意；844×390 摇杆拖动/死区/松手回中/多点触控/无键帽/教学分流 | `tests/qa/v11/ad-flows-v11.log` |
| 6 | `node tests/e2e/layout-audit.js` | exit 0；**pass=24 / fail=0**（1280×720 / 844×390 / 667×375 的同意弹窗/标题/教学/暂停/设置/隐私全文/死亡广告可见态：面板在视口内、按钮高度达标、无横向溢出、触屏无键帽/普攻 ≥1.4×） | `tests/qa/v11/layout-audit-v11.log` |
| 7 | `node tests/e2e/perf-mobile.js` | exit 0；**pass=29 / fail=0**；性能行（Chrome headless=new + `--disable-gpu` 软件渲染，数值不代表真机/GPU 浏览器）：1280×720 标题 avg 60.5 / 游玩(6 技能特效) 60.2 / Boss P2 60.2 fps（minBucket 均 60，frameMsAvg 16.7）；844×390@dpr2 待机 60.4 / 6 技能 60.2 / Boss P2 60.3 fps（minBucket 均 60，frameMsAvg 16.7）；三档布局断言全过 | `tests/qa/v11/perf-mobile-v11.log`、`tests/qa/qa-perf-mobile-results.json` |
| 8 | `node tests/e2e/store-v11-smoke.js` | exit 0；**pass=27 / fail=0**：静态/哈希/旧归档/无 Mock/无调试句柄；正式候选包无 QA 句柄可启动+同意弹窗+触摸进入游戏+无外网+无异常；临时副本 storeRelease 无 tap 入口隐藏/0 请求/可玩/无测试模拟项；fake window.tap 请求参数 `{}`、isEnded=false 不发奖、冷却后可 isEnded=true 复活（`create` 单例 1 次、load/show 2 次、hp 72、runRevives 1、无敌 >1.5s） | `tests/qa/v11/store-v11-smoke.log` |
| 9 | `node tests/e2e/store-smoke.js`（旧归档） | exit 0；**pass=19 / fail=0** | `tests/qa/v11/old-store-smoke.log` |
| 10 | `node scripts/build-taptap-v1.1-package.js --check-archive` | exit 0；21 文件 / 184,758 B / SHA-256 `f5fc5c61…6a1b88`；旧归档 SHA 一致 | `tests/qa/v11/build-v11.log` |

> 测试脚本基础设施更新：`tests/e2e/harness.js` 与 `tests/qa/qa-helpers.js` 的静态服务器由 Python 单线程 `http.server` 改为 Node 并发 HTTP 服务器，避免并发加载 21 个资源偶发 `ERR_CONNECTION_RESET` 造成的假启动失败；`harness.launch` 增加启动失败诊断信息（仅诊断）。

## 6. 已知偏差、取舍与风险

1. **真实 TapTap 宿主未真机验证（核心未验证项）**：本机无 TapTap 客户端/PC 宿主与真实广告填充；`window.tap.createRewardedVideoAd({})`、真实广告时长、`onClose` 形态、`onError`、`destroy()`、iOS/Android 差异仅通过 fake `window.tap` 与单测覆盖；app 1187769 的广告能力开通、平台隐私声明更新、正式广告位与提审均为 owner/运营/法务动作（本轮未上传/未提审/未改平台后台）。
2. **平台生态差异**：加载超时按 PRD 定 `8000ms`（不是消消星球的 3s），关闭兜底 120s；若真机慢/快可改 `config.ads.loadTimeoutMs`。`auto` 无宿主返回不可用服务（不自动回退 Mock）；开发构建由 `ui.js` 在无 `window.tap` 时**显式**选择 Mock 以便本地验证。
3. **法务/UED 文档占位数值**：法务 §4.4 与 UED 中仍存在 2.5s/15s/3s 等旧占位（非本角色可改文件）；游戏内所有文案/行为已按 lead 裁定与 config 使用 3.0s/20s/8000ms，请 QA/法务在终稿同步文档。
4. **可选 P1 未做**：`player.asylum`（余火庇护易玩开关）未实现；如需要可在后续小版本补（config/存档字段已预留）。
5. **性能测试边界**：性能为 Chrome headless + 软件渲染口径，真实中低端手机 GPU/发热/触控延迟未验证；粒子峰值在预算内（本次 perf 场景 60fps 左右），`fx.setQuality(0.65/0.4)` 已留接口但未自动触发 LOD。1280/844 的 perf 场景通过 `cdp.eval` 依次触发技能，非玩家真实连点压力；建议 QA 真机复测。
6. **旧脚本/旧 E2E**：`tests/e2e/run-e2e.js`（v1 28 项）与 `tests/qa/qa-*.js`（v1，含旧 Mock 广告与旧 4 技能断言）**未迁移到 v1.1**，保留为历史参考；v1.1 已由新单测 + `ad-flows.js` + `layout-audit.js` + `perf-mobile.js` + `playthrough.js` + `store-v11-smoke.js` 覆盖，请 QA 按 `07-qa-plan.md` 更新旧脚本或以其新脚本为准。旧 `tests/e2e/store-smoke.js` 继续验证冻结归档（19/19）。
7. **UED 精确像素**：坐标按 UED §4.3 CSS 公式实现；headless 环境安全区 `env(safe-area-inset-*)` 为 0，刘海机（844×390 安全区 l=r=44,b=21）真机安全区偏移需真机确认；视觉细节（按钮图形/图标/像素风格）与美术 §5 建议保持程序化一致，未引入外部素材。
8. **模拟通关数据**：Bot 无广告 `deaths=0`（PRD 目标 0–2）、6 技能全解锁、Boss 二阶段已触发（新加 P1 不可跳过二阶段保护）、`adRevives=0`；`kills=9` 与 PRD §1.5 文字「11 击杀」不一致（当前 `config.world.enemySpawns` 7 个普通/精英 + 1 Boss = 8 个配置；模拟计数 9 来自休息重置后重复击杀/计数口径），不影响通关/解锁验收，请 PM/QA 核对目标口径。人类 30–45 分钟难度曲线需真人试玩确认。
9. **Boss 二阶段保护**：为满足「二阶段必须触发、不能一套秒杀跳过」，Boss 在 P1（含 roar 中）受到致命伤害时保留 1 血，必须完成 roar 转场后才可击杀；不会影响正常战斗，但测试若直接设置低血量需注意。
10. **`drop_protect` 与祭坛祝祷**：按 PRD「持续到下次休息或放弃回祭坛；广告复活保留」实现——守护余火返回祭坛**不视为休息/放弃**，临时祝祷增益保留；休息或点击免费「放弃并回祭坛」清除增益（`checkpointBlessingUsed` 仅休息/新旅程/新周目清零）。
11. **旧存档补发新技能**：旧档已满足 `first_blood`/`maxCombo>=5` 时，下次解锁检查（进入游戏/首次击杀等）会补发 `flame_whirl`/`fire_lance` 并走解锁揭示；旧 4 技能与成就/统计保留。
12. **同意键与旧档**：旧 `save.consent` 不再作为读取来源；独立 `ashen_vow_consent_v1` 缺失即视为未决定，升级后首次启动会重弹同意弹窗（符合法务 C6），用户需重新选择。

## 7. 待 QA / 法务 / 运营 / owner 事项

- QA：按 `07-qa-plan.md` 复跑 v1.1 测试与真机/浏览器验收；重点补真机安全区、真实触摸多点、长时性能与 `run-e2e`/`qa-*` v1 脚本迁移；核验候选包与旧归档 hash。
- 平台/运营：app 1187769 小游戏广告能力开通与正式广告位确认；TapTap 客户端/PC 宿主真机联调与留证（R3/R4/R5/R6/AD-42 等门禁）；商店页 v1.5 文案/截图/视频/隐私声明更新与提审（需 owner 授权）。
- 法务：对 v1.1 文案/同意/隐私政策 v1.0/死亡与祝祷 UI 做最终书面复核；同步法务文档中 2.5s/15s/3s 占位描述与 config（3.0s/20s/8000ms）。
- owner：确认是否保留可选 P1「余火庇護」与真实广告上线门禁安排；本轮仅产出候选包，未上传/未提审。

---

*本报告所有测试结果均为本机真实运行输出；日志位于 `games/ashen-vow/tests/qa/v11/`；未验证项（真实 TapTap 宿主/真机/平台开通）已如实标注，不以 fake `window.tap` 结果冒充真机验证。*

---

## 8. Wave 3 缺陷修复（BUG-V11-01 / BUG-V11-02）

- 基线：`7aca27b`（QA Wave3 验收报告 `07-qa-report.md` + `docs/qa-bug-list.md` BUG-V11-01/02 Open；当时候选包 hash `f5fc5c61…6a1b88`）。
- 本轮仅修 BUG-V11-01/02、同步测试/证据并重建候选包；**未改** `release/taptap-store/**`、`docs/qa-bug-list.md`、`docs/v1.1/07-qa-report.md`、`games/xiaoxiaoxingqiu/**`、`factory/**`；未上传/未提审/未改平台后台。
- **QA 报告结论基线提示**：本修复改动源码与候选包，QA Wave3 报告结论对应旧候选包 `f5fc…`（commit `fca3e9b`，后续 `7aca27b` 仅 QA 文档/证据）；**新候选包为 `95825893…6eb3a`（见下）**，请 QA 复跑受影响探针并更新 `07-qa-report.md` / `qa-bug-list.md` 中 BUG-V11-01/02 状态与基线 hash 后再作为最终验收依据。

### 8.1 BUG-V11-01（P2）：`hurtInvuln` 0.60s 受击无敌未在受击入口生效

- **根因**：`Player.receiveAttack` 入口只检查 `invuln`/`reviveInvuln`，`hurtInvuln` 仅赋值与倒计时，从未参与免伤判定。
- **修复**（`src/game/player.js`）：
  - `receiveAttack` 在普通受击分支前增加 `if (this.hurtInvuln > 1e-6) return { outcome: 'invulnerable', damage: 0, hurtInvuln: true };`；
  - **优先级**：死亡 → `invuln`/`reviveInvuln` → 闪避 i 帧 → 格挡/弹反/破防 → 受击无敌 → 普通受击；闪避/格挡/弹反/死亡既有分支不被吞掉（按住格挡仍 `blocked` 削血、弹反仍 `parried`、闪避 i 帧仍 `dodged`；格挡精力不足破防仍按原逻辑且触发 hitstun/`hurtInvuln`）；
  - `invulnerable` 返回：0 伤害、不触发/刷新余温（`warmthTimer`/`warmthCounterAvailable` 不变）、不进入/重置硬直、不击退、不刷新 `hurtInvuln` 时长、不写受击统计；
  - 余温触发仍只发生在实际受伤（普通 `hit` 或 `guardBroken`/格挡削血）后；
  - `Player.update` 对 `hurtInvuln` 倒计时增加 `<1e-6 → 0` 浮点残差吸附，避免 0.60s 边界后多驻留一帧；
  - 语义说明：`hurtInvuln` 按**游戏时间**倒计时（受击 hitstop 冻结期间不扣减，与其他计时器一致）；因此浏览器墙钟上可能略长于 0.60s（多出 hitstop 时长），游戏时间窗口严格 0.60s；`blocked` 格挡削血/弹反/闪避不设置 `hurtInvuln`（保持原语义）。
- **测试更新**：
  - `tests/unit/combat.test.js`：余温单测改为在 0.60s 受击无敌结束后再打第二击（保持余温 2.5s 内 ×0.8 断言）；新增 3 个 BUG-V11-01 专门用例（首次命中生效+紧接第二击 invulnerable/0 伤害/不刷新余温/不硬直/不击退；0.583s 仍 invulnerable、0.617s 恢复命中及 `enemyStrike` 路径；优先级与余温隔离+全局无敌/死亡），单测总数 **185 → 188**。
  - `tests/e2e/ad-flows.js`：新增浏览器真实路径断言——首击 10 伤害 hp 120→110、`hurtInvuln≈0.60`；立即第二击 `invulnerable` 0 伤害 hp 仍 110；等待受击无敌计时归零（>0.60s 游戏时间）后第三击恢复 `hit`、余温减伤后伤害 8、hp 110→102 并重新进入 0.60s 无敌。
  - 兼容性：模拟通关/playthrough（无广告 0 死亡）不受影响；`resolvePlayerMelee`/AI/格挡弹反/闪避/余温/广告流程原断言全部保持通过；仅余温单测按新语义补时间推进。

### 8.2 BUG-V11-02（P2）：祭坛面板 500ms ticker 重复上报 `ad_offer_show`

- **根因**：`startCooldownTicker` 每 500ms 调 `populateBonfire`，而 `populateBonfire` 每次在 `overlay==='bonfire' && armed` 时都 `analytics.track('ad_offer_show', {placement:'altar_blessing'})`；`blessing_offer_show` 在请求时另记一次。
- **修复**（`src/ui/ui.js`）：
  - `populateBonfire(index, opts)` 增加 `opts.trackOffer`；`_preparePanel('bonfire')` 打开面板时递增 `_bonfireOfferSession`、清空 `_bonfireOfferTrackedKey`，并首次 `populateBonfire(index, {trackOffer:true})`；
  - 埋点按 `session|状态`（`ready` 或原因）去重：仅在**面板打开时**记录一次，以及面板保持打开期间**资格由不可用（如冷却中）变为可用**时再记录一次；500ms ticker / arm 定时器 / 广告结束恢复 / 同意变更等刷新调用不再重复上报；按钮状态、冷却文案、`data-state`/`data-reason`/`data-ad-armed` 仍按每次刷新正常更新；
  - 隐藏状态不记 `ad_offer_show`（未同意/无宿主/首启 60s/商店无 tap 不算展示）；
  - `blessing_offer_show` 从请求时改到与 `ad_offer_show` 同一展示点，仅在资格为可用时记一次（消除请求时二次放大）；
  - 死亡面板同步加固：`onDeath` 重置 `_deathOfferRevKey/_deathOfferDropKey`，`updateDeathScreen(trackOffer)` 对 revive/drop 各自按 `deathsThisJourney|状态` 去重，隐藏不记；ticker 仍 `trackOffer=false`。
- **测试新增**（`tests/e2e/ad-flows.js`）：
  - 死亡面板：armed 后静置 1.6s，`ad_offer_show` 总数与 revive/drop 分项均不增加；
  - 祭坛面板：打开+静置 1.7s，`ad_offer_show` 总数与 `altar_blessing` 分项恰好 +1、`blessing_offer_show` +1；继续静置 1.6s 三者增量均为 0，同时按钮状态刷新为可点；
  - 广告 E2E 检查数 **64 → 69**，全过。

### 8.3 Wave 3 修复后真实测试结果（全部重新执行，日志覆盖更新于 `tests/qa/v11/`）

| # | 命令 | 真实结果 | 日志 |
|---|---|---|---|
| 1 | `node --test tests/unit/*.test.js` | exit 0；**188 tests / 188 pass / 0 fail**（新增 3 个 BUG-V11-01 用例） | `tests/qa/v11/unit-v11.log` |
| 2 | `node tests/qa/sim-playthrough.js` | exit 0；`victory=true`、`deaths=0`、6 技能全解锁、`adRevives=0`、`boss.phase=2`、`simTime=26.1s`、kills=9 | `tests/qa/v11/sim-v11.log` |
| 3 | `node tests/e2e/playthrough.js 1280 720 0 granted` | exit 0；`verdict=true`、`skills6=true`、`noAdEvents=true`、`deathsOk=true`、`adRequests=0`、`adClicks=0`、`fps=58`、无页面/console 错误 | `tests/qa/v11/pt-desktop.log` |
| 4 | `node tests/e2e/playthrough.js 844 390 1 declined` | exit 0；`verdict=true`、`skills6=true`、`noAdEvents=true`、`deathsOk=true`、`adRequests=0`、`adClicks=0`、`fps=56`、无页面/console 错误 | `tests/qa/v11/pt-mobile.log` |
| 5 | `node tests/e2e/ad-flows.js all`（fake window.tap） | exit 0；**pass=69 / fail=0**（含 2 条 BUG-V11-01 浏览器断言 + 3 条 BUG-V11-02 去重断言） | `tests/qa/v11/ad-flows-v11.log` |
| 6 | `node tests/e2e/layout-audit.js` | exit 0；**pass=24 / fail=0**（视觉/布局未受修复影响） | `tests/qa/v11/layout-audit-v11.log` |
| 7 | `node tests/e2e/perf-mobile.js` | exit 0；**pass=29 / fail=0**；复跑采样：1280×720 标题 60.6 / 6 技能 60.1 / Boss P2 58.5（minBucket 60/60/49）；844×390@dpr2 待机 60.4 / 6 技能 59.3 / Boss P2 60.2（minBucket 60/60/60）；`frameMsAvg` 16.7ms。与修复前同量级（无渲染/粒子改动；偶发采样波动低于 60 仍 ≥55）；前一次全量串跑 1280 6 技能场景 avg 55.2/minBucket 38，单独复跑恢复 60.1，属 headless 环境采样波动 | `tests/qa/v11/perf-mobile-v11.log`、`tests/qa/qa-perf-mobile-results.json` |
| 8 | `node scripts/build-taptap-v1.1-package.js --check-archive` | exit 0；候选包重建：21 文件，zip **185,473 B**，SHA-256 **`958258934d7c425ec8f2cf6885c58b90747dbf55ddc63239632106395176eb3a`**；旧归档 SHA-256 仍 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962` | `tests/qa/v11/build-v11.log` |
| 9 | `node tests/e2e/store-v11-smoke.js` | exit 0；**pass=27 / fail=0**（针对新候选包静态门禁/无宿主/fake window.tap 复验） | `tests/qa/v11/store-v11-smoke.log` |
| 10 | `node tests/e2e/store-smoke.js`（旧归档） | exit 0；**pass=19 / fail=0** | `tests/qa/v11/old-store-smoke.log` |

- **旧归档未变证据**：`release/taptap-store/ashen-vow-h5-store.zip` SHA-256 = `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`（29 项，`--check-archive` 与 store-v11-smoke 双重校验通过）；`release/taptap-store/**` 无改动。
- **是否影响既有断言/性能**：仅余温单测按新语义在两次受击之间推进 0.60s 受击无敌时间（其余 185 项原单测均未改断言且全过）；新增 3 单测 + 5 E2E 检查；模拟通关/playthrough/layout 全部保持通过；性能未见回退（无渲染/粒子/主循环逻辑改动，仅增加一次数值判断与埋点去重）。

---

## 9. UED 走查 P0/P1 修复（10-ued-final.md）

- 基线：`18b3b5f`（含 UED 走查报告 `10-ued-final.md`；UED 走查源码/候选包基线 `f0f87fc` / `95825893…6eb3a`）；依据 `10-ued-final.md` §1/§2 与 §3 玩家视角复盘，修复 P0-1 与 P1-1/P1-2/P1-3，并顺手完成低风险 P2-1/P2-2/P2-3 与 P2-7 部分。
- 仅改允许范围：`index.html`、`css/style.css`、`src/game/player.js`、`src/ui/ui.js`、`src/ui/input.js`、`tests/unit/combat.test.js`、`tests/unit/input.test.js`、`tests/e2e/layout-audit.js`、`tests/e2e/ad-flows.js`、`tests/qa/v11/` 研发日志（未动 `qa-*`）、`release/taptap-v1.1/**`、本文件；未改 `release/taptap-store/**`、`docs/qa-bug-list.md`、`07-qa-report.md`、`10-ued-final.md`、`08/09` 文档、其他项目或根 README。未上传/未提审/未改平台后台。
- **QA/UED 基线提示**：上一轮候选包 `95825893…6eb3a`（`f0f87fc`）被新候选包 `e2b17244…5df72` 取代；`10-ued-final.md` 的 P0-1/P1-1/P1-2/P1-3 走查结论需按本提交复测更新；QA 已关闭的 BUG-V11-01/02 行为未回退（ad-flows 含原断言且 70/70 通过）。

### 9.1 P0-1（必须）摇杆区宽度回退值过大覆盖左列战技

- **根因**：`ui.js` 在 `#touch-controls` 尚隐藏时计算 `skillGrid.left=0`，把 `--joy-zone-right` 写成 `0.42*window.innerWidth`（844=354 应 328；667=280 应 239.5；1280=538 应 532）；且 `#joystick-zone` z-index 25 高于无 z-index 的战斗按钮，667 左列余烬斩/影袭中心被摇杆区接管。
- **修复**：
  - `src/ui/ui.js`：新增 `App.prototype._layoutJoystickZone()`：仅当 `#touch-controls` 可见（非 `.is-hidden` 且有 client rects）且 `#skill-grid` 有布局（width>0、left>0）时写 `--joy-zone-right = min(0.42*W, skillGrid.left - 16)`；否则 `removeProperty('--joy-zone-right')`，回落 CSS 默认公式（不再写回退值）；写入后调用 `input._measureJoystick()` 同步摇杆缓存。`syncChrome()`（隐藏→显示/进入游戏/关闭面板）与 `onResize()` 均重算，并在 `onResize` 追加一次 rAF 兜底；`onResize` 不再使用旧回退逻辑。
  - `css/style.css`：`#joystick-zone` z-index 25→20；`#touch-controls .ctrl-btn` 与 `#skill-grid` z-index 26，`.interact-wrap` z-index 31；几何相邻/贴边时按钮优先命中；CSS 默认公式保持 `min(42vw, calc(50vw - (3*--ctl-btn + 2*--ctl-gap)/2 - 16px))`。
  - 修复后实测：844`--joy-zone-right`/右边界 = **328px**，667 = **239.5px**，1280 = **532px**（均等于 `min(0.42W, skillGrid.left-16)`）；浮动底座拖到摇杆区最右缘时底座右缘仍 ≤ `zoneRight-8` 且不进入战技栏；摇杆区与 6 战技+普攻/闪避/格挡/重击/饮药/交互 AABB 交集 = 0；摇杆区最右缘 `elementFromPoint` 不命中战技/饮药。
- **回归断言**（`tests/e2e/layout-audit.js`，3 分辨率）：上述 3 处右边界精确值；`elementFromPoint` 对 6 个 `.skill-btn` 中心与 `#btn-attack/#btn-dodge/#btn-guard/#btn-heavy/#btn-heal/#btn-interact` 中心均命中按钮自身或后代（非 `joystick-zone`）；667 左列余烬斩/影袭中心真实鼠标点击均实际进入技能冷却并扣精力；`#joystick-zone` 与常驻控件 AABB 零交集；浮动底座最右拖动不压战技栏。

### 9.2 P1-1（必须）重燃态+携带余火死亡面板溢出/免费按钮被裁切

- **修复**：
  - `src/ui/ui.js`：重燃态下给 `#death-sub` 加 `.is-hidden` 并清空文本（文案不再与横幅重复「第 N 次倒下 · 余火不灭」）；非重燃态恢复原副文案。
  - `css/style.css`：`@media (max-height: 500px)` 下压缩死亡面板（screen/panel 上下 padding 5px、kicker 9.5px、标题 clamp(24px,6.2vh,34px)、stats 与 refire banner padding/margin/字号收紧、动作组 gap 3px、按钮主/副文案 12.5/10px、ad-tag 20px 高、footer 隐藏），同时保持 `revive/drop_protect/give-up` 高度均 ≥44px（give-up≥44）；1280×720 桌面保持原尺寸与 footer。
- **回归断言**（`tests/e2e/layout-audit.js`，3 分辨率；构造 `deathsThisJourney=2` 再死 + `souls=12`）：
  - 重燃态 `refire=true`、横幅可见且含「第 3 次倒下 · 余火不灭」、`#death-sub` display:none/文本为空、整屏「余火不灭」仅出现 1 次（无重复）；
  - 三按钮均在视口内、两两重叠面积=0、高≥44、give-up 完整可见且可点；
  - 面板与死亡屏 `scrollTop=0` 且 `scrollHeight <= clientHeight+1`（844×390 / 667×375 / 1280×720 均首屏无需滚动即见三按钮）。

### 9.3 P1-2（必须）次级触控目标 <44px

- **修复**：
  - `css/style.css`：`.icon-btn`（HUD 音效/殿堂/暂停、所有 `.close-x`、`#btn-consent-close`）保留 34×34 视觉，但通过 `::after{inset:-5px}` 扩展到 44×44 命中区；因原 `clip-path` 会裁剪命中区，改为按钮本体透明无 clip-path + `isolation:isolate`，视觉底/边/切角由 `::before` 承载（34×34 与切角视觉不变）；`.hud-right` gap 5→10px 使三个 44px 命中区互不重叠（否则相邻图标 ±20px 会命中邻居；HUD 右侧总宽 +10px，无溢出）。
  - 暂停菜单按钮（`.panel-actions.vertical .btn`）、标题次级按钮（`.title-row .btn`）、设置清除/完成（`#panel-settings .panel-actions .btn`）最小高度提升至 44px；矮屏下压缩暂停面板间距/内边距（gap 3px、panel 上下 7px），确保 667×375 5 个按钮仍在视口内且 ≥44px。
- **回归断言**（`tests/e2e/layout-audit.js`，3 分辨率）：
  - `#btn-consent-close`、`#btn-sound/#btn-codex-hud/#btn-pause`、`#panel-codex/#panel-settings/#panel-privacy .close-x`：视觉仍 34×34，中心与 ±20px（上下左右）`elementFromPoint` 全部命中按钮自身；HUD 音效中心 ±20px 真实点击可切换状态并恢复；隐私关闭 X 中心 +20px 真实点击可关闭面板；
  - 暂停 5 按钮、标题次级全部按钮、设置隐私/清除/完成按钮高度均 ≥44px 且在视口内。

### 9.4 P1-3（必须）隐私面板政策按钮文案/状态一致

- **修复**：
  - `src/ui/ui.js`：`privacyPolicyExpanded` 默认值 `true`→`false`；新增 `_syncPrivacyPolicyUi()` 同步三处：`#privacy-policy-body` 的 `.is-hidden`、`#btn-privacy-policy` 的 `aria-expanded`、按钮文案（收起时「查看《隐私政策》全文」/aria=false，展开时「收起《隐私政策》全文」/aria=true）；`init`、`populatePrivacy`、`togglePrivacyPolicy` 统一调用；同意弹窗内 `#btn-consent-policy` 原有切换逻辑保持并纳入回归（默认折叠、文案/aria/正文同步）。
  - `index.html`：`#privacy-policy-body` 初始加 `is-hidden`（默认折叠）。
  - `css/style.css`：旧 `.privacy-status { font-size: 12px !important }` 改为 `13px !important`，实测 `#privacy-status` 计算字号 13px。
- **回归断言**（`tests/e2e/layout-audit.js`，3 分辨率）：
  - 隐私面板初始：文案「查看《隐私政策》全文」、aria-expanded=false、正文 display:none；点击展开：文案「收起《隐私政策》全文」、aria=true、正文可见、可滚动、面板 overflow-y auto；再点恢复「查看…」/false/隐藏（三者同步）；`#privacy-status` 字号 ≥13px；
  - 同意弹窗：初始折叠「查看」/false → 展开「收起」/true/正文 2266+ 字 → 再点恢复（因政策按钮在折叠线下方，测试显式滚入视口后真实点击；见遗留 P2-5）。

### 9.5 顺手修复的 P2（低风险）

- **P2-1**：`#app[data-input="touch"] .codex-key { display:none; }`；触屏余火殿堂隐藏键位 chip，桌面保留（layout-audit 断言语义）。
- **P2-2**：`Player._startSkill` 未觉醒时首次 `_deny('技能尚未觉醒：' + unlock.short)`（如「技能尚未觉醒：击败无冠者」），记录 `_unlockHintSeen[id]` 后再次点击简化为「技能尚未觉醒」；不扣精力/不进技能态。单测 + ad-flows 断言覆盖。
- **P2-3**：`input.js` 摇杆 `onDown` 仅 `pointerType==='touch' || 'pen'` 时调用 `onInputType('touch')`；鼠标拖动摇杆不再把桌面 `data-input` 从 keyboard 切为 touch（单测 + desktop layout-audit 断言）。
- **P2-7（部分）**：`.interact-wrap` 底部改为 `calc(var(--safe-b) + var(--ctl-bm) + (2*var(--ctl-btn) + var(--ctl-gap)) + var(--interact-gap))`，`--interact-gap` 矮屏 8px / 桌面 12px，几何与旧值一致；旧 `.move-pad/.skill-bar` 废弃规则未删除（不影响生效样式，保留降低回归风险）。
- **P2-4（部分）**：修正 `privacy-status` 12px !important → 13px；短屏隐私正文仍为 12.5px、844 隐私仍两列（单列仅 ≤700px 生效），未改两列布局。

### 9.6 修复后真实测试结果（全部重新执行；研发日志已更新 `tests/qa/v11/`，未覆盖 `qa-*`）

| # | 命令 | 真实结果 | 日志 |
|---|---|---|---|
| 1 | `node --test tests/unit/*.test.js` | exit 0；**190 tests / 190 pass / 0 fail**（原 188 + 未觉醒提示 1 + 鼠标摇杆输入类型 1） | `tests/qa/v11/unit-v11.log` |
| 2 | `node tests/qa/sim-playthrough.js` | exit 0；`victory=true`、`deaths=0`、6 技能全解锁、`adRevives=0`、`boss.phase=2`、`simTime=26.1s`、kills=9 | `tests/qa/v11/sim-v11.log` |
| 3 | `node tests/e2e/playthrough.js 1280 720 0 granted` | exit 0；`verdict=true`、`skills6=true`、`noAdEvents=true`、`deathsOk=true`、`adRequests=0`、`adClicks=0`、`fps=60`、无页面/console 错误 | `tests/qa/v11/pt-desktop.log` |
| 4 | `node tests/e2e/playthrough.js 844 390 1 declined` | exit 0；`verdict=true`、`skills6=true`、`noAdEvents=true`、`deathsOk=true`、`adRequests=0`、`adClicks=0`、采样 `fps=50`（胜利时瞬时采样，低于此前 56–60；专用 perf-mobile 移动端各场景 60.2–60.5，见下）、无页面/console 错误 | `tests/qa/v11/pt-mobile.log` |
| 5 | `node tests/e2e/ad-flows.js all`（fake window.tap） | exit 0；**pass=70 / fail=0**（原 69 + 未觉醒首点/再点拆成 2 条；含 BUG-V11-01/02 全部原断言与广告/同意/重燃/祝祷/无广告入口回归） | `tests/qa/v11/ad-flows-v11.log` |
| 6 | `node tests/e2e/layout-audit.js` | exit 0；**pass=88 / fail=0**（原 24 + P0-1/P1-1/P1-2/P1-3/P2 共 64 项/三分辨率断言） | `tests/qa/v11/layout-audit-v11.log` |
| 7 | `node tests/e2e/perf-mobile.js` | exit 0；**pass=29 / fail=0**；采样：1280×720 标题 59.2 / 6 技能 60.2 / Boss P2 60.2 fps（minBucket 56/60/60）；844×390@dpr2 待机 60.5 / 6 技能 60.2 / Boss P2 60.2 fps（minBucket 均 60）；`frameMsAvg` 16.7ms；与修复前同量级，无渲染/粒子逻辑改动 | `tests/qa/v11/perf-mobile-v11.log`、`tests/qa/qa-perf-mobile-results.json` |
| 8 | `node scripts/build-taptap-v1.1-package.js --check-archive` | exit 0；候选包重建：21 文件，zip **186,987 B**，SHA-256 **`e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`**；旧归档 SHA-256 仍 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962` | `tests/qa/v11/build-v11.log` |
| 9 | `node tests/e2e/store-v11-smoke.js` | exit 0；**pass=27 / fail=0**（新候选包静态门禁/无宿主/fake tap 流程复验） | `tests/qa/v11/store-v11-smoke.log` |
| 10 | `node tests/e2e/store-smoke.js`（旧归档） | exit 0；**pass=19 / fail=0** | `tests/qa/v11/old-store-smoke.log` |

- **旧归档未变证据**：`release/taptap-store/ashen-vow-h5-store.zip` SHA-256 仍 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`（29 项）；`release/taptap-store/**` 无改动。
- **是否影响既有断言/性能**：原有断言仅更新 2 处预期（余温单测已在 §8 适配；ad-flows 重燃态断言适配 P1-1 隐藏 `#death-sub`，改断言横幅含「余火不灭」且全屏仅出现 1 次）；QA 已关闭的 BUG-V11-01/02 断言保持不变并全部通过；无广告通关/deaths 0/6 技能/广告入口/同意/重燃/祝祷全部回归通过；性能在 headless 软件渲染波动范围内（专用 perf-mobile 全场景 avg ≥59.2，6 技能/Boss P2 60.2；playthrough 移动端瞬时 fps 50 属单点采样波动，无渲染改动）。

### 9.7 遗留 P2 清单（未阻塞，供后续排期）

1. **P2-5**：同意弹窗「查看《隐私政策》全文」仍在折叠线下方（844/667 需面板内滚动）；测试中已验证可滚动后真实点击；主选择按钮 sticky 首屏可见。可后续把链接并入 sticky 操作区。
2. **P2-4 余部**：≤500 高隐私/同意正文仍 12.5px；844×390 隐私面板仍两列（政策列宽约 401px、滚动较长）；未改单列布局。
3. **P2-6**：从设置进入隐私后关闭仍回游戏而非返回设置（当前为 UED 规范「二选一」可接受实现）。
4. **P2-7 余部**：旧 `.move-pad/.skill-bar/.action-pad` 等废弃 CSS 规则仍在（未生效、未清理）。
5. **P2-8**：普攻/动作/战技第二行标签仍 9px（未目视截图，保留给 lead/owner/QA 截图确认）。
6. **外部未覆盖项（同 §6/§8/OBS-V11-07）**：真实 TapTap 宿主/真机安全区/广告填充/平台开通/提审/真人试玩未验证；headless 截图未做人工目视美学评价。
