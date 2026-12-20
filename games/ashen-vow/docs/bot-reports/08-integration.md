# 08 · 集成复核报告（发布前独立复核）

> 复核角色：集成 Bot（08）· 只读独立复核
> 模型：`bitto/deepseek-v4.1-flash`
> Task ID：`task_3bbc5f5db476` · Dispatch ID：`ctx_ec6d9855338e`
> Orca Session：`orca_session_id:c8d689ca-df48-4df4-9f86-cc4087000e5b`
> 复核时间：2026-12-20（Asia/Shanghai）
> 复核环境：macOS 27.2.1（arm64）· Node `v24.22.0` · Python `3.12.15` · `unzip` / `shasum` / `diff` / `grep` / `curl`
> 复核方式：**只读**；未安装 npm 依赖；未启动浏览器 E2E/性能套件；未联网；仅运行快速 Node 命令、发布包校验/解压/差异/静态服务器冒烟与静态 grep。

## 0. 任务卡

| 项 | 内容 |
|---|---|
| 输入 | `games/ashen-vow/` 全目录：`README.md`、`index.html`、`css/`、`src/`、`tests/`、`docs/`、`release/`；重点证据：`docs/06-acceptance-report.md`、`docs/bot-reports/07-qa.md`、`docs/qa-bug-list.md`、`docs/bot-execution-log.md`、`tests/qa/qa-e2e-results.json`、`tests/qa/qa-perf-mobile-results.json`、`tests/qa/qa-playthrough-result.json`、`tests/qa/lead-*.log` |
| 输出 | 1 份独立集成复核报告（本文件）：含完整任务卡、检查项/证据、真实命令输出摘要、问题清单、结论 |
| 修改文件范围（仅此文件） | `games/ashen-vow/docs/bot-reports/08-integration.md` |
| 接口依赖 | 只读；Node v24.22.0、Python 3.12、`unzip`、`shasum`、`diff`、`grep` 等本机工具；不依赖网络/真实 SDK/浏览器（除 ≤10 秒静态服务器 curl 检查外） |
| 验收标准 | 报告结论均有本 Bot 实际执行的命令或读取的文件为依据；不虚构；如实区分阻塞/不阻塞；给出明确“是否建议进入真机/SDK 接入与上线准备阶段（仍不得带 Mock 上线）”结论；只改本报告文件 |
| 时间盒 | 约 5–8 分钟（实际在时间盒内完成） |

---

## 1. 复核结论摘要

| 检查域 | 结论 | 关键依据 |
|---|---|---|
| A. 交付物完整性与交付顺序 | **通过**（复核期间发现的 5 处文档小问题已由主控并发修复，最终状态经本 Bot 复核关闭，见 §6） | 01–07 文档、README、Bot 报告 01–08、`qa-bug-list`、`bot-execution-log` 均存在；关键数值逐项与 `src/config.js` 一致；两个 Node 命令实跑通过；文档引用截图 62 个全部存在 |
| B. 发布包 `release/` | **通过** | SHA-256 校验 OK；`unzip -t` 无错误；zip 根仅 `index.html`、`css/`、`src/`、`README.txt`；`staging/` 与 zip、仓库源码 `diff -rq` 均为空；18 张截图与 `release/README.md` 清单逐名一致；18 个脚本全部来自 `src/` |
| C. 测试与证据一致性 | **通过** | 本 Bot 实跑单测 183/183、模拟通关 `victory=true`；QA E2E 28/28、396/396；QA 性能/移动端 11/11、224/224；主控 ad-flows 78/78、两条 playthrough、unit、sim 日志均与 `docs/06` 一致；BUG 状态一致，BUG-QA-01 的“主控复跑 E2E 28/28、396/396”有 `qa-e2e-postfix.log` + `qa-e2e-results.json` 时间戳佐证 |
| D. 合规与运营铁律静态抽查 | **通过** | 无真实 SDK/真实收益虚假宣称；无 `fetch`/XHR/WebSocket/外链脚本/图片/字体/CDN；`progression.js` 不读取 `ads`/`consent`；广告按钮明确含“观看广告”；无自动播放/默认聚焦/无限复活；AdPolicy 实现 1/1/2 与 180s；无实物/现金红包/抽奖/兑换码；无广告出售永久数值/技能 |
| E. 结论 | **可进入真机/SDK 接入与上线准备阶段（不得带 Mock 上线）** | 发布前硬门禁见 §7.2；当前运行包仍含 Mock 与调试句柄，**不可直接上线** |

> **阻塞项：0 项**（在“是否可进入真机/SDK 接入与上线准备阶段”口径下）。
> **若试图直接上线：存在硬阻塞**——Mock 广告与 `auto` 回退 Mock、`window.AshenVow` 调试句柄、“本地测试广告模拟”设置项、真实 SDK 未接、法务/隐私/商标未完成、真机矩阵与真人试玩未完成（详见 §7.2）。

---

## 2. A. 交付物完整性与交付顺序

### A1. 交付顺序 1–7 与配套文件（存在性 + 标题对应）

实际读取文件首部核对标题：

| 文件 | 存在 | 标题与内容对应 |
|---|---|---|
| `docs/01-assumptions-mvp.md` | ✅ | `# 01 · 项目假设与 MVP 范围`（假设/MVP 边界） |
| `docs/02-game-design.md` | ✅ | `# 02 · 核心玩法循环、技能解锁表、广告点位与频次表`（实现校准版） |
| `docs/03-tech-architecture.md` | ✅ | `# 03 · 技术选型、目录结构、数据结构/接口约定（含 AdService 与复活状态机）` |
| `docs/04-bot-task-cards.md` | ✅ | `# 04 · 多 Bot 任务拆分与任务卡`（含 §8 集成 Bot 任务卡） |
| `docs/05-mvp-implementation.md` | ✅ | `# 05 · 第一阶段可运行 MVP 实现方案与关键代码/伪代码` |
| `docs/06-acceptance-report.md` | ✅ | `# 06 · 验收清单与验收报告` |
| `docs/07-risks-roadmap.md` | ✅ | `# 07 · 风险与后续迭代计划` |
| `README.md` | ✅ | 入口、操作、内容清单、测试命令、目录结构、文档索引、发布包、限制 |
| `docs/bot-reports/01-product.md` … `07-qa.md` | ✅ | 01–07 均存在且非空（`ls docs/bot-reports` 实际输出 01–07 共 7 个文件） |
| `docs/bot-reports/08-integration.md` | ✅（本文件新建） | 本报告即 08 交付；写入前目录中不存在 08 文件 |
| `docs/qa-bug-list.md` | ✅ | QA Bug 清单（速览 + 详细 + 状态更新记录） |
| `docs/bot-execution-log.md` | ✅ | 派单/回执/集成处理记录；第 20 行登记 08 集成 Bot，§4 指向本报告 |

