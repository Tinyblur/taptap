仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。本轮不上传 TapTap、不提交审核、不改平台后台。

【任务卡】《余火誓约》v1.1 · 法务合规专员（最终候选包基线更新与 UED P0/P1 修复合规确认）
- 目标项目：余火誓约，目录：games/ashen-vow/；最终基线已更新：H5 commit **d9679ee**（修复 UED P0-1/P1-1/P1-2/P1-3 + 低风险 P2；新候选包 `release/taptap-v1.1/ashen-vow-h5-v1.1.zip` **186,987 B / SHA-256 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`**；旧归档仍 95018b24…）；QA 最终回归 commit **04286d7**（07-qa-report.md 基线 d9679ee：unit 190/190、ad-flows 70/70、layout 88/88、P0/P1=0；UED P0-1~P1-3 Closed）；UED 复查 9b9020c（10-ued-final.md §6）；PM 3e1adbb；你上次复核基线为 f0f87fc / 958258…。
- 允许修改：仅 games/ashen-vow/docs/v1.1/08-compliance-final.md（在顶部更新基线/候选包 hash，并追加「Wave3 最终修复复核（d9679ee）」小节，保留旧复核历史）；其它只读。
- 任务（快速只读复核 + 文档更新，不需要重写整篇）：
  1) 对 d9679ee 的增量改动做只读复核：`git show --stat d9679ee`、`git diff f0f87fc..d9679ee -- index.html css/style.css src/ui/ui.js src/ui/input.js src/game/player.js`；重点确认 UED 修复未破坏之前合规结论：① 免费「放弃并回祭坛」在 844/667/1280 重燃+携带余火时首屏完整可见（之前被裁切，修复后更符合「免费路径始终可用」）；② 触控命中扩展/关闭 X 不遮挡/不改变广告入口文案；③ 隐私政策按钮「查看/收起」同步、政策全文默认折叠但可展开（仍可访问、与 04 §4.2 一致）；④ 摇杆区层级/宽度修复不改变广告/同意流程；⑤ 候选包静态门禁/无 Mock/无后门/无违禁词（可用 QA 日志 tests/qa/v11/qa-regress2-scan.log 参考，也可自行 grep）；⑥ 旧归档 sha256 未变。
  2) 更新 08-compliance-final.md：复核基线 d9679ee、候选包 186,987 B / SHA-256 e2b17244…、QA 最终报告 commit 04286d7（P0/P1=0、BUG-V11-07~10 Closed）、UED 文档 02 r2 已同步（BUG-V11-06 Closed）、O1 死字段残留/平台侧硬门禁仍未变；给出结论：之前「有条件通过内部法务复核」是否保持（若增量未引入合规问题则保持，并注明新候选包为最终基线；若发现新合规问题列 P0/P1 并通知 lead）。
  3) 明确平台侧硬门禁仍未执行（未上传/未提审/未改后台），不得写成已完成。
- 验收：增量复核结论有文件/命令证据；git commit（前缀「法务:」）+ commit hash 回报。
