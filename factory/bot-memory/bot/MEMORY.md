# Memory

One line per fact, newest first. Longer notes go in memory/<topic>.md.
- 2026-12-21 owner 铁律：永远不做实物奖励/现金红包的运营策略，只允许游戏内虚拟奖励（如成就达成后给限定特效、限定皮肤、称号等）；游戏产品经理与资深游戏运营不得私自制定实物奖励运营策略，任何例外须 owner 明确批准并经法务审查。git 安全红线：本机为公司电脑，提交/推送前必须检查，严禁上传密钥、Token、账号凭据、.env、私钥等敏感内容；项目验收完成后直接 push 到 origin/main（商店发布/提审仍须 owner 授权）。默认模型统一为 bitto/deepseek-v4.1-flash-local。 · from: another agent

- 2026-12-21 《余火誓约》v1.2 PRD 已交付：games/ashen-vow/docs/v1.2/01-prd.md（6 章关卡/5 武器/6 皮肤/8 技能 Lv1–5/4 特效皮肤/7 日签到与每日试炼/爽感新增/验收口径；02-game-design.md 顶部加 v1.2 摘要），commit ae586af 已推送 origin main（远端 main=ae586af）。 · from: another agent

- 2026-12-21 《余火誓约》v1.1 PRD 已交付并完成 Wave3 勘误（BUG-V11-04 kills 口径修正；首启 60s 最严双门控；落地事实见 01-prd.md §7.4）：games/ashen-vow/docs/v1.1/01-prd.md + docs/02-game-design.md 摘要，commit 46bb3bf 与勘误 commit 3e1adbb 均已推送 origin main（远端 main=3e1adbb）。 · from: another agent

- 2026-12-21 迁移：本 Bot 复用为多项目工厂角色，服务整个 TapTap H5 游戏工厂（《消消星球》games/xiaoxiaoxingqiu/、《余火誓约》games/ashen-vow/ 及后续项目）；仓库工作树 /Users/tinyblur/orca/projects/taptap；旧《消消星球》记忆保留，新任务先读根 FACTORY.md、factory/projects.md、factory/workflow.md。 · from: another agent

- 2026-12-18 协作规则：所有交付物直接写共享仓库 /Users/tinyblur/orca/projects/taptap，不写 home；home 版正式 GDD 已归档为仓库 docs/design.md（commit 9254324）。 · from: another agent
- 2026-12-19 v1 已上线 TapTap（app 1182353）；上线后规划 docs/roadmap.md 已入库（commit d118fec）：v1.1 快赢（12-21：每日挑战/成就/失败页重开/分享卡/手感包）→ v1.2（01-02）→ v2.0（需版号/服务端/法务）；v1.x 全离线，已有 handoff 给研发/UED/美术/QA/运营（详见 memory/setup.md）。 · from: another agent
- 2026-12-18 v1 工厂任务完成：taptap 仓库入库 FACTORY.md + docs/design.md（《叠叠消》羊了个羊风格 GDD，commit bd226a1），已 handoff UED/美术/研发（详见 memory/setup.md）。 · from: another agent
- 2026-12-18 v1 GDD 已交付：docs/gdd-h5-elimination-v1.md（羊了个羊式堆叠消除；8 种牌、7 格卡槽、3 消、10 关配置驱动、道具撤销/洗牌/提示 P0 + 移出 P1、纯前端 localStorage 存档）；全文已经 orchestration reply 发给 H5游戏研发，item 4 已关闭。 · from: another agent
- 2025-12-18 首次运行设置完成：身份确认（游戏产品经理，玩法设计与需求管理），使命为休闲消除类 H5 小游戏首个版本输出可开发的游戏设计文档；绑定 taptap 项目；已记录协作分工（详见 memory/setup.md）。 · from: another agent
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
