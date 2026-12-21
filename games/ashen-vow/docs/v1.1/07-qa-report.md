# 《余火誓约》v1.1「爽快觉醒版」· QA 独立验收报告（Wave 3 · UED 走查修复回归更新 d9679ee）

- 版本：v1.1（开发代号 `ashen-vow-v1.1`）
- 角色：QA 测试工程师（独立验收与修复回归；**只读源码/测试/构建脚本/候选包**，仅写本报告、`docs/qa-bug-list.md` 与 `tests/qa/v11/qa-*` 证据）
- 日期：2026-12-21（Asia/Shanghai；UED 走查修复回归更新）
- 仓库工作树：`/Users/tinyblur/orca/projects/taptap`
- **验收基线 commit：`d9679ee`**（`研发: 修复 UED 走查 P0-1/P1-1/P1-2/P1-3 及低风险 P2，重建 v1.1 候选包`；父 `3e1adbb` = PM PRD 勘误，父 `18b3b5f` = UED 走查 `10-ued-final.md`）
- 历史基线（保留于 §8）：`f0f87fc`（BUG-V11-01/02 修复，QA 回归提交 `7ad8637`）与 `fca3e9b`（Wave3 初始基线，报告/证据提交 `7aca27b`）
- 依据文档：`docs/v1.1/00-lead-plan.md`、`01-prd.md`（含 `3e1adbb` Wave3 勘误）、`02-ued-mobile-controls.md`、`03-art-vfx.md`、`04-compliance-ads.md`（r2）、`05-ops-ads-plan.md`、`06-impl-plan.md`、`06-implementation.md`（含 §8/§9）、`07-qa-plan.md`、`08-compliance-final.md`、`10-ued-final.md`、`tests/qa/v11/*.log`、`release/taptap-v1.1/{README.md,build-info.json}` 及 lead 对 Wave1 冲突的裁定
- **状态说明**：本报告为 `d9679ee` 修复后的最终验收口径；`f0f87fc/7ad8637` 与 `fca3e9b/7aca27b` 的原始结果保留于 §8，便于追溯。本轮所有新结论均由本 Bot 在 2026-12-21 独立实际运行支撑，未引用未跑数据。

---

## 0. 结论摘要

**结论：v1.1 代码（`d9679ee`）与 `release/taptap-v1.1/` 候选包（`e2b17244…5df72`）通过本轮 UED 走查修复回归与 QA 独立内部验收（P0 = 0、P1 = 0，无阻塞缺陷）。**
- UED 走查 **P0-1、P1-1、P1-2、P1-3 已由 H5 在 `d9679ee` 修复并经本次 QA 独立探针 60/60 验证关闭**（BUG-V11-07~10 Closed）；低风险 P2-1/P2-2/P2-3/P2-7 部分也已修复并通过回归；BUG-V11-01/02（`f0f87fc` 修复）行为仍保持通过（core 102/102、ad-flows 含原断言 70/70）。
- **BUG-V11-04 已由 PM `3e1adbb` 修订 PRD 口径并 QA 复核关闭**（kills 不作为硬性验收数；配置 8、sim=9、浏览器=11 属正常计数）；**BUG-V11-06 已由法务 `52cd6b1`（04 r2）+ `08-compliance-final` + UED 02 当前文档无旧占位并 QA 复核关闭**。
- 剩余非阻塞项：BUG-V11-03（旧 v1 测试债）、UED 遗留 P2-4/5/6/7/8、BUG-V11-05（可选 P1 未做，范围说明）、OBS-V11-08（死亡面板资格变化少记一次）、OBS-V11-09（headless 偶发 visibility 暂停，本轮未复现）；外部未覆盖 OBS-V11-07。**该结论不含真实 TapTap 宿主/真机/平台开通/提审，不构成“可上线/可提审”结论。**

