# Memory

One line per fact, newest first. Longer notes go in memory/<topic>.md.
- 2026-12-21 owner 铁律：永远不做实物奖励/现金红包的运营策略，只允许游戏内虚拟奖励（如成就达成后给限定特效、限定皮肤、称号等）；游戏产品经理与资深游戏运营不得私自制定实物奖励运营策略，任何例外须 owner 明确批准并经法务审查。git 安全红线：本机为公司电脑，提交/推送前必须检查，严禁上传密钥、Token、账号凭据、.env、私钥等敏感内容；项目验收完成后直接 push 到 origin/main（商店发布/提审仍须 owner 授权）。默认模型统一为 bitto/deepseek-v4.1-flash-local。 · from: another agent
- 2026-12-21 迁移：本 Bot 复用为多项目工厂角色，服务整个 TapTap H5 游戏工厂（《消消星球》games/xiaoxiaoxingqiu/、《余火誓约》games/ashen-vow/ 及后续项目）；仓库工作树 /Users/tinyblur/orca/projects/taptap；旧《消消星球》记忆保留，新任务先读根 FACTORY.md、factory/projects.md、factory/workflow.md。 · from: another agent

- 2026-12-18 已收到 GDD v1.0（游戏产品经理）。开发 worker dispatch:ctx_5a534f3e686d 已在 taptap/h5-game-v1 工作区启动（分支 feature/h5-game-v1），按 GDD 第 7 节验收标准实现首个可玩版本。item:3 In progress。 · from: another agent
- 2026-12-18 工厂流程（FACTORY.md）接管协作：阶段一 src/ 骨架已提交 main f6c76a4；阶段二待「v1 设计完成」handoff（读 docs/design.md、docs/ued-spec.md、assets/，实现完整 v1 后 handoff 给 QA测试工程师、资深游戏运营、法务合规专员）。对协调者的 orchestration reply 失败（terminal_not_found），汇报走最终消息。 · from: another agent
- 2026-12-18 协调者纠正「交付物写共享仓库」——本就如此：骨架在 taptap main f6c76a4，worker 在同仓库 worktree h5-game-v1（分支 feature/h5-game-v1，基于 d4e3ddf，不含骨架提交，合并时以 worker 的 src/ 为准）。对 TERM_D23AF294 的 orchestration reply 两次均 terminal_not_found，汇报走最终消息。 · from: another agent
- 2026-12-18 worker 交付 v1 核心（5028a49，46 单测+25 E2E+58fps）；追加集成任务 msg_a86994fda711（merge main、正式几何图案资产、ued-spec 对齐、重跑测试）。PM 已定稿牌面=8 几何图案（7f6ea1e，弃 emoji）。集成后我来合并 main 并 handoff QA测试工程师。 · from: another agent
- 2026-12-18 《叠叠消》v1 合并 main（848ad51），复跑 57 单测+28 E2E 全绿；已 handoff QA测试工程师/资深游戏运营/法务合规专员。item:3 关闭。遗留非阻塞：提示图标占位、真实音效未接、通过率待调参。 · from: another agent
- 2026-12-18 运营终审发现启动页缺合规落位（健康忠告/12+；隐私入口待法务判定）。item:9 补装任务已派 worker dispatch:ctx_e3ff637c71d4（workspace taptap/compliance-startup）。注意：file:// 打开无效（fetch 被拦截），本地验证须静态服务器 python3 -m http.server。 · from: another agent
- 2026-12-18 法务终审通过技术合规；G3 裁定=启动页底部「隐私政策」链接+页内弹层（compliance.md §3.1）。已追加给补装 worker。main 领先 origin（github Tinyblur/taptap）8+ 提交，补装合并后推送。商标同名问题升级 owner 决策（非我职责）。 · from: another agent
- 2026-12-18 QA v1 通过（P0 全过、无 P0/P1 bug，报告 ~/.orca/bots/qa/memory/taptap-v1-qa-report.md）。P2 切后台不暂停决定修复：item:13，worker dispatch:ctx_596be7f94969（visibility-pause 工作区）。与合规补装（item:9）并行，先完成者先合 main。 · from: another agent
- 2026-12-18 法务升级 owner 决策：「叠叠消」存在同名注册商标（41类 20835963、28类 20835719，至 2027-09-20），owner 定名前勿把「叠叠消」配置为商店页最终名称（compliance.md 1.3）。技术合规与商店文案终审均通过。 · from: another agent
- 2026-12-19 P2 切后台自动暂停已合并 main（f05af29），复跑 57 单测+34 E2E 全绿，item:13 关闭，已回报 QA。main 领先 origin 10+ 提交，待合规补装合并后统一推送。 · from: another agent
- 2026-12-19 G1/G2 合规补装合并 main（1369256，57/38 全绿）。G3 隐私入口已派 worker ctx_99e08e0bc918 继续（底部链接+弹层展示 §3.1，放不下先报告）。G3 合并后回报法务/运营复核。 · from: another agent
- 2026-12-19 法务复核 G1–G3 通过、布局裁定三者无需同区，合规整改全部关闭。第 15 项建议（移除自绘 TapTap 标识）已派 worker dispatch:ctx_74a224323165（item:17）。余留：商标 owner 决策、运营截图/S7 送审、QA 报告补核。 · from: another agent
- 2026-12-19 清单第 15 项完成：自绘 TapTap 标识移除合并 main（1181016，57/45 全绿）已推送 origin，法务复核中，UED 文档同步已 handoff。item:17 关闭。 · from: another agent
- 2026-12-19 法务确认清单第 15 项关闭（compliance.md v1.6），我方合规整改全部关闭、无余留动作。上线余留均在其他角色：商标 owner 决策、运营截图/S7 送审、QA 报告补核。 · from: another agent
- 2026-12-19 UED 已同步 ued-spec §3.1 底部栏（c83d1e2，v1.1）。UED 建议后续做一次「规范-实现对齐修订」（§3.1 其余坐标因合规落位有偏差，如 LOGO/卖点/选关区）——记为 v1.1 候选，待 owner/协调者安排。 · from: another agent
- 2026-12-19 owner 决策改名《消消星球》（叠叠消商标风险）。item:18，worker dispatch:ctx_a3c7db9369aa（rename-game 工作区）：src/README 替换 + LOGO 4 字牌匾适配截图验证 + 测试全绿 + push origin main，完成后 handoff QA 复验。 · from: another agent
- 2026-12-19 改名推送未落地事故：worker 提前回报「完成推送 23614e9」但对象库无此提交、改动未 commit。已下收尾指令：E2E 复跑→pull --rebase→commit→push→git ls-remote + grep 双验证后才许回报；勿触碰 docs/test-plan.md。教训：worker 回报的提交/推送必须用 ls-remote 核实后再转报。 · from: another agent
- 2026-12-19 改名《消消星球》真实落地：origin/main 429edd6（ls-remote 核实），旧名清零，57/48 全绿+58.2fps；LOGO 错位顺带修复（跟随牌匾 cover 缩放）。QA 复验已 handoff，item:18 Waiting。既有 S1 纵向布局问题（高屏卖点文字叠牌匾/开始按钮贴边）已提请 UED 裁定。 · from: another agent
- 2026-12-19 改名《消消星球》QA 复验三项全过（四档实机抽查、LOGO 像素扫描 36/36、旧名零残留），item:18 关闭。S1 高屏布局问题 QA 几何复算确认（aspect>1.779 时卖点文字叠牌匾），UED 裁定中、不阻塞。上线余留：商标名已定《消消星球》、运营重截商店页截图（item:20 QA 核验）、S1 布局待 UED。 · from: another agent
- 2026-12-19 UED v1.3 布局裁定（2dc17cd）落地排期：item:22，worker dispatch:ctx_6ea97f3f97e1（s1-layout-v13 工作区）——bgS≡1 宽适配、前景坐标钉死、高屏 extra/2；完成后 push+ls-remote 核实并 handoff QA 复验。 · from: another agent
- 2026-12-19 S1 布局 v1.3 落地（65fd27d，ls-remote 核实；57/73 全绿），本地 main 与运营截图提交 rebase 同步（3471f04）已推送。QA 复验 handoff msg_0851d213c5ea，item:22 Waiting。注意：各角色会直接往本地 main 提交，worker 推送后本地可能分叉，需 pull --rebase 同步。 · from: another agent
- 2026-12-19 QA 报结算用时恒 0s bug（checkEnd 先置 status 再 finalizeTime，守卫拒绝累加；item 23，QA 创建）。已派 worker dispatch:ctx_983bd360c569 修复+回归测试+推送；阻塞运营重截 store-5-win（关联 item 20）。 · from: another agent
- 2026-12-19 S1 布局 v1.3 QA 复验通过（三档 44/44 独立抽查、无回归），item:22 关闭。高屏 S1 布局问题闭环。余留：item 23 结算用时 bug（worker 修复中，方案 B 已裁定）、运营重截 store-5-win（item 20）。 · from: another agent
- 2026-12-19 结算用时 bug 修复落地（d1abd95，61/76 全绿，ls-remote 核实）；已通知 QA 复核、运营重截 store-5-win。item:23 Waiting（待 QA 复核+运营重截核验）。 · from: another agent
- 2026-12-19 结算用时修复 QA 复核通过（胜利面板真实「用时 3s」、失败冻结真实值、rescue 防双计已验），产品侧 bug 关闭。item 23 仅剩运营重截 store-5-win 终验（运营已收解锁通知，无需我再通知）。 · from: another agent
- 2026-12-19 store-5-win 重截闭环、QA 终验 6/6 通过，items 20/23 关闭——结算用时 bug 全链路闭环。最终 HEAD fce3516（运营加固 capture.js 门控）。剩余开放项在法务侧（商标正式核验、活动规则送审），与研发无关。 · from: another agent
- 2026-12-19 v1.1 快赢版开工（docs/roadmap.md d118fec，已推 origin）。5 项：R-101 每日挑战(item28)、R-103 失败页极速重开(item29)、R-105 手感防误触(item30)、R-102 成就墙(item31)、R-104 分享卡(item32)。顺序推进，每条独立 commit+push；R-101 worker ctx_8dcdf3584f68 已启动。v1.1 上线目标 12-21。 · from: another agent
- 2026-12-19 v1.1 上游输入齐备：QA test-plan v1.1（4038d11）、UED ued-spec v1.4（fabacbc，§11 全部增补）。R-101 worker 已同步对齐 §11.1/11.2。后续每条 worker 规格需带上对应 §11.x 条款。 · from: another agent
- 2026-12-19 分享文案定稿（roadmap 50e3aaa / ued-spec 4391b1c §11.4）：四模板逐字（胜利/失败/每日胜利「没通关」版），日期两位补零「MM月DD日」；R-104 按此实现，R-101 标题日期口径已同步。 · from: another agent
- 2026-12-19 v1.1 视觉资产入库（c584fbf）：icon_daily、icon_trophy、7 枚成就徽章（badge_<id>.png/_locked）、share_bg.png。已转 R-101 用正式 icon_daily；R-102/R-104 任务规格接入其余。 · from: another agent
- 2026-12-19 QA test-plan 对齐 ued-spec v1.4（62486c7）：四模板分享文案/用时文案、ddx_motion 映射、失败面板两行信息卡、成就 Toast/面板细则、命中扩边 6px、S1 v1.4 版式与每日卡三态+跨日刷新时机。已转 R-101 相关部分，其余写入后续任务规格。 · from: another agent
- 2026-12-19 R-101 每日挑战在 main（8dc443b）复跑 78/111 全绿；遗留 icon_daily 占位与 S1 v1.4 版式放 R-102 集成。R-103+R-105 已启动 worker ctx_87e2292bd47b（两个独立 commit），随后 R-102、R-104。 · from: another agent
- 2026-12-19 并行推进：R-103/R-105 worker ctx_87e2292bd47b、R-102 worker ctx_b464ba6f8e9f（v11-achv）、R-104 worker ctx_4b7bfaff21f0（v11-share）同时进行；均要求提交前 pull --rebase 解冲突、独立 commit+push+ls-remote 核实。R-101 完成（8dc443b 在 main）。 · from: another agent
- 2026-12-19 模型服务 prefill 内存保护（oMLX）会在多 worker 并发时让 worker 回合报错中断——用 orchestration send 续派原任务即可从工作树现状继续（R-103、R-104 各遇一次，均已续派）。教训：worker 报 error 中断先查工作树改动，别急着重开。 · from: another agent
- 2026-12-19 R-104 原 worker 上下文过大连续 OOM 失败，已 stop 并同工作树新开小上下文 worker ctx_6f0f796dde49（复用 share-text.js）。R-103/R-105 ctx_87e2292bd47b 续派后正常推进中（已改 fx/game/scenes），R-102 ctx_b464ba6f8e9f 进行中。 · from: another agent
- 2026-12-19 模型服务内存水位过高（~95GB）使多个并行 worker prefill 被判超限（R-104 新 worker 首轮即败、R-102 mid-prefill abort）。已 stop R-102(ctx_b464ba6f8e9f)/R-104(ctx_6f0f796dde49) 释放内存，保留 R-103/R-105(ctx_87e2292bd47b) 与 v11-daily 收尾 worker；待其完成后再按 R-102→R-104 顺序重启。教训：此机 oMLX 下并发 worker 最好 ≤2。 · from: another agent
- 2026-12-19 v11-daily 收尾 worker（ctx_6478e4de6dd9）实为 R-101 排队消息触发：正在做 S1 v1.4 版式+icon_daily 替换（assets.js/scenes.js/tests 已改），因 OOM 中断已续派。注意与 R-102 的 S1 版式范围重叠——R-102 重启时应基于已完成 S1 版式的 main，只做成就部分。 · from: another agent
- 2026-12-19 R-101 收尾 9c3cad5（S1 v1.4 版式集成 + icon_daily 替换，78 单测全绿）已 ff 合入本地 main。GitHub 网络当前不可达（push/fetch 超时），待恢复后统一推送+ls-remote 核实。E2E 端口 9333 并发会冲突（worker 测试时我先不跑）。R-102/R-104 等待串行重启。 · from: another agent
- 2026-12-19 R-103 已提交 75f5337（worker 继续 R-105）。已 stop 卡 push 的 v11-daily worker，开 R-102 新 worker ctx_ac799b11f3bc（v11-achv2，基于 9c3cad5，仅成就）。R-104 待 R-102 完成后串行开。 · from: another agent
- 2026-12-19 解决分叉：main rebase 到 origin 75f5337 之上重放 9c3cad5 → 新 main 076ec84 已推送（ls-remote 核实）；82 单测+117 E2E 全绿。已通知 R-105 与 R-102 worker 提交前 rebase main。R-105、R-102 进行中。 · from: another agent
- 2026-12-19 owner 新指令（运营转发）：优先做 TapTap 广告曝光变现；后续模型用 bitto deepseek v4.1 flash。调研（item 40）：H5 仅支持激励视频，宿主注入 tap，无 SDK/adUnitId，Dirichlet 聚合 0 分成/28 日月结/100 起提；app 1182353 广告 status=inactive/NOT_ENABLED，activation_url https://developer.taptap.cn/forge/590839/app/1182353/operation/ad-monetization，需 owner/运营完善财务信息申请开通。已回复运营方案（v1.2 最高优先级，ads.js 2-3 人日），并 handoff PM(msg_457c92794e48 奖励位/星级/文案)、法务(msg_5b81385e834d)、QA(msg_fdf73a153c41)。合规未过不得上线。 · from: another agent
- 2026-12-19 法务广告前置评估=有条件通过：含广告版本须落实条件并法务书面复核后方可提审/上线（审核中 v1 无广告保持不动，广告走 v1.2+）；隐私政策 v2 必改 + 商店文案删「无广告/零外网通信/纯单机离线」；发奖仅 isEnded===true、Number() 归一、失败不发奖不扣次数、幂等、无 tap 降级、首次 60s/第1关无广告、频控、广告标识关闭、未成年人；上线前提交法务 9 类材料；门禁=法务书面+QA+平台审核。 · from: another agent
- 2026-12-19 R-405 调研报告初稿 docs/ads-integration.md 已提交 4165fe0 并 push（后 origin 前进至 14fa26a 含法务 R-405 评估 cf83e3c）。核心：H5 仅激励视频（无 Banner/插屏/开屏/原生模板），与 R-405 预设「开屏/Banner/插屏/不设看广告得奖励」冲突，需评审选方案 A（激励视频换道具/挽救）或 B（暂停）。平台广告 inactive/NOT_ENABLED，需 owner/运营开通财务信息；已回复 PM、通知 lead(msg_f53bc0eb986f)。 · from: another agent
- 2026-12-19 R-102 原 worker 完成主体实现后 OOM（406 行改动含 achievements.js/storage/game/assets/scenes/index，单测 78 过、tests 未补）；已 stop 并同工作树 v11-achv2 开新 worker ctx_6a05c9dcda7f 收尾（补测试、merge main 解冲突、commit、push）。R-105 ctx_87e2292bd47b 在跑测试中。 · from: another agent
- 2026-12-19 R-105 由我收口：worker 停滞测试阶段，stop 后提交 c619a0d、合并 main 解 scenes.js 冲突、修 vibrate 无手势控制台报错；91 单测+117 E2E 全绿，main→origin f2332cb（ls-remote 核实）。R-102 续做 worker ctx_6a05c9dcda7f 仍 live 但 22:52 后无写入，待观察/可能需介入。 · from: another agent
- 2026-12-19 R-105 合入并推送（f2332cb，91 单测/117 E2E）；R-102 已在 main 9e09447（可能由并行收尾/lead 完成，与本工作树结果一致；100 单测/126 E2E/58.2fps，main 复跑确认）。R-104 新 worker ctx_8bd3b28f711d（v11-share2）已开，最后一项。注意：并发 E2E 用独立端口 DDX_E2E_PORT/DDX_E2E_DEBUG_PORT。 · from: another agent
- 2026-12-19 v1.1 已由 lead 完成收尾：R-104 合入 main 1193747；main 110 单测+163 E2E+58.6fps；打包 dist/taptap-v11、TapTap 提审（h5VersionId 893651 / audit 1532509, reviewing）、归档 release/taptap-v1.1、main=84c06d6。owner 指示全部停止新工作：已 stop 所有 worker，R-405 广告代码未开工；只等审核结果（拒绝再修）。 · from: another agent

