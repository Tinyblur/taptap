# R-405 TapTap 激励视频广告（方案 A）实现交付材料（§四 / 法务复核与 QA 验收用）

- 版本：实现交付 v1.0（2026-12-20）
- 负责人：H5 游戏研发
- 同步基线：已合并 main（含 QA test-plan §12.7 AD-55~AD-62 与 `docs/ads-mock-acceptance.md`）
- 分支：`Tinyblur/v11-ads`（独立分支开发，未合并 main、未发版/提审、未动活动/官方帖/内购）
- 依据：`docs/roadmap.md` §三·补 R-405（含 2026-12-20 产品冻结文案口径 40d36b9）、`docs/ued-spec.md` v1.5 §14/§15（d72857b/22a863c，替代原 620×940 兜底布局）、`docs/privacy-policy-v2.md`（v2.0 定稿）、`docs/ad-compliance-assessment.md`、`docs/test-plan.md` §12（含 §12.7 AD-55~AD-62 校准）、`docs/ads-mock-acceptance.md`
- 新增/修改代码：`src/js/core/ads.js`、`src/js/core/privacy-text.js`、`src/js/ads.js`、`src/js/scenes.js`、`src/js/game.js`（挽救移出可用性判定与 `itemAvailability` 对齐，不改规则）、`src/js/audio.js`（广告期静音接口）、`src/js/core/storage.js`（`ddx_ads`/`ddx_privacy_consent` 读写）、`src/js/main.js`、`src/index.html`、`tests/test-core.js`、`tests/e2e/run-e2e.js`、`tests/e2e/ads-e2e.js`、`tests/e2e/render-perf.js`
- 未修改：`docs/` 下其他角色文件、活动相关文件、官方帖、内购、关卡配置、`Stars.fromItemUses`、每日挑战、成就定义；未新增任何视觉资产/外链资源。

---

## 一、广告触发点清单（仅方案 A 两个奖励位；全部玩家主动点击）

| 奖励位 | 场景/条件 | 入口样式与文案（逐字） | 奖励 | 频控 |
|---|---|---|---|---|
| A 失败面板广告挽救 | 仅普通关（≥2 关）失败面板；玩家已通关第 1 关；移出可用（卡槽有牌且临时区有空位）优先，否则撤销可用；两者均不可用不显示不占位 | 次级样式 540×108，顶部「广告/视频」标准标识 108×36；`看视频广告 · 用移出挽救（本局剩 1 次）` / `看视频广告 · 用撤销挽救（本局剩 1 次）`；与主按钮/免费挽救/分享间距 ≥24 | 完整观看 `onClose({isEnded:true})` 后：对应道具临时 +1 并立即执行既有 `rescue()`（不消耗玩家原有次数；走消耗/动画/计时恢复/`rescued` 事件），关闭失败结算回对局；`itemsUsed+1`、`rescuedThisRun=true`（可触发 `a_rescue`）；不额外弹广告确认/Toast（既有 `rescued` 事件 Toast 保留） | 每局 A≤1、与 B 合计≤2；每日≤4（仅成功发奖+1）；每次尝试终止更新 `lastAt` ≥60s；连续失败 2 次/2004/2005 置灰冷却 |
| B 对局内 +1 次道具 | 仅普通关（≥2 关）且已通关第 1 关；四类道具（移出/撤销/洗牌/提示）剩余次数=0 且按现有可用性可立即使用 | 按钮用尽态 + 底部骑边「广告/视频」小号标识 92×30（可用：白底橙描边/全彩图标/无次数徽标；置灰：灰底灰描边/图标 0.4/灰标识） | 点击 → 确认弹窗（620×660，标题 `看视频广告 · 获得 +1 次〈道具名〉`；正文逐字 `观看完整视频广告，可获得 1 次〈道具名〉（本局剩 1 次）。使用该道具将计入本局道具使用次数，影响星级。仅完整观看后发放；中途关闭或加载失败不发放，也不扣除任何道具。`；主按钮 `观看广告` / 次按钮 `取消`）。完整观看后次数 +1（不自动使用，徽标立即更新，不额外 Toast）；玩家再次点击使用才扣次并 `itemsUsed+1` | 每局 B≤1、与 A 合计≤2；每日≤4；≥60s 间隔；连续失败 2 次/2004/2005 置灰冷却 |

