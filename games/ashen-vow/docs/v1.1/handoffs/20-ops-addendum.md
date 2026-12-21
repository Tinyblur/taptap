仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。本轮不操作 TapTap 后台/不上传/不提审/不发帖。

【任务卡】《余火誓约》v1.1 · 资深游戏运营（最终候选包 hash/验收数据/状态同步）
- 目标项目：余火誓约，目录：games/ashen-vow/；最终基线：H5 commit **d9679ee**（UED P0/P1 修复）、QA 最终回归 commit **04286d7**（07-qa-report.md 基线 d9679ee：unit 190/190、ad-flows 70/70、layout 88/88、perf 29/29、store-v11 27/27、旧 store 19/19；P0/P1=0，BUG-V11-01/02/04/06/07~10 Closed）；新候选包 **186,987 B / SHA-256 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`**；UED 复查 9b9020c（10-ued-final §6）；法务 08-compliance-final 正在按新基线更新；旧归档仍 95018b24…。
- 允许修改：仅 games/ashen-vow/docs/v1.1/09-ops-final.md（顶部/相关处更新最终基线、候选包 hash/字节、测试计数与 QA 最终报告 commit；并把「法务/UED 文档仍留旧占位」等已关闭表述同步为已同步关闭；保留旧记录作为历史/标注更新）；如 05-ops-ads-plan.md 有旧 hash/旧占位也可同步；其它只读。
- 任务：
  1) 核对新候选包 `release/taptap-v1.1/build-info.json` / `README.md` 与 QA 最终报告真实结果；更新 09-ops-final.md 中线索/数据/文案/上线清单中所有旧基线（f0f87fc、958258…、185,473 B、188/69/24 等）为 d9679ee、e2b17244…、186,987 B、190/70/88；确保对外文案仍不写「10 秒」/未验证数据/「无广告」旧口径，仍如实披露可选 TapTap 激励视频与无广告可通关。
  2) 在 09-ops-final.md 顶部注明「Wave3 最终修复同步（d9679ee / QA 04286d7）」并更新结论：内部验收通过（P0/P1=0），平台侧开通/隐私声明/提审/上线仍未执行、待 owner 授权；UED P0/P1（摇杆区遮挡/重燃态免费按钮裁切/触控目标/隐私按钮）已修复，商店文案无需改变核心卖点（六式战技/摇杆/余火重燃/可选激励视频）。
  3) 明确上线前的商店页文案/素材/隐私声明更新步骤与回执路径不变；不虚构已上线/已开通。
- 验收：文档内无残留旧候选包 hash/错误的测试计数作为当前口径；git commit（前缀「运营:」）+ commit hash 回报。
