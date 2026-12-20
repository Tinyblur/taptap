你是《烬誓 ASHEN VOW》项目的「表现/特效 Bot」。请实现低分辨率像素战斗特效系统与 5×7 像素字体，并写单元测试。**只允许修改下列文件**，不要改其他 Bot 或主控的文件，不要安装 npm 依赖，不要引用外部图片/网络资源。

## 任务卡（先写进报告开头）
- 输入：本任务书；主控已确定世界渲染约定：世界以低分辨率像素画布渲染（基准 480×270，宽度随横屏比例在 480–600 间变化），再最近邻放大到屏幕；所有特效坐标使用低分辨率世界坐标（1 单位 = 1 像素），由调用方先做好相机变换。
- 输出：2 个源码文件 + 1 个单元测试文件 + 1 份报告。
- 修改文件范围（仅这 4 个文件）：
  1. `ashen-vow/src/render/pixel-font.js`
  2. `ashen-vow/src/game/fx.js`
  3. `ashen-vow/tests/unit/fx.test.js`
  4. `ashen-vow/docs/bot-reports/03-vfx.md`
- 接口依赖：不依赖主控未完成的 config/analytics；可独立运行。浏览器 classic script + Node 24 `require` 均可用，统一挂 `globalThis.AV`。
- 验收标准：`node --check` 两个源文件通过；`node --test ashen-vow/tests/unit/fx.test.js` 全绿；纯逻辑（生成、更新、过期、上限、文本测量）可测；渲染函数在假 ctx 下不抛错；不得虚报在浏览器中的视觉效果（视觉效果由主控集成后截图验收）。

## 编码约定
- 经典脚本 IIFE，无 `import/export`：
  ```js
  (function (global) {
    'use strict';
    var AV = global.AV = global.AV || {};
    // ...
  })(typeof window !== 'undefined' ? window : globalThis);
  ```
- Node 测试用 `node:test` + `node:assert/strict`，相对路径 `require('../../src/render/pixel-font.js')`。测试不得依赖真实 Canvas。
- 所有对外 API 必须稳定，主控会直接按本任务书的签名调用。

## 一、`src/render/pixel-font.js` — `AV.PixelFont`
自制 5×7 点阵字体（每个字符 5 列 × 7 行，hex/字符串均可），至少覆盖：`0-9`、`A-Z`、空格、`+ - ! ? . , : ; / % # * ( ) < > = [ ]`。小写字母自动按大写渲染。风格要清晰硬朗，适合伤害数字（如 `128!`、`CRIT`、`PARRY`、`+18`、`SOUL`）。

API：
- `AV.PixelFont.GLYPHS` 对象（字符 → 7 行 5 列定义），供测试检查覆盖率。
- `AV.PixelFont.measure(text, scale = 1)` → 数字：渲染宽度（像素）。每个字符宽 `5*scale`，字符间距 `1*scale`；末尾不计间距（n 个字符宽 `n*5*scale + (n-1)*scale`；空串为 0）。未知字符用 `?` 宽度兜底。
- `AV.PixelFont.draw(ctx, text, x, y, opts = {})`：
  - `opts`: `{ color = '#ffffff', scale = 1, align = 'left' | 'center' | 'right', outline = null, shadow = null, alpha = 1, letterSpacing = 1 }`。
  - `(x, y)` 为文本左上角（align='center' 时 x 为水平中心，align='right' 时 x 为右边界）；y 始终是顶部。
  - 每个亮像素用 `ctx.fillRect(px, py, scale, scale)` 绘制，坐标取整。颜色/alpha 用 `ctx.fillStyle` 与 `ctx.globalAlpha` 并保存恢复 ctx 状态。
  - `outline` 非空时先在 8 邻域（或上下左右+四角）以 outline 色绘制一圈 1*scale 的描边/阴影；`shadow` 非空时在 (+scale, +scale) 先画阴影。再画正文。文本为空/全是空白时安全返回。
  - 必须 save/restore，不改变调用方的 transform、fillStyle、globalAlpha。
