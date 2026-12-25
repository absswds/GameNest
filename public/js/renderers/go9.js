// Go 9x9 renderer v3 — large board, beautiful gradient stones, correct values
// Server: EMPTY=0, BLACK=1, WHITE=2
(function() {
  window.gameRenderers = window.gameRenderers || new Map();
  var SIZE = 9;
  var STAR = [[2,2],[2,6],[6,2],[6,6],[4,4]];
  var canvas, ctx, W, margin, cs;
  var _playerIndex = null;
  var _ghost = null;
  var _prevTurn = null;
  var _prevMoveLen = null;
  var _prevBoard = null;
  var _prevPhase = null;
  var _placeAnims = [];
  var _capAnims = [];
  var _rafId = null;
  var PLACE_DUR = 160;
  var CAP_DUR = 200;
  var _tapHintDismissed = false;
  var _docClickAttached = false;

  function nowMs() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
  }

  function copyBoard(board) {
    return board.map(function(row) { return row.slice(); });
  }

  function stopAnim() {
    _placeAnims = [];
    _capAnims = [];
    if (_rafId) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(_rafId);
      _rafId = null;
    }
  }

  function tick(now) {
    _rafId = null;
    if (!canvas || !canvas.isConnected) { stopAnim(); return; }
    var ts = typeof now === 'number' ? now : nowMs();
    _placeAnims = _placeAnims.filter(function(a) { return ts - a.start < a.dur; });
    _capAnims = _capAnims.filter(function(a) { return ts - a.start < a.dur; });
    if (window._goState) drawBoard(window._goState, currentPlayerIndex(), ts);
    if ((_placeAnims.length || _capAnims.length) && typeof requestAnimationFrame === 'function') {
      _rafId = requestAnimationFrame(tick);
    }
  }

  function isCoarsePointer() {
    return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }

  function currentPlayerIndex() {
    if (_playerIndex !== null && !Number.isNaN(_playerIndex)) return _playerIndex;
    var raw = parseInt(sessionStorage.getItem('playerIndex'), 10);
    return Number.isNaN(raw) ? -1 : raw;
  }

  function getGoGroup(board, row, col) {
    var color = board[row][col];
    if (!color) return [];
    var visited = {};
    var group = [];
    var queue = [{ row: row, col: col }];
    visited[row + ',' + col] = true;
    var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    while (queue.length > 0) {
      var p = queue.shift();
      group.push(p);
      for (var d = 0; d < 4; d++) {
        var nr = p.row + dirs[d][0], nc = p.col + dirs[d][1];
        var key = nr + ',' + nc;
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && !visited[key] && board[nr][nc] === color) {
          visited[key] = true;
          queue.push({ row: nr, col: nc });
        }
      }
    }
    return group;
  }

  function countGoLiberties(board, group) {
    var gs = {};
    for (var i = 0; i < group.length; i++) gs[group[i].row + ',' + group[i].col] = true;
    var libs = {};
    var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (var j = 0; j < group.length; j++) {
      var p = group[j];
      for (var d = 0; d < 4; d++) {
        var nr = p.row + dirs[d][0], nc = p.col + dirs[d][1];
        var key = nr + ',' + nc;
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === 0 && !gs[key]) {
          libs[key] = true;
        }
      }
    }
    return Object.keys(libs).length;
  }

  function isLegalGoPoint(board, side, row, col, koPoint) {
    if (!board || row < 0 || row >= SIZE || col < 0 || col >= SIZE) return { valid: false, reason: 'go_out_of_bounds' };
    if (board[row][col] !== 0) return { valid: false, reason: 'go_position_occupied' };
    if (koPoint && koPoint.row === row && koPoint.col === col) return { valid: false, reason: 'go_ko_rule' };
    if (side !== 0 && side !== 1) return { valid: false, reason: 'g_not_your_turn' };

    var myStone = side === 0 ? 1 : 2;
    var enemy = side === 0 ? 2 : 1;
    board[row][col] = myStone;
    try {
      var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      for (var d = 0; d < 4; d++) {
        var nr = row + dirs[d][0], nc = col + dirs[d][1];
        if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
        if (board[nr][nc] !== enemy) continue;
        if (countGoLiberties(board, getGoGroup(board, nr, nc)) === 0) return { valid: true };
      }
      if (countGoLiberties(board, getGoGroup(board, row, col)) === 0) {
        return { valid: false, reason: 'go_suicide_point' };
      }
      return { valid: true };
    } finally {
      board[row][col] = 0;
    }
  }

  function canPlaceGhost(state, pi) {
    return !!(state && state.winner == null && state.phase !== 'scoring' && state.currentPlayer === pi);
  }

  function pointFromEvent(e) {
    var r = canvas.getBoundingClientRect();
    var x = (e.clientX - r.left) * (W / r.width);
    var y = (e.clientY - r.top) * (W / r.width);
    var col = Math.round((x - margin) / cs);
    var row = Math.round((y - margin) / cs);
    if (col < 0 || col >= SIZE || row < 0 || row >= SIZE) return null;
    return { row: row, col: col };
  }

  function drawStone(row, col, stoneVal, alpha, isGhost, scale) {
    var sx = margin + col * cs, sy = margin + row * cs;
    var rad = cs * 0.43;
    ctx.save();
    if (scale != null && scale !== 1) {
      ctx.translate(sx, sy);
      ctx.scale(scale, scale);
      ctx.translate(-sx, -sy);
    }
    if (alpha != null && alpha < 1) ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath();
    ctx.arc(sx + 2.5, sy + 3.5, rad, 0, Math.PI * 2); ctx.fill();

    var grad = ctx.createRadialGradient(sx - rad * 0.3, sy - rad * 0.3, rad * 0.08, sx, sy, rad);
    if (stoneVal === 1) {
      grad.addColorStop(0, '#555'); grad.addColorStop(0.5, '#2a2a2a'); grad.addColorStop(1, '#111');
    } else {
      grad.addColorStop(0, '#fff'); grad.addColorStop(0.4, '#f8f8f8'); grad.addColorStop(1, '#ddd');
    }
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI * 2); ctx.fill();

    ctx.strokeStyle = stoneVal === 1 ? '#000' : '#bbb'; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI * 2); ctx.stroke();

    if (isGhost) {
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#c8a45c';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.arc(sx, sy, rad + 1.5, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawBoard(state, playerIndex, now) {
    if (!canvas || !state || !state.board) return;
    var ts = typeof now === 'number' ? now : nowMs();
    ctx.clearRect(0, 0, W, W + 24);

    // === Board (golden wood color) ===
    var bgGrad = ctx.createLinearGradient(0, 0, W, W);
    bgGrad.addColorStop(0, '#e8cf9c'); bgGrad.addColorStop(0.5, '#ddbf85'); bgGrad.addColorStop(1, '#cfad70');
    ctx.fillStyle = bgGrad;
    // Wood must cover edge stones (radius ~0.47cs), not just the grid lines
    var bpad = margin - cs * 0.55;
    var bsize = cs * (SIZE - 1) + cs * 1.1;
    ctx.beginPath(); rrect(ctx, bpad, bpad, bsize, bsize, 8); ctx.fill();

    // Wood grain
    ctx.strokeStyle = 'rgba(120,80,10,0.04)'; ctx.lineWidth = 0.8;
    for (var i = 0; i < 15; i++) {
      var gy = bpad + bsize * (i / 14); ctx.beginPath();
      ctx.moveTo(bpad, gy); ctx.lineTo(bpad + bsize, gy + Math.sin(gy * 0.2) * 10); ctx.stroke();
    }

    // === Grid ===
    ctx.strokeStyle = '#4a3520'; ctx.lineWidth = 1.2;
    for (var j = 0; j < SIZE; j++) {
      ctx.beginPath(); ctx.moveTo(margin, margin + j * cs); ctx.lineTo(margin + (SIZE - 1) * cs, margin + j * cs); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(margin + j * cs, margin); ctx.lineTo(margin + j * cs, margin + (SIZE - 1) * cs); ctx.stroke();
    }

    // Star points
    for (var si = 0; si < STAR.length; si++) {
      var sr = STAR[si][0], sc = STAR[si][1];
      ctx.fillStyle = '#4a3520'; ctx.beginPath();
      ctx.arc(margin + sc * cs, margin + sr * cs, cs * 0.09, 0, Math.PI * 2); ctx.fill();
    }

    // === Stones ===
    var dead = {};
    if (state.phase === 'scoring' && state.deadMarks) {
      for (var di = 0; di < state.deadMarks.length; di++) dead[state.deadMarks[di].row + ',' + state.deadMarks[di].col] = true;
    }
    var placeMap = {};
    for (var pai = 0; pai < _placeAnims.length; pai++) {
      var pa = _placeAnims[pai];
      if (ts - pa.start < pa.dur) placeMap[pa.row + ',' + pa.col] = pa;
    }
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        var s = state.board[r][c];
        if (s === 0) continue; // EMPTY

        var sx = margin + c * cs, sy = margin + r * cs;
        var rad = cs * 0.43;
        var activePlace = placeMap[r + ',' + c];
        if (activePlace) {
          var pp = Math.max(0, Math.min(1, (ts - activePlace.start) / activePlace.dur));
          var pe = 1 - Math.pow(1 - pp, 2);
          drawStone(r, c, s, 0.45 + 0.55 * pe, false, 1.25 - 0.25 * pe);
        } else {
          drawStone(r, c, s, 1, false, 1);
        }

        // Dead-stone mark (scoring phase): fade the stone and draw an X
        if (dead[r + ',' + c]) {
          ctx.fillStyle = s === 1 ? 'rgba(236,215,170,0.62)' : 'rgba(207,173,112,0.62)';
          ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 2.2;
          var xr = rad * 0.5;
          ctx.beginPath();
          ctx.moveTo(sx - xr, sy - xr); ctx.lineTo(sx + xr, sy + xr);
          ctx.moveTo(sx + xr, sy - xr); ctx.lineTo(sx - xr, sy + xr);
          ctx.stroke();
        }

        // Last move marker
        if (state.moveHistory && state.moveHistory.length > 0) {
          var last = state.moveHistory[state.moveHistory.length - 1];
          if (!last.pass && last.row === r && last.col === c) {
            ctx.fillStyle = s === 1 ? '#fff' : '#000';
            ctx.beginPath(); ctx.arc(sx, sy, rad * 0.22, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    }

    // Captured stones shrinking & fading out
    for (var cai = 0; cai < _capAnims.length; cai++) {
      var ca = _capAnims[cai];
      var cp = Math.max(0, Math.min(1, (ts - ca.start) / ca.dur));
      if (cp >= 1 || !state.board[ca.row] || state.board[ca.row][ca.col] !== 0) continue;
      var ce = 1 - Math.pow(1 - cp, 2);
      drawStone(ca.row, ca.col, ca.stone, 0.9 * (1 - cp), false, 1 - 0.65 * ce);
    }

    // Ko marker (red dot on empty ko intersection)
    if (state.koPoint && state.board[state.koPoint.row] && state.board[state.koPoint.row][state.koPoint.col] === 0) {
      var kx = margin + state.koPoint.col * cs;
      var ky = margin + state.koPoint.row * cs;
      ctx.fillStyle = '#d44';
      ctx.beginPath();
      ctx.arc(kx, ky, cs * 0.43 * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ghost placement preview
    var hasGhost = !!(_ghost && canPlaceGhost(state, playerIndex) &&
      isLegalGoPoint(state.board, playerIndex, _ghost.row, _ghost.col, state.koPoint).valid);
    if (hasGhost) {
      drawStone(_ghost.row, _ghost.col, playerIndex === 0 ? 1 : 2, 0.42, true);
    }

    // === Info ===
    var info = document.getElementById('goInfo');
    var passBtn = document.getElementById('goPassBtn');
    var scoring = state.phase === 'scoring' && state.winner == null;
    if (info) {
      if (state.winner != null) {
        var w = state.winner;
        info.style.color = 'var(--text)';
        info.innerHTML = w === -1 ? _t('go_draw') : (w === playerIndex ? _t('go_win') : _t('go_lose'));
        if (state.finalScores) info.innerHTML += '<br><span style="font-size:12px;color:var(--text-muted);">' + _t('go_score_black') + state.finalScores.black.toFixed(1) + _t('go_score_mid') + state.finalScores.white.toFixed(1) + _t('go_score_komi') + '</span>';
      } else if (scoring) {
        var acc = state.accepted || [false, false];
        info.style.color = 'var(--text)';
        info.innerHTML = _t('go_scoring_hint') + '<br><span style="font-size:12px;color:var(--text-muted);">' +
          (acc[playerIndex] ? _t('go_you_accepted') : _t('go_you_not_accepted')) + ' · ' +
          (acc[1 - playerIndex] ? _t('go_opp_accepted') : _t('go_opp_not_accepted')) + '</span>';
      } else {
        info.textContent = ''; // whose turn it is stands above the board
      }
      info.style.display = info.textContent ? '' : 'none';
    }
    if (window.setStageHint) window.setStageHint(isCoarsePointer() && hasGhost && !_tapHintDismissed ? _t('board_tap_again') : '');
    if (passBtn) passBtn.style.display = (!scoring && state.winner == null) ? '' : 'none';
    if (passBtn) passBtn.disabled = state.currentPlayer !== playerIndex; // stays in place, or the board jumps every turn
    var acceptBtn = document.getElementById('goAcceptBtn');
    var resumeBtn = document.getElementById('goResumeBtn');
    if (acceptBtn) {
      acceptBtn.style.display = scoring ? '' : 'none';
      acceptBtn.disabled = !!(state.accepted && state.accepted[playerIndex]);
    }
    if (resumeBtn) resumeBtn.style.display = scoring ? '' : 'none';
  }

  window.gameRenderers.set('go9', {
    hintSpots: function(move) {
      if (move.row === undefined) return null;
      return { canvas: canvas, width: W, at: [{ x: margin + move.col * cs, y: margin + move.row * cs, w: cs, h: cs }] };
    },
    init: function(container) {
      stopAnim();
      _playerIndex = null;
      _ghost = null;
      _prevTurn = null;
      _prevMoveLen = null;
      _prevBoard = null;
      _prevPhase = null;
      _tapHintDismissed = false;
      var _goInfo = window.gameCatalog && window.gameCatalog.byId ? window.gameCatalog.byId('go9') : null;
      var _goLang = window.__ACTIVE_LANG === 'en' ? 'en' : 'zh';
      var _goCat = window.__LANG && window.__LANG[_goLang] && window.__LANG[_goLang].catalog && window.__LANG[_goLang].catalog.go9;
      var _goLabel = String((_goInfo && _goInfo.name) || (_goCat && _goCat.name) || (_goLang === 'en' ? 'Go 9x9' : '围棋 9路')).replace(/"/g, '&quot;');
      // On a phone held sideways the board is narrower than the two buttons and the hint: one line, wider than the board
      if (window.injectStylesOnce) window.injectStylesOnce('go-actions-styles', '@media (orientation: landscape) and (max-height: 540px) { .go-actions { width: max-content; gap: 8px !important; flex-wrap: nowrap !important; } .go-actions .btn { padding: 8px 16px !important; font-size: 14px !important; } #goInfo { font-size: 13px !important; } }');
      container.innerHTML = `
        <div style="width:100%;display:flex;flex-direction:column;align-items:center;gap:14px;">
          <canvas id="goCanvas" role="img" aria-label="` + _goLabel + `" style="width:100%;display:block;border-radius:18px;box-shadow:0 4px 24px rgba(0,0,0,.08);touch-action:manipulation;"></canvas>
          <div class="go-actions" style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;justify-content:center;">
            <button id="goPassBtn" class="btn btn-outline btn-sm" style="padding:12px 32px;font-size:16px;border-radius:28px;">` + (window.GameIcons ? window.GameIcons.inHtml(_t('go_pass')) : _t('go_pass')) + `</button>
            <button id="goAcceptBtn" class="btn btn-primary btn-sm" style="display:none;width:auto;padding:12px 24px;font-size:16px;border-radius:28px;">` + _t('go_accept') + `</button>
            <button id="goResumeBtn" class="btn btn-outline btn-sm" style="display:none;padding:12px 24px;font-size:16px;border-radius:28px;">` + _t('go_resume') + `</button>
            <div id="goInfo" style="font-size:15px;color:var(--text);text-align:center;font-weight:600;min-width:160px;line-height:1.5;"></div>
          </div>
        </div>`;
      canvas = document.getElementById('goCanvas');
      ctx = canvas.getContext('2d');
      var resize = function() {
        var fit = window.boardFit(container);
        var avW = fit.w;
        var avH = fit.h - 68;
        W = Math.min(avW, avH, 900);
        W = Math.max(W, 240);
        var dpr = window.devicePixelRatio || 1;
        margin = W * 0.06;
        cs = (W - margin*2) / (SIZE - 1);
        var size = W;
        canvas.width = size * dpr; canvas.height = size * dpr;
        canvas.style.width = size + 'px'; canvas.style.height = size + 'px';
        ctx.setTransform(1,0,0,1,0,0); ctx.scale(dpr, dpr);
        // Animations are stored as points + start time, so they carry on at the new size
        if (window._goState) {
          var pi = currentPlayerIndex();
          if (window._goState.board) _prevBoard = copyBoard(window._goState.board);
          _prevPhase = window._goState.phase;
          drawBoard(window._goState, pi);
        }
      };
      resize(); if (window._go9Resize) window.removeEventListener('resize', window._go9Resize); window._go9Resize = resize; window.addEventListener('resize', resize);

      document.getElementById('goPassBtn').addEventListener('click', function() {
        _ghost = null;
        window.makeGameMove({ pass: true });
      });

      document.getElementById('goAcceptBtn').addEventListener('click', function() {
        window.makeGameMove({ type: 'accept' });
      });
      document.getElementById('goResumeBtn').addEventListener('click', function() {
        window.makeGameMove({ type: 'resume' });
      });

      canvas.addEventListener('click', function(e) {
        var pt = pointFromEvent(e);
        var state = window._goState;
        var pi = currentPlayerIndex();
        if (!pt) {
          if (_ghost) { _ghost = null; if (state) drawBoard(state, pi); }
          return;
        }
        var row = pt.row, col = pt.col;
        if (!state || state.winner != null) return;
        if (state.phase === 'scoring') {
          if (state.board[row][col] !== 0) window.makeGameMove({ type: 'mark', row: row, col: col });
          return;
        }
        if (state.currentPlayer !== pi) {
          if (_ghost) { _ghost = null; drawBoard(state, pi); }
          return;
        }
        if (isCoarsePointer()) {
          var check = isLegalGoPoint(state.board, pi, row, col, state.koPoint);
          if (!check.valid) {
            if (_ghost) { _ghost = null; drawBoard(state, pi); }
            if (window.showToast) {
              window.showToast(_t(check.reason === 'go_position_occupied' ? 'toast_cell_taken' : 'go_illegal_point'));
            }
            return;
          }
          if (_ghost && _ghost.row === row && _ghost.col === col) {
            _ghost = null;
            _tapHintDismissed = true;
            drawBoard(state, pi);
            window.makeGameMove({ row: row, col: col });
          } else {
            _ghost = { row: row, col: col };
            drawBoard(state, pi);
          }
          return;
        }
        _ghost = null;
        window.makeGameMove({ row: row, col: col });
      });

      canvas.addEventListener('mousemove', function(e) {
        if (isCoarsePointer()) return;
        var state = window._goState;
        var pi = currentPlayerIndex();
        var pt = canPlaceGhost(state, pi) ? pointFromEvent(e) : null;
        if (pt && !isLegalGoPoint(state.board, pi, pt.row, pt.col, state.koPoint).valid) pt = null;
        var changed = (pt && (!_ghost || _ghost.row !== pt.row || _ghost.col !== pt.col)) || (!pt && _ghost);
        _ghost = pt;
        if (changed && state) drawBoard(state, pi);
      });

      canvas.addEventListener('mouseleave', function() {
        if (isCoarsePointer()) return;
        if (_ghost) {
          _ghost = null;
          if (window._goState) drawBoard(window._goState, currentPlayerIndex());
        }
      });

      if (!_docClickAttached) {
        _docClickAttached = true;
        document.addEventListener('click', function(e) {
          if (!isCoarsePointer()) return;
          if (!_ghost || !canvas || !canvas.isConnected) return;
          if (e.target === canvas) return;
          _ghost = null;
          if (window._goState) drawBoard(window._goState, currentPlayerIndex());
        });
      }
    },
    render: function(state, container, playerIndex, winner) {
      window._goState = state;
      _playerIndex = playerIndex;
      if (!canvas || !state || !state.board) return;
      var mh = state.moveHistory || [];
      var turnChanged = _prevTurn !== null && _prevTurn !== state.currentPlayer;
      var moveChanged = _prevMoveLen !== null && _prevMoveLen !== mh.length;
      var isJump = _prevMoveLen !== null && (mh.length < _prevMoveLen || mh.length - _prevMoveLen > 1);
      var reduced = !!(window.Motion && window.Motion.reduced && window.Motion.reduced());
      var canAnim = !reduced &&
        _prevBoard &&
        _prevBoard.length === state.board.length &&
        state.phase !== 'scoring' &&
        _prevPhase !== 'scoring' &&
        !isJump;

      if (canAnim) {
        var placed = [];
        var captured = [];
        var ts = nowMs();
        for (var r = 0; r < state.board.length; r++) {
          for (var c = 0; c < state.board[r].length; c++) {
            var prevVal = _prevBoard[r] ? _prevBoard[r][c] : 0;
            var curVal = state.board[r][c];
            if (prevVal === curVal) continue;
            if (prevVal === 0 && curVal !== 0) {
              placed.push({ row: r, col: c, stone: curVal, start: ts, dur: PLACE_DUR });
            } else if (prevVal !== 0 && curVal === 0) {
              captured.push({ row: r, col: c, stone: prevVal, start: ts, dur: CAP_DUR });
            }
          }
        }
        if (placed.length <= 1 && (placed.length > 0 || captured.length > 0)) {
          _placeAnims = placed;
          _capAnims = captured;
          if (!_rafId && typeof requestAnimationFrame === 'function') {
            _rafId = requestAnimationFrame(tick);
          }
        }
      } else if (isJump || reduced || (_prevBoard && _prevBoard.length !== state.board.length) || state.phase === 'scoring') {
        stopAnim();
      }

      _prevTurn = state.currentPlayer;
      _prevMoveLen = mh.length;
      _prevBoard = copyBoard(state.board);
      _prevPhase = state.phase;
      if (turnChanged || moveChanged || !canPlaceGhost(state, playerIndex)) {
        _ghost = null;
      } else if (_ghost && !isLegalGoPoint(state.board, playerIndex, _ghost.row, _ghost.col, state.koPoint).valid) {
        _ghost = null;
      }
      drawBoard(state, playerIndex);
    }
  });

  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x+r, y); ctx.lineTo(x+w-r, y);
    ctx.arcTo(x+w, y, x+w, y+r, r); ctx.lineTo(x+w, y+h-r);
    ctx.arcTo(x+w, y+h, x+w-r, y+h, r); ctx.lineTo(x+r, y+h);
    ctx.arcTo(x, y+h, x, y+h-r, r); ctx.lineTo(x, y+r);
    ctx.arcTo(x, y, x+r, y, r); ctx.closePath();
  }
})();
