# 《余火誓约》v1.1「爽快觉醒版」· 手游操控与界面交互规范（UED）

| 项 | 内容 |
|---|---|
| 版本 | v1.1（开发代号 `ashen-vow-v1.1`） |
| 日期 | 2026-12-21 |
| 角色 | UED交互设计师（发起/验收：lead） |
| 状态 | Wave 1 交付稿（**r2 已按终稿同步数值/口径**），供 H5游戏研发实现、QA 编写 E2E；不修改任何源码 |
| 修订 | **r2（2026-12-21）**：按 lead 最终裁定 C1–C14、`01-prd.md` r2（`3e1adbb`）与 `04-compliance-ads.md` r2 同步：常规复活 60%+2.0s；第 3 次起「余火重燃」满血满精力 3.0s+清屏；冷却 20s；加载超时 8000ms、关闭兜底 120s；每局复活 ≤5、Boss 常规 ≤2 + 重燃额外 ≤1（每场总 ≤3）、守护余火 ≤2、每周期祝祷 ≤1；首启 60s 采用「会话启动 60s + 持久化 `firstLaunchAt` 60s」最严合并；祝祷 伤害 +15%/受伤 ×0.9；受击无敌 0.60s 已在 `f0f87fc` 生效。**仅同步数值口径与历史对照，不改布局/交互原则**。详见文末 §12。 |
| 目标目录 | `games/ashen-vow/`（仅本文档落盘：`docs/v1.1/02-ued-mobile-controls.md`） |
| 主要依据 | `docs/v1.1/00-lead-plan.md`、`docs/v1.1/05-ops-ads-plan.md`、现有 `index.html` / `css/style.css` / `src/ui/input.js` / `src/ui/ui.js` / `src/config.js` / `docs/02-game-design.md` |
| 口径说明 | 操作/布局/状态机/文案结构以本文为准；广告次数、冷却、祝福数值与对外文案以 PM `01-prd.md` 与法务 `04-compliance-ads.md` 终稿为准（本文给出可直接落地的默认值与字段，若终稿调整只需改数值和文案表，不改布局）；技能配色/图形以美术 `03-art-vfx.md` 为准（本文给出按钮基线色相）。 |

> 阅读提示：坐标一律为 CSS px，原点为视口左上角（`100vw × 100dvh`，不含浏览器 UI）。公式中 `--safe-t/r/b/l = env(safe-area-inset-*)`；本文数值表中的 844×390 以「横屏刘海机」安全区 `safe-l=44, safe-r=44, safe-b=21, safe-t=0` 为例，667×375 与 1280×720 以安全区全 0 为例。**研发必须用 `calc()`/`env()` 写死在四个安全区 token 上，而不是写死下表数字**；当 844×390 设备安全区为 0 时，左侧摇杆整体左移 44、下移 21，右侧键位整体右移 44、下移 21，战技栏 x 不变、下移 21。所有控件的安全区偏移公式见表 §4.3。

---

## 1. 目标与现状差距

### 1.1 v1.1 目标（来自 Lead 总计划 §2-A/B）

1. **手游化操控**：左侧虚拟摇杆取代 ◀ ▶ 两键；右侧改为拇指友好的「大号普攻主键 + 闪避/格挡/重击弧线 + 六式战技组 + 饮药/交互」。
2. **普攻与战技一眼可辨**：大小、形状、色相、分组、冷却环/秒数、未觉醒锁态、精力不足反馈、按下反馈全面区分。
3. **触屏无键帽**：触屏按钮上不出现任何键盘字母/键帽；键位只保留在桌面「操作说明」与桌面键位一览。
4. **触屏/桌面文案分流**：首次教学、操作说明、解锁提示按当前输入方式说人话。
5. **广告入口守规矩**：激励视频只在死亡结算 / 祭坛主动点击；450ms 防误触、无自动播放、无默认聚焦、失败/取消不扣次数；第 3 次倒下触发「余火重燃」；祭坛新增「焚香祝祷」入口；同意弹窗与隐私面板在手机上可读可点。
6. **不改核心玩法**：键盘完整保留（含 6 个技能）、多点触控不冲突、不遮挡中央战斗视野；`InputManager` 的 `axis()/consume()/isDown()` 语义兼容。

### 1.2 现状差距（只读核查结论，2026-12-21 main）

| 现状 | 问题 | v1.1 处理 |
|---|---|---|
| `.move-pad` 两个 45px ◀▶ 按钮带按键帽，仅 0/±1 轴 | 无摇杆手感、不能慢走、按钮偏小 | 替换为 `#joystick-zone` 浮动+常驻摇杆（§3） |
| `.skill-bar` 4 技能+饮药 45×48 居中一排 | 扩到 6 个会横跨屏幕；与普攻/动作区分弱 | 改为 2×3 战技组（48/56）+ 独立饮药键（§4） |
| `.action-pad` 2×2 轻/重/闪/弹，轻击与普通键同大 45px | 普攻不突出，键帽「J/K/空格/L」在触屏上出现 | 普攻主键 72/84 暖金剑斩；闪避/格挡/重击 48/56 弧线排布；移除键帽（§4、§5） |
| `.ctrl-btn .keycap`、`#btn-interact .keycap` | 触屏显示 A/D/Q/E/R/F/J/K/L/H/空格/W | 触屏 DOM 删除全部 `.keycap`；键位只在桌面操作说明（§5.5） |
| `config.tutorial.lines` 全是键位文案；`ui.js` 写死 `<b>L</b>` 与「已装备至 Q 键」 | 触屏用户看不懂；教学页在矮屏隐藏 `.key-grid` 但正文仍是键盘 | `data-input` 分流 + 双份文案（§5.6） |
| v1 旧口径（历史对照）：死亡面板 50% 血、1.5s 无敌、每局 1/2 次、180s 冷却、两按钮都叫「观看广告」 | 与 v1.1 终稿不一致 | **终稿**：常规复活 `ceil(maxHp×60%)`+满精力+2.0s 无敌；`deathsThisJourney>=3` 起「余火重燃」满血+满精力+3.0s+清屏；冷却 20s；每局复活 ≤5、Boss 常规 ≤2+重燃额外 ≤1（总 ≤3）、守护余火 ≤2、每周期祝祷 ≤1；文案见 §6.2，版式与状态以 §6 为准 |
| 设置面板没有「隐私与广告」入口（只在标题页按钮） | 同意弹窗承诺「设置 → 隐私与广告」却走不到 | 设置面板新增 `#btn-settings-privacy`（§6.7） |
| HUD 图标按钮 34×34；弹窗关闭 X 34×34 | 触屏目标 <44px | 视觉 34px 保留、命中区扩到 44×44（§2.2） |
| 同意弹窗在 667×375 可能需滚动才能看到两个选择；正文 11.5–12.5px | 小屏可读性与可操作性问题 | 正文 ≥13px、触控按钮 ≥50px（矮屏 ≥48）高、等权显示、矮屏操作栏吸底常驻（§6.6） |
| `ui.js` 对精力不足持久添加 `is-nopower`（每帧 toggle） | 会长期抖动，视觉吵闹 | 改为按压瞬时反馈 + 静默低精力样式（§5.3） |
| 广告入口在「未同意/无宿主」时与 ops/法务「拒绝后 0 入口渲染」有口径差 | 需统一 | 按 04 法务/PRD 终稿：未同意/拒绝/撤回/无宿主/商店版/60s 内 → 入口隐藏；仅「有宿主但服务不可用/无填充」才显示禁用+原因（§6.3） |

---

## 2. 设计令牌（Design Tokens）

### 2.1 尺寸与间距（对应 CSS 变量，建议挂在 `#touch-controls` 上）

| Token | 手机横屏（H ≤ 500：667×375 / 844×390） | 大屏/桌面（H ≥ 600：1280×720） | 用途 |
|---|---|---|---|
| `--ctl-btn` | **48px** | **56px** | 标准触控键（闪避/格挡/重击/饮药/战技） |
| `--ctl-atk` | **72px**（1.5× 标准键） | **84px**（1.5× 标准键） | 普攻主键（要求 ≥1.4×；实测 1.5×） |
| `--ctl-gap` | 6px（组内） | 8px（组内） | 战技网格间距、弧线纵向间距底值 |
| 边距 `--m` | 12px + safe | 16px + safe | 左/右/底基础边距 |
| 普攻↔闪避 | 8px | 10px | 避免误触相邻 |
| 闪避↔重击（纵向） | 6px | 8px | 弧线相邻 |
| 普攻↔格挡（纵向） | 6px | 8px | 弧线相邻 |
| 闪避↔饮药 | 10px | 12px | 生存组与动作组区隔 |
| 战技栏→饮药 | ≥12px（实测 57.5 / 102 / 314） | 同左 | 战技组 vs 生存组区隔 |
| 摇杆底座 / 摇杆头 | **112px / 48px** | **128px / 56px** | 见 §3 |
| 摇杆最大水平行程 `R` | **40px** | **46px** | 摇杆头中心相对原点的最大位移 |
| 摇杆死区 `D` | **6px（15% R）** | **6.9px（15% R）** | 建议范围 12–18%，取 15% |
| 交互胶囊 | 160×48 | 180×52 | 上下文按钮，仅靠近祭坛/碑文显示 |
| 战技冷却环 | 3px 环宽（内描边） | 3px 环宽 | conic-gradient 或 SVG ring |
| 圆角/切角 | 沿用像素硬切角 8px（`clip-path`） | 同左 | 与现有 UI 风格一致 |
| 字号（触控 UI） | 按钮字形 20–22px、名称 9–10px、冷却秒数 16–18px | 字形 24–26px、名称 11px、秒数 20px | |
| 字号（弹窗正文，触屏） | **≥13px**（行高 1.6）；辅助说明 ≥11.5px | ≥13px | 同意/隐私/死亡面板 |

> **触控目标下限**：所有可点控件命中区 ≥44×44（手机标准键 48×48，桌面 56×56，普攻 72/84）；HUD 顶部图标与弹窗关闭 X 视觉可保留 34px，但命中区用透明 `::after`/padding 扩到 **44×44**；同意/隐私/死亡主按钮高度 ≥48px（手机矮屏不得 <44px）。

### 2.2 命中区扩展示例（HUD 图标 / 关闭 X）

```css
.icon-btn { position: relative; width: 34px; height: 34px; }
.icon-btn::after { content: ""; position: absolute; inset: -5px; } /* 44×44 命中区 */
```
- 不改变 HUD 视觉与布局宽度（仍 34px + gap 5px → 右侧 112px 宽），避免挤压 Boss 血条。
- QA 可断言：`getBoundingClientRect()` 仍为 34，但用 44×44 点击热区验证（CDP 点图标中心 ±20px 仍触发）。

### 2.3 色相基线（与 03-art-vfx 对齐，研发实现时取美术终稿）

| 元素 | 主色 | 说明 |
|---|---|---|
| 普攻主键 | 暖金渐变 `#ffe2a1 → #ffc15d → #ee8e3f`，边 `#fff3c4`，外发光 `rgba(255,138,61,.35)` | 全屏最亮、唯一大面积暖金实心键 |
| 闪避 | 青绿 `#4ad6c8` / 文字 `#a8f3e9` | 生存/位移 |
| 格挡·弹反 | 冰青 `#7df9ff` / 文字 `#b8f4ff`，按住 `.is-held` 加青色环 | 按住持续态 |
| 重击 | 橙 `#ffaa50` / 文字 `#ffcf8a` | 与普攻同暖色系但暗底描边，不抢主键 |
| 饮药（余火露） | 绿 `#8ef0a4` / 文字 `#a8f0b4`，底 `rgba(14,26,24,.82)` | 独立「生存」组 |
| 余烬斩 `ember_slash` | 主色 `#ff8a3d`；按钮字 `#ffb067` / 边 `rgba(255,138,61,.52)`，字「烬」 | 初始；`config.color #ff8a3d` |
| 炽焰回旋 `flame_whirl` | 主色 `#ff5a3c`；按钮字 `#ff9a84` / 边 `rgba(255,90,60,.60)`，字「旋」 | 新增·首次击杀解锁；`config.color #ff5a3c` |
| 贯日炎枪 `fire_lance` | 主色 `#fff0b3`；按钮字 `#fff5cc` / 边 `rgba(255,240,179,.62)`，字「枪」 | 新增·五连击解锁；`config.color #fff0b3` |
| 影袭 `shadow_raid` | 主色 `#9b6bff`；按钮字 `#c7b2ff` / 边 `rgba(155,107,255,.42)`，字「影」 | 精英解锁；`config.color #9b6bff` |
| 归烬·天陨 `skyfall` | 主色 `#ffd166`；按钮字 `#ffe07a` / 边 `rgba(255,209,102,.50)`，字「陨」 | 十连成就；`config.color #ffd166` |
| 终式·薪火 `finale` | 主色 `#fff3c4`；按钮字 `#fff7df` / 边 `rgba(255,243,196,.55)`，字「薪」 | Boss 后解锁；`config.color #fff3c4` |
| 战技按钮底/边 | 底 `rgba(14,12,24,.78)`；边框 = 技能色 42–55% 透明；冷却中边框降为 `rgba(140,140,170,.35)` | 深底+技能色描边/字形，区别于普攻实心 |
| 广告标识 AD | 底 `#ffd166`，字 `#21130a`，30×22；按钮底青 `#2f6376→#122d3e`（死亡） | 与免费路径的幽灵按钮明显区分 |
| 余火重燃 | 金白 `#fff3c4` + 余烬橙 `#ff8a3d` 渐变边/辉光；徽标「余火重燃」+ 副标「第 N 次倒下 · 余火不灭」 | 第 3 次及以后倒下时唯一高亮 |

---

## 3. 左侧虚拟摇杆规范

### 3.1 方案选择：固定常驻底座 + 左半屏浮动触发（混合）

| 方案 | 结论 | 理由 |
|---|---|---|
| 纯固定位置 | 只保留常驻底座视觉与默认原点 | 大屏手指够不到左下角时体验差 |
| 纯浮动 | 只在触点出现 | 无操作时缺少可发现性，新玩家不知道左半屏能拖 |
| **混合（采用）** | 未操作时常驻显示半透明底座在左下安全区；**按下左半屏任意点（摇杆区内）时，底座与摇杆头以触点为中心浮现并跟随拖动；松手后底座回到常驻位** | 兼顾可发现性与拇指盲操；实现仅需移动 `#joystick-base` 的 transform；符合 Lead 总计划「固定在左下安全区（并支持左半屏浮动触发）」 |

### 3.2 触控区域（`#joystick-zone`）

- 几何：`x ∈ [0, min(0.42×W, skillGrid.left − 16px)]`，`y ∈ [safe-t + 64px, H]`。
- 为什么从 `y = 64px` 起：顶部 `.hud` 高约 `8 + 46 = 54px`（+safe-t），留 10px 余量；**摇杆区永不覆盖 HUD 左侧血条/余火信息与右上 3 个图标**。
- 为什么右边界取 `skillGrid.left − 16px`：保证摇杆区不覆盖战技栏、饮药、交互胶囊与右侧动作组；三分辨率实测值：
  - 667×375：`x 0..239.5`、`y 64..375`（宽 239.5）
  - 844×390：`x 0..328`、`y 64..390`（宽 328）
  - 1280×720：`x 0..532`、`y 64..720`（宽 532）
- 摇杆区本身透明、`touch-action: none`、`z-index` 低于所有按钮；按钮均在其几何范围之外（见 §4.4 证明），不存在抢占点击。
- 常驻底座原位：`left = safe-l + 12px`，`bottom = safe-b + 10px`（手机，112px）；桌面 `left = safe-l + 16px`、`bottom = safe-b + 16px`（128px）。三分辨率中心：`(112,303)` / `(68,309)` / `(80,640)`（详表 §4.2）。
- **浮动原点钳制**：触点即原点，但底座须完整留在摇杆区与视口内：
  - 手机：`cx ∈ [safe-l + 8 + 56, zone.right − 8 − 56]`，`cy ∈ [safe-t + 64 + 8 + 56, H − safe-b − 8 − 56]`。
  - 实测可用中心范围：667 `x 64..175.5, y 128..311`；844 `x 108..264, y 128..305`；1280 `x 72..460, y 136..648`。
  - 即浮动底座最右 `zone.right − 8`（667: 231.5、844: 320、1280: 524），不会压到战技栏/交互键。

### 3.3 结构、尺寸与视觉

