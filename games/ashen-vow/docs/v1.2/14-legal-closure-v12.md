# 《余火誓约》v1.2「爽快远征版」· 法务修复复核与关闭报告（Wave3 Closure）

- 出具：法务合规专员
- 日期：2026-12-22（Asia/Shanghai）
- 复核基线：**当前 HEAD `a2fd222`**（最终候选包 **`3280891`**、QA 终验 `0dee34e`/`f13a80b`）；修复轮 `47e045b`（隐私政策 v1.1 / 补签 7 天 / 重复奖励 / 营地全屏等）及 `13-fix-report.md`；上游 `11-legal-final-v12.md`（法务终审 `9f92074`）、`04-compliance-v12.md`（Wave1 规范）、`05-ops-events-v12.md`/`12-ops-copy-final.md`（运营终稿）、`07-qa-report.md`（QA 最终验收）
- 复核对象（只读）：`games/ashen-vow/index.html`、`release/taptap-v1.2/ashen-vow/**`、`src/core/activities.js`、`src/ui/ui.js`、`docs/v1.2/05-ops-events-v12.md`、`12-ops-copy-final.md`、`release/taptap-v1.2/{README.md,build-info.json}`、`release/taptap-v1.1/**` 与 `release/taptap-store/**`（归档）
- 候选包实际测量：`release/taptap-v1.2/ashen-vow-h5-v1.2.zip` **238,381 B**，SHA-256 **`2c7e77772770c6f29e93c0f39dfba5d0decd021bea29c3b172fdf7cfe8c0e579`**（23 文件；`build-info.json`/`README.md`/QA 终验一致；`unzip -t` 无错）；旧归档 v1.1 `e2b17244…5df72`、旧商店 `95018b24…f962` 未变（`git diff --stat HEAD -- release/taptap-v1.1 release/taptap-store` 为空）。
- **hash 口径说明**：交接任务卡写的「238,307 B / `0c86e210…`」是 `47e045b` 时点值；`3280891` 将营地资源并入顶栏、内容区达标后重建候选包，最终实际为 **238,381 B / `2c7e7777…`**（QA `07-qa-report.md` §0/§2.1/§4/§8 已对齐；该报告第 114 行仍留有一处旧 `0c86e210…` 描述，属文档残留，不影响包体）。本报告以实际测量与最终 QA 基线的 `2c7e7777…` 为准。
- 复核方式：源码/候选包/文档只读核对；在当前源码一致的临时副本（`/tmp/legal-v12-closure/ashen-vow`）独立执行测试与 Node 边界探针；证据见 §3。**未改源码/测试/候选包/归档/平台**；未上传、未提审、未动后台。
- 严重度：**P0** = 法律/平台硬红线或实际误导；**P1** = 提审前阻断；**P2** = 应修/文案一致性问题（不阻断内部验收，部分须在对外发布前修正）；**P3** = 观察/文档项。

---

## 0. 结论摘要

**复核结论：P0 = 0，P1 = 0（P1-1 已关闭）；P2-2 / P2-3 / P2-4 / P3-1 已关闭；P2-5（`adSimMode` 死引用）仍未关闭但不阻断；新增 P2-6（运营文案/FAQ 仍按旧「无 7 天窗口」口径未同步最终实现，正式发布 FAQ/公告前由运营修正，不阻断内部验收与 owner 发布决策）。**

