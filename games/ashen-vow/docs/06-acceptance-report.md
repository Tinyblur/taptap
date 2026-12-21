# 06 · 验收清单与验收报告

> 项目：《余火誓约》EMBER VOW — TapTap H5 像素魂类动作 MVP
> 验收日期：2026-12-20（Asia/Shanghai）
> 验收环境：macOS 27.2.1（Apple M5 Max）· Node v24.22.0 · Python 3.12.15 · Google Chrome 158.0.8127.110（headless=new，CDP，无 npm 依赖）
> 后续发布进展（2026-12-21）：无广告商店版已上传 TapTap（app `1187769`，新 H5 包 package **908896**）并提交审核；首次提交因图标无关文字/站内同名《烬誓》被驳回，已按 owner 决定改名 **余火誓约 EMBER VOW** 并更换图标、宣传图、截图、实机视频与新 H5 包后重新提交（version/audit 1540802，预检 passed、资质 4 项全部通过，过审后立即上线，当前审核中）。商店包、素材、资质、驳回与整改回执见 [`release/taptap-store/README.md`](../release/taptap-store/README.md)。本验收报告记录的是开发版（含 Mock 测试广告）的验收口径；商店版为无广告构建，另经 `tests/e2e/store-smoke.js` 验证。
>
> 结论口径：**MVP 内部验收通过（有条件）**——在“当前环境、Mock 测试广告、headless Chrome”口径下，可运行性、核心玩法、技能解锁、Boss 两阶段、本地存档、移动端横屏布局/触屏、死亡广告复活、频次/冷却、失败降级、无广告通关、合规按钮与埋点均有真实执行证据；**真实 TapTap SDK、真机、真人体验、法务隐私与商标检索尚未完成**，不得把本报告当作“可带 Mock 上线”的结论。未验证项见 §7。

## 1. 验收摘要（先看结论）

| 维度 | 结论 | 关键证据 |
|---|---|---|
| 可运行 / 首屏 | ✅ | 本地静态服务器打开；headless boot 约 15–106ms（首屏 <3s）；无未捕获异常/console error；无外网请求（网络日志仅本地静态资源 + data URI） |
| 60fps | ✅（headless 口径） | QA 性能脚本：桌面 1280×720、移动 844×390(dpr2) 在标题/待机/Boss 二阶段（Boss 攻击粒子 + 玩家连击特效）`avgFps=60`、`minBucket=60`、`maxFrameMs=16.8`、`app.fps=60`；**不代表真机 GPU/低端 WebView** |
| 打击反馈 | ✅ | 参数齐全（顿帧 36–140ms、震屏 trauma²×14px、缩放脉冲、白闪、暴击数字、连击、刀光/残影/粒子/火柱/焦痕、慢动作、音效）；截图与代码/测试见 §3.2 |
| 技能解锁（4 主动 + 3 被动 + 9 成就） | ✅ | 单测 `combat.test.js` 36/36；QA E2E 真实触发 `combo_10→skyfall`、`elite_sentinel→shadow_raid`、`boss_slayer→finale+ember_heart`、`parry_3→read_eye`、`boss_parry_2→counter_ember`；无广告解锁代码路径已审计 |
| Boss 战 | ✅ | 两阶段（≤50% 转场 `roar` 不可打断，phase=2）、5 招、Boss AI 24/24 单测；浏览器通关进入 P2 并击败；Boss 战广告复活保留当前血量/阶段 |
| 本地存档 | ✅ | `ashen_vow_save_v1`；QA 刷新继续、清档、B8a/B8c；主控 ad-flows 刷新后 CP、技能、Boss 状态、广告计数与冷却仍生效 |
| 移动端适配 + 触屏 | ✅（headless） | 844×390 / 667×375 / 390×844 竖屏门；布局 11/11、224/224 checks；真实 `Input.dispatchTouchEvent` 触屏操作 20/20；操作按钮 45×45–45×48（844×390） |
| 死亡广告复活 | ✅ | 主控 ad-flows 78/78 checks：50% HP（向上取整）、满精力、1.5s 无敌、原地、Boss 保留血量、小怪规则、旧堆/余火回滚、状态机、埋点、成功率 |
| 频次：周期 1 / Boss 1 / 单局 2 / 180s | ✅ | 单测（AdPolicy/FSM/Game）+ 浏览器 ad-flows（周期、冷却、单局、Boss 单场、休息重置、冷却持久化） |
| 广告失败/关闭/未完成不扣资源 | ✅ | 浏览器 3 种路径（加载失败、自动取消、倒计时中关闭）：仍死亡、提示固定文案、次数/资源/余火/余火堆不变、可回祭坛；冷却照常开始但不扣次数/资源 |
| 无广告可完整通关 | ✅ | 两个独立浏览器 Bot 通关：主控 `playthrough.js`（844×390 mobile、**declined**）与 QA 包装运行（独立端口/进程）均 `ok=true`、`bossDefeated=true`、4 技能、0 次广告事件、0 deaths；QA E2E C17a 覆盖拒绝后死亡/回祭坛 |
| 合规按钮与埋点 | ✅（Mock 口径） | 按钮文案、450ms 防误触、无默认聚焦、无自动播放、无倒计时逼看；`analytics.summary()` 与 `#ad-metrics` 一致（QA C18）；Mock 覆盖层明确标注“本地测试广告 · 非真实广告” |
| 运营铁律 | ✅ | 无实物、无现金红包、无抽奖/兑换；广告不卖永久技能/数值；所有解锁只走游戏内 |
| 真实 SDK / 真机 / 法务 | ⚠️ 未完成 | `TapTapAdService` 仅占位未真机验证；隐私政策/商标/适龄提示等为占位；见 §7 上线前门禁 |

## 2. 验收环境与可复现命令

