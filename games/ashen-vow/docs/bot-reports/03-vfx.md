# 表现/特效 Bot 报告（03-vfx）

## 0. 任务卡（任务书原文）

- **输入**：本任务书；主控已确定世界渲染约定：世界以低分辨率像素画布渲染（基准 480×270，宽度随横屏比例在 480–600 间变化），再最近邻放大到屏幕；所有特效坐标使用低分辨率世界坐标（1 单位 = 1 像素），由调用方先做好相机变换。
- **输出**：2 个源码文件 + 1 个单元测试文件 + 1 份报告。
- **修改文件范围（仅这 4 个文件）**：
  1. `games/ashen-vow/src/render/pixel-font.js`
  2. `games/ashen-vow/src/game/fx.js`
  3. `games/ashen-vow/tests/unit/fx.test.js`
  4. `games/ashen-vow/docs/bot-reports/03-vfx.md`
- **接口依赖**：不依赖主控未完成的 config/analytics；可独立运行。浏览器 classic script + Node 24 `require` 均可用，统一挂 `globalThis.AV`。
- **验收标准**：`node --check` 两个源文件通过；`node --test games/ashen-vow/tests/unit/fx.test.js` 全绿；纯逻辑（生成、更新、过期、上限、文本测量）可测；渲染函数在假 ctx 下不抛错；不得虚报在浏览器中的视觉效果（视觉效果由主控集成后截图验收）。

交付状态：上述 4 个文件均已产出；未改动其他 Bot 或主控文件；未安装 npm 依赖；未引用外部图片/网络资源。

---

## 1. 实际产出 API 清单

两个模块都是经典脚本 IIFE，统一挂 `globalThis.AV`。浏览器按 `<script>` 顺序加载（`pixel-font.js` 先、`fx.js` 后即可）；Node 里 `require('../../src/render/pixel-font.js')`、`require('../../src/game/fx.js')` 后从 `globalThis.AV` 取用。两者互不强制依赖：`fx.js` 仅在飘字渲染时读取 `AV.PixelFont`，不存在则安全跳过。

### 1.1 `AV.PixelFont`（`src/render/pixel-font.js`）

| 成员 | 说明 |
|---|---|
| `GLYPHS` | 字符 → 7 行 × 5 列定义（`string[7]`，每行 5 个字符，`#` 亮 / `.` 空）。覆盖 `0-9`、`A-Z`、小写别名 `a-z`（与对应大写共享同一份定义）、空格，以及 `+ - ! ? . , : ; / % # * ( ) < > = [ ]`；另附 `' " _` 三个额外符号。共 85 个键（56 个必需字符 + 26 小写别名 + 3 额外符号）。 |
| `GLYPH_W` / `GLYPH_H` / `CHAR_SPACING` | `5` / `7` / `1` |
| `measure(text, scale = 1, letterSpacing = 1)` | 渲染宽度（像素）：`n*5*scale + (n-1)*letterSpacing*scale`；空串 / `null` / `undefined` 为 `0`；小写、空格、未知字符一律按 `5*scale` 宽（未知字符渲染时按 `?` 字形兜底）。第三参可选，默认 1，与任务书公式一致。 |
| `draw(ctx, text, x, y, opts = {})` | 见下。返回渲染宽度（`0` 表示空文本安全返回），方便调用方布局。 |
| `drawWidth` | `measure` 的别名（可选辅助）。 |
| `draw` 的 `opts` | `color = '#ffffff'`、`scale = 1`、`align = 'left' | 'center' | 'right'`、`outline = null`、`shadow = null`、`alpha = 1`、`letterSpacing = 1`；**可选扩展** `outline2 = null`（第二圈外描边，16 点外环，半径 2*scale；本模块暴击飘字用）。 |

`draw` 行为要点：

- `(x, y)`：`align='center'` 时 `x` 为水平中心，`'right'` 时 `x` 为右边界，否则左边界；`y` 始终为文本顶部。未知 `align` 按 `left`。
- 每个亮像素一次 `ctx.fillRect(px, py, scale, scale)`，`px/py` 用 `Math.round` 取整；`fillRect` 宽高即 `scale`。
- 绘制顺序：`shadow`（正文坐标 `+(scale, scale)`）→ `outline2`（可选 16 点外环）→ `outline`（8 邻域，偏移 `±1*scale`）→ 正文。所有 pass 共用 `ctx.globalAlpha = alpha`。
- 空串 / 全空白（`trim()` 后为空）/ `null` / `undefined`：直接返回 `0`，不调用任何 ctx 方法。
- 整个绘制包在 `ctx.save()` / `ctx.restore()`（`try/finally`）里；不调用任何 transform 方法，不残留 `fillStyle` / `globalAlpha` / `letterSpacing` 等状态。
- 小写自动按大写渲染（`toUpperCase`），未知字符按 `?` 渲染。

### 1.2 `AV.FXSystem`（`src/game/fx.js`）

#### 构造与基础

```js
var fx = new AV.FXSystem({ width: 584, height: 270, maxParticles: 480, seed: 1337 });
// width 默认 584，height 默认 270，maxParticles 默认 480；seed 可选（默认 Date.now()^random，传入后生成序列可复现）
```

