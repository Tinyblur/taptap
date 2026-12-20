# 新项目入口：《烬誓》ASHEN VOW（TapTap H5 像素魂类动作 MVP）

本仓库根目录既有的《消消星球》代码、资产与文档**未被改动**；新项目独立创建在 **`ashen-vow/`** 目录。

- 项目说明/运行/操作/测试：[`ashen-vow/README.md`](ashen-vow/README.md)
- 立即运行：

  ```bash
  cd ashen-vow
  python3 -m http.server 8137 --bind 127.0.0.1
  # 浏览器打开 http://127.0.0.1:8137/index.html （横屏；桌面 1280×720，移动 844×390）
  ```

- 交付文档（按顺序）：
  1. [项目假设与 MVP 范围](ashen-vow/docs/01-assumptions-mvp.md)
  2. [核心玩法循环、技能解锁表、广告点位与频次表](ashen-vow/docs/02-game-design.md)
  3. [技术选型、目录结构、数据结构/接口约定（AdService 与复活状态机）](ashen-vow/docs/03-tech-architecture.md)
  4. [多 Bot 任务拆分与任务卡](ashen-vow/docs/04-bot-task-cards.md)
  5. [MVP 实现方案与关键代码/伪代码](ashen-vow/docs/05-mvp-implementation.md)
  6. [验收清单与验收报告](ashen-vow/docs/06-acceptance-report.md)
  7. [风险与后续迭代计划](ashen-vow/docs/07-risks-roadmap.md)
- 多 Bot 执行记录：[`ashen-vow/docs/bot-execution-log.md`](ashen-vow/docs/bot-execution-log.md)（全部 Bot 使用 bitto 平台 deepseek v4.1 flash）
- QA 报告与 Bug 清单：[`ashen-vow/docs/bot-reports/07-qa.md`](ashen-vow/docs/bot-reports/07-qa.md)、[`ashen-vow/docs/qa-bug-list.md`](ashen-vow/docs/qa-bug-list.md)
- 集成 Bot 只读复核（结论：可进入真机/SDK 接入与上线准备阶段，不得带 Mock 上线；本阶段阻塞 0）：[`ashen-vow/docs/bot-reports/08-integration.md`](ashen-vow/docs/bot-reports/08-integration.md)
- 发布包：[`ashen-vow/release/README.md`](ashen-vow/release/README.md)（`release/taptap-mvp/ashen-vow-h5-mvp.zip` 可部署静态包 + 18 张验收截图）

## 状态速览（详见 `ashen-vow/docs/06-acceptance-report.md`）

- 可运行 MVP：三区域横版世界、精英、两阶段 Boss、4 主动技能 + 3 被动 + 9 成就、3 祭坛、3 碑文、淬火、新周目、完整死亡掉落/复活/守护/回祭坛流程；键鼠 + 触屏；横屏移动端适配。
- 测试：Node 单测 **183/183**；QA 独立 E2E **28/28 tests、396/396 checks**；QA 性能/移动端 **11/11 tests、224/224 checks**（1280×720 与 844×390 dpr2 待机/Boss 二阶段 avgFps=60，headless 软件渲染口径）；主控浏览器广告流程 **78/78 checks**；无广告 Bot 通关（桌面 granted、移动 844×390 declined）均 `ok=true`、0 广告事件。
- **重要**：当前广告为**本地测试广告占位（Mock）**，未接入真实 TapTap SDK，不产生真实收益；发布前必须完成真实 SDK 真机联调、法务隐私/商标检索、真机矩阵与真人体验验证，并移除调试句柄与本地测试广告模拟开关。**不可直接带 Mock 上线**。
- **运营铁律**：不做实物奖品、不做现金红包；运营奖励仅限游戏内虚拟奖励（皮肤、技能特效、称号、技能体验/加强等）；广告不出售永久技能或永久数值。
