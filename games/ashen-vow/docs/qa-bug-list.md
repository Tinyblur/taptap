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

---

# v1.1 缺陷 / 观察项（QA 测试工程师 · Wave 3 独立验收 + 修复/UED 走查回归，2026-12-21）

> **UED 走查修复回归更新（2026-12-21，H5 commit `d9679ee`）**：UED P0-1/P1-1/P1-2/P1-3 已由 H5 修复并经 QA 独立探针 60/60 回归通过（**Closed：BUG-V11-07~10**）；BUG-V11-04（PRD `3e1adbb` 勘误）与 BUG-V11-06（法务 `52cd6b1` 04 r2 + `08-compliance-final` + UED 02 无旧占位）经 QA 复核 **Closed**；BUG-V11-01/02 保持 Closed（本轮 core 102/102、ad-flows 70/70 仍通过）。验收基线更新为 `d9679ee`，候选包更新为 186,987 B / SHA-256 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`。历史基线 `f0f87fc`/`7ad8637`、`fca3e9b`/`7aca27b` 记录保留于本段文末与 `docs/v1.1/07-qa-report.md §8`。
>
> **前次修复回归更新（f0f87fc，保留）**：BUG-V11-01/02 已修复关闭；候选包 185,473 B / `95825893…6eb3a`。

- 验收基线（UED 走查修复回归）：`d9679ee`（父 `3e1adbb` = PM PRD 勘误；父 `18b3b5f` = UED 走查；历史 `f0f87fc`、`fca3e9b`）；报告：`docs/v1.1/07-qa-report.md`；本次证据：`tests/qa/v11/qa-regress2-*`（旧 `qa-*`/`qa-regress-*` 保留未覆盖）
- 范围：仅列 v1.1 独立验收/回归发现；旧 v1 记录（BUG-QA-01~04 等）保持原样不删。
- **结论（d9679ee）：未发现 P0/P1 产品缺陷；P0=0、P1=0。UED P0-1/P1-1/P1-2/P1-3 已修复关闭（BUG-V11-07~10）；BUG-V11-01/02/04/06 Closed；剩余非阻塞：BUG-V11-03（测试债）、UED 遗留 P2-4/5/6/7/8（OBS-V11-13）、BUG-V11-05（范围说明）、OBS-V11-08/09；外部未覆盖 OBS-V11-07（详见文末 UED 走查修复回归复核与报告 §5）。**
- 全部结论有真实命令/输出支撑；本 Bot 未修改游戏源码/测试脚本/构建脚本/候选包，仅写报告、本段与 `tests/qa/v11/qa-*` 证据。

## 速览

| 编号 | 严重级别 | 标题 | 是否阻塞本轮验收 | 状态 |
|---|---|---|---|---|
| BUG-V11-01 | P2（已关闭） | `hurtInvuln` 0.60s 受击无敌未在受击入口生效 | 否（已修复） | **Closed（H5 已修复 f0f87fc；QA 回归通过）** |
| BUG-V11-02 | P2（已关闭） | 祭坛面板 500ms ticker 重复上报 `ad_offer_show`，本地广告展示数虚高 | 否（已修复） | **Closed（H5 已修复 f0f87fc；QA 回归通过）** |
| BUG-V11-03 | P2（测试债，非产品缺陷） | 旧 v1 `run-e2e.js`/`qa-ad-policy.js` 未迁移，对 v1.1 失败；部分旧 UI 回归自动覆盖缺失 | 否（新 v1.1 套件 + QA 独立探针已覆盖关键路径） | Open（测试债） |
| BUG-V11-04 | P3（已关闭） | 模拟通关 `kills=9` 与 PRD §1.5「11 击杀」不一致，PRD 表构成自身合计 8 | 否（已关闭） | **Closed（PM `3e1adbb` 修订 PRD；QA 复核通过）** |
| BUG-V11-05 | P3（范围说明，非缺陷） | 可选 P1「余火庇护（asylum）」未实现，仅预留 config/存档字段、无入口/文案（PRD 3e1adbb 确认本期未做） | 否（PRD 明示可选不阻塞） | Accepted（范围说明） |
| BUG-V11-06 | P2（已关闭） | 法务 §4.4/UED 文档 2.5s/15s/3s 旧占位 | 否（已关闭） | **Closed（法务 `52cd6b1` 04 r2 + `08-compliance-final` + UED 02 无旧占位；QA 复核通过）** |
| BUG-V11-07 | UED P0（已关闭） | 摇杆区宽度回退值过大覆盖左列战技（UED 走查 P0-1） | 否（已修复） | **Closed（H5 修复 d9679ee；QA UED 探针 60/60 回归通过）** |
| BUG-V11-08 | UED P1（已关闭） | 重燃态+携带余火死亡面板溢出/免费按钮裁切（UED 走查 P1-1） | 否（已修复） | **Closed（H5 修复 d9679ee；QA 三档回归通过）** |
| BUG-V11-09 | UED P1（已关闭） | 次级触控目标 <44px（HUD/关闭 X/暂停/标题/设置，UED 走查 P1-2） | 否（已修复） | **Closed（H5 修复 d9679ee；QA 三档 ±20px/≥44 回归通过）** |
| BUG-V11-10 | UED P1（已关闭） | 隐私政策按钮文案/aria/正文状态相反（UED 走查 P1-3） | 否（已修复） | **Closed（H5 修复 d9679ee；QA 三档同步回归通过）** |
| OBS-V11-07 | P3（外部未覆盖） | 真实 TapTap 宿主/真机/广告填充/平台开通/隐私声明/广告位审批/提审/真人体验未验证 | 不阻塞本轮内部验收；**上线/提审外部门禁** | 外部未覆盖项 |
| OBS-V11-08 | P3（新观察，统计口径边缘） | 死亡面板冷却中打开后，等冷却到期按钮变可用时不补记 `ad_offer_show`（祭坛会补记 1 次 eligible=true；无重复/无玩法影响） | 否 | Open（P3 非阻塞观察） |
| OBS-V11-09 | P3（测试环境观察，非产品缺陷） | 首次独立跑 headless `playthrough.js 844 390 1 declined` 时页面因 `visibilitychange` 自动暂停、脚本未处理 pause 覆盖层而超时；清理后重跑 exit 0/verdict=true | 否 | Open（测试脚本健壮性建议；d9679ee 本轮 pt-mobile 一次通过，未复现） |
| OBS-V11-13 | P2/P3（UED 遗留非阻塞） | UED 遗留 P2-4（短屏隐私/同意正文 12.5px、844 隐私两列）、P2-5（同意政策链接折叠线下需滚动）、P2-6（设置→隐私关闭回游戏，规范二选一可接受）、P2-7 余部（旧废弃 CSS 保留）、P2-8（9px 标签未目视） | 否 | Open（非阻塞；按 06-implementation §9.7 排期） |

> 本轮（d9679ee UED 走查修复回归）必跑命令全部通过：unit **190/190**、sim `victory=true/deaths=0/kills=9/6技能/Boss phase2`、playthrough 桌面/移动 `verdict=true`（bootMs 110/113、fps 60/60、kills=11/deaths=0、0 广告事件）、ad-flows **70/70**、layout-audit **88/88**、perf-mobile 29/29（六场景 avg 60.1–60.6/minBucket 60）、store-v11 27/27、旧 store 19/19；旧构建脚本冻结 exit 1（预期）；`build --check-archive`（临时副本）exit 0 且重建内容一致、旧归档未变。QA 独立探针：**UED P0/P1 专项 60/60**、core **102/102**、browser 56/56（祭坛静置 1.7s offer delta 0）、ad-offer 10/10（OBS-V11-08 deltaReady=0 仍在）、extra 8/8。
>
> f0f87fc 修复回归历史（7ad8637，旧包 95825893…）：unit 188/188、ad-flows 69/69、layout 24/24、core 102/102、browser 56/56、ad-offer 10/10、extra 8/8；Bug-V11-01/02 Closed。
>
> Wave3 历史（fca3e9b/7aca27b，旧候选包 f5fc…）：unit 185/185、ad-flows 64/64、core 90/91（唯一失败 BUG-V11-01）、browser 56/56、extra 8/8；当时 BUG-V11-01/02 Open，其余记录保留于下文与报告 §8。

---

## BUG-V11-01 `hurtInvuln`（受击无敌 0.60s）仅赋值/倒计时，未在受击入口生效

- **严重级别**：P2（非阻塞观察；建议提审前修复或明确 PRD 口径；如判定为受击无敌硬性要求可升级为 P1 处理）
- **发现方式**：QA 独立核心探针（`tests/qa/v11/qa-probe-core.log` / `qa-probe-core.json`，`FAIL hurtInvuln 0.60s blocks immediate follow-up damage`）。
- **复现步骤**：
  1. 加载真实 `src/game/player.js`/`game.js`（或直接打开游戏进入 playing）。
  2. 对玩家执行一次 `Player.receiveAttack({damage:10, sourceX:..., parryable:false})`（或 `game.enemyStrike` 等效非致死攻击）。
  3. 观察 `player.hurtInvuln === 0.60`（config 值正确）。
  4. 在 0.6s 内立刻再次调用 `receiveAttack({damage:10,...})`。
- **期望**（PRD §1.1「`hurtInvuln` 0.42→0.60s，防止被连续锁血/多段秒杀，明显提升生存」；`docs/02-game-design.md`「受击无敌」）：受击后 0.60s 无敌窗口内后续敌方攻击应被免伤/视为 `invulnerable`（或明确其实际语义并同步 PRD）。
- **实际**：`src/game/player.js:798` 仅检查 `this.invuln > 0 || this.reviveInvuln > 0`，未检查 `this.hurtInvuln`；`hurtInvuln` 只在 865/882 行赋值、在 210 行倒计时，从未参与受击判定。第二击立即命中：`outcome='hit'`、伤害 8（余温 ×0.8 后）、hp 110→102。
- **影响**：Boss 多段招式（如 double_slash 两击间隔 0.36s）与多敌夹击可直接连续命中，PRD 预期的 0.60s 受击无敌生存收益实际不存在；不影响必跑套件、无广告通关（sim deaths=0）、发奖/合规/存档。此行为在 v1（0.42s）即已如此，非 v1.1 新引入的回归；v1.1 PRD 提高该值并明确理由后应视为未落地项。
- **证据**：`tests/qa/v11/qa-probe-core.log`（INFO hurtInvuln probe 与 FAIL 行）、`qa-probe-core.json`；`src/game/player.js:210,798,865,882`；`docs/v1.1/01-prd.md` §1.1/§6.2 A。
- **建议修复方向**：在 `Player.receiveAttack` 入口增加 `this.hurtInvuln > 0` 免伤分支（明确对格挡削血/破防分支的语义）；同步 `tests/unit/combat.test.js` 的余温测试（若第二击需在 0.6s 后触发则显式清零 `hurtInvuln` 或推进时间）与 `01-prd.md` 口径后回归；若产品确认该值仅作视觉/其他用途，则修改 PRD 措辞消除误导。
- **状态**：**Closed —— H5 已修复（`f0f87fc`）；QA 回归通过（2026-12-21）**。原 Open 记录保留；修复回归验证见文末《v1.1 修复回归复核（f0f87fc）》。

---

## BUG-V11-02 祭坛面板 500ms ticker 重复上报 `ad_offer_show`，本地广告「展示」计数虚高

- **严重级别**：P2（非阻塞观察；数据准确性/运营指标口径，不影响玩法、发奖、合规）
- **发现方式**：QA 独立浏览器探针（`tests/qa/v11/qa-probe-browser.log` / `qa-probe-browser.json`）：祭坛面板打开后静置 1.7s，`ad_offer_show` 计数 12→15（delta=3，无任何用户操作）。
- **复现步骤**：
  1. 同意广告并具有宿主（fake `window.tap` 或真机），首启 60s 后进入游戏。
  2. 打开祭坛面板（`#panel-bonfire`）并保持不动 1.5–2s（短屏 0.5s ticker）。
  3. 读取 `AshenVow.analytics.count('ad_offer_show')` 或面板 `#ad-metrics` 展示数。
