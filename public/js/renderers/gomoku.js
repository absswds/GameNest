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
  var _anims = [];        // additional stone pop anims (e.g. double skill)
  var _lastMovePulse = null; // {row, col, start, dur}
  var _fx = null;         // {type: 'blow'|'shift'|'seal', row, col, start, dur}
  var _rafId = null;
  var _hover = null;      // {row, col} desktop placement preview
  var _myTurn = false;
  var _myColor = 0;
  var _prevTurn = null;
  var _tapHintDismissed = false;
  var _activeSkill = null;  // 'blow' | 'shift' | 'seal' | 'double' | null
  var _shiftFrom = null;    // {row, col}
  var _doubleFirst = null;  // {row, col}
  var _prevSkillsOn = false;
  var _lastPanelKey = '';
  var _lastPanelH = 0;

  var PLACE_DUR = 220;
  var PULSE_DUR = 180;
  var FX_DUR = 280;
  var SKILL_ICONS = { blow: '💨', shift: '⇄', seal: '🔒', double: '✦' };
  var DIRS4 = [[1, 0], [0, 1], [1, 1], [1, -1]];
  var esc = window.escapeHtml || function(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(ch) {
      return ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;';
    });
  };

  function isSkillsOn(state) {
    return !!(state && state._options && (state._options.gkSkills === true || state._options.gkSkills === 'true'));
  }

  function isSealedCell(state, row, col) {
    if (!state || !Array.isArray(state.seals)) return false;
    for (var i = 0; i < state.seals.length; i++) {
      var s = state.seals[i];
      if (s && s.turnsLeft > 0 && s.row === row && s.col === col) return true;
    }
    return false;
  }

  function skillsUnlocked(state) {
    return !!(state && Array.isArray(state.placedCount) && state.placedCount[0] >= 3 && state.placedCount[1] >= 3);
  }

  function hasFiveAt(board, row, col, side) {
    if (!board || !board[row] || board[row][col] !== side) return false;
    for (var d = 0; d < 4; d++) {
      var dr = DIRS4[d][0], dc = DIRS4[d][1];
      var cnt = 1;
      for (var s = 1; s < 5; s++) {
        var r1 = row + dr * s, c1 = col + dc * s;
        if (r1 >= 0 && r1 < SIZE && c1 >= 0 && c1 < SIZE && board[r1][c1] === side) cnt++;
        else break;
      }
      for (var s2 = 1; s2 < 5; s2++) {
        var r2 = row - dr * s2, c2 = col - dc * s2;
        if (r2 >= 0 && r2 < SIZE && c2 >= 0 && c2 < SIZE && board[r2][c2] === side) cnt++;
        else break;
      }
      if (cnt >= 5) return true;
    }
    return false;
  }

  function wouldCompleteFiveWithFirst(board, first, row, col, side) {
    if (!board || !first || (first.row === row && first.col === col)) return false;
    if (board[first.row][first.col] !== null || board[row][col] !== null) return false;
    board[first.row][first.col] = side;
    var firstWins = hasFiveAt(board, first.row, first.col, side);
    board[row][col] = side;
    var secondWins = hasFiveAt(board, row, col, side);
    board[row][col] = null;
    board[first.row][first.col] = null;
    return !firstWins && secondWins;
  }

  function isMovableStone(state, row, col, side) {
    if (!state || !state.board || state.board[row][col] !== side) return false;
    for (var dr = -1; dr <= 1; dr++) {
      for (var dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        var nr = row + dr, nc = col + dc;
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && state.board[nr][nc] === null && !isSealedCell(state, nr, nc)) {
          return true;
        }
      }
    }
    return false;
  }

  function isAdjacent8(a, b) {
    if (!a || !b) return false;
    var dr = Math.abs(a.row - b.row), dc = Math.abs(a.col - b.col);
    return (dr !== 0 || dc !== 0) && dr <= 1 && dc <= 1;
  }

  function resetSkillTargeting() {
    _activeSkill = null;
    _shiftFrom = null;
    _doubleFirst = null;
    _hover = null;
  }

  function tr(key, fallback) {
    if (typeof _t === 'function') {
      var v = _t(key);
      if (v && v !== key) return v;
    }
    return fallback;
  }

  function installSkillStyles() {
    if (typeof window.injectStylesOnce !== 'function') return;
    window.injectStylesOnce('gk-sk-styles',
      '.gk-sk-layout{display:flex;flex-direction:column;align-items:center;gap:8px;width:100%;max-width:100%;box-sizing:border-box;}' +
      '.gk-sk-layout.is-sideways{flex-direction:row;align-items:center;justify-content:center;gap:10px;}' +
      '#boardArea:has(.gk-sk-layout.is-skills){width:100%;}' +
      '.gk-sk-panel{display:none;flex-direction:column;gap:6px;width:100%;max-width:520px;box-sizing:border-box;padding:8px 10px;border-radius:12px;' +
        'background:var(--ge-paper,var(--surface));border:1px solid var(--ge-line,var(--border));color:var(--ge-ink,var(--text));font-size:12px;}' +
      '.gk-sk-layout.is-skills .gk-sk-panel{display:flex;}' +
      '.gk-sk-layout.is-sideways .gk-sk-panel{width:190px;max-width:190px;flex:0 0 190px;padding:8px;}' +
      '.gk-sk-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;}' +
      '.gk-sk-layout.is-sideways .gk-sk-row.is-mine{flex-direction:column;align-items:stretch;gap:6px;}' +
      '.gk-sk-row-lbl{font-size:11px;font-weight:700;color:var(--text-muted);flex:0 0 auto;white-space:nowrap;}' +
      '.gk-sk-pills{display:flex;align-items:center;gap:4px;flex-wrap:wrap;min-width:0;flex:1 1 auto;}' +
      '.gk-sk-pill{display:inline-flex;align-items:center;gap:3px;padding:3px 7px;border-radius:999px;font-size:11px;font-weight:600;' +
        'border:1px solid var(--ge-line,var(--border));background:var(--bg);color:var(--ge-ink,var(--text));white-space:nowrap;}' +
      '.gk-sk-pill.is-used{opacity:.42;text-decoration:line-through;}' +
      '.gk-sk-btns{display:flex;align-items:stretch;gap:6px;width:100%;min-width:0;}' +
      '.gk-sk-layout.is-sideways .gk-sk-btns{flex-direction:column;}' +
      '.gk-sk-btn{position:relative;flex:1 1 0;min-width:44px;min-height:40px;padding:6px 6px;border-radius:10px;border:1px solid var(--ge-line,var(--border));' +
        'background:var(--bg);color:var(--ge-ink,var(--text));font:inherit;font-size:12px;font-weight:700;cursor:pointer;' +
        'display:inline-flex;align-items:center;justify-content:center;gap:4px;box-sizing:border-box;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' +
        '-webkit-tap-highlight-color:transparent;transition:border-color var(--dur-fast,150ms) var(--ease,ease),background var(--dur-fast,150ms) var(--ease,ease),transform var(--dur-fast,120ms) var(--ease,ease);}' +
      '.gk-sk-btn:active:not(:disabled){transform:scale(.97);}' +
      '.gk-sk-btn:focus-visible,.gk-sk-cancel:focus-visible{outline:2px solid var(--ge-gold,var(--accent));outline-offset:2px;}' +
      '.gk-sk-btn:disabled{opacity:.45;cursor:default;}' +
      '.gk-sk-btn.is-active{border-color:var(--ge-gold,var(--accent));background:var(--accent-dim);box-shadow:inset 0 0 0 1px var(--ge-gold,var(--accent));}' +
      '.gk-sk-btn.is-used{opacity:.38;text-decoration:line-through;}' +
      '.gk-sk-status{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0;font-size:11.5px;line-height:1.35;color:var(--text-muted);}' +
      '.gk-sk-status.is-tip{color:var(--ge-ink,var(--text));font-weight:600;}' +
      '.gk-sk-tip-text{flex:1 1 auto;min-width:0;overflow-wrap:anywhere;}' +
      '.gk-sk-cancel{flex:0 0 auto;min-width:48px;min-height:40px;padding:0 10px;border-radius:10px;border:1px solid var(--ge-line,var(--border));' +
        'background:var(--surface);color:var(--ge-ink,var(--text));font:inherit;font-size:12px;font-weight:700;cursor:pointer;-webkit-tap-highlight-color:transparent;}' +
      // --ge-paper and --ge-ink stay light in dark theme
      ':root[data-theme="dark"] .gk-sk-panel{background:var(--surface);border-color:var(--border);color:var(--text);}' +
      ':root[data-theme="dark"] .gk-sk-pill,:root[data-theme="dark"] .gk-sk-btn,:root[data-theme="dark"] .gk-sk-cancel{background:rgba(255,255,255,0.06);border-color:var(--border);color:var(--text);}' +
      ':root[data-theme="dark"] .gk-sk-status.is-tip{color:var(--text);}' +
      ':root[data-theme="dark"] .gk-sk-btn.is-active{background:var(--accent-dim);border-color:var(--ge-gold,var(--accent));}' +
      '@media (hover: hover){' +
        '.gk-sk-btn:not(:disabled):hover{border-color:var(--ge-gold,var(--accent));}' +
        '.gk-sk-cancel:hover{border-color:var(--ge-red,#c0392b);}' +
      '}' +
      '@media (prefers-reduced-motion: reduce){' +
        '.gk-sk-btn,.gk-sk-btn:active:not(:disabled){transition:none;transform:none;}' +
      '}'
    );
  }

  function nowMs() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
  }

  var isReduced = window.reducedMotion;

  function stopAnim() {
    _anim = null;
    _anims = [];
    _lastMovePulse = null;
    _fx = null;
    if (_rafId) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(_rafId);
      _rafId = null;
    }
  }

  function ensureTick() {
    if (_rafId || isReduced() || !canvas || canvas.isConnected === false) return;
    if ((_anim || _anims.length > 0 || _lastMovePulse || _fx) && typeof requestAnimationFrame === 'function') {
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
    hintSpots: function(move) {
      if (!move || !canvas) return null;
      var spots = [];
      if (move.skill === 'shift' && move.from && move.to) {
        spots.push({ x: padding + move.from.col * cellSize, y: padding + move.from.row * cellSize, w: cellSize, h: cellSize });
        spots.push({ x: padding + move.to.col * cellSize, y: padding + move.to.row * cellSize, w: cellSize, h: cellSize });
      } else if (move.skill === 'double' && Array.isArray(move.stones)) {
        for (var i = 0; i < move.stones.length; i++) {
          var st = move.stones[i];
          if (st && Number.isInteger(st.row) && Number.isInteger(st.col)) {
            spots.push({ x: padding + st.col * cellSize, y: padding + st.row * cellSize, w: cellSize, h: cellSize });
          }
        }
      } else if (Number.isInteger(move.row) && Number.isInteger(move.col)) {
        spots.push({ x: padding + move.col * cellSize, y: padding + move.row * cellSize, w: cellSize, h: cellSize });
      }
      if (!spots.length) return null;
      return { canvas: canvas, width: boardW, at: spots };
    },
    init: function(container) {
      installSkillStyles();
      var _gkInfo = window.gameCatalog && window.gameCatalog.byId ? window.gameCatalog.byId('gomoku') : null;
      var _gkLang = window.__ACTIVE_LANG === 'en' ? 'en' : 'zh';
      var _gkCat = window.__LANG && window.__LANG[_gkLang] && window.__LANG[_gkLang].catalog && window.__LANG[_gkLang].catalog.gomoku;
      var _gkLabel = String((_gkInfo && _gkInfo.name) || (_gkCat && _gkCat.name) || (_gkLang === 'en' ? 'Gomoku' : '五子棋')).replace(/"/g, '&quot;');
      container.innerHTML =
        '<div class="gk-sk-layout" id="gomokuLayout">' +
          '<div class="gomoku-wrap" id="gomokuWrap">' +
            '<div id="gomokuRenjuBadge" style="display:none;text-align:center;font-size:12px;font-weight:700;color:#c0392b;margin-bottom:6px;"></div>' +
            '<canvas id="gomokuCanvas" role="img" aria-label="' + _gkLabel + '"></canvas>' +
          '</div>' +
          '<div class="gk-sk-panel" id="gkSkillPanel" aria-live="polite"></div>' +
        '</div>';
      canvas = document.getElementById('gomokuCanvas');
      stopAnim();
      _lastState = null; _prevBoard = null; _prevMoveLen = null; _lastMove = null; _hover = null; _prevTurn = null; _tapHintDismissed = false;
      resetSkillTargeting();
      _prevSkillsOn = false; _lastPanelKey = ''; _lastPanelH = 0;
      resize();
      canvas.addEventListener('click', function(e) {
        var cell = cellAt(e);
        if (!cell) {
          if (_hover) { _hover = null; if (_lastState) draw(_lastState); }
          return;
        }
        if (_activeSkill && _myTurn && _lastState && isSkillsOn(_lastState)) {
          handleSkillCanvasClick(cell);
          return;
        }
        // Touch screens: cells are ~23px, too small for a one-tap commit. First tap previews
        // the stone, tapping the same intersection again places it.
        if (isCoarsePointer() && _myTurn) {
          var isTaken = _lastState && _lastState.board[cell.row][cell.col] !== null;
          var isSealed = _lastState && isSkillsOn(_lastState) && isSealedCell(_lastState, cell.row, cell.col);
          var isForb = _lastState && isForbiddenCell(_lastState, cell.row, cell.col);
          if (isTaken || isSealed || isForb) {
            _hover = null;
            if (window.showToast) window.showToast(_t(isTaken ? 'toast_cell_taken' : isSealed ? 'gk_cell_sealed_toast' : 'gk_forbidden_move'));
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
        if (cell && _lastState) {
          if (_activeSkill === 'blow') {
            if (_lastState.board[cell.row][cell.col] !== 1 - _myColor) cell = null;
          } else if (_activeSkill === 'shift') {
            if (!_shiftFrom) {
              if (!isMovableStone(_lastState, cell.row, cell.col, _myColor)) cell = null;
            } else {
              var okTo = isAdjacent8(_shiftFrom, cell) && _lastState.board[cell.row][cell.col] === null && !isSealedCell(_lastState, cell.row, cell.col);
              var okSwitch = isMovableStone(_lastState, cell.row, cell.col, _myColor);
              if (!okTo && !okSwitch) cell = null;
            }
          } else if (_activeSkill === 'double') {
            var isFirst = _doubleFirst && _doubleFirst.row === cell.row && _doubleFirst.col === cell.col;
            if (_lastState.board[cell.row][cell.col] !== null || isSealedCell(_lastState, cell.row, cell.col) || isFirst) cell = null;
            else if (_doubleFirst && wouldCompleteFiveWithFirst(_lastState.board, _doubleFirst, cell.row, cell.col, _myColor)) cell = null;
          } else {
            if (_lastState.board[cell.row][cell.col] !== null || isForbiddenCell(_lastState, cell.row, cell.col) || (isSkillsOn(_lastState) && isSealedCell(_lastState, cell.row, cell.col))) {
              cell = null;
            }
          }
        }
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
      var skillsOn = isSkillsOn(state);
      var isFirst = _prevMoveLen === null || !_prevBoard;
      var isUndoOrReset = !isFirst && (mh.length < _prevMoveLen || (mh.length === 0 && _prevMoveLen > 0));
      var isJump = !isFirst && (mh.length - _prevMoveLen > 1);
      var isSingleMove = !isFirst && mh.length === _prevMoveLen + 1;
      var boardChanged = false;

      if (isFirst || isUndoOrReset || isJump) {
        stopAnim();
        var lm = mh.length > 0 ? mh[mh.length - 1] : null;
        if (lm && Number.isInteger(lm.row) && Number.isInteger(lm.col) && lm.skill !== 'blow' && lm.skill !== 'seal') {
          _lastMove = { row: lm.row, col: lm.col };
        } else if (lm && lm.skill === 'shift' && lm.to) {
          _lastMove = { row: lm.to.row, col: lm.to.col };
        } else if (lm && lm.skill === 'double' && Array.isArray(lm.stones) && lm.stones.length === 2) {
          _lastMove = { row: lm.stones[1].row, col: lm.stones[1].col };
        } else {
          _lastMove = null;
        }
      } else if (isSingleMove) {
        var lastEntry = mh[mh.length - 1];
        if (lastEntry && lastEntry.type === 'skill') {
          boardChanged = true;
          stopAnim();
          if (lastEntry.skill === 'blow' && Number.isInteger(lastEntry.row) && Number.isInteger(lastEntry.col)) {
            _lastMove = null;
            if (!reduced) _fx = { type: 'blow', row: lastEntry.row, col: lastEntry.col, start: ts, dur: FX_DUR };
          } else if (lastEntry.skill === 'seal' && Number.isInteger(lastEntry.row) && Number.isInteger(lastEntry.col)) {
            _lastMove = null;
            if (!reduced) _fx = { type: 'seal', row: lastEntry.row, col: lastEntry.col, start: ts, dur: FX_DUR };
          } else if (lastEntry.skill === 'shift' && lastEntry.from && lastEntry.to) {
            _lastMove = { row: lastEntry.to.row, col: lastEntry.to.col };
            if (!reduced) {
              _fx = { type: 'shift', row: lastEntry.from.row, col: lastEntry.from.col, start: ts, dur: FX_DUR };
              _anim = { row: lastEntry.to.row, col: lastEntry.to.col, start: ts, dur: PLACE_DUR };
              _lastMovePulse = { row: lastEntry.to.row, col: lastEntry.to.col, start: ts + PLACE_DUR, dur: PULSE_DUR };
            }
          } else if (lastEntry.skill === 'double' && Array.isArray(lastEntry.stones) && lastEntry.stones.length === 2) {
            _lastMove = { row: lastEntry.stones[1].row, col: lastEntry.stones[1].col };
            if (!reduced) {
              _anim = { row: lastEntry.stones[0].row, col: lastEntry.stones[0].col, start: ts, dur: PLACE_DUR };
              _anims = [{ row: lastEntry.stones[1].row, col: lastEntry.stones[1].col, start: ts, dur: PLACE_DUR }];
              _lastMovePulse = { row: lastEntry.stones[1].row, col: lastEntry.stones[1].col, start: ts + PLACE_DUR, dur: PULSE_DUR };
            }
          }
        } else {
          var placed = null;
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
      if (!_myTurn || boardChanged || turnChanged || isUndoOrReset || !skillsOn) {
        resetSkillTargeting();
      } else if (_activeSkill) {
        var myHand = state.skills && state.skills[playerIndex];
        var myUsed = state.skillsUsed && state.skillsUsed[playerIndex];
        if (!skillsUnlocked(state) || !Array.isArray(myHand) || myHand.indexOf(_activeSkill) < 0 || (Array.isArray(myUsed) && myUsed.indexOf(_activeSkill) >= 0)) {
          resetSkillTargeting();
        }
      }
      if (!_myTurn || boardChanged || turnChanged ||
          (!_activeSkill && _hover && (state.board[_hover.row][_hover.col] !== null || isForbiddenCell(state, _hover.row, _hover.col) || (skillsOn && isSealedCell(state, _hover.row, _hover.col))))) {
        _hover = null;
      }
      var rBadge = document.getElementById('gomokuRenjuBadge');
      if (rBadge) {
        var renjuOn = !skillsOn && !!(state._options && (state._options.renju === true || state._options.renju === 'true'));
        rBadge.style.display = renjuOn ? '' : 'none';
        if (renjuOn) rBadge.textContent = typeof _t === 'function' ? _t('gk_renju_badge') : '禁手已开';
      }
      _lastState = state;
      renderSkillPanel(state);
      if (skillsOn !== _prevSkillsOn) {
        _prevSkillsOn = skillsOn;
        resize();
      } else {
        var panelEl = document.getElementById('gkSkillPanel');
        if (skillsOn && panelEl && Math.abs(panelEl.offsetHeight - _lastPanelH) > 8) {
          _lastPanelH = panelEl.offsetHeight;
          resize();
        }
      }
      draw(state, ts);
      if (!reduced) ensureTick();
    }
  });

  function handleSkillCanvasClick(cell) {
    var st = _lastState;
    if (!st || !_myTurn || !_activeSkill) return;

    if (_activeSkill === 'blow') {
      if (st.board[cell.row][cell.col] !== 1 - _myColor) {
        if (window.showToast) window.showToast(tr('gk_sk_pick_opp_stone', 'Tap an opponent stone'));
        return;
      }
      if (isCoarsePointer()) {
        var sameB = _hover && _hover.row === cell.row && _hover.col === cell.col;
        if (!sameB) { _hover = cell; draw(st); return; }
      }
      var blowMove = { skill: 'blow', row: cell.row, col: cell.col };
      resetSkillTargeting();
      renderSkillPanel(st);
      draw(st);
      window.makeGameMove(blowMove);
      return;
    }

    if (_activeSkill === 'seal') {
      if (st.board[cell.row][cell.col] !== null) {
        if (window.showToast) window.showToast(tr('toast_cell_taken', 'That spot is taken'));
        return;
      }
      if (isSealedCell(st, cell.row, cell.col)) {
        if (window.showToast) window.showToast(tr('gk_cell_sealed_toast', 'That spot is sealed'));
        return;
      }
      if (isCoarsePointer()) {
        var sameS = _hover && _hover.row === cell.row && _hover.col === cell.col;
        if (!sameS) { _hover = cell; draw(st); return; }
      }
      var sealMove = { skill: 'seal', row: cell.row, col: cell.col };
      resetSkillTargeting();
      renderSkillPanel(st);
      draw(st);
      window.makeGameMove(sealMove);
      return;
    }

    if (_activeSkill === 'shift') {
      if (!_shiftFrom) {
        if (!isMovableStone(st, cell.row, cell.col, _myColor)) {
          if (window.showToast) window.showToast(tr('gk_sk_pick_own_movable', 'Tap one of your stones with an empty neighbor'));
          return;
        }
        _shiftFrom = { row: cell.row, col: cell.col };
        _hover = null;
        renderSkillPanel(st);
        draw(st);
        return;
      }
      if (_shiftFrom.row === cell.row && _shiftFrom.col === cell.col) {
        _shiftFrom = null;
        renderSkillPanel(st);
        draw(st);
        return;
      }
      if (st.board[cell.row][cell.col] === _myColor && isMovableStone(st, cell.row, cell.col, _myColor)) {
        _shiftFrom = { row: cell.row, col: cell.col };
        renderSkillPanel(st);
        draw(st);
        return;
      }
      if (isAdjacent8(_shiftFrom, cell) && st.board[cell.row][cell.col] === null && !isSealedCell(st, cell.row, cell.col)) {
        var shiftMove = { skill: 'shift', from: { row: _shiftFrom.row, col: _shiftFrom.col }, to: { row: cell.row, col: cell.col } };
        resetSkillTargeting();
        renderSkillPanel(st);
        draw(st);
        window.makeGameMove(shiftMove);
        return;
      }
      if (window.showToast) window.showToast(tr('gk_sk_pick_neighbor', 'Tap a highlighted empty neighbor'));
      return;
    }

    if (_activeSkill === 'double') {
      if (_doubleFirst && _doubleFirst.row === cell.row && _doubleFirst.col === cell.col) {
        _doubleFirst = null;
        renderSkillPanel(st);
        draw(st);
        return;
      }
      if (st.board[cell.row][cell.col] !== null) {
        if (window.showToast) window.showToast(tr('toast_cell_taken', 'That spot is taken'));
        return;
      }
      if (isSealedCell(st, cell.row, cell.col)) {
        if (window.showToast) window.showToast(tr('gk_cell_sealed_toast', 'That spot is sealed'));
        return;
      }
      if (!_doubleFirst) {
        _doubleFirst = { row: cell.row, col: cell.col };
        _hover = null;
        renderSkillPanel(st);
        draw(st);
        return;
      }
      if (wouldCompleteFiveWithFirst(st.board, _doubleFirst, cell.row, cell.col, _myColor)) {
        if (window.showToast) window.showToast(tr('gk_double_no_five_toast', 'The second stone cannot complete five'));
        return;
      }
      var dblMove = { skill: 'double', stones: [{ row: _doubleFirst.row, col: _doubleFirst.col }, { row: cell.row, col: cell.col }] };
      resetSkillTargeting();
      renderSkillPanel(st);
      draw(st);
      window.makeGameMove(dblMove);
    }
  }

  function renderSkillPanel(state) {
    var panel = document.getElementById('gkSkillPanel');
    var layout = document.getElementById('gomokuLayout');
    if (!panel || !layout) return;
    var skillsOn = isSkillsOn(state);
    var sideways = skillsOn && window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    if (layout && layout.classList) {
      layout.classList.toggle('is-skills', skillsOn);
      layout.classList.toggle('is-sideways', sideways);
    }
    if (!skillsOn) {
      _lastPanelKey = '';
      return;
    }

    var me = (_myColor === 0 || _myColor === 1) ? _myColor : 0;
    var opp = 1 - me;
    var skills = Array.isArray(state.skills) ? state.skills : [[], []];
    var used = Array.isArray(state.skillsUsed) ? state.skillsUsed : [[], []];
    var myHand = Array.isArray(skills[me]) ? skills[me] : [];
    var oppHand = Array.isArray(skills[opp]) ? skills[opp] : [];
    var myUsed = Array.isArray(used[me]) ? used[me] : [];
    var oppUsed = Array.isArray(used[opp]) ? used[opp] : [];
    var placed = Array.isArray(state.placedCount) ? state.placedCount : [0, 0];
    var unlocked = skillsUnlocked(state);
    var isSpectator = _myColor !== 0 && _myColor !== 1;

    var key = JSON.stringify([me, myHand, oppHand, myUsed, oppUsed, placed, _myTurn, _activeSkill, _shiftFrom, _doubleFirst, state.winner, window.__UI_LANG || window.__ACTIVE_LANG]);
    if (key === _lastPanelKey) return;
    _lastPanelKey = key;

    var oppPills = oppHand.map(function(sk) {
      var isU = oppUsed.indexOf(sk) >= 0;
      return '<span class="gk-sk-pill' + (isU ? ' is-used' : '') + '">' + (SKILL_ICONS[sk] || '') + ' ' + esc(tr('gk_sk_' + sk, sk)) + '</span>';
    }).join('');

    var myBtns = myHand.map(function(sk) {
      var isU = myUsed.indexOf(sk) >= 0;
      var active = _activeSkill === sk;
      var disabled = isSpectator || !_myTurn || !unlocked || isU || state.winner !== null;
      return '<button type="button" class="gk-sk-btn' + (active ? ' is-active' : '') + (isU ? ' is-used' : '') + '" data-skill="' + esc(sk) + '"' + (disabled ? ' disabled' : '') + ' title="' + esc(tr('gk_sk_desc_' + sk, '')) + '">' +
        '<span>' + (SKILL_ICONS[sk] || '') + '</span><span>' + esc(tr('gk_sk_' + sk, sk)) + '</span></button>';
    }).join('');

    var statusHtml = '';
    if (_activeSkill && _myTurn && state.winner === null) {
      var tipKey = 'gk_sk_tip_' + _activeSkill;
      if (_activeSkill === 'shift' && _shiftFrom) tipKey = 'gk_sk_tip_shift_to';
      if (_activeSkill === 'double' && _doubleFirst) tipKey = 'gk_sk_tip_double_2';
      statusHtml = '<div class="gk-sk-status is-tip">' +
        '<span class="gk-sk-tip-text">' + esc(tr(tipKey, _activeSkill)) + '</span>' +
        '<button type="button" class="gk-sk-cancel" id="gkSkCancelBtn">' + esc(tr('cancel', 'Cancel')) + '</button>' +
      '</div>';
    } else if (!unlocked && state.winner === null) {
      var lockText = tr('gk_sk_locked_count', 'Skills unlock at 3 stones each (%a/3 · %b/3)')
        .replace('%a', String(Math.min(3, placed[0] || 0)))
        .replace('%b', String(Math.min(3, placed[1] || 0)));
      statusHtml = '<div class="gk-sk-status"><span class="gk-sk-tip-text">' + esc(lockText) + '</span></div>';
    } else if (_myTurn && !isSpectator && state.winner === null) {
      statusHtml = '<div class="gk-sk-status"><span class="gk-sk-tip-text">' + esc(tr('gk_sk_ready_hint', 'Place a stone or use one skill')) + '</span></div>';
    }

    panel.innerHTML =
      '<div class="gk-sk-row"><span class="gk-sk-row-lbl">' + esc(tr('gk_sk_opp', 'Opp')) + '</span><div class="gk-sk-pills">' + oppPills + '</div></div>' +
      '<div class="gk-sk-row is-mine"><div class="gk-sk-btns">' + myBtns + '</div></div>' +
      statusHtml;

    panel.querySelectorAll('.gk-sk-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        if (btn.disabled) return;
        var sk = btn.getAttribute('data-skill');
        if (_activeSkill === sk) {
          resetSkillTargeting();
        } else {
          resetSkillTargeting();
          _activeSkill = sk;
        }
        renderSkillPanel(_lastState);
        if (_lastState) draw(_lastState);
      });
    });
    var cancelBtn = document.getElementById('gkSkCancelBtn');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', function() {
        resetSkillTargeting();
        renderSkillPanel(_lastState);
        if (_lastState) draw(_lastState);
      });
    }
  }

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
    if (_anims.length > 0) {
      _anims = _anims.filter(function(a) { return ts - a.start < a.dur; });
    }
    if (_lastMovePulse && ts - _lastMovePulse.start >= _lastMovePulse.dur) _lastMovePulse = null;
    if (_fx && ts - _fx.start >= _fx.dur) _fx = null;
    if (_lastState) draw(_lastState, ts);
    ensureTick();
  }

  function resize() {
    if (!canvas) return;
    var wrap = document.getElementById('gomokuWrap');
    var layout = document.getElementById('gomokuLayout');
    if (!wrap) return;
    var skillsOn = isSkillsOn(_lastState);
    var sideways = skillsOn && window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    if (layout && layout.classList) {
      layout.classList.toggle('is-skills', skillsOn);
      layout.classList.toggle('is-sideways', sideways);
    }
    // Square board: fit both the stage width and the height left below it
    var fit = window.boardFit((layout && layout.parentElement) || wrap.parentElement);
    var size;
    if (skillsOn && sideways) {
      size = Math.floor(Math.min(fit.w - 202, fit.h - 4, 900));
      if (size < 160) size = Math.floor(Math.min(fit.w, fit.h, 160));
    } else if (skillsOn) {
      var panel = document.getElementById('gkSkillPanel');
      var ph = (panel && panel.offsetHeight > 0) ? panel.offsetHeight : (window.innerWidth < 520 ? 132 : 112);
      _lastPanelH = ph;
      size = Math.floor(Math.min(fit.w, fit.h - ph - 40, 900));
      if (size < 200) size = Math.floor(Math.min(fit.w, 200));
    } else {
      size = Math.floor(Math.min(fit.w, fit.h, 900));
    }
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
        for (var ai = 0; ai < _anims.length; ai++) {
          var aa = _anims[ai];
          if (aa.row === row && aa.col === col && ts - aa.start < aa.dur) {
            var ta = Math.max(0, Math.min((ts - aa.start) / aa.dur, 1));
            radius = baseR * (0.6 + 0.4 * (1 - Math.pow(1 - ta, 3)));
          }
        }
        stone(cx, cy, radius, state.board[row][col] === 0);
      }
    }

    // Draw active seals with turn countdown
    if (isSkillsOn(state) && Array.isArray(state.seals) && state.seals.length > 0) {
      for (var sl = 0; sl < state.seals.length; sl++) {
        var seal = state.seals[sl];
        if (!seal || !(seal.turnsLeft > 0)) continue;
        var sx = padding + seal.col * cellSize;
        var sy = padding + seal.row * cellSize;
        var sr = cellSize * 0.42;
        ctx.save();
        ctx.fillStyle = 'rgba(72, 52, 36, 0.84)';
        ctx.strokeStyle = '#f3d9a4';
        ctx.lineWidth = Math.max(1.5, cellSize * 0.07);
        roundRect(sx - sr, sy - sr, sr * 2, sr * 2, Math.max(4, sr * 0.35));
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff6e0';
        ctx.font = '700 ' + Math.max(10, Math.floor(cellSize * 0.48)) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(seal.turnsLeft), sx, sy + 0.5);
        ctx.restore();
      }
    }

    // Draw skill targeting overlays
    if (_activeSkill && _myTurn && isSkillsOn(state)) {
      if (_activeSkill === 'blow') {
        ctx.save();
        ctx.strokeStyle = 'rgba(214, 48, 49, 0.82)';
        ctx.lineWidth = Math.max(1.6, cellSize * 0.08);
        ctx.setLineDash([3, 2]);
        for (var br = 0; br < SIZE; br++) {
          for (var bc = 0; bc < SIZE; bc++) {
            if (state.board[br][bc] === 1 - _myColor) {
              ctx.beginPath();
              ctx.arc(padding + bc * cellSize, padding + br * cellSize, baseR + 1.5, 0, Math.PI * 2);
              ctx.stroke();
            }
          }
        }
        ctx.restore();
      } else if (_activeSkill === 'shift') {
        ctx.save();
        if (!_shiftFrom) {
          ctx.strokeStyle = 'rgba(200, 164, 92, 0.9)';
          ctx.lineWidth = Math.max(1.8, cellSize * 0.09);
          for (var sfr = 0; sfr < SIZE; sfr++) {
            for (var sfc = 0; sfc < SIZE; sfc++) {
              if (isMovableStone(state, sfr, sfc, _myColor)) {
                ctx.beginPath();
                ctx.arc(padding + sfc * cellSize, padding + sfr * cellSize, baseR + 2, 0, Math.PI * 2);
                ctx.stroke();
              }
            }
          }
        } else {
          ctx.strokeStyle = '#d4a024';
          ctx.lineWidth = Math.max(2.2, cellSize * 0.11);
          ctx.beginPath();
          ctx.arc(padding + _shiftFrom.col * cellSize, padding + _shiftFrom.row * cellSize, baseR + 2.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = 'rgba(90, 158, 111, 0.34)';
          ctx.strokeStyle = '#3f8a57';
          ctx.lineWidth = Math.max(1.4, cellSize * 0.07);
          for (var dsr = -1; dsr <= 1; dsr++) {
            for (var dsc = -1; dsc <= 1; dsc++) {
              if (dsr === 0 && dsc === 0) continue;
              var trr = _shiftFrom.row + dsr, tcc = _shiftFrom.col + dsc;
              if (trr < 0 || trr >= SIZE || tcc < 0 || tcc >= SIZE) continue;
              if (state.board[trr][tcc] !== null || isSealedCell(state, trr, tcc)) continue;
              ctx.beginPath();
              ctx.arc(padding + tcc * cellSize, padding + trr * cellSize, cellSize * 0.28, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
          }
        }
        ctx.restore();
      } else if (_activeSkill === 'double' && _doubleFirst) {
        var dfx = padding + _doubleFirst.col * cellSize;
        var dfy = padding + _doubleFirst.row * cellSize;
        stone(dfx, dfy, baseR, _myColor === 0, 0.65);
        ctx.save();
        ctx.strokeStyle = '#d4a024';
        ctx.lineWidth = Math.max(1.8, cellSize * 0.09);
        ctx.beginPath();
        ctx.arc(dfx, dfy, baseR + 1.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = _myColor === 0 ? '#fff6e0' : '#1a1a1a';
        ctx.font = '700 ' + Math.max(10, Math.floor(cellSize * 0.44)) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('1', dfx, dfy + 0.5);
        // Mark nearby empty cells where a 2nd stone would illegally complete five
        ctx.strokeStyle = 'rgba(214, 48, 49, 0.68)';
        ctx.lineWidth = Math.max(1.5, cellSize * 0.08);
        ctx.lineCap = 'round';
        var xHalf = cellSize * 0.19;
        for (var dr5 = 0; dr5 < SIZE; dr5++) {
          for (var dc5 = 0; dc5 < SIZE; dc5++) {
            if (state.board[dr5][dc5] !== null || isSealedCell(state, dr5, dc5)) continue;
            if (dr5 === _doubleFirst.row && dc5 === _doubleFirst.col) continue;
            if (wouldCompleteFiveWithFirst(state.board, _doubleFirst, dr5, dc5, _myColor)) {
              var wx = padding + dc5 * cellSize;
              var wy = padding + dr5 * cellSize;
              ctx.beginPath();
              ctx.moveTo(wx - xHalf, wy - xHalf);
              ctx.lineTo(wx + xHalf, wy + xHalf);
              ctx.moveTo(wx + xHalf, wy - xHalf);
              ctx.lineTo(wx - xHalf, wy + xHalf);
              ctx.stroke();
            }
          }
        }
        ctx.restore();
      }
    }

    if (_fx) {
      var fxElapsed = ts - _fx.start;
      if (fxElapsed >= 0 && fxElapsed < _fx.dur) {
        var fxP = Math.max(0, Math.min(fxElapsed / _fx.dur, 1));
        var fxX = padding + _fx.col * cellSize;
        var fxY = padding + _fx.row * cellSize;
        ctx.save();
        var fxColor = _fx.type === 'blow' ? '214, 48, 49' : (_fx.type === 'seal' ? '218, 165, 65' : '90, 158, 111');
        ctx.strokeStyle = 'rgba(' + fxColor + ', ' + (0.85 * (1 - fxP)).toFixed(3) + ')';
        ctx.lineWidth = Math.max(2, cellSize * 0.1) * (1 - 0.3 * fxP);
        ctx.beginPath();
        ctx.arc(fxX, fxY, cellSize * (0.28 + 0.42 * fxP), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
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

    var hasGhost = !!(
      _hover && _myTurn &&
      (!_activeSkill || _activeSkill === 'double') &&
      state.board[_hover.row][_hover.col] === null &&
      !isForbiddenCell(state, _hover.row, _hover.col) &&
      !(isSkillsOn(state) && isSealedCell(state, _hover.row, _hover.col))
    );
    var hasSkillGhost = !!(
      _hover && _myTurn &&
      (_activeSkill === 'seal' || _activeSkill === 'blow')
    );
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
    } else if (hasSkillGhost) {
      var sgx = padding + _hover.col * cellSize;
      var sgy = padding + _hover.row * cellSize;
      ctx.save();
      ctx.strokeStyle = _activeSkill === 'blow' ? '#c0392b' : '#d4a024';
      ctx.lineWidth = Math.max(2, cellSize * 0.1);
      ctx.beginPath();
      ctx.arc(sgx, sgy, baseR + 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (window.setStageHint) window.setStageHint(isCoarsePointer() && (hasGhost || hasSkillGhost) && !_tapHintDismissed ? _t('board_tap_again') : '');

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
