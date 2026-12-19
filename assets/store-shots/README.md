# 商店页实机截图（《消消星球》v1）

来源：改名构建 429edd6（origin/main），headless Chrome + CDP 零依赖捕获（capture.js，模式沿用 tests/e2e/render-perf.js）。
视口：390×694 @2x（基准屏比 1.779，与逻辑分辨率 750×1334 同比例）。
不用高屏比例（390×844）的原因：启动页在高屏机型存在既有布局问题（UED 裁定 S1 待决），避免商店页带病曝光。

| 文件 | 画面 | 状态依据 |
| --- | --- | --- |
| store-1-menu.png | 启动页（新 LOGO《消消星球》） | window.__ready 后捕获；E2E 启动页 LOGO/合规落位断言同构建通过 |
| store-2-gameplay.png | 第 4 关对局（明暗牌 + 7 格槽位栏） | scenes.startLevel(4) |
| store-3-danger.png | 槽位剩 1 格（6/7，红色告急描边） | 第 4 关取 6 种不同图案入槽；红色描边像素已程序化核验（render.js drawSlotBar danger 分支） |
| store-4-elim.png | 三张相同入槽消除动画中 | 第 1 关第 3 次同类入槽后 150ms 捕获 |
| store-5-win.png | 胜利结算 3 星 | 第 1 关真实触摸点牌通关（status=won, starsEarned=3），结算动画后 1s 捕获 |
| store-6-level10.png | 第 10 关 6 层 168 张 | scenes.startLevel(10) |

复现：`node assets/store-shots/capture.js`（需本机 Chrome 与 python3；输出至 /tmp/xxqx-shots/，路径可在脚本内修改）。
合规：全部为自研构建自绘画面，无第三方素材；对外文案不含「消消乐」及旧名（src/ 与 assets/ 旧名零残留已核验）。
