/*
 * QA Bot（07-qa）辅助：实际运行 lead 的 tests/e2e/playthrough.js（只读、不改它），
 * 但通过运行时包装 harness.launch 强制使用本 Bot 自己的静态服务器端口（8140–8149）与
 * Chrome 调试端口（9480–9499），并把 lead 脚本的截图前缀 pt- 重定向为 qa-playthrough-，
 * 避免复用 lead 的 8137 服务器/9460 调试端口或覆盖 lead 的截图产物。
 *
 * 用法：node tests/qa/qa-run-playthrough.js [width=844] [height=390] [mobile=1] [consent=declined]
 * 输出：tests/qa/qa-playthrough-<w>x<h>-<consent>.log 与 qa-playthrough-result.json
 */
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('./qa-helpers');
const ROOT = H.ROOT;

(async function main() {
  const width = parseInt(process.argv[2] || '844', 10);
  const height = parseInt(process.argv[3] || '390', 10);
  const mobile = process.argv[4] === '1';
  const consent = process.argv[5] === 'declined' ? 'declined' : 'granted';
  const outLog = path.join(__dirname, 'qa-playthrough-' + width + 'x' + height + '-' + consent + '.log');
  const outJson = path.join(__dirname, 'qa-playthrough-result.json');
  const lines = [];
  const log = (s) => { lines.push(s); console.log(s); };

  let srv = null;
  let result = null;
  const t0 = Date.now();
  try {
    srv = await H.startStaticServer(8142);
    const dbgPort = await H.pickFreePort(9490, 9499);
    log('[qa-run-playthrough] own static server: http://127.0.0.1:' + srv.port + ' (pid ' + srv.pid + '), chrome debug port: ' + dbgPort);
    log('[qa-run-playthrough] run lead script tests/e2e/playthrough.js unmodified via harness.launch override: ' + width + 'x' + height + ' mobile=' + mobile + ' consent=' + consent);

    // 运行时包装（不改 lead 文件）：只覆盖 launch 的端口/截图前缀
    const harness = require('../e2e/harness');
    const origLaunch = harness.launch;
    harness.launch = async (opts) => {
      const cdp = await origLaunch(Object.assign({}, opts, { port: srv.port, debugPort: dbgPort }));
      const origShot = cdp.screenshot.bind(cdp);
      cdp.screenshot = async (file) => origShot(String(file).replace(/pt-/g, 'qa-playthrough-'));
      return cdp;
    };
    const { runPlaythrough } = require('../e2e/playthrough');
    result = await runPlaythrough({ width, height, mobile, consent, debugPort: dbgPort, maxMs: 300000 });
    const summary = {
      ran: true, script: 'tests/e2e/playthrough.js (unmodified, launched via tests/qa/qa-run-playthrough.js)',
      width, height, mobile, consent,
      ok: result.ok, bootMs: result.bootMs, fps: result.fps,
      durationMs: Date.now() - t0,
      rests: result.rests, errors: result.errors,
      pageErrors: result.pageErrors, consoleErrors: result.consoleErrors,
      requests: result.requests ? { count: result.requests.length, allLocal: result.requests.every((u) => u.startsWith('http://127.0.0.1:' + srv.port + '/')), bad: result.requests.filter((u) => !u.startsWith('http://127.0.0.1:' + srv.port + '/')) } : null,
      progress: result.progress ? {
        bossDefeated: result.progress.bossDefeated, eliteDefeated: result.progress.eliteDefeated,
        unlockedSkills: result.progress.unlockedSkills, unlockedPassives: result.progress.unlockedPassives,
        achievements: Array.isArray(result.progress.achievements) ? result.progress.achievements : Object.keys(result.progress.achievements || {}), stats: result.progress.stats
      } : null,
      ads: result.ads || null,
      finalMode: result.final ? { mode: result.final.mode, overlay: result.final.overlay, error: result.final.error } : null,
      log: result.log || []
    };
    log('==== PLAYTHROUGH RESULT SUMMARY ====');
    log(JSON.stringify(summary, null, 2));
    const checks = {
      won: summary.ok === true,
      noAdsUsed: summary.ads && summary.ads.runRevives === 0 && summary.ads.checkpointCycleRevives === 0 && summary.ads.bossReviveUsed === 0 && (summary.progress && summary.progress.stats.adRevives === 0),
      bossAndEliteDefeated: !!(summary.progress && summary.progress.bossDefeated && summary.progress.eliteDefeated),
      skillsUnlocked: !!(summary.progress && summary.progress.unlockedSkills && summary.progress.unlockedSkills.length >= 4),
      passivesUnlockedInfo: !!(summary.progress && summary.progress.unlockedPassives && summary.progress.unlockedPassives.length >= 1),
      noPageErrors: summary.pageErrors.length === 0 && summary.consoleErrors.length === 0
    };
    log('QA checks: ' + JSON.stringify(checks));
    log('说明：lead 的无广告 Bot 通关只验证“拒绝广告仍可完整通关（4 技能 + 精英 + Boss 两阶段）”；它不在 Boss 战刻意弹反 2 次，故被动仅 ember_heart（无 counter_ember/read_eye 属该 Bot 路线差异，不影响通关；被动解锁链由 E2E-B9a/B9d 独立覆盖）。');
    fs.writeFileSync(outJson, JSON.stringify({ startedAt: new Date(t0).toISOString(), finishedAt: new Date().toISOString(), summary, checks }, null, 2));
    fs.writeFileSync(outLog, lines.join('\n') + '\n');
    log('log -> ' + outLog);
    process.exitCode = (checks.won && checks.noAdsUsed && checks.bossAndEliteDefeated && checks.skillsUnlocked && checks.noPageErrors) ? 0 : 1;
  } catch (e) {
    log('FATAL: ' + String(e && e.stack || e));
    try { fs.writeFileSync(outLog, lines.join('\n') + '\n'); } catch (e2) {}
    process.exitCode = 1;
  } finally {
    if (srv) await srv.stop();
  }
})();
