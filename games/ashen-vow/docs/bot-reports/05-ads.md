# 05 广告/变现 Bot 报告：广告抽象层、本地 Mock 激励视频、TapTap 适配器占位、AdPolicy 与复活状态机

## 任务卡

- **输入**：本任务书；`games/ashen-vow/src/core/` 目录（新项目目录，任务进行中其他 Bot 并行写入了 `analytics.js` 等文件）；主控确定的产品规则（广告位 `revive` / `drop_protect`、冷却 180 秒、每检查点周期 1 次、每场 Boss 战 1 次、单局 2 次、`save.ads` 的 `adState` 结构）。
- **输出**：2 个源码文件 + 1 个单元测试文件 + 1 份报告（本文件）。
- **修改文件范围（仅这 4 个文件）**：
  1. `games/ashen-vow/src/core/ads.js`
  2. `games/ashen-vow/src/core/revive-fsm.js`
  3. `games/ashen-vow/tests/unit/ads.test.js`
  4. `games/ashen-vow/docs/bot-reports/05-ads.md`
- **接口依赖**：不依赖其他未完成模块；不依赖主控尚未写好的 `config.js` / `analytics.js`；默认值写在本模块内，允许构造参数覆盖；浏览器 classic script 与 Node 24 `require` 均可加载，统一挂载到 `globalThis.AV`。
- **验收标准**：`node --check` 两个源文件通过；`node --test games/ashen-vow/tests/unit/ads.test.js` 全绿；mock 广告在真实浏览器中能显示覆盖层并点击领取/关闭/失败降级；不虚构 TapTap 真机联调已完成。

> **TapTap 声明**：本环境没有 TapTap 真机 SDK。`AV.TapTapAdService` 仅是按常见激励视频接口（`tt.createRewardedVideoAd` / `ad.show` / `ad.load` / `ad.onClose` / `ad.onError`）写成的**未真机验证的占位适配器**，上线前必须对照真实 SDK 文档并做真机联调。**本次没有完成、也不声称完成 TapTap 真机接入或联调。**

---

## 1. 实际产出文件

| 文件 | 行数 | 内容 |
| --- | --- | --- |
| `games/ashen-vow/src/core/ads.js` | 935 | `AV.AdService`、`AV.MockAdService`、`AV.TapTapAdService`（占位）、`AV.createAdService`、`AV.AdPolicy` |
| `games/ashen-vow/src/core/revive-fsm.js` | 183 | `AV.REVIVE_STATES`、`AV.ReviveFSM` |
| `games/ashen-vow/tests/unit/ads.test.js` | 1993 | `node:test` + `node:assert/strict` 单元测试，45 个用例（含最小 fake DOM 与 fake TapTap SDK） |
| `games/ashen-vow/docs/bot-reports/05-ads.md` | 本文件 | 报告 |

两个源码文件均为经典脚本 IIFE，无 `import/export`，语法为 ES2017 可覆盖范围（未使用可选链、空值合并、对象展开等；实际以 `var`/`function` 写为主），末尾统一挂载：

```js
(function (global) {
  'use strict';
  var AV = global.AV = global.AV || {};
  // ...
})(typeof window !== 'undefined' ? window : globalThis);
```

---

## 2. 关键 API 清单

### 2.1 `ads.js`

#### `AV.AdService`（抽象基类）

- `new AdService(hooks = {})`：`hooks` 可含 `{ onSuccess, onFail, onCancel }`，作为默认回调；`this.hooks` 可直接替换/增补。
- `isAvailable(placement)` → 基类恒 `false`。
- `showRewarded(placement, handlers = {})` → 基类返回 **rejected Promise**（错误信息含「未实现」），不同步抛出。
- `onSuccess(result)` / `onFail(result)` / `onCancel(result)` → 调用 `this.hooks` 对应回调；回调不存在安全忽略。

**结算约定（Mock / TapTap 子类）**：每次 `showRewarded` 恰好结算一次；同时触发 `handlers` 的一个回调与基类 `onSuccess|onFail|onCancel`（通知默认 hooks）；同一个函数引用同时出现在 `hooks` 与 `handlers` 时只调用一次；结果对象 `{ status, placement, provider, ... }`；`showRewarded` 的 Promise 除基类未实现外**绝不 reject**（用户回调抛错也不会让 Promise reject，错误记录在 `service._lastCallbackError`，不中断清理与第二次回调）。

#### `AV.MockAdService extends AdService`

