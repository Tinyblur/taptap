# 《余火誓约》v1.2「爽快远征版」· 法务实现终审（Wave3）

- 出具：法务合规专员
- 日期：2026-12-22（Asia/Shanghai）
- 复核基线：H5 研发 **`00a8f76`**（实现报告；核心实现 `11c9ba1`、测试 `d090c0a`、候选包 `cf63b8f`）；上游文档 `00-lead-plan.md`、`01-prd.md`、`02-ued-layout-v12.md`、`03-art-vfx-v12.md`、`04-compliance-v12.md`（Wave1 法务审查）、`05-ops-events-v12.md`、`06-implementation.md`
- 复核对象（只读）：`src/config.js`、`src/core/activities.js`、`src/core/storage.js`、`src/core/progression.js`、`src/core/ads.js`、`src/core/revive-fsm.js`、`src/ui/ui.js`、`index.html`、`scripts/build-taptap-v1.2-package.js`、`release/taptap-v1.2/**`、`tests/**`、`release/taptap-v1.1/**` 与 `release/taptap-store/**`（归档）
- 候选包核实：`release/taptap-v1.2/ashen-vow-h5-v1.2.zip` **234,176 B**，SHA-256 **`caa1f1611eb2262ffb91c79da905bedc1616f6a155a41254bfdc7da0eb47cdae`**（23 文件；`build-info.json` 一致；排除 `src/core/mock-ad.js`）；v1.1 归档 `e2b17244…5df72`、旧商店归档 `95018b24…f962` 均未变（`git diff --stat HEAD -- release/taptap-v1.1 release/taptap-store` 为空）
- 复核方式：源码/候选包/文档逐项只读核对；测试在源码一致的临时副本 `/tmp/legal-v12/ashen-vow` 独立执行；本机真实命令输出见 §8。**未改源码/测试/候选包/归档/平台**；本轮不上传、不提审、不动后台。
- 声明：本报告只覆盖源码与本地候选包、fake `window.tap` 与静态/文本核验，**不代替真机/真实宿主/平台审核与 owner 授权**。凡未验证项均已标注，不写成已完成。
- 结论用语：**P0** = 违反法律/平台硬红线或可造成实际误导；**P1** = 提审前必须修复的合规缺口（不阻断内部功能验收）；**P2** = 建议修复/文案一致性（不阻断提审，但应在本轮或提审前一并处理）。

---

## 0. 结论摘要

**总体：v1.2 实现层面「有条件通过」——P0 = 0，P1 = 1（隐私政策未按 `04-compliance-v12.md` §4.3 更新），P2 = 5 类文案/一致性项。**