- 可选：`drawWidth` 等辅助函数。

## 二、`src/game/fx.js` — `AV.FXSystem`
低分辨率像素特效系统。风格：暗黑奇幻 + 余烬橙金/魂青/影紫/鲜红，层叠刀光、粒子爆发、冲击环、余烬柱、残影。**必须闪亮、有辨识度，但粒子有上限、渲染轻量**。

### 基础
- 构造：`new FXSystem({ width = 584, height = 270, maxParticles = 480 } = {})`。
- 属性：`width`、`height`、`maxParticles`、`particles`、`slashes`、`texts`、`afterimages`、`shockwaves`、`pillars`、`decals`、`meteors`（内部结构自定，但测试需能读粒子数量，例如 `getCounts()` 返回各数组长度与总粒子数）。
- `resize(w, h)`、`clear()`。
- `update(dt)`：推进所有计时器/粒子物理（单位秒）。必须能正确处理大 dt（如 5 秒）让全部过期，不抛错、不产生负 life 残留。过期对象移除。
- 粒子总数硬上限 `maxParticles`（包含所有临时粒子；超过时淘汰最旧或直接不加入）。单次大特效也不得超过上限。
- 渲染分两层（主控调用顺序：`fx.renderBack(ctx)` → 画角色/敌人 → `fx.render(ctx)` → 画塔/雾等；ctx 已做相机变换，原点是屏幕左上角世界坐标）：
  - `renderBack(ctx)`：画地面焦痕/贴花、残影（afterimages）。
  - `render(ctx)`：画刀光、冲击波、火柱、陨火、正面粒子、飘字。
  - 可选 `renderAll(ctx)`（先 back 再 front，用于测试/预览）。
- 渲染不得永久改变 ctx 的 transform/composite/alpha/fillStyle；每个绘制段 save/restore。低分辨率下可以用 `globalCompositeOperation='lighter'` 做辉光，但必须恢复。
- 所有绘制方法用整数/像素感几何（fillRect、arc、线段的组合均可），不要使用矢量平滑光晕图片、不要外部资源。

### 生成方法（全部接受世界低分辨率坐标 x,y；返回 undefined 或 id 均可）
1. `spawnHitSpark(x, y, dir = 1, opts = {})`
   - 命中火花：`opts { color = '#ffd166', heavy = false, crit = false, count }`。
   - 普通 8–10 个、heavy 16 个、crit 再 +6 个；向 dir 方向扇形飞溅的短条/方块火花 + 2–4 个白色核心闪点；寿命 0.12–0.35s；颜色由白→金→橙衰减。
2. `spawnSlash(x, y, opts = {})` — 刀光弧
   - `(x, y)` 为挥砍圆心（通常是角色胸口/武器枢轴），`opts`:
     `{ style = 'light', facing = 1, radius, startAngle, endAngle, color, innerColor, life = 0.16, width, layers = 3, tilt = 0 }`。
   - `facing` 为 1（朝右）或 -1（朝左），弧线水平镜像；角度用弧度，默认绘制从角色后上方扫到前下方的弧（实现可自定，但要符合 facing 方向并明显）。
   - 必须内置以下 `style` 预设并颜色鲜明：
     - `'light'` / `'light3'`：余烬橙金细弧，半径约 40/50，3 层（外橙、中金、内白），life 0.12–0.18s。
     - `'heavy'`：更宽、更重、偏白金色的重劈弧，半径约 56，附加一条延迟 0.03s 的残弧。
     - `'skill_ember'`（Q 余烬斩）：炽橙→赤红渐变宽弧 + 金色火星拖尾，半径约 62，视觉更厚。
     - `'skill_shadow'`（E 影袭）：紫罗兰 `#9b6bff` / 青蓝 `#66e6ff` 细长交叉弧，2–3 道错位，锐利。
     - `'skill_skyfall'`（R 归烬·天陨）：金白巨弧/半环 + 亮芯，半径约 92，最亮。
     - `'skill_finale'`（F 终式·薪火）：白金 + 赤红多层弧，半径约 84，厚重。
     - `'boss'`：Boss 攻击的暗红/血色大弧，radius 由调用方传（约 70–100），警示感强。
   - 弧线用低分辨率像素画法（分段粗线/arc 均可），中心亮、边缘暗，结束前淡出；不要出现整圆（除非调用方指定角度）。可在生成时同时撒少量拖尾火星（不超过上限）。
