# 《余火誓约》v1.2「爽快远征版」· Wave3 修复与复验报告（Lead）

- 基线：H5 首轮交付 `00a8f76`（核心 `11c9ba1`、测试 `d090c0a`、候选包 `cf63b8f`）；UED 走查 `43600a1`；运营终稿 `e9a95bc`；法务终审 `9f92074`。
- 本轮修复执行：lead（因 H5 持久 Bot 修复轮上下文失败 `outcome=failure`，由 lead 直接完成；修复前已 `git pull --ff-only`，未覆盖其他角色文档/旧归档）。
- 范围：仅 `games/ashen-vow/` 源码、测试、候选包、实现/修复文档；未上传 TapTap、未提审、未改平台后台。
- **P2 收尾补记（H5 研发续做 `99f75ec`）**：关闭法务 P2-5（`adSimMode` 死字段/死 UI + 构建静态门禁）与 UED P1-1 剩余项（标题/HUD/暂停入口红点 + `save.ui.campSeen` seen 持久化）；最终候选包更新为 **239,346 B / SHA-256 `8ca79d02a00440c6aff2eb7455411ef8510d69d0a217614d6d72fc17617f3e0c`**（详见 §6；`2c7e7777…` 为 P2 收尾前基线）。

## 1. 已关闭：法务终审（11-legal-final-v12）

| 项 | 状态 | 修复与证据 |
|---|---|---|
| P1-1 隐私政策仍 v1.0 | **已修复** | `index.html` 游戏内隐私政策升 **v1.1**（更新/生效 2026-12-22）：新增 v1.2 本地数据（`progress.chapters/signIn/trials/activities`、材料/武器/皮肤/技能/特效等级）、「签到/试炼/首通/成长与广告互不绑定，不看广告也可参与/领取/通关」条款、本地日期不联网校验条款、历史版本说明；同意弹窗「本地游玩」补签到/活动本地保存说明；候选包重建后同源。`store-v12-smoke` 新增 v1.1/新字段断言通过；`ad-flows` 隐私全文断言已更新为 v1.1。 |
| P2-1 运营文案错字/口径 | **已修复** | 运营 `e9a95bc` 修订 05-ops，并产出 `12-ops-copy-final.md`（七日签到、不看广告也可完整通关、八战技、7 天补签口径、商店/公告/FAQ 终稿）。 |
| P2-2 断签/余火不足原因不可见 | **已修复** | `ui.js` 活动页新增中性断签提示「连续签到已中断，明日重新开始第 1 天；已获得的限定奖励会保留」，补签按钮禁用时显示「余火不足，需要 200 余火」/本周已补签/超过 7 天期限原因；toast reasonMap 补齐 `window_expired`。 |
| P2-3 补签 7 天窗口未实现 | **已修复** | `activities.js`：`signInStatus` 增加 `gapDays`/`makeupWindow`/`makeupExpired`/`makeupReason`，`makeupSignIn` 对 `gap > 7` 返回 `window_expired` 且不扣余火；单测覆盖第 7 天允许/第 8 天拒绝边界。 |
| P2-4 重复限定奖励不一致 | **已修复** | `activities.js` `applyRewards`：已拥有第 3 天特效或第 7 天皮肤时，同一奖励只发一次替代「余火×80 + 技能结晶×4」（保留当日基础资源）；单测断言余火/结晶数值。 |
| P2-5 候选包 `adSimMode` 死引用 | **已修复（H5 `99f75ec`）** | 从 `storage/game/ui/index.html` 彻底移除，旧档字段忽略丢弃；构建静态门禁新增 `/adSimMode/`；`ad-flows`/`store-v12-smoke` 断言通过（详见 §6）。 |
| P3-1 同意弹窗本地数据摘要 | **已修复** | 同意弹窗「本地游玩」补「签到/活动进度仅保存在本机浏览器存储」。 |

## 2. 已关闭：UED 走查（10-ued-review-v12）

