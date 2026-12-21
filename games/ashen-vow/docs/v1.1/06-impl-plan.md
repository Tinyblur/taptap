# 《余火誓约》v1.1「爽快觉醒版」· H5 技术实现方案（Wave 0）

- 编写：H5游戏研发
- 日期：2026-12-21
- 状态：**Wave 0 技术准备方案（只读代码、只写本文件；未改任何源码/测试/构建脚本）**
- 依据：`docs/v1.1/00-lead-plan.md` + 对 `games/ashen-vow/` 当前 `main`（`9c49b8c`）源码/测试/构建脚本的实读；TapTap 激励视频实现参照 `games/xiaoxiaoxingqiu/src/js/ads.js`（已上线验证版）。
- 重要说明：本方案初稿落盘时 Wave1 文档尚未产出；随后 `01-prd.md`、`03-art-vfx.md`、`04-compliance-ads.md`、`05-ops-ads-plan.md` 已落盘（`02-ued-mobile-controls.md` 仍在产出）。前文 §1–§7 中的数值/字段/文案均为**方案占位**；**实现时以 Wave1 文档为准，§8 已把已落盘文档的定稿差异与冲突集中列出并覆盖前文占位**（尤其是 PRD 的字段名/公式/频控与法务的同意键/首启口径）。每个可能冲突点集中在 §6 与 §8.5，实现前先逐条对齐，不擅自定稿对外数值与文案。

---

## 0. 现状速览与改造边界

### 0.1 当前架构事实（实现必须遵守）

| 项 | 现状 |
|---|---|
| 运行形态 | 纯静态 classic script，**无打包器、无 npm 依赖**；`index.html` 按依赖顺序加载 `src/**`（`config.js` → `pixel-font` → `fx` → `analytics` → `storage` → `progression` → `ads` → `revive-fsm` → `boss-ai` → `enemies` → `player` → `game` → `audio` → `pixel-art` → `renderer` → `input` → `ui` → `main`），每个文件 IIFE 挂 `window.AV`，Node 端 `require` 可直接跑单测 |
| 单一数据源 | `src/config.js` 的 `AV.CONFIG`（玩家、攻击帧、4 技能、3 被动、成就、敌人/Boss 帧数据、广告、教学、credits）；`storage.js`/`progression.js` 均按 `CONFIG` 派生合法集合，不写死列表 |
| 输入 | `src/ui/input.js`：键盘 + `[data-action]` 按钮 Pointer Events（`bindButton`），`consume(action)` 按下沿、`isDown(action)` 按住、`axis()` 只返回 `-1/0/1`；触屏按钮带 `.keycap` 键帽 |
| 玩家 | `src/game/player.js`：状态机 idle/run/attack/dodge/guard/heal/skill/hitstun/dead；技能分支在 `_startSkill`/`_updateSkill` 按 `skillId` 硬编码（`ember_slash`/`shadow_raid`/`skyfall`/`finale`）；`_readInput` 硬编码 4 个技能动作名 |
| 战斗 | `src/game/game.js`：`resolvePlayerMelee` 支持 `shape:'front'|'aoe'`，遍历全部敌人（front 实际可命中前方范围内多个敌人）；`combo` 仅计数/里程碑文案（2.2s 窗口、受击不清空）；`handleEnemyKilled` 只加余火/统计；`handlePlayerDeath` 掉余火成堆、清空弹幕/落火；`reviveFromDeath` 50% 血 + 满精力 + 1.5s 无敌 + 回滚余火堆 |
| 敌人/Boss | `src/game/enemies.js` 读 `CONFIG.enemies.*`；Boss 选招/阶段由 `src/game/boss-ai.js` 的 `BossAI` 负责，**默认出招表/阈值/节奏常量在 boss-ai.js 内有一份副本**；`beginBossEncounter` 构造 BossAI 时目前只传 `seed/maxHp/arena` |
| 广告 | `src/core/ads.js`：`MockAdService`（3000ms 倒计时覆盖层）+ `TapTapAdService`**旧占位实现**（查全局 `tt`、要 `units[placement]` 传 `adUnitId`、未接 `window.tap`，与 TapTap H5 事实不符）；`createAdService` 的 `auto` 在无 SDK 时**回退 Mock**（商店包靠 `AV_STORE_RELEASE` 全程硬关广告）；`AdPolicy` 默认 180s 冷却、限次 1/1/2、仅 `revive`/`drop_protect`；`ReviveFSM` 仅死亡/复活/守护路径 |
| 存档 | `src/core/storage.js`：key `ashen_vow_save_v1`、`SAVE_VERSION=1`；`normalizeSave` 深度合并清洗；`save.ads = {lastRequestAt, runRevives, checkpointCycleRevives, bossReviveUsed}`；`save.consent` 仅 `granted`/`declined`；`settings.adSimMode` 仅开发 Mock 用 |
| UI/触屏 | `index.html` `#touch-controls`：左下 `.move-pad`（两键 ◀▶）、底部 `.skill-bar`（4 技能 + 饮药，全带键帽）、右下 `.action-pad` 2×2（轻/重/闪/弹，全带键帽）；`css/style.css` `--unit` 尺寸 + 安全区变量；`ui.js` 死亡页 450ms 防误触、`requestRewarded` → `adService.showRewarded` → `onAdSettled` 编排 `ReviveFSM` + `Game` |
| 商店构建 | `scripts/build-store-package.js`：复制 `index.html/css/src` 到 `release/taptap-store/ashen-vow/`，注入 `window.AV_STORE_RELEASE = true`，按字符串替换静态文案/隐私面板/同意弹窗，`zip` 出 `ashen-vow-h5-store.zip`；**会 `rmSync` 并覆盖 `release/taptap-store/ashen-vow/`** |
| 基线 | 单测 5 文件 **183 用例**（`ads/boss-ai/combat/fx/save-progression`）；模拟通关 `tests/qa/sim-playthrough.js`；E2E `run-e2e.js`（28 项）/`ad-flows.js`（4 场景 78 checks）/`playthrough.js`/`store-smoke.js`（19 checks，针对旧归档）/`layout-audit.js`/`perf-mobile.js`/`smoke.js` |

### 0.2 改造边界与红线

- 只改 `games/ashen-vow/`；**不动 `games/xiaoxiaoxingqiu/`**。
- **不重建、不覆盖 `release/taptap-store/` 现有审核归档**（`ashen-vow-h5-store.zip` SHA-256 应为 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`）；候选包只写 `release/taptap-v1.1/`。
  - ⚠️ 旧 `scripts/build-store-package.js` 第一件事就是 `fs.rmSync(release/taptap-store/ashen-vow)`，且它依赖旧 `index.html` 的固定字符串做 `replaceOnce`。**v1.1 改完 `index.html` 后绝不能运行旧脚本**，否则会先清空归档目录再抛错。v1.1 新脚本只写 `release/taptap-v1.1/`；建议在 Wave2 顺手给旧脚本加保护/更名（见 §2.4）。
- 广告红线：仅 TapTap H5 宿主注入的 `window.tap.createRewardedVideoAd({})` 激励视频；无 adUnitId、无第三方 SDK、不新增网络请求；仅 `onClose` 的 `isEnded === true` 发奖；用户主动点击、无自动播放、无默认聚焦；同意前 0 次 create/load/show；不卖永久数值、不解锁技能/成就；商店包**无 Mock、无测试开关、无调试后门**；`window.tap` 缺失时入口隐藏并可完整游玩。
- 文案红线：不得出现「10 秒广告」承诺/写死时长；用「观看激励视频 / 观看视频广告」；对外文案以 `04-compliance-ads.md` 为准；本轮**不上传/不提审/不发帖**。

### 0.3 目标形态（一句话）

保留现有「配置驱动 + 无构建 classic script」架构，在同一套 `config/storage/progression/game/player/fx/renderer/ui/ads` 上做增量演进：
**左侧浮动/固定虚拟摇杆（模拟量 + 多点触控） + 右侧普攻主键/动作弧形/6 战技组 → 6 技能与爽感机制（连击增伤、击杀回复、破防处决、余火余温、燃烧） + 难度下调 → TapTap `window.tap` 真实激励视频（revive/drop_protect/altar_blessing + 第 3 次倒下「余火重燃」） + 独立 `release/taptap-v1.1/` 候选包 + 测试体系升级。**

---

## 1. 文件级改动清单与接口

> 行号为当前 `main 9c49b8c` 参考定位；实现时以函数/模块名称为准。

### 1.1 `src/config.js`（单一数据源扩展）

**改什么**

1. `version: 2`（与 `storage.js` 的 `SAVE_VERSION=2` 对齐；该字段目前无运行时逻辑依赖）。
2. `player`（数值以 `01-prd.md` 为准，建议默认见下）：
   - 基础：`maxHp: 120`、`flasks: 4`、`flaskHeal: 50`、`hurtInvuln: 0.55`、`staminaRegen: 28`、`staminaRegenDelay: 0.45`、`parryWindow: 0.18`、`blockDamageMul` 等；`dodge` 的 `cost/iframeStart/iframeEnd/perfectRefund/perfectBuff` 放宽；`speed` 可保留。
   - 新增 `combo.tiers`（连击增伤，保留 `milestones` 文案）：建议 `[{count:3, damageMul:0.06}, {count:5, damageMul:0.12}, {count:10, damageMul:0.20}]`，与 `ui.js` 连击段位文案统一由配置读取（去掉 UI 硬编码 5/10/20）。
   - 新增 `killHeal: { hpRatio: 0.05, stamina: 8, eliteHpRatio: 0.12, bossHpRatio: 0.15, showText: true }`（击杀余烬回复；对 Boss/精英可更高，上限不超上限）。
   - 新增 `execute: { enabled: true, damageMul: 1.5, onlyPoiseBreak: true, extraPoise: 8 }`（破防/处决增伤：仅精英/Boss 处于 `poisebreak` 时生效；普通敌人 `stagger` 不触发）。
   - 新增 `emberWarmth: { enabled: true, duration: 1.6, damageReduction: 0.2 }`（受击后短暂余火余温减伤）。
   - 新增 `blessing` 临时加成（或放 `ads.altar_blessing.effect`）：`{ damageMul: 0.15, staminaRegenMul: 0.1, duration: 'until_rest' }`。
3. `skills` 扩为 **6 个**，`skillOrder` 顺序建议按解锁节奏：
   `['ember_slash', 'flame_whirl', 'fire_lance', 'shadow_raid', 'skyfall', 'finale']`
   - 新增 `flame_whirl`（炽焰回旋）：
     ```js
     flame_whirl: {
       id: 'flame_whirl', name: '炽焰回旋', key: '1', icon: '旋', color: '#ff7b3a', slot: 1,
       unlock: { type: 'metric', metric: 'kills', target: 1, text: '首次击杀敌人（初次熄灭）', short: '首次击杀' }, // 或 achievement:first_blood；以 PRD 为准
       desc: '以自身为中心旋起烈焰斩，对周围敌人多段伤害并击退；施放瞬间短暂无敌。',
       stamina: 26, cooldown: 8, damage: 14, hits: 3, hitInterval: 0.11, radius: 72,
       poise: 10, knockback: 16, finalKnockback: 36, hitstop: 45, finalHitstop: 70, shake: 0.35,
       iframe: 0.30, spinTime: 0.30, recover: 0.24, slashStyle: 'skill_whirl'
     }
     ```
     实现要点：`shape:'aoe'`、中心=`this.x`；每段调用一次 `resolvePlayerMelee`；最后一段击退更强；施放期间玩家可缓速移动或不移动（PRD 定）；全程多段伤害需命中每个敌人多次（`resolvePlayerMelee` 每次调用都会遍历全部敌人，天然支持）。
   - 新增 `fire_lance`（贯日炎枪）：
     ```js
     fire_lance: {
       id: 'fire_lance', name: '贯日炎枪', key: '2', icon: '枪', color: '#ffe08a', slot: 2,
       unlock: { type: 'metric', metric: 'maxCombo', target: 5, text: '单次连击达到 5', short: '五连余火' }, // 或 kills>=3；以 PRD 为准
       desc: '向前刺出贯穿炎枪，穿透直线上的多个敌人并附加灼烧。',
       stamina: 24, cooldown: 7, damage: 34, reach: 168, lunge: 26, width: 0,
       poise: 26, knockback: 22, hitstop: 80, shake: 0.5, iframe: 0.18,
       burn: { dps: 6, duration: 3 }, startup: 0.12, active: 0.08, recover: 0.28,
       slashStyle: 'skill_lance'
     }
     ```
     实现要点：`shape:'front'` 即可穿透（当前 `resolvePlayerMelee` 对前方 `reach` 内所有敌人逐个结算，无单目标上限）；`burn` 交给 `Enemy.applyBurn` 做持续伤害；表现用 `fx.spawnLanceLine` + 残影；可加 `startup` 前摇，前摇结束后才结算伤害。
   - 其余 4 技能 `key` 保持 `Q/E/R/F`；`slot` 重排为 0..5；`ui.js` 用 `cfg.skills[..]`/`skillOrder` 渲染不再依赖 4 个。
   - 键盘映射冲突说明：`Q/E/R/F` 已占，新增 2 技能建议用 `Digit1`/`Digit2`（或 UED 定的 `G`/`V`）；`input.js` 从 `CONFIG.skills[*].key` 生成 `skill:<id>` 映射，避免两处硬编码（见 §1.4）。
4. `enemies` / `boss` 数值：按 PRD 下调（烬骸/投火侍从血量与伤害约 -20~30%、起手/间隔放慢；精英/Boss 伤害 -20~25%、血量 -10~15%、二阶段更宽容），全部落在 `CONFIG.enemies.*`；同时新增：
   - `enemies.sentinel.enrage: { hpThreshold: 0.5, damageMul: 1.1, cooldownMul: 0.8 }`（把 `enemies.js` 中硬编码的 0.5/1.1/0.8 收回配置）。
   - `enemies.boss.ai: { phase2Threshold, idleMinP1, idleMaxP1, idleMinP2, idleMaxP2, phase2SpeedScale, phase2CooldownScale, roarDuration, openingDuration, moveSpeed, attacks: [{id, phases, minRange, maxRange, maxRangeP2, weight, cooldown, ...}] }` —— 作为 BossAI 参数的**唯一来源**；`enemies.js` 构造 `BossAI` 时传入（见 §1.9），`boss-ai.js` 保留现有默认值供其单测独立使用。注意 `enemies.boss.attacks`（帧数据：伤害/range/命中时刻）与 `boss.ai.attacks`（选招：range/weight/cooldown/phases）需保持 id 与范围同步，新增单测校验一致性。
5. `ads`（以 `01-prd.md` + `04-compliance-ads.md` 为准，建议结构）：
   ```js
   ads: {
     placements: {
       revive: { ... }, drop_protect: { ... },
       altar_blessing: { id:'altar_blessing', label:'观看激励视频 · 焚香祝祷', desc:'获得本祭坛周期临时祝福（伤害 +15% 等），持续到下次休息。' }
     },
     supportedPlacements: ['revive', 'drop_protect', 'altar_blessing'],
     cooldownMs: 20000,                    // 建议 15–30s，不再用 180s 挡复活
     limits: {
       perRun: 5, perBoss: 2,             // revive
       dropProtectPerRun: 2,
       blessingPerCycle: 1
     },
     firstLaunchGraceMs: 60000,             // 首次启动 60s 内不展示广告入口
     armDelayMs: 450,
     revive: { hpRatio: 0.6, invulnMs: 2000,
               rekindle: { deathsRequired: 3, hpRatio: 1.0, invulnMs: 2500, clearProjectiles: true } },
     blessing: { damageMul: 0.15, duration: 'until_rest' },
     mockDurationMs: 3000,                  // 仅开发/测试 Mock
     labels: { ... }                        // 不含「10 秒」；未完成/不可用/未同意/冷却文案
   }
   ```
   - 兼容旧字段：`limits.perCheckpoint`、`revive` 旧值由 `AdPolicy`/存档迁移处理（见 §1.2/§1.11）；`checkpointCycleRevives` 逻辑废弃，仅用于旧存档字段清洗。
6. `tutorial`：拆成 `lines`（桌面键盘版，保留全部键位说明）+ `touchLines`（触屏摇杆/按键版，**无键盘键帽**）；或每条带 `device: 'desktop'|'touch'|'both'`；`ui.populateTutorial` 按触控能力选择。
7. `credits`：删除「当前广告为本地测试占位（Mock），未接入真实广告 SDK」等旧声明，改为「激励视频由 TapTap 平台提供，仅在你主动点击时播放；进度仅存本地」等（以法务文案为准）。开发版如需保留 Mock 声明，由 `ui.js` 按 provider 动态拼接，不写死在商店包。
8. `title/lede/features` 等静态文案：`index.html` 中「四式战技」「本地测试占位」「观看广告」等需同步改（见 §1.5）。

**接口**：`AV.CONFIG` 结构只增不删（旧字段保留兼容读取），所有新字段在 `storage.normalizeSave` 中有默认值/清洗规则。

---

### 1.2 `src/core/storage.js`（存档 v2 平滑迁移）

**目标**：旧 `ashen_vow_save_v1` 存档无损迁移；新增广告/统计字段可清洗；不因字段缺失/脏数据丢进度。

**改什么**

- `SAVE_VERSION = 2`；**localStorage key 保持 `ashen_vow_save_v1` 不变**（改 key 会让老玩家丢档；key 名里的 v1 仅历史命名）。
- 新增 `AV.migrateSaveV1(raw)`（可单独单测）：
  - `ads`：`bossReviveUsed`（0/1）→ `bossRevives`；`checkpointCycleRevives` 保留兼容但不参与新判定（或映射为忽略）；`runRevives` 保留并 clamp；`lastRequestAt` 保留（保留冷却防绕过）；`runDropProtects: 0`、`blessingCycleId: 0`、`runDeaths: 0`；`firstLaunchAt` 迁移为 `raw.createdAt || 0`（**不要设为 now**，否则老玩家会被 60s 首启静默误伤；仅全新存档在 `App.init` 写入 now 开启 60s 静默）。
  - `progress.stats`：新增 `rekindles: 0`、`adBlessings: 0`、`executions: 0`、`burnKills: 0`（旧存档补 0）。
  - `progress.unlockedSkills`：按新 `skillOrder` 清洗，旧 4 技能全部保留；**不自动补**新技能（由 `Progression.refreshUnlocks` 在下次事件/开局检查时按旧存档已有 `kills/maxCombo` 补发，并正常走解锁揭示）。
  - `settings`：`adSimMode` 保留；`version` 写 2。
- `defaultAds()` 扩展为：
  ```js
  { firstLaunchAt: 0, lastRequestAt: 0, runRevives: 0, bossRevives: 0,
    runDropProtects: 0, blessingCycleId: 0, runDeaths: 0,
    checkpointCycleRevives: 0, bossReviveUsed: 0 } // 后两个仅兼容旧字段清洗
  ```
- `STAT_KEYS` 增加 `rekindles, adBlessings, executions, burnKills`；`normalizeAds`、`normalizeStats`、`normalizeSave` 按新结构清洗并 clamp（非负整数、flag 0/1）。
- `normalizeProgress` 不需要落盘 `blessingActive`：由 `ads.blessingCycleId === progress.checkpointCycleId` 推导；`normalizeSettings` 不变（`adSimMode` 白名单可加 `unavailable` 可选）。
- `normalizeSave(raw, now)`：`raw.version` 为 1/缺失时走 `migrateSaveV1`；输入不改写；异常退回 `defaultSave`。
- `Storage.save` 仍写同一 key；`exportSave/importSave` 兼容旧版导入。

**接口**：`AV.defaultSave(now)` / `AV.normalizeSave(raw, now)` / `AV.migrateSaveV1(raw)`；`Storage` 构造/方法签名不变。

---

### 1.3 `src/core/progression.js`（新技能解锁与 metric 条件）

**改什么**

- `buildMetrics(progress, extra)`：补充 `deaths: stats.deaths`（供「初次熄灭/累计倒下」类条件备用）；现有 `kills/maxCombo/rests/eliteDefeated/bossDefeated/...` 保留。
- `conditionMet(unlock, progress, metrics, challenge)` 新增通用 `metric` 分支：
  ```js
  case 'metric': {
    var key = typeof unlock.metric === 'string' ? unlock.metric : '';
    var target = positiveTarget(unlock.target);
    if (!key || target === null) return false;
    return toNonNegInt(metrics[key], 0) >= target;
  }
  ```
  支持 `flame_whirl = {type:'metric', metric:'kills', target:1}`、`fire_lance = {type:'metric', metric:'maxCombo', target:5}` 或 `{metric:'kills', target:3}`，由 PRD 配置定；若 PRD 用「首次击杀/初次熄灭」成就，也可直接 `{type:'achievement', id:'first_blood'}`（已支持），无需改代码。
- `refreshUnlocks` 循环逻辑不用改（按 `skillOrder` 遍历）；`getStatModifiers` 不变（广告不参与任何解锁/加成/淬火）。
- `listSkills` / `milestoneSteps`：`listSkills` 已按 `skillOrder` 自动返回 6 个；`milestoneSteps` 目前硬编码 5 步，可保持（余火殿堂技能页不依赖它），或后续按配置补新技能步骤（低优先级）。
- 触发时机核对：`Game._checkProgress` 在击杀、弹反、Boss、休息（`restAtCheckpoint`）、淬火后已调用；需补：
  - `handlePlayerDeath` / `returnToCheckpoint` 后调用一次（若条件含 `deaths`）；
  - `beginJourney`/读档进入时调用一次（让旧存档按既有 `kills/maxCombo` 自动补发新技能 → 走 `onUnlocks` 揭示队列）；
  - 若 `flame_whirl` 条件为「祭坛首次休息」，`restAtCheckpoint` 的 `_checkProgress` 已覆盖。

**接口**：`conditionMet` 新 type 仅新增，不破坏旧 `initial/elite/boss/achievement/challenge`。

---

### 1.4 `src/ui/input.js`（虚拟摇杆 + 模拟量 axis + 键位派生）

**目标**：左侧摇杆输出 `-1..1` 模拟量；与右侧多点触控按钮并行不冲突；键盘完整保留；触屏按钮不显示键帽；异常（`pointercancel`/失焦/`lostpointercapture`/页面隐藏）自动回中。

**新增状态与 API**

```js
// 构造时
new InputManager({ onGesture, onSystemKey, joystick: { zone, base, knob, deadzone: 0.15, maxRadius, floating: true } })
// 或单独绑定
input.bindJoystick({ zone, base, knob, deadzone: 0.15, maxRadius, floating: true });
input.getJoystickState(); // { active, pointerId, dx, dy, magnitude, baseX, baseY, knobX, knobY }
input.setVirtualAxis(x);  // 测试/QA 用：-1..1 模拟轴（可叠加/替代摇杆）
input.axis();             // -1..1：键盘数字量 + 摇杆模拟量合成并 clamp；enabled=false 时返回 0
```

**实现要点**

- `KEY_MAP`：保留移动/攻击/闪避/格挡/饮药/交互/Esc；技能键**从 `AV.CONFIG.skills[*].key` 派生**（`Q/E/R/F` 对应旧 4 技能，新增 `Digit1`/`Digit2` 或 UED 指定键），并保留 `KeyZ/KeyX/KeyC` 别名；`PREVENT_CODES` 同步加入新技能键。若 `CONFIG` 未加载（单测独立 require input.js）退回内置 4 技能映射。
- 摇杆几何与事件：
  - `zone`（左半屏可触发区）监听 `pointerdown`：只接受主指针（`e.isPrimary` 或首个 pointer），记录 `pointerId`、`originX/Y`（浮动模式：底座移到触点并 clamp 在 zone 内；固定模式：底座固定在 DOM 位置）、`setPointerCapture(pointerId)`、`preventDefault()`、`onGesture()`。
  - `pointermove`（只处理该 `pointerId`）：`dxPx = clientX - originX`，`mag = min(1, len/maxRadius)`；死区：`mag <= deadzone → 0`，否则归一化 `(mag - deadzone)/(1 - deadzone)` 并带方向；输出 `dx ∈ [-1,1]`（本作仅横向轴，`dy` 仅用于摇杆头视觉位移）；更新底座/摇杆头 `transform: translate(...)`（**只改 transform，不改 left/top，避免布局抖动**）。
  - `pointerup`/`pointercancel`/`lostpointercapture`/`blur`/`visibilitychange(hidden)`/`setEnabled(false)`/`releaseAll()`：立即清零 `dx=0`、置 `active=false`、释放捕获、摇杆头回中。
  - 多点触控：摇杆指针与按钮指针按 `pointerId` 分开记录；`bindButton` 现有 `pointerActions[pointerId]` 机制保留（`pointerdown` 时 `preventDefault + setPointerCapture`）。摇杆拖动时按技能/普攻互不影响。
  - `axis()` 合成：`kbd = (down.right?1:0) - (down.left?1:0)`；若键盘非 0 用键盘（数字量）优先，否则摇杆/虚拟轴值；`clamp(-1,1)`。`Player` 现用 `axis * speed * dt`（可自动吃模拟量），面向取 `axis > 0 ? 1 : -1`，无需改物理公式；只有 `_updateFree` 的 `if (axis !== 0)` 需保留（死区内为 0 时不进入 run）。
  - 触控设备检测：导出 `AV.isTouchDevice()`（`matchMedia('(pointer: coarse)')` / `navigator.maxTouchPoints > 0` / `'ontouchstart' in window`），`App.init` 给 `<html>` 加 `.is-touch` 类；CSS 用于隐藏桌面键帽/键位表、切换教学文案。
- 保留 `pressVirtual`/`setVirtualDown`（E2E/模拟通关用），新增 `setVirtualAxis` 后 `FakeInput` 无需大改（sim 可用数字量或模拟量）。

**接口契约**：`consume/isDown/axis/pressVirtual/setVirtualDown/bindAll/releaseAll/setEnabled/detach` 全部保持兼容；`axis()` 返回值域扩展为连续 `[-1,1]`（旧调用方只比较 `>0/<0/!==0`，兼容）。

---

### 1.5 `index.html`（触屏结构、死亡/重燃、祭坛祝祷、同意/隐私/教学）

**改什么（按区域）**

1. `<meta description>` / title 文案：`四式战技` → `六式战技` 等（文案以运营/法务稿为准）。
2. `#touch-controls` 整块重构（保留 `#touch-controls`、`#interact-wrap`、`#btn-interact` 等现有 id）：
   - 删除 `.move-pad` 的 ◀▶ 键盘映射按钮（或保留隐藏兼容？不需要），新增：
     ```html
     <div id="joystick-zone" class="joystick-zone" data-testid="joystick-zone" aria-label="移动摇杆（左侧拖动）">
       <div id="joystick-base" class="joystick-base" aria-hidden="true">
         <div id="joystick-ring" class="joystick-ring"></div>
         <div id="joystick-knob" class="joystick-knob"></div>
       </div>
     </div>
     ```
   - 右侧动作区 `#action-cluster`：保留 `data-action="light|heavy|dodge|guard"` 与现有类名（`.light-btn/.heavy-btn/.dodge-btn/.parry-btn` 便于 E2E/样式延续），结构改为围绕拇指的弧形/三角（UED 定），**普攻主键 `.light-btn` 增加 `.attack-main` 类**、无冷却、暖金/剑斩图形；**移除所有 `.keycap` 键帽**（`<span class="keycap">J</span>` 等全部删除）；aria-label 去掉键位提示（改为「轻击（普攻）」等）。
   - 战技组 `#skill-cluster`（原 `.skill-bar` 升级/保留类名 `.skill-bar` 以兼容测试）：**6 个 skill 按钮**，每个 `data-action="skill" data-skill="..." data-skill-id="..."`（顺序按 `skillOrder`：ember_slash, flame_whirl, fire_lance, shadow_raid, skyfall, finale），保留 `.glyph/.skill-name/.skill-cd/.cd-mask/.lock`；新增 `flame_whirl`/`fire_lance` 按钮；饮药 `.heal-btn` 保留 `data-action="heal"`、`#flask-count`；布局为弧形/两排/可滑动（UED 定，推荐两排或 2×3 网格 + 独立分组标题/分隔）。
   - 分组可辨：`普攻`主键与 `战技`组、`生存`（闪避/格挡/饮药）在颜色/大小/位置上拉开（见 §1.6）。
   - `#interact-wrap`：保留 id；触屏不显示 `W` 键帽（移除 `.keycap` 或 `.is-touch` 隐藏），文案「交互」。
