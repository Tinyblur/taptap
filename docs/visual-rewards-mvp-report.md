# 视觉奖励 MVP（五套主题接入）研发交付报告

> 分支：`Tinyblur/visual-rewards-mvp`（基于 `main` 9fcdce8 新建独立分支；**未合并/未推送 main、未发布/未提审**，未修改活动/官方帖/商店页/隐私政策正本）
> 实现日期：2026-12-20
> 依据：`docs/ued-spec.md` v1.7 §16–§19、`docs/skin-reward-plan.md`、`docs/ops/skin-reward-ops-plan.md`、`assets/skins/{starry,dawn,abyss,neon}/skin.json` 与 `assets/README.md`
> 范围：默认/星夜/晨曦/深海/霓虹五套主题整套装备；纯视觉、确定性解锁、无随机/付费/广告/分享解锁；不换 `start_bg`/分享卡/槽位栏/按钮/文字/面板 UI。

---

## 1. 实现清单

### 1.1 新增/修改文件

| 文件 | 类型 | 说明 |
|---|---|---|
| `src/js/core/rewards.js` | 新增（纯函数，`DDX.Rewards`） | 五套主题定义（名称/说明/条件行逐字 §18.1）；解锁判定（§18.5）；`ddx_rewards` 状态归一化/旧三字段兼容/装备/seen；提示高亮最终色（§18.3）；五主题 VFX 色板/参数（§18.4）；隐私本地数据待法务接口 |
| `src/js/core/storage.js` | 修改 | 新增 `ddx_rewards`（`{v:1,selected:{theme},seen:{}}`）；`ddx_daily` 追加 `totalDone`/`maxStreak` 解析与旧档保守回填；损坏/不可用/隐私模式静默降级；不改写既有 key；`ddx_skin` 不启用 |
| `src/js/core/daily.js` | 修改 | `updateDaily` 追加累计打卡 `totalDone`（每自然日只计 1 次，同日多次不重复计）与 `maxStreak`（只增不减，断签不清零）；旧档回填 `totalDone=max(history 有效条目, streak)`、`maxStreak=max(maxStreak, streak)`；31 天 history 裁剪不影响累计值 |
| `src/js/assets.js` | 修改 | 默认 manifest/键/文件完全不变；新增四套 skin manifest（16 牌面 + board_bg + 4 粒子 + 4 彩带 = 25 张）；`loadTheme`（整套懒加载）、`loadThumb`（5 张缩略图懒加载）、`configure(basePath)`；仅本地相对路径 |
| `src/js/fx.js` | 修改 | 五主题 VFX（粒子/双环/连消字/彩带/拖尾/落位星点/氛围星点/flash/glow tint）；分层拆分 L0a/L0b/L1a/L2a；默认主题参数/观感保持 v1.1（仅层序归位）；模态清空、失败清空；减少动效与 R-209 降档门控；`clearAll`/`_debug` 新增计数全归零 |
| `src/js/render.js` | 修改 | 牌面/board_bg 支持当前主题资产（默认原文件）；提示高亮移至 L1b 独立绘制（默认 `#FFC400` 原样；星夜/晨曦/深海/霓虹按 §18.3 最终色 + 双描边）；暗牌不叠 35% 蒙层（沿用 `_dark`） |
| `src/js/scenes.js` | 修改 | S1 主题入口胶囊（x=252..428、命中 192×88、计数 X/5、红点）；主题面板（固定头/底 + 单列滚动 5 卡 620×248/间距 16/缩略图 200×200/按钮 180×88；拖拽>10px 不点击、滚轮每格 60、滚动条 6px/热区 32、初始定位当前主题）；四态+加载中；加载失败保持原主题+Toast；解锁提示复用成就 FIFO 队列（模态暂停）；打开面板全部 seen 并移除未播放主题提示；通用模态清空 VFX；R-209 帧率采样（内存态 `ddx_lowfx`）；默认主题像素回归 |
| `src/js/main.js` | 修改 | 注入资产根；启动读取 `ddx_rewards`，仅 selected 非默认时懒加载当前主题；启动加载失败静默回退默认渲染并保留 `selected` 下次重试 |
| `src/index.html` | 修改 | 引入 `js/core/rewards.js` |
| `tests/test-core.js` | 修改 | 既有 daily/storage 断言同步追加新字段（见 §2.1）；新增 15 组 rewards/storage/daily/assets/隐私接口单测 |
| `tests/e2e/run-e2e.js` | 修改 | 新增 v1.7 主题 E2E 段（43 项检查：T-01~T-39，三视口循环）；补充失败资源定位日志 |
| `tests/e2e/render-perf.js` | 修改 | 由默认主题扩展到五主题逐套第 10 关 FPS/像素/堆内存验证；端口支持环境变量 |
| `tests/e2e/default-baseline.json` | 新增 | 默认主题固定 seed 第 1/2/8 关画布像素哈希基线（v1.1 commit 9fcdce8 实测） |
| `tests/e2e/capture-theme-previews.js` | 新增 | 实机对比素材采集脚本（五主题同状态 + 主题面板 + 主界面） |
| `tests/e2e/measure-theme-perf.js` | 新增 | 首屏/切换耗时、JS 堆内存、运行期包体测量脚本 |
| `assets/preview/mvp/` | 新增（验收素材，不入运行包） | 10 张实机截图 + 2 张对比拼图（见 §5） |
| `docs/test-plan.md` | 修改 | 追加 §13 视觉奖励 MVP 验收用例（T-01~T-39 对应） |
| `docs/visual-rewards-mvp-report.md` | 新增 | 本报告 |

