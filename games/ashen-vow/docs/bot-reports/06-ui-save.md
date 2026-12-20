# 06 UI/存档 Bot 报告：本地存档与成长/解锁纯逻辑（`storage.js` / `progression.js`）

## 任务卡

> 你是《烬誓 ASHEN VOW》项目的「UI/存档 Bot（本轮负责存档与成长纯逻辑）」。请实现本地存档与成长/解锁纯逻辑模块并写单元测试。**只允许修改下列文件**，不要改其他 Bot 或主控的文件，不要安装 npm 依赖。UI 界面本身由主控实现，你不需要写 DOM/CSS。

- **输入**：`games/ashen-vow/src/config.js`（主控已写好，唯一数据源；先通读），本任务书。
- **输出**：2 个源码文件 + 1 个单元测试文件 + 1 份报告。
- **修改文件范围（仅这 4 个文件）**：
  1. `games/ashen-vow/src/core/storage.js`
  2. `games/ashen-vow/src/core/progression.js`
  3. `games/ashen-vow/tests/unit/save-progression.test.js`
  4. `games/ashen-vow/docs/bot-reports/06-ui-save.md`
- **接口依赖**：`AV.CONFIG`（config.js，Node 测试里先 `require('../../src/config.js')`；浏览器由 index.html 先加载）。经典脚本 IIFE 挂 `globalThis.AV`，不要 `import/export`。
- **验收标准**：`node --check` 通过；`node --test games/ashen-vow/tests/unit/save-progression.test.js` 全绿；纯逻辑、可注入时钟/存储；不虚构已接入真实后端/云存档（本地 localStorage 而已）。

### 一、`src/core/storage.js`

统一 `AV.CONFIG.saveKey`（`ashen_vow_save_v1`）。导出：

#### 1. 存档结构与默认值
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

### 二、`src/core/progression.js`

只做**游戏内成长**（技能、被动、成就、淬火），不涉及广告次数/冷却/付费。导出 `AV.Progression` 对象（方法如下），所有函数不触碰 DOM/localStorage，不依赖时间（除 `progress.achievements` 如需时间戳可由参数提供；统一存 `true` 即可）。

1. `createProgress(overrides = {})` → 返回一份新的 `progress` 结构（与 `defaultSave(0).progress` 一致），可用 overrides 浅合并/深合并 stats、覆盖字段；不要共享默认引用。
2. `buildMetrics(progress, extra = {})` → `{ kills, rests, perfectDodges, maxCombo, parries, eliteDefeated, bossDefeated, loreCount, quenchLevel, bossParryCount }`（数值来自 progress.stats/progress.lore/progress.eliteDefeated 等；`bossParryCount` 来自 `extra.bossParryCount || 0`；`eliteDefeated`/`bossDefeated` 为 0/1）。
3. `refreshUnlocks(progress, extra = {})` → **原地更新** progress 并返回：`{ newSkills: [], newPassives: [], newAchievements: [], newMilestones: [], newChallenges: [] }`（id 数组，按 config 定义顺序，且只包含本次**新**获得的）。
   规则（严格按 `AV.CONFIG`，不要写死文案）：
   - 里程碑：`awaken` 若未记录则补上（不要求进 newMilestones，初始已解锁；若初始缺失可报）；`ember_slash` 必须始终在 `unlockedSkills` 中（缺失则补入并放入 newSkills）。
   - 成就：遍历 `CONFIG.achievements`，未解锁且 `metrics[a.metric] >= a.target` → `progress.achievements[a.id] = true` 且加入 `newAchievements`。
   - 技能（`CONFIG.skills`）：`ember_slash` 初始；`shadow_raid`：`progress.eliteDefeated === true`；`skyfall`：成就 `combo_10` 已解锁；`finale`：`progress.bossDefeated === true`。未解锁的补入 `unlockedSkills` 和 `newSkills`。
   - 被动（`CONFIG.passives`）：`ember_heart`：`progress.bossDefeated === true`；`read_eye`：成就 `parry_3` 已解锁；`counter_ember`：挑战 `CONFIG.bossChallenge` 达成（`extra.bossParryCount >= CONFIG.bossChallenge.target`；若首次达成可把挑战 id 记录到 `progress.milestones[CONFIG.bossChallenge.id] = true` 并放入 `newChallenges`）。注意：只有在达成条件时解锁，普通弹反次数不触发它。未解锁的补入 `unlockedPassives` 和 `newPassives`。
   - 幂等：连续调用第二次应返回全部空数组。不得删除已有解锁（例如 bossDefeated 之后始终保留）。
   - `extra` 可含 `{ bossParryCount }`。