- **期望**：一次广告入口展示/面板展示只记录一次 `ad_offer_show`（与死亡面板 ticker 用 `updateDeathScreen(false)` 不重复上报一致）；冷却倒计时刷新不应重复计为一次 offer。
- **实际**：`startCooldownTicker` 每 500ms 调用 `populateBonfire`（`src/ui/ui.js:1080`）；`populateBonfire` 在 `overlay==='bonfire' && armed` 时每次执行都 `analytics.track('ad_offer_show', {placement:'altar_blessing', ...})`（`src/ui/ui.js:1709`）；面板静置即约每 500ms 累加一次。`blessing_offer_show` 在请求时另记一次，进一步放大统计差异。
- **影响**：本地 analytics `ad_offer_show` 与 `#ad-metrics` 展示数/成功率口径对祭坛祝祷虚高，可能误导运营/复盘指标；不影响发奖逻辑、按钮状态、合规或玩家可玩性。EA 测试中死亡页 `updateDeathScreen(false)` 已避免同类问题，祭坛面板遗漏。
- **证据**：`tests/qa/v11/qa-probe-browser.log`（`INFO ad_offer_show during 1.7s bonfire panel: {"offersBefore":12,"offersAfter":15,"delta":3}`）、`qa-probe-browser.json`；`src/ui/ui.js:1080,1684-1715`。
- **建议修复方向**：`populateBonfire(index, opts)` 增加 `trackOffer` 参数：仅面板打开/状态从隐藏到显示/资格变化时上报一次；ticker 调用传 `false`（类似 `updateDeathScreen(false)`）；`blessing_offer_show` 合并/保留单一口径；回归本地统计与 `#ad-metrics` 断言。
- **状态**：**Closed —— H5 已修复（`f0f87fc`）；QA 回归通过（2026-12-21）**。原 Open 记录保留；修复回归验证见文末《v1.1 修复回归复核（f0f87fc）》；新观察 OBS-V11-08 见文末。

---

## BUG-V11-03 旧 v1 `run-e2e.js` / `qa-ad-policy.js` 未迁移，部分旧 UI 回归自动覆盖缺失（测试债）

