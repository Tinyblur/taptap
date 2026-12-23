# 余火誓约 EMBER VOW · TapTap H5 横屏像素动作（v1.1「爽快觉醒版」候选）

**最新状态：v1.2 `V-20261221-1` 已上线**（TapTap 回读 `published/online`）。下文“审核中”为历史快照。后续发布请先执行[宣传图门禁与六个回归案例](docs/v1.2/20-promo-release-cases.md)。

> **v1.2「爽快远征版」迭代（2026-12-22 提审被驳回；2026-12-23 五次驳回后引入 PREAUDIT + 多模态视觉双 Review，以游戏真实像素美术原创合成王座大殿余烬主视觉并重新提审：`V-20261221-1` / version_id 1549178 审核中，过审立即上线；线上仍为 `V-20261221` v1.1）**
> owner 反馈「技能在屏幕正中不符合横屏习惯 / 关卡少且千篇一律 / 皮肤武器技能特效做成长 / 连续签到送皮肤等活动 / 特效更夸张更爽」：6 章独立关卡（灰烬回廊/断誓长桥/熔炉深井/幽影墓道/霜烬高塔/无冠王座，含 2 中 Boss+新怪+机关+评级/首通/征程地图）、8 主动战技（新增炎龙破/余火壁垒，全技能 Lv1–5 升级+形态进化）、5 武器/6 皮肤（含签到限定血月誓约）/4 特效皮肤/4 材料、7 日签到（第 3 天限定特效/第 7 天限定皮肤，纯虚拟奖励、离线本地）、每日试炼、新手计划、连击 10「不熄之怒」/处决定格/技能连携/Boss 演出等夸张爽感；右侧拇指 4×2/3×3 战技轨（与 UED 02 终稿 ±0px，中央 CORE 零交集）、全屏营地+吸底操作栏+战技 Lv 角标/章节评级火焰/红点、隐私政策 v1.1（v1.2 本地数据+签到/广告解耦）。
> - 文档：`docs/v1.2/00-lead-plan.md`…`18-final-status-v12.md`；实现 `src/config.js`（v3）/`core/activities.js`/`game/chapters.js` 等；候选包 `release/taptap-v1.2/ashen-vow-h5-v1.2.zip`（**239,346 B / SHA-256 `8ca79d02a00440c6aff2eb7455411ef8510d69d0a217614d6d72fc17617f3e0c`**，23 文件，无 Mock/无后门；v1.1/旧商店归档 hash 未变）。
> - 验证：单测 **216/216**、6 章模拟通关（A/A/S/A/S/S）、桌面/移动无广告通关通过（QA 独立复跑）、v12-flows **21/21**、ad-flows **71/71**、layout-audit **101/101**、perf **29/29**（avgFps≈60.2–60.4）、store-v12-smoke **35/35**；QA 终验报告 `docs/v1.2/07-qa-report.md`、`16-qa-closure-v12.md`：**P0=0、P1=0，BUG-V12-01~08/10/11 Closed**；**2026-12-22 20:2x 已完成平台发布：上传新包 931067（`h5PackageId=353006`）、绑定草稿 `V-20261221-1`（version_id 1549178）主包位、保存 v1.2 商店文案并回读、广告开关=开启、precheck passed、`submit-review` 成功；2026-12-22 22:05 审核驳回（宣传图素材），2026-12-23 五次驳回后以游戏真实像素美术原创合成王座大殿余烬主视觉（高分辨率准确标题、无截图拼贴/额外文字），precheck preaudit=passed、视觉复核 APPROVE、自检 pass=23 fail=0 后重新提审（`status=reviewing`，immediate）**；回执 `release/taptap-v1.2/receipts/README.md`；复盘 `docs/v1.2/19-rejection-and-selfcheck.md`；**上线前必须运行 `node scripts/release-self-check.js` 且 fail=0**；社区更新公告与商店截图/视频替换未执行（需 owner 单独授权）。