```
#touch-controls
 └─ #joystick-zone.joystick-zone        （透明捕获层，覆盖 §3.2 区域）
     └─ #joystick-base.joystick-base    （112×112 / 128×128 圆形底座）
         ├─ .joystick-arrow.is-left  ‹   （底座左右内侧刻印箭头，提示左右）
         ├─ .joystick-arrow.is-right ›
         ├─ .joystick-ring              （外环/推满光环）
         └─ #joystick-knob.joystick-knob（48×48 / 56×56 摇杆头）
```

- 底座 112px：半透明 `rgba(12,13,25,.42)` + 1.5px 边 `rgba(255,233,196,.28)` + 内部十字/水平轨道线（`rgba(255,233,196,.12)`）；左右箭头 10px 半透明。
- 摇杆头 48px：径向渐变 `radial-gradient(circle at 35% 30%, #ffe9b8, #e8a458 55%, #8c4a22)`，2px 边 `#fff3c4`，内阴影 + 外投影；中心小菱形余烬标记。
- **水平轨道（向左右）**：本作为横版动作游戏，摇杆头只沿水平轴滑动（`y` 固定为底座中心），垂直方向拖动忽略（`dy` 不影响逻辑，也不移动摇杆头），避免玩家误以为可上下走；底座左右箭头强化语义。
- 最大位移：摇杆头中心相对原点 `|dx| ≤ R = 40px`（桌面 46px）；即底座半径 56 − 摇杆头半径 24 = 32 不够用，允许摇杆头**满推时探出底座 8px** 并用外环发光表现（视觉更明显，也是常见手游做法）。

### 3.4 死区、轴映射与手感

- 死区：`D = 0.15 × R`（手机 6px、桌面 6.9px），落在建议 12–18% 区间。`|dx| ≤ D` → 输出 0（手抖不触发移动）。
- 归一化：`t = clamp((|dx| − D) / (R − D), 0, 1)`。
- 速度曲线（避免刚出死区时角色“蠕动”）：`mag = 0.55 + 0.45 × t`，`axis = sign(dx) × mag`，范围 `[-1, -0.55] ∪ {0} ∪ [0.55, 1]`；满推 = ±1。
  - 说明：`player.js` 以 `axis * speed * dt` 移动，因此 0.55 即慢走（55% 速度）、1.0 为全速；`mag` 与 `axis` 的符号决定朝向。若研发希望出死区即全速，可令 `mag = 1`，但必须保持死区=0、满推=±1、输出 ∈ [-1,1]。
- **与 `InputManager` 兼容**：
  - `InputManager.prototype.axis()` 改为返回连续值 `[-1,1]`（键盘仍返回 `-1/0/1`；左右同时按仍按现有语义抵消为 0）。
  - 为兼容既有代码/测试：joystick 激活时同步镜像 `down.left = axis < 0`、`down.right = axis > 0`，`isDown('left'|'right')` 继续可用；`consume()` 只用于按下沿动作，摇杆不使用 `consume`。
  - 新增：`input.bindJoystick(zone, base, knob)`、`input.releaseJoystick()`；`releaseAll()` 必须同时归零摇杆并复位 DOM 样式；`setEnabled(false)` 也必须归零。
  - 调试/测试只读：`input.axis()`、`input.joystick = { active, pointerId, originX, originY, knobX, axis }`（供 QA 与 E2E 断言）；`#joystick-zone.dataset.state` 同步 `idle|active|full|returning`。

### 3.5 事件、多点触控与异常释放（研发照此实现）

| 事件 | 处理 |
|---|---|
| `pointerdown`（zone） | `enabled===false` 直接 return；若 `activePointerId !== null` 忽略（只认第一根手指）；`pointerType==='mouse'` 且 `button!==0` 忽略；`preventDefault()`；记录 `originX/Y = clamp(clientX/Y, 当前钳制范围)`；`activePointerId = e.pointerId`；`zone.setPointerCapture(e.pointerId)`（try/catch）；底座 transform 移到新原点（加 `.is-active`）；`onGesture()` 解锁音频；立即按初始位移算一次 axis（便于“按住边缘直接走”）。 |
| `pointermove` | 仅处理 `pointerId === activePointerId`；`preventDefault()`；`dx = clientX − originX`；更新摇杆头 `translate3d(clamp(dx, −R, R), 0, 0)`；更新 axis；`|dx| ≥ 0.98R` 时加 `.is-full`。 |
| `pointerup` / `pointercancel` / `lostpointercapture` | 仅处理匹配的 `pointerId`；`releaseJoystick()`：axis=0、`down.left/right=false`、清 `activePointerId`、移除 `.is-active/.is-full`、加 `.is-returning`（120ms 后移除）；底座 transform 归位；摇杆头 transform 归 0。 |
| `window.blur` / `visibilitychange(hidden)` / `pagehide` | 调用 `input.releaseAll()`：归零摇杆 + 释放所有按下中的按钮 + 移除所有 `.is-down/.is-held`。 |
| `setEnabled(false)` / 打开任意覆盖层 | 同上；`#touch-controls` 由 `syncChrome()` 加 `.is-hidden`。 |
| `contextmenu` | `preventDefault()`（长按不弹菜单、不选中文字）。 |
| 多点触控 | 摇杆只认 `activePointerId`；其余 pointerId 由各按钮 `bindButton()` 既有 pointer capture 独立跟踪。支持「左手摇杆 + 右手同时普攻/技能/格挡」≥3 指；右手操作不改变摇杆原点/轴；左手抬起不影响右手按钮 `is-down`；反之亦然。 |
| 与按钮边界 | 摇杆区与所有按钮几何不重叠（§4.4），按钮 `pointerdown` 不会冒泡到 zone；无须依赖 stopPropagation，但建议按钮处理里保留 `preventDefault`。 |

**伪代码（可直接翻译为 JS）：**

```js
// InputManager
InputManager.prototype.bindJoystick = function (zone, base, knob) {
  var self = this, R = this.joystickRadius; // 40 或 46，由断点/配置读取
  var D = 0.15 * R;
  var st = this.joystick = { active:false, pointerId:null, originX:0, originY:0, knobX:0, axis:0 };
  function clampOrigin(x, y) { /* §3.2 钳制，读取 zone/base getBoundingClientRect 与安全区 */ }
  function apply(clientX) {
    var dx = Math.max(-R, Math.min(R, clientX - st.originX));
    st.knobX = dx;
    var m = Math.abs(dx), ax = 0;
    if (m > D) { var t = Math.min(1, (m - D) / (R - D)); ax = (dx < 0 ? -1 : 1) * (0.55 + 0.45 * t); }
    st.axis = ax;
    zone.dataset.state = m >= 0.98 * R ? 'full' : 'active';
    zone.classList.toggle('is-full', m >= 0.98 * R);
    knob.style.transform = 'translate3d(' + dx + 'px,0,0)';
    self.axisValue = ax;
    self.down.left = ax < 0; self.down.right = ax > 0;
  }
  zone.addEventListener('pointerdown', function (e) {
    if (!self.enabled || st.active) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (self.onGesture) self.onGesture();
    var p = clampOrigin(e.clientX, e.clientY);
    st.active = true; st.pointerId = e.pointerId; st.originX = p.x; st.originY = p.y;
    try { zone.setPointerCapture(e.pointerId); } catch (err) {}
    zone.classList.add('is-active'); zone.dataset.state = 'active';
    base.style.transform = 'translate3d(' + (p.x - p.homeX) + 'px,' + (p.y - p.homeY) + 'px,0)';
    apply(e.clientX);
  }, { passive:false });
  // pointermove / pointerup / pointercancel / lostpointercapture：见 §3.5；release 时
  // st.active=false; st.pointerId=null; st.axis=0; self.axisValue=0; down.left=down.right=false;
  // zone.dataset.state='returning'; ... 120ms 后 idle；base/knob transform 清空。
  window.addEventListener('blur', function () { self.releaseAll(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) self.releaseAll(); });
};
InputManager.prototype.axis = function () {
  if (!this.enabled) return 0;
  if (this.joystick && this.joystick.active) return this.joystick.axis; // 连续量
  var l = this.down.left ? 1 : 0, r = this.down.right ? 1 : 0;
  return r - l;
};
InputManager.prototype.releaseAll = function () {
  this.down = {}; this.pressed = {}; this.pointerActions = {}; this._pointerCount = {};
  if (this.joystick) { /* 复位 active/axis，清 DOM 类与 transform，dataset.state='idle' */ }
  // 所有 .is-down/.is-held 清除（可遍历 this.boundEls 数组）
};
```

> 现有 `releaseAll()` 不清理 `.is-down` 类（失焦后按钮可能残留高亮），v1.1 一并修复：记录所有 `bindButton` 绑定的元素，在 `releaseAll()` 中统一 `classList.remove('is-down','is-held')`。

### 3.6 摇杆视觉状态

| 状态 | 触发 | 底座 | 摇杆头 | 箭头/环 | 动画 |
|---|---|---|---|---|---|
| idle（常态/常驻） | 未按下 | 原位，`opacity .72`，底 `rgba(12,13,25,.42)`，边 `rgba(255,233,196,.28)` | 居中，`opacity .78` | 箭头 `.45`；无外环 | 首次进入战斗 3s 内可做一次 1.0→1.08 呼吸提示（`prefers-reduced-motion` 关闭） |
| active（激活） | 指针按下且 `0 < |dx| ≤ .98R` | 移到浮动原点（若与原点重合则原位），`opacity 1`，边 `#ffd166` | 跟随 dx，`opacity 1`，`scale(1.04)` | 箭头 `.85`；底部小圆点标原点 | 底座位移 90ms ease-out；松手 120ms 回中 |
| full（推满） | `|dx| ≥ .98R` | 同上 + 外环 `box-shadow 0 0 0 2px rgba(255,233,196,.55), 0 0 18px rgba(255,138,61,.55)`；推满侧箭头高亮 | 边 `#fff3c4`，外发光 `0 0 16px rgba(255,138,61,.85)` | 推满侧出现短弧/三角指示 | 可选 1px 脉冲（reduced-motion 关闭） |
| returning（回中） | 松手/cancel 后 120ms | 从浮动原点滑回常驻位 | 从 dx 滑回 0 | 移除高亮 | 120ms `cubic-bezier(.2,.7,.3,1)`；`reduced-motion` 下瞬时 |
| disabled（禁用） | `input.enabled=false` 或界面隐藏；仅调试/过场可见 | `opacity .25`，`filter: grayscale(.8)`，`pointer-events:none` | 同上 | 箭头隐藏 | 无动画；`#joystick-zone[aria-disabled="true"]` |

无障碍：`#joystick-zone` `role="group"` `aria-label="移动摇杆：左右拖动移动，松手停止"`；`#joystick-base/#joystick-knob` `aria-hidden="true"`；不提供键盘焦点（键盘用 A/D/←→ 完整替代）。

---

## 4. 右侧战斗键位与三分辨率布局

### 4.1 右侧键位结构

**拇指弧线（采用「L 形/四分之一弧」2×2 变体 + 大号主键）**：以普攻主键为右下角圆心，三个标准键围绕其左/上形成弧线：
- **格挡**（弹反）：主键正上方居中（上弧位，最容易“按住+瞬间再按”）
- **重击**：闪避正上方（左上弧位）
- **闪避**：主键正左（左弧位，拇指一伸可及）
- **饮药（余火露）**：闪避再向左 10/12px 的独立「生存」列，绿色，避免与战技/普攻误触
- **战技 6 键**：底部居中的 2 行 × 3 列网格（**选两排**；弧形/翻页均否决：6 个弧形会挤进视野中央且实现复杂，翻页在战斗中多点一次且隐藏技能；2×3 在 667/844/1280 均能放下且不挡中央视野）
- **交互**：上下文胶囊，居中悬浮在战技栏上方（仅靠近祭坛/碑文出现）

**为什么不用纯三角**：三角/月牙排布在 667×375 上要么把按键抬到画面中部（挡视野），要么中心距不足 44px 导致 AABB 重叠；L 形 2×2 + 大主键在 375 高的小屏只需 `48+6+48 = 102px` 高度，且四键无重叠、拇指运动弧线自然、实现最简单（4 个绝对定位）。

### 4.2 三分辨率控件坐标表（AABB = 左..右 × 上..下；中心 = (x,y)；单位 px）

> 坐标由 §4.3 的 CSS 公式生成，下表用于验收与 E2E 断言，允许 ±1px 取整误差。

#### 844×390（横屏刘海机，安全区 `l=44 r=44 b=21 t=0`；Android 安全区 0 时按开头说明平移）

| 控件 | 尺寸 | AABB（x × y） | 中心 |
|---|---|---|---|
| `#joystick-base` 常驻位 | 112×112 | 56..168 × 247..359 | (112, 303) |
| `#joystick-zone` | 328×326 | 0..328 × 64..390 | — |
| 普攻主键 `[data-action="light"]` | **72×72** | 716..788 × 287..359 | (752, 323) |
| 闪避 `[data-action="dodge"]` | 48×48 | 660..708 × 311..359 | (684, 335) |
| 重击 `[data-action="heavy"]` | 48×48 | 660..708 × 257..305 | (684, 281) |
| 格挡 `[data-action="guard"]` | 48×48 | 728..776 × 233..281 | (752, 257) |
| 饮药 `[data-action="heal"]` | 48×48 | 602..650 × 311..359 | (626, 335) |
| 战技组整体 `#skill-grid` | 156×102 | 344..500 × 257..359 | (422, 308) |
| ├ 余烬斩 `ember_slash`（行1列1） | 48×48 | 344..392 × 257..305 | (368, 281) |
| ├ 炽焰回旋 `flame_whirl`（行1列2） | 48×48 | 398..446 × 257..305 | (422, 281) |
| ├ 贯日炎枪 `fire_lance`（行1列3） | 48×48 | 452..500 × 257..305 | (476, 281) |
| ├ 影袭 `shadow_raid`（行2列1） | 48×48 | 344..392 × 311..359 | (368, 335) |
| ├ 归烬·天陨 `skyfall`（行2列2） | 48×48 | 398..446 × 311..359 | (422, 335) |
| ├ 终式·薪火 `finale`（行2列3） | 48×48 | 452..500 × 311..359 | (476, 335) |
| 交互胶囊 `#btn-interact`（上下文） | 160×48 | 342..502 × 201..249 | (422, 225) |

#### 667×375（iPhone SE 横屏，安全区全 0）

| 控件 | 尺寸 | AABB（x × y） | 中心 |
|---|---|---|---|
| `#joystick-base` 常驻位 | 112×112 | 12..124 × 253..365 | (68, 309) |
| `#joystick-zone` | 239.5×311 | 0..239.5 × 64..375 | — |
| 普攻主键 `[data-action="light"]` | **72×72** | 583..655 × 293..365 | (619, 329) |
| 闪避 `[data-action="dodge"]` | 48×48 | 527..575 × 317..365 | (551, 341) |
| 重击 `[data-action="heavy"]` | 48×48 | 527..575 × 263..311 | (551, 287) |
| 格挡 `[data-action="guard"]` | 48×48 | 595..643 × 239..287 | (619, 263) |
| 饮药 `[data-action="heal"]` | 48×48 | 469..517 × 317..365 | (493, 341) |
| 战技组整体 `#skill-grid` | 156×102 | 255.5..411.5 × 263..365 | (333.5, 314) |
| ├ 余烬斩（行1列1） | 48×48 | 255.5..303.5 × 263..311 | (279.5, 287) |
| ├ 炽焰回旋（行1列2） | 48×48 | 309.5..357.5 × 263..311 | (333.5, 287) |
| ├ 贯日炎枪（行1列3） | 48×48 | 363.5..411.5 × 263..311 | (387.5, 287) |
| ├ 影袭（行2列1） | 48×48 | 255.5..303.5 × 317..365 | (279.5, 341) |
| ├ 归烬·天陨（行2列2） | 48×48 | 309.5..357.5 × 317..365 | (333.5, 341) |
| ├ 终式·薪火（行2列3） | 48×48 | 363.5..411.5 × 317..365 | (387.5, 341) |
| 交互胶囊（上下文） | 160×48 | 253.5..413.5 × 207..255 | (333.5, 231) |

#### 1280×720（桌面/平板，安全区全 0）

