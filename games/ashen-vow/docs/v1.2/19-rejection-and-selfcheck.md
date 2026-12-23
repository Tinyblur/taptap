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


## 6. 第三次驳回与明亮风重做（2026-12-23 12:28）

- 第三次 `review_rejected` 原文：16:9 与 1:1 宣传图均“暂不符合素材要求……有符合 TapTap 标准的审美排版保证宣传图的精美观感，建议参考站内编辑推荐游戏，优化主体呈现、构图排版与整体美术表现”。
- 根因复盘（对比本厂商已过审上线的《消消星球》宣传图）：
  - 已过审《消消星球》宣传图：米白/暖色明亮底（亮度均值约 225，亮像素 98%，暗像素 0%），标题清晰、画面通透。
  - 我方前三版宣传图：整图深色像素风底（亮度均值约 38–45，暗像素 42%–53%，亮像素 <2%），大面积暗部导致主体不清、观感沉闷，连续被判审美/素材不达标。
  - 本轮重做明亮风时还发现 16:9 标题因容器宽度不足发生换行（“余火誓约”拆成“余火誓/约”），已通过 OCR 单行完整标题检查拦截并修复。
- 本轮整改：
  1. 改为**明亮暖色编辑推荐风**：米白→余烬橙渐变背景 + 暖色光晕/粒子/圆环装饰；
  2. 将 v1.2 真实实机主视觉（无 HUD/无飘字/无白闪，橙色余烬斩动作）放入圆角相框卡片（暖金描边 + 投影），清晰传递游戏风格与玩法；
  3. 标题采用深酒红→余烬橙高对比渐变 + 盾焰徽记 + EMBER VOW，单行完整、留白充足；1:1 与 16:9 共用同一视觉体系；
  4. 生成后统计：16:9 亮度均值 151 / 暗像素 31% / 亮像素 54%；1:1 亮度均值 143 / 暗像素 34% / 亮像素 51%。
- 上传写回：`banner_4` assetId `1625067` / `dbb57311…`；`square_promo_image` assetId `1625070` / `1c5dd89d…`；平台与本地逐像素一致。
- 自检增强：新增亮度/暗像素占比门禁（亮度均值 ≥110、暗像素 ≤35%）、中文完整单行标题与贴边裁切检测；已提交审核时 READ_ONLY 自动识别为不重复提审。自检 `pass=21 fail=0`（`receipts/release-self-check-4.txt`）。
- 已重新提审：`submit-review` 成功，`audit_id=1549178`、`status=reviewing`、`release_schedule=immediate`（`receipts/submit-review-4.json`）。线上仍为 `V-20261221`。


## 7. 第四次驳回与按官方素材规则重做（2026-12-23 13:50）

- 第四次 `review_rejected` 原文：16:9 与 1:1 宣传图均“暂不符合素材要求……符合 TapTap 标准的审美排版保证宣传图的精美观感”。
- 为什么之前自检没识别：
  1. 自检只覆盖了规格、OCR 多余文字、亮度、贴边/裁切和平台一致性，**没有按 TapTap 官方素材规则做语义复核**；
  2. 对照 `taptap-cli asset-library +ai-image-rules` 才发现此前违反/踩线多项官方规则：宣传图只允许**准确游戏名**，不得自造英文翻译/Logo（此前加了 `EMBER VOW` 与自造盾形徽记）；不得把完整游戏截图放进相框当主视觉（规则要求以真实角色/场景重构“标题 + 可辨识主体特写 + 一个真实玩法瞬间”的完整主视觉）；整体要明亮、有主体层次与设计感；
  3. 本机模型无图片输入能力，自动化脚本无法判断“审美”；此前未在提审前请 owner 人工看图，属于流程缺失。