- 实例属性：`width`、`height`、`maxParticles`、`particles`、`slashes`、`texts`、`afterimages`、`shockwaves`、`pillars`、`decals`、`meteors`。
- `resize(w, h)`：仅接受正的有限数，非法值忽略。
- `clear()`：清空全部数组（复用原数组引用，不重新分配）。
- `getCounts()`：返回 `{ particles, slashes, texts, afterimages, shockwaves, pillars, decals, meteors, totalParticles, total }`；`totalParticles === particles.length`，`total` 为所有数组长度之和。
- `seed(n)`：可选，重置内部 seeded RNG（mulberry32）。
- `update(dt)`（秒）：
  - `dt` 为 `0` / 负数 / `NaN` / 非数字时直接忽略、状态不变；`dt = Infinity` 按 `1e9` 处理，所有有限寿命对象过期；其余有限 `dt` 原样推进（无上限截断），大 `dt`（如 5 秒）一次推进后全部过期。
  - 统一语义：带 `delay` 的对象在 `delay` 消耗完的那一帧开始可见并计时，`delay` 之后剩余的 `dt` 继续作用在 `life` 上；`life <= 0` 立即从数组移除（不留负 `life`）。
  - 陨火在 `life` 用尽瞬间落地：移除陨火，生成小爆闪（新生成对象的寿命已扣除落地后剩余的 `dt`），因此 `update(5)` 不会留下爆闪残影。
  - 飘字位置按「出生点 + 位移」闭式计算：`x = baseX + vx*age`，`y = baseY + vy*age + 0.5*gravity*age²`。
  - 粒子：非追踪粒子做 `vy += gravity*dt`、`drag` 阻尼、`x += vx*dt`；追踪魂火沿闭式二次加速曲线移动（见 `spawnSouls`）。
- **粒子上限**：所有临时粒子（火花、核心闪斑、余烬、尘、魂火、烟、碎片、火柱喷出的余烬、陨火落地爆闪粒子等）一律进入 `particles`，经 `_addParticle` 入池；`particles.length` 永远 `<= maxParticles`，满时淘汰最旧（`shift`）再压入。`maxParticles = 0` 时任何生成都不产生粒子且不抛错。
- **其它对象容量上限**（防止异常刷屏，不影响正常战斗）：`slashes 96`、`shockwaves 64`、`pillars 32`、`meteors 32`、`decals 48`、`texts 96`、`afterimages 32`（超出均淘汰最旧；残影 32 满足“连续生成 5–10 个”的要求）。
- **内部随机数**：实例内 mulberry32 seeded RNG（`this._rng`），不读写任何模块级/全局可变状态，除构造时默认取 `Date.now()` 与 `Math.random()` 作为种子。

#### 渲染（调用顺序）

```js
// 每帧（ctx 已完成相机变换，原点 = 屏幕左上角世界坐标）
fx.resize(viewW, 270);      // 480–600 随横屏比例
fx.update(dt);
fx.renderBack(ctx);         // 1) 地面焦痕/贴花（decals） 2) 残影（afterimages）
drawCharactersAndEnemies(ctx);
fx.render(ctx);             // 刀光 → 冲击环 → 火柱 → 陨火 → 正面粒子 → 飘字
drawTowerFog(ctx);
```

- `renderBack(ctx)`：`decals`（焦痕）与 `afterimages`（残影，按 `delay` 跳过、`ctx.globalAlpha *= alpha * life/maxLife`，回调 `drawFn(ctx, { ghost: true, tint, alpha })`，`alpha` 为淡出后的最终系数）。
- `render(ctx)`：`slashes` → `shockwaves` → `pillars` → `meteors` → `particles` → `texts`。
- `renderAll(ctx)`：等价 `renderBack(ctx)` 后紧接 `render(ctx)`（测试/预览用）。
- 每个分段（以及每个焦痕、每个残影回调）都独立 `ctx.save()/ctx.restore()`（`try/finally`），不调用 `translate/scale/rotate`，不残留 `fillStyle`、`strokeStyle`、`globalAlpha`、`globalCompositeOperation`、`lineWidth`。`lighter` 仅用于刀光/冲击环/火柱/陨火/发光粒子的加色段；焦痕暗部与飘字为 `source-over`。
- 使用到的 Canvas 2D API 仅：`save restore fillRect beginPath closePath ellipse arc moveTo lineTo fill stroke translate scale rotate`（`ellipse` 不存在时自动退化为 `translate+scale+arc`）以及标准状态属性；不使用 `setLineDash` / 图片 / 渐变 / DOM。
- 空状态或 `ctx` 为 `null/undefined` 时安全返回，不触碰 ctx。
- 几何：刀光/粒子/火柱/陨火均为整数像素方块（`Math.round` + `fillRect`）；冲击环/焦痕/火柱底部光晕为椭圆路径（`ellipse`/`arc`）。

#### 生成方法（全部使用低分辨率世界坐标；返回值仅作调试用，调用方无需依赖）