| 控件 | 尺寸 | AABB（x × y） | 中心 |
|---|---|---|---|
| `#joystick-base` 常驻位 | 128×128 | 16..144 × 576..704 | (80, 640) |
| `#joystick-zone` | 532×656 | 0..532 × 64..720 | — |
| 普攻主键 `[data-action="light"]` | **84×84** | 1180..1264 × 620..704 | (1222, 662) |
| 闪避 `[data-action="dodge"]` | 56×56 | 1114..1170 × 648..704 | (1142, 676) |
| 重击 `[data-action="heavy"]` | 56×56 | 1114..1170 × 584..640 | (1142, 612) |
| 格挡 `[data-action="guard"]` | 56×56 | 1194..1250 × 556..612 | (1222, 584) |
| 饮药 `[data-action="heal"]` | 56×56 | 1046..1102 × 648..704 | (1074, 676) |
| 战技组整体 `#skill-grid` | 184×120 | 548..732 × 584..704 | (640, 644) |
| ├ 余烬斩（行1列1） | 56×56 | 548..604 × 584..640 | (576, 612) |
| ├ 炽焰回旋（行1列2） | 56×56 | 612..668 × 584..640 | (640, 612) |
| ├ 贯日炎枪（行1列3） | 56×56 | 676..732 × 584..640 | (704, 612) |
| ├ 影袭（行2列1） | 56×56 | 548..604 × 648..704 | (576, 676) |
| ├ 归烬·天陨（行2列2） | 56×56 | 612..668 × 648..704 | (640, 676) |
| ├ 终式·薪火（行2列3） | 56×56 | 676..732 × 648..704 | (704, 676) |
| 交互胶囊（上下文） | 180×52 | 550..730 × 520..572 | (640, 546) |

> 战技顺序固定（PRD §2.1 `skillOrder`）：`['ember_slash','flame_whirl','fire_lance','shadow_raid','skyfall','finale']`。行 1 = 前期三式：余烬斩（初始）/ 炽焰回旋（成就「初次熄灭」：击败任意 1 名敌人）/ 贯日炎枪（成就「五连烈焰」：单次连击达到 5）；行 2 = 中后期三式：影袭（击败精英灰铠哨兵）/ 归烬·天陨（成就「十连余火」：单次连击 10）/ 终式·薪火（首次击败 Boss，新周目可用）。行 2 三键在 Boss 前可能全部处于未觉醒态，提示“后期战技”，符合成长预期。

### 4.3 CSS 落地公式（与上表一一对应）

```css
#touch-controls {
  --safe-t: env(safe-area-inset-top, 0px);  /* 复用 :root 亦可 */
  --safe-b: env(safe-area-inset-bottom, 0px);
  --safe-l: env(safe-area-inset-left, 0px);
  --safe-r: env(safe-area-inset-right, 0px);
  --ctl-btn: 48px; --ctl-atk: 72px; --ctl-gap: 6px;
  --ctl-m: 12px; --ctl-bm: 10px;
  --gap-atk-dodge: 8px; --gap-dodge-heavy: 6px; --gap-atk-guard: 6px; --gap-dodge-heal: 10px;
  --joy: 112px; --joy-half: 56px;
}
@media (min-height: 600px) {
  #touch-controls {
    --ctl-btn: 56px; --ctl-atk: 84px; --ctl-gap: 8px;
    --ctl-m: 16px; --ctl-bm: 16px;
    --gap-atk-dodge: 10px; --gap-dodge-heavy: 8px; --gap-atk-guard: 8px; --gap-dodge-heal: 12px;
    --joy: 128px; --joy-half: 64px;
  }
}
.touch-controls { position:absolute; inset:0; pointer-events:none; touch-action:none; }
.touch-controls button, .joystick-zone { pointer-events:auto; touch-action:none; -webkit-user-select:none; user-select:none; }

/* 摇杆区与常驻底座 */
#joystick-zone { position:absolute; left:0; top:calc(var(--safe-t) + 64px); bottom:0;
  right:calc(100% - min(42vw, calc(50vw - (3 * var(--ctl-btn) + 2 * var(--ctl-gap)) / 2 - 16px))); }
/* 说明：right 的等价算法 = zone 宽度 min(0.42×W, skillGrid.left − 16px)；也可由 JS resize 写 --joy-zone-right */
#joystick-base { position:absolute; left:calc(var(--safe-l) + var(--ctl-m)); bottom:calc(var(--safe-b) + var(--ctl-bm));
  width:var(--joy); height:var(--joy); }
#joystick-knob { position:absolute; left:50%; top:50%; width:48px; height:48px; margin:-24px 0 0 -24px; }
@media (min-height: 600px) { #joystick-knob { width:56px; height:56px; margin:-28px 0 0 -28px; } }

/* 动作组（右下，全部以 right/bottom 锚定安全区，避免安全区变化重算） */
#btn-attack { position:absolute; right:calc(var(--safe-r) + var(--ctl-m)); bottom:calc(var(--safe-b) + var(--ctl-bm));
  width:var(--ctl-atk); height:var(--ctl-atk); }
#btn-dodge  { position:absolute; right:calc(var(--safe-r) + var(--ctl-m) + var(--ctl-atk) + var(--gap-atk-dodge));
  bottom:calc(var(--safe-b) + var(--ctl-bm)); width:var(--ctl-btn); height:var(--ctl-btn); }
#btn-heavy  { position:absolute; right:calc(var(--safe-r) + var(--ctl-m) + var(--ctl-atk) + var(--gap-atk-dodge));
  bottom:calc(var(--safe-b) + var(--ctl-bm) + var(--ctl-btn) + var(--gap-dodge-heavy)); width:var(--ctl-btn); height:var(--ctl-btn); }
#btn-guard  { position:absolute; right:calc(var(--safe-r) + var(--ctl-m) + (var(--ctl-atk) - var(--ctl-btn)) / 2);
  bottom:calc(var(--safe-b) + var(--ctl-bm) + var(--ctl-atk) + var(--gap-atk-guard)); width:var(--ctl-btn); height:var(--ctl-btn); }
#btn-heal   { position:absolute;
  right:calc(var(--safe-r) + var(--ctl-m) + var(--ctl-atk) + var(--gap-atk-dodge) + var(--ctl-btn) + var(--gap-dodge-heal));
  bottom:calc(var(--safe-b) + var(--ctl-bm)); width:var(--ctl-btn); height:var(--ctl-btn); }

/* 战技 2×3 网格：底部居中 */
#skill-grid { position:absolute; left:50%; transform:translateX(-50%);
  bottom:calc(var(--safe-b) + var(--ctl-bm));
  display:grid; grid-template-columns:repeat(3, var(--ctl-btn)); grid-auto-rows:var(--ctl-btn);
  gap:var(--ctl-gap); width:calc(3 * var(--ctl-btn) + 2 * var(--ctl-gap)); }

/* 交互胶囊：居中悬浮在战技栏上方（8/12px） */
#interact-wrap { position:absolute; left:50%; transform:translateX(-50%); z-index:31;
  bottom:calc(var(--safe-b) + var(--ctl-bm) + (2 * var(--ctl-btn) + var(--ctl-gap)) + 8px); }
@media (min-height: 600px) { #interact-wrap { bottom:calc(var(--safe-b) + var(--ctl-bm) + (2 * var(--ctl-btn) + var(--ctl-gap)) + 12px); } }
```

- 摇杆区右边界建议由 JS 在 `resize()` 时写入 CSS 变量 `--joy-zone-right = Math.min(0.42*innerWidth, skillGrid.left - 16)`，避免 CSS 里嵌套 `min()` 读不到网格左侧；`skillGrid.left = (W − gridWidth)/2`，也可纯 CSS 计算。
- 战技组/饮药左侧的竖排分组标题「战技」「生存」：`writing-mode: vertical-rl`，9px，`rgba(255,233,196,.55)`，`pointer-events:none`，`aria-hidden="true"`；「战技」贴在网格左外侧 14px（x = grid.left − 14），「生存」贴在饮药左外侧 14px（x = heal.left − 14）。它们不参与点击、不与按钮重叠（667 上「生存」距战技栏右缘 3.5px 属可接受的装饰间距）。

### 4.4 不重叠与不遮挡论证（可复核）

1. **控件两两 AABB 重叠面积 = 0**：对 §4.2 三张表的 14 个可交互/常驻矩形（摇杆底座、普攻、闪避、重击、格挡、饮药、6 个战技、交互胶囊）做两两相交测试，三个分辨率均为 **0 重叠**（最小间距：组内 6px、主键↔闪避 8px、闪避↔重击 6px、主键↔格挡 6px、闪避↔饮药 10px、战技栏↔饮药 57.5/102/314px）。校验脚本逻辑可并入 QA E2E：`overlapArea(a,b) === 0`。
2. **摇杆区不覆盖任何按钮/HUD/交互键**：
   - 摇杆区上沿 `safe-t+64` 在 HUD 下沿（约 `safe-t+54`）之下 10px；三分辨率 HUD 底 ≈ 54–62。
   - 摇杆区右沿 `min(0.42W, grid.left−16)`：667 为 239.5 < 交互 253.5 < 战技 255.5；844 为 328 < 交互 342 < 战技 344；1280 为 532 < 交互 550、战技 548。摇杆底座最大右沿 = 区右 − 8（231.5 / 320 / 524），仍在按钮左侧。
   - 摇杆底座常驻位与战技栏间距：667 为 131.5px，844 为 176px，1280 为 404px。
3. **不出视口/不越安全区**：左侧组件左沿 ≥ `safe-l+12`，右侧组件右沿 ≤ `W−safe-r−12`，底部组件下沿 ≤ `H−safe-b−10`（桌面 16）；摇杆底座钳制保证整圆在区内。
4. **核心视野**：
   - 定义：**中央 55% × 55% 矩形** = x ∈ [22.5%, 77.5%] × y ∈ [22.5%, 77.5%]。
   - **放大控件完全在外**：普攻主键（844 x≥716 > 654；667 x≥583 > 517；1280 x≥1180 > 992）与摇杆常驻底座（844 x≤168 < 190；667 x≤124 < 150；1280 x≤144 < 288）均 0 侵入该矩形；常驻大控件只出现在左右两侧外 22.5% 或底部安全带。
   - 唯一擦入的是 **48/56px 标准小按钮**：844 上战技栏上排（3 键）擦入矩形下缘 45.3px 高；667 上擦入 27.6px 高；1280 上 0 侵入。它们位于画面最下方 30% 带（y ≥ 257/390、263/375、584/720），半透明 0.78 底、不是放大控件。
   - **交互胶囊为上下文例外**：只在靠近祭坛/碑文（非战斗交互）时出现，出现即替代战斗焦点，移开/关闭面板即消失；位于战技栏上方 8/12px、居中，不参与常驻战斗控件集合。
   - 结论：三分辨率下**没有任何放大按钮进入中央 55% 视野**；战斗主体区域（画面中上部）保持通透；下方 30–40% 为操作带，符合手游横屏惯例。
   - 可自动化断言：`getBoundingClientRect(primary)` 与中央 55% 矩形无交集；`getBoundingClientRect(joystick-base)` 与中央 55% 矩形无交集；所有 `.ctrl-btn` 的 `width/height ≥ 44`；各分组两两 `overlapArea === 0`。

### 4.5 安全区、横竖屏与旋转提示

- `index.html` 已设置 `viewport-fit=cover`；全部控件用 `env(safe-area-inset-*)` 偏移（公式 §4.3），不写死像素。
- 横屏刘海机（844×390 示例）：`safe-l/r=44` 时摇杆左移、右侧键组左移 44，战技栏仍在视口中心；底部 `safe-b=21` 时全部下移 21 避让 Home 指示条。无刘海/Android 全屏时安全区为 0，控件贴近 12px 边距（按开头平移说明）。
- **横屏竖屏提示沿用**：`#rotate-gate` 在 `(orientation: portrait)` 或 `innerHeight > innerWidth` 时显示（现有 `syncChrome()` + CSS 已实现）；显示期间 `#touch-controls` 保持隐藏/禁用（`syncChrome` 的 `playing` 判定不变），不初始化摇杆指针，不触发任何战斗输入。文案沿用：「请横屏游玩 / 《余火誓约》为横屏动作游戏。请旋转设备；桌面端请拉宽窗口。」；`role="alert"`。
- 大屏 1280×720 尺寸放大 1.17×，锚点保持「右下/左下/底部居中」；若未来 16:10（1280×800）或平板横置出现，公式自动跟随，坐标表仅以 3 个验收分辨率为准。
- 另外：`#touch-controls` 整体在暂停/死亡/广告/解锁/同意/胜利/碑文/祭坛/设置/隐私/图鉴覆盖层打开时隐藏（由 `syncChrome()` 的 `playing` 判定），关闭后恢复；恢复时不残留按下态（`releaseAll`）。

---

## 5. 普攻 vs 战技区分、按钮状态与触屏文案

### 5.1 分组与视觉层级

| 组 | 位置 | 成员 | 形态 | 识别点 |
|---|---|---|---|---|
| 普攻（主） | 右下角 72/84 | `#btn-attack`（`data-action="light"`） | **圆形/16px 切角八边形暖金实心**，内嵌剑斩弧线 + 字形「斩」+ 11–12px 文字「普攻」 | 全屏最大、唯一暖金实心、无冷却、无数字环；按下时剑弧闪白 + 缩放 .94 |
| 动作（弧线） | 普攻左/上 48/56 | 闪避（青绿）、格挡（冰青）、重击（橙） | 深底描边方键（8px 切角），字形 + 9px 小标签「闪避 / 格挡 / 重击」 | 比普攻小 1 级；各自色相；格挡按住有持续青色外环 `.is-held` |
| 战技（6） | 底部居中 2×3，48/56 | 6 个 `data-skill-id` | 深底 `rgba(14,12,24,.78)` + 美术定稿的技能色边框/字形（§2.3）；字形 1 字 + 9px 短名（余烬/回旋/炎枪/影袭/天陨/薪火）；**方形** | 与普攻圆/实心/暖金形成强对比；左侧竖排「战技」；每键独立色相；有冷却环+秒数、有锁态 |
| 生存（饮药） | 饮药列 48/56 | `#btn-heal`（`data-action="heal"`） | 深绿底 + 绿字形「露」+ 左下角 `×N`（`#flask-count`，10px mono）+ 9px 标签「余火露」 | 唯一绿色键；纵向「生存」标题；与战技栏保持 ≥12px 间隙；空瓶灰化 |
| 交互（上下文） | 战技栏上方 8/12px，居中 | `#btn-interact` | 160×48 / 180×52 深色胶囊：左侧图标「触」/「祭」+ 主标签（如「断桥祭坛」）+ 副标签（「余火祭坛」/「余火碑文」） | 只有上下文；无键帽；`aria-label` 随标签更新 |

> 触屏按钮上**一律不显示键盘键帽**：`#touch-controls` 与 `#interact-wrap` 内 DOM 不得出现 `.keycap` 元素或任何字母/键名（A/D/Q/E/R/F/J/K/L/H/空格/W）。按键反馈通过 `is-down`（瞬时按）/`is-held`（按住，如格挡）与 `aria-pressed` 表达。

### 5.2 按钮内容与尺寸

| 按钮 | 字形 | 第二行文字 | 特殊元素 | aria-label |
|---|---|---|---|---|
| 普攻 | 斩（26–32px 宋体 900）+ `::before` 剑斩弧 | 普攻（10–11px） | `data-primary="1"` | 普攻（可三连） |
| 闪避 | 闪（20–22px） | 闪避（9px） | — | 闪避 |
| 格挡 | 弹（20–22px） | 格挡（9px） | `.is-held` 持续环 | 格挡（按住格挡，命中瞬间按下弹反） |
| 重击 | 重（20–22px） | 重击（9px） | — | 重击 |
| 战技 6 键 | 烬/旋/枪/影/陨/薪 | 余烬/回旋/炎枪/影袭/天陨/薪火（9px） | `.skill-cd` 秒数、`.cd-ring` 环、`.lock`「未觉醒」 | 见 §5.3 |
| 饮药 | 露（20–22px） | 余火露（9px） | `#flask-count` `×N` | 饮用余火露，剩余 N 瓶 |
| 交互 | 祭/触（16px） | 主标签+副标签动态 | `#interact-label/#interact-sub` | 互动：{label} |

- 战技按钮短名与完整名：`ember_slash` 余烬斩→短名「余烬」；`flame_whirl` 炽焰回旋→「回旋」；`fire_lance` 贯日炎枪→「炎枪」；`shadow_raid` 影袭→「影袭」；`skyfall` 归烬·天陨→「天陨」；`finale` 终式·薪火→「薪火」。完整名放进 `aria-label` 与图鉴/解锁弹窗。

### 5.3 战技按钮状态机与视觉

