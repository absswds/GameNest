// public/js/renderers/tictactoe.js
(function() {
  window.gameRenderers = window.gameRenderers || new Map();
  var LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  // Slightly crooked strokes, as if drawn with a pen
  var MARK_X = '<svg class="ttt-mark" viewBox="0 0 40 40" aria-hidden="true"><path pathLength="1" d="M9.5 10C15 14.5 23.5 23 31 30.5"/><path pathLength="1" d="M30.5 8.5C25 14.5 15.5 24 9 31.5"/></svg>';
  var MARK_O = '<svg class="ttt-mark" viewBox="0 0 40 40" aria-hidden="true"><path pathLength="1" d="M23 8.2C14.5 6.6 8.4 12.4 8 20C7.6 27.4 13 32.6 20 32.4C27.6 32.2 32.4 26.4 32 19.4C31.6 12.4 26 7.8 18.4 9.2"/></svg>';
  var GRID = '<svg class="ttt-lines" viewBox="0 0 300 300" aria-hidden="true">' +
    '<path pathLength="1" d="M101 4C98 70 103 160 99 297"/><path pathLength="1" d="M200 2C203 95 197 190 201 298"/>' +
    '<path pathLength="1" d="M3 99C90 103 190 96 297 101"/><path pathLength="1" d="M2 201C80 197 205 204 298 199"/></svg>';
  var DRAW_MOVES = 40;
  var REMOVE_MS = 300;
  var CSS =
    '.ttt-wrap{display:flex;flex-direction:column;align-items:center;gap:6px;max-width:100%;}' +
    '.ttt-info{font-size:12px;font-weight:700;color:var(--ge-ink-soft,#5d5850);background:var(--ge-paper,#fffdf8);border:1px solid var(--ge-line,rgba(28,27,25,.12));border-radius:999px;padding:2px 10px;line-height:1.4;font-variant-numeric:tabular-nums;}' +
    ':root[data-theme="dark"] .ttt-info{background:var(--surface,#1b1e24);color:var(--text-muted,#9da2ac);border-color:var(--border,rgba(255,255,255,.1));}' +
    '.ttt-info[hidden]{display:none;}' +
    '.ttt-cell.ttt-vanish .ttt-mark{opacity:.42;transition:opacity var(--dur,200ms) var(--ease,ease);}' +
    '.ttt-cell.ttt-vanish-pulse .ttt-mark{animation:tttVanishPulse 1.5s ease-in-out infinite;}' +
    '.ttt-ghost{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;animation:tttRemove var(--dur-slow,320ms) var(--ease,ease) forwards;}' +
    '.ttt-ghost.p1 .ttt-mark{stroke:#2c5aa0;}' +
    '.ttt-ghost.p2 .ttt-mark{stroke:#d24b3b;}' +
    '@keyframes tttVanishPulse{0%,100%{opacity:.58;}50%{opacity:.28;}}' +
    '@keyframes tttRemove{from{opacity:.55;transform:scale(1);}to{opacity:0;transform:scale(.62);}}' +
    '@media (orientation:landscape) and (max-height:540px){.ttt-wrap.ttt-has-info .ttt-grid{width:min(calc(100vh - 112px),55vw);width:min(calc(100dvh - 112px),55vw);}}' +
    '@media (prefers-reduced-motion:reduce){.ttt-cell.ttt-vanish-pulse .ttt-mark,.ttt-ghost{animation:none;}.ttt-cell.ttt-vanish .ttt-mark{transition:none;}}';

  var boardEl = null;
  var wrapEl = null;
  var infoEl = null;
  var prevBoard = null;
  var ghostTimers = {};

  function isThreeMode(state) {
    return !!(state && state._options && (state._options.tttThree === true || state._options.tttThree === 'true'));
  }

  function clearGhostTimer(idx) {
    if (ghostTimers[idx]) {
      clearTimeout(ghostTimers[idx]);
      delete ghostTimers[idx];
    }
  }

  function clearAllGhostTimers() {
    for (var k in ghostTimers) {
      if (Object.prototype.hasOwnProperty.call(ghostTimers, k)) {
        clearTimeout(ghostTimers[k]);
        delete ghostTimers[k];
      }
    }
  }

  // Highlighter stroke through the winning three, a bit longer than the row itself
  function strike(a, b) {
    if (!boardEl || boardEl.querySelector('.ttt-strike')) return;
    var x1 = (a % 3) * 100 + 50, y1 = Math.floor(a / 3) * 100 + 50, x2 = (b % 3) * 100 + 50, y2 = Math.floor(b / 3) * 100 + 50;
    var ex = (x2 - x1) * 0.19, ey = (y2 - y1) * 0.19;
    boardEl.insertAdjacentHTML('beforeend', '<svg class="ttt-strike" viewBox="0 0 300 300" aria-hidden="true"><path pathLength="1" d="M' +
      (x1 - ex) + ' ' + (y1 - ey) + 'Q' + ((x1 + x2) / 2 + 5) + ' ' + ((y1 + y2) / 2 - 5) + ' ' + (x2 + ex) + ' ' + (y2 + ey) + '"/></svg>');
  }

  window.gameRenderers.set('tictactoe', {
    init: function(container) {
      if (window.injectStylesOnce) window.injectStylesOnce('ttt-three-css', CSS);
      clearAllGhostTimers();
      container.innerHTML = '<div class="ttt-wrap" id="tttWrap"><div class="ttt-info" id="tttInfo" hidden></div><div class="ttt-grid" id="tttBoard">' + GRID + '</div></div>';
      prevBoard = null;
      wrapEl = document.getElementById('tttWrap');
      infoEl = document.getElementById('tttInfo');
      boardEl = document.getElementById('tttBoard');
      for (var i = 0; i < 9; i++) {
        var cell = document.createElement('button');
        cell.className = 'ttt-cell';
        cell.dataset.cell = i;
        cell.addEventListener('click', function() {
          window.makeGameMove({ cell: parseInt(this.dataset.cell) });
        });
        boardEl.appendChild(cell);
      }
    },
    render: function(state, container, playerIndex, winner) {
      var cells = document.querySelectorAll('.ttt-cell');
      if (cells.length === 0) return;
      var three = isThreeMode(state);
      var active = winner === null || winner === undefined;
      var myTurn = active && state.currentPlayer === playerIndex;
      var reduced = window.reducedMotion ? window.reducedMotion() : false;

      if (infoEl) {
        if (three) {
          var mv = Number.isInteger(state.moves) ? state.moves : 0;
          var tpl = (typeof _t === 'function' && _t('ttt_three_badge') !== 'ttt_three_badge')
            ? _t('ttt_three_badge')
            : '%s/' + DRAW_MOVES;
          infoEl.textContent = tpl.replace('%s', String(mv));
          infoEl.hidden = false;
          if (wrapEl) wrapEl.classList.add('ttt-has-info');
        } else {
          infoEl.hidden = true;
          if (wrapEl) wrapEl.classList.remove('ttt-has-info');
        }
      }

      var vanishCells = {};
      var pulseCell = -1;
      if (three && active && Array.isArray(state.marks)) {
        for (var p = 0; p < 2; p++) {
          var q = state.marks[p];
          if (Array.isArray(q) && q.length >= 3) {
            var oldest = q[0];
            if (state.board[oldest] === p) {
              vanishCells[oldest] = true;
              if (p === playerIndex && myTurn) pulseCell = oldest;
            }
          }
        }
      }

      for (var i = 0; i < cells.length; i++) {
        var c = cells[i];
        var idx = parseInt(c.dataset.cell);
        var v = state.board[idx];
        var was = prevBoard ? prevBoard[idx] : v;
        if (v !== was || c.dataset.v !== String(v)) {
          clearGhostTimer(idx);
          if (v === null && prevBoard && was !== null && !reduced) {
            // Animate removal of the evicted mark without blocking taps on the newly empty cell
            c.innerHTML = '<span class="ttt-ghost ' + (was === 0 ? 'p1' : 'p2') + '" aria-hidden="true">' + (was === 0 ? MARK_X : MARK_O) + '</span>';
            c.classList.remove('ttt-new');
            (function(cellEl, cellIdx) {
              ghostTimers[cellIdx] = setTimeout(function() {
                delete ghostTimers[cellIdx];
                if (cellEl.dataset.v === 'null') cellEl.innerHTML = '';
              }, REMOVE_MS);
            })(c, idx);
          } else {
            c.innerHTML = v === 0 ? MARK_X : v === 1 ? MARK_O : '';
            // Draw-in animation only for a freshly placed mark
            if (v !== null && prevBoard && was === null) c.classList.add('ttt-new');
            else c.classList.remove('ttt-new');
          }
          c.dataset.v = String(v);
        }
        var cls = 'ttt-cell' + (v === 0 ? ' p1' : v === 1 ? ' p2' : '') + (v !== null ? ' taken' : '') +
          (c.classList.contains('ttt-new') ? ' ttt-new' : '') +
          (vanishCells[idx] ? ' ttt-vanish' : '') +
          (pulseCell === idx ? ' ttt-vanish-pulse' : '') +
          (v === null && myTurn ? ' open' : '');
        c.className = cls;
        c.disabled = v !== null;
      }
      prevBoard = state.board.slice();
      if (winner !== null && winner >= 0) {
        for (var li = 0; li < LINES.length; li++) {
          var a = LINES[li][0], b = LINES[li][1], cc = LINES[li][2];
          if (state.board[a] === winner && state.board[a] === state.board[b] && state.board[b] === state.board[cc]) {
            [a, b, cc].forEach(function(k) {
              var el = document.querySelector('[data-cell="' + k + '"]');
              if (el) el.classList.add('win-cell');
            });
            strike(a, cc);
          }
        }
      }
    }
  });
})();
