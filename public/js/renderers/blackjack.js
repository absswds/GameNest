// Blackjack (二十一点) renderer — CardTable green casino felt with dealer zone,
// opponent seats, player's own hand + bet bar, and bottom action/chip dock.
(function () {
  var STYLES = [
    '#bjWrap .ct-seats { gap: 4px; }',
    '#bjWrap .ct-seat { gap: 2px; flex: 1 1 0; max-width: 112px; }',
    '#bjWrap .ct-ava { width: 40px; height: 40px; font-size: 22px; }',
    '#bjWrap .ct-name { font-size: 11.5px; margin-top: 2px; }',
    '#bjWrap .ct-tag { font-size: 10.5px; padding: 1px 7px; }',
    '#bjWrap .bj-seat-meta { display: flex; align-items: center; justify-content: center; gap: 4px; flex-wrap: wrap; font-size: 11px; line-height: 1.25; font-variant-numeric: tabular-nums; }',
    '#bjWrap .bj-seat-chips { color: #fde68a; font-weight: 800; }',
    '#bjWrap .bj-seat-bet { padding: 0 5px; border-radius: 999px; background: rgba(240,197,104,.22); color: #fde68a; font-weight: 800; }',
    '#bjWrap .bj-seat-hand { display: flex; align-items: center; justify-content: center; gap: 4px; margin-top: 2px; }',
    '#bjWrap .bj-mini-group { display: flex; align-items: center; justify-content: center; gap: 0; }',
    '#bjWrap .bj-mini-group .pc-card { --w: 22px; box-shadow: 0 1px 4px rgba(0,0,0,.4); }',
    '#bjWrap .bj-mini-group .pc-card + .pc-card { margin-left: -12px; }',
    '#bjWrap .bj-mini-group .pc-corner { font-size: 7px; top: 1.5px; left: 2px; }',
    '#bjWrap .bj-mini-group .pc-corner .pc-suit { font-size: 6px; }',
    '#bjWrap .bj-mini-group .pc-pip { font-size: 9px; }',

    '#bjWrap .ct-center { gap: 10px; min-height: 92px; }',
    '#bjWrap .bj-meta { display: flex; align-items: center; justify-content: center; gap: 6px; flex-wrap: wrap; }',
    '#bjWrap .bj-pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; background: rgba(0,0,0,.28); box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); color: rgba(255,255,255,.9); }',
    '#bjWrap .bj-pill.is-gold { background: rgba(240,197,104,.22); box-shadow: inset 0 0 0 1px rgba(240,197,104,.48); color: #fde68a; }',
    '#bjWrap .bj-pill.is-alert { background: rgba(56,189,248,.2); box-shadow: inset 0 0 0 1px rgba(56,189,248,.45); color: #bae6fd; }',
    '#bjWrap .bj-timer-badge { min-width: 38px; text-align: center; padding: 2px 8px; border-radius: 999px; font-weight: 800; font-size: 11.5px; font-variant-numeric: tabular-nums; background: rgba(240,197,104,.22); box-shadow: inset 0 0 0 1px rgba(240,197,104,.5); color: #ffe08a; }',
    '#bjWrap .bj-timer-badge.is-urgent { background: rgba(239,68,68,.32); box-shadow: inset 0 0 0 1px rgba(239,68,68,.72); color: #fecaca; }',

    '#bjWrap .bj-dealer-zone { display: flex; flex-direction: column; align-items: center; gap: 6px; }',
    '#bjWrap .bj-dealer-header { display: flex; align-items: center; justify-content: center; gap: 6px; flex-wrap: wrap; }',
    '#bjWrap .bj-dealer-title { font-weight: 800; font-size: 13px; letter-spacing: .04em; color: #fef3c7; }',
    '#bjWrap .bj-dealer-rule { font-size: 11px; color: rgba(255,255,255,.68); padding: 1px 8px; border-radius: 999px; background: rgba(0,0,0,.25); }',
    '#bjWrap .bj-total-pill { display: inline-flex; align-items: center; justify-content: center; min-width: 26px; padding: 1px 8px; border-radius: 999px; font-weight: 800; font-size: 12px; font-variant-numeric: tabular-nums; background: rgba(0,0,0,.5); box-shadow: inset 0 0 0 1px rgba(255,255,255,.22); color: #fff; }',
    '#bjWrap .bj-total-pill.is-bj { background: linear-gradient(135deg, #f59e0b, #d97706); box-shadow: inset 0 0 0 1px #fde68a; color: #1c1917; }',
    '#bjWrap .bj-total-pill.is-bust { background: rgba(220,38,38,.88); box-shadow: inset 0 0 0 1px #fca5a5; color: #fff; }',
    '#bjWrap .bj-dealer-cards { display: flex; align-items: center; justify-content: center; min-height: 64px; }',
    '#bjWrap .bj-dealer-cards .pc-group { --pc-overlap: -16px; gap: 0; }',
    '#bjWrap .bj-dealer-cards .pc-group .pc-card { --w: clamp(48px, 16cqw, 64px); box-shadow: 0 3px 9px rgba(0,0,0,.35); }',
    '#bjWrap .bj-dealer-cards .pc-group .pc-card + .pc-card { margin-left: var(--pc-overlap); }',
    '#bjWrap .bj-empty-slot { width: 44px; height: 62px; border-radius: 7px; border: 1.5px dashed rgba(255,255,255,.24); display: flex; align-items: center; justify-content: center; font-size: 12px; color: rgba(255,255,255,.38); }',

    '#bjWrap .ct-hand { padding-top: 4px; }',
    '#bjWrap .ct-hand:empty { display: none; }',
    '#bjWrap .ct-hand .pc-card { --w: clamp(50px, 14cqw, 66px); }',
    '#bjWrap .bj-my-bar { display: flex; align-items: center; justify-content: center; gap: 6px; flex-wrap: wrap; font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; }',
    '#bjWrap .bj-my-bar:empty { display: none; }',
    '#bjWrap .bj-my-pill { display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px; border-radius: 999px; background: rgba(0,0,0,.3); box-shadow: inset 0 0 0 1px rgba(255,255,255,.14); color: #f8fafc; }',
    '#bjWrap .bj-my-bet { padding: 3px 10px; border-radius: 999px; font-weight: 800; background: radial-gradient(circle at 30% 30%, #fbbf24, #b45309); color: #111827; box-shadow: inset 0 0 0 1px rgba(255,255,255,.55); }',
    '#bjWrap .bj-my-outcome { padding: 3px 10px; border-radius: 999px; font-weight: 800; }',
    '#bjWrap .bj-my-outcome.is-win, #bjWrap .bj-my-outcome.is-blackjack { background: rgba(34,197,94,.28); box-shadow: inset 0 0 0 1px rgba(74,222,128,.65); color: #bbf7d0; }',
    '#bjWrap .bj-my-outcome.is-blackjack { background: linear-gradient(135deg, rgba(245,158,11,.42), rgba(217,119,6,.42)); box-shadow: inset 0 0 0 1px #fde68a; color: #fef08a; }',
    '#bjWrap .bj-my-outcome.is-push { background: rgba(148,163,184,.28); box-shadow: inset 0 0 0 1px rgba(203,213,225,.5); color: #e2e8f0; }',
    '#bjWrap .bj-my-outcome.is-lose, #bjWrap .bj-my-outcome.is-bust { background: rgba(239,68,68,.28); box-shadow: inset 0 0 0 1px rgba(248,113,113,.6); color: #fecaca; }',
    '#bjWrap .bj-my-outcome.is-info { background: rgba(59,130,246,.28); box-shadow: inset 0 0 0 1px rgba(96,165,250,.55); color: #bfdbfe; }',

    '#bjWrap .ct-actions { gap: 6px; }',
    '#bjWrap .ct-actions .btn { flex: 1 1 0; min-width: 78px; max-width: 240px; min-height: 44px; padding: 0 10px; font-size: 13.5px; white-space: nowrap; }',
    '#bjWrap .ct-actions .bj-chip-btn { flex: 0 1 auto; min-width: 56px; min-height: 44px; padding: 0 11px; border-radius: 999px; font-size: 13.5px; font-weight: 800; border: 2px dashed rgba(255,255,255,.72); box-shadow: 0 3px 8px rgba(0,0,0,.32); }',
    '#bjWrap .ct-actions .bj-chip-10 { background: radial-gradient(circle at 30% 30%, #3b82f6, #1d4ed8); }',
    '#bjWrap .ct-actions .bj-chip-25 { background: radial-gradient(circle at 30% 30%, #22c55e, #15803d); }',
    '#bjWrap .ct-actions .bj-chip-50 { background: radial-gradient(circle at 30% 30%, #ef4444, #b91c1c); }',
    '#bjWrap .ct-actions .bj-chip-100 { background: radial-gradient(circle at 30% 30%, #334155, #0f172a); }',
    '#bjWrap .ct-actions .bj-chip-200 { background: radial-gradient(circle at 30% 30%, #a855f7, #6b21a8); }',
    '#bjWrap .ct-actions .bj-chip-all { background: linear-gradient(135deg, #f59e0b, #b45309); color: #111827; border-style: solid; border-color: #fde68a; }',
    '#bjWrap .ct-actions .bj-chip-repeat { background: linear-gradient(135deg, #0ea5e9, #0369a1); color: #fff; border-style: solid; border-color: #bae6fd; }',
    '#bjWrap .ct-actions .bj-btn-hit { background: linear-gradient(135deg, #10b981, #059669); }',
    '#bjWrap .ct-actions .bj-btn-stand { background: linear-gradient(135deg, #f59e0b, #d97706); color: #111827; }',
    '#bjWrap .ct-actions .bj-btn-double { background: linear-gradient(135deg, #6366f1, #4338ca); }',
    '.bj-fly-chip { position: fixed; left: 0; top: 0; width: 18px; height: 18px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fbbf24, #b45309); border: 2px dashed #fffdf8; box-shadow: 0 2px 6px rgba(0,0,0,.4); pointer-events: none; z-index: 920; }',

    // six at an upright phone: the total goes under the cards, or neighbours overlap
    '@media (max-width: 560px) {',
    '  #bjWrap .bj-seat-hand { flex-direction: column; gap: 2px; }',
    '  #bjWrap .bj-mini-group .pc-card + .pc-card { margin-left: -13px; }',
    '}',
    '@container (min-width: 700px) {',
    '  #bjWrap .ct-ava { width: 52px; height: 52px; font-size: 28px; }',
    '  #bjWrap .ct-name { font-size: 13px; }',
    '  #bjWrap .bj-mini-group .pc-card { --w: 28px; }',
    '  #bjWrap .bj-mini-group .pc-card + .pc-card { margin-left: -14px; }',
    '  #bjWrap .bj-dealer-cards .pc-group .pc-card { --w: 62px; }',
    '  #bjWrap .ct-hand .pc-card { --w: 68px; }',
    '}',

    '@media (orientation: landscape) and (max-height: 540px) {',
    '  #bjWrap .ct-in { padding: 6px 10px; gap: 4px; }',
    '  #bjWrap .ct-seats.arc .ct-seat:first-child, #bjWrap .ct-seats.arc .ct-seat:last-child { margin-top: 0; }',
    '  #bjWrap .ct-seats.around .ct-seat.at-top { gap: 20px; max-width: none; }',
    '  #bjWrap .ct-ava { width: 30px; height: 30px; font-size: 17px; }',
    '  #bjWrap .ct-name { font-size: 11px; margin-top: 1px; }',
    '  #bjWrap .bj-seat-meta { font-size: 10px; }',
    '  #bjWrap .bj-mini-group .pc-card { --w: 18px; }',
    '  #bjWrap .bj-mini-group .pc-card + .pc-card { margin-left: -10px; }',
    '  #bjWrap .bj-total-pill { font-size: 10.5px; padding: 0 6px; min-width: 22px; }',
    '  #bjWrap .ct-center { min-height: 58px; gap: 4px; }',
    '  #bjWrap .bj-dealer-rule { display: none; }',
    '  #bjWrap .bj-dealer-zone { flex-direction: row; gap: 10px; }',
    '  #bjWrap .bj-dealer-cards { min-height: 48px; }',
    '  #bjWrap .bj-dealer-cards .pc-group .pc-card { --w: 38px; }',
    '  #bjWrap .bj-empty-slot { width: 34px; height: 48px; font-size: 10px; }',
    '  #bjWrap .ct-dock { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 4px 10px; }',
    '  #bjWrap .ct-bar { grid-column: 1; grid-row: 1; justify-self: start; }',
    '  #bjWrap .ct-actions { grid-column: 2; grid-row: 1; justify-content: flex-end; gap: 6px; }',
    '  #bjWrap .ct-actions .btn { min-height: 38px; min-width: 72px; font-size: 13px; padding: 0 10px; flex: 0 1 auto; }',
    '  #bjWrap .ct-actions .bj-chip-btn { min-height: 38px; min-width: 46px; font-size: 12px; padding: 0 8px; }',
    // the hand sits in the middle of the same row: wrap before reaching it (up to 6 cards)
    '  #bjWrap .bj-my-bar { grid-column: 1 / -1; grid-row: 2; justify-content: flex-start; justify-self: start; max-width: calc(50% - 104px); }',
    '  #bjWrap .ct-hand { grid-column: 1 / -1; grid-row: 2; padding-top: 0; justify-self: center; width: 44%; }',
    '  #bjWrap .ct-hand .pc-card { --w: 42px; }',
    '}'
  ].join('\n');

  var BET_AMOUNTS = [10, 25, 50, 100, 200];

  var container = null;
  var table = null;
  var myBarEl = null;
  var onMove = null;
  var timerId = null;
  var currentDeadline = 0;
  var prev = null;
  var lastBetAmount = 0;
  var prevControlsSig = null;

  function tr(key, fallback) {
    var fn = window._t || window.t;
    if (typeof fn === 'function') {
      var res = fn(key);
      if (res && res !== key) return res;
    }
    return fallback !== undefined ? fallback : key;
  }

  function tf(key, fallback) {
    var args = Array.prototype.slice.call(arguments, 2);
    var s = tr(key, fallback);
    var idx = 0;
    return String(s).replace(/%s/g, function () {
      return idx < args.length ? args[idx++] : '%s';
    });
  }

  var esc = window.escapeHtml;

  function isReducedMotion() {
    if (window.Motion && typeof window.Motion.reduced === 'function' && window.Motion.reduced()) return true;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function flyChip(fromEl, toEl, duration) {
    if (!fromEl || !toEl || typeof fromEl.animate !== 'function' || isReducedMotion()) return;
    var host = document.body || (table && table.root);
    if (!host) return;
    var chip = document.createElement('div');
    chip.className = 'bj-fly-chip';
    host.appendChild(chip);
    var fr = typeof fromEl.getBoundingClientRect === 'function' ? fromEl.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
    var tr = typeof toEl.getBoundingClientRect === 'function' ? toEl.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
    var fx = fr.left + (fr.width || 0) / 2;
    var fy = fr.top + (fr.height || 0) / 2;
    var tx = tr.left + (tr.width || 0) / 2;
    var ty = tr.top + (tr.height || 0) / 2;
    var anim = chip.animate([
      { transform: 'translate(' + fx + 'px,' + fy + 'px) translate(-50%,-50%) scale(0.9)', opacity: 0.95 },
      { transform: 'translate(' + tx + 'px,' + ty + 'px) translate(-50%,-50%) scale(1)', opacity: 1 }
    ], { duration: duration || 300, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
    var done = function () { if (chip.parentNode) chip.remove(); };
    anim.onfinish = done;
    anim.oncancel = done;
  }

  function seatName(idx) {
    var fn = window.getPlayerName || window.playerName;
    if (typeof fn === 'function') return fn(idx);
    return tr('bj_seat', 'Seat') + ' ' + (idx + 1);
  }

  function sendMove(data) {
    var fn = onMove || window.makeGameMove;
    if (typeof fn === 'function') fn(data);
  }

  function cardSig(cards) {
    if (!Array.isArray(cards) || cards.length === 0) return '';
    return cards.map(function (c) {
      return c && c.id ? c.id : 'back';
    }).join(',');
  }

  function renderCardsHtml(cards, prevCards, size, groupClass) {
    if (!Array.isArray(cards) || cards.length === 0) return '';
    var reduced = isReducedMotion();
    var prevLen = Array.isArray(prevCards) ? prevCards.length : 0;
    var hadHidden = Array.isArray(prevCards) && prevCards.length > 1 && !prevCards[1];
    var hasNew = !reduced && (cards.length > prevLen || (hadHidden && !!cards[1]));
    var html = '<div class="pc-group' + (groupClass ? ' ' + groupClass : '') + (hasNew ? ' pc-deal' : '') + '">';
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      if (window.CardUI && typeof window.CardUI.render === 'function') {
        html += window.CardUI.render(c, {
          size: size || 'md',
          faceDown: !c,
          index: i
        });
      } else {
        html += '<span class="bj-pill">' + esc(c ? c.rank + c.suit : '?') + '</span>';
      }
    }
    html += '</div>';
    return html;
  }

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function updateTimerDom() {
    if (!table || !table.center) return;
    var badge = table.center.querySelector('#bj-timer-badge');
    if (!badge) return;
    if (!currentDeadline || currentDeadline <= 0) {
      badge.style.display = 'none';
      return;
    }
    var remSec = Math.max(0, Math.ceil((currentDeadline - Date.now()) / 1000));
    badge.style.display = 'inline-block';
    badge.textContent = remSec + 's';
    badge.classList.toggle('is-urgent', remSec <= 5);
  }

  function startTimer(deadline) {
    currentDeadline = deadline || 0;
    stopTimer();
    updateTimerDom();
    if (currentDeadline > Date.now()) {
      timerId = setInterval(updateTimerDom, 250);
    }
  }

  function ensureTable(el) {
    container = el;
    table = window.CardTable.mount(el, { theme: 'green', id: 'bjWrap' });
    myBarEl = document.createElement('div');
    myBarEl.className = 'bj-my-bar';
    table.handEl.parentNode.insertBefore(myBarEl, table.handEl);
  }

  function seatTagInfo(state, i) {
    var status = (state.status && state.status[i]) || '';
    var bet = (state.bets && state.bets[i]) || 0;
    var res = state.lastResults && state.lastResults[i];
    if ((state.phase === 'settle' || state.phase === 'over') && res && res.outcome !== 'out') {
      var netStr = res.net > 0 ? '+$' + res.net : (res.net < 0 ? '-$' + Math.abs(res.net) : '±$0');
      var outText = tr('bj_outcome_' + res.outcome, res.outcome.toUpperCase()) + ' ' + netStr;
      var kind = (res.outcome === 'win' || res.outcome === 'blackjack') ? 'gold' :
        (res.outcome === 'lose' || res.outcome === 'bust') ? 'red' : '';
      return { tag: outText, tagKind: kind };
    }
    if (state.phase === 'bet') {
      if (status === 'out') return { tag: tr('bj_status_out', 'OUT'), tagKind: 'red' };
      if (bet > 0) return { tag: tr('bj_status_ready', 'LOCKED'), tagKind: '' };
      return { tag: tr('bj_status_betting', 'BETTING'), tagKind: '' };
    }
    if (state.phase === 'play') {
      if (status === 'blackjack') return { tag: tr('bj_outcome_blackjack', 'BLACKJACK'), tagKind: 'gold' };
      if (status === 'bust') return { tag: tr('bj_outcome_bust', 'BUST'), tagKind: 'red' };
      if (status === 'double') return { tag: tr('bj_status_doubled', 'DOUBLED'), tagKind: '' };
      if (status === 'stand') return { tag: tr('bj_status_stood', 'STOOD'), tagKind: '' };
    }
    return { tag: '', tagKind: '' };
  }

  function renderSeats(state, selfIdx, isFirstRender) {
    var n = state.playerCount || 1;
    var order = window.CardTable.order(n, selfIdx);
    var seatData = order.map(function (i) {
      var chips = (state.chips && state.chips[i]) || 0;
      var bet = (state.bets && state.bets[i]) || 0;
      var hand = (state.hands && state.hands[i]) || [];
      var hv = (state.handTotals && state.handTotals[i]) || { label: '0', blackjack: false, bust: false };
      var isTurn =
        (state.phase === 'play' && state.currentPlayer === i) ||
        (state.phase === 'bet' && state.status && state.status[i] === 'betting' && !(bet > 0));
      var isOut = state.status && state.status[i] === 'out';

      var sub = '<div class="bj-seat-meta">' +
        '<span class="bj-seat-chips">$' + esc(chips) + '</span>' +
        (bet > 0 ? '<span class="bj-seat-bet" data-role="bet-chip">$' + esc(bet) + '</span>' : '') +
        '</div>';

      var newSig = cardSig(hand);
      var prevCards = isFirstRender ? hand : (newSig !== prev.seatSigs[i] ? prev.seatCards[i] : hand);
      if (hand.length > 0) {
        var pillCls = 'bj-total-pill' + (hv.blackjack ? ' is-bj' : (hv.bust ? ' is-bust' : ''));
        sub += '<div class="bj-seat-hand">' +
          renderCardsHtml(hand, prevCards, 'sm', 'bj-mini-group') +
          '<span class="' + pillCls + '">' + esc(hv.label) + '</span>' +
          '</div>';
      }
      prev.seatSigs[i] = newSig;
      prev.seatCards[i] = hand.map(function (c) { return c ? { id: c.id } : null; });

      var tagInfo = seatTagInfo(state, i);
      return {
        index: i,
        count: null,
        active: !!isTurn,
        out: !!isOut,
        sub: sub,
        tag: tagInfo.tag,
        tagKind: tagInfo.tagKind
      };
    });

    window.CardTable.me(table, selfIdx, selfIdx >= 0 && !!state.status && state.status[selfIdx] === 'out');
    window.CardTable.seats(table, seatData);

    var settledNow = !isFirstRender && prev.phase !== state.phase && (state.phase === 'settle' || state.phase === 'over');
    if (!isFirstRender && !isReducedMotion()) {
      order.forEach(function (i) {
        var curBet = (state.bets && state.bets[i]) || 0;
        var seatNode = table.seatsEl.querySelector('.ct-seat[data-seat="' + i + '"]');
        var avaNode = seatNode ? (seatNode.querySelector('.ct-ava') || seatNode) : null;
        var betNode = seatNode ? seatNode.querySelector('[data-role="bet-chip"]') : null;
        if (curBet > (prev.bets[i] || 0) && prev.round === state.round) {
          if (avaNode && betNode) flyChip(avaNode, betNode, 300);
          if (betNode && window.Motion && typeof window.Motion.pop === 'function') window.Motion.pop(betNode);
        }
        if (settledNow && state.lastResults && state.lastResults[i]) {
          var res = state.lastResults[i];
          if (res.outcome === 'win' || res.outcome === 'blackjack') {
            if (avaNode && (betNode || seatNode)) flyChip(betNode || seatNode, avaNode, 320);
          }
        }
        prev.bets[i] = curBet;
      });
    } else {
      order.forEach(function (i) {
        prev.bets[i] = (state.bets && state.bets[i]) || 0;
      });
    }
  }

  function renderCenter(state, isFirstRender) {
    var dHand = state.dealerHand || [];
    var dealerText = '—';
    var dealerCls = 'bj-total-pill';
    if (dHand.length > 0) {
      if (!state.dealerRevealed) {
        dealerText = (state.dealerLabel || '?') + ' + ?';
      } else if (state.dealerBlackjack) {
        dealerCls += ' is-bj';
        dealerText = 'BJ 21';
      } else if (state.dealerBust) {
        dealerCls += ' is-bust';
        dealerText = tr('bj_outcome_bust', 'BUST') + ' ' + state.dealerLabel;
      } else {
        dealerText = state.dealerLabel || String(state.dealerTotal || 0);
      }
    }

    var newDealerSig = cardSig(dHand);
    var dealerCardsHtml = dHand.length > 0
      ? renderCardsHtml(dHand, isFirstRender ? dHand : (newDealerSig !== prev.dealerSig ? prev.dealerCards : dHand), 'md', '')
      : '<div class="bj-empty-slot">' + esc(tr('bj_no_cards', '—')) + '</div>';

    var roundText = tf('bj_round_n', 'Round %s/%s', state.round || 1, state.totalRounds || 10);
    var shoeText = tr('bj_shoe', 'Shoe') + ': ' + (state.shoeRemaining || 0) + '/' + (state.shoeTotal || 104);

    var html =
      '<div class="bj-meta">' +
        '<span class="bj-pill is-gold" id="bj-round-pill">' + esc(roundText) + '</span>' +
        '<span class="bj-pill" id="bj-shoe-pill">' + esc(shoeText) + '</span>' +
        (state.reshuffled ? '<span class="bj-pill is-alert" id="bj-reshuffle-pill">' + esc(tr('bj_reshuffled', 'Shoe reshuffled')) + '</span>' : '') +
        '<span class="bj-timer-badge" id="bj-timer-badge" style="display:none"></span>' +
      '</div>' +
      '<div class="bj-dealer-zone">' +
        '<div class="bj-dealer-header">' +
          '<span class="bj-dealer-title">' + esc(tr('bj_dealer', 'Dealer')) + '</span>' +
          '<span class="bj-dealer-rule">' + esc(tr('bj_dealer_rule', 'Stands on soft 17')) + '</span>' +
          '<span class="' + dealerCls + '" id="bj-dealer-total">' + esc(dealerText) + '</span>' +
        '</div>' +
        '<div class="bj-dealer-cards" id="bj-dealer-cards">' + dealerCardsHtml + '</div>' +
      '</div>';

    if (window.CardTable.setHtml(table.center, html)) {
      prev.dealerSig = newDealerSig;
      prev.dealerCards = dHand.map(function (c) { return c ? { id: c.id } : null; });
    }
    var dl = state.deadline || 0;
    if (dl > 0 && window.ServerClock && typeof state.msLeft === 'number') {
      dl = state.msLeft > 0 ? Date.now() + window.ServerClock.msLeft(state) : 0;
    }
    startTimer(dl);
  }

  function renderStatus(state, selfIdx) {
    var html = '';
    var mine = false;
    var isSpec = selfIdx < 0;

    if (state.phase === 'bet') {
      if (isSpec) {
        html = esc(tr('bj_spectating', 'Spectating')) + ' · ' + esc(tr('bj_waiting_bets', 'Waiting for bets...'));
      } else if ((state.status && state.status[selfIdx] === 'out') || ((state.chips && state.chips[selfIdx]) || 0) <= 0) {
        html = '<span class="bad">' + esc(tr('bj_you_are_out', 'Out of chips for this round')) + '</span>';
      } else if (state.bets && state.bets[selfIdx] > 0) {
        html = esc(tr('bj_bet_locked_msg', 'Bet locked')) + ' $' + esc(state.bets[selfIdx]) + ' · ' + esc(tr('bj_waiting_others_bet', 'Waiting for other players to bet...'));
      } else {
        mine = true;
        html = esc(tr('bj_place_your_bet', 'Place your bet'));
      }
    } else if (state.phase === 'play') {
      if (!isSpec && state.currentPlayer === selfIdx) {
        mine = true;
        html = esc(tr('bj_your_turn', 'Your turn — Hit, Stand, or Double'));
      } else if (state.currentPlayer >= 0) {
        html = esc(seatName(state.currentPlayer)) + ' ' + esc(tr('bj_is_acting', 'is acting...'));
      } else {
        html = esc(tr('bj_dealer_turn', 'Dealer turn...'));
      }
    } else if (state.phase === 'settle') {
      html = esc(tr('bj_round_settled', 'Round settled')); // the pill next to my chips says win or lose
    } else if (state.phase === 'over') {
      html = esc(tr('bj_game_over', 'Game Over'));
    }

    window.CardTable.status(table, html, mine);
  }

  function renderMyHandAndBar(state, selfIdx, isFirstRender) {
    if (selfIdx < 0) {
      window.CardTable.setHtml(myBarEl, '');
      window.CardTable.hand(table, []);
      return;
    }

    var myChips = (state.chips && state.chips[selfIdx]) || 0;
    var myBet = (state.bets && state.bets[selfIdx]) || 0;
    var myHand = (state.hands && state.hands[selfIdx]) || [];
    var myHv = (state.handTotals && state.handTotals[selfIdx]) || { label: '0', blackjack: false, bust: false };
    var myStatus = (state.status && state.status[selfIdx]) || '';
    var myRes = state.lastResults && state.lastResults[selfIdx];

    var barParts = [];
    barParts.push('<span class="bj-my-pill">' + esc(tr('bj_chips', 'Chips')) + ': <strong>$' + esc(myChips) + '</strong></span>');
    if (myBet > 0) {
      barParts.push('<span class="bj-my-bet" data-role="my-bet">' + esc(tr('bj_bet_label', 'Bet')) + ' $' + esc(myBet) + '</span>');
    }
    if (myHand.length > 0) {
      var pillCls = 'bj-total-pill' + (myHv.blackjack ? ' is-bj' : (myHv.bust ? ' is-bust' : ''));
      barParts.push('<span class="' + pillCls + '">' + esc(myHv.label) + '</span>');
    }
    if ((state.phase === 'settle' || state.phase === 'over') && myRes && myRes.outcome !== 'out') {
      var netStr = myRes.net > 0 ? '+$' + myRes.net : (myRes.net < 0 ? '-$' + Math.abs(myRes.net) : '±$0');
      barParts.push('<span class="bj-my-outcome is-' + esc(myRes.outcome) + '" data-role="my-outcome">' +
        esc(tr('bj_outcome_' + myRes.outcome, myRes.outcome.toUpperCase()) + ' ' + netStr) + '</span>');
    } else if (state.phase === 'play') {
      if (myStatus === 'blackjack') {
        barParts.push('<span class="bj-my-outcome is-blackjack">' + esc(tr('bj_outcome_blackjack', 'BLACKJACK')) + '</span>');
      } else if (myStatus === 'bust') {
        barParts.push('<span class="bj-my-outcome is-bust">' + esc(tr('bj_outcome_bust', 'BUST')) + '</span>');
      } else if (myStatus === 'double') {
        barParts.push('<span class="bj-my-outcome is-info">' + esc(tr('bj_status_doubled', 'DOUBLED')) + '</span>');
      } else if (myStatus === 'stand') {
        barParts.push('<span class="bj-my-outcome is-push">' + esc(tr('bj_status_stood', 'STOOD')) + '</span>');
      }
    }

    var changedBar = window.CardTable.setHtml(myBarEl, barParts.join(''));
    var settledNow = !isFirstRender && prev.phase !== state.phase && (state.phase === 'settle' || state.phase === 'over');
    if (!isFirstRender && !isReducedMotion()) {
      var chipsPill = myBarEl.querySelector('.bj-my-pill');
      var betNode = myBarEl.querySelector('[data-role="my-bet"]');
      if (myBet > (prev.bets[selfIdx] || 0) && prev.round === state.round) {
        if (chipsPill && betNode) flyChip(chipsPill, betNode, 300);
        if (changedBar && betNode && window.Motion && typeof window.Motion.pop === 'function') window.Motion.pop(betNode);
      }
      if (settledNow) {
        var outNode = myBarEl.querySelector('[data-role="my-outcome"]');
        if (changedBar && outNode && window.Motion && typeof window.Motion.pop === 'function') window.Motion.pop(outNode);
        if (myRes && (myRes.outcome === 'win' || myRes.outcome === 'blackjack')) {
          if (chipsPill && (betNode || myBarEl)) flyChip(betNode || myBarEl, chipsPill, 320);
        }
      }
    }
    prev.bets[selfIdx] = myBet;

    var prevLen = Array.isArray(prev.seatCards[selfIdx]) ? prev.seatCards[selfIdx].length : 0;
    var deal = !isFirstRender && !isReducedMotion() && myHand.length > prevLen;
    prev.seatSigs[selfIdx] = cardSig(myHand);
    prev.seatCards[selfIdx] = myHand.map(function (c) { return c ? { id: c.id } : null; });

    window.CardTable.hand(table, myHand, {
      deal: deal,
      cardOpts: function (c, i) {
        return { size: 'md', faceDown: !c, index: i };
      }
    });
    // A hit: only the new card drops in, the ones already on the table stay put
    if (deal && prevLen > 0) table.handEl.querySelectorAll('.pc-card').forEach(function (el, i) {
      if (i < prevLen && el.style) el.style.animation = 'none';
    });
  }

  function renderControls(state, selfIdx) {
    if (!table) return;
    if (selfIdx < 0) {
      if (window.GNConfirmTap) window.GNConfirmTap.resetPrefix('bj-');
      window.CardTable.setHtml(table.actions, '');
      prevControlsSig = 'spec';
      return;
    }

    var myChips = (state.chips && state.chips[selfIdx]) || 0;
    var myBet = (state.bets && state.bets[selfIdx]) || 0;
    var myHand = (state.hands && state.hands[selfIdx]) || [];
    var myStatus = (state.status && state.status[selfIdx]) || '';
    var myResForSig = state.lastResults && state.lastResults[selfIdx];
    var settleMine = false;
    var settleReady = 0;
    var settleTotal = 0;

    if (state.phase === 'settle') {
      var nSeats = state.playerCount || 1;
      var cr = Array.isArray(state.continueReady) ? state.continueReady : [];
      var stArr = Array.isArray(state.status) ? state.status : [];
      for (var si = 0; si < nSeats; si++) {
        if (stArr[si] === 'out') continue;
        settleTotal++;
        if (cr[si]) settleReady++;
      }
      if (settleTotal === 0) settleTotal = nSeats;
      settleMine = !!cr[selfIdx];
    }

    var controlsSig = [
      state.phase,
      state.round || 0,
      selfIdx,
      myStatus,
      myChips,
      myBet,
      myHand.length,
      state.currentPlayer,
      lastBetAmount,
      myResForSig ? (myResForSig.outcome + ':' + myResForSig.net) : '',
      state.phase === 'settle' ? (settleMine + ':' + settleReady + '/' + settleTotal) : ''
    ].join('|');
    if (controlsSig === prevControlsSig) return;
    prevControlsSig = controlsSig;

    if (state.phase === 'bet') {
      if (myStatus === 'out' || myChips <= 0 || myBet > 0) {
        if (window.GNConfirmTap) window.GNConfirmTap.resetPrefix('bj-');
        window.CardTable.setHtml(table.actions, '');
        return;
      }

      var btns = '';
      var canRepeat = lastBetAmount > 0 && lastBetAmount <= myChips &&
        (BET_AMOUNTS.indexOf(lastBetAmount) !== -1 || lastBetAmount === myChips);
      if (canRepeat) {
        btns +=
          '<button type="button" class="btn bj-chip-btn bj-chip-repeat" id="bj-repeat-bet-btn" data-bet="' + lastBetAmount + '">' +
            esc(tf('bj_repeat_bet', 'Repeat $%s', lastBetAmount)) +
          '</button>';
      }
      for (var i = 0; i < BET_AMOUNTS.length; i++) {
        var amt = BET_AMOUNTS[i];
        var dis = amt > myChips ? ' disabled' : '';
        btns +=
          '<button type="button" class="btn bj-chip-btn bj-chip-' + amt + '" data-bet="' + amt + '"' + dis + '>' +
            '$' + amt +
          '</button>';
      }
      btns +=
        '<button type="button" class="btn bj-chip-btn bj-chip-all" data-bet="' + myChips + '">' +
          esc(tr('bj_all_in', 'All-in')) + ' ($' + myChips + ')' +
        '</button>';

      window.CardTable.setHtml(table.actions, btns);

      table.actions.querySelectorAll('[data-bet]').forEach(function (btn) {
        var amount = Number(btn.getAttribute('data-bet'));
        var isAllInBtn = btn.classList.contains('bj-chip-all');
        var isAllInAmount = amount > 0 && amount === myChips;
        if ((isAllInBtn || isAllInAmount) && window.GNConfirmTap) {
          var confirmTxt = isAllInBtn
            ? tf('bj_all_in_confirm', 'Tap again: All-in ($%s)', myChips)
            : tr('ui_tap_again_confirm', 'Tap again');
          window.GNConfirmTap.bind(btn, {
            label: btn.textContent,
            confirmLabel: confirmTxt,
            ms: 3000,
            key: 'bj-allin-' + (state.round || 1) + '-' + selfIdx + '-' + (btn.id || ('chip-' + amount)),
            onConfirm: function () {
              if (amount > 0) sendMove({ type: 'bet', amount: amount });
            }
          });
        } else {
          btn.addEventListener('click', function () {
            if (amount > 0) sendMove({ type: 'bet', amount: amount });
          });
        }
      });
      return;
    }

    if (window.GNConfirmTap) window.GNConfirmTap.resetPrefix('bj-');

    if (state.phase === 'play') {
      if (state.currentPlayer !== selfIdx) {
        window.CardTable.setHtml(table.actions, '');
        return;
      }

      var canDouble = myHand.length === 2 && myChips >= myBet && myBet > 0;
      var dblDis = canDouble ? '' : ' disabled';

      window.CardTable.setHtml(table.actions,
        '<button type="button" class="btn bj-btn-hit" data-act="hit">' +
          esc(tr('bj_hit', 'Hit')) +
        '</button>' +
        '<button type="button" class="btn bj-btn-stand" data-act="stand">' +
          esc(tr('bj_stand', 'Stand')) +
        '</button>' +
        '<button type="button" class="btn bj-btn-double" data-act="double"' + dblDis + '>' +
          esc(tr('bj_double', 'Double')) +
        '</button>'
      );

      table.actions.querySelectorAll('[data-act]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var act = btn.getAttribute('data-act');
          if (act) sendMove({ type: act });
        });
      });
      return;
    }

    if (state.phase === 'settle') {
      var waitPrefix = window._pick('等待 ', 'Waiting ');
      var btnDisabled = settleMine || myStatus === 'out';
      var btnLabel = btnDisabled
        ? (waitPrefix + settleReady + '/' + settleTotal)
        : tr('bj_next_round', 'Next Round');

      window.CardTable.setHtml(table.actions,
        '<button type="button" class="btn ct-primary bj-btn-next" id="bj-next-btn"' + (btnDisabled ? ' disabled' : '') + '>' +
          esc(btnLabel) +
        '</button>'
      );

      var nextBtn = table.actions.querySelector('#bj-next-btn');
      if (nextBtn && !btnDisabled) {
        nextBtn.addEventListener('click', function () {
          sendMove({ type: 'next' });
        });
      }
      return;
    }

    window.CardTable.setHtml(table.actions, '');
  }

  function init(el, moveCb) {
    if (typeof window.injectStylesOnce === 'function') {
      window.injectStylesOnce('bj-styles', STYLES);
    }
    stopTimer();
    onMove = moveCb || null;
    prev = null;
    lastBetAmount = 0;
    prevControlsSig = null;
    if (window.GNConfirmTap) window.GNConfirmTap.resetPrefix('bj-');
    if (document.querySelectorAll) {
      document.querySelectorAll('.bj-fly-chip').forEach(function (node) { node.remove(); });
    }
    if (el) ensureTable(el);
  }

  function render(state, arg2, arg3) {
    var playerIndex = -1;
    if (arg2 && typeof arg2 === 'object' && (arg2.nodeType || typeof arg2.querySelector === 'function')) {
      container = arg2;
      if (typeof arg3 === 'number') playerIndex = arg3;
      else if (state && typeof state.myIndex === 'number') playerIndex = state.myIndex;
    } else if (typeof arg2 === 'number') {
      playerIndex = arg2;
    } else if (state && typeof state.myIndex === 'number') {
      playerIndex = state.myIndex;
    }
    if (!container || !state) return;

    if (typeof window.injectStylesOnce === 'function') {
      window.injectStylesOnce('bj-styles', STYLES);
    }
    if (!table || !table.root || table.root.parentNode !== container || !container.querySelector('#bjWrap')) {
      ensureTable(container);
      prev = null;
      prevControlsSig = null;
    }

    var n = state.playerCount || 1;
    var selfIdx = (typeof playerIndex === 'number' && playerIndex >= 0 && playerIndex < n) ? playerIndex : -1;

    var isFirstRender = !prev || prev.playerCount !== n || (state.round || 0) < (prev.round || 0);
    if (isFirstRender) {
      prev = {
        playerCount: n,
        round: state.round || 0,
        phase: state.phase || '',
        dealerSig: null,
        dealerCards: [],
        seatSigs: Array(n).fill(null),
        seatCards: Array.from({ length: n }, function () { return []; }),
        bets: Array(n).fill(0)
      };
    }

    renderSeats(state, selfIdx, isFirstRender);
    renderCenter(state, isFirstRender);
    renderStatus(state, selfIdx);
    renderMyHandAndBar(state, selfIdx, isFirstRender);

    if (state.round === 1 && prev.round > 1) {
      lastBetAmount = 0;
    }
    if (selfIdx >= 0) {
      if (state.bets && state.bets[selfIdx] > 0) {
        lastBetAmount = state.bets[selfIdx];
      } else if (state.lastResults && state.lastResults[selfIdx] && state.lastResults[selfIdx].bet > 0) {
        lastBetAmount = state.lastResults[selfIdx].bet;
      }
    }

    renderControls(state, selfIdx);
    prev.round = state.round;
    prev.phase = state.phase;
  }

  window.gameRenderers = window.gameRenderers || new Map();
  // 二十一点结算：排名 | 玩家 | 最终筹码 | 净胜筹码（沿用 pdk-score 样式）
  function resultTable(state, r) {
    var chips = Array.isArray(state.chips) ? state.chips : [];
    var order = chips.map(function(_, i) { return i; }).sort(function(a, b) { return (chips[b] || 0) - (chips[a] || 0) || a - b; });
    var h = '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th>' + r.t('bj_tbl_rank') + '</th><th class="pdk-name">' + r.t('bj_tbl_player') + '</th><th class="pdk-num">' + r.t('bj_tbl_chips') + '</th><th class="pdk-num">' + r.t('bj_tbl_net') + '</th></tr></thead><tbody>';
    order.forEach(function(i) {
      var c = chips[i] || 0;
      var rank = 1 + chips.filter(function(v) { return (v || 0) > c; }).length;
      var top = c > 0 && r.winners.indexOf(i) >= 0;
      var net = c - 1000;
      var netCls = net < 0 ? 'neg' : net > 0 ? 'pos' : '';
      var netStr = net > 0 ? '+$' + net : (net < 0 ? '-$' + Math.abs(net) : '±$0');
      h += '<tr' + (i === r.me ? ' class="me"' : '') + '><td>' + (top ? '🏆' : rank) + '</td>' + r.nameCell(i, top) + '<td class="pdk-num pdk-total">$' + c + '</td><td class="pdk-num ' + netCls + '">' + netStr + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  function result(state, r) {
    if (!Array.isArray(state.chips)) return;
    var n = state.chips.length > 1 ? state.chips.length : 0;
    // Alone against the house: no chips left is a loss
    var broke = !n && !state.chips[0];
    return { outcome: broke ? 'lose' : r.outcome(n), html: r.tieLine('chd_result_tie', n) + resultTable(state, r) };
  }

  window.gameRenderers.set('blackjack', { result: result, init: init, render: render });
})();
