#!/usr/bin/env node
/*
 * v1.2 TapTap 商店宣传图（原创像素主视觉，非截图拼贴）：
 *   release/taptap-v1.2/assets/banner-4-1920x1080.png
 *   release/taptap-v1.2/assets/square-1440.png
 * 规则：画面内唯一文字为准确游戏名「余火誓约」；无英文/标语/Logo/HUD/数字。
 * 做法：直接调用游戏自身的像素渲染器 src/render/pixel-art.js 绘制余烬行者（余烬斩）与
 * 无冠者·厄瑞波斯（二阶段·重劈蓄力），在低分辨率像素网格上合成王座大殿余烬场景，再整数倍放大；
 * 标题为同一像素网格风格的余烬渐变字层。1:1 为同场景同角色同配色的重新构图。
 * 运行：node scripts/build-v12-store-images.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'release', 'taptap-v1.2', 'assets');
const PIXEL_ART = path.join(ROOT, 'src', 'render', 'pixel-art.js');
const CHROME = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
if (!CHROME) { console.error('未找到 Chrome/Chromium'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const fileUrl = p => 'file://' + p.split(path.sep).map(encodeURIComponent).join('/');

/* 浏览器端绘制代码（以字符串注入页面） */
const sceneJs = String.raw`
(function(){
var L = window.LAYOUT;
var GW = L.gw, GH = L.gh, S = L.scale;
var cv = document.getElementById('scene');
cv.width = GW; cv.height = GH;
cv.style.width = (GW*S)+'px'; cv.style.height = (GH*S)+'px';
var ctx = cv.getContext('2d');
ctx.imageSmoothingEnabled = false;
var seed = L.seed || 7;
function rnd(){ seed = (seed*16807) % 2147483647; return (seed-1)/2147483646; }
function rect(x,y,w,h,c){ ctx.fillStyle=c; ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h)); }
function poly(pts,c){ ctx.fillStyle=c; ctx.beginPath(); ctx.moveTo(Math.round(pts[0][0]),Math.round(pts[0][1])); for(var i=1;i<pts.length;i++) ctx.lineTo(Math.round(pts[i][0]),Math.round(pts[i][1])); ctx.closePath(); ctx.fill(); }
function hex(h){ return [parseInt(h.substr(1,2),16),parseInt(h.substr(3,2),16),parseInt(h.substr(5,2),16)]; }
var BAYER=[[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]];

/* 1) 天幕：中心余烬爆光 → 外圈暖红紫，Bayer 抖动分档（像素风） */
var SKY = ['#3b1636','#5c1d3e','#86283f','#b8393a','#e0582f','#f7813a','#ffa94a','#ffcd6e','#ffe6a3','#fff6d8'].map(hex);
var img = ctx.createImageData(GW,GH);
var gx = L.glow[0], gy = L.glow[1], gr = L.glow[2];
for (var y=0;y<GH;y++) for (var x=0;x<GW;x++){
  var dx=(x-gx)/gr, dy=(y-gy)/(gr*0.82);
  var d=Math.sqrt(dx*dx+dy*dy);
  var v=Math.max(0,1-d);               // 1 at center
  v = Math.pow(v,0.85)*0.92 + (1-y/GH)*0.0 + 0.08*(y/GH);
  var f=v*(SKY.length-1);
  var i0=Math.floor(f), fr=f-i0;
  if (fr*16 > BAYER[y&3][x&3]+0.5) i0++;
  i0=Math.max(0,Math.min(SKY.length-1,i0));
  var c=SKY[i0], o=(y*GW+x)*4;
  img.data[o]=c[0]; img.data[o+1]=c[1]; img.data[o+2]=c[2]; img.data[o+3]=255;
}
ctx.putImageData(img,0,0);

var FY = L.floorY;
/* 2) 远景：大殿残垣剪影（游戏内方块式远景） */
var far = L.far || [];
far.forEach(function(b){ rect(b[0], FY-b[1], b[2], b[1], 'rgba(120,36,52,0.55)'); rect(b[0], FY-b[1], b[2], 1, 'rgba(255,190,120,0.55)'); });

/* 3) 王座（游戏内尖刺王座剪影）*/
(function(){
  var tx=L.throne[0], th=L.throne[1], tw=L.throne[2];
  var base=FY;
  var top=base-th;
  rect(tx-tw/2, top+th*0.32, tw, th*0.68, '#2a1d42');
  var spikes=5;
  for(var k=0;k<spikes;k++){
    var sx=tx-tw/2+ (k+0.5)*tw/spikes;
    var sh=th*(k===2?0.5:(k%2?0.36:0.28));
    poly([[sx-tw/spikes*0.55, top+th*0.34],[sx, top+th*0.34-sh],[sx+tw/spikes*0.55, top+th*0.34]], '#2a1d42');
    rect(sx-1, top+th*0.34-sh+3, 1, sh-3, '#4a3470');
  }
  rect(tx-tw/2, top+th*0.32, tw, 1, '#ff9a5a');
  poly([[tx-8, top+th*0.42],[tx, top+th*0.36],[tx+8, top+th*0.42],[tx, top+th*0.39]], '#f2cf7d');
  rect(tx-tw/2-5, base-th*0.3, tw+10, 5, '#7a1d2c');
  rect(tx-tw/2-5, base-th*0.3, tw+10, 1, '#e0582f');
})();

/* 4) 柱 + 垂幡（前景框景，余烬侧光） */
function pillar(x,w,lit){
  var top=L.pillarTop, h=FY-top;
  rect(x, top, w, h, '#1b1830');
  rect(x+2, top, 2, h, '#2c2950');
  rect(x+w-4, top, 1, h, '#2c2950');
  if (lit>0) rect(x+w-2, top, 2, h, '#ff8a4a'); else rect(x, top, 2, h, '#ff8a4a');
  rect(x-4, top-6, w+8, 6, '#24213c'); rect(x-4, top-6, w+8, 1, '#ffb070');
  rect(x-6, top-9, w+12, 3, '#1b1830');
  rect(x-4, FY-6, w+8, 6, '#24213c'); rect(x-4, FY-6, w+8, 1, '#ffb070');
  rect(x+1, top-4, 2, 2, '#c9a45c'); rect(x+w-3, top-4, 2, 2, '#c9a45c');
}
(L.pillars||[]).forEach(function(p){ pillar(p[0],p[1],p[2]); });
function banner(x,w,h){
  rect(x,0,w,h,'#8e1f33'); rect(x+1,0,w-2,h,'#b02a3e'); rect(x+w-3,0,2,h,'#7a1a2c');
  poly([[x,h],[x+w/2,h+w*0.55],[x+w,h]],'#8e1f33');
  poly([[x+w/2-3,h*0.55],[x+w/2,h*0.55-6],[x+w/2+3,h*0.55]],'#f2cf7d');
  rect(x+w/2-4,h*0.55,8,1,'#f2cf7d');
}
(L.banners||[]).forEach(function(b){ banner(b[0],b[1],b[2]); });

/* 5) 地面：赤毯 + 金边 + 暗石，及余烬反光 */
rect(0, FY, GW, GH-FY, '#1f0f18');
rect(0, FY, GW, 4, '#a3243a'); rect(0, FY, GW, 1, '#ff7b6b');
rect(0, FY+4, GW, 1, '#c9a45c');
for (var yy=FY+5; yy<GH; yy++){
  var a=Math.max(0, 0.55-(yy-FY)*0.03);
  ctx.fillStyle='rgba(255,140,60,'+a.toFixed(3)+')';
  var hw=GW*0.42*(1-(yy-FY)/(GH-FY+10));
  ctx.fillRect(Math.round(gx-hw), yy, Math.round(hw*2), 1);
}
for (var t2=0;t2<GW;t2+=24) rect(t2, FY+12, 12, 1, 'rgba(0,0,0,0.35)');

/* 6) 火盆 */
function brazier(x){
  rect(x-6, FY-16, 12, 16, '#1b1830'); rect(x-8, FY-18, 16, 3, '#2c2950'); rect(x-8,FY-18,16,1,'#ffb070');
  poly([[x-6,FY-18],[x-3,FY-27],[x,FY-23],[x+2,FY-31],[x+6,FY-18]],'#ff5a2a');
  poly([[x-3,FY-18],[x,FY-26],[x+3,FY-18]],'#ffd166');
  rect(x-1,FY-21,2,3,'#fff3c4');
}
(L.braziers||[]).forEach(brazier);

var PA = window.AV.PixelArt;
var P = L.player, B = L.boss;

/* 7) Boss：无冠者·厄瑞波斯 二阶段，重劈蓄力（剑举过头） */
var bossEn = { type:'boss', x:B.x, y:FY, facing:-1, animT:0.9, phase:2, hp:40, maxHp:100, encounterActive:true,
  state:'attack', attack:{ kind:'slam', t:0.52, hits:[{at:0.6}] } };
ctx.save(); ctx.beginPath(); ctx.rect(0,0,GW,FY+1); ctx.clip();
ctx.save(); ctx.translate(B.x, FY); ctx.scale(B.s, B.s); ctx.translate(-B.x, -FY);
PA.drawBoss(ctx, bossEn, {});
ctx.restore();

/* 8) 余烬斩刀光（按游戏 skill_ember 配色：外暗红 → 内亮金） */
function slash(cx, cy, R, a0, a1, width, colors, alpha){
  ctx.save(); ctx.globalCompositeOperation='lighter';
  var Ln=colors.length;
  for (var li=0; li<Ln; li++){
    var fi=li/(Ln-1);
    var th=Math.max(1, Math.round(width*(1-0.74*fi)));
    ctx.fillStyle=colors[li]; ctx.globalAlpha=alpha;
    var steps=Math.ceil(Math.abs(a1-a0)*R/Math.max(1.2, th*0.5));
    for (var k=0;k<=steps;k++){
      var q=k/steps, a=a0+(a1-a0)*q;
      var taper=Math.sin(Math.PI*Math.min(1,q*1.15))*0.85+0.15;
      var tt=Math.max(1,Math.round(th*taper));
      ctx.fillRect(Math.round(cx+Math.cos(a)*R-tt/2), Math.round(cy+Math.sin(a)*R-tt/2), tt, tt);
    }
  }
  ctx.restore();
}
var sc = P.s;
var EMB=['#b3121f','#e5484d','#ff6a2a','#ffb347','#ffd166','#fff3c4'];
slash(P.x+6*sc, FY-24*sc, P.slashR, -2.55, 0.75, P.slashW, EMB, 0.95);
slash(P.x+6*sc, FY-24*sc, P.slashR*0.78, -2.3, 0.55, Math.round(P.slashW*0.55), ['#e5484d','#ff8a3d','#ffd166','#fff3c4'], 0.6);

/* 9) 余烬行者：余烬斩残影 + 本体 */
var pose = { x:P.x, y:FY, facing:1, state:'skill', actionType:'skill', actionId:'ember_slash', actionT:0.36, actionDur:1, animT:1.3, airOffset:0 };
function drawP(px, opts){ ctx.save(); ctx.translate(px, FY); ctx.scale(sc, sc); ctx.translate(-px, -FY); var p2=Object.assign({},pose,{x:px}); PA.drawPlayer(ctx, p2, opts); ctx.restore(); }
drawP(P.x-22*sc, {ghost:true, tint:'#e5484d', alpha:0.35});
drawP(P.x-11*sc, {ghost:true, tint:'#ff8a3d', alpha:0.5});
drawP(P.x, {});
ctx.restore();
/* 9b) 前景碎石/余烬遮罩：清理 Boss 脚边易被误读为文字的零散像素 */
(function(){
  (L.rubble||[]).forEach(function(r){
    var rx=r[0], ry=r[1], rw=r[2], rh=r[3];
    // 不规则暗石底
    rect(rx+2, ry+3, rw-4, rh-4, '#2a1018');
    rect(rx+6, ry+1, rw-12, rh-2, '#34131c');
    rect(rx, ry+7, rw, rh-10, '#240e16');
    rect(rx+10, ry, rw-20, rh, '#30121a');
    // 顶部暖边
    rect(rx+8, ry+1, rw-18, 1, '#8e3a28');
    rect(rx+2, ry+4, rw-8, 1, '#6a2a22');
    // 碎石块与火星（避免成字）
    for (var i=0;i<8;i++){
      var bx=rx+4+((i*17)%Math.max(4,rw-12));
      var by=ry+4+((i*11)%Math.max(4,rh-8));
      rect(bx, by, 3, 2, i%3===0?'#4a1c20':'#3a141c');
      if (i%3===0) rect(bx+1, by, 1, 1, '#ff8a3d');
    }
    rect(rx+rw*0.35, ry+rh*0.45, 1, 1, '#ffd166');
    rect(rx+rw*0.62, ry+rh*0.6, 1, 1, '#ff9a3c');
  });
})();

/* 10) 撞击火花与上升余烬 */
(function(){
  var ix=L.impact[0], iy=L.impact[1];
  ctx.save(); ctx.globalCompositeOperation='lighter';
  for (var i=0;i<14;i++){
    var a=i/14*Math.PI*2+0.3, len=6+rnd()*14;
    for (var k=2;k<len;k++){ ctx.fillStyle=k<len*0.4?'#fff3c4':(k<len*0.7?'#ffd166':'#ff6a2a'); ctx.globalAlpha=1-k/len*0.7; ctx.fillRect(Math.round(ix+Math.cos(a)*k), Math.round(iy+Math.sin(a)*k*0.8),1,1); }
  }
  ctx.globalAlpha=1;
  rect(ix-2,iy-2,5,5,'#fff6d8'); rect(ix-4,iy,9,1,'#fff6d8'); rect(ix,iy-4,1,9,'#fff6d8');
  ctx.restore();
  var cols=['#fff3c4','#ffd166','#ffb347','#ff6a2a','#e5484d'];
  for (var e=0;e<L.embers;e++){
    var x=rnd()*GW, y=rnd()*(FY-4);
    var near = Math.hypot(x-ix,y-iy) < GW*0.3;
    if (!near && rnd()<0.55) continue;
    var s=rnd()<0.25?2:1;
    rect(x,y,s,s,cols[Math.floor(rnd()*cols.length)]);
    if (rnd()<0.3) rect(x,y+s,s,1,'rgba(255,106,42,0.6)');
  }
})();

/* 11) 暗角（四周压暗，聚焦中心） */
(function(){
  var g=ctx.createRadialGradient(gx,gy,GW*0.25,gx,gy,GW*0.75);
  g.addColorStop(0,'rgba(20,6,16,0)'); g.addColorStop(1,'rgba(20,6,16,0.45)');
  ctx.fillStyle=g; ctx.fillRect(0,0,GW,GH);
})();

document.title='done';
})();
`;

