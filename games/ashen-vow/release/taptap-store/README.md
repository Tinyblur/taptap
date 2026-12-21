# 《烬誓》ASHEN VOW · TapTap 商店版发布归档与上架记录

> 更新时间：2026-12-21 00:05（Asia/Shanghai）
> 厂商：橘星工作室（developer_id **590839**） · 应用：TapTap **app_id 1187769**（H5，横屏，非关卡）
> 当前状态：**审核未通过（2026-12-21 审核驳回），待修改标题/图标及相关素材后重新提交**；详见 §7 与 `receipts/rejection-feedback-and-name-search.md`
> 提交回执：`audit_id 1540802` / `version_id 1540802`（版本 V-20261220），提交时间约 2026-12-21 00:02 CST；平台审核通常 1–3 个工作日。

## 1. 本次发布包（商店版，无广告）

| 项 | 值 |
|---|---|
| 包体 | `ashen-vow-h5-store.zip`（本目录） |
| 大小 / SHA-256 | 162,894 B / `828a1a3e4bbe74c48eaca02b6b0efd51c70d177ed4afae2e224bbfd3053821bb` |
| 顶层结构 | 仅 `ashen-vow/` 一个目录；入口 `ashen-vow/index.html`；共 29 项（见 `build-info.json`） |
| 屏幕方向 | 横屏（网页上传时选择“横屏”，TapTap `list-h5-packages` 返回 `screen_orientation: 0`） |
| TapTap H5 版本 | `package_id 906782`（ready；`is_releasing=false`），已绑定主包位 `main`（expected `{kind:"h5", h5_version_id:"906782"}`，revision 1540802） |
| 上传方式 | 通过 **computer use 在 TapTap 开发者中心**上传（文件选择器 → 解析 → 创建版本）；此前 CLI 因创建时类型声明缺失被拒，已按官方恢复流程补存 `h5` 声明，且网页上传后声明与矩阵一致 |
| 与开发版差别 | 商店版通过 `window.AV_STORE_RELEASE=true` 关闭 Mock 广告与广告 UI：无首次广告同意弹窗、无广告复活/守护按钮、无本地测试广告模拟、无广告数据面板、无 `window.AshenVow` 调试句柄（除非测试注入 `AV_STORE_RELEASE_QA`）；死亡只保留“放弃并回祭坛”；隐私说明改为“单机离线、无广告、无内购、不收集个人信息”；玩法/数值/内容与开发版一致 |
| 复现构建 | `cd games/ashen-vow && node scripts/build-store-package.js`（输出本目录 `ashen-vow/` 与 zip，并写 `build-info.json`） |

### 商店版测试
- `node tests/e2e/store-smoke.js`：**19/19 checks 通过**（正式包无 `window.AshenVow`、无同意弹窗、无广告文案、无外网、可直接开局；临时注入 QA 句柄后验证：无广告服务/无广告事件、隐私与设置隐藏广告项、死亡时只可出现“放弃并回祭坛”、回祭坛正常、无异常）。
- 开发版回归（商店模式开关未开启）：`node --test tests/unit/*.test.js` 183/183；`node tests/qa/sim-playthrough.js` victory=true；`run-e2e.js` 28/28、396/396（见 `docs/06`）。
- 注意：商店正式包不暴露 QA 句柄；`store-smoke` 的深度断言使用临时副本注入 `AV_STORE_RELEASE_QA`，正式包只验证了可见行为与句柄不存在。未做真机验证。

## 2. 商店素材

| 素材 | 文件 | 规格 | 上传/写入回执 |
|---|---|---|---|
| 图标 | `assets/icon-512.png` | 512×512 PNG，220KB | 已写入 `icon`（`app get-module` 回读） |
| 横版宣传图 | `assets/banner-4-1920x1080.png` | 1920×1080 PNG，1.10MB，无 HUD/无伤害数字、仅“烬誓 / ASHEN VOW”标题与装饰 | 已写入 `banner_4`；**第 3 版**（前两版预检被拒：额外文案 → 复用实机 UI；最终通过） |
| 1:1 宣传图 | `assets/square-1440.png` | 1440×1440 PNG，1.10MB，仅标题/LOGO | 已写入 `square_promo_image`；第 2 版通过预检 |
| 游戏截图 | `screenshots/store-01-title.png` … `store-06-victory.png`（6 张） | 1920×1080 PNG，真实商店版画面（标题/余烬斩/天陨/Boss P1/Boss P2/胜利） | 已写入 `screenshots`（数组 6 张） |
| 实机录屏 | `assets/gameplay-demo-1280x720.mp4` | 20.4s，1280×720，H.264，无声/无字幕/无设备 UI；真实商店版画面（标题→回廊战斗→长桥→无冠者 P1→P2→胜利） | 已上传 `videoId 6297992`，已写入 `gameplay_demo_video` |
| 主视觉底图（过程素材） | `art/art-boss-*.png` | 隐藏 HUD 的真实游戏画面，用于制作宣传图 | 非商店字段素材 |