| 状态 | 类/属性 | 视觉 | 交互 | aria-label 示例 |
|---|---|---|---|---|
| 已觉醒·就绪 | 无异常类 | 技能色字形 100%，边框为 §2.3 技能色描边，底深 | 可施放；按下 `.is-down` + 环形闪白 | 「炽焰回旋，已觉醒，可施放」 |
| 冷却中 | `.is-cooling` + `data-cd-state="cooling"` | 环形进度（`conic-gradient` 从 12 点顺时针消减）+ 中心剩余秒数 `Math.ceil(cd)`（16–18px mono，只显整数）+ 边框降灰 `rgba(140,140,170,.35)`；字形保留色相 | 点击被拒绝（`player._deny('技能冷却中')` 飘字+音效），可给 80ms 轻微缩放，不抖动 | 「余烬斩，冷却 4 秒」 |
| 未觉醒（锁） | `.is-locked` + `aria-disabled="true"` + `data-locked="true"` | `filter: saturate(.25) brightness(.62)`；字形 opacity .35；居中 8.5–9px 标签「未觉醒」+ 小锁形；`skill-name` opacity .5 | 仍可点：不触发挥砍，首次点击飘字解锁条件 `config.skills[id].unlock.short`（`初次熄灭`/`五连烈焰`/`击败灰铠哨兵`/`十连余火`/`击败无冠者`），之后飘字「技能尚未觉醒」；按钮 120ms 左右抖动 | 「终式·薪火，未觉醒，击败无冠者」 |
| 精力不足 | 瞬时 `.is-nopower`（按下时 220ms） | 按下瞬间抖动 X ±2px 两次 + 精力条/字形闪黄 + 飘字「精力不足」 | 拒绝施放；**不要**常驻抖动（见 §1.2 现状修正：仅在按压时添加，220ms 后移除；平时可用 `data-low-power="true"` 让字形降饱和到 70%，无动画） | 「余烬斩，精力不足（需要 18）」 |
| 按下 | `.is-down`（`pointerdown`→`pointerup` 清除） | `scale(.94) translateY(1px)`，`filter: brightness(1.12)`，边框技能色 100%，环形闪白 80ms | 技能在 `pointerdown` 立即触发（不是抬手），减少延迟 | — |

- 冷却环实现：环形轨道用 `::before` 或 `.cd-ring` 绝对定位 inset 2px，`border-radius: 8px` 贴合切角方键，`background: conic-gradient(rgba(5,6,14,.78) calc(var(--cd-ratio) * 360deg), transparent 0)`，`--cd-ratio = cd / def.cooldown`，由 `updateHUD` 每帧/每 100ms 更新；中心 `.skill-cd` 显示 `Math.ceil(cd)`。若性能/实现成本考虑，也可保留现有底部遮罩 + 秒数，但**必须有环形或遮罩进度 + 秒数**，且冷却中 `aria-label` 含秒数。
- 锁定与冷却外的“可觉醒但未解锁”引导：`title`/殿堂可查条件；按钮本身不写长条件（48px 放不下），只写「未觉醒」，点击时飘字提示条件；解锁后按钮恢复全彩并短暂闪白 200ms。

### 5.4 普攻/动作键按下反馈

- 普攻：`pointerdown` 立即 `is-down`，`scale(.94)` + 剑弧 `::after` 闪白 + 按钮暖金外发光增强；`pointerup/pointercancel/lostpointercapture` 清除；连点三连不需要等待抬手。
- 闪避：按下同主键缩放，触发后按钮 120ms 青色脉冲（`.is-cast`），冷却/精力不足按 `player` 现有拒绝逻辑飘字。
- 格挡：`pointerdown` 加 `.is-down .is-held`（持续态：青色内环 `box-shadow: inset 0 0 0 2px #7df9ff`）；抬手或 cancel 立即清除；弹反成功时按钮闪白 120ms（`.is-perfect`，由 UI 在弹反事件时添加，可选）。
- 重击：同普攻缩放 + 橙色脉冲 100ms。
- 所有按钮禁用 `dblclick` 缩放、`-webkit-tap-highlight-color: transparent`、`touch-action:none`；按下时不触发页面滚动/选择/长按菜单。

### 5.5 触屏无键帽与桌面操作说明

- **删除**：`#touch-controls` 内所有 `<span class="keycap">`；`#btn-interact` 内 `<span class="keycap">W</span>`；`.keycap` 在触屏控件中不再出现（桌面也不显示在按钮上）。
- **桌面键位只出现在操作说明面板**：
  - 触屏（`#app[data-input="touch"]`）：显示触屏教学列表，隐藏 `.key-grid`（`display:none !important`），不出现任何键名/键帽。
  - 桌面（`#app[data-input="keyboard"]`）：显示键盘教学列表 + `.key-grid`（含 6 技能键位）。
  - 混合设备（`pointer: coarse` 且 `any-pointer: fine`）：默认触屏视图，并在教学底部提供折叠/次要小节「外接键盘键位」；不影响主流程。
- 桌面键位映射（PRD §2.1 定稿：`Q/1/2/E/R/F`；研发把 `input.js` 的键位表改为从 `config.skills[id].key` 推导——`Q`→`KeyQ`、`1`→`Digit1`、`2`→`Digit2`，并把 `Digit1/Digit2` 加入 `preventDefault` 列表）：

| 动作 | 键盘 | 说明 |
|---|---|---|
| 移动 | `A` `D` / `←` `→` | 保持 |
| 普攻 / 重击 | `J`（含原 `Z` 别名）/ `K`（含 `X`） | 保持 |
| 闪避 / 格挡·弹反 | `空格` / `L`（含 `C`） | 保持 |
| 余烬斩 | `Q` | 保持 |
| **炽焰回旋（新）** | **`1`** | PRD 定稿（`Digit1`） |
| **贯日炎枪（新）** | **`2`** | PRD 定稿（`Digit2`） |
| 影袭 / 归烬·天陨 / 终式·薪火 | `E` / `R` / `F` | 保持 |
| 饮药 / 交互 / 暂停 | `H` / `W`（含 `Enter`、`↑`）/ `Esc` | 保持 |

> 键位 `1`/`2` 已由 PRD 定稿；触屏不显示任何键帽，桌面操作说明必须列全 6 技能（由 `config.skills[id].key` 生成）。

### 5.6 教学与文案分流（触屏 / 桌面）

- **检测**：`matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0` 或收到首个 `pointerdown` 且 `pointerType === 'touch'` → `#app.dataset.input = 'touch'`；否则 `'keyboard'`。已存在触控输入后若出现 `keydown`（非修饰键）切到 `'keyboard'`；再次 `pointerdown(touch)` 切回 `'touch'`。不要只依赖屏幕宽度。
- **首次教学（`#panel-tutorial`）**：
  - 触屏文案：
    1. 「左侧摇杆：按住左半屏任意处会浮现摇杆，左右拖动移动，松手即停；推得越远走得越快。」
    2. 「右下大剑「斩」是普攻（可三连）；左侧弧线是闪避、格挡、重击——按住格挡，在敌人攻击命中前一瞬按下即可弹反。」
    3. 「底部六个战技：亮起=已觉醒，灰色带「未觉醒」=尚未解锁；冷却时显示金色环与剩余秒数，精力不足会抖动提示。」
    4. 「绿色「露」= 饮用余火露；靠近祭坛或碑文时，上方会出现「互动」按钮。」
    5. 「死亡后余火会留在倒下处；可免费回祭坛重整，观看激励视频只是可选助力，不看也能完整通关。」
    6. 「暂停 / 设置 / 隐私与广告 在右上角「Ⅱ」菜单里。」（可选）
  - 桌面文案：保留现有键位说法并补全新技能：`A / D 或 ← / → 移动，W 与祭坛、碑文互动。`；`J 普攻（可三连）· K 重击 · 空格闪避 · 按住 L 格挡、命中瞬间按下弹反。`；`Q 余烬斩 · 1 炽焰回旋 · 2 贯日炎枪 · E 影袭 · R 归烬·天陨 · F 终式·薪火（未觉醒无效）· H 饮用余火露 · Esc 暂停。`；格挡弹反说明按输入方式写按键名或「格挡」；死亡/广告说明（v1.1：观看激励视频仅为可选助力，不看也能完整通关）。
  - 按钮文案：首次「踏入余烬」；从暂停进入「返回」。
  - 操作说明（暂停 → `#btn-pause-help`）复用同一分流；触屏隐藏 `.key-grid`，桌面显示。
- **解锁弹窗**：`#unlock-continue-sub` 触屏 = 「已加入战技栏 · 点击继续」；桌面 = 「已装备至 {key} 键 · 按 Esc 或点击继续」。不再在触屏出现「按 Esc」「已装备至 Q 键」。
- **其他文案对齐（不在本任务改代码，交研发/运营同步）**：标题页卖点「四式战技」→「六式战技」；标题页 lede「四式」→「六式」；标题 footer「当前广告为本地测试占位」/隐私说明按构建环境与 04 法务终稿更新；`meta description` 同步六式。

---

## 6. 死亡结算、广告入口与祭坛祝祷

> **口径（严格对齐 `01-prd.md` §4–§5（r2）与 `04-compliance-ads.md` §2–§4（r2）终稿）**：三入口 `revive` / `drop_protect` / `altar_blessing`；`revive` 每局（每轮旅程）≤5 次、Boss 战常规 ≤2 次 + 重燃额外 ≤1 次（总 ≤3 次，仍占 `runRevives`、仍受冷却）；`drop_protect` 每局 ≤2 次（仅携带余火 >0 显示）；`altar_blessing` 每祭坛周期 ≤1 次；三入口共用冷却 `cooldownMs = 20000`（20s，以发出请求时间戳 `lastRequestAt` 计；成功/失败/取消/超时**都**写 `lastRequestAt` 进入 20s 冷却，但失败/取消/超时**不扣**次数/资源）；防误触 `armDelayMs = 450`；首启门控 `firstLaunchDelayMs = 60000` 采用「**会话启动 60s + 持久化 `ads.firstLaunchAt` 60s**」双条件最严合并（`f0f87fc`/PRD r2/04 r2；任一未满 60s 即隐藏全部广告入口与奖励说明、不显示倒计时；刷新页面会话重计 60s 但 `firstLaunchAt` 继续生效；新游戏/新周目不重置）；加载超时 `loadTimeoutMs = 8000`、展示后无关闭回调兜底 `closeSafetyMs = 120000`；`deathsThisJourney >= 3` 起复活升级为「余火重燃」；常规复活 = `ceil(maxHp×60%)` 生命 + 满精力 + **2.0s 无敌** + 清弹幕/落火 + Boss 保留血量/阶段（AI 停 1.5s）+ 冷却清零 + 余火堆回滚 + 不补药瓶；重燃 = **满血 + 满精力 + 3.0s 无敌** + 清屏（弹幕/落火/红圈与持续伤害区）+ Boss 保留血量/阶段（AI 停 2.0s、清 `parryPressure`）+ 冷却清零 + 余火堆回滚 + 不补药瓶 + 清屏火环演出；祝祷 = 伤害 +15%、受到伤害 ×0.9（-10%），持续到下次祭坛休息或死亡后放弃回祭坛（广告复活保留增益；放弃回祭坛后增益消失但本周期已用标记保留到下次休息）。所有计数/时间戳本地持久化（`ashen_vow_*`），刷新/重启不可绕过；`consent !== 'granted'`、未决定、已撤回、商店版、无宿主、启动 60s 内均为 **0 创建 / 0 加载 / 0 展示 / 0 广告入口渲染**（入口隐藏）；仅「已同意且有宿主但服务不可用/无填充/加载失败/超时」才显示禁用或轻提示原因。**非广告战斗口径（终稿）**：`hurtInvuln = 0.60s` 受击无敌已在 `f0f87fc` 修复 BUG-V11-01 生效（按游戏时间计，hitstop 冻结期间不扣减；格挡削血/弹反/闪避不设置该无敌）。

### 6.1 死亡面板版式（手机可读、拇指可点）

- 容器：`#screen-death` 全屏遮罩（`z-index:65`，`role="dialog" aria-modal="true" aria-labelledby="death-title"`）；`.death-panel` 宽 `min(700px, calc(100vw - 2*(safe-l/r + 12px)))`，`max-height: 96dvh`，内部可滚动，`overscroll-behavior: contain`。
- 内容从上到下：
  1. `kicker`：YOU HAVE FALLEN
  2. `#death-title`：余火已熄
  3. `#death-sub`：余火从指缝滑落，散在倒下的地方。（重燃态：「第 N 次倒下 · 余火不灭。」）
  4. `#death-stats` 三格：携带余火 `#death-souls` / 掉落位置 `#death-place`（Boss 战加「· Boss 战」）/ 本次旅程复活 `#death-revives`（`已用 X / 5`；Boss 战中可加副标「本场 Boss 常规 X / 2」）。
  5. **`#death-refire-banner`（仅 `deathsThisJourney >= 3` 显示）**：金白/余烬橙徽标条「余火重燃 · 第 {N} 次倒下 · 余火不灭」+ 小字「满血 · 满精力 · 3 秒无敌 · 清除弹幕/落火/红圈」，`aria-live="polite"`。
  6. `#death-actions`（纵向，`gap: 6px`，`max-width:580px`）：主广告按钮 `#btn-revive`（≥50px 高，手机矮屏 ≥48）、次级广告按钮 `#btn-drop-protect`（≥46px 高，仅携带余火 >0 显示）、免费按钮 `#btn-give-up`（≥44px 高，幽灵态，**始终可用**）。**DOM 顺序： revive → drop_protect → give-up**，`#btn-give-up` 不与广告按钮同权重（不发光、无 AD 标、不被广告按钮遮挡）。
  7. `#death-message`（`role="alert"`）：失败/不可用原因/兜底提示，左对齐，最大宽 580。
  8. `.death-foot`：一句广告披露 + 免费路径 + 上限说明（见文案表）。
- 触控高度：手机按钮不得低于 44px；375 高下 3 个按钮合计 `50+6+46+6+44 = 152px`；面板总高约 280–300px < 375，无需滚动即可见「放弃并回祭坛」；若文案导致超出，广告区与免费路径保持可见优先（允许 `.death-panel` 滚动）。
- 视觉：广告按钮青蓝渐变 + 金色 `AD` 标签（30×22，字号 10px 900，`aria-hidden="true"`，按钮 `aria-label` 已含「激励视频广告」）；`#btn-revive` 为高亮主按钮；`#btn-drop-protect` 次级青边深底（不发光）；`#btn-give-up` 幽灵按钮（`rgba(22,22,36,.86)` + 灰边）。广告按钮/奖励说明在「未同意、无宿主、60s 内、商店版」下不渲染；其余禁用态保留按钮并显示 `config.ads.labels` 原因。
- 重燃态视觉：`#btn-revive.is-refire` 底色改暖金/余烬渐变或加金色边+辉光，主文案「观看激励视频 · 余火重燃（原地复活）」并带小徽标「余火重燃」；`#death-refire-banner` 同时出现形成情绪高点；**不做闪烁催促、不自动聚焦、不自动滚动高亮**。第 4、5 次倒下仍为重燃档，第 6 次被 `run_limit` 拦截（PRD §6.2 D.6）。

### 6.2 文案表（可直接抄进 `config.ads` / `index.html` / `ui.js`）

