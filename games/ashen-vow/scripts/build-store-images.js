#!/usr/bin/env node
/*
 * 生成 TapTap 商店图片素材（全部基于真实游戏画面与自制像素资源）：
 *   release/taptap-store/assets/icon-512.png            512×512
 *   release/taptap-store/assets/banner-4-1920x1080.png  1920×1080（16:9，<4MB）
 *   release/taptap-store/assets/square-1440.png         1440×1440（1:1，可选）
 * 运行：node scripts/build-store-images.js（需要本机 Chrome headless）
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const STORE = path.join(ROOT, 'release', 'taptap-store');
const SHOTS = path.join(STORE, 'screenshots');
const OUT = path.join(STORE, 'assets');
const CHROME = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
if (!CHROME) { console.error('未找到 Chrome/Chromium'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const fileUrl = p => 'file://' + p.split(path.sep).map(encodeURIComponent).join('/');
const bg = fileUrl(path.join(SHOTS, 'store-05-boss-phase2.png'));
const bgAlt = fileUrl(path.join(SHOTS, 'store-04-boss-phase1.png'));
const artBanner = fileUrl(path.join(STORE, 'art', 'art-boss-idle-1920x1080.png'));
const artSquare = fileUrl(path.join(STORE, 'art', 'art-boss-1440.png'));

const FONT_CN = "'Songti SC','STSong','PingFang SC','Hiragino Sans GB',serif";
const FONT_SANS = "'PingFang SC','Hiragino Sans GB','Helvetica Neue',sans-serif";

const iconHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;width:512px;height:512px;overflow:hidden;background:#070812}
.icon{position:relative;width:512px;height:512px;overflow:hidden;font-family:${FONT_CN};}
.bg{position:absolute;inset:0;background:url("${bg}") center/cover no-repeat;filter:saturate(1.12) contrast(1.06) brightness(.72);}
.veil{position:absolute;inset:0;background:radial-gradient(circle at 50% 36%, rgba(255,150,60,.20), transparent 56%), linear-gradient(180deg, rgba(7,8,18,.18) 0%, rgba(7,8,18,.72) 64%, rgba(7,8,18,.94) 100%);}
.frame{position:absolute;inset:15px;border:2px solid rgba(255,209,102,.62);box-shadow:inset 0 0 0 2px rgba(7,8,18,.62), inset 0 0 30px rgba(0,0,0,.55);}
.spark{position:absolute;border-radius:50%;background:#ffb347;box-shadow:0 0 14px 4px rgba(255,150,60,.55);opacity:.85;}
.glyph{position:absolute;left:0;right:0;top:142px;text-align:center;font-size:170px;font-weight:900;letter-spacing:10px;line-height:1;color:#ffd166;background:linear-gradient(180deg,#fff6d6 0%,#ffc35c 45%,#ff7a33 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;filter:drop-shadow(0 5px 0 #3a1208) drop-shadow(0 0 20px rgba(255,125,55,.6));}
.en{position:absolute;left:0;right:0;top:348px;text-align:center;font-family:Georgia,'Times New Roman',serif;font-size:27px;letter-spacing:6px;color:#f7e7ca;text-shadow:0 2px 0 #1a0d0a,0 0 12px rgba(255,180,80,.45);}
.tag{position:absolute;left:0;right:0;top:397px;text-align:center;font-family:${FONT_SANS};font-size:15px;letter-spacing:5px;color:#c7bdd3;text-shadow:0 1px 2px #000;}
.line{position:absolute;left:154px;right:154px;bottom:66px;height:1px;background:linear-gradient(90deg,transparent,rgba(255,209,102,.7),transparent);}
.studio{position:absolute;left:0;right:0;bottom:38px;text-align:center;font-family:${FONT_SANS};font-size:12px;letter-spacing:4px;color:#9d93ab;}
</style></head><body><div class="icon">
<div class="bg"></div><div class="veil"></div><div class="frame"></div>
<div class="spark" style="left:96px;top:118px;width:5px;height:5px"></div>
<div class="spark" style="left:410px;top:160px;width:4px;height:4px"></div>
<div class="spark" style="left:128px;top:336px;width:3px;height:3px;opacity:.6"></div>
<div class="spark" style="left:382px;top:322px;width:3px;height:3px;opacity:.6"></div>
<div class="glyph">烬誓</div>
<div class="en">ASHEN VOW</div>
<div class="tag">余火将熄 · 誓约未冷</div>
<div class="line"></div><div class="studio">橘星工作室 · TAPTAP H5</div>
</div></body></html>`;

const bannerHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;width:1920px;height:1080px;overflow:hidden;background:#070812}
.banner{position:relative;width:1920px;height:1080px;overflow:hidden;font-family:${FONT_CN};}
.bg{position:absolute;inset:0;background:url("${artBanner}") center/cover no-repeat;filter:saturate(1.12) contrast(1.05);}
.shade{position:absolute;inset:0;background:linear-gradient(90deg, rgba(6,7,16,.98) 0%, rgba(6,7,16,.94) 32%, rgba(6,7,16,.58) 54%, rgba(6,7,16,.06) 80%, rgba(6,7,16,.22) 100%);}
.vignette{position:absolute;inset:0;background:radial-gradient(ellipse at 70% 46%, transparent 30%, rgba(4,4,10,.62) 100%);}
.ring{position:absolute;left:-220px;top:-60px;width:1180px;height:1180px;border-radius:50%;border:2px solid rgba(255,196,104,.22);box-shadow:0 0 90px rgba(255,124,44,.14), inset 0 0 110px rgba(255,124,44,.12);}
.ring2{position:absolute;left:-90px;top:70px;width:900px;height:900px;border-radius:50%;border:1px solid rgba(255,196,104,.16);}
.embers{position:absolute;inset:0;background:
 radial-gradient(circle at 12% 22%, rgba(255,180,90,.85) 0 2px, transparent 3px),
 radial-gradient(circle at 26% 74%, rgba(255,150,70,.7) 0 2px, transparent 3px),
 radial-gradient(circle at 40% 18%, rgba(255,200,120,.7) 0 1.5px, transparent 3px),
 radial-gradient(circle at 8% 62%, rgba(255,150,70,.7) 0 2.5px, transparent 4px),
 radial-gradient(circle at 34% 44%, rgba(255,190,100,.55) 0 1.5px, transparent 3px),
 radial-gradient(circle at 17% 86%, rgba(255,140,60,.55) 0 2px, transparent 4px),
 radial-gradient(circle at 47% 66%, rgba(255,190,100,.45) 0 1.5px, transparent 3px);}
.copy{position:absolute;left:126px;top:292px;color:#fff;}
.logo{font-size:238px;font-weight:900;letter-spacing:16px;line-height:1;color:#ffd166;background:linear-gradient(180deg,#fff6d6 0%,#ffc35c 46%,#ff7a33 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;filter:drop-shadow(0 9px 0 #33110a) drop-shadow(0 0 38px rgba(255,120,45,.6));}
.en{font-family:Georgia,'Times New Roman',serif;font-size:60px;letter-spacing:22px;color:#f7e7ca;margin-top:36px;text-shadow:0 3px 0 #1a0d0a,0 0 18px rgba(255,180,80,.4);}
.rule{width:600px;height:2px;margin-top:48px;background:linear-gradient(90deg,rgba(255,209,102,.9),rgba(255,209,102,.22),rgba(255,209,102,0));}
.diamond{position:absolute;left:660px;top:456px;width:16px;height:16px;background:#ffcf7a;transform:rotate(45deg);box-shadow:0 0 18px rgba(255,180,80,.7);}
.frame{position:absolute;inset:24px;border:1px solid rgba(255,209,102,.26);pointer-events:none;}
.corner{position:absolute;width:74px;height:74px;border-color:rgba(255,209,102,.65);border-style:solid;}
.c1{left:24px;top:24px;border-width:3px 0 0 3px;}
.c2{right:24px;top:24px;border-width:3px 3px 0 0;}
.c3{left:24px;bottom:24px;border-width:0 0 3px 3px;}
.c4{right:24px;bottom:24px;border-width:0 3px 3px 0;}
</style></head><body><div class="banner">
<div class="bg"></div><div class="shade"></div><div class="vignette"></div>
<div class="ring"></div><div class="ring2"></div><div class="embers"></div>
<div class="copy"><div class="logo">烬誓</div><div class="en">ASHEN VOW</div><div class="rule"></div></div>
<div class="diamond"></div>
<div class="frame"></div><div class="corner c1"></div><div class="corner c2"></div><div class="corner c3"></div><div class="corner c4"></div>
</div></body></html>`;

const squareHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;width:1440px;height:1440px;overflow:hidden;background:#070812}
.square{position:relative;width:1440px;height:1440px;overflow:hidden;font-family:${FONT_CN};}
.bg{position:absolute;inset:0;background:url("${artSquare}") center/cover no-repeat;filter:saturate(1.08) contrast(1.05) brightness(.8);}
.veil{position:absolute;inset:0;background:radial-gradient(circle at 50% 42%, rgba(255,140,55,.18), transparent 55%), linear-gradient(180deg, rgba(6,7,16,.42) 0%, rgba(6,7,16,.76) 58%, rgba(6,7,16,.96) 100%);}
.frame{position:absolute;inset:34px;border:2px solid rgba(255,209,102,.42);}
.copy{position:absolute;left:0;right:0;top:500px;text-align:center;color:#fff;}
.logo{font-size:330px;font-weight:900;letter-spacing:22px;line-height:1;color:#ffd166;background:linear-gradient(180deg,#fff6d6 0%,#ffc35c 46%,#ff7a33 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;filter:drop-shadow(0 10px 0 #33110a) drop-shadow(0 0 46px rgba(255,120,45,.55));}
.en{font-family:Georgia,serif;font-size:64px;letter-spacing:22px;color:#f7e7ca;margin-top:36px;text-shadow:0 3px 0 #1a0d0a,0 0 18px rgba(255,180,80,.35);}
.rule{width:520px;height:2px;margin:52px auto 0;background:linear-gradient(90deg,transparent,rgba(255,209,102,.85),transparent);}
</style></head><body><div class="square">
<div class="bg"></div><div class="veil"></div><div class="frame"></div>
<div class="copy"><div class="logo">烬誓</div><div class="en">ASHEN VOW</div><div class="rule"></div></div>
</div></body></html>`;

function render(html, width, height, outName) {
  const tmp = path.join(os.tmpdir(), 'ashen-store-asset-' + outName.replace(/[^a-z0-9]/gi, '_') + '.html');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-store-chrome-'));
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
render(iconHtml, 512, 512, 'icon-512.png');
render(bannerHtml, 1920, 1080, 'banner-4-1920x1080.png');
render(squareHtml, 1440, 1440, 'square-1440.png');
