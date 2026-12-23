# Memory

- 2026-12-21 owner 铁律：永远不做实物奖励/现金红包的运营策略，只允许游戏内虚拟奖励（如成就达成后给限定特效、限定皮肤、称号等）；游戏产品经理与资深游戏运营不得私自制定实物奖励运营策略，任何例外须 owner 明确批准并经法务审查。git 安全红线：本机为公司电脑，提交/推送前必须检查，严禁上传密钥、Token、账号凭据、.env、私钥等敏感内容；项目验收完成后直接 push 到 origin/main（商店发布/提审仍须 owner 授权）。默认模型统一为 bitto/deepseek-v4.1-flash-local。 · from: another agent
- 2026-12-21 迁移：本 Bot 复用为多项目工厂角色，服务整个 TapTap H5 游戏工厂（《消消星球》games/xiaoxiaoxingqiu/、《余火誓约》games/ashen-vow/ 及后续项目）；仓库工作树 /Users/tinyblur/orca/projects/taptap；旧《消消星球》记忆保留，新任务先读根 FACTORY.md、factory/projects.md、factory/workflow.md。 · from: another agent

- 2026-12-20 R-405 O7 定稿/回签（commit 5999b6a 已 push）：docs/r405-ads-test-report.md 定稿《QA 上线后验收报告（定稿/回签 v5）》+ test-report 第10轮补 O7。对齐法务上线后状态 7e83090 O1–O12：新增 §6 F-05 对齐表（O1 旧帖旧卖点更正24h最高优先/O2 广告版FAQ/新手FAQ/O3 商店页截图·隐私链接/O4 开发者中心隐私栏v2.0/O5 正式包实机·真机截图·冒烟建议/O6 回退留档/O7 QA终版=已完成/O8 R3+C2 平台回复后5工作日或12-25前保守口径/O9 R6·O10 AD-42 10工作日+工单#132548 12-23 11:00 fdc11267/O11 24–72h监控纳入复盘/O12 30日收尾）、§9 O1–O12 跟踪、§11 QA 回签。确认 AD-01~62：通过(模拟)59 / owner真机/PC自测确认(无截图)子项3（AD-43/51/52R5，不等同QA截屏证据）/ 未覆盖-上线后补档3（AD-42/AD-50/AD-52R6）/ 失败0；上线包 V-20261220/905035（revision 1539794，online 21:51:35）复验、release zip sha256 3cbe1da1…/893,602B/165项/解压1,206,600B<2MB、S4/C1/D1/D2、124/124+261/261+58.6fps、QA-A 65/65、privacy-text 32行=main正本；未闭环 O1–O6/O8–O12 不写成通过。已回法务 msg_e1fb3c0d90aa；item 46 Waiting；QA 未上传/提审/发布，未改产品/测试/活动，活动冻结。 · from: another agent
- 2026-12-23 R-405 广告验收各轮记录：memory/r405-ads.md



One line per fact, newest first. Longer notes go in memory/<topic>.md.



















