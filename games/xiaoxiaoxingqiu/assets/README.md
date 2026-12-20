# 视觉资产（assets/）

《消消星球》v1 与 v1.1 全套视觉资产，由游戏美术 bot 维护。**全部程序化自绘，无版权风险**：不使用任何第三方素材，所有图形由 `assets/gen/generate_assets.py` 按参数生成（几何图形 + 参数化配色），脚本入库可复现。

## 重新生成

```bash
python3 assets/gen/generate_assets.py
```

随机种子固定（seed=42），重跑结果一致。修改配色/尺寸：改脚本顶部常量后重跑，勿手改资产文件。

## 格式约定

- **SVG**：矢量母版（与 PNG 同逻辑尺寸），适合 review 与二次编辑。
- **PNG**：一律 **@2x**（逻辑像素 ×2），Canvas `drawImage` 时按逻辑尺寸缩放绘制即可；H5 端直接引用 PNG，无外网依赖。
- 总览图：`assets/preview_all.png`（全部资产一览）。

## 资产清单（已产出）

| 目录 | 文件 | 逻辑尺寸 | 用途 |
| --- | --- | --- | --- |
| pieces/ | tile_circle/triangle/square/star/heart/diamond/hexagon/cross | 72×96 | 8 种图案明牌 |
| pieces/ | tile_*_dark | 72×96 | 同 8 种暗牌（35% 蒙层） |
| backgrounds/ | board_bg | 710×880 | 牌堆区背景（圆角面板+点阵） |
| backgrounds/ | start_bg | 750×1334 | 开始界面背景（含 LOGO 牌匾，文字研发端叠加） |
| ui/ | slot_bar / slot_bar_danger / slot_bar_gray | 592×120 | 7 格槽位栏：普通/红警示/失败灰化 |
| ui/ | btn_primary / btn_secondary / btn_disabled | 260×92 / 220×84 | 按钮（文字研发端绘制） |
| ui/ | star_full / star_empty | 120×120 | 星级（亮/灭） |
| icons/ | icon_remove / icon_undo / icon_shuffle | 96×96 | 道具：移出/撤回/洗牌 |
| icons/ | icon_back / icon_sound_on / icon_sound_off | 96×96 | 返回、音效开关 |
| fx/ | confetti_1~4 | 30×18 | 胜利彩带 |
| fx/ | particle_circle/square/triangle/star | 32×32 | 消除消散粒子 |
| fx/ | glow / flash | 160 / 220 | 白色光晕/消除闪光（径向渐变） |
| icons/ | icon_daily | 96×96 | **v1.1** R-101 每日挑战入口图标（每日卡左侧 88×88 显示） |
| icons/ | icon_trophy | 96×96 | **v1.1** R-102 成就入口胶囊按钮图标（32×32 显示） |
| achievements/ | badge_a_first_win / a_level10 / a_pure3 / a_all_star / a_rescue / a_combo5 / a_daily3（+ `_locked`） | 96×96 | **v1.1** R-102 7 枚成就徽章（解锁态 + 锁定态灰度 60%） |
| backgrounds/ | share_bg | 750×1000 | **v1.1** R-104 分享卡底板（对齐 ued-spec v1.4 §11.4；文字/星组研发端绘制） |
| skins/starry/ | pieces/tile_*（16 张，**v2 主题徽记**）+ backgrounds/board_bg（1 张）+ fx/（8 张）+ skin.json + README.md | 72×96 / 710×880 | **v1.2 视觉奖励 MVP**「星夜」主题皮肤（牌面 8 徽记×明暗 + 对局背景 + 星夜 VFX 色板/小图；运行期 PNG 139.8KB；待 owner/UED/研发/QA 验收） |
| skins/dawn/ | pieces/tile_*（16 张，**晨曦徽记**）+ backgrounds/board_bg（1 张）+ fx/（8 张）+ skin.json + README.md | 72×96 / 710×880 | **v1.3 第二套主题**「晨曦」Dawn 全套（牌面 8 徽记×明暗 + 晨曦天空背景 + 晨曦 VFX 色板/小图；运行期 PNG 105.8KB；待 owner/UED/研发/QA 验收） |
| skins/abyss/ | pieces/tile_*（16 张，**深海鲜明徽记**）+ backgrounds/board_bg（1 张）+ fx/（8 张）+ skin.json + README.md | 72×96 / 710×880 | **v1.4 第三套主题**「深海」Abyss 全套（牌面 8 徽记×明暗 + 深海底背景 + 深海 VFX 色板/小图；运行期 PNG 141.3KB；待 owner/UED/研发/QA 验收） |
| skins/neon/ | pieces/tile_*（16 张，**霓虹赛博徽记**）+ backgrounds/board_bg（1 张）+ fx/（8 张）+ skin.json + README.md | 72×96 / 710×880 | **v1.5 第四套主题**「霓虹」Neon 全套（牌面 8 徽记×明暗 + 赛博霓虹夜景背景 + 霓虹 VFX 色板/小图；运行期 PNG 140.5KB；待 owner/UED/研发/QA 验收） |
| preview/ | preview_neon.png、shot_neon.jpg（霓虹验收）；preview_abyss.png、shot_abyss.jpg（深海）；preview_dawn.png、shot_dawn.jpg（晨曦）；preview_tile_motifs_v2.png、shot_starry_motifs_v2.jpg（星夜 v2）；preview_visual_rewards.png、shot_default.jpg、shot_starry.jpg（v1 基线） | 1600×3258 / 1600×3088 / 1600×2988 / 1600×2532 / 750×1334 | 对比海报与实机截图（仅内部验收，不入运行包） |
| gen/ | capture_starry_shots.js（支持 `--theme starry|dawn|abyss|neon --out ...`）、generate_starry_preview.py、generate_motifs_v2_preview.py、generate_dawn_preview.py、generate_abyss_preview.py、generate_neon_preview.py | — | 主题实机截图与海报生成脚本（配合 generate_assets.py 可复现；各主题海报用对应 generate_*_preview.py） |
| spec/ | colors.md | — | 配色与视觉规范（色板、卡牌/槽位/按钮规范、字体、动效参数） |
| gen/ | generate_assets.py | — | 生成脚本（唯一事实来源） |

