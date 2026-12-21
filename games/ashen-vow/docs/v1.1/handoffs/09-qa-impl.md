仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。owner 已授权本轮迭代与广告开发；本轮不上传 TapTap、不提交审核。

【任务卡】《余火誓约》v1.1「爽快觉醒版」· QA测试工程师（Wave 3 独立验收与缺陷跟踪）
- 目标项目：余火誓约，目录：games/ashen-vow/；H5 研发 Wave2 已提交 commit：3df3ef1（核心实现）、354e9e2（测试与证据）、cb6afe9（候选包）、fca3e9b（实现报告），当前 HEAD 以 `git log` 为准。
- 允许修改的文件范围：仅 games/ashen-vow/docs/v1.1/07-qa-report.md、games/ashen-vow/docs/qa-bug-list.md、games/ashen-vow/tests/qa/v11/qa-*.log/json（独立 QA 证据；不要覆盖 H5 研发的 unit-v11/sim-v11 等日志，新增 qa- 前缀）、以及（如需要）更新 tests/qa/ 下旧的 v1 QA 脚本为 v1.1（不要改 src/css/index.html/scripts/release）。源码只读；发现缺陷记录到报告与 bug 清单，不擅自修游戏源码。
- 输入（先读）：docs/v1.1/00-lead-plan.md、01-prd.md、02-ued-mobile-controls.md、03-art-vfx.md、04-compliance-ads.md、05-ops-ads-plan.md、06-impl-plan.md、06-implementation.md、07-qa-plan.md、tests/qa/v11/*.log、release/taptap-v1.1/README.md/build-info.json。Lead 对 Wave1 冲突裁定：重燃 3.0s、常规复活 60%+2.0s、冷却 20s、加载超时 8000ms、复活每局≤5、Boss 常规≤2+重燃额外≤1、守护每局≤2、祝祷每周期≤1（伤害+15%、受伤×0.9）、首启 60s=会话启动 60s 且持久化 firstLaunchAt 最严口径、独立同意键 ashen_vow_consent_v1 权威、隐藏/禁用矩阵见交接 08-h5-impl 与 06-implementation.md §3。
- 输出（必须落盘）：
  1) games/ashen-vow/docs/v1.1/07-qa-report.md：独立验收报告（真实运行结果，不引用未跑数据）：
     - 环境/基线 commit/运行方式（若你的沙箱无法写仓库 tests/qa/shots，可像 Wave0 在源码一致的临时副本运行并把真实日志/关键结果写回仓库 docs 或 qa- 日志；不得改源码）；
     - 逐项执行并记录命令+退出码+真实摘要：node --test tests/unit/*.test.js；tests/qa/sim-playthrough.js；tests/e2e/playthrough.js 1280 720 0 granted 与 844 390 1 declined；tests/e2e/ad-flows.js all（fake window.tap）；tests/e2e/layout-audit.js；tests/e2e/perf-mobile.js；tests/e2e/store-v11-smoke.js；tests/e2e/store-smoke.js（旧归档）；旧 scripts/build-store-package.js 冻结保护验证；旧归档 zip sha256 未变；候选包 zip sha256/结构/无 Mock/无后门/无「10 秒」文案；
     - 独立交叉验证（不要只复跑研发脚本，至少增加你能独立断言的关键点）：从 config/运行态核对 PRD 关键数值；6 技能/10 成就/旧档补发；伤害公式连击 3/5/10=1/1.08/1.15/1.25/破防 1.35/处决/余温/击杀回复/余火堆合并/corpseRadius 46；Boss parity 与 P1 不可跳过二阶段；广告：严格 isEnded===true、isEnded=false/缺省/onError/超时幂等、无宿主不回退 Mock、同意键缺失重弹、60s 双口径、20s 冷却与失败不扣次数、第 3/4/5 次重燃与第 6 次 run_limit、Boss 2+1、drop_protect 2 次/携带 0 隐藏、altar_blessing 每周期 1 次/rest 重置/放弃回祭坛清除/广告复活保留、450ms 防误触/无默认聚焦、商店候选包有 tap+同意可见真实适配/无 tap 隐藏入口；触屏摇杆死区/拖动/松手/多点触控/异常归位/无键帽/三档布局无重叠/触控目标≥44/普攻主键≥1.4×/中央 55% 视野；VFX 事件/色相区分（至少从 fx 计数/事件验证）与 perf；文案扫描（index.html/src/候选包：无「10 秒/10s/固定 10 秒/免费领取/点击即得」、无 Mock/本地测试/占位/AV_STORE_RELEASE_QA/window.AshenVow）；
     - 对 H5 自报偏差（旧 run-e2e/qa-* 未迁移、模拟 kills=9 vs PRD 11、P1 余火庇护未做、UED/法务文档 2.5s/15s 占位、真实宿主未验证）逐一给出 QA 判定：阻塞验收（P0/P1）/非阻塞（P2/P3）/外部未覆盖项；
     - 明确结论：v1.1 代码与候选包是否通过本轮验收（不含真实 TapTap 宿主/真机/平台开通/提审）；未通过则列阻塞缺陷与复现。
  2) games/ashen-vow/docs/qa-bug-list.md：追加 v1.1 缺陷/观察项表（编号 BUG-V11-xx、严重级别、复现、期望/实际、证据、状态；无缺陷也如实写“未发现 P0/P1”）；保持旧 v1 记录不删。
  3) 独立 QA 证据日志（如 tests/qa/v11/qa-*.log/json；若沙箱写不了则至少在报告内附真实输出摘要并说明原因）。
- 验收标准：所有结论有真实命令/输出支撑；不虚构；覆盖 owner 3 条反馈（摇杆键位/普攻技能区分/难度爽感+广告）与 Wave1 全部硬约束；未覆盖外部项（真机、真实广告填充、平台开通、真人时长手感）如实标注；git commit（前缀「QA:」）+ 本地 commit hash 回报。
- 完成后回报：报告路径/commit hash、各命令真实结果、阻塞缺陷清单、非阻塞观察项、未覆盖外部项。
