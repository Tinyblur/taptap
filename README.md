# 橘星工作室 · TapTap H5 游戏工厂

一个仓库、多个游戏、同一批持久 Bot。这里同时维护《消消星球》和《余火誓约》两款 TapTap H5 游戏，并通过 `factory/` 共享 Bot 角色、项目登记、协作流程与发布门禁。

> 厂商：橘星工作室（TapTap developer_id **590839**）
> 仓库：`https://github.com/Tinyblur/taptap`（工作树：`/Users/tinyblur/orca/projects/taptap`）
> 原《消消星球》的线上内容、文档、测试和发布归档均保留；只是整体迁移到 `games/xiaoxiaoxingqiu/`。旧任务/回执归档见 `factory/history/`。

## 游戏一览

| 游戏 | 目录 | TapTap app | 状态 | 入口 / 文档 |
|---|---|---|---|---|
| 《消消星球》 | `games/xiaoxiaoxingqiu/` | `1182353`（已上线） | 线上版本 V-20261220（v1.1.5 广告版，H5 包体 905035）；T+1 周运营中 | `games/xiaoxiaoxingqiu/README.md`、[`docs/store-page.md`](games/xiaoxiaoxingqiu/docs/store-page.md) |
| 《余火誓约》EMBER VOW（项目代号 ashen-vow） | `games/ashen-vow/` | `1187769`（2026-12-20 创建；**2026-12-21 审核驳回→已改名/换图标/新 H5 包并重新提交，审核中**） | 已提审无广告包 package **908896** / version 1540802 审核中；**v1.1「爽快觉醒版」本地候选包已完成（未上传/未提审）**：手游虚拟摇杆+6 战技键位、6 主动技能/10 成就、难度下调+5 项爽感机制、技能/攻击特效强化、真实 TapTap 宿主激励视频（复活/余火重燃/守护余火/祭坛祝祷）与三档测试；候选包 `release/taptap-v1.1/`（SHA-256 e2b17244…，无 Mock/无后门），旧归档 `release/taptap-store/` 保持原样 | `games/ashen-vow/README.md`、[`docs/v1.1/00-lead-plan.md`](games/ashen-vow/docs/v1.1/00-lead-plan.md)、[`release/taptap-v1.1/README.md`](games/ashen-vow/release/taptap-v1.1/README.md)、[`release/taptap-store/README.md`](games/ashen-vow/release/taptap-store/README.md) |

> 最新 TapTap 状态以开发者后台与 `taptap-cli app +list --dev-id 590839` 为准；本表在发布/审核状态变化后更新。
> 厂商账号目前为「橘星工作室」；旧《消消星球》的运营冻结、活动与广告规则继续按 `games/xiaoxiaoxingqiu/docs/ops/` 执行，不要因重组改动已发布内容。

## 仓库结构

```
.
├── README.md                 # 工厂总览（本文件）
├── FACTORY.md                # 工厂协作总章程（Bot/流程/门禁入口）
├── factory/
│   ├── README.md             # 工厂目录说明
│   ├── bots.md               # 7 个持久 Bot：ID、home、职责、地址、模型
│   ├── projects.md           # 项目登记表（TapTap app、状态、入口、负责人）
│   ├── workflow.md           # 派工/交接/提交/发布流程与并发约定
│   ├── release-gate.md       # 通用上架门禁清单（含 H5/隐私/广告/虚拟奖励红线）
│   ├── handoff-template.md   # 任务卡/交接模板
│   ├── archive/              # Bot SOUL/MEMORY 备份等
│   └── history/              # 旧 FACTORY.md、余火誓约 v1 的一次性 worker 规格/回执归档
├── games/
│   ├── xiaoxiaoxingqiu/      # 《消消星球》：assets/docs/release/src/tests/README
│   └── ashen-vow/            # 《余火誓约》：index.html/css/src/tests/docs/release/README
└── .gitignore
```

## 快速开始

### 《消消星球》（竖屏休闲消除）

```bash
cd games/xiaoxiaoxingqiu
python3 -m http.server 8000 --bind 127.0.0.1
# 打开 http://127.0.0.1:8000/src/
node tests/run.js                 # 单元测试（Node）
node tests/e2e/run-e2e.js         # 无头 Chrome E2E（需本机 Chrome + python3）
```

详见 `games/xiaoxiaoxingqiu/README.md`。

### 《余火誓约》EMBER VOW（横屏像素魂类动作）

```bash
cd games/ashen-vow
python3 -m http.server 8137 --bind 127.0.0.1
# 打开 http://127.0.0.1:8137/index.html（横屏；桌面 1280×720，移动 844×390）
node --test tests/unit/*.test.js  # 190 个 Node 用例（v1.1）
node tests/qa/sim-playthrough.js  # 无头模拟无广告通关
node tests/e2e/playthrough.js 1280 720 0 granted   # 浏览器 Bot 通关（需本机 Chrome）
node tests/e2e/ad-flows.js all                     # fake window.tap 广告全流程（70 checks）
node tests/e2e/store-v11-smoke.js                  # v1.1 候选包冒烟（27 checks）
```

详见 `games/ashen-vow/README.md`。

## 持久 Bot（不是一次性 worker）

原《消消星球》的 7 个 Orca Bot 已全部保留并扩展为**多项目复用**。它们各自有 home（`~/.orca/bots/<home>`）、SOUL、MEMORY 和聊天记录；`orca bot list` 仍能看到原角色。**后续两个游戏及新项目的正常工作一律复用这些 Bot**，按角色通过 `orca orchestration send --to bot:<name>` 派工；不要再为常规开发新建一次性 worker。一次性 worker 仅用于启动期并行研究等例外，历史见 `factory/history/ashen-vow-v1/`。

