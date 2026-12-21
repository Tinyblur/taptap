# 《余火誓约》v1.1「爽快觉醒版」· QA 测试计划（Wave 0 基线与测试矩阵）

- 版本：v1.1（开发代号 `ashen-vow-v1.1`）
- 角色：QA 测试工程师（本轮仅产出基线实测 + 测试计划，不改源码、不改测试脚本、不改另一个游戏）
- 发起 / 验收：lead（owner 已明确指示「所有人，开干」，授权本轮迭代与广告接入开发）
- 仓库工作树：`/Users/tinyblur/orca/projects/taptap`（下文路径均相对仓库根）
- 日期：2026-12-21（Asia/Shanghai）
- 输出文件：`games/ashen-vow/docs/v1.1/07-qa-plan.md`（本文件）
- 上游依据（只读）：`docs/v1.1/00-lead-plan.md`、`01-prd.md`、`02-ued-mobile-controls.md`、`03-art-vfx.md`、`04-compliance-ads.md`、`05-ops-ads-plan.md`、`06-impl-plan.md`、`docs/06-acceptance-report.md`、`docs/bot-reports/07-qa.md`、`docs/qa-bug-list.md`、`tests/**`、`scripts/**`、`src/**`
- 状态说明：Wave 0 时 v1.1 代码与测试改造尚未开始（基线为 v1 源码）；本文的 v1.1 测试矩阵是**待执行计划**，不是既成结果；只有 §1 为真实运行记录。

---

## 0. 结论速览

1. **v1 基线可运行、可回归**：Node 单测 `183/183` 通过（exit 0）；模拟通关 `victory:true`、`deaths=0`（exit 0）；浏览器主 E2E `28/28 tests、396/396 checks` 通过（exit 0，125.7s）。基线仍是 v1 语义（4 主动技能、Mock 广告、180s 冷却、每周期 1 次/每局 2 次、50% 复活 + 1.5s 无敌、◀▶ 键帽），v1.1 功能均未实现。
2. **发现 2 个测试基础设施问题（非产品缺陷，但会影响 Wave 2/3 验收稳定性）**：
   - `tests/e2e/harness.js` / `tests/qa/qa-helpers.js` / `store-smoke.js` 用 `python3 -m http.server`（默认 `request_queue_size=5`），并发加载约 20 个静态资源时偶发 `net::ERR_CONNECTION_RESET`，导致浏览器启动超时、`store-smoke` 报 console error；本次基线 `store-smoke` 与 `perf-mobile` 均被复现击中。
   - `perf-mobile.js` 在 `FATAL` 后仅打印并继续输出汇总，`summary.failed` 仍为 0、退出码仍为 0（会把“没跑成”伪装成全绿），Wave 2 必须修正为失败退出。
3. **基线 `store-smoke` 未完成干净全绿**：功能断言 18/19 通过，唯一失败为上述 `ERR_CONNECTION_RESET` console 报错；另在仓库内直跑因工作区沙箱禁止写入 `tests/qa/shots/` 出现 EPERM（环境限制）。Wave 2 拟用 Node 静态服务器或重试/预热修复后再作为门禁。
4. **Wave 1 文档存在 3 处会影响验收断言的待确认口径**（见 §6）：首启 60s 是否刷新重置、第 3 次重燃无敌 2.5s vs 3.0s、Boss 战复活上限 2 次 vs 2+1 次重燃。QA 不擅自选边，按 lead 最终冻结口径落断言并同步 `config`/文案/单测/E2E。
5. **本机无法验证真实 TapTap 宿主/真机/广告填充**：v1.1 广告验收以 fake `window.tap` 注入 + 浏览器 E2E 为准；真实 SDK、真机、平台开通/隐私声明/提审仍为外部门禁，QA 不出具“可上线/可提审”结论。

---

## 1. 当前基线真实运行结果（2026-12-21，仅 v1 源码）

### 1.1 环境与基线快照

| 项 | 实测值 |
|---|---|
| 系统 / CPU | macOS 27.2.1（Darwin） / Apple M4（`sysctl -n machdep.cpu.brand_string`） |
| Node / Python / Chrome | Node **v25.9.0**（文档历史记录为 v24.22.0，存在版本差异）；Python 3.12.4；Google Chrome **159.0.8154.112**（`--headless=new`、`--disable-gpu`、CDP 直连，无 npm 依赖） |
| 仓库 / 分支 | `/Users/tinyblur/orca/projects/taptap`，`main` |
| 基线源码 | `9c49b8c`（`docs(ember-vow): v1.1 爽快觉醒版总计划…`）；其后 `5c31b9e`/`6216d5a`/`46bb3bf`/`626184f` 等均为 docs-only，`git diff --stat 9c49b8c..HEAD -- games/ashen-vow/src index.html css tests scripts release` 为空 |
| v1.1 实现状态 | **未开始**：`config.skills` 4 个、`config.ads` 180s/每周期 1/每局 2/50% + 1.5s、无 `flame_whirl`/`fire_lance`/`rekindle`/`altar_blessing`、触屏仍 `.move-pad` 键帽、无 `window.tap` 适配（`createAdService` auto 无宿主会回退 Mock） |
| 运行方式说明 | 本 Bot 的 `bash` 沙箱不允许写入仓库目录（`tests/qa/shots/*.png` 出现 `EPERM`），因此需写截图/结果 JSON 的脚本在**源码完全一致的临时副本** `/tmp/qa-ashen-baseline` 中运行；未改仓库文件、未改游戏源码与断言。涉及端口 8140–8143/9480–9497，均用自有端口，结束后清理。 |

### 1.2 命令与真实输出摘要

| # | 命令（在 `games/ashen-vow/` 下，临时副本时为副本内） | 退出码 | 耗时 | 真实输出摘要 |
|---|---|---|---|---|
| 1 | `node --test tests/unit/*.test.js` | **0** | 4592.8ms | `tests 183 / pass 183 / fail 0 / cancelled 0 / skipped 0 / duration_ms 4592.79`；覆盖 `ads.test.js`、`boss-ai.test.js`、`combat.test.js`、`fx.test.js`、`save-progression.test.js` |
| 2 | `node tests/qa/sim-playthrough.js` | **0** | <1s | `victory: true`、`simTime: 55.3`、`steps: 3658`、`god: false`、`zone: zone_throne`、`stats.deaths: 0`、`rests: 2`、`parries: 1`、`perfectDodges: 4`、`maxCombo: 20`、`adRevives: 0`、`adDropProtects: 0`；`skills: [ember_slash, skyfall, shadow_raid, finale]`（4 个）；`passives: [ember_heart]`；`boss: {hp:0, maxHp:380, dead:true, phase:2}` |
| 3 | `node tests/e2e/run-e2e.js`（临时副本，原样脚本） | **0** | 125722ms | `tests: passed=28 failed=0 skipped=0 \| checks: passed=396 failed=0`；A1 `bootMs=234ms`、请求数 20、全部本地；A/B/C/B9/B8c 各场景通过（含 v1 的 4 技能、Mock 复活 50%/1.5s、180s 冷却） |
| 4 | `node tests/e2e/store-smoke.js`（仓库内直跑） | 1（异常） | — | 第 1 次：6 项 ok → `FAIL 正式商店包无页面异常/console 错误`（1 条 `ERR_CONNECTION_RESET`）→ 截图 `tests/qa/shots/store-01-title.png` `EPERM`（沙箱禁止写仓库）；第 2 次：前 6 项 ok、console 检查通过 → 同位置 `EPERM` |
| 5 | `node tests/e2e/store-smoke.js`（临时副本） | 1 | — | 第 1 次：`FAIL 正式商店包无页面异常/console 错误`（2 条 `ERR_CONNECTION_RESET`，`AV.Game is not a constructor` 启动失败）→ 第 2 段 `EXCEPTION Error: waitFor timeout: game boot last=false`；第 2 次：**pass=18 fail=1**，唯一失败仍是 `正式商店包无页面异常/console 错误`（8 条 `ERR_CONNECTION_RESET`），其余功能断言（无 QA 句柄/无同意/无广告/死亡只显示放弃回祭坛/无外网请求等）全部通过 |
| 6 | `node tests/e2e/perf-mobile.js`（临时副本，原样脚本） | 0（脚本缺陷，见下） | 第 1 次 32690ms | 第 1 次：`D19-perf-desktop` 通过（5/5）：bootMs 132ms；标题 avg=59/minBucket=56.1/maxFrameMs=33.3/appFps=56；游玩待机 avg=60/minBucket=60/maxFrameMs=16.8/appFps=60；Boss P2 avg=60/minBucket=60/appFps=60；随后 844×390 启动 `FATAL: Error: waitFor timeout: game boot last=false`，其余 10 项未执行，但进程结束仍打印 `tests: passed=1 failed=0 skipped=0`、退出码 0。第 2 次：桌面启动即 `FATAL: waitFor timeout: game boot last=false`，`passed=0 failed=0`，退出码仍为 0 |
| 7 | `node tests/e2e/perf-mobile.js`（临时副本；仅把临时副本 `qa-helpers.js` 的静态服务器由 `python3 -m http.server` 换为 Node 内置 `http` 小服务器，游戏源码/断言未动） | **0** | 67457ms | **11/11 tests、224/224 checks 全部通过**；bootMs：桌面 149ms、844×390 106ms、667×375 102ms、390×844 110ms；性能：1280×720 标题 avg=59.5/min=58/app=60，待机 avg=60，Boss P2 avg=58.6/min=48/maxFrame=116.7/app=60；844×390 dpr2 待机 avg=60，Boss P2 avg=59.5/min=54/maxFrame=66.6/app=60；清理校验 serverStopped=true、debugPortsFree={9480:true}、4 个 profile 全部删除；D20/D21 布局与触屏检查 224 checks 全过 |

> 说明：第 7 项仅为 Wave 0 取基线数字的临时绕行（临时副本、非仓库文件），不替代原脚本；Wave 2 建议把 `qa-helpers.js`/`harness.js` 的静态服务器正式改为 Node 静态服务器（参考《消消星球》R-08 已修复方案）或增加启动重试，并在失败路径显式设置失败退出码。

### 1.3 基线结论与风险

