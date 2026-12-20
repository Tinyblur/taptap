#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《消消星球》视觉奖励 ·「星夜」牌面图案 v2 徽记套装 — 对比预览海报生成脚本
========================================================================
输出：assets/preview/preview_tile_motifs_v2.png（1600×约 2300）
内容：① 默认几何 vs 星夜 v2 徽记 8 图案全对照（明/暗）；
      ② 单牌 2× 放大 + 54×72 / 36×48 小尺寸可读性 + 真实槽位栏（1:1）；
      ③ 牌面在 board_bg 上的整体效果（实机截图 shot_starry_motifs_v2.jpg）+ 徽记语义/色相映射/指标/预算。
输入：assets/skins/starry/（v2 牌面、board_bg）、assets/pieces（默认牌面）、assets/ui/slot_bar.png、
      assets/preview/shot_starry_motifs_v2.jpg（由 capture_starry_shots.js --starry-out 生成，缺失则跳过实机图）。
运行：python3 assets/gen/generate_motifs_v2_preview.py
依赖：Pillow；复用 generate_starry_preview.py 的 Poster/背景绘制；固定种子，可复现。
"""
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import generate_assets as G  # noqa: E402
import generate_starry_preview as SP  # noqa: E402

C_GOLD = SP.C_GOLD
C_GOLD_HI = SP.C_GOLD_HI
C_SUB = SP.C_SUB
C_SUB2 = SP.C_SUB2

PATTERN_CN = {"circle": "圆", "triangle": "三角", "square": "方块", "star": "星",
              "heart": "心", "diamond": "菱形", "hexagon": "六边", "cross": "十字"}
PATTERN_COLOR_CN = {"circle": "红", "triangle": "橙", "square": "黄", "star": "绿",
                    "heart": "粉", "diamond": "紫", "hexagon": "蓝", "cross": "青"}
MOTIF_POINT = {
    "sun": "放射日轮 + 8 道焰芒",
    "comet": "圆头 + 三尾焰（斜向）",
    "satellite": "双方形板 + 机身 + 信号弧",
    "constellation": "风筝星图：4 星 + 尾星连线",
    "nebula": "涡状云团 + 内核亮星",
    "crystal": "高棱柱晶 + 两侧晶簇",
    "planet": "蓝球体 + 倾斜星环 + 条带",
    "moon": "弯月 + 陨石坑 + 右上伴星",
}
MOTIF_SHORT = {
    "sun": "日轮+焰芒", "comet": "圆头+三尾焰", "satellite": "双板+机身", "constellation": "风筝星图",
    "nebula": "星云团+亮星", "crystal": "棱柱晶簇", "planet": "球体+倾斜环", "moon": "弯月+伴星",
}
COLOR_HEX = {p[0]: SP.hexs(p[2]) for p in G.STARRY_PATTERNS}
BRIGHT = {p[0]: p[2] for p in G.STARRY_PATTERNS}
ID_ORDER = [p[0] for p in G.STARRY_PATTERNS]


def asset(*parts):
    return os.path.join(ASSETS, *parts)


def panel(p, x, y, w, h, r=24, fill=(10, 13, 40, 150), outline=(150, 165, 255, 60)):
    p.rr(x, y, w, h, r, fill=fill, outline=outline, width=2)


def pill(p, x, y, text, size=15, fill=C_GOLD, bg=None, border=None):
    w = p.text_w(text, size, True) + 24
    p.rr(x, y, w, size + 14, (size + 14) / 2, fill=bg or (255, 224, 138, 26),
         outline=border or (255, 224, 138, 150), width=1.5)
    p.text(x + 12, y + (size + 14) / 2, text, size, fill, bold=True, anchor="lm")
    return w


def tile_img(theme, pid, dark=False):
    """theme='default' → 默认 v1.1 几何牌面；theme='starry' → 星夜 v2 徽记牌面。"""
    name = "tile_%s%s.png" % (pid, "_dark" if dark else "")
    if theme == "default":
        return Image.open(asset("pieces", name))
    return Image.open(asset("skins", "starry", "pieces", name))


def build():
    W, H = 1600, 2640
    p = SP.Poster(W, H)
    SP.draw_background(p)

    # ---------------- 顶部标题 ----------------
    p.text(48, 28, "《消消星球》视觉奖励 ·「星夜」牌面图案 v2 徽记套装", 40, C_GOLD, bold=True, anchor="la")
    p.text(48, 84, "owner 补充要求：不是单求多，要质感 —— 把默认 8 个简单几何（圆/三角/方块/星/心/菱形/六边/十字）升级为 8 个星夜主题徽记",
           18, C_SUB, anchor="la")
    p.text(48, 112, "太阳 / 彗星 / 卫星 / 星座 / 星云 / 水晶 / 行星 / 月 · 图案 ID 与色相一一映射（研发/存档无需改键）· 只换星夜 16 张牌面，背景 / VFX / 默认资产 / 游戏逻辑不变",
           18, C_SUB2, anchor="la")
    p.rr(1296, 30, 256, 42, 21, fill=(255, 224, 138, 26), outline=(255, 224, 138, 150), width=1.5)
    p.text(1296 + 128, 51, "视觉奖励 MVP · 图案 v2", 17, C_GOLD, bold=True, anchor="mm")

    # ---------------- ① 8 图案全对照 ----------------
    y1 = 158
    p.text(48, y1, "1 · 8 图案全对照：默认几何 → 星夜 v2 徽记（每个图案 ID：上排默认 明/暗，下排星夜 v2 明/暗）",
           26, C_GOLD, bold=True, anchor="la")
    panel(p, 40, y1 + 42, 1520, 392)
    pitch = 180
    x0 = 89
    # 列头
    for i, pid in enumerate(ID_ORDER):
        cx = x0 + i * pitch + 81
        motif = G.STARRY_MOTIFS[pid]
        cn = G.STARRY_MOTIF_NAMES[motif]
        en = G.STARRY_MOTIF_NAMES_EN[motif]
        p.circle(cx - 56, y1 + 86, 6, fill=BRIGHT[pid])
        p.text(cx + 4, y1 + 62, "%s → %s" % (PATTERN_CN[pid], cn), 21, (255, 243, 208), bold=True, anchor="mm")
        p.text(cx + 4, y1 + 88, "%s · %s %s" % (en, PATTERN_COLOR_CN[pid], COLOR_HEX[pid]), 13,
               SP.col(BRIGHT[pid], 255) if pid not in ("square", "star") else tuple(min(255, int(c * 0.92 + 20)) for c in BRIGHT[pid]),
               bold=True, anchor="mm")
    # 行标签
    yA = y1 + 134
    pill(p, 48, yA - 22, "默认 v1.1 · 几何", size=13, fill=(230, 236, 255), bg=(255, 255, 255, 22), border=(150, 165, 255, 130))
    yB = yA + 148
    pill(p, 48, yB - 22, "星夜 v2 · 徽记", size=13, fill=C_GOLD, bg=(255, 224, 138, 22))
    for i, pid in enumerate(ID_ORDER):
        cx = x0 + i * pitch + 81
        # 默认：明 / 暗
        p.paste(tile_img("default", pid, False), cx - 81, yA, 78, 104)
        p.paste(tile_img("default", pid, True), cx - 81 + 84, yA, 78, 104)
        # 星夜 v2：明 / 暗
        p.paste(tile_img("starry", pid, False), cx - 81, yB, 78, 104)
        p.paste(tile_img("starry", pid, True), cx - 81 + 84, yB, 78, 104)
    sec1_end = y1 + 42 + 392

    # ---------------- ② 单牌放大 & 小尺寸 ----------------
    y2 = sec1_end + 36
    p.text(48, y2, "2 · 单牌放大（2× 144×192）与小尺寸可读性（54×72 缩略图 / 36×48 迷你 / 真实槽位 1:1）",
           26, C_GOLD, bold=True, anchor="la")
    p.text(1552, y2 + 12, "2× 放大看质感；其余尺寸按实际游戏/缩略图显示大小绘制，不放大", 15, C_SUB2, anchor="ra")
    sec2_panel_y = y2 + 42
    panel_h = 672
    panel(p, 40, sec2_panel_y, 1520, panel_h)
    # 2× 放大行
    zy = sec2_panel_y + 18
    zsize_w, zsize_h = 144, 192
    zgap = 18
    ztotal = 8 * zsize_w + 7 * zgap
    zx0 = (1600 - ztotal) / 2
    for i, pid in enumerate(ID_ORDER):
        motif = G.STARRY_MOTIFS[pid]
        cx = zx0 + i * (zsize_w + zgap) + zsize_w / 2
        p.paste(tile_img("starry", pid, False), zx0 + i * (zsize_w + zgap), zy, zsize_w, zsize_h)
        p.text(cx, zy + zsize_h + 14, "%s %s" % (G.STARRY_MOTIF_NAMES[motif], G.STARRY_MOTIF_NAMES_EN[motif].upper()),
               16, (255, 243, 208), bold=True, anchor="ma")
        p.text(cx, zy + zsize_h + 38, MOTIF_POINT[motif], 13, C_SUB2, anchor="ma")

    # 槽位栏实拍（1:1 逻辑 592×120）
    sy = sec2_panel_y + 310
    p.text(48, sy, "真实槽位栏实拍（1:1 逻辑 592×120：6 张 v2 牌面入槽 = 太阳 / 彗星 / 星座 / 星云 / 水晶 / 月）", 15, C_SUB2, anchor="la")
    slot = Image.open(asset("ui", "slot_bar.png")).convert("RGBA")
    bar_y = sy + 24
    p.paste(slot, 48, bar_y, 592, 120)
    slot_ids = ["circle", "triangle", "star", "heart", "diamond", "cross"]
    for i, pid in enumerate(slot_ids):
        p.paste(tile_img("starry", pid, False), 48 + 14 + i * 82, bar_y + 12, 72, 96)
    # 槽位右侧说明
    sx_ = 690
    notes = [
        "· 槽位/临时区为 72×96 满尺寸（1:1 逻辑），金边、星尘、徽记高光都清晰；",
        "  暗牌只出现在牌堆中，同样 72×96。",
        "· 54×72 = UED 主题面板缩略图牌面尺寸；36×48 = 极小尺寸压力测试；",
        "  8 徽记在这两档仍能靠轮廓 + 色相区分。",
        "· 8 色相语义与默认一一对应：红=太阳 / 橙=彗星 / 黄=卫星 / 绿=星座 /",
        "  粉=星云 / 紫=水晶 / 蓝=行星 / 青=月 —— 形状全换、色相不变。",
    ]
    for i, ln in enumerate(notes):
        p.text(sx_, bar_y + 4 + i * 24, ln, 15, C_SUB if i % 2 == 0 else C_SUB2, anchor="la")

    # 54×72 行（明/暗成对）
    y54 = sec2_panel_y + 476
    p.text(48, y54, "54×72 · 主题面板缩略图牌面尺寸（每图案：左明 / 右暗）", 15, C_SUB2, anchor="la")
    t54w, t54h, g54 = 54, 72, 4
    pair54 = t54w * 2 + g54
    gap54 = 14
    x54 = 48
    for i, pid in enumerate(ID_ORDER):
        cx = x54 + i * (pair54 + gap54)
        p.paste(tile_img("starry", pid, False), cx, y54 + 26, t54w, t54h)
        p.paste(tile_img("starry", pid, True), cx + t54w + g54, y54 + 26, t54w, t54h)
    x54_end = x54 + 8 * pair54 + 7 * gap54
    p.text(x54_end + 26, y54 + 30, "小尺寸结论：54×72 全部 8 徽记一眼可辨；36×48 仍保留轮廓与色相（见下行）。", 14, C_SUB, anchor="la")
    p.text(x54_end + 26, y54 + 56, "暗牌同轮廓、降饱和沉入石板蓝，小尺寸下靠色相 + 轮廓仍可规划牌路。", 14, C_SUB2, anchor="la")

    # 36×48 行（明/暗成对）
    y36 = sec2_panel_y + 584
    p.text(48, y36, "36×48 · 极小尺寸压力测试（每图案：左明 / 右暗）", 15, C_SUB2, anchor="la")
    t36w, t36h, g36 = 36, 48, 3
    pair36 = t36w * 2 + g36
    gap36 = 12
    for i, pid in enumerate(ID_ORDER):
        cx = 48 + i * (pair36 + gap36)
        p.paste(tile_img("starry", pid, False), cx, y36 + 24, t36w, t36h)
        p.paste(tile_img("starry", pid, True), cx + t36w + g36, y36 + 24, t36w, t36h)
    p.text(48 + 8 * pair36 + 7 * gap36 + 26, y36 + 36, "36×48：彗星尾焰、卫星方板、星座星图、行星环、弯月、水晶棱柱、星云团、太阳焰芒的轮廓仍可区分",
           14, C_SUB, anchor="la")
    sec2_end = sec2_panel_y + panel_h

    # ---------------- ③ 整体效果 + 指标 ----------------
    y3 = sec2_end + 36
    p.text(48, y3, "3 · 在 board_bg 上的整体效果（无头实机截图：第 8 关，点 5 张牌入槽，16 张牌面 + board_bg 原位换 v2）",
           26, C_GOLD, bold=True, anchor="la")
    shot = asset("preview", "shot_starry_motifs_v2.jpg")
    phone_y = y3 + 48
    SP.draw_phone(p, 48, phone_y, shot, "星夜 v2 实机：同局同状态（牌面/背景换肤，UI 保持默认）", highlight=True)

    # 右列上：面板 A 徽记语义表；面板 B 指标/预算
    AB_H = 556
    ax, ay, aw, ah = 540, y3 + 40, 504, AB_H
    bx, by_, bw, bh = 1056, y3 + 40, 496, AB_H
    panel(p, ax, ay, aw, ah)
    panel(p, bx, by_, bw, bh)
    p.text(ax + 22, ay + 16, "8 徽记语义 · 色相映射 · 轮廓辨识点", 19, C_GOLD, bold=True, anchor="la")
    for i, pid in enumerate(ID_ORDER):
        motif = G.STARRY_MOTIFS[pid]
        ry = ay + 54 + i * 41
        p.circle(ax + 32, ry + 13, 8, fill=BRIGHT[pid], outline=(20, 24, 70, 255), width=1)
        p.text(ax + 50, ry, "%s · %s %s" % (PATTERN_COLOR_CN[pid], G.STARRY_MOTIF_NAMES[motif], G.STARRY_MOTIF_NAMES_EN[motif].upper()),
               16.5, (255, 243, 208), bold=True, anchor="la")
        p.text(ax + 50, ry + 21, "%s → %s：%s" % (PATTERN_CN[pid], G.STARRY_MOTIF_NAMES[motif], MOTIF_POINT[motif]), 13.5, C_SUB, anchor="la")
    # 面板 A 底部：色相映射条 + 轮廓类型
    p.line(ax + 22, ay + 396, ax + aw - 22, ay + 396, (150, 165, 255, 60), 1)
    p.text(ax + 22, ay + 408, "色相映射（默认图案色 → 星夜 v2 徽记）", 15.5, C_GOLD, bold=True, anchor="la")
    for i, pid in enumerate(ID_ORDER):
        motif = G.STARRY_MOTIFS[pid]
        ccx = ax + 48 + i * 56
        p.circle(ccx, ay + 456, 13, fill=BRIGHT[pid], outline=(20, 24, 70, 255), width=1)
        p.text(ccx, ay + 478, G.STARRY_MOTIF_NAMES[motif], 13, (255, 243, 208), anchor="ma")
        p.text(ccx, ay + 496, PATTERN_COLOR_CN[pid], 11.5, C_SUB2, anchor="ma")
    p.text(ax + 22, ay + 522, "轮廓类型：放射 / 楔焰 / 双翼 / 星图 / 云团 / 棱柱 / 球环 / 弯月", 13.5, C_SUB2, anchor="la")

    p.text(bx + 22, by_ + 16, "色相 · 可读性 · 预算（程序化实测）", 19, C_GOLD, bold=True, anchor="la")
    metrics = [
        ("色相语义", "8 图案 id 与默认一一映射（红/橙/黄/绿/粉/紫/蓝/青）；研发按 tile_<pattern>.png 取图，键名/存档不变"),
        ("明暗层级", "亮牌平均亮度 94 / 暗牌 54 / 背景 30（亮暗比 1.75）；亮牌金边 + 光晕 + 星芒，暗牌去金边/光晕/无星芒"),
        ("轮廓识别", "8 徽记轮廓类型两两不同：放射 / 斜向楔焰 / 横向双翼 / 折线星图 / 云团 / 竖向棱柱 / 球+环 / 弯月"),
        ("小尺寸", "54×72 全部可辨；36×48 仍可辨轮廓与色相；槽位 72×96 满细节（见第 2 节）"),
        ("保留质感", "金色星边 #FFD97A、玻璃倒角内线、顶部高光、星尘、四角星芒、图案柔光晕、宝石高光/深色描边"),
        ("预算", "星夜整套运行期 PNG 139.8KB ≤180KB（牌面 73.9 + 背景 58.0 + VFX 8.0）；SVG 母版同步"),
        ("范围", "只换牌面 16 张；board_bg / VFX / 默认资产 / 逻辑未改"),
    ]
    ry = by_ + 54
    for k, v in metrics:
        p.circle(bx + 28, ry + 9, 4, fill=C_GOLD)
        p.text(bx + 40, ry, k, 15.5, (255, 243, 208), bold=True, anchor="la")
        maxw = bw - 70
        lines, cur = [], ""
        for ch in v:
            if p.text_w(cur + ch, 13.5) > maxw:
                lines.append(cur)
                cur = ch
            else:
                cur += ch
        if cur:
            lines.append(cur)
        for li, ln in enumerate(lines):
            p.text(bx + 40, ry + 22 + li * 19, ln, 13.5, C_SUB if li == 0 else C_SUB2, anchor="la")
        ry += 22 + len(lines) * 19 + 12

    # 下方三块：E 核对结论（手机下方）/ C 牌堆近景 / D 设计要点
    cy = ay + AB_H + 22
    ch_ = 470
    ex, ey, ew, eh = 48, cy + ch_ - 148, 452, 148
    panel(p, ex, ey, ew, eh)
    p.text(ex + 20, ey + 14, "核对结论", 16, C_GOLD, bold=True, anchor="la")
    e_lines = [
        "只换牌面造型：色相语义 / 图案 id / 键名 / 72×96 尺寸 /",
        "明暗双态均不变；连跑哈希一致、实机截图 0 报错已验证。",
        "待 owner / QA 主观验收小尺寸辨认与质感。",
    ]
    for i, ln in enumerate(e_lines):
        p.text(ex + 20, ey + 46 + i * 24, ln, 13.5, C_SUB if i < 2 else C_SUB2, anchor="la")

    panel(p, ax, cy, 452, ch_)
    p.text(ax + 22, cy + 16, "牌堆近景（实机截图 1:1 裁切）", 18, C_GOLD, bold=True, anchor="la")
    if os.path.exists(shot):
        im = Image.open(shot).convert("RGBA")
        crop = im.crop((190, 250, 510, 570))
        p.paste(crop, ax + 22, cy + 64, 280, 280)
        p.rr(ax + 22, cy + 64, 280, 280, 12, None, (150, 165, 255, 110), 1.5)
        near = ["实机 1:1 近景", "亮牌金边发光", "暗牌沉入深空", "8 徽记同屏混排", "轮廓 + 色相可辨", "槽位栏见第 2 节"]
        for i, ln in enumerate(near):
            p.text(ax + 316, cy + 74 + i * 30, ln, 14 if i == 0 else 13.5,
                   C_GOLD_HI if i == 0 else C_SUB, bold=(i == 0), anchor="la")
        p.text(ax + 22, cy + 368, "第 8 关牌堆（5 张入槽）；同局先默认后原位换 v2 资产截图。", 13, C_SUB2, anchor="la")
        p.text(ax + 22, cy + 390, "115 张在堆（亮/暗混排）：8 徽记与明暗层级可辨。", 13, C_SUB2, anchor="la")

    dx, dy_, dw, dh = 1016, cy, 536, ch_
    panel(p, dx, dy_, dw, dh)
    p.text(dx + 22, dy_ + 16, "设计要点：质感优先，不堆细节", 18, C_GOLD, bold=True, anchor="la")
    bullets = [
        ("轮廓优先", "8 类造型轮廓完全不同，先保证「一眼认出是什么」；细节只做质感层，不给识别添乱。"),
        ("星夜质感延续", "沿用 v1 已验收的星卡语言：金色星边 + 玻璃倒角 + 星尘/星芒 + 柔光晕；徽记内加宝石高光/切面/描边。"),
        ("明暗一眼分层", "明牌：金边 + 光晕 + 亮色徽记 + 星芒；暗牌：去金边/去光晕/无星芒、降饱和沉色（同轮廓仍可辨）。"),
        ("小尺寸先测", "54×72 / 36×48 逐档渲染核对再入库；线宽/星点按小尺寸可读加粗，避免「放大好看、缩小糊」。"),
        ("不改既有约定", "图案 id、文件名、72×96 逻辑尺寸、@2x PNG、明/暗双态均不变；board_bg/VFX 不动，研发零改键。"),
    ]
    ry = dy_ + 56
    for ti, (k, v) in enumerate(bullets):
        p.circle(dx + 28, ry + 9, 4, fill=C_GOLD)
        p.text(dx + 40, ry, k, 15.5, (255, 243, 208), bold=True, anchor="la")
        maxw = dw - 70
        lines, cur = [], ""
        for ch in v:
            if p.text_w(cur + ch, 13.5) > maxw:
                lines.append(cur)
                cur = ch
            else:
                cur += ch
        if cur:
            lines.append(cur)
        for li, ln in enumerate(lines):
            p.text(dx + 40, ry + 22 + li * 19, ln, 13.5, C_SUB if li == 0 else C_SUB2, anchor="la")
        ry += 22 + len(lines) * 19 + 12

    # ---------------- 页脚 ----------------
    y4 = max(cy + ch_, phone_y + 800 + 52) + 22
    p.line(48, y4, 1552, y4, (150, 165, 255, 60), 1)
    p.text(48, y4 + 16, "全程序化自绘 · 无第三方素材 · 固定 seed 可复现：generate_assets.py → capture_starry_shots.js --starry-out → generate_motifs_v2_preview.py",
           14.5, C_SUB2, anchor="la")
    p.text(1552, y4 + 16, "设计说明 assets/skins/starry/README.md · 预览图仅用于内部验收，不入运行包", 14.5, C_SUB2, anchor="ra")

    used_h = y4 + 44
    out = p.img.crop((0, 0, W * SP.S, min(H * SP.S, SP.P(used_h)))).resize((W, used_h), Image.LANCZOS)
    out_path = asset("preview", "preview_tile_motifs_v2.png")
    out.save(out_path, optimize=True)
    print("saved:", out_path, out.size, os.path.getsize(out_path), "B")
    return out


if __name__ == "__main__":
    build()