4. `hasSkill(progress, id)`、`hasPassive(progress, id)` → boolean。
5. `getStatModifiers(progress)` → 汇总已解锁被动 `CONFIG.passives[*].effects`：`{ maxHp: 0, damageMul: 0, parryWindowMul: 0, parryStamina: 0, parryHeal: 0, perfectDodgeRefund: 0 }`（把 effects 的可选字段累加进来，未解锁不加）。`maxHp` 为额外最大生命值（非百分比），`damageMul` 为加算倍率（如 0.10 表示 +10%）。
6. `quenchInfo(progress)` → `{ level, maxLevel, cost, maxed, canAfford, canQuench, reason }`：cost 按 `baseCost + level * costStep`；满级时 `cost: null, maxed: true, canQuench: false, reason: 'max'`；余火不足时 `canQuench:false, reason:'souls'`；否则 `canQuench:true, reason:null`。
7. `applyQuench(progress)` → 不满足条件时返回 `{ ok:false, reason }`（不改数据）；成功则 `progress.souls -= cost`、`progress.quenchLevel += 1`、`progress.stats.quenchCount += 1`，返回 `{ ok:true, cost, level: progress.quenchLevel }`。**淬火不可用广告购买，也不能用广告绕过余火消耗。**
8. `listSkills(progress)` → 按 `CONFIG.skillOrder` 返回 `[{ id, ...skill, unlocked }]`（可直接展开 config，不修改原对象）。
9. `listPassives(progress)` → 按 `CONFIG.passiveOrder` 返回 `[{ id, ...passive, unlocked }]`。
10. `listAchievements(progress, extra = {})` → 按 `CONFIG.achievements` 顺序返回 `[{ id, ...achievement, unlocked, value, progressText }]`；`value` 为当前 metric 值（封顶到 target 也可，但要能判断完成），`progressText` 例如 `2/10`；已解锁的 `unlocked:true`。
11. `milestoneSteps(progress, extra = {})` 可选：返回 `awaken`、`elite_sentinel`、`combo_10`、`boss_slayer`、`boss_parry_2` 等步骤的完成状态。
12. `applyTimePenaltyOnDeath(progress, x, zone)` 可选：主控自己处理死亡掉落，如果你实现则返回 `{ dropped, corpse }`；不强制。
- 不得实现任何“看广告解锁技能/被动/成就”的逻辑。所有解锁只来自里程碑/成就/精英/Boss/挑战/余火淬火。

### 三、测试 `tests/unit/save-progression.test.js`

至少覆盖：defaultSave 深拷贝独立性；normalizeSave（空/损坏/缺字段/非法值/非法技能/非法祭坛下标/负数字/未知字段/不修改入参/corpse 合法与非法）；Storage（注入内存 adapter 正常读写、load 无 key 返回 null、save 更新 updatedAt、clear、损坏 JSON 返回 null 且 lastError='corrupt'、adapter.setItem 抛错时 save 返回 false 且不抛；无 localStorage 环境（Node）自动内存降级 isAvailable()===false、仍可读写）；Progression（新进度只有 ember_slash；依次喂入 kills=1、maxCombo=10、parries=3、eliteDefeated、bossDefeated、lore 3 个、quench 3 次、extra.bossParryCount=2 后依次解锁正确成就与技能/被动，最终 4 技能 3 被动；幂等；不传 bossParryCount 不解锁 counter_ember；只通过 extra.bossParryCount=2 解锁 counter_ember 并记入 milestones 挑战 id；getStatModifiers；quenchInfo 费用/不足/满级；applyQuench 成功与失败；listSkills/listPassives/listAchievements 长度与进度文本；广告相关字段不参与解锁）。使用 `node:test` + `node:assert/strict`；总时长 < 2 秒。

### 四、报告 `docs/bot-reports/06-ui-save.md`

- 开头完整任务卡。
- 实际产出 API 清单、与任务书偏差（若有）、测试命令与真实输出摘要、未完成/风险（真实浏览器 localStorage 行为与 UI 集成由主控/QA 验证）。
- `git status --short ashen-vow` 确认只改自己的 4 个文件。

---

## 1. 实际产出文件

| 文件 | 行数 | 内容 |
| --- | --- | --- |
| `games/ashen-vow/src/core/storage.js` | 607 | `AV.defaultSave`、`AV.normalizeSave`、`AV.Storage`（localStorage 优先 / 内存兜底 / 可选 export/import） |
| `games/ashen-vow/src/core/progression.js` | 563 | `AV.Progression`（12 个方法：进度创建、指标、解锁刷新、被动加成、淬火、列表、里程碑步骤） |
| `games/ashen-vow/tests/unit/save-progression.test.js` | 1858 | `node:test` + `node:assert/strict`，40 个用例，含注入 adapter、假 localStorage、SecurityError 模拟、端到端串联 |
| `games/ashen-vow/docs/bot-reports/06-ui-save.md` | 本文件 | 报告 |