补充：`docs/04-bot-task-cards.md` §8 与 `docs/bot-execution-log.md` §4 均以本报告（`docs/bot-reports/08-integration.md`）为 08 的落盘产物；本 Bot 已创建该文件。

### A2. `docs/06` / `README.md` 关键数值/名称 vs `src/config.js`

实际读取 `src/config.js` 并逐项对照 `docs/06-acceptance-report.md`、`README.md`：

| 检查项 | `src/config.js` 实际值（行号） | 文档写法 | 一致性 |
|---|---|---|---|
| 4 主动技能 | `ember_slash` 余烬斩 Q / `shadow_raid` 影袭 E / `skyfall` 归烬·天陨 R / `finale` 终式·薪火 F（96、104、112、120 行；`skillOrder` 129 行） | `docs/06` 第 15、95–98 行；`README.md` 第 30、42 行 | ✅ |
| 3 被动 | `ember_heart` 余火之心 / `counter_ember` 逆火之躯 / `read_eye` 识破之眼（133、138、143 行；`passiveOrder` 148 行） | `docs/06` 第 15、99–101 行；`README.md` 第 43 行 | ✅ |
| 9 成就 | 157–165 行共 9 个（`first_blood`…`quench_3`） | `docs/06` 第 15 行；`README.md` 第 44 行列出 9 个名称 | ✅ |
| 广告点位 | `ads.placements.revive` / `drop_protect`（304、308 行；`supportedPlacements` 310 行） | `docs/06` 第 130、132–147 行；`README.md` 第 49–55 行 | ✅ |
| limits | `perCheckpoint: 1, perBoss: 1, perRun: 2`（314 行） | “每祭坛周期 ≤1、每 Boss 战 ≤1、每旅程 ≤2”（`docs/06` 第 20、178 行；`README.md` 第 52 行） | ✅ |
| cooldown | `cooldownMs: 180000`（313 行） | “180s / ≥180 秒 / 180000ms”（`docs/06` 第 20、139、178 行；`README.md` 第 52、135 行） | ✅ |
| 复活效果 | `revive: { hpRatio: 0.5, invulnMs: 1500 }`（315 行）；实现见 `src/game/player.js` 147、151 行 | “50% 生命 + 满精力 + 原地 + 1.5s 无敌；Boss 保留当前血量/阶段”（`docs/06` 第 134 行；`README.md` 第 50–51 行） | ✅ |
| Boss 基础 HP | `enemies.boss.maxHp: 380`（221 行） | “Boss 基础生命 380”“380 → 456 → 532”（`docs/06` 第 114 行；`README.md` 第 136 行） | ✅ |
| 新周目 | `newGamePlus: { bossHpMul: 0.2, enemyDamageMul: 0.15 }`（325 行）；`src/game/enemies.js` 77、243 行应用 | “Boss 生命 +20%、敌人伤害 +15%”（`docs/06` 第 114 行；`README.md` 第 45、136 行） | ✅ |
| Mock 时长 | `ads.mockDurationMs: 3000`（316 行） | `docs/02` 第 233 行“倒计时 3 秒”；`docs/03` 第 159 行 `durationMs = 3000`；`src/core/ads.js` 547–548 行仍须手动点击领取 | ✅（`docs/06` 未单列该数值，但无矛盾） |
| `save.ads` 字段 | `lastRequestAt / runRevives / checkpointCycleRevives / bossReviveUsed`（`src/core/storage.js` 245、320–323、356、372 行） | `README.md` 第 133、135 行；`docs/06` 第 142 行相关描述 | ✅ |

**结论 A2：** 抽查的关键数字/名称均与 `src/config.js` 一致；未发现数值口径矛盾。复核期间发现的 5 处文档小问题（`19 个 JS`、交叉引用、只读句柄表述、sim 耗时、QA 状态时态）已由主控在复核期间并发修复，本 Bot 复核最终状态均已修正（见 §6）。

### A3. 文档命令可运行性与证据路径存在性

- `node --test tests/unit/*.test.js`：本 Bot 实跑通过（183/183，见 §4.1）。
- `node tests/qa/sim-playthrough.js`：本 Bot 实跑通过（`victory: true`，见 §4.2）。
- 证据文件存在性：`docs/06` 引用的 62 个 `.png` 名全部能在 `tests/qa/shots/` 或 `release/taptap-mvp/screenshots/` 中找到（脚本核对 missing=[]）；`docs/bot-reports/07-qa.md` 引用的 57 个 `.png` 名全部存在；§5 列出的日志/JSON 路径均存在（逐项 `[ -e ]` 检查 OK）。
- 文档中的浏览器脚本路径均存在：`tests/e2e/playthrough.js`、`ad-flows.js`、`run-e2e.js`、`perf-mobile.js`、`layout-audit.js`、`smoke.js`、`harness.js`、`tests/qa/qa-run-playthrough.js`、`tests/qa/qa-ad-policy.js`。
- 说明：本 Bot 未执行需要 Chrome 的浏览器命令；其可运行性依据现有日志/JSON 与脚本存在性核对，不在本次只读复核内重跑。

---

## 3. B. 发布包核对（`release/`）

### B1. 文件存在性与校验

实际命令（在 `games/ashen-vow/release/taptap-mvp/`）：

```text
$ shasum -a 256 -c ashen-vow-h5-mvp.zip.sha256
ashen-vow-h5-mvp.zip: OK
EXIT=0

$ shasum -a 256 ashen-vow-h5-mvp.zip
560993ef49199f3d4e14ae76b268f49d18b3efdf7a72eba2ec99103716f02c90  ashen-vow-h5-mvp.zip

$ unzip -t ashen-vow-h5-mvp.zip | tail -5
    testing: src/main.js              OK
    testing: src/audio/               OK
    testing: src/audio/audio.js       OK
    testing: README.txt               OK
No errors detected in compressed data of ashen-vow-h5-mvp.zip.
```

- `release/README.md`、`release/taptap-mvp/ashen-vow-h5-mvp.zip`、`ashen-vow-h5-mvp.zip.sha256`、`staging/`、`screenshots/` 均存在。
- SHA-256 与 `release/README.md` 第 11、16 行、`README.md` 第 142 行记录一致（`560993ef…2c90`）；zip 实际 162,739 字节（约 159KB），解压后 `/tmp/av-zip-check2` 628K。
- **复核期间并发重建说明**：本 Bot 初检（23:33）时 zip 为 23:32 构建版，SHA-256 `2d0a58f4…f43c`，校验 OK；随后主控在 23:36 为 `src/main.js` 注释与文档修订重新打包（zip/`.sha256` mtime 23:36:49），并同步更新 `release/README.md`、`README.md` 的构建时间/SHA（mtime 23:37:02；`docs/06` 最终同步 mtime 23:37:21）。本 Bot 已对重建后的最终包重新执行 `shasum -c`、`unzip -t`、结构与 `diff -rq` 校验，结果见下。
- zip 内含 `README.txt` 与运行站点；`release/README.md` 对 `README.txt` 的说明与实际一致。

