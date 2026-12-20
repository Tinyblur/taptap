# 03 · 技术选型、目录结构、数据结构/接口约定（含 AdService 与复活状态机）

## 1. 技术选型与理由

| 决策 | 选型 | 理由 |
|---|---|---|
| 运行形态 | 纯静态 H5：`index.html` + `css/` + `src/`，**无构建、无 npm 运行时依赖、无后端** | 任意静态服务器/对象存储可部署；首屏零资源请求（boot 实测约 15–100ms headless）；`file://` 也可运行（经典脚本，不用 ES Module/CORS） |
| 渲染 | **Canvas 2D 低分辨率离屏世界**（约 420–640×270 逻辑像素）→ 最近邻放大到全屏 Canvas；**DOM HUD/弹窗/按钮**覆盖其上 | 世界/CG 有统一像素颗粒感；DOM 负责中文文本、可访问按钮、触屏多点与广告覆盖层；逻辑像素少、性能稳定 |
| 代码组织 | 经典脚本 IIFE，统一挂载 `window.AV`（Node 下 `globalThis.AV`）；无 `import/export` | 与旧浏览器/WebView 兼容；Node 测试直接 `require` 同一份源码；多 Bot 可按文件边界并行 |
| 状态与循环 | `requestAnimationFrame` + `App.tick(ms)`；`Game.update(dt)` 以秒为单位；固定上限 dt=0.05，慢动作只缩放模拟时间 | 顿帧/慢动作/镜头效果与模拟解耦；不依赖物理引擎 |
| 输入 | `AV.InputManager`：键盘 code 映射 + Pointer Events 多点触控；`pressed`（按下沿）与 `down`（按住）分离 | 键鼠与触屏共用同一动作名；虚拟按键供 QA 自动通关走真实 `Player` 逻辑 |
| 存档/埋点 | `localStorage`（`ashen_vow_save_v1`、`ashen_vow_analytics_v1`）；存储不可用时静默降级为内存适配器 | 纯单机、无后端；`Storage`/`Analytics` 适配器可替换为云存档/统计 SDK |
| 音效 | `AV.AudioSys`：WebAudio 实时合成占位（无音频文件），首次用户手势后 `unlock()`；可静音 | 首屏零资源、无版权风险；后续可换采样 |
| 像素美术 | 程序化绘制：`src/render/pixel-art.js`（角色/敌人/Boss 像素形状与配色）+ `src/render/renderer.js`（场景/背景/道具/粒子混合）；`AV.PixelFont` 5×7 点阵字体画伤害数字/`CRIT`/`PARRY`/`SOUL` | 无付费或第三方素材；帧动画与残影/白闪由同一绘制函数按调色板重绘 |
| 广告 | `AdService` 抽象 + `MockAdService`（默认/当前环境）+ `TapTapAdService`（占位、未真机验证）+ `createAdService('auto')`；`AdPolicy` + `ReviveFSM` | 当前无 SDK 也可完整验收；真实接入仅替换服务层，不改业务 |
| 测试 | Node 24 内置 `node:test`（单元/集成/模拟通关）；真实 Chrome headless + CDP（零 npm 依赖，`WebSocket` 全局） | CI/本地可跑；真实浏览器验证布局、键鼠/触屏、Mock 广告覆盖层、存档刷新与帧率 |

已知边界：低分辨率世界画面使用 `image-rendering: pixelated` 与离屏最近邻放大；HUD 字体依赖系统中文字体（无外链字体）；WebAudio 合成音为占位，不等同正式音效设计。

## 2. 目录结构

