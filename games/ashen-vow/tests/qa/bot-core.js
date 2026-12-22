/*
 * QA 自动通关 Bot 的决策核心（仅测试使用，不随游戏发布加载）。
 * 输入：Game.getSnapshot() 的只读快照；输出：{left,right,guard,taps:[action...]}。
 * 通过真实输入层（InputManager 虚拟按下 / Player 状态机 / 真实碰撞）操作角色，不修改游戏数值。
 */
(function (global) {
  'use strict';
  var cfgRef = (global.AV && global.AV.CONFIG) || {};
  var DODGE_COST = (cfgRef.player && cfgRef.player.dodge && cfgRef.player.dodge.cost) || 14;

  function abs(v) { return v < 0 ? -v : v; }
  function sign(v) { return v > 0 ? 1 : (v < 0 ? -1 : 0); }

  function skillReady(snap, id, dx) {
    var p = snap.player;
    var defs = global.AV && global.AV.CONFIG && global.AV.CONFIG.skills;
    if (!defs || !defs[id]) return false;
    var def = defs[id];
    var unlocked = snap.progress.unlockedSkills.indexOf(id) >= 0;
    if (!unlocked) return false;
    var cd = (p.cooldowns && p.cooldowns[id]) || 0;
    if (cd > 0.001) return false;
    return { def: def };
  }

  function buildThreats(snap, mem) {
    var p = snap.player;
    var now = snap.time;
    var list = [];
    var soonest = 99;
    var enemies = snap.enemies || [];
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (e.dead || !e.attackInfo) continue;
      if (e.isBoss && !snap.bossActive) continue;
      if (!e.isBoss && !(e.aggro || e.x > p.x - 40 || e.state === 'attack')) {
        // 未警戒的巡逻敌人不构成威胁
        if (e.x - p.x > 190) continue;
      }
      var info = e.attackInfo;
      var dx = p.x - e.x;
      var facing = e.facing || (dx >= 0 ? 1 : -1);
      var toward = dx * facing >= -12; // 玩家在敌人面朝方向
      var d = abs(dx);
      if (info.kind === 'rain') continue;
      var hits = info.hits || [];
      for (var h = 0; h < hits.length; h++) {
        var hit = hits[h];
        var key = e.uid + ':' + info.id + ':' + h;
        if (info.kind === 'lunge') {
          var lreach = (hit.range || 44) + 78 + 16;
          if (info.t < hit.at) {
            var lt = hit.at - info.t;
            if (toward && d <= lreach) {
              if (lt < soonest) soonest = lt;
              if (lt <= 0.16) list.push({ key: key, timeTo: lt, urgent: true, enemy: e, kind: 'lunge', dx: dx });
              else if (lt <= 0.42) list.push({ key: key, timeTo: lt, urgent: false, enemy: e, kind: 'lunge', dx: dx });
            }
          } else if (info.dash && !info.dash.stopped) {
            // 冲刺中：靠近即视为紧急
            if (d <= (hit.range || 44) + 34 + 26) {
              var tt = info.dash.hitLanded ? 0.5 : 0.05;
              if (tt < soonest) soonest = tt;
              if (!info.dash.hitLanded) list.push({ key: key, timeTo: 0.05, urgent: true, enemy: e, kind: 'lunge', dx: dx, dash: true });
            }
          }
        } else {
          var reach = (hit.range || 0) + 26;
          if (!toward || d > reach) continue;
          var timeTo = hit.at - info.t;
          // 判定窗口：命中前 0.16s 内，或正处于命中 active 内
          if (timeTo > 0.16) {
            if (timeTo < soonest) soonest = timeTo;
            if (timeTo >= 0.16 && timeTo <= 0.42) list.push({ key: key, timeTo: timeTo, urgent: false, enemy: e, kind: info.kind, dx: dx });
            continue;
          }
          if (timeTo >= -0.02) {
            if (timeTo < soonest) soonest = Math.max(0, timeTo);
            list.push({ key: key, timeTo: timeTo, urgent: true, enemy: e, kind: info.kind, dx: dx });
          }
        }
      }
    }
    // 投射物
    var projs = snap.projectilesList || [];
    for (var j = 0; j < projs.length; j++) {
      var pr = projs[j];
      if (pr.faction !== 'enemy' || !pr.vx) continue;
      var tHit = (p.x - pr.x) / pr.vx;
      if (tHit > 0 && tHit <= 0.42) {
        if (tHit < soonest) soonest = tHit;
        var pkey = 'proj:' + Math.round(pr.x) + ':' + Math.round(pr.vx);
        if (tHit <= 0.15) list.push({ key: pkey, timeTo: tHit, urgent: true, proj: pr, kind: 'projectile', dx: p.x - pr.x });
        else list.push({ key: pkey, timeTo: tHit, urgent: false, proj: pr, kind: 'projectile', dx: p.x - pr.x });
      }
    }
    return { list: list, soonest: soonest };
  }

  function assessAoe(snap) {
    var p = snap.player;
    var aoe = snap.delayedAoes || [];
    if (!aoe.length) return null;
    var inside = [];
    for (var i = 0; i < aoe.length; i++) {
      var a = aoe[i];
      if (abs(p.x - a.x) <= a.radius + 8) inside.push(a);
    }
    if (!inside.length) return null;
    var urgent = null;
    for (var j = 0; j < inside.length; j++) if (inside[j].delay <= 0.16) urgent = inside[j];
    // 选择逃跑方向：远离最近的落点
    var nearest = inside[0];
    for (var k = 1; k < inside.length; k++) if (Math.abs(p.x - inside[k].x) < Math.abs(p.x - nearest.x)) nearest = inside[k];
    var dir = p.x >= nearest.x ? 1 : -1;
    var bounds = snap.bossActive ? ((snap.chapter && snap.chapter.arena) || global.AV.CONFIG.world.bossArena) : { left: 30, right: ((snap.chapter && snap.chapter.width) || global.AV.CONFIG.world.width) - 30 };
    if (p.x + dir * 60 < bounds.left + 6 || p.x + dir * 60 > bounds.right - 6) dir = -dir;
    return { inside: inside, urgent: urgent, dir: dir };
  }

  function decide(snap, mem) {
    mem = mem || {};
    if (!mem.handled) mem.handled = {};
    var out = { left: false, right: false, guard: false, taps: [] };
    if (!snap || snap.state !== 'playing' || !snap.player || snap.player.state === 'dead') return out;
    var p = snap.player;
    var now = snap.time;
    var bossFight = !!snap.bossActive;
    var cfg = global.AV.CONFIG;
    var skills = snap.progress.unlockedSkills || [];

    // 目标
    var target = null;
    var enemies = snap.enemies || [];
    var best = 1e9;
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (e.dead) continue;
      if (bossFight) {
        if (!(e.isBoss || e.isMidBoss)) continue;
      } else if (e.isBoss || e.isMidBoss) continue;
      var d = abs(e.x - p.x);
      var active = bossFight || e.aggro || e.state === 'attack' || (e.x > p.x && d <= 165) || d <= 135;
      if (!active) continue;
      if (d < best) { best = d; target = e; }
    }
    if (bossFight && !target) target = enemies.filter(function (x) { return x.isBoss; })[0] || null;
    // 有仇恨的敌人优先于仅靠近的巡逻敌人
    if (target && !bossFight && !target.aggro && target.state !== 'attack') {
      for (var j = 0; j < enemies.length; j++) {
        var aj = enemies[j];
        if (aj.dead || aj.isBoss) continue;
        if (aj.aggro && abs(aj.x - p.x) < 240) { target = aj; best = abs(aj.x - p.x); break; }
      }
    }

    // 建立威胁与 AoE 评估
    var threatInfo = buildThreats(snap, mem);
    var urgent = [];
    for (var t = 0; t < threatInfo.list.length; t++) {
      var th = threatInfo.list[t];
      if (!th.urgent) continue;
      var handledAt = mem.handled[th.key];
      if (handledAt !== undefined && now - handledAt < 0.27) continue;
      urgent.push(th);
    }
    urgent.sort(function (a, b) { return a.timeTo - b.timeTo; });
    var aoe = assessAoe(snap);
    var incomingSoon = threatInfo.soonest <= 0.34 || (aoe && aoe.inside.length > 0);

    // 1) 落火：需要立刻闪避
    if (aoe && aoe.urgent) {
      var akey = 'aoe:' + Math.round(aoe.urgent.x) + ':' + Math.round(aoe.urgent.delay * 20);
      var aHandled = mem.handled[akey];
      if (aHandled === undefined || now - aHandled > 0.3) {
        mem.handled[akey] = now;
        if (p.stamina >= DODGE_COST) {
          if (aoe.dir > 0) out.right = true; else out.left = true;
          out.taps.push('dodge');
          return out;
        }
      }
    }

    // 2) 近战/投射物紧急闪避
    if (urgent.length > 0) {
      // 清理过期记录
      for (var hk in mem.handled) if (Object.prototype.hasOwnProperty.call(mem.handled, hk) && now - mem.handled[hk] > 1.2) delete mem.handled[hk];
      var u = urgent[0];
      mem.handled[u.key] = now;
      if (p.stamina >= DODGE_COST) {
        // 朝远离攻击来源的方向闪避（若远离会撞墙则朝中心）
        var srcX = u.enemy ? u.enemy.x : (u.proj ? u.proj.x : p.x);
        var away = p.x >= srcX ? 1 : -1;
        var bounds = bossFight ? ((snap.chapter && snap.chapter.arena) || cfg.world.bossArena) : { left: 26, right: ((snap.chapter && snap.chapter.width) || cfg.world.width) - 26 };
        if (p.x + away * 68 < bounds.left + 6 || p.x + away * 68 > bounds.right - 6) away = -away;
        if (away > 0) out.right = true; else out.left = true;
        out.taps.push('dodge');
        return out;
      }
      // 精力不足：尝试用带无敌帧的技能顶招（优先 E/Q，R 也可），否则举盾
      var iframeSkill = null;
      var order = ['shadow_raid', 'flame_whirl', 'fire_lance', 'flame_wave', 'ember_slash', 'skyfall', 'finale', 'ember_aegis'];
      for (var si = 0; si < order.length; si++) {
        var sid = order[si];
        if (skills.indexOf(sid) < 0) continue;
        var sd = cfg.skills[sid];
        if (((p.cooldowns && p.cooldowns[sid]) || 0) > 0.001) continue;
        if (p.stamina >= sd.stamina) { iframeSkill = sid; break; }
      }
      if (iframeSkill && p.state !== 'dodge' && p.state !== 'hitstun' && p.state !== 'heal') {
        if (p.facing !== sign((u.enemy ? u.enemy.x : p.x) - p.x)) { if (u.enemy && u.enemy.x < p.x) out.left = true; else out.right = true; }
        out.taps.push('skill:' + iframeSkill);
        return out;
      }
      out.guard = true;
      return out;
    }

    // 3) 落火：先走位，离开覆盖范围
    if (aoe && aoe.inside.length > 0) {
      var dirA = aoe.dir;
      if (dirA > 0) out.right = true; else out.left = true;
      // 如果即将落地且 0.16s 内还在圈内，直接闪避
      if (aoe.urgent) out.taps.push('dodge');
      return out;
    }

    // 4) 回血：在安全窗口内
    if (p.flasks > 0 && p.hp / p.maxHp <= 0.6 && (p.state === 'idle' || p.state === 'run') && threatInfo.soonest > 0.55) {
      // 确认范围内没有紧贴的敌人攻击前摇（soonest 已覆盖 0.42s 内；再检查是否有任何敌人正在攻击且距离近）
      var safeHeal = true;
      for (var he = 0; he < enemies.length; he++) {
        var ee = enemies[he];
        if (!ee.dead && ee.attackInfo && abs(ee.x - p.x) < 150) {
          var lastAt = 0;
          for (var hh = 0; hh < ee.attackInfo.hits.length; hh++) lastAt = Math.max(lastAt, ee.attackInfo.hits[hh].at + (ee.attackInfo.hits[hh].active || 0.12));
          if (ee.attackInfo.t <= lastAt + 0.25) { safeHeal = false; break; }
        }
      }
      if (safeHeal) {
        out.taps.push('heal');
        return out;
      }
    }

    // 5) 进攻 / 走位
    if (!target) {
      // 没有目标：向右推进（检查点/关卡推进由外层驱动）
      out.right = true;
      return out;
    }
    var dxT = target.x - p.x;
    var dT = abs(dxT);
    var isBoss = !!(target.isBoss || target.isMidBoss);
    var half = isBoss ? 15 : (target.type === 'sentinel' ? 12 : 9);
    var desired = isBoss ? 46 : (target.type === 'acolyte' || target.type === 'ice_warlock' || target.type === 'ember_priest' || target.type === 'wind_bolter' ? 34 : (target.type === 'sentinel' || target.type === 'shadow_knight' ? 50 : (target.type === 'forge_golem' || target.type === 'frost_guard' ? 40 : 36)));
    var staggered = target.state === 'poisebreak' || target.state === 'stagger' || target.state === 'roar' || target.state === 'hurt';
    var faceDir = sign(dxT) || p.facing || 1;

    // 目标在远距离（> desired+6）→ 靠近
    if (dT > desired + 8) {
      if (dxT > 0) out.right = true; else out.left = true;
      // 靠近途中若够得着技能，可以放远程起手（只放 R 天陨/ E 影袭/ Q 余烬斩）
      if (p.state === 'idle' || p.state === 'run') {
        var reserve0 = 16;
        if (skills.indexOf('skyfall') >= 0 && ((p.cooldowns.skyfall || 0) <= 0.001) && p.stamina >= cfg.skills.skyfall.stamina + reserve0 && dT <= 122) {
          out.taps.push('skill:skyfall'); return out;
        }
        if (skills.indexOf('ember_slash') >= 0 && ((p.cooldowns.ember_slash || 0) <= 0.001) && p.stamina >= cfg.skills.ember_slash.stamina + reserve0 && dT <= 118) {
          out.taps.push('skill:ember_slash'); return out;
        }
        if (skills.indexOf('shadow_raid') >= 0 && ((p.cooldowns.shadow_raid || 0) <= 0.001) && p.stamina >= cfg.skills.shadow_raid.stamina + reserve0 && dT <= 96) {
          out.taps.push('skill:shadow_raid'); return out;
        }
      }
      return out;
    }

    // 面向目标
    if (sign(dxT) !== 0 && p.facing !== faceDir) {
      if (faceDir > 0) out.right = true; else out.left = true;
    }

    // 精力不足且目标未硬直：后撤等回复
    if (p.stamina < DODGE_COST + 4 && !staggered) {
      if (dxT > 0) out.left = true; else out.right = true;
      return out;
    }

    // 攻击 / 技能（只在 idle/run 时起手技能；攻击状态下用轻击续连）
    if (incomingSoon && !staggered) {
      // 敌人快出手了：不贪刀，准备下一帧闪避
      return out;
    }

    if (p.state === 'idle' || p.state === 'run') {
      var reserve = staggered ? 0 : 17;
      var hitDist = dT - half;
      var canSkill = function (id, costExtra) {
        if (skills.indexOf(id) < 0) return false;
        if (((p.cooldowns && p.cooldowns[id]) || 0) > 0.001) return false;
        var sd = cfg.skills[id];
        return p.stamina >= sd.stamina + (costExtra === undefined ? reserve : costExtra);
      };
      // 处决/破防：先重击破韧
      if (target.broken && hitDist <= 60 && p.stamina >= cfg.attacks.heavy.stamina + reserve) {
        out.taps.push('heavy'); return out;
      }
      // 近身多段：炽焰回旋（2 段 360°）
      if (canSkill('flame_whirl') && hitDist <= 78) {
        out.taps.push('skill:flame_whirl'); return out;
      }
      // 中距离直线：贯日炎枪（穿透 180）/ 炎龙破（穿透 220）
      if (canSkill('flame_wave') && hitDist <= 200 && hitDist > 34) {
        out.taps.push('skill:flame_wave'); return out;
      }
      if (canSkill('fire_lance') && hitDist <= 168 && hitDist > 30) {
        out.taps.push('skill:fire_lance'); return out;
      }
      // 余火壁垒：血量不满或有护盾需求时开盾
      if (canSkill('ember_aegis') && !p.aegis && hitDist <= 96 && p.hp < p.maxHp * 0.95) {
        out.taps.push('skill:ember_aegis'); return out;
      }
      // 终结技 / 天陨 / 影袭 / 余烬斩
      if (canSkill('finale') && hitDist <= 118) { out.taps.push('skill:finale'); return out; }
      if (canSkill('skyfall') && hitDist <= 118) { out.taps.push('skill:skyfall'); return out; }
      if (canSkill('shadow_raid') && hitDist <= 96) { out.taps.push('skill:shadow_raid'); return out; }
      if (canSkill('ember_slash') && hitDist <= 112) { out.taps.push('skill:ember_slash'); return out; }
      if (hitDist <= 46) {
        if (staggered && p.stamina >= cfg.attacks.heavy.stamina + 8) { out.taps.push('heavy'); return out; }
        if (p.stamina >= cfg.attacks.light1.stamina) { out.taps.push('light'); return out; }
        return out;
      }
      // 够不着：继续贴近
      return out;
    }
    if (p.state === 'attack') {
      // 当前攻击后摇中：若目标仍在轻击范围且精力足够，预输入下一段轻击
      if (hitDist <= 50 && p.stamina >= cfg.attacks.light1.stamina) {
        var a = p.action;
        if (a && a.type === 'attack') {
          // 轻击连段窗口结束前 0.16s 内才按，避免空放
          var remain = (a.duration || 0) - (a.t || 0);
          if (remain <= 0.2 && (a.id || '').indexOf('light') === 0) out.taps.push('light');
          else if (remain <= 0.16 && a.id === 'heavy') out.taps.push('light');
        }
      }
      return out;
    }
    // dodge/heal/hitstun/skill/guard 等状态：让当前动作完成
    return out;
  }

  global.AshenQA = global.AshenQA || {};
  global.AshenQA.BotCore = { decide: decide, version: 1 };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.AshenQA.BotCore;
})(typeof window !== 'undefined' ? window : globalThis);