| 方法 | 参数 / 默认值 | 生成内容与数量（默认参数、未触及上限时） |
|---|---|---|
| `spawnHitSpark(x, y, dir = 1, opts = {})` | `opts { color='#ffd166', heavy=false, crit=false, count }`；`dir >= 0` 向右，`< 0` 向左 | 扇形（±57°）短条火花：普通 8–10 个，`heavy` 16 个，`crit` 再 +6 个（`count` 可覆盖基础数）；核心白色闪点 2–4 个（`heavy`/`crit` 为 4 个）。火花寿命 0.12–0.35s，核心闪点 0.12–0.2s（均在 0.12–0.35s 内）；火花调色板白→奶白→`color`→橙→红渐暗。总粒子 = 火花数 + 核心数（普通 10–14；heavy 20；crit 为火花 +6 且核心 4 个，总 18–20）。 |
| `spawnSlash(x, y, opts = {})` | `opts { style='light', facing=1, radius, startAngle, endAngle, color, innerColor, life, width, layers, tilt=0 }` | 一条主弧，按 style 可能追加残弧/错位弧（见 1.3 预设表）并附带 0–16 个拖尾火星、0–10 个技能余烬、1 个枢轴闪斑（全部受粒子上限约束）。`(x,y)` 为挥砍圆心；`facing < 0` 时所有角度按 `θ → π-θ` 水平镜像；`tilt` 叠加到起止角；`startAngle/endAngle` 可由调用方指定任意弧（含整圆 0→2π）。 |
| `spawnAfterimage(drawFn, opts = {})` | `opts { tint='#66e6ff', life=0.22, delay=0, alpha=0.55 }` | 入 `afterimages`（上限 32，超出淘汰最旧）。`delay` 秒内不调用 `drawFn`；之后每帧 `renderBack` 调用 `drawFn(ctx, { ghost: true, tint, alpha: alpha*life/maxLife })` 并按该系数淡出。`drawFn` 不是函数时安全返回 `null`。 |
| `spawnEmbers(x, y, count = 10, opts = {})` | `opts { colors=['#ffb347','#ff7b3a','#ffd166'], spread=26, rise=42, life=0.8, size=2, gravity=-18, delay=0 }` | `count` 个余烬粒子（`kind:'ember'`），向上飘、左右散开（水平速度 `±spread`、出生 x 抖动 `±0.6*spread`）；每粒寿命 `0.65–1.0 × life`，`delay + 0–0.12s` 抖动；调色板 + alpha 渐暗。返回实际加入数量（受上限影响）。 |
| `spawnDust(x, y, dir = 1, opts = {})` | `opts { count, colors=['#d8cfc8','#a79bb0','#7a6b88'], spread=34 }` | 6–8 个灰白/暗紫尘块，向 `dir` 反方向低空飘散，寿命 0.25–0.45s，半透明（`alpha=0.55`）。 |
| `spawnSouls(x, y, count = 8, opts = {})` | `opts { colors=['#66e6ff','#b8f4ff','#fff3c4'], spread=20, rise=30, targetX, targetY, life }` | `count` 个 `kind:'soul'` 光点，寿命默认 0.5–0.8s（传 `life` 时为该值的 85%–100%）。无 target：向上飘散；有 target：先向外抛再沿闭式二次加速曲线汇聚（`u=1` 到达目标即移除，寿命后段明显加速）。 |
| `spawnExplosion(x, y, opts = {})` | `opts { radius=56, colors=['#fff3c4','#ffd166','#ff8a3d','#e5484d'], count=26, ring=true, life=0.42 }` | 3 个核心闪斑 + `count` 个（默认 26）放射火花/碎片（≥20 且 ≤30 仅指默认值；`count` 可由调用方覆盖）+ 8 个上升余烬 + 4 个烟尘，共 `count+15` 个粒子（默认 41）；`ring=true` 时附加 1 个压扁冲击环（`flattened 0.35`，`radius*1.25`，寿命 0.34s）。核心/烟尘/火花寿命均 ≤0.6s（核心 0.10–0.18s，火花/碎片 0.25–0.6s，余烬 0.36–0.56s，烟尘 0.45–0.6s，会随 `life` 略缩放）。 |
| `spawnShockwave(x, y, opts = {})` | `opts { radius=90, life=0.32, color='#ffd166', width=3, flattened=0.35, fill=0.12, delay=0 }` | 入 `shockwaves`。由小到大（`0.12R → R`，先快后慢）扩散的椭圆环，`lighter` 加色；`fill` 为内部填充透明度比例，`width` 随进度收窄；结束淡出。 |
| `spawnPillar(x, y, opts = {})` | `opts { height=110, width=26, life=0.45, colors=['#fff3c4','#ffd166','#ff7b3a'], delay=0, embers=8 }` | `(x,y)` 为地面底部中心。6 段叠层矩形光柱（从外层暗橙到内层白金、下宽上窄、像素抖动边、底部椭圆光晕），0.15 寿命内自下而上窜起，随后收窄、0.6 寿命后淡出；默认在生成时成批喷 8 个余烬（带 0–0.28s 延迟与 0–0.35 高度错位模拟喷射；`embers: 0` 可关闭）。 |
| `spawnMeteor(x, y, opts = {})` | `opts { startY=y-140, delay=0, life=0.22, color='#ffd166', startX=x+18, slant=18, size=6, radius=30 }` | `(x,y)` 为落点。`delay` 期间不绘制；可见后从 `(startX,startY)` 沿 `e=p²` 加速砸向落点（默认从右上 18px 斜落，`slant: 0` 或 `startX` 可改垂直/自定义轨迹），9 段渐小渐暗拖尾 + 彩色光核 + 白色亮芯；落地瞬间移除并生成小爆闪（2 核心闪斑 + 8 火花 + 1 个小冲击环，寿命 0.1–0.3s，并扣除落地后剩余时间）。 |
| `spawnScorch(x, y, opts = {})` | `opts { radius=42, life=2.2, color='#ff7b3a', delay=0, flattened=0.4 }` | 入 `decals`，只在 `renderBack` 绘制：外层焦黑椭圆 + 内层焦心 + 4–5 道 `lighter` 发光裂纹（`stroke` 折线）+ 6 个闪烁余烬碎光；最后 0.4s 线性淡出（`life/0.4`）。裂纹/碎光角度在生成时用 RNG 预生成，渲染期不再随机。 |
| `spawnDamageText(x, y, text, opts = {})` | `opts { color, outline='#1a1116', shadow='#000000', scale, crit=false, life=0.72, vy, vx=0, gravity=40, delay=0, outline2 }` | 入 `texts`（`kind:'damage'`）。非暴击默认 `scale=1`、`color='#ffe9b0'`、`vy=-26`；`crit=true` 默认 `scale=2`、`color='#ffd166'`、`vy=-48`（更高）、`outline2='#fff3c4'`（白色外圈 + 深色内圈双描边）。显式传 `scale/color/vy/outline2` 时以调用方为准。 |
| `spawnText(x, y, text, opts = {})` | 同上（`crit` 被忽略） | `kind:'text'`；默认 `scale=1`、`color='#ffe9b0'`、`vy=-26`，不因 `crit` 放大或变色；`color/scale/life/vy/vx/gravity/outline/outline2/shadow/delay` 均可覆盖。文本原样保存（任意 ASCII/未知字符由 PixelFont 兜底）。 |
| `spawnBossBurst(x, y, opts = {})` | `opts { radius=110 }` | 3 个冲击环（暗红 `#e5484d` 主环 + 金橙 `#ffb347` + 外圈 `#ff7b3a`，均椭圆压扁、错峰 0/0.07/0.14s）+ 3 道火柱（中心 + 左右错位、错峰 0/0.06/0.1s，`embers:0` 由预算统一喷）+ 1 个焦痕。粒子固定 **105 个**（≤120）：44 余烬 + 18 金色火星 + 34 碎屑/火花 + 4 核心闪斑 + 5 烟尘。 |
| `spawnReviveBurst(x, y, opts = {})` | 目前不读取 `opts` | 3 道光柱（中心白金粗柱 + 两侧细柱错峰，`embers:0`）+ 3 个扩散光环（白金/暖金/橙，错峰 0/0.1/0.2s）+ 粒子 **96 个**（≤100）：56 升腾余烬 + 24 地面光点 + 12 个向 `(x, y-38)` 汇聚的魂火 + 4 个中心闪斑。 |