### B2. zip 根结构与运行内容

解压到 `/tmp/av-zip-check2` 后根目录实际内容：

```text
$ ls -la /tmp/av-zip-check2
README.txt
css/
index.html
src/
```

- `unzip -Z1` 完整清单仅含 `index.html`、`css/`、`src/`（18 个 JS + 1 个 CSS）与 `README.txt`；**不含** `docs/`、`tests/`、`node_modules/`、`.git/`、`.orca/` 等非运行内容（`unzip -Z1 ... | grep -E 'test|docs|node_modules|\.git'` 无结果）。
- `diff -rq staging /tmp/av-zip-check2`：无输出，退出码 0。
- `diff -rq staging/index.html ../../index.html`、`diff -rq staging/css ../../css`、`diff -rq staging/src ../../src`：均无输出，退出码 0 → **staging 与仓库源码逐文件一致**（重建后的最终状态复验通过）。
- 静态服务器冒烟（≤10 秒）：在 `staging/` 启动 `python3 -m http.server 8199 --bind 127.0.0.1`，`curl` 结果 `HTTP 200 bytes=29912`；`index.html` 中 19 个本地引用（18 个 `<script src="src/...">` + 1 个 `css/style.css`）全部 200，`bad: []`；随后已停止服务器。

### B3. 截图清单

- `release/taptap-mvp/screenshots/` 实际 18 个文件；从 `release/README.md` 清单提取的 18 个文件名与磁盘 `diff` 完全一致（`SHOTS_MATCH`）。
- 关键场景覆盖：标题 `01-title-desktop.png`、Boss 一阶段 `04-boss-phase1.png`、Boss 二阶段 `05-boss-phase2.png`、死亡广告弹窗 `08-death-offer.png`、Mock 广告 `09-mock-rewarded-ad.png`、移动端 `12/13/14-*.png`、Codex `15-codex.png`、隐私/指标 `16-privacy-metrics.png`、新周目 `17-ngplus.png`、竖屏提示 `18-portrait-rotate.png`。
- `file` 抽检：18 个均为有效 PNG（桌面 1280×720；844×390@DPR2 为 1688×780；667×375 为 1334×750；竖屏 780×1688）；文件大小 84KB–500KB，无 0 字节文件。

### B4. 入口脚本与测试内容隔离

- `index.html` 共 509 行，18 个 `<script src>`，全部指向 `src/` 下运行文件（config / render/pixel-font / game/fx / core/analytics / core/storage / core/progression / core/ads / core/revive-fsm / game/boss-ai / game/enemies / game/player / game/game / audio/audio / render/pixel-art / render/renderer / ui/input / ui/ui / main.js），**不加载** `tests/`、`docs/`、`release/` 或任何外链。
- `css/style.css` 无 `url(...)`、无 `@import`、无 `@font-face`；`index.html` 仅一个 `data:image/svg+xml` favicon（第 11 行），不发网络请求。
- 发布包内未发现明显测试文件；`window.AshenVow` 调试句柄与“本地测试广告模拟”设置项确实仍在运行包中：
  - `src/main.js:23` `global.AshenVow = app;`
  - `index.html:275–277` `#setting-ad-mode` / “本地测试广告模拟”
  - **已标注上线前移除/隐藏**：`docs/06` 第 260、287 行；`docs/07` 第 76 行；`release/README.md` 第 67–72 行；`README.md` 第 143 行。结论：标注齐全（但当前包不可带 Mock 直接上线）。

---

## 4. C. 测试与证据一致性

### C1. 本 Bot 实跑单元测试

命令：`cd games/ashen-vow && node --test tests/unit/*.test.js`（Node v24.22.0）

实际输出摘要：

```text
ℹ tests 183
ℹ suites 0
ℹ pass 183
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4571.641417
EXIT=0
```

分文件复跑计数（初检与并发更新后的最终复跑均全部通过；初检 `duration_ms 4561.002417`、`real 0m4.594s`，最终复跑 `duration_ms 4571.641417`）：

| 文件 | tests | pass | fail |
|---|---|---|---|
| `tests/unit/ads.test.js` | 45 | 45 | 0 |
| `tests/unit/fx.test.js` | 38 | 38 | 0 |
| `tests/unit/boss-ai.test.js` | 24 | 24 | 0 |
| `tests/unit/save-progression.test.js` | 40 | 40 | 0 |
| `tests/unit/combat.test.js` | 36 | 36 | 0 |
| **合计** | **183** | **183** | **0** |

与期望一致（ads 45 / fx 38 / boss-ai 24 / save-progression 40 / combat 36）。

### C2. 本 Bot 实跑模拟通关

命令：`node tests/qa/sim-playthrough.js`，退出码 0（首次计时 0.056s；并发更新后的最终复跑结果一致）。

关键字段：

```json
{
  "victory": true,
  "simTime": 55.3,
  "steps": 3658,
  "god": false,
  "stats": { "kills": 11, "deaths": 0, "adRevives": 0, "adDropProtects": 0, "bossDefeats": 1 },
  "skills": ["ember_slash", "skyfall", "shadow_raid", "finale"],
  "passives": ["ember_heart"],
  "boss": { "hp": 0, "maxHp": 380, "dead": true, "phase": 2 }
}
```

日志中可见 `boss_roar`、`boss_phase phase=2`；4 技能全解锁、Boss 两阶段、死亡 0、`adRevives=0`，与期望一致。

### C3. QA 结果 JSON（实际读取）