- **严重级别**：P2（测试债/非产品缺陷）
- **发现方式**：QA 独立复跑旧脚本（`tests/qa/v11/qa-old-run-e2e.log`、`qa-old-qa-ad-policy.log`）+ H5 `06-implementation.md §6.6` 自报。
- **实际**：
  - 旧 `tests/e2e/run-e2e.js`（v1 28 项）对 v1.1 运行：前 14 项完成 **3 通过 / 11 失败**，第 15 项 C14 进行中后停止（A1/A3/B8b 通过；A2、B4a、B4b、B5、C17a、B6、B7、B8a、C10、C11、C11b 失败），主要因旧断言 4 技能/50% 复活/1.5s 无敌/180s 冷却/2 次每局/Mock 覆盖层与旧选择器（`.move-pad` 等）已不适用；不是产品缺陷。
  - 旧 `tests/qa/qa-ad-policy.js`：`tests passed=0 failed=7 | checks passed=2 failed=28`（旧 `MockAdService` export、180s/checkpoint 口径、first-launch gate 等假设不匹配）。
  - 新 v1.1 套件（185 单测、ad-flows 64、layout 24、perf 29、playthrough 两端、store 27）+ QA 独立探针（core 91、browser 56、extra 8）覆盖了核心机制、广告全流程、三档布局/摇杆、无广告通关、存档/清档/殿堂/设置等关键路径，未发现由旧脚本未迁移导致的产品回归。
- **影响**：旧 E2E 中部分流程（殿堂 4 tab、设置/清档完整长流程、v1 全量回归映射）不再自动执行；后续若改动这些 UI 可能漏测。属可排期测试债，非本轮阻塞。
- **证据**：`tests/qa/v11/qa-old-run-e2e.log`、`qa-old-qa-ad-policy.log`；`tests/qa/v11/qa-probe-extra.log`（独立验证殿堂/设置/存档刷新/清档/旧档迁移 8/8）；`docs/v1.1/06-implementation.md §6.6`。
- **建议修复方向**：按 `07-qa-plan.md §3.3` 迁移旧 `run-e2e.js` 选择器/v1.1 断言，或将其归档并将有效旧用例迁移进新套件；`qa-ad-policy.js` 更新为 v1.1 `AdPolicy` 口径（或由新探针/单测替代并记录映射）；CI/验收脚本保留回归映射清单。
- **状态**：**Open（P2 测试债，非阻塞）**。

---

## BUG-V11-04 模拟通关 `kills=9` 与 PRD §1.5「11 击杀」不一致（口径/文档）

- **严重级别**：P3（口径/文档，非缺陷）
- **实际**：QA 独立复跑 `sim-playthrough.js`：`kills=9`、`deaths=0`、`victory=true`、6 技能、Boss phase2、`adRevives=0`；浏览器 `playthrough.js` 桌面/移动均 `kills=11`（rests=[2,3] 含休息后重置重复击杀）；`config.world.enemySpawns` 7 个普通/精英 + Boss = 8 个配置；PRD §1.5 行合计写「11 击杀」而其上表明细 3+4+1=8 自身矛盾；PRD §6.2 C7 验收命令未断言 `kills=11`。
- **影响**：不影响通关/解锁/难度目标（deaths 0–2 达标）；仅验收口径/文档不一致，易在后续复验中引发歧义。
- **证据**：`tests/qa/v11/qa-sim.log`、`qa-pt-desktop.log`、`qa-pt-mobile.log`；`src/config.js` `world.enemySpawns`；`docs/v1.1/01-prd.md` §1.5/§6.2 C7。
- **建议**：PM 修订 PRD §1.5 的「11 击杀」口径（建议写 8 配置/单轮 8 击杀或说明含休息重置），并在验收标准中固定是否断言 kills。
- **状态**：**Closed —— PM 已修订 PRD（`3e1adbb`，2026-12-21）；QA 复核通过**。PRD 头部 Wave3 勘误 + §1.5/§6.2 C7/§7.4 明确：配置 7 普通/精英 + 1 Boss = 8；`stats.kills` 含休息重置重复击杀（sim=9、浏览器双端=11）属正常计数，**不作硬性验收数**；硬性验收为 victory/deaths 0–2/6 技能/adRevives=0/Boss phase=2/无广告事件。证据：`qa-regress2-scan.log`（PRD grep）、`qa-regress2-sim.log`、`qa-regress2-pt-desktop.log`/`pt-mobile.log`。

---

## BUG-V11-05 可选 P1「余火庇护（asylum）」未实现（范围说明，非缺陷）

- **严重级别**：P3（范围说明）
- **实际**：`src/config.js` 存在 `player.asylum`、存档 `settings.asylum` 字段；无设置入口/UI 文案/伤害或精力消耗生效逻辑（`grep -rn "asylum|庇护" src index.html` 仅 config/storage/单测 fixture）；PRD §3.6 明确为可选 P1、不阻塞验收；`06-implementation.md §6.4` 已披露未做。
- **判定**：非缺陷/非阻塞（Accepted as optional scope）；若 owner 要求实现，需补 UI 开关 + 受伤 ×0.75/精力消耗 `ceil(cost×0.85)` + HUD 标记 + 单测/E2E 并排除对成就/解锁影响。
- **证据**：`src/config.js:80`、`src/core/storage.js:149,228`、`tests/qa/v11/qa-scan.log` 相关 grep；`docs/v1.1/01-prd.md` §3.6。
- **状态**：**Accepted（P3 范围说明）**。

---

## BUG-V11-06 法务/UED 文档仍留 2.5s/15s/3s 旧占位数值（外部文档同步项）

- **严重级别**：P2（外部文档同步；非产品代码缺陷，不阻塞本轮内部验收，提审/法务终稿前必须闭环）
- **实际**：游戏源码/候选包按 lead 裁定与 config：重燃 3.0s、常规复活 60%+2.0s、冷却 20s、加载超时 8000ms；QA 扫描候选包/源码无 `2.5 秒/15 秒/180 秒/10 秒` 文案（`qa-scan.log`）；但 `04-compliance-ads.md §4.4`/`02-ued-mobile-controls.md` 中仍有 2.5s/15s 等旧占位描述（非 QA/研发可改文件；H5 自报 §6.3 已披露）。
- **影响**：不影响游戏运行/发奖/商店候选包；但法务/运营若按旧文档对外复核或更新隐私/商店文案可能产生不一致；属提审前外部文档门禁。
- **证据**：`tests/qa/v11/qa-scan.log`（candidate timing scan `NO_MATCH`、config 20000/60000/8000/3000）；`docs/v1.1/04-compliance-ads.md §4.4`、`02-ued-mobile-controls.md`；`06-implementation.md §6.3`。
- **建议**：法务将 §4.4 文案改为 3.0 秒/20 秒/8000ms（或动态派生 config）；UED 文案同步；`04-compliance-ads` 与游戏内/候选包文案终稿一致性由法务书面确认。
- **状态**：**Closed —— 法务 `52cd6b1`（04 r2）+ `8097f68`（08-compliance-final）+ UED 02 当前文档无旧数值占位；QA 复核通过（2026-12-21）**。`04-compliance-ads.md` 顶部 r2 已更新为常规 60%+2.0s/重燃 3.0s/冷却 20s/加载 8000ms/关闭兜底 120000ms/Boss 常规≤2+重燃额外≤1/首启 60s 会话+持久化最严口径/祝祷 +15%/-10%；`08-compliance-final.md` 标注最终复核状态；`02-ued-mobile-controls.md` 扫描无 `2.5 秒/15 秒/180 秒` 旧数值占位（仅禁用话术/红线说明与终稿 3 秒/20 秒）；游戏/候选包无旧时长文案。证据：`qa-regress2-scan.log`。

