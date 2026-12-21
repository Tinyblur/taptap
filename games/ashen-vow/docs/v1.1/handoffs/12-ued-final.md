仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。

【任务卡】《余火誓约》v1.1「爽快觉醒版」· UED交互设计师（Wave 3 实现交互走查与 UX 复核）
- 目标项目：余火誓约，目录：games/ashen-vow/；H5 研发 Wave2 已交付（3df3ef1/354e9e2/cb6afe9/fca3e9b），实现报告 docs/v1.1/06-implementation.md，测试日志 tests/qa/v11/*.log。
- 允许修改的文件范围：仅 games/ashen-vow/docs/v1.1/10-ued-final.md；其它文件只读（不改源码/测试/候选包/其他角色文档）。
- 输入（先读）：docs/v1.1/02-ued-mobile-controls.md、00-lead-plan.md、01-prd.md、06-implementation.md、tests/qa/v11/*.log（尤其 layout-audit-v11.log / ad-flows-v11.log / perf-mobile-v11.log）；实际源码 index.html、css/style.css、src/ui/input.js、src/ui/ui.js（只读）。
- 输出（必须落盘）：
  - games/ashen-vow/docs/v1.1/10-ued-final.md：UX 走查报告：
    1) 对照 02-ued-mobile-controls.md 逐项核查实现：摇杆（固定常驻+左半屏浮动、水平轴、死区 15%、0.55–1、回中、多点触控、异常归位）、右侧 L 形动作组+大普攻键（72/84、≥1.4×）、底部 2×3 六战技（顺序/短名/色相/冷却环+秒数/未觉醒锁态/精力不足瞬时抖动）、饮药生存列、交互胶囊、三档分辨率坐标与安全区 CSS、无键帽、data-input 触屏/桌面分流教学、#btn-settings-privacy、同意弹窗等权/吸底/可读性、隐私面板触屏、死亡面板重燃态/450ms/免费路径、祭坛祝祷入口、广告隐藏/禁用矩阵；
    2) 列出实现与规范的偏差（P0/P1/P2），区分「必须修」与「可接受实现差异」并给出具体文件/位置/建议；
    3) 从玩家视角复盘 owner 3 条反馈是否被解决：手游摇杆与技能按钮是否顺手、普攻与技能是否一眼可辨、死亡后是否有继续动力（重燃/免费回祭坛/无广告可通关）；如发现仍不友好之处给具体改进建议；
    4) 基于真实日志（layout-audit 24/24、perf 29/29、ad-flows 64/64 等）确认/存疑点；未真机/未看到的项如实标注（不要假称看过截图细节）。
- 验收标准：核查表逐项结论有依据；偏差可执行；git commit（前缀「UED:」）+ 本地 commit hash 回报。
- 完成后回报：报告路径/commit hash、P0/P1 偏差清单、对 owner 反馈的 UX 结论。
