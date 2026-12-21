# 《余火誓约》v1.1「爽快觉醒版」· QA 独立验收报告（Wave 3 · 修复回归更新 f0f87fc）

- 版本：v1.1（开发代号 `ashen-vow-v1.1`）
- 角色：QA 测试工程师（独立验收与缺陷修复回归；**只读源码/测试/构建脚本/候选包**，仅写本报告、`docs/qa-bug-list.md` 与 `tests/qa/v11/qa-*` 证据）
- 日期：2026-12-21（Asia/Shanghai；修复回归更新）
- 仓库工作树：`/Users/tinyblur/orca/projects/taptap`
- **验收基线 commit：`f0f87fc22647261ef6cd5b0a80127d429550b432`**（`研发: 修复 BUG-V11-01 受击无敌与 BUG-V11-02 广告展示重复上报，重建 v1.1 候选包`，父 `7aca27b` = QA Wave3 报告基线）
- 历史基线（保留于 §8）：`fca3e9b2cb28e6955d609c4382caa6653e365ba5`（源码/候选包初版）与 `7aca27b`（QA Wave3 报告/证据提交）
- 依据文档：`docs/v1.1/00-lead-plan.md`、`01-prd.md`、`02-ued-mobile-controls.md`、`03-art-vfx.md`、`04-compliance-ads.md`、`05-ops-ads-plan.md`、`06-impl-plan.md`、`06-implementation.md`（含 §8 修复说明）、`07-qa-plan.md`、`tests/qa/v11/*.log`、`release/taptap-v1.1/{README.md,build-info.json}` 及 lead 对 Wave1 冲突的裁定（3.0s 重燃 / 60%+2.0s 常规 / 20s 冷却 / 8000ms 加载超时 / 5·2+1·2·1 限次 / 首启 60s 会话+持久化最严口径 / 独立同意键 `ashen_vow_consent_v1`）
- **状态说明**：本报告为 f0f87fc 修复后的最终验收口径。旧 Wave3 基线（fca3e9b/7aca27b，候选包 `f5fc5c61…6a1b88`）的原始结果与当时 Open 的 BUG-V11-01/02 记录保留在 §8，便于追溯；本轮所有新结论均由本 Bot 在 2026-12-21 独立实际运行支撑，未引用未跑数据。

---

## 0. 结论摘要

**结论：v1.1 代码与 `release/taptap-v1.1/` 候选包（f0f87fc 重建版）通过本轮 QA 独立内部验收（P0 = 0、P1 = 0，无阻塞缺陷）。**
原 P2 观察项 **BUG-V11-01（hurtInvuln）与 BUG-V11-02（ad_offer_show 重复上报）已由 H5 在 `f0f87fc` 修复，并经本次 QA 独立回归通过（Closed）**；剩余非阻塞项为 BUG-V11-03（测试债）、BUG-V11-06（文档同步）两项 P2，BUG-V11-04/05 两项 P3 与 OBS-V11-07/08/09 观察/外部项（见 §4）。
该结论**不含**真实 TapTap 宿主/广告填充、真机/多机型、平台广告能力开通、平台隐私声明、广告位审批与提审，也**不构成“可上线/可提审”结论**。