---

## OBS-V11-07 外部未覆盖：真实 TapTap 宿主/真机/平台开通/隐私声明/广告位审批/提审/真人体验

- **严重级别**：P3（外部未覆盖项；上线/提审硬门禁，非缺陷）
- **说明**：本机无 TapTap 客户端/PC 宿主/真机/广告位填充；本轮仅 fake `window.tap`（QA 独立 + 研发脚本）+ 适配器单测验证协议/降级/发奖逻辑；真实广告时长/`onClose` 形态/`onError`/`destroy`/切后台/弱网、真机 iOS/Android WebView、刘海安全区、GPU 性能/发热、真人 30–45 分钟与手感、平台 app 1187769 广告能力开通/隐私声明/广告位审批/提审/发布均**未验证**；本轮未上传 TapTap/未提审/未发布/未改平台后台。
- **判定**：外部未覆盖项；不计入本轮内部验收失败，但在上述外部门禁闭环前不得出具“可上线/可提审”结论；详见 `07-qa-report.md §5`。
- **状态**：**External / Uncovered（外部未覆盖项）**。

---

*以上为 v1.1 QA 独立验收追加记录；旧 v1（BUG-QA-01~04）记录保持原样。*

---

## v1.1 修复回归复核（H5 commit `f0f87fc`，2026-12-21）

- 基线：`f0f87fc22647261ef6cd5b0a80127d429550b432`（父 `7aca27b` = QA Wave3 报告基线）；本轮 QA 只读源码/候选包，在源码一致的临时副本 `/tmp/qa-v11-regress` 独立复跑（`diff -qr` 0 差异），证据 `tests/qa/v11/qa-regress-*`。
- 新候选包：`release/taptap-v1.1/ashen-vow-h5-v1.1.zip` **185,473 B**，SHA-256 **`958258934d7c425ec8f2cf6885c58b90747dbf55ddc63239632106395176eb3a`**；`unzip -t` 无错；29 zip 项 / 21 文件；无 `mock-ad.js`/Mock/本地测试/测试开关/`window.AshenVow`/`AV_STORE_RELEASE_QA`/「10 秒」；唯一「无广告」为法务历史说明句；`build-info.json` 一致；旧归档 SHA-256 `95018b24…f962` 未变、`git diff` 为空；旧 build 冻结 exit 1。
- 必跑回归实测：`node --test tests/unit/*.test.js` **188/188 pass** exit 0；`sim-playthrough.js` exit 0（victory=true/deaths=0/kills=9/6 技能/adRevives=0/Boss phase=2/simTime=26.1）；`playthrough.js` 1280 granted 与 844 declined 均 exit 0/verdict=true（bootMs 124/105、fps 60/56、kills=11、deaths=0、0 广告事件）；`ad-flows.js all` **69/69** exit 0；`layout-audit.js` 24/24；`perf-mobile.js` 29/29（avg 60.2–60.5、bootMs 100–120ms）；`store-v11-smoke.js` 27/27；旧 `store-smoke.js` 19/19；`build-taptap-v1.1-package.js --check-archive`（临时副本）exit 0（重建 zip 仅时间戳元数据哈希不同，解压内容与仓库候选包 `diff -qr` 完全一致）。

### BUG-V11-01 回归验证（H5 修复 f0f87fc；QA 回归通过 → Closed）

- **修复确认**：`src/game/player.js` `receiveAttack` 在普通受击分支前增加 `hurtInvuln > 1e-6` 免伤返回（`invulnerable`），`Player.update` 对倒计时做 `<1e-6 → 0` 吸附；优先级为死亡→全局无敌/复活无敌→闪避 i 帧→格挡/弹反/破防→受击无敌→普通受击。
- **QA 独立 core 探针（12 项专项全过）**：首击 10 伤害 hp 120→110、`hurtInvuln=0.60`、warmth 2.5/counter true、进入 hitstun；0.60s 内紧接第二击 `outcome='invulnerable'`/0 伤害/hp 110/**不刷新或触发余温**/不重置硬直（action 对象与 t 不变）/不击退（x 不变）/hitsTaken 不变/`hurtInvuln` 仍 0.60；0.583s 仍 invulnerable；0.617s 恢复命中，余温 ×0.8 伤害 8、hp 110→102、重新 0.60s 无敌+余温刷新 2.5s；35/60 帧仍无敌、36/60 帧 float-snap 后命中；`enemyStrike` 路径一致；死亡/全局无敌/闪避 i 帧/弹反/格挡（blocked 削血 3、耗精力 15、hp 117）/破防（hit 13+hitstun+设置 hurtInvuln，随后立刻 invulnerable）优先级正确。原 Wave3 失败项转 PASS（`qa-regress-probe-core.log`/`.json` 102/102；`qa-regress-ad-flows.log` 2 条浏览器断言通过）。
- **状态**：**Closed（H5 已修复 f0f87fc；QA 回归通过）**。

### BUG-V11-02 回归验证（H5 修复 f0f87fc；QA 回归通过 → Closed）

- **修复确认**：`populateBonfire(index, opts)` 增加 `trackOffer`/session+状态去重；`_preparePanel('bonfire')` 递增 session 并首次 track；`blessing_offer_show` 改到展示点仅 eligible 时记录；死亡面板 `onDeath` 重置 key，`updateDeathScreen(trackOffer)` 按 `deathsThisJourney|状态` 去重，隐藏不记，ticker 仍 `trackOffer=false`。
- **QA 独立 ad-offer 探针（10/10 通过）**：死亡面板正常打开：revive+drop 各 +1（delta 2，eligible=true），静置 1.7s 增量 0；死亡面板冷却中打开：仅记录 1 次 revive eligible=false，静置 0.6s 增量 0，冷却清零后按钮 enabled；祭坛打开+静置 1.7s：`ad_offer_show`/altar_blessing 各 +1、`blessing_offer_show:altar_blessing` +1、eligible +1，继续静置 1.7s 增量 0，按钮 ready/armed；关闭重开每次 +1、静置 1.2s 0；祭坛冷却中打开：记录 1 次 eligible=false（不记 blessing_offer_show），静置 1.2s 0；冷却→可用资格变化：恰好再 +1 offer（eligible=true）+1 blessing_offer_show，静置 1.3s 0；拒绝同意隐藏状态增量为 0；无页面异常。另 QA 浏览器主探针旧区间（祭坛面板静置 1.7s）由 Wave3 的 +3 变为 **+0**（`qa-regress-probe-browser.log` INFO `offersBefore=6, offersAfter=6, delta=0`）；`qa-regress-ad-flows.log` 3 条去重断言通过。
- **状态**：**Closed（H5 已修复 f0f87fc；QA 回归通过）**。

