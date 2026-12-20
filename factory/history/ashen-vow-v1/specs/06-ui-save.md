你是《烬誓 ASHEN VOW》项目的「UI/存档 Bot（本轮负责存档与成长纯逻辑）」。请实现本地存档与成长/解锁纯逻辑模块并写单元测试。**只允许修改下列文件**，不要改其他 Bot 或主控的文件，不要安装 npm 依赖。UI 界面本身由主控实现，你不需要写 DOM/CSS。

## 任务卡（先写进报告开头）
- 输入：`ashen-vow/src/config.js`（主控已写好，唯一数据源；先通读），本任务书。
- 输出：2 个源码文件 + 1 个单元测试文件 + 1 份报告。
- 修改文件范围（仅这 4 个文件）：
  1. `ashen-vow/src/core/storage.js`
  2. `ashen-vow/src/core/progression.js`
  3. `ashen-vow/tests/unit/save-progression.test.js`
  4. `ashen-vow/docs/bot-reports/06-ui-save.md`
- 接口依赖：`AV.CONFIG`（config.js，Node 测试里先 `require('../../src/config.js')`；浏览器由 index.html 先加载）。经典脚本 IIFE 挂 `globalThis.AV`，不要 `import/export`。
- 验收标准：`node --check` 通过；`node --test ashen-vow/tests/unit/save-progression.test.js` 全绿；纯逻辑、可注入时钟/存储；不虚构已接入真实后端/云存档（本地 localStorage 而已）。

## 一、`src/core/storage.js`
统一 `AV.CONFIG.saveKey`（`ashen_vow_save_v1`）。导出：

### 1. 存档结构与默认值
- `AV.defaultSave(now = 0)` → 返回**全新**默认存档对象（深拷贝、不共享引用）：
```js
{
  version: 1,
  createdAt: now, updatedAt: now,
  consent: null,                 // null | 'granted' | 'declined'
  progress: {
    started: false,              // 是否已点“踏入余烬”开始过旅程
    tutorialSeen: false,
    checkpointIndex: 0,          // 当前重生祭坛下标
    checkpointCycleId: 1,        // 每次在祭坛休息 +1
    bossDefeated: false,         // 当前周目 Boss 是否已击败
    ngPlus: 0,                   // 新周目数
    eliteDefeated: false,        // 灰铠哨兵是否已永久击败
    souls: 0,
    quenchLevel: 0,
    unlockedSkills: ['ember_slash'],
    unlockedPassives: [],
    achievements: {},            // { [achievementId]: true }
    milestones: { awaken: true },
    lore: [],                    // 已读碑文 id 数组
    corpse: null,                // null 或 { x, souls, zone }
    stats: {
      kills: 0, deaths: 0, rests: 0, parries: 0, perfectDodges: 0,
      maxCombo: 0, adRevives: 0, adDropProtects: 0, playTimeSec: 0,
      bossAttempts: 0, bossDefeats: 0, quenchCount: 0,
      totalSoulsEarned: 0, flasksUsed: 0, hitsTaken: 0
    }
  },
  ads: { lastRequestAt: 0, runRevives: 0, checkpointCycleRevives: 0, bossReviveUsed: 0 },
  settings: { sound: true, haptics: true, adSimMode: 'complete' }, // adSimMode: complete|fail|cancel
  meta: { sessions: 0, lastSessionAt: 0 }
}
```
- `AV.normalizeSave(raw, now = 0)`：把任意读入对象与默认存档深度合并并清洗：
  - 非对象/数组/null → 返回 `defaultSave(now)`。
  - 缺失字段补默认值；数字字段非法（NaN/负值/字符串）回退默认；`consent` 只允许 `null|'granted'|'declined'`；`adSimMode` 只允许 `'complete'|'fail'|'cancel'`；数组字段校验（`unlockedSkills` 只保留 config 中存在的技能 id 且至少包含 `ember_slash`；`unlockedPassives` 只保留合法被动；`lore` 只保留合法碑文 id；`achievements` 只保留值为 truthy 的合法成就 id 映射为 `true`）；`checkpointIndex` 限制在 config 祭坛数的合法下标；`quenchLevel` clamp 0..`upgrade.maxLevel`；`stats`/`ads` 计数为非负整数（`lastRequestAt` 非负数字）；`bossReviveUsed` 0/1 整数；`corpse` 合法则保留（x 数字、souls 正数、zone 字符串）否则 null。
  - 不得修改传入的 `raw`；不抛错。
  - `version` 固定为 1（未来可在此迁移）。
