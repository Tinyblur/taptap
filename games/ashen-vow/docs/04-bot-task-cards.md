# 04 · 多 Bot 任务拆分与任务卡

> 统一模型：**所有 Bot 均使用 bitto 平台上的 deepseek v4.1 flash**（Orca 派单：`worker-start --agent dsh --model bitto/deepseek-v4.1-flash`；回执 `agent=dsh model=bitto/deepseek-v4.1-flash`）。**没有混用其他模型。**
> 统一约束：每个 Bot 必须先输出任务卡（输入 / 输出 / 修改文件范围 / 接口依赖 / 验收标准）；不得越界修改同名文件；不得虚构已实现/已测试内容。完整规格文件位于仓库根 `.orca/games/ashen-vow/specs/*.md`（任务卡原文），回执位于 `.orca/games/ashen-vow/receipts/*.json`，真实派单/结果见 `docs/bot-execution-log.md`。

## 0. 分工总表（实际执行）

| # | Bot 角色 | 模型（回执） | Dispatch / Task | 负责文件（主笔/产出） | 状态 |
|---|---|---|---|---|---|
| 01 | 产品/策划 Bot | bitto/deepseek-v4.1-flash | `ctx_5dd4ee82c66d` / `task_3f065bb62c02` | `docs/02-game-design.md`（初稿，已归档 `docs/drafts/`）、`docs/bot-reports/01-product.md` | ✅ 已完成（主控按实现校准为 `docs/02-game-design.md`） |
| 02 | 战斗程序 Bot | bitto/deepseek-v4.1-flash | `ctx_ed1adf59f8a0` / `task_a730a1bc5f77`（收到修复通知后由同一 worker 续作 `ctx_07e26eb6b03a` / `task_80edd1a33b33`） | `tests/unit/combat.test.js`、`docs/bot-reports/02-combat.md` | ✅ 已完成：36/36 通过（0 todo）；发现并回归验证 3 个真实 Bug（BUG-1 淬火生命、BUG-2 闪避冷却、BUG-3 精英弹反破绽，均已由主控修复） |
| 03 | 表现/特效 Bot | bitto/deepseek-v4.1-flash | `ctx_4e7396fb4bb2` / `task_00b196c1c6f1` | `src/game/fx.js`、`src/render/pixel-font.js`、`tests/unit/fx.test.js`、`docs/bot-reports/03-vfx.md` | ✅ 已完成（38 项单测通过，主控集成） |
| 04 | 关卡/Boss Bot | bitto/deepseek-v4.1-flash | `ctx_b969e1bbd17c` / `task_b1e34375598a` | `src/game/boss-ai.js`、`tests/unit/boss-ai.test.js`、`docs/bot-reports/04-level-boss.md` | ✅ 已完成（24 项单测通过，主控集成） |
| 05 | 广告/变现 Bot | bitto/deepseek-v4.1-flash | `ctx_ab37d1194a6e` / `task_9724aa434359` | `src/core/ads.js`、`src/core/revive-fsm.js`、`tests/unit/ads.test.js`、`docs/bot-reports/05-ads.md` | ✅ 已完成（45 项单测通过，主控集成） |
| 06 | UI/存档 Bot | bitto/deepseek-v4.1-flash | `ctx_c7a08b6b6de9` / `task_b7efcd91523d` | `src/core/storage.js`、`src/core/progression.js`、`tests/unit/save-progression.test.js`、`docs/bot-reports/06-ui-save.md` | ✅ 已完成（40 项单测通过；DOM/CSS/UI 编排由主控实现） |
| 07 | 测试/性能 Bot | bitto/deepseek-v4.1-flash | `ctx_1471583ecb76` / `task_4b380b2ba7a2`（修复通知后同一 worker 续作 `ctx_c6b5e30b28f5` / `task_c371659a52fd`） | `tests/e2e/run-e2e.js`、`tests/e2e/perf-mobile.js`、`tests/qa/qa-*.js`、QA 结果 JSON、`docs/bot-reports/07-qa.md`、`docs/qa-bug-list.md` | ✅ 已完成：E2E 28/28 tests、396/396 checks；性能/移动端 11/11 tests、224/224 checks；真实触屏 20/20；headless 待机/Boss 二阶段 avgFps=60；发现 BUG-QA-01/02/03/04（01/04 已修复复测，02 信息级、03 低优先级保留） |
| 08 | 集成 Bot | bitto/deepseek-v4.1-flash | `ctx_ec6d9855338e` / `task_3bbc5f5db476`（复核后同一 worker 续作 `ctx_fe4caa4c40ed` / `task_6d20ad79101b`） | `docs/bot-reports/08-integration.md`（只读复核；打包由主控执行） | ✅ 已完成：结论“可进入真机/SDK 接入与上线准备阶段（不得带 Mock 上线）”，本阶段阻塞项 0；首轮提出 INT-01～06 非阻塞文档/同步问题，主控修复/重建发布包后由续作复验全部关闭 |
| 主控 | 主控 AI 项目经理 + 技术负责人 | deepseek-v4.1-flash | lead（本会话） | `src/config.js`、`analytics.js`、`audio.js`、`input.js`、`player.js`、`enemies.js`、`game.js`、`pixel-art.js`、`renderer.js`、`index.html`、`css/style.css`、`ui.js`、`main.js`、`tests/qa/*`、`tests/e2e/harness.js`/`playthrough.js`/`layout-audit.js`、`docs/01–07`、`README.md`、release 打包 | 负责需求拆解、契约、合并、冲突处理、构建、最终验收 |

