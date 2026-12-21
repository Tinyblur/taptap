# 《余火誓约》v1.1「爽快觉醒版」· UED 实现走查与 UX 复核报告（Wave 3）

| 项 | 内容 |
|---|---|
| 版本 | v1.1（开发代号 `ashen-vow-v1.1`） |
| 日期 | 2026-12-21 |
| 角色 | UED交互设计师（发起/验收：lead） |
| 走查基线 | 源码/候选包：`f0f87fc`（`研发: 修复 BUG-V11-01/02，重建 v1.1 候选包`）；文档：`52cd6b1`/`8097f68` 期间（`01-prd.md`、`02-ued-mobile-controls.md`、`03-art-vfx.md`、`04-compliance-ads.md` r2、`06-implementation.md`、`07-qa-report.md`、`08-compliance-final.md`）。源码自 `f0f87fc` 后无改动；候选包 `185,473 B / SHA-256 95825893…6eb3a`。 |
| 允许修改 | 仅新增本文件 `games/ashen-vow/docs/v1.1/10-ued-final.md`；未改源码、样式、测试、候选包、其他角色文档或旧归档 |
| 依据 | 对照 `02-ued-mobile-controls.md`（下称 UED 规范）逐项核查 `index.html`、`css/style.css`、`src/ui/input.js`、`src/ui/ui.js`（只读） + 真实日志 `tests/qa/v11/qa-regress-*.log`（f0f87fc 修复回归，QA 独立实跑） + 本 Bot 在 `/tmp` 编写的只读 headless 探针（Chrome headless，844×390@dpr2 / 667×375@dpr2 / 1280×720，不写仓库） |
| 真实性声明 | 本报告中的「实测」来自上述真实日志或本 Bot 2026-12-21 实际运行的 headless 探针；**未做真机、未做真实 TapTap 宿主/广告填充、未做 WebKit/Safari 实测**。当前模型不支持图像输入，**本 Bot 未对截图做像素级/目视检查**（视觉观感请 lead/owner/QA 查看 `tests/qa/shots/audit-v11-*`、`ad11-*`、`qa-v11-*`），因此下文对视觉细节只做 DOM/CSS/计算样式结论，不评价美术质感。 |

---

## 0. 结论摘要

1. **主体验已按 UED 规范落地**：左侧常驻+左半屏浮动摇杆（112/128 底座、48/56 摇杆头、15% 死区、0.55–1 连续轴、120ms 回中、多点触控/异常归位）、右侧 72/84 暖金普攻主键（1.5×）+ L 形闪避/格挡/重击 + 底部 2×3 六战技（顺序/短名/色相/冷却环+整数秒/未觉醒锁态/精力不足瞬时抖动）+ 独立绿色饮药 + 交互胶囊、三档尺寸与安全区 CSS 公式、触屏零键帽、`data-input` 教学分流、设置隐私入口、同意弹窗等权两按钮与吸底操作栏、隐私面板单动态按钮/政策全文、死亡 450ms 防误触/重燃档/免费路径、祭坛祝祷入口与 450ms、广告入口隐藏/禁用矩阵，均可在源码与真实日志中复核。
2. **但发现 1 项 P0 交互阻断风险（必须修）**：`#joystick-zone` 宽度在 `#touch-controls` 尚隐藏时计算，JS 写入了错误回退值 `0.42×W`（844 为 354 而非 328；667 为 280 而非 239.5；1280 为 538 而非 532），导致**摇杆区在 667×375 盖住左列战技按钮（余烬斩/影袭）中心和约一半区域，在 844×390 盖住左缘 10px**；`elementsFromPoint` 顶元素为 `joystick-zone`、鼠标点击左列中心不施放技能（Chromium 真实触摸因 touch adjustment 仍能命中，但 WebKit/其他引擎无此调整的风险高）。根因是 `ui.js:818-831` 与 `css/style.css:876-879`。
3. **另有 3 项 P1（建议提审前修）**：① 重燃态+携带余火（3 按钮+横幅）时，667×375 / 844×390 死亡面板内容高 425px 超出视口，**免费「放弃并回祭坛」被裁切/需滚动**（667 仅露出 25px）；② 多处次级触控目标 <44px（HUD 图标/所有关闭 X 34×34 且无 44 hit 扩展；手机矮屏暂停菜单按钮 34；标题次级按钮 32；设置清档/完成 42）；③ 隐私面板「查看《隐私政策》全文」按钮与内容状态相反（默认正文已展开、`aria-expanded=true` 但文案写「查看」；点击会把正文收起，文案仍为「查看」）。
4. **P2 体验改进项 8 条**（余火殿堂触屏仍显示键位 chip、未觉醒首点未显示解锁条件、鼠标点摇杆切换 data-input、隐私小屏字号/两列长滚动、同意弹窗政策链接在折叠线下、设置→隐私返回路径、旧/硬编码 CSS、主键 9px 小标签），均为可执行、低成本改动，不阻塞核心验收。
5. **Owner 3 条反馈**：手游操控与六战技布局总体成立（除 667 左列遮挡必须修）、普攻与技能在 DOM/CSS 层级上区分明确、死亡动力机制完整且无广告路线实测可通关（sim `victory=true deaths=0`，桌面/移动无广告 0 广告事件通关）；仍需修 P0/P1 并做真机手感与截图目视确认。
6. **日志口径**：以 QA 修复回归（f0f87fc）为准：unit 188/188、ad-flows 69/69、layout-audit 24/24、perf-mobile 29/29、store-v11-smoke 27/27、旧 store-smoke 19/19、sim `victory=true/deaths=0`、playthrough 桌面/移动 `verdict=true`、QA 独立探针 102/102、56/56、10/10、8/8。但 layout-audit 的阈值与覆盖范围低于 UED 规范（暂停 34、设置 40、未测重燃态、未测 HUD icon/关闭 X 44 hit、未测 667 战斗按钮命中与摇杆区重叠），因此「24/24」不能覆盖本报告发现的 P0/P1。

---

## 1. 对照 UED 规范逐项核查表

> 结论口径：✅ 符合；⚠️ 部分符合/有偏差（见 §2）；❌ 不符合；⏳ 真机/未验证。证据中的「探针」为本 Bot 2026-12-21 在 headless Chrome 实际运行；「日志」为 `tests/qa/v11/qa-regress-*.log`（f0f87fc）。

### 1.1 左侧虚拟摇杆（UED §3）

| 项 | 结论 | 证据与说明 |
|---|---|---|
| 固定常驻底座 + 左半屏浮动触发；松手底座回常驻位 | ✅ | `index.html:84-91`、`src/ui/input.js:249-372`；探针：844/667 底座常驻 `(12,268)/(12,253)`（112×112，安全区 0），1280 `(16,576)`（128×128）；`pointerdown` 后 base 变为浮动原点 `translate3d`，松手清空 transform；`data-state=returning→idle`。 |
| 底座/摇杆头尺寸 112/48（手机）、128/56（桌面）；最大行程 40/46 | ✅ | `css/style.css:882-915`、`ui.js:150-153`（maxRadius 按 `innerHeight>=600` 取 46/40）；探针：844/667 底座 112、knob 48；1280 128/56；knob 位移 40px 与轴对应。 |
| 水平轴、死区 15%、`axis=±(0.55+0.45t)` 连续输出、满推 ±1 | ✅ | `input.js:286-299`；探针：844/667 拖 20px → `axis=0.7353`（`(20-6)/34` 公式吻合）、拖 40px → `axis=1`、knob `translate3d(40px)`；1280 40px → 0.931（R=46 下应然，46px 才到 1）；日志 ad-flows `5px→axis=0`、`40px→axis=1`。 |
| 松手回中 120ms；`returning` 状态 | ✅ | `input.js:373-405`、`css/style.css:930-931`；探针：`pointerup` 后 `axis=0`、state=`returning`、base/knob transform 清空；日志 ad-flows 同断言。 |
| 多点触控（摇杆+按钮互不干扰） | ✅ | `bindJoystick` 只认 `activePointerId`，按钮各自 pointer capture（`input.js:157-235`）；日志 ad-flows/perf：摇杆 axis=1 时第二指点普攻触发攻击、抬右指后摇杆保持 axis=1；本 Bot 探针未重跑多指（日志已覆盖）。 |
| pointercancel / lostpointercapture / blur / visibilitychange / pagehide 归零；`releaseAll` 清 `.is-down/.is-held` | ✅ | `input.js:118-135, 351-369, 373-405`；代码审阅确认；E2E 覆盖普通抬手；blur/cancel 由代码+单测（input.test.js 18）覆盖，本 Bot 未逐项重跑。 |
| 摇杆区不覆盖 HUD | ✅ | `css:876-880` top=`safe-t+64`（HUD 底约 54–62）；探针 HUD 高度 34（y8..42），zone top=64。 |
| 摇杆区不覆盖按钮/交互键、浮动底座不压战技栏 | ❌ **P0-1** | 运行时 `--joy-zone-right` 被 `ui.js:818-831` 写成回退值：844 zone 宽 **354**（应 328）、667 **280**（应 239.5）、1280 **538**（应 532），且 `#joystick-zone` `z-index:25`（`css:876-879`）高于无 z-index 的 `.ctrl-btn`。探针：667 `elementsFromPoint(余烬斩中心 279.5,287)` 首元素=`joystick-zone`、`影袭中心` 同；844 左列左缘 4px 处=`joystick-zone`；667 `mouseClick` 左列中心不施放（stamina 110/cd 0），Chromium `touchTap` 因 touch adjustment 仍施放（WebKit/真实 WebView 风险高）。浮动底座最大右沿：844 可达 346（战技左 344）、667 可达 272（战技左 255.5），会压住左列战技。详见 §2 P0-1。 |
| 摇杆四态视觉（idle/active/full/disabled）+ reduced-motion | ✅ | `css:882-931, 1143`；探针：满推 state=`full`、`.is-active`/`.is-full` 逻辑与代码一致；`prefers-reduced-motion` 关闭过渡；disabled 通过 `aria-disabled` + 隐藏 `#touch-controls`。 |

