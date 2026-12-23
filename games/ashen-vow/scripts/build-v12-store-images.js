#!/usr/bin/env node
/*
 * v1.2 TapTap 商店宣传图（仅基于真实 v1.2 主视觉底图与游戏标题/LOGO，无额外文字）：
 *   release/taptap-v1.2/assets/banner-4-1920x1080.png
 *   release/taptap-v1.2/assets/square-1440.png
 * 运行：node scripts/build-v12-store-images.js（需本机 Chrome headless）
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const OUT_ROOT = path.join(ROOT, 'release', 'taptap-v1.2');
const ART = path.join(OUT_ROOT, 'art', 'keyart-1920x1080.png');
const OUT = path.join(OUT_ROOT, 'assets');
const CHROME = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
if (!CHROME) { console.error('未找到 Chrome/Chromium'); process.exit(1); }
if (!fs.existsSync(ART)) { console.error('缺少主视觉底图：' + ART + '（先运行 scripts/capture-v12-store-art.js）'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const fileUrl = p => 'file://' + p.split(path.sep).map(encodeURIComponent).join('/');
const artUrl = fileUrl(ART);
const FONT_CN = "'Songti SC','STSong','Hiragino Sans GB',serif";
const FONT_EN = "Georgia,'Times New Roman',serif";

const emblemSvg = `<svg class="emblem" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="eg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff3c4"/><stop offset="0.5" stop-color="#ffb347"/><stop offset="1" stop-color="#c9462a"/>
    </linearGradient>
  </defs>
  <path d="M60 4 L108 26 V64 C108 88 86 106 60 116 C34 106 12 88 12 64 V26 Z" fill="rgba(8,8,16,.72)" stroke="url(#eg)" stroke-width="3"/>
  <path d="M60 22 C70 38 84 46 80 66 C78 80 68 90 60 96 C52 90 42 80 40 66 C36 46 50 38 60 22 Z" fill="url(#eg)"/>
  <path d="M60 42 C65 52 72 56 70 67 C69 75 64 82 60 86 C56 82 51 75 50 67 C48 56 55 52 60 42 Z" fill="#fff8e4" opacity=".85"/>
</svg>`;

const shared = `
html,body{margin:0;padding:0;overflow:hidden;background:#05060e}
.art{position:relative;overflow:hidden;font-family:${FONT_CN};}
.bg{position:absolute;inset:0;background:url("${artUrl}") center/cover no-repeat;filter:saturate(1.18) contrast(1.06) brightness(1.12);}
.glow{position:absolute;inset:0;background:radial-gradient(ellipse at 62% 46%, rgba(255,150,60,.20), transparent 52%);}
.grain{position:absolute;inset:0;background:
 radial-gradient(circle at 12% 24%, rgba(255,180,90,.8) 0 2px, transparent 3px),
 radial-gradient(circle at 24% 78%, rgba(255,150,70,.65) 0 2px, transparent 3px),
 radial-gradient(circle at 38% 16%, rgba(255,200,120,.6) 0 1.5px, transparent 3px),
 radial-gradient(circle at 8% 58%, rgba(255,150,70,.6) 0 2.5px, transparent 4px),
 radial-gradient(circle at 30% 42%, rgba(255,190,100,.45) 0 1.5px, transparent 3px),
 radial-gradient(circle at 16% 88%, rgba(255,140,60,.5) 0 2px, transparent 4px);}
.frame{position:absolute;inset:26px;border:1px solid rgba(255,209,102,.28);pointer-events:none;}
.corner{position:absolute;width:70px;height:70px;border-color:rgba(255,209,102,.62);border-style:solid;}
.c1{left:26px;top:26px;border-width:3px 0 0 3px}.c2{right:26px;top:26px;border-width:3px 3px 0 0}
.c3{left:26px;bottom:26px;border-width:0 0 3px 3px}.c4{right:26px;bottom:26px;border-width:0 3px 3px 0}
.lockup{position:absolute;z-index:5;display:flex;flex-direction:column;align-items:flex-start;}
.emblem{display:block;filter:drop-shadow(0 4px 10px rgba(0,0,0,.65));}
.cn{font-weight:900;line-height:.96;letter-spacing:6px;color:#ffd166;background:linear-gradient(180deg,#fff9e8 0%,#ffe3a8 38%,#f5a352 72%,#c6522c 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;filter:drop-shadow(0 7px 0 #2b0e09) drop-shadow(0 0 26px rgba(255,120,45,.45));padding-right:.08em;}
.en{font-family:${FONT_EN};color:#f7e7ca;text-shadow:0 3px 0 #190c0a,0 0 16px rgba(255,180,80,.35);}
.rule{height:2px;background:linear-gradient(90deg,rgba(255,209,102,.95),rgba(255,209,102,.24),rgba(255,209,102,0));}
`;

const bannerHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
${shared}
html,body{width:1920px;height:1080px}
.art{width:1920px;height:1080px}
.shade{position:absolute;inset:0;background:linear-gradient(90deg, rgba(6,7,16,.92) 0%, rgba(6,7,16,.76) 20%, rgba(6,7,16,.32) 40%, rgba(6,7,16,0) 62%), linear-gradient(180deg, rgba(4,4,10,.26) 0%, transparent 22%, transparent 70%, rgba(4,4,10,.55) 100%);}
.lockup{left:112px;bottom:120px;}
.emblem{width:92px;height:92px;margin-bottom:16px;}
.cn{font-size:132px;}
.en{font-size:34px;letter-spacing:15px;margin-top:20px;}
.rule{width:560px;margin-top:28px;}
</style></head><body><div class="art">
<div class="bg"></div><div class="glow"></div><div class="grain"></div><div class="shade"></div>
<div class="frame"></div><div class="corner c1"></div><div class="corner c2"></div><div class="corner c3"></div><div class="corner c4"></div>
<div class="lockup">${emblemSvg}<div class="cn">余火誓约</div><div class="en">EMBER VOW</div><div class="rule"></div></div>
</div></body></html>`;

const squareHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
${shared}
html,body{width:1440px;height:1440px}
.art{width:1440px;height:1440px}
.bg{background-position:60% center;background-size:cover;transform:scale(1.06);filter:saturate(1.2) contrast(1.07) brightness(1.16);}
.shade{position:absolute;inset:0;background:linear-gradient(180deg, rgba(4,4,10,.14) 0%, transparent 30%, rgba(6,7,16,.44) 58%, rgba(6,7,16,.94) 100%);}
.lockup{left:0;right:0;margin:0 auto;width:1180px;bottom:96px;align-items:center;}
.emblem{width:96px;height:96px;margin-bottom:16px;}
.cn{font-size:132px;letter-spacing:10px;}
.en{font-size:34px;letter-spacing:14px;margin-top:20px;}
.rule{width:600px;margin:30px auto 0;background:linear-gradient(90deg,transparent,rgba(255,209,102,.9),transparent);}
</style></head><body><div class="art">
<div class="bg"></div><div class="glow"></div><div class="grain"></div><div class="shade"></div>
<div class="frame"></div><div class="corner c1"></div><div class="corner c2"></div><div class="corner c3"></div><div class="corner c4"></div>
<div class="lockup">${emblemSvg}<div class="cn">余火誓约</div><div class="en">EMBER VOW</div><div class="rule"></div></div>
</div></body></html>`;

function render(html, width, height, outName) {
  const tmp = path.join(os.tmpdir(), 'ashen-v12-store-' + outName.replace(/[^a-z0-9]/gi, '_') + '.html');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-v12-store-chrome-'));
  fs.writeFileSync(tmp, html);
  const out = path.join(OUT, outName);
  fs.rmSync(out, { force: true });
  try {
    execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--force-device-scale-factor=1', '--user-data-dir=' + profile, '--window-size=' + width + ',' + height, '--screenshot=' + out, fileUrl(tmp)], { stdio: 'ignore' });
  } finally {
    try { fs.rmSync(tmp, { force: true }); } catch (e) {}
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  }
  const st = fs.statSync(out);
  console.log(outName, st.size, 'bytes');
}
render(bannerHtml, 1920, 1080, 'banner-4-1920x1080.png');
render(squareHtml, 1440, 1440, 'square-1440.png');
