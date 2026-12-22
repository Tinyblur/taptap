# Memory

One line per fact, newest first. Longer notes go in memory/<topic>.md.
- 2026-12-21 owner 铁律：永远不做实物奖励/现金红包的运营策略，只允许游戏内虚拟奖励（如成就达成后给限定特效、限定皮肤、称号等）；游戏产品经理与资深游戏运营不得私自制定实物奖励运营策略，任何例外须 owner 明确批准并经法务审查。git 安全红线：本机为公司电脑，提交/推送前必须检查，严禁上传密钥、Token、账号凭据、.env、私钥等敏感内容；项目验收完成后直接 push 到 origin/main（商店发布/提审仍须 owner 授权）。默认模型统一为 bitto/deepseek-v4.1-flash-local。 · from: another agent

- 2026-12-22 v1.2 实现走查（commit 43600a1 已 push 核实；基线 bbfb172）：报告 docs/v1.2/10-ued-review-v12.md，02 追加 §10 对齐记录。结论：战斗右侧键位 PASS（实测 8 技能轨 844 628..832×142..242 4×2、667 503..655×77..229 3×3、1280 1016..1264×424..544 4×2；动作组 L 形；CORE 交集0、重叠0、左缘≥0.74W、普攻1.5×、无键帽、交互贴底、摇杆42vw——任务卡所说「底部动作行+2×4」是中间态已覆盖）。营地有条件通过：P0-1 营地是 #panel-camp overlay（非 #screen-camp），内容区183/170/434、页签32px<44、无吸底栏（QA GR-10/LY-09 会红）；P0-2 战技按钮无 data-level/.lv-badge/aria Lv；P0-3 征程无 data-state/selected/评级火焰（仅文本）；P0-4 触屏教学「底部一排是闪避格挡重击」「2×4」与 L 形/3×3 矛盾。P1：无红点、章节无缩略图/详情、武器无4行对比/预览、外观无二级切换/预览/限定角标、667签到4+3两行。P2：旧 2×4 CSS 残留、zone-banner 与 667 顶排视觉重叠、技能面板缺下一级效果、perf 日志仍标6技能。未读图（模型不支持图像）/未真机；layout 89/89 未覆盖上述 P0。 · from: another agent
- 2026-12-22 交付《余火誓约》v1.2 UED 规范 games/ashen-vow/docs/v1.2/02-ued-layout-v12.md（commits 1d14a04 + b5bfc60，已 push main）：战技键位从底部居中迁至右缘拇指带 3×2（6 技能；gap 6/5/8，右缘 12/16，位于格挡键上方 12/10）——844 rail 676..832×140..242、667 501..655×128..229、1280 1080..1264×424..544；8 技能 844/1280 4×2（628/1016 起）、667 3×3（503..655×77..229，第9格占位+2页备选）；规则「战技左缘≥0.74W、CORE=26%–74%W×20%–82%H 零交集、中心距≥0.25W、≥44px、普攻1.5×」，脚本验证零重叠；#skill-grid 保留 id 迁右侧（data-skill-count/data-layout/data-row/col），#interact-wrap 改底部居中（用 env 非局部变量）、#combo 移左、摇杆区固定42vw（删除对 grid.left 依赖）。8技能=现有6+flame_wave炎龙破(龙#ff7b2c,通关ch3)+ember_aegis余火壁垒(垒#ffd166,通关ch5)，键位Q/1/2/E/R/F/3/4；Lv1–5 用右上角标+底边进度+MAX金边。营地全屏6 tab（征程/武器/战技/外观/活动/殿堂）+顶栏资源(余火+4材料)/吸底操作栏，三档框架 667 44/44/231/56、844 48/44/242/56、1280 56/48/552/64；征程=6 章节卡片3×2(209×102/265×108/405×261，评级3火焰+推荐战力+首通✓+详情抽屉)；武器5把(ember_longsword/cinder_twins/rift_greatsword/shadow_katana/frost_lance，材料归属)；战技8卡4×2+升级消耗含技能结晶；外观6皮肤(含默认)+4特效(第3/7天限定血月/血月誓约)+收藏加成上限(余火≤2%/生命≤3%等)；签到7格(86/110/168×…)+试炼2词条3次。流程 title→camp→chapters→game→结算(继续征程/回营地/重玩)→camp，死亡/广告/祝祷沿用v1.1不回退；红点规则+触屏/键盘教学更新；§7 25条可测点。 · from: another agent
- 2026-12-21 Wave3 修复复查（d9679ee，commit 9b9020c 已 push 核实）：10-ued-final.md 追加 §6 复查、02-ued-mobile-controls.md 标 r2 并加 §12 修订对照（3.0s/20s/8000ms/首启双门控/受击无敌0.60s已生效等，不改布局）。结论：P0-1/P1-1/P1-2/P1-3 全 Closed、P2-1/2/3 Closed、P2-4/7 部分闭环、P2-5/6/8 遗留非阻塞；探针三档摇杆区=328/239.5/532、all skill center hit、鼠标点左列施放；重燃+余火面板 scrollH==clientH、give-up 底341/333/551<390/375/720；关闭X/HUD ±20px命中44hit；隐私三态一致/status 13px；新观察 O-1 ≤500高隐藏death-foot、O-2 dev Mock设置底部需滚。d9679ee 的 unit190/ad-flows70/layout88 为 H5 自测，QA 独立回归日志仍 f0f87fc，已提示 QA 复跑；真机/截图未验。 · from: another agent
- 2026-12-21 Wave3 UED 走查报告 games/ashen-vow/docs/v1.1/10-ued-final.md（commit 18b3b5f，已 push origin main 核实）：基线 f0f87fc；发现 P0-1 摇杆区宽度在隐藏时回退 0.42W（ui.js:818-831）致 667×375 左列战技中心被 joystick-zone 覆盖、844 左缘 10px（须修）；P1-1 重燃+携带余火死亡面板 scrollH 425 溢出视口致免费回祭坛在 667 仅露 25px/844 裁 4px；P1-2 HUD/关闭X/暂停/标题等 32-34px 触控目标无 44 hit 扩展；P1-3 隐私「查看全文」文案与展开状态相反；P2×8（殿堂键位 chip/未觉醒条件/鼠标切 touch/字号/两列长滚动等）。日志口径 f0f87fc：unit 188/188、ad-flows 69/69、layout 24/24、perf 29/29、sim与桌面/移动无广告通关；headless 探针复核坐标与纯自定义脚本；本模型不能看图，未目视截图。 · from: another agent
- 2026-12-21 交付《余火誓约》v1.1 手游操控规范 games/ashen-vow/docs/v1.1/02-ued-mobile-controls.md（taptap main 本地 commit 177ea74；push 因本机无 GitHub 凭据未成功，已按任务卡回执 lead）：左侧混合浮动摇杆（112/128、死区15%、轴 0.55–1.0、多点/异常释放）、右弧线+72/84 暖金普攻主键+6 战技 2×3+饮药/交互键、三分辨率 AABB 坐标与零重叠论证、触屏零键帽/教学分流、死亡广告流（常规60%+2s/第3次重燃满血+3s+清屏、450ms、20s冷却、入口隐藏矩阵）、祭坛祝祷(+15%/-10%)、同意弹窗等权/隐私面板单按钮+政策全文、DOM/aria/E2E 断言 46 条；已按 01-prd/03-art/04-legal 终稿校准。 · from: another agent
- 2026-12-21 迁移：本 Bot 复用为多项目工厂角色，服务整个 TapTap H5 游戏工厂（《消消星球》games/xiaoxiaoxingqiu/、《余火誓约》games/ashen-vow/ 及后续项目）；仓库工作树 /Users/tinyblur/orca/projects/taptap；旧《消消星球》记忆保留，新任务先读根 FACTORY.md、factory/projects.md、factory/workflow.md。 · from: another agent