### 本次新增观察（非阻塞）

- **OBS-V11-08 [P3 统计口径边缘]**：死亡面板在冷却中打开后，仅等待冷却到期（不重新死亡/不重开面板）时按钮会变为 enabled，但 `ad_offer_show` 不补记（QA 探针实录 `deltaReady=0`）；祭坛面板同场景会补记 1 次 eligible=true（`deltaReady=+1`，`ad_offer_eligible:altar_blessing +1`、`blessing_offer_show +1`）。无重复上报、无玩法/发奖/合规影响；仅死亡面板「冷却→可用」资格变化少记 1 次 eligible offer。建议若需完全对称，可在死亡面板 ticker 检测资格由非 ready→ready 时补记一次（沿用现有 deaths|状态 key 去重）。证据：`qa-regress-probe-ad-offer.log`/`.json`（INFO death eligibility transition `deltaReady:0`）。
- **OBS-V11-09 [P3 测试环境/脚本健壮性，非产品缺陷]**：本 Bot 首次独立跑 `tests/e2e/playthrough.js 844 390 1 declined` 时，约 25s（x=1052、kills=9）页面进入 `mode=paused overlay=pause` 并停住，脚本未处理 `pause` 覆盖层而等到超时（`pageErrors` 无产品异常）；清理进程后单独重跑同一命令 exit 0、verdict=true（bootMs=105、fps=56、kills=11、deaths=0）。归因 headless 页面 `visibilitychange` 触发 UI 自动暂停（`ui.js:810-813`），属测试环境/脚本覆盖缺口；建议后续在 headless 流程处理 pause 覆盖层或明确禁用自动暂停，避免误判产品回归。证据：`qa-regress-pt-mobile.log`（重跑通过）与 QA 运行记录。

### 其余项状态（本轮不变）

- **BUG-V11-03 [P2 测试债]**：旧 v1 `run-e2e.js`/`qa-ad-policy.js` 未迁移，保持 Open（非阻塞；QA extra 探针 8/8 已验证殿堂/设置/存档刷新/清档/旧档迁移功能正常）。
- **BUG-V11-04 [P3 口径/文档]**：sim kills=9 vs PRD §1.5「11 击杀」保持 Open（PM 澄清；PRD 表构成 3+4+1=8 自身不一致）。
- **BUG-V11-05 [P3 范围说明]**：可选 P1 余火庇护未做，Accepted（PRD 明示可选不阻塞）。
- **BUG-V11-06 [P2 文档同步]**：法务/UED 2.5s/15s/3s 旧占位保持 Open；游戏/候选包实际 3.0s/20s/8000ms 且扫描无旧时长文案；提审前法务/UED 终稿同步。
- **OBS-V11-07 [P3 外部未覆盖]**：真实 TapTap 宿主/真机/广告填充/平台开通/隐私声明/广告位审批/提审/真人体验仍未验证（外部门禁；不纳入本轮通过范围）。

---

## UED 走查修复回归复核（H5 commit `d9679ee`，2026-12-21）

- 基线：`d9679ee`（父 `3e1adbb` = PM PRD 勘误，父 `18b3b5f` = UED 走查 `10-ued-final.md`）；本轮 QA 只读源码/候选包，在源码一致临时副本 `/tmp/qa-v11-regress2` 独立复跑（`diff -qr` 0 差异），证据 `tests/qa/v11/qa-regress2-*`。
- 新候选包：`release/taptap-v1.1/ashen-vow-h5-v1.1.zip` **186,987 B**，SHA-256 **`e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`**；`unzip -t` 无错；29 zip 项 / 21 文件；无 `mock-ad.js`/Mock/本地测试/测试开关/`window.AshenVow`/`AV_STORE_RELEASE_QA`/「10 秒」；唯一「无广告」为法务历史说明句；`build-info.json` 一致；旧归档 SHA-256 `95018b24…f962` 未变、`git diff` 为空；旧 build 冻结 exit 1；临时副本 `build --check-archive` exit 0（重建 zip 因时间戳元数据哈希 `acb52502…`，解压内容与仓库包 `diff -qr` 完全一致）。
- 必跑回归实测：unit **190/190** exit 0（856.7ms）；sim exit 0（victory=true/deaths=0/kills=9/6 技能/adRevives=0/Boss phase=2/simTime=26.1）；playthrough 桌面 1280 granted 与移动 844 declined 均 exit 0/verdict=true（bootMs 110/113、fps 60/60、kills=11、deaths=0、0 广告事件）；ad-flows **70/70** exit 0；layout-audit **88/88** exit 0；perf-mobile **29/29** exit 0（6 场景 avg 60.1–60.6、minBucket 全 60、bootMs 109–113ms、清理全过）；store-v11 27/27；旧 store 19/19。
- QA 独立探针：**UED P0/P1 专项 60/60**（见下）；core 102/102（BUG-V11-01 仍通过）；browser 56/56（BUG-V11-02 祭坛 delta 0）；ad-offer 10/10；extra 8/8。

### BUG-V11-07（UED P0-1）回归验证 → Closed

- **修复确认**：`ui.js` 新增 `_layoutJoystickZone()` 仅在 `#touch-controls` 可见且 `#skill-grid` 有布局时写 `--joy-zone-right=min(0.42W, skillGrid.left−16)`，隐藏/未布局时移除内联值回落 CSS 公式；`syncChrome`/`onResize` 重算并同步摇杆测量；CSS `#joystick-zone` z-index 25→20，`.ctrl-btn/#skill-grid` z-index 26，几何相邻时按钮优先命中。
- **QA 独立验证（三档 844×390 / 667×375 / 1280×720 全过）**：`#joystick-zone` 右边界实测 **328 / 239.5 / 532 px**（computed `--joy-zone-right` 与 rect.right 匹配 ±0.6px，left=0）；`zone.right <= skillGrid.left−16`；6 个 `.skill-btn` 中心 + `#btn-attack/#btn-dodge/#btn-guard/#btn-heavy/#btn-heal` 中心 + `#btn-interact` 中心 `elementFromPoint` 全部命中按钮自身/后代，无一命中 `#joystick-zone`。**667×375 左列真实点击**：鼠标点击 `ember_slash` 中心 → 冷却>0、精力 110→92；触屏点击 `shadow_raid` 中心（受控解锁后）→ 冷却>0、精力 110→93。另 1280 鼠标拖动摇杆后 `data-input` 保持 `keyboard`（P2-3）。
- **状态**：**Closed（H5 已修复 d9679ee；QA 回归通过）**。证据：`qa-regress2-probe-ued.log`/`.json`、`qa-regress2-layout-audit.log`。

### BUG-V11-08（UED P1-1）回归验证 → Closed