| 位置 | 文案（PRD/法务终稿口径） |
|---|---|
| `#btn-revive` 常态 main | 观看激励视频 · 原地复活 |
| `#btn-revive` 常态 sub | 完整观看后：恢复 60% 生命与满精力 + 2 秒无敌，清空敌方弹幕与落火；Boss 保留当前血量与阶段；不补余火露 |
| `#btn-revive` 重燃 main | 观看激励视频 · 余火重燃（原地复活） |
| `#btn-revive` 重燃 sub | 完整观看后：原地复活，回满生命与精力 + 3 秒无敌，清除敌方弹幕、落火与红圈判定；Boss 保留当前血量与阶段；不补余火露 |
| `#btn-revive` 重燃徽标/副标题 | 余火重燃 · 第 {N} 次倒下 · 余火不灭 |
| `#btn-drop-protect` main | 观看激励视频 · 守护余火 |
| `#btn-drop-protect` sub | 完整观看后：本次携带的 {n} 余火全额返还且不产生余火堆，回到最近祭坛并回满状态（每局最多 2 次） |
| `#btn-give-up` main | 放弃并回祭坛 |
| `#btn-give-up` sub | 余火留在倒下处，可再次前往回收；不扣档、不重置成长 |
| `.death-foot` | 完整观看激励视频后发放奖励，广告时长以平台为准 · 不看广告不会受到额外惩罚，可免费回祭坛继续 · 每局复活上限 5 次（Boss 战常规 2 次 + 重燃 1 次）· 守护余火 2 次 |
| `config.ads.labels.notCompleted` | 广告未完成，可回祭坛继续。 |
| `config.ads.labels.unavailable` | 广告当前不可用，可正常回祭坛继续。 |
| `config.ads.labels.noConsent`（仅保留禁用态时） | 未开启广告，可正常回祭坛继续。 |
| `config.ads.labels.noHost`（仅保留禁用态时） | 当前环境未提供激励视频，可正常游玩。 |
| `config.ads.labels.cooldown` | 广告冷却中，还剩 {time}（`{time}` 用 `MM:SS`，如 `00:12`，每 500ms/1s 刷新） |
| `config.ads.labels.runLimit` | 本次旅程的复活次数已用尽，可回祭坛继续。 |
| `config.ads.labels.bossLimit` | 本场 Boss 战的复活次数已用尽，可回祭坛继续。 |
| `config.ads.labels.dropLimit` | 本次旅程的守护余火次数已用尽。 |
| `config.ads.labels.blessingUsed` | 本祭坛周期已使用祝祷，休息后可再次祈愿。 |
| `first_launch_gate` | 不展示入口、无文案、无倒计时 |
| 守护无余火 | 按钮隐藏、不占位 |
| 重燃成功 toast | 余火重燃！回满生命与精力，获得 3 秒无敌，并清除敌方弹幕、落火与红圈。Boss 保留当前血量与阶段。 |
| 常态复活成功 toast | 已原地复活：恢复 60% 生命与满精力，获得 2 秒无敌；Boss 保留当前血量与阶段。 |
| 守护成功 toast | 余火已守护。本次掉落的 {n} 余火已全额返还，并已回到最近祭坛。 |
| 祭坛祝祷按钮 main | 观看激励视频 · 焚香祝祷 |
| 祭坛祝祷按钮 sub | 完整观看后：获得本祭坛周期临时祝祷——伤害 +15%、受到伤害 -10%，持续至下次休息或放弃回祭坛（每周期限 1 次） |
| 祭坛祝祷已用 | 本祭坛周期已使用祝祷，休息后可再次祈愿。 |
| 祝祷成功 toast | 祝祷生效：伤害 +15%、受到伤害 -10%，持续至下次休息或放弃回祭坛。 |
| HUD 祝福 chip `#blessing-chip` | 文本「祝祷」（meta-pill 暖金，`aria-label="祝祷生效：伤害 +15%，受到伤害 -10%"`） |

> 文案红线：不写「10 秒 / 10 秒广告 / 固定 10 秒 / 秒看 / 免费复活 / 一键复活 / 免费领取 / 点击即得」；广告时长以平台为准；「观看激励视频」与 `AD` 标识同时出现；「完整观看后发放」必须告知；第 3 次重燃文案与常态必须明确不同；所有 `labels` 与 `config.ads` 及实际发奖一致（法务 §4 为唯一文案口径，若法务措辞再收紧以法务为准）。

### 6.3 广告入口显示/禁用矩阵（`revive` / `drop_protect` / `altar_blessing` 共用）

| 条件 | 死亡面板广告按钮 | 祭坛祝祷按钮 | 说明 |
|---|---|---|---|
| 商店版/无广告构建（`store-release`） | 隐藏（`is-hidden`，不渲染） | 隐藏 | 仅「放弃并回祭坛」/休息、淬火 |
| 启动 60s 门控（`first_launch_gate`，`firstLaunchDelayMs=60000`；**会话启动 60s + 持久化 `firstLaunchAt` 60s 双条件最严合并**；刷新页面会话重计但 `firstLaunchAt` 继续生效；新游戏/新周目不重置） | 隐藏入口与奖励说明（不显示、不倒计时、不预告；死亡页仅显示免费按钮与不涉及广告的说明） | 隐藏入口 | 不自动弹、不诱导；任一条件未满 60s 均不展示/不请求 |
| 同意状态 ≠ `granted`（未同意/declined/已撤回） | **隐藏**（0 创建/加载/展示/入口渲染；`is-hidden`） | 隐藏 | 死亡页可显示轻量脚注「已选择不启用广告：广告入口已隐藏，核心玩法不受影响；可随时在 暂停 → 设置 → 隐私与广告 中重新选择。」 |
| 无宿主（`window.tap` 缺失/离线/普通浏览器） | **隐藏**（0 创建/请求；不提示虚假奖励） | 隐藏 | 免费路径可用；若实现选择保留禁用态（PRD 允许），必须用 `noHost` 文案且不请求 |
| 已同意、有宿主，但广告服务不可用/无填充/`onError`/`loadTimeoutMs=8000` 超时/`closeSafetyMs=120000` 兜底 | 显示但禁用（或轻提示）+ `unavailable` 文案 | 显示禁用 + `unavailable` | 不自动重试刷请求；不扣次数/资源；免费路径可用 |
| 正在请求/播放广告 | 隐藏死亡面板与操作区，`data-ad-state="requesting"` | 面板内按钮 `aria-busy`/禁用，防重复点击；播放期间隐藏面板 | `onClose`/`onError` 后按结果恢复；只结算一次 |
| 冷却中（`now - lastRequestAt < 20000`；成功/失败/取消/超时都写 `lastRequestAt`） | 显示禁用 + `cooldown`（「广告冷却中，还剩 MM:SS」） | 显示禁用 + 同左 | 失败/取消不扣次数、不扣资源 |
| 每局复活达到 5 次 / Boss 常规 2 次且重燃额外机会已用 | 显示禁用 + `runLimit` / `bossLimit`；重燃额外机会：`deathsThisJourney >= 3 && bossReviveUsed >= 2 && bossRekindleUsed < 1` 时放行重燃（仍占 `runRevives`、仍受冷却） | — | 第 3 次起每次倒下显示重燃档；第 6 次被 `run_limit` 拦截 |
| 达到守护上限（`runDropProtects >= 2`） | `#btn-drop-protect` 显示禁用 + `dropLimit`（或携带余火=0 时隐藏） | — | 不占 `revive` 配额 |
| 本周期祝祷已用（`checkpointBlessingUsed >= 1`） | — | 显示禁用 + `blessingUsed` | `checkpointBlessingUsed` 仅在祭坛休息 `restAtCheckpoint` 时清零；放弃回祭坛后祝福增益消失但标记保留到下次休息 |
| 每次显示广告按钮时 | 记录 `ad_offer_show`（`placement/eligible/reason/bossActive/carriedSouls`，reason 含 `first_launch_gate`/`no_host`/`blessing_used`/`drop_limit` 等） | 记录 `ad_offer_show`（`placement:'altar_blessing'`） | 本地统计，不上传 |

### 6.4 死亡广告流程状态机

```
[playing]
  └─ 玩家死亡 → [dead.arming]  0–450ms
        · 先结算死亡惩罚并存档：stats.deaths+1、ads.deathsThisJourney+1、余火掉落/合并且 souls=0
        · #screen-death 出现（fade 420ms），#death-actions.is-arming；data-refire=(deathsThisJourney>=3)
        · 所有已渲染广告按钮 disabled + aria-disabled=true + data-ad-armed="false"
        · 不自动聚焦任何广告按钮（activeElement 不得是 #btn-revive/#btn-drop-protect/#btn-give-up）
        · #btn-give-up 可用（免费路径立即可点）
        · 按 §6.3 决定渲染/隐藏（隐藏项不占位/不聚焦/不读出）
  └─ ≥450ms（armDelayMs=450）→ [dead.armed]
        · 按 AdPolicy 权威顺序计算：consent → 宿主 → 启动 60s →（Boss 重燃额外机会）→ runRevives<5 → Boss 上限 → 冷却 20s
        · 可点：解除禁用；不可点：保持禁用并显示 config.ads.labels 原因（data-reason）
        · 冷却原因每 500ms/1s 刷新「还剩 MM:SS」；无倒计时催促文案
  ├─ 点击 #btn-give-up → [checkpoint]（回祭坛满状态；余火留倒下处；祝祷增益消失但周期已用标记保留；结束死亡流程）
  ├─ 点击可用广告按钮 → [dead.requesting]
        · 防重入（adBusy）；先写 lastRequestAt 并持久化；记录 ad_click/ad_request
        · 隐藏死亡面板与 #touch-controls；游戏保持暂停、计时停止、音频静音/降低
        ├─ 宿主广告关闭 isEnded===true → 发奖（仅一次）：
        │     · 常规 revive（deathsThisJourney 1–2）：ceil(maxHp×60%) 生命 + 满精力 + 2.0s 无敌 + 清弹幕/落火 + Boss 保留血量/阶段（AI 停 1.5s）+ 冷却清零 + 余火堆回滚；不补药瓶
        │     · 重燃 revive（deathsThisJourney >= 3）：满血 + 满精力 + 3.0s 无敌 + 清屏（弹幕/落火/红圈）+ Boss 保留血量/阶段（AI 停 2.0s、清 parryPressure）+ 冷却清零 + 余火堆回滚 + 清屏火环演出；不补药瓶
        │     · drop_protect：携带余火全额返还且不产生余火堆（旧堆保留）+ 回最近祭坛满状态（含 4 瓶余火露）+ Boss/普通敌人重置
        │     → toast + VFX → [playing]（复活）或 [playing@checkpoint]（守护）
        ├─ isEnded!==true（用户中途关闭/未看完）→ 不发奖、不扣次数/资源；留在死亡面板
        │     → 返回 [dead.armed] + #death-message =「广告未完成，可回祭坛继续。」
        │     → lastRequestAt 已写入 → 按钮显示 20s 冷却原因；免费路径可用
        ├─ onError / 无填充 / 加载失败 / 8000ms 超时 / 120s 关闭兜底 / 回调异常 → 不发奖、不扣次数/资源；不自动重试
        │     → 返回死亡面板 + #death-message =「广告当前不可用，可正常回祭坛继续。」
        │     → 20s 冷却（lastRequestAt 已写入）；免费路径可用
        └─ 极端状态不一致（复活执行失败）→ 兜底回祭坛（保留现有 fallbackToCheckpoint 逻辑，记录 ad_fallback）
```

- **防误触 450ms**：由 `config.ads.armDelayMs = 450` 驱动（现有 `onDeath` 逻辑保留）；`<button disabled>` 在移动端不触发 click，需同时保证 `bindButton` 的 `pointerdown` 不响应禁用按钮。QA 可断言：死亡后 0/200ms 点击 `#btn-revive` → 无 `ad_request`；450ms 后可点。
- **无自动播放 / 无默认聚焦**：不调用 `showRewarded` 除非用户手势点击；不 `.focus()` 广告按钮；`#screen-death` 可 `tabindex="-1"` 打开时焦点放在对话框容器（不显示焦点环）或保持 `body`；Tab 顺序 `revive → drop_protect → give-up`；`Esc` 不关闭死亡面板；无自动滚动/高亮诱导。
- **广告进行中**：游戏暂停/计时停止；音频静音或降低；`#touch-controls`、`#interact-wrap` 隐藏；切后台/来电/返回未结束不发奖，回前台状态与计时一致；广告结束后恢复（`finishDeathResume` 已做）。
- **不替换免费路径**：`#btn-give-up` 不因广告不可用/隐藏而消失；若面板空间不足（≤370 高度）优先保留 give-up。
- **复用真实宿主**：`window.tap.createRewardedVideoAd({})` 单例（无 adUnitId）；仅 `onClose(res && res.isEnded === true)` 发奖；`provider==='auto'` 无宿主不得回退 Mock；Mock 仅开发/测试模式；商店包无 Mock/测试开关。

### 6.5 祭坛「焚香祝祷」入口

- 位置：`#panel-bonfire` 内 `.panel-actions.vertical` 中，顺序为 **休息（主）→ 观看激励视频 · 焚香祝祷（次）→ 淬火强化 → 再燃余火（当可见）→ 离开祭坛**；即插在 `#btn-rest` 与 `#btn-quench` 之间。
- 结构/属性：`<button id="btn-altar-blessing" class="btn btn-ad-secondary btn-blessing" type="button" data-placement="altar_blessing" data-state="ready|used|unavailable">`，含 `.ad-tag`（AD）、`.btn-copy`（`.btn-main` + `.btn-sub#altar-blessing-desc` + `.btn-reason#blessing-reason`）。不自动聚焦、不弹窗确认（按钮文案与副文案已完整说明奖励与周期限制）。
- 尺寸：手机 `min-height: 48px`（矮屏 ≥46）、桌面 52px；全宽（面板内）；触屏无键帽。
- **450ms 防误触**：祭坛面板打开后前 450ms 内 `#btn-altar-blessing` 禁用（`is-arming` / `data-ad-armed="false"`），450ms 后按资格启用；不自动聚焦任何广告按钮（法务 §3 防误触/焦点三入口通用）。
- 状态：
  - 可点：本周期未祝祷（`checkpointBlessingUsed === 0`）、已同意、宿主可用、启动 60s 已过、冷却满足、不在商店版；显示 main/sub；点击后 `requestRewarded('altar_blessing')` → 宿主关闭 `isEnded===true` 才生效：写入本周期临时祝祷（伤害 +15%、受到伤害 ×0.9/-10%），`checkpointBlessingUsed = 1`，按钮禁用并改文案「本祭坛周期已使用祝祷，休息后可再次祈愿。」，toast 提示，HUD 显示 `#blessing-chip`（文本「祝祷」，meta-pill 暖金，`aria-label` 说明完整效果）；广告复活保留祝祷；**下次祭坛休息**（`restAtCheckpoint`）清除增益并清零 `checkpointBlessingUsed`；**死亡后放弃回祭坛**清除增益但保留已用标记到下次休息（防刷）；刷新按存档保留；不卖永久数值、不回复药瓶、不直接回血、不叠加。
  - 失败/取消/超时：保持未使用、不扣次数/资源、不改变祝福；`#blessing-reason`/toast 显示 `notCompleted`「广告未完成，可回祭坛继续。」或 `unavailable`「广告当前不可用，可正常回祭坛继续。」；`lastRequestAt` 已写入 → 按钮显示 20s 冷却原因；留在祭坛面板，可正常休息/淬火/离开。
  - 隐藏/禁用：未同意/无宿主/启动 60s 内/商店版 → 隐藏（不渲染入口）；已用 → 禁用 + `blessingUsed`；冷却中 → 禁用 + `cooldown`；服务不可用 → 禁用 + `unavailable`。
  - 不影响休息/淬火/离开：祝祷按钮缺失或禁用时面板其余操作完全可用；不要求看广告才可休息/淬火。
- 祝祷奖励只作用于本祭坛周期临时增益，不参与任何技能/被动/成就/淬火解锁或永久数值；不随机、不抽奖、不跨周目、不累积。

### 6.6 同意弹窗与隐私面板的触屏易读性（文案严格取 `04-compliance-ads.md` §4.1/§4.2）

**首次同意弹窗 `#modal-consent`**

- 容器：`width: min(640px, calc(100vw - 2*(safe-l/r + 12px)))`；`max-height: 94dvh`；内容区可滚动；`role="dialog" aria-modal="true" aria-labelledby="consent-title"`；打开时**不默认聚焦任一按钮**（焦点放容器），不自动播放任何内容，不预勾选、不默认同意。
- 可关闭：右上角 `#btn-consent-close`（44×44 命中区）或系统返回 → 视为**未决定**：不写 `ashen_vow_consent_v1`、不初始化广告、广告入口隐藏、可正常游玩，下次启动再次弹出，直至作出选择（法务 §4.1「不得以不点同意就无法游玩的方式强制」）。
- 字号（触屏）：标题 `clamp(22px, 4.2vh, 28px)`；正文/列表 **13px**、行高 1.6–1.65；`panel-note` ≥11.5px。
- 按钮：两枚**等权**（同尺寸、同高度 ≥50px（375 高屏 ≥48px）、同字号/字重/视觉层级；**不得只把「同意」做成唯一醒目的金色主按钮诱导**——建议两枚使用同一按钮样式或同等描边权重，仅靠文案区分语义）；两列并排（宽度 ≥560 时；667/844 均为两列）或 1 列（<560 宽）；无默认选中/聚焦、无倒计时；**≤460px 高度时操作栏吸底常驻**（`position: sticky; bottom: 0;` 加渐变底），说明区在其上方滚动，保证 667×375 无需滚动就能看到两个选择与主要说明。
- 按钮文案（法务终稿）：
  - 主：「同意并开启激励视频」；副文案「仅在主动点击时加载，完整观看后发放奖励」。
  - 次：「仅游玩（不启用广告）」；副文案「广告入口隐藏，核心玩法完整可玩」。
  - 底部次要链接：「查看《隐私政策》全文」（`#btn-consent-policy`，触屏命中高度 ≥44px，打开隐私政策全文弹层/面板，不自动关闭弹窗）。
  - 底部提示：「你的选择仅保存在本机，可随时在「设置 → 隐私与广告」中更改。」
