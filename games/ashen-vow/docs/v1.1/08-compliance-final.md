# 《余火誓约》v1.1「爽快觉醒版」· 最终合规复核报告（Wave 3）

- 出具：法务合规专员
- 日期：2026-12-21（Asia/Shanghai）
- 复核基线（最终）：**`d9679ee`**（`研发: 修复 UED 走查 P0-1/P1-1/P1-2/P1-3 及低风险 P2，重建 v1.1 候选包`；父 `3e1adbb` PM PRD 勘误、`18b3b5f` UED 走查）；最终候选包 **`ashen-vow-h5-v1.1.zip` 186,987 B / SHA-256 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`**；QA 最终回归 **`04286d7`**、UED 复查 **`9b9020c`**（`10-ued-final.md` §6）。
- 历史复核基线（保留于 §1–§7）：`f0f87fc`（`研发: 修复 BUG-V11-01 受击无敌与 BUG-V11-02 广告展示重复上报，重建 v1.1 候选包`；父 `7aca27b`），当时候选包 185,473 B / SHA-256 `958258934d7c425ec8f2cf6885c58b90747dbf55ddc63239632106395176eb3a`。
- 复核对象：`games/ashen-vow/` 源码、候选包 `release/taptap-v1.1/ashen-vow/` 与 `ashen-vow-h5-v1.1.zip`、`release/taptap-v1.1/{README.md,build-info.json}`、旧归档 `release/taptap-store/`（只读）
- 依据：`docs/v1.1/04-compliance-ads.md`（r2）、`00-lead-plan.md`、`01-prd.md`（3e1adbb）、`02-ued-mobile-controls.md`（r2 / 9b9020c）、`06-implementation.md`、`07-qa-report.md`（04286d7）、`10-ued-final.md`、`08` 任务卡（handoff `10-legal-final.md` 与最终增量复核任务卡）
- 复核方式：只读源码/包体/文档；为不改动仓库证据文件，测试在源码逐文件一致的临时副本执行（历史基线 `/tmp/legal-v11-check/ashen-vow`；最终基线 `/tmp/legal-v11-check2/ashen-vow`）；本机真实命令输出、静态扫描与逐字文本比对见 §7 与 §8；**未接触真实 TapTap 宿主/真机/广告位/平台后台**。
- 声明：本报告仅覆盖本轮源码与候选包在本地/fake `window.tap` 口径下的合规复核，**不代替真机联调、平台审核与 owner 授权**；未验证项与平台侧门禁在 §5/§6 如实列明，不写成已完成。

---

## 0. 结论摘要

**最终合规结论：有条件通过内部法务复核。**

> **最终基线更新（d9679ee，增量复核，详见 §8）**：H5 `d9679ee`（UED P0-1/P1-1/P1-2/P1-3 修复）与最终候选包 **`e2b17244…5df72`**（186,987 B）已完成增量复核；广告核心文件（`ads.js`/`config.js`/`storage.js`/`game.js`/`revive-fsm.js`）未改动，隐私政策 v1.0 仍与 `04` §4.2 逐字一致，候选包静态门禁/无 Mock/无后门/无违禁词、旧归档 hash 均未变；QA 最终回归 `04286d7`（unit 190/190、ad-flows 70/70、layout 88/88、store-v11-smoke 27/27、P0/P1=0、BUG-V11-07~10 Closed）与本报告独立复跑一致；**原「有条件通过内部法务复核」结论保持**，最终候选包为 `d9679ee` / `e2b17244…5df72`。平台侧硬门禁 G1–G9 仍全部未执行。

- 基于当前源码与 `release/taptap-v1.1/` 候选包、fake `window.tap` 与静态/文本核验：**未发现 P0/P1 合规阻断项**；`04-compliance-ads.md` §1.2 红线、§3 三入口、§4 文案、§5/§6 门禁的适用项均已落地并通过（详见 §1–§4）。
- **就代码/候选包合规维度，具备进入「owner 授权后上传/提审」流程的条件**；但**不等于可以直接上传或提审**——提审前必须完成 §5 平台侧硬门禁（owner 授权、app 1187769 广告能力开通、隐私声明由「不处理个人信息」更新并重审、商店文案/素材更新、真机联调等），并处理下列非阻塞观察项与 QA 回归收尾。
- **未通过项（P0/P1）：0 项。**
- **非阻塞观察/建议项（P2/P3，不阻断内部法务复核）**：
  1. **O1（P2，建议清理）**：候选包已无 `mock-ad.js`/`MockAdService`/本地测试 UI/`setting-ad-mode`/QA 句柄，但残留**不可达的死字段/死引用** `adSimMode`（`storage.js`、`ui.js`、`game.js`）与 `devMock`/`adModeWrap`（候选包 `ui.js`），无 UI、无行为、无法切换 Mock；建议提审前顺手清干净，避免静态审计误报（详见 §4.1）。
  2. **O2（已闭环/记录）**：历史复核基线 `f0f87fc` 的 QA 回归 commit **`7ad8637`** 已落盘（`07-qa-report.md` 基线 f0f87fc、候选包 `958258…6eb3a`、188/188、69/69、BUG-V11-01/02 关闭）；最终基线 `d9679ee` 的 QA 最终回归 **`04286d7`** 亦已落盘（190/190、70/70、layout 88/88、P0/P1=0、BUG-V11-07~10 Closed，详见 §8）；无遗留。
  3. **O3（外部未覆盖，上线硬门禁）**：真实 TapTap 宿主/真机、广告填充/时长/`onClose`/`onError` 形态、宿主权限与广告标识观察、未成年人能力、平台广告能力开通、平台隐私声明变更、广告位审批、提审/上线——均未执行，不得写成已验证（详见 §5）。
- **候选包核实值（最终基线 d9679ee）**：`ashen-vow-h5-v1.1.zip` **186,987 B**，SHA-256 **`e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`**（与 `build-info.json`/`README.md` 一致；21 文件 / 29 zip 项；`unzip -t` 无错）；旧归档 `ashen-vow-h5-store.zip` SHA-256 仍为 **`95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`**（未变）。历史基线 f0f87fc 候选包为 185,473 B / `958258934d…6eb3a`（保留于 §1–§7）。

### 0.1 结果统计（逐项明细见 §1–§4）

| 类别 | PASS | PASS（附非阻塞观察） | FAIL | N/A |
|---|---|---|---|---|
| 04 §1.2 红线（MUST 1–9 / NEVER 1–9） | 17 | 1（MUST-9 候选包无 Mock，附 O1 死字段残留） | 0 | 0 |
| 04 §3 三入口与状态机/频控 | 13 | 0 | 0 | 0 |
| 04 §4 文案（同意弹窗/隐私政策/死亡/祝祷/credits/教学/违禁词） | 10 | 0 | 0 | 0 |
| 04 §5/§6 门禁（同意/隐私/数据/候选包/旧归档/dev Mock 隔离） | 10 | 1（候选包无 Mock/无可用测试开关，附 O1 死字段残留） | 0 | 0 |
| 平台侧上线硬门禁（§5） | — | — | 0（内部代码项） | 外部待办（未执行） |

> 说明：平台侧门禁不参与「内部复核 PASS/FAIL」统计，单列为 §5 外部待办；本轮不执行任何平台写入。
> 上表为历史基线 f0f87fc（§1–§7）的复核统计；最终基线 d9679ee 的增量复核结论见 §8（原适用项全部保持 PASS，新增 UED 修复合规确认 PASS，P0/P1 FAIL=0）。

---

## 1. 对照 `04-compliance-ads.md` §1.2 红线逐项复核

> 历史复核记录说明：本节至 §7 为基线 `f0f87fc` 的复核记录（保留，便于追溯）；最终基线 `d9679ee` 的增量改动与复核结论见 §8。经 `git diff --name-only f0f87fc..d9679ee` 核对，广告核心文件（`src/core/ads.js`、`src/config.js`、`src/core/storage.js`、`src/game/game.js`、`src/core/revive-fsm.js`、`src/core/progression.js`）均未改动。

> 行号以源码/候选包当前基线 `f0f87fc` 为准；候选包与源码逻辑一致（差异仅为构建剔除开发块，见 §4.1 S8 与 §7 E13）。测试证据为本轮在临时副本上的真实运行结果（见 §7）。

### 1.1 必须（MUST）

| # | 红线要求 | 结论 | 证据（文件行/命令/测试） |
|---|---|---|---|
| M1 | 仅玩家主动点击带「广告/视频」标识入口触发；展示前告知奖励、450ms 防误触、不默认聚焦 | **PASS** | `src/config.js:352-392`（三入口 label/desc/rekindleDesc 均含「观看激励视频」与奖励说明）；`index.html:210-238`、`387-397`（`AD` 标识 + 奖励说明 + 免费按钮）；`src/ui/ui.js:930-970`（`deathArmed=false`、450ms 定时后 armed；`updateDeathScreen` 1062 起广告按钮 `disabled=!revCan`）、`ui.js:1109-1125`（`_bonfireArmed`/`requestRewarded` 校验）、`ui.js:452-453`（祭坛 450ms）；`src/core/ads.js:208-272`（仅 `showRewarded` 显式调用才 `load()/show()`，无自动调用）；全仓无 `.focus(`/`autofocus`/`autoplay`（`grep -rn "focus(" src index.html css` → `NO_FOCUS_CALL`）；`ad-flows` 69/69 含「同意按钮未默认聚焦」「死亡后 450ms 内点击不产生请求」「未点击前 0 创建/0 load/0 show」 |
| M2 | 仅 `onClose` 中 `res && res.isEnded === true` 发奖；幂等；失败/取消/无填充/超时/未看完不发奖、不扣次数/余火/药瓶/进度 | **PASS** | `src/core/ads.js:180-191`（`if (res && res.isEnded === true)` 才 `onSuccess`，否则 `onCancel`）；`ads.js:197-207`（`_finish` 单一 `settled` 幂等）、`ads.js:220-270`（8000ms 加载超时、load/show reject、onError 均 `onFail`）、`ads.js:273-283`（`destroy` 按取消结算）；`src/ui/ui.js:1173-1280`（`adSettled` 幂等、失败/取消不扣次数/资源、回死亡页或祭坛）；`ad-flows` 69/69 覆盖 `isEnded=false`/缺失/字符串 `"true"`/`onError(2004)`/`loadReject`/`showReject` 均不发奖且写 20s 冷却、不扣次数/资源；`store-v11-smoke` 27/27 覆盖候选包 `isEnded=false` 不发奖、`isEnded=true` 复活成功 |
| M3 | 每处保留免费路径（死亡始终「放弃并回祭坛」；祭坛正常休息/淬火）；核心流程可完全无广告通关/进入新周目 | **PASS** | `src/ui/ui.js:1062-1063`（`btn-give-up.disabled=false` 且移除 `is-hidden`，始终可用）；`ui.js:1305-1317`（`giveUpToCheckpoint` 正常回祭坛、不扣次数）；`index.html:228-234`、`397-401`（休息/淬火/离开祭坛独立按钮）；`ad-flows` 69/69 覆盖「已拒绝：死亡面板广告按钮隐藏，0 创建/load/show，可免费回祭坛」「无宿主可免费回祭坛」；`store-v11-smoke` 27/27 覆盖候选包无 `window.tap` 时入口隐藏/0 请求/可完整游玩；测试「每局 5 次用尽」后免费按钮仍可用 |
| M4 | 首启 60 秒内不展示/不提供/不请求广告入口；未同意/拒绝/撤回时 0 创建/0 加载/0 展示/0 入口渲染 | **PASS** | `src/core/ads.js:361-383`（`no_consent`/`no_host` 检查在前；`sessionUp < firstLaunchDelayMs` 或 `now-firstLaunchAt < firstLaunchDelayMs` 均返回 `first_launch_gate`，`firstLaunchDelayMs=60000` 见 `config.js:371`）；`src/ui/ui.js:137-149`（`firstLaunchAt` 持久化、仅 consent granted 才 `ensureAdService`、未决定/拒绝弹窗）、`ui.js:337-355`（`getAdStatus`：store 无宿主/未同意 → `hidden:true`）、`ui.js:1511-1540`（设置测试行仅 dev Mock 显示）；`src/core/storage.js:13,405-438`（独立权威键 `ashen_vow_consent_v1`，值仅 `granted`/`declined`）；`ad-flows` 69/69 覆盖「无 window.tap：按钮隐藏/0 调用」「首启 60s 内隐藏」「持久化 firstLaunchAt 未满 60s 隐藏」「满 60s 后可点」「拒绝：0 请求」「撤回：释放实例、可重新开启」 |
| M5 | 广告不出售/不解锁永久技能、永久数值、成就、通关能力；技能/被动/成就只走游戏内解锁 | **PASS** | `grep -nE "ads|consent|runRevives|lastRequestAt" src/core/progression.js` → **无命中**（解锁逻辑不读广告/同意字段）；`src/config.js` 技能/被动/成就解锁源与 PRD 一致；`game.js:145-162` 祝祷仅临时 `blessing`（`active/cycleId`），不写 `progress` 永久数值；`game.js:119-124` 等临时增益仅在运行态/周期态；`ad-flows` 验证祝祷 +15%/-10% 仅本周期、休息/放弃清除、不占复活/守护次数；`06-implementation.md` 与 QA 报告均记录无广告分支；`unit` 188/188 含存档/进阶测试 |
| M6 | 广告由 TapTap 平台提供；不接第三方 SDK、不外链脚本、不新增游戏自采网络请求/权限/设备信息采集 | **PASS** | `src/core/ads.js:105-115`（仅解析 `window.tap`）、`ads.js:157`（`sdk.createRewardedVideoAd({})`，无 `adUnitId`/无 `tt`/无 `units`）；全仓无 `fetch(`/`XMLHttpRequest`/`WebSocket`/`sendBeacon`（`grep` 无命中）；`index.html` 全部 `<script src>` 为本地相对路径，无 `http(s)://` 外链（仅 data URI favicon）；无第三方广告 SDK/域名引用；`ad-flows`/`store-v11-smoke` 验证 fake tap 调用参数 `{}`、无 adUnitId、单例 1 次 create；`06-implementation.md`/QA 报告请求审计未见 H5 自采请求 |
| M7 | 未成年人保护：12+ 提示保留不被遮挡；不诱导；不推个性化广告；不接受抽奖/现金/实物 | **PASS（游戏内）/ 待平台确认（外部）** | 游戏内：`index.html` 隐私政策五、1「适龄提示 12+」、五、2「不向未成年人推送个性化广告，不诱导观看，不设抽奖/现金/实物奖励诱导」；同意弹窗未成年人保护条；无现金/实物/抽奖/网赚机制（`grep` 无相关活动/支付代码）；12+ 标识与健康忠告/隐私入口不被广告遮挡（布局审计 24/24，QA 报告）；平台侧个性化广告关闭/不适宜品类过滤/儿童标识能力须按 §5 向平台确认留证（外部待办） |
| M8 | 对外文案与实机一致：无「无广告」「固定 10 秒」「必得/必过/100%」；隐私政策/游戏内面板/商店页/开发者中心四处口径一致 | **PASS（游戏内/候选包）/ 待运营平台更新（外部）** | 候选包违禁词扫描：`10 秒/10s/固定 10/免费领取/点击即得/必得/必过/无条件复活/100%` 在游戏文案/HTML/JS（除 CSS 宽度 `100%`）**无命中**；全包「无广告」唯一命中为 `index.html:358`（候选包；源码 365）隐私政策「历史版本 v1（无广告版）在含广告版本生效后由本版本替代」，属法定历史说明，不构成当前版本宣传，合规允许；游戏内隐私政策 v1.0 与 `04` §4.2 逐字一致（§7 核对 `PRIVACY_TEXT_MATCH=True`）；商店页 v1.1 文案、开发者中心隐私声明尚未更新（旧 `release/taptap-store/store-copy.md` 仍为 v1 无广告口径，属未提审前待改项，见 §5） |
| M9 | 商店包不包含任何 Mock 广告实现/覆盖层/测试开关/QA 调试句柄；`window.tap` 不可用时不得回退 Mock、不得展示/请求广告 | **PASS（附观察 O1）** | 候选包 21 文件不含 `src/core/mock-ad.js`；`grep -rnE "MockAdService\|mock-ad\|本地测试\|测试占位\|测试广告\|AV_STORE_RELEASE_QA\|AshenVow\|setting-ad-mode\|本地测试广告模拟"` 在候选包仅命中注释/死引用（`ads.js:306`「严禁回退 Mock」、`ui.js:1528-1529` `devMock=false`/`adModeWrap`），无 Mock 实现/覆盖层/设置开关/QA 句柄；候选包 `ads.js:294-308` 已剔除 `makeMock`，`provider==='mock'` 分支只返回 `NullAdService`；候选包 `ui.js` 强制 `provider='taptap'`；`store-v11-smoke` 27/27 验证无 Mock 文件/无调试句柄、正式候选包无 `window.tap` 入口隐藏/0 请求/可玩、注入 `window.tap` 后 provider=taptap（非 Mock）且 `create({})` 无 adUnitId；**观察 O1**：`adSimMode` 字段/死引用残留于候选包 `storage.js:149,223,227`、`ui.js:249,272,743`、`game.js:33,97`（候选包行号），无 UI 元素、无 `adModeSelect` 节点、无可达分支，建议提审前清理（不阻断合规） |

### 1.2 禁止（NEVER）

| # | 禁止项 | 结论 | 证据 |
|---|---|---|---|
| N1 | 自动播放/自动弹出/启动/加载/结算瞬间自动展示/默认聚焦/倒计时逼看/遮挡关闭或广告标识 | **PASS** | 无自动调用 `showRewarded`（唯一调用点 `ui.js:1093` 由按钮点击触发）；无 `.focus(`/`autofocus`/`autoplay`；死亡/祭坛面板无倒计时催促（仅冷却禁用文案）；真实广告 UI 由 TapTap 平台渲染，游戏不覆盖关闭/广告标识；`ad-flows` 覆盖无自动播放/无默认聚焦 |
| N2 | 伪装普通/系统按钮、诱导误触、把广告设为唯一复活/继续/通关路径 | **PASS** | 广告按钮独立样式 + `AD` 标签 + `aria-label` 含「激励视频广告」；奖励说明写明「完整观看…」；免费「放弃并回祭坛」始终可用且不弱化（`ui.js:1062-1063`）；`ad-flows`/`store-v11-smoke` 验证拒绝/无宿主/失败路径均可回祭坛 |
| N3 | 强制/半强制观看；失败后惩罚；不看完扣资源；不准回祭坛 | **PASS** | `ads.js:180-191` 未看完不发奖；`ui.js:1173-1280` 失败/取消不扣次数/余火/药瓶/精力；`ad-flows` 69/69 验证失败/取消/超时后次数/资源不变；`death-foot` 明示「不看广告不会受到额外惩罚」 |
| N4 | 对局中弹广告；Boss 转场/处决/胜利/解锁揭示中插广告；标题/暂停页投放 | **PASS** | 广告仅存在于死亡结算与祭坛面板（`index.html` 无其他广告入口；`ui.js:1093-1125` 仅 `mode==='dead'`/`overlay==='bonfire'` 允许）；`grep` 全仓无自动/定时广告调用 |
| N5 | 出售永久技能/数值/通关能力、复活礼包、付费去广告/任何内购；广告与解锁绑定 | **PASS** | 全仓无支付/内购/购买代码（`grep -rnE "内购\|支付\|payment\|purchase\|iap\|IAP\|收费" src index.html` 无命中）；`progression.js` 不读广告字段；`index.html:276` / `config.credits` 明确不出售永久技能/数值；`README.txt` 写明无账号/无内购 |
| N6 | 宣传/实现固定 10 秒/看 10 秒必得/100% 复活/看广告必过；Mock 倒计时进入商店包 | **PASS** | 候选包/源码（除开发 `mock-ad.js`）扫描 10 秒/10s/固定 10/必得/必过/100%（非 CSS 宽度）无命中；`config.ads` 文案统一「广告时长以平台为准」；mock-ad.js 不在候选包 |
| N7 | 未同意先请求；把进度/存档/UID 传广告方；新增敏感权限；引入非 TapTap 第三方广告 SDK | **PASS** | `ui.js:141-149` 未同意不 `ensureAdService`；`ui.js:337-355` 未同意 `hidden`；`ads.js:361-364` `no_consent` 拦截；`ad-flows` 验证拒绝/撤回后 0 请求；无新增权限/设备信息读取代码；无第三方 SDK/外链；本地统计/计数仅 `localStorage` |
| N8 | 抽奖、随机奖励、现金、实物、网赚、诱导充值 | **PASS（游戏内）** | 三入口奖励均为确定性固定效果（`config.js:352-378`；`game.js` 确定发奖）；无抽奖/随机奖励/现金/实物/网赚机制；`index.html` 隐私政策明确不设抽奖/现金/实物诱导；运营活动不在本版本代码内 |
| N9 | 未经 owner 授权修改 TapTap 后台/隐私声明/上传包/提审/发社区帖 | **PASS（本轮未操作）** | 本轮仅修改 `docs/v1.1/04-compliance-ads.md` 与新增本报告；未上传/未提审/未改平台后台/未发帖；平台侧全部列入 §5 待 owner 授权 |

---

## 2. 对照 `04-compliance-ads.md` §3 三入口与状态机逐项复核

| # | 要求 | 结论 | 证据（源码/测试） |
|---|---|---|---|
| P1 | `revive` 常规（第 1–2 次倒下）：原地复活、`ceil(maxHp×60%)` 生命、满精力、**2.0s** 无敌、清弹幕/落火、Boss 保留血量阶段（AI 停 1.5s）、余火堆回滚、不补药瓶、冷却清零 | **PASS** | `config.js:376`（hpRatio 0.6, invulnMs 2000, bossIdleMs 1500）；`game.js:1147-1195`（`reviveAt`、`clearEnemyHazards`、`resetAlert`、`applyReviveSuccess`、`souls` 回滚、不补药瓶）；`player.js:146-171`（`reviveAt` 不恢复 `flasks`）；`ad-flows` 69/69「常规复活奖励：60% 血(ceil 72)+满精力+2.0s 无敌+原地+不补药瓶」「余火返还、余火堆回滚、runRevives+1」 |
| P2 | `revive` 余火重燃（本次旅程累计第 3 次倒下起，第 3 次及以后每次）：满血、满精力、**3.0s** 无敌、清敌方弹幕/落火/红圈与延迟伤害、Boss 保留血量阶段（AI 停 2.0s、清 `parryPressure`）、余火堆回滚、不补药瓶、清屏火环演出 | **PASS** | `config.js:377`（afterDeaths 3, invulnMs 3000, bossIdleMs 2000, perBossExtra 1）；`game.js:1053-1057`（`deathsThisJourney+=1`、`rekindle = deaths>=3`）；`game.js:137-140`（`clearEnemyHazards` 清 `projectiles`/`delayedAoes`）；`game.js:1152-1192`；`player.js:145-171`（`full:true` 满血满精力、不补药瓶）；`ad-flows` 69/69「重燃奖励：满血 120+满精力+3.0s 无敌+清弹幕/落火+药瓶不补」「Boss 保留血量 160/阶段 2、AI 停手 2.0s、parryPressure 清 0」 |
| P3 | `drop_protect`：仅携带余火 >0 显示；全额返还携带余火、不产生新余火堆、旧堆保留、回最近祭坛满状态（含 4 瓶余火露）、Boss/普通敌人重置；每局 ≤2；不占 `revive` 配额 | **PASS** | `config.js:359-362`；`ui.js:1040-1046`（`showDrop = pd.carriedSouls>0` 才渲染）；`game.js:1222-1247`（`souls += carriedSouls`、`corpse = oldCorpse`、`applyDropProtectSuccess`、`_placeAtCheckpoint`）；`player.js:113-143`（`spawnAt→fullRestore` 回满生命/精力/4 瓶）；`ad-flows` 69/69「守护余火：携带 17 全额返还、旧堆保留 18、不产生新合并堆、回祭坛满状态、runDropProtects=1、runRevives 不变」「守护余火 2 次用尽：按钮显示但禁用 + drop_limit 文案」 |
| P4 | `altar_blessing`：仅祭坛面板、每周期 ≤1；伤害 +15%、受到伤害 ×0.9（-10%）；持续到下次休息或放弃回祭坛；广告复活/守护保留；放弃回祭坛清除增益但保留本周期已用标记至下次休息；不永久/不叠加/不随机/不解锁；休息重置 | **PASS** | `config.js:363-366,378`；`ui.js:1664-1725`（祭坛面板入口与状态）；`ui.js:1228-1249`（成功调用 `applyBlessingReward`、toast、恢复面板）；`game.js:145-162`（`blessing={active:true,cycleId}`、`checkpointBlessingUsed+1`、仅临时状态）；`game.js:113`（`isBlessingActive` 校验周期）；`game.js:469-470` / `1206-1209`（休息/放弃回祭坛清除增益，标记保留）；`game.js:1222-1247`（守护余火返回不视为放弃/休息，保留增益）；`ad-flows` 69/69「祝祷生效：伤害 +15%、受伤 ×0.9、本周期已用、chip 可见、不占复活/守护次数」「祝祷已用禁用」「休息清除并重置可再次祈愿」 |
| P5 | 频控：每局复活 ≤5（含重燃）；Boss 战常规 ≤2 + 重燃额外 ≤1（总 ≤3）；冷却 **20s**（成功/失败/取消/超时均写 `lastRequestAt`）；守护余火 ≤2/局；祝祷 1/祭坛周期；首启 60s；上限/时间戳持久化 | **PASS** | `config.js:370-378`（cooldownMs 20000、firstLaunchDelayMs 60000、limits perRun 5、perBoss 2、perRunDropProtect 2、perCycleBlessing 1、rekindle.perBossExtra 1）；`ads.js:393-451`（权威顺序、`beginRequest` 写 `lastRequestAt`）；`storage.js:204-262`（`ads` 字段清洗持久化）；`game.js:1114-1145`（`beginAdRequest` 写存档）；`ad-flows` 69/69 覆盖 5 次用尽、Boss 常规 2 次用尽、守护 2 次用尽、冷却倒计时、失败写 20s 冷却 |
| P6 | 失败/取消/未看完/无填充/`onError`/加载失败/超时/回调异常：不发奖、不扣次数/余火/药瓶/精力、不阻断，保持原面板，提示「广告未完成，可回祭坛继续。」或「广告当前不可用，可正常回祭坛继续。」 | **PASS** | `ads.js:175-191,220-283`（错误/超时/关闭兜底均走 `onFail`/`onCancel`，`settled` 幂等）；`ui.js:1251-1267`（失败/取消回死亡页、提示、更新状态）；`ui.js:1248-1250`（祝祷失败回祭坛面板、不改变祝福）；`config.js:380-388`；`ad-flows` 69/69 覆盖 `isEnded=false`/缺失/`"true"`/`onError(2004)`/`loadReject`/`showReject` 降级、不扣次数/资源、写 20s 冷却 |
| P7 | 未同意/拒绝/撤回/未决定/存储异常：0 创建/请求/展示、入口隐藏（不渲染）、核心可玩；撤回立即生效可重新开启 | **PASS** | `ads.js:361-364`；`ui.js:296-355`（consent/applyConsent/getAdStatus hidden）；`ui.js:1622-1640`（隐私面板撤回/开启）；`storage.js:405-438`（独立键；失效按未决定）；`ad-flows` 69/69 覆盖拒绝/撤回/重新同意/0 入口；`hold/clear` 见 `ui.js:1554-1600`（清档清独立键并重弹） |
| P8 | 无宿主（普通浏览器/离线/无 `window.tap`）：不展示、不请求、不回退 Mock；死亡只保留免费路径；可完整游玩 | **PASS** | `ads.js:287-322`（auto 无宿主 → `NullAdService`；`provider==='mock'` 在候选包已剔除，仅 `Null`）；`ui.js:337-341`（store 无 tap → `hidden:true`）；`ui.js:1511-1540`（store 无测试行）；`store-v11-smoke` 27/27 验证候选包无 tap 时入口隐藏/0 请求/可玩/无测试模拟项 |
| P9 | 首启 60s：会话启动 60s + 持久化 `firstLaunchAt` 60s 最严合并；60s 内含死亡/祭坛不显示入口与奖励说明、0 请求；新游戏/新周目不重置；刷新重计会话 | **PASS** | `ads.js:368-382`（双 60s 判定）；`ui.js:107,141`（`startedAt`/`firstLaunchAt`）；`ui.js:930-970`、`ui.js:1040-1085`（入口隐藏时 footer 仅免费路径 `_deathFootText(false)`）；`ad-flows` 69/69 覆盖「首启 60s 内隐藏」「持久化 firstLaunchAt 未满 60s 即使会话已满仍隐藏」「满 60s 后出现」 |
| P10 | 450ms 防误触：死亡面板/祭坛面板入口出现 450ms 内禁用；不自动聚焦；无自动播放/无倒计时催促；免费按钮始终可用 | **PASS** | `config.js:374`（armDelayMs 450）；`ui.js:930-970`（onDeath 设 `deathArmed=false`、定时 450ms 后 armed；`updateDeathScreen` 禁用）、`ui.js:452-453,1111-1125`（祭坛 `_bonfireArmAt`）；`ui.js:1062-1063`（give-up 始终可用）；无 `.focus(`/`autofocus`；`ad-flows` 69/69 覆盖 450ms 内按钮禁用且点击不产生请求、无默认聚焦 |
| P11 | 广告播放体验：播放期间暂停游戏计时/音效/输入、隐藏面板/按钮；以 `onClose` 为准恢复；切后台/来电未结束不发奖；恢复后状态与计时一致 | **PASS** | `ui.js:1136-1171`（请求时隐藏面板/控件、`input.releaseAll`、停冷却 ticker；`game.paused` 由死亡/祭坛面板状态保持）；`ui.js:1173-1280`（结算后 `finishDeathResume`/`_restoreBonfireAfterAd` 恢复）；`ui.js:667-671`（页面 hidden 时暂停）；`ads.js:180-190`（仅 `onClose` 结算）；`ad-flows` 覆盖失败/取消后恢复及按钮状态 |
| P12 | 免费替代路径说明写清；拒绝/无宿主/失败不降低功能/进度；技能/被动/成就/淬火只走游戏内 | **PASS** | `index.html:228-234`（免费按钮说明）、`399`（休息与淬火无需广告）；`ui.js:1004-1007`（footer 隐藏态文案）、`ui.js:1305-1317`（give-up toast 明示不扣次数）；`progression.js` 无广告字段；`config.js` 教学/credits 文案；`ad-flows`/playthrough/QA 报告无广告路线 route |
| P13 | 三入口奖励文案与 `config`/实际发奖一致（含 `revive` 不补药瓶、`drop_protect` 回满状态、`altar_blessing` +15%/-10%） | **PASS** | `config.js:352-366`（三入口 desc/rekindleDesc 最终值）；`ui.js:1029-1056`（死亡面板动态取 `config.ads.placements` 与 `limits`）；`ui.js:1710-1720`（祭坛面板取 config）；`game.js` 实际发奖一致（见 P1–P4）；`04-compliance-ads.md` r2 已同步修正（原 `drop_protect`「不补余火露」笔误已更正为回满状态含 4 瓶） |

---

## 3. 对照 `04-compliance-ads.md` §4 文案逐项复核

| # | 要求 | 结论 | 证据 |
|---|---|---|---|
| C1 | 首次同意弹窗标题/正文/按钮/底部提示与 §4.1 一致；按钮等权；无预勾选/默认聚焦/默认同意；拒绝可进入主界面；未决定可关闭且下次重弹 | **PASS** | `index.html:500-528`（标题「隐私与广告说明」；五段正文含「本地游玩/激励视频广告（TapTap 平台提供）/拒绝不影响游玩/未成年人保护/可随时在设置→隐私与广告…」；主按钮「同意并开启激励视频」、次按钮「仅游玩（不启用广告）」均 `class="btn btn-consent-choice"` 等权；`btn-consent-close` `aria-label="稍后决定（视为未同意）"`；无 checkbox/无 `autofocus`/无 `.focus(`）；`css/style.css:1106-1120`（两按钮同网格等权样式）；`ui.js:296-322,772-778`（关闭仅隐藏不写同意、拒绝写 `declined` 并提示可玩）；`ad-flows` 69/69「同意按钮未默认聚焦」「同意弹窗文案含法务必要披露点且无违禁词」「同意弹窗可展开隐私政策全文」 |
| C2 | 游戏内隐私面板《隐私政策》v1.0 全文（收集什么/广告如何工作/数据与权限/你的选择与撤回同意/未成年人/政策更新与联系）与 `04` §4.2 逐字一致；候选包同源 | **PASS** | Python 提取 `04` §4.2 纯文本与 `index.html#privacy-policy-body` 去标签/空白后比对：**`PRIVACY_TEXT_MATCH=True`（两处均 2,134 字符）**；候选包与源 `privacy-policy-body` 完全一致（`CAND_PRIVACY_IDENTICAL_SRC=True`）；`index.html:337-365`；面板标题「隐私与广告」、状态与「同意并开启激励视频」/「撤回广告同意（关闭广告）」按钮（`ui.js:1593-1640`）；面板含「本机数据」本地统计并注明「仅本机、不上传」（`index.html:370-374`） |
| C3 | 商店版说明/商店页/平台隐私声明更新要点与 §4.3 一致；不得残留「无广告」等旧卖点 | **PASS（规范）/ 待运营执行（外部）** | 本报告/`04` §4.3 已给可直接落地的商店页简介/开发者的话/更新日志/平台隐私声明草稿；候选包 `README.txt` 已按含广告版口径写（「含 TapTap 平台激励视频」「单机离线核心玩法…无账号、无内购」「不包含开发/测试用广告模拟组件」）；**未落地**：旧 `release/taptap-store/store-copy.md` 仍为 v1 无广告文案（冻结归档，不在本轮修改范围），v1.1 提审前由运营按 §4.3 更新并送法务复核（列入 §5 P6） |
| C4 | 死亡面板广告按钮文案/奖励说明/footer 与 §4.4 一致；含「余火重燃」档、守护余火、免费按钮、不可用原因、未完成提示；无固定时长承诺 | **PASS** | `config.js:352-390`（与 §4.4 最终文案一致；`revive.desc` 60%+2 秒；`rekindleDesc` 满血+3 秒/清弹幕落火红圈；`drop_protect.desc` 全额返还+回祭坛；`altar_blessing.desc` +15%/-10%）；`ui.js:999-1090`（动态填充/显隐/原因/`_deathFootText`）；`index.html:210-238`；`ad-flows` 69/69「复活成功 toast 文案（无 10 秒/固定时长承诺）」「重燃成功 toast 文案正确」「每局 5 次用尽/Boss 2 次用尽/守护 2 次用尽原因文案」 |
| C5 | 祭坛面板祝祷文案/不可用原因/免费路径说明/周期与广告复活保留口径 | **PASS** | `index.html:387-401`（按钮主文案/desc/面板说明「休息与淬火无需观看广告」）；`config.js:363-366,389`；`ui.js:1664-1725`（按钮状态与原因）；`ad-flows` 69/69 覆盖祝祷成功/已用/休息重置/放弃清除/广告复活保留 |
| C6 | credits / 教学文案已更新（无 Mock/本地测试/旧 4 技能口径；六式战技；12+ 与广告口径） | **PASS** | `config.js:396-422`（教学桌面/触屏文案含「观看激励视频只是可选助力，不看也能完整通关」；credits 含「TapTap H5 像素动作游戏」「含 TapTap 平台激励视频广告…不接入第三方广告 SDK，不自行采集或上传个人信息」，无 Mock/MVP）；`index.html:9`（meta 六式战技）；`ui.js:1745+`（按 inputType 分流教学）；候选包无「本地测试广告占位」 |
| C7 | 无「10 秒/10s/固定 10 秒/免费领取/点击即得/必得/必过/100%」承诺（游戏文案/HTML/JS；CSS 宽度 100% 除外） | **PASS** | 源码（不含开发 `mock-ad.js`）扫描无命中；候选包扫描仅 CSS `width/height:100%` 命中，无文案命中；`config.ads` 文案统一「广告时长以平台为准」；`ad-flows` 69/69 验证 toast 无 10 秒/固定时长承诺 |
| C8 | 游戏内「隐私与广告」入口多处可达（标题/暂停/设置/结算）；拒绝后提示与重新选择路径 | **PASS** | `index.html:144,164-167,301,321-334`（标题/设置/隐私面板）；`ui.js:1500-1510`（设置隐私按钮）、`ui.js:1622-1640`（撤回/开启）；`ad-flows` 69/69 覆盖撤回/重新同意/拒绝提示 |
| C9 | 无「本地测试」「测试占位」「无广告」矛盾文案进入候选包；隐私政策「历史版本 v1（无广告版）」除外 | **PASS** | 候选包违禁扫描：`本地测试/测试占位/测试广告` 无命中；`无广告` 仅命中候选包 `index.html:358` 隐私政策历史版本说明（合规允许）；候选包 `README.txt`、设置文案（`ui.js:1531-1534` 候选包为「当前为 TapTap 候选包：仅使用 TapTap 平台激励视频…」）无 Mock 口径 |
| C10 | 三处广告入口均有 `AD` 标识与 `aria-label` 含「激励视频广告」；奖励说明展示前可见 | **PASS** | `index.html:211-213,219-221,387-389`（`<span class="ad-tag" aria-hidden="true">AD</span>`；`aria-label="观看激励视频广告…"`）；`ui.js:1035-1038,1716-1718`（动态更新 aria-label 与说明） |

---

## 4. 对照 `04-compliance-ads.md` §5/§6 门禁逐项复核

### 4.1 商店候选包与旧归档

| # | 要求 | 结论 | 证据（真实输出） |
|---|---|---|---|
| S1 | 候选包结构与记录：单层 `ashen-vow/`、21 文件、入口 `index.html`、zip 大小/SHA-256/`build-info.json` 一致、`unzip -t` 无错 | **PASS** | `build-info.json`：`fileCount=21`、`zip.bytes=185473`、`zip.sha256=958258934d7c425ec8f2cf6885c58b90747dbf55ddc63239632106395176eb3a`、`excluded=["src/core/mock-ad.js"]`；`sha256sum release/taptap-v1.1/ashen-vow-h5-v1.1.zip` → `958258934d7c425ec8f2cf6885c58b90747dbf55ddc63239632106395176eb3a`；`unzip -t` → `No errors detected`；`unzip -l` 顶层仅 `ashen-vow/`，29 项；`README.md` 记录值一致 |
| S2 | 候选包无 `mock-ad.js`/`MockAdService`/Mock 覆盖层/本地测试 UI/测试开关/QA 句柄 | **PASS（附观察 O1）** | 候选包文件清单 21 个，无 `src/core/mock-ad.js`；`grep -rnE "MockAdService\|mock-ad\|本地测试\|测试占位\|测试广告\|AV_STORE_RELEASE_QA\|AshenVow\|setting-ad-mode\|本地测试广告模拟"` 命中仅：`ads.js:306` 注释「严禁回退 Mock」、`ui.js:1528-1529` `devMock=false`/`adModeWrap`（无对应 DOM，不可达）；无 Mock 实现/覆盖层/设置项/QA 句柄；候选包 `index.html` 无 `mock-ad.js` script（仅 18 个本地脚本）；**O1**：候选包 `storage.js`（`AD_SIM_MODES`/`adSimMode`）、`ui.js:249,272,743`、`game.js:33,97` 仍含 `adSimMode` 死字段/死监听，无 UI/无行为；建议清理，不阻断提审 |
| S3 | 候选包 `window.tap` 不可用：入口隐藏、0 请求、可完整游玩、不展示测试模拟项 | **PASS** | `store-v11-smoke`（本轮独立运行，27/27）：「候选包无 tap：三入口隐藏/0 请求/可玩/无测试模拟项」「候选包无页面异常/控制台错误」；`ui.js:337-355`（storeRelease 无 tap → `hidden:true`）；`ads.js:287-322`（auto/taptap 无 host → `NullAdService`，不回退 Mock） |
| S4 | 候选包 fake `window.tap`：仅 `createRewardedVideoAd({})` 单例、无 adUnitId、无第三方 SDK；`isEnded=true` 才发奖、`isEnded=false` 不发奖；奖励/冷却/无敌与源码一致 | **PASS** | `store-v11-smoke` 27/27：「fake window.tap 请求参数为空对象（无 adUnitId）」「isEnded=false 不发奖」「冷却 20s 后可再次点击复活（isEnded=true）」「create({}) 1 次、load/show 各 2 次；hp 72/runRevives 1/无敌 >1.5s」；候选包 `ads.js:157,183` |
| S5 | 旧归档未改动：`release/taptap-store/ashen-vow-h5-store.zip` SHA-256 仍 `95018b24…f962`；`git diff` 为空；旧包 29 项 | **PASS** | `sha256sum release/taptap-store/ashen-vow-h5-store.zip` → `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`；`git diff --stat HEAD -- release/taptap-store` → **空**；`build-info.json` oldArchive 记录一致；`06-implementation.md` §4 与 QA 报告对应 |
| S6 | 开发构建 Mock 仅开发用且不泄漏到候选包（`mock-ad.js` 仅开发 index 加载；DEV 块剔除；无 Mock 回退） | **PASS** | 源 `index.html:559` 加载 `src/core/mock-ad.js`；候选包 `index.html` 无该 script；候选包 `ads.js:295-319` 已无 `makeMock` 定义（`provider==='mock'` 直接返回 `NullAdService`）；候选包 `ui.js` 强制 `provider='taptap'`；`diff -rq src release/.../src` 仅 `ads.js/main.js/ui.js` 差异（构建剔除/剥离），`mock-ad.js` 仅源存在；`store-v11-smoke` 静态检查通过 |
| S7 | 候选包无外部 SDK/外链/自采网络请求/敏感权限；仅本地脚本与数据 URI | **PASS** | 候选包 `index.html` 全部 `<script src="src/...">` 本地相对；无 `http(s)://` 外链（仅 data URI favicon）；`grep` 无 `fetch(`/`XMLHttpRequest`/`WebSocket`/`sendBeacon`；无 `adUnitId` 实际调用；无第三方联盟/SDK 名；`store-v11-smoke` 无外网检查通过 |
| S8 | 候选包界面/隐私政策与源一致（仅商店标记/剔除 Mock 差异）；同意弹窗/隐私面板/三入口仍在候选包可用 | **PASS** | `diff -u index.html release/.../index.html` 仅 3 处：加 `AV_STORE_RELEASE` 标记、移除 `setting-ad-mode` 测试行、移除 `mock-ad.js` script；`CAND_PRIVACY_IDENTICAL_SRC=True`；`store-v11-smoke` 验证同意弹窗/触摸进入/无异常 |
| S9 | 同意状态键 `ashen_vow_consent_v1`（`granted/declined`）；未决定/存储异常按未同意；撤回/重新同意无需重启；清档清除并重弹 | **PASS** | `storage.js:13-14,405-438`；`ui.js:115,137-149,301-322,1622-1640,1554-1600`；`ad-flows` 69/69 覆盖同意/拒绝/撤回/重新同意与键值；`ad-flows`「同意写入独立键 ashen_vow_consent_v1=granted」「撤回写入 declined、释放实例、可重新开启」 |
| S10 | 隐私/数据边界：不新增网络请求/设备信息采集/权限/第三方统计；本地仅 `localStorage` 计数/时间戳/同意/本地统计；无广告内容/个人信息上报 | **PASS** | 源码/候选包无 fetch/XHR/WS/beacon/外链脚本/权限申请 API 调用；`storage.js` 仅本地 `ashen_vow_save_v1`/`ashen_vow_consent_v1`/`ashen_vow_analytics_v1` 字段；`config.consentKey='ashen_vow_consent_v1'`；`06-implementation.md`/QA 报告请求审计（H5 自身新增 0）；隐私政策 v1.0 已披露键名与平台处理边界 |
| S11 | 旧归档冻结保护：旧构建脚本拒绝运行，`release/taptap-store/` 未被重建/覆盖 | **PASS** | `06-implementation.md` §2/§4 与 QA 报告 §2.1 第 10 项：旧 `scripts/build-store-package.js` 冻结保护 exit 1 拒绝运行；`git diff --stat HEAD -- release/taptap-store` 空；`048/95018…f962` 一致 |

### 4.2 与实现不一致 / 需修订项

1. **已在 `04-compliance-ads.md` r2 同步（非实现违规）**：原 `04` 中 2.5s/15s/3s 等占位描述已按 lead 最终裁定与 config 更新为 **3.0s/20s/8000ms**；同时补充 Boss「常规 ≤2 + 重燃额外 ≤1（总 ≤3）」、首启 60s 会话+持久化合并口径、祝祷 +15%/-10% 与广告复活/守护保留、`drop_protect` 回满状态含 4 瓶余火露、最终 `config.ads.labels` 文案。修订记录见 `04` 顶部「修订：r2」。
2. **O1（P2，建议清理，不阻断）**：候选包残留死字段 `adSimMode`/死引用 `devMock`/`adModeWrap`（无 UI/无行为/无 Mock 实现）；如按 `04` §7 B7 字面「无 adSimMode」严格审计，建议 H5 在下一次构建顺手移除（`storage.js` 的 `AD_SIM_MODES`/`adSimMode`、`ui.js:249,272,743`、`game.js:33,97`、候选包 `ui.js:1528-1529`），并让 `build-taptap-v1.1-package.js` 静态门禁增加 `adSimMode` 检查；**不要求为它单独阻断本轮提审**（候选包无任何可达测试开关/回退路径/发奖影响）。
3. **O2（已闭环）**：QA 回归 commit `7ad8637` 已将 `07-qa-report.md`/`qa-bug-list.md` 更新至 `f0f87fc` 基线、新候选包 hash `958258…6eb3a`，BUG-V11-01/02 标记 Closed 并附回归证据；与本报告独立复跑结果（188 单测 / 69 广告 E2E / 27 候选包冒烟）一致，无报告与包体对应风险。
4. **O3（外部）**：商店页 v1.1 文案/隐私声明、平台广告能力开通/广告位/真机联调/提审均为 §5 待办，未执行，不写成已完成。

---

## 5. 平台侧上线前硬门禁（未完成，不得写成已完成）

> 以下全部为**外部/平台侧动作**，本轮法务复核未执行、未核实；每项均须 owner 明确授权后由运营/研发按平台真实回执执行与留证。app 1187769 当前广告配置状态本轮仍未取得（本环境无 `taptap-cli`），不得臆测已开通/未开通。

| # | 硬门禁 | 责任/授权点 | 所需证据 |
|---|---|---|---|
| G1 | 只读查询 app 1187769 广告配置：`taptap-cli game-service ad-config get --dev-id 590839 --app-id 1187769`（命令以实际 CLI 版本为准） | 运营/研发执行；lead 归档 | 原始 JSON/输出：`status`、`status_reason`、`ad_spaces`、`ad_spaces_empty_reason`、`selected_space_id`、`activation_url`、`screen_orientation`；**本轮未取得，须补做** |
| G2 | **owner 明确授权**：v1.1 广告版开发的平台侧动作范围（开通广告能力、变更隐私声明、更新商店资料/素材、上传新包、提审），并确认不改审核中 v1 包（package 908896 / version 1540802）与旧归档 | owner 授权；lead 记录 | owner 书面/消息授权记录（范围、时间、执行人）；不含未授权动作 |
| G3 | 小游戏广告能力开通：开发者中心完善财务主体信息（收款账户等）、申请开通（如返回 `INCENTIVE_AGREEMENT_REQUIRED` 完成激励计划签约）、确认 H5 小游戏容器/媒体身份（如 `MINI_APP_NOT_ENABLED`/`NON_MAKER_MEDIA` 需平台确认） | 运营 + owner | 后台状态截图/回执、协议文本、聚合广告合作方名单、平台确认记录 |
| G4 | 测试广告位联调与正式广告位提审：仅在测试广告位验证加载/展示/关闭发奖/失败降级；正式广告位提审通过后方可变现；不刷正式位 | 研发 + 运营 + owner | 真机/宿主联调记录（完播/中途关闭/失败/无填充/超时/切后台）、广告位状态与审核回执、错误码截图 |
| G5 | 平台 H5 隐私声明变更：当前为「不处理个人信息（`no_processing`，audit_id 39832 已批准）」，含 TapTap 平台激励视频版本必须更新并重新审核；确认 AI 声明/适龄 12+ 等必填项（事实未变按后台要求复核） | 运营 + 法务 + owner | 新声明提交/审核回执（`effective_state`/`review_state`/`audit_id`）、四处一致性核对（游戏内面板/商店页/开发者中心/隐私政策 v1.0）、法务复核记录 |
| G6 | 新版本上传/绑定/预检/提审：v1.1 新包（`ashen-vow-h5-v1.1.zip` 185,473 B / SHA-256 `958258…6eb3a`）与旧包 908896 分开归档；更新日志写明「新增 TapTap 平台激励视频广告」；提审前确认广告能力已开通、隐私声明已更新、商店文案/素材/隐私链接已同步 | 研发 + 运营 + owner | 上传/绑定/预检/提审回执、新包 hash/大小/结构记录、公开商店页回读（上线后）、平台真实审核状态（草稿/审核中/通过/驳回，不提前宣称通过/上线） |
| G7 | 商店页/素材/更新日志/隐私链接更新：按 `04` §4.3 修改简介/开发者的话/更新日志/隐私链接；清理旧「无广告」「零联网」卖点（当前 `release/taptap-store/store-copy.md` 为 v1 冻结文案）；如 v1 先上线，须在 v1.1 广告版提审前同步更新，避免商店说无广告、实机有广告 | 运营 + 法务复核 + owner | 保存后回读回执、素材/截图/视频真实构建证据、法务复核记录、全量旧卖点排查记录 |
| G8 | 真机/真实 TapTap 宿主观察：`window.tap.createRewardedVideoAd({})` 真实形态、广告时长/填充/`onClose`/`onError`/`destroy`、切后台/来电恢复、宿主是否触发额外权限、平台广告标识/关闭可读性、刘海安全区；未成年人能力（儿童标识、个性化广告关闭、不适宜品类过滤）与平台确认留证 | 研发 + QA + 运营 + 平台 | 真机 iOS/Android/PC 宿主测试记录与截图、权限清单/确认记录、平台能力书面/截图留证、广告标识与关闭按钮可读性截图、法务复核 |
| G9 | 上线后监控与回退：广告失败率/投诉/审核反馈监控；异常可回退无广告包/关闭入口；平台规则/合作方/数据字段变化时重新法务评估并更新隐私/商店页 | 运营 + 研发 + 法务 | 监控记录、回退方案/演练记录、平台变更评估记录 |

> 平台侧硬门禁未闭环前，本报告的「有条件通过」**不构成可上线/可提审结论**；G2–G8 全部完成并留证后，再由法务依据真实联调/平台回执出具最终上线书面意见。

---

## 6. 风险与未通过项 / 结论

### 6.1 未通过项

- **P0/P1：0 项**（基于 `f0f87fc` 源码与候选包、fake `window.tap` 与静态/文本核验）。
- **P2 建议项（不阻断）**：O1 候选包 `adSimMode`/`devMock` 死残留建议清理；O2 QA 回归已由 `7ad8637` 落盘对齐（已闭环）。
- **外部硬门禁（不列入通过项）**：G1–G9 全部待 owner 授权后执行。

### 6.2 风险清单

1. **真实宿主/真机未验证（核心风险）**：`window.tap` 真实行为、广告时长/填充/关闭回调形态/错误码、宿主权限与广告标识均需真机与平台联调；当前仅 fake `window.tap` 与单测覆盖，不得对外宣称真实广告已联调或已产生收益。
2. **平台开通与隐私声明审核周期不可控**：1187769 广告能力状态未知（需 G1），财务主体/激励计划签约/小游戏容器身份/隐私声明重审均可能延期；未闭环前不得提审广告版或对外宣传含广告。
3. **商店文案时点**：旧 v1 无广告包/商店页与 v1.1 广告版存在切换时点；v1.1 广告版提审前必须同步改商店简介/开发者的话/更新日志/隐私链接/开发者中心隐私声明，避免「无广告」与实机不一致；旧社区帖/FAQ 如有「无广告」也需更新或置顶说明。
4. **O1 静态审计误报**：候选包残留 `adSimMode` 字样可能被外部/平台静态扫描质疑为测试开关；虽无功能，建议提审前清理。
5. **QA 报告/包体对应关系（已对齐）**：QA 回归 commit `7ad8637` 已将报告更新到 `f0f87fc` / 新 hash `958258…6eb3a`；若后续源码或候选包再有任何改动，本报告与 QA 回归结论需按新基线重跑受影响套件。
6. **未成年人/个性化广告/内容过滤能力**：平台侧能力（儿童标识、个性化广告关闭、不适宜品类过滤）须在 G8 向平台确认留证；游戏内已写不开展个性化广告、不诱导观看。
7. **「10 秒」内部预期**：owner 的 10 秒诉求不得进入 UI/商店/公告/客服话术；对外统一「观看激励视频，完整观看后获得奖励，时长以平台为准」；已在文案与代码清理中验证。

### 6.3 最终结论

> **《余火誓约》v1.1 源码与 `release/taptap-v1.1/` 候选包（基线 `f0f87fc`，zip 185,473 B / SHA-256 `958258934d7c425ec8f2cf6885c58b90747dbf55ddc63239632106395176eb3a`）通过本轮内部法务合规复核，未发现 P0/P1 合规阻断项；在代码/候选包维度具备进入「owner 授权后上传/提审」流程的条件。**
>
> **该结论不代替**：owner 对平台动作的授权（G2）、app 1187769 广告能力开通与广告位审批（G1/G3/G4）、平台隐私声明变更并重审（G5）、商店文案/素材更新（G7）、真机/宿主联调与未成年人能力确认（G8）。上述硬门禁全部闭环并留真实回执前，**不得上传、不得提审、不得对外宣称已接入真实广告或已上线**。建议提审前顺手清理 O1（P2 死字段残留）；QA 回归报告已由 `7ad8637` 落盘（O2 已闭环）。

---

## 7. 复核证据（本机真实命令/输出）

> 说明：以上测试在 `/tmp/legal-v11-check/ashen-vow`（`cp -R games/ashen-vow` 的源码一致副本）执行，避免写入仓库证据文件；测试脚本/源码与仓库 `f0f87fc` 一致。未运行项（真实宿主/真机/平台）如实标注。

| # | 命令/检查 | 真实结果 |
|---|---|---|
| E1 | `git log --oneline -5`（复核开始及提交前） | 复核基线 `f0f87fc 研发: 修复 BUG-V11-01 受击无敌与 BUG-V11-02 广告展示重复上报，重建 v1.1 候选包`（父 `7aca27b QA: …`）；复核期间 QA 回归 `7ad8637 QA: 《余火誓约》v1.1 修复回归（BUG-V11-01/02 关闭）与验收报告更新` 落盘（仅 docs/测试证据更新，源码/候选包未变）；法务提交 `52cd6b1` |
| E2 | `sha256sum release/taptap-v1.1/ashen-vow-h5-v1.1.zip release/taptap-store/ashen-vow-h5-store.zip` | 新包 `958258934d7c425ec8f2cf6885c58b90747dbf55ddc63239632106395176eb3a`；旧包 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962` |
| E3 | `unzip -t release/taptap-v1.1/ashen-vow-h5-v1.1.zip` | `No errors detected in compressed data`；`unzip -l` 顶层仅 `ashen-vow/`，29 项（21 文件，无 `mock-ad.js`） |
| E4 | `git diff --stat HEAD -- games/ashen-vow/release/taptap-store` | 空（旧归档未改动） |
| E5 | `node --test tests/unit/*.test.js`（临时副本） | exit 0；`tests 188 / pass 188 / fail 0 / cancelled 0 / skipped 0`（1.05s） |
| E6 | `node tests/e2e/ad-flows.js all`（fake `window.tap`，临时副本） | exit 0；`pass=69 fail=0`（含 450ms/无默认聚焦/无自动播放、首启 60s 双口径、三入口、失败/取消/超时降级、Boss 保留、撤回/拒绝、BUG-V11-01/02 新断言） |
| E7 | `node tests/e2e/store-v11-smoke.js`（候选包，临时副本） | exit 0；`pass=27 fail=0`（静态/哈希/旧归档/无 Mock/无调试句柄；无 tap 入口隐藏/0 请求/可玩；fake tap `create({})` 无 adUnitId、isEnded=false 不发奖、isEnded=true 复活成功） |
| E8 | 候选包违禁词扫描 `grep -rnoE "10\s*秒\|10s\|固定\s*10\|免费领取\|点击即得\|必得\|必过\|无条件复活\|100%\|无广告\|纯单机\|零外网\|零权限" release/taptap-v1.1/ashen-vow` | 仅 `index.html:358`「无广告」（隐私政策历史版本说明，合规允许）与 CSS `100%`（宽高）；无 10 秒/固定 10/免费领取/点击即得/必得/必过/纯单机/零外网/零权限 |
| E9 | 候选包 Mock/后门扫描 `grep -rnE "MockAdService\|Mock\|mock-ad\|本地测试\|测试占位\|测试广告\|AV_STORE_RELEASE_QA\|AshenVow\|setting-ad-mode\|本地测试广告模拟" release/taptap-v1.1/ashen-vow` | 仅命中：`ads.js:306` 注释「严禁回退 Mock」、`ui.js:1528-1529` `devMock`/`adModeWrap`（不可达）；无 `mock-ad.js`/MockAdService/本地测试 UI/QA 句柄/设置开关；另见 O1 `adSimMode` 死字段（`storage.js`/`ui.js`/`game.js`） |
| E10 | 源码网络/外链/焦点/内购扫描（`src/ index.html css/`） | 无 `fetch(`/`XMLHttpRequest`/`WebSocket`/`sendBeacon`；无 http(s) 外链脚本（仅 data URI favicon）；`grep -rn "focus("` → `NO_FOCUS_CALL`；无 `内购/支付/payment/purchase/iap/收费` 命中；无 `adUnitId` 实际调用（仅注释）；源码 `window.tap.createRewardedVideoAd({})`（`ads.js:157`）、严格 `isEnded === true`（`ads.js:183`） |
| E11 | 解锁与广告隔离 `grep -nE "ads\|consent\|runRevives\|lastRequestAt" src/core/progression.js` | 无命中（解锁逻辑不读广告/同意字段） |
| E12 | 隐私政策逐字比对（Python 提取 `04` §4.2 与 `index.html#privacy-policy-body`、去标签/空白） | `PRIVACY_TEXT_MATCH=True`（均 2,134 字符）；`CAND_PRIVACY_IDENTICAL_SRC=True`；同意弹窗必要披露标签全部存在 |
| E13 | `diff -u index.html release/taptap-v1.1/ashen-vow/index.html` | 仅 3 处差异：新增 `AV_STORE_RELEASE` 标记；移除 `setting-ad-mode` 开发测试行；移除 `mock-ad.js` script（隐私政策/同意弹窗/广告入口/死亡/祭坛文案完全一致） |
| E14 | `diff -rq src release/taptap-v1.1/ashen-vow/src` | 仅 `ads.js`/`main.js`/`ui.js` 差异（构建剔除开发块/剥离调试句柄）、`mock-ad.js` 仅源存在；其余源码一致 |
| E15 | `04-compliance-ads.md` 修订检查：`grep -nE "2\.5\|15s\|15 秒\|15–30\|3–8\|建议 3\|不少于 2 秒\|≥2s\|≥15\|3 秒无\|180s"` | 仅命中首行修订说明（旧占位变更记录）与 `rekindleDesc` 最终值「3 秒」；广告占位值已更新为 2.0s/3.0s/20s/8000ms/120000ms/Boss 2+1/首启 60s 合并口径，无旧占位残留 |

> 本报告与 `04-compliance-ads.md` 均为法务文档；未修改源码、候选包、旧归档、平台后台或其他角色文档。真实 TapTap 宿主/真机/平台侧验证与授权留证由 §5 责任方在 owner 授权后执行并回传法务复核。

---

## 8. Wave3 最终修复复核（d9679ee，最终候选包增量）

- **最终基线**：H5 **`d9679ee`**（修复 UED P0-1/P1-1/P1-2/P1-3 及低风险 P2；父 `3e1adbb` PM PRD 勘误、`18b3b5f` UED 走查）；QA 最终回归 **`04286d7`**（`07-qa-report.md` 基线 d9679ee：unit 190/190、ad-flows 70/70、layout-audit 88/88、store-v11-smoke 27/27、P0/P1=0；UED P0-1~P1-3 / BUG-V11-07~10 Closed）；UED 复查 **`9b9020c`**（`10-ued-final.md` §6）；PM `3e1adbb`（BUG-V11-04 关闭）；法务 `04` r2 `52cd6b1`（BUG-V11-06 关闭）。
- **最终候选包**：`release/taptap-v1.1/ashen-vow-h5-v1.1.zip` **186,987 B**，SHA-256 **`e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`**；21 文件 / 29 zip 项；`unzip -t` 无错；`build-info.json`/`README.md` 一致；旧归档 `ashen-vow-h5-store.zip` SHA-256 仍 **`95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`**（`git diff HEAD -- release/taptap-store` 空）。
- **增量改动范围**（`git show --stat d9679ee` / `git diff --name-only f0f87fc..d9679ee`）：源码仅 `css/style.css`、`index.html`、`src/ui/ui.js`、`src/ui/input.js`、`src/game/player.js`；候选包同步重建（另含构建标记/测试证据）。**未改** `src/core/ads.js`、`src/config.js`、`src/core/storage.js`、`src/game/game.js`、`src/core/revive-fsm.js`、`src/core/progression.js`，故广告适配/发奖/频控/同意/隐私政策正文/解锁隔离的既有合规结论不变（§1–§4）。`index.html` 唯一改动为 `#privacy-policy-body` 初始加 `is-hidden`（配合默认折叠，政策全文 2,134 字符未改）；`player.js` 为未觉醒首点提示（P2-2）；`input.js` 仅 `pointerType==='touch'||'pen'` 才切触屏（P2-3）；`ui.js`/`css` 为 P0-1 摇杆区宽度/层级、P1-1 重燃态死亡面板压缩、P1-2 次级触控目标、P1-3 隐私政策按钮状态、P2 小项。

### 8.1 六项重点确认

| # | 确认项 | 结论 | 证据（本轮真实命令/输出） |
|---|---|---|---|
| D1 | 免费「放弃并回祭坛」在 844/667/1280 重燃+携带余火时首屏完整可见（修复前被裁切，修复后更符合「免费路径始终可用」） | **PASS** | `ui.js:1044-1049`（重燃态隐藏并清空 `#death-sub`，不重复「余火不灭」）；`css/style.css:1150-1194`（`@media (max-height:500px)` 压缩死亡面板：padding/标题/stats/banner/按钮间距/副文案/AD 标）；`css:510-515` `.btn-give-up` min-height 44；`index.html:228-234` 免费按钮与说明仍保留；QA 最终回归 `04286d7` / `qa-regress2-probe-ued.log` 60/60：三档重燃+携带 12 余火，面板 `clientHeight==scrollHeight`、`scrollTop=0`，三按钮在视口内不重叠，`give-up` 底部 341/333/551（视口 390/375/720）、高 44/44/50，`#death-sub` 隐藏且「余火不灭」全屏仅 1 次；`layout-audit` 88/88；UED P1-1 / BUG-V11-08 Closed（`10-ued-final.md` §6.2） |
| D2 | 触控命中扩展/关闭 X 不遮挡、不改变广告入口文案 | **PASS** | `css/style.css:206-217` `.icon-btn::before` 承载视觉、`::after{inset:-5px}` 提供 44×44 透明命中区，不裁剪命中区；`css:414,771,793,1158-1160` 标题次级/暂停/设置按钮 `min-height:44px`；广告按钮/免费按钮布局与 `config.ads` 文案未改（`index.html:210-238` 死亡按钮主/副文案与 `04` §4.4 一致；`player/game` 发奖逻辑未改）；QA 最终回归 `layout-audit` 88/88（HUD/关闭 X 视觉 34×34 且中心与 ±20px 命中、暂停/设置/标题按钮高 ≥44 且在视口内），`ad-flows` 70/70（全部广告/同意/重燃/祝祷断言保留通过） |
| D3 | 隐私政策按钮「查看/收起」同步、政策全文默认折叠但可展开（仍可访问、与 `04` §4.2 一致） | **PASS** | `ui.js:70` `privacyPolicyExpanded=false`；`ui.js:1682-1696` `_syncPrivacyPolicyUi()` 同步正文 `is-hidden`、`aria-expanded`、按钮文案「查看/收起《隐私政策》全文」；`init`/`populatePrivacy`/`togglePrivacyPolicy` 统一调用；`index.html:337` 政策正文初始 `is-hidden`；本轮 Python 核对仍 **`PRIVACY_TEXT_MATCH=True`（2,134 字符）**、`CAND_PRIVACY_IDENTICAL_SRC=True`、`CAND_POLICY_DEFAULT_COLLAPSED=True`；QA `layout-audit` 88/88 三档：隐私面板与同意弹窗两处按钮 查看(false/隐藏)↔收起(true/可见) 三处同步，`privacy-status` 13px；`04` §4.2 要求「可滚动全文或查看全文折叠/弹层」满足 |
| D4 | 摇杆区层级/宽度修复不改变广告/同意流程 | **PASS** | `ui.js:823-850` `_layoutJoystickZone()` 仅在 `#touch-controls` 可见且 `#skill-grid` 已布局时写 `--joy-zone-right = min(0.42W, grid.left-16)`，否则 `removeProperty` 回落 CSS 默认公式；`syncChrome()`/`onResize()` + rAF 重算；`css:876,882,988` 战斗按钮/战技 `z-index:26`、摇杆区 `z-index:20`；未改 `ads.js`/`config.js`/`storage.js`/`game.js`/`revive-fsm.js`；QA `layout-audit` 88/88（三档摇杆区右边界 328/239.5/532、按钮中心命中自身、摇杆与按钮零交集），`ad-flows` 70/70（同意弹窗/首启 60s/450ms/三入口/降级/重燃/祝祷/撤回全部保持）；同意弹窗/广告面板无改动 |
| D5 | 候选包静态门禁/无 Mock/无后门/无违禁词 | **PASS（附 O1 原始观察不变）** | 本轮独立检查：`ls release/.../src/core` 仅 `ads.js/analytics.js/progression.js/revive-fsm.js/storage.js`（无 `mock-ad.js`）；候选包 `index.html` 仅 18 个本地脚本（无 `mock-ad.js`、无外链）；违禁词扫描仅命中 `index.html:358`「无广告」（隐私政策历史版本说明，合规允许）与 `player.js:670` 注释「0.10s」（非广告文案）；候选包 Mock 扫描仅命中 `ads.js:306` 注释「严禁回退 Mock」、`ui.js:1558-1559` `devMock=false`/`adModeWrap`（不可达）；**O1 死字段残留不变**（`adSimMode` 于候选包 `storage.js`/`ui.js`/`game.js`，无 UI/无行为，建议提审前清理，不阻断）；QA `qa-regress2-scan.log`：dev/candidate timing scan `NO_MATCH`、candidate forbidden scan 仅法务历史句、main.js 调试句柄 `NO_MATCH`、`build-info` 一致、旧归档/构建保护通过；QA `store-v11-smoke` 27/27 + 本轮独立复跑 `store-v11-smoke` **27/27**（候选包无 tap 入口隐藏/0 请求/可玩；fake tap `create({})` 无 adUnitId、isEnded=false 不发奖、isEnded=true 复活成功） |
| D6 | 旧归档 SHA-256 未变 | **PASS** | 本轮 `sha256sum release/taptap-store/ashen-vow-h5-store.zip` → `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`；`git diff --stat HEAD -- release/taptap-store` 空；`build-info.json` `oldArchive.unchanged=true` |

### 8.2 本轮证据（真实命令/输出）

| # | 检查 | 真实结果 |
|---|---|---|
| F1 | `git log --oneline -8` | 最终基线 `d9679ee`；其后 `9b9020c UED`、`04286d7 QA`；法务历史提交 `52cd6b1`/`8097f68`；上游 `3e1adbb PM`、`18b3b5f UED` |
| F2 | `sha256sum release/taptap-v1.1/ashen-vow-h5-v1.1.zip release/taptap-store/ashen-vow-h5-store.zip` | 新包 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`；旧包 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962` |
| F3 | `unzip -t release/taptap-v1.1/ashen-vow-h5-v1.1.zip`（临时副本，独立执行） | `No errors detected in compressed data`；`build-info.json`：186,987 B / `e2b17244…5df72` / 21 文件 / 排除 `src/core/mock-ad.js` |
| F4 | `git diff --name-only f0f87fc..d9679ee`（源码范围） | 仅 `css/style.css`、`index.html`、`src/game/player.js`、`src/ui/input.js`、`src/ui/ui.js`；**无** `ads.js`/`config.js`/`storage.js`/`game.js`/`revive-fsm.js`/`progression.js` |
| F5 | `git diff f0f87fc..d9679ee -- ...index.html` | 唯一改动：`#privacy-policy-body` 加 `is-hidden`（默认折叠）；政策正文文本未改 |
| F6 | `node --test tests/unit/*.test.js`（d9679ee 临时副本，独立执行） | exit 0；`tests 190 / pass 190 / fail 0`（1.23s） |
| F7 | `node tests/e2e/store-v11-smoke.js`（d9679ee 候选包临时副本，独立执行） | exit 0；`pass=27 fail=0`（无 tap 隐藏/0 请求/可玩；fake tap `create({})` 无 adUnitId；isEnded=false 不发奖；isEnded=true 复活成功） |
| F8 | 隐私政策逐字比对（Python，d9679ee `index.html` vs `04` §4.2） | `PRIVACY_TEXT_MATCH=True`（均 2,134 字符）；`CAND_PRIVACY_IDENTICAL_SRC=True`；`CAND_POLICY_DEFAULT_COLLAPSED=True` |
| F9 | 候选包静态扫描（本轮） | 文件 21 个、无 `mock-ad.js`；18 个本地脚本无外链；违禁词仅 `index.html:358` 历史版本说明与 `player.js:670`「0.10s」注释；Mock 扫描仅 `ads.js:306` 注释、`ui.js:1558-1559` 不可达死引用；**O1 死字段残留不变** |
| F10 | QA 最终回归 `04286d7` 报告与日志（`qa-regress2-*.log`） | `07-qa-report.md`：基线 d9679ee、P0/P1=0、unit 190/190、ad-flows 70/70、layout 88/88、store-v11 27/27、旧 store 19/19、UED 专项探针 60/60；BUG-V11-07~10 Closed；BUG-V11-01/02/04/06 保持 Closed；外部 OBS-V11-07 仍未覆盖 |

### 8.3 观察与平台门禁（不变）

1. **O1（P2，建议清理，不阻断）**：候选包仍残留不可达的 `adSimMode` 死字段/死引用（`storage.js`/`ui.js`/`game.js`）与 `devMock`/`adModeWrap`（候选包 `ui.js`）；无 UI、无行为、无法切换 Mock；建议提审前清理，并可在构建静态门禁加 `adSimMode` 检查。
2. **O-1（UED 观察，P3，不阻断）**：`@media (max-height:500px)` 下 `.death-foot` 被隐藏（`css/style.css:1191`）；按钮副文案仍含「完整观看后发放奖励/广告时长以平台为准」与奖励说明，免费「放弃并回祭坛」按钮主文案可见且首屏完整可点，核心披露未丢；仅「不看广告不会受到额外惩罚/次数上限」等 footer 文字在 ≤500 高首屏不显示（次数上限在统计与禁用原因中仍可见）。建议后续可压缩为一行保留；不构成平台/法律硬门禁，不影响本轮结论。
3. **O3（外部未覆盖，上线硬门禁，仍未执行）**：§5 G1–G9 全部未执行、未核实——未上传 TapTap、未提交审核、未改平台后台/隐私声明；app 1187769 广告能力开通状态未查询；真实 TapTap 宿主/真机、广告填充/时长/`onClose`/`onError` 形态、宿主权限与广告标识观察、未成年人能力、商店文案/素材/隐私链接更新、owner 授权均待办。**未闭环前不得上传/提审/对外宣称已接入真实广告或已上线。**

### 8.4 最终结论（更新）

> **《余火誓约》v1.1 最终基线 `d9679ee` 与最终候选包 `release/taptap-v1.1/ashen-vow-h5-v1.1.zip`（186,987 B / SHA-256 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`）通过增量合规复核；UED P0/P1 修复未引入合规问题，原「有条件通过内部法务复核」结论保持；未发现新 P0/P1 合规阻断项。**
>
> 就代码/候选包 + fake `window.tap` 维度：**具备进入「owner 授权后上传/提审」流程的条件**；该结论不代替 §5 G1–G9 平台侧硬门禁（owner 授权、广告能力开通、隐私声明由「不处理个人信息」更新并重审、广告位审批、商店文案/素材更新、真机联调、未成年人能力确认）。G1–G9 未闭环并留真实回执前，**不得上传、不得提审、不得对外宣称已接入真实广告或已上线**。建议提审前顺手清理 O1（P2 死字段残留）；O-1 为可选优化。

*（报告结束）*
