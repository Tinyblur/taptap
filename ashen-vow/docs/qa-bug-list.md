# QA Bug 清单（测试/性能 Bot · 07-qa）

- 测试/性能 Bot：模型 `bitto/deepseek-v4.1-flash`；任务 ID `task_4b380b2ba7a2`；会话 `orca_session_id:50e0f778-0e54-4b1a-8115-23d2b776475d`
- 最终实测时间：2026-12-20 23:13–23:24 CST（QA 最终源码快照：`src/ui/ui.js` **22:29:54**、`src/core/ads.js` 22:21:14、`src/game/game.js` 22:32:48、`src/game/player.js`/`enemies.js` 23:03:24、`css/style.css` 23:12:22）
- **后续源码快照差异（2026-12-20 23:28:06）**：主控为修复 BUG-QA-01 修改了 `src/ui/ui.js`（新增 `releaseAdService()`，见第 220–226、239–245、1253–1258 行），**晚于本 Bot 最终 E2E 运行**；按主控 2026-12-20 23:28 消息要求，QA 不重跑整套，BUG-QA-01 的修复后状态由**主控真实浏览器 probe 复测**，本清单如实标注“主控已修复；主控 probe 复测通过；QA 未复跑整套”。**后续更新：主控已复跑整份 QA E2E（`tests/qa/qa-e2e-postfix.log`，28/28 tests、396/396 checks，退出码 0）与浏览器 probe；QA 仍未重跑整套。**
- 证据文件：`tests/qa/qa-e2e-results.json`、`tests/qa/qa-perf-mobile-results.json`、`tests/qa/qa-ad-policy-results.json`、`tests/qa/qa-playthrough-result.json`、`tests/qa/shots/qa-*.png`
- 主报告：`docs/bot-reports/07-qa.md`
- 原则：只记录、不修改游戏源码；修复后复测状态如实标注。最终轮 E2E 28/28 tests、396/396 checks 通过，perf-mobile 11/11 tests、224/224 checks 通过；以下除已修复项外，均为不阻塞验收的低优先级/信息级发现。

## 速览

| 编号 | 严重级别 | 标题 | 状态 | 是否阻塞验收 |
|---|---|---|---|---|
| BUG-QA-01 | P3（低） | 撤回同意/清档后重新“仅游玩”时 `adService` 未销毁，`adProvider` 仍为 `mock` | **主控已修复**（`src/ui/ui.js` 23:28:06 新增 `releaseAdService()`）；**主控真实浏览器 probe 复测通过**；**QA 未复跑整套**（按主控要求；**主控已复跑整份 E2E 28/28、396/396，`tests/qa/qa-e2e-postfix.log`**） | 修复前否（功能仍被同意门控拦截）；已修复 |
| BUG-QA-02 | P3（信息/设计观察） | Boss 战自然流程中 `boss_limit` 被 `checkpoint_limit` 遮蔽，正常玩法不可达 | **主控确认保留为信息级设计观察**：暂不改 `AdPolicy` 顺序/文案，以免回归已验收规则；功能仍满足 Boss 战 ≤1 次复活 | 否（非缺陷，不修） |
| BUG-QA-03 | P3（低，UX/可及性） | 部分次级触控目标高度 < 40–44px 建议值 | **主控确认保留为低优先级 UX 观察**（不阻塞，暂不调整） | 否（主操作按钮 44–48px 达标） |
| BUG-QA-04 | P3（低） | 余火殿堂 tab 在移动端高度 27px（首轮 QA 实测） | **已修复并复测通过**（`css/style.css` `.tab` `min-height:32px`；第二轮 66×32/43×32） | 修复前为低优先级；已关闭 |

---

## BUG-QA-01 撤回同意/清档后 `adProvider` 仍报告 `mock`（`adService` 未销毁）

- **编号**：BUG-QA-01
- **严重级别**：P3（低；状态一致性/合规可观测性，无功能泄漏）
- **复现步骤**：
  1. 首次进入选择「同意并启用激励广告」，进入游戏（`adProviderName()='mock'`、`adService` 已创建）。
  2. 方式 A：暂停 →「保存并回主菜单」→ 标题「隐私与广告」→ 点击「停用广告（仅游玩）」。方式 B：暂停 → 设置 →「清除本地存档」→ 确认 → 在重新出现的首次同意弹窗选择「仅游玩（不启用广告）」。
  3. 观察 `AshenVow.getDebugState().adProvider` / `AshenVow.adProviderName()`、`AshenVow.adService`；并进入游戏后死亡查看死亡页。
