#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《消消星球》v1 视觉资产生成脚本
================================
全部资产程序化自绘（几何图形 + 参数化配色），无第三方素材、无版权风险。

运行：python3 assets/gen/generate_assets.py
输出：assets/pieces|icons|backgrounds|ui|fx/ 下的 SVG（矢量母版）+ PNG @2x（Canvas 直接用），
      以及 assets/preview_all.png 总览图。

约定（与 docs/design.md 对齐）：
- 逻辑分辨率 750×1334，竖屏；牌 72×96 逻辑像素，圆角 10。
- 暗牌 = 明牌 + 35% 黑色蒙层（design.md 2.3）。
- PNG 一律 @2x（逻辑尺寸 ×2），SVG 为同尺寸矢量母版。
- 修改参数后重跑本脚本即可重新生成全部资产（随机种子固定，可复现）。
"""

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


# ---------------------------------------------------------------- 总览图
def load_font(sz):
    for path in ("/System/Library/Fonts/PingFang.ttc", "/System/Library/Fonts/STHeiti Light.ttc"):
        try:
            return ImageFont.truetype(path, sz, index=0)
        except Exception:
            continue
    return ImageFont.load_default()


def preview_all(items_tiles, items_dark, extras):
    W, H = 1280, 1480
    img = Image.new("RGBA", (W, H), rgba(C_BG_CREAM, 255))
    d = ImageDraw.Draw(img)
    font = load_font(26)

    def label(x, y, text):
        d.text((x, y), text, fill=rgba(C_TEXT, 230), font=font)

    y = 30
    label(40, y, "《消消星球》v1 视觉资产总览（程序化生成 preview_all.png）")
    y += 60
    label(40, y, "牌面 · 明牌（8 种图案）")
    y += 40
    x = 40
    for name, kind, color in PATTERNS:
        img.alpha_composite(items_tiles[name], (x, y))
        x += TILE_W * 2 + 24
    y += TILE_H * 2 + 46
    label(40, y, "牌面 · 暗牌（35% 蒙层）")
    y += 40
    x = 40
    for name, kind, color in PATTERNS:
        img.alpha_composite(items_dark[name], (x, y))
        x += TILE_W * 2 + 24
    y += TILE_H * 2 + 46
    label(40, y, "槽位栏（普通 / 红色警示）+ 星星（亮 / 灭）")
    y += 40
    img.alpha_composite(extras["slot"], (40, y))
    img.alpha_composite(extras["slot_danger"], (40 + SLOT_BAR_W * 2 + 40, y))
    img.alpha_composite(extras["star_full"], (40 + (SLOT_BAR_W * 2 + 40) * 2, y + 20))
    img.alpha_composite(extras["star_empty"], (40 + (SLOT_BAR_W * 2 + 40) * 2 + 160, y + 20))
    y += SLOT_BAR_H * 2 + 46
    label(40, y, "按钮（主 / 次 / 禁用）")
    y += 40
    x = 40
    for k in ("primary", "secondary", "disabled"):
        img.alpha_composite(extras["btns"][k], (x, y))
        x += extras["btns"][k].width + 30
    y += 230
    label(40, y, "道具与功能图标（移出 / 撤回 / 洗牌 / 返回 / 音效开 / 音效关）")
    y += 40
    x = 40
    for k in ("icon_remove", "icon_undo", "icon_shuffle", "icon_back",
              "icon_sound_on", "icon_sound_off"):
        img.alpha_composite(extras["icons"][k], (x, y))
        x += ICON_W * 2 + 26
    y += ICON_H * 2 + 46
    label(40, y, "特效元素（彩带 / 粒子 / 光晕 / 闪光）")
    y += 40
    x = 40
    for k in ("confetti_1", "confetti_2", "confetti_3", "confetti_4",
              "particle_circle", "particle_square", "particle_triangle",
              "particle_star", "glow", "flash"):
        im = extras["fx"][k]
        sc = min(1.0, 160 / max(im.width, im.height))
        if sc < 1:
            im = im.resize((int(im.width * sc), int(im.height * sc)), Image.LANCZOS)
        img.alpha_composite(im, (x, y + (160 - im.height) // 2))
        x += im.width + 24
    y += 200
    label(40, y, "牌堆区背景 / 开始界面背景")
    y += 40
    bh = 320
    x = 40
    for key in ("board", "start"):
        im = extras[key]
        sc = bh / im.height
        im2 = im.resize((max(1, int(im.width * sc)), bh), Image.LANCZOS)
        img.alpha_composite(im2, (x, y))
        x += im2.width + 40
    return img


# ---------------------------------------------------------------- 主流程
def main():
    global sub_dir
    for sub in ("pieces", "icons", "backgrounds", "ui", "fx"):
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
    save("slot_bar", slot, slot_bar_svg(False))
    save("slot_bar_danger", slot_danger, slot_bar_svg(True))
    slot_bar_png(gray=True).save(os.path.join(ASSETS_DIR, "ui", "slot_bar_gray.png"))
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

    print("生成总览图（preview_all.png）…")
    extras = {
        "slot": slot, "slot_danger": slot_danger,
        "star_full": star_full, "star_empty": star_empty,
        "btns": btns, "icons": icon_imgs, "fx": fx_imgs,
        "board": board, "start": start,
    }
    preview_all(tiles, darks, extras).save(os.path.join(ASSETS_DIR, "preview_all.png"))
    print("完成：assets/preview_all.png")


if __name__ == "__main__":
    main()
