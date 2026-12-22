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
