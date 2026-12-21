仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。

【任务卡】《余火誓约》v1.1「爽快觉醒版」· 资深游戏运营
- 目标项目：余火誓约，目录：games/ashen-vow/
- 发起人 / 验收人：lead（owner 已明确指示「所有人，开干」，并明确要求广告要加进去）
- 时间盒：1 轮（先落盘文档并 commit+push）
- 背景与当前状态：app 1187769《余火誓约》商店无广告包 908896 已提审（version 1540802，审核中）；owner 认为游戏没有广告，要求加入激励视频（例如死亡后看广告原地继续、死 3 次后继续玩等）并提升爽感、增加技能。v1.1 将接入 TapTap H5 宿主激励视频并产出候选包，但本轮不发布。总计划见 games/ashen-vow/docs/v1.1/00-lead-plan.md（先读）。
- 输入（只读）：
  - games/ashen-vow/release/taptap-store/README.md、store-copy.md、games/ashen-vow/docs/02-game-design.md、07-risks-roadmap.md
  - games/xiaoxiaoxingqiu/docs/ads-integration.md、docs/ops/r405-ad-config-2026-12-20.json、docs/ops/r405-platform-evidence-2026-12-20.md、games/xiaoxiaoxingqiu/release/taptap-v11.5/README.md（已上线广告版参照）
  - games/ashen-vow/docs/v1.1/00-lead-plan.md
- 输出（必须落盘）：
  - games/ashen-vow/docs/v1.1/05-ops-ads-plan.md：v1.1 运营与广告变现方案，至少包含：
    1) 激励视频点位运营设计：revive（原地复活，累计第 3 次倒下触发「余火重燃」满血+清弹幕）、drop_protect（守护余火）、altar_blessing（焚香祝祷）各自的玩家价值、预期点击动机、频控建议（避免像 v1 180s 冷却挡住复活机会）、无广告体验保障；不得做自动/强制广告、不卖永久数值；
    2) 平台侧开通与上线清单（只读核对，不执行写操作）：TapTap 小游戏广告能力开通（开发者中心 app 1187769 小游戏广告、财务/激励计划、广告位/测试广告位）、隐私声明从「不处理个人信息/无广告」更新、版本提审与新包体、商店页截图/视频/简介更新；列清每步 owner 授权点与需保留的回执；当前审核中版本如何处理（避免覆盖正在审核的 908896 包）；
    3) 商店页改版文案草稿：名称不变《余火誓约》，简介/开发者的话/推荐语/卖点（手游摇杆操作、6 大主动战技、爽快连击与余火重燃、激励视频可选复活、无广告可通关），明确对外不得宣称「10 秒广告」；避免绝对化/虚假宣传；不得写未验证数据；
    4) 上线后观察指标与本地埋点事件建议（死亡/复活广告展示点击完成失败/第 3 次重燃/各技能使用/通关时长/留存线索），不收集个人信息；
    5) 社区公告/更新说明草稿（不发布），以及风险与不做事項（不发实物/现金、不卖永久技能、不改消消星球已发布内容）。
- 允许修改的文件范围：仅 games/ashen-vow/docs/v1.1/05-ops-ads-plan.md；其它文件只读；不改代码、不改另一个游戏、不改 release/taptap-store/ 现有归档、不操作 TapTap 后台。
- 接口依赖 / 规格：点位 id 与计划一致 revive/drop_protect/altar_blessing；平台开通证据格式参考消消星球 r405 文档；文案供后续 lead/H5 研发更新 store-copy 时采用（本轮先出草稿）。
- 验收标准（必须可复核）：
  - [ ] 三个广告点位的运营价值与频控合理，体现「被 NPC 打死也有动力继续玩」；
  - [ ] 平台侧待办与 owner 授权点/证据清单完整，明确不覆盖现有审核包；
  - [ ] 商店文案草稿合规、无「10 秒」承诺、无未验证数据；
  - [ ] git commit（前缀「运营:」）+ 推送 origin main 成功并回报 commit。
- 发布/外部动作：无（只读核对；不得改 TapTap 后台/商店资料/发帖）。
- 完成后回报：文件、commit/推送核实、关键运营建议、平台侧待 owner 决策事项、风险。