- v1 功能测试（单测/模拟通关/E2E）基线健康；v1.1 改造必须**保留并更新**既有 183 单测与 28 项 E2E 的覆盖面，不得靠删测试换绿。
- 历史参考（`docs/bot-reports/07-qa.md` / `docs/06-acceptance-report.md`，**本轮未复跑**）：QA 独立 E2E 28/28、396/396；perf-mobile 11/11、224/224；主控 `ad-flows.js` 78/78 checks；无广告 `playthrough.js` 通关（declined/ granted 均 0 广告事件）。这些仅作对比基线，不作 v1.1 结果。
- 基线既有观察项仍有效：BUG-QA-02（Boss 战 `boss_limit` 被 `checkpoint_limit` 遮蔽，信息级/设计观察）、BUG-QA-03（次级触控目标 <40–44px，低优先级 UX 观察）、BUG-QA-04（已修复：余火殿堂 tab 32px）。v1.1 改版后需按新 UED 44×44 命中区目标复核，不能直接沿用“接受现状”的结论。
- **禁止运行旧 `scripts/build-store-package.js`**：它开头会 `rmSync(release/taptap-store/ashen-vow)` 且依赖旧 `index.html` 固定字符串；v1.1 必须新增 `scripts/build-taptap-v1.1-package.js` 只写 `release/taptap-v1.1/`，并保护旧归档（`release/taptap-store/ashen-vow-h5-store.zip` sha256 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`）。

---

## 2. v1.1 测试矩阵

> 优先级：P0 = 上线/提审红线或核心流程；P1 = 本轮必须通过（可带明确记录的非阻断项除外）；P2 = 体验/观察。测试层：U = Node 单测；S = `sim-playthrough`；E = 浏览器 E2E（headless Chrome）；L = 布局/触控审计；P = 性能；K = 商店包/构建检查；M = 人工/环境受限项（如实标注未覆盖）。
> 所有断言数值以**最终冻结的 `01-prd.md` + `04-compliance-ads.md` + `02-ued-mobile-controls.md`** 为准；实现后测试优先读 `AV.CONFIG`，并保留关键硬编码验收值（防止“配置和预期一起改错”）。

### 2.1 操控、摇杆、键位与布局（对应 owner 反馈 1）

| 用例 ID | 优先级 | 层 | 场景/步骤 | 通过标准 |
|---|---|---|---|---|
| QA-CTL-01 | P0 | E/L | 844×390（dpr2, mobile）在 `#joystick-zone` 原位 touchStart → 右拖 +40px → 松手 | `input.axis()≈1`（±0.02）、`player.state==='run'`、`facing===1`、`#joystick-knob` transform ≈40px、`data-state` 经历 `active→full→returning→idle`；松手后 `axis()===0`、`down.left/right=false`、无 `.is-down/.is-held`、摇杆头/底座复位（120ms 后 idle） |
| QA-CTL-02 | P0 | E/L | 左拖 -30px；死区 5px；20px；满推 40px；垂直方向拖动 | -30px → `axis<0`、`facing=-1`、`down.left=true`；5px（<6px 死区）→ `axis===0` 不移动；20px → `axis∈(0.55,1)`（UED 计算 ≈0.735，容差 ±0.05）；40px → `axis===1`；垂直 dy 不改变轴/摇杆头 y |
| QA-CTL-03 | P0 | E/L | 左半屏浮动触发：在摇杆区非原位（如 x=150,y=200）按下拖动 → 松手 | 底座中心≈触点（被钳制在合法范围，底座完整留在摇杆区/视口内），拖动映射正确；松手底座/摇杆头回常驻位 |
| QA-CTL-04 | P0 | E/L | 多点触控：finger1 摇杆向右保持 + finger2 点普攻/技能/格挡；再反向（右手按住 + 摇杆拖动）；3 指同时 | 同一时刻 `axis≈1` 且攻击/技能触发，互不抢占；finger2 抬起后 `down.light=false`、axis 仍≈1；finger1 抬起后 axis=0 且右手状态保留；3 指无冲突 |
| QA-CTL-05 | P0 | E/L | 异常释放：拖动中 `touchCancel`；`window.dispatchEvent(new Event('blur'))`；`document.hidden=true + visibilitychange`；打开暂停/教学/死亡/祭坛面板 | 均立即 `axis()===0`、无 `.is-active/.is-full/.is-down/.is-held`、knob 回中；面板关闭后摇杆可重新拖动 |
| QA-CTL-06 | P1 | E/L | 摇杆区与按钮边界：在摇杆区最右缘按下不触发技能/饮药/交互；在 `#btn-attack` 中心按下后拖入摇杆区 | 摇杆区不抢占按钮；按钮按下触发一次且 pointer capture 不被摇杆夺走（命中点用 `elementFromPoint` + 真实 touch 验证） |
| QA-CTL-07 | P0 | E/L | 触屏无键帽：844×390/667×375 下检查 `#touch-controls` 与 `#interact-wrap` | `querySelectorAll('.keycap').length===0`；可见文本不出现 `W/A/D/Q/E/R/F/J/K/L/H` 键帽或「空格」；`#app.dataset.input==='touch'` |
| QA-CTL-08 | P0 | E/L | 教学/操作说明分流：触屏首次进入 vs 桌面（键盘/无 touch） | 触屏教学含「摇杆/普攻/战技/互动」，不含 `A / D`、`Q / E / R / F`、`空格`、`Esc`；桌面 `.key-grid` 可见并含 A/D、J/K、空格、L、H、W、Esc 及新技能键 `1/2`；桌面「操作说明」面板保留键帽说明 |
| QA-CTL-09 | P0 | E | 键盘完整回归：A/D/←→ 移动、J/Z 轻击、K/X 重击、空格闪避、L/C 格挡弹反、Q/E/R/F/1/2 技能、H 饮药、W/↑/Enter 交互、Esc/P 暂停 | 桌面 1280×720 全动作真实键盘触发成功（沿用 `run-e2e`/`playthrough` 方式）；无键位丢失/冲突 |
| QA-CTL-10 | P0 | L | 三分辨率 844×390（含安全区 safe-l/r=44、safe-b=21 与全 0 两档）、667×375、1280×720：控件 AABB 与安全区 | 所有 `#touch-controls button` 与 `#joystick-base` 不越界（安全区公式生效；与 UED §4.2 坐标 ±1px 或安全区偏移一致）；`#joystick-zone` 右沿 ≤ min(`skill-grid.left`,`interact.left`)−15；摇杆区 top ≥ HUD bottom；战技 6 键 3×2 行/列对齐 ±1px、顺序固定 `[ember_slash, flame_whirl, fire_lance, shadow_raid, skyfall, finale]` |
| QA-CTL-11 | P0 | L | 控件两两重叠：joystick-base、btn-attack、dodge、guard、heavy、heal、6×skill-btn（及 #btn-interact） | 重叠面积 = 0（±1px 容差）；HUD 与操作区无遮挡；Boss 血条可见时与左右 HUD 不重叠；无横向/纵向溢出 |
| QA-CTL-12 | P0 | L | 触控目标尺寸与普攻主键区分：三分辨率 | 所有主要控件 ≥44×44（手机 48，桌面 56，普攻 72/84）；HUD 图标与关闭 X 视觉可 34px 但命中区 44×44（中心 ±20px 点击仍触发）；`#btn-attack` 宽 ≥1.4× 战技按钮宽；死亡/同意/隐私主按钮高 ≥48（矮屏 ≥44） |
| QA-CTL-13 | P0 | L | 中央 55% 视野（x 22.5%–77.5% × y 22.5%–77.5%）与操作控件 | 普攻主键/摇杆底座交集 = 0；仅战技上排允许擦入（844 ≤46px、667 ≤28px、1280 = 0）；无任何 `.ctrl-btn` 尺寸超过 `--ctl-atk` |
| QA-CTL-14 | P1 | L | 安全区覆盖模拟：CDP `Emulation.setSafeAreaInsetsOverride` 或 `--safe-*` 注入 safe-l/r=44、safe-b=21；以及全 0 | 844×390 下左侧摇杆整体左移 44/下移 21、右侧整体右移 44/下移 21、战技栏下移 21（与 UED §4.3 公式一致）；无新重叠/越界 |
| QA-CTL-15 | P1 | L | 竖屏 390×844：`#rotate-gate` 显示并提示横屏；切回 844×390 | 竖屏时 gate 可见、`#touch-controls` 隐藏/不可点；切回后 gate 隐藏、标题/同意/摇杆恢复可用，无残留（沿用 D20-portrait 回归） |
| QA-CTL-16 | P0 | E/L | 普攻 vs 技能 UI 区分（三分辨率）：`#btn-attack` vs 6 个 `.skill-btn` | 普攻主键暖金/剑斩图形/无冷却/文本含「普攻」；6 技能各有 `data-skill-id`、技能名/单字图标、技能色（符合 `03-art-vfx` 色相表）、分组标题/分隔（普攻/战技/生存）；普攻尺寸/颜色/分组与技能明显不同；未觉醒态 `.is-locked` + `aria-disabled=true` +「未觉醒」，点击不扣精力不施放；冷却 `data-cd-state='cooling'` + 环/遮罩 + `Math.ceil(cd)` 秒数；精力不足瞬时抖动 ≤~220ms 且不常驻；按下/按住 `.is-down/.is-held` 状态正确 |
| QA-CTL-17 | P1 | E/L | 饮药/交互/冷却状态细节：空瓶、交互胶囊位置、暂停/死亡恢复 | 空瓶 `.is-empty` + `×0` + 提示「余火露已用尽」不扣资源；交互胶囊仅在可交互时出现且不与常驻控件重叠；暂停/死亡/教学隐藏操作区并 `releaseAll`，恢复后可继续操作 |
| QA-CTL-18 | P2 | M | 真机/不同机型真机触控（iOS/Android WebView、真实刘海安全区、系统手势区） | 本机无真机/模拟器/宿主；仅在计划中标注为**未覆盖外部项**，不得以 headless 结果冒充实机 |

### 2.2 六技能、解锁、施放与冷却（对应 owner 反馈 5）

