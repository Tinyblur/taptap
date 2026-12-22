/*
 * 《余火誓约 EMBER VOW》v1.1 — 单一数据源配置
 * 所有数值以 01-prd.md 定稿为准；浏览器 classic script + Node require 均可加载。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  var CONFIG = {
    version: 3,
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
      },
      flame_wave: {
        id: 'flame_wave', name: '炎龙破', key: '3', icon: '龙', color: '#ff7b2c', slot: 6,
        unlock: { type: 'chapter', id: 'ch3', text: '通关第 3 章「熔炉深井」', short: '通关第 3 章' },
        desc: '向前方贯出炎龙火浪，穿透所有敌人造成 48 点伤害并附加灼烧（3 秒共 18 点）；施放瞬间无敌。',
        stamina: 34, cooldown: 10, damage: 48, range: 220, width: 40, pierce: true, shape: 'line',
        lunge: 20, poise: 34, knockback: 26, hitstop: 90, shake: 0.62, iframe: 0.34,
        burn: { dps: 6, duration: 3, tickInterval: 0.5, tickDamage: 3, stack: false, refresh: true },
        slashStyle: 'skill_lance', recover: 0.34, hits: 1
      },
      ember_aegis: {
        id: 'ember_aegis', name: '余火壁垒', key: '4', icon: '垒', color: '#ffd166', slot: 7,
        unlock: { type: 'chapter', id: 'ch5', text: '通关第 5 章「霜烬高塔」', short: '通关第 5 章' },
        desc: '凝聚余火壁垒：获得 20% 最大生命护盾（5 秒），受击时向周围爆发反伤，结束时爆裂；施放瞬间无敌。',
        stamina: 30, cooldown: 12, damage: 18, radius: 70, poise: 16, knockback: 30,
        shieldPct: 0.20, shieldDuration: 5, burstInterval: 0.5, finalDamage: 14,
        iframe: 0.40, slashStyle: 'skill_ember', recover: 0.26, hits: 0, buff: true
      }
    },

    skillOrder: ['ember_slash', 'flame_whirl', 'fire_lance', 'shadow_raid', 'skyfall', 'finale', 'flame_wave', 'ember_aegis'],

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
      { id: 'quench_3', name: '炉火纯青', desc: '在余火祭坛淬火强化 3 次', metric: 'quenchLevel', target: 3, icon: '炉' },
      { id: 'chapter_2_clear', name: '断桥行者', desc: '通关第 2 章「断誓长桥」', metric: 'chaptersCleared', target: 2, icon: '桥' },
      { id: 'chapter_3_clear', name: '熔炉克星', desc: '通关第 3 章「熔炉深井」', metric: 'chaptersCleared', target: 3, icon: '炉' },
      { id: 'chapter_4_clear', name: '幽影穿行', desc: '通关第 4 章「幽影墓道」', metric: 'chaptersCleared', target: 4, icon: '影' },
      { id: 'chapter_6_clear', name: '无冠者终焉·再临', desc: '通关第 6 章「无冠王座」', metric: 'chaptersCleared', target: 6, icon: '冠' }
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
      },
      wind_bolter: {
        id: 'wind_bolter', name: '风火弩手', title: '追风而行的火矢', maxHp: 26, poise: 12, poiseRegen: 8, speed: 30,
        aggroRange: 200, deaggroRange: 340, patrol: 10, bodyHalf: 8, height: 34, soulValue: 18,
        staggerTime: 0.28, poiseBreakTime: 0.9, hitFlashTime: 0.085, knockbackResist: 0.22,
        attackCooldownMin: 1.35, attackCooldownMax: 1.9, preferredRange: [110, 190], preferredMin: 110, preferredMax: 190,
        keepAway: 96, backstepSpeed: 40,
        attacks: {
          windbolt: {
            id: 'windbolt', windup: 0.55, active: 0.05, recovery: 0.5, damage: 8, poise: 10,
            kind: 'projectile', parryable: true, projectile: { speed: 220, radius: 5, life: 3.2, color: '#ff9b3a', reflectDamage: 26, reflectSpeed: 300 }
          }
        }
      },
      forge_golem: {
        id: 'forge_golem', name: '熔铸傀儡', title: '熔炉里走出的铁躯', maxHp: 58, poise: 30, poiseRegen: 7, speed: 26,
        aggroRange: 150, deaggroRange: 320, patrol: 16, bodyHalf: 12, height: 44, soulValue: 24,
        staggerTime: 0.34, poiseBreakTime: 1.4, hitFlashTime: 0.08, knockbackResist: 0.6,
        attackCooldownMin: 1.5, attackCooldownMax: 2.0, preferredRange: 46,
        attacks: {
          hammer: {
            id: 'hammer', windup: 0.80, active: 0.16, recovery: 0.95, damage: 16, range: 62, poise: 34,
            lunge: 14, parryable: true, kind: 'melee', slashStyle: 'boss'
          }
        }
      },
      shadow_thrall: {
        id: 'shadow_thrall', name: '影仆', title: '墓道里的低语', maxHp: 30, poise: 10, poiseRegen: 10, speed: 55,
        aggroRange: 170, deaggroRange: 330, patrol: 30, bodyHalf: 7, height: 32, soulValue: 20,
        staggerTime: 0.26, poiseBreakTime: 0.85, hitFlashTime: 0.08, knockbackResist: 0.15,
        attackCooldownMin: 0.7, attackCooldownMax: 1.1, preferredRange: 34,
        attacks: {
          thrust: {
            id: 'thrust', windup: 0.45, active: 0.12, recovery: 0.6, damage: 9, range: 48, poise: 12,
            lunge: 26, parryable: true, kind: 'melee', slashStyle: 'shadow'
          }
        }
      },
      ember_priest: {
        id: 'ember_priest', name: '幽火祭司', title: '为亡者点灯', maxHp: 28, poise: 12, poiseRegen: 8, speed: 24,
        aggroRange: 210, deaggroRange: 350, patrol: 8, bodyHalf: 8, height: 36, soulValue: 22,
        staggerTime: 0.3, poiseBreakTime: 0.9, hitFlashTime: 0.085, knockbackResist: 0.25,
        attackCooldownMin: 1.7, attackCooldownMax: 2.3, preferredRange: [100, 180], preferredMin: 100, preferredMax: 180,
        keepAway: 90, backstepSpeed: 26,
        attacks: {
          ghost_fire: {
            id: 'ghost_fire', windup: 0.7, active: 0.05, recovery: 0.55, damage: 9, poise: 10,
            kind: 'projectile', parryable: true, projectile: { speed: 150, radius: 6, life: 3.6, color: '#9b6bff', reflectDamage: 26, reflectSpeed: 240 }
          },
          grave_rain: {
            id: 'grave_rain', windup: 0.85, active: 0.7, recovery: 0.7, damage: 8, radius: 24,
            kind: 'rain', parryable: false, hits: [{ at: 0.85, active: 0.7, damage: 8, radius: 24, waves: 2, waveInterval: 0.36 }]
          }
        }
      },
      frost_guard: {
        id: 'frost_guard', name: '霜甲卫', title: '不化的守塔者', maxHp: 62, poise: 32, poiseRegen: 7, speed: 28,
        aggroRange: 140, deaggroRange: 320, patrol: 14, bodyHalf: 12, height: 44, soulValue: 26,
        staggerTime: 0.34, poiseBreakTime: 1.2, hitFlashTime: 0.075, knockbackResist: 0.6,
        attackCooldownMin: 1.4, attackCooldownMax: 1.9, preferredRange: 48,
        attacks: {
          shield_bash: {
            id: 'shield_bash', windup: 0.66, active: 0.14, recovery: 0.8, damage: 14, range: 56, poise: 30,
            lunge: 22, parryable: true, kind: 'melee', slashStyle: 'boss'
          }
        }
      },
      ice_warlock: {
        id: 'ice_warlock', name: '冰晶术士', title: '高塔上的霜语', maxHp: 24, poise: 10, poiseRegen: 8, speed: 24,
        aggroRange: 220, deaggroRange: 350, patrol: 8, bodyHalf: 8, height: 34, soulValue: 24,
        staggerTime: 0.28, poiseBreakTime: 0.9, hitFlashTime: 0.085, knockbackResist: 0.2,
        attackCooldownMin: 1.8, attackCooldownMax: 2.4, preferredRange: [110, 200], preferredMin: 110, preferredMax: 200,
        keepAway: 96, backstepSpeed: 24,
        attacks: {
          ice_shard: {
            id: 'ice_shard', windup: 0.65, active: 0.05, recovery: 0.55, damage: 8, poise: 8,
            kind: 'projectile', parryable: true, projectile: { speed: 170, radius: 5, life: 3.4, color: '#7df9ff', reflectDamage: 24, reflectSpeed: 260 }
          },
          ice_rain: {
            id: 'ice_rain', windup: 0.8, active: 0.8, recovery: 0.7, damage: 9, radius: 22,
            kind: 'rain', parryable: false, hits: [{ at: 0.8, active: 0.8, damage: 9, radius: 22, waves: 3, waveInterval: 0.3 }]
          }
        }
      },
      shadow_knight: {
        id: 'shadow_knight', name: '影缚骑士', title: '墓道的缄默誓约', maxHp: 210, poise: 40, poiseRegen: 9, speed: 42,
        elite: true, boss: true, permanent: true, midBoss: true, bodyHalf: 13, height: 46, soulValue: 80,
        phase2Threshold: 0.5, phase2DamageMul: 1.04, phase2SpeedScale: 1.08, phase2CooldownScale: 0.92,
        ai: {
          phase2Threshold: 0.5, phase2SpeedScale: 1.08, phase2CooldownScale: 0.92,
          idleMinP1: 0.7, idleMaxP1: 1.0, idleMinP2: 0.5, idleMaxP2: 0.75, roarDuration: 0.35,
          attacks: [
            { id: 'shadow_dash', phases: [1, 2], minRange: 70, maxRange: 200, weight: 3, cooldown: 1.6, windup: 0.58, active: 0.22, recovery: 0.85, damage: [15], parryable: true, redLineTelegraph: true },
            { id: 'bind_slash', phases: [1, 2], minRange: 20, maxRange: 92, weight: 3, cooldown: 2.0, windup: 0.62, active: 0.11, gap: 0.31, active2: 0.11, gap2: 0.33, active3: 0.14, recovery: 0.80, damage: [12, 12, 18], parryable: true }
          ]
        },
        aggroRange: 160, deaggroRange: 360, patrol: 26, staggerTime: 0.32, poiseBreakTime: 1.15,
        hitFlashTime: 0.07, knockbackResist: 0.6, arena: { left: 1000, right: 1200 },
        attackCooldownMin: 0.8, attackCooldownMax: 1.25, preferredRange: 60,
        attacks: {
          bind_slash: {
            id: 'bind_slash', kind: 'combo', recovery: 0.8, parryable: true, slashStyle: 'shadow',
            hits: [
              { at: 0.62, active: 0.11, damage: 12, range: 76, poise: 18, lunge: 12, parryable: true },
              { at: 1.04, active: 0.11, damage: 12, range: 80, poise: 18, lunge: 14, parryable: true },
              { at: 1.48, active: 0.14, damage: 18, range: 92, poise: 26, lunge: 20, parryable: true }
            ]
          },
          shadow_dash: {
            id: 'shadow_dash', kind: 'lunge', recovery: 0.85, parryable: true, slashStyle: 'shadow',
            hits: [{ at: 0.58, active: 0.22, damage: 15, range: 52, poise: 24, lunge: 90, dashSpeed: 280, parryable: true }]
          }
        }
      },
      forge_warden: {
        id: 'forge_warden', name: '熔炉守卫', title: '被熔火吞掉名字的人', maxHp: 240, poise: 55, poiseRegen: 8, speed: 34,
        elite: true, boss: true, midBoss: true, permanent: true, bodyHalf: 15, height: 56, soulValue: 90,
        staggerTime: 0.3, poiseBreakTime: 1.5, hitFlashTime: 0.07, knockbackResist: 0.75,
        arena: { left: 1500, right: 1760 },
        phase2Threshold: 0.5, phase2DamageMul: 1.05, phase2SpeedScale: 1.1, phase2CooldownScale: 0.85,
        ai: {
          phase2Threshold: 0.5, phase2SpeedScale: 1.1, phase2CooldownScale: 0.85,
          idleMinP1: 0.75, idleMaxP1: 1.05, idleMinP2: 0.55, idleMaxP2: 0.8,
          roarDuration: 0.4,
          attacks: [
            { id: 'hammer_smash', phases: [1, 2], minRange: 20, maxRange: 90, weight: 3, cooldown: 1.8, windup: 0.85, active: 0.14, recovery: 0.95, damage: [20], parryable: true, redLineTelegraph: true },
            { id: 'forge_lunge', phases: [1, 2], minRange: 80, maxRange: 210, weight: 2, cooldown: 2.4, windup: 0.70, active: 0.26, recovery: 0.90, damage: [17], parryable: true, redLineTelegraph: true },
            { id: 'vent_burst', phases: [1, 2], minRange: 0, maxRange: 120, weight: 2, cooldown: 2.8, windup: 0.70, active: 0.20, recovery: 1.10, damage: [15], parryable: false }
          ]
        },
        attacks: {
          hammer_smash: {
            id: 'hammer_smash', windup: 0.85, active: 0.14, recovery: 0.95, damage: 20, range: 78, radius: 60,
            poise: 32, lunge: 12, parryable: true, kind: 'slam', slashStyle: 'boss'
          },
          forge_lunge: {
            id: 'forge_lunge', windup: 0.70, active: 0.26, recovery: 0.90, damage: 17, range: 50, poise: 28,
            lunge: 84, dashSpeed: 240, parryable: true, kind: 'lunge', slashStyle: 'boss'
          },
          vent_burst: {
            id: 'vent_burst', windup: 0.70, active: 0.20, recovery: 1.10, damage: 15, radius: 86, poise: 34,
            parryable: false, kind: 'slam', slashStyle: 'boss'
          }
        },
        halfHp: { windupReduce: 0.05, cooldownMul: 0.85, notice: '熔炉守卫过热了！' }
      },
      frost_knight: {
        id: 'frost_knight', name: '霜影骑士', title: '高塔最后一位守夜人', maxHp: 260, poise: 58, poiseRegen: 9, speed: 44,
        elite: true, boss: true, midBoss: true, permanent: true, bodyHalf: 14, height: 50, soulValue: 110,
        staggerTime: 0.3, poiseBreakTime: 1.4, hitFlashTime: 0.07, knockbackResist: 0.8,
        arena: { left: 1680, right: 1960 },
        phase2Threshold: 0.5, phase2DamageMul: 1.06, phase2SpeedScale: 1.12, phase2CooldownScale: 0.9,
        ai: {
          phase2Threshold: 0.5, phase2SpeedScale: 1.12, phase2CooldownScale: 0.9,
          idleMinP1: 0.7, idleMaxP1: 1.0, idleMinP2: 0.5, idleMaxP2: 0.75,
          roarDuration: 0.4,
          attacks: [
            { id: 'ice_dash', phases: [1, 2], minRange: 70, maxRange: 220, weight: 3, cooldown: 1.7, windup: 0.60, active: 0.24, recovery: 0.80, damage: [16], parryable: true, redLineTelegraph: true },
            { id: 'frost_combo', phases: [1, 2], minRange: 20, maxRange: 95, weight: 3, cooldown: 2.0, windup: 0.55, active: 0.11, gap: 0.24, active2: 0.11, gap2: 0.27, active3: 0.12, recovery: 1.28, damage: [10, 10, 16], parryable: true },
            { id: 'cold_wave', phases: [1, 2], minRange: 0, maxRange: 130, weight: 2, cooldown: 3.0, windup: 0.90, active: 0.16, recovery: 1.05, damage: [18], parryable: false }
          ]
        },
        attacks: {
          ice_dash: {
            id: 'ice_dash', windup: 0.60, active: 0.24, recovery: 0.80, damage: 16, range: 44, poise: 26,
            lunge: 110, dashSpeed: 300, parryable: true, kind: 'lunge', slashStyle: 'frost'
          },
          frost_combo: {
            id: 'frost_combo', kind: 'combo', recovery: 1.28, parryable: true, slashStyle: 'frost',
            hits: [
              { at: 0.55, active: 0.11, damage: 10, range: 76, poise: 16, lunge: 10, parryable: true },
              { at: 0.90, active: 0.11, damage: 10, range: 80, poise: 16, lunge: 14, parryable: true },
              { at: 1.28, active: 0.12, damage: 16, range: 86, poise: 24, lunge: 20, parryable: true }
            ]
          },
          cold_wave: {
            id: 'cold_wave', windup: 0.90, active: 0.16, recovery: 1.05, damage: 18, radius: 110, poise: 30,
            parryable: false, kind: 'slam', slashStyle: 'frost'
          }
        },
        halfHp: { speedMul: 1.12, cooldownMul: 0.9, chillOnHit: true, notice: '霜影骑士踏碎了冰面！' }
      }
    },

    /* ==================================================================
     * v1.2 成长 / 活动 / 爽感
     * ================================================================== */
    materials: {
      ember_crystal: { id: 'ember_crystal', name: '熔火晶', icon: '熔', color: '#ff5a3c' },
      shadow_dust: { id: 'shadow_dust', name: '幽影尘', icon: '影', color: '#9b6bff' },
      frost_shard: { id: 'frost_shard', name: '霜晶', icon: '霜', color: '#7df9ff' },
      skill_shard: { id: 'skill_shard', name: '技能结晶', icon: '晶', color: '#fff3c4' }
    },
    materialOrder: ['ember_crystal', 'shadow_dust', 'frost_shard', 'skill_shard'],

    /* ---- 武器（5 把）：attackMul/帧覆盖/技能倾向，Lv1-5 成长 ---- */
    weapons: {
      ember_longsword: {
        id: 'ember_longsword', name: '余烬长剑', icon: '剑', color: '#ff8a3d', slot: 0,
        desc: '均衡的旧誓之剑，三连轻击与重击都可靠。',
        unlock: { type: 'initial', text: '初始武器', short: '初始' },
        material: 'ember_crystal',
        attackMul: { light1: 1, light2: 1, light3: 1, heavy: 1 },
        startupMul: {}, recoveryMul: {}, reachMul: 1, heavyHits: 1,
        critChanceBonus: 0, executeHpPct: 0.15,
        skillBonus: { damageMul: 0, cooldownMul: 0, poiseMul: 0, rangeMul: 0, critChance: 0, burnOnHit: null }
      },
      cinder_twins: {
        id: 'cinder_twins', name: '赤焰双刃', icon: '双', color: '#ffb347', slot: 1,
        desc: '高速连击的双刃，单发较低但出手极快，重击为双刃连斩。',
        unlock: { type: 'chapter', id: 'ch1', text: '通关第 1 章「灰烬回廊」', short: '通关第 1 章' },
        material: 'ember_crystal',
        attackMul: { light1: 0.72, light2: 0.72, light3: 0.72, heavy: 0.45 },
        startupMul: { light1: 0.8, light2: 0.72, light3: 0.75, heavy: 0.88 },
        recoveryMul: { light1: 0.75, light2: 0.72, light3: 0.78, heavy: 0.85 },
        reachMul: 1, heavyHits: 2,
        critChanceBonus: 0, executeHpPct: 0.15,
        skillBonus: { damageMul: 0, cooldownMul: 0.05, poiseMul: 0, rangeMul: 0, critChance: 0, burnOnHit: null }
      },
      rift_greatsword: {
        id: 'rift_greatsword', name: '裂地巨剑', icon: '裂', color: '#ffd166', slot: 2,
        desc: '沉重巨剑，普攻更慢更痛，重击额外破势、范围与击退。',
        unlock: { type: 'chapter', id: 'ch3', text: '通关第 3 章「熔炉深井」', short: '通关第 3 章' },
        material: 'ember_crystal',
        attackMul: { light1: 1.20, light2: 1.20, light3: 1.20, heavy: 1.45 },
        startupMul: { light1: 1.18, light2: 1.18, light3: 1.18, heavy: 1.18 },
        recoveryMul: { light1: 1.18, light2: 1.18, light3: 1.18, heavy: 1.18 },
        reachMul: 1, heavyHits: 1, heavyReachBonus: 12, heavyPoiseMul: 1.35, heavyKnockback: 56,
        critChanceBonus: 0, executeHpPct: 0.15,
        skillBonus: { damageMul: 0.05, cooldownMul: 0, poiseMul: 0.20, rangeMul: 0, critChance: 0, burnOnHit: null }
      },
      shadow_katana: {
        id: 'shadow_katana', name: '幽影太刀', icon: '太', color: '#9b6bff', slot: 3,
        desc: '紫电太刀，暴击更高、处决阈值提升，重击暴击额外提高。',
        unlock: { type: 'chapter', id: 'ch4', text: '通关第 4 章「幽影墓道」', short: '通关第 4 章' },
        material: 'shadow_dust',
        attackMul: { light1: 0.9, light2: 0.9, light3: 0.9, heavy: 0.9 },
        startupMul: { light1: 0.92, light2: 0.92, light3: 0.92, heavy: 0.92 },
        recoveryMul: {}, reachMul: 1, heavyHits: 1,
        critChanceBonus: 0.08, heavyCritBonus: 0.12, executeHpPct: 0.18,
        skillBonus: { damageMul: 0, cooldownMul: 0, poiseMul: 0, rangeMul: 0, critChance: 0.05, burnOnHit: null }
      },
      frost_lance: {
        id: 'frost_lance', name: '霜烬长枪', icon: '枪', color: '#7df9ff', slot: 4,
        desc: '霜蓝长枪，攻击距离更远、命中附加霜灼，技能射程与霜缓。',
        unlock: { type: 'chapter', id: 'ch5', text: '通关第 5 章「霜烬高塔」', short: '通关第 5 章' },
        material: 'frost_shard',
        attackMul: { light1: 0.85, light2: 0.85, light3: 0.85, heavy: 0.85 },
        startupMul: {}, recoveryMul: {}, reachMul: 1.25, heavyHits: 1, heavyReachBonus: 12,
        critChanceBonus: 0, executeHpPct: 0.15,
        burn: { dps: 4, duration: 3, tickInterval: 0.5, tickDamage: 2, ticks: 2, stack: false, refresh: true },
        skillBonus: { damageMul: 0, cooldownMul: 0, poiseMul: 0, rangeMul: 0.15, critChance: 0, chillOnHit: { duration: 1.5, speedMul: 0.9 } }
      }
    },
    weaponOrder: ['ember_longsword', 'cinder_twins', 'rift_greatsword', 'shadow_katana', 'frost_lance'],
    weaponLevels: [
      { level: 1, souls: 0, mat: 0, dmgMul: 0, startupReduce: 0, poiseMul: 0, crit: 0 },
      { level: 2, souls: 120, mat: 20, dmgMul: 0.06, startupReduce: 0.03, poiseMul: 0.05, crit: 0 },
      { level: 3, souls: 220, mat: 35, dmgMul: 0.12, startupReduce: 0.06, poiseMul: 0.10, crit: 0 },
      { level: 4, souls: 360, mat: 55, shadow_dust: 20, dmgMul: 0.18, startupReduce: 0.09, poiseMul: 0.15, crit: 0.02 },
      { level: 5, souls: 520, mat: 80, frost_shard: 30, dmgMul: 0.25, startupReduce: 0.12, poiseMul: 0.20, crit: 0.04 }
    ],

    /* ---- 皮肤（6 套含默认）：纯外观 + 收藏加成（有上限） ---- */
    skins: {
      ember_wanderer: {
        id: 'ember_wanderer', name: '余烬行者', slot: 0, default: true,
        unlock: { type: 'initial', text: '默认外观', short: '默认' },
        colors: { cloak: '#2b3350', cloak2: '#1c2238', trim: '#ff8a3d', ember: '#ffd166', afterimage: '#ff8a3d', dodge: '#ffb347', hurt: '#ff5d5d', execute: '#ffd166' },
        bonus: {}
      },
      ashen_wanderer: {
        id: 'ashen_wanderer', name: '灰烬旅人', slot: 1,
        unlock: { type: 'chapter', id: 'ch2', text: '通关第 2 章「断誓长桥」', short: '通关第 2 章' },
        colors: { cloak: '#4a4a52', cloak2: '#33333b', trim: '#d8c9a0', ember: '#e9e0c8', afterimage: '#cfc6ae', dodge: '#ded4b8', hurt: '#ffd7c2', execute: '#fff3c4' },
        bonus: { soulsGainPct: 0.02 }
      },
      forge_warden: {
        id: 'forge_warden', name: '熔炉守望', slot: 2,
        unlock: { type: 'midboss', id: 'forge_warden', text: '击败第 3 章中 Boss「熔炉守卫」', short: '击败熔炉守卫' },
        colors: { cloak: '#5a1f1a', cloak2: '#3a1412', trim: '#ffb347', ember: '#ffd166', afterimage: '#ff5a3c', dodge: '#ff8a3d', hurt: '#ff6b4a', execute: '#ffd166' },
        bonus: { maxHpPct: 0.02 }
      },
      shadow_veil: {
        id: 'shadow_veil', name: '幽影行者', slot: 3,
        unlock: { type: 'elite', id: 'shadow_knight', text: '击败第 4 章精英「影缚骑士」', short: '击败影缚骑士' },
        colors: { cloak: '#33224f', cloak2: '#221636', trim: '#9b6bff', ember: '#c7b2ff', afterimage: '#9b6bff', dodge: '#7a58d8', hurt: '#c79bff', execute: '#d8c0ff' },
        bonus: { perfectDodgeRefund: 1 }
      },
      frost_revenant: {
        id: 'frost_revenant', name: '霜烬亡魂', slot: 4,
        unlock: { type: 'chapter', id: 'ch5', text: '通关第 5 章「霜烬高塔」', short: '通关第 5 章' },
        colors: { cloak: '#2b4a5c', cloak2: '#1c3340', trim: '#7df9ff', ember: '#c8f5f0', afterimage: '#7df9ff', dodge: '#b8f4ff', hurt: '#9be8ff', execute: '#e6ffff' },
        bonus: { burnDmgPct: 0.03 }
      },
      blood_moon_lord: {
        id: 'blood_moon_lord', name: '血月誓约', slot: 5,
        unlock: { type: 'signin', text: '7 日连续签到第 7 天（限定）', short: '签到第 7 天' },
        colors: { cloak: '#3d1220', cloak2: '#260a14', trim: '#ffd166', ember: '#ff6b6b', afterimage: '#c41e3a', dodge: '#ff8a8a', hurt: '#ff3b4e', execute: '#ffe6a8' },
        bonus: { maxHpPct: 0.01 }
      }
    },
    skinOrder: ['ember_wanderer', 'ashen_wanderer', 'forge_warden', 'shadow_veil', 'frost_revenant', 'blood_moon_lord'],
    skinBonusCaps: { soulsGainPct: 0.02, maxHpPct: 0.03, burnDmgPct: 0.03, perfectDodgeRefund: 1 },

    /* ---- 特效皮肤（4 套） ---- */
    fxSkins: {
      fx_ember_gold: {
        id: 'fx_ember_gold', name: '余烬金橙', slot: 0, default: true,
        unlock: { type: 'initial', text: '默认特效', short: '默认' },
        colors: { slash: '#ffd166', slash2: '#ff8a3d', spark: '#ffb347', ring: '#ffd166', scorch: '#7a2a10', core: '#fff3c4', burst: '#ff5a3c' }
      },
      fx_blood_moon: {
        id: 'fx_blood_moon', name: '血月', slot: 1,
        unlock: { type: 'signin', day: 3, text: '7 日连续签到第 3 天（限定）', short: '签到第 3 天' },
        colors: { slash: '#ff4d6d', slash2: '#c41e3a', spark: '#ff8a8a', ring: '#ffd166', scorch: '#4a0810', core: '#ffe6a8', burst: '#8a0f24' }
      },
      fx_frost_azure: {
        id: 'fx_frost_azure', name: '霜蓝寒焰', slot: 2,
        unlock: { type: 'chapter', id: 'ch5', text: '通关第 5 章「霜烬高塔」', short: '通关第 5 章' },
        colors: { slash: '#7df9ff', slash2: '#4ad6c8', spark: '#c8f5f0', ring: '#b8f4ff', scorch: '#123a4a', core: '#e6ffff', burst: '#3aa8c8' }
      },
      fx_sacred_gold: {
        id: 'fx_sacred_gold', name: '黄金圣焰', slot: 3,
        unlock: { type: 'chapter', id: 'ch6', text: '通关第 6 章「无冠王座」', short: '通关第 6 章' },
        colors: { slash: '#fff3c4', slash2: '#ffd166', spark: '#ffe6a8', ring: '#fff8e4', scorch: '#5a4210', core: '#ffffff', burst: '#ffb347' }
      }
    },
    fxSkinOrder: ['fx_ember_gold', 'fx_blood_moon', 'fx_frost_azure', 'fx_sacred_gold'],

    /* ---- 技能等级（8 技能 Lv1-5，Lv1 与 v1.1 一致） ---- */
    skillLevels: {
      maxLevel: 5,
      damagePerLevel: 0.08,
      cooldownPerLevel: 0.04,
      iframeLv3: 0.02,
      iframeLv5: 0.04,
      maxIframe: 0.75,
      staminaPerLevel: 0.03,
      rangePerLevel: 0.06,
      cost: [
        { from: 1, to: 2, souls: 100, skill_shard: 5 },
        { from: 2, to: 3, souls: 180, skill_shard: 10, mat: 15 },
        { from: 3, to: 4, souls: 300, skill_shard: 18, mat: 25 },
        { from: 4, to: 5, souls: 450, skill_shard: 28, frost_shard: 20 }
      ],
      skillMat: {
        ember_slash: 'ember_crystal', flame_whirl: 'ember_crystal', fire_lance: 'ember_crystal',
        shadow_raid: 'ember_crystal', skyfall: 'ember_crystal', finale: 'ember_crystal',
        flame_wave: 'ember_crystal', ember_aegis: 'frost_shard'
      },
      levels: {
        ember_slash: [
          { damage: 32, cooldown: 5.0, iframe: 0.28, reach: 96, lunge: 62, healStamina: 6 },
          { damage: 35, cooldown: 5.0, iframe: 0.28, reach: 96, lunge: 62, healStamina: 7 },
          { damage: 37, cooldown: 5.0, iframe: 0.30, reach: 102, lunge: 64, healStamina: 8 },
          { damage: 40, cooldown: 5.0, iframe: 0.30, reach: 104, lunge: 66, healStamina: 9 },
          { damage: 42, cooldown: 4.2, iframe: 0.32, reach: 112, lunge: 68, healStamina: 10 }
        ],
        flame_whirl: [
          { damage: 20, hits: 2, cooldown: 7.0, iframe: 0.32, radius: 74, hitInterval: 0.18 },
          { damage: 21, hits: 2, cooldown: 7.0, iframe: 0.32, radius: 74, hitInterval: 0.18 },
          { damage: 23, hits: 3, cooldown: 7.0, iframe: 0.34, radius: 80, hitInterval: 0.16 },
          { damage: 24, hits: 3, cooldown: 7.0, iframe: 0.34, radius: 82, hitInterval: 0.16 },
          { damage: 26, hits: 3, cooldown: 5.8, iframe: 0.36, radius: 88, hitInterval: 0.16 }
        ],
        fire_lance: [
          { damage: 44, cooldown: 8.0, iframe: 0.26, range: 180, burn: { tickDamage: 3, ticks: 6, duration: 3 } },
          { damage: 47, cooldown: 8.0, iframe: 0.26, range: 180, burn: { tickDamage: 3, ticks: 6, duration: 3 } },
          { damage: 51, cooldown: 8.0, iframe: 0.28, range: 196, burn: { tickDamage: 4, ticks: 6, duration: 3 } },
          { damage: 55, cooldown: 8.0, iframe: 0.28, range: 204, burn: { tickDamage: 4, ticks: 6, duration: 3 } },
          { damage: 58, cooldown: 6.7, iframe: 0.30, range: 212, burn: { tickDamage: 4, ticks: 7, duration: 3.5 } }
        ],
        shadow_raid: [
          { damage: 14, hits: 3, cooldown: 4.5, iframe: 0.42, reach: 108 },
          { damage: 15, hits: 3, cooldown: 4.5, iframe: 0.42, reach: 108 },
          { damage: 16, hits: 4, cooldown: 4.5, iframe: 0.44, reach: 116 },
          { damage: 17, hits: 4, cooldown: 4.5, iframe: 0.44, reach: 120 },
          { damage: 18, hits: 4, cooldown: 3.8, iframe: 0.46, reach: 124 }
        ],
        skyfall: [
          { damage: 56, cooldown: 11.0, iframe: 0.55, radius: 88, meteors: 1, subMul: 0 },
          { damage: 60, cooldown: 11.0, iframe: 0.55, radius: 88, meteors: 1, subMul: 0 },
          { damage: 64, cooldown: 11.0, iframe: 0.57, radius: 96, meteors: 2, subMul: 0.5, subRadius: 56 },
          { damage: 68, cooldown: 11.0, iframe: 0.57, radius: 100, meteors: 2, subMul: 0.5, subRadius: 56 },
          { damage: 74, cooldown: 9.3, iframe: 0.59, radius: 104, meteors: 3, subMul: 0.6, subRadius: 56 }
        ],
        finale: [
          { damage: 21, finalDamage: 54, hits: 5, cooldown: 15.0, iframe: 0.68, finalRadius: 102, extraHit: 0 },
          { damage: 23, finalDamage: 58, hits: 5, cooldown: 15.0, iframe: 0.68, finalRadius: 102, extraHit: 0 },
          { damage: 25, finalDamage: 63, hits: 6, cooldown: 15.0, iframe: 0.70, finalRadius: 110, extraHit: 21 },
          { damage: 27, finalDamage: 68, hits: 6, cooldown: 15.0, iframe: 0.70, finalRadius: 114, extraHit: 21 },
          { damage: 29, finalDamage: 73, hits: 6, cooldown: 12.6, iframe: 0.72, finalRadius: 120, extraHit: 23 }
        ],
        flame_wave: [
          { damage: 48, cooldown: 10.0, stamina: 34, iframe: 0.34, range: 220, burn: { tickDamage: 3, ticks: 6, duration: 3 } },
          { damage: 52, cooldown: 10.0, stamina: 33, iframe: 0.34, range: 226, burn: { tickDamage: 3, ticks: 6, duration: 3 } },
          { damage: 56, cooldown: 10.0, stamina: 32, iframe: 0.36, range: 232, burn: { tickDamage: 4, ticks: 6, duration: 3 } },
          { damage: 60, cooldown: 10.0, stamina: 31, iframe: 0.36, range: 238, burn: { tickDamage: 4, ticks: 6, duration: 3 } },
          { damage: 63, cooldown: 8.4, stamina: 30, iframe: 0.38, range: 250, burn: { tickDamage: 4, ticks: 7, duration: 3.5 } }
        ],
        ember_aegis: [
          { shieldPct: 0.20, cooldown: 12.0, stamina: 30, iframe: 0.40, radius: 70, burst: 18, finalDamage: 14 },
          { shieldPct: 0.22, cooldown: 12.0, stamina: 29, iframe: 0.40, radius: 74, burst: 19, finalDamage: 15 },
          { shieldPct: 0.23, cooldown: 12.0, stamina: 28, iframe: 0.42, radius: 78, burst: 21, finalDamage: 16 },
          { shieldPct: 0.25, cooldown: 12.0, stamina: 27, iframe: 0.42, radius: 82, burst: 22, finalDamage: 17 },
          { shieldPct: 0.26, cooldown: 10.1, stamina: 26, iframe: 0.44, radius: 86, burst: 24, finalDamage: 18 }
        ]
      }
    },

    /* ---- 爽感：连击 10 爆发 / 处决定格 / 闪避取消 / 技能连携 / 终结演出 ---- */
    comboBurst: {
      threshold: 10, duration: 6.0, damageMul: 0.15, attackSpeedMul: 0.15,
      moveSpeedMul: 0.10, killHealMul: 1.5, comboWindow: 4.0
    },
    executeFx: { freezeHitstopMs: 140, freezeSlowmo: 0.18, freezeSlowmoTimeScale: 0.25, postExecuteInvuln: 0.4, postExecuteInvulnCooldown: 2.0 },
    dodgeCancel: { recoveryCancel: true, maxCancelsPerAction: 1 },
    skillChain: { window: 1.2, damageMul: 0.08, distinctOnly: true },
    finisher: { slowmo: 0.6, timeScale: 0.25, hitstopMs: 180, shake: 1.0, flashMs: 120 },

    /* ---- 活动（纯本地虚拟奖励） ---- */
    activities: {
      signIn: {
        rewards: [
          { day: 1, souls: 80, ember_crystal: 10 },
          { day: 2, souls: 60, skill_shard: 4 },
          { day: 3, fxSkin: 'fx_blood_moon', shadow_dust: 10 },
          { day: 4, souls: 120, frost_shard: 10 },
          { day: 5, skill_shard: 6, ember_crystal: 20 },
          { day: 6, shadow_dust: 20, frost_shard: 20 },
          { day: 7, skin: 'blood_moon_lord', souls: 200 }
        ],
        makeupCostSouls: 200,
        makeupPerWeek: 1,
        duplicateSouls: 80,
        duplicateSkillShard: 4
      },
      trials: {
        maxAttempts: 3,
        modifierCount: 2,
        modifiers: [
          { id: 'trial_frenzy', name: '余火沸腾', desc: '敌人伤害 +10%，玩家攻击速度 +10%', enemyDamageMul: 1.10, playerAttackSpeedMul: 1.10 },
          { id: 'trial_glass', name: '薄躯', desc: '玩家最大生命 -20%，连击增伤每档额外 +5%', playerMaxHpMul: 0.8, comboBonusAdd: 0.05 },
          { id: 'trial_swarm', name: '群烬', desc: '敌人数量 +30%，余火获取 +25%', enemyCountMul: 1.3, soulsGainMul: 1.25 },
          { id: 'trial_pace', name: '疾行', desc: '玩家移速 +12%，闪避冷却 -20%，倒计时 180 秒', playerSpeedMul: 1.12, dodgeCooldownMul: 0.8, timerSec: 180 },
          { id: 'trial_ember', name: '烬燃', desc: '灼烧类伤害 +50%，敌人韧性 -15%', burnDmgMul: 1.5, enemyPoiseMul: 0.85 },
          { id: 'trial_no_heal', name: '枯泉', desc: '余火露回复 -30%，击杀余火回复 +50%', flaskHealMul: 0.7, killHealMul: 1.5 }
        ],
        firstClear: { souls: 60, material: 12, skill_shard: 2 },
        repeatClear: { souls: 40, material: 8 },
        failReward: { souls: 10 },
        materialCycle: ['ember_crystal', 'shadow_dust', 'frost_shard']
      },
      novicePlan: {
        goals: [
          { id: 'novice_rest', name: '新手 · 启程', desc: '首次在祭坛休息', metric: 'rests', target: 1, reward: { souls: 50, ember_crystal: 10 } },
          { id: 'novice_kill', name: '新手 · 初斩', desc: '首次击杀敌人', metric: 'kills', target: 1, reward: { souls: 30 } },
          { id: 'novice_combo', name: '新手 · 初连', desc: '单次连击达到 5', metric: 'maxCombo', target: 5, reward: { skill_shard: 3 } },
          { id: 'novice_skill2', name: '新手 · 觉醒', desc: '解锁第 2 个技能', metric: 'skillCount', target: 2, reward: { ember_crystal: 15 } },
          { id: 'novice_ch2', name: '新手 · 断桥', desc: '通关第 2 章「断誓长桥」', metric: 'chaptersCleared', target: 2, reward: { souls: 80, shadow_dust: 10 } },
          { id: 'novice_trial', name: '新手 · 试炼', desc: '首次完成每日试炼', metric: 'trialClears', target: 1, reward: { skill_shard: 3 } },
          { id: 'novice_signin3', name: '新手 · 签到', desc: '累计签到 3 天', metric: 'signInTotal', target: 3, reward: { souls: 120 } }
        ],
        completeThreshold: 3
      }
    },

    camp: {
      tabs: [
        { id: 'journey', name: '征程' },
        { id: 'weapons', name: '武器' },
        { id: 'skills', name: '战技' },
        { id: 'looks', name: '外观' },
        { id: 'events', name: '签到与活动' },
        { id: 'codex', name: '余火殿堂' }
      ]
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

    /* ==================================================================
     * v1.2 六章关卡（独立地图/主题/波次/机关/首通/评级）
     * ================================================================== */
    chapters: [
      {
        id: 'ch1', index: 0, name: '灰烬回廊', subtitle: 'ASHEN CORRIDOR', theme: 'ruins',
        desc: '钟楼倒塌后的残城入口，余烬如雨落下。',
        width: 1400, viewWidth: 500, groundY: 210, spawnX: 108, clearX: 1330,
        bg: 'ruins', music: 'ch1',
        palette: { sky: '#0a0c1a', sky2: '#1c1428', far: '#241a30', mid: '#2e2038', near: '#3a2a3a', ground: '#1a1626', groundLine: '#5a3a3a', accent: '#ff8a3d', glow: '#ffd166' },
        checkpoints: [
          { id: 'ch1_cp1', index: 0, name: '残火营火', subtitle: '灰烬回廊 · 起点', x: 70, spawnX: 108, zone: '灰烬回廊' },
          { id: 'ch1_cp2', index: 1, name: '回廊中继', subtitle: '灰烬回廊 · 中段', x: 680, spawnX: 700, zone: '灰烬回廊' }
        ],
        zones: [{ id: 'ch1_zone', name: '灰烬回廊', subtitle: 'ASHEN CORRIDOR', start: 0, end: 1400, theme: 'ruins' }],
        lore: [
          { id: 'lore_1', x: 220, title: '余火纪事 · 一', lines: ['钟楼倒塌那夜，王把名字典当给了灰烬。', '从此无人记得他的加冕，只记得那顶空悬的王冠。'] },
          { id: 'lore_2', x: 740, title: '余火纪事 · 二', lines: ['无冠者并非失去名字，而是把名字铸成了锁。', '锁住了王座，也锁住了这座城最后一缕余火。'] },
          { id: 'lore_3', x: 1230, title: '余火纪事 · 三', lines: ['后来者，你捡起的每一粒余火，都是前人没说完的誓。', '若你走到王座前——别替他戴上王冠，替他熄灭它。'] }
        ],
        waves: [
          { trigger: 0, spawns: [{ id: 'husk_1', type: 'husk', x: 365, patrol: 26 }, { id: 'acolyte_1', type: 'acolyte', x: 480 }, { id: 'husk_2', type: 'husk', x: 590, patrol: 22 }] },
          { trigger: 700, spawns: [{ id: 'husk_3', type: 'husk', x: 860, patrol: 24 }, { id: 'acolyte_2', type: 'acolyte', x: 940 }] },
          { trigger: 980, spawns: [{ id: 'husk_4', type: 'husk', x: 1120, patrol: 20 }] }
        ],
        enemySpawns: [
          { id: 'husk_1', type: 'husk', x: 365, patrol: 26 }, { id: 'acolyte_1', type: 'acolyte', x: 480 }, { id: 'husk_2', type: 'husk', x: 590, patrol: 22 },
          { id: 'husk_3', type: 'husk', x: 860, patrol: 24 }, { id: 'acolyte_2', type: 'acolyte', x: 940 },
          { id: 'husk_4', type: 'husk', x: 1120, patrol: 20 }
        ],
        bossSpawn: null, midBossSpawn: null,
        hazards: [{ kind: 'ember_rain', interval: 4.5, warn: 0.7, damage: 10, radius: 26, count: 1, minX: 260, maxX: 1260, waveTriggered: true }],
        enemyDamageMul: 1.0, enemyHpMul: 1.0,
        firstClear: { souls: 120, materials: { ember_crystal: 30 }, weapon: 'cinder_twins', text: '余火 120 · 熔火晶 ×30 · 武器「赤焰双刃」' },
        repeatMaterials: { ember_crystal: 12 },
        recPower: { weapon: 1, skill: 1 }, sLine: 120, aLine: 210
      },
      {
        id: 'ch2', index: 1, name: '断誓长桥', subtitle: 'OATHBREAK BRIDGE', theme: 'bridge',
        desc: '风火穿行的长桥，灰铠哨兵守在桥尾。',
        width: 1600, viewWidth: 520, groundY: 210, spawnX: 645, clearX: 1520,
        bg: 'bridge', music: 'ch2',
        palette: { sky: '#12101c', sky2: '#2a1a20', far: '#2a2330', mid: '#38303c', near: '#463a42', ground: '#221c26', groundLine: '#6a4a44', accent: '#ffb347', glow: '#ffd166' },
        checkpoints: [
          { id: 'ch2_cp1', index: 0, name: '断桥前', subtitle: '断誓长桥 · 起点', x: 620, spawnX: 645, zone: '断誓长桥' },
          { id: 'ch2_cp2', index: 1, name: '桥尾', subtitle: '断誓长桥 · 桥尾', x: 1210, spawnX: 1230, zone: '断誓长桥' }
        ],
        zones: [{ id: 'ch2_zone', name: '断誓长桥', subtitle: 'OATHBREAK BRIDGE', start: 0, end: 1600, theme: 'bridge' }],
        lore: [{ id: 'lore_ch2', x: 700, title: '桥上的刻字', lines: ['「誓约断在桥上，风把它吹成了火。」'] }],
        waves: [
          { trigger: 0, spawns: [{ id: 'husk_1', type: 'husk', x: 290, patrol: 24 }, { id: 'acolyte_1', type: 'acolyte', x: 390 }, { id: 'wind_1', type: 'wind_bolter', x: 500 }] },
          { trigger: 700, spawns: [{ id: 'husk_2', type: 'husk', x: 820, patrol: 22 }, { id: 'acolyte_2', type: 'acolyte', x: 900 }, { id: 'wind_2', type: 'wind_bolter', x: 980 }] },
          { trigger: 1020, spawns: [{ id: 'sentinel_1', type: 'sentinel', x: 1130, patrol: 26 }] }
        ],
        enemySpawns: [
          { id: 'husk_1', type: 'husk', x: 290, patrol: 24 }, { id: 'acolyte_1', type: 'acolyte', x: 390 }, { id: 'wind_1', type: 'wind_bolter', x: 500 },
          { id: 'husk_2', type: 'husk', x: 820, patrol: 22 }, { id: 'acolyte_2', type: 'acolyte', x: 900 }, { id: 'wind_2', type: 'wind_bolter', x: 980 },
          { id: 'sentinel_1', type: 'sentinel', x: 1130, patrol: 26 }
        ],
        bossSpawn: null, midBossSpawn: null, requireElite: 'sentinel',
        hazards: [{ kind: 'crosswind', interval: 5.0, damage: 8, speed: 150, radius: 7, lanes: [206, 192, 178], minX: 620, maxX: 1500, warning: 0.5 }],
        enemyDamageMul: 1.05, enemyHpMul: 1.0,
        firstClear: { souls: 180, materials: { ember_crystal: 40 }, skin: 'ashen_wanderer', text: '余火 180 · 熔火晶 ×40 · 皮肤「灰烬旅人」' },
        repeatMaterials: { ember_crystal: 16 },
        recPower: { weapon: 2, skill: 2 }, sLine: 180, aLine: 300
      },
      {
        id: 'ch3', index: 2, name: '熔炉深井', subtitle: 'FORGE ABYSS', theme: 'forge',
        desc: '地火喷涌的深井，熔炉守卫守着锻炉核心。',
        width: 1800, viewWidth: 540, groundY: 210, spawnX: 110, clearX: 1720,
        bg: 'forge', music: 'ch3',
        palette: { sky: '#140a0a', sky2: '#3a140e', far: '#3a1c16', mid: '#4a2418', near: '#5a2c1c', ground: '#201414', groundLine: '#8a3a22', accent: '#ff5a3c', glow: '#ffd166' },
        checkpoints: [
          { id: 'ch3_cp1', index: 0, name: '深井入口', subtitle: '熔炉深井 · 入口', x: 80, spawnX: 110, zone: '熔炉深井' },
          { id: 'ch3_cp2', index: 1, name: '锻炉前', subtitle: '熔炉深井 · 锻炉前', x: 980, spawnX: 1005, zone: '熔炉深井' }
        ],
        zones: [{ id: 'ch3_zone', name: '熔炉深井', subtitle: 'FORGE ABYSS', start: 0, end: 1800, theme: 'forge' }],
        lore: [{ id: 'lore_ch3', x: 520, title: '锻炉铭文', lines: ['「铁会冷，火会灭，唯有誓约越烧越沉。」'] }],
        waves: [
          { trigger: 0, spawns: [{ id: 'husk_1', type: 'husk', x: 330, patrol: 22 }, { id: 'golem_1', type: 'forge_golem', x: 440 }, { id: 'acolyte_1', type: 'acolyte', x: 540 }] },
          { trigger: 700, spawns: [{ id: 'husk_2', type: 'husk', x: 760, patrol: 20 }, { id: 'golem_2', type: 'forge_golem', x: 880 }, { id: 'acolyte_2', type: 'acolyte', x: 960 }] },
          { trigger: 1150, spawns: [{ id: 'golem_3', type: 'forge_golem', x: 1220 }] }
        ],
        enemySpawns: [
          { id: 'husk_1', type: 'husk', x: 330, patrol: 22 }, { id: 'golem_1', type: 'forge_golem', x: 440 }, { id: 'acolyte_1', type: 'acolyte', x: 540 },
          { id: 'husk_2', type: 'husk', x: 760, patrol: 20 }, { id: 'golem_2', type: 'forge_golem', x: 880 }, { id: 'acolyte_2', type: 'acolyte', x: 960 },
          { id: 'golem_3', type: 'forge_golem', x: 1220 }
        ],
        bossSpawn: null,
        midBossSpawn: { id: 'forge_warden_1', type: 'forge_warden', x: 1620, arena: { left: 1500, right: 1760, trigger: 1508 } },
        requireMidBoss: 'forge_warden',
        hazards: [
          { kind: 'fire_vents', interval: 2.5, warn: 0.8, burst: 0.5, damage: 12, radius: 34, vents: [720, 1060, 1280] }
        ],
        enemyDamageMul: 1.1, enemyHpMul: 1.0,
        firstClear: { souls: 260, materials: { ember_crystal: 60 }, weapon: 'rift_greatsword', skill: 'flame_wave', text: '余火 260 · 熔火晶 ×60 · 武器「裂地巨剑」· 战技「炎龙破」' },
        repeatMaterials: { ember_crystal: 20 },
        recPower: { weapon: 3, skill: 2 }, sLine: 240, aLine: 380
      },
      {
        id: 'ch4', index: 3, name: '幽影墓道', subtitle: 'SHADOW CATACOMB', theme: 'crypt',
        desc: '幽紫墓道中，影仆与幽火祭司为亡者点灯。',
        width: 1900, viewWidth: 540, groundY: 210, spawnX: 115, clearX: 1830,
        bg: 'crypt', music: 'ch4',
        palette: { sky: '#0a0a18', sky2: '#1e1438', far: '#221a3c', mid: '#2c224a', near: '#3a2c58', ground: '#161226', groundLine: '#5a3a8a', accent: '#9b6bff', glow: '#7df9ff' },
        checkpoints: [
          { id: 'ch4_cp1', index: 0, name: '墓道口', subtitle: '幽影墓道 · 入口', x: 90, spawnX: 115, zone: '幽影墓道' },
          { id: 'ch4_cp2', index: 1, name: '石棺厅', subtitle: '幽影墓道 · 石棺厅', x: 1240, spawnX: 1260, zone: '幽影墓道' }
        ],
        zones: [{ id: 'ch4_zone', name: '幽影墓道', subtitle: 'SHADOW CATACOMB', start: 0, end: 1900, theme: 'crypt' }],
        lore: [{ id: 'lore_ch4', x: 560, title: '石棺上的名字', lines: ['「这里睡着的，都是没来得及熄灭的人。」'] }],
        waves: [
          { trigger: 0, spawns: [{ id: 'thrall_1', type: 'shadow_thrall', x: 340, patrol: 30 }, { id: 'thrall_2', type: 'shadow_thrall', x: 430 }, { id: 'priest_1', type: 'ember_priest', x: 540 }] },
          { trigger: 700, spawns: [{ id: 'husk_1', type: 'husk', x: 760, patrol: 20 }, { id: 'thrall_3', type: 'shadow_thrall', x: 860 }, { id: 'priest_2', type: 'ember_priest', x: 950 }] },
          { trigger: 1010, spawns: [{ id: 'shadow_knight_1', type: 'shadow_knight', x: 1110, patrol: 22 }] }
        ],
        enemySpawns: [
          { id: 'thrall_1', type: 'shadow_thrall', x: 340, patrol: 30 }, { id: 'thrall_2', type: 'shadow_thrall', x: 430 }, { id: 'priest_1', type: 'ember_priest', x: 540 },
          { id: 'husk_1', type: 'husk', x: 760, patrol: 20 }, { id: 'thrall_3', type: 'shadow_thrall', x: 860 }, { id: 'priest_2', type: 'ember_priest', x: 950 },
          { id: 'shadow_knight_1', type: 'shadow_knight', x: 1110, patrol: 22 }
        ],
        bossSpawn: null, midBossSpawn: null, requireElite: 'shadow_knight',
        hazards: [
          { kind: 'poison_mist', interval: 6.0, duration: 4.0, tickInterval: 0.5, tickDamage: 3, radius: 40, count: 2, minX: 300, maxX: 1600, slowMul: 0.88 },
          { kind: 'shadow_spikes', interval: 4.2, warn: 0.6, damage: 8, radius: 22, count: 2, minX: 260, maxX: 1700 }
        ],
        enemyDamageMul: 1.1, enemyHpMul: 1.05,
        firstClear: { souls: 320, materials: { shadow_dust: 70 }, text: '余火 320 · 幽影尘 ×70 · 皮肤「幽影行者」（击败影缚骑士）' },
        repeatMaterials: { shadow_dust: 22 },
        recPower: { weapon: 4, skill: 3 }, sLine: 260, aLine: 420
      },
      {
        id: 'ch5', index: 4, name: '霜烬高塔', subtitle: 'FROSTSPIRE', theme: 'frost',
        desc: '寒潮席卷的冰霜高塔，霜影骑士在塔顶守夜。',
        width: 2000, viewWidth: 560, groundY: 210, spawnX: 115, clearX: 1920,
        bg: 'frost', music: 'ch5',
        palette: { sky: '#0a1420', sky2: '#16304a', far: '#1c3a54', mid: '#284a66', near: '#355a78', ground: '#101c2a', groundLine: '#5a9aba', accent: '#7df9ff', glow: '#c8f5f0' },
        checkpoints: [
          { id: 'ch5_cp1', index: 0, name: '塔底', subtitle: '霜烬高塔 · 塔底', x: 90, spawnX: 115, zone: '霜烬高塔' },
          { id: 'ch5_cp2', index: 1, name: '霜厅', subtitle: '霜烬高塔 · 霜厅', x: 1320, spawnX: 1345, zone: '霜烬高塔' }
        ],
        zones: [{ id: 'ch5_zone', name: '霜烬高塔', subtitle: 'FROSTSPIRE', start: 0, end: 2000, theme: 'frost' }],
        lore: [{ id: 'lore_ch5', x: 620, title: '塔壁霜字', lines: ['「冷到极处，火才照得见自己。」'] }],
        waves: [
          { trigger: 0, spawns: [{ id: 'guard_1', type: 'frost_guard', x: 360, patrol: 18 }, { id: 'warlock_1', type: 'ice_warlock', x: 470 }, { id: 'thrall_1', type: 'shadow_thrall', x: 600 }] },
          { trigger: 720, spawns: [{ id: 'guard_2', type: 'frost_guard', x: 800 }, { id: 'warlock_2', type: 'ice_warlock', x: 890 }, { id: 'guard_3', type: 'frost_guard', x: 1060 }] },
          { trigger: 1120, spawns: [{ id: 'warlock_3', type: 'ice_warlock', x: 1200 }] }
        ],
        enemySpawns: [
          { id: 'guard_1', type: 'frost_guard', x: 360, patrol: 18 }, { id: 'warlock_1', type: 'ice_warlock', x: 470 }, { id: 'thrall_1', type: 'shadow_thrall', x: 600 },
          { id: 'guard_2', type: 'frost_guard', x: 800 }, { id: 'warlock_2', type: 'ice_warlock', x: 890 }, { id: 'guard_3', type: 'frost_guard', x: 1060 },
          { id: 'warlock_3', type: 'ice_warlock', x: 1200 }
        ],
        bossSpawn: null,
        midBossSpawn: { id: 'frost_knight_1', type: 'frost_knight', x: 1820, arena: { left: 1680, right: 1960, trigger: 1688 } },
        requireMidBoss: 'frost_knight',
        hazards: [
          { kind: 'ice_spikes', interval: 3.6, warn: 0.8, damage: 10, radius: 24, count: 2, minX: 300, maxX: 1650 },
          { kind: 'cold_wave', interval: 12.0, warn: 1.0, duration: 3.0, speedMul: 0.85, braziers: [400, 900, 1420, 1700], immuneRadius: 30 },
          { kind: 'slippery', zones: [{ x: 560, width: 180 }, { x: 1000, width: 200 }, { x: 1460, width: 160 }], frictionMul: 1.6 }
        ],
        enemyDamageMul: 1.15, enemyHpMul: 1.1,
        firstClear: { souls: 420, materials: { frost_shard: 80 }, weapon: 'frost_lance', skin: 'frost_revenant', fxSkin: 'fx_frost_azure', skill: 'ember_aegis', text: '余火 420 · 霜晶 ×80 · 武器「霜烬长枪」· 皮肤「霜烬亡魂」· 特效「霜蓝寒焰」· 战技「余火壁垒」' },
        repeatMaterials: { frost_shard: 24 },
        recPower: { weapon: 4, skill: 4 }, sLine: 300, aLine: 480
      },
      {
        id: 'ch6', index: 5, name: '无冠王座', subtitle: 'THE UNCROWNED THRONE', theme: 'throne',
        desc: '空悬王冠之下，无冠者·厄瑞波斯等待最后一缕余火。',
        width: 2000, viewWidth: 560, groundY: 210, spawnX: 125, clearX: 1700,
        bg: 'throne', music: 'ch6',
        palette: { sky: '#0c0a10', sky2: '#2a1414', far: '#2a1a1e', mid: '#3a2226', near: '#4a2a2c', ground: '#181216', groundLine: '#8a5a3a', accent: '#ffd166', glow: '#ff8a3d' },
        checkpoints: [
          { id: 'ch6_cp1', index: 0, name: '王座前厅入口', subtitle: '无冠王座 · 入口', x: 100, spawnX: 125, zone: '无冠王座' },
          { id: 'ch6_cp2', index: 1, name: '雾门前', subtitle: '无冠王座 · 雾门前', x: 1120, spawnX: 1145, zone: '无冠王座' }
        ],
        zones: [{ id: 'ch6_zone', name: '无冠王座', subtitle: 'THE UNCROWNED THRONE', start: 0, end: 2000, theme: 'throne' }],
        lore: [{ id: 'lore_ch6', x: 640, title: '王座前的碑', lines: ['「别替他戴上王冠，替他熄灭它。」'] }],
        waves: [
          { trigger: 0, spawns: [{ id: 'thrall_1', type: 'shadow_thrall', x: 360, patrol: 28 }, { id: 'thrall_2', type: 'shadow_thrall', x: 450 }, { id: 'priest_1', type: 'ember_priest', x: 560 }] },
          { trigger: 700, spawns: [{ id: 'guard_1', type: 'frost_guard', x: 820 }, { id: 'priest_2', type: 'ember_priest', x: 940 }] }
        ],
        enemySpawns: [
          { id: 'thrall_1', type: 'shadow_thrall', x: 360, patrol: 28 }, { id: 'thrall_2', type: 'shadow_thrall', x: 450 }, { id: 'priest_1', type: 'ember_priest', x: 560 },
          { id: 'guard_1', type: 'frost_guard', x: 820 }, { id: 'priest_2', type: 'ember_priest', x: 940 }
        ],
        bossSpawn: { id: 'boss_1', type: 'boss', x: 1480 },
        midBossSpawn: null, requireBoss: true,
        arena: { left: 1300, right: 1578, trigger: 1312, center: 1440, gateX: 1300, bossX: 1480 },
        hazards: [
          { kind: 'throne_fire', interval: 6.0, warn: 0.9, damage: 11, radius: 30, sides: [1350, 1560, 1620] }
        ],
        enemyDamageMul: 1.2, enemyHpMul: 1.15,
        firstClear: { souls: 520, materials: { frost_shard: 60 }, fxSkin: 'fx_sacred_gold', skill: 'finale', skillShardIfOwned: 20, text: '余火 520 · 霜晶 ×60 · 特效「黄金圣焰」· 终式·薪火（已持有转技能结晶 ×20）' },
        repeatMaterials: { frost_shard: 20 },
        recPower: { weapon: 5, skill: 5 }, sLine: 300, aLine: 480
      }
    ],
    chapterOrder: ['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6'],
    emberTier: { enemyDamageMul: 0.25, bossHpMul: 0.20, dropMul: 1.30 },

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
        'Q 余烬斩 · 1 炽焰回旋 · 2 贯日炎枪 · E 影袭 · R 归烬·天陨 · F 终式·薪火 · 3 炎龙破 · 4 余火壁垒（未觉醒无效）· H 饮用余火露 · Esc 暂停。',
        '死亡会掉落未花费的余火；回祭坛休息可恢复状态并重置普通敌人。观看激励视频只是可选助力，不看也能完整通关。'
      ],
      touchLines: [
        '左侧摇杆：按住左半屏任意处会浮现摇杆，左右拖动移动，松手即停；推得越远走得越快。',
        '右下大剑「斩」是普攻（可三连）；其左侧是闪避、闪避上方是重击、普攻上方是格挡——按住格挡，在敌人攻击命中前一瞬按下即可弹反。',
        '右侧八个战技栏：宽屏两排四列（小屏三列三行），亮起=已觉醒，灰色「未觉醒」=尚未解锁；冷却显示金色环与秒数，精力不足会抖动提示。',
        '绿色「露」= 饮用余火露；靠近祭坛或碑文时，底部会出现「互动」按钮。',
        '右上「营」打开余火营地：征程（6 章选择）、武器、战技、外观、签到与活动、余火殿堂。',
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
