# 《余火誓约》v1.2「爽快远征版」· H5 实现报告（Wave 2）

> **Wave3 修复轮更新（2026-12-22）**：H5 研发首轮交付因上下文失败后，由 lead 按法务 `11-legal-final-v12.md` / UED `10-ued-review-v12.md` 修复并重建：隐私政策升 v1.1、补签 7 天窗口、重复限定奖励双发、营地全屏/页签≥44/吸底操作栏/章节卡 data-state+评级火焰、战技 Lv 角标/data-level/aria、教学文案、667 签到 7 格一行、红点等；最终候选包 zip 以 `13-fix-report.md` 为准（**238,381 B / SHA-256 `2c7e77772770c6f29e93c0f39dfba5d0decd021bea29c3b172fdf7cfe8c0e579`**）。下文 §7/§9 的旧 hash/数量为首轮交付记录，最终以 `13-fix-report.md` 与 `release/taptap-v1.2/build-info.json` 为准。

> **Wave3 P2 收尾更新（2026-12-22，H5 研发续做）**：清理 `adSimMode` 死字段/死 UI（BUG-V12-09）并加入候选包静态门禁；补齐红点 seen 持久化与标题/HUD/暂停菜单营地入口红点（BUG-V12-12）；最终候选包重建为 **239,346 B / SHA-256 `8ca79d02a00440c6aff2eb7455411ef8510d69d0a217614d6d72fc17617f3e0c`**（详见 §11）。QA 关闭报告 `16-qa-closure-v12.md` 记录的 `2c7e7777…`（238,381 B）为本次 P2 收尾前的基线，本报告 §11 的 hash 为最新。


- 编写：H5游戏研发
- 日期：2026-12-22
- 基线：`18b3b5f` 之后的 v1.2 文档（`00-lead-plan.md`、`01-prd.md`、`03-art-vfx-v12.md`、`04-compliance-v12.md`、`05-ops-events-v12.md`）与 owner「直接开干」授权
- 状态：**P0 主体实现完成，本地测试全绿，候选包已构建；未上传 TapTap、未提审、未改平台后台**
- 说明：交付时已读取 UED `02-ued-layout-v12.md`（734 行）并按 §2 战技轨/动作组/CORE 规则落地（3×2 / 4×2 / 3×3、右缘锚定、L 形动作组、42vw 摇杆、交互贴底、连击移左）；营地使用 `#panel-camp` overlay 承载 6 个 UED 页签（征程/武器/战技/外观/活动/殿堂），与 UED 建议的独立 `#screen-camp` 场景/吸底操作栏在结构上有差异（见 §8）。

## 1. 交付摘要

- **6 章独立关卡**：`ch1` 灰烬回廊 / `ch2` 断誓长桥 / `ch3` 熔炉深井 / `ch4` 幽影墓道 / `ch5` 霜烬高塔 / `ch6` 无冠王座。每章独立世界宽度、主题色板、视差背景/地面/场景道具、波次刷怪、2 个祭坛、独立危险机关、首通奖励、S/A/B 评级线与推荐战力；章末出口光/章节结算/「继续征程/回营地/再战本章」；顺序解锁 + 重玩 + 重复材料 + 全通 `allCleared` + 新周目。
- **新敌人/中 Boss**：风火弩手、熔铸傀儡、影仆、幽火祭司、霜甲卫、冰晶术士；章节精英影缚骑士；中 Boss 熔炉守卫（240 血/55 韧）、霜影骑士（260 血/58 韧）；终 Boss 无冠者沿用 330 血两阶段（二阶段不可跳过保护保留）。
- **成长系统**：5 武器（余烬长剑/赤焰双刃/裂地巨剑/幽影太刀/霜烬长枪，Lv1–5、帧/倍率/破势/暴击/处决阈值/霜灼差异、章节解锁与装备切换）；6 皮肤（含默认，纯外观 + 有上限收藏加成，残影/刀光/角色配色切换）；8 主动技能（6 个 v1.1 技能 Lv1–5 + 新增炎龙破/余火壁垒）；4 特效皮肤（金橙/血月/霜蓝/黄金圣焰，玩家刀光色板切换）；4 种材料 + 余火；营地 6 页签（征程/武器/战技/外观/签到与活动/余火殿堂）。
- **活动（纯离线本地、游戏内虚拟奖励）**：7 日连续签到（第 3 天限定特效血月 / 第 7 天限定皮肤血月誓约，断签重置、每自然周余火 200 补签 1 次、循环不重复发限定）；每日余火试炼（本地日期确定 2 词条、每日 3 次、首通/重复/失败奖励、倒计时词条）；新手燃火计划 7 目标（仅发一次）。无广告按钮/付费/抽奖/实物绑定。
- **右侧键位**：8 个战技从底部居中移到屏幕最右侧 2×4 网格（动作组改为底部一行），三档分辨率技能整键不侵入中央 55% 视野、中心 x > 60% 视口宽；摇杆/动作/饮药/交互零重叠；触屏无键帽。
- **爽感/演出**：连击 10「不熄之怒」6s 爆发态（伤害 ×1.15 独立乘区、攻速/移速、击杀回复、HUD 金化、汉字 cut-in）；处决定格（140ms 顿帧 + 0.18s×0.25 慢动作 + 0.4s 免疫/2s 冷却）；闪避取消后摇（每动作 1 次）；不同技能 1.2s 连携 ×1.08；中 Boss/终 Boss 击杀慢动作/清屏火环/全屏闪色/震屏；技能 Lv1–5 数值与部分形态进化（3/4 段、双陨石、6 段终式）；6 章程序化背景/地面/道具；WebAudio 新音效复用合成层。
- **兼容/不回退**：`saveKey` 仍 `ashen_vow_save_v1`，`SAVE_VERSION` 2→3 平滑迁移（v1/v2 旧档不丢余火/淬火/技能/成就/碑文/广告计数/同意/设置，按已通进度补发章节/武器/皮肤/特效/材料）；广告三入口/20s/5·2+1/守护 2/祝祷 1/首启 60s/450ms/独立同意键/无广告可通关/受击无敌 0.60s 等 v1.1 规则全部保留；广告字段不参与任何解锁或升级。