- 构造：`new MockAdService({ clock = () => Date.now(), durationMs = 3000, mode = 'complete', doc = (typeof document !== 'undefined' ? document : null), hooks = {} } = {})`
  - `mode ∈ { complete, fail, cancel, unavailable }`；非法 mode 抛 `Error`（`mode=xxx`）。
  - 显式 `doc: null` → 纯 Node 无 DOM 路径；不传 `doc` 时在构造时检测全局 `document`（运行时检测，不在加载时固化）。
- 方法：
  - `showRewarded(placement, handlers)` → `Promise<result>`；`placement` 仅 `revive` / `drop_protect`。
  - `isAvailable(placement)` → `mode !== 'unavailable' && (revive | drop_protect)`。
  - `setMode(mode)` / `getMode()` / `getProviderName()`（返回 `'mock'`）/ `getDiagnostics()`（返回 `{ provider: 'mock', mode, active }`）。
  - `destroy()`：清理进行中的广告（按取消结算，`error.code = 'DESTROYED'`，避免 Promise 悬挂）；无进行中广告时安全无操作；实例之后仍可继续使用。
- **结果与错误码**：

| 场景 | 回调 | `result.status` | `result.error.code` | 备注 |
| --- | --- | --- | --- | --- |
| complete 完成并领取 | `onSuccess` | `completed` | — | `simulated: true` |
| fail | `onFail` | `failed` | `SIMULATED_FAIL` | 无 DOM：`durationMs` 后；有 DOM：约 600ms 显示错误，等用户关闭 |
| cancel | `onCancel` | `cancelled` | 无 DOM：`SIMULATED_CANCEL`；有 DOM：`USER_CANCELLED` | 有 DOM：约 600ms 自动关闭，可提前点关闭或按 Escape |
| unavailable | `onFail` | `failed` | `UNAVAILABLE` | 异步 onFail |
| 播放中再次调用 | `onFail`（第二次的 handlers + hooks） | `failed` | `BUSY` | `message: '广告正在播放中'`，不干扰当前广告 |
| 未知 placement | `onFail` | `failed` | `UNKNOWN_PLACEMENT` | 异步 onFail |
| `destroy()` 时进行中 | `onCancel` | `cancelled` | `DESTROYED` | 额外能力 |

- **浏览器覆盖层 DOM（无外部 CSS，全部内联样式）**：
  - 根节点 `data-testid="mock-ad-overlay"`，`role="dialog"`，`aria-modal="true"`；`position: fixed; inset: 0; top/right/bottom/left: 0; z-index: 9999`；挂载到 `document.body`（无 body 时 documentElement）。
  - `data-testid="mock-ad-ribbon"`：文案「本地测试广告 · 非真实广告」。
  - `data-testid="mock-ad-title"`（非必需，额外提供）：`revive` → 「观看广告复活」；`drop_protect` → 「观看广告 · 守护余火」。
  - `data-testid="mock-ad-countdown"`：「广告还剩 N 秒」，每 100ms 用注入 `clock` 刷新，`N = Math.ceil(剩余毫秒 / 1000)`；结束时为「广告还剩 0 秒」。
  - `data-testid="mock-ad-reward"`：初始 `disabled`、文案「观看完成可领取」；倒计时结束后启用、文案「领取奖励」；点击 → `onSuccess({ status:'completed', placement, provider:'mock', simulated:true })`。`durationMs <= 0` 时立即启用，但仍必须用户点击，浏览器中绝不自动发奖。
  - `data-testid="mock-ad-close"`：complete/cancel 文案「关闭广告（不领取奖励）」，fail 文案「关闭」；complete/cancel 点击 → `onCancel`（`USER_CANCELLED`）；fail 点击 → `onFail`（`SIMULATED_FAIL`）。
  - `data-testid="mock-ad-error"`（仅 fail 模式创建）：初始 `display:none`，约 600ms 后显示，文案「广告加载失败（本地模拟）」；不自动关闭，奖励按钮保持禁用。
  - Escape（`key === 'Escape' || 'Esc' || keyCode === 27`）等同点击关闭；监听挂在 `document` 的 `keydown`，结算时移除。
  - 结算顺序：标记 settled → 清 interval/timeout → 移除 keydown → 从父节点移除覆盖层 → 回调 → resolve。结算后 `document.body` 无残留节点、无残留监听/定时器。
