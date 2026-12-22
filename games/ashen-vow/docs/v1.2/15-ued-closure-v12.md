# 《余火誓约》v1.2「爽快远征版」· UED 修复复验与关闭报告

| 项 | 内容 |
|---|---|
| 版本 | v1.2（`ashen-vow-v1.2`） |
| 日期 | 2026-12-22 |
| 角色 | UED交互设计师（复验/关闭；只改本文件，不改源码/测试/release） |
| 复验基线 | 源码/候选包 `3280891`（在 lead/H5 修复 `47e045b` 基础上并营地资源顶栏/内容区达标；当前 HEAD `8863a78`/`8ddf79c` 仅文档，`git diff 3280891..HEAD -- src index.html css release/taptap-v1.2` 为空）；候选包 `ashen-vow-h5-v1.2.zip` 238,381 B / SHA-256 `2c7e77772770c6f29e93c0f39dfba5d0decd021bea29c3b172fdf7cfe8c0e579`（本地 `shasum` 复核一致）；旧 v1.1 包 `e2b17244…`、旧商店包 `95018b24…` 未变 |
| 对应报告 | 首轮 `10-ued-review-v12.md`（基线 `bbfb172`）；本次复验摘要已同步到该文件 §7 与 `02-ued-layout-v12.md` §10（已提交 `8ddf79c`） |
| 方法 | 本 Bot 只读 headless 探针（`/tmp`，不写仓库）在 844×390@dpr2 / 667×375@dpr2 / 1280×720 三档实测当前源码 DOM（AABB、`data-*`、`elementFromPoint`、滚动、字号、`data-level` 等）；对照 `13-fix-report.md`、`07-qa-report.md`（`0dee34e`，QA 终验 101/101 等）。 |
| 边界 | **未目视截图**（当前模型不支持图像输入，未看 `tests/qa/shots/audit-v12-*` 修复轮新图）；**未真机**（iOS WebKit/Android WebView、安全区 `env()` 44/44/21、拇指手感、触控延迟）；未真实 TapTap 宿主/广告/提审。结论仅代表 headless DOM + 日志口径。 |

---

## 0. 结论

**修复后复验通过：原 UED P0-1～P0-4 全部 Closed；P1-5 Closed；P1-1 部分关闭（6 页签红点已做，标题/HUD 入口红点与 `seen` 未做，列 P2/P3）；P1-2/P1-3/P1-4 仍为后续小版本增强项（P2/P3，不阻断）；修复轮无 v1.1/v1.2 战斗与流程回归。**

- 战斗右侧键位（owner ①）：**PASS**（首轮已 PASS，本轮无回归；Lv 角标/aria 补齐）。
- 营地/成长/活动（owner ②③④）：**有条件通过 → 修复后通过（P0 清零）**；剩余 P2/P3 增强项与外部真机/截图目视不阻断本轮内部验收。
- 新增小观察（P2/P3）：吸底栏高 49/49/53（UED 56/56/64，按钮 44 达标）；844/667 征程 6 卡仍需滚动（首屏完整 3/6、2/6，1280 为 6/6）；营地仍为 `#panel-camp` 全屏 overlay（`scene` 不切 `camp`，`#screen-camp` DOM 全屏，QA 已按 `#screen-camp` 验收，接受为偏差）。

---

## 1. 逐项复验（P0-1～P0-4、P1-1、P1-5）