两个源码文件均为经典脚本 IIFE（`var`/`function` 的 ES5 风格，无 `import/export`、无箭头函数/默认参数/对象展开），末尾挂载方式与 `config.js` 一致：

```js
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};
  // ...
})(typeof window !== 'undefined' ? window : globalThis);
```

`index.html` 现有加载顺序为 `config.js → … → storage.js → progression.js → … → game.js`，与本模块依赖一致；两者都在**调用时**读取 `AV.CONFIG`，不写死技能/被动/成就/碑文/费用列表。

---

## 2. 实际产出 API 清单

### 2.1 `AV.defaultSave(now = 0)`

- 返回与任务书**逐字段一致**的全新存档对象（`version: 1`、`createdAt/updatedAt = safeNow(now)`、`consent: null`、`progress`、`ads`、`settings`、`meta`）。
- 每次调用新建全部嵌套对象/数组，不共享引用；`now` 非法（`NaN`/负值/字符串/`Infinity`/缺省）按 `0` 处理，不抛错。

### 2.2 `AV.normalizeSave(raw, now = 0)`

- 返回全新归一化存档；`raw` 非对象（`null`/`undefined`/数组/原始值）→ `defaultSave(now)`；`raw` 只读、不被修改；整体 `try/catch`，极端脏数据也回退默认存档不抛错；`version` 恒为 `1`。
- 顶层：`createdAt/updatedAt` 非负数字（保留小数时间戳，`0` 保留 `0`，由 `Storage.save` 补当前时间）；`consent ∈ {null,'granted','declined'}`（用 `hasOwn` 白名单，防 `'toString'` 等原型键）；未知字段丢弃。
- `progress`：
  - 布尔字段严格 `true/false`（`'yes'`/`1` 回退默认）；`ngPlus`、`souls` 非负整数（向下取整）；`checkpointIndex` 非负整数并 clamp 到 `[0, world.checkpoints.length - 1]`；`checkpointCycleId` 非负整数且最小 1；`quenchLevel` clamp `0..upgrade.maxLevel`。
  - `unlockedSkills`：只保留 `CONFIG.skills` 中存在的字符串 id，去重，按 `CONFIG.skillOrder` 规范顺序输出，且**始终包含 `ember_slash`**（缺失时补入）。
  - `unlockedPassives`：只保留 `CONFIG.passives` 合法 id，去重，按 `CONFIG.passiveOrder` 排序。
  - `achievements`：非对象 → `{}`；仅保留 `CONFIG.achievements` 合法 id 且值为 truthy 的条目映射为 `true`，按 config 顺序输出。
  - `milestones`：`awaken` 恒为 `true`；其余只保留 `CONFIG.milestones` 键、`CONFIG.bossChallenge.id`、以及成就 id（兼容设计稿中 `elite_sentinel` 兼具里程碑 id 的约定）中值为 truthy 的条目，映射为 `true`；未知/伪值丢弃。
  - `lore`：只保留 `CONFIG.world.lore` 合法 id，去重，按 config 顺序。
  - `corpse`：合法 `{ x: 有限数字, souls: 正数（向下取整后 ≥ 1）, zone: 字符串（允许空串）}` → 新对象 `{ x, souls, zone }`（多余字段丢弃）；否则 `null`。
  - `stats`：15 个键全部补齐，非负整数（`playTimeSec` 等小数向下取整），非法值回退 `0`，未知键丢弃。
- `ads`：`lastRequestAt` 非负数字（可小数）；`runRevives`/`checkpointCycleRevives` 非负整数；`bossReviveUsed` 只可能为 `0/1`（非负数字向下取整后 ≥1 记 1，否则 0；字符串/负数/NaN 记 0）。
- `settings`：`sound`/`haptics` 严格布尔（默认 `true`）；`adSimMode ∈ {'complete','fail','cancel'}`（否则 `'complete'`）。
- `meta`：`sessions` 非负整数；`lastSessionAt` 非负数字（时间戳，保留小数）。

### 2.3 `AV.Storage`

构造：`new AV.Storage({ key = AV.CONFIG.saveKey, adapter, now = () => Date.now() } = {})`（支持不带 `new` 调用；`opts` 非法时按空对象处理）。

- 属性：`key`（默认 `ashen_vow_save_v1`）、`now`、`lastError`（`null | 'corrupt' | 'unavailable'`）。
- 适配器选择：
  - 未传 `adapter`：`try/catch` 访问 `globalThis.localStorage`，校验 `getItem/setItem/removeItem` 均为函数，并做一次**写入-读取-删除探测**（临时 key 为 `saveKey + '__av_probe__'`，探测后立即 `removeItem`）；成功 → 使用真实 localStorage（`getAdapterName() === 'localStorage'`、`isAvailable() === true`）；访问抛 `SecurityError`、不存在、或探测抛错（隐私模式/配额）→ 内存适配器兜底（`'memory'`、`isAvailable() === false`）。
  - 传入 `adapter`：校验三方法存在，不合法时降级内存适配器并记 `lastError = 'unavailable'`；合法时直接使用，仅当其与 `globalThis.localStorage` 为同一对象且探测成功才视为 `'localStorage'` / `isAvailable() === true`，否则 `'memory'` / `isAvailable() === false`（注入的测试/内存适配器不算“真实 localStorage”）。
  - 内存适配器：`getItem/setItem/removeItem` 基于私有 `Map` 语义（`Object.create(null)` 存储），值按字符串存取，仅影响该实例。