### 1.2 右侧战斗键位与三分辨率布局（UED §4）

| 项 | 结论 | 证据与说明 |
|---|---|---|
| 暖金 72/84 普攻主键（≥1.4× 标准键、剑斩弧+「斩」+「普攻」） | ✅ | `index.html:94-96`、`css:934-983`；探针 844/667 普攻 72×72（战技 48 → 1.5×），1280 84×84（战技 56 → 1.5×）；`data-primary="1"`、暖金渐变/切角/剑斩弧/「普攻」标签均在。小差异：标签字号 9px（规范建议 10–11px，见 P2-8）。 |
| 闪避/格挡/重击 48/56 L 形弧线；各带字形+小标签 | ✅ | `index.html:97-106`、`css:940-953`；探针坐标与 UED §4.2（安全区 0 平移后）完全一致：844 dodge(704,332)、heavy(704,278)、guard(772,254)；667/1280 同理零误差（四舍五入 ±1）。 |
| 底部 2×3 六战技；顺序/短名/色相/尺寸 | ✅ | `index.html:111-134`、`css:987-1007`；探针 6 键顺序 `ember_slash, flame_whirl, fire_lance, shadow_raid, skyfall, finale`、短名 余烬/回旋/炎枪/影袭/天陨/薪火、图标 烬/旋/枪/影/陨/薪、尺寸 48/56、位置与 UED 表一致；色相与 03-art/PRD 定稿一致（烬 `#ffb067`、旋 `#ff9a84`、枪 `#fff5cc`、影 `#c7b2ff`、陨 `#ffe07a`、薪 `#fff7df`）。 |
| 冷却环 + 整数秒 + aria-label 冷却秒数 | ✅ | `css:1009-1020`（conic-gradient `--cd-ratio`）、`ui.js:2010-2041`（`Math.ceil(cd)`、`aria-label`）；日志 ad-flows「已觉醒点击进入技能态、`.is-cooling`、整数秒、aria 含冷却秒数」。 |
| 未觉醒锁态（灰化+「未觉醒」+ aria-disabled） | ✅ | `css:1021-1028`、`ui.js:2018-2038`；日志 ad-flows 检查 `.is-locked`、lock 文案、aria 含「击败无冠者」、点击不耗精力不进攻击态。 |
| 精力不足仅按压瞬时抖动（不常驻） | ✅ | `ui.js:787-799`（pointerdown 加 `.is-nopower`，240ms 移除）、`ui.js:2044-2049`（`data-low-power` 静默标记，无动画）；CSS 无 `[data-low-power]` 强化样式（规范为可选，轻微）。 |
| 饮药独立生存列（绿色、×N、空瓶灰化） | ✅ | `index.html:107-109`、`css:952-953, 1032-1038`；探针 844 heal(646,332) 48×48、667(469,317)、1280(1046,648)，与 UED 表一致；`#flask-count`、`aria-label` 动态更新（`ui.js:2051-2055`）。 |
| 上下文交互胶囊（无键帽、居中悬浮战技栏上方 8/12px） | ✅ | `index.html:137-140`、`css:1048-1056`；探针隐藏时不可见；`computed bottom` 844/667=120px、1280=148px，与公式一致（安全区 0）；有目标时显示、无目标隐藏（`syncChrome`/`updateInteractPrompt`）。维护性：CSS 硬编码 `48px/56px/10px/16px` 而非 `--ctl-*`（P2-7）。 |
| 三分辨率坐标/安全区 CSS 公式 | ⚠️ | 控件坐标/尺寸在安全区 0 时与 UED §4.2（按安全区平移）逐项吻合；`env(safe-area-inset-*)` 已用于 `#touch-controls`、动作组、战技栏、交互胶囊与 `#joystick-base`。**但** headless 中 `env()` 恒为 0，844×390 的 `safe-l/r=44,safe-b=21` 真实偏移未在本环境观测（与实现报告 §6.7、QA OBS-V11-07 一致）；真机刘海/圆角需真机确认。摇杆区宽度 bug 见 P0-1。 |
| 控件两两不重叠、大控件不侵入中央 55% | ✅（静态）/ ❌（摇杆区与命中） | 日志 perf-mobile 29/29 确认三档 `joystick-base/attack/dodge/guard/heavy/heal/6 skill` 两两 0 重叠、在视口内、普攻 ≥1.4×、标准键 ≥44、放大控件在中央 55% 外；本 Bot 探针坐标复核一致。**但** perf 只测「常驻控件矩形两两」，未把 `#joystick-zone` 纳入重叠/命中测试（见 P0-1）。 |
| 横竖屏提示沿用 | ✅ | `ui.js:389-394` + `@media (orientation: portrait)` 保留；未在本轮重复旋转测试（日志未见失败）。 |

### 1.3 普攻 vs 战技区分、零键帽、教学分流（UED §5）

| 项 | 结论 | 证据与说明 |
|---|---|---|
| 分组标题「战技 / 生存」 | ✅ | `index.html:112-113`、`css:1040-1047`；竖排 9px，位置由 `calc` 推导；`aria-hidden`。 |
| 触屏控件/交互按钮无 `.keycap`、无字母键名 | ✅ | 探针 `#touch-controls .keycap,#interact-wrap .keycap` = 0；`index.html` 触屏区无 keycap；CSS `.keycap{display:none}` + `.light-btn .keycap{display:none}`。 |
| 键位只保留在桌面操作说明 | ⚠️ | 教学/帮助 `.key-grid` 在触屏隐藏（探针 `display:none`）、含 `Q/1/2/E/R/F`；解锁弹窗触屏文案「已加入战技栏 · 点击继续」（`ui.js:1385-1390`）。**但**余火殿堂技能卡仍显示 `.codex-key` 键位 chip（`ui.js:1819`、`css:621`），触屏未隐藏（P2-1）。 |
| 教学文案 `data-input` 触屏/桌面分流 | ✅ | 探针 844/667：`data-input=touch`、key-grid=none、文案「左侧摇杆…大剑斩…六个战技…绿色露…互动…」无键盘键位；1280：`keyboard`、key-grid=flex、桌面 6 技能键位。`input.js:57-64, 297-315`。 |
| 帮助/操作说明复用分流 | ✅ | `openOverlay('help')` → `populateTutorial(false)`，按当前 `inputType` 渲染；`_setInputType` 在面板打开时重渲染（`ui.js:180-183`）。 |
| 鼠标/键盘/触屏切换准确性 | ⚠️ | 桌面鼠标拖摇杆会把 `data-input` 从 keyboard 切到 touch（`input.js:311` 无 pointerType 判断；本 Bot 1280 探针复现 `keyboard→touch`），随后帮助/教学文案变为触屏说法（P2-3）。 |
| 点击未觉醒战技提示 | ⚠️ | 点击后 `player._deny('技能尚未觉醒')` → announce；按钮抖动 `.is-shake`；`aria-label` 含解锁条件（`unlock.short`）。但可见飘字未显示解锁条件（UED §5.3 建议首次提示条件），日志断言接受「击败无冠者|技能尚未觉醒」任一（P2-2）。 |

### 1.4 面板、广告入口与祭坛祝祷（UED §6）

