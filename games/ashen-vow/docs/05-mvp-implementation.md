# 05 · 第一阶段可运行 MVP 实现方案与关键代码/伪代码

> 交付物是可直接运行的静态 H5 原型（`games/ashen-vow/index.html` + `src/` + `css/`）。本文件说明实现顺序、关键代码路径、广告/复活核心伪代码与调参入口；实际可运行结果与证据见 `docs/06-acceptance-report.md`。

## 1. 实施顺序（已实际执行）

1. **契约冻结**：主控先定 `src/config.js`（唯一数据源）与 UI DOM id、事件、`AV` 命名空间、存档形状、`save.ads` 字段、文件归属；把完整规格写入 `.orca/games/ashen-vow/specs/*.md`（输入/输出/修改文件范围/接口依赖/验收标准）。
2. **并行派出 Bot**（全部使用 bitto 的 deepseek-v4.1-flash，经 Orca `worker-start` 派发；详见 `docs/bot-execution-log.md`）：
   - 产品/策划 → GDD 草案（归档到 `docs/drafts/`，由主控按实现校准为 `docs/02-game-design.md`）；
   - 广告/变现 → `src/core/ads.js`、`revive-fsm.js`、`tests/unit/ads.test.js`；
   - 表现/特效 → `src/game/fx.js`、`src/render/pixel-font.js`、`tests/unit/fx.test.js`；
   - 关卡/Boss → `src/game/boss-ai.js`、`tests/unit/boss-ai.test.js`；
   - UI/存档 → `src/core/storage.js`、`progression.js`、`tests/unit/save-progression.test.js`。
3. **主控并行实现**：`config.js`、`analytics.js`、`audio.js`、`input.js`、`player.js`、`enemies.js`、`game.js`、`pixel-art.js`、`renderer.js`、`index.html`、`css/style.css`、`ui.js`、`main.js`；同时编写 QA 用 `bot-core.js`、`sim-playthrough.js`、`harness.js`。
4. **集成**：按依赖顺序在 `index.html` 加载经典脚本；对接 Bot 模块 API（实际函数签名以代码与 Bot 报告为准）；修复集成中发现的真实 Bug（如 Boss `roar` 被破绽打断导致不进入二阶段、移动端教学按钮越界、Bot 卡在隐藏解锁按钮等）。
5. **验证**：Node 单测（Bot 模块 + 主控模拟通关）；真实 Chrome headless 的桌面/移动通关；随后派出「战斗程序 Bot」做规则测试、「测试/性能 Bot」做独立 E2E/性能/移动端验收；主控修复 Bug 并复测。
6. **打包**：`release/` 输出可部署静态包与截图，清理测试残留。

## 2. 关键模块与调用链

### 2.1 启动与主循环（`src/main.js`、`src/ui/ui.js#tick`）

```js
// main.js（经典脚本；window.AshenVow 暴露 QA/调试句柄，可读写，上线前移除/隐藏）
var app = new AV.App(); app.init(); app.start(); window.AshenVow = app;

// ui.js#tick(nowMs)
App.prototype.tick = function (nowMs) {
  var dt = clamp(now - last, 0, 0.1);
  if (scene === 'game' && mode === 'playing' && !overlay) {
    if (input.consume('interact')) handleInteract();     // 祭坛 / 碑文
  }
  if (scene === 'game') { game.update(dt); updateHUD(dt); }
  renderer.render(game, this, now);                    // 低分辨率世界 → 全屏 Canvas
};
```

`Game.update(realDt)` 的关键顺序（`src/game/game.js`）：

```
_updateCameraFx(realDt)                       // 震屏/缩放/闪白衰减始终用真实时间
if (state !== 'playing' || paused) return
if (hitstopMs > 0) { hitstopMs -= realDt*1000; return }   // 顿帧：冻结一切模拟
dt = realDt * (slowmo ? slowmo.scale : 1)
player.update(dt) → enemies.update(dt,this) → _updateProjectiles(dt)
→ _updateDelayedAoes(dt) → _updateCombo(dt) → _updateCorpsePickup()
→ _updateInteractions() → _updateZone() → _checkBossTrigger()
→ _updateCamera(dt) → fx.update(dt)
```

