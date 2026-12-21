仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。

【任务卡】《余火誓约》v1.1「爽快觉醒版」· QA测试工程师（Wave 0 基线与测试计划，不改源码）
- 目标项目：余火誓约，目录：games/ashen-vow/
- 发起人 / 验收人：lead（owner 已明确指示「所有人，开干」，授权本轮迭代与广告接入开发）
- 时间盒：1 轮短任务（先出基线与测试矩阵，实现完成后 lead 会再发正式验收任务）
- 背景与当前状态：v1.1 将改手游摇杆/键位、6 技能、降难度、新特效、接入 TapTap 宿主激励视频（含第 3 次死亡「余火重燃」、守护余火、祭坛祝祷），保留旧 release/taptap-store 归档不动并新增 release/taptap-v1.1 候选包。总计划见 games/ashen-vow/docs/v1.1/00-lead-plan.md。
- 输入（只读）：docs/v1.1/00-lead-plan.md、docs/06-acceptance-report.md、docs/bot-reports/07-qa.md、docs/qa-bug-list.md、tests/**、scripts/**、src/**。
- 输出（必须落盘）：
  - games/ashen-vow/docs/v1.1/07-qa-plan.md：v1.1 QA 计划，至少包含：
    1) 当前基线真实运行结果（node 单测、sim-playthrough、store-smoke、如可行跑 e2e/perf 中的至少一项；记录命令与真实输出摘要/退出码，跑不了如实写原因）；
    2) v1.1 测试矩阵：摇杆拖动/松手/死区/多点触控、844×390 与 667×375 与 1280×720 布局无重叠/触控目标尺寸/无键盘键帽、6 技能解锁与施放/冷却/未觉醒态、普攻与技能区分（UI 与关键 FX 事件）、难度/爽感机制（击杀回复/连击增伤/处决/第 3 次重燃满血清弹幕）、广告流程（同意/拒绝/无宿主/失败/取消/isEnded=true 才发奖/冷却/次数/Boss 保留血量/祝祷）、无广告通关可完成、商店候选包无 Mock/无测试后门、性能与移动端 dpr2；
    3) 需要新增或改造的测试脚本清单（tests/unit/*.test.js、tests/e2e/*、tests/qa/*）与可复用 harness（fake window.tap 宿主注入方式）；
    4) 回归重点与证据落盘路径（tests/qa/*.json、*.log、shots 规则）；
    5) 不阻塞/低优先级观察项判定口径。
- 允许修改的文件范围：仅 games/ashen-vow/docs/v1.1/07-qa-plan.md；不得改游戏源码/测试脚本或另一个游戏。
- 验收标准：基线真实、测试矩阵覆盖 owner 的 3 条反馈与广告条款；git commit（前缀「QA:」）+ 本地 commit hash 回报。
- 完成后回报：文件、commit hash、基线结果、风险。