## 2. 文件与接口变更

| 文件 | 主要变更 |
|---|---|
| `src/config.js`（v3） | 新增 `chapters`（6 章完整配置：地图/波次/机关/祭坛/首通/评级/推荐战力/色板）、`chapterOrder`、`weapons`/`weaponOrder`/`weaponLevels`、`skins`/`skinOrder`/`skinBonusCaps`、`fxSkins`/`fxSkinOrder`、`skillLevels`（8 技能 Lv1–5 逐级表 + 升级消耗 + 归属材料）、`materials`/`materialOrder`、`activities`（签到/试炼/新手计划）、`comboBurst`、`executeFx`、`dodgeCancel`、`skillChain`、`finisher`、`camp`；新增 `flame_wave`/`ember_aegis` 技能定义与 4 个章节成就；新增 6 种新怪 + 影缚骑士 + 2 中 Boss；更新教学文案（8 战技/营地） |
| `src/core/storage.js`（v3） | `SAVE_VERSION=3`；`defaultProgress` 增加 `chapters`/`activeChapter`/`allCleared`/`emberTier`/`weapons`/`skins`/`fxSkins`/`skills`/`materials`/`signIn`/`trials`/`novicePlan` 与统计字段；新增对应 normalize；`migrateSaveV3`：v1/v2 旧档平滑迁移 + 按已通章节补发（材料折算、武器/皮肤/特效拥有权、flame_wave/ember_aegis、finale 已持有转技能结晶 20、不赠送签到限定），幂等；损坏仍回退默认 |
| `src/core/progression.js` | 新增 `unlock.type`：`chapter`/`midboss`（`elite` 对影缚骑士特判）；`buildMetrics` 增加 `chaptersCleared/skillCount/trialClears/signInTotal/midBossDefeats`；`refreshUnlocks` 同步章节/中 Boss 的武器/皮肤/特效拥有权并返回 `newWeapons/newSkins/newFxSkins`；新增 `getSkillLevel/getSkillStats/skillUpgradeInfo/applySkillUpgrade/weaponUpgradeInfo/applyWeaponUpgrade/computeSkinBonus/listWeapons/listSkins/listFxSkins/equipItem/countChaptersCleared`；升级只读游戏内进度与资源，不读 ads/consent |
| `src/core/activities.js`（新） | 纯逻辑：本地日期/自然周、签到状态/领取/补签、试炼词条确定性抽取/次数/奖励/词条效果汇总、新手计划状态与自动发放；无 DOM/localStorage/网络 |
| `src/game/chapters.js`（新） | `AV.Chapters`：`list/get/buildWorld/chapterIds`；把章节配置转成运行时 world（2 祭坛、zones、lore、波次、bossSpawn/midBossSpawn、机关、`clearX`、评级线、推荐战力、中 Boss 场地） |
| `src/game/game.js` | 新增 `useChapters/chapterId/loadChapter/chapterCfg`；波次动态刷怪与休息重置；章节机关系统 `_initHazards/_updateHazards`（落火/横风/地火喷口/毒雾/影刺/冰锥/寒潮/滑地/王座雷火）；中 Boss 触发/首杀永久/半血提示；章节通关/评级/首通/重复/S 奖励/下一章/全通/试炼结算；武器/技能/皮肤/连携/爆发乘区接入 `resolvePlayerMelee`；处决定格与处决后免疫；`aegisBurst`；死亡/休息清理爆发/护盾；快照补齐章节/武器/皮肤/技能/材料/签到/试炼/爆发/护盾/章节结算；快照无终 Boss 章节空安全 |
| `src/game/player.js` | 武器帧/倍率/段数/范围/破势/暴击/处决阈值/霜灼覆盖；技能等级表驱动（伤害/冷却/耗精/无敌/段数/半径/陨石/终段）；新增 `flame_wave`（直线穿透+灼烧）与 `ember_aegis`（护盾/反伤/爆裂/刷新）；技能连携与爆发态攻速；闪避取消后摇（含每动作 1 次/仅后摇）；处决后免疫冷却；皮肤/特效读取接口与配色；试炼词条对生命/药瓶/攻速/移速生效 |
| `src/game/enemies.js` | world 感知（groundY/arena/宽度）；波次 spawn；中 Boss 标记与场地；章内普通怪血量倍率（Boss/中 Boss 固定 PRD 数值）；试炼韧性修正；半血提示；新怪与中 Boss 攻击帧；影缚骑士按章节 Boss 处理（BossAI + 场地） |
| `src/render/pixel-art.js` | 皮肤配色映射到玩家像素调色板（披风/余烬/围巾/刀光等）；残影/刀光按皮肤与特效皮肤取色 |
| `src/render/renderer.js` | 新增 6 章程序化背景/地面/场景道具（废墟/长桥/熔炉/墓道/霜塔/王座）、视差、章末出口光；`rect/poly` 支持 alpha；章节地面使用 `world.groundY`；旧 3 区域以 `game.chapterId` 为空时保留（兼容旧测试） |
| `src/ui/ui.js` | Game 以 `chapters:true` 启动；营地 6 页签渲染与操作（进入章节/武器升级与装备/技能升级/皮肤与特效装备/签到/试炼/新手计划/殿堂入口）；章节结算面板与继续/回营地/再战；章节/中 Boss/寒潮/爆发/cut-in/技能连携事件；HUD 营地入口、章节标题横幅、8 战技冷却/锁态；教学分流文案更新；商店版无开发项 |
| `index.html` | 营地入口（标题/HUD/暂停）、营地面板、章节结算面板、汉字 cut-in、8 战技按钮（新增炎龙/壁垒）、`chapters.js`/`activities.js` 脚本加载 |
| `css/style.css` | v1.2 右侧 2×4 战技网格 + 动作组底部一行；营地/结算/cut-in/资源栏/签到格/试炼词条样式；HUD 图标命中区/矮屏暂停/结算按钮 ≥44；移动端 667/844 首屏可操作 |
| `scripts/build-taptap-v1.2-package.js`（新） | v1.2 候选包：排除 `src/core/mock-ad.js`、剔除 `BUILD:DEV-*` 块、移除测试设置行、剥离调试句柄/QA 逃逸口、静态门禁、zip 单目录、`--check-archive` 同时校验 v1.1 zip `e2b17244…` 与 v1.0 store zip `95018b24…` |
| 测试 | 新增 `tests/unit/v12.test.js`（25 项）、`tests/e2e/v12-flows.js`（14 项）、`tests/e2e/store-v12-smoke.js`（34 项）；重写 `tests/qa/sim-playthrough.js`（6 章）；更新 `tests/unit/combat.test.js`/`save-progression.test.js`/`layout-audit.js`/`perf-mobile.js`/`ad-flows.js`/`playthrough.js`/`qa/bot-core.js` |