## 用法要点（给 H5游戏研发）

1. 逻辑分辨率 750×1334 等比缩放；PNG 为 @2x，绘制时 `drawImage(img, x, y, w/2, h/2)` 或预先按 DPR 缩放。
2. 暗牌直接用 `tile_*_dark`，与明牌一一对应；覆盖判定按 design.md 2.3（矩形相交）。
3. 槽位剩 1 格时用 `slot_bar_danger` 做呼吸动画；失败切 `slot_bar_gray`。
4. 按钮/LOGO/牌匾上的文字一律 Canvas fillText（字体栈与字号见 spec/colors.md 第 6 节），资产不内嵌字体。
5. 完整规范见 `assets/spec/colors.md`。

## v1.1 新增资产用法（R-101 / R-102 / R-104，给 H5游戏研发）

> 版式坐标以 `docs/ued-spec.md` v1.4 §11.1/§11.4/§11.6 为准，本节省略重复。全部为新增文件，不改动 v1 任何既有资产（旧文件字节不变）。

### 建议的 manifest 新增键

```js
// 每日挑战 / 成就入口图标
m.icon_daily   = 'icons/icon_daily.png';
m.icon_trophy  = 'icons/icon_trophy.png';
// 成就徽章：badge_<成就ID>（解锁态）与 badge_<成就ID>_locked（锁定态）
// 成就 ID：a_first_win, a_level10, a_pure3, a_all_star, a_rescue, a_combo5, a_daily3
m['badge_' + id]        = 'achievements/badge_' + id + '.png';
m['badge_' + id + '_locked'] = 'achievements/badge_' + id + '_locked.png';
// 分享卡底板
m.share_bg = 'backgrounds/share_bg.png';
```

