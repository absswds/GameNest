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
  var boardEl = null;

  // Highlighter stroke through the winning three, a bit longer than the row itself
  function strike(a, b) {
    if (!boardEl || boardEl.querySelector('.ttt-strike')) return;
    var x1 = (a % 3) * 100 + 50, y1 = Math.floor(a / 3) * 100 + 50, x2 = (b % 3) * 100 + 50, y2 = Math.floor(b / 3) * 100 + 50;
    var ex = (x2 - x1) * 0.19, ey = (y2 - y1) * 0.19;
    boardEl.insertAdjacentHTML('beforeend', '<svg class="ttt-strike" viewBox="0 0 300 300" aria-hidden="true"><path pathLength="1" d="M' +
      (x1 - ex) + ' ' + (y1 - ey) + 'Q' + ((x1 + x2) / 2 + 5) + ' ' + ((y1 + y2) / 2 - 5) + ' ' + (x2 + ex) + ' ' + (y2 + ey) + '"/></svg>');
  }

  var prevBoard = null;

  window.gameRenderers.set('tictactoe', {
    init: function(container) {
      container.innerHTML = '<div class="ttt-grid" id="tttBoard">' + GRID + '</div>';
      prevBoard = null;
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
      var myTurn = (winner === null || winner === undefined || winner < 0) && state.currentPlayer === playerIndex;
      for (var i = 0; i < cells.length; i++) {
        var c = cells[i];
        var idx = parseInt(c.dataset.cell);
        var v = state.board[idx];
        var was = prevBoard ? prevBoard[idx] : v;
        if (v !== was || c.dataset.v !== String(v)) {
          c.innerHTML = v === 0 ? MARK_X : v === 1 ? MARK_O : '';
          c.dataset.v = String(v);
          // Draw-in animation only for a freshly placed mark
          if (v !== null && prevBoard && was === null) c.classList.add('ttt-new');
          else c.classList.remove('ttt-new');
        }
        c.className = 'ttt-cell' + (v === 0 ? ' p1' : v === 1 ? ' p2' : '') + (v !== null ? ' taken' : '') +
          (c.classList.contains('ttt-new') ? ' ttt-new' : '') + (v === null && myTurn ? ' open' : '');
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
