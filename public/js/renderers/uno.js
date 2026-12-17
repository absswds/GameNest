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
    reverse: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9.5h11l-3-3M19 14.5H8l3 3" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    wild: '<svg viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(-28 12 12)"><path d="M12 3a6 9 0 0 0-6 9h6z" fill="#d63a2f"/><path d="M12 3a6 9 0 0 1 6 9h-6z" fill="#1f6fd1"/><path d="M12 21a6 9 0 0 1-6-9h6z" fill="#f2b705"/><path d="M12 21a6 9 0 0 0 6-9h-6z" fill="#2c9a55"/></g></svg>'
  };

  function valueGlyph(value) {
    if (ICONS[value]) return ICONS[value];
    if (value === '+2' || value === '+4') return '<span class="uf-num uf-plus">' + value + '</span>';
    return '<span class="uf-num">' + value + '</span>';
  }

  function cornerLabel(value) {
    if (value === 'skip') return '⊘';
    if (value === 'reverse') return '⇄';
    if (value === 'wild') return '';
    return value;
  }

  function cardFace(card) {
    var bg = card.color === 'wild' ? '#1c1b19' : (CARD_COLOR[card.color] || '#888');
    var corner = cornerLabel(card.value);
    var center = card.value === '+4'
      ? ICONS.wild + '<span class="uf-num uf-plus uf-over">+4</span>'
      : valueGlyph(card.value);
    return '<div class="uf" style="--uc:' + bg + '">' +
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
    '.uno-draw-stack { position: absolute; top: -8px; right: -8px; background: #e74c3c; color: #fff; font-size: 12px; font-weight: 800; padding: 2px 8px; border-radius: 999px; box-shadow: 0 2px 6px rgba(0,0,0,.35); }',
    '.uno-meta-pill { display: inline-flex; align-items: center; gap: 8px; padding: 4px 14px; border-radius: 999px; background: rgba(0,0,0,.28); box-shadow: inset 0 0 0 1px rgba(255,255,255,.14); font-size: 12.5px; font-weight: 800; color: #fff; margin-top: 8px; }',
    '.uno-color-dot { width: 12px; height: 12px; border-radius: 50%; background: var(--uno-cur, #999); box-shadow: 0 0 0 2px rgba(255,255,255,.75), 0 0 8px var(--uno-cur, transparent); flex-shrink: 0; }',
    '.uno-dir-arrow { font-size: 15px; line-height: 1; color: #f6d27e; }',
    '.ct-row .uno-card { --cw: var(--w); background: transparent !important; border: 0; padding: 0; cursor: pointer; }',
    '.uno-card.not-playable { filter: brightness(.6) saturate(.7); cursor: default; }',
    '@media (hover: hover) { .uno-card.playable:hover { transform: translateY(-8px); box-shadow: 0 10px 20px rgba(0,0,0,.36); } }',
    '.uno-card.playable { box-shadow: 0 2px 8px rgba(0,0,0,.34), 0 0 0 2px rgba(255,255,255,.85); }',
    '.uf { position: absolute; inset: 0; border-radius: inherit; background: var(--uc); box-shadow: inset 0 0 0 3px #fff; overflow: hidden; color: var(--uc); }',
    '.uf-oval { position: absolute; left: 50%; top: 50%; width: 74%; height: 62%; transform: translate(-50%,-50%) rotate(-28deg); background: #fff; border-radius: 50%; display: flex; align-items: center; justify-content: center; }',
    '.uf-oval > * { transform: rotate(28deg); }',
    '.uf-oval svg { width: 58%; height: auto; }',
    '.uf-num { font-weight: 900; font-size: calc(var(--cw) * .44); line-height: 1; letter-spacing: -1px; text-shadow: 1px 1px 0 rgba(0,0,0,.18); }',
    '.uf-plus { font-size: calc(var(--cw) * .32); }',
    '.uf-over { position: absolute; color: #fff; -webkit-text-stroke: 1px #1c1b19; }',
    '.uf-corner { position: absolute; top: 5%; left: 9%; font-weight: 900; font-size: calc(var(--cw) * .2); line-height: 1; color: #fff; text-shadow: 0 1px 1px rgba(0,0,0,.35); }',
    '.uf-br { top: auto; left: auto; bottom: 5%; right: 9%; transform: rotate(180deg); }',
    '.uf-back .uf-oval { background: #d63a2f; }',
    '.uf-back .uf-oval svg { width: 70%; }',
    '.ct .ct-actions .btn.uno-btn-big { min-width: 112px; font-size: 16px; font-weight: 900; }',
    '.ct .ct-actions .btn.uno-btn-done { background: linear-gradient(180deg, #3fb975, #288a52); color: #fff; box-shadow: 0 3px 0 #1c633a, 0 6px 14px rgba(0,0,0,.28); }',
    '.uno-color-picker-btns { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; padding: 2px 0; }',
    '.uno-color-picker-btn { width: 48px; height: 48px; border-radius: 50%; border: 3px solid #fff; box-shadow: 0 2px 8px rgba(0,0,0,.2); cursor: pointer; font-size: 12px; font-weight: 700; color: #fff; text-shadow: 0 1px 2px rgba(0,0,0,.3); transition: transform .15s; }',
    '.uno-color-picker-btn:active { transform: scale(.9); }',
    '.uno-swap-btn { padding: 8px 14px; border-radius: 999px; border: 2px solid var(--border); background: var(--surface); color: var(--text); font-size: 13px; font-weight: 700; cursor: pointer; min-height: 40px; box-shadow: 0 2px 6px rgba(0,0,0,.1); transition: transform .15s; }',
    '.uno-swap-btn:active { transform: scale(.94); }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .uno-center-wrap { gap: 4px; }',
    '  .uno-play-area { gap: 14px; }',
    '  .uno-discard-card, .uno-draw-pile { --cw: 52px; width: 52px; height: 74px; border-radius: 8px; }',
    '  .uno-color-ring { padding: 3px; border-radius: 12px; }',
    '  .uno-pile-count { bottom: -16px; font-size: 10.5px; }',
    '  .uno-meta-pill { margin-top: 16px; padding: 2px 10px; font-size: 11px; }',
    '}'
  ].join('\n');

  var table = null;
  var _state = null;
  var _selfIdx = -1;
  var lastDiscardKey = null;
  var lastTurn = -1; // whose turn it was on the previous render: they played the new top card
  var lastCenterSig = null;
  var lastHandSignature = null;
  var lastHandLen = 0;
  var drawTracker = window.Motion ? window.Motion.handTracker() : null;
  var lastSwapKey = null;
  var lastChallengeState = null;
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

  function canPlayCard(card, topCard, currentColor, drawStack, stackOn) {
    if (!card) return false;
    if (drawStack > 0) return stackOn !== false && (card.value === '+2' || card.value === '+4');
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

  function renderSeats(hands, currentPlayer, selfIndex, unoCalled, winner) {
    var order = window.CardTable.order(hands.length, selfIndex);
    window.CardTable.me(table, selfIndex);
    window.CardTable.seats(table, order.map(function(i) {
      var count = (hands[i] && hands[i].length) || 0;
      var called = unoCalled && unoCalled[i] && count === 1;
      var notCalled = count === 1 && !called;
      return {
        index: i,
        count: count,
        low: 1,
        active: i === currentPlayer && (winner === null || winner === undefined),
        tag: called ? 'UNO' : (notCalled ? t('uno_uno_warning') : ''),
        tagKind: called ? 'gold' : (notCalled ? 'red' : '')
      };
    }));
  }

  function renderCenter(discard, deck, currentColor, drawStack, direction, playedBy) {
    var esc = window.CardTable.esc;
    var top = (discard && discard[0]) || null;
    var deckCount = (deck && deck.length) || 0;
    var curHex = COLOR_HEX[currentColor] || '#999';
    var sig = [top ? top.id : '', currentColor || '', deckCount, drawStack, direction].join('|');
    if (sig === lastCenterSig) return;
    lastCenterSig = sig;

    var discardHtml = top ? cardFace(top) : '';
    var dirArrow = direction === -1 ? '↺' : '↻';
    var dirLabel = t(direction === -1 ? 'uno_dir_ccw' : 'uno_dir_cw');
    var colorLabel = (currentColor && COLOR_HEX[currentColor])
      ? tf('uno_current', colorName(currentColor))
      : t('uno_not_started');

    var html = '<div class="uno-center-wrap" style="--uno-cur:' + curHex + '">' +
      '<div class="uno-play-area">' +
        '<div class="uno-color-ring">' +
          '<div class="uno-discard-card" id="unoDiscardCard">' + discardHtml + '</div>' +
        '</div>' +
        '<div class="uno-draw-pile" id="unoDrawPile">' +
          cardBack() +
          '<div class="uno-pile-count">' + deckCount + ' ' + esc(t('uno_remaining')) + '</div>' +
          (drawStack > 0 ? '<div class="uno-draw-stack">+' + drawStack + '</div>' : '') +
        '</div>' +
      '</div>' +
      '<div class="uno-meta-pill">' +
        '<span class="uno-color-dot"></span>' +
        '<span>' + esc(colorLabel) + '</span>' +
        '<span style="opacity:.45;">·</span>' +
        '<span class="uno-dir-arrow">' + dirArrow + '</span>' +
        '<span>' + esc(dirLabel) + '</span>' +
      '</div>' +
    '</div>';

    window.CardTable.setHtml(table.center, html);
    var flyEl = table.center.querySelector('#unoDiscardCard');
    if (playedBy >= 0) window.CardTable.flyIn(table, flyEl, top.id, playedBy, { cards: [top] });
    else if (top) window.CardTable.keepFlying(table, flyEl, top.id);
  }

  function renderStatus(state, playerIndex, isMyTurn, drawStack, stackOn, winner) {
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
    } else if (isMyTurn && drawStack > 0) {
      mine = true;
      html = esc(tf(stackOn ? 'uno_stack_hint' : 'uno_must_draw_hint', drawStack));
    } else {
      mine = isMyTurn;
      html = window.CardTable.turnText(state, playerIndex);
    }
    window.CardTable.status(table, html, mine);
  }

  function renderHand(hands, selfIndex, discard, currentColor, isMyTurn, drewCard, drawStack, stackOn) {
    if (!(selfIndex >= 0)) {
      window.CardTable.hand(table, []);
      return;
    }
    var hand = hands[selfIndex] || [];
    var top = (discard && discard[0]) || null;
    window.CardTable.hand(table, hand, {
      deal: drewCard,
      render: function(c, i) {
        var escId = window.CardTable.esc(c.id);
        var playable = isMyTurn && canPlayCard(c, top, currentColor, drawStack, stackOn);
        var stateCls = isMyTurn ? (playable ? ' playable pc-selectable' : ' not-playable') : '';
        return '<div class="pc-card uno-card' + stateCls + '" data-id="' + escId + '" data-card-id="' + escId + '" data-mo-key="uno:' + escId + '" style="--i:' + i + '">' +
          cardFace(c) + '</div>';
      }
    });
    table.handEl.querySelectorAll('.uno-card').forEach(function(el) {
      if (el._unoBound) return;
      el._unoBound = true;
      el.addEventListener('click', function() {
        window._unoPlayCard(el.getAttribute('data-card-id'));
      });
    });
  }

  function renderButtons(playerIndex, hand, drawStack, isMyTurn, unoCalled, winner) {
    if (!(playerIndex >= 0) || (winner !== null && winner !== undefined)) {
      window.CardTable.setHtml(table.actions, '');
      return;
    }
    var esc = window.CardTable.esc;
    var drawLabel = isMyTurn && drawStack > 0 ? tf('uno_draw_stack', drawStack) : t('uno_draw');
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

  function openSwapPicker(cardId, hands, selfIndex) {
    var overlay = document.getElementById('unoSwapPicker');
    var btns = document.getElementById('unoSwapBtns');
    if (!overlay || !btns) return;
    window._pendingSwapCard = cardId;
    btns.innerHTML = '';
    for (var i = 0; i < hands.length; i++) {
      if (i === selfIndex) continue;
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
    if (lastSwap.type === 'seven') {
      showToast(tf('uno_swap_toast_seven', playerName(lastSwap.by), playerName(lastSwap.with)));
    } else if (lastSwap.type === 'zero') {
      showToast(tf('uno_swap_toast_zero', playerName(lastSwap.by)));
    }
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
    if (!_state || !(_selfIdx >= 0)) return;
    var hands = _state.hands || [];
    var hand = hands[_selfIdx] || [];
    var discard = _state.discard || [];
    var top = discard[0] || null;
    var drawStack = _state.drawStack || 0;
    var stackOn = !(_state._options && (_state._options.unoStack === false || _state._options.unoStack === 'false'));
    var sevenZeroOn = !!(_state._options && (_state._options.unoSevenZero === true || _state._options.unoSevenZero === 'true'));
    var isMyTurn = (_state.currentPlayer === _selfIdx) && (_state.winner === null || _state.winner === undefined);
    var myUnoCalled = (_state.unoCalled || [])[_selfIdx];

    if (!isMyTurn) { showToast(t('uno_opponent_turn')); return; }
    var cardData = null;
    for (var i = 0; i < hand.length; i++) {
      if (hand[i].id === cardId) { cardData = hand[i]; break; }
    }
    if (!cardData) return;
    if (!canPlayCard(cardData, top, _state.currentColor, drawStack, stackOn)) {
      showToast(drawStack > 0 ? tf(stackOn ? 'uno_stack_hint' : 'uno_must_draw_hint', drawStack) : t('uno_cannot_play'));
      return;
    }
    if (hand.length === 1 && !myUnoCalled) {
      promptCallUnoBeforeLastCard();
      return;
    }
    if (cardData.color === 'wild') {
      window._pendingWildCard = cardData.id;
      var cp = document.getElementById('unoColorPicker');
      if (cp) cp.style.display = 'flex';
    } else if (sevenZeroOn && cardData.value === '7' && hand.length > 1) {
      openSwapPicker(cardData.id, hands, _selfIdx);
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
      lastHandSignature = null;
      lastHandLen = 0;
      lastSwapKey = null;
      lastChallengeState = null;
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
      var stackOn = !(state._options && (state._options.unoStack === false || state._options.unoStack === 'false'));
      var isMyTurn = selfIdx >= 0 && (currentPlayer === selfIdx) && (winner === null || winner === undefined);
      var topCard = discard[0] || null;
      var discardKey = topCard ? topCard.id + ':' + currentColor : null;
      var discardChanged = !!discardKey && lastDiscardKey !== null && discardKey !== lastDiscardKey;
      var myHand = selfIdx >= 0 ? (hands[selfIdx] || []) : [];
      var handSignature = myHand.map(function(card) { return card.id; }).join('|');
      var currentLen = myHand.length;
      var drewCard = selfIdx >= 0 && lastHandSignature !== null && handSignature !== lastHandSignature && currentLen > lastHandLen;

      if (!isMyTurn || currentLen !== 2) unoPreCalled = false;
      if (!isMyTurn || (winner !== null && winner !== undefined)) {
        window._pendingWildCard = null;
        window._pendingSwapCard = null;
        var cpEl = document.getElementById('unoColorPicker');
        if (cpEl) cpEl.style.display = 'none';
        var spEl = document.getElementById('unoSwapPicker');
        if (spEl) spEl.style.display = 'none';
      }

      renderSeats(hands, currentPlayer, selfIdx, unoCalled, winner);
      renderCenter(discard, deck, currentColor, drawStack, state.direction, discardChanged ? lastTurn : -1);
      renderStatus(state, selfIdx, isMyTurn, drawStack, stackOn, winner);
      renderHand(hands, selfIdx, discard, currentColor, isMyTurn, drewCard, drawStack, stackOn);
      renderButtons(selfIdx, myHand, drawStack, isMyTurn, unoCalled[selfIdx], winner);
      announceDrawn(myHand, selfIdx);
      renderChallenge(state, selfIdx);
      renderLastSwap(state.lastSwap, discard.length);

      lastDiscardKey = discardKey;
      lastTurn = currentPlayer;
      lastHandSignature = handSignature;
      lastHandLen = currentLen;
    }
  });
})();