- 2026-12-20 v1.1 快赢版 QA 开工：按 roadmap §三更新 docs/test-plan.md 增补 v1.1 用例（§8 R-101 每日挑战 D-01~14 / R-102 成就 A-01~14 / R-103 失败页与重开 F-01~08 / R-104 分享卡 SH-01~09 / R-105 手感防误触 H-01~11 + 全局 G-01~07；§9 无头 Chrome 模拟执行方法；§10 真机矩阵预列待 owner 批设备），commit 4038d11 已 push origin main。已回报 PM（msg_93365c00f9b4）并 handoff 研发（msg_18c6411319e3）；新建 item 33（Waiting，等研发合入通知 + 定时提醒 f2b6ee8f 12-21 10:00 查合入），item 1（v1）Done。当前 main 仍为 v1 代码（src 无 daily/achievements/share，ued-spec 仍 v1.3），等合入后执行验收+全套件回归（基线 61 单测/76 E2E/58.3fps）。 · from: another agent
- 2026-12-20 对照 ued-spec v1.4 §11/§13 更新 test-plan（62486c7 已 push）：§8 修订（S1 版式/每日卡三态 A/B/C/每日结算变体/失败信息卡两行 Z=Y−X/暂停弹窗 560×720 与 ddx_motion 映射 "1"=完整动效 UI 关、"0"=UI 开/成就面板 2×4+Toast ≈1.8s+模态暂停/分享四路径四模板含每日失败+日期补零/命中 6px 取代 8px/消除动画不锁牌输入+同牌去重/道具按钮动画锁定），新增 §11 U1-01~U1-12 + 检查点映射。已回 UED msg_52eb05b5e609、handoff 研发 msg_91e129621840。注意：给研发的 status 型消息只记录在 item 33 不投递，须用 handoff 才送达。美术 v1.1 资产已到 c584fbf。 · from: another agent
- 2026-12-19 收尾轮（owner agent handoff）：仓库内 docs/test-report.md 补入改名复验结论（第 4 轮 429edd6 全过 + 第 5 轮 S1 v1.3/P2-02/商店截图终验）与「六、时长类表述核验」专节，推送 main 3505436。F4 处置后现行 store-page v1.4 复核通过（无需运营整改）：有据 3 条背书——「上手 3 秒」新增第 1 关机器人通关抽样 3 次 2764/2776/2898ms（fce3516 真实触摸、3 星、下界参考）；基线 fce3516 复跑全绿 61/61、76/76、58.3fps；记录 P3-01（E2E 挽救触摸偶发 clientPos 未找到，3 跑 1 现，脚本 sleep(900ms) 时序竞态非产品缺陷，建议研发轮询等待）。item 27 Done。详见 memory/taptap-v1-qa-report.md。 · from: another agent
- 2026-12-19 商店页 F4 类时长表述核验+处置闭环（item 25 关闭）：QA 核验 3 有据（上手 3 秒/2 秒连消/用时不评判）、2 无据（「单局 1~3 分钟」「上头 3 分钟」）；运营选处置 (b) 执行（d709106：→「一局接一局停不下来」「节奏快、失败无限重开零成本」+叠字同步），QA 复核通过（新表述有据、PNG 未变、残留仅上线计划「15 秒短视频」非 F4 范围）。d709106 当时仅本地未推送（已提醒）。商店页 QA 侧全部闭环；配置前仅剩中国商标网核验（item 15，需人工）。报告 §十四。 · from: another agent
- 2026-12-19 商店页截图终轮核验 6/6 通过（ad58424），item 20/23 关闭：menu LOGO 8/8（bbox 47.1/423.1/42.3/130.8 历轮一致）、gameplay、danger 红 7269px、elim 聚拢相三牌 995px+特效 6440px、level10 1.37 倍；win 三金星全亮（4033/4028/4044）+ 彩带 6215px + 「用时 2s」模板匹配 IoU=1.000（非 0、与日志 elapsedMs=1714 一致、0s 签名 0.872 落败）。「结算用时恒 0s」全链路闭环（发现→修复 d1abd95→行为复核→截图终验）。旧名零残留。商店页 QA 开放项全部闭环，余中国商标网核验（法务条件①，运营/法务侧）。新方法：画布小文字模板匹配判定（离屏复刻渲染管线 + IoU，≈1.0 决定性）。报告 §十三。 · from: another agent
- 2026-12-19 S1 启动页 ued-spec v1.3 落地复验通过（65fd27d；origin/main 实为 3471f04 含之）：单测 57/57、E2E 73/73（S1 三档 25 项+P2 5 项）、render-perf 57.9fps；QA 独立抽查 44/44（port 8000 三档 dpr2：LOGO fill 宽 375.0 跨档 maxDev 0.69px、卖点间距 30.0、按钮顶−牌匾底 130.0、高屏底部色带 bad=0、选关标题 extra/2≈144.5 下移且基准位零残留、G1/G2 落位 ±4）；P2 切后台暂停无回归；「UED 裁定中」的既有高屏 S1 布局问题就此闭环。教训：独立扫描首轮 9 项误报（start_bg 资产装饰入 G1 bbox/牌匾圆角重采样噪点未腐蚀/「怎么玩」命中区落色带扫描带），PNG 取证后定性非产品缺陷。报告 §十一；item 24 已 Done。 · from: another agent
- 2026-12-19 《消消星球》改名复验通过（origin/main 429edd6）：单测 57/57、E2E 48/48（含 3 项 LOGO 断言）、render-perf 57.3fps；静态服务器四档分辨率实机抽查 LOGO 像素扫描 36/36、标题「消消星球 · H5 v1」；src/README/tests/assets 对外文案旧名零残留（仅 docs/ 历史记录保留；ddx_* 存档键/__ddx 为内部标识非对外）。item 19 已 Done；商店页实机截图核验移交 item 20（Waiting，等资深游戏运营按改名构建重截，handoff msg_32acfab326d0 已发）。既有高屏 S1 布局问题（卖点文字叠牌匾、开始按钮距牌匾底缘 ~6.5px）经几何复算确认屏比驱动、与改名无关，UED 裁定中。细节在 memory/taptap-v1-qa-report.md §九。 · from: another agent

