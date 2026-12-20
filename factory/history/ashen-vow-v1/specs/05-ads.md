你是《烬誓 ASHEN VOW》项目的「广告/变现 Bot」。请实现广告抽象层、本地 mock 激励视频、TapTap 适配器占位、广告频次策略与复活状态机，并写单元测试。**只允许修改下列文件**，不要改其他 Bot 或主控的文件，不要安装 npm 依赖，不要引用外网资源。

## 任务卡（先写进报告开头）
- 输入：本任务书；`ashen-vow/src/core/` 目录；主控确定的产品规则（见下）。
- 输出：2 个源码文件 + 1 个单元测试文件 + 1 份报告。
- 修改文件范围（仅这 4 个文件）：
  1. `ashen-vow/src/core/ads.js`
  2. `ashen-vow/src/core/revive-fsm.js`
  3. `ashen-vow/tests/unit/ads.test.js`
  4. `ashen-vow/docs/bot-reports/05-ads.md`
- 接口依赖：不依赖其他未完成模块；浏览器 classic script 与 Node 24 `require` 均可加载。统一挂载到 `globalThis.AV`。
- 验收标准：`node --check` 两个源文件通过；`node --test ashen-vow/tests/unit/ads.test.js` 全绿；mock 广告在真实浏览器中能显示覆盖层并点击领取/关闭/失败降级；不虚构 TapTap 真机联调已完成。

## 编码约定
- 所有源码用经典脚本 IIFE 包裹，禁止 `import/export`：
  ```js
  (function (global) {
    'use strict';
    var AV = global.AV = global.AV || {};
    // ...
    AV.AdService = AdService;
    // ...
  })(typeof window !== 'undefined' ? window : globalThis);
  ```
- 代码用 ES2017 语法即可，避免依赖 DOM 之外的环境；Node 中 `globalThis.AV` 可用。测试用 Node 内置 `node:test` + `node:assert/strict`，并自行 `require('../../src/core/ads.js')` 等（相对测试文件路径）。
- 不得依赖主控尚未写好的 `config.js` 或 `analytics.js`；默认值写在本模块内，也允许构造参数覆盖。
- 不得用 `setInterval` 泄漏；所有计时器在结算/销毁时清理。浏览器 DOM 在调用时再检测（`typeof document !== 'undefined'` 或注入的 `doc`）。

## 一、`ads.js`
### 1. `AV.AdService` 抽象基类
- 构造函数 `new AdService(hooks = {})`，`hooks` 可含 `{onSuccess, onFail, onCancel}`，作为默认回调。
- 必须显式包含以下方法：`isAvailable(placement)`（基类返回 `false`）、`showRewarded(placement, handlers = {})`（基类应 reject/抛错说明未实现，但返回 rejected Promise 不要同步炸调用方）、`onSuccess(result)`、`onFail(result)`、`onCancel(result)`。后三个方法调用 `hooks` 中对应回调（不存在则安全忽略）。
- 子类每次 `showRewarded` 必须**恰好结算一次**：触发 `handlers.onSuccess|onFail|onCancel` 中一个 **且** 调用基类对应 `onSuccess|onFail|onCancel` 通知默认 hooks（同一个回调若同时出现在 hooks 与 handlers 中只算一个来源，不要重复调用同一个函数）。返回 Promise，resolve 为结果对象 `{status, placement, provider, ...}`。绝不 reject（除非基类未实现）。