### 2.2 命中判定与打击反馈（`src/game/game.js#resolvePlayerMelee`）

```js
// 实际逻辑（精简）
var crit = this._critRoll() < critChance;                    // 15%（重击 +5%），确定性 PRNG
var amount = Math.max(1, Math.round(
  base * player.attackMul * (1 + bonusMul) * (crit ? 1.6 : 1)
));
var res = enemy.takeHit(this, amount, { poise, knockback, hitstun, fromX: player.x });
fx.spawnHitSpark(enemy.x, enemy.getCenterY(), player.facing, { heavy, crit });
fx.spawnDamageText(enemy.x, enemy.getCenterY() - 14, amount + (crit ? '!' : ''), { crit });
sfx(crit ? 'crit' : (heavy ? 'hitHeavy' : 'hit'));
hitstop((params.hitstop || 45) + (crit ? 28 : 0));          // 命中顿帧 45–125ms（暴击 +28）
shake((params.shake || 0.22) + (crit ? 0.1 : 0));           // trauma² × 14px 位移
zoomPulse(heavy ? 0.028 : 0.012);                           // 1.0 → ≤1.12 再衰减
_addCombo();                                                // 连击 +1、窗口 2.2s、3/5/10 里程碑
if (res.killed) handleEnemyKilled(enemy);                   // 余火、魂吸、解锁检查
```

- 攻击动作状态机在 `Player._updateAttack/_updateSkill`：`startup → active → recovery`，在 active 起点只触发一次命中判定并播 `Game.spawnSlash(...)`（调用 `FXSystem.spawnSlash` 预设）。
- 受击：`Game.registerPlayerHurt` → `sfx('hurt') + hitstop(80) + shake(0.55) + flash('#e5484d') + 红色火花/余烬 + 伤害飘字 + 可选震动`。
- 完美闪避与弹反在 `Game.enemyStrike` 中统一结算：慢动作、闪色、冲击环、文字、统计、敌人 `onParried`、`_checkProgress()`（详见 `docs/02` §2.4）。

### 2.3 打击感/技能特效落点（实际参数）

| 触发 | 顿帧 | 震屏 trauma | 缩放 | FXSystem 调用（位于 `Game`/`Player`/`Enemy`） |
|---|---|---|---|---|
| 轻击命中 / 暴击 | 45–50ms（+28） | 0.18–0.22（+0.10） | +0.012 | `spawnSlash(style:'light'/'light3')`（橙金 3 层弧）、`spawnHitSpark(heavy:false)`、`spawnDamageText` |
| 重击命中 | 95ms（+28） | 0.50（+0.10） | +0.028 | `spawnSlash(style:'heavy')`（4 层白核 + 延迟残弧 + 5 火星）、`spawnHitSpark(heavy:true)` |
| 余烬斩 Q | 75ms（命中） | 0.45 | +0.028 | `spawnSlash(style:'skill_ember')`（5 层赤橙金，radius 66，12 火星 + 8 余烬 + 闪斑）、橙色残影（每 0.05s）、`spawnDodgeDust` |
| 影袭 E（3 段） | 每段 40ms；末段 90ms | 每段由参数 | +0.012/+0.028 | `spawnSlash(style:'skill_shadow')` 交错紫/青弧 + 2 条回声弧、紫色残影、末段 `triggerSlowmo(0.18, 0.35)` |
| 归烬·天陨 R | 125ms（命中） | 0.78 | +0.055 | `spawnMeteor`、`spawnExplosion(radius:80,count:34)`、双 `spawnShockwave(108/66)`、`spawnPillar(height:140)`、`spawnSlash(style:'skill_skyfall', radius:92)`、`spawnScorch(2.4s)`、`spawnEmbers(26)`、屏幕闪金 |
| 终式·薪火 F | 每段 36ms；终段 140ms | 每段 0.32–0.80 | 终段 +0.055 | 4 段 `spawnSlash(style:'skill_finale')` + 终段 `spawnPillar` / `spawnExplosion` / 慢动作 0.24s |
| 弹反 | 120ms | 0.42 | +0.04 | 金色十字命中火花（`heavy+crit`）、`spawnShockwave(46, flatten .75)`、`spawnEmbers(12)`、`PARRY` 像素飘字、慢动作 0.16s、闪金 |
| 完美闪避 | 0 | — | — | 慢动作 0.16s、闪青、`spawnShockwave(36)`、`spawnEmbers(10)`、`DODGE` + 精力返还飘字 |
| Boss 二阶段转场 | 120ms | 0.95 | +0.055 | `spawnBossBurst`、`spawnShockwave(150)`、闪红、慢动作 0.32s、`roar` 音效；`roar` 期间不掉破绽 |
| Boss 击败 | 200ms | 1.0 | +0.09 | 双 `spawnExplosion`、`spawnShockwave(150)`、`spawnPillar(160)`、`spawnBossBurst`、`spawnEmbers(36)`、慢动作 1.0s（×0.2）、闪金、`victory` 音效 |