3. `spawnAfterimage(drawFn, opts = {})` — 残影
   - 调用方式：`spawnAfterimage(drawFn, { tint = '#66e6ff', life = 0.22, delay = 0, alpha = 0.55 })`。`drawFn(ctx, { ghost: true, tint, alpha })` 由主控传入，负责画角色/敌人当前姿势的剪影（通常用 tint 单色）；FX 负责按延迟与寿命在 `renderBack` 调用它，并按寿命淡出（alpha = alpha * life/maxLife）。`delay > 0` 时前 delay 秒不绘制。必须支持连续生成 5–10 个残影（不要设太低上限，建议 ≤ 32）。
4. `spawnEmbers(x, y, count = 10, opts = {})` — 余烬粒子
   - `opts { colors = ['#ffb347','#ff7b3a','#ffd166'], spread = 26, rise = 42, life = 0.8, size = 2, gravity = -18, delay = 0 }`。自发向上飘、左右散开、渐暗的小方块/小条。
5. `spawnDust(x, y, dir = 1, opts = {})` — 冲刺/落地尘
   - 少量灰白/暗紫尘块，向 dir 反方向低空飘散，寿命 0.25–0.45s。
6. `spawnSouls(x, y, count = 8, opts = {})` — 余火/魂吸收
   - 青蓝→金白的小光点向上或向指定点汇聚，寿命 0.5–0.8s；`opts { colors, spread = 20, rise = 30, targetX, targetY }`；有 target 时在寿命后段向目标加速。
7. `spawnExplosion(x, y, opts = {})` — 爆发
   - `opts { radius = 56, colors = ['#fff3c4','#ffd166','#ff8a3d','#e5484d'], count = 26, ring = true, life = 0.42 }`。
   - 生成：白金色核心闪斑、向外放射的 20–30 个火花/碎片、余烬上升、冲击环（椭圆压扁）、少量烟尘；寿命 0.25–0.6s。所有元素受上限约束。
8. `spawnShockwave(x, y, opts = {})` — 冲击环
   - `opts { radius = 90, life = 0.32, color = '#ffd166', width = 3, flattened = 0.35, fill = 0.12 }`；从 (x,y) 由小到大扩散的椭圆环，地面技能 `flattened≈0.3–0.4`；配合 `lighter` 发光。
9. `spawnPillar(x, y, opts = {})` — 火柱/光柱
   - `(x,y)` 为地面中心/底部；`opts { height = 110, width = 26, life = 0.45, colors = ['#fff3c4','#ffd166','#ff7b3a'], delay = 0 }`。自下而上竖直光柱（多层矩形/抖动像素边），底部更亮更宽，逐渐收窄淡出，可向上喷余烬。
10. `spawnMeteor(x, y, opts = {})` — 陨落余烬剑/火球
    - `(x,y)` 为落点；`opts { startY = y - 140, delay = 0, life = 0.22, color = '#ffd166' }`。展示从 startY 斜向/垂直砸到落点的明亮拖尾，到达后给一个短促小爆闪；若 delay>0，前段不可见。
11. `spawnScorch(x, y, opts = {})` — 地面焦痕
    - `opts { radius = 42, life = 2.2, color = '#ff7b3a' }`。椭圆暗色焦痕 + 几道发光余烬裂纹，绘制在角色下层（renderBack），最后 0.4s 淡出。
