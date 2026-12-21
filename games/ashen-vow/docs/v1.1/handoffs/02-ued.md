仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。

【任务卡】《余火誓约》v1.1「爽快觉醒版」· UED交互设计师
- 目标项目：余火誓约，目录：games/ashen-vow/
- 发起人 / 验收人：lead（owner 已明确指示「所有人，开干」，授权本轮迭代）
- 时间盒：1 轮（先落盘文档并 commit+push）
- 背景与当前状态：当前触屏完全是 PC 按键映射（左下 ◀▶，右下 2×2 轻/重/闪/弹，底部 4 技能+饮药，全部带键盘键帽）；owner 要求手游化：左侧摇杆、右侧重排技能施放按钮、强化普攻与技能区分度。总计划见 games/ashen-vow/docs/v1.1/00-lead-plan.md（先读）。
- 输入（只读）：
  - games/ashen-vow/index.html（#touch-controls、#interact-wrap、死亡面板、教学面板、同意/隐私弹窗）
  - games/ashen-vow/css/style.css（.touch-controls/.move-pad/.skill-bar/.action-pad 及响应式）
  - games/ashen-vow/src/ui/input.js、src/ui/ui.js（触控绑定、HUD、死亡流程）
  - games/ashen-vow/docs/v1.1/00-lead-plan.md、docs/02-game-design.md、docs/bot-reports/06-ui-save.md
- 输出（必须落盘）：
  - games/ashen-vow/docs/v1.1/02-ued-mobile-controls.md：v1.1 交互与布局规范，至少包含：
    1) 左侧虚拟摇杆：触控区域、底座/摇杆头尺寸、浮动触发 vs 固定位置、死区（建议 12–18%）、轴映射与最大位移、松手回中、多点触控与 pointer capture/pointercancel/失焦处理、视觉状态（常态/激活/推满/禁用），不阻挡 HUD 与交互键；
    2) 右侧战斗键位：普攻主键（≥1.4× 普通键、拇指热区、暖金剑斩造型/文字）、闪避/格挡/重击的弧线或三角排布、6 个战技按钮（弧形/两排/可横向滑动翻页均可，选最易实现且不挡视野方案）的尺寸与中心坐标，覆盖 844×390、667×375、1280×720；饮药与交互键位置；触控目标 ≥44–48px、安全区适配、横屏竖屏提示沿用；
    3) 普攻 vs 技能区分：按钮形态/色相/分组标题/冷却环+秒数/未觉醒锁态/精力不足抖动/按下反馈；触屏按钮上的键盘键帽全部移除，键位只保留在桌面操作说明；教学文案按触屏/桌面分流；
    4) 死亡结算与广告入口流程：广告标签、奖励说明（含第 3 次倒下「余火重燃」状态）、450ms 防误触、禁用原因、免费回祭坛路径、无自动播放/无默认聚焦；祭坛「焚香祝祷」入口；同意弹窗与隐私面板的触屏易读性；
    5) 状态机/可访问性与可测点（DOM id/data-* 建议、aria-label、E2E 可断言项）。
  - 不要改代码，只出设计规范；具体像素值要能直接给 H5 研发落地。
- 允许修改的文件范围：仅 games/ashen-vow/docs/v1.1/02-ued-mobile-controls.md；其它文件只读；不改另一个游戏、不改 release/taptap-store/。
- 接口依赖 / 规格：现有 DOM 结构 id/class 可保留或建议新增（如 #joystick-zone/#joystick-knob/#action-cluster），在文档中列出建议 id/data-attribute 供研发与 QA 对齐；摇杆输出需兼容 InputManager.axis() 的 -1..1 与 consume/isDown 语义。
- 验收标准（必须可复核）：
  - [ ] 文档含 3 个分辨率的具体布局（坐标/尺寸/间距）与不重叠论证；
  - [ ] 摇杆交互、多点触控、异常释放、6 技能布局、普攻/技能区分、死亡广告流、祝祷入口、触屏文案全部覆盖；
  - [ ] 列出可自动化验证点（布局无重叠、目标尺寸、无键帽、摇杆拖动位移）；
  - [ ] git commit（前缀「UED:」）+ 推送 origin main 成功并回报 commit。
- 发布/外部动作：无。
- 完成后回报：文件、commit/推送核实、关键设计决策、实现注意点与风险。