- **可复用**：同一实例连续调用 `showRewarded`（成功、关闭、失败、取消、BUSY 干扰之后）均验证可复用。
- `MockAdService` 的 `showRewarded` 路径：未知 placement → BUSY → UNAVAILABLE → 无 DOM / 有 DOM（有 DOM 且 `durationMs > 0` 时先以 100ms 间隔刷新倒计时）。

> 说明：`doc` 传入但缺少 `createElement` 或既无 `body` 也无 `documentElement` 时，按无 DOM 路径处理（保证最小 fake DOM / 异常注入时也不崩）。

#### `AV.TapTapAdService extends AdService`（占位、未真机验证）

- 构造：`new TapTapAdService({ units = {}, sdk = (typeof tt !== 'undefined' ? tt : null), hooks = {} } = {})`；显式 `sdk: null` 不回退全局 `tt`；不传 `sdk` 时读取全局 `tt`。
- `isAvailable(placement)` → `!!(sdk && typeof sdk.createRewardedVideoAd === 'function' && units[placement])`。
- `getProviderName()` → `'taptap'`（额外提供，便于诊断）。
- `showRewarded(placement, handlers)`：
  - 缺 SDK / 缺 unit / sdk 无 `createRewardedVideoAd` → 异步 `onFail`，`error.code = 'SDK_UNAVAILABLE'`，不调用 `createRewardedVideoAd`，不伪造成功。
  - 正常调用 `sdk.createRewardedVideoAd({ adUnitId: units[placement] })`；每次 `showRewarded` 新建一次广告实例；`onClose` 只绑定一次：`res && res.isEnded` → `onSuccess({ status:'completed', placement, provider:'taptap' })`，否则（含无参/`isEnded` 缺失）→ `onCancel({ status:'cancelled', placement, provider:'taptap', error:{ code:'USER_CANCELLED', message } })`；`onError(err)` → `onFail`，保留 `err.code` / `err.message`（或 `errMsg`），缺省 `'AD_ERROR'`。
  - `ad.show()` 拒绝或同步抛出时尝试 `ad.load().then(() => ad.show())`；再次失败 → `onFail`（错误码取异常 code，缺省 `'SHOW_FAILED'`）。
  - 所有同步 throw 均被捕获并异步 `onFail`（`CREATE_FAILED` / `BIND_FAILED` / `UNSUPPORTED_SDK` 等）。
  - 结算一次性由 `settled` 标志保证（`onError` 后再 `onClose` 不会二次回调）。

#### `AV.createAdService(options = {})`

- `options`: `{ provider = 'auto', mode = 'complete', durationMs, units, sdk, doc, clock, hooks }`。
- `provider === 'mock'` → `MockAdService`（`mode/durationMs/doc/clock/hooks` 透传）。
- `provider === 'taptap'` → `TapTapAdService`（无 sdk 也返回实例，`showRewarded` 时异步 `SDK_UNAVAILABLE`）。
- `provider === 'auto'` → 若 `sdk || globalThis.tt` 存在、`typeof createRewardedVideoAd === 'function'` 且 `units` 至少有一个真值项 → TapTap；否则 Mock。
- 未知 provider 抛 `Error('createAdService: 未知的 provider=...')`。

#### `AV.AdPolicy`（频次、冷却与计数，纯逻辑）

- 构造：`new AdPolicy({ cooldownMs = 180000, limits = { perCheckpoint: 1, perBoss: 1, perRun: 2 }, now = () => Date.now() } = {})`；`limits` 可只覆盖部分字段。
- `adState`：`{ lastRequestAt, runRevives, checkpointCycleRevives, bossReviveUsed }`（缺字段按 0 处理；`save.ads` 可原样存取）。
- `canRequest(placement, adState, ctx = {})` → `{ ok, reason, remainingMs, message }`；`ctx = { now, bossActive, carriedSouls }`，`now` 缺省 `this.now()`。
  - 未知 placement → `reason: 'unknown_placement'`，文案「不支持的广告位」。
  - `revive` 检查顺序与文案：
    1. `checkpointCycleRevives >= perCheckpoint` → `'checkpoint_limit'`，「本祭坛周期已用于复活，可在祭坛休息后重置」
    2. `ctx.bossActive && bossReviveUsed >= perBoss` → `'boss_limit'`，「本场 Boss 战已使用过广告复活」
    3. `runRevives >= perRun` → `'run_limit'`，「本次旅程的广告复活次数已用完」
    4. `remaining = cooldownMs - (now - lastRequestAt)`；`remaining > 0` → `'cooldown'`，`remainingMs = remaining`，「广告冷却中，还剩 MM:SS」（`MM:SS` 用 `countdownText` 向上取整秒）
    5. 全部通过 → `{ ok: true, reason: null, remainingMs: 0, message: '' }`
  - `drop_protect`：先 `ctx.carriedSouls > 0`（否则 `'no_souls'`，「当前没有可守护的余火」），再同上冷却；不检查/不占用 revive 配额。
  - 冷却边界：`now - lastRequestAt >= cooldownMs` 视为结束。