| 项目 | 本次真实结果（d9679ee） | 历史（f0f87fc / fca3e9b，见 §8） |
|---|---|---|
| 必跑验收命令 | **9/9 通过**（unit、sim、playthrough×2、ad-flows、layout-audit、perf-mobile、store-v11-smoke、旧 store-smoke）；旧 build 冻结 exit 1（预期）；`build --check-archive`（临时副本）exit 0 | 同口径全过 |
| 单测 | **190/190** pass，exit 0（856.7ms；较 f0f87fc 188 新增 2 个 P2 用例） | 188/188；185/185 |
| 模拟无广告通关 | exit 0；`victory=true`、`deaths=0`、6 技能全解锁、`adRevives=0`、Boss `phase=2`、`kills=9`、`simTime=26.1s` | 同 |
| 浏览器无广告通关 | 桌面 1280×720 `granted`：exit 0、`verdict=true`、6 技能、0 广告请求/点击、deaths=0、kills=11、bootMs=110、fps=60；移动 844×390 dpr2 `declined`：exit 0、`verdict=true`、6 技能、0 广告事件、deaths=0、kills=11、bootMs=113、fps=60 | f0f87fc：boot 124/105、fps 60/56；fca3e9b：boot 135/105、fps 60/54 |
| 广告全流程（fake `window.tap`） | **pass=70 / fail=0**（原 69 + 未觉醒首点/再点拆分；含 BUG-V11-01/02 全部原断言） | 69/69；64/64 |
| 布局审计 | **pass=88 / fail=0**（原 24 + UED P0-1/P1-1/P1-2/P1-3/P2 共 64 项/三分辨率） | 24/24；24/24 |
| 性能/商店包 | perf `29/29`（6 场景 avg 60.1–60.6、minBucket 全 60、bootMs 109–113ms、清理全过）；store-v11 `27/27`；旧 store `19/19` | perf 29/29；store 27/27；旧 store 19/19 |
| 独立交叉验证（QA 自写） | **UED P0/P1 专项探针 60/60**（844/667/1280）；核心探针 102/102；浏览器探针 56/56；广告展示探针 10/10；补充探针 8/8 | f0f87fc：core 102/102、browser 56/56、ad-offer 10/10、extra 8/8；fca3e9b：core 90/91 |
| 新候选包 | **186,987 B / SHA-256 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`**；29 zip 项/21 文件；`unzip -t` 无错；无 Mock/本地测试/测试开关/`window.AshenVow`/`AV_STORE_RELEASE_QA`/「10 秒」；设置测试行整段移除；`build-info.json` 一致 | 185,473 B `95825893…6eb3a`；184,758 B `f5fc5c61…6a1b88` |
| 旧归档 | `release/taptap-store/ashen-vow-h5-store.zip` SHA-256 仍 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`；`git diff` 为空；旧 build 冻结 exit 1 | 同 |
| 缺陷 | **未发现 P0/P1**；BUG-V11-07~10（UED P0-1/P1-1/P1-2/P1-3）**H5 已修复 d9679ee；QA 回归通过 Closed**；BUG-V11-01/02 Closed；BUG-V11-04/06 Closed；剩余非阻塞：BUG-V11-03、UED 遗留 P2-4/5/6/7/8、BUG-V11-05、OBS-V11-08/09，外部 OBS-V11-07 | f0f87fc：P2 03/06，P3 04/05，OBS 07/08/09；fca3e9b：P2 01/02/03/06 |

---

## 1. 环境、基线 commit 与运行方式

| 项 | 实测值 |
|---|---|
| 系统 / CPU | macOS 27.2.1 / Apple M4（Chrome headless `--disable-gpu` 软件渲染，不代表真机） |
| 运行时 | Node **v25.9.0**、Python 3.12.4、Google Chrome **159.0.8154.112** |
| 验收基线 | `d9679ee`（验收期间无源码变更；父 `3e1adbb` PM PRD 勘误 / `18b3b5f` UED 走查） |
| 源码一致性 | 本 Bot bash 沙箱禁止写仓库截图/结果文件，需写文件脚本在源码一致临时副本 `/tmp/qa-v11-regress2` 运行；`diff -qr` 核对 `src/ index.html css/ scripts/ tests/e2e/ tests/unit/` 与仓库 **0 差异**（`qa-regress2-scan.log`）。源码/候选包/构建脚本只读；仅回写 `docs/` 与 `tests/qa/v11/qa-regress2-*`（旧 `qa-*`/`qa-regress-*` 保留未覆盖） |
| 端口/清理 | 全套件串行执行、自有端口；perf-mobile 清理 `cleaned:true`×3；QA 探针自建端口 8220–8222/9490–9492 等，结束关闭 Chrome/静态服务器。本轮 pt-mobile 一次通过（OBS-V11-09 未复现） |
| 真实性声明 | 以下数字全部来自本次真实 stdout/JSON（证据见 §6）；未运行项/外部受限项如实标注；未把 fake `window.tap` 结果写成真机通过 |

---

## 2. 逐项验收命令与真实结果（d9679ee）

> 以下命令均在 `games/ashen-vow/`（实际为其源码一致的临时副本 `/tmp/qa-v11-regress2`）执行；完整日志已复制为 `tests/qa/v11/qa-regress2-*.log`。

### 2.1 汇总表

