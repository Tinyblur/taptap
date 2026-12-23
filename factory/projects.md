# 项目登记表

> 每个游戏项目在此登记：目录、TapTap 身份、当前状态、入口、发布归档、测试命令、对外文档。新任务/新 Bot 开工前先读这里。
> 状态以真实平台/仓库回读为准；更新时写日期与依据。

## 1. 项目一览

| 项目 | 目录 | 厂商/账号 | TapTap app | 当前状态 | 最近核验 |
|---|---|---|---|---|---|
| 消消星球 | `games/xiaoxiaoxingqiu/` | 橘星工作室 · developer `590839` | `1182353`（H5，竖屏普通游戏） | **已上线**：线上版本 `V-20261220`（v1.1.5 广告版，H5 包体 905035，2026-12-20 21:51:35）；`V-20261219-1` / 893651 为历史回退版本 | 2026-12-20 仓库归档与运营文档；2026-12-21 重组后路径更新 |
| 余火誓约 EMBER VOW（项目代号 ashen-vow；曾用名 余火誓约） | `games/ashen-vow/` | 橘星工作室 · developer `590839` | `1187769`（H5，横屏，非关卡；2026-12-20 创建） | **线上 v1.1 `V-20261221` 已上线（2026-12-21 19:14；旧版 `V-20261220` 留存）；v1.2「爽快远征版」2026-12-22/23 五次提审被驳回（宣传图素材：CRIT/45!、暗色底审美不达标、1:1 标题贴边裁切、主视觉白闪、截图拼贴/模板审美不达标），2026-12-23 引入 PREAUDIT 具体意见 + 多模态视觉复核，以游戏真实像素美术原创合成王座大殿余烬主视觉（资产 1632048/1632049）并写回，preaudit=passed、视觉复核 APPROVE、自检 pass=23 后重新提审（草稿 `V-20261221-1` / version_id 1549178，新包 931067 / 239,346 B / SHA-256 8ca79d02…，status=reviewing，过审立即上线）**：v1.1 包 916318 / version_id 1547388 已上线；广告变现已开通（active，selected_space_id 1065044）、小游戏广告开关=开启、商店 v1.2 文案已保存并回读、precheck passed（blockers/warnings 空）、`submit-review` 成功；小游戏备案 filing_id 46899 审核中；旧归档 `release/taptap-store/` 未动；v1.2 单测 216/216、layout 101/101、ad 71/71、store-v12 35/35、perf 29/29、6 章 sim 全通；社区更新公告与商店截图/视频替换未执行；上线前自检脚本 `games/ashen-vow/scripts/release-self-check.js`（驳回复盘 `docs/v1.2/19-rejection-and-selfcheck.md`） | 2026-12-23 v1.2 驳回整改与重提回执 `games/ashen-vow/release/taptap-v1.2/receipts/README.md`；v1.1 QA 报告 `games/ashen-vow/docs/v1.1/07-qa-report.md`、投递/提审回执 `games/ashen-vow/release/taptap-v1.1/receipts/README.md` |

## 2. 《消消星球》详情

- 线上商店页：https://www.taptap.cn/app/1182353 （页面可能显示测试标签；见旧 `README`/`docs/compliance.md`）。
- 代码/资产：`games/xiaoxiaoxingqiu/src/`、`assets/`；文档：`games/xiaoxiaoxingqiu/docs/`（含 `store-page.md`、`roadmap.md`、`ops/`、`test-plan.md`、`test-report.md`）。
- 发布归档：`games/xiaoxiaoxingqiu/release/taptap-v11.5/xiaoxiaoxingqiu-h5.zip`（当前线上 v1.1.5 广告版）、`taptap-v1.1/`、`taptap-v1/`。
- 测试：`cd games/xiaoxiaoxingqiu && node tests/run.js`；E2E `node tests/e2e/run-e2e.js`（约 160s）；性能 `node tests/e2e/render-perf.js`。
- 运营边界：`docs/ops/` 中的活动/公告/广告合规状态继续按原记录和 owner 冻结令执行；不要因为仓库重组改已发布内容、重传旧包或改写旧公告。