## 3. 数值与规则落地（以 `01-prd.md` 为准）

- **章节**：6 章宽度 1400/1600/1800/1900/2000/2000，每章 2 祭坛、至少 1 种独立危险机制、独立敌人组合与首通奖励；解锁按前一章 `cleared`；评级 S=用时≤S 线且死亡 0 且受击≤2，A=用时≤A 线且死亡≤1，其余 B；重玩取最高评级、首通只发一次、S 首达额外材料 20 + 余火 30。
- **中 Boss/精英**：熔炉守卫 240/55（锤击/冲撞/喷口爆发，半血过热）、霜影骑士 260/58（霜闪/三连/寒潮，半血加速 + 必放寒潮）、影缚骑士 210/40（连突/束缚斩）；首杀永久、余火与首杀材料按 PRD。
- **终 Boss**：无冠者 330 血、P2 ×1.08 伤害/×1.18 移速/×0.86 冷却、P1 不可一击跳过二阶段；ch6 不额外乘章节血量倍率（保持 330）。
- **武器**：Lv1→5 余火 120/220/360/520、材料 20/35/55/80（Lv4 + 幽影尘 20、Lv5 + 霜晶 30），伤害 +6/12/18/25%、前摇 -3/-6/-9/-12%、破势 +5/10/15/20%、Lv4/5 暴击 +2%/+4%；各武器普攻/重击差异与技能倾向按 PRD。
- **皮肤**：收藏加成按已拥有累加并按上限裁剪（余火 +2%、生命 +3%、灼烧/霜灼 +3%、完美闪避返还 +1）；生命加成只放大基础 120，不放大被动/淬火；不拥有皮肤/不签到可通关；血月系仅签到获取。
- **技能**：8 技能 Lv1 与 v1.1 一致；伤害每级 +8%、冷却每级 -4%、Lv3/Lv5 无敌 +0.02/+0.04（上限 0.75）；flame_whirl Lv3 3 段、shadow_raid Lv3 4 段、skyfall Lv3 双陨石/Lv5 三陨石、finale Lv3/5 六段（追加段 + 终段）；升级消耗与归属材料按 PRD；flame_wave 伤害 48/冷却 10/耗精 34/无敌 0.34/射程 220/宽 40/穿透/灼烧；ember_aegis 护盾 20% 最大生命/5s/反伤 18/削韧 16/半径 70/0.5s/爆裂 14/冷却 12/耗精 30/无敌 0.40。
- **活动**：签到 7 天奖励、断签重置、第 8 天循环、补签 200 余火每自然周 1 次、限定不重复；试炼每日 3 次、2 词条确定性、首通余火 60 + 材料 12 + 技能结晶 2、重复 40 + 8、失败 10；新手 7 目标。
- **爽感**：`comboBurst`/`executeFx`/`dodgeCancel`/`skillChain`/`finisher` 参数全部入 config；伤害乘区顺序为武器/攻击基础 ×(1+临时加算)×(1+连击)×(1+爆发)×连携×破防×暴击，保持 v1.1 公式扩展。
- **广告/同意/隐私**：未改 `src/core/ads.js`、`mock-ad.js`、`revive-fsm.js` 规则与文案；ad-flows 全绿。