```
games/ashen-vow/
├── index.html                    # 单入口：标题/HUD/控制/全部面板/广告/隐私同意；按依赖顺序加载脚本
├── css/style.css                 # 暗黑奇幻像素风 UI、响应式、横屏移动、安全区、竖屏提示
├── src/
│   ├── config.js                 # 唯一数据源：数值、技能/被动/成就、世界、敌人招式、广告规则、文案
│   ├── main.js                   # 启动 App、rAF、window.AshenVow QA 句柄、启动失败提示
│   ├── core/
│   │   ├── storage.js            # [Bot 06] defaultSave/normalizeSave/Storage（localStorage + 内存降级）
│   │   ├── progression.js        # [Bot 06] refreshUnlocks/statModifiers/quench/list*/charts
│   │   ├── analytics.js          # 本地埋点与 summary（广告漏斗、复活成功率、留存线索）
│   │   ├── ads.js                # [Bot 05] AdService/MockAdService/TapTapAdService/AdPolicy/createAdService
│   │   └── revive-fsm.js         # [Bot 05] REVIVE_STATES / ReviveFSM
│   ├── game/
│   │   ├── fx.js                 # [Bot 03] FXSystem：刀光/粒子/冲击环/火柱/陨星/残影/飘字/焦痕（≤480 粒子）
│   │   ├── boss-ai.js            # [Bot 04] BossAI 纯决策状态机 + BOSS_CHALLENGE（可复现、无 DOM）
│   │   ├── enemies.js            # Enemy/EnemyManager：帧数据执行、弹反/破绽/投射物/延迟落火/重置
│   │   ├── player.js             # Player：输入缓冲、三连/重击/闪避/格挡弹反/4 技能/饮药/受击/复活
│   │   └── game.js               # Game：世界/战斗裁决/死亡掉落/复活/祭坛/解锁/镜头/命中反馈
│   ├── render/
│   │   ├── pixel-font.js         # [Bot 03] AV.PixelFont 5×7 点阵字体
│   │   ├── pixel-art.js          # 玩家/烬骸/投火侍从/灰铠哨兵/无冠者 程序化像素绘制（残影/白闪）
│   │   └── renderer.js           # 标题场景 + 三区域视差背景 + 地面/道具/祭坛/雾门/Boss 战 + 放大
│   ├── audio/audio.js            # AudioSys：WebAudio 合成占位音（可静音、无音频文件）
│   └── ui/
│       ├── input.js              # InputManager：键鼠 + Pointer Events 多点触控 + 虚拟输入
│       └── ui.js                 # App：场景/覆盖层/死亡广告流程/面板/HUD/Toast/存档接线
├── tests/
│   ├── unit/
│   │   ├── ads.test.js           # [Bot 05] AdService/Mock/TapTap 占位/AdPolicy/ReviveFSM
│   │   ├── fx.test.js            # [Bot 03] PixelFont/FXSystem
│   │   ├── boss-ai.test.js       # [Bot 04] BossAI 确定性/阶段/范围/冷却/压力测试
│   │   ├── save-progression.test.js # [Bot 06] Storage/Progression
│   │   └── combat.test.js        # [Bot 02] 战斗/弹反/技能/复活公平性（若存在，见 QA 报告）
│   ├── qa/
│   │   ├── bot-core.js           # QA 自动通关决策核心（只读快照 → 输入动作；不随游戏加载）
│   │   ├── sim-playthrough.js    # Node 无头通关模拟（真实 Game/Player/Enemy 逻辑；无广告）
│   │   └── shots/                # 测试截图（机器生成，qa-*.png / pt-*.png / audit-*.png）
│   └── e2e/
│       ├── harness.js            # CDP 辅助：Chrome headless、静态服务器、真实点击/键/触控、截图
│       ├── playthrough.js        # 浏览器无广告 Bot 通关（桌面/移动、declined 路线；真实 UI 点击）
│       ├── layout-audit.js       # 响应式布局诊断（非正式 QA，仅开发用）
│       ├── run-e2e.js            # [Bot 07] 主 E2E 验收脚本
│       └── perf-mobile.js        # [Bot 07] 性能 + 移动端脚本
├── docs/
│   ├── 01-assumptions-mvp.md … 07-risks-roadmap.md   # 交付文档（本系列）
│   ├── 02-game-design-product-draft 归档在 docs/drafts/
│   ├── bot-reports/              # 各 Bot 的任务卡与交付报告
│   ├── qa-bug-list.md            # [Bot 07] Bug 清单
│   └── bot-execution-log.md      # 主控：真实派单/模型/结果/证据
└── release/                      # [集成] 可部署包与截图（见 release/README）
```

> 文件前的 `[Bot xx]` 表示该文件由对应 Bot 主笔或负责；主控负责其余文件、合并、修正与验收。实际派单/回执见 `docs/bot-execution-log.md`。

## 3. 运行架构与数据流

```
键盘/触屏/鼠标 ──► InputManager (pressed/down) ──► Player.update
                                        │
window.AshenVow(UI App) ── tick ──► Game.update(dt)
   │  ▲                               ├─ Player（输入缓冲/动作/受击/技能/无敌帧）
   │  │ events                        ├─ EnemyManager → Enemy×(husk/acolyte/sentinel) + BossAI(无冠者)
   │  └────────── emit ───────────────┤─ Projectiles / DelayedAoEs / Corpse pickup / Interact / Combo
   │                                  ├─ FXSystem.update / Camera(shake, zoom, slowmo, flash)
   │  ▼ DOM 更新                      └─ saveProgress → Storage.save(localStorage)
Renderer.render(Game, App, time) ──► 低分辨率 lowCanvas → 最近邻 drawImage 到全屏 Canvas
```

