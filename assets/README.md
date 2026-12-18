# 视觉资产（assets/）

《消消星球》v1 全套视觉资产，由游戏美术 bot 维护。**全部程序化自绘，无版权风险**：不使用任何第三方素材，所有图形由 `assets/gen/generate_assets.py` 按参数生成（几何图形 + 参数化配色），脚本入库可复现。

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
| spec/ | colors.md | — | 配色与视觉规范（色板、卡牌/槽位/按钮规范、字体、动效参数） |
| gen/ | generate_assets.py | — | 生成脚本（唯一事实来源） |

## 用法要点（给 H5游戏研发）

1. 逻辑分辨率 750×1334 等比缩放；PNG 为 @2x，绘制时 `drawImage(img, x, y, w/2, h/2)` 或预先按 DPR 缩放。
2. 暗牌直接用 `tile_*_dark`，与明牌一一对应；覆盖判定按 design.md 2.3（矩形相交）。
3. 槽位剩 1 格时用 `slot_bar_danger` 做呼吸动画；失败切 `slot_bar_gray`。
4. 按钮/LOGO/牌匾上的文字一律 Canvas fillText（字体栈与字号见 spec/colors.md 第 6 节），资产不内嵌字体。
5. 完整规范见 `assets/spec/colors.md`。