| 文件 | 实际 summary / 关键字段 | 与 `docs/06` 对照 |
|---|---|---|
| `tests/qa/qa-e2e-results.json` | `summary: {passed: 28, failed: 0, skipped: 0, checksPassed: 396, checksFailed: 0}`；`durationMs: 122136`；`startedAt: 2026-12-20T15:28:57.023Z`（CST 23:28:57），`finishedAt: 15:30:59.159Z`；`cleanup.serverAlive: false` | ✅ 与 `docs/06` §4.5（28/28、396/396、约 122s）一致；逐项 checks 求和 396 |
| `tests/qa/qa-perf-mobile-results.json` | `summary: {passed: 11, failed: 0, checksPassed: 224, checksFailed: 0}`；`durationMs: 64625`；`cleanup: serverStopped=true, debugPortsFree={'9480': true}, profileRemoved=true` | ✅ 与 `docs/06` §3.8/§4.6（11/11、224/224、约 64.6s、清理通过）一致 |
| 同上性能行 | 1280×720：待机 `avgFps=60, minBucket=60, maxFrameMs=16.8, tickAvg=1.593`；Boss 二阶段 `avgFps=60, tickAvg=1.847, tickP95=2.4, tickMax=3.2`；844×390 dpr2：待机 `avgFps=60, tickAvg=1.604`；Boss 二阶段 `avgFps=60, minBucket=60, tickAvg=2.689, tickP95=3.3, tickMax=4.0` | ✅ 与 `docs/06` §3.8 表格逐项一致 |
| 同上 boot | 1280×720=94ms、844×390=95ms、667×375=96ms、390×844=93ms | ✅ 与 `docs/06` §3.1/§3.8 一致 |
| 同上触屏 | `D21-touch` 20 个 checks 全部 ok（总 checks 求和 224） | ✅ 与 `docs/06`“20/20”一致 |
| `tests/qa/qa-playthrough-result.json` | `summary: {ok: true, width: 844, height: 390, mobile: true, consent: "declined", bootMs: 15, fps: 60, errors: [], pageErrors: [], consoleErrors: [], requests: {count: 40, allLocal: true}}`；`progress.unlockedSkills` 4 个、`stats.adRevives=0`、`adDropProtects=0`、`bossDefeated=true`、`eliteDefeated=true`；`checks` 6 项全 true | ✅ 与 `docs/06` §4.3 一致（declined 路线、ads 全 0、4 技能、无 errors） |
| `tests/qa/qa-ad-policy-results.json` | `summary: {passed: 7, failed: 0, checksPassed: 37, checksFailed: 0}` | 作为 BUG-QA-02 `boss_limit` 受控验证的补充证据，与 `docs/06`/`qa-bug-list` 引用一致 |

### C4. 主控/QA 日志（实际读取）

| 日志 | 实际关键输出 | 与 `docs/06` 对照 |
|---|---|---|
| `tests/qa/lead-adflows-final.log` | `pass=78 fail=0`；场景 1（28 checks）、场景 2（15）、场景 3.1（11）+3.2（10）+3.3（9）=场景 3（30）、场景 4（5）；合计 78 | ✅ `docs/06` §4.4（场景 1/2/3/4 = 28/15/30/5，78/78）一致；日志实际有 4 个场景组、场景 3 分 3 条路径 |
| `tests/qa/lead-pt-desktop-final.log` | `ok: true, width: 1280, height: 720, mobile: false, consent: "granted", bootMs: 13, fps: 60`；`bossDefeated: true`；4 技能；`ads` 全 0；`pageErrors`/`consoleErrors` 空 | ✅ `docs/06` §4.3 一致 |
| `tests/qa/lead-pt-mobile-final.log` | `ok: true, width: 844, height: 390, mobile: true, consent: "declined", bootMs: 15, fps: 60`；4 技能；`ads` 全 0；errors 空 | ✅ `docs/06` §4.3 一致（844×390 declined、boot 15、fps 60、ads 全 0） |
| `tests/qa/lead-unit-final.log` | `tests 183 / pass 183 / fail 0 / skipped 0 / todo 0`；`duration_ms 4546.264042` | ✅ |
| `tests/qa/lead-sim-final.log` | `victory: true, simTime: 55.3, deaths: 0, boss: {dead: true, phase: 2, maxHp: 380}`；4 技能；`adRevives: 0` | ✅ |
| `tests/qa/qa-e2e-postfix.log` | 末尾 `tests: passed=28 failed=0 skipped=0 \| checks: passed=396 failed=0 \| 122136ms`；`results -> .../tests/qa/qa-e2e-results.json`；`E2E-C18 ... PASS (16/16)` | ✅ 与 `docs/06` §4.5 的“主控修复 BUG-QA-01 后复跑整份 E2E 28/28、396/396”一致 |
| `tests/qa/qa-e2e-final.log` | 同样为 `tests: passed=28 failed=0 skipped=0 \| checks: passed=396 failed=0 \| 122169ms` | ✅ |

**补充对照：** `docs/06` §3.8 所述“QA 性能/移动端最终结果 11/11、224/224、约 64.6s、清理检查通过”与 `qa-perf-mobile-results.json` 实际值完全一致；`docs/06` §4.5 所述“约 122s、退出码 0、结果文件与日志名”与 `qa-e2e-results.json`/`qa-e2e-postfix.log` 一致。

### C5. `docs/qa-bug-list.md` vs `docs/06` 缺陷状态

| Bug | `docs/06` 状态 | `qa-bug-list.md` 状态 | 一致性 |
|---|---|---|---|
| BUG-1…BUG-7 | 均已修复并回归（`docs/06` §5.1） | `qa-bug-list.md` 第 102 行说明 BUG-1~7 由战斗 Bot/主控修复，QA 最终轮在修复后源码上通过 | ✅ |
| BUG-8 | 已修复并回归（移动端余火殿堂 tab 27→32px，`docs/06` §5.1） | 对应 BUG-QA-04：已修复并复测通过（`qa-bug-list.md` 第 17、82–92 行；QA 第二轮实测 66×32/43×32） | ✅ |
| BUG-QA-01 | 主控已修复；`docs/06` 第 220、244 行称“修复后主控复跑整份 QA E2E 28/28、396/396 通过” | 第 14、39、110 行：主控已修复、主控 probe 复测通过、主控已复跑整份 E2E 28/28、396/396，QA 未复跑整套（按主控要求），并注明源码快照差异 | ✅ 状态一致（“已修复”）；复跑证据见下 |
| BUG-QA-02 | 保留为信息级设计观察（`docs/06` §5.3） | 主控确认保留为信息级设计观察，不修（第 15、43–62 行） | ✅ |
| BUG-QA-03 | 保留为低优先级 UX 观察（`docs/06` §5.3） | 主控确认保留为低优先级 UX 观察，不调整（第 16、66–78 行） | ✅ |
| BUG-QA-04 | 已修复并复测通过（对应 BUG-8） | 已修复并复测通过、关闭（第 17、82–92 行） | ✅ |

