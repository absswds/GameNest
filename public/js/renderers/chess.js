// Chess renderer — drawn piece silhouettes + pickup/move animations + promotion UI
(function() {
  window.gameRenderers = window.gameRenderers || new Map();
  var ROWS = 8, COLS = 8;

  // Our own piece shapes (SVG path data) in a 100 x 100 box, standing on y = 89.
  // body = outline to fill, line = detail strokes, dot = the knight's eye.
  var BASE = 'M33 70H67C70 70 72 72 72.5 75L77 83C78.5 86.5 76.5 89 73 89H27C23.5 89 21.5 86.5 23 83L27.5 75C28 72 30 70 33 70Z';
  var ART = {
    P: { body: ['M50 19A13.5 13.5 0 0 1 58.6 43C61 43.6 63 45 63 47.2C63 49 61.6 50 59.8 50H57.5C58.2 58.5 61 64.5 66 70H34C39 64.5 41.8 58.5 42.5 50H40.2C38.4 50 37 49 37 47.2C37 45 39 43.6 41.4 43A13.5 13.5 0 0 1 50 19Z'], line: ['M41 50H59'] },
    R: { body: ['M29 17C29 15.5 30 15 31 15H38C39.2 15 40 15.8 40 17V22H45.5V17C45.5 15.8 46.3 15 47.5 15H52.5C53.7 15 54.5 15.8 54.5 17V22H60V17C60 15.8 60.8 15 62 15H69C70 15 71 15.5 71 17V31C71 35 68.5 37.5 64.5 39L67 70H33L35.5 39C31.5 37.5 29 35 29 31Z'], line: ['M36 39H64', 'M34.5 62H65.5'] },
    N: { body: ['M69 70H30C29 60 34.5 54.5 42 49.5C45 47.5 46.5 45.5 47 43C43.5 45.5 39.5 46 36.5 47.5C34 49 33.5 53 30 54.5C26 56 21 53.5 19.5 49.5C18.5 46.5 20 44.5 21.5 42C25 36 27.5 32.5 30.5 27.5C31.5 25.5 31.8 23.5 33.5 21.5L32.5 12.5C32.4 11 33.8 10.5 35 11.4L42 16.5L45.5 9.8C46.2 8.6 47.6 8.8 48.1 10L51 17C66 20.5 75.5 33 75.5 50C75.5 58 73 64 69 70Z'], line: ['M57 23C65.5 29 69 39 67.5 51'], dot: [39, 28.5, 2.6] },
    B: { body: ['M50 7A5 5 0 0 1 53.2 15.8C62 22 68.5 31.5 68.5 41C68.5 48 65 53 60.5 56C62 57 62.5 58 62.5 59.5C62.5 61.4 61.3 62.3 60 62.5C61.3 65.5 63.5 68 66.5 70H33.5C36.5 68 38.7 65.5 40 62.5C38.7 62.3 37.5 61.4 37.5 59.5C37.5 58 38 57 39.5 56C35 53 31.5 48 31.5 41C31.5 31.5 38 22 46.8 15.8A5 5 0 0 1 50 7Z'], line: ['M40 56H60', 'M57.5 24L49 38'] },
    Q: { body: ['M33 70C33.5 66 33 62.5 31 59L20.5 32A5 5 0 1 1 25.6 29.8L36 43.5L35 24.6A5 5 0 1 1 40.2 23.6L46 41L47.6 18.4A5 5 0 1 1 52.4 18.4L54 41L59.8 23.6A5 5 0 1 1 65 24.6L64 43.5L74.4 29.8A5 5 0 1 1 79.5 32L69 59C67 62.5 66.5 66 67 70Z'], line: ['M31.5 59C43 55.5 57 55.5 68.5 59'] },
    K: { body: ['M47 6H53C53.8 6 54.3 6.5 54.3 7.3V12H59C59.8 12 60.3 12.5 60.3 13.3V18C60.3 18.8 59.8 19.3 59 19.3H54.3V27C56.3 28.5 57.6 31 58 34C64.5 28.5 79 30.5 79 43.5C79 52 72 57 68 61.5C66.5 64 66.6 67 67 70H33C33.4 67 33.5 64 32 61.5C28 57 21 52 21 43.5C21 30.5 35.5 28.5 42 34C42.4 31 43.7 28.5 45.7 27V19.3H41C40.2 19.3 39.7 18.8 39.7 18V13.3C39.7 12.5 40.2 12 41 12H45.7V7.3C45.7 6.5 46.2 6 47 6Z'], line: ['M32.5 60.5C43 56.5 57 56.5 67.5 60.5', 'M50 35V56'] },
  };
  var artPaths = null; // Path2D versions, built on first draw

  function pathsFor(type) {
    if (!artPaths) {
      artPaths = {};
      Object.keys(ART).forEach(function(k) {
        artPaths[k] = {
          fill: ART[k].body.concat(BASE).map(function(d) { return new Path2D(d); }),
          line: ART[k].line.concat('M29 78H71').map(function(d) { return new Path2D(d); }),
          dot: ART[k].dot
        };
      });
    }
    return artPaths[type];
  }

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
  var _pickupAnim = null;     // { row, col, start, dur }
  var _activeMove = null;     // { movers: [{fromRow,fromCol,toRow,toCol,piece}], capture: {row,col,piece}|null, toRow, toCol, start, dur }
  var _capAnims = [];         // [{ row, col, piece, start, dur }]
  var _lastMovePulse = null;  // { row, col, start, dur }
  var _pendingSelfMove = null; // { fromRow, fromCol, toRow, toCol, movers, capture, expectedLen }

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
    return !!(_pickupAnim || _activeMove || _capAnims.length > 0 || _lastMovePulse || checkRing);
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

  // Promotion state
  var pendingPromotion = null; // { from, to, legalMoves }
  var promoPanelRect = null;

  function clearSelectionAndRedraw() {
    if (selRow === -1 && selCol === -1 && !_pickupAnim) return;
    _pickupAnim = null;
    selRow = -1; selCol = -1;
    drawFrame(nowMs());
  }

  // ---- Drawing helpers ----

  // lift 0 = standing on the square, 1 = held in the air
  function drawPiece(x, y, piece, scale, lift, size, alpha) {
    var isWhite = piece.side === 0;
    var art = pathsFor(piece.type);
    var box = (size || cs * 0.98) * (scale || 1);
    ctx.save();
    if (alpha != null && alpha < 1) ctx.globalAlpha = alpha;
    ctx.translate(x - box / 2, y - box / 2 - (lift || 0) * cs * 0.1);
    ctx.scale(box / 100, box / 100);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    ctx.fillStyle = 'rgba(45, 25, 8, ' + (0.26 - 0.1 * (lift || 0)) + ')';
    ctx.beginPath();
    ctx.ellipse(52 + 4 * (lift || 0), 89 + 11 * (lift || 0), 28, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    var body = ctx.createLinearGradient(20, 0, 82, 0);
    body.addColorStop(0, isWhite ? '#fffdf4' : '#6a5444');
    body.addColorStop(0.45, isWhite ? '#f6ecd4' : '#3c2c22');
    body.addColorStop(1, isWhite ? '#dcc79c' : '#1f1510');
    ctx.fillStyle = body;
    ctx.strokeStyle = isWhite ? '#5b4427' : '#140c07';
    ctx.lineWidth = 3.4;
    art.fill.forEach(function(p) { ctx.stroke(p); ctx.fill(p); });

    ctx.strokeStyle = isWhite ? 'rgba(91, 68, 39, 0.75)' : 'rgba(255, 232, 200, 0.46)';
    ctx.lineWidth = 2.6;
    art.line.forEach(function(p) { ctx.stroke(p); });
    if (art.dot) {
      ctx.fillStyle = isWhite ? '#5b4427' : '#f3dfc0';
      ctx.beginPath(); ctx.arc(art.dot[0], art.dot[1], art.dot[2], 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // ---- Animation loop ----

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
        _capAnims.push({
          row: _activeMove.capture.row,
          col: _activeMove.capture.col,
          piece: _activeMove.capture.piece,
          start: landTs,
          dur: CAP_DUR,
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
    if (_lastMovePulse && ts - _lastMovePulse.start >= _lastMovePulse.dur) {
      _lastMovePulse = null;
    }
    drawFrame(ts);
    if (pendingPromotion) drawPromotionUI();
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

  function buildMoveSpec(prev, curr, lastMv) {
    if (lastMv && lastMv.from && lastMv.to) {
      var fr = lastMv.from.row, fc = lastMv.from.col;
      var tr = lastMv.to.row, tc = lastMv.to.col;
      var moverPiece = prev[fr] && prev[fr][fc];
      if (moverPiece) {
        var movers = [{ fromRow: fr, fromCol: fc, toRow: tr, toCol: tc, piece: moverPiece }];
        var capture = null;
        if (moverPiece.type === 'K' && fr === tr && Math.abs(tc - fc) === 2) {
          var rfc = tc === 6 ? 7 : 0;
          var rtc = tc === 6 ? 5 : 3;
          var rook = prev[fr] && prev[fr][rfc];
          if (rook && rook.type === 'R' && rook.side === moverPiece.side) {
            movers.push({ fromRow: fr, fromCol: rfc, toRow: fr, toCol: rtc, piece: rook });
          }
        } else if (prev[tr] && prev[tr][tc]) {
          capture = { row: tr, col: tc, piece: prev[tr][tc] };
        } else if (moverPiece.type === 'P' && fc !== tc && prev[fr] && prev[fr][tc] && curr[fr] && !curr[fr][tc]) {
          capture = { row: fr, col: tc, piece: prev[fr][tc] };
        }
        return { movers: movers, capture: capture, toRow: tr, toCol: tc };
      }
    }
    // Fallback diff
    var disappeared = [];
    var appeared = [];
    var replaced = [];
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var prevP = prev[r][c];
        var currP = curr[r][c];
        if (prevP && !currP) disappeared.push({ row: r, col: c, piece: prevP });
        else if (!prevP && currP) appeared.push({ row: r, col: c, piece: currP });
        else if (prevP && currP && (prevP.type !== currP.type || prevP.side !== currP.side)) {
          replaced.push({ row: r, col: c, prev: prevP, curr: currP });
        }
      }
    }
    if (disappeared.length === 2 && appeared.length === 2 && replaced.length === 0) {
      var kingD = disappeared.find(function(d) { return d.piece.type === 'K'; });
      var rookD = disappeared.find(function(d) { return d.piece.type === 'R'; });
      var kingA = appeared.find(function(a) { return a.piece.type === 'K'; });
      var rookA = appeared.find(function(a) { return a.piece.type === 'R'; });
      if (kingD && rookD && kingA && rookA) {
        return {
          movers: [
            { fromRow: kingD.row, fromCol: kingD.col, toRow: kingA.row, toCol: kingA.col, piece: kingD.piece },
            { fromRow: rookD.row, fromCol: rookD.col, toRow: rookA.row, toCol: rookA.col, piece: rookD.piece },
          ],
          capture: null,
          toRow: kingA.row,
          toCol: kingA.col,
        };
      }
    }
    if (disappeared.length >= 1 && (appeared.length === 1 || replaced.length === 1)) {
      var dest = appeared.length === 1 ? appeared[0] : { row: replaced[0].row, col: replaced[0].col, piece: replaced[0].curr };
      var cap = replaced.length === 1 ? { row: replaced[0].row, col: replaced[0].col, piece: replaced[0].prev } : null;
      var src = null;
      for (var i = 0; i < disappeared.length; i++) {
        if (disappeared[i].piece.side === dest.piece.side && !src) src = disappeared[i];
        else if (!cap) cap = { row: disappeared[i].row, col: disappeared[i].col, piece: disappeared[i].piece };
      }
      if (src) {
        return {
          movers: [{ fromRow: src.row, fromCol: src.col, toRow: dest.row, toCol: dest.col, piece: src.piece }],
          capture: cap,
          toRow: dest.row,
          toCol: dest.col,
        };
      }
    }
    return null;
  }

  function cloneBoard(board) {
    if (!board) return null;
    return board.map(function(row) {
      return row.map(function(cell) { return cell ? { type: cell.type, side: cell.side } : null; });
    });
  }

  // ---- Promotion UI ----

  function showPromotionOverlay(from, to, legalMoves) {
    pendingPromotion = { from: from, to: to, legalMoves: legalMoves };
    drawPromotionUI();
  }

  function drawPromotionUI() {
    if (!pendingPromotion || !ctx) return;
    var state = window._chState;
    if (!state) return;

    var pi = currentPlayerIndex();
    var isWhite = pi === 0;
    var options = ['Q', 'R', 'B', 'N'];

    // Semi-transparent overlay
    var dpr = window.devicePixelRatio || 1;
    var boardH = cs * (ROWS - 1);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(0, 0, W, margin * 2 + boardH + 50);

    // Promotion panel
    var btnSize = cs * 0.75;
    var panelW = cs * 4.5;
    var panelH = Math.max(cs * 1.4, 28 + btnSize + 10);
    var px = (W - panelW) / 2;
    var py = (margin * 2 + boardH - panelH) / 2;
    promoPanelRect = { x: px, y: py, w: panelW, h: panelH };

    ctx.fillStyle = '#f8f0e0';
    ctx.strokeStyle = '#8a7a50';
    ctx.lineWidth = 2;
    ctx.beginPath();
    rrect(ctx, px, py, panelW, panelH, 10);
    ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#3a3028';
    ctx.font = 'bold 14px system-ui,-apple-system,sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText(window._t('ch_promote'), W / 2, py + 6);

    var gap = (panelW - 4 * btnSize) / 5;
    var btnY = py + 28;

    for (var i = 0; i < 4; i++) {
      var bx = px + gap + i * (btnSize + gap);
      // Button background
      ctx.fillStyle = '#e8dcc8';
      ctx.strokeStyle = '#a09070';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      rrect(ctx, bx, btnY, btnSize, btnSize, 8);
      ctx.fill(); ctx.stroke();
      drawPiece(bx + btnSize / 2, btnY + btnSize / 2, { type: options[i], side: isWhite ? 0 : 1 }, 1, 0, btnSize * 0.9);
    }

    // Store button positions for click detection
    window._promoButtons = [];
    for (var j = 0; j < 4; j++) {
      var bbx = px + gap + j * (btnSize + gap);
      window._promoButtons.push({
        x: bbx, y: btnY, w: btnSize, h: btnSize,
        promote: options[j],
      });
    }
  }

  function handlePromotionClick(x, y) {
    if (!pendingPromotion || !window._promoButtons) return false;
    for (var i = 0; i < window._promoButtons.length; i++) {
      var b = window._promoButtons[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        var promo = pendingPromotion;
        pendingPromotion = null;
        window._promoButtons = null;
        promoPanelRect = null;
        var st = window._chState;
        var mhLen = st && st.moveHistory ? st.moveHistory.length : 0;
        var srcP = st && st.board && st.board[promo.from.row] && st.board[promo.from.row][promo.from.col];
        var capP = st && st.board && st.board[promo.to.row] && st.board[promo.to.row][promo.to.col];
        selRow = -1; selCol = -1;
        if (!isReduced() && srcP) {
          stopAnimLoop();
          var ts = nowMs();
          var movers = [{ fromRow: promo.from.row, fromCol: promo.from.col, toRow: promo.to.row, toCol: promo.to.col, piece: { type: srcP.type, side: srcP.side } }];
          var cap = capP ? { row: promo.to.row, col: promo.to.col, piece: { type: capP.type, side: capP.side } } : null;
          _activeMove = { movers: movers, capture: cap, toRow: promo.to.row, toCol: promo.to.col, start: ts, dur: MOVE_DUR };
          _pendingSelfMove = { fromRow: promo.from.row, fromCol: promo.from.col, toRow: promo.to.row, toCol: promo.to.col, movers: movers, capture: cap, expectedLen: mhLen + 1 };
          dropIfRefused(_pendingSelfMove);
          drawFrame(ts);
          ensureTick();
        } else {
          drawFrame(nowMs());
        }
        window.makeGameMove({
          from: promo.from,
          to: promo.to,
          promote: b.promote,
        });
        return true;
      }
    }
    if (!promoPanelRect || x < promoPanelRect.x || x > promoPanelRect.x + promoPanelRect.w ||
        y < promoPanelRect.y || y > promoPanelRect.y + promoPanelRect.h) {
      pendingPromotion = null;
      window._promoButtons = null;
      promoPanelRect = null;
      selRow = -1; selCol = -1;
      stopAnimLoop();
      drawFrame(null);
    }
    return true;
  }

  // ---- Main draw ----

  function drawFrame(now) {
    var state = window._chState;
    if (!state || !canvas) return;
    var ts = typeof now === 'number' ? now : nowMs();

    var dpr = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
    var boardH = cs * (ROWS - 1);

    // === Board background ===
    ctx.fillStyle = '#ecd6b0';
    ctx.fillRect(margin - 10, margin - 10, cs * (COLS - 1) + 20, boardH + 20);

    // === Checkered squares ===
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var sc = toScreen(r, c);
        var x = margin + sc.col * cs - cs / 2;
        var y = margin + sc.row * cs - cs / 2;
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f0dcb8' : '#b3855d';
        ctx.fillRect(x, y, cs, cs);
      }
    }

    // === Last move highlight ===
    var mh = state.moveHistory || [];
    var lastMv = mh.length > 0 ? mh[mh.length - 1] : _derivedLastMove;
    if (lastMv && lastMv.from && lastMv.to) {
      var lFrom = toScreen(lastMv.from.row, lastMv.from.col);
      var lTo = toScreen(lastMv.to.row, lastMv.to.col);
      ctx.fillStyle = 'rgba(235, 195, 70, 0.30)';
      ctx.fillRect(margin + lFrom.col * cs - cs / 2, margin + lFrom.row * cs - cs / 2, cs, cs);
      ctx.fillStyle = 'rgba(235, 195, 70, 0.44)';
      ctx.fillRect(margin + lTo.col * cs - cs / 2, margin + lTo.row * cs - cs / 2, cs, cs);
    }

    // Board border
    ctx.strokeStyle = '#7a5a3a'; ctx.lineWidth = 2;
    ctx.strokeRect(margin - cs / 2 - 1, margin - cs / 2 - 1, cs * COLS + 2, cs * ROWS + 2);

    // === Rank/file labels, in the corners of the edge squares ===
    ctx.font = '700 ' + Math.max(8, Math.round(cs * 0.19)) + 'px system-ui,-apple-system,sans-serif';
    var pad = cs * 0.06;
    for (var li = 0; li < 8; li++) {
      var file = toBoard(7, li), rank = toBoard(li, 0);
      ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = (file.row + file.col) % 2 === 0 ? '#9a6f49' : '#f0dcb8';
      ctx.fillText('abcdefgh'[file.col], margin + li * cs + cs / 2 - pad, margin + boardH + cs / 2 - pad);
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillStyle = (rank.row + rank.col) % 2 === 0 ? '#9a6f49' : '#f0dcb8';
      ctx.fillText(String(8 - rank.row), margin - cs / 2 + pad, margin + li * cs - cs / 2 + pad);
    }
    ctx.textBaseline = 'middle';

    // === Selected square ===
    if (selRow >= 0 && selCol >= 0 && !_activeMove) {
      var selSc = toScreen(selRow, selCol);
      ctx.fillStyle = 'rgba(246, 200, 70, 0.62)';
      ctx.fillRect(margin + selSc.col * cs - cs / 2, margin + selSc.row * cs - cs / 2, cs, cs);
    }

    // === Valid move indicators ===
    var legalMoves = state.legalMoves || [];
    if (selRow >= 0 && selCol >= 0 && !_activeMove && !pendingPromotion) {
      for (var mi = 0; mi < legalMoves.length; mi++) {
        var m = legalMoves[mi];
        if (m.from.row === selRow && m.from.col === selCol) {
          var msc = toScreen(m.to.row, m.to.col);
          var mx = margin + msc.col * cs;
          var my = margin + msc.row * cs;
          var targetPiece = state.board[m.to.row][m.to.col];

          if (targetPiece) {
            ctx.strokeStyle = 'rgba(220, 60, 40, 0.65)'; ctx.lineWidth = 2.5;
            ctx.setLineDash([3, 2]);
            ctx.beginPath(); ctx.arc(mx, my, cs * 0.46, 0, Math.PI * 2); ctx.stroke();
            ctx.setLineDash([]);
          } else {
            ctx.fillStyle = 'rgba(80, 150, 80, 0.45)';
            ctx.beginPath(); ctx.arc(mx, my, cs * 0.13, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(80, 150, 80, 0.6)'; ctx.lineWidth = 1.3;
            ctx.beginPath(); ctx.arc(mx, my, cs * 0.13, 0, Math.PI * 2); ctx.stroke();
          }
        }
      }
    }

    var hiddenSquares = {};
    var activeSpec = _activeMove || _pendingSelfMove;
    if (activeSpec) {
      for (var hi = 0; hi < activeSpec.movers.length; hi++) {
        var hm = activeSpec.movers[hi];
        hiddenSquares[hm.fromRow + ',' + hm.fromCol] = true;
        hiddenSquares[hm.toRow + ',' + hm.toCol] = true;
      }
      if (activeSpec.capture) {
        hiddenSquares[activeSpec.capture.row + ',' + activeSpec.capture.col] = true;
      }
    }

    // Captured pieces shrinking & fading out after the mover lands; drawn first so it fades underneath the mover
    for (var cai = 0; cai < _capAnims.length; cai++) {
      var ca = _capAnims[cai];
      var cp = Math.max(0, Math.min(1, (ts - ca.start) / ca.dur));
      if (cp >= 1) continue;
      var ce = 1 - Math.pow(1 - cp, 2);
      var caSc = toScreen(ca.row, ca.col);
      drawPiece(margin + caSc.col * cs, margin + caSc.row * cs, ca.piece, 1 - 0.65 * ce, 0, null, 0.9 * (1 - cp));
    }

    // === Pieces ===
    for (var rr = 0; rr < ROWS; rr++) {
      for (var cc = 0; cc < COLS; cc++) {
        var piece = state.board[rr][cc];
        if (!piece) continue;

        if (_pickupAnim && rr === _pickupAnim.row && cc === _pickupAnim.col) continue;
        if (hiddenSquares[rr + ',' + cc]) continue;

        var psc = toScreen(rr, cc);
        var px = margin + psc.col * cs, py = margin + psc.row * cs;
        var held = selRow === rr && selCol === cc && !_activeMove;
        drawPiece(px, py, piece, held ? 1.08 : 1, held ? 1 : 0);
      }
    }

    // Captured piece still waiting for mover to arrive
    if (activeSpec && activeSpec.capture) {
      var capSc = toScreen(activeSpec.capture.row, activeSpec.capture.col);
      drawPiece(margin + capSc.col * cs, margin + capSc.row * cs, activeSpec.capture.piece, 1, 0);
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
        ctx.arc(margin + lpSc.col * cs, margin + lpSc.row * cs, cs * (0.34 + 0.22 * lpE), 0, Math.PI * 2);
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
        drawPiece(margin + psc2.col * cs, margin + psc2.row * cs, pPiece, 1.0 + 0.08 * pe, pe);
      }
    } else if (_activeMove) {
      var rawP = Math.max(0, Math.min(1, (ts - _activeMove.start) / _activeMove.dur));
      var progress = rawP < 0.5 ? 2 * rawP * rawP : 1 - Math.pow(-2 * rawP + 2, 2) / 2;
      var arcOffset = Math.sin(progress * Math.PI) * cs * 0.18;
      var air = Math.sin(progress * Math.PI);
      for (var mvi = 0; mvi < _activeMove.movers.length; mvi++) {
        var mv = _activeMove.movers[mvi];
        var fromSc2 = toScreen(mv.fromRow, mv.fromCol);
        var toSc2 = toScreen(mv.toRow, mv.toCol);
        var sx = margin + fromSc2.col * cs;
        var sy = margin + fromSc2.row * cs;
        var dx = margin + toSc2.col * cs;
        var dy = margin + toSc2.row * cs;
        var cx = sx + (dx - sx) * progress;
        var cy = sy + (dy - sy) * progress - arcOffset;
        drawPiece(cx, cy, mv.piece, 1 + 0.06 * air, air);
      }
    } else if (_pendingSelfMove) {
      for (var smi = 0; smi < _pendingSelfMove.movers.length; smi++) {
        var sm = _pendingSelfMove.movers[smi];
        var smSc = toScreen(sm.toRow, sm.toCol);
        drawPiece(margin + smSc.col * cs, margin + smSc.row * cs, sm.piece, 1, 0);
      }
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

  window.gameRenderers.set('chess', {
    hintSpots: function(move) {
      var at = [move.from, move.to].map(function(p) { var s = toScreen(p.row, p.col); return { x: margin + s.col * cs, y: margin + s.row * cs, w: cs, h: cs }; });
      return { canvas: canvas, width: W, at: at };
    },
    init: function(container) {
      canvas = document.createElement('canvas');
      canvas.id = 'chessCanvas';
      canvas.style.cssText = 'width:100%;display:block;border-radius:16px;touch-action:manipulation;';
      if (canvas.setAttribute) {
        var _cInfo = window.gameCatalog && window.gameCatalog.byId ? window.gameCatalog.byId('chess') : null;
        var _cLang = window.__ACTIVE_LANG === 'en' ? 'en' : 'zh';
        var _cCat = window.__LANG && window.__LANG[_cLang] && window.__LANG[_cLang].catalog && window.__LANG[_cLang].catalog.chess;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', (_cInfo && _cInfo.name) || (_cCat && _cCat.name) || (_cLang === 'en' ? 'Chess' : '国际象棋'));
      }
      container.appendChild(canvas);
      ctx = canvas.getContext('2d');

      stopAllAnims();
      selRow = -1; selCol = -1;
      _playerIndex = null;
      prevBoard = null;
      _derivedLastMove = null;
      _pendingSelfMove = null;
      prevMoveLen = null;
      pendingPromotion = null;
      window._promoButtons = null;
      promoPanelRect = null;

      var resize = function() {
        var fit = window.boardFit(container);
        var avW = fit.w;
        var avH = fit.h - 8;
        W = Math.min(avW, avH, 960);
        W = Math.max(W, 240);
        var dpr = window.devicePixelRatio || 1;
        cs = (W - 16) / COLS;
        margin = 8 + cs * 0.5;
        var H = margin * 2 + cs * (ROWS - 1) + 4;
        canvas.width = W * dpr; canvas.height = H * dpr;
        canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.scale(dpr, dpr);
        // Animations are stored as squares + start time, so they carry on at the new size
        if (window._chState) {
          if (window._chState.board) prevBoard = cloneBoard(window._chState.board);
          prevMoveLen = (window._chState.moveHistory || []).length;
          drawFrame(nowMs());
          if (pendingPromotion) drawPromotionUI();
        }
      };
      resize(); if (window._chessResize) window.removeEventListener('resize', window._chessResize); window._chessResize = resize; window.addEventListener('resize', resize);

      canvas.addEventListener('click', function(e) {
        var rect = canvas.getBoundingClientRect();
        var x = (e.clientX - rect.left) * (W / rect.width);
        var y = (e.clientY - rect.top) * (W / rect.width);

        // Check promotion overlay click first
        if (pendingPromotion) {
          handlePromotionClick(x, y);
          return;
        }

        var sCol = Math.round((x - margin) / cs);
        var sRow = Math.round((y - margin) / cs);
        if (sCol < 0 || sCol >= COLS || sRow < 0 || sRow >= ROWS) { clearSelectionAndRedraw(); return; }
        var bc = toBoard(sRow, sCol);
        var row = bc.row, col = bc.col;
        var state = window._chState;
        var pi = currentPlayerIndex();
        if (!state || state.winner != null) return;
        if (state.currentPlayer !== pi) { clearSelectionAndRedraw(); if (window.showToast) window.showToast(_t('uno_opponent_turn')); return; }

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
          var matched = null;
          for (var mi = 0; mi < legalMoves.length; mi++) {
            var m = legalMoves[mi];
            if (m.from.row === selRow && m.from.col === selCol && m.to.row === row && m.to.col === col) {
              if (!matched) matched = [];
              matched.push(m);
            }
          }
          if (!matched) {
            clearSelectionAndRedraw();
            if (window.showToast) window.showToast(_t('toast_illegal_move'));
            return;
          }

          // Check if this is a promotion move
          var promoMoves = matched.filter(function(m) { return m.promotion !== null; });
          if (promoMoves.length > 0) {
            // Show promotion overlay (keep selRow/selCol as origin until confirmed or cancelled)
            stopAnimLoop();
            showPromotionOverlay(
              { row: selRow, col: selCol },
              { row: row, col: col },
              promoMoves
            );
            return;
          }

          // Regular move: animate then send
          var movingPiece = state.board[selRow][selCol];
          var fromRow = selRow, fromCol = selCol;
          selRow = -1; selCol = -1;
          if (!isReduced() && movingPiece) {
            stopAnimLoop();
            var movers = [{ fromRow: fromRow, fromCol: fromCol, toRow: row, toCol: col, piece: { type: movingPiece.type, side: movingPiece.side } }];
            var cap = null;
            if (movingPiece.type === 'K' && fromRow === row && Math.abs(col - fromCol) === 2) {
              var rfc = col === 6 ? 7 : 0;
              var rtc = col === 6 ? 5 : 3;
              var rook = state.board[fromRow][rfc];
              if (rook && rook.type === 'R' && rook.side === movingPiece.side) {
                movers.push({ fromRow: fromRow, fromCol: rfc, toRow: fromRow, toCol: rtc, piece: { type: rook.type, side: rook.side } });
              }
            } else if (state.board[row][col]) {
              var cP = state.board[row][col];
              cap = { row: row, col: col, piece: { type: cP.type, side: cP.side } };
            } else if (movingPiece.type === 'P' && fromCol !== col && state.board[fromRow][col]) {
              var epP = state.board[fromRow][col];
              cap = { row: fromRow, col: col, piece: { type: epP.type, side: epP.side } };
            }
            var tsMove = nowMs();
            _activeMove = { movers: movers, capture: cap, toRow: row, toCol: col, start: tsMove, dur: MOVE_DUR };
            _pendingSelfMove = { fromRow: fromRow, fromCol: fromCol, toRow: row, toCol: col, movers: movers, capture: cap, expectedLen: (state.moveHistory || []).length + 1 };
            dropIfRefused(_pendingSelfMove);
            drawFrame(tsMove);
            ensureTick();
          } else {
            drawFrame(nowMs());
          }

          window.makeGameMove({
            from: { row: fromRow, col: fromCol },
            to: { row: row, col: col },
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
      window._chState = state;
      _playerIndex = playerIndex;
      if (!canvas || !state || !state.board) return;
      if (pendingPromotion && (state.winner != null || state.currentPlayer !== playerIndex)) {
        pendingPromotion = null;
        window._promoButtons = null;
        promoPanelRect = null;
      }

      var mh = state.moveHistory || [];
      var ts = nowMs();
      var reduced = isReduced();
      var isFirst = prevMoveLen === null || !prevBoard;
      var isUndoOrReset = !isFirst && (mh.length < prevMoveLen || (mh.length === 0 && prevMoveLen > 0));
      var isJump = !isFirst && (mh.length - prevMoveLen > 1);
      var isSingleMove = !isFirst && mh.length === prevMoveLen + 1;
      var lastMv = mh.length > 0 ? mh[mh.length - 1] : null;

      if (isUndoOrReset || isJump) _derivedLastMove = null;

      if (isSingleMove && state.winner == null && lastMv && lastMv.san && /\+$/.test(lastMv.san)) {
        var checkedSide = state.currentPlayer;
        var cpObj = (window.gamePlayers || [])[checkedSide];
        var who = checkedSide === playerIndex ? window._t('mp_you') : (cpObj ? cpObj.name : window._t('ch_waiting'));
        if (window.Motion && window.Motion.announce) {
          window.Motion.announce(window._t('ch_check'), { icon: '♚', sub: window._tf('ch_in_check', who), tone: 'warn' });
        }
        if (!reduced) {
          var king = window.findKingCell(state.board, checkedSide);
          if (king) checkRing = { row: king.row, col: king.col, start: ts };
        }
      }

      var confirmedSelf = false;
      if (_pendingSelfMove && isSingleMove && mh.length === _pendingSelfMove.expectedLen && lastMv && lastMv.from && lastMv.to &&
          lastMv.from.row === _pendingSelfMove.fromRow && lastMv.from.col === _pendingSelfMove.fromCol &&
          lastMv.to.row === _pendingSelfMove.toRow && lastMv.to.col === _pendingSelfMove.toCol) {
        confirmedSelf = true;
        _pendingSelfMove = null;
      }

      if (reduced || isFirst || isUndoOrReset || isJump) {
        _pendingSelfMove = null;
        if (reduced || isUndoOrReset || isJump) stopAllAnims();
      } else if (confirmedSelf) {
        // Optimistic move animation is already running for this move
      } else if (isSingleMove) {
        _pendingSelfMove = null;
        var spec = buildMoveSpec(prevBoard, state.board, lastMv);
        if (spec) {
          stopAnimLoop();
          _derivedLastMove = { from: { row: spec.movers[0].fromRow, col: spec.movers[0].fromCol }, to: { row: spec.toRow, col: spec.toCol } };
          _activeMove = {
            movers: spec.movers,
            capture: spec.capture,
            toRow: spec.toRow,
            toCol: spec.toCol,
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
      if (pendingPromotion) drawPromotionUI();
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
