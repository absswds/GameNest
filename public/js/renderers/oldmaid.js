// public/js/renderers/oldmaid.js
// 抽鬼牌 (Old Maid) — Draw a specific card from opponent, discard pairs, don't hold the joker!
(function() {
  window.gameRenderers = window.gameRenderers || new Map();

  var SUIT_SYMBOLS = { s: '♠', h: '♥', c: '♣', d: '♦' };

  var STYLES = [
    '.om-opp-hand { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; max-width: 100%; padding: 8px 10px; }',
    '.om-opp-hand .pc-card.om-opp-card { --w: 44px; min-width: 40px; min-height: 56px; box-shadow: 0 3px 8px rgba(0,0,0,.35); }',
    '.om-action { font-size: 13px; font-weight: 700; color: #f6d27e; min-height: 18px; }',
    '.om-latest-log { font-size: 12.5px; color: rgba(255,255,255,.88); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
    '.om-latest-log.is-hl { color: #f6d27e; font-weight: 700; }',
    '.om-latest-log.is-drawn { color: #9cd4ff; font-weight: 700; }',
    '.ct .om-log-details { padding: 0 14px; border-radius: 18px; text-align: left; } .ct .om-log-details[open] { width: 100%; max-width: 460px; padding: 0 14px 8px; }',
    '.om-log-details summary { cursor: pointer; font-size: 12px; font-weight: 700; color: rgba(255,255,255,.78); list-style: none; display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 40px; }',
    '.om-log-details summary::-webkit-details-marker { display: none; }',
    '.om-log-details summary::after { content: "▾"; opacity: .7; }',
    '.om-log-details[open] summary::after { content: "▴"; }',
    '.om-log-list { max-height: 110px; overflow-y: auto; margin-top: 6px; padding-top: 6px; border-top: 1px solid rgba(255,255,255,.12); font-size: 12px; line-height: 1.65; }',
    '.om-log-item { color: rgba(255,255,255,.76); }',
    '.om-log-item.hl { color: #f6d27e; font-weight: 700; }',
    '.om-log-item.drawn { color: #9cd4ff; font-weight: 700; }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .om-opp-hand { padding: 4px 8px; gap: 4px; }',
    '  .om-opp-hand .pc-card.om-opp-card { --w: 38px; min-width: 40px; min-height: 48px; }',
    '  .om-log-details summary { min-height: 32px; }',
    '  .om-log-list { max-height: 64px; }',
    '}'
  ].join('\n');

  var table = null;
  var drawSeen;
  var passSeen; // last draw already shown flying between two seats
  var pickingFrom = -1;
  var lastHandLen = 0;

  function rawName(i) {
    if (window.getPlayerName) return window.getPlayerName(i);
    if (window._players && window._players[i] && window._players[i].name) return window._players[i].name;
    return _t('om_player') + (i + 1);
  }

  function pn(i, me) {
    return i === me ? _t('you') : rawName(i);
  }

  function cardForUI(card) {
    if (card && card.rank === '👻' && card.suit !== 'ghost') {
      return { id: card.id, rank: card.rank, suit: 'ghost' };
    }
    return card;
  }

  function logText(msg, me) {
    if (!msg.kind) return msg.text;
    var who = pn(msg.player, me);
    if (msg.kind === 'draw') return _tf('om_log_draw', who, pn(msg.from, me));
    if (msg.kind === 'empty') return _tf('om_log_empty', who);
    return _tf(msg.kind === 'open_pair' ? 'om_log_open_pair' : 'om_log_pair', who, msg.rank, msg.rank);
  }

  function findDrawTarget(hands, me) {
    if (!hands || !(me >= 0)) return -1;
    var n = hands.length;
    for (var k = 1; k < n; k++) {
      var t = (me + k) % n;
      if (hands[t] && hands[t].length > 0) return t;
    }
    return -1;
  }

  function announceDrawn(state, me) {
    if (!(me >= 0)) return;
    var ld = state.lastDraw;
    var key = ld && ld.to === me && ld.card ? (state.messages || []).length + ':' + ld.card.id : null;
    var first = drawSeen === undefined;
    if (key && key !== drawSeen && !first && window.Motion) {
      var mine = state.hands[me] || [];
      var kept = mine.some(function(c) { return c.id === ld.card.id; });
      window.Motion.showDrawn(
        _t('drew_cards'),
        window.CardUI.render(cardForUI(ld.card)),
        kept ? ['om:' + ld.card.id] : [],
        kept ? '' : _t('om_drawn_paired')
      );
    }
    drawSeen = key;
    if (window.Motion && table) window.Motion.refreshGlow(table.handEl);
  }

  // A draw between two other players, or out of my hand: show a card back going across
  function showPass(state, me) {
    var ld = state.lastDraw;
    var key = ld && ld.from >= 0 && ld.to >= 0 ? (state.messages || []).length + ':' + ld.from + ':' + ld.to : null;
    var isNew = passSeen !== undefined && key && key !== passSeen;
    passSeen = key;
    if (isNew && ld.to !== me) window.CardTable.pass(table, ld.from, ld.to, window.CardUI.render(null, { faceDown: true }));
  }

  function renderSeats(state, me, isEnded) {
    var hands = state.hands || [];
    var order = window.CardTable.order(hands.length, me);
    window.CardTable.me(table, me, me >= 0 && !(hands[me] && hands[me].length));
    window.CardTable.seats(table, order.map(function(i) {
      var count = hands[i] ? hands[i].length : 0;
      var isTarget = pickingFrom === i;
      var isTurn = !isEnded && state.currentPlayer === i && count > 0;
      return {
        index: i,
        count: count,
        active: isTarget || isTurn,
        out: count === 0,
        tag: isTarget ? _t('om_pick_tag') : '',
        tagKind: isTarget ? 'gold' : ''
      };
    }));
  }

  function renderCenter(state, me) {
    var esc = window.CardTable.esc;
    var hands = state.hands || [];
    var lastDraw = state.lastDraw;
    var messages = state.messages || [];

    var det = table.center.querySelector('.om-log-details');
    var wasOpen = !!(det && det.open);

    var parts = [];
    if (pickingFrom >= 0 && hands[pickingFrom] && hands[pickingFrom].length > 0) {
      var oppCards = hands[pickingFrom];
      var backs = '';
      for (var c = 0; c < oppCards.length; c++) {
        backs += window.CardUI.render(null, {
          faceDown: true,
          className: 'pc-selectable om-opp-card',
          attrs: 'data-opp-idx="' + c + '"'
        });
      }
      parts.push('<div class="ct-panel om-opp-hand" id="omOppHand" data-picking-from="' + pickingFrom + '">' + backs + '</div>');
    }

    if (lastDraw && lastDraw.to === me && lastDraw.card) {
      var drawnSym = lastDraw.card.suit ? (SUIT_SYMBOLS[lastDraw.card.suit] || '') : '';
      var drawnName = lastDraw.card.rank + drawnSym;
      parts.push('<div class="om-action">' + esc(_tf('om_you_drew', pn(lastDraw.from, me), drawnName)) + '</div>');
    } else if (lastDraw && lastDraw.from === me) {
      parts.push('<div class="om-action">' + esc(_tf('om_opponent_drew_from_you', pn(lastDraw.to, me))) +
        (lastDraw.cardDrawn ? ' <span style="opacity:.75;">(' + esc(lastDraw.cardDrawn) + ')</span>' : '') + '</div>');
    } else if (lastDraw && lastDraw.from >= 0 && !messages.length) {
      parts.push('<div class="om-action">' + esc(pn(lastDraw.to, me) + ' ← ' + pn(lastDraw.from, me)) + '</div>');
    }

    if (messages.length > 0) {
      var latest = messages[messages.length - 1];
      var lCls = 'om-latest-log' + (latest.highlight ? ' is-hl' : '') + (latest.cardDrawn ? ' is-drawn' : '');
      // the line above already says it when the draw involves me
      var said = latest.cardDrawn && lastDraw && (lastDraw.to === me || lastDraw.from === me);
      if (!said) parts.push('<div class="' + lCls + '">' + esc(logText(latest, me)) + '</div>');
      if (messages.length > 1) {
        var logHtml = '';
        for (var m = messages.length - 1; m >= 0; m--) {
          var msg = messages[m];
          var itemCls = 'om-log-item';
          if (msg.highlight) itemCls += ' hl';
          if (msg.cardDrawn) itemCls += ' drawn';
          logHtml += '<div class="' + itemCls + '">' + esc(logText(msg, me)) + '</div>';
        }
        parts.push('<details class="ct-panel om-log-details"' + (wasOpen ? ' open' : '') + '>' +
          '<summary>' + esc(_tf('om_log_all', messages.length)) + '</summary>' +
          '<div class="om-log-list">' + logHtml + '</div></details>');
      }
    }

    if (!parts.length) {
      parts.push('<div class="ct-empty">' + esc(_t('om_waiting_for_players')) + '</div>');
    }

    if (window.CardTable.setHtml(table.center, parts.join(''))) {
      var newDet = table.center.querySelector('.om-log-details');
      if (newDet && wasOpen) newDet.open = true;
    }
    table.center.querySelectorAll('.om-opp-card').forEach(function(el) {
      if (el._omBound) return;
      el._omBound = true;
      el.addEventListener('click', function() {
        var idx = parseInt(el.getAttribute('data-opp-idx'), 10);
        if (!isNaN(idx)) window._omDrawCard(idx);
      });
    });
  }

  function renderStatus(state, me, isEnded) {
    var esc = window.CardTable.esc;
    var hands = state.hands || [];
    var loser = state.loser;
    var html = '';
    var mine = false;

    if (isEnded) {
      if (loser === -1) html = esc(_t('om_draw'));
      else if (me >= 0 && loser === me) html = '<span class="bad">' + esc(_t('om_lost')) + '</span>';
      else if (me >= 0) html = '<span class="ok">' + esc(_t('om_won')) + '</span>';
      else html = esc(_tf('om_loser_tag', pn(loser, -1)));
    } else if (me >= 0 && hands[me] && hands[me].length === 0) {
      html = esc(_t('om_no_cards'));
    } else if (me >= 0 && state.currentPlayer === me) {
      mine = true;
      html = pickingFrom >= 0
        ? esc(_tf('om_pick_card', pn(pickingFrom, me)))
        : esc(_t('om_your_turn'));
    } else if (state.currentPlayer >= 0) {
      html = esc(_tf('om_opponent_drawing', pn(state.currentPlayer, me)));
    }

    window.CardTable.status(table, html, mine);
  }

  function renderHand(state, me) {
    if (!(me >= 0)) {
      lastHandLen = 0;
      window.CardTable.hand(table, []);
      return;
    }
    var myHand = (state.hands && state.hands[me]) || [];
    var deal = myHand.length > lastHandLen + 3;
    lastHandLen = myHand.length;
    window.CardTable.hand(table, myHand, {
      deal: deal,
      render: function(card, i) {
        return window.CardUI.render(cardForUI(card), {
          index: i,
          attrs: card && card.id ? 'data-mo-key="om:' + window.CardTable.esc(card.id) + '"' : ''
        });
      }
    });
  }

  window.gameRenderers.set('oldmaid', {
    init: function(container) {
      window.injectStylesOnce('omStyles', STYLES);
      drawSeen = undefined;
      passSeen = undefined;
      pickingFrom = -1;
      lastHandLen = 0;
      table = window.CardTable.mount(container, { theme: 'plum', id: 'omWrap' });
    },
    render: function(state, container, playerIndex, winner) {
      if (!table) this.init(container);
      var s = state || {};
      var me = (typeof playerIndex === 'number' && playerIndex >= 0) ? playerIndex : -1;
      var hands = s.hands || [];
      var isEnded = s.loser !== undefined && s.loser !== null;
      var isMyTurn = !isEnded && me >= 0 && s.currentPlayer === me && hands[me] && hands[me].length > 0;
      pickingFrom = isMyTurn ? findDrawTarget(hands, me) : -1;

      renderSeats(s, me, isEnded);
      renderCenter(s, me);
      renderStatus(s, me, isEnded);
      renderHand(s, me);
      window.CardTable.setHtml(table.actions, '');
      announceDrawn(s, me);
      showPass(s, me);
    }
  });

  window._omPickPlayer = function() {};

  window._omDrawCard = function(cardIndex) {
    if (pickingFrom < 0) return;
    var fromIndex = pickingFrom;
    pickingFrom = -1;
    window.makeGameMove({ drawFrom: fromIndex, cardIndex: cardIndex });
  };

  window._omCancelPick = function() {};
})();