| Bot | 职责 | 模型 |
|---|---|---|
| 游戏产品经理 | 玩法、数值、版本规划、需求优先级 | bitto / deepseek-v4.1-flash-local |
| UED交互设计师 | 交互流程、UI 布局与规范、操作反馈 | bitto / deepseek-v4.1-flash-local |
| 游戏美术 | 程序化视觉资产、图标、启动图、商店素材、配色 | bitto / deepseek-v4.1-flash-local |
| H5游戏研发 | H5 实现、集成、性能、包体 | bitto / deepseek-v4.1-flash-local |
| QA测试工程师 | 测试计划、E2E/性能/移动端、bug 跟踪 | bitto / deepseek-v4.1-flash-local |
| 法务合规专员 | 版权/隐私/未成年人/平台/广告法/合规清单 | bitto / deepseek-v4.1-flash-local |
| 资深游戏运营 | 商店页、上线节奏、社区/活动、数据复盘 | bitto / deepseek-v4.1-flash-local |

完整地址、ID、home 与调用方式见 **[`factory/bots.md`](factory/bots.md)**；协作约定见 **[`factory/workflow.md`](factory/workflow.md)**。
> 2026-12-21 已把 7 个 Bot 的 SOUL 使命更新为“服务整个 TapTap H5 游戏工厂（消消星球 + 余火誓约 + 后续项目）”，在 MEMORY 顶部记录了迁移，并把默认模型统一设回 `bitto/deepseek-v4.1-flash`；旧 SOUL/MEMORY 备份在 `factory/archive/bots-2026-12-21/`。
>
> 2026-12-21（owner 指示）：7 个持久 Bot 的默认模型已全部切换为 **`bitto/deepseek-v4.1-flash-local`**（逐个 `orca bot set --bot <name> --model bitto/deepseek-v4.1-flash-local` 并核对返回 `launch.model`），后续新聊天/自动化统一使用该模型。

## 工厂红线（两个游戏都适用）

1. **永久铁律：不做任何实物奖励/现金红包/实物抽奖/网赚策略**；奖励**只允许游戏内虚拟奖励**（成就限定特效、限定皮肤、称号、体验等）。**游戏产品经理与资深游戏运营不得私自制定实物奖励运营策略**；任何例外须 owner 明确批准并经法务审查；已冻结的旧活动不擅自发布或改稿。
2. 广告只做**用户主动点击**的激励视频；不自动播放、不强制观看、不阻断核心流程；不出售永久技能或永久数值；所有技能/成就只走游戏内解锁。
3. **未接入真实 SDK 的 Mock 广告不得进入商店包**；《余火誓约》已提审的 908896 为无广告版本；v1.1 候选包 `games/ashen-vow/release/taptap-v1.1/` 已接入真实 TapTap H5 宿主激励视频（`window.tap`）并物理剔除 Mock/调试句柄，Mock 仅用于开发验证；真实 TapTap 宿主/平台广告开通/真机联调尚未验证，上传/提审需 owner 授权（见 `games/ashen-vow/docs/v1.1/08-compliance-final.md`、`09-ops-final.md`）。
4. 对外发布（TapTap 提审/上线/发帖/改商店页）由 owner 授权，按 `factory/release-gate.md` 核对，保存真实回执/截图；不虚构已通过或已上线。
5. 一个研发 worker 同时只做一个任务，不群发 handoff；写入前读最新状态，提交后以 `git ls-remote`/回读核实；不覆盖并行 Bot 的改动。
6. **Git 安全红线（公司电脑）**：不泄露/不提交密钥、token、账号凭据、`.env`、私钥等；commit/push 前必须检查 staged 内容并运行 `python3 factory/check-secrets.py --staged`（全仓 `--all`）；`taptap-cli` 的权限仅用于授权范围内的操作。
7. **验收完成后直接推送到 `origin/main`**（无需额外请示 owner），但推送前必须完成安全扫描；TapTap 上传/提审/上线/发帖等对外发布仍须 owner 授权。
8. Bot 的 SOUL/MEMORY 存于本机 `~/.orca/bots/<home>/`，**不在 git 仓库内、不会自动同步到另一台 Mac**；**每次会话/任务开始先运行 `python3 factory/bot-memory-sync.py auto --pull`** 自动判断并同步（in sync / import / export+push / conflict；冲突不覆盖），详见根 `AGENTS.md`、`factory/bot-memory/README.md`。

## 当前进行中

- 《余火誓约》TapTap 上架：首次提交（旧名《余火誓约》）被驳回（图标含无关文字；站内已有同名游戏）。已按 owner 决定改名《余火誓约》EMBER VOW，重做无文字图标/新标题宣传图/截图/实机视频，重建无广告 H5 包（package 908896）并替换主包位；资质 4 项全部通过，预检 passed，已于 2026-12-21 重新提交审核（app 1187769，version 1540802，过审后立即上线，审核中）。详情见 `games/ashen-vow/release/taptap-store/README.md`。
- 《余火誓约》v1.1「爽快觉醒版」（owner 反馈：手游摇杆/键位、普攻与技能区分、降难度提爽感、增加技能与特效、接入激励视频广告）：7 个持久 Bot 协作完成规格/实现/QA/合规/运营/UED 走查；内部验收 P0/P1=0（单测 190/190、广告 E2E 70/70、布局 88/88、性能 29/29、候选包 27/27、旧归档未动；UED 走查 P0/P1 已修复并回归）；候选包 `games/ashen-vow/release/taptap-v1.1/`。**未上传 TapTap、未提审**；真机/真实广告填充、app 1187769 广告能力开通、平台隐私声明更新与提审待 owner 授权，清单见 `games/ashen-vow/docs/v1.1/08-compliance-final.md`、`09-ops-final.md`。
