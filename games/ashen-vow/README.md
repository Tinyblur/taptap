# 余火誓约 EMBER VOW（曾用工作名：余火誓约 EMBER VOW）· TapTap H5 像素魂类动作 MVP

> **TapTap 上架记录（2026-12-21）**：商店无广告版 H5 包已上传并提交审核（app 1187769，version/audit 1540802）；首次提交因图标含无关文字、站内已有同名《余火誓约》被驳回。已按 owner 决定改名 **余火誓约 EMBER VOW**，重做无文字纯图形图标、新标题宣传图/截图/实机视频，重建无广告 H5 包（package_id **908896**，旧包 906782 已被替换）并重新提交审核；资质 4 项全部通过，预检 passed。整改详情与回执见 [`release/taptap-store/README.md`](release/taptap-store/README.md)。商店版不包含 Mock 广告/广告 UI；开发版仍保留 Mock 测试广告用于内部验证。


> 「余火将熄，誓约未冷。」
> 2D 像素风横版动作 / 魂类：探索残城 → 遭遇战 → 死亡掉落与成长 → 观看广告复活或回祭坛 → 解锁战技 → 两阶段 Boss → 成就与新周目。纯前端、单机、本地存档、无后端、无构建依赖。

> 本目录是新建的独立项目 `games/ashen-vow/`，与仓库根目录既有的《消消星球》项目互不影响（既有文件未改动）。

## 1. 立即运行

```bash
# 在仓库根目录执行；静态根 = games/ashen-vow/
python3 -m http.server 8137 --bind 127.0.0.1 -d ashen-vow
# 浏览器打开：http://127.0.0.1:8137/index.html
```

- 建议桌面 1280×720；移动端请用开发者工具切到**横屏**（如 844×390、667×375，DPR 2）。
- 也可以直接双击 `games/ashen-vow/index.html` 运行（经典脚本、无 fetch/CORS；个别浏览器在 `file://` 下会限制 localStorage，游戏会自动降级为内存态）。
- 首次进入会出现「隐私与广告说明」：选择「同意并启用激励广告」或「仅游玩（不启用广告）」；**拒绝广告也可完整通关**。
- 部署：把 `games/ashen-vow/` 下的 `index.html`、`css/`、`src/` 原样上传到任意静态托管/CDN 即可（无需 Node/构建）；详细上线前事项见 `docs/07-risks-roadmap.md`。

## 2. 操作

| 动作 | 键盘 | 触屏 / 鼠标按钮 |
|---|---|---|
| 移动 | A / D 或 ← / → | 左下 ◀ ▶ |
| 轻击（三连） | J（或 Z） | 右下「斩」 |
| 重击 | K（或 X） | 右下「重」 |
| 闪避（0.02–0.20s 无敌帧） | 空格 | 右下「闪」 |
| 格挡 / 弹反（按住=格挡，命中瞬间按下=弹反） | L（或 C） | 右下「弹」 |
| 余烬斩 / 影袭 / 归烬·天陨 / 终式·薪火 | Q / E / R / F | 底部中间技能键（未觉醒时显示“未觉醒”） |
| 饮用余火露（3 瓶，每瓶 +40 生命） | H | 「露」 |
| 祭坛 / 碑文互动 | W / ↑ / Enter | 靠近后底部中间「W 交互」 |
| 暂停 / 关闭面板 | Esc / P | 右上「Ⅱ」 |

小技巧：连击 3/5/10 有提示；十连解锁 `R 归烬·天陨`；单场 Boss 战弹反 2 次解锁被动「逆火之躯」；累计弹反 3 次解锁「识破之眼」；Q/E/R/F 释放瞬间均有短暂无敌帧，可用于“顶招”。

## 3. MVP 内容清单