### 1. 每日挑战入口图标 `icon_daily`（96×96 逻辑，@2x 192×192）
- 图形：暖橙圆角方块（立体底边）+ 白日历页 + 莓红表头 + 装订环 + 金星的「日历+星」，与关卡圆钮（数字圆钮）区分明显。
- 用法（ued-spec §11.1 每日挑战卡）：卡片左侧 88×88 绘制——`drawImage(assets.icon_daily, 56, 872 + shift, 88, 88)`（或按你的布局变量）；透明底，直接叠在卡片白底上。

### 2. 成就入口图标 `icon_trophy`（96×96 逻辑，@2x 192×192）
- 图形：暖橙 `#FF9F43` 奖杯（透明底），用于 S1 左上「成就」胶囊按钮内容区（ued-spec §11.1：奖杯/徽章图标 32×32，x+14 垂直居中）。

### 3. 7 枚成就徽章 `achievements/badge_<成就ID>.png`（96×96 逻辑，@2x 192×192）
- 统一 12 瓣花边圆盘底座，每枚按成就含义配色与中心图案：

| 顺序 | 成就 ID | 名称 | 徽章色 | 中心图案 |
| --- | --- | --- | --- | --- |
| 1 | `a_first_win` | 初次启程 | 绿 `#6BCB77` | 金色小旗 |
| 2 | `a_level10` | 星球通关者 | 紫 `#9B5DE5` | 蓝色星球 + 轨道 + 星 |
| 3 | `a_pure3` | 零道具三星 | 青 `#00BBF9` | 三颗金星 |
| 4 | `a_all_star` | 全三星收藏家 | 金 `#FFC93C` | 紫色皇冠 + 金星 |
| 5 | `a_rescue` | 绝处逢生 | 莓红 `#FF6B6B` | 救生圈 |
| 6 | `a_combo5` | 五连消 | 暖橙 `#FF9F43` | 闪电 + 5 颗彩点 |
| 7 | `a_daily3` | 打卡三天 | 粉 `#F15BB5` | 日历 + 三颗金星 |

- **解锁态** `badge_<id>.png`：原图直接画（成就面板单元格 (x+16, y+16) 96×96；解锁提示条左侧 56×56 也用解锁态）。
- **锁定态** `badge_<id>_locked.png`：**已预烘焙「灰度 + 60% 不透明」**（对应 ued-spec §11.6「徽章灰度/60% 不透明」），直接按 96×96 绘制即可——**不要再叠灰度或 globalAlpha**（否则会二次变淡）。如需更淡可自行调 globalAlpha。
- 单元格右下角 28×28 解锁/锁定角标、文字、条件文案均由研发端绘制（ued-spec §11.6）。
- `_locked.svg` 仅作母版（`feColorMatrix` 去饱和 + opacity 0.6），H5 端用 PNG 即可。

### 4. 分享卡底板 `backgrounds/share_bg.png`（逻辑 750×1000，@2x 1500×2000）
- 已按 ued-spec §11.4「分享图版式」预绘全部**图形元素**（与文字无关）：
  - 渐变底 `#FFF6E9 → #FFE8CC`；
  - 顶部装饰星 2 颗（28×28 `#FFD93D`，位于 (95,150)、(655,150)）与橙色短横线 120×6（y=214，`#FF9F43`）；
  - 主体信息卡 (48,300,654,560) 圆角 32，`rgba(255,255,255,0.72)` + 2px `#EADFCF` 描边；
  - 底部 8 个图案色小形状行（24×24、间距 18、居中 y=902、opacity 0.5）；
  - 四角低透明轻装饰（均在安全边距 x 48..702 / y 40..960 内，不占文字区）。
- **不含**：LOGO 文字、模式行、星组、数据行、底部小字（全部由研发端 `fillText`/绘星叠加；星组可直接用 `star_full`/`star_empty` 或用形状绘制，口径见 ued-spec §11.4）。
- 用法：离屏 Canvas 750×1000 上 `ctx.drawImage(assets.share_bg, 0, 0, 750, 1000)` 铺底（@2x 源图按 750×1000 目标尺寸绘制即可），再叠文字与星组，`toDataURL('image/jpeg', 0.92)` 导出。
- SVG 母版同逻辑尺寸（750×1000）。

