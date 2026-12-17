// Connect Four renderer — a standing board with punched holes, discs fall behind its front
(function() {
  window.gameRenderers = window.gameRenderers || new Map();
  var ROWS = 6, COLS = 7;
  var LANE = 0.98;   // room above the board for the disc you are about to drop, in cells
  var FRAME = 0.16;  // board frame around the holes, in cells
  var FEET = 0.2;

  var canvas, ctx, W, H, cs, ox, oy; // ox/oy = top-left corner of the hole grid
  var hoverCol = -1;
  var drop = null;      // { row, col, side, start, fall, total }
  var rafId = null;
  var prevBoard = null;
  var lastKey = '';     // last move already shown ("row,col"), so a move is never animated twice
  var mine = null;      // own disc drawn before the server has confirmed it
  var winCells = null;

  function cellX(c) { return ox + (c + 0.5) * cs; }
  function cellY(r) { return oy + (r + 0.5) * cs; }
  function laneY() { return oy - (FRAME + LANE / 2) * cs; }
  function myIndex() { return parseInt(sessionStorage.getItem('playerIndex')); }

  function landingRow(board, col) {
    for (var r = ROWS - 1; r >= 0; r--) if (board[r][col] === null) return r;
    return -1;
  }

  // ---- Drawing ----

  function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }

  // Yellow discs carry a star, red ones a ring, so the sides differ by more than colour.
  function drawDisc(x, y, side, alpha) {
    var r = cs * 0.45;
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    var g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
    g.addColorStop(0, side === 0 ? '#ffe478' : '#ff8072');
    g.addColorStop(1, side === 0 ? '#f0ae1c' : '#cf3030');
    ctx.fillStyle = g;
    circle(x, y, r); ctx.fill();
    ctx.strokeStyle = side === 0 ? '#c98a0c' : '#9c1f22';
    ctx.lineWidth = Math.max(1.5, cs * 0.035);
    circle(x, y, r * 0.74); ctx.stroke();
    ctx.fillStyle = side === 0 ? 'rgba(176, 116, 4, 0.62)' : 'rgba(128, 18, 22, 0.5)';
    if (side === 0) {
      ctx.beginPath();
      for (var i = 0; i < 10; i++) {
        var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.18 : r * 0.42;
        if (i) ctx.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
        else ctx.moveTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
      }
      ctx.closePath(); ctx.fill();
    } else {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = r * 0.17;
      circle(x, y, r * 0.32); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function roundRect(x, y, w, h, r) {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawFront(bx, by, bw, bh) {
    // One path with the holes cut out
    var g = ctx.createLinearGradient(0, by, 0, by + bh);
    g.addColorStop(0, '#3f83dc');
    g.addColorStop(1, '#1f57ab');
    ctx.fillStyle = g;
    ctx.beginPath();
    roundRect(bx, by, bw, bh, cs * 0.3);
    var r, c, hr = cs * 0.4;
    for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
      ctx.moveTo(cellX(c) + hr, cellY(r));
      ctx.arc(cellX(c), cellY(r), hr, 0, Math.PI * 2);
    }
    ctx.fill('evenodd');
    // Rims: dark where the edge turns away from the light, bright where it catches it
    ctx.lineWidth = Math.max(1.5, cs * 0.05);
    for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
      ctx.strokeStyle = 'rgba(8, 32, 78, 0.55)';
      ctx.beginPath(); ctx.arc(cellX(c), cellY(r), hr, Math.PI * 0.95, Math.PI * 1.85); ctx.stroke();
      ctx.strokeStyle = 'rgba(176, 212, 255, 0.55)';
      ctx.beginPath(); ctx.arc(cellX(c), cellY(r), hr, -Math.PI * 0.05, Math.PI * 0.85); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); roundRect(bx + 1, by + 1, bw - 2, bh - 2, cs * 0.28); ctx.stroke();
  }

  function drawFrame(now) {
    var state = window._c4State;
    if (!state || !state.board) return;
    var board = state.board;
    ctx.clearRect(0, 0, W, H);

    var bx = ox - FRAME * cs, by = oy - FRAME * cs;
    var bw = (COLS + 2 * FRAME) * cs, bh = (ROWS + 2 * FRAME) * cs;
    var pi = myIndex();
    var myTurn = state.winner == null && state.currentPlayer === pi && !mine;
    var target = myTurn && hoverCol >= 0 ? landingRow(board, hoverCol) : -1;
    var r, c;

    // Feet and the dark space behind the holes
    ctx.fillStyle = '#17417f';
    ctx.beginPath(); roundRect(bx + cs * 0.25, by + bh - cs * 0.3, cs * 1.1, cs * 0.3 + FEET * cs, cs * 0.12); ctx.fill();
    ctx.beginPath(); roundRect(bx + bw - cs * 1.35, by + bh - cs * 0.3, cs * 1.1, cs * 0.3 + FEET * cs, cs * 0.12); ctx.fill();
    ctx.fillStyle = '#102f5e';
    ctx.beginPath(); roundRect(bx + 2, by + 2, bw - 4, bh - 4, cs * 0.28); ctx.fill();
    if (target >= 0) {
      ctx.fillStyle = 'rgba(150, 195, 255, 0.28)';
      ctx.fillRect(cellX(hoverCol) - cs / 2, oy, cs, (target + 1) * cs);
    }

    // Discs sit behind the front
    for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
      if (board[r][c] === null || (drop && drop.row === r && drop.col === c)) continue;
      drawDisc(cellX(c), cellY(r), board[r][c], winCells && !isWinCell(r, c) ? 0.5 : 1);
    }
    if (mine && !drop && board[mine.row][mine.col] === null) drawDisc(cellX(mine.col), cellY(mine.row), mine.side);
    if (target >= 0) {
      drawDisc(cellX(hoverCol), cellY(target), pi, 0.32);
      drawDisc(cellX(hoverCol), laneY(), pi);
    }
    if (drop) drawDisc(cellX(drop.col), dropY(now), drop.side);

    drawFront(bx, by, bw, bh);

    // Last disc gets a pale ring, the winning ones a thick ring
    var lm = state.lastMove;
    if (lm && !winCells && !drop) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = Math.max(2, cs * 0.055);
      circle(cellX(lm.col), cellY(lm.row), cs * 0.4); ctx.stroke();
    }
    if (winCells && !drop) {
      ctx.strokeStyle = '#fff6d8';
      ctx.lineWidth = Math.max(3, cs * 0.09);
      winCells.forEach(function(w) { circle(cellX(w.col), cellY(w.row), cs * 0.4); ctx.stroke(); });
    }
  }

  // ---- Drop animation: constant acceleration, then two small bounces ----

  var BOUNCES = [0.1, 0.022]; // rebound height as a share of the fall

  function startDrop(row, col, side) {
    stopAnim();
    lastKey = row + ',' + col;
    if (window.Motion && window.Motion.reduced()) return;
    var fall = 135 * Math.sqrt(row + 1 + LANE / 2);
    var total = fall;
    BOUNCES.forEach(function(b) { total += 2 * fall * Math.sqrt(b); });
    drop = { row: row, col: col, side: side, start: performance.now(), fall: fall, total: total };
    rafId = requestAnimationFrame(tick);
  }

  function dropY(now) {
    var from = laneY(), to = cellY(drop.row);
    var t = Math.max(0, (now || performance.now()) - drop.start);
    if (t <= drop.fall) return from + (to - from) * Math.pow(t / drop.fall, 2);
    t -= drop.fall;
    for (var i = 0; i < BOUNCES.length; i++) {
      var half = drop.fall * Math.sqrt(BOUNCES[i]);
      if (t <= 2 * half) return to - (to - from) * BOUNCES[i] * (1 - Math.pow(t / half - 1, 2));
      t -= 2 * half;
    }
    return to;
  }

  function tick(now) {
    rafId = null;
    if (!drop) return;
    if (now - drop.start >= drop.total) drop = null;
    drawFrame(now);
    if (drop) rafId = requestAnimationFrame(tick);
  }

  function stopAnim() {
    drop = null;
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  }

  // ---- Winning line (can be longer than four) ----

  function findWinCells(board, side) {
    var dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    var found = {};
    for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
      for (var d = 0; d < dirs.length; d++) {
        var line = [];
        for (var i = 0; i < 4; i++) {
          var nr = r + dirs[d][0] * i, nc = c + dirs[d][1] * i;
          if (nr >= ROWS || nc < 0 || nc >= COLS || board[nr][nc] !== side) break;
          line.push({ row: nr, col: nc });
        }
        if (line.length === 4) line.forEach(function(w) { found[w.row + ',' + w.col] = w; });
      }
    }
    var cells = Object.keys(found).map(function(k) { return found[k]; });
    return cells.length ? cells : null;
  }

  function isWinCell(r, c) {
    return winCells.some(function(w) { return w.row === r && w.col === c; });
  }

  // ---- Renderer registration ----

  window.gameRenderers.set('connect4', {
    init: function(container) {
      canvas = document.createElement('canvas');
      canvas.id = 'c4Canvas';
      canvas.style.cssText = 'display:block;margin:0 auto;touch-action:manipulation;';
      if (canvas.setAttribute) {
        var _c4Info = window.gameCatalog && window.gameCatalog.byId ? window.gameCatalog.byId('connect4') : null;
        var _c4Lang = window.__ACTIVE_LANG === 'en' ? 'en' : 'zh';
        var _c4Cat = window.__LANG && window.__LANG[_c4Lang] && window.__LANG[_c4Lang].catalog && window.__LANG[_c4Lang].catalog.connect4;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', (_c4Info && _c4Info.name) || (_c4Cat && _c4Cat.name) || (_c4Lang === 'en' ? 'Connect Four' : '四子棋'));
      }
      container.appendChild(canvas);
      ctx = canvas.getContext('2d');

      stopAnim();
      hoverCol = -1;
      prevBoard = null;
      lastKey = '';
      mine = null;
      winCells = null;

      var resize = function() {
        // Measure the stage column (narrower than the window in the wide three-column layout)
        var fit = window.boardFit ? window.boardFit(container) : null;
        var avW = fit ? fit.w : window.innerWidth - (window.innerWidth > 600 ? 80 : 32);
        var avH = fit ? fit.h : window.innerHeight - 206;
        var unitsW = COLS + 2 * FRAME, unitsH = LANE + ROWS + 2 * FRAME + FEET;
        cs = Math.max(30, Math.min((avW - 4) / unitsW, (avH - 6) / unitsH, 88));
        W = Math.floor(cs * unitsW + 4);
        H = Math.ceil(cs * unitsH + 4);
        ox = (W - COLS * cs) / 2;
        oy = (LANE + FRAME) * cs;
        var dpr = window.devicePixelRatio || 1;
        canvas.width = W * dpr;
        canvas.height = H * dpr;
        canvas.style.width = W + 'px';
        canvas.style.height = H + 'px';
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.scale(dpr, dpr);
        // Setting canvas.width wipes it; redraw now instead of waiting for the next move.
        drawFrame();
      };
      resize();
      if (window._c4Resize) window.removeEventListener('resize', window._c4Resize);
      window._c4Resize = resize;
      window.addEventListener('resize', resize);

      function colFromClientX(clientX, rect) {
        var r = rect || canvas.getBoundingClientRect();
        var col = Math.floor(((clientX - r.left) * (W / r.width) - ox) / cs);
        return (col >= 0 && col < COLS) ? col : -1;
      }

      function setHover(col) {
        if (hoverCol === col) return;
        hoverCol = col;
        if (!drop) drawFrame();
      }

      function dropColumn(col) {
        var state = window._c4State;
        var pi = myIndex();
        if (!state || state.winner != null || state.currentPlayer !== pi || mine) return false;
        if (col < 0 || (state.legalMoves || []).indexOf(col) === -1) return false;
        var row = landingRow(state.board, col);
        if (row === -1) return false;
        mine = { row: row, col: col, side: pi };
        startDrop(row, col, pi);
        drawFrame();
        window.makeGameMove({ col: col });
        return true;
      }

      canvas.addEventListener('click', function(e) { dropColumn(colFromClientX(e.clientX)); });
      canvas.addEventListener('mousemove', function(e) { setHover(colFromClientX(e.clientX)); });
      canvas.addEventListener('mouseleave', function() { setHover(-1); });

      // Touch: slide to aim, lift to drop, slide off the board to cancel
      canvas.addEventListener('touchstart', function(e) {
        e.preventDefault();
        if (e.touches && e.touches[0]) setHover(colFromClientX(e.touches[0].clientX));
      }, { passive: false });
      canvas.addEventListener('touchmove', function(e) {
        e.preventDefault();
        var touch = e.touches && e.touches[0];
        if (!touch) return;
        var rect = canvas.getBoundingClientRect();
        var inside = touch.clientY >= rect.top && touch.clientY <= rect.bottom;
        setHover(inside ? colFromClientX(touch.clientX, rect) : -1);
      }, { passive: false });
      canvas.addEventListener('touchcancel', function() { setHover(-1); });
      canvas.addEventListener('touchend', function(e) {
        e.preventDefault();
        var col = hoverCol;
        hoverCol = -1;
        if (!dropColumn(col) && !drop) drawFrame();
      }, { passive: false });
    },

    render: function(state, container, playerIndex, winner) {
      window._c4State = state;
      if (!canvas || !state || !state.board) return;
      mine = null;

      // A disc we have not shown yet (the opponent's) falls in; the first render after joining does not animate
      var lm = state.lastMove;
      var key = lm ? lm.row + ',' + lm.col : '';
      if (key && key !== lastKey && prevBoard && prevBoard[lm.row][lm.col] === null) startDrop(lm.row, lm.col, state.board[lm.row][lm.col]);
      lastKey = key;
      prevBoard = state.board.map(function(row) { return row.slice(); });

      winCells = state.winner != null && state.winner >= 0 ? findWinCells(state.board, state.winner) : null;
      drawFrame();
    }
  });
})();
