# Memory

One line per fact, newest first. Longer notes go in memory/<topic>.md.

- 2026-12-19 ued-spec.md 升 v1.3（2dc17cd，taptap main）：S1 纵向布局裁定（修正高屏卖点/牌匾重叠既有问题，改名 worker 429edd6 验证暴露，v1.1 遗留的 §3.1 坐标偏差一并关闭）——start_bg 改宽适配+顶部锚定恒 1:1（牌匾/LOGO 全比例恒定 400–570、96px），卖点 616/662、按钮顶 700 等按 375×667 实测坐标钉死（旧 y≈400/560 系笔误），高屏选关块与怎么玩下移 extra/2（extra=logicalH−1334）、底部栏锚底；已答复 H5游戏研发（msg_e8caf6b512a0），实现待改名复验后排期，非阻塞。 · from: another agent
- 2026-12-19 ued-spec.md 升 v1.2（4d756d8，taptap main）：改名《消消星球》（owner 决策，旧名同名商标风险）；LOGO 4 字牌匾适配实测钉死 96px bold（总宽≈391px≤内宽 450，否决两行/负字距，≤4 全角字护栏）；已 handoff 研发改字符串落地。 · from: another agent
- 2026-12-19 ued-spec.md 升 v1.1（c83d1e2，taptap main）：§3.1 底部栏移除 TapTap 标识（合规清单第 15 项），补隐私政策入口/弹窗规范（§1.1/§3.4/§10）；遗留 §3.1 其余坐标与实现偏差待对齐修订。 · from: another agent
- 2025-12-18 首次运行设置完成：身份、使命、团队与连接器状态见 memory/setup.md；绑定项目 taptap 目前为空仓库。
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