> **v1.1「爽快觉醒版」迭代（2026-12-21，已审核通过并上线：`V-20261221` 已上线；旧版 `V-20261220` 保留为历史发布）**
> owner 反馈驱动的完整迭代：手游**左侧虚拟摇杆 + 右侧拇指键位**（触屏无键帽、触屏/桌面教学分流）、**普攻大主键与 6 个色相化战技按钮**明显区分、**降低难度 + 5 项爽感机制**（击杀余烬回复 / 连击 3·5·10 增伤 8%/15%/25% / 破防 ×1.35 与 ≤15% 处决 / 余火余温 / 余火堆合并与拾取半径 46）、**主动技能 4→6**（新增「炽焰回旋」「贯日炎枪」与 10 项成就）、每技能独立刀光/粒子/残影/音效与强化打击反馈、**真实 TapTap H5 宿主激励视频**（`window.tap.createRewardedVideoAd({})`，死亡原地复活/第 3 次倒下「余火重燃」满血+3s 无敌+清弹幕/守护余火/祭坛焚香祝祷，每局 ≤5、Boss 常规 2+重燃 1、冷却 20s、首启 60s 门槛、失败不扣次数；无广告可完整通关）。
> - 规划/设计/实现/验收文档：`docs/v1.1/00-lead-plan.md`、`01-prd.md`、`02-ued-mobile-controls.md`、`03-art-vfx.md`、`04-compliance-ads.md`、`05-ops-ads-plan.md`、`06-impl-plan.md`、`06-implementation.md`、`07-qa-report.md`、`08-compliance-final.md`、`09-ops-final.md`、`10-ued-final.md`、`docs/qa-bug-list.md` v1.1 段。
> - 候选发布包（真实广告版，无 Mock/无调试后门）：`release/taptap-v1.1/ashen-vow/` 与 `ashen-vow-h5-v1.1.zip`（186,987 B，SHA-256 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`，以当前 `build-info.json` 为准），构建脚本 `scripts/build-taptap-v1.1-package.js --check-archive`。
> - 已按 owner 授权上传 v1.1 新包并绑定草稿、更新商店 v1.1 文案、开启小游戏广告开关（广告变现 `status=active`、`selected_space_id=1065044`）、提交小游戏备案（`filing_id=46899` 审核中）并提交版本审核；回执归档 `release/taptap-v1.1/receipts/README.md`。旧无广告归档 `release/taptap-store/`（package 908896 / 线上 `V-20261220`）保持原样未动。
> - 当前内部验收：单测 **190/190**、无广告模拟通关 `victory=true`/`deaths=0`/6 技能/`adRevives=0`/Boss phase 2、桌面+移动浏览器无广告通关、fake `window.tap` 广告流程 **70/70**、布局审计 88/88、性能 29/29、候选包冒烟 27/27、旧归档冒烟 19/19；P0/P1 缺陷 0（详见 `docs/v1.1/07-qa-report.md`）。

> **TapTap 上架记录（2026-12-21）**：商店无广告版 H5 包已上传并提交审核（app 1187769，version/audit 1540802）；首次提交因图标含无关文字、站内已有同名《余火誓约》被驳回。已按 owner 决定改名 **余火誓约 EMBER VOW**，重做无文字纯图形图标、新标题宣传图/截图/实机视频，重建无广告 H5 包（package_id **908896**，旧包 906782 已被替换）并重新提交审核；资质 4 项全部通过，预检 passed。整改详情与回执见 [`release/taptap-store/README.md`](release/taptap-store/README.md)。商店版不包含 Mock 广告/广告 UI；开发版仍保留 Mock 测试广告用于内部验证。


> 「余火将熄，誓约未冷。」
> 2D 像素风横版动作 / 魂类：探索残城 → 遭遇战 → 死亡掉落与成长 → 观看广告复活或回祭坛 → 解锁战技 → 两阶段 Boss → 成就与新周目。纯前端、单机、本地存档、无后端、无构建依赖。

> 本目录是新建的独立项目 `games/ashen-vow/`，与仓库根目录既有的《消消星球》项目互不影响（既有文件未改动）。

## 1. 立即运行

```bash
# 在仓库根目录执行；静态根 = games/ashen-vow/
python3 -m http.server 8137 --bind 127.0.0.1 -d ashen-vow
# 浏览器打开：http://127.0.0.1:8137/index.html
```

- 建议桌面 1280×720；移动端请用开发者工具切到**横屏**（如 844×390、667×375，DPR 2）。
- 也可以直接双击 `games/ashen-vow/index.html` 运行（经典脚本、无 fetch/CORS；个别浏览器在 `file://` 下会限制 localStorage，游戏会自动降级为内存态）。
- 首次进入会出现「隐私与广告说明」：选择「同意并启用激励广告」或「仅游玩（不启用广告）」；**拒绝广告也可完整通关**。
- 部署：把 `games/ashen-vow/` 下的 `index.html`、`css/`、`src/` 原样上传到任意静态托管/CDN 即可（无需 Node/构建）；详细上线前事项见 `docs/07-risks-roadmap.md`。

