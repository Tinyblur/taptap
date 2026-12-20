# R-405 平台侧材料与留证汇总（运营侧，2026-12-20）

> 用途：交法务合规专员 / QA测试工程师 作为 R-405（v1.1.5 含 TapTap 激励视频广告）R3/R5/R6/AD-42/AD-50/AD-52 的平台侧核对材料与缺口清单。
> 说明：以下均为截至 2026-12-20 20:55 (+08:00) 的只读查询与官方公开文档；**不包含任何未经平台返回或后台确认的推断**。需要开发者中心后台/平台书面确认才能闭环的项目在 §三 明列。

## 一、应用与广告能力状态（CLI 只读快照）

### 1.1 广告资格与广告位（`game-service ad-config get`）

- 查询命令：`taptap-cli game-service ad-config get --dev-id 590839 --app-id 1182353`
- 查询时间：2026-12-20T20:45:13+0800（原样快照见 `docs/ops/r405-ad-config-2026-12-20.json`）
- 返回结果：
  - `status = "active"`
  - `app_id = 1182353`，`screen_orientation = 1`（竖屏）
  - `ad_spaces = [{space_id:"1065044", screen_orientation:0 横屏}, {space_id:"1065042", screen_orientation:1 竖屏}]`
  - `selected_space_id = "1065042"`（与游戏竖屏方向匹配；本作竖屏优先 1065042）
- 结论：广告能力已开通 active，可用广告位为竖屏 1065042 / 横屏 1065044，平台默认选中 1065042。
- 限制：CLI 只返回广告资格与可用广告位，**不返回**「正式广告位提审/审批记录」「审核状态」「开通/审批时间戳」。正式广告位提审/审批记录与后台截图仍需平台后台确认（AD-42）。

### 1.2 测试包 / 开发版与自测入口

- 开发版包体（`package-management list-h5-packages`）：`package_id/version_id = 904131`（`h5PackageId=340279`，`artifactId=388657`），文件 `taptap-v11.5-ads-test.zip`，883,223 B，152 项，竖屏（`screen_orientation=1`），`is_releasing=false`，未绑定主包体；线上主包仍为 `893651`（V-20261219-1）。
- 上传任务 `taptap-cli task +get 8ea7e6ef-cd81-4b92-a4eb-4ababa353001`：`phase=completed`，`fileSha256=08e9c8519807e61617b9021707f5547b695d91c4bdd6975c2e093d66329a8036`（与研发测试包一致），预检 `entry_count=152`、`entrypoint=xiaoxiaoxingqiu/index.html`、violations=[]。
- 自测二维码 URL（`get-test-qr-code`）：`https://www.taptap.cn/qrcode/miniapp?id=tapmcerthw0jyqgapf&type=develop&version_id=904131`
- 自测二维码 PNG：`/Users/tinyblur/orca/projects/taptap/dist/r405-dev-904131-qr.png`（512×512，由 `taptap-cli test-qr-code` 生成）
- 自测用户白名单（`+test-users status` / `list-mini-app-test-users`）：`mini-app` 0/90、`leaderboard` 0、`achievement` 未开通、`iap` 未激活；游戏无账号体系。官方文档：开发者账号默认拥有测试权限，其他 TapTap 账号需在「包体管理 → 设置自测用户」添加。

### 1.3 版本/隐私声明现状（只读）

- `app list-versions`：仅两条线上版本 `V-20261219`、`V-20261219-1`（均已上线）；暂无新草稿/新版本。
- `app +readiness`：隐私合规（独立隐私声明）当前生效为「不处理个人信息」声明，已通过审核；H5 独立隐私声明进度 `effective_state=no_processing`、`review_state=approved`、`personal_data_count=0`、`sdk_count=0`。
- `app get-mini-app-info`：`package_type=h5`，`miniapp_id=tapmcerthw0jyqgapf`，线上简介为 v1.4 旧口径（含「无广告」「零外网通信」「零权限」等，随 v1.5 上线替换）。

## 二、官方公开文档/协议依据（R3/R5/R6/AD-42/AD-50/AD-52）

> 以下均为 TapTap 官方域名页面（tapTap.cn / developer.taptap.cn）2026-12-20 抓取/核对；平台协议以页面公布版本为准，具体签署版本（如激励计划协议）仍需后台留档。

