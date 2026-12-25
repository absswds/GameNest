// public/js/renderers/bigtwo.js
(function() {
  window.gameRenderers = window.gameRenderers || new Map();

  var selected = {};
  var _lastHandLen = 0;
  var TYPE_NAMES = {
    single: 'bt_single', pair: 'bt_pair', triple: 'bt_triple',
    straight: 'bt_straight', flush: 'bt_flush', full_house: 'bt_full_house',
    four_one: 'bt_four_one', straight_flush: 'bt_straight_flush'
  };

  var table = null;

  function nameOf(i) {
    return window.getPlayerName ? window.getPlayerName(i) : _t('bt_player_fallback') + (i + 1);
  }

  window.gameRenderers.set('bigtwo', {
    init: function(container) {
      selected = {};
      _lastHandLen = 0;
      table = window.CardTable.mount(container, { theme: 'green', id: 'btWrap' });
    },

    render: function(state, container, playerIndex, winner) {
      if (!state || !state.hands || !table) return;
      this.renderOpponents(state, playerIndex);
      this.renderPlayArea(state, playerIndex);
      this.renderHand(state, playerIndex);
      this.renderActions(state, playerIndex, winner);
      updateHint(state, playerIndex);
    },

    renderOpponents: function(s, selfIdx) {
      window.CardTable.me(table, selfIdx);
      window.CardTable.seats(table, window.CardTable.order(s.hands.length, selfIdx).map(function(i) {
        var count = (s.hands[i] || []).length;
        var passed = s.passed && s.passed[i];
        return {
          index: i, count: count, low: 2, active: s.currentPlayer === i && s.winner == null,
          tag: count === 0 ? _t('bt_finished') : passed ? _t('bt_pass') : '',
          tagKind: count === 0 ? 'gold' : ''
        };
      }));
    },

    renderPlayArea: function(s, selfIdx) {
      if (s.winner != null) {
        window.CardTable.play(table, {
          key: 'end' + s.roundNumber, from: s.winner,
          label: window.CardTable.esc(nameOf(s.winner)) + _t('bt_wins'), html: scoreTable(s, selfIdx)
        });
      } else if (s.lastPlay && s.lastPlay.cards) {
        var who = s.lastPlayPlayer === selfIdx ? _t('bt_you') : window.CardTable.esc(nameOf(s.lastPlayPlayer));
        var type = s.lastPlay.play.type;
        window.CardTable.play(table, {
          key: s.lastPlay.cards.map(function(c) { return c.id; }).join(','), from: s.lastPlayPlayer, cards: s.lastPlay.cards,
          label: who + _t('bt_played') + (_t(TYPE_NAMES[type]) || type),
          html: window.CardUI.group(s.lastPlay.cards)
        });
      } else {
        window.CardTable.play(table, { key: 'free', html: '<div class="ct-empty">' + _t('bt_new_round') + '</div>', still: true });
      }
    },

    renderHand: function(s, selfIdx) {
      var hand = s.hands[selfIdx] || [];
      // Drop selections for cards no longer in hand (e.g. after a restart)
      var inHand = {};
      hand.forEach(function(c) { inHand[c.id] = true; });
      Object.keys(selected).forEach(function(id) { if (!inHand[id]) delete selected[id]; });
      var deal = hand.length > _lastHandLen + 3;
      _lastHandLen = hand.length;
      window.CardTable.hand(table, hand, {
        deal: deal,
        cardOpts: function(c) {
          return {
            selected: !!selected[c.id],
            className: 'pc-selectable bt-card',
            attrs: 'onclick="window._btToggleCard(\'' + c.id + '\')"'
          };
        }
      });
    },

    renderActions: function(s, selfIdx, winner) {
      if (!table) return;
      if (!(selfIdx >= 0) || winner != null) { window.CardTable.setHtml(table.actions, ''); return; }
      var myTurn = s.currentPlayer === selfIdx;
      var canPlay = myTurn && isSelectionPlayable(s, selfIdx);
      var canPass = myTurn && !!(s.lastPlay && s.lastPlayPlayer !== selfIdx);
      window.CardTable.setHtml(table.actions,
        '<button id="btPassBtn" class="btn" ' + (canPass ? '' : 'disabled ') + 'onclick="window._btPass()">' + _t('bt_pass') + '</button>' +
        (Object.keys(selected).length ? '<button id="btClearBtn" class="btn" onclick="window._btClearSel()">' + _t('bt_clear') + '</button>' : '') +
        '<button id="btPlayBtn" class="btn ct-primary" ' + (canPlay ? '' : 'disabled ') + 'onclick="window._btPlay()">' + _t('bt_play') + '</button>');
    }
  });

  // Round result (cards left x multiplier) and running totals, shown once someone goes out.
  function scoreTable(s, selfIdx) {
    if (!s.roundResult) return '';
    var signed = function(v) { return v > 0 ? '+' + v : String(v); };
    var cell = 'padding:3px 8px;text-align:right;';
    var html = '<table class="ct-panel" style="border-collapse:separate;border-spacing:0;">' +
      '<tr style="opacity:.7;"><th style="' + cell + 'text-align:left;"></th>' +
      '<th style="' + cell + '">' + _t('bt_score_left') + '</th>' +
      '<th style="' + cell + '">' + _t('bt_score_round') + '</th>' +
      '<th style="' + cell + '">' + _t('bt_score_total') + (s.roundNumber > 1 ? ' (' + s.roundNumber + ')' : '') + '</th></tr>';
    for (var i = 0; i < s.roundResult.length; i++) {
      var r = s.roundResult[i];
      var name = i === selfIdx ? _t('bt_you') : (window.getPlayerName ? window.getPlayerName(i) : (_t('bt_player_fallback') + (i + 1)));
      var total = s.cumulativeScore ? s.cumulativeScore[i] : r.points;
      html += '<tr' + (i === selfIdx ? ' style="font-weight:700;"' : '') + '>' +
        '<td style="' + cell + 'text-align:left;">' + escapeHtml(name) + '</td>' +
        '<td style="' + cell + '">' + (i === s.winner ? '—' : r.left + (r.mult > 1 ? ' ×' + r.mult : '')) + '</td>' +
        '<td style="' + cell + 'color:' + (r.points >= 0 ? '#a6e3bd' : '#ffb3a6') + ';">' + signed(r.points) + '</td>' +
        '<td style="' + cell + '">' + signed(total) + '</td></tr>';
    }
    return html + '</table>';
  }

  var escapeHtml = window.escapeHtml;

  // ---- Card type detection (client-side) ----
  // Mirrors detectType / canBeat in games/bigtwo.js (tests/bigtwo-renderer.test.js checks they agree).
  var RANKS = ['3','4','5','6','7','8','9','10','J','Q','K','A','2'];
  var SUIT_ORDER = { s: 3, h: 2, c: 1, d: 0 };
  var SEQ_VAL = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, J: 11, Q: 12, K: 13, A: 14 };
  var FIVE_KINDS = ['straight', 'flush', 'full_house', 'four_one', 'straight_flush'];

  function _rankVal(rank) { return RANKS.indexOf(rank); }
  function _suitVal(suit) { return SUIT_ORDER[suit] || 0; }
  function _cardVal(c) { return _rankVal(c.rank) * 4 + _suitVal(c.suit); }

  function _straightTop(cards) {
    var seq = cards.map(function(c) { return { v: SEQ_VAL[c.rank], c: c }; }).sort(function(a, b) { return a.v - b.v; });
    function run(list) {
      for (var i = 1; i < list.length; i++) if (list[i].v - list[i - 1].v !== 1) return false;
      return true;
    }
    if (run(seq)) return { seq: seq[4].v, card: seq[4].c };
    if (seq[4].c.rank === 'A') {
      var low = [{ v: 1, c: seq[4].c }].concat(seq.slice(0, 4));
      if (run(low)) return { seq: 5, card: low[4].c };
    }
    return null;
  }

  function _detectType(cards) {
    if (!cards || cards.length === 0) return null;
    var n = cards.length;
    var rvals = cards.map(function(c) { return _rankVal(c.rank); }).sort(function(a, b) { return a - b; });
    var result = null;

    if (n === 1) result = { type: 'single', rank: rvals[0], suit: _suitVal(cards[0].suit) };
    else if (n === 2 && rvals[0] === rvals[1]) {
      result = { type: 'pair', rank: rvals[0], suit: Math.max(_suitVal(cards[0].suit), _suitVal(cards[1].suit)) };
    }
    else if (n === 3 && rvals[0] === rvals[2]) result = { type: 'triple', rank: rvals[0], suit: 0 };
    else if (n === 5) {
      var counts = {};
      rvals.forEach(function(r) { counts[r] = (counts[r] || 0) + 1; });
      var keys = Object.keys(counts);
      var withCount = function(k) { for (var i = 0; i < keys.length; i++) if (counts[keys[i]] === k) return +keys[i]; return -1; };
      var sameSuit = cards.every(function(c) { return c.suit === cards[0].suit; });
      var st = keys.length === 5 ? _straightTop(cards) : null;
      var five = function(type, rank, suit) { return { type: type, kind: FIVE_KINDS.indexOf(type), rank: rank, suit: suit }; };
      if (st) result = five(sameSuit ? 'straight_flush' : 'straight', st.seq, _suitVal(st.card.suit));
      else if (sameSuit) {
        var top = cards.reduce(function(a, b) { return _cardVal(b) > _cardVal(a) ? b : a; });
        result = five('flush', _rankVal(top.rank), _suitVal(top.suit));
      }
      else if (withCount(3) >= 0 && withCount(2) >= 0) result = five('full_house', withCount(3), 0);
      else if (withCount(4) >= 0) result = five('four_one', withCount(4), 0);
    }

    if (result && typeof _t === 'function') result.name = _t(TYPE_NAMES[result.type]);
    return result;
  }

  function _canBeat(newPlay, lastPlay) {
    if (!lastPlay) return true;
    if (newPlay.kind !== undefined && lastPlay.kind !== undefined) {
      if (newPlay.kind !== lastPlay.kind) return newPlay.kind > lastPlay.kind;
    } else if (newPlay.type !== lastPlay.type) {
      return false;
    }
    if (newPlay.rank !== lastPlay.rank) return newPlay.rank > lastPlay.rank;
    return (newPlay.suit || 0) > (lastPlay.suit || 0);
  }

  window._btRules = { detectType: _detectType, canBeat: _canBeat, needsD3: _needsD3 };

  function _getCardById(hand, id) {
    for (var i = 0; i < hand.length; i++) {
      if (hand[i].id === id) return hand[i];
    }
    return null;
  }

  // The very first play of a game has to contain the 3 of diamonds
  function _needsD3(state, cards) {
    return state._opened === false && !cards.some(function(c) { return c.id === '3d'; });
  }

  function isSelectionPlayable(state, selfIdx) {
    if (!state || !state.hands) return false;
    var hand = state.hands[selfIdx] || [];
    var selectedIds = Object.keys(selected);
    if (selectedIds.length === 0) return false;
    var cards = [];
    for (var i = 0; i < selectedIds.length; i++) {
      var c = _getCardById(hand, selectedIds[i]);
      if (c) cards.push(c);
    }
    var playType = _detectType(cards);
    if (!playType) return false;
    var lastPlay = state.lastPlay;
    var isFree = !lastPlay || lastPlay.player === selfIdx;
    var canBeat = isFree || (cards.length === lastPlay.cards.length && _canBeat(playType, lastPlay.play));
    var next = state.hands[(selfIdx + 1) % state.hands.length] || [];
    var mustBeHighest = state.oneCardRule && playType.type === 'single' && next.length === 1 &&
      hand.some(function(h) { return _cardVal(h) > _cardVal(cards[0]); });
    return canBeat && !mustBeHighest && !_needsD3(state, cards);
  }

  window._btClearSel = function() {
    selected = {};
    selectionChanged();
  };

  window._btToggleCard = function(id) {
    if (selected[id]) { delete selected[id]; }
    else { selected[id] = true; }
    selectionChanged();
  };

  function selectionChanged() {
    if (table) table.root.querySelectorAll('.ct-hand [data-id]').forEach(function(el) {
      var on = !!selected[el.dataset.id];
      el.classList.toggle('is-selected', on);
      if (el.classList.contains('pc-selectable') && el.setAttribute) {
        el.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    });
    var state = window._btState;
    if (!state) return;
    var pi = parseInt(sessionStorage.getItem('playerIndex'));
    updateHint(state, pi);
    window.gameRenderers.get('bigtwo').renderActions(state, pi, state.winner);
  }

  // The line above the hand: whose turn it is, or what the selected cards are and whether they can go.
  function updateHint(state, selfIdx) {
    if (!table) return;
    var mine = state.currentPlayer === selfIdx && state.winner == null;
    var hand = state.hands[selfIdx] || [];
    var cards = Object.keys(selected).map(function(id) { return _getCardById(hand, id); }).filter(Boolean);
    if (!cards.length || state.winner != null) {
      window.CardTable.status(table, window.CardTable.turnText(state, selfIdx), mine);
      return;
    }
    var playType = _detectType(cards);
    var html;
    if (!playType) html = '<span class="bad">' + _t('bt_invalid_combo') + '</span>';
    else {
      var lastPlay = state.lastPlay;
      var isFree = !lastPlay || lastPlay.player === selfIdx;
      var canBeat = isFree || (cards.length === lastPlay.cards.length && _canBeat(playType, lastPlay.play));
      var next = state.hands[(selfIdx + 1) % state.hands.length] || [];
      var mustBeHighest = state.oneCardRule && playType.type === 'single' && next.length === 1 &&
        hand.some(function(h) { return _cardVal(h) > _cardVal(cards[0]); });
      var needsD3 = _needsD3(state, cards);
      var note = needsD3 ? 'bt_hint_needs_d3' : mustBeHighest ? 'bt_hint_must_highest' : isFree ? 'bt_hint_free' : canBeat ? 'bt_hint_can_beat' : 'bt_hint_cannot_beat';
      html = playType.name + ' <span class="' + (canBeat && !mustBeHighest && !needsD3 ? 'ok' : 'bad') + '">' + _t(note) + '</span>';
    }
    window.CardTable.status(table, html, mine);
  }

  window._btPlay = function() {
    var ids = Object.keys(selected);
    if (ids.length === 0) { showToast(_t('bt_toast_select_first')); return; }
    // the selection stays until the cards leave the hand, so a refused play can be fixed
    window.makeGameMove({ cards: ids });
  };

  window._btPass = function() {
    selected = {};
    window.makeGameMove({ cards: [] });
  };

  function showToast(msg) { if (window.showToast) window.showToast(msg); }

  // Hook render to cache state
  var origRender = window.gameRenderers.get('bigtwo').render;
  window.gameRenderers.get('bigtwo').render = function(state, container, playerIndex, winner) {
    window._btState = state;
    origRender.call(this, state, container, playerIndex, winner);
  };
})();