### 1.2 五主题文案与解锁（逐字对齐 UED v1.7 §18.1）

| 顺序 | id | 名称 | 说明 | 条件行 | 判定 |
|---|---|---|---|---|---|
| 1 | `default` | 默认 | 经典原版 · 奶油底牌面 | 初始主题 | 恒解锁；默认主题不作为「新解锁」弹提示/亮红点（初始主题） |
| 2 | `starry` | 星夜 | 深空星卡 · 星夜特效 | 通关第 10 关解锁 | `ddx_progress>=10 \|\| ddx_stars['10']>=1` |
| 3 | `dawn` | 晨曦 | 奶油日光卡 · 晨曦天空 | 通关第 5 关解锁 | `ddx_stars['5']>=1 \|\| ddx_progress>=6`（旧档已过第 5 关立即解锁） |
| 4 | `abyss` | 深海 | 深蓝荧光卡 · 深海特效 | 每日挑战累计打卡 7 天解锁 | `ddx_daily.totalDone>=7`（旧档回填 `max(history 有效条目, streak)`；不要求连续） |
| 5 | `neon` | 霓虹 | 暗夜霓虹卡 · 赛博特效 | 单局达成 5 连消解锁 | `ddx_achv.a_combo5`（旧档已有记录即补评估；无记录不推测） |

- `a_rescue` 不映射任何主题；无随机/付费/广告换/分享解锁/人工核验。
- 深海按「累计打卡 7 天」实现；**备选「连续打卡 3 天」未实现**（可作为后续配置/产品最终口径切换，文案与判定需同步）。
- 旧档补评估在启动/进入 S1 时按现有数据实时派生，幂等；只在查看提示条完成或打开主题面板时写 `seen`，不改既有 key；`ddx_rewards` 只追加。
- 默认主题不弹「主题解锁 默认」、不亮红点（初始主题语义；`newUnlockIds` 排除 default）——避免首次启动噪音，其余口径严格按 §18.5。

### 1.3 存档与降级

- `ddx_rewards`：`{"v":1,"selected":{"theme":"default"},"seen":{...}}`；兼容 v1.6 三字段 `selected:{tile,bg,fx}`（三字段一致时等价识别，否则回退 default）；`selected` 仅允许已解锁主题，否则回退 default；`seen` 只追加、不覆盖已有值。
- `ddx_daily`：`totalDone`/`maxStreak` 只追加；旧档读取时派生但不写回（不覆盖原字段）；同日重玩只计 1 次；回拨时间不增加；31 天 history 裁剪不丢累计值；损坏字段保守回退。
- `ddx_rewards` / `ddx_daily` 损坏、localStorage 不可用（隐私模式）、启动主题图片加载失败：均静默降级默认主题/默认数据，不阻塞游戏；已装备但启动加载失败保留 `selected` 下次启动重试。
- `ddx_lowfx` 仅内存态、不写 localStorage、不弹窗。

