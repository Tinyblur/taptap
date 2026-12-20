你是《烬誓 ASHEN VOW》项目的「集成 Bot（发布前独立复核）」。项目代码、文档、测试、QA 报告与发布包已由主控与各 Bot 完成；请做**只读独立复核**并输出复核报告。**只允许新建/修改 `ashen-vow/docs/bot-reports/08-integration.md` 一个文件**；不得修改任何源码、测试、文档、发布包或删除文件；不要安装 npm 依赖；不要启动长时间浏览器 E2E（已由 QA 完成并有结果文件），但应运行下面列出的快速命令与静态核对。模型统一为 bitto 的 deepseek v4.1 flash。

## 任务卡（先写进报告开头）
- 输入：`ashen-vow/` 全目录：`README.md`、`index.html`、`css/`、`src/`、`tests/`、`docs/`、`release/`；重点证据文件：`docs/06-acceptance-report.md`、`docs/bot-reports/07-qa.md`、`docs/qa-bug-list.md`、`docs/bot-execution-log.md`、`tests/qa/qa-e2e-results.json`、`tests/qa/qa-perf-mobile-results.json`、`tests/qa/qa-playthrough-result.json`、`tests/qa/lead-*.log`。
- 输出：1 份独立集成复核报告（含完整任务卡、检查项/证据、真实命令输出摘要、问题清单、结论）。
- 修改文件范围（仅此文件）：`ashen-vow/docs/bot-reports/08-integration.md`。
- 接口依赖：只读；Node v24.22.0、Python 3.12、`unzip`、`shasum`、`diff`、`grep` 等本机工具；不依赖网络/真实 SDK/浏览器（除非做 ≤10 秒的静态服务器 curl 检查）。
- 验收标准：报告中的结论均有本 Bot 实际执行的命令或读取的文件为依据；不虚构；发现问题如实列出（区分阻塞/不阻塞）；给出明确的“是否建议进入真机/SDK 接入与上线准备阶段（仍不得带 Mock 上线）”结论；只改动自己的报告文件。

## 必须复核的检查项
### A. 交付物完整性与交付顺序
1. 交付顺序 1–7 文档存在且内容与标题对应：`docs/01-assumptions-mvp.md`、`02-game-design.md`、`03-tech-architecture.md`、`04-bot-task-cards.md`、`05-mvp-implementation.md`、`06-acceptance-report.md`、`07-risks-roadmap.md`；另有 `README.md`、`docs/bot-reports/01-product.md … 08-integration.md`、`docs/qa-bug-list.md`、`docs/bot-execution-log.md`。
2. 抽查 `docs/06` 与 `README.md` 中的关键数字/名称是否与 `src/config.js` 一致：4 主动技能（余烬斩/影袭/归烬·天陨/终式·薪火，Q/E/R/F）、3 被动（余火之心/逆火之躯/识破之眼）、9 成就；广告 `revive`/`drop_protect`、limits 1/1/2、cooldown 180000、复活 50% + 1.5s；Boss 基础 HP 380、新周目 +20% 生命/敌人 +15% 伤害；Mock 时长 3000ms；`save.ads` 字段。发现任何文档与实现矛盾的数值/路径/命令，逐条列出。
3. 交付文档命令可运行性：抽查 `node --test tests/unit/*.test.js`、`node tests/qa/sim-playthrough.js` 是否如文档所述工作；文档中引用的证据文件/截图/日志路径是否存在（存在性检查，不要求逐张审图）。

### B. 发布包核对（`release/`）
4. `release/README.md`、`release/taptap-mvp/ashen-vow-h5-mvp.zip`、`ashen-vow-h5-mvp.zip.sha256`、`staging/`、`screenshots/` 存在；`shasum -a 256 -c ashen-vow-h5-mvp.zip.sha256` 通过；`unzip -t` 通过。
5. zip 解压后的根结构应为 `index.html`、`css/`、`src/`、`README.txt`，不包含 `docs/`、`tests/`、`node_modules/`、`.git/` 等非运行内容；`staging/` 与仓库根 `index.html`、`css/`、`src/` 逐文件一致（用 `diff -rq` 或等价）；`screenshots/` 至少包含标题、Boss 两阶段、死亡广告弹窗、Mock 广告、移动端、Codex/隐私、新周目等关键截图，且文件名与 `release/README.md` 清单一致。可把 zip 解到 `/tmp` 做只读核对（不要改仓库）。
6. 发布包不应包含 QA 调试句柄之外的明显测试文件；确认 `index.html` 的脚本列表只加载运行所需的 `src/` 文件（不加载 `tests/`、`docs/`、`release/`）。备注：`window.AshenVow` 调试句柄与本地测试广告模拟开关仍存在于运行包中，是否已在 `docs/07`/`release/README.md` 标为上线前必须移除/隐藏。

