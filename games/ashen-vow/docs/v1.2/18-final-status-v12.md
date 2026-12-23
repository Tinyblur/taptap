# 《余火誓约》v1.2「爽快远征版」· 最终交付状态（2026-12-22）

- 最终代码/候选包基线：HEAD `163607d`（代码/测试/候选包 `99f75ec`；报告补记 `163607d`）
- 最终候选包：`games/ashen-vow/release/taptap-v1.2/ashen-vow-h5-v1.2.zip`，**239,346 B**，SHA-256 **`8ca79d02a00440c6aff2eb7455411ef8510d69d0a217614d6d72fc17617f3e0c`**；23 文件，入口 `ashen-vow/index.html`；`build --check-archive` exit 0；旧归档 v1.1 `e2b17244…5df72`、旧商店 `95018b24…f962` 未变。
- 候选包 hash 说明：`2c7e7777…`（238,381 B）为 P2 收尾前基线；`8ca79d02…`（239,346 B）为清理 `adSimMode`、补红点后的最终交付包。注意：本机重新执行构建脚本会因 zip 时间戳不同产生内容一致但字节 hash 不同的包（如 `9916618a…`）；上传/提审应使用已提交的 `8ca79d02…` 包，勿在仓库原地重建覆盖后忘记更新 hash 与回读。

## 1. 各角色验收/关闭状态

| 线 | 报告/提交 | 结论 |
|---|---|---|
| QA 终验 | `07-qa-report.md`、`16-qa-closure-v12.md`（`0dee34e`/`7111004`） | P0=0 / P1=0；BUG-V12-01~08/10/11 Closed；初始终验基线 `3280891`。P2 收尾后 BUG-V12-09/12 由 H5 `99f75ec` 关闭并经 lead 独立复跑（见 §2） |
| 法务终审/关闭 | `11-legal-final-v12.md`、`14-legal-closure-v12.md`（`9f92074`/`d85e622`） | 终审 P0=0 / P1=1（隐私 v1.1）；关闭复核 P0=0 / P1=0，P1-1、P2-2/3/4、P3-1 关闭；P2-5 由 H5 `99f75ec` 关闭；P2-6 由 lead `8863a78` 关闭（补签 7 天口径/最终 hash 同步） |
| UED 走查/关闭 | `10-ued-review-v12.md`、`15-ued-closure-v12.md`（`43600a1`/`a2f63c1` + `8ddf79c`） | 右侧 8 战技键位 ±0px、CORE 零交集、L 形动作组；营地全屏/页签 44/吸底栏/内容区 244/229/558/战技 Lv/教学/667 签到一行关闭；P1-1 红点（含标题/HUD/暂停入口 + `save.ui.campSeen` 持久化）由 H5 `99f75ec` 补齐关闭；剩余 P1/P2 增强项留后续小版本，不阻断内部验收 |
| 运营终稿 | `05-ops-events-v12.md`、`12-ops-copy-final.md`（`e9a95bc` + lead `8863a78`） | 补签统一「断签后 7 天内可补签 1 次/自然周，余火 200；超过 7 天不可补签」；FAQ/规则/公告口径一致；候选包 hash 已同步为最终 `8ca79d02…`；全部奖励仅游戏内虚拟，无实物/现金/抽奖/付费 |

## 2. P2 收尾关闭（H5 `99f75ec` / `163607d`）

- **法务 P2-5 / QA BUG-V12-09（`adSimMode` 死字段）**：`storage/game/ui/index.html` 彻底移除 `adSimMode`/`setting-ad-mode` 死字段与死 UI；旧档字段加载忽略丢弃；`src`/`index.html`/候选包源码扫描 0 命中；构建静态门禁新增 `/adSimMode/`；真实 TapTap 服务与开发 Mock 行为不变。
- **UED P1-1 / QA BUG-V12-12（红点）**：新增 `save.ui.campSeen`（默认/迁移/白名单归一化）；6 页签按可行动状态 key 与 seen 比较，访问/关闭/操作后写 seen 并保存；标题 `#btn-title-camp`、HUD `#btn-camp-hud`、暂停 `#btn-pause-camp` 增加入口红点，绝对定位不改布局/命中区；刷新保持已读；签到领取后不重新冒点。
- **lead 独立复核（最终代码实跑）**：单测 **216/216**、v12-flows **21/21**（新增 7 条红点/持久化断言）、store-v12-smoke **35/35**（含 adSimMode 静态门禁）、`build --check-archive` exit 0（旧归档 unchanged）、adSimMode 全仓扫描 0 命中；H5 实跑证据 `tests/qa/v12/h5-p2-*`：ad-flows **71/71**、layout-audit **101/101**、perf-mobile **29/29**（avg 59.8–60.7）、6 章模拟全 cleared（A/A/S/A/S/S）、桌面/移动无广告通关 verdict=true/allCleared/0 广告、store-v11 **27/27**、旧归档 **19/19**。
- 剩余未做（非阻塞、不阻断内部验收/owner 发布决策）：UED 增强项 P1-2 章节详情/缩略图、P1-3 武器属性对比/预览、P1-4 外观二级切换/限定角标/预览、旧 CSS 清理/667 zone-banner/战技下一级提示；真机/真实宿主/真人时长验证；平台门禁。
- 平台门禁（待 owner/平台，未执行）：平台 H5 隐私声明口径（`no_processing` vs 含 TapTap 激励视频声明）书面决策、备案 `46899` 状态、商店资料/公告/FAQ/截图视频更新与回读、上传包体/绑定草稿 `V-20261221-1`/预检/提审授权；上线后监控与回退。**本轮未上传 v1.2、未提审、未改平台后台。**