- **虚拟奖励铁律：PASS**。7 日签到（第 3 天限定特效、第 7 天限定皮肤）、每日试炼、新手燃火计划、章节首通、武器/皮肤/技能/特效成长，源码与候选包全部为**游戏内虚拟奖励**；无实物/现金/红包/抽奖/转盘/概率付费/网赚/付费购买/内购/现金兑换/广告解锁永久内容；签到/试炼页面无广告按钮，不看广告可领/可参与；补签只消耗余火 200；`progression.js` 不读 `ads`/`consent`。
- **离线本地/存档迁移：PASS**。仅 `localStorage`、本地日期、无联网/无个人信息/无排行榜；`SAVE_VERSION=3`，v1/v2 旧档迁移**保留同意键、`firstLaunchAt`/`lastRequestAt`/复活计数等广告字段、成就/被动/碑文/Boss 状态**，幂等；签到限定（血月系）不自动补发；独立同意键 `ashen_vow_consent_v1` 仍为权威。
- **广告/隐私不回退：PASS**。`src/core/ads.js`、`revive-fsm.js` 与 v1.1 基线**未改动**；`config.ads` 仍为三入口 / 20s 冷却 / 每局 5 / Boss 2+1 / 守护 2 / 祝祷 1 / 首启 60s / 8000ms 加载超时 / 450ms 防误触；`window.tap.createRewardedVideoAd({})` 单例、无 adUnitId、严格 `isEnded===true`；候选包无 `mock-ad.js`/Mock 组件/测试开关；广告 E2E 71/71、商店冒烟 34/34。
- **P1 必须修复（提审/对外发布前阻断）**：游戏内与候选包的《隐私政策》**仍为 v1.0**，未按 `04-compliance-v12.md` §4.3 增补 v1.2 新增本地数据字段（签到日期/连续天数/补签、试炼次数/词条、章节首通/评级、材料、武器/皮肤/技能/特效等级），也缺少「签到/试炼与广告互不绑定」条款，版本号/日期未升版。不修则「政策声明与实际本地数据处理不一致」，且与商店页/开发者中心四处一致性要求冲突（详见 §7 P1-1）。
- **P2 建议（不阻断内部验收，提审前应处理）**：
  1. 运营文案 4 处错字「七日日签到」与售卖点「无广告可完整通关」歧义（`05-ops-events-v12.md`，提审前必改，见 §7 P2-1）；
  2. 断签提示与「补签余火不足」原因未在 UI 可见（`ui.js` 仅显示补签按钮/说明，未显示 `04` §4.1 要求的中性断签提示与余火不足原因，见 §7 P2-2）；
  3. 补签「断签后 7 天内」限制未实现（代码仅校验断签 + 每自然周 1 次；文案称「7 天内」，行为更宽，见 §7 P2-3）；
  4. 签到限定重复发放的替代奖励与 PRD 不完全一致（皮肤重复仅 +余火 80、特效重复仅 +技能结晶 4；PRD 写「余火×80 + 技能结晶×4」，见 §7 P2-4）；
  5. 候选包仍残留不可达的 `adSimMode` 死字段/死引用（沿用 v1.1 观察 O1，无 UI/无行为，见 §7 P2-5）。
- **交付与提审边界**：代码/候选包维度**可交付 lead 进入内部验收**；但**不具备提审条件**，须先修 P1-1 + P2-1，并完成 §5 平台门禁（尤其 owner 对平台 H5 隐私声明 `no_processing` 的书面决策、备案 46899 状态、商店文案/素材更新、owner 授权）。**本轮未上传/未提审/未改后台**。

---

## 1. 虚拟奖励铁律审查（PASS）

### 1.1 奖励清单与来源（源码实核）

| 项 | 实现（`src/config.js` / `src/core/activities.js`） | 性质 | 结论 |
|---|---|---|---|
| 7 日签到 | `config.activities.signIn.rewards`（749–763）：第 1/2/4/5/6 天余火/材料/技能结晶；**第 3 天 `fxSkin:'fx_blood_moon'`+幽影尘 10；第 7 天 `skin:'blood_moon_lord'`+余火 200** | 游戏内虚拟 | PASS；与 PRD §3.1 一致 |
| 断签/补签 | `activities.js:135–150`：断签后补签、消耗 `makeupCostSouls:200`、每自然周 1 次（`makeupWeek`/`makeupUsed`）；无付费/广告路径 | 游戏内虚拟 | PASS（P2-3 见 §7） |
| 每日试炼 | `config.activities.trials`（765–780）：3 次/日、2 词条（`activities.js:153–168` 按 `hash('trial:'+date)` 确定性抽取）、首通余火 60+材料 12+技能结晶 2、重复 40+8、失败 10 | 游戏内虚拟 | PASS；确定性，非抽奖 |
| 新手燃火计划 | `config.activities.novicePlan`（781–792）：7 目标、`checkNovice` 达成即发一次（`activities.js:266–293`） | 游戏内虚拟 | PASS；无惩罚、不强制 |
| 章节首通 | `config.chapters` 各章 `firstClear`（余火/材料/武器/皮肤/技能/特效），`game.js` 首通只发一次、重玩只给材料 | 游戏内虚拟 | PASS |
| 武器 5 把 / 皮肤 6 套（含默认）/ 特效 4 套 / 技能 8 个 | `config.weapons`（523+）/`skins`（591+）/`fxSkins`（633+）/`skillLevels`；解锁走章节/精英/中 Boss/签到，升级消耗余火+材料/技能结晶 | 游戏内虚拟 | PASS；无付费/广告解锁 |

