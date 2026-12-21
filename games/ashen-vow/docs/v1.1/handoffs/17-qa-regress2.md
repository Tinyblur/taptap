仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。本轮不上传 TapTap、不提交审核、不改平台后台。

【任务卡】《余火誓约》v1.1 · QA测试工程师（UED 走查 P0/P1 修复回归 + 最终验收报告更新）
- 目标项目：余火誓约，目录：games/ashen-vow/；H5 修复 commit **d9679ee**（父 3e1adbb = PM PRD 勘误；父 18b3b5f = UED 走查）；修复 UED 走查 P0-1（摇杆区覆盖左列战技）、P1-1（重燃态死亡面板溢出/免费按钮裁切）、P1-2（次级触控目标<44px）、P1-3（隐私政策按钮文案状态相反）及低风险 P2-1/2/3/7；新候选包 `release/taptap-v1.1/ashen-vow-h5-v1.1.zip` **186,987 B / SHA-256 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`**；旧归档 SHA 仍 `95018b24…f962`。H5 报告见 docs/v1.1/06-implementation.md §9；UED 走查见 10-ued-final.md。
- 允许修改：仅 games/ashen-vow/docs/v1.1/07-qa-report.md、games/ashen-vow/docs/qa-bug-list.md、tests/qa/v11/qa-regress2-*（新增回归日志，不覆盖既有 qa-* / 研发日志）；源码/候选包/其他文档只读。
- 任务：
  1) 独立复跑并记录：node --test tests/unit/*.test.js（预期 190）；sim-playthrough.js；playthrough.js 1280 720 0 granted 与 844 390 1 declined；ad-flows.js all（预期 70 checks）；layout-audit.js（预期 88）；perf-mobile.js（29）；store-v11-smoke.js（27）；store-smoke.js（19，旧归档）；build --check-archive（临时副本，避免覆盖仓库包；核对仓库新包 sha256/大小/结构/无 Mock/无后门/违禁词；旧归档未变；旧 build 冻结）。
  2) 独立交叉验证 UED P0-1/P1-1/P1-2/P1-3（自写/扩展探针，不只跑研发断言）：844/667/1280 `#joystick-zone` 右边界=328/239.5/532；6 战技中心与动作/饮药/交互中心 `elementFromPoint` 为按钮后代非 zone；667 左列鼠标+触控点击真实施放；重燃+携带余火时 844/667/1280 三按钮首屏完整可见、give-up 高≥44、无滚动裁切、`#death-sub` 不重复；HUD 图标/关闭 X ±20px 命中、暂停/标题/设置按钮高度≥44；隐私政策按钮文案/aria/正文三者同步；并回归 BUG-V11-01/02 行为仍保持修复、无广告通关/广告流程/同意/重燃/祝祷/性能无回归。
  3) 更新 07-qa-report.md：基线改为 d9679ee、新候选包 hash/大小、unit 190/190、ad-flows 70/70、layout 88/88、其余结果；新增「UED 走查修复回归」段并说明 UED P0/P1 已修复/独立验证结论；保留 f0f87fc/7aca27b 历史段；结论更新（P0/P1=0；P2 剩余项如实，含 UED 遗留 P2-4/5/6/7/8、旧 v1 测试债；外部未覆盖项）。
  4) 更新 docs/qa-bug-list.md：将 BUG-V11-04（PM 已在 3e1adbb 修订 PRD 口径）与 BUG-V11-06（法务 04 r2 已同步、UED 02 同步后）如已闭环则标 Closed 并附证据/commit；新增 UED P0-1/P1-1/P1-2/P1-3 回归记录（可作 BUG-V11-07~10 或已关闭记录）；保留其他项。
- 验收：所有结论有本次真实运行支撑；不虚构；git commit（前缀「QA:」）+ commit hash 回报，附结果摘要与剩余非阻塞项。
