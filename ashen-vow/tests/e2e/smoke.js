'use strict';
const { launch, sleep } = require('./harness');
const path = require('path');

(async () => {
  const cdp = await launch({ width: 1280, height: 720, debugPort: 9455, shotsDir: path.join(__dirname, '..', 'qa', 'shots') });
  try {
    console.log('bootMs', cdp.bootMs);
    console.log('title state', await cdp.eval('JSON.stringify({ready:window.__ASHEN_READY__, err:window.__ASHEN_BOOT_ERROR__||null, dbg:window.AshenVow && window.AshenVow.getDebugState() && {scene:window.AshenVow.scene,mode:window.AshenVow.mode,overlay:window.AshenVow.overlay,consent:window.AshenVow.consentOpen,fps:window.AshenVow.fps}})'));
    await cdp.screenshot(path.join(cdp.shotsDir, 'smoke-01-consent.png'));
    await cdp.mouseClick('#btn-consent-yes');
    await sleep(300);
    console.log('after consent', await cdp.eval('JSON.stringify({consent:window.AshenVow.save.consent, modalHidden:document.getElementById("modal-consent").classList.contains("is-hidden"), label:document.getElementById("btn-primary-label").textContent})'));
    await cdp.screenshot(path.join(cdp.shotsDir, 'smoke-02-title.png'));
    await cdp.mouseClick('#btn-primary');
    await sleep(500);
    console.log('after primary', await cdp.eval('JSON.stringify(window.AshenVow.getDebugState(), (k,v)=> k==="analytics"||k==="save"?undefined:v).slice(0,1600)'));
    await cdp.screenshot(path.join(cdp.shotsDir, 'smoke-03-tutorial.png'));
    // close tutorial if open
    if (await cdp.rect('#btn-tutorial-close')) { await cdp.mouseClick('#btn-tutorial-close'); await sleep(500); }
    console.log('after tutorial', await cdp.eval('JSON.stringify({mode:window.AshenVow.mode, overlay:window.AshenVow.overlay, game:window.AshenVow.game.getSnapshot().player, fps:window.AshenVow.fps, err:window.__ASHEN_BOOT_ERROR__||null})'));
    await cdp.screenshot(path.join(cdp.shotsDir, 'smoke-04-game.png'));
    await cdp.hold('KeyD', 1100);
    await sleep(200);
    console.log('after walk', await cdp.eval('JSON.stringify({p:window.AshenVow.game.getSnapshot().player, enemies:window.AshenVow.game.getSnapshot().enemies.map(e=>({t:e.type,x:e.x,hp:e.hp,st:e.state,agg:e.aggro})), camX:window.AshenVow.game.getSnapshot().camX})'));
    await cdp.screenshot(path.join(cdp.shotsDir, 'smoke-05-walk.png'));
    console.log('errors', await cdp.eval('JSON.stringify({page:window.__pageErrors||[], console:[]})'));
    console.log('pageErrors', JSON.stringify(cdp.pageErrors));
    console.log('consoleErrors', JSON.stringify(cdp.consoleErrors));
    console.log('requests', JSON.stringify(cdp.requests));
  } catch (e) {
    console.error('SMOKE ERROR', e.stack || e);
    try { await cdp.screenshot(path.join(cdp.shotsDir, 'smoke-error.png')); } catch (e2) {}
    console.log('pageErrors', JSON.stringify(cdp.pageErrors));
    console.log('consoleErrors', JSON.stringify(cdp.consoleErrors));
  } finally {
    cdp.close();
    cdp.cleanup();
  }
})();