## 2. 操作（v1.1 手游化）

**触屏（横屏 844×390 / 667×375 / 1280×720）**

- **左侧虚拟摇杆**：常驻底座 + 左半屏浮动触发；按住左半屏任意处浮现，左右拖动移动（满推全速、轻推慢走，死区 15%），松手回中；支持移动与右手按键多点同时操作；摇杆区不覆盖 HUD/按钮/中央视野。
- **右侧行动组**：大号暖金**普攻主键**（72/84px，剑斩「斩」+「普攻」）；左侧弧线为**闪避**（青绿）、**重击**（橙）；普攻正上方为**格挡/弹反**（冰青，按住持续）；饮药「露」独立生存在最左列。触屏按钮**不显示键盘键帽**。
- **底部 2×3 战技组**：按顺序 `余烬斩 / 炽焰回旋 / 贯日炎枪 / 影袭 / 归烬·天陨 / 终式·薪火`，各自色相 + 字形 + 短名 + 冷却环与整数秒 + 未觉醒锁态；未觉醒点击飘字提示解锁条件；精力不足仅按压瞬时抖动。
- **交互/暂停**：靠近祭坛/碑文时战技栏上方出现交互胶囊；右上「Ⅱ」暂停/设置/隐私与广告（设置内新增「隐私与广告说明」入口）。
- **教学分流**：触屏自动显示触屏说明（摇杆/普攻/战技/互动，不含键名）；桌面显示键位说明。

**桌面键盘（完整保留）**

| 动作 | 键盘 |
|---|---|
| 移动 | A / D 或 ← / → |
| 普攻（三连）/ 重击 | J（或 Z）/ K（或 X） |
| 闪避（0.02–0.24s 无敌帧）/ 格挡·弹反（按住格挡，命中瞬间按下弹反） | 空格 / L（或 C） |
| 余烬斩 / 炽焰回旋（新）/ 贯日炎枪（新）/ 影袭 / 归烬·天陨 / 终式·薪火 | Q / 1 / 2 / E / R / F |
| 饮用余火露（4 瓶，每瓶 +50 生命） | H |
| 祭坛 / 碑文互动 | W / ↑ / Enter |
| 暂停 / 关闭面板 | Esc / P |

小技巧：连击 3/5/10 增伤 8%/15%/25% 并解锁「五连烈焰」（`2 贯日炎枪`）/「十连余火」（`R 归烬·天陨`）；首次击杀即解锁 `1 炽焰回旋`；击败精英解锁 `E 影袭`；首次击败 Boss 解锁 `F 终式·薪火`；受击后 0.60s 无敌 + 2.5s「余火余温」（后续受伤 ×0.8、下一次直接命中 +15%）；击杀敌人回复余烬；余火堆自动拾取半径 46 且新旧堆合并；累计第 3 次倒下触发「余火重燃」。

## 3. v1.1 内容清单（旧 v1 清单保留在历史文档与 release/taptap-store）