- `load()`：清空 `lastError` → `getItem(key)`；不存在（`null/undefined`）返回 `null`；非字符串或 `JSON.parse` 抛错或解析结果非普通对象（`null`/数组/数字/字符串/布尔）→ `lastError = 'corrupt'` 返回 `null`；`getItem` 抛错 → `lastError = 'unavailable'` 返回 `null`；正常则 `AV.normalizeSave(parsed, now)`，每次返回新对象。全程不抛错。
- `save(save)`：清空 `lastError` → `normalizeSave(save, now())` → `updatedAt = now()`、`createdAt` 为 0/缺失时补 `now()` → `JSON.stringify` → `adapter.setItem(this.key, json)`；成功返回 `true`，并把归一化后的 `updatedAt`/`createdAt` 同步回调用方的 `save` 对象（不替换引用；`save` 非对象或冻结时忽略同步）；`now` 抛错、`stringify` 抛错、`setItem` 抛错 → `lastError = 'unavailable'` 返回 `false`，不同步时间戳、不破坏旧存档。存档数据只写入 `this.key`。
- `clear()`：清空 `lastError` → `removeItem(this.key)`；成功 `true`，抛错 `lastError = 'unavailable'` 返回 `false`；内存降级时移除内存值并返回 `true`。
- `hasSave()`：`this.load() !== null`（损坏存档为 `false` 且 `lastError = 'corrupt'`）。
- `isAvailable()` / `getAdapterName()`：如上。
- `exportSave()`（可选）：`load()` 后返回 JSON 字符串；无存档/失败返回 `null`（无存档不设 `lastError`）。
- `importSave(str)`（可选）：字符串 `JSON.parse`（或直接传普通对象）→ 非普通对象/解析失败 `lastError = 'corrupt'` 返回 `null` → `normalizeSave` → 通过 `save()` 持久化（写入后 `updatedAt = now()`）→ 成功返回归一化对象，写入失败返回 `null` 且 `lastError = 'unavailable'`。

### 2.4 `AV.Progression`

所有方法纯逻辑：不触碰 DOM / localStorage / 网络，不读取时间；只读取 `AV.CONFIG` 与传入的 `progress`/`extra`。