| 项 | 结论 | 证据与说明 |
|---|---|---|
| 设置面板新增 `#btn-settings-privacy` 且可达隐私面板 | ✅ | `index.html:304-305`、`ui.js:755`；探针 844/667 `#btn-settings-privacy` 423/435×48，点击后 `overlay='privacy'`；关闭后回游戏（非设置，见 P2-6 可接受）。 |
| 同意弹窗两按钮等权、无默认聚焦/无默认同意 | ✅ | `index.html:514-521`、`css:1113-1120`；探针 844：两按钮同 `290×55`、667 同 `295×55`、1280 同 `285×55`，同一 `btn-consent-choice` 样式；`activeElement=BODY`；日志 ad-flows「同意按钮未默认聚焦」。 |
| 同意弹窗可读性/吸底/关闭视为未决定/拒绝 toast | ⚠️ | 按钮 ≥55、`.consent-actions` `position:sticky` 吸底且在 844/667 折叠线内（探针 y305/290）；关闭 X 34×34 无 44 hit（P1-2）；短屏正文/列表 12.5px（P2-4）；「查看《隐私政策》全文」链接在 844/667 位于折叠线下（y=415，需面板内滚动，P2-5）；关闭只 `hideConsent()` 不写 consent、下次启动重弹（符合）；拒绝 toast `declinedNote`（`ui.js:774`，日志通过）。 |
| 隐私面板触屏可读、单动态按钮、政策全文、撤回立即生效 | ⚠️ | 探针：`#btn-privacy-toggle` 48px（文案「撤回广告同意（关闭广告）」，未同意时「同意并开启激励视频」），`#btn-privacy-policy` 44px，顶部状态+按钮 sticky 首屏可见，政策全文可见且可滚动；`togglePrivacyConsent` 写 declined/释放实例/可重新开启（日志 ad-flows 通过）；政策文本与 04 §4.2 逐字一致（法务报告 E12：`PRIVACY_TEXT_MATCH=True`）。偏差：`#privacy-status` 实际 12px（旧 `css:551` 的 `12px !important` 覆盖了 v1.1 `css:1125` 的 13px）；短屏政策正文 12.5px（`css:1140`）；政策按钮文案/状态相反（**P1-3**）；844 两列使政策列仅 401px 宽、scrollH≈1682（P2-4）；关闭 X 34×34（P1-2）。 |
| 死亡面板文案/AD 标/奖励说明/免费路径 | ✅（常态）/ ⚠️（重燃态布局） | 源码与探针：`#btn-revive` 常规「观看激励视频 · 原地复活 / 完整观看后：恢复 60% 生命与满精力 + 2 秒无敌…」、重燃「观看激励视频 · 余火重燃（原地复活） / 回满生命与精力 + 3 秒无敌，清除敌方弹幕、落火与红圈判定…」；`AD` 标 30×22；守护按钮仅携带余火>0 显示且含具体余火数/每局 2 次；免费按钮「放弃并回祭坛」无 AD 标、`disabled=false`；`.death-foot` 含「完整观看激励视频后发放奖励，广告时长以平台为准」与上限；日志 ad-flows 69/69 覆盖文案/无 10 秒/无默认聚焦/失败不扣等。**重燃态+携带余火时面板溢出**见 P1-1。 |
| 450ms 防误触、无自动播放/默认聚焦 | ✅ | 死亡：`onDeath` arming→450ms armed（`ui.js:930-970`；探针 700ms `armed`、450ms 内禁用；日志 ad-flows「450ms 内点击不产生请求、未默认聚焦」）；祭坛：`_preparePanel` 设 `_bonfireArmAt=now+450`，探针 844 打开 70ms 时 `disabled=true/data-ad-armed=false`、590ms `disabled=false`，按钮位于休息(217)–祝祷(264)–淬火(323)之间，高度 55；`activeElement=BODY`。无自动 `showRewarded` 调用；代码无 `.focus(`/autofocus（法务扫描 E/M/N 系列）。 |
| 广告隐藏/禁用矩阵（未同意/撤回/无宿主/60s/商店隐藏，服务不可用禁用+原因） | ✅ | `ui.js:332-355 getAdStatus`：`storeRelease` 无 tap、`consent!=='granted'`、无宿主、`first_launch_gate`、`no_souls`、`not_at_altar` 均 `hidden:true`（不渲染）；不可用/冷却/上限 `hidden:false` + `config.ads.labels` 原因；`populateBonfire`/`updateDeathScreen` 按 `hidden` 加 `is-hidden`。日志 ad-flows 69/69 覆盖无宿主/拒绝/撤回/60s 隐藏、冷却/上限禁用原因；法务/QA 复核 C4-C6/P7/P10 通过。 |
| 祭坛祝祷 每周期 1 次/+15%/-10%/休息重置/放弃保留已用标记/广告复活保留 | ✅（功能）/ ⚠️（代码审阅） | 日志 ad-flows 69/69 覆盖：祝祷生效 +15%/×0.9、chip 可见、已用禁用+`blessingUsed`、休息清除并重置、不占复活/守护次数；说明：放弃回祭坛后增益消失但标记保留由实现报告 §6.10 与 QA 报告 P4 确认；本 Bot 未单独跑该分支（依赖 QA/单测）。 |
| 重燃态：`data-refire`、横幅、第 N 次、主文案/奖励 | ✅ | 探针（deathsThisJourney=2 再死）：`screen-death[data-refire="true"]`、`#death-refire-banner` 可见文案「余火重燃 / 第 3 次倒下 · 余火不灭 / 满血 · 满精力 · 3 秒无敌 · 清除弹幕/落火/红圈」、`#btn-revive.is-refire` 文本「观看激励视频 · 余火重燃（原地复活）」；日志 ad-flows 覆盖重燃 120 血/满精力/3.0s/清屏/Boss 保留/停手 2.0s/parryPressure 0/第 4–5 次仍重燃/第 6 次 run_limit。⚠️ 但 `#death-sub` 与横幅文字重复（P1-1 顺带修）。 |

### 1.5 可访问性、触控目标与可测点（UED §2、§8、§9）

| 项 | 结论 | 证据与说明 |
|---|---|---|
| 所有可点控件命中区 ≥44×44 | ❌ **P1-2** | 主战控件 48/72/84、死亡广告/免费 44–60、同意按钮 55、隐私 toggle 48/policy 44、设置隐私 48、教学关闭 46 均达标；但 HUD 图标（音效/殿堂/暂停）34×34 且无 44 hit 扩展（探针 +20px `elementFromPoint` 为 `game-canvas`）；`#btn-consent-close` 34×34（+20px 命中面板）；所有 `.close-x` 34×34；手机矮屏暂停菜单 5 个按钮高 34；标题次级按钮（余火殿堂/设置/隐私/新旅程）高 32；设置「清除存档/完成」高 42。 |
| `aria-label` 动态（冷却秒数/未觉醒/剩余药瓶/互动/广告） | ✅ | `ui.js:2010-2053, 1040, 1728`；探针：6 技能 aria 含状态+冷却/解锁条件、饮药剩余瓶数、`#btn-revive` aria 含「激励视频广告」；`#btn-guard` `aria-pressed` 随按住切换。 |
| 对话框语义/焦点/无默认聚焦 | ✅（无默认聚焦）/ ⚠️（无焦点管理/背景 inert） | 所有面板 `role=dialog/alertdialog` + `aria-modal` + `aria-labelledby`；探针 consent/death 打开 `activeElement=BODY`；未发现 `.focus()`。未实现焦点陷阱或 `inert` 背景（移动端可接受，键盘 Tab 可穿透到背景；P2 可选）。 |
| reduced-motion | ✅ | `css:833-835, 1143`；摇杆/按钮过渡与动画在 reduced-motion 关闭。 |
| 竖屏门 | ✅ | `#rotate-gate` + portrait media + `syncChrome` 保留；显示时 controls 隐藏（`playing` 不变）。 |
| 可自动化验证点覆盖 | ⚠️ | 现有 ad-flows/perf/layout 覆盖大量点；缺：三档 `elementFromPoint(skill center)` 命中、摇杆区 vs 战技/交互矩形重叠、重燃+携带余火死亡面板布局、HUD/关闭 X 44 hit、HUD/pause/title 触控目标、隐私政策按钮文案与正文状态一致、鼠标点摇杆不改 data-input、 altar 450ms arming 显式断言（本 Bot 探针补测）。 |

---

## 2. 实现与规范的偏差清单（P0 / P1 / P2）

> 分级针对「UED 规范/交互体验」：**P0**＝核心战斗交互阻断风险（必须修）；**P1**＝合规/关键流程体验问题（建议提审前修，改动小）；**P2**＝可接受的差异或可选优化。注：QA 功能验收结论为 P0=0/P1=0（功能/数据/降级全部通过），本表的 P0/P1 是 UED 走查发现的交互/布局问题，两者不矛盾。

### P0-1（必须修）摇杆区宽度回退值过大 → 覆盖左列战技并可能劫持点击

- **位置**：`src/ui/ui.js:818-831`（`onResize`：`init()` 时 `#touch-controls` 为 `display:none`，`#skill-grid.getBoundingClientRect().left` 返回 0 → `maxR=0.42*innerWidth` 写入 `--joy-zone-right`；控件显示后未重算）；`css/style.css:876-879`（`#joystick-zone` 宽度 `var(--joy-zone-right, …)` 与 `z-index:25`）；`ui.js:302-307 syncChrome`（只切换 `is-hidden`，未触发重算）。
- **实测证据**（本 Bot 探针，f0f87fc 源码，headless）：
  - 摇杆区宽度：844 **354**（规范/公式 328）、667 **280**（规范 239.5）、1280 **538**（规范 532）。
  - 667×375：`余烬斩` 中心 `(279.5,287)`、`影袭` 中心 `(279.5,341)` 的 `elementsFromPoint` 首位均为 `joystick-zone`；左列按钮 x `255.5..303.5` 被覆盖 `255.5..280`（约 51%）；`mouseClick` 左列中心不施放技能（stamina 110、cd 0、state idle）。844×390：左列 x `344..392` 被覆盖 `344..354`（10px，中心仍可用）；667 浮动底座最大右沿 `272`、844 `346`，分别探入战技栏 16.5px / 2px。交互胶囊 `z-index:31` 在 zone 之上仍可点，但区间被 zone 重叠。
  - 真实 CDP `touchTap` 在 Chromium 因 touch adjustment 仍命中按钮并施放（两个分辨率都 cd≈4.9）；但 WebKit/WKWebView 无该调整，TapTap iOS 宿主存在点击被 zone 吃掉的真实风险。
- **建议修复**（二选一，均 <5 行）：
  1. 不要写回退值：`onResize` 中仅当 `sgLeft > 0` 时写 `--joy-zone-right`（隐藏时保留 CSS 默认 `min(42vw, calc(50vw - (3*var(--ctl-btn) + 2*var(--ctl-gap))/2 - 16px))`，其值本就正确）；或在 `syncChrome()` 从隐藏切到显示时调用 `this.onResize()`；或在 `requestAnimationFrame`/`ResizeObserver` 中重算。
  2. 同时把 `#joystick-zone` 的 `z-index` 降到低于战斗按钮（如 `z-index:1`，按钮/战技组给 `z-index:2`），并把 zone 纳入 `perf-mobile.js`「操作区两两无重叠」和 `ad-flows` 的命中测试（`document.elementFromPoint(skillCenter)` 必须是该技能按钮或其子元素；三档均测）。
- **验收**：844/667/1280 的 `#joystick-zone.right` 分别为 328 / 239.5 / 532（安全区 0 时 328 / 239.5 / 532；844 无安全区时为 328，有安全区时按公式）；`elementFromPoint` 对 6 个战技中心与 `#btn-interact` 均返回按钮/子元素；鼠标+触控点击 667 左列中心均施放；摇杆区与全部常驻控件矩形无交集。

### P1-1（建议提审前修）重燃态+携带余火的死亡面板溢出，免费「放弃并回祭坛」被裁切/需滚动

- **位置**：`index.html:191-238`（重燃横幅 76px + 3 按钮 + footer）；`css/style.css:1069-1096`（banner、按钮高度）、`css:762-782`（`max-height:500` 压缩规则未处理 refire+3 按钮）；`ui.js:1000-1090 updateDeathScreen`（重燃态仍保留 `#death-sub`，与横幅重复「第 N 次倒下 · 余火不灭」）。
- **实测证据**（探针：`deathsThisJourney=2` 再死 + 携带 12 余火 → 重燃+守护+免费 3 按钮）：
  - 667×375：`.death-panel` y=8..368（client 高约 360），内容 `scrollHeight=425`；`#btn-give-up` y=350..394 → **超出视口 19px，仅顶部 25px 可见**；`.death-foot` y=399..425 完全在折叠线下。
  - 844×390：面板 y=8..382，`scrollHeight=425`；`#btn-give-up` y=350..394 → 超出视口 4px；`.death-foot` 折叠线下。
  - 对比：非重燃/无守护时给按钮底部约 310（667）可全见；QA `layout-audit` 的死亡用例是常态且未携带余火/未触发重燃，故 24/24 未发现。
