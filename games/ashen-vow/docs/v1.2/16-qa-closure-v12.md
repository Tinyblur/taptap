# 《余火誓约》v1.2「爽快远征版」· QA 修复轮复验与关闭报告（Wave3 终验）

> **P2 收尾后更新（2026-12-22）**：H5 `99f75ec`/`163607d` 关闭 BUG-V12-09（`adSimMode` 移除+构建静态门禁）与 BUG-V12-12（入口红点+`save.ui.campSeen` 持久化），最终候选包更新为 **239,346 B / SHA-256 `8ca79d02a00440c6aff2eb7455411ef8510d69d0a217614d6d72fc17617f3e0c`**；lead 已独立复跑 unit 216/216、v12-flows 21/21、store-v12 35/35、build 校验，H5 证据见 `tests/qa/v12/h5-p2-*`。详见 `18-final-status-v12.md`；本报告 P0=0/P1=0 结论不变。


- 版本：v1.2（代号 `ashen-vow-v1.2`）
- 角色：QA 测试工程师（独立复验；**只改 QA 文档与测试证据**，未改 `src/`、`tests/e2e/`、`tests/unit/`、`release/`、平台后台）
- 日期：2026-12-22（Asia/Shanghai）
- 仓库工作树：`/Users/tinyblur/orca/projects/taptap`（路径相对仓库根）
- **复验基线**：代码 `3280891`（HEAD `f13a80b`/`a2fd222`；`3280891` 之后仅有文档 commit，`git diff 3280891..HEAD -- src index.html css tests/e2e tests/unit scripts release` 为空，源码/测试/候选包未再变化）
- **最终候选包**：`games/ashen-vow/release/taptap-v1.2/ashen-vow-h5-v1.2.zip` **238,381 B** / SHA-256 **`2c7e77772770c6f29e93c0f39dfba5d0decd021bea29c3b172fdf7cfe8c0e579`**；`build-info.json` 一致（23 文件，`excluded:["src/core/mock-ad.js"]`）；`unzip -t` 无错；临时副本 `build-taptap-v1.2-package.js --check-archive` exit 0（重建 zip 因时间戳哈希 `4b7aa601…` 不同，解压内容 `diff -qr` 与仓库包完全一致，stage 一致）
- **旧归档未变**：`release/taptap-v1.1/ashen-vow-h5-v1.1.zip` = `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`；`release/taptap-store/ashen-vow-h5-store.zip` = `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`；旧 `build-store-package.js` 冻结保护 exit 1
- 关联文档：`docs/v1.2/07-qa-report.md`（完整验收报告与两轮证据）、`docs/qa-bug-list.md` v1.2 段、`docs/v1.2/13-fix-report.md`（H5/lead 修复报告）、`docs/v1.2/10-ued-review-v12.md`、`docs/v1.2/11-legal-final-v12.md`、`docs/v1.2/12-ops-copy-final.md`
- 证据：`tests/qa/v12/qa-wave3-*`（初始轮 `bbfb172`）、`tests/qa/v12/qa-fix-*`（修复轮 `47e045b`）、`tests/qa/v12/qa-final-*`（最终 `3280891` 受影响项复跑）、`tests/qa/v12/shots`、`tests/qa/v12/qa-fix-shots`（共 18 张截图）、探针脚本 `tests/qa/qa-v12-probe-*.js`
- 提交：`0dee34e`（QA 报告/缺陷清单/证据入库）+ 本关闭报告

---

## 0. 结论

**QA 终验结论：v1.2 通过独立内部验收（功能 P0 = 0、P1 = 0），可交付 lead 进入发布决策；不可对外宣称已提审/已上线/可提审。**