**入口隐藏（不渲染、不占位、无提示）**：无 `window.tap` / `createRewardedVideoAd` 不可用；`navigator.onLine===false`；隐私政策 v2.0 未同意（未决定/拒绝/撤回）；首启 60s 内；第 1 关始终无（含已通关复玩）；未通关第 1 关前；每日挑战/无尽/主界面/启动/胜利结算/关卡解锁/成就/皮肤/排行；每局该位已用；每日≥4；距上次终止<60s；A 两道具均不可用；B 道具当前不可执行。**仅**连续失败 2 次或平台频控错误（2004/2005）在本局对应入口置灰（点击仅 Toast `广告暂时不可用，请稍后再试`，不请求广告不改状态）。

**隐私政策 v2.0 首启同意弹层（R2，UED v1.5 §14.10）**：含广告版本首次启动/版本升级后弹出（本次为 v2.0）；面板 680×H、顶 y=380 固定（不遮 12+/健康忠告，底部隐私入口可点）；全文 32 行逐字取自 `docs/privacy-policy-v2.md` 第一部分（`src/js/core/privacy-text.js`，E2E 与文档逐字比对）；主按钮「同意并继续」/次按钮「拒绝」（中性样式）/文字链「隐私政策全文」；不设 X、点击遮层不关闭、无预勾选；拒绝后顶部两行轻提示逐字；未决定可经返回键（桌面 Escape）关闭本次启动，不写 agree，下次启动再弹。S1 隐私弹层 v2 双行标题 + 可滚动全文 + 动态按钮「撤回广告同意/关闭广告」↔「同意并开启广告」（即时生效、无需重启）+ 关闭。

---

## 二、发奖状态机与异常矩阵

```
点击入口 → 状态校验（能力/在线/同意/首启60s/普通关≥2/已通关1/每日<4/本局<1/非冷却/间隔≥60s/对象可用）
  ├─ 隐藏 → 不渲染/无提示（B 回退普通用尽提示；A 按钮不占位）
  ├─ 置灰 → 仅 Toast「广告暂时不可用，请稍后再试」，不 create/load/show、不改状态
  └─ 可用 → 防重入(currentRequest) → 懒创建/复用 window.tap.createRewardedVideoAd({}) 单例
        → 暂停计时/静音（onAdStart，不打开暂停弹窗）→ 加载遮罩（≤3s 墙钟）
        → load() → show() → 平台展示（游戏侧不叠加 UI）
            ├─ onClose({isEnded:true})  → 唯一发奖路径：lastAt=now；dayCount+1；runCount[slot]+1；
            │                             失败计数/冷却清零；校验入口状态仍成立 → 发奖（A 临时+1+rescue；B +1 不自动用）
            ├─ onClose({isEnded!==true})→ 不发奖；lastAt=now；不计失败；Toast「需完整观看视频才可获得奖励」
            ├─ load/show reject / onError / 无填充 / 3s 超时 / 异常
            │                           → 不发奖不扣次数；lastAt=now；failure[slot]+1；
            │                             失败=2 或错误码 2004/2005 → cooldownUntil=greyUntil=now+30s（置灰冷却 30s）；30s 后若 60s 最小间隔未到回隐藏（条件 3），60s 后可重试；
            │                             Toast「广告暂时不可用，请稍后再试」；不自动弹平台错误框
            └─ 终止（成功/取消/失败/超时）→ 撤下遮罩、恢复计时/音效/输入（onAdEnd），清理定时器
```

