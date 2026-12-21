仓库工作树：/Users/tinyblur/orca/projects/taptap（先 cd 到该目录；文档路径相对仓库根）。若本机 git push 因凭据失败，至少完成本地 commit 并回报 hash，不要 force push。

【任务卡】《余火誓约》v1.1「爽快觉醒版」· H5游戏研发（Wave 0 技术准备，只读代码/只写方案）
- 目标项目：余火誓约，目录：games/ashen-vow/
- 发起人 / 验收人：lead（owner 已明确指示「所有人，开干」，授权本轮迭代与广告接入开发）
- 时间盒：1 轮短任务（先落盘方案，等 Wave1 产品/UED/美术/法务文档到齐后 lead 会再发正式实现任务）
- 背景与当前状态：Wave1 正在并行产出 01-prd / 02-ued-mobile-controls / 03-art-vfx / 04-compliance-ads / 05-ops-ads-plan；你在它们完成前先做技术准备，不要改游戏源码。
- 输入（只读）：games/ashen-vow/docs/v1.1/00-lead-plan.md；games/ashen-vow 的 index.html、css/style.css、src/**、tests/**、scripts/**、release/taptap-store/README.md；games/xiaoxiaoxingqiu/src/js/ads.js（TapTap H5 宿主 window.tap 激励视频已验证实现参考）。
- 输出（必须落盘）：
  - games/ashen-vow/docs/v1.1/06-impl-plan.md：技术实现方案（不写代码），至少包含：
    1) 文件级改动清单与接口：input.js 虚拟摇杆轴输入（axis 支持模拟量/回调）、index.html 触屏结构、style.css 响应式键位、player.js 新技能 flame_whirl/fire_lance 与连击/击杀回复/处决等机制、config.js 数值、fx.js 新特效、renderer/pixel-art 新技能表现、ads.js 真实 TapTap 宿主适配 + Mock 隔离、revive-fsm/ui.js 死亡/复活/第 3 次重燃/祝祷流程、progression.js 解锁、storage 迁移兼容（旧存档 v1 可平滑迁移）；
    2) 商店包构建策略：保留 release/taptap-store/ 现有已提审归档不动，新增 release/taptap-v1.1/ 候选包构建脚本/参数；商店包无 Mock、无测试后门、window.tap 缺失时广告降级；
    3) 测试影响评估：现有 183 单测哪些会因数值/技能数/广告策略变更需要更新；新增单测/E2E/性能用例清单；模拟通关脚本如何适配新技能与摇杆；
    4) 风险与取舍：性能（粒子/6 技能按钮/摇杆多点触控）、旧存档迁移、真实广告无法本机验证的边界、平台广告未开通时的降级；
    5) 建议实现顺序（先操作与爽感 → 技能/特效 → 广告/打包 → 测试）。
- 允许修改的文件范围：仅 games/ashen-vow/docs/v1.1/06-impl-plan.md；不得改源码/测试/构建脚本或另一个游戏。
- 验收标准：方案覆盖上述 5 项、可直接指导实现；git commit（前缀「研发:」）+ 本地 commit hash 回报。
- 完成后回报：文件、commit hash、你发现的关键技术风险/与 Wave1 文档可能冲突处。
