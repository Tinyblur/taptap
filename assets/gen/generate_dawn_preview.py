#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《消消星球》视觉奖励 · 第二套主题「晨曦」Dawn — 对比预览海报生成脚本
========================================================================
输出：assets/preview/preview_dawn.png（1600×约 3000）
内容：① 默认几何 / 星夜 v2 / 晨曦 Dawn 8 图案×明暗 三主题全对照；
      ② 晨曦单牌 2× 放大 + 54×72 / 36×48 小尺寸 + 真实槽位栏 1:1；
      ③ 实机整体效果（shot_dawn.jpg，第 8 关）+ 8 徽记语义/色相映射/风格差异/指标/预算；
      ④ 晨曦 VFX 色板与特效示意。
输入：assets/skins/dawn/（牌面/背景/fx/skin.json）、assets/skins/starry/、assets/pieces、assets/ui/slot_bar.png、
      assets/preview/shot_dawn.jpg（capture_starry_shots.js --theme dawn --out 生成）。
运行：python3 assets/gen/generate_dawn_preview.py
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
DAWN_POINT = {
    "sunrise": "半圆日轮 + 地平线 + 7 光芒",
    "hotair": "条纹气囊 + 吊篮 + 细绳",
    "kite": "菱形纸鸢 + 尾巴蝴蝶结",
    "rainbow": "五色拱弧 + 两端云朵",
    "balloon": "心形气球 + 结扣 + 细线",
    "lighthouse": "条纹塔 + 灯室 + 两侧光束",
    "bird": "V 双翼 + 圆头尖喙 + 分叉尾",
    "cloud": "云团 + 探出的小太阳",
}
DAWN_SILHOUETTE = "半圆放射 / 气囊吊篮 / 菱形尾带 / 拱弧云脚 / 心形细线 / 塔身光束 / V 翼飞鸟 / 云团小太阳"
DAWN_BRIGHT = {p[0]: p[2] for p in G.DAWN_PATTERNS}
ID_ORDER = [p[0] for p in G.DAWN_PATTERNS]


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