### 1.2 禁止项复核（源码/候选包扫描 + 代码审查）

| 禁止项 | 结论 | 证据 |
|---|---|---|
| 实物/现金/红包/网赚/兑换码 | **PASS** | 全仓无相关发放逻辑；候选包相关字样仅出现在「不设抽奖/现金/实物」声明与隐私条款（`index.html:364`、`ui.js:1214`、`activities.js:3`） |
| 抽奖/转盘/概率抽奖/随机付费 | **PASS** | 试炼词条按日期 `hash` 确定性（`activities.js:153–168`），无随机抽取玩家奖励；无抽卡/转盘代码；商店文案禁用「随机」诱导 |
| 付费购买/内购/付费加速 | **PASS** | 全仓无支付/充值/购买 API 或入口；`grep -rnE "内购|支付|payment|purchase|\biap\b|充值|商城" release/taptap-v1.2/ashen-vow --include=*.js --include=*.html --include=*.txt` 仅命中 `README.txt:3`「无账号、无内购」声明 |
| 广告解锁永久内容 | **PASS** | `config.ads` 三入口仅临时复活/守护/祝祷；`progression.js` 无 `ads`/`consent` 读取（grep 无命中）；`ui.js` 签到/试炼/成长无广告按钮；E2E 断言「签到页无观看激励视频/付费」通过（`store-v12-smoke` 34/34） |
| 签到/试炼与广告解耦 | **PASS** | `_campEventsHtml`（`ui.js:1180–1225`）仅有领取/补签/进入试炼按钮；无广告入口；`store-v12-smoke` 检查 `!/观看激励视频|充值|付费购买/.test(signin.text)` 通过 |
| 未成年人诱导 | **PASS（文案需按 P2-2 优化）** | 签到无倒计时/弹窗打断；断签不回收；营地说明「游戏内虚拟资源、离线本地、不收集个人信息」；12+ 提示保留（`index.html:370`） |

---

## 2. 离线本地 / 隐私 / 存档迁移（PASS，隐私政策文本除外→P1-1）

| 项 | 结论 | 证据 |
|---|---|---|
| 纯本地、无联网、无个人信息 | **PASS** | 签到/试炼逻辑在 `activities.js`（无 DOM/localStorage/网络）；候选包无 `fetch/XHR/WebSocket/beacon`、无外链脚本（仅 data URI favicon）；新增数据仅 `localStorage` |
| 本地日期 | **PASS** | `activities.js:19–22` `dateKey` 用设备本地 `YYYY-MM-DD`；无服务器/时区服务；同日重复领取被拒（`claimSignIn` 119） |
| 改本地时间的边界 | **PASS** | 不做联网校验、不封禁；仅 `lastDate` 防同日重复；属单机虚拟资源，无经济价值；对外口径见 `04-compliance-v12.md` §2.2（FAQ 草稿已含） |
| 存档 v1/v2→v3 迁移 | **PASS** | `storage.js:11` `SAVE_VERSION=3`；`migrateSaveV3`（410+）/`normalizeSave`（478+）：独立同意键与 `ads` 字段原样保留；本机探针：`consent=declined`、`lastRequestAt=222`、`firstLaunchAt=111`、成就/被动/碑文/Boss 状态保留，迁移后二次加载幂等；`blood_moon` 皮肤/特效**未被补发**（签到限定） |
| 不重置同意/冷却 | **PASS** | 迁移读取 `consent`/`normalizeAds(raw.ads)`；App 仍以 `AV.ConsentStore`（`ashen_vow_consent_v1`）为权威 |
| 不阻塞核心玩法/无广告可参与 | **PASS** | 签到/试炼为营地可选页签；无广告可参与（`store-v12-smoke` 34/34 + 本轮独立复跑 `sim-playthrough.js`：6 章 `cleared=true`、`victory=true`、`allCleared=true`、8 技能、各章 deaths=0、终 Boss phase=2）；首启 60s 广告门控不影响签到 |
| **隐私政策同步** | **FAIL（P1-1）** | `index.html:347` 仍「隐私政策（v1.0）」、字段仅 v1.0 范围（352），未含 `signIn/trials/activities/chapters/材料/武器/皮肤/技能/特效`；缺少「签到/试炼与广告互不绑定」条款；候选包 `release/taptap-v1.2/ashen-vow/index.html:340/367` 同样为 v1.0 |