3. 死亡结算 `#screen-death`：
   - 新增「余火重燃」态标记/文案节点（如 `#death-rekindle` 或复用 `#death-title`/`#revive-desc`，建议加 `#death-rekindle` 徽标 `余火重燃` 与独立奖励说明，默认隐藏）。
   - `#btn-revive` 主文案从「观看广告复活」→「观看激励视频复活」（或法务定稿文案）；`#revive-desc` 改为「恢复 60% 生命 + 满精力 + 2 秒无敌…」，重燃态「满血 + 满精力 + 2.5 秒无敌 + 清除弹幕/落火；Boss 保留当前血量阶段」；`#btn-drop-protect` 同理。
   - `#death-revives` 上限文案由配置渲染（不再写死 `/ 2`）；`.death-foot` 与 `#death-actions` 的禁用/隐藏/冷却说明由 `ui.updateDeathScreen` 动态写，HTML 默认文案同步去掉「180 秒 / 每周期 1 次 / 每场 Boss 1 次 / 每次旅程 2 次」旧口径，改为法务确认后的频控说明（或只保留「不看广告不会受到额外惩罚」+ 动态频控）。
   - 保留 450ms 防误触（由 `cfg.ads.armDelayMs` 控制）、免费「放弃并回祭坛」按钮 `#btn-give-up` 始终存在。
4. 祭坛 `#panel-bonfire`：
   - 新增「焚香祝祷」区块：`<button id="btn-blessing" class="btn btn-ad-secondary">` + 奖励说明/状态 `#blessing-status`（本周期已领取/冷却/未开启等）；默认隐藏或禁用，由 `populateBonfire` 控制。
   - 底部提示更新：不再写「重置当前祭坛的广告复活周期次数」旧口径，改为「休息会清除当前周期临时祝福并开启新周期」。
5. 设置 `#panel-settings`：`#setting-ad-mode-wrap` 仅开发版显示；商店构建会移除整块或由 CSS `.store-release` 隐藏；`settings-note` 文案更新。
6. 隐私与广告 `#panel-privacy` / 同意 `#modal-consent`：
   - 文案按 `04-compliance-ads.md` **整段替换**（当前是旧「本地测试占位 / 未接入真实 SDK」口径）；建议把同意/隐私全文抽到 `src/core/privacy-text.js`（或 `index.html` 中唯一来源 + 构建脚本不再做整块字符串替换），减少研发/法务/商店三处漂移（与消消星球 `core/privacy-text.js` 做法一致）。
   - 保留全部元素 id（`#btn-consent-yes/no`、`#privacy-status`、`#btn-privacy-enable/disable`、`#ad-metrics`、`.metrics-card`），商店版不再整块删按钮（商店版现在要用真实广告 + 同意）。
   - 首启同意弹窗：标题/正文/两个按钮（同意并启用激励视频 / 仅游玩）文案以法务为准；不默认聚焦广告按钮。
7. 操作说明 `#panel-tutorial`：`.key-grid` 桌面显示；触屏通过 `.is-touch .key-grid{display:none}` 隐藏，并由 `populateTutorial` 渲染 `tutorial.touchLines`（摇杆/普攻/动作/战技/饮药说法，无键盘键帽）。
8. 标题页卖点/页脚：`四式战技` → `六式战技`；`当前广告为本地测试占位` 在商店构建里不能出现（开发版可保留 Mock 说明，但建议直接改为「激励视频由 TapTap 提供」+ 开发环境提示由 JS 注入）。
9. 脚本加载：**开发版**继续加载 `src/core/mock-ad.js`（放在 `ads.js` 之后、`ui.js` 之前）；**商店构建**不包含该文件且删除对应 `<script>`（见 §2）。

---

### 1.6 `css/style.css`（响应式键位与摇杆/技能区分）

**改什么**

- 替换 `.move-pad` 为 `.joystick-zone / .joystick-base / .joystick-ring / .joystick-knob`：
  - `#joystick-zone`：`position:absolute; left:0; bottom:0; width:44%; height:82%; z-index:30; pointer-events:auto; touch-action:none;`（左半屏浮动触发；不挡 HUD 左上血条/右上按钮——HUD 点击区 z-index 更高或 zone 从 HUD 下方开始，按 UED 定）。
  - 底座/摇杆头尺寸用 CSS 变量：`--joy-d: clamp(104px, 30vmin, 136px)`（844×390 ≈ 108–116px；667×375 ≈ 112px；1280×720 可固定约 128px），摇杆头直径约 0.42×底座；常态半透明、激活态加亮（`.is-active`）、推满态边环高亮（`.is-full`）、禁用态 `.is-disabled` 降饱和。用 `transform: translate(var(--jx), var(--jy))` 移动（JS 写变量），不触发 layout。
  - 安全区：`left: calc(10px + var(--safe-l)); bottom: calc(8px + var(--safe-b))` 复用现有 `--safe-*`。
- 右侧动作/战技组（定位像素值以 `02-ued-mobile-controls.md` 为准；实现先按 CSS 变量 + 断点）：
  - `--unit` 保持并按视口调整，默认 6 技能在 844×390/667×375 下每个按钮 `≥44×44 CSS px`（建议 48–54px）；普攻主键 `.attack-main` 尺寸 `≥1.4 × unit`（如 68–76px），暖金渐变/剑斩图形，固定右下拇指热区。
  - `#action-cluster`：轻/重/闪/弹 + 饮药围绕主键弧形/三角排布（绝对定位坐标或 CSS grid + transform，UED 给三档分辨率坐标）；`#skill-cluster`：6 技能单独成组（建议右下上方两排 3×2，或主键左侧弧形；**不进入屏幕中央 55% 核心视野**），`flame_whirl` 橙色、`fire_lance` 金白、`shadow_raid` 紫、`skyfall` 金、`finale` 米白、`ember_slash` 橙红；冷却环：`.cd-mask` 保留 + 增加 `conic-gradient` 环（JS 写 `--cd-progress`），秒数 `.skill-cd` 居中放大；锁态 `.is-locked` 显示「未觉醒」；精力不足 `.is-nopower` 抖动。
  - 分组可辨：主键暖金/剑斩、战技按钮各自色相边框+图标字、生存键冷色；可选分组小标签（UED 定）。
  - `.keycap` 在 `#touch-controls` 与 `#interact-wrap` 中不再渲染（或 `html.is-touch .keycap{display:none}` 双保险）；`.btn-interact` 去掉键帽后重新居中排版。