## 4. 存档兼容（v2→v3）

- `saveKey` 不变，`SAVE_VERSION=3`；v2 旧档加载自动迁移并写入 v3；再次加载不重复补发（幂等）。
- 已通 v1.1（`bossDefeated=true`）：视为通 ch1–ch6；补发 5 武器（Lv1）、灰烬旅人/熔炉守望/幽影行者/霜烬亡魂皮肤、霜蓝/黄金圣焰特效、flame_wave/ember_aegis；材料折算 `ember_crystal=30×min(n,3)`、`shadow_dust=40×max(0,min(n-3,1))`、`frost_shard=40×max(0,n-4)`、`skill_shard=5×n`（finale 已持有再 +20）；不自动赠送签到限定血月系。
- 未通关旧档：`checkpointIndex>=1` → ch1 已通、`eliteDefeated` → ch2 已通，只补发对应解锁；其余保守不补。
- 不丢：余火/淬火/已解锁技能与被动/成就/碑文/祭坛/精英与 Boss 状态/广告计数/`firstLaunchAt`/`deathsThisJourney`/同意状态（独立键）/统计/设置/余火堆。
- 新档默认值完整（chapters/weapons/skins/fxSkins/skills/materials/signIn/trials/novicePlan/emberTier/allCleared）。

## 5. 右侧键位与布局（已按 UED `02-ued-layout-v12.md` §2 落地）