- **Game 不触碰 DOM**；所有可听/可见反馈通过 `FXSystem` API、`AudioSys.sfx` 与 `emit(event)` 发出，App 负责 DOM。UI 每帧读取 `game.getSnapshot()`/直接字段刷新 HUD（仅值变化时写入 DOM）。
- **事件列表（Game → App）**：`zone_enter`、`interact_changed`、`deny`、`combo_milestone`、`enemy_killed`、`elite_aggro`、`elite_defeated`、`unlocks`、`boss_start`、`boss_roar`、`boss_phase`、`boss_defeated`、`poise_break`、`parry`、`perfect_dodge`、`blocked`、`player_hurt`、`player_block`、`healed`、`death`、`revived`、`checkpoint_returned`、`drop_protected`、`corpse_reclaimed`、`lore_collected`、`rest`、`quenched`、`ads_changed`、`ngplus_start`。
- **关键 Game 方法（UI 广告流程使用）**：
  - `getReviveEligibility()` / `getDropProtectEligibility()` → `{ok, reason, remainingMs, message}`（内部调用 `AdPolicy.canRequest`）。
  - `beginAdRequest(placement)` → 校验并写 `ads.lastRequestAt=now`、立刻保存；返回 `{ok, ...}`。**任何广告请求（含失败/取消）都会经过此步**。
  - `reviveFromDeath()`：要求 `pendingDeath` 且 `state==='dead'`；回滚余火/旧堆、`stats.adRevives+1`、`AdPolicy.applyReviveSuccess`、`player.reviveAt(...)`、`enemies.resetAlert(this)`、清空弹幕/落火、播放复活特效与音效、写 `revive_success`、保存。
  - `returnToCheckpointWithDropProtect()`：回滚余火/旧堆、`stats.adDropProtects+1`、`AdPolicy.applyDropProtectSuccess`、回最近祭坛满状态、重置场景、保存。
  - `returnToCheckpoint('give_up' | 'fallback')`：新余火堆保留、回最近祭坛、记录 `checkpoint_return` / `revive_offer_dismissed`、保存。
  - `restAtCheckpoint(index)`、`quench()`、`collectLore(id)`、`interact()`、`startNgPlus()`、`grantGrace(seconds)`、`startBossEncounter()`、`handlePlayerDeath()`。

## 4. 数据结构（`src/config.js` 与存档）

### 4.1 配置（唯一数据源，节选）
- `AV.CONFIG = { version, title, saveKey, analyticsKey, design, palette, player, attacks, skills, skillOrder, passives, passiveOrder, bossChallenge, achievements, milestones, upgrade, enemies, world, ads, newGamePlus, tutorial, credits }`。
- 所有技能/被动/成就/世界/敌人招式均为**数据驱动**；`Progression` 按 `unlock.type`（`initial|elite|boss|achievement|challenge`）判定，不在业务代码中写死解锁条件。
- 修改数值只需改 `config.js`；涉及新技能/敌人时需同步 `skills`/`enemies`（或 `boss-ai.js` 默认招式表）、`fx.js` 风格/渲染、测试。