def draw_dawn_vfx_panel(p, x, y, w, h):
    """晨曦 VFX 示意面板（消除瞬间：金粉双环 + 暖金闪光 + 日芒/花瓣/云絮/天青火花粒子 + 珊瑚描边连消字 + 晨光彩带）。"""
    r = 22
    board = Image.open(asset("skins/dawn/backgrounds/board_bg.png")).convert("RGBA").resize((SP.P(w), SP.P(h)), Image.LANCZOS)
    mask = Image.new("L", (SP.P(w), SP.P(h)), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, SP.P(w) - 1, SP.P(h) - 1], radius=SP.P(r), fill=255)
    board.putalpha(mask)
    p.img.alpha_composite(board, (SP.P(x), SP.P(y)))
    p.d = ImageDraw.Draw(p.img)
    p.rr(x, y, w, h, r, None, (255, 226, 170, 190), 2)
    ax, ay = x + 210, y + 100

    def ring_layer(dl, _l):
        for i in range(28, 0, -1):
            tt = i / 28
            aa = int(70 * (1 - tt) ** 2)
            rr_ = 80 * tt
            dl.ellipse([SP.P(ax - rr_), SP.P(ay - rr_), SP.P(ax + rr_), SP.P(ay + rr_)], fill=SP.col((255, 234, 180), aa))
        dl.ellipse([SP.P(ax - 56), SP.P(ay - 56), SP.P(ax + 56), SP.P(ay + 56)], outline=SP.col((255, 210, 122), 235), width=SP.P(5))
        dl.ellipse([SP.P(ax - 78), SP.P(ay - 78), SP.P(ax + 78), SP.P(ay + 78)], outline=SP.col((255, 158, 181), 180), width=SP.P(3))
        dl.ellipse([SP.P(ax - 96), SP.P(ay - 96), SP.P(ax + 96), SP.P(ay + 96)], outline=SP.col((255, 210, 122), 75), width=SP.P(2))
    p.blend(ring_layer)
    # 三张晨曦牌（日出）聚拢
    t = Image.open(asset("skins/dawn/pieces/tile_circle.png"))
    for offx, offy, rot, al in [(-13, -10, -9, 235), (12, 7, 7, 235), (0, 0, 0, 255)]:
        p.paste_center(t, ax + offx, ay + offy, 58, 77, rot=rot, alpha=al)
    p.paste_center(tint_white(Image.open(asset("fx", "flash.png")), (255, 243, 214)), ax, ay, 168, 168, alpha=210)
    parts = [("particle_sun", 40, -90), ("particle_petal", 34, -38), ("particle_puff", 34, 12),
             ("particle_spark", 30, 62), ("particle_sun", 32, 110), ("particle_petal", 28, 158),
             ("particle_puff", 30, 205), ("particle_spark", 26, 250), ("particle_petal", 34, 300),
             ("particle_sun", 26, 345), ("particle_puff", 24, 28), ("particle_spark", 22, 132),
             ("particle_petal", 22, 228), ("particle_sun", 22, 322)]
    for i, (nm, sz, ang) in enumerate(parts):
        dist = 42 + (i % 4) * 14 + (8 if i > 8 else 0)
        a = math.radians(ang)
        px_, py_ = ax + dist * math.cos(a), ay + dist * math.sin(a) * 0.92
        im = Image.open(asset("skins/dawn/fx", nm + ".png"))
        p.paste_center(im, px_, py_, sz, sz, rot=ang * 0.5, alpha=245)
    # 连消浮字（珊瑚填充 + 奶油白描边）
    p.text(x + 556, y + 78, "连消 ×5", 42, (255, 94, 74), bold=True, anchor="mm", stroke=5, stroke_fill=(255, 246, 230))
    conf = [(600, 150, 36, 22, 24), (668, 132, 40, 24, -32), (706, 178, 34, 20, 62),
            (640, 196, 36, 22, -18), (560, 188, 30, 18, 40), (700, 106, 30, 18, -48)]
    for i, (dx_, dy_, cw, ch, rot) in enumerate(conf):
        im = Image.open(asset("skins/dawn/fx", "confetti_%d.png" % (i % 4 + 1)))
        p.paste_center(im, x + dx_, y + dy_, cw, ch, rot=rot, alpha=245)
    for sx_, sy_, ss in [(x + 690, y + 40, 7), (x + 640, y + 176, 6), (x + 712, y + 208, 5), (x + 612, y + 26, 5)]:
        p.star4(sx_, sy_, ss, SP.col((255, 232, 170), 240))
    p.text(x + 22, y + h - 18, "晨曦 VFX：日芒/花瓣/云絮/天青火花粒子 + 金粉双环冲击 + 暖金闪光 + 珊瑚描边连消字 + 晨光彩带",
           15, (255, 250, 236), anchor="lm")