**BUG-QA-01 复跑依据核对：**
- `src/ui/ui.js` 修复时间（mtime）为 `2026-12-20 23:28:06`，包含 `releaseAdService()`（`src/ui/ui.js` 220–244、1258 行）。
- `tests/qa/qa-e2e-results.json` 的 `startedAt` 为 `2026-12-20T15:28:57.023Z`（CST 23:28:57），**晚于修复时间约 51 秒**。
- `tests/qa/qa-e2e-postfix.log` 末尾明确写出 `tests: passed=28 failed=0 skipped=0 | checks: passed=396 failed=0 | 122136ms`，并写明 `results -> .../tests/qa/qa-e2e-results.json`；其中 `E2E-C18` 为 `PASS (16/16)`。
- 发布包 `staging/src/ui/ui.js` 同样包含 `releaseAdService()`（与仓库源码 diff 为空），且 zip 内也包含该修复。

→ “主控复跑 E2E 28/28、396/396”**有依据**。未将未修复项写成已修复，也未把已修复项写成未修复。`docs/bot-reports/07-qa.md` 与 `docs/qa-bug-list.md` 已同步补充“主控已复跑整份 E2E 28/28、396/396；QA 未重跑整套”的说明（复核期间并发更新），与本 Bot 复核一致。

---

## 5. D. 合规与运营铁律静态抽查

抽查范围：`index.html`、`src/**`、`css/**`、`release/taptap-mvp/staging/**`、`release/README.md`、`docs/07-risks-roadmap.md`、`README.md`。

| # | 检查项 | 结论 | 证据（文件/行号或 grep 结果） |
|---|---|---|---|
| 1 | 真实 SDK/真实广告已接入/真实收益等虚假宣称 | **未发现**；仅禁止性/未接入说明 | `index.html:309`“没有接入真实 TapTap 广告 SDK…不会产生真实广告请求或收益”；`index.html:451`“当前为本地测试占位，未接入真实 SDK”；`src/core/ads.js:14–15`“未真机验证…当前不代表‘已接入 TapTap’”；`src/ui/ui.js:1236`；`src/config.js:343`；`src/core/analytics.js:171`“非线上真实留存”。grep “已接入/已上线/已获得.*收益/真实广告请求/产生.*收益”仅命中上述否定句与 `ads.js:15` 的否定说明 |
| 2 | `fetch`/`XMLHttpRequest`/`WebSocket`/外链脚本/图片/字体/CDN | **未发现** | `grep -rnE 'fetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon' index.html src css` 无匹配；`index.html` 无外链 `<script>/<link>/<img>`（唯一 `http` 字符串为第 11 行 favicon data URI 中的 `xmlns='http://www.w3.org/2000/svg'`）；`css/style.css` 无 `url(`/`@import`/`@font-face`；19 个本地引用 curl 全部 200 |
| 3 | 解锁代码是否读取 `ads`/`consent` 或存在“看广告解锁永久技能”路径 | **不存在** | `grep -nE '(\.ads|save\.ads|consent|lastRequestAt|runRevives|checkpointCycleRevives|bossReviveUsed)' src/core/progression.js` 无匹配（exit 1）；`conditionMet()`（`src/core/progression.js:202–224`）仅支持 `initial/elite/boss/achievement/challenge` 五类；`refreshUnlocks()`（226 行起）只按 `progress`/`metrics` 判定。`progression.js:120` 的 `adRevives/adDropProtects` 只是默认统计计数，不参与解锁/淬火。`README.md:41`“全部靠游戏内，不卖钱、不看广告解锁” |
| 4 | 广告按钮文案、自动播放/默认聚焦/强制观看/无限复活、频次与冷却实现 | **通过** | 按钮：`index.html:188`“观看广告复活”、`index.html:197`“观看广告 · 守护余火”；`grep -rnE 'autofocus|autoFocus|\.focus\(\)|autoplay|autoPlay' index.html src` 无匹配；`index.html:451`“不自动播放、不强制观看”；450ms 防误触与禁用：`src/ui/ui.js:785,828,844`；Mock 倒计时结束仍需手动点“领取奖励”（`src/core/ads.js:547–548`，不自动发奖）；AdPolicy 限制：`src/core/ads.js:834–838`（180000ms、1/1/2）、863 行冷却判定、880–886 行周期/Boss/单局限制；`src/config.js:313–316`；`src/game/game.js:23` 将配置传入 AdPolicy |
| 5 | 运营奖励是否出现实物/现金红包/抽奖/兑换码 | **未发现**（仅禁止性表述） | `grep -rnE '抽奖|兑换|实物|现金|红包' index.html src css` 无匹配（exit 1）；`release/README.md:77–78`、`release/taptap-mvp/staging/README.txt:14`、`README.md:58,157`、`docs/07-risks-roadmap.md:31,54,60–61` 均为“不做实物/不做现金红包/仅虚拟奖励”的禁止性/规划性表述 |
| 6 | 广告是否出售永久数值/技能 | **未发现** | `index.html:250,311`“广告不出售永久技能或数值/不会解锁永久技能”；`src/core/progression.js:10,15,355` 注释与实现均为“只消耗游戏内余火、无广告购买/绕过”；运行时 grep `购买|付费|内购|充值|支付` 仅命中否定性注释/美术声明；无任何广告购买字段或购买入口 |

**补充（已标注的上线前暴露项，非新发现）：**
- `window.AshenVow = app`（`src/main.js:23`）与“本地测试广告模拟”设置（`index.html:275–277`，`src/ui/ui.js:202,210–211,629`）仍在运行包；`docs/07:76`、`release/README.md:72`、`docs/06:260,287` 已明确要求上线前移除/隐藏。
- `createAdService` 的 `auto` 在当前无真实 SDK 时会回退 Mock（`src/core/ads.js:814–825`）；`docs/07:74` 已明确要求上线前改为“线上缺少真实 SDK 则禁用广告位、禁止回退 Mock 发奖”。这是上线硬门禁，不是本阶段阻塞。

---

## 6. 问题清单（区分阻塞/不阻塞）

### 6.1 阻塞项

**无**（在“是否可进入真机/SDK 接入与上线准备阶段”口径下）。

> 说明：若将问题定义为“能否直接带当前包上线”，则 §7.2 列出的 Mock 广告/回退 Mock、调试句柄/模拟开关、真实 SDK、法务隐私、真机矩阵、真人试玩、商标等均为上线硬阻塞；这些已在 `docs/06`、`docs/07`、`release/README.md` 如实标注，不属于隐瞒项。

### 6.2 复核期间发现并已关闭的问题（如实记录）

> 说明：下列问题在初检（约 23:33–23:36）发现；主控于 23:36:42–23:37:21（多次）并发更新文档/`src/main.js` 注释并重新打包（**非本 Bot 修改**）。本 Bot 随后读取最终文件、复跑快速命令并重新校验发布包，确认全部关闭。最终文件行号/内容为下表证据。