- **三区域横版世界**（灰烬回廊 → 断誓长桥 → 王座前厅，世界宽 1770 低分辨率像素）：3 张余火祭坛、3 处余火碑文、烬骸 ×4、投火侍从 ×2（火弹可弹反反射）、精英灰铠哨兵 ×1（永久击败）、Boss 无冠者·厄瑞波斯（两阶段：100–50% / 50–0%）。
- **战斗与爽感**：玩家 120 血 / 110 精力 / 4 瓶×50 余火露 / 受击无敌 0.60s / 弹反窗口 0.20s；敌人与 Boss 血量/伤害/前摇/间隔全面下调（Boss 330 血，二阶段伤害 ×1.08、移速 ×1.18、冷却 ×0.86，P1 不可跳过转场）；落地 5 项爽感机制：击杀余烬回复（普通 5% 血 +8 精力 / 精英 12% +15 / Boss 20% +25）、连击增伤（3/5/10 → +8%/15%/25%，窗口 3.0s）、破防 ×1.35 与非 Boss ≤15% 处决、余火余温（2.5s 受伤 ×0.8 + 下次直接命中 +15%）、余火堆合并与拾取半径 46。
- **成长解锁**（全部靠游戏内，不卖钱、不看广告解锁）：
  - 主动技能 6：余烬斩 Q（初始）、炽焰回旋 1（成就「初次熄灭」：首次击杀）、贯日炎枪 2（成就「五连烈焰」：5 连击）、影袭 E（击败灰铠哨兵）、归烬·天陨 R（成就「十连余火」：10 连击）、终式·薪火 F（首次击败 Boss）。
  - 余火印记 3：余火之心（击败 Boss）、逆火之躯（单场 Boss 战弹反 2 次）、识破之眼（累计弹反 3 次）。
  - 成就 10：初次熄灭 / 余火小憩 / 于无影处 / 五连烈焰（新）/ 十连余火 / 以守为攻 / 断桥守卫 / 无冠者终焉 / 拾烬者 / 炉火纯青。
  - 新周目「再燃余火」：Boss 生命 +20%、敌人伤害 +15%，保留技能/被动/成就/淬火/碑文。
- **技能/攻击特效**：6 技能独立色相与形态（余烬斩橙红弧光、炽焰回旋环身火轮、贯日炎枪金白火线贯穿、影袭紫黑残影、天陨金橙陨星+双冲击环、终式薪火金白五连斩+爆裂）；普攻三连/重击差异化、暴击星爆、破防/处决、完美闪避青色脉冲、弹反火花、击杀余烬吸取、余火余温、Boss 转场/击杀慢动作、复活「余火重燃」清屏火环与专属合成音效；粒子对象池/上限控制。
- **像素美术**：全部程序化自绘（`src/render/pixel-art.js` + `renderer.js`）：余烬行者、烬骸、投火侍从、灰铠哨兵、无冠者、三主题视差背景、祭坛/碑文/王座/雾门/落火预警；统一暗蓝+余烬金橙+血红/魂青/影紫调色板；无付费或第三方版权素材。
- **碎片化叙事**：三则「余火纪事」碑文，集齐解锁成就「拾烬者」。
- **广告变现（真实 TapTap H5 宿主激励视频，开发版可显式使用 Mock 测试）**：
  - 适配器：`window.tap.createRewardedVideoAd({})` 单例、无 adUnitId、无第三方 SDK/无新增网络请求；仅 `onClose` 的 `res && res.isEnded === true` 发奖；`onError`/加载失败/8s 超时/提前关闭/重复回调全部降级且只结算一次；无宿主返回不可用服务，**绝不回退 Mock**；Mock 拆到 `src/core/mock-ad.js` 仅开发/测试加载，**商店候选包物理剔除**。
  - 点位：① 死亡 `revive`：「观看激励视频 · 原地复活」（第 1–2 次倒下：60% 血 + 满精力 + 2.0s 无敌，原地清弹幕，Boss 保留血量阶段且停手 1.5s，余火堆回滚，不补药瓶）；累计第 3 次倒下起「观看激励视频 · 余火重燃」（满血 + 满精力 + 3.0s 无敌 + 清空弹幕/落火/红圈，Boss 保留血量阶段且停手 2.0s、清 parryPressure）；② 死亡 `drop_protect`：「观看激励视频 · 守护余火」（携带余火 >0 显示；携带余火全额返还、旧堆保留、回最近祭坛满状态、不占复活次数，每局 ≤2）；③ 祭坛 `altar_blessing`：「观看激励视频 · 焚香祝祷」（伤害 +15%、受伤 ×0.9，持续到下次休息或放弃回祭坛，广告复活保留，每周期 1 次，仅休息重置）。
  - 频控：复活每局 ≤5、Boss 常规 ≤2 + 重燃额外 ≤1（总 ≤3）；冷却 20s（发出请求即写 `lastRequestAt`，失败/取消也冷却但不扣次数/资源）；首次启动 60s 内隐藏全部广告入口（会话启动 60s + 持久化 `firstLaunchAt` 最严口径）；450ms 防误触、无默认播放/无默认聚焦；未同意/拒绝/撤回/无宿主/商店包无 tap 时隐藏广告入口，0 创建/0 加载/0 展示；同意使用独立权威键 `ashen_vow_consent_v1`；免费「放弃并回祭坛」始终可用；核心流程无广告可完整通关并进入新周目。
  - 合规：不自动播放、不强制、不阻断、不卖永久技能/数值、不解锁成就/技能；不承诺固定广告时长（广告时长由 TapTap 平台决定，文案统一为「观看激励视频」）；游戏内隐私政策 v1.0、同意弹窗与死亡/祝祷文案见 `docs/v1.1/04-compliance-ads.md`、`08-compliance-final.md`。