> `FXSystem` 粒子上限 480；上述单次大招最多约 40–60 个新粒子，落在上限内。顿帧期间 `FXSystem.update` 不推进，视觉“冻结”；镜头震动/闪光用真实时间继续，保持冲击力。

### 2.4 Boss AI 集成（`Enemy._updateBoss`，`boss-ai.js`）

```js
// 关键同步点（实际代码的等价伪代码）
if (boss.state === 'attack') { _updateAttack(); return; }      // 帧数据与判定由 enemies.js 执行
if (boss.state === 'roar') { if (++stateTime >= 1.15) { phase=2; ai.onRoarFinished(); game.onBossPhase2(); } return; }
var intent = ai.update(dt, {bossX, playerX, hp, maxHp, poise}); // 纯逻辑选招/阶段/移动
switch (intent.action) {
  case 'roar': state='roar'; stateTime=0; game.onBossRoar(); break;
  case 'attack': startAttack(intent.attackId); _aiBusyAttack=true; break;  // 结束/取消时 ai.onAttackFinished()
  case 'move': x = clamp(x + intent.dir * intent.speed * dt, arena); break;
  case 'idle': break;
}
// 弹反 → onParried(): poise-=20; ai.onParry(); poise<=0 → ai.onStagger(1.2)+破绽
// 破绽/强制硬直 → ai.onStagger(dur)；roar 期间不进入破绽、不被 onStagger 打断
// 广告复活 → enemy.resetAlert(game): 中断当前出招(ai.onAttackFinished) → ai.onStagger(1.5)，保留 HP/phase
```

### 2.5 死亡掉落与复活（`src/game/game.js` 核心节选）