- 正文（法务 §4.1，触屏显示为可读段落/列表；每段 ≤3 行，整块可滚动）：
  1. **本地游玩**：核心玩法无需联网、无需账号；进度、设置与统计仅保存在本机浏览器存储中，本游戏不会上传你的个人信息。
  2. **激励视频广告（TapTap 平台提供）**：本游戏含 TapTap 平台激励视频广告。仅在你同意后，且主动点击带「广告/视频」标识的入口时，才会加载并展示；广告由 TapTap 平台提供，时长与内容由平台决定，完整观看后才会发放对应游戏内奖励（如原地复活、守护余火、祭坛临时祝福等）。本游戏不接入第三方广告 SDK，也不会自行采集或上传设备信息。
  3. **拒绝不影响游玩**：选择「仅游玩」后，全部广告入口隐藏；你仍可完整游玩、通关并进入新周目，不会因此受到进度或资源惩罚。
  4. **未成年人保护**：适龄提示 12+；未成年人请在监护人同意与指导下使用，本游戏不会诱导观看广告。
  5. 结尾：「你可以随时在「设置 → 隐私与广告」中查看完整《隐私政策》、撤回广告同意或重新开启。详细规则以《隐私政策》为准。」
- 交互：点击「仅游玩」→ 写入 `declined` → 直接进入主界面 + 轻提示（toast）「已选择不启用广告：广告入口已隐藏，核心玩法不受影响；可随时在「隐私与广告」中重新选择。」；点击「同意并开启」→ 写入 `granted` → 允许后续按门控展示入口（60s 内仍不展示）；持久化键 `ashen_vow_consent_v1` 值 `granted` / `declined`（未决定不写入），旧存档/缺省按未同意处理；隐私政策重大变更重新弹窗。

**隐私与广告面板 `#panel-privacy`**

- 入口：标题页 `[data-panel="privacy"]`；设置面板新增 `#btn-settings-privacy`（「隐私与广告说明」，min-height 48）；暂停 → 设置 → 隐私与广告。关闭 X 命中区 ≥44×44。标题「隐私与广告」。
- 布局：`width ≥ 700px` 两列（左：状态+选择+政策；右：本机状态/计数卡），`<700px` 单列（667 已是单列）；`panel` 宽 `min(760px, calc(100vw - 2*(safe+12px)))`，`max-height: 94dvh` 内部滚动；**顶部（无需滚动可见）固定展示**：当前同意状态 `#privacy-status`（「当前状态：已同意 / 未同意」）+ 主操作按钮；下方为可滚动《隐私政策》全文（默认展开或「查看《隐私政策》全文」折叠，`#btn-privacy-policy`），不得被广告遮挡、不得遮挡 12+ 适龄提示与健康游戏忠告。
- 触屏可读性：正文 **13px / 行高 1.65**；列表/条款 12.5–13px / 1.6；小标题 15px；状态条 `#privacy-status` 13px 并加粗当前状态；主操作按钮 `#btn-privacy-toggle` 在触屏下**全宽、min-height 48px**；「查看《隐私政策》全文」触屏命中 ≥44px；本地计数卡（如保留）放在选择与政策之后，标注「仅本机、不上传」，不遮挡选择。
- 选择按钮（法务 §4.2 单按钮动态文案，替换 v1 的「同意并启用/停用」两按钮）：
  - 未同意/已拒绝：显示 `#btn-privacy-toggle` 文案「同意并开启激励视频」；点击 → 写 `granted`、刷新状态、按门控允许展示入口（不自动弹广告）。
  - 已同意：显示同一按钮主文案「撤回广告同意（关闭广告）」；点击 → **立即**写 `declined`、隐藏全部广告入口、销毁/释放广告实例、停止后续 create/load/show、更新状态为「未同意」，toast「已关闭广告：广告入口已隐藏，核心玩法不受影响。」；不影响已获得进度与奖励；可随时同一入口重新开启（不要求重启）。
- 面板不得出现与真实广告版冲突的 v1 表述：「本地测试广告占位」「未接入真实 SDK」「没有任何网络上传」等一律删除；不得出现「仅 Banner/插屏」预留入口。
- 政策全文（法务 §4.2《余火誓约》隐私政策 v1.0，`04-compliance-ads.md` §4.2 逐字落地；结构如下，触屏以可滚动段落呈现）：
  1. 引言：核心玩法无需联网/账号；含 TapTap 平台激励视频，仅同意并主动点击时由平台提供。
  2. 一、收集什么（本地数据）：不收集姓名/手机号/通讯录/位置/设备标识等个人信息，无账号/自有服务器；进度、技能/成就、余火/淬火、设置、同意状态、本地统计与广告频次计数（`lastRequestAt`、复活/守护/祝祷次数、首次启动时间等）仅存本机 `localStorage`（`ashen_vow_save_v1` / `ashen_vow_consent_v1` / `ashen_vow_analytics_v1`），不上传，清除浏览器数据即删除。
  3. 二、广告如何工作（TapTap 平台提供）：仅 TapTap 激励视频，由宿主注入 `window.tap` 提供；不引第三方 SDK/外链/广告域名，不做 Banner/插屏/开屏；仅同意后主动点击带「广告/视频」标识入口时加载展示，不自动播放/不自动弹出/不默认聚焦/不阻断核心流程，首次启动 60 秒内不提供入口；提供方与数据处理由 TapTap 平台及其广告合作伙伴完成（设备信息/网络信息/广告交互数据等，详见平台隐私政策与广告服务说明），游戏不直接采集上传；时长由平台决定、不承诺固定时长，仅完整观看（平台回调确认）后发奖，中途关闭/失败/无填充/超时一律不发奖、不扣次数资源，可正常回祭坛；奖励范围仅可选助力（原地复活/余火重燃、守护余火、祭坛焚香祝祷临时祝福），不出售永久技能/数值，不解锁技能/被动/成就，不看广告也可通关；撤回/拒绝后 0 创建/加载/展示，入口隐藏。
  4. 三、数据与权限：不申请敏感权限；游戏不自行新增网络请求，仅同意并主动点击后由平台广告组件发起；不出售/提供/公开个人信息，广告相关数据处理适用平台隐私政策。
  5. 四、你的选择与撤回同意：首次弹窗二选一；可随时在「设置 → 隐私与广告」点击「撤回广告同意（关闭广告）」立即隐藏入口并停止创建/加载/展示，可随时重新开启；不自行开展个性化广告/定向推送，平台个性化推荐关闭方式以 TapTap 平台为准；可在设备上清除本地数据。
  6. 五、未成年人保护：适龄提示「12+」，像素风奇幻动作战斗、不含血腥；不满 14 周岁请在监护人同意下使用；不主动收集儿童信息、不推个性化广告、不诱导观看、不设抽奖/现金/实物奖励；配合平台未成年人能力；监护人可联系删除。
  7. 六、政策更新与联系我们：版本 v1.0，更新/生效日期 2026-12-21；重大变更通过游戏内弹窗/公告等提前告知并必要时重新征得同意；不同意可撤回并停止广告服务、核心玩法不受影响；开发者/运营者：橘星工作室；联系渠道与处理时限（一般不超过 15 个工作日）。
- 商店版/无广告构建：隐藏同意弹窗、广告同意按钮、广告数据卡（现有 `.store-release` 规则保留）；隐私面板文案切换为「单机离线，无广告、无内购、不收集个人信息」，标题可改「隐私说明」（由法务/运营定）。

### 6.7 设置面板新增入口

- 在 `#panel-settings` 的 `.setting-list` 或底部操作区新增按钮 `#btn-settings-privacy`（幽灵按钮，「隐私与广告说明」，`min-height: 48px`），点击打开 `#panel-privacy`；返回时回到设置面板（或关闭面板，二选一，建议返回设置）。这样同意弹窗/隐私面板的指引「设置 → 隐私与广告」可达（标题页与暂停 → 设置均可进入）。
- 设置面板中「本地测试广告模拟」`#setting-ad-mode-wrap` 仅开发/Mock 构建可见，商店包隐藏（现有 `.store-release` 规则扩展）。

---

## 7. 状态机与界面状态总表

### 7.1 应用/输入状态（与现有 `App` 状态对应）

| 状态 | 触发 | `#app[data-mode]` | `#touch-controls` | 输入 | 广告入口 | 摇杆 |
|---|---|---|---|---|---|---|
| 标题 | 启动/回主菜单 | `title` | 隐藏 | `setEnabled(false)` 或仅键盘 | 无 | disabled/隐藏 |
| 首次同意 | 首次进入/无 consent | `title` + overlay `consent` | 隐藏 | 禁止 | 无（尚未同意） | 隐藏 |
| 教学/操作说明 | 首次开始/暂停帮助 | `paused` + overlay `tutorial` | 隐藏 | 禁止 | 无 | 隐藏 |
| 战斗中 | 关闭所有面板 | `playing` | 显示 | 摇杆+按钮+键盘 | 无（不弹广告） | idle↔active↔full↔returning |
| 暂停/面板 | 暂停/图鉴/设置/隐私/祭坛/碑文/解锁/胜利 | `paused` / `victory` 等 | 隐藏 | `releaseAll()` | 祭坛面板内祝祷可选 | 隐藏/释放 |
| 死亡·装填 | 死亡事件后 0–450ms | `dead` | 隐藏 | 禁止 | 广告按钮 disabled | 隐藏/释放 |
| 死亡·就绪 | ≥450ms | `dead` | 隐藏 | 禁止 | 按 §6.3 enabled/disabled+原因 | 隐藏 |
| 广告请求/播放 | 点击广告按钮 | `ad` / `dead` | 隐藏 | 禁止 | 面板隐藏 | 隐藏 |
| 广告失败/取消返回 | onClose(false)/onError/超时 | `dead` | 隐藏 | 禁止 | 回到 armed + 消息 + 20s 冷却 | 隐藏 |
| 竖屏门 | `orientation: portrait` 或 H>W | 任意（`#rotate-gate` 显示） | 隐藏 | 禁止摇杆 | — | disabled |

- `#app.dataset.input = 'touch' | 'keyboard'`（§5.6）独立于 `data-mode`，用于文案/键帽/教学分流。
- `syncChrome()` 继续负责 `touch-controls`、`interact-wrap` 的 `is-hidden`；`onDeath()`/`finishDeathResume()`/`requestRewarded()` 中保持 `releaseAll()`。
- 摇杆状态：`idle → active → full`（拖拉）→ `returning`（松手/cancel）→ `idle`；任意时刻 `blur/visibilitychange/releaseAll/setEnabled(false)` → 直接 `idle`（axis=0、无残留 transform/类）。
- 死亡广告状态机见 §6.4；祭坛祝祷：`ready → requesting → used | ready(失败)`；`unavailable` 由 §6.3 计算。

### 7.2 建议 DOM id / class / data-*（供研发与 QA 对齐）

| 选择器 | 类型 | 必选 | 说明 |
|---|---|---|---|
| `#touch-controls` | 容器 | 保留 | 保持 `is-hidden` 语义 |
| `#joystick-zone` | 容器（替换 `.move-pad`） | **新增** | 区；`data-state="idle|active|full|returning"`；`aria-label` 见 §3 |
| `#joystick-base` / `#joystick-knob` | 视觉层 | **新增** | `aria-hidden="true"`；knob 用 transform 移动 |
| `#skill-grid` / `.skill-cluster` | 战技组 | **新增** | `#skill-cluster` 外层可空；`aria-label="战技（六式）"` |
| `.skill-btn[data-action="skill"][data-skill="<id>"][data-skill-id="<id>"]` | 按钮×6 | 保留扩展 | 6 个固定顺序（§4.2）；`data-locked="true|false"`、`data-cd-state="ready|cooling"`、`aria-disabled`、`aria-label` 动态 |
| `.skill-btn .cd-ring` / `.skill-cd` / `.lock` | 内部 | 保留/新增 | 冷却环（可选 CSS 伪元素）、剩余秒数、未觉醒；**无 `.keycap`** |
| `#action-cluster` | 动作组 | **新增** | 4 个按钮可放同一容器（便于 `getBoundingClientRect` 与 aria） |
| `#btn-attack`（`.light-btn.attack-primary`，`data-action="light"` `data-primary="1"`） | 按钮 | 保留 data-action | 普攻主键；QA 可用 `[data-primary]` 或 `[data-action="light"]` |
| `#btn-dodge` / `#btn-guard` / `#btn-heavy` | 按钮 | 保留 data-action | `data-action="dodge|guard|heavy"` |
| `#btn-heal`（`data-action="heal"`）`#flask-count` | 按钮 | 保留 | 左下 `×N`；`aria-label` 含剩余瓶数 |
| `#interact-wrap` / `#btn-interact` / `#interact-label` / `#interact-sub` | 上下文按钮 | 保留 | **删除 `.keycap`**；`aria-label` 随 label 更新为「互动：{label}」 |
| `#app[data-input]` | 属性 | **新增** | `touch` / `keyboard`，驱动 `.key-grid` 与教学文案切换 |
| `#tutorial-lines` / `.key-grid` | 教学 | 扩展 | 触屏不渲染 `<kbd>`/键位；桌面保留 `.key-grid` |
| `#btn-settings-privacy` | 按钮 | **新增** | 设置面板 → 隐私面板入口 |
| `#screen-death[data-ad-state]` | 状态属性 | **新增** | `arming | armed | requesting`；`data-refire="true|false"` |
| `#btn-revive` | 按钮 | 保留 | `.btn-ad`；`.is-refire`；`data-reason`；`.ad-tag`（`aria-hidden`）；`aria-label` |
| `#btn-drop-protect` | 按钮 | 保留 | `.btn-ad-secondary`；`data-reason`；携带余火=0 时 `is-hidden` |
| `#btn-give-up` | 按钮 | 保留 | 始终可用（除广告请求中面板隐藏外） |
| `#death-refire-banner` | 横幅 | **新增** | 仅重燃态显示；`aria-live="polite"` |
| `#death-message` | 提示 | 保留 | `role="alert"` |
| `#btn-altar-blessing` / `#altar-blessing-desc` / `#blessing-reason` / `#blessing-chip` | 祭坛祝祷 | **新增** | `data-placement="altar_blessing"`、`data-state="ready|used|unavailable"`；chip 在 HUD meta 行 `is-hidden` 默认 |
| `#modal-consent` / `#btn-consent-yes` / `#btn-consent-no` / `#btn-consent-policy` / `#btn-consent-close` | 弹窗 | 保留 + 新增 | 文案与布局按 §6.6/法务 §4.1 更新；两按钮等权；关闭/返回视为未决定 |
| `#panel-privacy` / `#btn-privacy-toggle`（动态：同意并开启 / 撤回广告同意）/ `#btn-privacy-policy` / `#privacy-status` | 面板 | 保留 + 替换 | 单按钮动态文案（替换 v1 `#btn-privacy-enable/#btn-privacy-disable`）；触屏全宽、堆叠/字号按 §6.6 |
| `#btn-pause-privacy`（可选） | 按钮 | 可选 | 若不做设置入口，则放暂停菜单 |

> 兼容：旧 `.move-pad`、`.move-btn`、`[data-action="left"]`、`[data-action="right"]` 从 `#touch-controls` 移除；`InputManager` 仍保留 `down.left/right` 与 `axis()` 语义。QA 现有 `perf-mobile.js`/`layout-audit.js` 中引用 `.move-pad`/`.move-btn`/`#touch-controls [data-action="left"]` 的断言需同步改为 `#joystick-zone`、`#joystick-base`、`[data-action="light"]` 等新选择器（见 §9 交接）。

---

## 8. 可访问性与语义

