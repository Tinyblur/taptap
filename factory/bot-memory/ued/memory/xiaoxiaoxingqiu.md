# 《消消星球》ued-spec 版本演进与坐标裁定
- 2026-12-19 ued-spec.md 升 v1.3（2dc17cd，taptap main）：S1 纵向布局裁定（修正高屏卖点/牌匾重叠既有问题，改名 worker 429edd6 验证暴露，v1.1 遗留的 §3.1 坐标偏差一并关闭）——start_bg 改宽适配+顶部锚定恒 1:1（牌匾/LOGO 全比例恒定 400–570、96px），卖点 616/662、按钮顶 700 等按 375×667 实测坐标钉死（旧 y≈400/560 系笔误），高屏选关块与怎么玩下移 extra/2（extra=logicalH−1334）、底部栏锚底；已答复 H5游戏研发（msg_e8caf6b512a0），实现待改名复验后排期，非阻塞。 · from: another agent
- 2026-12-19 ued-spec.md 升 v1.2（4d756d8，taptap main）：改名《消消星球》（owner 决策，旧名同名商标风险）；LOGO 4 字牌匾适配实测钉死 96px bold（总宽≈391px≤内宽 450，否决两行/负字距，≤4 全角字护栏）；已 handoff 研发改字符串落地。 · from: another agent
- 2026-12-19 ued-spec.md 升 v1.1（c83d1e2，taptap main）：§3.1 底部栏移除 TapTap 标识（合规清单第 15 项），补隐私政策入口/弹窗规范（§1.1/§3.4/§10）；遗留 §3.1 其余坐标与实现偏差待对齐修订。 · from: another agent