- 生成脚本（可复现）：`scripts/capture-store-shots.js`（真实截图）→ `scripts/capture-store-art.js`（无 HUD 主视觉底图）→ `scripts/build-store-images.js`（图标/宣传图排版）→ `scripts/build-store-package.js`（商店包）；实机视频：`scripts/record-gameplay-demo.js` + `scripts/encode-demo.swift`。
- 素材制作全部基于游戏自身程序化像素画面与真实运行；无用第三方版权素材；宣传图文字按平台预检意见精简为只保留标题/LOGO。

## 3. 商店资料（已写入并回读，`revision 1540802`）

- 名称：**烬誓**（`basic-info.title`）；类型：**动作**（`category=action`）；开发者/发行商：橘星工作室。
- 首页推荐素材：`promotion_material_type=BANNER_4`（宣传图）；首页推荐语：`横屏像素动作，弹反与四式战技讨伐无冠者`（19 字，≤25）。
- 简介/开发者的话/截图等完整文案见本目录 [`store-copy.md`](store-copy.md)。
- 发布设置：`release_schedule={"kind":"immediate"}`（过审后立即上线）；Android 发布状态 `4 正式上线`、iOS 发布状态 `0 正式上线`；`app_platforms=["MOBILE"]`。**未开启 PC 分发**。
- 说明：`app +list` 的展示标题在审核通过前可能仍返回创建期占位名（「橘星工作室」的游戏）；`app get-module basic-info` 与开发者中心资料页字段已读回为“烬誓”。以审核上线后的商店页为准。

## 4. 资质与审核记录

| 项 | 提交/状态（截至 2026-12-21 00:05） | 回执/证据 |
|---|---|---|
| 游戏玩法事实（资质判断） | 已保存：H5、无需联网、无内购、无 AI 接入/生成服务、无 IP/代理、正式上线意图；`unknown_facts=[]` | `qualification save-draft`（facts） |
| H5 隐私声明（“不处理个人信息”） | **已批准**（`privacy review_state=approved`, `effective_state=no_processing`）；audit_id 39832 | 草稿保存 → 隐私扫描（package 906782，`state_analyzed`，report_key 252081…）→ 提交审核 → 回读 approved |
| AI 接入声明（不提供 AIGC 服务，适用 H5） | 已保存并提交，**审核中**（audit_id 530385 本轮资质审核内） | 不提供 AIGC 服务、无证明文件；`aigc_qualification.package_types=["h5"]`；回读 `has_saved_material=true` |
| 适龄分级 | **12+**，已保存并提交，**审核中** | `save-age-grade` → `submit-age-grade`（audit_id 530385 本轮审核） |
| 非关卡 H5 游戏备案 / 游戏自身 ICP / 软件著作权 / 版号 / 防沉迷 | 非必填（assessment 标记 optional/unknown 或小游戏材料域）；本次未办理 | 若平台审核要求补办，按后台/CLI 指南后续处理；不冒称已完成 |
| 内容预检（precheck） | `preaudit_status=passed`，`blockers=[]`；仅提醒 AI 声明/适龄在审 | `receipts/precheck-review-final.json` |
| 整版资料审核 | **已提交，审核中**（`status=reviewing`，audit_id/version 1540802） | `receipts/submit-review.json`；提交后 `app list-versions` 显示 V-20261220 审核中 |

### 发布操作时间线（实际）
1. 2026-12-20 23:4x 通过 **computer use** 在 TapTap 开发者中心“添加游戏”创建草稿（app **1187769**），确认发布计划（Android+iOS / 无联网 / 无内购 / 无 IP / 无 AI 服务）。创建时 AI 流程未保存 H5 包体类型声明。
2. 生成商店版 H5 包（单层 `ashen-vow/`、无广告）、测试、生成商店素材与实机视频；上传图标/宣传图/截图/视频。
3. 通过 `qualification save-draft` 补存 H5 类型声明；在开发者中心用 **computer use** 接受《TapTap 小游戏开发者协议》并上传 H5 包 → 创建 H5 版本 **906782**；读回 `available_package_types=["h5"]`、声明冲突消除；绑定主包位。
4. 写入名称/动作类型/简介/开发者的话/推荐语/图标/宣传图/方图/6 张截图/视频；生成快照并预检。
5. 预检三次针对宣传图的要求：① 去掉额外文案；② 去掉实机 UI/HUD；③ 去掉伤害数字并做排版设计。最终 `preaudit_status=passed`。
6. 保存资质事实、AI 声明、适龄 12+ 并提交；保存“不处理个人信息”隐私草稿、完成隐私扫描（包体 906782，state_analyzed）并提交隐私审核（后获批）。
7. 2026-12-21 00:02 提交整版审核（immediate）；回执 `status=reviewing`。

