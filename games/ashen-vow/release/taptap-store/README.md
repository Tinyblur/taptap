# 《余火誓约》EMBER VOW · TapTap 商店版发布归档与上架记录

> 更新时间：2026-12-21 08:28（Asia/Shanghai）
> 厂商：橘星工作室（developer_id **590839**） · 应用：TapTap **app_id 1187769**（H5，横屏，非关卡）
> 名称：**《余火誓约》EMBER VOW**（曾用工作名《烬誓》ASHEN VOW；因 TapTap 站内同名冲突，2026-12-21 按 owner 决定改名；内部目录/代号 `ashen-vow` 保留）
> 当前状态：**2026-12-21 08:2x CST 已重新提交审核（reviewing），过审后立即上线（immediate）；Android + iOS 发布状态均为“正式上线”**
> 重新提交回执：`audit_id 1540802` / `version_id 1540802`（版本 V-20261220）；预检 `preaudit_status=passed`、`blockers=[]`；资质 4 项全部通过。

## 1. 本次发布包（商店版，无广告）

| 项 | 值 |
|---|---|
| 包体 | `ashen-vow-h5-store.zip`（本目录；**改名整改后的当前包**） |
| 大小 / SHA-256 | 162,936 B / `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962` |
| 顶层结构 | 仅 `ashen-vow/` 一个目录；入口 `ashen-vow/index.html`；共 29 项（见 `build-info.json`） |
| TapTap H5 版本 | **`package_id 908896`**（ready；`is_releasing=false`），已绑定主包位 `main`（expected `{kind:"h5",h5_version_id:"908896"}`） |
| 历史包 | `package_id 906782`（首次提交用，旧名版本；已被 908896 替换，不再绑定主包位） |
| 屏幕方向 | 横屏（`screen_orientation: 0`） |
| 与开发版差别 | 商店版通过 `window.AV_STORE_RELEASE=true` 关闭 Mock 广告与广告 UI：无首次广告同意弹窗、无广告复活/守护按钮、无本地测试广告模拟、无广告数据面板、无 `window.AshenVow` 调试句柄（除非测试注入 `AV_STORE_RELEASE_QA`）；死亡只保留“放弃并回祭坛”；隐私说明为“单机离线、无广告、无内购、不收集个人信息”；玩法/数值与开发版一致 |
| 游戏内标题 | 页面 `<title>`、标题 LOGO、meta、`config.title/titleEn`、credits、main 报错前缀等均已改为 **余火誓约 / EMBER VOW**；无旧名残留（`grep` 运行文件 0 命中） |
| 构建复现 | `cd games/ashen-vow && node scripts/build-store-package.js`（生成 `release/taptap-store/ashen-vow/`、zip、`build-info.json`） |

## 2. 商店素材（全部已更换为新名称版本）

| 素材 | 文件 | 规格/说明 | 当前回执 |
|---|---|---|---|
| 图标 | `assets/icon-512.png` | 512×512 PNG，**纯像素美术图形，无任何文字**（整改审核意见 1） | 新上传已写入 `icon`；回执 `receipts/rename-icon-upload.json` |
| 横版宣传图 | `assets/banner-4-1920x1080.png` | 1920×1080 PNG，干净主视觉 + 仅“余火誓约 / EMBER VOW”标题与装饰，无额外文案/HUD/伤害数字 | 新上传已写入 `banner_4`；`receipts/rename-banner-upload.json` |
| 1:1 宣传图 | `assets/square-1440.png` | 1440×1440 PNG，仅新标题/LOGO | 新上传已写入 `square_promo_image`；`receipts/rename-square-upload.json` |
| 游戏截图（6 张） | `screenshots/store-01-title.png` … `store-06-victory.png` | 1920×1080 PNG，新商店版真实画面（标题已为新名；余烬斩/天陨/Boss P1/P2/胜利） | 已整体替换并写入 `screenshots`；`receipts/rename-shot1..6-upload.json` |
| 实机录屏 | `assets/gameplay-demo-1280x720.mp4` | 20.5s，1280×720，H.264，无声/无字幕/无设备 UI；新标题画面 + 真实战斗/Boss/胜利 | 已上传 **videoId 6299798** 并写入 `gameplay_demo_video`；`receipts/rename-video-upload.json` |
| 主视觉底图 | `art/art-boss-*.png` | 隐藏 HUD 的真实游戏画面（过程素材） | 非商店字段 |