### 5. 可复现性
- 新增资产全部由 `assets/gen/generate_assets.py` 内新增的矢量操作渲染器生成（同一套操作同时输出 PNG@2x 与 SVG）；重跑脚本后 v1 旧资产字节不变。
- 有调整需求（换色/改形/加图案）：改脚本后重跑，勿手改资产文件。

## v1.2 视觉奖励 MVP：「星夜」主题皮肤（`assets/skins/starry/`，待验收）

> 依据 `docs/visual-rewards-validation.md` §2.2/§2.4/§4.2/§10（owner 2026-12-20 批准「效果优先、先 MVP 验证」）。**独立预览稿：在分支 `Tinyblur/visual-rewards-mvp-art` 提交，未合入 main；不改任何默认资产/表现/游戏逻辑。**

- **设计说明与研发接入（先读）**：`assets/skins/starry/README.md`（配色、8 图案区分、可读性指标、VFX 色板与 `fx.js` 对接点、换肤方式、预算、待办）。
- **机器可读**：`assets/skins/starry/skin.json`（`patterns` 色板/文件映射、`boardBg`、`vfx` 色板与参数、解锁映射建议 `tile_starry`＝通关第 10 关）。
- **对比预览**：v2 图案验收主图 `assets/preview/preview_tile_motifs_v2.png`（默认几何 vs 星夜 v2 徽记全对照明/暗、2× 单牌放大、54×72 / 36×48 小尺寸、真实槽位栏 1:1、实机截图、指标/预算）+ 实机截图 `assets/preview/shot_starry_motifs_v2.jpg`；v1 基线海报 `preview_visual_rewards.png` + `shot_default.jpg` / `shot_starry.jpg` 保留。
- **资产**：`pieces/` 16 张（8 图案 × 明/暗，72×96 逻辑 @2x，命名与默认一致 `tile_<pattern>{,_dark}.png`；图案造型为 v2 主题徽记：太阳/彗星/卫星/星座/星云/水晶/行星/月，图案 id 与色相一一映射，键名不变）+ `backgrounds/board_bg.png`（710×880，圆角 28，与默认同尺寸）+ `fx/` 8 张（4 粒子 32×32 + 4 彩带 30×18，可选）+ 同名 SVG 母版。
- **预算**：运行期 PNG **139.8KB ≤ 180KB**（v2 徽记牌面 73.9 + 背景 58.0 + VFX 8.0）；SVG 母版/`skin.json`/README/预览图不入运行包。
- **范围**：只换牌面 + 对局背景 + 星夜 VFX（v2 仅换图案造型）；`start_bg` / `share_bg` / 槽位栏 / 按钮 / 图标 / 游戏逻辑均不改（默认 v1/v1.1 资产字节不变；`board_bg`、`fx/`、`vfx` 色板未改）。
- **复现**：`python3 assets/gen/generate_assets.py` →（可选实机截图）`node assets/gen/capture_starry_shots.js --starry-out assets/preview/shot_starry_motifs_v2.jpg` → `python3 assets/gen/generate_motifs_v2_preview.py`（v2 海报）；`generate_starry_preview.py` 为 v1 海报脚本（重跑会渲染当前 v2 牌面）。

## v1.3 第二套主题「晨曦」Dawn（`assets/skins/dawn/`，待验收）

> 依据 `docs/skin-reward-plan.md` §1/§1.1/§1.2 + owner 2026-12-20 批准继续；**独立分支 `Tinyblur/visual-rewards-dawn`，未合 main**；不改默认/星夜资产、不改 `src/` 逻辑、不改活动/官方帖/商店页。

