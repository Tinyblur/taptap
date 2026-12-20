# 商店页实机截图（《消消星球》v1）

来源：改名构建 429edd6（origin/main），headless Chrome + CDP 零依赖捕获（capture.js，模式沿用 tests/e2e/render-perf.js）。
二轮重截（QA item 20 第一轮反馈后）：store-1-menu 于 S1 启动页布局修复（65fd27d，ued-spec v1.3）之后重截；store-4-elim 改为聚拢相捕获（触摸派发后 ~25ms 发起截图，落在 0-120ms 三牌可见窗口），并经像素差分校验——槽位栏区域与空槽基线差异 7.5%（三牌可见），备选帧差异 0%（落空）弃用。
终版重截（结算用时 bug 修复 d1abd95 后）：6 张全部按当前 HEAD 以终版脚本（capture.js，即 capture-final 方法）统一重截。store-5-win 于结算后 +1.8s 捕获（星星 400/700/1000ms 点亮、彩带 1300ms 启动，三金星+彩带齐备窗口）：金色像素 5462（旧中途态 5233，第三星已金）、彩带像素 >0（旧 0）、引擎 elapsedMs=1714 真实用时。menu/elim 二轮核验结论沿用（方法一致）。
脚本加固（本次）：capture.js 胜利帧改为面板基准——以 scenes.result.t0（面板开始绘制时刻）+1.6~2.0s 窗口取 1800ms 捕获（原状态检测基准早于面板出现 250ms、落向窗口下沿）；新增截图前门控（won + starsEarned=3 + starsPlayed=3 + confetti 启动 + elapsedMs>0）与渲染层 fillText「用时 Xs」核验（非 0 且与墙钟量级相符，同 tests/e2e item23 口径），任一不满足即失败退出不出图；ROOT 改取脚本所在 checkout（QA 任意工作树复现条件一致）。6 张成品不变（加固不改画面）；独立复现核验：三金星全亮（三星区金色像素 [1289,1325,1277]，与成品逐星区计数一致；「用时」文本区与成品逐像素一致，diff 0）、彩带可见、面板→截图 1887~1891ms、用时 2s 与墙钟 2.19s 相符、win 路径 combo=8。
对照核验（旧成品无漂移）：渲染代码 27b1321→d1abd95 零变更（仅 game.js 计时逻辑）；牌堆布局为每局 RNG 发牌（makeRng 无 seed），两次独立复现 run-to-run 差异（store-2/3/6 约 32%/37%）与对照旧成品同量级，顶栏/道具行/槽位栏框等 chrome 区域与旧成品像素级一致（0.000% diff）；store-1-menu ≤0.04% 差为第 1 关圆钮呼吸动画相位（drawLevelCircle 1200ms 周期）；store-3-danger 槽内 6 张图案为当次发牌、逐局不同（红色告急描边各版均存在）。
视口：390×694 @2x（基准屏比 1.779，与逻辑分辨率 750×1334 同比例）。
不用高屏比例（390×844）的原因：启动页在高屏机型存在既有布局问题（UED 裁定 S1 待决），避免商店页带病曝光。

| 文件 | 画面 | 状态依据 |
| --- | --- | --- |
| store-1-menu.png | 启动页（新 LOGO《消消星球》，S1 布局修复后） | window.__ready 后捕获；65fd27d 之后重截，基准屏比 390×694@2x |
| store-2-gameplay.png | 第 4 关对局（明暗牌 + 7 格槽位栏） | scenes.startLevel(4) |
| store-3-danger.png | 槽位剩 1 格（6/7，红色告急描边） | 第 4 关取 6 种不同图案入槽；红色描边像素已程序化核验（render.js drawSlotBar danger 分支） |
| store-4-elim.png | 三张相同入槽消除动画中（聚拢相，三牌可见） | 第 1 关三连触发后 ~25ms 发起捕获；与空槽基线像素差分 7.5% 核验通过 |
| store-5-win.png | 胜利结算：3 金星 + 用时（真实秒数）+ 彩带 | 第 1 关真实触摸通关（elapsedMs=1714），结算后 +1.8s 捕获（d1abd95 修复后） |
| store-6-level10.png | 第 10 关 6 层 168 张 | scenes.startLevel(10) |

复现：`node assets/store-shots/capture.js`（需本机 Chrome 与 python3；默认输出 /tmp/xxqx3/，可用环境变量 OUT_DIR 修改；一次产出全部 6 张，方法与成品一致）。胜利帧时序参数 WIN_CAPTURE_WINDOW_MS=[1600,2000]、WIN_CAPTURE_DELAY_MS=1800；win 路径含 won + starsEarned=3 + combo=8 与用时门控断言（失败即退出、不出图）。牌堆为每局随机发牌，store-2/3/4/6 逐局布局不同属预期，核验以 chrome 区域像素一致 + 门控断言为准。
合规：全部为自研构建自绘画面，无第三方素材；对外文案不含「消消乐」及旧名（src/ 与 assets/ 旧名零残留已核验）。