| 原问题（`11-legal-final-v12.md`） | 本次状态 | 依据（实测） |
|---|---|---|
| **P1-1** 隐私政策仍 v1.0、未含 v1.2 本地字段/广告解耦条款 | **CLOSED** | 游戏内与候选包均升 **v1.1**（更新/生效 2026-12-22）；新增 `progress.chapters/signIn/trials/activities`、材料/武器/皮肤/技能/特效等级；新增「二.7 签到/活动与广告互不绑定」「三.4 本地日期不进行联网校验」「历史版本 v1.0」；同意弹窗补「签到/活动进度仅保存在本机」；候选包政策正文与源逐字一致；`store-v12-smoke` 35/35、`ad-flows` 71/71 |
| **P2-1** 运营文案错字/口径 | **CLOSED（实质文案）**；遗留 **P2-6** 文档同步 | `05-ops`/`12-ops` 已改「七日签到」「不看广告也可完整通关」「八个战技」；终稿正文未出现 10 秒/必得/必过/100%/无广告卖点；但 `05-ops:43`、`12-ops:199` 仍写「不限制 7 天窗口/不写 7 天内」，FAQ 也未写 7 天期限，与已实现的 7 天窗口不一致；`12-ops` 头部候选包 hash 仍为旧 234,176/`caa1f161…` |
| **P2-2** 断签提示/补签禁用原因不可见 | **CLOSED** | `ui.js:1356` 补签禁用副文案：`余火不足，需要 200 余火` / `本周已补签，下周可再次补签` / `已超过断签后 7 天补签期限`；`:1358` 中性断签提示「连续签到已中断，明日重新开始第 1 天；已获得的限定奖励会保留」；`:1413` reasonMap 含 `window_expired` |
| **P2-3** 补签 7 天窗口未实现 | **CLOSED（实现）**；文案同步留 **P2-6** | `activities.js:115-120` `makeupExpired = gap > 7`、`makeupWindow = gap 2–7`、`makeupReason`；`makeupSignIn` 先判 `window_expired` 再扣余火（`:159`）；探针：gap=7 可补签扣余火 500→300；gap=8 返回 `window_expired` 且余火仍 500 |
| **P2-4** 重复限定奖励不一致 | **CLOSED** | `activities.js:65-90` `grantDuplicateBonus()` 同次奖励只触发一次：余火 +80 且技能结晶 +4；探针 day3（已拥特效）：+余火 80/+技能结晶 4 +当日幽影尘 10；day7（已拥皮肤）：+余火 80（叠加当日 200=280）/+技能结晶 4 |
| **P3-1** 同意弹窗本地数据摘要 | **CLOSED** | `index.html:566`（候选包 `:559`）「进度、设置、签到/活动进度与统计仅保存在本机浏览器存储中」 |
| **P2-5** 候选包 `adSimMode` 死字段/死引用 | **未关闭（P2，不阻断）** | 候选包仍含 `storage.js:173,352,356`、`ui.js:260,283,790,2173-2174`、`game.js:38,108` 的 `adSimMode`/`devMock`/`adModeWrap`；无 UI、无行为、无法切换 Mock；建议提审前清理并加构建静态门禁 |

**静态门禁/归档**：候选包 23 文件、无 `mock-ad.js`、无 `MockAdService`/`本地测试`/`测试广告`/`setting-ad-mode`/`window.AshenVow`/`AV_STORE_RELEASE_QA`；`unzip -t` 无错；禁用词扫描仅命中否定/披露句（不设抽奖/现金/实物、无内购、隐私条款历史句）；旧归档 hash 未变。
**平台门禁**：全部仍待 owner/平台，本轮未执行（详见 §4），**不得写成已提审/已上线**。

**最终判定**：**v1.2 代码/候选包维度通过法务修复复核（P0=0、P1=0，P1-1 关闭），可进入 owner 发布决策。** 仍**不可直接上传/提审/对外发布**：须完成 §4 平台门禁（owner 对平台 H5 隐私声明 `no_processing` 的书面决策、小游戏备案 `46899` 状态、商店素材/文案回读与提审授权），并在发布 FAQ/公告前由运营修正 **P2-6**（7 天补签口径与终稿头部 hash）。

---

## 1. 逐项复核明细

### 1.1 隐私政策 v1.1（P1-1 关闭）