### 4.2 存档 `save`（`Storage.load()` 返回 `defaultSave` 归一化结果）
```jsonc
{
  "version": 1,
  "createdAt": 0, "updatedAt": 0,
  "consent": null,                     // null | "granted" | "declined"
  "progress": {
    "started": false, "tutorialSeen": false,
    "checkpointIndex": 0,              // 0 CP1 / 1 CP2 / 2 CP3
    "checkpointCycleId": 1,            // 每次在祭坛“休息”+1
    "bossDefeated": false, "ngPlus": 0, "eliteDefeated": false,
    "souls": 0, "quenchLevel": 0,
    "unlockedSkills": ["ember_slash"], "unlockedPassives": [],
    "achievements": {}, "milestones": {"awaken": true, "boss_parry_2": true},
    "lore": [],
    "corpse": null,                    // null | {x, souls, zone}
    "stats": { "kills":0, "deaths":0, "rests":0, "parries":0, "perfectDodges":0,
      "maxCombo":0, "adRevives":0, "adDropProtects":0, "playTimeSec":0,
      "bossAttempts":0, "bossDefeats":0, "quenchCount":0, "totalSoulsEarned":0,
      "flasksUsed":0, "hitsTaken":0 }
  },
  "ads": { "lastRequestAt": 0, "runRevives": 0, "checkpointCycleRevives": 0, "bossReviveUsed": 0 },
  "settings": { "sound": true, "haptics": true, "adSimMode": "complete" },
  "meta": { "sessions": 0, "lastSessionAt": 0 }
}
```
- `Storage` 构造可注入 `adapter` 与 `now`；`load()` 损坏返回 `null` 并设 `lastError='corrupt'`；`save()` 归一化并更新 `updatedAt`，失败返回 `false` 不抛错；`clear()` 清 key；不可用时使用内存适配器且 `isAvailable()===false`。
- **广告计数与冷却存于 `save.ads`**；`Game.bindSave(save)` 让 `game.progress = save.progress`、`game.ads = save.ads`、`game.settings = save.settings`（同一引用）；`Progression` 不读任何广告字段。
- 运行时临时状态不落盘：Boss 当前 HP/阶段（中途刷新会回到最近祭坛重新挑战）、`bossParryCount`（单场挑战用，重开 Boss 战清零）、连击/冷却/动作。
- `Analytics` 数据 `{version, createdAt, updatedAt, counters, events[≤300], flags:{sessions, revivedSinceLastSession, lastSessionAt}}`；`summary()` 计算 totals、`revive`/`dropProtect` 漏斗、成功率、retention 本地口径与最近事件。

### 4.3 测试/QA 快照
`AV.Game#getSnapshot()` 返回可序列化对象：`state/paused/time/zone/player{x,hp,maxHp,stamina,flasks,state,facing,invuln,cooldowns,action,...}/bossActive/boss{x,hp,maxHp,dead,phase,state,attack,attackInfo,poise,facing}/enemies[]/delayedAoes/projectilesList/combo/combatTimer/progress/ads/pendingDeath/interactTarget/viewW/camX`。只读，不含修改器或作弊接口；QA 用于机器人决策与断言。

## 5. AdService 接口与实现

### 5.1 抽象基类 `AV.AdService`（`src/core/ads.js`）
```js
class AdService {
  constructor(hooks = {})                  // 默认回调 {onSuccess, onFail, onCancel}
  isAvailable(placement)                   // → boolean（基类 false）
  showRewarded(placement, handlers = {})   // → Promise<result>；handlers: {onSuccess, onFail, onCancel}
  onSuccess(result) / onFail(result) / onCancel(result)  // 默认 hooks 通知
}
```
- 契约：每次 `showRewarded` **恰好结算一次**（`success|fail|cancel` 三者之一）；同时调用当次 handlers 对应回调与基类 hooks 对应方法；`claim` 不重复触发。返回结果为 `{status, placement, provider, error?, simulated?, ...}`。
- 结果状态：`status: 'completed' | 'failed' | 'cancelled'`；失败错误码如 `UNAVAILABLE`、`BUSY`、`SDK_UNAVAILABLE`、`USER_CANCELLED`、`SIMULATED_FAIL`、`SIMULATED_CANCEL`。
- 业务层（`App.onAdSettled`）只根据**服务层实际回调**决定是否发奖，不读取任何“测试标记”或“完成标记”。

### 5.2 `MockAdService`（当前默认，`AV.createAdService({provider:'auto'})` 在无真实 SDK/units 时回退）
```js
new MockAdService({ clock = () => Date.now(), durationMs = 3000, mode = 'complete',
                   doc = document, hooks = {} })
// mode: 'complete' | 'fail' | 'cancel' | 'unavailable'
// API: isAvailable(placement), showRewarded(placement, handlers), setMode(mode), getMode(),
//      getProviderName() → 'mock', getDiagnostics(), destroy()
```
- 支持 placement：`revive`、`drop_protect`（未知 placement 返回 `isAvailable=false` / 失败）。
- 浏览器 DOM 覆盖层（`doc` 存在时；`doc:null` 为纯 Node 逻辑模式，计时后自动结算用于单测）：
  - 根 `[data-testid="mock-ad-overlay"]`（`role=dialog aria-modal=true`，`position:fixed; inset:0; z-index≥9000`）；
  - 顶部 `[data-testid="mock-ad-ribbon"]` 文案含「本地测试广告 · 非真实广告」；标题按 placement：`revive`「观看广告复活」/`drop_protect`「观看广告 · 守护余火」；
  - `[data-testid="mock-ad-countdown"]`「广告还剩 N 秒」每 100ms 刷新；倒计时结束前 `[data-testid="mock-ad-reward"]` 为 disabled，文案「观看完成可领取」；结束后启用为「领取奖励」，**点击才** `onSuccess`；
  - `[data-testid="mock-ad-close"]`「关闭广告（不领取奖励）」任何时刻点击 complete 模式 → `onCancel`；`fail` 模式约 600ms 后显示「广告加载失败（本地模拟）」并等待用户点关闭 → `onFail`；`cancel` 模式约 600ms 后自动关闭 → `onCancel`；Esc 等同关闭；
  - 结算后清理 DOM、计时器、键盘监听；`BUSY` 并发保护；同实例可复用。