function page(layout, width, height) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;overflow:hidden;width:${width}px;height:${height}px;background:#1f0f18}
canvas{position:absolute;left:0;top:0;image-rendering:pixelated;image-rendering:crisp-edges}
#scene{filter:brightness(1.16) contrast(1.04) saturate(1.08)}
#titleText{position:absolute;z-index:5;left:0;right:0;top:${layout.title.top}px;text-align:center;white-space:nowrap;pointer-events:none;
  font-family:"Songti SC","STSong","Hiragino Sans GB",serif;font-weight:900;font-size:${layout.title.font}px;letter-spacing:.08em;line-height:1;padding-right:.08em;
  color:#fff3c4;background:linear-gradient(180deg,#fffdf0 0%,#ffe9b0 28%,#ffb54b 56%,#ea5a25 82%,#8f1e10 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;
  -webkit-text-stroke:6px #260707;filter:drop-shadow(0 6px 0 #1a0404) drop-shadow(0 0 16px rgba(255,140,60,.7)) drop-shadow(0 0 48px rgba(255,90,30,.45));}
#glowfx{position:absolute;inset:0;pointer-events:none;mix-blend-mode:screen;
  background:radial-gradient(ellipse ${layout.bloom[2]}px ${Math.round(layout.bloom[2]*0.75)}px at ${layout.bloom[0]}px ${layout.bloom[1]}px,rgba(255,200,120,.38),rgba(255,140,60,.12) 50%,rgba(0,0,0,0) 75%)}