## 3. 平台发布执行（2026-12-22 20:2x，owner 授权「发布一下」）

- 上传 v1.2 H5 包：`h5VersionId=931067`、`h5PackageId=353006`、`artifactId=402699`（239,346 B / SHA-256 `8ca79d02…`；`archive_preflight` violations/warnings 空）。
- 绑定草稿 `V-20261221-1`（version_id `1549178`）主包位：`916318` → `931067`；`list-packages` 回读 `current_bindings[main]=931067`。
- 商店 v1.2 文案已保存并回读：`description` / `developer_message` / `promotion_text`（`stale=[]`）；小游戏广告开关读回 `miniapp_ad_enabled=true`。
- `prepare-review-snapshot` ready；`precheck-review` `blockers=[]`、`warnings=[]`、`preaudit_status=passed`；`submit-review` 成功：`audit_id=1549178`、`status=reviewing`、`release_schedule=immediate`。
- **当前状态：`V-20261221-1` 审核中；线上仍为 `V-20261221`/`V-20261220`。过审后按 immediate 自动上线。** 回执见 `release/taptap-v1.2/receipts/README.md`。
- 未执行：社区更新公告（需 owner 单独授权）、商店截图/视频重拍替换（沿用现有素材）、平台隐私声明变更（保持 `no_processing` approved，与 v1.1 一致）。

## 4. 2026-12-23 审核驳回、素材整改与重新提审

- 驳回原因：`V-20261221-1` 审核失败（`review_rejected`）——1:1 宣传图含标题外文字「CRIT、45!」；16:9 与 1:1 宣传图审美排版未达要求。
- 整改：新主视觉（v1.2 第 6 章 Boss 实机、无 HUD/无飘字）+ 重新排版 16:9/1:1 宣传图，OCR 仅识别游戏标题/英文标题；已上传并写回平台（assetId 1620872 / 1620874）。
- 自检：`node scripts/release-self-check.js` → `pass=15 fail=0`；已写入 `factory/release-gate.md` 作为后续提审强制步骤；复盘见 `19-rejection-and-selfcheck.md`。
- 重新提审：`audit_id=1549178`、`status=reviewing`、`release_schedule=immediate`；线上仍为 `V-20261221`。

## 5. 2026-12-23 第二次驳回与再次整改

- 第二次驳回：1:1 标题/徽标贴边、EMBER VOW 左裁切、主视觉角色受击白闪；16:9 审美排版仍不达标。
- 整改：无白闪主视觉重采集 + 1:1 显式居中排版；上传 assetId 1622268/1622271 并写回；自检升级为 `pass=19 fail=0` 后重新提审（`submit-review-3.json`，`status=reviewing`）。

## 6. 2026-12-23 第三次驳回与明亮风重做

- 第三次驳回仍为宣传图审美排版不达标；对比已过审《消消星球》宣传图（明亮米白底）后，改为明亮暖色编辑推荐风并重做 16:9/1:1（无白闪实机主视觉 + 圆角相框 + 高对比标题）。
- 上传 assetId 1625067/1625070 并写回；自检升级为亮度/暗像素门禁 + 完整单行标题检查，`pass=21 fail=0` 后重新提审（`submit-review-4.json`，`status=reviewing`）。

## 2026-12-23 第四次驳回与按官方素材规则重做

- 第四次驳回仍为宣传图审美/素材不达标；对照官方 `+ai-image-rules` 发现此前含自造英文翻译「EMBER VOW」/盾形徽记、采用完整截图相框，未按官方“仅准确游戏名 + 真实角色/玩法瞬间主视觉”要求设计。
- 重做：用游戏真实 `AV.PixelArt` 绘制余烬行者 vs 无冠者二阶段 + 余烬斩弧光的原创主视觉（明亮暖色落日/王座剪影背景），仅保留游戏名「余火誓约」，角色完整入画。
- 上传写回：`banner_4` assetId 1629596 / `dff56966…`；`square_promo_image` assetId 1629600 / `9077cfa5…`；官方 `+ai-image-validate` 两张 valid=true。
- 自检新增官方素材规则校验与仅准确游戏名 OCR 门禁，`pass=23 fail=0`（`release-self-check-5.txt`）；重新提审 `submit-review-5.json`（`status=reviewing`）。

## 7. 2026-12-23 第五次驳回后最终主视觉

- 引入 `precheck-review` 的 `PREAUDIT` 具体意见 + Claude 多模态视觉 review 双闭环。
- 最终素材为游戏真实像素美术原创合成的王座大殿余烬主视觉（标题高分辨率宋体渐字「余火誓约」、角色完整/无白闪/无杂点、无截图拼贴）；assetId 1632048/1632049。
- `precheck-review` preaudit=passed、官方 valid=true、视觉复核 APPROVE、自检 pass=23 fail=0；已重新提审 `submit-review-7.json`，`status=reviewing`。