| 用例 ID | 优先级 | 层 | 场景/步骤 | 通过标准 |
|---|---|---|---|---|
| QA-SKL-01 | P0 | U | `config.skills`/`skillOrder`：长度、顺序、slot、key、伤害/消耗/冷却/iframes/解锁字段 | 6 技能顺序 `[ember_slash, flame_whirl, fire_lance, shadow_raid, skyfall, finale]`，slot 0–5，key `Q/1/2/E/R/F`；逐项断言 PRD §2.1 数值（ember_slash 32/18/5s/iframe 0.28/healStamina 6；flame_whirl 2×20 AOE 74/24/7s/0.32；fire_lance 44 线 180×26/pierce/burn 3×0.5=18/30/8s/0.26；shadow_raid 3×14/17/4.5s/0.42；skyfall 56 R88/36/11s/0.55；finale 4×21+54 R102/48/15s/0.68） |
| QA-SKL-02 | P0 | U | 解锁链与顺序：`refreshUnlocks` 真实进度驱动 | `ember_slash` 初始；首次击杀（kills≥1）→ `first_blood` + `flame_whirl` 同一轮解锁；maxCombo≥5 → `combo_5` + `fire_lance`；击败精英 → `shadow_raid`；maxCombo≥10 → `skyfall`；首次击败 Boss → `finale` + `ember_heart` + `boss_slayer`；首周目 Boss 前 `finale` 不可释放/按钮未觉醒 |
| QA-SKL-03 | P0 | U | 广告不参与解锁：`ads` 各计数/consent 任意取值 | `Progression.refreshUnlocks` 不读 ads/consent；即使 `runRevives=99`、`checkpointBlessingUsed=1` 等也不解锁/不加深任何数值；广告文案不存在「看广告解锁技能」 |
| QA-SKL-04 | P0 | U | 旧存档迁移/补发：v1 存档 fixture（4 技能、9 成就、`first_blood=true`、`maxCombo=6`；另 `maxCombo=2`） | 加载后 v1 已有技能/成就/淬火/碑文保留；`first_blood=true` → 补发 `flame_whirl`；`maxCombo≥5` → 补发 `fire_lance`；`maxCombo=2` 仅补 `flame_whirl`；新 ads 字段填默认且不污染；存档键 `ashen_vow_save_v1` 兼容 |
| QA-SKL-05 | P0 | U | `flame_whirl` 行为：施放、两段 AOE、击退、无敌、不位移、冷却/精力 | 两段各 20 伤害、半径 74 命中 360° 多敌；每段削韧 20、击退 34、末段 finalHitstop 85；`iframe=0.32` 内 enemyStrike 落空；期间 x 不位移/朝向锁定；冷却 7s、耗精 24；多段每目标每段叠连击 +1 |
| QA-SKL-06 | P0 | U | `fire_lance` 行为：直线矩形 180×26 穿透全部敌人、灼烧 6 跳×3、刷新不叠加、灼烧击杀、无敌 | 直线路径上多个敌人全部命中（不因首个敌人中断）；每个命中敌人挂 burn（3s、0.5s/跳、3 点、刷新不叠加）；灼烧击杀触发余火入账与击杀余烬回复；灼烧伤害不吃连击/破防/暴击；`iframe=0.26`；冷却 8s、耗精 30 |
| QA-SKL-07 | P1 | U | 其余 4 技能保留并强化数值/行为 | `shadow_raid` 3×14、末段慢动作 0.20/顿帧 95；`skyfall` 56、半径 88、0.30s 跃起；`finale` 4×21+终段 54、半径 102、慢动作 0.26；各技能冷却/无敌帧与 PRD 一致；多段技能每段可触发连击/破防/处决判定 |
| QA-SKL-08 | P0 | E | 真实输入施放 6 技能 + 冷却拒绝/恢复 + 精力不足拒绝（不扣资源） | 触屏点按 6 按钮与桌面按 Q/1/2/E/R/F 均进入对应技能态并命中；冷却中点击不施放、不扣精力、飘字提示、按钮显示秒数；精力不足不施放不扣资源；解锁后按钮从锁态变为可用；死亡/复活/休息后冷却清零 |
| QA-SKL-09 | P0 | E | 新技能早期解锁可达性（真实流程/受控布置注明）：首杀解锁 `flame_whirl`，5 连解锁 `fire_lance` | 首次击杀后解锁揭示卡出现 `flame_whirl` 且按钮可用；5 连击后 `fire_lance` 解锁并可用；无广告参与；解锁弹窗文案按设备（触屏不含键名、桌面含已装备键位 `1/2`） |
| QA-SKL-10 | P1 | E/U | 技能命中/灼烧与 Boss 交互 | `fire_lance` 对 Boss 穿透/灼烧生效但不处决；灼烧不打断 Boss 转场/不错误触发硬直；多段技能期间无敌帧可挡 Boss 招式；技能伤害享受连击/破防/祝祷加成（按 PRD §3.2 公式） |
| QA-SKL-11 | P1 | E/U | 技能多次释放/连续循环无异常 | 844×390 与 1280×720 连续 6 技能循环 30–60s：无 console/page error，冷却/精力/粒子/HUD 状态一致，无负冷却/负精力/NaN |
| QA-SKL-12 | P2 | M | 真人手感与技能平衡（30–45 分钟通关目标） | 本机无人力真实玩家体验；由模拟通关死亡 0–2 + 人工抽查记录，真人耗时/挫败感标注为未覆盖外部项（如 owner/lead 另安排试玩再补） |

### 2.3 普攻/技能区分与关键特效（对应 owner 反馈 2、5；对齐 `03-art-vfx.md`）

| 用例 ID | 优先级 | 层 | 场景/步骤 | 通过标准 |
|---|---|---|---|---|
| QA-FX-01 | P0 | U | `fx.js` 新增/扩展特效 API 单测 | 新预设/方法（火轮、火线、处决、重燃清屏火环、余温、暴击星爆、弹反火花等以美术 §3.2 最终命名为准）粒子计数、寿命、`maxParticles` 上限、`update(5)` 清空、假 ctx 不抛错；既有策略用例保持 |
| QA-FX-02 | P0 | E | 普攻三连/重击 vs 六技能 FX 事件与参数（确定性断言，非仅截图） | 通过 `game.on(...)`/fx 可观测计数/事件钩子断言：普攻白/金短弧、无残影/无慢动作；`ember_slash` 橙红大弧 R66 + 突进、hitstop 85/shake 0.50；`flame_whirl` 360° 双环/轮辐、2 段错峰；`fire_lance` 直线 180×26 + 枪尖；`shadow_raid` 3 道紫青弧 + 慢动作 0.20；`skyfall` 陨星+冲击环、hitstop 130/shake 0.82；`finale` 五段白金弧 + X 爆裂、慢动作 0.26/顿帧 150；六技能主色不同（色相表）；音效调用名区分（普攻 light/heavy vs 各技能专属） |
| QA-FX-03 | P1 | E | 关键战斗反馈：暴击星爆、破防/处决、完美闪避青色脉冲、弹反火花/冲击环、击杀余烬爆散+吸取、受击余火余温、Boss 转场/击杀慢动作 | 对应事件发生（crit/poise_break/execute/perfect_dodge/parry/enemy_killed/player_hurt/boss_phase/boss_defeated）且 FX/飘字/文本符合美术规范；「破防」「处决」「余火余温」飘字出现；处决顿帧 140ms/震屏 0.9/慢动作 0.12 |
| QA-FX-04 | P1 | E | 复活/余火重燃演出 | 常规复活不播放清屏火环；重燃播放「余火重燃」清屏火环（`spawnRebirthNova` 等）并清屏；视觉不遮挡 HUD/按钮（截图） |
| QA-FX-05 | P1 | E | 截图对比：每技能施放瞬间、普攻、破防/处决、重燃、死亡面板（三分辨率代表帧） | 存 `tests/qa/shots/qa-v11-fx-*.png`；肉眼/像素可辨技能形态与色相差异；不要求逐像素黄金图，但需人工复核记录（QA 自检） |
| QA-FX-06 | P2 | M | 音效听感与设备音量 | headless `--mute-audio` 无听感；仅断言音效调用/配置存在，真实听感标注未覆盖 |

### 2.4 难度下调与爽感机制（对应 owner 反馈 3、6）

| 用例 ID | 优先级 | 层 | 场景/步骤 | 通过标准 |
|---|---|---|---|---|
| QA-GAM-01 | P0 | U | 配置数值验收（PRD §1/§6.2 A） | 玩家：`maxHp=120`、`maxStamina=110`、`staminaRegen=28`、`staminaRegenDelay=0.45`、`speed=104`、`flasks=4`、`flaskHeal=50`、`flaskUseTime=0.45`、`flaskMoveFactor=0.55`、`hurtInvuln=0.60`、`hitstun=0.20`、`knockback=13`、`parryWindow=0.20`、`blockDamageMul=0.15`、`blockStaminaMul=0.75`、`guardBreakStun=0.50`、`reviveInvuln=2.0`、`attackBuffer=0.25`；`crit 0.18/1.65`；`dodge.cost=14/speed=244/duration=0.30/iframeEnd=0.24/cooldown=0.08/perfectRefund=8/perfectBuff=0.35/perfectBuffDuration=1.8`；`combo.window=3.0` + 3/5/10 档 0.08/0.15/0.25；`onKill`/`execute`/`emberWarmth` 存在且值符合 §3；`upgrade.hpPerLevel=10/damagePerLevel=0.05`；`world.corpseRadius=46`；敌人/Boss 数值按 PRD §1.4（husk 34/9 伤害、acolyte 24/8、sentinel 160/15/17、boss 330、五招表与 AI 默认表一致）；`attacks` light1/2/3 15/18/26 耗精 8/8/11、heavy 40/18/startup 0.34/recovery 0.40；`achievements` 10 个含 `combo_5`；被动数值 `ember_heart maxHp 24`、`counter_ember parryHeal 8`、`read_eye perfectDodgeRefund 6 / parryWindowMul 0.25` |
| QA-GAM-02 | P0 | U | 击杀余烬回复（Ember Siphon） | 普通击杀回复 `ceil(maxHp*5%)`（120→6）+8 精力；精英 12%/+15；Boss 20%/+25；不超过 maxHp/maxStamina；技能/灼烧/弹反火弹击杀均触发；满血不溢出；不补药瓶；无来源击杀不触发 |
| QA-GAM-03 | P0 | U/E | 连击增伤（Combo Momentum） | 同敌人/无暴击下 combo 0/3/5/10 伤害比 `1:1.08:1.15:1.25`；窗口 3.0s 过期清零、受击不清零；达到 3/5/10 触发「余火渐盛/烈焰缠身/不熄之怒」提示与 HUD 换色/小标；`combo_5`/`combo_10` 成就按 5/10 解锁；与破防/暴击/余温/祝祷乘算顺序符合 PRD 公式 |
| QA-GAM-04 | P0 | U/E | 破防/处决（Break & Execute） | 普通敌人韧性归零 → 破防硬直 0.90s、elite 1.25s、boss 1.35s；破防期直接伤害 ×1.35；非 Boss 且 hp/maxHp≤0.15 时下一次直接命中直接处决（无论原始伤害）；Boss 不处决只 ×1.35；`roar` 中不进入破防；处决触发 FX/飘字/顿帧/慢动作；灼烧跳伤不吃 ×1.35 |
| QA-GAM-05 | P0 | U/E | 余火余温（Ember Warmth） | 受击（含格挡削血/破防硬直未死）后 2.5s 内再次受击 ×0.8；下一次直接命中 +15% 并消耗（减伤保留到计时结束）；触发当次受击不吃减伤；不叠加只刷新；死亡/休息/回祭坛/新周目清除 |
| QA-GAM-06 | P0 | U/E | 死亡惩罚更温和：余火堆合并、回收半径 46 | 先死掉 18，再携带 16 死亡（未 drop_protect）→ 新堆 34 位于新死亡处；携带 0 死亡 → 旧堆保持 18 原地；`corpseRadius=46` 距离 40 可回收、47 不可；死亡不扣成长/技能/被动/成就/碑文/淬火/药瓶上限；回祭坛满状态；`drop_protect` 不触发合并（返还携带、旧堆保留） |
| QA-GAM-07 | P0 | U/E | 第 3 次倒下「余火重燃」 | `ads.deathsThisJourney` 每次死亡 +1（新游戏/新周目清零；休息/回祭坛/复活/刷新不重置且持久化）；第 1–2 次为常规复活（60% 血/满精/2.0s 无敌）；第 3 次起（含第 4、5 次）面板显示「余火重燃」标识/副标题、按钮升级为「观看激励视频 · 余火重燃」；成功观看 → 满血（含被动/淬火后的 maxHp）、满精、无敌 3.0s（若最终冻结为 2.5s 按冻结值，见 §6）、清除全部敌方弹幕/落火/红圈/延迟伤害、Boss 保留当前血量与阶段（AI 停 2.0s、`parryPressure=0`）、已击败小怪不重生、存活敌人警戒重置 2.0s、冷却清零、不补药瓶、余火堆回滚；第 6 次被 `run_limit` 拦截；免费回祭坛始终可用 |
| QA-GAM-08 | P0 | U/E | Boss 战复活次数与重燃额外机会 | 同一场 Boss 战常规复活 ≤2；`deathsThisJourney>=3` 且重燃机会未用时可额外 1 次重燃（总 ≤3，若最终口径为总 ≤2 见 §6）；进入新 Boss 战/祭坛休息后 `bossReviveUsed/bossRekindleUsed` 清零；Boss HP/phase 始终保留；未满足时禁用原因正确（`boss_limit`/`run_limit`） |
| QA-GAM-09 | P0 | U | 无广告通关与难度目标 | `node tests/qa/sim-playthrough.js`（或最终脚本名）：`victory:true`、`stats.deaths` 0–2、6 技能全部解锁（含 `finale` 在击败 Boss 后可解锁/新周目可用）、`adRevives=0`、Boss `phase=2`、无广告事件；Boss 仍需正常出招/转场/可被弹反，不是木桩；不靠放宽验收成 >2 死亡 |
| QA-GAM-10 | P0 | E | 双端无广告通关：`playthrough.js 1280 720 0 granted` 与 `844 390 1 declined`（或 v1.1 等价） | 两路线 `victory=true`、0 广告事件（无请求/无展示/无奖励）、解锁 6 技能、Boss 击败、可进入新周目；`declined` 路线全程无广告入口/无广告服务；移动端路线若以摇杆驱动需验证拖动/松手 |
| QA-GAM-11 | P1 | E | 旧存档/新周目/持久化 | v1 存档迁移后继续旅程：技能/被动/成就/淬火/碑文保留并补发新技能；新周目保留成长；`deathsThisJourney` 新周目清零、`runRevives/runDropProtects/checkpointBlessingUsed` 新旅程清零；`lastRequestAt` 保留；刷新不能绕过死亡掉落/计数/冷却 |
| QA-GAM-12 | P1 | U/E | 可选「余火庇护」易玩开关（若实现） | 默认关闭；开启后受伤 ×0.75、精力消耗 `ceil(cost×0.85)`；不改敌人血量/不自动弹反/不解锁跳过/不影响成就；HUD 标记「庇护」；本地 `settings.asylum` 持久化；若最终未实现 → 确认入口/文案完全不存在，记 P3 范围说明不阻塞 |
| QA-GAM-13 | P1 | U | Boss 二阶段与配置一致性 | `phase2Threshold=0.5`、转场 `roar` 1.15s 不可打断不破防；P2 伤害 ×1.08/移速 ×1.18/冷却 ×0.86/等待 0.55–0.80s；`config.enemies.boss.attacks` 与 `boss-ai.js` 默认表 id/range/damage/windup 一致（防两处漂移）；NG+1 Boss maxHp 396 |
| QA-GAM-14 | P2 | M | 30–45 分钟通关时长与“被 NPC 打死仍有动力”主观体验 | 模拟脚本只给逻辑时间；真人时长/主观感受需人工试玩，标注未覆盖外部项 |

