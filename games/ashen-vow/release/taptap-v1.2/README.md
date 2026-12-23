# 《余火誓约》v1.2 TapTap 候选包（已上传、已绑定、已提审；2026-12-23 按驳回整改后重新提审，审核中）

- 生成时间：2026-12-22T11:26:10.437Z
- Stage：`ashen-vow/`（23 个文件）；入口 `ashen-vow/index.html`
- Zip：`ashen-vow-h5-v1.2.zip`（239346 B，SHA-256 `8ca79d02a00440c6aff2eb7455411ef8510d69d0a217614d6d72fc17617f3e0c`）
- 排除：`src/core/mock-ad.js`（开发/测试广告模拟组件）
- 模式：商店候选包（`window.AV_STORE_RELEASE=true`）——仅使用真实 `window.tap` 激励视频；保留同意弹窗/隐私面板/广告入口；无测试开关；不暴露调试句柄；无 QA 逃逸口
- 无宿主降级：`window.tap` 缺失时三入口隐藏、0 请求、可完整无广告游玩
- v1.1 归档：`release/taptap-v1.1/ashen-vow-h5-v1.1.zip` 未改动，SHA-256 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`
- 旧归档：`release/taptap-store/ashen-vow-h5-store.zip` 未改动，SHA-256 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`
- 构建：`node scripts/build-taptap-v1.2-package.js --check-archive`
- 验证：`node tests/e2e/store-v12-smoke.js`（本地静态/无宿主/fake window.tap 冒烟）
- 宣传图素材（2026-12-23 整改后）：`assets/banner-4-1920x1080.png`、`assets/square-1440.png`，由 `scripts/capture-v12-store-art.js` + `scripts/build-v12-store-images.js` 生成；主视觉底图 `art/keyart-1920x1080.png`
- 未验证边界：真实 TapTap 宿主填充/时长/onClose/onError/平台广告能力开通需真机与平台侧联调

## 平台发布记录（2026-12-22，owner 授权「发布一下」）

- 上传 H5 包：`h5VersionId=931067`、`h5PackageId=353006`、`artifactId=402699`（239,346 B；`archive_preflight` violations/warnings 空）
- 绑定草稿 `V-20261221-1`（version_id `1549178`）主包位：`916318` → `931067`，`select-package` 返回 `revision=1549178`，`list-packages` 回读 `current_bindings[main]=931067`
- 商店文案更新并回读：`description` / `developer_message` / `promotion_text`（v1.2「爽快远征版」终稿；`stale=[]`）
- 小游戏广告开关：`miniapp_ad_enabled=true`（广告变现 `status=active`、`selected_space_id=1065044`；绑定后读回 `package` 模块 `revision=1549178`）
- 预检：`prepare-review-snapshot` ready；`precheck-review` `blockers=[]`、`warnings=[]`、`preaudit_status=passed`
- 提审：`submit-review` 成功，`audit_id=1549178`、`version_id=1549178`、`status=reviewing`、`release_schedule=immediate`（过审后立即上线）
- 当前版本记录：`V-20261221-1` 审核中；线上仍为 `V-20261221`（v1.1）与 `V-20261220`（旧版）
- 回执：`receipts/README.md` 及同目录 JSON

## 2026-12-23 审核驳回、素材整改与重新提审

- 2026-12-22 22:05 首次提审被驳回（`review_rejected`）：1:1 宣传图含标题外文字「CRIT、45!」；16:9 与 1:1 宣传图排版/审美未达要求（原文与复盘见 `docs/v1.2/19-rejection-and-selfcheck.md`）。
- 整改：用 v1.2 真实实机主视觉底图（第 6 章 Boss 二阶段，隐藏 HUD 且清空飘字/伤害数字）重新排版两张宣传图；OCR 仅识别游戏标题/英文标题。
- 已上传并写回：`banner_4` → assetId 1620872 / `9809990c…`；`square_promo_image` → assetId 1620874 / `92140e19…`（回执 `receipts/upload-banner-v12.json`、`receipts/upload-square-v12.json`、`receipts/save-promo-images-v12.json`）。
- 上线前自检：`node scripts/release-self-check.js` → `pass=15 fail=0`（日志 `receipts/release-self-check.txt`）。
- 重新提审：`submit-review` 成功，`audit_id=1549178`、`status=reviewing`、`release_schedule=immediate`（回执 `receipts/submit-review-2.json`）。
- 当前状态：**审核中**；线上仍为 `V-20261221`（v1.1）与 `V-20261220`（旧版）。