| 异常/边界 | 行为 |
|---|---|
| `onClose` 重复回调 / 发奖后再次 `onError` / 连点观看广告 / 多次点击入口 | 同一请求 `settled` 后全部忽略；`currentRequest` 期间入口点击无响应；发奖前再次校验入口状态（A 仍在失败态且挽救对象仍可执行；B 道具仍为 0 次且仍可立即使用），否则不重复发奖；E2E 覆盖重复回调与连点 |
| 中途关闭（`isEnded!==true` / 缺 `isEnded` / 非 `true` 值） | 不发奖、不扣道具/本局/每日次数、更新 `lastAt`、不计失败计数；Toast 取消文案；失败面板保持原状 |
| 加载/展示失败、`onError`、无填充（1004）、3s 超时 | 失败降级（见上）；`lastAt` 更新；连续失败 2 次本局入口置灰；`errorCode` 用 `Number(err.errCode ?? err.errno)` 归一，兼容 iOS 字符串 `"1004"`/`"2004"` 与 Android `{errno:-1, errCode}` |
| 频控错误 2004/2005（首次即识别） | 归一为数字后置灰冷却 30s（`cooldownUntil=greyUntil=now+30s`）；30s 后若 60s 最小间隔未到按 UED §14.1 条件 3 回隐藏（不占位），60s 后可重试；点击置灰仅 Toast |
| 3s 超时口径 | 真实 `setTimeout(3000)` 覆盖 create/load/show 启动阶段（load/show 挂起时 ≤3s 降级）；`show()` 成功进入平台展示后清除启动计时（避免真实 15–30s 视频被误判超时），另设 120s 极端兜底仅防 `onClose` 永不回调导致永久锁输入（记录于本报告） |
| 切后台/来电/回调异常 | 以 `onClose` 为准，未结束不发奖；广告期间引擎已暂停、`pauseOnHide` 不再弹暂停框；`onClose`/失败/超时恢复计时与音效 |
| 计时/音效 | 广告加载与展示期间 `engine.pause()`（复用现有暂停逻辑，不改变暂停弹窗状态）与 `audio.setSuppressed(true)`（不改用户 `ddx_sound` 存档/UI）；结束/失败/超时/取消恢复；A 失败态本身已停表 |
| 减少动效 | 确认弹窗/同意弹窗/加载遮罩 80ms 淡入无缩放；广告按钮按下保留底色变化取消缩放；Toast 2000ms（80 淡入 + 1840 停留 + 80 淡出、无位移）；不新增循环动画 |
| 每局/每日/间隔 | 每局=new 开局实例（startLevel/重开/下一关/重试重置 `runCount` 与失败/冷却；广告挽救回同局不重置；刷新/重启重置）；每日按北京时间自然日 UTC+8 跨日重置；`lastAt` 每次终止更新，59.999s 不可/60s 可 |

---

## 三、降级逻辑

1. **无 tap / create 不可用**：实时 feature detect（`typeof window.tap?.createRewardedVideoAd === 'function'`，不缓存旧值、不缓存能力）；入口永久隐藏、无提示、0 create/load/show、v1/v1.1 行为完全一致。
2. **离线（`navigator.onLine===false`）**：入口隐藏无提示；恢复在线且其余条件满足后自动恢复显示（每帧/每次查询实时判定），无异常提示。
3. **未同意/拒绝/撤回隐私 v2**：不创建、不 load/show；全部广告入口隐藏；核心玩法完整可玩；撤回/拒绝即时生效（若已有实例则 dispose 并停止后续创建，重新同意后可再创建）；读取失败/隐私模式/存档损坏视为未决定。
4. **tap 已注入但平台未开通/无广告位**：允许入口按条件显示；玩家主动点击并确认后 create/load/show 失败 → 3s 内失败降级 Toast「广告暂时不可用，请稍后再试」，不发奖、不扣次数/道具、不卡流程、不自动弹平台错误框；连续失败 2 次入口置灰冷却；不重试风暴（无自动重试）。
5. **旧存档/损坏/隐私模式**：`ddx_ads` 缺失/非法/损坏/读取异常 → 默认值；旧存档只追加新 key，不覆盖 `ddx_progress/ddx_stars/ddx_sound/ddx_daily/ddx_achv/ddx_motion`；写入失败静默降级为内存态。
6. **性能/启动**：广告单例仅在玩家主动点击且通过全部门禁后才首次创建（首启 60s/第 1 关/未同意前 0 创建）；渲染层仅在每帧对已用尽道具/失败面板做轻量状态判定，不引入资源/循环动画/网络请求；包体新增约 30KB 纯 JS。

---

## 四、网络请求清单（H5 侧新增 0；宿主接口说明）