```js
Game.prototype.handlePlayerDeath = function (source) {
  if (this.state === 'dead') return;
  this.state = 'dead'; this.player.state = 'dead'; ...
  var carried = this.progress.souls || 0;
  var oldCorpse = this.progress.corpse;
  var newCorpse = carried > 0 ? { x: deathX, souls: carried, zone } : null;
  this.progress.corpse = newCorpse;          // 先落盘，刷新页面无法绕过掉落
  this.progress.souls = 0;
  this.pendingDeath = { x: deathX, carriedSouls: carried, oldCorpse, newCorpse, bossActive, zone };
  this.projectiles = []; this.delayedAoes = [];
  this.stats.deaths++; this.combo.count = 0;
  this.track('player_death', {...}); this.emit('death', {pendingDeath}); this.saveProgress('death');
};

Game.prototype.reviveFromDeath = function () {
  var pd = this.pendingDeath; if (!pd || this.state !== 'dead') return false;
  this.progress.souls += pd.carriedSouls;    // 本次“未真正掉落”：余火与旧堆回滚
  this.progress.corpse = pd.oldCorpse;
  this.stats.adRevives++;
  this.adPolicy.applyReviveSuccess(this.ads, { bossActive: !!pd.bossActive }); // 计数 +1（Boss 战含 bossReviveUsed）
  this.pendingDeath = null;
  this._syncPlayerMods(false);
  this.player.reviveAt(pd.x, 1.5);           // HP=ceil(50%maxHp)、精力满、1.5s 无敌、冷却清零
  this.state = 'playing';
  this.projectiles = []; this.delayedAoes = [];
  this.enemies.resetAlert(this);             // 存活敌人失仇恨 1.5s；Boss 保留 HP/phase，AI 停手 1.5s；已死敌人保持 dead
  this.fx.spawnReviveBurst(...); ...; this.track('revive_success', {...}); this.emit('revived'); this.saveProgress('revive');
  return true;
};

Game.prototype.beginAdRequest = function (placement) {
  // 先 AdPolicy.beginRequest：校验周期/Boss/单局/冷却；通过后立刻写 ads.lastRequestAt=now（失败也计冷却）并保存
  var res = this.adPolicy.beginRequest(placement, this.ads, {bossActive: pd.bossActive, carriedSouls: pd.carriedSouls});
  if (res.ok) this.saveProgress('ad_request');
  return res;
};
```

- `returnToCheckpointWithDropProtect()`：`souls += carried`、`corpse = oldCorpse`、`stats.adDropProtects++`、回最近祭坛满状态（Boss/普通敌人重置）、不动 `runRevives`。
- `returnToCheckpoint('give_up')`：不清除 `corpse`（本次死亡掉落已落盘）、回最近祭坛满状态、不动 `checkpointCycleRevives/runRevives`；`emit('checkpoint_returned')`。
- 两个方法都通过 `_placeAtCheckpoint()` 重置运行时状态、敌人、镜头并重新进入 `playing`。

### 2.6 广告/复活在 App 层的接线（`src/ui/ui.js` 伪代码）

```js
// 死亡弹窗
onDeath() {
  mode = 'dead'; fsm.die(pendingDeath); showDeath(); armAdButtonsAfter(450ms);
  updateDeathScreen(trackOffer=true);            // 调 getAdStatus → 可用性/原因；记录 ad_offer_show
  startCooldownTicker();                         // 每 500ms 刷新禁用原因/倒计时
}

requestRewarded(placement) {
  if (!deathArmed || adBusy || mode !== 'dead') return;
  var status = getAdStatus(placement);           // consent + adService.isAvailable + AdPolicy.canRequest
  if (!status.ok) { showDeathMessage(status.message); return; }
  track('ad_click', {placement});
  var req = game.beginAdRequest(placement);      // 写 lastRequestAt 并持久化
  if (!req.ok) { showDeathMessage(req.message); return; }
  fsm.beginAd(placement); track('ad_request', {placement});
  adBusy = true; adSettled = false; hideDeath(); stopCooldownTicker();
  adService.showRewarded(placement, {
    onSuccess: r => onAdSettled('success', placement, r), // 恰好一次
    onFail:    r => onAdSettled('fail', placement, r),
    onCancel:  r => onAdSettled('cancel', placement, r)
  });
}

onAdSettled(kind, placement, result) {
  if (adSettled) return; adSettled = true; adBusy = false;
  if (kind === 'success') {
    track('ad_complete'); track('ad_reward_granted');
    if (placement === 'revive') {
      fsm.adSuccess({placement}); var ok = game.reviveFromDeath(); fsm.respawnComplete(); finishDeathResume();
    } else {
      fsm.adSuccess({placement}); var ok = game.returnToCheckpointWithDropProtect(); fsm.respawnComplete(); finishDeathResume();
    }
  } else {
    track(kind === 'cancel' ? 'ad_cancel' : 'ad_fail', {placement, reason});
    if (placement === 'revive') track('revive_fail', {reason});     // 仅埋点，不扣次数/资源
    fsm[kind === 'cancel' ? 'adCancel' : 'adFail']({code: errCode});  // 回到 OFFER_REVIVE
    mode = 'dead'; game.state = 'dead'; showDeath(); showMessage('广告未完成，可回祭坛继续。');
    updateDeathScreen(true); startCooldownTicker();                  // 冷却已开始，按钮禁用并显示倒计时/原因
  }
}

giveUpToCheckpoint() {
  fsm.chooseCheckpoint({via:'button'}); game.returnToCheckpoint('give_up'); fsm.respawnComplete(); finishDeathResume();
}
```

