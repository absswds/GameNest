// public/js/renderers/uno.js
(function() {
  window.gameRenderers = window.gameRenderers || new Map();

  function gIcon(name) { return window.GameIcons ? window.GameIcons.svg(name) : ''; }
  function t(key) { return typeof _t === 'function' ? _t(key) : key; }
  function tf(key) {
    var args = Array.prototype.slice.call(arguments, 1);
    return String(t(key)).replace(/%s/g, function() { return args.shift(); });
  }

  var COLOR_HEX = { red: '#e74c3c', blue: '#3498db', green: '#2ecc71', yellow: '#f1c40f', wild: '#888' };
  var COLOR_ORDER = ['red', 'blue', 'green', 'yellow'];
  var CARD_COLOR = { red: '#d63a2f', blue: '#1f6fd1', green: '#2c9a55', yellow: '#f2b705' };

  var ICONS = {
    skip: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="3"/><path d="M6.2 17.8 17.8 6.2" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>',
    skipall: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="3.5 2.2"/><circle cx="12" cy="12" r="5.5" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M8.1 15.9 15.9 8.1" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
    discardall: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="9" height="12" rx="1.8" fill="none" stroke="currentColor" stroke-width="2"/><rect x="7.5" y="5.5" width="9" height="12" rx="1.8" fill="#fff" stroke="currentColor" stroke-width="2"/><path d="M12 10v9m-3.2-3.2L12 19l3.2-3.2" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    reverse: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9.5h11l-3-3M19 14.5H8l3 3" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    wild: '<svg viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(-28 12 12)"><path d="M12 3a6 9 0 0 0-6 9h6z" fill="#d63a2f"/><path d="M12 3a6 9 0 0 1 6 9h-6z" fill="#1f6fd1"/><path d="M12 21a6 9 0 0 1-6-9h6z" fill="#f2b705"/><path d="M12 21a6 9 0 0 0 6-9h-6z" fill="#2c9a55"/></g></svg>',
    roulette: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="#1c1b19" stroke="#fff" stroke-width="1.2"/><path d="M12 12V3.5a8.5 8.5 0 0 1 8.5 8.5z" fill="#1f6fd1"/><path d="M12 12h8.5a8.5 8.5 0 0 1-8.5 8.5z" fill="#2c9a55"/><path d="M12 12v8.5A8.5 8.5 0 0 1 3.5 12z" fill="#f2b705"/><path d="M12 12H3.5A8.5 8.5 0 0 1 12 3.5z" fill="#d63a2f"/><path d="M12 3.5v17M3.5 12h17" stroke="#fff" stroke-width="1.1"/><circle cx="12" cy="12" r="3" fill="#fff" stroke="#1c1b19" stroke-width="1.1"/><path d="M12 2.2 14 5.4h-4z" fill="#fff"/></svg>'
  };

  function isMercyOn(state) {
    var v = state && state._options && state._options.unoMercy;
    return v === true || v === 'true';
  }

  function drawValue(card) {
    if (!card) return 0;
    if (card.value === '+2') return 2;
    if (card.value === '+4') return 4;
    if (card.value === '+6') return 6;
    if (card.value === '+10') return 10;
    return 0;
  }

  function valueGlyph(value) {
    if (ICONS[value]) return ICONS[value];
    if (value === '+2' || value === '+4' || value === '+6' || value === '+10') {
      var cls = 'uf-num uf-plus' + (value === '+10' ? ' uf-plus-wide' : '');
      return '<span class="' + cls + '">' + value + '</span>';
    }
    return '<span class="uf-num">' + value + '</span>';
  }

  function cornerLabel(value) {
    if (value === 'skip') return '⊘';
    if (value === 'skipall') return '⊘!';
    if (value === 'reverse') return '⇄';
    if (value === 'discardall') return '»';
    if (value === 'wild') return '';
    if (value === 'roulette') return '◎';
    return value;
  }

  function cardFace(card) {
    var isWild = card.color === 'wild';
    var bg = isWild ? '#1c1b19' : (CARD_COLOR[card.color] || '#888');
    var corner = cornerLabel(card.value);
    var extraCls = '';
    var center;
    if (isWild && (card.value === '+4' || card.value === '+6' || card.value === '+10')) {
      var plusCls = 'uf-num uf-plus uf-over' + (card.value === '+10' ? ' uf-plus-wide' : '');
      center = ICONS.wild + '<span class="' + plusCls + '">' + card.value + '</span>';
      if (card.value === '+6') extraCls = ' uf-p6';
      else if (card.value === '+10') extraCls = ' uf-p10';
    } else if (card.value === 'roulette') {
      center = ICONS.roulette;
      extraCls = ' uf-roulette';
    } else if (card.value === 'skipall') {
      center = ICONS.skipall;
      extraCls = ' uf-skipall';
    } else if (card.value === 'discardall') {
      center = ICONS.discardall;
      extraCls = ' uf-discardall';
    } else {
      center = valueGlyph(card.value);
    }
    return '<div class="uf' + extraCls + '" style="--uc:' + bg + '">' +
      '<span class="uf-oval">' + center + '</span>' +
      (corner ? '<span class="uf-corner">' + corner + '</span><span class="uf-corner uf-br">' + corner + '</span>' : '') +
    '</div>';
  }

  function cardBack() {
    return '<div class="uf uf-back" style="--uc:#1c1b19"><span class="uf-oval">' + ICONS.wild + '</span></div>';
  }

  var STYLES = [
    '.uno-center-wrap { display: flex; flex-direction: column; align-items: center; gap: 10px; }',
    '.uno-play-area { display: flex; gap: 20px; align-items: center; justify-content: center; }',
    '.uno-color-ring { padding: 5px; border-radius: 16px; background: rgba(0,0,0,.18); box-shadow: 0 0 0 3.5px var(--uno-cur, rgba(255,255,255,.35)), 0 0 26px 4px var(--uno-cur, rgba(255,255,255,.2)); transition: box-shadow .3s ease; }',
    '.uno-discard-card, .uno-draw-pile { --cw: 72px; width: 72px; height: 104px; border-radius: 11px; position: relative; background: #fff; box-shadow: 0 4px 14px rgba(0,0,0,.38); }',
    '.uno-draw-pile { display: flex; align-items: center; justify-content: center; }',
    '.uno-pile-count { position: absolute; bottom: -20px; left: 50%; transform: translateX(-50%); font-size: 11.5px; font-weight: 800; color: rgba(255,255,255,.85); white-space: nowrap; text-shadow: 0 1px 2px rgba(0,0,0,.45); }',
    '.uno-draw-stack { position: absolute; top: -8px; right: -8px; background: #e74c3c; color: #fff; font-size: 12px; font-weight: 800; padding: 2px 8px; border-radius: 999px; box-shadow: 0 2px 6px rgba(0,0,0,.35); white-space: nowrap; }',
    '.uno-meta-pill { display: inline-flex; align-items: center; gap: 8px; padding: 4px 14px; border-radius: 999px; background: rgba(0,0,0,.28); box-shadow: inset 0 0 0 1px rgba(255,255,255,.14); font-size: 12.5px; font-weight: 800; color: #fff; margin-top: 8px; max-width: 100%; flex-wrap: wrap; justify-content: center; }',
    '.uno-mercy-badge { padding: 1px 7px; border-radius: 999px; background: linear-gradient(180deg, #ff6b4a, #c23b2b); color: #fff; font-size: 10.5px; font-weight: 900; letter-spacing: .3px; }',
    '.uno-color-dot { width: 12px; height: 12px; border-radius: 50%; background: var(--uno-cur, #999); box-shadow: 0 0 0 2px rgba(255,255,255,.75), 0 0 8px var(--uno-cur, transparent); flex-shrink: 0; }',
    '.uno-dir-arrow { font-size: 15px; line-height: 1; color: #f6d27e; }',
    '.uno-scroll-tip { text-align: center; font-size: 11px; font-weight: 700; color: rgba(255,255,255,.78); margin-top: 2px; line-height: 1.2; min-height: 14px; }',
    '.ct-row .uno-card { --cw: var(--w); background: transparent !important; border: 0; padding: 0; cursor: pointer; }',
    '.uno-card.not-playable { filter: brightness(.6) saturate(.7); cursor: default; }',
    '@media (hover: hover) { .uno-card.playable:hover { transform: translateY(-8px); box-shadow: 0 10px 20px rgba(0,0,0,.36); } }',
    '.uno-card.playable { box-shadow: 0 2px 8px rgba(0,0,0,.34), 0 0 0 2px rgba(255,255,255,.85); }',
    '.uf { position: absolute; inset: 0; border-radius: inherit; background: var(--uc); box-shadow: inset 0 0 0 3px #fff; overflow: hidden; color: var(--uc); }',
    '.uf-p6 { box-shadow: inset 0 0 0 3px #ffd23f, inset 0 0 0 5px #8a4b00; }',
    '.uf-p10 { box-shadow: inset 0 0 0 3px #ff5a3c, inset 0 0 0 5px #ffd23f; }',
    '.uf-roulette { box-shadow: inset 0 0 0 3px #fff, inset 0 0 0 5px rgba(240,197,104,.65); }',
    '.uf-skipall .uf-oval { box-shadow: 0 0 0 2px rgba(255,255,255,.55); }',
    '.uf-oval { position: absolute; left: 50%; top: 50%; width: 74%; height: 62%; transform: translate(-50%,-50%) rotate(-28deg); background: #fff; border-radius: 50%; display: flex; align-items: center; justify-content: center; }',
    '.uf-oval > * { transform: rotate(28deg); }',
    '.uf-oval svg { width: 58%; height: auto; }',
    '.uf-roulette .uf-oval svg { width: 76%; }',
    '.uf-num { font-weight: 900; font-size: calc(var(--cw) * .44); line-height: 1; letter-spacing: -1px; text-shadow: 1px 1px 0 rgba(0,0,0,.18); }',
    '.uf-plus { font-size: calc(var(--cw) * .32); }',
    '.uf-plus-wide { font-size: calc(var(--cw) * .25); letter-spacing: -1.5px; }',
    '.uf-over { position: absolute; color: #fff; -webkit-text-stroke: 1px #1c1b19; }',
    '.uf-p6 .uf-over { color: #ffe066; -webkit-text-stroke: 1.2px #1c1b19; }',
    '.uf-p10 .uf-over { color: #ffdf6b; -webkit-text-stroke: 1.3px #5c0f08; }',
    '.uf-corner { position: absolute; top: 5%; left: 9%; font-weight: 900; font-size: calc(var(--cw) * .19); line-height: 1; color: #fff; text-shadow: 0 1px 1px rgba(0,0,0,.35); }',
    '.uf-br { top: auto; left: auto; bottom: 5%; right: 9%; transform: rotate(180deg); }',
    '.uf-back .uf-oval { background: #d63a2f; }',
    '.uf-back .uf-oval svg { width: 70%; }',
    '#unoWrap .ct-hand.uno-hand-scroll { overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch; scroll-snap-type: x proximity; padding: 14px 6px 8px; max-width: 100%; min-width: 0; box-sizing: border-box; scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.45) transparent; }',
    '#unoWrap .ct-hand.uno-hand-scroll .ct-row { justify-content: center; width: max-content; min-width: 100%; padding-right: 12px; box-sizing: border-box; }',
    '#unoWrap .ct-hand.uno-hand-scroll .uno-card { flex: 0 0 auto; --cw: 54px; width: 54px; min-width: 44px; height: 78px; scroll-snap-align: start; }',
    '#unoWrap .ct-hand.uno-hand-scroll .uno-card + .uno-card { margin-left: -10px; }',
    '#unoWrap .ct-hand.uno-hand-scroll .uno-card:last-child { margin-right: 4px; }',
    '.ct .ct-actions .btn.uno-btn-big { min-width: 112px; font-size: 16px; font-weight: 900; }',
    '.ct .ct-actions .btn.uno-btn-done { background: linear-gradient(180deg, #3fb975, #288a52); color: #fff; box-shadow: 0 3px 0 #1c633a, 0 6px 14px rgba(0,0,0,.28); }',
    '.uno-color-picker-btns { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; padding: 2px 0; }',
    '.uno-color-picker-btn { min-width: 50px; min-height: 50px; width: 52px; height: 52px; border-radius: 50%; border: 3px solid #fff; box-shadow: 0 2px 8px rgba(0,0,0,.25); cursor: pointer; font-size: 12px; font-weight: 700; color: #fff; text-shadow: 0 1px 2px rgba(0,0,0,.35); transition: transform .15s; }',
    '.uno-color-picker-btn:active { transform: scale(.9); }',
    '.uno-swap-btn { padding: 8px 14px; border-radius: 999px; border: 2px solid var(--ge-border, var(--border)); background: var(--ge-surface, var(--surface)); color: var(--ge-text, var(--text)); font-size: 13px; font-weight: 700; cursor: pointer; min-height: 40px; box-shadow: 0 2px 6px rgba(0,0,0,.1); transition: transform .15s; }',
    '.uno-swap-btn:active { transform: scale(.94); }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .uno-center-wrap { gap: 4px; }',
    '  .uno-play-area { gap: 14px; }',
    '  .uno-discard-card, .uno-draw-pile { --cw: 52px; width: 52px; height: 74px; border-radius: 8px; }',
    '  .uno-color-ring { padding: 3px; border-radius: 12px; }',
    '  .uno-pile-count { bottom: -16px; font-size: 10.5px; }',
    '  .uno-meta-pill { margin-top: 16px; padding: 2px 10px; font-size: 11px; }',
    '  #unoWrap .ct-hand.uno-hand-scroll { padding: 10px 4px 4px; }',
    '  #unoWrap .ct-hand.uno-hand-scroll .uno-card { --cw: 46px; width: 46px; min-width: 40px; height: 66px; }',
    '  #unoWrap .ct-hand.uno-hand-scroll .uno-card + .uno-card { margin-left: -6px; }',
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    '  .uno-color-ring, .uno-color-picker-btn, .uno-swap-btn { transition: none; }',
    '}'
  ].join('\n');

  var table = null;
  var _state = null;
  var _selfIdx = -1;
  var lastDiscardKey = null;
  var lastTurn = -1; // whose turn it was on the previous render: they played the new top card
  var lastCenterSig = null;
  var lastHandLen = 0;
  var drawTracker = window.Motion ? window.Motion.handTracker() : null;
  var lastSwapKey = null;
  var lastChallengeState = null;
  var lastRouletteSeq = null;
  var lastDiscardAllSeq = null;
  var lastEliminatedSeq = null;
  var firstRenderDone = false;
  var unoPreCalled = false;
  var unoForgotSheet = null;

  function colorName(color) {
    if (color === 'red' || color === 'blue' || color === 'green' || color === 'yellow') return t('uno_' + color);
    return color || '';
  }

  function playerName(idx) {
    if (window.getPlayerName) return window.getPlayerName(idx);
    if (window._players && window._players[idx] && window._players[idx].name) return window._players[idx].name;
    if (window.gamePlayers && window.gamePlayers[idx] && window.gamePlayers[idx].name) return window.gamePlayers[idx].name;
    return tf('uno_player', idx + 1);
  }

  function isEliminated(state, idx) {
    return !!(state && state.eliminated && state.eliminated[idx]);
  }

  function canPlayCard(card, topCard, currentColor, drawStack, stackOn, mercyOn, drawStackMin) {
    if (!card) return false;
    if (drawStack > 0) {
      if (mercyOn) {
        var dv = drawValue(card);
        return dv > 0 && dv >= (drawStackMin || 0);
      }
      return stackOn !== false && (card.value === '+2' || card.value === '+4');
    }
    if (card.color === 'wild') return true;
    if (!topCard) return true;
    if (card.value === topCard.value) return true;
    if (card.color === currentColor) return true;
    return false;
  }

  function showToast(msg) {
    if (window.showToast) { window.showToast(msg); return; }
    var el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.id = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(function() { el.classList.remove('show'); }, 1800);
  }

  function renderSeats(state, hands, currentPlayer, selfIndex, unoCalled, winner) {
    var mercy = isMercyOn(state);
    var order = window.CardTable.order(hands.length, selfIndex);
    window.CardTable.me(table, selfIndex, isEliminated(state, selfIndex));
    window.CardTable.seats(table, order.map(function(i) {
      var out = isEliminated(state, i);
      var count = out ? 0 : ((hands[i] && hands[i].length) || 0);
      var called = !out && unoCalled && unoCalled[i] && count === 1;
      var notCalled = !out && count === 1 && !called;
      var danger = !out && mercy && count >= 20;
      var tag = '';
      var tagKind = '';
      if (out) {
        tag = t('uno_eliminated');
      } else if (called) {
        tag = 'UNO';
        tagKind = 'gold';
      } else if (notCalled) {
        tag = t('uno_uno_warning');
        tagKind = 'red';
      } else if (danger) {
        tag = count + '/25';
        tagKind = 'red';
      }
      return {
        index: i,
        count: count,
        low: 1,
        out: out,
        active: !out && i === currentPlayer && (winner === null || winner === undefined),
        tag: tag,
        tagKind: tagKind
      };
    }));
  }

  function renderCenter(discard, deck, currentColor, drawStack, drawStackMin, direction, mercyOn, playedBy) {
    var esc = window.CardTable.esc;
    var top = (discard && discard[0]) || null;
    var deckCount = (deck && deck.length) || 0;
    var curHex = COLOR_HEX[currentColor] || '#999';
    var sig = [top ? top.id : '', currentColor || '', deckCount, drawStack, drawStackMin || 0, direction, mercyOn ? 1 : 0].join('|');
    if (sig === lastCenterSig) return;
    lastCenterSig = sig;

    var discardHtml = top ? cardFace(top) : '';
    var dirArrow = direction === -1 ? '↺' : '↻';
    var dirLabel = t(direction === -1 ? 'uno_dir_ccw' : 'uno_dir_cw');
    var colorLabel = (currentColor && COLOR_HEX[currentColor])
      ? tf('uno_current', colorName(currentColor))
      : t('uno_not_started');
    var stackLabel = '+' + drawStack + (mercyOn && drawStackMin > 0 ? ' (≥+' + drawStackMin + ')' : '');

    var html = '<div class="uno-center-wrap" style="--uno-cur:' + curHex + '">' +
      '<div class="uno-play-area">' +
        '<div class="uno-color-ring">' +
          '<div class="uno-discard-card" id="unoDiscardCard">' + discardHtml + '</div>' +
        '</div>' +
        '<div class="uno-draw-pile" id="unoDrawPile">' +
          cardBack() +
          '<div class="uno-pile-count">' + deckCount + ' ' + esc(t('uno_remaining')) + '</div>' +
          (drawStack > 0 ? '<div class="uno-draw-stack">' + esc(stackLabel) + '</div>' : '') +
        '</div>' +
      '</div>' +
      '<div class="uno-meta-pill">' +
        '<span class="uno-color-dot"></span>' +
        '<span>' + esc(colorLabel) + '</span>' +
        '<span style="opacity:.45;">·</span>' +
        '<span class="uno-dir-arrow">' + dirArrow + '</span>' +
        '<span>' + esc(dirLabel) + '</span>' +
        (mercyOn ? '<span class="uno-mercy-badge">' + esc(t('uno_opt_mercy')) + '</span>' : '') +
      '</div>' +
    '</div>';

    window.CardTable.setHtml(table.center, html);
    var flyEl = table.center.querySelector('#unoDiscardCard');
    if (playedBy >= 0) window.CardTable.flyIn(table, flyEl, top.id, playedBy, { cards: [top] });
    else if (top) window.CardTable.keepFlying(table, flyEl, top.id);
  }

  function renderStatus(state, playerIndex, isMyTurn, drawStack, stackOn, mercyOn, winner) {
    var esc = window.CardTable.esc;
    var html = '';
    var mine = false;

    if (winner !== null && winner !== undefined) {
      mine = playerIndex >= 0 && winner === playerIndex;
      html = mine ? '<span class="ok">' + esc(t('uno_you_win')) + '</span>' : esc(tf('uno_player_wins', playerName(winner)));
    } else if (state.pendingChallenge) {
      var ch = state.pendingChallenge;
      mine = playerIndex >= 0 && ch.target === playerIndex;
      html = mine ? esc(t('uno_challenge_title')) : esc(tf('uno_challenge_wait_title', playerName(ch.by)));
    } else if (state.pendingRoulette) {
      var rt = state.pendingRoulette;
      mine = playerIndex >= 0 && rt.target === playerIndex;
      html = mine ? esc(t('uno_roulette_title')) : esc(tf('uno_roulette_wait_title', playerName(rt.target)));
    } else if (playerIndex >= 0 && isEliminated(state, playerIndex)) {
      mine = false;
      html = '<span class="bad">' + esc(t('uno_you_eliminated')) + '</span>';
    } else if (isMyTurn && drawStack > 0) {
      mine = true;
      if (mercyOn) {
        html = esc(tf('uno_mercy_stack_hint', drawStack, state.drawStackMin || 2));
      } else {
        html = esc(tf(stackOn ? 'uno_stack_hint' : 'uno_must_draw_hint', drawStack));
      }
    } else {
      mine = isMyTurn;
      html = window.CardTable.turnText(state, playerIndex);
    }
    window.CardTable.status(table, html, mine);
  }

  function renderHand(state, hands, selfIndex, discard, currentColor, isMyTurn, drawStack, stackOn, mercyOn) {
    var out = selfIndex >= 0 && isEliminated(state, selfIndex);
    if (!(selfIndex >= 0) || out) {
      table.handEl.classList.remove('uno-hand-scroll');
      var oldTip = table.handEl.parentNode && table.handEl.parentNode.querySelector('.uno-scroll-tip');
      if (oldTip) oldTip.remove();
      window.CardTable.hand(table, []);
      return;
    }
    var hand = hands[selfIndex] || [];
    var top = (discard && discard[0]) || null;
    var useScroll = hand.length > 10;
    table.handEl.classList.toggle('uno-hand-scroll', useScroll);

    var dock = table.handEl.parentNode;
    if (dock) {
      var tipEl = dock.querySelector('.uno-scroll-tip');
      if (useScroll) {
        if (!tipEl) {
          tipEl = document.createElement('div');
          tipEl.className = 'uno-scroll-tip';
          dock.insertBefore(tipEl, table.handEl);
        }
        var nextTip = tf('uno_hand_count_scroll', hand.length);
        if (tipEl.textContent !== nextTip) tipEl.textContent = nextTip;
      } else if (tipEl) {
        tipEl.remove();
      }
    }

    window.CardTable.hand(table, hand, {
      rows: useScroll ? 1 : undefined,
      render: function(c, i) {
        var escId = window.CardTable.esc(c.id);
        var playable = isMyTurn && canPlayCard(c, top, currentColor, drawStack, stackOn, mercyOn, state.drawStackMin);
        var stateCls = isMyTurn ? (playable ? ' playable pc-selectable' : ' not-playable') : '';
        return '<div class="pc-card uno-card' + stateCls + '" data-id="' + escId + '" data-card-id="' + escId + '" data-mo-key="uno:' + escId + '" style="--i:' + i + '">' +
          cardFace(c) + '</div>';
      },
      bind: function(handEl) {
        handEl.querySelectorAll('.uno-card').forEach(function(el) {
          if (el._unoBound) return;
          el._unoBound = true;
          el.addEventListener('click', function() {
            window._unoPlayCard(el.getAttribute('data-card-id'));
          });
        });
        var tip = handEl.parentNode && handEl.parentNode.querySelector('.uno-scroll-tip');
        if (tip) tip.style.visibility = handEl.scrollWidth > handEl.clientWidth + 1 ? '' : 'hidden';
      }
    });
  }

  function renderButtons(state, playerIndex, hand, drawStack, isMyTurn, unoCalled, winner) {
    if (!(playerIndex >= 0) || (winner !== null && winner !== undefined) || isEliminated(state, playerIndex)) {
      window.CardTable.setHtml(table.actions, '');
      return;
    }
    var esc = window.CardTable.esc;
    var mercyOn = isMercyOn(state);
    var drawLabel;
    if (isMyTurn && drawStack > 0) drawLabel = tf('uno_draw_stack', drawStack);
    else if (isMyTurn && mercyOn) drawLabel = t('uno_draw_until');
    else drawLabel = t('uno_draw');
    var html = '<button class="btn ' + (isMyTurn ? 'ct-primary' : '') + '" id="drawBtn"' +
      (isMyTurn ? '' : ' disabled') + '>' + esc(drawLabel) + '</button>';

    if (isMyTurn && hand && (hand.length === 1 || hand.length === 2)) {
      var calledNow = hand.length === 1 ? !!unoCalled : unoPreCalled;
      if (calledNow) {
        html += '<button class="btn uno-btn-big uno-btn-done" id="unoBtn">UNO ' + gIcon('check') + '</button>';
      } else {
        html += '<button class="btn ct-danger uno-btn-big uno-btn-warn" id="unoBtn">UNO!</button>';
      }
    }
    window.CardTable.setHtml(table.actions, html);
    var dBtn = table.actions.querySelector('#drawBtn');
    if (dBtn && !dBtn._unoBound) {
      dBtn._unoBound = true;
      dBtn.addEventListener('click', function() { window._unoDraw(); });
    }
    var uBtn = table.actions.querySelector('#unoBtn');
    if (uBtn && !uBtn._unoBound) {
      uBtn._unoBound = true;
      uBtn.addEventListener('click', function() { window._unoCallUno(); });
    }
  }

  function announceDrawn(hand, selfIndex) {
    if (!drawTracker || !(selfIndex >= 0)) return;
    var fresh = drawTracker.diff(hand.map(function(c) { return c.id; }));
    if (fresh.length) {
      var w = fresh.length > 4 ? 44 : 64;
      var faces = '';
      hand.forEach(function(c) {
        if (fresh.indexOf(c.id) < 0) return;
        faces += '<div class="uno-card" style="--cw:' + w + 'px;width:' + w + 'px;height:' + Math.round(w * 1.5) + 'px;position:relative;cursor:default">' + cardFace(c) + '</div>';
      });
      window.Motion.showDrawn(fresh.length > 1 ? tf('drew_cards_n', fresh.length) : t('drew_cards'), faces,
        fresh.map(function(id) { return 'uno:' + id; }));
    }
    window.Motion.refreshGlow(table.handEl);
  }

  function openSwapPicker(cardId, state, hands, selfIndex) {
    var overlay = document.getElementById('unoSwapPicker');
    var btns = document.getElementById('unoSwapBtns');
    if (!overlay || !btns) return;
    window._pendingSwapCard = cardId;
    btns.innerHTML = '';
    for (var i = 0; i < hands.length; i++) {
      if (i === selfIndex || isEliminated(state, i)) continue;
      (function(targetIdx, count) {
        var btn = document.createElement('button');
        btn.className = 'uno-swap-btn';
        btn.textContent = tf('uno_swap_target_fmt', playerName(targetIdx), count);
        btn.addEventListener('click', function() {
          if (window.Motion && window.Motion.hideModal) window.Motion.hideModal(overlay, function() { overlay.style.display = 'none'; });
          else overlay.style.display = 'none';
          if (window._pendingSwapCard) {
            window.makeGameMove({ cardId: window._pendingSwapCard, swapWith: targetIdx });
            window._pendingSwapCard = null;
          }
        });
        btns.appendChild(btn);
      })(i, (hands[i] && hands[i].length) || 0);
    }
    overlay.style.display = 'flex';
  }

  function renderLastSwap(lastSwap, discardLen) {
    if (!lastSwap) {
      lastSwapKey = null;
      return;
    }
    var key = lastSwap.type + ':' + lastSwap.by + ':' + (lastSwap.with !== undefined ? lastSwap.with : '') + ':' + discardLen;
    if (key === lastSwapKey) return;
    lastSwapKey = key;
    if (!firstRenderDone) return;
    if (lastSwap.type === 'seven') {
      showToast(tf('uno_swap_toast_seven', playerName(lastSwap.by), playerName(lastSwap.with)));
    } else if (lastSwap.type === 'zero') {
      showToast(tf('uno_swap_toast_zero', playerName(lastSwap.by)));
    }
  }

  function renderMercyEvents(state) {
    var r = state.lastRoulette;
    if (r && r.seq !== lastRouletteSeq) {
      var hadPrevR = lastRouletteSeq !== null;
      lastRouletteSeq = r.seq;
      if (firstRenderDone || hadPrevR) {
        showToast(tf('uno_roulette_toast', playerName(r.target), colorName(r.color), r.drawn));
      }
    }
    var d = state.lastDiscardAll;
    if (d && d.seq !== lastDiscardAllSeq) {
      var hadPrevD = lastDiscardAllSeq !== null;
      lastDiscardAllSeq = d.seq;
      if (firstRenderDone || hadPrevD) {
        showToast(tf('uno_discardall_toast', playerName(d.by), d.count, colorName(d.color)));
      }
    }
    var e = state.lastEliminated;
    if (e && e.seq !== lastEliminatedSeq) {
      var hadPrevE = lastEliminatedSeq !== null;
      lastEliminatedSeq = e.seq;
      if (firstRenderDone || hadPrevE) {
        showToast(tf('uno_eliminated_toast', playerName(e.seat)));
      }
    }
  }

  function renderRoulette(state, playerIndex) {
    var overlay = document.getElementById('unoRoulettePicker');
    if (!overlay) return;
    var rt = state.pendingRoulette;
    if (!rt || playerIndex < 0 || rt.target !== playerIndex || (state.winner !== null && state.winner !== undefined)) {
      overlay.style.display = 'none';
      return;
    }
    var hintEl = overlay.querySelector('#unoRouletteHint');
    if (hintEl) hintEl.textContent = tf('uno_roulette_hint', playerName(rt.by));
    overlay.style.display = 'flex';
  }

  function promptCallUnoBeforeLastCard() {
    if (!(window.GNUI && window.GNUI.sheet)) {
      showToast(t('uno_forgot_title'));
      return;
    }
    if (unoForgotSheet && unoForgotSheet.isOpen()) return;
    if (!unoForgotSheet) {
      unoForgotSheet = window.GNUI.sheet({ id: 'unoForgotSheet', desktopDialog: true, title: '' });
    }
    var box = document.createElement('div');
    box.className = 'ready-missing';
    box.innerHTML = '<p class="ready-missing-names"></p><div class="ready-missing-actions">' +
      '<button type="button" class="btn btn-outline btn-sm" data-act="cancel"></button>' +
      '<button type="button" class="btn btn-accent btn-sm" data-act="call"></button></div>';
    box.querySelector('.ready-missing-names').textContent = t('uno_forgot_body');
    var cancelBtn = box.querySelector('[data-act="cancel"]');
    var callBtn = box.querySelector('[data-act="call"]');
    cancelBtn.textContent = t('cancel');
    callBtn.textContent = t('uno_call_now');
    cancelBtn.addEventListener('click', function() { unoForgotSheet.close(); });
    callBtn.addEventListener('click', function() {
      unoForgotSheet.close();
      window.makeGameMove({ uno: true });
    });
    var titleEl = unoForgotSheet.el.querySelector('.ui-sheet-title');
    if (titleEl) titleEl.textContent = t('uno_forgot_title');
    unoForgotSheet.setContent(box);
    unoForgotSheet.open();
  }

  function renderChallenge(state, playerIndex) {
    var overlay = document.getElementById('unoChallenge');
    if (!overlay) return;
    var ch = state.pendingChallenge;

    if (!ch && lastChallengeState) {
      var prev = lastChallengeState;
      lastChallengeState = null;
      var result = state.lastChallenge;
      overlay.style.display = 'none';
      if (!result || !result.challenged) return;
      var byName = playerName(prev.by);
      if (result.hadMatch) showToast(tf('uno_challenge_result_cheat', byName));
      else showToast(tf('uno_challenge_result_clean', byName));
      return;
    }

    if (!ch) { overlay.style.display = 'none'; return; }
    lastChallengeState = ch;

    var isTarget = playerIndex >= 0 && ch.target === playerIndex;
    var byName2 = playerName(ch.by);
    var titleEl = overlay.querySelector('.overlay-card > div:first-child');
    var hintEl = overlay.querySelector('.overlay-card > div:nth-child(2)');
    var btns = overlay.querySelector('#unoChallengeAccept').parentNode;

    if (isTarget) {
      if (titleEl) titleEl.textContent = t('uno_challenge_title');
      if (hintEl) hintEl.textContent = tf('uno_challenge_hint', byName2);
      btns.style.display = '';
    } else {
      if (titleEl) titleEl.textContent = tf('uno_challenge_wait_title', byName2);
      if (hintEl) hintEl.textContent = t('uno_challenge_wait_hint');
      btns.style.display = 'none';
    }
    overlay.style.display = 'flex';
  }

  window._unoPlayCard = function(cardId) {
    if (!_state || !(_selfIdx >= 0) || isEliminated(_state, _selfIdx)) return;
    var hands = _state.hands || [];
    var hand = hands[_selfIdx] || [];
    var discard = _state.discard || [];
    var top = discard[0] || null;
    var drawStack = _state.drawStack || 0;
    var mercyOn = isMercyOn(_state);
    var stackOn = mercyOn || !(_state._options && (_state._options.unoStack === false || _state._options.unoStack === 'false'));
    var sevenZeroOn = mercyOn || !!(_state._options && (_state._options.unoSevenZero === true || _state._options.unoSevenZero === 'true'));
    var isMyTurn = (_state.currentPlayer === _selfIdx) && !_state.pendingChallenge && !_state.pendingRoulette && (_state.winner === null || _state.winner === undefined);
    var myUnoCalled = (_state.unoCalled || [])[_selfIdx];

    if (!isMyTurn) { showToast(t('uno_opponent_turn')); return; }
    var cardData = null;
    for (var i = 0; i < hand.length; i++) {
      if (hand[i].id === cardId) { cardData = hand[i]; break; }
    }
    if (!cardData) return;
    if (!canPlayCard(cardData, top, _state.currentColor, drawStack, stackOn, mercyOn, _state.drawStackMin)) {
      if (drawStack > 0) {
        if (mercyOn) showToast(tf('uno_mercy_stack_hint', drawStack, _state.drawStackMin || 2));
        else showToast(tf(stackOn ? 'uno_stack_hint' : 'uno_must_draw_hint', drawStack));
      } else {
        showToast(t('uno_cannot_play'));
      }
      return;
    }
    if (hand.length === 1 && !myUnoCalled) {
      promptCallUnoBeforeLastCard();
      return;
    }
    if (cardData.color === 'wild' && cardData.value !== 'roulette') {
      window._pendingWildCard = cardData.id;
      var cp = document.getElementById('unoColorPicker');
      if (cp) cp.style.display = 'flex';
    } else if (sevenZeroOn && cardData.value === '7' && hand.length > 1) {
      openSwapPicker(cardData.id, _state, hands, _selfIdx);
    } else {
      window.makeGameMove({ cardId: cardData.id });
    }
  };

  window._unoDraw = function() {
    window.makeGameMove({});
  };

  window._unoCallUno = function() {
    if (lastHandLen === 2) {
      unoPreCalled = true;
      var btn = document.getElementById('unoBtn');
      if (btn) {
        btn.className = 'btn uno-btn-big uno-btn-done';
        btn.innerHTML = 'UNO ' + gIcon('check');
      }
    }
    window.makeGameMove({ uno: true });
  };

  window.gameRenderers.set('uno', {
    init: function(container) {
      window.injectStylesOnce('unoRendererStyles', STYLES);
      if (drawTracker) drawTracker.reset();
      _state = null;
      _selfIdx = -1;
      lastDiscardKey = null;
      lastTurn = -1;
      lastCenterSig = null;
      lastHandLen = 0;
      lastSwapKey = null;
      lastChallengeState = null;
      lastRouletteSeq = null;
      lastDiscardAllSeq = null;
      lastEliminatedSeq = null;
      firstRenderDone = false;
      unoPreCalled = false;
      if (unoForgotSheet && unoForgotSheet.isOpen()) unoForgotSheet.close();
      window._pendingWildCard = null;
      window._pendingSwapCard = null;

      table = window.CardTable.mount(container, { theme: 'green', id: 'unoWrap', keepActions: true });

      var esc = window.CardTable.esc;
      var overlaysHtml = '' +
        '<div class="overlay" id="unoColorPicker" style="display:none">' +
          '<div class="overlay-card">' +
            '<div style="font-size:18px;font-weight:700;margin-bottom:10px">' + esc(t('uno_choose_color')) + '</div>' +
            '<div class="uno-color-picker-btns" id="unoColorBtns"></div>' +
            '<button type="button" class="btn btn-outline btn-sm" id="unoColorCancel" style="margin-top:14px;">' + esc(t('cancel')) + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="overlay" id="unoRoulettePicker" style="display:none">' +
          '<div class="overlay-card">' +
            '<div style="font-size:18px;font-weight:700;margin-bottom:6px">' + esc(t('uno_roulette_title')) + '</div>' +
            '<div id="unoRouletteHint" style="font-size:13px;color:var(--ge-muted, var(--text-muted));margin-bottom:12px">' + esc(t('uno_roulette_hint_short')) + '</div>' +
            '<div class="uno-color-picker-btns" id="unoRouletteBtns"></div>' +
          '</div>' +
        '</div>' +
        '<div class="overlay" id="unoSwapPicker" style="display:none">' +
          '<div class="overlay-card">' +
            '<div style="font-size:18px;font-weight:700;margin-bottom:10px">' + esc(t('uno_choose_swap')) + '</div>' +
            '<div class="uno-color-picker-btns" id="unoSwapBtns"></div>' +
          '</div>' +
        '</div>' +
        '<div class="overlay" id="unoChallenge" style="display:none">' +
          '<div class="overlay-card">' +
            '<div style="font-size:18px;font-weight:700;margin-bottom:6px">' + esc(t('uno_challenge_title')) + '</div>' +
            '<div style="font-size:13px;color:var(--text-muted);margin-bottom:14px">' + esc(t('uno_challenge_hint')) + '</div>' +
            '<div style="display:flex;gap:10px;justify-content:center">' +
              '<button class="btn btn-sm" id="unoChallengeAccept">' + esc(t('uno_challenge_accept')) + '</button>' +
              '<button class="btn btn-sm uno-btn-warn" id="unoChallengeCall">' + esc(t('uno_challenge_call')) + '</button>' +
            '</div>' +
          '</div>' +
        '</div>';

      var tmp = document.createElement('div');
      tmp.innerHTML = overlaysHtml;
      while (tmp.children.length) container.appendChild(tmp.children[0]);
      container.querySelector('#unoColorPicker').style.display = 'none';
      container.querySelector('#unoRoulettePicker').style.display = 'none';
      container.querySelector('#unoSwapPicker').style.display = 'none';
      container.querySelector('#unoChallenge').style.display = 'none';

      var cbox = container.querySelector('#unoColorBtns');
      for (var ci = 0; ci < COLOR_ORDER.length; ci++) {
        (function(col) {
          var btn = document.createElement('button');
          btn.className = 'uno-color-picker-btn';
          btn.style.background = COLOR_HEX[col];
          btn.textContent = colorName(col);
          btn.addEventListener('click', function() {
            var cp = document.getElementById('unoColorPicker');
            if (window.Motion && window.Motion.hideModal) window.Motion.hideModal(cp, function() { cp.style.display = 'none'; });
            else cp.style.display = 'none';
            if (window._pendingWildCard) {
              window.makeGameMove({ cardId: window._pendingWildCard, chosenColor: col });
              window._pendingWildCard = null;
            }
          });
          cbox.appendChild(btn);
        })(COLOR_ORDER[ci]);
      }

      var rbox = container.querySelector('#unoRouletteBtns');
      for (var ri = 0; ri < COLOR_ORDER.length; ri++) {
        (function(col) {
          var btn = document.createElement('button');
          btn.className = 'uno-color-picker-btn';
          btn.style.background = COLOR_HEX[col];
          btn.textContent = colorName(col);
          btn.addEventListener('click', function() {
            var rp = document.getElementById('unoRoulettePicker');
            if (window.Motion && window.Motion.hideModal) window.Motion.hideModal(rp, function() { rp.style.display = 'none'; });
            else rp.style.display = 'none';
            window.makeGameMove({ rouletteColor: col });
          });
          rbox.appendChild(btn);
        })(COLOR_ORDER[ri]);
      }

      var colorOverlay = container.querySelector('#unoColorPicker');
      function closeColorPicker() {
        var cp = document.getElementById('unoColorPicker');
        window._pendingWildCard = null;
        if (!cp || cp.style.display === 'none') return;
        if (window.Motion && window.Motion.hideModal) window.Motion.hideModal(cp, function() { cp.style.display = 'none'; });
        else cp.style.display = 'none';
      }
      if (colorOverlay) {
        colorOverlay.addEventListener('click', function(e) {
          if (e.target === colorOverlay) closeColorPicker();
        });
      }
      var colorCancelBtn = container.querySelector('#unoColorCancel');
      if (colorCancelBtn) colorCancelBtn.addEventListener('click', closeColorPicker);

      var swapOverlay = container.querySelector('#unoSwapPicker');
      if (swapOverlay) {
        swapOverlay.addEventListener('click', function(e) {
          if (e.target === swapOverlay) {
            if (window.Motion && window.Motion.hideModal) window.Motion.hideModal(swapOverlay, function() { swapOverlay.style.display = 'none'; });
            else swapOverlay.style.display = 'none';
            window._pendingSwapCard = null;
          }
        });
      }

      container.querySelector('#unoChallengeAccept').addEventListener('click', function() {
        document.getElementById('unoChallenge').style.display = 'none';
        window.makeGameMove({ challengeResponse: 'accept' });
      });
      container.querySelector('#unoChallengeCall').addEventListener('click', function() {
        document.getElementById('unoChallenge').style.display = 'none';
        window.makeGameMove({ challengeResponse: 'challenge' });
      });
    },

    render: function(state, container, playerIndex, winner) {
      if (!state) return;
      if (!table) this.init(container);
      var selfIdx = (typeof playerIndex === 'number' && playerIndex >= 0) ? playerIndex : -1;
      _state = state;
      _selfIdx = selfIdx;

      var hands = state.hands || [];
      var discard = state.discard || [];
      var deck = state.deck || [];
      var currentColor = state.currentColor;
      var currentPlayer = state.currentPlayer;
      var drawStack = state.drawStack || 0;
      var unoCalled = state.unoCalled || [];
      var mercyOn = isMercyOn(state);
      var stackOn = mercyOn || !(state._options && (state._options.unoStack === false || state._options.unoStack === 'false'));
      var isMyTurn = selfIdx >= 0 && !isEliminated(state, selfIdx) && !state.pendingChallenge && !state.pendingRoulette && (currentPlayer === selfIdx) && (winner === null || winner === undefined);
      var topCard = discard[0] || null;
      var discardKey = topCard ? topCard.id + ':' + currentColor : null;
      var discardChanged = !!discardKey && lastDiscardKey !== null && discardKey !== lastDiscardKey;
      var myHand = selfIdx >= 0 ? (hands[selfIdx] || []) : [];
      var currentLen = myHand.length;

      if (!isMyTurn || currentLen !== 2) unoPreCalled = false;
      if (!isMyTurn || (winner !== null && winner !== undefined)) {
        window._pendingWildCard = null;
        window._pendingSwapCard = null;
        var cpEl = document.getElementById('unoColorPicker');
        if (cpEl) cpEl.style.display = 'none';
        var spEl = document.getElementById('unoSwapPicker');
        if (spEl) spEl.style.display = 'none';
      }

      renderSeats(state, hands, currentPlayer, selfIdx, unoCalled, winner);
      renderCenter(discard, deck, currentColor, drawStack, state.drawStackMin || 0, state.direction, mercyOn, discardChanged ? lastTurn : -1);
      renderStatus(state, selfIdx, isMyTurn, drawStack, stackOn, mercyOn, winner);
      renderHand(state, hands, selfIdx, discard, currentColor, isMyTurn, drawStack, stackOn, mercyOn);
      renderButtons(state, selfIdx, myHand, drawStack, isMyTurn, unoCalled[selfIdx], winner);
      announceDrawn(myHand, selfIdx);
      renderChallenge(state, selfIdx);
      renderRoulette(state, selfIdx);
      renderLastSwap(state.lastSwap, discard.length);
      renderMercyEvents(state);

      firstRenderDone = true;
      lastDiscardKey = discardKey;
      lastTurn = currentPlayer;
      lastHandLen = currentLen;
    },

    result: function(state, r) {
      if (!Array.isArray(state.eliminated) || !state.eliminated.length) return {};
      var hands = Array.isArray(state.hands) ? state.hands : [];
      var elimOrder = Array.isArray(state.eliminatedOrder) ? state.eliminatedOrder : [];
      var seats = hands.map(function(_, i) { return i; });
      seats.sort(function(a, b) {
        if (a === r.winner) return -1;
        if (b === r.winner) return 1;
        var ea = !!state.eliminated[a];
        var eb = !!state.eliminated[b];
        if (ea !== eb) return ea ? 1 : -1;
        if (ea && eb) return elimOrder.indexOf(b) - elimOrder.indexOf(a);
        var la = (hands[a] && hands[a].length) || 0;
        var lb = (hands[b] && hands[b].length) || 0;
        return la - lb || a - b;
      });
      var h = '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th>' +
        r.esc(r.t('pdk_tbl_rank')) + '</th><th class="pdk-name">' +
        r.esc(r.t('pdk_tbl_player')) + '</th><th class="pdk-num">' +
        r.esc(r.t('uno_result_cards')) + '</th></tr></thead><tbody>';
      seats.forEach(function(i, pos) {
        var won = i === r.winner;
        var out = !!state.eliminated[i];
        var val = out ? r.esc(r.t('uno_eliminated')) : String((hands[i] && hands[i].length) || 0);
        h += '<tr' + (i === r.me ? ' class="me"' : '') + '><td>' + (won ? '🏆' : (pos + 1)) + '</td>' +
          r.nameCell(i, won) + '<td class="pdk-num">' + val + '</td></tr>';
      });
      h += '</tbody></table></div>';
      var subKey = state.endReason === 'elimination' ? 'uno_end_elimination' : 'uno_end_empty';
      return {
        outcome: r.outcome(),
        sub: r.t(subKey),
        html: h
      };
    }
  });
})();
