# 商店页实机截图（《消消星球》v1）

来源：改名构建 429edd6（origin/main），headless Chrome + CDP 零依赖捕获（capture.js，模式沿用 tests/e2e/render-perf.js）。
二轮重截（QA item 20 第一轮反馈后）：store-1-menu 于 S1 启动页布局修复（65fd27d，ued-spec v1.3）之后重截；store-4-elim 改为聚拢相捕获（触摸派发后 ~25ms 发起截图，落在 0-120ms 三牌可见窗口），并经像素差分校验——槽位栏区域与空槽基线差异 7.5%（三牌可见），备选帧差异 0%（落空）弃用。
终版重截（结算用时 bug 修复 d1abd95 后）：6 张全部按当前 HEAD 以终版脚本（capture.js，即 capture-final 方法）统一重截。store-5-win 于结算后 +1.8s 捕获（星星 400/700/1000ms 点亮、彩带 1300ms 启动，三金星+彩带齐备窗口）：金色像素 5462（旧中途态 5233，第三星已金）、彩带像素 >0（旧 0）、引擎 elapsedMs=1714 真实用时。menu/elim 二轮核验结论沿用（方法一致）。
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

复现：`node assets/store-shots/capture.js`（需本机 Chrome 与 python3；默认输出 /tmp/xxqx3/，可用环境变量 OUT_DIR 修改；一次产出全部 6 张，方法与成品一致）。
合规：全部为自研构建自绘画面，无第三方素材；对外文案不含「消消乐」及旧名（src/ 与 assets/ 旧名零残留已核验）。
