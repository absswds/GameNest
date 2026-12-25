// public/js/renderers/sudoku.js
// Sudoku — Multiplayer speed race renderer. Canvas grid + number pad + lives + hints + timer.
(function () {
  window.gameRenderers = window.gameRenderers || new Map();

  var N = 9;
  var canvas, ctx, _layout = { ox: 0, oy: 0, cell: 0, size: 0 };
  var _selected = null;   // {r, c} cell chosen by the player
  var _pending = null;    // {r, c, val} fill sent to server, awaiting resolution
  var _flash = null;      // {r, c, start} red-flash animation for a wrong fill
  var _flashRaf = null;
  var _timerEnd = 0;      // epoch ms when the game ended (freeze timer display)
  var _timerRaf = null;   // interval handle for the live timer
  var _inited = false;
  var _container = null;
  var _playerIndex = 0;
  var _prevOppsHtml = '';
  var SIDE_W = 230;       // side panel width on wide screens

  // Pure client-side pencil-mark helpers (kept pure and exposed for unit tests)
  var SudokuNotes = {
    create: function () {
      var grid = [];
      for (var r = 0; r < N; r++) {
        var row = [];
        for (var c = 0; c < N; c++) row.push([]);
        grid.push(row);
      }
      return grid;
    },
    clone: function (notes) {
      var out = SudokuNotes.create();
      if (!Array.isArray(notes)) return out;
      for (var r = 0; r < N; r++) {
        var srcRow = Array.isArray(notes[r]) ? notes[r] : [];
        for (var c = 0; c < N; c++) {
          var srcCell = Array.isArray(srcRow[c]) ? srcRow[c] : [];
          var seen = {};
          var vals = [];
          for (var i = 0; i < srcCell.length; i++) {
            var d = parseInt(srcCell[i], 10);
            if (d >= 1 && d <= 9 && !seen[d]) {
              seen[d] = true;
              vals.push(d);
            }
          }
          vals.sort(function (a, b) { return a - b; });
          out[r][c] = vals;
        }
      }
      return out;
    },
    toggle: function (notes, r, c, digit) {
      var d = parseInt(digit, 10);
      var out = SudokuNotes.clone(notes);
      if (r < 0 || r >= N || c < 0 || c >= N || !(d >= 1 && d <= 9)) return out;
      var list = out[r][c];
      var idx = list.indexOf(d);
      if (idx >= 0) list.splice(idx, 1);
      else {
        list.push(d);
        list.sort(function (a, b) { return a - b; });
      }
      return out;
    },
    clearCell: function (notes, r, c) {
      var out = SudokuNotes.clone(notes);
      if (r >= 0 && r < N && c >= 0 && c < N) out[r][c] = [];
      return out;
    },
    onPlace: function (notes, r, c, digit) {
      var d = parseInt(digit, 10);
      var out = SudokuNotes.clone(notes);
      if (r < 0 || r >= N || c < 0 || c >= N) return out;
      out[r][c] = [];
      if (!(d >= 1 && d <= 9)) return out;
      var br = Math.floor(r / 3) * 3;
      var bc = Math.floor(c / 3) * 3;
      for (var i = 0; i < N; i++) {
        var ri = out[r][i].indexOf(d);
        if (ri >= 0) out[r][i].splice(ri, 1);
        var ci = out[i][c].indexOf(d);
        if (ci >= 0) out[i][c].splice(ci, 1);
      }
      for (var rr = br; rr < br + 3; rr++) {
        for (var cc = bc; cc < bc + 3; cc++) {
          var bi = out[rr][cc].indexOf(d);
          if (bi >= 0) out[rr][cc].splice(bi, 1);
        }
      }
      return out;
    },
    syncWithBoard: function (notes, board, prevVals) {
      var out = SudokuNotes.clone(notes);
      var changed = false;
      if (!Array.isArray(board)) return { notes: out, changed: false };
      for (var r = 0; r < N && r < board.length; r++) {
        var row = board[r] || [];
        for (var c = 0; c < N && c < row.length; c++) {
          var val = row[c] && row[c].value ? row[c].value : 0;
          if (val >= 1 && val <= 9) {
            var prev = prevVals && prevVals[r] ? prevVals[r][c] : 0;
            if (prevVals && prev === 0) {
              out = SudokuNotes.onPlace(out, r, c, val);
              changed = true;
            } else if (out[r][c].length > 0) {
              out[r][c] = [];
              changed = true;
            }
          }
        }
      }
      return { notes: out, changed: changed };
    },
  };
  window._sudokuNotes = SudokuNotes;

  var _notes = SudokuNotes.create();
  var _notesMode = false;
  var _loadedNotesKey = null;
  var _prevBoardVals = null;

  function isZh() {
    if (window.__ACTIVE_LANG) return window.__ACTIVE_LANG === 'zh';
    return typeof navigator !== 'undefined' && /^zh/i.test(navigator.language || '');
  }

  function getRoomId() {
    try {
      var sid = window.sessionStorage && window.sessionStorage.getItem('roomId');
      if (sid) return sid;
    } catch (e) {}
    try {
      var gs = window.GNSession && window.GNSession.get && window.GNSession.get();
      if (gs && gs.roomId) return String(gs.roomId);
    } catch (e) {}
    return 'default';
  }

  function notesStorageKey() {
    return 'gn_su_notes_' + getRoomId();
  }

  function loadNotesForState(state) {
    if (!state || !Array.isArray(state.board) || state.board.length !== N) return;
    var st = state.startTime || 0;
    var key = getRoomId() + ':' + st;
    if (_loadedNotesKey === key) return;
    _loadedNotesKey = key;
    _notes = SudokuNotes.create();
    _prevBoardVals = null;
    try {
      var raw = window.sessionStorage && window.sessionStorage.getItem(notesStorageKey());
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          && (parsed.startTime || 0) === st && Array.isArray(parsed.notes)) {
          _notes = SudokuNotes.clone(parsed.notes);
        }
      }
    } catch (e) {}
  }

  function saveNotes(state) {
    try {
      if (!window.sessionStorage) return;
      var payload = {
        startTime: (state && state.startTime) || 0,
        notes: _notes,
      };
      window.sessionStorage.setItem(notesStorageKey(), JSON.stringify(payload));
    } catch (e) {}
  }

  function snapshotBoardVals(board) {
    var vals = [];
    for (var r = 0; r < N; r++) {
      var row = [];
      for (var c = 0; c < N; c++) {
        row.push((board[r] && board[r][c] && board[r][c].value) || 0);
      }
      vals.push(row);
    }
    return vals;
  }

  function gi(name) { return window.GameIcons ? window.GameIcons.svg(name) : ''; }
  var escHtml = window.escapeHtml;

  function digitCounts(board) {
    var cnt = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    if (!board) return cnt;
    for (var r = 0; r < board.length; r++) {
      for (var c = 0; c < (board[r] || []).length; c++) {
        var v = board[r][c] && board[r][c].value;
        if (v >= 1 && v <= 9) cnt[v]++;
      }
    }
    return cnt;
  }

  var ACCENT = '#c8a45c';
  var ACCENT_SOFT = 'rgba(200,164,92,0.18)';

  // _t returns the key when missing; provide sane fallbacks so the renderer
  // works without dedicated lang keys (lang files are managed separately).
  function t(key, fallback) {
    var v = window._t ? window._t(key) : key;
    return v === key ? fallback : v;
  }

  var STYLES = ''
    + '.su-wrap{display:flex;flex-direction:column;align-items:center;gap:8px;width:100%;}'
    + '.su-pad-box{display:flex;flex-direction:column;align-items:center;gap:8px;width:100%;}'
    + '.su-status{text-align:center;font-size:15px;font-weight:700;min-height:22px;letter-spacing:.3px;}'
    + '.su-top-meta{display:flex;align-items:center;justify-content:center;gap:14px;width:100%;}'
    + '.su-timer{text-align:center;font-size:14px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--text-muted);min-height:20px;letter-spacing:.5px;}'
    + '.su-lives{display:flex;gap:4px;font-size:20px;line-height:1;min-height:24px;align-items:center;}'
    + '.su-lives .hp{transition:transform .2s,opacity .2s;}'
    + '.su-lives .hp.lost{opacity:.25;transform:scale(.7);}'
    + '.su-opps{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;width:100%;max-width:380px;}'
    + '.su-opps:empty{display:none;}'
    + '.su-opp{position:relative;display:inline-flex;align-items:center;gap:6px;padding:3px 9px 5px;border-radius:10px;background:var(--surface);border:1px solid var(--border);font-size:12px;overflow:hidden;min-width:0;max-width:150px;}'
    + '.su-opp.out{opacity:.5;}'
    + '.su-opp-nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text-muted);}'
    + '.su-opp b{font-variant-numeric:tabular-nums;font-weight:800;}'
    + '.su-opp i{position:absolute;left:0;bottom:0;height:2.5px;background:var(--accent);border-radius:2px;transition:width .35s;}'
    + '.su-opp.out i{background:#e74c3c;}'
    + '.su-board-wrap{display:flex;justify-content:center;touch-action:manipulation;}'
    + '.su-board-wrap canvas{display:block;border-radius:12px;box-shadow:0 4px 18px rgba(0,0,0,.18);touch-action:manipulation;}'
    + '.su-controls{display:flex;gap:8px;width:100%;max-width:360px;align-items:center;}'
    + '.su-hint{flex:1;height:48px;border:1px solid var(--border);border-radius:12px;background:var(--surface);font-size:15px;font-weight:700;color:var(--text);cursor:pointer;transition:transform .08s,background .15s;user-select:none;-webkit-user-select:none;display:flex;align-items:center;justify-content:center;gap:6px;}'
    + '.su-hint:active{transform:scale(.95);}'
    + '.su-hint[disabled]{opacity:.35;cursor:default;}'
    + '.su-hint-badge{font-size:13px;font-weight:600;color:var(--accent);}'
    + '.su-notes-btn{flex:1;height:48px;border:1px solid var(--border);border-radius:12px;background:var(--surface);font-size:15px;font-weight:700;color:var(--text);cursor:pointer;transition:transform .08s,background .15s,border-color .15s;user-select:none;-webkit-user-select:none;display:flex;align-items:center;justify-content:center;gap:6px;}'
    + '.su-notes-btn:active{transform:scale(.95);}'
    + '.su-notes-btn.active{background:var(--accent);color:#1a1a1a;border-color:var(--accent);}'
    + '.su-notes-btn[disabled]{opacity:.35;cursor:default;}'
    + '.su-pad{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;width:100%;max-width:360px;}'
    + '.su-num{position:relative;display:inline-flex;align-items:center;justify-content:center;height:52px;border:1px solid var(--border);border-radius:12px;background:var(--surface);font-size:20px;font-weight:700;color:var(--text);cursor:pointer;transition:transform .08s,background .15s,opacity .15s;user-select:none;-webkit-user-select:none;}'
    + '.su-num:active{transform:scale(.93);}'
    + '.su-num.selected{background:var(--accent);color:#1a1a1a;border-color:var(--accent);}'
    + '.su-pad.notes-mode .su-num[data-v]{border-style:dashed;}'
    + '.su-num.note-on{border-color:var(--accent);border-style:solid;box-shadow:inset 0 0 0 1.5px var(--accent);}'
    + '.su-num[disabled]{opacity:.35;cursor:default;}'
    + '.su-num.done{opacity:.22;background:var(--bg);color:var(--text-muted);}'
    + '.su-num-rem{position:absolute;top:4px;right:6px;font-size:10px;font-weight:700;line-height:1;color:var(--text-muted);font-variant-numeric:tabular-nums;pointer-events:none;}'
    + '.su-num.selected .su-num-rem{color:#1a1a1a;}'
    + '.su-num-clear{font-size:14px;padding:0;white-space:nowrap;color:var(--text-muted);}'
    + '@media(min-width:768px){.su-num{height:60px;font-size:22px;}}'
    // wide screens: own stats on the left, digit counts + tips on the right
    + '.su{display:flex;justify-content:center;align-items:flex-start;gap:24px;width:100%;}'
    + '.su-main{flex:1 1 0;min-width:0;display:flex;justify-content:center;}'
    + '.su.wide .su-main{flex:0 1 auto;}'
    + '.su-side{display:none;width:' + SIDE_W + 'px;flex:none;flex-direction:column;gap:12px;}'
    + '.su.wide .su-side{display:flex;}'
    + '.su.wide .su-top-meta,.su.wide .su-timer,.su.wide .su-lives,.su.wide .su-opps{display:none;}'
    + '.su-opp-row{position:relative;display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:8px;overflow:hidden;}'
    + '.su-opp-row + .su-opp-row{margin-top:2px;}'
    + '.su-opp-row.out{opacity:.55;}'
    + '.su-opp-row span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}'
    + '.su-opp-row b{font-variant-numeric:tabular-nums;}'
    + '.su-opp-row i{position:absolute;left:0;bottom:0;height:2.5px;background:var(--accent);border-radius:2px;transition:width .35s;}'
    + '.su-opp-row.out i{background:#e74c3c;}'
    + '.su-card{padding:12px 14px;border-radius:var(--radius-sm);background:var(--bg);font-size:13px;}'
    + '.su-label{display:flex;justify-content:space-between;gap:8px;font-size:12px;font-weight:600;color:var(--text-muted);margin-bottom:8px;}'
    + '.su-label span{font-weight:400;white-space:nowrap;}'
    + '.su-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px 8px;}'
    + '.su-stats .big{grid-column:1/-1;}'
    + '.su-stats b{display:block;font-size:20px;font-weight:800;line-height:1.2;font-variant-numeric:tabular-nums;}'
    + '.su-stats .big b{font-size:34px;}'
    + '.su-stats em{display:block;font-style:normal;font-size:11px;color:var(--text-muted);}'
    + '.su-bar{height:6px;border-radius:3px;background:var(--surface);overflow:hidden;margin-top:8px;}'
    + '.su-bar i{display:block;height:100%;background:var(--accent);border-radius:3px;transition:width .4s;}'
    + '.su-hearts{display:flex;gap:3px;font-size:18px;line-height:1.2;}'
    + '.su-digits{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;}'
    + '.su-dg{display:flex;align-items:baseline;justify-content:center;gap:4px;padding:8px 0;border-radius:10px;background:var(--surface);}'
    + '.su-dg b{font-size:18px;font-weight:800;}'
    + '.su-dg span{font-size:12px;color:var(--text-muted);font-variant-numeric:tabular-nums;}'
    + '.su-dg.done{opacity:.35;}'
    + '.su-tips ol{margin:0;padding-left:18px;display:grid;gap:6px;color:var(--text-muted);line-height:1.5;}'
    // sideways landscape phones
    + '.su.sideways{gap:10px;align-items:center;}'
    + '.su.sideways .su-wrap{gap:4px;}'
    + '.su.sideways .su-status{font-size:12px;min-height:16px;line-height:1.2;}'
    + '.su.sideways #suLeft{width:155px;gap:6px;overflow-y:auto;}'
    + '.su.sideways #suRight{width:196px;gap:6px;overflow-y:auto;}'
    + '.su.sideways #suRightInfo{display:none;}'
    + '.su.sideways .su-pad-box{gap:5px;}'
    + '.su.sideways .su-controls{max-width:none;}'
    + '.su.sideways .su-hint,.su.sideways .su-notes-btn{height:38px;min-height:38px;font-size:13px;border-radius:9px;}'
    + '.su.sideways .su-pad{gap:4px;max-width:none;grid-template-columns:repeat(5,1fr);}'
    + '.su.sideways .su-num{height:38px;min-width:36px;font-size:16px;border-radius:9px;padding:0;}'
    + '.su.sideways .su-num-rem{top:2px;right:4px;font-size:9px;}'
    + '.su.sideways .su-opps{display:none;}'
    + '.su.sideways .su-num-clear{font-size:12px;}'
    + '.su.sideways .su-card{padding:6px 8px;font-size:11px;}'
    + '.su.sideways .su-label{font-size:11px;margin-bottom:4px;}'
    + '.su.sideways .su-stats{gap:4px 6px;}'
    + '.su.sideways .su-stats b{font-size:13px;}'
    + '.su.sideways .su-stats .big b{font-size:18px;}'
    + '.su.sideways .su-hearts{font-size:14px;}';

  function updateSides(state) {
    var left = document.getElementById('suLeft');
    var right = document.getElementById('suRightInfo') || document.getElementById('suRight');
    if (!left || !right || !state || !state.board) return;
    var blanks = state.blanks || 1, done = state.doneCount || 0;
    var pct = Math.min(100, Math.round(done / blanks * 100));
    var lives = state.lives || 0, hearts = '', i;
    for (i = 0; i < 3; i++) hearts += '<span style="' + (i < lives ? '' : 'opacity:.25') + '">' + gi('heart') + '</span>';
    var oppCard = '';
    if (Array.isArray(state.counts) && state.counts.length > 1) {
      var oppRows = '';
      for (i = 0; i < state.counts.length; i++) {
        if (i === _playerIndex) continue;
        var opPct = Math.min(100, Math.round((state.counts[i] || 0) / blanks * 100));
        var opOut = Array.isArray(state.eliminatedAll) ? !!state.eliminatedAll[i] : (Array.isArray(state.eliminated) ? !!state.eliminated[i] : false);
        var opName = typeof window.getPlayerName === 'function' ? window.getPlayerName(i) : ('P' + (i + 1));
        oppRows += '<div class="su-opp-row' + (opOut ? ' out' : '') + '"><span>' + escHtml(opName) + (opOut ? ' ' + gi('skull') : '') + '</span><b>' + opPct + '%</b><i style="width:' + opPct + '%"></i></div>';
      }
      if (oppRows) oppCard = '<div class="su-card"><div class="su-label">' + t('sudoku_side_race', 'Opponents') + '</div>' + oppRows + '</div>';
    }
    left.innerHTML =
      '<div class="su-card su-stats">' +
        '<div class="big"><em>' + t('sudoku_progress', 'Progress') + '</em><b>' + pct + '%</b></div>' +
        '<div><em>' + t('sudoku_side_filled', 'Filled') + '</em><b>' + done + ' / ' + blanks + '</b></div>' +
        '<div><em>' + t('sudoku_side_time', 'Time') + '</em><b id="suTimerSide">--:--</b></div>' +
        '<div><em>' + t('sudoku_side_lives', 'Lives') + '</em><div class="su-hearts">' + hearts + '</div></div>' +
        '<div><em>' + t('sudoku_hint', 'Hint') + '</em><b>×' + (state.hints || 0) + '</b></div>' +
      '</div>' +
      '<div class="su-card"><div class="su-label">' + t('sudoku_side_bar', 'Blanks left') + '<span>' + (blanks - done) + '</span></div>' +
        '<div class="su-bar"><i style="width:' + pct + '%"></i></div></div>' +
      oppCard;

    var cnt = digitCounts(state.board), dg = '';
    for (i = 1; i <= 9; i++) {
      dg += '<div class="su-dg' + (cnt[i] >= 9 ? ' done' : '') + '"><b>' + i + '</b><span>×' + Math.max(0, 9 - cnt[i]) + '</span></div>';
    }
    right.innerHTML =
      '<div class="su-card"><div class="su-label">' + t('sudoku_side_digits', 'Digits left') + '</div><div class="su-digits">' + dg + '</div></div>' +
      '<div class="su-card su-tips"><div class="su-label">' + t('sudoku_side_tips', 'How to play') + '</div><ol>' +
        '<li>' + t('sudoku_tip_1', 'Tap a blank cell, then a digit') + '</li><li>' + t('sudoku_tip_2', 'Each row, column and 3x3 box holds 1-9 once') + '</li>' +
        '<li>' + t('sudoku_tip_3', 'A wrong digit costs a life') + '</li><li>' + t('sudoku_tip_4', 'First to finish wins') + '</li></ol></div>';
  }

  function computeLayout() {
    var wrap = _container && _container.querySelector('.su');
    var sideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    var fitEl = sideways && (_container && _container.closest && _container.closest('.board-wrap')) || _container;
    var fit = window.boardFit && fitEl ? window.boardFit(fitEl) : { w: window.innerWidth - 24, h: window.innerHeight - 160 };
    var sideL = 155, sideR = 196;
    var wide = sideways
      ? fit.w >= 130 + sideL + sideR + 20
      : (fit.w >= 380 + SIDE_W * 2 + 72 && fit.h >= 520);
    if (wrap) {
      wrap.classList.toggle('sideways', sideways);
      wrap.classList.toggle('wide', wide);
    }
    var padBox = document.getElementById('suPadBox');
    var rightPad = document.getElementById('suRightPad');
    var midWrap = _container && _container.querySelector('.su-wrap');
    if (padBox && rightPad && midWrap) {
      var targetParent = (sideways && wide) ? rightPad : midWrap;
      if (padBox.parentNode !== targetParent) targetParent.appendChild(padBox);
    }
    var maxBoard;
    if (sideways) {
      var statusEl = document.getElementById('suStatus');
      var extraH = (statusEl ? statusEl.offsetHeight : 16) + 6;
      var availW = wide ? (fit.w - sideL - sideR - 24) : (fit.w - 12);
      maxBoard = Math.max(120, Math.min(availW, fit.h - extraH));
    } else {
      var midEl = _container && _container.querySelector('.su-wrap');
      var pExtra = midEl && canvas && midEl.offsetHeight && canvas.offsetHeight ? (midEl.offsetHeight - canvas.offsetHeight) : 250;
      maxBoard = Math.min(window.innerWidth - 24, 520, window.innerHeight * 0.5, Math.max(240, fit.h - Math.max(180, pExtra) - 4));
      if (wide) {
        // room for everything in the middle column that is not the board (status, hint, pad)
        var mid = _container.querySelector('.su-wrap');
        var extra = mid && canvas ? mid.offsetHeight - canvas.offsetHeight : 260;
        maxBoard = Math.min(fit.w - SIDE_W * 2 - 72, fit.h - extra - 4, 600);
      }
      maxBoard = Math.max(maxBoard, 240);
    }
    var left = document.getElementById('suLeft');
    var right = document.getElementById('suRight');
    var sideMaxH = sideways ? Math.max(120, fit.h) + 'px' : '';
    if (left) left.style.maxHeight = sideMaxH;
    if (right) right.style.maxHeight = sideMaxH;
    var size = Math.floor(maxBoard);
    var cell = size / N;
    _layout.size = size;
    _layout.cell = cell;
    _layout.ox = 0;
    _layout.oy = 0;

    var dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
  }

  function drawFrame() {
    var state = window._suState;
    var cell = _layout.cell;
    var size = _layout.size;
    if (!ctx) return;
    ctx.clearRect(0, 0, size, size);

    // Board background
    ctx.fillStyle = '#2b2f38';
    ctx.fillRect(0, 0, size, size);

    if (!state || !state.board || !state.board.length) return; // someone only watching has no board

    var now = performance.now();
    var flashT = _flash ? Math.min((now - _flash.start) / 400, 1) : -1;
    var sr = _selected ? _selected.r : -1;
    var sc = _selected ? _selected.c : -1;
    var sBoxR = sr >= 0 ? Math.floor(sr / 3) : -1;
    var sBoxC = sc >= 0 ? Math.floor(sc / 3) : -1;
    var selectedVal = (_selected && state.board[sr] && state.board[sr][sc]) ? (state.board[sr][sc].value || 0) : 0;

    for (var r = 0; r < N; r++) {
      for (var c = 0; c < N; c++) {
        var x = _layout.ox + c * cell;
        var y = _layout.oy + r * cell;
        var cellData = state.board[r][c];
        var val = cellData.value;
        var isSel = (_selected && sr === r && sc === c);
        var isPeer = (_selected && !isSel && (r === sr || c === sc || (Math.floor(r / 3) === sBoxR && Math.floor(c / 3) === sBoxC)));
        var isSame = (selectedVal > 0 && val === selectedVal);

        // Cell background: selected cell > same digit > row/col/box peer > default
        var bg = '#3a3f4b';
        if (isPeer) bg = '#454c5c';
        if (isSame && !isSel) bg = 'rgba(200,164,92,0.28)';
        if (isSel) bg = 'rgba(200,164,92,0.36)';
        if (_flash && _flash.r === r && _flash.c === c) {
          // Red flash fading out
          var alpha = (1 - flashT) * 0.7;
          bg = 'rgba(231,76,60,' + alpha.toFixed(3) + ')';
        }
        ctx.fillStyle = bg;
        ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);

        if (isSel) {
          ctx.strokeStyle = ACCENT;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x + 2, y + 2);
          ctx.lineTo(x + cell - 2, y + 2);
          ctx.lineTo(x + cell - 2, y + cell - 2);
          ctx.lineTo(x + 2, y + cell - 2);
          ctx.closePath();
          ctx.stroke();
        }

        // Number or 3x3 pencil notes
        if (val > 0) {
          if (isSame && !isSel && !cellData.mineFill) ctx.fillStyle = '#f5dfb0';
          else if (cellData.given) ctx.fillStyle = '#d0d0d0';
          else if (cellData.mineFill) ctx.fillStyle = ACCENT;
          else ctx.fillStyle = '#e0e0e0';
          ctx.font = 'bold ' + Math.floor(cell * 0.5) + 'px system-ui,-apple-system,sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(val), x + cell / 2, y + cell / 2 + 1);
        } else if (_notes[r] && _notes[r][c] && _notes[r][c].length > 0) {
          var cellNotes = _notes[r][c];
          var pad = Math.max(1.5, cell * 0.06);
          var sub = (cell - pad * 2) / 3;
          var notePx = Math.max(7, Math.floor(sub * 0.78));
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (var ni = 0; ni < cellNotes.length; ni++) {
            var nd = cellNotes[ni];
            var mr = Math.floor((nd - 1) / 3);
            var mc = (nd - 1) % 3;
            var nx = x + pad + (mc + 0.5) * sub;
            var ny = y + pad + (mr + 0.5) * sub + 0.5;
            var noteHit = (selectedVal > 0 && nd === selectedVal);
            ctx.fillStyle = noteHit ? ACCENT : 'rgba(218,224,236,0.82)';
            ctx.font = (noteHit ? 'bold ' : '') + notePx + 'px system-ui,-apple-system,sans-serif';
            ctx.fillText(String(nd), nx, ny);
          }
        }
      }
    }

    // Grid lines
    ctx.strokeStyle = '#555a66';
    ctx.lineWidth = 1;
    for (var i = 0; i <= N; i++) {
      var p = Math.round(i * cell) + 0.5;
      ctx.beginPath();
      ctx.moveTo(p, 0); ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p); ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Bold 3x3 borders
    ctx.strokeStyle = '#c8a45c';
    ctx.lineWidth = 2.5;
    for (var b = 0; b <= N; b += 3) {
      var q = Math.round(b * cell) + 0.5;
      ctx.beginPath();
      ctx.moveTo(q, 0); ctx.lineTo(q, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, q); ctx.lineTo(size, q);
      ctx.stroke();
    }
  }

  function flashTick(now) {
    if (!_flash) { _flashRaf = null; drawFrame(); return; }
    drawFrame();
    if (now - _flash.start > 400) { _flash = null; _flashRaf = null; drawFrame(); return; }
    _flashRaf = requestAnimationFrame(flashTick);
  }

  function startFlash(r, c) {
    _flash = { r: r, c: c, start: performance.now() };
    if (!_flashRaf) _flashRaf = requestAnimationFrame(flashTick);
  }

  function updateOpponents(state) {
    var el = document.getElementById('suOpps');
    if (!el) return;
    var html = '';
    if (state && Array.isArray(state.counts) && state.counts.length > 1) {
      var blanks = state.blanks || 1;
      for (var i = 0; i < state.counts.length; i++) {
        if (i === _playerIndex) continue;
        var pct = Math.min(100, Math.round((state.counts[i] || 0) / blanks * 100));
        var out = Array.isArray(state.eliminatedAll) ? !!state.eliminatedAll[i] : (Array.isArray(state.eliminated) ? !!state.eliminated[i] : false);
        var nm = typeof window.getPlayerName === 'function' ? window.getPlayerName(i) : ('P' + (i + 1));
        html += '<span class="su-opp' + (out ? ' out' : '') + '">' +
          '<span class="su-opp-nm">' + escHtml(nm) + '</span>' +
          '<b>' + pct + '%</b>' + (out ? gi('skull') : '') +
          '<i style="width:' + pct + '%"></i>' +
          '</span>';
      }
    }
    if (html !== _prevOppsHtml) {
      el.innerHTML = html;
      _prevOppsHtml = html;
    }
  }

  function updatePad() {
    var pad = document.getElementById('suPad');
    if (!pad) return;
    var state = window._suState;
    var hasSel = !!(_selected && state && state.winner === null && !state.eliminated
      && state.board && state.board[_selected.r] && state.board[_selected.r][_selected.c]
      && state.board[_selected.r][_selected.c].value === 0);
    var selNotes = hasSel && _notes[_selected.r] ? _notes[_selected.r][_selected.c] : [];
    var cnt = state && state.board && state.board.length ? digitCounts(state.board) : null;
    pad.classList.toggle('notes-mode', _notesMode);
    var notesBtn = document.getElementById('suNotesBtn');
    if (notesBtn) {
      notesBtn.classList.toggle('active', _notesMode);
      notesBtn.setAttribute('aria-pressed', _notesMode ? 'true' : 'false');
      notesBtn.disabled = !!(state && (state.eliminated || state.winner !== null));
    }
    var nums = pad.querySelectorAll('.su-num[data-v]');
    for (var i = 0; i < nums.length; i++) {
      var n = parseInt(nums[i].dataset.v);
      var rem = cnt ? Math.max(0, 9 - (cnt[n] || 0)) : 9;
      var isDone = !!cnt && rem === 0;
      nums[i].classList.toggle('done', isDone);
      nums[i].classList.toggle('selected', !isDone && hasSel && _pending && _pending.val === n);
      nums[i].classList.toggle('note-on', _notesMode && hasSel && !isDone && selNotes.indexOf(n) >= 0);
      nums[i].disabled = !hasSel || isDone;
      var remEl = nums[i].querySelector('.su-num-rem');
      if (remEl) remEl.textContent = cnt ? (isDone ? '✓' : String(rem)) : '';
    }
    var ph = document.getElementById('suPadHint');
    if (ph) ph.style.display = (!hasSel && state && state.winner === null && !state.eliminated) ? '' : 'none';
  }

  function formatTime(ms) {
    var totalSec = Math.floor(ms / 1000);
    var m = Math.floor(totalSec / 60);
    var s = totalSec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function updateTimer(state) {
    var el = document.getElementById('suTimer');
    var el2 = document.getElementById('suTimerSide');
    if (!el) return;
    var txt = '';
    if (state && state.startTime) {
      var end = (state.winner !== null && state.winner !== undefined) ? _timerEnd : Date.now();
      txt = formatTime(end - state.startTime);
    }
    el.innerHTML = txt ? gi('clock') + ' ' + txt : '';
    if (el2) el2.textContent = txt || '--:--';
  }

  function startTimer(state) {
    if (_timerRaf) { clearInterval(_timerRaf); _timerRaf = null; }
    if (!state || !state.startTime) return;
    _timerEnd = 0;
    updateTimer(state);
    _timerRaf = setInterval(function () {
      var s = window._suState;
      if (!s || (s.winner !== null && s.winner !== undefined)) {
        if (_timerRaf) { clearInterval(_timerRaf); _timerRaf = null; }
        return;
      }
      updateTimer(s);
    }, 250);
  }

  function updateLives(state) {
    var el = document.getElementById('suLives');
    if (!el || !state) return;
    var lives = state.lives || 0;
    var html = '';
    for (var i = 0; i < 3; i++) {
      html += '<span class="hp' + (i < lives ? '' : ' lost') + '">' + gi('heart') + '</span>';
    }
    el.innerHTML = html;
  }

  function updateHintBtn(state) {
    var btn = document.getElementById('suHint');
    if (!btn || !state) return;
    var hints = state.hints || 0;
    var dead = state.eliminated || state.winner !== null;
    btn.disabled = dead || hints <= 0;
    var badge = btn.querySelector('.su-hint-badge');
    if (badge) badge.textContent = '×' + hints;
  }

  function updateStatus(state, winner) {
    var el = document.getElementById('suStatus');
    if (!el) return;
    if (winner === -2 || (state && state.eliminated)) {
      el.textContent = winner === -2 ? t('out_of_lives', 'Out of lives') : t('sudoku_dead', 'You are out');
      el.style.color = '#e74c3c';
      return;
    }
    if (winner !== null && winner !== undefined) {
      el.textContent = winner === _playerIndex ? t('you_win', 'You Win!') : t('opponent_wins', 'Opponent Wins');
      el.style.color = winner === _playerIndex ? ACCENT : 'var(--text-muted)';
    } else if (state) {
      // Same figures as the side card: filled / total and the percentage
      var bl = state.blanks || 1;
      el.textContent = t('sudoku_progress', 'Progress') + ' ' + state.doneCount + ' / ' + state.blanks
        + ' (' + Math.min(100, Math.round(state.doneCount / bl * 100)) + '%)';
      el.style.color = 'var(--text-muted)';
    }
  }

  window._sudokuSelect = function (r, c) {
    var state = window._suState;
    if (!state || state.winner !== null || state.eliminated) return;
    if (!state.board || !state.board[r] || !state.board[r][c]) return;
    // Allow selecting filled cells too so row/col/box and same-digit highlights show
    _selected = { r: r, c: c };
    _pending = null;
    updatePad();
    drawFrame();
  };

  window._sudokuToggleNotesMode = function () {
    var state = window._suState;
    if (state && (state.winner !== null || state.eliminated)) return;
    _notesMode = !_notesMode;
    updatePad();
  };

  window._sudokuFill = function (val) {
    var state = window._suState;
    if (!state || state.winner !== null || state.eliminated) return;
    if (!_selected) return;
    var r = _selected.r, c = _selected.c;
    var cell = state.board[r][c];
    if (cell.given || cell.mineFill || cell.value > 0) { updatePad(); return; }
    if (_notesMode) {
      _notes = SudokuNotes.toggle(_notes, r, c, val);
      saveNotes(state);
      updatePad();
      drawFrame();
      return;
    }
    _pending = { r: r, c: c, val: val };
    updatePad();
    drawFrame();
    window.makeGameMove({ type: 'fill', row: r, col: c, val: val });
  };

  window._sudokuClear = function () {
    var state = window._suState;
    if (_selected && state && state.board && state.board[_selected.r] && state.board[_selected.r][_selected.c]
      && state.board[_selected.r][_selected.c].value === 0
      && _notes[_selected.r] && _notes[_selected.r][_selected.c] && _notes[_selected.r][_selected.c].length > 0) {
      _notes = SudokuNotes.clearCell(_notes, _selected.r, _selected.c);
      saveNotes(state);
      updatePad();
      drawFrame();
      return;
    }
    _selected = null;
    _pending = null;
    updatePad();
    drawFrame();
  };

  window._sudokuHint = function () {
    var state = window._suState;
    if (!state || state.winner !== null || state.eliminated) return;
    if (state.hints <= 0) return;
    window.makeGameMove({ type: 'hint' });
  };

  // -2: a solo run lost its last heart
  function result(state, r) {
    if (r.winner === -2) return { outcome: 'lose', sub: r.t('out_of_lives'), status: r.t('out_of_lives') };
  }

  window.gameRenderers.set('sudoku', {
    result: result,
    init: function (container) {
      injectStylesOnce('suStyles', STYLES);
      _container = container;
      _prevOppsHtml = '';
      container.innerHTML = '<div class="su"><aside class="su-side" id="suLeft"></aside><div class="su-main">'
        + '<div class="su-wrap">'
          + '<div class="su-status" id="suStatus"></div>'
          + '<div class="su-top-meta"><div class="su-timer" id="suTimer"></div><div class="su-lives" id="suLives"></div></div>'
          + '<div class="su-opps" id="suOpps"></div>'
          + '<div class="su-board-wrap" id="suBoardWrap"></div>'
          + '<div class="su-pad-box" id="suPadBox">'
            + '<div class="su-controls">'
              + '<button class="su-hint" id="suHint" onclick="window._sudokuHint()">'
                + t('sudoku_hint', 'Hint') + ' <span class="su-hint-badge" id="suHintBadge">×3</span>'
              + '</button>'
              + '<button type="button" class="su-notes-btn" id="suNotesBtn" aria-pressed="false" onclick="window._sudokuToggleNotesMode()">'
                + gi('pencil') + ' ' + t('sudoku_notes', isZh() ? '笔记' : 'Notes')
              + '</button>'
            + '</div>'
            + '<div id="suPadHint" style="display:none;text-align:center;font-size:12px;color:var(--text-muted);">' + t('sudoku_pick_cell', 'Select a cell first') + '</div>'
            + '<div class="su-pad" id="suPad">'
              + '<button class="su-num" data-v="1" onclick="window._sudokuFill(1)"><span>1</span><small class="su-num-rem"></small></button>'
              + '<button class="su-num" data-v="2" onclick="window._sudokuFill(2)"><span>2</span><small class="su-num-rem"></small></button>'
              + '<button class="su-num" data-v="3" onclick="window._sudokuFill(3)"><span>3</span><small class="su-num-rem"></small></button>'
              + '<button class="su-num" data-v="4" onclick="window._sudokuFill(4)"><span>4</span><small class="su-num-rem"></small></button>'
              + '<button class="su-num" data-v="5" onclick="window._sudokuFill(5)"><span>5</span><small class="su-num-rem"></small></button>'
              + '<button class="su-num" data-v="6" onclick="window._sudokuFill(6)"><span>6</span><small class="su-num-rem"></small></button>'
              + '<button class="su-num" data-v="7" onclick="window._sudokuFill(7)"><span>7</span><small class="su-num-rem"></small></button>'
              + '<button class="su-num" data-v="8" onclick="window._sudokuFill(8)"><span>8</span><small class="su-num-rem"></small></button>'
              + '<button class="su-num" data-v="9" onclick="window._sudokuFill(9)"><span>9</span><small class="su-num-rem"></small></button>'
              + '<button class="su-num su-num-clear" onclick="window._sudokuClear()">' + t('sudoku_clear', 'Clear') + '</button>'
            + '</div>'
          + '</div>'
        + '</div></div><aside class="su-side" id="suRight"><div id="suRightPad"></div><div id="suRightInfo"></div></aside></div>';

      canvas = document.createElement('canvas');
      canvas.id = 'suCanvas';
      document.getElementById('suBoardWrap').appendChild(canvas);
      ctx = canvas.getContext('2d', { preserveDrawingBuffer: true });

      _selected = null;
      _pending = null;
      _flash = null;
      _notes = SudokuNotes.create();
      _notesMode = false;
      _loadedNotesKey = null;
      _prevBoardVals = null;
      _timerEnd = 0;
      if (_timerRaf) { clearInterval(_timerRaf); _timerRaf = null; }

      computeLayout();

      if (!_inited) {
        _inited = true;
        window.addEventListener('resize', function () { computeLayout(); drawFrame(); });
        window.addEventListener('scroll', function () { drawFrame(); }, { passive: true });
      }

      // Tap a blank cell to select it.
      canvas.addEventListener('click', function (e) {
        var rect = canvas.getBoundingClientRect();
        var x = e.clientX - rect.left;
        var y = e.clientY - rect.top;
        var c = Math.floor(x / _layout.cell);
        var r = Math.floor(y / _layout.cell);
        if (r < 0 || r >= N || c < 0 || c >= N) return;
        window._sudokuSelect(r, c);
      });

      // Surface a rejected fill as a red flash on the pending cell.
      window._gameErrorHandler = function () {
        if (_pending) {
          startFlash(_pending.r, _pending.c);
          _pending = null;
          updatePad();
        }
      };
    },

    render: function (state, container, playerIndex, winner) {
      window._suState = state;
      _playerIndex = playerIndex;
      if (!canvas) return;

      loadNotesForState(state);
      if (state && Array.isArray(state.board) && state.board.length === N) {
        var syncRes = SudokuNotes.syncWithBoard(_notes, state.board, _prevBoardVals);
        if (syncRes.changed) {
          _notes = syncRes.notes;
          saveNotes(state);
        }
        _prevBoardVals = snapshotBoardVals(state.board);
      }

      // A correct fill arrives as a state update: clear any pending attempt there.
      if (_pending && state.board[_pending.r][_pending.c].mineFill) {
        _pending = null;
        _selected = null;
        updatePad();
      }

      if (!ctx) ctx = canvas.getContext('2d');
      updateSides(state);
      updateStatus(state, winner);
      updateLives(state);
      updateOpponents(state);
      updateHintBtn(state);
      updatePad();
      computeLayout();

      // Timer: start on first render, freeze on game over
      if (state && state.startTime) {
        if (winner !== null && winner !== undefined && !_timerEnd) {
          _timerEnd = Date.now();
          if (_timerRaf) { clearInterval(_timerRaf); _timerRaf = null; }
        }
        updateTimer(state);
        if ((winner === null || winner === undefined) && !_timerRaf) {
          startTimer(state);
        }
      }

      drawFrame();
    },
  });
})();