| 项 | 结论 | 实测证据（本 Bot 三档探针，`3280891` 源码） |
|---|---|---|
| **P0-1** 营地全屏/页签≥44/吸底栏/征程状态 | **Closed**（残差见 §2） | `#screen-camp` 三档全屏：rect **844×390 / 667×375 / 1280×720**（`#panel-camp` overlay 内 100vw×100dvh）；6 页签高 **44/44/44**、中心 ±20px `elementFromPoint` 均命中 `tab`；`#camp-actionbar` 存在（高 **49/49/53**，含当前页签主按钮，按钮高 44）；`#camp-body` 高 **244/229/558**（UED 目标 242/231/552，±2/2/6），`scrollWidth == clientWidth` 无横向溢出；6 张章节卡 `data-state`（ch1 `open`、ch2–6 `locked`；通关后 `cleared`）、`data-selected`（ch1=true，其余 false）、每卡 `.rank-flames` 1 组 3 个 `<i>`（S/A/B 点亮 3/2/1，`data-rank` + aria）；选中卡 `.is-selected` 金边；页签红点新档可见 2 个（`chapters`、`activity`）；返回/设置/隐私 44×44 命中。 |
| **P0-2** 战技 Lv 标记/`data-level`/aria | **Closed** | 8 键全部 `data-level="1"`、`.lv-badge` 文本 `Lv1`、`aria-label` 含 `LvN/5`（锁态如「炽焰回旋，Lv1/5，未觉醒，初次熄灭」）；模拟 `progress.skills.ember_slash=5` 后 `updateHUD` → `data-level="5"`、徽标 `MAX`、`.is-max` 金边、aria `Lv5/5`；CSS 有 `[data-level]::after` 底边进度与 `.is-max` 样式。 |
| **P0-3** 征程卡 `data-state`/选中/评级火焰 | **Closed** | 见 P0-1：6 卡均有 `data-state` + `data-selected` + `.rank-flames`（`aria-label="评级 S/A/B"`，未通关「未通关」）；`_campJourneyHtml` 按 `rec.cleared`/`unlocked` 生成 `cleared/open/locked`，评级火焰按 `bestRank` S=3/A=2/B=1 点亮；选中态 `.is-selected`。 |
| **P0-4** 触屏教学与布局一致 | **Closed** | `config.tutorial.touchLines` 7 条：第 2 条「右下大剑『斩』是普攻（可三连）；其左侧是闪避、闪避上方是重击、普攻上方是格挡…」；第 3 条「右侧八个战技栏：宽屏两排四列（小屏三列三行）…」；全文无「底部一排」「2×4」；`.key-grid` 触屏隐藏、桌面显示。 |
| **P1-5** 667 签到 7 格一行 | **Closed** | 三档 `.camp-signin` 均 **7 格一行**（`rows=1`；格宽 112 / 90 / 174）；CSS 已删 4 列覆盖改 `repeat(7, minmax(0,1fr))`。 |
| **P1-1** 红点/新内容提示 | **部分关闭** | 6 个营地页签均含 `.red-dot`，新档可见 **2 个**（`chapters` 可挑战、`activity` 今日签到可领/试炼剩余）；武器/战技/外观因新档资源 0 且无 `seen` 逻辑未亮；**标题 `#btn-title-camp`、HUD `#btn-camp-hud` 无红点**（探针 `titleCampDot=false`、`hudCampDot=false`）；`seen` 持久化未做。如实记为 **部分关闭（余部 P2/P3，与 QA BUG-V12-12 一致，非阻断）**。 |

### 1.1 回归复核（不因修复轮回退）

- **战斗键位**：三档 8 技能轨仍为 844 `628..832×142..242`（4×2、48/gap4）、667 `503..655×77..229`（3×3、48/gap4）、1280 `1016..1264×424..544`（4×2、56/gap8），与 UED §2.4 ±0px；`data-skill-count=8`、`data-layout=rail8`；L 形动作组、`CORE` 交集 0、两两重叠 0、普攻 1.5×、无键帽、摇杆 42vw、交互贴底、`#combo` 左移均保持。
- **流程**：标题→营地→征程→ch1→战斗可走通；返回标题 `overlay=null`；QA 终验 101/101（layout）、71/71（ad-flows）、35/35（store-v12）、29/29（perf）、216/216（unit）、v12-flows 14/14、sim 6 章 allCleared/无广告通过（QA 报告 `0dee34e`，lead 修复报告 `13-fix-report.md`）；v1.1 广告/死亡/重燃/隐私/同意按 QA 报告与 logs 保持不回归。

---

## 2. 仍存项（P1/P2/P3，均不阻断本轮）

### P1（增强项，本轮未做；QA/lead 列为后续小版本）

