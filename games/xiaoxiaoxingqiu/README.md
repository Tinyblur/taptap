# 消消星球（H5 v1）

「羊了个羊」式堆叠消除 H5 小游戏首个可玩版本。纯前端、无后端、无登录、无网络请求、无构建依赖——静态文件即可运行。

- 设计依据：`docs/design.md`（产品 GDD v1.0，验收标准见其第 7 节）
- 交互/视觉规范：`docs/ued-spec.md`（v1 完整版）+ `assets/spec/colors.md`（美术配色规范）
- 玩法：点击堆叠中未被遮挡的牌收入下方 7 格卡槽，集齐 3 张相同即消除；清空牌堆获胜，卡槽满且无法消除则失败。
- v1 范围：10 个配置驱动关卡、4 种道具（撤销/洗牌/提示/移出）、星级结算、失败挽救、暂停、本地进度存档、移动端竖屏适配（750×1334 逻辑分辨率）、正式美术资产（8 种几何图案牌面）、4 个可静音音效。
- 启动页合规落位（compliance.md 整改 G1–G3）：健康游戏忠告（§4.1 逐字）、「12+」适龄标识（§4.3 法务定论）、隐私政策入口（底部文字链接 + 页内弹层展示 §3.1 条款全文，不新建设置页）。
- 明确不做（v2 候选）：广告与复活、排行榜、账号/云存档、每日挑战、皮肤主题、三消交换玩法、联网功能。

## 本地运行

关卡配置为 JSON、美术为 PNG，**本地验证必须走静态服务器**（浏览器对 `file://` 的 fetch 有安全限制，
直接打开 `src/index.html` 会显示「无法启动游戏」提示卡）。
**静态根 = 本目录 `games/xiaoxiaoxingqiu`**（入口 `src/index.html`，资产相对路径 `../assets/`）：

```bash
# 在仓库的 games/xiaoxiaoxingqiu/ 目录
python3 -m http.server 8000
# 然后访问 http://localhost:8000/src/（建议开发者工具切换移动端竖屏模拟，如 390×844）
```

任何静态服务器均可（`npx serve .`、nginx、caddy 等），无其他依赖。

## 部署

无需构建。把仓库的 `src/` 与 `assets/` 两个目录上传到任意静态托管（CDN / nginx / OSS / Pages），
保持二者的相对位置（`assets/` 与 `src/` 同级），入口为 `src/index.html`。

## 测试

```bash
node tests/run.js             # 单元测试（零依赖，57 项）：遮挡判定、3 的倍数、
                              # 满槽先消后判、撤销/洗牌/提示/移出、挽救、连消、计时暂停、
                              # 星级、存档键名（ddx_progress/ddx_stars/ddx_sound）、10 关配置
node tests/e2e/run-e2e.js     # 无头 Chrome 端到端（需本机 Chrome + python3，48 项）：
                              # 启动页合规落位（12+ 标识/健康游戏忠告/隐私政策入口与弹层 文案+像素校验）
                              # + 启动页 LOGO 牌匾适配（《消消星球》4 字 不溢出/居中/描边 像素校验）
                              # →真实触摸事件点牌→胜利/失败结算→道具与挽救→暂停/规则/退出弹窗
                              # →刷新进度保留→连续快速点击；需先关闭占用 8123/9333 端口的残留进程
node tests/e2e/render-perf.js # 渲染与性能：画布像素校验 + 第 10 关（168 牌）FPS ≥ 30 验证
```

E2E/性能测试截图输出在 `tests/e2e/shots/`（不入库）。

## 目录结构

```
src/
  index.html              # 单入口（经典 script 标签，无模块化/构建）
  css/style.css           # 外壳样式（画布全屏、加载层、安全区由 Canvas 内部处理）
  config/levels/          # 关卡配置：每关一个 JSON（GDD 3.6 格式）
  js/
    core/                 # 纯逻辑（无 DOM，可在 Node 中单测）
      rng.js              #   种子随机数（可复现生成）
      occlusion.js        #   遮挡判定：被上层牌以任意面积压住即不可点
      generator.js        #   牌堆生成（72×96 像素坐标、层间偏移 +8/−8 烘焙、
      #                   #   同层抖动 ±4、3 的倍数校验、贪心通关模拟死局校验）
      slot.js             #   卡槽（7 格、归组插入、3 消、先消后判）与临时区
      items.js            #   道具规则纯函数（撤销判定/提示选择/洗牌/移出）
      stars.js            #   星级：0 道具=3 星，1 次=2 星，≥2 次=1 星（仅按道具次数，ued-spec §9）
      storage.js          #   localStorage 存档（ddx_progress/ddx_stars/ddx_sound，ued-spec §7）
    game.js               # 对局引擎（状态机：点击→入槽→消除→胜负→道具→挽救→计时/暂停）
    assets.js             # 美术资产清单与加载（assets/，@2x PNG，相对路径 ../assets/）
    layout.js             # 逻辑分辨率 750×1334 与区域布局（ued-spec §2/§3.2）
    fx.js                 # 动画与粒子（ued-spec §5 时序/缓动：飞牌/消除/翻面/彩带/连消）
    render.js             # 对局画面渲染（牌面 PNG、暗牌 _dark、卡槽栏三态、命中测试）
    audio.js              # 音频接口（WebAudio 合成占位音，ued-spec §8 音效表，可静音+预留素材接口）
    scenes.js             # 界面编排（S1 主界面/S2 对局/S3 结算/弹窗/Toast/Pointer 输入路由）
    main.js               # 启动：加载配置与资产、组装、rAF 主循环
tests/
  run.js                  # 单测运行器
  test-core.js            # 核心规则单测
  test-engine.js          # 引擎级单测（胜负/道具/挽救/连消/计时/存档）
  e2e/run-e2e.js          # 无头浏览器 E2E（CDP，零依赖）
  e2e/render-perf.js      # 渲染/性能验证
```

