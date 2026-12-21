# release/ · 《余火誓约 EMBER VOW》TapTap H5 MVP 交付包

> 说明：本目录/本 README 归档的是开发版（含本地 Mock 广告）与第一版验收；**TapTap 商店无广告上架包、素材、资质与提审回执在 [`taptap-store/README.md`](taptap-store/README.md)**。商店包不包含 Mock 广告与 QA 句柄。


> 构建时间：2026-12-20 23:36（Asia/Shanghai；集成复核后的注释修订版）
> 构建内容：`index.html` + `css/` + `src/`（与仓库 `games/ashen-vow/` 当前源码逐文件一致；已包含 BUG-QA-01 修复，但**未包含** `docs/`、`tests/`、`node_modules` 等非运行文件）
> 当前广告：**本地测试广告占位（Mock）**，不产生真实广告请求/收益；未接入真实 TapTap SDK。

## 1. 文件清单

| 路径 | 说明 |
|---|---|
| `taptap-mvp/ashen-vow-h5-mvp.zip` | 可部署静态包（159KB，解压约 600KB；解压后根目录为 `index.html`、`css/`、`src/`、`README.txt`） |
| `taptap-mvp/staging/` | zip 对应的解压版静态站点（目录结构与 zip 根一致，便于直接预览） |
| `taptap-mvp/screenshots/` | 18 张最终验收截图（来自主控与 QA 真实浏览器测试；详见 §3） |
| `taptap-mvp/ashen-vow-h5-mvp.zip.sha256` | zip 的 SHA-256 校验值 |

**SHA-256**：`560993ef49199f3d4e14ae76b268f49d18b3efdf7a72eba2ec99103716f02c90`

## 2. 运行 / 部署

```bash
# 解压后（或直接进入 staging/）
cd release/taptap-mvp/staging
python3 -m http.server 8137 --bind 127.0.0.1
# 浏览器打开 http://127.0.0.1:8137/index.html
```

- 也可直接双击 `index.html` 运行（`file://`；个别浏览器会限制 localStorage，游戏会降级为内存态）。
- 上线/上传 TapTap H5：只需上传 zip 解压后的 `index.html`、`css/`、`src/`（`README.txt` 可不上传），保持 `css/`、`src/` 相对路径；入口为 `index.html`。
- 建议横屏：手机 844×390 / 667×375（DPR 2 验证），桌面 1280×720。
- 首次进入先选择「同意并启用激励广告」或「仅游玩（不启用广告）」；拒绝广告仍可完整通关。

## 3. 截图清单（`taptap-mvp/screenshots/`）

| 文件 | 对应场景 / 来源 |
|---|---|
| `01-title-desktop.png` | 标题画面（桌面 1280×720；QA E2E） |
| `02-consent.png` | 首次隐私与广告同意弹窗（QA E2E） |
| `03-gameplay-desktop.png` | 新游戏进入灰烬回廊（HUD、触屏/鼠标按钮、场景；QA E2E） |
| `04-boss-phase1.png` | 无冠者 Boss 战第一阶段（主控无广告 Bot 通关截图） |
| `05-boss-phase2.png` | Boss 第二阶段（断冠之怒；主控通关截图） |
| `06-unlock-skill.png` | 真实击败精英后解锁「影袭」的揭示界面（QA E2E） |
| `07-victory.png` | 击败 Boss 后胜利结算（QA E2E） |
| `08-death-offer.png` | 「余火已熄」死亡结算：观看广告复活 / 守护余火 / 放弃并回祭坛（主控 ad-flows） |
| `09-mock-rewarded-ad.png` | 本地测试广告覆盖层（标注“本地测试广告 · 非真实广告”，倒计时 + 领取/关闭；主控 ad-flows） |
| `10-boss-revived.png` | Boss 战观看广告复活后：Boss 保留当前血量、玩家 50% 生命/满精力/1.5s 无敌（主控 ad-flows） |
| `11-ad-fail-fallback.png` | 广告加载失败后留在死亡页并提示“广告未完成，可回祭坛继续。”（主控 ad-flows） |
| `12-mobile-844-gameplay.png` | 移动端 844×390 横屏游玩 HUD 与操作区（QA perf-mobile） |
| `13-mobile-844-death.png` | 移动端 844×390 死亡/拒绝广告降级界面（QA E2E/移动端） |
| `14-mobile-667-boss.png` | 移动端 667×375 Boss 战（布局与 Boss 血条；QA 移动端） |
| `15-codex.png` | 余火殿堂 · 主动技能（锁定/已觉醒与解锁条件；QA E2E） |
| `16-privacy-metrics.png` | 隐私与广告说明 + 本地广告数据面板（QA E2E） |
| `17-ngplus.png` | 新周目开始后（保留成长、Boss 更强、余火之心下复活 HP 60/120；QA E2E） |
| `18-portrait-rotate.png` | 竖屏“请横屏游玩”提示（QA perf-mobile） |

