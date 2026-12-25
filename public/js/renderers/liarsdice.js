// Liar's Dice (大话骰 / 吹牛骰) — CardTable deep mahogany tavern table with opponent
// seats + bid bubbles, center current bid / reveal dice grid, and bottom dice + picker dock.
(function () {
  var STYLE_ID = 'ld-renderer-styles';
  var FACE_ORDER = [2, 3, 4, 5, 6, 1];
  var PIP_MASKS = {
    1: [4],
    2: [2, 6],
    3: [2, 4, 6],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };

  var STYLES = [
    '#ldWrap.ct.th-mahogany { --ct-hi: #743329; --ct-mid: #4d1f19; --ct-lo: #290e0c; }',
    '#ldWrap .ct-seats { gap: 4px; }',
    '#ldWrap .ct-seat { gap: 2px; flex: 1 1 0; max-width: 112px; }',
    '#ldWrap .ct-ava { width: 42px; height: 42px; font-size: 23px; }',
    '#ldWrap .ct-count { border-radius: 6px; background: linear-gradient(145deg, #3a201b, #1d0d0a); min-width: 21px; height: 26px; font-size: 12.5px; right: -12px; bottom: -4px; }',
    '#ldWrap .ct-count.is-low { background: linear-gradient(145deg, #d9523f, #a82c1e); }',
    '#ldWrap .ct-name { font-size: 11.5px; margin-top: 2px; }',
    '#ldWrap .ct-tag { font-size: 10.5px; padding: 1px 7px; }',
    '#ldWrap .ld-seat-bid { display: inline-flex; align-items: center; gap: 3px; padding: 2px 7px; border-radius: 999px; background: rgba(0,0,0,.35); box-shadow: inset 0 0 0 1px rgba(255,255,255,.16); font-size: 11px; font-weight: 800; color: rgba(255,255,255,.88); font-variant-numeric: tabular-nums; }',
    '#ldWrap .ld-seat-bid.is-current { background: rgba(240,197,104,.22); box-shadow: inset 0 0 0 1px rgba(240,197,104,.75); color: #fde68a; }',

    '#ldWrap .ct-center { gap: 8px; min-height: 92px; }',
    '#ldWrap .ld-meta { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 6px; }',
    '#ldWrap .ld-pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; background: rgba(0,0,0,.3); box-shadow: inset 0 0 0 1px rgba(255,255,255,.14); color: rgba(255,255,255,.92); }',
    '#ldWrap .ld-pill--wild { background: rgba(245,158,11,.24); color: #fde68a; box-shadow: inset 0 0 0 1px rgba(245,158,11,.55); }',
    '#ldWrap .ld-pill--used { background: rgba(239,68,68,.24); color: #fecaca; box-shadow: inset 0 0 0 1px rgba(239,68,68,.45); }',
    '#ldWrap .ld-timer-wrap { width: min(260px, 84%); height: 5px; border-radius: 999px; background: rgba(0,0,0,.34); overflow: hidden; }',
    '#ldWrap .ld-timer-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #f6d27e, #34d399); transition: width 0.1s linear; }',
    '#ldWrap .ld-timer-fill--low { background: linear-gradient(90deg, #f97316, #ef4444); }',

    '#ldWrap .ld-bid-card { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px 18px; }',
    '#ldWrap .ld-current-bid { display: flex; align-items: center; justify-content: center; gap: 8px; }',
    '#ldWrap .ld-bid-qty { font-size: 32px; font-weight: 900; line-height: 1; color: #fde68a; font-variant-numeric: tabular-nums; }',
    '#ldWrap .ld-bid-unit { font-size: 18px; font-weight: 800; color: rgba(255,255,255,.88); }',
    '#ldWrap .ld-bid-by { font-size: 12.5px; color: rgba(255,255,255,.84); text-align: center; }',

    '.ld-die { display: inline-grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(3, 1fr); gap: 2px; padding: 5px; width: 38px; height: 38px; border-radius: 8px; background: #fffdf8; border: 2px solid #d6cfc2; box-sizing: border-box; box-shadow: 0 2px 6px rgba(0,0,0,.35); flex-shrink: 0; }',
    '.ld-die--lg { width: 46px; height: 46px; padding: 6px; border-radius: 10px; }',
    '.ld-die--sm { width: 26px; height: 26px; padding: 3px; border-radius: 6px; gap: 1px; border-width: 1.5px; }',
    '.ld-die--xs { width: 18px; height: 18px; padding: 2px; border-radius: 4px; gap: 1px; border-width: 1px; }',
    '.ld-die--match { border-color: #34d399; background: #ecfdf5; box-shadow: 0 0 0 2px rgba(52,211,153,.55); }',
    '.ld-die--wild { border-color: #fbbf24; background: #fffbeb; box-shadow: 0 0 0 2px rgba(251,191,36,.55); }',
    '.ld-die--dim { opacity: 0.42; }',
    '.ld-pip { width: 100%; height: 100%; border-radius: 50%; background: transparent; }',
    '.ld-pip--on { background: #1c1917; }',
    '.ld-die--one .ld-pip--on { background: #dc2626; }',

    '#ldWrap .ld-reveal-banner { font-size: 14px; font-weight: 800; color: #fde68a; text-align: center; }',
    '#ldWrap .ld-reveal-sub { font-size: 12px; color: rgba(255,255,255,.84); text-align: center; }',
    '#ldWrap .ld-reveal-grid { width: 100%; max-width: 440px; display: flex; flex-direction: column; gap: 5px; }',
    '#ldWrap .ld-reveal-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 5px 10px; border-radius: 10px; background: rgba(0,0,0,.28); box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); }',
    '#ldWrap .ld-reveal-row--loser { background: rgba(220,38,38,.25); box-shadow: inset 0 0 0 1px rgba(248,113,113,.65); }',
    '#ldWrap .ld-reveal-name { font-size: 12.5px; font-weight: 700; min-width: 64px; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
    '#ldWrap .ld-reveal-dice { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }',

    '#ldWrap .ct-hand { padding-top: 2px; }',
    '#ldWrap .ct-hand:empty { display: none; }',
    '#ldWrap .ld-mine-row { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; }',
    '#ldWrap .ld-mine-label { font-size: 12px; font-weight: 700; color: rgba(255,255,255,.8); }',
    '#ldWrap .ld-my-dice { display: flex; align-items: center; justify-content: center; gap: 6px; flex-wrap: wrap; }',
    '#ldWrap .ld-picker-row { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 8px; padding-top: 6px; }',
    '#ldWrap .ld-qty-box { display: inline-flex; align-items: center; gap: 6px; background: rgba(0,0,0,.28); padding: 3px 6px; border-radius: 12px; box-shadow: inset 0 0 0 1px rgba(255,255,255,.14); }',
    '#ldWrap .ld-step-btn { min-width: 44px; min-height: 44px; border-radius: 9px; border: 0; background: rgba(255,255,255,.16); color: #fff; font-size: 20px; font-weight: 800; cursor: pointer; }',
    '#ldWrap .ld-step-btn:disabled { opacity: .35; cursor: not-allowed; }',
    '#ldWrap .ld-qty-val { min-width: 28px; text-align: center; font-size: 20px; font-weight: 900; font-variant-numeric: tabular-nums; color: #fde68a; }',
    '#ldWrap .ld-face-grid { display: flex; flex-wrap: wrap; gap: 5px; justify-content: center; }',
    '#ldWrap .ld-face-btn { min-width: 44px; min-height: 44px; padding: 4px; border-radius: 10px; border: 2px solid transparent; background: rgba(0,0,0,.28); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; transition: border-color 0.15s, transform 0.12s; }',
    '#ldWrap .ld-face-btn--sel { border-color: #f0c568; background: rgba(240,197,104,.22); transform: translateY(-1px); }',
    '#ldWrap .ld-face-btn:disabled { opacity: .45; cursor: not-allowed; transform: none; }',

    '#ldWrap .ct-actions .btn { min-height: 44px; }',

    '@container (min-width: 700px) {',
    '  #ldWrap .ct-ava { width: 52px; height: 52px; font-size: 28px; }',
    '  #ldWrap .ct-name { font-size: 13px; }',
    '  #ldWrap .ld-my-dice .ld-die { width: 42px; height: 42px; }',
    '  #ldWrap .ld-die--lg { width: 50px; height: 50px; }',
    '}',

    '@media (orientation: landscape) and (max-height: 540px) {',
    '  #ldWrap .ct-in { padding: 6px 10px; gap: 4px; }',
    '  #ldWrap .ct-seats.arc .ct-seat:first-child, #ldWrap .ct-seats.arc .ct-seat:last-child { margin-top: 0; }',
    '  #ldWrap .ct-seats.around .ct-seat.at-top { gap: 20px; max-width: none; }',
    '  #ldWrap .ct-ava { width: 32px; height: 32px; font-size: 18px; }',
    '  #ldWrap .ct-count { min-width: 18px; height: 22px; font-size: 11px; right: -12px; }',
    '  #ldWrap .ct-name { font-size: 11px; margin-top: 1px; }',
    '  #ldWrap .ld-seat-bid { font-size: 10px; padding: 1px 5px; }',
    '  #ldWrap .ct-center { min-height: 56px; gap: 4px; }',
    '  #ldWrap .ld-bid-card { flex-direction: row; padding: 5px 14px; gap: 12px; }',
    '  #ldWrap .ld-bid-qty { font-size: 24px; }',
    '  #ldWrap .ld-bid-unit { font-size: 15px; }',
    '  #ldWrap .ld-die--lg { width: 36px; height: 36px; padding: 4px; }',
    '  #ldWrap .ld-reveal-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 8px; max-width: 560px; }',
    '  #ldWrap .ld-reveal-row { padding: 3px 8px; }',
    '  #ldWrap .ld-reveal-row .ld-die--sm { width: 20px; height: 20px; padding: 2px; border-radius: 5px; }',
    '  #ldWrap .ct-hand { padding-top: 2px; display: flex; flex-direction: row; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: nowrap; }',
    '  #ldWrap .ld-mine-label { display: none; }',
    '  #ldWrap .ld-my-dice { gap: 4px; flex-wrap: nowrap; }',
    '  #ldWrap .ld-my-dice .ld-die { width: 30px; height: 30px; padding: 3px; border-radius: 6px; }',
    '  #ldWrap .ld-picker-row { padding-top: 0; gap: 6px; flex-wrap: nowrap; }',
    '  #ldWrap .ld-step-btn { min-width: 38px; min-height: 38px; font-size: 17px; }',
    '  #ldWrap .ld-face-btn { min-width: 38px; min-height: 38px; padding: 3px; }',
    '  #ldWrap .ld-face-btn .ld-die--sm { width: 24px; height: 24px; }',
    '  #ldWrap .ld-qty-val { font-size: 17px; min-width: 22px; }',
    '  #ldWrap .ct-actions .btn { min-height: 38px; }',
    '}',

    '@media (prefers-reduced-motion: reduce) {',
    '  #ldWrap .ld-face-btn, #ldWrap .ld-timer-fill { transition: none; }',
    '}'
  ].join('\n');

  var curState = null;
  var curContainer = null;
  var table = null;
  var curPlayerIndex = -1;
  var selQty = 1;
  var selFace = 2;
  var lastBidKey = '';
  var prevKey = '';
  var prevRound = null;
  var prevPhase = null;
  var deadlineKey = '';
  var localDeadline = 0;
  var totalMs = 20000;
  var timerRaf = 0;

  function t(key) {
    return typeof window._t === 'function' ? window._t(key) : key;
  }

  function tf(key) {
    if (typeof window._tf === 'function') {
      return window._tf.apply(null, arguments);
    }
    return key;
  }

  function playerName(idx) {
    if (typeof window.getPlayerName === 'function') return window.getPlayerName(idx);
    return 'Player ' + (idx + 1);
  }

  var esc = window.escapeHtml;

  function isReducedMotion() {
    if (window.Motion && typeof window.Motion.reduced === 'function' && window.Motion.reduced()) return true;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function faceRank(f) {
    return f === 1 ? 7 : f;
  }

  function isLegalRaise(qty, face, currentBid) {
    if (!currentBid) return qty >= 1 && face >= 1 && face <= 6;
    if (qty > currentBid.qty) return true;
    return qty === currentBid.qty && faceRank(face) > faceRank(currentBid.face);
  }

  function minLegalQty(face, currentBid) {
    if (!currentBid) return 1;
    return faceRank(face) > faceRank(currentBid.face) ? currentBid.qty : currentBid.qty + 1;
  }

  function minimalRaise(currentBid) {
    if (!currentBid) return { qty: 1, face: 2 };
    var idx = FACE_ORDER.indexOf(currentBid.face);
    if (idx >= 0 && idx < FACE_ORDER.length - 1) {
      return { qty: currentBid.qty, face: FACE_ORDER[idx + 1] };
    }
    return { qty: currentBid.qty + 1, face: 2 };
  }

  function dieHtml(face, cls) {
    var pips = PIP_MASKS[face] || [];
    var extra = (face === 1 ? ' ld-die--one' : '') + (cls ? ' ' + cls : '');
    var html = '<span class="ld-die' + extra + '" aria-label="' + face + '">';
    for (var i = 0; i < 9; i++) {
      var on = pips.indexOf(i) !== -1;
      html += '<span class="ld-pip' + (on ? ' ld-pip--on' : '') + '"></span>';
    }
    html += '</span>';
    return html;
  }

  function stopTimer() {
    if (timerRaf) {
      cancelAnimationFrame(timerRaf);
      timerRaf = 0;
    }
  }

  function updateTimerBar() {
    if (!table || !table.center || !localDeadline) return;
    var fill = table.center.querySelector('.ld-timer-fill');
    if (!fill) return;
    var left = Math.max(0, localDeadline - Date.now());
    var pct = totalMs > 0 ? Math.min(100, (left / totalMs) * 100) : 0;
    fill.style.width = pct.toFixed(1) + '%';
    if (pct < 25) fill.classList.add('ld-timer-fill--low');
    else fill.classList.remove('ld-timer-fill--low');
    if (left > 0) {
      timerRaf = requestAnimationFrame(updateTimerBar);
    }
  }

  function syncSelection(s) {
    var b = s.currentBid;
    var key = s.round + ':' + (b ? (b.qty + 'x' + b.face + '@' + b.player) : 'none');
    if (key !== lastBidKey) {
      lastBidKey = key;
      var def = minimalRaise(b);
      selQty = def.qty;
      selFace = def.face;
    } else {
      var minQ = minLegalQty(selFace, b);
      if (selQty < minQ) selQty = minQ;
    }
  }

  function lastBidBySeat(state) {
    var map = {};
    var hist = Array.isArray(state.bidHistory) ? state.bidHistory : [];
    for (var i = 0; i < hist.length; i++) {
      if (hist[i] && typeof hist[i].player === 'number') {
        map[hist[i].player] = hist[i];
      }
    }
    if (state.currentBid && typeof state.currentBid.player === 'number') {
      map[state.currentBid.player] = state.currentBid;
    }
    return map;
  }

  function renderSeats(state, selfIdx) {
    var counts = Array.isArray(state.diceCounts) ? state.diceCounts : [];
    var n = counts.length;
    var cr = Array.isArray(state.continueReady) ? state.continueReady : [];
    var lastBids = lastBidBySeat(state);
    var order = window.CardTable.order(n, selfIdx);

    window.CardTable.me(table, selfIdx, selfIdx >= 0 && !(counts[selfIdx] > 0));
    window.CardTable.seats(table, order.map(function (idx) {
      var c = counts[idx] || 0;
      var active = state.phase === 'playing' && state.currentPlayer === idx;
      var lastB = lastBids[idx];
      var isCurrent = !!(state.currentBid && state.currentBid.player === idx && state.phase === 'playing');
      var sub = lastB
        ? '<span class="ld-seat-bid' + (isCurrent ? ' is-current' : '') + '">' + lastB.qty + '&times;' + dieHtml(lastB.face, 'ld-die--xs') + '</span>'
        : '';
      var tag = '';
      var tagKind = '';
      if (c <= 0) {
        tag = t('ld_out');
        tagKind = 'red';
      } else if (state.phase === 'reveal' && cr[idx]) {
        tag = '✓';
        tagKind = 'gold';
      }
      return {
        index: idx,
        count: c,
        low: 1,
        active: active,
        out: c <= 0,
        sub: sub,
        tag: tag,
        tagKind: tagKind
      };
    }));
  }

  function renderCenter(state) {
    var counts = Array.isArray(state.diceCounts) ? state.diceCounts : [];
    var totalDice = counts.reduce(function (a, b) { return a + b; }, 0);

    var wildClass = 'ld-pill';
    var wildText = '';
    if (!state.onesWild) {
      wildText = t('ld_ones_wild_off');
    } else if (state.onesWildNow) {
      wildClass += ' ld-pill--wild';
      wildText = t('ld_ones_wild_on');
    } else {
      wildClass += ' ld-pill--used';
      wildText = t('ld_ones_wild_used');
    }

    var parts = [];
    parts.push(
      '<div class="ld-meta">' +
        '<span class="ld-pill">' + esc(tf('ld_round_n', state.round || 1)) + '</span>' +
        '<span class="ld-pill">' + esc(tf('ld_total_dice_n', totalDice)) + '</span>' +
        '<span class="' + wildClass + '">' + esc(wildText) + '</span>' +
      '</div>'
    );
    if (localDeadline) {
      parts.push('<div class="ld-timer-wrap"><div class="ld-timer-fill" style="width:100%"></div></div>');
    }

    if ((state.phase === 'reveal' || state.phase === 'ended') && state.lastReveal) {
      var rev = state.lastReveal;
      var rBid = rev.bid;
      var bidPassed = rev.count >= rBid.qty;
      var outcomeText = bidPassed
        ? tf('ld_challenge_fail', esc(playerName(rev.challenger)), rev.count, rBid.qty)
        : tf('ld_challenge_win', esc(playerName(rev.challenger)), esc(playerName(rev.bidder)), rev.count, rBid.qty);
      var wildMatch = state.onesWildNow && rBid.face !== 1;
      parts.push('<div class="ld-reveal-banner">' + outcomeText + '</div>');
      parts.push('<div class="ld-reveal-sub">' + tf('ld_bid_summary', esc(playerName(rev.bidder)), rBid.qty, rBid.face, rev.count) + '</div>');
      var gridHtml = '<div class="ld-reveal-grid">';
      for (var p = 0; p < rev.dice.length; p++) {
        var hand = rev.dice[p] || [];
        if (hand.length === 0) continue;
        var isLoser = p === rev.loser;
        gridHtml += '<div class="ld-reveal-row' + (isLoser ? ' ld-reveal-row--loser' : '') + '">';
        gridHtml += '<span class="ld-reveal-name">' + esc(playerName(p)) + (isLoser ? ' (-1)' : '') + '</span>';
        gridHtml += '<div class="ld-reveal-dice">';
        for (var j = 0; j < hand.length; j++) {
          var d = hand[j];
          var dCls = 'ld-die--sm';
          if (d === rBid.face) dCls += ' ld-die--match';
          else if (wildMatch && d === 1) dCls += ' ld-die--wild';
          else dCls += ' ld-die--dim';
          gridHtml += dieHtml(d, dCls);
        }
        gridHtml += '</div></div>';
      }
      gridHtml += '</div>';
      parts.push(gridHtml);
    } else if (state.currentBid) {
      var cb = state.currentBid;
      parts.push(
        '<div class="ct-panel ld-bid-card">' +
          '<div class="ld-current-bid">' +
            '<span class="ld-bid-qty">' + cb.qty + '</span>' +
            '<span class="ld-bid-unit">' + esc(t('ld_bid_unit')) + '</span>' +
            dieHtml(cb.face, 'ld-die--lg') +
          '</div>' +
          '<div class="ld-bid-by">' + tf('ld_current_bid_by', esc(playerName(cb.player))) + '</div>' +
        '</div>'
      );
    } else {
      parts.push('<div class="ct-empty">' + esc(t('ld_no_bid_yet')) + '</div>');
    }

    window.CardTable.setHtml(table.center, parts.join(''));
  }

  function renderStatus(state, selfIdx) {
    var counts = Array.isArray(state.diceCounts) ? state.diceCounts : [];
    var myCount = selfIdx >= 0 ? (counts[selfIdx] || 0) : 0;
    var isMyTurn = selfIdx >= 0 && state.phase === 'playing' && state.currentPlayer === selfIdx && myCount > 0;
    var html = '';
    var mine = false;

    if (state.phase === 'ended') {
      html = esc(tf('ld_winner_banner', playerName(state.winner)));
    } else if (state.phase === 'reveal') {
      html = esc(state.lastReveal ? tf('ld_announce_lost_die', playerName(state.lastReveal.loser)) : t('ld_phase_reveal'));
    } else if (state.phase === 'playing') {
      if (selfIdx < 0) {
        html = esc(t('ld_spectating')) + ' · ' + esc(tf('ld_waiting_turn', playerName(state.currentPlayer)));
      } else if (myCount <= 0) {
        html = '<span class="bad">' + esc(t('ld_eliminated_note')) + '</span> · ' + esc(tf('ld_waiting_turn', playerName(state.currentPlayer)));
      } else if (isMyTurn) {
        mine = true;
        html = esc(t('your_turn'));
      } else {
        html = esc(tf('ld_waiting_turn', playerName(state.currentPlayer)));
      }
    }

    window.CardTable.status(table, html, mine);
  }

  // The dice and the bid picker update separately: the picker changes with every bid, and
  // rebuilding the dice with it cut the new-round roll animation short.
  function handPart(name) {
    var el = table.handEl.querySelector('[data-ld-part="' + name + '"]');
    if (!el) {
      el = document.createElement('div');
      el.setAttribute('data-ld-part', name);
      el.style.display = 'contents';
      table.handEl.appendChild(el);
    }
    return el;
  }

  function renderMyHandAndPicker(state, selfIdx) {
    var counts = Array.isArray(state.diceCounts) ? state.diceCounts : [];
    if (selfIdx < 0 || (counts[selfIdx] || 0) <= 0) {
      table.handEl.innerHTML = '';
      return;
    }
    var dicePart = handPart('dice');
    var pickerPart = handPart('picker');

    var totalDice = counts.reduce(function (a, b) { return a + b; }, 0);
    var isMyTurn = state.phase === 'playing' && state.currentPlayer === selfIdx;
    var myDice = Array.isArray(state.dice) && Array.isArray(state.dice[selfIdx]) ? state.dice[selfIdx] : [];

    var diceHtml = '<div class="ld-mine-row">' +
      '<span class="ld-mine-label">' + esc(t('ld_your_dice')) + '</span>' +
      '<div class="ld-my-dice">';
    for (var md = 0; md < myDice.length; md++) {
      if (myDice[md]) diceHtml += dieHtml(myDice[md], '');
    }
    diceHtml += '</div></div>';

    var pickerHtml = '';
    if (state.phase === 'playing') {
      var minQ = minLegalQty(selFace, state.currentBid);
      var canDec = isMyTurn && selQty > minQ;
      var canInc = isMyTurn && selQty < Math.max(99, totalDice + 5);
      pickerHtml += '<div class="ld-picker-row">';
      pickerHtml +=
        '<div class="ld-qty-box">' +
          '<button type="button" class="ld-step-btn" data-ld-step="-1"' + (canDec ? '' : ' disabled') + ' aria-label="-">&minus;</button>' +
          '<span class="ld-qty-val">' + selQty + '</span>' +
          '<button type="button" class="ld-step-btn" data-ld-step="1"' + (canInc ? '' : ' disabled') + ' aria-label="+">+</button>' +
        '</div>';
      pickerHtml += '<div class="ld-face-grid">';
      for (var fi = 0; fi < FACE_ORDER.length; fi++) {
        var f = FACE_ORDER[fi];
        var selCls = f === selFace ? ' ld-face-btn--sel' : '';
        pickerHtml +=
          '<button type="button" class="ld-face-btn' + selCls + '" data-ld-face="' + f + '"' + (isMyTurn ? '' : ' disabled') + '>' +
            dieHtml(f, 'ld-die--sm') +
          '</button>';
      }
      pickerHtml += '</div></div>';
    }

    window.CardTable.setHtml(dicePart, diceHtml);
    if (window.CardTable.setHtml(pickerPart, pickerHtml)) {
      table.handEl.querySelectorAll('[data-ld-step]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (window.GNConfirmTap) window.GNConfirmTap.resetPrefix('ld-');
          if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('tap');
          var delta = Number(this.getAttribute('data-ld-step'));
          var floor = minLegalQty(selFace, curState.currentBid);
          selQty = Math.max(floor, selQty + delta);
          draw();
        });
      });

      table.handEl.querySelectorAll('[data-ld-face]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (window.GNConfirmTap) window.GNConfirmTap.resetPrefix('ld-');
          if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('tap');
          selFace = Number(this.getAttribute('data-ld-face'));
          var floor = minLegalQty(selFace, curState.currentBid);
          if (selQty < floor) selQty = floor;
          draw();
        });
      });
    }
  }

  function renderActions(state, selfIdx) {
    var counts = Array.isArray(state.diceCounts) ? state.diceCounts : [];
    var n = counts.length;
    var myCount = selfIdx >= 0 ? (counts[selfIdx] || 0) : 0;

    if (selfIdx < 0 || state.phase === 'ended') {
      if (window.GNConfirmTap) window.GNConfirmTap.resetPrefix('ld-');
      window.CardTable.setHtml(table.actions, '');
      return;
    }

    if (state.phase === 'reveal') {
      if (window.GNConfirmTap) window.GNConfirmTap.resetPrefix('ld-');
      var cr = Array.isArray(state.continueReady) ? state.continueReady : [];
      var revReady = 0;
      var revTotal = 0;
      for (var ri = 0; ri < n; ri++) {
        if ((counts[ri] || 0) <= 0) continue;
        revTotal++;
        if (cr[ri]) revReady++;
      }
      if (revTotal === 0) revTotal = n;
      var revMine = !!cr[selfIdx];
      var revDisabled = revMine || myCount <= 0;
      var revLabel = revDisabled
        ? (window._pick('等待 ', 'Waiting ') + revReady + '/' + revTotal)
        : t('ld_continue');

      if (window.CardTable.setHtml(table.actions,
        '<button type="button" class="btn ct-primary ld-btn-next" data-ld-act="next"' + (revDisabled ? ' disabled' : '') + '>' + esc(revLabel) + '</button>'
      )) {
        var nextBtn = table.actions.querySelector('[data-ld-act="next"]');
        if (nextBtn && !nextBtn.disabled) {
          nextBtn.addEventListener('click', function () {
            if (!curState || curState.phase !== 'reveal') return;
            window.makeGameMove({ type: 'next' });
          });
        }
      }
      return;
    }

    if (state.phase === 'playing' && myCount > 0) {
      var isMyTurn = state.currentPlayer === selfIdx;
      var legalNow = isLegalRaise(selQty, selFace, state.currentBid);
      var html =
        '<button type="button" class="btn ct-primary ld-act-btn" data-ld-act="bid"' + (isMyTurn && legalNow ? '' : ' disabled') + '>' +
          esc(tf('ld_bid_btn', selQty, selFace)) +
        '</button>' +
        '<button type="button" class="btn ct-danger ld-act-btn ld-btn-challenge" data-ld-act="challenge"' + (isMyTurn && state.currentBid ? '' : ' disabled') + '>' +
          esc(t('ld_challenge_btn')) +
        '</button>';

      if (window.CardTable.setHtml(table.actions, html)) {
        var bidBtn = table.actions.querySelector('[data-ld-act="bid"]');
        if (bidBtn) {
          bidBtn.addEventListener('click', function () {
            if (!curState || curState.phase !== 'playing') return;
            if (window.GNConfirmTap) window.GNConfirmTap.resetPrefix('ld-');
            if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('tap');
            window.makeGameMove({ type: 'bid', qty: selQty, face: selFace });
          });
        }
      }

      var chalBtn = table.actions.querySelector('[data-ld-act="challenge"]');
      if (chalBtn && isMyTurn && state.currentBid) {
        var chalKey = 'ld-chal-' + state.round + '-' + (state.bidHistory ? state.bidHistory.length : 0) + '-' + state.currentPlayer;
        if (chalBtn._ldKey !== chalKey) {
          chalBtn._ldKey = chalKey;
          var sendChallenge = function () {
            if (!curState || curState.phase !== 'playing' || !curState.currentBid) return;
            window.makeGameMove({ type: 'challenge' });
          };
          if (window.GNConfirmTap) {
            window.GNConfirmTap.bind(chalBtn, {
              label: t('ld_challenge_btn'),
              confirmLabel: t('ui_tap_again_confirm'),
              ms: 3000,
              key: chalKey,
              onConfirm: sendChallenge
            });
          } else {
            chalBtn.addEventListener('click', sendChallenge);
          }
        }
      } else if (window.GNConfirmTap) {
        window.GNConfirmTap.resetPrefix('ld-');
      }
      return;
    }

    if (window.GNConfirmTap) window.GNConfirmTap.resetPrefix('ld-');
    window.CardTable.setHtml(table.actions, '');
  }

  function ensureTable(el) {
    curContainer = el;
    table = window.CardTable.mount(el, { theme: 'mahogany', id: 'ldWrap' });
  }

  function draw() {
    var state = curState;
    var container = curContainer;
    if (!state || !container) return;
    stopTimer();

    if (typeof window.injectStylesOnce === 'function') {
      window.injectStylesOnce(STYLE_ID, STYLES);
    } else if (!document.getElementById(STYLE_ID)) {
      var st = document.createElement('style');
      st.id = STYLE_ID;
      st.textContent = STYLES;
      document.head.appendChild(st);
    }

    if (!table || !table.root || table.root.parentNode !== container || !container.querySelector('#ldWrap')) {
      ensureTable(container);
    }

    var counts = Array.isArray(state.diceCounts) ? state.diceCounts : [];
    var n = counts.length;
    var selfIdx = (typeof curPlayerIndex === 'number' && curPlayerIndex >= 0 && curPlayerIndex < n) ? curPlayerIndex : -1;

    var dKey = state.phase + ':' + state.round + ':' + state.currentPlayer + ':' + (state.bidHistory ? state.bidHistory.length : 0);
    if (dKey !== deadlineKey) {
      deadlineKey = dKey;
      if (state.turnMsLeft && state.turnMsLeft > 0) {
        localDeadline = Date.now() + state.turnMsLeft;
        totalMs = state.phase === 'reveal' ? 8000 : ((state.turnTime || 20) * 1000);
        if (state.turnMsLeft > totalMs) totalMs = state.turnMsLeft;
      } else {
        localDeadline = 0;
        totalMs = 0;
      }
    }

    renderSeats(state, selfIdx);
    renderCenter(state);
    renderStatus(state, selfIdx);
    renderMyHandAndPicker(state, selfIdx);
    renderActions(state, selfIdx);

    var isFirstRender = prevPhase === null || (state.round || 0) < (prevRound || 0);
    var curKey = state.phase + ':' + state.round + ':' + (state.bidHistory ? state.bidHistory.length : 0);
    if (!isFirstRender && window.Motion && !isReducedMotion()) {
      if (curKey !== prevKey) {
        var cardEl = table.center.querySelector('.ld-bid-card') || table.center.querySelector('.ld-reveal-grid');
        if (cardEl && typeof window.Motion.pop === 'function') {
          window.Motion.pop(cardEl);
        }
      }
    }
    prevKey = curKey;

    if (isFirstRender) {
      prevRound = state.round;
      prevPhase = state.phase;
    } else if (state.phase !== prevPhase || state.round !== prevRound) {
      if (state.phase === 'playing' && (state.round > prevRound || (prevPhase === 'reveal' && state.round >= prevRound))) {
        if (!isReducedMotion() && table && table.handEl) {
          var myDiceEls = table.handEl.querySelectorAll('.ld-my-dice .ld-die');
          for (var di = 0; di < myDiceEls.length; di++) {
            var dieEl = myDiceEls[di];
            if (dieEl && typeof dieEl.animate === 'function') {
              dieEl.animate([
                { transform: 'perspective(300px) rotateY(180deg) rotateZ(-12deg) scale(0.84)' },
                { transform: 'perspective(300px) rotateY(40deg) rotateZ(10deg) scale(1.08)', offset: 0.45 },
                { transform: 'perspective(300px) rotateY(-10deg) rotateZ(-6deg) scale(1.03)', offset: 0.75 },
                { transform: 'perspective(300px) rotateY(0deg) rotateZ(0deg) scale(1)' }
              ], { duration: 340, delay: Math.min(di, 5) * 12, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
            }
          }
        }
        if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('dice');
        if (window.GNHaptics && typeof window.GNHaptics.play === 'function') {
          try { window.GNHaptics.play('dice'); } catch (e) {}
        }
      } else if (state.phase === 'reveal' && prevPhase !== 'reveal' && state.lastReveal) {
        var revInfo = state.lastReveal;
        if (selfIdx === revInfo.loser) {
          if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('lose');
          if (window.GNHaptics && typeof window.GNHaptics.play === 'function') {
            try { window.GNHaptics.play('lose'); } catch (e) {}
          }
        } else if (selfIdx === revInfo.challenger || selfIdx === revInfo.bidder) {
          if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('score');
          if (window.GNHaptics && typeof window.GNHaptics.play === 'function') {
            try { window.GNHaptics.play('card'); } catch (e) {}
          }
        } else {
          if (window.GNSfx && typeof window.GNSfx.play === 'function') window.GNSfx.play('whoosh');
          if (window.GNHaptics && typeof window.GNHaptics.play === 'function') {
            try { window.GNHaptics.play('tick'); } catch (e) {}
          }
        }
      }
      prevRound = state.round;
      prevPhase = state.phase;
    }

    if (localDeadline) {
      updateTimerBar();
    }
  }

  function init(boardArea) {
    if (typeof window.injectStylesOnce === 'function') {
      window.injectStylesOnce(STYLE_ID, STYLES);
    } else if (!document.getElementById(STYLE_ID)) {
      var st = document.createElement('style');
      st.id = STYLE_ID;
      st.textContent = STYLES;
      document.head.appendChild(st);
    }
    selQty = 1;
    selFace = 2;
    lastBidKey = '';
    prevKey = '';
    prevRound = null;
    prevPhase = null;
    deadlineKey = '';
    localDeadline = 0;
    stopTimer();
    if (window.GNConfirmTap) window.GNConfirmTap.resetPrefix('ld-');
    if (boardArea) ensureTable(boardArea);
  }

  function render(state, boardArea, playerIndex) {
    curState = state;
    curContainer = boardArea;
    curPlayerIndex = typeof playerIndex === 'number' ? playerIndex : -1;
    syncSelection(state);
    draw();
  }

  window.gameRenderers = window.gameRenderers || new Map();
  function resultTable(state, r) {
    var counts = (state && state.diceCounts) || [];
    var h = '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th class="pdk-name">' + r.t('ld_res_player') + '</th><th class="pdk-num">' + r.t('ld_res_dice') + '</th></tr></thead><tbody>';
    counts.forEach(function(c, i) {
      h += '<tr' + (i === r.me ? ' class="me"' : '') + '>' + r.nameCell(i, i === state.winner, ' 🏆') + '<td class="pdk-num' + (c > 0 ? ' pdk-total' : '') + '">' + c + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  function result(state, r) {
    return { html: resultTable(state, r) };
  }

  window.gameRenderers.set('liarsdice', { result: result, init: init, render: render });
})();