分层约定：`core/*` 不含任何浏览器 API（可单测）；`game.js` 只做规则编排不触碰 DOM/Canvas；
`render.js`/`fx.js`/`scenes.js` 只做表现；关卡、道具、牌面全部配置/资产驱动。

## 关卡配置与调参

每关一个文件 `src/config/levels/level-XX.json`：

```json
{
  "level": 10,
  "layers": 6,
  "tileTypes": 8,
  "tilesPerType": 21,
  "occlusion": "extreme",
  "items": { "undo": 2, "shuffle": 2, "hint": 3, "out": 1 }
}
```

- `layers` 层数；`tilesPerType` 每种牌数（须为 3 的倍数，生成器会自动向下取整兜底）；总牌数 = `tileTypes × tilesPerType`。
- `occlusion` 遮挡程度：`none / low / medium / midHigh / high / veryHigh / extreme`，控制上层压下层的倾向与牌堆留白（`src/js/core/generator.js` 的 `OCCLUSION_PARAMS`）。
- `items` 本关道具包（每关固定发放，无跨关库存）。
- 生成保证：每种牌数量为 3 的倍数；结构校验（同层不重叠/不越界/初始有可点牌）；贪心通关模拟做死局校验，失败自动重新生成。
- 加关/调难度：新增 JSON 并在 `src/js/main.js` 的 `LEVEL_COUNT` 与 `src/js/core/storage.js` 的 `MAX_LEVEL` 调整关卡数即可。通过率为设计调参目标（GDD 3.5），改配置即生效，不算返工。

## 牌面与美术资产

- 牌面为 8 种几何图案（产品决定 2026-12-18 弃用 emoji 占位）：
  圆 circle / 三角 triangle / 方块 square / 星 star / 心 heart / 菱形 diamond / 六边 hexagon / 十字 cross，
  类型索引 0–7 与之一一对应（`src/js/assets.js` 的 `PATTERNS`），色板见 `assets/spec/colors.md` §2。
- 资产位于本目录 `assets/`（美术交付，勿手改；调整走 `assets/gen/generate_assets.py`）：
  牌面明/暗（`pieces/tile_*.png`，@2x，暗牌 35% 蒙层已内置）、开始/牌堆背景、槽位栏三态、
  按钮、星星、图标、特效（彩带/粒子/闪光/星芒）。
- 新增牌面类型：`assets.js` 的 `PATTERNS` 加名称 + 产出对应 `assets/pieces/` 资产 + 关卡配置 `tileTypes` 调整。

## 技术说明

- 渲染：Canvas 2D，逻辑分辨率 750×1334（ued-spec §2）：竖屏机按宽铺满、高度富余给牌堆区，
  其他比例 letterbox 居中；DPR 上限 3；牌面 @2x PNG 缩至 72×96 逻辑尺寸绘制。
- 性能：≤168 牌/局，无每帧重建对象的关键路径；无头环境实测第 10 关连续交互 ~58fps（目标 60，达标线 30）。
- 动画：入槽飞行 160ms 弧线 + 落位弹跳、消除聚拢/闪光/粒子 ~500ms、洗牌翻面、挽救/移出飞行、
  胜利星星逐颗 + 彩带、失败碎裂抖动 + 灰化（ued-spec §5）；动画均为表现层，逻辑状态即时变更，
  连续快速点击不丢输入（GDD §4.2）。
- 适配：牌与卡槽按屏幕宽度等比缩放，`env(safe-area-inset-*)` 探针换算为逻辑像素支持刘海屏；
  触摸与鼠标统一 Pointer Events，点击判定 down+up 位移 <10px 且 <500ms，按钮命中区 ≥88×88 逻辑像素。
- 持久化：localStorage（`ddx_progress` / `ddx_stars` / `ddx_sound`，ued-spec §7）保存关卡解锁、
  各关最佳星级、音效开关；存储不可用时静默降级为内存态。
- 音效：点击/暗牌/消除（连消音阶递增）/星星/胜利/失败/按钮/告警 8 类 WebAudio 合成占位音，可静音；
  `audio.registerSample(name, url)` 为真实素材预留接口。
- 兼容性：现代移动浏览器 / WebView（Chrome、Safari、微信 WebView 等支持 ES2015+ 的环境）。

## 与 UED 原稿的差异（研发落地说明）

1. **道具区 4 个按钮**：UED §3.2 原稿为 3 个（移出/撤回/洗牌），但 GDD §3.4/§7 验收包含「提示」道具
   （P0），故保留 4 个：4×120 居中排布（原 3×128 方案等比调整），图标顺序 移出/撤销/洗牌/提示。
2. **反馈期间不锁输入**：UED §1.3 要求动画期间锁卡牌点击，GDD §4.2 要求「动画可被快速点击跳过
   （不阻塞输入队列）」且 §7 验收「连续快速点击不丢输入」——以后者为准：逻辑即时结算，动画为纯表现层。
3. **胜利面板加「返回主界面」**：GDD §4.1 胜利结算要求该出口，UED §3.3 胜利态未列出——已补充
   （面板高度 760→800）。
4. **槽位栏几何以美术资产为准**：UED §3.2 原稿格 80×104/面板 636×132，美术交付为面板 592×120、
   格 72×96、格距 10（`assets/spec/colors.md` §4）——按资产落地，槽内牌与牌堆牌同尺寸 1:1。
5. **提示道具图标**：美术未交付 icon_hint，以程序绘制灯泡占位（同图标风格），资产补齐后替换 `scenes.js`
   的 `drawHintGlyph` 为图片即可。