### 1.4 懒加载与资源

- 默认主题 manifest 59 个键/路径完全不变（v1/v1.1 回归）；默认首屏 0 个 `/assets/skins/` 请求。
- 主题整套：16 牌面 + `board_bg` + 8 fx（4 粒子 + 4 彩带）= 25 张；切换时懒加载新主题，成功后释放旧主题引用（仅默认 + 当前主题常驻）；失败保持原主题 + Toast「主题加载失败，请稍后再试」。
- 面板缩略图仅按需加载每主题 5 张（`board_bg` + circle/star/heart 明牌 + circle 暗牌），面板关闭释放；不预加载全部。
- 无外网请求、无新增权限（E2E 全请求审计 + 静态敏感 API 扫描）。

### 1.5 面板/交互（UED v1.7 §18.2）

- S1 胶囊：176×52 @(252, 安全区+20)，命中 192×88 @(244, 安全区+2)，与成就胶囊（x24..236）间距 8；计数 `X/5`（默认计入）；红点 14px `#FF6B6B` 圆心 (420, 安全区+28) 3px 白描边；不遮挡 12+/健康忠告/隐私入口/底部栏。
- 面板：680×H @x=35、顶 y=380，`H=min(1040, bottomY-20-380)`，`bottomY=logicalH-安全区-76`；遮层 0.45 淡入 150ms（减少动效 80ms）；弹入 0.9→1 200ms easeOutBack（减少动效 80ms 淡入）；圆角 32、底 `#FFF6E9`。
- 固定头部：标题「主题」、进度「已解锁 X / 5」、副标题「整套装备：牌面、对局背景与特效一起切换」、关闭 X(56×56，命中 88×88)；固定底部：提示行「主题为整套装备，切换后立即生效」、底部「关闭」300×88。
- 视口 x25..655、y124..H−128 裁剪；行 620×248 @x30、间距 16；内容高 1304；`maxScroll=max(0,1304-视口高)`（375×667=698；390×844/428×926=516）；行内缩略图 200×200、名称/说明/条件行/按钮 180×88；按钮文案/样式四态+加载中；锁标/灰度 45% 缩略图；骨架 `#F2ECE2` + 100ms 淡入（减少动效直接显示）。
- 交互：视口内 pointerdown 起点，垂直位移 >10 逻辑像素进入拖拽（1:1 跟手，松手不触发按钮点击）；滚轮仅视口内生效每格 60 逻辑像素；滚动条 6px `#E0D5C3`、轨道 y132..H−136、滑块高 `max(40, 视口高²/内容高)`、拖动热区 x644..676 宽 32；滚动 clamp；初始定位当前使用中主题（行完全在视口外时行顶对齐视口顶，否则 0）；不穿透底层 S1。
- 状态机：使用中/已解锁·未装备/未解锁/加载中；防连点不重复加载/不重复写存档；装备成功 Toast「已装备「〈主题名〉」主题」2000ms；失败 Toast「主题加载失败，请稍后再试」2000ms；加载中按钮底 `#EDE6DA` 字 `#8D6E63`。

### 1.6 VFX / 渲染