- **运营铁律**：不做实物奖品、不做现金红包；本项目 MVP 不含任何抽奖/兑换/实物/现金活动，后续运营奖励仅限游戏内虚拟奖励（特效/皮肤/称号/技能体验等），广告不卖永久技能或永久数值。

## 4. 测试与验收

```bash
cd games/ashen-vow

# 1) 单元/集成测试（Node 内置 node:test，零 npm 依赖；v1.1 共 190 用例）
node --test tests/unit/*.test.js

# 2) Node 无头模拟无广告通关（真实 Game/Player/Enemy 逻辑；约 0.1 秒内）
node tests/qa/sim-playthrough.js                    # 可选 --god 仅用于流程诊断
# 输出末尾应看到 victory: true、deaths: 0–2、skills 含 6 个技能、adRevives=0、boss.phase=2

# 3) 真实浏览器无广告 Bot 通关（需本机 Chrome；真实 DOM 点击 + 真实输入层/Player/Game）
node tests/e2e/playthrough.js 1280 720 0 granted    # 桌面、同意广告但全程不看广告
node tests/e2e/playthrough.js 844 390 1 declined    # 移动横屏、拒绝广告（无广告模式）
# 脚本自带/复用 8137 静态服务；Chrome 调试端口 9460；截图输出 tests/qa/shots/pt-*.png

# 3b) 浏览器激励视频全流程（fake window.tap：复活/重燃/守护/祝祷/频控/失败降级/拒绝/摇杆多点触控；约 60s）
node tests/e2e/ad-flows.js all                    # v1.1：70 checks

# 4) 布局/性能/候选包冒烟
node tests/e2e/layout-audit.js                     # 三档分辨率 88 checks
node tests/e2e/perf-mobile.js                      # 29 checks（headless Chrome 软件渲染口径）
node scripts/build-taptap-v1.1-package.js --check-archive
node tests/e2e/store-v11-smoke.js                  # 候选包 27 checks（无 Mock/无后门/旧归档未变）
node tests/e2e/store-smoke.js                      # 冻结旧归档 19 checks

# 5) 旧 v1 脚本（tests/e2e/run-e2e.js、tests/qa/qa-ad-policy.js）为历史参考，未迁移 v1.1，勿作为 v1.1 验收
```

