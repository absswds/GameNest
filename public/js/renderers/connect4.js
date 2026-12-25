// Connect Four renderer — a standing board with punched holes, discs fall behind its front
(function() {
  window.gameRenderers = window.gameRenderers || new Map();
  var ROWS = 6, COLS = 7, MAX_MOVES = 200;
  var LANE = 0.98;   // room above the board for the disc you are about to drop, in cells
  var FRAME = 0.16;  // board frame around the holes, in cells
  var FEET = 0.2;

  var rootContainer, rootEl, barEl, btnDrop, btnPop, btnBomb, metaEl, canvas, ctx, W, H, cs, ox, oy;
  var hoverCol = -1;
  var hoverRow = -1;
  var mode = 'drop';    // 'drop' | 'pop' | 'bomb'
  var anims = [];       // [{ row, col, side, fromRow, start, fall, total, bounces }] (fromRow=-1 means laneY)
  var popOut = null;    // { col, side, start, total }
  var blast = null;     // { row, col, start, total }
  var rafId = null;
  var prevBoard = null;
  var lastKey = '';     // snapshot key "len:type,row,col" so a move is never animated twice
  var mine = null;      // pending move sent before the server confirms it
  var winCells = null;
  var barVisible = false;

  function tr(key, fallback) {
    if (window._t) {
      var s = window._t(key);
      if (s && s !== key) return s;
    }
    return fallback;
  }

  function tf(key, val, fallback) {
    if (window._tf) {
      var s = window._tf(key, val);
      if (s && s !== key) return s;
    }
    return String(fallback).replace('%s', val);
  }

  function reduced() {
    return !!(window.Motion && window.Motion.reduced && window.Motion.reduced());
  }

  function cellX(c) { return ox + (c + 0.5) * cs; }
  function cellY(r) { return oy + (r + 0.5) * cs; }
  function laneY() { return oy - (FRAME + LANE / 2) * cs; }
  function myIndex() { return parseInt(sessionStorage.getItem('playerIndex')); }

  function landingRow(board, col) {
    for (var r = ROWS - 1; r >= 0; r--) if (board[r][col] === null) return r;
    return -1;
  }

  function hasAnim() {
    return anims.length > 0 || !!popOut || !!blast;
  }

  function isAnimatingCell(r, c) {
    for (var i = 0; i < anims.length; i++) {
      if (anims[i].row === r && anims[i].col === c) return true;
    }
    return false;
  }

  function moveKeyOf(state) {
    var lm = state && state.lastMove;
    var len = state && Array.isArray(state.moveHistory) ? state.moveHistory.length : 0;
    if (!lm) return len + ':';
    return len + ':' + (lm.type || 'drop') + ',' + lm.row + ',' + lm.col;
  }

  function canPopCol(state, pi, col) {
    if (!state || !state.popEnabled || col < 0 || col >= COLS) return false;
    return state.board[ROWS - 1][col] === pi;
  }

  function canBombCell(state, pi, row, col) {
    if (!state || !state.bombEnabled || row < 0 || row >= ROWS || col < 0 || col >= COLS) return false;
    var bu = Array.isArray(state.bombUsed) ? state.bombUsed : [false, false];
    if (bu[pi]) return false;
    return state.board[row][col] === 1 - pi;
  }

  function installStyles() {
    if (!window.injectStylesOnce) return;
    window.injectStylesOnce('c4-variant-styles',
      '.c4-root{display:flex;flex-direction:column;align-items:center;gap:8px;width:100%;max-width:100%;box-sizing:border-box;}' +
      '.c4-bar{display:flex;flex-direction:column;align-items:center;gap:6px;width:100%;max-width:440px;padding:0 4px;box-sizing:border-box;}' +
      '.c4-bar[hidden]{display:none;}' +
      '.c4-modes{display:flex;align-items:stretch;justify-content:center;gap:6px;width:100%;}' +
      '.c4-mode{flex:1 1 0;min-width:0;min-height:44px;padding:6px 8px;border:1.5px solid var(--border,#ddd);border-radius:14px;' +
        'background:var(--surface,#fff);color:var(--text,#1a1a1a);font:inherit;font-size:14px;font-weight:700;line-height:1.15;' +
        'display:inline-flex;align-items:center;justify-content:center;gap:4px;flex-wrap:wrap;white-space:nowrap;cursor:pointer;' +
        '-webkit-tap-highlight-color:transparent;box-shadow:var(--ge-shadow-rest,var(--shadow-sm,0 1px 4px rgba(0,0,0,.05)));' +
        'transition:transform var(--dur-fast,150ms) ease,border-color var(--dur-fast,150ms) ease,background-color var(--dur-fast,150ms) ease,color var(--dur-fast,150ms) ease;}' +
      '.c4-mode:focus-visible{outline:2px solid var(--accent,#c8a45c);outline-offset:2px;}' +
      '.c4-mode:active:not(:disabled){transform:scale(.96);}' +
      '.c4-mode:disabled{opacity:.42;cursor:default;box-shadow:none;}' +
      '.c4-mode.is-active{border-color:var(--accent,#c8a45c);background:var(--accent,#c8a45c);color:#fff;}' +
      '.c4-mode.is-pop.is-active{border-color:#d4941c;background:#d4941c;color:#fff;}' +
      '.c4-mode.is-bomb.is-active{border-color:var(--danger,#d4695a);background:var(--danger,#d4695a);color:#fff;}' +
      '.c4-mode-tag{font-size:11px;font-weight:600;padding:1px 6px;border-radius:999px;background:rgba(0,0,0,.08);font-variant-numeric:tabular-nums;}' +
      '.c4-mode.is-active .c4-mode-tag{background:rgba(255,255,255,.24);color:#fff;}' +
      '.c4-meta{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:6px 10px;font-size:12px;line-height:1.3;' +
        'color:var(--text-muted,#666);text-align:center;min-height:16px;font-variant-numeric:tabular-nums;}' +
      '.c4-meta:empty{display:none;}' +
      '.c4-meta-chip{padding:2px 8px;border-radius:999px;background:var(--bg,#f3f3f1);border:1px solid var(--border,#ddd);color:var(--text-muted,#666);}' +
      '.c4-meta-chip.is-hint{color:var(--text,#1a1a1a);font-weight:600;background:var(--accent-dim,#faf6ef);border-color:var(--accent,#c8a45c);}' +
      '.c4-root.c4-sideways{flex-direction:row;align-items:center;justify-content:center;gap:10px;}' +
      '.c4-root.c4-sideways .c4-bar{width:116px;max-width:116px;flex:0 0 116px;padding:0;gap:6px;}' +
      '.c4-root.c4-sideways .c4-modes{flex-direction:column;}' +
      '.c4-root.c4-sideways .c4-mode{width:100%;flex:0 0 auto;min-height:42px;padding:6px 8px;font-size:13px;flex-wrap:wrap;}' +
      '.c4-root.c4-sideways .c4-meta{flex-direction:column;gap:4px;font-size:11px;}' +
      ':root[data-theme="dark"] .c4-mode{background:var(--surface,#1b1e24);border-color:var(--border,rgba(255,255,255,.12));color:var(--text,#f1f1f3);}' +
      ':root[data-theme="dark"] .c4-mode-tag{background:rgba(255,255,255,.12);color:var(--text,#f1f1f3);}' +
      ':root[data-theme="dark"] .c4-mode.is-active{color:#fff;border-color:var(--accent,#c8a45c);background:var(--accent,#c8a45c);}' +
      ':root[data-theme="dark"] .c4-mode.is-pop.is-active{border-color:#c98a0c;background:#c98a0c;color:#fff;}' +
      ':root[data-theme="dark"] .c4-mode.is-bomb.is-active{border-color:var(--danger,#d4695a);background:var(--danger,#d4695a);color:#fff;}' +
      ':root[data-theme="dark"] .c4-meta-chip{background:var(--surface,#1b1e24);border-color:var(--border,rgba(255,255,255,.12));color:var(--text-muted,#9da2ac);}' +
      ':root[data-theme="dark"] .c4-meta-chip.is-hint{background:var(--accent-dim,#2e2819);color:var(--text,#f1f1f3);border-color:var(--accent,#c8a45c);}' +
      '@media (max-width: 420px){.c4-mode{font-size:13px;padding:6px 6px;}.c4-mode-tag{font-size:10.5px;padding:1px 5px;}}' +
      '@media (hover: hover){.c4-mode:not(:disabled):not(.is-active):hover{border-color:var(--accent,#c8a45c);}}' +
      '@media (prefers-reduced-motion: reduce){.c4-mode{transition:none;}.c4-mode:active:not(:disabled){transform:none;}}'
    );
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

  function drawDownArrow(x, y, size, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - size * 0.42, y - size * 0.22);
    ctx.lineTo(x + size * 0.42, y - size * 0.22);
    ctx.lineTo(x, y + size * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawCrosshair(x, y, r, color, lineW) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineW;
    circle(x, y, r * 0.82); ctx.stroke();
    var inner = r * 0.34, outer = r * 1.02;
    ctx.beginPath();
    ctx.moveTo(x - outer, y); ctx.lineTo(x - inner, y);
    ctx.moveTo(x + inner, y); ctx.lineTo(x + outer, y);
    ctx.moveTo(x, y - outer); ctx.lineTo(x, y - inner);
    ctx.moveTo(x, y + inner); ctx.lineTo(x, y + outer);
    ctx.stroke();
    ctx.restore();
  }

  function animY(a, now) {
    var from = a.fromRow < 0 ? laneY() : cellY(a.fromRow);
    var to = cellY(a.row);
    var t = Math.max(0, (now || performance.now()) - a.start);
    if (t <= a.fall) {
      var p = Math.min(1, t / a.fall);
      return from + (to - from) * p * p;
    }
    t -= a.fall;
    for (var i = 0; i < a.bounces.length; i++) {
      var half = a.fall * Math.sqrt(a.bounces[i]);
      if (t <= 2 * half) return to - (to - from) * a.bounces[i] * (1 - Math.pow(t / half - 1, 2));
      t -= 2 * half;
    }
    return to;
  }

  function drawFrame(now) {
    var state = window._c4State;
    if (!state || !state.board) return;
    var board = state.board;
    var tNow = now || performance.now();
    ctx.clearRect(0, 0, W, H);

    var bx = ox - FRAME * cs, by = oy - FRAME * cs;
    var bw = (COLS + 2 * FRAME) * cs, bh = (ROWS + 2 * FRAME) * cs;
    var pi = myIndex();
    var myTurn = state.winner == null && state.currentPlayer === pi && !mine;
    var target = myTurn && mode === 'drop' && hoverCol >= 0 ? landingRow(board, hoverCol) : -1;
    var popTarget = myTurn && mode === 'pop' && canPopCol(state, pi, hoverCol) ? hoverCol : -1;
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
    if (popTarget >= 0) {
      ctx.fillStyle = 'rgba(255, 224, 118, 0.24)';
      ctx.fillRect(cellX(popTarget) - cs / 2, oy, cs, ROWS * cs);
    }

    // Popped disc falling out from below the board
    if (popOut) {
      var pt = Math.max(0, Math.min(1, (tNow - popOut.start) / popOut.total));
      drawDisc(cellX(popOut.col), cellY(ROWS - 1) + cs * 1.08 * pt * pt, popOut.side, 1 - pt * 0.9);
    }

    // Discs sit behind the front
    for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
      if (board[r][c] === null || isAnimatingCell(r, c)) continue;
      var alpha = 1;
      if (winCells && !isWinCell(r, c)) alpha = 0.5;
      else if (myTurn && mode === 'bomb' && board[r][c] === pi) alpha = 0.65;
      drawDisc(cellX(c), cellY(r), board[r][c], alpha);
    }
    if (mine && mine.type === 'drop' && !hasAnim() && board[mine.row][mine.col] === null) {
      drawDisc(cellX(mine.col), cellY(mine.row), mine.side);
    }
    if (target >= 0) {
      drawDisc(cellX(hoverCol), cellY(target), pi, 0.32);
      drawDisc(cellX(hoverCol), laneY(), pi);
    }
    for (var ai = 0; ai < anims.length; ai++) {
      drawDisc(cellX(anims[ai].col), animY(anims[ai], tNow), anims[ai].side);
    }

    drawFront(bx, by, bw, bh);

    // Pop mode highlights: every own disc on the bottom row
    if (myTurn && mode === 'pop' && !hasAnim()) {
      for (c = 0; c < COLS; c++) {
        if (!canPopCol(state, pi, c)) continue;
        var isHot = c === popTarget;
        ctx.save();
        ctx.strokeStyle = isHot ? '#ffffff' : '#ffe066';
        ctx.lineWidth = Math.max(2.5, cs * (isHot ? 0.085 : 0.06));
        circle(cellX(c), cellY(ROWS - 1), cs * 0.41); ctx.stroke();
        drawDownArrow(cellX(c), by + bh + cs * 0.14, cs * 0.46, isHot ? '#fff3a1' : '#f4b41a');
        ctx.restore();
      }
    }

    // Bomb mode highlights: every opponent disc on the board
    if (myTurn && mode === 'bomb' && !hasAnim()) {
      for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
        if (!canBombCell(state, pi, r, c)) continue;
        var isHover = r === hoverRow && c === hoverCol;
        ctx.save();
        ctx.strokeStyle = isHover ? '#fff2d6' : 'rgba(255, 118, 92, 0.92)';
        ctx.lineWidth = Math.max(2, cs * (isHover ? 0.08 : 0.055));
        circle(cellX(c), cellY(r), cs * 0.4); ctx.stroke();
        if (isHover) {
          drawCrosshair(cellX(c), cellY(r), cs * 0.42, '#fff2d6', Math.max(2, cs * 0.05));
        }
        ctx.restore();
      }
    }

    // Bomb explosion ring animation
    if (blast) {
      var bt = Math.max(0, Math.min(1, (tNow - blast.start) / blast.total));
      var bx0 = cellX(blast.col), by0 = cellY(blast.row);
      ctx.save();
      ctx.globalAlpha = 1 - bt;
      ctx.strokeStyle = bt < 0.4 ? '#ffe082' : '#ff6b57';
      ctx.lineWidth = Math.max(2, cs * 0.12 * (1 - bt));
      circle(bx0, by0, cs * (0.28 + 0.65 * bt));
      ctx.stroke();
      ctx.restore();
    }

    // Last move marker
    var lm = state.lastMove;
    if (lm && !winCells && !hasAnim()) {
      if (lm.type === 'pop') {
        drawDownArrow(cellX(lm.col), by + bh + cs * 0.12, cs * 0.36, 'rgba(255, 255, 255, 0.9)');
      } else if (lm.type === 'bomb') {
        drawCrosshair(cellX(lm.col), cellY(lm.row), cs * 0.34, 'rgba(255, 214, 170, 0.85)', Math.max(1.5, cs * 0.04));
      } else if (board[lm.row] && board[lm.row][lm.col] !== null) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = Math.max(2, cs * 0.055);
        circle(cellX(lm.col), cellY(lm.row), cs * 0.4); ctx.stroke();
      }
    }
    if (winCells && !hasAnim()) {
      ctx.strokeStyle = '#fff6d8';
      ctx.lineWidth = Math.max(3, cs * 0.09);
      winCells.forEach(function(w) { circle(cellX(w.col), cellY(w.row), cs * 0.4); ctx.stroke(); });
    }
  }

  // ---- Animations: drop, pop shift, bomb shift ----

  var DROP_BOUNCES = [0.1, 0.022];
  var SHIFT_BOUNCES = [0.06];

  function ensureRaf() {
    if (!rafId && hasAnim()) rafId = requestAnimationFrame(tick);
  }

  function startDrop(row, col, side, key) {
    stopAnim();
    if (key) lastKey = key;
    if (reduced()) return;
    var fall = 135 * Math.sqrt(row + 1 + LANE / 2);
    var total = fall;
    DROP_BOUNCES.forEach(function(b) { total += 2 * fall * Math.sqrt(b); });
    anims.push({ row: row, col: col, side: side, fromRow: -1, start: performance.now(), fall: fall, total: total, bounces: DROP_BOUNCES });
    ensureRaf();
  }

  function startShiftAnim(board, oldBoard, col, fromRow, kind, actorSide) {
    stopAnim();
    if (reduced()) return;
    var now = performance.now();
    var stepIdx = 0;
    for (var r = fromRow; r >= 0; r--) {
      if (board[r][col] === null) break;
      var fall = 135 + stepIdx * 16;
      var total = fall;
      SHIFT_BOUNCES.forEach(function(b) { total += 2 * fall * Math.sqrt(b); });
      anims.push({
        row: r,
        col: col,
        side: board[r][col],
        fromRow: Math.max(0, r - 1),
        start: now,
        fall: fall,
        total: total,
        bounces: SHIFT_BOUNCES,
      });
      stepIdx++;
    }
    if (kind === 'pop') {
      var poppedSide = (oldBoard && oldBoard[ROWS - 1] && oldBoard[ROWS - 1][col] != null) ? oldBoard[ROWS - 1][col] : actorSide;
      if (poppedSide != null) popOut = { col: col, side: poppedSide, start: now, total: 220 };
    } else if (kind === 'bomb') {
      blast = { row: fromRow, col: col, start: now, total: 290 };
    }
    ensureRaf();
  }

  function tick(now) {
    rafId = null;
    if (!hasAnim()) {
      drawFrame(now);
      return;
    }
    anims = anims.filter(function(a) { return now - a.start < a.total; });
    if (popOut && now - popOut.start >= popOut.total) popOut = null;
    if (blast && now - blast.start >= blast.total) blast = null;
    drawFrame(now);
    if (hasAnim()) rafId = requestAnimationFrame(tick);
  }

  function stopAnim() {
    anims = [];
    popOut = null;
    blast = null;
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

  // ---- Mode bar ----

  function ensureModeBar(container) {
    if (barEl) return;
    var host = container || rootContainer || (canvas && canvas.parentNode);
    rootEl = document.createElement('div');
    rootEl.className = 'c4-root';

    barEl = document.createElement('div');
    barEl.className = 'c4-bar';
    barEl.hidden = true;
    var modesWrap = document.createElement('div');
    modesWrap.className = 'c4-modes';
    btnDrop = makeModeBtn('drop', 'is-drop');
    btnPop = makeModeBtn('pop', 'is-pop');
    btnBomb = makeModeBtn('bomb', 'is-bomb');
    var bLbl = document.createElement('span');
    var bTag = document.createElement('span');
    bTag.className = 'c4-mode-tag';
    btnBomb.appendChild(bLbl);
    btnBomb.appendChild(bTag);
    btnBomb._lbl = bLbl;
    btnBomb._tag = bTag;
    modesWrap.appendChild(btnDrop);
    modesWrap.appendChild(btnPop);
    modesWrap.appendChild(btnBomb);
    metaEl = document.createElement('div');
    metaEl.className = 'c4-meta';
    barEl.appendChild(modesWrap);
    barEl.appendChild(metaEl);

    if (canvas && canvas.parentNode && canvas.parentNode.insertBefore) {
      canvas.parentNode.insertBefore(rootEl, canvas);
    } else if (host && host.appendChild) {
      host.appendChild(rootEl);
    }
    rootEl.appendChild(barEl);
    if (canvas) rootEl.appendChild(canvas);
  }

  function syncModeBar(state, pi, container) {
    var popOn = !!state.popEnabled;
    var bombOn = !!state.bombEnabled;
    var show = popOn || bombOn;
    var prevVis = barVisible;
    barVisible = show;
    if (!show) {
      mode = 'drop';
      if (barEl) barEl.hidden = true;
      if (prevVis && window._c4Resize) window._c4Resize();
      return;
    }
    ensureModeBar(container);
    if (!barEl || !btnDrop || !btnPop || !btnBomb || !metaEl) return;
    barEl.hidden = false;

    var myTurn = state.winner == null && state.currentPlayer === pi && !mine;
    var dropList = Array.isArray(state.legalMoves) ? state.legalMoves : [];
    var popList = Array.isArray(state.popMoves) ? state.popMoves : [];
    var bombList = Array.isArray(state.bombMoves) ? state.bombMoves : [];
    var bu = Array.isArray(state.bombUsed) ? state.bombUsed : [false, false];
    var myBombLeft = bu[pi] ? 0 : 1;
    var oppBombLeft = bu[1 - pi] ? 0 : 1;

    // Auto-switch away from unavailable modes on my turn
    if (mode === 'pop' && (!popOn || (myTurn && popList.length === 0))) {
      mode = dropList.length > 0 ? 'drop' : (bombOn && bombList.length > 0 ? 'bomb' : 'drop');
    } else if (mode === 'bomb' && (!bombOn || (myTurn && (bombList.length === 0 || !myBombLeft)))) {
      mode = dropList.length > 0 ? 'drop' : (popOn && popList.length > 0 ? 'pop' : 'drop');
    } else if (mode === 'drop' && myTurn && dropList.length === 0) {
      if (popOn && popList.length > 0) mode = 'pop';
      else if (bombOn && myBombLeft && bombList.length > 0) mode = 'bomb';
    }

    btnDrop.hidden = false;
    btnPop.hidden = !popOn;
    btnBomb.hidden = !bombOn;

    btnDrop.textContent = tr('c4_mode_drop', '落子');
    btnPop.textContent = tr('c4_mode_pop', '弹出');
    var bombLabel = tr('c4_mode_bomb', '炸弹');
    var bombTag = tf('c4_bomb_left', myBombLeft, '余%s');
    if (btnBomb._lbl && btnBomb._lbl.textContent !== bombLabel) btnBomb._lbl.textContent = bombLabel;
    if (btnBomb._tag && btnBomb._tag.textContent !== bombTag) btnBomb._tag.textContent = bombTag;

    btnDrop.disabled = !myTurn || dropList.length === 0;
    btnPop.disabled = !myTurn || !popOn || popList.length === 0;
    btnBomb.disabled = !myTurn || !bombOn || !myBombLeft || bombList.length === 0;

    btnDrop.classList.toggle('is-active', mode === 'drop');
    btnPop.classList.toggle('is-active', mode === 'pop');
    btnBomb.classList.toggle('is-active', mode === 'bomb');
    btnDrop.setAttribute('aria-pressed', mode === 'drop' ? 'true' : 'false');
    btnPop.setAttribute('aria-pressed', mode === 'pop' ? 'true' : 'false');
    btnBomb.setAttribute('aria-pressed', mode === 'bomb' ? 'true' : 'false');

    // Compact hints / opponent bomb status / move counter
    var chips = [];
    if (myTurn && mode === 'pop') chips.push('<span class="c4-meta-chip is-hint">' + window.escapeHtml(tr('c4_hint_pop', '点最底下一行自己的棋子弹出')) + '</span>');
    else if (myTurn && mode === 'bomb') chips.push('<span class="c4-meta-chip is-hint">' + window.escapeHtml(tr('c4_hint_bomb', '点任意一颗对方棋子炸掉')) + '</span>');
    if (bombOn) {
      chips.push('<span class="c4-meta-chip">' + window.escapeHtml(oppBombLeft ? tr('c4_opp_bomb_left', '对方有炸弹') : tr('c4_opp_bomb_used', '对方已用炸弹')) + '</span>');
    }
    var mCount = Array.isArray(state.moveHistory) ? state.moveHistory.length : 0;
    if (mCount >= 160 && state.winner == null) {
      var left = Math.max(0, MAX_MOVES - mCount);
      chips.push('<span class="c4-meta-chip">' + window.escapeHtml(tf('c4_moves_left', left, '距平局还剩 %s 步')) + '</span>');
    }
    var metaHtml = chips.join('');
    if (metaEl._lastHtml !== metaHtml) {
      metaEl._lastHtml = metaHtml;
      metaEl.innerHTML = metaHtml;
    }

    if (prevVis !== show && window._c4Resize) window._c4Resize();
  }

  function makeModeBtn(kind, cls) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'c4-mode ' + cls;
    if (b.setAttribute) b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', function() {
      var state = window._c4State;
      if (!state || b.disabled) return;
      if (mode !== kind) {
        mode = kind;
        hoverCol = -1;
        hoverRow = -1;
        syncModeBar(state, myIndex());
        drawFrame();
      }
    });
    return b;
  }

  // ---- Renderer registration ----

  window.gameRenderers.set('connect4', {
    hintSpots: function(move) {
      if (move && move.type === 'pop') {
        return { canvas: canvas, width: W, at: [{ x: ox + (move.col + 0.5) * cs, y: oy + (ROWS - 0.5) * cs, w: cs, h: cs }] };
      }
      if (move && move.type === 'bomb') {
        return { canvas: canvas, width: W, at: [{ x: ox + (move.col + 0.5) * cs, y: oy + (move.row + 0.5) * cs, w: cs, h: cs }] };
      }
      var row = ROWS - 1;
      while (row > 0 && prevBoard && prevBoard[row][move.col] !== null) row--;
      return { canvas: canvas, width: W, at: [{ x: ox + (move.col + 0.5) * cs, y: oy + (row + 0.5) * cs, w: cs, h: cs }] };
    },
    init: function(container) {
      installStyles();
      rootContainer = container;
      rootEl = null;
      barEl = null;
      btnDrop = null;
      btnPop = null;
      btnBomb = null;
      metaEl = null;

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
      hoverRow = -1;
      mode = 'drop';
      barVisible = false;
      prevBoard = null;
      lastKey = '';
      mine = null;
      winCells = null;

      var resize = function() {
        var sideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
        if (rootEl && rootEl.classList) rootEl.classList.toggle('c4-sideways', sideways && barVisible);
        // Measure the stage column (narrower than the window in the wide three-column layout)
        var fit = window.boardFit ? window.boardFit(container) : null;
        var avW = fit ? fit.w : window.innerWidth - (window.innerWidth > 600 ? 80 : 32);
        var avH = fit ? fit.h : window.innerHeight - 206;
        if (barVisible) {
          if (sideways) avW = Math.max(120, avW - ((barEl && barEl.offsetWidth) || 116) - 12);
          else avH = Math.max(160, avH - ((barEl && barEl.offsetHeight) || 72) - 32); // 32: the bar plus the room around it
        }
        var unitsW = COLS + 2 * FRAME, unitsH = LANE + ROWS + 2 * FRAME + FEET;
        cs = Math.max(barVisible ? 28 : 30, Math.min((avW - 4) / unitsW, (avH - 6) / unitsH, 88));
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
        // Setting canvas.width wipes it; redraw now while keeping any running animation alive.
        drawFrame();
      };
      resize();
      if (window._c4Resize) window.removeEventListener('resize', window._c4Resize);
      window._c4Resize = resize;
      window.addEventListener('resize', resize);

      function cellFromClient(clientX, clientY, rect) {
        var r = rect || canvas.getBoundingClientRect();
        var col = Math.floor(((clientX - r.left) * (W / r.width) - ox) / cs);
        var row = Math.floor(((clientY - r.top) * (H / r.height) - oy) / cs);
        return {
          col: (col >= 0 && col < COLS) ? col : -1,
          row: (row >= 0 && row < ROWS) ? row : -1,
        };
      }

      function setHover(row, col) {
        if (hoverCol === col && hoverRow === row) return;
        hoverCol = col;
        hoverRow = row;
        if (!hasAnim()) drawFrame();
      }

      function submitMove(row, col) {
        var state = window._c4State;
        var pi = myIndex();
        if (!state || state.winner != null || state.currentPlayer !== pi || mine) return false;

        if (mode === 'pop') {
          if (!canPopCol(state, pi, col)) return false;
          mine = { type: 'pop', col: col, side: pi };
          mode = 'drop';
          syncModeBar(state, pi);
          drawFrame();
          window.makeGameMove({ type: 'pop', col: col });
          return true;
        }

        if (mode === 'bomb') {
          if (!canBombCell(state, pi, row, col)) return false;
          mine = { type: 'bomb', row: row, col: col, side: pi };
          mode = 'drop';
          syncModeBar(state, pi);
          drawFrame();
          window.makeGameMove({ type: 'bomb', row: row, col: col });
          return true;
        }

        if (col < 0 || (state.legalMoves || []).indexOf(col) === -1) return false;
        var targetRow = landingRow(state.board, col);
        if (targetRow === -1) return false;
        var nextLen = Array.isArray(state.moveHistory) ? state.moveHistory.length + 1 : 1;
        mine = { type: 'drop', row: targetRow, col: col, side: pi };
        startDrop(targetRow, col, pi, nextLen + ':drop,' + targetRow + ',' + col);
        drawFrame();
        window.makeGameMove({ col: col });
        return true;
      }

      canvas.addEventListener('click', function(e) {
        var p = cellFromClient(e.clientX, e.clientY);
        submitMove(p.row, p.col);
      });
      canvas.addEventListener('mousemove', function(e) {
        var p = cellFromClient(e.clientX, e.clientY);
        setHover(p.row, p.col);
      });
      canvas.addEventListener('mouseleave', function() { setHover(-1, -1); });

      // Touch: slide to aim, lift to play, slide off the board to cancel
      canvas.addEventListener('touchstart', function(e) {
        e.preventDefault();
        if (e.touches && e.touches[0]) {
          var p = cellFromClient(e.touches[0].clientX, e.touches[0].clientY);
          setHover(p.row, p.col);
        }
      }, { passive: false });
      canvas.addEventListener('touchmove', function(e) {
        e.preventDefault();
        var touch = e.touches && e.touches[0];
        if (!touch) return;
        var rect = canvas.getBoundingClientRect();
        var inside = touch.clientY >= rect.top && touch.clientY <= rect.bottom && touch.clientX >= rect.left && touch.clientX <= rect.right;
        if (!inside) { setHover(-1, -1); return; }
        var p = cellFromClient(touch.clientX, touch.clientY, rect);
        setHover(p.row, p.col);
      }, { passive: false });
      canvas.addEventListener('touchcancel', function() { setHover(-1, -1); });
      canvas.addEventListener('touchend', function(e) {
        e.preventDefault();
        var col = hoverCol, row = hoverRow;
        hoverCol = -1;
        hoverRow = -1;
        if (!submitMove(row, col) && !hasAnim()) drawFrame();
      }, { passive: false });
    },

    render: function(state, container, playerIndex, winner) {
      window._c4State = state;
      if (!canvas || !state || !state.board) return;
      mine = null;

      var lm = state.lastMove;
      var key = moveKeyOf(state);
      if (key && key !== lastKey && prevBoard && lm) {
        if (lm.type === 'pop') {
          startShiftAnim(state.board, prevBoard, lm.col, ROWS - 1, 'pop', lm.player);
        } else if (lm.type === 'bomb') {
          startShiftAnim(state.board, prevBoard, lm.col, lm.row, 'bomb', lm.player);
        } else if (prevBoard[lm.row] && prevBoard[lm.row][lm.col] === null) {
          startDrop(lm.row, lm.col, state.board[lm.row][lm.col], key);
        }
      }
      lastKey = key;
      prevBoard = state.board.map(function(row) { return row.slice(); });

      winCells = state.winner != null && state.winner >= 0 ? findWinCells(state.board, state.winner) : null;
      syncModeBar(state, playerIndex, container);
      drawFrame();
    }
  });
})();
