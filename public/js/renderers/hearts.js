// public/js/renderers/hearts.js
// Hearts (红心大战) — 4-player trick-taking card game renderer
(function() {
  window.gameRenderers = window.gameRenderers || new Map();

  var SUIT_SYMBOLS = { s: '♠', h: '♥', c: '♣', d: '♦' };

  var STYLES = [
    '.ht-meta { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; font-size: 12px; font-weight: 700; color: rgba(255,255,255,.84); }',
    '.ht-meta-pill { padding: 2px 10px; border-radius: 999px; background: rgba(0,0,0,.26); box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); }',
    '.ht-trick-area { position: relative; width: 228px; max-width: 100%; height: 210px; margin: 2px auto; }',
    '.ht-trick-slot { position: absolute; display: flex; flex-direction: column; align-items: center; gap: 2px; }',
    '.ht-trick-slot.top { top: 0; left: 50%; transform: translateX(-50%); }',
    '.ht-trick-slot.bottom { bottom: 0; left: 50%; transform: translateX(-50%); }',
    '.ht-trick-slot.left { top: 50%; left: 0; transform: translateY(-50%); }',
    '.ht-trick-slot.right { top: 50%; right: 0; transform: translateY(-50%); }',
    '.ht-trick-slot .pc-card { --w: 52px; box-shadow: 0 3px 10px rgba(0,0,0,.38); }',
    '.ht-trick-label { font-size: 11px; font-weight: 700; color: rgba(255,255,255,.82); text-shadow: 0 1px 2px rgba(0,0,0,.45); white-space: nowrap; max-width: 84px; overflow: hidden; text-overflow: ellipsis; }',
    '.ht-last-trick { font-size: 11.5px; color: rgba(255,255,255,.78); padding: 4px 12px; }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .ht-trick-area { width: 186px; height: 128px; margin: 0 auto; }',
    '  .ht-trick-slot .pc-card { --w: 36px; }',
    '  .ht-trick-label { font-size: 10px; }',
    '  .ht-meta { font-size: 11px; gap: 6px; }',
    // in the gap between the status and the buttons: as a row of its own it pushed the hand off the screen
    '  .ct .ct-center:has(.ht-trick-area) { position: relative; }',
    '  .ht-last-trick { position: absolute; top: calc(100% + 8px); left: 50%; transform: translateX(-50%); white-space: nowrap; font-size: 10.5px; padding: 2px 8px; }',
    '}'
  ].join('\n');

  var table = null;
  var selectedCards = [];
  var prevState = null;
  var prevTrickKey = null;
  var prevScores = null;
  var shownTrick = {};
  var lastCenterSig = null;
  var lastHandLen = 0;

  function rawName(i) {
    if (window.getPlayerName) return window.getPlayerName(i);
    if (window._players && window._players[i] && window._players[i].name) return window._players[i].name;
    return 'P' + (i + 1);
  }

  function getPassDirName(dir) {
    var map = {
      left: window._t('ht_pass_left'),
      right: window._t('ht_pass_right'),
      across: window._t('ht_pass_across'),
      none: window._t('ht_pass_none')
    };
    return map[dir] || dir;
  }

  function isTouchDevice() {
    return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }

  function isCardLegal(card, s, hand, myIdx) {
    if (s.phase !== 'playing' || s.currentPlayer !== myIdx) return true;
    if (s.currentTrick && s.currentTrick.length > 0) {
      var leadSuit = s.currentTrick[0].card.suit;
      if (card.suit === leadSuit) return true;
      var hasLead = hand.some(function(c) { return c.suit === leadSuit; });
      if (hasLead) return false;
      var pts = function(c) { return c.suit === 'h' || (c.suit === 's' && c.rank === 'Q'); };
      if (s.trickCount === 0 && pts(card) && hand.some(function(c) { return !pts(c); })) return false;
      return true;
    }
    if (s.trickCount === 0) {
      var has2c = hand.some(function(c) { return c.id === '2c'; });
      if (has2c && card.id !== '2c') return false;
    }
    if (!s.heartsBroken && card.suit === 'h') {
      return hand.every(function(c) { return c.suit === 'h'; });
    }
    return true;
  }

  function checkAnnouncements(s, myIdx) {
    var lt = s.lastTrick;
    var trickKey = (lt && lt.length === 4) ? lt.map(function(t) { return t.card.id; }).join(',') : '';
    var curScores = s.scores || [0, 0, 0, 0];
    var isNewGame = prevScores && s.round === 1 && s.trickCount === 0 &&
      curScores.every(function(v) { return v === 0; }) && prevScores.some(function(v) { return v > 0; });
    if (prevScores === null || isNewGame) {
      prevTrickKey = trickKey;
      prevScores = curScores.slice();
      return;
    }
    var plus26 = 0, shooter = -1;
    for (var si = 0; si < 4; si++) {
      var d = (curScores[si] || 0) - (prevScores[si] || 0);
      if (d === 26) plus26++;
      else if (d === 0) shooter = si;
    }
    var shotMoon = (plus26 === 3 && shooter >= 0);
    if (shotMoon && window.Motion && window.Motion.announce) {
      var moonWho = shooter === myIdx ? window._t('mp_you') : rawName(shooter);
      window.Motion.announce(window._tf('ht_ann_moon', moonWho), { icon: '🌙', tone: 'warn' });
    } else if (trickKey && trickKey !== prevTrickKey) {
      var hasQs = lt.some(function(t) { return t.card.id === 'Qs' || (t.card.suit === 's' && t.card.rank === 'Q'); });
      if (hasQs && window.Motion && window.Motion.announce) {
        var rankOrder = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
        var leadSuit = lt[0].card.suit;
        var best = lt[0];
        for (var ti = 1; ti < lt.length; ti++) {
          if (lt[ti].card.suit === leadSuit && rankOrder.indexOf(lt[ti].card.rank) > rankOrder.indexOf(best.card.rank)) {
            best = lt[ti];
          }
        }
        var qsWho = best.player === myIdx ? window._t('mp_you') : rawName(best.player);
        window.Motion.announce(window._tf('ht_ann_qs', qsWho), { icon: '♠️', tone: 'loss' });
      }
    }
    prevTrickKey = trickKey;
    prevScores = curScores.slice();
  }

  function renderSeats(s, myIdx, winner) {
    var scores = s.scores || [0, 0, 0, 0];
    var rScores = s.roundScores || [0, 0, 0, 0];
    var sizes = s.handSizes || null;
    var active = s.phase === 'playing' && s.winner == null && winner == null;
    var submitted = s.passSubmitted || [];
    window.CardTable.me(table, myIdx);
    window.CardTable.seats(table, window.CardTable.order(4, myIdx).map(function(i) {
      var tag = '';
      var tagKind = '';
      if (s.phase === 'passing' && s.passDirection !== 'none' && submitted.indexOf(i) >= 0) {
        tag = '✓';
        tagKind = 'gold';
      }
      return {
        index: i,
        count: sizes && sizes[i] != null ? sizes[i] : null,
        active: active && s.currentPlayer === i,
        sub: (scores[i] || 0) + ' (+' + (rScores[i] || 0) + ')',
        tag: tag,
        tagKind: tagKind
      };
    }));
  }

  function renderCenter(s, myIdx) {
    var esc = window.CardTable.esc;
    var baseIdx = myIdx >= 0 ? myIdx : 0;
    var trick = s.currentTrick || [];
    var lt = s.lastTrick;
    var ltKey = (lt && lt.length === 4) ? lt.map(function(t) { return t.card.id; }).join(',') : '';
    var trickKey = trick.map(function(t) { return t.player + ':' + t.card.id; }).join(',');
    var scores = s.scores || [0, 0, 0, 0];
    var rScores = s.roundScores || [0, 0, 0, 0];
    var myScoreKey = myIdx >= 0 ? ((scores[myIdx] || 0) + ':' + (rScores[myIdx] || 0)) : 'spec';
    var sig = [s.round || 1, s.phase, s.passDirection, s.heartsBroken ? 1 : 0, trickKey, ltKey, myScoreKey, myIdx].join('|');
    if (sig === lastCenterSig) return;
    var firstLook = lastCenterSig === null; // joined or reconnected: the cards were already there
    lastCenterSig = sig;

    var metaHtml = '<div class="ht-meta">';
    if (s.phase === 'passing') {
      metaHtml += '<span class="ht-meta-pill">' + esc(window._tf('ht_round_pass', s.round || 1, getPassDirName(s.passDirection))) + '</span>';
    } else {
      metaHtml += '<span class="ht-meta-pill">' + esc(window._tf('ht_round_play', s.round || 1, '', '').replace(/ · $/, '') + (s.heartsBroken ? window._t('ht_hearts_broken') : '')) + '</span>';
    }
    if (myIdx >= 0) {
      metaHtml += '<span class="ht-meta-pill">' + esc(window._tf('ht_my_score', scores[myIdx] || 0, rScores[myIdx] || 0)) + '</span>';
    }
    metaHtml += '</div>';

    // 4-way cross: rel 0 = bottom (self), 1 = left, 2 = top, 3 = right
    var positions = ['bottom', 'left', 'top', 'right'];
    var slotMap = {};
    for (var i = 0; i < trick.length; i++) {
      var rel = (trick[i].player - baseIdx + 4) % 4;
      slotMap[rel] = trick[i];
    }

    var trickHtml = '<div class="ht-trick-area">';
    for (var r = 0; r < 4; r++) {
      var tc = slotMap[r];
      if (!tc) continue;
      var isNew = !shownTrick[tc.card.id];
      var lbl = (r === 0 && myIdx >= 0) ? window._t('ht_you') : rawName((r + baseIdx) % 4);
      trickHtml += '<div class="ht-trick-slot ' + positions[r] + '">' +
        window.CardUI.render(tc.card, { className: 'ht-trick-card' + (isNew ? ' ht-new' : ''), attrs: 'data-from="' + tc.player + '"' }) +
        '<div class="ht-trick-label">' + esc(lbl) + '</div>' +
        '</div>';
    }
    trickHtml += '</div>';

    shownTrick = {};
    for (var k = 0; k < trick.length; k++) shownTrick[trick[k].card.id] = true;

    var lastHtml = '';
    if (lt && lt.length === 4) {
      var pts = 0;
      var ltNames = [];
      for (var j = 0; j < lt.length; j++) {
        pts += (lt[j].card.suit === 'h' ? 1 : (lt[j].card.suit === 's' && lt[j].card.rank === 'Q' ? 13 : 0));
        ltNames.push((SUIT_SYMBOLS[lt[j].card.suit] || '') + lt[j].card.rank);
      }
      lastHtml = '<div class="ct-panel ht-last-trick">' + esc(window._tf('ht_last_trick', ltNames.join(' '), pts)) + '</div>';
    }

    window.CardTable.setHtml(table.center, metaHtml + trickHtml + lastHtml);
    table.center.querySelectorAll('.ht-trick-card').forEach(function(el) {
      var from = +el.getAttribute('data-from');
      var card = trick.filter(function(t) { return t.player === from; })[0].card;
      if (!firstLook && el.classList.contains('ht-new')) window.CardTable.flyIn(table, el, card.id, from, { cards: [card] });
      else window.CardTable.keepFlying(table, el, card.id);
    });
  }

  function passTargetName(s, myIdx) {
    var step = { left: 1, across: 2, right: 3 }[s.passDirection] || 0;
    var i = (myIdx + step) % 4;
    return window.getPlayerName ? window.getPlayerName(i) : 'P' + (i + 1);
  }

  function renderStatus(s, myIdx, winner) {
    var mine = false;
    var html = '';
    if (s.phase === 'over' || winner != null) {
      html = window.CardTable.esc(window._t('ht_game_over'));
    } else if (s.phase === 'passing') {
      if (myIdx >= 0 && s.myPassCards) {
        html = window.CardTable.esc(window._tf('ht_pass_sent', s.myPassCards.length));
      } else {
        mine = myIdx >= 0 && s.passDirection !== 'none';
        html = mine
          ? window.CardTable.esc(window._tf('ht_pick_pass', passTargetName(s, myIdx)))
          : window.CardTable.esc(window._tf('ht_round_pass', s.round || 1, getPassDirName(s.passDirection)));
      }
    } else if (s.phase === 'playing') {
      mine = myIdx >= 0 && s.currentPlayer === myIdx;
      if (mine) {
        html = window.CardTable.esc(window._t('ht_your_turn_s') + (isTouchDevice() && selectedCards.length === 1 ? ' · ' + window._t('ht_tap_again_play') : ''));
      } else {
        html = window.CardTable.turnText(s, myIdx);
      }
    }
    window.CardTable.status(table, html, mine);
  }

  function renderHand(s, myIdx, winner) {
    if (myIdx < 0) {
      lastHandLen = 0;
      window.CardTable.hand(table, []);
      return;
    }
    var hand = s.myHand || [];
    var deal = hand.length > lastHandLen + 3;
    lastHandLen = hand.length;
    var activePlay = s.phase === 'playing' && s.currentPlayer === myIdx && winner == null && s.winner == null;
    window.CardTable.hand(table, hand, {
      deal: deal,
      cardOpts: function(card) {
        var isSel = selectedCards.indexOf(card.id) !== -1;
        var legal = !activePlay || isCardLegal(card, s, hand, myIdx);
        var cls = 'ht-card';
        if (legal && (activePlay || (s.phase === 'passing' && s.passDirection !== 'none' && !s.myPassCards))) {
          cls += ' pc-selectable';
        }
        if (isSel) cls += ' selected';
        if (!legal && !isSel) cls += ' illegal';
        return {
          selected: isSel,
          disabled: !legal && !isSel,
          className: cls
        };
      }
    });
  }

  function renderActions(s, myIdx, winner) {
    if (!(myIdx >= 0) || winner != null || s.winner != null) {
      window.CardTable.setHtml(table.actions, '');
      return;
    }
    if (s.phase === 'passing' && s.passDirection !== 'none' && !s.myPassCards) {
      window.CardTable.setHtml(table.actions,
        '<button class="btn ct-primary" id="ht-pass-btn"' + (selectedCards.length !== 3 ? ' disabled' : '') + '>' +
        window.CardTable.esc(window._tf('ht_confirm_pass', selectedCards.length)) + '</button>');
      var passBtn = table.actions.querySelector('#ht-pass-btn');
      if (passBtn && !passBtn._htBound) {
        passBtn._htBound = true;
        passBtn.addEventListener('click', function() { window._htConfirmPass(); });
      }
    } else {
      window.CardTable.setHtml(table.actions, '');
    }
  }

  window._htClickCard = function(cardId) {
    var s = window._htState;
    if (!s || !table || !cardId) return;
    var myIdx = window._htPlayerIndex;
    if (!(myIdx >= 0)) return;

    if (s.phase === 'passing' && s.passDirection !== 'none' && !s.myPassCards) {
      var idx = selectedCards.indexOf(cardId);
      if (idx !== -1) selectedCards.splice(idx, 1);
      else if (selectedCards.length < 3) selectedCards.push(cardId);
      renderHand(s, myIdx, s.winner);
      renderActions(s, myIdx, s.winner);
      return;
    }

    if (s.phase === 'playing' && s.currentPlayer === myIdx && s.winner == null) {
      var hand = s.myHand || [];
      var card = null;
      for (var i = 0; i < hand.length; i++) {
        if (hand[i].id === cardId) { card = hand[i]; break; }
      }
      if (!card || !isCardLegal(card, s, hand, myIdx)) return;
      if (isTouchDevice()) {
        if (selectedCards.length === 1 && selectedCards[0] === cardId) {
          selectedCards = [];
          window.makeGameMove({ card: cardId });
        } else {
          selectedCards = [cardId];
          renderHand(s, myIdx, s.winner);
          renderStatus(s, myIdx, s.winner);
        }
      } else {
        selectedCards = [];
        window.makeGameMove({ card: cardId });
      }
    }
  };

  window._htConfirmPass = function() {
    if (selectedCards.length === 3) {
      window.makeGameMove({ cards: selectedCards.slice() });
      selectedCards = [];
    }
  };

  function init(containerEl) {
    selectedCards = [];
    prevState = null;
    prevTrickKey = null;
    prevScores = null;
    shownTrick = {};
    lastCenterSig = null;
    lastHandLen = 0;
    window.injectStylesOnce('ht-styles', STYLES);
    table = window.CardTable.mount(containerEl, { theme: 'wine', id: 'htWrap' });
    if (table && table.handEl && table.handEl.addEventListener) {
      table.handEl.addEventListener('click', function(e) {
        var cardEl = e.target && e.target.closest ? e.target.closest('.pc-card') : null;
        if (!cardEl || !table.handEl.contains(cardEl)) return;
        window._htClickCard(cardEl.getAttribute('data-id'));
      });
    }
  }

  function render(state, containerEl, playerIndex, winner) {
    if (!table) init(containerEl);
    var s = state || {};
    var myIdx = (typeof playerIndex === 'number' && playerIndex >= 0) ? playerIndex : -1;
    window._htState = s;
    window._htPlayerIndex = myIdx;

    if (prevState && prevState.phase !== s.phase) {
      selectedCards = [];
    }
    if (s.phase === 'playing') {
      if (s.currentPlayer !== myIdx || winner != null || s.winner != null) {
        selectedCards = [];
      } else if (selectedCards.length > 0) {
        var handIds = {};
        (s.myHand || []).forEach(function(c) { handIds[c.id] = true; });
        selectedCards = selectedCards.filter(function(id) { return !!handIds[id]; }).slice(0, 1);
      }
    }
    prevState = s;

    checkAnnouncements(s, myIdx);
    renderSeats(s, myIdx, winner);
    renderCenter(s, myIdx);
    renderStatus(s, myIdx, winner);
    renderHand(s, myIdx, winner);
    renderActions(s, myIdx, winner);
  }

  // 红心大战结算：名次 | 玩家 | 本局 | 总分，分低者排前
  function resultTable(state, r) {
    var tot = state.scores, rnd = Array.isArray(state.roundScores) ? state.roundScores : [];
    var order = tot.map(function(_, i) { return i; }).sort(function(a, b) { return tot[a] - tot[b] || a - b; });
    var h = '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th>' + r.t('pdk_tbl_rank') + '</th><th class="pdk-name">' + r.t('pdk_tbl_player') + '</th><th class="pdk-num">' + r.t('hl_tbl_round') + '</th><th class="pdk-num">' + r.t('pdk_tbl_total') + '</th></tr></thead><tbody>';
    order.forEach(function(i, rank) {
      h += '<tr' + (i === r.me ? ' class="me"' : '') + '><td>' + (rank === 0 ? '🏆' : rank + 1) + '</td>' + r.nameCell(i, rank === 0) + '<td class="pdk-num">' + (rnd[i] != null ? '+' + rnd[i] : '—') + '</td><td class="pdk-num pdk-total">' + (tot[i] || 0) + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  function result(state, r) {
    if (Array.isArray(state.scores)) return { html: resultTable(state, r) };
  }

  window.gameRenderers.set('hearts', {
    result: result,
    init: init,
    render: render
  });
})();
