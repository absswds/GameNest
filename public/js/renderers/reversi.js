// Reversi renderer — variable board size 8×8/10×10/12×12, green felt board, flip animation
(function() {
  window.gameRenderers = window.gameRenderers || new Map();
  var canvas, ctx, W, H, cs, margin;
  var ROWS = 8, COLS = 8;
  var BOARD_COLOR = '#2f5d4a';
  var BOARD_BORDER = '#7a5a3a';
  var _playerIndex = null;
  var _ghost = null;
  var _prevTurn = null;
  var _tapHintDismissed = false;
  var _docClickAttached = false;

  function isCoarsePointer() {
    return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }

  function currentPlayerIndex() {
    if (_playerIndex !== null && !Number.isNaN(_playerIndex)) return _playerIndex;
    var raw = parseInt(sessionStorage.getItem('playerIndex'), 10);
    return Number.isNaN(raw) ? -1 : raw;
  }

  function isLegalReversiMove(state, row, col) {
    var legalMoves = (state && state.legalMoves) || [];
    for (var i = 0; i < legalMoves.length; i++) {
      if (legalMoves[i].row === row && legalMoves[i].col === col) return true;
    }
    return false;
  }

  var PLACE_DUR = 150;
  var FLIP_BASE_DELAY = 150;
  var FLIP_DUR = 250;
  var TOTAL_CAP = 500;
  var PULSE_DUR = 200;

  var _rafId = null;
  var _placeAnim = null;      // { row, col, start, dur }
  var _flipAnims = [];        // [{ row, col, fromSide, toSide, delay, dur, startTime, scaleX }]
  var _flipStart = 0;
  var _lastMovePulse = null;  // { row, col, start, dur }

  var prevBoard = null;
  var prevMoveLen = null, prevPassCount = null;

  function nowMs() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
  }

  var isReduced = window.reducedMotion;

  function hasActiveAnims() {
    return !!(_placeAnim || _flipAnims.length > 0 || _lastMovePulse);
  }

  function ensureTick() {
    if (_rafId || isReduced() || !canvas || canvas.isConnected === false) return;
    if (hasActiveAnims() && typeof requestAnimationFrame === 'function') {
      _rafId = requestAnimationFrame(tick);
    }
  }

  function stopAnimLoop() {
    _placeAnim = null;
    _flipAnims = [];
    _flipStart = 0;
    _lastMovePulse = null;
    if (_rafId) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(_rafId);
      _rafId = null;
    }
  }

  function redrawFrame() {
    if (!canvas || !window._rvState || hasActiveAnims()) return;
    var dpr = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
    drawFrame(nowMs());
  }

  function drawCell(r, c, x, y, size) {
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
  }

  function drawPiece(x, y, radius, side, scaleX, alpha) {
    var sx = scaleX !== undefined ? scaleX : 1;
    ctx.save();
    if (alpha != null && alpha < 1) ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(sx, 1);

    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.arc(2, 3, radius, 0, Math.PI * 2);
    ctx.fill();

    var grad = ctx.createRadialGradient(-radius * 0.2, -radius * 0.3, radius * 0.1, 0, 0, radius);
    if (side === 0) {
      grad.addColorStop(0, '#555');
      grad.addColorStop(1, '#111');
    } else {
      grad.addColorStop(0, '#fff');
      grad.addColorStop(1, '#ccc');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = side === 0 ? '#000' : '#999';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = side === 0 ? 'rgba(255,255,255,0.15)' : 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.arc(-radius * 0.25, -radius * 0.3, radius * 0.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function tick(now) {
    _rafId = null;
    if (!canvas || canvas.isConnected === false) {
      stopAnimLoop();
      return;
    }
    var ts = typeof now === 'number' ? now : nowMs();
    if (isReduced()) {
      stopAnimLoop();
      drawFrame(ts);
      return;
    }

    if (_placeAnim && ts - _placeAnim.start >= _placeAnim.dur) {
      _placeAnim = null;
    }
    if (_flipAnims.length > 0) {
      var elapsed = ts - _flipStart;
      var allDone = true;
      for (var i = 0; i < _flipAnims.length; i++) {
        var fp = _flipAnims[i];
        var pieceElapsed = elapsed - fp.delay;
        if (pieceElapsed < 0) {
          fp.scaleX = 1;
          allDone = false;
          continue;
        }
        var t = Math.min(pieceElapsed / fp.dur, 1.0);
        fp.scaleX = 1 - 2 * t;
        if (t < 1.0) allDone = false;
      }
      if (allDone) {
        _flipAnims = [];
        _flipStart = 0;
      }
    }
    if (_lastMovePulse && ts - _lastMovePulse.start >= _lastMovePulse.dur) {
      _lastMovePulse = null;
    }

    drawFrame(ts);
    ensureTick();
  }

  function cloneBoard(board) {
    if (!board) return null;
    return board.map(function(row) { return row.slice(); });
  }

  function boardsEqual(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var r = 0; r < a.length; r++) {
      if (!b[r] || a[r].length !== b[r].length) return false;
      for (var c = 0; c < a[r].length; c++) {
        if (a[r][c] !== b[r][c]) return false;
      }
    }
    return true;
  }

  function detectFlip(prev, curr) {
    if (!prev || !curr) return null;
    var placed = null;
    var flipped = [];
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var pv = prev[r] && prev[r][c];
        var cv = curr[r] && curr[r][c];
        if (pv === null && cv !== null) {
          placed = { row: r, col: c, side: cv };
        } else if (pv !== null && cv !== null && pv !== cv) {
          flipped.push({ row: r, col: c, fromSide: pv, toSide: cv });
        }
      }
    }
    if (placed) return { placed: placed, flipped: flipped };
    return null;
  }

  function drawFrame(now) {
    var state = window._rvState;
    if (!state || !state.board || !canvas) return;
    var ts = typeof now === 'number' ? now : nowMs();

    var dpr = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);

    var boardW = cs * COLS;
    var boardH = cs * ROWS;

    ctx.fillStyle = BOARD_BORDER;
    ctx.beginPath();
    roundRect(ctx, margin - 12, margin - 12, boardW + 24, boardH + 24, 10);
    ctx.fill();

    ctx.fillStyle = BOARD_COLOR;
    ctx.beginPath();
    roundRect(ctx, margin - 8, margin - 8, boardW + 16, boardH + 16, 8);
    ctx.fill();

    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var x = margin + c * cs;
        var y = margin + r * cs;
        drawCell(r, c, x, y, cs);
      }
    }

    // Star points at the initial piece positions
    var mid = Math.floor(ROWS / 2);
    var starPts = [[mid-1,mid-1],[mid-1,mid],[mid,mid-1],[mid,mid]];
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (var si = 0; si < starPts.length; si++) {
      var sp = starPts[si];
      ctx.beginPath();
      ctx.arc(margin + sp[1] * cs + cs / 2, margin + sp[0] * cs + cs / 2, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    var isFlipping = _flipAnims.length > 0;
    if (state.lastMove && !isFlipping && !_placeAnim) {
      var lmx = margin + state.lastMove.col * cs + cs / 2;
      var lmy = margin + state.lastMove.row * cs + cs / 2;
      ctx.strokeStyle = '#c8a45c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(lmx, lmy, cs * 0.44, 0, Math.PI * 2);
      ctx.stroke();
    }

    var legalMoves = state.legalMoves || [];
    var pi2 = currentPlayerIndex();
    if (!isFlipping && !_placeAnim) {
      for (var mi = 0; mi < legalMoves.length; mi++) {
        var mv = legalMoves[mi];
        var dotX = margin + mv.col * cs + cs / 2;
        var dotY = margin + mv.row * cs + cs / 2;
        var dotColor = pi2 === 0 ? 'rgba(30,30,30,0.4)' : 'rgba(255,255,255,0.5)';
        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(dotX, dotY, cs * 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    var pieceRadius = cs * 0.38;
    var animFlipMap = {};
    if (isFlipping) {
      for (var ai = 0; ai < _flipAnims.length; ai++) {
        var afp = _flipAnims[ai];
        animFlipMap[afp.row + ',' + afp.col] = afp;
      }
    }

    for (var pr = 0; pr < ROWS; pr++) {
      for (var pc = 0; pc < COLS; pc++) {
        var val = state.board[pr] && state.board[pr][pc];
        if (val === null || val === undefined) continue;

        var px = margin + pc * cs + cs / 2;
        var py = margin + pr * cs + cs / 2;
        var fKey = pr + ',' + pc;

        if (_placeAnim && _placeAnim.row === pr && _placeAnim.col === pc && ts - _placeAnim.start < _placeAnim.dur) {
          var pp = Math.max(0, Math.min(1, (ts - _placeAnim.start) / _placeAnim.dur));
          var pe = 1 - Math.pow(1 - pp, 2);
          drawPiece(px, py, pieceRadius * (1.25 - 0.25 * pe), val, 1, 0.45 + 0.55 * pe);
        } else if (animFlipMap[fKey]) {
          var fp = animFlipMap[fKey];
          var absScaleX = Math.abs(fp.scaleX);
          var displaySide = fp.scaleX > 0 ? fp.fromSide : fp.toSide;
          drawPiece(px, py, pieceRadius, displaySide, absScaleX);
        } else {
          drawPiece(px, py, pieceRadius, val, 1);
        }
      }
    }

    if (_lastMovePulse) {
      var lpElapsed = ts - _lastMovePulse.start;
      if (lpElapsed >= 0 && lpElapsed < _lastMovePulse.dur) {
        var lpP = lpElapsed / _lastMovePulse.dur;
        var lpE = 1 - Math.pow(1 - lpP, 2);
        var lpx = margin + _lastMovePulse.col * cs + cs / 2;
        var lpy = margin + _lastMovePulse.row * cs + cs / 2;
        ctx.save();
        ctx.strokeStyle = 'rgba(200, 164, 92, ' + (0.82 * (1 - lpP)).toFixed(3) + ')';
        ctx.lineWidth = Math.max(2, cs * 0.06) * (1 - 0.35 * lpP);
        ctx.beginPath();
        ctx.arc(lpx, lpy, cs * (0.38 + 0.22 * lpE), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    var hasGhost = !!(_ghost && !isFlipping && !_placeAnim && state.winner == null && state.currentPlayer === pi2 && isLegalReversiMove(state, _ghost.row, _ghost.col));
    if (hasGhost) {
      var gx = margin + _ghost.col * cs + cs / 2;
      var gy = margin + _ghost.row * cs + cs / 2;
      ctx.save();
      ctx.globalAlpha = 0.42;
      drawPiece(gx, gy, pieceRadius, pi2, 1);
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#c8a45c';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(gx, gy, pieceRadius + 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (window.setStageHint) window.setStageHint(isCoarsePointer() && hasGhost && !_tapHintDismissed ? window._t('board_tap_again') : '');
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  window.gameRenderers.set('reversi', {
    hintSpots: function(move) {
      if (move.row === undefined) return null;
      return { canvas: canvas, width: W, at: [{ x: margin + (move.col + 0.5) * cs, y: margin + (move.row + 0.5) * cs, w: cs, h: cs }] };
    },
    init: function(container) {
      canvas = document.createElement('canvas');
      canvas.id = 'rvCanvas';
      canvas.style.cssText = 'width:100%;display:block;border-radius:16px;touch-action:manipulation;';
      if (canvas.setAttribute) {
        var _rvInfo = window.gameCatalog && window.gameCatalog.byId ? window.gameCatalog.byId('reversi') : null;
        var _rvLang = window.__ACTIVE_LANG === 'en' ? 'en' : 'zh';
        var _rvCat = window.__LANG && window.__LANG[_rvLang] && window.__LANG[_rvLang].catalog && window.__LANG[_rvLang].catalog.reversi;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', (_rvInfo && _rvInfo.name) || (_rvCat && _rvCat.name) || (_rvLang === 'en' ? 'Reversi' : '黑白棋'));
      }
      container.appendChild(canvas);
      ctx = canvas.getContext('2d');
      prevMoveLen = null;
      prevPassCount = null;
      _playerIndex = null;
      _ghost = null;
      _prevTurn = null;
      _tapHintDismissed = false;

      stopAnimLoop();
      prevBoard = null;

      var resize = function() {
        var fit = window.boardFit(container);
        var avW = fit.w;
        var avH = fit.h - 8;
        W = Math.min(avW, avH, 720);
        W = Math.max(W, 240);
        var dpr = window.devicePixelRatio || 1;
        margin = 14;
        cs = (W - margin * 2) / Math.max(COLS, 8);
        H = margin * 2 + cs * Math.max(ROWS, 8) + 4;
        canvas.width = W * dpr; canvas.height = H * dpr;
        canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.scale(dpr, dpr);
        // Animations are stored as squares + start time, so they carry on at the new size
        if (window._rvState) {
          if (window._rvState.board) prevBoard = cloneBoard(window._rvState.board);
          prevMoveLen = (window._rvState.moveHistory || []).length;
          prevPassCount = window._rvState.passCount || 0;
          var dpr2 = window.devicePixelRatio || 1;
          ctx.clearRect(0, 0, canvas.width / dpr2, canvas.height / dpr2);
          drawFrame(nowMs());
        }
      };
      resize(); if (window._reversiResize) window.removeEventListener('resize', window._reversiResize); window._reversiResize = resize; window.addEventListener('resize', resize);

      canvas.addEventListener('click', function(e) {
        var rect = canvas.getBoundingClientRect();
        var x = (e.clientX - rect.left) * (W / rect.width);
        var y = (e.clientY - rect.top) * (H / rect.height);
        var col = Math.floor((x - margin) / cs);
        var row = Math.floor((y - margin) / cs);

        var state = window._rvState;
        var pi = currentPlayerIndex();
        if (!state || state.winner != null) return;

        if (col < 0 || col >= COLS || row < 0 || row >= ROWS) {
          if (_ghost) { _ghost = null; redrawFrame(); }
          if (state.currentPlayer === pi && y > margin + cs * ROWS + 5) {
            var legalMoves = state.legalMoves || [];
            if (legalMoves.length === 0) window.makeGameMove({ pass: true });
          }
          return;
        }
        if (state.currentPlayer !== pi) {
          if (_ghost) { _ghost = null; redrawFrame(); }
          return;
        }

        if (!isLegalReversiMove(state, row, col)) {
          if (_ghost) { _ghost = null; redrawFrame(); }
          if (isCoarsePointer() && window.showToast) {
            var taken = state.board && state.board[row] && state.board[row][col] !== null;
            window.showToast(window._t(taken ? 'toast_cell_taken' : 'rv_illegal_point'));
          }
          return;
        }

        if (isCoarsePointer()) {
          if (_ghost && _ghost.row === row && _ghost.col === col) {
            _ghost = null;
            _tapHintDismissed = true;
            redrawFrame();
            window.makeGameMove({ row: row, col: col });
          } else {
            _ghost = { row: row, col: col };
            redrawFrame();
          }
          return;
        }

        _ghost = null;
        window.makeGameMove({ row: row, col: col });
      });

      canvas.addEventListener('mousemove', function(e) {
        if (isCoarsePointer()) return;
        var rect = canvas.getBoundingClientRect();
        var x = (e.clientX - rect.left) * (W / rect.width);
        var y = (e.clientY - rect.top) * (H / rect.height);
        var col = Math.floor((x - margin) / cs);
        var row = Math.floor((y - margin) / cs);
        var state = window._rvState;
        var pi = currentPlayerIndex();
        var next = null;
        if (state && state.winner == null && state.currentPlayer === pi &&
            col >= 0 && col < COLS && row >= 0 && row < ROWS && isLegalReversiMove(state, row, col)) {
          next = { row: row, col: col };
        }
        var changed = (next && (!_ghost || _ghost.row !== next.row || _ghost.col !== next.col)) || (!next && _ghost);
        _ghost = next;
        if (changed) redrawFrame();
      });

      canvas.addEventListener('mouseleave', function() {
        if (isCoarsePointer()) return;
        if (_ghost) { _ghost = null; redrawFrame(); }
      });

      if (!_docClickAttached) {
        _docClickAttached = true;
        document.addEventListener('click', function(e) {
          if (!isCoarsePointer()) return;
          if (!_ghost || !canvas || !canvas.isConnected) return;
          if (e.target === canvas) return;
          _ghost = null;
          redrawFrame();
        });
      }
    },

    render: function(state, container, playerIndex, winner) {
      window._rvState = state;
      _playerIndex = playerIndex;
      if (!canvas || !state || !state.board) return;

      var mh = state.moveHistory || [];
      var pc = state.passCount || 0;
      var ts = nowMs();
      var reduced = isReduced();
      var turnChanged = _prevTurn !== null && _prevTurn !== state.currentPlayer;
      var mhLenChanged = prevMoveLen !== null && mh.length !== prevMoveLen;
      _prevTurn = state.currentPlayer;
      if (turnChanged || mhLenChanged || state.winner != null || state.currentPlayer !== playerIndex) {
        _ghost = null;
      } else if (_ghost && !isLegalReversiMove(state, _ghost.row, _ghost.col)) {
        _ghost = null;
      }

      var isFirst = prevMoveLen === null || !prevBoard;
      var isUndoOrReset = !isFirst && (mh.length < prevMoveLen || (mh.length === 0 && pc === 0 && (prevMoveLen > 0 || prevPassCount > 0)));
      var isJump = !isFirst && (mh.length - prevMoveLen > 1);
      var isSingleMove = !isFirst && mh.length === prevMoveLen + 1;

      if (isFirst || isUndoOrReset) {
        prevMoveLen = mh.length;
        prevPassCount = pc;
      } else {
        var skipped = -1;
        if (state.winner == null) {
          if (pc > prevPassCount) {
            skipped = 1 - state.currentPlayer;
          } else if (mh.length > prevMoveLen && mh[mh.length - 1] && mh[mh.length - 1].player === state.currentPlayer) {
            skipped = 1 - state.currentPlayer;
          }
        }
        prevMoveLen = mh.length;
        prevPassCount = pc;
        if (skipped >= 0 && window.Motion && window.Motion.announce) {
          var pObj = (window.gamePlayers || [])[skipped];
          var who = skipped === playerIndex ? window._t('mp_you') : (pObj ? pObj.name : window._t('ch_waiting'));
          window.Motion.announce(window._tf('rv_ann_pass', who), { icon: '⏭️', tone: 'info' });
        }
      }

      var newSize = state.boardSize || 8;
      if (COLS !== newSize) {
        COLS = newSize;
        ROWS = newSize;
        var fit = window.boardFit(container);
        var avW = fit.w;
        var avH = fit.h - 8;
        W = Math.min(avW, avH, 720);
        W = Math.max(W, 240);
        var dpr2 = window.devicePixelRatio || 1;
        cs = (W - margin * 2) / Math.max(COLS, 8);
        H = margin * 2 + cs * Math.max(ROWS, 8) + 4;
        canvas.width = W * dpr2; canvas.height = H * dpr2;
        canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.scale(dpr2, dpr2);
        prevBoard = null;
        stopAnimLoop();
      }

      if (reduced || isFirst || isUndoOrReset || isJump) {
        if (reduced || isUndoOrReset || isJump) stopAnimLoop();
      } else if (isSingleMove && prevBoard) {
        var diff = detectFlip(prevBoard, state.board);
        if (diff && diff.placed) {
          stopAnimLoop();
          _placeAnim = { row: diff.placed.row, col: diff.placed.col, start: ts, dur: PLACE_DUR };
          _lastMovePulse = { row: diff.placed.row, col: diff.placed.col, start: ts + PLACE_DUR, dur: PULSE_DUR };
          if (diff.flipped.length > 0) {
            var maxRing = 0;
            var rings = [];
            for (var fi = 0; fi < diff.flipped.length; fi++) {
              var f = diff.flipped[fi];
              var ring = Math.max(0, Math.max(Math.abs(f.row - diff.placed.row), Math.abs(f.col - diff.placed.col)) - 1);
              if (ring > maxRing) maxRing = ring;
              rings.push(ring);
            }
            var maxStagger = Math.max(0, TOTAL_CAP - FLIP_BASE_DELAY - FLIP_DUR);
            var step = maxRing > 0 ? Math.min(30, maxStagger / maxRing) : 0;
            _flipStart = ts;
            _flipAnims = diff.flipped.map(function(f, idx) {
              return {
                row: f.row,
                col: f.col,
                fromSide: f.fromSide,
                toSide: f.toSide,
                delay: FLIP_BASE_DELAY + rings[idx] * step,
                dur: FLIP_DUR,
                scaleX: 1,
              };
            });
          }
        }
      } else if (prevBoard && !boardsEqual(prevBoard, state.board)) {
        stopAnimLoop();
      }

      prevBoard = cloneBoard(state.board);

      var dpr = window.devicePixelRatio || 1;
      ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
      drawFrame(ts);
      if (!reduced) ensureTick();
    }
  });
})();
