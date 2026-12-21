# 《余火誓约》v1.1 TapTap 候选包（local 构建，未上传/未提审）

- 生成时间：2026-12-21T08:53:12.454Z
- Stage：`ashen-vow/`（21 个文件）；入口 `ashen-vow/index.html`
- Zip：`ashen-vow-h5-v1.1.zip`（184758 B，SHA-256 `f5fc5c61b21d3aec9a60a8120f737d6609d583d2b7bbccc36d2177e4967a1b88`）
- 排除：`src/core/mock-ad.js`（开发/测试广告模拟组件）
- 模式：商店候选包（`window.AV_STORE_RELEASE=true`）——仅使用真实 `window.tap` 激励视频；保留同意弹窗/隐私面板/广告入口；无测试开关；不暴露调试句柄；无 QA 逃逸口
- 无宿主降级：`window.tap` 缺失时三入口隐藏、0 请求、可完整无广告游玩
- 旧归档：`release/taptap-store/ashen-vow-h5-store.zip` 未改动，SHA-256 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`（与已提审包 908896 一致）
- 构建：`node scripts/build-taptap-v1.1-package.js --check-archive`
- 验证：`node tests/e2e/store-v11-smoke.js`（本地静态/无宿主/fake window.tap 冒烟）
- 未验证边界：真实 TapTap 宿主填充/时长/onClose/onError/平台广告能力开通需真机与平台侧联调（本轮不上传、不提审）