- 所有可点元素保持原生 `<button type="button">`；`aria-label` 明确包含动作与状态（冷却秒数、未觉醒、剩余药瓶、互动目标）。
- 锁定战技：`aria-disabled="true"`（不设置原生 `disabled`，否则无法点击弹出「未觉醒/解锁条件」提示；视觉与点击反馈按 §5.3）。冷却中：同样 `aria-disabled="true"` + `aria-label` 带剩余秒数；不阻断点击（点击给出飘字原因）。
- 格挡按住态：`aria-pressed="true"` while held；闪避/普攻等瞬时键不设 `aria-pressed`。
- 覆盖层：死亡/暂停/图鉴/设置/隐私/祭坛/碑文/教学/胜利/同意/确认均已有 `role="dialog"/"alertdialog"` 与 `aria-modal="true"`；开启时背景控件不可聚焦（至少 `#touch-controls` 隐藏、`syncChrome` 已有）；`#death-title` 为对话框标题。关闭后焦点回到触发按钮或游戏画布。
- 键盘：桌面保留全部操作；弹窗内 `Esc` 关闭非死亡面板；`Tab` 焦点环 `:focus-visible` 2px 青色保留；死亡面板 `Esc` 不关闭。
- 动效：`prefers-reduced-motion: reduce` 下摇杆回中/按钮缩放/冷却旋转/呼吸变为瞬时或静态；飘字与抖动不依赖动画传达关键信息（同时有文字）。
- 颜色对比：正文文字与深底对比 ≥ 4.5:1；锁态/禁用态不只靠颜色区分（同时有「未觉醒」文字、AD 标、禁用原因文字）。
- 震动（可选）：受击 haptic 保留；摇杆/按钮默认不震动（避免连续震动）；尊重 `#setting-haptics`。
- 屏幕阅读器：toast 用 `aria-live="polite"`；死亡提示 `role="alert"`；重燃横幅 `aria-live="polite"`。游戏主战斗不保证全读屏可玩，但操作说明与广告选择必须可读可操作。

---

## 9. 可自动化验证点（QA / E2E / 单测）

> 建议新增 `tests/e2e/mobile-controls.js`（或并入 `perf-mobile.js`）与 `tests/unit/input-joystick.test.js`；以下每条均可编程断言。坐标允许 ±1px 误差。

### 9.1 布局与触控目标（三分辨率：844×390、667×375、1280×720）

1. `#touch-controls` 可见时，所有 `#touch-controls button` 与 `#joystick-base` 的 `getBoundingClientRect()`：`left ≥ safe-l`，`right ≤ W − safe-r`，`top ≥ 0`，`bottom ≤ H − safe-b`；无越界。
2. 两两重叠面积 = 0：`[joystick-base, btn-attack, btn-dodge, btn-guard, btn-heavy, btn-heal, 6×skill-btn]`（不含上下文 `#btn-interact`，其单独校验不与任何常驻控件重叠）；`overlapArea(a,b) === 0`。
3. 目标尺寸：所有 `.ctrl-btn` 宽高 ≥44（手机实为 48/72；桌面 56/84）；`#btn-attack` 宽 ≥ `1.4 ×` 战技按钮宽（72 ≥ 67.2；84 ≥ 78.4）；`#joystick-base` 112/128；`#btn-interact` 高 ≥48；死亡/同意/隐私主按钮高 ≥48（手机矮屏 ≥44）。
4. 布局分区顺序：`joystick-zone.right ≤ min(skill-grid.left, interact.left) − 15`；`joystick-base` 在摇杆区内；`skill-grid` 与 `btn-heal`、`btn-dodge` 无重叠；战技栏 6 键行/列对齐（行 1 三键 `top` 相同、行 2 三键 `top` 相同，列 1/2/3 的 `left` 各自相同，误差 ≤1px），顺序与 `[ember_slash, flame_whirl, fire_lance, shadow_raid, skyfall, finale]` 一致。
5. 核心视野：`getBoundingClientRect(#btn-attack)` 与 `getBoundingClientRect(#joystick-base)` 与中央 55% 矩形（`x 22.5%–77.5% × y 22.5%–77.5%`）交集面积 = 0；只有战技上排允许擦入（844 ≤46px 高、667 ≤28px 高、1280 = 0），且无任何 `.ctrl-btn` 宽高超过 `--ctl-atk`。
6. 摇杆区不覆盖 HUD：`joystick-zone.top ≥ hud.bottom`（`hud.bottom` ≤ `safe-t+64`）；HUD 右上 3 图标命中区 44×44 且不遮挡 Boss 血条（`#boss-bar` 在 Boss 战可见时与 `.hud-right` 不重叠）。
7. 安全区模拟：用 CDP `Emulation.setSafeAreaInsetsOverride`（或给 `#app` 临时注入 `--safe-*` 覆盖）测试 `safe-l/r=44, safe-b=21` 时 844×390 的 AABB 与 §4.2 表一致（表中已是含安全区值；当覆盖为 0 时左侧 x −44、右侧 x +44、底部 y +21）。
8. 横竖屏：`667×375` 旋转为 `375×667` 时 `#rotate-gate` 可见、`#touch-controls` 隐藏/不可点；转回后恢复。
9. 1280×720 与 844×390 的 HUD/操作区不重叠（可复用现有 `layout-audit` 思路）。

### 9.2 摇杆交互与多点触控

10. 拖动右：在 `#joystick-zone` 内（如原位中心）`touchStart` → 向右 `touchMove` +40px（手机 R=40）→ `AshenVow.input.axis() === 1`（±0.02）、`player.state === 'run'`、`facing === 1`、`#joystick-knob` 的 transform 平移 ≈40px、`#joystick-zone.dataset.state === 'full'`、`#joystick-base` 位于触点（浮动）且右沿 ≤ 区右沿。
11. 死区：向右移动 5px（<6px）→ `axis() === 0`、`player.state !== 'run'`；移动 20px → `axis() ∈ (0.55, 1)`（20px → t=(20−6)/34=0.412 → mag≈0.735）；继续到 40px → `axis() === 1`。
12. 拖动左：-30px → `axis() < 0`、`facing === -1`、`down.left === true`、`down.right === false`。
13. 松手回中：`touchEnd` → `axis() === 0`、`down.left/right === false`、无 `.is-down`、`#joystick-zone.dataset.state === 'returning'` 后 120ms 变 `idle`、knob/base transform 复位。
14. 浮动触发：在区内非原位（如 x=150,y=200）按下 → 底座中心 ≈ 触点（或钳制后的合法位置），拖动 +40 → axis=1；松手底座回原位（中心回到常驻值）。
15. 多点触控：finger1 拖摇杆向右保持 + finger2 点 `#btn-attack` → 同帧 `axis()≈1` 且 `player` 触发 light 攻击、`down.light` 在 finger2 抬起后为 false、摇杆 axis 仍≈1；finger1 抬起后 axis=0 且普攻状态不受影响；反向再做一次（普攻按住 + 摇杆拖动）。
16. 异常释放：拖动中触发 `pointercancel`（CDP `Input.dispatchTouchEvent type:'touchCancel'`）→ `axis()===0`、无 `.is-active`、knob 回中；`window.dispatchEvent(new Event('blur'))` → 同上且所有 `.is-down/.is-held` 清除；`document.hidden=true` + `visibilitychange` → 同上。
17. 隐藏/暂停释放：打开暂停/教学/死亡面板 → `#touch-controls` 隐藏且 `axis()===0`；关闭后摇杆可重新拖动。
18. 与按钮不抢占：在摇杆区最右缘按下 → 不会触发战技/饮药/交互；在 `#btn-attack` 中心按下并稍微拖入摇杆区 → 仍是普攻按下，不激活摇杆（pointer capture 归属按钮）。
19. `releaseAll()` 单测（Node/无 DOM 可 stub）：清空 `down/pressed/pointerActions`、`axis()===0`、joystick active=false。

### 9.3 触屏无键帽、文案分流、按钮区分

20. `#touch-controls querySelectorAll('.keycap').length === 0` 且 `#interact-wrap querySelectorAll('.keycap').length === 0`；`#touch-controls.innerText` 不匹配 `/\b(W|A|D|Q|E|R|F|J|K|L|H)\b|空格/`（技能名/短名不含这些拉丁字母）。
21. `#app.dataset.input==='touch'`（CDP 模拟触摸/`hasTouch`）时：`#panel-tutorial` 内 `.key-grid` 不可见（`display:none` 或不存在），`#tutorial-lines` 文案包含「摇杆」「普攻」「战技」「互动」且不包含 `A / D`、`Q / E / R / F`、`空格`、`Esc`；`#btn-tutorial-close` 文案「踏入余烬」。
22. `#app.dataset.input==='keyboard'` 时：`.key-grid` 可见且包含 `A/D`、`J/K`、`空格`、`L`、`H`、`W`、`Esc` 以及新技能键 `1`/`2`（以最终键位为准）；教学列表为键盘说法。
23. 桌面可继续用键盘完成移动/普攻/重击/闪避/格挡/技能/饮药/交互/暂停（现有 `playthrough` 键盘流回归）。
24. 普攻 vs 战技：`#btn-attack` 计算样式宽度 ≥1.4×`.skill-btn`、背景为暖金渐变（或断言 `.attack-primary` 类与 `data-primary="1"`）、文本含「普攻」、无 `.skill-cd`；6 个 `.skill-btn` 各自带 `data-skill-id`、短名、技能色边框（或断言 data 属性顺序与色相表）；`#btn-attack` 尺寸/颜色与 `.skill-btn` 不同。
25. 战技状态：未觉醒（如 `finale`）→ `.is-locked` + `aria-disabled="true"` + 文案「未觉醒」；点击不减少精力/不进入攻击态，出现飘字「技能尚未觉醒」/条件提示；已觉醒 `ember_slash` 点击后进入技能态、冷却 >0 时 `.is-cooling`、`.skill-cd` 显示 `Math.ceil(cd)`、`aria-label` 含「冷却」和秒数；冷却中点击不扣精力不施放；精力不足时点击出现「精力不足」且 `.is-nopower` 在 ~220ms 后移除（不常驻抖动）。
26. 按下反馈：对普攻 `touchStart` 时 `.is-down` 存在且 `transform` 为缩放/位移；`touchEnd` 后移除；格挡按住期间 `.is-held`、`aria-pressed="true"`，抬起后清除且 `down.guard===false`。
27. 饮药空瓶：flasks=0 时 `.heal-btn.is-empty`，点击飘字「余火露已用尽」，不扣任何资源；`#flask-count` 文本 `×0`。
28. 解锁弹窗：触屏 `#unlock-continue-sub` 不含「键」「Esc」；桌面含「已装备至 {key} 键」。

### 9.4 死亡结算、广告与祝祷（fake `window.tap`）

29. 死亡瞬间（t<450ms）：`#screen-death[data-ad-state="arming"]`；`#btn-revive.disabled === true`；`document.activeElement.id` 不是 `btn-revive`/`btn-drop-protect`/`btn-give-up`；`#btn-give-up.disabled === false`；立即点击 `#btn-revive` 不产生 `ad_request` 事件。
30. 450ms 后（已同意、有 fake `window.tap`、启动会话已满 60s、非商店版）：`data-ad-state="armed"`、`#btn-revive.disabled === false`、`#btn-revive` 文本含「观看激励视频」且不含「10 秒/秒看/免费复活/一键复活」，含 `.ad-tag` 文本 `AD`；`aria-label` 含「激励视频」。
31. 第 3 次倒下（`deathsThisJourney=3`）：`#screen-death[data-refire="true"]`、`#death-refire-banner` 可见且含「余火不灭」、`#btn-revive.is-refire`、按钮文本含「余火重燃（原地复活）」、副文案含「满血」「3 秒」「清除」；点击观看（fake `isEnded=true`）后玩家 `hp=maxHp`、精力满、无敌 =3.0s、敌方弹幕/落火/红圈全清、Boss 血量/阶段保持不变、AI 停 2.0s、`parryPressure=0`、药瓶未补、余火堆回滚；第 1–2 次为「原地复活」文案，恢复 `ceil(maxHp*0.6)`、满精力、2.0s 无敌；第 4/5 次仍为重燃档，第 6 次被 `run_limit` 拦截；Boss 战常规 2 次后若有重燃额外机会可再用 1 次（总 ≤3）。
32. 次数/冷却：每局复活达到 5 次后 `#btn-revive.disabled === true` 且 `data-reason="run_limit"`、文案含「本次旅程的复活次数已用尽，可回祭坛继续。」；Boss 上限 `data-reason="boss_limit"` 文案「本场 Boss 战的复活次数已用尽，可回祭坛继续。」；请求发出后 `now+19999ms` 内再死亡显示 `data-reason="cooldown"` 且文案 `广告冷却中，还剩 MM:SS`，`now+20000ms` 放行；**失败/取消也写 `lastRequestAt` 进入 20s 冷却**但不扣次数、不扣资源、不改变尸体/药瓶，返回 `armed` 并显示「广告未完成，可回祭坛继续。」。
33. `isEnded=false` / `onError` / 无填充 / 8000ms 加载超时 / 120s 关闭兜底：不复活、不发奖、不扣次数/资源；回到死亡面板且可点 `#btn-give-up`；`isEnded!==true` 显示 `notCompleted`「广告未完成，可回祭坛继续。」，`onError/无填充/超时` 显示 `unavailable`「广告当前不可用，可正常回祭坛继续。」；不自动重试刷请求；冷却 20s 后可重试。
34. 拒绝同意 / 未同意 / 撤回后：按 §6.3 广告按钮**隐藏**（0 入口渲染、不请求）；`#btn-give-up` 可用并回到祭坛；不初始化广告服务、不产生 `ad_request`；重新同意并过 60s 后可再次显示。
35. 无 `window.tap`：广告按钮**隐藏**（0 创建/请求；若实现保留禁用态则用 `noHost` 文案「当前环境未提供激励视频，可正常游玩。」）；`#btn-give-up` 可用；完整流程仍可通关（无广告通关模拟脚本回归）。
36. 免费路径：死亡面板任意时刻点击 `#btn-give-up` → 回最近祭坛、满状态、余火留在倒下处、不扣档；祝祷增益消失但 `checkpointBlessingUsed` 保留到下次休息；`#screen-death` 隐藏、控制区恢复。
37. 启动 60s 双门控（`sessionUptime=59999ms` 或 `firstLaunchAt` 未满 60s）：死亡面板不渲染广告按钮/奖励说明（`#btn-revive/#btn-drop-protect` 隐藏、`#btn-give-up` 可见），祭坛不渲染 `#btn-altar-blessing`，无倒计时；**两项均满 60000ms**（mock 时钟）后按资格出现/可点；新游戏/新周目不重置 `firstLaunchAt`；刷新页面会话重计 60s 但 `firstLaunchAt` 门控继续生效。
38. 祭坛祝祷：`#panel-bonfire` 内 `#btn-altar-blessing` 位于 `#btn-rest` 与 `#btn-quench` 之间，含 `.ad-tag` 与「观看激励视频 · 焚香祝祷」文案；面板打开前 450ms 内按钮禁用且不自动聚焦；450ms 后可点；点击 fake 广告 `isEnded=true` 后：祝祷生效（伤害 +15%、受伤 ×0.9）、按钮禁用 + `blessingUsed` 文案「本祭坛周期已使用祝祷，休息后可再次祈愿。」、`#blessing-chip` 可见、toast 出现；广告复活后祝祷保留；放弃回祭坛后增益消失但按钮仍禁用至下次休息；祭坛休息后重置为可点且临时祝福清除；失败/取消不生效、不扣次数、进入 20s 冷却；`#btn-rest`/`#btn-quench` 始终可用；不随机/不叠加/不影响解锁。
39. 广告播放期间：游戏暂停、`#touch-controls` 与 `#interact-wrap` 隐藏、`#screen-death` 隐藏；关闭后恢复/结算；无自动播放（不点击任何按钮时 `ad_request` 计数为 0）。
40. 重燃/复活 VFX 与 toast 文案按 §6.2；胜利、回祭坛等既有流程回归通过。

### 9.5 同意弹窗与隐私面板

41. 首次进入 `#modal-consent` 可见：两按钮等宽等高（高度差 ≤1px，宽差 ≤1px）、均 ≥48px 高、**视觉层级等权**（不存在只有「同意」是金色主按钮/发光而「仅游玩」被降级）；`document.activeElement` 不是 `#btn-consent-yes`/`#btn-consent-no`；无自动触发广告；667×375 与 844×390 下两个按钮在视口内可点（无需滚动，操作栏 sticky）；「查看《隐私政策》全文」可面板内滚动后点击展开/收起（矮屏位于折叠线下属已记录 P2-5，非阻塞）；正文 `font-size ≥12.5px`（目标 13px）；文案含法务 §4.1 四段与底部提示。
42. 选「仅游玩」→ 写 `ashen_vow_consent_v1='declined'`、toast「已选择不启用广告：广告入口已隐藏，核心玩法不受影响；可随时在「隐私与广告」中重新选择。」；之后死亡/祭坛无广告入口、0 请求/0 创建、不初始化广告服务；隐私面板状态「未同意」、按钮显示「同意并开启激励视频」；可完整游玩（既有 no-consent 回归）。
43. 选「同意并开启激励视频」→ 写 `granted`、允许后续按门控展示；设置面板可点 `#btn-settings-privacy` 打开隐私面板（或暂停菜单入口）；`#panel-privacy` 在 667×375 单列可滚动、正文 ≥12.5px、顶部无需滚动可见状态+主按钮、主按钮全宽且 ≥48px 高、`#btn-privacy-policy` 可展开/查看《隐私政策》全文、关闭 X 命中 ≥44×44；主按钮变「撤回广告同意（关闭广告）」，点击后立即写 `declined`、隐藏全部广告入口、释放广告实例、状态变「未同意」且不要求重启，可再次点击重新开启。
44. 同意/隐私文案严格包含法务 §4.1/§4.2 必要披露点：本地数据/无账号、TapTap 平台激励视频、仅同意且主动点击、不自动播放/不默认聚焦、完整观看后发奖、时长以平台为准、不出售永久/不解锁、拒绝与无宿主可完整通关、首启 60s 无入口、未成年人保护 12+、设置 → 隐私与广告可撤回；且不出现「本地测试广告占位」「未接入真实 SDK」「没有任何网络上传」「10 秒」「免费领取」。