## 5. 上线后待办 / 风险（如实记录）

- **开发者中心页面核对（computer use，提交后）**：版本发布页显示版本号 `V-20261220`、当前状态“审核中”、必填完成度“完成 / 可提审”、发布设置“过审后立即发布”、Android 与 iOS 均为“正式上线”；所需资质 2 项通过、2 项审核中（AI 接入声明、游戏适龄分级）。页面提示：**“当前为无版号游戏，正式上线将以试玩形式提供，页面上将展示【测试】标签”**。

- **审核结果未出**：截至本文件落盘为 `reviewing`；不声称已通过或已上线。若被驳回，需按平台意见修改后重新提交；若通过，平台按 immediate 自动上线，需回读 `list-versions`、`app +list` 与公开商店页 `https://www.taptap.cn/app/1187769` 确认。
- 名称/LOGO 商标与平台同名检索未做正式官方核验；如审核提出名称问题需准备备选名。
- 首版商店包不含广告（无真实 TapTap 激励广告 SDK）；后续接入需遵守平台广告/隐私/未成年人规则并重新提审，且不得回退 Mock。
- 商店版未做真机测试/真人试玩；性能证据为 headless Chrome。
- 法务/隐私文本为项目内起草（本版本商店包隐私说明为本地离线/不处理个人信息）；如平台或法规要求正式隐私政策链接/备案，按后台提示补充。
- 已发布旧游戏《消消星球》（app 1182353）未受本次发布影响，其运营/活动冻结状态不变。

## 6. 回执文件（`receipts/`）

`submit-review.json`、`precheck-review-final.json`、`prepare-review-snapshot.json`、`upload-h5-package-error-before-type-declaration.json`、`save-h5-package-type.json`、`select-package-main.json`、`save-store-text-fields.json`、`save-store-image-fields.json`、`save-promo-keyart-v1.json`、`save-banner-keyart-v2.json`、`upload-video.json`、`save-video-field.json`、`save-distribution-flags.json`、`privacy-save-no-processing-draft.json`、`privacy-scan.json`、`privacy-submit-review.json`、`ai-declaration-save.json`、`ai-declaration-submit.json`、`age-grade-save.json`、`age-grade-submit.json`、`qualification-assessment-before-submit.json`、`readiness-before-submit.json`。

> 模型与工具：本次发布由主控（deepseek-v4.1-flash）执行；页面创建/协议/上传 H5 包使用 computer use（Chrome 后台操作 TapTap 开发者中心），其余字段/资质/回执使用 TapTap 官方 CLI（同一 590839 账号授权）。


## 7. 审核驳回与整改记录（2026-12-21 追加）

- 开发者中心（computer use 读取）显示版本 `V-20261220` 状态为 **审核失败 / 审核未通过**；页面“所需资质”显示 **全部资质已通过：4 项**（H5 隐私、AI 接入声明、适龄 12+ 等）。
- 审核反馈原文：
  1. **游戏图标请勿添加与游戏内容无关文字，请删除多余文字。**
  2. **站内已有同名游戏【烬誓】，请修改游戏标题以及相关素材后重新提交审核。**
- 同名情况：TapTap 已有卡牌构筑游戏《烬誓》，以及《烬誓远征》《龙烬誓约》《暗黑刷宝：烬誓》等近似结果；“烬誓”不能继续使用。候选检索：“余火誓约”无同名游戏（首选候选），“无冠之烬”无同名游戏（备选；与《无冕之烬》相近需评估）。
- 待整改（需 owner 确认新名称后执行）：改游戏标题与简介中的名称；重做无文字纯图形图标；重做宣传图/方图（只含新标题 LOGO、无多余文字）；修改游戏内标题/LOGO/页脚与元信息；重建 H5 商店包并上传新版本；重录/更新视频与截图（画面出现旧名/旧图标的部分）；重新预检并提交审核；如平台要求则重新扫描隐私（新 H5 包）。
- 当前未再次提交；应用 1187769 维持审核未通过状态。
