/*!
 * AV.PixelFont — 5×7 像素点阵字体
 * 经典脚本 IIFE，挂载 globalThis.AV.PixelFont；浏览器 classic script 与 Node require 均可用。
 * GLYPHS: 字符 → 7 行 × 5 列（'#' 亮像素，'.' 空像素），小写自动按大写渲染，未知字符按 '?' 兜底。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  var GLYPH_W = 5;
  var GLYPH_H = 7;
  var CHAR_SPACING = 1;

  var GLYPHS = {
    ' ': [
      '.....',
      '.....',
      '.....',
      '.....',
      '.....',
      '.....',
      '.....'
    ],
    '0': [
      '.###.',
      '#...#',
      '#..##',
      '#.#.#',
      '##..#',
      '#...#',
      '.###.'
    ],
    '1': [
      '..#..',
      '.##..',
      '..#..',
      '..#..',
      '..#..',
      '..#..',
      '.###.'
    ],
    '2': [
      '.###.',
      '#...#',
      '....#',
      '...#.',
      '..#..',
      '.#...',
      '#####'
    ],
    '3': [
      '.###.',
      '#...#',
      '....#',
      '..##.',
      '....#',
      '#...#',
      '.###.'
    ],
    '4': [
      '...#.',
      '..##.',
      '.#.#.',
      '#..#.',
      '#####',
      '...#.',
      '...#.'
    ],
    '5': [
      '#####',
      '#....',
      '####.',
      '....#',
      '....#',
      '#...#',
      '.###.'
    ],
    '6': [
      '..##.',
      '.#...',
      '#....',
      '####.',
      '#...#',
      '#...#',
      '.###.'
    ],
    '7': [
      '#####',
      '....#',
      '...#.',
      '..#..',
      '.#...',
      '.#...',
      '.#...'
    ],
    '8': [
      '.###.',
      '#...#',
      '#...#',
      '.###.',
      '#...#',
      '#...#',
      '.###.'
    ],
    '9': [
      '.###.',
      '#...#',
      '#...#',
      '.####',
      '....#',
      '...#.',
      '.##..'
    ],
    'A': [
      '.###.',
      '#...#',
      '#...#',
      '#####',
      '#...#',
      '#...#',
      '#...#'
    ],
    'B': [
      '####.',
      '#...#',
      '#...#',
      '####.',
      '#...#',
      '#...#',
      '####.'
    ],
    'C': [
      '.###.',
      '#...#',
      '#....',
      '#....',
      '#....',
      '#...#',
      '.###.'
    ],
    'D': [
      '####.',
      '#...#',
      '#...#',
      '#...#',
      '#...#',
      '#...#',
      '####.'
    ],
    'E': [
      '#####',
      '#....',
      '#....',
      '####.',
      '#....',
      '#....',
      '#####'
    ],
    'F': [
      '#####',
      '#....',
      '#....',
      '####.',
      '#....',
      '#....',
      '#....'
    ],
    'G': [
      '.###.',
      '#...#',
      '#....',
      '#.###',
      '#...#',
      '#...#',
      '.###.'
    ],
    'H': [
      '#...#',
      '#...#',
      '#...#',
      '#####',
      '#...#',
      '#...#',
      '#...#'
    ],
    'I': [
      '.###.',
      '..#..',
      '..#..',
      '..#..',
      '..#..',
      '..#..',
      '.###.'
    ],
    'J': [
      '..###',
      '...#.',
      '...#.',
      '...#.',
      '...#.',
      '#..#.',
      '.##..'
    ],
    'K': [
      '#...#',
      '#..#.',
      '#.#..',
      '##...',
      '#.#..',
      '#..#.',
      '#...#'
    ],
    'L': [
      '#....',
      '#....',
      '#....',
      '#....',
      '#....',
      '#....',
      '#####'
    ],
    'M': [
      '#...#',
      '##.##',
      '#.#.#',
      '#.#.#',
      '#...#',
      '#...#',
      '#...#'
    ],
    'N': [
      '#...#',
      '##..#',
      '#.#.#',
      '#.#.#',
      '#..##',
      '#...#',
      '#...#'
    ],
    'O': [
      '.###.',
      '#...#',
      '#...#',
      '#...#',
      '#...#',
      '#...#',
      '.###.'
    ],
    'P': [
      '####.',
      '#...#',
      '#...#',
      '####.',
      '#....',
      '#....',
      '#....'
    ],
    'Q': [
      '.###.',
      '#...#',
      '#...#',
      '#...#',
      '#.#.#',
      '#..#.',
      '.##.#'
    ],
    'R': [
      '####.',
      '#...#',
      '#...#',
      '####.',
      '#.#..',
      '#..#.',
      '#...#'
    ],
    'S': [
      '.####',
      '#....',
      '#....',
      '.###.',
      '....#',
      '....#',
      '####.'
    ],
    'T': [
      '#####',
      '..#..',
      '..#..',
      '..#..',
      '..#..',
      '..#..',
      '..#..'
    ],
    'U': [
      '#...#',
      '#...#',
      '#...#',
      '#...#',
      '#...#',
      '#...#',
      '.###.'
    ],
    'V': [
      '#...#',
      '#...#',
      '#...#',
      '#...#',
      '#...#',
      '.#.#.',
      '..#..'
    ],
    'W': [
      '#...#',
      '#...#',
      '#...#',
      '#.#.#',
      '#.#.#',
      '##.##',
      '#...#'
    ],
    'X': [
      '#...#',
      '#...#',
      '.#.#.',
      '..#..',
      '.#.#.',
      '#...#',
      '#...#'
    ],
    'Y': [
      '#...#',
      '#...#',
      '.#.#.',
      '..#..',
      '..#..',
      '..#..',
      '..#..'
    ],
    'Z': [
      '#####',
      '....#',
      '...#.',
      '..#..',
      '.#...',
      '#....',
      '#####'
    ],
    '+': [
      '.....',
      '..#..',
      '..#..',
      '#####',
      '..#..',
      '..#..',
      '.....'
    ],
    '-': [
      '.....',
      '.....',
      '.....',
      '#####',
      '.....',
      '.....',
      '.....'
    ],
    '!': [
      '..#..',
      '..#..',
      '..#..',
      '..#..',
      '..#..',
      '.....',
      '..#..'
    ],
    '?': [
      '.###.',
      '#...#',
      '....#',
      '...#.',
      '..#..',
      '.....',
      '..#..'
    ],
    '.': [
      '.....',
      '.....',
      '.....',
      '.....',
      '.....',
      '.##..',
      '.##..'
    ],
    ',': [
      '.....',
      '.....',
      '.....',
      '.....',
      '.##..',
      '.##..',
      '.#...'
    ],
    ':': [
      '.....',
      '.##..',
      '.##..',
      '.....',
      '.##..',
      '.##..',
      '.....'
    ],
    ';': [
      '.....',
      '.##..',
      '.##..',
      '.....',
      '.##..',
      '.##..',
      '.#...'
    ],
    '/': [
      '....#',
      '....#',
      '...#.',
      '..#..',
      '.#...',
      '#....',
      '#....'
    ],
    '%': [
      '##..#',
      '##..#',
      '...#.',
      '..#..',
      '.#...',
      '#..##',
      '#..##'
    ],
    '#': [
      '.#.#.',
      '.#.#.',
      '#####',
      '.#.#.',
      '#####',
      '.#.#.',
      '.#.#.'
    ],
    '*': [
      '.....',
      '..#..',
      '#.#.#',
      '.###.',
      '#.#.#',
      '..#..',
      '.....'
    ],
    '(': [
      '...#.',
      '..#..',
      '.#...',
      '.#...',
      '.#...',
      '..#..',
      '...#.'
    ],
    ')': [
      '.#...',
      '..#..',
      '...#.',
      '...#.',
      '...#.',
      '..#..',
      '.#...'
    ],
    '<': [
      '...#.',
      '..#..',
      '.#...',
      '#....',
      '.#...',
      '..#..',
      '...#.'
    ],
    '>': [
      '.#...',
      '..#..',
      '...#.',
      '....#',
      '...#.',
      '..#..',
      '.#...'
    ],
    '=': [
      '.....',
      '.....',
      '#####',
      '.....',
      '#####',
      '.....',
      '.....'
    ],
    '[': [
      '.###.',
      '.#...',
      '.#...',
      '.#...',
      '.#...',
      '.#...',
      '.###.'
    ],
    ']': [
      '.###.',
      '...#.',
      '...#.',
      '...#.',
      '...#.',
      '...#.',
      '.###.'
    ],
    // 额外符号（非必需，便于战报/提示文本）
    "'": [
      '..#..',
      '..#..',
      '.....',
      '.....',
      '.....',
      '.....',
      '.....'
    ],
    '"': [
      '.#.#.',
      '.#.#.',
      '.....',
      '.....',
      '.....',
      '.....',
      '.....'
    ],
    '_': [
      '.....',
      '.....',
      '.....',
      '.....',
      '.....',
      '.....',
      '#####'
    ]
  };

  // 小写字母别名：与对应大写字形共享同一份 7×5 定义（渲染时统一按大写处理）
  (function addLowercaseAliases() {
    var upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (var i = 0; i < upper.length; i++) {
      GLYPHS[upper.charAt(i).toLowerCase()] = GLYPHS[upper.charAt(i)];
    }
  })();

  // outline 的 8 邻域偏移（单位：1*scale）
  var OUTLINE_OFFSETS = [
    [-1, 0], [1, 0], [0, -1], [0, 1],
    [-1, -1], [1, -1], [-1, 1], [1, 1]
  ];
  // outline2（可选扩展）的 16 点外圈偏移（单位：1*scale，半径为 2*scale）
  var OUTLINE2_OFFSETS = [
    [-2, 0], [2, 0], [0, -2], [0, 2],
    [-2, -2], [2, -2], [-2, 2], [2, 2],
    [-1, -2], [1, -2], [-2, -1], [2, -1],
    [-1, 2], [1, 2], [-2, 1], [2, 1]
  ];

  function normalizeChar(ch) {
    return GLYPHS[ch] !== undefined ? ch : (GLYPHS[ch.toUpperCase()] !== undefined ? ch.toUpperCase() : '?');
  }

  function measureWidth(text, scale, letterSpacing) {
    if (text === null || text === undefined) return 0;
    var str = String(text);
    var n = str.length;
    if (n === 0) return 0;
    if (scale === null || scale === undefined) scale = 1;
    if (letterSpacing === null || letterSpacing === undefined) letterSpacing = CHAR_SPACING;
    return (n * GLYPH_W + (n - 1) * letterSpacing) * scale;
  }

  function drawLayer(ctx, upper, originX, y, scale, letterSpacing, offX, offY) {
    var dx = offX * scale;
    var dy = offY * scale;
    var advance = (GLYPH_W + letterSpacing) * scale;
    for (var i = 0; i < upper.length; i++) {
      var glyph = GLYPHS[normalizeChar(upper.charAt(i))];
      var baseX = originX + i * advance + dx;
      for (var row = 0; row < GLYPH_H; row++) {
        var line = glyph[row];
        var py = Math.round(y + row * scale + dy);
        for (var col = 0; col < GLYPH_W; col++) {
          if (line.charAt(col) === '#') {
            ctx.fillRect(Math.round(baseX + col * scale), py, scale, scale);
          }
        }
      }
    }
  }

  var PixelFont = {
    GLYPH_W: GLYPH_W,
    GLYPH_H: GLYPH_H,
    CHAR_SPACING: CHAR_SPACING,
    GLYPHS: GLYPHS,

    /**
     * 渲染宽度（像素）：n*5*scale + (n-1)*letterSpacing*scale；空串为 0。
     * 未知字符按 '?' 宽度（5）兜底；小写与空格同样占 5*scale。
     */
    measure: function (text, scale, letterSpacing) {
      return measureWidth(text, scale, letterSpacing);
    },

    /**
     * 绘制文本。
     * opts: { color='#ffffff', scale=1, align='left'|'center'|'right', outline=null,
     *         shadow=null, alpha=1, letterSpacing=1, outline2=null(可选扩展：第二圈外描边) }
     * (x, y)：align 决定 x 是左边界 / 水平中心 / 右边界；y 始终是文本顶部。
     * 保存并恢复 ctx（fillStyle / globalAlpha / 其它状态均不残留）。
     * 返回渲染宽度。
     */
    draw: function (ctx, text, x, y, opts) {
      if (!ctx || typeof ctx.fillRect !== 'function') return 0;
      if (text === null || text === undefined) return 0;
      var str = String(text);
      if (str.trim() === '') return 0;
      opts = opts || {};

      var color = opts.color !== undefined && opts.color !== null ? opts.color : '#ffffff';
      var scale = opts.scale !== undefined && opts.scale !== null ? opts.scale : 1;
      var align = opts.align || 'left';
      var outline = opts.outline !== undefined && opts.outline !== null ? opts.outline : null;
      var outline2 = opts.outline2 !== undefined && opts.outline2 !== null ? opts.outline2 : null;
      var shadow = opts.shadow !== undefined && opts.shadow !== null ? opts.shadow : null;
      var alpha = opts.alpha !== undefined && opts.alpha !== null ? opts.alpha : 1;
      var letterSpacing = opts.letterSpacing !== undefined && opts.letterSpacing !== null ? opts.letterSpacing : CHAR_SPACING;

      var width = measureWidth(str, scale, letterSpacing);
      var originX = x;
      if (align === 'center') originX = x - width / 2;
      else if (align === 'right') originX = x - width;

      var upper = str.toUpperCase();
      ctx.save();
      try {
        ctx.globalAlpha = alpha;

        if (shadow !== null) {
          ctx.fillStyle = shadow;
          drawLayer(ctx, upper, originX, y, scale, letterSpacing, 1, 1);
        }
        if (outline2 !== null) {
          ctx.fillStyle = outline2;
          for (var a = 0; a < OUTLINE2_OFFSETS.length; a++) {
            drawLayer(ctx, upper, originX, y, scale, letterSpacing, OUTLINE2_OFFSETS[a][0], OUTLINE2_OFFSETS[a][1]);
          }
        }
        if (outline !== null) {
          ctx.fillStyle = outline;
          for (var b = 0; b < OUTLINE_OFFSETS.length; b++) {
            drawLayer(ctx, upper, originX, y, scale, letterSpacing, OUTLINE_OFFSETS[b][0], OUTLINE_OFFSETS[b][1]);
          }
        }
        ctx.fillStyle = color;
        drawLayer(ctx, upper, originX, y, scale, letterSpacing, 0, 0);
      } finally {
        ctx.restore();
      }
      return width;
    }
  };

  // 可选辅助：drawWidth 与 measure 等价
  PixelFont.drawWidth = PixelFont.measure;

  AV.PixelFont = PixelFont;
})(typeof window !== 'undefined' ? window : globalThis);