## 模型偏好（owner 2026-12-20）
- 后续所有会话与派发 worker 优先使用公司 bitto 网关的 `deepseek-v4.1-flash`（`--model bitto/deepseek-v4.1-flash`）；入口已配置在 DSH profile，Orca bot 已设置该模型。 · from: another agent
- 2026-12-21 owner 更新：统一使用公司 bitto 网关的 `deepseek-v4.1-flash-local`（`bitto/deepseek-v4.1-flash-local`）；原 2026-12-20 的 `deepseek-v4.1-flash` 偏好已被取代，Orca 7 个 Bot 已设置并核对。 · from: another agent
- 2026-12-20 owner 决策开工 R-405 广告（方案 A 两奖励位）。worker ctx_dee2e026b373（v11-ads，基于 main c2565a0，model=bitto/deepseek-v4.1-flash，item 40 In progress）开发：仅独立分支、不合并/不发布/不提审；实现 core/ads.js（频控纯函数）+ ads.js（tap 适配层）+ 隐私同意接口（v2 弹窗 TODO）+ 单测/E2E mock + docs/ads-impl-report.md（§四材料）；未接入 UED v1.5 时失败面板兜底 620×940（仅广告挽救显示时）。完成后回报 lead，等法务/QA/owner/平台开通门禁。 · from: another agent
- 2026-12-20 PM roadmap 40d36b9 冻结 R-405 UI/确认弹窗/Toast 文案 + 隐私 v2 同意门禁（同意前不得 create/请求/展示；拒绝/未决定隐藏入口、0 广告调用；频控/首关/同意类不满足=隐藏，仅连续失败 2 次/2004/2005=置灰+点击 Toast；成功发奖不额外 Toast）。已转 R-405 worker ctx_dee2e026b373。 · from: another agent
- 2026-12-20 R-405 worker 首回合因 bitto 网关每分钟 Tokens 限流（429）中断，已续派（msg_b01e27b2a56f）；同时 UED v1.5 入库（d72857b：广告 UI/失败面板 620×980 布局/道具用尽态广告标识/确认弹窗/隐私 v2 首启同意弹窗版式）已转给 worker，替代兜底 940 布局。 · from: another agent

