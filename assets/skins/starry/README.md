# 「星夜」主题皮肤（Starry Night）— 视觉奖励 MVP

> 作者：游戏美术 ｜ 状态：**MVP 1 套，待 owner/UED/研发验收** ｜ 版本：theme v1
> 依据：`docs/visual-rewards-validation.md`（§2.2 资产形态、§2.4 VFX 专项、§4.2 资产组织、§10 owner 2026-12-20 批准「效果优先、先 MVP 验证」）、`docs/ued-spec.md` v1.4、`assets/spec/colors.md`。
> 范围：**只换牌面 16 张 + 对局背景 1 张 + 星夜 VFX 色板/小图**；`start_bg`、`share_bg`、槽位栏/按钮/星星/图标等 UI 与全部默认资产**保持不动**（旧 v1/v1.1 资产字节不变）。不改任何游戏逻辑。

## 1. 一眼看懂（验收看哪里）

| 交付 | 路径 |
| --- | --- |
| **默认 vs 星夜对比海报（先看这张）** | `assets/preview/preview_visual_rewards.png`（1600×1832：实机同屏对比、8 图案明暗全对照、VFX 对比、色板与预算） |
| 实机截图（真实游戏，无头 Chrome，第 8 关同局同操作） | `assets/preview/shot_default.jpg`、`assets/preview/shot_starry.jpg`（750×1334，JPEG q92；仅换 `tile_*`/`board_bg`，其余 UI 不变） |
| 主题资产 | `assets/skins/starry/pieces/`（16 PNG + SVG 母版）、`backgrounds/board_bg.png`、`fx/`（8 PNG + SVG 母版） |
| 机器可读元数据 / 色板 | `assets/skins/starry/skin.json`（id / 图案色板 / 文件映射 / **vfx 色板** / 解锁映射建议） |
| 生成脚本 | `assets/gen/generate_assets.py`（新增「v1.2 视觉奖励 MVP：星夜主题」段 + 渐变/多模糊半径 op + 有序抖动/调色板 PNG 压缩）、`assets/gen/capture_starry_shots.js`（实机截图验证）、`assets/gen/generate_starry_preview.py`（海报） |

**为什么明显更好（对比要点）**
1. **质感升级不是换色**：牌面从「纯白圆角牌 + 平涂形状」变为「深空靛蓝渐变星卡 + 金色星边 + 玻璃倒角内描边 + 星尘/四角星芒 + 图案柔光晕」；图案加宝石高光层、深色描边与镜面高光点，像发光星图卡。
2. **8 图案仍一眼可辨**：形状与默认完全一致（圆/三角/方块/星/心/菱形/六边/十字），色相语义沿用默认（红/橙/黄/绿/粉/紫/蓝/青），只是更亮更饱和；暗牌同形状、降饱和沉入石板蓝，规划牌路不费眼。
3. **明暗层级比默认更强**：明牌发光金边 + 图案光晕；暗牌去金边/去光晕/无星芒。亮牌/暗牌/板底平均亮度 **101 / 58 / 30**（默认 238 / 155 / 242，亮暗比 1.75 vs 默认 1.53）；暗底让亮牌「发光」，点击目标更聚焦。
4. **背景有主题但不抢戏**：月牙 + 伴星、流星、星座、银河星尘带、金色四角星芒只落在边角与留白；牌堆区干净，不会干扰明暗判断。深空底 + 细星点比奶油底更有「消消星球」的宇宙感。
5. **整套 VFX 统一星夜语言（爽感）**：金/青星芒与月牙粒子、消除双环冲击、暖金闪光、金填充+深蓝描边连消字、星夜彩带；全部由 `skin.json.vfx` 色板驱动，纯 Canvas 为主（0 逻辑改动、4+4 枚小图合计 8.0KB）。
6. **克制与性能**：新增运行期 PNG **129.0KB ≤ 150KB**（预算见 §2）；渲染仍是一次 `drawImage`；不新增定时器/rAF/Canvas 层；无外网请求。

## 2. 文件清单与体积