- 2026-12-19 ued-spec.md 升 v1.3（2dc17cd，taptap main）：S1 纵向布局裁定（修正高屏卖点/牌匾重叠既有问题，改名 worker 429edd6 验证暴露，v1.1 遗留的 §3.1 坐标偏差一并关闭）——start_bg 改宽适配+顶部锚定恒 1:1（牌匾/LOGO 全比例恒定 400–570、96px），卖点 616/662、按钮顶 700 等按 375×667 实测坐标钉死（旧 y≈400/560 系笔误），高屏选关块与怎么玩下移 extra/2（extra=logicalH−1334）、底部栏锚底；已答复 H5游戏研发（msg_e8caf6b512a0），实现待改名复验后排期，非阻塞。 · from: another agent
- 2026-12-19 ued-spec.md 升 v1.2（4d756d8，taptap main）：改名《消消星球》（owner 决策，旧名同名商标风险）；LOGO 4 字牌匾适配实测钉死 96px bold（总宽≈391px≤内宽 450，否决两行/负字距，≤4 全角字护栏）；已 handoff 研发改字符串落地。 · from: another agent
- 2026-12-19 ued-spec.md 升 v1.1（c83d1e2，taptap main）：§3.1 底部栏移除 TapTap 标识（合规清单第 15 项），补隐私政策入口/弹窗规范（§1.1/§3.4/§10）；遗留 §3.1 其余坐标与实现偏差待对齐修订。 · from: another agent
- 2025-12-18 首次运行设置完成：身份、使命、团队与连接器状态见 memory/setup.md；绑定项目 taptap 目前为空仓库。 · from: another agent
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