| 方法 | 行为 |
| --- | --- |
| `createProgress(overrides = {})` | 以全新的默认 progress 为基底，递归合并 overrides（`stats` 等嵌套对象逐键合并，数组/对象值深拷贝，跳过 `__proto__` 等危险键），再走 `AV.normalizeSave({ progress }, 0).progress` 清洗（若 `storage.js` 未加载则用本地兜底）。结果与 `AV.defaultSave(0).progress` 深度一致，不共享任何引用。 |
| `buildMetrics(progress, extra = {})` | 返回 `{ kills, rests, perfectDodges, maxCombo, parries, eliteDefeated, bossDefeated, loreCount, quenchLevel, bossParryCount }`（严格键序）；`eliteDefeated`/`bossDefeated` 为 `0/1`；`loreCount = progress.lore.length`；`bossParryCount` 取 `extra.bossParryCount` 的非负整数（负数/字符串/NaN/缺省 → 0）。空/非法 progress 安全。 |
| `refreshUnlocks(progress, extra = {})` | 原地更新并返回 `{ newSkills, newPassives, newAchievements, newMilestones, newChallenges }`。顺序：①补 `milestones.awaken`（缺失时写入并上报 `newMilestones`）与 `ember_slash`（缺失时补入并上报 `newSkills`）；②按 `CONFIG.achievements` 顺序判定成就；③按 `CONFIG.bossChallenge` 判定挑战（`extra.bossParryCount >= target` 首次达成 → `milestones[challenge.id] = true` 且 `newChallenges.push(id)`）；④按 `CONFIG.skillOrder` 以 `skill.unlock.type`（`initial`/`elite`/`boss`/`achievement`/`challenge`）解锁技能；⑤按 `CONFIG.passiveOrder` 解锁被动。已有解锁只跳过不删除；同一批内按 config 顺序；幂等。 |
| `hasSkill(progress, id)` / `hasPassive(progress, id)` | `unlockedSkills` / `unlockedPassives` 数组成员判断，非法 progress 返回 `false`。 |
| `getStatModifiers(progress)` | 返回 `{ maxHp, damageMul, parryWindowMul, parryStamina, parryHeal, perfectDodgeRefund }`（初始全 0）；遍历 `CONFIG.passives`（`passiveOrder`），仅对 `hasPassive` 为真的被动累加 `effects` 中有限数字；重复/未知 id 不重复累计。 |
| `quenchInfo(progress)` | 返回 `{ level, maxLevel, cost, maxed, canAfford, canQuench, reason }`；`level` clamp 到 `[0, maxLevel]`；未满级 `cost = upgrade.baseCost + level * upgrade.costStep`；满级 `{ cost: null, maxed: true, canAfford: false, canQuench: false, reason: 'max' }`；余火不足 `reason: 'souls'`；可淬火 `reason: null`。 |
| `applyQuench(progress)` | 条件不足返回 `{ ok: false, reason }`（`'max'` / `'souls'`；非对象 progress 返回 `'invalid'`），不改任何数据；成功则扣 `cost`、`quenchLevel += 1`、`stats.quenchCount += 1`，返回 `{ ok: true, cost, level }`。只认 `progress.souls`，无任何广告参数/绕过路径；**不**自动调用 `refreshUnlocks`（由主控在淬火后调用 `_checkProgress()` 结算 `quench_3`）。 |
| `listSkills(progress)` | 按 `CONFIG.skillOrder` 返回 `[{ id, ...skill, unlocked }]`；每个条目为 config 对象的深拷贝（含 `unlock` 嵌套对象），修改返回值不影响 `CONFIG`。 |
| `listPassives(progress)` | 按 `CONFIG.passiveOrder` 返回 `[{ id, ...passive, unlocked }]`；深拷贝，不修改 `CONFIG`。 |
| `listAchievements(progress, extra = {})` | 按 `CONFIG.achievements` 顺序返回 `[{ id, ...achievement, unlocked, value, progressText }]`；`value` 为当前指标并封顶到 `target`（非负整数），`progressText = value + '/' + target`；`unlocked = progress.achievements[id] === true`（不代替 `refreshUnlocks` 写解锁）。深拷贝。 |
| `milestoneSteps(progress, extra = {})` | 返回 5 个步骤：`awaken`、`elite_sentinel`、`combo_10`、`boss_slayer`、`boss_parry_2`，每项 `{ id, name, desc, done, value, target }`（名称/描述/目标取自 `CONFIG.milestones.awaken`、对应成就与 `CONFIG.bossChallenge`）。`elite_sentinel` 的 `done` 由 `eliteDefeated || achievements.elite_sentinel || milestones.elite_sentinel` 共同决定（满足“成就与里程碑两处查询”）；`combo_10`/`boss_parry_2` 的 `value` 封顶到 `target`。 |

未实现：`applyTimePenaltyOnDeath`（任务书标注可选；主控 `game.js` 已在 `handlePlayerDeath` 中自行写 `progress.corpse`，本模块只负责 `corpse` 的存档清洗）。

---

## 3. 与任务书的偏差 / 实现决策（均不改变任务书要求的接口与行为）