> 文件边界：Bot 只修改其任务卡列明文件；跨模块接口由主控先冻结在 `src/config.js`、规格文件与 `docs/03-tech-architecture.md`。主控在合并时对 Bot 产出做审查、修复与回归，不把“Bot 自测通过”直接等同于“整机验收通过”。

## 1. 产品/策划 Bot 任务卡

- **输入**：任务书（`.orca/games/ashen-vow/specs/01-product.md`）给定的项目定位、id、技能/被动/成就/广告硬规则；空目录 `games/ashen-vow/`。
- **输出**：游戏设计文档初稿 + 交付报告（含完整任务卡、实际产出、设计决策、未决问题、交接说明）。
- **修改文件范围**：仅 `games/ashen-vow/docs/02-game-design.md`、`games/ashen-vow/docs/bot-reports/01-product.md`。
- **接口依赖**：技能 id `ember_slash/shadow_raid/skyfall/finale`；被动 `ember_heart/counter_ember/read_eye`；成就 7 个固定 id + 2 个自补；敌人 `husk/acolyte/sentinel/boss`；广告只看 `revive` 与 `drop_protect`；广告规则原文不得改。
- **验收标准**：覆盖核心循环、关卡、Boss 阶段、技能/被动/成就表、广告点位与频次、留存节奏、碑文、虚拟奖励铁律、合规边界；数值具体；不虚构已实现/已测试；报告开头为任务卡。
- **实际结果**：产出 105KB 详细设计稿（含大量早期自定数值与后续被否的设定，如 Boss 480 血、连击 3.0s、余烬扇形弹等）与 32KB 报告；主控判断其不适合作为实现口径，已归档到 `docs/drafts/02-game-design-product-draft.md`，并基于 `config.js` 与实际代码重写校准版 `docs/02-game-design.md`。产品 Bot 的“广告规则/解锁来源/运营铁律/碑文文案/节奏”等正确部分已被吸收；未把草案中的未实现内容写入验收。

## 2. 战斗程序 Bot 任务卡

- **输入**：`src/config.js`、`player.js`、`enemies.js`、`game.js`、`boss-ai.js`、`progression.js`、`ads.js`、`revive-fsm.js`、`storage.js`、`tests/qa/sim-playthrough.js`、`bot-core.js`。
- **输出**：战斗/技能/弹反/复活公平性测试 + 报告（含真实 Bug 清单与复现）。
- **修改文件范围**：仅 `games/ashen-vow/tests/unit/combat.test.js`、`games/ashen-vow/docs/bot-reports/02-combat.md`；不改 `src/`。
- **接口依赖**：`AV` 全局挂载与加载顺序；FakeInput + 固定 dt 步进；`Game.getSnapshot()`；`AdPolicy({now})` 注入时钟；`sim-playthrough.js#run()`。
- **验收标准**：`node --test tests/unit/combat.test.js` 真实运行；覆盖：轻击三连/重击/精力/连段、闪避与完美闪避、格挡/弹反/破防/不可弹反、`parry_3→read_eye`、`boss_parry_2→counter_ember`、`boss_slayer→finale+ember_heart`、Boss roar→phase2、广告复活 50%/满精力/1.5s 无敌/Boss 血量与阶段保留/小怪重置、频次（周期/Boss/单局/冷却/失败不扣）、守护余火、放弃回祭坛、新周目、无广告模拟通关回归。
- **实际结果**：`tests/unit/combat.test.js` 36/36 通过（约 93ms），覆盖 1.1–8.3 全部规则；Bug 清单：BUG-1（淬火 +8 最大生命未生效，P1）、BUG-2（闪避 0.1s 收招冷却未生效，P2）、BUG-3（精英被弹反削韧至 0 未进入 1.15s 破绽，P2）。主控修复后由 Bot 同一 worker 续作复测，全部转为回归断言；报告见 `docs/bot-reports/02-combat.md`。

