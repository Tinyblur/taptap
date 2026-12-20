#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《消消星球》视觉奖励 · 第四套主题「霓虹」Neon — 对比预览海报生成脚本
========================================================================
输出：assets/preview/preview_neon.png（1600×约 3250）
内容：① 默认几何 / 星夜 v2 / 晨曦 Dawn / 深海 Abyss / 霓虹 Neon 8 图案×明暗 五主题全对照；
      ② 霓虹单牌 2× 放大 + 54×72 / 36×48 小尺寸 + 真实槽位栏 1:1；
      ③ 实机整体效果（shot_neon.jpg，第 8 关）+ 8 徽记语义/色相映射/风格差异/指标/预算；
      ④ 霓虹 VFX 色板与特效示意。
输入：assets/skins/neon/（牌面/背景/fx/skin.json）、assets/skins/{starry,dawn,abyss}/、assets/pieces、
      assets/ui/slot_bar.png、assets/preview/shot_neon.jpg（capture_starry_shots.js --theme neon --out 生成）。
运行：python3 assets/gen/generate_neon_preview.py
依赖：Pillow；复用 generate_starry_preview.py 的 Poster/背景绘制；固定种子，可复现。
"""
import math
import os
import sys

from PIL import Image, ImageDraw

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
NEON_POINT = {
    "holo": "球体 + 全息网格 + 轨道环",
    "bolt": "折线闪电 + 电弧火花",
    "chip": "切角芯片 + 12 引脚",
    "pixelstar": "7×7 像素块五角星",
    "robot": "方头 + 天线 + 发光眼",
    "crystal": "棱柱主晶 + 侧晶片",
    "tower": "A 字塔架 + 三层信号弧",
    "moon": "月牙 + 霓虹弧 + 小星",
}
NEON_DESC = {
    "holo": "球体 + 全息经纬网格 + 扫描亮线 + 倾斜轨道环",
    "bolt": "折线闪电主体 + 内亮面 + 两侧电弧火花",
    "chip": "切角芯片主体 + 四边 12 引脚 + 内框/核心 + 角部焊点",
    "pixelstar": "7×7 像素块拼出的五角星 + 中心亮块 + 漂浮像素点",
    "robot": "方头机器人 + 天线球 + 双耳 + 发光眼 + 肩甲",
    "crystal": "六边棱柱主晶（亮暗切面）+ 能量折线 + 侧晶片",
    "tower": "A 字桁架塔身 + 平台/天线 + 顶灯 + 左右三层信号弧",
    "moon": "月牙（缺口朝右）+ 扫过的霓虹弧 + 小星/像素点",
}
NEON_BRIGHT = {p[0]: p[2] for p in G.NEON_PATTERNS}
ID_ORDER = [p[0] for p in G.NEON_PATTERNS]


def asset(*parts):
    return os.path.join(ASSETS, *parts)


def tile_img(theme, pid, dark=False):
    name = "tile_%s%s.png" % (pid, "_dark" if dark else "")
    if theme == "default":
        return Image.open(asset("pieces", name))
    return Image.open(asset("skins", theme, "pieces", name))


def panel(p, x, y, w, h, r=24, fill=(10, 13, 40, 150), outline=(150, 165, 255, 60)):
    p.rr(x, y, w, h, r, fill=fill, outline=outline, width=2)


def pill(p, x, y, text, size=13, fill=C_GOLD, bg=(255, 224, 138, 22), border=(255, 224, 138, 150)):
    w = p.text_w(text, size, True) + 24
    p.rr(x, y, w, size + 14, (size + 14) / 2, fill=bg, outline=border, width=1.5)
    p.text(x + 12, y + (size + 14) / 2, text, size, fill, bold=True, anchor="lm")
    return w


def wrap(p, v, maxw, size=13.5):
    lines, cur = [], ""
    for ch in v:
        if p.text_w(cur + ch, size) > maxw:
            lines.append(cur)
            cur = ch
        else:
            cur += ch
    if cur:
        lines.append(cur)
    return lines


def tint_white(im, tint):
    return SP.tint_white(im, tint)


def draw_neon_vfx_panel(p, x, y, w, h):
    """霓虹 VFX 示意面板（消除瞬间：青/品红双环 + 柔紫闪光 + 闪电/像素/光环/火花粒子 + 黄字紫描边连消字 + 霓虹彩带）。"""
    r = 22
    board = Image.open(asset("skins/neon/backgrounds/board_bg.png")).convert("RGBA").resize((SP.P(w), SP.P(h)), Image.LANCZOS)
    mask = Image.new("L", (SP.P(w), SP.P(h)), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, SP.P(w) - 1, SP.P(h) - 1], radius=SP.P(r), fill=255)
    board.putalpha(mask)
    p.img.alpha_composite(board, (SP.P(x), SP.P(y)))
    p.d = ImageDraw.Draw(p.img)
    p.rr(x, y, w, h, r, None, (255, 120, 228, 190), 2)
    ax, ay = x + 210, y + 100

    def ring_layer(dl, _l):
        for i in range(28, 0, -1):
            tt = i / 28
            aa = int(58 * (1 - tt) ** 2)
            rr_ = 82 * tt
            dl.ellipse([SP.P(ax - rr_), SP.P(ay - rr_), SP.P(ax + rr_), SP.P(ay + rr_)], fill=SP.col((200, 120, 255), aa))
        dl.ellipse([SP.P(ax - 56), SP.P(ay - 56), SP.P(ax + 56), SP.P(ay + 56)], outline=SP.col((61, 245, 255), 240), width=SP.P(5))
        dl.ellipse([SP.P(ax - 78), SP.P(ay - 78), SP.P(ax + 78), SP.P(ay + 78)], outline=SP.col((255, 79, 216), 195), width=SP.P(3))
        dl.ellipse([SP.P(ax - 96), SP.P(ay - 96), SP.P(ax + 96), SP.P(ay + 96)], outline=SP.col((61, 245, 255), 70), width=SP.P(2))
    p.blend(ring_layer)
    t = Image.open(asset("skins/neon/pieces/tile_circle.png"))
    for offx, offy, rot, al in [(-13, -10, -9, 235), (12, 7, 7, 235), (0, 0, 0, 255)]:
        p.paste_center(t, ax + offx, ay + offy, 58, 77, rot=rot, alpha=al)
    p.paste_center(tint_white(Image.open(asset("fx", "flash.png")), (237, 228, 255)), ax, ay, 168, 168, alpha=195)
    parts = [("particle_spark", 34, -90), ("particle_bolt", 34, -38), ("particle_pixel", 30, 12),
             ("particle_ring", 30, 60), ("particle_spark", 30, 108), ("particle_pixel", 26, 156),
             ("particle_bolt", 28, 204), ("particle_ring", 26, 250), ("particle_spark", 30, 298),
             ("particle_pixel", 24, 344), ("particle_bolt", 22, 30), ("particle_ring", 22, 134),
             ("particle_spark", 20, 230), ("particle_pixel", 20, 322)]
    for i, (nm, sz, ang) in enumerate(parts):
        dist = 42 + (i % 4) * 14 + (8 if i > 8 else 0)
        a = math.radians(ang)
        px_, py_ = ax + dist * math.cos(a), ay + dist * math.sin(a) * 0.92
        im = Image.open(asset("skins/neon/fx", nm + ".png"))
        p.paste_center(im, px_, py_, sz, sz, alpha=245)
    p.text(x + 556, y + 78, "连消 ×5", 42, (255, 232, 59), bold=True, anchor="mm", stroke=5, stroke_fill=(58, 10, 110))
    conf = [(600, 150, 36, 22, 24), (668, 132, 40, 24, -32), (706, 178, 34, 20, 62),
            (640, 196, 36, 22, -18), (560, 188, 30, 18, 40), (700, 106, 30, 18, -48)]
    for i, (dx_, dy_, cw, ch, rot) in enumerate(conf):
        im = Image.open(asset("skins/neon/fx", "confetti_%d.png" % (i % 4 + 1)))
        p.paste_center(im, x + dx_, y + dy_, cw, ch, rot=rot, alpha=245)
    for sx_, sy_, ss in [(x + 690, y + 40, 7), (x + 640, y + 176, 6), (x + 712, y + 208, 5), (x + 612, y + 26, 5)]:
        p.star4(sx_, sy_, ss, SP.col((160, 250, 255), 240))
    p.text(x + 22, y + h - 18, "霓虹 VFX：闪电/像素/光环/火花粒子 + 青品红双环冲击 + 柔紫闪光 + 黄字紫描边连消字 + 霓虹彩带",
           15, (244, 240, 255), anchor="lm")


def build():
    W, H = 1600, 3320
    p = SP.Poster(W, H)
    SP.draw_background(p)

    # ---------------- 顶部标题 ----------------
    p.text(48, 26, "《消消星球》视觉奖励 · 第四套主题「霓虹」Neon 全套资产", 40, C_GOLD, bold=True, anchor="la")
    p.text(48, 82, "紫 / 青 / 品红霓虹发光 · 赛博霓虹夜景（与星夜深空、晨曦奶油纸雕、深海荧光珠光形成第四种明显差异化质感；发光克制不刺眼）",
           18, C_SUB, anchor="la")
    p.text(48, 110, "全息行星 / 闪电 / 芯片 / 像素星 / 机器人 / 能量水晶 / 信号塔 / 霓虹月 · 图案 id / 色相 / 键名不变（红=circle…青=cross）· 整套 = 16 牌面 + board_bg + VFX",
           17.5, C_SUB2, anchor="la")
    p.rr(1288, 30, 264, 42, 21, fill=(255, 224, 138, 26), outline=(255, 224, 138, 150), width=1.5)
    p.text(1288 + 132, 51, "第四套主题 · 五套齐备", 17, C_GOLD, bold=True, anchor="mm")

    # ---------------- ① 五主题 8 图案全对照 ----------------
    y1 = 156
    p.text(48, y1, "1 · 8 图案 × 5 主题全对照：默认 / 星夜 v2 / 晨曦 / 深海 / 霓虹（每主题每图案：左明 / 右暗，8 色相 key 一一对应）",
           26, C_GOLD, bold=True, anchor="la")
    panel(p, 40, y1 + 42, 1520, 776)
    pitch = 180
    x0 = 89
    for i, pid in enumerate(ID_ORDER):
        cx = x0 + i * pitch + 81
        nm = G.NEON_MOTIFS[pid]
        sm = G.STARRY_MOTIFS[pid]
        dm = G.DAWN_MOTIFS[pid]
        am = G.ABYSS_MOTIFS[pid]
        p.circle(cx - 48, y1 + 68, 6, fill=NEON_BRIGHT[pid])
        p.text(cx + 6, y1 + 58, "%s · %s" % (PATTERN_CN[pid], PATTERN_COLOR_CN[pid]), 19, (255, 243, 208), bold=True, anchor="mm")
        p.text(cx + 6, y1 + 81, "星夜 %s／晨曦 %s" % (G.STARRY_MOTIF_NAMES[sm], G.DAWN_MOTIF_NAMES[dm]), 10.8, C_SUB2, anchor="mm")
        p.text(cx + 6, y1 + 98, "深海 %s／霓虹 %s" % (G.ABYSS_MOTIF_NAMES[am], G.NEON_MOTIF_NAMES[nm]), 10.8, C_SUB2, anchor="mm")
    rows = [
        ("默认 v1.1 · 几何", "default", (230, 236, 255), (255, 255, 255, 22), (150, 165, 255, 130)),
        ("星夜 v2 · 徽记", "starry", C_GOLD, (255, 224, 138, 22), (255, 224, 138, 150)),
        ("晨曦 Dawn · 徽记", "dawn", (255, 240, 214), (255, 204, 140, 26), (255, 204, 140, 190)),
        ("深海 Abyss · 徽记", "abyss", (190, 246, 250), (127, 240, 245, 22), (127, 240, 245, 170)),
        ("霓虹 Neon · 徽记", "neon", (255, 200, 244), (255, 79, 216, 24), (255, 79, 216, 190)),
    ]
    for ri, (label, theme, lcol, bg, bd) in enumerate(rows):
        ry = y1 + 142 + ri * 138
        pill(p, 48, ry - 30, label, size=13, fill=lcol, bg=bg, border=bd)
        for i, pid in enumerate(ID_ORDER):
            cx = x0 + i * pitch + 81
            p.paste(tile_img(theme, pid, False), cx - 81, ry, 78, 104)
            p.paste(tile_img(theme, pid, True), cx - 81 + 84, ry, 78, 104)
    sec1_end = y1 + 42 + 776

    # ---------------- ② 单牌放大 & 小尺寸 ----------------
    y2 = sec1_end + 34
    p.text(48, y2, "2 · 霓虹单牌 2× 放大（144×192）与小尺寸可读性（54×72 缩略图 / 36×48 迷你 / 真实槽位栏 1:1）",
           26, C_GOLD, bold=True, anchor="la")
    p.text(1552, y2 + 12, "2× 放大看质感；其余按实际游戏/缩略图显示大小绘制，不放大", 15, C_SUB2, anchor="ra")
    sec2_panel_y = y2 + 42
    panel_h = 664
    panel(p, 40, sec2_panel_y, 1520, panel_h)
    zy = sec2_panel_y + 18
    zw, zh, zgap = 144, 192, 18
    zx0 = (W - (8 * zw + 7 * zgap)) / 2
    for i, pid in enumerate(ID_ORDER):
        nm = G.NEON_MOTIFS[pid]
        cx = zx0 + i * (zw + zgap) + zw / 2
        p.paste(tile_img("neon", pid, False), zx0 + i * (zw + zgap), zy, zw, zh)
        p.text(cx, zy + zh + 14, "%s %s" % (G.NEON_MOTIF_NAMES[nm], G.NEON_MOTIF_NAMES_EN[nm].upper()), 16, (255, 243, 208), bold=True, anchor="ma")
        p.text(cx, zy + zh + 38, NEON_POINT[nm], 13, C_SUB2, anchor="ma")
    # 槽位栏 1:1
    sy = zy + zh + 76
    p.text(48, sy, "真实槽位栏实拍（1:1 逻辑 592×120：6 张霓虹牌面入槽 = 全息行星 / 闪电 / 芯片 / 像素星 / 机器人 / 霓虹月）", 15, C_SUB2, anchor="la")
    slot = Image.open(asset("ui", "slot_bar.png")).convert("RGBA")
    bar_y = sy + 24
    p.paste(slot, 48, bar_y, 592, 120)
    for i, pid in enumerate(["circle", "triangle", "square", "star", "heart", "cross"]):
        p.paste(tile_img("neon", pid, False), 48 + 14 + i * 82, bar_y + 12, 72, 96)
    notes = [
        "· 槽位/临时区为 72×96 满尺寸（1:1 逻辑）：品红/青双霓虹边、荧光尘埃、像素/霓虹星芒清晰；",
        "  暗牌只出现在牌堆中，同样 72×96。",
        "· 54×72 = UED 主题面板缩略图牌面尺寸；36×48 = 极小尺寸压力测试；",
        "  8 徽记在这两档仍能靠轮廓 + 色相区分。",
        "· 8 色相语义与默认/星夜/晨曦/深海一一对应：红=全息行星 / 橙=闪电 / 黄=芯片 / 绿=像素星 /",
        "  粉=机器人 / 紫=能量水晶 / 蓝=信号塔 / 青=霓虹月 —— 形状全换、色相不变。",
    ]
    for i, ln in enumerate(notes):
        p.text(690, bar_y + 4 + i * 24, ln, 15, C_SUB if i % 2 == 0 else C_SUB2, anchor="la")
    # 54×72 行
    y54 = sec2_panel_y + 476
    p.text(48, y54, "54×72 · 主题面板缩略图牌面尺寸（每图案：左明 / 右暗）", 15, C_SUB2, anchor="la")
    t54w, t54h, g54, gap54 = 54, 72, 4, 14
    pair54 = t54w * 2 + g54
    for i, pid in enumerate(ID_ORDER):
        cx = 48 + i * (pair54 + gap54)
        p.paste(tile_img("neon", pid, False), cx, y54 + 26, t54w, t54h)
        p.paste(tile_img("neon", pid, True), cx + t54w + g54, y54 + 26, t54w, t54h)
    x54_end = 48 + 8 * pair54 + 7 * gap54
    p.text(x54_end + 26, y54 + 30, "小尺寸结论：54×72 全部 8 徽记一眼可辨；36×48 仍保留轮廓与色相（见下行）。", 14, C_SUB, anchor="la")
    p.text(x54_end + 26, y54 + 56, "暗牌同轮廓、降饱和沉入暗夜紫，小尺寸下靠轮廓 + 色相仍可规划牌路。", 14, C_SUB2, anchor="la")
    # 36×48 行
    y36 = sec2_panel_y + 584
    p.text(48, y36, "36×48 · 极小尺寸压力测试（每图案：左明 / 右暗）", 15, C_SUB2, anchor="la")
    t36w, t36h, g36, gap36 = 36, 48, 3, 12
    pair36 = t36w * 2 + g36
    for i, pid in enumerate(ID_ORDER):
        cx = 48 + i * (pair36 + gap36)
        p.paste(tile_img("neon", pid, False), cx, y36 + 24, t36w, t36h)
        p.paste(tile_img("neon", pid, True), cx + t36w + g36, y36 + 24, t36w, t36h)
    p.text(48 + 8 * pair36 + 7 * gap36 + 26, y36 + 36,
           "36×48：行星环、闪电折线、芯片引脚、像素星块、机器人头、水晶棱柱、塔架信号弧、月牙霓虹弧仍可区分",
           14, C_SUB, anchor="la")
    sec2_end = sec2_panel_y + panel_h

    # ---------------- ③ 整体效果 + 指标 ----------------
    y3 = sec2_end + 34
    p.text(48, y3, "3 · 在 board_bg 上的整体效果（无头实机截图：第 8 关，点 5 张牌入槽，16 张牌面 + board_bg 原位换霓虹）",
           26, C_GOLD, bold=True, anchor="la")
    shot = asset("preview", "shot_neon.jpg")
    phone_y = y3 + 48
    SP.draw_phone(p, 48, phone_y, shot, "霓虹实机：同局同状态（牌面/背景换肤，UI 保持默认）", highlight=True)

    AB_H = 572
    ax, ay, aw = 540, y3 + 40, 504
    bx, by_, bw = 1056, y3 + 40, 496
    panel(p, ax, ay, aw, AB_H)
    panel(p, bx, by_, bw, AB_H)
    p.text(ax + 22, ay + 16, "霓虹 8 徽记语义 · 色相映射 · 轮廓辨识点", 19, C_GOLD, bold=True, anchor="la")
    for i, pid in enumerate(ID_ORDER):
        nm = G.NEON_MOTIFS[pid]
        ry = ay + 54 + i * 41
        p.circle(ax + 32, ry + 13, 8, fill=NEON_BRIGHT[pid], outline=(20, 24, 70, 255), width=1)
        p.text(ax + 50, ry, "%s · %s %s" % (PATTERN_COLOR_CN[pid], G.NEON_MOTIF_NAMES[nm], G.NEON_MOTIF_NAMES_EN[nm].upper()),
               16.5, (255, 243, 208), bold=True, anchor="la")
        p.text(ax + 50, ry + 21, "%s → %s：%s" % (PATTERN_CN[pid], G.NEON_MOTIF_NAMES[nm], NEON_DESC[nm]), 13.5, C_SUB, anchor="la")
    p.line(ax + 22, ay + 396, ax + aw - 22, ay + 396, (150, 165, 255, 60), 1)
    p.text(ax + 22, ay + 408, "色相映射（默认图案色 → 霓虹 徽记）", 15.5, C_GOLD, bold=True, anchor="la")
    for i, pid in enumerate(ID_ORDER):
        nm = G.NEON_MOTIFS[pid]
        ccx = ax + 48 + i * 56
        p.circle(ccx, ay + 456, 13, fill=NEON_BRIGHT[pid], outline=(20, 24, 70, 255), width=1)
        p.text(ccx, ay + 478, G.NEON_MOTIF_NAMES[nm][:4], 12.5, (255, 243, 208), anchor="ma")
        p.text(ccx, ay + 496, PATTERN_COLOR_CN[pid], 11.5, C_SUB2, anchor="ma")
    p.text(ax + 22, ay + 512, "轮廓类型：球+环网格 / 折线闪电 / 方芯片引脚 / 像素块星 /", 13.0, C_SUB2, anchor="la")
    p.text(ax + 22, ay + 531, "方头机器人 / 棱柱晶体 / A 字塔弧 / 弯月霓虹弧", 13.0, C_SUB2, anchor="la")

    p.text(bx + 22, by_ + 16, "风格差异 · 可读性 · 预算（程序化实测）", 19, C_GOLD, bold=True, anchor="la")
    metrics = [
        ("色相语义", "8 图案 id 与默认/星夜/晨曦/深海一一映射（红/橙/黄/绿/粉/紫/蓝/青）；研发按 tile_<pattern>.png 取图，键名/存档不变"),
        ("风格差异", "霓虹高饱和发光/赛博：暗夜紫蓝牌面 + 品红/青双霓虹边 + 全息/像素/电路徽记；发光克制（闪光 tint 柔紫，不闪白）"),
        ("明暗层级", "亮牌平均亮度 80 / 暗牌 39 / 背景 21（亮暗比 2.07）；亮牌双霓虹边+荧光晕+星芒，暗牌暗夜紫降饱和沉色"),
        ("轮廓识别", "8 徽记轮廓两两不同：球+环网格 / 折线闪电 / 方芯片引脚 / 像素块星 / 方头机器人 / 棱柱晶体 / A 字塔弧 / 弯月霓虹弧"),
        ("对比度", "明牌徽记/霓虹紫蓝卡面 3.6–10.0:1（+霓虹晕）；暗牌徽记/暗夜紫卡面 2.4–4.8:1（可辨不抢眼）"),
        ("小尺寸", "54×72 全部可辨、36×48 仍可辨轮廓与色相、槽位 72×96 满细节（见第 2 节）"),
        ("预算", "霓虹整套运行期 PNG 140.5KB ≤150KB 目标（牌面 67.1 + 背景 66.8 + VFX 6.6）"),
    ]
    ry = by_ + 54
    for k, v in metrics:
        p.circle(bx + 28, ry + 9, 4, fill=C_GOLD)
        p.text(bx + 40, ry, k, 15.5, (255, 243, 208), bold=True, anchor="la")
        ls = wrap(p, v, bw - 70)
        for li, ln in enumerate(ls):
            p.text(bx + 40, ry + 22 + li * 19, ln, 13.5, C_SUB if li == 0 else C_SUB2, anchor="la")
        ry += 22 + len(ls) * 19 + 12

    cy = ay + AB_H + 22
    ch_ = 470
    ex, ey, ew, eh = 48, cy + ch_ - 148, 452, 148
    panel(p, ex, ey, ew, eh)
    p.text(ex + 20, ey + 14, "核对结论", 16, C_GOLD, bold=True, anchor="la")
    e_lines = [
        "只新增霓虹主题资产：默认/星夜/晨曦/深海全部既有资产字节不变、未改 src；",
        "连跑哈希一致、实机截图 0 报错已验证；五套主题资产至此齐备。",
        "待 owner 主观验收 + UED 面板/研发换肤/QA 可辨认性回归。",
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
        near = ["实机 1:1 近景", "暗夜紫蓝霓虹牌", "品红/青双霓虹边", "8 徽记同屏混排", "轮廓 + 色相可辨", "槽位栏见第 2 节"]
        for i, ln in enumerate(near):
            p.text(ax + 316, cy + 74 + i * 30, ln, 14 if i == 0 else 13.5,
                   C_GOLD_HI if i == 0 else C_SUB, bold=(i == 0), anchor="la")
        p.text(ax + 22, cy + 368, "第 8 关牌堆（5 张入槽）；同局先默认后原位换霓虹资产截图。", 13, C_SUB2, anchor="la")
        p.text(ax + 22, cy + 390, "115 张在堆（亮/暗混排）：亮牌/暗牌/霓虹夜景三层分明。", 13, C_SUB2, anchor="la")

    dx, dy_, dw, dh = 1016, cy, 536, ch_
    panel(p, dx, dy_, dw, dh)
    p.text(dx + 22, dy_ + 16, "设计要点：质感优先，不堆细节", 18, C_GOLD, bold=True, anchor="la")
    bullets = [
        ("轮廓优先", "8 类造型轮廓两两不同，先保证「一眼认出是什么」；细节只做质感层（霓虹晕/像素块/电路线），不给识别添乱。"),
        ("霓虹质感", "暗夜紫蓝牌面 + 品红/青双霓虹边 + 少量扫描线 + 霓虹像素尘埃 + 青/品红星芒 + 徽记霓虹晕；徽记用高饱和主色 + 亮面/像素/电路细节。"),
        ("明暗一眼分层", "明牌：双霓虹边 + 荧光晕 + 高饱和徽记 + 星芒；暗牌：暗夜紫降饱和、去霓虹边/光晕/无星芒（同轮廓仍可辨）。"),
        ("小尺寸先测", "54×72 / 36×48 / 72×96 逐档渲染核对再入库；线宽/像素块按小尺寸可读加粗，避免「放大好看、缩小糊」。"),
        ("发光克制", "避免刺眼/全屏闪白：光晕 alpha 收敛、闪光 tint 用柔紫 #EDE4FF、无大面积泛白；告急红保留不主题化；研发按 ued-spec 减少动效/R-209 降档。"),
    ]
    ry = dy_ + 56
    for k, v in bullets:
        p.circle(dx + 28, ry + 9, 4, fill=C_GOLD)
        p.text(dx + 40, ry, k, 15.5, (255, 243, 208), bold=True, anchor="la")
        ls = wrap(p, v, dw - 70)
        for li, ln in enumerate(ls):
            p.text(dx + 40, ry + 22 + li * 19, ln, 13.5, C_SUB if li == 0 else C_SUB2, anchor="la")
        ry += 22 + len(ls) * 19 + 12

    # ---------------- ④ 霓虹 VFX ----------------
    y4 = max(cy + ch_, phone_y + 800 + 52) + 34
    p.text(48, y4, "4 · 霓虹 VFX 色板与特效示意（紫 / 青 / 品红；纯 Canvas 为主 + 4 粒子 + 4 彩带小图 6.6KB）",
           26, C_GOLD, bold=True, anchor="la")
    p.text(1552, y4 + 12, "色板/参数以 assets/skins/neon/skin.json 的 vfx 块为准；分层/减少动效/R-209 降档同星夜（ued-spec v1.6 §16.5–16.7）",
           14.5, C_SUB2, anchor="ra")
    vy = y4 + 46
    draw_neon_vfx_panel(p, 48, vy, 740, 252)
    panel(p, 812, vy, 740, 252)
    p.text(834, vy + 16, "霓虹 VFX 色板（skin.json.vfx）", 17.5, C_GOLD, bold=True, anchor="la")
    chips = [(61, 245, 255, "霓虹青"), (255, 79, 216, "品红"), (255, 232, 59, "霓虹黄"), (165, 107, 255, "电紫"), (255, 61, 107, "霓虹红")]
    for i, (r_, g_, b_, nm) in enumerate(chips):
        ccx = 834 + 22 + i * 78
        p.circle(ccx, vy + 58, 13, fill=(r_, g_, b_, 255), outline=(20, 24, 70, 255), width=1)
        p.text(ccx, vy + 80, nm, 12.5, C_SUB, anchor="ma")
    vfx_lines = [
        "· 消除粒子：闪电/像素/光环/火花 4 小图（4.9KB）+ 色板；每爆 12（combo 14，上限 16）；",
        "· 双环冲击：霓虹青 #3DF5FF（外，5px）+ 品红 #FF4FD8（内，3px）；180ms、1.4×，每消除 1 次；",
        "· 连消浮字：霓虹黄 #FFE83B + 深紫描边 #3A0A6E（6px）；400ms 上飘（减少动效静态 600ms）；",
        "· 彩带：青/品红/黄/电紫 4 小图（1.8KB）×60 条；拖尾 #3DF5FF/#FF4FD8（≤8）；",
        "· 氛围星点 #3DF5FF/#FF4FD8/#FFE83B（≤12，对局内 0）；闪光/光晕 tint #EDE4FF/#9FF6FF；",
        "· 提示高亮 #3DF5FF；告急红 #FF6B6B 保持不主题化；分层/减少动效/R-209 降档同星夜。",
    ]
    for i, ln in enumerate(vfx_lines):
        p.text(834, vy + 104 + i * 24.5, ln, 13.5, C_SUB if i % 2 == 0 else C_SUB2, anchor="la")

    # ---------------- 页脚 ----------------
    y5 = vy + 252 + 30
    p.line(48, y5, 1552, y5, (150, 165, 255, 60), 1)
    p.text(48, y5 + 16, "全程序化自绘 · 无第三方素材 · 固定 seed 可复现：generate_assets.py → capture_starry_shots.js --theme neon --out → generate_neon_preview.py",
           14.5, C_SUB2, anchor="la")
    p.text(1552, y5 + 16, "设计说明 assets/skins/neon/README.md · 预览图仅用于内部验收，不入运行包", 14.5, C_SUB2, anchor="ra")

    used_h = y5 + 44
    out = p.img.crop((0, 0, W * SP.S, min(H * SP.S, SP.P(used_h)))).resize((W, used_h), Image.LANCZOS)
    out_path = asset("preview", "preview_neon.png")
    out.save(out_path, optimize=True)
    print("saved:", out_path, out.size, os.path.getsize(out_path), "B")
    return out


if __name__ == "__main__":
    build()