- **设计说明与研发接入（先读）**：`assets/skins/dawn/README.md`（8 徽记语义/轮廓/小尺寸、色板与映射、可读性指标、VFX 色板与接入、换肤方式、预算、待验证项）。
- **机器可读**：`assets/skins/dawn/skin.json`（`patterns` 含 `motif`/`motifName`/`motifDesc` + 色板/文件映射、`boardBg`、`vfx` 色板、解锁映射建议 `dawn`＝通关第 5 关，以产品/owner 最终为准）。
- **对比预览**：`assets/preview/preview_dawn.png`（默认 / 星夜 v2 / 晨曦 三主题 8 图案明暗全对照 + 晨曦 2× 放大 + 54×72 / 36×48 小尺寸 + 真实槽位 1:1 + 实机截图 + 牌堆近景 + 指标/预算 + 晨曦 VFX 示意与色板）；实机截图 `assets/preview/shot_dawn.jpg`（第 8 关同状态）。
- **资产**：`pieces/` 16 张（8 徽记 × 明/暗：日出/热气球/风筝/彩虹/气球/灯塔/飞鸟/云朵；72×96 逻辑 @2x，命名与默认一致 `tile_<pattern>{,_dark}.png`）+ `backgrounds/board_bg.png`（710×880，圆角 28；晨曦天空 + 朝阳 + 云层 + 飞鸟 + 山丘）+ `fx/` 8 张（4 粒子 32×32：日芒/花瓣/云絮/天青火花 + 4 彩带 30×18）+ 同名 SVG 母版。
- **预算**：运行期 PNG **105.8KB ≤ 150KB 目标（上限 180KB）**（牌面 59.1 + 背景 38.6 + VFX 8.0）；SVG 母版/`skin.json`/README/预览图不入运行包。
- **风格**：高亮暖调「纸雕 / 柔光」——奶油金日光牌面 + 暖橘金边 + 桃粉/天青晨曦天空；暗牌暮色紫褐沉色。亮/暗/背景平均亮度 225 / 88 / 172（亮暗比 2.56）。
- **复现**：`python3 assets/gen/generate_assets.py` → `node assets/gen/capture_starry_shots.js --theme dawn --out assets/preview/shot_dawn.jpg` → `python3 assets/gen/generate_dawn_preview.py`。

## v1.4 第三套主题「深海」Abyss（`assets/skins/abyss/`，待验收）

> 依据 `docs/skin-reward-plan.md` §1/§1.1/§1.2 + owner 2026-12-20 批准继续；**独立分支 `Tinyblur/visual-rewards-abyss`，未合 main**；不改默认/星夜/晨曦资产、不改 `src/` 逻辑、不改活动/官方帖/商店页。

- **设计说明与研发接入（先读）**：`assets/skins/abyss/README.md`（8 徽记语义/轮廓/小尺寸、色板与映射、可读性指标、VFX 色板与接入、换肤方式、预算、待验证项）。
- **机器可读**：`assets/skins/abyss/skin.json`（`patterns` 含 `motif`/`motifName`/`motifDesc` + 色板/文件映射、`boardBg`、`vfx` 色板、解锁映射建议 `abyss`＝每日挑战累计打卡 7 天（备选连续 3 天），以产品/owner 最终为准）。
- **对比预览**：`assets/preview/preview_abyss.png`（默认 / 星夜 v2 / 晨曦 / 深海 四主题 8 图案明暗全对照 + 深海 2× 放大 + 54×72 / 36×48 小尺寸 + 真实槽位 1:1 + 实机截图 + 牌堆近景 + 指标/预算 + 深海 VFX 示意与色板）；实机截图 `assets/preview/shot_abyss.jpg`（第 8 关同状态）。
- **资产**：`pieces/` 16 张（8 徽记 × 明/暗：水母/贝壳/船锚/海星/珍珠/珊瑚/气泡/鲸尾；72×96 逻辑 @2x，命名与默认一致 `tile_<pattern>{,_dark}.png`）+ `backgrounds/board_bg.png`（710×880，圆角 28；深海底 + 天光光柱 + 海床/海草 + 珊瑚剪影 + 气泡/珍珠）+ `fx/` 8 张（4 粒子 32×32：水泡/珍珠/水滴/荧光火花 + 4 彩带 30×18）+ 同名 SVG 母版。
- **预算**：运行期 PNG **141.3KB ≤ 150KB 目标（上限 180KB）**（牌面 73.4 + 背景 60.5 + VFX 7.4）；SVG 母版/`skin.json`/README/预览图不入运行包。
- **风格**：深海荧光 / 半透明 / 珠光——深青-宝蓝荧光牌面 + 青绿荧光边 + 珍珠/气泡/水母荧光徽记；暗牌深渊暗青沉色。亮/暗/背景平均亮度 101 / 50 / 36（亮暗比 2.01）。
- **复现**：`python3 assets/gen/generate_assets.py` → `node assets/gen/capture_starry_shots.js --theme abyss --out assets/preview/shot_abyss.jpg` → `python3 assets/gen/generate_abyss_preview.py`。