> 截图来自自动测试的最终轮/最终复跑；更完整的 70+ 张过程截图在仓库 `games/ashen-vow/tests/qa/shots/`（不随 zip 发布）。主控无法在此模型下做主观审美评分，截图用于人工复核像素风、可读性与特效表现。

## 4. 本包对应的验证状态（摘要，完整证据见 `games/ashen-vow/docs/06-acceptance-report.md`）

- **Node 单测**：`node --test tests/unit/*.test.js` → **183 / 183 pass**（ads 45、fx 38、boss-ai 24、save-progression 40、combat 36）。
- **QA 独立 E2E**（`tests/e2e/run-e2e.js`，headless Chrome + CDP）：**28 / 28 tests、396 / 396 checks 通过**（含修复 BUG-QA-01 后的主控复跑）。
- **QA 性能/移动端**（`tests/e2e/perf-mobile.js`）：**11 / 11 tests、224 / 224 checks 通过**；1280×720、844×390(dpr2) 在待机与 Boss 二阶段均 `avgFps=60`（headless 软件渲染，非真机）；boot 93–96ms；真实触摸操作 20/20。
- **主控广告全流程**（`tests/e2e/ad-flows.js`）：**78 / 78 checks 通过**（复活/Boss 保留血量/周期·冷却·单局限制/失败取消不扣资源/守护余火/拒绝同意/刷新继续）。
- **无广告通关**：主控 `playthrough.js` 与 QA 独立包装运行（844×390 mobile、**declined**）均 `ok=true`、0 次广告事件、4 技能、Boss 两阶段击败、0 deaths。
- **模拟通关**：`node tests/qa/sim-playthrough.js` → `victory=true`、`adRevives=0`、Boss `phase=2`、4 技能。
- **已知低优先级/信息项**：QA BUG-QA-02（Boss 战第二次死亡自然流程先显示 `checkpoint_limit`，仍满足 Boss≤1；`boss_limit` 由受控状态/单测验证）、BUG-QA-03（矮屏次级触控目标 32–38px 低于 40–44 建议值；主操作按钮 44–48px 达标）；BUG-QA-01/04 已修复并复测。详见 `docs/qa-bug-list.md`。

## 5. 上线前必须完成（本包含 Mock，不可直接上线）

1. 接入真实 TapTap 激励视频 SDK/广告位并真机联调；线上缺少真实 SDK 时不得回退 Mock 发奖（应禁用广告位/提示不可用）。
2. 完成隐私政策/用户协议、SDK 清单与数据安全说明、适龄提示/健康游戏忠告等法务与渠道合规；完成名称/商标检索。
3. 真机矩阵验证性能/触控/旋转/后台恢复/音频解锁；种子玩家体验与难度调优。
4. 上线构建移除 `window.AshenVow` QA 调试句柄与“本地测试广告模拟”设置项；更新商店页/图标/截图/视频。
5. 完整风险与门禁见 `games/ashen-vow/docs/07-risks-roadmap.md`。

## 6. 运营铁律

- **不做实物奖品、不做现金红包**；任何运营/活动奖励仅限游戏内虚拟奖励（皮肤、技能特效、称号、技能体验/加强等）。
- 广告不出售永久技能、永久数值或通关能力；所有技能/被动/成就仍只通过游戏内里程碑、成就、强敌、Boss 与挑战解锁。