- **影响**：恰在「第 3 次倒下·余火重燃」这一高情绪点，免费路径（法务要求始终可用、不被遮挡/不弱化）在 667/844 被裁切或需滚动；与 UED §6.1「375 高无需滚动即可见放弃按钮」不符。
- **建议修复**：
  - 重燃态隐藏重复副标题：`#screen-death[data-refire="true"] .death-sub { display:none; }`（省约 20–26px）；
  - `@media (max-height:500px)` 压缩重燃横幅：`padding:4px 10px; margin-bottom:4px;`、`.refire-badge{font-size:15px}`、`.death-refire-banner small{font-size:9px}`；`.death-actions{gap:4px}`；必要时 `.death-panel .btn-ad .btn-sub` 限制 2 行/字号 10.5px；
  - 或让 `.death-actions` 中 `#btn-give-up` 保持可见优先（如把 `.death-panel` 改为 `display:flex;flex-direction:column` 且 actions 不参与被裁切；或 `#btn-give-up` 在 ≤500 高度 sticky 底部）；
  - 加 E2E/布局断言：在 667×375 与 844×390 触发 `deathsThisJourney>=3` + `carriedSouls>0`，断言 `#btn-give-up` 的 `bottom ≤ innerHeight - safe-b` 且无需滚动可见、`.death-panel.scrollHeight ≤ clientHeight`（或至少 give-up 完整可见）。
- **验收**：上述两分辨率重燃+携带余火态下，`#btn-give-up` 完整在视口内且可点，广告按钮不低于 48/46，面板不出现文字重叠。

### P1-2（建议提审前修，低风险 CSS）多处次级触控目标 <44px，含 HUD 图标与关闭 X 无 44 hit 区

- **位置/实测**（探针 + 源码）：
  - HUD 三图标 `#btn-sound/#btn-codex-hud/#btn-pause` 34×34（`css:206-213`），无 `::after` 命中扩展；探针中心 +20px 命中 `game-canvas`；
  - `#btn-consent-close` + 所有 `.close-x` 34×34（`css:1107, 379`）；探针 consent 关闭按钮 +20px 命中面板而非按钮；
  - 手机矮屏（`max-height:500px`）暂停菜单 `.panel-actions.vertical .btn { min-height:34px }`（`css:792`）→ 探针 844/667 5 个暂停按钮均高 34；1280 为 42；
  - 标题次级按钮 `.title-row .btn` 矮屏 `min-height:32px`（`css:770`）→ 探针 844/667 71×32/47×32/83×32；
  - 设置面板 `#btn-clear-save/#btn-settings-close` 高 42（基础 `.btn min-height:42px`，`css:81`），`#btn-settings-privacy` 已 48。
  - 这一项与 QA 旧观察 BUG-QA-03（次级触控目标偏小）同类，v1.1 修了明确要求的隐私 toggle（48）与死亡按钮（44/48/50），但 HUD/关闭 X/暂停/标题仍残留。
- **影响**：暂停、关闭图鉴/设置/隐私、HUD 暂停/静音是高频按钮；拇指点击易误触或点不中（尤其 667×375 / 844×390）。
- **建议修复**（不增加布局高度优先）：
  - `.icon-btn, .consent-close, .close-x { position: relative; } .icon-btn::after, .consent-close::after, .close-x::after { content:""; position:absolute; inset:-5px; }`（34+10=44×44 命中区；若怕重叠相邻 HUD 图标间距 5px，可改成 inset:-4px → 42px，并把 `.hud-right gap` 调到 6–8px 或图标本体 38–40px）；
  - 矮屏暂停/标题次级按钮用 `min-height: 40–44px` + 允许面板滚动（`.panel` 已可滚动）；或给按钮加透明上下 padding/`::before` 扩展命中区（≥44 命中，视觉仍紧凑）；
  - 设置清档/完成 `min-height:44px`（面板可滚动，风险低）。
- **验收**：844×390/667×375 下 `elementFromPoint` 在按钮中心 ±20px 命中按钮本体（或伪元素扩展区）；布局审计触控阈值提高到 44（与 UED §2.1 一致），且面板不横向溢出；主要按钮高度不降。

### P1-3（建议提审前修）隐私面板「查看《隐私政策》全文」文案与实际状态相反

- **位置**：`src/ui/ui.js:70`（`privacyPolicyExpanded = true` 默认展开）、`ui.js:1636-1638 populatePrivacy`（只设 `aria-expanded`/显隐，不更新按钮文案）、`ui.js:1654-1659 togglePrivacyPolicy`（只 toggle，不改文案）；`index.html:332` 初始文案「查看《隐私政策》全文」、`aria-expanded="false"`。
- **实测**（三档探针）：打开隐私面板时政策全文**已可见**（`offsetParent` 为真、`aria-expanded="true"`），但按钮文案仍是「查看《隐私政策》全文」；点击一次后正文被**隐藏**（`is-hidden`）、`aria-expanded="false"`、按钮文案仍是「查看《隐私政策》全文」。即用户点「查看全文」得到的是「收起全文」，且之后再点仍是同一文案。
- **影响**：法务要求「提供可滚动全文或『查看全文』折叠/弹层」；当前功能可读（默认已展开），但可见文案与动作相反，容易被理解为按钮失效/误收起，且与同意弹窗的政策按钮行为（`ui.js:771-781` 会切换「收起/查看」文案）不一致。
- **建议修复**（二选一）：
  - 推荐：默认折叠 `privacyPolicyExpanded = false`，`btn-privacy-policy` 初始/切换同步文案「查看《隐私政策》全文 ↔ 收起《隐私政策》全文」并同步 `aria-expanded`（参考 consent 的实现）；顶部状态/按钮仍在首屏（满足「无需滚动看到状态+操作」），点按钮展开全文（面板内滚动）；
  - 或保持默认展开，但按钮文案改「收起《隐私政策》全文」并随 toggle 切换。
- **验收**：E2E 断言 `btn.textContent` 与 `aria-expanded`、`policyBody` 可见性三者一致；默认状态要么折叠且文案「查看」、要么展开且文案「收起」；点击后正文显隐与文案/aria 同步。

### P2（可接受差异 / 可选优化，按优先级）

| # | 项 | 位置/证据 | 建议 |
|---|---|---|---|
| P2-1 | 触屏余火殿堂仍显示键位 chip | `ui.js:1819` `.codex-key`（Q/1/2/E/R/F）、`css:621`；与 UED §5.5「键位只保留在桌面操作说明」有轻微不一致 | `#app[data-input="touch"] .codex-key { display:none; }` 或改为显示「触屏」；桌面保留键位 |
| P2-2 | 未觉醒战技首点只飘「技能尚未觉醒」，未显示解锁条件 | `player.js:520`；`ui.js:787-798` 只加抖动；`aria-label` 与 codex 有条件；日志断言接受二者 | 首次点击时把 `config.skills[id].unlock.short` 拼入提示（如「技能尚未觉醒：击败无冠者」），第二次起简化为「技能尚未觉醒」 |
| P2-3 | 鼠标拖摇杆把 `data-input` 切为 touch | `input.js:311`（`onDown` 无条件 `onInputType('touch')`；capture 的 `_handlePointerType` 先设 keyboard 又被覆盖）；1280 探针复现 keyboard→touch | 仅 `e.pointerType === 'touch' \|\| 'pen'` 时切 touch；鼠标保持当前输入类型 |
| P2-4 | 隐私/同意小屏字号与长滚动 | `css:551` 旧 `.privacy-status{font-size:12px !important}` 覆盖 `css:1125` 的 13px → 探针实际 12px；`css:1137-1140` ≤500 高下 consent/隐私正文 12.5px；844 隐私两列政策列仅 401px、scrollH 1682 | 去掉旧 `!important` 或提升到 13px；短屏正文 13px（或至少 12.5px + 行高 1.6 明确为下限）；`@media (max-height:500px), (pointer:coarse)` 隐私面板改单列让政策正文更宽、减少滚动 |
| P2-5 | 同意弹窗政策链接/底部提示在折叠线下 | 探针 844/667：`#btn-consent-policy` y=415（视口 390/375），需面板内滚动；主选择按钮已 sticky 可见（核心合规项 OK） | 把「查看《隐私政策》全文」并入 `.consent-foot` sticky 区或压缩顶部说明，使链接在首屏可见；至少保留可滚动可达 |
| P2-6 | 设置→隐私关闭后回游戏而非回设置 | `ui.js:413-450 openOverlay/closeOverlay` 不保存来源；探针 `overlay=null, mode=playing` | 若希望「返回设置」：记录 `overlayReturn='settings'`，`closeOverlay` 在来自设置时重开 settings；当前差异属规范「二选一，建议返回设置」的可接受实现 |
| P2-7 | 旧 CSS 残留与硬编码 | `css:271-337` `.move-pad/.skill-bar/.action-pad/.btn-interact` 旧规则仍在（被新规则覆盖）；`.interact-wrap` bottom 硬编码 `48px/56px/10px/16px`（`css:1050-1055`）而非 `--ctl-*` | 清理废弃规则；`.interact-wrap` 改用变量 `calc(var(--safe-b)+var(--ctl-bm)+(2*var(--ctl-btn)+var(--ctl-gap))+8px/12px)`，避免后续调尺寸漂移 |
| P2-8 | 主键/动作/战技第二行文字 9px | `css:970-973, 995`（规范建议普攻主标签 10–11px）；本次未目视截图，无法判断实际可读性 | 普攻主键 `ctrl-label` 提到 10–11px；动作/战技 9–10px 可按截图观感微调（不阻塞） |

