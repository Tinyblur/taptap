# 持久 Bot 名册（复用，不是一次性 worker）

> 来源：Orca `orca bot list --json` 与 `orca bot chats --bot <name>`（2026-12-21 核对）。
> 7 个 Bot 在本次重组前已存在（原为《消消星球》创建），保留各自的 home、SOUL、MEMORY、历史聊天；现在同时服务《消消星球》《余火誓约》及后续项目。
> 2026-12-21 更新：SOUL 使命已改为多项目工厂角色；MEMORY 顶部追加了仓库迁移说明；默认模型已通过 `orca bot set --bot <name> --model bitto/deepseek-v4.1-flash` 设回统一值；旧文件备份在 `factory/archive/bots-2026-12-21/`。

## 1. 名册

| 角色（Orca name / 派工地址） | Bot ID | home 目录 (`~/.orca/bots/`) | Orca 工作区 folder id | 默认模型 |
|---|---|---|---|---|
| 游戏产品经理（`bot:游戏产品经理`） | `643e5141-b685-45b2-8f0f-a34a06ec93c9` | `bot-2` | `folder:ff0d8b2a-8976-4ce1-b527-dabec82eb715` | bitto/deepseek-v4.1-flash |
| UED交互设计师（`bot:UED交互设计师`） | `76bf2e02-9e35-4bdd-b93f-cecc8d940350` | `ued` | `folder:a2832cf7-c957-409a-89a7-2aaf4fda4000` | bitto/deepseek-v4.1-flash |
| 游戏美术（`bot:游戏美术`） | `7f72911e-869e-4da8-bd53-dbee38322ee8` | `bot-3` | `folder:b7104191-7aa9-4079-aa98-1068e2163559` | bitto/deepseek-v4.1-flash |
| H5游戏研发（`bot:H5游戏研发`） | `d5042d4c-781f-461e-8116-1a59342dcde8` | `h5` | `folder:03d85369-f32e-4a74-9eb8-eff32d9530a4` | bitto/deepseek-v4.1-flash |
| QA测试工程师（`bot:QA测试工程师`） | `56bb9533-75d6-484f-b749-e4b981fb2d11` | `qa` | `folder:405232a5-45cd-4312-9be8-05638e7fbe77` | bitto/deepseek-v4.1-flash |
| 法务合规专员（`bot:法务合规专员`） | `2e69163b-e37e-49a0-ac32-327cf9e7dda1` | `bot-4` | `folder:1960005c-f88e-4d7f-b9ee-3b7704f62a52` | bitto/deepseek-v4.1-flash |
| 资深游戏运营（`bot:资深游戏运营`） | `b405fd8b-5d5c-48ed-bad0-64e375ab6996` | `bot` | `folder:839682b0-e64b-42eb-94f8-74723fff1db4` | bitto/deepseek-v4.1-flash |

说明：Orca 内部用 home 目录名（`bot`、`bot-2` 等）保存每个 Bot 的 `SOUL.md`/`MEMORY.md`/`bot.json`；对外的 `orca bot list` 名称是中文角色名。不要按 home 目录名派工。

## 2. 如何复用一个 Bot

```bash
# 查看名册与在跑会话（只读）
orca bot list --json
orca bot chats --bot H5游戏研发 --json

# 向某个持久 Bot 交接任务（推荐用任务模板；不要群发）
orca orchestration send --to bot:H5游戏研发 --type handoff \
  --subject '【余火誓约】商店版无广告改造' \
  --body '<按 factory/handoff-template.md 写清项目/文件范围/验收标准/时间盒>'
```

- 需要对方回答的用 `--type question`；交接/派工用 `--type handoff`；单向状态同步可省略类型。
- 同一个 Bot 同时只派一个会写代码的任务；研发类同时只保留 1 个进行中（见 `factory/workflow.md` 并发约定）。
- 派工前先看 `factory/projects.md` 确认项目路径与当前状态；派工内容必须带目标目录 `games/<project>/`，不要依赖旧记忆中“仓库根”的路径。
- 每个 Bot 的 MEMORY 最新一条（2026-12-21）写明迁移；历史条目保留原《消消星球》档案，不要删除。
- 若某个 Bot 的聊天历史太长/被清理，它的角色由 `SOUL.md` 与 `MEMORY.md` 持续保留；可以新开 chat 继续用同一个 Bot。

## 3. 使用边界

- 每个 Bot 的 `SOUL.md` 以 “## Never: Change anything ... until my owner says I can. I start by reading and reporting only.” 结尾；持续有效。对外发帖、发布、改线上资料、资金/奖品相关动作必须由 owner 明确授权。
- 7 个 Bot 已覆盖产品/UED/美术/研发/QA/法务/运营的完整链路；《余火誓约》v1 的“战斗程序/集成复核”等一次性 worker 只作为启动期历史，不构成常设角色。未来如需独立的“数值/战斗策划”或“发行/投放”长期角色，按 `orca bot create --offer` 由 owner 接受后新增，而不是每次临时开 worker。
- 所有 7 个 Bot 默认模型统一 `bitto/deepseek-v4.1-flash`（2026-12-21 重新设置并核对成功）。如需要改模型，由 owner 决定并同步更新本表。