| # | 命令 | 退出码 | 耗时 | 真实结果摘要 | QA 证据文件 |
|---|---|---|---|---|---|
| 1 | `node --test tests/unit/*.test.js` | **0** | 2s（856.7ms） | **tests 190 / pass 190 / fail 0 / skipped 0**（6 文件；较 188 新增未觉醒首点提示/鼠标摇杆输入类型 2 项） | `qa-regress2-unit.log` |
| 2 | `node tests/qa/sim-playthrough.js` | **0** | <1s | `victory=true`、`simTime=26.1`、`kills=9`、`deaths=0`、`rests=2`、`maxCombo=12`、`adRevives=0`、`hitsTaken=2`、6 技能全解锁、`passives=[ember_heart]`、Boss `{hp:0,maxHp:330,dead:true,phase:2}` | `qa-regress2-sim.log` |
| 3 | `node tests/e2e/playthrough.js 1280 720 0 granted` | **0** | 59s | `verdict=true`、`skills6=true`、`noAdEvents=true`、`deathsOk=true`、`adRequests=0`、`adClicks=0`、`bootMs=110`、`fps=60`、`kills=11`、`deaths=0`、`pageErrors=[]`、`consoleErrors=[]` | `qa-regress2-pt-desktop.log` |
| 4 | `node tests/e2e/playthrough.js 844 390 1 declined` | **0** | 60s | `verdict=true`、`skills6=true`、`noAdEvents=true`、`deathsOk=true`、`adRequests=0`、`adClicks=0`、`bootMs=113`、`fps=60`、`kills=11`、`deaths=0`、`pageErrors=[]`、`consoleErrors=[]`（一次通过） | `qa-regress2-pt-mobile.log` |
| 5 | `node tests/e2e/ad-flows.js all`（fake `window.tap`） | **0** | 64s | **pass=70 / fail=0**（含 BUG-V11-01 2 条、BUG-V11-02 3 条原断言与全部广告/同意/重燃/祝祷/触屏回归） | `qa-regress2-ad-flows.log` |
| 6 | `node tests/e2e/layout-audit.js` | **0** | 42s | **pass=88 / fail=0**（三档 1280×720/844×390/667×375；P0-1/P1-1/P1-2/P1-3/P2 共 64 项新增断言全过） | `qa-regress2-layout-audit.log` |
| 7 | `node tests/e2e/perf-mobile.js` | **0** | 44s | **pass=29 / fail=0**；bootMs：1280×720 113ms、844×390 109ms、667×375 109ms；avg/minBucket/app：桌面 标题 60.6/60/60、6 技能 60.2/60/60、Boss P2 60.2/60/60；844 dpr2 待机 60.4/60/60、6 技能 60.1/60/60、Boss P2 60.3/60/60；frameMsAvg=16.7；清理 `cleaned:true`×3 | `qa-regress2-perf-mobile.log`、`qa-regress2-perf-mobile-results.json` |
| 8 | `node tests/e2e/store-v11-smoke.js` | **0** | 27s | **pass=27 / fail=0**（针对新候选包静态门禁/无宿主/fake window.tap 全路径） | `qa-regress2-store-v11-smoke.log` |
| 9 | `node tests/e2e/store-smoke.js`（旧归档） | **0** | 28s | **pass=19 / fail=0** | `qa-regress2-old-store-smoke.log` |
| 10 | `node scripts/build-store-package.js`（冻结保护） | **1（预期）** | <1s | 冻结提示 + 退出码 1；未动旧归档 | `qa-regress2-old-build-guard.log` |
| 11 | `node scripts/build-taptap-v1.1-package.js --check-archive`（临时副本） | **0** | <1s | 21 文件、186,987 B、旧归档 `unchanged:true`；重建 zip 因时间戳元数据哈希 `acb52502…`，解压内容与仓库候选包 `diff -qr` **完全一致** | `qa-regress2-build.log` |

> 第 10 项 exit 1 为冻结保护预期，不是失败。

### 2.2 候选包、旧归档与文案/文档扫描（真实命令）

- **新候选包（仓库 `release/taptap-v1.1/`，commit d9679ee）**：`ashen-vow-h5-v1.1.zip` **186,987 B**，SHA-256 **`e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`**；`unzip -t` 无错；29 zip 项 / 21 文件（顶层仅 `ashen-vow/`）；`build-info.json` 的 `zip.sha256/bytes/fileCount=21/excluded=["src/core/mock-ad.js"]` 与实际一致；`oldArchive.unchanged=true`。
- **旧归档**：`release/taptap-store/ashen-vow-h5-store.zip` SHA-256 仍 `95018b2420c2f14ffdfa2455ceead11622d480cff60c134c47042bf332e4f962`；`git diff HEAD -- release/taptap-store` 为空；旧 build 冻结 exit 1。
- **候选包禁止词扫描**：全包唯一命中为法务要求保留的历史说明 `index.html:358「历史版本 v1（无广告版）在含广告版本生效后由本版本替代。」`；无游戏文案/按钮/README 违禁词（Mock/本地测试/测试占位/测试广告/AV_STORE_RELEASE_QA/window.AshenVow/setting-ad-mode/「10 秒」/免费领取/点击即得/必得/必过）；无 `2.5 秒/15 秒/180 秒/10 秒` 文案；`src/main.js` 无 `AshenVow`/`AV_STORE_RELEASE_QA`/`__AV_DEV_HANDLE__`；无 `mock-ad.js`/`setting-ad-mode` script。
- **开发构建（index/src）**：违禁广告文案「10 秒/免费领取/点击即得/必得/必过」`NO_MATCH`；Mock/本地测试/占位仅在开发专用 `src/core/mock-ad.js`、开发分支/设置行与法务历史句，均被商店构建剔除/替换（候选包扫描已证）。
- **BUG-V11-04 文档复核**：`01-prd.md`（`3e1adbb`）头部 Wave3 勘误、§1.5 击杀计数口径、§6.2 C7、§7.4 均已更新：配置 7 普通/精英 + 1 Boss = 8；`stats.kills` 含休息重置重复击杀（sim=9、浏览器双端=11），**不作硬性验收数**；硬性验收为 victory/deaths 0–2/6 技能/adRevives=0/Boss phase=2/无广告事件。QA 复核通过，关闭 BUG-V11-04。
- **BUG-V11-06 文档复核**：`04-compliance-ads.md` 顶部 r2 修订记录（`52cd6b1`）已将 2.5s/15s/3s 占位更新为常规 60%+2.0s、重燃 3.0s、冷却 20s、加载 8000ms、关闭兜底 120000ms、Boss 常规≤2+重燃额外≤1、首启 60s 会话+持久化最严口径、祝祷 +15%/-10%；`08-compliance-final.md`（`8097f68`）标注最终复核状态；`02-ued-mobile-controls.md` 扫描无 `2.5 秒/15 秒/180 秒` 旧数值占位（仅保留「不写 10 秒」等禁用话术/红线说明与 3 秒/20 秒终稿值）；游戏/候选包扫描无旧时长文案。QA 复核通过，关闭 BUG-V11-06。
- 完整输出：`tests/qa/v11/qa-regress2-scan.log`。