| 目录 / 文件 | 内容 | 逻辑尺寸 | PNG@2x 尺寸 | 运行期 PNG 体积 |
| --- | --- | --- | --- | --- |
| `pieces/tile_<pattern>.png` ×8 | 明牌：circle / triangle / square / star / heart / diamond / hexagon / cross | 72×96 | 144×192 | 4.8–6.0KB/张（合计 **42.7KB**） |
| `pieces/tile_<pattern>_dark.png` ×8 | 暗牌（沉色版，已内置，**勿再叠变暗**） | 72×96 | 144×192 | 2.2–2.9KB/张（合计 **20.3KB**） |
| `backgrounds/board_bg.png` | 对局牌堆区背景（圆角 28，面板外透明；与默认同逻辑尺寸/同圆角） | 710×880 | 1420×1760 | **58.0KB** |
| `fx/particle_star|spark|dot|moon.png` ×4 | 星芒 / 十字火花 / 柔光点 / 月牙（消除粒子） | 32×32 | 64×64 | **6.5KB** |
| `fx/confetti_1..4.png` ×4 | 星夜彩带（金 / 青 / 紫 / 粉） | 30×18 | 60×36 | **1.5KB** |
| **运行期 PNG 合计** | 16 牌面 + 1 背景 + 8 VFX 小图 | — | — | **129.0KB（132,054 B）≤ 150KB 预算** |
| `*.svg` ×25 | 矢量母版（不入运行包，供 review/二次编辑） | 同逻辑尺寸 | — | 120.6KB（不计入预算） |
| `skin.json` | 元数据 + 图案色板 + 文件映射 + **VFX 色板** | — | — | 5.0KB |

- 预算出处：validation §2.2/§2.3「牌面 ~90KB + 背景 ~35KB + VFX ≤8KB ≈ 125KB」；实测 VFX 小图 8.0KB、牌面 63.0KB、背景 58.0KB。
- 主界面/选关背景 `start_bg`、分享卡 `share_bg`、槽位栏/按钮/星星/图标/成就徽章等 **未做主题化**（owner 口径：MVP 不跟随换肤；分享卡/商店图一致性不破）。

## 3. 配色规范

### 3.1 主题基底

| 用途 | 色值 |
| --- | --- |
| 星夜背景渐变（上 → 中 55% → 下） | `#0F1236` → `#16184A` → `#22164E` |
| 明牌卡面渐变（顶 → 42% → 底） | `#4454CC`（受光）→ `#2A328C` → `#161B56` |
| 明牌星边（金） | `#FFD97A`（2px）+ 顶部白色高光层（白 14%）+ 倒角内线（白 14%） |
| 暗牌卡面渐变 | `#2E3470` → `#141840`，描边 `#5862B0` |
| 背景描边 | 外圈蓝紫亮边 `#7C8AF0`（2.4px）+ 内圈细金线 `#FFD97A`（1.3px，α≈0.3） |
| 月亮 / 星芒 | `#FFE9A8` / `#FFF0C4` / 星点白 `#FFFFFF` |

### 3.2 8 种图案色板（沿用默认色相语义，更高明度/饱和度）

| # | 图案（形状不变） | 默认主色 | 星夜主色 bright | 高光 highlight | 描边 stroke | 暗牌 dim | 明牌图案/卡面对比度 | 暗牌图案/卡面对比度 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 圆 circle | `#FF6B6B` | `#FF6B8E` | `#FFD0DB` | `#B8345A` | `#844774` | 4.1:1 | 2.1:1 |
| 1 | 三角 triangle | `#FFA502` | `#FFB347` | `#FFE4B5` | `#BE7814` | `#846655` | 6.2:1 | 2.7:1 |
| 2 | 方块 square | `#FFD93D` | `#FFE066` | `#FFF7C4` | `#C29A12` | `#847A63` | 8.5:1 | 3.3:1 |
| 3 | 星 star | `#6BCB77` | `#7BF0A6` | `#DCFFE8` | `#2C9A5A` | `#4A817F` | 7.8:1 | 3.2:1 |
| 4 | 心 heart | `#F15BB5` | `#FF8FD8` | `#FFD9F3` | `#C2408F` | `#845695` | 5.3:1 | 2.5:1 |
| 5 | 菱形 diamond | `#9B5DE5` | `#B592FF` | `#E8DCFF` | `#6E44D4` | `#6458A6` | 4.5:1 | 2.4:1 |
| 6 | 六边 hexagon | `#4D96FF` | `#6DAEFF` | `#D6E9FF` | `#3168CC` | `#4464A6` | 4.8:1 | 2.4:1 |
| 7 | 十字 cross | `#00BBF9` | `#5BE7FF` | `#D6FBFF` | `#1597BC` | `#3C7DA6` | 7.5:1 | 3.2:1 |