1. **localStorage 可用性探测会临时写一个探测 key**：`<saveKey>__av_probe__`（值为 `'1'`），写入后立即 `removeItem`；它不是存档数据，存档数据始终只写入 `saveKey`（或构造时显式传入的 `key`）。这样能识别“访问 `localStorage` 不抛错但 `setItem` 抛 QuotaExceeded/SecurityError”的隐私模式；若不希望出现任何额外 key，可去掉探测，仅以 `getItem` 可访问为准。
2. **注入的 `adapter` 被视为“内存适配器”**：`isAvailable()` 只在“真实 `globalThis.localStorage` 被采用且探测成功”时为 `true`；测试注入的 adapter 统一 `getAdapterName() === 'memory'`、`isAvailable() === false`，但仍正常读写。这与任务书“`isAvailable()` 区分真实 localStorage 是否可用（内存降级时返回 false）”一致，特此说明以便 QA 不对注入 adapter 断言 `isAvailable() === true`。
3. **`load()` 对“合法 JSON 但非对象”（`null`/数组/数字/字符串/布尔）按 `corrupt` 处理并返回 `null`**；`normalizeSave` 自身对非对象入参仍按任务书返回 `defaultSave(now)`。
4. **`corpse.zone` 允许空字符串**：任务书只要求“zone 字符串”。主控 `game.js` 在无 `currentZone` 时可能写 `zone: ''`，若要求非空会导致余火堆在存读档后丢失，因此只校验 `typeof zone === 'string'`。
5. **`milestones` 只自动写入 `awaken` 与挑战 id `boss_parry_2`**：`CONFIG.milestones` 目前仅定义 `awaken`，按任务书规则不自动写 `milestones.elite_sentinel`（`config.js` 亦无此里程碑定义；产品报告已把它列为待主控裁决项）。为兼容设计稿“`elite_sentinel` 同时满足成就与里程碑查询”：`normalizeSave` 会**保留**外部写入的合法 `milestones.elite_sentinel`，且 `milestoneSteps()` 以 `eliteDefeated || achievements.elite_sentinel || milestones.elite_sentinel` 判定其完成。若主控决定在 `refreshUnlocks` 里落盘 `milestones.elite_sentinel`，只需在精英击败分支加一行并在 `newMilestones` 上报，接口无需变更。
6. **`refreshUnlocks` 跨多次调用按“解锁发生顺序”追加 `unlockedSkills`/`unlockedPassives`**：同一次调用内严格按 `CONFIG.skillOrder` / `CONFIG.passiveOrder` / `CONFIG.achievements` 顺序；跨调用按实际获得顺序（例：先 `combo_10` 得 `skyfall` 再 `eliteDefeated` 得 `shadow_raid`，则 `unlockedSkills` 为 `['ember_slash','skyfall','shadow_raid','finale']`）。`listSkills`/`listPassives` 始终按 config 顺序展示，不依赖该数组顺序。任务书只要求最终“含 4 技能/3 被动”，满足。
7. **`applyQuench` 不自动解锁 `quench_3`**：与主控 `game.js` 的 `quench() → _checkProgress()` 流程匹配；若 `applyQuench` 内部提前写成就，`_checkProgress()` 将收不到 `newAchievements` 而漏埋点/漏横幅。测试覆盖了“3 次淬火后调用 `refreshUnlocks` 才解锁 `quench_3`”。
8. **`checkpointCycleId` 最小值为 1**（`0`/负数/非法都归一到 `1`）；`stats.playTimeSec` 按“stats 计数为非负整数”向下取整；`meta.lastSessionAt` 按时间戳保留小数；`ads.lastRequestAt` 非负数字保留小数。
9. **`milestoneSteps(null).awaken.done === true`**：`awaken` 是初始里程碑，默认即达成，只有显式 `false` 才视为未达成（`normalizeSave` 会强制 `awaken: true`）。`milestoneSteps` 是任务书可选方法，返回形状 `{ id, name, desc, done, value, target }[]` 为自定，特此说明供 UI 对接。
10. **`exportSave()`/`importSave(str)` 已实现**：`importSave` 会 normalize 并**写入当前存储**，成功返回归一化对象（`updatedAt` 为导入时刻）、失败返回 `null`；`exportSave` 无存档时返回 `null` 且不设 `lastError`。
11. **`save()` 的 `lastError` 只有两种值**：`'corrupt'`（JSON 解析/结构损坏）与 `'unavailable'`（读写/移除异常、时钟异常、注入 adapter 非法）；`load`/`save`/`clear` 开始时会清空上一次的 `lastError`。
12. **`list*` 返回 config 的深拷贝**（而非仅浅展开），避免 UI 修改返回条目时污染 `AV.CONFIG`。

---

## 4. 测试命令与真实输出摘要

环境：macOS，Node.js `v24.22.0`，无额外 npm 依赖，未安装任何包。

### 4.1 语法检查

```sh
node --check games/ashen-vow/src/core/storage.js
node --check games/ashen-vow/src/core/progression.js
node --check games/ashen-vow/tests/unit/save-progression.test.js
# → 全部通过（无输出）

```
（实际执行：`node --check ... && node --check ... && node --check ... && echo 'node --check OK'` → 输出 `node --check OK`。）

### 4.2 任务验收命令

```sh
node --test games/ashen-vow/tests/unit/save-progression.test.js
```

真实输出摘要（节选末尾汇总）：