| 检查项 | 结论 | 证据 |
|---|---|---|
| 游戏内 `index.html` 与候选包均为 v1.1 | **PASS** | 源 `index.html:347` `《余火誓约》隐私政策（v1.1）`、`:348` 更新/生效 `2026-12-22`、`:377`「本政策版本为 v1.1…历史版本 v1.0（含广告首版）在 v1.1 生效后由本版本替代」；候选包 `release/taptap-v1.2/ashen-vow/index.html:340/341/370` 同 |
| 含 v1.2 本地数据字段 | **PASS** | `index.html:354`（源）「v1.2 还可能在本地保存：章节进度与首通/评级（`progress.chapters`）、签到日期/连续天数/补签（`progress.signIn`）、每日试炼次数与词条（`progress.trials`）、活动与新手目标（`progress.activities`）、材料与武器/皮肤/技能/特效等级」；「仅本地、不上传、不共享；不因签到/活动采集设备信息、位置、通讯录或身份信息」 |
| 含签到/试炼/首通/成长与广告互不绑定 | **PASS** | `index.html:360` 二.7「签到、每日试炼、章节首通与成长系统与广告互不绑定：不观看广告也可正常参与、领取与通关；本游戏不会用广告解锁任何永久内容」 |
| 含本地日期不联网校验条款 | **PASS** | `index.html:365` 三.4「签到与活动按设备本地日期计算，本游戏不进行联网校验、不读取设备标识符以识别玩家」 |
| 保留 v1.0 原有条款（广告提供方/数据/撤回/未成年人/联系） | **PASS** | `index.html:347-380` 全文包含；未成年人 12+、不推送个性化广告、不诱导观看；历史版本说明保留 |
| 同意弹窗本地游玩摘要 | **PASS** | `index.html:566`（源）/候选包 `:559`：「进度、设置、签到/活动进度与统计仅保存在本机浏览器存储中」 |
| 候选包与源政策正文一致 | **PASS** | Python 去空白/标签比对 `CAND_PRIVACY_IDENTICAL=True`；上述 11 个关键字段全部存在（详见 §3 E3） |
| 测试断言真实覆盖 | **PASS** | `store-v12-smoke` 35/35（含隐私 v1.1/新字段/无旧口径/fake tap）；`ad-flows` 71/71（隐私全文断言已更新 v1.1）；本轮独立复跑通过 |

### 1.2 补签 7 天窗口 / 重复奖励 / 断签提示（P2-2/P2-3/P2-4）

| 检查项 | 结论 | 证据 |
|---|---|---|
| 补签窗口 gap 2–7 可补签 | **PASS** | `activities.js:115-120`；Node 探针 gap=7（lastDate=2026-12-01 → 2026-12-08）：`makeupWindow=true`、`makeupSignIn` 返回 `ok:true`，余火 500→300 |
| gap > 7 拒绝且不扣余火 | **PASS** | `activities.js:159` 先返回 `window_expired`；探针 gap=8：`ok:false reason:window_expired`，余火保持 500；`makeupReason='window_expired'` |
| 每自然周 1 次/余火不足原因 | **PASS** | `activities.js:113-121` `makeupWeekUsed`/`makeupEnoughSouls`；`ui.js:1356` 显示 `余火不足，需要 200 余火` / `本周已补签，下周可再次补签` / `已超过断签后 7 天补签期限` |
| 断签中性提示 | **PASS** | `ui.js:1358`「连续签到已中断，明日重新开始第 1 天；已获得的限定奖励会保留。」；超过 7 天追加「断签已超过 7 天，无法补签，重新开始连续签到即可。」；无倒计时/弹窗催促 |
| 重复限定奖励双发 | **PASS** | `activities.js:65-90`；探针 day3 已拥有 `fx_blood_moon`：余火 +80、技能结晶 +4、当日幽影尘 +10；day7 已拥有 `blood_moon_lord`：余火 +280（当日 200 + 替代 80）、技能结晶 +4；`grantDuplicateBonus` 单次触发 |
| 单测覆盖 | **PASS** | 本轮独立复跑 `node --test tests/unit/*.test.js`：**216/216**（较 215 新增补签 7 天边界/重复奖励双发断言） |

### 1.3 运营文案与实机一致性（P2-1 实质关闭 / 新观察 P2-6）