- 首轮验收（`bbfb172`）发现的 **5 类 P1 全部关闭**（BUG-V12-01 隐私政策 v1.0、BUG-V12-02 营地 UED P0-1、BUG-V12-03 战技 Lv 不可视、BUG-V12-04 征程卡状态/评级、BUG-V12-05 教学文案矛盾）；BUG-V12-06/07/08/10 与 BUG-V12-11 也已复验关闭；仅剩 **BUG-V12-09（`adSimMode` 死字段，P2）**、**BUG-V12-12（红点 partial，P2/P3）**、UED 增强项（OBS-V12-02，P2/P3）与法务已接受的时钟回拨观察（OBS-V12-01）。
- **未发现 v1.1 回归**：广告/隐私/死亡/复活/重燃/祝祷/首启 60s/20s 冷却/受击无敌/存档迁移/无广告通关均独立通过；`ad-flows` 71/71、`store-v11-smoke` 27/27、旧归档 19/19、旧构建冻结 exit 1、旧归档 hash 未变。
- **仍需平台门禁（不属于 QA 可单方面关闭）**：owner 对平台 H5 隐私声明口径（`no_processing` vs 含广告声明）的书面决策与留证、小游戏备案 46899 状态、平台预检/提审与商店页/截图/隐私文档四处更新、owner 上传/提审授权；另建议发布前清理 `adSimMode` 并补构建静态门禁、补红点 seen/入口（P2/P3）。
- **外部未验证（如实保留，不写成通过）**：真实 TapTap 宿主与广告填充/时长/`onClose`/`onError`、真机 iOS/Android/WebKit/安全区/多点触控、真机性能/发热、真人 60–90 分钟时长与手感、像素级视觉观感（已留 18 张截图供人工目视）。

---

## 1. 缺陷逐项状态（覆盖 BUG-V12-01~12 与 OBS）

| 编号 | 首轮级别 | 标题 | 最终状态（`3280891`） | 独立复验证据 |
|---|---|---|---|---|
| **BUG-V12-01** | P1（提审阻断） | 隐私政策仍 v1.0，缺 v1.2 本地数据与「签到/试炼与广告互不绑定」条款 | **Closed** | `qa-fix-probe-browser.log`（3 档 v1.1/签到/试炼/互不绑定均 true）、候选包 `index.html:340/370` v1.1 扫描、`qa-fix-store-v12-smoke.log` 35/35、`qa-final-store-v12-smoke.log` 35/35 |
| **BUG-V12-02** | P1（UED P0-1） | 营地 overlay、页签 32px、无吸底栏、内容区矮、667 首屏 2/6、无状态/火焰/红点 | **Closed**（P0 项） | `qa-final-probe-browser.log` 72/72（三档 `#screen-camp` 全屏、页签 6×44、吸底栏=1、6 卡 `data-state`/`data-selected`/`.rank-flames`、可见红点 2、锁定章不可进、ch1 可进）、`qa-final-probe-camp.log`、`qa-final-layout-audit.log` 101/101 |
| **BUG-V12-03** | P1（UED P0-2） | 8 战技无 `data-level`/`.lv-badge`/aria `LvN/5` | **Closed** | `qa-final-probe-browser.log`（三档 8 键 `data-level`、`.lv-badge` 8、aria 含 Lv/5 8/8） |
| **BUG-V12-04** | P1（UED P0-3） | 征程卡无 `data-state`/`data-selected`/评级火焰 | **Closed（P0 属性/徽章/选中）** | `qa-final-probe-browser.log`（6 卡状态/选中/火焰元素齐备）；独立详情抽屉/缩略图未做 → OBS-V12-02（不阻断） |
| **BUG-V12-05** | P1（UED P0-4） | 触屏教学「底部一排是闪避、格挡、重击」「2×4」与 L 形/4×2/3×3 矛盾 | **Closed** | `qa-final-probe-browser.log`（三档 config 文案为 L 形位置 + 「宽屏两排四列、小屏三列三行」） |
| **BUG-V12-06** | P2 | 签到限定重复发放缺「余火 80+技能结晶 4」 | **Closed** | `qa-final-probe-activities.log`（day3/day7 重复均发 souls 80 + shard 4，保留基础资源；5/6 通过，唯一失败为时钟回拨观察） |
| **BUG-V12-07** | P2 | PRD 补签「断签后 7 天内」与实现/运营文案不一致 | **Closed** | `qa-final-probe-activities.log`（gap 7 允许、gap 8/9 返回 `window_expired` 且不扣余火）；`qa-final-unit.log` 216/216（新增 7 天边界断言） |
| **BUG-V12-08** | P2 | 667×375 签到 7 格折成 4+3 两行 | **Closed** | `qa-final-probe-browser.log`（667 签到 7 格同一行） |
| **BUG-V12-09** | P2 | 候选包残留不可达 `adSimMode` 死字段/引用（`ui.js`/`storage.js`/`game.js`） | **Open（P2，未修）** | `13-fix-report.md` 如实列为未修；QA 包 grep 确认仍存在；无 UI/无行为/无法切换 Mock；**建议发布前清理并加构建静态门禁** |
| **BUG-V12-10** | P2 | 断签无中性提示、补签禁用原因不可见 | **Closed** | `qa-fix-probe-signin-ui.js` 复核：「连续签到已中断，明日重新开始第 1 天；已获得的限定奖励会保留。」+「余火不足，需要 200 余火」（禁用原因可见），无广告/付费按钮；`ui.js:1356/1358` 静态核查 |
| **BUG-V12-11** | P2（新，修复轮发现） | 修复轮 `47e045b` 营地内容区 198/183/504 低于 UED 242/231/552 | **Closed** | `qa-final-probe-camp.log`：`3280891` 后实测 **244/229/558**（目标 242/231/552，±2px/±6px 内）；667 首屏 4/6 卡可滚动；`qa-final-probe-browser.log` 72/72 |
| **BUG-V12-12** | P2/P3（新） | 红点仅 6 页签（新鲜档可见 2），标题/HUD 营地入口红点与 `seen` 持久化未做 | **Open（P2/P3，非阻塞）** | `qa-final-probe-browser.log`（可见红点 2）；`13-fix-report.md`（P1-1 部分修复）；不闪烁、不阻断 |
| **OBS-V12-01** | P3（法务已接受） | 本地时钟回拨可重复领第 1 天奖励（先领 12/10 再改 12/9 可再领 day1，totalDays+1） | **观察保留（不修复）** | `qa-final-probe-activities.log`；仅虚拟资源、无联网/现金/付费；按法务 `04-compliance-v12.md §2.2` 接受为单机边界 |
| **OBS-V12-02** | P2/P3 | UED 其余增强项：武器 4 行属性对比/预览、外观二级切换/「限定」角标/预览、章节详情抽屉/缩略图、667 顶部区域条收窄、旧 CSS 清理、战技面板下一级效果提示 | **未做/部分（不阻断）** | `13-fix-report.md §2` 如实列出；建议后续小版本 |
| **OBS-V12-07** | P3（外部） | 真实宿主/广告填充/时长/onClose/真机/平台审核/隐私声明/真人时长/视觉观感 | **外部未覆盖（保持）** | 本机无真机/宿主/平台后台；headless + fake tap 仅证协议与降级；已留 18 张截图 |