```bash
cd games/ashen-vow
python3 -m http.server 8137 --bind 127.0.0.1          # 静态根 = games/ashen-vow/；打开 http://127.0.0.1:8137/index.html

# A. Node 单元/集成测试（5 个文件，183 个用例）
node --test tests/unit/*.test.js

# B. Node 无头模拟无广告通关（真实 Game/Player/Enemy 逻辑，固定 1/60 步长）
node tests/qa/sim-playthrough.js

# C. 主控浏览器无广告 Bot 通关（真实 DOM 点击 + InputManager 虚拟输入 + 真实 Player/Game）
node tests/e2e/playthrough.js 1280 720 0 granted
node tests/e2e/playthrough.js 844 390 1 declined

# D. 主控浏览器激励广告全流程（4 个场景、78 项断言；需要本机 Chrome）
node tests/e2e/ad-flows.js all

# E. QA Bot 独立 E2E 与性能/移动端脚本
node tests/e2e/run-e2e.js
node tests/e2e/perf-mobile.js

# F. 开发用布局诊断（非正式验收；用于定位像素级越界）
node tests/e2e/layout-audit.js
```

说明：`node --test tests/unit/`（目录形式）在 Node v24.22.0 会被当作模块路径而报 `MODULE_NOT_FOUND`；请使用 `tests/unit/*.test.js` 通配（README 与 docs 已统一修正）。

## 3. 逐项验收清单（对应交付要求）

### 3.1 可运行、首屏与无外网

| 检查点 | 结果 | 证据 |
|---|---|---|
| 静态入口可直接运行 | ✅ | `index.html` 509 行 + `src/` 下 18 个 JS + `css/style.css`；无构建、无 npm 运行依赖；经典脚本（file:// 也可运行） |
| 首屏 <3s | ✅ | QA `perf-mobile` 最终 boot：1280×720=**94ms**、844×390=**95ms**、667×375=**96ms**、390×844 竖屏=**93ms**；主控 playthrough boot 约 13–96ms（headless） |
| 无未捕获异常/console error | ✅ | QA E2E 全程 pageErrors/consoleErrors 0；主控 ad-flows 4 场景 0；playthrough 0 |
| 无外网/后端/真实广告请求 | ✅ | QA E2E 网络检查与 ad-flows 过滤：仅 `http://127.0.0.1:<port>/...` 本地静态资源与 data URI；无外网请求、无后端、Mock 广告不发真实请求 |
| 首次同意弹窗 | ✅ | QA E2E-A2（16/16）：两个等权按钮、未选择不可进入、Esc/遮罩不可绕过、拒绝后 `adProvider=none` 且不初始化广告服务 |
| 标题/新游戏/继续旅程/新旅程入口 | ✅ | QA E2E-A3、B8a、B8c；主控 ad-flows 刷新前后标题；“新旅程”覆盖确认 + 清档流程 QA B8b（9/9） |

### 3.2 战斗与打击反馈（量化验收）

**参数清单（`src/config.js` + `src/game/player.js`/`game.js`/`enemies.js`）：**

| 反馈 | 量化实现 | 触发/数值 |
|---|---|---|
| 命中顿帧 | `Game.hitstop(ms)` 冻结模拟；镜头震动/闪色用真实时间继续 | 轻击 45/50ms、light3 75ms、重击 95ms、Q 75ms、E 40/末段 90ms、R 125ms、F 36/终段 140ms、弹反 120ms、Boss 转场 120ms、Boss 击破 200ms；暴击额外 +28ms |
| 屏幕震动 | `trauma += shake`（上限 1），偏移 = `trauma² × 14px`，衰减 1.9/s | 轻击 0.18–0.22、重击 0.50、Q 0.45、R 0.78、F 0.32–0.80、弹反 0.42、Boss 转场 0.95、Boss 击破 1.0 |
| 镜头缩放 | `zoom` 脉冲后按 9/s 指数回落（上限 1.12） | 轻命中 +0.012、重击/末段技能 +0.028、弹反 +0.04、R/Boss 击破 +0.055–0.09 |
| 受击闪白/闪色 | 敌人 `hitFlash` 期间以白色调色板重绘；屏幕 `flash` 叠色 | 普通命中敌人闪白 70–85ms；重击/暴击/弹反/受击/复活/Boss 转场屏幕闪色（金/红/青） |
| 刀光/残影 | `FXSystem.spawnSlash` 8 种预设 + `spawnAfterimage` 单色重绘 | 轻击/重击/Q/E/R/F/Boss 各自预设；闪避每 45ms 残影（≤32）、Q/E/R/F 残影拖尾 |
| 粒子/爆发/冲击环/火柱/陨星/焦痕 | 粒子上限 480；单次大招约 40–60 新粒子 | 命中火花 8–22、暴击 +6；Q 12 火星+8 余烬；R 爆炸 34 + 双冲击环 + 火柱 + 陨星 + 焦痕；F 终段爆炸/火柱 |
| 伤害数字 / 暴击 | `AV.PixelFont` 5×7 点阵；`spawnDamageText` 上浮淡出 | 普通字号 1×；暴击 `scale=2`、颜色更亮、加 `!` 与 `CRIT`；暴击概率 15%（重击 +5%），倍率 1.6 |
| 连击提示 | DOM `#combo` + 里程碑 `announce` | ≥2 显示；3「余火渐盛」/5「烈焰缠身」/10「不熄之怒」并解锁 `skyfall`；窗口 2.2s |
| 终结技/慢动作 | `Game.triggerSlowmo(duration, scale)` | E 末段 0.18s×0.35、弹反 0.16s×0.35、完美闪避 0.16s×0.30、R 无慢动作但强顿帧+缩放、F 终段 0.24s×0.32、Boss 转场 0.32s×0.35、Boss 击破 1.0s×0.20 |
| 音效占位 | WebAudio 合成，首手势解锁，可静音 | light/heavy/hit/hitHeavy/crit/parry/dodge/hurt/death/revive/unlock/roar/explosion/skill/shadow/etc.；`AudioSys` 在无 AudioContext 环境安全空操作 |

**验收证据**：
- `tests/unit/combat.test.js`：36/36 通过；覆盖三连/重击帧数据、精力、闪避 i 帧与完美闪避增益、格挡/弹反/破防/不可弹反、4 技能伤害与冷却、Boss roar 与阶段、广告复活公平性、守护余火、放弃回祭坛、无广告回归。
- 截图：`tests/qa/shots/pt-1280x720-02-boss.png`、`pt-1280x720-03-boss-phase2.png`、`ad-06-boss-revived.png`、`ad-02-mock-overlay.png`、`qa-e2e-*`（完整列表见 §6）。
- 说明：视觉观感通过截图与真实浏览器运行验证；本模型无法读取图片做主观审美评分，像素/特效“亮眼程度”主要依据实现参数、DOM/Canvas 非空与截图产物；未做真人审美评审。