```
✔ defaultSave：返回任务书约定的完整默认结构，now 写入 createdAt/updatedAt
✔ defaultSave：每次返回全新对象，嵌套结构与数组均不共享引用
✔ normalizeSave：非对象/数组/null 返回 defaultSave(now)
✔ normalizeSave：空对象/缺字段补默认值
✔ normalizeSave：完整合法存档原样保留（version 固定 1）
✔ normalizeSave：不修改入参（含深层冻结），未知字段被丢弃
✔ normalizeSave：数值字段非法（NaN/负值/字符串/Infinity）回退默认或被 clamp
✔ normalizeSave：consent / adSimMode 白名单
✔ normalizeSave：unlockedSkills 只保留合法技能且必含 ember_slash，按 skillOrder 规范顺序
✔ normalizeSave：unlockedPassives / lore / achievements / milestones 清洗
✔ normalizeSave：corpse 合法保留、非法置 null，且不共享引用
✔ Storage：使用注入的 adapter 正常读写、更新 updatedAt、clear 与 hasSave
✔ Storage：支持自定义 key；只写入该 key
✔ Storage.save：先 normalize 再写入（清洗非法值/未知字段），createdAt 为 0 时补当前时间
✔ Storage.load：损坏 JSON / 非对象 JSON 返回 null 并设 lastError=corrupt，不抛错
✔ Storage：读取异常（getItem 抛错）返回 null 且 lastError=unavailable，不抛错
✔ Storage：write/remove 异常返回 false 且不抛错；失败不破坏旧存档、不同步 updatedAt
✔ Storage：now 抛错或返回非法值时 save 不抛错（返回 false）
✔ Storage：无 localStorage 环境（Node）自动内存降级，isAvailable()===false 且仍可读写
✔ Storage：访问 globalThis.localStorage 抛 SecurityError 时降级内存适配器
✔ Storage：真实 localStorage 可用时使用 localStorage 适配器（探测 key 会被清理、不写其他 key）
✔ Storage：localStorage 写入探测失败（如隐私模式/配额）时降级内存适配器
✔ Storage：exportSave / importSave 可选 API（normalize、持久化、损坏返回 null）
✔ Progression.createProgress：与 defaultSave(0).progress 一致且不共享引用
✔ Progression.createProgress：overrides 覆盖字段并深合并 stats，非法值被清洗，不共享 override 引用
✔ Progression.buildMetrics：汇总 stats/eliteDefeated/bossDefeated/lore/quenchLevel 与 extra.bossParryCount
✔ Progression.refreshUnlocks：新进度只有 ember_slash，刷新返回全空且幂等
✔ Progression.refreshUnlocks：缺失 awaken 与 ember_slash 时补回并上报
✔ Progression.refreshUnlocks：依次喂入进度，正确解锁成就/技能/被动，最终 4 技能 3 被动
✔ Progression：一次满足多个条件时按 config 定义顺序解锁（成就/技能/被动）
✔ Progression：counter_ember 只由单场 Boss 战弹反挑战解锁，普通弹反次数不触发
✔ Progression：已解锁内容不会被撤销（bossDefeated 之后始终保留）
✔ Progression：广告相关字段/计数不参与任何解锁、加成或淬火
✔ Progression.getStatModifiers：只累加已解锁被动的 effects
✔ Progression.quenchInfo：费用公式 baseCost + level*costStep、余火不足与满级
✔ Progression.applyQuench：成功扣余火升级并计数，失败不改数据，满级与余火不足
✔ Progression.listSkills / listPassives：按 CONFIG 顺序、含 unlocked 标记、不修改 config
✔ Progression.listAchievements：按 CONFIG 顺序、value 封顶到 target、progressText 与 unlocked 标记
✔ Progression.milestoneSteps：返回 awaken/elite_sentinel/combo_10/boss_slayer/boss_parry_2 的完成状态
✔ 端到端：完成一场 Boss 战后的成长存档可保存并原样读回
ℹ tests 40
ℹ suites 0
ℹ pass 40
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 44.784
```

- 40 个用例全部通过，总耗时约 **45 ms**（远小于 2 秒要求）。
- 用例覆盖任务书“三、测试”列出的全部条目，并额外覆盖：注入 adapter 的 `getItem`/`setItem`/`removeItem` 各自抛错、时钟抛错、`exportSave/importSave`、SecurityError 模拟、假 `localStorage` 成功路径、隐私模式写入探测失败降级、一次满足全部条件的 config 顺序、半成品 progress 容错、`milestoneSteps`、`Storage + Progression` 端到端串联。

### 4.3 全量回归（其他 Bot 的既有测试未受影响）

```sh
node --test games/ashen-vow/tests/unit/*.test.js
# → ℹ tests 147 / ℹ pass 147 / ℹ fail 0
```

分文件：`ads.test.js` 45/45、`boss-ai.test.js` 24/24、`fx.test.js` 38/38、`save-progression.test.js` 40/40。注：本机 Node 24 下 `node --test games/ashen-vow/tests/unit/`（仅目录参数）不会自动展开，需用通配符或单文件；任务书指定的单文件命令正常。

### 4.4 与主控现有代码的集成冒烟（只读验证，未修改主控文件）

在 Node 中按 `index.html` 顺序加载 `config/fx/storage/progression/ads/revive-fsm/boss-ai/enemies/player/game`，用注入的 adapter 构造 `new AV.Storage({ adapter, now })` 与 `new AV.Game({ storage, save, clock })`，然后：