- 分层（自下而上）：L0a 氛围星点（仅 S1、仅非默认主题、Zone A 顶部空白带 + Zone B 左右窄带裁剪、≤12、α≤0.35、24Hz、对局内 0）→ L0b 飞牌拖尾/落位星点（牌下、≤2/帧、活动 ≤8、≤120ms、落位 ≤4）→ L1a 牌堆局部 VFX（双环/粒子/连消浮字/闪光 tint，非默认主题裁剪 `layout.pile`，默认主题保持 v1.1 观感）→ L1b 提示高亮（默认 `#FFC400` 3px+glow+脉动；星夜 `#8FE3FF`、深海 `#8CF4FA` 4px+glow；晨曦 `#FF7A3D` 内 4px+外 2px `#5D4037` 双描边+glow；霓虹 `#3DF5FF` 内 4px+外 2px `#120A24` 双描边+glow；减少动效静态）→ L2 结算遮层 → L2a 胜利彩带（60 条，遮层之上、结算面板之下）→ L2b 结算面板 → L3 模态 → L4 Toast/解锁提示条 → L5 转场。
- 主题参数：粒子 12（combo≥2→14，上限 16，寿命 380ms，单颗 ≤18px 主题；速度 140–280×1.5）；双环 1 组/次 180ms（外 lw5 / 内 lw3）；连消浮字 48 bold（主题 fill/stroke，同屏 1 个）；彩带 60 条 4 图；拖尾 2 色；氛围 3 色；flash/glow tint 仅瞬间并离屏缓存（切主题释放）；告急红 `#FF6B6B` 五主题不主题化。
- 模态/失败/分享/广告/隐私：任意模态打开立即 `fx.clearAll()` 清空并隐藏全部瞬态（含彩带/氛围/拖尾/双环/粒子/浮字）；失败结算面板打开清空（无彩带）；胜利结算模态关闭后如仍在结算再恢复彩带；广告/隐私等模态由同一 L3 机制覆盖（本分支未含 R-405 广告实现，沿用统一模态清空逻辑）。
- 减少动效（`ddx_motion="0"`）：五主题统一关闭双环/粒子/落位星点/拖尾/彩带/氛围/闪光；连消浮字静态 600ms；提示静态描边；消除三牌 ≤120ms 高亮消失；告急静态红描边。
- R-209：连续 2s 平均 <45fps 自动降档（关闭粒子/落位星点/拖尾/彩带/氛围/闪光 tint；保留牌面/背景/双环/连消浮字/提示/告急红）；≥50fps 持续 5s 恢复；内存态不持久化、不弹窗；切主题/重开/切后台不重置；刷新重置。E2E 以 `_simulateFps` mock 驱动同一状态机验证。
- `fx._debug()`：保留原有字段，新增 `rings`/`trails`/`ambient` 计数，`confetti` 改为数量（另给 `confettiActive`）；`clearAll()` 后全部归 0。

### 1.7 默认主题回归

- 默认 manifest/键/文件不变；默认主题下 VFX 参数与 v1.1 一致（12 粒子、现有 4 图、白 flash、`#FF6B6B` 连消字、60 彩带、`#FFC400` 提示脉冲），仅层序归位（不再绘制于弹窗/Toast/面板之上）。
- 固定 seed 第 1/2/8 关画布逐字节哈希与 v1.1 基线（commit 9fcdce8）完全一致；E2E T-20 断言第 8 关哈希 `dc2e982b`。
- 其余既有行为回归：既有单测 110 项与 E2E 163 项除下述基线既有失败外全部通过。

---

## 2. 测试结果

### 2.1 测试基线口径说明

- 任务描述中的「现有 124 单测 + 261 E2E」与本工作区 `main` 9fcdce8 实测不符：**本工作区实测基线为单测 110/110、E2E 162/163**（E2E 唯一失败为 `main` 上既有的「隐私政策文案与 compliance.md §3.1 逐字一致」：`docs/compliance.md` §3.1 已更新 v2.0 文案，而 `src/js/scenes.js` 仍为 v1 隐私文本；属法务/合规文档先行合并的既有漂移，不在本任务范围，本分支未修改隐私政策正本与合规文案）。
- `ddx_daily` 新增 `totalDone`/`maxStreak` 后，既有单测中 4 处 deepStrictEqual 旧结构断言按新字段同步补全（行为语义不变，仅追加字段）；已在测试中更新并保留原断言意图。
- 新增主题用例另行计数，未修改既有业务期望。

### 2.2 单元测试（`node tests/run.js`）