### 2. `AV.MockAdService extends AdService`
- 构造：`new MockAdService({ clock = () => Date.now(), durationMs = 3000, mode = 'complete', doc = (typeof document !== 'undefined' ? document : null), hooks = {} } = {})`。
- `mode` 取值：`'complete'`（正常）、`'fail'`（模拟加载失败）、`'cancel'`（模拟用户中途关闭）、`'unavailable'`（不可用）。提供 `setMode(mode)`、`getMode()`、`getProviderName()` 返回 `'mock'`、`getDiagnostics()` 返回 `{provider:'mock', mode, active}`。
- `isAvailable(placement)`：`mode !== 'unavailable'`；未知 placement 也返回 false（只支持 `revive` 与 `drop_protect`）。
- `showRewarded(placement, handlers = {})`：
  - 若当前已有广告进行中：立即异步调用 `onFail({status:'failed', placement, provider:'mock', error:{code:'BUSY', message:'广告正在播放中'}})` 并返回 resolved 结果，不干扰当前广告。
  - 若 `mode === 'unavailable'`：异步 `onFail`，`error.code='UNAVAILABLE'`。
  - 当 `doc` 为 null（纯 Node 测试）：无需 DOM，按 `durationMs` 后自动完成（complete→onSuccess，fail→onFail，cancel→onCancel）；`error` 可给 `{code:'SIMULATED_FAIL'|'SIMULATED_CANCEL', message}`。
  - 当 `doc` 存在：创建一个覆盖整个视口的模态覆盖层（`position:fixed; inset:0; z-index` 高于游戏 UI，建议 ≥ 9000；内联样式为主，不依赖外部 CSS）。结构/文案要求：
    - 根节点 `data-testid="mock-ad-overlay"`，并设 `role="dialog" aria-modal="true"`。
    - 顶部醒目标注 `data-testid="mock-ad-ribbon"`：文案必须包含「本地测试广告 · 非真实广告」。
    - 标题：`revive` → 「观看广告复活」；`drop_protect` → 「观看广告 · 守护余火」。
    - 倒计时 `data-testid="mock-ad-countdown"`，文案「广告还剩 N 秒」，按 100ms 刷新（剩余秒数向上取整）；倒计时结束前奖励按钮为 `disabled`。
    - 奖励按钮 `data-testid="mock-ad-reward"`：初始禁用，文案「观看完成可领取」；倒计时结束后启用，文案「领取奖励」；点击后 → `onSuccess`，结果 `{status:'completed', placement, provider:'mock', simulated:true}`。
    - 关闭按钮 `data-testid="mock-ad-close"`：文案「关闭广告（不领取奖励）」，任何时刻点击在 complete 模式下都 → `onCancel`（error.code='USER_CANCELLED'）；在 fail 模式下文案可为「关闭」，点击 → `onFail`。
    - `mode === 'fail'`：打开后约 600ms 显示 `data-testid="mock-ad-error"` 文案「广告加载失败（本地模拟）」，奖励按钮保持禁用，等待用户点关闭按钮后调用 `onFail`（不要自动关闭）。
    - `mode === 'cancel'`：打开后约 600ms 自动关闭并调用 `onCancel`（模拟用户中途关闭），结果 error.code='USER_CANCELLED'；关闭按钮仍可提前触发取消。
    - 按 Escape 键等同点击关闭（调用取消或失败，取决于当前模式）。
    - `mode === 'complete'` 但 `durationMs <= 0`：立即启用奖励按钮，仍需用户点击「领取奖励」才 onSuccess（浏览器中不得自动发奖）。
    - 结算后必须移除覆盖层、清定时器、移除键盘监听；不得残留 DOM。
  - 同一实例连续多次 showRewarded 必须可复用。
- 允许提供 `destroy()` 清理。

### 3. `AV.TapTapAdService extends AdService`（真机接入占位，未验证）
- 构造：`new TapTapAdService({ units = {}, sdk = (typeof tt !== 'undefined' ? tt : null), hooks = {} } = {})`；`units` 形如 `{revive:'adunit-xxx', drop_protect:'adunit-yyy'}`。
- `isAvailable(placement)`：`sdk && typeof sdk.createRewardedVideoAd === 'function' && !!units[placement]`。
- `showRewarded(placement, handlers)`：真正调用 `sdk.createRewardedVideoAd({ adUnitId: units[placement] })`，绑定一次性的 `onClose(res => (res && res.isEnded) ? onSuccess : onCancel)` 与 `onError(err => onFail)`，`ad.show()` 失败时尝试 `ad.load().then(() => ad.show())`，再失败则 `onFail`。保护同步 throw。不得伪造成功。缺 SDK/缺 unit → 异步 onFail，`error.code='SDK_UNAVAILABLE'`。
- 在文件顶部/报告里注明：本环境没有 TapTap 真机 SDK，此适配器仅按常见激励视频接口写成**未真机验证的占位**，上线前必须用真实 SDK 文档和真机联调。不要写“已接入 TapTap”。