- 死亡面板新增重燃态样式（`.death-panel.is-rekindle` 徽标/高亮）与 `#btn-blessing` 样式；`@media (max-height:500px)` / `370px` 补齐 6 技能 + 摇杆在 667×375/844×390 不溢出/不遮挡的压缩规则；保留 `prefers-reduced-motion`。
- `.store-release` 规则调整：商店版不再是「无广告」——移除对 `#modal-consent`、`#btn-revive`、`#btn-drop-protect`、隐私启用/停用按钮的强制隐藏；仅保留隐藏开发测试项（`#setting-ad-mode-wrap`、Mock 覆盖层等）；商店版隐私/广告相关布局与开发版一致。
- 触屏键帽/桌面提示：`html.is-touch .key-grid{display:none}`；桌面键盘提示只保留在 `#panel-tutorial`。

---

### 1.7 `src/game/player.js`（新技能、复活/重燃、连击/余温/祝祷）

**改什么**

1. `_readInput()`（L163-172）：动作列表改为
   ```js
   var acts = ['dodge','light','heavy','guard','heal'];
   var order = (AV.CONFIG.skillOrder || []);
   for (var i = 0; i < order.length; i++) acts.push('skill:' + order[i]);
   ```
   避免新增技能按键被吞。
2. `_startSkill(id)`（L493-539）/`_updateSkill(dt)`（L567-696）：
   - 时长/节奏改为**配置驱动**：按 `def.leapTime / def.spinTime / def.startup / def.hits / def.hitInterval / def.recover` 计算 `duration` 与 `recoveryStart`；保留 4 个旧技能既有行为（尽量以配置字段表达，减少 `if (id === ...)`）。
   - `flame_whirl` 分支：
     - 释放瞬间 `invuln = max(invuln, def.iframe)`（0.30s），不突进/可原地（`axis` 可小幅移动，PRD 定）；
     - `spinTime` 内每 `hitInterval` 触发一段：`_skillHit(a, idx, { shape:'aoe', radius:def.radius, centerX:this.x, poise, knockback: idx===last?finalKnockback:knockback, hitstop: idx===last?finalHitstop:hitstop, shake })`；
     - 每段 `spawnSlash(this.x, this.y-24, 'skill_whirl', facing, def.radius)` 或 `game.spawnWhirlFx(this.x, this.y, idx, def)`；残影/音效 `game.sfx('whirl')`；末段强击退 + 可选慢动作。
   - `fire_lance` 分支：
     - 前摇 `def.startup`（可先出枪光预警），到点后一次结算 `_skillHit(a, 0, { shape:'front', reach:def.reach, poise, knockback, hitstop, shake })`，并调 `game.spawnLanceFx(this.x, this.y, facing, def)`；命中敌人追加 `game.applyBurn(en, def.burn)`（见 §1.8/§1.9）；小步突进 `def.lunge`；残影紫/金白；`game.sfx('lance')`。
   - 其他 4 技能：保持现有 `slashStyle`/`hit`/`dash`/`leap` 行为；数值按 PRD 调整。
   - 技能命中触发 `_checkProgress`（由 `resolvePlayerMelee` 末尾已调用）与连击（`_addCombo` 已按每次命中调用）。
3. 连击/增益：
   - `_currentBonusMul()`（L398-403）：在 `counterTimer +0.5`、`perfectBuff` 之外，叠加 `this.game.getComboBonus()` 与 `this.game.getBlessingBonus()`（或由 `game.resolvePlayerMelee` 统一乘，见 §1.8；两处只选一处避免重复乘算——建议**统一放 `game.resolvePlayerMelee`**，`_currentBonusMul` 保留反制/完美闪避）。
4. 复活/重燃：
   - `reviveAt(x, invulnSec, opts)` 扩展：`opts.hpRatio`（默认 `AV.CONFIG.ads.revive.hpRatio`）与 `opts.full`；重燃时 `hp = maxHp`、`stamina = maxStamina`、`flasks` 不补（PRD 定是否补）、`reviveInvuln = 2.5`、清空动作/连携/冷却/缓冲。`Game.reviveFromDeath` 传入 `pd.rekindle`。
   - 可加 `p.warmthTimer` 归零处理。
5. 受击/余温：
   - `receiveAttack(attack)`（L721-815）：进入普通受击/破防分支前计算 `dmg = Math.max(1, Math.round(raw * (1 - warmthReduction)))`；受击后设置 `this.warmthTimer = cfg.emberWarmth.duration`（在 `update` 中递减）；`registerPlayerHurt` 的飘字/统计用减伤后的值。格挡 chip/破防伤害同样套用减伤（可选，PRD 定）。
   - 新增 `getBounds/...` 不变；`getDrawPose()` 增加 `warmth: this.warmthTimer > 0`、`blessing` 供像素/特效表现。
6. 其他：`fullRestore`/`spawnAt`/`applyModifiers` 保持；`applyModifiers` 仍用 `mods + quench`，祝祷加成建议不写入 `attackMul`，由 `game.getBlessingBonus()` 动态读 `ads.blessingCycleId === progress.checkpointCycleId`。

**接口**：`Player` 构造/方法保持；新增 `reviveAt` 可选参数、`warmthTimer` 字段、新技能在 `_startSkill/_updateSkill` 覆盖。

---

### 1.8 `src/game/game.js`（战斗爽感、死亡/重燃/祝祷、广告状态与快照）

**改什么**

1. 构造/默认存档 `_fallbackSave`（L70-95）：同步 `ads` 新字段（或直接复用 `AV.defaultSave`）。
2. 旅程/休息重置：
   - `_resetRuntime`（L227-244）：新增 `this.blessingActive = false`（或由 ads cycle 推导）、`this.run = { startedAt, deathCount: 0, adFailStreak: 0 }` 初始化/保留。
   - `beginJourney(mode)`（L264-281）：`mode==='new'` 时重置 `ads.runRevives=0, ads.bossRevives=0, ads.runDropProtects=0, ads.runDeaths=0`，**保留 `lastRequestAt` 与 `firstLaunchAt`**；`ads.blessingCycleId` 保留（由新 cycle 自然失效）；随后 `_checkProgress()`（补发旧存档新技能）。
   - `startNgPlus`（L283-300）：同上重置 run 级计数与 `runDeaths`；`blessing` 清空；`_checkProgress()`。
   - `restAtCheckpoint(index)`（L389-421）：`checkpointCycleId++`；`ads.bossRevives=0`；`blessingActive=false`（新 cycle 使旧 `blessingCycleId` 失效）；`runRevives/runDropProtects/runDeaths` 保留（整局累计）；已调用 `_checkProgress()`。
3. 战斗结算 `resolvePlayerMelee(params)`（L448-502）：
   - 攻击倍率：`amount = round(base * player.attackMul * (1 + bonus + comboBonus + blessingBonus) * (crit?critMul:1) * (executed?executeMul:1))`；其中
     - `getComboBonus()`：读 `CONFIG.player.combo.tiers`，以**本次命中前**的 `combo.count`（或本次+1，PRD 定，建议按当前连击数取档）映射加成；
     - `getBlessingBonus()`：`this.ads.blessingCycleId === this.progress.checkpointCycleId ? CONFIG.ads.blessing.damageMul : 0`；
     - `executed`：`CONFIG.player.execute.enabled && en.state === 'poisebreak' && (en.isElite || en.isBoss)`（普通敌人 stagger 不触发）；`poise` 参数可按 `execute.extraPoise` 提升。
   - 命中结果 `hits.push({..., executed})`；FX/音效：crit 星爆（`fx.spawnCritStarBurst` 或增强 `spawnHitSpark`）、处决（`fx.spawnExecBurst` + 飘字「处决」+ 更高 hitstop/震屏/慢动作）、破防「BREAK」保留；连击增伤档位提升时 `emit('combo_tier', ...)`（UI 提示/音效）。
   - `params.burn`：在命中后对每个命中敌人调用 `en.applyBurn(this, params.burn)`（`fire_lance` 传入）。
   - 注意：`resolvePlayerMelee` 当前对每个命中敌人调用 `_addCombo()`（多段 AOE 会按命中次数快速堆连击）——需与 PM 确认连击计数口径（按命中/按敌/每技能一次），建议在 `_addCombo(n)` 支持 `params.comboGain` 或每技能命中限制，写入 §6。
4. 击杀回复 `handleEnemyKilled(en)`（L528-564）：
   - 保留余火/统计/精英/Boss 分支；
   - 新增击杀余烬回复：若 `player` 存活且 `killHeal.enabled`：`hp += round(maxHp * (boss?bossHpRatio : elite?eliteHpRatio : hpRatio))` clamp `maxHp`；`stamina += killHeal.stamina` clamp；`fx.spawnSouls(en.x, cy, n, { targetX: player.x, targetY: player.y - 24, colors: [...] })`（`fx.spawnSouls` 已支持 `targetX/targetY` 汇聚，当前 L643-685）；飘字 `+{heal}`；`emit('kill_heal', {hp, stamina})`；track `kill_heal`；`stats.killHeals`（可选新增）。
   - 击杀来源可能是燃烧/反伤/技能，统一走此处。
5. 受击/余温：`enemyStrike`（L625-686）走 `player.receiveAttack`，余温减伤在 Player 内完成；`registerPlayerHurt`（L594-610）加 `fx.spawnEmbers` 暖色提示与 `emit('player_hurt', {damage, warmth:true})`。
6. 死亡 `handlePlayerDeath(source)`（L901-935）：
   - `ads.runDeaths = (ads.runDeaths || 0) + 1`（整局累计倒下次数，持久化防刷新绕过）；
   - `pendingDeath` 增加 `rekindle: ads.runDeaths >= CONFIG.ads.revive.rekindle.deathsRequired`、`deathCount: ads.runDeaths`；
   - 保留余火掉落/旧堆/清弹幕/慢动作/`emit('death')`；追加 `_checkProgress()`（若解锁条件含 deaths）；`track('player_death', {..., runDeaths, rekindle})`。
7. 广告资格/请求（L941-968）：
   - `getReviveEligibility()` / `getDropProtectEligibility()` 透传 `ctx: { bossActive, carriedSouls, checkpointCycleId, runDeaths }` 给 `AdPolicy.canRequest`；
   - 新增 `getBlessingEligibility()`：`adPolicy.canRequest('altar_blessing', this.ads, { checkpointCycleId: this.progress.checkpointCycleId })`；
   - `beginAdRequest(placement)` 支持 `altar_blessing`（ctx 同上；`altar_blessing` 不要求 `pendingDeath`）；注意 `pendingDeath` 判空只对死亡点位生效。
8. 复活/重燃 `reviveFromDeath()`（L971-1015）：
   - 读取 `pd.rekindle`：`p.reviveAt(pd.x, invulnSec, { hpRatio: pd.rekindle ? 1 : CONFIG.ads.revive.hpRatio, full: pd.rekindle })`；
   - 回滚余火堆（现有逻辑保留：`progress.souls += carriedSouls; progress.corpse = oldCorpse`）；
   - 重燃：清 `projectiles=[]`、`delayedAoes=[]`（死亡时已清，稳妥再清一次），`enemies.resetAlert(this)`，**不重置 Boss 血量/阶段/AI 进度**；`stats.rekindles++`；FX `spawnReviveBurst` + `spawnRekindleRing`（清屏火环）+ 全屏闪/慢动作；`emit('revived', { ..., rekindle:true })`；`track('rekindle_success', ...)`；`ads.runRevives++`、`bossRevives++ (if bossActive)` 由 `applyReviveSuccess` 完成；
   - 普通复活：`hpRatio:0.6`、`invuln 2s`、FX 保留并增强 `spawnReviveBurst`；`p.x` 仍 clamp 在竞技场/世界内。
9. 守护余火 `returnToCheckpointWithDropProtect()`（L1038-1056）：`applyDropProtectSuccess` 累加 `runDropProtects`；保留现有余火回滚/清 `bossRevives`（或按新规则 Boss 战退出后计数清零）；`progress.corpse = pd.oldCorpse`；重燃标记不影响。
10. 祭坛祝祷：
    - 新增 `applyBlessingReward()`：校验 `ads.blessingCycleId !== progress.checkpointCycleId`；`ads.blessingCycleId = progress.checkpointCycleId`；`player` 不永久改属性（`getBlessingBonus()` 动态读）；可选补药瓶/精力（按 PRD）；`fx.spawnPillar/spawnShockwave` 金橙；`emit('blessing_granted')`；`track('blessing_success', ...)`；`saveProgress('blessing')`。
    - `restAtCheckpoint` 清 `blessingActive`（自动随 cycle 失效）。
11. `getSnapshot()`（L1223-1282）：新增只读字段供 QA/E2E：
    - `player`: `warmth: roundRectNum(p.warmthTimer)`, `blessingBonus: this.getBlessingBonus()`, `comboBonus: this.getComboBonus()`, `flasks/maxFlasks`；
    - `ads`：已含 `Object.assign({}, this.ads)`（含新字段）；
    - `pendingDeath`：增加 `rekindle: !!pd.rekindle, deathCount: pd.deathCount`；
    - `progress`: `blessingActive`、`checkpointCycleId`（已有）；
    - 可加 `burning` 统计。保持只读、无作弊接口。
12. 其他：`startBossEncounter`（L1068-1085）重置 `ads.bossRevives = 0`（旧 `bossReviveUsed`）；`beginAdRequest`/`returnToCheckpoint` 等保持 `pendingDeath` 清理与存档。

---

### 1.9 `src/game/enemies.js` + `src/game/boss-ai.js`（燃烧、难度配置化）

**enemies.js**

- 新增燃烧状态：构造初始化 `this.burn = null`；`Enemy.prototype.applyBurn = function (game, burn) { if (!burn || !(burn.dps > 0)) return; var cur = this.burn; this.burn = { dps: Math.max(cur && cur.timeLeft > 0 ? cur.dps : 0, burn.dps), timeLeft: Math.max(cur ? cur.timeLeft : 0, burn.duration), tick: cur ? cur.tick : 0 }; }`；`update(dt, game)` 中 `_updateBurn(dt, game)`：
  - 每 0.25–0.5s 结算一次 `Math.max(1, Math.round(dps * interval))` 直接扣 `hp`（不走 `takeHit` 的硬直/击退/破绽累计，避免每跳打断 Boss 或无限压制；`hitFlash` 轻提示），到点 `fx.spawnEmbers(...)` 小火星 + 可选飘字（低频）；`hp <= 0 && !dead` 时置 `dead=true/state='dead'/attack=null` 并调用 `game.handleEnemyKilled(this)`（`handleEnemyKilled` 只在 `dead` 置位后调用一次；注意 `handleEnemyKilled` 内 `stats.kills++`、`progress.souls` 等）；`stats.burnKills` 可选。
  - `reset/重生` 时清 `burn=null`。
- `_attackDamageMul`（L241-245）：保留 `ngPlus`、`boss phase2DamageMul`；`sentinel` 的 `0.5 / 1.1 / 0.8` 改读 `AV.CONFIG.enemies.sentinel.enrage`（默认值保持旧行为）。
- `beginBossEncounter`（L158-185）：构造 `BossAI` 时传入 `CONFIG.enemies.boss.ai`：
  ```js
  var aiCfg = (this.def.ai || {});
  this.ai = new AV.BossAI({
    seed: ...,
    maxHp: this.maxHp,
    arena: { left: arena.left, right: arena.right },
    phase2Threshold: aiCfg.phase2Threshold,
    idleMinP1: aiCfg.idleMinP1, idleMaxP1: aiCfg.idleMaxP1,
    idleMinP2: aiCfg.idleMinP2, idleMaxP2: aiCfg.idleMaxP2,
    phase2SpeedScale: aiCfg.phase2SpeedScale, phase2CooldownScale: aiCfg.phase2CooldownScale,
    roarDuration: aiCfg.roarDuration, openingDuration: aiCfg.openingDuration, moveSpeed: aiCfg.moveSpeed,
    attacks: aiCfg.attacks
  });
  ```
  `BossAI` 的 `sanitizeAttacks` 已支持自定义表；`boss-ai.js` 保留现有 `DEFAULT_*` 与 `DEFAULT_ATTACKS` 不变（不破坏其单测），仅当 config 显式提供时覆盖。注意 `BossAI` 的 `_maxHp` 已由 `maxHp` 传入。
- 难度下调主要通过 `CONFIG.enemies.*`（血量/伤害/windup/recovery/cooldownMin/Max/preferredRange/boss 各招式帧数据 + `boss.ai` 选招节奏）实现；`enemies.js` 不写死新数值。

**boss-ai.js**：尽量不改默认常量；如 PM 要求二阶段更宽容，改由 `CONFIG.enemies.boss.ai` 传入（`phase2Threshold`、`idleP2`、`phase2SpeedScale/CooldownScale`、attack cooldowns/weights）。`DEFAULT_ATTACKS` 与 `CONFIG.enemies.boss.ai.attacks` 的 id/range 一致性加单测。

---

### 1.10 `src/game/fx.js` + `render/pixel-art.js` + `render/renderer.js` + `audio/audio.js`（新技能/爽感特效）

**fx.js（现有 API 保留，新增/强化）**