- `beginRequest(placement, adState, ctx = {})`：先 `canRequest`（用同一个 `now`）；不通过原样返回；通过则立即 `adState.lastRequestAt = now`，返回 `{ ok:true, reason:null, remainingMs:0, message:'', requestAt: now }`。失败/取消/加载失败只调用过 `beginRequest` 时冷却照常生效、计数不增加。
- `applyReviveSuccess(adState, ctx = {})`：原地 `runRevives += 1`、`checkpointCycleRevives += 1`；仅 `ctx.bossActive` 时 `bossReviveUsed += 1`；返回同一 `adState`。
- `applyDropProtectSuccess(adState)`：不改任何计数，返回同一 `adState`。
- `AdPolicy.countdownText(ms)` 静态方法 & `policy.countdownText(ms)` 实例方法：`Math.ceil(max(0, ms)/1000)` 后输出 `MM:SS`（分钟超过 99 时不截断，如 `100:00`；非法值按 0 → `00:00`）。

### 2.2 `revive-fsm.js`

- 导出 `AV.REVIVE_STATES = { ALIVE, DEAD, OFFER_REVIVE, AD_PLAYING, REVIVE, CHECKPOINT }` 与 `AV.ReviveFSM`。
- `new ReviveFSM({ onChange, now } = {})`（`now` 为额外可选项，仅用于 `history[].at`；默认 `Date.now`）。
  - 字段：`state`（初始 `ALIVE`）、`history`（`{from, to, event, at}`）、`context`（`{offer, ad, result, error}`，初始全 `null`）。
- 迁移表：

| 方法 | 允许的 from | to | event | context 变化 |
| --- | --- | --- | --- | --- |
| `die(payload = {})` | `ALIVE` | `DEAD` 然后自动 `OFFER_REVIVE`（两次迁移、两次 onChange、history 两条） | `die`、`offer` | `offer = payload`；`ad/result/error = null` |
| `beginAd(placement)` | `OFFER_REVIVE` | `AD_PLAYING` | `beginAd` | `ad = { placement }`；`error = null`；placement 仅 `revive` / `drop_protect`，否则抛错且状态不变 |
| `adSuccess(result = {})` | `AD_PLAYING` | `revive` → `REVIVE`；`drop_protect` → `CHECKPOINT` | `adSuccess` | `result = { outcome:'revive', reason:'ad' }` 或 `{ outcome:'checkpoint', reason:'drop_protected' }` |
| `adFail(result = {})` | `AD_PLAYING` | `OFFER_REVIVE` | `adFail` | `error = { kind:'fail', ...result }`；保留 `offer`；`ad = null` |
| `adCancel(result = {})` | `AD_PLAYING` | `OFFER_REVIVE` | `adCancel` | `error = { kind:'cancel', ...result }`；保留 `offer`；`ad = null` |
| `chooseCheckpoint(payload = {})` | `OFFER_REVIVE`、`DEAD` | `CHECKPOINT` | `chooseCheckpoint` | `result = { outcome:'checkpoint', reason:'player_choice', ...payload }`；`ad/error = null` |
| `respawnComplete()` | `REVIVE`、`CHECKPOINT` | `ALIVE` | `respawnComplete` | `ad/result/error = null`（`offer` 保留，按任务书只列了这三项） |
| `reset()` | 任意（含 `ALIVE`） | `ALIVE` | `reset` | 清空 `context` 全部字段（`history` 继续记录） |

- 非法迁移：`throw new Error('ReviveFSM 非法迁移：from=... to=... event=...')`，错误信息含 from/to/event；先校验、后修改，失败时 `state` / `context` / `history` 均不变。非法 placement 的错误信息同样包含 `from=... to=AD_PLAYING event=beginAd`。
- `onChange({ from, to, event, context })` 每次迁移调用一次；先完成 `state`、`context`、`history` 更新再调用；`onChange` 内抛错被捕获（存 `_lastOnChangeError`），不破坏状态一致性、不阻断后续迁移。
- 不负责计费/冷却/发奖/扣资源。