#### 1.3 刀光 `style` 预设表

颜色按「外 → 内」排列；`facing=1` 默认从圆心后上方（-2.35 rad ≈ 左上）顺时针扫到前下方（+0.55 rad ≈ 右下），默认扫角约 166°；`facing=-1` 时角度 `θ → π-θ` 水平镜像。渲染时按 `ease = 1-(1-p)²` 扫出，`p ≥ 0.5` 后线性淡出至 0；每层由外到内变细、变亮（`th = width*(1-0.74*i/(L-1))`），用 `lighter` 加色 `fillRect` 像素块画弧。

| `style` | `radius` | `life` | `width` | `layers` | 调色板（外→内） | 附加 |
|---|---|---|---|---|---|---|
| `'light'` | 40 | 0.15 | 3 | 3 | `#ff8a3d` → `#ffd166` → `#fff8e0` | 无粒子 |
| `'light3'` | 50 | 0.17 | 3 | 3 | 同 light | 2 个拖尾火星 |
| `'heavy'` | 56 | 0.2 | 8 | 4 | `#ff9a3c` → `#ffd166` → `#fff3c4` → `#ffffff` | 残弧（`delay 0.03`，`radius+6`，`width×0.5`，2 层 `#ffd166/#fff8e0`，`alpha 0.6`）+ 5 火星 + 闪斑 7px |
| `'skill_ember'` | 62 | 0.3 | 11 | 5 | `#b3121f` → `#e5484d` → `#ff6a2a` → `#ffb347` → `#ffd166` | 12 火星 + 8 余烬 + 闪斑 9px |
| `'skill_shadow'` | 64 | 0.24 | 3 | 3 | `#5b3bd6` → `#9b6bff` → `#66e6ff` | 2 道错位弧（`delay 0.022/0.04`，`radius-9/+8`，错位起止角，2 层紫/青蓝，`alpha 0.85/0.7`）+ 5 火星 + 闪斑 5px；共 3 条弧 |
| `'skill_skyfall'` | 92 | 0.42 | 15 | 5 | `#ffb347` → `#ffd166` → `#fff3c4` → `#ffffff` → `#ffffff` | 16 火星 + 10 余烬 + 闪斑 16px（最亮、半径最大） |
| `'skill_finale'` | 84 | 0.36 | 13 | 5 | `#e5484d` → `#ff5a2a` → `#ffb347` → `#fff3c4` → `#ffffff` | 残弧（`delay 0.045`，`radius+9`，`width×0.45`，2 层 `#e5484d/#ffd166`）+ 12 火星 + 8 余烬 + 闪斑 12px |
| `'boss'` | 80（调用方常传 70–104） | 0.4 | 9 | 4 | `#3d0a14` → `#7a1020` → `#c81e32` → `#ff6a2a` | 6 火星 + 闪斑 7px；调色板可按调用方 `color` 合成血色系渐变 |