1. **广告接入流程**（官方运营文档）
   https://developer.taptap.cn/minigameapidoc/tap-operation/operation/monetization-operation/IAA/ads-guides/
   要点：H5 小游戏走开发者中心「你的游戏 → 商店 → 小游戏广告」申请开通，代码无需 `adUnitId`；开发/测试阶段使用测试广告位或测试工具验证加载、展示、关闭发奖与失败兜底，切勿对正式广告位频繁自刷；第三步「在广告平台提交正式广告位审核，并在 TapTap 开发者中心提交游戏版本审核」；核对广告触发点需符合小游戏广告审核规范。
2. **IAA 广告变现**（官方快速入门）
   https://developer.taptap.cn/minigameapidoc/quick-start/monetization/IAA-game/
   要点：H5/PC/UrhoX 等支持激励视频（H5 不支持 Banner/插屏/原生模板）；TapTap 制造与 H5 走开发者中心后台接入；聚合由 Dirichlet 承接（已支持穿山甲、优量汇等主流广告网络）；结算规则（0 分成、每月 28 日更新上月、100 元起提、约 7 工作日到账）；红线：主动点击、看完立即发奖、未看完不发奖、加载失败平滑跳过不卡流程。
3. **广告变现开发指南**（官方开发文档）
   https://developer.taptap.cn/minigameapidoc/dev/tutorial/open-capabilities/ad/ad/
   要点：广告创建/回调/错误码；Android/PC 与 iOS 错误字段差异（`Number(err.errCode ?? err.errno)`）；H5/PC 仅支持激励视频。
4. **小游戏广告审核规范**（官方运营规范）
   https://developer.taptap.cn/minigameapidoc/tap-operation/operation-standards/minigame-ad-policy/
   要点：激励视频须用户在需要复活/解锁/获道具等场景由用户选择观看，展示前必须说明规则与奖励；首次启动 60 秒内或 1 个关卡内不设置任何广告展示；120 秒/3 关内强制中断全屏广告限制（本作无插屏/Banner）。
5. **Dirichlet 广告联盟介绍**（官方运营文档）
   https://developer.taptap.cn/minigameapidoc/tap-operation/operation/monetization-operation/IAA/dirichlet-intro/
   要点：Dirichlet 聚合多个广告平台，采用 Bidding + Waterfall；目前已支持广告平台：穿山甲（csjplatform.com）、优量汇（adnet.qq.com），后续将支持更多；宣称严格筛选游戏直投客户与素材、不存在 p2p/贷款/交友等低俗广告，并可屏蔽指定类型广告素材。
6. **真机与 PC 调试**（官方开发支持）
   https://developer.taptap.cn/minigameapidoc/dev/dev-support/debugging/
   要点：TapTap 小游戏支持 TapTap Android 2.83.0+/iOS 4.55.0+ 扫码自测；PC 端（Windows/macOS）TapTap PC 客户端支持开发版自测与联调；自测账号在开发者中心「商店 → 小游戏管理 → 包体管理 → 设置自测用户」添加；PC 端仅支持激励视频；开发者账号默认有测试权限。
7. **小游戏包体上传与自测**（官方 CLI 指南）
   https://developer.taptap.cn/minigameapidoc/dev/engine/cli-guide/package-upload/
   要点：H5 小游戏通过 H5 包体管理上传静态产物并查询自测入口；获取开发版自测入口后可用 TapTap 手机端扫码或 PC 端开发入口体验。
8. **TapTap 平台小游戏开发者协议**（更新/生效 2026-09-17）
   https://developer.taptap.cn/minigameapidoc/tap-operation/platform/development-agreement/
   要点：4.6 开发者应以自身名义发布隐私政策、就数据处理获取授权并在显著位置展示；4.7 保护未成年人合法权益（适龄提示、防沉迷等）；5.2(4) 不得使用强推、误触等严重违背用户体验的方式通过跳转和广告获取流量收益。
9. **小游戏行为规范**（官方运营规范）
   https://developer.taptap.cn/minigameapidoc/tap-operation/operation-standards/behavior-standards/
   要点：适龄标识（启动页/商店页显著位置）；隐私政策需在启动页提供全文链接、不得默认勾选同意、分章节说明数据收集目的；敏感权限动态申请，拒绝后不得限制基础游戏功能；数据最小必要等。