- **修复确认**：重燃态 `#death-sub` 加 `.is-hidden` 并清空（去掉与横幅重复的「第 N 次倒下 · 余火不灭」）；短屏 `@media (max-height:500px)` 压缩死亡面板但三按钮（revive/drop_protect/give-up）均保持 ≥44px；1280 桌面保持原尺寸/footer。
- **QA 独立验证（三档均构造 `deathsThisJourney=2` 再死 + 携带余火 12 + fake tap 同意/宿主/60s 门控）**：`#screen-death[data-refire="true"]`、重燃横幅可见且含「第 3 次倒下 · 余火不灭」；`#death-sub` 为 `display:none`/`.is-hidden` 且文本为空；整屏「余火不灭」出现次数=1；三按钮全部可见、高度均 ≥44px（give-up≥44）、均在视口内、两两重叠=0；`#screen-death`/`.death-panel`/document `scrollTop=0` 且 `scrollHeight<=clientHeight+1`（首屏无需滚动，无裁切）；give-up 中心 `elementFromPoint` 命中按钮本身。
- **状态**：**Closed（H5 已修复 d9679ee；QA 回归通过）**。证据：`qa-regress2-probe-ued.log`/`.json`、`qa-regress2-layout-audit.log`。

### BUG-V11-09（UED P1-2）回归验证 → Closed

- **修复确认**：`.icon-btn` 视觉保留 34×34、通过 `::after{inset:-5px}` 扩到 44×44 命中区且去 clip-path（视觉由 `::before` 承载）；`.hud-right` gap 5→10 防命中区重叠；暂停菜单/标题次级/设置清除完成等按钮最小高度提升至 44px。
- **QA 独立验证（三档全过）**：`#btn-consent-close`、HUD 三图标（sound/codex/pause）、`#panel-codex .close-x`、`#panel-privacy .close-x` 视觉均 34×34，中心+上下左右 ±20px `elementFromPoint` 5/5 命中按钮自身（非邻居/画布）；HUD 音效图标中心 +20px 真实鼠标/触摸点击切换声音状态；codex/隐私关闭 X +20px 真实点击成功关闭；暂停 5 按钮、设置隐私/清除/完成 3 按钮、标题 4 个可见次级按钮高度均 ≥44px 且在视口内（含 667×375）。另 P2-1 触屏余火殿堂 `.codex-key` 可见数 0（桌面 6）。
- **状态**：**Closed（H5 已修复 d9679ee；QA 回归通过）**。证据：`qa-regress2-probe-ued.log`/`.json`、`qa-regress2-layout-audit.log`。

### BUG-V11-10（UED P1-3）回归验证 → Closed

- **修复确认**：`privacyPolicyExpanded` 默认 `false`；新增 `_syncPrivacyPolicyUi()` 统一同步按钮文案/`aria-expanded`/正文显隐（init/populatePrivacy/toggle 共用）；`#privacy-policy-body` 初始加 `is-hidden`；旧 `.privacy-status 12px !important` 改为 13px。
- **QA 独立验证（三档全过）**：隐私面板初始「查看《隐私政策》全文」/`aria-expanded=false`/正文隐藏；点击→「收起《隐私政策》全文」/true/正文可见（>1000 字）；再点→「查看」/false/隐藏；`#privacy-status` 计算字号 13px；隐私 toggle 48px、policy 44px；同意弹窗 `#btn-consent-policy` 同样 查看(false/隐藏)↔收起(true/可见) 同步（844/667 需先滚入视口，属遗留 P2-5）。
- **状态**：**Closed（H5 已修复 d9679ee；QA 回归通过）**。证据：`qa-regress2-probe-ued.log`/`.json`、`qa-regress2-layout-audit.log`。

### 文档闭环复核（BUG-V11-04 / BUG-V11-06）

- **BUG-V11-04 Closed**：PM `3e1adbb` 修订 `01-prd.md`（§1.5/§6.2 C7/§7.4 + 头部勘误）：配置 7 普通/精英 + 1 Boss = 8；`stats.kills` 含休息重置重复击杀（实测 sim=9、浏览器双端=11）属正常计数、不作硬性验收数；硬性验收 victory/deaths 0–2/6 技能/adRevives=0/Boss phase=2/无广告事件。QA 实测与勘误一致（`qa-regress2-sim.log`/`pt-*.log`）。
- **BUG-V11-06 Closed**：法务 `52cd6b1` 更新 `04-compliance-ads.md` r2（2.5s/15s/3s 占位→常规 60%+2.0s、重燃 3.0s、冷却 20s、加载 8000ms、关闭兜底 120000ms、Boss 常规≤2+重燃额外≤1、首启 60s 会话+持久化最严口径、祝祷 +15%/-10%）；`08-compliance-final.md`（`8097f68`）记录最终复核状态；`02-ued-mobile-controls.md` 无 `2.5 秒/15 秒/180 秒` 旧数值占位；游戏/候选包扫描无旧时长文案（`qa-regress2-scan.log`）。

### 本轮新增/保留观察（非阻塞）

- **OBS-V11-13 [P2/P3，UED 遗留]**：UED 走查遗留 P2-4（≤500 高隐私/同意正文仍 12.5px；844×390 隐私仍两列）、P2-5（同意弹窗「查看《隐私政策》全文」在 844/667 折叠线下需滚动；主选择按钮 sticky 首屏可见）、P2-6（设置→隐私关闭回游戏而非返回设置，规范二选一可接受）、P2-7 余部（旧 `.move-pad/.skill-bar/.action-pad` 废弃 CSS 仍保留，`.interact-wrap` 已变量化）、P2-8（主键/动作/战技第二行 9px 标签未目视截图确认）。均非阻塞，按 `06-implementation.md §9.7` 排期。
- **OBS-V11-08 [P3，保留]**：本轮 ad-offer 探针仍复现：死亡面板冷却中打开后仅等冷却到期不补记 `ad_offer_show`（deltaReady=0；祭坛同场景 +1）；无重复、无玩法影响。
- **OBS-V11-09 [P3，保留]**：本轮 regress2 `playthrough 844 declined` 一次通过（60s exit0/verdict=true），headless visibility 自动暂停未复现；保留测试脚本健壮性建议。
- **BUG-V11-03 [P2 测试债，保留 Open]**：旧 v1 `run-e2e.js`/`qa-ad-policy.js` 未迁移；extra 8/8 已验证殿堂/设置/存档刷新/清档/旧档迁移功能正常。
- **BUG-V11-05 [P3，保持 Accepted]**：PRD `3e1adbb` 确认可选 P1 余火庇护本期未做；仅 config/存档预留字段、无 UI/残留文案。
- **OBS-V11-07 [外部未覆盖，保持]**：真实 TapTap 宿主/真机/广告填充/平台开通/隐私声明/广告位审批/提审/真人体验仍未验证（外部门禁；不纳入本轮通过范围）。


---

# v1.2 缺陷 / 观察项（QA 测试工程师 · Wave3 初始验收 + 修复轮复验，2026-12-22）