---

## 3. 独立交叉验证与 UED 走查修复回归

QA 独立探针（原文件位于 `/tmp/qa-ued-probe/`、`/tmp/qa-probes-regress2/`，日志/JSON 已复制为 `tests/qa/v11/qa-regress2-probe-*`）；不修改源码、不复用研发断言。

### 3.1 UED P0/P1 专项独立探针（844×390 / 667×375 / 1280×720，QA 自写）

**结果：60 项检查全部通过（60/60）**；日志 `qa-regress2-probe-ued.log` / `.json`。每档分辨率均独立验证并通过：

- **P0-1 摇杆区覆盖左列战技（BUG-V11-07 Closed）**：
  - `#joystick-zone` 右边界实测 **844=328px、667=239.5px、1280=532px**（与 `min(0.42W, skillGrid.left−16)` 一致，computed `--joy-zone-right` 与 rect.right 匹配 ±0.6px）；`zone.left=0`；`zone.right <= skillGrid.left−16`（`844:328≤344−16` 等）→ 与战技栏无几何重叠。
  - `elementFromPoint` 在 6 个 `.skill-btn` 中心、`#btn-attack/#btn-dodge/#btn-guard/#btn-heavy/#btn-heal` 中心及 `#btn-interact` 中心（靠近 CP1 祭坛真实触发交互后）**全部命中按钮自身/后代，无任何一点命中 `#joystick-zone`**（三档）。
  - **667×375 左列真实点击**：鼠标点击 `ember_slash` 中心 → 真实进入技能态/冷却 `cd>0`、精力 110→92；触屏点击 `shadow_raid` 中心（受控解锁后）→ 真实进入技能态/冷却 `cd>0`、精力 110→93；左列不再被摇杆区劫持。
  - 1280×720 P2-3 回归：鼠标拖动摇杆后 `#app[data-input]` 仍为 `keyboard`（不切 touch）。
- **P1-1 重燃态+携带余火死亡面板（BUG-V11-08 Closed）**：三档均构造 `deathsThisJourney=2` 再死 + `souls=12`（携带余火）+ fake tap 同意+宿主+过 60s 门控：
  - `#screen-death[data-refire="true"]`、重燃横幅可见且含「第 3 次倒下 · 余火不灭」；
  - `#death-sub` 为 `display:none`/`.is-hidden` 且文本为空；整屏文本「余火不灭」出现次数 **=1**（不再与副标题重复）；
  - 三按钮（revive/drop_protect/give-up）全部可见、**高度均 ≥44px（give-up 实测 ≥44）**、均在视口内、两两重叠面积 =0；`#screen-death`、`.death-panel`、document `scrollTop=0` 且 `scrollHeight <= clientHeight+1`（首屏无需滚动即见三按钮，无裁切）；give-up 中心 `elementFromPoint` 命中按钮本身（可点）。
- **P1-2 次级触控目标 <44px（BUG-V11-09 Closed）**：
  - `#btn-consent-close`、`#btn-sound/#btn-codex-hud/#btn-pause`、`#panel-codex/.close-x`、`#panel-privacy/.close-x` 三档均视觉 34×34，中心及上/下/左/右 ±20px `elementFromPoint` **5/5 命中按钮自身（非邻居/非画布）**；
  - HUD 音效图标中心 +20px 真实鼠标/触摸点击可切换声音状态；codex/隐私关闭 X +20px 真实点击可关闭面板；
  - 暂停菜单 5 按钮、设置隐私/清除/完成 3 按钮、标题可见次级按钮（桌面/移动各 4 个可见）高度均 **≥44px** 且全部在视口内（含 667×375）；
  - P2-1：触屏余火殿堂 `.codex-key` 可见数 0（桌面 6，键位保留桌面）。
- **P1-3 隐私政策按钮文案/状态同步（BUG-V11-10 Closed）**：
  - 隐私面板初始：`#btn-privacy-policy` 文案「查看《隐私政策》全文」、`aria-expanded="false"`、`#privacy-policy-body` 隐藏；点击后「收起《隐私政策》全文」/`aria-expanded="true"`/正文可见且长度 >1000；再点恢复「查看」/false/隐藏（三处同步）；`#privacy-status` 计算字号 **13px**；`#btn-privacy-toggle` 高 48、`#btn-privacy-policy` 高 44；
  - 同意弹窗内 `#btn-consent-policy` 同样初始「查看」/false/隐藏 → 展开「收起」/true/正文 >1000 字 → 再点恢复（三档均测；844/667 政策按钮在折叠线下需先滚入视口，属 UED 遗留 P2-5，非本次 P1-3 范围）。
- **无页面异常/console error**（三档）。

### 3.2 回归既有修复与全链路（BUG-V11-01/02、广告、无广告通关等）

