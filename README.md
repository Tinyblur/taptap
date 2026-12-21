# 橘星工作室 · TapTap H5 游戏工厂

一个仓库、多个游戏、同一批持久 Bot。这里同时维护《消消星球》和《烬誓》两款 TapTap H5 游戏，并通过 `factory/` 共享 Bot 角色、项目登记、协作流程与发布门禁。

> 厂商：橘星工作室（TapTap developer_id **590839**）
> 仓库：`https://github.com/Tinyblur/taptap`（工作树：`/Users/tinyblur/orca/projects/taptap`）
> 原《消消星球》的线上内容、文档、测试和发布归档均保留；只是整体迁移到 `games/xiaoxiaoxingqiu/`。旧任务/回执归档见 `factory/history/`。

## 游戏一览

| 游戏 | 目录 | TapTap app | 状态 | 入口 / 文档 |
|---|---|---|---|---|
| 《消消星球》 | `games/xiaoxiaoxingqiu/` | `1182353`（已上线） | 线上版本 V-20261220（v1.1.5 广告版，H5 包体 905035）；T+1 周运营中 | `games/xiaoxiaoxingqiu/README.md`、[`docs/store-page.md`](games/xiaoxiaoxingqiu/docs/store-page.md) |
| 《烬誓》ASHEN VOW（暂定名，待改名） | `games/ashen-vow/` | `1187769`（2026-12-20 创建；**2026-12-21 审核未通过，待整改重提**） | 第一版 H5 MVP 完成；无广告商店版已上传（package 906782）；审核被驳回：图标含无关文字、站内已有同名《烬誓》需改名及素材；资质 4 项已通过。待 owner 确认新名（候选：余火誓约 / 无冠之烬）后整改重提 | `games/ashen-vow/README.md`、[`release/taptap-store/README.md`](games/ashen-vow/release/taptap-store/README.md) |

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
│   └── history/              # 旧 FACTORY.md、烬誓 v1 的一次性 worker 规格/回执归档
├── games/
│   ├── xiaoxiaoxingqiu/      # 《消消星球》：assets/docs/release/src/tests/README
│   └── ashen-vow/            # 《烬誓》：index.html/css/src/tests/docs/release/README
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

### 《烬誓》ASHEN VOW（横屏像素魂类动作）

```bash
cd games/ashen-vow
python3 -m http.server 8137 --bind 127.0.0.1
# 打开 http://127.0.0.1:8137/index.html（横屏；桌面 1280×720，移动 844×390）
node --test tests/unit/*.test.js  # 183 个 Node 用例
node tests/qa/sim-playthrough.js  # 无头模拟无广告通关
node tests/e2e/playthrough.js 1280 720 0 granted   # 浏览器 Bot 通关（需本机 Chrome）
```

详见 `games/ashen-vow/README.md`。

## 持久 Bot（不是一次性 worker）

原《消消星球》的 7 个 Orca Bot 已全部保留并扩展为**多项目复用**。它们各自有 home（`~/.orca/bots/<home>`）、SOUL、MEMORY 和聊天记录；`orca bot list` 仍能看到原角色。**后续两个游戏及新项目的正常工作一律复用这些 Bot**，按角色通过 `orca orchestration send --to bot:<name>` 派工；不要再为常规开发新建一次性 worker。一次性 worker 仅用于启动期并行研究等例外，历史见 `factory/history/ashen-vow-v1/`。

| Bot | 职责 | 模型 |
|---|---|---|
| 游戏产品经理 | 玩法、数值、版本规划、需求优先级 | bitto / deepseek-v4.1-flash |
| UED交互设计师 | 交互流程、UI 布局与规范、操作反馈 | bitto / deepseek-v4.1-flash |
| 游戏美术 | 程序化视觉资产、图标、启动图、商店素材、配色 | bitto / deepseek-v4.1-flash |
| H5游戏研发 | H5 实现、集成、性能、包体 | bitto / deepseek-v4.1-flash |
| QA测试工程师 | 测试计划、E2E/性能/移动端、bug 跟踪 | bitto / deepseek-v4.1-flash |
| 法务合规专员 | 版权/隐私/未成年人/平台/广告法/合规清单 | bitto / deepseek-v4.1-flash |
| 资深游戏运营 | 商店页、上线节奏、社区/活动、数据复盘 | bitto / deepseek-v4.1-flash |

完整地址、ID、home 与调用方式见 **[`factory/bots.md`](factory/bots.md)**；协作约定见 **[`factory/workflow.md`](factory/workflow.md)**。
> 2026-12-21 已把 7 个 Bot 的 SOUL 使命更新为“服务整个 TapTap H5 游戏工厂（消消星球 + 烬誓 + 后续项目）”，在 MEMORY 顶部记录了迁移，并把默认模型统一设回 `bitto/deepseek-v4.1-flash`；旧 SOUL/MEMORY 备份在 `factory/archive/bots-2026-12-21/`。

## 工厂红线（两个游戏都适用）

1. **不做实物奖品、不做现金红包**；运营/活动奖励仅限游戏内虚拟奖励（皮肤、技能特效、称号、体验/加强等）。任何发钱/发东西/抽奖方案必须先经 owner 审核；已冻结的旧活动不擅自发布或改稿。
2. 广告只做**用户主动点击**的激励视频；不自动播放、不强制观看、不阻断核心流程；不出售永久技能或永久数值；所有技能/成就只走游戏内解锁。
3. **未接入真实 SDK 的 Mock 广告不得进入商店包**；《烬誓》首发商店包采用无广告版本（Mock 仅用于开发验证，见 `games/ashen-vow/release/taptap-store/`）。
4. 对外发布（TapTap 提审/上线/发帖/改商店页）由 owner 授权，按 `factory/release-gate.md` 核对，保存真实回执/截图；不虚构已通过或已上线。
5. 一个研发 worker 同时只做一个任务，不群发 handoff；写入前读最新状态，提交后以 `git ls-remote`/回读核实；不覆盖并行 Bot 的改动。
6. 不泄露密钥/token/账号凭据；`taptap-cli` 的权限仅用于授权范围内的操作。

## 当前进行中

- 《烬誓》TapTap 上架：2026-12-21 提交审核后被驳回（app `1187769`，V-20261220 / 1540802）：①图标含无关文字；②站内已有同名游戏《烬誓》，需修改游戏标题及相关素材。资质 4 项已全部通过。当前待 owner 确认新名称（候选：余火誓约 / 无冠之烬）后，修改标题/简介/图标/宣传图/游戏内 LOGO/视频等，重建 H5 包并重新提交；详见 `games/ashen-vow/release/taptap-store/README.md` §7 与 `receipts/rejection-feedback-and-name-search.md`。