- **125 / 125 通过**（基线 110 + 新增 15 组，覆盖 rewards/storage/daily 新字段/旧档/损坏/幂等/默认回退/解锁条件/assets manifest/隐私接口/文案红线）。
- 关键覆盖：五主题文案逐字；提示色 5 套+双描边；VFX 色板/预算；五套解锁正负例（含 `a_rescue` 不映射、无记录不推测）；旧三字段兼容；seen 只追加；新解锁顺序/幂等；`ddx_rewards` 损坏/隐私模式降级不写旧 key/不写 `ddx_skin`；`ddx_daily` 旧档回填（history 5/streak 2、history 2/streak 9）、同日多次只计 1 次、断签不清零、回拨不增加、40 天裁剪仍 40、损坏字段回退；默认 manifest 59 键不变；四主题 manifest 25 键文件全部存在且不含外网路径。

### 2.3 E2E（`DDX_E2E_PORT=8142 DDX_E2E_DEBUG_PORT=9487 node tests/e2e/run-e2e.js`）

- **205 / 206 通过**：既有 163 项中 162 项通过（唯一失败为上述 `main` 既有隐私文本漂移）；新增 v1.7 主题段 **43 / 43 全部通过**（T-01~T-39，含三视口循环 6 项）。
- 新增覆盖摘要：
  - T-01~06：旧存档补评估（五套解锁、默认不弹、仅非默认 4 套按固定顺序入队/红点 #FF6B6B）→ 打开面板写 seen 清队列清红点；启动不写 `ddx_rewards`；默认首屏零 `/assets/skins/` 请求。
  - T-07~13：面板几何/裁剪（390×844 H=1040、视口 788、5 行 1304、maxScroll 516、初始 scrollTop=0）；头部/行文案逐字；初始仅渲染前 3 行；滚轮每格 60/视口外无效/clamp；滚到底深海/霓虹文案；视口拖拽 1:1 且 >10px 不误触装备；滚动条 6px（热区 32）拖动。
  - T-14~19：加载中「加载中…」/连点只加载一次；装备成功写 `ddx_rewards`、Toast、使用中即时更新；fx 主题切换+瞬态全清；S1 星夜氛围 0<count≤12、模态清空；刷新持久化+启动仅加载 starry 资产（懒加载）。
  - T-20~21：默认主题像素回归（哈希与基线一致）；五主题同状态渲染哈希互异。
  - T-22~25：星夜消除 L1a 双环+粒子预算；模态清空全部瞬态且不补播；彩带 60 条/清空归 0；五主题提示高亮最终色/双描边像素断言。
  - T-26：加载失败保持原主题+Toast「主题加载失败，请稍后再试」+不写 selected。
  - T-27~31：新存档仅默认解锁 1/5、无红点/无提示；锁定态文案/未解锁按钮禁用/不请求资源；面板只加载缩略图（≤20 张，不加载整套 16 牌面+8 fx）。
  - T-32：减少动效（`ddx_motion=0`）氛围/双环/粒子/拖尾/彩带全关，主题仍生效。
  - T-33~34：R-209 mock 30fps×2.2s 降档（不写 localStorage、粒子/彩带/氛围关、双环保留、切主题不重置且即时生效）；60fps×5.1s 恢复。
  - T-35~36（375×667 / 390×844 / 428×926）：面板尺寸 858/1040、maxScroll 698/516/516，不越界、不遮挡 12+/健康忠告/隐私入口/底部栏，关闭按钮命中 ≥88，滚到底最后一行完整可见；selected=neon 启动预选且打开面板初始定位到最底。
  - T-37~39：全程无外网请求/无新增敏感权限 API；主题文案红线；`ddx_rewards` 损坏回退默认不崩溃、无页面错误。

### 2.4 渲染性能（`node tests/e2e/render-perf.js`）

第 10 关（168 牌、6 层、持续交互 3 秒，无头 Chrome 390×844）：

| 主题 | 平均 FPS | 画布颜色桶 | JS 堆内存 |
|---|---|---|---|
| 默认 | 57.6（复测 57.2） | 170 | 8.0MB |
| 星夜 | 60.2 | 343 | 1.9MB |
| 晨曦 | 60.2 | 347 | 2.6MB |
| 深海 | 60.3 | 372 | 2.6MB |
| 霓虹 | 60.2 | 406 | 2.1MB |