### 9.6 性能/回归

45. 844×390（dpr2）与 1280×720：操作区渲染不增加明显掉帧（沿用现有 `perf-mobile.js` 帧率口径，不劣化）；摇杆 `pointermove` 只更新 transform 与 axis，不触发布局读写循环（不在 move 中读 `getBoundingClientRect` 全量；缓存原点/半径，仅 `resize` 时重算）。
46. 现有 183 单测与 E2E 中受影响项：`.move-pad`/`.move-btn`/`[data-action=left/right]` 断言改为摇杆；4 技能→6 技能；v1 广告数值/文案（50%、1.5s、1/2 次、180s）改为 v1.1；商店版无广告入口回归保持。

---

## 10. 实现注意点与风险

| # | 注意点 | 建议 |
|---|---|---|
| 1 | **坐标不是写死像素** | 按 §4.3 用 `--ctl-*` 变量 + `env(safe-area-*)` 锚定；数值表用于验收；横屏刘海机与无刘海机都能正确避让。 |
| 2 | **摇杆区右沿依赖战技栏左沿** | 用 CSS `calc`/`min()` 或 `resize` 时 JS 写入变量；不要在 `pointermove` 里反复测量 DOM，缓存 origin/半径/钳制范围，`resize`/`orientationchange` 时重算。 |
| 3 | **`releaseAll()` 要清 DOM 类** | 现有实现只清状态对象，失焦/暂停后按钮可能残留 `.is-down`；记录绑定元素并统一移除 `.is-down/.is-held`，摇杆同步复位。 |
| 4 | **`axis()` 改成连续量** | 检查 `player.js` 所有 `axis !== 0` / `axis > 0` 用法（移动速度、朝向、技能方向）均兼容小数；`down.left/right` 镜像避免旧测试/逻辑失效。桌面键盘仍返回 ±1/0。 |
| 5 | **技能从 4 扩到 6** | DOM、`skillButtons` 查询、`config.skills`、`input.js` 键位从 `config.skills[id].key` 推导（PRD 定稿 `Q/1/2/E/R/F`，把 `Digit1/Digit2` 加入 `preventDefault`）、`codex`、解锁弹窗、`config.tutorial` 全链路同步；`#skill-grid` 顺序固定为 `skillOrder`。 |
| 6 | **`is-nopower` 常驻抖动** | 改为按压时瞬时类（~220ms）+ 静默低精力视觉；否则玩家精力低时所有技能一直在抖，与「爽快」定位冲突。 |
| 7 | **广告文案/数值不要写死** | 次数/冷却/回复比例/无敌时长读 `config.ads`（`revive={hpRatio:.6,invulnMs:2000,bossIdleMs:1500}`、`rekindle={afterDeaths:3,hpRatio:1,invulnMs:3000,bossIdleMs:2000,perBossExtra:1}`、`cooldownMs:20000`、`firstLaunchDelayMs:60000`、`loadTimeoutMs:8000`、`closeSafetyMs:120000`、`armDelayMs:450`、`limits={perRun:5,perBoss:2,perCheckpoint:0,perRunDropProtect:2,perCycleBlessing:1}`、`altarBlessing={damageMul:0.15,damageTakenMul:0.9}`）与 PRD 常量；`revive-desc` v1 曾写死「50% … 1.5 秒」，终稿已改为配置驱动（60%+2.0s / 重燃 3.0s）；重燃与常态两套文案由 `deathsThisJourney >= 3` 切换；失败原因一律取 `config.ads.labels`。 |
| 8 | **重燃、冷却与次数顺序** | 按 PRD §5.3 权威顺序：consent → 宿主 → 启动 60s → Boss 重燃额外机会 → `runRevives<5` → Boss 上限（常规 2 次 + 重燃额外 1 次）→ 冷却 20s。重燃仍受 20s 冷却约束（不能绕过「已发出请求」的冷却）；冷却中显示 `cooldown` 剩余时间（MM:SS），不吞次数、不静默禁用；第 3 次倒下即使处于 Boss 常规 2 次用尽后，也必须有重燃额外机会可走（除非全局冷却/每局 5 次上限）。 |
| 9 | **未同意/无宿主时入口隐藏** | 法务 §1.4/§4.1：未同意/拒绝/撤回 → 0 创建/0 加载/0 展示/0 入口渲染；无宿主 → 不展示入口、不请求、不提示虚假奖励；商店版同样隐藏。仅「已同意、有宿主但服务不可用/无填充」才显示禁用 + `unavailable` 原因；PRD 允许的无宿主禁用态若采用必须用 `noHost` 文案且不请求。 |
| 10 | **60s 门控与会话口径（终稿：双条件最严合并）** | `firstLaunchDelayMs=60000` 必须**同时**满足：① 会话门控——从本次应用启动/首页可交互时刻 `sessionStartedAt`（`ui.startedAt`）起满 60s（与 AdPolicy 同一可注入 `now` 时钟）；② 持久化门控——`save.ads.firstLaunchAt` 距当前 ≥60s（缺失时 App 首次启动写入 now，升级后首次启动同样适用）。任一未满 60s 即隐藏全部广告入口与奖励说明、不显示倒计时（`first_launch_gate`）；新游戏/新周目不重置 `firstLaunchAt`；刷新页面会话重计 60s 但持久化项继续生效；测试用注入时钟，正式包不得提供缩短 60s 的测试开关。 |
| 11 | **同意弹窗矮屏** | 667×375 上正文+列表+按钮可能超一屏；操作栏 `sticky` 吸底，保证两个选择始终可见；不要用 `max-height` 裁掉按钮。 |
| 12 | **触屏/桌面检测** | 不能只看宽度；用 `(pointer: coarse)` + `maxTouchPoints` + 首次输入类型；`#app[data-input]` 可在会话中切换（接键盘切到桌面文案），首次教学打开时按当时输入类型渲染。 |
| 13 | **设置入口可达性** | 同意弹窗/隐私文案承诺「设置 → 隐私与广告」，必须补 `#btn-settings-privacy`，否则文案与功能不一致（亦是合规问题）。 |
| 14 | **真实广告无法本机验证** | 本机无 TapTap 宿主/真实广告填充；开发用 fake `window.tap` 与 Mock（仅开发版）；真实 `tap` 缺省/异常/`loadTimeoutMs=8000` 超时/`closeSafetyMs=120000` 兜底全部降级为可回祭坛；UI 层按 `notCompleted`/`unavailable`/`noHost` 等 `labels` 提示，不暴露技术错误码；`provider==='auto'` 无宿主不得回退 Mock。 |
| 15 | **测试同步** | 现有 `tests/e2e/perf-mobile.js`、`layout-audit.js`、`ad-flows.js`、`store-smoke.js`、`tests/unit/*` 大量引用旧选择器与 v1 数值/文案；研发改完后 QA 需按 §9 更新并回归；商店包构建需剔除 Mock 后门与测试开关。 |
| 16 | **与 PRD/法务/美术的接口（r2 已对齐终稿）** | 本文字段已对齐 `01-prd.md`（r2 `3e1adbb`）与 `04-compliance-ads.md`（r2）：常规复活 `60%` 血 + `2.0s` 无敌；重燃 `deathsThisJourney>=3` 满血 + 满精力 + `3.0s` 无敌 + 清屏（弹幕/落火/红圈）；复活每局 ≤5、Boss 常规 ≤2 + 重燃额外 ≤1（总 ≤3）、守护 ≤2、祝祷每周期 ≤1、冷却 `20s`（成功/失败/取消/超时都写 `lastRequestAt`，失败不扣次数/资源）、启动 `60s` 双门控（会话 + 持久化 `firstLaunchAt`）、加载超时 `8000ms`/关闭兜底 `120s`、祝祷 伤害 `+15%`/受伤 `×0.9`；`hurtInvuln=0.60s` 受击无敌已在 `f0f87fc` 生效；技能色相/图标字对齐 `03-art-vfx.md` 与 PRD §2.1；若后续终稿再改，只改 `config`/常量/文案，不改本布局。 |
| 17 | **性能** | 摇杆 move 用 transform；冷却环更新复用现有 HUD tick（节流），避免每帧写多个 DOM；`backdrop-filter` 在大面积控件上注意 844×390 dpr2 帧率（现有基线 ≥55–60fps）。 |

---

## 11. 验收清单（可逐项勾选）

- [ ] 三种分辨率（844×390、667×375、1280×720）均按 §4.2 给出尺寸/中心/间距，并有 AABB 零重叠与核心视野论证（§4.4），与实现一致（±1px）。
- [ ] 左侧虚拟摇杆：触控区、底座 112/128、摇杆头 48/56、最大行程 40/46、死区 15%、轴映射与回中、混合浮动触发、多点触控、pointer capture/cancel/blur/visibility 归零、四态视觉（idle/active/full/disabled）+ returning、不挡 HUD/按钮/交互键全部覆盖并给出 DOM/JS 接口。
- [ ] 右侧键位：普攻主键 ≥1.4×（72/84 暖金剑斩+「普攻」）、闪避/格挡/重击弧线、6 战技 2×3（48/56）、饮药独立列、交互胶囊、触控目标 ≥44–48、安全区公式、横竖屏提示沿用。
- [ ] 普攻 vs 技能区分：形态/色相/分组标题「战技/生存」/冷却环+秒数/未觉醒锁态/精力不足瞬时抖动/按下反馈；触屏按钮零键帽；教学/帮助/解锁文案触屏/桌面分流，键位只保留在桌面操作说明。
- [ ] 死亡结算与广告流：AD 标、奖励文案（含第 3 次及以后「余火重燃」满血+满精力+3 秒无敌+清弹幕/落火/红圈、Boss 保留血量阶段）、450ms 防误触、入口显示/隐藏矩阵（未同意/撤回/无宿主/60s 内隐藏，服务不可用禁用+原因）、免费回祭坛路径、无自动播放/无默认聚焦、失败/取消不扣次数资源且写 20s 冷却、每局 5 次/Boss 常规 2+重燃 1/守护 2/冷却 20s 与 `config.ads.labels` 文案一致；祭坛「焚香祝祷」入口、450ms 防误触、状态与成功/失败/重置（伤害 +15%、受伤 -10%）；同意弹窗（等权两按钮+政策全文链接+可关闭为未决定+拒绝 toast）与隐私面板（单按钮动态文案+政策全文+撤回立即隐藏并释放实例）触屏易读、可点、入口可达（`#btn-settings-privacy`）。
- [ ] 状态机/可访问性/DOM id/data-* 表完整；§9 可自动化验证点覆盖布局无重叠、目标尺寸、无键帽、摇杆拖动/死区/回中/多点/异常释放、战技状态、死亡/广告/祝祷、同意/隐私。
- [ ] 仅新增 `docs/v1.1/02-ued-mobile-controls.md` 并 commit（`UED:` 前缀）+ push 核实；未改代码/测试/其他项目/商店归档。

---

## 12. r2 修订对照（2026-12-21，数值/口径同步，不改布局）

> 依据：lead 最终裁定 C1–C14、`01-prd.md` r2（`3e1adbb`）、`04-compliance-ads.md` r2（`52cd6b1`）、`src/config.js`/`06-implementation.md` §8–§9、`07-qa-report.md`。布局坐标、摇杆/键位尺寸、触控目标与交互原则**无改动**。

| 项 | v1 / Wave1 旧占位 | r2 终稿（实现/PRD/法务一致） |
|---|---|---|
| 常规复活（第 1–2 次倒下） | 50% 血、1.5s 无敌 | `ceil(maxHp×60%)` 生命 + 满精力 + **2.0s 无敌** + 清弹幕/落火 + Boss 保留血量/阶段（AI 停 1.5s）+ 冷却清零 + 余火堆回滚 + 不补药瓶 |
| 余火重燃（本局第 3 次及以后倒下） | 2.5s 占位 | 满血 + 满精力 + **3.0s 无敌** + 清屏（弹幕/落火/红圈）+ Boss 保留血量/阶段（AI 停 2.0s、清 `parryPressure`）+ 清屏火环演出；第 4、5 次仍为重燃档 |
| 请求冷却 | 15–30s / 180s 旧值 | **20s**（`cooldownMs=20000`，三入口共用 `lastRequestAt`；成功/失败/取消/超时都写时间戳，失败不扣次数/资源） |
| 加载超时 / 关闭兜底 | 3s/8s 混用占位 | `loadTimeoutMs=8000`；展示后无关闭回调兜底 `closeSafetyMs=120000` |
| 复活频控 | 每周期 1 / 每局 2 旧值 | 每局（每轮旅程）**≤5**；Boss 战常规 **≤2** + 重燃额外 **≤1**（每场总 **≤3**，均计入每局 5 次）；不设每周期复活上限（`perCheckpoint:0`） |
| 守护余火 | 180s 冷却占位 | 每局 **≤2**（仅携带余火 >0 显示，不占 `revive` 次数，共用 20s 冷却） |
| 祭坛焚香祝祷 | 伤害 +15% 单一占位 | 每祭坛周期 **≤1**；**伤害 +15% 且受到伤害 ×0.9（-10%）**；持续至下次祭坛休息或放弃回祭坛；广告复活保留，放弃后增益消失但本周期已用标记保留到下次休息 |
| 首启 60s 门控 | 「首次启动 60s」/会话二选一占位 | **会话启动 60s + 持久化 `ads.firstLaunchAt` 60s 双条件最严合并**；任一未满即隐藏全部入口与奖励说明、无倒计时；刷新会话重计但 `firstLaunchAt` 继续生效；新游戏/新周目不重置 |
| Boss 战重燃机会 | 未定义 | 常规 2 次用尽后，若 `deathsThisJourney>=3` 且 `bossRekindleUsed<1` 可再用 1 次重燃（仍占 `runRevives`、仍受 20s 冷却） |
| 受击无敌（非广告战斗） | PRD 目标 0.60s | `hurtInvuln=0.60s` 已在 `f0f87fc` 修复 BUG-V11-01 生效（按游戏时间计，hitstop 冻结期间不扣减；格挡削血/弹反/闪避不设置该无敌） |
| 重燃按钮/标语文案 | 2.5s 占位 | 主文案「观看激励视频 · 余火重燃（原地复活）」；副文案「完整观看后原地复活，回满生命与精力，获得 3 秒无敌，清除敌方弹幕、落火与红圈判定；本场 Boss 保留当前血量与阶段；不补余火露。广告时长以平台为准。」；横幅「第 N 次倒下 · 余火不灭」+「满血 · 满精力 · 3 秒无敌 · 清除弹幕/落火/红圈」 |
| 广告 `labels` | 旧 180s/自定义文案 | `notCompleted`「广告未完成，可回祭坛继续。」；`unavailable`「广告当前不可用，可正常回祭坛继续。」；`noConsent`「未开启广告，可正常回祭坛继续。」；`noHost`「当前环境未提供激励视频，可正常游玩。」；`cooldown`「广告冷却中，还剩 {time}」；`runLimit`「本次旅程的复活次数已用尽，可回祭坛继续。」；`bossLimit`「本场 Boss 战的复活次数已用尽，可回祭坛继续。」；`dropLimit`「本次旅程的守护余火次数已用尽。」；`blessingUsed`「本祭坛周期已使用祝祷，休息后可再次祈愿。」；`declinedNote`「已选择不启用广告：广告入口已隐藏，核心玩法不受影响；可随时在「隐私与广告」中重新选择。」 |

> 文档同步说明（供 QA 关闭 BUG-V11-06）：本文件 r2 与 `04-compliance-ads.md` r2 均已同步 3.0s/20s/8000ms 等终稿值；§1.2 中「v1 旧口径」行仅作历史对照保留；如后续实现/PRD 再变，仅更新数值表与文案，不改本文件 §3–§5 布局规范。
