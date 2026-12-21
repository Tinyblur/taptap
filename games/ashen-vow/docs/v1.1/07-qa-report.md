# 《余火誓约》v1.1「爽快觉醒版」· QA 独立验收报告（Wave 3）

- 版本：v1.1（开发代号 `ashen-vow-v1.1`）
- 角色：QA 测试工程师（独立验收；**只读源码/测试/构建脚本/候选包**，仅写本报告、`docs/qa-bug-list.md` 追加段与 `tests/qa/v11/qa-*` 证据）
- 日期：2026-12-21（Asia/Shanghai）
- 仓库工作树：`/Users/tinyblur/orca/projects/taptap`
- 验收基线 commit：**`fca3e9b2cb28e6955d609c4382caa6653e365ba5`**（`研发: 余火誓约 v1.1 实现报告（06-implementation.md）`，含 `3df3ef1` 核心实现、`354e9e2` 测试与证据、`cb6afe9` 候选包、`fca3e9b` 报告）
- 依据文档：`docs/v1.1/00-lead-plan.md`、`01-prd.md`、`02-ued-mobile-controls.md`、`03-art-vfx.md`、`04-compliance-ads.md`、`05-ops-ads-plan.md`、`06-impl-plan.md`、`06-implementation.md`、`07-qa-plan.md`、`tests/qa/v11/*.log`、`release/taptap-v1.1/{README.md,build-info.json}` 及 lead 对 Wave1 冲突的裁定（3.0s 重燃 / 60%+2.0s 常规 / 20s 冷却 / 8000ms 加载超时 / 5·2+1·2·1 限次 / 首启 60s 会话+持久化最严口径 / 独立同意键 `ashen_vow_consent_v1`）
- **状态说明**：本报告所有“通过/失败”数字均为本 Bot 在 2026-12-21 独立实际运行得到（源码完全一致的临时副本 + 独立探针），未引用未跑数据；H5 自报日志仅作对照，不作为本报告结论依据。

---

## 0. 结论摘要

**结论：v1.1 代码与 `release/taptap-v1.1/` 候选包通过本轮 QA 独立内部验收（P0 = 0、P1 = 0；P2 非阻塞观察/测试债/文档同步 4 项、P3 观察/范围说明 2 项 + 外部未覆盖 1 项）。**
该结论**不含**真实 TapTap 宿主/广告填充、真机/多机型、平台广告能力开通、平台隐私声明、广告位审批与提审，也**不构成“可上线/可提审”结论**。