> 对比度按 WCAG 相对亮度计算：明牌图案主色 vs 明牌图案区卡面近似色 `#2A318A`；暗牌 dim vs 暗牌图案区卡面近似色 `#212658`。暗牌本身是「不可点」态，设计目标是「可辨认但不抢眼」，故对比度刻意低于明牌；实测暗牌图案/暗牌卡面对比度 2.1–3.3:1，仍可辨认形状与色相。

### 3.3 可读性 / 层级指标（程序化实测）

| 指标 | 默认 v1.1 | 星夜 |
| --- | --- | --- |
| 明牌平均亮度（0–255 感知亮度，整卡均值） | 238（白卡） | **101**（范围 92–115） |
| 暗牌平均亮度 | 155 | **58**（范围 54–65） |
| 明/暗亮度比 | 1.53 | **1.75**（明暗层级更强） |
| 对局背景平均亮度（board_bg 不透明区） | 242（奶油底） | **30**（深空底） |
| 明牌 / 暗牌 / 背景 亮度 | 238 / 155 / 242 | **101 / 58 / 30** |

- 8 图案 **形状完全不变** + 色相语义延续 → 老玩家/色弱玩家的图形记忆可直接迁移；8 色相两两可区分，且形状为主判据。
- 槽位/临时区/小尺寸可读性：图案外接尺寸约 41×41 逻辑像素（较默认 38 略大），深色描边 1.9px（@2x 3.8px）保证在 72×96 槽位牌与缩略图中轮廓清晰；暗牌无金边、无光晕、无星芒，与明牌一眼分层。
- 深空底不会影响槽位栏（默认奶油底 `slot_bar`）读取：暗色星卡落在奶油槽位栏上反而更醒目。

## 4. 星夜 VFX 色板与接入说明（研发）

> 数据源：`assets/skins/starry/skin.json` 的 **`vfx`** 块（默认主题 = 现值，不改；主题装备为星夜时按此色板/小图切换）。以下按 `src/js/fx.js` / `render.js` 现有接入点给最小改法；**全部纳入 `ddx_motion` 减少动效静态替代、`fx.clearAll()`、R-209 降档（连续 2s <45fps 关彩带/粒子/氛围/拖尾）**；不新增定时器/rAF/Canvas 层、不注册命中、不遮挡操作（validation §2.4.4）。