`AdPolicy` 的权威规则（纯函数，便于单测）：

```js
canRequest('revive', ads, {now, bossActive, carriedSouls}):
  checkpointCycleRevives >= 1                 → {ok:false, reason:'checkpoint_limit', ...}
  bossActive && bossReviveUsed >= 1           → {ok:false, reason:'boss_limit', ...}
  runRevives >= 2                             → {ok:false, reason:'run_limit', ...}
  remaining = 180000 - (now - lastRequestAt)  → remaining > 0 ? {ok:false, reason:'cooldown', remainingMs, message:'广告冷却中，还剩 MM:SS'} : allow
canRequest('drop_protect', ads, {now, carriedSouls}):
  !(carriedSouls > 0) → {ok:false, reason:'no_souls', ...}
  冷却同上（不占 revive 配额）
beginRequest: 允许才写 ads.lastRequestAt = now（失败/取消也生效；拦截不写）
applyReviveSuccess: runRevives++, checkpointCycleRevives++, (bossActive) bossReviveUsed++
applyDropProtectSuccess: 不改计数
```

### 2.7 解锁与揭示（`Progression.refreshUnlocks` → `App.onUnlocks`）

- `Game` 在击杀、弹反、完美闪避、连击里程碑、碑文、休息、淬火、Boss 阶段等时调用 `_checkProgress()` → `Progression.refreshUnlocks(progress, {bossParryCount: this.bossParryCount})`。
- 返回值 `{newSkills, newPassives, newAchievements, newMilestones, newChallenges}`；`Game` 立即应用新被动（`_syncPlayerMods(true)` 补足最大生命差值）、写埋点、保存、`emit('unlocks')`。
- `App.onUnlocks`：所有新成就/挑战发 Toast；新技能/新被动进入 `unlockQueue`，暂停模拟，依次显示 `#screen-unlock`（图标、类别、名称、描述、解锁条件、进度点、继续按钮）；最后一个揭示关闭时若 `game.pendingVictory` 为真则弹 `#panel-victory`，否则 `grantGrace(0.8)` 后恢复战斗。
- **公平性保证**：`Progression` 只读 `progress` 与 `bossParryCount`，不读 `ads` 或同意状态；`ads.runRevives=99` 不会解锁任何内容（见 `tests/unit/save-progression.test.js`）。

### 2.8 存档与设置（`src/core/storage.js` + `App`）

- `Storage.load()` → `normalizeSave`；若 `progress.started || consent` 存在则作为当前存档；首次无存档用 `defaultSave(Date.now())`。
- 新旅程：用 `_freshSave()` 新建（保留 consent/settings/`ads.lastRequestAt`），`game.bindSave(save)` → `game.beginJourney('new')`。
- 继续旅程：`game.bindSave(当前 save)` → `beginJourney('continue')`（保留所有计数/冷却/尸体/永久击杀/解锁）。
- 新周目：`game.startNgPlus()`（保留成长、重置世界/周期/余火/广告复活计数，保留 `lastRequestAt`）。
- 清档：确认后 `Storage.clear()` + `Analytics.clear()` → `defaultSave` → 回标题并重新弹出首次隐私同意。
- 自动保存：每次击杀/死亡/复活/回祭坛/休息/淬火/解锁/碑文/锁定 Boss 阶段/广告请求/设置/同意/每 5 秒自动保存（`saveProgress(reason)`）。

### 2.9 输入与触屏（`src/ui/input.js`、`index.html#touch-controls`）