> 结论：BUG-V12-01~08、10、11 均 **Closed**；BUG-V12-09（P2）、BUG-V12-12（P2/P3）、OBS-V12-01/02/07 保留。

---

## 2. 修复轮与最终基线复跑结果（真实输出）

### 2.1 `47e045b` 全量复跑（12 项必跑全部符合预期；未受 `3280891` CSS 4 行 UI 影响的项沿用）

| 命令 | 结果 | 证据 |
|---|---|---|
| `node --test tests/unit/*.test.js` | **216/216 pass**，fail 0 | `qa-fix-unit.log` |
| `node tests/qa/sim-playthrough.js` | `victory=true`、`allCleared=true`、deaths 0、kills 51、136.5s、6 章 A/A/S/A/S/S、8 技能/5 武器、终 Boss 330/phase2 | `qa-fix-sim.log` |
| `node tests/e2e/playthrough.js 1280 720 0 granted` | `verdict=true`、skills8、allCleared、0 广告请求/点击、boot123、fps58、kills51、deaths0、0 错误 | `qa-fix-pt-desktop.log` |
| `node tests/e2e/playthrough.js 844 390 1 declined` | `verdict=true`、skills8、allCleared、boot110、fps60、kills51、deaths0、0 错误 | `qa-fix-pt-mobile.log` |
| `node tests/e2e/v12-flows.js` | **14/14** | `qa-fix-v12-flows.log` |
| `node tests/e2e/ad-flows.js all` | **71/71**（含隐私 v1.1 与签到/广告解耦断言） | `qa-fix-ad-flows.log` |
| `node tests/e2e/layout-audit.js` | **101/101** | `qa-fix-layout-audit.log` |
| `node tests/e2e/perf-mobile.js` | **29/29**；avg 60.2–60.5、minBucket 全 60、frameMsAvg 16.7 | `qa-fix-perf-mobile.log` |
| `node tests/e2e/store-v12-smoke.js` | **35/35** | `qa-fix-store-v12-smoke.log` |
| `node tests/e2e/store-v11-smoke.js` | **27/27** | `qa-fix-store-v11-smoke.log` |
| `node tests/e2e/store-smoke.js` | **19/19** | `qa-fix-old-store-smoke.log` |
| `node scripts/build-store-package.js` | **exit 1（冻结保护预期）** | `qa-fix-old-build-guard.log` |
| `node scripts/build-taptap-v1.2-package.js --check-archive` | exit 0（23 文件/238,307 B/旧归档 unchanged） | `qa-fix-build.log` |

