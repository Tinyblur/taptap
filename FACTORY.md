# TapTap H5 游戏工厂 · 协作章程（多项目版）

> 本文件取代原根目录《消消星球》单人项目章程；旧版归档在 `factory/history/xiaoxiaoxingqiu-FACTORY.md`。
> 目标：在同一仓库里持续制作、上线、运营多款 TapTap H5 游戏；**复用同一批持久 Bot**，不把 Bot 当一次性 worker。

## 1. 两个原则

1. **项目隔离**：每款游戏在自己的 `games/<project>/` 里拥有完整的源码、素材、测试、文档、发布归档。任务卡必须写明目标项目与路径；一个任务的修改不得越界到另一个项目（共享的 `factory/` 文档需明确说明时才可改）。
2. **Bot 持久复用**：`游戏产品经理 / UED交互设计师 / 游戏美术 / H5游戏研发 / QA测试工程师 / 法务合规专员 / 资深游戏运营` 是长期角色，不是一次性 worker。它们有各自的 home、SOUL、MEMORY、历史聊天；新项目直接复用同一角色，通过 handoff 传递项目上下文。

## 2. 目录与职责

| 路径 | 内容 |
|---|---|
| `games/xiaoxiaoxingqiu/` | 《消消星球》全部内容（已上线 app 1182353） |
| `games/ashen-vow/` | 《余火誓约》EMBER VOW（曾用名 烬誓；项目代号 ashen-vow）全部内容（TapTap app 1187769，已改名整改并重新提交审核） |
| `factory/` | 跨项目共享：Bot 名册、项目登记、流程、发布门禁、模板、存档 |
| `factory/bots.md` | 7 个 Bot 的 ID/home/职责/地址/模型与调用方式 |
| `factory/projects.md` | 项目登记表：目录、TapTap app、状态、入口、当前负责人 |
| `factory/workflow.md` | 派工、交接、开发、提交、测试、发布、并发约定 |
| `factory/release-gate.md` | 每个版本上线前的通用门禁 |
| `factory/history/` | 旧章程、一次性 worker 规格/回执、Bot 备份等历史档案 |

## 3. 角色分工（持久 Bot）

| 角色 | 核心交付物 |
|---|---|
| 游戏产品经理 | 设计文档、数值/关卡/版本规划、需求优先级；上线前核对实机与文案一致 |
| UED交互设计师 | 交互流程、界面/布局规范、可点击区与移动端适配规范 |
| 游戏美术 | 视觉资产、图标、启动图、截图/宣传素材、配色规范（程序化可复现） |
| H5游戏研发 | H5 实现/集成、性能与移动端适配、构建与商店包、自测与发布归档 |
| QA测试工程师 | 测试计划/报告、E2E/性能/移动端/触屏验证、缺陷清单与回归 |
| 法务合规专员 | 版权、隐私、未成年人保护、TapTap/广告法/平台规则审查与整改清单 |
| 资深游戏运营 | 商店页文案与素材、上线/更新节奏、社区与活动（受 owner 红线约束）、数据复盘 |

- 派工地址：`orca orchestration send --to bot:<角色名>`（例如 `bot:H5游戏研发`）；需要回复用 `--type question`，交接/派工用 `--type handoff`，普通同步可省略。
- 每个角色开始新项目任务前必须读：根 `AGENTS.md`、`FACTORY.md`、`factory/projects.md`、`factory/workflow.md`，以及项目 README/docs 与自己的 MEMORY 最新条目。
- **每次会话/任务开始先同步 Bot 记忆**：在仓库根运行 `python3 factory/bot-memory-sync.py auto --pull`，脚本会自动判断本机 `~/.orca/bots` 与仓库快照 `factory/bot-memory/` 谁更新并自动 import/export+push；若报 conflict（exit 2）不得覆盖，报告 owner/lead 决定。
- 角色记忆按“最新在前”写入 `MEMORY.md`；项目细节写项目 docs，不把新游戏细节混入旧游戏文档。
- 模型统一使用 bitto **`deepseek-v4.1-flash-local`**（model id：`bitto/deepseek-v4.1-flash-local`，2026-12-21 按 owner 指示统一设置）；如果某个 Bot 被切换模型，先在 `orca bot list`/`orca bot chats` 中核实再派工，并在 `factory/bots.md` 记录。
- Bot 记忆存于当前电脑的 `~/.orca/bots/<home>/{SOUL.md,MEMORY.md}`，**不在本 git 仓库内、不会随项目自动同步到另一台 Mac**；跨机使用需按安全方式迁移这些文件（或接入同一 Orca 运行环境），且迁移前必须检查不得包含密钥/凭据。

