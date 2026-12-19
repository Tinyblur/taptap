# TapTap v1 发布包与素材（《消消星球》）

- 厂商：橘星工作室（developer_id 590839）
- 游戏：消消星球（app_id 1182353，包体类型 H5，竖屏，休闲）
- 上架方式：常规发布（非关卡 H5，is_level=false）
- 提交时间：2026-12-19
- 当前状态：**已上线 / 已发布**（2026-12-19 20:24:14 审核通过并自动发布；版本 V-20261219，status=online）
- 公开商店页：https://www.taptap.cn/app/1182353 （标题《消消星球测试》——无版号游戏以试玩形式上线，页面展示【测试】标签；Android/iOS 发布状态均为正式上线）
- 第一次审核（2026-12-19 19:14）：**审核失败**，原因「实机视频未包含任何实机动态画面，当前内容均由静态图片组成，请上传能够展示游戏核心玩法的视频」。修复：原视频编码缓存 bug 导致部分帧黑屏，已重录 20.9s 真实动态实机视频（720×1280，H.264，30fps，1247 帧中 1145 帧唯一）并替换 `gameplay_demo_video` 字段（videoId 6288506），19:25 重新提交审核
- 第二次审核（2026-12-19 20:24）：**审核通过并发布**（review_approved → published）
- 开发者后台：https://developer.taptap.cn/v3/590839/app/1182353/store/update

## 目录内容

| 文件 | 用途 | 规格 |
| --- | --- | --- |
| xiaoxiaoxingqiu-h5.zip | H5 包体（zip 根目录唯一文件夹 xiaoxiaoxingqiu/，入口 index.html） | 440013 B，已上传并绑定主包体 version_id 889402 |
| icon-512.png | 游戏图标 | 512×512 PNG |
| promo-1920x1080.png | 16:9 宣传图（仅游戏名） | 1920×1080 PNG |
| promo-1440x1440.png | 1:1 宣传图（竖版实机录屏封面） | 1440×1440 PNG |
| gameplay-720x1280.mp4 | 实机录屏 | 21.2s，720×1280，H.264，30fps，无音轨 |
| screenshot-1..6.png | 商店页实机截图 | 780×1388 PNG（与 assets/store-shots/ 一致） |

## 生成说明

- H5 包：以 `src/` + 运行时 `assets/` 打平到包根 `xiaoxiaoxingqiu/`，并将 `js/main.js` 的资产根从 `../assets/` 改为 `assets/`（仅改打包副本，未改 `src/`，避免影响仓库内测试）。本地解压 `xiaoxiaoxingqiu-h5.zip` 后，以解压目录为静态根启动静态服务器，访问 `http://localhost:8000/xiaoxiaoxingqiu/` 即可预览。
- 图标/宣传图：由 `dist/taptap/materials/*.html` 用本机 Chrome 无头渲染生成（沿用 assets 真实美术与配色）。
- 实机录屏：无头 Chrome + CDP 真实触摸驱动第 1 关通关 → 第 2 关，CDP screencast 抓帧后以 AVFoundation 编码为 H.264 MP4。
- 隐私政策发布日期已同步填入 `src/js/scenes.js` 与 `docs/compliance.md` §3.1：2026-12-19。

## 提审/合规节点（截至 2026-12-19）

已提交并处于审核中：
- 游戏资料版本 V-20261219（审核中，立即上线）
- 小游戏隐私声明（不处理个人信息，review_state=approved，effective_state=no_processing）
- H5 游戏备案（record 45058，review_state=status_pending_review，icp_state=not_required）
- AI 接入声明（approved）、适龄分级 12+（approved）——TapTap 通知「游戏资质审核通过」（4/4 项完成：隐私合规已 approved，资质整体 ready）

待人工：
- 中国商标网正式核验（compliance.md 1.4 条件①）
- 上线后关注命名空间搜索混淆与平台审核反馈（条件②）
- 对外文案持续禁用「消消乐」字样（条件③）
