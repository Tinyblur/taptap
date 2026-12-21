仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。本轮不上传 TapTap、不提交审核、不改平台后台。

【任务卡】《余火誓约》v1.1「爽快觉醒版」· 法务合规专员（Wave 3 最终实现合规复核）
- 目标项目：余火誓约，目录：games/ashen-vow/；H5 研发 Wave2 已提交（3df3ef1/354e9e2/cb6afe9/fca3e9b，HEAD 以 git log 为准），实现报告 docs/v1.1/06-implementation.md。
- 允许修改的文件范围：仅 games/ashen-vow/docs/v1.1/08-compliance-final.md（可同时更新你之前的 04-compliance-ads.md 中 2.5s/15s/3s 等占位描述到最终裁定值 3.0s/20s/8000ms，并标注日期/修订）；其它文件只读（不改源码/候选包/旧归档/平台）。
- 输入（先读）：docs/v1.1/04-compliance-ads.md、00-lead-plan.md、01-prd.md、02-ued-mobile-controls.md、06-implementation.md、release/taptap-v1.1/README.md/build-info.json；实际源码 index.html、src/config.js、src/core/ads.js、src/core/mock-ad.js、src/core/storage.js、src/core/revive-fsm.js、src/ui/ui.js、src/game/game.js、css/style.css；候选包 release/taptap-v1.1/ashen-vow/**；旧归档 release/taptap-store/**（只读核对 hash 未变）。
- 输出（必须落盘）：
  - games/ashen-vow/docs/v1.1/08-compliance-final.md：最终合规复核报告：
    1) 对照 04-compliance-ads.md §1.2 红线、§3 三入口、§4 文案、§5/§6 门禁逐项 PASS/FAIL/N/A + 证据（文件行/运行日志/静态扫描命令真实输出）；重点核验：仅 window.tap.createRewardedVideoAd({}) 单例无 adUnitId 无第三方 SDK/无新增网络请求；严格 isEnded===true 发奖；同意前 0 创建/0 请求/0 入口；首启 60s（会话+firstLaunchAt）；450ms 防误触/无默认聚焦/无自动播放；三入口免费替代路径；广告不卖/不解锁永久技能数值成就；不出售/无内购；无「10 秒/10s/固定 10 秒/免费领取/点击即得」承诺；同意弹窗按钮等权、无默认勾选/聚焦；隐私政策 v1.0 全文与同意弹窗/隐私面板文案一致；credits/教学/死亡/祝祷文案；商店候选包无 mock-ad.js/无 MockAdService/无本地测试/无 AV_STORE_RELEASE_QA/window.AshenVow/测试开关/QA 后门；候选包无 window.tap 时隐藏广告入口不请求且可完整游玩；旧归档 release/taptap-store zip sha256 仍为 95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962；dev 构建 Mock 仅开发用且不泄漏到商店包；
    2) 与实际实现不一致或需修订的地方（若实现合理则更新 04 文档占位；若实现违规列 P0 整改项与具体位置，通知 lead/H5 修复后复测）；
    3) 平台侧上线前硬门禁（不得写成已完成）：app 1187769 小游戏广告能力开通/财务与激励计划/测试与正式广告位/隐私声明由「不处理个人信息」更新为含 TapTap 平台激励视频版本并重审/新版本提审与商店文案素材更新/真机宿主权限与广告标识观察/未成年人能力确认；列出 owner 授权点与所需证据；
    4) 最终合规结论：是否具备进入「owner 授权后上传/提审」条件（仅基于本轮源码/候选包与 fake window.tap 验证，不代替真机/平台审核）；未通过项/风险清单。
- 验收标准：逐项结论有真实证据；不虚构；若发现违规给出可执行的整改位置与文案；git commit（前缀「法务:」）+ 本地 commit hash 回报。
- 完成后回报：报告路径/commit hash、PASS/FAIL 摘要、必须整改项（如有）、平台侧待 owner 授权事项。