- 设置面板「本地测试广告模拟」可切换 `complete/fail/cancel`（写入 `save.settings.adSimMode`），仅对 Mock 生效；面板标明“当前广告为本地测试占位，不产生真实收益”。

### 5.3 `TapTapAdService`（占位、未真机验证）
```js
new TapTapAdService({ units = {revive:'adunit-xxx', drop_protect:'adunit-yyy'},
                      sdk = window.tt, hooks = {} })
```
- `isAvailable(placement)`：`sdk.createRewardedVideoAd` 存在且 `units[placement]` 非空。
- `showRewarded`：`sdk.createRewardedVideoAd({adUnitId})`，绑定一次性 `onClose(res => res && res.isEnded ? onSuccess : onCancel)`、`onError(err => onFail)`；`ad.show().catch(() => ad.load().then(() => ad.show()).catch(onFail))`；缺 SDK/unit 异步 `onFail`。不伪造成功。
- **状态**：仅按常见激励视频接口形状写成；当前环境无真实 SDK/广告位，未做真机联调。`createAdService({provider:'auto', units, sdk, durationMs, mode, doc, clock, hooks})` 在检测到真实 SDK + units 时选 TapTap，否则 Mock。

### 5.4 `AdPolicy`（频次/冷却纯逻辑，`save.ads` 即 `adState`）
```js
new AdPolicy({ cooldownMs = 180000, limits = {perCheckpoint:1, perBoss:1, perRun:2}, now = Date.now })
canRequest(placement, adState, ctx)  // ctx: {now?, bossActive, carriedSouls}
  // revive 顺序：checkpoint_limit → boss_limit（仅 bossActive）→ run_limit → cooldown
  // drop_protect：no_souls → cooldown
  // → {ok, reason, remainingMs, message}
beginRequest(placement, adState, ctx) // 先 canRequest；ok 则立即 adState.lastRequestAt = now
applyReviveSuccess(adState, {bossActive}) // runRevives+1, checkpointCycleRevives+1, (bossActive) bossReviveUsed+1
applyDropProtectSuccess(adState)      // 不改计数
countdownText(ms)                     // "MM:SS"（向上取整秒）
```
- **冷却按请求时间戳计**：加载失败/用户关闭/未完成也写入 `lastRequestAt`（占 180s 冷却），但**不调用** `applyReviveSuccess`/`applyDropProtectSuccess`，故次数与资源均不扣。`canRequest` 的冷却边界为 `now - lastRequestAt >= cooldownMs`。
- `beginRequest` 拦截时不写时间戳、不发请求、不计冷却。
- 周期重置：仅 `Game.restAtCheckpoint` 会清零 `ads.checkpointCycleRevives`（并递增 `checkpointCycleId`）；回祭坛/死亡不重置。`bossReviveUsed` 在新 Boss 战/回祭坛后清零。

## 6. 复活状态机 `AV.ReviveFSM`（`src/core/revive-fsm.js`）

状态：`ALIVE`（默认）→ `DEAD` → `OFFER_REVIVE` → `AD_PLAYING` → `REVIVE` 或 `CHECKPOINT` → `ALIVE`；失败/取消回到 `OFFER_REVIVE`。