</style></head><body>
<canvas id="scene"></canvas><div id="glowfx"></div><div id="titleText">余火誓约</div>
<script>window.LAYOUT=${JSON.stringify(layout)};</script>
<script src="${fileUrl(PIXEL_ART)}"></script>
<script>${sceneJs}</script>
</body></html>`;
}

/* 16:9：320×180 像素网格 ×6 */
const bannerLayout = {
  gw: 320, gh: 180, scale: 6, seed: 11, floorY: 156,
  glow: [196, 92, 150], bloom: [1180, 560, 820],
  far: [[0, 46, 34], [30, 62, 28], [250, 58, 30], [282, 44, 40]],
  throne: [236, 120, 74],
  pillarTop: 18, pillars: [[8, 18, 1], [292, 18, -1]],
  banners: [[44, 16, 34], [262, 16, 30]],
  braziers: [52, 280],
  player: { x: 128, s: 1.55, slashR: 70, slashW: 14 },
  boss: { x: 228, s: 1.35 },
  impact: [188, 106],
  rubble: [[236, 136, 44, 22]],
  embers: 260,
  title: { font: 178, top: 34 }
};
/* 1:1：240×240 像素网格 ×6（同场景同角色重新构图） */
const squareLayout = {
  gw: 240, gh: 240, scale: 6, seed: 23, floorY: 212,
  glow: [128, 150, 140], bloom: [770, 880, 760],
  far: [[0, 60, 26], [214, 56, 26]],
  throne: [170, 128, 64],
  pillarTop: 70, pillars: [[4, 14, 1], [222, 14, -1]],
  banners: [[30, 14, 30], [196, 14, 28]],
  braziers: [36, 206],
  player: { x: 74, s: 1.45, slashR: 64, slashW: 13 },
  boss: { x: 168, s: 1.3 },
  impact: [126, 156],
  rubble: [[178, 190, 40, 22]],
  embers: 240,
  title: { font: 164, top: 56 }
};

function render(html, width, height, outName) {
  const tmp = path.join(os.tmpdir(), 'ashen-v12-store-' + outName.replace(/[^a-z0-9]/gi, '_') + '.html');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-v12-store-chrome-'));
  fs.writeFileSync(tmp, html);
  const out = path.join(OUT, outName);
  fs.rmSync(out, { force: true });
  try {
    execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--allow-file-access-from-files', '--force-device-scale-factor=1', '--virtual-time-budget=3000', '--user-data-dir=' + profile, '--window-size=' + width + ',' + height, '--screenshot=' + out, fileUrl(tmp)], { stdio: 'ignore' });
  } finally {
    if (!process.env.KEEP_HTML) { try { fs.rmSync(tmp, { force: true }); } catch (e) {} }
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  }
  console.log(outName, fs.statSync(out).size, 'bytes');
}
render(page(bannerLayout, 1920, 1080), 1920, 1080, 'banner-4-1920x1080.png');
render(page(squareLayout, 1440, 1440), 1440, 1440, 'square-1440.png');