| 检查项 | 结论 | 证据 |
|---|---|---|
| 错字「七日日签到」已改 | **PASS** | `05-ops-events-v12.md` 全文检索无「七日日」；`12-ops-copy-final.md` 使用「七日签到」 |
| 「无广告可完整通关」歧义已改 | **PASS** | `05-ops:178`、`12-ops` 均为「不看广告也可完整通关」；`12-ops` 无「无广告」作为当前卖点（仅「无广告旧版」平台状态说明与禁用词说明） |
| 「六个战技/6 战技」已改 | **PASS** | `05-ops:188/202` 为「八个战技」/「右侧拇指战技轨 + 八个战技」；`12-ops` 同 |
| 商店/公告/FAQ 禁用词与未验证数据 | **PASS** | 扫描 `10 秒/固定 10/必得/必过/100%/免费领取/点击即得/四式/七日日` 仅命中「禁用词清单/禁止写法」自身；`12-ops` 核对说明声明无绝对化、无未验证时长/帧率/留存/收益 |
| 数字口径与实机一致 | **PASS** | 6 章、5 武器、6 皮肤（含默认；对外「五套可收集皮肤」）、8 主动战技、4 特效、4 材料+余火、七日签到、每日 3 次试炼、新手 7 目标、14 成就，与 `config.js`/候选包一致 |
| **P2-6（新观察，不阻断内部验收/owner 决策，对外发布 FAQ/公告前须改）** | **未关闭** | 实现已加 7 天窗口且游戏内文案写明「断签后 7 天内可补签」，但 `05-ops-events-v12.md:43` 仍写「实现口径：当前代码…不限制断签后 7 天窗口，故文案不写 7 天内」；`12-ops-copy-final.md:199` 仍写「P2-3 关闭（文案侧）…不写断签后 7 天内…若 H5 后续实现 7 天窗口再恢复」；FAQ `12-ops:113,131` 亦只写「断签后可用余火补签」未提 7 天期限；另 `12-ops` 头部候选包 hash 仍为旧 `234,176 B / caa1f161…`（实际最终 `238,381 B / 2c7e7777…`）。要求：运营把补签口径统一为「断签后 7 天内可补签 1 次/自然周，消耗余火 200」，删除两处「未限制 7 天」过期说明，更新头部候选包 hash/基线；随提审文案一并复核 |

### 1.4 候选包静态门禁与旧归档

| 检查项 | 结论 | 证据（真实命令输出） |
|---|---|---|
| 最终候选包 hash/大小 | **PASS** | `sha256sum` → `2c7e77772770c6f29e93c0f39dfba5d0decd021bea29c3b172fdf7cfe8c0e579`；238,381 B；`build-info.json`/`README.md` 一致；`unzip -t` → `No errors detected`；23 文件 / 排除 `src/core/mock-ad.js` |
| 无 Mock/后门/测试开关 | **PASS** | 候选包 `src/core` 仅 `activities.js/ads.js/analytics.js/progression.js/revive-fsm.js/storage.js`（无 `mock-ad.js`）；扫描 `MockAdService|mock-ad|本地测试|测试占位|测试广告|AV_STORE_RELEASE_QA|AshenVow|setting-ad-mode|本地测试广告模拟` 无命中；**P2-5 的 `adSimMode` 死字段仍存在**（见 §0 表） |
| 候选包已含本轮修复 | **PASS** | 候选包 `ui.js` 命中「连续签到已中断 / 余火不足，需要 200 余火 / window_expired / 已超过断签后 7 天补签期限」4 处；候选包 `activities.js:115,120,125,159` 含 `makeupExpired/window_expired`；候选包 `index.html` 为隐私 v1.1 |
| 禁用词扫描 | **PASS** | 仅命中 `index.html:367` 隐私条款「不设抽奖/现金/实物」、`README.txt:3`「无内购」、`ui.js:1366` 活动页说明「无付费/抽奖/实物」、`activities.js:3` 注释；无宣传性违规、无「10 秒」 |
| 旧归档未变 | **PASS** | v1.1 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`；旧商店 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`；`git diff --stat HEAD -- release/taptap-v1.1 release/taptap-store` 为空 |
| 广告适配/发奖未回退 | **PASS** | `ad-flows` 独立复跑 **71/71**；候选包 `ads.js` 仍 `window.tap.createRewardedVideoAd({})`（无 adUnitId）、严格 `isEnded===true`、无 Mock 回退；`config.ads` 三入口/20s/5·2+1/守护2/祝祷1/首启60s/8000ms/450ms 未改 |

---

## 2. 平台侧门禁（仍全部未执行，待 owner 授权/平台回执；不得写已提审/已上线）