## 3. 《余火誓约》EMBER VOW 详情

- 游戏定位：横屏像素风魂类动作 H5 单机游戏；三区域、精英灰铠哨兵、两阶段 Boss 无冠者；4 主动技能 + 3 被动 + 9 成就；祭坛/余火掉落/淬火/余火殿堂/新周目；键鼠 + 触屏；本地存档；无后端、无账号。
- 交付文档（`games/ashen-vow/docs/`）：`01` 假设与范围、`02` 玩法/技能/广告规则、`03` 技术架构/接口、`04` Bot 任务卡（v1 历史）、`05` 实现方案、`06` 验收报告、`07` 风险与路线；`bot-reports/01…08`。
- 源码：`games/ashen-vow/src/`、`index.html`、`css/`；测试：`tests/unit/*.test.js`、`tests/qa/`、`tests/e2e/`；发布归档：`games/ashen-vow/release/taptap-mvp/`（开发版 Mock 广告，仅内部验证）；
- 商店发布包（无广告、单层游戏目录）：`games/ashen-vow/release/taptap-store/`（说明/校验见该目录 README；状态随发布进度更新）。
- 测试命令：`cd games/ashen-vow && node --test tests/unit/*.test.js`（183 用例）、`node tests/qa/sim-playthrough.js`、`node tests/e2e/playthrough.js 1280 720 0 granted`、`node tests/e2e/ad-flows.js all`（仅开发版 Mock 广告；商店版不适用）。
- 当前 TapTap 资料：app `1187769`，名称 **余火誓约** EMBER VOW（曾用名 余火誓约），版本 V-20261220 / 1540802 已整改重提、审核中；新 H5 包 908896 已绑定；资质 4 项全部通过；Android+iOS 正式上线、过审后立即发布。发布包/素材/驳回与整改/回执以 `games/ashen-vow/release/taptap-store/README.md` 为准。
- 已提审无广告归档：`release/taptap-store/`（冻结，旧 `scripts/build-store-package.js` 已加保护拒绝运行，未改动）；冒烟 `node tests/e2e/store-smoke.js`（19/19）。
- v1.1 候选包构建：`cd games/ashen-vow && node scripts/build-taptap-v1.1-package.js --check-archive`（输出 `release/taptap-v1.1/`，真实 TapTap 宿主激励视频、无 Mock/无调试句柄）；冒烟 `node tests/e2e/store-v11-smoke.js`（27/27）；测试命令与结果见 `games/ashen-vow/README.md`、`docs/v1.1/07-qa-report.md`。
- v1.1 广告与合规口径：广告仅 TapTap H5 宿主 `window.tap.createRewardedVideoAd({})` 激励视频（三入口 revive/drop_protect/altar_blessing，第 3 次倒下「余火重燃」），无自动/强制广告、不卖永久技能数值、不承诺固定 10 秒；无广告可完整通关。真实宿主/真机/平台广告能力开通/隐私声明更新/提审均未执行，需 owner 授权后按 `docs/v1.1/08-compliance-final.md`、`09-ops-final.md` 门禁推进。
- 广告与商店口径：MVP 开发环境有 Mock 激励广告（仅内部测试），**首发商店包不包含广告**、不展示 Mock 广告、不请求真实广告；真实 TapTap 广告 SDK 接入与开启需后续独立版本、法务/QA/owner 门禁。所有技能/成就仍只走游戏内解锁；不做实物/现金奖励。

## 4. 新增项目登记模板

```md
| <项目名> | `games/<slug>/` | 橘星工作室 · developer 590839 | `<appId>`（待创建/草稿/审核中/已上线） | <一句话状态> | <YYYY-MM-DD 核验来源> |
```

接入步骤见根 `FACTORY.md` §7。新项目的 Bot 任务直接复用 `factory/bots.md` 的 7 个持久 Bot。