### 3.3 技能解锁验收（无广告路径）

| 解锁 | 条件 | 验收方式与结果 |
|---|---|---|
| `ember_slash` 余烬斩 Q | 初始（里程碑 awaken） | 单测 4.1/4.2；新游戏技能栏 Q 可用 |
| `shadow_raid` 影袭 E | 击败精英灰铠哨兵（成就/里程碑 `elite_sentinel`） | QA E2E-B9c 真实 J 击杀哨兵 → 解锁揭示「影袭」；主控 playthrough 同样在 elite 击杀后解锁并用于 Boss 战；`combat.test.js` 4.3 |
| `skyfall` 归烬·天陨 R | 成就 `combo_10`（单次连击 10） | QA E2E-B9b 真实 J 连击 10 → 解锁「归烬·天陨」；`combat.test.js` 4.4/4.7；playthrough 与 sim 均解锁 |
| `finale` 终式·薪火 F | 首次击败 Boss | QA E2E-B9e → 解锁「终式·薪火」+「余火之心」→ 胜利；`combat.test.js` 4.5/4.8；B8c 新周目保留并可用；`finale` 在首周目 Boss 前不可用（4.5） |
| `ember_heart` 余火之心 | 首次击败 Boss | 同上；最大生命 +20、全伤害 +10%；复活 HP 60/120（QA C12/B8c、combat 6.2/8.3） |
| `counter_ember` 逆火之躯 | 挑战 `boss_parry_2`：单场 Boss 战弹反 2 次 | QA E2E-B9d（7/7）：真实进入 Boss 战、真实弹反 2 次 → 解锁「逆火之躯」并关闭揭示后仍在 Boss 战；`combat.test.js` 3.3/3.5/3.6/6.3；广告复活后同场累计保留、回祭坛重进从 0 开始 |
| `read_eye` 识破之眼 | 成就 `parry_3`：累计弹反 3 次 | QA E2E-B9a（5/5）真实按 L 弹反 3 次 → 解锁「识破之眼」，揭示关闭后弹反窗口 0.16→0.20s；`combat.test.js` 3.3/3.1 |
| 成就 9 个 | 全部不依赖广告 | `Progression` 单测 + QA/combat 分别触发；`ads.runRevives=99` 不解锁任何内容（`save-progression.test.js`） |

- 解锁揭示 UI：`#screen-unlock` 按队列逐张展示技能/被动（名称、类别、描述、解锁条件、进度点），关闭后恢复游戏或进入胜利面板；playthrough 与 QA E2E 多次真实点击。
- 广告不卖永久技能/数值：`src/core/progression.js` 不读 `ads`/`consent`；存档/配置中无广告购买解锁字段；QA C18 文案检查通过。

### 3.4 Boss 战验收

| 检查点 | 结果 | 证据 |
|---|---|---|
| 无冠者两阶段 + 5 招 | ✅ | `boss-ai.js` 24/24 单测；`enemies.js` 帧数据执行；`combat.test.js` 4.9；浏览器 playthrough 进入 phase 2 并击败 |
| 阶段转场不可打断 | ✅ | Boss `roar` 期间不计破绽、`onParried` 直接返回；转场结束 `phase=2`；`combat.test.js` 4.9 与 6.8（roar 中死亡→复活后转场收尾、AI 不卡死） |
| 出招可学习/预警 | ✅ | 0.55–0.80s 前摇；震地红圈收缩 + 垂直预警、突进地面红线、Boss 抬手/蓄力/剑光；二阶段移速 ×1.25、冷却 ×0.8、伤害 ×1.15、新增大招；Boss 血条 DOM（名称/阶段/血量/逆火试炼进度） |
| 击败奖励与胜利面板 | ✅ | QA E2E-B9e（9/9）：boss_slayer→finale+ember_heart→解锁揭示→胜利弹窗；B8c：通关后刷新续玩、暂停/祭坛进入新周目，ngPlus=1、Boss 最大生命 456、保留技能/被动/成就，复活 HP 60/120 |
| Boss 战广告复活限制 | ✅ | 主控 ad-flows 场景 2（15/15 checks）：Boss 当前 HP 250 保留不回满、同场再次禁用（周期/冷却），放宽周期与冷却后精确返回 `boss_limit`“本场 Boss 战已使用过广告复活”；QA C12（25/25）含 P2 血量/阶段保留、`bossReviveUsed=1`、冷却回拨后仍禁用并区分原因 |
| Boss 战不能逃离/回祭坛重开 | ✅ | 场地边界夹取；广告复活保持 `bossActive`；「放弃并回祭坛」后 Boss 重置满血、phase=1、`bossReviveUsed=0`、`runRevives` 保留（ad-flows、QA C12） |

### 3.5 本地存档验收

| 检查点 | 结果 | 证据 |
|---|---|---|
| 键名/结构/归一化/损坏回退/内存降级 | ✅ | `save-progression.test.js` 40/40；`Storage.load/save/clear/export/import` |
| 刷新后继续旅程保留检查点、余火堆、技能/被动/成就、设置、广告计数与冷却 | ✅ | QA B8a（13/13）、B8c（18/18）、主控 ad-flows 场景 2 刷新（CP3、runRevives、lastRequestAt 冷却剩余 >150s、不重复弹教学/同意） |
| 新旅程/清档/新周目语义 | ✅ | B8b 清档回首次同意；B8c 新周目保留成长/重置世界与广告复活计数、保留 `lastRequestAt`（`combat.test.js` 4.10 + Node 探针） |
| 死亡掉落落盘（刷新不可绕过） | ✅ | `handlePlayerDeath` 同步 `saveProgress`；QA C16 无额外惩罚/旧堆语义；ad-flows 余火堆/旧堆回滚与保留 |
| 不可用/异常不崩溃 | ✅ | Storage 抛错返回 false、lastError；本地存储不可用时设置页提示；无未捕获异常 |

### 3.6 死亡结算与激励广告验收（核心）