- **三区域横版世界**（灰烬回廊 → 断誓长桥 → 王座前厅，世界宽 1770 低分辨率像素）：3 张余火祭坛、3 处余火碑文、烬骸 ×4、投火侍从 ×2（火弹可弹反反射）、精英灰铠哨兵 ×1（永久击败）、Boss 无冠者·厄瑞波斯（两阶段：100–50% / 50–0%）。
- **战斗**：移动、轻击三连、重击、闪避 + 完美闪避、格挡 / 弹反 / 破防、精力管理、受击硬直、暴击、连击、饮药、余火掉落成堆 / 回收 / 再死亡消散、祭坛休息、淬火强化 Lv.0–5。
- **成长解锁**（全部靠游戏内，不卖钱、不看广告解锁）：
  - 主动技能 4：余烬斩 Q（初始）、影袭 E（击败灰铠哨兵）、归烬·天陨 R（成就「十连余火」）、终式·薪火 F（首次击败 Boss，用于新周目/Boss 再战）。
  - 余火印记 3：余火之心（击败 Boss）、逆火之躯（单场 Boss 战弹反 2 次）、识破之眼（累计弹反 3 次）。
  - 成就 9：初次熄灭 / 余火小憩 / 于无影处 / 十连余火 / 以守为攻 / 断桥守卫 / 无冠者终焉 / 拾烬者 / 炉火纯青。
  - 新周目「再燃余火」：Boss 生命 +20%、敌人伤害 +15%，保留技能/被动/成就/淬火/碑文。
- **打击感（全部量化实现）**：命中顿帧 36–140ms、屏幕震动（trauma² × 14px）、镜头缩放脉冲、受击白闪、暴击数字放大 + `CRIT`、连击提示、金色/青色/紫色/金白刀光与残影、命中/暴击/爆炸/火柱/陨星/冲击环/焦痕粒子、Boss 转场与击杀慢动作、合成音效占位。
- **像素美术**：全部程序化自绘（`src/render/pixel-art.js` + `renderer.js`）：余烬行者、烬骸、投火侍从、灰铠哨兵、无冠者、三主题视差背景、祭坛/碑文/王座/雾门/落火预警；统一暗蓝+余烬金橙+血红/魂青/影紫调色板；无付费或第三方版权素材。
- **碎片化叙事**：三则「余火纪事」碑文，集齐解锁成就「拾烬者」。
- **广告变现（MVP 两个激励视频点位，当前为本地 Mock）**：
  - 死亡结算标题「余火已熄」；按钮「观看广告复活」「观看广告 · 守护余火」（仅携带余火 > 0 显示；辅助可选）「放弃并回祭坛」；出现后 450ms 防误触禁用，无自动播放、无默认聚焦、无倒计时催促。
  - 复活：恢复 50% 最大生命（向上取整）+ 满精力 + 原地 + 1.5s 无敌；Boss 保留当前血量/阶段；已击败小怪不清空，附近存活敌人重置警戒；敌方弹幕/落火清空；技能冷却清零。
  - 频次：每祭坛周期 ≤1（仅“休息”重置）、每场 Boss 战 ≤1、每次旅程 ≤2、两次广告请求间隔 ≥180s（失败/关闭也计入冷却，但**不扣次数、不扣资源、不触发复活/守护**）；冷却与计数持久化。
  - 广告失败/取消：留在死亡结算，提示「广告未完成，可回祭坛继续。」；可正常回祭坛；广告按钮因冷却禁用并显示原因/倒计时。
  - 守护余火：看完后本次携带余火立即全额返还（不产生新余火堆、旧堆保留），回最近祭坛满状态；不占 `revive` 次数。
  - 无广告降级：拒绝同意后不初始化广告服务，广告按钮禁用并说明原因；「放弃并回祭坛」始终可用；核心流程可完整通关并进入新周目。
  - 本地埋点：展示、点击、请求、完成、失败、取消、发奖、复活成功/失败、守护成功、回祭坛、死亡、连击、解锁、Boss 阶段、本地留存线索；游戏内「隐私与广告」面板可查看本地广告数据与成功率。
  - 合规：当前为**本地测试广告占位（Mock）**，明确标注“本地测试广告 · 非真实广告”；没有真实 TapTap SDK、广告位或收益；`TapTapAdService` 仅按常见接口写成占位，**未真机验证**。上线前必须完成真实 SDK 联调、隐私法务与渠道合规（见 `docs/07-risks-roadmap.md`）。
- **运营铁律**：不做实物奖品、不做现金红包；本项目 MVP 不含任何抽奖/兑换/实物/现金活动，后续运营奖励仅限游戏内虚拟奖励（特效/皮肤/称号/技能体验等），广告不卖永久技能或永久数值。