> **v1.1 内部验收结果（2026-12-21，最终基线 `d9679ee` / QA `04286d7`，详见 `docs/v1.1/07-qa-report.md`）**：Node 单测 **190/190**；模拟无广告通关 `victory=true`、`deaths=0`、6 技能、`adRevives=0`、Boss phase 2；浏览器无广告通关桌面 1280×720 `granted` 与移动 844×390 `declined` 均通过（0 广告事件）；fake `window.tap` 广告流程 **70/70**；布局审计 **88/88**；性能/移动端 **29/29**（headless 软件渲染 avg≈60fps 口径）；候选包冒烟 **27/27**；旧归档冒烟 **19/19**；旧 `build-store-package.js` 已冻结拒绝运行；原 P2 缺陷 BUG-V11-01/02 与 UED 走查 P0-1/P1-1/P1-2/P1-3 已全部修复并 QA 回归关闭（BUG-V11-07~10），P0/P1=0；剩余非阻塞为旧 v1 脚本未迁移测试债（BUG-V11-03）、UED 遗留 P2-4/5/6/7/8、可选 P1 余火庇护未做（BUG-V11-05）；法务/UED/运营文档占位已同步（BUG-V11-06 关闭），PRD kills 口径已勘误（BUG-V11-04 关闭）。真实 TapTap 宿主/真机/广告填充/平台开通/提审未验证，不构成本轮上线结论。
>
> 测试口径说明：headless Chrome 的 FPS 与交互模拟不等同真机；所有结果以 `docs/v1.1/07-qa-report.md`、`docs/qa-bug-list.md` 与 `tests/qa/v11/` 真实日志为准，未执行或失败项不会被写成通过。开发构建暴露 `window.AshenVow` 仅供本地自动化；**商店候选包已剥离该句柄与所有 QA 逃逸口**，测试脚本不随游戏发布加载。

## 5. 目录结构

```text
games/ashen-vow/
├── index.html                  # 入口：标题/HUD/触控/全部面板/同意弹窗
├── css/style.css               # 暗黑奇幻像素 UI、响应式、移动横屏、安全区、竖屏提示
├── src/
│   ├── config.js               # 唯一数据源（数值/技能/成就/敌人/Boss 招式/广告规则）
│   ├── main.js                 # 启动 + rAF（开发版暴露 window.AshenVow；候选包剥离）
│   ├── core/                   # storage / progression / analytics / ads / mock-ad(开发) / revive-fsm
│   ├── game/                   # fx / boss-ai / enemies / player / game
│   ├── render/                 # pixel-font / pixel-art / renderer
│   ├── audio/audio.js          # WebAudio 合成占位音
│   └── ui/                     # input / ui（App、死亡广告流程、面板、HUD）
├── tests/
│   ├── unit/                   # Node 单元/集成测试
│   ├── qa/                     # QA 自动通关 Bot 核心、模拟通关、截图
│   └── e2e/                    # Chrome headless/CDP 辅助与 E2E/性能脚本
├── docs/                       # v1 交付文档 + docs/v1.1/ 规格/实现/QA/合规/运营/走查
└── release/                    # taptap-store（已提审无广告冻结归档）、taptap-v1.1（候选包）、taptap-mvp（历史）
```

## 6. 文档索引（按交付顺序）

1. [01 · 项目假设与 MVP 范围](docs/01-assumptions-mvp.md)
2. [02 · 核心玩法循环、技能解锁表、广告点位与频次表](docs/02-game-design.md)
3. [03 · 技术选型、目录结构、数据结构/接口约定（AdService 与复活状态机）](docs/03-tech-architecture.md)
4. [04 · 多 Bot 任务拆分与任务卡](docs/04-bot-task-cards.md)
5. [05 · MVP 实现方案与关键代码/伪代码](docs/05-mvp-implementation.md)
6. [06 · 验收清单与验收报告](docs/06-acceptance-report.md)
7. [07 · 风险与后续迭代计划](docs/07-risks-roadmap.md)

**v1.1「爽快觉醒版」文档（当前迭代）**

