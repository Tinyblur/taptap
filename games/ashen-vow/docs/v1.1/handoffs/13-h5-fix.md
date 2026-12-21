仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。本轮不上传 TapTap、不提交审核、不改平台后台。

【任务卡】《余火誓约》v1.1 · H5游戏研发（缺陷修复：BUG-V11-01/02 + 重建候选包）
- 目标项目：余火誓约，目录：games/ashen-vow/；基线：HEAD 7aca27b（含 QA Wave3 报告 07-qa-report.md 与缺陷清单 docs/qa-bug-list.md）。只读参考 QA 报告 §3.1/§4 与 docs/qa-bug-list.md 的 BUG-V11-01/02。
- 允许修改：games/ashen-vow/src/**、tests/unit/**、tests/e2e/**（仅必要）、tests/qa/v11/* 研发日志（unit-v11/sim-v11/pt-*/ad-flows-v11/build-v11/store-v11-smoke 等；不要覆盖 QA 的 qa-* 日志）、release/taptap-v1.1/**、docs/v1.1/06-implementation.md；禁止改 release/taptap-store/**、docs/qa-bug-list.md、docs/v1.1/07-qa-report.md、games/xiaoxiaoxingqiu/**、factory/**。
- 必须修复：
  1) BUG-V11-01（P2，但影响「不要搞得太难」）：Player.receiveAttack 的受击无敌 `hurtInvuln`（0.60s）目前未在入口生效，0.6s 内连续受击仍命中（QA 实测 10 后紧接第二击仍 hit）。请按 PRD「受击无敌 0.60s」在 receiveAttack 正确实现：首次命中后 0.60s 内后续可造成伤害的攻击返回 `invulnerable`（0 伤害、不触发余温/受击硬直/击退/闪避判定以外的副作用），保证不吞掉格挡/弹反/闪避/死亡等既有分支；注意多段技能/Boss 连段、训练/单测语义；同步更新相关单测并新增专门断言（第一次命中生效、0.59s 内第二次 invulnerable、0.61s 后恢复命中；格挡/闪避/弹反仍按原优先级）。不要破坏余温（余温是实际受伤后触发，受击无敌挡住的不算受伤）。
  2) BUG-V11-02（P2）：祭坛面板打开后冷却 ticker 每 500ms 调 populateBonfire 会重复上报 `ad_offer_show`（placement:'altar_blessing'）；改为仅在面板打开/资格状态变化时上报一次（冷却 tick 不重复计数），死亡面板同样确保不重复；保持现有 UI/按钮状态刷新。新增或补充测试断言静置 ≥1.5s 不增加 ad_offer_show。
- 修复后必须重跑并更新证据（真实执行）：
  - node --test tests/unit/*.test.js（全绿，记录用例数）
  - node tests/qa/sim-playthrough.js（victory=true、deaths 0-2、6 技能、adRevives=0、Boss phase=2）
  - node tests/e2e/playthrough.js 1280 720 0 granted 与 844 390 1 declined
  - node tests/e2e/ad-flows.js all（fake window.tap）
  - node tests/e2e/layout-audit.js（若受修复影响；未受影响也建议复跑）
  - node tests/e2e/store-v11-smoke.js
  - node scripts/build-taptap-v1.1-package.js --check-archive（重建候选包；记录新 zip sha256/字节/文件数；旧归档 SHA 仍为 95018b24…f962）
  - 更新 tests/qa/v11/ 对应研发日志（不要动 qa-* 日志）与 docs/v1.1/06-implementation.md（新增「Wave 3 缺陷修复」段：改动、测试真实结果、新候选包 sha256、旧归档未变证据、QA 报告结论基线更新提示）。
- 交付：本地 commit（前缀「研发:」），回报 commit hash、修复说明、测试命令真实结果摘要、新候选包 sha256、是否影响其他既有断言/性能。
