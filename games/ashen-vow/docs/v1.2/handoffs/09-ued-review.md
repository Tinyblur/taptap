仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。owner 已明确授权 v1.2 迭代开发；H5 研发已完成实现并提交（以 origin/main 最新研发 commit 为准）。

【任务卡】《余火誓约》v1.2「爽快远征版」· UED交互设计师（实现走查 + 与 UED 02 终稿对齐）
- 目标项目：余火誓约，目录：games/ashen-vow/；允许修改：docs/v1.2/10-ued-review-v12.md（新建，可追加 02-ued-layout-v12.md 的修订记录）；**不改源码/测试/release**，只出审查结论与需 H5 研发修复的清单（若只是文档规约微调可改自己的 02 文档并注明）。
- 输入：docs/v1.2/00-lead-plan.md、01-prd.md、02-ued-layout-v12.md（终稿）、03-art-vfx-v12.md、04-compliance-v12.md、06-implementation.md、07-qa-plan.md；实际实现 index.html/css/style.css/src/ui/ui.js/input.js 与 tests/qa/shots/audit-v12-*.png（看截图需用 computer use/QA 截图或看审计日志；你是 UED 可读图吗？如不可读则用布局审计日志 + CSS/DOM 计算核对，不猜）。
- 重点走查：
  1) **右侧战技键位是否真正符合 UED 终稿**：H5 实现为「底部动作行 + 最右侧 2×4 战技网格」，UED 02 终稿为「6 技能 3×2 网格 x≥0.74W / 8 技能 4×2 或 3×3 / 动作组 L 形 / CORE 中央 48%×62% / 右拇指带」——逐项列实测差异（坐标/尺寸/CORE 侵入/右拇指带/安全区/6 键 vs 8 键布局/普攻主键/摇杆/交互/饮药/冷却环/等级角标/锁态/触控≥44/无键帽），判断哪些是接受偏差、哪些必须修复（P0/P1/P2）；
  2) 营地 6 页签（征程/武器/战技/外观/活动/殿堂）、章节卡片/评级/首通/推荐战力、武器/技能升级/皮肤特效装备、7 日签到格/试炼/新手计划、章节结算、死亡/复活/广告/隐私/同意流程截图与 DOM 走查；三档 667×375/844×390/1280×720 首屏可操作/无横向溢出/可滚动/关闭命中；红点/反馈；教学文案。
  3) 触屏/桌面操作习惯、右手拇指可达性、中央视野遮挡、信息层级/可读性、爽感演出是否遮挡按钮命中区；给出明确验收结论（PASS / 有条件 / 需修复）与修复清单。
- 允许修改：仅 docs/v1.2/10-ued-review-v12.md（及 02-ued-layout-v12.md 必要修订并 commit）；其它只读；不改源码/测试/release/平台。
- 验收：逐项可核对、问题分 P0/P1/P2 并给具体可执行修复建议；git commit（前缀「UED:」）+ commit hash 回报。