## 3. 表现/特效 Bot 任务卡

- **输入**：低分辨率世界约定（约 480–600×270，坐标=世界像素）；需要自绘像素战斗特效与点阵字体。
- **输出**：`AV.PixelFont`（`src/render/pixel-font.js`）+ `AV.FXSystem`（`src/game/fx.js`）+ 单测 + 报告。
- **修改文件范围**：仅 `src/render/pixel-font.js`、`src/game/fx.js`、`tests/unit/fx.test.js`、`docs/bot-reports/03-vfx.md`。
- **接口依赖**：纯逻辑、不依赖主控 config/DOM；`FXSystem` 方法签名与 `style` 预设按任务书；渲染调用顺序 `renderBack` → 实体 → `render`。
- **验收标准**：`node --check` 通过；`node --test tests/unit/fx.test.js` 全绿；粒子/残影/刀光/飘字等上限与寿命；假 ctx 渲染不抛错；`PixelFont` 5×7 覆盖率与测量公式正确；不虚报浏览器观感。
- **实际结果**：`fx.test.js` 38/38 通过；`fx.js` 约 1.5k 行，含 8 种 `SLASH_STYLES`、粒子上限 480、全部生成 API；`pixel-font.js` 覆盖数字/大写字母/符号。主控集成进 `Game`/`Renderer` 并调整调用方式为 opts 对象。报告含 API 清单与未验证项。

## 4. 关卡/Boss Bot 任务卡

- **输入**：Boss「无冠者·厄瑞波斯」规格：两阶段、5 个招式 id 与帧数据基线、挑战 `boss_parry_2`；交付给 `enemies.js` 实例化。
- **输出**：纯逻辑 `AV.BossAI` + `AV.BOSS_CHALLENGE`（`src/game/boss-ai.js`）+ 单测 + 报告（含集成调用顺序与关卡/Boss 建议）。
- **修改文件范围**：仅 `src/game/boss-ai.js`、`tests/unit/boss-ai.test.js`、`docs/bot-reports/04-level-boss.md`。
- **接口依赖**：不依赖 config/DOM；构造 `{seed,maxHp,arena,...}`；`update(dt, ctx) → {action...}`；`onAttackFinished/onRoarFinished/onParry/onStagger/onHit/getState/reset`；确定性 mulberry32。
- **验收标准**：`node --check` + `node --test` 全绿；同 seed 同输入序列一致；阶段切换 `roar` 只触发一次；P1 不出 P2 招；范围/冷却/等待/busy 正确；2000 步压力测试合法；不虚报真机/集成。
- **实际结果**：24/24 通过；默认 5 招、权重/范围/冷却、P2 移速 ×1.25/冷却 ×0.8、`onStagger` 不打断 `roar` 等均已实现；主控集成发现“Boss 在 roar 转场被玩家破绽打断”是敌方集成层问题并在 `enemies.js` 修复（roar 期间不累计破绽/不进入破绽），修复后浏览器通关中 Boss 正常进入 phase 2。

## 5. 广告/变现 Bot 任务卡

