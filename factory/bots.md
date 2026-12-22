# 持久 Bot 名册（复用，不是一次性 worker）

> 来源：Orca `orca bot list --json` 与 `orca bot chats --bot <name>`（2026-12-21 核对）。
> 7 个 Bot 的角色、SOUL 与 MEMORY 来自 `factory/archive/bots-2026-12-21/`；2026-12-21 在新 Orca 环境中按这些档案重建了 7 个持久 Bot（agent 统一 `dsh`，模型统一 `bitto/deepseek-v4.1-flash-local`）。
> 2026-12-21 更新：SOUL 使命已改为多项目工厂角色；MEMORY 顶部追加了仓库迁移说明；默认模型已通过 `orca bot set --bot <name> --model bitto/deepseek-v4.1-flash` 设回统一值；旧文件备份在 `factory/archive/bots-2026-12-21/`。
> 2026-12-21（owner 指示）：7 个持久 Bot 的默认模型已全部改为 **`bitto/deepseek-v4.1-flash-local`**（逐个执行 `orca bot set --bot <name> --model bitto/deepseek-v4.1-flash-local`，返回 `launch.model` 已核对；后续新聊天/自动化统一使用该模型）。
> 后续（owner 指示）：仅 **H5游戏研发** 与 **QA测试工程师** 两个 Bot 切换为 **`bitto/deepseek-v4.1-flash`**，其余 5 个 Bot 保持 `bitto/deepseek-v4.1-flash-local`。

## 1. 名册

| 角色（Orca name / 派工地址） | Bot ID | home 目录 (`~/.orca/bots/`) | Orca 工作区 folder id | 默认模型 |
|---|---|---|---|---|
| 游戏产品经理（`bot:游戏产品经理`） | `c444239f-b3e1-4ace-9efe-1dc8b1db67f3` | `bot` | `folder:84377542-149b-4521-ada2-a790c02695b5` | bitto/deepseek-v4.1-flash-local |
| UED交互设计师（`bot:UED交互设计师`） | `20e4ffba-10a9-453c-ab21-94a66d18e0bc` | `ued` | `folder:451093e5-8fef-4d9e-9beb-37e381898206` | bitto/deepseek-v4.1-flash-local |
| 游戏美术（`bot:游戏美术`） | `e4218fea-7d4d-4bcf-bceb-8efa36a0774d` | `bot-2` | `folder:5242e4bf-125e-42d3-ac48-e669c634b793` | bitto/deepseek-v4.1-flash-local |
| H5游戏研发（`bot:H5游戏研发`） | `8cf2528d-7b1e-42a3-9927-ac7f0450a73f` | `h5` | `folder:3fbf2739-97f8-4e97-adb3-e0fd59cb213a` | bitto/deepseek-v4.1-flash |
| QA测试工程师（`bot:QA测试工程师`） | `1cda5609-3ce5-4bbc-b513-37bfc275d130` | `qa` | `folder:de1d6c78-7f00-4fc3-9826-86bfe43bbd79` | bitto/deepseek-v4.1-flash |
| 法务合规专员（`bot:法务合规专员`） | `845ba420-43e4-419e-b8b1-69b27918abaf` | `bot-3` | `folder:b6bf484b-f421-43f9-a951-3f8c740d70e4` | bitto/deepseek-v4.1-flash-local |
| 资深游戏运营（`bot:资深游戏运营`） | `964e5476-964a-4820-83d7-6edc4d7c7587` | `bot-4` | `folder:7a7024a8-b32c-42ad-b19d-96bde0333e6e` | bitto/deepseek-v4.1-flash-local |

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
- 默认模型：H5游戏研发、QA测试工程师为 **`bitto/deepseek-v4.1-flash`**，其余 5 个 Bot 为 **`bitto/deepseek-v4.1-flash-local`**（均通过 `orca bot set` 核对 `launch.model`）。如需要改模型，由 owner 决定并同步更新本表。
- 2026-12-21 owner 铁律已写入 7 个 Bot 本机 `MEMORY.md`：**永远不做实物奖励/现金红包，仅允许游戏内虚拟奖励（成就限定特效/限定皮肤/称号等）；产品经理与资深游戏运营不得私自制定实物奖励运营策略**；同时记录 git 安全红线（公司电脑严禁提交密钥/凭据）与验收后直接 push `origin/main`。
- Bot 的 `SOUL.md`/`MEMORY.md` 位于本机 `~/.orca/bots/<home>/`，**不在 git 仓库内、不会自动同步到另一台 Mac**；已写入项目级指引 `AGENTS.md`：**每次会话/任务开始先运行 `python3 factory/bot-memory-sync.py auto --pull`**，脚本自动判断方向并同步（in sync / import / export+push / conflict；冲突不覆盖），详见 `factory/bot-memory/README.md`。
