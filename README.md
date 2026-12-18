# 叠叠消（H5 v1）

「羊了个羊」式堆叠消除 H5 小游戏首个可玩版本。纯前端、无后端、无登录、无网络请求、无构建依赖——静态文件即可运行。

- 设计依据：`docs/design.md`（GDD v1.0，唯一设计依据）
- 玩法：点击堆叠中未被遮挡的牌收入下方 7 格卡槽，集齐 3 张相同即消除；清空牌堆获胜，卡槽满且无法消除则失败。
- v1 范围：10 个配置驱动关卡、4 种道具（撤销/洗牌/提示/移出）、星级结算、本地进度存档、移动端竖屏适配、占位美术与 4 个可静音音效。
- 明确不做（v2 候选）：广告与复活、排行榜、账号/云存档、每日挑战、皮肤主题、三消交换玩法、联网功能。

## 本地运行

关卡配置为 JSON，需通过任意静态服务器访问（浏览器对 `file://` 的 fetch 有安全限制）：

```bash
cd src
python3 -m http.server 8080
# 浏览器打开 http://localhost:8080（建议开发者工具切换移动端竖屏模拟，如 iPhone 14 Pro / 390×844）
```

任何静态服务器均可（`npx serve src`、nginx、caddy 等），无其他依赖。

## 部署

无需构建。把 `src/` 目录整体上传到任意静态托管（CDN / nginx / OSS / Pages）即可，入口为 `src/index.html`。

## 测试

```bash
node tests/run.js            # 单元测试（零依赖，46 项）：遮挡判定、3 的倍数、
                             # 满槽先消后判、撤销/洗牌/提示/移出规则、星级、存档、10 关配置
node tests/e2e/run-e2e.js    # 无头 Chrome 端到端（需本机 Chrome + python3，25 项）：
                             # 真实触摸事件点牌→胜利/失败结算→道具生效→刷新进度保留→连续快速点击
node tests/e2e/render-perf.js # 渲染与性能：画布像素校验 + 第 10 关（168 牌）FPS ≥ 30 验证
```

E2E/性能测试截图输出在 `tests/e2e/shots/`（不入库）。

## 目录结构

```
src/
  index.html              # 单入口（经典 script 标签，无模块化/构建）
  css/style.css           # 竖屏布局、刘海屏安全区、占位视觉
  config/levels/          # 关卡配置：每关一个 JSON（GDD 3.6 格式）
  js/
    core/                 # 纯逻辑（无 DOM，可在 Node 中单测）
      rng.js              #   种子随机数（可复现生成）
      occlusion.js        #   遮挡判定：被上层牌以任意面积压住即不可点
      generator.js        #   牌堆生成 + 3 的倍数校验 + 死局校验（贪心通关模拟）
      slot.js             #   卡槽（7 格、归组插入、3 消、先消后判）与临时区
      items.js            #   道具规则纯函数（撤销判定/提示选择/洗牌/移出）
      stars.js            #   星级：0 道具=3 星，1 次=2 星，≥2 次=1 星
      storage.js          #   localStorage 存档（解锁进度/最佳星级/静音）
    game.js               # 对局引擎（状态机：点击→入槽→消除→胜负→道具）
    render.js             # Canvas 渲染（精灵缓存、飞入/消除动画、命中测试）
    audio.js              # 音频接口（WebAudio 占位音，可静音，预留素材注册接口）
    ui.js                 # DOM 界面层（主界面/对局 HUD/结算与确认弹窗）
    main.js               # 启动：加载配置、组装、rAF 主循环
tests/
  run.js                  # 单测运行器
  test-core.js            # 核心规则单测
  test-engine.js          # 引擎级单测（胜负流程/道具/存档）
  e2e/run-e2e.js          # 无头浏览器 E2E（CDP，零依赖）
  e2e/render-perf.js      # 渲染/性能验证
```

分层约定：`core/*` 不含任何浏览器 API（可单测）；`game.js` 只做规则编排不触碰 DOM/Canvas；`render.js`/`ui.js` 只做表现；关卡与道具全部来自 JSON 配置。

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

## 技术说明

- 渲染：Canvas 2D，每种牌预渲染为离屏精灵（圆角卡片 + emoji + 类型底色），≤168 牌/局实测桌面无头环境 ~58fps；动画（入槽飞行 ≤0.3s、消除聚拢 ≤0.4s）为纯表现层，逻辑状态即时变更，连续快速点击不丢输入。
- 适配：竖屏布局按宽度等比缩放牌与卡槽，`env(safe-area-inset-*)` 支持刘海屏；触摸（pointer/touch）与鼠标统一走 pointerdown。
- 持久化：`localStorage`（键 `ddx_save_v1`）保存关卡解锁、各关最佳星级、静音设置；存储不可用时静默降级为不保存。
- 音效：4 个占位音（点击/消除/胜利/失败）由 WebAudio 合成，可静音；`audio.registerSample(name, url)` 为真实素材预留接口。
- 兼容性：现代移动浏览器 / WebView（Chrome、Safari、微信 WebView 等支持 ES2015+ 的环境）。