### 2.5 广告流程（真实 TapTap `window.tap` 口径；本机用 fake `window.tap` 注入）

| 用例 ID | 优先级 | 层 | 场景/步骤 | 通过标准 |
|---|---|---|---|---|
| QA-ADS-01 | P0 | U | `TapTapAdService` 能力检测/适配 | 仅检测 `window.tap.createRewardedVideoAd`（不查 `tt`/不要求 adUnitId/units）；`isAvailable(placement)` 按支持的三个点位判定；无 SDK 返回不可用（异步失败，不伪造成功）；`createAdService` 的 `provider:'auto'` 有 tap→TapTap，无 tap 且无 Mock（商店）→Null/不可用，**绝不自动回退 Mock**；`AV_STORE_RELEASE` 下 Mock 不可用 |
| QA-ADS-02 | P0 | U | 单例/调用生命周期：create/load/show/onClose/onError/onLoad | `createRewardedVideoAd({})` 无参（无 adUnitId）、同一宿主实例复用（多次请求 createCount=1，除非实例失效后重建）；`load()` 有则按 `load→show`，`show` 后才进入播放；启动超时 3000ms（注入短值测）；关闭兜底 120s（注入短值测 `noClose`→failed）；回调只结算一次；BUSY/重复点击不重复 show |
| QA-ADS-03 | P0 | U | `onClose` 发奖判定与错误归一 | 仅 `res && res.isEnded === true` → success；`isEnded:false`/缺失/`'true'`（字符串）/提前关闭 → cancel（不发奖、不扣次数/资源）；`onError(err)` → fail，错误码 `Number(err.errCode ?? err.errno)` 归一（兼容字符串/对象，取不到 fallback）；`load` reject / `show` reject / 同步 throw / create 失败 → 异步失败不 reject；`destroy()` 结算在途请求并清理 |
| QA-ADS-04 | P0 | U | `AdPolicy` 判定顺序与文案 | 冻结口径（默认 `cooldownMs=20000`、`firstLaunchDelayMs=60000`、`limits={perRun:5, perBoss:2, perRunDropProtect:2, perCycleBlessing:1}` 等）；三入口校验顺序按 PRD §5.3（consent/host/首启 60s/重燃机会/`run_limit`/`boss_limit`/冷却/其余）；冷却边界：`19999ms` 拒绝并返回 `remainingMs`，`20000ms` 放行；`beginRequest` 通过即写 `lastRequestAt`（失败/取消也计冷却但不扣次数/资源）；各 `apply*Success` 计数正确、幂等、不重复加 |
| QA-ADS-05 | P0 | U | `ReviveFSM` 三入口合法/非法迁移 | 既有死亡 FSM 用例保持；新增祝祷迁移（beginBlessing/blessingSuccess/blessingFail/blessingCancel）与死亡路径隔离；非法迁移抛错且状态/context/history 不变；失败/取消回到可重试/armed 且不扣次数/资源 |
| QA-ADS-06 | P0 | E | 同意与隐私门控（首次/拒绝/未决定/撤回/重新启用） | 首次弹窗：两个等权按钮（≥48px、无默认聚焦、无预勾选、无倒计时）、Esc/点击遮罩不能绕过、未选择不能进入；拒绝 `consent='declined'` → 不初始化广告服务（`adProvider='none'`/服务空）、死亡/祭坛无入口或禁用并说明 `noConsent`、0 create/load/show、可完整游玩；隐私面板文案与法务 §4.2 一致（含仅主动点击/不自动播放/临时奖励/拒绝可通关/本地存储/无永久出售/首启 60s 等关键词，逐字部分以 04 终稿为准）；撤回同意 → 立即隐藏入口、释放/销毁实例、停止后续请求，已有进度保留；重新启用无需重启生效；清档回到首次同意流程 |
| QA-ADS-07 | P0 | E | 无宿主（`window.tap` 缺失）降级 | `provider:'auto'` 不回退 Mock；三入口隐藏/禁用并说明 `noHost`；0 create/load/show；无 Mock 覆盖层；可完整回祭坛/通关；商店候选包同样适用 |
| QA-ADS-08 | P0 | E | 首次启动 60s 静默（会话/存档口径以 lead 冻结为准，见 §6） | 首次可交互后 <60s：死亡面板不出现广告按钮/奖励说明、祭坛不显示祝祷、0 请求、无倒计时催促；≥60s 后按资格出现；新游戏/新周目不重置（按 PRD 会话口径）或刷新重置（如裁定会话口径）；测试用可注入时钟/受控状态，不缩短正式包配置；断言 `config.ads.firstLaunchDelayMs=60000` |
| QA-ADS-09 | P0 | E | 20s 共用冷却 | 发出请求后 `now+19999ms` 三入口均被 `cooldown` 拦截并显示剩余秒数（`MM:SS` 向上取整）；`now+20000ms` 放行；成功/失败/取消/超时/无填充均写 `lastRequestAt` 并进入冷却但不扣次数/资源；`lastRequestAt` 刷新/新周目保留；冷却期间按钮 disabled 且 `data-reason='cooldown'` |
| QA-ADS-10 | P0 | E | `revive` 常规复活（第 1–2 次倒下） | 面板标题「余火已熄」、常规按钮「观看激励视频 · 原地复活」、免费「放弃并回祭坛」始终可见可用；成功（fake `onClose({isEnded:true})`）→ `hp=ceil(maxHp*60%)`（120→72，144→87，194→117）、精力满、无敌 2.0s、原地、清敌方弹幕/落火、Boss 保留血量与阶段（AI 停 1.5s）、已击败小怪保持 dead、存活敌人重置警戒 1.5s、冷却清零、不补药瓶、余火堆回滚为死亡前状态、`runRevives+1`、Boss 战 `bossReviveUsed+1`；埋点/统计正确 |
| QA-ADS-11 | P0 | E | `isEnded=false`/缺参/提前关闭/取消：不发奖 | 留在死亡页（仍 dead）、不复活、不扣 `runRevives/checkpointCycleRevives/bossReviveUsed/runDropProtects`、不扣余火/尸体/药瓶/资源（与点击前一致）、提示固定「广告未完成，可回祭坛继续。」、免费回祭坛可用、请求计冷却；之后可重试成功（回拨/等冷却） |
| QA-ADS-12 | P0 | E | `onError`/加载失败/无填充/show 失败/超时降级 | 不发奖、不扣次数/资源、留在死亡页可回祭坛；提示固定「广告当前不可用，可正常回祭坛继续。」；`lastRequestAt` 已写入计冷却；不暴露技术错误码给玩家；重试路径（load→show/下次点击）符合预期；无未捕获异常/console error |
| QA-ADS-13 | P0 | E | 第 3 次倒下「余火重燃」端到端 | `deathsThisJourney=3` 时面板 `data-refire`/「余火重燃」横幅/按钮文案切换；成功观看 → 满血满精 + 无敌（按冻结 3.0s/2.5s）+ 满屏清弹幕/落火/红圈/延迟伤害（断言无残留 `projectiles`/延迟队列）+ Boss 血量/阶段保留（AI 停 2.0s、清 `parryPressure`）+ 余火回滚 + 冷却清零 + 不补药瓶 + `runRevives+1`；第 4/5 次仍为重燃档；第 6 次 `run_limit`；免费回祭坛可用 |
| QA-ADS-14 | P0 | E | Boss 战复活与次数上限 | 进入 Boss 战（真实过雾门/受控布置）：削 Boss 至某血量并进 P2，死亡 → 观看成功 → Boss HP/phase 不变（不回满）；同一场再次死亡按规则（常规 2 次 + 若冻结口径允许则 1 次重燃；否则上限 2）；达到上限禁用原因含 `boss_limit`/受周期或冷却影响时记录实际原因；进入新 Boss 战/休息后计数清零；`bossReviveUsed`/`bossRekindleUsed` 持久化正确 |
| QA-ADS-15 | P0 | E | `drop_protect` 守护余火 | 仅 `carriedSouls>0` 时显示；成功观看 → 携带余火全额返还（`progress.souls`=死亡前携带）、**不产生新余火堆**（旧堆保持原样/不回滚合并；原无旧堆则 `corpse=null`）、回最近祭坛满状态（4 瓶）、Boss/普通敌人重置、`stats.adDropProtects+1`、不占 `runRevives`；每局 ≤2（`runDropProtects`），共用 20s 冷却；`carriedSouls=0` 入口不显示；失败/取消不返还、不扣次数/资源 |
| QA-ADS-16 | P0 | E | `altar_blessing` 祭坛焚香祝祷 | 祭坛面板内按钮位于休息/淬火之间且带「观看激励视频」/AD 标识；成功观看 → 伤害 +15%（计入 tempBonus）、受伤 ×0.9（-10%）、持续到下次休息或放弃回祭坛；广告复活后保留；每祭坛周期 1 次（仅 `restAtCheckpoint` 重置，放弃回祭坛不重置计数，防刷）；不占 revive/drop_protect 次数；不卖永久数值/不影响淬火/解锁/成就；失败/取消不生效不扣次数；休息/淬火始终可用；按钮用后禁用并显示已领取文案 |
| QA-ADS-17 | P0 | E | 防误触、定位与合规 UI | 死亡面板出现 0–450ms 广告按钮 disabled（`data-ad-state='arming'`）、默认焦点不在任何广告/放弃按钮、无自动播放（不点击则 `ad_request=0`）、无倒计时催促；450ms 后 armed；广告按钮带「AD/激励视频」标识与奖励说明；「放弃并回祭坛」始终可用且不被遮挡/弱化；播放期间隐藏面板/操作区禁止重复请求，结算后恢复；不自动聚焦；无关闭广告的诱导误点 |
| QA-ADS-18 | P0 | E/U | 文案口径审计（游戏内+商店包） | 不出现「10 秒/10s/固定 10 秒/免费领取/点击即得/必得/100%」；广告时长由平台决定；按钮统一「观看激励视频」/「观看视频广告」+ 奖励说明；三档复活文案/祝祷文案/失败提示与 `config.ads.labels` 及法务 §4.4 一致；数字（60%、2.0s、清屏、次数）与 `config`/实际行为一致；不出现「无广告」旧卖点（开发版）与「Mock/本地测试/占位」（商店包） |
| QA-ADS-19 | P1 | E/U | 埋点与 `#ad-metrics` | 事件名与 PRD §5.4 一致（含 `ad_offer_show` reason、`ad_click/request/complete/fail/cancel/reward`、`revive_success` 带 `rekindle`、`rekindle_success`、`altar_blessing_success`、`player_death` 带 `deathsThisJourney` 等）；本地统计数字随事件变化，`#ad-metrics` 与 `analytics.summary()` 一致；仅本地存储，无新增上报请求 |
| QA-ADS-20 | P0 | E | 广告进行中/切后台/销毁 | 点广告后 `adBusy` 为 true 且重复点击不重复请求；广告期间游戏暂停计时/输入/音效（以可观测状态断言）；`onClose`/`onError` 后恢复一致；撤回同意/清档时 `destroy()` 不悬挂 Promise、不残留覆盖层/监听；`window.blur`/`visibilitychange(hidden)` 不在未结束时发奖（按 `isEnded` 判定） |
| QA-ADS-21 | P0 | E | 无广告/拒绝/无宿主/失败/超次/冷却均可通关回归 | 任一降级路径下玩家可「放弃并回祭坛」→ 满状态继续 → 最终通关（`victory=true`），不丢档不重置成长；`down`/`revive` 路径不阻断核心流程；`playthrough.js declined` 路线 0 广告事件通过 |
| QA-ADS-22 | P1 | E | 广告入口显示/禁用矩阵（三入口 × consent × host × 60s × 冷却 × 次数） | 按 UED §6.3/PRD §5.3 逐格断言：隐藏/显示/disabled + `data-reason` + 提示文案；`first_launch_gate` 隐藏且无倒计时；拒绝/无宿主不显示广告奖励说明；已用尽/冷却禁用并显示原因/剩余时间；商店包有宿主且同意时才显示真实入口 |
| QA-ADS-23 | P1 | U/E | 广告经济边界：不卖永久数值/不解锁/不影响淬火 | `progression.js` 不读 ads；广告前后永久属性（maxHp/伤害/技能/成就/淬火）不变（除临时祝祷/余温/完美闪避/反击等临时增益按规则到期清除）；广告不改变淬火费用/等级；`stats.ad*` 只做统计；不可能通过存档/广告字段绕过解锁 |
| QA-ADS-24 | P2 | M | 真实 TapTap 宿主/广告位/填充/SDK 版本/切后台/来电/弱网 | 本机无 TapTap 客户端/真机/广告位/平台回执；以 fake `window.tap` 验证协议与降级边界；**真机联调、平台隐私声明、广告位审批、填充率、收益**列为未覆盖外部门禁；不得将 fake 结果写成真实广告通过 |