10. **未成年人网络游戏适龄分级及审核规范**（官方运营规范）
    https://developer.taptap.cn/minigameapidoc/tap-operation/operation-standards/age-rating/
    要点：适龄分 8+/12+/16+ 三级；本作已取得 12+ 适龄材料（assessment `material_summary.age_grade=12`）。
11. **TapTap 隐私政策**（更新/生效 2026-11-02）
    https://www.taptap.cn/doc/privacy-policy
    要点：§2.1 在中国境内获取的个人信息存储于中国境内，如转移至境外将严格依法执行；§1.20 个性化内容/广告推荐及§7.6 管理指引；§6 数据使用合作方与共享；§8 未成年人保护。另见 **儿童个人信息保护规则** https://www.taptap.cn/children-privacy 。
12. **TapTap 第三方信息共享清单**
    https://www.taptap.cn/privacy-third-sdk
    要点：TapTap 客户端第三方 SDK/共享清单（含 TapADN SDK、穿山甲、优量汇等条目）；本作不集成原生 SDK，广告仅由 TapTap 宿主 `tap` 组件提供，清单用于核对平台链路披露。
    （参考）TapTap 极速版第三方信息共享清单：https://lite.taptap.cn/privacy-third-sdk.html （含穿山甲/优量汇 SDK 信息类型与 TapADN 隐私政策指向；**为极速版客户端清单，非本 H5 游戏自身 SDK 清单，仅作平台链路参考**）。

## 三、尚需平台/开发者后台确认或留证的项目（未闭环，不得冒称已通过）

1. **AD-42 正式广告位提审/审批记录**：CLI `ad-config get` 仅显示 `status=active` 与广告位；需在开发者中心/广告平台导出正式广告位审核通过记录与截图（含 1065042/1065044 状态与时间）。本会话未获得后台网页登录，无法导出。
2. **广告服务协议/激励计划协议/商用声明签署版本（R6）**：开通时签署的协议全文或关键数据条款需后台留档；目前仅取得公开《TapTap 平台小游戏开发者协议》与公开隐私政策，**不能替代**已签署的广告服务/激励计划协议。
3. **聚合广告方名单与数据处理/隐私政策链接（R6）**：官方文档列明穿山甲、优量汇，并称后续支持更多；TapADN 隐私政策链接需以平台后台/清单最新公示为准。Dirichlet 侧实际接入名单与数据处理条款需平台书面确认。
4. **数据出境核查结论（R6）**：TapTap 隐私政策写明境内存储、跨境依法执行；但平台广告链路（Dirichlet/穿山甲/优量汇等）是否涉及境外传输及合规依据仍需平台侧书面/协议确认。
5. **未成年人广告能力书面/后台说明（R3/AD-50）**：官方公开文档未见「不向未成年人推个性化广告的默认开关/年龄儿童标识/不适宜品类过滤清单」的具体平台能力说明；Dirichlet 文档仅称严格筛选与可屏蔽指定类型素材。需平台书面或后台截图确认个性化广告默认关闭/未成年人处理/不适宜品类过滤能力。
6. **R5 宿主广告链路权限真机确认**：本机 macOS arm64 无 Android SDK/adb、无 iOS 模拟器、无已登录 TapTap 客户端，**真机/PC TapTap 宿主实测未覆盖**；需真机（或带自测账号的 TapTap PC 客户端）在开发版 904131 上抓取权限清单与广告标识/关闭/发奖证据。研发侧 H5 本体 0 新增权限/0 新增自采请求已有代码与 E2E 证据（见 `docs/ads-impl-report.md`）。
7. **版本审核/正式广告位审核结果**：须完成资料版本提审与平台审核后回读，当前线上维持 v1.4 / V-20261219-1。

## 四、结论边界

- 支持「广告能力已开通 active、广告位 1065042/1065044 可用、竖屏选中 1065042、开发版 904131 可自测、官方文档对激励视频/首启 60s/1 关/审核红线/隐私与适龄有明确要求」。
- 不支持「正式广告位已过审」「激励计划协议已核对」「未成年人个性化/过滤能力已确认」「数据出境已确认」「真机宿主权限已确认」等结论；这些项目须平台后台/书面材料或真机证据补齐。