`spawnSlash` 的 `opts.color` / `opts.innerColor` 语义：**传入 `color`（hex）时以它为主色合成同色系渐变**——外层为主色的 42% 暗色，向内线性提亮，次内层恰为主色本身，最内层为 `innerColor`（缺省为主色向白 72% 提亮），仍满足“中心亮、边缘暗”（例：`{style:'boss', color:'#ff5d5d', innerColor:'#ffe9d6'}` → `['#6b2727','#b54242','#ff5d5d','#ffe9d6']`）。未传 `color` 时用预设调色板，只传 `innerColor` 则仅替换最内层；`color` 非 hex 字符串时退化为只替换最外层。`opts.layers` 可覆盖层数（1–6），层颜色从最终调色板等距重采样。

#### 1.4 容量 / 预算一览

| 项目 | 值 |
|---|---|
| 粒子上限 | `maxParticles`（默认 480，可构造时指定；硬上限，满时淘汰最旧） |
| 单次默认粒子数 | hitSpark 10–14（heavy 20，crit 18–20，即火花 +6）、slash（light 0 / light3 2 / heavy 6 / skill_ember 21 / skill_shadow 6 / skill_skyfall 27 / skill_finale 21 / boss 7，残弧与错位弧不产生粒子）、embers `count`、dust 6–8、souls `count`、explosion `count+15`（默认 41）、pillar 8（`embers` 可调）、meteor 0（落地爆闪 10 粒子 + 1 小冲击环）、scorch 0、texts 0、bossBurst 105、reviveBurst 96 |
| 其它对象上限 | slashes 96 / shockwaves 64 / pillars 32 / meteors 32 / decals 48 / texts 96 / afterimages 32 |
| 推荐主控预算 | 普通战斗 1 帧内所有生成合计远低于 480；Boss 二阶段（105）+ 复活（96）同时发生也在 480 内；小上限实例（如 40）下所有 spawn 均不会超限（淘汰最旧） |

#### 1.5 主控集成调用示例

```js
// 初始化（game.js 现有写法已兼容）
this.fx = new AV.FXSystem({ width: 584, height: 270, seed: 1337 });

// 普攻 / 重击 / 技能
fx.spawnSlash(x, y - 24, { style: 'light', facing: 1, radius: 44 });
fx.spawnSlash(x, y - 24, { style: 'heavy', facing: -1 });              // 含 0.03s 残弧
fx.spawnSlash(x, y - 24, { style: 'skill_skyfall', facing: 1, radius: 92 });
// 敌人 / Boss（传 color 会按主色合成外暗内亮渐变）
fx.spawnSlash(x + facing * 6, y, { style: 'boss', facing, radius: 84, color: '#ff5d5d', innerColor: '#ffe9d6' });
// 命中 / 击杀
fx.spawnHitSpark(en.x, cy, player.facing, { heavy: isHeavy, crit: isCrit });
fx.spawnDamageText(en.x, cy - 14, '128!', { crit: true });
fx.spawnText(en.x, cy - 34, 'PARRY', { color: '#fff3c4', scale: 1 });
// 残影（drawFn 由主控画剪影；FX 负责延迟/寿命/淡出，并已把 ctx.globalAlpha 乘上淡出系数）
fx.spawnAfterimage(function (ctx, info) {
  AV.PixelArt.drawPlayer(ctx, pose, { ghost: true, tint: info.tint, alpha: info.alpha });
}, { tint: '#66e6ff', life: 0.22, alpha: 0.55 });
// 天陨 / 复活 / Boss 二阶段
fx.spawnMeteor(x, y - 4, { startY: y - 170, life: 0.2, color: '#ffd166' });
fx.spawnScorch(x, y, { radius: 56, life: 2.4 });
fx.spawnPillar(x, y, { height: 140, width: 34, life: 0.55, colors: ['#fff3c4', '#ffd166', '#ff8a3d'] });
fx.spawnShockwave(x, y - 2, { radius: 108, life: 0.42, color: '#ffd166', width: 4, flattened: 0.32 });
fx.spawnExplosion(x, y - 8, { radius: 80, count: 34, life: 0.55 });
fx.spawnBossBurst(boss.x, cy, {});
fx.spawnReviveBurst(p.x, p.y, {});
```

