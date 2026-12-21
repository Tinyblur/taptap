# 《余火誓约》v1.1 平台发布回执（2026-12-21）

- App：TapTap `1187769`《余火誓约》 · developer `590839`（橘星工作室）
- 线上版本（核对时）：`V-20261220`（无广告旧版，status=online）
- 草稿版本：`V-20261221`（version_id `1547388`）

## 本轮已执行（owner 授权「把今天的余火誓约最新版本推送上线」）

1. **上传 v1.1 H5 包**：`upload-h5-package` 成功
   - 文件：`games/ashen-vow/release/taptap-v1.1/ashen-vow-h5-v1.1.zip`
   - 大小 186,987 B，SHA-256 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`
   - 结果：`h5VersionId=916318`、`h5PackageId=346067`、`artifactId=395063`、29 项、无预检违规
   - 回执：`upload-h5-preview.json`、`upload-h5-package.json`
2. **绑定主包位（草稿 V-20261221）**：`select-package` 成功
   - 主包位 `908896` → `916318`；`revision=1547388`
   - 回执：`list-packages-before-bind.json`、`select-package-preview.json`、`select-package.json`、`list-packages-after-bind.json`
3. **小游戏备案（H5 游戏备案）**：已保存并提交审核
   - `filing_id=46899`、`version_id=916318`、`scene=filing_scene_h5_game`
   - 提交后：`review_state=status_pending_review`、`filing_state=filing_status_pending`（等待平台审核）
   - 回执：`filing-progress-before.json`、`filing-save-preview.json`、`filing-save.json`、`filing-progress-after-save.json`、`filing-submit-preview.json`、`filing-submit.json`、`filing-progress-after-submit.json`
4. **激励计划**：后台页面已显示「已签约」（2026-12-21）；开发者认证、收款信息已完成
5. **广告变现**：`game-service ad-config get` 仍为 `inactive / NOT_ENABLED`、`ad_spaces=[]`；广告变现页显示仅剩「小游戏备案未通过」1 项待完成，「开通广告变现」按钮禁用（备案审核中，待通过后开通）
6. **草稿预检**（`app +readiness --with-precheck`）：唯一阻塞 `MINIAPP_AD_CHOICE_REQUIRED`（小游戏广告开关当前仅可选 false，因广告变现未开通；暂无法开启，指引前往广告变现）；其他提交条件通过（隐私声明 `no_processing` approved、AI 声明/适龄已通过、preaudit passed、过审后立即发布）
   - 回执：`readiness-precheck.json`
7. **隐私声明**：仍为已批准的「不处理个人信息（no_processing）」；对比已上线广告版《消消星球》app 1182353 的平台隐私声明同为 `no_processing` approved，未做变更。

## 尚未执行（等待）

- 小游戏备案审核通过（`filing_id=46899` 审核中）
- 备案通过后：开通广告变现 → 在草稿选择小游戏广告开启（`miniapp_ad_enabled=true`）→ 更新商店 v1.1 文案/截图/视频 → 预检 → 提交版本审核（过审后立即上线）
- 视频/截图仍为 v1 旧素材；商店简介/开发者的话/推荐语仍为 v1 口径（待与广告开关/版本提交一并更新）
- 本轮未提交游戏版本审核；线上 `V-20261220` 保持不变。

## 2026-12-21 19:2x 后续进展（已提交审核）

- owner 完成激励计划签约并开通广告变现；`game-service ad-config get` 返回 `status=active`、`selected_space_id=1065044`（横屏）、`ad_spaces=[1065044,1065042]`（回执 `ad-config-enabled.json`）。
- 草稿 `V-20261221`（version_id `1547388`）小游戏广告开关已保存为 **开启**（`miniapp_ad_enabled=true`；回执 `module-package-after-ad-switch.json`）。
- 商店 v1.1 文案已保存并回读：游戏简介（六式战技/摇杆/5 项爽感/广告披露）、开发者的话、首页推荐语「横屏像素动作，摇杆六式战技讨伐无冠者」；回执 `save-store-copy.json`（`updated_fields` 3 项，stale=[]）。
- `app precheck-review`：`blockers=[]`、`warnings=[]`、`preaudit_status=passed`（回执 `precheck-review.json`）。
- **`app submit-review` 成功**：`audit_id=1547388`、`version_id=1547388`、`status=reviewing`、`release_schedule=immediate`（过审后立即上线）；回执 `submit-review.json`、`versions-after-submit.json`、`version-detail-after-submit.json`。
- 当前线上仍为 `V-20261220`（无广告旧版），新版本 `V-20261221` 审核中；小游戏备案 `filing_id=46899` 仍 `status_pending_review`（不阻塞本次提审，继续等待平台审核）。
- 截图/视频未重拍（沿用现有 store 素材；预检已通过）；平台隐私声明保持 `no_processing` approved（与已上线广告版《消消星球》实际口径一致）；游戏内隐私政策 v1.0 已含 TapTap 激励视频说明。