---

## 3. 与任务书的偏差与补充说明

均为兼容性补充，未删减任务书要求：

1. **额外 API**：`MockAdService.destroy()`（任务书“允许提供”）；`MockAdService.getProviderName()`、`TapTapAdService.getProviderName()`；`ReviveFSM` 构造可选 `now` 时钟；`history` 每条记录都带 `at`（任务书为 `at?`）。
2. **`die()` 的两步事件名**：`ALIVE→DEAD` 用 `event:'die'`，`DEAD→OFFER_REVIVE` 用 `event:'offer'`（任务书只规定两次迁移与 history 内容，未规定第二步 event 名；其余迁移 event 与方法名一致，`reset` 按任务书用 `'reset'`）。
3. **回调异常处理**：`notify` 捕获 hooks/handlers 抛错并记录 `service._lastCallbackError`，以保证“恰好结算一次 / 清理后 resolve / 绝不 reject”。直接调用基类 `onSuccess/onFail/onCancel` 仍原样传播 hook 异常。
4. **额外错误码**（任务书未指定的失败分支）：Mock `UNKNOWN_PLACEMENT`（未知 placement）、`DESTROYED`（destroy）；TapTap `CREATE_FAILED`、`BIND_FAILED`、`UNSUPPORTED_SDK`、`AD_ERROR`、`SHOW_FAILED`；TapTap 的 `onFail` 错误对象只保留 `{ code, message }`，不附原始 `err` 引用。
5. **TapTap `onClose` 缺省行为**：`onClose` 回调未提供（非函数）时按 `UNSUPPORTED_SDK` 异步失败，避免永远悬挂；缺 `onError` 仍可工作（只依赖 show 失败链）。
6. **`respawnComplete()` 不清 `context.offer`**：严格按任务书“清空 `context.ad`、`context.result`、`context.error`”；`offer` 在下一次 `die()` 时覆盖。若主控希望回生后立即清空，可调用 `reset()`（但 `reset` 也会记录一条 history）。
7. **`reset()` 在 `ALIVE` 下也记录 `ALIVE→ALIVE` 的 `reset` 迁移**（“任意状态 → ALIVE”与“仍可记录 history”）。
8. **`drop_protect` 成功后的 `context.ad`**：`adSuccess` 后保留 `context.ad = { placement:'drop_protect' }`，`respawnComplete` 时清空；`context.result` 按任务书设置。
9. **Mock 模式校验**：`mode` 非法时抛错（不是静默回退）。
10. **`isAvailable` 与 `showRewarded` 的判定顺序**：Mock 先判未知 placement，再判 BUSY，再判 UNAVAILABLE。
11. **`createAdService` 的 auto**：`units` 需至少有一个真值项才选 TapTap；未知 provider 抛错。

---

## 4. 测试命令与真实输出摘要

环境：macOS，Node `v24.22.0`，Google Chrome `158.0.8127.110`（headless=new，真实 Chromium 渲染引擎）。未安装任何 npm 依赖。

### 4.1 语法检查（通过）

```sh
node --check games/ashen-vow/src/core/ads.js && node --check games/ashen-vow/src/core/revive-fsm.js
# 输出为空，退出码 0；随后打印 SYNTAX OK
```

### 4.2 单元测试（全绿，连续跑 3 次结果一致）

```sh
node --test games/ashen-vow/tests/unit/ads.test.js
```

真实输出摘要（最后一次）：

```text
ℹ tests 45
ℹ suites 0
ℹ pass 45
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4543.689167
```