> 已用 `grep` 核对当前工作区里主控/其他 Bot 已写出的调用点（`src/game/game.js`、`src/game/player.js`、`src/game/enemies.js`）：所有方法名与参数键（含 `spawnSouls` 的 `life`、`spawnSlash` 的 `color/innerColor/radius/style`、`spawnMeteor` 的 `startY/life/color`、`fx.resize(w,h)`、`spawnAfterimage` 的 `drawFn(ctx, { ghost, tint, alpha })`）均与本模块签名一致；未修改这些文件。

---

## 2. 与任务书的偏差 / 实现自定项

均为**兼容性扩展或防御性实现**，不改变任务书规定的签名、默认值与语义：

1. **PixelFont 额外字形**：`' " _` 三个额外符号；`a-z` 作为大写字形的别名键存在于 `GLYPHS`（任务书要求“至少覆盖”，小写仍按大写渲染）。
2. **PixelFont 可选 `outline2`**：任务书 `draw` 的 `opts` 未列该项；用于暴击飘字的“双描边”（白色外圈 + 深色内圈）。不传时行为与任务书完全一致。
3. **`measure` 第三可选参数 `letterSpacing`**：默认 1，两参调用时结果与任务书公式一致；`draw` 支持 `opts.letterSpacing`。
4. **`draw` 返回渲染宽度**（任务书未规定返回值）；`drawWidth` 为 `measure` 别名。
5. **分数 `scale`**：`fillRect` 宽高 = `scale`，坐标 `Math.round`；整数 `scale` 下与公式逐像素一致。
6. **暴击飘字**：`crit=true` 时 `vy` 默认 -48（普通 -26）、`outline2='#fff3c4'`、`scale=2`、`color='#ffd166'`、`life` 仍默认 0.72（任务书未要求暴击延长寿命）；`spawnText` 完全忽略 `crit`（保持 `scale=1`、颜色默认 `#ffe9b0`）。显式传入的 `scale/color/vy/outline2` 优先。
7. **内部 seeded RNG**：mulberry32；构造可传 `seed`，也可 `fx.seed(n)`。未传时用 `Date.now() ^ Math.random()` 取种（仅构造时调用一次全局随机）。任务书允许可选 seeded RNG。
8. **`update(dt)` 的 `Infinity`** 按 `1e9` 处理（其余有限 `dt` 不截断）；`0/负数/NaN/非数字` 安全忽略。`update(5)`、`update(1e9)`、`update(Infinity)` 均清空全部对象。
9. **陨火默认略斜**：`startX` 默认 `x + 18`（任务书允许“斜向/垂直”）；传 `slant: 0` 或 `startX` 可垂直/自定义。落地小爆闪（2 核心 + 8 火花 + 1 小环）由 `update` 在落地帧生成，寿命扣除落地后剩余 `dt`，避免大 `dt` 残留。
10. **余烬喷射在生成时成批产生**：`spawnPillar` 的“向上喷余烬”通过生成时给粒子加 `0–0.28s` 延迟与高度错位模拟，而不是在 `update` 中持续 emit；这样 `update(5)` 不会因“update 中又生成新粒子”留残影，且粒子数可预测。`spawnBossBurst` / `spawnReviveBurst` 内部调用 `spawnPillar` 时传 `embers: 0`，余烬统一计入 120 / 100 的预算。
11. **火柱/刀光的首帧**：`spawnPillar` 与 `spawnSlash` 在 `p=0`（生成当帧、尚未 `update`）高度/弧长为 0，不绘制（或仅绘制闪斑粒子）；正常 `update → render` 循环无影响。`spawnBossBurst` 返回固定 105，`spawnReviveBurst` 返回 96（调试用，调用方无需依赖返回值）。
12. **`spawnSlash` 的 `color` 语义**：如 1.3 所述，传 hex `color` 时用它合成“外暗→主色→内亮”渐变（而不是只替换外层），以保证“中心亮、边缘暗”并满足主控 `enemies.js` 用 `color` 给 Boss 攻击上色的调用方式；非 hex 颜色退化为替换最外层。预设 `layers` 改为与预设调色板长度一致（heavy 4、ember 5、skyfall 5、finale 5、boss 4；light/light3/shadow 为 3）。
13. **`spawnEmbers` 的粒子寿命/延迟抖动**：每粒寿命为 `opts.life × 0.65–1.0`，延迟为 `opts.delay + 0–0.12s`；`spawnSouls` 新增可选 `opts.life`（主控实际会传 `life: 0.7`），传入后粒子寿命为该值的 85%–100%；无 target 的追踪魂火用闭式轨迹（非逐帧转向），在 `u=0.9` 时已完成 81% 位移（后段加速）。
14. **`spawnExplosion` 粒子数**：默认 `count + 15 = 41`；`count` 可由调用方覆盖（如主控传 48 / 22 / 34），寿命随 `opts.life` 在 0.6–1.2 倍内缩放；核心闪斑（0.10–0.18s）与烟尘比火花短/长属视觉自定，但所有元素 ≤0.6s（默认 `life` 时）。
15. **`spawnHitSpark` 核心闪点寿命** 0.12–0.2s（任务书“寿命 0.12–0.35s”对全部粒子成立）；`opts.count` 覆盖基础火花数，`crit` 仍再 +6。
16. **`getCounts()`** 额外包含 `totalParticles`（= `particles.length`）与 `total`（全部数组长度之和）。
17. **对象数组上限**（slashes 96 等）与**粒子满时淘汰最旧**：任务书允许“淘汰最旧或直接不加入”，本实现统一淘汰最旧。
18. **`spawnPillar` 新增可选 `opts.embers`**（默认 8）与 **`spawnScorch` 可选 `opts.flattened`**（默认 0.4）；`spawnMeteor` 可选 `startX/slant/size/radius`；`spawnExplosion` 等新增的均为可选参数，不传时行为与任务书默认值一致。
19. **未使用任何外部资源**；未安装依赖；未改动 4 个文件之外的任何仓库文件（`/tmp` 下的临时预览脚本不属于仓库）。