### 可接受实现差异（不计入必须修）

- 844×390 在 headless 下安全区为 0，控件实测为 UED 表（安全区 44/44/21）的「左 -44、右 +44、底 +21」平移；公式与结构正确，真机安全区未验证（与 QA/实现报告口径一致）。
- 死亡「守护余火」按钮因副文案两行实高 60px（规范 ≥46）、祭坛祝祷 55px（规范 ≥48）、同意按钮 55px（规范 ≥50）：均大于下限，接受。
- 隐私面板默认全文展开（只读性更好，但需修 P1-3 的文案/状态一致）。
- 6 技能视觉采用规范基线色相 + 03-art 定稿图标字；程序化美术观感未由本 Bot 目视，保留给 lead/owner/QA 截图确认。

---

## 3. 从玩家视角复盘 Owner 3 条反馈

### 3.1 「手游摇杆与技能按钮是否顺手」——方向正确，P0 修后可达标；真机手感待验

- **已解决的部分**：
  - 左侧摇杆取代 ◀▶：常驻底座可发现、左半屏任意点浮动触发、横向轨道 + 15% 死区 + 0.55–1 连续速度、松手 120ms 回中；实测 5px 不动、20px 0.735、40px 全速、多指同时普攻不冲突、失焦/隐藏归零（日志 + 探针）。固定底座在左下安全区，与 HUD/操作区有清晰分区。
  - 右侧 ergonomics：72/84 大普攻键落在拇指最舒服的右下角；闪避→左、格挡→上、重击→左上形成 L 形；饮药独立绿色列；6 战技 2×3 居中底部，避免 6 个横排跨屏；三档尺寸/位置与设计表一致，主战控件 48/72/84 全部 ≥44。
  - 六战技信息完整：图标字/短名/独立色相/冷却环+整数秒/未觉醒锁纹；精力不足瞬时抖动不常驻；点按在 `pointerdown` 立即触发，无抬手延迟。
- **仍不顺手/有风险的点**：
  1. **667×375 左列战技被摇杆区盖住**（P0-1）：这是「技能按钮是否顺手」的直接反例——玩家点「余烬斩/影袭」中心可能变成拖摇杆（尤其 iOS WebKit）；必须修。
  2. 暂停、HUD 图标、关闭 X、标题次级按钮偏小（32–34px，P1-2），战斗中暂停/静音/关闭面板容易点不中或误触；建议按 P1-2 扩大命中区。
  3. 6 个 48px 战技在 667×375 上最小，且底部居中需要右手横移；当前右手从普攻键（x≈619）到最左战技（x≈280）跨度约 340px，大屏手机/单手较远。可接受（2×3 已是规范选择），若后续想更顺手可将战技组右移到普攻左侧（`right` 锚定）或把最常用 `余烬斩` 固定在靠近右手一侧，但会改动已验收坐标，本轮不建议。
  4. 真机触控延迟、多点触控手势冲突（WebView 长按/滚动/边缘返回手势）、iOS 安全区与 Home 指示条未验证（OBS-V11-07）；headless FPS 60 不代表真机中低端机。
- **建议**：先修 P0-1 + P1-2，随后在 667×375 与 844×390 真机（iOS Safari/WKWebView + Android Chrome）做 3 分钟「左手走位 + 右手普攻/6 技能/闪避/格挡/饮药/暂停」盲操测试，重点看左列战技命中、摇杆回中延迟与误触。

### 3.2 「普攻与技能是否一眼可辨」——层级与色相已拉开，需目视截图确认最终观感

- **已解决的部分**（DOM/CSS/探针）：
  - 大小/形状：普攻 72/84（1.5× 战技），暖金实心渐变 + 金色描边 + 「斩」字/剑斩弧 + 「普攻」标签 + 闪光；战技是深底方键（48/56）+ 技能色描边/字形 + 短名；动作键是深底描边方键加「闪避/格挡/重击」小标签；饮药是唯一绿色「露」+ ×N；左侧竖排「战技」、饮药左侧「生存」分隔。
  - 状态：战技冷却有 conic 环 + 整数秒 + aria；未觉醒灰化 + 「未觉醒」+ 抖动；精力不足按压瞬时抖动；格挡按住青色内环 + `aria-pressed`；普攻按下 `scale(.94)` + 白闪。
  - 战斗表现：实现报告/QA 报告称 6 技能与普攻各有独立 VFX/音效/顿帧/震屏（03-art 落地），但本 Bot 未目视截图/未真机听音，**不评价最终美术质感与打击感**。
- **仍可加强的 UX**：
  1. 普攻键第二行文字与动作/战技标签 9px（P2-8），在 48px 战技上略小；普攻主键有空间放大到 11–12px。
  2. 触屏余火殿堂仍显示 Q/1/2 键帽（P2-1），与「手游无键帽」口径不完全一致，也会让手游玩家困惑。
  3. 未觉醒首点只提示「技能尚未觉醒」（P2-2），新玩家不知道去哪解锁；建议首点带条件（如「击败无冠者后觉醒」）。
  4. 战技色相中余烬斩 `#ff8a3d`、炽焰回旋 `#ff5a3c`、天陨 `#ffd166`、贯日 `#fff0b3`、薪火 `#fff3c4` 同属暖色系，色相相近；已用图标字（烬/旋/枪/陨/薪）与短名区分，但小尺寸下 4 个暖色键靠形状/文字辨认，建议截图确认色弱可辨性（03-art 的形体签名在战斗中可补足）。
- **结论**：在 UI 层面普攻 vs 技能「大小/形状/色相/分组/冷却/锁态」区分成立，达到 owner 要求；剩余为可读性小优化与人工目视确认。

### 3.3 「死亡后是否有继续动力（重燃/免费回祭坛/无广告可通关）」——机制完整，重燃态免费路径可见性必须修

- **已解决的部分**：
  - 第 1–2 次倒下：观看激励视频 → 60% 血 + 满精力 + 2.0s 无敌 + 清弹幕/落火 + Boss 保留血量/阶段 + 不补药瓶（日志 ad-flows 69/69 实测 hp=72）。
  - 第 3 次起「余火重燃」：满血 + 满精力 + 3.0s 无敌 + 清屏（弹幕/落火/红圈）+ Boss 保留血量阶段（AI 停 2s、清 parryPressure）+ 清屏火环演出 + 专属金色按钮/横幅「第 N 次倒下 · 余火不灭」；Boss 战常规 2 次后仍有重燃额外 1 次（总 ≤3）；这直接回应「被 NPC 打死仍有继续玩的动力」。
  - 守护余火（携带 >0 才显示、每局 2 次、全额返还+回祭坛满状态）；祭坛祝祷每周期 1 次（+15% 伤害/-10% 受伤，广告复活保留，放弃回祭坛丢失但标记保留防刷）；20s 冷却有明确「还剩 MM:SS」文案；450ms 防误触、无默认聚焦、无自动播放。
  - 免费路径与无广告路线：`放弃并回祭坛` 始终可点（功能上）；sim 无广告 `victory=true, deaths=0, 6 技能全解锁, adRevives=0`；浏览器桌面 `granted` 与移动 `declined` 两条无广告路线 `verdict=true, deaths=0, 6 技能, 0 广告事件`（QA 日志）；拒绝/无宿主/60s 内入口隐藏、0 请求。
  - 难度下调 + 爽感（击杀回血、连击增伤、破防/处决、余温、余火堆合并/拾取 46）由 PRD/实现报告与单测/模拟覆盖，本 Bot 未逐项复跑数值。
- **仍有阻力/风险**：
  1. **重燃+携带余火时，免费「放弃并回祭坛」在 667×375 仅露 25px、844×390 被裁 4px（P1-1）**：恰在最需要「不看广告也能走」的第 3 次倒下时刻，免费路径在矮屏上被折叠到滚动区。这会削弱「不被广告绑架」的体感，也是法务「免费路径始终可用、不被遮挡」的直接风险；必须按 P1-1 压缩重燃态布局，确保三按钮+免费按钮首屏完整可见。
  2. 20s 冷却在「刚失败/刚用广告复活后立刻又死」时会出现按钮置灰等待（PRD 定稿，文案已写「广告冷却中，还剩 MM:SS」）；此时免费回祭坛仍可用。建议玩家侧教学/死亡页保留该说明，避免误以为广告坏了（已有文案，可接受）。
  3. 重燃态 `#death-sub` 与横幅重复同一句「第 N 次倒下 · 余火不灭」（P1-1 一并删）；重燃按钮/守护/免费三按钮堆叠在小屏偏挤，压缩后更清爽。
  4. 真机真实广告填充/关闭回调形态、网络失败、切后台等未验证（fake tap 只证协议）；上线前必须真机联调（OBS-V11-07 / 法务 G 系列门禁），不得把 headless 结果当真实广告体验。
- **结论**：死亡动力设计（常规复活→重燃→免费回祭坛）与无广告可通关均已在实现和测试中成立；玩家侧最大 UX 缺口是重燃态矮屏免费按钮被裁切（P1-1），修后即可认为 owner 第 3 条反馈解决。

---

## 4. 对真实日志的确认与存疑点

### 4.1 确认（f0f87fc 基线，QA 修复回归日志）

