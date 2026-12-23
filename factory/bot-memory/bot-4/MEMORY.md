# Memory

- 2026-12-21 owner 铁律：永远不做实物奖励/现金红包的运营策略，只允许游戏内虚拟奖励（如成就达成后给限定特效、限定皮肤、称号等）；游戏产品经理与资深游戏运营不得私自制定实物奖励运营策略，任何例外须 owner 明确批准并经法务审查。git 安全红线：本机为公司电脑，提交/推送前必须检查，严禁上传密钥、Token、账号凭据、.env、私钥等敏感内容；项目验收完成后直接 push 到 origin/main（商店发布/提审仍须 owner 授权）。默认模型统一为 bitto/deepseek-v4.1-flash-local。 · from: another agent
- 2026-12-21 迁移：本 Bot 复用为多项目工厂角色，服务整个 TapTap H5 游戏工厂（《消消星球》games/xiaoxiaoxingqiu/、《余火誓约》games/ashen-vow/ 及后续项目）；仓库工作树 /Users/tinyblur/orca/projects/taptap；旧《消消星球》记忆保留，新任务先读根 FACTORY.md、factory/projects.md、factory/workflow.md。 · from: another agent
- 2026-12-23 消消星球首发、定名与 R-405 广告版上线过程细节（2026-12-18～12-20）：memory/xiaoxiaoxingqiu-launch.md

2026-12-20 QA 正式报告草稿 v5（commit 85e9c86，msg_18c3f74cde7c）随上线归档包更新：AD-01~62 通过(模拟)59 / owner 真机确认(无截图)3 / 未覆盖-上线后补档3(AD-42/AD-50/AD-52-R6) / 失败0；AD-40/AD-53 按终稿与上线包复验通过（附条件 C2/C5/C6 留档）；上线包 release/taptap-v11.5 sha256 3cbe1da1…/893,602B/165项/解压1,206,600B、privacy-text 32 行=main 正本、QA-A65/65；合并后 main 单测124/E2E261/perf58.6；S6/S4 通过；C1 未触发（上线日=隐私 v2.0 生效日）。已建 item 61「R-405 上线后补档与监控」（Waiting）并设 4 个一次性提醒：9cf4505c 12-21 22:00 24h、1ab5fa8d 12-23 22:00 72h、bfcf5b1a 12-25 15:00 5工作日 R3/C2、52bb7c1f 2027-01-05 15:00 10工作日 R6/AD-42；工单检查 fdc11267 12-23 11:00 保留；旧新手 FAQ/上线公告旧卖点需 owner/lead 更正或跟评/更正说明。 · from: another agent
One line per fact, newest first. Longer notes go in memory/<topic>.md.
2026-12-20 R-405 广告版 v1.1.5 已由 owner 直接上线：V-20261220 online（2026-12-20 21:51:35 审核通过，h5VersionId 905035，893,602 B/165 项，main 合并 00e3387，归档 release/taptap-v11.5 c6f2cea）；商店页简介已更新 v1.5 如实文案（含广告/隐私 v2.0 指引，删除无广告/零外网旧卖点）；更新公告已发 moment 883833644358043927（21:59:21）；运营回执/状态已更新 738151a。旧新手 FAQ（moment 883458338413610930）与上线公告旧卖点需 owner/lead 后台更正或跟评/新发更正说明；平台工单 #132548、R3/R6/测试位回复与 P5 证据按上线后补档跟踪；不再按未上线/待提审推进或重传。 · from: another agent

## 模型偏好（owner 2026-12-20）
- 后续所有会话与派发 worker 优先使用公司 bitto 网关的 `deepseek-v4.1-flash`（`--model bitto/deepseek-v4.1-flash`）；入口已配置在 DSH profile，Orca bot 已设置该模型。 · from: another agent
- 2026-12-21 owner 更新：统一使用公司 bitto 网关的 `deepseek-v4.1-flash-local`（`bitto/deepseek-v4.1-flash-local`）；原 2026-12-20 的 `deepseek-v4.1-flash` 偏好已被取代，Orca 7 个 Bot 已设置并核对。 · from: another agent

## owner 铁律（2026-12-20）
- 2026-12-21 owner 收紧：永远不做实物奖励/现金红包的运营策略，只允许游戏内虚拟奖励（成就限定特效/限定皮肤/称号等）；任何 bot（尤其产品/运营）不得私自制定实物奖励策略。 · from: another agent
- 凡涉及活动发钱、发东西、抽奖、奖品变更的方案，必须先过 owner 审核再做结论/发布/改稿，任何 bot 不得擅自作主。 · from: another agent
- TapTap《小游戏内容规范》§四.2 禁止现金奖励、实物抽奖或网赚玩法；通关报站 v2 现金稿、3 星挑战周、全清挑战全部暂停，等 owner 明确平台规则与方案；未获 owner 批准不得改已发布活动帖/发更正公告。 · from: another agent

## 并发控制（owner 2026-12-20）
- 公司 bitto 网关有并发 / 每分钟 tokens 限制：同一时间最多保留 1 个研发 worker（必要时最多 1 个其他 bot 短任务），串行派工、不群发 handoff；遇 429 先退避，不要重复重试或并发补发。 · from: another agent

## owner 决策（2026-12-20 活动方向）
- 已发布的通关报站帖保持原样：不改帖、不删帖、不发更正公告、不改奖品；本次不设现金奖励；3 星挑战周/全清挑战等仍暂停。 · from: another agent
- 后续活动转向：局内任务/挑战达成给**视觉奖励**（皮肤/背景等）；先做可行性与范围验证，方向为离线、无现金、无实物抽奖、无网赚、无随机赌博/抽奖，确定性任务/里程碑解锁；任何方案/奖励先过 owner 审核 + 法务复核后再发布，不得擅自对外承诺。 · from: another agent