| 当前状态 | 事件/方法 | 目标状态 | 业务动作（由 App/Game 执行，FSM 只做状态守卫） |
|---|---|---|---|
| `ALIVE` | `die(payload)` | `DEAD` → 自动 `OFFER_REVIVE` | Game 已落盘死亡掉落与 `pendingDeath`；App 打开死亡结算并播放 450ms 防误触禁用 |
| `OFFER_REVIVE` | `beginAd(placement)`（仅 `revive|drop_protect`） | `AD_PLAYING` | App 先 `getAdStatus` → `game.beginAdRequest`（写冷却/存档）→ 记录 `ad_request` → 隐藏死亡面板 → 调 `adService.showRewarded` |
| `AD_PLAYING` | `adSuccess(result)` | `revive` → `REVIVE`；`drop_protect` → `CHECKPOINT` | App：`ad_complete`/`ad_reward_granted` → `game.reviveFromDeath()` 或 `game.returnToCheckpointWithDropProtect()` → `respawnComplete()` → `finishDeathResume()` |
| `AD_PLAYING` | `adFail(result)` / `adCancel(result)` | `OFFER_REVIVE` | App：记录 `ad_fail`/`ad_cancel`（与 `revive_fail`）→ 不扣次数/资源、不复活 → 显示死亡面板 + `广告未完成，可回祭坛继续。` → 重算按钮（冷却中）→ 重新展示 offer 埋点 |
| `OFFER_REVIVE`/`DEAD` | `chooseCheckpoint(payload)` | `CHECKPOINT` | App：`game.returnToCheckpoint('give_up')` → `respawnComplete()` → `finishDeathResume()` |
| `REVIVE`/`CHECKPOINT` | `respawnComplete()` | `ALIVE` | 清理上下文，继续游戏循环 |
| 任意 | `reset()` | `ALIVE` | 清档/兜底异常恢复 |

- 非法迁移抛 `Error`（含 from/to/event）且状态不变；`onChange` 在每个迁移后调用一次（`{from,to,event,context}`）；`history` 记录每次迁移。
- 状态机不负责计费/次数/发奖/扣资源；这些由 `AdPolicy` 与 `Game` 只在成功迁移后执行。测试见 `tests/unit/ads.test.js`。

### 6.1 死亡/广告时序（App 视角）

```
Game.handlePlayerDeath()
  ├─ progress.souls=0; corpse=newPile; stats.deaths++; save('death')  [刷新不可绕过]
  └─ emit('death', {pendingDeath}) ──► App.onDeath()
        ├─ fsm.die(); mode='dead'; 展示 #screen-death; 450ms 后启用广告按钮
        ├─ getAdStatus('revive'/'drop_protect') → 按钮可用性/原因; 记录 ad_offer_show
        ├─ 点击广告: getAdStatus → game.beginAdRequest()(写冷却/存档) → fsm.beginAd()
        │            → emit ad_request → 隐藏死亡面板 → adService.showRewarded()
        └─ 回调恰好一次 onAdSettled(kind, placement, result)
              ├─ success: fsm.adSuccess → reviveFromDeath / returnToCheckpointWithDropProtect
              │            → fsm.respawnComplete → finishDeathResume → mode='playing'
              ├─ fail/cancel: fsm.adFail/adCancel → mode='dead' → 显示 death + 提示 + 冷却按钮
              └─ 放弃并回祭坛: fsm.chooseCheckpoint → game.returnToCheckpoint('give_up')
                             → fsm.respawnComplete → finishDeathResume
```

### 6.2 异常与降级
- `showRewarded` 同步抛错或 Promise reject：App `settle('fail', {error})` → 走失败路径，不扣资源/次数；`adSettled` 防重复结算。
- 广告服务不可用（未同意、`isAvailable=false`、SDK 缺失）：按钮禁用并显示原因；`give-up` 始终可用。
- 浏览器刷新发生在死亡结算/广告播放中：死亡掉落已落盘；重载后标题「继续旅程」→ 回最近祭坛；`runRevives`/`lastRequestAt` 等已持久化的计数保留（不返还已消耗配额；未成功完成的广告不扣配额，仅冷却/请求时间戳按已请求处理）。
- `localStorage` 不可用/损坏：`Storage.load` 回退/返回 null；游戏仍可运行于内存态；设置面板与加载提示会标注“当前浏览器限制本地存储”。
- `AudioContext` 不可用：`AudioSys` 安全空操作；`FXSystem` 在无 Canvas 的 Node 下也可生成/更新（仅渲染需要 ctx）。
- 旋转屏幕到竖屏：CSS `#rotate-gate` 显示“请横屏游玩”；`App.syncChrome` 同步暂停模拟（`game.paused` 依据 mode）并释放输入。

## 7. 玩家/敌人关键接口