---

## 3. 广告 / 隐私不回退（PASS）

| 项 | 结论 | 证据 |
|---|---|---|
| 适配器/发奖不变 | **PASS** | `git diff d9679ee..00a8f76 -- src/core/ads.js src/core/revive-fsm.js` **为空**；候选包 `ads.js:157` `createRewardedVideoAd({})`、`:183` 严格 `res.isEnded === true`；无 `adUnitId` |
| 频控/首启/防误触 | **PASS** | `config.ads`（1050–1090）：`cooldownMs 20000`、`firstLaunchDelayMs 60000`、`loadTimeoutMs 8000`、`armDelayMs 450`、`limits perRun 5 / perBoss 2 / perRunDropProtect 2 / perCycleBlessing 1`、`rekindle.perBossExtra 1`；与 v1.1 一致 |
| 三入口与无广告通关 | **PASS** | `ad-flows` 独立复跑 **71/71**；`playthrough` 桌面/移动 6 章 `verdict=true`、`adRequests=0`；`store-v12-smoke` 无宿主时入口隐藏/0 请求/可玩 |
| 同意键/撤回 | **PASS** | `storage.js:13,607+` `ashen_vow_consent_v1` 权威；`store-v12-smoke` 校验拒绝后 `adService=null/provider=none/consentKey=declined` |
| 候选包无 Mock/后门 | **PASS（P2-5 死字段）** | 候选包无 `mock-ad.js`、无 `MockAdService`、无 `window.AshenVow`、无 `AV_STORE_RELEASE_QA`、无 `setting-ad-mode` 行；`build-info.json` `excluded:["src/core/mock-ad.js"]`；残留不可达 `adSimMode` 死字段（见 §7 P2-5） |
| 不卖永久数值/不承诺时长 | **PASS** | 三入口仅临时奖励；`config.ads.placements` 文案均「广告时长以平台为准」；候选包无「10 秒/固定时长」文案（`player.js` 的 `10s` 为前压位移注释） |

---

## 4. 内容 / 适龄 / AI / 软著 与商店文案

### 4.1 内容与适龄

| 项 | 结论 | 说明 |
|---|---|---|
| 新增章节/中 Boss/敌人命名 | **PASS** | 灰烬回廊/断誓长桥/熔炉深井/幽影墓道/霜烬高塔/无冠王座；熔炉守卫/霜影骑士/影缚骑士等为原创奇幻设定，无真实人物/第三方 IP |
| 皮肤「血月誓约」、特效「血月」 | **PASS（视觉需目视确认）** | 名称与配色为奇幻血月/暗红金，无血腥写实表现；收益/解锁仅签到；建议美术/QA 目视确认 VFX/截图无血腥、恐怖惊吓或性暗示，维持「不含血腥表现」表述 |
| 成就/技能名（五连烈焰、炎龙破、余火壁垒等） | **PASS** | 原创、无绝对化/诱导；14 成就均不依赖广告 |
| 适龄分级 | **PASS（维持 12+）** | 像素奇幻动作、无血腥；`index.html:370` 12+ 提示；不建议下调；如平台按新内容要求复核，按后台必填项处理 |
| AI 接入声明 | **PASS（沿用）** | 仍为「不提供 AIGC 服务」，v1.2 未引入生成式 AI 功能；无需变更 |
| 软著/版号/备案 | **外部门禁** | v1.1 口径：软著/版号非必填（H5 试玩/测试形式），小游戏备案 `filing_id=46899` 待审；v1.2 新版本按平台要求更新/关联备案，不提前宣称已备案 |

### 4.2 商店/公告/FAQ 文案（05-ops 草稿）

