// Chinese Chess renderer v4 — valid-move indicators + pickup/move animations
(function() {
  window.gameRenderers = window.gameRenderers || new Map();
  var ROWS = 10, COLS = 9;
  // Where traditional characters are read, a set has two different ones for the two sides.
  // The brush font does not have them: those pieces are written in the font of the pages.
  var TRAD = window.traditionalPieces();
  var BRUSH = (TRAD ? '"LXGW WenKai"' : '"Ma Shan Zheng"') + ',"KaiTi","楷体","STKaiti","Microsoft YaHei","PingFang SC",serif';
  var RIVER = TRAD ? ['楚   河', '漢   界'] : ['楚   河', '汉   界'];
  var PIECE_NAMES = TRAD ? {
    K:{0:'帥',1:'將'}, R:{0:'俥',1:'車'}, H:{0:'傌',1:'馬'},
    C:{0:'炮',1:'砲'}, E:{0:'相',1:'象'}, A:{0:'仕',1:'士'}, P:{0:'兵',1:'卒'}
  } : {
    K:{0:'帅',1:'将'}, R:{0:'车',1:'车'}, H:{0:'马',1:'马'},
    C:{0:'炮',1:'炮'}, E:{0:'相',1:'象'}, A:{0:'仕',1:'士'}, P:{0:'兵',1:'卒'}
  };
  var canvas, ctx, W, margin, cs;
  var selRow = -1, selCol = -1; // selected piece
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
  var CAP_REVEAL_DUR = 650;
  var PULSE_DUR = 200;
  var FLIP_DUR = 320;

  var _rafId = null;
  var _pickupAnim = null;     // { row, col, start, dur }
  var _activeMove = null;     // { fromRow, fromCol, toRow, toCol, piece, capture, revealPiece, start, dur }
  var _capAnims = [];         // [{ row, col, piece, start, dur }]
  var _flipAnims = [];        // [{ row, col, fromPiece, toPiece, start, dur }]
  var _lastMovePulse = null;  // { row, col, start, dur }
  var _pendingSelfMove = null; // { fromRow, fromCol, toRow, toCol, piece, capture, expectedLen }

  // Snapshot of previous board for detecting opponent moves
  var prevBoard = null;
  var prevMoveLen = null, checkRing = null, _derivedLastMove = null;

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
    return !!(_pickupAnim || _activeMove || _capAnims.length > 0 || _flipAnims.length > 0 || _lastMovePulse || checkRing);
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
    _capAnims = [];
    _flipAnims = [];
    _lastMovePulse = null;
    if (_rafId) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(_rafId);
      _rafId = null;
    }
  }

  function stopAllAnims() {
    stopAnimLoop();
    checkRing = null;
  }

  function drawLastMoveSquare(x, y, isDest) {
    var s = cs * 0.94;
    var half = s / 2;
    ctx.save();
    ctx.fillStyle = isDest ? 'rgba(235, 185, 50, 0.30)' : 'rgba(235, 185, 50, 0.22)';
    ctx.strokeStyle = isDest ? 'rgba(190, 125, 20, 0.65)' : 'rgba(190, 125, 20, 0.45)';
    ctx.lineWidth = 1.8;
    rrect(ctx, x - half, y - half, s, s, 6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // ---- Drawing helpers ----

  function drawPiece(x, y, piece, isRed, isSelected, animScale, shadowOffset, alpha) {
    var radius = cs * 0.42 * (animScale || 1.0);
    var sdOff = shadowOffset || 2.5;
    ctx.save();
    if (alpha != null && alpha < 1) ctx.globalAlpha = alpha;

    // Selection glow (enhanced during pickup)
    if (isSelected) {
      var glowRadius = radius + 7 + (animScale > 1 ? 5 : 0);
      var glow = ctx.createRadialGradient(x, y, radius * 0.6, x, y, glowRadius);
      glow.addColorStop(0, 'rgba(255,215,0,0.7)');
      glow.addColorStop(1, 'rgba(255,215,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y, glowRadius, 0, Math.PI * 2); ctx.fill();
    }

    // Piece shadow (deepens during pickup)
    ctx.fillStyle = 'rgba(0,0,0,' + (0.2 + (animScale > 1 ? (animScale - 1) * 1.0 : 0)) + ')';
    ctx.beginPath(); ctx.arc(x + sdOff, y + sdOff + 1, radius, 0, Math.PI * 2); ctx.fill();

    // Piece body — plain back in owner colour when face down (Jieqi), or light wood face up
    var hlX = x - radius * 0.25;
    var hlY = y - radius * 0.35; // highlight shifts up slightly during pickup
    if (animScale > 1) { hlY -= radius * 0.08; }
    var grad = ctx.createRadialGradient(hlX, hlY, radius * 0.05, x, y, radius);
    if (piece.hidden) {
      if (isRed) {
        grad.addColorStop(0, '#cf4d44');
        grad.addColorStop(0.55, '#a42b26');
        grad.addColorStop(1, '#7a1c19');
      } else {
        grad.addColorStop(0, '#5a524b');
        grad.addColorStop(0.55, '#342e29');
        grad.addColorStop(1, '#1e1a17');
      }
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();

      // Outer rim
      ctx.strokeStyle = isRed ? '#681513' : '#14110f';
      ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.stroke();

      // Subtle inner ring on the plain back (no text or symbols)
      ctx.strokeStyle = isRed ? 'rgba(255,232,190,0.48)' : 'rgba(225,215,195,0.34)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(x, y, radius * 0.74, 0, Math.PI * 2); ctx.stroke();
    } else {
      grad.addColorStop(0, '#fffef5');
      grad.addColorStop(0.5, '#f0e8c8');
      grad.addColorStop(1, '#d4c8a0');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();

      // Outer ring
      ctx.strokeStyle = isRed ? '#c04040' : '#3a3028';
      ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.stroke();

      // Inner ring
      ctx.strokeStyle = isRed ? '#c04040' : '#3a3028';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(x, y, radius * 0.78, 0, Math.PI * 2); ctx.stroke();

      // Character (system fonts first for mobile readability)
      ctx.fillStyle = isRed ? '#b02020' : '#2a2018';
      ctx.font = 'bold ' + (radius * 1.2) + 'px ' + BRUSH;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var name = (PIECE_NAMES[piece.type] || {})[piece.side] || piece.type;
      ctx.fillText(name, x, y + 1.5);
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
      stopAllAnims();
      return;
    }
    var ts = typeof now === 'number' ? now : nowMs();
    if (isReduced()) {
      stopAllAnims();
      drawFrame(ts);
      return;
    }
    if (_pickupAnim && ts - _pickupAnim.start >= _pickupAnim.dur) {
      _pickupAnim = null;
    }
    if (_activeMove && ts - _activeMove.start >= _activeMove.dur) {
      var landTs = _activeMove.start + _activeMove.dur;
      if (_activeMove.capture) {
        var capPiece = _activeMove.capture.piece;
        var capDur = (capPiece && capPiece.wasHidden) ? CAP_REVEAL_DUR : CAP_DUR;
        _capAnims.push({
          row: _activeMove.capture.row,
          col: _activeMove.capture.col,
          piece: capPiece,
          start: landTs,
          dur: capDur,
        });
      }
      if (_activeMove.revealPiece) {
        _flipAnims.push({
          row: _activeMove.toRow,
          col: _activeMove.toCol,
          fromPiece: { type: '?', side: _activeMove.revealPiece.side, hidden: true },
          toPiece: _activeMove.revealPiece,
          start: landTs,
          dur: FLIP_DUR,
        });
      }
      _lastMovePulse = {
        row: _activeMove.toRow,
        col: _activeMove.toCol,
        start: landTs,
        dur: PULSE_DUR,
      };
      _activeMove = null;
    }
    _capAnims = _capAnims.filter(function(ca) { return ts - ca.start < ca.dur; });
    _flipAnims = _flipAnims.filter(function(fa) { return ts - fa.start < fa.dur; });
    if (_lastMovePulse && ts - _lastMovePulse.start >= _lastMovePulse.dur) {
      _lastMovePulse = null;
    }
    drawFrame(ts);
    ensureTick();
  }

  function copyPiece(cell) {
    if (!cell) return null;
    var p = { type: cell.type, side: cell.side };
    if (cell.hidden) p.hidden = true;
    if (cell.moveType) p.moveType = cell.moveType;
    if (cell.revealed) p.revealed = true;
    if (cell.wasHidden) p.wasHidden = true;
    return p;
  }

  function boardsEqual(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var pa = a[r][c], pb = b[r][c];
        if (!pa && !pb) continue;
        if (!pa || !pb || pa.type !== pb.type || pa.side !== pb.side || !!pa.hidden !== !!pb.hidden || pa.moveType !== pb.moveType) return false;
      }
    }
    return true;
  }

  function buildMoveSpec(prev, curr, lastMv) {
    if (lastMv) {
      var fr = lastMv.fromRow !== undefined ? lastMv.fromRow : (lastMv.from && lastMv.from.row);
      var fc = lastMv.fromCol !== undefined ? lastMv.fromCol : (lastMv.from && lastMv.from.col);
      var tr = lastMv.toRow !== undefined ? lastMv.toRow : (lastMv.to && lastMv.to.row);
      var tc = lastMv.toCol !== undefined ? lastMv.toCol : (lastMv.to && lastMv.to.col);
      if (Number.isInteger(fr) && Number.isInteger(fc) && Number.isInteger(tr) && Number.isInteger(tc)) {
        var mover = prev[fr] && prev[fr][fc];
        if (mover) {
          var cap = prev[tr] && prev[tr][tc] ? { row: tr, col: tc, piece: copyPiece(prev[tr][tc]) } : null;
          return { fromRow: fr, fromCol: fc, toRow: tr, toCol: tc, piece: copyPiece(mover), capture: cap };
        }
      }
    }
    var movedFrom = null, movedTo = null, capturedPiece = null;
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var prevP = prev[r][c];
        var currP = curr[r][c];
        if (prevP && !currP) {
          if (!movedFrom) movedFrom = { row: r, col: c, piece: copyPiece(prevP) };
        }
        if (!prevP && currP) {
          movedTo = { row: r, col: c };
        }
        if (prevP && currP && (prevP.type !== currP.type || prevP.side !== currP.side || !!prevP.hidden !== !!currP.hidden)) {
          movedTo = { row: r, col: c };
          capturedPiece = copyPiece(prevP);
        }
      }
    }
    if (movedFrom && movedTo) {
      return {
        fromRow: movedFrom.row, fromCol: movedFrom.col,
        toRow: movedTo.row, toCol: movedTo.col,
        piece: movedFrom.piece,
        capture: capturedPiece ? { row: movedTo.row, col: movedTo.col, piece: capturedPiece } : null,
      };
    }
    return null;
  }

  function cloneBoard(board) {
    return board.map(function(row) {
      return row.map(function(cell) { return copyPiece(cell); });
    });
  }

  // ---- Main draw ----

  function drawFrame(now) {
    var state = window._ccState;
    if (!state || !canvas) return;
    var ts = typeof now === 'number' ? now : nowMs();

    var dpr = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
    var boardH = cs * (ROWS - 1);

    // === Board background (wood gradient — warm, bright) ===
    var bgGrad = ctx.createLinearGradient(0, 0, W, boardH + margin * 2);
    bgGrad.addColorStop(0, '#f2da90'); bgGrad.addColorStop(0.5, '#ebcc70'); bgGrad.addColorStop(1, '#e2bc50');
    ctx.fillStyle = bgGrad;
    ctx.beginPath(); rrect(ctx, margin - 16, margin - 16, cs * (COLS - 1) + 32, boardH + 32, 10); ctx.fill();

    // Inner border
    ctx.fillStyle = '#dac080';
    ctx.beginPath(); rrect(ctx, margin - 8, margin - 8, cs * (COLS - 1) + 16, boardH + 16, 6); ctx.fill();

    // Wood grain lines (subtle)
    ctx.strokeStyle = 'rgba(139,90,20,0.06)'; ctx.lineWidth = 1;
    for (var i = 0; i < 12; i++) {
      var gy = margin + boardH * (i / 11); ctx.beginPath();
      ctx.moveTo(margin - 8, gy); ctx.lineTo(margin + cs * (COLS - 1) + 8, gy + Math.sin(gy * 0.1) * 8); ctx.stroke();
    }

    // === Grid lines (warm brown) ===
    ctx.strokeStyle = '#8b6b4a'; ctx.lineWidth = 1.5;
    var riverTop = margin + 4 * cs, riverBot = margin + 5 * cs;

    // Horizontals
    for (var r = 0; r < ROWS; r++) {
      ctx.beginPath(); ctx.moveTo(margin, margin + r * cs);
      ctx.lineTo(margin + (COLS - 1) * cs, margin + r * cs); ctx.stroke();
    }
    // Verticals
    for (var c = 0; c < COLS; c++) {
      var vx = margin + c * cs;
      if (c === 0 || c === COLS - 1) {
        ctx.beginPath(); ctx.moveTo(vx, margin); ctx.lineTo(vx, margin + boardH); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(vx, margin); ctx.lineTo(vx, riverTop); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(vx, riverBot); ctx.lineTo(vx, margin + boardH); ctx.stroke();
      }
    }

    // Palace diagonals
    var drawPalace = function(tr) {
      ctx.beginPath(); ctx.moveTo(margin + 3 * cs, margin + tr * cs); ctx.lineTo(margin + 5 * cs, margin + (tr + 2) * cs); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(margin + 5 * cs, margin + tr * cs); ctx.lineTo(margin + 3 * cs, margin + (tr + 2) * cs); ctx.stroke();
    };
    drawPalace(0); drawPalace(7);

    // River text
    ctx.fillStyle = '#6b5040'; ctx.font = 'bold ' + (cs * 0.46) + 'px ' + BRUSH;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var riverC1 = toScreen(4.5, 1.6);
    var riverC2 = toScreen(4.5, 6.4);
    ctx.fillText(RIVER[0], margin + riverC1.col * cs, margin + riverC1.row * cs);
    ctx.fillText(RIVER[1], margin + riverC2.col * cs, margin + riverC2.row * cs);

    // === Last move highlight ===
    var mh = state.moveHistory || [];
    var lastMv = mh.length > 0 ? mh[mh.length - 1] : _derivedLastMove;
    if (lastMv) {
      var fr = lastMv.fromRow !== undefined ? lastMv.fromRow : (lastMv.from && lastMv.from.row);
      var fc = lastMv.fromCol !== undefined ? lastMv.fromCol : (lastMv.from && lastMv.from.col);
      var tr = lastMv.toRow !== undefined ? lastMv.toRow : (lastMv.to && lastMv.to.row);
      var tc = lastMv.toCol !== undefined ? lastMv.toCol : (lastMv.to && lastMv.to.col);
      if (Number.isInteger(fr) && Number.isInteger(fc) && Number.isInteger(tr) && Number.isInteger(tc)) {
        var fSc = toScreen(fr, fc);
        var tSc = toScreen(tr, tc);
        drawLastMoveSquare(margin + fSc.col * cs, margin + fSc.row * cs, false);
        drawLastMoveSquare(margin + tSc.col * cs, margin + tSc.row * cs, true);
      }
    }

    // === Valid move indicators ===
    var legalMoves = state.legalMoves || [];
    if (selRow >= 0 && selCol >= 0 && !_activeMove) {
      for (var mi = 0; mi < legalMoves.length; mi++) {
        var m = legalMoves[mi];
        if (m.fromRow === selRow && m.fromCol === selCol) {
          var msc = toScreen(m.toRow, m.toCol);
          var mx = margin + msc.col * cs;
          var my = margin + msc.row * cs;
          var targetPiece = state.board[m.toRow][m.toCol];

          if (targetPiece) {
            // Capture indicator: dashed red ring
            ctx.strokeStyle = 'rgba(220, 60, 40, 0.65)'; ctx.lineWidth = 2.5;
            ctx.setLineDash([3, 2]);
            ctx.beginPath(); ctx.arc(mx, my, cs * 0.42 + 3, 0, Math.PI * 2); ctx.stroke();
            ctx.setLineDash([]);
          } else {
            // Empty square: green dot
            ctx.fillStyle = 'rgba(80, 150, 80, 0.45)';
            ctx.beginPath(); ctx.arc(mx, my, cs * 0.13, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(80, 150, 80, 0.6)'; ctx.lineWidth = 1.3;
            ctx.beginPath(); ctx.arc(mx, my, cs * 0.13, 0, Math.PI * 2); ctx.stroke();
          }
        }
      }
    }

    var activeSpec = _activeMove || _pendingSelfMove;

    // Captured pieces shrinking & fading out after the mover lands; drawn first so it fades underneath the mover
    for (var cai = 0; cai < _capAnims.length; cai++) {
      var ca = _capAnims[cai];
      var cp = Math.max(0, Math.min(1, (ts - ca.start) / ca.dur));
      if (cp >= 1) continue;
      var ce = 1 - Math.pow(1 - cp, 2);
      var caSc = toScreen(ca.row, ca.col);
      var caRevealed = !!(ca.piece && ca.piece.wasHidden);
      var caScale = caRevealed ? (1.06 - 0.55 * ce) : (1 - 0.65 * ce);
      var caAlpha = caRevealed ? (cp < 0.55 ? 1 : 1 - (cp - 0.55) / 0.45) : (0.9 * (1 - cp));
      drawPiece(margin + caSc.col * cs, margin + caSc.row * cs, ca.piece, ca.piece.side === 0, false, caScale, 2.5, caAlpha);
    }

    // === Pieces ===
    for (var rr = 0; rr < ROWS; rr++) {
      for (var cc = 0; cc < COLS; cc++) {
        var piece = state.board[rr][cc];
        if (!piece) continue;

        if (_pickupAnim && rr === _pickupAnim.row && cc === _pickupAnim.col) continue;
        if (activeSpec && ((rr === activeSpec.fromRow && cc === activeSpec.fromCol) ||
            (rr === activeSpec.toRow && cc === activeSpec.toCol))) continue;
        var isFlipping = false;
        for (var fci = 0; fci < _flipAnims.length; fci++) {
          if (_flipAnims[fci].row === rr && _flipAnims[fci].col === cc) { isFlipping = true; break; }
        }
        if (isFlipping) continue;

        var psc = toScreen(rr, cc);
        var px = margin + psc.col * cs, py = margin + psc.row * cs;
        var isRed = piece.side === 0;
        var isSel = selRow === rr && selCol === cc && !_activeMove;
        drawPiece(px, py, piece, isRed, isSel, isSel ? 1.08 : 1.0, isSel ? 8 : 2.5);
      }
    }

    // Reveal flip animations (face-down back turns over to real face)
    for (var fai = 0; fai < _flipAnims.length; fai++) {
      var fa = _flipAnims[fai];
      var fp = Math.max(0, Math.min(1, (ts - fa.start) / fa.dur));
      if (fp >= 1) continue;
      var faSc = toScreen(fa.row, fa.col);
      var fx = margin + faSc.col * cs, fy = margin + faSc.row * cs;
      var flipCos = Math.cos(fp * Math.PI);
      var scaleX = Math.max(0.05, Math.abs(flipCos));
      var showPiece = fp < 0.5 ? fa.fromPiece : fa.toPiece;
      var lift = 1.0 + 0.08 * Math.sin(fp * Math.PI);
      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(scaleX, 1);
      drawPiece(0, 0, showPiece, showPiece.side === 0, false, lift, 2.5 + 4 * Math.sin(fp * Math.PI));
      ctx.restore();
    }

    // Captured piece still waiting for mover to arrive
    if (activeSpec && activeSpec.capture) {
      var capSc = toScreen(activeSpec.capture.row, activeSpec.capture.col);
      var capP = activeSpec.capture.piece;
      drawPiece(margin + capSc.col * cs, margin + capSc.row * cs, capP, capP.side === 0, false, 1.0, 2.5);
    }

    // Last move one-shot pulse ring
    if (_lastMovePulse) {
      var lpElapsed = ts - _lastMovePulse.start;
      if (lpElapsed >= 0 && lpElapsed < _lastMovePulse.dur) {
        var lpP = lpElapsed / _lastMovePulse.dur;
        var lpE = 1 - Math.pow(1 - lpP, 2);
        var lpSc = toScreen(_lastMovePulse.row, _lastMovePulse.col);
        ctx.save();
        ctx.strokeStyle = 'rgba(235, 185, 50, ' + (0.78 * (1 - lpP)).toFixed(3) + ')';
        ctx.lineWidth = Math.max(2, cs * 0.06) * (1 - 0.35 * lpP);
        ctx.beginPath();
        ctx.arc(margin + lpSc.col * cs, margin + lpSc.row * cs, cs * (0.42 + 0.22 * lpE), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // === Animation overlay ===
    if (_pickupAnim) {
      var pPiece = state.board[_pickupAnim.row] && state.board[_pickupAnim.row][_pickupAnim.col];
      if (pPiece) {
        var pt = Math.max(0, Math.min(1, (ts - _pickupAnim.start) / _pickupAnim.dur));
        var pe = 1 - Math.pow(1 - pt, 3);
        var psc2 = toScreen(_pickupAnim.row, _pickupAnim.col);
        drawPiece(margin + psc2.col * cs, margin + psc2.row * cs, pPiece, pPiece.side === 0, true,
          1.0 + 0.08 * pe, 2.5 + 5.5 * pe);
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
        drawPiece(cx, cy, srcPiece, srcPiece.side === 0, false, mScale, mShadow);
      }
    } else if (_pendingSelfMove) {
      var smSc = toScreen(_pendingSelfMove.toRow, _pendingSelfMove.toCol);
      drawPiece(margin + smSc.col * cs, margin + smSc.row * cs, _pendingSelfMove.piece, _pendingSelfMove.piece.side === 0, false, 1.0, 2.5);
    }

    // === Check ring ===
    if (checkRing) {
      var crSc = toScreen(checkRing.row, checkRing.col);
      var ringOn = window.drawCheckRing(ctx, { x: margin + crSc.col * cs, y: margin + crSc.row * cs, r: cs, start: checkRing.start }, ts);
      if (!ringOn) {
        checkRing = null;
      }
    }
  }

  // ---- Renderer registration ----

  window.gameRenderers.set('chinesechess', {
    hintSpots: function(move) {
      var at = [move.from, move.to].map(function(p) { var s = toScreen(p.row, p.col); return { x: margin + s.col * cs, y: margin + s.row * cs, w: cs, h: cs }; });
      return { canvas: canvas, width: W, at: at };
    },
    init: function(container) {
      canvas = document.createElement('canvas');
      canvas.id = 'ccCanvas';
      canvas.style.cssText = 'width:100%;display:block;border-radius:16px;touch-action:manipulation;';
      if (canvas.setAttribute) {
        var _ccInfo = window.gameCatalog && window.gameCatalog.byId ? window.gameCatalog.byId('chinesechess') : null;
        var _ccLang = window.__ACTIVE_LANG === 'en' ? 'en' : 'zh';
        var _ccCat = window.__LANG && window.__LANG[_ccLang] && window.__LANG[_ccLang].catalog && window.__LANG[_ccLang].catalog.chinesechess;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', (_ccInfo && _ccInfo.name) || (_ccCat && _ccCat.name) || (_ccLang === 'en' ? 'Chinese Chess' : '中国象棋'));
      }
      container.appendChild(canvas);
      ctx = canvas.getContext('2d');

      // Reset state on init (e.g. game restart)
      stopAllAnims();
      selRow = -1; selCol = -1;
      _playerIndex = null;
      prevBoard = null;
      _derivedLastMove = null;
      _pendingSelfMove = null;
      prevMoveLen = null;

      var resize = function() {
        // 9×10 board: size from whichever of width/height runs out first; margin leaves room for edge pieces
        var fit = window.boardFit(container);
        cs = Math.min((fit.w - 8) / (COLS - 1 + 1.1), (fit.h - 12) / (ROWS - 1 + 1.1), 100);
        cs = Math.max(cs, 24);
        margin = cs * 0.55 + 4;
        W = margin * 2 + cs * (COLS - 1);
        var dpr = window.devicePixelRatio || 1;
        var H = margin * 2 + cs * (ROWS - 1) + 4;
        canvas.width = W * dpr; canvas.height = H * dpr;
        canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.scale(dpr, dpr);
        // Animations are stored as squares + start time, so they carry on at the new size
        if (window._ccState) {
          if (window._ccState.board) prevBoard = cloneBoard(window._ccState.board);
          prevMoveLen = (window._ccState.moveHistory || []).length;
          drawFrame(nowMs());
        }
      };
      resize(); if (window._ccResize) window.removeEventListener('resize', window._ccResize); window._ccResize = resize; window.addEventListener('resize', resize);
      // A canvas does not repaint by itself when its font arrives
      if (document.fonts && document.fonts.load) {
        document.fonts.load('bold 40px ' + BRUSH, TRAD ? '帥將俥車傌馬炮砲相象仕士兵卒楚河漢界' : '帅').then(function() {
          if (window._ccState && document.body.contains(canvas)) drawFrame(nowMs());
        }, function() {});
      }

      canvas.addEventListener('click', function(e) {
        var rect = canvas.getBoundingClientRect();
        var x = (e.clientX - rect.left) * (W / rect.width);
        var y = (e.clientY - rect.top) * (W / rect.width);
        var sCol = Math.round((x - margin) / cs);
        var sRow = Math.round((y - margin) / cs);
        if (sCol < 0 || sCol >= COLS || sRow < 0 || sRow >= ROWS) { clearSelectionAndRedraw(); return; }
        var bc = toBoard(sRow, sCol);
        var row = bc.row, col = bc.col;
        var state = window._ccState;
        var pi = currentPlayerIndex();
        if (!state || state.winner != null) return;
        if (state.currentPlayer !== pi) { clearSelectionAndRedraw(); return; }

        if (selRow >= 0 && selCol >= 0) {
          // A piece is already selected
          var clickedPiece = state.board[row][col];

          // BUGFIX: clicking own piece → re-select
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

          // Check if legal move
          var legalMoves = state.legalMoves || [];
          var isValid = false;
          for (var mi = 0; mi < legalMoves.length; mi++) {
            var m = legalMoves[mi];
            if (m.fromRow === selRow && m.fromCol === selCol && m.toRow === row && m.toCol === col) {
              isValid = true;
              break;
            }
          }
          if (!isValid) {
            clearSelectionAndRedraw();
            return;
          }

          // Valid move: start move animation then send
          var movingPiece = state.board[selRow][selCol];
          var captured = state.board[row][col];
          var fromRow = selRow, fromCol = selCol;
          selRow = -1; selCol = -1;
          if (!isReduced() && movingPiece) {
            stopAnimLoop();
            var mCopy = copyPiece(movingPiece);
            var cap = captured ? { row: row, col: col, piece: copyPiece(captured) } : null;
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
          // No piece selected: try to select one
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
      window._ccState = state;
      _playerIndex = playerIndex;
      if (!canvas || !state || !state.board) return;

      var mh = state.moveHistory || [];
      var ts = nowMs();
      var reduced = isReduced();
      var isFirst = prevMoveLen === null || !prevBoard;
      var isUndoOrReset = !isFirst && (mh.length < prevMoveLen || (mh.length === 0 && prevMoveLen > 0));
      var isJump = !isFirst && (mh.length - prevMoveLen > 1);
      var isSingleMove = !isFirst && mh.length === prevMoveLen + 1;
      var lastMv = mh.length > 0 ? mh[mh.length - 1] : null;

      if (isUndoOrReset || isJump) _derivedLastMove = null;

      if (isSingleMove && state.winner == null && lastMv && lastMv.check) {
        var checkedSide = state.currentPlayer;
        var cpObj = (window.gamePlayers || [])[checkedSide];
        var who = checkedSide === playerIndex ? _t('mp_you') : (cpObj ? cpObj.name : _t('xq_waiting'));
        if (window.Motion && window.Motion.announce) {
          window.Motion.announce(_t('xq_check'), { icon: PIECE_NAMES.K[checkedSide], sub: _tf('xq_in_check', who), tone: 'warn' });
        }
        if (!reduced) {
          var king = window.findKingCell(state.board, checkedSide);
          if (king) checkRing = { row: king.row, col: king.col, start: ts };
        }
      }

      var confirmedSelf = false;
      if (_pendingSelfMove && isSingleMove && mh.length === _pendingSelfMove.expectedLen && lastMv) {
        var lfr = lastMv.fromRow !== undefined ? lastMv.fromRow : (lastMv.from && lastMv.from.row);
        var lfc = lastMv.fromCol !== undefined ? lastMv.fromCol : (lastMv.from && lastMv.from.col);
        var ltr = lastMv.toRow !== undefined ? lastMv.toRow : (lastMv.to && lastMv.to.row);
        var ltc = lastMv.toCol !== undefined ? lastMv.toCol : (lastMv.to && lastMv.to.col);
        if (lfr === _pendingSelfMove.fromRow && lfc === _pendingSelfMove.fromCol &&
            ltr === _pendingSelfMove.toRow && ltc === _pendingSelfMove.toCol) {
          confirmedSelf = true;
          _pendingSelfMove = null;
        }
      }

      if (reduced || isFirst || isUndoOrReset || isJump) {
        _pendingSelfMove = null;
        if (reduced || isUndoOrReset || isJump) stopAllAnims();
      } else if (confirmedSelf) {
        // Attach revealed piece info for the capturer and/or flip animation when server confirms our own move
        if (lastMv && lastMv.captured && lastMv.captured.wasHidden && lastMv.captured.type !== '?') {
          var revealedCap = copyPiece(lastMv.captured);
          if (_activeMove && _activeMove.capture) {
            _activeMove.capture.piece = revealedCap;
          } else if (_capAnims.length > 0) {
            var lastCapAnim = _capAnims[_capAnims.length - 1];
            lastCapAnim.piece = revealedCap;
            lastCapAnim.dur = CAP_REVEAL_DUR;
          }
        }
        if (lastMv && lastMv.piece && lastMv.piece.wasHidden) {
          var lfr2 = lastMv.toRow !== undefined ? lastMv.toRow : (lastMv.to && lastMv.to.row);
          var lfc2 = lastMv.toCol !== undefined ? lastMv.toCol : (lastMv.to && lastMv.to.col);
          var revealedMover = (state.board[lfr2] && state.board[lfr2][lfc2]) ? copyPiece(state.board[lfr2][lfc2]) : copyPiece(lastMv.piece);
          if (revealedMover && !revealedMover.hidden) {
            if (_activeMove) {
              _activeMove.revealPiece = revealedMover;
            } else {
              _flipAnims.push({
                row: lfr2,
                col: lfc2,
                fromPiece: { type: '?', side: revealedMover.side, hidden: true },
                toPiece: revealedMover,
                start: ts,
                dur: FLIP_DUR,
              });
            }
          }
        }
      } else if (isSingleMove) {
        _pendingSelfMove = null;
        var spec = buildMoveSpec(prevBoard, state.board, lastMv);
        if (spec) {
          stopAnimLoop();
          _derivedLastMove = { fromRow: spec.fromRow, fromCol: spec.fromCol, toRow: spec.toRow, toCol: spec.toCol };
          var oppReveal = null;
          if (lastMv && lastMv.piece && lastMv.piece.wasHidden) {
            var destPiece = state.board[spec.toRow] && state.board[spec.toRow][spec.toCol];
            if (destPiece && !destPiece.hidden) oppReveal = copyPiece(destPiece);
          }
          _activeMove = {
            fromRow: spec.fromRow, fromCol: spec.fromCol,
            toRow: spec.toRow, toCol: spec.toCol,
            piece: spec.piece,
            capture: spec.capture,
            revealPiece: oppReveal,
            start: ts,
            dur: MOVE_DUR,
          };
        }
      } else if (!boardsEqual(prevBoard, state.board)) {
        _pendingSelfMove = null;
        stopAllAnims();
      }

      prevMoveLen = mh.length;
      prevBoard = cloneBoard(state.board);

      drawFrame(ts);
      if (!reduced) ensureTick();
    }
  });

  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r); ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r); ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r); ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r); ctx.closePath();
  }
})();