### 7.1 `AV.Player`（`src/game/player.js`）
- 状态：`idle / run / attack / dodge / guard / heal / skill / hitstun / dead`；`action = {type, ...}`。
- 输入：`InputManager.consume(action)` 读按下沿（进入 0.2s 缓冲 `buffer`），`isDown('guard')` 读按住。动作名：`left/right/light/heavy/dodge/guard/heal/interact`、`skill:<id>`。
- 关键方法：`update(dt)`、`receiveAttack({damage, sourceX, parryable, unblockable, hitstun, knockback})` → `{outcome:'hit'|'blocked'|'parried'|'dodged'|'invulnerable'|'dead', damage, perfectDodge?, refund?, healed?, guardBroken?}`；`reviveAt(x, invulnSec)`；`fullRestore()`；`spawnAt(x,{invuln,facing})`；`applyModifiers(mods,{healDelta})`；`getDrawPose()`。
- 伤害结算：`Game.resolvePlayerMelee(params)` 遍历存活敌人、按 `shape:'front'|'aoe'` 判定、掷暴击（确定性 PRNG `rngState`）、乘 `player.attackMul × (1+bonusMul)`、调用 `Enemy.takeHit`、生成火花/伤害数字/顿帧/震屏/缩放/连击；返回 `{hits:[...]}`。击杀在内部调用 `handleEnemyKilled`。

### 7.2 `AV.Enemy` / `AV.EnemyManager` + `AV.BossAI`
- `Enemy` 字段：`x/homeX/facing/hp/maxHp/poise/maxPoise/state/stateTime/attack/attacks.../dead/deathT/hitFlash/phase/aggro/alertCooldown/attackCooldown`；方法：`update(dt, game)`、`takeHit(game, amount, opts) → {killed, damage, brokePoise, ...}`、`onParried(game)`、`resetForCheckpoint(game, {permanentDead})`、`resetAlert(game)`、`beginBossEncounter(game)`、`abortEncounter()`；`getCenterY()`。
- `EnemyManager.list`（含 Boss）、`getBoss()`、`resetForCheckpoint(game, opts)`、`resetAlert(game)`、`update(dt, game)`。
- Boss 集成：`beginBossEncounter` 创建 `new AV.BossAI({seed, maxHp, arena})`；空闲时每帧 `ai.update(dt, {bossX, playerX, hp, maxHp, poise})` → `{action:'dead'|'busy'|'roar'|'attack'|'idle'|'move', ...}`；出招结束 `ai.onAttackFinished({hp, maxHp})`；转场结束 `ai.onRoarFinished()`；弹反 `ai.onParry(...)`；破绽/硬直 `ai.onStagger(duration)`；Boss 在 `roar` 中不进入破绽。
- 延迟落火：`Game.scheduleDelayedAoe({x, radius, delay, total, damage, owner, sourceX, parryable:false, hitstun, knockback, kind})`；Renderer 绘制落点圈/警示线；到期由 `_updateDelayedAoes` 生成爆炸与伤害。

### 7.3 `AV.FXSystem`（`src/game/fx.js`，Bot 03）与调用顺序
- 构造 `new FXSystem({width, height, maxParticles=480, seed})`；`update(dt)`、`resize(w,h)`、`clear()`、`getCounts()`；上限：粒子 480、刀光 96、冲击波 64、火柱 32、陨星 32、焦痕 48、飘字 96、残影 32。
- 生成 API（均为**低分辨率世界坐标**，opts 详见 `docs/bot-reports/03-vfx.md`）：
  `spawnHitSpark(x,y,dir,{color,heavy,crit,count})`、`spawnSlash(x,y,{style,facing,radius,startAngle,endAngle,color,innerColor,life,width,layers,tilt})`、`spawnAfterimage(drawFn,{tint,life,delay,alpha})`、`spawnEmbers(x,y,count,{colors,spread,rise,life,size,gravity,delay})`、`spawnDust(x,y,dir,{})`、`spawnSouls(x,y,count,{colors,spread,rise,life,targetX,targetY})`、`spawnExplosion(x,y,{radius,colors,count,ring,life})`、`spawnShockwave(x,y,{radius,life,color,width,flattened,fill})`、`spawnPillar(x,y,{height,width,life,colors,delay})`、`spawnMeteor(x,y,{startY,delay,life,color})`、`spawnScorch(x,y,{radius,life,color})`、`spawnDamageText` / `spawnText`、`spawnBossBurst`、`spawnReviveBurst`。刀光预设：`light / light3 / heavy / skill_ember / skill_shadow / skill_skyfall / skill_finale / boss`。