- 总体：草稿已如实写明「6 章/5 武器/5 皮肤（非默认）/4 特效/8 战技/签到/试炼/虚拟奖励/无内购/可选激励视频」，未写「10 秒」、未写未验证通关时长/帧率/留存/收益，未见「必得/必过/100%/最/第一/唯一」。
- 强制修改点（P2-1，提审前必须改）：
  1. 4 处错字「**七日日签到**」→「**七日签到**」（`05-ops-events-v12.md:163,170,177,204`）；
  2. 售卖点「**无广告可完整通关**」（`:178`）改写为「**不看广告也可完整通关**」，避免被读成「游戏无广告」；
  3. 更新公告第 2 条「**六个战技**与普攻…统一收拢」（`:202`）与截图建议「+ **6 战技**实战」（`:188`）应改为「**八个战技**」或「战技与普攻…」，与 v1.2 实机 8 战技一致；
  4. 补签描述「断签后 7 天内可补签」与实现不一致（实现无 7 天窗口，见 §7 P2-3）：统一为「断签后可补签 1 次/自然周（余火 200）」或实现 7 天限制。
- 其他：`更新公告`「不变的部分」写「无内购、无账号、进度仅存本地」属实；不得新增「排行榜/联机/云存档/已有 N 万玩家」等未实现内容。

---

## 5. 平台侧门禁（v1.2 提审前，全部待 owner 授权；本轮未执行）

| # | 项 | 现状（v1.1 回执，起点） | v1.2 要求/证据 |
|---|---|---|---|
| P1 | 平台 H5 隐私声明口径（**owner 决策**） | 仍 `no_processing`（audit 39832，approved）；v1.1 以该口径提审并开广告；《消消星球》1182353 同口径 | 二选一由 owner 书面决定：① 更新为含 TapTap 平台激励视频说明的声明并重审；② 书面确认沿用 `no_processing` 并承担口径一致性风险。**未决策前不得提审 v1.2** |
| P2 | 小游戏备案 | `filing_id=46899`、`status_pending_review`（v1.1 version 916318） | v1.2 新包按后台要求更新/关联备案；保留回执；不写「已备案通过」除非回执为通过 |
| P3 | 广告能力/广告位 | `ad-config` `status=active`，横屏位 `1065044` | 沿用；如变更位/方向需重新确认；保留只读回读回执 |
| P4 | AI 声明/适龄 | AI 不提供 AIGC、适龄 12+ 已批准 | 事实未变，按后台必填项复核 |
| P5 | 内容预检 | v1.1 `preaudit_status=passed`、`blockers=[]` | v1.2 提交前预检通过并留快照 |
| P6 | 新包/版本 | v1.1 包 `e2b17244…` 审核中（version 1547388），线上仍 `V-20261220` | v1.2 包 `caa1f161…`（234,176 B）放 `release/taptap-v1.2/`，**不覆盖** 1547388/`release/taptap-v1.1/` 与 908896/旧归档；上传前核对 hash/文件数/入口 |
| P7 | 商店资料/素材/隐私链接 | v1.1 文案已保存；截图/视频仍为 v1 旧素材 | 按 §4.2 修订后更新简介/开发者的话/推荐语/更新日志/隐私链接；截图/视频用 v1.2 真实候选包重拍；不得出现 Mock/内部编号/「10 秒」/未实现内容；保存后回读 |
| P8 | 提审注意 | — | 先修 P1-1、P2-1 与 owner 决策；更新日志写明「6 章/成长/签到/试炼」；提交后只按回执写「审核中」；不提前宣布上线 |
| P9 | 上线后监控/回退 | v1.1 规划延续 | 监控广告失败率/客诉；异常可回退 v1.1/关闭广告入口；规则/合作方/字段变化时重新法务评估 |
| P10 | 安全 | — | 提交/推送前 `python3 factory/check-secrets.py --staged`；不得提交密钥/Token/.env/私钥/账号凭据 |

---

## 6. QA / 合规验收 Checklist（v1.2）