| # | 检查点 | 结果 | 证据（主控 ad-flows + QA 独立 E2E） |
|---|---|---|---|
| 1 | 弹窗标题「余火已熄」；按钮文案「观看广告复活」「观看广告 · 守护余火」「放弃并回祭坛」 | ✅ | ad-flows 场景 1；QA C10（16/16） |
| 2 | 出现后 450ms 防误触禁用、无默认聚焦广告按钮、无自动播放/无倒计时催促 | ✅ | ad-flows（~493ms 轮询口径、activeElement 非广告按钮）；QA C10 精确计时；Mock 覆盖层需手动点「领取奖励」 |
| 3 | **复活效果**：HP=ceil(50%×maxHp)（无被动 50/100；余火之心 60/120；淬火+余火之心 72/144）、精力满、1.5s 无敌、原地 | ✅ | ad-flows 场景 1/2；QA C11（25/25）、C12；`combat.test.js` 6.2/8.3；截图为证 |
| 4 | 复活后 Boss 保留当前血量/阶段；普通战已击败小怪不清空；附近存活敌人重置警戒；清空弹幕/落火 | ✅ | ad-flows 场景 1（aggro=false、state=idle/alertCooldown>0）与场景 2（Boss HP 250 保留、同场继续）；QA C11（24→25/25）、C12 |
| 5 | 每检查点周期 ≤1（休息才重置，回祭坛不重置） | ✅ | 单测/QA C11b/ad-flows：复活后立即再死提示周期/冷却；休息后 `checkpointCycleRevives=0` 且 `runRevives` 保留 |
| 6 | 每场 Boss 战 ≤1 | ✅ | ad-flows 场景 2 精确 `boss_limit`；QA C12 |
| 7 | 单局（一次旅程）≤2 次成功复活 | ✅ | ad-flows 场景 1 第 3 次死亡 `run_limit`；QA C11b（修正测试口径后）；`combat.test.js` 6.4/6.6 |
| 8 | 两次广告请求间隔 ≥180s（请求时间戳，失败也计入；边界 180000ms） | ✅ | ad-flows 场景 1 冷却实测/回拨；QA C14（25/25）冷却剩余、倒计时、回拨后可请求、`lastRequestAt` 持久化；`ads.test.js` 边界测试 |
| 9 | 广告失败/关闭/未完成：不扣次数/资源、不复活、不守护、留死亡页、固定提示“广告未完成，可回祭坛继续。”、可回祭坛 | ✅ | ad-flows 场景 3 三种路径 30/30 checks；QA C13（35/35）、C15（27/27，失败不返还/不扣次数） |
| 10 | 守护余火：仅携带余火>0显示；看完全额返还、**不产生新余火堆**（旧堆保留/恢复）、回最近祭坛满状态、不占 revive 配额、共享冷却 | ✅ | ad-flows 场景 1（含旧堆保留/恢复与冷却）；QA C15（27/27） |
| 11 | 放弃并回祭坛：余火成堆、旧堆被新堆覆盖、无携带再死旧堆消散、不扣未用配额、不重置周期 | ✅ | QA C16（13/13）；ad-flows 场景 1/2/3/4 |
| 12 | 拒绝同意/广告不可用降级：按钮禁用 + 原因（未开启广告/广告当前不可用）；无 Mock 覆盖层；`adProvider=none`；正常回祭坛无额外惩罚 | ✅ | ad-flows 场景 4（5/5）；QA C17a（拒绝路线，18/18）；`ads.test.js` unavailable/BUSY/SDK 缺失 |
| 13 | 无广告完整通关 | ✅ | 主控 playthrough 844×390 declined；QA 独立包装运行同一脚本：`ok=true`、0 广告事件、4 技能、bossDefeated；QA C17a 拒绝后流程 |
| 14 | 合规埋点与本地数据面板 | ✅ | 事件：展示/点击/请求/完成/失败/取消/发奖/复活成功/失败/守护成功/回祭坛/死亡等；ad-flows 核对事件名与 `successRateByRequest=100%`（1 次成功）；QA C18（16/16）核对 `#ad-metrics` 与 `analytics.summary()` 一致；本地留存线索有口径说明，不虚构线上数据 |
| 15 | 隐私/同意与广告偏好可切换 | ✅ | 首次同意弹窗、隐私面板启用/停用按钮、设置中本地测试广告模拟；QA C18 验证切换同意后 provider 状态；ad-flows 拒绝后 provider none |

### 3.7 无广告与降级验收

- **拒绝同意路线（无广告模式）**：
  - 同意选择「仅游玩（不启用广告）」：`save.consent='declined'`、`adProvider='none'`、`adService===null`（未初始化 SDK/Mock）；广告按钮禁用并显示“未开启广告，可正常回祭坛继续。”；不产生任何广告点击/请求/完成事件（ad-flows 场景 4）。
  - 完整通关：主控 `tests/e2e/playthrough.js 844 390 1 declined` 与 QA 独立包装运行均通关（4 技能、精英、Boss 两阶段、0 次广告、0 deaths）。
- **加载失败/中途关闭/取消**：见 §3.6 #9；失败后仍可「放弃并回祭坛」；冷却生效但不扣复活/守护次数与资源（设计口径已在 `docs/02` 与测试中明确）。
- **广告服务不可用/BUSY**：`MockAdService` 的 unavailable/BUSY 与 `TapTapAdService` 缺 SDK/unit 用 fake sdk 单测覆盖（`ads.test.js` 45/45）。

### 3.8 性能与移动端验收

**FPS / 启动（QA `tests/e2e/perf-mobile.js` 最终执行；Chrome headless=new `--disable-gpu` 软件渲染，Apple M5 Max；非真机）**

| 视口 | 场景 | avgFps | 最低 0.5s 桶 | 最差帧(ms) | app.fps | tickAvg / P95 / Max (ms) |
|---|---|---|---|---|---|---|
| 1280×720 dpr1 | 标题（静态） | 60 | 60 | 16.8 | 60 | — |
| 1280×720 dpr1 | 灰烬回廊待机 | 60 | 60 | 16.8 | 60 | 1.593 / 1.9 / 2.0 |
| 1280×720 dpr1 | Boss 二阶段（Boss 攻击粒子 + 玩家连续轻击特效） | 60 | 60 | 16.8 | 60 | 1.847 / 2.4 / 3.2 |
| 844×390 dpr2 (mobile) | 灰烬回廊待机 | 60 | 60 | 16.8 | 60 | 1.604 / 1.9 / 2.0 |
| 844×390 dpr2 (mobile) | Boss 二阶段（同上） | 60 | 60 | 16.8 | 60 | 2.689 / 3.3 / 4.0 |