- **输入**：AdService/Mock/TapTap 占位/AdPolicy/ReviveFSM 规格与广告规则：`revive`/`drop_protect`、复活效果、频次（周期 1 / Boss 1 / 单局 2 / 请求间隔 180s）、失败不扣、mock 覆盖层约定。
- **输出**：`src/core/ads.js`、`src/core/revive-fsm.js`、`tests/unit/ads.test.js`、`docs/bot-reports/05-ads.md`。
- **修改文件范围**：仅上述 4 个文件。
- **接口依赖**：不依赖 config/analytics；`AdService` 含 `isAvailable/showRewarded/onSuccess/onFail/onCancel`；`MockAdService` DOM `data-testid`；`AdPolicy` 纯逻辑；`ReviveFSM` 状态与迁移；Node 24 `node:test`。
- **验收标准**：`node --check` + `node --test tests/unit/ads.test.js` 全绿；Mock 浏览器覆盖层领取/关闭/失败/取消/不可用/BUSY；TapTap 占位用 fake sdk 测；AdPolicy 边界（频次/冷却/失败冷却/守护不占配额）；FSM 全路径与非法迁移抛错；不虚构 TapTap 真机联调。
- **实际结果**：45/45 通过；`ads.js` 927 行、`revive-fsm.js` 183 行；真实浏览器 Mock 流程由主控/QA 验收；报告明确 TapTap 真机未接入未验证。

## 6. UI/存档 Bot 任务卡

- **输入**：`src/config.js`（存档字段、广告状态、技能/被动/成就、淬火、挑战）、任务书（`.orca/games/ashen-vow/specs/06-ui-save.md`）。
- **输出**：`AV.Storage`/`defaultSave`/`normalizeSave`（`src/core/storage.js`）、`AV.Progression`（`src/core/progression.js`）、单测、报告。
- **修改文件范围**：仅 `src/core/storage.js`、`src/core/progression.js`、`tests/unit/save-progression.test.js`、`docs/bot-reports/06-ui-save.md`；DOM/CSS/UI 由主控负责（本 Bot 实际聚焦存档与成长纯逻辑）。
- **接口依赖**：`AV.CONFIG`；可注入 adapter/now；`save.ads` 形状 `{lastRequestAt, runRevives, checkpointCycleRevives, bossReviveUsed}`；`Progression` 不读广告字段；`listSkills/listPassives/listAchievements/quenchInfo/applyQuench/getStatModifiers` 返回形状按 UI 需要。
- **验收标准**：`node --check` + `node --test tests/unit/save-progression.test.js` 全绿；normalize/损坏/降级；解锁链与幂等；广告字段不参与解锁；淬火费用/不足/满级。
- **实际结果**：40/40 通过（约 45ms）；主控将 `Storage`/`Progression` 接入 `Game`/`App`，并完成 HUD、余火殿堂、祭坛、设置、隐私等 UI。Bot 报告包含额外 `exportSave/importSave` 与 `milestones` 兼容说明。

## 7. 测试/性能 Bot 任务卡

- **输入**：成品代码与只读辅助（`harness.js`、`playthrough.js`、`bot-core.js`、`sim-playthrough.js`）；待验收项 A–D（启动/无外网、核心玩法真实输入、死亡广告全流程、频次/冷却/失败/守护/放弃、无广告通关、性能、移动端布局、触屏、可访问性/清理）。
- **输出**：`tests/e2e/run-e2e.js`、`tests/e2e/perf-mobile.js`、可选的 `tests/qa/qa-*.js`、`docs/bot-reports/07-qa.md`、`docs/qa-bug-list.md`。
- **修改文件范围**：仅新增上述文件；不改 `src/`、`index.html`、`css/`、`config.js`、已有测试辅助或其他 Bot 文件。
- **接口依赖**：Chrome headless + CDP（harness）；`window.AshenVow`/`getDebugState()`/`getSnapshot()`；Mock 广告 `data-testid`；端口 8140–8149 / Chrome 9480–9499；设置面板模拟模式；真实键盘/触控事件。
- **验收标准**：两个脚本可独立运行并清理进程；测试断言真实执行；覆盖 A–D 可自动化项；广告展示/点击/请求/完成/失败/取消/复活成功/守护/冷却/次数与失败不扣资源有真实断言；移动端 844×390、667×375 布局与按钮尺寸；性能实测数字；报告如实记录通过/失败/未覆盖、截图、Bug 清单与复测状态。
- **实际结果**：最终 E2E `28/28 tests、396/396 checks`（约 122s）；`perf-mobile.js` `11/11 tests、224/224 checks`（约 65s，1280×720 与 844×390 dpr2 待机/Boss 二阶段 avgFps=60，bootMs 93–96ms，真实触屏 20/20）；独立包装运行主控无广告 Bot 通关（844×390 declined，ok=true、4 技能、Boss 击败、0 广告事件）。真实产品发现：BUG-QA-04（tab 高度 27px → 主控 CSS 修复复测通过）、BUG-QA-01（撤回同意/清档未释放广告服务 → 主控 `releaseAdService()` 修复、probe 复测通过、主控复跑 E2E 仍 28/28）；BUG-QA-02（Boss 自然流程第二次死亡先显示 `checkpoint_limit`，`boss_limit` 受控命中；仍满足 Boss≤1）与 BUG-QA-03（次级触控目标 32–38px）保留为信息/低优先级项。报告见 `docs/bot-reports/07-qa.md`、`docs/qa-bug-list.md`。

