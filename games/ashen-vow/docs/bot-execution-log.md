# 多 Bot 派单与执行日志（bitto · deepseek v4.1 flash）

> 本文件记录实际派出的 Bot、使用的模型、派单回执、产出与验收状态；与 `docs/04-bot-task-cards.md`、`.orca/games/ashen-vow/specs/*.md`、`.orca/games/ashen-vow/receipts/*.json` 一一对应。
> **模型统一**：全部 Bot 使用 **bitto 平台上的 deepseek v4.1 flash**。Orca 回执均为 `agent=dsh model=bitto/deepseek-v4.1-flash`；Orca `worker-list` 显示 `agent=dsh/bitto/deepseek-v4.1-flash`。未混用其他模型。
> 派单命令模板：`orca orchestration worker-start --environment local --spec-file <spec> --worktree current --agent dsh --model bitto/deepseek-v4.1-flash --task-title <title> --display-name <name>`；Run：`run_f936565e8f0c`（本地 Orca）；工作区：当前 workspace（共享工作目录，按文件范围隔离）。

## 1. 派单总表

| # | Bot 角色 | 任务标题 | Dispatch ID | Task ID | 回执文件 | 状态 | 实际产出（主笔/交付） |
|---|---|---|---|---|---|---|---|
| 01 | 产品/策划 Bot | 01 产品策划：GDD、技能/成就/广告频次表 | `ctx_5dd4ee82c66d` | `task_3f065bb62c02` | `.orca/games/ashen-vow/receipts/01-product.json` | ✅ succeeded | `docs/drafts/02-game-design-product-draft.md`（原 `docs/02-game-design.md` 初稿，已归档）、`docs/bot-reports/01-product.md` |
| 05 | 广告/变现 Bot | 05 广告变现：AdService/Mock/AdPolicy/ReviveFSM | `ctx_ab37d1194a6e` | `task_9724aa434359` | `receipts/05-ads.json` | ✅ succeeded | `src/core/ads.js`、`src/core/revive-fsm.js`、`tests/unit/ads.test.js`（45 用例）、`docs/bot-reports/05-ads.md` |
| 03 | 表现/特效 Bot | 03 表现特效：PixelFont/FXSystem | `ctx_4e7396fb4bb2` | `task_00b196c1c6f1` | `receipts/03-vfx.json` | ✅ succeeded | `src/render/pixel-font.js`、`src/game/fx.js`、`tests/unit/fx.test.js`（38 用例）、`docs/bot-reports/03-vfx.md` |
| 04 | 关卡/Boss Bot | 04 关卡Boss：无冠者 AI 决策模块 | `ctx_b969e1bbd17c` | `task_b1e34375598a` | `receipts/04-boss.json` | ✅ succeeded | `src/game/boss-ai.js`、`tests/unit/boss-ai.test.js`（24 用例）、`docs/bot-reports/04-level-boss.md` |
| 06 | UI/存档 Bot | 06 UI/存档：Storage + Progression | `ctx_c7a08b6b6de9` | `task_b7efcd91523d` | `receipts/06-ui-save.json` | ✅ succeeded | `src/core/storage.js`、`src/core/progression.js`、`tests/unit/save-progression.test.js`（40 用例）、`docs/bot-reports/06-ui-save.md` |
| 02 | 战斗程序 Bot | 02 战斗程序：战斗/技能/弹反/复活公平性测试与 Bug 清单 | `ctx_ed1adf59f8a0` | `task_a730a1bc5f77` | `receipts/02-combat.json` | ✅ succeeded | `tests/unit/combat.test.js`、`docs/bot-reports/02-combat.md` |
| 02 | 战斗程序 Bot（同一 worker 续作） | 修复通知后复测 BUG-1/2/3 并更新报告 | `ctx_07e26eb6b03a`（`followUpOf=ctx_ed1adf59f8a0`） | `task_80edd1a33b33` | Orca 状态/回执 | ✅ succeeded | `tests/unit/combat.test.js` 36/36（0 todo）、`docs/bot-reports/02-combat.md` 更新 |
| 07 | 测试/性能 Bot | 07 测试/性能：真实浏览器 E2E、广告流程、移动端与性能验收 | `ctx_1471583ecb76` | `task_4b380b2ba7a2` | `receipts/07-qa.json` | ✅ succeeded | `tests/e2e/run-e2e.js`、`tests/e2e/perf-mobile.js`、`tests/qa/qa-*.js`、QA 结果 JSON、`docs/bot-reports/07-qa.md`、`docs/qa-bug-list.md`、`tests/qa/shots/qa-*.png` |
| 07 | 测试/性能 Bot（同一 worker 续作） | 修复通知后更新 BUG-QA-01 状态并收尾 | `ctx_c6b5e30b28f5`（`followUpOf=ctx_1471583ecb76`） | `task_c371659a52fd` | Orca 状态/回执 | ✅ succeeded | `docs/qa-bug-list.md`、`docs/bot-reports/07-qa.md` 更新（BUG-QA-01 状态注明主控修复与 probe 复测、QA 未整套复跑） |
| 08 | 集成 Bot（发布前独立复核） | 08 集成复核：交付物/发布包/证据/合规只读检查 | `ctx_ec6d9855338e` | `task_3bbc5f5db476` | `receipts/08-integration.json` | ✅ succeeded（23:35–23:37） | `docs/bot-reports/08-integration.md`（首轮：本阶段阻塞 0；INT-01～06 非阻塞文档/同步问题） |
| 08 | 集成 Bot（同一 worker 续作） | 修复通知后复验发布包新 SHA/文档修订并更新报告 | `ctx_fe4caa4c40ed`（`followUpOf=ctx_ec6d9855338e`） | `task_6d20ad79101b` | Orca 状态/回执 | ✅ succeeded（23:38–23:39） | `docs/bot-reports/08-integration.md` 更新：INT-01～06 全部已修复并关闭；结论维持“可进入真机/SDK 接入与上线准备阶段（不得带 Mock 上线）”，本阶段阻塞项 0 |