- `AV.Storage` 类：
  - 构造：`new Storage({ key = AV.CONFIG.saveKey, adapter, now = () => Date.now() } = {})`。
    - `adapter` 未传时尝试 `globalThis.localStorage`；访问可能抛 `SecurityError`，需 try/catch；不可用时用**内存适配器**兜底（`getItem/setItem/removeItem` 模拟），并令 `isAvailable()` 区分真实 localStorage 是否可用（内存降级时返回 false）。
    - 记录 `lastError`（字符串或 null）。
  - `load()`：读取 + `JSON.parse` + `AV.normalizeSave`；key 不存在返回 `null`；JSON 损坏/读取异常时设置 `lastError`（如 `'corrupt'`/`'unavailable'`）并返回 `null`，**不要抛错**。
  - `save(save)`：先 `normalizeSave`，设置 `updatedAt = this.now()`（`createdAt` 若为 0 也补上），写 JSON；成功返回 `true`；异常时设 `lastError` 并返回 `false`，不抛错。写入后 `save` 的 updatedAt 应同步更新。
  - `clear()`：移除存档，成功 true；异常/不可用返回 false（内存降级适配器也移除其内存值）。
  - `hasSave()`：存在有效（能 load 出非 null）存档。
  - `isAvailable()`：真实 localStorage 是否可用；`getAdapterName()` 返回 `'localStorage'|'memory'`。
  - 可选 `exportSave()` / `importSave(str)`（若实现需 normalize 并返回对象；可不做）。
- 注意：不要把存档数据写进其他 key；所有读写 try/catch。

## 二、`src/core/progression.js`
只做**游戏内成长**（技能、被动、成就、淬火），不涉及广告次数/冷却/付费。导出 `AV.Progression` 对象（方法如下），所有函数不触碰 DOM/localStorage，不依赖时间（除 `progress.achievements` 如需时间戳可由参数提供；统一存 `true` 即可）。

1. `createProgress(overrides = {})` → 返回一份新的 `progress` 结构（与 `defaultSave(0).progress` 一致），可用 overrides 浅合并/深合并 stats、覆盖字段；不要共享默认引用。
2. `buildMetrics(progress, extra = {})` → `{ kills, rests, perfectDodges, maxCombo, parries, eliteDefeated, bossDefeated, loreCount, quenchLevel, bossParryCount }`（数值来自 progress.stats/progress.lore/progress.eliteDefeated 等；`bossParryCount` 来自 `extra.bossParryCount || 0`；`eliteDefeated`/`bossDefeated` 为 0/1）。
3. `refreshUnlocks(progress, extra = {})` → **原地更新** progress 并返回：
   `{ newSkills: [], newPassives: [], newAchievements: [], newMilestones: [], newChallenges: [] }`（id 数组，按 config 定义顺序，且只包含本次**新**获得的）。
   规则（严格按 `AV.CONFIG`，不要写死文案）：
   - 里程碑：`awaken` 若未记录则补上（不要求进 newMilestones，初始已解锁；若初始缺失可报）；`ember_slash` 必须始终在 `unlockedSkills` 中（缺失则补入并放入 newSkills）。
   - 成就：遍历 `CONFIG.achievements`，未解锁且 `metrics[a.metric] >= a.target` → `progress.achievements[a.id] = true` 且加入 `newAchievements`。
   - 技能（`CONFIG.skills`）：
     - `ember_slash`：初始。
     - `shadow_raid`：`progress.eliteDefeated === true`。
     - `skyfall`：成就 `combo_10` 已解锁。
     - `finale`：`progress.bossDefeated === true`。
     未解锁的补入 `unlockedSkills` 和 `newSkills`。
   - 被动（`CONFIG.passives`）：
     - `ember_heart`：`progress.bossDefeated === true`。
     - `read_eye`：成就 `parry_3` 已解锁。
     - `counter_ember`：挑战 `CONFIG.bossChallenge` 达成（`extra.bossParryCount >= CONFIG.bossChallenge.target`；若首次达成可把挑战 id 记录到 `progress.milestones[CONFIG.bossChallenge.id] = true` 并放入 `newChallenges`）。注意：只有在达成条件时解锁，普通弹反次数不触发它。
     未解锁的补入 `unlockedPassives` 和 `newPassives`。
   - 幂等：连续调用第二次应返回全部空数组。不得删除已有解锁（例如 bossDefeated 之后始终保留）。
   - `extra` 可含 `{ bossParryCount }`。