- **H5 游戏本体新增 fetch/XHR/WebSocket/beacon = 0**：广告请求、素材下载、曝光/点击/关闭上报均由 TapTap 宿主注入的 `window.tap` 广告组件（平台/Dirichlet 聚合）发起；游戏代码只调用 `window.tap.createRewardedVideoAd({})`、`load()`、`show()` 并监听 `onLoad/onError/onClose`，不引入外部 SDK/外链脚本/广告域名/adUnitId。
- **H5 主流程请求**：仅本地静态资源（`/src/` 页面/脚本/本地关卡 JSON/`../assets/` 图片），无任何外网域名；`docs/privacy-policy-v2.md` 全文内嵌于本地 JS，不远程拉取。
- **E2E 审计**：`window.fetch/XMLHttpRequest.open/WebSocket/sendBeacon` 包装计数全程 = 0；CDP `Network.requestWillBeSent` 无外网/非本地请求；E2E 另有既有请求审计断言；E2E 隐私政策逐字比对源已改为 `docs/privacy-policy-v2.md` 第一部分（AD-39/AD-61）。
- **权限**：游戏代码不调用任何系统权限/设备信息 API（相机/麦克风/定位/通讯录/通知等）；宿主广告链路权限行为按平台文档与真机联调确认（R5，本环境无真机，标「未覆盖」）。
- **加载/展示接口**：`tap.createRewardedVideoAd({})`（单例）→ `onLoad/onError/onClose` → `load()` → `show()`；不做 `adUnitId`/广告位选择/主动关闭（平台控制）。

---

## 五、本地数据 `ddx_ads` 字段 / 清理 / 降级（R2 隐私政策 v2.0 已列明）

| key | 结构 | 用途 | 清理/降级 |
|---|---|---|---|
| `ddx_ads` | `{v:1, day:'YYYY-MM-DD', dayCount:0, lastAt:0, firstLaunchAt:0, runCount:{a:0,b:0}}` | 仅频控/计数：北京时间自然日、当日成功发奖次数、上次广告尝试终止时间、首次启动时间（首次写入不随刷新重置；旧玩家升级后首次启动视为首次记录；时钟回拨视为未满 60s）、本局 A/B 已用计数；不存广告内容、不存个人信息、不上传 | 清除浏览器数据/卸载即删除；损坏/缺失/隐私模式静默降级默认值；只追加不迁移旧 key；每次落盘仅 6 个规范字段 |
| `ddx_privacy_consent` | `{version:'v2', choice:'agree'\|'decline', at:<时间戳>}` | 隐私政策 v2.0 同意状态（`choice==='agree' && version==='v2'` 才允许 create/load/show）；未设置/损坏/旧版本=未决定（下次启动再弹，0 广告）；拒绝/未决定/撤回均隐藏入口 | 仅本地保存；`saveConsent('undecided')`/清除即未决定；兼容旧原型字符串 `agreed/refused/withdrawn` 读取（写入统一为 v2 JSON） |

> 隐私政策 v2.0 第一部分已列出 `ddx_ads` 字段（day/dayCount/lastAt/firstLaunchAt/runCount）与 `ddx_privacy_consent` 本地键，与实际实现一致。

---

## 六、平台协议 / 聚合名单 / 平台能力（R3/R4/R5/R6，运营/法务/平台侧待办）

- 平台广告能力开通（`status=active`、正式广告位提审）、财务主体/激励计划签约、小游戏容器/媒体身份确认：**未完成（平台侧 `NOT_ENABLED`）**，阻塞真机联调与上线。
- 广告服务/激励计划协议、聚合合作方名单（Dirichlet/TapADN 及穿山甲/优量汇等）、TapTap 平台隐私声明与数据出境核查：**运营/法务/平台留档待补**（`docs/privacy-policy-v2.md` §四 R6 清单）。
- 未成年人能力（不推个性化广告、不适宜品类过滤、年龄/儿童标识）：**待平台书面确认并留证**。
- 真机广告画面「广告」标识、可中途关闭、关闭热区不误触、宿主链路权限：**未覆盖（无真机/平台未开通，待补测）**；mock 逻辑侧已覆盖关闭/降级/权限零新增。

---

## 七、广告 UI 文案与截图