> 说明：`ctx_07e26eb6b03a` 与 `ctx_c6b5e30b28f5` 是主控向已完成/收尾中的同一 worker 发送修复通知后，Orca 为同一 worker 创建的 follow-up Task（`followUpOf` 分别指向原 02/07 dispatch），仍为 `agent=dsh model=bitto/deepseek-v4.1-flash`，不是新 Bot、不是其他模型。所有回执文件位于 `.orca/games/ashen-vow/receipts/`。

## 2. 各 Bot 实际结果与集成处理

### 2.1 产品/策划 Bot（01）
- 产出 105KB 设计稿 + 32KB 报告；设计稿覆盖面广，但含大量与最终实现不一致的早期自定数值/机制（如 Boss 480 血、连击窗口 3.0s、余烬扇形弹、更多关卡机关）。
- 主控判断：**不作为实现口径**；原稿归档到 `docs/drafts/02-game-design-product-draft.md`；由主控基于 `src/config.js` 与实际实现重写 `docs/02-game-design.md`（校准版），保留产品稿中正确的广告规则/解锁来源/运营铁律/碑文文案/留存设计要点。
- 报告 `docs/bot-reports/01-product.md` 仍保留其任务卡与原始交付说明。

### 2.2 广告/变现 Bot（05）
- `ads.test.js` 45/45 通过（约 4.5s）；`ads.js` 实现 AdService/Mock/TapTap 占位/createAdService/AdPolicy；`revive-fsm.js` 实现 6 状态与非法迁移。
- 报告明确 TapTap 真机 SDK 未接入未验证；不虚构。主控集成进 `App` 死亡结算/复活/守护/放弃、`Game.beginAdRequest/reviveFromDeath/returnToCheckpointWithDropProtect`；浏览器流程由主控 `ad-flows.js` 78/78 与 QA E2E C10–C18 验证。