- **动作组保持 v1.1 L 形**：普攻（72/84）右下、闪避在普攻左、重击在闪避上、格挡在普攻上、饮药在闪避左；坐标公式与 UED §2.3 表一致（844 普攻 760..832×308..380、格挡 772..820×254..302、饮药 646..694×332..380 等）。
- **战技轨 `#skill-grid.skill-rail`**：右缘锚定，位于格挡键上方（`bottom = ctl-bm + ctl-atk + gap-atk-guard + ctl-btn + rail-bottom-gap`）；宽屏 8 技能 **4×2**（844 整体 628..832×142..242，单键 48/gap4；1280 1016..1264×424..544，单键 56/gap8），667 窄屏 **3×3**（503..655×77..229，单键 48/gap4，第 9 格为 `.skill-cell-empty` 占位）；6 技能时为 3×2。槽位映射由 `ui._layoutSkillRail()` 写入 `grid-row/column`（底排 = 槽 0..cols-1，向上递增），`#touch-controls[data-skill-count="8"]`、`#skill-grid[data-layout="rail8"]`。
- **不重叠/不遮挡**：`CORE = x∈[0.26W,0.74W] × y∈[0.20H,0.82H]`；三档下战技左缘均 ≥0.74W、中心 x >60%W，全部常驻战斗按钮（含战技、普攻、动作、饮药、交互、摇杆底座）与 CORE 交集为 0；战技轨与动作组/HUD/交互胶囊零重叠；`#combo` 移到左侧，`#interact-wrap` 底部居中贴底。
- **摇杆**：`#joystick-zone` 固定 `42vw`，删除 v1.1 的「按战技栏左缘写内联 `--joy-zone-right`」逻辑；三档实测 354/280/537.6px，均不压右侧战技轨。
- 实测尺寸：844/667 战技 48、普攻 72、摇杆底座 112；1280 战技 56、普攻 84、摇杆 128；触屏无 `.keycap`；三档 `layout-audit` 89 checks 全过。
- **仍存结构差异**：UED 建议营地独立 `#screen-camp` 场景 + 吸底 `#camp-actionbar` + 二级外观 subtab/红点；本实现以 `#panel-camp` overlay + 页签内嵌卡片 + 顶栏返回/设置/隐私按钮承载，页签命名与 `data-camp-tab` 已对齐（chapters/weapons/skills/appearance/activity/codex）。

## 6. 活动与合规口径

- 签到/试炼/新手计划全部本地日期与本地存档，不联网、不收集个人信息、无排行榜；补签只消耗游戏内余火；限定皮肤/特效不可付费或广告获得。
- 营地活动页明确「游戏内虚拟资源，离线本地、不收集个人信息」；无「观看广告领签到奖励」入口；签到/试炼不看广告也可参与。
- 广告不回退：无广告可通关 6 章（sim/浏览器双端验证）；广告三入口、首启 60s、20s 冷却、重燃/守护/祝祷与同意/隐私全部保持 v1.1 行为并通过 ad-flows 71 checks。
- 未新增付费/内购/抽卡/实物/现金/外链/第三方素材/SDK。

## 7. 测试与证据（真实执行）

> 日志目录：`games/ashen-vow/tests/qa/v12/`（研发自测；未覆盖 QA 的 `qa-*` 日志）；最终结果见 §7.1。

### 7.1 最终结果（本轮交付时实跑）

| # | 命令（`cd games/ashen-vow`） | 结果 |
|---|---|---|
| 1 | `node --test tests/unit/*.test.js` | exit 0；**215 tests / 215 pass / 0 fail**（v1.1 190 项语义更新后全过 + v1.2 新增 25 项） |
| 2 | `node tests/qa/sim-playthrough.js` | exit 0；6 章全部 cleared（ch1:A / ch2:A / ch3:S / ch4:A / ch5:S / ch6:S）、victory=true、simTime 136.5s、deaths=0、8 技能全解锁、allCleared=true、终 Boss maxHp 330 / phase 2 / dead、adRevives=0 |
| 3 | `node tests/e2e/playthrough.js 1280 720 0 granted` | exit 0；verdict=true、skills8=true、allCleared=true、deathsOk=true、adRequests=0、adClicks=0、fps=60、pageErrors=[]、consoleErrors=[] |
| 4 | `node tests/e2e/playthrough.js 844 390 1 declined` | exit 0；verdict=true、skills8=true、allCleared=true、deathsOk=true、adRequests=0、adClicks=0、fps=58、pageErrors=[]、consoleErrors=[] |
| 5 | `node tests/e2e/v12-flows.js` | exit 0；**pass=14 / fail=0**：营地武器升级/技能升级/皮肤与特效装备/7 日签到/每日试炼进入与结算/征程 ch1 进入与锁章/首通 S 评与 ch2 解锁/继续征程 ch2 独立地图与机关/武器切换生效/无错误 |
| 6 | `node tests/e2e/ad-flows.js all` | exit 0；**pass=71 / fail=0**（含首启 60s/20s 冷却/重燃/守护/祝祷/失败降级/无宿主/8 战技键右移与中央视野断言） |
| 7 | `node tests/e2e/layout-audit.js` | exit 0；**pass=89 / fail=0**（三档 UED 战技轨/CORE/L 形动作组/42vw 摇杆/营地 6 页签/章节结算/死亡面板/隐私/44px 命中区） |
| 8 | `node tests/e2e/perf-mobile.js` | exit 0；**pass=29 / fail=0**；采样（UED 布局后）：1280×720 标题 60.5 / 6 技能 60.2 / BossP2 60.3（minBucket 60）；844×390@dpr2 待机 60.4 / 6 技能 60.1 / BossP2 59.8（minBucket 60/60/56）；`frameMsAvg` 16.7–17.2ms；全部场景均值 ≥55（目标 60）。headless 软件渲染存在单次采样波动（更早复跑曾出现 1280 6 技能 54.8、844 6 技能 57.2 的离群采样，复跑恢复 ~60） |
| 9 | `node tests/e2e/store-v12-smoke.js` | exit 0；**pass=34 / fail=0**（静态门禁/双归档 hash/正式包无 QA 句柄/无 Mock/无外网/营地 6 页签与签到/无宿主降级/fake window.tap isEnded=false 不发奖与 isEnded=true 复活） |
| 10 | `node tests/e2e/store-v11-smoke.js` | exit 0；**pass=27 / fail=0**（v1.1 归档包冒烟，归档未改动） |
| 11 | `node scripts/build-taptap-v1.2-package.js --check-archive` | exit 0；23 文件、`ashen-vow-h5-v1.2.zip` **234,176 B**、SHA-256 **`caa1f1611eb2262ffb91c79da905bedc1616f6a155a41254bfdc7da0eb47cdae`**；v1.1 zip `e2b17244…` 与旧归档 `95018b24…` 均未变 |

