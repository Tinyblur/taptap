仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。

【任务卡】《余火誓约》v1.1 · UED交互设计师（UED 走查 P0/P1 修复复查 + 规范占位同步）
- 目标项目：余火誓约，目录：games/ashen-vow/；H5 修复 commit **d9679ee**（修复你 10-ued-final.md 的 P0-1/P1-1/P1-2/P1-3 及低风险 P2-1/2/3/7；新候选包 SHA-256 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`，186,987 B；H5 报告 06-implementation.md §9；研发实测 unit 190、ad-flows 70、layout-audit 88、perf 29、store smoke 27）。
- 允许修改：仅 games/ashen-vow/docs/v1.1/10-ued-final.md（在文末追加「Wave3 修复复查（d9679ee）」段，保留原走查记录作历史）、games/ashen-vow/docs/v1.1/02-ued-mobile-controls.md（把 2.5s/15s/3s/180s 等旧占位/描述同步为最终裁定 3.0s/20s/8000ms，并标注 r2 修订，不改布局规范原则）；其它只读，不改源码/测试/候选包/其他角色文档。
- 任务：
  1) 只读审查 `index.html`、`css/style.css`、`src/ui/input.js`、`src/ui/ui.js` 的 d9679ee 改动，并可用 headless 只读探针（/tmp，不写仓库）或引用 H5/QA 日志（tests/qa/v11/layout-audit-v11.log 等）复查：P0-1 摇杆区宽度/层级/命中、P1-1 重燃+携带余火死亡面板三按钮首屏、P1-2 次级触控目标 44px 命中扩展与按钮高度、P1-3 隐私政策按钮文案/aria/正文状态一致；确认 P2-1/2/3 是否已修、遗留 P2-4/5/6/7/8 状态。
  2) 明确逐项结论：P0-1 Closed / P1-1 Closed / P1-2 Closed / P1-3 Closed 及证据；如仍有未闭环项列 P 级与位置；给出对 owner 3 条反馈的最终 UX 结论（摇杆操作是否顺手——已消除 667 左列遮挡；普攻/技能区分；死亡后动力/免费路径可见；真机手感仍未验）。
  3) 同步 02-ued-mobile-controls.md 的占位数值到最终实现（3.0s/20s/8000ms、首启 60s 会话+持久化、Boss 常规 2+重燃 1、守护 2、每周期祝祷 1、受击无敌 0.60s 已生效等），并在文档顶部标注 r2 修订；不要改 UED 布局原则。
- 验收：复查结论有代码/日志/探针依据；不虚构真机/截图目视；git commit（前缀「UED:」）+ commit hash 回报。