| ID | 初检级别 | 初检问题 | 最终复核证据（已修复） | 状态 |
|---|---|---|---|---|
| INT-01 | 低（文档一致性） | `docs/06:62` 写“`index.html` 509 行 + 19 个 JS + 1 个 CSS”；实际 509 行、18 个 `<script src>`、`src/` 下 18 个 JS（无内联脚本） | 最终 `docs/06:62` 为“`index.html` 509 行 + `src/` 下 18 个 JS + `css/style.css`”；实测 `wc -l`=509、`grep -c '<script'`=18、`find src -name '*.js'`=18 | ✅ 已修复并关闭 |
| INT-02 | 低（文档交叉引用） | `docs/06` 的 §10/§9/§3.3 引用失效/错误：第 6、25 行“§10”、第 88 行“§9”、第 14 行“§3.3” | 最终 `docs/06`：第 6、25 行为“§7”；第 88 行为“§6”；第 14 行为“§3.2” | ✅ 已修复并关闭 |
| INT-03 | 低（文档/调试面表述） | `README.md:90` 与 `src/main.js:2` 注释称 `window.AshenVow` 为“只读 QA 状态句柄”，但 `src/main.js:23` 暴露完整 `App`，测试可直接改写内部状态（如 `perf-mobile.js:397`） | 最终 `README.md:90` 为“QA/调试句柄（可读写，非安全边界；上线前移除或改为测试构建专用）”；`src/main.js:2` 注释与 `docs/05:24` 同步；仍按上线前门禁移除（见 §7.2） | ✅ 已修复并关闭 |
| INT-04 | 信息（文档滞后） | `07-qa.md`、`qa-bug-list.md` 仍写“主控将复跑验证”，与 `qa-e2e-postfix.log` 已完成复跑不一致 | 最终 `qa-bug-list.md:5,14,39,110` 与 `07-qa.md:6,85,293,326` 均补充“主控已复跑整份 E2E 28/28、396/396；QA 未重跑整套” | ✅ 已修复并关闭 |
| INT-05 | 信息（文档耗时） | `README.md:68` 称模拟通关“约 1–2 秒”，实测 0.056s | 最终 `README.md:68` 与 `docs/05:281` 均为“约 0.1 秒内，本机实测约 0.06s” | ✅ 已修复并关闭 |
| INT-06 | 信息（并发重建同步） | 复核中主控于 23:36 重建 zip（`src/main.js` 注释修订）后，`release/README.md`/`README.md` 的 SHA/构建时间曾短暂仍是旧值（`2d0a58…`，23:32） | 最终 `release/README.md:3` 构建时间 23:36、`:16` 与 `README.md:142` 均为 `560993ef…2c90`；`ashen-vow-h5-mvp.zip.sha256` 与 zip 一致；`shasum -c` OK；`staging`=`zip`=`仓库源码` | ✅ 已修复并关闭 |

### 6.3 当前未关闭问题

- **文档/发布包一致性问题：0 项**（上表均已关闭；未发现其他矛盾的路径/命令/数值）。
- **已知保留项（非新发现，不阻塞本阶段）**：

| 项 | 状态 | 证据 | 说明 |
|---|---|---|---|
| BUG-QA-02 | 信息级设计观察，保留 | `docs/06` §5.3；`docs/qa-bug-list.md:15,43–62` | Boss 自然流程 `checkpoint_limit` 遮蔽 `boss_limit`；功能仍满足 Boss 战 ≤1 次；`boss_limit` 分支由受控测试验证 |
| BUG-QA-03 | 低优先级 UX 观察，保留 | `docs/06` §5.3；`docs/qa-bug-list.md:16,66–78` | 矮屏次级触控目标 32–38px；主操作按钮 44–48px 达标 |

- **上线硬门禁**：见 §7.2（Mock 广告/`auto` 回退、调试句柄/模拟开关、真实 SDK、法务隐私、真机矩阵、真人试玩、商标等），不阻塞“进入真机/SDK 接入与上线准备阶段”，但阻塞上线。

---

## 7. E. 结论、上线前硬门禁与范围限制

### 7.1 结论

**可进入真机/SDK 接入与上线准备阶段（不得带 Mock 上线）。**

理由（均有本 Bot 实际命令/读取依据）：
1. 交付物完整、顺序与标题对应；关键数值与 `src/config.js` 一致（复核期间发现的 5 处文档小问题已由主控并发修复并经本 Bot 复核关闭，见 §6）。
2. 发布包校验通过、结构干净、与仓库源码逐文件一致、截图清单一致、入口仅加载 `src/` 运行文件。
3. 本 Bot 实跑单测 183/183、模拟通关 4 技能/Boss 二阶段/0 死亡/0 广告复活；QA E2E 与性能/移动端结果、主控 ad-flows/playthrough/unit/sim 日志与 `docs/06` 一致；BUG 状态与 BUG-QA-01 复跑证据一致。
4. 静态合规抽查未发现外网请求、虚假 SDK/收益宣称、广告解锁、自动播放/默认聚焦/无限复活、实物/现金/抽奖/兑换码或广告出售永久数值/技能。

### 7.2 发布前剩余硬门禁（仍不得带 Mock 上线）

1. **真实 TapTap 激励视频 SDK/广告位接入与真机联调**：完播/关闭/加载失败/断网/重复回调/切后台/冷启动恢复；**移除 `auto` 回退 Mock 发奖**（缺少真实 SDK 时应禁用广告位并提示不可用）。
2. **移除/隐藏上线包中的 `window.AshenVow` QA 调试句柄与“本地测试广告模拟”设置项**（`docs/07:76`、`release/README.md:72`）。
3. **法务/隐私/渠道合规**：正式隐私政策/用户协议、SDK 清单与数据安全说明、广告标识、适龄提示/健康游戏忠告、同意管理与撤回路径。
4. **真机矩阵**：至少 2 台 Android 中低端 + 2 台 iPhone/iPad + 桌面 Chrome/Safari 的帧率/触控/旋转/后台恢复/音频解锁测试（headless 60fps 不可外推）。
5. **种子玩家真人试玩**：难度/时长/反馈验证；未解决 P0 Bug = 0。
6. **商标/名称检索**：《烬誓》/ASHEN VOW 暂定名检索，必要时切换备选名/LOGO。
7. **商店物料与上线运维**：图标/截图/视频/描述定稿、HTTPS/缓存/包体/首屏、错误监控与回滚预案。

### 7.3 范围限制

