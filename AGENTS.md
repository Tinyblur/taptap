# taptap 项目级 Agent 指引（每次会话 / 任务开始先做）

> 本文件是项目级持久指引；根 `FACTORY.md`、`factory/workflow.md`、`factory/bots.md`、`factory/projects.md` 仍为协作规则与项目登记。

## 0. 开始任何任务前：自动判断并同步 Bot 记忆（必做）

```bash
cd <本项目仓库根目录>
python3 factory/bot-memory-sync.py auto --pull
```

- `auto` 会自动比较本机 `~/.orca/bots/`、仓库快照 `factory/bot-memory/` 与该机上次同步基线，自动决定：`in sync` / `import`（仓库较新，导入本机并先备份）/ `export+commit+push`（本机较新，导出并推送）/ `conflict`（两边都改，拒绝覆盖）。
- 若退出码 2（conflict）：**不要覆盖任何一边**，把冲突文件列表报告 owner/lead，由 owner 决定以哪边为准（显式 `import --force` 或 `export --force --push`）。
- 不要手工直接覆盖 `~/.orca/bots/` 或 `factory/bot-memory/`；统一走该脚本（内置密钥扫描、覆盖前备份、方向判断、冲突保护）。
- 说明与 Bot home 对照见 `factory/bot-memory/README.md`。首次在家里的 Mac 使用前，先确认 Orca 里已创建同名 7 个 Bot。

## 1. 必读

- `FACTORY.md`（协作章程）
- `factory/projects.md`（项目目录/状态）
- `factory/workflow.md`（派工/交接/提交/验收流程）
- 目标项目 `games/<project>/README.md` 与 `docs/` 最新文档；自己的 Bot 记忆以 `~/.orca/bots/<home>/MEMORY.md` 最新在前为准。

## 2. 铁律（长期有效）

- **奖励只允许游戏内虚拟奖励**（如成就达成给限定特效/限定皮肤/称号等）；**永远不做实物奖励/现金红包/实物抽奖/网赚策略**；游戏产品经理与资深游戏运营不得私自制定实物奖励策略，任何例外须 owner 明确批准并经法务审查。
- 广告只做用户主动点击的激励视频；不自动播放、不强制、不阻断核心流程；不卖永久技能/数值；不承诺固定广告时长（如「10 秒」）；无广告可完整游玩。
- 不做实物/现金/抽奖/网赚；旧已发布/冻结活动不擅自改稿。
- 模型统一：7 个持久 Bot 默认 `bitto/deepseek-v4.1-flash-local`（`orca bot set` 维护，详见 `factory/bots.md`）。

## 3. Git 与安全红线（公司电脑）

- 提交/推送前检查 `git status` / `git diff --cached`，**严禁提交密钥、Token、账号凭据、`.env`、私钥、`credentials.json`、带密钥/签名的配置或日志**；推送前运行 `python3 factory/check-secrets.py --staged`（全仓 `--all`）。
- 项目**验收完成后直接 push 到 `origin/main`**，无需再额外请示 owner；但 TapTap 上传包体/保存商店资料/提审/上线/发社区帖仍需 owner 明确授权。
- 不 `git push --force`；推送后以 `git ls-remote` 或回读确认。

## 4. 记忆跨 Mac 同步（简表）

- 离开当前电脑前：`python3 factory/bot-memory-sync.py export --push`（或下次开工直接跑 `auto --pull`，若本机较新会自动导出+推送）。
- 到另一台电脑后：`git pull origin main` 后运行 `python3 factory/bot-memory-sync.py auto --pull`（或在项目里直接运行 `auto --pull` 它会先尝试 `git pull --ff-only`）。
