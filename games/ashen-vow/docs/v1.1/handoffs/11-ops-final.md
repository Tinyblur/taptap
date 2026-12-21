仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。本轮不操作 TapTap 后台/不上传/不提审/不发帖。

【任务卡】《余火誓约》v1.1「爽快觉醒版」· 资深游戏运营（Wave 3 最终运营文案与上线清单）
- 目标项目：余火誓约，目录：games/ashen-vow/；H5 研发 Wave2 已交付（3df3ef1/354e9e2/cb6afe9/fca3e9b），实现报告 docs/v1.1/06-implementation.md，候选包 release/taptap-v1.1/（21 文件，zip sha256 见 build-info.json）。
- 允许修改的文件范围：仅 games/ashen-vow/docs/v1.1/09-ops-final.md 与 games/ashen-vow/docs/v1.1/05-ops-ads-plan.md（同步最终口径/占位数值）；其它文件只读（不改源码/候选包/旧归档/factory/根 README；不改平台）。
- 输入（先读）：docs/v1.1/05-ops-ads-plan.md、00-lead-plan.md、01-prd.md、04-compliance-ads.md、06-implementation.md、release/taptap-v1.1/README.md/build-info.json、release/taptap-store/store-copy.md、README.md、tests/qa/v11/*.log（真实测试证据，仅引用已跑结果）。
- 输出（必须落盘）：
  - games/ashen-vow/docs/v1.1/09-ops-final.md：v1.1 最终运营/变现/上线清单：
    1) 最终广告点位与玩家价值口径（revive 常规/余火重燃+第3次倒下、drop_protect、altar_blessing；频控 20s/每局5/Boss 2+重燃1/守护2/祝祷1/首启60s；失败不扣次数；无广告可完整通关），与实现/config 一致；
    2) 最终商店页改版文案定稿（名称余火誓约、类型动作、首页推荐语候选、简介、开发者的话、更新公告/FAQ 草稿要点）：严格对齐实机 6 技能名与解锁、手游摇杆/键位、难度爽感、真实 TapTap 激励视频；删除旧「四式/无广告/首版无广告/Mock/本地测试」口径；不得写「10 秒」、不得写未验证的通关时长/帧率/留存/收益/「必过」等；引用真实实现与已跑测试数据须可复核；
    3) 平台侧开通与上线清单（只读/待 owner 授权项）：app 1187769 广告能力开通与激励计划/财务、测试/正式广告位、隐私声明由 no_processing 更新、新包上传/新版本/提审（不覆盖审核中的 908896/1540802）、商店素材重拍、上线后监控与回退预案；每步列 owner 授权点与回执归档路径（release/taptap-v1.1/receipts/ 规划）；
    4) 上线后本地埋点观察口径（rekindle_success/altar_blessing_success/ad_offer_show 原因/revive_success rekindle 标记等，不收集个人信息；不自行估算收益）；
    5) 风险/未验证项与不做事項（实物/现金/抽奖、卖永久数值、改消消星球已发布内容）。
  - 同步更新 05-ops-ads-plan.md 中与最终实现不一致的占位数值（如 15s→20s、2.5s→3.0s、3s 退避→20s 冷却），并在文档顶部注明「Wave3 已按最终实现修订」。
- 验收标准：文案与实现/法务一致、无违禁词与未验证数据、上线清单完整且明确未执行；git commit（前缀「运营:」）+ 本地 commit hash 回报。
- 完成后回报：报告路径/commit hash、最终文案要点、待 owner 授权事项、风险。
