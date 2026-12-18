/**
 * ui.js — DOM 界面层：主界面 / 对局界面 / 结算与确认弹窗 / 道具栏 / 输入接线。
 * 对局画面（牌堆、卡槽、临时区、动画）由 render.js 的 Canvas 负责；
 * 本层只做屏幕切换、按钮状态与事件分发，不含玩法规则。
 */
(function (root) {
  'use strict';
  const DDX = (root.DDX = root.DDX || {});

  const ITEM_META = {
    undo: { name: '撤销', ico: '↩️' },
    shuffle: { name: '洗牌', ico: '🔀' },
    hint: { name: '提示', ico: '💡' },
    out: { name: '移出', ico: '📤' },
  };

  function $(id) {
    return document.getElementById(id);
  }

  function createUI(deps) {
    const { game, renderer, audio, storage, levels } = deps;
    const MAX_LEVEL = storage.MAX_LEVEL;

    let save = storage.load();
    let resultTimer = null;

    // ------------------------------------------------------------ 屏幕切换

    function showScreen(name) {
      $('screen-menu').hidden = name !== 'menu';
      $('screen-game').hidden = name !== 'game';
    }

    function showMenu() {
      if (resultTimer) {
        clearTimeout(resultTimer);
        resultTimer = null;
      }
      save = storage.load(); // 重新读取（胜利后已写入）
      renderMenu();
      showScreen('menu');
    }

    function renderMenu() {
      const totalStars = Object.values(save.best).reduce((a, b) => a + b, 0);
      $('menu-progress').textContent =
        '进度：已解锁 ' + save.unlocked + ' / ' + MAX_LEVEL + ' 关 · 累计 ★ ' + totalStars + ' / ' + MAX_LEVEL * 3;
      $('btn-start').textContent = '开始游戏（第 ' + save.unlocked + ' 关）';
      const grid = $('level-grid');
      grid.innerHTML = '';
      for (let i = 1; i <= MAX_LEVEL; i++) {
        const unlocked = i <= save.unlocked;
        const btn = document.createElement('button');
        btn.className = 'level-btn' + (unlocked ? '' : ' locked');
        btn.disabled = !unlocked;
        const stars = save.best[String(i)] || 0;
        btn.innerHTML =
          '<span class="lv-num">' + (unlocked ? i : '🔒') + '</span>' +
          '<span class="lv-stars">' + starText(stars) + '</span>';
        if (unlocked) {
          btn.addEventListener('click', () => {
            audio.unlock();
            startLevel(i);
          });
        }
        grid.appendChild(btn);
      }
    }

    function starText(n) {
      return '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));
    }

    function startLevel(n) {
      const config = levels[n];
      if (!config) return;
      if (resultTimer) {
        clearTimeout(resultTimer);
        resultTimer = null;
      }
      game.startLevel(config);
      renderer.setLevelBounds(game.bounds);
      $('level-label').textContent = '第 ' + n + ' 关';
      showScreen('game');
      $('overlay-result').hidden = true;
      $('overlay-confirm').hidden = true;
      refreshHUD();
      resizeBoard();
    }

    // ------------------------------------------------------------ HUD

    function refreshHUD() {
      for (const name of Object.keys(ITEM_META)) {
        const btn = document.querySelector('.item-btn[data-item="' + name + '"]');
        if (!btn) continue;
        const charges = game.items[name] || 0;
        const avail = game.itemAvailability(name);
        btn.querySelector('.badge').textContent = charges;
        const usable = avail.usable && charges > 0;
        btn.disabled = !usable;
        btn.classList.toggle('zero', charges <= 0);
        btn.title = ITEM_META[name].name + '（剩余 ' + charges + '）';
      }
      $('btn-mute').textContent = audio.isMuted() ? '🔇' : '🔊';
    }

    // ------------------------------------------------------------ 结算

    function showResult(win) {
      const st = game.state;
      const overlay = $('overlay-result');
      $('result-title').textContent = win ? '第 ' + st.levelId + ' 关通关！' : '卡槽满了…';
      const starsEl = $('result-stars');
      if (win) {
        starsEl.hidden = false;
        starsEl.innerHTML = [1, 2, 3]
          .map((i) => '<span class="star' + (i <= st.starsEarned ? ' on' : '') + '">★</span>')
          .join('');
        $('result-desc').textContent =
          '道具使用 ' + st.itemsUsed + ' 次 · 获得 ' + st.starsEarned + ' 星';
      } else {
        starsEl.hidden = true;
        $('result-desc').textContent = '7 格卡槽塞满且无法消除，再试一次吧！';
      }
      const primary = $('btn-result-primary');
      if (win) {
        if (st.levelId < MAX_LEVEL) {
          primary.hidden = false;
          primary.textContent = '下一关';
          primary.disabled = false;
          primary.onclick = () => startLevel(st.levelId + 1);
        } else {
          primary.hidden = false;
          primary.textContent = '已通关全部关卡！';
          primary.disabled = true;
        }
      } else {
        primary.hidden = false;
        primary.textContent = '重试';
        primary.disabled = false;
        primary.onclick = () => startLevel(st.levelId);
      }
      overlay.hidden = false;
    }

    // ------------------------------------------------------------ 画布输入

    function bindCanvas() {
      const canvas = renderer.canvas;
      canvas.addEventListener(
        'pointerdown',
        (e) => {
          e.preventDefault();
          audio.unlock();
          if (game.status !== 'playing') return;
          const rect = canvas.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          const hit = renderer.hitTest(x, y, game);
          if (!hit) return;
          if (hit.kind === 'pile') game.tapPileTile(hit.tile.id);
          else game.tapTempTile(hit.tile.id);
          refreshHUD();
        },
        { passive: false }
      );
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    function resizeBoard() {
      const wrap = $('board-wrap');
      const rect = wrap.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        renderer.resize(rect.width, rect.height, root.devicePixelRatio || 1);
      }
    }

    // ------------------------------------------------------------ 事件与绑定

    function bindButtons() {
      $('btn-start').addEventListener('click', () => {
        audio.unlock();
        startLevel(save.unlocked);
      });
      $('btn-exit').addEventListener('click', () => {
        if (game.status === 'playing') $('overlay-confirm').hidden = false;
        else showMenu();
      });
      $('btn-confirm-yes').addEventListener('click', () => {
        $('overlay-confirm').hidden = true;
        game.quitToMenu();
        showMenu();
      });
      $('btn-confirm-no').addEventListener('click', () => {
        $('overlay-confirm').hidden = true;
      });
      $('btn-mute').addEventListener('click', () => {
        audio.setMuted(!audio.isMuted());
        save = storage.setMuted(save, audio.isMuted());
        refreshHUD();
      });
      $('btn-result-menu').addEventListener('click', () => {
        $('overlay-result').hidden = true;
        game.quitToMenu();
        showMenu();
      });
      for (const name of Object.keys(ITEM_META)) {
        const btn = document.querySelector('.item-btn[data-item="' + name + '"]');
        btn.addEventListener('click', () => {
          audio.unlock();
          game.useItem(name);
          refreshHUD();
        });
      }
    }

    function handleGameEvent(evt) {
      if (evt.type === 'won' || evt.type === 'lost') {
        refreshHUD();
        // 稍作延迟再弹结算，让收尾动画播完（UED：避免打断结算感）
        if (resultTimer) clearTimeout(resultTimer);
        resultTimer = setTimeout(() => {
          resultTimer = null;
          showResult(evt.type === 'won');
        }, 550);
      } else if (
        evt.type === 'moved' ||
        evt.type === 'itemUsed' ||
        evt.type === 'undone' ||
        evt.type === 'shuffled' ||
        evt.type === 'outMoved' ||
        evt.type === 'rejected'
      ) {
        refreshHUD();
      }
    }

    function init() {
      bindButtons();
      bindCanvas();
      audio.setMuted(save.muted);
      window.addEventListener('resize', resizeBoard);
      if (root.ResizeObserver) {
        new ResizeObserver(resizeBoard).observe($('board-wrap'));
      }
      showMenu();
      return { showMenu, startLevel, refreshHUD, resizeBoard };
    }

    return { init, showMenu, startLevel, refreshHUD, resizeBoard, handleGameEvent };
  }

  DDX.UI = { create: createUI, ITEM_META };
})(typeof self !== 'undefined' ? self : this);