| # | 项 | 当前状态（据 v1.1/v1.2 回执与文档） | 提审/发布前要求 |
|---|---|---|---|
| P1 | 平台 H5 隐私声明口径（**owner 决策**） | 仍 `no_processing`（audit 39832，approved）；《消消星球》1182353 已上线广告版为同口径 | 二选一由 owner 书面决定：① 更新为含 TapTap 平台激励视频说明的声明并重审；② 书面确认沿用 `no_processing` 并承担平台声明与实机含广告不一致的审核/客诉风险。**未决策前不得提审 v1.2** |
| P2 | 小游戏备案 | `filing_id=46899`、`review_state=status_pending_review`（v1.1 version 916318）；v1.2 新包需按后台要求更新/关联 | 保留备案提交/审核回执；不写「已备案通过」除非回执为通过 |
| P3 | 广告能力/广告位 | `ad-config` `status=active`，横屏位 `1065044`（`ad_spaces=[1065044,1065042]`）；v1.1 已开 `miniapp_ad_enabled=true` | 沿用；如变更需重新确认并留只读回执 |
| P4 | AI 声明/适龄 | AI 不提供 AIGC、适龄 12+ 已批准 | 事实未变，按后台必填项复核 |
| P5 | 内容预检 | v1.1 `preaudit_status=passed`、`blockers=[]` | v1.2 提交前预检 `blockers=[]` 并留快照 |
| P6 | 新包/版本 | v1.1 包 `e2b17244…`（version 1547388）审核中；线上仍 `V-20261220`（无广告旧版）；v1.2 候选包 `2c7e7777…`（238,381 B）仅本地 | `release/taptap-v1.2/` 新包新版本，**不覆盖** `release/taptap-v1.1/`、`release/taptap-store/` 与 1547388/908896；上传前核对 hash/文件数/入口；本轮未上传/未提审 |
| P7 | 商店资料/素材/隐私链接 | 商店页为 v1.1 文案（六式战技口径）；截图/视频仍为 v1 旧素材；v1.2 终稿在 `12-ops-copy-final.md`（未保存） | 按 `12-ops` 终稿（先修 P2-6 的 7 天补签口径与头部 hash）更新简介/开发者的话/推荐语/更新日志/隐私链接；截图/视频用 v1.2 真实候选包重拍；保存后回读；不得出现 Mock/内部编号/「10 秒」/未实现内容 |
| P8 | 提审 | 未提交 | 条件：owner 决策 P1、修 P2-6、备案状态、预检通过、广告开关与版本一致、更新日志写「6 章/成长/签到/试炼」、owner 对上传/提审的明确授权；提交后只按回执写「审核中」 |
| P9 | 上线后监控/回退 | v1.1 规划延续 | 监控广告失败率/客诉/审核反馈；异常可回退 v1.1/关闭广告入口；规则/合作方/数据字段变化重新法务评估 |
| P10 | 安全 | — | 提交/推送前 `python3 factory/check-secrets.py --staged`；不得提交密钥/Token/.env/私钥/账号凭据 |

---

## 3. 本轮复核证据（真实命令/输出）

> 测试在 `/tmp/legal-v12-closure/ashen-vow`（当前源码一致副本）执行；仓库/候选包只读。