- 本 Bot **未重跑**约 2 分钟的浏览器 E2E（`run-e2e.js`）与性能/移动端套件（`perf-mobile.js`）、ad-flows、浏览器 playthrough；相关结论依据 QA 结果文件（`qa-e2e-results.json`、`qa-perf-mobile-results.json`、`qa-playthrough-result.json`、`qa-ad-policy-results.json`）与主控复跑日志（`lead-*.log`、`qa-e2e-postfix.log`）。
- 本 Bot **未做**真机测试、法务/隐私审阅、主观审美评审、逐张截图内容审图（仅做路径存在性、文件名清单与 PNG 文件类型/尺寸检查）。
- 本 Bot **未安装** npm 依赖、**未联网**、**未启动**长时间浏览器进程；仅做过一次 ≤10 秒的本地静态服务器 curl 检查。
- 本 Bot **未重跑** BUG-QA-01 的主控浏览器 probe；其修复状态依据源码（`releaseAdService()`）、`qa-e2e-postfix.log` 与 `qa-e2e-results.json` 时间戳核对。
- 本 Bot **未运行**真实 TapTap SDK（当前包本就无真实 SDK），也未验证真实广告收益/留存数据。

---

## 8. 本 Bot 实际运行的命令与关键输出摘要

> 工作目录：`/Users/tinyblur/orca/workspaces/taptap/合金弹头类游戏`（以下相对路径基于此；除特别说明外均为只读命令）。

| # | 命令（摘要） | 关键输出 |
|---|---|---|
| 1 | `cd games/ashen-vow && node --test tests/unit/*.test.js`（初检与最终复跑各一次） | 两次均 `tests 183 / pass 183 / fail 0 / skipped 0 / todo 0`、退出码 0；初检 `duration_ms 4561.002417`、`real 0m4.594s`；最终复跑 `duration_ms 4571.641417` |
| 2 | `for f in tests/unit/*.test.js; do node --test "$f"; done`（逐文件统计） | ads 45、fx 38、boss-ai 24、save-progression 40、combat 36（均 fail 0） |
| 3 | `cd games/ashen-vow && node tests/qa/sim-playthrough.js`（初检与最终复跑各一次） | 两次均退出码 0；`victory: true`, `simTime: 55.3`, `deaths: 0`, `skills` 4 个, `adRevives: 0`, `boss: {dead: true, phase: 2}`；首次计时 0.056s |
| 4 | `cd games/ashen-vow/release/taptap-mvp && shasum -a 256 -c ashen-vow-h5-mvp.zip.sha256`（初检 + 重建后复验） | 两次均 `ashen-vow-h5-mvp.zip: OK`，退出码 0；初检 `2d0a58f4…f43c`（23:32 构建版）；重建后最终 `560993ef…2c90`（与 `release/README.md`、`README.md`、`.sha256` 一致） |
| 5 | `cd games/ashen-vow/release/taptap-mvp && unzip -t ashen-vow-h5-mvp.zip`（重建后复验） | `No errors detected in compressed data of ashen-vow-h5-mvp.zip.` |
| 6 | `unzip -Z1 ashen-vow-h5-mvp.zip`；解压到 `/tmp/av-zip-check2` 后 `ls` | 根仅 `index.html`、`css/`、`src/`、`README.txt`；无 docs/tests/node_modules/.git；解压 628K；zip 162,739 字节 |
| 7 | `diff -rq staging /tmp/av-zip-check2`；`diff -rq staging/index.html ../../index.html`、`staging/css ../../css`、`staging/src ../../src` | 均无输出、退出码 0（staging = zip = 仓库源码，重建后最终状态） |
| 8 | `shasum -a 256 ashen-vow-h5-mvp.zip` | 重建后最终 `560993ef49199f3d4e14ae76b268f49d18b3efdf7a72eba2ec99103716f02c90` |
| 9 | 在 `staging/` 启动 `python3 -m http.server 8199 --bind 127.0.0.1` 后 `curl index.html` 并用 Python 检查 `src`/`href` 本地引用 | `HTTP 200 bytes=29912`；19 个本地引用全部 200，`bad: []`；随后停止服务器 |
| 10 | `ls release/taptap-mvp/screenshots` 与 `release/README.md` 清单比对；`file *.png` | 18 个文件与 README 清单 `diff` 完全一致（`SHOTS_MATCH`）；均为有效 PNG（桌面 1280×720、844@2x 1688×780、667@2x 1334×750、竖屏 780×1688） |
| 11 | Python 读取 `qa-e2e-results.json` / `qa-perf-mobile-results.json` / `qa-playthrough-result.json` / `qa-ad-policy-results.json` | e2e 28/0、396/0、122136ms；perf 11/0、224/0、64625ms，boot 94/95/96/93，4 个 60fps 场景；playthrough `ok=true`、declined、boot 15、fps 60、4 技能、ads 全 0、errors 空；ad-policy 7/0、37/0 |
| 12 | 读取 `tests/qa/lead-adflows-final.log`、`lead-pt-desktop-final.log`、`lead-pt-mobile-final.log`、`lead-unit-final.log`、`lead-sim-final.log`、`qa-e2e-postfix.log`、`qa-e2e-final.log` | adflows `pass=78 fail=0`（28/15/11+10+9/5）；pt 桌面/移动均 `ok=true`、boot 13/15、fps 60、4 技能、ads 全 0；unit 183/183；sim `victory=true`、55.3、deaths 0、boss dead phase 2；postfix/final 均 `28/28 tests、396/396 checks` |
| 13 | 静态 grep：`fetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon`；外链 `<script>/<link>/<img>`；`css url(/@import/@font-face`；`real SDK/收益` 宣称；`实物/现金/红包/抽奖/兑换`；`购买/付费/内购/支付`；`autofocus/focus/autoplay`；`progression.js` 中 `ads/consent` | 网络/外链/购买/抽奖/自动播放均无匹配；`progression.js` 无 `ads`/`consent` 读取（exit 1）；仅命中否定性说明与 `xmlns` 命名空间；广告按钮文案 `观看广告复活`/`观看广告 · 守护余火`；AdPolicy 限制见 `ads.js:834–838,863,880–886` |
| 14 | `grep`/`sed` 读取 `docs/06`、`README.md`、`docs/07`、`release/README.md`、`docs/qa-bug-list.md`、`docs/bot-reports/07-qa.md`、`docs/bot-execution-log.md`、`src/config.js`、`src/core/ads.js`、`src/core/progression.js`、`src/ui/ui.js`、`src/main.js`、`src/core/storage.js`、`index.html` | 交付顺序/标题、关键数值、合规声明、上线前门禁、BUG 状态与证据行号（见本报告 §2–§6） |
| 15 | `stat -f '%Sm %N' src/ui/ui.js tests/qa/qa-e2e-results.json tests/qa/qa-e2e-postfix.log` 与 JSON `startedAt` | `ui.js` 修复 23:28:06；E2E 开始 23:28:57；postfix 日志 28/28、396/396 且指向 `qa-e2e-results.json` |
| 16 | 复核期间检测到非本 Bot 并发更新后，对最终状态复验：`shasum -c`、`unzip -t`、解压 `/tmp/av-zip-check2`、`diff -rq`、`node --test`、`node tests/qa/sim-playthrough.js`、`grep` 文档行 | 最终 zip `560993ef…2c90` 校验 OK；staging=zip=仓库源码；`release/README.md:3,16` 与 `README.md:142` 已同步 23:36 构建时间/新 SHA；单测 183/183、sim 结果同上；文档 INT-01～06 修复/同步内容均已核到 |
| 17 | `stat` 与 Python 遍历 `games/ashen-vow/` 的 mtime 审计 | 复核期间（23:36:42–23:37:21，多次）非本 Bot 并发更新：`README.md`、`docs/05`、`docs/06`、`docs/qa-bug-list.md`、`docs/bot-reports/07-qa.md`、`src/main.js`（仅注释）、`release/taptap-mvp/staging/src/main.js`、zip、zip.sha256、`release/README.md`；本 Bot 自身仅写 `docs/bot-reports/08-integration.md` |