- **文案**：全部逐字对齐 `docs/roadmap.md` 2026-12-20 产品冻结口径与 `docs/ued-spec.md` v1.5 §14（确认弹窗主/次按钮最终为 `观看广告` / `取消`；A/B 成功发奖均不新增 Toast；失败/取消 Toast 逐字；置灰/隐藏矩阵；隐私同意/拒绝/撤回文案逐字取自 `docs/privacy-policy-v2.md`）。E2E 对标题/正文/按钮/Toast/同意弹层文案逐字断言。
- **版式**：按 UED v1.5（非兜底 620×940）：失败面板广告布局 **620×980**（免费挽救 512..600、广告挽救 540×108 @40,624..732、分享 756..844、回主页文字 y892/命中 848..936、间距 ≥24），广告按钮隐藏回 620×840；确认弹窗 620×660；加载遮罩 380×180；同意弹层 680×H（基准 858，top 380）；隐私弹层 v2 640×H（基准 1180，可滚动）；三视口 375×667/390×844/428×926 不破版。
- **截图（E2E 生成于 `tests/e2e/shots/`，`.gitignore` 不入库；运行 E2E 后可见）**：
  - `tests/e2e/shots/ads-consent.png` 首启隐私 v2.0 同意弹层
  - `tests/e2e/shots/ads-privacy-v2.png` 隐私政策 v2.0 全文/撤回重新同意弹层
  - `tests/e2e/shots/ads-consent-declined.png` 拒绝后顶部轻提示
  - `tests/e2e/shots/ads-a-rescue.png` 失败面板 620×980 广告挽救（移出分支）
  - `tests/e2e/shots/ads-b-badge.png` 道具用尽态「广告/视频」标识
  - `tests/e2e/shots/ads-b-confirm.png` 道具用尽确认弹窗 620×660
  - `tests/e2e/shots/ads-loading.png` 广告加载遮罩 380×180
  - `tests/e2e/shots/ads-layout-375x667.png` / `ads-layout-390x844.png` / `ads-layout-428x926.png` 三视口广告布局
  - `tests/e2e/shots/ads-menu-after.png` 回到主界面

---

## 八、QA 测试与报告（本分支自测结果；QA 正式报告/真机证据待补）

- 单测：`node tests/run.js` → **123 / 123 通过**（原 110 + R-405 核心 ads 13 项：dateKey、ddx_ads 容错/跨日、首启 60s 边界、每日≤4 仅成功+1、60s 间隔、每局 A/B 及重置、同意三态/撤回、隐藏条件、错误码归一、失败计数/冷却、文案逐字、storage 容错）。
- E2E：`DDX_E2E_PORT=8135 DDX_E2E_DEBUG_PORT=9482 node tests/e2e/run-e2e.js` → **227 / 227 通过**（原 163 项 + 预置同意态回归检查 1 项 + R-405 专项 63 项；已对齐 QA test-plan §12.7 AD-55~AD-62 与 docs/ads-mock-acceptance.md；覆盖同意弹层三态/撤回/重新同意/未决定重弹、0 广告调用、首启 60s、第 1 关/未通关/每日/主界面隐藏、A/B 全分支、3s 真实超时、连续失败置灰/2004 冷却、每日/跨日/间隔、iOS 字符串与 Android 数字错误码、幂等/连点、加载遮罩/暂停计时/静音恢复、三视口、请求/权限审计、无页面 JS 错误）。
- 性能：`node tests/e2e/render-perf.js` → 渲染检查通过，第 10 关 168 牌持续交互平均 **57.6 FPS**（≥30 达标；基线 ~58fps 无显著回退）。
- 真机/PC TapTap 宿主联调：**未覆盖**（平台未开通/无测试广告位/无真机），待 owner/运营开通后补测并留证（AD-42/43/51）。
- 已知本地时间频控风险（R9）：每日上限按设备本地日期（北京时间计算）可被改设备时间绕过，作为无服务端本地频控可接受，不加技术；不崩溃/不破坏存档；上线后监控异常高频。

---

## 九、商店页 / 隐私政策 v2 / 公告（法务/运营待办）