| # | 检查 | 真实结果 |
|---|---|---|
| E1 | `git log --oneline -12` | 当前 HEAD `a2fd222`（QA 终验文档对齐）；候选包重建 `3280891`；修复轮 `47e045b`；运营终稿 `e9a95bc`；法务终审 `9f92074`；QA `0dee34e` |
| E2 | `sha256sum release/taptap-v1.2/ashen-vow-h5-v1.2.zip …v1.1… …taptap-store…` | v1.2 `2c7e77772770c6f29e93c0f39dfba5d0decd021bea29c3b172fdf7cfe8c0e579`（238,381 B）；v1.1 `e2b17244…5df72`；旧商店 `95018b24…f962`；`git diff --stat HEAD -- release/taptap-v1.1 release/taptap-store` 空 |
| E3 | 隐私 v1.1 逐字/关键字段比对（Python） | `CAND_PRIVACY_IDENTICAL=True`；`隐私政策（v1.1）`、`2026-12-22`、`progress.chapters`、`progress.signIn`、`progress.trials`、`progress.activities`、`材料与武器/皮肤/技能/特效等级`、`签到/活动与广告互不绑定`、`不进行联网校验`、`本政策版本为 v1.1`、`历史版本 v1.0` 全部 `True`；同意弹窗源/候选包均含「签到/活动进度与统计仅保存在本机」 |
| E4 | 补签/重复奖励 Node 探针 | gap=7：`makeupWindow=true`、`ok:true`、余火 500→300；gap=8：`makeupExpired=true`、`reason=window_expired`、`ok:false`、余火保持 500；day3 已拥特效：余火 +80、技能结晶 +4、幽影尘 +10；day7 已拥皮肤：余火 +280（含当日 200）、技能结晶 +4 |
| E5 | `node --test tests/unit/*.test.js` | exit 0；**216 / pass 216 / fail 0** |
| E6 | `node tests/e2e/ad-flows.js all` | exit 0；**pass=71 / fail=0** |
| E7 | `node tests/e2e/v12-flows.js` | exit 0；**pass=14 / fail=0** |
| E8 | `node tests/e2e/store-v12-smoke.js` | exit 0；**pass=35 / fail=0**（隐私 v1.1/无 Mock/无后门/旧归档/fake tap） |
| E9 | `unzip -t release/taptap-v1.2/ashen-vow-h5-v1.2.zip` | `No errors detected in compressed data`；候选包 23 文件、无 `mock-ad.js`、无 Mock/QA 句柄/setting-ad-mode |
| E10 | 候选包禁用词扫描 | 仅命中否定/披露句：`index.html:367`（不设抽奖/现金/实物）、`README.txt:3`（无内购）、`ui.js:1366`（无付费/抽奖/实物）、`activities.js:3` 注释；无「10 秒/固定 10/必得/必过/100%/免费领取/点击即得/七日日/六个战技」 |
| E11 | 运营文案扫描 | `05-ops`/`12-ops` 已无「七日日签到/无广告可完整通关/六个战技/6 战技」；但 `05-ops:43`、`12-ops:199` 仍含「不限制断签后 7 天窗口/不写 7 天内」及 `12-ops` 头部旧 hash `caa1f161…`；FAQ `:113/:131` 未写 7 天期限 → P2-6 |
| E12 | 候选包 `adSimMode` 残留扫描 | 仍命中 `ui.js:260,283,790,2173-2174`、`storage.js:173,352,356`、`game.js:38,108`（`adSimMode`/`devMock`/`adModeWrap`）→ P2-5 未关闭（不阻断） |
| E13 | QA 报告对照 | `07-qa-report.md`：最终基线 `f13a80b`/`3280891`，最终候选包 `2c7e7777…`（238,381 B），P0=0/P1=0、216/216、ad-flows 71/71、store-v12 35/35、layout 101/101；§2.2 第 114 行残留旧 `0c86e210…` 描述（文档项，以 §0/§2.1/§4/§8 最终值为准） |

---

## 4. 仍需完成项（按优先级）

1. **对外发布前（运营，P2-6）**：同步 `05-ops-events-v12.md` §1.1/FAQ 与 `12-ops-copy-final.md` 的补签口径为「断签后 7 天内可补签 1 次/自然周，消耗余火 200」；删除「不限制 7 天窗口/文案不写 7 天内」过期说明；更新 `12-ops` 头部候选包 hash 为 `238,381 B / 2c7e7777…`（或删旧 hash 引用）。不影响内部验收与 owner 发布决策，但发布 FAQ/公告/商店页前须改并由法务复核。
2. **提审前（owner/运营/法务，平台门禁）**：owner 书面决策平台 H5 隐私声明口径（更新声明重审或确认沿用 `no_processing`）；确认小游戏备案 `46899` 状态；按终稿更新商店文案/隐私链接并用 v1.2 真实包重拍截图/视频；预检通过；owner 授权上传/提审。
3. **可选清理（H5，P2-5，不阻断）**：提审前清理 `adSimMode`/`devMock`/`adModeWrap` 死字段/死引用并在构建脚本加静态门禁。
4. **文档小项（QA/lead，P3）**：`07-qa-report.md:114` 的旧 hash 描述可顺手更新为 `2c7e7777…`；`12-ops` 头部「待法务终审 P1-1/P2-1 关闭」可更新为已关闭（本报告）。

---

## 5. 最终结论

> **《余火誓约》v1.2 修复复核结论：P0 = 0，P1 = 0；原 P1-1（隐私政策 v1.1）已关闭；P2-2 / P2-3 / P2-4 / P3-1 已关闭；P2-5（`adSimMode` 死引用）未关闭但不阻断；新增 P2-6（运营补签 7 天口径与终稿头部 hash 未同步最终实现，发布前须改）。**
>
> **在当前基线 `a2fd222` / 最终候选包 `238,381 B / 2c7e7777…` 上，代码与候选包维度满足法务合规要求，可进入 owner 发布决策。** 仍**不可直接上传/提审/对外发布**：须完成 §2 平台门禁（owner 对平台隐私声明口径的书面决策、备案 46899、商店素材/文案更新与回读、owner 对上传/提审的授权），并在发布产品公告/FAQ 前修正 P2-6。本轮未上传、未提审、未改平台后台、未发布任何文案。

*（报告结束）*