- 45 个用例全部通过；单次总耗时约 4.5s（每个用例自身均 < 1s；用到 600ms 模拟延时的用例实际约 680~750ms）。
- 测试覆盖：
  - `AdService` 基类：5 个方法存在、`isAvailable=false`、rejected Promise 不同步抛出、hooks 缺省安全；
  - `MockAdService` 无 DOM：complete/fail/cancel/unavailable/未知 placement/BUSY、hooks 与 handlers 各一次、同函数去重、连续复用、setMode/getMode/getDiagnostics、回调抛错不 reject；
  - `MockAdService` 注入 fake DOM：覆盖层属性与样式（fixed/inset/zIndex≥9000/role/aria-modal）、ribbon 文案、标题、倒计时（假时钟验证向上取整与 0 秒、真实时钟验证 100ms 刷新）、按钮禁用→启用/文案、点击领取、点击关闭取消、Escape 取消/失败、fail 模式约 600ms 才显示错误且不自动关闭、cancel 模式约 600ms 自动取消、提前关闭、`durationMs<=0` 立即启用按钮但仍需点击、BUSY 不干扰当前覆盖层、同实例复用、未传 `doc` 时读取全局 `document`、`destroy()`、DOM/监听/定时器清理；
  - `TapTapAdService`（fake sdk）：缺 SDK/缺 unit 异步 `SDK_UNAVAILABLE`、`isEnded=true→onSuccess`、`isEnded=false`/无参→onCancel、`onError→onFail`、每条路径恰好一次、show 失败→load→show 成功、load 失败/二次 show 失败→onFail、create/show 同步 throw 被保护、同函数去重；
  - `createAdService`：mock/taptap/自动选择（无 sdk、无 units、sdk 不可用、有 sdk+units、全局 `tt`、显式 `sdk:null`）、参数透传、未知 provider；
  - `AdPolicy`：默认值与首次可请求、检查顺序与文案、冷却边界（恰好 180000ms 通过 / 179999ms 拒绝并返回 `remainingMs:1`）、自定义冷却与 limits、`beginRequest` 写入 `lastRequestAt`、仅请求未成功仍计冷却且不扣次数、检查点/Boss/单局完整流程、`applyReviveSuccess` 计数、`drop_protect` 无余火/冷却/不占 revive 配额、`applyDropProtectSuccess` 不改计数、`countdownText` 静态/实例；
  - `ReviveFSM`：完整成功路径、失败/取消回 Offer 再选 Checkpoint、drop_protect 成功直达 Checkpoint、`adFail()/adCancel()` 无参默认、`die()` 无 payload、`chooseCheckpoint` 的 `DEAD` 分支、全部非法迁移（含非法 placement、重复 beginAd）抛错且状态/context/history 不变、`respawnComplete`、`reset` 任意状态、history 含 `at`、onChange 次数与抛错一致性。

### 4.3 真实浏览器验收（headless Chrome，加载仓库内 `ads.js` 本体）

- 方式：临时 harness（`/tmp/av-ads-browser-check/`，**不在仓库内**）用 `<script src="file:///.../games/ashen-vow/src/core/ads.js">` 直接加载仓库源码；以 `--headless=new --virtual-time-budget=15000 --dump-dom` 运行真实 DOM/事件/计时器路径，把断言结果写入页面 `<pre>` 后读取。
- 结果：`title: DONE failures=0`；**41 条断言 PASS，0 FAIL，0 EXCEPTION**。覆盖：
  - 覆盖率层存在、`role=dialog`/`aria-modal`、computed `position: fixed`、`z-index: 9999`、`getBoundingClientRect()` 尺寸 `756x413` 与视口 `756x413` 一致（`inset:0` 生效）；
  - ribbon 文案「本地测试广告 · 非真实广告」、标题「观看广告复活」/「观看广告 · 守护余火」；
  - 倒计时初始「广告还剩 1 秒」、倒计时结束前点击奖励无效、300ms 后按钮启用且文案「领取奖励」、点击后 `onSuccess` 返回 `{status:'completed',placement:'revive',provider:'mock',simulated:true}`、hook 调用 1 次、覆盖层移除、`active=false`；
  - `durationMs:0` 立即启用但 80ms 内不自动成功，点关闭 → `onCancel/USER_CANCELLED` 且覆盖层移除；
  - Escape 取消（`USER_CANCELLED`）；fail 模式错误节点初始 `display:none`，约 600ms 后 `display:block`、文案「广告加载失败（本地模拟）」、覆盖层不自动关闭、奖励仍禁用、点关闭 → `onFail/SIMULATED_FAIL`、覆盖层移除；
  - cancel 模式自动取消（`USER_CANCELLED`）且覆盖层移除；
  - BUSY 返回且不替换当前覆盖层、当前广告仍可关闭、同一实例再次 `showRewarded` 可创建/清理覆盖层；最终无残留覆盖层。
- 另用同一 harness 生成过一张覆盖层截图 `/tmp/av-ads-browser-check/overlay.png`（未纳入仓库；当前模型无图像输入能力，未做人工视觉评审，结论以 DOM/计算样式/几何尺寸断言为准）。

未在仓库内新增任何测试 harness 文件；`/tmp` 下的临时文件不属于交付物。

---

## 5. 未完成 / 风险 / 主控接入 UI 时注意