- 新增 `SLASH_STYLES` 预设（以 `03-art-vfx.md` 色值为准；以下为占位）：
  - `skill_whirl`：环身火轮多段刀光（可用 `spawnSlash` 两次镜像/全圆环或新 `_drawWhirl`）：色 `['#b3121f','#ff5a2a','#ffb347','#ffd166','#fff3c4']`，半径 72–80，寿命 0.28–0.36，sparks 14，embers 10。
  - `skill_lance`：金白直线贯穿（新 `spawnLanceLine(x, y, {facing, length, width, life, colors, pierce})`）：用拉长矩形/渐变亮线 + 前端枪芒 + 沿路径火星；色 `['#ffb347','#ffd166','#fff3c4','#ffffff']`，寿命 0.22–0.3。
  - 普攻三连差异化：`light1/light2/light3` 弧光长度/角度/色温/火花递增（新增 `light2` 预设或用参数覆盖），保持轻快短促（寿命 ≤0.18s）。
- 新增方法（全部尊重 `maxParticles` 上限与对象上限 `MAX_SLASHES/MAX_SHOCKWAVES/...`，缺省 480 粒子；在注释标注单技能粒子峰值预算，perf 中验证）：
  - `spawnWhirlRing(x, y, opts)` / `spawnLanceLine(x, y, opts)`：新技能主表现。
  - `spawnCritStarBurst(x, y, opts)`：暴击星爆（可在 `spawnHitSpark` 加 `crit` 强化或独立方法）。
  - `spawnExecBurst(x, y, opts)`：破防处决（金白 X 斩 + 冲击环 + 碎屑）。
  - `spawnKillHeal(x, y, targetX, targetY, opts)`：击杀余烬吸取（复用 `spawnSouls({targetX,targetY})` + 绿色/暖色回血光点 + 飘字）。
  - `spawnRekindleRing(x, y, opts)`：第 3 次倒下重燃清屏火环（大半径冲击环 + 火柱 + 全屏闪；粒子 ≤120，参考 `spawnReviveBurst`/`spawnBossBurst` 上限）。
  - `spawnWarmthPulse(x, y, opts)`：余温护体微光。
  - 可选 `spawnPerfectDodgePulse`（青色脉冲）与 `spawnParryBurst` 强化；Boss 转场/击杀可用现有 `triggerSlowmo` + `spawnBossBurst` 强化。
- 粒子/对象池：现有均为数组 + 上限淘汰；新增特效需遵循同一上限；若 6 技能 + 多段命中导致峰值超预算，按美术文档做分级降级（`prefers-reduced-motion` / 低上限实例 / 隐藏非关键粒子）。考虑把 `maxParticles` 默认值按设备能力设（如移动端 dpr2 仍 480，观察 perf 再调）。
- `renderBack/render` 绘制新对象类型（火线、火环）；`update`/`clear`/`resize` 同步清理新数组，确保 `update(5)` 后清空（现有测试模式）。

**pixel-art.js**

- `drawPlayer`：`playerPoseCalc` 根据 `pose.actionType/actionId` 增加新技能姿态（`flame_whirl` 旋转/挥剑、`fire_lance` 突刺枪势）；`pose.warmth` 增加暖色轮廓/微光；`pose.blessing` 可选金色印记；`pose.reviving` 保留并可区分重燃（更强光屑）。程序化像素风格不变，不引入外部素材。
- 可选：`drawBoss` 在破防/转场强化（保持现有）。

**renderer.js**

- 画布渲染循环已调用 `fx.renderBack/render`；新特效无需改主流程；若火焰/火线需叠在角色之上/之下，沿用 `renderBack`（焦痕/火环底）与 `render`（刀光/粒子）。
- 低分辨率世界宽度 480–600、`lowW` 420–640；新技能射程 168 超过旧 112，确认相机 lookAhead/边界不裁切表现（`spawnLanceFx` 起点按玩家位置、长度可达 168，`viewW` 约 584 足够）。

**audio.js**

- 新增 SFX（程序化合成，无外部文件）：`whirl`（旋斩呼啸+火焰）、`lance`（贯穿尖啸+重击）、`exec`（处决重音）、`rekindle`（重燃上升音阶+爆燃，可复用/强化 `revive`）、`blessing`（祝祷钟鸣/和弦）、`killHeal`（短促回血音，可复用 `pickup`/`heal`）；普攻三段不同音高（`light1/2/3` 或 `light` 参数化）；Boss 转场/击杀已有 `roar`/`explosion`/`victory`。

---

### 1.11 `src/core/ads.js` + 新增 `src/core/mock-ad.js`（真实 TapTap 宿主适配 + Mock 隔离 + AdPolicy）

**目标**：把旧占位 `TapTapAdService` 换成与 `games/xiaoxiaoxingqiu/src/js/ads.js` 同口径的 `window.tap` 实现；Mock 从生产构建物理隔离；三个点位与频控重写。

**文件拆分（推荐）**

- `src/core/ads.js`：`AV.AdService`、`AV.TapTapAdService`、`AV.NullAdService`（或缺省 unavailable）、`AV.createAdService`、`AV.AdPolicy`。
- `src/core/mock-ad.js`（**开发/测试专用**）：`AV.MockAdService`（保留现有完整实现：complete/fail/cancel/unavailable、假 DOM 覆盖层、倒计时、键盘/清理、destroy 等，现有单测几乎原样保留）。
  - `index.html` 开发版在 `ads.js` 后加载 `mock-ad.js`；商店构建**不复制该文件、不加载该 script**。
  - `createAdService`：`provider:'mock'` 仅在 `AV.MockAdService` 存在时可用，否则抛错/不可用；`provider:'auto'`：`window.tap` 可用 → TapTap；否则 `AV.MockAdService` 存在（开发/测试）→ Mock；否则 → Null（`isAvailable` 恒 false，异步失败，不伪造成功）。**商店构建永远不加载 mock-ad.js，因此 `auto`/`mock` 都不可能构造 Mock**（可选再加 `AV_STORE_RELEASE` 守卫）。

**TapTapAdService（按已验证的消消星球实现改写）**

- 能力检测：`resolveTapSdk()` 读取 `window.tap`（不查 `tt`，不缓存旧值）；`isAvailable(placement)` = `tap && typeof tap.createRewardedVideoAd === 'function' && isSupportedPlacement(placement)`；**无 adUnitId、无 units**。
- 实例管理：单例 `ensureAd()`：
  - 若已有实例且对应同一 `tap` 对象则复用；否则 `tap.createRewardedVideoAd({})`；
  - 校验实例有 `load` 和 `show`（函数），否则安全 `destroy` 并返回 null（不缓存坏实例，下次点击可重试一次）；
  - 首次创建时绑定 `onLoad`（noop）、`onError(err)` → `handlePlatformError`、`onClose(res)` → `handlePlatformClose`；绑定异常则 dispose 并由请求层转失败。
- 请求生命周期 `showRewarded(placement, handlers)`：
  - 返回 Promise，**恰好结算一次**（`settled` 标志/`currentRequest` 单请求）；忙时返回异步失败 `BUSY`；不支持/无 SDK 返回异步失败（`SDK_UNAVAILABLE`/`CREATE_FAILED`/`UNSUPPORTED_SDK`），绝不 fake 成功。
  - 启动超时：真实墙钟 **3000ms** 覆盖 create/load/show 启动阶段（`setTimeout`，可注入 `timeoutMs` 便于单测），超时 → `failed`（error code `timeout`），发奖不发、配额不扣、仅记录冷却（`beginRequest` 已写 `lastRequestAt`）。
  - 流程：`ad.load()` → `Promise.resolve` → `ad.show()` → resolve 后标记 `displayed=true`、清启动超时、设置 `CLOSE_SAFETY_MS = 120000` 关闭兜底（`noClose` → failed，防永久锁输入）；`load`/`show` 同步抛错或 reject → `failed`（`load`/`show` 错误码）。
  - `onClose(res)`：**严格 `res && res.isEnded === true`** → success；否则 cancel（`isEnded:false`、缺失、字符串 `'true'` 均不发奖）。
  - `onError(err)`：失败；错误码归一 `Number(err.errCode ?? err.errno)`（兼容 iOS 字符串/Android 对象，取不到时 fallback 字符串码），失败结果带 `error:{code,message,raw}`。
  - `destroy()`：若有在途请求按 cancel/fail 结算（清定时器、不悬挂 Promise），若宿主实例有 `destroy()` 则调用，清空单例引用；撤回同意/清档/离开时调用（见 ui）。
  - 重要：`onSuccess` 只由 `onClose(isEnded===true)` 触发；绝不以 `show()` resolve 发奖；`onAdStart/onAdEnd` 语义由 UI 层负责暂停/恢复（`showRewarded` 前后 UI 已隐藏死亡页/暂停输入；可选 hooks）。
- `AdPolicy` 重写：
  - 构造：`new AdPolicy({ cooldownMs, limits, firstLaunchGraceMs, now })`，默认从 `CONFIG.ads` 读（cooldown 20000，limits 见 §1.1）。
  - `canRequest(placement, adState, ctx)`，`ctx = { now, bossActive, carriedSouls, checkpointCycleId }`：
    1. placement 校验（revive / drop_protect / altar_blessing）；
    2. 首次启动静默：`adState.firstLaunchAt > 0 && now - firstLaunchAt < firstLaunchGraceMs` → deny `grace`（UI 据此隐藏入口，不显示倒计时）；
    3. 冷却：`now - lastRequestAt < cooldownMs` → deny `cooldown`（`remainingMs`，UI 置灰+倒计时/Toast）；
    4. `revive`：`runRevives >= limits.perRun` → `run_limit`；`bossActive && bossRevives >= limits.perBoss` → `boss_limit`；
    5. `drop_protect`：`!(carriedSouls > 0)` → `no_souls`；`runDropProtects >= limits.dropProtectPerRun` → `drop_limit`；
    6. `altar_blessing`：`blessingCycleId === ctx.checkpointCycleId` → `blessing_limit`（本周期已领取）。
  - `beginRequest(placement, adState, ctx)`：canRequest 通过后写 `adState.lastRequestAt = now`（失败/取消也计入冷却；不扣次数/资源，与旧语义一致，PRD/法务确认）。
  - `applyReviveSuccess(adState, ctx)`：`runRevives++`；`bossActive` 时 `bossRevives++`；
    `applyDropProtectSuccess`：`runDropProtects++`；
    `applyBlessingSuccess`：`blessingCycleId = ctx.checkpointCycleId`；
    旧字段 `checkpointCycleRevives/bossReviveUsed` 不再用于判定（存档清洗兼容）。
  - `AdPolicy.countdownText` 保留。
- `createAdService(options)`：`provider` 支持 `auto|taptap|mock(dev only)`；TapTap 选项透传 `sdk/window`、`hooks`、`timeoutMs/closeSafetyMs`（测试注入）；**不再读取 `units`**（若旧调用传 `units` 忽略）。

**Mock 隔离验证**：商店构建产物文件列表无 `mock-ad.js`；`index.html` 无 `mock-ad.js` `<script>`；`grep -R "MockAdService\|本地测试广告\|mock-ad"` 商店包为 0（测试文案节点也不得出现）。

---

### 1.12 `src/core/revive-fsm.js` + `src/ui/ui.js`（死亡/复活/重燃/祝祷/同意流程）

**ReviveFSM**

- 保留现有状态 `ALIVE/DEAD/OFFER_REVIVE/AD_PLAYING/REVIVE/CHECKPOINT` 与全部既有迁移/非法迁移抛错行为（现有单测保持通过）。
- 新增祭坛祝祷支线（与死亡状态机解耦但共用 FSM，便于测试）：
  - 新状态 `AD_BLESSING: 'AD_BLESSING'`；
  - `beginBlessing()`：仅 `ALIVE → AD_BLESSING`；`context.ad = { placement:'altar_blessing' }`；
  - `blessingSuccess()`：仅 `AD_BLESSING → ALIVE`，`context.result = { outcome:'blessing', placement:'altar_blessing', reason:'ad' }`；
  - `blessingFail() / blessingCancel()`：仅 `AD_BLESSING → ALIVE`，记录 `context.error = {kind, ...}`；
  - `reset()` 可从任意状态回 `ALIVE`（已有）。
- 死亡路径：`die(payload)` 的 `payload` 增加 `rekindle`/`carriedSouls`/`bossActive`（FSM 不解读，只存 offer）；`adSuccess` 仍按 placement 分流 `revive → REVIVE`、`drop_protect → CHECKPOINT`。

**ui.js（改动点按函数）**

1. 构造/`cacheEls`：cached 元素增加 `joystick-zone/base/knob`、`btn-blessing`、`blessing-status`、`death-rekindle`（若新增）、`death-title`/`death-foot`（若要动态写）；`this.el.skillButtons` 查询仍按 `.skill-btn[data-skill-id]`，动态缓存每个按钮的 `{btn, cdEl, mask, def}` 避免每帧 `querySelector`（性能优化，见 §4.1）。
2. `init()`（L102-153）：
   - 触控检测 `AV.isTouchDevice()` → `document.documentElement.classList.toggle('is-touch', ...)`；
   - `this.input.bindJoystick({ zone: $('joystick-zone'), base: $('joystick-base'), knob: $('joystick-knob'), deadzone, maxRadius, floating })`；
   - `ensureAdService` 仅在 `consent==='granted'` 后按需创建（store 版也是：先同意再可用）；
   - `save.ads.firstLaunchAt = save.ads.firstLaunchAt || this.clock()`（全新/无值存档首启写 now；迁移旧档保留 createdAt/0）；写入后保存；
   - **移除 `storeRelease` 强制 `consent='declined'`、隐藏同意弹窗、关闭广告的旧逻辑**：商店版照常走「首次进入隐私与激励视频同意弹窗」（两个选项）；`storeRelease` 仅用于：强制 provider `taptap`（绝不 Mock）、隐藏本地测试广告模拟设置、构建时去掉调试句柄。
   - 首次进入时若尚无 consent → `showConsent()`；之后 `ensureAdService`（仅 granted）。
3. `ensureAdService()`：`provider: this.storeRelease ? 'taptap' : 'auto'`；开发版若已有 `mock-ad.js` 且无 `window.tap` → Mock；释放/撤回时 `releaseAdService()` 调用 `destroy()`。
4. `applyConsent(choice)`：store 版也生效；granted → `ensureAdService`，declined → `releaseAdService()`（销毁 TapTap 实例）；刷新死亡页/祭坛/隐私/标题提示。
5. `getAdStatus(placement)`（L260-272）重写为通用：
   ```js
   // 返回 { ok, hidden, reason, remainingMs, message }
   // hidden=true：未同意 / 无宿主能力 / 首次启动 60s 静默 / 点位不适用（无余火/无死亡） / 本局或本周期次数用尽 / 商店未开启等
   // hidden=false 但 ok=false：仅冷却中（置灰 + 倒计时/点击 Toast）
   ```
   规则以 `04-compliance-ads.md` + `01-prd.md` 为准（建议：同意/能力/首启/次数类隐藏，冷却置灰；若法务要求失败后置灰 Toast 则按消消星球 2004/2005 规则扩展 `AdPolicy` 连续失败计数）。`placement` 选择：`revive`/`drop_protect` 走 `game.getReviveEligibility/getDropProtectEligibility`，`altar_blessing` 走 `game.getBlessingEligibility`。
6. `onDeath(payload)`（L771-805）：保留 450ms 防误触、`fsm.die(pd)`、`death-actions.is-arming`；把 `pd.rekindle` 传给 `updateDeathScreen`；`startCooldownTicker` 继续用于冷却倒计时刷新（冷却缩短到 15–30s 后 ticker 仍 500ms 刷新）。
7. `updateDeathScreen(trackOffer)`（L827-885）：
   - 去 `storeRelease` 一刀切隐藏；改为按 `getAdStatus` 的 `hidden/disabled` 控制 `#btn-revive`/`#btn-drop-protect`；
   - 重燃态（`pd.rekindle === true`）：`#death-title`/徽标显示「余火重燃」，`#revive-desc` = 「观看激励视频：满血 + 满精力 + 2.5 秒无敌，清除弹幕与落火；Boss 保留当前血量阶段」；普通态 = 「恢复 60% 生命 + 满精力 + 2 秒无敌；Boss 保留当前血量」；按钮文案用「观看激励视频复活」；
   - `#death-revives` = `(ads.runRevives||0) + ' / ' + cfg.ads.limits.perRun`；`#death-foot` 文案由配置生成（不再写死旧频控）；
   - `drop_protect` 仅在 `carriedSouls > 0` 且未 hidden 时显示（已满足时若冷却则置灰+reason）；
   - `trackOffer` 埋点 `ad_offer_show` 增加 `rekindle`、`placement`（含 blessing 时在祭坛另记）；
   - 防误触：`armed = deathArmed && !adBusy`，未 armed 时禁用/不响应；`data-reason` 保留供 E2E。