| 项 | 状态 | 修复与证据 |
|---|---|---|
| P0-1 营地非全屏/页签 32px/无吸底栏/667 首屏仅 1 章 | **已修复** | `index.html`/CSS/UI：`#screen-camp` 全屏营地（100vw×100dvh）、顶栏 44/48/56、6 页签 `min-height:44px`、新增吸底 `#camp-actionbar`（≥52/56，含当前页签主操作按钮 ≥44）、内容区自适应滚动；征程 6 卡紧凑 3×2（844/1280）/2×3（667）；`layout-audit` 新增全屏/页签≥44/吸底栏/按钮≥44/首屏可见章节断言通过。 |
| P0-2 战技按钮无 Lv 标记/data-level/aria | **已修复** | `updateHUD` 按 `Progression.getSkillLevel` 写 `data-level`、`.lv-badge`（LvN/5 或 MAX）、`.is-max` 金边、底边进度条、aria 含 `LvN/5`（锁态亦带 Lv1/5）；`layout-audit` 三档断言 8 键通过。 |
| P0-3 征程卡缺 data-state/选中/评级火焰 | **已修复** | `_campJourneyHtml` 写 `data-state=locked/open/cleared`、`data-selected`、`.rank-flames` 3 火焰（S=3/A=2/B=1）、首通余火/首通状态、章节主题色渐变卡面；点击卡片选中并高亮；`layout-audit` 断言通过。 |
| P0-4 触屏教学与最终布局矛盾 | **已修复** | `config.tutorial.touchLines` 改为 L 形动作组（闪避/重击/格挡位置）+ 八个战技「宽屏两排四列、小屏三列三行」，删除「底部一排」「2×4」；`layout-audit` 新增无矛盾断言通过。 |
| P1-1 红点/可领取提示 | **已修复（H5 `99f75ec`）** | 6 页签 `.red-dot` + 标题/HUD/暂停菜单营地入口红点；`save.ui.campSeen` 按可行动状态 key 持久化，访问/关闭/操作后写 seen，刷新保持；`v12-flows` 新增 7 条断言通过（详见 §6）。 |
| P1-5 667 签到掉成 4 列两行 | **已修复** | CSS 覆盖为 7 列一行；`layout-audit` 新增 7 格同一行断言通过。 |
| P1-2/P1-3/P1-4/P1-6 | **未做/部分** | 章节详情抽屉/缩略图（已做主题渐变卡面，无独立详情）、武器 4 行属性对比/预览、外观二级切换/限定角标/预览未做；列后续小版本。 |
| P2 清理项 | **部分** | 「池 余火」→「首通余火」已改；旧 CSS 规则未删（后置覆盖生效）、667 zone-banner 未收窄、战技下一级效果文案未加；`perf-mobile` 日志标题已更新为 v1.2/8 技能。 |

## 3. 复验结果（lead 实跑，2026-12-22）

| 检查 | 结果 |
|---|---|
| `node --test tests/unit/*.test.js` | **216 / 216 通过**（新增补签 7 天窗口/重复奖励双发测试） |
| `node tests/qa/sim-playthrough.js` | exit 0：6 章全 cleared（ch1 A / ch2 A / ch3 S / ch4 A / ch5 S / ch6 S），中 Boss 熔炉守卫/影缚骑士/霜影骑士/终 Boss 330 phase2 全通过 |
| `node tests/e2e/v12-flows.js` | **14 / 14 通过**（含营地 6 页签、武器/技能升级、皮肤/特效、签到、试炼、章节选择/首通/下一章） |
| `node tests/e2e/layout-audit.js` | **101 / 101 通过**（三档全屏营地/页签44/吸底栏/首屏章节卡/签到一行/Lv 角标/教学无矛盾/右侧8键/死亡重播/隐私） |
| `node tests/e2e/ad-flows.js all` | **71 / 71 通过**（含隐私 v1.1 全文与签到/广告解耦条款；广告全矩阵不回归） |
| `node tests/e2e/store-v12-smoke.js` | **35 / 35 通过**（候选包隐私 v1.1/无 Mock/无后门/旧归档 hash 不变/fake window.tap 复活） |
| `node tests/e2e/perf-mobile.js` | **29 / 29 通过**；844×390 dpr2 采样 avgFps 60.2–60.4（目标≥55/60），无页面错误 |
| `node scripts/build-taptap-v1.2-package.js --check-archive` | 23 文件；zip `ashen-vow-h5-v1.2.zip` **238,381 B**、SHA-256 **`2c7e77772770c6f29e93c0f39dfba5d0decd021bea29c3b172fdf7cfe8c0e579`**；v1.1 zip `e2b17244…` 与旧商店 zip `95018b24…` 均未变 |
| 桌面/移动无广告 playthrough | lead 以 180s 外部 timeout 复跑时未跑完（脚本需 ~200s+，非失败；QA 已在临时副本独立跑完并记录）；建议 QA 终验用 ≥300s 复核 |