- 键盘 `KeyA/KeyD/ArrowLeft/ArrowRight` 移动；`KeyJ/KeyK/Space/KeyL/KeyQ/KeyE/KeyR/KeyF/KeyH/KeyW` 动作；`Escape/KeyP` 由 App 的系统键处理（暂停/关闭面板/推进解锁）。
- 屏幕按钮用 Pointer Events：`pointerdown` 置 `down[action]=true` & `pressed[action]=true`；`pointerup/pointercancel/lostpointercapture` 清 `down`；多指并发用 `pointerId → action` 映射与计数；`touch-action:none`、阻止右键菜单；`setPointerCapture` 避免滑出丢失。
- `interact` 由 App 在每帧 `game.update` 前 `input.consume('interact')` 读取；“离开”/暂停/弹窗打开时 `input.releaseAll()` 防止粘键。
- QA 用 `setVirtualDown/pressVirtual` 与真实键盘/触屏共用同一 `InputManager` → `Player` 路径（见 `tests/e2e/playthrough.js` 注入的 autopilot）。

### 2.10 渲染与场景（`src/render/renderer.js`）

- `Renderer.resize()`：`lowW = clamp(round(270×aspect),420,640)`；`canvas.width=cssW*dpr`（dpr≤2）；通知 `game.setViewWidth(lowW)` 并 clamp 相机。
- 标题：渐变夜空 + 星 + 大月 + 王城剪影 + 余烬行者（`PixelArt.drawPlayer` 1.8×）+ 插地大剑 + 飘升余烬 + 左暗角。
- 世界：`drawBackdrop`（ruins/bridge/throne 交叉淡入）→ 相机变换（整像素 camX + 震屏 + 缩放脉冲）→ `drawFloor`（三主题砖缝/裂缝/符文/红毯/台阶）→ `drawProps`（立柱/枯树/挂旗/灯柱锁链/火盆/王座）→ 雾门 → 祭坛/碑文/余火堆 → `fx.renderBack` → 落点/震地/突进预警 → 实体排序绘制（PixelArt+白闪）→ 血条 → 玩家 → 投射物 → `fx.render` → 闪白叠色 → 低分辨率上下暗角。
- 视差背景与 Boss 锁场镜头：`game.camX` 目标（Boss 战 = 1440 − viewW/2；否则玩家前视 0.42 屏 + 18 前视偏移），指数平滑；`trauma² × 14px` 震屏与 `zoom` 脉冲在相机变换中生效。

### 2.11 响应式/移动端实现

- CSS 变量 `--unit: clamp(42px, 11.6vh, 64px)`；技能按钮宽度 = `--unit`，主要动作按钮 ≈ 44–64px 见方；底部操作条为「左移动 / 中技能+饮药 / 右动作」三组，互不重叠；HUD 顶部左（HP/精力/余火/淬火）+ 中（Boss 血条，仅 Boss 战时）+ 右（音效/余火殿堂/暂停）。
- 矮屏（高度 ≤500px）：隐藏标题侧栏装饰、教学键位表、压缩面板垂直按钮至 34px 与间距 4px；标题正文 2 行截断；死亡弹窗紧凑（副标题/页脚在极小高度按规则隐藏但仍保留核心按钮与页脚于 844×390）。竖屏显示 `#rotate-gate`。
- 测试见 `tests/e2e/layout-audit.js`（开发诊断）与 QA 的 `tests/e2e/perf-mobile.js` / `run-e2e.js`。

## 3. 实际发现的集成问题与修复（摘要）

