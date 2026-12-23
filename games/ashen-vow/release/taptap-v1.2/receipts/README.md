# 《余火誓约》v1.2 平台发布回执（2026-12-22）

- App：TapTap `1187769`《余火誓约》 · developer `590839`（橘星工作室）
- 授权：owner 明确指示「看下最新改动有没有发布上线，没有的话发布一下」
- 工具：`taptap-cli` `2026.12.20`（本机通过 `auth login` 设备授权登录）

## 已执行

1. **上传 v1.2 H5 包**：`upload-h5-package` 成功
   - 文件：`ashen-vow-h5-v1.2.zip`，239,346 B，SHA-256 `8ca79d02a00440c6aff2eb7455411ef8510d69d0a217614d6d72fc17617f3e0c`
   - 结果：`h5VersionId=931067`、`h5PackageId=353006`、`artifactId=402699`；`archive_preflight` violations=[]、warnings=[]
   - 回执：`upload-h5-preview.json`、`upload-h5-package.json`
2. **绑定主包位（草稿 V-20261221-1 / version_id 1549178）**：`select-package` 成功
   - 主包位 `916318` → `931067`；`revision=1549178`
   - 回执：`list-packages-before-bind.json`、`select-package-data.json`、`select-package-preview.json`、`select-package.json`、`list-packages-after-bind.json`
3. **更新商店文案**：`save-changes` 成功（`stale=[]`）
   - 字段：`description` / `developer_message` / `promotion_text`（v1.2「爽快远征版」终稿）
   - 回执：`save-store-copy-v1.2-data.json`、`save-store-copy-preview.json`、`save-store-copy.json`、`module-basic-info-after-save.json`、`module-developer-info-after-save.json`、`module-profile-promotion-after-save.json`
4. **小游戏广告开关**：绑定后读回 `package` 模块 `miniapp_ad_enabled=true`（`revision=1549178`）
   - 回执：`module-package-after-bind.json`、`module-package-after-save.json`
5. **复核与预检**：
   - `prepare-review-snapshot`：`status=ready`、`revision=1549178`、`warnings=[]`
   - `precheck-review`（`{"release_schedule":{"kind":"immediate"}}`）：`blockers=[]`、`warnings=[]`、`preaudit_status=passed`
   - 回执：`prepare-review-snapshot.json`、`precheck-review.json`、`review-release.json`
6. **提交版本审核**：`submit-review` 成功
   - `audit_id=1549178`、`version_id=1549178`、`status=reviewing`、`release_schedule=immediate`
   - 回执：`submit-review-preview.json`、`submit-review.json`、`versions-after-submit.json`、`version-detail-after-submit.json`

## 当前状态与待办

- 草稿 `V-20261221-1`（version_id `1549178`）已进入**审核中**；线上仍为 `V-20261221`（v1.1）与 `V-20261220`（旧版）。
- 待平台审核通过后按 `immediate` 自动上线；上线后需回读确认 `status=online` 并更新项目登记/公告。
- 商店截图/视频仍沿用现有素材（本轮未重拍、未上传；v1.1 同样沿用）；如后续需替换按 `docs/v1.2/12-ops-copy-final.md` §8 执行。
- v1.2 更新公告（社区帖）本轮**未发布**，需 owner 单独授权后按文案终稿发布。

## 2026-12-23 审核驳回与整改回执

- 驳回记录：`version-detail-after-submit.json` / `versions-after-submit.json` 中 `review_rejected`（次日读取回执见本目录 `submit-review-2*`、`version-detail-after-submit-2.json`）；原文见 `docs/v1.2/19-rejection-and-selfcheck.md`。
- 新宣传图上传：`upload-banner-v12-preview.json`、`upload-banner-v12.json`（assetId 1620872）、`upload-square-v12-preview.json`、`upload-square-v12.json`（assetId 1620874）。
- 宣传图写回：`save-promo-images-v12-data.json`、`save-promo-images-v12-preview.json`、`save-promo-images-v12.json`（updated_fields: `banner_4`、`square_promo_image`，`stale=[]`）；回读 `module-assets-after-v12-images.json`。
- 上线前自检：`release-self-check.txt`（`pass=15 fail=0`，含 OCR、平台素材像素一致、历史驳回整改、预检、包体回读）。
- 重新提审：`submit-review-2-preview.json`、`submit-review-2.json`（`audit_id=1549178`、`status=reviewing`、`release_schedule=immediate`）；读回 `versions-after-submit-2.json`、`version-detail-after-submit-2.json`。
- 整改文档：`docs/v1.2/19-rejection-and-selfcheck.md`；自检脚本：`scripts/release-self-check.js` + `scripts/ocr-image.swift`；素材脚本：`scripts/capture-v12-store-art.js`、`scripts/build-v12-store-images.js`。