### A. 虚拟奖励与活动
- [ ] A1 签到 7 天奖励与 PRD/`config.activities.signIn` 一致；第 3 天 `fx_blood_moon`、第 7 天 `blood_moon_lord`。
- [ ] A2 同日重复领取被拒；跨日递增；断签归零；第 8 天循环；限定不重复发放。
- [ ] A3 补签仅余火 200、1 次/自然周；失败不扣余火；无付费/广告补签入口。
- [ ] A4 试炼 3 次/日、词条按日期确定性、首通/重复/失败奖励与 PRD 一致；无付费/广告加次数。
- [ ] A5 章节首通只发一次、重玩只给材料；新手燃火计划 7 目标、仅一次、不完成无惩罚。
- [ ] A6 武器/皮肤/技能/特效升级只消耗游戏内资源；`progression.js` 不读 ads/consent；不拥有皮肤/不签到可完整通关。
- [ ] A7 候选包/UI 全量文案扫描：无实物/现金/红包/抽奖/转盘/付费/内购/兑换码/网赚；无「必得/必过/100%/最/第一/唯一」；无「10 秒/固定时长/免费领取/点击即得」。

### B. 离线/隐私/迁移
- [ ] B1 签到/试炼/成长全程无新增网络请求、无新增权限、无排行榜/分享。
- [ ] B2 本地仅约定键/字段；不存个人信息；存储异常优雅降级。
- [ ] B3 v1/v2→v3 迁移：进度/成就/被动/碑文/Boss 状态不丢；同意键、`lastRequestAt`、`firstLaunchAt`、复活计数不重置；迁移幂等；不补发签到限定。
- [ ] B4 本地日期边界：同日不可重复；改时间不封禁/不清档/不扣奖励；无联网校验。
- [ ] B5 **隐私政策已升版 v1.1**：包含 v1.2 本地字段（签到/试炼/活动/章节/材料/成长）、签到与广告互不绑定条款；游戏内面板/商店页/开发者中心/隐私文档四处一致（P1-1 关闭条件）。

### C. 广告/隐私不回退
- [ ] C1 三入口、20s、5/2+1/2/1、首启 60s 双口径、450ms、无默认聚焦/无自动播放、无广告可通关（6 章 + 试炼）。
- [ ] C2 同意键 `ashen_vow_consent_v1` 权威；拒绝/撤回 0 创建/0 请求/0 入口；可重新开启。
- [ ] C3 失败/取消/超时/无填充不发奖、不扣次数/资源；`isEnded===true` 才发奖；发奖幂等。
- [ ] C4 候选包无 `mock-ad.js`/MockAdService/`setting-ad-mode`/`window.AshenVow`/`AV_STORE_RELEASE_QA`；`window.tap` 缺失时入口隐藏/0 请求/可玩。
- [ ] C5 无「10 秒/固定时长」；不卖永久数值；广告不解锁永久内容。
- [ ] C6 旧归档 v1.1（`e2b17244…`）与旧商店包（`95018b24…`）hash 未变。

### D. 内容/平台/文案
- [ ] D1 新增章节/敌人/皮肤/技能名无第三方 IP/违规内容；VFX/截图无血腥/恐怖写实；维持 12+。
- [ ] D2 商店页/公告/FAQ 按 §4.2 修订（含 P2-1 全部修改点）；截图/视频为 v1.2 真实构建；保存后回读。
- [ ] D3 平台 H5 隐私声明口径 owner 决策留证；小游戏备案/预检/提审回执如实记录；不提前宣称通过/上线。
- [ ] D4 提交/推送前密钥扫描通过；回执归档；上线后监控与回退方案就绪。

---

## 7. 必须修复 / 建议项清单（含位置）