### 5.1 未完成与风险

1. **TapTap 真机 SDK 未接入、未验证**：`TapTapAdService` 只通过了 fake sdk 单测；真实 `tt` 的接口形状（`ad.load` 是否返回 Promise、`onClose` 是否支持取消绑定、`onError` 错误码、多次展示是否需要复用同一实例）均未核实。**上线前必须对照 TapTap 官方激励视频文档与真机联调**；在此之前不要把 `provider:'auto'` 直接用于会命中真实 `tt` 的线上环境（建议显式 `provider:'mock'` 或由主控用开关隔离）。
2. **TapTap 回调悬挂风险**：占位实现假设 `ad.show()` 成功后必定回调 `onClose`（或 `onError`）；真实 SDK 若在异常路径下两边都不回调，Promise 会悬挂。真机联调时需补充超时/兜底策略（本模块未擅自加超时，以免与真实 SDK 行为冲突）。
3. **键盘事件**：mock 在 `document` 上监听 `keydown` 处理 Escape，仅 `preventDefault()`，未 `stopPropagation()`。若主控/其他模块也在 `document`/`window` 上监听 Escape（暂停菜单等），需约定互斥，或在覆盖层期间屏蔽游戏输入；监听只存在于广告显示期间，结算时移除。
4. **焦点管理**：覆盖层设置 `role="dialog"`/`aria-modal="true"`，但未做焦点陷阱/焦点回填（任务书未要求）；如需无障碍强化，由 UI 层后续补充。
5. **z-index 层次**：mock 覆盖层 `z-index: 9999`；若游戏内已有更高层级（如全局加载、系统弹窗），需保持游戏 UI 低于 9000 或由主控调整。
6. **样式兼容**：同时写 `inset: 0` 与 `top/right/bottom/left: 0`，老浏览器忽略 `inset` 仍能满屏；字体为系统字体栈，无外网资源。
7. **`context.offer` 保留**：`respawnComplete()` 后 `offer` 仍指向最后一次死亡的 payload（按任务书只清 `ad/result/error`）；若调用方复用/序列化 `context` 且不希望保留旧数据，请改用 `reset()` 或在回生后自行清空。
8. **`_lastCallbackError` / `_lastOnChangeError`**：内部诊断字段（非稳定公共 API），回调抛错被吞并记录于此；主控若需要上报，可在结算后读取并接入 `analytics`。

### 5.2 主控接入注意（流程建议）

- **存档字段**：`save.ads` 直接使用 `{ lastRequestAt: 0, runRevives: 0, checkpointCycleRevives: 0, bossReviveUsed: 0 }`，`AdPolicy` 会原地更新；每次 `beginRequest` 成功后**立即持久化**（失败/取消也计冷却，因为 `lastRequestAt` 已写入）。
- **推荐调用顺序（复活）**：
  1. 玩家死亡 → `fsm.die({ x, carriedSouls, bossActive })`（onChange 会先收到 `DEAD` 再收到 `OFFER_REVIVE`，注意不要对 `DEAD` 做重复 UI 弹窗）；
  2. 询问 `policy.canRequest('revive', save.ads, { bossActive, carriedSouls, now })`；不允许则展示对应中文文案（策略已给出，不诱导、不制造恐慌）；
  3. 允许 → `policy.beginRequest(...)` → 持久化 → `fsm.beginAd('revive')` → `adService.showRewarded('revive', handlers)`；
  4. 成功：`fsm.adSuccess(result)`（→ `REVIVE`），随后 `policy.applyReviveSuccess(save.ads, { bossActive })` 并持久化，再发奖/复活；
  5. 失败/取消：`fsm.adFail(result)` / `fsm.adCancel(result)`（→ `OFFER_REVIVE`，可用 `context.error.kind` 区分），**不要**调用 `applyReviveSuccess`；冷却仍生效，界面回到复活选择（可重试或 `chooseCheckpoint`）；
  6. `policy.applyDropProtectSuccess` 不改计数；只有 `fsm.state` 变为 `REVIVE`/`CHECKPOINT` 且 `context.result` 确认成功后才发奖/扣资源；`respawnComplete()` 后回到 `ALIVE`。