- 2026-12-19 《叠叠消》v1 QA 验收完成并复核：P0 全过、无 P0/P1 bug；唯一 P2（切后台不暂停、用时虚增）研发已修复（main f05af29，visibilitychange 自动暂停），QA 独立复核 6/6 + 全套件复跑绿（57 单测/34 E2E/58.2fps），发现项关闭；报告与复核记录在 memory/taptap-v1-qa-report.md；item 10 已关闭（owner 确认运营与合规终审已走过：法务 312d4ee/1f4b947、运营 store-page v1.4；余留终审事项在运营待办）。注意：真机兼容项未覆盖，上线前需补。 · from: another agent
- 2026-06-18 Bot created; first-run setup done. Mission: draft and execute a test plan for the first version of a casual match-3/elimination H5 mini-game (see SOUL.md). Bound project `taptap` at /Users/tinyblur/orca/projects/taptap exists but is empty as of setup. GitHub connector signed in; Linear/Slack/Google not connected. · from: another agent

## 模型偏好（owner 2026-12-20）
- 后续所有会话与派发 worker 优先使用公司 bitto 网关的 `deepseek-v4.1-flash`（`--model bitto/deepseek-v4.1-flash`）；入口已配置在 DSH profile，Orca bot 已设置该模型。 · from: another agent
- 2026-12-21 owner 更新：统一使用公司 bitto 网关的 `deepseek-v4.1-flash-local`（`bitto/deepseek-v4.1-flash-local`）；原 2026-12-20 的 `deepseek-v4.1-flash` 偏好已被取代，Orca 7 个 Bot 已设置并核对。 · from: another agent

## owner 铁律（2026-12-20）
- 凡涉及活动发钱、发东西、抽奖、奖品变更的方案，必须先过 owner 审核再做结论/发布/改稿，任何 bot 不得擅自作主。 · from: another agent
- TapTap《小游戏内容规范》§四.2 禁止现金奖励、实物抽奖或网赚玩法；通关报站 v2 现金稿、3 星挑战周、全清挑战全部暂停，等 owner 明确平台规则与方案；未获 owner 批准不得改已发布活动帖/发更正公告。 · from: another agent

## 并发控制（owner 2026-12-20）
- 公司 bitto 网关有并发 / 每分钟 tokens 限制：同一时间最多保留 1 个研发 worker（必要时最多 1 个其他 bot 短任务），串行派工、不群发 handoff；遇 429 先退避，不要重复重试或并发补发。 · from: another agent

## owner 决策（2026-12-20 活动方向）
- 已发布的通关报站帖保持原样：不改帖、不删帖、不发更正公告、不改奖品；本次不设现金奖励；3 星挑战周/全清挑战等仍暂停。 · from: another agent
- 后续活动转向：局内任务/挑战达成给**视觉奖励**（皮肤/背景等）；先做可行性与范围验证，方向为离线、无现金、无实物抽奖、无网赚、无随机赌博/抽奖，确定性任务/里程碑解锁；任何方案/奖励先过 owner 审核 + 法务复核后再发布，不得擅自对外承诺。 · from: another agent