## 2026-12-23 第二次驳回与再次整改（11:15）

- 第二次驳回：1:1 宣传图标题/徽标贴左边缘且 `EMBER VOW` 的 E 被裁切；主视觉使用了角色受击纯白闪白帧；16:9 审美排版仍不达标（原文见 `docs/v1.2/19-rejection-and-selfcheck.md` §5）。
- 整改：重采集无白闪实机主视觉（`art/keyart-1920x1080.png`），修复 1:1 居中排版，重生成 16:9/1:1 宣传图并上传写回：`banner_4` assetId 1622268 / `487cf118…`、`square_promo_image` assetId 1622271 / `65bc6fd9…`；平台素材与本地逐像素一致。
- 自检：`node scripts/release-self-check.js` → `pass=19 fail=0`（新增 OCR 标题相似度容错与贴边/裁切检测，日志 `receipts/release-self-check-3.txt`）。
- 重新提审：`submit-review` 成功，`audit_id=1549178`、`status=reviewing`、`release_schedule=immediate`（回执 `receipts/submit-review-3.json`）。
- 当前状态：**审核中**；线上仍为 `V-20261221`。

## 2026-12-23 第三次驳回与明亮风重做（12:28）

- 第三次驳回仍为 16:9/1:1 宣传图审美排版不达标。复盘对比已过审《消消星球》宣传图：其为明亮米白底（亮度均值约 225、暗像素 0%），我方前三版为深色底（亮度均值约 40、暗像素 42–53%），观感沉闷。
- 重做为明亮暖色编辑推荐风：米白→余烬橙背景 + 圆角相框展示无白闪实机主视觉 + 高对比标题/盾焰徽记；修复 16:9 标题换行问题。
- 上传写回：`banner_4` assetId 1625067 / `dbb57311…`；`square_promo_image` assetId 1625070 / `1c5dd89d…`（回执 `receipts/upload-banner-v12-4.json`、`receipts/upload-square-v12-4.json`、`receipts/save-promo-images-v12-4.json`）。
- 自检增强并运行：`node scripts/release-self-check.js` → `pass=21 fail=0`（新增亮度/暗像素门禁、完整单行标题与贴边检测；日志 `receipts/release-self-check-4.txt`）。
- 重新提审：`submit-review` 成功，`audit_id=1549178`、`status=reviewing`、`release_schedule=immediate`（`receipts/submit-review-4.json`）。当前审核中，线上仍为 `V-20261221`。

## 2026-12-23 第四次驳回与按官方素材规则重做

- 第四次驳回仍为宣传图审美/素材不达标；对照官方 `+ai-image-rules` 发现此前含自造英文翻译「EMBER VOW」/盾形徽记、采用完整截图相框，未按官方“仅准确游戏名 + 真实角色/玩法瞬间主视觉”要求设计。
- 重做：用游戏真实 `AV.PixelArt` 绘制余烬行者 vs 无冠者二阶段 + 余烬斩弧光的原创主视觉（明亮暖色落日/王座剪影背景），仅保留游戏名「余火誓约」，角色完整入画。
- 上传写回：`banner_4` assetId 1629596 / `dff56966…`；`square_promo_image` assetId 1629600 / `9077cfa5…`；官方 `+ai-image-validate` 两张 valid=true。
- 自检新增官方素材规则校验与仅准确游戏名 OCR 门禁，`pass=23 fail=0`（`release-self-check-5.txt`）；重新提审 `submit-review-5.json`（`status=reviewing`）。

## 2026-12-23 第五次驳回与最终主视觉（预审 + 视觉双 Review）

- 第五次驳回仍为宣传图审美不达标。改用 `precheck-review` 的 `PREAUDIT` 具体意见 + Claude 多模态视觉复核双闭环，不再带 `PREAUDIT` 警告提审。
- 最终宣传图：游戏真实像素美术原创合成的王座大殿余烬主视觉（320×180/240×240 像素画布整数倍放大，余烬行者余烬斩 vs 无冠者二阶段；高分辨率宋体金橙标题「余火誓约」；无额外文字/HUD/截图拼贴）。
- 上传写回：`banner_4` assetId 1632048、`square_promo_image` assetId 1632049；`precheck-review` preaudit=passed、Claude 视觉复核 APPROVE、官方校验 valid=true、自检 pass=23 fail=0（`receipts/release-self-check-7.txt`）。
- 重新提审 `submit-review-7.json`（status=reviewing）；回执 `receipts/README.md`。