### 4. `AV.createAdService(options = {})`
- `options`: `{provider='auto', mode='complete', durationMs, units, sdk, doc, clock, hooks}`。
- `provider==='mock'` → Mock；`'taptap'` → TapTap；`'auto'` → 若 `sdk || globalThis.tt` 存在且能创建激励广告且有 units 则 TapTap，否则 Mock。返回实例。

### 5. `AV.AdPolicy`（频次、冷却与计数，纯逻辑）
- 构造：`new AdPolicy({ cooldownMs = 180000, limits = { perCheckpoint: 1, perBoss: 1, perRun: 2 }, now = () => Date.now() } = {})`。
- `adState` 形如 `{lastRequestAt: 0, runRevives: 0, checkpointCycleRevives: 0, bossReviveUsed: 0}`（主控存档 `save.ads` 会原样使用该结构）。
- `canRequest(placement, adState, ctx = {})` → `{ok, reason, remainingMs, message}`：
  - `ctx`: `{now, bossActive, carriedSouls}`；`now` 缺省用 `this.now()`。
  - 未知 placement → `reason:'unknown_placement'`。
  - `revive` 依次检查：本检查点周期次数（`checkpointCycleRevives >= perCheckpoint` → `reason:'checkpoint_limit'`，文案「本祭坛周期已用于复活，可在祭坛休息后重置」）、Boss 战限制（`ctx.bossActive && bossReviveUsed >= perBoss` → `reason:'boss_limit'`，文案「本场 Boss 战已使用过广告复活」）、单局限制（`runRevives >= perRun` → `reason:'run_limit'`，文案「本次旅程的广告复活次数已用完」）、冷却（`remaining = cooldownMs - (now - lastRequestAt)`；`remaining > 0` → `reason:'cooldown'`，`remainingMs: remaining`，文案「广告冷却中，还剩 MM:SS」）。全部通过 → `{ok:true, reason:null, remainingMs:0, message:''}`。
  - `drop_protect` 依次检查：`ctx.carriedSouls > 0`（否则 `reason:'no_souls'`，文案「当前没有可守护的余火」）、冷却（同上）；不占用 revive 次数配额，`ok` 时同样受 180 秒冷却约束。
  - 冷却边界：`now - lastRequestAt >= cooldownMs` 即视为冷却结束。
- `beginRequest(placement, adState, ctx = {})`：先 `canRequest`；不通过原样返回；通过则**立即** `adState.lastRequestAt = now`，返回 `{ok:true, reason:null, remainingMs:0, message:'', requestAt: now}`。调用方负责持久化。**失败/取消/加载失败也计入冷却**（因为请求已发出），但不扣任何复活/守护次数。
- `applyReviveSuccess(adState, ctx = {})`：原地更新并返回 adState：`runRevives += 1`、`checkpointCycleRevives += 1`；若 `ctx.bossActive` 则 `bossReviveUsed += 1`。
- `applyDropProtectSuccess(adState)`：不改动任何计数（可返回 adState）。
- `countdownText(ms)` 静态/实例方法：返回 `MM:SS`（向上取整秒）。
- 所有提示文案用中文，不诱导、不制造恐慌。

