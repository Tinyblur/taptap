# Memory

One line per fact, newest first. Longer notes go in memory/<topic>.md.
- 2026-12-21 owner 铁律：永远不做实物奖励/现金红包的运营策略，只允许游戏内虚拟奖励（如成就达成后给限定特效、限定皮肤、称号等）；游戏产品经理与资深游戏运营不得私自制定实物奖励运营策略，任何例外须 owner 明确批准并经法务审查。git 安全红线：本机为公司电脑，提交/推送前必须检查，严禁上传密钥、Token、账号凭据、.env、私钥等敏感内容；项目验收完成后直接 push 到 origin/main（商店发布/提审仍须 owner 授权）。默认模型统一为 bitto/deepseek-v4.1-flash-local。 · from: another agent

- 2026-12-21 迁移：本 Bot 复用为多项目工厂角色，服务整个 TapTap H5 游戏工厂（《消消星球》games/xiaoxiaoxingqiu/、《余火誓约》games/ashen-vow/ 及后续项目）；仓库工作树 /Users/tinyblur/orca/projects/taptap；旧《消消星球》记忆保留，新任务先读根 FACTORY.md、factory/projects.md、factory/workflow.md。 · from: another agent

- 2026-12-19 owner 改名决策落地：《叠叠消》弃用（同名商标风险），定名《消消星球》；新名商标复核通过（无同名注册商标/TapTap 无同名应用；附条件：商标网正式核验、禁「消消乐」字样），compliance.md v1.7 §1.4，清单第 4 项关闭（commit 1f4b947 已推送），商店页名称定稿已 handoff 运营，item 11 关闭。详见 memory/compliance-v1-review.md。 · from: another agent
- 2026-12-19 compliance.md 归口另一法务会话（chat:c0079f8e）统一维护（v1.4 起）；本会话（Home Chat）不再并行改动该文档，避免双头提交。详见 memory/compliance-v1-review.md。 · from: another agent

- 2026-12-19 《叠叠消》v1 构建合规终审完成：技术合规全通过；商店页文案 v1.3 复核通过（F1-F3 已整改）；G1-G3 游戏内落位 handoff 研发补装（item 12）；⚠️「叠叠消」发现同名注册商标（41/28 类至 2027），升级 owner 决策（item 11）。详见 memory/compliance-v1-review.md。 · from: another agent
- 2026-06-18 首次运行完成初始化；使命为休闲消除类 H5 小游戏首版上线前合规审查（版权/隐私/未成年人保护/TapTap 规范/广告法），详见 memory/setup.md。 · from: another agent
- 2026-06-18 GitHub 已以 owner 身份登录但未接 wake；Linear/Slack/Google 未连接。项目团队含产品经理、H5研发、UED、美术、QA、运营六个协作机器人，绑定项目 taptap。 · from: another agent

## 模型偏好（owner 2026-12-20）
- 后续所有会话与派发 worker 优先使用公司 bitto 网关的 `deepseek-v4.1-flash`（`--model bitto/deepseek-v4.1-flash`）；入口已配置在 DSH profile，Orca bot 已设置该模型。 · from: another agent
- 2026-12-21 owner 更新：统一使用公司 bitto 网关的 `deepseek-v4.1-flash-local`（`bitto/deepseek-v4.1-flash-local`）；原 2026-12-20 的 `deepseek-v4.1-flash` 偏好已被取代，Orca 7 个 Bot 已设置并核对。 · from: another agent

## owner 铁律（2026-12-20）
- 2026-12-21 owner 收紧：永远不做实物奖励/现金红包的运营策略，只允许游戏内虚拟奖励（成就限定特效/限定皮肤/称号等）；任何 bot（尤其产品/运营）不得私自制定实物奖励策略。 · from: another agent
- 凡涉及活动发钱、发东西、抽奖、奖品变更的方案，必须先过 owner 审核再做结论/发布/改稿，任何 bot 不得擅自作主。 · from: another agent
- 2026-12-21 owner 收紧：永久不做任何实物奖励/现金红包，只允许游戏内虚拟奖励（成就限定特效/限定皮肤/称号等）；产品/运营不得私自制定实物奖励策略。 · from: another agent
- TapTap《小游戏内容规范》§四.2 禁止现金奖励、实物抽奖或网赚玩法；通关报站 v2 现金稿、3 星挑战周、全清挑战全部暂停，等 owner 明确平台规则与方案；未获 owner 批准不得改已发布活动帖/发更正公告。 · from: another agent

## 并发控制（owner 2026-12-20）
- 公司 bitto 网关有并发 / 每分钟 tokens 限制：同一时间最多保留 1 个研发 worker（必要时最多 1 个其他 bot 短任务），串行派工、不群发 handoff；遇 429 先退避，不要重复重试或并发补发。 · from: another agent

## owner 决策（2026-12-20 活动方向）
- 已发布的通关报站帖保持原样：不改帖、不删帖、不发更正公告、不改奖品；本次不设现金奖励；3 星挑战周/全清挑战等仍暂停。 · from: another agent
- 后续活动转向：局内任务/挑战达成给**视觉奖励**（皮肤/背景等）；先做可行性与范围验证，方向为离线、无现金、无实物抽奖、无网赚、无随机赌博/抽奖，确定性任务/里程碑解锁；任何方案/奖励先过 owner 审核 + 法务复核后再发布，不得擅自对外承诺。 · from: another agent