| 日志/命令 | 真实结果 | 本 UED 走查确认的点 | 局限（不能覆盖） |
|---|---|---|---|
| `qa-regress-unit.log` | 188/188 pass | input 18 项含摇杆/键位派生、ads 32、combat 33、保存迁移等 | 单测非真实 DOM 触摸/布局 |
| `qa-regress-ad-flows.log` | **69/69** | 同意/拒绝/无宿主/60s 双口径；450ms 防误触+无默认聚焦+无自动播放；常规复活 60%+2s；重燃满血满精力 3s+清屏+Boss 保留；守护/祝祷；20s 冷却；失败/取消不扣；每局 5/Boss 2+1/守护 2/祝祷 1；撤回/重开；844 摇杆死区/满推/多点/回中/无键帽/教学分流/战技锁态/冷却秒数 | 未在 667×375 跑战技点击/命中；未测重燃+守护死亡面板布局；未测暂停/HUD/关闭 X 触控尺寸；未测隐私政策文案切换；祭坛 450ms 仅代码路径未见显式断言（本 Bot 探针在 844 补测通过） |
| `qa-regress-layout-audit.log` | **24/24** | 三档同意弹窗（面板/两按钮等宽 ≥48/关闭按钮可见）、标题、教学、暂停、设置、隐私（状态/按钮 ≥44/政策可滚动）、死亡（常态三按钮 ≥44）；普攻 72/84 ≥1.4×、无键帽 | 暂停阈值仅 34、设置仅 40、死亡仅常态（无重燃/无携带余火）；未测 HUD 图标/关闭 X 命中区；未测 667 摇杆区与战技重叠/命中 |
| `qa-regress-perf-mobile.log` | **29/29**；六场景 avg 60.2–60.5 fps、minBucket 60（Chrome headless 软件渲染） | 1280/844/667 控件在视口内、常驻控件两两 0 重叠、普攻 ≥1.4×、标准键 ≥44、摇杆底座 112/128、无键帽/字母键名、放大控件不侵入中央 55%、6 技能顺序/图标；844 摇杆死区/40px 满推/多点/回中；`data-input=touch` 教学分流 | 两两重叠不含 `#joystick-zone`；`elementFromPoint` 命中未测；无真机 GPU/发热/真实触控延迟；1280 摇杆仅布局未做拖动；FPS 为 headless `--disable-gpu` 口径 |
| `qa-regress-pt-desktop.log` / `qa-regress-pt-mobile.log` | 桌面 `1280×720 0 granted`、移动 `844×390 1 declined` 均 `verdict=true`、6 技能、0 广告事件、deaths=0、kills=11 | 无广告/拒绝同意路线可完整通关并解锁 6 技能；移动端触屏可玩 | 移动为 844×390；非 667×375；脚本操作非真人完整体验；无真实设备 |
| `qa-regress-sim.log` | `victory=true, deaths=0, kills=9, 6 技能全解锁, adRevives=0, Boss phase=2` | 无广告可通关、Boss 二阶段触发 | 倍速模拟，不能代表 30–45 分钟真人难度曲线 |
| `qa-regress-store-v11-smoke.log` / `qa-regress-old-store-smoke.log` | 27/27、19/19 | 候选包无 Mock/测试开关/调试句柄；无 `window.tap` 时入口隐藏/0 请求/可玩；旧归档未动 | 真实宿主/广告位/提审均未涉及 |
| `qa-regress-probe-core/browser/ad-offer/extra.log` | 102/102、56/56、10/10、8/8 | 核心逻辑、浏览器探针、广告展示去重、旧档迁移/清档/隐私等 | 仍为 fake tap/headless |
| 法务 `08-compliance-final.md` | 04 §4 文案 10/10、广告门禁 10/10、隐私政策逐字匹配等 | 文案/隐私/SDK 边界/商店包无 Mock 与 UED 核查一致 | 平台侧/真机/商店页更新属外部门禁 |

### 4.2 存疑/未验证（如实标注）

1. **真实 TapTap 宿主与真实激励视频**：`window.tap.createRewardedVideoAd({})` 真实形态、广告时长/填充/关闭回调/错误码/`destroy`、切后台来电、宿主权限/广告标识、平台隐私声明与广告位审批均**未验证**（仅 fake `window.tap` + 单测）；本报告所有「广告流程通过」仅指 fake tap/headless 口径。
2. **真机/多引擎**：无 iOS/Android 真机；**WebKit/Safari/Android WebView** 未测。本报告 P0-1 的风险判断部分基于 Chromium `elementsFromPoint` + mouse 命中实测，Chromium touch 因 touch adjustment 未复现失效；WebKit 无此调整，真机风险高，需真机/iOS 验证修复效果。
3. **安全区真实值**：headless `env(safe-area-inset-*)` 为 0；844×390 刘海机 `safe-l/r=44, safe-b=21` 的实际偏移未观测（仅按公式推导并在安全区 0 的 headless 坐标逐项验证）；真机刘海/圆角/横屏 Home 指示条需真机确认。
4. **截图目视/美术质感/音效**：本 Bot 模型不支持图像输入，**未看截图细节**；`audit-v11-*`/`ad11-*`/`qa-v11-*` 截图存在，建议 lead/owner/QA 目视确认按钮层级/暖金主键/技能色相/横幅在真实像素下的观感；音效/震动未听/未真机感受。
5. **真人时长/难度/手感**：30–45 分钟、0–2 次死亡为 PRD 目标与模拟/脚本数据；无真人试玩；`kills=9` vs PRD §1.5「11 击杀」为 QA BUG-V11-04 P3 口径项（不影响 UI 验收）。
6. **性能**：60.2–60.5 fps 是 headless+软件渲染；真机 GPU/低端机/发热/粒子峰值/真实连点压力未验证；`fx.setQuality` LOD 接口未自动触发。
7. **隐私/设置若干状态**：`postMessage`/无网络请求由法务/QA 静态扫描，未见异常；未独立抓包真机宿主。
8. **测试覆盖空白**：P0-1（667 左列）、P1-1（重燃态高度）、P1-2（HUD/close/暂停/标题触控尺寸）、P1-3（隐私政策文案切换）、P2-3（鼠标→touch）均未被现有 24/69/29 用例捕获；建议补进 `layout-audit.js`/`ad-flows.js`/`perf-mobile.js` 回归。

### 4.3 关于 BUG-V11-06（文档同步）的说明

- 本 Bot 在 Wave1 已把 `02-ued-mobile-controls.md`（commit `177ea74`）对齐到 3.0s 重燃 / 60%+2.0s 常规 / 20s 冷却 / 8000ms 超时 / 祝祷 +15% 与 -10% / 60s 门控（当前文中仅 §1.2 的「现状差距」描述保留 v1 旧值 50%/1.5s/180s 作为对照，不是新规范值）；法务 `04-compliance-ads.md` 已在 `52cd6b1` 升 r2 同步 3.0s/20s/8000ms。建议 QA 在关闭 BUG-V11-06 时复核 `02` 与 `04` 最新文本（本 Bot 不再修改 `02`，本轮只写本报告）。

---

## 5. 验收清单（UED 走查自检）

- [x] 对照 `02-ued-mobile-controls.md` 逐项核查摇杆/右侧键位/2×3 六战技/饮药/交互/三档坐标/无键帽/data-input 教学/设置隐私入口/同意/隐私/死亡/祝祷/广告矩阵，并给出源码/日志/探针依据（§1）。
- [x] 偏差按 P0/P1/P2 分级，区分必须修与可接受实现差异，均给出文件位置、实测证据与可执行修复建议（§2）。
- [x] 从玩家视角复盘 owner 3 条反馈并给出具体改进建议（§3）。
- [x] 基于真实日志确认/存疑点，未真机/未目视截图/未验证项如实标注（§4）。
- [x] 仅新增 `games/ashen-vow/docs/v1.1/10-ued-final.md`，未改源码/测试/候选包/其他文档/旧归档；git 本地 commit 前缀 `UED:`（commit hash 见回报）。

---

*本报告由 UED交互设计师于 2026-12-21 基于基线 `f0f87fc` 的只读源码、QA 修复回归日志与本机只读 headless 探针完成；所有实测数值均来自真实运行，未把 fake `window.tap`/headless 结果写成真机结论，未对截图做目视描述。*

---

## 6. Wave3 修复复查（d9679ee）

> 本节为 2026-12-21 追加的修复复查记录，**保留 §0–§5 原走查报告作历史**（原 P0/P1/P2 编号与结论不变，对应基线 `f0f87fc`/`95825893…`）。复查基线：`d9679ee`（`研发: 修复 UED 走查 P0-1/P1-1/P1-2/P1-3 及低风险 P2，重建 v1.1 候选包`）；同一时期上游文档：`01-prd.md` r2（`3e1adbb`，kills 口径 + 首启 60s 最严口径 + 受击无敌生效）、`04-compliance-ads.md` r2（`52cd6b1`）、`06-implementation.md` §9。

### 6.1 复查方法与证据边界