### 7.2 与 v1.1 回归的关系

- v1.1 的 190 单测中，因 v1.2 配置增量需要更新预期的地方仅：技能数 6→8、成就数 10→14、存档版本 2→3、终式/天陨测试隔离技能连携（新增机制）、内嵌模拟通关改为 6 章/8 技能/allCleared、快照/统计新增字段；其余 v1.1 广告、复活、受击无敌、余温、连击、余火堆等断言保持并通过。
- 广告规则代码未改；ad-flows 从 69 增至 71 checks 全过；v1.1 候选包构建脚本未改动、v1.1 zip hash 未变。

## 8. 偏差、简化与未完成项（如实列出）

1. **UED 营地结构差异**：战技轨/动作组/CORE/摇杆已按 UED §2 落地；但营地为 `#panel-camp` overlay（6 页签 + 卡片 + 顶栏返回/设置/隐私），UED §4 建议独立 `#screen-camp` 顶层场景、吸底 `#camp-actionbar`、外观二级 subtab、红点与卡片选中态。功能与可测点（≥44、可滚动、无横向溢出、6 页签命名）已覆盖；若 QA 按 UED 精确 DOM id 验收，需要追加一次结构改造。
2. **余火难度（§4.5，P1）**：已落 `emberTier` 字段、存档与战斗倍率（敌人伤害 +25%、Boss/中 Boss 生命 +20%、掉落 +30%），但**未做章节卡片开关 UI**；不阻塞 P0。
3. **ch3 可击碎熔炉**：PRD 的「击碎熔炉全场爆炸 30 伤 + 晕眩守卫 1.2s」未实现；ch3 已有地火喷口机关与中 Boss 完整流程，作为简化项记录。
4. **每日前 3 次章节通关材料 1.25× 加成**：未实现（重复通关目前给固定重复材料），不阻塞 P0；签到/试炼/首通成长路径已可支撑 30 分钟目标。
5. **试炼词条细节**：已实现敌人伤害/玩家攻速、最大生命 -20%、连击额外 +5%、敌人数量 +30%、余火 +25%、移速 +12%/倒计时、灼烧 +50%、敌人韧性 -15%、药瓶回复 -30%、击杀回复 +50%；`trial_pace` 的「闪避冷却 -20%」未接线（其余生效）。
6. **皮肤/特效表现**：玩家像素配色、残影、刀光色板已切换；受击闪白/处决专属色相仅部分走皮肤色板；技能 Lv3/Lv5 主要是数值/形态与部分 cut-in，「每个 Lv5 专属汉字 cut-in」未逐个实现（爆发/处决/连携/章节结算有 cut-in）。
7. **Boss 演出**：中 Boss/终 Boss 击杀慢动作/清屏/闪色/震屏已接入；终章 roar 转场沿用 v1.1 表现 + 章节色板，未新增独立「断冠之怒」cut-in。
8. **真机/真实 TapTap 宿主/平台广告能力/提审**：未验证（沿用 v1.1 外部门禁 OBS-V11-07）；候选包仅本地构建，未上传。
9. **章节节奏与难度**：模拟 Bot 6 章 0 死亡（自动成长 + 机器人精度高于真人）；PRD 人类 60–90 分钟与设计死亡次数需真人试玩复核；数值集中 config，可在 ±15% 内微调。
10. **`02-ued-layout-v12.md` 缺失导致教学/坐标待对齐**：触屏教学已按右侧 8 键与营地更新，UED 定稿后需同步文案/坐标。

## 9. 候选包与旧归档