- **Boot**：1280×720=94ms；844×390=95ms；667×375=96ms；390×844 竖屏=93ms（均远小于 3s）。
- **QA perf-mobile 最终结果**：`tests: passed=11 failed=0 skipped=0 | checks: passed=224 failed=0`；耗时约 64.6s；服务器/Chrome 清理检查通过。
- **触屏**：QA D21 真实 `Input.dispatchTouchEvent` 20/20（方向移动、轻击命中、重击、闪避、格挡/弹反、技能、饮药、交互、按下抬起不粘滞）；主控 ad-flows 在 844×390 也用真实触摸点击完成拒绝路线。
- **布局**：844×390 与 667×375 的同意/标题/教学/游玩 HUD/操作区/死亡/暂停/余火殿堂/设置/隐私/Boss 血条/胜利/解锁揭示无溢出、无操作区重叠；Boss 血条与左右 HUD 不重叠（844：left right=311.2、boss x=321.2–710、right x=720–832）；操作按钮 844 下 45×45 / 45×48，667 下 44×44 / 44×46；图标按钮 34×34（记录，不套用操作按钮阈值）。
- **竖屏**：390×844 显示 `#rotate-gate`“请横屏游玩”，切回横屏隐藏且不残留影响（QA D20-portrait-rotate 18/18）。
- **说明**：headless 软件渲染的 60fps 不等于真机 GPU/WebView；低端机 60fps 仍需真机矩阵验证（见 `docs/07` R3）。

### 3.9 合规/虚拟奖励自查

- 广告按钮均明确写“观看广告复活/观看广告 · 守护余火”；不自动播放；倒计时结束前奖励按钮禁用且不自动发奖；不默认聚焦；无“点击即得/免费领取”误导；450ms 防误触。
- 不看广告无额外惩罚；失败/取消不扣次数/资源；拒绝同意后完整可玩；不卖永久数值/技能；广告不卖通关能力；每祭坛周期 ≤1、每 Boss 战 ≤1、每旅程 ≤2、请求间隔 ≥180s、无无限复活；MVP 无插屏/Banner/开屏。
- 隐私与广告说明在首次进入与游戏内隐私面板均有；数据仅本地存储；本地广告数据可查看；无外网请求/无后端；Mock 广告明确标注非真实广告。
- 运营铁律：无实物奖品、无现金红包；MVP 无抽奖/兑换/实物活动；后续运营只允许游戏内虚拟奖励（特效/皮肤/称号/技能体验等）。
- 未完成：正式隐私政策/用户协议法务审阅、广告 SDK 清单与数据安全说明、适龄提示/健康游戏忠告等渠道要求、商标检索（详见 `docs/07`）。

## 4. 测试执行明细（真实结果）

### 4.1 Node 单元/集成测试

命令：`cd games/ashen-vow && node --test tests/unit/*.test.js` → **tests 183 / pass 183 / fail 0 / skipped 0 / todo 0**，约 4.56s（2026-12-20 最终执行）。

| 文件 | 负责 Bot | 用例数 | 结果 | 覆盖摘要 |
|---|---|---|---|---|
| `tests/unit/ads.test.js` | 05 广告/变现 | 45 | 45 pass | AdService hooks、Mock（Node/DOM/失败/取消/不可用/BUSY/复用）、TapTap 占位 fake sdk、createAdService、AdPolicy 频次/冷却/边界/失败冷却/守护不占配额、ReviveFSM 全路径/非法迁移/history |
| `tests/unit/fx.test.js` | 03 表现/特效 | 38 | 38 pass | PixelFont 覆盖/measure/draw；FXSystem 全部 spawn、寿命/过期、粒子/残影上限、假 ctx 渲染、save/restore、确定性 seed |
| `tests/unit/boss-ai.test.js` | 04 关卡/Boss | 24 | 24 pass | 确定性序列、P1/P2 招式范围、冷却/等待/busy、roar 一次、onParry/onStagger、2000 步压力、鲁棒性 |
| `tests/unit/save-progression.test.js` | 06 UI/存档 | 40 | 40 pass | defaultSave/normalizeSave/Storage 降级/损坏/抛错、解锁链与幂等、广告字段不参与解锁、getStatModifiers、quenchInfo/applyQuench、list* |
| `tests/unit/combat.test.js` | 02 战斗程序 | 36 | 36 pass（0 todo） | 三连/重击/精力、闪避/完美闪避、格挡/弹反/破防、4 技能、Boss roar→phase2、成就/被动解锁、复活/守护/回祭坛/频次、淬火、模拟通关回归；含 BUG-1/2/3 回归 |

### 4.2 Node 模拟通关（无广告）

`node tests/qa/sim-playthrough.js` → **victory=true**；simTime 约 55s；0 deaths；11 kills；4 技能全解锁；Boss 击败且 `phase=2`；`adRevives=0`；详细数值见命令输出（每 5 秒日志与 RESULT JSON）。该脚本仅作逻辑/平衡回归，不替代浏览器验收。

### 4.3 浏览器无广告 Bot 通关

- 主控脚本 `tests/e2e/playthrough.js`（真实 DOM 点击 + `InputManager` 虚拟输入 + 真实 `Player/Enemy/Game`，不修改数值/不伪造完成）：
  - 桌面 1280×720 granted：**ok=true**、bootMs=13、fps=60、0 次死亡、11 次击杀、4 技能全解锁、Boss 击败、ads 全 0、pageErrors/consoleErrors=0（截图 `pt-1280x720-*`）。
  - 移动 844×390 mobile declined：**ok=true**、bootMs=15、fps=60、0 次死亡、11 次击杀、4 技能全解锁（含 `finale`）、`passives=[ember_heart]`、成就 6、ads 全 0、pageErrors/consoleErrors=0、拒绝广告路线未产生任何广告请求/事件（截图 `pt-844x390-*`）。