- 渲染顺序：`fx.renderBack(ctx)`（贴花/焦痕/残影）→ 角色/投射物 → `fx.render(ctx)`（刀光/冲击环/火柱/陨星/粒子/飘字）。`FXSystem.update` 在顿帧期间**不**推进（由 Game 的 hitstop 分支跳过），镜头震动/闪光用真实时间继续衰减。
- `PixelFont.draw(ctx, text, x, y, {color, scale, align, outline, shadow, alpha})` 仅支持 ASCII 点阵字（数字/`+!?`/大写英文），用于伤害数字/`CRIT`/`PARRY`/`SOUL N`/`REVIVE`；中文由 DOM 承担。

### 7.4 Renderer（`src/render/renderer.js`）
- 构造时读取视口：`lowW = clamp(round(270 × cssW/cssH), 420, 640)`，`lowCanvas` 仅 420–640×270；全屏 Canvas backing = CSS 尺寸 × min(dpr,2)；每帧 `lowCtx` 画完世界/标题后 `ctx.drawImage(low, 0, 0, W, H, 0, 0, canvas.width, canvas.height)`（`imageSmoothingEnabled=false`）。
- 背景三段交叉淡入（中心 x 在 610–700、1160–1240 之间过渡）；前景世界按相机平移；实体/特效受缩放与震动变换；DOM HUD 不在 Canvas 内。
- 角色位置/命中/攻击判定全部用低分辨率世界像素；DOM HUD 用 CSS 像素由 UI 层维护。

## 8. 性能与移动端策略

- 首屏：无图片/字体/音频请求，脚本总量约 260KB 未压缩（24 个 JS/CSS/HTML 文件），无外部请求、无构建；初始化仅创建少量对象与一个离屏 Canvas。
- 每帧：低分辨率画布像素总量 < 640×270×4 buffer；世界绘制用整数坐标 `fillRect`/少量路径；FX 对象数组上限并原地更新；粒子总数上限 480；文字仅用点阵 `fillRect`；DOM HUD 仅在数值变化时改文本，进度条/冷却用 `transform`/高度百分比，不每帧写大段 HTML。
- 输入：Pointer Events `{passive:false}` 且 `touch-action:none`，只阻止按钮行为；不依赖 300ms 点击延迟（用 pointerdown）。
- 移动端 CSS：`--unit: clamp(42px, 11.6vh, 64px)` 控制按钮与技能键；高度 ≤500px 时隐藏装饰性标题侧栏、教学键位表、压缩面板间距；安全区 `env(safe-area-inset-*)`；竖屏门 `@media (orientation: portrait)`。
- 可访问性基础：`aria-label`、进度条 `aria-valuenow`、弹窗 `role=dialog aria-modal`、`prefers-reduced-motion` 缩短动画、按钮 `:focus-visible`。
- 限制：低分辨率放大在非整数倍率下像素大小略不均；粒子/发光在低端机 WebView 上可能掉帧；真机 60fps 未验证（以 QA headless 数据与真机清单为准）。

## 9. 扩展点与约定

- **新技能**：在 `config.skills` 加定义、`skillOrder` 加 id；若需要特殊动作，在 `Player._startSkill/_updateSkill` 加分支；`FXSystem` 可加 `style` 预设；`Progression.conditionMet` 通过 `unlock` 描述；无需触碰广告层。
- **真实 TapTap SDK**：向 `createAdService` 传 `units` 与 `sdk`（或使用 `provider:'taptap'`）；App 只通过 `ensureAdService` 创建；上线前需真机验证生命周期/重复回调/关闭判定（`res.isEnded`），并移除/隐藏本地测试广告模拟项。
- **云存档/后端**：实现与 `Storage` 相同接口的适配器；`Analytics.track` 可接队列上报；广告归因与留存需另行合规设计。
- **多语言/正式文本**：当前 UI 文案主要在 `index.html`、`src/ui/ui.js`、`src/config.js`；建议后续抽 `i18n` 资源，不在本次 MVP。
- **文件边界约定（多 Bot 协作）**：每个 Bot 只修改任务卡列明的文件；跨文件接口（`AV.CONFIG` 字段、事件名、DOM id、`globalThis.AV` 挂载）由主控在契约/规格中冻结；集成由主控合并、修正与验收。