| 项 | `skin.json.vfx` 字段 | 色值 / 参数 | 接入建议（`fx.js` 现值对照） |
| --- | --- | --- | --- |
| 消除粒子 | `particles` | 色板 `#FFE08A` `#9AE8FF` `#FFF6D8` `#FFA8DD`；小图 `fx/particle_star|spark|dot|moon.png`；每爆 **12**（combo≥2 → **14**，上限 **16**）；寿命 380ms；初速 140–280 ×1.5 | `PARTICLE_IMGS` 在星夜下换为 4 张星夜小图（同 64×64 @2x，`drawImage` 现有逻辑不变）；或纯 Canvas 画 4 角星/圆点并按色板取色。现有物理/寿命/淡出全部复用 |
| 消除双环冲击（新增） | `burstRing` | 金 `#FFE08A`（外环，5px）+ 青 `#8FE3FF`（内环，3px）；180ms；最大 1.4×；每消除 1 次 | 在 `addVanish` 的 120ms 粒子时刻同时起：锚点=`anchorRect` 中心；R0=`anchorRect.w × 0.45`；`p=age/180`；金环 r=R0×(0.6+0.8p)、α=1−p、lw=5；青环 r=R0×(0.8+1.0p)、α=0.7×(1−p)、lw=3；`reduced` 不加环；`clearAll` 清空 |
| 连消浮字 | `comboText` | 填充 `#FFE066` + 描边 `#1E2258`（6px，lineJoin round），48px bold；400ms 上飘（reduced 静态 600ms） | `drawTop` 连消文字：星夜下先 `strokeText`（描边）再 `fillText`（填充）；位置/时长/字不影响 |
| 闪光 / 光晕 | `flashTint` `#FFF1C9`、`glowTint` `#FFE9A8` | 可选 | 现有 `flash.png`/`glow.png` 为白色径向图，星夜下直接沿用也协调；若做暖金，离屏缓存一次 tint（`source-atop` 填 `flashTint`/`glowTint`），切换/离开释放缓存 |
| 胜利彩带 | `confetti` | 色 `#FFE08A` `#8FE3FF` `#C9A8FF` `#FF9EDB`；小图 `fx/confetti_1..4.png`；仍 **60 条**（不增） | 星夜下 `confetti_1..4` 换为星夜小图（同 30×18 逻辑、现有绘制尺寸 26–44 不变）；或 Canvas 换色 |
| 飞牌/入槽拖尾（可选） | `trail` | 色 `#FFF2B8` `#9AD8FF`；寿命 ≤120ms；每帧 ≤2 残影、活动 ≤8、落位星点 ≤4 | 纯 Canvas：沿 `flyToSlot`/`flyLinear` 路径每帧落 1–2 个光点/四角小星（alpha 0.5→0），画在牌下/牌堆区内；`reduced`/低端机关闭 |
| 主界面/选关氛围星点（可选） | `ambient` | 色 `#FFFFFF` `#FFE9A8` `#9AD8FF`；≤**12** 个，α ≤ **0.35**，24Hz 更新；仅主界面/选关，**对局内 0** | 纯 Canvas 低频星点（复用现有 rAF，每 2–3 帧更新）；`ddx_motion="0"`/低端机关闭；可随主题或常驻（由 UED/研发定） |
| 提示高亮（可选） | `hint` | `#FFE066` / glow `rgba(255,224,102,0.9)` | 现有 `#FFC400` 已协调，可保持；若主题化按此色 |
| 告急红 | `dangerRed` `#FF6B6B` | **保持不主题化**（警示语义保留） | 现有逻辑不动 |

**预算与降档（对齐 validation §2.4.3）**：单次消除粒子 ≤16、环 1 个/次；活动粒子总数对局 ≤100、结算 ≤100（彩带 ≤60）、主界面 ≤30；拖尾活动 ≤8；氛围 ≤12；`ddx_motion="0"` 时：无粒子/无环/无拖尾/无彩带/无氛围，连消文字静态 600ms，消除三牌高亮 ≤120ms 后消失（现有静态替代），告急改静态红描边；弹窗/面板打开时按现有层序不遮挡（彩带/氛围/拖尾建议裁剪在牌堆区/结算区或面板下层）。

## 5. 研发接入（换肤）