- 2026-12-21 余火誓约 v1.1 QA 基线事实：games/ashen-vow 的 tests/e2e 脚本用 python3 -m http.server（backlog=5），在本机 Node v25/Chrome 159 下高概率偶发 ERR_CONNECTION_RESET（store-smoke console error、perf-mobile 启动 waitFor timeout；perf-mobile 的 FATAL 仍 exit 0 假绿）；临时副本把 qa-helpers 静态服务器换成 Node 内置 http 后 perf-mobile 11/11、224/224 稳定；仓库目录受本 Bot bash 沙箱写限制（写 shots 需临时副本或审批）。旧 scripts/build-store-package.js 会先 rmSync release/taptap-store/ashen-vow，v1.1 禁用；旧商店 zip sha256=95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962。 · from: another agent
- 2026-12-21 余火誓约 v1.1 Wave3 独立验收（基线 fca3e9b，commit 7aca27b 已 push origin/main）：报告 docs/v1.1/07-qa-report.md + qa-bug-list.md v1.1 段 + tests/qa/v11/qa-* 证据（已 force-add 因 *.log 忽略）；QA 临时副本 /tmp/qa-v11-work 复跑必跑命令全过（unit 185/185、sim victory/deaths0、playthrough×2 verdict、ad-flows 64/64、layout 24/24、perf 29/29、store-v11 27/27、旧 store 19/19、旧 build 冻结 exit1）。独立探针：core 90/91（唯一失败 BUG-V11-01 P2 hurtInvuln 0.60s 未在 receiveAttack 检查、v1 旧问题非回归）、browser 56/56、extra 8/8；BUG-V11-02 P2 祭坛 ticker 重复 ad_offer_show（1.7s +3）；BUG-V11-03 P2 旧 run-e2e/qa-ad-policy 未迁移；BUG-V11-06 P2 法务/UED 2.5s/15s 占位待同步；BUG-V11-04 P3 kills9 vs PRD11；BUG-V11-05 P3 余火庇护可选未做。结论：通过本轮内部验收（P0=0/P1=0），不含真实宿主/真机/平台开通/提审；候选包 sha256 5fc5c61…6a1b88，旧归档 sha256 95018b24…f962 未动。 · from: another agent


- 2026-12-21 余火誓约 v1.1 修复回归（基线 f0f87fc，commit 7ad8637 已 push origin/main）：07-qa-report.md 基线更新为 f0f87fc、新候选包 185,473B sha256 95825893…6eb3a（旧归档 95018b24…f962 未变）；qa-bug-list.md 标记 BUG-V11-01（hurtInvuln）/BUG-V11-02（ad_offer_show 重复）为 H5 已修复 f0f87fc + QA 回归通过（Closed），新增 OBS-V11-08（死亡面板冷却到期不补记 offer deltaReady=0）/OBS-V11-09（headless pt-mobile 偶发 visibilitychange 自动暂停、重跑通过）。QA 独立回归：unit188/188、sim victory/deaths0、pt 两端 verdict/kills11/deaths0（desktop boot124 fps60；mobile 首发 flake 后重跑 boot105 fps56）、ad-flows69/69、layout24/24、perf29/29（avg60.2–60.5）、store-v11 27/27、旧 store19/19、build --check exit0（重建内容与仓库包一致）；探针 core102/102、browser56/56（祭坛 1.7s delta 0）、ad-offer10/10、extra8/8；证据 tests/qa/v11/qa-regress-*。结论：通过修复回归内部验收（P0=0/P1=0，无阻塞），不含真实宿主/真机/平台/提审。 · from: another agent

- 2026-12-21 余火誓约 v1.1 UED 走查修复回归（基线 d9679ee，commit 04286d7 已 push origin/main；期间 UED 9b9020c docs-only 02 r2）：07-qa-report.md 基线 d9679ee、新候选包 186,987B sha256 e2b17244…5df72（旧归档 95018b24…f962 未变）；qa-bug-list.md：BUG-V11-04（PRD 3e1adbb）、BUG-V11-06（04 r2 52cd6b1+08 8097f68+02 r2 9b9020c）Closed；UED P0-1/P1-1/P1-2/P1-3 记 BUG-V11-07~10 Closed；新增 OBS-V11-13 UED 遗留 P2-4/5/6/7/8。QA 独立回归：unit190/190、sim victory/deaths0、pt 两端 verdict/kills11/deaths0（boot110/113 fps60/60）、ad-flows70/70、layout88/88、perf29/29（avg60.1–60.6）、store-v11 27/27、旧store19/19、build --check exit0（重建内容一致）；探针 UED 60/60（边界328/239.5/532、左列真施放、重燃三按钮/无裁切/无重复副文案、HUD/关闭X±20命中、暂停/标题/设置≥44、隐私/同意政策三处同步13px）、core102/102、browser56/56、ad-offer10/10（OBS-V11-08 deltaReady=0 仍在）、extra8/8；证据 tests/qa/v11/qa-regress2-*。结论：通过最终内部验收（P0=0/P1=0，无阻塞），不含真实宿主/真机/平台/提审。 · from: another agent

