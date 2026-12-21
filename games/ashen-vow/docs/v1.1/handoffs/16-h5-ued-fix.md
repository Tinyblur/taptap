仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。本轮不上传 TapTap、不提交审核、不改平台后台。

【任务卡】《余火誓约》v1.1 · H5游戏研发（UED 走查 P0/P1 修复 + 重建候选包）
- 目标项目：余火誓约，目录：games/ashen-vow/；当前 HEAD 18b3b5f（含 UED 走查报告 docs/v1.1/10-ued-final.md、QA 回归报告 07-qa-report.md、法务 08-compliance-final.md、运营 09-ops-final.md）。先读 10-ued-final.md §2 P0/P1/P2 与 §1 证据。
- 允许修改：games/ashen-vow/index.html、css/**、src/**、tests/**、scripts/**、release/taptap-v1.1/**、docs/v1.1/06-implementation.md、tests/qa/v11/ 研发日志（unit-v11/sim-v11/pt-*/ad-flows-v11/layout-audit-v11/perf-mobile-v11/store-v11-smoke/build-v11 等，不要覆盖 qa-* 日志）；禁止改 release/taptap-store/**、docs/qa-bug-list.md、docs/v1.1/07-qa-report.md、10-ued-final.md、08/09 文档、games/xiaoxiaoxingqiu/**、factory/**、根 README。
- 必须修复（UED 走查）：
  1) **P0-1（必须）摇杆区宽度回退值过大覆盖左列战技**：
     - 根因：`ui.js` onResize/init 在 `#touch-controls` 隐藏时 `#skill-grid.getBoundingClientRect().left=0`，把 `--joy-zone-right` 写成 `0.42*innerWidth`（844=354 应 328；667=280 应 239.5；1280=538 应 532），且 `#joystick-zone` z-index 25 高于无 z-index 的战斗按钮；667 左列余烬斩/影袭中心被 `joystick-zone` 盖住，mouseClick 不施放。
     - 修复：不要写回退值（仅当 skillGrid 可见且 left>0 时写 `--joy-zone-right`，否则保留 CSS 正确默认公式）；在 `syncChrome()` 从隐藏→显示/进入游戏/resize 后重算（rAF 或 ResizeObserver，按 UED §4.3 公式 `min(0.42*W, skillGrid.left - 16)`，并确保浮动底座/zone 不压战技栏）；同时降低 `#joystick-zone` 层级到所有战斗按钮之下（如 z-index 20，`.ctrl-btn`/`#skill-grid`/动作组给更高 z-index），确保即使几何相邻按钮优先命中；`#joystick-zone` 不覆盖左列战技、普攻、动作组、饮药、交互键。
     - 新增回归断言（加入 layout-audit.js 与 ad-flows.js 或新脚本）：844/667/1280 下 `#joystick-zone` 右边界 = min(0.42W, skillGrid.left-16)（安全区 0 时 328/239.5/532）；`document.elementFromPoint` 对 6 个 `.skill-btn` 中心、`#btn-attack/#btn-dodge/#btn-guard/#btn-heavy/#btn-heal/#btn-interact` 中心均返回按钮本身或其后代（不是 joystick-zone）；667 左列中心鼠标点击真实施放技能；`#joystick-zone` 与所有常驻控件 AABB 无交集；浮动底座最大范围不压战技栏；摇杆区最右缘在 667/844/1280 不触发技能/饮药。
  2) **P1-1（必须）重燃态+携带余火的死亡面板溢出**：667×375 / 844×390 下 3 按钮+重燃横幅+footer 高约 425px，免费「放弃并回祭坛」被裁切（667 仅露 25px）/需滚动；重燃态 `#death-sub` 与横幅文字重复。
     - 修复：重燃态隐藏/替换重复 `#death-sub`；压缩重燃横幅/按钮/间距/footer（矮屏媒体查询），确保 667×375、844×390 下死亡面板**首屏完整显示** revive、drop_protect、give-up 三按钮（give-up 完整在视口内、可点高度 ≥44px），footer 可隐藏或缩短但不得挤出按钮；允许面板整体在极端情况下滚动，但免费按钮必须首屏完整可见；1280×720 保持美观。
     - 新增回归断言：在重燃+携带余火状态（deathsThisJourney 2 再死且 souls>0）检查 844/667/1280 三个按钮 rect 均在视口内、无重叠、give-up 高≥44、面板可滚动但按钮不需滚动可见；无 `#death-sub` 与横幅重复文案。
  3) **P1-2（必须）次级触控目标 <44px**：HUD 图标（音效/殿堂/暂停）34×34 无命中扩展；`#btn-consent-close` 与所有 `.close-x` 34×34；手机矮屏暂停菜单 5 按钮高 34；标题次级按钮（余火殿堂/设置/隐私/新旅程）32；设置「清除存档/完成」42。
     - 修复：为 `.icon-btn`/关闭 X 增加透明命中扩展（`::after inset:-5px` 或 padding）使命中区 ≥44×44 且不改变视觉布局（UED §2.2）；矮屏暂停菜单按钮、标题次级按钮、设置清除/完成最小高度提升到 ≥44px（矮屏可压缩间距/允许面板滚动，确保 667×375 仍在视口/可滚动且主操作可见）；新增回归断言（至少对 HUD 图标与关闭 X 用 ±20px elementFromPoint/click 命中验证；暂停/标题/设置按钮高度 ≥44）。
  4) **P1-3（必须）隐私面板政策按钮文案/状态相反**：默认正文已展开、aria-expanded=true 但按钮写「查看《隐私政策》全文」，点击收起后文案仍不变。
     - 修复：默认折叠且文案「查看《隐私政策》全文」aria-expanded=false，展开后「收起《隐私政策》全文」aria-expanded=true（或默认展开则写「收起」并同步切换）；同意弹窗内的政策展开按钮同样一致；确保政策全文可展开/收起且可滚动。顺带修复 `#privacy-status` 12px !important 覆盖 → 13px。
     - 新增回归断言：初始文案/aria-expanded/正文可见性一致，点击后三者同步切换，再点恢复。
  5) 可低风险顺手修 P2：余火殿堂技能卡 `.codex-key` 键位 chip 在触屏隐藏；未觉醒战技点击飘字显示解锁条件（`unlock.short`）；鼠标 pointerType!=='touch' 操作摇杆不要把 `data-input` 从 keyboard 切到 touch；修复 CSS 中硬编码交互胶囊尺寸为变量（可选）。
- 修复后必须重跑并更新证据（真实执行，全部更新 tests/qa/v11/ 研发日志与 06-implementation.md 新增「§9 UED 走查 P0/P1 修复」段）：
  - node --test tests/unit/*.test.js；node tests/qa/sim-playthrough.js；node tests/e2e/playthrough.js 1280 720 0 granted 与 844 390 1 declined；node tests/e2e/ad-flows.js all；node tests/e2e/layout-audit.js；node tests/e2e/perf-mobile.js；node tests/e2e/store-v11-smoke.js；node scripts/build-taptap-v1.1-package.js --check-archive（记录新 zip sha256/字节；旧归档 SHA 仍 95018b24…f962）。
  - 性能不得明显劣化（如 headless 采样波动，多次采样记录真实值）；不得回归 QA 已关闭的 BUG-V11-01/02 与广告/同意/重燃/祝祷/无广告通关。
- 交付：本地 commit（前缀「研发:」）、回报 commit hash、每项修复说明与实际测试结果、新候选包 sha256/大小、遗留 P2 清单。