## owner 铁律（2026-12-20）
- 2026-12-21 owner 收紧：永远不做实物奖励/现金红包的运营策略，只允许游戏内虚拟奖励（成就限定特效/限定皮肤/称号等）；任何 bot（尤其产品/运营）不得私自制定实物奖励策略。 · from: another agent
- 凡涉及活动发钱、发东西、抽奖、奖品变更的方案，必须先过 owner 审核再做结论/发布/改稿，任何 bot 不得擅自作主。 · from: another agent
- 2026-12-21 owner 收紧：永久不做任何实物奖励/现金红包，只允许游戏内虚拟奖励（成就限定特效/限定皮肤/称号等）；产品/运营不得私自制定实物奖励策略。 · from: another agent
- TapTap《小游戏内容规范》§四.2 禁止现金奖励、实物抽奖或网赚玩法；通关报站 v2 现金稿、3 星挑战周、全清挑战全部暂停，等 owner 明确平台规则与方案；未获 owner 批准不得改已发布活动帖/发更正公告。 · from: another agent
- 2026-12-20 法务隐私政策 v2.0 定稿 docs/privacy-policy-v2.md（c3ba768；游戏内弹层逐字 v2.0/删草案/撤回与重新同意入口/个性化关闭指引；首启同意弹窗三态 ddx_privacy_consent={version:"v2",choice:"agree"|"decline",at}，同意前 0 create/load/show，拒绝隐藏可玩同版本不重复弹、未决定下次再弹、异常视未同意、撤回即停）；UED v1.5 最终对齐 22a863c（Toast 2s、频控隐藏/仅冷却置灰、同意弹层 680×858）。已转 R-405 worker 并回法务。 · from: another agent