| 项目 | 本次真实结果（f0f87fc） | 旧 Wave3 历史（fca3e9b，见 §8） |
|---|---|---|
| 必跑验收命令 | **9/9 通过**（unit、sim、playthrough×2、ad-flows、layout-audit、perf-mobile、store-v11-smoke、旧 store-smoke）；旧 build 保护 exit 1 预期；`build --check-archive` exit 0 | 9/9 通过（旧包） |
| 单测 | **188/188** pass，exit 0（1.0s；新增 3 个 BUG-V11-01 用例） | 185/185 |
| 模拟无广告通关 | exit 0；`victory=true`、`deaths=0`、6 技能全解锁、`adRevives=0`、Boss `phase=2`、`kills=9`、`simTime=26.1s` | 同（26.8s） |
| 浏览器无广告通关 | 桌面 1280×720 `granted`：`verdict=true`、6 技能、0 广告请求/点击、deaths=0、kills=11、bootMs=124、fps=60；移动 844×390 dpr2 `declined`：`verdict=true`、6 技能、0 广告事件、deaths=0、kills=11、bootMs=105、fps=56（首次独立跑因 headless 页面 visibilitychange 自动暂停而重跑通过；见 §5） | verdict=true；bootMs 135/105、fps 60/54 |
| 广告全流程（fake `window.tap`） | **pass=69 / fail=0**（含 BUG-V11-01 2 条浏览器断言 + BUG-V11-02 3 条去重断言） | 64/64 |
| 布局/性能/商店包 | layout `24/24`；perf `29/29`（6 场景 avg 60.2–60.5、minBucket 均 60、bootMs 100–120ms）；store-v11 `27/27`；旧 store `19/19` | 同口径全过（旧包） |
| 独立交叉验证（QA 自写） | 核心探针 **102/102**（BUG-V11-01 专项 12 项全过）；浏览器探针 **56/56**；广告展示回归探针 **10/10**；补充探针 **8/8** | core 90/91（唯一失败=Bug-V11-01）、browser 56/56、extra 8/8 |
| 新候选包 | **185,473 B**，SHA-256 **`958258934d7c425ec8f2cf6885c58b90747dbf55ddc63239632106395176eb3a`**；29 zip 项/21 文件；`unzip -t` 无错；无 Mock/本地测试/测试开关/`window.AshenVow`/`AV_STORE_RELEASE_QA`/「10 秒」；设置测试行整段移除；`build-info.json` 与实际一致 | 184,758 B，`f5fc5c61…6a1b88` |
| 旧归档 | `release/taptap-store/ashen-vow-h5-store.zip` SHA-256 仍 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`；`git diff` 为空；旧 build 冻结保护 exit 1 | 同 |
| 缺陷 | **未发现 P0/P1**；BUG-V11-01/02 **H5 已修复（f0f87fc）· QA 回归通过**；剩余 P2：BUG-V11-03（测试债）、BUG-V11-06（文档）；P3：BUG-V11-04、BUG-V11-05；观察/外部：OBS-V11-07/08/09 | 当时 P2：01/02/03/06；P3：04/05；外部 07 |

---

## 1. 环境、基线 commit 与运行方式

| 项 | 实测值 |
|---|---|
| 系统 / CPU | macOS 27.2.1 / Apple M4（Chrome headless `--disable-gpu` 软件渲染，不代表真机） |
| 运行时 | Node **v25.9.0**、Python 3.12.4、Google Chrome **159.0.8154.112** |
| 验收基线 | `f0f87fc22647261ef6cd5b0a80127d429550b432`（验收期间无源码变更；父 `7aca27b`） |
| 源码一致性 | 本 Bot bash 沙箱禁止写仓库截图/结果文件，需写文件脚本在源码一致临时副本 `/tmp/qa-v11-regress` 运行；`diff -qr` 核对 `src/ index.html css/ scripts/ tests/e2e/ tests/unit/` 与仓库 **0 差异**（见 `qa-regress-scan.log`）。源码/候选包/构建脚本只读；仅回写 `docs/` 与 `tests/qa/v11/qa-regress-*` 证据。旧 `qa-*` Wave3 证据保留未覆盖 |
| 端口/清理 | 全套件串行执行、自有端口；perf-mobile 清理 `cleaned:true`×3；QA 探针自建端口 8200–8210/9490–9496，结束关闭 Chrome/静态服务器。首次 pt-mobile 独立跑因 headless 页面 visibilitychange 自动暂停而超时（无产品异常），清理后重跑 exit 0，详见 §5 |
| 真实性声明 | 以下数字全部来自本次真实 stdout/JSON（日志见 §6）；未运行项/外部受限项如实标注；未把 fake `window.tap` 结果写成真机通过 |

---

## 2. 逐项验收命令与真实结果（f0f87fc）

> 以下命令均在 `games/ashen-vow/`（实际为其源码一致的临时副本 `/tmp/qa-v11-regress`）执行；完整日志已复制为 `tests/qa/v11/qa-regress-*.log`。

### 2.1 汇总表

| # | 命令 | 退出码 | 耗时 | 真实结果摘要 | QA 证据文件 |
|---|---|---|---|---|---|
| 1 | `node --test tests/unit/*.test.js` | **0** | 1.0s（1018.2ms） | **tests 188 / pass 188 / fail 0 / skipped 0**（6 文件；较 Wave3 185 新增 3 个 BUG-V11-01 专项用例） | `qa-regress-unit.log` |
| 2 | `node tests/qa/sim-playthrough.js` | **0** | <1s | `victory=true`、`simTime=26.1`、`kills=9`、`deaths=0`、`rests=2`、`maxCombo=12`、`adRevives=0`、`adDropProtects=0`、`adAltarBlessings=0`、`hitsTaken=2`、6 技能全解锁、`passives=[ember_heart]`、Boss `{hp:0,maxHp:330,dead:true,phase:2}`、`bossDefeats=1`、`totalSoulsEarned=342` | `qa-regress-sim.log` |
| 3 | `node tests/e2e/playthrough.js 1280 720 0 granted` | **0** | 59s | `verdict=true`、`skills6=true`、`noAdEvents=true`、`deathsOk=true`、`adRequests=0`、`adClicks=0`、`bootMs=124`、`fps=60`、`kills=11`、`deaths=0`、`bossDefeated=true`、`pageErrors=[]`、`consoleErrors=[]`；6 技能、成就 7、技能全解锁 | `qa-regress-pt-desktop.log` |
| 4 | `node tests/e2e/playthrough.js 844 390 1 declined`（首次 flake 后重跑） | **0** | ≈40s | `verdict=true`、`skills6=true`、`noAdEvents=true`、`deathsOk=true`、`adRequests=0`、`adClicks=0`、`bootMs=105`、`fps=56`（快照值；perf 采样 60.2–60.4）、`kills=11`、`deaths=0`、`bossDefeated=true`、`pageErrors=[]`、`consoleErrors=[]` | `qa-regress-pt-mobile.log` |
| 5 | `node tests/e2e/ad-flows.js all`（fake `window.tap`） | **0** | 63s | **pass=69 / fail=0**（较 64 新增 5 条：BUG-V11-01 浏览器 2 条 + BUG-V11-02 死亡/祭坛去重 3 条）；覆盖同意/拒绝/无宿主、60s 双口径、450ms 防误触、常规复活 60%+2s、降级、重燃、Boss 保留血量阶段、守护/祝祷、频控、撤回、触屏/摇杆等 | `qa-regress-ad-flows.log` |
| 6 | `node tests/e2e/layout-audit.js` | **0** | 33s | **pass=24 / fail=0**（三档 1280×720/844×390/667×375 布局/按钮/无键帽/普攻≥1.4×） | `qa-regress-layout-audit.log` |
| 7 | `node tests/e2e/perf-mobile.js` | **0** | 44s | **pass=29 / fail=0**；bootMs：1280×720 120ms、844×390 100ms、667×375 109ms；场景 avg/minBucket/app：桌面 标题 60.5/60/60、6 技能 60.2/60/60、Boss P2 60.2/60/60；844 dpr2 待机 60.4/60/60、6 技能 60.2/60/60、Boss P2 60.3/60/60；frameMsAvg=16.7；清理 `cleaned:true`×3（与修复前同量级，无渲染/粒子改动） | `qa-regress-perf-mobile.log`、`qa-regress-perf-mobile-results.json` |
| 8 | `node tests/e2e/store-v11-smoke.js` | **0** | 26s | **pass=27 / fail=0**（针对新候选包静态门禁/无宿主/fake window.tap 全路径复验） | `qa-regress-store-v11-smoke.log` |
| 9 | `node tests/e2e/store-smoke.js`（旧归档） | **0** | 27s | **pass=19 / fail=0**（旧 `release/taptap-store/ashen-vow` 语义保持） | `qa-regress-old-store-smoke.log` |
| 10 | `node scripts/build-store-package.js`（冻结保护） | **1（预期）** | <1s | `已冻结：…禁止重建 release/taptap-store/。` + 提示新脚本；未动旧归档 | `qa-regress-old-build-guard.log` |
| 11 | `node scripts/build-taptap-v1.1-package.js --check-archive`（在临时副本运行，避免覆盖仓库候选包） | **0** | <1s | 21 文件；zip 185,473 B；旧归档 `unchanged:true`；重建 zip 在临时副本因 zip 元数据（时间戳）哈希为 `7f0a8491…`，与仓库候选包解压内容 `diff -qr` **完全一致**；仓库候选包哈希仍以 `95825893…6eb3a`（见 §2.2）为准 | `qa-regress-build.log` |

> 第 10 项 exit 1 是冻结保护设计预期，不是失败。首次 pt-mobile 独立跑（在套件串行脚本内）因 headless 页面 `visibilitychange` 触发自动暂停、脚本未处理 pause 覆盖层而超时（mode=paused/overlay=pause，无页面异常），清理后单独重跑 exit 0、verdict=true（见 §5 限制）。

### 2.2 候选包、旧归档与文案扫描（真实命令）

- **新候选包（仓库 `release/taptap-v1.1/`，commit f0f87fc）**：`ashen-vow-h5-v1.1.zip` **185,473 B**，SHA-256 **`958258934d7c425ec8f2cf6885c58b90747dbf55ddc63239632106395176eb3a`**；`unzip -t` 无错；zip 29 项 / 21 文件（顶层仅 `ashen-vow/`）；`build-info.json` 的 `zip.sha256/bytes/fileCount=21/excluded=["src/core/mock-ad.js"]` 与实际一致；`oldArchive.unchanged=true`。
- **旧归档**：`release/taptap-store/ashen-vow-h5-store.zip` SHA-256 仍 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`；`git diff HEAD -- release/taptap-store` 为空；旧 build 脚本冻结 exit 1。
- **候选包禁止词扫描**：`grep -rnE "10 秒|固定 10|免费领取|点击即得|必得|必过|MockAdService|mock-ad|本地测试|测试占位|测试广告|AV_STORE_RELEASE_QA|window.AshenVow|setting-ad-mode|无广告"` 全包**唯一命中**为法务要求保留的历史说明 `index.html:358「历史版本 v1（无广告版）在含广告版本生效后由本版本替代。」`（合规允许）；候选包内无游戏文案/按钮/README 违禁词；无 `2.5 秒/15 秒/180 秒/10 秒` 文案；`src/main.js` 无 `AshenVow`/`AV_STORE_RELEASE_QA`/`__AV_DEV_HANDLE__`；无 `mock-ad.js`/`setting-ad-mode` script；CSS 不再一刀切隐藏同意/广告/隐私入口。
- **开发构建（index/src）**：违禁广告文案「10 秒/免费领取/点击即得/必得/必过」`NO_MATCH`；Mock/本地测试/占位仅在开发专用 `src/core/mock-ad.js`、开发分支/设置行与法务历史句，均在商店构建剔除/替换（候选包扫描已证）。
- 完整输出：`tests/qa/v11/qa-regress-scan.log`。

---

## 3. 独立交叉验证与修复回归（不是只跑研发断言）

QA 独立探针（原文件位于 `/tmp/qa-probes-regress/`，日志/JSON 已复制为 `tests/qa/v11/qa-regress-probe-*`）；不修改源码、不复用研发 fake tap 脚本。本轮探针针对 f0f87fc 新源码重新运行。

### 3.1 核心逻辑探针（Node，真实 `Game/Player/Enemy/Progression/AdPolicy/TapTapAdService`）

**结果：102 项检查全部通过（102/102）**；日志 `qa-regress-probe-core.log` / `.json`。

- **BUG-V11-01 独立回归（全部通过，12 项专项）**：
  - 首击 10 伤害：`hp 120→110`、`hurtInvuln=0.60`、`warmthTimer=2.5`/`warmthCounterAvailable=true`、进入 hitstun、hitsTaken+1。
  - 0.60s 内紧接第二击：返回 `outcome='invulnerable'`、`damage=0`、`hurtInvuln:true`；hp 仍 110；**不刷新/不触发余温**（warmthTimer 仍 2.5、counter 仍 true）；**不重置硬直**（state=hitstun、action.t 不变且 action 对象保持）；**不击退**（x 保持首击后位置）；hitsTaken 仍 1；`hurtInvuln` 仍 0.60 不被刷新。
  - 0.583s（35 帧）仍 `invulnerable`/0 伤害；0.617s（37 帧）后恢复命中：受余温 ×0.8 → 伤害 8、hp 110→102、重新进入 0.60s 无敌、余温刷新 2.5s。
  - 60fps 边界：35/60 帧仍 invulnerable；36/60 帧 float-snap 后 `hurtInvuln===0` 且命中生效（8 伤害）。
  - `game.enemyStrike` 真实路径：首击 hit 10 → hp 110；立即第二击 invulnerable 0 → hp 110；0.61s 后 hit 8 → hp 102。
  - 优先级：death→`dead`（即使 hurtInvuln>0）；全局 `invuln`→`invulnerable` 0；闪避 i 帧→`dodged` 0；弹反窗口→`parried` 0；按住格挡→`blocked` 削血 3（floor 20×0.15）且耗精力 15、hp 117；精力不足破防仍 `hit`+`guardBroken`+伤害 13+hitstun+设置 hurtInvuln，紧接下一击 invulnerable 0。
  - 其余 90 项检查（PRD 全量数值、旧档迁移/补发、连击 1/1.08/1.15/1.25、破防 1.35、处决、余温（按新语义推进 0.60s 后仍 2.5s×0.8）、击杀回复、余火堆合并/半径 46、复活/守护/祝祷/重燃 3/4/5 与第 6 次 run_limit、Boss 2+1、Boss parity/P1 不可跳过 P2、`TapTapAdService` 协议/超时/幂等/destroy、`createAdService auto` 无宿主不回退 Mock、6 技能/灼烧/FX 等）全部保持通过。
- **旧 Wave3 失败项关闭**：`hurtInvuln 0.60s blocks immediate follow-up damage` 由 FAIL 转为 PASS。

### 3.2 浏览器独立探针（真 Chrome/CDP，QA 自建 fake `window.tap` 预注入）

**结果：56 项检查全部通过（56/56）**；日志 `qa-regress-probe-browser.log` / `.json`（对 f0f87fc 全量复跑）：
- 同意/拒绝/撤回与独立同意键、旧档无同意键重弹、无宿主 hidden、0 预创建/预加载/预展示；60s 会话+持久化双口径；450ms 防误触/无默认聚焦/无自动请求；isEnded=true 复活（hp72/满精力/2s/runRevives=1）、isEnded=false/onError/缺参/字符串均不发奖留死亡页写冷却；重燃 3 次满血满精力 3s/清 projectiles+delayedAoes/不补药瓶/stats.rekindles=1；守护余火返还 16/无尸体/runDropProtects=1；祝祷 +15%/×0.9/used=1/chip/rest 重置/放弃清除/复活保留；844×390 与 667×375 布局无重叠/无键帽/≥44/普攻≥1.4×/中央 55% 视野、摇杆死区 5px/20px/40px、松手复位、多点摇杆+普攻、pointercancel/blur 归零；商店正式包/临时副本有 tap 与无 tap 路径。
- 祭坛面板旧 INFO 观察（Wave3 为 1.7s +3）本轮为 **1.7s delta=0**（`offersBefore=6, offersAfter=6`）。

### 3.3 广告展示去重专项回归探针（BUG-V11-02，QA 独立）

**结果：10 项检查全部通过（10/10）**；日志 `qa-regress-probe-ad-offer.log` / `.json`：

- **死亡面板（正常广告可用）**：打开时 `ad_offer_show` 恰好 +1（revive）+1（drop_protect，携带余火 20）且 eligible=true；静置 1.7s 总数/分项增量全 0；按钮可见/armed。
- **死亡面板（冷却中打开）**：打开时仅 revive 记录 1 次 eligible=false（drop 因携带 0 隐藏不记）；静置 0.6s 增量 0；按钮 disabled+reason=cooldown；清空冷却/刷新后按钮 enabled。
- **祭坛面板（正常打开）**：打开+静置 1.7s：`ad_offer_show` 总数/altar_blessing 各 +1、`blessing_offer_show:altar_blessing` +1、eligible +1；继续静置 1.7s 增量全 0；按钮 ready/armed。
- **祭坛关闭重开**：每次重新打开恰好再 +1（offer 与 blessing_offer_show 各 +1），静置 1.2s 不增加。
- **祭坛冷却中打开**：记录 1 次 `ad_offer_show` eligible=false（`blessing_offer_show` 不记），按钮禁用显示「广告冷却中，还剩 00:20」；静置 1.2s 不增加。
- **祭坛冷却→可用资格变化**：清零冷却后 ticker 刷新，恰好再 +1 `ad_offer_show`（eligible=true）与 +1 `blessing_offer_show`，按钮 ready/enabled；之后静置 1.3s 不再增加。
- **拒绝同意（隐藏）**：祭坛面板按钮 hidden，`ad_offer_show`/`blessing_offer_show` 增量均 0。
- **无页面异常**。
- **新观察 OBS-V11-08（P3）**：死亡面板在冷却中打开后，等待冷却到期（不重新死亡/不重新打开面板）时按钮变为 enabled，但 `ad_offer_show` 增量 0（deltaReady=0）；祭坛面板同类资格变化会补记 1 次 eligible=true。即死亡面板「冷却中→可用」这一资格变化不补记 offer（无重复上报；仅统计边缘少记一次），与祭坛处理不完全对称。非阻塞观察，详见 bug 清单。

### 3.4 补充浏览器探针（存档/界面回归）

**结果：8 项全部通过（8/8）**；日志 `qa-regress-probe-extra.log` / `.json`：桌面教学键盘说明含 A/D、J、1/2、空格、Esc；余火殿堂 4 tab（6 技能含未觉醒/被动/成就/碑文）与 Esc 恢复；设置声音/震动写存档；休息后刷新保留同意/检查点/余火/设置并可继续旅程；清档取消保留/确认清空并回同意；浏览器内 v1 旧档迁移（独立同意键 granted 覆盖 save.consent、v2、保留旧技能/余火、自动补发 `flame_whirl`+`fire_lance`、旧 ads 默认、设置保留）。

### 3.5 H5 自报偏差与旧项状态

| 项目 | QA 独立核实（f0f87fc） | QA 判定 |
|---|---|---|
| BUG-V11-01 `hurtInvuln` | 已修复；独立 core 12 项 + ad-flows 2 条浏览器断言全过；原 Wave3 失败转 PASS（证据 `qa-regress-probe-core.log`、`qa-regress-ad-flows.log`） | **Closed（H5 已修复 f0f87fc；QA 回归通过）** |
| BUG-V11-02 `ad_offer_show` | 已修复；独立 ad-offer 10/10 + 浏览器探针旧区间 delta 3→0 + ad-flows 3 条去重断言全过（证据 `qa-regress-probe-ad-offer.log`、`qa-regress-probe-browser.log`、`qa-regress-ad-flows.log`） | **Closed（H5 已修复 f0f87fc；QA 回归通过）**；新发现死亡面板资格变化少记见 OBS-V11-08(P3) |
| 旧 `run-e2e`/`qa-*` 未迁移 | 未迁移（本轮未改旧脚本）；旧跑失败为旧断言不匹配（Wave3 记录），新套件+fresh 探针覆盖关键路径 | **非阻塞 P2（测试债，BUG-V11-03 保持 Open）** |
| 模拟 `kills=9` vs PRD 11 | 仍为 kills=9（sim）/11（浏览器），PRD 表构成 3+4+1=8 自身不一致；不影响验收命令 | **非阻塞 P3（BUG-V11-04 保持 Open，PM 澄清）** |
| P1 可选「余火庇护」未做 | 仍仅 config/存档预留字段、无 UI/效果/残留文案；PRD 明示可选不阻塞 | **非阻塞 P3（BUG-V11-05 Accepted）** |
| UED/法务 2.5s/15s 占位 | 游戏/候选包按 lead 裁定且扫描无旧时长文案；法务/UED 文档仍留占位（非 QA/研发修改范围） | **非阻塞 P2 文档同步（BUG-V11-06 Open；提审前法务/UED 同步）** |
| 真实宿主未验证 | 本机无 TapTap 客户端/真机/广告位/填充；fake tap 仅验证协议与降级；另首次 headless pt-mobile 偶发 visibilitychange 暂停后重跑通过（测试环境不稳，非产品异常） | **外部未覆盖项（OBS-V11-07；上线/提审硬门禁）；headless 暂停观察记 OBS-V11-09 P3** |

---

## 4. 缺陷与观察项摘要（详见 `docs/qa-bug-list.md` v1.1 段）

**未发现 P0/P1 产品缺陷；BUG-V11-01/02 已修复并经 QA 回归通过（Closed）；剩余 P2 2 项、P3 2 项 + 观察/外部 3 项。**

| 编号 | 级别 | 摘要 | 状态/QA 判定 |
|---|---|---|---|
| **BUG-V11-01** | P2 → **已关闭** | `hurtInvuln` 0.60s 受击无敌修复并 QA 回归通过：首次命中 hp 120→110/`hurtInvuln=0.60`；0.60s 内第二击 invulnerable/0 伤害/不刷新余温/不重置硬直/不击退；0.583s 仍无敌、0.617s 恢复命中（8 伤害）、35/36 帧浮点边界正确；死亡/全局无敌/闪避/弹反/格挡/破防优先级保持；`enemyStrike` 路径生效。 | **Closed**（H5 修复 f0f87fc；QA 回归通过；证据 `qa-regress-probe-core.log`、`qa-regress-ad-flows.log`） |
| **BUG-V11-02** | P2 → **已关闭** | `ad_offer_show` ticker 重复上报修复并 QA 回归通过：死亡面板静置 1.7s 增量 0、祭坛打开+静置 1.7s 仅 +1（offer/altar/blessing_offer）、继续静置 1.7s 0、重开 +1、冷却中资格记录一次、冷却→可用仅 +1、隐藏不记；清空冷却不重复。 | **Closed**（H5 修复 f0f87fc；QA 回归通过；证据 `qa-regress-probe-ad-offer.log`、`qa-regress-ad-flows.log`、`qa-regress-probe-browser.log`） |
| **BUG-V11-03** | P2（测试债，非产品缺陷） | 旧 v1 `run-e2e.js`/`qa-ad-policy.js` 未迁移；本 Bot 独立探针已验证殿堂/设置/清档/旧档迁移等功能正常（extra 8/8）；新套件覆盖核心路径 | Open / P2；建议后续迁移或补齐回归映射；不阻塞本轮 |
| **BUG-V11-04** | P3（口径/文档） | 模拟 kills=9 vs PRD §1.5「11 击杀」；PRD 表构成 3+4+1=8 与 11 自身不一致；浏览器双端实际 11（rests 重清） | Open / P3；PM 澄清；不阻塞 |
| **BUG-V11-05** | P3（范围说明，非缺陷） | 可选 P1 余火庇护未实现：仅 config/存档预留字段，无 UI/效果/残留文案；PRD 明示可选不阻塞 | Accepted / P3；owner 决定后续 |
| **BUG-V11-06** | P2（外部文档同步） | 法务 §4.4/UED 仍有 2.5s/15s/3s 旧占位；游戏/候选包实际 3.0s/20s/8000ms 且无旧时长文案；提审前法务/UED 终稿同步 | Open / P2 文档；不阻塞本轮；外部/法务门禁 |
| **OBS-V11-08** | P3（新观察，统计口径边缘） | 死亡面板在冷却中打开后，等冷却到期按钮变 enabled 时不再补记一次 `ad_offer_show`（实测 deltaReady=0；祭坛同场景会补记 1 次 eligible=true）。无重复上报、无玩法/发奖/合规影响；仅统计边缘少记 1 次 eligible offer。 | Open / P3 非阻塞观察；可选把死亡面板 ticker 资格 ready 变化也按 death key 去重后补记一次（与祭坛对齐） |
| **OBS-V11-09** | P3（测试环境观察，非产品缺陷） | 本 Bot 首次独立跑 `playthrough.js 844 390 1 declined` 在约 25s 时页面因 headless 环境 `visibilitychange` 触发自动暂停（mode=paused/overlay=pause），脚本未处理 pause 覆盖层而等到超时；清理后重跑 exit 0/verdict=true，无页面异常与产品缺陷证据。 | Open / P3 测试脚本健壮性建议；可在 headless 禁用自动暂停或让 playthrough Bot 处理 pause 覆盖层；不阻塞（重跑通过） |
| **OBS-V11-07** | P3（外部未覆盖） | 真实 TapTap 宿主/fill/时长/onClose 真机形态、真机 iOS/Android/WebView/安全区、平台广告能力开通/隐私声明/广告位审批/提审、真人 30–45 分钟/手感、真机性能/发热未验证 | 外部未覆盖项；上线/提审硬门禁；不纳入本轮通过范围 |

---

## 5. 未覆盖外部项与限制

1. **真实 TapTap 宿主/真实广告**：无 TapTap 客户端/PC 宿主/真机/广告位填充；真实广告时长/`onClose` 形态/`onError`/`destroy`/切后台/弱网/填充收益均未验证；仅 fake `window.tap` + 适配器单测。平台 app 1187769 广告能力开通、隐私声明、广告位审批、提审/发布为 owner/运营/法务动作，本轮未执行。
2. **真机/多机型**：无 iOS/Android 真机/模拟器；刘海机真实 `env(safe-area-inset-*)`、真实多点触控/手势冲突、WebView 性能/发热/内存、音频实际听感未验证。
3. **性能口径**：headless Chrome + `--disable-gpu` 软件渲染；本次 perf 六场景 avg 60.2–60.5/minBucket 60，不代表真机 GPU/低端设备；开发自测曾记录一次全量串跑 1280 6 技能场景 55.2（单独复跑 60.1，属 headless 采样波动），QA 本次独立复跑未复现；`fx.setQuality` LOD 接口存在但未自动触发；长时压力/真实连点/发热未测。
4. **真人体验**：30–45 分钟通关时长、难度曲线/手感/挫败感仅模拟数据（simTime 26.1s 倍速；浏览器脚本 60s 操作），无真人试玩；PRD「11 击杀」口径需 PM 澄清（BUG-V11-04）。
5. **测试覆盖/环境限制**：旧 v1 E2E/QA 脚本未迁移（BUG-V11-03）；QA 探针为一次性脚本（未入库，只入库日志/JSON）；受控状态布置用于部分流程；首次 pt-mobile 独立跑因 headless 页面 `visibilitychange` 自动暂停而超时，清理后重跑通过（OBS-V11-09）；候选包 `--check-archive` 在临时副本重建的 zip 因时间戳元数据哈希不同（内容 `diff -qr` 完全一致），仓库候选包哈希以 commit f0f87fc 为准。
6. **其他**：未改 `games/xiaoxiaoxingqiu/**`；未上传 TapTap/未提审/未发布/未改平台后台；未改活动/运营内容。

---

## 6. 证据文件清单（`games/ashen-vow/tests/qa/v11/`）

**本次修复回归新增（qa-regress-\*）**：

| 文件 | 内容 |
|---|---|
| `qa-regress-unit.log` | 独立单测 188/188（exit 0，1018.2ms） |
| `qa-regress-sim.log` | 独立模拟通关（exit 0，victory/deaths=0/kills=9/simTime=26.1/6 技能/Boss phase2） |
| `qa-regress-pt-desktop.log`、`qa-regress-pt-mobile.log` | 独立浏览器无广告通关（1280×720 granted / 844×390 declined；后者首次 flake 后重跑通过） |
| `qa-regress-ad-flows.log` | 独立广告全流程 fake tap 69/69（exit 0；含 BUG-V11-01/02 新断言） |
| `qa-regress-layout-audit.log` | 独立三档布局审计 24/24（exit 0） |
| `qa-regress-perf-mobile.log`、`qa-regress-perf-mobile-results.json` | 独立性能/移动端 29/29、6 场景 FPS（60.2–60.5）、bootMs 100–120ms、清理校验 |
| `qa-regress-store-v11-smoke.log`、`qa-regress-old-store-smoke.log` | 新候选包 27/27；旧归档 19/19 |
| `qa-regress-old-build-guard.log` | 旧构建脚本冻结保护（exit 1 预期拒绝） |
| `qa-regress-build.log` | 临时副本 `build --check-archive` exit 0（21 文件/185,473B/旧归档未变） |
| `qa-regress-scan.log` | 环境/HEAD/源码副本一致性、候选包新哈希/结构/旧归档/扫描/旧构建保护/重建内容一致 |
| `qa-regress-probe-core.log`、`qa-regress-probe-core.json` | QA 独立核心探针 102/102（含 BUG-V11-01 专项 12 项） |
| `qa-regress-probe-browser.log`、`qa-regress-probe-browser.json` | QA 独立浏览器探针 56/56（自建 fake window.tap、商店正式包/临时副本、摇杆/布局、面板 1.7s delta=0） |
| `qa-regress-probe-ad-offer.log`、`qa-regress-probe-ad-offer.json` | 广告展示去重专项探针 10/10（死亡/祭坛静置、重开、冷却资格变化、隐藏；记录 OBS-V11-08 死亡面板 deltaReady=0） |
| `qa-regress-probe-extra.log`、`qa-regress-probe-extra.json` | QA 补充探针 8/8（教学/殿堂/设置/存档刷新/清档/旧档迁移） |

**旧 Wave3 证据（保留未覆盖，`qa-*` 历史）**：`qa-unit.log`、`qa-sim.log`、`qa-pt-desktop.log`、`qa-pt-mobile.log`、`qa-ad-flows.log`、`qa-layout-audit.log`、`qa-perf-mobile.log`/`.json`、`qa-store-v11-smoke.log`、`qa-old-store-smoke.log`、`qa-old-build-guard.log`、`qa-old-run-e2e.log`、`qa-old-qa-ad-policy.log`、`qa-probe-core.log`/`.json`、`qa-probe-browser.log`/`.json`、`qa-probe-extra.log`/`.json`、`qa-scan.log`（对应 §8 历史基线）。
研发自测日志 `tests/qa/v11/unit-v11.log` 等未被覆盖或修改。

---

## 7. 本轮 QA 验收结论与后续建议（f0f87fc）

- **通过（内部/候选包范围）**：v1.1 代码（`f0f87fc`）与 `release/taptap-v1.1/ashen-vow-h5-v1.1.zip`（185,473 B / SHA-256 `958258934d7c425ec8f2cf6885c58b90747dbf55ddc63239632106395176eb3a`）在本地 headless Chrome + fake `window.tap` 口径下通过本轮修复回归验收；P0=0、P1=0；原 P2 缺陷 BUG-V11-01、BUG-V11-02 已修复且经 QA 独立回归通过关闭；必跑命令全绿、独立探针 core 102/102/browser 56/56/ad-offer 10/10/extra 8/8；候选包无 Mock/无后门/无违禁文案，旧归档未变，旧 build 冻结有效。
- **剩余非阻塞项**：BUG-V11-03 旧 v1 脚本迁移（测试债）、BUG-V11-06 法务/UED 文档占位同步（提审前）、BUG-V11-04 kills 口径（PM）、BUG-V11-05 可选余火庇护（owner）；新观察 OBS-V11-08（死亡面板资格变化少记，统计边缘）、OBS-V11-09（headless pt-mobile 偶发 visibilitychange 自动暂停，重跑通过）；外部未覆盖项 OBS-V11-07（真实宿主/真机/平台/提审/真人体验）仍未闭环，**不构成“可上线/可提审”结论**。
- **后续**：若源码/候选包在此 commit 之后有任何改动，本报告对候选包哈希与测试结果失效，需重跑受影响套件（至少 unit、ad-flows、store-v11-smoke、build/scan 与独立核心/广告展示探针）；外部门禁（平台广告能力开通、隐私声明、广告位审批、真机留证、提审）按 owner/运营/法务排期执行；本轮 QA 未上传 TapTap、未提审、未发布、未改平台后台与活动。

---

## 8. 历史 Wave3 基线记录（fca3e9b / 7aca27b，保留追溯）

> 以下为修复前（commit `fca3e9b` 源码，报告/证据提交 `7aca27b`）的原始验收记录，已被 §0–§7 的 f0f87fc 修复回归更新取代；保留作历史对照，不用于当前候选包结论。

- **旧候选包**：`release/taptap-v1.1/ashen-vow-h5-v1.1.zip` **184,758 B**，SHA-256 `f5fc5c61b21d3aec9a60a8120f737d6609d583d2b7bbccc36d2177e4967a1b88`；旧归档 `95018b24…f962` 未变；旧 build 冻结 exit 1。
- **旧必跑结果**：unit 185/185；sim `victory=true/deaths=0/kills=9/simTime=26.8`；playthrough 桌面/移动 `verdict=true`（bootMs 135/105、fps 60/54、kills=11/deaths=0）；ad-flows 64/64；layout 24/24；perf 29/29（avg 60.2–60.7、bootMs 105–116ms）；store-v11 27/27；旧 store 19/19。
- **旧独立探针**：core 90/91（唯一失败 `hurtInvuln 0.60s`，即 BUG-V11-01）；browser 56/56（祭坛静置 1.7s `ad_offer_show` +3，即 BUG-V11-02）；extra 8/8。
- **当时缺陷状态**：BUG-V11-01 Open(P2)、BUG-V11-02 Open(P2)、BUG-V11-03 Open(P2 测试债)、BUG-V11-04 Open(P3)、BUG-V11-05 Accepted(P3)、BUG-V11-06 Open(P2 文档)、OBS-V11-07 外部未覆盖；当时结论为“通过本轮内部验收（P0=0/P1=0），P2/P3 非阻塞项待排期”。

---

*本报告（f0f87fc 修复回归版）所有结论由 2026-12-21 QA 独立实际运行支撑；证据日志见 `games/ashen-vow/tests/qa/v11/qa-regress-*`，旧 Wave3 证据与缺陷修复状态见 `docs/qa-bug-list.md` v1.1 段。*