- 生成脚本：`scripts/capture-store-art.js`（无 HUD 主视觉底图）→ `scripts/build-store-images.js`（图标/宣传图/方图）→ `scripts/build-store-package.js`（商店包）→ `scripts/capture-store-shots.js`（真实截图）→ `scripts/record-gameplay-demo.js` + `scripts/encode-demo.swift`（实机视频）。
- 全部素材基于游戏自身程序化像素画面与真实运行，无第三方版权素材。

## 3. 商店资料（已写入并回读，`revision 1540802`）

- 名称：**余火誓约**（`basic-info.title`，英文副标 EMBER VOW）；类型：**动作**；开发者/发行商：橘星工作室。
- 简介：`《余火誓约》是一款横屏像素魂类动作 H5 单机游戏…`（全文见 `store-copy.md`）；开发者的话已同步新名；首页推荐素材 `BANNER_4`，首页推荐语 `横屏像素动作，弹反与四式战技讨伐无冠者`。
- 发布设置：`release_schedule={"kind":"immediate"}`；Android `4 正式上线`、iOS `0 正式上线`；`app_platforms=["MOBILE"]`；未开启 PC 分发。
- 说明：`app +list` 展示名在审核通过前仍可能返回创建期占位名（「橘星工作室」的游戏）；开发者中心页面标题、商店资料字段与商店预览均已读回为“余火誓约”。以审核上线后的商店页为准。

## 4. 资质与审核记录

| 项 | 状态（截至 2026-12-21 00:30） | 回执/证据 |
|---|---|---|
| 资质总览 | **全部资质已通过：4 项**（开发者中心页面）；`qualification get-assessment` 显示 required 项均 `approved` | `receipts/rename-qualification-assessment.json` |
| H5 隐私声明（不处理个人信息） | **已批准**（`review_state=approved`, `effective_state=no_processing`） | `receipts/privacy-*.json`、`receipts/rename-privacy-progress.json` |
| AI 接入声明（不提供 AIGC 服务，适用 H5） | **已批准** | `receipts/ai-declaration-*.json` |
| 适龄分级 | **12+，已批准** | `receipts/age-grade-*.json` |
| 其他（H5 备案/ICP/软著/版号/防沉迷） | 标记为非必填/小游戏域或可选项；本次未办理；如平台后续要求再补 | — |
| 内容预检（改名后） | `preaudit_status=passed`，`blockers=[]`；仅回显历史驳回记录作为 warning | `receipts/rename-precheck-review.json` |
| 整版资料审核 | **已重新提交，审核中**（`status=reviewing`，audit_id/version 1540802，2026-12-21 08:2x CST） | `receipts/rename-submit-review.json`；提交后 `app +list` 状态“发布审核中” |

## 5. 首次提交与驳回整改时间线

1. 2026-12-20 23:4x：通过 computer use 在 TapTap 开发者中心创建草稿 app **1187769**，确认发布计划（Android+iOS、无联网、无内购、无 IP/代理、无 AI 服务）；随后补存 H5 类型声明、网页上传 H5 包 **906782**、绑定主包位、写入资料与素材/视频。
2. 2026-12-21 00:02：首次提交审核（旧名《烬誓》，audit/version 1540802），设置 immediate、Android/iOS 正式上线；H5 隐私/AI 声明/适龄 12+ 资质均审核通过。
3. 2026-12-21 审核驳回，反馈原文（computer use 读取）：
   - **1. 游戏图标请勿添加与游戏内容无关文字，请删除多余文字。**
   - **2. 站内已有同名游戏【烬誓】，请修改游戏标题以及相关素材后重新提交审核。**
   - 同名检索：TapTap 已有卡牌构筑游戏《烬誓》及《烬誓远征》《龙烬誓约》《暗黑刷宝：烬誓》等；候选“余火誓约”“无冠之烬”无同名游戏。