## 4. 测试与验收

```bash
cd games/ashen-vow

# 1) 单元/集成测试（Node 24 内置 node:test，零 npm 依赖）
node --test tests/unit/*.test.js

# 2) Node 无头模拟无广告通关（真实 Game/Player/Enemy 逻辑；约 0.1 秒内，本机实测约 0.06s）
node tests/qa/sim-playthrough.js                    # 可选 --god 仅用于流程诊断
# 输出末尾应看到 victory: true、deaths: 0、skills 含 4 个技能

# 3) 真实浏览器无广告 Bot 通关（需本机 Chrome；真实 DOM 点击 + 真实输入层/Player/Game）
node tests/e2e/playthrough.js 1280 720 0 granted    # 桌面、同意广告但全程不看广告
node tests/e2e/playthrough.js 844 390 1 declined    # 移动横屏、拒绝广告（无广告模式）
# 脚本自带/复用 8137 静态服务；Chrome 调试端口 9460；截图输出 tests/qa/shots/pt-*.png

# 3b) 主控浏览器激励广告全流程（复活/守护/频次/冷却/Boss 保留血量/失败降级/拒绝同意；约 40s）
node tests/e2e/ad-flows.js all

# 4) 主 E2E 与性能/移动端验收（由测试 Bot 07 交付；详见 docs/bot-reports/07-qa.md）
node tests/e2e/run-e2e.js
node tests/e2e/perf-mobile.js

# 5) 开发用布局诊断（非正式验收）
node tests/e2e/layout-audit.js
```

> **当前验收结果（2026-12-20）**：Node 单测 **183/183**；QA 独立 E2E **28/28 tests、396/396 checks**；QA 性能/移动端 **11/11 tests、224/224 checks**（1280×720 与 844×390 dpr2 在待机/Boss 二阶段 avgFps=60，headless 软件渲染口径）；主控广告全流程 **78/78 checks**；无广告 Bot 通关（桌面 1280×720 granted、移动 844×390 declined）均 `ok=true`、0 广告事件；详见 `docs/06-acceptance-report.md`、`docs/bot-reports/07-qa.md`、`docs/qa-bug-list.md`。
>
> 测试口径说明：headless Chrome 的 FPS 与交互模拟不等同真机；所有结果以 `docs/06-acceptance-report.md`、`docs/bot-reports/07-qa.md` 与 `docs/qa-bug-list.md` 实际记录为准，未执行或失败项不会被写成通过。`window.AshenVow` 为 QA/调试句柄（可读写，非安全边界；上线前移除或改为测试构建专用），测试脚本不随游戏发布加载。

## 5. 目录结构

```text
games/ashen-vow/
├── index.html                  # 入口：标题/HUD/触控/全部面板/同意弹窗
├── css/style.css               # 暗黑奇幻像素 UI、响应式、移动横屏、安全区、竖屏提示
├── src/
│   ├── config.js               # 唯一数据源（数值/技能/成就/敌人/Boss 招式/广告规则）
│   ├── main.js                 # 启动 + rAF + window.AshenVow
│   ├── core/                   # storage / progression / analytics / ads / revive-fsm
│   ├── game/                   # fx / boss-ai / enemies / player / game
│   ├── render/                 # pixel-font / pixel-art / renderer
│   ├── audio/audio.js          # WebAudio 合成占位音
│   └── ui/                     # input / ui（App、死亡广告流程、面板、HUD）
├── tests/
│   ├── unit/                   # Node 单元/集成测试
│   ├── qa/                     # QA 自动通关 Bot 核心、模拟通关、截图
│   └── e2e/                    # Chrome headless/CDP 辅助与 E2E/性能脚本
├── docs/                       # 01–07 交付文档、Bot 报告、QA Bug 清单、执行日志、草稿
└── release/                    # 可部署静态包、截图与商店物料（见 release/README.md）
```

## 6. 文档索引（按交付顺序）