### 2.6 商店候选包、合规与无测试后门

| 用例 ID | 优先级 | 层 | 场景/步骤 | 通过标准 |
|---|---|---|---|---|
| QA-PKG-01 | P0 | K | 构建产物：`node scripts/build-taptap-v1.1-package.js` 产出 `release/taptap-v1.1/`（stage+zip+build-info.json+sha256） | zip 顶层单目录 `ashen-vow/`；含 `index.html/css/src/README.txt`；`build-info.json` 生成时间/文件数/字节数/sha256/排除清单/模式；zip `sha256`/字节/文件数与 build-info 一致；`unzip -t` 无错；包内入口 `index.html`；大小/文件清单记录 |
| QA-PKG-02 | P0 | K | 商店包无 Mock/无开发占位：解压后 grep 全包（含 index.html、css、src、README） | `mock-ad.js` 不存在且 `<script>` 不加载；`MockAdService\|本地测试广告\|本地测试\|测试占位\|adSimMode\|模拟广告\|Mock\|AV_STORE_RELEASE_QA\|window.AshenVow\|10 秒\|10s\|固定 10 秒` 0 命中（允许 `data-*`/内部注释按最终约定；最终以构建脚本输出校验摘要 + 独立 grep 为准）；无 QA 调试句柄/测试开关/测试脚本/本地路径/密钥 |
| QA-PKG-03 | P0 | K | 旧归档保护：`release/taptap-store/` 不得被覆盖/改动 | `release/taptap-store/ashen-vow-h5-store.zip` sha256 仍为 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`；`git status/diff` 对 `release/taptap-store/**` 为空；旧 `scripts/build-store-package.js` 未被调用或已被保护；新包与旧审核包 908896 分开归档 |
| QA-PKG-04 | P0 | E/K | 商店包无 QA 句柄真实路径（不带注入）：直接加载 stage 包 | `window.AshenVow === undefined`；无 `window.tap` 时无广告入口/无 Mock 覆盖层；标题/教学/开局/死亡只显示「放弃并回祭坛」；可完整进游戏；无外网请求/无 console/page error；设置无「本地测试广告模拟」；隐私文案与法务商店版口径一致且不含 Mock/占位 |
| QA-PKG-05 | P0 | E | 商店包 + 临时副本注入 QA/时钟（不污染正式包）：同意/拒绝/宿主能力 | `storeRelease===true`；同意弹窗出现（v1.1 商店版为真实广告口径）；拒绝 → provider 不可用/无入口、0 请求、可通关；设置隐藏 Mock 下拉；隐私面板无广告开关越权/文案合规 |
| QA-PKG-06 | P0 | E | 商店包 + 临时副本 + fake `window.tap`：真实广告协议路径 | 同意 → 宿主可用且满 60s → 死亡 → `#btn-revive` 显示且点击调用 `window.tap.createRewardedVideoAd({})`；`isEnded=true` 发奖复活；`isEnded=false` 不发奖；祭坛祝祷可领；无 Mock/本地覆盖层；`adProvider='taptap'`；`window.AshenVow` 在真实包仍不可见（仅测试副本注入）；无外网请求（除 fake 宿主由脚本模拟）/无异常 |
| QA-PKG-07 | P0 | E/U | 网络与权限审计：同意/拒绝/撤回/无宿主/点击广告全流程 | H5 自身 0 新增 fetch/XHR/WebSocket/sendBeacon/外链脚本；无新增第三方 SDK/广告域名；无新增权限申请；请求仅本地静态资源（fake 宿主不产生网络）；`localStorage` 仅出现约定键/字段（`ashen_vow_save_v1`、`ashen_vow_consent_v1`、`ashen_vow_analytics_v1` 等），不存广告内容/个人信息 |
| QA-PKG-08 | P1 | E/K | 包体结构与大小/资源完整性 | 包内脚本/样式/资源路径全相对；缺失资源 0；大小记录（参考 v1 约 0.9–1.2MB 量级，v1.1 如实记录并与旧包对比，不设无依据硬上限）；无 `.git`/tests/docs/node_modules/临时文件 |
| QA-PKG-09 | P1 | K | 构建可复现（同源码重复构建） | 除时间戳/zip 元数据外，stage 文件清单与源码一致性可核对；`build-info.json` 记录 commit/源哈希（若实现）；重复构建 sha256 稳定或差异原因说明；不修改仓库源码/旧归档 |
| QA-PKG-10 | P2 | M | 平台提审/隐私声明/广告位开通/商店素材更新 | owner/运营/法务外部动作，非 QA 本轮执行；QA 只检查包与文案一致性并列为上线外部门禁 |

### 2.7 性能与移动端（dpr2）

| 用例 ID | 优先级 | 层 | 场景/步骤 | 通过标准 |
|---|---|---|---|---|
| QA-PRF-01 | P0 | P | 1280×720 与 844×390（dpr2, mobile）：标题/游玩待机/Boss 二阶段（Boss 攻击+玩家连击特效）/六技能+灼烧+处决+重燃特效密集场景 | 记录 `avgFps/minBucket/maxFrameMs/appFps/frameMsAvg/tickAvg/tickP95/tickMax` 与 bootMs（≥3 次或关键场景各一次）；目标不劣于 v1 基线（v1 headless：标题 avg≈59、待机/P2 avg=60、minBucket≥56.1、maxFrameMs≤33.3；本项目目标 ≥55–60fps headless 口径）；如实注明 `--disable-gpu` 软件渲染不代表真机 |
| QA-PRF-02 | P0 | P/U | 粒子预算与降级 | 峰值粒子数 ≤ `maxParticles`/美术预算（按 `03-art-vfx` §4.2 最终值）；多段技能/重燃/处决瞬间不超上限；LOD 降级触发后帧率恢复（若实现按美术 §4.3 记录；未实现按 P3 记录）；对象池复用无明显泄漏（长跑 60s 计数稳定） |
| QA-PRF-03 | P1 | P/E | 摇杆/冷却环/触控事件性能 | `pointermove` 只更新 transform/axis，不逐帧全量读布局；冷却环更新节流；连续拖动 10s + 技能连发无明显掉帧/无长任务；按钮 `.is-down` 状态无泄漏 |
| QA-PRF-04 | P1 | P | bootMs 与首屏稳定性 | bootMs 目标 <3000ms（v1 基线 132–234ms）；多次启动取分布并记录；无 console/page error（含 Chromium 连接 reset 筛查，测试基础设施问题不记为产品缺陷但需单独列出） |
| QA-PRF-05 | P1 | L/E | dpr2 移动端渲染清晰度与布局（844×390、667×375） | canvas 按 DPR 缩放清晰；文字不模糊/不裁切；触屏控件 48px 视觉与命中一致；横屏安全区（刘海/圆角）不遮挡 HUD/控件；竖屏 gate 正常 |
| QA-PRF-06 | P2 | M | 真机中低端 GPU/WebView 帧率与发热/内存 | 本机无真机/低端设备；仅 headless 口径，真机性能列未覆盖外部项，不虚报 |

### 2.8 回归重点（v1 已有能力不得回退）

| 用例 ID | 优先级 | 层 | 覆盖 |
|---|---|---|---|
| QA-REG-01 | P0 | U | 既有 5 个单测文件全部保留并更新：ads/boss-ai/combat/fx/save-progression；183 用例覆盖面不减少（新增 >183），失败 0 |
| QA-REG-02 | P0 | E | `run-e2e.js` 原 28 项覆盖面保留：启动无外网/同意弹窗/标题/教学/祭坛/余火殿堂/暂停/设置/存档/清档/死亡/复活/守护/放弃/失败取消/Boss/解锁/新周目/性能/三分辨率/触屏/竖屏；选择器与 v1.1 语义更新后仍全绿 |
| QA-REG-03 | P1 | E | `ad-flows.js` 旧场景按 v1.1 重写或保留旧文件不跑；新 `ad-v11-flows.js` 覆盖三入口/频控/重燃/失败降级/同意/撤回/无宿主；旧 `store-smoke.js` 针对冻结归档继续通过或明确记录其基础抖动（不影响新包验收） |
| QA-REG-04 | P0 | E/S | 无广告通关双端（桌面/移动 declined）+ 模拟通关；v1 存档迁移；首屏无外网；本地存档刷新继续 |
| QA-REG-05 | P1 | E | 桌面键盘全操作回归（含旧键位 + 新技能 `1/2`）；触屏无键帽；暂停/设置/隐私/殿堂/碑文/解锁揭示/胜利/新周目/清档 |
| QA-REG-06 | P1 | E/U | 埋点/统计/`#ad-metrics`/存档键/analytics 兼容；旧 `ashen_vow_save_v1` 与新字段兼容；旧商店归档未动 |
| QA-REG-07 | P1 | E | 外观回归：标题/教学/殿堂/设置/隐私/死亡/胜利在三分辨率无溢出/无遮挡（布局审计 + 截图） |
| QA-REG-08 | P2 | — | 可选「余火庇护」若未实现：确认无入口/无文案/不阻塞；若实现：按 QA-GAM-12 单测 + E2E |

---

## 3. 需要新增或改造的测试脚本清单

### 3.1 单测（`tests/unit/*.test.js`）

| 文件 | 动作 | 内容 |
|---|---|---|
| `tests/unit/ads.test.js` | 改造/扩展 | `require` 加入 `mock-ad.js`（若拆分）；`TapTapAdService` 全部改为 `window.tap` 口径（`createRewardedVideoAd({})` 无参、单例、`load→show`、3s 启动超时、120s close 兜底、仅 `isEnded===true` 发奖、`isEnded:false`/缺参/字符串、`onError`/错误码归一、重入/BUSY、destroy/撤回）；`createAdService`（auto 优先 TapTap、无宿主不回退 Mock、store 禁 Mock）；`AdPolicy` 新默认 20s/60s/5/2/2/1、三入口判定顺序与文案、apply*Success；`ReviveFSM` 祝祷迁移 |
| `tests/unit/combat.test.js` | 改造/扩展 | 数值改读 CONFIG 并保留硬编码验收值（HP 120/4 瓶/50/0.60 等）；6 技能行为（flame_whirl/fire_lance 新增，旧 4 个更新）；解锁链/旧档；连击增伤/击杀回复/破防处决/余温/灼烧/祝祷；死亡/重燃/Boss 保留血量/频控/失败降级；淬火/新周目/模拟通关 |
| `tests/unit/boss-ai.test.js` | 改造/扩展 | 默认契约保持；新增 `config.enemies.boss.ai` 传参生效、`config.attacks` 与默认表一致性；若默认常量改动同步更新 phase2 数值断言 |
| `tests/unit/fx.test.js` | 扩展 | 新技能/爽感 FX 方法计数/寿命/上限/清理/假 ctx；既有预设断言保持或按美术终稿更新 |
| `tests/unit/save-progression.test.js` | 改造/扩展 | v2 存档结构/字段、v1 fixture 迁移（4 技能/9 成就/旧 ads）、normalizeAds clamp、Progression 6 技能/metric 条件/旧档补发新技能、广告不参与解锁/加成、端到端保存读回 |
| `tests/unit/input.test.js`（新增） | 新增 | 假 DOM 摇杆：pointerdown 浮动/固定、pointermove 死区/模拟量/钳制、pointerup/cancel/lostpointercapture/blur/releaseAll、setEnabled(false) 归零、多点触控并发、键盘优先/合成、`CONFIG.skills[*].key` 派生 6 技能键位、`setVirtualAxis` |
| `tests/unit/input-joystick.test.js`（可选合并） | 新增或合并 | 若拆出独立文件，同上；不重复建设 |

### 3.2 Node 模拟与 QA 包装

| 文件 | 动作 | 内容 |
|---|---|---|
| `tests/qa/sim-playthrough.js` | 改造 | 断言 `victory:true`、`stats.deaths` 0–2、6 技能解锁（`finale` 在 Boss 后）、`adRevives=0`、`adDropProtects=0`、`boss.dead`、`boss.phase=2`、无广告事件；输出 `skills/deaths/rekindles/executions/adBlessings`；`simTime` 换算口径注明 |
| `tests/qa/bot-core.js` | 改造 | 去掉硬编码 18/22/17/0.6 等，改读 `AV.CONFIG`（dodge.cost/skills stamina/heavy/回血阈值）；技能优先/备选按 `skillOrder` 与 6 技能配置；加入 `flame_whirl`/`fire_lance` 决策；多段技能不重复点；保留死亡回祭坛与无广告逻辑 |
| `tests/qa/qa-helpers.js` | 改造（基础设施） | 静态服务器从 `python3 -m http.server` 改为 Node 内置 `http` 静态服务器（或增加启动重试+更稳健 backlog）；增加 `launchOwn` 端口/清理健壮性；`fakeTap` 注入辅助导出 |
| `tests/qa/qa-ad-policy.js` | 改造 | 真实 `AdPolicy`+`CONFIG` 的 Node 矩阵：三入口/60s/20s/次数/重燃/Boss/祝祷/失败取消不扣；旧 180s/周期 1/每局 2 断言全部更新 |
| `tests/qa/qa-run-playthrough.js` | 排查/改造 | 端口/截图前缀替换保持；适配 playthrough v1.1 参数与输出字段 |
| `tests/qa/sim-probe.js` | 排查/改造 | 如引用旧 4 技能/180s/选择器则同步；不作为正式验收门禁 |
| `tests/qa/fake-tap.js`（新增） | 新增 | 见 §3.5 统一 fake `window.tap` 注入模块与断言辅助 |

### 3.3 浏览器 E2E / 布局 / 性能 / 商店包

| 文件 | 动作 | 内容 |
|---|---|---|
| `tests/e2e/harness.js` | 改造（基础设施） | 增加 `options.preloadScripts`/`options.fakeTap`：在 `Page.navigate` 前调用 `Page.addScriptToEvaluateOnNewDocument` 注入；可选 `options.staticServer:'node'` 默认改为 Node 静态服务器（彻底消除 python reset）；保持 `--headless=new`/端口/profile 清理；失败路径抛错/非零退出 |
| `tests/e2e/run-e2e.js` | 改造 | 选择器/数值/文案更新（摇杆、6 技能、6 式、无键帽、v1.1 广告策略/重燃/祝祷/60s/20s/次数）；保留原 28 项覆盖面并新增摇杆/新技能/新美术/简化文案断言；`data-*`/DOM id 按 UED §7.2 |
| `tests/e2e/ad-v11-flows.js`（新增，替代旧 ad-flows 验收） | 新增 | fake `window.tap` 场景：①同意+60s 静默+常规复活 60%/2s+第 3/4 次重燃满血清弹幕+Boss 保留血量阶段+次数/冷却；②`isEnded=false`/缺参/提前关闭；③`onError`/load 失败/show 失败/超时；④无宿主（不回退 Mock）；⑤拒绝同意/撤回同意（0 创建/请求，释放实例）；⑥祭坛祝祷（可领/已领/休息刷新/增伤减伤/失败取消）；⑦守护余火 2 次/余火堆语义；⑧防误触 450ms/无默认聚焦/播放中暂停/埋点；⑨Boss 战常规 2 次+重燃机会（按冻结口径） |
| `tests/e2e/playthrough.js` | 改造 | 更新解锁预期（flame_whirl/fire_lance 早期解锁）；6 技能；死亡/回祭坛 UI；桌面键盘与移动端 844×390 摇杆驱动（touch drag 移动/松手停/多点触控）；无广告 `victory=true`、0 广告事件、死亡 0–2 目标（报告实际值） |
| `tests/e2e/mobile-controls.js`（新增）或并入 `perf-mobile.js` | 新增 | 摇杆拖动/死区/满推/松手/浮动/多点/取消/blur/隐藏释放（QA-CTL-01~06）；可独立运行并输出 JSON/截图 |
| `tests/e2e/layout-audit.js` | 改造 | 三档 1280×720/844×390/667×375：新选择器、AABB、重叠=0、触控目标≥44、普攻≥1.4×、中央 55% 视野、安全区、无溢出、无键帽；`--safe` 覆盖与 Boss 血条检查；退出码反映问题数 |
| `tests/e2e/perf-mobile.js` | 改造 | 新触控选择器/摇杆交互；新增六技能循环+灼烧+处决+重燃+Boss P2 性能场景；记录 FPS/帧耗时/bootMs/粒子上限/清理校验；**FATAL 必须计为失败并退出非 0**；可选 `--filter` 便于定位 |
| `tests/e2e/store-v11-smoke.js`（新增） | 新增 | 见 QA-PKG-01~08：zip/stage/build-info/sha256/`unzip -t`；无 Mock/无 QA 句柄/无测试开关 grep；无 QA 句柄真实点击开局/教学/死亡只显示放弃；临时副本注入 QA：storeRelease/拒绝同意/无宿主；临时副本+fake `window.tap`：同意→广告复活 isEnded=true/false→祭坛祝祷；无外网/无 console/page error；旧归档 hash 检查 |
| `tests/e2e/store-smoke.js`（旧） | 保留/只读 | 继续指向冻结归档 `release/taptap-store/ashen-vow`（不改成 v1.1 语义）；其 python http.server 环境抖动透明记录；若修复基础设施可顺带稳定但不改断言 |
| `tests/e2e/smoke.js` | 排查/改造 | 旧 smoke 脚本若引用旧选择器/4 技能同步排查 |
| `tests/e2e/ad-flows.js`（旧） | 保留或标记 v1 | 建议保留不跑或归档为 `ad-flows-v1.js`；不参与 v1.1 门禁，避免旧 180s/50%/1.5s 断言误导 |

### 3.4 其他产物

- `tests/qa/shots/qa-v11-*.png`（见 §4.3）
- `tests/qa/v11-*.json` / `v11-*.log`
- `scripts/build-taptap-v1.1-package.js`（研发实现，QA 调用并校验；不修改）
- `docs/v1.1/07-qa-report.md`（Wave 3 交付）、`docs/qa-bug-list.md`（追加 v1.1 段）
- `release/taptap-v1.1/build-info.json` + zip + sha256（研发产出，QA 校验）

### 3.5 可复用 harness：fake `window.tap` 宿主注入方式

**目标**：在真实浏览器中模拟 TapTap H5 宿主注入的 `window.tap`，不改游戏源码、不依赖真机、不新增 npm 依赖；可在 `run-e2e`/`ad-v11-flows`/`store-v11-smoke`/`perf-mobile` 复用。

**注入时机与方法**：必须在页面脚本执行前注入（`window.tap` 在游戏 `main.js`/`Ads` 初始化前存在），使用 CDP：
```js
// harness.launch 增加 options.preloadScripts（在 Page.navigate 前执行）
// cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: scriptText });
// 之后 Page.navigate → 页面 boot 时 window.tap 已就绪
```
- 对「已运行页面」补充测试时可 `Runtime.evaluate` 注入后调用测试专用重建/刷新，但**默认用 preloadScripts**，最接近真实宿主；商店包正式文件不做任何注入，`store-v11-smoke` 只在临时副本注入。
- 现有 `harness.launch` 在 attach 后立即导航；扩展点：在 `Page.enable` 后、`Page.navigate` 前按 `options.preloadScripts` 逐个 `addScriptToEvaluateOnNewDocument`，再加载页面（注意现有 `clearStorage` 两次导航逻辑，需保证脚本每次导航都注入）。

**`tests/qa/fake-tap.js` 契约（建议）**：
```js
/*
 * 生成 fake window.tap 注入脚本（字符串）+ 读取日志/队列的辅助。
 * 用法：const FakeTap = require('../qa/fake-tap');
 *      harness.launch({ ..., preloadScripts: [FakeTap.script({ mode: 'ended', startupDelayMs: 0 })] });
 *      const log = await FakeTap.read(cdp); // { createCount, createArgs, loadCount, showCount, closeCalls, features }
 *      await FakeTap.setNext(cdp, { mode: 'cancelled' }); // 或 page 内 window.__FAKE_TAP__.queue.push(...)
 */
