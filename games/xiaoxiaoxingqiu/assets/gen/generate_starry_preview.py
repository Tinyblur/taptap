#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《消消星球》视觉奖励 MVP「星夜」主题 — 对比预览海报生成脚本
================================================================
输出：assets/preview/preview_visual_rewards.png（默认 vs 「星夜」同屏对比海报）
输入：
  - assets/skins/starry/ 下主题资产（由 generate_assets.py 生成）
  - 默认 v1/v1.1 资产（assets/pieces、assets/ui、assets/fx 等，不改动）
  - assets/preview/shot_default.jpg / shot_starry.jpg：真实游戏同状态截图
    （由 assets/gen/capture_starry_shots.js 用无头 Chrome 截取：第 8 关同局、先默认后切星夜资产；
     若截图不存在则跳过并只输出牌面/VFX 对照，不阻断）
运行：python3 assets/gen/generate_starry_preview.py
依赖：Pillow；字体用系统 Hiragino Sans GB（缺失自动回退 STHeiti）；随机种子固定，可复现。
"""
import math
import os
import random
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import generate_assets as G  # noqa: E402  复用 PATTERNS / STARRY_PATTERNS / 颜色工具

S = 2  # 内部 2x 绘制，最后 LANCZOS 降到 1x（文本与圆角平滑）

# 颜色
C_GOLD = (255, 224, 138)
C_GOLD_HI = (255, 240, 196)
C_CYAN = (154, 232, 255)
C_LILAC = (201, 168, 255)
C_PINK = (255, 168, 221)
C_CREAM = (255, 246, 233)
C_TEXT_DARK = (93, 64, 55)
C_NAVY_STROKE = (30, 34, 88)
C_SUB = (184, 194, 242)
C_SUB2 = (154, 166, 220)

PATTERN_NAMES = ["圆", "三角", "方块", "星", "心", "菱形", "六边", "十字"]

FONT_CANDIDATES = [
    ("/System/Library/Fonts/Hiragino Sans GB.ttc", 0, 2),
    ("/System/Library/Fonts/STHeiti Light.ttc", 1, 1),
    ("/System/Library/Fonts/STHeiti Medium.ttc", 1, 1),
]
_font_cache = {}


def _load_font(px, bold):
    key = (px, bold)
    if key in _font_cache:
        return _font_cache[key]
    for path, idx_reg, idx_bold in FONT_CANDIDATES:
        if not os.path.exists(path):
            continue
        try:
            f = ImageFont.truetype(path, px, index=(idx_bold if bold else idx_reg))
            _font_cache[key] = f
            return f
        except Exception:
            continue
    f = ImageFont.load_default()
    _font_cache[key] = f
    return f


def P(v):
    return int(round(v * S))


def col(rgb, a=255):
    return (rgb[0], rgb[1], rgb[2], a)


def hexs(rgb):
    return "#%02X%02X%02X" % (rgb[0], rgb[1], rgb[2])


class Poster:
    """海报画布：内部 RGBA，所有半透明绘制都先画在独立图层再 alpha 合成（避免 PIL 像素替换）。

    注意：PIL 的 ImageDraw 直接画半透明色会替换像素而不是混合（会打出半透明「洞」）；
    因此 rr/circle/line/text/star4 统一走 _prim（独立图层合成），图片类走 alpha_composite/paste(mask)。
    """

    def __init__(self, w, h):
        self.W, self.H = w, h
        self.img = Image.new("RGBA", (w * S, h * S), (10, 13, 40, 255))
        self.d = ImageDraw.Draw(self.img)

    def blend(self, fn):
        layer = Image.new("RGBA", self.img.size, (0, 0, 0, 0))
        fn(ImageDraw.Draw(layer), layer)
        self.img = Image.alpha_composite(self.img, layer)
        self.d = ImageDraw.Draw(self.img)

    def _prim(self, fn):
        layer = Image.new("RGBA", self.img.size, (0, 0, 0, 0))
        fn(ImageDraw.Draw(layer))
        self.img = Image.alpha_composite(self.img, layer)
        self.d = ImageDraw.Draw(self.img)

    def rr(self, x, y, w, h, r, fill=None, outline=None, width=1):
        def fn(d):
            d.rounded_rectangle([P(x), P(y), P(x + w) - 1, P(y + h) - 1], radius=P(r),
                                fill=fill, outline=outline, width=P(width) if outline else 0)
        self._prim(fn)

    def circle(self, cx, cy, r, fill=None, outline=None, width=1):
        def fn(d):
            d.ellipse([P(cx - r), P(cy - r), P(cx + r), P(cy + r)], fill=fill,
                      outline=outline, width=P(width) if outline else 0)
        self._prim(fn)

    def line(self, x0, y0, x1, y1, fill, width=1):
        self._prim(lambda d: d.line([P(x0), P(y0), P(x1), P(y1)], fill=fill, width=P(width)))

    def text(self, x, y, s, size, fill, bold=False, anchor="la", stroke=0, stroke_fill=None):
        f = _load_font(P(size), bold)

        def fn(d):
            d.text((P(x), P(y)), s, font=f, fill=fill, anchor=anchor,
                   stroke_width=P(stroke) if stroke else 0, stroke_fill=stroke_fill)
        self._prim(fn)
        return f.getlength(s) / S

    def text_w(self, s, size, bold=False):
        return _load_font(P(size), bold).getlength(s) / S

    def paste(self, im, x, y, w=None, h=None, alpha=255):
        im = im.convert("RGBA")
        if w is not None and h is not None:
            im = im.resize((P(w), P(h)), Image.LANCZOS)
        if alpha < 255:
            im.putalpha(im.getchannel("A").point(lambda a: a * alpha // 255))
        self.img.alpha_composite(im, (P(x), P(y)))
        self.d = ImageDraw.Draw(self.img)

    def paste_center(self, im, cx, cy, w, h, rot=0, alpha=255):
        im = im.convert("RGBA").resize((P(w), P(h)), Image.LANCZOS)
        if rot:
            im = im.rotate(rot, expand=True, resample=Image.BICUBIC)
        if alpha < 255:
            im.putalpha(im.getchannel("A").point(lambda a: a * alpha // 255))
        self.img.alpha_composite(im, (P(cx) - im.width // 2, P(cy) - im.height // 2))
        self.d = ImageDraw.Draw(self.img)

    def paste_rounded(self, im, x, y, w, h, r, outline=None, ow=2):
        im = im.convert("RGBA").resize((P(w), P(h)), Image.LANCZOS)
        mask = Image.new("L", (P(w), P(h)), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, P(w) - 1, P(h) - 1], radius=P(r), fill=255)
        self.img.paste(im, (P(x), P(y)), mask)
        self.d = ImageDraw.Draw(self.img)
        if outline:
            self.rr(x, y, w, h, r, None, outline, ow)

    def star4(self, cx, cy, size, fill, inner=0.22):
        pts = []
        for i in range(8):
            rr_ = size if i % 2 == 0 else size * inner
            a = math.radians(-90 + i * 45)
            pts.append((P(cx + rr_ * math.cos(a)), P(cy + rr_ * math.sin(a))))
        self._prim(lambda d: d.polygon(pts, fill=fill))


def asset(*parts):
    return os.path.join(ASSETS, *parts)


def A(*parts):
    return Image.open(asset(*parts))


# ---------------------------------------------------------------- 背景
def draw_background(p):
    d = p.d
    top, mid, bot = (9, 12, 36), (16, 20, 60), (26, 19, 58)
    H = p.img.height
    for row in range(H):
        t = row / (H - 1)
        if t < 0.55:
            k = t / 0.55
            c = tuple(int(top[i] + (mid[i] - top[i]) * k) for i in range(3))
        else:
            k = (t - 0.55) / 0.45
            c = tuple(int(mid[i] + (bot[i] - mid[i]) * k) for i in range(3))
        d.line([(0, row), (p.img.width, row)], fill=c + (255,))

    # 两团柔光（左上紫、右下蓝）
    def glows(dl, _layer):
        for cx, cy, r, rgb, a in [(260, 140, 420, (110, 82, 226), 46), (1380, 700, 460, (52, 120, 220), 30),
                                  (1420, 1500, 380, (120, 80, 210), 26)]:
            steps = 44
            for i in range(steps, 0, -1):
                tt = i / steps
                aa = int(a * (1 - tt) ** 2)
                if aa <= 0:
                    continue
                rr_ = r * tt
                dl.ellipse([P(cx - rr_), P(cy - rr_), P(cx + rr_), P(cy + rr_)], fill=col(rgb, aa))
    p.blend(glows)

    # 星点
    rng = random.Random(20261220)
    star_cols = [(255, 255, 255), (255, 233, 168), (191, 228, 255), (230, 214, 255)]

    def stars(dl, _layer):
        for _ in range(170):
            x = rng.uniform(0, p.W)
            y = rng.uniform(0, p.H)
            r = rng.uniform(0.6, 1.6) if rng.random() < 0.9 else rng.uniform(1.8, 2.4)
            c = star_cols[rng.randrange(len(star_cols))]
            a = int(rng.uniform(26, 120))
            dl.ellipse([P(x - r), P(y - r), P(x + r), P(y + r)], fill=col(c, a))
        for sx, sy, ss in [(64, 420, 6), (1574, 182, 5), (30, 1000, 5), (1578, 1034, 5),
                           (70, 1460, 5), (760, 1425, 4), (1560, 1400, 5), (900, 30, 4)]:
            pts = []
            for i in range(8):
                rr_ = ss if i % 2 == 0 else ss * 0.22
                a2 = math.radians(-90 + i * 45)
                pts.append((P(sx + rr_ * math.cos(a2)), P(sy + rr_ * math.sin(a2))))
            dl.polygon(pts, fill=(255, 240, 196, 190))
    p.blend(stars)


# ---------------------------------------------------------------- 手机对局对比
def draw_phone(p, x, y, shot_path, caption, highlight=False):
    w, h = 450, 800
    # 外框阴影 + 描边
    p.rr(x - 8, y - 8, w + 16, h + 16, 42, fill=(8, 10, 28, 255),
         outline=(255, 224, 138, 160) if highlight else (130, 145, 235, 120), width=2)
    if highlight:
        # 星夜侧外发光（两层描边）
        p.rr(x - 13, y - 13, w + 26, h + 26, 47, None, (255, 224, 138, 40), 6)
        p.rr(x - 10, y - 10, w + 20, h + 20, 44, None, (255, 224, 138, 110), 2)
    if os.path.exists(shot_path):
        p.paste_rounded(Image.open(shot_path), x, y, w, h, 32)
    else:
        p.rr(x, y, w, h, 32, fill=(255, 246, 233, 255))
        p.text(x + w / 2, y + h / 2, "（缺少实机截图）", 20, (93, 64, 55), anchor="mm")
    # 底部说明
    p.text(x + w / 2, y + h + 26, caption, 18, C_SUB if not highlight else C_GOLD, anchor="ma")


def draw_side_label(p, x, y, name, sub, gold=False):
    p.rr(x, y, p.text_w(name, 26, True) + 36, 46, 23, fill=col(C_GOLD, 36) if gold else (255, 255, 255, 26),
         outline=col(C_GOLD, 200) if gold else (150, 165, 255, 140), width=2)
    p.text(x + 18, y + 23, name, 26, C_GOLD if gold else (240, 244, 255), bold=True, anchor="lm")
    sx = x + p.text_w(name, 26, True) + 46
    p.text(sx, y + 23, sub, 19, C_SUB if not gold else (255, 236, 190), anchor="lm")


# ---------------------------------------------------------------- 右侧说明卡
def draw_info_card(p, x, y, w, h):
    p.rr(x, y, w, h, 28, fill=(255, 255, 255, 14), outline=(150, 165, 255, 70), width=2)
    cx = x + 28
    p.text(cx, y + 26, "为什么明显更好", 28, C_GOLD, bold=True, anchor="la")
    p.text(cx + p.text_w("为什么明显更好", 28, True) + 12, y + 36, "效果优先 · 不是堆元素", 16, C_SUB2, anchor="la")

    bullets = [
        ("星卡质感，不是简单换色",
         ["深空靛蓝渐变卡面 + 金色星边 + 玻璃倒角；",
          "星尘与四角星芒点缀，牌面像一张发光的星图卡。"]),
        ("8 种图案一眼可辨",
         ["形状沿用默认语义（圆/三角/方块/星/心/菱形/",
          "六边/十字）；宝石高光 + 深色描边 + 同色柔光晕。"]),
        ("明暗层级更强，防误触",
         ["明牌：金边 + 光晕 + 高亮图案；暗牌：去金边去光晕、",
          "降饱和沉入石板蓝。亮/暗/板底平均亮度 101 / 58 / 30。"]),
        ("星夜背景不抢戏",
         ["月牙、流星、星座、银河星尘带只落在边角；",
          "牌堆区保持干净，深空底衬托亮牌更好点。"]),
        ("VFX 统一整套爽感",
         ["金/青星芒 + 月牙粒子、双环冲击、暖金闪光、",
          "金描边连消字、星夜彩带；纯 Canvas 为主，零逻辑改动。"]),
    ]
    by = y + 82
    for title, lines in bullets:
        p.circle(cx + 6, by + 12, 4.5, fill=C_GOLD)
        p.text(cx + 20, by, title, 21, (255, 243, 208), bold=True, anchor="la")
        for i, ln in enumerate(lines):
            p.text(cx + 20, by + 30 + i * 23, ln, 16, C_SUB, anchor="la")
        by += 30 + len(lines) * 23 - 4 + 14

    # 分隔线
    p.line(cx, by + 2, x + w - 28, by + 2, (150, 165, 255, 60), 1)
    by += 20
    p.text(cx, by, "星夜 VFX 色板", 18, C_GOLD, bold=True, anchor="la")
    vfx_cols = [(255, 224, 138), (154, 232, 255), (201, 168, 255), (255, 168, 221), (255, 246, 216)]
    for i, c in enumerate(vfx_cols):
        ccx = cx + 14 + i * 44
        p.circle(ccx, by + 36, 13, fill=col(c, 255), outline=(20, 24, 70, 255), width=1)
    p.text(cx + 5 * 44 + 8, by + 36, "金 / 青 / 紫 / 粉 / 暖白", 16, C_SUB, anchor="lm")
    by += 66
    p.text(cx, by, "8 图案主色（沿用默认色相语义）", 18, C_GOLD, bold=True, anchor="la")
    for i, (name, kind, bright, light, deep) in enumerate(G.STARRY_PATTERNS):
        ccx = cx + 14 + i * 42
        p.circle(ccx, by + 34, 13, fill=col(bright, 255), outline=(20, 24, 70, 255), width=1)
    by += 58
    p.rr(cx, by, w - 56, 96, 14, fill=(255, 224, 138, 22), outline=(255, 224, 138, 110), width=1)
    p.text(cx + 14, by + 12, "新增运行期 PNG 约 129KB（牌面 63 + 背景 58 + VFX 8）", 15, C_GOLD_HI, anchor="la")
    p.text(cx + 14, by + 36, "≤ 150KB 预算 · 0 游戏逻辑改动 · 旧资产字节不变", 15, C_GOLD_HI, anchor="la")
    p.text(cx + 14, by + 60, "离线可复现 · 无版权素材 · 研发按 manifest 懒加载", 15, C_SUB, anchor="la")
    p.text(cx, by + 118, "资产：assets/skins/starry/（16 牌面 + 背景 + 8 特效 + skin.json）", 14, C_SUB2, anchor="la")
    p.text(cx, by + 140, "研发入口：skin.json（patterns / boardBg / vfx 色板）", 14, C_SUB2, anchor="la")


# ---------------------------------------------------------------- 牌面全对照网格
def draw_tile_grid(p, x, y, w):
    p.rr(x, y, w, 330, 24, fill=(10, 13, 40, 150), outline=(150, 165, 255, 60), width=2)
    pattern_ids = [pn[0] for pn in G.PATTERNS]
    tile_w, tile_h = 70, 93
    gap_bd = 6
    pair_gap = 18
    pair_w = tile_w * 2 + gap_bd
    total_w = len(pattern_ids) * pair_w + (len(pattern_ids) - 1) * pair_gap
    gx = x + 150 + ((w - 150 - 28) - total_w) / 2  # 左侧留标签列
    rows = [("默认 v1.1", "pieces", (230, 236, 255)), ("「星夜」主题", "skins/starry/pieces", C_GOLD)]
    for ri, (label, base, lcol) in enumerate(rows):
        ry = y + 38 + ri * 142
        p.text(x + 28, ry + tile_h / 2, label, 23, lcol, bold=True, anchor="lm")
        for ci, pid in enumerate(pattern_ids):
            cx = gx + ci * (pair_w + pair_gap)
            bright = Image.open(asset(base, "tile_%s.png" % pid))
            dark = Image.open(asset(base, "tile_%s_dark.png" % pid))
            p.paste(bright, cx, ry, tile_w, tile_h)
            p.paste(dark, cx + tile_w + gap_bd, ry, tile_w, tile_h)
            p.text(cx + pair_w / 2, ry + tile_h + 12, PATTERN_NAMES[ci], 15, C_SUB2, anchor="ma")
    return y + 330


# ---------------------------------------------------------------- VFX 面板（默认 / 星夜）
def tint_white(im, tint):
    """把白色径向图按主题色着色（保持 alpha）。"""
    im = im.convert("RGBA")
    r, g, b, a = im.split()
    r = r.point(lambda v: v * tint[0] // 255)
    g = g.point(lambda v: v * tint[1] // 255)
    b = b.point(lambda v: v * tint[2] // 255)
    return Image.merge("RGBA", (r, g, b, a))


def draw_vfx_panel(p, x, y, w, h, starry):
    r = 22
    if starry:
        board = Image.open(asset("skins/starry/backgrounds/board_bg.png")).convert("RGBA")
        board = board.resize((P(w), P(h)), Image.LANCZOS)
        mask = Image.new("L", (P(w), P(h)), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, P(w) - 1, P(h) - 1], radius=P(r), fill=255)
        board.putalpha(mask)
        p.img.alpha_composite(board, (P(x), P(y)))
        p.d = ImageDraw.Draw(p.img)
        p.rr(x, y, w, h, r, None, (255, 214, 130, 140), 2)
    else:
        grad = Image.new("RGBA", (P(w), P(h)), (0, 0, 0, 0))
        gd = ImageDraw.Draw(grad)
        for row in range(P(h)):
            t = row / max(1, P(h) - 1)
            c = tuple(int((255, 246, 233)[i] * (1 - t) + (255, 232, 204)[i] * t) for i in range(3))
            gd.line([(0, row), (P(w), row)], fill=c + (255,))
        mask = Image.new("L", (P(w), P(h)), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, P(w) - 1, P(h) - 1], radius=P(r), fill=255)
        grad.putalpha(mask)
        p.img.alpha_composite(grad, (P(x), P(y)))
        p.d = ImageDraw.Draw(p.img)
        p.rr(x, y, w, h, r, None, (234, 217, 190, 255), 2)
        # 底部淡淡棋盘格点提示：省略，保持干净

    ax, ay = x + 210, y + 100      # 消除锚点（牌堆/槽位聚拢处）
    tile_base = "skins/starry/pieces" if starry else "pieces"

    if starry:
        # 1) 暖金底光 + 双环冲击
        def ring_layer(dl, _l):
            # 柔光
            for i in range(28, 0, -1):
                tt = i / 28
                aa = int(72 * (1 - tt) ** 2)
                rr_ = 80 * tt
                dl.ellipse([P(ax - rr_), P(ay - rr_), P(ax + rr_), P(ay + rr_)], fill=col((255, 233, 170), aa))
            dl.ellipse([P(ax - 56), P(ay - 56), P(ax + 56), P(ay + 56)], outline=col(C_GOLD, 225), width=P(5))
            dl.ellipse([P(ax - 78), P(ay - 78), P(ax + 78), P(ay + 78)], outline=col((143, 227, 255), 165), width=P(3))
            dl.ellipse([P(ax - 96), P(ay - 96), P(ax + 96), P(ay + 96)], outline=col(C_GOLD, 70), width=P(2))
        p.blend(ring_layer)
        # 2) 三张星夜牌聚拢（错落叠放）
        for offx, offy, rot, al in [(-13, -10, -9, 235), (12, 7, 7, 235), (0, 0, 0, 255)]:
            t = Image.open(asset(tile_base, "tile_circle.png"))
            p.paste_center(t, ax + offx, ay + offy, 58, 77, rot=rot, alpha=al)
        # 3) 暖金闪光（复用 flash.png 着色，叠在牌上）
        fl = tint_white(A("fx", "flash.png"), (255, 241, 201))
        p.paste_center(fl, ax, ay, 168, 168, alpha=205)
        # 4) 星芒/月牙粒子（星夜 fx 小图）
        parts = [("particle_star", 40, -90), ("particle_spark", 34, -38), ("particle_dot", 30, 12),
                 ("particle_moon", 36, 62), ("particle_star", 32, 110), ("particle_spark", 28, 158),
                 ("particle_moon", 30, 205), ("particle_dot", 26, 250), ("particle_spark", 34, 300),
                 ("particle_star", 26, 345), ("particle_moon", 24, 28), ("particle_dot", 22, 132),
                 ("particle_spark", 22, 228), ("particle_star", 22, 322)]
        for i, (nm, sz, ang) in enumerate(parts):
            dist = 42 + (i % 4) * 14 + (8 if i > 8 else 0)
            a = math.radians(ang)
            px_, py_ = ax + dist * math.cos(a), ay + dist * math.sin(a) * 0.92
            im = Image.open(asset("skins/starry/fx", nm + ".png"))
            p.paste_center(im, px_, py_, sz, sz, rot=ang * 0.5, alpha=245)
        # 5) 连消浮字（金填充 + 深蓝描边）
        p.text(x + 556, y + 78, "连消 ×5", 42, (255, 224, 102), bold=True, anchor="mm",
               stroke=5, stroke_fill=C_NAVY_STROKE)
        # 6) 星夜彩带 + 小星芒（右下区域，避让文字与粒子）
        conf = [(600, 150, 36, 22, 24), (668, 132, 40, 24, -32), (706, 178, 34, 20, 62),
                (640, 196, 36, 22, -18), (560, 188, 30, 18, 40), (700, 106, 30, 18, -48)]
        for i, (dx_, dy_, cw, ch, rot) in enumerate(conf):
            im = Image.open(asset("skins/starry/fx", "confetti_%d.png" % (i % 4 + 1)))
            p.paste_center(im, x + dx_, y + dy_, cw, ch, rot=rot, alpha=245)
        for sx_, sy_, ss in [(x + 690, y + 40, 7), (x + 640, y + 176, 6), (x + 712, y + 208, 5), (x + 612, y + 26, 5)]:
            p.star4(sx_, sy_, ss, col(C_GOLD_HI, 235))
        caption = "星夜 VFX：星芒/月牙粒子 + 金青双环冲击 + 暖金闪光 + 金描边连消字 + 星夜彩带"
        p.text(x + 22, y + h - 18, caption, 15, (255, 233, 181), anchor="lm")
    else:
        # 默认：平涂色块粒子 + 白闪 + 红色连消字 + 默认彩带
        for offx, offy, rot, al in [(-10, -7, -7, 235), (9, 5, 5, 235), (0, 0, 0, 255)]:
            t = Image.open(asset("pieces", "tile_circle.png"))
            p.paste_center(t, ax + offx, ay + offy, 58, 77, rot=rot, alpha=al)
        fl = A("fx", "flash.png")
        p.paste_center(fl, ax, ay, 160, 160, alpha=215)
        parts = [("particle_circle", 26, -90), ("particle_square", 24, -38), ("particle_triangle", 26, 12),
                 ("particle_star", 26, 62), ("particle_circle", 22, 110), ("particle_square", 22, 158),
                 ("particle_triangle", 22, 205), ("particle_star", 22, 250), ("particle_circle", 20, 300),
                 ("particle_square", 20, 345), ("particle_star", 18, 28), ("particle_triangle", 18, 132)]
        for i, (nm, sz, ang) in enumerate(parts):
            dist = 42 + (i % 4) * 14
            a = math.radians(ang)
            px_, py_ = ax + dist * math.cos(a), ay + dist * math.sin(a) * 0.92
            im = Image.open(asset("fx", nm + ".png"))
            p.paste_center(im, px_, py_, sz, sz, rot=ang * 0.4, alpha=240)
        p.text(x + 556, y + 78, "连消 ×5", 42, (255, 107, 107), bold=True, anchor="mm")
        conf = [(600, 150, 36, 22, 24), (668, 132, 40, 24, -32), (706, 178, 34, 20, 62),
                (640, 196, 36, 22, -18), (560, 188, 30, 18, 40), (700, 106, 30, 18, -48)]
        for i, (dx_, dy_, cw, ch, rot) in enumerate(conf):
            im = Image.open(asset("fx", "confetti_%d.png" % (i % 4 + 1)))
            p.paste_center(im, x + dx_, y + dy_, cw, ch, rot=rot, alpha=240)
        caption = "默认 VFX：平涂色块粒子 + 白色闪光 + 红色连消字 + 默认彩带（无冲击环）"
        p.text(x + 22, y + h - 18, caption, 15, (141, 110, 99), anchor="lm")


# ---------------------------------------------------------------- 主流程
def build():
    W, H = 1600, 1840
    p = Poster(W, H)
    draw_background(p)

    # 顶部标题
    p.text(48, 30, "《消消星球》视觉奖励 MVP ·「星夜」主题", 42, C_GOLD, bold=True, anchor="la")
    p.text(48, 88, "默认 v1.1  vs  「星夜」主题（牌面皮肤 + 对局背景 + 星夜 VFX）· 第 8 关同局同操作实机画面 · 其余 UI 保持默认（MVP 范围）",
           19, C_SUB, anchor="la")
    p.rr(1284, 36, 268, 42, 21, fill=col(C_GOLD, 28), outline=col(C_GOLD, 150), width=1.5)
    p.text(1284 + 134, 57, "R-204 MVP · 全程序化自绘", 18, C_GOLD, anchor="mm")

    # ---- 手机对比（实机截图）
    top_y = 178
    draw_side_label(p, 48, top_y - 58, "默认 v1.1", "奶油底 · 白牌 · 平涂图案", gold=False)
    draw_side_label(p, 548, top_y - 58, "「星夜」主题", "已装备 · 深空星卡 + 星夜 VFX", gold=True)
    draw_phone(p, 48, top_y, asset("preview", "shot_default.jpg"), "默认：同关卡同状态（第 8 关）")
    draw_phone(p, 548, top_y, asset("preview", "shot_starry.jpg"), "星夜：同一状态，仅换牌面 16 张 + 对局背景", highlight=True)
    draw_info_card(p, 1040, top_y - 8, 512, 846)

    # ---- 牌面全对照
    y2 = 1042
    p.text(48, y2, "牌面全对照 · 8 种图案 × 明 / 暗", 28, C_GOLD, bold=True, anchor="la")
    p.text(1552, y2 + 10, "每个图案：左 = 明牌　右 = 暗牌（已内置 35%+ 沉色，研发直接取 _dark）", 16, C_SUB2, anchor="ra")
    draw_tile_grid(p, 48, y2 + 46, 1504)

    # ---- VFX 对比
    y3 = y2 + 46 + 330 + 34
    p.text(48, y3, "VFX 星夜特效示意 · 默认 vs 星夜（纯 Canvas 程序化为主 + 4 枚粒子/4 枚彩带小图 ≤ 8KB）",
           28, C_GOLD, bold=True, anchor="la")
    draw_vfx_panel(p, 48, y3 + 46, 740, 252, starry=False)
    draw_vfx_panel(p, 812, y3 + 46, 740, 252, starry=True)

    # ---- 页脚
    y4 = y3 + 46 + 252 + 30
    p.line(48, y4, 1552, y4, (150, 165, 255, 60), 1)
    p.text(48, y4 + 18, "全程序化自绘 · 无第三方素材 · 固定 seed 可复现：generate_assets.py → capture_starry_shots.js → generate_starry_preview.py",
           15, C_SUB2, anchor="la")
    p.text(1552, y4 + 18, "设计说明 assets/skins/starry/README.md · 预览图仅用于内部验收", 15, C_SUB2, anchor="ra")

    used_h = y4 + 52
    out = p.img.crop((0, 0, W * S, min(H * S, P(used_h)))).resize((W, used_h), Image.LANCZOS)
    out_path = asset("preview", "preview_visual_rewards.png")
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    out.save(out_path, optimize=True)
    print("saved:", out_path, out.size, os.path.getsize(out_path), "B")
    return out


if __name__ == "__main__":
    build()