| 问题 | 根因 | 修复 |
|---|---|---|
| Boss 二阶段不触发，`phase` 停在 1 | 玩家在 1.15s `roar` 转场期间继续输出，破绽打断转场；`BossAI.onStagger` 在 roar 中无效导致 AI 卡在 roar busy | `Enemy.takeHit` 在 Boss `roar` 期间不累计破绽；`_enterPoiseBreak` 与 `onParried` 对 roar 直接返回；转场结束后正常 `onRoarFinished()` → `phase=2` |
| 移动端 844×390 / 667×375 教学面板的「踏入余烬」按钮超出可视区，触摸点不到 | 矮屏面板内容溢出，按钮被面板滚动区裁剪 | 高度 ≤500px 隐藏装饰性 `.key-grid`（键位已写入上方列表）并压缩间距，按钮回到面板内可点；同时压缩暂停面板按钮与教学/死亡布局 |
| 浏览器 Bot 卡在隐藏的解锁覆盖层 | 测试脚本在解锁结束后仍尝试点击隐藏按钮 | 修正测试脚本 `click()` 仅点击可见元素并按 `app.mode==='unlock'` 判定（非游戏 Bug） |
| 移动端技能按钮 39×47px 偏小 | `.skill-btn` 宽 0.86×unit | 改为 1.0×unit（44–45px 宽，高度 45–47px） |
| 触摸/鼠标目标在面板内需滚动可达（隐私面板） | 矮屏内容较长 | 面板自身可滚动（`overflow-y:auto`），仍可触达；报告记录 |
| **淬火 +8 最大生命未生效**（战斗 Bot 发现） | `Player.applyModifiers/reviveAt` 只计算 `100 + 被动maxHp`，漏掉 `quenchLevel × upgrade.hpPerLevel` | 改为 `maxHp = 100 + mods.maxHp + quenchLevel×8`；`Game.quench()` 的 `healDelta=true` 同步补足当前生命；复活 HP 按新上限 `ceil(50%×maxHp)`；`tests/unit/combat.test.js` 复测通过（Lv.3 时 124，复活 62；加余火之心 144、复活 72） |
| **闪避 0.1s 收招冷却未生效**（战斗 Bot 发现，BUG-2） | `config.player.dodge.cooldown` 未被读取 | `Player` 增加 `dodgeCooldown`：闪避结束时设为 0.1s，冷却中再按被拒绝并提示“闪避冷却中”；休息/复活/重生清零；模拟通关复测仍 0 死亡通关 |
| **精英被弹反削韧至 0 未进入 1.15s 破绽**（战斗 Bot 发现，BUG-3） | `Enemy.onParried` 对非 Boss 一律走 0.95s 硬直，未检查 `poise<=0` | 非 Boss 且 `isElite && poise<=0` 时改走 `_enterPoiseBreak(game,'parry')`（1.15s 破绽 + `BREAK` 事件/反馈 + 韧性重置）；其余维持 0.95s 硬直 |

其余实际 Bug 与复测状态见 `docs/qa-bug-list.md` 与 `docs/bot-reports/02-combat.md`。

## 4. 本地运行与复现

```bash
cd games/ashen-vow
python3 -m http.server 8137 --bind 127.0.0.1
# 浏览器打开 http://127.0.0.1:8137/index.html （桌面 1280×720，或移动模拟 844×390 横屏）
# 也可直接双击 index.html（file:// 亦可运行；本地存档在 file:// 下按浏览器策略可能受限）

# 单元测试（Node 24，零依赖）
node --test tests/unit/*.test.js

# Node 无头模拟无广告通关（约 0.1 秒内，本机实测约 0.06s）
node tests/qa/sim-playthrough.js

# 浏览器无广告 Bot 通关（真实 DOM 点击 + 真实 Game/Player 逻辑；桌面/移动、同意/拒绝路线）
node tests/e2e/playthrough.js 1280 720 0 granted
node tests/e2e/playthrough.js 844 390 1 declined

# QA E2E / 性能与移动端脚本（Bot 07 交付；见 docs/bot-reports/07-qa.md）
node tests/e2e/run-e2e.js             # QA 独立 E2E（28 tests / 396 checks，约 2 分钟）
node tests/e2e/perf-mobile.js        # QA 性能/移动端/触屏/竖屏（11 tests / 224 checks，约 65 秒）
node tests/e2e/ad-flows.js all      # 主控浏览器广告全流程（78 checks，约 40 秒）
```