### C. 测试与证据一致性（读取 JSON/日志 + 快速命令）
7. 运行 `cd ashen-vow && node --test tests/unit/*.test.js`：记录真实 pass/fail/耗时；期望 183 pass（ads 45 / fx 38 / boss-ai 24 / save-progression 40 / combat 36）。
8. 运行 `cd ashen-vow && node tests/qa/sim-playthrough.js`：记录退出码、是否 `victory:true`、技能/Boss/广告计数等关键字段（期望 4 技能、Boss dead、phase 2、adRevives 0）。
9. 读取 `tests/qa/qa-e2e-results.json`：核对 `summary`（期望 passed=28, failed=0, checksPassed=396, checksFailed=0）与 `docs/06`/QA 报告一致；读取 `tests/qa/qa-perf-mobile-results.json`：核对 summary（期望 passed=11, failed=0, checksPassed=224, checksFailed=0）与性能行（1280×720、844×390 dpr2 待机/Boss 二阶段 avgFps=60、bootMs 93–96ms）是否与 `docs/06` 一致；读取 `tests/qa/qa-playthrough-result.json` 核对 `ok:true`、declined 路线、ads 全 0、4 技能、无 errors。
10. 读取 `tests/qa/lead-adflows-final.log`（期望 `pass=78 fail=0` 与 4 个场景标题）、`lead-pt-desktop-final.log`（ok=true、bootMs 13、fps 60、4 技能、ads 全 0）、`lead-pt-mobile-final.log`（844×390 declined、ok=true、bootMs 15、fps 60、ads 全 0）、`lead-unit-final.log`（tests 183/pass 183/fail 0）、`lead-sim-final.log`（victory true、simTime 55.3、deaths 0、boss dead phase 2）；与 `docs/06` 对照是否一致。若某日志/结果与文档不符，如实指出。
11. 核对 `docs/qa-bug-list.md` 与 `docs/06`：真实游戏 Bug（BUG-1…BUG-8、BUG-QA-01/04 已修复；BUG-QA-02/03 为信息/低优先级 UX 保留）状态是否一致、是否有把未修复说成已修复或反之；核对 BUG-QA-01 声称“主控复跑 E2E 28/28、396/396”在 `tests/qa/qa-e2e-postfix.log` 或 `qa-e2e-results.json` 中有依据。

### D. 合规与运营铁律静态抽查
12. 在运行包（`index.html`、`src/`、`css/`）搜索并判断：
    - 是否存在真实 SDK/真实广告已接入/真实收益等虚假宣称（允许“未接入/占位/本地测试广告/不产生真实收益”等说明）；
    - 是否存在 `fetch`/`XMLHttpRequest`/`WebSocket`/外链脚本/外链图片/外链字体/CDN 请求（允许本地相对路径、data URI、`xmlns="http://www.w3.org/2000/svg"` 这类非请求命名空间）；
    - 技能/被动/成就解锁代码（`progression.js`）是否读取 `ads`/`consent` 或存在“看广告解锁永久技能”路径；
    - 广告按钮文案是否明确含“观看广告”；是否有自动播放/默认聚焦广告按钮/强制观看/无限复活迹象；复活上限与 180s 冷却是否在 `AdPolicy` 中实现；
    - 运营奖励是否出现实物/现金红包/抽奖/兑换码等（MVP 不应有；docs/release/README 只能出现“不做实物/不做现金红包”的禁止性表述）；广告是否出售永久数值/技能（不应有）。
    - 记录每项结论与文件/行号或 grep 结果；发现真实问题按严重级别列出。

### E. 结论
13. 给出明确结论之一：**可进入真机/SDK 接入与上线准备阶段（不得带 Mock 上线）** 或 **不建议进入（列出阻塞项）**；列出发布前剩余硬门禁（真实 SDK 真机联调、法务/隐私、真机矩阵、真人试玩、移除调试句柄与 Mock 开关、商标检索等）；说明本复核的范围限制（未重跑 2 分钟浏览器 E2E/性能套件，依据 QA 结果文件与主控复跑日志；未做真机/法务/审美评审）。
14. 报告末尾列出本 Bot 实际运行的命令与关键输出摘要，并 `git status --short ashen-vow` 确认只新增/修改了 `docs/bot-reports/08-integration.md`（仓库中 `ashen-vow/` 整体可能为未跟踪目录，请注明实际观察）。

## 时间盒
请在约 5–8 分钟内完成并落盘；命令失败时记录真实错误，不要盲重试或修改文件绕过。