- QA 独立包装运行（`tests/qa/qa-run-playthrough.js 844 390 1 declined`，自带 8142 静态服务器与 9490 debug 端口，不改 lead 脚本）：**ok=true**，bootMs 15，fps 60，耗时 60.7s（50s 模拟），0 deaths，11 kills，4 技能全解锁，Boss 击败，ads 全 0，`requests=40 全部本地`，pageErrors/consoleErrors=0；`checks={won:true,noAdsUsed:true,bossAndEliteDefeated:true,skillsUnlocked:true,passivesUnlockedInfo:true,noPageErrors:true}`（该路线 Bot 未刻意刷 3 次弹反，故被动仅 `ember_heart`；`counter_ember`/`read_eye` 由 QA B9d/B9a 独立覆盖）。日志：`tests/qa/qa-playthrough-844x390-declined.log`、结果 `tests/qa/qa-playthrough-result.json`。

### 4.4 主控浏览器激励广告全流程（`tests/e2e/ad-flows.js`）

最终复跑：**pass=78 / fail=0**（场景 1 28 项、场景 2 15 项、场景 3 30 项、场景 4 5 项；退出码 0；日志 `tests/qa/lead-adflows-final.log`、截图 `tests/qa/shots/ad-*.png`）。覆盖：
- 场景 1（28 checks）：文案/防误触/焦点/广告覆盖层/领取、复活 HP/精力/无敌/原地/余火回滚/敌人警戒重置/埋点/成功率、同周期再死禁用、放弃回祭坛成堆、真实 A/W/休息重置周期、冷却倒计时/回拨、第 2 次复活与旧堆保留、单局 run_limit、守护余火全额返还/不产生新堆/不占复活次数/共享冷却。
- 场景 2（15 checks）：Boss 战死亡、复活保留 Boss HP 250/阶段/未回满、同场限制与精确 `boss_limit`、Boss 出招打断停手、放弃回祭坛重置 Boss 保留 runRevives、localStorage 落盘、刷新继续旅程保留 CP3/计数/冷却。
- 场景 3（30 checks）：fail / cancel / 倒计时中关闭三路径，不扣次数/资源、不复活、固定提示、冷却、埋点、放弃回祭坛仍可用。
- 场景 4（5 checks）：拒绝同意后 provider=none、无广告服务、按钮禁用原因、无广告事件、正常回祭坛。

### 4.5 QA 独立 E2E（`tests/e2e/run-e2e.js`）

最终结果：**tests passed=28 / failed=0 / skipped=0；checks passed=396 / failed=0**；约 122s；退出码 0（结果文件 `tests/qa/qa-e2e-results.json`、日志 `tests/qa/qa-e2e-final.log`）。覆盖 A 启动/无外网/同意、B 核心玩法/键盘/祭坛/余火殿堂/暂停设置/存档/清档/技能解锁（含 `parry_3`、`combo_10`、`elite_sentinel`、`boss_parry_2`、`boss_slayer`）、C 死亡弹窗/复活/Boss 规则/冷却/失败取消/守护/放弃/无广告降级/合规埋点、新周目续玩。QA 报告：`docs/bot-reports/07-qa.md`；逐轮 Bug 清单：`docs/qa-bug-list.md`。

QA 报告落盘后，主控修复了 QA 发现的 BUG-QA-01（撤回同意/清档后释放广告服务）并**复跑整份 E2E**：仍为 **28/28 tests、396/396 checks**、退出码 0（日志 `tests/qa/qa-e2e-postfix.log`）；其余 5 个 Node 单测文件（183/183）与 ad-flows 78/78、playthrough 两条路线、sim 通关均在该修复后复跑通过。

### 4.6 QA 性能/移动端（`tests/e2e/perf-mobile.js`）

最终结果（2026-12-20 第二轮）：**tests 11 / pass 11 / fail 0；checks 224 / pass 224 / fail 0**；约 64.6s；性能数据见 §3.8；清理检查 `serverStopped=true`、`debugPortsFree=true`、profile 目录已删除。脚本覆盖 D19 桌面/移动 FPS、D20 三档视口布局+HUD+面板+Boss 血条+竖屏门、D21 真实触摸事件。

### 4.7 开发用布局诊断（`tests/e2e/layout-audit.js`）

用于定位首版移动端教学按钮越界、暂停按钮越界、技能按钮偏小等问题；修复后重测关键元素均在视口/面板滚动可达，无横向溢出。该脚本为开发诊断，不作为正式验收计数。

## 5. 交付缺陷与修复记录

### 5.1 真实游戏缺陷（均已修复并回归）