- **期望**：撤回同意（或清档后拒绝）后广告服务被释放/置空，`adProvider` 为 `none`（或至少与 `consent='declined'` 一致），与首次进入直接拒绝时的行为一致（E2E-A2 实测首次拒绝为 `adProvider='none'`、`adService===null`）。
- **实际**：`save.consent='declined'`、隐私状态文案正确更新；死亡页 `#btn-revive` 禁用、`data-reason='no_consent'`、`#revive-reason`「未开启广告，可正常回祭坛继续。」，无 Mock 覆盖层、无广告点击/请求；但 `adProviderName()` 仍返回 `'mock'`，`AshenVow.adService` 仍存在（`{consent:'declined', provider:'mock', svc:true}`）。
- **证据**：
  - `E2E-C18` notes：`撤回同意后 adProvider 调试字段 => {"adProvider":"mock","adServiceExists":true}`（`tests/qa/qa-e2e-results.json`）。
  - 代码：`src/ui/ui.js` `applyConsent()`（第 231–241 行）仅在 `granted` 时 `ensureAdService()`，未在 `declined` 时置空/销毁；`clearLocalData()`（第 1244–1273 行）重置了 save/analytics/UI，未重置 `this.adService`；`adProviderName()`（第 256–259 行）只判断 `this.adService` 是否存在；`getAdStatus()`（第 243–254 行）在返回前检查 `save.consent !== 'granted'` → `no_consent`，因此功能层没有绕过。
  - 独立复现 probe（与 E2E 同环境）：隐私面板「停用广告」后 `consent:'declined', provider:'mock', svc:true, status:'当前状态：仅游玩（已停用广告）…'`；死亡时 `disabled:true, reason:'未开启广告，可正常回祭坛继续。', code:'no_consent', provider:'mock', overlay:false`；清档后选「仅游玩」同样 `provider:'mock'`，死亡 `code:'no_consent'`、无覆盖层。
- **影响**：不影响玩家实际体验与合规禁播（所有广告入口都先过同意门控）；但 QA 调试字段/自动化断言会误以为广告服务仍启用，且旧 `adService` 保留着上一次的 Mock 模式（`settings.adSimMode` 在重新同意时会重新应用）。若未来接入真实 SDK，撤回同意后应真正释放/销毁 SDK 实例。
- **建议修复方向**：`applyConsent(choice)` 中当 `choice !== 'granted'` 时销毁并置空 `this.adService`（若已有 `destroy()` 则调用，Mock 已有 `destroy()`）；`clearLocalData()` 同样处理；或在 `adProviderName()`/`getDebugState().adProvider` 中当 `save.consent !== 'granted'` 时返回 `'none'`。修复后建议在 E2E-C18/新增用例断言 `adProvider==='none' && adService===null`。
- **修复内容（主控完成，非本 Bot 修改；2026-12-20 23:28:06）**：`src/ui/ui.js` 新增 `App.prototype.releaseAdService()`（第 220–226 行：若 `adService` 有 `destroy()` 则调用后置空 `this.adService = null`）；`applyConsent(choice)` 在 `choice !== 'granted'` 时调用 `releaseAdService()`（第 239–245 行）；`clearLocalData()` 也调用 `releaseAdService()`（第 1253–1258 行）。
- **主控真实浏览器 probe 复测结果（主控自测，非 QA 运行）**：granted → `adProvider=mock`/`adService` 存在；清档后 `consentOpen=true`、`provider=none`、`svc=false`；拒绝后 `declined/none/false`；从隐私面板重新启用 → `mock/true/complete`；再停用 → `declined/none/false` 且状态文案正确；无 page/console error。
- **修复后复测状态**：**主控已修复；主控 probe 复测通过；QA 未复跑整套**（源码快照差异：QA 最终 E2E 运行于 `src/ui/ui.js` 22:29:54，修复为 23:28:06，晚于 QA 最终运行；按主控 23:28 消息要求 QA 不重跑 E2E；**主控已复跑整份 E2E（28/28 tests、396/396 checks，`tests/qa/qa-e2e-postfix.log`）**）。本清单不声称修复后的 E2E-C18 断言已由 QA 执行（由主控复跑验证）。若主控复跑需同步：E2E-C18 现仅记录“撤回同意后 `adProvider` 调试字段”观察项并通过；修复后该观察应变为 `provider:'none', adServiceExists:false`。

---

## BUG-QA-02 Boss 战自然流程中 `boss_limit` 被 `checkpoint_limit` 遮蔽