```
fake `window.tap` 行为：
- `window.tap = { createRewardedVideoAd(opts) { ... } }`：记录 `createCount` 与 `createArgs`（断言 `{}`、无 adUnitId）、返回单例对象（再次 create 可选返回同一实例并记录次数；若游戏违反单例也可断言 createCount===1）。
- 单例对象实现：`load()`（返回 Promise；可配置 delay/reject）、`show()`（返回 Promise；可配置 delay/reject/sync throw；resolve 后记录 displayed）、`onClose(cb)`、`onError(cb)`、`onLoad(cb)`、可选 `destroy()`。回调注册后由测试脚本/模式在 `show()` 后 `setTimeout` 触发：
  - `mode:'ended'` → `onClose({ isEnded: true })`
  - `mode:'cancelled'` → `onClose({ isEnded: false })`
  - `mode:'no-arg'` → `onClose()`（缺参不发奖）
  - `mode:'string-true'` → `onClose({ isEnded: 'true' })`（严格 === true，不发奖）
  - `mode:'error'` → `onError({ errCode: '1004', errMsg: 'no fill' })` 或 `{ errno: 1004 }`
  - `mode:'load-fail'` → `load()` reject；`mode:'show-fail-load-ok'` → `show()` reject 后 `load()` resolve、再次 `show()` 成功
  - `mode:'timeout'` → `show()` resolve 但永不触发 close（验证 3s 启动超时/120s close 兜底，注入短超时于单测；浏览器测试可配置 `__FAKE_TAP__.noClose`）
  - `mode:'create-throw'` → `createRewardedVideoAd` 同步 throw
  - `mode:'none'` → 不提供 `window.tap`（不注入脚本即可）
- 每次调用记录：`createCount/createArgs/loadCount/showCount/onCloseSeq/onErrorSeq/displayedAt`；暴露 `window.__FAKE_TAP__ = { setNext(opts), emitClose(res), emitError(err), log() }` 供 `cdp.eval` 驱动。
- 队列模式：`queue = [{mode:'ended', delayMs:50}, ...]`，每次 `show()` 消费一项；未指定时默认 `ended`（或按测试显式设置），防止测试误用默认成功掩盖问题。
- 断言辅助：`FakeTap.read(cdp)` 返回 JSON；`FakeTap.assertNoCalls(log)`（`createCount/loadCount/showCount===0`，用于拒绝同意/无宿主）；`FakeTap.assertSingleton(log)`；`FakeTap.lastCloseResult` 等。
- 重要：**fake `window.tap` 只在测试注入，商店候选包不得包含任何 fake/Mock 字符串**；`window.tap` 缺失场景直接不注入即可（自然验证无宿主降级）。

**时间控制（60s 首启/20s 冷却/3s 超时/120s 兜底）**：
- Node 单测：`AdPolicy` 已支持 `now` 注入；`TapTapAdService` 支持注入 `timeoutMs/closeSafetyMs` 便于快速计时。
- 浏览器 E2E：优先使用开发版只读/测试时钟钩子（如 `AshenVow` 暴露的 `advanceClock(ms)` 或 `game.ads`/`save.ads.firstLaunchAt`/`lastRequestAt` 的受控状态 + 刷新 UI ticker）；若实现不提供时钟钩子，则通过受控写 `save.ads.firstLaunchAt = Date.now() - 61000`、`lastRequestAt = Date.now() - 20001` 并调用 `renderDeath`/`refresh` 触发判定（需研发在 `06-implementation.md` 明确钩子名与只读/可控边界）。**不得**在正式包缩短 `firstLaunchDelayMs/cooldownMs` 配置；测试只允许改存档状态或测试专用时钟偏移，并在报告中注明是受控时间推进还是真实等待。

---

## 4. 回归重点与证据落盘路径

### 4.1 回归重点（Wave 2 → Wave 3 逐轮执行）

1. **先保老档**：v1 存档迁移（4 技能/9 成就/旧 ads 字段）与旧键位桌面操作是最高回归风险；`save-progression.test.js` + E2E B8/B8c 必须在新功能前先绿。
2. **老测试更新而非删除**：183 单测、28 项 E2E、旧商店归档检查都要保留覆盖面；任何删断言需在报告中列出理由与替代断言。
3. **广告边界是 P0**：`isEnded===true` 才发奖、失败/取消/无宿主/拒绝 0 请求 0 扣减、Boss 保留血量、免费路径始终可用、商店包无 Mock/无后门；每轮改动后重跑 `ad-v11-flows.js` 与 `store-v11-smoke.js`。
4. **无广告通关**：`sim-playthrough`（6 技能/deaths 0–2）+ 浏览器桌面/移动 declined 路线每轮回归；不能因为加了广告入口而阻断。
5. **移动端与布局**：三分辨率 + 安全区 + 触屏无键帽 + 摇杆多点；改 CSS/输入/技能按钮后必须重跑 `layout-audit`/`mobile-controls`/`perf-mobile`。
6. **旧归档不可动**：不运行旧 `build-store-package.js`；每次构建/提交后校验 `release/taptap-store/` 与旧 zip sha256。
7. **测试基础设施**：Node 静态服务器/启动重试、FATAL 非零退出、端口/进程/临时 profile 清理校验必须进入脚本自身；否则 Wave 2/3 的“全绿”不可信。

### 4.2 命令矩阵（Wave 3 验收口径，待 v1.1 实现后执行）

```bash
cd games/ashen-vow