| 项目 | 真实结果 |
|---|---|
| 必跑验收命令 | **9/9 通过**（unit、sim、playthrough×2、ad-flows、layout-audit、perf-mobile、store-v11-smoke、旧 store-smoke；旧 build 保护按预期拒绝 exit 1） |
| 单测 | `185/185` pass，`fail 0`，exit 0（ads 32 + boss-ai 28 + combat 33 + fx 40 + save-progression 34 + input 18） |
| 模拟无广告通关 | exit 0；`victory=true`、`deaths=0`、6 技能全解锁、`adRevives=0`、Boss `phase=2`、`kills=9`、`simTime=26.8s`（模拟倍速） |
| 浏览器无广告通关 | 桌面 1280×720 `granted`：`verdict=true`、6 技能、0 广告请求/点击、deaths=0、kills=11、bootMs=135、fps=60；移动 844×390 dpr2 `declined`：`verdict=true`、6 技能、0 广告事件、deaths=0、kills=11、bootMs=105、fps=54（快照值；perf 专用采样 60.3） |
| 广告全流程（fake `window.tap`） | `pass=64 fail=0`（同意/拒绝/无宿主/60s 双口径/450ms 防误触/常规复活/第 3 次重燃/失败·取消·超时降级/守护/祝祷/频控/撤回/触屏） |
| 布局/性能/商店包 | layout-audit `24/24`；perf-mobile `29/29`（6 场景 avg≥60.2，bootMs 105–116ms）；store-v11-smoke `27/27`；旧 store-smoke `19/19` |
| 独立交叉验证（QA 自写，不依赖研发脚本） | Node 核心探针 `90/91`（唯一失败 = BUG-V11-01 `hurtInvuln` 未生效）；浏览器探针 `56/56`；补充探针 `8/8`；文案/包体/旧归档扫描通过 |
| 候选包 | `ashen-vow-h5-v1.1.zip` 184,758 B，SHA-256 `f5fc5c61b21d3aec9a60a8120f737d6609d583d2b7bbccc36d2177e4967a1b88`；29 zip 项 / 21 文件；`unzip -t` 无错；无 `mock-ad.js`/Mock/本地测试/测试开关/`window.AshenVow`/`AV_STORE_RELEASE_QA`/「10 秒」；设置测试行整段移除 |
| 旧归档 | `release/taptap-store/ashen-vow-h5-store.zip` SHA-256 仍为 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`；`git diff` 为空；旧 `build-store-package.js` 已冻结（exit 1 拒绝运行） |
| 缺陷 | **未发现 P0/P1 产品缺陷**；P2 4 项（BUG-V11-01 `hurtInvuln` 未生效、BUG-V11-02 祭坛 `ad_offer_show` 重复上报、BUG-V11-03 旧 v1 E2E/QA 脚本未迁移的测试债、BUG-V11-06 法务/UED 文档占位数值同步）；P3 2 项（BUG-V11-04 `kills=9` vs PRD「11」口径、BUG-V11-05 可选 P1 余火庇护未做）+ 外部未覆盖 1 项（OBS-V11-07 真实宿主/真机/平台/提审/真人体验） |
| 外部未覆盖 | 真实 TapTap 宿主/fill/时长/onClose 真机形态、真机 iOS/Android/WebView/刘海安全区、平台广告能力开通/隐私声明/广告位审批/提审、真人 30–45 分钟与手感、真实性能/GPU/发热 |

---

## 1. 环境、基线 commit 与运行方式

| 项 | 实测值 |
|---|---|
| 系统 / CPU | macOS 27.2.1 / Apple M4（`sysctl` 输出；Chrome headless `--disable-gpu` 软件渲染，数值不代表真机） |
| 运行时 | Node **v25.9.0**、Python 3.12.4、Google Chrome **159.0.8154.112** |
| 验收基线 | `fca3e9b2cb28e6955d609c4382caa6653e365ba5`（当前 HEAD 即此提交；验收期间无源码变更） |
| 源码一致性 | 由于本 Bot 的 bash 沙箱禁止写仓库内截图/结果文件，需写文件的脚本在源码完全一致的临时副本 `/tmp/qa-v11-work` 运行；`diff -qr` 核对 `src/ index.html css/ scripts/ tests/e2e/ tests/unit/` 与仓库 **0 差异**（见 `qa-scan.log`）。源码只读、未修改；仅回写 `docs/` 与 `tests/qa/v11/qa-*` 证据 |
| 端口/清理 | 全部脚本使用自有端口，串行执行；perf-mobile 清理校验 `cleaned:true`（3 个会话）；QA 探针自建端口 8200–8206/9490–9496，结束关闭 Chrome 与静态服务器 |
| 造假/真实性声明 | 所有数字来自本次命令真实 stdout/JSON（证据见 §6）；未运行项/外部受限项如实标注；未把 fake `window.tap` 结果写成真机通过 |

---

## 2. 逐项验收命令与真实结果

> 以下命令均在 `games/ashen-vow/`（实际为其源码一致的临时副本 `/tmp/qa-v11-work`）执行，完整日志已复制到 `tests/qa/v11/qa-*.log`。

### 2.1 汇总表

| # | 命令 | 退出码 | 耗时 | 真实结果摘要 | QA 证据文件 |
|---|---|---|---|---|---|
| 1 | `node --test tests/unit/*.test.js` | **0** | 1.1s（1127.8ms） | `tests 185 / pass 185 / fail 0 / cancelled 0 / skipped 0`；6 文件：ads 32、boss-ai 28、combat 33、fx 40、save-progression 34、input 18 | `qa-unit.log` |
| 2 | `node tests/qa/sim-playthrough.js` | **0** | <1s | `victory=true`、`simTime=26.8`、`kills=9`、`deaths=0`、`rests=2`、`maxCombo=12`、`adRevives=0`、`adDropProtects=0`、`adAltarBlessings=0`、`executions=0`、`burnKills=0`、6 技能全解锁、`passives=[ember_heart]`、Boss `{hp:0,maxHp:330,dead:true,phase:2}`、`bossAttempts=1/bossDefeats=1`、`totalSoulsEarned=342`、`hitsTaken=3` | `qa-sim.log` |
| 3 | `node tests/e2e/playthrough.js 1280 720 0 granted` | **0** | 60s | `verdict=true`、`skills6=true`、`noAdEvents=true`、`deathsOk=true`、`adRequests=0`、`adClicks=0`、`bootMs=135`、`fps=60`、`kills=11`、`deaths=0`、`bossDefeated=true`、`pageErrors=[]`、`consoleErrors=[]`；技能 6、被动 `[ember_heart]`、成就 7 | `qa-pt-desktop.log` |
| 4 | `node tests/e2e/playthrough.js 844 390 1 declined` | **0** | 60s | `verdict=true`、`skills6=true`、`noAdEvents=true`、`deathsOk=true`、`adRequests=0`、`adClicks=0`、`bootMs=105`、`fps=54`（快照值）、`kills=11`、`deaths=0`、`bossDefeated=true`、`pageErrors=[]`、`consoleErrors=[]`；6 技能、declined 无广告服务 | `qa-pt-mobile.log` |
| 5 | `node tests/e2e/ad-flows.js all`（fake `window.tap`） | **0** | 58s | **pass=64 / fail=0**（main 33 + limits 13 + bonus 18）；覆盖同意/拒绝/无宿主、60s 双口径、450ms 防误触、无默认聚焦/无自动播放、常规复活 60%+2s、isEnded=false/缺失/"true"/onError/loadReject/showReject 降级、第 3 次重燃满血/满精力/3s/清弹幕落火/Boss 保留血量阶段/AI 停 2.0s、守护余火/旧堆保留、祝祷 +15%/×0.9/周期 1 次/rest 重置/放弃清除/广告复活保留、次数上限、撤回/重新同意、844×390 摇杆/死区/松手/多点/无键帽/教学分流 | `qa-ad-flows.log` |
| 6 | `node tests/e2e/layout-audit.js` | **0** | 33s | **pass=24 / fail=0**；三档 1280×720/844×390/667×375：同意弹窗/标题/教学/暂停/设置/隐私全文/死亡（广告可见）面板在视口内、按钮高度达标（≥48/≥44/次级≥34–40 按脚本口径）、无横向溢出、触屏无键帽、普攻≥1.4× | `qa-layout-audit.log` |
| 7 | `node tests/e2e/perf-mobile.js` | **0** | 44s | **pass=29 / fail=0**；bootMs：1280×720 116ms、844×390 109ms、667×375 105ms；性能行（Chrome headless + `--disable-gpu`）：1280×720 标题 `avg=60.7/minBucket=60/app=60`、6 技能连发 `60.2/60/60`、Boss P2 `60.2/60/60`；844×390 dpr2 待机 `60.5/60/60`、6 技能 `60.2/60/60`、Boss P2 `60.3/60/60`；frameMsAvg=16.7；清理 `cleaned:true`×3 | `qa-perf-mobile.log`、`qa-perf-mobile-results.json` |
| 8 | `node tests/e2e/store-v11-smoke.js` | **0** | 27s | **pass=27 / fail=0**；静态/哈希/旧归档/无 Mock/无调试句柄；正式候选包无 QA 句柄可启动+同意弹窗+真实触摸进入+无外网+无异常；临时副本 storeRelease 无 tap 入口隐藏/0 请求/可玩/无测试模拟项；临时副本+fake `window.tap`：create({}) 1 次（无 adUnitId）、load/show 各 2、isEnded=false 不发奖、冷却后 isEnded=true 复活 hp=72/runRevives=1/无敌 >1.5s | `qa-store-v11-smoke.log` |
| 9 | `node tests/e2e/store-smoke.js`（旧归档） | **0** | 29s | **pass=19 / fail=0**（旧 `release/taptap-store/ashen-vow` 语义保持） | `qa-old-store-smoke.log` |
| 10 | `node scripts/build-store-package.js`（冻结保护） | **1（预期）** | <1s | `已冻结：scripts/build-store-package.js 仅用于历史归档参考，禁止重建 release/taptap-store/。` + 提示使用新脚本；未改动旧归档 | `qa-old-build-guard.log` |

> 备注：研发 `tests/qa/v11/*.log` 为研发侧自测记录；本报告仅采用上表 QA 独立复跑日志与独立探针结果。第 10 项 exit 1 是设计预期（冻结保护），不是失败。

### 2.2 候选包、旧归档与文案扫描（真实命令）

- **候选包**：`release/taptap-v1.1/ashen-vow-h5-v1.1.zip`：184,758 B，SHA-256 `f5fc5c61b21d3aec9a60a8120f737d6609d583d2b7bbccc36d2177e4967a1b88`；`unzip -t` 无错；zip 29 项（21 文件，顶层仅 `ashen-vow/`）；`build-info.json` 的 `zip.sha256/bytes/fileCount=21/excluded=["src/core/mock-ad.js"]` 与实际一致；`fileCount=21` 与 stage 文件数 21 一致。
- **旧归档**：`release/taptap-store/ashen-vow-h5-store.zip` SHA-256 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`（未变）；`git diff HEAD -- release/taptap-store` 为空；旧构建脚本已冻结。
- **候选包禁止词扫描**：`grep -rnE "10 秒|固定 10|免费领取|点击即得|必得|必过|MockAdService|mock-ad|本地测试|测试占位|测试广告|AV_STORE_RELEASE_QA|window.AshenVow|setting-ad-mode|无广告"` 全包**唯一命中**是法务要求保留的历史说明：`index.html:358「历史版本 v1（无广告版）在含广告版本生效后由本版本替代。」`（合规允许；无游戏文案/按钮/README 违禁词）。`1`/`2`/`3` 项亦扫描无 `2.5 秒/15 秒/180 秒/10 秒`文案。
- **候选包 main.js/脚本**：`src/main.js` 无 `AshenVow`/`AV_STORE_RELEASE_QA`/`__AV_DEV_HANDLE__`；index 无 `setting-ad-mode` 与 `mock-ad.js` script；无 `mock-ad.js` 文件；CSS 不再一刀切隐藏同意/广告/隐私入口。
- **开发构建（index/src）**：违禁广告文案「10 秒/免费领取/点击即得/必得/必过」`NO_MATCH`；Mock/本地测试/占位仅出现在开发专用 `src/core/mock-ad.js`（19 处）、开发分支/设置行（`index.html:301-302`、`src/ui/ui.js`、`src/core/ads.js`）与法务历史句（`index.html:365`），均在商店构建被剔除/替换（候选包扫描已证）。
- 完整输出：`tests/qa/v11/qa-scan.log`。

---

## 3. 独立交叉验证（不是只复跑研发脚本）

QA 在临时副本外另写了 3 个独立探针（原文件位于 `/tmp/qa-probes/`，日志/JSON 已复制到 `tests/qa/v11/qa-probe-*`）；不修改源码、不复用研发 fake tap 脚本，按配置/源码直接断言真实行为。

### 3.1 核心逻辑探针（Node，真实 `Game/Player/Enemy/Progression/AdPolicy/TapTapAdService`）

**结果：91 项检查，90 通过 / 1 失败（唯一失败 = BUG-V11-01）**；日志 `qa-probe-core.log` / `qa-probe-core.json`。覆盖并通过的关键点：

- **PRD 数值全量核对**：`config.player` 30+ 字段、`attacks`、`upgrade`、`skills` 6 项（数值/消耗/冷却/无敌/解锁/范围/灼烧）、`achievements` 10 个（含 `combo_5`）、被动 3 项更新、敌人/Boss/NG+、`config.ads`（20s/60s/8000ms/450ms/5·2+1·2·1/60%+2s/重燃 3.0s/祝祷 0.15/0.9）、`corpseRadius=46` 全部一致。
- **成长/旧档**：v1→v2 迁移保留 4 技能/统计/旧 ads、`firstLaunchAt=0` 不伪造；旧档 `first_blood+maxCombo=6` 自动补发 `flame_whirl`+`fire_lance`+`combo_5`；`maxCombo=2` 仅补 `flame_whirl`；广告计数不参与解锁；完整游戏内进度解锁 6 技能/3 被动/10 成就。
- **战斗公式与机制**：连击 0/3/5/10 实际伤害 `100/108/115/125`（1/1.08/1.15/1.25）；窗口 3.0s 边界（2.99 保持、>3 清零）；破防 ×1.35（100→135）；非 Boss 破防且 hp≤15% 处决直接击杀（amount=hp、executed/killed）；Boss 同条件不处决且 ×1.35；余温首击不减伤、二击 ×0.8（20→16）、下次直接命中 +15% 并消耗、减伤持续；击杀回复普通 +6/+8、精英 +15/+15、Boss +24/+25；余火堆合并 16+18→34、携带 0 保留旧堆、`corpseRadius=46` 距离 40 拾取/47 不拾取；复活 60%（72）/满精力/2.0s、旧堆回滚、runRevives+1；`drop_protect` 全额返还/无新堆/旧堆保留/不占 runRevives；祝祷 +15%/受伤 ×0.9、周 1 次、rest 清除并重置、放弃清除但保留周期已用、广告复活保留；第 3/4/5 次重燃满血满精力 3.0s、第 6 次 `run_limit`；Boss 自然流程第 1/2 次常规、第 3 次重燃、第 4 次 `boss_limit`（总 3）；deaths/计数持久化与新旅程清零。
- **Boss parity/P1 保护**：`config.enemies.boss.ai.attacks` 与 `BOSS_DEFAULT_ATTACKS` 的 id/伤害/前摇/后摇/冷却/范围/阶段一致（5 招）；`config.ai` 与 `BOSS_AI_DEFAULTS`（阈值/速度/冷却/roar/待机/maxHp）一致；P1 致命伤保留 1 血不可跳过 P2，随后进入 phase 2 可击杀。
- **广告策略边界**：首启 59999ms 拒绝且无文案 / 60000ms 放行；持久化 `firstLaunchAt` 59999/60000 同判；冷却 19999ms 拒绝 remainingMs=1 / 20000ms 放行；`beginRequest` 写 `lastRequestAt` 不扣次数；拒绝/无宿主拒绝；run=5、Boss 常规 2+重燃 1、`drop_protect` 0 余火/2 次、祝祷非祭坛/已用/成功计数；倒计时向上取整 `00:20/01:01`。
- **TapTap 适配器（真实 `TapTapAdService` + fake SDK）**：`isAvailable` 仅需 `window.tap.createRewardedVideoAd`；`createRewardedVideoAd({})` 入参空对象；跨请求单例 create=1/load=2/show=2；`isEnded===true` 才 success；`isEnded:false`/缺参/字符串 `"true"` 均 cancel；`onError` 错误码 `1004`/`errno 40005` 归一；load/show reject 失败；启动超时 40ms 注入 → `TIMEOUT`；close 兜底 50ms 注入 → `NO_CLOSE`；重复 onClose 只结算一次；并发 BUSY 不重复 load/show；destroy 在建请求 → `DESTROYED` cancel；`createAdService('auto')` 无宿主返回 Null（即使存在 Mock 构造器也不回退），有宿主→TapTap，`AV_STORE_RELEASE` 下 mock→Null。
- **技能实现**：`flame_whirl` 耗 24/CD7/iframe≥0.32/不位移/360° 两侧各受 2 段；`fire_lance` 直线 180 穿透前方 3 敌、不命中身后 -25、施加 burn、6 跳×3=18 后清除；未解锁 `finale` 拒绝不扣精力/CD；`ember_slash` 耗 18/CD5，冷却中重按不扣资源。
- **VFX**：`FXSystem` 具备 wheel/beam/rekindle/execute/break/crit/killheal/warmth/quality/getCounts；`spawnWheel/spawnBeam/spawnRebirthNova` 计数在限内；quality 1/0.65/0.4 接受；`update(5)` 清零；9 套刀光预设（普攻 light1/2/3 + 6 技能）均可生成。
- **唯一失败 BUG-V11-01**：`p.receiveAttack(10)` 后 `hurtInvuln=0.6`，紧接着再次 `receiveAttack(10)` 返回 `outcome:'hit'`、伤害 8（余温减伤后）而非 `invulnerable`；详见 §4 与 `docs/qa-bug-list.md`。

### 3.2 浏览器独立探针（真 Chrome/CDP，QA 自建 fake `window.tap` 预注入）

**结果：56 项检查全部通过**；日志 `qa-probe-browser.log` / `qa-probe-browser.json`。关键验证：

- **同意/隐私**：旧 `ashen_vow_save_v1.consent='granted'` 但无 `ashen_vow_consent_v1` → 重新弹同意、`save.consent=null`；同意按钮等宽等高≥48、广告按钮非默认焦点；拒绝→`declined`/provider `none`/无服务/0 tap 调用；授权+宿主→`granted`/provider `taptap` 且 0 预创建/预加载/预展示；隐私面板撤回→`declined`/`none`/服务销毁、状态更新，重新同意→`granted`/`taptap`/服务重建。
- **广告流程**：死亡瞬时 disabled、焦点非广告按钮、`data-ad-state='arming'`、0 自动请求；<60s 隐藏入口与奖励说明（持久化 `firstLaunchAt` 未满即使会话满 60s 也隐藏）；满 60s+450ms 后出现可用且文案含「观看激励视频」无「10 秒」；点击后 `create({})` 单例 1 次/load=1/show=1；`isEnded=true` 复活 hp=72/maxHp=120/满精力/invuln≈2s/runRevives=1/无 Mock 覆盖层；请求后立即再死显示 cooldown 禁用+原因；`isEnded=false`/onError/缺参/字符串 `"true"` 均不发奖、留死亡页、发送固定文案、写 `lastRequestAt`；免费回祭坛满血可用。
- **重燃/守护/祝祷**：`deathsThisJourney=2` 再死 → `data-refire=true` 横幅/按钮「余火重燃」含 3 秒/清除说明；点击后满血满精力 invuln≈3s、清空 projectiles/delayedAoes、不补药瓶、`stats.rekindles=1`、toast；携带 16 余火死亡 → 守护按钮显示/可用 → 返还 16、无尸体、回祭坛满血、runDropProtects=1、runRevives 不变；携带 0 时隐藏；祭坛祝祷按钮 ready/armed、成功 +15%/×0.9/used=1/chip 可见/按钮 used 禁用/stats+1/toast；rest 后 `checkpointBlessingUsed=0` 且可再次使用；放弃回祭坛/广告复活规则与核心探针一致。
- **触屏/布局（844×390 与 667×375，dpr2，真实 touch 事件）**：同意按钮在视口内且高≥48；所有控件可见、无溢出、两两无重叠；普攻 72≥1.4×战技 48、标准键≥44、摇杆底座 112、6 战技顺序正确；普攻主键与摇杆底座不侵入中央 55% 区域；无 `.keycap`、触屏文本无字母/空格键帽；触屏教学含摇杆/普攻/战技/互动且无键盘键名；真实 `Input.dispatchTouchEvent` 摇杆 5px 死区 axis=0、20px 0.55<axis<1、40px axis=1 且右移、松手 axis=0/knob 复位/idle；PointerEvent 多点（摇杆+普攻）互不干扰；pointercancel 与 `window.blur` 归零；死亡面板「放弃并回祭坛」实测高 **44px**（可点、在视口内）。
- **商店候选包**：正式包（无句柄/无 tap）：启动、无 `AshenVow`、无 `AV.MockAdService`/mock 脚本、同意弹窗显示、store flag、无测试设置行；拒绝后真实触摸进入游戏、无键帽、无按钮渲染、无 Mock/10 秒文案、无外网请求/异常。临时副本注入句柄+fake tap：`storeRelease=true`/provider `taptap`/无 Mock/0 预调用；满 60s 后死亡复活按钮可见 armed；isEnded=false 不发奖留死亡页；isEnded=true 复活 hp=72/runRevives=1/create=1/load=show=2/入参 `{}`。临时副本+同意但无 tap：入口隐藏、给回祭坛可用、host=false、绝不回退 Mock。

### 3.3 补充浏览器探针（存档/界面回归）

**结果：8 项全部通过**；日志 `qa-probe-extra.log` / `qa-probe-extra.json`：
- 桌面教学显示 `.key-grid`、含 A/D、J/轻击、1/2、空格、Esc；
- 余火殿堂 4 tab 切换、6 技能列表（余烬斩/炽焰回旋/贯日炎枪/…及未觉醒态）、被动/成就/碑文正常渲染、Esc 关闭恢复 playing；
- 设置声音/震动开关写入存档；
- 休息保存后刷新：同意不重弹（declined 保持）、标题「继续旅程」、余火/检查点/设置保留、继续旅程回到检查点；
- 清档：确认弹窗取消保留存档；确认后 localStorage/同意键清空、存档重置、广告服务释放、回到标题并弹同意；
- 浏览器内 v1 旧档（4 技能、`first_blood`、`maxCombo=6`、旧 ads）迁移：独立同意键 `granted` 覆盖 `save.consent=declined`、版本→2、保留旧技能/余火、自动补发 `flame_whirl`+`fire_lance`、旧 ads 填默认、设置保留（经解锁揭示后进入游戏）。

### 3.4 H5 自报偏差的 QA 判定

| H5 自报偏差 | QA 独立核实 | QA 判定 |
|---|---|---|
| 旧 `tests/e2e/run-e2e.js`（v1 28 项）与 `tests/qa/qa-*.js` 未迁移 | 复跑旧 `run-e2e.js`：前 14 项完成 3 通过 / 11 失败，第 15 项 C14 进行中后停止（A1、A3、B8b 过；失败多为旧 4 技能/50% 复活/1.5s/180s/Mock 覆盖层/旧选择器预期）；旧 `qa-ad-policy.js`：0/7 tests、2/30 checks（旧 export/Mock/180s 假设）。**但**新 v1.1 套件（unit 185/ad-flows 64/layout 24/perf 29/playthrough 2 端/store 27）+ QA 独立探针（core 91/browser 56/extra 8）覆盖核心与关键 UI 回归，未发现由此漏出的产品缺陷 | **非阻塞 P2（测试债）**：非产品缺陷；旧脚本保留作 v1 参考合理，但建议 Wave 2/后续迁移旧 E2E 的殿堂/设置/清档/长流程断言，避免回归覆盖依赖历史手工记录；本轮不阻塞 |
| 模拟通关 `kills=9` vs PRD §1.5「11 击杀」 | 实跑 sim `kills=9`；浏览器双端 `kills=11`（rests 2 次重清）；`config.world.enemySpawns` 7 个普通/精英 + Boss = 8；PRD 表构成 3+4+1=8 与「11」自身不一致；PRD §6.2 C7 验收命令未断言 kills=11 | **非阻塞 P3（口径/文档）**：不影响通关/解锁/0 死亡；建议 PM 修正 PRD §1.5 文字（8 配置/9 模拟/11 浏览器重清）或在验收口径明确计数规则 |
| P1 可选「余火庇护」未做 | `src/config.js` 有 `player.asylum`、存档有 `settings.asylum`；无 UI 入口/无效果实现/无残留文案（grep 仅 config/storage/unit 测试） | **非阻塞 P3（范围说明）**：PRD 明示可选 P1、不阻塞；已预留字段；owner 可决定后续小版本补做 |
| 法务/UED 文档 2.5s/15s/3s 占位未同步 | 代码/文案按 lead 裁定实跑：重燃 3.0s、常规 60%+2.0s、冷却 20s、加载超时 8000ms；源码与候选包扫描无 `2.5 秒/15 秒/180 秒/10 秒` 文案；法务 §4.4/UED 文档仍留旧占位（非 QA/研发修改范围） | **非阻塞 P2（文档同步）**：不影响游戏内行为与候选包；提审/法务终稿前必须由法务/UED 同步文档；外部门禁项 |
| 真实 TapTap 宿主未验证 | 仅 fake `window.tap`（QA 独立与研发脚本）+ 适配器单测；本机无 TapTap 客户端/真机/广告位/填充 | **外部未覆盖项（非阻塞本轮内部验收；为提审/上线硬门禁）**：需真机/宿主联调、平台广告能力开通、隐私声明更新、广告位审批、真实填充/时长/onError 留证；不得以 fake 结果冒充真机通过 |

---

## 4. 缺陷与观察项摘要（详见 `docs/qa-bug-list.md` 的 v1.1 段）

**未发现 P0/P1 产品缺陷；P2 4 项（BUG-V11-01/02/03/06）、P3 观察/范围说明 2 项（BUG-V11-04/05）+ 外部未覆盖 1 项（OBS-V11-07）。**

| 编号 | 级别 | 摘要 | 状态/QA 判定 |
|---|---|---|---|
| **BUG-V11-01** | **P2（非阻塞观察，建议提审前修复或明确口径）** | `hurtInvuln`（PRD 受击无敌 0.60s）只在 `Player.receiveAttack` 赋值/倒计时，入口仅检查 `invuln`/`reviveInvuln`（`src/game/player.js:798`），0.6s 内再次受击仍命中（10 伤害后紧接第二击 10→余温后 8，hp 110→102，outcome=hit 非 invulnerable）。v1 已同样未检查（旧 0.42s），非 v1.1 回归；不影响所有必跑套件与无广告通关（sim deaths=0）。 | Open / P2；建议 `receiveAttack` 增加 `hurtInvuln > 0` 免伤分支并同步 warmth 测试/PRD 口径；或若仅作视觉表现则修订 PRD 措辞。不阻塞本轮候选包验收，但应在提审前处理/确认 |
| **BUG-V11-02** | **P2（非阻塞观察，统计准确性）** | 祭坛面板打开且已装填后，`startCooldownTicker` 每 500ms 调用 `populateBonfire`（`ui.js:1080`），`populateBonfire` 每次在 armed 态执行 `analytics.track('ad_offer_show', {placement:'altar_blessing'})`（`ui.js:1709`）；QA 实测面板静置 1.7s `ad_offer_show` 增加 3（12→15，无用户操作）。导致本地广告「展示」/成功率口径对祝祷重复计数。 | Open / P2；建议按面板打开/状态变化只上报一次（如死亡面板 ticker 用 trackOffer=false），冷却 tick 不上报；不影响玩法/合规/发奖 |
| **BUG-V11-03** | **P2（测试债，非产品缺陷）** | 旧 v1 `tests/e2e/run-e2e.js`（28 项）与 `tests/qa/qa-ad-policy.js` 未迁移，对 v1.1 运行失败（旧断言 4 技能/50%/1.5s/180s/Mock 覆盖层等）；旧 E2E 中殿堂/设置/清档/长流程被新套件部分替代但未完整迁移。QA 独立探针已验证这些 UI 路径当前功能正常（8/8）。 | Open / P2 测试债；建议后续迁移旧断言或归档旧脚本并补齐回归映射；不阻塞本轮验收 |
| **BUG-V11-04** | **P3（口径/文档）** | 模拟 `kills=9` 与 PRD §1.5「11 击杀」不一致；PRD 表构成 3+4+1=8 与 11 自相矛盾；浏览器双端实际 `kills=11`（含休息重清）。 | Open / P3；建议 PM 修订 PRD 文字/计数口径；不影响通关/解锁/无广告验收 |
| **BUG-V11-05** | **P3（范围说明，非缺陷）** | 可选 P1「余火庇护（asylum）」未实现：config/存档预留字段，无 UI/效果；无残留文案；PRD 明示可选不阻塞。 | Accepted / P3；owner 决定是否后续补做 |
| **BUG-V11-06** | **P2（外部/文档同步）** | 法务 §4.4/UED 仍留 2.5s/15s/3s 旧占位；游戏与候选包已按 lead 裁定 3.0s/20s/8000ms 且文案/行为一致；源码/候选包扫描无旧时长文案。 | Open / P2 外部文档同步；提审前法务/UED 终稿必须同步；不影响本轮验收 |
| **OBS-V11-07** | **P3（外部未覆盖）** | 真机/真实 TapTap 宿主/平台开通/广告位审批/隐私声明/提审/真人时长手感：本机无法验证；fake tap 仅证协议与降级逻辑。 | 外部未覆盖项（非缺陷）；作为上线门禁，不纳入本轮通过范围 |

> 说明：另有已确认按规格实现的观察（不列缺陷）：`drop_protect` 回祭坛不视为休息/放弃、保留临时祝祷（PRD「持续到下次休息或放弃回祭坛」字面一致，已在 `06-implementation.md §6.10` 记录，建议法务终稿确认措辞）；开发构建无 `window.tap` 时 UI 显式选 Mock（仅开发/测试，带本地测试标识），`createAdService('auto')` 本身无宿主返回 Null 且商店候选包物理剔除 Mock（已独立验证），不违反商店红线。

---

## 5. 未覆盖外部项与限制

1. **真实 TapTap 宿主/真实广告**：无 TapTap 客户端/PC 宿主/真机/广告位填充；`window.tap.createRewardedVideoAd({})` 真实返回形态、广告时长、`onClose`/`onError` 真机参数、后台切换/来电/弱网、`destroy` 真机行为、广告填充与收益均**未验证**；仅 fake `window.tap` + 适配器单测。平台侧 app 1187769 广告能力开通、隐私声明、广告位审批、提审/发布为 owner/运营/法务动作，本轮未执行。
2. **真机/多机型**：无 iOS/Android 真机/模拟器；刘海机真实 `env(safe-area-inset-*)`、真实多点触控/手势冲突、WebView 性能/发热/内存、音频实际听感（headless `--mute-audio`）未验证；仅 headless Chrome 844×390/667×375/1280×720 与真实 CDP touch/PointerEvent 验证。
3. **性能口径**：Chrome headless=new + `--disable-gpu` 软件渲染，perf avg≈60.2–60.7 不代表真机 GPU/低端设备；`playthrough` 移动端快照 fps=54 为运行中采样（perf 专用采样 60.3）；LOD `fx.setQuality` 接口存在但未自动触发（实测未掉帧）；长时压力/真实连点/发热未测。
4. **真人体验**：30–45 分钟通关时长、难度曲线/手感/挫败感仅模拟数据（simTime=26.8s 倍速；浏览器通关 60s 脚本操作），无真人试玩；PRD 的「11 击杀」口径需 PM 澄清（见 BUG-V11-04）。
5. **测试覆盖限制**：旧 v1 E2E/QA 脚本未迁移（BUG-V11-03）；QA 独立探针为一次性脚本（未入库，只入库日志/JSON）；受控状态布置用于部分流程（移动玩家/压低血量/指定 Boss 血量/时间戳受控推进），与真实游玩路径在报告中已逐项注明；真实网络/隐私权限审计基于浏览器 Network/源码扫描（H5 自身零外网请求，平台广告组件未真机审计）。
6. **其他**：未改 `games/xiaoxiaoxingqiu/**`；未上传 TapTap/未提审/未发布/未改平台后台；未改活动/运营内容。

---

## 6. 证据文件清单（`games/ashen-vow/tests/qa/v11/`）

| 文件 | 内容 |
|---|---|
| `qa-unit.log` | 独立单测 185/185（exit 0，1127.8ms） |
| `qa-sim.log` | 独立模拟通关（exit 0，victory/deaths=0/kills=9/6 技能/boss phase2） |
| `qa-pt-desktop.log`、`qa-pt-mobile.log` | 独立浏览器无广告通关（1280×720 granted / 844×390 declined），含 verdict JSON |
| `qa-ad-flows.log` | 独立广告全流程 fake tap 64/64（exit 0） |
| `qa-layout-audit.log` | 独立三档布局审计 24/24（exit 0） |
| `qa-perf-mobile.log`、`qa-perf-mobile-results.json` | 独立性能/移动端 29/29、6 场景 FPS、bootMs、清理校验 |
| `qa-store-v11-smoke.log`、`qa-old-store-smoke.log` | 候选包 27/27；旧归档 19/19 |
| `qa-old-build-guard.log` | 旧构建脚本冻结保护（exit 1 预期拒绝） |
| `qa-old-run-e2e.log`、`qa-old-qa-ad-policy.log` | 旧 v1 脚本对 v1.1 运行结果（测试债证据；旧 run-e2e 前 14 项完成：3 过/11 败，第 15 项 C14 进行中后停止） |
| `qa-probe-core.log`、`qa-probe-core.json` | QA 独立核心探针 91 项/90 过/1 败（BUG-V11-01） |
| `qa-probe-browser.log`、`qa-probe-browser.json` | QA 独立浏览器探针 56/56（含自建 fake window.tap、商店正式包/临时副本、844/667 布局与摇杆） |
| `qa-probe-extra.log`、`qa-probe-extra.json` | QA 补充探针 8/8（教学/殿堂/设置/存档刷新/清档/旧档迁移） |
| `qa-scan.log` | 环境、源码副本一致性、候选包/旧归档哈希与结构、禁用词扫描、旧构建保护输出 |

> QA 探针源码位于 `/tmp/qa-probes/*.js`（临时副本环境，未入库；仅将真实日志/JSON 写入仓库允许范围 `tests/qa/v11/qa-*`）。H5 研发自测日志 `tests/qa/v11/unit-v11.log` 等未被覆盖或修改。

---

## 7. 本轮 QA 验收结论与后续建议

- **通过（内部/候选包范围）**：v1.1 代码与 `release/taptap-v1.1/ashen-vow-h5-v1.1.zip` 在本地 headless Chrome + fake `window.tap` 口径下满足 lead 裁定与 PRD 的 P0/P1 验收项；摇杆/键位、普攻与技能区分/6 技能/特效、难度爽感/重燃、三广告点位与真实宿主适配（协议/降级）、无广告通关、商店候选包无 Mock/无后门、旧归档保护均经真实运行与 QA 独立探针验证通过；旧构建脚本冻结有效。P0=0、P1=0，无阻塞缺陷。
- **非阻塞待办（建议排期）**：① BUG-V11-01 `hurtInvuln` 行为（建议提审前修复或书面确认口径）；② BUG-V11-02 祭坛 `ad_offer_show` 去重（数据准确性）；③ BUG-V11-03 迁移旧 v1 E2E/QA 脚本补齐回归映射；④ BUG-V11-04/05/06 文档/口径同步（PM/法务/UED）；⑤ 旧归档与候选包保持当前 hash 对应提交 `fca3e9b`，若后续源码/包有任何改动，本报告结论失效需重跑受影响套件。
- **不构成上线/提审结论**：真实 TapTap 宿主/真机/广告填充/平台广告能力开通/隐私声明/广告位审批/提审/真人体验均未闭环；本轮 QA 未上传 TapTap、未提交审核、未发布、未改平台后台与活动。上述外部门禁完成前，不得将本报告作为“可上线”依据。

---

*本报告所有结论由 2026-12-21 QA 独立实际运行支撑；证据日志见 `games/ashen-vow/tests/qa/v11/qa-*`，缺陷明细见 `docs/qa-bug-list.md` v1.1 段。*