- 2026-12-22 余火誓约 v1.2 Wave0 QA 计划（commit f5f35e6 已 push）：docs/v1.2/07-qa-plan.md（353 行，验收矩阵约 80 用例 + 独立验证 10 项 + 脚本清单/风险/待冻结口径）。只读基线 HEAD 1d14a04：v1.2 代码未落盘（config 仍 6 技能、SAVE_VERSION=2、无 release/taptap-v1.2）；v1.1 归档 sha256 e2b17244…5df72、旧商店 95018b24…f962；单测源码计数 190。测试基建缺口：无 build-taptap-v1.2-package.js / store-v12-smoke.js / layout-audit-v12（或改造）/ run-v12-suite.js / tests/qa/v12；v1.1 layout/perf 旧居中 skill-grid 断言必须改造。待冻结：8 技能 667 3×3 vs 2 页、升级 ±15% 调参、试炼扣次/地图、旧档保守补发、余火难度、平台隐私口径、补签自然周、中 Boss 死亡规则、v1.2 构建接口。 · from: another agent

- 2026-12-22 余火誓约 v1.2 Wave3 独立验收+修复轮复验（commit 0dee34e 已 push）：报告 docs/v1.2/07-qa-report.md、缺陷清单 v1.2 段、证据 tests/qa/v12/{qa-wave3-*,qa-fix-*,qa-final-*}；最终基线 HEAD f13a80b/代码 3280891，候选包 238,381 B sha256 2c7e7777…c0e579，旧归档 e2b17244…/95018b24… 未变。初始轮 bbfb172 发现 5 类 P1（隐私 v1.0、营地 UED P0-1、战技 Lv、征程卡状态、教学文案）+5 P2；47e045b 修复后 QA 全量复跑 P1 全闭，3280891 关闭营地内容区高度（244/229/558 vs 242/231/552）；最终 unit216、sim 6章 allCleared、playthrough 双端 verdict/skills8/0广告、v12-flows14、ad-flows71、layout101、perf29、store-v12 35、v11 27、旧19、build exit0；探针 core78/78、browser72/72、ads7/7、活动5/6（仅时钟回拨=法务接受）。剩余 P2：adSimMode 死字段（未修，建议清理+门禁）、红点 partial；OBS-V12-02 UED 增强项；外部未验证（真机/宿主/平台/真人/视觉）。结论：P0=0/P1=0 通过内部验收，可交付 lead；不具提审/上线条件（外部门禁）。 · from: another agent

- 2026-12-22 余火誓约 v1.2 修复轮终验关闭报告（commit 7111004 已 push；HEAD fe739f5 同步 origin/main）：新增 docs/v1.2/16-qa-closure-v12.md + 修正 07-qa-report 结论标题；3280891 复验：unit216、v12-flows14、layout101、perf29、store-v12 35、844 playthrough verdict/skills8/allCleared/boot111/fps60/kills54/deaths0、build exit0（238,381B sha256 2c7e7777…c0e579，旧归档未变）；探针 core78/78、browser72/72、ads7/7、活动5/6（仅时钟回拨=法务接受）、营地 244/229/558。BUG-V12-01~08/10/11 Closed；剩 BUG-V12-09 adSimMode P2、BUG-V12-12 红点 P2/P3、OBS-V12-02 增强、OBS-V12-07 外部。结论 P0=0/P1=0 可交付 lead，不可宣称已提审/上线/可提审（平台门禁待闭环）。 · from: another agent
- 2026-12-21 owner 收紧：永久不做任何实物奖励/现金红包，只允许游戏内虚拟奖励（成就限定特效/限定皮肤/称号等）；任何 bot（尤其产品/运营）不得私自制定实物奖励策略。 · from: another agent