4. `hasSkill(progress, id)`、`hasPassive(progress, id)` → boolean。
5. `getStatModifiers(progress)` → 汇总已解锁被动 `CONFIG.passives[*].effects`：
   `{ maxHp: 0, damageMul: 0, parryWindowMul: 0, parryStamina: 0, parryHeal: 0, perfectDodgeRefund: 0 }`（把 effects 的可选字段累加进来，未解锁不加）。`maxHp` 为额外最大生命值（非百分比），`damageMul` 为加算倍率（如 0.10 表示 +10%）。
6. `quenchInfo(progress)` → `{ level, maxLevel, cost, maxed, canAfford, canQuench, reason }`：cost 按 `baseCost + level * costStep`；满级时 `cost: null, maxed: true, canQuench: false, reason: 'max'`；余火不足时 `canQuench:false, reason:'souls'`；否则 `canQuench:true, reason:null`。
7. `applyQuench(progress)` → 不满足条件时返回 `{ ok:false, reason }`（不改数据）；成功则 `progress.souls -= cost`、`progress.quenchLevel += 1`、`progress.stats.quenchCount += 1`，返回 `{ ok:true, cost, level: progress.quenchLevel }`。**淬火不可用广告购买，也不能用广告绕过余火消耗。**
8. `listSkills(progress)` → 按 `CONFIG.skillOrder` 返回 `[{ id, ...skill, unlocked }]`（可直接展开 config，不修改原对象）。
9. `listPassives(progress)` → 按 `CONFIG.passiveOrder` 返回 `[{ id, ...passive, unlocked }]`。
10. `listAchievements(progress, extra = {})` → 按 `CONFIG.achievements` 顺序返回 `[{ id, ...achievement, unlocked, value, progressText }]`；`value` 为当前 metric 值（封顶到 target 也可，但要能判断完成），`progressText` 例如 `2/10`；已解锁的 `unlocked:true`。
11. `milestoneSteps(progress, extra = {})` 可选：返回 `awaken`、`elite_sentinel`、`combo_10`、`boss_slayer`、`boss_parry_2` 等步骤的完成状态。
12. `applyTimePenaltyOnDeath(progress, x, zone)` 可选：主控自己处理死亡掉落，如果你实现则返回 `{ dropped, corpse }`；不强制。
- 不得实现任何“看广告解锁技能/被动/成就”的逻辑。所有解锁只来自里程碑/成就/精英/Boss/挑战/余火淬火。

## 三、测试 `tests/unit/save-progression.test.js`
至少覆盖：
- defaultSave 深拷贝独立性；normalizeSave：空/损坏/缺字段/非法值/非法技能/非法祭坛下标/负数字/未知字段；不修改入参；corpse 合法与非法。
- Storage：使用注入的内存 adapter（JSON 正常读写、load 无 key 返回 null、save 更新 updatedAt、clear、损坏 JSON 返回 null 且 lastError='corrupt'、adapter.setItem 抛错时 save 返回 false 且不抛）；无 localStorage 环境（Node）自动内存降级 `isAvailable()===false`、仍可读写。
- Progression：新进度只有 ember_slash；依次喂入 kills=1、maxCombo=10、parries=3、eliteDefeated、bossDefeated、lore 3 个、quench 3 次、extra.bossParryCount=2 后，`refreshUnlocks` 依次解锁正确成就与技能/被动，最终 `unlockedSkills` 含 4 个技能、`unlockedPassives` 含 3 个被动；幂等；不传 bossParryCount 时不解锁 counter_ember；只通过 `extra.bossParryCount=2` 就能解锁 counter_ember（记入 milestones 挑战 id）；`getStatModifiers` 汇总正确；`quenchInfo` 的费用/不足/满级；`applyQuench` 成功与失败；`listSkills/listPassives/listAchievements` 长度与进度文本；广告相关字段不参与解锁（例如 ads.runRevives=99 不会解锁任何东西）。
- 使用 `node:test` + `node:assert/strict`；总时长 < 2 秒。

## 四、报告 `docs/bot-reports/06-ui-save.md`
- 开头完整任务卡。
- 实际产出 API 清单、与任务书偏差（若有）、测试命令与真实输出摘要、未完成/风险（真实浏览器 localStorage 行为与 UI 集成由主控/QA 验证）。
- `git status --short ashen-vow` 确认只改自己的 4 个文件。