4. 2026-12-21 owner 选定新名 **《余火誓约》EMBER VOW**。整改完成：
   - 游戏内标题/LOGO/meta/config/credits 改为新名；CSS LOGO 尺寸按 4 字标题适配（1920×1080 / 844×390 实测不溢出）。
   - 图标改为**纯图形无文字**；宣传图/方图重新排版（只保留新标题/英文标题，无额外文案、无 HUD、无伤害数值）；6 张截图与实机视频全部用新商店版重新采集/录制。
   - 新 H5 商店包：`ashen-vow-h5-store.zip`，162,936 B，SHA-256 `95018b24…f962`，package_id **908896**；已绑定主包位替换旧包 906782。
   - 商店标题/简介/开发者的话/图标/宣传图/方图/截图/视频全部替换并回读（`revision 1540802`）。
   - 预检 `preaudit_status=passed`、`blockers=[]`；**2026-12-21 08:2x CST 再次提交审核**（同版本 1540802），状态 `reviewing`。

## 6. 验收与待办

- 商店版验收：`node tests/e2e/store-smoke.js` → **19/19 checks 通过**（正式包无 QA 句柄/无同意弹窗/无广告/可直接开局；死亡只可回祭坛；无外网；无异常）；开发版回归：单测 **183/183**、模拟通关 `victory=true`（0 deaths、0 adRevives）、`tests/e2e/ad-flows.js all` **78/78 checks**；标题 LOGO 布局实测 1920×1080 与 844×390 均在标题区/视口内（cn 宽 389/181px）。
- **待办**：等待平台审核结果；若通过则按 immediate 自动上线并回读公开商店页 `https://www.taptap.cn/app/1187769`；若再次驳回，按新反馈继续整改。
- 风险/说明：`app +list` 审核通过前显示占位名；“无版号游戏以试玩形式提供、页面展示【测试】标签”（开发者中心提示）；名称/LOGO 尚未做官方商标核验；首版商店包无广告（真实 TapTap 激励广告 SDK 待后续版本）；未做真机/真人试玩；《消消星球》app 1182353 不受影响。

## 7. 回执文件（`receipts/`）

首次提审：`submit-review.json`、`precheck-review-final.json`、`prepare-review-snapshot.json`、`save-store-*-fields.json`、`upload-video.json`、`privacy-*.json`、`ai-declaration-*.json`、`age-grade-*.json`、`qualification-*.json`、`upload-h5-package-error-before-type-declaration.json`、`save-h5-package-type.json`、`select-package-main.json` 等。  
驳回记录：`rejection-feedback-and-name-search.md`。  
改名整改与重提：`rename-*-upload.json`、`rename-save-store-fields.json`、`rename-upload-h5-package.json`、`rename-select-package-main.json`、`rename-precheck-review.json`、`rename-prepare-review-snapshot.json`、`rename-submit-review.json`、`rename-readiness-after-submit.json`、`rename-qualification-assessment.json`、`rename-privacy-progress.json`、`rename-basic-info-readback.json`、`rename-assets-readback.json`、`changes.json`、`store-copy.md`。

> 工具说明：创建应用、签署平台协议、首次 H5 上传、驳回反馈读取与同名检索使用 **computer use** 操作 Chrome 中的 TapTap 开发者中心/官网；资料保存、素材/视频上传、资质、预检与提审使用同一账号的 TapTap 官方 CLI，所有回执已归档。