- **默认资产/键不变**：`assets/pieces/*`、`assets/backgrounds/board_bg.png` 等全部原样保留，默认皮肤沿用现有加载路径与键名 `tile_*` / `board_bg`。
- **星夜包（懒加载，本地静态文件、无外网请求）**：`assets/skins/starry/` 下 16 张牌面（`pieces/tile_<pattern>{,_dark}.png`）+ `backgrounds/board_bg.png`（+ 可选 `fx/` 8 张）。建议 manifest 键如 `skin_starry_tile_circle`、`skin_starry_tile_circle_dark`、`skin_starry_board_bg`、`skin_starry_fx_particle_star` 等（或按 `skin.json.patterns[].files` / `skin.json.vfx.*.images` 映射）；加载失败回退默认，不阻塞游戏；只保留「默认 + 当前」两套，切换释放旧包引用。
- **应用方式**：`applySkin` 时把当前选择覆盖到渲染读取的 `assets` 动态视图：`assets['tile_'+p]`、`assets['tile_'+p+'_dark']`、`assets.board_bg`（以及星夜时 `assets.particle_*` / `assets.confetti_*` 指向星夜小图）。`render.js` 的 `drawTile` / `drawBoardBg` / `drawSlotBar` 读取逻辑**无需改动**（仍按 72×96 / 710×880 逻辑尺寸 `drawImage`）。
- **不改**：`start_bg`、`share_bg`、槽位栏/按钮/星星/图标、`scenes.js` 硬编码 UI 颜色（MVP 范围外）；`slot_bar_danger` 红色语义保持。
- **解锁映射**（文档建议，逻辑由 `core/rewards.js` 实现）：`rewardId: tile_starry`，条件「通关第 10 关」（`ddx_progress>=10` 或 `ddx_stars['10']>=1`，与 validation §3 一致）；本资产不参与任何判定。
- **缩略图/奖励面板**：`pieces/tile_circle.png`（或任意 8 图案）与 `backgrounds/board_bg.png` 可直接作面板缩略图；入口图标/锁定态/卡片版式由 UED v1.6 规范 + 研发实现，如需专属缩略图/主题图标可再补（本次未新增）。

## 6. 生成与复现

```bash
# 1) 生成全部资产（默认 v1/v1.1 资产字节不变 + 生成 assets/skins/starry/）
python3 assets/gen/generate_assets.py
# 2) 实机同状态截图（可选；无头 Chrome + python3，写 assets/preview/shot_default.jpg、shot_starry.jpg）
node assets/gen/capture_starry_shots.js
# 3) 生成对比海报
python3 assets/gen/generate_starry_preview.py
```

- 全程序化自绘：几何图形 + 参数化色板 + PIL 有序抖动/调色板量化（PNG-8 + tRNS alpha，均保留透明通道）；无第三方素材、无文字内嵌、无版权风险；随机种子固定（`starry_board_ops` 用 `random.Random(20261220)`；海报用 `random.Random(20261220)`）。
- 复现验证：连续两次运行 `generate_assets.py`，全部既有资产 + 星夜资产 PNG/SVG 哈希一致（168 个 PNG/SVG）；连续两次运行 `generate_starry_preview.py` 海报哈希一致；旧 v1/v1.1 文件在 git 中无改动。（调色板量化细节依赖 Pillow 版本，本机 Pillow 13 连跑一致。）
- 实机验证（`capture_starry_shots.js`）：无头 Chrome 750×1334 视口进入第 8 关、点 5 张牌（槽位 5 张：两对 + 一单），`__ddx.assets` 原位替换 17 个键（16 牌面 + `board_bg`）后同状态再截；页面 runtime 错误 0；逐像素对比：顶栏/道具栏 0 差异，仅牌堆区 + 槽位内牌变化（与 MVP 换肤范围一致）。

## 7. 仍待 UED / 研发接入事项

1. **UED**：奖励入口/面板（卡片缩略图、主题名「星夜」、解锁条件文案、装备/已使用态、加载态）与 VFX 分层/裁剪、氛围粒子位置出规范（并入 ued-spec v1.6）；本资产不涉及界面坐标。
2. **研发**：`core/rewards.js` 解锁判定与 `ddx_rewards`、`assets.js` 懒加载/`applySkin`、`fx.js` 星夜 VFX（粒子小图/环/连消字/彩带/拖尾/氛围）与 `ddx_motion`/`clearAll`/R-209 降档联动、真机帧率/内存/包体实测（S5/S6）。
3. **可选后续**：`start_bg` 主题化（当前不换）、分享卡主题模板、主题专属面板缩略图/入口图标、第二套主题（暖橘等）——等 owner 对 MVP 效果验收通过后再扩。
4. 本资产**未**修改任何活动/官方帖/商店页/隐私文档，也未对外发布。
