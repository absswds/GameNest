// Checkers renderer v1 — 8×8 dark/light board,圆形棋子, pickup/move animations
(function() {
  window.gameRenderers = window.gameRenderers || new Map();
  var ROWS = 8, COLS = 8;
  var canvas, ctx, W, margin, cs;
  var selRow = -1, selCol = -1;
  var _playerIndex = null;

  function flipCoord(row, col, rows, cols, flipped) {
    return flipped ? { row: rows - 1 - row, col: cols - 1 - col } : { row: row, col: col };
  }
  window._boardFlip = window._boardFlip || {
    isSeatFlipped: function(playerIndex) { return playerIndex === 1; },
    toScreen: flipCoord,
    toBoard: flipCoord,
  };

  function currentPlayerIndex() {
    if (_playerIndex !== null && !Number.isNaN(_playerIndex)) return _playerIndex;
    var raw = parseInt(sessionStorage.getItem('playerIndex'), 10);
    return Number.isNaN(raw) ? -1 : raw;
  }

  function isFlipped() {
    return window._boardFlip.isSeatFlipped(currentPlayerIndex());
  }

  function toScreen(row, col) {
    return window._boardFlip.toScreen(row, col, ROWS, COLS, isFlipped());
  }

  function toBoard(sRow, sCol) {
    return window._boardFlip.toBoard(sRow, sCol, ROWS, COLS, isFlipped());
  }

  var MOVE_DUR = 270;
  var PICKUP_DUR = 150;
  var CAP_DUR = 180;
  var PULSE_DUR = 200;

  var _rafId = null;
  var _pickupAnim = null;      // { row, col, start, dur }
  var _activeMove = null;      // { fromRow, fromCol, toRow, toCol, piece, capture, start, dur }
  var _moveQueue = [];         // pending hops for multi-jump
  var _capAnims = [];          // [{ row, col, piece, start, dur }]
  var _lastMovePulse = null;   // { row, col, start, dur }
  var _pendingSelfMove = null; // { fromRow, fromCol, toRow, toCol, piece, capture, expectedLen }

  var prevBoard = null, prevMoveLen = null, _derivedLastMove = null;

  // My own move is drawn before the server answers. A refusal sends no new state, so without this the
  // piece would stay on a square it never reached.
  function dropIfRefused(move) {
    setTimeout(function() {
      if (_pendingSelfMove !== move) return;
      _pendingSelfMove = null;
      stopAnimLoop();
      drawFrame(nowMs());
    }, 2000);
  }

  function nowMs() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
  }

  var isReduced = window.reducedMotion;

  function hasActiveAnims() {
    return !!(_pickupAnim || _activeMove || _moveQueue.length > 0 || _capAnims.length > 0 || _lastMovePulse);
  }

  function ensureTick() {
    if (_rafId || isReduced() || !canvas || canvas.isConnected === false) return;
    if (hasActiveAnims() && typeof requestAnimationFrame === 'function') {
      _rafId = requestAnimationFrame(tick);
    }
  }

  function stopAnimLoop() {
    _pickupAnim = null;
    _activeMove = null;
    _moveQueue = [];
    _capAnims = [];
    _lastMovePulse = null;
    if (_rafId) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(_rafId);
      _rafId = null;
    }
  }

  // ---- Drawing helpers ----

  function drawPiece(x, y, piece, isSelected, animScale, shadowOffset, alpha) {
    var radius = cs * 0.38 * (animScale || 1.0);
    var sdOff = shadowOffset || 2.5;
    var isRed = piece.side === 0;
    var isKing = piece.type === 'k';

    ctx.save();
    if (alpha != null && alpha < 1) ctx.globalAlpha = alpha;

    // Selection glow
    if (isSelected) {
      var glowRadius = radius + 7 + (animScale > 1 ? 5 : 0);
      var glow = ctx.createRadialGradient(x, y, radius * 0.6, x, y, glowRadius);
      glow.addColorStop(0, 'rgba(255,215,0,0.7)');
      glow.addColorStop(1, 'rgba(255,215,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y, glowRadius, 0, Math.PI * 2); ctx.fill();
    }

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,' + (0.2 + (animScale > 1 ? (animScale - 1) * 1.0 : 0)) + ')';
    ctx.beginPath(); ctx.arc(x + sdOff, y + sdOff + 1, radius, 0, Math.PI * 2); ctx.fill();

    // Piece body
    var hlX = x - radius * 0.25;
    var hlY = y - radius * 0.35;
    if (animScale > 1) { hlY -= radius * 0.08; }
    var grad = ctx.createRadialGradient(hlX, hlY, radius * 0.05, x, y, radius);
    if (isRed) {
      grad.addColorStop(0, '#ff6b5b');
      grad.addColorStop(0.5, '#d44030');
      grad.addColorStop(1, '#a02818');
    } else {
      grad.addColorStop(0, '#555');
      grad.addColorStop(0.5, '#333');
      grad.addColorStop(1, '#1a1a1a');
    }
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();

    // Outer ring
    ctx.strokeStyle = isRed ? '#8b1a0a' : '#000';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.stroke();

    // Inner ring for depth
    ctx.strokeStyle = isRed ? 'rgba(255,200,180,0.3)' : 'rgba(200,200,200,0.2)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, radius * 0.75, 0, Math.PI * 2); ctx.stroke();

    // King crown marker
    if (isKing) {
      ctx.fillStyle = isRed ? '#ffd700' : '#ffd700';
      ctx.font = 'bold ' + (radius * 0.9) + 'px "Segoe UI Symbol","Apple Symbols","Noto Sans Symbols",sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('♛', x, y + 1);
    }

    // Selection highlight ring
    if (isSelected) {
      ctx.strokeStyle = '#f0c040'; ctx.lineWidth = 3;
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.arc(x, y, radius + 4, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // ---- Animation loop ----

  function clearSelectionAndRedraw() {
    if (selRow === -1 && selCol === -1 && !_pickupAnim) return;
    _pickupAnim = null;
    selRow = -1; selCol = -1;
    drawFrame(nowMs());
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
    if (_pickupAnim && ts - _pickupAnim.start >= _pickupAnim.dur) {
      _pickupAnim = null;
    }
    while (_activeMove && ts - _activeMove.start >= _activeMove.dur) {
      var landTs = _activeMove.start + _activeMove.dur;
      if (_activeMove.capture) {
        _capAnims.push({
          row: _activeMove.capture.row,
          col: _activeMove.capture.col,
          piece: _activeMove.capture.piece,
          start: landTs,
          dur: CAP_DUR,
        });
      }
      if (_moveQueue.length > 0) {
        _activeMove = _moveQueue.shift();
        _activeMove.start = landTs;
      } else {
        _lastMovePulse = {
          row: _activeMove.toRow,
          col: _activeMove.toCol,
          start: landTs,
          dur: PULSE_DUR,
        };
        _activeMove = null;
      }
    }
    _capAnims = _capAnims.filter(function(ca) { return ts - ca.start < ca.dur; });
    if (_lastMovePulse && ts - _lastMovePulse.start >= _lastMovePulse.dur) {
      _lastMovePulse = null;
    }
    drawFrame(ts);
    ensureTick();
  }

  function boardsEqual(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var pa = a[r][c], pb = b[r][c];
        if (!pa && !pb) continue;
        if (!pa || !pb || pa.type !== pb.type || pa.side !== pb.side) return false;
      }
    }
    return true;
  }

  function buildSingleHop(prev, curr, lastMv) {
    if (lastMv && lastMv.from && lastMv.to) {
      var fr = lastMv.from.row, fc = lastMv.from.col;
      var tr = lastMv.to.row, tc = lastMv.to.col;
      var mover = (prev[fr] && prev[fr][fc]) || lastMv.piece;
      if (mover) {
        var cap = null;
        if (lastMv.captures && lastMv.captures.length > 0) {
          var c0 = lastMv.captures[0];
          var cp = prev[c0.row] && prev[c0.row][c0.col];
          if (cp) cap = { row: c0.row, col: c0.col, piece: cp };
        }
        return { fromRow: fr, fromCol: fc, toRow: tr, toCol: tc, piece: { type: mover.type, side: mover.side }, capture: cap, dur: MOVE_DUR };
      }
    }
    var movedTo = null, capInfo = null;
    var disappeared = [];
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var prevP = prev[r][c];
        var currP = curr[r][c];
        if (prevP && !currP) disappeared.push({ row: r, col: c, piece: prevP });
        if (!prevP && currP) movedTo = { row: r, col: c, piece: currP };
      }
    }
    if (!movedTo || disappeared.length === 0) return null;
    var movedFrom = null;
    for (var i = 0; i < disappeared.length; i++) {
      if (disappeared[i].piece.side === movedTo.piece.side && !movedFrom) {
        movedFrom = disappeared[i];
      } else {
        capInfo = { row: disappeared[i].row, col: disappeared[i].col, piece: disappeared[i].piece };
      }
    }
    if (!movedFrom) movedFrom = disappeared[0];
    return {
      fromRow: movedFrom.row, fromCol: movedFrom.col,
      toRow: movedTo.row, toCol: movedTo.col,
      piece: { type: movedFrom.piece.type, side: movedFrom.piece.side },
      capture: capInfo,
      dur: MOVE_DUR,
    };
  }

  function buildMultiJumpHops(prev, slice) {
    if (!slice || slice.length < 2) return null;
    var first = slice[0];
    if (!first || !first.from || !first.to || !first.captures || first.captures.length === 0) return null;
    var startPiece = prev[first.from.row] && prev[first.from.row][first.from.col];
    if (!startPiece) return null;
    var hops = [];
    for (var i = 0; i < slice.length; i++) {
      var m = slice[i];
      if (!m || !m.from || !m.to || !m.captures || m.captures.length === 0) return null;
      if (i > 0) {
        var prevM = slice[i - 1];
        if (m.from.row !== prevM.to.row || m.from.col !== prevM.to.col) return null;
        if (m.piece && m.piece.side !== startPiece.side) return null;
      }
      var c0 = m.captures[0];
      var capPiece = prev[c0.row] && prev[c0.row][c0.col];
      if (!capPiece || capPiece.side === startPiece.side) return null;
      hops.push({
        fromRow: m.from.row, fromCol: m.from.col,
        toRow: m.to.row, toCol: m.to.col,
        piece: { type: startPiece.type, side: startPiece.side },
        capture: { row: c0.row, col: c0.col, piece: { type: capPiece.type, side: capPiece.side } },
        dur: MOVE_DUR,
      });
    }
    return hops;
  }

  function cloneBoard(board) {
    return board.map(function(row) {
      return row.map(function(cell) { return cell ? { type: cell.type, side: cell.side } : null; });
    });
  }

  // ---- Main draw ----

  function drawFrame(now) {
    var state = window._ckState;
    if (!state || !canvas) return;
    var ts = typeof now === 'number' ? now : nowMs();

    var dpr = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
    var boardH = cs * (ROWS - 1);

    // Board background
    ctx.fillStyle = '#ecd6b0';
    ctx.fillRect(margin - 16, margin - 16, cs * (COLS - 1) + 32, boardH + 32);

    // Draw 8x8 checkerboard
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var sc = toScreen(r, c);
        var x = margin + sc.col * cs - cs * 0.5;
        var y = margin + sc.row * cs - cs * 0.5;
        if ((r + c) % 2 === 0) {
          ctx.fillStyle = '#ecd6b0';
        } else {
          ctx.fillStyle = '#a97c55';
        }
        ctx.fillRect(x, y, cs, cs);
      }
    }

    // Last move highlight
    var mh = state.moveHistory || [];
    var lastMv = mh.length > 0 ? mh[mh.length - 1] : _derivedLastMove;
    if (lastMv && lastMv.from && lastMv.to) {
      var lFrom = toScreen(lastMv.from.row, lastMv.from.col);
      var lTo = toScreen(lastMv.to.row, lastMv.to.col);
      ctx.fillStyle = 'rgba(235, 195, 70, 0.30)';
      ctx.fillRect(margin + lFrom.col * cs - cs * 0.5, margin + lFrom.row * cs - cs * 0.5, cs, cs);
      ctx.fillStyle = 'rgba(235, 195, 70, 0.44)';
      ctx.fillRect(margin + lTo.col * cs - cs * 0.5, margin + lTo.row * cs - cs * 0.5, cs, cs);
    }

    // Board border
    ctx.strokeStyle = '#7a5a3a'; ctx.lineWidth = 3;
    ctx.strokeRect(margin - cs * 0.5, margin - cs * 0.5, cs * COLS, cs * ROWS);

    // Valid move indicators
    var legalMoves = state.legalMoves || [];
    if (selRow >= 0 && selCol >= 0 && !_activeMove) {
      for (var mi = 0; mi < legalMoves.length; mi++) {
        var m = legalMoves[mi];
        if (m.from.row === selRow && m.from.col === selCol) {
          var msc = toScreen(m.to.row, m.to.col);
          var mx = margin + msc.col * cs;
          var my = margin + msc.row * cs;
          if (m.captures && m.captures.length > 0) {
            // Capture indicator: red ring
            ctx.strokeStyle = 'rgba(220, 60, 40, 0.7)'; ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.arc(mx, my, cs * 0.42 + 3, 0, Math.PI * 2); ctx.stroke();
          } else {
            // Empty square: green dot
            ctx.fillStyle = 'rgba(80, 150, 80, 0.5)';
            ctx.beginPath(); ctx.arc(mx, my, cs * 0.14, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(80, 150, 80, 0.65)'; ctx.lineWidth = 1.3;
            ctx.beginPath(); ctx.arc(mx, my, cs * 0.14, 0, Math.PI * 2); ctx.stroke();
          }
        }
      }
    }

    var hiddenSquares = {};
    var pendingCaptures = [];
    if (_activeMove) {
      var finalHop = _moveQueue.length > 0 ? _moveQueue[_moveQueue.length - 1] : _activeMove;
      hiddenSquares[_activeMove.fromRow + ',' + _activeMove.fromCol] = true;
      hiddenSquares[finalHop.toRow + ',' + finalHop.toCol] = true;
      if (_activeMove.capture) {
        hiddenSquares[_activeMove.capture.row + ',' + _activeMove.capture.col] = true;
        pendingCaptures.push(_activeMove.capture);
      }
      for (var qi = 0; qi < _moveQueue.length; qi++) {
        if (_moveQueue[qi].capture) {
          hiddenSquares[_moveQueue[qi].capture.row + ',' + _moveQueue[qi].capture.col] = true;
          pendingCaptures.push(_moveQueue[qi].capture);
        }
      }
    } else if (_pendingSelfMove) {
      hiddenSquares[_pendingSelfMove.fromRow + ',' + _pendingSelfMove.fromCol] = true;
      hiddenSquares[_pendingSelfMove.toRow + ',' + _pendingSelfMove.toCol] = true;
      if (_pendingSelfMove.capture) {
        hiddenSquares[_pendingSelfMove.capture.row + ',' + _pendingSelfMove.capture.col] = true;
        pendingCaptures.push(_pendingSelfMove.capture);
      }
    }

    // Pieces
    for (var rr = 0; rr < ROWS; rr++) {
      for (var cc = 0; cc < COLS; cc++) {
        var piece = state.board[rr][cc];
        if (!piece) continue;

        if (_pickupAnim && rr === _pickupAnim.row && cc === _pickupAnim.col) continue;
        if (hiddenSquares[rr + ',' + cc]) continue;

        var psc = toScreen(rr, cc);
        var px = margin + psc.col * cs, py = margin + psc.row * cs;
        var isSel = selRow === rr && selCol === cc && !_activeMove;
        drawPiece(px, py, piece, isSel, isSel ? 1.08 : 1.0, isSel ? 8 : 2.5);
      }
    }

    // Captured pieces waiting for jumper to land
    for (var pci = 0; pci < pendingCaptures.length; pci++) {
      var pc = pendingCaptures[pci];
      var pcSc = toScreen(pc.row, pc.col);
      drawPiece(margin + pcSc.col * cs, margin + pcSc.row * cs, pc.piece, false, 1.0, 2.5);
    }

    // Captured pieces shrinking & fading out after jumper lands
    for (var cai = 0; cai < _capAnims.length; cai++) {
      var ca = _capAnims[cai];
      var cp = Math.max(0, Math.min(1, (ts - ca.start) / ca.dur));
      if (cp >= 1) continue;
      var ce = 1 - Math.pow(1 - cp, 2);
      var caSc = toScreen(ca.row, ca.col);
      drawPiece(margin + caSc.col * cs, margin + caSc.row * cs, ca.piece, false, 1 - 0.65 * ce, 2.5, 0.9 * (1 - cp));
    }

    // Last move one-shot pulse ring
    if (_lastMovePulse) {
      var lpElapsed = ts - _lastMovePulse.start;
      if (lpElapsed >= 0 && lpElapsed < _lastMovePulse.dur) {
        var lpP = lpElapsed / _lastMovePulse.dur;
        var lpE = 1 - Math.pow(1 - lpP, 2);
        var lpSc = toScreen(_lastMovePulse.row, _lastMovePulse.col);
        ctx.save();
        ctx.strokeStyle = 'rgba(235, 195, 70, ' + (0.78 * (1 - lpP)).toFixed(3) + ')';
        ctx.lineWidth = Math.max(2, cs * 0.06) * (1 - 0.35 * lpP);
        ctx.beginPath();
        ctx.arc(margin + lpSc.col * cs, margin + lpSc.row * cs, cs * (0.38 + 0.22 * lpE), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Animation overlay
    if (_pickupAnim) {
      var pPiece = state.board[_pickupAnim.row] && state.board[_pickupAnim.row][_pickupAnim.col];
      if (pPiece) {
        var pt = Math.max(0, Math.min(1, (ts - _pickupAnim.start) / _pickupAnim.dur));
        var pe = 1 - Math.pow(1 - pt, 3);
        var psc2 = toScreen(_pickupAnim.row, _pickupAnim.col);
        drawPiece(margin + psc2.col * cs, margin + psc2.row * cs, pPiece, true, 1.0 + 0.08 * pe, 2.5 + 5.5 * pe);
      }
    } else if (_activeMove) {
      var srcPiece = _activeMove.piece;
      if (srcPiece) {
        var fromSc2 = toScreen(_activeMove.fromRow, _activeMove.fromCol);
        var toSc2 = toScreen(_activeMove.toRow, _activeMove.toCol);
        var sx = margin + fromSc2.col * cs;
        var sy = margin + fromSc2.row * cs;
        var dx = margin + toSc2.col * cs;
        var dy = margin + toSc2.row * cs;
        var rawP = Math.max(0, Math.min(1, (ts - _activeMove.start) / _activeMove.dur));
        var progress = rawP < 0.5 ? 2 * rawP * rawP : 1 - Math.pow(-2 * rawP + 2, 2) / 2;
        var arcOffset = Math.sin(progress * Math.PI) * cs * 0.18;
        var cx = sx + (dx - sx) * progress;
        var cy = sy + (dy - sy) * progress - arcOffset;
        var mScale = 1.0 + 0.04 * Math.sin(progress * Math.PI);
        var mShadow = 4 + 3 * Math.sin(progress * Math.PI);
        drawPiece(cx, cy, srcPiece, false, mScale, mShadow);
      }
    } else if (_pendingSelfMove) {
      var smSc = toScreen(_pendingSelfMove.toRow, _pendingSelfMove.toCol);
      drawPiece(margin + smSc.col * cs, margin + smSc.row * cs, _pendingSelfMove.piece, false, 1.0, 2.5);
    }
  }

  // ---- Renderer registration ----

  window.gameRenderers.set('checkers', {
    hintSpots: function(move) {
      var at = [move.from, move.to].map(function(p) { var s = toScreen(p.row, p.col); return { x: margin + s.col * cs, y: margin + s.row * cs, w: cs, h: cs }; });
      return { canvas: canvas, width: W, at: at };
    },
    init: function(container) {
      canvas = document.createElement('canvas');
      canvas.id = 'ckCanvas';
      canvas.style.cssText = 'width:100%;display:block;border-radius:16px;touch-action:manipulation;';
      if (canvas.setAttribute) {
        var _ckInfo = window.gameCatalog && window.gameCatalog.byId ? window.gameCatalog.byId('checkers') : null;
        var _ckLang = window.__ACTIVE_LANG === 'en' ? 'en' : 'zh';
        var _ckCat = window.__LANG && window.__LANG[_ckLang] && window.__LANG[_ckLang].catalog && window.__LANG[_ckLang].catalog.checkers;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', (_ckInfo && _ckInfo.name) || (_ckCat && _ckCat.name) || (_ckLang === 'en' ? 'Checkers' : '西洋跳棋'));
      }
      container.appendChild(canvas);
      ctx = canvas.getContext('2d');

      // Reset state on init
      stopAnimLoop();
      selRow = -1; selCol = -1;
      _playerIndex = null;
      prevBoard = null;
      prevMoveLen = null;
      _derivedLastMove = null;
      _pendingSelfMove = null;

      var resize = function() {
        var fit = window.boardFit(container);
        var avW = fit.w;
        var avH = fit.h - 8;
        W = Math.min(avW, avH, 960);
        W = Math.max(W, 240);
        var dpr = window.devicePixelRatio || 1;
        cs = (W - 20) / COLS;
        margin = 10 + cs * 0.5;
        var H = margin * 2 + cs * (ROWS - 1) + 4;
        canvas.width = W * dpr; canvas.height = H * dpr;
        canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.scale(dpr, dpr);
        // Animations are stored as squares + start time, so they carry on at the new size
        if (window._ckState) {
          if (window._ckState.board) prevBoard = cloneBoard(window._ckState.board);
          prevMoveLen = (window._ckState.moveHistory || []).length;
          drawFrame(nowMs());
        }
      };
      resize(); if (window._checkersResize) window.removeEventListener('resize', window._checkersResize); window._checkersResize = resize; window.addEventListener('resize', resize);

      canvas.addEventListener('click', function(e) {
        var rect = canvas.getBoundingClientRect();
        var x = (e.clientX - rect.left) * (W / rect.width);
        var y = (e.clientY - rect.top) * (W / rect.width);
        var sCol = Math.round((x - margin) / cs);
        var sRow = Math.round((y - margin) / cs);
        if (sCol < 0 || sCol >= COLS || sRow < 0 || sRow >= ROWS) { clearSelectionAndRedraw(); return; }
        var bc = toBoard(sRow, sCol);
        var row = bc.row, col = bc.col;
        var state = window._ckState;
        var pi = currentPlayerIndex();
        if (!state || state.winner != null) return;
        if (state.currentPlayer !== pi) { clearSelectionAndRedraw(); return; }

        if (selRow >= 0 && selCol >= 0) {
          var clickedPiece = state.board[row][col];
          if (clickedPiece && clickedPiece.side === pi) {
            stopAnimLoop();
            selRow = row; selCol = col;
            if (!isReduced()) {
              _pickupAnim = { row: row, col: col, start: nowMs(), dur: PICKUP_DUR };
              drawFrame(_pickupAnim.start);
              ensureTick();
            } else {
              drawFrame(nowMs());
            }
            return;
          }

          var legalMoves = state.legalMoves || [];
          var isValid = false;
          var matchMove = null;
          for (var mi = 0; mi < legalMoves.length; mi++) {
            var m = legalMoves[mi];
            if (m.from.row === selRow && m.from.col === selCol && m.to.row === row && m.to.col === col) {
              isValid = true;
              matchMove = m;
              break;
            }
          }
          if (!isValid) {
            clearSelectionAndRedraw();
            return;
          }

          var movingPiece = state.board[selRow][selCol];
          var cap = null;
          if (matchMove && matchMove.captures && matchMove.captures.length > 0) {
            var c0 = matchMove.captures[0];
            var cp = state.board[c0.row] && state.board[c0.row][c0.col];
            if (cp) cap = { row: c0.row, col: c0.col, piece: { type: cp.type, side: cp.side } };
          }
          var fromRow = selRow, fromCol = selCol;
          selRow = -1; selCol = -1;
          if (!isReduced() && movingPiece) {
            stopAnimLoop();
            var mCopy = { type: movingPiece.type, side: movingPiece.side };
            var tsMove = nowMs();
            _activeMove = { fromRow: fromRow, fromCol: fromCol, toRow: row, toCol: col, piece: mCopy, capture: cap, start: tsMove, dur: MOVE_DUR };
            _pendingSelfMove = { fromRow: fromRow, fromCol: fromCol, toRow: row, toCol: col, piece: mCopy, capture: cap, expectedLen: (state.moveHistory || []).length + 1 };
            dropIfRefused(_pendingSelfMove);
            drawFrame(tsMove);
            ensureTick();
          } else {
            drawFrame(nowMs());
          }

          window.makeGameMove({
            from: { row: fromRow, col: fromCol },
            to: { row: row, col: col }
          });
        } else {
          var piece = state.board[row][col];
          if (piece && piece.side === pi) {
            stopAnimLoop();
            selRow = row; selCol = col;
            if (!isReduced()) {
              _pickupAnim = { row: row, col: col, start: nowMs(), dur: PICKUP_DUR };
              drawFrame(_pickupAnim.start);
              ensureTick();
            } else {
              drawFrame(nowMs());
            }
          } else {
            clearSelectionAndRedraw();
          }
        }
      });
    },

    render: function(state, container, playerIndex, winner) {
      window._ckState = state;
      _playerIndex = playerIndex;
      if (!canvas || !state || !state.board) return;

      var mh = state.moveHistory || [];
      var ts = nowMs();
      var reduced = isReduced();
      var isFirst = prevMoveLen === null || !prevBoard;
      var isUndoOrReset = !isFirst && (mh.length < prevMoveLen || (mh.length === 0 && prevMoveLen > 0));
      var delta = !isFirst ? (mh.length - prevMoveLen) : 0;
      var isSingleMove = !isFirst && delta === 1;
      var lastMv = mh.length > 0 ? mh[mh.length - 1] : null;

      if (isUndoOrReset) _derivedLastMove = null;

      var confirmedSelf = false;
      if (_pendingSelfMove && isSingleMove && mh.length === _pendingSelfMove.expectedLen && lastMv && lastMv.from && lastMv.to &&
          lastMv.from.row === _pendingSelfMove.fromRow && lastMv.from.col === _pendingSelfMove.fromCol &&
          lastMv.to.row === _pendingSelfMove.toRow && lastMv.to.col === _pendingSelfMove.toCol) {
        confirmedSelf = true;
        _pendingSelfMove = null;
      }

      if (reduced || isFirst || isUndoOrReset) {
        _pendingSelfMove = null;
        if (reduced || isUndoOrReset) stopAnimLoop();
      } else if (confirmedSelf) {
        // Optimistic move animation is already running for this hop
      } else if (isSingleMove) {
        _pendingSelfMove = null;
        var hop = buildSingleHop(prevBoard, state.board, lastMv);
        if (hop) {
          stopAnimLoop();
          _derivedLastMove = { from: { row: hop.fromRow, col: hop.fromCol }, to: { row: hop.toRow, col: hop.toCol } };
          hop.start = ts;
          _activeMove = hop;
        }
      } else if (delta > 1) {
        _pendingSelfMove = null;
        stopAnimLoop();
        var hops = buildMultiJumpHops(prevBoard, mh.slice(prevMoveLen));
        if (hops && hops.length > 0) {
          var lastHop = hops[hops.length - 1];
          _derivedLastMove = { from: { row: lastHop.fromRow, col: lastHop.fromCol }, to: { row: lastHop.toRow, col: lastHop.toCol } };
          _activeMove = hops[0];
          _activeMove.start = ts;
          _moveQueue = hops.slice(1);
        } else {
          _derivedLastMove = null;
        }
      } else if (!boardsEqual(prevBoard, state.board)) {
        _pendingSelfMove = null;
        stopAnimLoop();
      }

      prevMoveLen = mh.length;
      prevBoard = cloneBoard(state.board);

      drawFrame(ts);
      if (!reduced) ensureTick();
    }
  });
})();
