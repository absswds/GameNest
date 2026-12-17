// public/js/renderers/gomoku.js
(function() {
  window.gameRenderers = window.gameRenderers || new Map();
  var SIZE = 15;
  var canvas, ctx, cellSize, padding, boardW;
  var _listenerAttached = false;
  var _lastState = null;  // remember last board so resize() can redraw
  var _prevBoard = null;
  var _prevMoveLen = null;
  var _lastMove = null;   // {row, col} derived by diffing boards (state has no lastMove)
  var _anim = null;       // {row, col, start, dur}
  var _lastMovePulse = null; // {row, col, start, dur}
  var _rafId = null;
  var _hover = null;      // {row, col} desktop placement preview
  var _myTurn = false;
  var _myColor = 0;
  var _prevTurn = null;
  var _tapHintDismissed = false;

  var PLACE_DUR = 220;
  var PULSE_DUR = 180;

  function nowMs() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
  }

  function isReduced() {
    return !!(window.Motion && window.Motion.reduced && window.Motion.reduced());
  }

  function stopAnim() {
    _anim = null;
    _lastMovePulse = null;
    if (_rafId) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(_rafId);
      _rafId = null;
    }
  }

  function ensureTick() {
    if (_rafId || isReduced() || !canvas || canvas.isConnected === false) return;
    if ((_anim || _lastMovePulse) && typeof requestAnimationFrame === 'function') {
      _rafId = requestAnimationFrame(tick);
    }
  }

  function boardsEqual(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var r = 0; r < SIZE; r++) {
      if (!b[r]) return false;
      for (var c = 0; c < SIZE; c++) {
        if (a[r][c] !== b[r][c]) return false;
      }
    }
    return true;
  }

  function isCoarsePointer() {
    return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }

  function isForbiddenCell(state, row, col) {
    if (!state || !_myTurn || _myColor !== 0 || !Array.isArray(state.forbidden)) return false;
    for (var i = 0; i < state.forbidden.length; i++) {
      if (state.forbidden[i][0] === row && state.forbidden[i][1] === col) return true;
    }
    return false;
  }

  window.gameRenderers.set('gomoku', {
    init: function(container) {
      var _gkInfo = window.gameCatalog && window.gameCatalog.byId ? window.gameCatalog.byId('gomoku') : null;
      var _gkLang = window.__ACTIVE_LANG === 'en' ? 'en' : 'zh';
      var _gkCat = window.__LANG && window.__LANG[_gkLang] && window.__LANG[_gkLang].catalog && window.__LANG[_gkLang].catalog.gomoku;
      var _gkLabel = String((_gkInfo && _gkInfo.name) || (_gkCat && _gkCat.name) || (_gkLang === 'en' ? 'Gomoku' : '五子棋')).replace(/"/g, '&quot;');
      container.innerHTML = '<div class="gomoku-wrap" id="gomokuWrap"><div id="gomokuRenjuBadge" style="display:none;text-align:center;font-size:12px;font-weight:700;color:#c0392b;margin-bottom:6px;"></div><canvas id="gomokuCanvas" role="img" aria-label="' + _gkLabel + '"></canvas></div>';
      canvas = document.getElementById('gomokuCanvas');
      stopAnim();
      _lastState = null; _prevBoard = null; _prevMoveLen = null; _lastMove = null; _hover = null; _prevTurn = null; _tapHintDismissed = false;
      resize();
      canvas.addEventListener('click', function(e) {
        var cell = cellAt(e);
        if (!cell) {
          if (_hover) { _hover = null; if (_lastState) draw(_lastState); }
          return;
        }
        // Touch screens: cells are ~23px, too small for a one-tap commit. First tap previews
        // the stone, tapping the same intersection again places it.
        if (isCoarsePointer() && _myTurn) {
          var isTaken = _lastState && _lastState.board[cell.row][cell.col] !== null;
          var isForb = _lastState && isForbiddenCell(_lastState, cell.row, cell.col);
          if (isTaken || isForb) {
            _hover = null;
            if (window.showToast) window.showToast(_t(isTaken ? 'toast_cell_taken' : 'gk_forbidden_move'));
            if (_lastState) draw(_lastState);
            return;
          }
          var same = _hover && _hover.row === cell.row && _hover.col === cell.col;
          if (!same) {
            _hover = cell;
            if (_lastState) draw(_lastState);
            return;
          }
          _hover = null;
          _tapHintDismissed = true;
          if (_lastState) draw(_lastState);
        }
        window.makeGameMove({ row: cell.row, col: cell.col });
      });
      canvas.addEventListener('mousemove', function(e) {
        // A tap fires a compatibility mousemove before click; it must not arm the preview.
        if (isCoarsePointer()) return;
        var cell = _myTurn ? cellAt(e) : null;
        if (cell && _lastState && (_lastState.board[cell.row][cell.col] !== null || isForbiddenCell(_lastState, cell.row, cell.col))) cell = null;
        var changed = (cell && (!_hover || _hover.row !== cell.row || _hover.col !== cell.col)) || (!cell && _hover);
        _hover = cell;
        if (changed && _lastState) draw(_lastState);
      });
      canvas.addEventListener('mouseleave', function() {
        if (isCoarsePointer()) return;
        if (_hover) { _hover = null; if (_lastState) draw(_lastState); }
      });
      if (!_listenerAttached) {
        window.addEventListener('resize', function() { resize(); });
        window.addEventListener('orientationchange', function() { setTimeout(resize, 100); });
        document.addEventListener('click', function(e) {
          if (!isCoarsePointer()) return;
          if (!_hover || !canvas || !canvas.isConnected) return;
          if (e.target === canvas) return;
          _hover = null;
          if (_lastState) draw(_lastState);
        });
        _listenerAttached = true;
      }
    },
    render: function(state, container, playerIndex, winner) {
      if (!canvas || !state || !state.board) return;
      var mh = state.moveHistory || [];
      var ts = nowMs();
      var reduced = isReduced();
      var isFirst = _prevMoveLen === null || !_prevBoard;
      var isUndoOrReset = !isFirst && (mh.length < _prevMoveLen || (mh.length === 0 && _prevMoveLen > 0));
      var isJump = !isFirst && (mh.length - _prevMoveLen > 1);
      var isSingleMove = !isFirst && mh.length === _prevMoveLen + 1;
      var boardChanged = false;

      if (isFirst || isUndoOrReset || isJump) {
        stopAnim();
        var lm = mh.length > 0 ? mh[mh.length - 1] : null;
        if (lm && Number.isInteger(lm.row) && Number.isInteger(lm.col)) {
          _lastMove = { row: lm.row, col: lm.col };
        } else {
          _lastMove = null;
        }
      } else if (isSingleMove) {
        var placed = null;
        var lastEntry = mh[mh.length - 1];
        if (lastEntry && Number.isInteger(lastEntry.row) && Number.isInteger(lastEntry.col) &&
            _prevBoard[lastEntry.row] && _prevBoard[lastEntry.row][lastEntry.col] === null &&
            state.board[lastEntry.row] && state.board[lastEntry.row][lastEntry.col] !== null) {
          placed = { row: lastEntry.row, col: lastEntry.col };
        } else {
          for (var r = 0; r < SIZE && !placed; r++) {
            for (var c = 0; c < SIZE; c++) {
              if (_prevBoard[r][c] === null && state.board[r][c] !== null) {
                placed = { row: r, col: c };
                break;
              }
            }
          }
        }
        if (placed) {
          boardChanged = true;
          _lastMove = placed;
          stopAnim();
          if (!reduced) {
            _anim = { row: placed.row, col: placed.col, start: ts, dur: PLACE_DUR };
            _lastMovePulse = { row: placed.row, col: placed.col, start: ts + PLACE_DUR, dur: PULSE_DUR };
          }
        }
      } else if (!boardsEqual(_prevBoard, state.board)) {
        stopAnim();
        _lastMove = null;
      }

      if (reduced) stopAnim();

      _prevMoveLen = mh.length;
      _prevBoard = state.board.map(function(row) { return row.slice(); });
      var turnChanged = _prevTurn !== null && _prevTurn !== state.currentPlayer;
      _prevTurn = state.currentPlayer;
      _myTurn = state.winner === null && state.currentPlayer === playerIndex;
      _myColor = playerIndex;
      if (!_myTurn || boardChanged || turnChanged ||
          (_hover && (state.board[_hover.row][_hover.col] !== null || isForbiddenCell(state, _hover.row, _hover.col)))) {
        _hover = null;
      }
      var rBadge = document.getElementById('gomokuRenjuBadge');
      if (rBadge) {
        var renjuOn = !!(state._options && (state._options.renju === true || state._options.renju === 'true'));
        rBadge.style.display = renjuOn ? '' : 'none';
        if (renjuOn) rBadge.textContent = typeof _t === 'function' ? _t('gk_renju_badge') : '禁手已开';
      }
      _lastState = state;
      draw(state, ts);
      if (!reduced) ensureTick();
    }
  });

  function cellAt(e) {
    var rect = canvas.getBoundingClientRect();
    var scale = rect.width > 0 ? (boardW / rect.width) : 1;
    var x = (e.clientX - rect.left) * scale;
    var y = (e.clientY - rect.top) * scale;
    var col = Math.round((x - padding) / cellSize);
    var row = Math.round((y - padding) / cellSize);
    if (row < 0 || row >= SIZE || col < 0 || col >= SIZE) return null;
    if (Math.abs(x - padding - col * cellSize) > cellSize * 0.45 || Math.abs(y - padding - row * cellSize) > cellSize * 0.45) return null;
    return { row: row, col: col };
  }

  function tick(now) {
    _rafId = null;
    if (!canvas || canvas.isConnected === false) {
      stopAnim();
      return;
    }
    var ts = typeof now === 'number' ? now : nowMs();
    if (isReduced()) {
      stopAnim();
      if (_lastState) draw(_lastState, ts);
      return;
    }
    if (_anim && ts - _anim.start >= _anim.dur) _anim = null;
    if (_lastMovePulse && ts - _lastMovePulse.start >= _lastMovePulse.dur) _lastMovePulse = null;
    if (_lastState) draw(_lastState, ts);
    ensureTick();
  }

  function resize() {
    if (!canvas) return;
    var wrap = document.getElementById('gomokuWrap');
    if (!wrap) return;
    // Square board: fit both the stage width and the height left below it
    var fit = window.boardFit(wrap.parentElement);
    var size = Math.floor(Math.min(fit.w, fit.h, 900));
    if (!size || size <= 0) return;  // wrap not laid out yet — skip
    wrap.style.width = size + 'px';
    canvas.width = size * (window.devicePixelRatio || 1);
    canvas.height = size * (window.devicePixelRatio || 1);
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    ctx = canvas.getContext('2d');
    ctx.scale(window.devicePixelRatio || 1, window.devicePixelRatio || 1);
    boardW = size;
    padding = boardW / (SIZE + 1);
    cellSize = (boardW - padding * 2) / (SIZE - 1);
    // Setting canvas.width/height clears the canvas — redraw the last board (a running animation carries on)
    if (_lastState) draw(_lastState, nowMs());
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawWood(w) {
    ctx.clearRect(0, 0, w, w);
    var g = ctx.createLinearGradient(0, 0, w, w);
    g.addColorStop(0, '#e4c48f');
    g.addColorStop(0.5, '#d8b27a');
    g.addColorStop(1, '#cfa56b');
    roundRect(0, 0, w, w, 14);
    ctx.fillStyle = g;
    ctx.fill();
    // subtle grain: deterministic soft wavy lines
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(120, 78, 30, 0.07)';
    ctx.lineWidth = 1;
    for (var i = 0; i < 26; i++) {
      var y0 = (i + 0.5) * w / 26;
      ctx.beginPath();
      ctx.moveTo(0, y0);
      for (var x = 0; x <= w; x += w / 12) {
        ctx.lineTo(x, y0 + Math.sin(x / w * 6 + i * 1.7) * 3);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function stone(cx, cy, radius, isBlack, alpha) {
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.arc(cx + radius * 0.08, cy + radius * 0.14, radius, 0, Math.PI * 2); ctx.fill();
    var grad = ctx.createRadialGradient(cx - radius * 0.35, cy - radius * 0.35, radius * 0.08, cx, cy, radius);
    if (isBlack) { grad.addColorStop(0, '#5a5a5a'); grad.addColorStop(0.55, '#1e1e1e'); grad.addColorStop(1, '#0a0a0a'); }
    else { grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.7, '#ecebe6'); grad.addColorStop(1, '#c9c6bd'); }
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  function findWinLine(board, who) {
    var dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        if (board[r][c] !== who) continue;
        for (var d = 0; d < 4; d++) {
          var cells = [[r, c]];
          for (var k = 1; k < 5; k++) {
            var rr = r + dirs[d][0] * k, cc = c + dirs[d][1] * k;
            if (rr < 0 || rr >= SIZE || cc < 0 || cc >= SIZE || board[rr][cc] !== who) break;
            cells.push([rr, cc]);
          }
          if (cells.length === 5) return cells;
        }
      }
    }
    return null;
  }

  function draw(state, now) {
    if (!ctx || !canvas) return;
    var ts = typeof now === 'number' ? now : nowMs();
    var w = boardW;
    drawWood(w);

    var end = padding + (SIZE - 1) * cellSize;
    ctx.strokeStyle = 'rgba(40, 26, 12, 0.72)';
    ctx.lineWidth = 0.9;
    for (var i = 0; i < SIZE; i++) {
      var pos = padding + i * cellSize;
      ctx.beginPath(); ctx.moveTo(padding, pos); ctx.lineTo(end, pos); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pos, padding); ctx.lineTo(pos, end); ctx.stroke();
    }
    ctx.lineWidth = 1.8;
    ctx.strokeRect(padding, padding, end - padding, end - padding);

    var stars = [[3,3],[3,11],[7,7],[11,3],[11,11]];
    ctx.fillStyle = 'rgba(40, 26, 12, 0.85)';
    for (var si = 0; si < stars.length; si++) {
      ctx.beginPath();
      ctx.arc(padding + stars[si][1] * cellSize, padding + stars[si][0] * cellSize, Math.max(2.5, cellSize * 0.1), 0, Math.PI * 2);
      ctx.fill();
    }

    var baseR = cellSize * 0.45;
    for (var row = 0; row < SIZE; row++) {
      for (var col = 0; col < SIZE; col++) {
        if (state.board[row][col] === null) continue;
        var cx = padding + col * cellSize;
        var cy = padding + row * cellSize;
        var radius = baseR;
        if (_anim && _anim.row === row && _anim.col === col && ts - _anim.start < _anim.dur) {
          var t = Math.max(0, Math.min((ts - _anim.start) / _anim.dur, 1));
          radius = baseR * (0.6 + 0.4 * (1 - Math.pow(1 - t, 3)));
        }
        stone(cx, cy, radius, state.board[row][col] === 0);
      }
    }

    if (_lastMovePulse) {
      var lpElapsed = ts - _lastMovePulse.start;
      if (lpElapsed >= 0 && lpElapsed < _lastMovePulse.dur) {
        var lpP = lpElapsed / _lastMovePulse.dur;
        var lpE = 1 - Math.pow(1 - lpP, 2);
        ctx.save();
        ctx.strokeStyle = 'rgba(218, 165, 65, ' + (0.82 * (1 - lpP)).toFixed(3) + ')';
        ctx.lineWidth = Math.max(2, cellSize * 0.08) * (1 - 0.35 * lpP);
        ctx.beginPath();
        ctx.arc(padding + _lastMovePulse.col * cellSize, padding + _lastMovePulse.row * cellSize, cellSize * (0.44 + 0.28 * lpE), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    var hasGhost = !!(_hover && _myTurn && state.board[_hover.row][_hover.col] === null && !isForbiddenCell(state, _hover.row, _hover.col));
    if (hasGhost) {
      var gx = padding + _hover.col * cellSize;
      var gy = padding + _hover.row * cellSize;
      stone(gx, gy, baseR, _myColor === 0, 0.4);
      ctx.save();
      ctx.strokeStyle = '#c8a45c';
      ctx.lineWidth = Math.max(1.5, cellSize * 0.08);
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.arc(gx, gy, baseR + 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (window.setStageHint) window.setStageHint(isCoarsePointer() && hasGhost && !_tapHintDismissed ? _t('board_tap_again') : '');

    if (_myTurn && _myColor === 0 && Array.isArray(state.forbidden) && state.forbidden.length > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(214, 48, 49, 0.58)';
      ctx.lineWidth = Math.max(1.5, cellSize * 0.08);
      ctx.lineCap = 'round';
      var half = cellSize * 0.2;
      for (var fi = 0; fi < state.forbidden.length; fi++) {
        var fp = state.forbidden[fi];
        var fr = fp[0], fc = fp[1];
        if (!state.board[fr] || state.board[fr][fc] !== null) continue;
        var fx = padding + fc * cellSize;
        var fy = padding + fr * cellSize;
        ctx.beginPath();
        ctx.moveTo(fx - half, fy - half);
        ctx.lineTo(fx + half, fy + half);
        ctx.moveTo(fx + half, fy - half);
        ctx.lineTo(fx - half, fy + half);
        ctx.stroke();
      }
      ctx.restore();
    }

    var line = state.winner !== null && state.winner !== undefined && state.winner >= 0 ? findWinLine(state.board, state.winner) : null;
    if (line) {
      ctx.strokeStyle = '#c0392b';
      ctx.lineWidth = Math.max(3, cellSize * 0.14);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(padding + line[0][1] * cellSize, padding + line[0][0] * cellSize);
      ctx.lineTo(padding + line[4][1] * cellSize, padding + line[4][0] * cellSize);
      ctx.stroke();
    } else if (_lastMove && state.board[_lastMove.row][_lastMove.col] !== null) {
      // last move marker: small contrasting dot
      var isBlack = state.board[_lastMove.row][_lastMove.col] === 0;
      ctx.fillStyle = isBlack ? '#f3d9a4' : '#c0392b';
      ctx.beginPath();
      ctx.arc(padding + _lastMove.col * cellSize, padding + _lastMove.row * cellSize, baseR * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }
})();