---

## 3. 测试命令与真实输出摘要

在仓库根目录 `/Users/tinyblur/orca/workspaces/taptap/合金弹头类游戏` 执行（Node v24.22.0）：

```sh
node --check games/ashen-vow/src/render/pixel-font.js   # exit 0（无输出）
node --check games/ashen-vow/src/game/fx.js             # exit 0（无输出）
node --test games/ashen-vow/tests/unit/fx.test.js       # exit 0
```

`node --test` 真实输出尾部：

```
ℹ tests 38
ℹ suites 0
ℹ pass 38
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 637.014083
```

（`/usr/bin/time -p` 实测进程墙钟约 0.65s，满足 < 2s；全部 38 个测试 `✔`，无失败/跳过。）

测试文件 `tests/unit/fx.test.js`（1780 行，仅 `node:test` + `node:assert/strict`，零外部依赖）覆盖点：

- **假 ctx**：实现 `save, restore, fillRect, beginPath, closePath, arc, ellipse, moveTo, lineTo, stroke, fill, translate, scale, rotate` 与状态属性，记录每次调用及 `fillStyle/strokeStyle/globalAlpha/globalCompositeOperation/lineWidth`；`restore()` 无配对 `save()` 直接抛错；每个用例后断言 `depth === 0`、save/restore 次数相等、调用方哨兵状态（`fillStyle='#123456'`、`globalAlpha=0.75`、`globalCompositeOperation='multiply'`、`lineWidth=6` 等）完全还原。假 ctx 故意不实现其它 Canvas 方法，任何未预期调用都会直接抛错。
- **PixelFont（10 个用例）**：56 个必需字符存在且为 7×5、仅含 `#/.`、空格无亮像素、36 个字母数字字形互异（I/1、O/0、S/5 可区分）；小写别名与大写一致；`measure` 公式（空串 0、`AB=11`、`CRIT=23`、`CRIT×2=46`、10 字符×2=118、`letterSpacing` 第三参）；空串/全空白/null 不触碰 ctx；`draw('A')` 恰好 18 次 `fillRect`、颜色/alpha 正确、无 transform 调用；多字符推进与 `measure` 一致；小写=大写、未知字符=`?`；`outline` 8 邻域 + `shadow` (+1,+1) 的数量/顺序/坐标校验；left/center/right 对齐与 `y` 顶部；scale/letterSpacing 取整；不改变调用方 `fillStyle/globalAlpha`。
- **FXSystem（28 个用例）**：构造默认值（584/270/480）与初始全空、`getCounts()` 全 0；`resize`/`clear`（保持数组引用）；15 个 spawn 方法计数增加；`spawnHitSpark` 普通 8–10 / heavy 16 / crit +6、核心 2–4、方向与寿命；`spawnSlash` 全部 8 个 style 预设的半径/寿命/层数/配色/残弧 delay 0.03/错位交叉/boss 半径；`facing` 镜像、自定义角度/life/color/innerColor/layers/tilt/整圆、color 合成渐变（含主控 `boss + color + innerColor` 调用方式）；`spawnAfterimage` 延迟不绘制、淡出 `alpha*life/maxLife`、回调参数、ctx alpha 叠加、连续 10 个、上限 32 淘汰最旧；`spawnEmbers` 默认项/向上/延迟不可见/lighter/渐暗；`spawnDust` 反向与寿命；`spawnSouls` 上升/追踪曲线精确轨迹与加速；`spawnExplosion` 各元素种类/数量/寿命/放射方向/自定义参数；`spawnShockwave` 默认字段与 delay/life；`spawnPillar` 默认项/绘制层次/底部更宽/延时；`spawnMeteor` 延迟不可见、拖尾与亮芯、落地爆闪扣 rem、`update(5)` 无残留、恰落地完整爆闪；`spawnScorch` 椭圆焦痕 + 裂纹 + 只在 renderBack 绘制 + 最后 0.4s 线性淡出；`spawnDamageText` 普通/暴击默认与覆盖；`spawnText` 不因 crit 放大；飘字位移公式与后 40% 淡出 alpha；`AV.PixelFont` 缺失时安全跳过；Boss 爆发 3 环 + 3 柱 + 105 粒子 ≤120；复活爆发 3 柱 + 3 环 + 96 粒子 ≤100；`maxParticles=40` 下连续多特效与单方法逐一调用均 ≤40、淘汰最旧、`maxParticles=0/-5` 安全；`update(5)` 清空含延迟对象；400 帧混合生成/`update`/`renderAll` 稳定性（无 NaN、无负 life、save/restore 始终配对）、`update(1e9/Infinity)` 安全；空状态/全类型渲染、`renderAll = renderBack + render`、`lighter` 使用且恢复、不调用 transform、未知方法零调用；刀光 facing 镜像包围盒与半径范围、alpha 淡出；冲击环/火柱几何；实例隔离与 seed 复现。