## 8. 集成 Bot 任务卡（发布前独立复核）

- **输入**：最终代码/文档/测试结果/QA Bug 清单与修复记录；`release/` 内容；`README.md` 与交付顺序 1–7 文档。
- **输出**：独立集成复核报告（`docs/bot-reports/08-integration.md`）：**只读检查并运行冒烟**——交付文件完整性、文档与实际实现一致性、测试命令是否可复现、广告/解锁合规抽查、包体/首屏/外网请求、最终可部署包内容核对；列出问题清单与是否建议发布（MVP 内部验收口径）。
- **修改文件范围**：仅 `games/ashen-vow/docs/bot-reports/08-integration.md`（如需修复由主控执行并回归）；不改源码/测试/其他文档。
- **接口依赖**：只读；可运行 `node --test tests/unit/*.test.js`、`node tests/qa/sim-playthrough.js`、静态文件检查；不依赖网络/真实 SDK。
- **验收标准**：报告含完整任务卡、检查项/证据、实际命令输出摘要、与主控验收报告一致；不虚构；未通过项如实列出；最终给出“可进入真机/上线准备”或“不可”的明确结论（仅针对当前 Mock MVP，不代表可带 Mock 上线）。
- **实际结果**：派单 `ctx_ec6d9855338e`（`task_3bbc5f5db476`）于 23:35–23:37 完成只读复核与报告；首轮提出 6 项非阻塞问题（INT-01 JS 数量笔误、INT-02 章节交叉引用、INT-03 `window.AshenVow` 描述、INT-04 QA 文档旧时态、INT-05 sim 耗时、INT-06 主控并发重建发布包后的校验值同步）。主控全部修复，并因同步修订 `src/main.js` 注释重建发布包（新 SHA-256 `560993ef49199f3d4e14ae76b268f49d18b3efdf7a72eba2ec99103716f02c90`，23:36）；同一 worker 续作 `ctx_fe4caa4c40ed`（`task_6d20ad79101b`）于 23:38–23:39 复验 `unzip -t` / `shasum -c` / `diff -rq` / 文档修订均通过，报告更新 INT-01～06 全部关闭、未关闭文档/发布包问题 0；结论维持“可进入真机/SDK 接入与上线准备阶段（不得带 Mock 上线）”。报告见 `docs/bot-reports/08-integration.md`。

## 9. 协作与冲突处理记录（摘要）

- 主控在合并时修复的跨模块问题：`Enemy.resetAlert` 在 roar 中调用 `onRoarFinished`；Boss roar 不可破绽；`Player` 影子/技能调用参数与 FX API 对齐（`spawnSlash(x,y,{style,facing,radius,...})`）；`Game` 中无效 FX 调用清理；移动端教学/暂停按钮越界；`startNgPlusFromUi` 恢复 HUD 显示；Bot 测试注入脚本对隐藏按钮/祭坛交互的修正（详见 `docs/05-mvp-implementation.md` §3 与 `docs/qa-bug-list.md`）。
- 未发生两个 Bot 同时修改同一文件的冲突：所有实际派单均按文件范围隔离；主控仅在自己的文件与最终校准阶段编辑。
- 产品初稿与实现口径不一致时，以 `config.js`/实际代码/验收结果为准，并在 `docs/02` 顶部与执行日志中明示，不悄悄保留冲突数值。
