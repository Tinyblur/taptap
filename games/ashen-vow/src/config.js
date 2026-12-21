/*
 * 《余火誓约 EMBER VOW》v1.1 — 单一数据源配置
 * 所有数值以 01-prd.md 定稿为准；浏览器 classic script + Node require 均可加载。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  var CONFIG = {
    version: 2,
    title: '余火誓约',
    titleEn: 'EMBER VOW',
    tagline: '余火将熄，誓约未冷。',
    saveKey: 'ashen_vow_save_v1',
    consentKey: 'ashen_vow_consent_v1',
    analyticsKey: 'ashen_vow_analytics_v1',

    design: { lowH: 270, lowW: 480, lowWMax: 600, logicalH: 540 },
    storagePrefix: 'ashen_vow',

    palette: {
      bg0: '#070812', bg1: '#0d0f1c', bg2: '#171a2c', bg3: '#252941',
      fog: '#3a3c5c', stoneDark: '#151724', stone: '#252940', stoneLight: '#41466a',
      ash: '#c7c0b2', bone: '#efe7d2', white: '#fff7e6', muted: '#8a86a0',
      ember: '#ff8a3d', emberDeep: '#e5484d', gold: '#ffd166', goldPale: '#fff3c4',
      teal: '#4ad6c8', cyan: '#7df9ff', violet: '#9b6bff', violetDeep: '#5b3fc4',
      hp: '#e5484d', hpDark: '#4a1824', hpChunk: '#ffb347', stamina: '#58c97a',
      danger: '#ff3b4e', ink: '#0b0b12'
    },

    player: {
      maxHp: 120,
      maxStamina: 110,
      staminaRegen: 28,
      staminaRegenDelay: 0.45,
      speed: 104,
      flasks: 4,
      flaskHeal: 50,
      flaskUseTime: 0.45,
      flaskMoveFactor: 0.55,
      hurtInvuln: 0.60,
      hitstun: 0.20,
      knockback: 13,
      parryWindow: 0.20,
      blockDamageMul: 0.15,
      blockStaminaMul: 0.75,
      guardBreakStun: 0.50,
      reviveInvuln: 2.0,
      attackBuffer: 0.25,
      bodyHalf: 8,
      combo: {
        window: 3.0,
        tiers: [
          { count: 3, damageMul: 0.08, text: '余火渐盛' },
          { count: 5, damageMul: 0.15, text: '烈焰缠身' },
          { count: 10, damageMul: 0.25, text: '不熄之怒' }
        ],
        milestones: [
          { count: 3, text: '余火渐盛', damageMul: 0.08 },
          { count: 5, text: '烈焰缠身', damageMul: 0.15 },
          { count: 10, text: '不熄之怒', damageMul: 0.25 }
        ]
      },
      crit: { chance: 0.18, multiplier: 1.65 },
      dodge: {
        cost: 14, speed: 244, duration: 0.30, iframeStart: 0.02, iframeEnd: 0.24,
        cooldown: 0.08, afterimages: 5, perfectRefund: 8, perfectBuff: 0.35,
        perfectBuffDuration: 1.8
      },
      onKill: {
        normal: { hpPct: 0.05, stamina: 8 },
        elite: { hpPct: 0.12, stamina: 15 },
        boss: { hpPct: 0.20, stamina: 25 }
      },
      execute: {
        breakDamageMul: 1.35, executeHpPct: 0.15, executeNonBossOnly: true,
        executeHitstopMs: 140, executeShake: 0.9, executeSlowmo: 0.12
      },
      emberWarmth: { duration: 2.5, damageTakenMul: 0.8, counterDamageMul: 0.15 },
      asylum: { enabledByDefault: false, damageTakenMul: 0.75, staminaCostMul: 0.85 }
    },

    /* 轻/重攻击帧数据：startup → active → recovery（秒） */
    attacks: {
      light1: {
        id: 'light1', label: '轻击·一', startup: 0.10, active: 0.09, recovery: 0.24,
        damage: 15, stamina: 8, reach: 46, lunge: 8, poise: 10, knockback: 16,
        hitstop: 50, shake: 0.20, hitstun: 0.24, slashStyle: 'light1', slashRadius: 42, next: 'light2'
      },
      light2: {
        id: 'light2', label: '轻击·二', startup: 0.11, active: 0.09, recovery: 0.25,
        damage: 18, stamina: 8, reach: 48, lunge: 10, poise: 12, knockback: 18,
        hitstop: 55, shake: 0.24, hitstun: 0.25, slashStyle: 'light2', slashRadius: 44, next: 'light3'
      },
      light3: {
        id: 'light3', label: '轻击·三', startup: 0.16, active: 0.11, recovery: 0.36,
        damage: 26, stamina: 11, reach: 54, lunge: 16, poise: 22, knockback: 34,
        hitstop: 85, shake: 0.40, hitstun: 0.38, slashStyle: 'light3', slashRadius: 52, next: null
      },
      heavy: {
        id: 'heavy', label: '重击·破', startup: 0.34, active: 0.13, recovery: 0.40,
        damage: 40, stamina: 18, reach: 60, lunge: 18, poise: 32, knockback: 44,
        hitstop: 110, shake: 0.55, hitstun: 0.45, slashStyle: 'heavy', slashRadius: 58, next: null,
        critBonus: 0.05
      }
    },

    /* 主动技能：6 个。解锁条件由 progression.js 根据 config 统一判定。 */
    skills: {
      ember_slash: {
        id: 'ember_slash', name: '余烬斩', key: 'Q', icon: '烬', color: '#ff8a3d', slot: 0,
        unlock: { type: 'initial', text: '初始觉醒', short: '初始' },
        desc: '向前突进并斩出炽焰弧光，造成 32 点伤害；突进瞬间无敌，命中回复 6 精力。',
        stamina: 18, cooldown: 5, damage: 32, reach: 96, lunge: 62,
        poise: 28, knockback: 32, hitstop: 85, shake: 0.50, iframe: 0.28,
        slashStyle: 'skill_ember', recover: 0.26, hits: 1, healStamina: 6
      },
      flame_whirl: {
        id: 'flame_whirl', name: '炽焰回旋', key: '1', icon: '旋', color: '#ff5a3c', slot: 1,
        unlock: { type: 'achievement', id: 'first_blood', text: '成就「初次熄灭」：击败任意 1 名敌人', short: '初次熄灭' },
        desc: '以自身为中心旋出 360° 烈焰火轮，两段各造成 20 点伤害并击退；施放期间无敌。',
        stamina: 24, cooldown: 7, damage: 20, hits: 2, hitInterval: 0.18, shape: 'aoe', radius: 74,
        poise: 20, knockback: 34, hitstop: 55, finalHitstop: 85, shake: 0.50, iframe: 0.32,
        slashStyle: 'skill_whirl', recover: 0.30
      },
      fire_lance: {
        id: 'fire_lance', name: '贯日炎枪', key: '2', icon: '枪', color: '#fff0b3', slot: 2,
        unlock: { type: 'achievement', id: 'combo_5', text: '成就「五连烈焰」：单次连击达到 5', short: '五连烈焰' },
        desc: '向前方贯出炎枪火线，穿透所有敌人造成 44 点伤害并附加灼烧（3 秒共 18 点）；施放瞬间无敌。',
        stamina: 30, cooldown: 8, damage: 44, range: 180, width: 26, pierce: true, shape: 'line',
        lunge: 16, poise: 30, knockback: 18, hitstop: 70, shake: 0.45, iframe: 0.26,
        burn: { dps: 6, duration: 3, tickInterval: 0.5, tickDamage: 3, stack: false, refresh: true },
        slashStyle: 'skill_lance', recover: 0.30, hits: 1
      },
      shadow_raid: {
        id: 'shadow_raid', name: '影袭', key: 'E', icon: '影', color: '#9b6bff', slot: 3,
        unlock: { type: 'elite', text: '击败精英「灰铠哨兵」', short: '击败灰铠哨兵' },
        desc: '化作三道残影连斩前方目标，每段 14 点伤害，末段触发短暂慢动作；过程中无敌。',
        stamina: 17, cooldown: 4.5, damage: 14, hits: 3, reach: 108, dash: 70,
        poise: 10, knockback: 10, hitstop: 40, finalHitstop: 95, finalSlowmo: 0.20,
        iframe: 0.42, slashStyle: 'skill_shadow', recover: 0.28, hitInterval: 0.10
      },
      skyfall: {
        id: 'skyfall', name: '归烬·天陨', key: 'R', icon: '陨', color: '#ffd166', slot: 4,
        unlock: { type: 'achievement', id: 'combo_10', text: '成就「十连余火」：单次连击达到 10', short: '十连余火' },
        desc: '跃起后引落余烬陨星砸向大地，对半径 88 内敌人造成 56 点伤害并击飞；落地瞬间无敌。',
        stamina: 36, cooldown: 11, damage: 56, radius: 88, targetRange: 90, lunge: 70,
        poise: 55, knockback: 54, hitstop: 130, shake: 0.82, iframe: 0.55,
        slashStyle: 'skill_skyfall', leapTime: 0.30, recover: 0.34, hits: 1
      },
      finale: {
        id: 'finale', name: '终式·薪火', key: 'F', icon: '薪', color: '#fff3c4', slot: 5,
        unlock: { type: 'boss', text: '首次击败 Boss「无冠者·厄瑞波斯」后解锁（新周目/再战可用）', short: '击败无冠者' },
        desc: '将余火尽数点燃，化作五段薪火连斩与终末爆裂；这是无冠者陨落后才真正属于你的力量。',
        stamina: 48, cooldown: 15, damage: 21, hits: 5, finalDamage: 54, finalRadius: 102, reach: 116, dash: 88,
        poise: 64, knockback: 30, hitstop: 40, finalHitstop: 150, finalSlowmo: 0.26,
        iframe: 0.68, slashStyle: 'skill_finale', recover: 0.34, hitInterval: 0.085
      }
    },

    skillOrder: ['ember_slash', 'flame_whirl', 'fire_lance', 'shadow_raid', 'skyfall', 'finale'],

    passives: {
      ember_heart: {
        id: 'ember_heart', name: '余火之心', icon: '心', color: '#ffd166',
        desc: '最大生命 +24，全部伤害 +10%。', unlock: { type: 'boss', text: '首次击败 Boss「无冠者·厄瑞波斯」' },
        effects: { maxHp: 24, damageMul: 0.10 }
      },
      counter_ember: {
        id: 'counter_ember', name: '逆火之躯', icon: '逆', color: '#ff8a3d',
        desc: '弹反成功时回复 10 精力与 8 生命。', unlock: { type: 'challenge', id: 'boss_parry_2', text: '挑战：单场无冠者 Boss 战中成功弹反 2 次' },
        effects: { parryStamina: 10, parryHeal: 8 }
      },
      read_eye: {
        id: 'read_eye', name: '识破之眼', icon: '识', color: '#66e6ff',
        desc: '弹反窗口 +25%，完美闪避额外返还 6 精力。', unlock: { type: 'achievement', id: 'parry_3', text: '成就「以守为攻」：累计弹反 3 次' },
        effects: { parryWindowMul: 0.25, perfectDodgeRefund: 6 }
      }
    },
    passiveOrder: ['ember_heart', 'counter_ember', 'read_eye'],

    bossChallenge: {
      id: 'boss_parry_2', name: '逆火试炼', desc: '在单场无冠者 Boss 战中成功弹反 2 次，解锁被动「逆火之躯」。',
      metric: 'bossParryCount', target: 2, passiveId: 'counter_ember'
    },

    /* 成就：10 个，全部不依赖广告。 */
    achievements: [
      { id: 'first_blood', name: '初次熄灭', desc: '击败任意 1 名敌人', metric: 'kills', target: 1, icon: '灭' },
      { id: 'combo_5', name: '五连烈焰', desc: '单次连击达到 5', metric: 'maxCombo', target: 5, icon: '焰' },
      { id: 'first_rest', name: '余火小憩', desc: '在余火祭坛休息 1 次', metric: 'rests', target: 1, icon: '憩' },
      { id: 'perfect_dodge_1', name: '于无影处', desc: '完成 1 次完美闪避', metric: 'perfectDodges', target: 1, icon: '闪' },
      { id: 'combo_10', name: '十连余火', desc: '单次连击达到 10', metric: 'maxCombo', target: 10, icon: '连' },
      { id: 'parry_3', name: '以守为攻', desc: '累计成功弹反 3 次', metric: 'parries', target: 3, icon: '弹' },
      { id: 'elite_sentinel', name: '断桥守卫', desc: '击败精英「灰铠哨兵」', metric: 'eliteDefeated', target: 1, icon: '卫' },
      { id: 'boss_slayer', name: '无冠者终焉', desc: '击败 Boss「无冠者·厄瑞波斯」', metric: 'bossDefeated', target: 1, icon: '冠' },
      { id: 'lore_3', name: '拾烬者', desc: '收集全部 3 处余火碑文', metric: 'loreCount', target: 3, icon: '碑' },
      { id: 'quench_3', name: '炉火纯青', desc: '在余火祭坛淬火强化 3 次', metric: 'quenchLevel', target: 3, icon: '炉' }
    ],

    milestones: {
      awaken: { id: 'awaken', name: '苏醒', desc: '踏上余烬之路', initial: true }
    },

    upgrade: { maxLevel: 5, baseCost: 80, costStep: 50, hpPerLevel: 10, damagePerLevel: 0.05, name: '淬火强化' },

    enemies: {
      husk: {
        id: 'husk', name: '烬骸', title: '灰烬中爬起的旧誓', maxHp: 34, poise: 18, poiseRegen: 10, speed: 40,
        aggroRange: 145, deaggroRange: 300, patrol: 24, bodyHalf: 9, height: 34, soulValue: 18,
        staggerTime: 0.28, poiseBreakTime: 0.90, hitFlashTime: 0.085, knockbackResist: 0.2,
        attackCooldownMin: 0.75, attackCooldownMax: 1.15, preferredRange: 38,
        attacks: {
          slash: {
            id: 'slash', windup: 0.56, active: 0.12, recovery: 0.62, damage: 9, range: 44, poise: 14,
            lunge: 16, parryable: true, kind: 'melee', slashStyle: 'boss'
          }
        }
      },
      acolyte: {
        id: 'acolyte', name: '投火侍从', title: '把余火递向深渊的人', maxHp: 24, poise: 12, poiseRegen: 8, speed: 28,
        aggroRange: 168, deaggroRange: 330, patrol: 12, bodyHalf: 8, height: 34, soulValue: 16,
        staggerTime: 0.3, poiseBreakTime: 0.9, hitFlashTime: 0.085, knockbackResist: 0.25,
        attackCooldownMin: 1.70, attackCooldownMax: 2.30, preferredRange: [92, 155], preferredMin: 92, preferredMax: 155,
        keepAway: 86, backstepSpeed: 30,
        attacks: {
          firebolt: {
            id: 'firebolt', windup: 0.72, active: 0.05, recovery: 0.56, damage: 8, poise: 10,
            kind: 'projectile', parryable: true, projectile: {
              speed: 132, radius: 5, life: 3.6, color: '#ff7b3a', reflectDamage: 24, reflectSpeed: 210
            }
          }
        }
      },
      sentinel: {
        id: 'sentinel', name: '灰铠哨兵', title: '断桥的守誓者', maxHp: 160, poise: 38, poiseRegen: 10, speed: 36,
        aggroRange: 108, deaggroRange: 340, patrol: 28, bodyHalf: 12, height: 42, soulValue: 70,
        elite: true, permanent: true, staggerTime: 0.34, poiseBreakTime: 1.25, hitFlashTime: 0.075, knockbackResist: 0.55,
        attackCooldownMin: 0.85, attackCooldownMax: 1.30, arena: { left: 1064, right: 1198 },
        enrage: { thresholdPct: 0.5, speedMul: 1.10, cooldownMul: 0.85, damageMul: 1.05 },
        attacks: {
          sweep: {
            id: 'sweep', windup: 0.74, active: 0.14, recovery: 0.78, damage: 15, poise: 26,
            range: 76, lunge: 16, parryable: true, kind: 'melee', slashStyle: 'boss'
          },
          lunge: {
            id: 'lunge', windup: 0.68, active: 0.26, recovery: 0.85, damage: 17, poise: 28,
            range: 44, lunge: 62, dashSpeed: 238, parryable: true, kind: 'lunge', slashStyle: 'boss',
            minRange: 62, maxRange: 142
          }
        }
      },
      boss: {
        id: 'boss', name: '无冠者·厄瑞波斯', title: 'THE UNCROWNED', maxHp: 330, poise: 60, poiseRegen: 7, speed: 46,
        aggroRange: 9999, deaggroRange: 9999, patrol: 0, bodyHalf: 15, height: 58, soulValue: 150,
        elite: true, boss: true, permanent: true, staggerTime: 0.3, poiseBreakTime: 1.35, hitFlashTime: 0.07, knockbackResist: 0.88,
        arena: { left: 1304, right: 1572, center: 1440, trigger: 1312 },
        phase2Threshold: 0.5, phase2DamageMul: 1.08,
        phase2SpeedScale: 1.18, phase2CooldownScale: 0.86,
        idleP1: [0.85, 1.10], idleP2: [0.55, 0.80],
        attacks: {
          double_slash: {
            id: 'double_slash', kind: 'combo', recovery: 0.75, parryable: true, slashStyle: 'boss',
            hits: [
              { at: 0.68, active: 0.12, damage: 14, range: 88, poise: 22, lunge: 10, parryable: true },
              { at: 1.16, active: 0.12, damage: 14, range: 92, poise: 22, lunge: 14, parryable: true }
            ]
          },
          lunge_slash: {
            id: 'lunge_slash', kind: 'lunge', recovery: 0.88, parryable: true, slashStyle: 'boss',
            hits: [{ at: 0.64, active: 0.26, damage: 17, range: 58, poise: 26, lunge: 66, dashSpeed: 240, parryable: true }]
          },
          ground_slam: {
            id: 'ground_slam', kind: 'slam', recovery: 0.95, parryable: false, slashStyle: 'boss',
            hits: [{ at: 0.90, active: 0.14, damage: 19, radius: 104, poise: 34, parryable: false }]
          },
          crown_breaker: {
            id: 'crown_breaker', kind: 'combo', recovery: 1.05, parryable: true, slashStyle: 'boss',
            hits: [
              { at: 0.64, active: 0.11, damage: 13, range: 84, poise: 18, lunge: 10, parryable: true },
              { at: 1.10, active: 0.11, damage: 13, range: 88, poise: 18, lunge: 14, parryable: true },
              { at: 1.58, active: 0.14, damage: 19, range: 98, poise: 28, lunge: 18, parryable: true, shake: 0.55 }
            ]
          },
          ember_rain: {
            id: 'ember_rain', kind: 'rain', recovery: 0.88, parryable: false, slashStyle: 'boss',
            hits: [{ at: 0.88, active: 0.90, damage: 11, radius: 28, poise: 10, parryable: false, waves: 3, waveInterval: 0.34 }]
          }
        },
        /* BossAI 选招参数（与 boss-ai.js 默认值 parity 单测保持一致） */
        ai: {
          phase2Threshold: 0.5,
          phase2SpeedScale: 1.18,
          phase2CooldownScale: 0.86,
          idleMinP1: 0.85, idleMaxP1: 1.10,
          idleMinP2: 0.55, idleMaxP2: 0.80,
          roarDuration: 1.15,
          attacks: [
            { id: 'double_slash', phases: [1, 2], minRange: 35, maxRange: 95, weight: 3, cooldown: 1.5, windup: 0.68, active: 0.12, gap: 0.36, active2: 0.12, recovery: 0.75, damage: [14, 14], parryable: true },
            { id: 'lunge_slash', phases: [1, 2], minRange: 85, maxRange: 220, weight: 2, cooldown: 2.2, windup: 0.64, active: 0.26, recovery: 0.88, damage: [17], parryable: true, redLineTelegraph: true },
            { id: 'ground_slam', phases: [1, 2], minRange: 0, maxRange: 110, maxRangeP2: 124, weight: 2, cooldown: 2.4, windup: 0.90, active: 0.14, recovery: 0.95, damage: [19], parryable: true },
            { id: 'crown_breaker', phases: [2], minRange: 30, maxRange: 100, weight: 3, cooldown: 2.9, windup: 0.64, active: 0.11, gap: 0.35, active2: 0.11, gap2: 0.37, active3: 0.14, recovery: 1.05, damage: [13, 13, 19], parryable: true },
            { id: 'ember_rain', phases: [2], minRange: 70, maxRange: 320, weight: 2, cooldown: 3.6, windup: 0.88, active: 0.90, waveInterval: 0.34, recovery: 0.88, damage: [11, 11, 11], parryable: false }
          ]
        }
      }
    },

    world: {
      width: 1770, height: 270, groundY: 210,
      viewMinWidth: 480, viewMaxWidth: 600,
      spawnX: 108,
      camera: { lookAhead: 18, smooth: 6.5, bossCenter: 1440 },
      bossArena: { left: 1300, right: 1578, trigger: 1312, center: 1440, gateX: 1300, bossX: 1480 },
      interactRadius: 34, checkpointRadius: 40, loreRadius: 34, corpseRadius: 46,
      checkpoints: [
        { id: 'cp_camp', index: 0, name: '残火营火', subtitle: '灰烬回廊 · 起点', x: 70, spawnX: 112, zone: '灰烬回廊' },
        { id: 'cp_bridge', index: 1, name: '断桥祭坛', subtitle: '灰烬回廊 · 断桥前', x: 655, spawnX: 678, zone: '灰烬回廊' },
        { id: 'cp_throne', index: 2, name: '王座前厅', subtitle: '王座前厅 · 雾门之前', x: 1242, spawnX: 1254, zone: '王座前厅' }
      ],
      zones: [
        { id: 'zone_ash', name: '灰烬回廊', subtitle: 'ASHEN CORRIDOR', start: 0, end: 680, theme: 'ruins' },
        { id: 'zone_bridge', name: '断誓长桥', subtitle: 'OATHBREAK BRIDGE', start: 680, end: 1210, theme: 'bridge' },
        { id: 'zone_throne', name: '王座前厅', subtitle: 'THE UNCROWNED HALL', start: 1210, end: 1770, theme: 'throne' }
      ],
      lore: [
        {
          id: 'lore_1', x: 200, title: '余火纪事 · 一',
          lines: ['钟楼倒塌那夜，王把名字典当给了灰烬。', '从此无人记得他的加冕，只记得那顶空悬的王冠。']
        },
        {
          id: 'lore_2', x: 722, title: '余火纪事 · 二',
          lines: ['无冠者并非失去名字，而是把名字铸成了锁。', '锁住了王座，也锁住了这座城最后一缕余火。']
        },
        {
          id: 'lore_3', x: 1206, title: '余火纪事 · 三',
          lines: ['后来者，你捡起的每一粒余火，都是前人没说完的誓。', '若你走到王座前——别替他戴上王冠，替他熄灭它。']
        }
      ],
      enemySpawns: [
        { id: 'husk_1', type: 'husk', x: 365, patrol: 26 },
        { id: 'acolyte_1', type: 'acolyte', x: 480 },
        { id: 'husk_2', type: 'husk', x: 590, patrol: 22 },
        { id: 'husk_3', type: 'husk', x: 860, patrol: 24 },
        { id: 'acolyte_2', type: 'acolyte', x: 940 },
        { id: 'husk_4', type: 'husk', x: 1010, patrol: 20 },
        { id: 'sentinel_1', type: 'sentinel', x: 1130, patrol: 28 }
      ],
      bossSpawn: { id: 'boss_1', type: 'boss', x: 1480 }
    },

    ads: {
      placements: {
        revive: {
          id: 'revive', label: '观看激励视频 · 原地复活', short: '原地复活', rekindleLabel: '观看激励视频 · 余火重燃（原地复活）',
          desc: '完整观看后原地复活：恢复 60% 生命与全部精力，获得 2 秒无敌；本场 Boss 保留当前血量与阶段；不补余火露。广告时长以平台为准。',
          rekindleDesc: '完整观看后原地复活，回满生命与精力，获得 3 秒无敌，清除敌方弹幕、落火与红圈判定；本场 Boss 保留当前血量与阶段；不补余火露。广告时长以平台为准。'
        },
        drop_protect: {
          id: 'drop_protect', label: '观看激励视频 · 守护余火', short: '守护余火',
          desc: '完整观看后本次携带的余火全额返还且不产生余火堆，并回到最近的余火祭坛并回满状态（每局最多 2 次）。广告时长以平台为准。'
        },
        altar_blessing: {
          id: 'altar_blessing', label: '观看激励视频 · 焚香祝祷', short: '焚香祝祷',
          desc: '完整观看后获得本祭坛周期临时祝祷：伤害 +15%、受到伤害 -10%，持续至下次休息或放弃回祭坛（每周期限 1 次）。广告时长以平台为准。'
        }
      },
      supportedPlacements: ['revive', 'drop_protect', 'altar_blessing'],
      provider: 'auto',
      cooldownMs: 20000,
      firstLaunchDelayMs: 60000,
      loadTimeoutMs: 8000,
      closeSafetyMs: 120000,
      armDelayMs: 450,
      limits: { perRun: 5, perBoss: 2, perCheckpoint: 0, perRunDropProtect: 2, perCycleBlessing: 1 },
      revive: { hpRatio: 0.6, invulnMs: 2000, clearHazards: true, bossIdleMs: 1500 },
      rekindle: { afterDeaths: 3, hpRatio: 1.0, staminaRatio: 1.0, invulnMs: 3000, clearHazards: true, bossIdleMs: 2000, perBossExtra: 1 },
      altarBlessing: { damageMul: 0.15, damageTakenMul: 0.9, duration: 'checkpointCycle' },
      labels: {
        notCompleted: '广告未完成，可回祭坛继续。',
        unavailable: '广告当前不可用，可正常回祭坛继续。',
        noConsent: '未开启广告，可正常回祭坛继续。',
        noHost: '当前环境未提供激励视频，可正常游玩。',
        cooldown: '广告冷却中，还剩 {time}',
        runLimit: '本次旅程的复活次数已用尽，可回祭坛继续。',
        bossLimit: '本场 Boss 战的复活次数已用尽，可回祭坛继续。',
        dropLimit: '本次旅程的守护余火次数已用尽。',
        blessingUsed: '本祭坛周期已使用祝祷，休息后可再次祈愿。',
        declinedNote: '已选择不启用广告：广告入口已隐藏，核心玩法不受影响；可随时在「隐私与广告」中重新选择。'
      },
      mockDurationMs: 3000
    },

    newGamePlus: { bossHpMul: 0.2, enemyDamageMul: 0.15 },

    tutorial: {
      title: '余火笔记',
      lines: [
        'A / D 或 ← / → 移动，W 与祭坛、碑文互动。',
        'J 普攻（可三连）· K 重击 · 空格闪避 · 按住 L 格挡、在命中瞬间按下弹反。',
        'Q 余烬斩 · 1 炽焰回旋 · 2 贯日炎枪 · E 影袭 · R 归烬·天陨 · F 终式·薪火（未觉醒无效）· H 饮用余火露 · Esc 暂停。',
        '死亡会掉落未花费的余火；回祭坛休息可恢复状态并重置普通敌人。观看激励视频只是可选助力，不看也能完整通关。'
      ],
      touchLines: [
        '左侧摇杆：按住左半屏任意处会浮现摇杆，左右拖动移动，松手即停；推得越远走得越快。',
        '右下大剑「斩」是普攻（可三连）；左侧弧线是闪避、格挡、重击——按住格挡，在敌人攻击命中前一瞬按下即可弹反。',
        '底部六个战技：亮起=已觉醒，灰色带「未觉醒」=尚未解锁；冷却时显示金色环与剩余秒数，精力不足会抖动提示。',
        '绿色「露」= 饮用余火露；靠近祭坛或碑文时，上方会出现「互动」按钮。',
        '死亡后余火会留在倒下处；可免费回祭坛重整，观看激励视频只是可选助力，不看也能完整通关。',
        '暂停 / 设置 / 隐私与广告 在右上角「Ⅱ」菜单里。'
      ]
    },

    credits: {
      title: '制作信息',
      lines: [
        '《余火誓约 EMBER VOW》— TapTap H5 像素动作游戏',
        '程序、像素美术、音效、策划与测试均由项目内 AI Bot 协作产出。',
        '所有美术与音效为自制程序化资源，不含付费或第三方版权素材。',
        '本游戏含 TapTap 平台激励视频广告：仅在你同意隐私政策并主动点击广告入口时由平台提供，时长以平台为准；游戏不接入第三方广告 SDK，不自行采集或上传个人信息。'
      ]
    }
  };

  AV.CONFIG = CONFIG;
  if (typeof module !== 'undefined' && module.exports) module.exports = CONFIG;
})(typeof window !== 'undefined' ? window : globalThis);