- `game.beginJourney('new')` → `progress.started === true` 且存档写入 `ashen_vow_save_v1`；
- 模拟 `kills=1`、`eliteDefeated=true`、`bossDefeated=true`、`bossParryCount=2` 并调用 `game._checkProgress()`（内部调用 `AV.Progression.refreshUnlocks`）→ `unlockedSkills = ['ember_slash','shadow_raid','finale']`、`unlockedPassives = ['ember_heart','counter_ember']`、`player.maxHp = 120`（100 + `ember_heart` 的 +20）、`player.mods = { maxHp: 20, damageMul: 0.1, parryWindowMul: 0, parryStamina: 10, parryHeal: 6, perfectDodgeRefund: 0 }`；
- `game.quench()` → `{ ok: true, cost: 80, level: 1 }`，余火 500 → 420；
- 写入 `corpse = { x: 400, souls: 120, zone: '' }` 并保存后，用新的 `AV.Storage` 读回：`corpse` 保留、技能/被动/余火/淬火等级全部一致。
- `ui.js` 中实际调用的 `new AV.Storage({ now })`、`storage.load()/save()/clear()/isAvailable()`、`AV.defaultSave(clock)`、`Progression.quenchInfo(p)`（读取 `level/maxLevel/cost/maxed/canAfford/canQuench`）、`listSkills(p)`、`listPassives(p)`、`listAchievements(p, { bossParryCount })`（读取 `value/target/progressText/unlocked`）字段均与实现一致。

---

## 5. 未完成 / 风险 / 需主控或 QA 验证项

1. **真实浏览器 localStorage 行为未在真机/真实浏览器中验证**：本 Bot 只在 Node 中用注入 adapter、假 `localStorage`、抛 `SecurityError` 的 getter、抛配额错误的 `setItem` 做了模拟。真实 Safari 隐私模式、TapTap WebView、file:// 协议、存储配额已满、多标签页并发写入（`storage` 事件）等行为需主控/QA 在目标环境验证；本模块仅保证不抛错、失败时 `lastError` 可查并返回 `false`/`null`。
2. **UI 集成与端到端验收由主控/QA 负责**：`index.html`/`ui.js`/`main.js` 为主控并行产出；本 Bot 只做了 Node 侧只读冒烟（见 4.4），未运行浏览器 UI 流程，也未修改任何 UI/主控文件。
3. **`milestones.elite_sentinel` 归属待主控确认**：当前自动只写入 `awaken` 与 `boss_parry_2`（按任务书与 `config.js`），`milestoneSteps()` 已能从 `eliteDefeated`/成就推导 `elite_sentinel` 完成；若主控要求落盘 `progress.milestones.elite_sentinel`，需在 `refreshUnlocks` 中追加（改动很小）。
4. **`applyTimePenaltyOnDeath` 未实现**（可选）：死亡掉落/余火堆由主控 `game.js` 处理；本模块只做 `corpse` 存读档清洗。
5. **`Storage` 的可用性探测临时 key**：构造时若真实 `localStorage` 可用，会写并立即删除 `<saveKey>__av_probe__`；若 QA 对 “`localStorage` 只能出现 `ashen_vow_save_v1` 一个 key” 做严格快照校验，需知晓这一瞬时探测（结束后无残留）。
6. **不涉及/不声称**：未接入任何真实后端、账号、云存档、排行榜；没有网络请求；未安装依赖；`localStorage` 之外的持久化（如 IndexedDB）未实现。
7. **无广告参与成长**：`AV.Progression` 不读取 `save.ads` 或任何广告参数，`applyQuench` 忽略额外参数，广告次数不能兑换余火、不能解锁/绕过技能、被动、成就或淬火消耗（测试 `Progression：广告相关字段/计数不参与任何解锁、加成或淬火` 已覆盖）。

---

## 6. 文件改动确认（git status）

说明：`games/ashen-vow/` 整个目录在当前父仓库中均处于未跟踪状态（`git status --short ashen-vow` 只显示 `?? games/ashen-vow/`），因此使用 `--untracked-files=all` 列出具体文件。

```sh
git status --short ashen-vow
# ?? games/ashen-vow/

git status --short --untracked-files=all ashen-vow | grep -E "storage\.js|progression\.js|save-progression\.test\.js|06-ui-save\.md"
# ?? games/ashen-vow/docs/bot-reports/06-ui-save.md
# ?? games/ashen-vow/src/core/progression.js
# ?? games/ashen-vow/src/core/storage.js
# ?? games/ashen-vow/tests/unit/save-progression.test.js
```

本 Bot 仅新建/写入了上述 4 个文件：`src/core/storage.js`、`src/core/progression.js`、`tests/unit/save-progression.test.js`、`docs/bot-reports/06-ui-save.md`。未修改 `config.js`、其他 Bot 源码/测试/报告、`index.html`、`main.js`、`ui.js` 等任何文件，未安装依赖。

> 复核时其他 Bot 仍在并行写入新文件（`index.html`、`src/main.js`、`src/ui/ui.js`、`src/audio/audio.js`、`src/render/*`、`docs/bot-reports/04-level-boss.md` 等）。它们出现在 `git status --short --untracked-files=all ashen-vow` 的列表中，但均非本 Bot 写入/修改。