- 隐私政策 v2.0 游戏内落地已完成（隐私弹层 v2、同意弹层 v2、撤回/重新同意、全文逐字内嵌）；**最终法务书面复核、compliance.md 归口关闭、商店页 v1.5 整篇替换、开发者中心文本同步、公告/FAQ/更新日志（R7）由法务/运营按门禁执行**。
- 上线门禁未变：平台 `status=active` + 正式广告位提审通过 + 法务书面复核通过 + QA 通过（含真机证据）+ owner 确认；**未过门禁不得提审/上线**；审核中的无广告 v1 包保持不动；本分支尚未发版/合并/提审。
- 遗留 TODO：
  1. 平台开通后真机/PC 宿主联调（真实激励视频展示/关闭热区/广告标识/权限/失败码/未成年人能力）与证据留档；
  2. 法务 v2.0 最终书面复核、商店页 v1.5 最终对外发布版、公告/FAQ/更新日志、聚合名单/协议/数据出境材料；
  3. UED v1.5 已按当前仓库版本落地；若后续 UED 微调坐标/样式，文案与显隐规则不得改（本报告截图需同步更新）；
  4. 版本升级（v2→v3 等）隐私政策时需同步更新 `privacy-text.js` 与同意版本判定并重弹。


---

## 十、提测附：mock 钩子 / `DDX.Ads` / `window.__ddx.ads` 说明（供 QA mock 验收）

### 10.1 文件与全局对象

| 名称 | 位置 | 说明 |
|---|---|---|
| `DDX.AdsCore` | `src/js/core/ads.js` | 纯函数核心（Node 可 require）：`dateKey/ defaultAds/normalizeAds/rollback.../entryState/applyResult/resetRun/normalizeErrorCode/loadConsent/saveConsent/needsConsentPrompt/文案常量`；单测直接 `require('../src/js/core/ads.js')` |
| `DDX.Ads.create(opts)` | `src/js/ads.js` | 适配层工厂；推荐用 `window.__ddx.ads`（main.js 已挂载场景创建的实例） |
| `window.__ddx.ads` | 仅浏览器运行时 | 只读状态钩子 + 调试方法；不缓存 `window.tap` 能力（每帧/每次查询实时检测） |
| `window.__ddx.scenes._internals.getAdsEntryState(slot)` | 调试钩子 | 场景上下文化入口三态：`{slot, visible, state:'hidden'|'grey'|'active', reason, cooldownUntil, greyUntil, failureCount, ok}`；`reason` 取 `noCapability/offline/noConsent/firstLaunch/notNormalLevel/level1/firstLevelNotCleared/dailyLimit/runLimit/cooldown/interval/ok` |
| `window.__ddx.scenes.compliance` | 调试钩子 | `privacyPolicy`（v2.0 全文 32 行数组，与 `docs/privacy-policy-v2.md` 第一部分逐字一致）、`consentCopy`（标题/版本/说明/按钮/拒绝提示逐字） |

### 10.2 `window.__ddx.ads` 只读字段与方法

- 字段（getter，只读）：`available`（能力/在线/同意/首启/普通关≥2/已通关 1/每日<4/60s 间隔/非冷却/至少一入口未用，整体是否可用）、`day`、`dayCount`、`lastAt`、`firstLaunchAt`、`runCount:{a,b}`、`failureCount`（两槽最大值）、`cooldownUntil`（两槽冷却/grey 截止最大值，=触发时刻+30s）、`greyUntil`（置灰截止，同上）、`currentRequest`（`null` 或 `{id,slot,startedAt,displayed}`）、`lastErrorCode`（最近归一错误码数字或 null）、`lastOutcome`（`'rewarded'|'cancelled'|'failed'|null`）、`slots:{a:{failureCount,cooldownUntil,greyUntil}, b:{...}}`。
- 方法（供 QA/调试，不改变只读语义）：`entryState(slot)`、`canAttempt(slot)`、`isGrey(slot)`、`isBusy()`、`isLoading()`、`isShowing()`、`getConsent()`（返回 `'agreed'|'refused'|'undecided'`）、`getConsentRecord()`（`{version:'v2',choice:'agree'|'decline',at}` 或 null）、`needsConsentPrompt()`、`setConsent('agree'|'decline'|'undecided')`（写 `ddx_privacy_consent` v2 JSON，即时生效）、`newRun()`、`init()`、`refreshDay()`、`dispose()`。
- `DDX.Ads.create(opts)` 可注入：`storage`（getItem/setItem/removeItem 兼容对象，默认 localStorage）、`now`（默认 `Date.now`，支持页面覆写时间）、`getRoot`（默认 window，用于读取 `tap`）、`getContext`（返回 `{mode,levelId,clearedFirst}`）、`onAdStart/onAdEnd`（暂停计时/静音/恢复）、`toastAd`（广告专用 Toast 2000ms）。

