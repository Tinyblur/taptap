/*
 * 启动入口：创建 App、启动 rAF 主循环，并暴露 （商店候选包不暴露调试句柄）。
 */
(function (global) {
  'use strict';
  function boot() {
    var errEl = document.getElementById('fatal-error');
    var errText = document.getElementById('fatal-error-text');
    function fatal(err) {
      try {
        if (global.console && console.error) console.error('[余火誓约] 启动失败', err);
        if (errText) errText.textContent = '游戏启动失败：' + ((err && err.message) || err) + '。请刷新重试，或确认通过静态服务器打开。';
        if (errEl) errEl.classList.remove('is-hidden');
        global.__ASHEN_BOOT_ERROR__ = String((err && err.stack) || err);
      } catch (e) { /* ignore */ }
    }
    try {
      var AV = global.AV;
      if (!AV || !AV.App) throw new Error('核心脚本未加载完成');
      var app = new AV.App();
      app.init();
      app.start();
      /* 商店候选包：不暴露调试句柄 */
      global.__ASHEN_READY__ = true;
    } catch (err) {
      fatal(err);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
