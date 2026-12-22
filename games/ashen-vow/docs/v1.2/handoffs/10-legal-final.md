仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。owner 已明确授权 v1.2 迭代开发；H5 研发已提交实现（origin/main 最新研发 commit `00a8f76`，含 `11c9ba1`/`d090c0a`/`cf63b8f`）。

【任务卡】《余火誓约》v1.2「爽快远征版」· 法务合规专员（Wave3 实现终审）
- 目标项目：余火誓约，目录：games/ashen-vow/；允许修改：docs/v1.2/11-legal-final-v12.md（新建）；只读其它全部（不改源码/测试/release/平台）。
- 输入：docs/v1.2/00-lead-plan.md、01-prd.md、03-art-vfx-v12.md、04-compliance-v12.md（Wave1 审查）、05-ops-events-v12.md（商店/公告草稿）、06-implementation.md、02-ued-layout-v12.md；实际实现：src/config.js、src/core/activities.js、src/core/storage.js、src/core/progression.js、src/core/ads.js、src/ui/ui.js、index.html、release/taptap-v1.2/**、scripts/build-taptap-v1.2-package.js、tests/e2e/v12-flows.js、ad-flows.js、store-v12-smoke.js。
- 必查并逐项给结论（PASS/需修/风险，P0/P1/P2）：
  1) **虚拟奖励铁律**：7 日签到第 3 天特效/第 7 天皮肤、测试/试炼奖励、新手燃火计划、首通奖励、武器/皮肤/技能/特效成长——全部游戏内虚拟；确认源码/候选包/UI 无实物/现金/红包/抽奖/转盘/概率付费/网赚/付费购买/内购/现金兑换/广告解锁永久内容；签到/试炼无广告按钮、不看广告可领/可参与；补签仅余火 200/自然周 1 次；消费/奖励文案与数值和 PRD/04 一致；
  2) **离线本地/隐私**：本地日期/存档、无联网/无个人信息/无排行榜；存档 v3 迁移保留同意键/广告计数/时间戳/统计；不因迁移重置同意/冷却；签到限定不补发；`progression.js` 不读 ads/consent；无隐藏付费/抽卡；
  3) **广告/隐私不回退**：对比 v1.1，ads.js/revive-fsm/storage 同意键/首启 60s/20s/三入口/5·2+1/守护2/祝祷1/450ms/无广告完整通关/同意弹窗/隐私面板；候选包无 mock-ad.js/无 Mock/无测试开关/无 10 秒承诺；**平台隐私声明风险**：v1.2 提审前 owner 必须决定更新含平台激励视频声明或书面确认沿用 `no_processing`（与已上线广告版《消消星球》一致）；未闭环不得提审 v1.2；
  4) **内容/软著/适龄/AI**：新增 6 章/中 Boss/皮肤「血月」/技能名/成就/文案是否有违规、血腥/恐怖/诱导/绝对化/未验证数据；AI 声明/适龄/隐私/小游戏备案平台门禁；商店 v1.2 文案草稿（05-ops）与实现是否一致、禁用词清单（四式/无广告/10 秒/必得/必过/100%/未验证时长/帧率/留存/收益等）；
  5) **QA/合规验收清单**：列出可逐项核对的 checklist 与必须修复项；明确本轮法务结论（P0/P1 数、是否可交付/可提审前置条件）。
- 验收：真实对照源码/候选包/文档逐项复核，不虚报；git commit（前缀「法务:」）+ commit hash 回报。
