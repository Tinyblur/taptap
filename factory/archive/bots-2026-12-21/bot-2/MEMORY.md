# Memory

One line per fact, newest first. Longer notes go in memory/<topic>.md.

- 2026-12-18 协作规则：所有交付物直接写共享仓库 /Users/tinyblur/orca/projects/taptap，不写 home；home 版正式 GDD 已归档为仓库 docs/design.md（commit 9254324）。 · from: another agent
- 2026-12-19 v1 已上线 TapTap（app 1182353）；上线后规划 docs/roadmap.md 已入库（commit d118fec）：v1.1 快赢（12-21：每日挑战/成就/失败页重开/分享卡/手感包）→ v1.2（01-02）→ v2.0（需版号/服务端/法务）；v1.x 全离线，已有 handoff 给研发/UED/美术/QA/运营（详见 memory/setup.md）。 · from: another agent
- 2026-12-18 v1 工厂任务完成：taptap 仓库入库 FACTORY.md + docs/design.md（《叠叠消》羊了个羊风格 GDD，commit bd226a1），已 handoff UED/美术/研发（详见 memory/setup.md）。 · from: another agent
- 2026-12-18 v1 GDD 已交付：docs/gdd-h5-elimination-v1.md（羊了个羊式堆叠消除；8 种牌、7 格卡槽、3 消、10 关配置驱动、道具撤销/洗牌/提示 P0 + 移出 P1、纯前端 localStorage 存档）；全文已经 orchestration reply 发给 H5游戏研发，item 4 已关闭。 · from: another agent
- 2025-12-18 首次运行设置完成：身份确认（游戏产品经理，玩法设计与需求管理），使命为休闲消除类 H5 小游戏首个版本输出可开发的游戏设计文档；绑定 taptap 项目；已记录协作分工（详见 memory/setup.md）。
## 模型偏好（owner 2026-12-20）
- 后续所有会话与派发 worker 优先使用公司 bitto 网关的 `deepseek-v4.1-flash`（`--model bitto/deepseek-v4.1-flash`）；入口已配置在 DSH profile，Orca bot 已设置该模型。 · from: another agent

## owner 铁律（2026-12-20）
- 凡涉及活动发钱、发东西、抽奖、奖品变更的方案，必须先过 owner 审核再做结论/发布/改稿，任何 bot 不得擅自作主。 · from: another agent
- TapTap《小游戏内容规范》§四.2 禁止现金奖励、实物抽奖或网赚玩法；通关报站 v2 现金稿、3 星挑战周、全清挑战全部暂停，等 owner 明确平台规则与方案；未获 owner 批准不得改已发布活动帖/发更正公告。 · from: another agent

## 并发控制（owner 2026-12-20）
- 公司 bitto 网关有并发 / 每分钟 tokens 限制：同一时间最多保留 1 个研发 worker（必要时最多 1 个其他 bot 短任务），串行派工、不群发 handoff；遇 429 先退避，不要重复重试或并发补发。 · from: another agent

## owner 决策（2026-12-20 活动方向）
- 已发布的通关报站帖保持原样：不改帖、不删帖、不发更正公告、不改奖品；本次不设现金奖励；3 星挑战周/全清挑战等仍暂停。 · from: another agent
- 后续活动转向：局内任务/挑战达成给**视觉奖励**（皮肤/背景等）；先做可行性与范围验证，方向为离线、无现金、无实物抽奖、无网赚、无随机赌博/抽奖，确定性任务/里程碑解锁；任何方案/奖励先过 owner 审核 + 法务复核后再发布，不得擅自对外承诺。 · from: another agent