8. `requestRewarded(placement)`（L901-951）：支持 3 个 placement（死亡两个 + 可抽公共 `startRewarded(placement, handlers)`）；点击前 `getAdStatus` 判 hidden/disabled（disabled 时 `setDeathMessage(reason)` 不调用 adService）；`game.beginAdRequest(placement)` 通过后 `fsm.beginAd(placement)`（blessing 用 `beginBlessing`）；显示 ad 期间隐藏死亡页/触屏/交互并停止冷却 ticker；`adBusy` 防连点；`onAdSettled` 保持幂等（`adSettled`）。
9. `onAdSettled(kind, placement, result)`（L953-1006）：
   - success + `revive`：`fsm.adSuccess` → `game.reviveFromDeath()` → 成功 `fsm.respawnComplete` + `finishDeathResume({revived:true})` + Toast（重燃态：「余火重燃」满血/清弹幕；普通：「复活成功」60% 血/2s 无敌），文案以 PM/法务为准；失败状态兜底 `fallbackToCheckpoint`；
   - success + `drop_protect`：现有逻辑 + toast；
   - success + `altar_blessing`：`fsm.blessingSuccess()`；`game.applyBlessingReward()`；恢复祭坛面板/关闭遮罩，toast「焚香祝祷生效」；失败 → `fsm.blessingFail/Cancel`，回到祭坛面板显示原因；
   - fail/cancel：区分死亡态/祭坛态恢复对应界面；不扣次数/资源；提示 `labels.notCompleted` 等；
   - 事件埋点：`ad_complete/ad_reward_granted/ad_cancel/ad_fail` 已带 placement；新增 `blessing_success/blessing_limit` 等。
10. 祭坛祝祷 UI：
    - `populateBonfire(index)`（L1354-1374）：读取 `getAdStatus('altar_blessing')`，控制 `#btn-blessing` 显示/禁用与 `#blessing-status` 文案（可领 / 本周期已领取 / 冷却中 / 未开启激励视频）；奖励说明从 `CONFIG.ads.placements.altar_blessing.desc` 或 `cfg.ads.blessing` 渲染；
    - `doBlessing()`（新）：仅当 `mode==='paused' && overlay==='bonfire'` 且 `!adBusy`；流程同上；ad 期间隐藏祭坛面板/触屏并暂停输入；
    - 绑定 `#btn-blessing` click → `doBlessing()`。
11. 文案/面板：
    - `populatePrivacy()`（L1313-1328）+ `buildAdMetricsHtml()`（L1330-1352）：状态文案更新为「已同意并启用 TapTap 平台激励视频」/「仅游玩（已停用激励广告）」；指标区增加 `余火重燃次数/rekindles`、`焚香祝祷/adBlessings`（由 `analytics.summary` 扩展，见 §1.13）；所有文案来自法务定稿（建议 `privacy-text.js`）；
    - `populateSettings()`（L1249-1268）：store 版隐藏 `#setting-ad-mode-wrap` 并说明 TapTap 激励视频（不再说无广告）；开发版仅当 provider === 'mock' 时显示 Mock 模拟下拉；`provider==='taptap'` 时文案为「TapTap 平台激励视频（由宿主提供）」不再写「未真机验证」；
    - `refreshTitle()` / `populatePause()`（L444/L1245）：`/ 4` 改 `cfg.skillOrder.length`；文案「四式」→「六式」；
    - `populateTutorial()`（L1403-1416）：按 `.is-touch` 选 `tutorial.touchLines` 或 `tutorial.lines`，触屏版本移除 `<b>L</b>` 等按键说法；`.key-grid` 在触屏隐藏；`btn-tutorial-close` 保留；
    - `onClearSaveClick/clearLocalData()`：store 版清档后不再强制 `declined`，清除后回到首次进入同意流程（`showConsent()`）；清除 `analytics`、重建 `save = AV.defaultSave()`、`ads.firstLaunchAt = clock()`；
    - `showVictory()`：统计保留「广告复活」，可加「余火重燃」；日志/埋点带 rekindle；
    - `advanceUnlock/showNextUnlock`：技能解锁提示「已装备至 X 键」由 `def.key` 渲染（新技能 `1`/`2`），无其他改动；
    - `syncChrome()`/`updateHUD()`：6 技能按钮循环已动态；冷却环 `--cd-progress`、锁态、精力不足抖动保留；连击段位从 `CONFIG.player.combo` 取；可加余温/祝祷小图标（UED 定，不阻塞）。
12. 可见性/失焦：`visibilitychange` 现有暂停逻辑保留；`App` 在暂停/切后台/弹窗时调 `input.releaseAll()`，保证摇杆回中。

---

### 1.13 `src/core/analytics.js`

- 现有事件名保留；`summary()` 增加：
  - `rekindle` 分项（或复用 `revive` 并在事件上带 `rekindle:true`）；新增 `blessing` 分项（`offers/clicks/requests/completes/cancels/fails/successes`）与总计 `rekindles/adBlessings`。
- 新事件：`blessing_offer_show`、`blessing_click`、`blessing_request`、`blessing_success`、`rekindle_success`、`kill_heal`、`execute`、`combo_tier`（本地埋点，仅 localStorage，不新增网络请求/隐私采集）。
- 保持向后兼容：`summary()` 返回结构新增字段，旧字段不删（旧 E2E/单测若不严格断言对象键则兼容；否则同步更新测试）。

---

### 1.14 `src/main.js`

- 商店构建产物中**不能存在测试后门**：当前 `if (!global.AV_STORE_RELEASE || global.AV_STORE_RELEASE_QA) global.AshenVow = app;` 保留了 `AV_STORE_RELEASE_QA` 逃逸口，且调试句柄会随源码进入商店包。
  - 方案：开发版保留 `window.AshenVow` 供 E2E/QA；**构建脚本在 stage 中把 `main.js` 整行替换为不暴露 `AshenVow`**（或 stage 写入单独的 `main.js` 版本），并确保商店包中无 `AV_STORE_RELEASE_QA` 字符串。
  - 商店版 E2E 通过临时副本注入 `AV_STORE_RELEASE_QA`（沿用 `store-smoke` 的临时拷贝做法），不污染正式包。

---

## 2. 商店包构建策略

### 2.1 目录与产物

- 旧归档 **`release/taptap-store/` 保持原样不动**（已提审 package 908896 / zip SHA-256 `95018b24…f962`、`ashen-vow/` 29 项、README/receipts/screenshots 均不触碰）。
- 新增候选包目录 **`release/taptap-v1.1/`**（构建脚本生成）：
  ```
  release/taptap-v1.1/
    ashen-vow/                     # stage（单层游戏目录）
      index.html                   # 注入 AV_STORE_RELEASE=true；无 mock-ad.js script；无 QA 句柄
      css/style.css
      src/**                       # 不含 src/core/mock-ad.js
      README.txt
    ashen-vow-h5-v1.1.zip          # zip 根仅 ashen-vow/（TapTap H5 预检要求）
    build-info.json                # 生成时间、文件数、字节数、sha256、排除清单、模式
    README.md                      # 候选包说明/差异/校验/未验证边界（可选）
  ```
  zip 命名最终以运营/QA 约定为准。

### 2.2 新构建脚本