### 2.3 表现/特效 Bot（03）
- `fx.test.js` 38/38 通过；`fx.js` 约 1.5k 行，8 种 `SLASH_STYLES`、粒子上限 480、全部 spawn API；`pixel-font.js` 5×7 点阵字体。
- 集成时主控按实际 API 调整调用（`spawnSlash(x,y,{style,facing,...})` 对象参数）并接入 `Game`/`Player`/`Enemy`/`Renderer`；未发现需回退的 Bot 实现缺陷。

### 2.4 关卡/Boss Bot（04）
- `boss-ai.test.js` 24/24 通过；默认 5 招、权重/范围/冷却、P2 数值、确定性 seed、压力测试。
- 主控集成进 `Enemy._updateBoss`；集成自测发现并修复 **BUG-4**（roar 转场被玩家破绽打断导致 phase 停在 1/AI 卡死），修复后浏览器通关进入 phase 2，`combat.test.js` 4.9/6.8 与 QA C12 覆盖。

### 2.5 UI/存档 Bot（06）
- `save-progression.test.js` 40/40 通过（约 45ms）；实现 Storage/Progression 全部纯逻辑；DOM/CSS/UI 编排由主控实现（任务卡已注明本轮 Bot 聚焦存档与成长纯逻辑）。
- 主控集成 `Storage`/`Progression`，编写 HUD、余火殿堂、祭坛、设置、隐私、广告流程 UI；QA/主控测试验证存档/刷新/清档/解锁链/淬火。

### 2.6 战斗程序 Bot（02）
- `combat.test.js` 36/36 通过（约 93ms，0 todo）；覆盖三连/重击/精力、闪避/完美闪避、格挡/弹反/破防、4 技能、Boss roar→phase2、解锁链、广告复活公平性、守护余火、放弃回祭坛、频次/冷却、淬火、无广告回归。
- **发现 3 个真实 Bug**（均写入报告并有回归用例）：
  - BUG-1（P1）淬火最大生命 +8 未生效 → 主控修复 `player.js`；
  - BUG-2（P2）闪避 0.1s 收招冷却未生效 → 主控修复 `player.js`；
  - BUG-3（P2）精英被弹反削韧至 0 未进入 1.15s 破绽 → 主控修复 `enemies.js`。
- 主控修复后通知；同一 worker 续作复测并更新报告（`ctx_07e26eb6b03a`），最终 36/36。

### 2.7 测试/性能 Bot（07）
- 主 E2E `run-e2e.js` 最终 **28 / 28 tests、396 / 396 checks 通过**（约 122s）；性能/移动端 `perf-mobile.js` 最终 **11 / 11 tests、224 / 224 checks 通过**（约 64.6s）；真实触摸 20/20；桌面与 844×390(mobile dpr2) 在待机与 Boss 二阶段 avgFps=60（headless 软件渲染）；bootMs 93–96ms。
- 独立包装运行主控无广告 Bot（8142/9490 自有端口）：844×390 mobile declined，ok=true、0 广告事件、4 技能、Boss 击败、fps 60、page/console error 0。
- 真实产品发现：BUG-QA-04（移动端余火殿堂 tab 高 27px）→ 主控 CSS `min-height:32px` 修复并由第二轮复测通过；BUG-QA-01（撤回同意/清档后 `adService` 未释放，`adProvider` 仍为 mock）→ 主控新增 `releaseAdService()` 修复，真实浏览器 probe 复测通过，并复跑整份 QA E2E 仍 28/28、396/396；BUG-QA-02（信息级：Boss 战同场第二次死亡先显示 `checkpoint_limit`，`boss_limit` 仅在受控状态命中；仍满足 Boss≤1）与 BUG-QA-03（P3：部分次级触控目标 <40–44px）保留为已知低优先级/信息项。
- 过程说明：QA 首轮与第二轮曾出现测试自身隔离/断言/笔误问题（详见 QA 报告 §8），均由 QA 在同一 worker 修正测试后通过；未计入游戏 Bug。
- 主控在 QA 完成后复跑 QA E2E（`tests/qa/qa-e2e-postfix.log` → 28/28、396/396），并复跑全部单测、ad-flows、playthrough、sim（结果见 `docs/06` 与 `tests/qa/lead-*.log`）。

