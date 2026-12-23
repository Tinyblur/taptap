#!/usr/bin/env node
/*
 * v1.2 TapTap 商店宣传图（仅使用真实 v1.2 实机主视觉与游戏标题/LOGO，无额外文字）：
 *   release/taptap-v1.2/assets/banner-4-1920x1080.png
 *   release/taptap-v1.2/assets/square-1440.png
 * 设计方向：明亮暖色编辑推荐风格（米白/余烬橙背景 + 实机主视觉相框 + 标题/徽记），
 * 避免大面积暗色与纯标题大字报；标题为唯一文字（中文 + 英文副标）。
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
    <linearGradient id="shield" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8f2416"/><stop offset="0.55" stop-color="#5a130d"/><stop offset="1" stop-color="#2f0806"/>
    </linearGradient>
    <linearGradient id="flame" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff6d6"/><stop offset="0.45" stop-color="#ffcb6b"/><stop offset="1" stop-color="#ff6a2a"/>
    </linearGradient>
  </defs>
  <path d="M60 4 L108 26 V64 C108 88 86 106 60 116 C34 106 12 88 12 64 V26 Z" fill="url(#shield)" stroke="#f0b45a" stroke-width="4"/>
  <path d="M60 19 C72 36 86 47 82 68 C80 83 69 93 60 100 C51 93 40 83 38 68 C34 47 48 36 60 19 Z" fill="url(#flame)"/>
  <path d="M60 40 C66 51 73 57 71 69 C70 78 64 85 60 89 C56 85 50 78 49 69 C47 57 54 51 60 40 Z" fill="#fff8e4" opacity=".9"/>
</svg>`;

const shared = `
html,body{margin:0;padding:0;overflow:hidden;background:#fff7ea}
.poster{position:relative;overflow:hidden;font-family:${FONT_CN};
  background:
    radial-gradient(circle at 14% 14%, rgba(255,255,255,.9) 0 18%, transparent 42%),
    radial-gradient(circle at 88% 12%, rgba(255,190,105,.55) 0 6%, transparent 30%),
    radial-gradient(circle at 82% 92%, rgba(255,138,61,.35) 0 8%, transparent 36%),
    linear-gradient(135deg,#fffbf2 0%,#fff2dc 46%,#ffd9ad 100%);}
.speckle{position:absolute;inset:0;background:
  radial-gradient(circle at 8% 22%, rgba(255,138,61,.55) 0 2px, transparent 3px),
  radial-gradient(circle at 19% 76%, rgba(255,170,90,.55) 0 2px, transparent 3px),
  radial-gradient(circle at 46% 16%, rgba(255,170,90,.45) 0 1.5px, transparent 3px),
  radial-gradient(circle at 64% 84%, rgba(255,138,61,.45) 0 2px, transparent 4px),
  radial-gradient(circle at 92% 62%, rgba(255,190,105,.5) 0 2px, transparent 4px),
  radial-gradient(circle at 35% 92%, rgba(255,160,80,.35) 0 1.5px, transparent 3px);}
.ring{position:absolute;border-radius:50%;border:2px solid rgba(255,162,78,.28);}
.ring2{position:absolute;border-radius:50%;border:1px solid rgba(255,190,120,.35);}
.blob{position:absolute;border-radius:50%;background:radial-gradient(circle,rgba(255,142,60,.34),rgba(255,142,60,0) 70%);}
.lockup{position:absolute;z-index:6;display:flex;flex-direction:column;align-items:flex-start;}
.emblem{display:block;filter:drop-shadow(0 6px 10px rgba(80,20,8,.25));}
.cn{font-weight:900;line-height:.98;letter-spacing:6px;white-space:nowrap;color:#5a130d;
  background:linear-gradient(180deg,#7a1b12 0%,#a32a17 45%,#d95525 100%);
  -webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;
  filter:drop-shadow(0 3px 0 rgba(255,247,231,.9)) drop-shadow(0 5px 12px rgba(160,50,20,.22));padding-right:.08em;}
.en{font-family:${FONT_EN};font-weight:700;color:#8a3a1a;text-shadow:0 1px 0 rgba(255,255,255,.75);}
.rule{height:4px;border-radius:2px;background:linear-gradient(90deg,#b8321d,rgba(255,138,61,.7),rgba(255,138,61,0));}
.card{position:absolute;z-index:5;border-radius:26px;overflow:hidden;background:#1a0a0c;
  box-shadow:0 26px 60px rgba(90,30,12,.32), 0 8px 18px rgba(90,30,12,.22);}
.card::after{content:"";position:absolute;inset:0;border-radius:26px;pointer-events:none;
  border:4px solid rgba(255,236,196,.92);box-shadow:inset 0 0 0 2px rgba(122,27,18,.55);}
.card img{display:block;width:100%;height:100%;object-fit:cover;}
.tape{position:absolute;z-index:4;border-radius:50%;background:radial-gradient(circle at 35% 35%,#ffd98f,#ff8a3d 60%,#d95525);box-shadow:0 8px 16px rgba(160,60,20,.25);}
`;

const bannerHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
${shared}
html,body{width:1920px;height:1080px}
.poster{width:1920px;height:1080px}
.ring{width:920px;height:920px;left:-360px;top:-350px}
.ring2{width:760px;height:760px;left:-280px;top:-270px}
.blob{width:980px;height:980px;right:-260px;top:70px;opacity:.75}
.lockup{left:104px;top:50%;transform:translateY(-50%);width:700px;}
.emblem{width:112px;height:112px;margin-bottom:22px;}
.cn{font-size:136px;}
.en{font-size:36px;letter-spacing:13px;margin-top:22px;}
.rule{width:520px;margin-top:30px;}
.card{right:92px;top:126px;width:1080px;height:828px;transform:rotate(1.4deg);}
.tape{right:1090px;top:82px;width:56px;height:56px;opacity:.92;}
</style></head><body><div class="poster">
<div class="blob"></div><div class="ring"></div><div class="ring2"></div><div class="speckle"></div>
<div class="lockup">${emblemSvg}<div class="cn">余火誓约</div><div class="en">EMBER VOW</div><div class="rule"></div></div>
<div class="card"><img src="${artUrl}" alt=""></div>
<div class="tape"></div>
</div></body></html>`;

const squareHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
${shared}
html,body{width:1440px;height:1440px}
.poster{width:1440px;height:1440px}
.ring{width:860px;height:860px;left:-330px;top:-330px}
.ring2{width:700px;height:700px;left:-250px;top:-250px}
.blob{width:860px;height:860px;right:-200px;top:380px;opacity:.7}
.lockup{left:0;right:0;margin:0 auto;top:84px;width:1180px;align-items:center;}
.emblem{width:104px;height:104px;margin-bottom:16px;}
.cn{font-size:138px;letter-spacing:9px;}
.en{font-size:34px;letter-spacing:14px;margin-top:18px;}
.rule{width:520px;margin-top:24px;background:linear-gradient(90deg,transparent,#b8321d 18%,rgba(255,138,61,.75) 62%,transparent);}
.card{left:50%;transform:translateX(-50%);top:524px;width:1160px;height:830px;}
.tape{left:110px;top:486px;width:52px;height:52px;opacity:.92;}
</style></head><body><div class="poster">
<div class="blob"></div><div class="ring"></div><div class="ring2"></div><div class="speckle"></div>
<div class="lockup">${emblemSvg}<div class="cn">余火誓约</div><div class="en">EMBER VOW</div><div class="rule"></div></div>
<div class="card"><img src="${artUrl}" alt=""></div>
<div class="tape"></div>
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