- [00 · Lead 总计划与验收清单](docs/v1.1/00-lead-plan.md)
- [01 · v1.1 PRD：数值/6 技能/爽感/重燃/广告经济/验收](docs/v1.1/01-prd.md)
- [02 · 手游摇杆/键位布局/普攻技能区分/UED 规范](docs/v1.1/02-ued-mobile-controls.md)
- [03 · 6 技能与攻击特效美术规范](docs/v1.1/03-art-vfx.md)
- [04 · 激励广告/隐私合规规范](docs/v1.1/04-compliance-ads.md)
- [05 · 广告点运营与商店文案方案](docs/v1.1/05-ops-ads-plan.md)
- [06 · 技术实现方案](docs/v1.1/06-impl-plan.md) / [06 · 实现报告](docs/v1.1/06-implementation.md)
- [07 · QA 测试计划](docs/v1.1/07-qa-plan.md) / [07 · QA 独立验收报告（最终基线 d9679ee / 提交 04286d7）](docs/v1.1/07-qa-report.md)
- [08 · 最终合规复核报告](docs/v1.1/08-compliance-final.md)
- [09 · 最终运营文案与上线清单](docs/v1.1/09-ops-final.md)
- [10 · UED 实现走查与 UX 复核](docs/v1.1/10-ued-final.md)
- [QA Bug 清单 v1.1 段](docs/qa-bug-list.md)

辅助材料：
- 各 Bot 任务卡与交付：`docs/bot-reports/01-product.md` … `08-integration.md`
- 测试/性能 Bot 报告与 Bug 清单：`docs/bot-reports/07-qa.md`、`docs/qa-bug-list.md`
- Bot 派单/模型/回执/实际产出记录：`docs/bot-execution-log.md`
- 产品 Bot 早期设计稿（已归档、非实现口径）：`docs/drafts/02-game-design-product-draft.md`

## 7. 关键设计口径（与实现一致）

- Bot 模型：v1 历史一次性 worker 使用 `bitto/deepseek-v4.1-flash`（回执见 `docs/bot-execution-log.md`）；**2026-12-21 起 7 个持久 Bot 的默认模型按 owner 指示统一为 `bitto/deepseek-v4.1-flash-local`**（Orca `orca bot set --bot <name> --model bitto/deepseek-v4.1-flash-local`，见 `factory/bots.md`）。
- v1.1 广告数据字段位于 `save.ads = {firstLaunchAt, lastRequestAt, runRevives, bossReviveUsed, bossRekindleUsed, runDropProtects, checkpointBlessingUsed, deathsThisJourney, bossFightId}`；`AdPolicy` 为唯一频次规则实现；`ReviveFSM` 为复活/祝祷流程状态守卫；同意以独立键 `ashen_vow_consent_v1` 为准（`granted`/`declined`，缺失=未决定；`save.consent` 仅镜像）。
- 技能/被动/成就解锁只通过 `Progression.refreshUnlocks`（初始/精英/成就/Boss/挑战），不读取任何广告字段；淬火只消耗游戏内余火。
- `save.ads.lastRequestAt` 在发出广告请求时即写入并立刻保存（失败/取消/超时也计 20s 冷却，但不扣次数/资源）。不请求广告正常回祭坛，无额外惩罚。
- v1.1 Boss 基础生命 330、新周目 +20% 生命（330 → 396 → 475…）、所有敌人伤害 +15%/周目；技能/被动/成就/爽感机制详细数值见 `docs/v1.1/01-prd.md` 与 `src/config.js`（旧 `docs/02-game-design.md` 顶部有 v1.1 更新摘要并指向 PRD）。

## 7.1 发布包（release/）