## v1.5 第四套主题「霓虹」Neon（`assets/skins/neon/`，待验收）

> 依据 `docs/skin-reward-plan.md` §1/§1.1/§1.2 + owner 2026-12-20 批准继续；**独立分支 `Tinyblur/visual-rewards-neon`，未合 main**；不改默认/星夜/晨曦/深海资产、不改 `src/` 逻辑、不改活动/官方帖/商店页。

- **设计说明与研发接入（先读）**：`assets/skins/neon/README.md`（8 徽记语义/轮廓/小尺寸、色板与映射、可读性指标、VFX 色板与接入、换肤方式、预算、发光克制与待验证项）。
- **机器可读**：`assets/skins/neon/skin.json`（`patterns` 含 `motif`/`motifName`/`motifDesc` + 色板/文件映射、`boardBg`、`vfx` 色板、解锁映射建议 `neon`＝单局五连消 `a_combo5`（常驻保底）+ 活动/限时变体储备（须 owner 审核 + 法务复核 + 平台规则核查），以产品/owner 最终为准）。
- **对比预览**：`assets/preview/preview_neon.png`（默认 / 星夜 v2 / 晨曦 / 深海 / 霓虹 五主题 8 图案明暗全对照 + 霓虹 2× 放大 + 54×72 / 36×48 小尺寸 + 真实槽位 1:1 + 实机截图 + 牌堆近景 + 指标/预算 + 霓虹 VFX 示意与色板）；实机截图 `assets/preview/shot_neon.jpg`（第 8 关同状态）。
- **资产**：`pieces/` 16 张（8 徽记 × 明/暗：全息行星/闪电/芯片/像素星/机器人/能量水晶/信号塔/霓虹月；72×96 逻辑 @2x，命名与默认一致 `tile_<pattern>{,_dark}.png`）+ `backgrounds/board_bg.png`（710×880，圆角 28；赛博霓虹夜景 + 透视网格 + 城市剪影 + 电路/像素 + 霓虹边）+ `fx/` 8 张（4 粒子 32×32：闪电/像素/光环/火花 + 4 彩带 30×18）+ 同名 SVG 母版。
- **预算**：运行期 PNG **140.5KB ≤ 150KB 目标（上限 180KB）**（牌面 67.1 + 背景 66.8 + VFX 6.6）；SVG 母版/`skin.json`/README/预览图不入运行包。
- **风格**：霓虹高饱和发光 / 赛博——暗夜紫蓝牌面 + 品红/青双霓虹边 + 全息/像素/电路徽记；暗牌暗夜紫沉色；发光克制（柔紫 flash tint，不闪白）。亮/暗/背景平均亮度 80 / 39 / 21（亮暗比 2.07）。
- **复现**：`python3 assets/gen/generate_assets.py` → `node assets/gen/capture_starry_shots.js --theme neon --out assets/preview/shot_neon.jpg` → `python3 assets/gen/generate_neon_preview.py`。
- **五套主题齐备**：默认 + 星夜（含 v2 徽记）+ 晨曦 + 深海 + 霓虹全套美术资产已完成；后续接入（换肤加载器/主题面板/解锁与旧存档/QA 回归）由研发/UED/QA 串行推进。
