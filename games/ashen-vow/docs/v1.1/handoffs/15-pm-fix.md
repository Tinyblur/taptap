仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。

【任务卡】《余火誓约》v1.1 · 游戏产品经理（PRD 验收口径勘误：BUG-V11-04）
- 目标项目：余火誓约，目录：games/ashen-vow/；实现/验收基线：commit f0f87fc（H5）、7ad8637（QA 回归）；详见 docs/v1.1/07-qa-report.md、docs/qa-bug-list.md BUG-V11-04、docs/v1.1/06-implementation.md §6.8。
- 允许修改：仅 games/ashen-vow/docs/v1.1/01-prd.md（以及需要时 docs/02-game-design.md 顶部 v1.1 摘要一句）；其它只读，不改源码/测试。
- 背景问题（QA BUG-V11-04，P3 口径文档）：PRD §1.5 写「11 击杀（含精英/Boss）」与实际配置/模拟不一致——config.world.enemySpawns 为 7 个普通/精英 + 1 Boss = 8 个配置；无广告模拟脚本实测 kills=9（休息重置后重复计 kill）；浏览器双端通关实测 kills=11（rests=2 重清后计数）。PRD §6.2 C7 验收命令并未断言 kills=11。
- 任务：
  1) 修订 01-prd.md §1.5 与 §6.2 相关表述，明确可复核口径：普通/精英配置 7 个 + Boss 1 个；模拟/浏览器 `kills` 统计包含休息重置后重复击杀，所以 sim=9、浏览器双端=11 属正常计数，**不要**把 kills 固定为硬性验收数（硬性验收为 victory=true、deaths 0–2、6 技能全解锁、adRevives=0、Boss phase=2、Boss 二阶段不可跳过）；在文档中标注「2026-12-21 Wave3 勘误，修复 BUG-V11-04 文档口径」。
  2) 核对并补充记录以下最终落地事实（如 PRD 中已有冲突表述则改齐，不要改已实现的数值目标）：重燃 3.0s 无敌、常规复活 60%+2.0s、冷却 20s、加载超时 8000ms、首启 60s 会话+持久化最严口径、Boss 常规 2+重燃额外 1（总 3）、每局复活 5、守护 2、祝祷 1（伤害 +15%/受伤 ×0.9）、受击无敌 0.60s 已在 f0f87fc 真正生效、可选 P1「余火庇护」本期未做（范围说明）。
  3) 在 01-prd.md 顶部/§7.4 未决项更新状态：已完成/已关闭项标明（如 P1 可选未做、kills 口径已勘误、真实 TapTap 宿主/真机/平台开通仍为外部未验证）。
- 验收：修改可复核、与 06-implementation/07-qa-report 一致；git commit（前缀「产品:」）+ 本地 commit hash 回报；不要上传/提审/改平台。