# 1) 单测
node --test tests/unit/*.test.js > tests/qa/v11-unit.log 2>&1
# 2) 无广告模拟通关
node tests/qa/sim-playthrough.js > tests/qa/v11-sim.log 2>&1   # JSON 另存 v11-sim-result.json
# 3) 浏览器无广告通关（桌面/移动）
node tests/e2e/playthrough.js 1280 720 0 granted
node tests/e2e/playthrough.js 844 390 1 declined
# 4) 主 E2E（v1.1 更新版）
node tests/e2e/run-e2e.js > tests/qa/v11-e2e.log 2>&1          # 结果 v11-e2e-results.json
# 5) 广告全流程（fake window.tap）
node tests/e2e/ad-v11-flows.js > tests/qa/v11-ad-flows.log 2>&1 # 结果 v11-ad-flows-results.json
# 6) 摇杆/布局（三分辨率）
node tests/e2e/mobile-controls.js > tests/qa/v11-mobile-controls.log 2>&1
node tests/e2e/layout-audit.js > tests/qa/v11-layout-audit.log 2>&1
# 7) 性能/移动端
node tests/e2e/perf-mobile.js > tests/qa/v11-perf-mobile.log 2>&1 # 结果 v11-perf-mobile-results.json
# 8) 商店候选包（研发构建后）
node scripts/build-taptap-v1.1-package.js --check-archive
node tests/e2e/store-v11-smoke.js > tests/qa/v11-store-smoke.log 2>&1 # 结果 v11-store-smoke-results.json
# 9) 旧归档校验
shasum -a 256 release/taptap-store/ashen-vow-h5-store.zip  # 期望 95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962
```

> 端口/并发：E2E 使用固定静态/调试端口，**同一时间只跑一个浏览器脚本**（串行），不并行抢占 8140–8163/9480–9497；脚本结束必须关闭 Chrome/http.server、删除临时 profile、校验端口关闭（沿用 D22 清理校验）。

### 4.3 证据落盘规则

| 类型 | 路径/命名 | 规则 |
|---|---|---|
| 机器可读结果 | `tests/qa/v11-<suite>-results.json`（e2e/ad-flows/mobile-controls/perf-mobile/store-smoke） | 包含 `{startedAt, node, platform, cpu, durationMs, results:[{id,title,status,durationMs,checks:[{name,ok,detail}],notes}], summary:{passed,failed,skipped,checksPassed,checksFailed}}`；`status` 必须真实；任何 `FATAL` 必须记入 `failed` 并使进程退出码非 0 |
| 日志 | `tests/qa/v11-<suite>.log` | 完整命令、真实 stdout/stderr 摘要、退出码；失败保留原始报错/堆栈；不截断失败证据 |
| 单测/模拟 | `tests/qa/v11-unit.log`、`tests/qa/v11-sim.log`、`tests/qa/v11-sim-result.json` | Node 输出摘要 + 模拟通关 JSON（victory/deaths/skills/boss/ads） |
| 截图 | `tests/qa/shots/qa-v11-*.png` | 统一前缀 `qa-v11-`，按场景编号：`qa-v11-ctl-<01..>-<desc>.png`（三分辨率摇杆/布局）、`qa-v11-skl-<01..6>-*.png`（6 技能）、`qa-v11-fx-*.png`（普攻/破防/处决/重燃）、`qa-v11-ads-*.png`（同意/死亡/重燃/祝祷/失败/无宿主/拒绝）、`qa-v11-store-*.png`、`qa-v11-perf-*.png`；**不改旧 `qa-*.png`/`pt-*.png` 历史证据**；不得编辑/伪造截图；失败场景保留截图；截图目录不写个人敏感信息 |
| 包体证据 | `release/taptap-v1.1/build-info.json`、`*.sha256`、`tests/qa/v11-store-smoke.log`、`tests/qa/shots/qa-v11-store-*.png` | 记录 zip sha256/字节/文件数/解压大小/`unzip -t`；旧归档 hash 对照；不提交临时解压目录/大文件到仓库（按仓库惯例只保留必要 build-info 与日志摘要） |
| 报告/Bug | `docs/v1.1/07-qa-report.md`、`docs/qa-bug-list.md`（追加 v1.1 段） | 每个用例 ID 对应结果（通过/失败/未覆盖+原因）；Bug 编号 `BUG-V11-01…`；含命令、退出码、真实数字、未覆盖项/外部门禁；修复后复验状态；不得声称未实际运行的测试通过 |

---

## 5. 不阻塞 / 低优先级观察项判定口径

### 5.1 缺陷分级与门禁规则

| 级别 | 定义 | 是否阻塞 v1.1 候选包/内部验收 | 处置 |
|---|---|---|---|
| **P0 / 阻断** | 无法启动/黑屏/崩溃；无广告通关不可完成；广告在未同意/拒绝/无宿主时发起请求或展示；`isEnded !== true` 仍发奖；广告卖永久数值/解锁；商店包含 Mock/测试后门/`window.AshenVow`/`AV_STORE_RELEASE_QA`；旧 `release/taptap-store/` 被改动/覆盖；H5 新增外网请求或收集个人信息；Boss 复活清空 Boss 血量/阶段；死亡扣档/丢成长；合规红线违反（自动播放/强制观看/无免费路径） | **是**（必须修复并复验） | 修复后重跑对应套件；未修复不得出具内部验收通过 |
| **P1 / 高** | 6 技能核心逻辑/解锁错误或不可达；摇杆拖动/松手/多点失效；三分辨率控件重叠/越界/无键帽要求失败导致不可操作；广告频控/首启 60s/20s 冷却/次数错误；祝祷/守护奖励错误；`sim-playthrough` 死亡 >2 或无法通关；E2E/单测关键断言失败；旧功能回归失败（存档/平台/键盘） | **是**（原则上必须修复；若为外部环境/测试基础设施问题，须单列证据并由 lead 确认不阻塞） | 修复或 lead/owner 书面豁免（写明影响范围与替代验证）；不能静默降级 |
| **P2 / 中（不阻塞观察）** | 非核心文案/间距/视觉细节；次级按钮命中区略低于 44px 但当主按钮达标且不误触；非关键动画/粒子外观偏差；极端边界（极端分辨率/异常输入）瑕疵有降级；性能略低于目标但在 headless 基线合理波动内且无功能问题；测试基础设施抖动（有稳定绕行与证据） | **否（记录、可带条件通过）** | 记入 `docs/qa-bug-list.md`（P2，含复现/期望/实际/证据/建议）；由 lead/owner 确认是否排期；报告中列明“未修复观察项” |
| **P3 / 低（观察/信息）** | 设计取舍/口径说明（如 v1 BUG-QA-02 `boss_limit` 优先级）；可选 P1 功能未实现（余火庇护）的范围说明；纯文档/注释/命名；headless 口径说明 | **否** | 记录备查，不阻塞；若涉及对外承诺/合规口径则升级为 P1/P0 |

### 5.2 判定口径细则

- **“不阻塞”不等于“通过”**：P2/P3 在报告中明确写「未修复/接受观察」，不得写成通过；P0 未修复时不得写“内部验收通过/可提审/可上线”。
- **区分产品缺陷与测试基础设施**：`ERR_CONNECTION_RESET`（python http.server backlog）、沙箱写权限 EPERM、headless 软件渲染 FPS 波动、Node 版本差异等，归为**测试/环境观察项**（单列，不计产品缺陷），但若导致验收无法执行或假绿必须升级为 P1 测试基础设施并在 Wave 2 修复；报告中如实写明“原脚本因基础设施抖动未完成，使用 Node 静态服务器绕行所得数据”等口径。
- **区分本机可验证与外部门禁**：fake `window.tap` 全绿 ≠ 真实 TapTap 宿主通过；真实 SDK/广告位开通/平台隐私声明/广告位审批/填充/真机/真人时长/真人手感/商店提审均为**未覆盖外部项**；本轮只产出候选包，不上传/不提交审核/不发布，外部项未闭环前不出具“可上线/可提审”结论。
- **代理指标须说明**：模拟通关 `simTime` 不是真人 30–45 分钟；headless FPS 不是真机 GPU 帧率；单测/受控布置（移动玩家位置、压低血量、强制 `enemyStrike` 死亡）不能替代真实玩家全流程；报告中同时给出脚本结果与受控布置说明。
- **一次通过不豁免回归**：修复 P0/P1 后必须重跑受影响套件 + 至少一次全量回归；修改 `config.ads`/`config.skills`/`input.js`/`ui.js`/`ads.js`/`store build` 后按 §4.2 全量重跑。
- **已有基线观察项处理**：BUG-QA-02（信息级设计观察）如 v1.1 仍存在按 P3 记录；BUG-QA-03（次级触控目标）v1.1 按新 UED 44×44 命中区目标复核，若仍 <40px 且主控件达标按 P2 记录，若影响可操作/关键 CTA 则升 P1；BUG-QA-04（已修复）回归通过则关闭。
- **公共口径**：任何涉及活动发钱/奖品/抽奖的改动不在本次测试范围，也不得擅自发布；如遇文案/合规冲突（如 2.5s vs 3.0s）先提请 lead 冻结口径，不自行选边写“通过”。

---

## 6. 待确认口径与风险（Wave 1 文档间不一致，实现/验收前需 lead 冻结）

> 研发已在 `06-impl-plan.md` §8.5（commit `e070f8c`）列出 C1–C14 冲突/需 lead 裁定清单；下表为 QA 视角需要影响测试断言与验收口径的浓缩项，**以研发 §8.5 与最终裁定为准**，QA 不擅自选边。

| # | 冲突/缺口 | 文档出处 | 影响 | QA 建议 |
|---|---|---|---|---|
| O1 | **首启 60s 是否刷新重置**：PRD §5.1 #8 说「按会话计算…刷新页面即新会话，重新计 60s」；法务 F6/C8 要求持久化 `firstLaunchAt`（升级后首次启动同样适用）；`06-impl-plan.md` §8.5 C1 建议按法务更严口径持久化 `ads.firstLaunchAt` | `01-prd.md` §5.1 #8、`04-compliance-ads.md` C8/F6、`06-impl-plan.md` §8.5 C1 | QA-ADS-08 断言相反；可能影响合规平台规则（首启 60s 防诱导） | 建议按 `06-impl-plan.md` §8.5 C1 采用持久化 `firstLaunchAt`（新装/升级首启 60s 静默、刷新不重置）；请 lead/PM/法务确认后同步 PRD §5.1 #8 与法务 C8 文案，QA 按 `sessionUptime`/`firstLaunchAt` 实测断言 |
| O2 | **重燃无敌时长 2.5s vs 3.0s**：PRD §4.2/§5.4/§6.2 D6 写 2.5s 或 3.0s（§4.2/5.4 写 3.0s，§6.2 D6 写「2.5s」）；UED §9.4 #31 写「≥2.5s」/「2.5 秒」；`06-impl-plan.md` 初稿 test 影响表写 2.5s；法务 §4.4 文案 2.5s；`06-impl-plan.md` §8.5 C2 建议按 PRD 3.0s 并把法务文案改 3.0 秒 | `01-prd.md` §4.2/5.4/6.2D6、`02-ued-mobile-controls.md` §9.4、`04-compliance-ads.md` C2/§4.4、`06-impl-plan.md` §8.5 C2 | 单测/E2E 断言、死亡面板文案、法务复核逐字不一致；易出现“代码 3.0s、文案 2.5s”或反之 | 按 `06-impl-plan.md` §8.5 C2 建议冻结 **3.0s**（PRD §4.2/§5.4 `rekindle.invulnMs=3000`），同步 UI 文案/法务 §4.4/单测/E2E（UED 文案一并改 3.0 秒）；若最终改 2.5s 则反向同步；QA 断言读 CONFIG + 文案一致性双重检查 |
| O3 | **Boss 战复活上限 2 次 vs 常规 2 + 重燃 1（总 3）**：PRD §5.2/§5.3/§6.2 D7 与 `06-impl-plan.md` §8.1 允许 Boss 战常规 ≤2 次 + 重燃额外 1 次（`bossRekindleUsed`，总 ≤3，5.3 明确「Boss 战最多 3 次成功复活」）；但 `00-lead-plan.md` §2-E「Boss 战最多 2 次」与 `04-compliance-ads.md` C3「每场 Boss 战 ≤2」仍写 2 次；`06-impl-plan.md` 初稿 §1.11 `AdPolicy` 简化也未体现 extra 分支 | `01-prd.md` §5.2/5.3/6.2D7、`00-lead-plan.md` §E、`04-compliance-ads.md` C3、`06-impl-plan.md` §8.1/§1.11 | `QA-ADS-14`/`QA-GAM-08` 预期不同；影响 Boss 战第 3 次倒下体验与频控计数 | 请 lead/PM/法务冻结：Boss 战上限是 2 还是「2 常规 + 1 重燃 = 3」；研发 §8.1 已按 PRD 3 次并保留 `bossRekindleUsed` 额外判定与文案；需同步更新 lead 总计划 §2-E 与法务 C3（或反向改 PRD/实现）；QA 按冻结口径写 `AdPolicy` 单测 + Boss E2E（常规 2 次后第 3 次重燃、第 4 次 `boss_limit`） |
| O4 | 其他文档数字漂移：PRD §1.1 `hurtInvuln=0.60`，`06-impl-plan.md` 测试影响表一处写 `0.55`；PRD §6.2 D6 重燃 2.5s 与 §5.4 `rekindle.invulnMs=3000`；法务 C2「满血保护如 2.5s」；UED 部分默认数值待 PRD 终稿 | 多文档 | 单测/E2E 断言可能互相矛盾 | 以 `01-prd.md` 终稿为数值唯一来源，研发实现后 QA 用「CONFIG 硬编码验收值 + 文案/行为一致性」双重断言，发现漂移按 P1 提 Bug |
| O5 | 测试时钟/受控状态接口未在 `06-impl-plan.md` 明确给出 DOM/JS 钩子名（首启 60s/20s 冷却/3s 超时/120s 兜底在浏览器 E2E 如何推进） | `06-impl-plan.md` | 若只能真实等待 60s，E2E 时长膨胀；若用直接改 `firstLaunchAt` 需研发保证 UI 重算 | 请研发在 `06-implementation.md` 固定：开发版暴露 `AshenVow` 测试时钟/状态重算接口或 `AdPolicy` 可注入 `now`，QA 按接口编写 `fake-tap` + 受控时间用例；商店包不得暴露测试时钟/后门 |
| O6 | `store-smoke`/`perf-mobile` 基础设施：`python3 -m http.server` 在本机 Node v25/Chrome 159 下高概率触发 `ERR_CONNECTION_RESET`；`perf-mobile.js` FATAL 退出码 0 | 本轮实测（§1.2） | 会把环境抖动误报为 console error/启动失败，或把未完成当全绿 | Wave 2 把 `harness.js`/`qa-helpers.js` 静态服务器换为 Node 内置静态服务器（参考《消消星球》R-08）或加端口预热/重试；`perf-mobile.js` FATAL 置失败并退出非 0；旧 `store-smoke` 可保持冻结语义但记录抖动 |
| O7 | 旧脚本 `scripts/build-store-package.js` 会先 `rmSync(release/taptap-store/ashen-vow)` | `06-impl-plan.md` §2 / 实读脚本 | 误运行会破坏已提交审核的旧归档 | 研发加保护（拒绝执行/改名）；QA 每次构建前后校验旧 zip sha256 + `git status release/taptap-store` |

---

## 7. Wave 3 验收进入/退出条件（供 lead 排期）

**进入条件（研发交付后）**：
- v1.1 代码/测试/构建脚本已提交；`06-implementation.md` 已记录实现与测试钩子；`release/taptap-v1.1/` 候选包与 `build-info.json` 已产出；旧 `release/taptap-store/` 未动；Wave 1 文档 O1–O3 口径已冻结。
- 单测/模拟/E2E/布局/性能/商店包脚本在开发侧至少各跑通一次（提供命令/输出/证据入口，不要求 QA 代跑）。

**退出条件（QA 出具内部验收报告）**：
- P0 = 0，P1 = 0（或存在 lead/owner 书面豁免 + 替代验证 + 报告显著标注）；P2/P3 已记录并取得 lead/owner 知悉（不阻塞项不得写成通过）。
- 真实运行证据齐全（JSON/日志/截图/build-info/sha256）；未覆盖项（真实 TapTap 宿主/真机/平台审批/隐私声明/真人体验）如实列出；只产出候选包，不做上传/提审/发布结论。
- 复核 `git status` 确认 QA 只修改/新增任务允许的文件；`docs/qa-bug-list.md` 与 `docs/v1.1/07-qa-report.md` 与证据一致。

---

*本文件由 QA 测试工程师基于 2026-12-21 真实基线运行与 Wave 1 文档只读核对产出；所有基线数字均为本机实测，未虚构；v1.1 测试矩阵待实现后按 §4.2 执行并回填真实结果。*
