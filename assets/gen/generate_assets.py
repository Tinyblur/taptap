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
#   ("blur", cx, cy, rx, ry, color, blur)   # 高斯模糊椭圆（柔和投影）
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


def star_pts(cx, cy, size, inner=0.5):
    return [(cx + x * size, cy + y * size) for x, y in star5(inner)]


def shape_pts_abs(kind, cx, cy, size):
    return [(cx + x * size, cy + y * size) for x, y in SHAPES[kind]]


def _abs_col(c):
    if c is None:
        return None
    return tuple(c[:3]) + ((c[3],) if len(c) > 3 else (255,))


def render_ops(ops, w, h):
    """把操作列表渲染为 SS 倍分辨率的 PIL RGBA 图（每个操作独立图层合成，半透明混合正确）。"""
    img = new_img(w, h)
    for op in ops:
        kind = op[0]
        layer = new_img(w, h)
        d = ImageDraw.Draw(layer)
        if kind == "blur":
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
    need_blur = False
    for op in ops:
        kind = op[0]
        if kind == "blur":
            _, cx, cy, rx, ry, c, bl = op
            need_blur = True
            els.append('<ellipse cx="%g" cy="%g" rx="%g" ry="%g" fill="%s" filter="url(#opblur)"/>'
                       % (cx, cy, rx, ry, _svg_col(c)))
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
    defs = ""
    if need_blur:
        defs = ('<defs><filter id="opblur" x="-60%" y="-60%" width="220%" height="220%">'
                '<feGaussianBlur stdDeviation="2.5"/></filter></defs>')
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
