# 《余火誓约》v1.2 审核驳回复盘与上线前自检（2026-12-23）

## 1. 本次驳回原因（平台原文）

- 驳回版本：草稿 `V-20261221-1`（version_id `1549178`），提交后审核失败（`status=rejected`，日志事件 `review_rejected`，时间戳 `1797948337` = 2026-12-22 22:05:37）。
- 平台原文：

> 1. 您的宣传图（1:1）-android中包含游戏标题以外的文字“CRIT、45!”，请删除该内容，只保留游戏名。
> 2. 您的宣传图（16:9）-android目前暂不符合素材要求，宣传图应在原生高清图片素材的基础上，有清晰可辨识的游戏标题或LOGO以及能稳定传递游戏风格、玩法的元素，并且有符合TapTap标准的审美排版保证宣传图的精美观感，建议参考站内编辑推荐游戏，优化主体呈现、构图排版与整体美术表现。
> 3. 您的宣传图（1:1）-android目前暂不符合素材要求，宣传图应在原生高清图片素材的基础上，有清晰可辨识的游戏标题或LOGO以及能稳定传递游戏风格、玩法的元素，并且有符合TapTap标准的审美排版保证宣传图的精美观感，建议参考站内编辑推荐游戏，优化主体呈现、构图排版与整体美术表现。

- 归结为两类问题：① 1:1 宣传图背景残留游戏内视角/像素文字（`CRIT`、`45!`）；② 16:9 与 1:1 宣传图整体排版/构图未达到编辑推荐级素材要求（旧版为旧主视觉底图 + 大标题，游戏画面主体不突出）。

## 2. 本轮整改（2026-12-23）

- 新增 v1.2 真实画面主视觉采集脚本 `scripts/capture-v12-store-art.js`：
  - 从 v1.2 商店候选包临时注入 QA 句柄，进入第 6 章「无冠王座」Boss 二阶段实机场景；
  - 隐藏全部 HUD/弹窗/教学/触摸控件，**清空 `fx.texts`（伤害数字/飘字）并冻结画面**后截图；
  - 产出 `release/taptap-v1.2/art/keyart-1920x1080.png`（无任何文字）。
- 新增 v1.2 宣传图排版脚本 `scripts/build-v12-store-images.js`：
  - 16:9：1920×1080，以真实实机主视觉满版 + 暖色火光氛围 + 左侧压暗渐变 + 金色像素盾焰徽记 + 游戏标题「余火誓约 / EMBER VOW」；
  - 1:1：1440×1440，使用同一主视觉主体裁切（与 16:9 保持一致），底部渐变 + 同款标题/徽记；
  - 两张图除游戏标题与英文标题外无任何其他文字，无游戏内伤害数字/HUD，非原始截图直出、非拼贴。
- 已上传并写回平台：
  - 16:9 `banner_4`：assetId `1620872` → `https://img-tc.tapimg.com/market/images/9809990c6a81b7c63ac0d9288dff11fe.png`
  - 1:1 `square_promo_image`：assetId `1620874` → `https://img-tc.tapimg.com/market/images/92140e1963923537ada2e054148d6e69.png`
- 重新提审：`submit-review` 成功，`audit_id=1549178`、`status=reviewing`、`release_schedule=immediate`（回执 `release/taptap-v1.2/receipts/submit-review-2.json`）。

## 3. 上线前自检（以后每次提审前必跑）

```bash
cd games/ashen-vow
node scripts/release-self-check.js
# 非 v1.2 版本可覆盖目录：
# RELEASE_DIR=release/taptap-v1.3 node scripts/release-self-check.js
```

脚本检查项（任一失败会返回非 0，必须修复后重跑）：