def build():
    W, H = 1600, 3060
    p = SP.Poster(W, H)
    SP.draw_background(p)

    # ---------------- 顶部标题 ----------------
    p.text(48, 26, "《消消星球》视觉奖励 · 第二套主题「晨曦」Dawn 全套资产", 40, C_GOLD, bold=True, anchor="la")
    p.text(48, 82, "暖橘 / 桃粉 / 奶油金 / 天青 · 高亮暖调「纸雕 / 柔光」风（与星夜深空高对比互补、同样高级）· 8 徽记轮廓两两不同",
           18, C_SUB, anchor="la")
    p.text(48, 110, "日出 / 热气球 / 风筝 / 彩虹 / 气球 / 灯塔 / 飞鸟 / 云朵 · 图案 id / 色相 / 键名不变（红=circle…青=cross）· 整套 = 16 牌面 + board_bg + VFX",
           18, C_SUB2, anchor="la")
    p.rr(1288, 30, 264, 42, 21, fill=(255, 224, 138, 26), outline=(255, 224, 138, 150), width=1.5)
    p.text(1288 + 132, 51, "第二套主题 · v1.2.1 候选", 17, C_GOLD, bold=True, anchor="mm")

    # ---------------- ① 三主题 8 图案全对照 ----------------
    y1 = 156
    p.text(48, y1, "1 · 8 图案 × 3 主题全对照：默认几何 / 星夜 v2 / 晨曦 Dawn（每主题每图案：左明 / 右暗，8 色相 key 一一对应）",
           26, C_GOLD, bold=True, anchor="la")
    panel(p, 40, y1 + 42, 1520, 506)
    pitch = 180
    x0 = 89
    for i, pid in enumerate(ID_ORDER):
        cx = x0 + i * pitch + 81
        dm = G.DAWN_MOTIFS[pid]
        sm = G.STARRY_MOTIFS[pid]
        p.circle(cx - 48, y1 + 72, 6, fill=DAWN_BRIGHT[pid])
        p.text(cx + 6, y1 + 62, "%s · %s" % (PATTERN_CN[pid], PATTERN_COLOR_CN[pid]), 19, (255, 243, 208), bold=True, anchor="mm")
        p.text(cx + 6, y1 + 86, "星夜 %s ／ 晨曦 %s" % (G.STARRY_MOTIF_NAMES[sm], G.DAWN_MOTIF_NAMES[dm]), 12.5, C_SUB2, anchor="mm")
    rows = [
        ("默认 v1.1 · 几何", "default", (230, 236, 255), (255, 255, 255, 22), (150, 165, 255, 130)),
        ("星夜 v2 · 徽记", "starry", C_GOLD, (255, 224, 138, 22), (255, 224, 138, 150)),
        ("晨曦 Dawn · 徽记", "dawn", (255, 240, 214), (255, 204, 140, 26), (255, 204, 140, 190)),
    ]
    for ri, (label, theme, lcol, bg, bd) in enumerate(rows):
        ry = y1 + 126 + ri * 134
        pill(p, 48, ry - 24, label, size=13, fill=lcol, bg=bg, border=bd)
        for i, pid in enumerate(ID_ORDER):
            cx = x0 + i * pitch + 81
            p.paste(tile_img(theme, pid, False), cx - 81, ry, 78, 104)
            p.paste(tile_img(theme, pid, True), cx - 81 + 84, ry, 78, 104)
    sec1_end = y1 + 42 + 506

    # ---------------- ② 单牌放大 & 小尺寸 ----------------
    y2 = sec1_end + 34
    p.text(48, y2, "2 · 晨曦单牌 2× 放大（144×192）与小尺寸可读性（54×72 缩略图 / 36×48 迷你 / 真实槽位栏 1:1）",
           26, C_GOLD, bold=True, anchor="la")
    p.text(1552, y2 + 12, "2× 放大看质感；其余按实际游戏/缩略图显示大小绘制，不放大", 15, C_SUB2, anchor="ra")
    sec2_panel_y = y2 + 42
    panel_h = 664
    panel(p, 40, sec2_panel_y, 1520, panel_h)
    zy = sec2_panel_y + 18
    zw, zh, zgap = 144, 192, 18
    zx0 = (W - (8 * zw + 7 * zgap)) / 2
    for i, pid in enumerate(ID_ORDER):
        dm = G.DAWN_MOTIFS[pid]
        cx = zx0 + i * (zw + zgap) + zw / 2
        p.paste(tile_img("dawn", pid, False), zx0 + i * (zw + zgap), zy, zw, zh)
        p.text(cx, zy + zh + 14, "%s %s" % (G.DAWN_MOTIF_NAMES[dm], G.DAWN_MOTIF_NAMES_EN[dm].upper()), 16, (255, 243, 208), bold=True, anchor="ma")
        p.text(cx, zy + zh + 38, DAWN_POINT[dm], 13, C_SUB2, anchor="ma")
    # 槽位栏 1:1
    sy = zy + zh + 76
    p.text(48, sy, "真实槽位栏实拍（1:1 逻辑 592×120：6 张晨曦牌面入槽 = 日出 / 热气球 / 风筝 / 彩虹 / 气球 / 灯塔）", 15, C_SUB2, anchor="la")
    slot = Image.open(asset("ui", "slot_bar.png")).convert("RGBA")
    bar_y = sy + 24
    p.paste(slot, 48, bar_y, 592, 120)
    for i, pid in enumerate(["circle", "triangle", "square", "star", "heart", "diamond"]):
        p.paste(tile_img("dawn", pid, False), 48 + 14 + i * 82, bar_y + 12, 72, 96)
    notes = [
        "· 槽位/临时区为 72×96 满尺寸（1:1 逻辑）：温暖金边、暖色星尘、纸雕徽记高光清晰；",
        "  暗牌只出现在牌堆中，同样 72×96。",
        "· 54×72 = UED 主题面板缩略图牌面尺寸；36×48 = 极小尺寸压力测试；",
        "  8 徽记在这两档仍能靠轮廓 + 色相区分。",
        "· 8 色相语义与默认/星夜一一对应：红=日出 / 橙=热气球 / 黄=风筝 / 绿=彩虹 /",
        "  粉=气球 / 紫=灯塔 / 蓝=飞鸟 / 青=云朵 —— 形状全换、色相不变。",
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
        p.paste(tile_img("dawn", pid, False), cx, y54 + 26, t54w, t54h)
        p.paste(tile_img("dawn", pid, True), cx + t54w + g54, y54 + 26, t54w, t54h)
    x54_end = 48 + 8 * pair54 + 7 * gap54
    p.text(x54_end + 26, y54 + 30, "小尺寸结论：54×72 全部 8 徽记一眼可辨；36×48 仍保留轮廓与色相（见下行）。", 14, C_SUB, anchor="la")
    p.text(x54_end + 26, y54 + 56, "暗牌同轮廓、降饱和沉入暮色紫褐，小尺寸下靠色相 + 轮廓仍可规划牌路。", 14, C_SUB2, anchor="la")
    # 36×48 行
    y36 = sec2_panel_y + 584
    p.text(48, y36, "36×48 · 极小尺寸压力测试（每图案：左明 / 右暗）", 15, C_SUB2, anchor="la")
    t36w, t36h, g36, gap36 = 36, 48, 3, 12
    pair36 = t36w * 2 + g36
    for i, pid in enumerate(ID_ORDER):
        cx = 48 + i * (pair36 + gap36)
        p.paste(tile_img("dawn", pid, False), cx, y36 + 24, t36w, t36h)
        p.paste(tile_img("dawn", pid, True), cx + t36w + g36, y36 + 24, t36w, t36h)
    p.text(48 + 8 * pair36 + 7 * gap36 + 26, y36 + 36,
           "36×48：日出半圆、热气球吊篮、风筝尾带、彩虹拱弧、气球细线、灯塔光束、飞鸟 V 翼、云朵轮廓仍可区分",
           14, C_SUB, anchor="la")
    sec2_end = sec2_panel_y + panel_h

    # ---------------- ③ 整体效果 + 指标 ----------------
    y3 = sec2_end + 34
    p.text(48, y3, "3 · 在 board_bg 上的整体效果（无头实机截图：第 8 关，点 5 张牌入槽，16 张牌面 + board_bg 原位换晨曦）",
           26, C_GOLD, bold=True, anchor="la")
    shot = asset("preview", "shot_dawn.jpg")
    phone_y = y3 + 48
    SP.draw_phone(p, 48, phone_y, shot, "晨曦实机：同局同状态（牌面/背景换肤，UI 保持默认）", highlight=True)

    AB_H = 572
    ax, ay, aw = 540, y3 + 40, 504
    bx, by_, bw = 1056, y3 + 40, 496
    panel(p, ax, ay, aw, AB_H)
    panel(p, bx, by_, bw, AB_H)
    p.text(ax + 22, ay + 16, "晨曦 8 徽记语义 · 色相映射 · 轮廓辨识点", 19, C_GOLD, bold=True, anchor="la")
    for i, pid in enumerate(ID_ORDER):
        dm = G.DAWN_MOTIFS[pid]
        ry = ay + 54 + i * 41
        p.circle(ax + 32, ry + 13, 8, fill=DAWN_BRIGHT[pid], outline=(20, 24, 70, 255), width=1)
        p.text(ax + 50, ry, "%s · %s %s" % (PATTERN_COLOR_CN[pid], G.DAWN_MOTIF_NAMES[dm], G.DAWN_MOTIF_NAMES_EN[dm].upper()),
               16.5, (255, 243, 208), bold=True, anchor="la")
        p.text(ax + 50, ry + 21, "%s → %s：%s" % (PATTERN_CN[pid], G.DAWN_MOTIF_NAMES[dm], DAWN_POINT[dm]), 13.5, C_SUB, anchor="la")
    p.line(ax + 22, ay + 396, ax + aw - 22, ay + 396, (150, 165, 255, 60), 1)
    p.text(ax + 22, ay + 408, "色相映射（默认图案色 → 晨曦 徽记）", 15.5, C_GOLD, bold=True, anchor="la")
    for i, pid in enumerate(ID_ORDER):
        dm = G.DAWN_MOTIFS[pid]
        ccx = ax + 48 + i * 56
        p.circle(ccx, ay + 456, 13, fill=DAWN_BRIGHT[pid], outline=(20, 24, 70, 255), width=1)
        p.text(ccx, ay + 478, G.DAWN_MOTIF_NAMES[dm], 13, (255, 243, 208), anchor="ma")
        p.text(ccx, ay + 496, PATTERN_COLOR_CN[pid], 11.5, C_SUB2, anchor="ma")
    p.text(ax + 22, ay + 512, "轮廓类型：半圆放射 / 气囊吊篮 / 菱形尾带 / 拱弧云脚 /", 13.0, C_SUB2, anchor="la")
    p.text(ax + 22, ay + 531, "心形细线 / 塔身光束 / V 翼飞鸟 / 云团小太阳", 13.0, C_SUB2, anchor="la")

    p.text(bx + 22, by_ + 16, "风格差异 · 可读性 · 预算（程序化实测）", 19, C_GOLD, bold=True, anchor="la")
    metrics = [
        ("色相语义", "8 图案 id 与默认/星夜一一映射（红/橙/黄/绿/粉/紫/蓝/青）；研发按 tile_<pattern>.png 取图，键名/存档不变"),
        ("风格差异", "高亮暖调「纸雕/柔光」：奶油金日光牌面 + 暖橘金边 + 桃粉/天青晨曦天空；与星夜深空高对比互补"),
        ("明暗层级", "亮牌平均亮度 225 / 暗牌 88 / 背景 172（亮暗比 2.56）；亮牌金边+光晕+星芒，暗牌暮色紫褐降饱和沉色"),
        ("轮廓识别", "8 徽记轮廓两两不同：半圆放射 / 气囊吊篮 / 菱形尾带 / 拱弧云脚 / 心形细线 / 塔身光束 / V 翼 / 云团"),
        ("对比度", "明牌徽记/奶油卡面 1.9–3.4:1（+深色描边/纸雕投影）；暗牌徽记/暮色卡面 2.1–2.9:1（可辨不抢眼）"),
        ("小尺寸", "54×72 全部可辨、36×48 仍可辨轮廓与色相、槽位 72×96 满细节（见第 2 节）"),
        ("预算", "晨曦整套运行期 PNG 105.8KB ≤150KB 目标（牌面 59.1 + 背景 38.6 + VFX 8.0）"),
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
        "只新增晨曦主题资产：默认与星夜全部资产字节不变、未改 src；",
        "连跑哈希一致、实机截图 0 报错已验证。",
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
        near = ["实机 1:1 近景", "暖金日光牌面", "暗牌暮色紫褐", "8 徽记同屏混排", "轮廓 + 色相可辨", "槽位栏见第 2 节"]
        for i, ln in enumerate(near):
            p.text(ax + 316, cy + 74 + i * 30, ln, 14 if i == 0 else 13.5,
                   C_GOLD_HI if i == 0 else C_SUB, bold=(i == 0), anchor="la")
        p.text(ax + 22, cy + 368, "第 8 关牌堆（5 张入槽）；同局先默认后原位换晨曦资产截图。", 13, C_SUB2, anchor="la")
        p.text(ax + 22, cy + 390, "115 张在堆（亮/暗混排）：亮牌/暗牌/天空三层分明。", 13, C_SUB2, anchor="la")

    dx, dy_, dw, dh = 1016, cy, 536, ch_
    panel(p, dx, dy_, dw, dh)
    p.text(dx + 22, dy_ + 16, "设计要点：质感优先，不堆细节", 18, C_GOLD, bold=True, anchor="la")
    bullets = [
        ("轮廓优先", "8 类造型轮廓两两不同，先保证「一眼认出是什么」；细节只做质感层，不给识别添乱。"),
        ("晨曦质感", "奶油金日光牌面 + 暖橘金边 + 顶部高光 + 暖色星尘/星芒 + 徽记柔光与纸雕投影；徽记内加高光/分层/深色描边。"),
        ("明暗一眼分层", "明牌：金边 + 柔光 + 亮色徽记 + 星芒；暗牌：暮色紫褐降饱和、去金边/光晕/无星芒（同轮廓仍可辨）。"),
        ("小尺寸先测", "54×72 / 36×48 / 72×96 逐档渲染核对再入库；线宽/形状按小尺寸可读加粗，避免「放大好看、缩小糊」。"),
        ("不改既有约定", "图案 id、文件名、72×96 逻辑 @2x、明/暗双态均不变；默认与星夜资产/键/vfx 零改动，研发零改键。"),
    ]
    ry = dy_ + 56
    for k, v in bullets:
        p.circle(dx + 28, ry + 9, 4, fill=C_GOLD)
        p.text(dx + 40, ry, k, 15.5, (255, 243, 208), bold=True, anchor="la")
        ls = wrap(p, v, dw - 70)
        for li, ln in enumerate(ls):
            p.text(dx + 40, ry + 22 + li * 19, ln, 13.5, C_SUB if li == 0 else C_SUB2, anchor="la")
        ry += 22 + len(ls) * 19 + 12

    # ---------------- ④ 晨曦 VFX ----------------
    y4 = max(cy + ch_, phone_y + 800 + 52) + 34
    p.text(48, y4, "4 · 晨曦 VFX 色板与特效示意（暖金 / 桃粉 / 天青；纯 Canvas 为主 + 4 粒子 + 4 彩带小图 8.0KB）",
           26, C_GOLD, bold=True, anchor="la")
    p.text(1552, y4 + 12, "色板/参数以 assets/skins/dawn/skin.json 的 vfx 块为准；分层/减少动效/R-209 降档同星夜（ued-spec v1.6 §16.5–16.7）",
           14.5, C_SUB2, anchor="ra")
    vy = y4 + 46
    draw_dawn_vfx_panel(p, 48, vy, 740, 252)
    panel(p, 812, vy, 740, 252)
    p.text(834, vy + 16, "晨曦 VFX 色板（skin.json.vfx）", 17.5, C_GOLD, bold=True, anchor="la")
    chips = [(255, 224, 138, "日芒金"), (255, 179, 122, "桃橘"), (255, 158, 181, "花瓣粉"), (143, 227, 232, "天青"), (255, 246, 220, "奶油白")]
    for i, (r_, g_, b_, nm) in enumerate(chips):
        ccx = 834 + 22 + i * 78
        p.circle(ccx, vy + 58, 13, fill=(r_, g_, b_, 255), outline=(20, 24, 70, 255), width=1)
        p.text(ccx, vy + 80, nm, 12.5, C_SUB, anchor="ma")
    vfx_lines = [
        "· 消除粒子：日芒 sun / 花瓣 petal / 云絮 puff / 天青火花 spark 4 小图（6.6KB）+ 色板；每爆 12（combo 14，上限 16）；",
        "· 双环冲击：金 #FFD27A（外，5px）+ 桃粉 #FF9EB5（内，3px）；180ms，最大 1.4×，每消除 1 次；",
        "· 连消浮字：珊瑚红 #FF5E4A + 奶油白描边 #FFF6E6（6px）48px bold；400ms 上飘（减少动效静态 600ms）；",
        "· 彩带：桃橘/粉/金/天青 4 小图（1.5KB）×60 条；拖尾 #FFE6A8/#FFC2A0（≤8）；",
        "· 氛围星点 #FFF6DF/#FFC9A6/#B9ECF2（≤12，对局内 0）；分层/减少动效/R-209 降档同星夜；",
        "· 闪光/光晕 tint #FFF3D6 / #FFE6B0；提示高亮 #FF7A3D；告急红 #FF6B6B 保持不主题化。",
    ]
    for i, ln in enumerate(vfx_lines):
        p.text(834, vy + 104 + i * 24.5, ln, 13.5, C_SUB if i % 2 == 0 else C_SUB2, anchor="la")

    # ---------------- 页脚 ----------------
    y5 = vy + 252 + 30
    p.line(48, y5, 1552, y5, (150, 165, 255, 60), 1)
    p.text(48, y5 + 16, "全程序化自绘 · 无第三方素材 · 固定 seed 可复现：generate_assets.py → capture_starry_shots.js --theme dawn --out → generate_dawn_preview.py",
           14.5, C_SUB2, anchor="la")
    p.text(1552, y5 + 16, "设计说明 assets/skins/dawn/README.md · 预览图仅用于内部验收，不入运行包", 14.5, C_SUB2, anchor="ra")

    used_h = y5 + 44
    out = p.img.crop((0, 0, W * SP.S, min(H * SP.S, SP.P(used_h)))).resize((W, used_h), Image.LANCZOS)
    out_path = asset("preview", "preview_dawn.png")
    out.save(out_path, optimize=True)
    print("saved:", out_path, out.size, os.path.getsize(out_path), "B")
    return out


if __name__ == "__main__":
    build()