### 2.2 `3280891` 受影响项复跑（最终候选包 `2c7e7777…`，238,381 B）

| 命令 / 探针 | 结果 | 证据 |
|---|---|---|
| `node --test tests/unit/*.test.js` | **216/216 pass**，fail 0 | `qa-final-unit.log` |
| `node tests/e2e/v12-flows.js` | **14/14** | `qa-final-v12-flows.log` |
| `node tests/e2e/layout-audit.js` | **101/101** | `qa-final-layout-audit.log` |
| `node tests/e2e/perf-mobile.js` | **29/29**；1280 60.2–60.3；844 59.7–60.4（minBucket 56/60，≥55 且桶≥50）；frameMsAvg 16.7 | `qa-final-perf-mobile.log` |
| `node tests/e2e/store-v12-smoke.js` | **35/35** | `qa-final-store-v12-smoke.log` |
| `node tests/e2e/playthrough.js 844 390 1 declined` | `verdict=true`、skills8、allCleared、0 广告、boot111、fps60、kills54、deaths0、0 错误 | `qa-final-pt-mobile.log` |
| `node scripts/build-taptap-v1.2-package.js --check-archive` | exit 0；23 文件/238,381 B/旧归档 unchanged；重建解压内容与仓库包 `diff -qr` 完全一致 | `qa-final-build.log` |
| 独立核心探针（QA 自写） | **78/78** | `qa-final-probe-core.log/json` |
| 独立浏览器三档探针 | **72/72**（`#screen-camp` 全屏/页签 44/吸底栏/6 卡状态/火焰/红点、Lv 角标 8/8、教学无矛盾、667 签到一行、隐私 v1.1、右侧 8 键 ±0px/CORE 零交集/L 形/零重叠/真实点击施放、死亡重燃/隐私三态回归、三档 0 错误） | `qa-final-probe-browser.log/json` |
| 独立广告策略边界探针 | **7/7**（首启 59999/60000、冷却 19999/20000、run 4/5、Boss 2/3、Boss 重燃 2+1、守护 2、祝祷 1、无 consent/no host） | `qa-final-probe-ads.log/json` |
| 独立活动边界探针 | **5/6**（重复奖励双发、补签 gap7/gap8、同日重复、奖励仅虚拟资源均过；唯一失败为时钟回拨 OBS-V12-01） | `qa-final-probe-activities.log/json` |
| 营地尺寸独立测量 | 844：body **244**（目标 242）、6/6 首屏、页签 6×44；667：body **229**（目标 231）、4/6 首屏、页签 6×44；1280：body **558**（目标 552）、6/6 首屏、页签 6×44；面板=视口、无横向溢出 | `qa-final-probe-camp.log` |

> `3280891` 仅改动营地 CSS/4 行 UI/候选包；未受影响的 `47e045b` 同源项（桌面 1280 通关、ad-flows、store-v11、旧 store、旧构建冻结）未重跑，沿用 §2.1 结果。所有命令均在源码一致临时副本 `/tmp/qa-v12-final` 运行（`diff -qr` 核对与仓库一致），串行执行、端口清理。

### 2.3 v1.1 不回归独立确认