1. 本地 `assets/banner-4-1920x1080.png`（1920×1080 PNG ≤4MB）与 `assets/square-1440.png`（1440×1440 PNG ≤4MB）规格；
2. macOS Vision OCR：两张宣传图只允许出现「余火誓约」「EMBER VOW」（置信度 ≥0.5 的多余文字直接判失败；像素字体/HUD 残留由干净底图 + OCR 双重拦截）；
3. 读取平台最近 `review_rejected` 原因并打印；若驳回涉及「宣传图/素材」，要求本地宣传图已在驳回后重新生成；
4. 下载平台当前 `banner_4` / `square_promo_image`，与本地素材逐像素比对，防止平台仍是旧素材；
5. `prepare-review-snapshot` + `precheck-review`：`blockers=[]`、除历史 `AUDIT_REJECTED` 提示外无 warnings、`preaudit_status=passed`；
6. 回读 `package` 模块小游戏广告开关与 `list-packages` 主包位绑定。

本轮自检结果：`pass=15 fail=0`，日志 `release/taptap-v1.2/receipts/release-self-check.txt`。

## 4. 必须人工复核项（脚本不能替代）

- 宣传图“审美排版/精美观感”：每版出图后至少人工查看 16:9 与 1:1 成图，确认主体突出、构图完整、风格统一、非标题大字报；不要直接上传未排版截图。
- 宣传图不得出现标题以外的宣传语、标签、数据、HUD、Mock 广告或设备 UI；1:1 主体须与 16:9 一致。
- 素材审核与版本审核是不同环节：提审通过不等于素材/首页推荐通过。


## 5. 第二次驳回与再次整改（2026-12-23 11:15）

- 第二轮提审后平台再次 `review_rejected`，原文：

> 1. 您的宣传图（16:9）-android目前暂不符合素材要求，宣传图应在原生高清图片素材的基础上，有清晰可辨识的游戏标题或LOGO以及能稳定传递游戏风格、玩法的元素，并且有符合TapTap标准的审美排版保证宣传图的精美观感，建议参考站内编辑推荐游戏，优化主体呈现、构图排版与整体美术表现。
> 2. 您的宣传图（1:1）-android中，标题下方的英文“EMBER VOW”最左侧字母“E”被图片左边界裁切导致显示不完整，“余火誓约”与盾形徽标紧贴左边缘，且右侧主视觉直接使用了角色受击纯白闪白帧导致主体细节丢失。请重新调整构图排版并替换为清晰的角色画面，确保标题完整展示。

- 根因：
  1. 1:1 排版 CSS 因多写一个 `}` 导致 `.lockup` 定位规则未生效，标题/徽标落在左上角贴边并被裁切；
  2. 主视觉截图时刚好命中 Boss 受击白闪（`en.hitFlash`/屏幕闪白），角色纯白丢失细节；
  3. 16:9 使用同一张带白闪的底图，画面主体质量不足。
- 整改：
  1. 采集脚本改为无技能命中白闪的干净实机对峙场景，截图前清零 `enemies[].hitFlash/hurtFlash`、`game.flash`，仅保留少量余烬粒子；确认主视觉近白像素占比 0.03%（此前 3.01% 为角色白闪）。
  2. 修复 1:1 排版 CSS：标题/英文/徽标显式居中（`left:0;right:0;margin:0 auto;width:1180px`），标题 4 字与 `EMBER VOW` 左右留白充足、不贴边；OCR 校验标题完整未裁切。
  3. 重新生成并上传：16:9 assetId `1622268` / `487cf118…`；1:1 assetId `1622271` / `65bc6fd9…`；写回后与本地像素一致。
  4. 自检脚本新增 OCR 标题相似度容错（像素风中文标题识别为“余火暂约”时按相似度放行）与标题贴边/裁切检测（bbox x<0.015 或 x+w>0.985 判失败）。
- 自检与重提：`node scripts/release-self-check.js` → `pass=19 fail=0`（`receipts/release-self-check-3.txt`）；`submit-review` 成功，`status=reviewing`（`receipts/submit-review-3.json`）。
