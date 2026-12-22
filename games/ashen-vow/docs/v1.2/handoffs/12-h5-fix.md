仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd；先 git pull --ff-only origin main，确认 HEAD 包含 UED `43600a1`、运营 `e9a95bc`、法务 `9f92074`；保留其他人未提交/未合并内容）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。owner 已授权 v1.2 直接开干；所有奖励仅游戏内虚拟奖励。

【任务卡】《余火誓约》v1.2「爽快远征版」· H5游戏研发（Wave3 修复轮：法务 P1 + UED P0/P1 + QA 缺陷）
- 目标项目：余火誓约，目录：games/ashen-vow/；允许修改：index.html、css/**、src/**、tests/**、scripts/build-taptap-v1.2-package.js、release/taptap-v1.2/**、docs/v1.2/06-implementation.md、新建 docs/v1.2/13-fix-report.md；**只读**：release/taptap-v1.1/**、release/taptap-store/**、games/xiaoxiaoxingqiu/**、factory/**、docs/v1.2 其他角色文档。
- 输入（先读关键节）：docs/v1.2/11-legal-final-v12.md（§7 P1-1、P2-2/3/4/5、P3-1）、10-ued-review-v12.md（§3 P0-1..P0-4、P1-1..P1-6、P2）、12-ops-copy-final.md（最终文案口径）、01-prd.md（§3.1 补签/重复奖励规则）、02-ued-layout-v12.md（§4 营地/§3.3 Lv 标记/§5.5 教学）、06-implementation.md、07-qa-plan.md、07-qa-report.md（如已落盘）、docs/qa-bug-list.md（如 QA 已追加）。
- **必做 P0 / 法务 P1（全部修完并回归）**：
  1) **隐私政策 v1.1（法务 P1-1，提审阻断）**：按 `04-compliance-v12.md` §4.3 更新 `index.html` 内嵌隐私政策 + 候选包：版本改 v1.1 并更新日期；新增 v1.2 本地数据说明（章节通关/评级/首通、签到日期/连续天数/补签、试炼次数/词条、材料/武器/皮肤/特效/技能等级、新手计划），明确仅存本机、不联网、不收集个人信息；新增「签到/试炼与广告互不绑定，不看广告也可领取/参与」条款；同意弹窗本地游玩条目可补一句签到/活动进度仅存本机（P3-1）；更新 store-v12-smoke/privacy 断言检查「v1.1」和新字段；确保 `release/taptap-v1.2/ashen-vow/index.html` 重建后一致。
  2) **法务 P2-2/P2-3/P2-4/P2-5**：
     - 补签 7 天窗口：按 PRD §3.1「断签后 7 天内可补签 1 次/自然周」实现（以上次签到日期计，gap 2–7 天可补签；超过 7 天拒绝并说明原因），UI 显示中性断签提示「连续中断，明日重新开始」+ 补签按钮禁用时显示原因（余火不足/超过 7 天/本周已补签）；不催促不施压；单测/ E2E 覆盖边界；文案与运营 `12-ops-copy-final.md` 对齐。
     - 重复限定奖励：已拥有第 3/7 天限定皮肤/特效时，按 PRD 改为「余火×80 + 技能结晶×4」同时发放（检查 `activities.js` 当前只给单项）；更新单测/ UI 提示。
     - 清理 `adSimMode` 死字段/死引用（storage/ui/game），构建脚本静态门禁新增 `adSimMode` 不得出现在候选包；确认无行为回归。
  3) **UED P0-1 营地结构/交互**：将 `#panel-camp` 改为全屏营地（可新增 `#screen-camp` 或 `.camp-panel` 全屏 + 语义 id；保留 `#panel-camp` 兼容测试也可），顶栏/资源条紧凑、**页签高度 ≥44px**、**吸底 `#camp-actionbar`（高 56+safe-b，sticky/flex 固定）**按页签/选中项提供主操作；内容区高度按 UED §4.2（844≈242/667≈231/1280≈552）；征程 6 卡紧凑排布（844/1280 3×2、667 2×3 或 2 列）让 844/667 首屏可见全部/大部分章节，减少 667 营地从 5+ 屏滚动；外观/武器/战技同样可滚动但主操作固定底部；三档无横向溢出/无重叠/命中≥44；更新 layout-audit 覆盖 `#screen-camp` 可见、页签≥44、吸底栏、内容区高度、6 章卡片首屏/可滚动。
  4) **UED P0-2 战技按钮 Lv 可视**：`ui.updateHUD` 按 `AV.Progression.getSkillLevel` 写 `data-level`、`.lv-badge`（LvN/5，Lv5 显示 MAX + `.is-max` 金边）、aria 含 `LvN/5`、底边进度；升级后即时更新；锁态/冷却不回归；layout-audit/E2E 断言三档 8 键 `data-level`/角标/aria 同步。
  5) **UED P0-3 征程卡**：6 卡写 `data-state`（locked/open/cleared）、`data-selected`、评级 3 火焰 `.rank-flames`（S=3/A=2/B=1，未通关不显示）、首通状态；选中态记忆（存档/本地）；若时间允许加轻量章节详情抽屉（主题/敌人/机关/推荐/首通/重复/S/A线/进入挑战）并 44px 关闭；至少 P0 属性/徽章/选中必须过。
  6) **UED P0-4 教学文案**：`config.tutorial.touchLines` 按最终 L 形动作组（普攻/闪避/重击/格挡位置）与 8 战技宽屏 4×2/小屏 3×3 改写，删除「底部一排是闪避、格挡、重击」「2×4」矛盾；同步桌面说明/测试断言。
  7) **UED P1（同批尽量做，至少做 1/2/5）**：① 红点/可领取提示：营地入口/HUD 营、页签（活动今日可领/试炼剩余、武器/战技可升级、外观新获得、征程可挑战未访问）8px `.red-dot` + aria 追加，状态持久化（save.ui/camp seen），不闪烁；② 667 签到 7 格一行（删除 4 列 media 覆盖，字号/宽度适配）；③ 武器 4 行属性对比（伤害/攻速/破势/契合）+ 色条/刀光预览；④ 外观二级切换（皮肤/特效）+「限定」角标 + 预览（时间允许）；⑤ 章节卡缩略图（程序化主题渐变/章徽/地面色带近似）与详情；⑥ CSS 清理旧底部动作/2×4 规则、667 zone-banner 收窄避免遮挡、文案「池 余火」→「首通余火」、战技面板下一级效果提示。
- **测试/打包/回执**：
  - 更新/新增单测（补签 7 天窗口、重复奖励双发、adSimMode 门禁）、v12-flows、layout-audit、ad-flows、store-v12-smoke、perf-mobile（如影响）；确认无广告 6 章 sim/桌面/移动通关与 v1.1 广告/隐私不回退；三档布局/性能（≥55，目标 60）；候选包静态门禁/旧归档 hash 不变。
  - 重建 `release/taptap-v1.2/` 候选包 `--check-archive`；核对最终 zip 文件数/大小/SHA-256（注意原 06-implementation.md 的 233,127/0ed571… 已被后续重建覆盖为 234,176/caa1f161…，以本次最终重建实测为准）。
  - 新建 `docs/v1.2/13-fix-report.md`：逐项关闭 legal P1/P2 + UED P0/P1 + QA 缺陷（如有）证据、测试真实结果、最终候选包 sha256/大小、未完成项；更新 06-implementation.md 顶部注明修复后状态/最终 hash/隐私 v1.1。
  - 分阶段 commit（前缀「研发:」）并 push；回报 commit hash/最终 hash/测试结果。
- 若时间不足：优先保证隐私 v1.1、法务 P2、UED P0 四项、667 签到一行、红点；其它 P1 列明未完成。