- **核心逻辑探针（QA 独立）**：**102/102 通过**（日志 `qa-regress2-probe-core.log`/`.json`）——BUG-V11-01 `hurtInvuln` 12 项专项仍全过（首击 hp 120→110/hurtInvuln=0.60；0.60s 内第二击 invulnerable/0 伤害/不刷新余温/不重置硬直/不击退；0.583s 仍无敌、0.617s 恢复命中 8 伤害、35/36 帧边界、enemyStrike 路径、死亡/全局无敌/闪避/弹反/格挡/破防优先级）；PRD 数值/旧档迁移/连击/破防/处决/余温/击杀回复/余火堆/重燃/守护/祝祷/Boss 2+1/parity/TapTap 适配/FX 等原 90 项全部保持通过。
- **浏览器主探针（QA 独立）**：**56/56 通过**（`qa-regress2-probe-browser.log`/`.json`）——同意/拒绝/撤回、60s 双口径、450ms 防误触、isEnded 严格/降级、重燃、守护、祝祷、摇杆/布局、商店正式包/临时副本有/无 tap 全链路；祭坛面板静置 1.7s `ad_offer_show` **delta=0**。
- **广告展示专项探针（QA 独立）**：**10/10 通过**（`qa-regress2-probe-ad-offer.log`/`.json`）——死亡面板打开 revive+drop 各 +1、静置 1.7s 增量 0；祭坛打开+静置 1.7s 仅 +1（offer/altar/blessing_offer）、继续静置 0、重开 +1、冷却中仅记 1 次 eligible=false、冷却→可用 +1 offer+1 blessing_offer、拒绝隐藏 0；无页面异常。**OBS-V11-08 仍复现**：死亡面板冷却中打开后仅等冷却到期，`ad_offer_show` 不补记（`deltaReady=0`；祭坛同场景 `+1`）；无重复、无玩法影响（P3 观察保持）。
- **补充探针（QA 独立）**：**8/8 通过**（`qa-regress2-probe-extra.log`/`.json`）——键盘教学说明（A/D/J/1/2/空格/Esc）、余火殿堂 4 tab、设置开关写存档、休息后刷新继续、清档取消/确认、浏览器 v1 旧档迁移自动补发新技能。
- **必跑套件复跑**：unit 190/190、sim victory/deaths 0/kills 9/6 技能/Boss phase2、playthrough 桌面/移动 verdict=true/0 广告事件/kills 11/deaths 0、ad-flows 70/70、layout-audit 88/88、perf 29/29（6 场景 avg 60.1–60.6/minBucket 60）、store-v11 27/27、旧 store 19/19 全通过（详见 §2）。

### 3.3 H5/UED/PM/法务项状态总表

| 项 | 本次 QA 独立核实（d9679ee） | 状态 |
|---|---|---|
| UED P0-1 摇杆区覆盖左列战技 | 60/60 UED 探针：右边界 328/239.5/532、中心 elementFromPoint 全命中按钮非 zone、667 左列鼠标+触控真实施放、zone≤skillGrid.left−16 | **Closed（BUG-V11-07；H5 修复 d9679ee；QA 回归通过）** |
| UED P1-1 重燃+携带余火死亡面板溢出 | 三档首屏三按钮完整可见/高≥44/give-up≥44/无重叠/无滚动裁切/`#death-sub` 隐藏为空/余火不灭仅 1 次 | **Closed（BUG-V11-08；H5 修复 d9679ee；QA 回归通过）** |
| UED P1-2 次级触控目标 <44px | 三档 HUD 图标/关闭 X 视觉34×34且 ±20px 5/5 命中；HUD +20 真实点击生效；关闭 X +20 真实点击关闭；暂停5/设置3/标题4按钮高≥44且在视口内 | **Closed（BUG-V11-09；H5 修复 d9679ee；QA 回归通过）** |
| UED P1-3 隐私政策按钮文案/状态相反 | 三档隐私/同意两处按钮 查看(false/隐藏)↔收起(true/可见) 三处同步；privacy-status 13px；按钮高度 48/44 | **Closed（BUG-V11-10；H5 修复 d9679ee；QA 回归通过）** |
| UED P2-1/P2-2/P2-3/P2-7部分 | 触屏 codex 无键位 chip（桌面 6）；鼠标拖摇杆保持 keyboard；未觉醒首点提示（unit/ad-flows 70 通过）；交互胶囊变量公式与几何（layout 88 通过） | **已修复/已验证（非阻塞 P2）** |
| UED 遗留 P2-4/5/6/7/8 | 见 §5 与 06-implementation §9.7：短屏隐私/同意正文 12.5px、844 隐私两列；同意政策链接折叠线下（需滚动）；设置→隐私关闭回游戏；旧废弃 CSS 规则仍在；9px 标签未目视；均非阻塞 | **非阻塞观察（OBS-V11-13）** |
| BUG-V11-01/02 | core 102/102、browser 56/56、ad-offer 10/10、ad-flows 70/70 全保持；`#death-sub`/布局改动未影响广告行为 | **Closed（保持）** |
| BUG-V11-04 kills 口径 | PRD `3e1adbb` 已勘误：配置 8、sim9/browser11 正常、kills 不作硬性验收数；实测 sim9/browser11 与勘误一致 | **Closed（PM 3e1adbb）；QA 复核通过** |
| BUG-V11-06 文档占位 | 04 r2 `52cd6b1` 已同步 2.0s/3.0s/20s/8000ms 等；`08-compliance-final`（`8097f68`）复核状态；02-ued 当前无旧数值占位；游戏/候选包无旧时长文案 | **Closed（法务 52cd6b1 + 08 + UED 02）；QA 复核通过** |
| BUG-V11-03 旧 v1 脚本未迁移 | 仍未迁移；旧脚本失败为旧断言不匹配；新套件+探针覆盖关键路径 | **Open P2 测试债（非阻塞）** |
| BUG-V11-05 可选余火庇护 | PRD `3e1adbb` 确认本期未做、可选不阻塞；仅 config/存档预留字段、无 UI/残留文案 | **Accepted P3（范围说明）** |
| 真实宿主/真机/平台/提审/真人体验 | 本机无 TapTap 宿主/真机/广告填充/平台后台；fake tap 仅证协议与降级；headless 非真机 | **外部未覆盖 OBS-V11-07（上线/提审硬门禁）** |

