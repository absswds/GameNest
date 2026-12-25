// public/js/renderers/guandan.js
(function () {
  window.gameRenderers = window.gameRenderers || new Map();

  var P = window.GuandanPatterns;
  function gIcon(name) { return window.GameIcons ? window.GameIcons.svg(name) : ''; }
  var selected = {};
  var table = null;
  var _sortBySuit = false;
  var _asIndex = 0;
  var _asKey = '';
  var _hintIndex = -1;
  var _hintKey = '';
  var _lastHandLen = 0;
  var _deadlineKey = null;
  var _localDeadline = 0;
  var _lastTributeKey = '';
  var _lastSelfIdx = -1;
  var _lastPlayKey = null;
  var _lastCenterSig = null;
  var _prevPlayState = null;

  var TYPE_KEYS = {
    single: 'gd_single',
    pair: 'gd_pair',
    triple: 'gd_triple',
    fullhouse: 'gd_fullhouse',
    straight: 'gd_straight',
    pairs3: 'gd_pairs3',
    triples2: 'gd_triples2',
    bomb: 'gd_bomb',
    straightFlush: 'gd_straight_flush',
    jokerBomb: 'gd_joker_bomb',
  };

  var FINISH_KEYS = ['gd_rank_1', 'gd_rank_2', 'gd_rank_3', 'gd_rank_4'];

  var STYLES = [
    '.gd-meta { display: flex; align-items: center; justify-content: center; gap: 5px; flex-wrap: wrap; }',
    '.gd-pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; background: rgba(0,0,0,.28); box-shadow: inset 0 0 0 1px rgba(255,255,255,.13); font-size: 11.5px; font-weight: 700; color: rgba(255,255,255,.92); font-variant-numeric: tabular-nums; }',
    '.gd-pill-wild { background: rgba(240,197,104,.22); box-shadow: inset 0 0 0 1px rgba(240,197,104,.55); color: #ffe8ad; }',
    '.gd-lv.is-active { background: #f0c568; color: #3a2a08; box-shadow: none; }',
    '.gd-lv-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }',
    '.gd-lv-dot.is-blue { background: #3b82f6; box-shadow: 0 0 0 1px rgba(255,255,255,.6); }',
    '.gd-lv-dot.is-red { background: #ef4444; box-shadow: 0 0 0 1px rgba(255,255,255,.6); }',
    '.gd-seat-badges { display: flex; align-items: center; justify-content: center; gap: 4px; flex-wrap: wrap; }',
    '.gd-seat-badge { display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 999px; font-size: 10.5px; font-weight: 800; line-height: 1.4; white-space: nowrap; }',
    '.gd-badge-blue { background: #2563eb; color: #fff; box-shadow: inset 0 0 0 1px rgba(255,255,255,.28); }',
    '.gd-badge-red { background: #c23b2b; color: #fff; box-shadow: inset 0 0 0 1px rgba(255,255,255,.28); }',
    '.gd-badge-gold { background: #f0c568; color: #3a2a08; }',
    '.gd-seat-play { display: flex; flex-wrap: nowrap; justify-content: center; align-items: center; margin-top: 3px; min-height: 31px; }',
    '.gd-seat-play .pc-card { --w: 24px; }',
    '.gd-seat-play .pc-card + .pc-card { margin-left: -13px; }',
    '.gd-play-cards { display: flex; justify-content: center; flex-wrap: wrap; gap: 3px; max-width: 100%; }',
    '.pc-card.gd-wild { box-shadow: 0 0 0 2px #e8be5a, 0 2px 6px rgba(0,0,0,.35); background: linear-gradient(155deg,#fffdf8 55%,#f6ebd1); }',
    '.pc-card.gd-wild::after { content: "★"; position: absolute; top: calc(var(--w) * 0.56); left: calc(var(--w) * 0.08); font-size: calc(var(--w) * 0.22); color: #b98926; line-height: 1; pointer-events: none; }',
    '.gd-tribute-box { display: flex; flex-direction: column; align-items: center; gap: 6px; max-width: 340px; }',
    '.gd-tribute-box .pc-card { --w: 44px; }',
    '.gd-tribute-title { font-size: 13px; font-weight: 800; color: #f6d27e; }',
    '.gd-tribute-sub { font-size: 12px; color: rgba(255,255,255,.9); line-height: 1.4; }',
    '.gd-timer { width: 100%; max-width: 190px; margin-top: 2px; }',
    '.gd-timer-txt { display: flex; justify-content: center; font-size: 11px; font-weight: 700; color: rgba(255,255,255,.84); margin-bottom: 2px; font-variant-numeric: tabular-nums; }',
    '.gd-timer-track { height: 5px; background: rgba(255,255,255,.2); border-radius: 3px; overflow: hidden; }',
    '.gd-timer-bar { height: 100%; border-radius: 3px; }',
    '.gd-settle { display: flex; flex-direction: column; align-items: center; gap: 6px; max-width: 100%; }',
    '.gd-settle-title { font-size: 14px; font-weight: 800; color: #f6d27e; }',
    '.gd-settle-sub { font-size: 12px; color: rgba(255,255,255,.9); }',
    '.gd-settle-order { display: flex; gap: 6px; justify-content: center; flex-wrap: wrap; font-size: 11.5px; }',
    '.gd-settle-item { background: rgba(0,0,0,.24); padding: 4px 8px; border-radius: 8px; }',
    '.gd-as-btn { margin-left: 6px; border: 1px solid rgba(255,255,255,.45); background: rgba(255,255,255,.16); color: inherit; border-radius: 999px; padding: 1px 8px; font-size: 11px; font-weight: 800; cursor: pointer; }',
    '.ct-status.is-mine .gd-as-btn { border-color: rgba(58,42,8,.45); background: rgba(255,255,255,.38); color: #3a2a08; }',
    '#gdWrap .ct-actions .btn.gd-sort-btn { flex: 0 1 auto; min-width: 72px; font-size: 13px; padding: 0 12px; }',
    '@media (max-width: 560px) {',
    '  .gd-seat-play { min-height: 26px; }',
    '  .gd-seat-play .pc-card { --w: 20px; }',
    '  .gd-seat-play .pc-card + .pc-card { margin-left: -11px; }',
    '  #gdWrap .ct-actions, #gdWrap .ct-actions:empty { min-height: 102px; align-content: flex-start; }',
    '  #gdWrap .ct-actions .btn { flex: 1 1 28%; min-width: 0; padding: 0 8px; }', // five buttons in two rows
    '}',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .gd-meta { gap: 4px; }',
    '  .gd-pill { padding: 1px 6px; font-size: 10.5px; }',
    '  .gd-seat-badge { padding: 0 5px; font-size: 10px; }',
    '  .gd-seat-play { min-height: 22px; margin-top: 0; }',
    '  .gd-seat-play .pc-card { --w: 18px; }',
    '  .gd-seat-play .pc-card + .pc-card { margin-left: -10px; }',
    '  .gd-tribute-box { gap: 3px; padding: 6px 10px; }',
    '  .gd-tribute-box .pc-card { --w: 34px; }',
    '  .gd-settle { gap: 3px; padding: 6px 10px; }',
    '  #gdWrap .ct-actions { gap: 5px; }',
    '  #gdWrap .ct-actions .btn { min-width: 56px; padding: 0 10px; font-size: 13px; }',
    '}'
  ].join('\n');

  function t(key) {
    return typeof window._t === 'function' ? window._t(key) : key;
  }

  function tf(key) {
    var args = Array.prototype.slice.call(arguments, 1);
    if (typeof window._tf === 'function') return window._tf.apply(null, [key].concat(args));
    return String(t(key)).replace(/%s/g, function () { return args.length ? args.shift() : ''; });
  }

  var esc = window.escapeHtml;

  function playerName(idx) {
    if (window.getPlayerName) return window.getPlayerName(idx);
    if (window._players && window._players[idx] && window._players[idx].name) return window._players[idx].name;
    if (window.gamePlayers && window.gamePlayers[idx] && window.gamePlayers[idx].name) return window.gamePlayers[idx].name;
    return tf('gd_player_fallback', idx + 1);
  }

  function seatShortName(idx, selfIdx) {
    return idx === selfIdx ? t('gd_you') : playerName(idx);
  }

  function formatCard(c) {
    if (!c) return '';
    if (c.rank === 'SJ') return t('gd_sj');
    if (c.rank === 'BJ') return t('gd_bj');
    var sym = (window.CardUI && window.CardUI.SUIT_SYMBOL && window.CardUI.SUIT_SYMBOL[c.suit]) || c.suit || '';
    return sym + c.rank;
  }

  function patternName(play) {
    if (!play) return '';
    if (play.type === 'bomb') return play.size + t('gd_bomb_suffix');
    var key = TYPE_KEYS[play.type];
    return key ? t(key) : play.type;
  }

  function getSelectedCards(state, selfIdx) {
    if (selfIdx < 0) return [];
    var hand = (state.hands && state.hands[selfIdx]) || [];
    var cards = [];
    for (var i = 0; i < hand.length; i++) {
      if (hand[i] && selected[hand[i].id]) cards.push(hand[i]);
    }
    return cards;
  }

  function getCandidateInterpretations(state, cards, selfIdx) {
    if (!P || !cards.length) return [];
    var lv = state.levelRank || '2';
    var isFree = !state.lastPlay || state.lastPlay.player === selfIdx;
    var tablePlay = isFree ? null : state.lastPlay.play;
    var all = P.detectAll(cards, lv);
    var legal = tablePlay ? all.filter(function (p) { return P.canBeat(p, tablePlay); }) : all;
    if (!legal.length) return [];
    var def = P.resolvePlay(cards, lv, tablePlay, null);
    legal.sort(P.compareStrengthAsc);
    if (!tablePlay) legal.reverse();
    if (def) {
      legal.sort(function (a, b) {
        var ad = (a.type === def.type && a.rank === def.rank && a.size === def.size) ? 0 : 1;
        var bd = (b.type === def.type && b.rank === def.rank && b.size === def.size) ? 0 : 1;
        return ad - bd;
      });
    }
    return legal;
  }

  function triggerBombShake() {
    if (!table || !table.root || typeof table.root.animate !== 'function') return;
    if (window.Motion && window.Motion.reduced && window.Motion.reduced()) return;
    table.root.animate([
      { transform: 'translateX(0)' },
      { transform: 'translateX(-6px)' },
      { transform: 'translateX(6px)' },
      { transform: 'translateX(-4px)' },
      { transform: 'translateX(4px)' },
      { transform: 'translateX(0)' }
    ], { duration: 280, easing: 'ease-in-out' });
  }

  function renderMetaHtml(s, selfIdx) {
    var lv = s.levelRank || '2';
    var ranks = s.teamLevelRanks || ['2', '2'];
    var activeTeam = s.activeTeam != null ? s.activeTeam : 0;
    var roundLabel = s.gdLength === 'A'
      ? tf('gd_round_n', s.currentRound || 1)
      : tf('gd_round_of', s.currentRound || 1, s.gdLength || 4);
    var myTeam = selfIdx >= 0 ? (selfIdx % 2) : 0;
    var oppTeam = 1 - myTeam;
    var ourName = selfIdx >= 0 ? t('gd_our_team') : t('gd_team_a');
    var oppName = selfIdx >= 0 ? t('gd_opp_team') : t('gd_team_b');

    return '<div class="gd-meta">' +
      '<span class="gd-pill">' + esc(roundLabel) + '</span>' +
      '<span class="gd-pill">' + esc(tf('gd_current_level', lv)) + '</span>' +
      '<span class="gd-pill gd-pill-wild">♥' + esc(lv) + ' ' + esc(t('gd_wild_label')) + '</span>' +
      '<span class="gd-pill gd-lv' + (activeTeam === myTeam ? ' is-active' : '') + '"><span class="gd-lv-dot is-blue"></span>' + esc(ourName) + ': ' + esc(ranks[myTeam]) + '</span>' +
      '<span class="gd-pill gd-lv' + (activeTeam === oppTeam ? ' is-active' : '') + '"><span class="gd-lv-dot is-red"></span>' + esc(oppName) + ': ' + esc(ranks[oppTeam]) + '</span>' +
    '</div>';
  }

  function renderRoundSettlement(s, selfIdx, isMatchEnd) {
    var rr = s.roundResult || {};
    var myTeam = selfIdx >= 0 ? (selfIdx % 2) : 0;
    var winTeam = rr.winningTeam != null ? rr.winningTeam : (s.winner === -2 ? 0 : 1);
    var title = isMatchEnd ? t('gd_match_end_title') : tf('gd_round_end_title', s.currentRound || 1);
    var deltaStr = rr.delta ? (' (+' + rr.delta + ')') : '';
    var winTeamName = selfIdx >= 0
      ? (winTeam === myTeam ? t('gd_our_team') : t('gd_opp_team'))
      : (winTeam === 0 ? t('gd_team_a') : t('gd_team_b'));
    var winLabel = winTeamName + ' ' + t('gd_round_won') + deltaStr;
    var ranks = s.teamLevelRanks || ['2', '2'];
    var ourLabel = selfIdx >= 0 ? t('gd_our_team') : t('gd_team_a');
    var oppLabel = selfIdx >= 0 ? t('gd_opp_team') : t('gd_team_b');

    var html = '<div class="ct-panel gd-settle">' +
      '<div class="gd-settle-title">' + esc(title) + '</div>' +
      '<div class="gd-settle-sub">' + esc(winLabel) + ' · ' + esc(ourLabel) + ' ' + esc(ranks[myTeam]) + ' : ' + esc(oppLabel) + ' ' + esc(ranks[1 - myTeam]) + '</div>';

    if (Array.isArray(rr.finishOrder) && rr.finishOrder.length === 4) {
      html += '<div class="gd-settle-order">';
      for (var i = 0; i < 4; i++) {
        var seat = rr.finishOrder[i];
        html += '<div class="gd-settle-item">' +
          '<span style="color:#f6d27e;font-weight:700;">' + esc(t(FINISH_KEYS[i])) + '</span> ' +
          esc(seatShortName(seat, selfIdx)) +
        '</div>';
      }
      html += '</div>';
    }
    return html + '</div>';
  }

  function renderSeats(s, selfIdx, winner) {
    window.CardTable.me(table, selfIdx);
    var lv = s.levelRank || '2';
    var myTeam = selfIdx >= 0 ? (selfIdx % 2) : 0;
    var order = window.CardTable.order(4, selfIdx);
    window.CardTable.seats(table, order.map(function (i) {
      var hand = (s.hands && s.hands[i]) || [];
      var count = hand.length;
      var isPendingReturn = s.phase === 'returnTribute' && Array.isArray(s.pendingTribute) &&
        s.pendingTribute.some(function (tEntry) { return tEntry.to === i && !tEntry.back; });
      var isActive = ((s.phase === 'playing' && s.currentPlayer === i) || isPendingReturn) &&
        s.winner == null && winner == null;
      var finPos = Array.isArray(s.finishedOrder) ? s.finishedOrder.indexOf(i) : -1;
      var sameTeam = (i % 2) === myTeam;
      var teamText = selfIdx >= 0
        ? (i === (selfIdx + 2) % 4 ? t('gd_partner_badge') : t('gd_opp_team'))
        : (sameTeam ? t('gd_team_a') : t('gd_team_b'));

      var badges = '<div class="gd-seat-badges">' +
        '<span class="gd-seat-badge ' + (sameTeam ? 'gd-badge-blue' : 'gd-badge-red') + '">' + esc(teamText) + '</span>';
      if (finPos >= 0 && FINISH_KEYS[finPos]) {
        badges += '<span class="gd-seat-badge gd-badge-gold">' + esc(t(FINISH_KEYS[finPos])) + '</span>';
      }
      badges += '</div>';

      var sp = s.seatPlays && s.seatPlays[i];
      var tag = '';
      var tagKind = '';
      var playHtml = '';
      if (s.phase === 'playing' && sp) {
        if (sp.pass) {
          tag = t('gd_passed_badge');
        } else if (Array.isArray(sp.cards) && sp.cards.length && !(s.lastPlay && s.lastPlay.player === i)) { // the latest play is already in the middle
          playHtml = '<div class="gd-seat-play">';
          for (var c = 0; c < sp.cards.length; c++) {
            var sc = sp.cards[c];
            playHtml += window.CardUI.render(sc, {
              size: 'sm',
              className: P && P.isWild(sc, lv) ? 'gd-wild' : '',
            });
          }
          playHtml += '</div>';
        }
      }

      return {
        index: i,
        count: count,
        low: 5,
        active: isActive,
        sub: badges + playHtml,
        tag: tag,
        tagKind: tagKind,
      };
    }));
  }

  function startTimer(totalSec, deadlineTs) {
    if (window._gdTimer) { clearInterval(window._gdTimer); window._gdTimer = null; }
    if (!(totalSec > 0 && deadlineTs)) return;
    var totMs = totalSec * 1000;
    var dl = _localDeadline;
    window._gdTimer = setInterval(function () {
      var txt = document.getElementById('gdTimeTxt');
      var bar = document.getElementById('gdTimeBar');
      if (!txt || !bar || !txt.isConnected) { clearInterval(window._gdTimer); window._gdTimer = null; return; }
      var left = Math.max(0, Math.min(1, (dl - Date.now()) / totMs));
      txt.textContent = tf('gd_time_left', Math.ceil(left * totalSec));
      bar.style.width = (left * 100) + '%';
      bar.style.background = left > 0.3 ? '#7bc694' : (left > 0.15 ? '#f39c12' : '#e74c3c');
      if (window.Motion && window.Motion.urgentTick) window.Motion.urgentTick(txt, left * totalSec);
      if (left <= 0) { clearInterval(window._gdTimer); window._gdTimer = null; }
    }, 250);
  }

  function renderPlayArea(s, selfIdx, winner) {
    var lv = s.levelRank || '2';
    var parts = [renderMetaHtml(s, selfIdx)];
    var playKey = '';
    var playFrom = -1;

    if (s.phase === 'roundEnd' && s.roundResult) {
      parts.push(renderRoundSettlement(s, selfIdx, false));
    } else if (s.phase === 'matchEnd' || s.winner != null || winner != null) {
      parts.push(renderRoundSettlement(s, selfIdx, true));
    } else if (s.phase === 'returnTribute') {
      var myPending = selfIdx >= 0 && Array.isArray(s.pendingTribute) &&
        s.pendingTribute.find(function (tEntry) { return tEntry.to === selfIdx && !tEntry.back; });
      if (myPending) {
        parts.push(
          '<div class="ct-panel gd-tribute-box">' +
            '<div class="gd-tribute-title">' + esc(t('gd_return_title')) + '</div>' +
            '<div class="gd-tribute-sub">' + esc(tf('gd_return_prompt', seatShortName(myPending.from, selfIdx), formatCard(myPending.card))) + '</div>' +
            (myPending.card ? window.CardUI.render(myPending.card, { size: 'sm', className: P && P.isWild(myPending.card, lv) ? 'gd-wild' : '' }) : '') +
          '</div>'
        );
      } else {
        parts.push('<div class="ct-empty">' + esc(t('gd_waiting_return')) + '</div>');
      }
    } else {
      if (s.lastPlay && s.lastPlay.cards && s.lastPlay.cards.length) {
        playFrom = s.lastPlay.player;
        playKey = playFrom + ':' + s.lastPlay.cards.map(function (c) { return c.id; }).join(',');
        var who = seatShortName(playFrom, selfIdx);
        var pType = s.lastPlay.play ? patternName(s.lastPlay.play) : '';
        var cHtml = '<div class="gd-play-cards">';
        for (var i = 0; i < s.lastPlay.cards.length; i++) {
          var cardObj = s.lastPlay.cards[i];
          cHtml += window.CardUI.render(cardObj, {
            size: 'sm',
            className: P && P.isWild(cardObj, lv) ? 'gd-wild' : '',
          });
        }
        cHtml += '</div>';
        parts.push(
          '<div class="ct-play">' +
            '<div class="ct-label">' + esc(who) + ' ' + esc(t('gd_played')) + ' ' + esc(pType) + '</div>' +
            cHtml +
          '</div>'
        );
      } else {
        var leadTxt = s.currentPlayer === selfIdx ? t('gd_your_lead') : tf('gd_seat_lead', playerName(s.currentPlayer));
        parts.push('<div class="ct-empty">' + esc(leadTxt) + '</div>');
      }
    }

    var totalSec = 0;
    var deadlineTs = 0;
    var msLeft = 0;
    if ((s.phase === 'playing' || s.phase === 'returnTribute') && s.turnTime > 0 && s.currentTurnDeadline && s.winner == null && winner == null) {
      totalSec = s.turnTime;
      deadlineTs = s.currentTurnDeadline;
      msLeft = typeof s.turnMsLeft === 'number' ? s.turnMsLeft : totalSec * 1000;
    } else if (s.phase === 'roundEnd' && s.roundEndDeadline && s.winner == null && winner == null) {
      totalSec = 8;
      deadlineTs = s.roundEndDeadline;
      msLeft = typeof s.roundEndMsLeft === 'number' ? s.roundEndMsLeft : 8000;
    }

    if (totalSec > 0 && deadlineTs) {
      if (_deadlineKey !== deadlineTs) {
        _deadlineKey = deadlineTs;
        _localDeadline = Date.now() + msLeft;
      }
      var pct = Math.max(0, Math.min(1, (_localDeadline - Date.now()) / (totalSec * 1000)));
      var barColor = pct > 0.3 ? '#7bc694' : (pct > 0.15 ? '#f39c12' : '#e74c3c');
      parts.push(
        '<div class="gd-timer">' +
          '<div class="gd-timer-txt"><span id="gdTimeTxt">' + esc(tf('gd_time_left', Math.ceil(pct * totalSec))) + '</span></div>' +
          '<div class="gd-timer-track"><div id="gdTimeBar" class="gd-timer-bar" style="width:' + (pct * 100) + '%;background:' + barColor + ';"></div></div>' +
        '</div>'
      );
    }

    var pendSig = Array.isArray(s.pendingTribute)
      ? s.pendingTribute.map(function (p) { return p.from + '>' + p.to + ':' + (p.back ? p.back.id : ''); }).join(',')
      : '';
    var centerSig = [
      s.phase, s.currentRound, s.gdLength, lv, (s.teamLevelRanks || []).join(','), s.activeTeam,
      s.winner, winner, s.currentPlayer, playKey, pendSig, totalSec ? deadlineTs : '',
      s.roundResult ? 1 : 0, selfIdx
    ].join('|');

    var isNewPlay = _lastPlayKey !== null && playKey && playKey !== _lastPlayKey;
    _lastPlayKey = playKey;

    if (centerSig !== _lastCenterSig) {
      _lastCenterSig = centerSig;
      if (window.CardTable.setHtml(table.center, parts.join(''))) {
        var flyEl = playKey ? table.center.querySelector('.ct-play .gd-play-cards') : null;
        if (isNewPlay) window.CardTable.flyIn(table, flyEl, playKey, playFrom, { cards: s.lastPlay.cards });
        else window.CardTable.keepFlying(table, flyEl, playKey);
        startTimer(totalSec, deadlineTs);
      }
    }
  }

  function renderHand(s, selfIdx, winner) {
    if (selfIdx < 0) {
      _lastHandLen = 0;
      selected = {};
      window.CardTable.hand(table, []);
      return;
    }
    var rawHand = (s.hands && s.hands[selfIdx]) || [];
    var inHand = {};
    rawHand.forEach(function (c) { if (c && c.id) inHand[c.id] = true; });
    Object.keys(selected).forEach(function (id) { if (!inHand[id]) delete selected[id]; });

    if (rawHand.length === 0 || rawHand.some(function (c) { return !c; })) {
      _lastHandLen = 0;
      window.CardTable.hand(table, []);
      return;
    }

    var lv = s.levelRank || '2';
    var hand = P.sortCards(rawHand.slice(), lv, _sortBySuit);
    var myTurn = s.currentPlayer === selfIdx && s.phase === 'playing' && winner == null && s.winner == null;
    var myReturn = s.phase === 'returnTribute' && Array.isArray(s.pendingTribute) &&
      s.pendingTribute.some(function (tEntry) { return tEntry.to === selfIdx && !tEntry.back; });
    var canSelect = myTurn || myReturn;
    if (!canSelect) selected = {};
    var hasAllowedReturn = myReturn && hand.some(function (c) { return P.isNaturalReturnAllowed(c); });

    var deal = hand.length > _lastHandLen + 3;
    _lastHandLen = hand.length;

    window.CardTable.hand(table, hand, {
      deal: deal,
      cardOpts: function (c) {
        var wild = P.isWild(c, lv);
        var disabled = myReturn && hasAllowedReturn && !P.isNaturalReturnAllowed(c);
        return {
          selected: !!selected[c.id],
          disabled: disabled,
          className: (canSelect && !disabled ? 'pc-selectable gd-card' : 'gd-card') + (wild ? ' gd-wild' : ''),
        };
      },
    });
  }

  function renderActions(s, selfIdx, winner) {
    if (!table) return;
    if (selfIdx < 0 || winner != null || s.winner != null) {
      window.CardTable.setHtml(table.actions, '');
      return;
    }
    var html = '';
    var sortLabel = _sortBySuit ? t('gd_sort_rank') : t('gd_sort_suit');
    var sortBtn = '<button type="button" class="btn gd-sort-btn" onclick="window._gdToggleSort()">' + esc(sortLabel) + '</button>';

    if (s.phase === 'returnTribute') {
      var myReturn = Array.isArray(s.pendingTribute) &&
        s.pendingTribute.some(function (tEntry) { return tEntry.to === selfIdx && !tEntry.back; });
      if (myReturn) {
        var retCards = getSelectedCards(s, selfIdx);
        var retValid = retCards.length === 1 && (!(s.hands[selfIdx] || []).some(function (c) { return P.isNaturalReturnAllowed(c); }) || P.isNaturalReturnAllowed(retCards[0]));
        html += '<button class="btn ct-primary" ' + (retValid ? '' : 'disabled ') + 'onclick="window._gdReturnTribute()">' + esc(t('gd_return_btn')) + '</button>';
      }
      html += sortBtn;
    } else if (s.phase === 'playing') {
      if (s.currentPlayer === selfIdx) {
        var isFree = !s.lastPlay || s.lastPlay.player === selfIdx;
        var selCards = getSelectedCards(s, selfIdx);
        var canPlay = selCards.length > 0 && getCandidateInterpretations(s, selCards, selfIdx).length > 0;
        var hasSel = selCards.length > 0;
        html += '<button id="gdPlayBtn" class="btn ct-primary" ' + (canPlay ? '' : 'disabled ') + 'onclick="window._gdPlay()">' + esc(t('gd_play')) + '</button>';
        html += '<button id="gdResetBtn" class="btn" ' + (hasSel ? '' : 'disabled ') + 'onclick="window._gdReset()">' + esc(t('gd_reset')) + '</button>';
        html += '<button class="btn" onclick="window._gdHint()">' + gIcon('bulb') + ' ' + esc(t('gd_hint')) + '</button>';
        if (!isFree) {
          html += '<button class="btn" onclick="window._gdPass()">' + esc(t('gd_pass')) + '</button>';
        }
      }
      html += sortBtn;
    } else if (s.phase === 'roundEnd') {
      var cr = Array.isArray(s.continueReady) ? s.continueReady : [];
      var gdReady = 0;
      for (var gi = 0; gi < 4; gi++) {
        if (cr[gi]) gdReady++;
      }
      if (cr[selfIdx]) {
        html = '<button class="btn" disabled>' + esc(tf('gd_waiting_ready', gdReady)) + '</button>';
      } else {
        html = '<button class="btn ct-primary" onclick="window._gdNextRound()">' + esc(t('gd_next_round')) + '</button>';
      }
    }
    window.CardTable.setHtml(table.actions, html);
  }

  function updateStatus(s, selfIdx, winner) {
    if (!table || !s || !s.hands) return;
    if (s.phase === 'roundEnd' || s.phase === 'matchEnd' || s.winner != null || winner != null) {
      var rr = s.roundResult || {};
      var myTeam = selfIdx >= 0 ? (selfIdx % 2) : 0;
      var winTeam = rr.winningTeam != null ? rr.winningTeam : (s.winner === -2 ? 0 : 1);
      var winTeamName = selfIdx >= 0
        ? (winTeam === myTeam ? t('gd_our_team') : t('gd_opp_team'))
        : (winTeam === 0 ? t('gd_team_a') : t('gd_team_b'));
      window.CardTable.status(table, esc(winTeamName + ' ' + t('gd_round_won')), selfIdx >= 0 && winTeam === myTeam);
      return;
    }
    if (selfIdx < 0) {
      var specHtml = s.phase === 'returnTribute' ? esc(t('gd_waiting_return')) : window.CardTable.turnText(s, -1);
      window.CardTable.status(table, specHtml, false);
      return;
    }

    var cards = getSelectedCards(s, selfIdx);
    if (s.phase === 'returnTribute') {
      var myPending = Array.isArray(s.pendingTribute) &&
        s.pendingTribute.find(function (tEntry) { return tEntry.to === selfIdx && !tEntry.back; });
      if (!myPending) {
        window.CardTable.status(table, esc(t('gd_waiting_return')), false);
        return;
      }
      if (!cards.length) {
        window.CardTable.status(table, esc(t('gd_return_title')), true);
        return;
      }
      var hand = s.hands[selfIdx] || [];
      var hasAllowed = hand.some(function (c) { return P.isNaturalReturnAllowed(c); });
      var retHtml = '';
      if (cards.length > 1) {
        retHtml = '<span class="bad">' + esc(t('gd_return_one_only')) + '</span>';
      } else if (hasAllowed && !P.isNaturalReturnAllowed(cards[0])) {
        retHtml = '<span class="bad">' + esc(t('gd_return_too_high_hint')) + '</span>';
      } else {
        retHtml = '<span class="ok">✓ ' + esc(formatCard(cards[0])) + '</span>';
      }
      window.CardTable.status(table, retHtml, true);
      return;
    }

    var mine = s.currentPlayer === selfIdx;
    if (!cards.length || !P || s.phase !== 'playing') {
      _asIndex = 0;
      _asKey = '';
      window.CardTable.status(table, window.CardTable.turnText(s, selfIdx), mine);
      return;
    }

    var key = cards.map(function (c) { return c.id; }).sort().join(',');
    if (key !== _asKey) {
      _asKey = key;
      _asIndex = 0;
    }

    var lv = s.levelRank || '2';
    var isFree = !s.lastPlay || s.lastPlay.player === selfIdx;
    var cands = getCandidateInterpretations(s, cards, selfIdx);
    var html = '';
    if (!cands.length) {
      var anyAll = !isFree && P.detectAll(cards, lv);
      if (anyAll && anyAll.length) {
        html = esc(patternName(anyAll[0])) + ' <span class="bad">' + esc(t('gd_cannot_beat')) + '</span>';
      } else {
        html = '<span class="bad">' + esc(t('gd_invalid_type')) + '</span>';
      }
    } else {
      if (_asIndex >= cands.length) _asIndex = 0;
      var chosen = cands[_asIndex];
      var pName = patternName(chosen) + (chosen.rankStr ? ' (' + chosen.rankStr + ')' : '');
      var switchBtn = cands.length > 1
        ? '<button type="button" class="gd-as-btn" onclick="window._gdCycleAs()">' + esc(t('gd_switch_type')) + '</button>'
        : '';
      var statusText = isFree ? t('gd_free_play') : t('gd_can_beat');
      html = esc(pName) + ' <span class="ok">✓ ' + esc(statusText) + '</span>' + switchBtn;
    }
    window.CardTable.status(table, html, mine);
  }

  function syncHandDomSelection() {
    if (!table || !table.handEl) return;
    table.handEl.querySelectorAll('.gd-card[data-id]').forEach(function (el) {
      el.classList.toggle('is-selected', !!selected[el.dataset.id]);
    });
    window.CardTable.refreshHand(table);
  }

  function resultTable(state, r) {
    var winTeam = r.winner === -2 ? 0 : 1;
    var myTeam = r.me % 2;
    var ranks = state.teamLevelRanks || ['2', '2'];
    var rr = state.roundResult || {};
    var order = Array.isArray(rr.finishOrder) ? rr.finishOrder : [];
    var finishKeys = ['gd_rank_1', 'gd_rank_2', 'gd_rank_3', 'gd_rank_4'];
    var h = '<div class="res-camp">' + r.esc(r.t(winTeam === myTeam ? 'gd_win_our_team' : 'gd_win_opp_team')) + '</div>';
    h += '<div style="font-size:13px;margin:6px 0 8px;">' +
      r.esc(r.t('gd_our_team')) + ': <b>' + r.esc(ranks[myTeam]) + '</b> · ' +
      r.esc(r.t('gd_opp_team')) + ': <b>' + r.esc(ranks[1 - myTeam]) + '</b></div>';
    if (order.length === 4) {
      h += '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th>' + r.esc(r.t('gd_tbl_finish')) + '</th><th class="pdk-name">' + r.esc(r.t('gd_tbl_player')) + '</th><th>' + r.esc(r.t('gd_tbl_team')) + '</th></tr></thead><tbody>';
      order.forEach(function(seat, pos) {
        var teamLbl = (seat % 2 === myTeam) ? r.t('gd_our_team') : r.t('gd_opp_team');
        h += '<tr' + (seat === r.me ? ' class="me"' : '') + '><td>' + r.esc(r.t(finishKeys[pos])) + '</td>' + r.nameCell(seat, seat % 2 === winTeam) + '<td>' + r.esc(teamLbl) + '</td></tr>';
      });
      h += '</tbody></table></div>';
    }
    return h;
  }

  // -2 / -3: the team of seats 0 and 2 / of seats 1 and 3
  function result(state, r) {
    var won = Array.isArray(state.winners) ? state.winners.indexOf(r.me) >= 0 : r.me % 2 === (r.winner === -2 ? 0 : 1);
    return { outcome: won ? 'win' : 'lose', html: resultTable(state, r) };
  }

  window.gameRenderers.set('guandan', {
    result: result,
    init: function (container) {
      if (window._gdTimer) { clearInterval(window._gdTimer); window._gdTimer = null; }
      window.injectStylesOnce('gd-styles', STYLES);
      selected = {};
      _asIndex = 0;
      _asKey = '';
      _hintIndex = -1;
      _hintKey = '';
      _lastHandLen = 0;
      _lastTributeKey = '';
      _deadlineKey = null;
      _localDeadline = 0;
      _lastSelfIdx = -1;
      _lastPlayKey = null;
      _lastCenterSig = null;
      _prevPlayState = null;

      table = window.CardTable.mount(container, { theme: 'cobalt', id: 'gdWrap', keepActions: true });

      if (table && table.handEl) {
        table.handEl.addEventListener('click', function (ev) {
          var s = window._gdState;
          if (!s || s.phase !== 'returnTribute') return;
          var cardEl = ev.target && ev.target.closest ? ev.target.closest('.gd-card.is-disabled') : null;
          if (cardEl) showToast(t('gd_return_too_high_hint'));
        });

        if (window.CardUI && window.CardUI.swipeSelect) {
          window.CardUI.swipeSelect(table.handEl, {
            cardSelector: '.gd-card.pc-selectable',
            allowSwipe: function () {
              var s = window._gdState;
              return !(s && s.phase === 'returnTribute');
            },
            isSelected: function (el) {
              var id = el && el.dataset ? el.dataset.id : '';
              return !!(id && selected[id]);
            },
            setSelected: function (el, on) {
              var id = el && el.dataset ? el.dataset.id : '';
              if (!id) return;
              var s = window._gdState;
              if (s && s.phase === 'returnTribute' && on) {
                selected = {};
                if (table && table.handEl) {
                  table.handEl.querySelectorAll('.gd-card.is-selected').forEach(function (node) {
                    node.classList.remove('is-selected');
                  });
                }
              }
              if (on) selected[id] = true;
              else delete selected[id];
              el.classList.toggle('is-selected', !!on);
            },
            onChange: function () {
              var s = window._gdState;
              if (s) {
                updateStatus(s, _lastSelfIdx, s.winner);
                renderActions(s, _lastSelfIdx, s.winner);
              }
            },
          });
        }
      }
    },

    render: function (state, container, playerIndex, winner) {
      if (!state || !state.hands) return;
      if (!table || (container && !container.contains(table.root))) this.init(container);
      var selfIdx = (typeof playerIndex === 'number' && playerIndex >= 0) ? playerIndex : -1;
      window._gdState = state;
      window._gdSelf = selfIdx;
      _lastSelfIdx = selfIdx;
      var s = state;

      // Tribute event toast once per round
      var tribKey = JSON.stringify({ r: s.currentRound, res: !!s.tributeResisted, t: s.lastTribute });
      if (tribKey !== _lastTributeKey) {
        var hadPrev = _lastTributeKey !== '';
        _lastTributeKey = tribKey;
        if (s.tributeResisted && s.currentRound > 1) {
          showToast(t('gd_toast_resist'));
        } else if (Array.isArray(s.lastTribute) && s.lastTribute.length > 0 && (hadPrev || s.phase === 'playing')) {
          var msgs = s.lastTribute.map(function (tr) {
            return tf('gd_toast_tribute_item', seatShortName(tr.from, selfIdx), formatCard(tr.card), seatShortName(tr.to, selfIdx), formatCard(tr.back));
          });
          showToast(msgs.join(' · '));
        }
      }

      var curPlayKey = (s.lastPlay && s.lastPlay.cards && s.lastPlay.cards.length)
        ? (s.lastPlay.player + ':' + s.lastPlay.cards.map(function (c) { return c.id; }).join(','))
        : '';
      if (_prevPlayState && curPlayKey && curPlayKey !== _prevPlayState.playKey) {
        var pt = s.lastPlay.play && s.lastPlay.play.type;
        var isBomb = pt === 'bomb' || pt === 'straightFlush' || pt === 'jokerBomb';
        if (isBomb) {
          if (window.GNSfx) window.GNSfx.play('hit');
          if (window.GNHaptics) window.GNHaptics.play('card');
          triggerBombShake();
        } else {
          if (window.GNSfx) window.GNSfx.play('whoosh');
          if (window.GNHaptics && s.lastPlay.player !== selfIdx) window.GNHaptics.play('card');
        }
      }
      _prevPlayState = { playKey: curPlayKey };

      renderSeats(s, selfIdx, winner);
      renderPlayArea(s, selfIdx, winner);
      renderHand(s, selfIdx, winner);
      renderActions(s, selfIdx, winner);
      updateStatus(s, selfIdx, winner);
    },
  });

  window._gdCycleAs = function () {
    var s = window._gdState;
    if (!s || _lastSelfIdx < 0) return;
    var cards = getSelectedCards(s, _lastSelfIdx);
    var cands = getCandidateInterpretations(s, cards, _lastSelfIdx);
    if (cands.length <= 1) return;
    _asIndex = (_asIndex + 1) % cands.length;
    updateStatus(s, _lastSelfIdx, s.winner);
  };

  window._gdToggleSort = function () {
    _sortBySuit = !_sortBySuit;
    var s = window._gdState;
    if (s && _lastSelfIdx >= 0) {
      renderHand(s, _lastSelfIdx, s.winner);
      renderActions(s, _lastSelfIdx, s.winner);
    }
  };

  window._gdReset = function () {
    selected = {};
    _asIndex = 0;
    _asKey = '';
    _hintIndex = -1;
    _hintKey = '';
    syncHandDomSelection();
    var s = window._gdState;
    if (s) {
      updateStatus(s, _lastSelfIdx, s.winner);
      renderActions(s, _lastSelfIdx, s.winner);
    }
  };

  window._gdHint = function () {
    var s = window._gdState;
    if (!s || _lastSelfIdx < 0) return;
    var hand = (s.hands && s.hands[_lastSelfIdx]) || [];
    var isFree = !s.lastPlay || s.lastPlay.player === _lastSelfIdx;
    var tablePlay = isFree ? null : s.lastPlay.play;
    var plays = P.enumerate(hand, s.levelRank || '2', tablePlay);
    if (!plays.length) {
      showToast(t('gd_no_legal_play'));
      return;
    }
    var key = plays.map(function (p) {
      return p.cards.map(function (c) { return c.id; }).join(',') + ':' + p.play.type + ':' + p.play.rank;
    }).join('|');
    if (key !== _hintKey) {
      _hintKey = key;
      _hintIndex = 0;
    } else {
      _hintIndex = (_hintIndex + 1) % plays.length;
    }
    selected = {};
    var pick = plays[_hintIndex].cards;
    for (var i = 0; i < pick.length; i++) selected[pick[i].id] = true;
    _asKey = '';
    _asIndex = 0;
    syncHandDomSelection();
    updateStatus(s, _lastSelfIdx, s.winner);
    renderActions(s, _lastSelfIdx, s.winner);
  };

  window._gdPlay = function () {
    var s = window._gdState;
    var ids = Object.keys(selected);
    if (!ids.length) {
      showToast(t('gd_select_cards_first'));
      return;
    }
    var move = { cards: ids };
    if (s && _lastSelfIdx >= 0) {
      var cards = getSelectedCards(s, _lastSelfIdx);
      var cands = getCandidateInterpretations(s, cards, _lastSelfIdx);
      if (cands.length > 1 && _asIndex > 0 && cands[_asIndex]) {
        move.as = { type: cands[_asIndex].type, rank: cands[_asIndex].rank };
      }
    }
    selected = {};
    _asIndex = 0;
    _asKey = '';
    _hintIndex = -1;
    _hintKey = '';
    window.makeGameMove(move);
  };

  window._gdPass = function () {
    selected = {};
    _asIndex = 0;
    _asKey = '';
    _hintIndex = -1;
    _hintKey = '';
    window.makeGameMove({ cards: [] });
  };

  window._gdReturnTribute = function () {
    var ids = Object.keys(selected);
    if (ids.length !== 1) {
      showToast(t('gd_select_return_card'));
      return;
    }
    var cardId = ids[0];
    selected = {};
    window.makeGameMove({ returnCard: cardId });
  };

  window._gdNextRound = function () {
    selected = {};
    _hintIndex = -1;
    _hintKey = '';
    window.makeGameMove({ action: 'next_round' });
  };

  function showToast(msg) {
    if (window.showToast) window.showToast(msg);
  }
})();