- 新增 `scripts/build-taptap-v1.1-package.js`（不改旧脚本行为；旧脚本保留作历史归档参考，**不再运行**）：
  1. 读取 `index.html`、`css/`、`src/`，**显式排除** `src/core/mock-ad.js`；
  2. 注入 `window.AV_STORE_RELEASE = true;`（在 CSS 前、业务脚本前）；
  3. 移除/替换：
     - `src/core/mock-ad.js` 的 `<script>` 行（stage 生成时直接不写该行）；
     - `#setting-ad-mode-wrap` 整块或由 `.store-release` 隐藏（双重：HTML 删测试 UI + CSS 兜底）；
     - `main.js` 中调试句柄暴露行 → 不暴露 `AshenVow`，删除 `AV_STORE_RELEASE_QA` 字符串；
     - 静态文案中「本地测试占位/Mock/测试广告/10 秒/观看广告」按法务定稿检查替换（推荐 v1.1 源码本身已无这些旧文案，构建脚本只做断言而非大段替换，降低与源码漂移；保留必要的静态安全断言）。
  4. 调用 `zip -qr` 生成 zip（根只有 `ashen-vow/`），计算 `sha256`/字节/文件数，写 `build-info.json`；
  5. 输出校验摘要：`mock-ad.js` 不存在、`grep` 敏感词 0 命中（`MockAdService|本地测试|测试占位|AV_STORE_RELEASE_QA|window.AshenVow|10 秒|debugger`）、入口 `ashen-vow/index.html`、顶层单目录；
  6. 加入 `--check-archive`：校验 `release/taptap-store/ashen-vow-h5-store.zip` 的 SHA-256 仍为 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`（只读断言）。
- 参数：`node scripts/build-taptap-v1.1-package.js [--out release/taptap-v1.1] [--zip-name ashen-vow-h5-v1.1.zip] [--no-zip] [--check-archive]`（默认产出 stage+zip+info）。
- 商店版模式行为（`AV_STORE_RELEASE=true`）：
  - 广告 provider 仅 `taptap`（绝不构造 Mock；无 mock 文件）；广告入口是否显示完全取决于：运行环境 `window.tap` 能力 + 用户同意 + 首启 60s 静默 + 频控；
  - 同意弹窗显示（首次进入），隐私面板/商店 README/文案为 v1.1 广告版口径；
  - 死亡页广告按钮仅在 `window.tap` 可用且已同意且未静默/未超限时显示/可用，否则隐藏并保留免费「放弃并回祭坛」；祭坛祝祷同理；
  - 设置不显示本地测试广告模拟；无 `window.AshenVow` 调试句柄；无 QA 后门；
  - 若 `window.tap` 缺失：`createAdService` 得到 Null/不可用，所有广告入口隐藏，游戏全流程可通关，不报错、不弹 Mock。
- 旧 `scripts/build-store-package.js`：Wave2 建议加顶部保护（非显式解锁拒绝执行并提示用新脚本）或重命名为 `build-store-package.frozen.js`；**运行任何脚本前先核对归档 hash。**

### 2.3 商店版与开发版差异清单（v1.1）

| 项 | 开发/测试构建 | 商店候选包 `release/taptap-v1.1` |
|---|---|---|
| `src/core/mock-ad.js` | 包含并加载 | **不包含、不加载** |
| provider | `auto`：TapTap 优先，无宿主则 Mock（便于本地验证） | 仅 TapTap；无宿主→无广告能力（入口隐藏） |
| `settings.adSimMode` 下拉 | 显示（仅 provider=mock） | 不显示/无测试开关 |
| `window.AshenVow` 调试句柄 | 暴露 | **不暴露**（无 QA 逃逸口） |
| 同意弹窗/隐私面板 | v1.1 法务文案 | 同左（商店版不再是“无广告”） |
| 死亡/祭坛广告入口 | 同上（有 consent + 宿主能力时） | 同上（真实 `window.tap`） |
| 广告文案 | 不出现 Mock 字样于主界面（Mock 覆盖层仅内部标识） | 无 Mock/测试/10 秒字样 |
| 打包范围 | 直接源码/服务 | 单目录 `ashen-vow/` zip |

---

## 3. 测试影响评估

### 3.1 现有 183 单测逐文件影响

> 原则：可复用断言尽量改为读取 `AV.CONFIG`（避免每次调参改一堆字面量）；但**必须保留具体验收断言**（新技能/新机制/新广告策略），不能只测“与配置一致”。

| 文件（当前用例数） | 受影响的测试 | 更新内容 |
|---|---|---|
| `tests/unit/ads.test.js` | Mock 部分（require 路径/文件拆分）、`TapTapAdService` 全部、`createAdService`、`AdPolicy` 全部、`ReviveFSM` 部分 | 1) require 列表加入 `mock-ad.js`；2) `TapTapAdService` 全部改写为 `window.tap` 口径：`createRewardedVideoAd({})` 无参、单例复用、`load→show` 顺序、load/show 失败、3s 启动超时（注入短超时）、120s close 兜底（注入短值）、`onClose` 仅 `isEnded===true`、`isEnded:false`/缺失/`'true'` 不发奖、`onError`、错误码归一、BUSY/重入、destroy/撤回同意释放、不查 `tt`/无 adUnitId；3) 删/改旧 `units`/`tt`/`SDK_UNAVAILABLE` 占位断言；4) `createAdService`：auto 优先 TapTap、无 TapTap 且无 Mock → null/不可用、store 禁用 Mock（注入 `AV_STORE_RELEASE` 或 `allowMock:false`）、`provider:'mock'` 在无 Mock 时抛错/失败；5) `AdPolicy`：新默认 cooldown 20s、limits 5/2/2/1、首启 60s grace、revive/drop/blessing 判定顺序与文案、`apply*Success` 新计数、旧 180s/perCheckpoint 用例改写；6) `ReviveFSM`：既有用例保持 + 新增 `beginBlessing/blessingSuccess/blessingFail/blessingCancel` 合法/非法迁移、与死亡路径隔离 |
| `tests/unit/combat.test.js` | 1.x 轻/重/精力数值、2.x 闪避/格挡、3.x 弹反/Boss 挑战、4.x 4 技能与解锁、6.x 广告复活/频控/FSM 协作、7.1 模拟通关、8.x 饮药/淬火/连击 | 1) 数值类改读 `CONFIG` 或更新为 PRD 值（HP 120/药瓶 4/回复 50/hurtInvuln 0.55 等）；2) 6.x 全部按新广告策略重写：普通复活 60%/2s、重燃 3 次满血/满精力/2.5s/清弹幕、Boss 保留血量阶段、run 5 / Boss 2 / 冷却 20s / drop_protect 2 次、失败取消不扣次数不扣资源；3) 4.x 增加 `flame_whirl`（早期解锁/多段 AOE/击退/无敌/耗精/冷却）与 `fire_lance`（解锁/穿透多敌/灼烧 DoT/灼烧击杀）测试；解锁改用 `metric` 条件测试；4) 新增：连击增伤档位（3/5/10）、击杀回复（普通/精英/Boss 上限）、破防处决（精英/Boss poisebreak 增伤、普通 stagger 不触发）、余火余温减伤、祭坛祝祷增伤与休息清除、燃烧 tick/不错误触发硬直；5) 8.3 淬火复活血量重算；7.1 模拟通关断言更新为 6 技能/死亡 0–2/无广告 victory；6) 旧 `AdPolicy` 直接断言（6.4–6.6）改新规则 |
| `tests/unit/boss-ai.test.js` | 默认契约/默认攻击表/phase2 数值（若默认常量未改则基本不变） | 保持 BossAI 默认行为测试；新增：`CONFIG.enemies.boss.ai` → 传入 `new BossAI(options)` 后选招/阶段阈值/节奏生效；`config.enemies.boss.attacks` 与 `boss.ai.attacks` id/range 一致性；若 PM 要求改默认二阶段参数且走 config，则测试改用 options 验证。**若改动 boss-ai.js 默认常量，必须同步更新默认契约与 phase2 数值断言** |
| `tests/unit/fx.test.js` | `spawnSlash` 预设列表/渲染、`spawnHitSpark` 粒子数、`spawnReviveBurst` 上限、maxParticles 硬上限 | 既有预设测试保持；新增 `skill_whirl/skill_lance`（若以 slash 预设实现）、`spawnLanceLine/spawnWhirlRing/spawnExecBurst/spawnRekindleRing/spawnWarmthPulse` 的计数/寿命/上限/清理/假 ctx 不抛错；若强化 `spawnHitSpark` 暴击星爆导致数量变化，更新对应粒子数断言；所有新特效 ≤ `maxParticles` 且 `update(5)` 清空 |
| `tests/unit/save-progression.test.js` | `defaultSave` 完整结构/`version`、`normalizeSave` 字段、`unlockedSkills`、`ads`、`Progression` 最终 4 技能 3 被动、解锁顺序 | 1) 默认存档更新为 v2 结构（含新 ads/stats 字段）；2) `migrateSaveV1` 测试：真实 v1 存档 fixture（4 技能、旧 ads 字段、旧 stats）→ v2，技能保留、新字段填默认、`firstLaunchAt` 迁移为 createdAt/0、冷却/计数映射；3) `normalizeAds` 新字段 clamp；4) `Progression`：6 技能、`metric` 解锁条件（kills/maxCombo）、旧档补发新技能、广告计数仍不参与解锁/加成、淬火不变；5) 版本断言更新；6) 端到端保存/读回含新字段 |
| 新增 `tests/unit/input.test.js`（建议） | — | 假 DOM/假 zone/base/knob：pointerdown 浮动/固定底座、pointermove 死区/模拟量、pointerup/cancel/lostpointercapture/blur/`releaseAll` 回中、`setEnabled(false)` 归零、多点触控（摇杆 pointer + 技能 pointer 并发）、键盘优先/合成、`CONFIG.skills[*].key` 派生 6 技能映射、`setVirtualAxis` |

### 3.2 新增单测清单（补充）

- `tests/unit/ads.test.js`（扩展）：上述 TapTap/AdPolicy/FSM 新用例。
- `tests/unit/input.test.js`：摇杆与键位。
- `tests/unit/combat.test.js`（扩展）：新技能/爽感/重燃/祝祷/燃烧/余温/处决/击杀回复/连击增伤。
- `tests/unit/save-progression.test.js`（扩展）：v1→v2 迁移、旧档补发新技能。
- `tests/unit/fx.test.js`（扩展）：新特效与粒子上限。
- `tests/unit/boss-ai.test.js`（扩展）：config→BossAI 配置传递与一致性。

### 3.3 模拟通关脚本 `tests/qa/sim-playthrough.js` + `tests/qa/bot-core.js` 适配

- `FakeInput`：
  - 保留 `consume/isDown/axis/pressVirtual/setVirtualDown/clear`；`axis()` 支持 `left/right` 数字量与 `axisValue` 模拟量；Bot 仍可输出 left/right 布尔；另加 `--joystick` 模式用模拟量验证（或 `setVirtualAxis`）。
- `bot-core.js`：
  - 去掉硬编码成本 `DODGE_COST=18`、reserve `17`、`stamina >= 22+8`、`p.hp/p.maxHp <= 0.6` 等，改为读 `AV.CONFIG`（`player.dodge.cost`、`skills[*].stamina`、`attacks.heavy.stamina`、回血阈值可配置）。
  - 技能优先级/可用判断改为读 `skillOrder` 与 `cfg.skills[id]`，加入 `flame_whirl`（近身多敌/包围）、`fire_lance`（中距离/直线多敌）决策；`iframeSkill` 备选列表动态化（按 `skills` 顺序/冷却/精力）。
  - 多段技能施放期间不重复点；燃烧/余温无需特殊处理；死亡回祭坛逻辑保留。
- `sim-playthrough.js`：
  - 期望结果从「4 技能全解锁、0 死亡」改为「无广告 `victory:true`、死亡 0–2 次、6 技能解锁（`finale` 在击败 Boss 后由解锁揭示/ `progress.bossDefeated` 后可用）、bossDefeated=true、adRevives=0」；
  - 日志保留；输出增加 `skills/deaths/rekindles/adBlessings/executions`；
  - 记录 `simTime` 核对 30–45 分钟通关目标是否合理（模拟倍速时间与真实操作时间换算口径注明）；
  - 广告复活/重燃路径由单测 + E2E（fake `window.tap`）覆盖，不混入无广告通关基线。

### 3.4 E2E / 布局 / 性能 / 商店包

| 脚本 | 影响与更新 |
|---|---|
| `tests/e2e/run-e2e.js`（28 项） | 断言与选择器更新：`.move-pad/.move-btn` → 摇杆 zone/底座/摇杆头；技能按钮 4→6；触屏不再有 `.keycap`；文案「四式」→「六式」；广告流程 180s/每周期1/每局2 → 新策略；复活 50%/1.5s → 60%/2s + 重燃文案；死亡页新元素/文案；教学按触屏/桌面文案；`AshenVow` 状态新增字段。保留全部 28 项覆盖面并新增摇杆/新技能项 |
| `tests/e2e/ad-flows.js`（4 场景 78 checks） | 重写为准 v1.1 广告回归（或新增 `tests/e2e/ad-v11-flows.js` 并保留旧文件不跑）：fake `window.tap` 注入（CDP `Page.addScriptToEvaluateOnNewDocument` 在页面加载前设置 `window.tap`，等价宿主注入）；场景：①同意 → 60s 静默（推进/注入时钟）→ 死亡 → 观看 → 普通复活 60%/2s → 第 3 次倒下重燃满血/2.5s/清弹幕/Boss 保留血量阶段 → 频率/冷却/Boss 2 次/run 5 次；② `isEnded=false`/`onClose` 缺参 → 不发奖不扣次数；③ `load` reject / `show` reject / `onError` / 超时 → 降级回死亡页可继续；④ `window.tap` 缺失 → 入口隐藏/正常回祭坛通关；⑤ 拒绝同意 → 0 create/load/show、入口隐藏；⑥ 祭坛祝祷：可领/已领/休息刷新/增伤生效/冷却；⑦ 撤回同意（隐私面板停用）→ 销毁实例、入口隐藏；⑧ 守护余火 2 次/run 与余火堆语义 |
| `tests/e2e/playthrough.js` | 通过真实 UI + Bot 决策通关：更新解锁预期（flame_whirl/fire_lance 早期解锁动画与名称）、死亡/回祭坛 UI、新技能释放；增加/替换移动端 844×390 真实触摸摇杆驱动场景（touch drag → move / release → stop / 多点触控移动+技能），桌面键盘仍可通关；断言无广告 victory、死亡次数 0–2（或 PRD 目标） |
| `tests/e2e/layout-audit.js` | 三档 1280×720 / 844×390 / 667×375：更新选择器（joystick zone/base/knob、action-cluster、light-btn、heavy/dodge/parry、skill-cluster 6 个 skill-btn、heal、interact、death/rekindle 区、bonfire blessing、同意/隐私/教学）；断言：无溢出、无重叠（摇杆/动作/战技/HUD/中央 55% 视野）、触控目标 ≥44–48px、普攻主键 ≥1.4×、触屏无 `.keycap`、摇杆可交互区域不被 HUD 拦截 |
| `tests/e2e/perf-mobile.js` | 更新触屏操作路径与按钮选择器；新增性能场景：6 技能循环（`flame_whirl` 多段 + `fire_lance` 多敌 + 燃烧 + 重燃火环）+ Boss P2；记录 844×390 dpr2 与 1280×720 FPS/帧耗时/bootMs，基线不劣化（目标 ≥55–60fps，记录真实值）；验证 `maxParticles` 上限与降级；竖屏 gate 保留 |
| 新增 `tests/e2e/store-v11-smoke.js` | 针对 `release/taptap-v1.1/ashen-vow`：① 文件/包校验：zip 顶层单目录、sha256/字节/文件数与 `build-info.json` 一致、无 `mock-ad.js`、无 `MockAdService/本地测试/测试占位/AV_STORE_RELEASE_QA/window.AshenVow/10 秒`；② 无 QA 句柄真实点击开局/教学/死亡只显示放弃回祭坛（无 `window.tap` 时广告入口隐藏）；③ 临时副本注入 QA 句柄：storeRelease=true、provider 按 tap 能力判定、设置无 Mock 下拉、同意弹窗出现、拒绝同意 0 广告入口；④ 临时副本 + fake `window.tap`：同意 → 死亡 → 广告复活（isEnded=true）→ isEnded=false 不发奖 → 祭坛祝祷；⑤ 全程无外网请求、无页面/console 错误；⑥ `release/taptap-store/` 归档 zip hash 与关键文件未被改动（`--check-archive`） |
| `tests/e2e/store-smoke.js`（旧） | 继续指向冻结归档 `release/taptap-store/ashen-vow`，预期保持 19/19 通过（不动归档即不受源码影响）；不改成 v1.1 语义，避免误伤历史回归 |
| 其他 | `tests/e2e/smoke.js`、`tests/qa/qa-helpers.js`、`qa-run-playthrough.js`、`qa-ad-policy.js`、`sim-probe.js` 中如有旧 4 技能/180s/50% 复活/选择器假设需同步排查（`grep "180\|/ 2\|perRun\|move-pad\|skill-bar\|50%\|1.5"`） |

### 3.5 验收命令矩阵（与 Lead 计划 §4 对应）

| 验收项 | 命令 / 证据 |
|---|---|
| 单测全绿 | `cd games/ashen-vow && node --test tests/unit/*.test.js`（用例数将 >183，报告中写明新总数） |
| 无广告模拟通关 | `node tests/qa/sim-playthrough.js`（`victory:true`、死亡 0–2、解锁新技能） |
| 浏览器无广告通关 + 摇杆 | `node tests/e2e/playthrough.js 1280 720 0`、`node tests/e2e/playthrough.js 844 390 1`、摇杆专项 E2E |
| 广告全流程（fake `window.tap`） | `node tests/e2e/ad-v11-flows.js`（或 run-e2e 内对应项） |
| 布局/触控 | `node tests/e2e/layout-audit.js`（三档） |
| 性能 | `node tests/e2e/perf-mobile.js`（记录真实 fps/帧耗时，不劣化） |
| 商店候选包 | `node scripts/build-taptap-v1.1-package.js --check-archive` + `node tests/e2e/store-v11-smoke.js` + 旧归档 hash 校验 |
| 旧归档未被覆盖 | zip SHA-256 = `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962` |

---

## 4. 风险与取舍

### 4.1 性能（粒子 / 6 技能按钮 / 摇杆多点触控）

- **6 技能 + 摇杆 = DOM 层更重**：所有触屏区在 `#touch-controls` 内，保留 `pointer-events:none` 容器 + 子元素 `auto`；避免每帧读写布局；摇杆头只改 `transform`；`backdrop-filter: blur(2px)` 在 6+ 按钮上移动端成本偏高——建议保留在少量主要按钮或去掉，改用半透明底色 + 边框（视觉差异小，可降 GPU 合成开销）。
- **HUD 每帧 `querySelector('.skill-cd')`/`.cd-mask`**：6 按钮 × 2 次/帧的 DOM 查询与 class 操作需缓存元素引用（在 `cacheEls` 构建 `skillButtonRefs`），并只在数值变化时写 `textContent`/style（`_lastHud` 模式）；冷却环用 CSS 变量 `--cd-progress` 更新。
- **粒子峰值**：`FXSystem` 默认 `maxParticles=480`，`MAX_SLASHES=96` 等已有硬上限；`flame_whirl` 多段 AOE（每段一 slash + 粒子）+ `fire_lance` 火线 + 燃烧跳火星 + 击杀余烬吸取 + 处决可能叠加。取舍：
  - 新特效全部走既有动态池与上限，不新增长驻粒子；
  - 多段技能每段粒子数压小、寿命短（0.25–0.35s），避免一次技能吃满预算；
  - perf 脚本增加「3 敌 + flame_whirl + fire_lance + Boss P2 + 击杀吸取」最坏场景，若 844×390 dpr2 低于基线，则降低 `spawnEmbers/sparks` 数量或按设备能力降低 `maxParticles`（保持视觉可辨）；
  - 重燃清屏火环用短寿命冲击环+闪屏，不做持续全屏粒子。
- **多点触控**：iOS Safari 的 Pointer Events + `setPointerCapture` 在 `pointercancel`（系统手势/通知）下必须回中；使用 `touch-action:none` 防止滚动/双击缩放；`contextmenu` 阻止；页面失焦/切后台/暂停/弹窗必须 `releaseAll()`，防止“角色自己走”。
- **摇杆/按钮重叠**：需 layout-audit 用真实 bounding rect + `elementFromPoint` 验证；中央 55% 视野不放按钮；安全区 `var(--safe-*)` 适配刘海/圆角；667×375 最窄屏优先压缩按钮间距而不是缩小到 <44px（6 技能可两排 3 列或横向滚动/翻页，UED 选定）。

### 4.2 旧存档迁移

- 保留同一 localStorage key；`SAVE_VERSION=2` + `migrateSaveV1`；单测覆盖真实 v1 fixture 与脏数据；`normalizeSave` 永不抛错。
- `firstLaunchAt`：新档首启写 now；旧档迁移用 `createdAt`/0（避免老玩家被 60s 静默挡住广告入口）。
- 旧 `ads` 字段清理/映射，旧 `checkpointCycleRevives/bossReviveUsed` 不再影响新策略；`unlockedSkills` 旧 4 个保留；新技能按已有 `kills/maxCombo` 由 `refreshUnlocks` 补发（可能上线后首次操作即弹解锁揭示，属预期；需与 PM 确认旧玩家是否接受“自动补发”而不是要求新条件从头再来）。
- 广告计数随存档持久化（`runDeaths/runRevives/runDropProtects/blessingCycleId/bossRevives`）以防水刷新绕过；`beginJourney('new')` 重置 run 级计数但保留 `lastRequestAt` 冷却；`restAtCheckpoint` 只重置周期级（`bossRevives`、祝祷由 cycle 失效），不重置 run 级。

### 4.3 真实广告无法本机验证的边界

- 本机只能做：单测 fake SDK、E2E fake `window.tap`（注入时机、单例、isEnded、onError、超时、destroy）、静态包检查；**不能验证**真实 TapTap 宿主的填充率、真实广告时长、`onClose` 行为（iOS/Android 差异）、`destroy()` 支持、平台广告位/财务开通状态、真实网络/隐私合规处理。必须在交付说明中如实标注：
  - 真实宿主联调需 owner/运营开通 app 1187769 小游戏广告能力，并在 TapTap 客户端/PC 宿主用开发版/测试版验证（记录版本号/截图/日志）；
  - 若 TapTap 宿主接口与预期有差异（如 `isEnded` 类型、`createRewardedVideoAd` 参数或 `load` 行为），适配层需在真机联调后微调；代码已做防御（live capability 检测、无效实例不缓存、严格 isEnded、错误码归一、3s 启动超时 + 120s 关闭兜底、单次结算）。
- 商店包在 `window.tap` 缺失（普通浏览器或平台未开通）时：不展示广告入口、不创建实例、不发起请求，游戏可完整无广告通关——这是可验证的降级路径（store-v11-smoke 无宿主场景）。

### 4.4 平台广告未开通时的降级

- `TapTapAdService.isAvailable()` 实时检测 `window.tap.createRewardedVideoAd`，不缓存旧值；缺失 → 所有广告入口隐藏（死亡页只保留「放弃并回祭坛」，祭坛隐藏祝祷按钮），隐私面板仍可查看/更改同意但说明“当前环境未检测到 TapTap 激励视频能力，游戏可无广告完整游玩”；不报错、不阻塞、不出现 Mock。
- 平台能力存在但广告加载失败/无填充/超时：`onAdSettled` fail 回死亡/祭坛界面并提示 `labels.unavailable`；仅 `beginRequest` 已记的冷却生效，不扣复活/守护/祝祷次数、不扣资源、不发假奖；死亡页仍可免费回祭坛。
- 首启 60s 静默期间：入口隐藏（不显示倒计时/不可点），60s 后自然出现；冷却中：按钮置灰 + 剩余秒数/Toast（按法务/PM 最终口径；若采用消消星球“仅冷却置灰”规则，则其他拒绝原因用隐藏）。
- 商店版对旧 `AV_STORE_RELEASE` 语义的变更：旧归档包不重建，旧 `store-smoke` 仍测旧包；v1.1 新构建脚本 + 新 smoke 验证新语义，避免把旧包“更新”成广告版（审核中版本 908896 不受影响）。

### 4.5 其他取舍

- **不引入构建器/依赖**：继续保持 classic script，避免打包链路风险与审核包不可复现；代价是需手动维护加载顺序与文件清单（商店构建排除 `mock-ad.js` 即可）。
- **`window.AshenVow` 调试句柄**：开发保留、商店构建剥离；QA 商店 E2E 用临时副本注入（与现有 `store-smoke` 模式一致）。
- **新旧文案/整块替换**：v1.1 建议源码直接更新为法务定稿，构建脚本不再做大量字符串替换（旧脚本做法脆弱，一改 HTML 即抛错）；如法务文档后续变更，以 `privacy-text.js` 单一来源 + UI 渲染减少三处同步。
- **Boss 数值双份配置**：`CONFIG.enemies.boss.attacks`（帧数据）与 `boss-ai.js` 默认表历史上是两份；本方案改为 `boss.ai` 传入 BossAI 并加一致性单测，避免调难度漏改一处；若工期紧可先同步改两处并加校验测试（但务必避免只改一处）。
- **测试并发**：E2E 使用固定 debug/http 端口，不能并行跑；实现/QA 串行执行或使用不同端口参数；旧 `store-smoke` 与新 `store-v11-smoke` 也需各自端口。

---

## 5. 建议实现顺序（4 阶段）

> 遵循 Lead 计划：「先操作与爽感 → 技能/特效 → 广告/打包 → 测试」；每阶段可独立自测 + 小步提交。

### Phase 1 · 操作与爽感基线（先跑起来、手感对）

1. `config.js`：玩家/敌人/Boss 难度、6 技能数据结构、连击档位/击杀回复/处决/余温/祝祷配置（先按本文建议默认；PRD 到齐后一次性回填）。
2. `storage.js` v2 迁移 + `save-progression.test.js` 迁移用例（先保住老档）。
3. `input.js` 摇杆 + 键位派生 + 单测；`index.html` 触屏结构 + `css/style.css` 摇杆/6 按钮/响应式（先按 UED 草稿坐标，UED 最终坐标到手再调）。
4. `player.js` 6 技能基础逻辑 + `game.js` 连击增伤/击杀回复/处决/余温/燃烧 + `enemies.js` 燃烧/难度配置化 + `progression.js` metric 解锁。
5. `ui.js` HUD 6 按钮/触屏文案/教学分流 + `bot-core/sim-playthrough` 适配。
6. 自测：单测（combat/save/input）→ `sim-playthrough` 无广告通关（死亡 0–2、新技能解锁）→ 桌面键盘 + 移动端摇杆快速验证。
   - 交付：操作与爽感可用、旧档可迁移、基线通关跑通。

### Phase 2 · 技能表现与特效

1. `fx.js`：新 slash 预设/火线/火环/处决/暴击星爆/击杀吸取/余温/重燃特效 + 上限/清理；`pixel-art.js` 新技能姿态/余温/祝祷/重燃；`renderer.js` 接入；`audio.js` 新 SFX。
2. `game.js`/`player.js` 接入全套 spawn/sfx/慢动作/震屏/顿帧；普攻三连差异化、击杀/闪避/弹反/Boss 转场强化。
3. `fx.test.js` 补齐；跑 `perf-mobile` 初测最坏场景粒子/FPS，超预算即回收粒子。
   - 交付：6 技能与反馈表现完整、指标达标。

### Phase 3 · 广告与打包

1. `ads.js` 重写 `TapTapAdService`（`window.tap` 单例/超时/严格 isEnded/错误码/destroy）+ `mock-ad.js` 拆分 + `createAdService` 隔离 + `AdPolicy` 三 点位新规则。
2. `revive-fsm.js` 祝祷支线；`ui.js` 同意/隐私/死亡页重燃态/祝祷入口/设置/清档/文案（法务定稿到位后替换）；`game.js` 重燃/祝祷/广告计数落地；`main.js` 句柄隔离。
3. `scripts/build-taptap-v1.1-package.js` + 冻结旧脚本保护；构建 `release/taptap-v1.1/` 候选包并校验旧归档 hash。
4. 单测（ads/fsm）+ fake `window.tap` 广告 E2E + `store-v11-smoke`。
   - 交付：真实宿主适配代码、三 点位与重燃流程、无 Mock 商店候选包。

### Phase 4 · 全量测试与收口

1. 更新全部 E2E（`run-e2e`/`playthrough`/`ad-v11-flows`/`layout-audit`/`perf-mobile`）与 `qa-*` 辅助脚本；修复回归。
2. 全套命令串行跑：单测 → sim → e2e → layout → perf → store-v11 smoke + 旧 store-smoke + 旧归档 hash 校验。
3. 写 Wave2 实现报告 `docs/v1.1/06-implementation.md`（含变更清单、真实测试结果/命令/退出码、包体 sha256/大小/文件数、未验证边界、遗留风险）；commit（前缀「研发:」）并 `pull --rebase` 后 push，`git ls-remote` 核实；交接 QA。
   - 交付：候选包 + 全套证据 + 实现报告。

---

## 6. 待与 Wave1 文档对齐 / 可能冲突点（实现前逐条确认）

| # | 事项 | 当前方案建议 | 可能冲突/需确认方 |
|---|---|---|---|
| 1 | 具体数值（血量/伤害/冷却/药瓶/窗口/Boss 二阶段） | 本文占位；以 `01-prd.md` 为准 | PM；落地时统一回填 `config.js`，测试读配置 |
| 2 | 摇杆浮动 vs 固定、DOM id、三档坐标、6 技能布局形态 | 本文建议 `#joystick-zone/base/knob`、`#action-cluster`、`#skill-cluster`；浮动左半屏 | UED `02-ued-mobile-controls.md` 若用不同 id/坐标，以 UED 为准并同步 E2E 选择器 |
| 3 | 新技能解锁条件（flame_whirl/fire_lance）与“首次休息 vs 首次击杀 vs 死亡” | `metric kills>=1` / `metric maxCombo>=5`（或 achievement `first_blood`） | PM 明确 `metric` 与触发时机；旧档是否自动补发需确认 |
| 4 | 「累计第 3 次倒下」统计窗口 | 建议**每局旅程累计**（`ads.runDeaths`，`beginJourney('new')`/NG+ 重置，死亡持久化防刷新绕过） | PM/法务：若要求“每祭坛周期”或“累计整个存档”，需改计数键与重置点；若按全局累计会让老玩家永久重燃，建议不采用 |
| 5 | 连击计数口径 | 现在每次命中 `_addCombo()`（多段 AOE/多敌会快速涨连击） | PM/UED：`flame_whirl` 3 段×N 敌是否都算连击、击杀回复/增伤是否受此影响；需定“按命中/按敌/每技能一次” |
| 6 | 广告频控、冷却、Boss 次数、drop_protect 次数、首启 60s、隐藏 vs 置灰规则 | 本文建议 5/2/2/1、20s、60s；同意/能力/首启/超限隐藏，冷却置灰 | PM `01-prd` + 法务 `04-compliance-ads` 定稿；若要求“连续失败 2 次/2004/2005 置灰 Toast”需扩展 AdPolicy 失败计数 |
| 7 | 广告文案（同意弹窗/隐私全文/商店 README/死亡与祝祷按钮/credits） | 建议抽 `privacy-text.js` 单一来源 | 法务 `04-compliance-ads.md` 逐字定稿优先；同意存储键沿用 `ashen_vow_consent_v1`（`granted/declined`）；若法务改为消消星球式 `{version,choice,at}` 需扩 `normalizeSave` 迁移 |
| 8 | 祭坛祝祷奖励形态（伤害 +15% vs 回药/护盾）与实现方式 | 建议临时增伤 `CONFIG.ads.blessing.damageMul`，持续到下次休息（`blessingCycleId === checkpointCycleId`） | PM/美术：若为回药/护盾需改 `Player`/`Game` 状态与 UI 提示 |
| 9 | Boss 难度参数位置 | 建议 `CONFIG.enemies.boss.ai` 传入 BossAI，保留 `boss-ai.js` 默认值 | PM 若要调二阶段阈值/出招权重，确认放 config；避免只改 `boss-ai.js` 默认导致与 `enemies.boss.attacks` 漂移 |
| 10 | 特效色值/形态/粒子预算/音效 | 本文占位（`03-art-vfx.md` 为准） | 美术文档可能给出更复杂特效；若超出粒子/帧率预算，以 perf 实测为准裁剪（记录取舍） |
| 11 | 商店页截图/视频/商店文案/隐私声明更新 | 本轮只出候选包，不重拍/不上传/不提审 | 运营 `05-ops-ads-plan` + 法务 + owner：素材重拍与平台广告开通/隐私声明更新是平台侧动作 |
| 12 | 旧 `release/taptap-store` 与旧脚本 | 冻结不重建；新脚本写 `release/taptap-v1.1` | 全员注意：**不要运行旧 `build-store-package.js`**（会先删归档目录）；Wave2 建议加保护 |
| 13 | 键盘新技能键位（Q/E/R/F 之外 2 个） | 建议 `Digit1`/`Digit2`（UED/PM 可改 `G/V`） | UED 规范 & 键盘操作说明；`input.js` 从 config 派生即可 |
| 14 | 旧 E2E/QA 脚本与 `store-smoke` 口径 | 旧 `store-smoke` 保留测旧归档；v1.1 新建 `store-v11-smoke` 与 `ad-v11-flows` | QA `07-qa-plan.md` 若统一重写 `run-e2e`，与其对齐脚本命名与证据路径 |

---

## 7. 附：关键流程时序（实现对照）

### 7.1 死亡 → 复活 / 重燃

```
Player.hp<=0 → Game.enemyStrike/Player.receiveAttack → Game.handlePlayerDeath()
  ├─ ads.runDeaths++；pendingDeath={x, carriedSouls, oldCorpse, newCorpse, bossActive, rekindle: runDeaths>=3}
  ├─ progress.corpse=newCorpse; progress.souls=0; saveProgress('death'); emit('death')
UI.onDeath(payload)
  ├─ mode='dead'; game.paused=true; fsm.die(pd); 显示 #screen-death；450ms is-arming 防误触
  └─ updateDeathScreen(true)：getAdStatus('revive'/'drop_protect') → 隐藏/禁用/可点；重燃文案；埋点 ad_offer_show
点击 #btn-revive（armed && 可点）
  ├─ game.beginAdRequest('revive') → AdPolicy.canRequest + 写 lastRequestAt；fsm.beginAd('revive'); adBusy=true
  ├─ adService.showRewarded('revive',{onSuccess,onFail,onCancel})（TapTap: create({}).load().show(); onClose 仅 isEnded===true）
  └─ onAdSettled
       ├─ success：fsm.adSuccess → game.reviveFromDeath()（重燃: 满血/满精力/2.5s 无敌/清弹幕落火；普通: 60%/2s；Boss 保留血量阶段；余火回滚；applyReviveSuccess 计数）→ fsm.respawnComplete → finishDeathResume + Toast
       ├─ fail/cancel：fsm.adFail/adCancel → 回死亡页，提示，不扣次数/资源
       └─ 兜底异常：fallbackToCheckpoint → game.returnToCheckpoint('fallback')
点击 #btn-give-up → fsm.chooseCheckpoint → game.returnToCheckpoint('give_up')（保留新余火堆）→ respawnComplete
```

### 7.2 祭坛祝祷

```
handleInteract(bonfire) → openOverlay('bonfire') → populateBonfire(index)
  ├─ getAdStatus('altar_blessing')：hidden(未同意/无 window.tap/首启 60s/本周期已领) 或 disabled(冷却) 或可点
点击 #btn-blessing（mode=paused, overlay=bonfire, !adBusy）
  ├─ game.beginAdRequest('altar_blessing') → fsm.beginBlessing() → 隐藏祭坛面板/触屏 → adService.showRewarded('altar_blessing')
  └─ onAdSettled
       ├─ success：fsm.blessingSuccess → game.applyBlessingReward()（ads.blessingCycleId=checkpointCycleId；增伤生效）→ 回祭坛面板/恢复游戏 + Toast
       └─ fail/cancel：fsm.blessingFail/blessingCancel → 回祭坛面板提示；不扣次数
休息 restAtCheckpoint → checkpointCycleId++ → 旧祝祷自动失效；bossRevives=0；runRevives 保留
```

### 7.3 广告适配器请求生命周期（TapTap）

```
UI 检查 consent==='granted' && 宿主能力（实时 window.tap）&& getAdStatus(placement).ok && !adBusy
  → showRewarded(placement, handlers)
     ├─ 已有在途请求 → 异步 onFail(BUSY)
     ├─ ensureAd(): tap.createRewardedVideoAd({}) 单例；校验 load/show；绑定 onError/onClose/onLoad
     ├─ 启动 3s 超时（覆盖 create/load/show）
     ├─ ad.load() → then → ad.show() → displayed=true；清启动计时；设 120s 关闭兜底
     ├─ onClose(res): res.isEnded === true → onSuccess；否则 onCancel
     ├─ onError(err): onFail（错误码 Number(err.errCode ?? err.errno) 归一）
     └─ 任一路径恰好结算一次、清定时器、Promise resolve；不 reject，不伪造成功
撤回同意/清档/离开 → dispose：在途按取消结算 + 调宿主实例 destroy（若存在）
```

---

*本文件为 Wave 0 技术准备产出，仅用于指导 Wave 2 实现；所有未验证项（真实 TapTap 宿主/真机/平台开通）已在 §4.3–4.4 如实标注，不以本机 Mock/fake 结果冒充真实广告验证。*

---

## 8. Wave1 文档落盘后的对齐注记（PRD / 美术 / 法务 / 运营；覆盖前文占位）

> 本节写于初稿之后（同日），用于把已落盘的 Wave1 文档定稿回填到方案中。**与 §0–§7 占位冲突处，以本节与 Wave1 文档原文为准**；前文保留作设计推演、备选方案与测试影响分析。`02-ued-mobile-controls.md` 尚未落盘，其相关占位（DOM id/坐标/尺寸/隐藏禁用呈现）仍待回填（见 §8.5 C7）。

### 8.1 `01-prd.md` 定稿要点（覆盖前文占位）

| 主题 | 前文占位 | PRD 定稿（实现按此） |
|---|---|---|
| 玩家基础数值 | 建议默认 | `maxHp 120`、`maxStamina 110`、`staminaRegen 28`、`staminaRegenDelay 0.45`、`speed 104`、`flasks 4`、`flaskHeal 50`、`flaskUseTime 0.45`、`flaskMoveFactor 0.55`、`hurtInvuln 0.60`、`hitstun 0.20`、`knockback 13`、`parryWindow 0.20`、`blockDamageMul 0.15`、`blockStaminaMul 0.75`、`guardBreakStun 0.50`、`reviveInvuln 2.0`、`attackBuffer 0.25`、`crit {chance:0.18, multiplier:1.65}`；`dodge {cost:14, speed:244, duration:0.30, iframeStart:0.02, iframeEnd:0.24, cooldown:0.08, perfectRefund:8, perfectBuff:0.35, perfectBuffDuration:1.8}`；`combo.window 3.0` |
| 击杀回复 | `killHeal` 建议结构 | 改为 `player.onKill = { normal:{hpPct:0.05,stamina:8}, elite:{hpPct:0.12,stamina:15}, boss:{hpPct:0.20,stamina:25} }`；血量回复 `Math.ceil(maxHp * hpPct)` 最小 1、经 `Player.heal(amount)` 夹取；精力上限夹取；不补药瓶/无护盾；每次击杀 1 次；燃烧/反伤击杀照常触发（§3.1） |
| 连击增伤 | `combo.tiers` 建议值 | 3 / 5 / 10 连 → **+8% / +15% / +25%**（≥10 封顶）；每次对敌伤害实例 +1（普攻/重击/技能每段每目标/反射火弹），受击**不清零**；伤害公式统一按 PRD §3.2（`tempBonus` 加算：反击窗口 0.50 + 完美闪避 0.35 + 余温反击 0.15 + 祭坛祝祷 0.15；`breakMul 1.35`；灼烧不吃连击/破防/暴击） |
| 破防/处决 | `execute` 建议结构 | `player.execute = { breakDamageMul:1.35, executeHpPct:0.15, executeNonBossOnly:true, executeHitstopMs:140, executeShake:0.9, executeSlowmo:0.12 }`；敌人处于破防态（`poisebreak`）时玩家直接伤害 ×1.35（含 Boss）；**非 Boss** 处于破防且 `hp/maxHp <= 0.15` 时下一次直接命中**直接击杀**（不看原始伤害、无视暴击、显示剩余生命并标注「处决」），Boss 不可处决；处决照常余火入账/击杀回复/连击 +1（§3.3） |
| 余火余温 | 仅减伤建议 | `player.emberWarmth = { duration:2.5, damageTakenMul:0.8, counterDamageMul:0.15 }`；受实际伤害（含 `guardBroken`/格挡削血，未死亡）触发 2.5s：后续伤害 ×0.8，下一次直接命中 ×1.15 并消耗（减伤保留）；不叠加、刷新计时；死亡/休息/回祭坛/新周目清除；当次受击不享受减伤（§3.4） |
| 6 技能配置 | 草案 | 按 PRD §2.1 定稿：`skillOrder = ['ember_slash','flame_whirl','fire_lance','shadow_raid','skyfall','finale']`；`ember_slash` 伤害 32 / 精力 18 / 冷却 5 / 范围 96 / `healStamina:6` / iframe 0.28；`flame_whirl` 2 段×20 / 精力 24 / 冷却 7 / `radius:74` / `shape:'aoe'` / iframe 0.32 / `hitInterval:0.18` / `firstHitAt:0.08` / 时长 `(hits-1)*hitInterval+0.10+recover` / 施放中不位移 / 解锁 `achievement:first_blood`；`fire_lance` 44 + 灼烧 / 精力 30 / 冷却 8 / `range:180, width:26, shape:'line'` / iframe 0.26 / `hitAt:0.10` / 时长 `0.14+recover` / 解锁 `achievement:combo_5` / `burn {tickInterval:0.5, tickDamage:3, duration:3, 不叠加重置}`；`shadow_raid` 3×14 / 精力 17 / 冷却 4.5 / 范围 108 / 突进 70 / iframe 0.42 / 末段慢动作 0.20；`skyfall` 56 / 精力 36 / 冷却 11 / 半径 88 / iframe 0.55；`finale` 4×21+54 / 精力 48 / 冷却 15 / 终段半径 102 / iframe 0.68 / 慢动作 0.26 |
| 技能命中判定 | 前文 `front` 复用 | **`fire_lance` 必须新增 `shape:'line'`**：敌人 hitbox 与从 `player.x` 沿 `facing` 延伸 `range=180`、半宽 `width/2=13` 的矩形相交即命中，不因首个敌人中断；穿透多目标逐一结算；`burn` 每 0.5s 扣 3（优先结算）不叠加可刷新；灼烧击杀照常入账与回复（PRD §2.1） |
| 解锁判定 | 新增 `metric` type | **无需新增 unlock type**：`flame_whirl` 走 `achievement:first_blood`，`fire_lance` 走新成就 `combo_5`（`{metric:'maxCombo', target:5, icon:'焰'}`）；`refreshUnlocks` 已有「先成就后技能」顺序，首次击杀/5 连同帧解锁；旧存档按已有 `kills/maxCombo` 下次刷新自动补发，旧 `unlockedSkills` 保留 |
| 成就/被动/淬火 | 未量化 | 成就 9→**10**（新增 `combo_5`「五连烈焰」）；`ember_heart` maxHp **+24**（120→144）；`counter_ember` 弹反回血 **8**（精力 10 不变）；`read_eye` 弹反窗口 +25%（0.20→0.25）、完美闪避额外返还 6（基础 8+6=**14**）；`upgrade` 每级 **+10 血 / +5% 伤害**（费用/等级/成就不变） |
| 死亡/重燃 | 建议 60%/2s、重燃 2.5s、`runDeaths` | 统计字段名 **`ads.deathsThisJourney`**（每次死亡 +1，仅新游戏 `beginJourney('new')`/新周目 `startNgPlus` 清零，死亡即 `saveProgress` 防刷新绕过）；`deathsThisJourney >= 3` 起每次复活升级为余火重燃：**回满 100% `maxHp` + 满精力 + 3.0s 无敌**；常规复活：`Math.ceil(maxHp*60%)` + 满精力 + 2.0s 无敌；两者均清敌方弹幕/落火/延迟伤害队列（`clearEnemyHazards`）、Boss 保留当前血量/阶段且 AI 停手（常规 1.5s / 重燃 2.0s 并清 `parryPressure`）、已击败小怪不重生、存活敌人重置警戒（1.5s/2.0s）、技能冷却清零、不补药瓶、余火堆回滚；重燃追加清屏火环演出 |
| 余火堆 | 旧堆覆盖 | `handlePlayerDeath`：本次未用 `drop_protect` 时新堆金额 = 携带余火 + 旧堆余火（位置=新死亡处）；携带 0 则旧堆原地保留；`world.corpseRadius: 46`；`drop_protect` 不合并：返还携带余火、旧堆保持原样、回祭坛满状态/Boss 重置 |
| 广告配置 | 前文建议结构/名称 | 按 PRD §5.4：`ads.cooldownMs 20000`、`firstLaunchDelayMs 60000`、`loadTimeoutMs 8000`、`armDelayMs 450`、`limits {perRun:5, perBoss:2, perCheckpoint:0(不限), perRunDropProtect:2, perCycleBlessing:1}`、`revive {hpRatio:0.6, invulnMs:2000, bossIdleMs:1500}`、`rekindle {afterDeaths:3, hpRatio:1.0, invulnMs:3000, bossIdleMs:2000, perBossExtra:1}`、`altarBlessing {damageMul:0.15, damageTakenMul:0.9, duration:'checkpointCycle'}`、`labels` 含 `noHost/cooldown/runLimit/bossLimit/dropLimit/blessingUsed` 等 |
| 广告持久化字段 | `runDeaths/bossRevives/blessingCycleId/...` | **按 PRD §5.1.11 命名**：`lastRequestAt`、`runRevives`、`bossReviveUsed`、`bossRekindleUsed`、`runDropProtects`、`checkpointBlessingUsed`、`deathsThisJourney`（可加 `bossFightId`； blessing 增益状态持久化）；重置点：新旅程清 `runRevives/runDropProtects/deathsThisJourney/checkpointBlessingUsed`（`lastRequestAt` 永不主动清零）；进入新 Boss 战/休息清 `bossReviveUsed/bossRekindleUsed`；`checkpointBlessingUsed` 仅休息/新旅程清零；`blessing` 在休息/give_up/新旅程清除、广告复活保留、刷新保留 |
| 广告权威判定 | 前文简化顺序 | 按 PRD §5.3：`revive` 顺序 consent→宿主/服务→首启 60s→重燃额外名额/Boss 名额→`runRevives<5`→Boss 常规 2 次（满且 `deathsThisJourney>=3 && bossRekindleUsed<perBossExtra` 放行重燃）→冷却 20s；Boss 战最多 3 次成功复活（2 常规+1 重燃）；`drop_protect`：carriedSouls>0、`runDropProtects<2`、冷却；`altar_blessing`：祭坛面板、`checkpointBlessingUsed<1`、冷却；`AdPolicy.canRequest(placement, adState, ctx)` 的 ctx 需覆盖 `{now, bossActive, carriedSouls, consent, hostAvailable, sessionUptimeMs/firstLaunchAt, deathsThisJourney, atAltarPanel, blessingActive}`（命名可调语义不可缺） |
| 广告加载超时 | 前文 3s（沿用消消星球） | PRD 定 `loadTimeoutMs: 8000`（覆盖 create/load/show 启动阶段）；保留 120s 关闭兜底；真机联调再评估（见 §8.5 C4） |
| 祭坛祝祷 | 仅增伤 +15% | 伤害 +15%（计入 `tempBonus` 加算）+ 受到伤害 ×0.9（-10%），持续到下次休息或死亡后放弃回祭坛；广告复活保留、刷新按存档保留；不影响永久属性/不补药瓶；`stats.adAltarBlessings+1`；不占 revive/drop 次数 |
| 解锁审计 | 保持不变 | `progression.js` 不读 `ads/consent`；新增单测把 ads 各字段设任意值验证解锁结果只取决于游戏内进度 |
| 验收/模拟目标 | 死亡 0–2、6 技能 | 无广告通关：人类 30–45 分钟、死亡 0–2；`sim-playthrough.js`：`victory=true`、**死亡 ≤2**、**11 击杀**、6 技能全解锁、`adRevives=0`；Boss 尝试 ≤4 次；单次无伤战斗 ≤35s；Boss 二阶段必须触发 |
| 可选 P1 | 未列 | `player.asylum = {enabledByDefault:false, damageTakenMul:0.75, staminaCostMul:0.85}`（`settings.asylum`）；工期允许再做、不阻塞验收；若做需按 PRD §3.6 验收 |

### 8.2 `03-art-vfx.md` 对齐

- **FX 接口命名以美术 §3.2 为准**（前文 §1.10 的方法名为占位）：新增 `spawnWheel(x,y,opts)`（火轮：外环 R56 整圆 4 层 + 内环 R34 反向 + 4 轮辐旋转；2 段错峰 0/0.18s）、`spawnBeam(x,y,len,dir,opts)`（贯日炎枪：长 180/宽 26 三层平行光束+枪尖+流动高光，新 `beams` 数组上限 16）、`spawnScorch` 扩展 `ringOnly`（环形焦痕）/`style:'shadow'`（紫黑影痕）、`spawnScorchLine`（细长金橙直线焦痕）、`spawnPulse/spawnBurstLines`（星爆/放射线）、`spawnRebirthNova(x,y,opts)`（余火重燃清屏：3 大地环+全圆环+3 火柱+爆发粒子）、`spawnBreakBurst/spawnExecute/spawnParryFlash/spawnCritBurst`、`spawnWarmthAura`；普攻预设新增 `light1/light2`（保留旧 `light/light3/skill_*` 默认值不动，避免破坏现有 `fx.test.js` 精确断言；若改 `light3` 需同步更新测试）；`fire_lance` 直线视觉严格长 180/宽 26；音效新增 `skill_whirl/skill_lance/meteor_fall/finale_hit/finale_burst`（另按美术 §3.6 参数实现）。
- **粒子预算与 LOD 按美术 §3.3–§4.3**：`maxParticles=480`（默认保持）；单次技能峰值预算：余烬斩 ≤34 / 炽焰回旋 ≤56 / 贯日炎枪 ≤44（多目标每多 1 个 +18，封顶 ≤80）/ 影袭 ≤30 / 天陨 ≤120 / 终式 ≤200（分 5 段，单帧新增 ≤85）；Boss 转场 ≤120、Boss 击杀 ≤220（分 3 拍单帧 ≤140）；余火重燃峰值 ≤212（单帧新增 ≤140）；`beams ≤16`、其余数组保持现有限额；新增 `fx.quality`（1.0/0.65/0.4）与 `fx.setQuality/getCounts`，按帧时间滑动窗口触发降级（档 A：粒子×0.65/max 320、层数≤3、残影≤12、重燃省聚火与弹幕火环；档 B：×0.4/max 200、残影≤8、无烟尘碎屑、重燃只保留 2 层大环+1 火柱+48 粒子），不降级 gameplay 数值/顿帧/慢动作/无敌帧/文字；`prefers-reduced-motion` 仅关缩放脉冲与闪屏强度。
- 世界层仍在 480–600×270 低分辨率离屏画布绘制，`844×390 dpr2` 与 `1280×720` 特效预算相同，但 perf 必须两视口都验。
- 死亡面板/重燃标识/广告标签/焚香祝祷/6 技能按钮视觉按美术 §5 实现（颜色 token 见 §0.1/§3.1；`flame_whirl` `#ff5a3c`、`fire_lance` `#fff0b3`）。

### 8.3 `04-compliance-ads.md` 对齐

- **同意存储键**：以独立 key **`ashen_vow_consent_v1`**（值仅 `granted` / `declined`，未决定不写入）为权威读取来源，可同步镜像进 `ashen_vow_save_v1.consent`；当前代码只在 `save.consent` 存同意，**需新增独立 key 读写与迁移兼容**（旧档缺省按未同意处理，下次启动重弹同意弹窗；见 §8.5 C6）。
- **同意弹窗**按法务 §4.1 逐字落地：两按钮等权、无预勾选/默认聚焦/默认同意；主按钮「同意并开启激励视频」、次按钮「仅游玩（不启用广告）」、附《隐私政策》全文链接/查看；拒绝后轻提示与「撤回广告同意」入口（隐私面板实时生效、释放实例、可重新开启）。
- **隐私与广告面板全文**用法务 §4.2《隐私政策 v1.0》全文（建议 `src/core/privacy-text.js` 单一来源，开发/商店构建共用；开发构建可角标「开发构建」但不得出现「本地测试广告占位/无广告/没有任何网络上传/纯前端单机原型」等冲突表述）；删除 `index.html`/`ui.js`/`config.credits` 中旧 Mock/无广告文案；**商店构建必须整段移除 `setting-ad-mode` 行（不是仅 CSS 隐藏）并校验不存在**（法务 §5.1/E 项）。
- **首启 60s**：法务 F6 要求持久化 `firstLaunchAt`，且「升级后首次启动同样适用」；未同意/拒绝/撤回/无宿主/首启 60s 内 0 创建/0 load/0 show/0 入口渲染；60s 内不显示倒计时催促。与 PRD §5.1.8 的「按会话计算」存在口径差异，见 §8.5 C1。
- **超时**：法务建议 3–8 秒无回调降级，PRD 定 `loadTimeoutMs: 8000`；按 8000 实现并配置化。
- **发奖/错误码**：`onClose` 严格 `res && res.isEnded === true`；错误码 `Number(err.errCode ?? err.errno)` 归一；`onError`/load/show 失败/超时/中途关闭/重复回调均失败/取消且幂等；撤回同意立即释放实例并停后续请求。
- **死亡/祭坛文案**按法务 §4.4 落地，但**数值必须与 config 同步**：法务 §4.4 重燃文案写「2.5 秒无敌」、footer 写「间隔不少于 15 秒」，而 PRD 定稿为 3.0s/20s（法务亦声明「以 PM 最终数值为准并同步改文案」）；实现按 PRD 数值并把文案改到一致后再交 QA（见 §8.5 C2/C3）。
- **商店发布门禁**：按法务 §5.1（移除 Mock/测试开关/旧 `tt` 适配；`ashen_vow_consent_v1` 键；首启 60s；商店包静态检查）与 §7 QA checklist A–F 验收；平台侧动作（app 1187769 广告能力开通、隐私声明更新、提审）由 owner 授权，不在本轮执行。
- 埋点/存储仅 `localStorage`（`ashen_vow_save_v1` / `ashen_vow_consent_v1` / `ashen_vow_analytics_v1` 及首启/广告计数），游戏本体 0 新增网络请求，广告请求仅由 `window.tap` 宿主组件在同意+主动点击后发起。

### 8.4 `05-ops-ads-plan.md` 对齐

- 运营文档只产出商店页文案/截图视频重拍建议/公告草稿/平台侧开通清单；**本轮不改已发布内容、不改 TapTap 后台、不覆盖审核中版本 908896、不上传/不提审/不发帖**；平台开通与财务/隐私声明更新为 owner 授权动作（见运营 §3）。
- 研发侧只需保证：广告三 点位与频控/文案与运营方案一致（`config.ads` 为唯一源），本地埋点事件含 `rekindle_success`、`altar_blessing_success` 等（运营 §5.2），不新增网络请求/个人信息采集。

### 8.5 与 Wave1 文档的冲突 / 需 lead 裁定（新增，实现前确认）

| # | 冲突/缺口 | 现状与影响 | 建议处理 |
|---|---|---|---|
| C1 | **首启 60s 口径**：PRD §5.1.8「按会话从本次应用启动起算，刷新即新会话重新计 60s」 vs 法务 F6/C8「持久化 `firstLaunchAt`，升级后首次启动同样适用，60s 内不可用」 | 差异仅在首 60s 内刷新/杀进程重开；若按会话，刷新可重置静默；若按持久化，仅首次安装/升级后首次启动有 60s 静默 | 建议按**法务更严口径**：持久化 `ads.firstLaunchAt`（缺失时首次启动写 now 并静默 60s），满足「首次启动起 60s」且升级用户同样适用；请 lead/PM/法务确认；实现用可注入时钟便于测试 |
| C2 | **重燃无敌时长**：Lead 计划 ≥2.5s、PRD/美术 3.0s、法务 §4.4 文案 2.5s | 数值与文案不一致易被 QA 判缺陷 | 按 PRD 3.0s 实现，并请法务把 §4.4 文案改为 3.0 秒（法务已声明以 PM/config 为准并同步文案） |
| C3 | **广告冷却**：PRD 20s、法务建议默认 15s（15–30s 区间） | 文案 footer/`cooldown` 提示需与 config 一致 | 按 PRD 20s 实现；法务 footer 中「15 秒」文案同步为 20 秒（或由 config 动态生成 footer） |
| C4 | **加载超时**：PRD `loadTimeoutMs: 8000`、消消星球验证版 3s、法务 3–8s | 超时过长会延长等待，过短可能误判慢网 | 按 PRD 8000ms 配置化实现，保留 120s close 兜底；真机联调后再评估是否调短 |
| C5 | **上限/冷却/无宿主 UI**：PRD §5.3 给出 runLimit/bossLimit/dropLimit/blessingUsed 原因提示，法务 C3 要求达到上限按钮**禁用并显示正确原因**；首启 60s 与未同意/无宿主为隐藏/禁用并说明 | 前文 §1.12 曾建议「次数用尽隐藏」，与 PRD/法务不一致 | 改为：首启 60s 隐藏入口+无文案；未同意/无宿主隐藏或禁用并说明（按 UED 定）；冷却与次数上限**按钮置灰+原因文案**（`labels`/PRD §5.3）；具体呈现等 `02-ued` 落盘对齐 |
| C6 | **同意存储键**：法务要求独立 `ashen_vow_consent_v1` 为权威（缺省按未同意，旧档不自动同意）；现码仅 `save.consent`（`ashen_vow_save_v1` 内） | 不实现独立键则不符合法务 A2/A3；直接以 `save.consent` 迁移会把旧档当已同意 | 新增 `ashen_vow_consent_v1` 读写：读取以该键为准，缺失视为未同意（重弹弹窗）；写入时同步 `save.consent`；测试覆盖旧档升级/隐私模式/localStorage 异常；`save.consent` 仅作镜像兼容 |
| C7 | **UED 文档未落盘**：`02-ued-mobile-controls.md` 缺失 | 摇杆浮动/固定、DOM id、三档坐标、6 技能布局、触控目标尺寸、隐藏/禁用呈现、按钮分组与文案位置均未定稿 | 实现前先读 UED 文档并回填本方案 §1.4–1.6 的 id/坐标/尺寸/选择器；先按本文占位结构开发骨架，UED 到手后一次调整 CSS 布局与 E2E 选择器；跟进 lead 获取 UED 落盘通知 |
| C8 | **字段/公式命名**：前文 `killHeal/execute/emberWarmth` 占位 vs PRD `player.onKill / player.execute / player.emberWarmth` 及伤害公式 §3.2 | 单测/配置命名不一致 | 以 PRD 字段名与公式为准（§8.1）；测试按 PRD §3/§6 数值断言 |
| C9 | **解锁 type**：前文新增 `metric` vs PRD「无需新增 unlock type，走 achievement（first_blood/combo_5）」 | 虽可兼容，但 PRD 明确不改 `conditionMet` | 按 PRD：不加 `metric` type，新增成就 `combo_5`，`flame_whirl/fire_lance` 走 `achievement`；测试断言首次击杀同帧解锁 `flame_whirl`、5 连解锁 `fire_lance`、旧档补发 |
| C10 | **`fire_lance` 判定**：前文复用 `front` vs PRD 新增 `shape:'line'`（矩形 180×26 与 hitbox 相交） | 复用 front 无法正确表达宽度/矩形判定与契约 | 实现 `resolvePlayerMelee` 的 `line` 分支并单测：多目标穿透、不因首目标中断、灼烧 tick 不吃连击/破防/暴击、不叠加重置、灼烧击杀入账与回复 |
| C11 | **Mock 拆分与单测 require**：前文建议拆 `mock-ad.js` vs 现有 `ads.test.js` 直接 require `ads.js` | 拆分后现有用例会找不到 `AV.MockAdService` | 同步改单测 require（加载 `ads.js` 后再加载 `mock-ad.js`），或测试显式注入；商店构建排除并断言 0 Mock 命中 |
| C12 | **Boss AI 双源参数**：PRD 要求调整 Boss 招式前摇/冷却/伤害与 `phase2CooldownScale`，并建议迁入 config；`boss-ai.js` 默认表与 `boss-ai.test.js` 硬编码默认值 | 只改 `config.enemies.boss.attacks` 或只改 `boss-ai.js` 都会漂移 | 按 §1.9 用 `config.enemies.boss.ai` 传入 BossAI，并同步更新/新增 parity 与默认表断言（PRD 明确：`boss-ai.test.js` 硬编码默认伤害/前摇/冷却断言必须随 PRD §1.4.2 更新） |
| C13 | **旧归档/旧构建脚本**：`release/taptap-store/`（审核中 908896）与旧 `build-store-package.js` 会删归档 stage | 改完 `index.html` 后运行旧脚本会先清空归档再抛错 | 冻结旧归档与旧脚本（加保护/停用）；新脚本只写 `release/taptap-v1.1/` 并带 `--check-archive` 校验旧 zip SHA-256（前文 §2.2 仍有效） |
| C14 | **法务文案清理 vs 开发版 Mock**：法务要求开发/商店构建都清理旧 Mock/「无广告」文案，商店构建必须整段移除设置测试行；开发构建保留 Mock 用于测试时不得让 Mock 字样进入正式文案（可由开发生成时注入/角标「开发构建」） | 若直接改源码文案可能影响旧 `store-smoke`（针对冻结归档，不受影响） | 源码文案统一为法务正式口径；开发构建如需 Mock 提示，仅由 `ui.js` 按 provider 动态角标；`store-v11-smoke` 静态断言商店包无 Mock/测试/「10 秒」/`window.AshenVow`/`AV_STORE_RELEASE_QA` |

---

*§8 为对已落盘 Wave1 文档的同步注记；待 `02-ued-mobile-controls.md` 落盘、以及 C1–C5/C7 经 lead/PM/法务确认后，进入 Wave 2 正式实现（按 §5 四阶段执行）。*
