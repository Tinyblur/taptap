仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。

【任务卡】《余火誓约》v1.1「爽快觉醒版」· 法务合规专员
- 目标项目：余火誓约，目录：games/ashen-vow/
- 发起人 / 验收人：lead（owner 已明确指示「所有人，开干」，并明确要求把广告做进游戏）
- 时间盒：1 轮（先落盘文档并 commit+push）
- 背景与当前状态：当前 TapTap 商店版（app 1187769，已提审 version 1540802，无广告包 package 908896）不含广告，隐私声明为「不处理个人信息/无广告」；开发版仅有本地 Mock 激励视频。owner 要求真正加入广告，例如死亡后观看约 10s 广告原地继续、死了 3 次后可在死亡处继续等。计划接入 TapTap H5 宿主 window.tap.createRewardedVideoAd({}) 真实激励视频（参考《消消星球》已上线方案）。总计划见 games/ashen-vow/docs/v1.1/00-lead-plan.md（先读）。
- 输入（只读）：
  - games/ashen-vow/docs/01-assumptions-mvp.md、02-game-design.md、07-risks-roadmap.md、release/taptap-store/README.md、release/taptap-store/store-copy.md
  - games/ashen-vow/src/core/ads.js、src/ui/ui.js、index.html（同意/隐私面板）、docs/02-game-design.md 广告章节
  - games/xiaoxiaoxingqiu/docs/ads-integration.md、ad-compliance-assessment.md、docs/privacy-policy-v2.md（作为已上线合规参照）
- 输出（必须落盘）：
  - games/ashen-vow/docs/v1.1/04-compliance-ads.md：v1.1 广告与隐私合规审查/规范，至少包含：
    1) 平台事实与红线：H5 仅支持激励视频（无 Banner/插屏/开屏强制），仅 window.tap 宿主注入、无第三方 SDK/adUnitId；仅 onClose isEnded===true 发奖；用户主动点击、展示前告知奖励、无自动播放/无默认聚焦/无诱导误点、不阻断核心流程；首次启动 60s 内不展示广告入口；不出售永久技能/数值、广告不解锁技能/成就；未成年与隐私同意；
    2) 对 owner「看一个 10s 广告」诉求的合规口径：广告时长由 TapTap 平台/广告联盟决定，游戏不得写死或宣称固定 10 秒；任何“观看 10 秒”文案与实现都必须改为「观看激励视频/视频广告，完整观看后获得奖励」，并写入对外口径；
    3) 点位合规审查表：revive（原地复活，含累计第 3 次倒下「余火重燃」满血+清弹幕）、drop_protect（守护余火）、altar_blessing（焚香祝祷临时祝福）各自的奖励、展示条件、频控、失败/取消/无填充/未同意/无宿主降级、免费替代路径；明确禁止项；
    4) 必须更新的文案（可直接交给研发/运营）：首次同意弹窗标题/正文/按钮、隐私面板全文（收集什么/数据与权限/你的选择/撤回同意/未成年人）、商店版 README 与隐私说明、credits、死亡面板广告按钮奖励说明与 foot 提示；确保无「本地测试占位」进入商店包、无虚假承诺；无广告路径必须写清；
    5) 商店版发布门禁：商店包不得含 Mock 广告或测试开关；当 window.tap 不可用时不得展示/请求广告；真实 TapTap 广告能力开通（app 1187769 的小游戏广告配置）与隐私声明（当前为不处理个人信息）变更属于提审前必须由 owner 授权的平台侧动作，列出操作清单与证据要求；本轮只开发不发布；
    6) 数据与隐私：游戏本身不新增网络请求/不采集设备信息，广告由平台处理；本地广告计数仅存 localStorage；与现有隐私声明差异；
    7) 结论：本轮实现前必须满足的合规检查项 checklist，供 QA 验证。
- 允许修改的文件范围：仅 games/ashen-vow/docs/v1.1/04-compliance-ads.md；其它文件只读；不改代码、不改另一个游戏、不改 release/taptap-store/。
- 接口依赖 / 规格：同意状态键沿用 ashen_vow_consent_v1（granted/declined）；广告适配与 UI 由 H5 研发实现；文案以你文档为准，H5 研发/运营落地。
- 验收标准（必须可复核）：
  - [ ] 明确 10 秒广告承诺的合规修正口径与可替换文案；
  - [ ] 三个点位 + 同意/隐私/商店门禁/平台侧待办全部覆盖，checklist 可被 QA 逐项验证；
  - [ ] 文案完整可直接落地（同意弹窗/隐私面板/商店版说明/死亡按钮）；
  - [ ] git commit（前缀「法务:」）+ 推送 origin main 成功并回报 commit。
- 发布/外部动作：无（不得修改 TapTap 后台/隐私声明/上传包）。
- 完成后回报：文件、commit/推送核实、强制整改项、需 owner 授权的平台动作、风险。