## 4. 最终候选包与发布边界

- 候选包：`release/taptap-v1.2/ashen-vow/`（23 文件）+ `ashen-vow-h5-v1.2.zip`（238,381 B，SHA-256 `2c7e77772770c6f29e93c0f39dfba5d0decd021bea29c3b172fdf7cfe8c0e579`）+ `build-info.json` + `README.md`。
- 旧归档未动：v1.1 zip `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`；旧商店 zip `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`。
- **平台侧未做**：本轮未上传 TapTap、未提审、未改平台后台；平台 H5 隐私声明 `no_processing` 是否更新仍需 owner 明确决策；商店截图/视频仍为旧素材（`12-ops-copy-final.md` 已列重拍建议）；小游戏备案 `filing_id=46899` 状态以平台回执为准。
- 结论：代码/候选包维度的法务 P1-1 与 UED P0 四项、运营 P2-1 已关闭；剩余 P2/P1 非阻断项已如实列出；可进入 QA 终验与 owner 发布决策（未授权前不上传/不提审）。

## 5. 法务关闭后遗留 P2-6 文档同步（2026-12-22 19:2x）

- 已修正 `05-ops-events-v12.md` 与 `12-ops-copy-final.md`：补签统一为「断签后 7 天内可补签 1 次/自然周，消耗余火 200；超过 7 天不可补签」，删除「不限制 7 天窗口/不写 7 天内」过期说明，FAQ/规则/要点同步；`12-ops-copy-final.md` 候选包 hash 更新为最终 **238,381 B / SHA-256 `2c7e77772770c6f29e93c0f39dfba5d0decd021bea29c3b172fdf7cfe8c0e579`**；QA 报告第 114 行旧 hash 描述补注为 `47e045b` 时点 + `3280891` 最终值。
- 法务 P1=0/P2-2/3/4/P3-1 已关闭；P2-6 本次关闭；仅余 P2-5 `adSimMode` 死字段（P2，不阻断）与平台门禁待 owner。


## 6. P2 收尾（H5 研发续做，2026-12-22，commit `99f75ec`）

> 基线：lead 修复轮 `3280891` + QA 关闭报告 `16-qa-closure-v12.md`（P0=0/P1=0，遗留 BUG-V12-09/BUG-V12-12）。H5 研发仅改允许范围源码/测试/候选包/`06-implementation.md`/本报告，未改其他角色文档、旧归档、QA 证据。