- 初始验收基线：`bbfb172`（实现链 `11c9ba1`→`d090c0a`→`cf63b8f`→`00a8f76`）；修复轮基线：`47e045b`（隐私 v1.1/补签 7 天/重复奖励/营地全屏/技能 Lv/教学/667 签到/红点）；最终基线：`f13a80b`（代码 `3280891`：营地资源并入顶栏/内容区达标，候选包重建）。
- 最终候选包：`release/taptap-v1.2/ashen-vow-h5-v1.2.zip` **238,381 B / SHA-256 `2c7e77772770c6f29e93c0f39dfba5d0decd021bea29c3b172fdf7cfe8c0e579`**；旧归档 v1.1 `e2b17244…5df72`、旧商店 `95018b24…f962` 未变。
- 报告：`docs/v1.2/07-qa-report.md`；证据：初始轮 `tests/qa/v12/qa-wave3-*`、修复轮 `tests/qa/v12/qa-fix-*`、截图 `tests/qa/v12/{shots,qa-fix-shots}`、探针 `tests/qa/qa-v12-probe-*.js`（研发自测日志未覆盖）。
- **最终结论：功能 P0 = 0、P1 = 0；首轮 5 类 P1（BUG-V12-01~05）修复轮全部关闭并经 QA 独立复验；BUG-V12-11 在 `3280891` 后关闭；剩余 P2：BUG-V12-09（adSimMode）、BUG-V12-12（红点 partial）；OBS-V12-02（UED 增强项）/OBS-V12-07（外部）。通过 v1.2 内部验收，可交付 lead 发布决策；不具备提审/上线条件（外部平台门禁 + 剩余 P2 未闭环）。**
- 严重度口径：P0 = 运行阻断/数据丢失/合规硬违约；P1 = 验收规格/提审前置项未满足；P2 = 非阻塞应修；P3 = 观察/外部。

## 速览

| 编号 | 首轮级别 | 标题 | 修复轮状态 | 证据 |
|---|---|---|---|---|
| BUG-V12-01 | P1（提审阻断） | 隐私政策仍 v1.0，缺 v1.2 本地数据与互不绑定条款 | **Closed**（v1.1 三档+包+store 35/35） | `qa-fix-probe-browser`、`qa-fix-store-v12-smoke` |
| BUG-V12-02 | P1（UED P0-1） | 营地 overlay/页签 32/无吸底/内容区矮/667 首屏 2/6/无红点 | **Closed（P0 项）**：全屏/页签 44/吸底/6·6 与 4·6 首屏/状态/火焰/红点通过；残留高度差转 BUG-V12-11 | `qa-fix-probe-browser`、`qa-fix-probe-camp` |
| BUG-V12-03 | P1（UED P0-2） | 战技无 `data-level`/`.lv-badge`/aria Lv | **Closed**（三档 8/8） | `qa-fix-probe-browser` |
| BUG-V12-04 | P1（UED P0-3） | 征程卡无 data-state/selected/评级火焰 | **Closed**（6 卡状态/选中/火焰元素齐备；详情/缩略图为增强项） | `qa-fix-probe-browser` |
| BUG-V12-05 | P1（UED P0-4） | 触屏教学与 L 形/4×2/3×3 矛盾 | **Closed**（文案已改，无矛盾） | `qa-fix-probe-browser` |
| BUG-V12-06 | P2 | 签到限定重复发放缺「余火 80+结晶 4」 | **Closed**（活动探针 5/6，仅时钟回拨观察） | `qa-fix-probe-activities` |
| BUG-V12-07 | P2 | PRD 补签「7 天内」与实现不一致 | **Closed**（gap7 允许/gap8 拒绝，PRD 一致） | `qa-fix-probe-activities`、单测 216 |
| BUG-V12-08 | P2 | 667 签到 7 格 4+3 两行 | **Closed**（667 单行） | `qa-fix-probe-browser` |
| BUG-V12-09 | P2 | 候选包 `adSimMode` 死字段/引用 | **Open（P2，未修）**：无 UI/行为；建议清理+构建门禁 | `13-fix-report.md`、包 grep |
| BUG-V12-10 | P2 | 断签提示/补签禁用原因不可见 | **Closed**（中性提示+余火不足 200 可见，无广告/付费） | `qa-fix-probe-signin-ui` |
| BUG-V12-11 | P2（新） | 营地内容区 198/183/504 vs UED 242/231/552（少 44–48px）；667 首屏 4/6 卡 | **Closed**（`3280891` 后 244/229/558，±2px 内；667 4/6 可滚动） | `qa-final-probe-camp`、`qa-final-probe-browser` |
| BUG-V12-12 | P2/P3（新） | 红点仅页签（可见 2），标题/HUD 营地入口与 seen 持久化未做 | **Open（P2/P3，非阻塞）** | `qa-fix-probe-browser`、`13-fix-report.md` |
| OBS-V12-01 | P3（法务已接受） | 本地时钟回拨可重复领第 1 天奖励（无现金/付费/联网） | 观察保留（法务 §2.2） | `qa-fix-probe-activities` |
| OBS-V12-02 | P2/P3 | UED 其余增强：武器 4 行对比/预览、外观二级切换/限定角标/预览、章节详情/缩略图、667 顶部遮挡、旧 CSS、战技下一级提示 | 未做/部分（修复报告已列） | `10-ued-review-v12.md`、`13-fix-report.md` |
| OBS-V12-07 | P3（外部） | 真实宿主/广告填充/真机/平台审核/隐私声明/真人时长/视觉观感 | 未验证；上线/提审门禁 | QA 环境限制 |

## 最终复验（`3280891` / 候选包 `2c7e7777…`）

- 受影响项独立复跑：unit 216/216、v12-flows 14/14、layout-audit 101/101、perf 29/29（avg 59.7–60.4、minBucket 56/60）、store-v12 35/35、playthrough 844 `verdict=true/skills8/allCleared/boot111/fps60/kills54/deaths0`；`build --check-archive` exit 0（23 文件/238,381 B/旧归档 unchanged、重建内容一致）；探针 core 78/78、browser **72/72**、ads 7/7、活动 5/6（仅时钟回拨观察）；营地实测 244/229/558。
- 未受影响项（playthrough 1280、ad-flows 71/71、store-v11 27/27、旧 store 19/19、旧构建冻结）沿用 `47e045b` 结果。

## 修复轮必跑与独立验证（`47e045b`）

- 必跑 12/12 符合预期：unit **216/216**；sim `victory=true/allCleared=true/deaths=0/kills=51/136.5s`、6 章 A/A/S/A/S/S、8 技能/5 武器、终 Boss 330/phase2；playthrough 1280 `verdict=true/skills8/allCleared/0 广告/boot123/fps58/kills51/deaths0`、844 `同/boot110/fps60/kills51/deaths0`；v12-flows **14/14**；ad-flows **71/71**；layout-audit **101/101**；perf **29/29**（avg 60.2–60.5、minBucket 60、frameMsAvg 16.7）；store-v12 **35/35**；store-v11 **27/27**；旧 store **19/19**；旧 build 冻结 exit 1；`build --check-archive` exit 0（23 文件/238,307 B/旧归档 unchanged；重建内容与仓库包一致）。
- 独立探针：核心 **78/78**；浏览器三档 **72 项 69 过/3 失败**（仅营地内容区高度 P2）；广告策略 **7/7**；活动 **5/6**（唯一失败=时钟回拨观察）；断签 UI 独立复核通过；隐私 v1.1 三档+包+store 通过；右侧 8 键三档与 UED ±0px、L 形动作组、CORE 零交集、零重叠、真实点击施放；签到/试炼真实点击、章节锁定/进入/首通/重玩、升级/装备/存档迁移全过。