- **编号**：BUG-QA-02
- **严重级别**：P3（信息级 / 设计优先级；文案与规则可解释性）
- **复现步骤**：
  1. 同意广告路线，进入 Boss 战（真实按住 D 越过雾门触发线 x≥1312），让 Boss 进入第二阶段（HP≤190 触发 roar），把 Boss 当前 HP 控制为 137。
  2. 第一次死亡（`game.enemyStrike(boss, …)`），完整观看 Mock 复活广告并领取 → 复活成功，`ads.runRevives=1`、`ads.checkpointCycleRevives=1`、`ads.bossReviveUsed=1`、Boss HP=137/phase=2。
  3. 同一场 Boss 战再次死亡；分别观察未回拨与回拨 180s 冷却后的 `getReviveEligibility()`、`#btn-revive` 的 `data-reason` 与 `#revive-reason`。
- **期望**（按任务卡 C12）：同一场 Boss 战再次死亡时禁用复活，原因含“Boss 战已使用或冷却/次数限制”；“若先让冷却时间过去，应明确得到 `boss_limit` 或 `run_limit`，并区分”。
- **实际**：两次（未回拨、回拨 180s）均返回 `reason='checkpoint_limit'`、`remainingMs=0`、`#revive-reason`「本祭坛周期已用于复活，可在祭坛休息后重置」；“本场 Boss 战已使用过广告复活”（`boss_limit`）在自然玩法中永远不会出现。
- **原因/证据**：
  - `src/core/ads.js` `AdPolicy.canRequest()`（第 870–890 行）判定顺序：`checkpoint_limit`（881 行）→ `boss_limit`（884 行）→ `run_limit`（887 行）→ `_checkCooldown`（889 行）。
  - `applyReviveSuccess()`（第 912–921 行）在 Boss 战成功复活时同时执行 `runRevives+1`、`checkpointCycleRevives+1`、`bossReviveUsed+1`。
  - 因此 Boss 战复活后 `checkpointCycleRevives` 必为 1，第二次死亡必先命中 `checkpoint_limit`；而重置 `checkpointCycleRevives` 的唯一途径是祭坛休息（`restAtCheckpoint` 同时把 `bossReviveUsed=0` 并结束 Boss 战）或新周目/回祭坛（`bossReviveUsed=0`），`boss_limit` 分支在正常 UI 流程不可达。
  - E2E-C12 notes：`同一场 Boss 战第二次死亡的实际禁用原因 = {code:'checkpoint_limit', eligibility:{reason:'checkpoint_limit', message:'本祭坛周期已用于复活，可在祭坛休息后重置'}}`；`turn` 回拨 180s 后仍为 `checkpoint_limit`。
  - `tests/qa/qa-ad-policy.js` POL-3 单测（真实 `AdPolicy`）：构造 `{checkpointCycleRevives:0, bossReviveUsed:1}` + `bossActive=true` → `reason='boss_limit'`、消息「本场 Boss 战已使用过广告复活」；`checkpointCycleRevives=1` 时优先 `checkpoint_limit`——证明 `boss_limit` 逻辑存在但被优先级遮蔽。
  - 主控 `tests/e2e/ad-flows.js` 场景 2 以受控状态（放宽周期与冷却后）精确验证了 `boss_limit` 文案，与上述结论一致。
- **影响**：不造成超额复活（Boss 战仍最多 1 次，受 `checkpointCycleRevives` 限制），且原因文案仍是有效的次数限制；但“每场 Boss 战 1 次”的独立原因在自然流程不可见，测试/验收若要区分三条限制需要构造状态；若未来调整“每祭坛周期可复活多次”或 Boss 战跨检查点，需注意 `boss_limit` 优先级。
- **建议修复方向**（任选其一）：(a) 在 `canRequest('revive', …)` 中当 `ctx.bossActive && bossReviveUsed >= perBoss` 时把 `boss_limit` 提到 `checkpoint_limit` 之前（Boss 战场景优先解释“本场 Boss 战已使用”）；(b) 维持优先级但在文案/文档中明确“Boss 战复活同时计入当前祭坛周期，故第二次死亡优先提示周期限制”，并让 `checkpoint_limit` 的 message 在 `bossActive && bossReviveUsed>=1` 时补充“（本场 Boss 战已使用过广告复活）”；(c) 若希望两条限制独立，Boss 战复活可不计入 `checkpointCycleRevives`（需重新评估普通检查点周期与 Boss 门的关系）。修复后 E2E-C12 的“回拨后原因”断言按新约定更新并复测；POL-3 保持通过。
- **修复后复测状态（主控 2026-12-20 23:28 确认）**：**保留为信息级设计观察，主控暂不改 `AdPolicy` 顺序/文案**，以免回归已验收规则；当前功能仍满足“每场 Boss 战 ≤1 次复活”（被 `checkpoint_limit` 拦截，`bossReviveUsed` 保持 1、Boss HP/阶段保留），`boss_limit` 分支的纯逻辑正确性由 `tests/qa/qa-ad-policy.js` POL-3 与主控 `ad-flows.js` 受控状态验证。不阻塞验收；本 Bot 未修改源码。