- 五主题均 ≥30fps 达标（目标 ~58–60fps 附近）；全部渲染检查通过（不透明占比 1.0、颜色桶 >80）。

### 2.5 包体、首屏/切换耗时与内存（`node tests/e2e/measure-theme-perf.js`）

- **运行期包体（`src/` + 运行期 PNG，含五套主题 skins PNG；不含 `assets/preview/`、SVG 母版、README、skin.json）**：
  - 当前：**1,663,987 B（192 个文件，约 1.59 MiB）**，zip 压缩约 1,396,321 B；
  - v1.1 基线（9fcdce8 同口径）：1,581,092 B（191 个文件）→ **增量 +82,895 B（+5.2%）**（全部为新增 `rewards.js` 与既有 JS 扩展；五套主题 PNG 在 main 基线已存在，运行期仅按需加载）；
  - 目标 ≤2MB 仍满足。**注意**：若把 `assets/skins/*/*.svg` 母版（100 个，约 820KB）、README/skin.json 与 `assets/preview/` 打入包，原始体积会到 2.20MB；打包脚本须按 `assets/README.md` 约定排除 SVG 母版/README/skin.json/预览图（本分支未改 release 打包脚本）。
- **包体增量**：+82,895 B 原始（zip 增量约 +24,146 B）；预览素材 10 张 PNG + 2 张拼图共约 4.17MB **仅在 `assets/preview/mvp/` 与 `dist/visual-rewards-mvp/`，不入运行包**。
- **首屏（无头 Chrome 390×844，本地静态服务器，3 次中位）**：默认主题 58–60ms；已装备星夜（启动懒加载 25 张 starry 图）59–60ms（本地无头波动范围内，启动额外开销量级 ~0–few ms）。
- **切换主题耗时**（含整套 25 张本地图片解码与渲染生效，两次实测范围）：starry→dawn 11.4–22.8ms、dawn→abyss 10.7–12.4ms、abyss→neon 12.6–17.7ms、neon→starry 7.8–8.3ms、starry→default 5.7–7.7ms。
- **JS 堆内存**（`performance.memory.usedJSHeapSize`）：约 4.29–4.32MB（测量态）；仅默认 + 当前主题常驻引用，旧引用切换释放。

### 2.6 默认主题像素回归证明

- 基线采集（9fcdce8 未修改代码）与当前代码在相同无头 Chrome（390×844 dpr2）、相同固定 `seed` 第 1/2/8 关静态帧逐像素 FNV 哈希完全一致：
  - level1 `77924538`、level2 `6e85034f`、level8 `dc2e982b`（见 `tests/e2e/default-baseline.json`，E2E T-20 持续断言 level8）。
- 说明：默认主题仅做层序归位（VFX 不再绘制在弹窗/Toast/面板之上），静态画面与 v1.1 观感/参数一致；S1 因新增主题入口胶囊属于预期变更，不纳入默认像素基线。

---

## 3. 隐私/合规

- 新增本地数据说明接口：`DDX.Rewards.PRIVACY_LOCAL_DATA` 列出 `ddx_rewards`（`selected.theme`/`seen.<主题id>`）与 `ddx_daily` 追加字段 `totalDone`/`maxStreak`，并标注「待法务同步」。
- **待法务**：`docs/privacy-policy-v2.md` 第一部分本地数据示例键名需补列 `ddx_rewards` 与 `ddx_daily.totalDone/maxStreak`（并保持游戏内弹层/compliance §3.1/商店页/开发者中心四处逐字一致）；本分支按任务要求**未修改隐私政策正本/compliance/商店页**，待法务给出定稿文本后由对应流程同步。
- 无随机/抽奖/概率/付费/内购/广告换主题/分享解锁/拉新/排行榜/收集个人信息/联网/埋点；无活动/限时/奖品/第三方品牌/绝对化用语；无新增外网请求；无新增权限。
- 已解锁主题不回收（重置进度时按现有重置语义随数据重新派生，`selected` 回默认；`seen` 以查看时间保留）。

---

## 4. 待办与风险