- **周期计数重置**（由主控在对应时机写入 `save.ads`）：到祭坛休息 → `checkpointCycleRevives = 0`；新开一局 → `runRevives = 0`；进入 Boss 战 → `bossReviveUsed = 0`。`AdPolicy` 本身不做这些重置。
- **`drop_protect`**：`ctx.carriedSouls > 0` 才能请求；与 `revive` 共用同一个 `lastRequestAt` 冷却，但不检查/不占用 revive 的检查点/Boss/单局配额。
- **UI 选择器约定（`data-testid`）**：`mock-ad-overlay`、`mock-ad-panel`、`mock-ad-ribbon`、`mock-ad-title`、`mock-ad-countdown`、`mock-ad-reward`、`mock-ad-close`、`mock-ad-error`。结算清理由 `MockAdService` 内部完成（移除 overlay、清 interval/timeout、移除 document keydown）；主控不要手动删除覆盖层节点，否则 Promise 仍会等待用户/定时器结算。页面卸载/强制切场景时可调用 `mockService.destroy()`（进行中的广告按 `DESTROYED` 取消结算并清理 DOM）。
- **Promise 语义**：`MockAdService` / `TapTapAdService` 的 `showRewarded` 永远 resolve（不会 reject）；`status` 取值 `'completed' | 'failed' | 'cancelled'`，请按 `status` + `error.code` 分支处理，不要只依赖 `try/catch`。
- **Node 测试/无浏览器环境**：传入 `doc: null`（或使用 `AV.createAdService({ provider:'mock', doc:null })`）走纯计时器路径；有 DOM 时 `durationMs <= 0` 仍需用户点击领取，不会自动发奖。

---

## 6. `git status --short ashen-vow` 核对

在本报告写入后执行（2026-12-20 22:22 前后）：

```sh
$ git status --short ashen-vow
?? games/ashen-vow/

$ git status --short --untracked-files=all ashen-vow
?? games/ashen-vow/docs/02-game-design.md
?? games/ashen-vow/docs/bot-reports/05-ads.md
?? games/ashen-vow/src/audio/audio.js
?? games/ashen-vow/src/config.js
?? games/ashen-vow/src/core/ads.js
?? games/ashen-vow/src/core/analytics.js
?? games/ashen-vow/src/core/revive-fsm.js
?? games/ashen-vow/src/game/boss-ai.js
?? games/ashen-vow/src/game/enemies.js
?? games/ashen-vow/src/game/fx.js
?? games/ashen-vow/src/game/game.js
?? games/ashen-vow/src/game/player.js
?? games/ashen-vow/src/render/pixel-font.js
?? games/ashen-vow/tests/unit/ads.test.js
?? games/ashen-vow/tests/unit/fx.test.js
```

说明：

- `games/ashen-vow/` 整个目录在当前 HEAD（`4ddd573`）下尚未被 git 跟踪，所以 `git status --short ashen-vow` 折叠为 `?? games/ashen-vow/`；用 `--untracked-files=all` 展开后可见全部未跟踪文件。
- 属于本 Bot 的 4 个文件（均为新增）是：
  - `games/ashen-vow/src/core/ads.js`
  - `games/ashen-vow/src/core/revive-fsm.js`
  - `games/ashen-vow/tests/unit/ads.test.js`
  - `games/ashen-vow/docs/bot-reports/05-ads.md`
- 其余 11 个未跟踪文件（`docs/02-game-design.md`、`src/audio/audio.js`、`src/config.js`、`src/core/analytics.js`、`src/game/*`、`src/render/pixel-font.js`、`tests/unit/fx.test.js`）是同期其他 Bot 并行产出，**不是本 Bot 修改的**；本 Bot 的写操作仅针对上面 4 个路径（例如 `analytics.js` 的 mtime 为 22:17:55，早于本 Bot 的写入；`config.js` 为 22:16:51）。因 `games/ashen-vow/` 整体未跟踪，git 无法用 diff 区分作者，此处如实列出实际状态。
- 交付时 3 个源码/测试文件 SHA-256（便于主控核对）：
  - `ads.js`：`a5588f249f972525acafa5d04e144ca743cd9163085920f6e934d9ae98c650ab`
  - `revive-fsm.js`：`6f754ab09ea9158879fd095f12654d2d81508d328b79c856c7c5afc2fb19843a`
  - `ads.test.js`：`e3072afcb6a49b6ff210ddd83156d80ceb44d1bcc15289d118fffd31ebe07923`
- 本 Bot 未安装任何 npm 依赖、未引用外网资源、未修改任务书之外的仓库文件；真实浏览器验收用的 harness 与截图只放在 `/tmp/av-ads-browser-check/`，不在仓库内。