- 广告三入口/20s 冷却/每局 5·Boss 2+1/守护 2/祝祷 1/首启 60s 双口径/450ms 防误触：`ad-flows` 71/71 + 独立策略探针 7/7；受击无敌 0.60s/连击/破防/处决/余温随单测 216/216 通过。
- 死亡面板重燃+携带余火三按钮首屏/`#death-sub` 隐藏/单横幅：三档浏览器探针通过；隐私政策三态同步通过。
- 旧归档 `e2b17244…`/`95018b24…` 未变，旧构建冻结 exit 1；候选包无 `mock-ad.js`/Mock/本地测试/测试开关/`window.AshenVow`/`AV_STORE_RELEASE_QA`/`setting-ad-mode`/「10 秒」；包内 0 个 `fetch/XMLHttpRequest/WebSocket/Beacon`；旧归档与 v1.1 归档 hash 独立复核一致。
- 存档 v1/v2→v3 迁移：独立核心探针 78/78（不同意键/广告计数/首启/统计/旧进度丢失，幂等，不补签到限定；损坏回退默认）。

---

## 3. 合规 / 奖励核对

- **全部奖励为游戏内虚拟奖励**（余火、4 种材料、技能结晶、皮肤、特效、武器、技能解锁）：签到/试炼/新手计划/章节首通/成长升级/补签（仅余火 200）均为游戏内资源或外观，无实物/现金/红包/抽奖/概率/付费/内购/兑换码/网赚；候选包扫描命中均为否定/披露句。
- **广告/付费不参与解锁与升级**：`progression` 不读 ads/consent（探针任意 ads 值不解锁）；活动页无广告按钮；拒绝同意后签到/试炼/成长可用且 fake tap 调用 0。
- **离线本地**：仅 `localStorage`、本地日期、无网络 API、无个人信息/排行榜/账号；本地时间回拨按法务 §2.2 接受为单机边界（OBS-V12-01）。
- **隐私政策 v1.1**：游戏内与候选包均已升版并披露 v1.2 本地数据及「签到/试炼/首通/成长与广告互不绑定」条款（BUG-V12-01 关闭）；平台侧隐私声明口径待 owner 决策留证。

---

## 4. 可交付性与仍需门禁

**可交付 lead**：
- 代码 `3280891`、候选包 `2c7e7777…`（238,381 B）通过 QA 独立内部验收：功能 P0=0、P1=0；首轮 P1 全部修复并经独立复验关闭；v1.1 不回归；候选包无 Mock/无后门/无网络 API/旧归档 hash 不变；构建校验通过。
- 建议交付内容：本关闭报告 + `07-qa-report.md` + `docs/qa-bug-list.md` v1.2 段 + `tests/qa/v12/qa-*` 证据/截图，供 lead 做发布决策与后续平台流程。

**仍需平台门禁（QA 不能代关）**：
1. owner 对平台 H5 隐私声明口径（`no_processing` 或含 TapTap 激励视频说明版本）的书面决策与留证；游戏内/商店页/开发者中心/隐私文档四处文本一致。
2. 小游戏备案 46899 状态、平台预检（`blockers=[]`/`preaudit_status=passed`）、商店页/公告/FAQ/截图视频按运营终稿 v1.2 更新并回读。
3. owner 上传/提审授权；提交后只按平台回执写「审核中」，不得提前宣称已过审/已上线。
4. 建议发布前：清理候选包 `adSimMode` 死字段并在构建静态门禁加检查（BUG-V12-09，P2）；补红点 `seen`/标题与 HUD 营地入口（BUG-V12-12，P2/P3）；按 lead/PM 排期 UED 增强项（OBS-V12-02）；真机/真实宿主联调与真人试玩（OBS-V12-07）。

**最终判定**：**通过 QA 独立内部验收（P0=0、P1=0），可交付 lead；不具备对外宣称已提审/已上线/可提审的条件（外部平台门禁 + 剩余 P2 未闭环）。**

---

*本报告基于 QA 在 `bbfb172`（初始）、`47e045b`（修复轮）、`3280891`/`f13a80b`（最终）上的独立真实运行；证据见 `games/ashen-vow/tests/qa/v12/qa-wave3-*`、`qa-fix-*`、`qa-final-*` 与截图目录；最终候选包以 `2c7e77772770c6f29e93c0f39dfba5d0decd021bea29c3b172fdf7cfe8c0e579`（238,381 B）为准。*
