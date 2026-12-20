#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《消消星球》v1 视觉资产生成脚本
================================
全部资产程序化自绘（几何图形 + 参数化配色），无第三方素材、无版权风险。

运行：python3 assets/gen/generate_assets.py
输出：assets/pieces|icons|backgrounds|ui|fx|achievements/ 下的 SVG（矢量母版）+ PNG @2x（Canvas 直接用），
      以及 assets/preview_all.png 总览图。

版本：
- v1：牌面/背景/槽位栏/按钮/星星/图标/特效（docs/design.md、ued-spec）
- v1.1：每日挑战入口图标 icon_daily、成就入口图标 icon_trophy、7 枚成就徽章
        achievements/badge_<id>（解锁态 + 锁定态）、分享卡底板 share_bg
        （ued-spec v1.4 §11.1/§11.4/§11.6；roadmap R-101/R-102/R-104）

约定（与 docs/design.md 对齐）：
- 逻辑分辨率 750×1334，竖屏；牌 72×96 逻辑像素，圆角 10。
- 暗牌 = 明牌 + 35% 黑色蒙层（design.md 2.3）。
- PNG 一律 @2x（逻辑尺寸 ×2），SVG 为同尺寸矢量母版。
- 修改参数后重跑本脚本即可重新生成全部资产（随机种子固定，可复现）。
"""

import json
import math
import os
import random

from PIL import Image, ImageDraw, ImageFilter, ImageFont

# ---------------------------------------------------------------- 基础配置
ASSETS_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PNG_SCALE = 2          # PNG 输出 = 逻辑尺寸 × 2（@2x）
SS = 4                 # 内部分辨率倍率（抗锯齿：4x 绘制再降采样）

# 配色规范（详见 assets/spec/colors.md）
C_BG_CREAM   = (255, 246, 233)   # 背景奶油白
C_BG_CREAM_D = (250, 235, 213)   # 背景渐变深端
C_TILE_FACE  = (255, 253, 248)   # 牌面
C_TILE_EDGE  = (234, 217, 191)   # 牌边框
C_TEXT       = (93, 64, 55)      # 文字深棕
C_SHADOW     = (93, 64, 55)      # 投影色
C_PRIMARY    = (255, 159, 67)    # 主色暖橙
C_PRIMARY_D  = (240, 130, 40)    # 主色深端（按钮渐变/底边）
C_ACCENT     = (255, 107, 107)   # 强调莓红
C_SLOT_IN    = (243, 231, 211)   # 槽位内底
C_SLOT_EDGE  = (214, 194, 164)   # 槽位描边
C_GOLD       = (255, 201, 60)    # 星星金
C_GOLD_EDGE  = (226, 158, 0)     # 星星描边
C_STAR_OFF   = (226, 214, 192)   # 未点亮星
C_STAR_OFF_E = (198, 182, 154)   # 未点亮星描边
DARK_ALPHA   = 89                # 35% 黑色蒙层（0.35×255≈89）

# 8 种几何图案：名称 -> (形状, 颜色)
PATTERNS = [
    ("circle",   "circle",   (255, 107, 107)),  # 圆   红
    ("triangle", "triangle", (255, 165, 2)),    # 三角 橙
    ("square",   "square",   (255, 217, 61)),   # 方块 黄
    ("star",     "star",     (107, 203, 119)),  # 星   绿
    ("heart",    "heart",    (241, 91, 181)),   # 心   粉
    ("diamond",  "diamond",  (155, 93, 229)),   # 菱形 紫
    ("hexagon",  "hexagon",  (77, 150, 255)),   # 六边 蓝
    ("cross",    "cross",    (0, 187, 249)),    # 十字 青
]

TILE_W, TILE_H, TILE_R = 72, 96, 10   # 牌逻辑尺寸与圆角


# ---------------------------------------------------------------- 几何工具
def reg_poly(n, rot=-90):
    """正 n 边形，rot=-90 使顶点朝上；单位盒 [-1,1]，y 向下。"""
    return [(math.cos(math.radians(rot + 360 * i / n)),
             math.sin(math.radians(rot + 360 * i / n))) for i in range(n)]


def star5(inner=0.5):
    pts = []
    for i in range(10):
        r = 1.0 if i % 2 == 0 else inner
        a = math.radians(-90 + i * 36)
        pts.append((r * math.cos(a), r * math.sin(a)))
    return pts


def heart(n=64):
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((x, y))
    return normalize(pts)


def normalize(pts):
    """把点集居中并缩放到 [-1,1] 包围盒。"""
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    sc = 2 / max(max(xs) - min(xs), max(ys) - min(ys))
    return [((x - cx) * sc, (y - cy) * sc) for x, y in pts]


def cross_pts():
    a = 0.36
    return [(-a, -1), (a, -1), (a, -a), (1, -a), (1, a), (a, a),
            (a, 1), (-a, 1), (-a, a), (-1, a), (-1, -a), (-a, -a)]


SHAPES = {
    "circle":   None,  # 圆形特殊处理
    "triangle": normalize([(0, -1), (0.95, 0.8), (-0.95, 0.8)]),
    "square":   [(-0.88, -0.88), (0.88, -0.88), (0.88, 0.88), (-0.88, 0.88)],
    "star":     star5(0.5),
    "heart":    heart(),
    "diamond":  [(0, -1), (0.74, 0), (0, 1), (-0.74, 0)],
    "hexagon":  reg_poly(6),
    "cross":    cross_pts(),
}


def hexs(rgb):
    return "#%02X%02X%02X" % rgb


def rgba(rgb, a):
    return (rgb[0], rgb[1], rgb[2], a)


# ---------------------------------------------------------------- PIL 工具
def new_img(w, h):
    return Image.new("RGBA", (int(w * SS), int(h * SS)), (0, 0, 0, 0))


def finish(img, w, h):
    return img.resize((int(w * PNG_SCALE), int(h * PNG_SCALE)), Image.LANCZOS)


def s(v):
    return v * SS


def rr(d, x, y, w, h, r, fill=None, outline=None, width=1):
    d.rounded_rectangle([s(x), s(y), s(x + w) - 1, s(y + h) - 1],
                        radius=s(r), fill=fill, outline=outline, width=int(s(width)))


def shape_img(d, kind, cx, cy, size, fill, outline=None, width=1):
    if kind == "circle":
        r = size * SS
        d.ellipse([cx * SS - r, cy * SS - r, cx * SS + r, cy * SS + r], fill=fill,
                  outline=outline, width=int(s(width)) if outline else 0)
    else:
        pp = [(cx * SS + x * size * SS, cy * SS + y * size * SS) for x, y in SHAPES[kind]]
        d.polygon(pp, fill=fill, outline=outline)
        if outline and width:
            d.line(pp + [pp[0]], fill=outline, width=int(s(width)), joint="curve")


def shadow_layer(w, h, draw_fn, blur=2.5, dy=2, alpha=64):
    """把 draw_fn 的剪影做成柔和投影层（下移 dy、降透明度、高斯模糊）。"""
    sh = new_img(w, h)
    draw_fn(ImageDraw.Draw(sh))
    sh = sh.filter(ImageFilter.GaussianBlur(blur * SS))
    out = Image.new("RGBA", sh.size, (0, 0, 0, 0))
    col = Image.new("RGBA", sh.size, rgba(C_SHADOW, alpha))
    out.paste(col, (0, int(dy * SS)), sh.split()[3])
    return out


def line_cap(d, x0, y0, x1, y1, wpx, fill):
    """带圆头的线段。"""
    d.line([s(x0), s(y0), s(x1), s(y1)], fill=fill, width=int(s(wpx)))
    r = s(wpx) / 2
    for x, y in ((x0, y0), (x1, y1)):
        d.ellipse([s(x) - r, s(y) - r, s(x) + r, s(y) + r], fill=fill)


def arrow_head(d, px, py, dx, dy, size, fill):
    """在 (px,py) 沿单位方向 (dx,dy) 画三角箭头。"""
    nx, ny = -dy, dx
    tip = (px + dx * size, py + dy * size)
    b1 = (px + nx * size * 0.62, py + ny * size * 0.62)
    b2 = (px - nx * size * 0.62, py - ny * size * 0.62)
    d.polygon([s(tip[0]), s(tip[1]), s(b1[0]), s(b1[1]), s(b2[0]), s(b2[1])], fill=fill)


# ---------------------------------------------------------------- SVG 工具
def svg_doc(w, h, body, defs=""):
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="%g" height="%g" '
            'viewBox="0 0 %g %g">%s%s</svg>\n' % (w, h, w, h, defs, body))


def svg_pts(pts, cx, cy, size):
    return " ".join("%.2f,%.2f" % (cx + x * size, cy + y * size) for x, y in pts)


def svg_shape(kind, cx, cy, size, fill, extra=""):
    if kind == "circle":
        return '<circle cx="%.2f" cy="%.2f" r="%.2f" fill="%s"%s/>' % (cx, cy, size, fill, extra)
    return '<polygon points="%s" fill="%s"%s/>' % (svg_pts(SHAPES[kind], cx, cy, size), fill, extra)


def svg_arrow_head(px, py, dx, dy, size, fill):
    nx, ny = -dy, dx
    tip = (px + dx * size, py + dy * size)
    b1 = (px + nx * size * 0.62, py + ny * size * 0.62)
    b2 = (px - nx * size * 0.62, py - ny * size * 0.62)
    return '<polygon points="%s" fill="%s"/>' % (
        " ".join("%.1f,%.1f" % p for p in (tip, b1, b2)), fill)


SHADOW_FILTER = ('<defs><filter id="sh" x="-30%" y="-30%" width="160%" height="160%">'
                 '<feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#5D4037" '
                 'flood-opacity="0.25"/></filter></defs>')


sub_dir = "ui"  # 当前输出子目录，save() 前由 main() 赋值


def save(name, img, svg):
    png_path = os.path.join(ASSETS_DIR, sub_dir, name + ".png")
    svg_path = os.path.join(ASSETS_DIR, sub_dir, name + ".svg")
    img.save(png_path)
    with open(svg_path, "w", encoding="utf-8") as f:
        f.write(svg)
    print("  %s/%s (.png/.svg)" % (sub_dir, name))


# ---------------------------------------------------------------- 卡牌
def tile_png(kind, color, dark):
    img = new_img(TILE_W, TILE_H)

    def sil(ds):
        rr(ds, 3, 5, TILE_W - 6, TILE_H - 6, TILE_R - 2, fill=(0, 0, 0, 255))
    img = Image.alpha_composite(img, shadow_layer(TILE_W, TILE_H, sil))
    d = ImageDraw.Draw(img)
    rr(d, 1, 1, TILE_W - 2, TILE_H - 2, TILE_R - 1, fill=C_TILE_FACE,
       outline=C_TILE_EDGE, width=2)
    shape_img(d, kind, TILE_W / 2, TILE_H / 2 - 1, 19, color)
    # 半透明内容必须画在独立图层再合成（PIL ImageDraw 是像素替换而非混合）
    ov = new_img(TILE_W, TILE_H)
    od = ImageDraw.Draw(ov)
    od.ellipse([s(TILE_W / 2 - 14), s(TILE_H / 2 + 24), s(TILE_W / 2 + 14), s(TILE_H / 2 + 28)],
               fill=rgba(C_TEXT, 26))
    if dark:
        rr(od, 1, 1, TILE_W - 2, TILE_H - 2, TILE_R - 1, fill=(0, 0, 0, DARK_ALPHA))
    img = Image.alpha_composite(img, ov)
    return finish(img, TILE_W, TILE_H)


def tile_svg(kind, color, dark):
    body = ('<g filter="url(#sh)">'
            '<rect x="1" y="1" width="%g" height="%g" rx="%g" fill="%s" stroke="%s" stroke-width="2"/>%s'
            '<ellipse cx="%g" cy="%g" rx="14" ry="2" fill="rgba(93,64,55,0.10)"/>'
            '</g>' % (TILE_W - 2, TILE_H - 2, TILE_R - 1, hexs(C_TILE_FACE),
                      hexs(C_TILE_EDGE),
                      svg_shape(kind, TILE_W / 2, TILE_H / 2 - 1, 19, hexs(color)),
                      TILE_W / 2, TILE_H / 2 + 26))
    if dark:
        body += ('<rect x="1" y="1" width="%g" height="%g" rx="%g" fill="#000" '
                 'opacity="0.35"/>' % (TILE_W - 2, TILE_H - 2, TILE_R - 1))
    return svg_doc(TILE_W, TILE_H, body, SHADOW_FILTER)


# ---------------------------------------------------------------- 牌堆背景
BOARD_W, BOARD_H, BOARD_R = 710, 880, 28


def board_png():
    img = new_img(BOARD_W, BOARD_H)
    d = ImageDraw.Draw(img)
    for y in range(int(BOARD_H * SS)):
        t = y / (BOARD_H * SS - 1)
        col = tuple(int(C_BG_CREAM[i] + (C_BG_CREAM_D[i] - C_BG_CREAM[i]) * t) for i in range(3))
        d.line([(0, y), (img.width, y)], fill=col + (255,))
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, img.width - 1, img.height - 1], radius=s(BOARD_R), fill=255)
    img.putalpha(mask)
    ov = new_img(BOARD_W, BOARD_H)
    od = ImageDraw.Draw(ov)
    step = 44
    for gy in range(step, int(BOARD_H) - 10, step):
        for gx in range(step, int(BOARD_W) - 10, step):
            r = 2.4
            od.ellipse([s(gx - r), s(gy - r), s(gx + r), s(gy + r)], fill=rgba(C_TEXT, 14))
    img = Image.alpha_composite(img, ov)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([s(1.5), s(1.5), img.width - 1 - s(1.5), img.height - 1 - s(1.5)],
                        radius=s(BOARD_R), outline=rgba(C_TILE_EDGE, 230), width=int(s(3)))
    return finish(img, BOARD_W, BOARD_H)


def board_svg():
    dots = []
    step = 44
    for gy in range(step, BOARD_H - 10, step):
        for gx in range(step, BOARD_W - 10, step):
            dots.append('<circle cx="%g" cy="%g" r="2.4" fill="rgba(93,64,55,0.055)"/>' % (gx, gy))
    body = ('<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">'
            '<stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s"/>'
            '</linearGradient>'
            '<clipPath id="cp"><rect width="%g" height="%g" rx="%g"/></clipPath></defs>'
            '<g clip-path="url(#cp)"><rect width="%g" height="%g" fill="url(#bg)"/>%s</g>'
            '<rect x="1.5" y="1.5" width="%g" height="%g" rx="%g" fill="none" '
            'stroke="rgba(234,217,191,0.9)" stroke-width="3"/>'
            % (hexs(C_BG_CREAM), hexs(C_BG_CREAM_D), BOARD_W, BOARD_H, BOARD_R,
               BOARD_W, BOARD_H, "".join(dots),
               BOARD_W - 3, BOARD_H - 3, BOARD_R))
    return svg_doc(BOARD_W, BOARD_H, body)


# ---------------------------------------------------------------- 开始界面背景
START_W, START_H = 750, 1334
# 装饰牌位置（px, py, 旋转角, 缩放）；避开中央 LOGO 区
DECO_SPOTS = [(70, 130, -14, 1.15), (620, 100, 12, 1.0), (60, 480, 10, 0.85),
              (650, 430, -18, 0.95), (90, 950, 16, 1.1), (640, 980, -10, 1.05),
              (350, 60, 6, 0.8), (370, 1230, -8, 0.9)]


def start_png():
    random.seed(42)
    img = new_img(START_W, START_H)
    d = ImageDraw.Draw(img)
    top = (255, 233, 199)
    for y in range(int(START_H * SS)):
        t = min(1.0, (y / (START_H * SS)) * 1.4)
        col = tuple(int(top[i] + (C_BG_CREAM[i] - top[i]) * t) for i in range(3))
        d.line([(0, y), (img.width, y)], fill=col + (255,))
    # 装饰牌（边缘散落）
    deco = random.sample(range(8), 8)
    for (px, py, rot, sc), pi in zip(DECO_SPOTS, deco):
        name, kind, color = PATTERNS[pi]
        t = tile_png(kind, color, False)
        t = t.resize((max(1, int(t.width * sc)), max(1, int(t.height * sc))), Image.LANCZOS)
        t = t.rotate(rot, expand=True, resample=Image.BICUBIC)
        img.alpha_composite(t, (int(px * PNG_SCALE - t.width / 2),
                                int(py * PNG_SCALE - t.height / 2)))
    # 中央 LOGO 牌匾（《消消星球》文字由游戏端 fillText 叠加，避免资产内嵌字体）
    pw, ph = 470, 170
    px0, py0 = (START_W - pw) / 2, 400

    def sil(ds):
        rr(ds, px0 + 4, py0 + 8, pw, ph, 30, fill=(0, 0, 0, 255))
    img = Image.alpha_composite(img, shadow_layer(START_W, START_H, sil, blur=4, dy=4, alpha=70))
    d = ImageDraw.Draw(img)
    rr(d, px0, py0, pw, ph, 30, fill=rgba((255, 253, 248), 235), outline=rgba(C_PRIMARY, 200), width=4)
    ov = new_img(START_W, START_H)
    od = ImageDraw.Draw(ov)
    rr(od, px0 + 10, py0 + 10, pw - 20, ph - 20, 22, outline=rgba(C_PRIMARY, 90), width=2)
    img = Image.alpha_composite(img, ov)
    d = ImageDraw.Draw(img)
    for sx in (px0 - 46, px0 + pw + 46):
        shape_img(d, "star", sx, py0 + ph / 2, 24, C_GOLD, outline=C_GOLD_EDGE, width=3)
    return finish(img, START_W, START_H)


def start_svg():
    deco = []
    for (px, py, rot, sc), pi in zip(DECO_SPOTS, list(range(8))):
        name, kind, color = PATTERNS[pi]
        deco.append('<g transform="translate(%g %g) rotate(%g) scale(%g)" opacity="0.95">%s</g>'
                    % (px, py, rot, sc, tile_svg(kind, color, False)))
    pw, ph = 470, 170
    px0, py0 = (START_W - pw) / 2, 400
    body = ('<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">'
            '<stop offset="0" stop-color="#FFE9C7"/><stop offset="0.7" stop-color="%s"/>'
            '</linearGradient></defs><rect width="%g" height="%g" fill="url(#bg)"/>%s'
            '<g filter="url(#sh)"><rect x="%g" y="%g" width="%g" height="%g" rx="30" '
            'fill="rgba(255,253,248,0.92)" stroke="%s" stroke-width="4"/></g>'
            '<rect x="%g" y="%g" width="%g" height="%g" rx="22" fill="none" '
            'stroke="rgba(255,159,67,0.35)" stroke-width="2"/>'
            % (hexs(C_BG_CREAM), START_W, START_H, "".join(deco),
               px0, py0, pw, ph, hexs(C_PRIMARY),
               px0 + 10, py0 + 10, pw - 20, ph - 20))
    for sx in (px0 - 46, px0 + pw + 46):
        body += svg_shape("star", sx, py0 + ph / 2, 24, hexs(C_GOLD),
                          ' stroke="%s" stroke-width="3"' % hexs(C_GOLD_EDGE))
    return svg_doc(START_W, START_H, body, SHADOW_FILTER)


# ---------------------------------------------------------------- 槽位栏
SLOT_N = 7
SLOT_BAR_W = SLOT_N * TILE_W + (SLOT_N - 1) * 10 + 28   # 592
SLOT_BAR_H = TILE_H + 24                                 # 120


def slot_bar_png(gray=False, danger=False):
    img = new_img(SLOT_BAR_W, SLOT_BAR_H)

    def sil(ds):
        rr(ds, 2, 4, SLOT_BAR_W - 4, SLOT_BAR_H - 6, 22, fill=(0, 0, 0, 255))
    img = Image.alpha_composite(img, shadow_layer(SLOT_BAR_W, SLOT_BAR_H, sil, blur=2, dy=2, alpha=54))
    d = ImageDraw.Draw(img)
    edge = C_ACCENT if danger else C_SLOT_EDGE
    rr(d, 1, 1, SLOT_BAR_W - 2, SLOT_BAR_H - 2, 22,
       fill=rgba(C_BG_CREAM, 245), outline=rgba(edge, 235), width=3)
    for i in range(SLOT_N):
        x = 14 + i * (TILE_W + 10)
        rr(d, x, 12, TILE_W, TILE_H, TILE_R - 1, fill=C_SLOT_IN,
           outline=rgba(C_SLOT_EDGE, 200), width=2)
    ov = new_img(SLOT_BAR_W, SLOT_BAR_H)
    od = ImageDraw.Draw(ov)
    for i in range(SLOT_N):
        x = 14 + i * (TILE_W + 10)
        od.line([s(x + 8), s(14), s(x + TILE_W - 8), s(14)],
                fill=rgba(C_TEXT, 22), width=int(s(2)))
    img = Image.alpha_composite(img, ov)
    im = finish(img, SLOT_BAR_W, SLOT_BAR_H)
    if gray:
        g = im.convert("L").convert("RGBA")
        g.putalpha(im.split()[3])
        im = g
    return im


def slot_bar_svg(danger=False):
    body = ('<g filter="url(#sh)"><rect x="1" y="1" width="%g" height="%g" rx="22" '
            'fill="rgba(255,246,233,0.96)" stroke="%s" stroke-width="3"/></g>'
            % (SLOT_BAR_W - 2, SLOT_BAR_H - 2, hexs(C_ACCENT if danger else C_SLOT_EDGE)))
    for i in range(SLOT_N):
        x = 14 + i * (TILE_W + 10)
        body += ('<rect x="%g" y="12" width="%g" height="%g" rx="%g" fill="%s" '
                 'stroke="rgba(214,194,164,0.78)" stroke-width="2"/>'
                 '<line x1="%g" y1="14" x2="%g" y2="14" stroke="rgba(93,64,55,0.09)" '
                 'stroke-width="2"/>' % (x, TILE_W, TILE_H, TILE_R - 1, hexs(C_SLOT_IN),
                                         x + 8, x + TILE_W - 8))
    return svg_doc(SLOT_BAR_W, SLOT_BAR_H, body, SHADOW_FILTER)


# ---------------------------------------------------------------- 按钮
def candy_btn_png(w, h, kind):
    """kind: primary 橙色渐变立体 / secondary 奶油扁平 / disabled 灰。"""
    img = new_img(w, h)
    r = h / 2
    if kind == "primary":
        def sil(ds):
            rr(ds, 2, 6, w - 4, h - 8, r - 2, fill=(0, 0, 0, 255))
        img = Image.alpha_composite(img, shadow_layer(w, h, sil, blur=2.5, dy=3, alpha=80))
        d = ImageDraw.Draw(img)
        rr(d, 0, 5, w, h - 5, r, fill=C_PRIMARY_D)          # 底边（立体感）
        face = Image.new("RGBA", img.size, (0, 0, 0, 0))
        fd = ImageDraw.Draw(face)
        for y in range(int(h * SS)):
            t = max(0.0, min(1.0, (y / SS) / (h - 5)))
            col = tuple(int(C_PRIMARY[i] + (C_PRIMARY_D[i] - C_PRIMARY[i]) * t * 0.9)
                        for i in range(3))
            fd.line([(0, y), (face.width, y)], fill=col + (255,))
        mask = Image.new("L", img.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle(
            [0, s(0), face.width - 1, s(h - 5) - 1], radius=s(r), fill=255)
        img.paste(face, (0, 0), mask)
        ov = new_img(w, h)
        ov_d = ImageDraw.Draw(ov)
        ov_d.ellipse([s(w * 0.12), s(6), s(w * 0.88), s(h * 0.42)], fill=(255, 255, 255, 70))
        img = Image.alpha_composite(img, ov)
    elif kind == "secondary":
        d = ImageDraw.Draw(img)
        rr(d, 1, 1, w - 2, h - 2, r, fill=C_TILE_FACE, outline=(224, 207, 178), width=3)
    else:
        d = ImageDraw.Draw(img)
        rr(d, 1, 1, w - 2, h - 2, r, fill=(237, 228, 212), outline=(216, 203, 180), width=3)
    return finish(img, w, h)


def candy_btn_svg(w, h, kind):
    r = h / 2
    if kind == "primary":
        body = ('<g filter="url(#sh)"><rect x="0" y="5" width="%g" height="%g" rx="%g" '
                'fill="%s"/><rect x="0" y="0" width="%g" height="%g" rx="%g" fill="url(#gp)"/>'
                '<ellipse cx="%g" cy="%g" rx="%g" ry="%g" fill="rgba(255,255,255,0.28)"/></g>'
                % (w, h - 5, r, hexs(C_PRIMARY_D), w, h - 5, r,
                   w / 2, h * 0.24, w * 0.38, h * 0.18))
        defs = ('<defs><linearGradient id="gp" x1="0" y1="0" x2="0" y2="1">'
                '<stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s"/>'
                '</linearGradient></defs>' % (hexs(C_PRIMARY), hexs(C_PRIMARY_D))) + SHADOW_FILTER
        return svg_doc(w, h, body, defs)
    fill = C_TILE_FACE if kind == "secondary" else (237, 228, 212)
    edge = (224, 207, 178) if kind == "secondary" else (216, 203, 180)
    body = ('<rect x="1.5" y="1.5" width="%g" height="%g" rx="%g" fill="%s" stroke="%s" '
            'stroke-width="3"/>' % (w - 3, h - 3, r, hexs(fill), hexs(edge)))
    return svg_doc(w, h, body)


# ---------------------------------------------------------------- 星星
STAR_W = STAR_H = 120


def star_png(full=True):
    img = new_img(STAR_W, STAR_H)

    def sil(ds):
        shape_img(ds, "star", STAR_W / 2, STAR_H / 2 + 3, 44, (0, 0, 0, 255))
    img = Image.alpha_composite(img, shadow_layer(STAR_W, STAR_H, sil, blur=2, dy=2, alpha=60))
    d = ImageDraw.Draw(img)
    if full:
        shape_img(d, "star", STAR_W / 2, STAR_H / 2, 46, C_GOLD, outline=C_GOLD_EDGE, width=5)
        shape_img(d, "star", STAR_W / 2, STAR_H / 2 - 3, 30, (255, 224, 130))
        d.ellipse([s(STAR_W / 2 - 26), s(STAR_H / 2 - 34), s(STAR_W / 2 - 16), s(STAR_H / 2 - 24)],
                  fill=(255, 255, 255, 200))
    else:
        shape_img(d, "star", STAR_W / 2, STAR_H / 2, 46, C_STAR_OFF, outline=C_STAR_OFF_E, width=5)
    return finish(img, STAR_W, STAR_H)


def star_svg(full=True):
    if full:
        body = ('<g filter="url(#sh)">%s%s</g>'
                '<circle cx="%g" cy="%g" r="5" fill="rgba(255,255,255,0.8)"/>'
                % (svg_shape("star", STAR_W / 2, STAR_H / 2, 46, hexs(C_GOLD),
                             ' stroke="%s" stroke-width="5"' % hexs(C_GOLD_EDGE)),
                   svg_shape("star", STAR_W / 2, STAR_H / 2 - 3, 30, "#FFE082"),
                   STAR_W / 2 - 21, STAR_H / 2 - 29))
    else:
        body = svg_shape("star", STAR_W / 2, STAR_H / 2, 46, hexs(C_STAR_OFF),
                         ' stroke="%s" stroke-width="5"' % hexs(C_STAR_OFF_E))
    return svg_doc(STAR_W, STAR_H, body, SHADOW_FILTER)


# ---------------------------------------------------------------- 图标（96×96）
ICON_W = ICON_H = 96
ICON_STROKE = 9


def _icon_canvas():
    img = new_img(ICON_W, ICON_H)
    return img, ImageDraw.Draw(img)


def icon_remove_png():
    """移出：托盘 + 向上的箭头。"""
    img, d = _icon_canvas()
    col = C_PRIMARY
    line_cap(d, 18, 54, 18, 78, ICON_STROKE, col)
    line_cap(d, 18, 78, 78, 78, ICON_STROKE, col)
    line_cap(d, 78, 78, 78, 54, ICON_STROKE, col)
    line_cap(d, 48, 66, 48, 24, ICON_STROKE, col)
    arrow_head(d, 48, 24, 0, -1, 15, col)
    return finish(img, ICON_W, ICON_H)


def icon_remove_svg():
    col = hexs(C_PRIMARY)
    body = ('<g fill="none" stroke="%s" stroke-width="%g" stroke-linecap="round">'
            '<path d="M18 54 V78 H78 V54"/><path d="M48 66 V24"/></g>%s'
            % (col, ICON_STROKE, svg_arrow_head(48, 24, 0, -1, 15, col)))
    return svg_doc(ICON_W, ICON_H, body)


def icon_undo_png():
    """撤回：逆时针环形箭头（缺口在右侧，箭头在顶部指向左）。"""
    img, d = _icon_canvas()
    col = (77, 150, 255)
    cx, cy, r = 48, 50, 27
    d.arc([s(cx - r), s(cy - r), s(cx + r), s(cy + r)], start=60, end=300,
          fill=col, width=int(s(ICON_STROKE)))
    a = math.radians(300)
    px, py = cx + r * math.cos(a), cy + r * math.sin(a)
    arrow_head(d, px, py, math.sin(a), -math.cos(a), 14, col)  # 逆时针切向
    return finish(img, ICON_W, ICON_H)


def icon_undo_svg():
    col = hexs((77, 150, 255))
    cx, cy, r = 48, 50, 27
    a0, a1 = math.radians(60), math.radians(300)
    x0, y0 = cx + r * math.cos(a0), cy + r * math.sin(a0)
    x1, y1 = cx + r * math.cos(a1), cy + r * math.sin(a1)
    body = ('<path d="M%.2f %.2f A%.2f %.2f 0 1 0 %.2f %.2f" fill="none" stroke="%s" '
            'stroke-width="%g" stroke-linecap="round"/>' % (x1, y1, r, r, x0, y0, col, ICON_STROKE))
    a = a1
    px, py = cx + r * math.cos(a), cy + r * math.sin(a)
    body += svg_arrow_head(px, py, math.sin(a), -math.cos(a), 14, col)
    return svg_doc(ICON_W, ICON_H, body)


def icon_shuffle_png():
    """洗牌：交叉双向箭头。"""
    img, d = _icon_canvas()
    col = (107, 203, 119)
    for (x0, y0, x1, y1) in ((16, 30, 76, 66), (16, 66, 76, 30)):
        line_cap(d, x0, y0, x1, y1, ICON_STROKE - 1, col)
        dx, dy = x1 - x0, y1 - y0
        L = math.hypot(dx, dy)
        arrow_head(d, x1, y1, dx / L, dy / L, 13, col)
    return finish(img, ICON_W, ICON_H)


def icon_shuffle_svg():
    col = hexs((107, 203, 119))
    body = '<g fill="none" stroke="%s" stroke-width="8" stroke-linecap="round">' % col
    for (x0, y0, x1, y1) in ((16, 30, 76, 66), (16, 66, 76, 30)):
        body += '<path d="M%d %d L%d %d"/>' % (x0, y0, x1, y1)
    body += "</g>"
    for (x0, y0, x1, y1) in ((16, 30, 76, 66), (16, 66, 76, 30)):
        dx, dy = x1 - x0, y1 - y0
        L = math.hypot(dx, dy)
        body += svg_arrow_head(x1, y1, dx / L, dy / L, 13, col)
    return svg_doc(ICON_W, ICON_H, body)


def icon_back_png():
    img, d = _icon_canvas()
    col = (141, 110, 99)
    line_cap(d, 58, 20, 34, 48, 11, col)
    line_cap(d, 34, 48, 58, 76, 11, col)
    return finish(img, ICON_W, ICON_H)


def icon_back_svg():
    col = hexs((141, 110, 99))
    body = ('<path d="M58 20 L34 48 L58 76" fill="none" stroke="%s" stroke-width="11" '
            'stroke-linecap="round" stroke-linejoin="round"/>' % col)
    return svg_doc(ICON_W, ICON_H, body)


def icon_sound_png(on=True):
    img, d = _icon_canvas()
    col = C_TEXT
    d.polygon([s(16), s(38), s(30), s(38), s(46), s(22), s(46), s(74), s(30), s(58), s(16), s(58)],
              fill=col)
    if on:
        for r in (14, 26):
            d.arc([s(46 - r + 10), s(48 - r), s(46 + r + 10), s(48 + r)], start=-55, end=55,
                  fill=col, width=int(s(7)))
    else:
        line_cap(d, 60, 36, 84, 60, 8, C_ACCENT)
        line_cap(d, 84, 36, 60, 60, 8, C_ACCENT)
    return finish(img, ICON_W, ICON_H)


def icon_sound_svg(on=True):
    col = hexs(C_TEXT)
    body = '<polygon points="16,38 30,38 46,22 46,74 30,58 16,58" fill="%s"/>' % col
    if on:
        for r in (14, 26):
            ax0 = 56 + r * math.cos(math.radians(-55))
            ay0 = 48 + r * math.sin(math.radians(-55))
            ax1 = 56 + r * math.cos(math.radians(55))
            ay1 = 48 + r * math.sin(math.radians(55))
            body += ('<path d="M%.2f %.2f A%d %d 0 0 1 %.2f %.2f" fill="none" stroke="%s" '
                     'stroke-width="7" stroke-linecap="round"/>' % (ax0, ay0, r, r, ax1, ay1, col))
    else:
        body += ('<g stroke="%s" stroke-width="8" stroke-linecap="round">'
                 '<path d="M60 36 L84 60"/><path d="M84 36 L60 60"/></g>' % hexs(C_ACCENT))
    return svg_doc(ICON_W, ICON_H, body)


# ---------------------------------------------------------------- 特效元素（fx）
def confetti_png(w, h, color):
    img = new_img(w, h)
    d = ImageDraw.Draw(img)
    rr(d, 0, 0, w, h, 4, fill=color)
    ov = new_img(w, h)
    ImageDraw.Draw(ov).line([s(2), s(h * 0.3), s(w - 2), s(h * 0.3)],
                            fill=(255, 255, 255, 90), width=int(s(2)))
    img = Image.alpha_composite(img, ov)
    return finish(img, w, h)


def confetti_svg(w, h, color):
    body = ('<rect width="%g" height="%g" rx="4" fill="%s"/>'
            '<line x1="2" y1="%g" x2="%g" y2="%g" stroke="rgba(255,255,255,0.35)" '
            'stroke-width="2"/>' % (w, h, hexs(color), h * 0.3, w - 2, h * 0.3))
    return svg_doc(w, h, body)


def particle_png(kind, color):
    size = 32
    img = new_img(size, size)
    shape_img(ImageDraw.Draw(img), kind, size / 2, size / 2, 13, color)
    return finish(img, size, size)


def particle_svg(kind, color):
    size = 32
    return svg_doc(size, size, svg_shape(kind, size / 2, size / 2, 13, hexs(color)))


def radial_png(size, max_alpha):
    img = Image.new("RGBA", (int(size * SS), int(size * SS)), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    R = size * SS / 2
    for r in range(int(R), 0, -1):
        t = r / R
        a = int(max_alpha * (1 - t) ** 2)
        d.ellipse([R - r, R - r, R + r, R + r], fill=(255, 255, 255, a))
    return finish(img, size, size)


def radial_svg(size, max_alpha):
    a = max_alpha / 255
    body = ('<defs><radialGradient id="g"><stop offset="0" stop-color="rgba(255,255,255,%.2f)"/>'
            '<stop offset="1" stop-color="rgba(255,255,255,0)"/></radialGradient></defs>'
            '<circle cx="%g" cy="%g" r="%g" fill="url(#g)"/>' % (a, size / 2, size / 2, size / 2))
    return svg_doc(size, size, body)


# ---------------------------------------------------------------- 矢量操作渲染器（v1.1 起：同一套操作同时输出 PNG@2x 与 SVG）
# 操作元组（逻辑像素坐标；颜色为 (r,g,b) 或 (r,g,b,a)）：
#   ("circle", cx, cy, r, fill, stroke, sw)
#   ("ellipse", cx, cy, rx, ry, fill, stroke, sw)
#   ("rect", x, y, w, h, rad, fill, stroke, sw)
#   ("poly", pts, fill, stroke, sw)
#   ("star", cx, cy, size, fill, stroke, sw, inner)
#   ("ring", cx, cy, r, color, w)
#   ("line", x0, y0, x1, y1, color, w)
#   ("blur", cx, cy, rx, ry, color, blur)   # 高斯模糊椭圆（柔和投影/光晕/星云）
#   ("lgrad", x, y, w, h, rad, stops, stroke, sw)  # 圆角矩形垂直线性渐变（stops: [(offset, color), ...]）
# fill/stroke/color 为 None 或 (r,g,b) / (r,g,b,a)。

def col(rgb, a=255):
    return (rgb[0], rgb[1], rgb[2], a)


def o_circle(cx, cy, r, fill=None, stroke=None, sw=0):
    return ("circle", cx, cy, r, fill, stroke, sw)


def o_ellipse(cx, cy, rx, ry, fill=None, stroke=None, sw=0):
    return ("ellipse", cx, cy, rx, ry, fill, stroke, sw)


def o_rect(x, y, w, h, rad=0, fill=None, stroke=None, sw=0):
    return ("rect", x, y, w, h, rad, fill, stroke, sw)


def o_poly(pts, fill=None, stroke=None, sw=0):
    return ("poly", list(pts), fill, stroke, sw)


def o_star(cx, cy, size, fill=None, stroke=None, sw=0, inner=0.5):
    return ("star", cx, cy, size, fill, stroke, sw, inner)


def o_ring(cx, cy, r, color, w):
    return ("ring", cx, cy, r, color, w)


def o_line(x0, y0, x1, y1, color, w):
    return ("line", x0, y0, x1, y1, color, w)


def o_blur(cx, cy, rx, ry, color, blur=2.5):
    return ("blur", cx, cy, rx, ry, color, blur)


def o_lgrad(x, y, w, h, rad, stops, stroke=None, sw=0):
    """圆角矩形垂直线性渐变；stops 为 [(offset 0..1, color), ...]（offset 递增）。"""
    return ("lgrad", x, y, w, h, rad, list(stops), stroke, sw)


def star_pts(cx, cy, size, inner=0.5):
    return [(cx + x * size, cy + y * size) for x, y in star5(inner)]


def shape_pts_abs(kind, cx, cy, size):
    return [(cx + x * size, cy + y * size) for x, y in SHAPES[kind]]


def _abs_col(c):
    if c is None:
        return None
    return tuple(c[:3]) + ((c[3],) if len(c) > 3 else (255,))


def _grad_at(stops, t):
    """在渐变 stop 列表上按 t∈[0,1] 取色（RGBA）。"""
    if t <= stops[0][0]:
        return _abs_col(stops[0][1])
    for i in range(len(stops) - 1):
        t0, c0 = stops[i]
        t1, c1 = stops[i + 1]
        if t <= t1:
            p = (t - t0) / max(1e-9, (t1 - t0))
            a, b = _abs_col(c0), _abs_col(c1)
            return tuple(int(round(a[k] + (b[k] - a[k]) * p)) for k in range(4))
    return _abs_col(stops[-1][1])


def render_ops(ops, w, h):
    """把操作列表渲染为 SS 倍分辨率的 PIL RGBA 图（每个操作独立图层合成，半透明混合正确）。"""
    img = new_img(w, h)
    for op in ops:
        kind = op[0]
        layer = new_img(w, h)
        d = ImageDraw.Draw(layer)
        if kind == "lgrad":
            _, x, y, w_, h_, rad, stops, stroke, sw = op
            gw, gh = max(1, int(round(w_ * SS))), max(1, int(round(h_ * SS)))
            g = Image.new("RGBA", (gw, gh), (0, 0, 0, 0))
            gd = ImageDraw.Draw(g)
            for row in range(gh):
                gd.line([(0, row), (gw, row)], fill=_grad_at(stops, row / max(1, gh - 1)))
            mask = Image.new("L", (gw, gh), 0)
            ImageDraw.Draw(mask).rounded_rectangle(
                [0, 0, gw - 1, gh - 1], radius=int(round(rad * SS)), fill=255)
            layer.paste(g, (int(round(x * SS)), int(round(y * SS))), mask)
            if stroke:
                rr(d, x, y, w_, h_, rad, fill=None, outline=_abs_col(stroke), width=sw or 1)
        elif kind == "blur":
            _, cx, cy, rx, ry, c, bl = op
            d.ellipse([s(cx - rx), s(cy - ry), s(cx + rx), s(cy + ry)], fill=_abs_col(c))
            layer = layer.filter(ImageFilter.GaussianBlur(bl * SS))
        elif kind == "circle":
            _, cx, cy, r, fill, stroke, sw = op
            fill, stroke = _abs_col(fill), _abs_col(stroke)
            ex = (sw or 0) / 2
            box = [s(cx - r - ex), s(cy - r - ex), s(cx + r + ex), s(cy + r + ex)]
            d.ellipse(box, fill=fill, outline=stroke, width=int(s(sw)) if stroke else 0)
        elif kind == "ellipse":
            _, cx, cy, rx, ry, fill, stroke, sw = op
            fill, stroke = _abs_col(fill), _abs_col(stroke)
            ex = (sw or 0) / 2
            box = [s(cx - rx - ex), s(cy - ry - ex), s(cx + rx + ex), s(cy + ry + ex)]
            d.ellipse(box, fill=fill, outline=stroke, width=int(s(sw)) if stroke else 0)
        elif kind == "rect":
            _, x, y, w_, h_, rad, fill, stroke, sw = op
            rr(d, x, y, w_, h_, rad, fill=_abs_col(fill), outline=_abs_col(stroke), width=sw or 1)
        elif kind == "poly":
            _, pts, fill, stroke, sw = op
            fill, stroke = _abs_col(fill), _abs_col(stroke)
            pp = [(s(x), s(y)) for x, y in pts]
            d.polygon(pp, fill=fill)
            if stroke and sw:
                d.line(pp + [pp[0]], fill=stroke, width=int(s(sw)), joint="curve")
        elif kind == "star":
            _, cx, cy, size, fill, stroke, sw, inner = op
            fill, stroke = _abs_col(fill), _abs_col(stroke)
            pp = [(s(x), s(y)) for x, y in star_pts(cx, cy, size, inner)]
            d.polygon(pp, fill=fill)
            if stroke and sw:
                d.line(pp + [pp[0]], fill=stroke, width=int(s(sw)), joint="curve")
        elif kind == "ring":
            _, cx, cy, r, c, w_ = op
            R = r + w_ / 2
            d.ellipse([s(cx - R), s(cy - R), s(cx + R), s(cy + R)],
                      outline=_abs_col(c), width=int(s(w_)))
        elif kind == "line":
            _, x0, y0, x1, y1, c, w_ = op
            line_cap(d, x0, y0, x1, y1, w_, _abs_col(c))
        elif kind == "spoly":
            _, pts, c, w_ = op
            c = _abs_col(c)
            pp = [(s(x), s(y)) for x, y in pts]
            d.line(pp, fill=c, width=int(max(1, round(s(w_)))), joint="curve")
            r_ = s(w_) / 2
            for x, y in (pp[0], pp[-1]):
                d.ellipse([x - r_, y - r_, x + r_, y + r_], fill=c)
        img = Image.alpha_composite(img, layer)
    return img


def _svg_col(c):
    c = _abs_col(c)
    if c[3] == 255:
        return hexs(c[:3])
    return "rgba(%d,%d,%d,%.3f)" % (c[0], c[1], c[2], c[3] / 255)


def _ops_svg_parts(ops):
    """返回 (elements, defs) 两个字符串。"""
    els = []
    blurs = sorted(set(op[6] for op in ops if op[0] == "blur"))
    single_blur = blurs == [2.5]
    blur_ids = {bl: ("opblur" if single_blur else "opblur%d" % i) for i, bl in enumerate(blurs)}
    grads = []
    grad_n = 0
    for op in ops:
        kind = op[0]
        if kind == "lgrad":
            _, x, y, w_, h_, rad, stops, stroke, sw = op
            gid = "lg%d" % grad_n
            grad_n += 1
            st = "".join(
                '<stop offset="%g" stop-color="%s"%s/>'
                % (t, hexs(_abs_col(c)[:3]),
                   '' if _abs_col(c)[3] == 255 else ' stop-opacity="%.3f"' % (_abs_col(c)[3] / 255.0))
                for t, c in stops)
            grads.append('<linearGradient id="%s" x1="0" y1="0" x2="0" y2="1">%s</linearGradient>' % (gid, st))
            extra = (' stroke="%s" stroke-width="%g"' % (_svg_col(stroke), sw)) if stroke else ""
            els.append('<rect x="%g" y="%g" width="%g" height="%g" rx="%g" fill="url(#%s)"%s/>'
                       % (x, y, w_, h_, rad, gid, extra))
        elif kind == "blur":
            _, cx, cy, rx, ry, c, bl = op
            els.append('<ellipse cx="%g" cy="%g" rx="%g" ry="%g" fill="%s" filter="url(#%s)"/>'
                       % (cx, cy, rx, ry, _svg_col(c), blur_ids[bl]))
        elif kind == "circle":
            _, cx, cy, r, fill, stroke, sw = op
            extra = (' stroke="%s" stroke-width="%g"' % (_svg_col(stroke), sw)) if stroke else ""
            els.append('<circle cx="%g" cy="%g" r="%g" fill="%s"%s/>'
                       % (cx, cy, r, _svg_col(fill) if fill else "none", extra))
        elif kind == "ellipse":
            _, cx, cy, rx, ry, fill, stroke, sw = op
            extra = (' stroke="%s" stroke-width="%g"' % (_svg_col(stroke), sw)) if stroke else ""
            els.append('<ellipse cx="%g" cy="%g" rx="%g" ry="%g" fill="%s"%s/>'
                       % (cx, cy, rx, ry, _svg_col(fill) if fill else "none", extra))
        elif kind == "rect":
            _, x, y, w_, h_, rad, fill, stroke, sw = op
            extra = (' stroke="%s" stroke-width="%g"' % (_svg_col(stroke), sw)) if stroke else ""
            els.append('<rect x="%g" y="%g" width="%g" height="%g" rx="%g" fill="%s"%s/>'
                       % (x, y, w_, h_, rad, _svg_col(fill) if fill else "none", extra))
        elif kind in ("poly", "star"):
            if kind == "poly":
                _, pts, fill, stroke, sw = op
            else:
                _, cx, cy, size, fill, stroke, sw, inner = op
                pts = star_pts(cx, cy, size, inner)
            pts_s = " ".join("%.2f,%.2f" % (x, y) for x, y in pts)
            extra = (' stroke="%s" stroke-width="%g" stroke-linejoin="round"'
                     % (_svg_col(stroke), sw)) if stroke else ""
            els.append('<polygon points="%s" fill="%s"%s/>'
                       % (pts_s, _svg_col(fill) if fill else "none", extra))
        elif kind == "ring":
            _, cx, cy, r, c, w_ = op
            els.append('<circle cx="%g" cy="%g" r="%g" fill="none" stroke="%s" stroke-width="%g"/>'
                       % (cx, cy, r, _svg_col(c), w_))
        elif kind == "line":
            _, x0, y0, x1, y1, c, w_ = op
            els.append('<line x1="%g" y1="%g" x2="%g" y2="%g" stroke="%s" stroke-width="%g" '
                       'stroke-linecap="round"/>' % (x0, y0, x1, y1, _svg_col(c), w_))
        elif kind == "spoly":
            _, pts, c, w_ = op
            pts_s = " ".join("%.2f,%.2f" % (x, y) for x, y in pts)
            els.append('<polyline points="%s" fill="none" stroke="%s" stroke-width="%g" '
                       'stroke-linecap="round" stroke-linejoin="round"/>' % (pts_s, _svg_col(c), w_))
    defs = ""
    if blurs:
        if single_blur:
            defs = ('<defs><filter id="opblur" x="-60%" y="-60%" width="220%" height="220%">'
                    '<feGaussianBlur stdDeviation="2.5"/></filter></defs>')
        else:
            defs = '<defs>' + "".join(
                '<filter id="%s" x="-80%%" y="-80%%" width="260%%" height="260%%">'
                '<feGaussianBlur stdDeviation="%g"/></filter>' % (blur_ids[bl], bl) for bl in blurs) + '</defs>'
    if grads:
        defs += '<defs>' + "".join(grads) + '</defs>'
    return "".join(els), defs


def ops_svg(ops, w, h):
    body, defs = _ops_svg_parts(ops)
    return svg_doc(w, h, body, defs)


def lock_state_img(im):
    """锁定态：灰度 + 60% 不透明（ued-spec §11.6：未解锁徽章灰度/60%）。"""
    g = im.convert("L").convert("RGBA")
    a = im.split()[3].point(lambda p: int(p * 0.6))
    g.putalpha(a)
    return g


def save_ops(name, ops, w, h, locked=False):
    """输出 PNG@2x + SVG；locked=True 时再输出 _locked 变体（灰度 + 60% alpha）。"""
    png = finish(render_ops(ops, w, h), w, h)
    save(name, png, ops_svg(ops, w, h))
    if locked:
        lock_state_img(png).save(os.path.join(ASSETS_DIR, sub_dir, name + "_locked.png"))
        body, defs = _ops_svg_parts(ops)
        lsvg = svg_doc(w, h, '<g filter="url(#gray)" opacity="0.6">%s</g>' % body,
                       '<defs><filter id="gray"><feColorMatrix type="saturate" values="0"/></filter></defs>'
                       + defs)
        with open(os.path.join(ASSETS_DIR, sub_dir, name + "_locked.svg"), "w", encoding="utf-8") as f:
            f.write(lsvg)
        print("  %s/%s_locked (.png/.svg)" % (sub_dir, name))
    return png


# ---------------------------------------------------------------- v1.1：每日挑战入口图标（R-101，96×96）
def daily_icon_ops():
    bgx, darkx = (255, 159, 67), (240, 130, 40)
    red, cream = (255, 107, 107), (255, 253, 248)
    gold, gold_d = (255, 217, 61), (226, 158, 0)
    return [
        o_blur(48, 89, 30, 5, (93, 64, 55, 75), 2.5),
        # 圆角方块底 + 立体底边 + 顶部高光
        o_rect(6, 8, 84, 82, 22, darkx),
        o_rect(6, 6, 84, 80, 22, bgx),
        o_ellipse(48, 19, 31, 9, (255, 255, 255, 45)),
        # 日历页 + 莓红表头
        o_rect(24, 27, 48, 47, 8, cream),
        o_rect(24, 27, 48, 14, 8, red),
        o_rect(24, 34, 48, 7, 0, red),
        # 装订环
        o_rect(35, 20, 6, 14, 3, cream),
        o_rect(55, 20, 6, 14, 3, cream),
        # 金色星
        o_star(48, 58, 13, gold, gold_d, 2.5),
        o_star(48, 57, 6.5, (255, 238, 160)),
    ]


# ---------------------------------------------------------------- v1.1：成就入口图标（R-102 入口胶囊用，96×96）
def trophy_icon_ops():
    c, cream = (255, 159, 67), (255, 253, 248)
    cup = [(28, 18), (68, 18), (66, 34), (60, 44), (53, 50), (53, 58),
           (64, 64), (64, 74), (32, 74), (32, 64), (43, 58), (43, 50),
           (36, 44), (30, 34)]
    return [
        o_ring(29, 34, 11, c, 6),
        o_ring(67, 34, 11, c, 6),
        o_poly(cup, c),
        o_star(48, 32, 8, cream),
        o_rect(37, 68, 22, 3, 1.5, cream),
    ]


# ---------------------------------------------------------------- v1.1：7 枚成就徽章（R-102，96×96）
ACHIEVEMENTS = [
    ("a_first_win", "初次启程"),
    ("a_level10", "星球通关者"),
    ("a_pure3", "零道具三星"),
    ("a_all_star", "全三星收藏家"),
    ("a_rescue", "绝处逢生"),
    ("a_combo5", "五连消"),
    ("a_daily3", "打卡三天"),
]
BADGE_COLORS = {
    "a_first_win": (107, 203, 119),   # 绿
    "a_level10":   (155, 93, 229),    # 紫
    "a_pure3":     (0, 187, 249),     # 青
    "a_all_star":  (255, 201, 60),    # 金
    "a_rescue":    (255, 107, 107),   # 莓红
    "a_combo5":    (255, 159, 67),    # 暖橙
    "a_daily3":    (241, 91, 181),    # 粉
}
BADGE_W = BADGE_H = 96


def badge_base(bg):
    """统一徽章底座：12 瓣花边圆盘 + 内亮环 + 顶部高光 + 柔和投影。"""
    dark = tuple(int(c * 0.78) for c in bg)
    ops = [o_blur(48, 86, 27, 5, (93, 64, 55, 70), 2.5)]
    for i in range(12):
        a = math.radians(i * 30 + 15)
        ops.append(o_circle(48 + 37 * math.cos(a), 46 + 37 * math.sin(a), 6.2, dark))
    ops.append(o_circle(48, 46, 37, bg))
    ops.append(o_ring(48, 46, 32, (255, 255, 255, 120), 2))
    ops.append(o_ellipse(48, 32, 24, 8.5, (255, 255, 255, 40)))
    return ops


def badge_ops(aid):
    bg = BADGE_COLORS[aid]
    ops = badge_base(bg)
    if aid == "a_first_win":
        # 小旗 + 启程
        ops += [
            o_ellipse(48, 68, 17, 4.5, (255, 255, 255, 70)),
            o_line(37, 24, 37, 67, (255, 253, 248), 5),
            o_poly([(39, 25), (67, 35), (39, 45)], (255, 217, 61), (226, 158, 0), 2),
            o_circle(62, 58, 2.5, (255, 255, 255, 200)),
            o_circle(56, 64, 1.8, (255, 255, 255, 160)),
        ]
    elif aid == "a_level10":
        # 星球 + 轨道 + 星
        ops += [
            o_ring(48, 46, 25, (255, 255, 255, 90), 2),
            o_circle(48, 47, 16, (77, 150, 255)),
            o_ellipse(42, 40, 6, 4, (255, 255, 255, 70)),
            o_circle(53, 51, 4, (58, 125, 230)),
            o_circle(44, 54, 2.4, (58, 125, 230)),
            o_circle(56, 40, 2, (58, 125, 230)),
            o_star(69, 24, 6.5, (255, 217, 61), (226, 158, 0), 1.5),
            o_star(26, 62, 4.5, (255, 217, 61)),
            o_star(28, 24, 3.5, (255, 217, 61)),
        ]
    elif aid == "a_pure3":
        # 三颗金星（零道具三星）
        ops += [
            o_star(48, 42, 17, (255, 217, 61), (226, 158, 0), 2.5),
            o_star(48, 41, 9, (255, 238, 160)),
            o_star(26, 56, 10, (255, 217, 61), (226, 158, 0), 2),
            o_star(70, 56, 10, (255, 217, 61), (226, 158, 0), 2),
            o_circle(66, 26, 2.4, (255, 255, 255, 220)),
            o_circle(30, 26, 1.8, (255, 255, 255, 180)),
        ]
    elif aid == "a_all_star":
        # 皇冠 + 金星（全三星收藏家）
        crown = [(29, 63), (24, 36), (38, 47), (48, 30), (58, 47), (72, 36), (67, 63)]
        ops += [
            o_poly(crown, (155, 93, 229), (120, 70, 196), 2.5),
            o_rect(27, 61, 42, 7, 3.5, (120, 70, 196)),
            o_circle(24, 34, 3.4, (255, 253, 248)),
            o_circle(48, 28, 3.8, (255, 253, 248)),
            o_circle(72, 34, 3.4, (255, 253, 248)),
            o_star(48, 51, 6.5, (255, 217, 61)),
            o_circle(38, 55, 2.2, (255, 217, 61)),
            o_circle(58, 55, 2.2, (255, 217, 61)),
        ]
    elif aid == "a_rescue":
        # 救生圈（绝处逢生）
        ops += [
            o_circle(48, 46, 19, (255, 253, 248)),
            o_circle(48, 46, 9.5, bg),
            o_rect(43.5, 27.5, 9, 8, 2.5, (255, 107, 107)),
            o_rect(43.5, 56.5, 9, 8, 2.5, (255, 107, 107)),
            o_rect(29.5, 41.5, 8, 9, 2.5, (255, 107, 107)),
            o_rect(58.5, 41.5, 8, 9, 2.5, (255, 107, 107)),
        ]
    elif aid == "a_combo5":
        # 闪电 + 5 颗彩色连击点（五连消）
        bolt = [(55, 19), (34, 50), (46, 50), (40, 72), (62, 41), (50, 41)]
        ops.append(o_poly(bolt, (255, 253, 248), (226, 158, 0), 2))
        for x, yy, c in ((22, 60, (255, 107, 107)), (31, 71, (255, 217, 61)),
                         (48, 76, (107, 203, 119)), (65, 71, (77, 150, 255)),
                         (74, 60, (155, 93, 229))):
            ops.append(o_circle(x, yy, 3.2, c))
    elif aid == "a_daily3":
        # 日历 + 三颗金星（打卡三天）
        ops += [
            o_rect(27, 29, 42, 41, 7, (255, 253, 248)),
            o_rect(27, 29, 42, 14, 7, (255, 159, 67)),
            o_rect(27, 36, 42, 7, 0, (255, 159, 67)),
            o_rect(35, 24, 5, 11, 2.5, (255, 217, 61)),
            o_rect(56, 24, 5, 11, 2.5, (255, 217, 61)),
            o_star(37, 57, 6, (255, 217, 61), (226, 158, 0), 1.2),
            o_star(48, 57, 6, (255, 217, 61), (226, 158, 0), 1.2),
            o_star(59, 57, 6, (255, 217, 61), (226, 158, 0), 1.2),
        ]
    return ops


# ---------------------------------------------------------------- v1.1：分享卡底板（R-104，750×1000，对齐 ued-spec §11.4）
SHARE_W, SHARE_H = 750, 1000


def share_ops():
    ops = []
    # 边角轻装饰（低透明度；均在安全边距 x 48..702 / y 40..960 内，不干扰文字与星组区）
    ops += [
        o_circle(70, 78, 10, (255, 217, 61, 110)),
        o_circle(104, 52, 5, (255, 159, 67, 110)),
        o_circle(680, 82, 9, (255, 107, 107, 100)),
        o_circle(646, 52, 5, (77, 150, 255, 100)),
        o_star(56, 122, 7, (255, 217, 61, 120)),
        o_star(694, 122, 7, (255, 217, 61, 120)),
        o_circle(62, 930, 8, (155, 93, 229, 100)),
        o_star(690, 928, 7, (107, 203, 119, 110)),
        # 顶部装饰星：两侧各 1 颗 28×28 #FFD93D 于 (95,150)、(655,150)
        o_star(95, 150, 15, (255, 217, 61), (240, 165, 0), 2),
        o_star(655, 150, 15, (255, 217, 61), (240, 165, 0), 2),
        # 橙色短横线 120×6 圆角 #FF9F43，居中 y=214（x 315..435）
        o_rect(315, 211, 120, 6, 3, (255, 159, 67)),
        # 主体信息卡 (48, 300, 654, 560) 圆角 32，白 72%，描边 2px #EADFCF
        o_rect(48, 300, 654, 560, 32, (255, 255, 255, 184), (234, 223, 207), 2),
    ]
    # 底部装饰小图案行：8 个图案色小形状 24×24、间距 18、居中 y=902、opacity 0.5
    for i, (name, kind, color) in enumerate(PATTERNS):
        cx = 228 + i * 42
        c = col(color, 128)
        if kind == "circle":
            ops.append(o_circle(cx, 902, 12, c))
        else:
            ops.append(o_poly(shape_pts_abs(kind, cx, 902, 12), c))
    return ops


def share_bg_png():
    img = new_img(SHARE_W, SHARE_H)
    d = ImageDraw.Draw(img)
    top, bot = (255, 246, 233), (255, 232, 204)   # #FFF6E9 → #FFE8CC
    for y in range(int(SHARE_H * SS)):
        t = y / (SHARE_H * SS - 1)
        c = tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3))
        d.line([(0, y), (img.width, y)], fill=c + (255,))
    img = Image.alpha_composite(img, render_ops(share_ops(), SHARE_W, SHARE_H))
    return finish(img, SHARE_W, SHARE_H)


def share_bg_svg():
    body, defs = _ops_svg_parts(share_ops())
    grad = ('<defs><linearGradient id="sbg" x1="0" y1="0" x2="0" y2="1">'
            '<stop offset="0" stop-color="#FFF6E9"/><stop offset="1" stop-color="#FFE8CC"/>'
            '</linearGradient></defs>'
            '<rect width="%g" height="%g" fill="url(#sbg)"/>' % (SHARE_W, SHARE_H))
    return svg_doc(SHARE_W, SHARE_H, grad + body, defs)


# ---------------------------------------------------------------- v1.2 视觉奖励 MVP：「星夜」主题皮肤（assets/skins/starry/）
# 依据 docs/visual-rewards-validation.md §2.2/§2.4/§4.2/§10（owner 2026-12-20 批准）：
# - 牌面 16 张（8 图案 × 明/暗）+ 对局背景 board_bg：与原资产同逻辑尺寸（72×96 / 710×880），
#   渲染口径不变（render.js 直接 drawImage 到逻辑尺寸；PNG @2x，SVG 母版）。
# - 全部程序化自绘、无文字内嵌；旧 v1/v1.1 资产与既有函数输出字节不变（本段只写 assets/skins/starry/）。
# - 主题设计：深空靛蓝渐变「星卡」+ 金色星边 + 星尘/四角星芒 + 宝石高光图案；暗牌沉入夜色
#   （无金边/无光晕/无星芒，图案降饱和变暗），明/暗层级一眼可分；8 图案形状沿用默认语义。
STARRY_ID = "starry"
STARRY_TX, STARRY_TY, STARRY_TW, STARRY_TH, STARRY_TR = 1, 1, 70, 94, 9
STARRY_SHAPE_SIZE = 20.5
STARRY_CX, STARRY_CY = 36.0, 47.5

STARRY_PATTERNS = [
    # (图案名, 形状, 主色 bright, 高光 light, 深色描边 deep)
    ("circle",   "circle",   (255, 107, 142), (255, 208, 219), (184, 52, 90)),
    ("triangle", "triangle", (255, 179, 71),  (255, 228, 181), (190, 120, 20)),
    ("square",   "square",   (255, 224, 102), (255, 247, 196), (194, 154, 18)),
    ("star",     "star",     (123, 240, 166), (220, 255, 232), (44, 154, 90)),
    ("heart",    "heart",    (255, 143, 216), (255, 217, 243), (194, 64, 143)),
    ("diamond",  "diamond",  (181, 146, 255), (232, 220, 255), (110, 68, 212)),
    ("hexagon",  "hexagon",  (109, 174, 255), (214, 233, 255), (49, 104, 204)),
    ("cross",    "cross",    (91, 231, 255),  (214, 251, 255), (21, 151, 188)),
]

# 星夜 VFX 色板（assets/skins/starry/skin.json 的 vfx 块同源；接入说明见 assets/skins/starry/README.md）
STARRY_VFX = {
    "particles": {
        "colors": ["#FFE08A", "#9AE8FF", "#FFF6D8", "#FFA8DD"],
        "images": ["fx/particle_star.png", "fx/particle_spark.png", "fx/particle_dot.png", "fx/particle_moon.png"],
        "perBurst": 12, "perBurstCombo": 14, "maxPerBurst": 16, "lifeMs": 380,
        "speed": [140, 280], "comboSpeedMul": 1.5,
    },
    "burstRing": {"colors": ["#FFE08A", "#8FE3FF"], "durationMs": 180, "maxScale": 1.4, "width": 5},
    "flashTint": "#FFF1C9",
    "glowTint": "#FFE9A8",
    "comboText": {"fill": "#FFE066", "stroke": "#1E2258", "strokeWidth": 6, "fontSize": 48},
    "confetti": {"colors": ["#FFE08A", "#8FE3FF", "#C9A8FF", "#FF9EDB"],
                 "images": ["fx/confetti_1.png", "fx/confetti_2.png", "fx/confetti_3.png", "fx/confetti_4.png"],
                 "count": 60},
    "trail": {"colors": ["#FFF2B8", "#9AD8FF"], "lifeMs": 120, "maxActive": 8, "perFrame": 2, "landingSparks": 4},
    "ambient": {"colors": ["#FFFFFF", "#FFE9A8", "#9AD8FF"], "count": 12, "alphaMax": 0.35, "updateHz": 24,
                "screens": ["start"], "inGame": 0},
    "hint": {"color": "#FFE066", "glow": "rgba(255,224,102,0.9)"},
    "dangerRed": "#FF6B6B",
}

STARRY_BOARD_STOPS = [(0.0, (12, 15, 48)), (0.55, (22, 26, 78)), (1.0, (44, 28, 86))]
STARRY_CONFETTI_COLORS = [(255, 224, 138), (143, 227, 255), (201, 168, 255), (255, 158, 219)]
STARRY_DIM_BASE = (36, 42, 96)


def mix_col(a, b, t):
    """颜色线性混合：a*(1-t) + b*t（返回 RGB 三元组）。"""
    return tuple(int(round(a[i] * (1 - t) + b[i] * t)) for i in range(3))


def starry_dim_color(bright):
    """暗牌图案主色：向深蓝底混合 52%（降饱和 + 降亮度），仍保留形状与色相可辨。"""
    return mix_col(bright, STARRY_DIM_BASE, 0.52)


def _shape_op(kind, cx, cy, size, fill, stroke=None, sw=0):
    if kind == "circle":
        return o_circle(cx, cy, size, fill, stroke, sw)
    return o_poly(shape_pts_abs(kind, cx, cy, size), fill, stroke, sw)


def star_4pt_pts(cx, cy, size, inner=0.24):
    """四角星芒（4 尖星，尖角朝上下左右；inner 为腰部收缩比）。"""
    pts = []
    for i in range(8):
        r = size if i % 2 == 0 else size * inner
        a = math.radians(-90 + i * 45)
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


# 牌面星尘（固定坐标，避免随机噪点增大 PNG 体积）：(x, y, r, color)
STARRY_DUST = [
    (11.5, 17.5, 1.0, (255, 255, 255, 140)),
    (56.5, 22.0, 0.8, (255, 233, 168, 150)),
    (62.5, 41.0, 0.9, (255, 255, 255, 115)),
    (10.0, 52.0, 0.8, (191, 228, 255, 130)),
    (61.0, 76.0, 1.0, (255, 233, 168, 120)),
    (13.0, 71.0, 0.7, (255, 255, 255, 105)),
    (48.0, 84.0, 0.8, (191, 228, 255, 120)),
    (24.0, 12.0, 0.7, (255, 255, 255, 100)),
]
STARRY_DUST_DIM = [
    (11.5, 17.5, 0.9, (210, 220, 255, 60)),
    (62.5, 41.0, 0.8, (210, 220, 255, 50)),
    (13.0, 71.0, 0.7, (210, 220, 255, 46)),
    (48.0, 84.0, 0.8, (210, 220, 255, 46)),
]


STARRY_MOTIFS = {
    "circle":   "sun",            # 红   → 太阳（圆形日轮 + 8 道焰芒）
    "triangle": "comet",          # 橙   → 彗星（圆头 + 三尾焰）
    "square":   "satellite",      # 黄   → 卫星（双方形太阳能板 + 机身 + 信号弧）
    "star":     "constellation",  # 绿   → 星座（风筝形星图：4 主星 + 尾星连线）
    "heart":    "nebula",         # 粉   → 星云（心形涡状星云团 + 内核亮星）
    "diamond":  "crystal",        # 紫   → 水晶（三棱柱晶簇）
    "hexagon":  "planet",         # 蓝   → 行星（蓝气球体 + 倾斜星环）
    "cross":    "moon",           # 青   → 月（冰蓝月牙 + 陨石坑 + 伴星）
}
STARRY_MOTIF_NAMES = {
    "sun": "太阳", "comet": "彗星", "satellite": "卫星", "constellation": "星座",
    "nebula": "星云", "crystal": "水晶", "planet": "行星", "moon": "月",
}
STARRY_MOTIF_NAMES_EN = {
    "sun": "Sun", "comet": "Comet", "satellite": "Satellite", "constellation": "Constellation",
    "nebula": "Nebula", "crystal": "Crystal", "planet": "Planet", "moon": "Moon",
}
STARRY_MOTIF_DESCS = {
    "sun": "圆形日轮 + 8 道交替长短焰芒（红/玫红）",
    "comet": "圆头 + 中央主尾与两侧尾焰扇开（橙/琥珀）",
    "satellite": "两片方形太阳能板 + 机身 + 天线信号弧（黄/金）",
    "constellation": "风筝形星图：4 主星 + 尾星由星线相连（绿/薄荷）",
    "nebula": "心形涡状星云团 + 内核四角亮星（粉/桃）",
    "crystal": "高棱柱主晶 + 两侧小晶体的紫晶簇（紫/薰衣草）",
    "planet": "蓝气球体 + 倾斜星环（前/后弧分层）+ 条带（蓝/天）",
    "moon": "冰蓝月牙 + 陨石坑 + 伴星（青/冰蓝）",
}


def arc_pts(cx, cy, rx, ry, a0, a1, rot=0.0, n=24):
    """椭圆弧采样点：参数角 a0..a1（度），rot 旋转（度，绕中心）；图像坐标 y 向下。"""
    cr, sr = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    pts = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        x, y = rx * math.cos(a), ry * math.sin(a)
        pts.append((cx + x * cr - y * sr, cy + x * sr + y * cr))
    return pts


def o_spoly(pts, color, width):
    """圆头圆角折线（星环/星线/天线弧/星球条带等）。"""
    return ("spoly", list(pts), color, width)


# ---- v2 牌面徽记：8 个主题造型（主色 main / 高光 light / 深色描边 deep；dim=True 为暗牌沉色版）
def _motif_sun(cx, cy, main, light, deep, dim):
    """太阳：圆形日轮 + 8 道交替长短焰芒。"""
    ops = []
    for i in range(8):
        ang = math.radians(-90 + i * 45)
        long_ray = (i % 2 == 0)
        R_out = 21.4 if long_ray else 17.0
        R_in = 10.2
        half = math.radians(10.2 if long_ray else 8.2)
        tip = (cx + R_out * math.cos(ang), cy + R_out * math.sin(ang))
        b1 = (cx + R_in * math.cos(ang - half), cy + R_in * math.sin(ang - half))
        b2 = (cx + R_in * math.cos(ang + half), cy + R_in * math.sin(ang + half))
        fill = main if long_ray else mix_col(main, light, 0.34)
        ops.append(o_poly([tip, b2, b1], fill, deep, 1.4 if dim else 1.7))
    ops.append(o_circle(cx, cy, 10.8, main, deep, 1.5 if dim else 1.9))
    if dim:
        ops.append(o_circle(cx - 1.2, cy - 1.4, 6.0, col(mix_col(main, light, 0.30), 70)))
    else:
        ops.append(o_circle(cx - 0.5, cy - 0.7, 8.3, mix_col(main, light, 0.52), None, 0))
        ops.append(o_circle(cx - 0.2, cy - 0.3, 5.4, mix_col(main, light, 0.82), None, 0))
        ops.append(o_ellipse(cx - 3.6, cy - 4.4, 2.6, 1.8, (255, 255, 255, 215)))
        ops.append(o_circle(cx + 6.0, cy + 6.4, 1.5, col(light, 190)))
    return ops


def _motif_comet(cx, cy, main, light, deep, dim):
    """彗星：圆头在左下，尾焰向右上 45° 扇开（中央主尾 + 两条侧尾）。"""
    H = (cx - 7.4, cy + 7.0)
    dx, dy = 0.7071, -0.7071
    px_, py_ = -dy, dx

    def LP(u, v):
        return (H[0] + u * dx + v * px_, H[1] + u * dy + v * py_)

    ops = []
    side_fill = mix_col(main, light, 0.40)
    ops.append(o_poly([LP(4.0, 5.0), LP(4.0, 7.8), LP(24.0, 11.2)], side_fill, deep, 1.3 if dim else 1.6))
    ops.append(o_poly([LP(4.0, -5.0), LP(4.0, -7.8), LP(24.0, -11.2)], side_fill, deep, 1.3 if dim else 1.6))
    ops.append(o_poly([LP(2.6, -5.4), LP(2.6, 5.4), LP(33.0, 0.0)], main, deep, 1.5 if dim else 1.9))
    if dim:
        ops.append(o_poly([LP(5.0, -2.4), LP(5.0, 0.8), LP(21.0, -0.6)], col(light, 55)))
    else:
        ops.append(o_poly([LP(5.0, -2.6), LP(5.0, 1.0), LP(23.5, -0.6)], col(light, 125)))
        ops.append(o_circle(*LP(36.0, 1.4), 1.5, col(light, 210)))
        ops.append(o_circle(*LP(39.5, -0.8), 1.0, col(light, 170)))
    # 彗头
    ops.append(o_circle(H[0], H[1], 8.2, main, deep, 1.5 if dim else 2.0))
    if dim:
        ops.append(o_circle(H[0] - 1.6, H[1] - 1.8, 4.4, col(mix_col(main, light, 0.30), 70)))
    else:
        ops.append(o_circle(H[0] - 2.2, H[1] - 2.4, 4.8, mix_col(main, light, 0.62), None, 0))
        ops.append(o_ellipse(H[0] - 3.4, H[1] - 3.8, 2.3, 1.6, (255, 255, 255, 220)))
        ops.append(o_circle(H[0] + 3.2, H[1] + 3.6, 1.4, col(deep, 95)))
    return ops


def _motif_satellite(cx, cy, main, light, deep, dim):
    """卫星：两片方形太阳能板 + 中央机身 + 天线与信号弧。"""
    ops = []
    line_col = deep if dim else light
    # 连接杆
    ops.append(o_line(cx - 11.2, cy - 0.4, cx - 6.0, cy - 0.4, line_col, 2.0))
    ops.append(o_line(cx + 6.0, cy - 0.4, cx + 11.2, cy - 0.4, line_col, 2.0))
    # 两侧太阳能板
    for sx in (-1, 1):
        x0 = (cx - 23.6) if sx < 0 else (cx + 11.0)
        y0 = cy - 6.6
        w_, h_ = 12.6, 13.2
        ops.append(o_rect(x0, y0, w_, h_, 2.2, main, deep, 1.4 if dim else 1.7))
        # 板面电池格：竖 1 横 1 + 顶部亮条
        ops.append(o_line(x0 + w_ / 2, y0 + 1.4, x0 + w_ / 2, y0 + h_ - 1.4, col(deep, 190 if dim else 210), 1.1))
        ops.append(o_line(x0 + 1.4, y0 + h_ / 2, x0 + w_ - 1.4, y0 + h_ / 2, col(deep, 190 if dim else 210), 1.1))
        ops.append(o_rect(x0 + 1.6, y0 + 1.5, w_ - 3.2, 3.0, 1.2, col(light, 60 if dim else 150)))
    # 机身
    ops.append(o_rect(cx - 6.2, cy - 7.4, 12.4, 14.6, 3.2, mix_col(main, light, 0.24) if not dim else main, deep, 1.5 if dim else 1.9))
    ops.append(o_circle(cx, cy - 1.4, 2.6, deep, None, 0) if dim else o_circle(cx, cy - 1.4, 2.6, mix_col(main, deep, 0.45), None, 0))
    if not dim:
        ops.append(o_circle(cx - 0.8, cy - 2.2, 0.9, col(light, 220)))
    ops.append(o_rect(cx - 3.4, cy + 2.8, 6.8, 1.7, 0.85, col(deep, 190 if dim else 210)))
    # 尾部小推进器
    ops.append(o_rect(cx - 2.4, cy + 7.0, 4.8, 2.6, 1.3, deep))
    # 天线 + 信号弧
    ops.append(o_line(cx, cy - 7.4, cx, cy - 12.2, line_col, 2.0))
    ops.append(o_circle(cx, cy - 13.1, 2.3, main, deep, 1.2 if dim else 1.4))
    for rr_, al in ((5.0, 200), (8.3, 150)):
        arc = arc_pts(cx, cy - 13.4, rr_, rr_, -142, -38, n=12)
        ops.append(o_spoly(arc, col(line_col, (al // 2) if dim else al), 1.5 if dim else 1.8))
    return ops


def _motif_constellation(cx, cy, main, light, deep, dim):
    """星座：风筝形星图——4 颗主星连成菱形 + 右下尾星（星线 + 四角星芒）。"""
    nodes = {
        "A": (cx, cy - 16.0, 6.2),
        "B": (cx - 12.8, cy - 2.4, 5.0),
        "C": (cx + 12.8, cy - 2.4, 5.0),
        "D": (cx, cy + 7.6, 5.2),
        "E": (cx + 10.2, cy + 15.8, 3.9),
    }
    edges = [("A", "B"), ("A", "C"), ("B", "D"), ("C", "D"), ("D", "E")]
    ops = []
    line_col = mix_col(light, main, 0.22) if not dim else mix_col(light, deep, 0.35)
    for a, b in edges:
        pa, pb = nodes[a], nodes[b]
        if not dim:
            ops.append(o_spoly([(pa[0], pa[1]), (pb[0], pb[1])], col(main, 70), 5.2))
        ops.append(o_spoly([(pa[0], pa[1]), (pb[0], pb[1])], line_col, 2.0 if dim else 2.4))
    fills = {
        "A": mix_col(main, light, 0.30) if not dim else light,
        "B": mix_col(main, light, 0.55),
        "C": mix_col(main, light, 0.55),
        "D": mix_col(main, light, 0.42),
        "E": main,
    }
    if dim:
        fills = {"A": light, "B": mix_col(light, main, 0.25), "C": mix_col(light, main, 0.25),
                 "D": mix_col(light, main, 0.35), "E": main}
    for k in ("B", "C", "D", "E", "A"):
        nx, ny, sz = nodes[k]
        if not dim and k in ("A", "D"):
            ops.append(o_blur(nx, ny, sz * 1.5, sz * 1.5, col(light, 100), 4))
        ops.append(o_star(nx, ny, sz, fills[k], deep, 0.9 if dim else 1.2, inner=0.24))
    if not dim:
        ops.append(o_circle(cx - 7.5, cy - 11.5, 1.3, col(light, 215)))
        ops.append(o_circle(cx + 16.0, cy + 8.5, 1.2, col(light, 190)))
        ops.append(o_star(cx - 16.0, cy + 10.5, 2.2, col(light, 200), inner=0.24))
    return ops


def _motif_nebula(cx, cy, main, light, deep, dim):
    """星云：心形涡状星云团（4 团云朵叠加 + 旋臂弧 + 内核亮星 + 星尘）。"""
    blobs = [(cx - 3.6, cy + 3.8, 10.2), (cx + 7.0, cy - 4.8, 8.4),
             (cx + 11.6, cy + 5.2, 5.6), (cx - 12.4, cy - 4.6, 4.7)]
    ops = []
    for bx, by, br in blobs:
        ops.append(o_circle(bx, by, br + 1.5, deep))
    for bx, by, br in blobs:
        ops.append(o_circle(bx, by, br, main))
    # 受光内层（偏左上）
    for bx, by, br in blobs:
        ops.append(o_circle(bx - 1.8, by - 2.2, br * 0.56, col(mix_col(main, light, 0.58), 70 if dim else 215)))
    # 旋臂弧
    swirl = arc_pts(cx + 1.2, cy - 0.6, 10.6, 8.4, 188, 332, rot=-24, n=18)
    ops.append(o_spoly(swirl, col(light, 110 if dim else 225), 1.7 if dim else 2.2))
    # 内核亮星
    kx, ky = cx + 1.6, cy - 1.0
    if dim:
        ops.append(o_star(kx, ky, 5.2, mix_col(light, (255, 255, 255), 0.20), inner=0.24))
    else:
        ops.append(o_blur(kx, ky, 8.0, 8.0, col(light, 120), 4))
        ops.append(o_star(kx, ky, 6.8, (255, 255, 255), inner=0.24))
        ops.append(o_star(kx, ky, 3.6, col(light, 255), inner=0.30))
    if not dim:
        ops.append(o_star(cx - 14.2, cy + 11.2, 2.5, col(light, 215), inner=0.24))
        ops.append(o_star(cx + 15.8, cy - 11.6, 2.6, col(light, 205), inner=0.24))
        ops.append(o_circle(cx - 9.0, cy - 12.0, 1.2, col(light, 190)))
    return ops


def _motif_crystal(cx, cy, main, light, deep, dim):
    """水晶：中央高棱柱主晶（带切面高光）+ 两侧小晶簇 + 顶端星芒。"""
    ops = []
    left = [(cx - 14.6, cy - 4.2), (cx - 9.4, cy - 10.2), (cx - 7.0, cy + 9.2), (cx - 11.8, cy + 12.8)]
    right = [(cx + 8.4, cy + 0.4), (cx + 14.4, cy - 5.0), (cx + 17.0, cy + 12.2), (cx + 11.6, cy + 16.0)]
    center = [(cx, cy - 20.2), (cx + 9.8, cy - 10.6), (cx + 6.8, cy + 19.6), (cx - 6.8, cy + 19.6), (cx - 9.8, cy - 10.6)]
    # 侧晶
    for poly, hi in ((left, [(cx - 13.0, cy - 4.0), (cx - 9.8, cy - 8.6), (cx - 8.2, cy + 7.6), (cx - 10.8, cy + 9.8)]),
                     (right, [(cx + 10.2, cy + 0.4), (cx + 13.6, cy - 3.6), (cx + 15.4, cy + 10.4), (cx + 12.2, cy + 13.4)])):
        ops.append(o_poly(poly, mix_col(main, light, 0.10) if not dim else main, deep, 1.3 if dim else 1.6))
        ops.append(o_poly(hi, col(light, 80 if dim else 160)))
    # 主晶
    ops.append(o_poly(center, main, deep, 1.5 if dim else 1.9))
    ops.append(o_poly([(cx, cy - 18.2), (cx - 8.2, cy - 9.8), (cx - 5.8, cy + 18.0), (cx - 0.7, cy + 18.0), (cx - 0.9, cy - 9.9)],
                      col(mix_col(main, light, 0.58), 70 if dim else 210)))
    ops.append(o_poly([(cx, cy - 18.2), (cx + 8.2, cy - 9.8), (cx + 5.9, cy + 18.0), (cx + 0.9, cy + 18.0), (cx + 0.7, cy - 9.9)],
                      col(mix_col(main, deep, 0.30), 40 if dim else 150)))
    ops.append(o_line(cx, cy - 17.6, cx - 0.2, cy + 18.2, col(light, 110 if dim else 225), 1.3))
    # 顶端星芒
    if dim:
        ops.append(o_star(cx, cy - 21.2, 3.4, light, inner=0.24))
    else:
        ops.append(o_blur(cx, cy - 20.6, 6.5, 6.5, col(light, 110), 4))
        ops.append(o_star(cx, cy - 21.0, 4.4, (255, 255, 255), inner=0.24))
        ops.append(o_star(cx - 16.6, cy - 13.6, 2.3, col(light, 210), inner=0.24))
        ops.append(o_star(cx + 17.4, cy - 11.6, 2.5, col(light, 205), inner=0.24))
    return ops


def _motif_planet(cx, cy, main, light, deep, dim):
    """行星：蓝气球体 + 倾斜星环（后弧在球后、前弧压球前）+ 条带 + 陨坑。"""
    ops = []
    ring_edge = mix_col(main, light, 0.55)
    back_arc = arc_pts(cx, cy, 21.0, 6.4, 186, 354, rot=-22, n=26)
    front_arc = arc_pts(cx, cy, 21.0, 6.4, 6, 174, rot=-22, n=26)
    ops.append(o_spoly(back_arc, deep, 5.6))
    ops.append(o_spoly(back_arc, ring_edge, 3.4))
    if not dim:
        ops.append(o_spoly(back_arc, col((255, 255, 255), 110), 1.2))
    ops.append(o_circle(cx, cy, 13.0, main, deep, 1.5 if dim else 1.9))
    ops.append(o_spoly(arc_pts(cx, cy - 2.8, 12.0, 3.6, 18, 162, n=18), mix_col(main, deep, 0.38), 1.7 if dim else 2.1))
    ops.append(o_spoly(arc_pts(cx, cy + 3.2, 11.4, 3.1, 18, 162, n=18),
                       light if not dim else mix_col(light, deep, 0.30), 1.3 if dim else 1.7))
    if dim:
        ops.append(o_ellipse(cx - 4.2, cy - 4.6, 4.0, 3.0, col(mix_col(main, light, 0.30), 75)))
    else:
        ops.append(o_ellipse(cx - 4.4, cy - 4.8, 4.4, 3.2, col(light, 150)))
        ops.append(o_ellipse(cx - 5.6, cy - 6.0, 2.2, 1.6, (255, 255, 255, 215)))
        ops.append(o_circle(cx + 4.4, cy + 5.6, 1.7, col(deep, 120)))
        ops.append(o_circle(cx - 1.4, cy + 7.4, 1.2, col(deep, 100)))
    ops.append(o_spoly(front_arc, deep, 5.4))
    ops.append(o_spoly(front_arc, ring_edge, 3.2))
    if not dim:
        ops.append(o_spoly(front_arc, col((255, 255, 255), 150), 1.1))
        ops.append(o_star(cx + 17.6, cy - 15.4, 3.1, col(light, 230), inner=0.24))
        ops.append(o_circle(cx - 18.6, cy + 12.6, 1.4, col(light, 200)))
    return ops


def _motif_moon(cx, cy, main, light, deep, dim):
    """月：冰蓝月牙（缺口朝右）+ 陨石坑 + 右上伴星。"""
    mc = (cx - 1.4, cy)
    ops = [o_poly(crescent_pts(mc[0], mc[1], 19.2, 8.9, 16.4, n=34), main, deep, 1.6 if dim else 2.0)]
    if dim:
        ops.append(o_circle(mc[0] - 7.9, mc[1] - 7.2, 2.7, col(mix_col(main, light, 0.35), 80)))
        ops.append(o_circle(mc[0] - 6.4, mc[1] + 7.2, 2.3, col(deep, 90)))
    else:
        ops.append(o_circle(mc[0] - 8.2, mc[1] - 7.4, 2.7, col(light, 180)))
        ops.append(o_ellipse(mc[0] - 9.4, mc[1] - 8.5, 1.9, 1.3, (255, 255, 255, 225)))
        ops.append(o_circle(mc[0] - 6.2, mc[1] + 7.3, 2.4, col(deep, 115)))
        ops.append(o_circle(mc[0] - 8.2, mc[1] + 1.6, 1.5, col(deep, 95)))
    sx, sy = cx + 17.4, cy - 13.6
    if not dim:
        ops.append(o_blur(sx, sy, 6.6, 6.6, col(light, 95), 4))
        ops.append(o_star(sx, sy, 5.0, mix_col(light, (255, 255, 255), 0.55), inner=0.24))
        ops.append(o_circle(cx + 16.8, cy + 11.4, 2.0, col(light, 220)))
        ops.append(o_circle(cx + 19.8, cy + 14.8, 1.2, col(light, 170)))
    else:
        ops.append(o_star(sx, sy, 4.2, light, inner=0.24))
        ops.append(o_circle(cx + 16.8, cy + 11.4, 1.8, col(light, 190)))
    return ops


_STARRY_MOTIF_FUNCS = {
    "sun": _motif_sun, "comet": _motif_comet, "satellite": _motif_satellite,
    "constellation": _motif_constellation, "nebula": _motif_nebula,
    "crystal": _motif_crystal, "planet": _motif_planet, "moon": _motif_moon,
}


def starry_motif_ops(motif, cx, cy, main, light, deep, dim=False):
    """v2 牌面徽记入口（按 motif id 分派；尺寸/位置与 v1 图案一致居中于牌面）。"""
    return _STARRY_MOTIF_FUNCS[motif](cx, cy, main, light, deep, dim)


def starry_tile_ops(kind, bright, light, deep, dark=False):
    """「星夜」牌面 v2（72×96 逻辑）：深空渐变星卡 + 星尘/星芒 + v2 主题徽记。

    保留 v1 的星夜质感：金色星边、玻璃倒角内描边、顶部内高光、星尘、四角星芒、图案柔光晕；
    图案主体改用 v2 徽记（STARRY_MOTIFS），明/暗层级规则不变（暗牌去金边/光晕/星芒、降饱和沉色）。
    """
    ops = []
    tx, ty, tw, th, tr = STARRY_TX, STARRY_TY, STARRY_TW, STARRY_TH, STARRY_TR
    cx, cy = STARRY_CX, STARRY_CY
    motif = STARRY_MOTIFS[kind]
    # 投影（深蓝黑柔影）
    ops.append(o_blur(36, 91.0, 31, 4.5, (4, 6, 26, 120), 2.2))
    if dark:
        # 暗牌：石板蓝渐变、低对比蓝紫描边、无金边/无光晕/无星芒
        ops.append(o_lgrad(tx, ty, tw, th, tr,
                           [(0.0, (46, 52, 112)), (1.0, (20, 24, 64))],
                           stroke=(88, 98, 176), sw=1.6))
        ops.append(o_lgrad(3.2, 3.2, 65.6, 89.6, 7.2,
                           [(0.0, (255, 255, 255, 16)), (0.35, (255, 255, 255, 0))]))
        ops.append(o_rect(4.2, 4.2, 63.6, 87.6, 6.8, None, (255, 255, 255, 12), 1.0))
        for dx, dy, r, c in STARRY_DUST_DIM:
            ops.append(o_circle(dx, dy, r, c))
        d_main = starry_dim_color(bright)
        d_light = mix_col(light, STARRY_DIM_BASE, 0.56)
        d_deep = mix_col(deep, (20, 24, 60), 0.50)
        ops += starry_motif_ops(motif, cx, cy, d_main, d_light, d_deep, dim=True)
        return ops
    # 明牌：深空靛蓝渐变（顶部受光较亮 → 底部深蓝）+ 金色星卡描边
    ops.append(o_lgrad(tx, ty, tw, th, tr,
                       [(0.0, (68, 84, 204)), (0.42, (42, 50, 140)), (1.0, (22, 27, 86))],
                       stroke=(255, 217, 122), sw=2.0))
    # 顶部内高光 + 玻璃倒角内描边
    ops.append(o_ellipse(36, 15, 27, 11, (255, 255, 255, 28)))
    ops.append(o_lgrad(3.4, 3.4, 65.2, 89.2, 7.0,
                       [(0.0, (255, 255, 255, 36)), (0.4, (255, 255, 255, 0))]))
    ops.append(o_rect(4.4, 4.4, 63.2, 87.2, 6.8, None, (255, 255, 255, 32), 1.1))
    # 星尘 + 四角星芒（右上 / 左下）
    for dx, dy, r, c in STARRY_DUST:
        ops.append(o_circle(dx, dy, r, c))
    ops.append(o_star(59.0, 13.0, 4.8, (255, 228, 152, 240), inner=0.24))
    ops.append(o_star(11.5, 81.0, 2.9, (255, 228, 152, 175), inner=0.24))
    # 徽记柔光晕（主色 + 浅色内晕）
    ops.append(o_blur(cx, cy, 19.5, 19.5, col(bright, 108), 6))
    ops.append(o_blur(cx, cy, 11.5, 11.5, col(light, 58), 4))
    # 星座点缀：牌面两侧小星芒
    ops.append(o_star(cx - 22.5, cy - 11.4, 2.4, col(light, 215), inner=0.22))
    ops.append(o_star(cx + 22.0, cy + 10.0, 2.0, col(light, 185), inner=0.22))
    # 徽记主体
    ops += starry_motif_ops(motif, cx, cy, bright, light, deep, dim=False)
    return ops


# ---- 星夜对局背景（710×880，圆角 28；与默认 board_bg 同尺寸/同圆角，面板外透明）
# 设计：深空渐变 + 银河星尘带（点云，低透明度细点）+ 散星 + 月牙（右上）+ 流星（左上）+
# 星座（左下）+ 金色四角星芒；无大面积模糊色团，牌面区域保持干净、可读性优先。
STARRY_BOARD_STOPS = [(0.0, (15, 18, 54)), (0.55, (22, 24, 72)), (1.0, (34, 22, 78))]


def crescent_pts(cx, cy, radius, offset, inner_r, n=36):
    """月牙多边形：外圆(cx,cy,R) 减去内切圆(cx+offset,cy,inner_r)（缺口朝右）。"""
    x = (offset * offset + radius * radius - inner_r * inner_r) / (2.0 * offset)
    y = math.sqrt(max(0.0, radius * radius - x * x))
    th = math.atan2(y, x)                 # 外圆下交点角
    sweep_out = 2 * math.pi - 2 * th
    phi_top = math.atan2(-y, x - offset)  # 内圆上交点角
    sweep_in = 2 * math.pi - 2 * math.atan2(y, x - offset)
    pts = []
    for i in range(n + 1):
        a = th + sweep_out * i / n
        pts.append((cx + radius * math.cos(a), cy + radius * math.sin(a)))
    for j in range(1, n + 1):
        a = phi_top - sweep_in * j / n
        pts.append((cx + offset + inner_r * math.cos(a), cy + inner_r * math.sin(a)))
    return pts


# 月亮/星座/流星的固定落位（同时作为星点避让区）
STARRY_MOON = (604.0, 74.0)
STARRY_CONST = [(56, 832), (86, 800), (122, 812), (150, 843), (112, 860)]
STARRY_SHOOT_HEAD = (152.0, 63.0)


def starry_board_ops():
    """星夜背景装饰层（底渐变由 starry_board_png/svg 单独画；整体裁剪在圆角面板内）。"""
    ops = []
    rng = random.Random(20261220)

    # 1) 银河星尘带：左下 → 右上斜带上的细密点云（高斯密度 × 多色）
    x0, y0, x1, y1 = 20, 790, 700, 70
    dx, dy = x1 - x0, y1 - y0
    L = math.hypot(dx, dy)
    nx, ny = -dy / L, dx / L
    band_cols = [((214, 196, 255), 34), ((160, 206, 255), 30), ((255, 176, 232), 16), ((255, 255, 255), 20)]
    tw = sum(w for _, w in band_cols)
    avoid = [STARRY_MOON, STARRY_SHOOT_HEAD] + [(float(px), float(py)) for px, py in STARRY_CONST]
    n_band, guard = 0, 0
    while n_band < 820 and guard < 12000:
        guard += 1
        t = rng.uniform(0.0, 1.0)
        off = rng.gauss(0, 100) if rng.random() < 0.6 else rng.gauss(0, 48)
        bx = x0 + dx * t + nx * off
        by = y0 + dy * t + ny * off
        if not (8 < bx < 702 and 8 < by < 872):
            continue
        if any((bx - ax) ** 2 + (by - ay) ** 2 < 38 ** 2 for ax, ay in avoid):
            continue
        r = rng.uniform(0.6, 1.4) if rng.random() < 0.85 else rng.uniform(1.5, 2.4)
        a = int(max(20, min(160, rng.uniform(36, 140))))
        pick = rng.uniform(0, tw)
        acc, c = 0, band_cols[0][0]
        for cc, ww in band_cols:
            acc += ww
            if pick <= acc:
                c = cc
                break
        ops.append(o_circle(bx, by, r, col(c, a)))
        n_band += 1

    # 2) 均匀散星（白/暖金/冷蓝/淡紫）
    star_cols = [((255, 255, 255), 50), ((255, 233, 168), 26), ((191, 228, 255), 16), ((230, 214, 255), 8)]
    tw2 = sum(w for _, w in star_cols)
    placed, guard = [], 0
    while len(placed) < 96 and guard < 4000:
        guard += 1
        x = rng.uniform(10, 700)
        y = rng.uniform(10, 870)
        if any((x - ax) ** 2 + (y - ay) ** 2 < 44 ** 2 for ax, ay in avoid):
            continue
        if any((x - qx) ** 2 + (y - qy) ** 2 < 14 ** 2 for qx, qy in placed):
            continue
        placed.append((x, y))
        r = rng.uniform(0.75, 1.8) if rng.random() < 0.9 else rng.uniform(2.1, 2.7)
        a = int(rng.uniform(110, 235))
        pick = rng.uniform(0, tw2)
        acc, c = 0, star_cols[0][0]
        for cc, ww in star_cols:
            acc += ww
            if pick <= acc:
                c = cc
                break
        ops.append(o_circle(x, y, r, col(c, a)))

    # 3) 月亮（右上）：两圈阶梯光晕 + 月牙 + 亮面 + 伴星
    mx, my = STARRY_MOON
    ops += [
        o_circle(mx, my, 46, (255, 226, 156, 11)),
        o_circle(mx, my, 38, (255, 226, 156, 16)),
        o_circle(mx, my, 31, (255, 226, 156, 22)),
        o_poly(crescent_pts(mx, my, 27, 13, 23), (255, 233, 168, 255)),
        o_poly(crescent_pts(mx + 2, my - 2, 14, 7, 12), (255, 249, 222, 130)),
        o_star(mx + 20, my - 6, 5.6, (255, 244, 206, 240), inner=0.24),
    ]

    # 4) 流星（左上）：渐隐尾迹 + 头部星芒
    ops += [
        o_line(84, 100, 106, 88, (190, 216, 255, 34), 1.4),
        o_line(102, 90, 126, 77, (205, 226, 255, 72), 1.8),
        o_line(122, 79, 148, 65, (226, 238, 255, 132), 2.2),
        o_star(STARRY_SHOOT_HEAD[0], STARRY_SHOOT_HEAD[1], 6.2, (255, 246, 214, 240), inner=0.22),
    ]

    # 5) 星座（左下）：细线连线 + 亮星 + 小光晕
    cpts = STARRY_CONST
    for i in range(len(cpts) - 1):
        ops.append(o_line(cpts[i][0], cpts[i][1], cpts[i + 1][0], cpts[i + 1][1], (170, 200, 255, 64), 1.3))
    for i, (px, py) in enumerate(cpts):
        ops.append(o_circle(px, py, 6.5, (190, 220, 255, 22)))
        ops.append(o_circle(px, py, 2.7 if i in (1, 3) else 2.1, (236, 244, 255, 235)))

    # 6) 边角金色四角星芒（+ 小光晕）
    sparkles = [(64, 56, 8.5, (255, 240, 196, 235)), (654, 46, 6.5, (255, 240, 196, 220)),
                (680, 792, 7.5, (214, 234, 255, 220)), (47, 818, 5.8, (255, 240, 196, 210)),
                (352, 30, 5.2, (255, 240, 196, 200)), (118, 862, 4.6, (214, 234, 255, 200)),
                (598, 852, 4.2, (255, 240, 196, 190)), (96, 148, 4.6, (214, 234, 255, 200)),
                (646, 190, 4.2, (255, 240, 196, 200)), (36, 300, 3.8, (214, 234, 255, 170)),
                (676, 396, 3.8, (255, 240, 196, 170)), (352, 866, 4.0, (255, 240, 196, 180))]
    for sx, sy, ss, sc in sparkles:
        ops.append(o_circle(sx, sy, ss * 1.5, col(sc[:3], 22)))
        ops.append(o_poly(star_4pt_pts(sx, sy, ss, 0.22), sc))

    # 7) 面板描边：外圈蓝紫亮边 + 内圈细金线
    ops.append(o_rect(1.6, 1.6, 706.8, 876.8, 26.6, None, (124, 138, 240, 200), 2.4))
    ops.append(o_rect(7.2, 7.2, 695.6, 865.6, 21.6, None, (255, 217, 122, 78), 1.3))
    return ops


def starry_board_png():
    img = new_img(BOARD_W, BOARD_H)
    d = ImageDraw.Draw(img)
    stops = STARRY_BOARD_STOPS
    for row in range(int(BOARD_H * SS)):
        d.line([(0, row), (img.width, row)], fill=_grad_at(stops, row / (BOARD_H * SS - 1)))
    img = Image.alpha_composite(img, render_ops(starry_board_ops(), BOARD_W, BOARD_H))
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, img.width - 1, img.height - 1], radius=int(round(BOARD_R * SS)), fill=255)
    img.putalpha(mask)
    return finish(img, BOARD_W, BOARD_H)


def starry_board_svg():
    body, defs = _ops_svg_parts(starry_board_ops())
    stops = "".join('<stop offset="%g" stop-color="%s"/>' % (t, hexs(c)) for t, c in STARRY_BOARD_STOPS)
    defs2 = ('<defs><linearGradient id="sbg" x1="0" y1="0" x2="0" y2="1">%s</linearGradient>'
             '<clipPath id="sbclip"><rect width="%g" height="%g" rx="%g"/></clipPath></defs>'
             % (stops, BOARD_W, BOARD_H, BOARD_R))
    inner = ('<g clip-path="url(#sbclip)"><rect width="%g" height="%g" fill="url(#sbg)"/>%s</g>'
             % (BOARD_W, BOARD_H, body))
    return svg_doc(BOARD_W, BOARD_H, inner, defs2 + defs)


# ---- 主题 PNG 压缩：4×4 Bayer 有序抖动 + 256 色内调色板量化（保留 alpha，PNG-8）
# 说明：主题含大面积渐变，直存真彩 RGBA 体积过大（单张牌 ~19KB、背景 ~190-380KB）；
# 先做极轻量有序抖动避免暗部色带，再做 FASTOCTREE 调色板量化（PNG-8 + tRNS alpha），
# 单张牌 ~5KB、背景 ~45KB，满足「新增运行期 PNG ≤150KB」；解码后逐像素 drawImage 不受影响。
_STARRY_BAYER4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


def dither_rgba(img, step, cell=1):
    """4×4 Bayer 有序抖动（纯 PIL，无第三方依赖）；cell 为抖动单元边长（@2x 像素）。"""
    from PIL import ImageChops
    W, H = img.size
    w, h = (W + cell - 1) // cell, (H + cell - 1) // cell
    rows = []
    for y in range(4):
        row4 = bytes([int(round((_STARRY_BAYER4[y][x] + 0.5) / 16.0 * step)) for x in range(4)])
        rows.append((row4 * (w // 4 + 1))[:w])
    data = b"".join(rows[y % 4] for y in range(h))
    off = Image.frombytes("L", (w, h), data)
    if cell > 1:
        off = off.resize((W, H), Image.NEAREST)
    off_rgb = Image.merge("RGB", (off, off, off))
    rgb = ImageChops.add(img.convert("RGB"), off_rgb, scale=1, offset=-step // 2)
    rgb.putalpha(img.getchannel("A"))
    return rgb


def save_theme_png(img, path, colors=128, dither_step=12, dither_cell=1):
    """主题 PNG 保存：可选有序抖动 → 调色板量化（P + tRNS）→ 优化 PNG。"""
    if dither_step:
        img = dither_rgba(img, dither_step, dither_cell)
    q = img.quantize(colors=colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    q.save(path, optimize=True)


# ---- 主题 VFX 小图（可选，8 张；与默认 fx 同名同尺寸，便于研发按包覆盖）----
def starry_particle_ops(kind):
    ops = []
    cx = cy = 16.0
    if kind == "star":
        ops.append(o_blur(cx, cy, 12.5, 12.5, (255, 224, 138, 120), 4))
        ops.append(o_poly(star_4pt_pts(cx, cy, 13.0, 0.24), (255, 234, 160, 255)))
        ops.append(o_poly(star_4pt_pts(cx, cy, 8.0, 0.28), (255, 251, 232, 255)))
        ops.append(o_circle(cx, cy, 2.4, (255, 255, 255, 255)))
    elif kind == "spark":
        ops.append(o_blur(cx, cy, 11.0, 11.0, (120, 222, 255, 110), 4))
        ops.append(o_poly(star_4pt_pts(cx, cy, 12.5, 0.14), (196, 244, 255, 255)))
        ops.append(o_poly(star_4pt_pts(cx, cy, 6.5, 0.18), (246, 254, 255, 255)))
    elif kind == "dot":
        ops.append(o_blur(cx, cy, 11.5, 11.5, (196, 186, 255, 150), 5))
        ops.append(o_circle(cx, cy, 5.6, (250, 244, 255, 230)))
        ops.append(o_circle(cx, cy, 2.6, (255, 255, 255, 255)))
    elif kind == "moon":
        ops.append(o_blur(cx, cy, 11.5, 11.5, (255, 224, 138, 95), 4))
        ops.append(o_poly(crescent_pts(cx - 0.5, cy, 10.6, 5.2, 9.0), (255, 232, 160, 255)))
        ops.append(o_poly(crescent_pts(cx - 0.2, cy - 0.4, 6.0, 3.0, 5.1), (255, 250, 230, 150)))
    return ops


def starry_confetti_ops(color):
    return [
        o_rect(0, 0, 30, 18, 4, col(color)),
        o_rect(2, 2, 26, 7, 3, (255, 255, 255, 70)),
        o_circle(23, 12.5, 1.4, (255, 255, 255, 170)),
    ]


def write_starry_skin_json(root):
    pats = []
    for name, kind, bright, light, deep in STARRY_PATTERNS:
        motif = STARRY_MOTIFS[name]
        pats.append({
            "id": name, "shape": kind,
            "motif": motif, "motifName": STARRY_MOTIF_NAMES[motif], "motifNameEn": STARRY_MOTIF_NAMES_EN[motif],
            "motifDesc": STARRY_MOTIF_DESCS[motif],
            "colors": {
                "bright": hexs(bright), "highlight": hexs(light),
                "stroke": hexs(deep), "dark": hexs(starry_dim_color(bright)),
            },
            "files": {"bright": "pieces/tile_%s.png" % name, "dark": "pieces/tile_%s_dark.png" % name},
        })
    data = {
        "id": STARRY_ID,
        "name": "星夜",
        "nameEn": "Starry Night",
        "version": 1,
        "tileMotifVersion": 2,
        "motifSet": "starry-v2",
        "type": "theme",
        "basePath": "assets/skins/starry/",
        "unlock": {"rewardId": "tile_starry", "condition": "通关第 10 关"},
        "logicalSize": {"tile": [TILE_W, TILE_H], "boardBg": [BOARD_W, BOARD_H]},
        "patternOrder": [p[0] for p in STARRY_PATTERNS],
        "patterns": pats,
        "boardBg": {"file": "backgrounds/board_bg.png", "logicalSize": [BOARD_W, BOARD_H],
                    "rounded": BOARD_R, "opaqueOutside": False},
        "vfx": STARRY_VFX,
        "notes": ("文件命名与默认资产一致（tile_<pattern>{,_dark}.png / board_bg.png / fx 同名小图）；"
                  "PNG 为 @2x（逻辑尺寸×2），按 assets.js 现有 drawImage 逻辑尺寸绘制；默认资产与键不变。"
                  "牌面图案为 v2 徽记套装（太阳/彗星/卫星/星座/星云/水晶/行星/月）：图案 id 与默认 8 图案、"
                  "色相语义一一映射（patterns[].motif / motifName / motifDesc），研发按 id 取图即可，无需改键。"),
    }
    with open(os.path.join(root, "skin.json"), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("  skins/starry/skin.json")


def build_starry_theme():
    """生成「星夜」主题皮肤到 assets/skins/starry/（PNG@2x + SVG 母版 + skin.json）。"""
    root = os.path.join(ASSETS_DIR, "skins", STARRY_ID)
    for sub in ("pieces", "backgrounds", "fx"):
        os.makedirs(os.path.join(root, sub), exist_ok=True)
    for name, kind, bright, light, deep in STARRY_PATTERNS:
        for dark in (False, True):
            ops = starry_tile_ops(kind, bright, light, deep, dark)
            png = finish(render_ops(ops, TILE_W, TILE_H), TILE_W, TILE_H)
            fn = "tile_%s%s" % (name, "_dark" if dark else "")
            save_theme_png(png, os.path.join(root, "pieces", fn + ".png"),
                           colors=64 if dark else 128,
                           dither_step=8 if dark else 12)
            with open(os.path.join(root, "pieces", fn + ".svg"), "w", encoding="utf-8") as f:
                f.write(ops_svg(ops, TILE_W, TILE_H))
            print("  skins/starry/pieces/%s (.png/.svg)" % fn)
    bpng = starry_board_png()
    save_theme_png(bpng, os.path.join(root, "backgrounds", "board_bg.png"),
                   colors=96, dither_step=12, dither_cell=1)
    with open(os.path.join(root, "backgrounds", "board_bg.svg"), "w", encoding="utf-8") as f:
        f.write(starry_board_svg())
    print("  skins/starry/backgrounds/board_bg (.png/.svg)")
    for kind in ("star", "spark", "dot", "moon"):
        ops = starry_particle_ops(kind)
        png = finish(render_ops(ops, 32, 32), 32, 32)
        save_theme_png(png, os.path.join(root, "fx", "particle_%s.png" % kind),
                       colors=32, dither_step=6)
        with open(os.path.join(root, "fx", "particle_%s.svg" % kind), "w", encoding="utf-8") as f:
            f.write(ops_svg(ops, 32, 32))
        print("  skins/starry/fx/particle_%s (.png/.svg)" % kind)
    for i, c in enumerate(STARRY_CONFETTI_COLORS, 1):
        ops = starry_confetti_ops(c)
        png = finish(render_ops(ops, 30, 18), 30, 18)
        save_theme_png(png, os.path.join(root, "fx", "confetti_%d.png" % i),
                       colors=32, dither_step=0)
        with open(os.path.join(root, "fx", "confetti_%d.svg" % i), "w", encoding="utf-8") as f:
            f.write(ops_svg(ops, 30, 18))
        print("  skins/starry/fx/confetti_%d (.png/.svg)" % i)
    write_starry_skin_json(root)


# ---------------------------------------------------------------- v1.3 第二套主题「晨曦」Dawn（assets/skins/dawn/）
# 依据：docs/skin-reward-plan.md §1/§1.1/§1.2（晨曦=暖橘/桃粉/奶油金/天青；8 徽记方向：日出/热气球/风筝/
# 彩虹/气球/灯塔/飞鸟/云朵；常驻早期里程碑：通关第 5 关，以产品/owner 最终为准）+ owner 2026-12-20 批准。
# - 与星夜 v2 同质量门禁：8 徽记轮廓两两不同、色相语义逐色延续（红=circle…青=cross）、明/暗层级清晰、
#   54×72 / 36×48 / 72×96 可辨；整套 = 16 牌面 + board_bg + VFX 色板/小图；全程序化自绘、无文字内嵌。
# - 风格差异：星夜=深空高对比；晨曦=高亮暖调「纸雕/柔光」风（奶油金日光牌面 + 桃粉/暖橘/天青晨曦天空），
#   暗牌 = 暮色紫褐（降饱和沉入暮色），亮/暗/背景三层分明。
# - 既有默认/星夜资产与输出字节不变（本段只写 assets/skins/dawn/）。
DAWN_ID = "dawn"
DAWN_TX, DAWN_TY, DAWN_TW, DAWN_TH, DAWN_TR = 1, 1, 70, 94, 9
DAWN_CX, DAWN_CY = 36.0, 47.5

DAWN_PATTERNS = [
    # (图案 ID, 默认形状, 主色 bright, 高光 light, 深色描边 deep)
    ("circle",   "circle",   (250, 101, 88),  (255, 212, 199), (186, 56, 42)),    # 红 → 日出
    ("triangle", "triangle", (247, 138, 44),  (255, 222, 180), (186, 96, 16)),    # 橙 → 热气球
    ("square",   "square",   (232, 170, 40),  (255, 236, 164), (160, 112, 10)),   # 黄 → 风筝
    ("star",     "star",     (63, 191, 136),  (214, 247, 228), (36, 130, 88)),    # 绿 → 彩虹
    ("heart",    "heart",    (247, 107, 158), (255, 214, 228), (186, 68, 112)),   # 粉 → 气球
    ("diamond",  "diamond",  (154, 107, 232), (232, 216, 255), (100, 62, 176)),   # 紫 → 灯塔
    ("hexagon",  "hexagon",  (60, 152, 232),  (207, 232, 255), (36, 98, 172)),    # 蓝 → 飞鸟
    ("cross",    "cross",    (63, 186, 208),  (216, 247, 251), (32, 128, 150)),   # 青 → 云朵
]
DAWN_MOTIFS = {
    "circle": "sunrise", "triangle": "hotair", "square": "kite", "star": "rainbow",
    "heart": "balloon", "diamond": "lighthouse", "hexagon": "bird", "cross": "cloud",
}
DAWN_MOTIF_NAMES = {
    "sunrise": "日出", "hotair": "热气球", "kite": "风筝", "rainbow": "彩虹",
    "balloon": "气球", "lighthouse": "灯塔", "bird": "飞鸟", "cloud": "云朵",
}
DAWN_MOTIF_NAMES_EN = {
    "sunrise": "Sunrise", "hotair": "Hot-air Balloon", "kite": "Kite", "rainbow": "Rainbow",
    "balloon": "Balloon", "lighthouse": "Lighthouse", "bird": "Bird", "cloud": "Cloud",
}
DAWN_MOTIF_DESCS = {
    "sunrise": "半圆日轮从地平线升起 + 7 道扇开晨光（红/珊瑚）",
    "hotair": "条纹气囊 + 吊篮 + 细绳（橙/暖橘）",
    "kite": "菱形纸鸢（十字骨/双色切面）+ 飘带尾巴（黄/金）",
    "rainbow": "五色彩虹拱（外弧主绿）+ 两端云朵（绿/薄荷）",
    "balloon": "心形气球 + 结扣 + 飘动细线（粉/桃）",
    "lighthouse": "条纹灯塔 + 暖金灯室 + 两侧光束 + 礁石（紫/薰衣草）",
    "bird": "飞鸟：V 形双翼 + 圆头/尖喙 + 分叉尾羽（蓝/天）",
    "cloud": "团团青云（多层云朵）+ 顶部探出的暖金小太阳（青/天青）",
}

# 晨曦 VFX 色板（assets/skins/dawn/skin.json 的 vfx 块同源）
DAWN_VFX = {
    "particles": {
        "colors": ["#FFE08A", "#FFB37A", "#FF9EB5", "#8FE3E8", "#FFF6DC"],
        "images": ["fx/particle_sun.png", "fx/particle_petal.png", "fx/particle_puff.png", "fx/particle_spark.png"],
        "perBurst": 12, "perBurstCombo": 14, "maxPerBurst": 16, "lifeMs": 380,
        "speed": [140, 280], "comboSpeedMul": 1.5,
    },
    "burstRing": {"colors": ["#FFD27A", "#FF9EB5"], "durationMs": 180, "maxScale": 1.4, "width": 5},
    "flashTint": "#FFF3D6",
    "glowTint": "#FFE6B0",
    "comboText": {"fill": "#FF5E4A", "stroke": "#FFF6E6", "strokeWidth": 6, "fontSize": 48},
    "confetti": {"colors": ["#FFB36B", "#FF8FB3", "#FFD96B", "#7FDCE3"],
                 "images": ["fx/confetti_1.png", "fx/confetti_2.png", "fx/confetti_3.png", "fx/confetti_4.png"],
                 "count": 60},
    "trail": {"colors": ["#FFE6A8", "#FFC2A0"], "lifeMs": 120, "maxActive": 8, "perFrame": 2, "landingSparks": 4},
    "ambient": {"colors": ["#FFF6DF", "#FFC9A6", "#B9ECF2"], "count": 12, "alphaMax": 0.35, "updateHz": 24,
                "screens": ["start"], "inGame": 0},
    "hint": {"color": "#FF7A3D", "glow": "rgba(255,122,61,0.9)"},
    "dangerRed": "#FF6B6B",
}

DAWN_DIM_BASE = (130, 114, 128)          # 暗牌图案向暮色紫灰混合的基底色
DAWN_DUST = [
    (11.5, 17.5, 0.95, (255, 176, 120, 130)),
    (56.5, 22.0, 0.8, (255, 206, 130, 140)),
    (62.5, 41.0, 0.85, (255, 150, 130, 110)),
    (10.0, 52.0, 0.8, (255, 196, 140, 115)),
    (61.0, 76.0, 0.95, (255, 180, 120, 110)),
    (13.0, 71.0, 0.7, (255, 160, 140, 100)),
    (48.0, 84.0, 0.8, (255, 204, 140, 105)),
    (24.0, 12.0, 0.7, (255, 232, 190, 130)),
]
DAWN_DUST_DIM = [
    (11.5, 17.5, 0.85, (214, 196, 206, 60)),
    (62.5, 41.0, 0.8, (214, 196, 206, 50)),
    (13.0, 71.0, 0.7, (214, 196, 206, 46)),
    (48.0, 84.0, 0.8, (214, 196, 206, 46)),
]


def dawn_dim_color(bright):
    """暗牌图案主色：向暮色紫灰混合 50%（降饱和 + 降亮度），仍保留轮廓与色相可辨。"""
    return mix_col(bright, DAWN_DIM_BASE, 0.50)


# ---- 晨曦 8 徽记（纸雕/柔光风格；轮廓两两不同）
def _dawn_sunrise(cx, cy, main, light, deep, dim):
    """日出：半圆日轮从地平线升起 + 7 道扇开晨光 + 地平线/倒影。"""
    sx, sy, R = cx, cy + 5.6, 12.6     # 日轮中心（地平线 y = cy + 12.5）
    hz = cy + 12.5
    ops = []
    # 晨光：7 道扇形光芒（在地平线以上）
    specs = [(-162, 17.6), (-138, 21.2), (-114, 18.0), (-90, 22.2), (-66, 18.0), (-42, 21.2), (-18, 17.6)]
    for ang_deg, r_tip in specs:
        a = math.radians(ang_deg)
        half = math.radians(8.6)
        r_in = 13.0
        tip = (sx + r_tip * math.cos(a), sy + r_tip * math.sin(a))
        b1 = (sx + r_in * math.cos(a - half), sy + r_in * math.sin(a - half))
        b2 = (sx + r_in * math.cos(a + half), sy + r_in * math.sin(a + half))
        fill = main if ang_deg in (-138, -90, -42) else mix_col(main, light, 0.36)
        ops.append(o_poly([tip, b2, b1], fill, deep, 1.3 if dim else 1.6))
    # 半圆日轮（地平线以上）
    semi = [(sx + R * math.cos(math.radians(a)), sy + R * math.sin(math.radians(a))) for a in range(180, 361, 12)]
    ops.append(o_poly(semi, main, deep, 1.4 if dim else 1.9))
    if dim:
        ops.append(o_poly([(sx + 7.6 * math.cos(math.radians(a)), sy + 7.6 * math.sin(math.radians(a))) for a in range(180, 361, 15)],
                          col(mix_col(main, light, 0.30), 75)))
    else:
        ops.append(o_poly([(sx + 7.8 * math.cos(math.radians(a)), sy + 7.8 * math.sin(math.radians(a))) for a in range(180, 361, 15)],
                          mix_col(main, light, 0.58)))
        ops.append(o_ellipse(sx - 4.4, sy - 5.0, 2.6, 1.7, (255, 255, 255, 220)))
        ops.append(o_circle(sx + 5.2, sy - 4.0, 1.5, col(light, 190)))
    # 地平线（纸雕地面带 + 波浪线 + 倒影短划）
    wave = [(cx - 22.4, hz + 0.6), (cx - 13.6, hz - 0.9), (cx - 5.2, hz + 0.7), (cx + 3.0, hz - 0.8),
            (cx + 11.6, hz + 0.6), (cx + 17.4, hz - 0.4), (cx + 22.4, hz + 0.4)]
    ground = wave + [(cx + 22.4, hz + 4.8), (cx - 22.4, hz + 4.8)]
    ops.append(o_poly(ground, col(mix_col(deep, main, 0.42), 120 if dim else 150)))
    ops.append(o_spoly(wave, deep, 2.4 if dim else 2.7))
    if not dim:
        for dx_, w_ in ((-10.5, 6.5), (-1.5, 5.0), (8.0, 5.5)):
            ops.append(o_line(cx + dx_, hz + 2.6, cx + dx_ + w_, hz + 2.6, col(light, 210), 1.5))
    else:
        for dx_, w_ in ((-10.5, 6.0), (2.0, 5.0)):
            ops.append(o_line(cx + dx_, hz + 2.8, cx + dx_ + w_, hz + 2.8, col(light, 150), 1.4))
    return ops


def _dawn_hotair(cx, cy, main, light, deep, dim):
    """热气球：条纹气囊 + 吊篮 + 细绳。"""
    ecy = cy - 7.6
    ops = []
    # 气囊：上半圆 + 向颈部收窄
    pts = []
    n = 40
    for i in range(n):
        t = 2 * math.pi * i / n
        s = math.sin(t)
        taper = 1.0 - 0.64 * (max(0.0, s) ** 1.7)
        pts.append((cx + 14.8 * math.cos(t) * taper, ecy + 15.2 * s))
    ops.append(o_poly(pts, main, deep, 1.4 if dim else 1.9))
    if not dim:
        # 内层亮面（纸雕分层）+ 条纹弧线 + 高光
        inner = []
        for i in range(n):
            t = 2 * math.pi * i / n
            s = math.sin(t)
            taper = 1.0 - 0.64 * (max(0.0, s) ** 1.7)
            inner.append((cx - 1.4 + 10.4 * math.cos(t) * taper, ecy - 1.0 + 10.6 * s))
        ops.append(o_poly(inner, col(mix_col(main, light, 0.48), 200)))
        for sx_ in (-7.2, 7.2):
            seam = [(cx + sx_ * (1.0 - 0.30 * max(0.0, math.sin(t))), ecy + 14.0 * math.sin(t))
                    for t in [math.pi * (-0.5 + k / 12.0) for k in range(13)]]
            ops.append(o_spoly(seam, col(deep, 110), 1.5))
        ops.append(o_ellipse(cx - 6.6, ecy - 11.4, 3.0, 5.6, col(light, 150)))
        ops.append(o_ellipse(cx - 7.6, ecy - 13.8, 1.9, 1.4, (255, 255, 255, 225)))
    else:
        hl = mix_col(main, light, 0.30)
        ops.append(o_ellipse(cx - 3.4, ecy - 3.6, 6.2, 7.6, col(hl, 70)))
    # 颈环
    ops.append(o_rect(cx - 4.4, cy + 4.6, 8.8, 3.2, 1.5, mix_col(main, deep, 0.22), deep, 1.2 if dim else 1.5))
    # 细绳
    rope = deep if dim else mix_col(main, deep, 0.45)
    ops.append(o_line(cx - 3.6, cy + 7.6, cx - 5.4, cy + 12.4, rope, 1.5 if dim else 1.7))
    ops.append(o_line(cx + 3.6, cy + 7.6, cx + 5.4, cy + 12.4, rope, 1.5 if dim else 1.7))
    # 吊篮（藤篮：浅色 + 编织纹）
    basket_fill = mix_col(light, main, 0.12) if not dim else mix_col(main, light, 0.35)
    ops.append(o_rect(cx - 6.4, cy + 12.2, 12.8, 6.6, 1.9, basket_fill, deep, 1.3 if dim else 1.7))
    if not dim:
        ops.append(o_line(cx - 5.0, cy + 14.9, cx + 5.0, cy + 14.9, col(deep, 120), 1.1))
        ops.append(o_line(cx - 5.0, cy + 16.9, cx + 5.0, cy + 16.9, col(deep, 120), 1.1))
        ops.append(o_line(cx - 2.2, cy + 13.2, cx - 2.2, cy + 18.0, col(deep, 90), 1.0))
        ops.append(o_line(cx + 2.2, cy + 13.2, cx + 2.2, cy + 18.0, col(deep, 90), 1.0))
    else:
        ops.append(o_line(cx - 4.8, cy + 15.4, cx + 4.8, cy + 15.4, col(deep, 130), 1.1))
    return ops


def _dawn_kite(cx, cy, main, light, deep, dim):
    """风筝：菱形纸鸢（十字骨/双色切面）+ 飘带尾巴与蝴蝶结。"""
    top = (cx, cy - 19.6)
    right = (cx + 14.6, cy - 5.8)
    bottom = (cx, cy + 8.8)
    left = (cx - 14.6, cy - 5.8)
    ctr = (cx, cy - 5.8)
    ops = []
    # 尾巴（先画，主体压在上面）
    tail = [(cx, cy + 8.6), (cx + 3.6, cy + 12.2), (cx + 1.2, cy + 16.0), (cx + 5.4, cy + 19.2), (cx + 3.2, cy + 22.4)]
    ops.append(o_spoly(tail, deep, 3.2 if dim else 3.6))
    ops.append(o_spoly(tail, mix_col(main, light, 0.25) if not dim else main, 1.7 if dim else 2.0))
    for (bx, by, ang) in ((cx + 3.3, cy + 12.0, 16), (cx + 4.6, cy + 18.0, -18)):
        for sgn in (-1, 1):
            a = math.radians(ang + (90 if sgn > 0 else -90))
            tipx = bx + 4.6 * math.cos(a + (0.55 if sgn > 0 else -0.55))
            tipy = by + 4.6 * math.sin(a + (0.55 if sgn > 0 else -0.55))
            ops.append(o_poly([(bx, by), (tipx, tipy - 2.6), (tipx + (1.0 if sgn > 0 else -1.0), tipy + 0.2), (tipx, tipy + 2.6)],
                              mix_col(main, light, 0.35) if not dim else mix_col(main, light, 0.25), deep, 1.1 if dim else 1.3))
    # 风筝主体（双色纸面）
    ops.append(o_poly([top, right, bottom, left], main, deep, 1.4 if dim else 1.9))
    if not dim:
        ops.append(o_poly([top, ctr, left], col(mix_col(main, light, 0.58), 220)))
        ops.append(o_poly([bottom, right, ctr], col(mix_col(main, light, 0.34), 170)))
        ops.append(o_poly([top, ctr, right], col(mix_col(main, light, 0.22), 140)))
    else:
        ops.append(o_poly([top, ctr, left], col(mix_col(main, light, 0.28), 70)))
        ops.append(o_poly([bottom, right, ctr], col(mix_col(main, light, 0.16), 55)))
    # 骨架：十字骨 + 斜拉线
    bone = deep if dim else mix_col(deep, main, 0.18)
    ops.append(o_line(top[0], top[1], bottom[0], bottom[1], bone, 1.6 if dim else 1.9))
    ops.append(o_line(left[0], left[1], right[0], right[1], bone, 1.4 if dim else 1.7))
    if not dim:
        ops.append(o_ellipse(cx - 5.2, cy - 11.8, 2.4, 1.5, (255, 255, 255, 220)))
        ops.append(o_circle(cx + 6.0, cy - 8.6, 1.5, col(light, 200)))
    return ops


def _dawn_rainbow(cx, cy, main, light, deep, dim):
    """彩虹：五色拱形（外弧主绿）+ 两端云朵。"""
    base_y = cy + 8.5
    if dim:
        bands = [(23.5, 3.8, main), (19.9, 3.4, mix_col(main, light, 0.32)), (16.3, 3.4, main),
                 (12.7, 3.4, mix_col(main, light, 0.32)), (9.1, 3.4, main)]
    else:
        bands = [(23.5, 3.8, main), (19.9, 3.4, (243, 184, 58)), (16.3, 3.4, (245, 130, 92)),
                 (12.7, 3.4, (242, 106, 158)), (9.1, 3.4, (63, 168, 224))]
    ops = []
    if not dim:
        ops.append(o_spoly(arc_pts(cx, base_y, 25.8, 25.8, 180, 360, n=36), (255, 250, 240, 240), 1.6))
    for r_, w_, c_ in bands:
        arc = arc_pts(cx, base_y, r_, r_, 180, 360, n=36)
        if dim:
            ops.append(o_spoly(arc, deep, w_ + 1.8))
            ops.append(o_spoly(arc, c_, w_))
        else:
            ops.append(o_spoly(arc, c_, w_))
    if not dim:
        ops.append(o_spoly(arc_pts(cx, base_y, 6.0, 6.0, 180, 360, n=30), (255, 250, 240, 235), 1.4))
    # 两端云朵（覆盖彩虹脚）
    cloud_fill = mix_col(light, DAWN_DIM_BASE, 0.42) if dim else (255, 250, 240, 255)
    edge = deep if dim else (238, 166, 128, 255)
    puffs = [(7.8, 1.2, 4.8), (13.2, -1.8, 6.0), (18.6, 1.0, 4.8)]
    for sgn in (-1, 1):
        for dx_, dy_, r_ in puffs:
            ops.append(o_circle(cx + sgn * dx_, base_y + dy_, r_ + 1.4, edge))
        xa, xb = sorted((cx + sgn * 6.4, cx + sgn * 24.2))
        ops.append(o_rect(xa, base_y + 0.2, xb - xa, 9.2, 4.4, edge))
        for dx_, dy_, r_ in puffs:
            ops.append(o_circle(cx + sgn * dx_, base_y + dy_, r_, cloud_fill))
        ops.append(o_rect(xa + 1.2, base_y + 1.2, (xb - xa) - 2.4, 7.0, 3.4, cloud_fill))
        if not dim:
            ops.append(o_ellipse(cx + sgn * 13.4, base_y - 4.4, 3.0, 1.8, (255, 255, 255, 215)))
            ops.append(o_ellipse(cx + sgn * 19.0, base_y - 0.8, 1.9, 1.3, (255, 255, 255, 195)))
    if not dim:
        ops.append(o_star(cx - 14.6, cy - 10.4, 2.4, col((255, 224, 138), 235), inner=0.24))
        ops.append(o_star(cx + 15.4, cy - 8.4, 2.1, col((255, 160, 140), 220), inner=0.24))
    return ops


def _dawn_balloon(cx, cy, main, light, deep, dim):
    """气球：心形气球 + 结扣 + 飘动细线。"""
    hcx, hcy, hs = cx, cy - 4.6, 17.2
    heart = [(hcx + x * hs, hcy + y * hs) for x, y in SHAPES["heart"]]
    ops = []
    # 细线（先画）
    string = [(cx, cy + 12.2), (cx + 3.6, cy + 16.2), (cx - 1.6, cy + 19.8), (cx + 2.6, cy + 23.4)]
    ops.append(o_spoly(string, deep, 1.5 if dim else 1.8))
    # 结扣
    ops.append(o_poly([(cx - 2.8, cy + 9.6), (cx + 2.8, cy + 9.6), (cx, cy + 13.4)], main, deep, 1.2 if dim else 1.5))
    # 心形气球
    ops.append(o_poly(heart, main, deep, 1.4 if dim else 1.9))
    if dim:
        ops.append(o_poly([(hcx + x * hs * 0.5 - 1.8, hcy + y * hs * 0.5 - 2.2) for x, y in SHAPES["heart"]],
                          col(mix_col(main, light, 0.30), 70)))
    else:
        ops.append(o_poly([(hcx + x * hs * 0.52 - 2.0, hcy + y * hs * 0.52 - 2.4) for x, y in SHAPES["heart"]],
                          col(mix_col(main, light, 0.58), 170)))
        ops.append(o_ellipse(hcx - 6.6, hcy - 8.2, 3.2, 2.2, (255, 255, 255, 225)))
        ops.append(o_circle(hcx + 7.6, hcy + 2.6, 1.9, col(light, 180)))
    return ops


def _dawn_lighthouse(cx, cy, main, light, deep, dim):
    """灯塔：条纹塔身 + 暖金灯室 + 两侧光束 + 礁石基座。"""
    ops = []
    # 光束（在塔后）
    if dim:
        beam_col = col(mix_col(main, light, 0.42), 90)
    else:
        beam_col = col((252, 196, 84), 185)
    ops.append(o_poly([(cx - 5.2, cy - 13.2), (cx - 22.8, cy - 18.8), (cx - 22.8, cy - 6.8)], beam_col))
    ops.append(o_poly([(cx + 5.2, cy - 13.2), (cx + 22.8, cy - 18.8), (cx + 22.8, cy - 6.8)], beam_col))
    if not dim:
        ops.append(o_poly([(cx - 5.4, cy - 13.0), (cx - 17.0, cy - 16.0), (cx - 17.0, cy - 10.6)], col((255, 224, 140), 235)))
        ops.append(o_poly([(cx + 5.4, cy - 13.0), (cx + 17.0, cy - 16.0), (cx + 17.0, cy - 10.6)], col((255, 224, 140), 235)))
    # 礁石基座
    ops.append(o_ellipse(cx, cy + 19.4, 12.4, 3.6, mix_col(deep, main, 0.35) if dim else mix_col(deep, main, 0.45)))
    if not dim:
        ops.append(o_ellipse(cx - 1.5, cy + 18.6, 8.0, 1.6, col(light, 130)))
    # 塔身（上窄下宽梯形：y cy-8.6 .. cy+18.2）
    top_y, bot_y = cy - 8.6, cy + 18.2
    def half_w(y):
        t = (y - top_y) / (bot_y - top_y)
        return 4.6 + (7.6 - 4.6) * t
    tower = [(cx - half_w(top_y), top_y), (cx + half_w(top_y), top_y), (cx + half_w(bot_y), bot_y), (cx - half_w(bot_y), bot_y)]
    ops.append(o_poly(tower, main, deep, 1.4 if dim else 1.9))
    # 塔身条纹（2 条浅色带，按梯形宽度裁剪）
    for (y0, y1) in ((cy - 0.6, cy + 3.6), (cy + 8.2, cy + 12.4)):
        w0, w1 = half_w(y0) - 0.2, half_w(y1) - 0.2
        stripe = [(cx - w0, y0), (cx + w0, y0), (cx + w1, y1), (cx - w1, y1)]
        ops.append(o_poly(stripe, (mix_col(light, DAWN_DIM_BASE, 0.45) if dim else mix_col(light, (255, 250, 240), 0.35)),
                          None if dim else col(deep, 70), 0 if dim else 1.0))
    if not dim:
        ops.append(o_ellipse(cx - 4.6, cy - 4.6, 2.2, 3.8, col(light, 130)))
    # 灯室平台 + 灯室 + 穹顶
    ops.append(o_rect(cx - 6.4, cy - 10.6, 12.8, 3.0, 1.4, mix_col(main, deep, 0.35), deep, 1.2 if dim else 1.5))
    if not dim:
        ops.append(o_blur(cx, cy - 13.2, 10.5, 10.5, (255, 226, 150, 120), 4))
    ops.append(o_rect(cx - 4.2, cy - 15.8, 8.4, 5.4, 1.0,
                      mix_col(light, (255, 240, 190), 0.6) if not dim else mix_col(main, light, 0.35), deep, 1.3 if dim else 1.6))
    ops.append(o_line(cx, cy - 15.4, cx, cy - 10.8, col(deep, 170), 1.2))
    ops.append(o_poly([(cx - 6.2, cy - 15.8), (cx + 6.2, cy - 15.8), (cx, cy - 21.4)], main, deep, 1.4 if dim else 1.8))
    ops.append(o_circle(cx, cy - 22.0, 1.7, main, deep, 1.1))
    if not dim:
        ops.append(o_circle(cx, cy - 13.2, 1.9, (255, 248, 210, 240)))
    return ops


def _dawn_bird(cx, cy, main, light, deep, dim):
    """飞鸟：饱满 V 形双翼（带羽缘缺口）+ 圆头/尖喙 + 分叉尾羽。"""
    dy = -1.0
    ops = []
    lw = [(cx - 1.0, cy + dy + 1.2), (cx - 6.8, cy + dy - 1.4), (cx - 22.0, cy + dy - 10.6),
          (cx - 20.4, cy + dy - 5.8), (cx - 15.8, cy + dy - 5.2), (cx - 17.6, cy + dy - 0.2),
          (cx - 12.6, cy + dy - 0.4), (cx - 10.6, cy + dy + 3.2), (cx - 4.0, cy + dy + 3.6), (cx - 1.0, cy + dy + 7.0)]
    rw = [(2 * cx - x, y) for x, y in lw]
    for wing, hi_alpha in ((lw, 168), (rw, 145)):
        ops.append(o_poly(wing, main, deep, 1.4 if dim else 1.8))
        if dim:
            inner = [(cx + (x - cx) * 0.55, cy + dy + (y - cy - dy) * 0.55 - 1.2) for x, y in wing]
            ops.append(o_poly(inner, col(mix_col(main, light, 0.28), 65)))
        else:
            inner = [(cx + (x - cx) * 0.58 - 0.6 * (1 if x < cx else -1), cy + (y - cy) * 0.58 - 2.2) for x, y in wing]
            ops.append(o_poly(inner, col(mix_col(main, light, 0.58), hi_alpha)))
    if not dim:
        ops.append(o_star(cx - 15.6, cy + dy - 7.4, 1.9, col(light, 220), inner=0.26))
    # 身体 + 分叉尾羽
    body = [(cx - 3.8, cy + dy + 1.8), (cx + 3.8, cy + dy + 1.8), (cx + 2.6, cy + dy + 9.4),
            (cx + 5.2, cy + dy + 15.2), (cx, cy + dy + 12.2), (cx - 5.2, cy + dy + 15.2), (cx - 2.6, cy + dy + 9.4)]
    ops.append(o_poly(body, main, deep, 1.4 if dim else 1.8))
    # 头 + 喙
    ops.append(o_circle(cx, cy + dy + 1.2, 4.0, main, deep, 1.4 if dim else 1.8))
    ops.append(o_poly([(cx + 3.5, cy + dy + 0.2), (cx + 7.0, cy + dy + 1.5), (cx + 3.6, cy + dy + 3.0)],
                      mix_col(light, (255, 214, 120), 0.6) if not dim else light, deep, 1.0 if dim else 1.3))
    if not dim:
        ops.append(o_circle(cx + 1.3, cy + dy + 0.4, 1.0, deep))
        ops.append(o_ellipse(cx - 0.2, cy + dy + 5.8, 1.8, 2.7, col(light, 165)))
        ops.append(o_ellipse(cx - 1.6, cy + dy - 0.8, 1.7, 1.0, (255, 255, 255, 215)))
    else:
        ops.append(o_ellipse(cx - 0.2, cy + dy + 6.0, 1.6, 2.4, col(light, 70)))
    return ops


def _dawn_cloud(cx, cy, main, light, deep, dim):
    """云朵：团团青云（多层云朵）+ 顶部探出的暖金小太阳。"""
    ops = []
    # 小太阳（探出云顶右上，先画）
    sunx, suny = cx + 13.4, cy - 8.6
    if not dim:
        ops.append(o_blur(sunx, suny, 8.0, 8.0, col((255, 226, 150), 120), 4))
    ops.append(o_circle(sunx, suny, 4.8, (250, 204, 88) if not dim else mix_col((250, 204, 88), DAWN_DIM_BASE, 0.50),
                        (176, 108, 40) if not dim else deep, 1.2 if dim else 1.5))
    # 云朵外轮廓（deep 层）+ 主层
    puffs_out = [(cx - 9.8, cy + 4.2, 6.9), (cx - 1.8, cy - 2.2, 9.0), (cx + 7.6, cy + 0.2, 7.8),
                 (cx + 14.6, cy + 5.0, 5.4)]
    puffs_in = [(cx - 9.8, cy + 3.0, 7.4), (cx - 1.8, cy - 3.4, 9.4), (cx + 7.6, cy - 1.0, 8.2),
                (cx + 14.6, cy + 4.0, 5.8)]
    for (px_, py_, r_) in [(a, b + 1.2, c + 1.4) for a, b, c in puffs_out]:
        ops.append(o_circle(px_, py_, r_, deep))
    ops.append(o_rect(cx - 19.2, cy + 3.6, 37.2, 11.6, 5.8, deep))
    for (px_, py_, r_) in puffs_in:
        ops.append(o_circle(px_, py_, r_, main))
    ops.append(o_rect(cx - 17.6, cy + 2.8, 34.2, 10.6, 5.2, main))
    if dim:
        ops.append(o_circle(cx - 1.6, cy - 4.0, 4.6, col(mix_col(main, light, 0.30), 75)))
        ops.append(o_ellipse(cx - 6.4, cy - 6.4, 2.2, 1.4, col(mix_col(main, light, 0.30), 70)))
    else:
        for (px_, py_, r_) in ((cx - 2.4, cy - 5.4, 5.6), (cx + 6.6, cy - 3.2, 4.8), (cx - 10.0, cy + 1.6, 3.8)):
            ops.append(o_circle(px_, py_, r_, col(mix_col(main, light, 0.58), 200)))
        ops.append(o_ellipse(cx - 3.6, cy - 8.8, 2.6, 1.5, (255, 255, 255, 225)))
        ops.append(o_ellipse(cx + 5.6, cy - 6.4, 1.7, 1.0, (255, 255, 255, 200)))
        ops.append(o_ellipse(cx - 11.6, cy + 5.6, 2.8, 1.4, col(light, 150)))
        # 小太阳光芒短线
        for ang in (-150, -120, -90, -60, -30):
            a = math.radians(ang)
            ops.append(o_line(sunx + 6.4 * math.cos(a), suny + 6.4 * math.sin(a),
                              sunx + 8.8 * math.cos(a), suny + 8.8 * math.sin(a), col((236, 170, 56), 230), 1.6))
    return ops


_DAWN_MOTIF_FUNCS = {
    "sunrise": _dawn_sunrise, "hotair": _dawn_hotair, "kite": _dawn_kite, "rainbow": _dawn_rainbow,
    "balloon": _dawn_balloon, "lighthouse": _dawn_lighthouse, "bird": _dawn_bird, "cloud": _dawn_cloud,
}


def dawn_motif_ops(motif, cx, cy, main, light, deep, dim=False):
    return _DAWN_MOTIF_FUNCS[motif](cx, cy, main, light, deep, dim)


def dawn_tile_ops(kind, bright, light, deep, dark=False):
    """「晨曦」牌面（72×96 逻辑）：奶油金日光牌面 + 暖橘金边 + 纸雕柔光徽记；暗牌=暮色紫褐沉色。"""
    ops = []
    tx, ty, tw, th, tr = DAWN_TX, DAWN_TY, DAWN_TW, DAWN_TH, DAWN_TR
    cx, cy = DAWN_CX, DAWN_CY
    motif = DAWN_MOTIFS[kind]
    # 投影（暖棕柔影）
    ops.append(o_blur(36, 91.0, 31, 4.5, (150, 86, 60, 85), 2.2))
    if dark:
        # 暗牌：暮色紫褐渐变、低对比暖灰紫描边、无金边/无光晕/无星芒
        ops.append(o_lgrad(tx, ty, tw, th, tr,
                           [(0.0, (98, 84, 100)), (1.0, (66, 56, 74))],
                           stroke=(152, 132, 150), sw=1.6))
        ops.append(o_lgrad(3.2, 3.2, 65.6, 89.6, 7.2,
                           [(0.0, (255, 255, 255, 14)), (0.35, (255, 255, 255, 0))]))
        ops.append(o_rect(4.2, 4.2, 63.6, 87.6, 6.8, None, (255, 255, 255, 10), 1.0))
        for dx, dy, r, c in DAWN_DUST_DIM:
            ops.append(o_circle(dx, dy, r, c))
        d_main = dawn_dim_color(bright)
        d_light = mix_col(light, DAWN_DIM_BASE, 0.50)
        d_deep = mix_col(deep, DAWN_DIM_BASE, 0.34)   # 暗牌描边：比暗牌主色略深、但明显亮于暮色卡面（可见）
        ops += dawn_motif_ops(motif, cx, cy, d_main, d_light, d_deep, dim=True)
        return ops
    # 明牌：奶油金渐变（顶亮 → 底暖）+ 暖橘金边
    ops.append(o_lgrad(tx, ty, tw, th, tr,
                       [(0.0, (255, 252, 243)), (0.5, (255, 244, 228)), (1.0, (255, 234, 210))],
                       stroke=(255, 172, 88), sw=2.0))
    ops.append(o_ellipse(36, 15, 27, 11, (255, 255, 255, 120)))
    ops.append(o_lgrad(3.4, 3.4, 65.2, 89.2, 7.0,
                       [(0.0, (255, 255, 255, 90)), (0.42, (255, 255, 255, 0))]))
    ops.append(o_rect(4.4, 4.4, 63.2, 87.2, 6.8, None, (255, 214, 172, 170), 1.1))
    for dx, dy, r, c in DAWN_DUST:
        ops.append(o_circle(dx, dy, r, c))
    # 角落小星芒（暖金 / 珊瑚）
    ops.append(o_star(59.0, 13.0, 4.6, (255, 188, 98, 235), inner=0.24))
    ops.append(o_star(11.5, 81.0, 2.8, (255, 150, 128, 200), inner=0.24))
    # 徽记柔光晕 + 纸雕投影
    ops.append(o_blur(cx, cy, 15.5, 15.5, col(mix_col(bright, (255, 214, 150), 0.55), 58), 5))
    ops.append(o_blur(cx + 0.4, cy + 1.6, 14.0, 14.0, (168, 108, 82, 58), 3.4))
    # 两侧小星芒
    ops.append(o_star(cx - 22.5, cy - 11.4, 2.4, col(mix_col(bright, (255, 196, 110), 0.35), 220), inner=0.22))
    ops.append(o_star(cx + 22.0, cy + 10.0, 2.0, col(mix_col(bright, (255, 196, 110), 0.35), 190), inner=0.22))
    ops += dawn_motif_ops(motif, cx, cy, bright, light, deep, dim=False)
    return ops


# ---- 晨曦对局背景（710×880，圆角 28；晨曦天空 + 朝阳光晕 + 云层 + 飞鸟；牌堆区干净不抢戏）
DAWN_BOARD_STOPS = [(0.0, (44, 132, 182)), (0.36, (218, 130, 126)), (0.68, (252, 174, 118)), (1.0, (230, 132, 94))]


def _dawn_cloud_puffs(cx, cy, W, seed=0):
    """纸雕云朵操作列表：外轮廓(暖橙粉) + 奶油白主体 + 高光。W = 半宽（逻辑像素）。"""
    puffs = [(-0.60, 0.10, 0.32), (-0.18, -0.16, 0.46), (0.30, -0.02, 0.40), (0.72, 0.12, 0.26)]
    ops = []
    for (ux, uy, ur) in puffs:
        ops.append(o_circle(cx + ux * W, cy + uy * W + 1.4, ur * W + 1.5, (238, 168, 130, 240)))
    ops.append(o_rect(cx - 0.98 * W, cy + 0.02 * W + 1.4, 1.96 * W, 0.56 * W, 0.22 * W, (238, 168, 130, 240)))
    for (ux, uy, ur) in puffs:
        ops.append(o_circle(cx + ux * W, cy + uy * W, ur * W, (255, 250, 240, 255)))
    ops.append(o_rect(cx - 0.95 * W, cy + 0.02 * W, 1.90 * W, 0.52 * W, 0.20 * W, (255, 250, 240, 255)))
    # 底部桃粉衬影 + 顶部亮面
    ops.append(o_rect(cx - 0.86 * W, cy + 0.30 * W, 1.72 * W, 0.22 * W, 0.11 * W, (255, 222, 198, 170)))
    ops.append(o_ellipse(cx - 0.10 * W, cy - 0.44 * W, 0.24 * W, 0.12 * W, (255, 255, 255, 200)))
    return ops


def dawn_board_ops():
    """晨曦背景装饰层（底渐变由 dawn_board_png/svg 单独画；整体裁剪在圆角面板内）。"""
    ops = []
    # 1) 朝阳（右下角半露）+ 柔光 + 短光芒
    sunx, suny = 588, 884
    ops += [
        o_circle(sunx, suny, 176, (255, 228, 160, 36)),
        o_circle(sunx, suny, 138, (255, 232, 170, 52)),
        o_circle(sunx, suny, 104, (255, 235, 176, 255)),
        o_circle(sunx - 2, suny - 2, 76, (255, 243, 204, 255)),
    ]
    for ang in (-168, -146, -124, -102, -80, -58, -36, -14):
        a = math.radians(ang)
        ops.append(o_line(sunx + 122 * math.cos(a), suny + 122 * math.sin(a),
                          sunx + 166 * math.cos(a), suny + 166 * math.sin(a), (255, 232, 172, 78), 5.0))
    # 2) 底部暖色丘陵带（两层）
    hill1 = [(x, 846 + 8 * math.sin(x / 78.0 + 0.8)) for x in range(0, 711, 24)]
    ops.append(o_poly(hill1 + [(710, 880), (0, 880)], (255, 182, 136, 120)))
    hill2 = [(x, 864 + 6 * math.sin(x / 58.0 + 2.2)) for x in range(0, 711, 22)]
    ops.append(o_poly(hill2 + [(710, 880), (0, 880)], (244, 152, 116, 140)))
    # 3) 云层（纸雕云朵，落在边角/留白；不压牌堆中心）
    for cx_, cy_, w_ in [(104, 58, 84), (582, 52, 96), (48, 318, 36), (666, 402, 32), (122, 796, 76), (488, 796, 84), (690, 236, 30)]:
        ops += _dawn_cloud_puffs(cx_, cy_, w_)
    # 4) 飞鸟（小 V 形，青灰色，顶部天空 2 群）
    for bx, by, sc in [(300, 132, 1.0), (326, 118, 0.82), (349, 137, 0.72), (398, 86, 0.8), (420, 74, 0.62)]:
        w_ = 7.0 * sc
        ops.append(o_spoly([(bx - w_, by), (bx - w_ * 0.42, by - w_ * 0.42), (bx, by - w_ * 0.08),
                            (bx + w_ * 0.42, by - w_ * 0.42), (bx + w_, by)], (72, 126, 150, 150), 1.8 * sc))
    # 5) 暖金星芒（边角/留白）
    sparkles = [(64, 168, 8.0, (255, 248, 224, 235)), (654, 140, 6.5, (255, 236, 180, 230)),
                (34, 520, 5.4, (255, 248, 224, 210)), (684, 560, 6.8, (255, 236, 180, 215)),
                (352, 34, 5.2, (255, 248, 224, 200)), (250, 64, 4.2, (255, 236, 180, 190)),
                (588, 250, 4.6, (255, 248, 224, 205)), (120, 640, 4.4, (255, 236, 180, 190)),
                (656, 700, 5.2, (255, 248, 224, 200)), (40, 380, 4.0, (255, 236, 180, 180)),
                (330, 866, 4.4, (255, 248, 224, 200)), (690, 58, 4.8, (255, 248, 224, 210))]
    for sx, sy, sz, sc in sparkles:
        ops.append(o_circle(sx, sy, sz * 1.6, col(sc[:3], 36)))
        ops.append(o_poly(star_4pt_pts(sx, sy, sz, 0.22), sc))
    # 6) 晨光微尘（细点，低透明度；避开云与太阳中心）
    rng = random.Random(20261220)
    dust_cols = [((255, 250, 230), 46), ((255, 226, 170), 28), ((255, 198, 170), 18), ((214, 244, 248), 12)]
    tw = sum(w for _, w in dust_cols)
    placed, guard = [], 0
    while len(placed) < 64 and guard < 800:
        guard += 1
        x = rng.uniform(10, 700)
        y = rng.uniform(10, 870)
        if any((x - qx) ** 2 + (y - qy) ** 2 < 12 ** 2 for qx, qy in placed):
            continue
        placed.append((x, y))
        r = rng.uniform(0.7, 1.6) if rng.random() < 0.9 else rng.uniform(1.8, 2.3)
        a = int(rng.uniform(46, 130))
        pick = rng.uniform(0, tw)
        acc, c = 0, dust_cols[0][0]
        for cc, ww in dust_cols:
            acc += ww
            if pick <= acc:
                c = cc
                break
        ops.append(o_circle(x, y, r, col(c, a)))
    # 7) 面板描边：外圈奶油白亮边 + 内圈细暖橘线
    ops.append(o_rect(1.6, 1.6, 706.8, 876.8, 26.6, None, (255, 247, 232, 235), 2.8))
    ops.append(o_rect(7.2, 7.2, 695.6, 865.6, 21.6, None, (255, 158, 108, 92), 1.3))
    return ops


def dawn_board_png():
    img = new_img(BOARD_W, BOARD_H)
    d = ImageDraw.Draw(img)
    stops = DAWN_BOARD_STOPS
    for row in range(int(BOARD_H * SS)):
        d.line([(0, row), (img.width, row)], fill=_grad_at(stops, row / (BOARD_H * SS - 1)))
    img = Image.alpha_composite(img, render_ops(dawn_board_ops(), BOARD_W, BOARD_H))
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, img.width - 1, img.height - 1], radius=int(round(BOARD_R * SS)), fill=255)
    img.putalpha(mask)
    return finish(img, BOARD_W, BOARD_H)


def dawn_board_svg():
    body, defs = _ops_svg_parts(dawn_board_ops())
    stops = "".join('<stop offset="%g" stop-color="%s"/>' % (t, hexs(c)) for t, c in DAWN_BOARD_STOPS)
    defs2 = ('<defs><linearGradient id="dbg" x1="0" y1="0" x2="0" y2="1">%s</linearGradient>'
             '<clipPath id="dclip"><rect width="%g" height="%g" rx="%g"/></clipPath></defs>'
             % (stops, BOARD_W, BOARD_H, BOARD_R))
    inner = ('<g clip-path="url(#dclip)"><rect width="%g" height="%g" fill="url(#dbg)"/>%s</g>'
             % (BOARD_W, BOARD_H, body))
    return svg_doc(BOARD_W, BOARD_H, inner, defs2 + defs)


# ---- 晨曦 VFX 小图（可选 8 张：4 粒子 32×32 + 4 彩带 30×18；合计 ≤8KB）
DAWN_CONFETTI_COLORS = [(255, 179, 107), (255, 143, 179), (255, 217, 107), (127, 220, 227)]


def dawn_particle_ops(kind):
    ops = []
    cx = cy = 16.0
    if kind == "sun":
        ops.append(o_blur(cx, cy, 12.5, 12.5, (255, 224, 138, 120), 4))
        ops.append(o_poly(star_4pt_pts(cx, cy, 13.0, 0.24), (255, 232, 160, 255)))
        ops.append(o_poly(star_4pt_pts(cx, cy, 8.0, 0.28), (255, 251, 234, 255)))
        ops.append(o_circle(cx, cy, 2.4, (255, 255, 255, 255)))
    elif kind == "petal":
        ops.append(o_blur(cx, cy, 11.0, 11.0, (255, 150, 180, 105), 4))
        ops.append(o_poly([(cx, cy - 12.0), (cx + 7.4, cy - 1.0), (cx + 3.6, cy + 9.6), (cx, cy + 12.4),
                           (cx - 3.6, cy + 9.6), (cx - 7.4, cy - 1.0)], (255, 160, 190, 255)))
        ops.append(o_poly([(cx - 0.6, cy - 8.6), (cx + 3.6, cy - 0.6), (cx + 1.4, cy + 6.0), (cx - 0.8, cy + 7.0)],
                          (255, 218, 228, 235)))
        ops.append(o_line(cx, cy - 8.6, cx - 0.2, cy + 10.4, (255, 232, 236, 190), 1.1))
    elif kind == "puff":
        ops.append(o_blur(cx, cy, 12.0, 10.5, (255, 232, 200, 120), 4))
        ops.append(o_circle(cx - 4.6, cy + 1.6, 5.6, (255, 248, 236, 235)))
        ops.append(o_circle(cx + 0.8, cy - 1.6, 6.8, (255, 250, 240, 245)))
        ops.append(o_circle(cx + 5.6, cy + 1.8, 4.8, (255, 244, 228, 230)))
        ops.append(o_rect(cx - 8.6, cy + 2.2, 17.2, 4.6, 2.3, (255, 246, 232, 235)))
        ops.append(o_ellipse(cx - 0.6, cy - 5.2, 2.6, 1.4, (255, 255, 255, 230)))
    elif kind == "spark":
        ops.append(o_blur(cx, cy, 11.0, 11.0, (140, 224, 236, 110), 4))
        ops.append(o_poly(star_4pt_pts(cx, cy, 12.5, 0.16), (194, 244, 248, 255)))
        ops.append(o_poly(star_4pt_pts(cx, cy, 6.5, 0.2), (248, 255, 255, 255)))
    return ops


def dawn_confetti_ops(color):
    return [
        o_rect(0, 0, 30, 18, 4, col(color)),
        o_rect(2, 2, 26, 7, 3, (255, 255, 255, 85)),
        o_circle(23, 12.5, 1.5, (255, 255, 255, 185)),
    ]


def write_dawn_skin_json(root):
    pats = []
    for name, kind, bright, light, deep in DAWN_PATTERNS:
        motif = DAWN_MOTIFS[name]
        pats.append({
            "id": name, "shape": kind,
            "motif": motif, "motifName": DAWN_MOTIF_NAMES[motif], "motifNameEn": DAWN_MOTIF_NAMES_EN[motif],
            "motifDesc": DAWN_MOTIF_DESCS[motif],
            "colors": {
                "bright": hexs(bright), "highlight": hexs(light),
                "stroke": hexs(deep), "dark": hexs(dawn_dim_color(bright)),
            },
            "files": {"bright": "pieces/tile_%s.png" % name, "dark": "pieces/tile_%s_dark.png" % name},
        })
    data = {
        "id": DAWN_ID,
        "name": "晨曦",
        "nameEn": "Dawn",
        "version": 1,
        "tileMotifVersion": 1,
        "motifSet": "dawn-v1",
        "type": "theme",
        "basePath": "assets/skins/dawn/",
        "style": "高亮暖调纸雕/柔光（奶油金日光牌面 + 桃粉/暖橘/天青晨曦天空；暗牌为暮色紫褐沉色）",
        "unlock": {"themeId": "dawn", "condition": "通关第 5 关",
                   "conditionDetail": "ddx_progress>=6 或 ddx_stars['5']>=1（产品/owner 最终口径为准）"},
        "logicalSize": {"tile": [TILE_W, TILE_H], "boardBg": [BOARD_W, BOARD_H]},
        "patternOrder": [p[0] for p in DAWN_PATTERNS],
        "patterns": pats,
        "boardBg": {"file": "backgrounds/board_bg.png", "logicalSize": [BOARD_W, BOARD_H],
                    "rounded": BOARD_R, "opaqueOutside": False},
        "vfx": DAWN_VFX,
        "notes": ("文件命名与默认/星夜一致（tile_<pattern>{,_dark}.png / board_bg.png / fx 同名小图）；"
                  "PNG 为 @2x（逻辑尺寸×2），按 assets.js 现有 drawImage 逻辑尺寸绘制；默认与星夜资产/键不变。"
                  "8 徽记：circle 红→日出 sunrise / triangle 橙→热气球 hotair / square 黄→风筝 kite / "
                  "star 绿→彩虹 rainbow / heart 粉→气球 balloon / diamond 紫→灯塔 lighthouse / "
                  "hexagon 蓝→飞鸟 bird / cross 青→云朵 cloud（图案 id 与默认色相一一映射）。"),
    }
    with open(os.path.join(root, "skin.json"), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("  skins/dawn/skin.json")


def build_dawn_theme():
    """生成「晨曦」主题皮肤到 assets/skins/dawn/（PNG@2x + SVG 母版 + skin.json）。"""
    root = os.path.join(ASSETS_DIR, "skins", DAWN_ID)
    for sub in ("pieces", "backgrounds", "fx"):
        os.makedirs(os.path.join(root, sub), exist_ok=True)
    for name, kind, bright, light, deep in DAWN_PATTERNS:
        for dark in (False, True):
            ops = dawn_tile_ops(kind, bright, light, deep, dark)
            png = finish(render_ops(ops, TILE_W, TILE_H), TILE_W, TILE_H)
            fn = "tile_%s%s" % (name, "_dark" if dark else "")
            save_theme_png(png, os.path.join(root, "pieces", fn + ".png"),
                           colors=64 if dark else 128,
                           dither_step=8 if dark else 12)
            with open(os.path.join(root, "pieces", fn + ".svg"), "w", encoding="utf-8") as f:
                f.write(ops_svg(ops, TILE_W, TILE_H))
            print("  skins/dawn/pieces/%s (.png/.svg)" % fn)
    bpng = dawn_board_png()
    save_theme_png(bpng, os.path.join(root, "backgrounds", "board_bg.png"),
                   colors=96, dither_step=12, dither_cell=1)
    with open(os.path.join(root, "backgrounds", "board_bg.svg"), "w", encoding="utf-8") as f:
        f.write(dawn_board_svg())
    print("  skins/dawn/backgrounds/board_bg (.png/.svg)")
    for kind in ("sun", "petal", "puff", "spark"):
        ops = dawn_particle_ops(kind)
        png = finish(render_ops(ops, 32, 32), 32, 32)
        save_theme_png(png, os.path.join(root, "fx", "particle_%s.png" % kind),
                       colors=32, dither_step=6)
        with open(os.path.join(root, "fx", "particle_%s.svg" % kind), "w", encoding="utf-8") as f:
            f.write(ops_svg(ops, 32, 32))
        print("  skins/dawn/fx/particle_%s (.png/.svg)" % kind)
    for i, c in enumerate(DAWN_CONFETTI_COLORS, 1):
        ops = dawn_confetti_ops(c)
        png = finish(render_ops(ops, 30, 18), 30, 18)
        save_theme_png(png, os.path.join(root, "fx", "confetti_%d.png" % i),
                       colors=32, dither_step=0)
        with open(os.path.join(root, "fx", "confetti_%d.svg" % i), "w", encoding="utf-8") as f:
            f.write(ops_svg(ops, 30, 18))
        print("  skins/dawn/fx/confetti_%d (.png/.svg)" % i)
    write_dawn_skin_json(root)


# ---------------------------------------------------------------- v1.4 第三套主题「深海」Abyss（assets/skins/abyss/）
# 依据：docs/skin-reward-plan.md §1/§1.1/§1.2（深海=深青/宝蓝/珊瑚橙/珍珠白；8 徽记方向：水母/贝壳/船锚/
# 海星/珍珠/珊瑚/气泡/鲸尾；常驻每日挑战里程碑：建议「每日挑战累计打卡 7 天」，备选连续 3 天，以产品/owner 最终为准）
# + owner 2026-12-20 批准继续；对齐星夜 v2 / 晨曦同质量门禁。
# - 风格：深海荧光/半透明/珠光（深青-宝蓝渐变牌面 + 青绿荧光边 + 珍珠/气泡/水母荧光徽记），与星夜深空高对比、
#   晨曦奶油纸雕柔光形成第三种明显差异化质感；暗牌=深渊暗青降饱和沉色。
# - 默认/星夜/晨曦全部既有资产与输出字节不变（本段只写 assets/skins/abyss/）。
ABYSS_ID = "abyss"
ABYSS_TX, ABYSS_TY, ABYSS_TW, ABYSS_TH, ABYSS_TR = 1, 1, 70, 94, 9
ABYSS_CX, ABYSS_CY = 36.0, 47.5

ABYSS_PATTERNS = [
    # (图案 ID, 默认形状, 主色 bright, 高光 light, 深色描边 deep)
    ("circle",   "circle",   (255, 107, 126), (255, 214, 220), (190, 58, 82)),    # 红 → 水母
    ("triangle", "triangle", (255, 151, 82),  (255, 220, 190), (194, 98, 38)),    # 橙 → 贝壳
    ("square",   "square",   (242, 196, 78),  (255, 240, 188), (176, 128, 22)),   # 黄 → 船锚
    ("star",     "star",     (69, 204, 152),  (200, 247, 228), (30, 138, 100)),   # 绿 → 海星
    ("heart",    "heart",    (255, 127, 174), (255, 220, 232), (190, 70, 120)),   # 粉 → 珍珠
    ("diamond",  "diamond",  (158, 123, 240), (230, 216, 255), (100, 68, 190)),   # 紫 → 珊瑚
    ("hexagon",  "hexagon",  (74, 160, 240),  (207, 232, 255), (36, 98, 190)),    # 蓝 → 气泡
    ("cross",    "cross",    (63, 210, 224),  (214, 250, 253), (26, 136, 160)),   # 青 → 鲸尾
]
ABYSS_MOTIFS = {
    "circle": "jelly", "triangle": "shell", "square": "anchor", "star": "starfish",
    "heart": "pearl", "diamond": "coral", "hexagon": "bubbles", "cross": "whale",
}
ABYSS_MOTIF_NAMES = {
    "jelly": "水母", "shell": "贝壳", "anchor": "船锚", "starfish": "海星",
    "pearl": "珍珠", "coral": "珊瑚", "bubbles": "气泡", "whale": "鲸尾",
}
ABYSS_MOTIF_NAMES_EN = {
    "jelly": "Jellyfish", "shell": "Shell", "anchor": "Anchor", "starfish": "Starfish",
    "pearl": "Pearl", "coral": "Coral", "bubbles": "Bubbles", "whale": "Whale Tail",
}
ABYSS_MOTIF_DESCS = {
    "jelly": "伞盖（波浪裙边）+ 5 条波浪触须 + 伞内光点（红/珊瑚）",
    "shell": "扇贝（7 瓣波浪边）+ 放射肋纹 + 铰合珠扣（橙/珊瑚）",
    "anchor": "顶环 + 锚杆 + 横杆 + 弧形锚臂 + 双锚爪（黄/黄铜）",
    "starfish": "饱满五角海星 + 中心体盘 + 臂上光点（绿/海绿）",
    "pearl": "张开的珍珠贝 + 大圆珍珠（珠光/粉晕）+ 星芒（粉/珠粉）",
    "coral": "枝状珊瑚（圆头枝干）+ 基座礁石（紫/薰衣草）",
    "bubbles": "4 颗大小气泡（半透明填充 + 高光弧/光点）（蓝/宝蓝）",
    "whale": "鲸尾双叶（中央缺口、尾柄）+ 水花珠滴（青/水蓝）",
}

# 深海 VFX 色板（assets/skins/abyss/skin.json 的 vfx 块同源）
ABYSS_VFX = {
    "particles": {
        "colors": ["#7FF0F5", "#FFF3E0", "#FFB48A", "#A8E8FF", "#FF9EC4"],
        "images": ["fx/particle_bubble.png", "fx/particle_pearl.png", "fx/particle_drop.png", "fx/particle_spark.png"],
        "perBurst": 12, "perBurstCombo": 14, "maxPerBurst": 16, "lifeMs": 380,
        "speed": [140, 280], "comboSpeedMul": 1.5,
    },
    "burstRing": {"colors": ["#7FF0F5", "#FFB48A"], "durationMs": 180, "maxScale": 1.4, "width": 5},
    "flashTint": "#E8FBFF",
    "glowTint": "#9FF3F7",
    "comboText": {"fill": "#8CF4FA", "stroke": "#092238", "strokeWidth": 6, "fontSize": 48},
    "confetti": {"colors": ["#7FF0F5", "#FFB48A", "#FF9EC4", "#A8E8FF"],
                 "images": ["fx/confetti_1.png", "fx/confetti_2.png", "fx/confetti_3.png", "fx/confetti_4.png"],
                 "count": 60},
    "trail": {"colors": ["#9FF3F7", "#D6FAFD"], "lifeMs": 120, "maxActive": 8, "perFrame": 2, "landingSparks": 4},
    "ambient": {"colors": ["#BFF8FB", "#FFF3E0", "#8FD8F5"], "count": 12, "alphaMax": 0.35, "updateHz": 24,
                "screens": ["start"], "inGame": 0},
    "hint": {"color": "#8CF4FA", "glow": "rgba(140,244,250,0.9)"},
    "dangerRed": "#FF6B6B",
}

ABYSS_DIM_BASE = (42, 82, 110)           # 暗牌图案向深海暗蓝混合的基底色
ABYSS_DUST = [
    (11.5, 17.5, 0.95, (190, 244, 250, 120)),
    (56.5, 22.0, 0.8, (255, 246, 232, 130)),
    (62.5, 41.0, 0.85, (150, 232, 246, 110)),
    (10.0, 52.0, 0.8, (255, 240, 220, 110)),
    (61.0, 76.0, 0.95, (190, 244, 250, 110)),
    (13.0, 71.0, 0.7, (150, 232, 246, 100)),
    (48.0, 84.0, 0.8, (255, 246, 232, 110)),
    (24.0, 12.0, 0.7, (214, 250, 253, 120)),
]
ABYSS_DUST_DIM = [
    (11.5, 17.5, 0.85, (170, 210, 232, 58)),
    (62.5, 41.0, 0.8, (170, 210, 232, 48)),
    (13.0, 71.0, 0.7, (170, 210, 232, 44)),
    (48.0, 84.0, 0.8, (170, 210, 232, 44)),
]


def abyss_dim_color(bright):
    """暗牌图案主色：向深海暗蓝混合 52%（降饱和 + 降亮度），仍保留轮廓与色相可辨。"""
    return mix_col(bright, ABYSS_DIM_BASE, 0.52)


# ---- 深海 8 徽记（荧光/半透明/珠光风格；轮廓两两不同）
def _abyss_jelly(cx, cy, main, light, deep, dim):
    """水母：伞盖（波浪裙边）+ 5 条波浪触须 + 伞内光点。"""
    ops = []
    xs = [-10.6, -5.4, 0.0, 5.4, 10.6]
    lens = [15.0, 18.6, 16.2, 18.6, 15.0]
    for i, (x0, ln) in enumerate(zip(xs, lens)):
        pts = [(cx + x0, cy - 2.2), (cx + x0 + (2.2 if i % 2 == 0 else -2.0), cy + 3.0),
               (cx + x0 + (-2.0 if i % 2 == 0 else 2.2), cy + 8.2),
               (cx + x0 + (1.8 if i % 2 == 0 else -1.8), cy + 12.8),
               (cx + x0 + (0.2 if i % 2 == 0 else -0.4), cy + ln + 1.8)]
        if dim:
            ops.append(o_spoly(pts, deep, 3.0))
            ops.append(o_spoly(pts, mix_col(main, light, 0.22), 1.3))
        else:
            ops.append(o_spoly(pts, deep, 3.4))
            ops.append(o_spoly(pts, mix_col(main, light, 0.42), 1.8))
    dome = arc_pts(cx, cy - 4.2, 14.4, 12.4, 180, 360, n=26)
    skirt = []
    for k in range(4):
        xd = cx + 14.4 - (k * 2 + 1) * 3.6
        xp = cx + 14.4 - (k * 2 + 2) * 3.6
        skirt.append((xd, cy - 1.0))
        skirt.append((xp, cy - 4.2))
    ops.append(o_poly(dome + skirt, main, deep, 1.4 if dim else 1.9))
    if dim:
        ops.append(o_poly(arc_pts(cx, cy - 5.2, 9.4, 8.0, 180, 360, n=16) + [(cx + 9.4, cy - 4.8), (cx - 9.4, cy - 4.8)],
                          col(mix_col(main, light, 0.30), 72)))
    else:
        ops.append(o_poly(arc_pts(cx, cy - 5.2, 9.6, 8.2, 180, 360, n=16) + [(cx + 9.6, cy - 4.6), (cx - 9.6, cy - 4.6)],
                          col(mix_col(main, light, 0.55), 205)))
        ops.append(o_ellipse(cx - 5.6, cy - 11.4, 3.0, 1.8, (255, 255, 255, 220)))
        for (dx_, dy_, r_) in ((-6.2, -7.4, 1.3), (0.4, -9.4, 1.5), (6.4, -7.0, 1.2)):
            ops.append(o_circle(cx + dx_, cy + dy_, r_, (255, 255, 255, 200)))
        ops.append(o_circle(cx + 8.6, cy - 2.4, 1.5, col(light, 190)))
    return ops


def _abyss_shell(cx, cy, main, light, deep, dim):
    """贝壳：扇贝（7 瓣波浪边）+ 放射肋纹 + 铰合珠扣。"""
    hx, hy = cx, cy + 13.6
    ccx, ccy = cx, cy + 9.0
    rx = 21.0
    n = 48
    pts = [(hx, hy)]
    for j in range(n + 1):
        t = j / n
        a = math.radians(198 + (342 - 198) * t)
        bump = 1.0 + 0.06 * abs(math.sin(t * 7 * math.pi))
        pts.append((ccx + rx * bump * math.cos(a), ccy + rx * bump * math.sin(a)))
    ops = [o_poly(pts, main, deep, 1.4 if dim else 1.9)]
    rib_col = deep if dim else col(deep, 150)
    for adeg in (212, 236, 270, 304, 328):
        a = math.radians(adeg)
        ops.append(o_line(ccx + 3.0 * math.cos(a), ccy + 3.0 * math.sin(a),
                          ccx + rx * 0.93 * math.cos(a), ccy + rx * 0.93 * math.sin(a), rib_col, 1.5 if dim else 1.7))
    if dim:
        hi = [(hx, hy)] + [(ccx + rx * 0.80 * math.cos(math.radians(a)), ccy + rx * 0.80 * math.sin(math.radians(a)))
                           for a in range(208, 262, 6)]
        ops.append(o_poly(hi, col(mix_col(main, light, 0.30), 65)))
    else:
        hi = [(hx, hy)]
        for j in range(0, 13):
            t = j / 12.0
            a = math.radians(204 + (262 - 204) * t)
            a2 = (a - math.radians(198)) / math.radians(144)
            bump = 1.0 + 0.06 * abs(math.sin(a2 * 7 * math.pi))
            hi.append((ccx + rx * bump * 0.88 * math.cos(a), ccy + rx * bump * 0.88 * math.sin(a)))
        ops.append(o_poly(hi, col(mix_col(main, light, 0.55), 150)))
        ops.append(o_ellipse(ccx - 7.6, ccy - 10.6, 3.2, 2.2, (255, 255, 255, 205)))
    ops.append(o_rect(cx - 5.6, hy - 1.4, 11.2, 5.0, 2.0, mix_col(main, deep, 0.28), deep, 1.2 if dim else 1.5))
    if not dim:
        ops.append(o_circle(cx, hy + 1.1, 1.6, col(light, 235)))
    return ops


def _abyss_anchor(cx, cy, main, light, deep, dim):
    """船锚：顶环 + 锚杆 + 横杆 + 弧形锚臂 + 双锚爪。"""
    ops = []
    ops.append(o_ring(cx, cy - 16.4, 3.4, deep, 4.6 if dim else 4.2))
    ops.append(o_ring(cx, cy - 16.4, 3.4, main, 2.6 if dim else 2.2))
    arm = arc_pts(cx, cy + 3.4, 15.6, 12.8, 12, 168, n=26)
    ops.append(o_spoly(arm, deep, 7.4 if dim else 8.4))
    ops.append(o_spoly(arm, main, 4.2 if dim else 4.9))
    for sgn in (-1, 1):
        base = (cx + sgn * 15.4, cy + 6.0)
        tip = (cx + sgn * 21.6, cy + 0.6)
        inner = (cx + sgn * 12.4, cy + 1.6)
        ops.append(o_poly([base, tip, inner], main, deep, 1.3 if dim else 1.6))
    ops.append(o_line(cx, cy - 12.4, cx, cy + 13.2, deep, 5.8 if dim else 6.6))
    ops.append(o_line(cx, cy - 12.4, cx, cy + 13.2, main, 3.0 if dim else 3.5))
    ops.append(o_line(cx - 9.8, cy - 6.8, cx + 9.8, cy - 6.8, deep, 5.8 if dim else 6.6))
    ops.append(o_line(cx - 9.8, cy - 6.8, cx + 9.8, cy - 6.8, main, 3.0 if dim else 3.5))
    if dim:
        ops.append(o_line(cx - 1.1, cy - 10.6, cx - 1.1, cy + 8.4, col(mix_col(main, light, 0.32), 80), 1.2))
    else:
        ops.append(o_line(cx - 1.2, cy - 10.8, cx - 1.2, cy + 8.2, col(light, 195), 1.3))
        ops.append(o_circle(cx - 1.4, cy - 16.8, 1.3, (255, 255, 255, 220)))
        ops.append(o_circle(cx - 6.6, cy - 8.8, 1.5, col(light, 200)))
    return ops


def _abyss_starfish(cx, cy, main, light, deep, dim):
    """海星：饱满五角海星 + 中心体盘 + 臂上光点。"""
    R = 20.6
    pts = []
    for i in range(5):
        a0 = -96 + i * 72
        for (da, r) in ((-36, 8.4), (-20, 14.2), (0, R), (20, 14.2), (36, 8.4)):
            a = math.radians(a0 + da)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    ops = [o_poly(pts, main, deep, 1.4 if dim else 1.9)]
    ops.append(o_circle(cx, cy, 8.2, col(mix_col(main, light, 0.22), 70 if dim else 200)))
    if dim:
        ops.append(o_ellipse(cx - 2.2, cy - 2.4, 3.0, 2.1, col(light, 70)))
        for i in range(5):
            a = math.radians(-96 + i * 72)
            ops.append(o_circle(cx + 14.6 * math.cos(a), cy + 14.6 * math.sin(a), 1.5, col(light, 90)))
    else:
        ops.append(o_ellipse(cx - 2.4, cy - 2.6, 3.4, 2.4, (255, 255, 255, 210)))
        for i in range(5):
            a = math.radians(-96 + i * 72)
            ops.append(o_circle(cx + 14.8 * math.cos(a), cy + 14.8 * math.sin(a), 1.7, col(light, 225)))
            ops.append(o_circle(cx + 9.2 * math.cos(a + 0.42), cy + 9.2 * math.sin(a + 0.42), 1.2, col(deep, 110)))
    return ops


def _abyss_pearl(cx, cy, main, light, deep, dim):
    """珍珠：张开的珍珠贝 + 大圆珍珠（珠光/粉晕）+ 星芒。"""
    ops = []
    back = arc_pts(cx, cy + 1.6, 15.0, 11.4, 186, 354, n=24) + [(cx + 13.4, cy + 3.2), (cx - 13.4, cy + 3.2)]
    ops.append(o_poly(back, mix_col(main, deep, 0.22) if not dim else deep, deep, 1.4 if dim else 1.8))
    if not dim:
        ops.append(o_spoly(arc_pts(cx - 1.0, cy + 1.0, 11.4, 8.4, 200, 300, n=12), col(mix_col(main, light, 0.5), 150), 2.2))
        ops.append(o_spoly(arc_pts(cx, cy + 1.6, 15.0, 11.4, 196, 226, n=8), col(light, 150), 1.4))
    py_ = cy - 1.6
    if not dim:
        ops.append(o_blur(cx, py_, 13.6, 13.6, col((255, 236, 244), 150), 5))
    p_fill = mix_col(light, (255, 252, 250), 0.6) if not dim else mix_col(light, ABYSS_DIM_BASE, 0.26)
    ops.append(o_circle(cx, py_, 10.4, p_fill, deep, 1.3 if dim else 1.8))
    if dim:
        ops.append(o_circle(cx - 2.6, py_ - 2.8, 5.6, col(mix_col(main, light, 0.30), 80)))
        ops.append(o_circle(cx + 2.6, py_ + 3.4, 3.0, col(main, 90)))
    else:
        ops.append(o_circle(cx + 2.4, py_ + 3.0, 7.4, col(mix_col(main, light, 0.38), 130)))
        ops.append(o_ellipse(cx - 4.0, py_ - 4.4, 3.0, 2.2, (255, 255, 255, 235)))
        ops.append(o_circle(cx - 5.6, py_ - 6.2, 1.4, (255, 255, 255, 235)))
        ops.append(o_spoly(arc_pts(cx, py_, 8.0, 8.0, 20, 96, n=10), col((255, 255, 255), 150), 1.6))
    front = arc_pts(cx, cy + 2.8, 16.2, 13.2, 6, 174, n=24) + [(cx + 15.8, cy + 3.2), (cx - 15.8, cy + 3.2)]
    ops.append(o_poly(front, main, deep, 1.4 if dim else 1.9))
    for adeg in (32, 58, 90, 122, 148):
        a = math.radians(adeg)
        ops.append(o_line(cx + 5.0 * math.cos(a), cy + 2.8 + 4.0 * math.sin(a),
                          cx + 14.0 * math.cos(a), cy + 2.8 + 11.2 * math.sin(a),
                          deep if dim else col(deep, 150), 1.4 if dim else 1.6))
    if not dim:
        ops.append(o_spoly(arc_pts(cx, cy + 2.8, 12.6, 9.6, 100, 170, n=10), col(light, 170), 2.0))
        ops.append(o_star(cx - 16.2, cy - 10.2, 2.6, col((255, 242, 248), 240), inner=0.24))
        ops.append(o_star(cx + 16.4, cy - 7.2, 2.2, col((255, 242, 248), 220), inner=0.24))
    return ops


def _abyss_coral(cx, cy, main, light, deep, dim):
    """珊瑚：枝状珊瑚（圆头枝干）+ 基座礁石。"""
    paths = [
        [(cx, cy + 15.0), (cx - 0.6, cy + 7.0), (cx, cy + 0.0), (cx + 1.2, cy - 6.2), (cx - 0.8, cy - 12.4)],
        [(cx, cy + 6.6), (cx - 6.6, cy + 2.2), (cx - 10.2, cy - 4.0), (cx - 13.6, cy - 10.4)],
        [(cx - 10.2, cy - 4.0), (cx - 15.4, cy - 6.0), (cx - 18.6, cy - 10.8)],
        [(cx - 6.6, cy + 2.2), (cx - 8.2, cy - 4.0), (cx - 6.4, cy - 10.0)],
        [(cx, cy + 4.6), (cx + 6.0, cy + 0.6), (cx + 10.0, cy - 4.8), (cx + 13.2, cy - 9.8)],
        [(cx + 10.0, cy - 4.8), (cx + 15.0, cy - 5.8), (cx + 18.0, cy - 10.2)],
        [(cx + 6.0, cy + 0.6), (cx + 7.8, cy - 5.0), (cx + 6.2, cy - 9.6)],
    ]
    ops = [o_ellipse(cx, cy + 16.4, 12.6, 3.5, mix_col(main, deep, 0.45) if dim else mix_col(main, deep, 0.40), deep, 1.3 if dim else 1.6)]
    if not dim:
        ops.append(o_ellipse(cx - 2.0, cy + 15.4, 8.0, 1.6, col(light, 130)))
    for pts in paths:
        ops.append(o_spoly(pts, deep, 7.6 if dim else 8.6))
    for pts in paths:
        ops.append(o_spoly(pts, main, 4.2 if dim else 4.9))
    if dim:
        for pts in paths[:2]:
            ops.append(o_spoly(pts, col(mix_col(main, light, 0.32), 80), 1.4))
    else:
        for pts in paths:
            ops.append(o_spoly([(x - 1.1, y - 0.6) for x, y in pts[:3]], col(light, 170), 1.3))
        ops.append(o_circle(cx - 0.8, cy - 13.2, 1.6, col(light, 230)))
        ops.append(o_circle(cx + 18.0, cy - 10.8, 1.5, col(light, 210)))
        ops.append(o_circle(cx - 18.6, cy - 11.2, 1.5, col(light, 210)))
    return ops


def _abyss_bubbles(cx, cy, main, light, deep, dim):
    """气泡：4 颗大小气泡（半透明填充 + 高光弧/光点）。"""
    bs = [(cx - 3.4, cy + 1.6, 11.4), (cx + 11.6, cy - 9.2, 7.4), (cx + 10.4, cy + 10.8, 5.6), (cx - 12.8, cy - 12.2, 4.8)]
    ops = []
    for i, (bx, by, r) in enumerate(bs):
        if not dim and i == 0:
            ops.append(o_blur(bx, by, r * 1.25, r * 1.25, col(main, 80), 4))
        ops.append(o_circle(bx, by, r, col(main, 40 if dim else 52)))
        ops.append(o_circle(bx - r * 0.18, by - r * 0.20, r * 0.74, col(light, 42 if dim else 62)))
        ops.append(o_ring(bx, by, r, deep, 3.6 if dim else 3.4))
        ops.append(o_ring(bx, by, r, main, 2.0 if dim else 2.2))
        hl = arc_pts(bx, by, r * 0.66, r * 0.66, 192, 262, n=10)
        ops.append(o_spoly(hl, col((255, 255, 255), 150 if dim else 235), 1.8 if r > 6 else 1.5))
        ops.append(o_circle(bx - r * 0.42, by - r * 0.46, max(1.1, r * 0.13), (255, 255, 255, 160 if dim else 235)))
        if not dim:
            ops.append(o_circle(bx + r * 0.40, by + r * 0.44, max(0.9, r * 0.09), col(light, 190)))
    if not dim:
        ops.append(o_star(cx + 2.0, cy - 14.2, 2.4, col((214, 250, 253), 230), inner=0.24))
        ops.append(o_circle(cx - 17.0, cy + 8.0, 1.8, col(light, 200)))
    return ops


def _abyss_whale(cx, cy, main, light, deep, dim):
    """鲸尾：尾柄 + 双叶尾鳍（中央缺口）+ 水花珠滴。"""
    pts = [
        (cx - 4.2, cy + 14.0), (cx - 4.0, cy + 6.5), (cx - 10.5, cy + 3.0), (cx - 17.0, cy - 4.0), (cx - 21.0, cy - 12.0),
        (cx - 15.0, cy - 11.0), (cx - 8.5, cy - 8.0), (cx, cy - 3.2),
        (cx + 8.5, cy - 8.0), (cx + 15.0, cy - 11.0), (cx + 21.0, cy - 12.0),
        (cx + 17.0, cy - 4.0), (cx + 10.5, cy + 3.0), (cx + 4.0, cy + 6.5), (cx + 4.2, cy + 14.0),
    ]
    ops = []
    drops = [(-12.0, 11.6, 2.2), (12.6, 9.8, 2.0), (-16.0, 14.4, 1.6), (16.6, 13.2, 1.5), (0.0, 15.6, 1.8)]
    for (dx_, dy_, r_) in drops:
        if dim:
            ops.append(o_circle(cx + dx_, cy + dy_, r_, col(mix_col(main, light, 0.25), 80), deep, 0.9))
        else:
            ops.append(o_circle(cx + dx_, cy + dy_, r_, mix_col(main, light, 0.42), deep, 1.1))
    ops.append(o_poly(pts, main, deep, 1.4 if dim else 1.9))
    if dim:
        ops.append(o_spoly([(cx - 15.6, cy - 8.6), (cx - 9.5, cy - 6.4), (cx - 5.0, cy - 2.6)], col(mix_col(main, light, 0.32), 80), 2.0))
        ops.append(o_spoly([(cx + 15.6, cy - 8.6), (cx + 9.5, cy - 6.4), (cx + 5.0, cy - 2.6)], col(mix_col(main, light, 0.32), 70), 2.0))
        ops.append(o_line(cx, cy - 1.6, cx, cy + 8.4, col(mix_col(main, light, 0.30), 80), 1.4))
    else:
        ops.append(o_spoly([(cx - 16.4, cy - 8.8), (cx - 10.0, cy - 6.4), (cx - 5.2, cy - 2.4)], col(light, 185), 2.6))
        ops.append(o_spoly([(cx + 16.4, cy - 8.8), (cx + 10.0, cy - 6.4), (cx + 5.2, cy - 2.4)], col(light, 155), 2.4))
        ops.append(o_line(cx, cy - 1.6, cx, cy + 9.0, col(light, 155), 1.8))
        ops.append(o_ellipse(cx - 12.4, cy - 7.2, 2.6, 1.5, (255, 255, 255, 215)))
        ops.append(o_circle(cx + 11.0, cy + 3.6, 1.6, col(light, 160)))
    return ops


_ABYSS_MOTIF_FUNCS = {
    "jelly": _abyss_jelly, "shell": _abyss_shell, "anchor": _abyss_anchor, "starfish": _abyss_starfish,
    "pearl": _abyss_pearl, "coral": _abyss_coral, "bubbles": _abyss_bubbles, "whale": _abyss_whale,
}


def abyss_motif_ops(motif, cx, cy, main, light, deep, dim=False):
    return _ABYSS_MOTIF_FUNCS[motif](cx, cy, main, light, deep, dim)


def abyss_tile_ops(kind, bright, light, deep, dark=False):
    """「深海」牌面（72×96 逻辑）：深青-宝蓝荧光星卡 + 青绿荧光边 + 珍珠/气泡/荧光徽记；暗牌=深渊暗青沉色。"""
    ops = []
    tx, ty, tw, th, tr = ABYSS_TX, ABYSS_TY, ABYSS_TW, ABYSS_TH, ABYSS_TR
    cx, cy = ABYSS_CX, ABYSS_CY
    motif = ABYSS_MOTIFS[kind]
    ops.append(o_blur(36, 91.0, 31, 4.5, (2, 10, 24, 130), 2.2))
    if dark:
        # 暗牌：深渊暗青渐变、低对比青蓝描边、无荧光边/无光晕/无星芒
        ops.append(o_lgrad(tx, ty, tw, th, tr,
                           [(0.0, (26, 52, 80)), (1.0, (10, 26, 46))],
                           stroke=(62, 108, 138), sw=1.6))
        ops.append(o_lgrad(3.2, 3.2, 65.6, 89.6, 7.2,
                           [(0.0, (255, 255, 255, 14)), (0.35, (255, 255, 255, 0))]))
        ops.append(o_rect(4.2, 4.2, 63.6, 87.6, 6.8, None, (255, 255, 255, 10), 1.0))
        for dx, dy, r, c in ABYSS_DUST_DIM:
            ops.append(o_circle(dx, dy, r, c))
        d_main = abyss_dim_color(bright)
        d_light = mix_col(light, ABYSS_DIM_BASE, 0.56)
        d_deep = mix_col(deep, ABYSS_DIM_BASE, 0.34)
        ops += abyss_motif_ops(motif, cx, cy, d_main, d_light, d_deep, dim=True)
        return ops
    # 明牌：深海宝蓝渐变（顶部受光青蓝 → 底部深海蓝）+ 青绿荧光边
    ops.append(o_lgrad(tx, ty, tw, th, tr,
                       [(0.0, (52, 106, 178)), (0.42, (32, 74, 142)), (1.0, (18, 48, 96))],
                       stroke=(108, 235, 245), sw=2.0))
    ops.append(o_ellipse(36, 15, 27, 11, (255, 255, 255, 36)))
    ops.append(o_lgrad(3.4, 3.4, 65.2, 89.2, 7.0,
                       [(0.0, (180, 246, 252, 52)), (0.42, (180, 246, 252, 0))]))
    ops.append(o_rect(4.4, 4.4, 63.2, 87.2, 6.8, None, (170, 244, 250, 40), 1.1))
    for dx, dy, r, c in ABYSS_DUST:
        ops.append(o_circle(dx, dy, r, c))
    ops.append(o_star(59.0, 13.0, 4.6, (188, 246, 250, 240), inner=0.24))
    ops.append(o_star(11.5, 81.0, 2.8, (255, 242, 226, 205), inner=0.24))
    # 徽记荧光晕（主色 + 浅色内晕）
    ops.append(o_blur(cx, cy, 19.5, 19.5, col(bright, 112), 6))
    ops.append(o_blur(cx, cy, 11.5, 11.5, col(light, 62), 4))
    # 两侧小星芒
    ops.append(o_star(cx - 22.5, cy - 11.4, 2.4, col(mix_col(light, (200, 250, 252), 0.4), 225), inner=0.22))
    ops.append(o_star(cx + 22.0, cy + 10.0, 2.0, col(mix_col(light, (200, 250, 252), 0.4), 195), inner=0.22))
    ops += abyss_motif_ops(motif, cx, cy, bright, light, deep, dim=False)
    return ops


# ---- 深海对局背景（710×880，圆角 28；深海荧光：天光光柱 + 海床 + 珊瑚剪影/海草 + 气泡/珍珠；中心干净）
ABYSS_BOARD_STOPS = [(0.0, (11, 52, 82)), (0.35, (7, 36, 68)), (0.70, (5, 23, 50)), (1.0, (3, 14, 34))]


def _abyss_bubble_ops(bx, by, r, a=1.0):
    return [
        o_circle(bx, by, r, (140, 232, 244, int(16 * a))),
        o_ring(bx, by, r, (140, 236, 246, int(170 * a)), 1.6 * max(1.0, r / 7.0)),
        o_spoly(arc_pts(bx, by, r * 0.66, r * 0.66, 195, 262, n=8), (255, 255, 255, int(190 * a)), max(1.2, r * 0.14)),
        o_circle(bx - r * 0.4, by - r * 0.44, max(0.9, r * 0.16), (255, 255, 255, int(210 * a))),
    ]


def _abyss_coral_sil_ops(cx, base_y, s, col_main, col_hi):
    """背景装饰用的珊瑚剪影（圆头枝干，半透明）。"""
    paths = [
        [(cx, base_y), (cx - 0.6 * s, base_y - 26 * s), (cx + 0.8 * s, base_y - 48 * s)],
        [(cx - 0.4 * s, base_y - 20 * s), (cx - 14 * s, base_y - 34 * s), (cx - 20 * s, base_y - 52 * s)],
        [(cx + 0.4 * s, base_y - 24 * s), (cx + 14 * s, base_y - 36 * s), (cx + 19 * s, base_y - 54 * s)],
        [(cx - 13 * s, base_y - 32 * s), (cx - 24 * s, base_y - 38 * s), (cx - 29 * s, base_y - 48 * s)],
        [(cx + 13 * s, base_y - 34 * s), (cx + 24 * s, base_y - 40 * s), (cx + 28 * s, base_y - 50 * s)],
    ]
    ops = []
    for pts in paths:
        ops.append(o_spoly(pts, (col_main[0], col_main[1], col_main[2], 225), 9.0 * s))
    for pts in paths:
        ops.append(o_spoly([(x - 1.5 * s, y - 1.2 * s) for x, y in pts], col_hi, 2.6 * s))
    return ops


def abyss_board_ops():
    """深海背景装饰层（底渐变由 abyss_board_png/svg 单独画；整体裁剪在圆角面板内）。"""
    ops = []
    # 1) 水面天光 + 斜向光柱
    ops += [
        o_blur(120, 0, 190, 90, (110, 224, 236, 36), 40),
        o_blur(590, 0, 200, 90, (96, 214, 232, 32), 40),
    ]
    for (xt, w_top, w_bot, x_bot, a) in [(24, 26, 124, -72, 13), (158, 34, 150, 102, 15), (316, 24, 112, 278, 11),
                                         (452, 34, 146, 396, 14), (588, 26, 124, 548, 13)]:
        ops.append(o_poly([(xt, 0), (xt + w_top, 0), (x_bot + w_bot, 640), (x_bot, 640)], (130, 232, 240, a)))
    # 2) 海床：两层起伏砂丘带
    hill1 = [(x, 836 + 7 * math.sin(x / 74.0 + 0.6)) for x in range(0, 711, 22)]
    ops.append(o_poly(hill1 + [(710, 880), (0, 880)], (9, 44, 66, 235)))
    hill2 = [(x, 856 + 6 * math.sin(x / 55.0 + 2.0)) for x in range(0, 711, 20)]
    ops.append(o_poly(hill2 + [(710, 880), (0, 880)], (7, 34, 54, 245)))
    # 3) 海草（左右边缘，随水流弯曲）
    for (kx, kb, hgt, lean) in [(32, 876, 250, 14), (56, 876, 190, -10), (676, 876, 280, -16), (650, 876, 200, 10)]:
        pts = [(kx + lean * math.sin(i / 5.0) * (i / 6.0), kb - hgt * i / 6.0) for i in range(7)]
        ops.append(o_spoly(pts, (22, 92, 104, 225), 9.0))
        ops.append(o_spoly([(x - 2.0, y) for x, y in pts], (72, 160, 156, 170), 2.6))
    # 4) 珊瑚剪影（底部两角）
    ops += _abyss_coral_sil_ops(100, 874, 1.42, (182, 92, 86), (240, 150, 120, 110))
    ops += _abyss_coral_sil_ops(612, 874, 1.52, (156, 86, 124), (236, 150, 190, 100))
    ops += _abyss_coral_sil_ops(64, 874, 0.78, (64, 134, 146), (150, 220, 220, 100))
    # 5) 气泡簇（左右/顶角边缘）
    bubbles = [(60, 300, 9), (78, 268, 5), (44, 344, 4), (656, 250, 8), (674, 286, 5), (634, 220, 4),
               (86, 560, 6), (660, 600, 7), (128, 88, 5), (610, 104, 6), (132, 744, 4), (600, 726, 5)]
    for (bx, by, r) in bubbles:
        ops += _abyss_bubble_ops(bx, by, r, 0.78)
    # 6) 珍珠光点（边角珠光）
    for (px_, py_, pr_) in [(56, 212, 6.0), (668, 470, 5.0), (92, 672, 4.2), (640, 148, 4.6)]:
        ops.append(o_circle(px_, py_, pr_ * 2.2, (255, 240, 236, 24)))
        ops.append(o_circle(px_, py_, pr_, (255, 244, 238, 235)))
        ops.append(o_circle(px_ + pr_ * 0.3, py_ + pr_ * 0.34, pr_ * 0.62, (255, 198, 214, 115)))
        ops.append(o_circle(px_ - pr_ * 0.34, py_ - pr_ * 0.38, pr_ * 0.24, (255, 255, 255, 230)))
    # 7) 海光星芒（青白四角）
    sparkles = [(72, 156, 7.6, (190, 246, 250, 225)), (646, 176, 6.2, (255, 244, 232, 220)),
                (30, 470, 5.0, (190, 246, 250, 195)), (686, 356, 6.0, (255, 244, 232, 200)),
                (352, 32, 4.8, (190, 246, 250, 190)), (232, 56, 3.8, (255, 244, 232, 180)),
                (560, 322, 4.2, (190, 246, 250, 185)), (632, 780, 4.8, (190, 246, 250, 185)),
                (694, 52, 4.4, (190, 246, 250, 195))]
    for sx, sy, sz, sc in sparkles:
        ops.append(o_circle(sx, sy, sz * 1.5, col(sc[:3], 28)))
        ops.append(o_poly(star_4pt_pts(sx, sy, sz, 0.22), sc))
    # 8) 浮游微尘
    rng = random.Random(20261220)
    dust_cols = [((190, 246, 250), 40), ((255, 244, 232), 34), ((140, 222, 240), 22), ((255, 190, 170), 12)]
    tw = sum(w for _, w in dust_cols)
    placed, guard = [], 0
    while len(placed) < 46 and guard < 800:
        guard += 1
        x = rng.uniform(10, 700)
        y = rng.uniform(10, 870)
        if any((x - qx) ** 2 + (y - qy) ** 2 < 12 ** 2 for qx, qy in placed):
            continue
        placed.append((x, y))
        r = rng.uniform(0.7, 1.6) if rng.random() < 0.9 else rng.uniform(1.8, 2.3)
        a = int(rng.uniform(30, 96))
        pick = rng.uniform(0, tw)
        acc, c = 0, dust_cols[0][0]
        for cc, ww in dust_cols:
            acc += ww
            if pick <= acc:
                c = cc
                break
        ops.append(o_circle(x, y, r, col(c, a)))
    # 9) 面板描边：外圈青绿亮边 + 内圈细珍珠线
    ops.append(o_rect(1.6, 1.6, 706.8, 876.8, 26.6, None, (108, 235, 245, 205), 2.6))
    ops.append(o_rect(7.2, 7.2, 695.6, 865.6, 21.6, None, (255, 246, 236, 72), 1.2))
    return ops


def abyss_board_png():
    img = new_img(BOARD_W, BOARD_H)
    d = ImageDraw.Draw(img)
    stops = ABYSS_BOARD_STOPS
    for row in range(int(BOARD_H * SS)):
        d.line([(0, row), (img.width, row)], fill=_grad_at(stops, row / (BOARD_H * SS - 1)))
    img = Image.alpha_composite(img, render_ops(abyss_board_ops(), BOARD_W, BOARD_H))
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, img.width - 1, img.height - 1], radius=int(round(BOARD_R * SS)), fill=255)
    img.putalpha(mask)
    return finish(img, BOARD_W, BOARD_H)


def abyss_board_svg():
    body, defs = _ops_svg_parts(abyss_board_ops())
    stops = "".join('<stop offset="%g" stop-color="%s"/>' % (t, hexs(c)) for t, c in ABYSS_BOARD_STOPS)
    defs2 = ('<defs><linearGradient id="abg" x1="0" y1="0" x2="0" y2="1">%s</linearGradient>'
             '<clipPath id="abclip"><rect width="%g" height="%g" rx="%g"/></clipPath></defs>'
             % (stops, BOARD_W, BOARD_H, BOARD_R))
    inner = ('<g clip-path="url(#abclip)"><rect width="%g" height="%g" fill="url(#abg)"/>%s</g>'
             % (BOARD_W, BOARD_H, body))
    return svg_doc(BOARD_W, BOARD_H, inner, defs2 + defs)


# ---- 深海 VFX 小图（可选 8 张：4 粒子 32×32 + 4 彩带 30×18；合计 ≤8KB）
ABYSS_CONFETTI_COLORS = [(127, 240, 245), (255, 180, 138), (255, 158, 196), (168, 232, 255)]


def abyss_particle_ops(kind):
    ops = []
    cx = cy = 16.0
    if kind == "bubble":
        ops.append(o_blur(cx, cy, 12.5, 12.5, (110, 228, 240, 95), 4))
        ops.append(o_circle(cx, cy, 10.6, (132, 226, 240, 46)))
        ops.append(o_circle(cx - 1.8, cy - 2.0, 7.4, (200, 246, 250, 58)))
        ops.append(o_ring(cx, cy, 10.6, (28, 108, 148), 2.8))
        ops.append(o_ring(cx, cy, 10.6, (120, 234, 244), 1.8))
        ops.append(o_spoly(arc_pts(cx, cy, 6.8, 6.8, 196, 262, n=8), (255, 255, 255, 235), 2.0))
        ops.append(o_circle(cx - 4.4, cy - 4.8, 1.6, (255, 255, 255, 245)))
        ops.append(o_circle(cx + 4.2, cy + 4.6, 1.1, (214, 250, 253, 190)))
    elif kind == "pearl":
        ops.append(o_blur(cx, cy, 12.0, 12.0, (255, 236, 232, 120), 4))
        ops.append(o_circle(cx, cy, 8.8, (255, 246, 240, 255)))
        ops.append(o_circle(cx + 1.8, cy + 2.2, 5.6, (255, 198, 216, 120)))
        ops.append(o_ellipse(cx - 3.2, cy - 3.6, 2.6, 1.9, (255, 255, 255, 245)))
        ops.append(o_circle(cx - 4.6, cy - 5.0, 1.2, (255, 255, 255, 240)))
        ops.append(o_spoly(arc_pts(cx, cy, 6.8, 6.8, 25, 100, n=8), (255, 255, 255, 150), 1.5))
    elif kind == "drop":
        ops.append(o_blur(cx, cy, 11.0, 11.0, (110, 228, 240, 105), 4))
        ops.append(o_poly([(cx, cy - 12.0), (cx + 6.8, cy + 1.6), (cx + 5.6, cy + 6.4), (cx, cy + 10.4),
                           (cx - 5.6, cy + 6.4), (cx - 6.8, cy + 1.6)], (132, 230, 244, 245), (28, 108, 148), 1.6))
        ops.append(o_poly([(cx, cy - 8.4), (cx + 3.2, cy + 1.6), (cx + 1.6, cy + 5.6), (cx - 0.8, cy + 6.4)],
                          (224, 250, 253, 170)))
        ops.append(o_circle(cx - 2.6, cy - 2.2, 1.4, (255, 255, 255, 230)))
    elif kind == "spark":
        ops.append(o_blur(cx, cy, 11.5, 11.5, (120, 230, 240, 110), 4))
        ops.append(o_poly(star_4pt_pts(cx, cy, 12.8, 0.22), (188, 246, 250, 255)))
        ops.append(o_poly(star_4pt_pts(cx, cy, 7.6, 0.26), (250, 254, 255, 255)))
        ops.append(o_circle(cx, cy, 2.2, (255, 255, 255, 255)))
    return ops


def abyss_confetti_ops(color):
    return [
        o_rect(0, 0, 30, 18, 4, col(color)),
        o_rect(2, 2, 26, 7, 3, (255, 255, 255, 80)),
        o_circle(23, 12.5, 1.5, (255, 255, 255, 185)),
    ]


def write_abyss_skin_json(root):
    pats = []
    for name, kind, bright, light, deep in ABYSS_PATTERNS:
        motif = ABYSS_MOTIFS[name]
        pats.append({
            "id": name, "shape": kind,
            "motif": motif, "motifName": ABYSS_MOTIF_NAMES[motif], "motifNameEn": ABYSS_MOTIF_NAMES_EN[motif],
            "motifDesc": ABYSS_MOTIF_DESCS[motif],
            "colors": {
                "bright": hexs(bright), "highlight": hexs(light),
                "stroke": hexs(deep), "dark": hexs(abyss_dim_color(bright)),
            },
            "files": {"bright": "pieces/tile_%s.png" % name, "dark": "pieces/tile_%s_dark.png" % name},
        })
    data = {
        "id": ABYSS_ID,
        "name": "深海",
        "nameEn": "Abyss",
        "version": 1,
        "tileMotifVersion": 1,
        "motifSet": "abyss-v1",
        "type": "theme",
        "basePath": "assets/skins/abyss/",
        "style": "深海荧光/半透明/珠光（深青-宝蓝荧光牌面 + 青绿荧光边 + 珍珠/气泡/水母荧光徽记；暗牌=深渊暗青沉色）",
        "unlock": {"themeId": "abyss", "condition": "每日挑战累计打卡 7 天（推荐）",
                   "conditionDetail": "ddx_daily.totalDone>=7（不要求连续，需只追加字段与旧存档回填）；备选：连续打卡 3 天（现有 a_daily3，零字段）；以产品/owner 最终为准"},
        "logicalSize": {"tile": [TILE_W, TILE_H], "boardBg": [BOARD_W, BOARD_H]},
        "patternOrder": [p[0] for p in ABYSS_PATTERNS],
        "patterns": pats,
        "boardBg": {"file": "backgrounds/board_bg.png", "logicalSize": [BOARD_W, BOARD_H],
                    "rounded": BOARD_R, "opaqueOutside": False},
        "vfx": ABYSS_VFX,
        "notes": ("文件命名与默认/星夜/晨曦一致（tile_<pattern>{,_dark}.png / board_bg.png / fx 同名小图）；"
                  "PNG 为 @2x（逻辑尺寸×2），按 assets.js 现有 drawImage 逻辑尺寸绘制；默认/星夜/晨曦资产与键不变。"
                  "8 徽记：circle 红→水母 jelly / triangle 橙→贝壳 shell / square 黄→船锚 anchor / "
                  "star 绿→海星 starfish / heart 粉→珍珠 pearl / diamond 紫→珊瑚 coral / "
                  "hexagon 蓝→气泡 bubbles / cross 青→鲸尾 whale（图案 id 与默认色相一一映射）。"),
    }
    with open(os.path.join(root, "skin.json"), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("  skins/abyss/skin.json")


def build_abyss_theme():
    """生成「深海」主题皮肤到 assets/skins/abyss/（PNG@2x + SVG 母版 + skin.json）。"""
    root = os.path.join(ASSETS_DIR, "skins", ABYSS_ID)
    for sub in ("pieces", "backgrounds", "fx"):
        os.makedirs(os.path.join(root, sub), exist_ok=True)
    for name, kind, bright, light, deep in ABYSS_PATTERNS:
        for dark in (False, True):
            ops = abyss_tile_ops(kind, bright, light, deep, dark)
            png = finish(render_ops(ops, TILE_W, TILE_H), TILE_W, TILE_H)
            fn = "tile_%s%s" % (name, "_dark" if dark else "")
            save_theme_png(png, os.path.join(root, "pieces", fn + ".png"),
                           colors=64 if dark else 128,
                           dither_step=8 if dark else 12)
            with open(os.path.join(root, "pieces", fn + ".svg"), "w", encoding="utf-8") as f:
                f.write(ops_svg(ops, TILE_W, TILE_H))
            print("  skins/abyss/pieces/%s (.png/.svg)" % fn)
    bpng = abyss_board_png()
    save_theme_png(bpng, os.path.join(root, "backgrounds", "board_bg.png"),
                   colors=72, dither_step=10, dither_cell=1)
    with open(os.path.join(root, "backgrounds", "board_bg.svg"), "w", encoding="utf-8") as f:
        f.write(abyss_board_svg())
    print("  skins/abyss/backgrounds/board_bg (.png/.svg)")
    for kind in ("bubble", "pearl", "drop", "spark"):
        ops = abyss_particle_ops(kind)
        png = finish(render_ops(ops, 32, 32), 32, 32)
        save_theme_png(png, os.path.join(root, "fx", "particle_%s.png" % kind),
                       colors=32, dither_step=6)
        with open(os.path.join(root, "fx", "particle_%s.svg" % kind), "w", encoding="utf-8") as f:
            f.write(ops_svg(ops, 32, 32))
        print("  skins/abyss/fx/particle_%s (.png/.svg)" % kind)
    for i, c in enumerate(ABYSS_CONFETTI_COLORS, 1):
        ops = abyss_confetti_ops(c)
        png = finish(render_ops(ops, 30, 18), 30, 18)
        save_theme_png(png, os.path.join(root, "fx", "confetti_%d.png" % i),
                       colors=32, dither_step=0)
        with open(os.path.join(root, "fx", "confetti_%d.svg" % i), "w", encoding="utf-8") as f:
            f.write(ops_svg(ops, 30, 18))
        print("  skins/abyss/fx/confetti_%d (.png/.svg)" % i)
    write_abyss_skin_json(root)


# ---------------------------------------------------------------- v1.5 第四套主题「霓虹」Neon（assets/skins/neon/）
# 依据：docs/skin-reward-plan.md §1/§1.1/§1.2（霓虹=紫/青/品红霓虹发光；8 徽记方向：全息行星/闪电/芯片/像素星/
# 机器人/能量水晶/信号塔/霓虹月；常驻保底=单局五连消 a_combo5 + 后续活动/限时变体储备，以产品/owner 最终为准）
# + owner 2026-12-20 批准继续；对齐星夜 v2 / 晨曦 / 深海同质量门禁。
# - 风格：霓虹高饱和发光 / 赛博（近黑紫蓝牌面 + 品红/青双霓虹边 + 全息/像素/电路霓虹徽记；暗牌=暗夜紫降饱和沉色），
#   与星夜（深空金边）、晨曦（奶油纸雕）、深海（荧光珠光）形成第四种明显差异化质感；控制发光面积、避免刺眼/全屏闪白。
# - 默认/星夜/晨曦/深海全部既有资产与输出字节不变（本段只写 assets/skins/neon/）。
NEON_ID = "neon"
NEON_TX, NEON_TY, NEON_TW, NEON_TH, NEON_TR = 1, 1, 70, 94, 9
NEON_CX, NEON_CY = 36.0, 47.5

NEON_PATTERNS = [
    # (图案 ID, 默认形状, 主色 bright, 高光 light, 深色描边 deep)
    ("circle",   "circle",   (255, 61, 107),  (255, 196, 212), (168, 26, 72)),    # 红 → 全息行星
    ("triangle", "triangle", (255, 158, 44),  (255, 226, 184), (168, 82, 10)),    # 橙 → 闪电
    ("square",   "square",   (255, 232, 59),  (255, 248, 176), (160, 128, 10)),   # 黄 → 芯片
    ("star",     "star",     (77, 255, 142),  (204, 255, 228), (18, 140, 78)),    # 绿 → 像素星
    ("heart",    "heart",    (255, 79, 216),  (255, 202, 246), (150, 26, 132)),   # 粉 → 机器人
    ("diamond",  "diamond",  (165, 107, 255), (228, 212, 255), (86, 44, 180)),    # 紫 → 能量水晶
    ("hexagon",  "hexagon",  (61, 155, 255),  (196, 236, 255), (22, 80, 180)),    # 蓝 → 信号塔
    ("cross",    "cross",    (61, 245, 255),  (208, 252, 255), (10, 132, 152)),   # 青 → 霓虹月
]
NEON_MOTIFS = {
    "circle": "holo", "triangle": "bolt", "square": "chip", "star": "pixelstar",
    "heart": "robot", "diamond": "crystal", "hexagon": "tower", "cross": "moon",
}
NEON_MOTIF_NAMES = {
    "holo": "全息行星", "bolt": "闪电", "chip": "芯片", "pixelstar": "像素星",
    "robot": "机器人", "crystal": "能量水晶", "tower": "信号塔", "moon": "霓虹月",
}
NEON_MOTIF_NAMES_EN = {
    "holo": "Holo Planet", "bolt": "Lightning", "chip": "Chip", "pixelstar": "Pixel Star",
    "robot": "Robot", "crystal": "Energy Crystal", "tower": "Signal Tower", "moon": "Neon Moon",
}
NEON_MOTIF_DESCS = {
    "holo": "球体 + 全息经纬网格 + 扫描亮线 + 倾斜轨道环（红/霓虹莓红）",
    "bolt": "折线闪电主体 + 内亮面 + 两侧电弧火花（橙/霓虹橙）",
    "chip": "切角芯片主体 + 四边 12 引脚 + 内框/核心 + 角部焊点（黄/霓虹黄）",
    "pixelstar": "7×7 像素块拼出的五角星 + 中心亮块 + 漂浮像素点（绿/霓虹绿）",
    "robot": "方头机器人 + 天线球 + 双耳 + 发光眼 + 肩甲（粉/霓虹品红）",
    "crystal": "六边棱柱主晶（亮暗切面）+ 能量折线 + 侧晶片（紫/霓虹紫）",
    "tower": "A 字桁架塔身 + 平台/天线 + 顶灯 + 左右三层信号弧（蓝/霓虹蓝）",
    "moon": "月牙（缺口朝右）+ 扫过的霓虹弧 + 小星/像素点（青/霓虹青）",
}

# 霓虹 VFX 色板（assets/skins/neon/skin.json 的 vfx 块同源）
NEON_VFX = {
    "particles": {
        "colors": ["#3DF5FF", "#FF4FD8", "#FFE83B", "#A56BFF", "#F4F0FF"],
        "images": ["fx/particle_bolt.png", "fx/particle_pixel.png", "fx/particle_ring.png", "fx/particle_spark.png"],
        "perBurst": 12, "perBurstCombo": 14, "maxPerBurst": 16, "lifeMs": 380,
        "speed": [140, 280], "comboSpeedMul": 1.5,
    },
    "burstRing": {"colors": ["#3DF5FF", "#FF4FD8"], "durationMs": 180, "maxScale": 1.4, "width": 5},
    "flashTint": "#EDE4FF",
    "glowTint": "#9FF6FF",
    "comboText": {"fill": "#FFE83B", "stroke": "#3A0A6E", "strokeWidth": 6, "fontSize": 48},
    "confetti": {"colors": ["#3DF5FF", "#FF4FD8", "#FFE83B", "#A56BFF"],
                 "images": ["fx/confetti_1.png", "fx/confetti_2.png", "fx/confetti_3.png", "fx/confetti_4.png"],
                 "count": 60},
    "trail": {"colors": ["#3DF5FF", "#FF4FD8"], "lifeMs": 120, "maxActive": 8, "perFrame": 2, "landingSparks": 4},
    "ambient": {"colors": ["#3DF5FF", "#FF4FD8", "#FFE83B"], "count": 12, "alphaMax": 0.35, "updateHz": 24,
                "screens": ["start"], "inGame": 0},
    "hint": {"color": "#3DF5FF", "glow": "rgba(61,245,255,0.9)"},
    "dangerRed": "#FF6B6B",
}

NEON_DIM_BASE = (52, 44, 82)             # 暗牌图案向暗夜紫混合的基底色
NEON_DUST = [
    (11.5, 17.5, 2.0, (61, 245, 255, 150)),
    (56.5, 22.0, 2.4, (255, 79, 216, 140)),
    (62.0, 41.0, 2.0, (255, 232, 59, 120)),
    (10.0, 52.0, 1.8, (61, 245, 255, 130)),
    (60.5, 76.0, 2.2, (255, 79, 216, 120)),
    (13.0, 71.0, 1.8, (255, 232, 59, 110)),
    (47.0, 83.0, 2.0, (61, 245, 255, 120)),
    (25.0, 12.0, 1.8, (255, 79, 216, 120)),
]
NEON_DUST_DIM = [
    (11.5, 17.5, 1.8, (150, 132, 200, 60)),
    (62.0, 41.0, 1.8, (150, 132, 200, 52)),
    (13.0, 71.0, 1.6, (150, 132, 200, 48)),
    (47.0, 83.0, 1.8, (150, 132, 200, 48)),
]


def neon_dim_color(bright):
    """暗牌图案主色：向暗夜紫混合 52%（降饱和 + 降亮度），仍保留轮廓与色相可辨。"""
    return mix_col(bright, NEON_DIM_BASE, 0.52)


# ---- 霓虹 8 徽记（霓虹发光 / 赛博几何；轮廓两两不同）
def _neon_holo(cx, cy, main, light, deep, dim):
    """全息行星：球体 + 全息经纬网格 + 扫描亮线 + 倾斜轨道环。"""
    cyy = cy - 0.5
    R = 11.6
    ring_rx, ring_ry, rot = 19.0, 5.6, -16.0
    back = arc_pts(cx, cyy + 0.8, ring_rx, ring_ry, 186, 354, rot=rot, n=26)
    front = arc_pts(cx, cyy + 0.8, ring_rx, ring_ry, 8, 172, rot=rot, n=26)
    ops = [o_spoly(back, deep, 4.6 if dim else 5.2),
           o_spoly(back, mix_col(main, light, 0.25) if dim else main, 2.4 if dim else 2.8)]
    ops.append(o_circle(cx, cyy, R, main, deep, 1.4 if dim else 1.9))
    grid_c = deep if dim else (61, 245, 255, 190)
    for dy_ in (-3.6, 2.0):
        hw = math.sqrt(max(0.0, R * R - dy_ * dy_)) - 1.2
        ops.append(o_spoly(arc_pts(cx, cyy + dy_, hw, 2.6, 22, 158, n=14), grid_c, 1.3 if dim else 1.4))
    ops.append(o_ellipse(cx, cyy, 4.9, R - 1.4, None, grid_c if dim else col((61, 245, 255), 170), 1.2))
    if dim:
        ops.append(o_ellipse(cx - 3.2, cyy - 3.6, 3.4, 2.2, col(light, 75)))
    else:
        ops.append(o_ellipse(cx - 3.6, cyy - 4.0, 3.2, 2.0, col((255, 255, 255), 200)))
        ops.append(o_line(cx - 10.2, cyy + 4.6, cx + 10.2, cyy + 4.6, col((255, 255, 255), 220), 1.5))
        ops.append(o_circle(cx - 10.4, cyy + 4.6, 1.5, col(light, 240)))
        ops.append(o_circle(cx + 10.4, cyy + 4.6, 1.5, col(light, 240)))
    ops.append(o_spoly(front, deep, 4.6 if dim else 5.2))
    ops.append(o_spoly(front, main if not dim else mix_col(main, light, 0.25), 2.4 if dim else 2.8))
    if not dim:
        ops.append(o_circle(cx - 15.6, cyy - 4.8, 1.8, col(light, 235)))
        ops.append(o_circle(cx + 15.8, cyy + 5.0, 1.5, col(light, 220)))
    return ops


def _neon_bolt(cx, cy, main, light, deep, dim):
    """闪电：折线闪电主体 + 内亮面 + 两侧电弧火花。"""
    raw = [(6.5, -20.5), (-12.5, 2.5), (-2.0, 2.5), (-7.5, 21.5), (12.5, -3.0), (2.0, -3.0), (11.5, -20.5)]
    pts = [(cx + x * 1.08, cy + y * 1.04) for x, y in raw]
    ops = [o_poly(pts, main, deep, 1.4 if dim else 1.9)]
    if dim:
        hi = [(cx + x * 0.5 - 1.4, cy + y * 0.5 - 1.6) for x, y in raw]
        ops.append(o_poly(hi, col(mix_col(main, light, 0.30), 72)))
    else:
        hi = [(cx + x * 0.52 - 1.8, cy + y * 0.52 - 2.0) for x, y in raw]
        ops.append(o_poly(hi, col(light, 175)))
        ops.append(o_circle(cx + 6.0, cy - 12.0, 1.5, (255, 255, 255, 225)))
        ops.append(o_poly(star_4pt_pts(cx - 17.5, cy - 6.5, 3.0, 0.2), col((61, 245, 255), 235)))
        ops.append(o_poly(star_4pt_pts(cx + 17.5, cy + 8.0, 2.6, 0.2), col((255, 232, 59), 230)))
        ops.append(o_poly(star_4pt_pts(cx - 15.0, cy + 12.0, 2.2, 0.2), col(light, 220)))
    return ops


def _neon_chip(cx, cy, main, light, deep, dim):
    """芯片：切角芯片主体 + 四边 12 引脚 + 内框/核心 + 角部焊点。"""
    hb = 11.8
    pin_w = 2.6
    ops = []
    for off in (-7.0, 0.0, 7.0):
        for (x0, y0, x1, y1) in [(cx + off, cy - hb - 5.0, cx + off, cy - hb + 0.6),
                                 (cx + off, cy + hb + 5.0, cx + off, cy + hb - 0.6),
                                 (cx - hb - 5.0, cy + off, cx - hb + 0.6, cy + off),
                                 (cx + hb + 5.0, cy + off, cx + hb - 0.6, cy + off)]:
            ops.append(o_line(x0, y0, x1, y1, deep, pin_w + (1.6 if dim else 2.0)))
            ops.append(o_line(x0, y0, x1, y1, main if not dim else mix_col(main, light, 0.22), pin_w))
    ch = 2.2
    body = [(cx - hb + ch, cy - hb), (cx + hb - ch, cy - hb), (cx + hb, cy - hb + ch), (cx + hb, cy + hb - ch),
            (cx + hb - ch, cy + hb), (cx - hb + ch, cy + hb), (cx - hb, cy + hb - ch), (cx - hb, cy - hb + ch)]
    ops.append(o_poly(body, main, deep, 1.4 if dim else 1.9))
    if dim:
        ops.append(o_rect(cx - 6.4, cy - 6.4, 12.8, 12.8, 1.8, None, col(deep, 190), 1.4))
        ops.append(o_rect(cx - 3.4, cy - 3.4, 6.8, 6.8, 1.2, col(mix_col(main, light, 0.30), 85)))
    else:
        ops.append(o_rect(cx - 6.8, cy - 6.8, 13.6, 13.6, 2.0, None, col(deep, 170), 1.5))
        ops.append(o_rect(cx - 3.6, cy - 3.6, 7.2, 7.2, 1.4, col(light, 235)))
        ops.append(o_rect(cx - 1.5, cy - 1.5, 3.0, 3.0, 0.7, col((255, 255, 255), 245)))
        for (sx_, sy_) in ((-8.4, -8.4), (8.4, -8.4), (-8.4, 8.4), (8.4, 8.4)):
            ops.append(o_circle(cx + sx_, cy + sy_, 1.5, col(deep, 210)))
        ops.append(o_ellipse(cx - 7.4, cy - 8.6, 2.6, 1.4, (255, 255, 255, 190)))
    return ops


def _neon_pixelstar(cx, cy, main, light, deep, dim):
    """像素星：7×7 像素块拼出的五角星 + 中心亮块 + 漂浮像素点。"""
    grid = ["...#...",
            "..###..",
            "#######",
            ".#####.",
            "..###..",
            ".##.##.",
            ".#...#."]
    ps = 4.7
    x0 = cx - 3.5 * ps
    y0 = cy - 3.5 * ps + 0.5
    ops = []
    for r, row in enumerate(grid):
        for c, ch_ in enumerate(row):
            if ch_ != '#':
                continue
            px_ = x0 + c * ps
            py_ = y0 + r * ps
            is_core = (r in (2, 3) and c in (2, 3, 4)) or (r == 1 and c == 3)
            fill = main
            if is_core:
                if dim:
                    fill = mix_col(main, light, 0.28)
                else:
                    fill = light
            ops.append(o_rect(px_ + 0.35, py_ + 0.35, ps - 0.7, ps - 0.7, 0.8, fill, deep, 1.1 if dim else 1.3))
    if not dim:
        ops.append(o_ellipse(x0 + 3.5 * ps - 0.9, y0 + 2.5 * ps - 0.8, 2.4, 1.5, (255, 255, 255, 225)))
        for (dx_, dy_, s_, c_) in ((17.6, -14.2, 2.6, (61, 245, 255)), (-18.6, 12.8, 2.2, (255, 79, 216)),
                                   (18.2, 13.4, 2.0, (255, 232, 59))):
            ops.append(o_rect(cx + dx_, cy + dy_, s_, s_, 0.4, col(c_, 225)))
    else:
        for (dx_, dy_, s_) in ((17.6, -14.2, 2.4), (-18.6, 12.8, 2.0)):
            ops.append(o_rect(cx + dx_, cy + dy_, s_, s_, 0.4, col(mix_col(light, NEON_DIM_BASE, 0.5), 150)))
    return ops


def _neon_robot(cx, cy, main, light, deep, dim):
    """机器人：方头机器人 + 天线球 + 双耳 + 发光眼 + 肩甲。"""
    ops = []
    ops.append(o_line(cx, cy - 8.4, cx, cy - 14.6, deep, 4.6 if dim else 5.2))
    ops.append(o_line(cx, cy - 8.4, cx, cy - 14.6, main, 2.2 if dim else 2.6))
    ops.append(o_circle(cx, cy - 16.2, 3.0, main if dim else light, deep, 1.3 if dim else 1.6))
    if not dim:
        ops.append(o_circle(cx - 0.8, cy - 17.0, 1.0, (255, 255, 255, 235)))
    # 耳朵
    ops.append(o_rect(cx - 18.8, cy - 5.4, 4.2, 8.0, 1.6, main if not dim else mix_col(main, light, 0.22), deep, 1.3 if dim else 1.6))
    ops.append(o_rect(cx + 14.6, cy - 5.4, 4.2, 8.0, 1.6, main if not dim else mix_col(main, light, 0.22), deep, 1.3 if dim else 1.6))
    # 脖子 + 肩甲
    ops.append(o_rect(cx - 2.6, cy + 5.4, 5.2, 3.6, 1.0, mix_col(main, deep, 0.25) if not dim else mix_col(main, deep, 0.30), deep, 1.2 if dim else 1.5))
    ops.append(o_rect(cx - 12.6, cy + 8.6, 25.2, 8.8, 3.6, main, deep, 1.4 if dim else 1.9))
    # 头部
    ops.append(o_rect(cx - 10.6, cy - 10.6, 21.2, 16.6, 4.2, main, deep, 1.4 if dim else 1.9))
    # 眼部面板 + 眼睛 + 嘴
    ops.append(o_rect(cx - 7.4, cy - 7.2, 14.8, 6.6, 2.2, col(deep, 235) if not dim else col(deep, 200)))
    for sgn in (-1, 1):
        ops.append(o_rect(cx + sgn * 3.9 - 2.1, cy - 5.6, 4.2, 3.4, 1.2,
                          (232, 254, 255) if not dim else mix_col(light, NEON_DIM_BASE, 0.30)))
    ops.append(o_rect(cx - 5.2, cy + 1.4, 10.4, 2.2, 1.0, col(light, 230) if not dim else col(mix_col(light, NEON_DIM_BASE, 0.35), 170)))
    if dim:
        ops.append(o_ellipse(cx - 5.0, cy - 8.6, 3.2, 1.6, col(mix_col(main, light, 0.30), 80)))
        ops.append(o_circle(cx - 7.2, cy + 12.4, 1.5, col(mix_col(light, NEON_DIM_BASE, 0.3), 150)))
        ops.append(o_circle(cx + 7.2, cy + 12.4, 1.5, col(mix_col(light, NEON_DIM_BASE, 0.3), 150)))
    else:
        ops.append(o_ellipse(cx - 6.0, cy - 8.8, 3.2, 1.4, (255, 255, 255, 195)))
        ops.append(o_circle(cx - 7.2, cy + 12.4, 1.7, col(light, 240)))
        ops.append(o_circle(cx + 7.2, cy + 12.4, 1.7, col(light, 240)))
        ops.append(o_line(cx - 9.6, cy + 10.2, cx + 9.6, cy + 10.2, col(deep, 160), 1.2))
    return ops


def _neon_crystal(cx, cy, main, light, deep, dim):
    """能量水晶：六边棱柱主晶（左亮/右暗自切面）+ 中脊 + 能量折线 + 侧晶片。"""
    apex = (cx, cy - 19.6)
    ul = (cx - 11.2, cy - 10.6)
    ll = (cx - 11.2, cy + 8.4)
    bot = (cx, cy + 19.0)
    ur = (cx + 11.2, cy - 10.6)
    lr = (cx + 11.2, cy + 8.4)
    ops = [o_poly([apex, ur, lr, bot, ll, ul], main, deep, 1.4 if dim else 1.9)]
    if dim:
        ops.append(o_poly([apex, (cx - 2.6, cy - 10.6), (cx - 2.6, cy + 8.4), bot, ll, ul],
                          col(mix_col(main, light, 0.30), 75)))
    else:
        ops.append(o_poly([apex, (cx - 2.6, cy - 10.6), (cx - 2.6, cy + 8.4), bot, ll, ul], col(mix_col(main, light, 0.50), 205)))
        ops.append(o_poly([apex, ur, lr, bot, (cx + 2.6, cy + 8.4), (cx + 2.6, cy - 10.6)], col(mix_col(main, deep, 0.34), 160)))
        ops.append(o_line(apex[0], apex[1] + 2.0, bot[0], bot[1] - 2.0, col((255, 255, 255), 180), 1.5))
        ops.append(o_spoly([(cx - 5.6, cy + 3.4), (cx - 1.6, cy - 0.6), (cx - 4.6, cy - 4.0), (cx - 0.8, cy - 8.6)],
                           col((255, 255, 255), 215), 1.6))
        ops.append(o_spoly([(cx + 4.6, cy + 5.6), (cx + 1.2, cy + 1.6), (cx + 4.2, cy - 2.2)], col(light, 200), 1.4))
        ops.append(o_ellipse(cx - 6.4, cy - 11.2, 2.0, 1.4, (255, 255, 255, 220)))
    for (sx_, sy_, hw, hh, fl) in ((cx - 17.4, cy + 9.0, 3.2, 5.8, -0.4), (cx + 17.6, cy - 5.0, 2.8, 5.0, 0.4)):
        pts = [(sx_ + fl * hw, sy_ - hh), (sx_ + hw, sy_), (sx_ + fl * hw * 0.4, sy_ + hh), (sx_ - hw, sy_)]
        ops.append(o_poly(pts, mix_col(main, light, 0.35) if not dim else mix_col(main, light, 0.25), deep, 1.2 if dim else 1.5))
    if not dim:
        ops.append(o_spoly(arc_pts(cx, cy, 21.5, 15.5, 205, 250, n=10), col(light, 170), 1.6))
        ops.append(o_spoly(arc_pts(cx, cy, 21.5, 15.5, 20, 62, n=10), col(light, 150), 1.4))
    return ops


def _neon_tower(cx, cy, main, light, deep, dim):
    """信号塔：A 字桁架塔身 + 平台/天线 + 顶灯 + 左右三层信号弧。"""
    ops = []
    for r_ in (6.8, 10.4, 14.0):
        for (a0, a1) in ((146, 214), (-34, 34)):
            arc = arc_pts(cx, cy - 14.6, r_, r_, a0, a1, n=12)
            ops.append(o_spoly(arc, deep, 3.6 if dim else 4.0))
            ops.append(o_spoly(arc, mix_col(main, light, 0.25) if dim else main, 1.8 if dim else 2.2))
    def halfw(y):
        t = (17.2 - y) / (17.2 + 9.0)
        return 10.8 + (2.6 - 10.8) * t
    for sgn in (-1, 1):
        leg = [(cx + sgn * 10.8, cy + 17.2), (cx + sgn * 6.4, cy + 4.0), (cx + sgn * 2.6, cy - 9.0)]
        ops.append(o_spoly(leg, deep, 5.0 if dim else 5.8))
        ops.append(o_spoly(leg, main if not dim else mix_col(main, light, 0.22), 2.6 if dim else 3.0))
    for (yb, yt) in ((13.2, 5.4), (5.4, -2.6), (-2.6, -8.6)):
        for sgn in (-1, 1):
            p0 = (cx - sgn * halfw(yb), cy + yb)
            p1 = (cx + sgn * halfw(yt), cy + yt)
            ops.append(o_line(p0[0], p0[1], p1[0], p1[1], deep, 3.2 if dim else 3.6))
            ops.append(o_line(p0[0], p0[1], p1[0], p1[1], main if not dim else mix_col(main, light, 0.22), 1.6 if dim else 1.9))
    ops.append(o_rect(cx - 4.8, cy - 12.2, 9.6, 3.8, 1.4,
                      mix_col(main, deep, 0.25) if not dim else mix_col(main, light, 0.2), deep, 1.3 if dim else 1.6))
    ops.append(o_line(cx, cy - 12.2, cx, cy - 15.6, deep, 4.2 if dim else 4.8))
    ops.append(o_line(cx, cy - 12.2, cx, cy - 15.6, main if not dim else mix_col(main, light, 0.22), 2.2 if dim else 2.6))
    ops.append(o_circle(cx, cy - 17.2, 2.7, light if not dim else mix_col(light, NEON_DIM_BASE, 0.30), deep, 1.3 if dim else 1.6))
    if not dim:
        ops.append(o_circle(cx - 0.8, cy - 18.0, 1.0, (255, 255, 255, 240)))
        ops.append(o_ellipse(cx - 5.2, cy - 11.2, 2.2, 1.1, (255, 255, 255, 190)))
    else:
        ops.append(o_ellipse(cx - 5.2, cy - 11.2, 2.2, 1.1, col(mix_col(light, NEON_DIM_BASE, 0.35), 90)))
    for sgn in (-1, 1):
        ops.append(o_circle(cx + sgn * 10.8, cy + 17.4, 2.3, main if not dim else mix_col(main, light, 0.22), deep, 1.2 if dim else 1.5))
    return ops


def _neon_moon(cx, cy, main, light, deep, dim):
    """霓虹月：月牙（缺口朝右）+ 扫过的霓虹弧 + 小星/像素点。"""
    arc1 = arc_pts(cx - 0.5, cy + 0.5, 21.5, 10.2, 168, 344, rot=-24, n=30)
    ops = [o_spoly(arc1, deep, 4.4 if dim else 5.0),
           o_spoly(arc1, main if not dim else mix_col(main, light, 0.25), 2.2 if dim else 2.8)]
    moon = crescent_pts(cx - 1.2, cy + 0.6, 15.6, 7.4, 13.4, n=36)
    ops.append(o_poly(moon, main, deep, 1.4 if dim else 1.9))
    if dim:
        ops.append(o_poly(crescent_pts(cx - 1.6, cy + 0.2, 11.4, 5.4, 9.8, n=28), col(mix_col(main, light, 0.30), 75)))
    else:
        ops.append(o_poly(crescent_pts(cx - 2.0, cy + 0.0, 11.8, 5.6, 10.2, n=28), col(mix_col(main, light, 0.52), 195)))
        ops.append(o_circle(cx - 8.2, cy - 5.0, 1.7, col(deep, 170)))
        ops.append(o_circle(cx - 5.6, cy + 5.4, 1.3, col(deep, 150)))
        ops.append(o_ellipse(cx - 9.4, cy - 7.4, 2.4, 1.4, (255, 255, 255, 220)))
        ops.append(o_poly(star_4pt_pts(cx + 13.6, cy - 10.4, 3.6, 0.22), col((255, 79, 216), 235)))
        ops.append(o_poly(star_4pt_pts(cx - 15.2, cy + 10.4, 2.8, 0.22), col((255, 232, 59), 225)))
        ops.append(o_poly(star_4pt_pts(cx + 12.2, cy + 8.6, 2.2, 0.22), col(light, 220)))
        ops.append(o_rect(cx + 17.0, cy - 2.0, 2.6, 2.6, 0.4, col((61, 245, 255), 220)))
    return ops


_NEON_MOTIF_FUNCS = {
    "holo": _neon_holo, "bolt": _neon_bolt, "chip": _neon_chip, "pixelstar": _neon_pixelstar,
    "robot": _neon_robot, "crystal": _neon_crystal, "tower": _neon_tower, "moon": _neon_moon,
}


def neon_motif_ops(motif, cx, cy, main, light, deep, dim=False):
    return _NEON_MOTIF_FUNCS[motif](cx, cy, main, light, deep, dim)


def neon_tile_ops(kind, bright, light, deep, dark=False):
    """「霓虹」牌面（72×96 逻辑）：暗夜紫蓝牌面 + 品红/青双霓虹边 + 全息/像素/电路霓虹徽记；暗牌=暗夜紫沉色。"""
    ops = []
    tx, ty, tw, th, tr = NEON_TX, NEON_TY, NEON_TW, NEON_TH, NEON_TR
    cx, cy = NEON_CX, NEON_CY
    motif = NEON_MOTIFS[kind]
    ops.append(o_blur(36, 91.5, 31, 4.5, (3, 1, 10, 150), 2.2))
    if dark:
        ops.append(o_lgrad(tx, ty, tw, th, tr,
                           [(0.0, (38, 28, 64)), (1.0, (20, 14, 38))],
                           stroke=(84, 70, 122), sw=1.6))
        ops.append(o_lgrad(3.2, 3.2, 65.6, 89.6, 7.2,
                           [(0.0, (255, 255, 255, 12)), (0.35, (255, 255, 255, 0))]))
        ops.append(o_rect(4.2, 4.2, 63.6, 87.6, 6.8, None, (255, 255, 255, 10), 1.0))
        for dx, dy, s_, c in NEON_DUST_DIM:
            ops.append(o_rect(dx, dy, s_, s_, 0.4, c))
        d_main = neon_dim_color(bright)
        d_light = mix_col(light, NEON_DIM_BASE, 0.56)
        d_deep = mix_col(deep, NEON_DIM_BASE, 0.34)
        ops += neon_motif_ops(motif, cx, cy, d_main, d_light, d_deep, dim=True)
        return ops
    # 明牌：暗夜紫蓝渐变（顶部紫蓝受光 → 底部近黑）+ 品红霓虹边 + 青内线
    ops.append(o_lgrad(tx, ty, tw, th, tr,
                       [(0.0, (84, 62, 150)), (0.45, (56, 40, 114)), (1.0, (34, 22, 76))],
                       stroke=(255, 79, 216), sw=2.0))
    ops.append(o_lgrad(3.4, 3.4, 65.2, 89.2, 7.0,
                       [(0.0, (190, 220, 255, 46)), (0.42, (190, 220, 255, 0))]))
    ops.append(o_rect(4.6, 4.6, 62.8, 86.8, 6.6, None, (61, 245, 255, 120), 1.1))
    # 少量扫描线（克制，避免花）
    ops.append(o_rect(6.8, 13.4, 58.4, 0.9, 0.45, (61, 245, 255, 26)))
    ops.append(o_rect(6.8, 82.2, 58.4, 0.9, 0.45, (255, 79, 216, 26)))
    for dx, dy, s_, c in NEON_DUST:
        ops.append(o_rect(dx, dy, s_, s_, 0.4, c))
    ops.append(o_poly(star_4pt_pts(59.0, 13.0, 4.6, 0.24), (160, 250, 255, 240)))
    ops.append(o_poly(star_4pt_pts(11.5, 81.0, 2.8, 0.24), (255, 168, 240, 210)))
    # 徽记霓虹光晕（主色 + 亮色内晕；alpha 克制不刺眼）
    ops.append(o_blur(cx, cy, 19.5, 19.5, col(bright, 105), 6))
    ops.append(o_blur(cx, cy, 11.5, 11.5, col(light, 58), 4))
    ops.append(o_poly(star_4pt_pts(cx - 22.5, cy - 11.4, 2.4, 0.22), col(light, 230)))
    ops.append(o_poly(star_4pt_pts(cx + 22.0, cy + 10.0, 2.0, 0.22), col(bright, 225)))
    ops += neon_motif_ops(motif, cx, cy, bright, light, deep, dim=False)
    return ops


# ---- 霓虹对局背景（710×880，圆角 28；赛博霓虹夜景：暗夜紫天空 + 霓虹地平线 + 透视网格 + 城市剪影 + 电路/像素；中心干净）
NEON_BOARD_STOPS = [(0.0, (22, 12, 46)), (0.38, (16, 8, 36)), (0.72, (11, 6, 28)), (1.0, (7, 4, 18))]


def _neon_building_ops(x, top_y, w, base_y, edge_col, win_cols, seed=0):
    """霓虹城市剪影楼体：暗紫楼身 + 屋顶霓虹边 + 亮窗（2-3 色）。"""
    ops = [o_rect(x, top_y, w, base_y - top_y, 1.5, (26, 14, 50, 255), (52, 32, 92, 220), 1.2)]
    ops.append(o_rect(x, top_y, w, 2.4, 1.2, edge_col))
    rng = random.Random(9000 + seed)
    cols = len(win_cols)
    rows = max(1, int((base_y - top_y - 14) // 13))
    ncol = max(1, int((w - 12) // 11))
    for r in range(rows):
        for c in range(ncol):
            if rng.random() < 0.72:
                wx = x + 7 + c * ((w - 12) / max(1, ncol)) + 0.6
                wy = top_y + 9 + r * 13
                wc = win_cols[int(rng.random() * cols) % cols]
                ops.append(o_rect(wx, wy, 4.2, 5.4, 0.8, col(wc, 210)))
            elif rng.random() < 0.35:
                wx = x + 7 + c * ((w - 12) / max(1, ncol)) + 0.6
                wy = top_y + 9 + r * 13
                ops.append(o_rect(wx, wy, 4.2, 5.4, 0.8, (40, 24, 72, 200)))
    return ops


def neon_board_ops():
    """霓虹背景装饰层（底渐变由 neon_board_png/svg 单独画；整体裁剪在圆角面板内）。"""
    ops = []
    # 1) 顶部/边角霓虹雾光（低 alpha，克制）
    ops += [
        o_blur(355, 0, 260, 110, (120, 56, 220, 52), 46),
        o_blur(66, 70, 90, 60, (255, 60, 200, 36), 36),
        o_blur(648, 84, 90, 60, (60, 210, 255, 36), 36),
    ]
    # 2) 地平线（y=618）霓虹光 + 线
    ops += [
        o_blur(355, 620, 330, 26, (61, 245, 255, 62), 20),
        o_line(16, 620, 694, 620, (255, 79, 216, 165), 2.0),
        o_line(16, 623.4, 694, 623.4, (61, 245, 255, 90), 1.2),
    ]
    # 3) 透视网格地面（y 620..880）
    vx, vy = 355.0, 620.0
    floor_h = 880.0 - vy
    for i, t in enumerate((0.07, 0.16, 0.27, 0.40, 0.56, 0.75, 0.96)):
        y = vy + floor_h * t
        lx = vx + (6.0 - vx) * t
        rx = vx + (704.0 - vx) * t
        c_ = (61, 245, 255, 86) if i % 2 == 0 else (255, 79, 216, 74)
        ops.append(o_line(lx, y, rx, y, c_, 1.8))
    for i, xb in enumerate((-70, 56, 168, 264, 342, 424, 518, 628, 770)):
        t0 = (634.0 - vy) / floor_h
        x0 = vx + (xb - vx) * t0
        y0 = 634.0
        c_ = (61, 245, 255, 70) if i % 2 == 0 else (255, 79, 216, 62)
        ops.append(o_line(x0, y0, xb, 880.0, c_, 1.7))
    # 4) 城市剪影（底部两角）
    ops += _neon_building_ops(18, 548, 62, 880, (61, 245, 255, 200), [(61, 245, 255), (255, 79, 216), (255, 232, 59)], 1)
    ops += _neon_building_ops(80, 506, 58, 880, (255, 79, 216, 200), [(255, 79, 216), (165, 107, 255), (61, 245, 255)], 2)
    ops += _neon_building_ops(138, 566, 54, 880, (255, 232, 59, 190), [(255, 232, 59), (61, 245, 255), (255, 79, 216)], 3)
    ops += _neon_building_ops(512, 560, 52, 880, (61, 245, 255, 200), [(61, 245, 255), (165, 107, 255), (255, 79, 216)], 4)
    ops += _neon_building_ops(564, 498, 62, 880, (255, 79, 216, 200), [(255, 79, 216), (255, 232, 59), (61, 245, 255)], 5)
    ops += _neon_building_ops(626, 544, 56, 880, (61, 245, 255, 200), [(61, 245, 255), (255, 232, 59), (165, 107, 255)], 6)
    # 楼顶天线 + 灯
    for (ax_, ay_) in ((108, 506), (594, 498), (650, 544)):
        ops.append(o_line(ax_, ay_, ax_, ay_ - 22, (120, 90, 180, 220), 1.8))
        ops.append(o_circle(ax_, ay_ - 23.5, 2.4, (255, 79, 216, 240)))
    # 5) 两侧电路走线（边角留白，90° 折线 + 节点）
    traces = [
        [(20, 128), (52, 128), (52, 170), (34, 170), (34, 206)],
        [(24, 300), (48, 300), (48, 352), (26, 352)],
        [(18, 448), (44, 448), (44, 492)],
        [(690, 120), (660, 120), (660, 164), (676, 164), (676, 208)],
        [(688, 332), (662, 332), (662, 384), (684, 384)],
        [(692, 474), (666, 474), (666, 520)],
    ]
    for i, tr_ in enumerate(traces):
        c_ = (61, 245, 255, 140) if i % 2 == 0 else (255, 79, 216, 130)
        ops.append(o_spoly(tr_, col(c_[:3], 42), 5.2))
        ops.append(o_spoly(tr_, c_, 2.0))
        for (nx_, ny_) in (tr_[0], tr_[-1]):
            ops.append(o_circle(nx_, ny_, 3.6, col(c_[:3], 50)))
            ops.append(o_circle(nx_, ny_, 2.2, col(c_[:3], 235)))
    # 6) 边角霓虹几何（全息环/菱形/像素簇）
    ops.append(o_ring(78, 236, 15.0, (61, 245, 255, 175), 2.0))
    ops.append(o_ring(78, 236, 9.0, (255, 79, 216, 140), 1.6))
    ops.append(o_ring(78, 236, 3.2, (255, 255, 255, 200), 1.6))
    ops.append(o_poly([(640, 250), (654, 268), (640, 286), (626, 268)], None, (255, 79, 216, 170), 2.2))
    ops.append(o_poly([(640, 259), (646, 268), (640, 277), (634, 268)], col((255, 232, 59), 160)))
    for (px_, py_, s_, c_) in ((60, 392, 4.0, (255, 232, 59)), (70, 404, 3.0, (61, 245, 255)), (56, 414, 2.6, (255, 79, 216)),
                               (662, 560, 3.6, (61, 245, 255)), (672, 548, 2.8, (255, 79, 216)), (654, 570, 2.6, (255, 232, 59)),
                               (300, 74, 3.2, (165, 107, 255)), (402, 96, 2.8, (61, 245, 255)), (238, 112, 2.6, (255, 79, 216))):
        ops.append(o_rect(px_, py_, s_, s_, 0.5, col(c_, 200)))
    # 7) 霓虹星芒（青/品红/黄，克制数量）
    sparkles = [(72, 160, 7.6, (61, 245, 255, 230)), (648, 172, 6.2, (255, 79, 216, 220)),
                (32, 540, 5.0, (61, 245, 255, 200)), (684, 420, 6.0, (255, 232, 59, 200)),
                (352, 30, 4.8, (165, 107, 255, 200)), (222, 60, 3.8, (61, 245, 255, 190)),
                (592, 306, 4.2, (255, 79, 216, 195)), (120, 646, 4.4, (255, 232, 59, 190)),
                (640, 760, 4.8, (61, 245, 255, 195)), (596, 70, 4.2, (255, 79, 216, 195))]
    for sx, sy, sz, sc in sparkles:
        ops.append(o_circle(sx, sy, sz * 1.5, col(sc[:3], 28)))
        ops.append(o_poly(star_4pt_pts(sx, sy, sz, 0.22), sc))
    # 8) 霓虹微尘（方块/圆点混合，低 alpha）
    rng = random.Random(20261220)
    dust_cols = [((61, 245, 255), 34), ((255, 79, 216), 32), ((255, 232, 59), 16), ((165, 107, 255), 22)]
    tw = sum(w for _, w in dust_cols)
    placed, guard = [], 0
    while len(placed) < 46 and guard < 800:
        guard += 1
        x = rng.uniform(10, 700)
        y = rng.uniform(10, 870)
        if any((x - qx) ** 2 + (y - qy) ** 2 < 12 ** 2 for qx, qy in placed):
            continue
        placed.append((x, y))
        r = rng.uniform(0.9, 1.8)
        a = int(rng.uniform(36, 100))
        pick = rng.uniform(0, tw)
        acc, c = 0, dust_cols[0][0]
        for cc, ww in dust_cols:
            acc += ww
            if pick <= acc:
                c = cc
                break
        if rng.random() < 0.55:
            ops.append(o_rect(x - r, y - r, r * 2, r * 2, 0.4, col(c, a)))
        else:
            ops.append(o_circle(x, y, r, col(c, a)))
    # 9) 面板描边：外圈品红霓虹边 + 内圈青线
    ops.append(o_rect(1.6, 1.6, 706.8, 876.8, 26.6, None, (255, 79, 216, 205), 2.4))
    ops.append(o_rect(6.8, 6.8, 696.4, 866.4, 22.0, None, (61, 245, 255, 120), 1.2))
    return ops


def neon_board_png():
    img = new_img(BOARD_W, BOARD_H)
    d = ImageDraw.Draw(img)
    stops = NEON_BOARD_STOPS
    for row in range(int(BOARD_H * SS)):
        d.line([(0, row), (img.width, row)], fill=_grad_at(stops, row / (BOARD_H * SS - 1)))
    img = Image.alpha_composite(img, render_ops(neon_board_ops(), BOARD_W, BOARD_H))
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, img.width - 1, img.height - 1], radius=int(round(BOARD_R * SS)), fill=255)
    img.putalpha(mask)
    return finish(img, BOARD_W, BOARD_H)


def neon_board_svg():
    body, defs = _ops_svg_parts(neon_board_ops())
    stops = "".join('<stop offset="%g" stop-color="%s"/>' % (t, hexs(c)) for t, c in NEON_BOARD_STOPS)
    defs2 = ('<defs><linearGradient id="nbg" x1="0" y1="0" x2="0" y2="1">%s</linearGradient>'
             '<clipPath id="nclip"><rect width="%g" height="%g" rx="%g"/></clipPath></defs>'
             % (stops, BOARD_W, BOARD_H, BOARD_R))
    inner = ('<g clip-path="url(#nclip)"><rect width="%g" height="%g" fill="url(#nbg)"/>%s</g>'
             % (BOARD_W, BOARD_H, body))
    return svg_doc(BOARD_W, BOARD_H, inner, defs2 + defs)


# ---- 霓虹 VFX 小图（可选 8 张：4 粒子 32×32 + 4 彩带 30×18；合计 ≤8KB）
NEON_CONFETTI_COLORS = [(61, 245, 255), (255, 79, 216), (255, 232, 59), (165, 107, 255)]


def neon_particle_ops(kind):
    ops = []
    cx = cy = 16.0
    if kind == "bolt":
        ops.append(o_blur(cx, cy, 12.5, 12.5, (255, 232, 59, 100), 4))
        raw = [(3.5, -12.0), (-7.5, 1.5), (-1.5, 1.5), (-4.5, 12.0), (7.5, -2.0), (1.2, -2.0), (6.8, -12.0)]
        ops.append(o_poly([(cx + x, cy + y) for x, y in raw], (255, 232, 59, 255), (150, 90, 10, 255), 1.5))
        ops.append(o_poly([(cx + x * 0.5 - 0.8, cy + y * 0.5 - 0.8) for x, y in raw], (255, 252, 210, 220)))
    elif kind == "pixel":
        ops.append(o_blur(cx, cy, 12.0, 12.0, (61, 245, 255, 100), 4))
        ops.append(o_rect(cx - 5.4, cy - 5.4, 10.8, 10.8, 1.2, (61, 245, 255, 255), (10, 60, 90, 255), 1.4))
        ops.append(o_rect(cx - 2.6, cy - 2.6, 5.2, 5.2, 0.6, (232, 254, 255, 250)))
        ops.append(o_rect(cx + 6.2, cy - 8.2, 4.6, 4.6, 0.6, (255, 79, 216, 245), (96, 18, 82, 255), 1.0))
        ops.append(o_rect(cx - 10.6, cy + 5.4, 4.0, 4.0, 0.5, (255, 232, 59, 240), (110, 86, 8, 255), 1.0))
    elif kind == "ring":
        ops.append(o_blur(cx, cy, 12.5, 12.5, (61, 245, 255, 95), 4))
        ops.append(o_ring(cx, cy, 9.4, (22, 70, 120, 255), 4.2))
        ops.append(o_ring(cx, cy, 9.4, (61, 245, 255, 255), 2.8))
        ops.append(o_ring(cx, cy, 5.4, (255, 79, 216, 230), 1.4))
        ops.append(o_spoly(arc_pts(cx, cy, 9.4, 9.4, 200, 260, n=8), (255, 255, 255, 235), 1.6))
    elif kind == "spark":
        ops.append(o_blur(cx, cy, 11.5, 11.5, (255, 79, 216, 100), 4))
        ops.append(o_poly(star_4pt_pts(cx, cy, 12.8, 0.22), (255, 79, 216, 255)))
        ops.append(o_poly(star_4pt_pts(cx, cy, 8.2, 0.24), (61, 245, 255, 255)))
        ops.append(o_poly(star_4pt_pts(cx, cy, 4.2, 0.26), (255, 255, 255, 255)))
        ops.append(o_circle(cx, cy, 1.8, (255, 255, 255, 255)))
    return ops


def neon_confetti_ops(color):
    return [
        o_rect(0, 0, 30, 18, 4, col((28, 14, 52), 235)),
        o_rect(1.4, 1.4, 27.2, 15.2, 3, col(color)),
        o_rect(3.0, 3.2, 24.0, 6.0, 2.4, (255, 255, 255, 85)),
        o_circle(23.0, 12.2, 1.6, (255, 255, 255, 200)),
        o_rect(5.0, 11.4, 8.0, 2.2, 1.0, col(mix_col(color, (255, 255, 255), 0.45), 150)),
    ]


def write_neon_skin_json(root):
    pats = []
    for name, kind, bright, light, deep in NEON_PATTERNS:
        motif = NEON_MOTIFS[name]
        pats.append({
            "id": name, "shape": kind,
            "motif": motif, "motifName": NEON_MOTIF_NAMES[motif], "motifNameEn": NEON_MOTIF_NAMES_EN[motif],
            "motifDesc": NEON_MOTIF_DESCS[motif],
            "colors": {
                "bright": hexs(bright), "highlight": hexs(light),
                "stroke": hexs(deep), "dark": hexs(neon_dim_color(bright)),
            },
            "files": {"bright": "pieces/tile_%s.png" % name, "dark": "pieces/tile_%s_dark.png" % name},
        })
    data = {
        "id": NEON_ID,
        "name": "霓虹",
        "nameEn": "Neon",
        "version": 1,
        "tileMotifVersion": 1,
        "motifSet": "neon-v1",
        "type": "theme",
        "basePath": "assets/skins/neon/",
        "style": "霓虹高饱和发光/赛博（暗夜紫蓝牌面 + 品红/青双霓虹边 + 全息/像素/电路霓虹徽记；暗牌=暗夜紫沉色）",
        "unlock": {"themeId": "neon", "condition": "单局达成五连消（a_combo5，常驻保底）",
                   "conditionDetail": "现有成就 a_combo5（单局五连消）确定性解锁；后续活动/限时变体储备须 owner 审核 + 法务复核 + 平台规则核查；以产品/owner 最终为准"},
        "logicalSize": {"tile": [TILE_W, TILE_H], "boardBg": [BOARD_W, BOARD_H]},
        "patternOrder": [p[0] for p in NEON_PATTERNS],
        "patterns": pats,
        "boardBg": {"file": "backgrounds/board_bg.png", "logicalSize": [BOARD_W, BOARD_H],
                    "rounded": BOARD_R, "opaqueOutside": False},
        "vfx": NEON_VFX,
        "notes": ("文件命名与默认/星夜/晨曦/深海一致（tile_<pattern>{,_dark}.png / board_bg.png / fx 同名小图）；"
                  "PNG 为 @2x（逻辑尺寸×2），按 assets.js 现有 drawImage 逻辑尺寸绘制；默认/星夜/晨曦/深海资产与键不变。"
                  "8 徽记：circle 红→全息行星 holo / triangle 橙→闪电 bolt / square 黄→芯片 chip / "
                  "star 绿→像素星 pixelstar / heart 粉→机器人 robot / diamond 紫→能量水晶 crystal / "
                  "hexagon 蓝→信号塔 tower / cross 青→霓虹月 moon（图案 id 与默认色相一一映射）。"),
    }
    with open(os.path.join(root, "skin.json"), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("  skins/neon/skin.json")


def build_neon_theme():
    """生成「霓虹」主题皮肤到 assets/skins/neon/（PNG@2x + SVG 母版 + skin.json）。"""
    root = os.path.join(ASSETS_DIR, "skins", NEON_ID)
    for sub in ("pieces", "backgrounds", "fx"):
        os.makedirs(os.path.join(root, sub), exist_ok=True)
    for name, kind, bright, light, deep in NEON_PATTERNS:
        for dark in (False, True):
            ops = neon_tile_ops(kind, bright, light, deep, dark)
            png = finish(render_ops(ops, TILE_W, TILE_H), TILE_W, TILE_H)
            fn = "tile_%s%s" % (name, "_dark" if dark else "")
            save_theme_png(png, os.path.join(root, "pieces", fn + ".png"),
                           colors=64 if dark else 128,
                           dither_step=8 if dark else 12)
            with open(os.path.join(root, "pieces", fn + ".svg"), "w", encoding="utf-8") as f:
                f.write(ops_svg(ops, TILE_W, TILE_H))
            print("  skins/neon/pieces/%s (.png/.svg)" % fn)
    bpng = neon_board_png()
    save_theme_png(bpng, os.path.join(root, "backgrounds", "board_bg.png"),
                   colors=72, dither_step=10, dither_cell=1)
    with open(os.path.join(root, "backgrounds", "board_bg.svg"), "w", encoding="utf-8") as f:
        f.write(neon_board_svg())
    print("  skins/neon/backgrounds/board_bg (.png/.svg)")
    for kind in ("bolt", "pixel", "ring", "spark"):
        ops = neon_particle_ops(kind)
        png = finish(render_ops(ops, 32, 32), 32, 32)
        save_theme_png(png, os.path.join(root, "fx", "particle_%s.png" % kind),
                       colors=32, dither_step=6)
        with open(os.path.join(root, "fx", "particle_%s.svg" % kind), "w", encoding="utf-8") as f:
            f.write(ops_svg(ops, 32, 32))
        print("  skins/neon/fx/particle_%s (.png/.svg)" % kind)
    for i, c in enumerate(NEON_CONFETTI_COLORS, 1):
        ops = neon_confetti_ops(c)
        png = finish(render_ops(ops, 30, 18), 30, 18)
        save_theme_png(png, os.path.join(root, "fx", "confetti_%d.png" % i),
                       colors=32, dither_step=0)
        with open(os.path.join(root, "fx", "confetti_%d.svg" % i), "w", encoding="utf-8") as f:
            f.write(ops_svg(ops, 30, 18))
        print("  skins/neon/fx/confetti_%d (.png/.svg)" % i)
    write_neon_skin_json(root)


# ---------------------------------------------------------------- 总览图
def load_font(sz):
    for path in ("/System/Library/Fonts/PingFang.ttc", "/System/Library/Fonts/STHeiti Light.ttc"):
        try:
            return ImageFont.truetype(path, sz, index=0)
        except Exception:
            continue
    return ImageFont.load_default()


def preview_all(items_tiles, items_dark, extras):
    W, H = 1360, 2900
    img = Image.new("RGBA", (W, H), rgba(C_BG_CREAM, 255))
    d = ImageDraw.Draw(img)
    font = load_font(26)
    font_s = load_font(20)

    def label(x, y, text, f=None):
        d.text((x, y), text, fill=rgba(C_TEXT, 230), font=f or font)

    def fit(im, max_w=None, max_h=None):
        sc = 1.0
        if max_w and im.width > max_w:
            sc = min(sc, max_w / im.width)
        if max_h and im.height > max_h:
            sc = min(sc, max_h / im.height)
        if sc < 1:
            return im.resize((max(1, int(im.width * sc)), max(1, int(im.height * sc))), Image.LANCZOS)
        return im

    y = 30
    label(40, y, "《消消星球》视觉资产总览（程序化生成 preview_all.png）")
    y += 56
    label(40, y, "牌面 · 明牌（8 种图案，72×96 逻辑 / @2x）")
    y += 38
    x = 40
    for name, kind, color in PATTERNS:
        img.alpha_composite(items_tiles[name], (x, y))
        x += TILE_W * 2 + 18
    y += TILE_H * 2 + 40
    label(40, y, "牌面 · 暗牌（35% 蒙层）")
    y += 38
    x = 40
    for name, kind, color in PATTERNS:
        img.alpha_composite(items_dark[name], (x, y))
        x += TILE_W * 2 + 18
    y += TILE_H * 2 + 40
    label(40, y, "槽位栏（普通 / 红色警示 / 失败灰化，592×120 逻辑）")
    y += 38
    slot_w = (1280 - 32) // 3
    x = 40
    for key in ("slot", "slot_danger", "slot_gray"):
        im = fit(extras[key], max_w=slot_w)
        img.alpha_composite(im, (x, y))
        x += im.width + 16
    y += fit(extras["slot"], max_w=slot_w).height + 40
    label(40, y, "星星（亮 / 灭）+ 按钮（主 / 次 / 禁用）")
    y += 38
    x = 40
    for key in ("star_full", "star_empty"):
        im = extras[key].resize((120, 120), Image.LANCZOS)
        img.alpha_composite(im, (x, y + 10))
        x += 120 + 14
    x += 16
    for k in ("primary", "secondary", "disabled"):
        im = extras["btns"][k]
        im = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
        img.alpha_composite(im, (x, y + (140 - im.height) // 2))
        x += im.width + 22
    y += 140 + 34
    label(40, y, "v1 图标（移出 / 撤回 / 洗牌 / 返回 / 音效开 / 音效关，96×96 逻辑）")
    y += 38
    x = 40
    for k in ("icon_remove", "icon_undo", "icon_shuffle", "icon_back",
              "icon_sound_on", "icon_sound_off"):
        im = extras["icons"][k].resize((134, 134), Image.LANCZOS)
        img.alpha_composite(im, (x, y))
        x += 134 + 24
    y += 134 + 36
    label(40, y, "特效元素（彩带 / 粒子 / 光晕 / 闪光）")
    y += 38
    x = 40
    for k in ("confetti_1", "confetti_2", "confetti_3", "confetti_4",
              "particle_circle", "particle_square", "particle_triangle",
              "particle_star", "glow", "flash"):
        im = fit(extras["fx"][k], max_w=120, max_h=120)
        img.alpha_composite(im, (x, y + (120 - im.height) // 2))
        x += im.width + 22
    y += 120 + 30
    label(40, y, "牌堆区背景（710×880）/ 开始界面背景（750×1334）")
    y += 38
    x = 40
    for key in ("board", "start"):
        im = fit(extras[key], max_h=300)
        img.alpha_composite(im, (x, y))
        x += im.width + 30
    y += 300 + 44
    label(40, y, "v1.1 新增（R-101 每日挑战 / R-102 成就徽章 / R-104 分享卡底板）")
    y += 48
    label(40, y, "每日挑战入口图标 icon_daily（左） / 成就入口图标 icon_trophy（中，96×96） / 分享卡底板 share_bg（右，750×1000）")
    y += 38
    img.alpha_composite(extras["daily_icon"], (40, y))
    img.alpha_composite(extras["trophy_icon"], (40 + 192 + 30, y))
    im = fit(extras["share_bg"], max_h=340)
    img.alpha_composite(im, (40 + 192 * 2 + 140, y))
    d = ImageDraw.Draw(img)
    y += 340 + 34
    label(40, y, "7 枚成就徽章 · 解锁态（96×96 逻辑 / @2x）", font)
    y += 34
    label(40, y, "顺序同成就清单：初次启程 / 星球通关者 / 零道具三星 / 全三星收藏家 / 绝处逢生 / 五连消 / 打卡三天",
          font_s)
    y += 32
    x = 40
    for aid, _name in ACHIEVEMENTS:
        im = extras["badges"][aid].resize((144, 144), Image.LANCZOS)
        img.alpha_composite(im, (x, y))
        x += 144 + 16
    y += 144 + 30
    label(40, y, "7 枚成就徽章 · 锁定态（灰度 60%，badge_<id>_locked）")
    y += 38
    x = 40
    for aid, _name in ACHIEVEMENTS:
        im = lock_state_img(extras["badges"][aid]).resize((144, 144), Image.LANCZOS)
        img.alpha_composite(im, (x, y))
        x += 144 + 16
    y += 144 + 40
    return img.crop((0, 0, W, min(H, y + 20)))


# ---------------------------------------------------------------- 主流程
def main():
    global sub_dir
    for sub in ("pieces", "icons", "backgrounds", "ui", "fx", "achievements"):
        os.makedirs(os.path.join(ASSETS_DIR, sub), exist_ok=True)

    print("生成牌面（pieces/）…")
    tiles, darks = {}, {}
    for name, kind, color in PATTERNS:
        sub_dir = "pieces"
        tiles[name] = tile_png(kind, color, False)
        darks[name] = tile_png(kind, color, True)
        save("tile_%s" % name, tiles[name], tile_svg(kind, color, False))
        save("tile_%s_dark" % name, darks[name], tile_svg(kind, color, True))

    print("生成背景（backgrounds/）…")
    sub_dir = "backgrounds"
    board, start = board_png(), start_png()
    save("board_bg", board, board_svg())
    save("start_bg", start, start_svg())

    print("生成槽位栏 / 按钮 / 星星（ui/）…")
    sub_dir = "ui"
    slot, slot_danger = slot_bar_png(), slot_bar_png(danger=True)
    slot_gray = slot_bar_png(gray=True)
    save("slot_bar", slot, slot_bar_svg(False))
    save("slot_bar_danger", slot_danger, slot_bar_svg(True))
    slot_gray.save(os.path.join(ASSETS_DIR, "ui", "slot_bar_gray.png"))
    print("  ui/slot_bar_gray (.png)")
    btn_sizes = {"primary": (260, 92), "secondary": (220, 84), "disabled": (220, 84)}
    btns = {k: candy_btn_png(*sz, k) for k, sz in btn_sizes.items()}
    for k, im in btns.items():
        save("btn_%s" % k, im, candy_btn_svg(*btn_sizes[k], k))
    star_full, star_empty = star_png(True), star_png(False)
    save("star_full", star_full, star_svg(True))
    save("star_empty", star_empty, star_svg(False))

    print("生成图标（icons/）…")
    sub_dir = "icons"
    icon_makers = {
        "icon_remove": (icon_remove_png, icon_remove_svg),
        "icon_undo": (icon_undo_png, icon_undo_svg),
        "icon_shuffle": (icon_shuffle_png, icon_shuffle_svg),
        "icon_back": (icon_back_png, icon_back_svg),
        "icon_sound_on": (lambda: icon_sound_png(True), lambda: icon_sound_svg(True)),
        "icon_sound_off": (lambda: icon_sound_png(False), lambda: icon_sound_svg(False)),
    }
    icon_imgs = {}
    for name, (fp, fs) in icon_makers.items():
        icon_imgs[name] = fp()
        save(name, icon_imgs[name], fs())

    print("生成特效元素（fx/）…")
    sub_dir = "fx"
    fx_imgs = {}
    confetti_cols = [(255, 107, 107), (255, 217, 61), (77, 150, 255), (107, 203, 119)]
    for i, c in enumerate(confetti_cols, 1):
        fx_imgs["confetti_%d" % i] = confetti_png(30, 18, c)
        save("confetti_%d" % i, fx_imgs["confetti_%d" % i], confetti_svg(30, 18, c))
    parts = [("particle_circle", "circle", (255, 107, 107)),
             ("particle_square", "square", (255, 217, 61)),
             ("particle_triangle", "triangle", (107, 203, 119)),
             ("particle_star", "star", (255, 159, 67))]
    for name, kind, c in parts:
        fx_imgs[name] = particle_png(kind, c)
        save(name, fx_imgs[name], particle_svg(kind, c))
    fx_imgs["glow"] = radial_png(160, 190)
    save("glow", fx_imgs["glow"], radial_svg(160, 190))
    fx_imgs["flash"] = radial_png(220, 255)
    save("flash", fx_imgs["flash"], radial_svg(220, 255))

    print("生成 v1.1 新增资产（每日挑战图标 / 成就入口图标 / 成就徽章 / 分享卡底板）…")
    sub_dir = "icons"
    daily_icon = finish(render_ops(daily_icon_ops(), ICON_W, ICON_H), ICON_W, ICON_H)
    save("icon_daily", daily_icon, ops_svg(daily_icon_ops(), ICON_W, ICON_H))
    icon_imgs["icon_daily"] = daily_icon
    trophy_icon = finish(render_ops(trophy_icon_ops(), ICON_W, ICON_H), ICON_W, ICON_H)
    save("icon_trophy", trophy_icon, ops_svg(trophy_icon_ops(), ICON_W, ICON_H))
    icon_imgs["icon_trophy"] = trophy_icon
    sub_dir = "achievements"
    badges = {}
    for aid, _name in ACHIEVEMENTS:
        badges[aid] = save_ops("badge_%s" % aid, badge_ops(aid), BADGE_W, BADGE_H, locked=True)
    sub_dir = "backgrounds"
    share_bg = share_bg_png()
    save("share_bg", share_bg, share_bg_svg())

    print("生成「星夜」主题皮肤（视觉奖励 MVP，assets/skins/starry/）…")
    build_starry_theme()

    print("生成第二套主题「晨曦」皮肤（assets/skins/dawn/）…")
    build_dawn_theme()

    print("生成第三套主题「深海」皮肤（assets/skins/abyss/）…")
    build_abyss_theme()

    print("生成第四套主题「霓虹」皮肤（assets/skins/neon/）…")
    build_neon_theme()

    print("生成总览图（preview_all.png）…")
    extras = {
        "slot": slot, "slot_danger": slot_danger, "slot_gray": slot_gray,
        "star_full": star_full, "star_empty": star_empty,
        "btns": btns, "icons": icon_imgs, "fx": fx_imgs,
        "board": board, "start": start,
        "daily_icon": daily_icon, "trophy_icon": trophy_icon,
        "badges": badges, "share_bg": share_bg,
    }
    preview_all(tiles, darks, extras).save(os.path.join(ASSETS_DIR, "preview_all.png"))
    print("完成：assets/preview_all.png")


if __name__ == "__main__":
    main()
