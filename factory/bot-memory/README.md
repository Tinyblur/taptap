# Bot 持久记忆同步（factory/bot-memory）

## 每次跑之前自动判断（项目级记忆）

项目根 `AGENTS.md`、`FACTORY.md`、`factory/workflow.md` 已写入规则：**每次会话/任务开始先运行**

```bash
python3 factory/bot-memory-sync.py auto --pull
```

`auto` 会自动先尝试 `git pull --ff-only`，再比较本机 `~/.orca/bots/`、仓库快照 `factory/bot-memory/` 与该机上次同步基线（`~/.orca/bots/.memory-sync-state.json`）：

- 两边一致 → `AUTO: in sync`，什么都不做；
- 仓库较新 → 自动 `import`（覆盖前备份到 `~/.orca/bot-memory-backup/<时间>/`）；
- 本机较新 → 自动 `export` + 密钥扫描 + commit + `push origin/main`（可用 `--no-push` 只导出）；
- 两边都改同一文件 → 报 `conflict` 并退出码 2，**不会覆盖**，需要人决定以哪边为准（`import --force` 或 `export --force --push`）。

## 为什么需要它

Orca 的 Bot 身份与记忆保存在**当前电脑本机**：

```
~/.orca/bots/<home>/SOUL.md
~/.orca/bots/<home>/MEMORY.md
~/.orca/bots/<home>/memory/*.md
```

这些文件**不在 git 仓库里，也不会随项目自动同步到另一台 Mac**。为了让公司 Mac 和家里 Mac 上的 7 个持久 Bot 保持同一套记忆/铁律，本目录保存一份可入库的快照，由 `factory/bot-memory-sync.py` 负责导出/导入。

## Bot home 对照

| Orca Bot 名称 | home 目录 |
|---|---|
| 游戏产品经理 | `bot` |
| UED交互设计师 | `ued` |
| 游戏美术 | `bot-2` |
| H5游戏研发 | `h5` |
| QA测试工程师 | `qa` |
| 法务合规专员 | `bot-3` |
| 资深游戏运营 | `bot-4` |

只同步 `SOUL.md`、`MEMORY.md`、`memory/**/*.md`；不会动 Orca 管理的 `bot.json`、`AGENTS.md`、`CLAUDE.md`、`skills/` 等文件。

## 换到另一台 Mac 的步骤

1. 先确保家里 Mac 的 Orca 里已创建**同名 7 个 Bot**（Orca 里没有 Bot 时，光复制文件不会自动注册 Bot；home 目录名按上表）。
2. 拉取项目：`git pull origin main`。
3. 先看差异（只读）：
   ```bash
   python3 factory/bot-memory-sync.py status
   python3 factory/bot-memory-sync.py import --dry-run
   ```
4. 把仓库快照导入本机 Bot 记忆（覆盖前会自动备份到 `~/.orca/bot-memory-backup/<时间>/`）：
   ```bash
   python3 factory/bot-memory-sync.py import
   ```
5. 之后在家里 Mac 正常使用 Bot / 派工。

## 两边来回切换的工作流

- **离开当前电脑前**（或完成一轮 Bot 工作后）：
  ```bash
  python3 factory/bot-memory-sync.py export --push
  ```
  导出到 `factory/bot-memory/`，做密钥扫描，提交并推送 `origin/main`。
- **到达另一台电脑后**：
  ```bash
  git pull origin main
  python3 factory/bot-memory-sync.py import
  ```
- 建议**同一时间只在一台电脑改 Bot 记忆**。脚本会记录每台机器上次同步的哈希；如果本地和仓库都发生了改动，会拒绝直接覆盖并提示先 `import` 或 `export --push`（确实要以某一边为准时才用 `--force`）。
- 安全：每次导出/导入前都会做密钥模式扫描，命中会中止且不打印敏感值；仓库提交前还会跑 `python3 factory/check-secrets.py --staged`。**不要**把任何密钥/token/账号凭据写进 Bot 记忆或仓库。

## 备选方案（不依赖仓库）

- **Orca 同一运行环境/配对主机**：让两台 Mac 连接同一个 Orca 服务（如 Orca 的配对/远程 host），Bot 与其记忆只存在一处，天然同步；但要求该机器在线且公司电脑允许远程接入。
- **系统级文件同步**：用 Syncthing/iCloud 等同步 `~/.orca/bots/`；但目录里可能含本地配置，且双机同时写有冲突风险，安全性不如本仓库快照方案，不推荐公司电脑使用。

## 手动应急

如果脚本不可用，可手动把 `~/.orca/bots/<home>/{SOUL.md,MEMORY.md}` 复制到本目录对应 `<home>/` 下（先确认无密钥/凭据），或反向复制到本机 `~/.orca/bots/<home>/`；复制前建议先备份。