**本地辅助检查（非浏览器、不入库）**：另用 `/tmp/avfx-preview/` 下的临时脚本把 `fillRect/ellipse/stroke` 软件光栅化成 PNG 并打印 ASCII 亮度图，肉眼（字符图）核对了 `128! CRIT PARRY +18 SOUL BREAK` 字形、各 style 刀光弧度/朝向/镜像、火柱自下而上叠层与抖动边、爆发/复活爆发的构图——这些仅用于自检几何与配色方向，**不代表真实浏览器观感**。

---

## 4. 未验证项（需主控集成后验收）

1. **真实浏览器的视觉观感**：`lighter` 加色在真实 Canvas 上的发光强度、`globalAlpha` 叠加、最近邻放大后的像素感/色彩饱和度和“闪亮、有辨识度”的主观效果，均未在浏览器中实际截图确认；需主控集成后截图验收（尤其：`skill_ember/skill_shadow/skill_skyfall/skill_finale/boss` 的手感与占屏比例、暴击字 `scale=2` 在 480×270 上的可读性、火柱/陨火与角色层的前后遮挡）。
2. **真实帧率/性能**：本 Bot 只在假 ctx 与软件光栅器中运行，未测真实 Canvas 2D 在目标设备上的每帧耗时；预估：单次大招（skyfall 刀光约 300–400 次 `fillRect` + 粒子）在低分辨率下轻量，Boss/复活爆发峰值约 100 粒子 × 1–3 次 `fillRect`，但仍需主控做帧率测试；若发现卡顿，可优先下调 `SLASH_STYLES.skill_skyfall.width/life`、`spawnBossBurst` 的碎屑数或 `maxParticles`。
3. **与真实角色/敌人剪影的叠加**：`spawnAfterimage` 的 `drawFn` 由主控 `AV.PixelArt.drawPlayer` 提供；本模块只保证以 `ctx.globalAlpha *= alpha` 调用并传入 `{ghost:true, tint, alpha}`，真实残影的色偏/可读性需主控截图确认。
4. **主控最终调用顺序/相机变换**：按任务书约定 `renderBack → 角色/敌人 → render → 塔/雾`；若主控实际顺序或坐标系不同，需要联调。
5. **长稳与极端输入**：已用 400 帧混合循环 + 大 dt/Infinity/非法 dt 测试，但未做长时间（分钟级）真机运行；`spawnSlash` 对非 hex 颜色（如 `'crimson'`、`rgba(...)`）只做外层替换（不合成渐变），如主控使用非 hex 颜色需知晓。
6. **`PixelFont` 任意未知 ASCII 字形**：未知字符统一按 `?` 渲染（任务书允许），若主控需要 `& @ { } | \ ^ ~` 等额外字形需后续补充。

---

## 5. `git status` 确认

```
$ git status --short ashen-vow
?? games/ashen-vow/

$ git status --short --untracked-files=all ashen-vow
?? games/ashen-vow/docs/02-game-design.md
?? games/ashen-vow/docs/bot-reports/05-ads.md
?? games/ashen-vow/src/audio/audio.js
?? games/ashen-vow/src/config.js
?? games/ashen-vow/src/core/ads.js
?? games/ashen-vow/src/core/analytics.js
?? games/ashen-vow/src/core/revive-fsm.js
?? games/ashen-vow/src/game/boss-ai.js
?? games/ashen-vow/src/game/enemies.js
?? games/ashen-vow/src/game/fx.js
?? games/ashen-vow/src/game/game.js
?? games/ashen-vow/src/game/player.js
?? games/ashen-vow/src/render/pixel-font.js
?? games/ashen-vow/src/ui/input.js
?? games/ashen-vow/tests/unit/ads.test.js
?? games/ashen-vow/tests/unit/fx.test.js
?? games/ashen-vow/docs/bot-reports/03-vfx.md   # 本报告写入后
```

说明：整个 `games/ashen-vow/` 目录目前尚未被 git 跟踪（`??`），其中 `config.js`、`game.js`、`player.js`、`enemies.js`、`pixel-art.js`、`ads.*` 等是其他 Bot 并行新增的文件，不属于本 Bot 的改动。**本 Bot 只新增了任务书指定的 4 个文件**：`src/render/pixel-font.js`、`src/game/fx.js`、`tests/unit/fx.test.js`、`docs/bot-reports/03-vfx.md`；未执行 `git add/commit`，未改动其他 Bot 或主控文件。