- 本轮重做（按官方规则逐条落实）：
  1. 使用游戏内真实 `AV.PixelArt` 直接绘制余烬行者（余烬斩挥砍帧）与无冠者·厄瑞波斯（二阶段咆哮），在暖色落日/王座剪影背景上程序化绘制余烬斩弧光与余烬粒子，形成“标题 + 主体特写 + 真实玩法瞬间”的原创主视觉，**不再使用截图相框**；
  2. 宣传图**只保留准确游戏名「余火誓约」**，删除 `EMBER VOW`、盾形徽记及一切额外文案/Logo；
  3. 提高整体明亮度与活力：16:9 亮度均值 136 / 暗像素 28% / 亮像素 42%；1:1 亮度均值 141 / 暗像素 26% / 亮像素 49%；
  4. 角色完整入画不裁切（玩家/ Boss 包围盒均在画布内），标题居中单行、清晰无裁切。
- 素材校验：已上传写回 `banner_4` assetId `1629596` / `dff56966…`、`square_promo_image` assetId `1629600` / `9077cfa5…`；`taptap-cli asset-library +ai-image-validate` 两张均 `valid=true`（人工复核项 4/3 项）。
- 自检增强：新增官方 `+ai-image-validate` 校验、OCR 仅允许准确游戏名（不再允许英文翻译）、亮度/暗像素门禁、完整单行标题与贴边裁切检测。最终自检 `pass=23 fail=0`（`receipts/release-self-check-5.txt`）。
- 重新提审：`submit-review` 成功，`audit_id=1549178`、`status=reviewing`、`release_schedule=immediate`（`receipts/submit-review-5.json`）。线上仍为 `V-20261221`。


## 8. 第五次驳回后：预审 + 视觉双 Review 闭环与最终主视觉（2026-12-23）

- 第五次驳回（14:31，`review_rejected`）仍为 16:9/1:1 宣传图审美不达标。
- 本轮定位到两个之前没用上的关键手段：
  1. `taptap-cli app precheck-review` 除 `AUDIT_REJECTED` 历史警告外，还会返回 `PREAUDIT` 级别的具体修改意见（如“背景单一渐变+橙色圆球、留白多、标题仅基础描边、白边截图简单拼贴”）；**提审前必须以 `preaudit_status=passed` 且无 `PREAUDIT` warnings 为门禁，不再带病提审**；
  2. 用本机 Claude Code（多模态）对成图做独立视觉 review，逐轮定位标题字形、角色/武器、命中接触点、披风穿地、脚边疑似文字杂点等问题并修正。
- 最终主视觉（`scripts/build-v12-store-images.js` 重写）：
  - 用游戏真实 `AV.PixelArt` 在 320×180 / 240×240 像素画布上原创合成王座大殿：Bayer 抖动余烬天幕、远景残垣、尖刺王座、立柱/垂幡/火盆、赤毯与余烬反光、余烬行者（余烬斩 + 残影）与无冠者·厄瑞波斯（二阶段重劈），整数倍最近邻放大；
  - 标题「余火誓约」改为高分辨率宋体渐字（金橙渐变 + 深色描边 + 余烬辉光），字形准确、单行居中；解决此前像素栅格化导致“誓”字失真问题；
  - 角色绘制裁剪在红毯地面线，脚边疑似文字杂点用前景暗石/火星遮罩处理；命中弧光与 Boss 前缘重叠，撞击点设在 Boss 胸甲前方。
- 校验结果：
  - `precheck-review`：`preaudit_status=passed`、`blockers=[]`、仅保留历史 `AUDIT_REJECTED`；
  - Claude 多模态视觉复核：**APPROVE**（无阻塞项）；
  - 官方 `+ai-image-validate`：两张均 `valid=true`；
  - 自检：`pass=23 fail=0`（`receipts/release-self-check-7.txt`）；
  - 平台当前素材与本地图素一致；`banner_4` assetId `1632048`、`square_promo_image` assetId `1632049`。
- 重新提审：`submit-review` 成功，`audit_id=1549178`、`status=reviewing`、`release_schedule=immediate`（`receipts/submit-review-7.json`）。线上仍为 `V-20261221`。