## 缺陷详情（初始轮复现 + 修复轮验证）

### BUG-V12-01 [P1 · 提审阻断] 隐私政策仍 v1.0 → 修复后 Closed
- 首轮：`index.html:347/374` 与候选包 `index.html:340/367` 均 v1.0，缺签到/试炼/成长本地数据与互不绑定条款；三档浏览器 `v11=false/signIn=false/trial=false/notBound=false`。
- 修复：`47e045b` 升 v1.1 并增补字段/条款/同意弹窗本地数据摘要（`13-fix-report.md`）。
- QA 复验：三档正文含 v1.1/签到/试炼/互不绑定；候选包同源；`store-v12-smoke` 35/35。**Closed**。

### BUG-V12-02 [P1 · UED P0-1] 营地结构/可达性 → 修复后 Closed（P0 项）
- 首轮：`#panel-camp` overlay、页签 6×32px、无吸底栏、body 183/170/434、667 首屏 2/6、无红点/状态/火焰。
- 修复：`#screen-camp` 全屏、页签 44、`#camp-actionbar`、卡 state/selected/火焰/主题渐变、页签红点。
- QA 复验：面板=视口、页签 6×44、吸底栏=1、章节卡 6 个均 state/selected/火焰、ch1 selected、可见红点 2、844/1280 首屏 6/6、667 4/6、无横向溢出；点锁定 ch2 不进入、点 ch1 进入。**P0 项 Closed；残留 body 高差另立 BUG-V12-11**。

### BUG-V12-03 [P1 · UED P0-2] 战技 Lv 不可视 → Closed
- 首轮：8 键 `data-level=null`、`.lv-badge=0`、aria Lv=0。
- 修复后 QA 复验：8 键 `data-level` 1–5、`.lv-badge` 8、aria `LvN/5` 8/8（三档）。**Closed**。

### BUG-V12-04 [P1 · UED P0-3] 征程卡状态/评级 → Closed
- 首轮：6 卡无 data-state/selected/火焰。
- 修复后：6 卡均有 `data-state`（ch1 open、ch2–6 locked）、`data-selected`（ch1 true）、`.rank-flames` 6 个；详情抽屉/独立缩略图未做，列 OBS-V12-02。**Closed（P0 属性/徽章/选中）**。

### BUG-V12-05 [P1 · UED P0-4] 教学文案矛盾 → Closed
- 首轮：`底部一排是闪避、格挡、重击`、`2×4`。
- 修复后：L 形位置说明 + 「宽屏两排四列、小屏三列三行」，无矛盾（三档）。**Closed**。

### BUG-V12-06 [P2] 签到限定重复奖励 → Closed
- 首轮：day3 重复仅幽影尘 10（缺 80+结晶 4）、day7 重复仅基础 200。
- 修复后 QA 独立探针：day3/day7 重复均正确发「余火 80+技能结晶 4」并保留基础资源。**Closed**。

### BUG-V12-07 [P2] 补签 7 天口径 → Closed
- 首轮：实现不限制 7 天，PRD 写 7 天内、运营文案已删。
- 修复后：`makeupWindow gap 2–7`，gap7 允许、gap8/9 `window_expired` 且不扣余火；PRD 与实现一致。**Closed**。

### BUG-V12-08 [P2] 667 签到两行 → Closed
- 修复后 667 签到 7 格同一行（top 单一值）。**Closed**。

### BUG-V12-09 [P2 · 未修 · 唯一剩余功能外 P2] 候选包 `adSimMode` 死字段/引用
- 修复后仍存在（`ui.js` 260/283/790、`storage.js`、`game.js`）；无 UI/无行为/无法切换 Mock；`13-fix-report.md` 如实列为未修。**Open（P2）**，建议发布前清理并加构建静态门禁。

### BUG-V12-10 [P2] 断签/补签原因不可见 → Closed
- 修复后 844 独立复核：断签显示「连续签到已中断，明日重新开始第 1 天；已获得的限定奖励会保留。」；余火不足时补签禁用并显示「余火不足，需要 200 余火」；无广告/付费按钮。**Closed**。

### BUG-V12-11 [P2 · 新] 营地内容区高度低于 UED 目标 → Closed
- `47e045b` 后 `#camp-body` 高 198/183/504 vs UED §4.2 242/231/552（少 44–48px）；667 首屏 4/6 卡。
- `3280891` 将资源并入顶栏/压缩顶栏与吸底栏后：实测 **244/229/558**（目标 242/231/552，±2px 内），页签 44/吸底栏/无横向溢出/6·6 与 4·6 首屏保持通过；浏览器探针 **72/72**。**Closed**。

### BUG-V12-12 [P2/P3 · 新] 红点 partial
- 修复后 6 页签有 `.red-dot`（新鲜档可见 2），标题/HUD 营地入口红点与 `seen` 持久化未做（`13-fix-report.md` 列 P1-1 部分修复）。不闪烁、不阻断。**Open（P2/P3）**。

### OBS-V12-01 [P3 · 法务已接受] 本地时钟回拨
- 先领 12/10 再改 12/9 可再领第 1 天奖励（totalDays+1）；仅虚拟资源、无联网/现金/付费；按法务 §2.2 接受为单机边界。**观察保留**。

### OBS-V12-02 [P2/P3 · UED 增强项]
- 武器 4 行属性对比/预览、外观二级切换/「限定」角标/预览、章节详情抽屉/缩略图、667 顶部区域条收窄、旧底部动作/2×4 CSS 清理、战技面板下一级效果提示；未做/部分（`13-fix-report.md` 已列），不阻断本轮 P0/P1 关闭，建议后续小版本。

### OBS-V12-07 [P3 · 外部]
- 真实 TapTap 宿主/广告填充/时长/onClose/onError、真机 iOS/Android/WebKit/安全区/手势、平台广告能力/隐私声明/审核与提审、真人 60–90 分钟/手感/视觉观感未验证；上线/提审前门禁（已留 9 张修复轮截图供人工目视）。


---

## v1.2 P2 收尾关闭（H5 99f75ec/163607d + lead 独立复核，2026-12-22）

- **BUG-V12-09 [P2] → Closed**：`adSimMode` 死字段/死 UI 已从 `storage/game/ui/index.html` 移除；旧档字段加载忽略；候选包源码 0 命中；构建静态门禁新增 `/adSimMode/`；`store-v12-smoke` 35/35、lead 独立复跑通过。
- **BUG-V12-12 [P2/P3] → Closed**：新增 `save.ui.campSeen` 持久化；6 页签红点按可行动状态 key 与 seen 比较；标题/HUD/暂停菜单营地入口红点；`v12-flows` 21/21（新增 7 条红点/持久化断言）；访问/关闭后清除、刷新保持已读、签到领取后不重新冒点；lead 独立复跑通过。
- 最终候选包：`release/taptap-v1.2/ashen-vow-h5-v1.2.zip`（239,346 B / SHA-256 `8ca79d02a00440c6aff2eb7455411ef8510d69d0a217614d6d72fc17617f3e0c`）；详见 `docs/v1.2/18-final-status-v12.md`。