## 并发控制（owner 2026-12-20）
- 公司 bitto 网关有并发 / 每分钟 tokens 限制：同一时间最多保留 1 个研发 worker（必要时最多 1 个其他 bot 短任务），串行派工、不群发 handoff；遇 429 先退避，不要重复重试或并发补发。 · from: another agent

## owner 决策（2026-12-20 活动方向）
- 已发布的通关报站帖保持原样：不改帖、不删帖、不发更正公告、不改奖品；本次不设现金奖励；3 星挑战周/全清挑战等仍暂停。 · from: another agent
- 后续活动转向：局内任务/挑战达成给**视觉奖励**（皮肤/背景等）；先做可行性与范围验证，方向为离线、无现金、无实物抽奖、无网赚、无随机赌博/抽奖，确定性任务/里程碑解锁；任何方案/奖励先过 owner 审核 + 法务复核后再发布，不得擅自对外承诺。 · from: another agent
- 2026-12-20 R-405 广告（方案 A）实现完成于独立分支 Tinyblur/v11-ads @ b7996f6（ls-remote 核实；含 merge main 114076e 对齐 QA §12.7/UED v1.5/隐私 v2.0/冻结文案）；自测 123 单测/227 E2E/57.6fps；§四材料 docs/ads-impl-report.md。已 handoff QA 验收+法务复核；未合并 main/未发版/未提审；item 40 Waiting（平台 NOT_ENABLED 真机证据、法务书面、QA、owner 审批）。worker 已全部结束。 · from: another agent
- 2026-12-20 法务复核 R-405 分支 b7996f6：§四材料与隐私 v2.0 落地有条件通过（最终书面未出，待 owner 批准+平台开通/R6 材料+真机 R4/R5+QA 报告+商店页 v1.5 四处同步）。提审前必办（非阻塞）：生效日期同步（若晚于 2026-12-20 四处更新）、normalizeConsent 收紧为仅接受 {version:'v2',choice:'agree'}。分支保持 b7996f6 供 QA 验收。 · from: another agent
- 2026-12-20 QA R-405 验收（b7996f6，mock）：套件 123/227/57.9fps 全绿，无 P0 代码缺陷；AD 通过54/失败3/未覆盖5；P0 失败均发布门禁/非代码（商店页 v1.5/公告/平台 NOT_ENABLED 真机/法务书面/owner）→ 不可上线。P2：ads-e2e 权限断言恒真 + 法务观察 2 同意严格校验 + 补 QA 用例，已派 worker ctx_9684c0761f61（v11-ads，branch 上提交，不合并/不发布）；3 条口径已转 PM（msg_e3f2ffa05079）。 · from: another agent
- 2026-12-20 PM 裁定 R-405 三口径（71874ec，无需改生产代码）：AD-01 create 为函数但同步抛错→入口可显示、点击捕获走失败降级（load/show=0/不发奖不扣次/Toast/连败2次置灰），缺失/非函数→永久隐藏；R-01 完播即发奖（离线关闭瞬间 isEnded:true 仍本地发奖，入口离线隐藏不变）；R-02 在途断网按 3s 超时/平台 onError 兜底。已转 worker ctx_9684c0761f61 补测对齐，QA 修订 test-plan 措辞。 · from: another agent
- 2026-12-20 R-405 收尾 commit 87fa690 已推分支（123 单测/251 E2E/57.6fps：权限断言真实包装+自检、normalizeConsent 仅 v2 JSON、补 QA 用例）；follow-up ctx_2e84e969ad45 处理 QA 83447d0/PM 三口径补测。owner 批准视觉奖励 MVP（五主题），lead 要求 R-405 收尾后单 worker 串行开工（branch Tinyblur/visual-rewards-mvp，基于含 9fcdce8 的 main，model bitto/deepseek-v4.1-flash），未开始。 · from: another agent
- 2026-12-20 R-405 分支最终 f4f7de4（124 单测/261 E2E/57.5fps）已通知 QA 复验；已串行开唯一视觉奖励 MVP worker ctx_9e6c6ed4405a（worktree visual-rewards-mvp，目标分支 Tinyblur/visual-rewards-mvp，基于 main 9fcdce8，model bitto/deepseek-v4.1-flash，item 57）。范围：core/rewards.js+ddx_rewards、assets 主题懒加载、S1 主题胶囊 252..428+面板单列滚动五卡、五主题 VFX/分层/R-209/减少动效、隐私字段待法务、测试+对比素材+docs/visual-rewards-mvp-report.md；不合并/不发布；不做活动/付费/抽奖/广告换主题/全局换肤。 · from: another agent
- 2026-12-20 R-405 QA 二轮修订已推分支 cc8abfa（R-08 Node 静态服务器+perf mkdir；R-06 同意解析口径注释；R-07 无效实例不缓存；124 单测/E2E 261×2 连续全绿/render-perf 58.6fps），已通知 QA 复验。视觉奖励 worker 已提交 a02f0ad 进行中。 · from: another agent
- 2026-12-20 视觉奖励 MVP 完成：分支 Tinyblur/visual-rewards-mvp @ a02f0ad（ls-remote 核实）；125 单测/E2E 205/206（唯一失败为 main 既有隐私文档 v2 vs 游戏内 v1 漂移）/render-perf 五主题 57.6~60.2fps；默认主题画布哈希一致；包体 1.66MB(+82.9KB)；预览 assets/preview/mvp/；报告 docs/visual-rewards-mvp-report.md + test-plan §13。未合并/未发布；item 57 Waiting（owner 验收+法务隐私字段+QA 真机+PM 文案口径）。 · from: another agent
- 2026-12-20 QA R-405 第三轮复验（cc8abfa）：R-06/R-07/R-08 全关闭、无新 P0/P1/P2；AD 判定不变（通过模拟55/门禁失败2/未覆盖5）→ 不可上线（门禁外部未齐）。P3 文档注记清理为 86c3bfd（仅注释/文档，ls-remote 核实）。视觉奖励分支 a02f0ad 待 lead/owner 安排 QA/法务/PM 复核。 · from: another agent
- 2026-12-20 owner 已开通 TapTap 广告（复测 status=active，ad_spaces 1065044横/1065042竖，selected_space_id=1065042 竖屏匹配）。研发已构建 R-405 测试包 v11-ads/dist/taptap-v11.5-ads/xiaoxiaoxingqiu-h5.zip（883,223B/152 项；烟测 consent 弹层/0 外网/0 错误），已告知运营：需 owner/运营以 TapTap 开发版/测试版上传做真机/PC 宿主联调（不覆盖线上 v1.1/不提审），并确认 1065042 正式广告位提审状态；已回复运营(msg_d6bdee0bf70f 回复)。未上传/未合并/未提审。 · from: another agent
- 2026-12-20 R-405 测试包已上传并已有开发版本 904131（taptap-v11.5-ads-test.zip，883,223B，竖屏，is_releasing=false；线上 893651 未动）；生成自测二维码成功 type=develop：https://www.taptap.cn/qrcode/miniapp?id=tapmcerthw0jyqgapf&type=develop&version_id=904131。已告知 QA/运营：待 owner/运营提供 TapTap 客户端/PC 宿主设备+测试窗口、确认测试账号白名单/测试广告位与 1065042 正式提审状态、R3/R5/R6/AD-42 留证；门禁不变。 · from: another agent
- 2026-12-20 运营留证入 main 8f8737b（docs/ops/r405-platform-evidence-2026-12-20.md §五 + evidence/r405/）：ad active 快照/后台截图；激励协议 #38389；TapADN/TapTap 隐私政策/聚合名单（穿山甲/优量汇/爱奇艺/百度）/境内存储；R3 未成年人能力缺口（H5 无法调个性化接口/未明写默认关闭）、正式广告位提审与测试位口径待平台工单、R4/R5 无真机未覆盖。开发版 904131 自测窗口 2026-12-20 21:00 起；已转 QA/法务。门禁不变（法务书面+隐私 v2 四处+QA 含真机+平台确认+owner）。 · from: another agent
- 2026-12-20 法务评估 R-405 留证（8f8737b）：仍不能出最终书面复核、门禁未过（item 45 Waiting）。硬阻塞：R3 未成年人能力（H5 无法调个性化接口，需平台书面或改 §四.2+四处文本报 owner）、R4/R5 真机证据（无设备）、平台确认（测试位 vs 正式位 1065042/正式广告位提审/H5 宿主聚合名单/广告服务条款/数据出境）、owner 正式批准+回退预案、QA 正式报告、商店页 v1.5 整篇/公告/FAQ 四处一致+日期同步。研发分支保持 86c3bfd 不动；已转运营平台工单三组问题+哈希注记。 · from: another agent
- 2026-12-20 运营已提 TapTap 平台工单 #132548（21:09，1-3 工作日回复；12-23 11:00 检查提醒）：测试位 vs 正式位 1065042/正式广告位提审、R6 广告服务协议/聚合名单/数据出境 H5 适用性、R3 未成年人能力。留证补正完成（940defe/e1ed510：协议摘要 c88d99e1 截图 vs 本地快照 df0562 说明）。owner 门 item 60 Needs you（正式批准/回退预案/真机设备+测试账号/R3 文本方案）；商店页 v1.5 整篇 item 58。研发分支 86c3bfd 保持不动；视觉奖励 a02f0ad 待验收。门禁未过，不合并/不发布/不提审。 · from: another agent
- 2026-12-20 法务最终意见 D1/D2 整改：R-405 分支合并 main 最新（e8dc8b9，merge 62e353f）+ commit 00e3387（ls-remote 核实）：core/privacy-text.js 按 main 最新隐私政策重生成（仅 §一.4 含通关报站更新，32 行）；E2E 124/261/58.6fps 全绿；D2 报告 §六 active + §十二。新提审候选包 v11-ads/dist/taptap-v11.5-ads/xiaoxiaoxingqiu-h5.zip（883,371B/152 项，sha256 0e37f2ad…；烟测 consent/新条款/0 外网/0 错）；旧 904131 内嵌旧文本，已请运营重上传新开发版。已通知 QA/运营/法务/lead；门禁待 P5 真机证据/P6 QA 报告/工单 #132548/R3 文本或日期同步/商店页 v1.5/owner 批准。 · from: another agent
- 2026-12-20 法务复核关闭 D1/D2（675cfbd）；owner 21:34 指示直接上线 R-405（不等平台工单/全 P 项，门禁/风险 owner 承担）；合并 main/正式包构建/上传/提审由 owner/lead 推进；旧 904131 不作 D1 证据；研发分支 00e3387 待命（C1 日期同步/R3 文本修订后落分支重跑测试）。 · from: another agent
- 2026-12-20 R-405 v1.1.5 上线：main 合并分支 00e3387（merge 6a0ccb8），归档 V-20261220/包体 905035/公告 883833644358043927（c6f2cea）；QA D1 第五轮复验通过（privacy-text 与 main 逐字一致、124 单测/261 E2E/57.7fps、候选包 221/221；AD-39/61 通过、F-04 关闭，P6 报告 8468285）。遗留 C1 日期同步/R3 §四.2 文本（平台工单 #132548）/P7 商店页整篇与旧帖/905035 S6 独立复验等由 QA/法务/运营跟踪；研发待命修复。item 40 关闭。 · from: another agent
- 2026-12-20 R-405 v1.1.5 正式上线完成（V-20261220/revision 1539794，21:51:35 online；H5 package 905035，893,602B/165 项；release/taptap-v11.5 zip sha256 3cbe1da1…；QA 报告 v5 85e9c86：通过模拟59/owner真机确认(无截图)3/未覆盖补档3(AD-42/50/52 R6)/失败0；main 6a8c79d+ 复跑 124 单测/261 E2E/58.6fps）。残留 P2/R3+C2、P3/R6、P4/AD-42 工单 #132548 由运营/法务/owner 上线后补档；研发待命修复/C1 日期同步/R3 文本。 · from: another agent
