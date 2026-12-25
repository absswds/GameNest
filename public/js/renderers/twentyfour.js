// public/js/renderers/twentyfour.js
(function() {
  function t(key) { return typeof _t === 'function' ? _t(key) : key; }
  function tf(key) { var args = Array.prototype.slice.call(arguments, 1); return String(t(key)).replace(/%s/g, function() { return args.shift(); }); }
  function playerName(idx) {
    if (idx === _playerIndex) return t('you');
    if (window.gamePlayers && window.gamePlayers[idx]) return window.gamePlayers[idx].name;
    return t('player') + (idx + 1);
  }

  window.gameRenderers = window.gameRenderers || new Map();

  var _tokens = []; // [{ type: 'num', idx, val } | { type: 'op', ch }]
  var _expr = '';
  var _usedNums = [];
  var _lastState = null;
  var _playerIndex = 0;
  var _container = null;

  var SIDE_W = 220; // side panel width on wide screens

  var STYLES =
    '.tf-wrap{display:flex;flex-direction:column;align-items:center;gap:10px;width:100%;}' +
    '.tf-round{font-size:14px;font-weight:600;color:var(--accent);text-align:center;}' +
    '.tf-nums{display:flex;gap:12px;justify-content:center;}' +
    '.tf-num{width:72px;height:72px;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:36px;font-weight:800;cursor:pointer;transition:transform .2s cubic-bezier(.2,.8,.2,1),opacity .3s;background:linear-gradient(180deg,#fffdf6,#f1eadb);border:1px solid var(--ge-line,rgba(28,27,25,.12));box-shadow:0 2px 0 #d9ceb8,0 4px 10px rgba(0,0,0,.08);color:var(--ge-ink,#1c1b19);font-family:"Nunito",system-ui,sans-serif;font-variant-numeric:tabular-nums;}' +
    '.tf-num:active{transform:scale(.95);}' +
    '@media (hover:hover){.tf-num:hover{transform:translateY(-3px);box-shadow:var(--ge-shadow-lift,0 8px 18px rgba(0,0,0,.14));}}' +
    '.tf-num.used{opacity:.25;pointer-events:none;}' +
    '.tf-expr{min-height:46px;font-size:20px;font-weight:700;padding:8px 14px;background:var(--bg);border-radius:12px;text-align:center;width:100%;word-break:break-all;}' +
    '.tf-ops{display:flex;gap:6px;flex-wrap:wrap;justify-content:center;}' +
    '.tf-op{width:46px;height:46px;border-radius:12px;border:2px solid var(--border);background:var(--surface);font-size:22px;font-weight:700;cursor:pointer;transition:transform .12s;display:flex;align-items:center;justify-content:center;}' +
    '.tf-op:active{transform:scale(.9);}' +
    '.tf-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;}' +
    '.tf-info{text-align:center;font-size:13px;color:var(--text-muted);padding:4px;}' +
    '.tf-round-winner{text-align:center;font-size:15px;font-weight:700;color:#5a9e6f;padding:8px;}' +
    '.tf-leaderboard{width:100%;background:var(--bg);border-radius:14px;padding:10px 14px;}' +
    '.tf-lb-row{display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--border);font-size:14px;}' +
    '.tf-lb-row:last-child{border-bottom:none;}' +
    '.tf-lb-rank{font-weight:800;font-size:18px;min-width:28px;}' +
    '.tf-lb-wins{font-weight:600;color:var(--accent);}' +
    '.tf-hint{text-align:center;font-size:13px;color:#5a9e6f;padding:4px;font-weight:600;min-height:18px;}' +
    // Wide screens: side panels left and right of the board
    '.tf-lay{display:flex;justify-content:center;align-items:flex-start;gap:24px;width:100%;}' +
    '.tf-lay > .tf-wrap{min-width:0;}' +
    '.tf-side{display:none;width:' + SIDE_W + 'px;flex:none;flex-direction:column;gap:12px;}' +
    '.tf-lay.wide > .tf-wrap{width:420px;flex:none;}' +
    '.tf-lay.wide .tf-side{display:flex;}' +
    '.tf-lay.wide #tfRound,.tf-lay.wide #tfInfo,.tf-lay.wide #tfLB{display:none !important;}' +
    '.tf-card{padding:12px 14px;border-radius:var(--radius-sm);background:var(--bg);font-size:13px;}' +
    '.tf-label{display:flex;justify-content:space-between;gap:8px;font-size:12px;font-weight:600;color:var(--text-muted);margin-bottom:8px;}' +
    '.tf-label span{font-weight:400;white-space:nowrap;}' +
    '.tf-side-round{font-size:20px;font-weight:800;color:var(--accent);}' +
    '.tf-side-timer{margin-top:6px;min-height:20px;font-size:14px;}' +
    '.tf-mini{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;}' +
    '.tf-mini b{display:flex;align-items:center;justify-content:center;aspect-ratio:1;border-radius:10px;background:var(--surface);font-size:20px;font-weight:800;font-variant-numeric:tabular-nums;}' +
    '.tf-dots{display:flex;gap:6px;align-items:center;}' +
    '.tf-dots i{flex:1;height:6px;border-radius:3px;background:var(--border);}' +
    '.tf-dots i.on{background:#5a9e6f;}' +
    '.tf-srow{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:10px;}' +
    '.tf-srow + .tf-srow{margin-top:2px;}' +
    '.tf-srow.me{background:var(--surface);font-weight:600;}' +
    '.tf-srow .no{width:22px;text-align:center;color:var(--text-muted);font-size:12px;flex:none;}' +
    '.tf-srow .who{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
    '.tf-srow .ok{color:#5a9e6f;font-size:12px;font-weight:700;flex:none;}' +
    '.tf-srow .expr{display:block;font-size:11px;font-weight:400;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;}' +
    '.tf-srow b{font-variant-numeric:tabular-nums;font-size:15px;color:var(--accent);flex:none;}' +
    '.tf-tips{margin:0;padding-left:18px;display:grid;gap:6px;color:var(--text-muted);line-height:1.5;}' +
    // Sideways landscape phones
    '.tf-lay.sideways{gap:12px;align-items:center;}' +
    '.tf-lay.sideways.wide > .tf-wrap{width:310px;display:grid;grid-template-columns:auto 1fr;gap:4px 8px;align-items:center;}' +
    '.tf-lay.sideways > .tf-wrap > *{grid-column:1/-1;}' +
    '.tf-lay.sideways #tfNums{grid-column:1;gap:5px;}' +
    '.tf-lay.sideways #tfExpr{grid-column:2;min-height:38px;padding:4px 8px;font-size:15px;border-radius:9px;display:flex;align-items:center;justify-content:center;}' +
    '.tf-lay.sideways .tf-num{width:40px;height:38px;font-size:20px;border-radius:9px;}' +
    '.tf-lay.sideways .tf-ops{gap:5px;}' +
    '.tf-lay.sideways .tf-op{width:40px;height:36px;font-size:18px;border-radius:9px;}' +
    '.tf-lay.sideways .tf-actions{gap:5px;}' +
    '.tf-lay.sideways .tf-actions .btn{min-height:36px;height:36px;padding:0 10px;font-size:12px;}' +
    '.tf-lay.sideways .tf-hint:empty{display:none;}' +
    '.tf-lay.sideways .tf-hint{min-height:0;padding:0;font-size:11px;line-height:1.2;}' +
    '.tf-lay.sideways .tf-round-winner{padding:2px;font-size:12px;}' +
    '.tf-lay.sideways .tf-side{width:155px;gap:6px;overflow-y:auto;}' +
    '.tf-lay.sideways .tf-card{padding:6px 8px;font-size:11px;}' +
    '.tf-lay.sideways .tf-label{font-size:11px;margin-bottom:4px;}' +
    '.tf-lay.sideways .tf-side-round{font-size:15px;}' +
    '.tf-lay.sideways .tf-side-timer{margin-top:2px;min-height:0;font-size:12px;}' +
    '.tf-lay.sideways .tf-mini b{font-size:14px;border-radius:6px;}' +
    '.tf-lay.sideways .tf-srow{padding:4px 6px;}' +
    '.tf-lay.sideways #tfRight .tf-card:last-child{display:none;}';

  var _numColors = ['tf-n0', 'tf-n1', 'tf-n2', 'tf-n3'];

  window.gameRenderers.set('twentyfour', {
    result: function(state, r) { if (Array.isArray(state.roundsWon)) return r.points(state.roundsWon, 'tf_wins'); },
    init: function(container) {
      stopCountdown();
      if (_hintCooldownTimer) { clearInterval(_hintCooldownTimer); _hintCooldownTimer = null; }
      _roundLocalStart = 0;
      _lastTimedNumsKey = '';
      _hintLevel = 0;
      _lastState = null;
      _oneAt = -1;
      _tokens = [];
      _expr = '';
      _usedNums = [];
      _container = container;
      injectStylesOnce('tfStyles', STYLES);

      container.innerHTML =
        '<div class="tf-lay" id="tfLay"><aside class="tf-side" id="tfLeft"></aside>' +
        '<div class="tf-wrap">' +
          '<div class="tf-round" id="tfRound"></div>' +
          '<div class="tf-nums" id="tfNums"></div>' +
          '<div class="tf-expr" id="tfExpr"></div>' +
          '<div id="tfError" style="display:none;text-align:center;font-size:13px;font-weight:600;color:#e74c3c;min-height:18px;"></div>' +
          '<div id="tfMyStatus" style="display:none;text-align:center;font-size:14px;font-weight:700;color:#5a9e6f;"></div>' +
          '<div class="tf-ops">' +
            '<button class="tf-op" onclick="window._tfPushOp(\'+\')">+</button>' +
            '<button class="tf-op" onclick="window._tfPushOp(\'-\')">-</button>' +
            '<button class="tf-op" onclick="window._tfPushOp(\'*\')">×</button>' +
            '<button class="tf-op" onclick="window._tfPushOp(\'/\')">÷</button>' +
            '<button class="tf-op" onclick="window._tfPushOp(\'(\')">(</button>' +
            '<button class="tf-op" onclick="window._tfPushOp(\')\')">)</button>' +
          '</div>' +
          '<div class="tf-actions">' +
            '<button class="btn btn-outline btn-sm" id="tfUndoBtn" onclick="window._tfUndo()">' + t('tf_undo') + '</button>' +
            '<button class="btn btn-outline btn-sm" id="tfClearBtn" onclick="window._tfClear()">' + t('tf_clear') + '</button>' +
            '<button class="btn btn-primary btn-sm" id="tfSubmitBtn" onclick="window._tfSubmit()">' + t('tf_submit') + '</button>' +
            '<button class="btn btn-outline btn-sm" id="tfHintBtn" onclick="window._tfHint()">' + art(t('tf_hint')) + '</button>' +
          '</div>' +
          '<div class="tf-hint" id="tfHint"></div>' +
          '<div class="tf-round-winner" id="tfRoundWinner" style="display:none"></div>' +
          '<div class="tf-leaderboard" id="tfLB" style="display:none"></div>' +
          '<div class="tf-info" id="tfInfo"></div>' +
        '</div><aside class="tf-side" id="tfRight"></aside></div>';

      fitSides(container);
      if (window._tfResize) window.removeEventListener('resize', window._tfResize);
      window._tfResize = function() { fitSides(container); };
      window.addEventListener('resize', window._tfResize);

      // Surface server-side move errors (e.g. wrong-answer computed result) in the board
      window._gameErrorHandler = function(message) {
        var errEl = document.getElementById('tfError');
        if (!errEl) return;
        var preview = evalTokens(_tokens);
        var suffix = preview !== null ? ' (= ' + formatEvalNum(preview) + ')' : '';
        errEl.innerHTML = gi('cross') + ' ' + esc(message + suffix);
        errEl.style.display = '';
        clearTimeout(errEl._timer);
        errEl._timer = setTimeout(function() { errEl.style.display = 'none'; }, 4000);
        return true; // shown in the board: no generic toast
      };

      if (window._tfKeydown) document.removeEventListener('keydown', window._tfKeydown);
      window._tfKeydown = function(e) {
        var numsEl = document.getElementById('tfNums');
        if (!numsEl || !numsEl.getClientRects().length) return; // back in the waiting room
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable)) return;
        if (_lastState && _lastState.phase !== 'playing') return;
        var k = e.key;
        if (k === 'Backspace') { e.preventDefault(); window._tfUndo(); return; }
        if (k === 'Escape') { e.preventDefault(); window._tfClear(); return; }
        if (k === 'Enter') { e.preventDefault(); window._tfSubmit(); return; }
        if ('+-*/()'.indexOf(k) >= 0) { e.preventDefault(); window._tfPushOp(k); return; }
        if (/^[0-9]$/.test(k) && _lastState && Array.isArray(_lastState.numbers)) {
          e.preventDefault();
          typeDigit(k);
        }
      };
      document.addEventListener('keydown', window._tfKeydown);
    },

    render: function(state, container, playerIndex, winner) {
      if (!state || !state.numbers) return;
      _lastState = state;
      _playerIndex = playerIndex;
      _container = container;

      // Round indicator
      var roundEl = document.getElementById('tfRound');
      if (roundEl) roundEl.textContent = tf('tf_round', state.currentRound || 1, state.maxRounds || 5);

      // Build number cards (only when numbers change)
      var numsDiv = document.getElementById('tfNums');
      var numsKey = JSON.stringify(state.numbers);
      if (numsDiv && numsDiv.dataset.rendered !== numsKey) {
        numsDiv.dataset.rendered = numsKey;
        _tokens = [];
        _expr = '';
        _usedNums = [];
        var errClear = document.getElementById('tfError');
        if (errClear) errClear.style.display = 'none';
        var hintEl = document.getElementById('tfHint');
        if (hintEl) hintEl.textContent = '';
        var hintBtn = document.getElementById('tfHintBtn');
        clearInterval(_hintCooldownTimer); _hintCooldownTimer = null;
        if (hintBtn) { hintBtn.disabled = false; hintBtn.innerHTML = art(t('tf_hint')); }
        numsDiv.innerHTML = '';
        for (var i = 0; i < state.numbers.length; i++) {
          (function(idx) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'tf-num ' + _numColors[idx];
            btn.textContent = state.numbers[idx];
            btn.addEventListener('click', function() {
              pushNumToken(idx, state.numbers[idx]);
            });
            numsDiv.appendChild(btn);
          })(i);
        }
      }

      var roundSolved = state.phase !== 'playing' || !!(state.playerSubmissions && state.playerSubmissions[playerIndex] && state.playerSubmissions[playerIndex].correct);
      if (numsDiv) {
        var children = numsDiv.children;
        for (var j = 0; j < children.length; j++) {
          var isUsed = _usedNums.indexOf(j) >= 0;
          children[j].className = 'tf-num ' + _numColors[j] + (isUsed ? ' used' : '');
          children[j].disabled = isUsed || roundSolved;
        }
      }
      var opBtns = container.querySelectorAll('.tf-op');
      for (var oi = 0; oi < opBtns.length; oi++) opBtns[oi].disabled = roundSolved;
      var hintBtnEl = document.getElementById('tfHintBtn');
      if (hintBtnEl && roundSolved) hintBtnEl.disabled = true;

      if (state.phase === 'round_end' || state.phase === 'over') { _tokens = []; _expr = ''; _usedNums = []; }
      updateDisplay();
      fitSides(container);

      // "Already answered, waiting for countdown" status (timed mode)
      var myStatusEl = document.getElementById('tfMyStatus');
      var subs = state.playerSubmissions || {};
      var mySub = subs[playerIndex];
      var answeredCount = 0;
      for (var sk in subs) { if (subs[sk] && subs[sk].correct) answeredCount++; }
      if (myStatusEl) {
        if (state.phase === 'playing' && mySub && mySub.correct) {
          myStatusEl.style.display = '';
          myStatusEl.textContent = tf('tf_answered', answeredCount);
        } else if (state.phase === 'playing' && answeredCount > 0) {
          myStatusEl.style.display = '';
          myStatusEl.style.color = 'var(--text-muted)';
          myStatusEl.textContent = tf('tf_others_answered', answeredCount);
        } else {
          myStatusEl.style.display = 'none';
          myStatusEl.style.color = '#5a9e6f';
        }
      }
      // Clear stale error when a new round's numbers appear
      var errEl = document.getElementById('tfError');
      if (errEl && state.phase !== 'playing') { errEl.style.display = 'none'; }

      // Round winner / time's up — reveal answer
      var rwEl = document.getElementById('tfRoundWinner');
      if (rwEl) {
        if (state.phase === 'round_end') {
          var answerLine = '';
          var sol = findSolution(state.numbers.slice());
          if (sol) {
            answerLine = '<div style="font-size:13px;color:var(--text-muted);margin-top:4px;">' + tf('tf_answer', sol.str) + '</div>';
          }
          if (state.roundWinner === -1) {
            rwEl.style.display = '';
            rwEl.innerHTML = t('tf_timeout_noone') + answerLine +
              '<br><button class="btn btn-accent btn-sm" onclick="window._tfNextRound()" style="margin-top:8px;">' +
              (state.currentRound >= state.maxRounds ? t('tf_view_final') : t('tf_next_round')) + '</button>';
          } else if (state.roundWinner !== null) {
            var rwName = playerName(state.roundWinner);
            rwEl.style.display = '';
            rwEl.innerHTML = tf('tf_wins_round', esc(rwName)) + answerLine +
              '<br><button class="btn btn-accent btn-sm" onclick="window._tfNextRound()" style="margin-top:8px;">' +
              (state.currentRound >= state.maxRounds ? t('tf_view_final') : t('tf_next_round')) + '</button>';
          } else {
            rwEl.style.display = 'none';
          }
        } else {
          // A new round started: drop the previous round's winner, answer and "next round" button
          rwEl.style.display = 'none';
          rwEl.innerHTML = '';
        }
      }

      // Leaderboard
      var lbEl = document.getElementById('tfLB');
      if (lbEl && state.roundsWon) {
        lbEl.style.display = '';
        var sorted = [];
        for (var p = 0; p < state.roundsWon.length; p++) {
          sorted.push({ player: p, wins: state.roundsWon[p] || 0 });
        }
        sorted.sort(function(a, b) { return b.wins - a.wins; });

        var medals = window.GameIcons ? [gi('medal1'), gi('medal2'), gi('medal3')] : [];
        var html = '<div style="font-size:14px;font-weight:700;margin-bottom:6px;">' + t('tf_leaderboard') + '</div>';
        for (var r = 0; r < sorted.length; r++) {
          var name = playerName(sorted[r].player);
          var place = sorted.findIndex(function(x) { return x.wins === sorted[r].wins; }); // level scores share a medal
          var icon = medals[place] || (place + 1);
          html += '<div class="tf-lb-row"><span><span class="tf-lb-rank">' + icon + '</span> ' + esc(name) + '</span><span class="tf-lb-wins">' + sorted[r].wins + ' ' + t('tf_wins') + '</span></div>';
        }
        lbEl.innerHTML = html;
      }

      // Info / countdown / game over
      var infoEl = document.getElementById('tfInfo');
      if (infoEl) {
        if (state.phase === 'over') {
          stopCountdown();
          var champs = Array.isArray(state.winners) ? state.winners : [state.winner];
          var level = champs.length > 1 && champs.length >= (state.roundsWon || []).length; // nobody is ahead
          infoEl.innerHTML = '<span style="font-size:16px;font-weight:700;color:#c8a45c;">' + (level ? t('draw') : art(tf('tf_champion', champs.map(playerName).map(esc).join(t('list_sep'))))) + '</span>';
        } else if (state.phase === 'round_end') {
          stopCountdown();
          // Any player may start the next round
          infoEl.textContent = playerIndex >= 0 ? t('tf_click_next') : '';
        } else if (state.phase === 'playing') {
          // Timed mode: use client-local clock to avoid cross-machine clock skew
          var numKey = JSON.stringify(state.numbers);
          // Reset hint level when numbers change (new round)
          if (numKey !== _lastTimedNumsKey) {
            _lastTimedNumsKey = numKey;
            _roundLocalStart = Date.now();
            resetHintForRound();
          }
          if (state.roundTime && state.roundTime > 0) {
            if (_roundLocalStart) {
              startCountdown(state.roundTime, _roundLocalStart, infoEl);
            }
          } else {
            infoEl.textContent = t('tf_instruction');
          }
        }
      }

      // Reset countdown when numbers change (use client-local clock)
      if (state.phase === 'playing' && _roundLocalStart && state.roundTime > 0) {
        var remaining = Math.max(0, Math.ceil(state.roundTime - (Date.now() - _roundLocalStart) / 1000));
        updateCountdownDisplay(remaining);
      }
      updateSides();
      fitSides(container);
    }
  });

  // Wide screens only: show the side panels when both fit next to the board
  function fitSides(container) {
    var lay = document.getElementById('tfLay');
    if (!lay) return;
    var el = container || _container;
    var sideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    var fitEl = sideways && (el && el.closest && el.closest('.board-wrap')) || el;
    var fit = window.boardFit && fitEl ? window.boardFit(fitEl) : { w: window.innerWidth - 32, h: window.innerHeight - 160 };
    var sideW = sideways ? 155 : SIDE_W;
    var mainW = sideways ? 310 : 420;
    var wide = sideways ? (fit.w >= mainW + sideW * 2 + 24) : (fit.w >= 420 + SIDE_W * 2 + 48);
    lay.classList.toggle('sideways', sideways);
    lay.classList.toggle('wide', wide);
    var left = document.getElementById('tfLeft');
    var right = document.getElementById('tfRight');
    var sideMaxH = sideways ? Math.max(120, fit.h) + 'px' : '';
    if (left) left.style.maxHeight = sideMaxH;
    if (right) right.style.maxHeight = sideMaxH;
  }

  function gi(name) { return window.GameIcons ? window.GameIcons.svg(name) : ''; }
  function art(html) { return window.GameIcons ? window.GameIcons.inHtml(html) : html; }
  var esc = window.escapeHtml;

  // Left: round, timer, this round's numbers, hint progress. Right: ranking (+ who solved) and how to play.
  function updateSides() {
    var left = document.getElementById('tfLeft');
    var right = document.getElementById('tfRight');
    var st = _lastState;
    if (!left || !right || !st || !st.numbers) return;
    var infoEl = document.getElementById('tfInfo');
    var nums = st.numbers.map(function(n) { return '<b>' + esc(n) + '</b>'; }).join('');
    var dots = '';
    for (var i = 0; i < HINT_STEPS; i++) dots += '<i class="' + (i < _hintLevel ? 'on' : '') + '"></i>';
    left.innerHTML =
      '<div class="tf-card"><div class="tf-label">' + t('tf_side_round') + '</div>' +
        '<div class="tf-side-round">' + esc(tf('tf_round', st.currentRound || 1, st.maxRounds || 5)) + '</div>' +
        '<div class="tf-side-timer">' + (infoEl ? infoEl.innerHTML : '') + '</div></div>' +
      '<div class="tf-card"><div class="tf-label">' + t('tf_side_numbers') + '</div><div class="tf-mini">' + nums + '</div></div>' +
      '<div class="tf-card"><div class="tf-label">' + t('tf_side_hints') + '<span>' + _hintLevel + ' / ' + HINT_STEPS + '</span></div><div class="tf-dots">' + dots + '</div></div>';

    var subs = st.playerSubmissions || {};
    var sols = {};
    if (st.phase !== 'playing') (st.solutions || []).forEach(function(s) { if (sols[s.player] === undefined) sols[s.player] = s.expression; });
    var rows = [];
    for (var p = 0; p < (st.roundsWon || []).length; p++) rows.push({ player: p, wins: st.roundsWon[p] || 0 });
    rows.sort(function(a, b) { return b.wins - a.wins; });
    var rank = rows.map(function(r) {
      var mySub = subs[r.player] && subs[r.player].correct;
      var solved = mySub || st.roundWinner === r.player || sols[r.player] !== undefined;
      var ex = sols[r.player] !== undefined ? sols[r.player] : (r.player === _playerIndex && mySub ? subs[r.player].expression : '');
      return '<div class="tf-srow' + (r.player === _playerIndex ? ' me' : '') + '"><span class="no">' + (1 + rows.filter(function(x) { return x.wins > r.wins; }).length) + '</span>' +
        '<span class="who">' + esc(playerName(r.player)) + (ex ? '<span class="expr">' + esc(ex) + '</span>' : '') + '</span>' +
        (solved ? '<span class="ok">✓ ' + t('tf_side_solved') + '</span>' : '') +
        '<b>' + r.wins + '</b></div>';
    }).join('');
    right.innerHTML =
      '<div class="tf-card"><div class="tf-label">' + t('tf_leaderboard') + '<span>' + t('tf_wins') + '</span></div>' + rank + '</div>' +
      '<div class="tf-card"><div class="tf-label">' + t('tf_side_tips') + '</div><ol class="tf-tips">' +
        '<li>' + t('tf_side_tip_1') + '</li><li>' + t('tf_side_tip_2') + '</li><li>' + t('tf_side_tip_3') + '</li></ol></div>';
  }

  function syncFromTokens() {
    _expr = '';
    _usedNums = [];
    for (var i = 0; i < _tokens.length; i++) {
      var tk = _tokens[i];
      if (tk.type === 'num') {
        _expr += String(tk.val);
        _usedNums.push(tk.idx);
      } else {
        _expr += tk.ch === '*' ? '×' : tk.ch === '/' ? '÷' : tk.ch;
      }
    }
  }

  function formatEvalNum(v) {
    if (Math.abs(v - Math.round(v)) < 1e-9) return String(Math.round(v));
    return String(Math.round(v * 100) / 100);
  }

  function evalTokens(tokens) {
    if (!tokens || tokens.length === 0) return null;
    var raw = '';
    for (var i = 0; i < tokens.length; i++) {
      raw += tokens[i].type === 'num' ? String(tokens[i].val) : tokens[i].ch;
    }
    if (!/^[0-9+\-*/().\s]+$/.test(raw)) return null;
    try {
      var val = Function('"use strict"; return (' + raw + ');')();
      return (typeof val === 'number' && isFinite(val)) ? val : null;
    } catch (e) { return null; }
  }

  function pushNumToken(idx, val) {
    if (_usedNums.indexOf(idx) >= 0) return;
    if (_tokens.length > 0 && _tokens[_tokens.length - 1].type === 'num') return;
    _tokens.push({ type: 'num', idx: idx, val: val });
    syncFromTokens();
    updateDisplay();
  }

  // 10 to 13 are typed as two keys: "1" picks a 1 if there is one, and the next key turns it into 1x.
  // Without a 1 it waits (_oneAt = where the expression stood) for that second key.
  var _oneAt = -1;
  function typeDigit(k) {
    var nums = _lastState.numbers, last = _tokens[_tokens.length - 1];
    var free = function(v) { return nums.findIndex(function(n, i) { return n === v && _usedNums.indexOf(i) < 0; }); };
    var waiting = _oneAt === _tokens.length;
    _oneAt = -1;
    var two = free(10 + Number(k));
    if (two >= 0 && (waiting || (last && last.type === 'num' && last.val === 1))) {
      if (!waiting) { _tokens.pop(); syncFromTokens(); }
      pushNumToken(two, nums[two]);
      return;
    }
    var one = free(Number(k));
    if (one >= 0) pushNumToken(one, nums[one]);
    else if (k === '1' && !(last && last.type === 'num')) _oneAt = _tokens.length;
  }

  function updateDisplay() {
    var el = document.getElementById('tfExpr');
    if (el) {
      if (_expr) {
        var pv = evalTokens(_tokens);
        el.textContent = _expr + (pv !== null ? ('  = ' + formatEvalNum(pv)) : '');
      } else {
        el.textContent = t('tf_expr_placeholder');
      }
    }
    var numsDiv = document.getElementById('tfNums');
    var roundSolved = !!(_lastState && (_lastState.phase !== 'playing' || (_lastState.playerSubmissions && _lastState.playerSubmissions[_playerIndex] && _lastState.playerSubmissions[_playerIndex].correct)));
    if (numsDiv) {
      var children = numsDiv.children;
      for (var j = 0; j < children.length; j++) {
        var isUsed = _usedNums.indexOf(j) >= 0;
        children[j].className = 'tf-num ' + _numColors[j] + (isUsed ? ' used' : '');
        children[j].disabled = isUsed || roundSolved;
      }
    }
    var subBtn = document.getElementById('tfSubmitBtn');
    if (subBtn) subBtn.disabled = roundSolved || _tokens.length === 0;
    var undoBtn = document.getElementById('tfUndoBtn');
    if (undoBtn) undoBtn.disabled = roundSolved || _tokens.length === 0;
    var clrBtn = document.getElementById('tfClearBtn');
    if (clrBtn) clrBtn.disabled = roundSolved || _tokens.length === 0;
  }

  window._tfPushOp = function(op) {
    _tokens.push({ type: 'op', ch: op });
    syncFromTokens();
    updateDisplay();
  };

  window._tfUndo = function() {
    if (_tokens.length > 0) {
      _tokens.pop();
      syncFromTokens();
      updateDisplay();
    }
  };

  window._tfClear = function() {
    _tokens = [];
    syncFromTokens();
    updateDisplay();
  };

  window._tfSubmit = function() {
    if (!_expr.trim()) { showToast(t('tf_enter_expr')); return; }
    var realExpr = _expr.replace(/×/g, '*').replace(/÷/g, '/');
    window.makeGameMove({ expression: realExpr });
  };

  window._tfNextRound = function() {
    // Send next_round to server (add it as a global if not exists)
    if (typeof window._sendNextRound === 'function') {
      window._sendNextRound();
    }
  };

  var _countdownTimer = null;
  var _roundLocalStart = 0;     // client-local Date.now() when current timed round started
  var _lastTimedNumsKey = '';   // detect numbers change to reset local timer
  var _hintLevel = 0;           // progressive hint, resets each round

  // startCountdown accepts (roundTime, roundStartedAt) or (endsAt, infoEl) for legacy mode.
  // roundStartedAt is now a client-local Date.now() to avoid cross-machine clock skew.
  function startCountdown(arg1, arg2, infoEl) {
    var tick;
    if (typeof arg1 === 'number' && typeof arg2 === 'number' && arg1 > 0 && arg2 > 0) {
      // roundTime (seconds), roundStartedAt (client-local timestamp)
      var roundTime = arg1;
      var startedAt = arg2;
      tick = function() {
        var elapsed = (Date.now() - startedAt) / 1000;
        var remaining = Math.max(0, Math.ceil(roundTime - elapsed));
        updateCountdownDisplay(remaining, infoEl);
        if (remaining <= 0) {
          stopCountdown();
        } else {
          _countdownTimer = setTimeout(tick, 200);
        }
      };
    } else {
      // Legacy mode: absolute endsAt timestamp
      var endsAt = arg1;
      tick = function() {
        var remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
        updateCountdownDisplay(remaining, infoEl);
        if (remaining <= 0) {
          stopCountdown();
        } else {
          _countdownTimer = setTimeout(tick, 200);
        }
      };
    }
    stopCountdown();
    tick();
  }

  function stopCountdown() {
    if (_countdownTimer) { clearTimeout(_countdownTimer); _countdownTimer = null; }
  }

  function updateCountdownDisplay(remaining, infoEl) {
    if (!infoEl) infoEl = document.getElementById('tfInfo');
    if (!infoEl) return;
    if (remaining <= 0) {
      infoEl.innerHTML = '<span style="color:#e74c3c;font-weight:700;">' + t('tf_time_up') + '</span>';
      mirrorTimer(infoEl);
      return;
    }
    var mins = Math.floor(remaining / 60);
    var secs = remaining % 60;
    var color = remaining <= 10 ? '#e74c3c' : remaining <= 30 ? '#f39c12' : 'var(--text-muted)';
    infoEl.innerHTML = '<span style="color:' + color + ';font-weight:700;">' + tf('tf_time_remaining', (mins > 0 ? mins + t('tf_minutes') : '') + secs + t('tf_seconds')) + '</span>';
    mirrorTimer(infoEl);
  }

  function mirrorTimer(infoEl) {
    var el = document.querySelector('#tfLeft .tf-side-timer');
    if (el) el.innerHTML = infoEl.innerHTML;
  }

  function showToast(msg) {
    var t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.id = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(function() { t.classList.remove('show'); }, 1800);
  }

  // ---- Solver & progressive hints ----
  function findSolution(nums) {
    var ops = ['+', '-', '*', '/'];
    var opSym = { '+': '+', '-': '-', '*': '×', '/': '÷' };
    var EPS = 1e-9;

    function applyOp(a, b, op) {
      if (op === '+') return a + b;
      if (op === '-') return a - b;
      if (op === '*') return a * b;
      if (op === '/' && Math.abs(b) > EPS) return a / b;
      return null;
    }

    function permutations(arr) {
      if (arr.length <= 1) return [arr.slice()];
      var result = [];
      for (var i = 0; i < arr.length; i++) {
        var rest = arr.slice(0, i).concat(arr.slice(i + 1));
        var perms = permutations(rest);
        for (var j = 0; j < perms.length; j++) {
          result.push([arr[i]].concat(perms[j]));
        }
      }
      return result;
    }

    var perms = permutations(nums);
    for (var pi = 0; pi < perms.length; pi++) {
      var p = perms[pi];
      var a = p[0], b = p[1], c = p[2], d = p[3];
      var sa = '' + a, sb = '' + b, sc = '' + c, sd = '' + d;
      for (var o1 = 0; o1 < 4; o1++) {
        for (var o2 = 0; o2 < 4; o2++) {
          for (var o3 = 0; o3 < 4; o3++) {
            var op1 = ops[o1], op2 = ops[o2], op3 = ops[o3];
            var s1 = opSym[op1], s2 = opSym[op2], s3 = opSym[op3];
            var v1, v2, v3, v4, v5, v6, t1, t2;
            // Pattern 1: ((a op1 b) op2 c) op3 d
            t1 = applyOp(a, b, op1);
            if (t1 !== null) {
              t2 = applyOp(t1, c, op2);
              if (t2 !== null) {
                v1 = applyOp(t2, d, op3);
                if (v1 !== null && Math.abs(v1 - 24) < EPS)
                  return { str: '((' + sa + s1 + sb + ')' + s2 + sc + ')' + s3 + sd, nums: p, ops: [s1, s2, s3], pattern: 1 };
              }
            }
            // Pattern 2: (a op1 (b op2 c)) op3 d
            t1 = applyOp(b, c, op2);
            if (t1 !== null) {
              t2 = applyOp(a, t1, op1);
              if (t2 !== null) {
                v2 = applyOp(t2, d, op3);
                if (v2 !== null && Math.abs(v2 - 24) < EPS)
                  return { str: '(' + sa + s1 + '(' + sb + s2 + sc + '))' + s3 + sd, nums: p, ops: [s1, s2, s3], pattern: 2 };
              }
            }
            // Pattern 3: (a op1 b) op2 (c op3 d)
            t1 = applyOp(a, b, op1);
            t2 = applyOp(c, d, op3);
            if (t1 !== null && t2 !== null) {
              v3 = applyOp(t1, t2, op2);
              if (v3 !== null && Math.abs(v3 - 24) < EPS)
                return { str: '(' + sa + s1 + sb + ')' + s2 + '(' + sc + s3 + sd + ')', nums: p, ops: [s1, s2, s3], pattern: 3 };
            }
            // Pattern 4: a op1 ((b op2 c) op3 d)
            t1 = applyOp(b, c, op2);
            if (t1 !== null) {
              t2 = applyOp(t1, d, op3);
              if (t2 !== null) {
                v4 = applyOp(a, t2, op1);
                if (v4 !== null && Math.abs(v4 - 24) < EPS)
                  return { str: sa + s1 + '((' + sb + s2 + sc + ')' + s3 + sd + ')', nums: p, ops: [s1, s2, s3], pattern: 4 };
              }
            }
            // Pattern 5: a op1 (b op2 (c op3 d))
            t1 = applyOp(c, d, op3);
            if (t1 !== null) {
              t2 = applyOp(b, t1, op2);
              if (t2 !== null) {
                v5 = applyOp(a, t2, op1);
                if (v5 !== null && Math.abs(v5 - 24) < EPS)
                  return { str: sa + s1 + '(' + sb + s2 + '(' + sc + s3 + sd + '))', nums: p, ops: [s1, s2, s3], pattern: 5 };
              }
            }
          }
        }
      }
    }
    return null;
  }

  var HINT_STEPS = 4;

  function generateHint(solution) {
    // Four progressive steps, from direction to the concrete first move; never the full answer.
    if (!solution) return null;
    var ops = solution.ops, n = solution.nums, pat = solution.pattern;
    function calc(x, y, sym) {
      if (sym === '×') return x * y;
      if (sym === '+') return x + y;
      if (sym === '-') return x - y;
      if (sym === '÷') return x / y;
      return null;
    }
    function fmt(v) { return Number.isInteger(v) ? '' + v : (Math.round(v * 100) / 100) + ''; }
    // Final step = left op right. `single` is the number kept for the last step (null when split into two pairs).
    var lastOp, single, rest, groupVal, pairA, pairB;
    if (pat === 3) {
      lastOp = ops[1];
      pairA = [n[0], n[1], calc(n[0], n[1], ops[0])];
      pairB = [n[2], n[3], calc(n[2], n[3], ops[2])];
    } else if (pat === 1 || pat === 2) {
      lastOp = ops[2]; single = n[3]; rest = [n[0], n[1], n[2]];
      groupVal = pat === 1 ? calc(calc(n[0], n[1], ops[0]), n[2], ops[1]) : calc(n[0], calc(n[1], n[2], ops[1]), ops[0]);
    } else {
      lastOp = ops[0]; single = n[0]; rest = [n[1], n[2], n[3]];
      groupVal = pat === 4 ? calc(calc(n[1], n[2], ops[1]), n[3], ops[2]) : calc(n[1], calc(n[2], n[3], ops[2]), ops[1]);
    }
    switch (_hintLevel) {
      case 1:
        return t({ '×': 'tf_h1_mul', '+': 'tf_h1_add', '-': 'tf_h1_sub', '÷': 'tf_h1_div' }[lastOp]);
      case 2:
        if (pat === 3) return tf('tf_h2_pairs', pairA[0], pairA[1], pairB[0], pairB[1]);
        return tf('tf_h2_single', single);
      case 3:
        if (pat === 3) return tf('tf_h3_pairs', fmt(pairA[2]), fmt(pairB[2]), lastOp);
        return tf('tf_h3_single', window.listOf(rest), fmt(groupVal), single);
      default: {
        var fs = pat === 2 || pat === 4 ? [n[1], n[2], ops[1]] : pat === 5 ? [n[2], n[3], ops[2]] : [n[0], n[1], ops[0]];
        return tf('tf_first_step', fs[0], fs[2], fs[1], fmt(calc(fs[0], fs[1], fs[2])));
      }
    }
  }

  // Reset hint level when new numbers appear
  function resetHintForRound() {
    _hintLevel = 0;
    var hintEl = document.getElementById('tfHint');
    if (hintEl) hintEl.textContent = '';
    var hintBtn = document.getElementById('tfHintBtn');
    clearInterval(_hintCooldownTimer); _hintCooldownTimer = null;
    // 人少+有机器人：开局10s冷却，之后每次2s；否则15s冷却，每次5s
    var fewPlayers = _lastState && _lastState._hasBots && (_lastState._realPlayerCount || 99) < 3;
    var openCd = fewPlayers ? 10 : 15;
    if (hintBtn) startHintCooldown(hintBtn, openCd, true);
  }

  var _hintCooldownTimer = null;
  var HINT_COOLDOWN = 5; // seconds between hints after using a hint (default)

  function startHintCooldown(btn, seconds, isOpening) {
    if (!btn) return;
    var remain = seconds != null ? seconds : HINT_COOLDOWN;
    btn.disabled = true;
    var baseLabel = t('tf_hint');
    btn.innerHTML = art(isOpening ? tf('tf_hint_wait', remain) : tf('tf_hint_wait_short', remain));
    clearInterval(_hintCooldownTimer);
    _hintCooldownTimer = setInterval(function() {
      remain--;
      if (remain <= 0) {
        clearInterval(_hintCooldownTimer);
        _hintCooldownTimer = null;
        // Only re-enable if not exhausted
        if (_hintLevel < HINT_STEPS) btn.disabled = false;
        btn.innerHTML = art(baseLabel);
      } else {
        btn.innerHTML = art(isOpening ? tf('tf_hint_wait', remain) : tf('tf_hint_wait_short', remain));
      }
    }, 1000);
  }

  window._tfHint = function() {
    var hintEl = document.getElementById('tfHint');
    var hintBtn = document.getElementById('tfHintBtn');
    if ((hintBtn && hintBtn.disabled) || _hintLevel >= HINT_STEPS) return; // guard against spam / programmatic calls
    if (!_lastState || !_lastState.numbers) { if (hintEl) hintEl.textContent = t('tf_no_numbers'); return; }
    var solution = findSolution(_lastState.numbers.slice());
    if (!solution) {
      if (hintEl) hintEl.textContent = t('tf_no_solution');
      if (hintBtn) hintBtn.disabled = true;
      return;
    }
    _hintLevel++;
    var hintText = generateHint(solution);
    if (hintEl && hintText) {
      hintEl.innerHTML = gi('bulb') + ' ' + esc(tf('tf_hint_step', _hintLevel, HINT_STEPS) + '  ' + hintText);
    }
    updateSides();
    if (_hintLevel >= HINT_STEPS) {
      if (hintBtn) { hintBtn.disabled = true; hintBtn.innerHTML = art(t('tf_hint_exhausted')); }
    } else {
      var fewPlayers = _lastState && _lastState._hasBots && (_lastState._realPlayerCount || 99) < 3;
      startHintCooldown(hintBtn, fewPlayers ? 2 : HINT_COOLDOWN, false);
    }
  };
})();