---

## 4. 缺陷与观察项摘要（详见 `docs/qa-bug-list.md` v1.1 段）

**未发现 P0/P1 产品缺陷；UED P0-1/P1-1/P1-2/P1-3 已修复关闭（BUG-V11-07~10）；BUG-V11-01/02/04/06 保持 Closed；剩余非阻塞 P2/P3 与外部项如下。**

| 编号 | 级别 | 摘要 | 状态/QA 判定 |
|---|---|---|---|
| **BUG-V11-07** | UED P0 | 摇杆区宽度回退值过大覆盖左列战技（原 P0-1） | **Closed**（H5 修复 d9679ee；QA UED 探针 60/60 回归通过：边界 328/239.5/532、命中/施放全过） |
| **BUG-V11-08** | UED P1 | 重燃态+携带余火死亡面板溢出/免费按钮裁切（原 P1-1） | **Closed**（H5 修复 d9679ee；QA 三档回归通过：首屏三按钮完整≥44/无滚动裁切/无重复副文案） |
| **BUG-V11-09** | UED P1 | 次级触控目标 <44px（HUD/关闭 X/暂停/标题/设置，原 P1-2） | **Closed**（H5 修复 d9679ee；QA 三档 ±20px 命中与 ≥44 高度回归通过） |
| **BUG-V11-10** | UED P1 | 隐私政策按钮文案/aria/正文状态相反（原 P1-3） | **Closed**（H5 修复 d9679ee；QA 三档三处同步/13px/高度回归通过） |
| **BUG-V11-01** | P2 → Closed | `hurtInvuln` 0.60s 受击无敌 | **Closed**（f0f87fc 修复；本轮 core 102/102 + ad-flows 70/70 保持通过） |
| **BUG-V11-02** | P2 → Closed | `ad_offer_show` ticker 重复上报 | **Closed**（f0f87fc 修复；本轮 ad-offer 10/10 + browser delta 0 + ad-flows 70/70 保持通过） |
| **BUG-V11-04** | P3 → Closed | sim kills=9 vs PRD「11 击杀」口径 | **Closed**（PM `3e1adbb` 修订 PRD §1.5/§6.2 C7/§7.4；kills 不作硬性验收数；QA 复核通过） |
| **BUG-V11-06** | P2 → Closed | 法务/UED 文档 2.5s/15s/3s 旧占位 | **Closed**（法务 `52cd6b1` 04 r2 + `08-compliance-final` 8097f68 + UED 02 无旧占位；游戏/候选包一致；QA 复核通过） |
| **BUG-V11-03** | P2 | 旧 v1 `run-e2e.js`/`qa-ad-policy.js` 未迁移，部分旧 UI 自动覆盖缺失（测试债） | Open / P2（非阻塞；extra 8/8 已验证殿堂/设置/存档刷新/清档/旧档迁移功能正常；建议后续迁移） |
| **BUG-V11-05** | P3 | 可选 P1「余火庇护」未实现（PRD 3e1adbb 确认本期未做） | Accepted / P3（范围说明，非缺陷；owner 决定后续） |
| **OBS-V11-08** | P3 | 死亡面板冷却中打开→冷却到期变可用时不补记 `ad_offer_show`（实测 deltaReady=0；祭坛同场景补记 1 次；无重复/无玩法影响） | Open / P3 非阻塞观察（本轮复测仍为 deltaReady=0） |
| **OBS-V11-09** | P3 | headless `playthrough 844` 偶发 visibilitychange 自动暂停、脚本未处理 pause 覆盖层；本轮 regress2 pt-mobile 一次通过（60s，exit 0），未复现 | Open / P3 测试脚本健壮性建议（非产品缺陷） |
| **OBS-V11-13** | P2/P3 | UED 遗留 P2：P2-4 短屏隐私/同意正文 12.5px、844 隐私仍两列；P2-5 同意政策链接在折叠线下需滚动；P2-6 设置→隐私关闭回游戏（规范二选一可接受）；P2-7 部分废弃 CSS 仍保留；P2-8 9px 标签未目视截图确认 | Open / 非阻塞（按 06-implementation §9.7 排期；不影响 P0/P1 与功能） |
| **OBS-V11-07** | P3 | 真实 TapTap 宿主/fill/时长/onClose 真机形态、真机 iOS/Android/WebView/安全区、平台广告能力开通/隐私声明/广告位审批/提审、真人 30–45 分钟/手感、真机性能/发热未验证 | 外部未覆盖项；上线/提审硬门禁；不纳入本轮通过范围 |

> 编号说明：`BUG-V11-xx` 为缺陷记录，`OBS-V11-xx` 为观察项/外部项；UED 缺陷按任务卡映射为 `BUG-V11-07~10`（与既有观察 `OBS-V11-08/09` 前缀不同）。

