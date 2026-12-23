#!/usr/bin/env node
/*
 * v1.2 TapTap 商店宣传图（原创排版主视觉，非截图直出）：
 *   release/taptap-v1.2/assets/banner-4-1920x1080.png
 *   release/taptap-v1.2/assets/square-1440.png
 * 规则依据：TapTap 官方素材规则——仅出现完整准确游戏标题（无英文翻译/额外文案/自造 Logo）；
 * 以游戏真实角色与玩法瞬间（余烬行者 vs 无冠者二阶段 + 余烬斩）构成主视觉；不使用完整截图贴字。
 * 角色由游戏内 AV.PixelArt（真实像素美术）直接绘制；背景/特效为本地程序化绘制。
 * 运行：node scripts/build-v12-store-images.js（需本机 Chrome headless）
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const OUT_ROOT = path.join(ROOT, 'release', 'taptap-v1.2');
const OUT = path.join(OUT_ROOT, 'assets');
const PIXEL_ART = path.join(ROOT, 'src', 'render', 'pixel-art.js');
const CHROME = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
if (!CHROME) { console.error('未找到 Chrome/Chromium'); process.exit(1); }
if (!fs.existsSync(PIXEL_ART)) { console.error('缺少 pixel-art.js'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });

function html(cfg) {
  const { W, H, heroX, heroGround, heroScale, bossX, bossGround, bossScale, sunX, sunY, sunR, titleTop, titleSize } = cfg;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;overflow:hidden;background:#1a0508}
canvas{display:block}
.title{position:absolute;left:0;right:0;top:${titleTop}px;text-align:center;z-index:10;
  font-family:"Songti SC","STSong","Hiragino Sans GB",serif;font-weight:900;font-size:${titleSize}px;letter-spacing:.10em;line-height:1;
  color:#3a0a08;
  background:linear-gradient(180deg,#5c100c 0%,#8c1f14 42%,#c23a1c 72%,#e8622a 100%);
  -webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;
  filter:drop-shadow(0 3px 0 rgba(255,246,224,.95)) drop-shadow(0 7px 0 rgba(70,10,6,.55)) drop-shadow(0 12px 24px rgba(90,20,10,.35));
  padding-right:.10em;}
.rule{position:absolute;left:50%;top:${titleTop + titleSize + 26}px;transform:translateX(-50%);width:${Math.round(titleSize * 3.6)}px;height:6px;border-radius:3px;z-index:10;
  background:linear-gradient(90deg,transparent,#b22b17 16%,#ffb347 50%,#b22b17 84%,transparent);box-shadow:0 2px 0 rgba(255,246,224,.75);}
</style></head><body>
<canvas id="c" width="${W}" height="${H}"></canvas>
<div class="title">余火誓约</div><div class="rule"></div>
<script src="pixel-art.js"></script>
<script>
(function(){
  var W=${W}, H=${H};
  var ctx=document.getElementById('c').getContext('2d');
  ctx.imageSmoothingEnabled=false;
  // ---------- 天空 / 余烬落日 ----------
  var sky=ctx.createLinearGradient(0,0,0,H);
  sky.addColorStop(0,'#ffe9cc'); sky.addColorStop(0.34,'#ffcf9a'); sky.addColorStop(0.62,'#ff9a5c'); sky.addColorStop(0.82,'#b83a22'); sky.addColorStop(1,'#3a0d10');
  ctx.fillStyle=sky; ctx.fillRect(0,0,W,H);
  // 落日/王冠光环
  var halo=ctx.createRadialGradient(${sunX},${sunY},${Math.round(sunR*0.12)},${sunX},${sunY},${Math.round(sunR*1.5)});
  halo.addColorStop(0,'rgba(255,250,232,.96)'); halo.addColorStop(0.32,'rgba(255,214,140,.82)'); halo.addColorStop(0.62,'rgba(255,150,70,.32)'); halo.addColorStop(1,'rgba(255,120,50,0)');
  ctx.fillStyle=halo; ctx.beginPath(); ctx.arc(${sunX},${sunY},${Math.round(sunR*1.5)},0,Math.PI*2); ctx.fill();
  ctx.strokeStyle='rgba(255,244,214,.5)'; ctx.lineWidth=3; ctx.beginPath(); ctx.arc(${sunX},${sunY},${Math.round(sunR*0.86)},0,Math.PI*2); ctx.stroke();
  ctx.strokeStyle='rgba(255,244,214,.3)'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(${sunX},${sunY},${Math.round(sunR*1.08)},0,Math.PI*2); ctx.stroke();
  // 光柱
  ctx.save(); ctx.globalCompositeOperation='lighter';
  for(var r=0;r<7;r++){
    var ang=-Math.PI*0.86+r*0.24;
    ctx.fillStyle='rgba(255,236,190,'+(0.05+0.02*(r%2))+')';
    ctx.beginPath(); ctx.moveTo(${sunX},${sunY});
    ctx.lineTo(${sunX}+Math.cos(ang)*W*1.35, ${sunY}+Math.sin(ang)*H*1.35);
    ctx.lineTo(${sunX}+Math.cos(ang+0.055)*W*1.35, ${sunY}+Math.sin(ang+0.055)*H*1.35);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // 远处王座/尖塔剪影
  ctx.fillStyle='rgba(74,14,20,.55)';
  ctx.beginPath();
  var baseY=H*0.72;
  ctx.moveTo(0,baseY);
  var towers=[[0.02,0.66,0.07,0.22],[0.10,0.78,0.05,0.16],[0.17,0.70,0.08,0.26],[0.26,0.82,0.06,0.14],[0.74,0.82,0.06,0.14],[0.82,0.68,0.08,0.28],[0.90,0.77,0.05,0.18],[0.97,0.64,0.07,0.24]];
  for(var i=0;i<towers.length;i++){
    var tx=towers[i][0]*W, tw=towers[i][2]*W, tt=towers[i][1]*H, bh=baseY-tt;
    ctx.lineTo(tx, baseY); ctx.lineTo(tx, tt+bh*0.18); ctx.lineTo(tx+tw/2, tt); ctx.lineTo(tx+tw, tt+bh*0.18); ctx.lineTo(tx+tw, baseY);
  }
  ctx.lineTo(W,baseY); ctx.lineTo(W,H); ctx.lineTo(0,H); ctx.closePath(); ctx.fill();
  // 中景王座剪影（Boss 身后）
  ctx.fillStyle='rgba(54,9,14,.72)';
  var chX=${bossX-40}, chY=${bossGround}, cw=450, ch=620;
  ctx.beginPath();
  ctx.moveTo(chX-cw*0.5,chY);
  ctx.lineTo(chX-cw*0.42,chY-ch*0.45); ctx.lineTo(chX-cw*0.30,chY-ch*0.62);
  ctx.lineTo(chX-cw*0.30,chY-ch*0.78); ctx.lineTo(chX-cw*0.18,chY-ch*0.86);
  ctx.lineTo(chX,chY-ch*0.98); ctx.lineTo(chX+cw*0.18,chY-ch*0.86);
  ctx.lineTo(chX+cw*0.30,chY-ch*0.78); ctx.lineTo(chX+cw*0.30,chY-ch*0.62);
  ctx.lineTo(chX+cw*0.42,chY-ch*0.45); ctx.lineTo(chX+cw*0.5,chY);
  ctx.closePath(); ctx.fill();
  // 地面
  var ground=ctx.createLinearGradient(0,H*0.68,0,H);
  ground.addColorStop(0,'rgba(128,36,22,0)'); ground.addColorStop(0.18,'rgba(94,24,18,.88)'); ground.addColorStop(1,'#3c0d12');
  ctx.fillStyle=ground; ctx.fillRect(0,H*0.68,W,H*0.32);
  // 地面余烬裂纹
  ctx.save(); ctx.strokeStyle='rgba(255,150,70,.55)'; ctx.lineWidth=3; ctx.lineCap='round';
  for(var k=0;k<9;k++){ var gx=(k/9)*W+((k*37)%53); ctx.beginPath(); ctx.moveTo(gx,H*0.84); ctx.lineTo(gx+60,H*0.80); ctx.lineTo(gx+130,H*0.875); ctx.stroke(); }
  ctx.restore();
  // 余烬粒子
  var embers=[[0.08,0.30],[0.15,0.55],[0.24,0.22],[0.33,0.64],[0.42,0.18],[0.55,0.30],[0.64,0.16],[0.73,0.42],[0.82,0.26],[0.90,0.52],[0.12,0.72],[0.48,0.56],[0.68,0.70],[0.28,0.42],[0.58,0.76],[0.94,0.32]];
  for(var e=0;e<embers.length;e++){
    var ex=embers[e][0]*W, ey=embers[e][1]*H, es=(e%4===0?5:(e%2?3:4));
    ctx.fillStyle=e%3===0?'rgba(255,248,224,.95)':(e%2?'rgba(255,190,105,.9)':'rgba(255,138,61,.9)');
    ctx.beginPath(); ctx.arc(ex,ey,es,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='rgba(255,120,50,.18)'; ctx.beginPath(); ctx.arc(ex,ey,es*3.2,0,Math.PI*2); ctx.fill();
  }
  // 角色脚下阴影
  ctx.fillStyle='rgba(30,4,6,.5)'; ctx.beginPath(); ctx.ellipse(${heroX},${heroGround},220,34,0,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(${bossX},${bossGround},300,42,0,0,Math.PI*2); ctx.fill();
  // ---------- Boss：无冠者·厄瑞波斯（二阶段咆哮） ----------
  ctx.save(); ctx.translate(${bossX},${bossGround}); ctx.scale(${bossScale},${bossScale});
  AV.PixelArt.drawBoss(ctx, {x:0,y:0,type:'boss',facing:-1,state:'roar',phase:2,hp:120,maxHp:400,animT:1.35,attack:null,dead:false}, {});
  ctx.restore();
  // Boss 暗红气场
  ctx.save(); ctx.globalCompositeOperation='lighter';
  var aura=ctx.createRadialGradient(${bossX-30},${bossGround-330},60,${bossX-30},${bossGround-330},${bossScale*62});
  aura.addColorStop(0,'rgba(255,120,70,.20)'); aura.addColorStop(0.55,'rgba(229,72,77,.14)'); aura.addColorStop(1,'rgba(229,72,77,0)');
  ctx.fillStyle=aura; ctx.beginPath(); ctx.arc(${bossX-30},${bossGround-330},${bossScale*62},0,Math.PI*2); ctx.fill();
  ctx.restore();
  // ---------- 余烬斩：巨型弧光（真实战技特效风格） ----------
  ctx.save(); ctx.globalCompositeOperation='lighter'; ctx.lineCap='round';
  var ax0=${heroX + 70}, ay0=${heroGround - heroScale * 33}, ax1=${bossX - 180}, ay1=${bossGround - bossScale * 44};
  var cpx=(ax0+ax1)/2-40, cpy=Math.min(ay0,ay1)-150;
  var slashGrad=ctx.createLinearGradient(ax0,ay0,ax1,ay1);
  slashGrad.addColorStop(0,'rgba(255,246,200,0)'); slashGrad.addColorStop(0.18,'rgba(255,214,102,.9)'); slashGrad.addColorStop(0.55,'rgba(255,138,61,.95)'); slashGrad.addColorStop(1,'rgba(229,72,77,0)');
  var widths=[124,82,44,15], alphas=[0.24,0.4,0.7,1];
  for(var w=0;w<widths.length;w++){
    ctx.globalAlpha=alphas[w]; ctx.strokeStyle=slashGrad; ctx.lineWidth=widths[w];
    ctx.beginPath(); ctx.moveTo(ax0,ay0); ctx.quadraticCurveTo(cpx,cpy,ax1,ay1); ctx.stroke();
  }
  // 弧光高光粒子
  for(var p=0;p<26;p++){
    var tt=p/25; var qx=(1-tt)*(1-tt)*ax0+2*(1-tt)*tt*cpx+tt*tt*ax1;
    var qy=(1-tt)*(1-tt)*ay0+2*(1-tt)*tt*cpy+tt*tt*ay1;
    var off=Math.sin(p*12.9898)*34; qx+=off*0.4; qy+=off;
    ctx.globalAlpha=0.5+0.4*Math.sin(p*1.7); ctx.fillStyle=p%3===0?'#fff8e0':(p%2?'#ffd166':'#ff8a3d');
    ctx.beginPath(); ctx.arc(qx,qy,2+(p%4),0,Math.PI*2); ctx.fill();
  }
  ctx.restore();
  // ---------- 玩家：余烬行者（余烬斩挥砍瞬间） ----------
  ctx.save(); ctx.translate(${heroX},${heroGround}); ctx.scale(${heroScale},${heroScale});
  AV.PixelArt.drawPlayer(ctx, {x:0,y:0,facing:1,state:'skill',actionType:'skill',actionId:'ember_slash',actionT:0.16,actionDur:0.30,animT:1.2,guardFlash:0,parryActive:false,reviving:false,invulnerable:false,hitstun:false,warmth:false,burst:false,aegis:false,cold:false}, {});
  ctx.restore();
  // 暖色前景光晕/暗角
  var vg=ctx.createRadialGradient(W*0.5,H*0.48,Math.min(W,H)*0.35,W*0.5,H*0.5,Math.max(W,H)*0.78);
  vg.addColorStop(0,'rgba(30,4,8,0)'); vg.addColorStop(1,'rgba(24,3,6,.22)');
  ctx.fillStyle=vg; ctx.fillRect(0,0,W,H);
})();
</script></body></html>`;
}

function render(cfg, outName) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-v12-keyart-'));
  fs.copyFileSync(PIXEL_ART, path.join(tmpDir, 'pixel-art.js'));
  const tmpHtml = path.join(tmpDir, 'index.html');
  fs.writeFileSync(tmpHtml, html(cfg));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-v12-keyart-chrome-'));
  const out = path.join(OUT, outName);
  fs.rmSync(out, { force: true });
  const fileUrl = 'file://' + tmpHtml.split(path.sep).map(encodeURIComponent).join('/');
  try {
    execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--allow-file-access-from-files', '--force-device-scale-factor=1', '--user-data-dir=' + profile, '--window-size=' + cfg.W + ',' + cfg.H, '--screenshot=' + out, fileUrl], { stdio: 'ignore' });
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  }
  console.log(outName, fs.statSync(out).size, 'bytes');
}

const banner = { W: 1920, H: 1080, heroX: 490, heroGround: 790, heroScale: 8, bossX: 1480, bossGround: 830, bossScale: 7, sunX: 1420, sunY: 360, sunR: 240, titleTop: 42, titleSize: 160 };
const square = { W: 1440, H: 1440, heroX: 360, heroGround: 1120, heroScale: 8, bossX: 1030, bossGround: 1150, bossScale: 7, sunX: 1020, sunY: 560, sunR: 220, titleTop: 64, titleSize: 164 };
render(banner, 'banner-4-1920x1080.png');
render(square, 'square-1440.png');