- 产物：`release/taptap-v1.2/ashen-vow/`（23 文件）+ `ashen-vow-h5-v1.2.zip`（234,176 B，SHA-256 `caa1f1611eb2262ffb91c79da905bedc1616f6a155a41254bfdc7da0eb47cdae`）+ `build-info.json` + `README.md`。
- 静态门禁：无 `mock-ad.js`/Mock/本地测试/测试开关/10 秒/`window.AshenVow`/`AV_STORE_RELEASE_QA`；8 战技/营地/章节结算/cut-in 保留；设置测试行移除；CSS 不隐藏同意/广告/隐私入口。
- 无宿主降级：`window.tap` 缺失时广告入口隐藏、0 请求、可完整游玩；候选包商店模式保留营地/签到/试炼/成长（全部游戏内资源）。
- 旧归档：`release/taptap-v1.1/ashen-vow-h5-v1.1.zip` SHA-256 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72` 未变；`release/taptap-store/ashen-vow-h5-store.zip` SHA-256 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962` 未变（29 项）。
- 构建：`node scripts/build-taptap-v1.2-package.js --check-archive`；验证：`node tests/e2e/store-v12-smoke.js`。

## 10. 待 QA / UED / 法务 / PM / owner

- QA：按 `01-prd.md` §5 与 `07-qa-plan.md`（若落盘）复跑本报告 §7 命令、真机手感/安全区/性能复测，独立验证章节机关/中 Boss/签到/试炼/存档迁移与候选包。
- UED：补 `02-ued-layout-v12.md` 并核对右侧 8 键坐标/营地页签/章节结算/触控目标；如与 §5 不同请回研发微调。
- 法务：复核签到/试炼/新手计划文案与限定虚拟奖励（第 3 天特效、第 7 天皮肤）无付费/抽奖/实物口径；沿用 `04-compliance-v12.md`。
- PM/运营：确认首通奖励、重复材料、签到奖励与商店文案（`05-ops-events-v12.md`）与实现一致；确认「余火难度/熔炉击碎/每日 3 次加成」是否排入后续小版本。
- owner：验收后按授权推进上传/提审（本轮未上传、未提审、未改平台后台）。


## 11. Wave3 P2 收尾（BUG-V12-09 / BUG-V12-12，2026-12-22）

> 说明：Wave3 修复轮主体由 lead 在 `47e045b`/`3280891` 完成并已通过 QA 独立内部验收（`16-qa-closure-v12.md`：P0=0、P1=0）。该关闭报告列出的「发布前建议」中，BUG-V12-09（`adSimMode` 死字段/引用）与 BUG-V12-12（红点 seen/标题与 HUD 营地入口）为 H5 侧遗留 P2/P3，本次续做关闭；未改动其他角色文档、旧归档与 QA 证据。

### 11.1 BUG-V12-09：移除 adSimMode 死字段与死 UI
- `src/core/storage.js`：删除 `AD_SIM_MODES` 与 `settings.adSimMode`（默认设置现为 `{sound, haptics, asylum}`）；旧档中残留的 `adSimMode` 在 `normalizeSave`/`normalizeSettings` 时直接忽略并丢弃，不再写回。
- `src/game/game.js`：默认 settings 去除 `adSimMode`。
- `src/ui/ui.js`：删除 `applyAdModeToService`、开发设置 `#setting-ad-mode` 缓存/监听/渲染逻辑；`ensureAdService` 不再传 `mode`（真实 TapTap 服务与开发 Mock 服务默认行为不变，开发 Mock 仍为完整观看；单元测试可直接向 `AV.createAdService` 传 `mode` 验证失败/取消）。
- `index.html`：删除 `#setting-ad-mode-wrap` / `#setting-ad-mode` 设置行（开发构建与候选包均无此 UI）。
- `scripts/build-taptap-v1.2-package.js`：不再需要构建期删除设置行；静态门禁新增 `/adSimMode/`（与既有 `/setting-ad-mode/` 并存），候选包任何文件命中即构建失败。
- 兼容性：v1/v2 旧档带 `adSimMode` 时加载不报错、字段被丢弃；真实广告/同意/隐私/复活门控代码未改。