1. [01 · 项目假设与 MVP 范围](docs/01-assumptions-mvp.md)
2. [02 · 核心玩法循环、技能解锁表、广告点位与频次表](docs/02-game-design.md)
3. [03 · 技术选型、目录结构、数据结构/接口约定（AdService 与复活状态机）](docs/03-tech-architecture.md)
4. [04 · 多 Bot 任务拆分与任务卡](docs/04-bot-task-cards.md)
5. [05 · MVP 实现方案与关键代码/伪代码](docs/05-mvp-implementation.md)
6. [06 · 验收清单与验收报告](docs/06-acceptance-report.md)
7. [07 · 风险与后续迭代计划](docs/07-risks-roadmap.md)

辅助材料：
- 各 Bot 任务卡与交付：`docs/bot-reports/01-product.md` … `08-integration.md`
- 测试/性能 Bot 报告与 Bug 清单：`docs/bot-reports/07-qa.md`、`docs/qa-bug-list.md`
- Bot 派单/模型/回执/实际产出记录：`docs/bot-execution-log.md`
- 产品 Bot 早期设计稿（已归档、非实现口径）：`docs/drafts/02-game-design-product-draft.md`

## 7. 关键设计口径（与实现一致）

- 所有 Bot 统一使用 **bitto 平台上的 deepseek v4.1 flash**（Orca `worker-start --agent dsh --model bitto/deepseek-v4.1-flash`；回执记录见 `docs/bot-execution-log.md`）。
- 广告数据字段位于 `save.ads = {lastRequestAt, runRevives, checkpointCycleRevives, bossReviveUsed}`；`AdPolicy` 为唯一频次规则实现；`ReviveFSM` 为复活流程状态守卫。
- 技能/被动/成就解锁只通过 `Progression.refreshUnlocks`（初始/精英/成就/Boss/挑战），不读取任何广告字段；淬火只消耗游戏内余火。
- `save.ads.lastRequestAt` 在发出广告请求时即写入并立刻保存（失败/取消也计 180s 冷却，但不扣次数/资源）。不请求广告正常回祭坛，无额外惩罚。
- 当前 Boss 基础生命 380、新周目 +20% 生命（380 → 456 → 532…）、所有敌人伤害 +15%/周目；技能/被动/成就详细数值见 `docs/02-game-design.md` 与 `src/config.js`。

## 7.1 发布包（release/）

- `release/taptap-mvp/ashen-vow-h5-mvp.zip`（159KB，解压约 600KB）：可部署静态站点（`index.html` + `css/` + `src/` + `README.txt`），与当前源码逐文件一致。
- `release/taptap-mvp/screenshots/`：18 张最终验收截图；`release/README.md`：包内容、校验值、运行/部署、验证摘要与上线前硬门禁。
- SHA-256：`560993ef49199f3d4e14ae76b268f49d18b3efdf7a72eba2ec99103716f02c90`（构建于 2026-12-20 23:36，含集成复核后的注释/文档修订；若之后改动源码请重新打包并更新校验值/验收记录）。
- **注意**：发布包含 Mock 测试广告与 QA 调试句柄，**不可直接带 Mock 上线**；上线前必须完成 `docs/07-risks-roadmap.md` 的真实 SDK/法务/真机/移除调试开关等门禁。

## 8. 已知限制

- 广告为**本地测试占位（Mock）**；未接真实 TapTap SDK，无真实收益；`TapTapAdService` 未真机验证。
- 性能/帧率为 headless Chrome 实测口径，未完成真机矩阵。
- 美术/音效为程序化占位；隐私/合规文本为占位；名称未做正式商标检索。
- 纯单机本地存档：无账号/云存档/排行榜/联机；Boss 战中途刷新会回到最近祭坛重开；本地数据可被清除。
- 完整风险与上线前 Go/No-Go 清单见 `docs/07-risks-roadmap.md`。

## 9. 后续计划（摘要）

P1：真实 TapTap 激励视频接入与真机联调、法务/合规/商店物料、真机性能与种子玩家调优、美术/音频升级。
P2：更多区域/Boss/技能/挑战词条、每日余火试炼（虚拟奖励）、经评审的可选辅助广告点、可选云存档/统计。
P3：赛季虚拟外观/称号/特效、社区挑战；**永久不做实物奖品与现金红包**，不卖永久技能或数值。