## 3. 主控（Lead）自身交付与验收（非 Bot 派单）

- **主控 Bot**：本会话 root agent；模型 deepseek-v4.1-flash（bitto）。
- **主控编写/负责**：`src/config.js`、`src/core/analytics.js`、`src/audio/audio.js`、`src/ui/input.js`、`src/game/player.js`、`src/game/enemies.js`、`src/game/game.js`、`src/render/pixel-art.js`、`src/render/renderer.js`、`src/ui/ui.js`、`src/main.js`、`index.html`、`css/style.css`、`tests/qa/bot-core.js`、`tests/qa/sim-playthrough.js`、`tests/e2e/harness.js`、`tests/e2e/playthrough.js`、`tests/e2e/ad-flows.js`、`tests/e2e/layout-audit.js`、`tests/e2e/smoke.js`、`docs/01`–`07`（`02` 校准版）、`README.md`、`release/` 打包。
- **主控修复的真实缺陷**：BUG-4（Boss roar 被破绽打断）、BUG-5/6/7（移动端教学按钮越界、技能按钮偏小、暂停按钮越界）、BUG-8（随 QA 首轮：tab 高度 27px，CSS 修复）、BUG-QA-01（广告服务未释放）以及接收战斗 Bot 报告后修复 BUG-1/2/3。
- **主控最终测试**：`node --test tests/unit/*.test.js` 183/183；`sim-playthrough` victory=true；`playthrough` 桌面/移动两条路线 ok=true；`ad-flows all` 78/78；`run-e2e.js`（修复 BUG-QA-01 后）28/28、396/396；`perf-mobile.js`（QA 第二轮）11/11、224/224。完整证据见 `docs/06-acceptance-report.md`。

## 4. 集成 Bot（08）与最终复核

- 派单规格：`.orca/games/ashen-vow/specs/08-integration.md`；回执：`.orca/games/ashen-vow/receipts/08-integration.json`；报告：`docs/bot-reports/08-integration.md`。
- 首次派单：`ctx_ec6d9855338e` / `task_3bbc5f5db476`（bitto/deepseek-v4.1-flash，只读）→ succeeded；报告结论：**可进入真机/SDK 接入与上线准备阶段（不得带 Mock 上线）**，本阶段阻塞项 0；同时提出 6 项非阻塞文档/同步问题（INT-01～INT-06）。
- 主控处理：逐项修正文档与 `src/main.js` 注释；因注释改动重建发布包（`release/taptap-mvp/ashen-vow-h5-mvp.zip` 新 SHA-256 `560993ef49199f3d4e14ae76b268f49d18b3efdf7a72eba2ec99103716f02c90`，构建时间 23:36），同步 `ashen-vow-h5-mvp.zip.sha256`、`release/README.md`、`README.md`、`docs/06`、`docs/05`、`docs/qa-bug-list.md`、`docs/bot-reports/07-qa.md`。
- 同一 worker 续作：`ctx_fe4caa4c40ed` / `task_6d20ad79101b`（`followUpOf=ctx_ec6d9855338e`，同模型）→ succeeded；复验 `shasum -c`、`unzip -t`、`diff -rq`（staging=zip=源码）、文档修订均通过，报告更新 INT-01～06 全部“已修复并关闭”、未关闭文档/发布包问题 0，结论维持不变。
- 范围限制：集成 Bot 未重跑 2 分钟浏览器 E2E/性能套件（依据 QA 结果文件、主控复跑日志与自己的快速命令：单测 183/183、sim victory=true）；未做真机/法务/主观审美审图。上线硬门禁（真实 SDK 真机联调、移除 Mock 回退/调试句柄/本地测试广告模拟、法务隐私/商标、真机矩阵、真人试玩、商店物料）见报告 §7.2 与 `docs/07-risks-roadmap.md`。
- 结论：**MVP 内部验收与集成复核完成；可进入真机/SDK 接入与上线准备阶段，当前包不得直接带 Mock 上线。**