| # | 级别 | 问题 | 位置/证据 | 修复要求 |
|---|---|---|---|---|
| P1-1 | **P1（提审/对外发布前阻断）** | 隐私政策仍 v1.0，未披露 v1.2 新增本地数据，缺「签到/试炼与广告互不绑定」条款，版本未升版 | `index.html:347,352,374`；候选包 `release/taptap-v1.2/ashen-vow/index.html:340,367`；对照 `04-compliance-v12.md` §4.3 | 按 §4.3 增补「一、收集什么（本地数据）」第 3 条、「二、广告如何工作」第 7 条、「三、数据与权限」第 4 条，版本改 v1.1 并更新日期；重建候选包；同步商店页/开发者中心/隐私文档四处一致；QA 断言游戏内面板含新字段 |
| P2-1 | P2（提审前必改） | 文案错字与歧义：4 处「七日日签到」；「无广告可完整通关」；「六个战技/6 战技」与实机 8 战技不一致 | `05-ops-events-v12.md:163,170,177,178,188,202,204` | 改「七日签到」；改「不看广告也可完整通关」；改「八个战技」或去掉数量；与实机核对后随商店页提交 |
| P2-2 | P2 | 断签中性提示与「补签余火不足」原因未在 UI 可见（仅显示补签按钮/一段说明） | `ui.js:1204–1207`；`04-compliance-v12.md` §4.1 要求「连续中断，明日重新开始」+「余火不足，需要 200 余火」 | 在签到卡内增加断签提示行；补签按钮禁用时显示原因（或 title/说明文案），不弹窗催促 |
| P2-3 | P2（文案/实现一致性） | 补签无「断签后 7 天内」限制（代码只校验断签+每自然周 1 次），文案称「7 天内」 | `activities.js:135–150`；`05-ops-events-v12.md:43,213,226` | 二选一：实现 7 天窗口；或文案统一为「断签后可补签 1 次/自然周（余火 200）」。不得让对外文案与行为不一致 |
| P2-4 | P2（配置/PRD 一致性） | 签到重复奖励替代值与 PRD 不一致：皮肤重复仅 +余火 80，特效重复仅 +技能结晶 4；PRD 为「余火×80 + 技能结晶×4」 | `activities.js:79–88`；`config.activities.signIn.duplicateSouls/duplicateSkillShard` | 对齐 PRD 或明确「皮肤/特效各自替代规则」并同步 PRD/文档；若 UI/商店未写具体数值则无虚假宣传，但需内部口径一致 |
| P2-5 | P2（沿用 v1.1 O1） | 候选包残留不可达 `adSimMode` 死字段/死引用（无 UI/无行为/无法切换 Mock） | 候选包 `storage.js:173,352,356`、`ui.js:260,283,781,2020–2021`、`game.js:38,108` | 提审前清理并在构建静态门禁加 `adSimMode` 检查；不阻断本轮 |
| P3-1 | P3（可选） | 同意弹窗/隐私面板正文未新增签到/试炼本地数据摘要 | `index.html` 同意弹窗；`ui.js` 隐私面板 | P1-1 修复时可在同意弹窗「本地游玩」条目补一句「签到/活动进度也只保存在本机」，非必须 |

---

## 8. 复核证据（本机真实命令/输出）

> 测试在 `/tmp/legal-v12/ashen-vow`（`cp -R games/ashen-vow` 的源码一致副本）执行，避免写入仓库证据文件；基线 `00a8f76`。

