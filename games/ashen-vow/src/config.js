/*
 * 《余火誓约 EMBER VOW》— 单一数据源配置
 * 所有数值以“低分辨率世界像素 / 秒”为单位；世界层按 480×270~600×270 渲染后最近邻放大。
 * 浏览器 classic script + Node require 均可加载。
 */
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};

  var CONFIG = {
    version: 1,
    title: '余火誓约',
    titleEn: 'EMBER VOW',
    tagline: '余火将熄，誓约未冷。',
    saveKey: 'ashen_vow_save_v1',
    analyticsKey: 'ashen_vow_analytics_v1',
    consentKey: 'ashen_vow_consent_v1',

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
      maxHp: 100,
      maxStamina: 100,
      staminaRegen: 24,
      staminaRegenDelay: 0.55,
      speed: 98,
      flasks: 3,
      flaskHeal: 40,
      flaskUseTime: 0.5,
      flaskMoveFactor: 0.45,
      hurtInvuln: 0.42,
      hitstun: 0.26,
      knockback: 18,
      parryWindow: 0.16,
      blockDamageMul: 0.2,
      blockStaminaMul: 0.85,
      guardBreakStun: 0.65,
      reviveInvuln: 1.5,
      attackBuffer: 0.2,
      bodyHalf: 8,
      combo: {
        window: 2.2,
        milestones: [
          { count: 3, text: '余火渐盛' },
          { count: 5, text: '烈焰缠身' },
          { count: 10, text: '不熄之怒' }
        ]
      },
      crit: { chance: 0.15, multiplier: 1.6 },
      dodge: {
        cost: 18, speed: 236, duration: 0.28, iframeStart: 0.02, iframeEnd: 0.2,
        cooldown: 0.1, afterimages: 5, perfectRefund: 6, perfectBuff: 0.3,
        perfectBuffDuration: 1.5
      }
    },

    /* 轻/重攻击帧数据：startup → active → recovery（秒） */
    attacks: {
      light1: {
        id: 'light1', label: '轻击·一', startup: 0.10, active: 0.09, recovery: 0.24,
        damage: 13, stamina: 10, reach: 44, lunge: 8, poise: 10, knockback: 16,
        hitstop: 45, shake: 0.18, hitstun: 0.24, slashStyle: 'light', slashRadius: 42, next: 'light2'
      },
      light2: {
        id: 'light2', label: '轻击·二', startup: 0.11, active: 0.09, recovery: 0.25,
        damage: 15, stamina: 10, reach: 46, lunge: 10, poise: 12, knockback: 18,
        hitstop: 50, shake: 0.22, hitstun: 0.25, slashStyle: 'light', slashRadius: 44, next: 'light3'
      },
      light3: {
        id: 'light3', label: '轻击·三', startup: 0.16, active: 0.11, recovery: 0.36,
        damage: 22, stamina: 14, reach: 52, lunge: 16, poise: 22, knockback: 34,
        hitstop: 75, shake: 0.36, hitstun: 0.38, slashStyle: 'light3', slashRadius: 52, next: null
      },
      heavy: {
        id: 'heavy', label: '重击·破', startup: 0.38, active: 0.13, recovery: 0.44,
        damage: 32, stamina: 22, reach: 58, lunge: 18, poise: 28, knockback: 44,
        hitstop: 95, shake: 0.5, hitstun: 0.45, slashStyle: 'heavy', slashRadius: 58, next: null,
        critBonus: 0.05
      }
    },

    /* 主动技能：4 个。解锁条件由 progression.js 根据 config 统一判定。 */
    skills: {
      ember_slash: {
        id: 'ember_slash', name: '余烬斩', key: 'Q', icon: '烬', color: '#ff8a3d', slot: 0,
        unlock: { type: 'initial', text: '初始觉醒', short: '初始' },
        desc: '向前突进并斩出炽焰弧光，造成 28 点伤害；突进瞬间无敌，命中回复 6 精力。',
        stamina: 22, cooldown: 6, damage: 28, reach: 92, lunge: 58,
        poise: 24, knockback: 28, hitstop: 75, shake: 0.45, iframe: 0.22,
        slashStyle: 'skill_ember', recover: 0.26, hits: 1
      },
      shadow_raid: {
        id: 'shadow_raid', name: '影袭', key: 'E', icon: '影', color: '#9b6bff', slot: 1,
        unlock: { type: 'elite', text: '击败精英「灰铠哨兵」', short: '击败灰铠哨兵' },
        desc: '化作三道残影连斩前方目标，每段 12 点伤害，末段触发短暂慢动作；过程中无敌。',
        stamina: 20, cooldown: 5, damage: 12, hits: 3, reach: 104, dash: 66,
        poise: 8, knockback: 10, hitstop: 40, finalHitstop: 90, finalSlowmo: 0.18,
        iframe: 0.36, slashStyle: 'skill_shadow', recover: 0.28, hitInterval: 0.1
      },
      skyfall: {
        id: 'skyfall', name: '归烬·天陨', key: 'R', icon: '陨', color: '#ffd166', slot: 2,
        unlock: { type: 'achievement', id: 'combo_10', text: '成就「十连余火」：单次连击达到 10', short: '十连余火' },
        desc: '跃起后引落余烬陨星砸向大地，对半径 82 内敌人造成 48 点伤害并击飞；落地瞬间无敌。',
        stamina: 40, cooldown: 12, damage: 48, radius: 82, targetRange: 86, lunge: 66,
        poise: 50, knockback: 50, hitstop: 125, shake: 0.78, iframe: 0.5,
        slashStyle: 'skill_skyfall', leapTime: 0.3, recover: 0.34, hits: 1
      },
      finale: {
        id: 'finale', name: '终式·薪火', key: 'F', icon: '薪', color: '#fff3c4', slot: 3,
        unlock: { type: 'boss', text: '首次击败 Boss「无冠者·厄瑞波斯」后解锁（新周目/再战可用）', short: '击败无冠者' },
        desc: '将余火尽数点燃，化作五段薪火连斩与终末爆裂；这是无冠者陨落后才真正属于你的力量。',
        stamina: 55, cooldown: 16, damage: 18, hits: 5, finalDamage: 46, reach: 112, dash: 84,
        poise: 60, knockback: 30, hitstop: 36, finalHitstop: 140, finalSlowmo: 0.24,
        iframe: 0.62, slashStyle: 'skill_finale', recover: 0.34, hitInterval: 0.085
      }
    },

    skillOrder: ['ember_slash', 'shadow_raid', 'skyfall', 'finale'],

    passives: {
      ember_heart: {
        id: 'ember_heart', name: '余火之心', icon: '心', color: '#ffd166',
        desc: '最大生命 +20，全部伤害 +10%。', unlock: { type: 'boss', text: '首次击败 Boss「无冠者·厄瑞波斯」' },
        effects: { maxHp: 20, damageMul: 0.10 }
      },
      counter_ember: {
        id: 'counter_ember', name: '逆火之躯', icon: '逆', color: '#ff8a3d',
        desc: '弹反成功时回复 10 精力与 6 生命。', unlock: { type: 'challenge', id: 'boss_parry_2', text: '挑战：单场无冠者 Boss 战中成功弹反 2 次' },
        effects: { parryStamina: 10, parryHeal: 6 }
      },
      read_eye: {
        id: 'read_eye', name: '识破之眼', icon: '识', color: '#66e6ff',
        desc: '弹反窗口 +25%，完美闪避额外返还 8 精力。', unlock: { type: 'achievement', id: 'parry_3', text: '成就「以守为攻」：累计弹反 3 次' },
        effects: { parryWindowMul: 0.25, perfectDodgeRefund: 8 }
      }
    },
    passiveOrder: ['ember_heart', 'counter_ember', 'read_eye'],

    bossChallenge: {
      id: 'boss_parry_2', name: '逆火试炼', desc: '在单场无冠者 Boss 战中成功弹反 2 次，解锁被动「逆火之躯」。',
      metric: 'bossParryCount', target: 2, passiveId: 'counter_ember'
    },

    /* 成就：全部不依赖广告。metric 对应 progression.buildMetrics() 的键。 */
    achievements: [
      { id: 'first_blood', name: '初次熄灭', desc: '击败任意 1 名敌人', metric: 'kills', target: 1, icon: '灭' },
      { id: 'first_rest', name: '余火小憩', desc: '在余火祭坛休息 1 次', metric: 'rests', target: 1, icon: '憩' },
      { id: 'perfect_dodge_1', name: '于无影处', desc: '完成 1 次完美闪避', metric: 'perfectDodges', target: 1, icon: '闪' },
      { id: 'combo_10', name: '十连余火', desc: '单次连击达到 10', metric: 'maxCombo', target: 10, icon: '连' },
      { id: 'parry_3', name: '以守为攻', desc: '累计成功弹反 3 次', metric: 'parries', target: 3, icon: '弹' },
      { id: 'elite_sentinel', name: '断桥守卫', desc: '击败精英「灰铠哨兵」', metric: 'eliteDefeated', target: 1, icon: '卫' },
      { id: 'boss_slayer', name: '无冠者终焉', desc: '击败 Boss「无冠者·厄瑞波斯」', metric: 'bossDefeated', target: 1, icon: '冠' },
      { id: 'lore_3', name: '拾烬者', desc: '收集全部 3 处余火碑文', metric: 'loreCount', target: 3, icon: '碑' },
      { id: 'quench_3', name: '炉火纯青', desc: '在余火祭坛淬火强化 3 次', metric: 'quenchLevel', target: 3, icon: '炉' }
    ],

    /* 里程碑：技能/成长解锁来源（初始、精英、Boss、挑战） */
    milestones: {
      awaken: { id: 'awaken', name: '苏醒', desc: '踏上余烬之路', initial: true }
    },

    upgrade: { maxLevel: 5, baseCost: 80, costStep: 50, hpPerLevel: 8, damagePerLevel: 0.04, name: '淬火强化' },

    enemies: {
      husk: {
        id: 'husk', name: '烬骸', title: '灰烬中爬起的旧誓', maxHp: 46, poise: 22, poiseRegen: 10, speed: 40,
        aggroRange: 145, deaggroRange: 300, patrol: 24, bodyHalf: 9, height: 34, soulValue: 18,
        staggerTime: 0.28, poiseBreakTime: 0.8, hitFlashTime: 0.085, knockbackResist: 0.2,
        attackCooldownMin: 0.55, attackCooldownMax: 0.95, preferredRange: 38,
        attacks: {
          slash: {
            id: 'slash', windup: 0.5, active: 0.12, recovery: 0.55, damage: 12, range: 48, poise: 14,
            lunge: 16, parryable: true, kind: 'melee', slashStyle: 'boss'
          }
        }
      },
      acolyte: {
        id: 'acolyte', name: '投火侍从', title: '把余火递向深渊的人', maxHp: 30, poise: 12, poiseRegen: 8, speed: 28,
        aggroRange: 168, deaggroRange: 330, patrol: 12, bodyHalf: 8, height: 34, soulValue: 16,
        staggerTime: 0.3, poiseBreakTime: 0.9, hitFlashTime: 0.085, knockbackResist: 0.25,
        attackCooldownMin: 1.35, attackCooldownMax: 1.85, preferredRange: [92, 155], preferredMin: 92, preferredMax: 155,
        keepAway: 86, backstepSpeed: 30,
        attacks: {
          firebolt: {
            id: 'firebolt', windup: 0.62, active: 0.05, recovery: 0.46, damage: 11, poise: 10,
            kind: 'projectile', parryable: true, projectile: {
              speed: 146, radius: 5, life: 3.6, color: '#ff7b3a', reflectDamage: 24, reflectSpeed: 210
            }
          }
        }
      },
      sentinel: {
        id: 'sentinel', name: '灰铠哨兵', title: '断桥的守誓者', maxHp: 185, poise: 42, poiseRegen: 13, speed: 36,
        aggroRange: 108, deaggroRange: 340, patrol: 28, bodyHalf: 12, height: 42, soulValue: 70,
        elite: true, permanent: true, staggerTime: 0.34, poiseBreakTime: 1.15, hitFlashTime: 0.075, knockbackResist: 0.55,
        attackCooldownMin: 0.65, attackCooldownMax: 1.05, arena: { left: 1064, right: 1198 },
        attacks: {
          sweep: {
            id: 'sweep', windup: 0.68, active: 0.14, recovery: 0.78, damage: 20, poise: 26,
            range: 76, lunge: 16, parryable: true, kind: 'melee', slashStyle: 'boss'
          },
          lunge: {
            id: 'lunge', windup: 0.6, active: 0.26, recovery: 0.85, damage: 22, poise: 28,
            range: 44, lunge: 62, dashSpeed: 238, parryable: true, kind: 'lunge', slashStyle: 'boss',
            minRange: 62, maxRange: 142
          }
        }
      },
      boss: {
        id: 'boss', name: '无冠者·厄瑞波斯', title: 'THE UNCROWNED', maxHp: 380, poise: 60, poiseRegen: 9, speed: 46,
        aggroRange: 9999, deaggroRange: 9999, patrol: 0, bodyHalf: 15, height: 58, soulValue: 150,
        elite: true, boss: true, permanent: true, staggerTime: 0.3, poiseBreakTime: 1.2, hitFlashTime: 0.07, knockbackResist: 0.88,
        arena: { left: 1304, right: 1572, center: 1440, trigger: 1312 },
        phase2Threshold: 0.5, phase2HpScale: 0.3, phase2DamageMul: 1.15,
        attacks: {
          double_slash: {
            id: 'double_slash', kind: 'combo', recovery: 0.65, parryable: true, slashStyle: 'boss',
            hits: [
              { at: 0.62, active: 0.12, damage: 18, range: 88, poise: 22, lunge: 10, parryable: true },
              { at: 1.04, active: 0.12, damage: 18, range: 92, poise: 22, lunge: 14, parryable: true }
            ]
          },
          lunge_slash: {
            id: 'lunge_slash', kind: 'lunge', recovery: 0.8, parryable: true, slashStyle: 'boss',
            hits: [{ at: 0.55, active: 0.26, damage: 22, range: 58, poise: 26, lunge: 72, dashSpeed: 270, parryable: true }]
          },
          ground_slam: {
            id: 'ground_slam', kind: 'slam', recovery: 0.9, parryable: false, slashStyle: 'boss',
            hits: [{ at: 0.8, active: 0.14, damage: 24, radius: 112, poise: 34, parryable: false }]
          },
          crown_breaker: {
            id: 'crown_breaker', kind: 'combo', recovery: 0.95, parryable: true, slashStyle: 'boss',
            hits: [
              { at: 0.55, active: 0.11, damage: 16, range: 84, poise: 18, lunge: 10, parryable: true },
              { at: 0.94, active: 0.11, damage: 16, range: 88, poise: 18, lunge: 14, parryable: true },
              { at: 1.37, active: 0.14, damage: 24, range: 98, poise: 28, lunge: 18, parryable: true, shake: 0.55 }
            ]
          },
          ember_rain: {
            id: 'ember_rain', kind: 'rain', recovery: 0.8, parryable: false, slashStyle: 'boss',
            hits: [{ at: 0.75, active: 0.9, damage: 15, radius: 31, poise: 10, parryable: false, waves: 3, waveInterval: 0.3 }]
          }
        }
      }
    },

    world: {
      width: 1770, height: 270, groundY: 210,
      viewMinWidth: 480, viewMaxWidth: 600,
      spawnX: 108,
      camera: { lookAhead: 18, smooth: 6.5, bossCenter: 1440 },
      bossArena: { left: 1300, right: 1578, trigger: 1312, center: 1440, gateX: 1300, bossX: 1480 },
      interactRadius: 34, checkpointRadius: 40, loreRadius: 34, corpseRadius: 26,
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
          id: 'revive', label: '观看广告复活', short: '观看广告复活',
          desc: '恢复 50% 生命 + 满精力，原地复活并获得 1.5 秒无敌；Boss 保留当前血量。'
        },
        drop_protect: {
          id: 'drop_protect', label: '观看广告 · 守护余火', short: '守护余火',
          desc: '本次携带的余火立即全额返还，不产生余火堆，并回到最近的余火祭坛。'
        }
      },
      supportedPlacements: ['revive', 'drop_protect'],
      cooldownMs: 180000,
      limits: { perCheckpoint: 1, perBoss: 1, perRun: 2 },
      revive: { hpRatio: 0.5, invulnMs: 1500 },
      mockDurationMs: 3000,
      armDelayMs: 450,
      labels: {
        notCompleted: '广告未完成，可回祭坛继续。',
        unavailable: '广告当前不可用，可正常回祭坛继续。',
        noConsent: '未开启广告，可正常回祭坛继续。'
      }
    },

    newGamePlus: { bossHpMul: 0.2, enemyDamageMul: 0.15 },

    tutorial: {
      title: '余火笔记',
      lines: [
        'A / D 或 ← / → 移动，W 与祭坛、碑文互动。',
        'J 轻击（可三连）· K 重击 · 空格闪避 · 按住 L 格挡、在命中瞬间按下可弹反。',
        'Q / E / R / F 释放已解锁技能 · H 饮下余火露 · Esc 暂停。',
        '死亡会掉落未花费的余火；回祭坛休息可恢复状态并重置普通敌人。'
      ]
    },

    credits: {
      title: '制作信息',
      lines: [
        '《余火誓约 EMBER VOW》— TapTap H5 像素动作游戏 MVP',
        '程序、像素美术、音效占位、策划与测试均由项目内 AI Bot 协作产出。',
        '所有美术与音效为自制程序化资源，不含付费或第三方版权素材。',
        '当前广告为本地测试占位（Mock），未接入真实广告 SDK；不产生任何真实收益。'
      ]
    }
  };

  AV.CONFIG = CONFIG;
  if (typeof module !== 'undefined' && module.exports) module.exports = CONFIG;
})(typeof window !== 'undefined' ? window : globalThis);