### 4.1 待法务
1. 隐私政策 v2.0 本地数据说明补列 `ddx_rewards` 与 `ddx_daily.totalDone/maxStreak` 的最终文本（研发接口已留：`Rewards.PRIVACY_LOCAL_DATA`），并走四处逐字同步。
2. 内置里程碑主题（无活动/限时/对价）是否需平台报备/规则公示的最终口径（既有清单，不阻塞本地实现）。

### 4.2 待 QA
1. 真机/云真机验证：五主题 Framerate/发热/内存、R-209 真实低端机触发与恢复（本分支仅无头 Chrome mock + 帧率采样）、暗底霓虹/深海无频闪/光敏安全。
2. 真机安全区（刘海/底部手势条）三视口/21:9/横屏 letterbox 下主题胶囊与面板实际命中/滚动体验（逻辑坐标已按三视口与安全区公式实现并 E2E 断言）。
3. 主题面板加载失败/弱网（仅本地资源，可用资源缺失模拟）与旧存档多主题首次补评估提示队列的真机时长体感。
4. 建议 QA 按 `docs/test-plan.md` §13 复核 T-01~T-39 与 `docs/ued-spec.md` §19 清单，并补充真机截图/录屏。

### 4.3 待 owner / 产品
1. 五套主题文案/解锁条件最终确认（尤其深海累计 7 天 vs 连续 3 天；本分支按累计 7 天实现，备选连续 3 天未实现/未留配置开关）。
2. MVP 五套同时启用的验收与后续活动/限时储备边界（当前 UI 仅有常驻保底路径，无活动/限时表述）。
3. 包体打包策略确认：构建发布包须排除 `assets/skins/**/*.svg` 母版、README/skin.json、`assets/preview/`（否则原始体积 2.20MB > 2MB；压缩包 ~1.57MB 仍 <2MB）。
4. 默认主题是否纳入「已有已解锁红点」口径：本实现将默认视为初始主题不弹提示/不亮红点；如需与「已解锁未 seen 全量」字面一致，可调整 `Rewards.newUnlockIds` 一行（需同步 QA 用例）。

### 4.4 不在 MVP 范围（未实现）
- 活动/限时发放、付费/内购、随机抽奖/盲盒、广告换主题、分享解锁、人工核验；
- `start_bg`/`share_bg`/UI 全局换肤；
- 深海备选「连续 3 天」条件；
- 广告 R-405 UI（本分支基于无广告 main 基线，未含广告实现；主题面板/模态清空逻辑已为广告模态预留同一 L3 清空路径）。

---

## 5. 实机对比素材

预览目录（均不入运行包）：
- `assets/preview/mvp/`（已随分支提交）；同时复制一份到 `dist/visual-rewards-mvp/`（本地验收，`.gitignore` 忽略）。
- 文件：
  - `theme-default.png` / `theme-starry.png` / `theme-dawn.png` / `theme-abyss.png` / `theme-neon.png`：五主题同一第 8 关、固定 seed `preview-8`、同一静态状态实机截图（390×844 dpr2）。
  - `comparison-themes.png`：五主题同状态并排对比拼图。
  - `panel-themes-top.png` / `panel-themes-bottom.png` / `panel-themes-375x667.png` / `comparison-panel.png`：主题面板（390×844 顶/底、375×667 小屏、拼图）。
  - `menu-reddot-toast.png`：旧档补评估主界面（主题胶囊 5/5、红点、主题解锁提示条）。
  - `menu-starry-ambient.png`：星夜主界面氛围星点（仅空白带）。
  - `measure-theme-perf.json`（仅 dist）：首屏/切换/内存/包体测量原始输出。
- 复现：`node tests/e2e/capture-theme-previews.js`、`node tests/e2e/measure-theme-perf.js`。

---

## 6. 复现命令

```bash
node tests/run.js
DDX_E2E_PORT=8142 DDX_E2E_DEBUG_PORT=9487 node tests/e2e/run-e2e.js
node tests/e2e/render-perf.js
node tests/e2e/capture-theme-previews.js
node tests/e2e/measure-theme-perf.js
```