## 二、`revive-fsm.js`
- 导出 `AV.REVIVE_STATES = { ALIVE:'ALIVE', DEAD:'DEAD', OFFER_REVIVE:'OFFER_REVIVE', AD_PLAYING:'AD_PLAYING', REVIVE:'REVIVE', CHECKPOINT:'CHECKPOINT' }` 与 `AV.ReviveFSM`。
- 构造：`new ReviveFSM({ onChange } = {})`；`state` 初始 `ALIVE`，`history` 记录每次迁移 `{from,to,event,at?}`，`context` 保存 `{offer, ad, result, error}`。
- 迁移规则（非法迁移必须 `throw new Error`，错误信息含 from/to/event；状态不变）：
  1. `die(payload = {})`：仅 `ALIVE` → 先到 `DEAD`，随后自动进入 `OFFER_REVIVE`（onChange 分别收到 DEAD、OFFER_REVIVE 两次，或至少能看出经过 DEAD；`history` 中要同时有 `ALIVE→DEAD` 与 `DEAD→OFFER_REVIVE`）。`payload` 存入 `context.offer`（如 `{x, carriedSouls, bossActive}`）。返回当前状态。
  2. `beginAd(placement)`：仅 `OFFER_REVIVE` → `AD_PLAYING`；placement 只能是 `'revive'` 或 `'drop_protect'`，否则抛错；记录 `context.ad = {placement}`。
  3. `adSuccess(result = {})`：仅 `AD_PLAYING`；placement 为 `revive` → `REVIVE`，`context.result = {outcome:'revive', reason:'ad'}``；placement 为 `drop_protect` → `CHECKPOINT`，`context.result = {outcome:'checkpoint', reason:'drop_protected'}`。返回新状态。
  4. `adFail(result = {})` / `adCancel(result = {})`：仅 `AD_PLAYING` → 回到 `OFFER_REVIVE`；`context.error = {kind:'fail'|'cancel', ...result}`；保留 offer，清空 ad。返回 `OFFER_REVIVE`。
  5. `chooseCheckpoint(payload = {})`：仅 `OFFER_REVIVE` 或 `DEAD` → `CHECKPOINT`；`context.result = {outcome:'checkpoint', reason:'player_choice', ...payload}`。
  6. `respawnComplete()`：仅 `REVIVE` 或 `CHECKPOINT` → `ALIVE`；清空 `context.ad`、`context.result`、`context.error`。返回 `ALIVE`。
  7. `reset()`：任意状态 → `ALIVE`，清空 context（仍可记录 history，event 用 `'reset'`）。
- `onChange` 每次迁移调用一次，参数 `{from, to, event, context}`；onChange 内抛错不应破坏状态一致性（先完成状态更新再调用）。
- 不负责计费/冷却（由 AdPolicy 做），不负责发奖/扣资源（由调用方只在成功迁移后做）。

## 三、测试 `tests/unit/ads.test.js`
至少覆盖：
- AdService 基类 hooks 与四个方法存在；Mock 正常完成（Node 无 DOM 模式 + 使用注入的最小 fake document 模式各测一次，覆盖覆盖层创建、倒计时/奖励按钮启用、点击领取、点击关闭取消、DOM 清理）；`durationMs<=0` 在假 DOM 下仍需点击领取。
- Mock 的 fail / cancel / unavailable / BUSY / 连续两次调用复用；每个路径恰好回调一次且 hooks 与 handlers 都收到；fragment 级不自动成功。
- TapTapAdService：缺 SDK/缺 unit 异步 onFail；用 fake sdk 验证 `isEnded=true → onSuccess`、`isEnded=false → onCancel`、onError → onFail。
- `createAdService` 的 auto/mock/taptap 选择。
- AdPolicy：首次可请求；每个检查点周期限 1；Boss 战限 1（仅当 bossActive）；单局限 2；冷却不足/恰好 180000ms 边界；beginRequest 写入 lastRequestAt；失败后（模拟只 beginRequest 不 apply）冷却生效但计数不增；drop_protect 受冷却限制、不占 revive 配额、无余火时拒绝；applyReviveSuccess 的计数变化；countdownText。
- ReviveFSM：完整成功路径 Alive→Dead→Offer→AdPlaying→Revive→Alive；失败/取消路径回到 Offer 后再选 checkpoint；drop_protect 成功直接 Checkpoint；所有非法迁移抛错且状态不变；onChange 与 history 记录。
- 测试不得依赖网络或真实计时超过 ~1 秒（用 `durationMs: 5~20` 或 `doc:null` + 很小延时）。

## 四、报告 `docs/bot-reports/05-ads.md`
开头写完整任务卡（输入/输出/修改文件范围/接口依赖/验收标准），然后写：
- 实际产出文件与关键 API 清单；
- 与任务书的偏差（若有）；
- 测试命令与真实输出摘要（通过数量，不伪造）；
- 未完成/风险：TapTap 真机 SDK 未接入未验证；任何需要主控接入 UI 时注意的点（如 DOM 选择器、清理方式）。
- 最后用 `git status --short ashen-vow` 确认只改了你的 4 个文件，并写进报告。