| # | 项 | 现状/证据 | 建议 |
|---|---|---|---|
| 1 | **844/667 征程 6 卡首屏不能看全**（UED §4.3「6 张一屏可见」残差） | 844 卡 267×188、`body 244` → 首屏完整 **3/6**（第二行仅露 50px）；667 卡 320×139/156/171、`body 229` → **2/6**（第二行露 85px）；1280 为 6/6。可滚动、可点、有选中/红点/首屏 2–3 张。 | 844 卡高压到 ~136（描述 1 行/clamp、meta 收 1 行）；667 由 2 列改 3 列（约 200×100，与 UED 3×2 一致）即可 6 卡一屏。 |
| 2 | **P1-2 章节独立详情抽屉/缩略图** | 卡片已加主题渐变色卡面 + 章序号图标；无 `#panel-chapter` 详情抽屉、无 240×120 美术小景（首通/重复/S·A 线目前在卡片文本摘要中）。 | 后续小版本补详情抽屉与程序化缩略图。 |
| 3 | **P1-3 武器 4 行属性对比/预览** | 5 卡（46px 按钮）有 Lv/已装备/来源/伤害 +%/升级消耗/未解锁原因；`compareRows=0`、`previewEls=0`。 | 补伤害/攻速/破势/技能契合 4 行对比与刀光色预览。 |
| 4 | **P1-4 外观二级切换/预览/限定角标** | 10 卡（6 皮肤 + 4 特效）单列表；`subtabs=0`、`limitBadge=0`、`preview=0`；底部有收藏加成上限说明，第 3/7 天限定在活动页说明。 | 补皮肤/特效二级切换、预览、「限定」角标。 |

### P2/P3（清理/观察，非阻断）

| # | 项 | 证据 | 建议 |
|---|---|---|---|
| 1 | 吸底栏高度 | 实测 49/49/53（844/667/1280），UED §4.2 为 56/56/64；按钮 44 达标；`.camp-actionbar{min-height:48px}` | 可提到 `min-height:54–56px` 或接受现状 |
| 2 | 营地仍为 `#panel-camp` 全屏 overlay | `scene` 仍 `title`/`game`、`overlay='camp'`；`#screen-camp` DOM 全屏，QA 以 `#screen-camp` 验收通过 | 接受为偏差；如未来需 `data-scene="camp"` 再补 |
| 3 | 入口红点与 `seen` 未做 | 只有 6 页签红点；标题/HUD 入口无红点；无 `seen` 持久化（P1-1 余部） | 小版本补标题/HUD 营地入口红点与 `seen` |
| 4 | 旧 CSS 残留/小项 | 旧「底部一行 + 2×4」与 `.move-pad/.skill-bar` 规则未删（被后置覆盖未生效）；667 `#zone-banner` 未收窄；战技面板缺「下一级效果」文案 | 顺手清理 |
| 5 | 测试日志 | `perf-mobile` 日志标题已更新 v1.2/8 技能（`13-fix-report.md`）；其余日志已按修复轮更新 | 无 |

---

## 3. 未验证项（如实，不得当作已通过）

- **截图/视觉**：本 Bot 模型不支持图像输入，**未目视修复轮新截图**（`tests/qa/shots/audit-v12-*`、QA 留下的营地/签到/战斗三档截图请 lead/美术/QA 人工看）；配色/立绘/缩略图/限定角标/卡面观感未下结论。
- **真机**：8 技能 667×375 3×3 顶排（y=77）拇指可达性、iOS WebKit/Android WebView 触摸、安全区 `env()`（44/44/21）、触控延迟/发热未验证；headless Chromium 仅验证 DOM/几何/命中。
- **真实 TapTap 宿主/广告/提审**：沿用 v1.1 外部门禁（OBS-V11-07），本报告不构成可提审/可上线结论。
- **合规/奖励**：本轮 UED 复验未新增任何奖励机制；全部奖励为游戏内虚拟物品（与 `04-compliance-v12.md` / `11-legal-final-v12.md` 法务口径一致）。

---

## 4. 验收建议

1. **UED 侧可关闭**原 `10-ued-review-v12.md` 的 P0-1/P0-2/P0-3/P0-4 与 P1-5；P1-1 记「部分关闭，入口红点/seen 留 P2」；P1-2/P1-3/P1-4 与 §2 的 P2/P3 列后续小版本。
2. 战斗键位（owner ①）**PASS**；营地/成长/活动（owner ②③④）**修复后通过**；可交付 lead 做最终发布决策与 QA 回归归档。
3. 建议下个小版本优先：① 844/667 征程卡一屏 6 章（2 行布局）；② 入口红点 + `seen`；③ 武器对比/预览与外观二级切换/限定角标（美术素材到位后）。
4. 修复轮仅改本文件；`10-ued-review-v12.md` §7 与 `02-ued-layout-v12.md` §10 已在 `8ddf79c` 同步，未改源码/测试/候选包/其他角色文档。
