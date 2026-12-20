# 《消消星球》v1.1 快赢版发布归档

> 归档日期：2026-12-19 · 对应 main 提交：`1193747`（v1.1 最终代码）
> 状态：**已上线**（TapTap 审核通过并发布：2026-12-20 00:29:37 +08:00，版本 `V-20261219-1`，`version_id 1532509`）。v1.1 更新公告已发布：https://www.taptap.cn/moment/883625917572714320 （2026-12-20 08:13:55）。

## 本版内容（v1.1 快赢版，离线、无广告、无内购）

| 项 | 功能 | 对应提交 |
| --- | --- | --- |
| R-101 | 每日挑战（UTC+8 日期种子、本地打卡/连续天数、`ddx_daily`） | `8dc443b` + 版式收尾 `9c3cad5`（rebase `076ec84`） |
| R-102 | 成就墙（7 项本地成就、成就胶囊/面板/Toast FIFO、`ddx_achv`） | `9e09447` |
| R-103 | 失败页「差一点」信息卡 + 极速重开 + 暂停「重新开始」 | `75f5337` |
| R-104 | 成绩分享卡（750×1000 离线 Canvas、四模板文案、复制三级回退） | `1193747` |
| R-105 | 手感与防误触（命中扩边 6px、触感、连点去重、减少动效 `ddx_motion`） | `c619a0d`（合并 `79651af` / `f2332cb`） |

## 包体

- 文件：`xiaoxiaoxingqiu-h5.zip`（865,987 B；162 个条目）
- 结构：zip 根唯一目录 `xiaoxiaoxingqiu/`，入口 `xiaoxiaoxingqiu/index.html`；仅打包副本把 `src/js/main.js` 的资产根改为 `new URL('assets/', document.baseURI)`（仓库源码保持 `../assets/`）
- TapTap H5 上传结果：
  - `h5VersionId`：`893651`
  - `h5PackageId`：`335532`
  - `artifactId`：`383487`
  - 主包位绑定：`main` → package `893651`（已绑定；原 `889402`）
  - 竖屏 `screenOrientation=1`
- 草稿/版本：`V-20261219-1`（`version_id 1532509`）；审核单 `audit_id 1532509`

## 验证结果（main `1193747` 本地复跑）

- 单测：`node tests/run.js` → **110 / 110 通过**
- E2E：`node tests/e2e/run-e2e.js` → **163 / 163 通过**（含 R-101~R-105 验收路径与无页面 JS 错误）
- 性能：`node tests/e2e/render-perf.js` → **58.6 fps**（≥30fps 达标）
- 打包烟测：解压包静态服务加载 `xiaoxiaoxingqiu/` → READY（title `消消星球 · H5 v1`、screen `menu`）、进入第 1 关正常交互、`PAGE_ERRORS: []`

## TapTap 发布流程记录

1. 上传 H5 包体：`upload-h5-package` → `h5VersionId 893651`
2. 创建更新草稿：`create-draft` → `version_id 1532509` / `V-20261219-1`
3. 绑定主包位：`select-package` `main` → package `893651`（revision `1532509`）
4. 审核快照 + 预检：`prepare-review-snapshot` → ready；`precheck-review` → `preaudit_status: passed`，blockers/warnings 空
5. 提交审核：`submit-review` `release_schedule.kind=immediate` → **status `reviewing`，audit_id `1532509`**（2026-12-19）
6. TapTap 审核通过并发布：`V-20261219-1` 于 **2026-12-20 00:29:37** 上线（`review_approved` / `published`，`revision 1532509`）
7. 更新公告：以官方身份发布于 2026-12-20 08:13:55，moment_id `883625917572714320`，链接 https://www.taptap.cn/moment/883625917572714320 （综合 / official）
8. 归档与 `docs/ops/README.md` 已同步上线/公告回执

## 说明

- v1.1 保持无广告、无内购、无联网/埋点/账号、零权限；`docs/roadmap.md` 中 R-405（TapTap 激励视频广告，方案 A）为独立后续版本，**未包含在本包**
- 线上 v1 商店素材（图标/宣传图/视频/截图）沿用 `release/taptap-v1/`；商店页文案更新另行经法务复核后执行
- 更新公告发布前需核对：实际包体 5 项功能均已包含；无红线词；发布时点版本号/日期与实际一致