- **v1.1 候选包（当前）**：`release/taptap-v1.1/ashen-vow/`（21 文件，入口 `ashen-vow/index.html`，单层目录）、`ashen-vow-h5-v1.1.zip`（186,987 B，SHA-256 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`）、`build-info.json`、`README.md`；构建命令 `node scripts/build-taptap-v1.1-package.js --check-archive`。**真实 TapTap 宿主广告版、无 Mock/无调试句柄/无测试开关**；`window.tap` 缺失时隐藏入口、可完整游玩。已上传为 TapTap `h5VersionId 916318` 并绑定/提审 `V-20261221`（audit_id 1547388）。
- **冻结的已提审无广告归档**：`release/taptap-store/ashen-vow-h5-store.zip`（package 908896，SHA-256 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`，29 项）与 `release/taptap-store/ashen-vow/` 保持原样，旧构建脚本已加冻结保护。
- `release/taptap-mvp/ashen-vow-h5-mvp.zip`（159KB，解压约 600KB）：可部署静态站点（`index.html` + `css/` + `src/` + `README.txt`），与当前源码逐文件一致。
- `release/taptap-mvp/screenshots/`：18 张最终验收截图；`release/README.md`：包内容、校验值、运行/部署、验证摘要与上线前硬门禁。
- SHA-256：`560993ef49199f3d4e14ae76b268f49d18b3efdf7a72eba2ec99103716f02c90`（构建于 2026-12-20 23:36，含集成复核后的注释/文档修订；若之后改动源码请重新打包并更新校验值/验收记录）。
- **注意**：发布包含 Mock 测试广告与 QA 调试句柄，**不可直接带 Mock 上线**；上线前必须完成 `docs/07-risks-roadmap.md` 的真实 SDK/法务/真机/移除调试开关等门禁。

## 8. 已知限制

- **真实 TapTap 宿主/真机未验证**：v1.1 以 fake `window.tap` 与 fake SDK 单测覆盖适配器协议、严格 `isEnded===true` 发奖、超时/失败降级、单例与幂等；真实广告填充/时长/`onClose`/`onError` 真机形态、宿主权限与广告标识观察、iOS/Android 差异尚未验证。app 1187769 的广告能力开通、财务/激励计划、测试/正式广告位、平台隐私声明由「不处理个人信息/无广告」更新、新版本提审均需 owner 授权后执行（清单见 `docs/v1.1/08-compliance-final.md`、`09-ops-final.md`）。
- 商店页 v1.1 文案（简介/开发者的话/推荐语）已保存并回读；平台隐私声明保持 `no_processing` approved（与已上线广告版《消消星球》实际口径一致）；截图/视频沿用旧素材未重拍；小游戏备案 `filing_id=46899` 审核中。
- 性能/帧率为 headless Chrome 软件渲染实测口径，未完成真机矩阵；真机安全区（刘海/圆角）、多点触控手势冲突、长时发热待真机确认。
- 可选 P1「余火庇护」易玩开关本期未做（config/存档已预留字段，标准模式已明显变易）；旧 v1 E2E/QA 脚本未迁移为 v1.1 测试债。
- 美术/音效为程序化生成；名称未做正式商标检索。
- 纯单机本地存档：无账号/云存档/排行榜/联机；Boss 战中途刷新会回到最近祭坛重开；本地数据可被清除。
- 完整风险与上线前 Go/No-Go 清单见 `docs/07-risks-roadmap.md`、`docs/v1.1/06-implementation.md`、`08-compliance-final.md`、`09-ops-final.md`。

## 9. 后续计划（摘要）

已落地（v1.1 候选）：真实 TapTap 宿主激励视频适配与三广告点位、手游虚拟摇杆/键位重构、6 主动技能/10 成就、难度下调与 5 项爽感机制、技能/攻击特效强化、候选包构建与完整测试证据。
P1（上线前）：owner 授权后完成 app 1187769 广告能力开通/隐私声明更新/新版本提审与商店物料更新、真机宿主联调、真机性能与种子玩家调优、可选的旧 v1 测试迁移与「余火庇护」开关。
P2：更多区域/Boss/技能/挑战词条、每日余火试炼（虚拟奖励）、经评审的可选辅助广告点、可选云存档/统计。
P3：赛季虚拟外观/称号/特效、社区挑战；**永久不做实物奖品与现金红包**，不卖永久技能或数值。