### 8.1 文件改动范围自查

- 本 Bot 仅新建了 `games/ashen-vow/docs/bot-reports/08-integration.md` 一个文件；**未修改**任何源码、测试、其他文档、发布包，未删除仓库内任何文件，未安装 npm 依赖。
- **并发更新说明（如实记录）**：复核期间工作区出现**非本 Bot 写入**的并发更新（mtime `2026-12-20 23:36:42–23:37:21`，多次）：`README.md`、`docs/05-mvp-implementation.md`、`docs/06-acceptance-report.md`、`docs/qa-bug-list.md`、`docs/bot-reports/07-qa.md`、`src/main.js`（仅文件头注释，`diff -rq staging/src src` 为 0 且 zip 已重建）、`release/taptap-mvp/staging/src/main.js`、`release/taptap-mvp/ashen-vow-h5-mvp.zip`、`ashen-vow-h5-mvp.zip.sha256`、`release/README.md`。从内容看，这些更新对应本报告 §6 的 INT-01～05 文档修订及随之的注释/发布包同步（构建时间 23:36、SHA 更新为 `560993…`；发布包/SHA 同步对应 INT-06）。本 Bot 未执行这些写入；已对最终状态重新跑快速命令并复核通过。
- 仓库根 `git status --short ashen-vow` 实际观察：
  ```text
  $ git rev-parse --is-inside-work-tree
  true
  $ git status --short ashen-vow
  ?? games/ashen-vow/
  $ git status --short
  ?? .orca/
  ?? ASHEN_VOW.md
  ?? games/ashen-vow/
  ```
  `games/ashen-vow/` 整体为**未跟踪目录**，因此 `git status --short ashen-vow` 只能显示 `?? games/ashen-vow/`，无法在 git 层面单列本次新增文件；本 Bot 的实际写入范围仅为 `games/ashen-vow/docs/bot-reports/08-integration.md`（写入前该目录无 08 文件，写入前 `ls docs/bot-reports` 为 01–07）。

---

## 9. 主控处理记录/复核更新

- **主控通知**：2026-12-20 23:38 CST，消息 `msg_05782dc4419f`——INT-01～05 已按本 Bot 首轮复核意见处理；因 `src/main.js` 注释改动，主控重建 `release/taptap-mvp/ashen-vow-h5-mvp.zip` 并更新 SHA-256 为 `560993ef…2c90`（构建时间 23:36），`ashen-vow-h5-mvp.zip.sha256`、`release/README.md`、`README.md` 已同步；要求只读复核 `shasum -c`、`unzip -t`、`diff -rq`、grep INT 项并更新本报告。
- **主控实际变更（本 Bot 复核）**：
  - `docs/06-acceptance-report.md`：第 62 行改为“`src/` 下 18 个 JS”；第 6/25 行 §10→§7、第 88 行 §9→§6、第 14 行 §3.3→§3.2；第 294 行登记本报告结论与主控处理记录。
  - `README.md:90`、`docs/05-mvp-implementation.md:24`、`src/main.js:2`：`window.AshenVow` 表述改为“QA/调试句柄（可读写，非安全边界；上线前移除/隐藏）”。
  - `docs/qa-bug-list.md`、`docs/bot-reports/07-qa.md`：补充“主控已复跑整份 E2E 28/28、396/396（`qa-e2e-postfix.log`）；QA 未重跑整套”。
  - `README.md:68`、`docs/05-mvp-implementation.md:281`：sim 耗时改为“约 0.1 秒内，本机实测约 0.06s”。
  - 发布包重建（zip/`.sha256` mtime 23:36:49；`release/README.md`、`README.md` 23:37:02；`docs/06` 23:37:21）：zip 162,739 字节；SHA-256 `560993ef49199f3d4e14ae76b268f49d18b3efdf7a72eba2ec99103716f02c90`。
- **本 Bot 最终只读复核结果（2026-12-20 23:38 CST）**：
  - `shasum -a 256 -c ashen-vow-h5-mvp.zip.sha256` → `OK`；zip 实际 SHA-256 `560993ef…2c90`，与 `.sha256`、`release/README.md:16`、`README.md:142` 一致。
  - `unzip -t ashen-vow-h5-mvp.zip` → `No errors detected in compressed data`；解压到 `/tmp/av-zip-check3` 的根为 `README.txt`、`css/`、`index.html`、`src/`。
  - `diff -rq staging/src ../../src`、`staging/index.html ../../index.html`、`staging/css ../../css` 均无输出（退出码 0）；`diff -rq staging /tmp/av-zip-check3` 无输出（退出码 0）→ staging = zip = 仓库源码。
  - `docs/06`、`README.md`、`docs/05`、QA 文档、`src/main.js` 的 INT-01～05 修复内容已逐项核到（行号见 §6.2）；INT-06 的并发重建同步已关闭。
- **报告状态更新**：§6.2 中 INT-01～INT-06 全部“已修复并关闭”；§6.3 当前未关闭的文档/发布包问题为 0；`docs/06` 的测试结论未被改动（本 Bot 复跑单测 183/183、sim 结果一致）。
- **结论维持**：**可进入真机/SDK 接入与上线准备阶段（不得带 Mock 上线）**；本阶段阻塞项 0；上线硬门禁仍见 §7.2。

---

> 复核签署：集成 Bot（08）· `bitto/deepseek-v4.1-flash` · 只读复核
> 结论：**可进入真机/SDK 接入与上线准备阶段（不得带 Mock 上线）**；上线硬门禁见 §7.2。
