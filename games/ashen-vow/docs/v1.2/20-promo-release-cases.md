# Android 宣传图：从驳回到上线的回归案例

适用入口：工厂门禁 E/F、余火项目 `release-self-check.js`。平台点名的是双宣传图的高清、标题、主体、构图与美术表现；下表的 OCR、动作交点等是团队复核发现，不是平台逐条给出的驳回理由。

| Case / 输入 | 在哪里拦 | 修复与通过条件 |
|---|---|---|
| P01：旧图服务器预审已 passed，随后两图仍因素材质量被退 | 不能以 `valid=true` 或 `preaudit_status=passed` 代替独立审图 | 复核者看最终横图、方图和商店尺寸缩略图，写下实际看到的主体、动作、标题、边缘与结论；未审或 REVISE 不上传。 |
| P02：导出 1920×1080，但整张场景来自 640×360 底图放大 | 美术交稿时查渲染来源，尺寸检查独自发现不了 | 在目标尺寸画布直接绘制游戏角色与场景，保留像素风；方图在 1440×1440 直接绘制，沿用横图主体与镜头，不拉伸。 |
| P03：缩略图能读标题，原尺寸横图 OCR 漏掉「余火誓约」；历史稿还出现 CRIT、45! 或标题贴边 | 两种比例分别看全幅与缩略图，分别跑中文 OCR 和非标题文字检测 | 调整横图标题，移除 HUD，留安全边距；本次双图全幅中文识别均为准确标题，不因方图标题区域的低置信度英文误读误判。 |
| P04：两把剑有空隙，火星散落，背景日轮比接触点更抢眼 | 视觉复核给 REVISE；不能用 OCR 正确来放行 | 左骑前倾、右骑迎击，双刃交到同一点，把最亮的火花收在交点，弱化日轮。最终缩小仍能读出交锋，两图均获 APPROVE。其他游戏检查各自玩法的动作和反馈，不要求一定有剑。 |
| P05：复核后仅替换方图或改一个标题字 | 上传前及提审前对两份 PNG 分别核验 SHA-256 | 任一哈希不符立即退出。重新看这对最终文件，更新结论和双图指纹；不得仅刷新哈希。 |
| P06：本地是新图，后台素材位仍是旧图，或预检出现新 PREAUDIT 警告 | 绑定后回读 `banner_4` / `square_promo_image`，逐像素比对；检查快照与服务端预检 | 对错位素材重新绑定并回读；按新警告整改。只允许历史 `AUDIT_REJECTED` 提示，阻塞、其他警告或非 passed 均不提审。 |

**执行顺序（从 `games/ashen-vow` 目录运行）：**

1. 美术、QA 按 P01–P04 检查；在本版本目录写 `promo-review.json`（[真实样例](../../release/taptap-v1.2/promo-review.json)）。它是独立复核者对指定文件的记录，不是自动审美评分。任何改图都要重新复核。
2. 上传前跑 `node scripts/promo-review-gate.js release/taptap-v1.2`。离线回归：`node --test tests/unit/promo-review-gate.test.js`。新版本替换目录，不复用旧稿的批准记录。
3. 经授权绑定素材后、提交审核前跑 `RELEASE_DIR=release/taptap-v1.2 node scripts/release-self-check.js`。仅在目标草稿可提审且 `fail=0` 时继续；无授权不写平台，线上版本不为演练重复提审。
4. 分别记录 `review_submitted/reviewing` 和 `published/online`，前者不代表上线。

**真实正例：** app `1187769`，`V-20261221-1`，横/方素材 `1633568` / `1633570`，H5 主包仍为 `931067`。当时的[23 项自检](../../release/taptap-v1.2/review-8/self-check.txt)及[提审回执](../../release/taptap-v1.2/review-8/submission.json)保留原样；本次只读回查 `list-versions` 得 `status=online`、`last_event=published`。新增的指纹门禁是上线后的流程改进，不计入历史 23 项。