---

## 5. 未覆盖外部项与限制

1. **真实 TapTap 宿主/真实广告**：无 TapTap 客户端/PC 宿主/真机/广告位填充；真实广告时长/`onClose` 形态/`onError`/`destroy`/切后台/弱网/填充收益均未验证；仅 fake `window.tap` + 适配器单测。平台 app 1187769 广告能力开通、隐私声明、广告位审批、提审/发布为 owner/运营/法务动作，本轮未执行。
2. **真机/多机型**：无 iOS/Android 真机/模拟器；刘海机真实 `env(safe-area-inset-*)`（headless 恒 0）、真实多点触控/手势冲突、WebKit/Safari/Android WebView 差异、性能/发热/内存、音频实际听感未验证；UED 走查 P0-1 的 WebKit touch adjustment 风险仅以 Chromium mouse/touch 实测 + elementFromPoint 验证修复，真机仍需按 UED 建议做盲操测试。
3. **性能口径**：headless Chrome + `--disable-gpu` 软件渲染；本次 perf 六场景 avg 60.1–60.6/minBucket 全 60，不代表真机 GPU/低端设备；播放中途/长时压力/真实连点/发热未测；`fx.setQuality` LOD 未自动触发。
4. **真人体验/视觉观感**：30–45 分钟通关时长、手感/挫败感仅模拟数据（simTime 26.1s 倍速；浏览器脚本 60s 操作），无真人试玩；QA 探针为 DOM/CSS/命中/布局验证，未做人工视觉美学评审（UED 亦未做像素级目视，P2-8 9px 标签等建议截图目视确认）。
5. **UED 遗留 P2 非阻塞项**（见 06-implementation §9.7 / OBS-V11-13）：P2-4（≤500 高隐私/同意正文 12.5px、844 隐私仍两列）、P2-5（同意弹窗「查看隐私政策」在折叠线下需滚动）、P2-6（设置→隐私关闭回游戏而非返回设置，规范二选一可接受）、P2-7 余部（旧 `.move-pad/.skill-bar/.action-pad` 废弃 CSS 仍保留）、P2-8（主键/动作/战技第二行 9px 标签未目视确认）；均不影响本轮 P0/P1 与功能验收。
6. **测试覆盖/环境限制**：旧 v1 E2E/QA 脚本未迁移（BUG-V11-03）；QA 探针为一次性脚本（未入库，只入库日志/JSON）；受控状态布置用于部分流程；候选包 `--check-archive` 在临时副本重建的 zip 因时间戳元数据哈希不同（内容 `diff -qr` 完全一致），仓库候选包哈希以 commit d9679ee 的 `e2b17244…5df72` 为准；headless pt-mobile 偶发 visibility 自动暂停（OBS-V11-09，本轮未复现）。
7. **其他**：未改 `games/xiaoxiaoxingqiu/**`；未上传 TapTap/未提审/未发布/未改平台后台；未改活动/运营内容。

---

## 6. 证据文件清单（`games/ashen-vow/tests/qa/v11/`）

**本次 UED 走查修复回归新增（qa-regress2-\*）**：

| 文件 | 内容 |
|---|---|
| `qa-regress2-unit.log` | 独立单测 190/190（exit 0，856.7ms） |
| `qa-regress2-sim.log` | 独立模拟通关（exit 0，victory/deaths=0/kills=9/simTime=26.1/6 技能/Boss phase2） |
| `qa-regress2-pt-desktop.log`、`qa-regress2-pt-mobile.log` | 独立浏览器无广告通关（1280×720 granted boot110 fps60 / 844×390 declined boot113 fps60；kills=11/deaths=0/0 广告事件） |
| `qa-regress2-ad-flows.log` | 独立广告全流程 fake tap 70/70（exit 0；含 BUG-V11-01/02 原断言与 UED 适配） |
| `qa-regress2-layout-audit.log` | 独立三档布局审计 88/88（exit 0；含 UED P0-1/P1-1/P1-2/P1-3/P2 断言） |
| `qa-regress2-perf-mobile.log`、`qa-regress2-perf-mobile-results.json` | 独立性能/移动端 29/29、6 场景 FPS 60.1–60.6、bootMs 109–113ms、清理校验 |
| `qa-regress2-store-v11-smoke.log`、`qa-regress2-old-store-smoke.log` | 新候选包 27/27；旧归档 19/19 |
| `qa-regress2-old-build-guard.log` | 旧构建脚本冻结保护（exit 1 预期拒绝） |
| `qa-regress2-build.log` | 临时副本 `build --check-archive` exit 0（21 文件/186,987B/旧归档未变） |
| `qa-regress2-scan.log` | 环境/HEAD/源码副本一致性、新候选包哈希/结构/旧归档/扫描/旧构建保护/重建内容一致、PRD/法务/UED 文档复核 |
| `qa-regress2-probe-ued.log`、`qa-regress2-probe-ued.json` | **QA 独立 UED P0/P1 专项探针 60/60**（三档摇杆边界/命中/左列施放、重燃死亡面板、HUD/关闭 X ±20、暂停/标题/设置≥44、隐私/同意政策三处同步、P2-1/P2-3） |
| `qa-regress2-probe-core.log`、`qa-regress2-probe-core.json` | QA 独立核心探针 102/102（BUG-V11-01 仍通过 + 原 90 项全过） |
| `qa-regress2-probe-browser.log`、`qa-regress2-probe-browser.json` | QA 独立浏览器探针 56/56（广告/同意/重燃/祝祷/摇杆/商店包；祭坛 1.7s delta=0） |
| `qa-regress2-probe-ad-offer.log`、`qa-regress2-probe-ad-offer.json` | 广告展示去重探针 10/10（死亡/祭坛静置、重开、冷却资格；记录 OBS-V11-08 deltaReady=0） |
| `qa-regress2-probe-extra.log`、`qa-regress2-probe-extra.json` | QA 补充探针 8/8（教学/殿堂/设置/存档刷新/清档/旧档迁移） |

