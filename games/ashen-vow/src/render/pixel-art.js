/*
 * 自绘像素美术：玩家（余烬行者）、烬骸、投火侍从、灰铠哨兵、无冠者·厄瑞波斯。
 * 全部以低分辨率世界坐标程序化绘制（不加载图片），支持幽灵残影单色重绘与受击白闪。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function R(v) { return Math.round(v); }
  function rect(ctx, x, y, w, h, c) {
    if (w <= 0 || h <= 0) return;
    ctx.fillStyle = c;
    ctx.fillRect(R(x), R(y), Math.max(1, R(w)), Math.max(1, R(h)));
  }
  function poly(ctx, pts, c) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(R(pts[0][0]), R(pts[0][1]));
    for (var i = 1; i < pts.length; i++) ctx.lineTo(R(pts[i][0]), R(pts[i][1]));
    ctx.closePath();
    ctx.fill();
  }
  function makeGhost(base, tint) {
    var out = {};
    for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = tint;
    return out;
  }
  function makeFlash(base) {
    var out = {};
    for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = (k === 'ember' || k === 'eye' || k === 'gold') ? '#fff3c4' : '#ffffff';
    return out;
  }
  function mix(a, b, t) { return t <= 0 ? a : (t >= 1 ? b : (t < 0.5 ? a : b)); }

  /* =====================================================================
   * 玩家：余烬行者
   * ===================================================================== */
  var PLAYER_PAL = {
    cloakDark: '#201d3a', cloak: '#35315a', cloakLight: '#55507f',
    armorDark: '#3a3d52', armor: '#7a8098', armorLight: '#c3c9d8',
    leather: '#3b2c2b', leatherLight: '#6b4c3f', boot: '#231f24',
    gold: '#c9a45c', ember: '#ff9a3c', emberHot: '#ffe9b0', eye: '#ffd166',
    scarf: '#c8404b', scarfLight: '#ff7b6b',
    blade: '#c9d2e0', bladeDim: '#7b859c', bladeGlow: '#ffb347',
    flask: '#8ef0a4', flaskGlass: '#d6ffe2', outline: '#0c0c14'
  };

  function drawSword(ctx, hx, hy, angle, pal, opts) {
    opts = opts || {};
    ctx.save();
    ctx.translate(R(hx), R(hy));
    ctx.rotate(angle);
    // 握柄与配重
    rect(ctx, -7, -1, 2, 2, pal.gold);
    rect(ctx, -5, -1, 5, 2, pal.leather);
    rect(ctx, -1, -4, 2, 8, pal.gold);
    // 剑身（像素阶梯剑尖）
    rect(ctx, 1, -2, 19, 4, pal.blade);
    rect(ctx, 20, -1, 4, 2, pal.blade);
    rect(ctx, 24, 0, 2, 1, pal.blade);
    rect(ctx, 2, -2, 18, 1, pal.armorLight || pal.blade);
    rect(ctx, 2, 1, 17, 1, opts.glow ? pal.emberHot || pal.ember : pal.bladeGlow || pal.bladeDim);
    if (opts.glow) {
      rect(ctx, 1, -1, 21, 1, pal.emberHot || pal.ember);
      rect(ctx, 8, 1, 12, 1, pal.ember);
      if (opts.strong) {
        rect(ctx, 26, -1, 3, 1, pal.emberHot || pal.ember);
        rect(ctx, 16, -3, 4, 1, pal.emberHot || pal.ember);
      }
    }
    ctx.restore();
  }

  function playerPoseCalc(pose) {
    var st = pose.state, at = pose.actionType, aid = pose.actionId;
    var p = clamp((pose.actionT || 0) / (pose.actionDur || 0.3), 0, 1);
    var t = pose.animT || 0;
    var o = { crouch: 0, lean: 0, swordAngle: 0.9, handDX: 7, handDY: -8, glow: 0, strong: false, legMode: 'stand', bob: 0, cloakBase: 1.6, armUp: false, dead: false };
    if (st === 'idle') {
      o.bob = Math.round(Math.sin(t * 2.3) * 1);
      o.crouch = 0;
      o.swordAngle = 0.95 + Math.sin(t * 1.8) * 0.03;
    } else if (st === 'run') {
      o.legMode = 'run';
      o.bob = Math.abs(Math.sin(t * 13)) * 1.6;
      o.lean = 2;
      o.cloakBase = 5;
      o.swordAngle = 0.7;
    } else if (st === 'attack') {
      o.cloakBase = 3.5;
      o.lean = 3;
      if (aid === 'light2') {
        if (p < 0.3) o.swordAngle = lerp(0.9, 1.35, p / 0.3);
        else if (p < 0.58) o.swordAngle = lerp(1.35, -1.45, (p - 0.3) / 0.28);
        else o.swordAngle = lerp(-1.45, 0.82, (p - 0.58) / 0.42);
        o.glow = p > 0.26 && p < 0.68 ? 1 : 0.4;
        o.lean = p > 0.3 && p < 0.62 ? 4 : 2;
      } else if (aid === 'heavy') {
        var hw = 0.47;
        if (p < hw) {
          o.swordAngle = lerp(0.8, -2.35, p / hw);
          o.lean = -2;
          o.glow = 0.8;
          o.strong = p > 0.34;
          o.handDY = -10;
        } else if (p < hw + 0.16) {
          o.swordAngle = lerp(-2.35, 0.95, (p - hw) / 0.16);
          o.lean = 6; o.glow = 1; o.strong = true;
        } else {
          o.swordAngle = lerp(0.95, 0.78, (p - hw - 0.16) / (1 - hw - 0.16));
          o.lean = 4; o.glow = 0.35;
        }
      } else {
        // light1 / light3
        var w = aid === 'light3' ? 0.34 : 0.28;
        if (aid === 'light3') {
          if (p < w) { o.swordAngle = lerp(0.8, -2.2, p / w); o.lean = -1; o.glow = 0.7; o.handDY = -10; }
          else if (p < w + 0.19) { o.swordAngle = lerp(-2.2, 0.95, (p - w) / 0.19); o.lean = 5; o.glow = 1; }
          else { o.swordAngle = lerp(0.95, 0.8, (p - w - 0.19) / (1 - w - 0.19)); o.lean = 3; }
        } else {
          if (p < w) { o.swordAngle = lerp(0.9, -1.85, p / w); o.glow = 0.5; }
          else if (p < w + 0.2) { o.swordAngle = lerp(-1.85, 0.95, (p - w) / 0.2); o.lean = 5; o.glow = 0.9; }
          else { o.swordAngle = lerp(0.95, 0.8, (p - w - 0.2) / (1 - w - 0.2)); o.lean = 3; o.glow = 0.3; }
        }
      }
    } else if (st === 'dodge') {
      o.crouch = 6; o.lean = 5; o.legMode = 'tuck'; o.cloakBase = 9; o.swordAngle = 2.55; o.handDX = 3; o.handDY = -5; o.bob = 1;
      o.glow = 0.4;
    } else if (st === 'guard') {
      o.crouch = 2; o.lean = 1; o.swordAngle = -1.12; o.handDX = 8; o.handDY = -9; o.cloakBase = 2.5;
      if (pose.parryActive) { o.glow = 1; o.strong = true; }
    } else if (st === 'hitstun') {
      o.lean = -4; o.swordAngle = 1.25; o.bob = 1; o.cloakBase = 2; o.crouch = 1;
    } else if (st === 'heal') {
      o.swordAngle = 1.08; o.armUp = true; o.cloakBase = 2;
    } else if (st === 'skill') {
      o.cloakBase = 4.5;
      if (aid === 'ember_slash') {
        if (p < 0.2) { o.swordAngle = -1.6; o.lean = 1; o.glow = 0.8; o.strong = true; }
        else if (p < 0.48) { o.swordAngle = lerp(-1.55, 0.95, (p - 0.2) / 0.28); o.lean = 6; o.glow = 1; o.strong = true; }
        else { o.swordAngle = lerp(0.95, 0.8, (p - 0.48) / 0.52); o.lean = 4; o.glow = 0.4; }
      } else if (aid === 'shadow_raid') {
        o.crouch = 3; o.lean = 4; o.swordAngle = 0.55 + Math.sin(p * Math.PI * 6 + 0.6) * 1.35; o.glow = 1; o.strong = true; o.cloakBase = 7;
      } else if (aid === 'skyfall') {
        if (pose.airOffset > 0.5 || (pose.actionT || 0) < 0.3) {
          o.crouch = 4; o.legMode = 'tuck'; o.armUp = true; o.swordAngle = -2.25; o.handDY = -12; o.glow = 1; o.strong = true; o.cloakBase = 5;
        } else {
          o.crouch = 7; o.legMode = 'tuck'; o.lean = 4; o.swordAngle = 1.12; o.handDY = -4; o.glow = 1; o.strong = true;
        }
      } else {
        // finale
        o.crouch = 1; o.lean = 4; o.swordAngle = Math.sin(p * Math.PI * 10 - 1.2) * 1.65; o.glow = 1; o.strong = true; o.cloakBase = 6;
      }
    } else if (st === 'dead') {
      o.dead = true; o.crouch = 11; o.lean = -3; o.legMode = 'tuck'; o.swordAngle = 1.48; o.handDX = 5; o.handDY = 10; o.glow = 0; o.bob = 8; o.cloakBase = 6;
    }
    return o;
  }

  function drawPlayer(ctx, pose, opts) {
    if (!pose) return;
    opts = opts || {};
    var base = PLAYER_PAL;
    if (pose.skinId && AV.CONFIG && AV.CONFIG.skins && AV.CONFIG.skins[pose.skinId] && !AV.CONFIG.skins[pose.skinId].default) {
      var sc = AV.CONFIG.skins[pose.skinId].colors || {};
      base = Object.assign({}, PLAYER_PAL, {
        cloakDark: sc.cloak2 || PLAYER_PAL.cloakDark, cloak: sc.cloak || PLAYER_PAL.cloak,
        cloakLight: sc.cloak || PLAYER_PAL.cloakLight,
        ember: sc.ember || PLAYER_PAL.ember, emberHot: sc.ember || PLAYER_PAL.emberHot,
        eye: sc.trim || PLAYER_PAL.eye, gold: sc.trim || PLAYER_PAL.gold,
        scarf: sc.trim || PLAYER_PAL.scarf, scarfLight: sc.ember || PLAYER_PAL.scarfLight,
        bladeGlow: sc.ember || PLAYER_PAL.bladeGlow
      });
    }
    var pal = opts.ghost ? makeGhost(base, opts.tint || '#66e6ff') : (opts.flash ? makeFlash(base) : base);
    var o = playerPoseCalc(pose);
    var t = pose.animT || 0;
    var x = R(pose.x), y = R(pose.y - (pose.airOffset || 0) - (o.bob || 0));
    var st = pose.state;
    ctx.save();
    ctx.translate(x, y);
    if ((pose.facing || 1) < 0) ctx.scale(-1, 1);
    if (opts.ghost) ctx.globalAlpha *= (opts.alpha === undefined ? 0.5 : opts.alpha);

    var hipY = -16 + o.crouch;
    var torsoTop = hipY - 17;
    var headTop = torsoTop - 11;
    var sx = o.lean;
    var phase = t * 13;
    var stepA = Math.sin(phase), stepB = -stepA;

    // 披风（身后，随动作飘动）
    var wave = Math.sin(t * 3.2 + (st === 'run' ? phase * 0.5 : 0)) * 1.4;
    var cb = o.cloakBase;
    poly(ctx, [
      [sx - 5, torsoTop + 2], [sx - 11, torsoTop + 5], [sx - 15 - cb * 0.5, torsoTop + 12 + wave * 0.4],
      [sx - 19 - cb, torsoTop + 24 + wave], [sx - 15 - cb * 0.6, 32 + o.crouch - 2 + wave * 0.4],
      [sx - 13, torsoTop + 22], [sx - 11 - cb * 0.3, 36 + o.crouch + wave * 0.5],
      [sx - 8, torsoTop + 24], [sx - 3, torsoTop + 10]
    ], pal.cloakDark);
    poly(ctx, [
      [sx - 5, torsoTop + 3], [sx - 10, torsoTop + 8], [sx - 12 - cb * 0.55, torsoTop + 17 + wave * 0.5],
      [sx - 14 - cb * 0.8, torsoTop + 25 + wave * 0.7], [sx - 11, torsoTop + 21], [sx - 7, torsoTop + 12], [sx - 3, torsoTop + 8]
    ], pal.cloak);
    poly(ctx, [
      [sx - 7, torsoTop + 7], [sx - 10 - cb * 0.4, torsoTop + 16], [sx - 11 - cb * 0.6, torsoTop + 22 + wave * 0.6], [sx - 8, torsoTop + 18]
    ], pal.cloakLight);

    // 双腿
    if (st === 'dead') {
      rect(ctx, -12, -7 + o.bob, 12, 5, pal.cloakDark);
      rect(ctx, -8, -12 + o.bob, 11, 6, pal.armorDark);
      rect(ctx, 2, -10 + o.bob, 12, 5, pal.cloak);
    } else if (o.legMode === 'run') {
      var la = stepA * 5, lb = stepB * 5;
      rect(ctx, -6 + la, hipY, 5, -la - 2, pal.armorDark);
      rect(ctx, -8 + la, -4, 8, 4, pal.boot);
      rect(ctx, 1 + lb, hipY, 5, -lb - 2, pal.armorDark);
      rect(ctx, 0 + lb, -4, 8, 4, pal.boot);
      rect(ctx, -6 + la, hipY + 4, 5, 3, pal.armor);
      rect(ctx, 1 + lb, hipY + 4, 5, 3, pal.armor);
    } else if (o.legMode === 'tuck') {
      rect(ctx, -8, hipY + 1, 7, 8, pal.armorDark);
      rect(ctx, 1, hipY + 1, 7, 8, pal.armorDark);
      rect(ctx, -10, hipY + 8, 9, 4, pal.boot);
      rect(ctx, 1, hipY + 8, 10, 4, pal.boot);
    } else {
      rect(ctx, -7, hipY, 6, -hipY - 3, pal.armorDark);
      rect(ctx, 1, hipY, 6, -hipY - 3, pal.armorDark);
      rect(ctx, -7, hipY + 3, 6, 5, pal.armor);
      rect(ctx, 1, hipY + 3, 6, 5, pal.armor);
      rect(ctx, -8, -4, 8, 4, pal.boot);
      rect(ctx, 1, -4, 8, 4, pal.boot);
      rect(ctx, -7, hipY, 6, 2, pal.gold);
      rect(ctx, 1, hipY, 6, 2, pal.gold);
    }

    // 后臂
    rect(ctx, sx - 10, torsoTop + 5, 4, 9, pal.armorDark);
    rect(ctx, sx - 11, torsoTop + 12, 4, 5, pal.leather);

    // 披风肩甲与躯干
    rect(ctx, sx - 7, torsoTop, 15, 17, pal.armorDark);
    rect(ctx, sx - 5, torsoTop + 2, 11, 11, pal.armor);
    rect(ctx, sx - 4, torsoTop + 3, 4, 6, pal.armorLight);
    rect(ctx, sx - 6, torsoTop + 14, 13, 3, pal.leather);
    rect(ctx, sx - 2, torsoTop + 14, 4, 3, pal.gold);
    // 胸口余烬裂纹
    rect(ctx, sx + 1, torsoTop + 5, 1, 5, pal.ember);
    rect(ctx, sx + 2, torsoTop + 8, 2, 1, pal.emberHot);
    // 肩甲
    rect(ctx, sx - 11, torsoTop - 1, 6, 5, pal.armor);
    rect(ctx, sx - 11, torsoTop - 1, 6, 1, pal.armorLight);
    rect(ctx, sx + 6, torsoTop - 1, 6, 5, pal.armor);
    rect(ctx, sx + 6, torsoTop - 1, 6, 1, pal.armorLight);
    rect(ctx, sx - 9, torsoTop + 3, 2, 1, pal.gold);
    rect(ctx, sx + 8, torsoTop + 3, 2, 1, pal.gold);

    // 围巾（前飘）
    var sw = Math.sin(t * 5.2) * 1.6 + (st === 'run' || st === 'dodge' ? -2 : 0);
    poly(ctx, [[sx - 4, torsoTop - 2], [sx - 12, torsoTop + 1 + sw * 0.4], [sx - 19 - cb * 0.4, torsoTop + 7 + sw], [sx - 17 - cb * 0.3, torsoTop + 10 + sw], [sx - 10, torsoTop + 5], [sx - 3, torsoTop + 2]], pal.scarf);
    rect(ctx, sx - 7, torsoTop, 5, 3, pal.scarf);
    rect(ctx, sx - 8, torsoTop, 3, 1, pal.scarfLight);
    rect(ctx, sx - 14, torsoTop + 4 + sw * 0.6, 4, 1, pal.scarfLight);

    // 兜帽与头部
    rect(ctx, sx - 4, headTop + 1, 11, 10, pal.cloakDark);
    rect(ctx, sx - 5, headTop + 3, 5, 8, pal.cloak);
    rect(ctx, sx - 2, headTop, 8, 3, pal.cloak);
    rect(ctx, sx + 1, headTop + 2, 6, 8, pal.outline);
    rect(ctx, sx + 2, headTop + 4, 2, 2, pal.eye);
    rect(ctx, sx + 5, headTop + 4, 1, 2, pal.eye);
    rect(ctx, sx + 1, headTop + 8, 6, 2, pal.armorDark);
    rect(ctx, sx + 2, headTop + 8, 4, 1, pal.armor);
    rect(ctx, sx - 2, headTop + 1, 4, 1, pal.cloakLight);

    // 饮药：举起余火露
    if (o.armUp && pose.actionType === 'heal') {
      rect(ctx, sx + 7, torsoTop - 8, 4, 7, pal.leather);
      rect(ctx, sx + 8, torsoTop - 13, 5, 6, pal.flaskGlass);
      rect(ctx, sx + 9, torsoTop - 10, 3, 3, pal.flask);
      rect(ctx, sx + 9, torsoTop - 15, 3, 2, pal.gold);
      rect(ctx, sx + 7, torsoTop - 15, 1, 1, pal.flask);
    }

    // 剑与持剑手
    var handX = sx + o.handDX;
    var handY = torsoTop + 9 + (o.handDY + 8);
    if (st === 'dodge') { handX = sx - 2; handY = torsoTop + 12; }
    if (st === 'guard') { handX = sx + 8; handY = torsoTop + 7; }
    if (st === 'dead') { handX = sx + 4; handY = -2; }
    var swordOpts = { glow: o.glow, strong: o.strong };
    // 剑光在身后/身前略有差异；这里统一先画剑，再叠手臂与手
    drawSword(ctx, handX, handY, o.swordAngle, pal, swordOpts);
    rect(ctx, handX - 3, handY - 3, 5, 5, pal.armor);
    rect(ctx, handX - 2, handY - 4, 3, 2, pal.armorLight);
    rect(ctx, handX - 5, handY, 3, 3, pal.leather);

    // 剑柄/剑身附加余烬粒子感高光
    if (o.glow > 0.6 && !opts.ghost) {
      var gx = handX + Math.cos(o.swordAngle) * 16, gy = handY + Math.sin(o.swordAngle) * 16;
      rect(ctx, gx - 1, gy - 1, 2, 2, pal.emberHot);
      if (o.strong) {
        rect(ctx, gx - 4, gy - 5, 1, 1, pal.ember);
        rect(ctx, gx + 3, gy + 3, 1, 1, pal.ember);
      }
    }

    // 弹反成功：剑前耀眼十字闪
    if (pose.guardFlash > 0 && !opts.ghost) {
      var fxp = sx + 13, fyp = torsoTop + 2;
      rect(ctx, fxp - 7, fyp, 14, 2, '#fff8e0');
      rect(ctx, fxp, fyp - 7, 2, 14, '#fff8e0');
      rect(ctx, fxp - 3, fyp - 3, 6, 6, '#ffd166');
      rect(ctx, fxp - 1, fyp - 1, 2, 2, '#ffffff');
    }
    // 完美闪避/弹反增益的微光
    if (pose.perfectBuff && !opts.ghost) {
      rect(ctx, sx - 9, torsoTop + 2, 1, 9, '#66e6ff');
      rect(ctx, sx + 10, torsoTop + 4, 1, 6, '#66e6ff');
    }
    // 余火余温：暖橙微光（不遮挡动作）
    if (pose.warmth && !opts.ghost) {
      var wt = (pose.animT || 0) * 7;
      for (var wi = 0; wi < 4; wi++) {
        var wx = sx + Math.round(Math.sin(wt + wi * 1.9) * 10);
        var wy = torsoTop - 4 + Math.round(Math.cos(wt * 0.8 + wi * 1.3) * 8);
        rect(ctx, wx, wy, 2, 2, wi % 2 ? '#ffb347' : '#ffd166');
      }
    }
    // 复活无敌：金色像素光屑
    if (pose.reviving && !opts.ghost) {
      var tt = (pose.animT || 0) * 6;
      for (var i = 0; i < 6; i++) {
        var ax = Math.round(Math.cos(tt + i * 1.1) * (14 + i));
        var ay = Math.round(-20 + Math.sin(tt * 1.3 + i * 1.7) * 22);
        rect(ctx, ax, ay, 2, 2, i % 2 ? '#fff3c4' : '#ffd166');
      }
    }
    ctx.restore();
  }

  /* =====================================================================
   * 烬骸（husk）
   * ===================================================================== */
  var HUSK_PAL = {
    clothDark: '#2b2522', cloth: '#4a3f36', clothLight: '#6f5d4c',
    skinDark: '#5c5348', skin: '#8a7a66', bone: '#cfc2aa',
    eye: '#ff9a3c', eyeHot: '#fff3c4', blade: '#8d8678', bladeDim: '#544c44', bladeEdge: '#c9b68e',
    outline: '#100d0c', ember: '#ff7b3a'
  };

  function drawHusk(ctx, en, opts) {
    opts = opts || {};
    var base = HUSK_PAL;
    var pal = opts.flash ? makeFlash(base) : base;
    var x = R(en.x), y = R(en.y);
    ctx.save();
    ctx.translate(x, y);
    if ((en.facing || 1) < 0) ctx.scale(-1, 1);

    if (en.dead) {
      var fade = clamp(1 - (en.deathT - 0.9) / 0.8, 0, 1);
      if (fade <= 0) { ctx.restore(); return; }
      ctx.globalAlpha *= fade;
      rect(ctx, -12, -7, 22, 6, pal.clothDark);
      rect(ctx, -8, -11, 13, 6, pal.cloth);
      rect(ctx, 2, -9, 8, 4, pal.skinDark);
      rect(ctx, 10, -5, 12, 2, pal.blade);
      rect(ctx, 16, -7, 2, 2, pal.eyeHot);
      ctx.restore();
      return;
    }

    var t = en.animT || 0;
    var st = en.state;
    var atk = en.attack;
    var at = atk ? atk.t : 0;
    var hitAt = atk && atk.hits && atk.hits[0] ? atk.hits[0].at : 0.5;
    var activeEnd = hitAt + 0.14;
    var angle = 0.95, lean = 0, crouch = 0, glow = 0, bob = 0;
    if (st === 'attack') {
      if (at < hitAt - 0.16) { angle = lerp(0.95, -1.85, clamp(at / Math.max(0.05, hitAt - 0.16), 0, 1)); lean = -2; crouch = 1; glow = at > hitAt - 0.2 ? 1 : 0.4; }
      else if (at < hitAt) { angle = -1.9; lean = -1; glow = 1; }
      else if (at < activeEnd + 0.06) { angle = lerp(-1.9, 0.95, clamp((at - hitAt) / 0.12, 0, 1)); lean = 5; glow = 1; }
      else { angle = lerp(0.95, 0.85, clamp((at - activeEnd - 0.06) / 0.4, 0, 1)); lean = 3; glow = 0.3; }
      crouch = 1;
    } else if (st === 'hurt' || st === 'stagger' || st === 'poisebreak') {
      lean = -4; angle = 1.3; crouch = 3; bob = 1;
    } else if (st === 'chase') {
      bob = Math.abs(Math.sin(t * 9)) * 1.4; lean = 2; angle = 0.7;
    } else {
      bob = Math.round(Math.sin(t * 2.6));
      angle = 0.98;
    }
    // 阴影由渲染器统一绘制；此处绘制身体
    var hipY = -12 + crouch;
    var torsoTop = hipY - 15;
    var sx = lean;
    var ph = t * 9;
    // 破烂披风
    poly(ctx, [[sx - 4, torsoTop + 3], [sx - 10, torsoTop + 8], [sx - 12 - (st === 'chase' ? 3 : 0), torsoTop + 21], [sx - 8, 31 + bob], [sx - 5, torsoTop + 18], [sx - 2, torsoTop + 8]], pal.clothDark);
    poly(ctx, [[sx - 4, torsoTop + 6], [sx - 7, torsoTop + 16], [sx - 8, torsoTop + 22], [sx - 5, torsoTop + 16]], pal.cloth);
    // 腿
    var legA = st === 'chase' ? Math.sin(ph) * 4 : 0;
    var legB = st === 'chase' ? -Math.sin(ph) * 4 : 0;
    rect(ctx, -6 + legA, hipY, 4, -hipY - 2, pal.skinDark);
    rect(ctx, -7 + legA, -3, 6, 3, pal.clothDark);
    rect(ctx, 1 + legB, hipY, 4, -hipY - 2, pal.skinDark);
    rect(ctx, 1 + legB, -3, 7, 3, pal.clothDark);
    // 躯干：佝偻
    rect(ctx, sx - 6, torsoTop, 12, 15, pal.skinDark);
    rect(ctx, sx - 4, torsoTop + 1, 8, 10, pal.skin);
    rect(ctx, sx - 6, torsoTop + 12, 12, 4, pal.cloth);
    rect(ctx, sx - 2, torsoTop + 5, 1, 5, pal.ember);
    rect(ctx, sx + 1, torsoTop + 8, 2, 1, pal.eyeHot);
    // 肋骨/布带
    rect(ctx, sx - 5, torsoTop + 4, 9, 1, pal.clothDark);
    rect(ctx, sx - 5, torsoTop + 7, 9, 1, pal.clothDark);
    // 头：低垂兜帽 + 发光眼
    var hx = sx + 3;
    rect(ctx, hx - 4, torsoTop - 9, 9, 9, pal.clothDark);
    rect(ctx, hx - 2, torsoTop - 10, 8, 8, pal.cloth);
    rect(ctx, hx - 1, torsoTop - 8, 6, 6, pal.outline);
    rect(ctx, hx + 1, torsoTop - 6, 2, 2, pal.eye);
    rect(ctx, hx + 4, torsoTop - 6, 1, 2, pal.eye);
    if (st === 'attack' && at > hitAt - 0.22 && at < hitAt + 0.1) rect(ctx, hx + 1, torsoTop - 6, 4, 2, pal.eyeHot);
    rect(ctx, hx - 3, torsoTop - 10, 6, 2, pal.clothLight);
    // 持刀手臂 + 锈刀
    var handX = sx + 7, handY = torsoTop + 8;
    ctx.save();
    ctx.translate(R(handX), R(handY));
    ctx.rotate(angle);
    rect(ctx, -5, -1, 5, 2, pal.clothDark);
    rect(ctx, -1, -3, 2, 6, pal.clothLight);
    rect(ctx, 1, -2, 15, 4, pal.bladeDim);
    rect(ctx, 2, -2, 14, 2, pal.blade);
    poly(ctx, [[15, -2], [21, -3], [19, 0], [15, 2]], pal.bladeDim);
    rect(ctx, 2, 1, 14, 1, glow ? pal.eye : pal.bladeEdge);
    if (glow > 0.7) rect(ctx, 17, -2, 2, 2, pal.eyeHot);
    ctx.restore();
    rect(ctx, handX - 4, handY - 3, 5, 5, pal.skin);
    rect(ctx, handX - 5, handY, 3, 3, pal.clothDark);
    // 另一只手
    rect(ctx, sx - 9, torsoTop + 8, 4, 8, pal.skinDark);
    rect(ctx, sx - 10, torsoTop + 15, 4, 4, pal.skin);
    ctx.restore();
  }

  /* =====================================================================
   * 投火侍从（acolyte）
   * ===================================================================== */
  var ACOLYTE_PAL = {
    robeDark: '#2a1830', robe: '#4c2b5a', robeLight: '#7b4a8f',
    trim: '#d8a14a', skin: '#8b7f8f', eye: '#ffd166', glow: '#ff8a3d', glowHot: '#fff3c4',
    wood: '#3a2a24', shadow: '#160d1c', orb: '#ff7b3a'
  };

  function drawAcolyte(ctx, en, opts) {
    opts = opts || {};
    var base = ACOLYTE_PAL;
    var pal = opts.flash ? makeFlash(base) : base;
    var x = R(en.x), y = R(en.y);
    ctx.save();
    ctx.translate(x, y);
    if ((en.facing || 1) < 0) ctx.scale(-1, 1);

    if (en.dead) {
      var fade = clamp(1 - (en.deathT - 0.9) / 0.8, 0, 1);
      if (fade <= 0) { ctx.restore(); return; }
      ctx.globalAlpha *= fade;
      rect(ctx, -10, -9, 20, 7, pal.robeDark);
      rect(ctx, -5, -12, 12, 6, pal.robe);
      rect(ctx, 5, -8, 7, 2, pal.wood);
      rect(ctx, 10, -11, 3, 3, pal.glow);
      ctx.restore();
      return;
    }

    var t = en.animT || 0;
    var st = en.state;
    var atk = en.attack;
    var at = atk ? atk.t : 0;
    var hitAt = atk && atk.hits && atk.hits[0] ? atk.hits[0].at : 0.62;
    var casting = st === 'attack';
    var bob = Math.round(Math.sin(t * 2.4) * 1);
    var lean = 0, glow = 0.35, orbX = 9, orbY = -24, armUp = 0;
    if (casting) {
      var p = clamp(at / hitAt, 0, 1);
      if (at < hitAt) { lean = -2; glow = lerp(0.4, 1, p); orbX = lerp(8, 12, p); orbY = lerp(-24, -34, p); armUp = p * 4; }
      else { lean = 3; glow = 0.5; orbX = 13; orbY = -28; }
    } else if (st === 'chase') {
      bob = Math.abs(Math.sin(t * 8)) * 1.5; lean = 1;
    } else if (st === 'hurt' || st === 'stagger' || st === 'poisebreak') {
      lean = -4; glow = 0.2;
    }

    var hipY = -2;
    var top = -31 + bob + (st === 'hurt' ? 2 : 0);
    var sx = lean;
    // 长袍（梯形）
    poly(ctx, [[sx - 5, top + 6], [sx + 6, top + 6], [sx + 11 + (casting ? 2 : 0), -2], [sx - 11, -2]], pal.robeDark);
    poly(ctx, [[sx - 4, top + 8], [sx + 4, top + 8], [sx + 7, -4], [sx - 6, -4]], pal.robe);
    poly(ctx, [[sx - 2, top + 9], [sx + 2, top + 9], [sx + 3, -6], [sx - 2, -6]], pal.robeLight);
    // 袍边与流苏
    rect(ctx, sx - 6, -4, 14, 2, pal.trim);
    rect(ctx, sx - 8, -2, 4, 2, pal.robeDark);
    rect(ctx, sx + 6, -2, 4, 2, pal.robeDark);
    // 腰带
    rect(ctx, sx - 5, top + 15, 10, 2, pal.trim);
    rect(ctx, sx, top + 15, 2, 5, pal.trim);
    // 兜帽
    rect(ctx, sx - 4, top - 1, 9, 9, pal.robeDark);
    rect(ctx, sx - 5, top + 1, 5, 6, pal.robe);
    rect(ctx, sx + 1, top + 1, 5, 7, pal.shadow);
    rect(ctx, sx + 2, top + 3, 2, 2, pal.eye);
    rect(ctx, sx + 5, top + 3, 1, 2, pal.eye);
    // 抬起的手臂
    rect(ctx, sx + 5, top + 9 - armUp, 4, 8, pal.robeDark);
    rect(ctx, sx + 7, top + 6 - armUp, 4, 6, pal.robeLight);
    // 提灯/火盆
    var lx = sx + orbX, ly = top + 7 + (orbY + 24) * 0.7 - armUp;
    rect(ctx, lx - 4, ly, 8, 2, pal.wood);
    rect(ctx, lx - 3, ly + 2, 6, 5, pal.shadow);
    rect(ctx, lx - 2, ly + 3, 4, 3, pal.orb);
    rect(ctx, lx - 1, ly + 3, 2, 2, pal.glowHot);
    rect(ctx, lx + 2, ly - 2, 1, 2, pal.wood);
    if (glow > 0.55) {
      rect(ctx, lx - 1, ly - 2, 2, 2, pal.glowHot);
      rect(ctx, lx - 3, ly - 4, 1, 2, pal.glow);
      rect(ctx, lx + 3, ly - 3, 1, 1, pal.glow);
    }
    // 另一只手
    rect(ctx, sx - 8, top + 11, 4, 7, pal.robeDark);
    rect(ctx, sx - 8, top + 17, 3, 3, pal.skin);
    ctx.restore();
  }

  /* =====================================================================
   * 灰铠哨兵（sentinel，精英）
   * ===================================================================== */
  var SENTINEL_PAL = {
    armorDark: '#252a38', armor: '#4f5870', armorLight: '#8f9ab5', steel: '#c3cde0',
    capeDark: '#3b141c', cape: '#6e2430', capeLight: '#a33a3f',
    gold: '#c9a45c', plume: '#e5484d', eye: '#ffd166', glow: '#ff8a3d', glowHot: '#fff3c4',
    blade: '#aeb8cc', bladeEdge: '#ffb347', leather: '#3a2d2b', outline: '#0d0e14'
  };

  function drawSentinel(ctx, en, opts) {
    opts = opts || {};
    var base = SENTINEL_PAL;
    var pal = opts.flash ? makeFlash(base) : base;
    var x = R(en.x), y = R(en.y);
    ctx.save();
    ctx.translate(x, y);
    if ((en.facing || 1) < 0) ctx.scale(-1, 1);

    if (en.dead) {
      // 永久击败后只留一摊灰烬与断戟（不长期显示；重置时用永久死亡标志）
      ctx.restore();
      return;
    }
    var t = en.animT || 0;
    var st = en.state;
    var atk = en.attack;
    var at = atk ? atk.t : 0;
    var enraged = en.hp / en.maxHp <= 0.5;
    var hitDef = atk && atk.hits && atk.hits[0] ? atk.hits[0] : null;
    var hitAt = hitDef ? hitDef.at : 0.68;
    var activeEnd = hitDef ? hitAt + (hitDef.active || 0.14) : 0.82;
    var isLunge = atk && atk.kind === 'lunge';
    var angle = 0.82, lean = 0, crouch = 0, glow = 0, bob = 0, armBoth = false, thrust = 0;
    if (st === 'attack') {
      if (isLunge) {
        if (at < hitAt) {
          crouch = 3; lean = -2; angle = lerp(0.82, 2.65, clamp(at / hitAt, 0, 1)); glow = at > hitAt - 0.25 ? 1 : 0.4;
        } else if (at < activeEnd) {
          crouch = 2; lean = 7; thrust = 1; angle = 0.12; glow = 1;
        } else {
          crouch = 1; lean = 3; angle = lerp(0.12, 0.82, clamp((at - activeEnd) / 0.5, 0, 1)); glow = 0.3;
        }
      } else {
        // sweep
        if (at < hitAt - 0.2) { angle = lerp(0.82, -2.05, clamp(at / Math.max(0.05, hitAt - 0.2), 0, 1)); lean = -2; glow = 0.4; armBoth = true; }
        else if (at < hitAt) { angle = -2.1; lean = -1; glow = 1; armBoth = true; }
        else if (at < activeEnd + 0.05) { angle = lerp(-2.1, 0.95, clamp((at - hitAt) / 0.14, 0, 1)); lean = 5; glow = 1; armBoth = true; }
        else { angle = lerp(0.95, 0.82, clamp((at - activeEnd - 0.05) / 0.5, 0, 1)); lean = 2; }
      }
    } else if (st === 'chase') {
      bob = Math.abs(Math.sin(t * 7)) * 1.5; lean = 2; angle = 0.72;
    } else if (st === 'hurt') {
      lean = -3; angle = 1.05; bob = 1;
    } else if (st === 'stagger' || st === 'poisebreak') {
      crouch = 5; lean = -2; angle = 1.38; bob = 2; glow = 0;
    } else {
      bob = Math.round(Math.sin(t * 2.1));
      angle = 0.86;
    }
    // 精英气场（半血以下红焰）
    if (enraged && !opts.flash) {
      var flick = Math.sin(t * 11) > 0 ? 1 : 0;
      rect(ctx, -16, -34 + flick, 2, 8, '#e5484d');
      rect(ctx, -19, -28 - flick, 2, 6, '#ff7b3a');
      rect(ctx, 14, -30 + flick, 2, 7, '#e5484d');
      rect(ctx, 17, -24, 2, 5, '#ff8a3d');
    }

    var hipY = -22 + crouch;
    var torsoTop = hipY - 19;
    var sx = lean;
    var phase = t * 7;
    // 披风
    poly(ctx, [[sx - 8, torsoTop + 2], [sx - 15, torsoTop + 10], [sx - 18 - (st === 'chase' ? 3 : 0), torsoTop + 28], [sx - 14, 43 + bob], [sx - 11, torsoTop + 26], [sx - 7, torsoTop + 12]], pal.capeDark);
    poly(ctx, [[sx - 9, torsoTop + 6], [sx - 14, torsoTop + 16], [sx - 15, torsoTop + 28], [sx - 11, torsoTop + 25], [sx - 7, torsoTop + 12]], pal.cape);
    rect(ctx, sx - 13, torsoTop + 20, 3, 10, pal.capeLight);
    // 双腿（重甲）
    var legA = st === 'chase' ? Math.sin(phase) * 4 : 0;
    var legB = st === 'chase' ? -Math.sin(phase) * 4 : 0;
    rect(ctx, -9 + legA, hipY, 7, -hipY - 4, pal.armorDark);
    rect(ctx, 2 + legB, hipY, 7, -hipY - 4, pal.armorDark);
    rect(ctx, -9 + legA, hipY + 6, 7, 8, pal.armor);
    rect(ctx, 2 + legB, hipY + 6, 7, 8, pal.armor);
    rect(ctx, -10 + legA, -5, 9, 5, pal.armorDark);
    rect(ctx, 2 + legB, -5, 10, 5, pal.armorDark);
    rect(ctx, -9 + legA, -6, 8, 1, pal.armorLight);
    rect(ctx, 2 + legB, -6, 8, 1, pal.armorLight);
    // 腰甲
    rect(ctx, sx - 9, hipY - 4, 18, 5, pal.leather);
    rect(ctx, sx - 2, hipY - 4, 5, 5, pal.gold);
    rect(ctx, sx - 12, hipY - 6, 5, 11, pal.armor); // 侧甲
    // 躯干
    rect(ctx, sx - 10, torsoTop, 21, 19, pal.armorDark);
    rect(ctx, sx - 8, torsoTop + 2, 17, 13, pal.armor);
    rect(ctx, sx - 6, torsoTop + 3, 6, 9, pal.armorLight);
    rect(ctx, sx - 1, torsoTop + 4, 2, 10, pal.gold);
    rect(ctx, sx - 5, torsoTop + 14, 11, 3, pal.leather);
    // 肩甲（大型，带金边）
    rect(ctx, sx - 17, torsoTop - 2, 9, 7, pal.armor);
    rect(ctx, sx - 17, torsoTop - 2, 9, 2, pal.armorLight);
    rect(ctx, sx - 16, torsoTop + 4, 7, 2, pal.gold);
    rect(ctx, sx + 8, torsoTop - 2, 9, 7, pal.armor);
    rect(ctx, sx + 8, torsoTop - 2, 9, 2, pal.armorLight);
    rect(ctx, sx + 9, torsoTop + 4, 7, 2, pal.gold);
    // 头盔
    var hx = sx + 1;
    rect(ctx, hx - 5, torsoTop - 11, 12, 11, pal.armorDark);
    rect(ctx, hx - 3, torsoTop - 11, 9, 9, pal.armor);
    rect(ctx, hx - 4, torsoTop - 5, 11, 4, pal.armorDark);
    rect(ctx, hx - 1, torsoTop - 6, 7, 2, pal.outline);
    rect(ctx, hx + 1, torsoTop - 6, 2, 1, pal.eye);
    rect(ctx, hx + 5, torsoTop - 6, 1, 1, pal.eye);
    rect(ctx, hx + 1, torsoTop - 11, 2, 8, pal.armorLight);
    // 红缨
    poly(ctx, [[hx - 2, torsoTop - 11], [hx + 2, torsoTop - 15], [hx + 9, torsoTop - 16], [hx + 13, torsoTop - 12 + Math.sin(t * 5) * 1.5], [hx + 7, torsoTop - 12], [hx + 2, torsoTop - 10]], pal.plume);
    rect(ctx, hx, torsoTop - 13, 6, 2, pal.plume);

    // 武器：长柄战戟/巨刃（约 34 长）
    var handX = sx + 9 + thrust * 3, handY = torsoTop + 9;
    ctx.save();
    ctx.translate(R(handX), R(handY));
    ctx.rotate(angle);
    // 握柄
    rect(ctx, -10, -1, 26, 2, pal.leather);
    rect(ctx, 15, -1, 3, 2, pal.gold);
    // 戟刃
    rect(ctx, 18, -4, 12, 8, pal.armorDark);
    rect(ctx, 19, -3, 11, 5, pal.blade);
    quadBlade(ctx, 30, -3, 8, 2, pal.blade);
    rect(ctx, 19, 2, 16, 1, glow > 0.6 ? pal.glowHot : pal.bladeEdge);
    poly(ctx, [[20, -4], [26, -12], [28, -4]], pal.blade);
    rect(ctx, 26, -12, 2, 8, pal.steel);
    if (glow > 0.6) { rect(ctx, 34, -2, 3, 2, pal.glowHot); rect(ctx, 22, -9, 2, 2, pal.glow); }
    ctx.restore();
    // 手
    rect(ctx, handX - 4, handY - 3, 6, 6, pal.armor);
    rect(ctx, handX - 2, handY - 4, 3, 2, pal.armorLight);
    if (armBoth) {
      rect(ctx, sx + 6, torsoTop + 7, 7, 4, pal.armor);
      rect(ctx, sx + 10, torsoTop + 5, 4, 5, pal.armorLight);
    } else {
      rect(ctx, sx - 14, torsoTop + 10, 4, 10, pal.armorDark);
      rect(ctx, sx - 15, torsoTop + 18, 4, 4, pal.armor);
    }
    ctx.restore();
  }

  function quadBlade(ctx, x, y, len, h, c) {
    poly(ctx, [[x, y], [x + len, y - h], [x + len + 4, y], [x + len, y + h + 2], [x, y + h + 1]], c);
  }

  /* =====================================================================
   * Boss：无冠者·厄瑞波斯
   * ===================================================================== */
  var BOSS_PAL = {
    armorDark: '#14131f', armor: '#2b2a42', armorLight: '#4d4c70', steel: '#8d8fb5',
    cloakDark: '#100d1b', cloak: '#221b36', cloakMid: '#3a2a58', cloakLight: '#5b4380',
    gold: '#b58a45', goldBright: '#f2cf7d',
    ember: '#ff6a2a', emberHot: '#ffd166', emberDeep: '#b3192c', emberWhite: '#fff3c4',
    crown: '#ffcf6b', bladeDark: '#1e1b2b', blade: '#4a4566', bladeEdge: '#ff5d3a',
    eye: '#ffb347', eyeHot: '#fff3c4', outline: '#07070d'
  };

  function drawBoss(ctx, en, opts) {
    opts = opts || {};
    var base = BOSS_PAL;
    var pal = opts.flash ? makeFlash(base) : base;
    var x = R(en.x), y = R(en.y);
    var t = en.animT || 0;
    var phase2 = en.phase >= 2 || (en.encounterActive && en.hp / en.maxHp <= 0.5);
    ctx.save();
    ctx.translate(x, y);
    if ((en.facing || 1) < 0) ctx.scale(-1, 1);

    if (en.dead) {
      var fade = clamp(1 - (en.deathT - 2.2) / 1.2, 0, 1);
      if (fade <= 0) { ctx.restore(); return; }
      ctx.globalAlpha *= fade;
      // 余烬王座前坍塌的王骸
      poly(ctx, [[-34, -2], [-22, -20], [-4, -26], [12, -20], [28, -6], [24, 0], [-30, 2]], pal.cloakDark);
      poly(ctx, [[-22, -6], [-12, -22], [4, -20], [16, -8], [10, -2], [-18, 0]], pal.cloak);
      rect(ctx, -12, -18, 22, 10, pal.armor);
      rect(ctx, -6, -22, 12, 8, pal.armorDark);
      drawBossSword(ctx, 20, -4, 0.12, pal, 0, false);
      for (var c = 0; c < 5; c++) {
        var ca = t * 0.3 + c * 1.257;
        rect(ctx, 2 + Math.cos(ca) * 26, -34 + Math.sin(ca) * 8, 4, 3, c % 2 ? pal.goldBright : pal.crown);
      }
      ctx.restore();
      return;
    }

    var st = en.state;
    var atk = en.attack;
    var at = atk ? atk.t : 0;
    var kind = atk ? atk.kind : null;
    var hitDefs = atk ? atk.hits : null;
    var bob = Math.round(Math.sin(t * 1.8) * 1.2);
    var crouch = 0, lean = 0, glow = 0.3, angle = 0.86, handXOff = 13, handYOff = -30, spread = 0, plant = 0, bothArms = false;
    var swordLen = 40;
    var roaring = false;

    if (st === 'attack' && hitDefs) {
      var first = hitDefs[0];
      var windupStart = Math.max(0, first.at - 0.28);
      if (kind === 'combo') {
        // 找到当前所在的连段
        var cur = 0;
        for (var i = 0; i < hitDefs.length; i++) if (at >= hitDefs[i].at - 0.28 - 0.001) cur = i;
        var hd = hitDefs[cur];
        var backA = cur % 2 === 0 ? -2.05 : 1.35;
        var followA = cur % 2 === 0 ? 0.92 : -1.35;
        if (at < hd.at - 0.28) {
          // 等待前一击后摇或起手前
          angle = cur === 0 ? 0.86 : (cur % 2 === 0 ? 0.92 : -1.35);
          lean = -2;
        } else if (at < hd.at) {
          var wp = clamp((at - (hd.at - 0.28)) / 0.28, 0, 1);
          angle = lerp(cur === 0 ? 0.86 : (cur % 2 === 0 ? 0.92 : -1.35), backA, wp);
          lean = -3; glow = 0.5 + wp * 0.5;
        } else if (at < hd.at + 0.17) {
          var sp = clamp((at - hd.at) / 0.15, 0, 1);
          angle = lerp(backA, followA, sp);
          lean = 7; glow = 1;
        } else {
          angle = followA; lean = 4; glow = 0.4;
        }
        crouch = 1;
      } else if (kind === 'lunge') {
        if (at < first.at) {
          var lp = clamp(at / first.at, 0, 1);
          crouch = 4; lean = -3; angle = lerp(0.86, 2.85, lp); glow = 0.5 + lp * 0.5;
        } else if (at < first.at + (first.active || 0.26)) {
          crouch = 2; lean = 9; angle = 0.08; glow = 1; handXOff = 16;
        } else {
          crouch = 1; lean = 3; angle = lerp(0.08, 0.86, clamp((at - first.at - 0.26) / 0.5, 0, 1)); glow = 0.3;
        }
      } else if (kind === 'slam') {
        if (at < first.at - 0.12) {
          var smp = clamp(at / Math.max(0.05, first.at - 0.12), 0, 1);
          angle = lerp(0.86, -2.25, smp); lean = -3; glow = 0.5 + smp * 0.5; bothArms = true; handYOff = -32;
        } else if (at < first.at) {
          angle = -2.3; lean = -2; glow = 1; bothArms = true; handYOff = -32;
        } else if (at < first.at + 0.2) {
          var slp = clamp((at - first.at) / 0.14, 0, 1);
          angle = lerp(-2.3, 1.08, slp); lean = 8; crouch = 4; glow = 1; bothArms = true; handYOff = -26;
        } else {
          angle = 1.08; lean = 5; crouch = 3; glow = 0.4; bothArms = true;
        }
      } else if (kind === 'rain') {
        var rp = clamp(at / first.at, 0, 1);
        if (at < first.at) {
          angle = lerp(0.86, -2.45, rp); lean = -2; glow = 0.5 + rp * 0.5; handYOff = -34; spread = rp;
        } else {
          angle = -2.45; lean = 0; glow = 1; handYOff = -34; spread = 1;
        }
        if (at > first.at + 0.2) { glow = 0.6; spread = 0.5; }
      }
    } else if (st === 'roar') {
      roaring = true; spread = 1; glow = 1; plant = 1; lean = -3; crouch = 1; angle = 1.25;
    } else if (st === 'poisebreak' || st === 'stagger') {
      crouch = 9; lean = -2; plant = 1; angle = 1.32; glow = 0.05; bob = 2;
    } else if (st === 'chase') {
      bob = Math.abs(Math.sin(t * 4.2)) * 2; lean = 2; angle = 0.66;
    } else if (st === 'idle') {
      bob = Math.round(Math.sin(t * 1.8));
      angle = 0.88;
    }

    // 暗影王袍（大披风，铺地）
    var cb = 7 + (phase2 ? 4 : 0) + (spread ? 4 : 0);
    var wave = Math.sin(t * 2.7) * 2;
    poly(ctx, [[-8, -54 + bob], [-20, -48 + bob], [-28 - cb * 0.4, -30 + wave], [-37 - cb, -8 + wave * 0.4], [-30, -1], [-20, -6], [-12, -2], [-4, -8]], pal.cloakDark);
    poly(ctx, [[-9, -50 + bob], [-19, -42 + bob], [-26 - cb * 0.5, -26 + wave * 0.6], [-31 - cb * 0.7, -8 + wave * 0.4], [-24, -8], [-15, -13], [-8, -20]], pal.cloak);
    poly(ctx, [[-12, -44 + bob], [-20, -33 + wave * 0.3], [-25 - cb * 0.4, -16], [-21, -12], [-14, -22]], pal.cloakMid);
    poly(ctx, [[-15, -38 + bob], [-21, -28], [-25, -18], [-20, -20]], pal.cloakLight);
    // 王袍破损金边
    rect(ctx, -30, -12 + wave * 0.3, 6, 2, pal.gold);
    rect(ctx, -22, -5, 4, 2, pal.gold);
    if (phase2 && !opts.flash) {
      for (var f = 0; f < 7; f++) {
        var fx = -34 + f * 5 + Math.sin(t * 9 + f) * 2;
        var fh = 5 + Math.sin(t * 12 + f * 1.9) * 4 + (f % 2) * 3;
        rect(ctx, fx, -5 - fh, 2, fh, f % 3 === 0 ? pal.emberWhite : (f % 2 ? pal.ember : pal.emberDeep));
      }
      rect(ctx, -26, -24 + wave, 9, 2, pal.ember);
      rect(ctx, -16, -34, 6, 2, pal.emberDeep);
    }

    // 双腿
    var legA = st === 'chase' ? Math.sin(t * 4.2) * 5 : 0;
    var legB = -legA;
    rect(ctx, -10 + legA, -24 + crouch, 8, 24 - crouch - 4, pal.armorDark);
    rect(ctx, 3 + legB, -24 + crouch, 8, 24 - crouch - 4, pal.armorDark);
    rect(ctx, -9 + legA, -20 + crouch, 6, 10, pal.armor);
    rect(ctx, 4 + legB, -20 + crouch, 6, 10, pal.armor);
    rect(ctx, -12 + legA, -5, 11, 5, pal.armorDark);
    rect(ctx, 3 + legB, -5, 12, 5, pal.armorDark);
    rect(ctx, -11 + legA, -6, 9, 1, pal.gold);
    rect(ctx, 4 + legB, -6, 10, 1, pal.gold);
    rect(ctx, -8 + legA, -19 + crouch, 4, 2, pal.steel);
    rect(ctx, 5 + legB, -19 + crouch, 4, 2, pal.steel);

    // 腰甲与王袍前摆
    var hipY = -28 + crouch;
    var torsoTop = hipY - 25 + bob;
    var sx = lean;
    rect(ctx, sx - 11, hipY - 5, 23, 7, pal.armorDark);
    rect(ctx, sx - 4, hipY - 5, 9, 6, pal.gold);
    rect(ctx, sx - 1, hipY - 3, 3, 3, pal.emberHot);
    poly(ctx, [[sx - 10, hipY], [sx + 2, hipY], [sx + 6, hipY + 20], [sx - 5, hipY + 24], [sx - 14, hipY + 16]], pal.cloakMid);
    rect(ctx, sx - 6, hipY + 18, 10, 2, pal.gold);

    // 躯干甲
    rect(ctx, sx - 12, torsoTop, 25, 24, pal.armorDark);
    rect(ctx, sx - 9, torsoTop + 3, 19, 16, pal.armor);
    rect(ctx, sx - 7, torsoTop + 4, 6, 11, pal.armorLight);
    rect(ctx, sx - 1, torsoTop + 4, 2, 16, pal.gold);
    rect(ctx, sx - 8, torsoTop + 18, 17, 4, pal.leather || '#2a1e1e');
    // 胸口余烬核心（半血以下/咆哮时更亮更大）
    var core = 0.65 + 0.35 * Math.sin(t * 4.2) + (phase2 ? 0.25 : 0);
    if (roaring) core = 1.4;
    rect(ctx, sx - 2, torsoTop + 8, 5, 6, pal.emberDeep);
    rect(ctx, sx - 1, torsoTop + 9, 3, 4, pal.ember);
    rect(ctx, sx, torsoTop + 10, 1, 2, pal.emberWhite);
    if (core > 0.85) {
      rect(ctx, sx - 4, torsoTop + 10, 1, 2, pal.ember);
      rect(ctx, sx + 4, torsoTop + 10, 1, 2, pal.ember);
      rect(ctx, sx - 1, torsoTop + 6, 3, 1, pal.ember);
    }
    if (phase2) {
      rect(ctx, sx - 8, torsoTop + 6, 1, 7, pal.emberDeep);
      rect(ctx, sx + 7, torsoTop + 8, 1, 8, pal.emberDeep);
      rect(ctx, sx - 5, torsoTop + 20, 2, 1, pal.emberHot);
    }
    // 肩甲（尖刺大肩甲）
    poly(ctx, [[sx - 21, torsoTop + 2], [sx - 14, torsoTop - 5], [sx - 5, torsoTop - 2], [sx - 4, torsoTop + 7], [sx - 14, torsoTop + 8]], pal.armorDark);
    poly(ctx, [[sx - 19, torsoTop + 1], [sx - 14, torsoTop - 3], [sx - 7, torsoTop - 1], [sx - 7, torsoTop + 4], [sx - 14, torsoTop + 5]], pal.armor);
    poly(ctx, [[sx - 17, torsoTop - 2], [sx - 21, torsoTop - 8], [sx - 14, torsoTop - 4]], pal.steel);
    rect(ctx, sx - 18, torsoTop + 5, 10, 2, pal.gold);
    poly(ctx, [[sx + 21, torsoTop + 2], [sx + 14, torsoTop - 5], [sx + 5, torsoTop - 2], [sx + 4, torsoTop + 7], [sx + 14, torsoTop + 8]], pal.armorDark);
    poly(ctx, [[sx + 19, torsoTop + 1], [sx + 14, torsoTop - 3], [sx + 7, torsoTop - 1], [sx + 7, torsoTop + 4], [sx + 14, torsoTop + 5]], pal.armor);
    poly(ctx, [[sx + 17, torsoTop - 2], [sx + 21, torsoTop - 8], [sx + 14, torsoTop - 4]], pal.steel);
    rect(ctx, sx + 8, torsoTop + 5, 10, 2, pal.gold);

    // 头：空洞王盔
    var hx = sx + 1;
    var hy = torsoTop - 15;
    rect(ctx, hx - 6, hy + 2, 13, 13, pal.armorDark);
    rect(ctx, hx - 4, hy, 10, 12, pal.armor);
    rect(ctx, hx - 5, hy + 5, 12, 7, pal.outline);
    rect(ctx, hx - 2, hy + 6, 3, 3, pal.eye);
    rect(ctx, hx + 4, hy + 6, 2, 3, pal.eye);
    if (roaring || glow > 0.8) {
      rect(ctx, hx - 2, hy + 6, 3, 1, pal.eyeHot);
      rect(ctx, hx + 4, hy + 6, 2, 1, pal.eyeHot);
    }
    rect(ctx, hx, hy, 2, 11, pal.steel);
    rect(ctx, hx - 4, hy, 8, 1, pal.gold);
    // 王冠已碎：五片悬浮余烬冠片
    var crownCount = 5;
    var spin = t * (phase2 ? 1.4 : 0.65);
    for (var c = 0; c < crownCount; c++) {
      var ca = -Math.PI * 0.95 + c * (Math.PI * 0.9 / (crownCount - 1)) + Math.sin(spin + c) * 0.08;
      var cr = 17 + (phase2 ? Math.sin(spin * 2 + c) * 1.5 : 0);
      var cx = hx + Math.cos(ca) * cr;
      var cy = hy - 7 + Math.sin(ca) * 7 + (roaring ? -2 : 0);
      var chipColor = (c === 2) ? pal.goldBright : (phase2 ? pal.crown : pal.gold);
      rect(ctx, cx - 2, cy - 2 + Math.sin(spin + c) * 1.2, 4, 5, chipColor);
      rect(ctx, cx - 1, cy - 4 + Math.sin(spin + c) * 1.2, 2, 2, pal.emberWhite);
      if (phase2 || roaring) rect(ctx, cx - 4, cy + 1, 2, 1, pal.ember);
    }
    // 咆哮/二阶段喷发余烬
    if ((roaring || phase2) && !opts.flash) {
      var ex = hx + Math.sin(t * 13) * 2;
      rect(ctx, ex - 1, hy - 16 - (roaring ? 5 : 0), 2, 5, pal.emberWhite);
      rect(ctx, ex - 4, hy - 11, 1, 3, pal.ember);
      rect(ctx, ex + 3, hy - 13, 1, 4, pal.emberHot);
    }

    // 左臂（后侧）
    if (spread > 0.2 || roaring) {
      poly(ctx, [[sx - 18, torsoTop + 6], [sx - 30 - spread * 5, torsoTop + 2 - spread * 4], [sx - 36 - spread * 4, torsoTop + 10 - spread * 2], [sx - 27, torsoTop + 16], [sx - 18, torsoTop + 14]], pal.armorDark);
      rect(ctx, sx - 38 - spread * 4, torsoTop + 8 - spread * 3, 5, 7, pal.armor);
      rect(ctx, sx - 41 - spread * 4, torsoTop + 7 - spread * 3, 3, 5, pal.emberHot);
    } else {
      rect(ctx, sx - 16, torsoTop + 8, 6, 16, pal.armorDark);
      rect(ctx, sx - 17, torsoTop + 20, 6, 7, pal.armor);
    }

    // 右手与巨剑
    var handX, handY;
    if (st === 'poisebreak' || st === 'stagger') {
      handX = sx + 14; handY = -18;
    } else {
      handX = sx + handXOff; handY = torsoTop + 21 + (handYOff + 30);
    }
    if (bothArms) {
      rect(ctx, sx + handXOff - 6, torsoTop + 10, 12, 5, pal.armorDark);
      rect(ctx, handX - 2, handY - 4, 7, 6, pal.armor);
    }
    if (!roaring) {
      drawBossSword(ctx, handX, handY, angle, pal, swordLen, glow, phase2);
      rect(ctx, handX - 4, handY - 4, 7, 7, pal.armorDark);
      rect(ctx, handX - 2, handY - 5, 4, 2, pal.steel);
    } else {
      // 咆哮：剑插地，双臂张开；依然在身后画出插地的巨剑
      drawBossSword(ctx, sx + 16, -22, 1.3, pal, swordLen, 0.4, true);
    }

    ctx.restore();
  }

  function drawBossSword(ctx, hx, hy, angle, pal, len, glow, phase2) {
    ctx.save();
    ctx.translate(R(hx), R(hy));
    ctx.rotate(angle);
    // 剑柄
    rect(ctx, -11, -2, 12, 4, pal.cloakDark);
    rect(ctx, -14, -3, 4, 6, pal.gold);
    rect(ctx, -8, -2, 2, 4, pal.gold);
    // 护手（尖刺）
    rect(ctx, -1, -8, 3, 16, pal.gold);
    poly(ctx, [[-1, -8], [-6, -13], [2, -8]], pal.goldBright);
    poly(ctx, [[-1, 8], [-6, 13], [2, 8]], pal.goldBright);
    // 剑身：宽厚黑铁，边缘赤红余烬裂纹
    rect(ctx, 2, -5, len - 8, 10, pal.bladeDark);
    rect(ctx, 2, -4, len - 12, 6, pal.blade);
    rect(ctx, 4, -5, len - 16, 2, pal.steel);
    poly(ctx, [[len - 6, -5], [len + 4, -1], [len + 8, 0], [len + 4, 2], [len - 6, 5]], pal.bladeDark);
    // 刃口发光
    rect(ctx, 3, 4, len - 10, 2, glow > 0.55 ? pal.emberHot : pal.bladeEdge);
    rect(ctx, 8, 6, len - 22, 1, pal.emberDeep);
    // 余烬裂纹
    if (glow > 0.45 || phase2) {
      rect(ctx, 10, -2, 2, 5, pal.emberDeep);
      rect(ctx, 12, 0, 4, 2, pal.ember);
      rect(ctx, len - 22, -4, 2, 4, pal.ember);
      rect(ctx, len - 16, -1, 3, 2, pal.emberHot);
      rect(ctx, 20, 2, 2, 3, pal.emberDeep);
      if (glow > 0.8) {
        rect(ctx, len - 4, -2, 4, 4, pal.emberHot);
        rect(ctx, len + 4, -1, 5, 2, pal.emberWhite);
        rect(ctx, 16, -8, 2, 3, pal.ember);
        rect(ctx, len - 14, 7, 2, 3, pal.emberHot);
      }
    }
    ctx.restore();
  }

  /* =====================================================================
   * 对外 API
   * ===================================================================== */
  AV.PixelArt = {
    drawPlayer: drawPlayer,
    drawEnemy: function (ctx, en, opts) {
      if (!en) return;
      if (en.type === 'husk') drawHusk(ctx, en, opts);
      else if (en.type === 'acolyte') drawAcolyte(ctx, en, opts);
      else if (en.type === 'sentinel') drawSentinel(ctx, en, opts);
      else if (en.type === 'boss') drawBoss(ctx, en, opts);
    },
    drawHusk: drawHusk,
    drawAcolyte: drawAcolyte,
    drawSentinel: drawSentinel,
    drawBoss: drawBoss,
    palettes: { player: PLAYER_PAL, husk: HUSK_PAL, acolyte: ACOLYTE_PAL, sentinel: SENTINEL_PAL, boss: BOSS_PAL }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = AV.PixelArt;
})(typeof window !== 'undefined' ? window : globalThis);