12. `spawnDamageText(x, y, text, opts = {})` 与 `spawnText(x, y, text, opts = {})` — 飘字
    - 用 `AV.PixelFont` 绘制（若 `AV.PixelFont` 不存在则安全跳过渲染，不抛错）。`(x,y)` 为文字中心/底部中点；`opts { color = '#ffe9b0', outline = '#1a1116', shadow = '#000000', scale = 1, crit = false, life = 0.72, vy = -26, vx = 0, gravity = 40, delay = 0 }`。
    - `crit=true` 时默认 `scale = 2`、颜色更亮（如 `#ffd166`）、向上弹跳更高（vy 更负），并带白色内芯或双描边；`spawnText` 默认 `scale = 1` 不做暴击放大，颜色可用 `color` 覆盖。允许文本为任意 ASCII（`'36!'`、`'PARRY'`、`'BREAK'`、`'+18'`、`'CRIT'` 等）。
    - 飘字运动：上升减速 + 轻微重力、水平偏移；alpha 在后 40% 寿命淡出；位置计算用原始出生点 + 位移。
13. `spawnBossBurst(x, y, opts = {})` — Boss 二阶段爆发
    - 暗红/金橙大冲击环 + 2–3 道火柱（左右错位）+ 大量余烬 + 屏幕感强烈的碎屑；总粒子 ≤ 120；用于二阶段转场/怒吼。
14. `spawnReviveBurst(x, y, opts = {})` — 复活重生
    - 金白色光柱 + 扩散光环 + 向上升腾的大量余烬 + 中心闪斑；温暖、有希望感；总粒子 ≤ 100。

### 其它要求
- `update(dt)` 中不要使用 `Math.random()` 之外的全局可变状态；可用内部 seeded RNG（可选）。大 dt 不产生 NaN。
- 性能：每帧渲染不要创建大量临时数组/字符串拼接；粒子用简单对象；不查找 DOM。
- 刀光、伤害数字、暴击和火柱的可视尺寸要足够显眼（低分辨率 480×270 上，一次大招占屏约 1/3–1/2）。

## 三、测试 `tests/unit/fx.test.js`
- 覆盖 PixelFont：所有要求字符存在（数字、大小写字母、符号）；`measure` 宽度公式；draw 在 fake ctx 下调用 fillRect 次数 > 0 且 save/restore 平衡；空串安全。
- 覆盖 FXSystem：构造与初始为空；各 spawn 方法调用后对应计数增加；`update(5)` 后全部清空；`maxParticles` 上限在小上限实例下成立（例如 maxParticles=40，调用多个大特效后仍 ≤40）；暴击文字 scale/状态正确（可读取内部 texts）；afterimage 寿命/延迟逻辑；`renderBack/render/renderAll` 在 fake ctx 下不抛错且 save/restore 配对；大 dt 多次调用稳定；`clear()` 清空。
- fake ctx 需实现 `save, restore, fillRect, beginPath, arc, ellipse, moveTo, lineTo, stroke, fill, closePath, translate, scale, rotate` 等本模块用到的全部方法，并记录调用；测试不要依赖真实 Canvas。若模块使用 `ctx.setLineDash` 等，fake 也要补上，或在代码里做存在性保护。
- 运行耗时控制 < 2 秒。

## 四、报告 `docs/bot-reports/03-vfx.md`
- 开头完整任务卡（输入/输出/修改文件范围/接口依赖/验收标准）。
- 实际产出的 API 清单（尤其各 spawn 方法参数、`style` 预设、粒子上限、调用顺序示例），方便主控集成。
- 与任务书偏差（若有）、测试命令与真实输出摘要、未验证项（真实浏览器观感/性能需主控集成后截图与帧率测试）。
- `git status --short ashen-vow` 确认只改你的 4 个文件。