### 11.2 BUG-V12-12：红点 seen 持久化 + 入口红点
- `src/core/storage.js`：存档新增 `ui: { campSeen: {} }`（默认值、v1/v2→v3 迁移、normalize 白名单仅保留 6 个页签 key、长度上限 120），支持 `ui.campSeen` 备份/归一化/幂等；`saveKey` 与版本号不变。
- `src/ui/ui.js`：
  - `_campBadgeKeys()` 为 6 页签生成「当前可行动状态 key」（征程：已解锁未通关状态串；武器/战技：可升级数量+拥有/解锁数；外观：已拥有未装备数；活动：本地日期+连续天数+今日是否可领+试炼剩余次数；殿堂无红点）。
  - `_campBadges()` 以 `key !== save.ui.campSeen[tab]` 判定未读；`_markCampSeen(tab)` 在「切换页签、关闭营地、执行营地操作（升级/装备/签到/补签/试炼开始）、从营地进入章节/试炼、行动栏跳转页签」时写入已读并保存（仅 key 变化时写盘，不反复闪烁/写存档）。
  - `_refreshCampBadges()` 更新页签红点与 `aria-label`，并同步标题入口 `#btn-title-camp .red-dot`、HUD 入口 `#btn-camp-hud .red-dot`、暂停菜单 `#btn-pause-camp .red-dot`（任一页签有未读可行动内容即显示入口红点）；`init`/`syncChrome`/`refreshTitle` 均刷新。
  - 新鲜档：征程（ch1 可挑战未访问）与活动（签到可领/试炼 3 次）2 个页签红点 + 标题/HUD/暂停入口红点；访问页签/关闭营地后对应红点清除并持久化；刷新页面后保持已读；新解锁章节/新可升级/新可领状态变化后再次出现。
- `index.html` / `css/style.css`：三个营地入口按钮内加入 `.red-dot.is-hidden` 元素；红点绝对定位右上角，不改变按钮尺寸/命中区/布局。

### 11.3 测试与证据（本次 P2 收尾真实执行，日志 `tests/qa/v12/h5-p2-*`）
| 命令（`cd games/ashen-vow`） | 结果 |
|---|---|
| `node --test tests/unit/*.test.js` | exit 0；**216 tests / 216 pass / 0 fail**（新增/更新 `adSimMode` 丢弃、`ui.campSeen` 归一化断言） |
| `node tests/e2e/v12-flows.js` | exit 0；**pass=21 / fail=0**（新增 7 条红点断言：新鲜档入口 3 处红点、页签 2 个红点、访问清除、关闭写 seen、刷新持久化、重开无红点、签到领取后不重新冒点） |
| `node tests/e2e/ad-flows.js all` | exit 0；**pass=71 / fail=0**（设置面板断言升级为设置行/选择器不存在且存档无 `adSimMode`） |
| `node tests/e2e/layout-audit.js` | exit 0；**pass=101 / fail=0**（红点定位不改变三档布局/命中区） |
| `node tests/e2e/store-v12-smoke.js` | exit 0；**pass=35 / fail=0**（静态门禁新增 `adSimMode`，候选包无该字段/设置行） |
| `node tests/e2e/store-v11-smoke.js` | exit 0；**pass=27 / fail=0**（v1.1 归档与旧冒烟不回退） |
| `node tests/e2e/perf-mobile.js` | exit 0；**pass=29 / fail=0**；1280×720 标题 60.7 / 8 技能 60.1 / BossP2 60.2；844×390@dpr2 待机 60.5 / 8 技能 60.2 / BossP2 59.8（minBucket 60/60/56），`frameMsAvg` 16.7–17.2ms |
| `node tests/qa/sim-playthrough.js` | exit 0；6 章全 cleared（A/A/S/A/S/S）、victory=true、deaths=0、8 技能、allCleared=true、终 Boss 330/phase2 |
| `node tests/e2e/playthrough.js 1280 720 0 granted` | exit 0；verdict=true、skills8=true、allCleared=true、adRequests=0、fps=58、无页面错误 |
| `node tests/e2e/playthrough.js 844 390 1 declined` | exit 0；verdict=true、skills8=true、allCleared=true、adRequests=0、fps=60、无页面错误 |
| `node scripts/build-taptap-v1.2-package.js --check-archive` | exit 0；23 文件；zip **239,346 B**、SHA-256 **`8ca79d02a00440c6aff2eb7455411ef8510d69d0a217614d6d72fc17617f3e0c`**；v1.1 zip `e2b17244…`、旧商店 zip `95018b24…` 均未变 |

### 11.4 交付边界与后续
- 新候选包：`release/taptap-v1.2/ashen-vow-h5-v1.2.zip`（239,346 B，`8ca79d02…`）；原 `2c7e7777…`（238,381 B）为 P2 收尾前基线。
- 仍需：QA 对 `8ca79d02…` 做一次快速复验/更新关闭报告 hash（BUG-V12-09/12 可据此关闭）；其余平台门禁（owner 隐私声明口径、备案 46899、平台预检、商店页/截图/隐私四处更新、owner 上传/提审授权）与真机/真实 TapTap 宿主/真人时长验证仍不在本轮范围，未上传、未提审、未改平台后台。
- 仍未做（非阻塞 P2/P3，UED 增强项 OBS-V12-02）：章节详情抽屉、外观二级 subtab/预览、武器属性对比色条、章节缩略图、代码清理等。