### 6.1 关闭项
- **法务 P2-5 / QA BUG-V12-09（`adSimMode` 死字段/死 UI）**：`src/core/storage.js` 删除 `AD_SIM_MODES` 与 `settings.adSimMode`（默认设置 `{sound,haptics,asylum}`，旧档字段加载时忽略丢弃）；`src/game/game.js` 默认 settings 清理；`src/ui/ui.js` 删除 `applyAdModeToService`、`#setting-ad-mode` 缓存/监听/渲染；`index.html` 删除 `#setting-ad-mode-wrap` 设置行；`scripts/build-taptap-v1.2-package.js` 静态门禁新增 `/adSimMode/`。真实 TapTap 服务与开发 Mock 行为不变（Mock 默认完整观看，单测仍可直接传 mode 验证失败/取消）。
- **UED P1-1 / QA BUG-V12-12（红点）**：存档新增 `ui: { campSeen: {} }`（默认/迁移/白名单归一化）；`ui.js` 以可行动状态 key 与 seen 比较，切换页签/关闭营地/执行营地操作/进入章节或试炼时写入 seen 并保存；标题 `#btn-title-camp`、HUD `#btn-camp-hud`、暂停 `#btn-pause-camp` 增加 `.red-dot` 入口红点（绝对定位不改变尺寸与命中区）；新鲜档显示 2 个页签红点（征程/活动）+ 3 处入口红点，访问/关闭后清除，刷新保持。
- 文档：`docs/v1.2/06-implementation.md` 顶部补记 + §11 记录 P2 收尾与测试结果。

### 6.2 真实测试（日志 `tests/qa/v12/h5-p2-*`）
| 命令 | 结果 |
|---|---|
| `node --test tests/unit/*.test.js` | **216/216 pass**（含 adSimMode 丢弃、ui.campSeen 归一化） |
| `node tests/e2e/v12-flows.js` | **21/21 pass**（新增 7 条红点/seen/刷新持久化断言） |
| `node tests/e2e/ad-flows.js all` | **71/71 pass**（设置行/选择器不存在且存档无 adSimMode；广告矩阵不回归） |
| `node tests/e2e/layout-audit.js` | **101/101 pass** |
| `node tests/e2e/store-v12-smoke.js` | **35/35 pass**（候选包无 adSimMode/无设置行/无 Mock/旧归档未变） |
| `node tests/e2e/store-v11-smoke.js` | **27/27 pass** |
| `node tests/e2e/perf-mobile.js` | **29/29 pass**；1280×720 标题 60.7 / 8 技能 60.1 / BossP2 60.2；844×390@dpr2 待机 60.5 / 8 技能 60.2 / BossP2 59.8（minBucket 60/60/56） |
| `node tests/qa/sim-playthrough.js` | 6 章全 cleared（A/A/S/A/S/S）、victory=true、deaths=0、8 技能、allCleared=true、终 Boss 330/phase2 |
| `node tests/e2e/playthrough.js 1280 720 0 granted` | verdict=true、skills8=true、allCleared=true、adRequests=0、fps=58、无页面错误 |
| `node tests/e2e/playthrough.js 844 390 1 declined` | verdict=true、skills8=true、allCleared=true、adRequests=0、fps=60、无页面错误 |
| `node scripts/build-taptap-v1.2-package.js --check-archive` | exit 0；23 文件；zip **239,346 B**、SHA-256 **`8ca79d02a00440c6aff2eb7455411ef8510d69d0a217614d6d72fc17617f3e0c`**；v1.1 zip `e2b17244…`、旧商店 zip `95018b24…` 未变 |

### 6.3 仍未做（非阻塞，后续小版本）
- UED P1-2/P1-3/P1-4/P1-6：章节详情抽屉/缩略图、武器 4 行属性对比/预览、外观二级切换/限定角标/预览、旧 CSS 清理/667 zone-banner 收窄/战技下一级效果提示（P2 清理项部分）。
- 外部门禁：平台隐私声明口径 owner 决策、小游戏备案 46899、平台预检、商店页/截图/隐私四处同步、owner 上传/提审授权；真机/真实 TapTap 宿主/真人时长未验证；本轮未上传、未提审、未改平台后台。
- QA 关闭报告 `16-qa-closure-v12.md` 的基线候选包 `2c7e7777…`（238,381 B）已被本次 `8ca79d02…`（239,346 B）取代，建议 QA 快速复验并更新 hash 后关闭 BUG-V12-09/12。