### 10.3 mock `window.tap` 契约（QA `page.addInitScript` 或运行时注入均可）

```js
window.tap = {
  createRewardedVideoAd(opts) { // opts 恒为 {}（无 adUnitId）
    return {
      onLoad(cb) {}, onError(cb) {}, onClose(cb) {},
      load() { return Promise.resolve(); },   // 可 reject / 返回永不 resolve 的 Promise 测 3s 超时
      show() { return Promise.resolve(); },   // 可 reject / 挂起；平台展示后由测试调用 closeCb({isEnded:true|false})
      destroy() {},
    };
  },
};
```

- 单例语义：首次**真正尝试**（全部条件含同意/首启/关卡/频控/对象可用均通过且玩家主动点击）才调用一次 `createRewardedVideoAd({})`；同一 `window.tap` 对象后续复用不重复 create；若 `window.tap` 被替换为新对象，会在下次尝试时自动 dispose 旧实例并重新 create（适配层不缓存旧 `tap`）。
- 超时：`load()`/`show()` 启动阶段 3s 真实墙钟超时（挂起 Promise 即触发失败降级）；`show()` 成功后清理启动计时避免真实 15–30s 视频误判，仅保留 120s `onClose` 极端兜底防永久锁输入。
- 回调：`onClose` 仅 `res.isEnded === true` 发奖；`isEnded:false`/缺失/非 `true` → 不奖 + Toast 取消；`onError(err)` 用 `Number(err.errCode ?? err.errno)` 归一；重复回调在请求 settle 后全部忽略；`show()` 挂起时既可等 3s 超时也可手动 `closeCb({isEnded:true})` 完成发奖（此时不发奖给超时后迟到的回调）。
- 时间控制：状态判定/首启 60s/60s 间隔/UTC+8 跨日读取 `Date.now()`，可在页面内替换 `Date.now`（建议在启动前注入或在 `window.__adBase` 基础上偏移；`firstLaunchAt` 首次启动写入后不随刷新重置）。
- 验证参考实现：`tests/e2e/ads-e2e.js` 内含可配置 mock（`loadImpl/showImpl/loadReject/showReject/errorOnShow/closeOnShow` 与 `creates/loads/shows/destroyed` 计数），可作为 QA mock 验收脚本参考；测试命令：`node tests/run.js`、`DDX_E2E_PORT=8135 DDX_E2E_DEBUG_PORT=9482 node tests/e2e/run-e2e.js`、`node tests/e2e/render-perf.js`。

### 10.4 隐私 v2.0 游戏内同步稿说明

- 游戏内隐私弹层 v2 / 首启同意弹层全文均来自 `src/js/core/privacy-text.js` 的 `PRIVACY_V2_PARAGRAPHS`（32 行，与 `docs/privacy-policy-v2.md` 第一部分逐字一致；E2E 实时比对源为 `docs/privacy-policy-v2.md` 第一部分，并校验无「草案」）。
- 标题两行：「隐私政策」+「v2.0（2026-12-20 生效）」；正文含广告服务条款、信息种类、共享/委托、个性化广告关闭指引（TapTap 客户端设置/客服）、撤回同意、未成年人条款、联系方式；底部隐私入口 v2 可滚动，按钮按 `ddx_privacy_consent.choice` 切换「撤回广告同意/关闭广告」↔「同意并开启广告」并即时生效。
- 仅含广告版本启用 v2.0 文本/同意弹层；如后续产出无广告构建，需保留 v1 文本/v1 版式与不弹同意弹层（本分支为含广告版本）。
