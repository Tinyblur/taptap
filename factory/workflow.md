# 工厂协作流程（持久 Bot 复用版）

> 配套阅读：根 `FACTORY.md`、`factory/bots.md`、`factory/projects.md`、`factory/release-gate.md`、`factory/handoff-template.md`。

## 1. 一次任务怎么走

0. **同步 Bot 记忆（每次任务开始必做）**：在仓库根运行 `python3 factory/bot-memory-sync.py auto --pull`。它会根据上次同步基线与 `factory/bot-memory/` 自动判断 `in sync` / `import` / `export+push`；遇到 `conflict`（exit 2）不得覆盖，报告 owner/lead 决定。详见 `AGENTS.md`、`factory/bot-memory/README.md`。
1. **定位项目**：读 `factory/projects.md`，确认目标项目目录（`games/<project>/`）与现有状态/负责人；绝不默认仓库根就是某个游戏。
2. **写任务卡**：按 `factory/handoff-template.md` 写明目标、输入、输出、允许修改文件、接口依赖、验收标准、时间盒；涉及发布/外部写入必须注明 owner 授权与真实回执要求。
3. **选持久 Bot 派工**：按角色发给 `bot:<角色名>`（`orca orchestration send --to bot:H5游戏研发 --type handoff ...`）。不要为常规任务新建一次性 worker；不要群发交接。
4. **Bot 开工前**：读 `FACTORY.md`、`factory/projects.md`、`factory/workflow.md`、目标项目 README/docs，以及自己 MEMORY 最新条目（其中记录了 2026-12-21 仓库迁移）。
5. **执行与提交**：只改任务卡允许的文件；完成即 commit（message 以角色/类型开头）并 push；推送前同步远端，推送后以 `git ls-remote` 或回读核实；不要把未提交/未推送说成已完成。**项目验收通过后直接 push 到 `origin/main`**（无需额外请示 owner）；推送前必须运行 `python3 factory/check-secrets.py --staged`（全仓 `python3 factory/check-secrets.py --all`），确认变更文件不含密钥/token/账号凭据/`.env`/私钥等敏感内容（公司电脑安全红线）。
6. **交接/回复**：用 `--type handoff` 给下游角色，说明做了什么、看哪个文件/提交、下一步；用 `--type question` 提问；结论/证据落项目 docs 或 `factory/`。
7. **验收**：QA/发起人按验证标准复跑；真实 bug 记录并回归，非阻塞观察项如实保留。发布类任务按 `factory/release-gate.md` 与平台回执验收。

## 2. 并发与仓库写入约定

- 同一时间只保留 **1 个研发 worker** 写代码（必要时最多 1 个其他 Bot 做只读/文档短任务）；公司 bitto 网关有并发/配额限制，遇 429 先退避，不重复并发补发。
- 多 Bot 可能在不同 worktree/分支或同一 main 上工作：写前读最新、提交前 `git fetch`/rebase、推送后 `git ls-remote` 核实；若推送被拒，先整合最新 main 再推，不 force push。
- 不要覆盖另一个 Bot 正在改的文件；任务卡按文件所有权切分。共享文件（`factory/`、根 README/FACTORY、`.gitignore`）只由 lead 或被明确授权的任务修改。
- 报告/日志/截图/回执放项目 `docs/` 或 `tests/qa/` 对应目录；旧《消消星球》的运营/法务冻结文件不因新项目任务改动。
- **安全红线**：严禁把密钥、token、账号凭据、`.env`、私钥、`credentials.json`、带密钥的配置/日志提交或推送到 git；推送前检查 `git status`/`git diff --cached` 并用 `factory/check-secrets.py` 扫描（只输出文件名/行号，不输出敏感值）；发现误提交立即停止、移除并轮换凭据。

## 3. Bot 记忆与角色维护

- 每个 Bot 的持久身份在 `~/.orca/bots/<home>/{SOUL.md,MEMORY.md}`；SOUL 定义角色与当前工厂使命，MEMORY 按“最新在前”记录事实与决策。备份在 `factory/archive/bots-<date>/`。
- 注意：Bot 记忆保存在当前电脑本机，**不会随 git 仓库自动同步到另一台 Mac**；已提供 `factory/bot-memory-sync.py` + `factory/bot-memory/` 快照方案（见 `AGENTS.md`、`factory/bot-memory/README.md`）：**每次任务开始运行 `python3 factory/bot-memory-sync.py auto --pull`** 自动判断方向（in sync / import / export+push / conflict）；离开当前电脑前也可显式 `export --push`，到另一台电脑 `git pull` 后 `import`；脚本内置密钥扫描、覆盖前自动备份、冲突保护。
- 开始新项目时，不重写旧记忆；在 MEMORY 顶部追加一行（日期、项目、关键路径/决策/来源）。需要作废旧事实时用 `orca bot memory forget`。
- 角色使命已统一扩展为服务整个工厂；如某角色需要新的长期专长（如战斗/数值/投放），由 owner 同意后用 `orca bot create --offer` 新建持久 Bot，并在 `factory/bots.md` 登记。不要重复创建已有角色。
- 所有 Bot 默认模型保持一致（当前 **`bitto/deepseek-v4.1-flash-local`**，2026-12-21 按 owner 指示统一设置）；owner 改模型时同步 `factory/bots.md`。

## 4. 一次性 worker 的边界

- 仅在启动期大规模并行研究、互不依赖的只读分析等例外场景，才可临时用 `orca orchestration worker-start` 一次性 worker；规格与回执归档到 `factory/history/<project>-<version>/`，并注明“历史一次性 worker，不是常设角色”。
- 《余火誓约》v1 的 01–08 一次性工作（含 02 战斗程序、08 集成复核）就是这种启动期例外，已归档在 `factory/history/ashen-vow-v1/`；后续版本的正常迭代改用 7 个持久 Bot（例如研发 = H5游戏研发，测试 = QA测试工程师，商店/发布 = 资深游戏运营，合规 = 法务合规专员）。

## 5. 发布/对外动作

- TapTap 后台与 `taptap-cli` 的写操作（新建应用、保存资料、上传包、绑定槽位、提交审核/上线、社区发帖/改帖）必须有 owner 的明确授权；先 dry-run/读回，再执行，记录平台回执、截图、时间、操作者。
- 一次发布流程的最小证据：商店包（sha256/大小/unzip 校验）、上传后的 package/version 回执、资料/素材保存回读、资质与预检状态、提审/审核/上线状态；不要将“待审/审核中”写成“已通过/已上线”。
- 具体红线（Mock 广告不得进商店包、无实物/现金红包、广告不卖永久数值等）见 `factory/release-gate.md` 与根 `FACTORY.md` §5–§6。
