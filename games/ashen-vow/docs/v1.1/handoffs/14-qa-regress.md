仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。本轮不上传 TapTap、不提交审核、不改平台后台。

【任务卡】《余火誓约》v1.1 · QA测试工程师（Wave 3 缺陷修复回归与报告更新）
- 目标项目：余火誓约，目录：games/ashen-vow/；H5 研发已提交修复 commit **f0f87fc**（父 7aca27b = 你的 07-qa-report 基线）：修复 BUG-V11-01（hurtInvuln 0.60s 受击无敌）与 BUG-V11-02（ad_offer_show 重复上报），重建候选包；新候选包 `release/taptap-v1.1/ashen-vow-h5-v1.1.zip` 185,473 B，SHA-256 `958258934d7c425ec8f2cf6885c58b90747dbf55ddc63239632106395176eb3a`；旧归档 SHA 仍 `95018b24…f962`。H5 报告更新见 docs/v1.1/06-implementation.md §8。
- 允许修改：仅 games/ashen-vow/docs/v1.1/07-qa-report.md、games/ashen-vow/docs/qa-bug-list.md、tests/qa/v11/qa-*.log/json（不覆盖研发 unit-v11 等日志，不覆盖你已入库的旧证据可新增 qa-regress-* 日志）；源码/候选包只读；发现新问题记录并回报 lead。
- 任务：
  1) 在源码一致临时副本（或仓库可写处）独立复跑并记录真实结果：node --test tests/unit/*.test.js（预期 188）；node tests/qa/sim-playthrough.js；playthrough.js 1280 720 0 granted 与 844 390 1 declined；ad-flows.js all（预期 69 checks，含 BUG-V11-01/02 新断言）；layout-audit.js；perf-mobile.js；store-v11-smoke.js；store-smoke.js（旧归档）；build --check-archive 后核对新候选包 sha256/大小/结构/无 Mock/无后门/无违禁词；旧归档 sha256 与 git diff 未变；旧 build 脚本冻结保护。
  2) 独立回归验证 BUG-V11-01/02（不只跑研发断言）：用你的独立探针验证——首次受击 hp 120→110、0.60s 游戏时间内第二次可伤害攻击返回 invulnerable/0 伤害/不触发余温不硬直不击退、>0.60s 后恢复命中且余温仍按 2.5s ×0.8；格挡/弹反/闪避/死亡优先级仍正确；祭坛与死亡面板静置 ≥1.5s `ad_offer_show` 不重复增加、面板打开/资格状态变化仅记一次；无回归其他机制。
  3) 更新 games/ashen-vow/docs/v1.1/07-qa-report.md：基线改为 f0f87fc、候选包 sha256/大小改为新值、单测 188/188、ad-flows 69/69、§0/§2/§3/§4/§7 中 BUG-V11-01/02 状态更新为「已修复并经 QA 回归通过」，保留旧 Wave3 基线记录作为历史；更新结论（P0=0/P1=0，P2 剩余项与外部未覆盖项如实）；若复跑失败或有新缺陷，如实列阻塞并回报。
  4) 更新 games/ashen-vow/docs/qa-bug-list.md：BUG-V11-01、BUG-V11-02 标注「H5 已修复（f0f87fc）；QA 回归通过」并写证据；保留其他项状态；新增任何新发现。
- 验收：所有结论有本次真实命令/输出支撑；不虚构；git commit（前缀「QA:」）+ commit hash 回报，附真实结果摘要与剩余非阻塞项。
