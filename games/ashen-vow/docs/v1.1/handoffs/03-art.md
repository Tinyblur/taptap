仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。

【任务卡】《余火誓约》v1.1「爽快觉醒版」· 游戏美术
- 目标项目：余火誓约，目录：games/ashen-vow/
- 发起人 / 验收人：lead（owner 已明确指示「所有人，开干」，授权本轮迭代）
- 时间盒：1 轮（先落盘文档并 commit+push）
- 背景与当前状态：v1 已用程序化像素美术与 Canvas 粒子/刀光（src/render/pixel-art.js、pixel-font.js、renderer.js、src/game/fx.js）；owner 觉得画风不错但技能/攻击特效需要更丰富、普攻与技能区分更强。总计划见 games/ashen-vow/docs/v1.1/00-lead-plan.md（先读）。
- 输入（只读）：
  - games/ashen-vow/src/render/pixel-art.js、pixel-font.js、renderer.js、src/game/fx.js、src/audio/audio.js、src/config.js
  - games/ashen-vow/docs/02-game-design.md、docs/v1.1/00-lead-plan.md、docs/bot-reports/03-vfx.md
- 输出（必须落盘）：
  - games/ashen-vow/docs/v1.1/03-art-vfx.md：v1.1 视觉与特效规范，至少包含：
    1) 6 技能视觉识别表：ember_slash 余烬斩、flame_whirl 炽焰回旋（新增，环身火轮多段）、fire_lance 贯日炎枪（新增，金白火线贯穿）、shadow_raid 影袭、skyfall 归烬·天陨、finale 终式·薪火——主色/副色/刀光形态/粒子/残影/地面焦痕/冲击环/慢动作与顿帧强度/音效提示/图标字与按钮色相，确保与普攻一眼可辨；
    2) 普攻三连差异化（弧光形状/长度/颜色/命中火花/音高），重击、破防/处决、完美闪避、弹反、击杀余烬爆散+吸取回血、受击「余火余温」、Boss 转场与击杀慢动作、复活「余火重燃」清屏火环的视觉与音效设计；
    3) 程序化实现指引：颜色值（hex）、粒子数量上限/生命周期/池化建议、屏幕震动/顿帧参数建议、Canvas 绘制方法（弧线/多边形/圆环/渐变/残影）、与现有 fx.js API 的对应或新增建议（不要求写代码）；
    4) 性能预算：844×390 dpr2 与 1280×720 的粒子/对象上限与降级策略，确保不低于 v1 性能；
    5) 死亡面板/第 3 次倒下「余火重燃」/广告标签/祭坛祝祷的视觉样式建议（不改变整体暗蓝+余烬金橙+血红/魂青/影紫调色板）。
- 允许修改的文件范围：仅 games/ashen-vow/docs/v1.1/03-art-vfx.md；其它文件只读；不改代码、不改另一个游戏、不改 release/taptap-store/。
- 接口依赖 / 规格：颜色与命名需与 src/config.js 中技能 id/color 兼容；新增技能 id 固定为 flame_whirl、fire_lance，其余技能 id 不变；程序化像素美术不引入第三方素材。
- 验收标准（必须可复核）：
  - [ ] 6 技能 + 普攻 + 关键反馈都有明确可落地的色值/形态/粒子/音效描述；
  - [ ] 新增 2 技能与现有 4 技能风格统一且可区分；给出粒子上限与性能降级方案；
  - [ ] git commit（前缀「美术:」）+ 推送 origin main 成功并回报 commit。
- 发布/外部动作：无。
- 完成后回报：文件、commit/推送核实、设计亮点、实现注意事项/风险。