## 4. 标准链路

```
owner / lead 定目标与验收
   → 游戏产品经理（GDD / 玩法 / 版本范围）
   → UED交互设计师 + 游戏美术（可并行）
   → H5游戏研发（实现 + 自测 + 包体）
   → QA测试工程师（E2E / 性能 / 移动端 / Bug 清单）
   → 法务合规专员（隐私、平台规则、素材/文案审查）
   → 资深游戏运营（商店页与对外文案）+ 发布执行
   → 上线后复盘（资深游戏运营 / QA）
```

- 任务卡使用 `factory/handoff-template.md`；必须写清：目标项目、输入、输出、允许修改的文件范围、接口依赖、验收标准、时间盒。
- 一次只保留一个研发 worker 在写代码；QA/法务/运营可在不同只读或文档范围并行。不要群发交接。
- 每步完成即 commit + push（message 以角色名/类型开头）；推送前先同步远端，推送后以 `git ls-remote` 或回读确认。快速小步提交，避免覆盖他人改动。
- **项目验收完成后直接 push 到 `origin/main`**（无需再额外请示 owner）；但 `TapTap` 上传包体/保存商店资料/提审/上线/发社区帖仍需 owner 明确授权。
- **Git 安全红线（公司电脑）**：任何 commit/push 前必须检查 staged 内容，**严禁提交密钥、Token、账号凭据、`.env`、私钥、`credentials.json`、带密钥/签名的配置文件或日志**；推送前运行 `python3 factory/check-secrets.py --staged`（全仓检查用 `--all`），发现命中必须移除并（如已泄露）轮换，严禁 `git push --force`。
- 发现真实问题由发现者记录，不越界改他的文件；由对应负责人修复并回归。

## 5. 发布与不可逆动作

- 所有对外发布（TapTap 新应用创建、上传包体、保存商店资料、提审、上线、发社区帖、改已发布内容）必须由 owner 明确授权；默认只读检查不写入。
- 发布前逐项走 `factory/release-gate.md`；新游戏商店包不得包含 Mock 广告、本地测试开关或 QA 调试后门。
- `taptap-cli` 仅用当前账号（橘星工作室 developer 590839）授权范围；写操作先 dry-run/读回，再 `--yes`；保留回执/截图/结果文件。
- 重要操作（创建新应用、提审、上线、删除/撤回、资金/奖品相关）在 `factory/projects.md` 与相应项目文档留下记录。不虚构“已提审/已通过/已上线”，按平台真实状态写。

## 6. 内容/运营红线（长期有效）

- **永久铁律：不做任何实物奖励/现金红包/实物抽奖/网赚策略**；奖励**只允许游戏内虚拟奖励**（如成就达成后给限定特效、限定皮肤、称号等）。**游戏产品经理与资深游戏运营不得私自制定实物奖励运营策略**；任何例外须 owner 明确批准并经法务审查。已冻结的旧活动不擅自发布或改稿。
- 不自动播放/强制观看广告；不出售永久技能或永久数值；广告不阻断核心流程；核心玩法可无广告完整游玩。
- 不虚构测试结果、评分、在线人数或收益；对外数字必须有可复核来源。
- 旧《消消星球》已发布的活动、公告、商店页和广告规则按 `games/xiaoxiaoxingqiu/docs/ops/` 的冻结/审批状态执行，不因本次重组而更改。

## 7. 新项目接入清单

1. 在 `factory/projects.md` 登记：项目代号、目录 `games/<project>/`、TapTap app/developer、状态、入口、负责人。
2. 建 `games/<project>/README.md`、`docs/`、`tests/`、`release/`；将该游戏自己的验收/发布/合规记录放在其 `docs/`。
3. 初始工作直接复用现有 7 个 Bot；只有确实缺失的长期角色才向 owner 提议新建持久 Bot（`orca bot create --offer`），不为一次性任务新建 Bot。
4. 更新根 README 的“游戏一览”与 `factory/projects.md`。
