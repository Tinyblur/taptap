'use strict';
const { launch, sleep } = require('./harness');
function rectInfoScript(selectors) {
  return `(() => {
    const out = { vw: innerWidth, vh: innerHeight, docScrollW: document.documentElement.scrollWidth, docScrollH: document.documentElement.scrollHeight, items: {} };
    for (const sel of ${JSON.stringify(selectors)}) {
      const el = document.querySelector(sel);
      if (!el) { out.items[sel] = null; continue; }
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      const visible = cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      out.items[sel] = { visible, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom), sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight, fs: cs.fontSize };
    }
    return out;
  })()`;
}
async function rectInfo(cdp, sels) {
  const v = await cdp.eval(rectInfoScript(sels));
  return typeof v === 'string' ? JSON.parse(v) : v;
}
function report(name, info, viewport) {
  console.log('\n== ' + name + ' ' + viewport + ' ==');
  const problems = [];
  for (const [sel, r] of Object.entries(info.items)) {
    if (!r) { console.log('  (absent) ' + sel); continue; }
    if (!r.visible) continue;
    const outside = r.x < -1 || r.y < -1 || r.right > info.vw + 1 || r.bottom > info.vh + 1;
    console.log(`  ${sel}: ${r.x},${r.y} ${r.w}x${r.h} right=${r.right} bottom=${r.bottom}${r.sw > r.cw + 2 ? ' SW/' + r.sw + '>' + r.cw : ''}${outside ? '  <-- OUTSIDE VIEWPORT' : ''}`);
    if (outside) problems.push(sel + ' outside viewport');
    if (r.w < 1 || r.h < 1) problems.push(sel + ' zero size');
  }
  if (info.docScrollW > info.vw + 1) problems.push('document scrollWidth > viewport (' + info.docScrollW + '>' + info.vw + ')');
  console.log(problems.length ? '  PROBLEMS: ' + problems.join('; ') : '  no obvious overflow');
  return problems;
}
(async () => {
  const viewports = [
    { w: 1280, h: 720, mobile: false, dpr: 1, name: 'desktop' },
    { w: 844, h: 390, mobile: true, dpr: 2, name: 'mobile-landscape' },
    { w: 667, h: 375, mobile: true, dpr: 2, name: 'mobile-small' }
  ];
  for (let vi = 0; vi < viewports.length; vi++) {
    const vp = viewports[vi];
    const cdp = await launch({ width: vp.w, height: vp.h, mobile: vp.mobile, dpr: vp.dpr, debugPort: 9470 + vi, shotsDir: undefined });
    try {
      const tag = vp.name;
      // consent
      let info = await rectInfo(cdp, ['#modal-consent .panel', '#modal-consent .consent-panel', '#btn-consent-yes', '#btn-consent-no', '#consent-title']);
      report(tag + ' / consent', info, vp.w + 'x' + vp.h);
      await cdp.screenshot(require('path').join(cdp.shotsDir, `audit-${tag}-01-consent.png`));
      await cdp.mouseClick('#btn-consent-no');
      await sleep(300);
      // title
      info = await rectInfo(cdp, ['#screen-title', '.title-copy', '.logo', '#btn-primary', '#btn-primary-label', '#btn-new-game', '.title-row', '.title-side', '.title-footer', '.title-footer .link-btn', '#save-summary']);
      report(tag + ' / title', info, vp.w + 'x' + vp.h);
      const overlap = await cdp.eval(`(() => { const c = document.querySelector('.title-copy').getBoundingClientRect(); const s = document.querySelector('.title-side'); if (!s || getComputedStyle(s).display === 'none') return null; const r = s.getBoundingClientRect(); return { copyRight: Math.round(c.right), sideLeft: Math.round(r.left) }; })()`);
      console.log('  title overlap check', JSON.stringify(overlap));
      await cdp.screenshot(require('path').join(cdp.shotsDir, `audit-${tag}-02-title.png`));
      await cdp.mouseClick('#btn-primary');
      await cdp.waitFor("window.AshenVow.overlay === 'tutorial'", 5000, 'tutorial');
      await sleep(250);
      info = await rectInfo(cdp, ['#panel-tutorial .panel', '#tutorial-title', '#btn-tutorial-close', '.key-grid', '#tutorial-lines']);
      report(tag + ' / tutorial', info, vp.w + 'x' + vp.h);
      await cdp.screenshot(require('path').join(cdp.shotsDir, `audit-${tag}-03-tutorial.png`));
      await cdp.mouseClick('#btn-tutorial-close');
      await sleep(300);
      info = await rectInfo(cdp, ['#hud', '.hud-left', '.hud-right', '.hud-center', '#boss-bar', '#touch-controls', '.move-pad', '.skill-bar', '.action-pad', '.move-btn', '.skill-btn[data-skill-id="ember_slash"]', '.heal-btn', '.parry-btn', '.light-btn', '#zone-banner', '.combo']);
      report(tag + ' / gameplay HUD', info, vp.w + 'x' + vp.h);
      await cdp.screenshot(require('path').join(cdp.shotsDir, `audit-${tag}-04-game.png`));
      // button touch sizes
      const ctrlSizes = await cdp.eval(`(() => { const out = []; document.querySelectorAll('#touch-controls .ctrl-btn').forEach(b => { const r = b.getBoundingClientRect(); out.push({a: b.dataset.action + (b.dataset.skill ? ':' + b.dataset.skill : ''), w: Math.round(r.width), h: Math.round(r.height)}); }); return out; })()`);
      console.log('  controls', JSON.stringify(ctrlSizes));
      // open codex via HUD
      await cdp.mouseClick('#btn-codex-hud');
      await sleep(250);
      info = await rectInfo(cdp, ['#panel-codex .panel', '#codex-tabs', '#codex-body', '.codex-card', '#codex-body .tab']); // last selector might not exist
      report(tag + ' / codex', info, vp.w + 'x' + vp.h);
      await cdp.screenshot(require('path').join(cdp.shotsDir, `audit-${tag}-05-codex.png`));
      await cdp.mouseClick('#panel-codex .close-x');
      await sleep(250);
      // pause → settings
      await cdp.mouseClick('#btn-pause');
      await sleep(200);
      info = await rectInfo(cdp, ['#screen-pause .panel', '#pause-summary', '#btn-resume', '#btn-pause-title']);
      report(tag + ' / pause', info, vp.w + 'x' + vp.h);
      await cdp.mouseClick('#btn-pause-settings');
      await sleep(250);
      info = await rectInfo(cdp, ['#panel-settings .panel', '#setting-sound', '#setting-ad-mode', '#btn-clear-save', '#btn-settings-close', '.setting-list']);
      report(tag + ' / settings', info, vp.w + 'x' + vp.h);
      await cdp.screenshot(require('path').join(cdp.shotsDir, `audit-${tag}-06-settings.png`));
      await cdp.mouseClick('#panel-settings .close-x');
      await sleep(250);
      // back at playing? closeOverlay from settings resumes playing (pause replaced) — open privacy from pause? no direct: press pause then? skip privacy via title later
      // death overlay: setup a real death by moving player next to husk with low hp and not acting, let enemy hit
      await cdp.eval(`(() => { const g = window.AshenVow.game; const h = g.enemies.list.find(e => e.type === 'husk' && !e.dead); g.player.x = h.x - 40; g.player.hp = 3; h.x = Math.max(40, g.player.x + 28); h.aggro = true; h.alertCooldown = 0; h.attackCooldown = 0; g.player.invuln = 0; })()`);
      await cdp.waitFor("window.AshenVow.mode === 'dead'", 8000, 'death');
      await sleep(700);
      info = await rectInfo(cdp, ['#screen-death .death-panel', '#death-title', '.death-stats', '#death-actions', '#btn-revive', '#btn-drop-protect', '#btn-give-up', '.death-foot', '#death-message']);
      report(tag + ' / death', info, vp.w + 'x' + vp.h);
      await cdp.screenshot(require('path').join(cdp.shotsDir, `audit-${tag}-07-death.png`));
      const deathText = await cdp.eval(`JSON.stringify({revive: document.getElementById('btn-revive').innerText, drop: document.getElementById('btn-drop-protect').innerText, give: document.getElementById('btn-give-up').innerText, reason: document.getElementById('revive-reason').innerText, dropDisabled: document.getElementById('btn-drop-protect').disabled})`);
      console.log('  death buttons', deathText);
      await cdp.mouseClick('#btn-give-up');
      await sleep(400);
      // privacy back on title? use return title via pause
      await cdp.mouseClick('#btn-pause'); await sleep(200); await cdp.mouseClick('#btn-pause-title'); await sleep(350);
      await cdp.mouseClick('#screen-title [data-panel="privacy"]'); await sleep(250);
      info = await rectInfo(cdp, ['#panel-privacy .panel', '.privacy-grid', '.privacy-copy', '.metrics-card', '#btn-privacy-enable', '#btn-privacy-disable', '#ad-metrics']);
      report(tag + ' / privacy', info, vp.w + 'x' + vp.h);
      await cdp.screenshot(require('path').join(cdp.shotsDir, `audit-${tag}-08-privacy.png`));
      console.log('  pageErrors', JSON.stringify(cdp.pageErrors), 'consoleErrors', JSON.stringify(cdp.consoleErrors.filter(e => !/favicon/.test(e))));
    } catch (e) {
      console.log('AUDIT ERROR', vp.name, e.stack || e);
      try { await cdp.screenshot(require('path').join(cdp.shotsDir, `audit-${vp.name}-error.png`)); } catch (e2) {}
      console.log('pageErrors', JSON.stringify(cdp.pageErrors), 'consoleErrors', JSON.stringify(cdp.consoleErrors));
    } finally {
      cdp.close(); cdp.cleanup();
    }
  }
})();