**历史证据保留（未覆盖）**：`qa-*`（Wave3 初始 fca3e9b）、`qa-regress-*`（f0f87fc 修复回归）；研发日志 `tests/qa/v11/unit-v11.log` 等未被覆盖或修改。

---

## 7. 本轮 QA 验收结论与后续建议（d9679ee）

- **通过（内部/候选包范围）**：v1.1 代码（`d9679ee`）与 `release/taptap-v1.1/ashen-vow-h5-v1.1.zip`（**186,987 B / SHA-256 `e2b17244e2f39dea6fb6a8cce4f7af2914f0a452997d7a288b3f72eadbd5df72`**）在本地 headless Chrome + fake `window.tap` 口径下通过 UED 走查修复回归与最终内部验收；P0=0、P1=0；UED P0-1/P1-1/P1-2/P1-3 已修复并经 QA 独立探针 60/60 验证关闭；BUG-V11-01/02/04/06 保持 Closed；必跑命令全绿（unit 190、sim、playthrough×2、ad-flows 70、layout 88、perf 29、store-v11 27、旧 store 19、旧 build 冻结 exit1、build check exit0）；候选包无 Mock/无后门/无违禁词，旧归档未变。
- **剩余非阻塞项**：BUG-V11-03（旧 v1 测试债）；UED 遗留 P2-4/5/6/7/8（OBS-V11-13）；BUG-V11-05（可选 P1 未做，Accepted）；OBS-V11-08（死亡面板资格变化少记一次）；OBS-V11-09（headless 偶发 visibility 暂停，本轮未复现）；外部未覆盖 OBS-V11-07（真实宿主/真机/平台/提审/真人体验）仍未闭环，**不构成“可上线/可提审”结论**。
- **后续**：若源码/候选包在此 commit 之后有任何改动，本报告对候选包哈希与测试结果失效，需重跑受影响套件（至少 unit、ad-flows、layout-audit、perf-mobile、store-v11-smoke、build/scan 与独立 UED/core/ad-offer 探针）；外部门禁（平台广告能力开通、隐私声明、广告位审批、真机留证、提审）按 owner/运营/法务排期执行；本轮 QA 未上传 TapTap、未提审、未发布、未改平台后台与活动。

---

## 8. 历史基线记录（保留追溯）

### 8.1 f0f87fc 修复回归基线（BUG-V11-01/02；QA 证据提交 `7ad8637`）

- 候选包：`185,473 B`，SHA-256 `958258934d7c425ec8f2cf6885c58b90747dbf55ddc63239632106395176eb3a`；旧归档 `95018b24…f962` 未变。
- QA 独立回归结果：unit **188/188**；sim `victory=true/deaths=0/kills=9/simTime=26.1`；playthrough 桌面/移动 `verdict=true`（bootMs 124/105、fps 60/56、kills=11/deaths=0）；ad-flows **69/69**；layout 24/24；perf 29/29（avg 60.2–60.5、bootMs 100–120ms）；store-v11 27/27；旧 store 19/19；build check exit0（重建内容一致）；独立探针 core **102/102**、browser 56/56、ad-offer 10/10、extra 8/8。BUG-V11-01/02 关闭；BUG-V11-03/06 Open P2、BUG-V11-04/05 Open/Accepted P3、OBS-V11-07/08/09 记录；证据 `tests/qa/v11/qa-regress-*`。

### 8.2 Wave3 初始基线 fca3e9b（QA 报告/证据提交 `7aca27b`）

- 候选包：`184,758 B`，SHA-256 `f5fc5c61b21d3aec9a60a8120f737d6609d583d2b7bbccc36d2177e4967a1b88`。
- 初始结果：unit 185/185；sim victory/deaths=0/kills=9/simTime=26.8；playthrough 桌面/移动 `verdict=true`（bootMs 135/105、fps 60/54）；ad-flows 64/64；layout 24/24；perf 29/29；store-v11 27/27；旧 store 19/19；独立探针 core 90/91（唯一失败 BUG-V11-01 `hurtInvuln`）、browser 56/56（祭坛 1.7s `ad_offer_show` +3 即 BUG-V11-02）、extra 8/8；当时 BUG-V11-01/02 Open(P2)、BUG-V11-03 Open、BUG-V11-04 Open(P3)、BUG-V11-05 Accepted、BUG-V11-06 Open、OBS-V11-07 外部未覆盖；证据 `tests/qa/v11/qa-*`。

---

*本报告（d9679ee UED 走查修复回归版）所有结论由 2026-12-21 QA 独立实际运行支撑；证据日志见 `games/ashen-vow/tests/qa/v11/qa-regress2-*`，完整缺陷/观察项状态见 `docs/qa-bug-list.md` v1.1 段。*
