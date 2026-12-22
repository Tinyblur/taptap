仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd；以 origin/main 最新 `47e045b` 为准）。若本机 git push 因凭据失败，至少本地 commit 并回报 hash，不要 force push。owner 已授权 v1.2 迭代；全部奖励仅游戏内虚拟。

【任务卡】《余火誓约》v1.2 · 法务修复复核（关闭 P1-1 / P2-2/3/4/P3-1）
- H5 首轮因上下文失败后，lead 已按你的 `11-legal-final-v12.md` 修复并提交 `47e045b`（含 `13-fix-report.md`）。请只读复核并输出 `games/ashen-vow/docs/v1.2/14-legal-closure-v12.md`，只改此文件；不改源码/测试/release/平台。
- 核对项：
  1) 隐私政策 v1.1：`index.html` 与候选包 `release/taptap-v1.2/ashen-vow/index.html` 是否均为 v1.1、更新日期、含 v1.2 本地字段（chapters/signIn/trials/activities/材料/武器/皮肤/技能/特效）、含「签到/试炼/首通/成长与广告互不绑定」及本地日期不联网校验条款、历史版本说明；同意弹窗本地游玩摘要；`store-v12-smoke`/`ad-flows` 断言真实；
  2) 补签 7 天窗口（`src/core/activities.js`：gap 2–7 可补签、>7 返回 `window_expired` 不扣余火）、重复限定奖励「余火×80 + 技能结晶×4」双发、断签中性提示与补签禁用原因（`ui.js`）是否关闭 P2-2/P2-3/P2-4；
  3) `05-ops-events-v12.md` 与 `12-ops-copy-final.md` 是否关闭 P2-1（七日签到/不看广告也可完整通关/八战技/7 天补签口径/禁用词），以及商店文案与实机一致性；
  4) 新候选包 `release/taptap-v1.2/ashen-vow-h5-v1.2.zip`（应为 238,307 B，SHA-256 `0c86e2101b0122e788ff5e6061da2726432517fc642e4cea7b30b4bd03495315`；以实际测量为准）静态门禁/无 Mock/旧归档 hash 未变；P2-5 `adSimMode` 死引用仍存在则如实记为未关闭（不阻断）；
  5) 平台门禁（平台隐私声明 no_processing owner 决策、备案 46899、商店素材仍旧等）仍待 owner；不得写已提审/已上线。
- 输出明确结论：P0/P1 数、P1-1 是否关闭、剩余 P2/P3、是否可进入 owner 发布决策；git commit（前缀「法务:」）+ hash 回报。