| ID | 级别 | 发现者 | 问题 | 修复 | 回归证据 |
|---|---|---|---|---|---|
| BUG-1 | P1 | 战斗程序 Bot | 淬火每级最大生命 +8 未生效（`Player.applyModifiers/reviveAt` 未计 `quenchLevel×hpPerLevel`） | `maxHp = 100 + 被动maxHp + quenchLevel×8`，`Game.quench()` 补当前生命差值；复活 HP 按新上限 `ceil(50%)` | `combat.test.js` 8.3；QA C12（余火之心下 60/120）；模拟/浏览器通关 |
| BUG-2 | P2 | 战斗程序 Bot | 闪避 0.1s 收招冷却未生效 | `Player.dodgeCooldown`：闪避结束设 0.1s，冷却中拒绝并提示“闪避冷却中”；休息/复活/重生清零 | `combat.test.js` 2.4；模拟通关 0 死亡；playthrough 复跑通过 |
| BUG-3 | P2 | 战斗程序 Bot | 精英灰铠哨兵被弹反削韧至 0 未进入 1.15s 破绽 | `Enemy.onParried`：非 Boss 且 elite 且 poise≤0 → `_enterPoiseBreak('parry')`（1.15s 破绽 + BREAK 反馈）；否则 0.95s 硬直 | `combat.test.js` 3.7；playthrough/QA 仍通关 |
| BUG-4 | P1 | 主控集成自测 | Boss 在 1.15s `roar` 转场中被玩家打空韧性会触发破绽、打断转场；AI 卡在 roar busy，`phase` 停在 1 | roar 期间不计破绽/不进入破绽/弹反不触发破绽；转场结束 `onRoarFinished`→phase=2；复活时若在 roar 先收尾再停手 1.5s | 模拟/浏览器通关均进入 P2；`combat.test.js` 4.9/6.8；QA C12 的 P2 保留血量；ad-flows 场景 2 |
| BUG-5 | P2 | 主控布局诊断 | 844×390/667×375 教学面板「踏入余烬」按钮超出面板滚动区，触摸点不到 | 高度 ≤500px 隐藏装饰性键位表（键位已在教学列表），压缩标题/间距 | QA D20-844-title/D20-667-title-game 通过；ad-flows declined 教程按钮 top=293/bottom=335 (vh=390) |
| BUG-6 | P3 | 主控布局诊断 | 移动端技能按钮宽 39px 偏小 | `.skill-btn` 宽 = 1.0×unit（45×48 / 44×45） | QA D20-844-hud / D20-667 HUD 按钮尺寸检查通过 |
| BUG-7 | P3 | 主控布局诊断 | 667×375 暂停面板底部按钮超出可视区；矮屏按钮过大 | ≤500px 压缩垂直按钮（min-height 34px、gap 4px）与字号 | QA D20-667-panels 通过 |
| BUG-8 | P3 | 测试/性能 Bot（首轮） | 余火殿堂 tab 在移动端高度 27px，小于 28px 触控审查阈值 | `.tab` 增加 `min-height:32px` 与 inline-flex 居中 | QA perf-mobile 第二轮 844/667 余火殿堂检查通过 |
| BUG-QA-01（BUG-9） | P3 | 测试/性能 Bot（E2E-C18） | 撤回同意（隐私面板停用广告）或清档后重新拒绝时 `adService` 未销毁，`adProviderName()` 仍返回 `mock`（功能层已被同意门控禁用，无广告展示/请求） | `App.releaseAdService()`：`applyConsent('declined')` 与 `clearLocalData()` 时调用 `destroy()` 并置空 `adService`；重新同意时重建并恢复保存的模拟模式 | 真实浏览器 probe：初始 granted→mock/svc=true；清档→provider=none/svc=false；拒绝→declined/none/false；隐私面板重新启用→mock/true/complete；再停用→declined/none/false 且状态文案正确；无异常。修复后主控复跑整份 QA E2E 28/28、396/396 通过 |

> 以上均为实际修改并复测的项目；没有把未修复项写成已修复。战斗 Bot 报告中的 `_canStart('dodge')` 未被调用，若后续启用需补 `dodgeCooldown <= 0` 判断（当前不影响行为）。

### 5.2 测试/工具侧问题（不计入游戏缺陷，已由主控或 QA 修正测试后通过）

- 主控 Bot 注入脚本：解锁揭示后仍尝试点击隐藏按钮，导致 Bot 卡住 → `click()` 仅点击 `getClientRects().length>0` 的元素，并按 `mode==='unlock'` 判定（`tests/e2e/playthrough.js`）。
- 主控 playthrough：CP3 附近同时存在碑文 3，提前按 W 打开碑文而非祭坛 → 仅在 `game.interactTarget.type==='bonfire' && index===nextIdx` 时按 W，并处理碑文面板（真实游戏行为：最近可交互物优先）。
- 主控 ad-flows：死亡位置比较应用 `pendingDeath.x`（受击击退后的位置）；余火/旧堆断言需按携带值与是否自动回收判断；冷却持久化需将请求时间回拨到 10 秒前再刷新；拒绝模式下应用 `App.getAdStatus()`（含同意门控）而非仅 `Game.getReviveEligibility()`（仅 AdPolicy）。这些均为测试口径修正，修正后 78/78。
- QA 首轮 E2E 的跨测试状态累计（analytics/ads 计数）、第三方敌人火弹打断饮药、declined 同意未重新启用、B9a/B9d 解锁揭示级联、`H.waitFor` 笔误等，由 QA 在同一 worker 修正测试隔离/断言后，最终轮次通过；具体见 QA 报告与 `docs/qa-bug-list.md`。
- 主控 `bot-core.js`/`sim-playthrough.js` 中“旧余火堆在复活后自动回收”导致看到 souls=36 的现象：为游戏设计内行为（旧堆回滚后玩家距其 ≤26px 自动拾取），不是 Bug；测试已按场景区分。

### 5.3 已知限制/未解决问题

- 真实 TapTap SDK 未接入/未真机验证；当前 Mock 不产生真实广告请求/收益；`TapTapAdService` 仅按常见接口形状占位。
- 无真实设备/低端 WebView 性能数据；无真人玩家体验/难度/留存数据；headless 的 60fps 不可外推为所有真机。
- 隐私政策/同意/适龄提示/健康游戏忠告/商标检索/商店物料未正式化；`window.AshenVow` 调试句柄与本地测试广告模拟开关上线前需移除/隐藏或改为测试构建专用。
- 广告“失败也计 180s 冷却”的规则按主控规格实现；如渠道/法务另有要求需调整。
- 低端机粒子/发光/Canvas 分辨率可再降级；音频为合成占位；美术为程序化像素占位。
- **BUG-QA-02（信息级设计观察）**：Boss 战第一次广告复活同时计入 `checkpointCycleRevives` 与 `bossReviveUsed`；同场第二次死亡时 `AdPolicy` 按既定顺序先返回 `checkpoint_limit`，自然流程中不会显示 `boss_limit` 文案。功能上仍严格满足“Boss 战最多 1 次”（且单局 ≤2），`boss_limit` 分支在放宽周期/冷却后由 `ad-flows`、`qa-ad-policy.js` 精确验证。主控决定**暂不调整顺序/文案**，以免回归已验收规则；已在 `docs/02`/`docs/03` 与本清单中明确记录。
- **BUG-QA-03（P3 UX/可及性）**：矮屏下次要触控目标高度低于 40–44px 建议值（HUD 图标 34×34、暂停/隐私按钮 34、设置开关 39×22、死亡页「放弃并回祭坛」38、标题次级按钮 32、关闭 ✕ 34）；主操作按钮 44–48px、主 CTA 56px 均达标，作为后续可及性优化项保留。
- 详见 `docs/07-risks-roadmap.md`、QA 报告 `docs/bot-reports/07-qa.md` 与 `docs/qa-bug-list.md`。

## 6. 截图与产物清单