---

## BUG-QA-03 部分次级触控目标高度低于 40–44px 建议值

- **编号**：BUG-QA-03
- **严重级别**：P3（低；UX/可及性，任务卡为“建议 ≥40–44px”）
- **复现步骤**：在 844×390 与 667×375（mobile，dpr=2）下依次打开 HUD、死亡页、暂停、设置、余火殿堂、隐私、标题，读取关键按钮 `getBoundingClientRect()`（`perf-mobile.js` 审计自动记录）。
- **期望**：触控按钮短边尽量 ≥40–44px；至少在矮屏上主要操作与关键次级按钮可轻松点中。
- **实际**（详见主报告 §4.2 与 `qa-perf-mobile-results.json` notes）：
  - 达标：方向/动作/技能/饮药按钮 45×45 / 45×48（844）、44×44 / 44×46（667）；主 CTA 360×56；教学关闭 539×41/550×41；复活按钮 580×46；守护 580×44；胜利按钮 547×42/57；解锁继续 360×56。
  - 低于 40px：HUD 图标（音效/殿堂/暂停）34×34；暂停面板 5 个按钮高 34；隐私面板两个按钮高 34、关闭 ✕ 34×34；余火殿堂关闭 ✕ 34×34、tab 高 32（已修复，见 BUG-QA-04）；设置开关 39×22、`<select>` 高 31；死亡页「放弃并回祭坛」高 38；标题次级按钮高 32（如余火殿堂 71×32、设置 48×32、隐私 83×32、新旅程 59×32）。
- **证据**：`tests/qa/qa-perf-mobile-results.json` 中 `D20-844-hud`、`D20-844-death-pause-panels`、`D20-667-*` notes 的尺寸表；`css/style.css` `--unit: clamp(42px, 11.6vh, 64px)`（第 31 行）、`@media (max-height: 500px)` 压缩规则（第 761–800 行：`.panel-actions.vertical .btn { min-height:34px }`、`.btn-give-up { min-height:38px }`、`.title-row .btn { min-height:32px }`、`.switch-ui { width:40px;height:22px }` 第 538 行、`.icon-btn` 34px 量级第 206 行）。
- **影响**：主要战斗与核心 CTA 触控不受影响；矮屏上次级按钮偏小，误触/点不中概率上升（主控 BUG-5/7 为修复越界而压缩矮屏按钮，属折中）。属可接受的低优先级体验问题。
- **建议修复方向**：为次级按钮增加透明 padding / `min-height:40px`（必要时进一步压缩字号/间距或允许面板滚动）；`.switch-ui` 命中区扩大到 ≥40px（label padding）；HUD 图标可增至 38–40px 或增加 hit padding；不强行要求所有文本 tab 都达 44px，但至少 36–40px 并保证间距。
- **修复后复测状态（主控 2026-12-20 23:28 确认）**：**保留为低优先级 UX 观察**（矮屏压缩折中，不阻塞、暂不调整；主操作按钮 44–48px 与主 CTA 56px 达标）。本 Bot 未修改源码；若后续调整 CSS，重跑 `node tests/e2e/perf-mobile.js` 复核尺寸与布局。

---

## BUG-QA-04 余火殿堂 tab 在移动端高度 27px（已修复并复测）