## 2026-12-23 第二次驳回与整改回执

- 驳回原因读取：`version-detail-after-submit-2.json` 中 `review_rejected`（`updated_time` 1797995704）。
- 新素材：`upload-banner-v12-3.json`（assetId 1622268）、`upload-square-v12-3.json`（assetId 1622271）。
- 写回：`save-promo-images-v12-3-data.json`、`save-promo-images-v12-3-preview.json`、`save-promo-images-v12-3.json`（`stale=[]`）。
- 自检：`release-self-check-3.txt`（`pass=19 fail=0`，新增 OCR 标题相似度容错与贴边/裁切检测）。
- 重新提审：`submit-review-3-preview.json`、`submit-review-3.json`（`status=reviewing`；`versions-after-submit-3.json`、`version-detail-after-submit-3.json`）。

## 2026-12-23 第三次驳回与明亮风重做回执

- 驳回原文读取：`version-detail-after-submit-3.json` 中 `review_rejected`（`updated_time` 1798000080）。
- 新素材：`upload-banner-v12-4.json`（assetId 1625067）、`upload-square-v12-4.json`（assetId 1625070）。
- 写回：`save-promo-images-v12-4-data.json`、`save-promo-images-v12-4-preview.json`、`save-promo-images-v12-4.json`（`stale=[]`）。
- 自检：`release-self-check-4.txt`（`pass=21 fail=0`，新增亮度/暗像素门禁与完整单行标题检查）。
- 重新提审：`submit-review-4-preview.json`、`submit-review-4.json`（`status=reviewing`；`versions-after-submit-4.json`、`version-detail-after-submit-4.json`）。

## 2026-12-23 第四次驳回与按官方素材规则重做

- 第四次驳回仍为宣传图审美/素材不达标；对照官方 `+ai-image-rules` 发现此前含自造英文翻译「EMBER VOW」/盾形徽记、采用完整截图相框，未按官方“仅准确游戏名 + 真实角色/玩法瞬间主视觉”要求设计。
- 重做：用游戏真实 `AV.PixelArt` 绘制余烬行者 vs 无冠者二阶段 + 余烬斩弧光的原创主视觉（明亮暖色落日/王座剪影背景），仅保留游戏名「余火誓约」，角色完整入画。
- 上传写回：`banner_4` assetId 1629596 / `dff56966…`；`square_promo_image` assetId 1629600 / `9077cfa5…`；官方 `+ai-image-validate` 两张 valid=true。
- 自检新增官方素材规则校验与仅准确游戏名 OCR 门禁，`pass=23 fail=0`（`release-self-check-5.txt`）；重新提审 `submit-review-5.json`（`status=reviewing`）。

## 2026-12-23 第五次驳回与最终主视觉回执

- 驳回读取：`version-detail-after-submit-5.json`（`review_rejected` 1798007515）。
- 预审反馈（测试阶段）：`precheck-review` 返回 `PREAUDIT` 警告指出旧模板问题；最终素材重做后 `precheck-review-before-submit-7.json` 为 `preaudit_status=passed`、blockers=[]。
- 新素材上传/写回：`upload-banner-v12-7.json`（assetId 1632048）、`upload-square-v12-7.json`（assetId 1632049）、`save-promo-images-v12-7.json`（`stale=[]`）。
- 官方校验与自检：`ai-image-validate-banner-7.json`、`ai-image-validate-square-7.json`（valid=true）；`release-self-check-7.txt`（pass=23 fail=0）。
- 重新提审：`submit-review-7-preview.json`、`submit-review-7.json`（audit_id=1549178、status=reviewing）；`versions-after-submit-7.json`、`version-detail-after-submit-7.json`。

## 2026-12-23 15:54 双宣传图整改重提

- 15:34 平台再次驳回 Android 两张宣传图；按原生分辨率重绘，保留准确标题和原作角色，使用同一场兵器交锋适配两种画幅。最终视觉复核通过。
- 横图素材 `1633568`、方图 `1633570`；仅更新 `banner_4` 和 `square_promo_image`。平台回读与本地像素一致，原包 `931067` 未变。
- [自检](../review-8/self-check.txt) 23 项通过，预审 passed，没有新增警告或阻塞。[提审回执](../review-8/submission.json) 及[状态回读](../review-8/version-status.json)：`V-20261221-1` 审核中，并非已通过；过审立即上线。