- **只读范围**：`git show d9679ee -- index.html css/style.css src/ui/input.js src/ui/ui.js src/game/player.js`；`tests/qa/v11/*.log`（研发已按 d9679ee 重跑并覆盖：unit、sim、pt-desktop、pt-mobile、ad-flows、layout-audit、perf-mobile、store-v11-smoke、old-store-smoke、build）；候选包 hash 用 `shasum -a 256` 本地复核。
- **独立探针**：本 Bot 在 `/tmp/ued_probe_fix.js` 用只读 headless Chrome（844×390@dpr2 / 667×375@dpr2 / 1280×720，不写仓库）重新测量摇杆区宽度/层级/命中、左列真实鼠标点击、重燃+携带余火死亡面板、HUD/关闭 X ±20px 命中、标题/暂停/设置按钮高度、隐私政策按钮三态、鼠标拖摇杆输入类型、交互胶囊位置等；同时读取更新后的 `layout-audit-v11.log` 88 项与 `ad-flows-v11.log` 70 项断言。
- **候选包/旧归档复核**：`release/taptap-v1.1/ashen-vow-h5-v1.1.zip` = **186,987 B**，SHA-256 **`e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`**（与任务卡/H5 报告一致）；`release/taptap-store/ashen-vow-h5-store.zip` SHA-256 仍 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`（旧归档未动）。
- **日志口径**（d9679ee 研发自测，见 `tests/qa/v11/`）：unit **190/190**、sim `victory=true / deaths=0 / adRevives=0 / 6 技能全解锁 / boss.phase=2`、playthrough 桌面 `1280×720 0 granted` 与移动 `844×390 1 declined` 均 `verdict=true` 且 0 广告事件（`pt-desktop.log`/`pt-mobile.log`；移动端瞬时 fps 50 属单点采样，专用 perf 全场景 60.2–60.5）、ad-flows **70/70**、layout-audit **88/88**、perf-mobile **29/29**、store-v11-smoke **27/27**、old-store-smoke **19/19**。
- **边界（如实）**：① `tests/qa/v11/qa-regress-*.log`（QA 独立回归）目前仍对应 `f0f87fc` 基线；**d9679ee 的 88/70/190 为 H5 研发自测日志**，QA 独立复跑 d9679ee 新候选包尚未见落盘，建议 QA 按修复回归流程复跑并更新 `07-qa-report.md`/`qa-bug-list.md` 基线到 d9679ee 与候选包 `e2b17244…`；② 本 Bot 模型不支持图像输入，**仍未目视截图**（重建后的 `tests/qa/shots/audit-v11-*`、`ad11-*` 等请 lead/owner/QA 目视）；③ 真机/WebKit/真实 TapTap 宿主/真实广告填充/安全区 `env()` 仍未验证（同 §4.2/OBS-V11-07），本节的「Closed」指 **headless Chromium + fake `window.tap` + 代码/日志口径** 的闭环。

### 6.2 逐项复查结论

| 项 | 原级别 | 复查结论 | 代码/日志/探针证据 |
|---|---|---|---|
| **P0-1** 摇杆区宽度回退值过大/覆盖左列战技 | P0 必须修 | **Closed** | 代码：`ui.js:823-850 _layoutJoystickZone()` 仅当 `#touch-controls` 可见且 `#skill-grid` 有布局（left>0/width>0）时写 `--joy-zone-right = min(0.42W, grid.left-16)`，否则 `removeProperty` 回落 CSS 默认公式；`syncChrome()`（`ui.js:392`）与 `onResize()`（`ui.js:857-860`）+ rAF 重算；`css/style.css:876` 战斗按钮/`skill-grid` `z-index:26`、`css:882` `#joystick-zone z-index:20`。探针（三档）：摇杆区右边界 **328 / 239.5 / 532**（与公式精确一致，不再 354/280/538）、`z-index=20`；6 战技 + 普攻/闪避/格挡/重击/饮药中心 `elementFromPoint` 均命中按钮自身（不再 `joystick-zone`）；摇杆区与 6 战技+全部常驻按钮 AABB 交集 **0**；浮动底座拖至区最右缘后 `originX=264/175.5/460`、底座右沿 124/144，均不进入战技栏；667/844/1280 真实鼠标点击 `ember_slash`/`shadow_raid` 中心均施放（110→92 / 110→93，冷却 4.78/4.30s）。日志：`layout-audit-v11.log` 88/88 含三档右边界精确值、中心命中、左列鼠标施放、浮动底座不压战技等断言。真机 WebKit 仍按 §6.1 边界未验证，但几何/层级缺陷本身已消除。 |
| **P1-1** 重燃+携带余火死亡面板溢出/免费按钮裁切 | P1 建议提审前修 | **Closed** | 代码：`ui.js:1044-1049` 重燃态隐藏并清空 `#death-sub`（不与横幅重复）；`css:1162-1194` `@media (max-height:500px)` 压缩死亡面板（padding/标题/stats/banner/按钮间距/副文案/AD 标/footer）。探针（重燃+携带 12 余火，三档）：`#death-sub display=none`、整屏「余火不灭」仅出现 **1 次**；死亡面板 `clientHeight == scrollHeight`（844 302/302、667 301/301、1280 485/485）、`scrollTop=0`；三按钮均在视口内且不重叠，`give-up` 底部 **341 / 333 / 551**（视口 390/375/720）、高 **44 / 44 / 50**；`revive`/`drop` 高 51/51（1280 67/67）≥44；无默认聚焦（`activeElement=BODY`），按钮副文案保留「完整观看后…广告时长以平台为准」。日志：`layout-audit-v11.log` 三档 P1-1 断言（首屏三按钮、无溢出、无重复文案、≥44）全过。**新观察 O-1（P3 可接受）**：≤500 高度下 `.death-foot` 被隐藏（`css:1193`），按钮副文案仍保留完整观看/平台时长与免费按钮，核心披露未丢，但「不看广告不会受到额外惩罚/次数上限」不再显示在矮屏首屏；可后续压缩成一行保留（非阻塞）。 |
| **P1-2** 次级触控目标 <44px（HUD/关闭 X/暂停/标题/设置） | P1 建议提审前修 | **Closed** | 代码：`css:206-217` `.icon-btn` 改 `::before` 承载视觉 + `::after{inset:-5px}` 44×44 命中区，`.hud-right gap:10px`；`css:414/771` 标题次级、`css:793/1166` 暂停 `.panel-actions.vertical .btn`、`css:1158/1160` 设置操作按钮 `min-height:44px`；`.btn-give-up` 44。探针：同意关闭 X 中心与 ±20px 全命中 `btn-consent-close`；HUD 音效/暂停视觉 34×34 而中心与 ±20px 均命中自身；标题次级 44×71/47/83；暂停 5 按钮均高 **44** 且在视口内（667 y117–348、844 y125–356）；设置隐私 48、清除/完成 44；隐私关闭 X 中心/±20 命中自身。日志：`layout-audit-v11.log` 88 项含 HUD 音效 ±20px 点击生效、隐私关闭 X +20px 真实点击关闭、三档标题/暂停/设置高度/在视口内断言全过。**新观察 O-2（仅开发构建，P3）**：开发构建使用 Mock provider 时 `#setting-ad-mode-wrap` 行可见，667/844 下设置底部「清除存档/完成」会被挤到面板折叠线下需滚动（探针实测 bottom 402/417）；`layout-audit` 用 fake tap（tap provider 隐藏该行）故首屏通过；商店/真实 tap 构建不含该行，非用户路径，不影响 P1-2 关闭。 |
| **P1-3** 隐私「查看全文」文案/aria/正文状态相反 | P1 建议提审前修 | **Closed** | 代码：`ui.js:70` `privacyPolicyExpanded=false`；`ui.js:1682-1696 _syncPrivacyPolicyUi()` 同步正文 `is-hidden`、`aria-expanded` 与按钮文案（查看/收起）；`init`/`populatePrivacy`/`togglePrivacyPolicy` 统一调用；`index.html:337` 政策正文初始 `is-hidden`；`css:552` 旧 `privacy-status` 改 13px !important。探针（三档）：初始「查看《隐私政策》全文」/`aria=false`/body `display:none`；点击后「收起《隐私政策》全文」/`aria=true`/body `display:block`（可滚动）；再点恢复查看/false/none；`#privacy-status` 计算字号 **13px**；同意弹窗政策按钮（`#btn-consent-policy`）默认折叠→展开「收起」→再点恢复。日志：`layout-audit-v11.log` 三档 P1-3 初始/展开/收起与同意政策按钮断言全过。 |
| **P2-1** 触屏余火殿堂仍显示键位 chip | P2（原走查） | **Closed** | `css/style.css:1161` `#app[data-input="touch"] .codex-key { display:none; }`；`layout-audit-v11.log` 三档：桌面「键位 chip：桌面显示」、844/667「触屏隐藏（display:none）」均 ok。 |
| **P2-2** 未觉醒首点只提示「技能尚未觉醒」 | P2（原走查） | **Closed** | `player.js:518-526`：首次 `_deny('技能尚未觉醒：' + unlock.short)`（如「击败无冠者」），`_unlockHintSeen[id]` 置位后再次简化为「技能尚未觉醒」；不扣精力/不进技能态。日志：`ad-flows-v11.log` 场景 4 新增两条「首次：飘字显示解锁条件『技能尚未觉醒：击败无冠者』」「再次：简化为『技能尚未觉醒』」通过；`unit-v11.log` 190 项含新增用例。 |
| **P2-3** 鼠标拖摇杆把 data-input 切 touch | P2（原走查） | **Closed** | `input.js:311-312` 仅 `pointerType==='touch' \|\| 'pen'` 时 `onInputType('touch')`；本 Bot 1280 探针：鼠标在摇杆区 `pointerdown` 后 `data-input` 保持 `keyboard`（修复前 `keyboard→touch`）；`layout-audit-v11.log` 桌面项「鼠标拖动摇杆不把 data-input 从 keyboard 切到 touch」通过；`unit-v11.log` 含新增单测。 |
| **P2-4** 隐私/同意小屏字号与两列长滚动 | P2（原走查） | **部分闭环（遗留 P2）** | 已修：`privacy-status` 12px !important → **13px**（`css:552`；三档探针 13px）；未改：≤500 高度同意列表/隐私正文仍 **12.5px**（探针 844/667 `listFs=12.5px`，展开隐私正文 `12.5px`；1280 为 13px）；844×390 隐私仍**两列**（探针 `gridTemplateColumns` 2 列、政策列窄、展开 scrollH=1684；667 单列 scrollH=1308）。属可读性优化，不阻塞提审；建议后续在 `(max-height:500px), (pointer:coarse)` 下单列并统一正文 13px。 |
| **P2-5** 同意弹窗政策链接在折叠线下 | P2（原走查） | **Open（可接受，非阻塞）** | 探针三档：`#btn-consent-policy` y=**415**（844 视口 390、667 视口 375），仍需面板内滚动；主选择按钮 `.consent-actions` sticky 首屏可见（y305/290）、两按钮 290/295×55 等权；`layout-audit-v11.log` 明确先 `scrollIntoView` 再点政策链接（测试注释已说明），可滚动可达。法务核心要求（两选择首屏、政策全文可达）满足；建议后续把链接并入 sticky foot。 |
| **P2-6** 设置→隐私关闭回游戏而非设置 | P2（原走查，规范「二选一，建议返回设置」） | **Open（可接受差异）** | `openOverlay/closeOverlay` 未保存来源，关闭隐私后仍回到游戏（`overlay=null, mode=playing`）；规范允许「关闭面板」为二选一可接受实现，不影响入口可达性。 |
| **P2-7** 旧 CSS 残留 / interact 硬编码 | P2（原走查） | **部分闭环（遗留 P2）** | 已修：`.interact-wrap` 改用 `calc(var(--safe-b) + var(--ctl-bm) + (2*var(--ctl-btn) + var(--ctl-gap)) + var(--interact-gap))`（`css:1053-1056`，`--interact-gap` 8/12px，`css:858/868`），几何与旧值一致；`layout-audit` 摇杆审计含交互中心命中。未清：旧 `.move-pad/.skill-bar/.action-pad/.btn-interact` 废弃规则仍在（`css:271-337/410-430`），被新规则覆盖、不影响生效样式；建议后续清理。 |
| **P2-8** 普攻/动作/战技第二行文字 9px | P2（原走查） | **Open（可接受，未目视截图）** | `css:970-973/995` 仍 9px；本轮未改、本 Bot 未目视截图，无法评价实际可读性；保留给 lead/owner/QA 看新截图确认；不阻塞。 |
| 外部未覆盖项 | OBS-V11-07 | **仍未验证（外部硬门禁）** | 真实 TapTap 宿主/广告填充/时长/`onClose` 形态/切后台、真机 iOS/Android/WebKit/安全区 `env()`、平台广告能力开通/隐私声明/广告位审批/提审/真人 30–45 分钟与手感均未验证；候选包静态无 Mock/后门由 store-v11-smoke 27/27 与既有扫描佐证，但不得写成真机通过。 |

