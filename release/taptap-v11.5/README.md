# 《消消星球》v1.1.5 广告版（R-405）发布归档

> 状态：**已上线**（TapTap 审核通过并发布：`V-20261220`，version_id 1539794；review_submitted → review_approved/published 2026-12-20）
> main：`6a0ccb8`（合并 R-405 分支 `00e3387`）；H5 发布包：`h5VersionId 905035`（h5PackageId 340689 / artifactId 389110 / 893,602 B / 165 项）

## 本版内容
- **TapTap 平台激励视频广告（方案 A）**：失败面板广告挽救 + 对局内道具 +1 次；仅 TapTap H5 宿主 `tap`，无第三方 SDK、无 adUnitId、H5 侧新增 0 自采网络请求
- 频控：仅普通关卡；第 1 关无入口（含复玩）、未过第 1 关前无入口、每日挑战/无尽无广告；首启 60s；每局 A≤1+B≤1、每日≤4（成功发奖计）、间隔≥60s；3s 超时/失败/中途关闭不发奖不扣次数；连续失败 2 次冷却置灰
- 隐私政策 v2.0：首次启动同意/拒绝/撤回/重新同意；同意前 0 广告调用；拒绝可玩且入口隐藏；`ddx_privacy_consent`、`ddx_ads`（仅本地计数/日期）
- 奖励位 A：失败面板 620×980，广告挽救 540×108，移出优先/撤销兜底；完整观看 `isEnded===true` 后临时 +1 并执行 `rescue()`，不耗原有次数，`itemsUsed+1`/`rescuedThisRun`
- 奖励位 B：道具用尽态「广告/视频」标识、确认弹窗 620×660 逐字文案、完整观看 +1 不自动使用；使用照常计道具次数影响星级
- 其他：暂停计时/静音恢复、幂等防连点、无效实例不缓存、错误码类型归一、R-405 专项 E2E 与权限审计

## 验证
- 研发自测：单测 **124/124**、E2E **261/261**、render-perf **58.6fps**（分支 `00e3387`）
- 合并 main 后单测 **124/124**、发布包烟测 READY、0 页面错误
- QA 报告：`docs/r405-ads-test-report.md`（mock 通过 55 / 门禁失败 2 / 未覆盖 5；无 P0/P1/P2 代码缺陷）与 `docs/test-report.md` 第 8 轮
- 法务：`docs/ops/r405-owner-approval-rollback-2026-12-20.md`（owner 正式批准方案 A + 隐私 v2.0 + 回退预案）；法务最终书面复核附条件通过（P1–P8 上线后按 owner 指令补档）
- owner 实测：测试包 `904131` 扫码自测通过（R4/R5 反馈通过；无截图/设备细节，QA 报告按 owner 确认记录）

## TapTap 发布记录
1. `upload-h5-package` → `h5VersionId 905035`
2. 创建草稿 `version_id 1539794`
3. 更新商店页简介为 v1.5 如实文案（删除「无广告/零外网通信」旧卖点；含广告说明与隐私政策 v2.0 指引）
4. 绑定主包位：main `893651` → `905035`（revision 1539794）
5. 快照 ready / 预检 `preaudit_status: passed` / `submit-review immediate` → audit_id `1539794`
6. 审核通过并发布：`V-20261220` online（`V-20261219-1` 仍在线历史版本）
7. 更新公告已发布：https://www.taptap.cn/moment/883833644358043927

## 归档包
- `xiaoxiaoxingqiu-h5.zip`（893,602 B；zip 根唯一目录 `xiaoxiaoxingqiu/`，入口 `index.html`；仅打包副本改 `js/main.js` 资产根为 `new URL('assets/', document.baseURI)`）
- 线上主包位：`905035`（revision 1539794）