- **编号**：BUG-QA-04
- **严重级别**：P3（低；触控目标尺寸）
- **发现轮次**：QA 首轮 `perf-mobile.js`（约 23:0x）——844×390 / 667×375 余火殿堂 4 个 `[data-tab]` 实测 66×27 / 43×27，低于当时脚本的 28px 触控审查阈值（对应主控验收报告 `BUG-8`）。
- **复现步骤**：844×390（mobile，dpr=2）→ 同意/进入游戏/关闭教学 → 点击 HUD「匣」打开 `#panel-codex` → 读取 `#codex-tabs [data-tab]` 的 `getBoundingClientRect().height`。
- **期望**：矮屏下 tab 仍为可稳定点中的触控目标（≥28–32px，最好更高）。
- **实际（首轮）**：高度 27px（`@media (max-height:500px)` 将 padding 压到 4px/9px、font-size 11.5px，且原 `.tab` 无 min-height）。
- **证据**：主控 `docs/06-acceptance-report.md` §5.1 `BUG-8` 记录首轮 QA 实测 27px 并修复；`css/style.css` 第 595–599 行现为 `.tab { display:inline-flex; align-items:center; justify-content:center; min-height:32px; … }`。
- **修复内容（主控完成，非本 Bot 修改）**：`.tab` 增加 `min-height:32px` 与 inline-flex 居中。
- **修复后复测（QA 最终轮 `perf-mobile.js`，2026-12-20 23:13–23:15）**：844×390 与 667×375 实测 tab 均为 66×32（achievements 43×32），`D20-844-death-pause-panels`（37/37）、`D20-667-panels`（33/33）通过；`qa-perf-mobile-results.json` notes 记录 `技能/余火印记/成就/余火碑文 = 66x32/66x32/43x32/66x32`；截图 `qa-mobile-844-codex.png`、`qa-mobile-667-codex.png`。**状态：已修复并复测通过（关闭）**。

---

## 附：按规格实现的设计观察（不计为缺陷，记录备查）

1. **失败/取消的广告请求占用 180s 冷却**：`App.requestRewarded` 在展示前调用 `game.beginAdRequest` 写入 `ads.lastRequestAt`；Mock `fail`/`cancel`/提前关闭后不扣 `runRevives/checkpointCycleRevives/bossReviveUsed/adRevives` 与余火/尸体，但下一次请求需等冷却（E2E-C13/C15 实测 `cooldown` 禁用；回拨后退冷却可重试成功）。任务卡 C13 明确允许“若实现把失败请求也计冷却，请记录并确认未违反不扣次数/资源”——已确认未违反；主控验收报告 §5.3 也列为按规格实现、如渠道/法务有要求再调整。
2. **失败/取消返回死亡页会再次记录 `ad_offer_show`**：`onAdSettled` 失败/取消分支再次调用 `updateDeathScreen(true)`，使复活展示次数 `offers` 增加（`eligibleOffers` 同增），不影响成功率按请求/按展示口径与“成功=请求完成”的计数；`#ad-metrics` 展示值与 `analytics.summary()` 完全一致（E2E-C18）。
3. **暂停 → 设置 → 「完成」直接回到游戏（不返回暂停层）**：`openOverlay('settings')` 替换了 `pause` overlay，关闭后恢复 `playing`（E2E-B7 断言了 `overlay=null/mode=playing/paused=false`）。属交互取舍，不是缺陷。
4. **继续旅程重置 `bossReviveUsed=0`**：`beginJourney('continue')` 在载入时重置 Boss 战复活标记；`checkpointCycleRevives` 保留，因此刷新不能绕过每周期 1 次限制（E2E-C14 刷新后再死仍被 `checkpoint_limit`/`cooldown` 拦截；B8c 观察到 `runRevives` 保留、`bossReviveUsed` 归 0）。
5. **主控已修复的其他缺陷（非本 Bot 发现/编号）**：`docs/06-acceptance-report.md` §5.1 的 BUG-1~7（淬火最大生命、闪避冷却、精英弹反破绽、Boss roar 破绽打断、移动端教学/暂停越界、技能按钮偏小）由战斗 Bot/主控发现并修复；本 Bot 最终轮均在其修复后的源码上回归通过（未逐一复跑其单测）。


---

## 附：后续状态更新记录

- **2026-12-20 23:28（主控消息 `msg_1c99c164a384`）**：
  - BUG-QA-01：主控已在 `src/ui/ui.js` 新增 `releaseAdService()` 并接入 `applyConsent`（非 granted）与 `clearLocalData`；主控真实浏览器 probe 复测通过（granted→mock；清档/拒绝→none/无服务；隐私重新启用→mock/complete；再停用→declined/none）。**QA 未复跑整套 E2E**（按主控要求；**主控已复跑整份 E2E 28/28、396/396 通过，见 `tests/qa/qa-e2e-postfix.log`**）；本清单与 `docs/bot-reports/07-qa.md` 已按“主控已修复；主控 probe 复测通过；QA 未复跑整套”更新，并注明源码快照差异（QA 最终运行 ui.js 22:29:54，修复 23:28:06）。
  - BUG-QA-02：主控确认保留为**信息级设计观察**（周期优先遮蔽 `boss_limit`；暂不改 `AdPolicy` 顺序/文案，避免回归已验收规则；功能仍满足 Boss 战 ≤1）。
  - BUG-QA-03：主控确认保留为**低优先级 UX 观察**。
  - BUG-QA-04：此前已修复并复测通过（QA 第二轮 66×32 / 43×32）。