- 截图目录：`tests/qa/shots/`（机器生成；`qa-*` 由 QA 最终轮/第二轮生成，`ad-*`/`pt-*` 由主控最终复跑生成）：
  - 标题/同意/教学：`qa-e2e-01-consent.png`、`qa-e2e-02-title.png`、`qa-e2e-03-tutorial.png`、`qa-mobile-844-title.png`、`qa-mobile-667-title.png`、`qa-mobile-667-consent.png`、`qa-mobile-667-tutorial.png`
  - 游玩/祭坛/余火殿堂/设置/隐私：`qa-e2e-04-playing.png`、`qa-e2e-05-bonfire.png`、`qa-e2e-06-codex-skills.png`、`qa-e2e-07-codex-achievements.png`、`qa-e2e-09-settings.png`、`qa-e2e-18-privacy-metrics.png`、`qa-mobile-844-game.png`、`qa-mobile-844-codex.png`、`qa-mobile-844-settings.png`、`qa-mobile-844-privacy.png`、`qa-mobile-667-*`
  - Boss 战：`pt-1280x720-02-boss.png`、`pt-1280x720-03-boss-phase2.png`、`pt-844x390-02-boss.png`、`pt-844x390-03-boss-phase2.png`、`qa-e2e-20-boss-phase2.png`、`qa-perf-desktop-boss.png`、`qa-mobile-844-boss.png`、`qa-mobile-667-boss.png`、`ad-05-boss-fight.png`
  - 死亡/广告/复活：`ad-01-death-offer.png`、`ad-02-mock-overlay.png`、`ad-03-revived.png`、`ad-04-cooldown.png`、`ad-06-boss-revived.png`、`ad-08-fail-fallback.png`、`ad-08-cancel-fallback.png`、`ad-08-manual-fallback.png`、`ad-09-declined-death.png`、`qa-e2e-10-death-declined.png`、`qa-e2e-11-death-armed.png`、`qa-e2e-12-death-reason.png`、`qa-e2e-12b-run-limit.png`、`qa-e2e-13-mock-ad.png`、`qa-e2e-14-revive-success.png`、`qa-e2e-15-drop-protect-death.png`、`qa-e2e-16-ad-fail.png`、`qa-e2e-21-boss-death.png`、`qa-e2e-22-boss-revive.png`、`qa-e2e-22b-boss-second-death.png`、`qa-e2e-25-cooldown.png`
  - 解锁/胜利/新周目：`qa-e2e-23-unlock.png`、`qa-mobile-844-unlock.png`、`pt-1280x720-04-victory.png`、`pt-844x390-04-victory.png`、`qa-playthrough-844x390-04-victory.png`、`qa-e2e-24-victory.png`、`qa-e2e-26-ngplus-boss-revive.png`、`qa-mobile-844-victory.png`、`qa-mobile-667-victory.png`
  - 移动端/触屏/竖屏：`qa-mobile-844-touch-play.png`、`qa-mobile-844-pause.png`、`qa-mobile-667-pause.png`、`qa-mobile-667-death.png`、`qa-mobile-667-codex.png`、`qa-portrait-rotate-gate.png`
  - 备注：QA 报告（`docs/bot-reports/07-qa.md`）中个别截图名（如 `qa-e2e-08-*`、`qa-e2e-17-*`）以报告与磁盘实际为准；磁盘上共 57 张 `qa-*` 截图（最终轮覆盖/更新）+ 主控 `ad-*`/`pt-*` 截图。旧的首版布局诊断截图（越界/报错状态）已清理，避免与最终结果混淆。
- 机器可读结果：`tests/qa/qa-e2e-results.json`（最终 28/28、396/396）、`tests/qa/qa-perf-mobile-results.json`（11/11、224/224）、`tests/qa/qa-ad-policy-results.json`、`tests/qa/qa-playthrough-result.json`。
- 报告：`docs/bot-reports/07-qa.md`、`docs/qa-bug-list.md`、各 Bot 报告（01–08）、`docs/bot-execution-log.md`。
- 发布包：`release/taptap-mvp/`（可部署静态包 zip、截图、README；见 `release/README.md`）。

## 7. 未验证项与上线前硬门禁（不阻塞 MVP 内部验收，但阻塞上线）

1. 真实 TapTap 激励视频 SDK/广告位接入与真机联调（完播/关闭/加载失败/断网/重复回调/切后台/冷启动恢复）；线上禁止回退 Mock 发奖（缺少真实 SDK 时应禁用广告或提示不可用）。
2. 法务审阅并替换正式隐私政策/用户协议、SDK 清单、数据安全说明、适龄提示与健康游戏忠告；商标/名称检索。
3. 真机矩阵（中低端 Android WebView、iOS Safari/WebView、桌面 Chrome/Safari）运行/帧率/触摸/旋转/后台恢复/音频解锁测试。
4. 真人种子玩家体验/难度/时长/反馈验证；确认 20–30s 微反馈与 5–10 分钟大目标节奏。
5. 移除上线包的 QA 调试句柄与本地测试广告模拟；商店页/截图/视频/图标定稿；错误监控与回滚预案。
6. 完整清单与风险缓解见 `docs/07-risks-roadmap.md`。

## 8. 验收结论

- 在 **“当前代码 + Mock 本地测试广告 + headless Chrome”** 口径下，MVP 的所有核心验收项均有真实执行证据支撑，且缺陷修复后回归通过。**建议进入真机/SDK 接入与合规准备阶段**，不直接带 Mock 上线。
- 主控签署：主控 AI 项目经理/技术负责人（deepseek-v4.1-flash）。
- 独立复核（集成 Bot，dispatch `ctx_ec6d9855338e`，模型 bitto/deepseek-v4.1-flash，只读）：报告 `docs/bot-reports/08-integration.md`，结论 **“可进入真机/SDK 接入与上线准备阶段（不得带 Mock 上线）”**、本阶段阻塞项 0。首轮复核提出 5 处非阻塞文档问题（INT-01～INT-05：JS 数量笔误、章节引用、`window.AshenVow` 描述、QA 文档旧时态、sim 耗时），主控已全部修正；因同步修订了 `src/main.js` 的注释，发布包已重建（新 SHA-256 `560993ef49199f3d4e14ae76b268f49d18b3efdf7a72eba2ec99103716f02c90`，构建时间 23:36），并重新通过 `unzip -t`、`shasum -c`、`staging ↔ 源码 diff -rq`。复核报告对上述修订的确认记录见该文件末尾“主控处理记录/复核更新”。