| # | 检查 | 真实结果 |
|---|---|---|
| E1 | `git log --oneline -10` | 基线 `00a8f76`；核心 `11c9ba1`、测试 `d090c0a`、候选包 `cf63b8f`；文档 `04-compliance-v12.md`（法务 Wave1 `8698b7c`） |
| E2 | `sha256sum release/taptap-v1.2/ashen-vow-h5-v1.2.zip release/taptap-v1.1/… release/taptap-store/…` | v1.2 `caa1f1611eb2262ffb91c79da905bedc1616f6a155a41254bfdc7da0eb47cdae`（234,176 B）；v1.1 `e2b17244…5df72`；旧商店 `95018b24…f962` |
| E3 | `git diff --stat HEAD -- release/taptap-v1.1 release/taptap-store` | 空（旧归档未改） |
| E4 | `git diff d9679ee..00a8f76 --stat -- src/core/ads.js src/core/revive-fsm.js` | 空（广告适配/发奖/状态机未改动） |
| E5 | `node --test tests/unit/*.test.js`（临时副本） | exit 0；**215 / pass 215 / fail 0** |
| E6 | `node tests/e2e/ad-flows.js all`（临时副本） | exit 0；**pass=71 / fail=0**（首启 60s/20s/三入口/重燃/守护/祝祷/失败降级/无宿主/右移键位） |
| E7 | `node tests/e2e/v12-flows.js`（临时副本） | exit 0；**pass=14 / fail=0**（营地 6 页签/武器技能升级/皮肤特效/7 日签到/试炼/章节首通与锁章/武器切换） |
| E8 | `node tests/e2e/store-v12-smoke.js`（候选包，临时副本） | exit 0；**pass=34 / fail=0**（无 Mock/无 QA 句柄/无外网/无宿主降级/fake tap isEnded=false 不发奖、isEnded=true 复活/签到无广告） |
| E9 | 候选包静态扫描（Mock/后门/违禁词） | 无 `mock-ad.js`/`MockAdService`/`window.AshenVow`/`AV_STORE_RELEASE_QA`/`setting-ad-mode`；违禁词仅命中「不设抽奖/现金/实物」声明、隐私条款历史句与 CSS/注释；无「10 秒/固定 10/免费领取/点击即得/必得/必过」 |
| E10 | 存档迁移探针（Node，v2 旧档含 consent/ads/成就/被动/碑文/Boss 状态） | 迁移后 `version 3`、`consent=declined`、`lastRequestAt=222`、`firstLaunchAt=111`、成就 `["first_blood","combo_10"]`、被动/碑文/Boss/精英状态保留；`blood_moon` 皮肤/特效未补发；二次迁移幂等（weapons 一致） |
| E11 | `grep -nE "\bads\b|consent" src/core/progression.js` | 无命中（解锁/升级不读广告/同意） |
| E12 | 隐私政策版本检查 | `index.html:347`「隐私政策（v1.0）」、`:374`「本政策版本为 v1.0」；候选包 `index.html:340/367` 同；**未包含 v1.2 新增字段**→ P1-1 |
| E13 | 运营文案扫描 | 「七日日签到」×4（`:163,170,177,204`）、「无广告可完整通关」（`:178`）、「六个战技」（`:202`）、「6 战技」（`:188`）→ P2-1 |
| E14 | 补签/断签 UI 检查 | `ui.js:1204–1207` 仅领取/补签按钮与说明；无「连续中断，明日重新开始」；补签禁用无可见原因 → P2-2；`activities.js:135–150` 无 7 天窗口 → P2-3 |
| E15 | `node tests/qa/sim-playthrough.js`（临时副本） | exit 0；ch1–ch6 均 `cleared=true`、`first=true`、各章 `deaths=0`（评级 A/A/S/A/S/S）；`victory=true`、`allCleared=true`、`skills` 8 项、终 Boss `maxHp=330`、`phase=2`；无广告通关（`adRevives` 未在结果 JSON 顶层输出，实现报告记录 0，沿用不虚报） |

---

## 9. 最终结论与边界

> **《余火誓约》v1.2（基线 `00a8f76`，候选包 `caa1f1611eb2262ffb91c79da905bedc1616f6a155a41254bfdc7da0eb47cdae`，234,176 B）实现层面合规复核结论：P0 = 0，P1 = 1（隐私政策 v1.0 未按 04 §4.3 升版），P2 = 5 类。**
>
> **可以交付 lead 进行内部验收**（功能、广告不回退、虚拟奖励铁律、存档迁移均通过独立复核）；**不具备提审/对外发布条件**：须先修复 P1-1 与 P2-1，完成 §5 平台门禁（owner 对平台隐私声明 `no_processing` 的书面决策、备案 46899 状态、商店文案/素材更新、owner 对上传/提审的授权），并由法务在修复后复核关闭 P1-1。
>
> 本结论基于源码/候选包/fake `window.tap`/静态扫描，不代替真机、真实 TapTap 宿主、平台审核与 owner 授权；本轮未上传、未提审、未改平台后台、未发布任何文案。

*（报告结束）*