**本轮复查小结**：原走查 **P0-1 / P1-1 / P1-2 / P1-3 全部 Closed**；顺手修复的 **P2-1 / P2-2 / P2-3 Closed**，**P2-7 部分闭环**，**P2-4 部分闭环**；仍遗留 **P2-4 余部（矮屏 12.5px/844 两列）、P2-5（同意政策链接折叠线下）、P2-6（可接受）、P2-7 余部（旧 CSS）、P2-8（9px 标签待目视）**，均非阻塞。新增两项低优先级观察：**O-1**（≤500 高死亡页隐藏 `.death-foot`，核心披露保留在按钮副文案）与 **O-2**（仅开发构建 Mock 行导致设置底部按钮需滚动，商店/tap 模式无该行）。未发现新 P0/P1。

### 6.3 对 Owner 3 条反馈的最终 UX 结论

1. **「手游摇杆与技能按钮是否顺手」——静态/headless 口径已顺手，真机手感待最后确认**
   - **已消除 667×375 左列遮挡**：P0-1 修复后三档摇杆区宽度回到公式值（844=328 / 667=239.5 / 1280=532），按钮层级高于摇杆区（26 > 20），6 战技与动作/饮药/交互中心 `elementFromPoint` 全部命中按钮自身，667/844/1280 鼠标点击左列 `余烬斩`/`影袭` 均实际进入技能冷却并扣精力（探针 + layout-audit 88/88）；浮动底座拖到最右缘也不再压战技栏。667 左列技能从「中心被摇杆区接管」变为完全可点。
   - 摇杆操作（常驻底座+左半屏浮动、15% 死区、0.55–1 模拟量、满推 ±1、120ms 回中、多点同时按普攻、pointercancel/blur/visibility 归零）保持原验证结果；右侧 72/84 暖金普攻+48/56 L 形动作+48/56 2×3 战技+饮药+交互布局与三档坐标不变。
   - 次级触控目标补齐：HUD 三图标/关闭 X 以 34px 视觉 + 44px 透明命中（±20px 命中 + 真实点击生效）；标题次级、暂停菜单 5 按钮、设置清除/完成均 ≥44px；战斗主控件仍 48/72/84。
   - **仍未验证**：真机 WebKit/Safari/Android WebView 的真实触摸命中（尤其原先 risk 最高的 iOS WKWebView）、手势冲突（边缘返回/长按/滚动）、触控延迟/跟手度、刘海安全区 `env()`、真实多点手感；headless Chromium 的 touch/mouse 结果不能替代真机。建议真机做 3 分钟「左手走位 + 右手 6 技能/普攻/闪避/格挡/饮药/暂停」盲操，重点看 667×375 左列、回中延迟与误触。
2. **「普攻与技能是否一眼可辨」——层级与区分保持成立，余火殿堂触屏键帽已清，最终观感需截图目视**
   - 大小（1.5× 暖金实心普攻 vs 深底技能色方键）、形状（圆/切角暖金+剑斩弧 vs 技能色方键）、文案（「斩/普攻」vs 烬/旋/枪/影/陨/薪+短名）、分组（竖排「战技」「生存」）、冷却环+整数秒、未觉醒「未觉醒」灰锁+抖动、精力不足仅按压瞬时抖动、格挡 `is-held`/`aria-pressed` 均未回退；`layout-audit` 三档复验普攻 72/84、≥1.4×、无键帽、6 技能顺序/图标字。
   - P2-2 修复后，未觉醒首次点击飘字带解锁条件（如「技能尚未觉醒：击败无冠者」），再次简化；P2-1 修复后触屏余火殿堂不再显示 Q/1/2/E/R/F 键位 chip（桌面保留），与「触屏无键帽/键位只在桌面」口径一致；P2-3 修复后鼠标拖摇杆不会把桌面教学切回触屏。
   - 未变项：主键/动作/战技小标签仍 9px（P2-8）；暖色 4 技能仍靠图标字/短名与战斗形体签名区分；**本 Bot 未目视截图/未真机听音，最终配色/打击感/可读性请 lead/owner/QA 看 `tests/qa/shots/audit-v11-*`、`ad11-*`、`qa-v11-*` 确认**。
3. **「死亡后是否有继续动力/免费路径是否可见」——重燃态免费路径首屏可见，无广告通关保持**
   - **P1-1 关闭**：第 3 次及以后「余火重燃」+携带余火（复活/守护/免费 3 按钮）在 844×390、667×375、1280×720 均首屏完整显示、无需滚动：面板 `scrollHeight == clientHeight`、`scrollTop=0`，免费「放弃并回祭坛」底部 341/333/551（视口 390/375/720）、高 44/44/50，完整可点；「余火不灭」全屏仅 1 次（`#death-sub` 重燃态隐藏，不再与横幅重复）；按钮副文案保留「完整观看后…广告时长以平台为准」与 60%+2s / 满血满精力 3s 清屏 / Boss 保留血量阶段 / 不补余火露等奖励说明。
   - 机制与文案保持：常规 60%+2.0s、重燃满血满精力 3.0s+清屏（弹幕/落火/红圈）+Boss 保留（AI 停 2.0s、清 `parryPressure`）、守护余火每局 2 次、祭坛祝祷每周期 1 次（+15%/-10%，广告复活保留、放弃清除增益保留已用标记）、20s 冷却文案「还剩 MM:SS」、450ms 防误触、无自动播放/无默认聚焦、未同意/撤回/无宿主/60s 内/商店版入口隐藏。
   - 无广告路线回归通过：sim `victory=true / deaths=0 / adRevives=0 / 6 技能全解锁 / Boss phase=2`；playthrough 桌面 `1280×720 0 granted`、移动 `844×390 1 declined` 均 `verdict=true`、0 广告请求/点击、deaths=0；ad-flows 70/70 覆盖失败/取消不扣次数、重燃、守护、祝祷、撤回/重开、拒绝/无宿主。
   - 遗留/边界：≤500 高死亡页隐藏 `.death-foot`（O-1，核心披露已保留在按钮副文案）；真实 TapTap 广告填充/回调/真机切后台/真机难度与 30–45 分钟体验仍未验证。

### 6.4 规范同步（`02-ued-mobile-controls.md` r2）

- 已在 `02-ued-mobile-controls.md` 顶部标注 **r2（2026-12-21）**，并新增 §12「r2 修订对照」；同步内容：常规复活 60%+2.0s、重燃 3.0s、冷却 20s（失败/取消/超时也写 `lastRequestAt` 不扣次数/资源）、加载超时 8000ms + 关闭兜底 120s、每局复活 ≤5、Boss 常规 ≤2 + 重燃额外 ≤1（每场 ≤3）、守护 ≤2、每周期祝祷 ≤1、首启 60s 双条件最严合并（会话 60s + 持久化 `firstLaunchAt` 60s）、祝祷 +15%/-10%、`hurtInvuln=0.60s` 受击无敌已在 `f0f87fc` 生效、`config.ads.labels` 最终文案。
- §1.2 的 v1 旧值行已改标为「v1 旧口径（历史对照）」并附终稿值；§9 同意弹窗测试项已如实说明矮屏政策链接需面板内滚动（与 P2-5 一致）。**布局坐标/摇杆键位尺寸/触控目标/交互原则未改**；`04-compliance-ads.md` r2 与 `01-prd.md` r2 已先行同步，BUG-V11-06 的 UED 文档部分可按 r2 复核关闭。

### 6.5 本次复查自检

- [x] P0-1 / P1-1 / P1-2 / P1-3 逐项给出 Closed 结论与代码/日志/探针证据；P2-1/2/3 Closed、P2-4/7 部分闭环、P2-5/6/8 遗留状态与 P 级均列出；新观察 O-1/O-2 已标注（§6.2）。
- [x] 对 owner 3 条反馈给出最终 UX 结论并明确真机手感/截图目视仍未验证（§6.3）。
- [x] 仅修改 `10-ued-final.md`（追加本节、保留原走查记录）与 `02-ued-mobile-controls.md`（r2 同步/§12），未改源码/测试/候选包/其他角色文档/旧归档；候选包 hash 与旧归档 hash 已本地复核。
- [x] 未虚构真机/截图目视；明确 d9679ee 日志为 H5 研发自测、QA 独立回归（`qa-regress-*`）仍为 f0f87fc 基线，建议 QA 复跑后更新验收基线。
- [x] git 本地 commit 前缀 `UED:`（commit hash 见回报）。
