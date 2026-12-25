// public/js/renderers/paodekuai.js
(function () {
  window.gameRenderers = window.gameRenderers || new Map();

  var P = window.PaodekuaiPatterns;
  function gIcon(name) { return window.GameIcons ? window.GameIcons.svg(name) : ''; }
  var selected = {};
  var table = null;
  var _prevState = null;
  var _hintIndex = -1;
  var _hintKey = '';
  var _lastHandLen = 0;
  var _deadlineKey = null;
  var _localDeadline = 0;
  var _lastSelfIdx = -1;
  var _lastPlayKey = null;
  var _lastCenterSig = null;

  var TYPE_KEYS = {
    single: 'pdk_single',
    pair: 'pdk_pair',
    pairs: 'pdk_pairs',
    triple: 'pdk_triple',
    plane: 'pdk_plane',
    straight: 'pdk_straight',
    bomb: 'pdk_bomb',
  };

  var STYLES = [
    '.pdk-meta { display: flex; align-items: center; justify-content: center; gap: 6px; flex-wrap: wrap; }',
    '.pdk-pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 9px; border-radius: 999px; background: rgba(0,0,0,.28); box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); font-size: 11.5px; font-weight: 700; color: rgba(255,255,255,.92); font-variant-numeric: tabular-nums; }',
    '.pdk-pill-warn { background: #c23b2b; color: #fff; box-shadow: none; }',
    '.pdk-pill-score .pos { color: #a6e3bd; }',
    '.pdk-pill-score .neg { color: #ffb3a6; }',
    '.pdk-hint-line { font-size: 12px; font-weight: 700; color: #f3e6c8; }',
    '.pdk-warn-hint { font-size: 11.5px; font-weight: 700; color: #ffd2cc; }',
    '.pdk-timer { width: 100%; max-width: 200px; margin-top: 2px; }',
    '.pdk-timer-txt { display: flex; justify-content: center; font-size: 11px; font-weight: 700; color: rgba(255,255,255,.82); margin-bottom: 2px; font-variant-numeric: tabular-nums; }',
    '.pdk-timer-track { height: 6px; background: rgba(255,255,255,.2); border-radius: 3px; overflow: hidden; }',
    '.pdk-timer-bar { height: 100%; border-radius: 3px; transition: width 0.25s linear; }',
    '.pdk-settle { display: flex; flex-direction: column; align-items: center; gap: 6px; max-width: 100%; }',
    '.pdk-settle-title { font-size: 14px; font-weight: 800; color: #f6d27e; }',
    '.pdk-settle-sub { font-size: 12px; color: rgba(255,255,255,.88); }',
    '.pdk-settle-grid { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; font-size: 12px; }',
    '.pdk-settle-item { background: rgba(0,0,0,.24); padding: 5px 10px; border-radius: 10px; text-align: center; font-variant-numeric: tabular-nums; }',
    '.pdk-settle-item.is-me { box-shadow: inset 0 0 0 1px rgba(240,197,104,.55); }',
    '.pdk-must-lock { filter: brightness(.78); }',
    '@media (max-width: 560px) and (orientation: portrait) {',
    '  #pdkWrap .ct-actions { flex-wrap: nowrap; gap: 8px; }', // four buttons in one row
    '  #pdkWrap .ct-actions .btn { flex: 1 1 0; min-width: 0; max-width: 150px; padding: 0 4px; white-space: nowrap; }',
    '}',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .pdk-meta { gap: 4px; }',
    '  .pdk-pill { padding: 1px 7px; font-size: 10.5px; }',
    '  .pdk-hint-line, .pdk-warn-hint { font-size: 10.5px; }',
    '  .pdk-settle { gap: 3px; }',
    '  .pdk-settle-item { padding: 3px 8px; font-size: 11px; }',
    '  #pdkWrap .ct-actions { gap: 6px; }',
    '  #pdkWrap .ct-actions .btn { min-width: 66px; padding: 0 12px; }',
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
    return tf('pdk_player_fallback', idx + 1);
  }

  function formatCardId(id) {
    if (!id) return '';
    var suit = id.slice(-1);
    var rank = id.slice(0, -1);
    var sym = (window.CardUI && window.CardUI.SUIT_SYMBOL && window.CardUI.SUIT_SYMBOL[suit]) || suit;
    return sym + rank;
  }

  function patternName(play) {
    if (!play) return '';
    var key = TYPE_KEYS[play.type];
    return key ? t(key) : play.type;
  }

  function getLegalPlays(s, selfIdx) {
    if (!P || !s || !s.hands || selfIdx < 0) return [];
    var hand = s.hands[selfIdx] || [];
    if (!hand.length || hand.some(function (c) { return !c; })) return [];
    var n = s.hands.length;
    var isFree = !s.lastPlay || s.lastPlay.player === selfIdx;
    var tablePlay = isFree ? null : s.lastPlay.play;
    var next = s.hands[(selfIdx + 1) % n];
    return P.enumerate(hand, tablePlay, {
      mustInclude: isFree && s.firstCard ? s.firstCard : null,
      nextOneCard: Array.isArray(next) && next.length === 1,
    });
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
    var roundStr = tf('pdk_round_of', s.currentRound || 1, s.totalRounds || 3);
    var ruleStr = s.mustBeat !== false ? t('pdk_rule_must') : t('pdk_rule_free');
    var html = '<div class="pdk-meta">' +
      '<span class="pdk-pill">' + esc(roundStr) + '</span>' +
      '<span class="pdk-pill">' + esc(ruleStr) + '</span>';
    var n = s.hands ? s.hands.length : 0;
    for (var i = 0; i < n; i++) {
      var nm = i === selfIdx ? t('pdk_you') : playerName(i);
      var tot = (s.cumulativeScore && s.cumulativeScore[i]) || 0;
      var rsc = (s.roundScores && s.roundScores[i]) || 0;
      var totStr = tot > 0 ? '+' + tot : String(tot);
      var rscHtml = rsc ? ' <span class="' + (rsc > 0 ? 'pos' : 'neg') + '">(' + (rsc > 0 ? '+' + rsc : rsc) + ')</span>' : '';
      html += '<span class="pdk-pill pdk-pill-score">' + esc(nm) + ': ' + esc(totStr) + rscHtml + '</span>';
    }
    if (selfIdx >= 0 && s.oneCard && s.oneCard[selfIdx] && s.phase === 'playing') {
      html += '<span class="pdk-pill pdk-pill-warn">' + esc(t('pdk_last_card')) + '</span>';
    }
    return html + '</div>';
  }

  function renderRoundSettlement(s, selfIdx, isMatchEnd) {
    var rr = s.roundResult;
    var title = isMatchEnd ? t('pdk_match_end_title') : tf('pdk_round_end_title', s.currentRound || 1);
    var html = '<div class="ct-panel pdk-settle"><div class="pdk-settle-title">' + esc(title) + '</div>';
    var headWinner = isMatchEnd ? s.winner : (rr && rr.winner);
    if (isMatchEnd && s.winners && s.winners.length > 1) {
      html += '<div class="pdk-settle-sub">' + esc(t('chd_result_tie')) + '</div>';
    } else if (headWinner != null && headWinner >= 0) {
      var wName = headWinner === selfIdx ? t('pdk_you') : playerName(headWinner);
      html += '<div class="pdk-settle-sub">' + esc(tf(isMatchEnd ? 'pdk_match_winner' : 'pdk_round_winner', wName)) + '</div>';
    }
    var n = s.hands ? s.hands.length : 0;
    html += '<div class="pdk-settle-grid">';
    for (var i = 0; i < n; i++) {
      var nm = i === selfIdx ? t('pdk_you') : playerName(i);
      var rsc = rr && rr.scores ? rr.scores[i] : ((s.roundScores && s.roundScores[i]) || 0);
      var tot = (s.cumulativeScore && s.cumulativeScore[i]) || 0;
      var remCount = rr && rr.remaining && rr.remaining[i] ? rr.remaining[i].length : ((s.hands[i] && s.hands[i].length) || 0);
      var isSpring = rr && rr.spring && rr.spring[i];
      var col = rsc >= 0 ? '#a6e3bd' : '#ffb3a6';
      html +=
        '<div class="pdk-settle-item' + (i === selfIdx ? ' is-me' : '') + '">' +
          '<div style="font-weight:700;">' + esc(nm) + '</div>' +
          '<div style="font-weight:800;color:' + col + ';">' + (rsc >= 0 ? '+' + rsc : rsc) + ' (' + esc(t('pdk_score_label')) + ' ' + (tot >= 0 ? '+' + tot : tot) + ')</div>' +
          '<div style="font-size:11px;color:rgba(255,255,255,0.75);">' +
            esc(remCount > 0 ? tf('pdk_remaining_n', remCount) : t('pdk_finished')) +
            (isSpring ? ' · <span style="color:#ffd2cc;font-weight:700;">' + esc(t('pdk_spring')) + '</span>' : '') +
          '</div>' +
        '</div>';
    }
    return html + '</div></div>';
  }

  function renderOpponents(s, selfIdx, cp) {
    var order = window.CardTable.order(s.hands.length, selfIdx);
    window.CardTable.me(table, selfIdx);
    window.CardTable.seats(table, order.map(function (i) {
      var hand = s.hands[i] || [];
      var count = hand.length;
      var isActive = s.phase === 'playing' && cp === i && s.winner == null;
      var didPass = s.phase === 'playing' && s.passed && s.passed[i];
      var isOneCard = ((s.oneCard && s.oneCard[i]) || count === 1) && s.phase === 'playing';
      var bombs = (s.bombs && s.bombs[i]) || 0;

      var tag = '';
      var tagKind = '';
      if (count === 0) {
        tag = t('pdk_finished');
        tagKind = 'gold';
      } else if (didPass) {
        tag = t('pdk_passed_badge');
      } else if (isOneCard) {
        tag = t('pdk_last_card');
        tagKind = 'red';
      }

      var subs = [];
      if (didPass && isOneCard) subs.push('<span style="color:#ffb3a6;font-weight:800;">' + esc(t('pdk_last_card')) + '</span>');
      if (bombs > 0) subs.push(gIcon('bomb') + '×' + bombs);

      return {
        index: i,
        count: count,
        low: 1,
        active: isActive,
        sub: subs.join(' · '),
        tag: tag,
        tagKind: tagKind,
      };
    }));
  }

  function startTimer(s) {
    if (window._pdkTimer) { clearInterval(window._pdkTimer); window._pdkTimer = null; }
    if (!(s.turnTime > 0 && s.phase === 'playing' && s.currentTurnDeadline && s.winner == null)) return;
    var total = s.turnTime * 1000;
    var deadline = _localDeadline;
    window._pdkTimer = setInterval(function () {
      var txt = document.getElementById('pdkTimeTxt');
      var bar = document.getElementById('pdkTimeBar');
      if (!txt || !bar || !txt.isConnected) { clearInterval(window._pdkTimer); window._pdkTimer = null; return; }
      var left = Math.max(0, Math.min(1, (deadline - Date.now()) / total));
      txt.textContent = tf('pdk_time_left', Math.ceil(left * s.turnTime));
      bar.style.width = (left * 100) + '%';
      bar.style.background = left > 0.3 ? '#7bc694' : (left > 0.15 ? '#f39c12' : '#e74c3c');
      if (window.Motion && window.Motion.urgentTick) window.Motion.urgentTick(txt, left * s.turnTime);
      if (left <= 0) { clearInterval(window._pdkTimer); window._pdkTimer = null; }
    }, 250);
  }

  function renderPlayArea(s, selfIdx) {
    var parts = [renderMetaHtml(s, selfIdx)];
    var playKey = '';
    var playFrom = -1;

    if (s.phase === 'roundEnd' && s.roundResult) {
      parts.push(renderRoundSettlement(s, selfIdx, false));
    } else if (s.phase === 'matchEnd' || s.winner != null) {
      parts.push(renderRoundSettlement(s, selfIdx, true));
    } else {
      if (s.lastPlay && s.lastPlay.cards && s.lastPlay.cards.length) {
        playFrom = s.lastPlay.player;
        playKey = playFrom + ':' + s.lastPlay.cards.map(function (c) { return c.id; }).join(',');
        var who = playFrom === selfIdx ? t('pdk_you') : playerName(playFrom);
        var pType = s.lastPlay.play ? patternName(s.lastPlay.play) : '';
        parts.push(
          '<div class="ct-play">' +
            '<div class="ct-label">' + esc(who) + ' ' + esc(t('pdk_played')) + ' ' + esc(pType) + '</div>' +
            window.CardUI.group(s.lastPlay.cards, { size: 'sm' }) +
          '</div>'
        );
      } else {
        parts.push('<div class="ct-empty">' + esc(t('pdk_lead_prompt')) + '</div>');
        if (s.firstCard) {
          parts.push('<div class="pdk-hint-line">' + esc(tf('pdk_first_card_hint', formatCardId(s.firstCard))) + '</div>');
        }
      }

      var n = s.hands.length;
      var nextIdx = (s.currentPlayer + 1) % n;
      if (selfIdx >= 0 && s.oneCard && s.oneCard[nextIdx] && s.currentPlayer === selfIdx) {
        parts.push('<div class="pdk-warn-hint">' + esc(t('pdk_single_high_hint')) + '</div>');
      }
    }

    var hasTimer = s.turnTime > 0 && s.phase === 'playing' && s.currentTurnDeadline && s.winner == null;
    if (hasTimer) {
      if (_deadlineKey !== s.currentTurnDeadline) {
        _deadlineKey = s.currentTurnDeadline;
        _localDeadline = Date.now() + (typeof s.turnMsLeft === 'number' ? s.turnMsLeft : s.turnTime * 1000);
      }
      var pct = Math.max(0, Math.min(1, (_localDeadline - Date.now()) / (s.turnTime * 1000)));
      var barColor = pct > 0.3 ? '#7bc694' : (pct > 0.15 ? '#f39c12' : '#e74c3c');
      parts.push(
        '<div class="pdk-timer">' +
          '<div class="pdk-timer-txt"><span id="pdkTimeTxt">' + esc(tf('pdk_time_left', Math.ceil(pct * s.turnTime))) + '</span></div>' +
          '<div class="pdk-timer-track"><div id="pdkTimeBar" class="pdk-timer-bar" style="width:' + (pct * 100) + '%;background:' + barColor + ';"></div></div>' +
        '</div>'
      );
    }

    var scoreSig = (s.cumulativeScore || []).join(',') + ':' + (s.roundScores || []).join(',');
    var oneSig = (s.oneCard || []).map(function (v) { return v ? '1' : '0'; }).join('');
    var centerSig = [
      s.phase, s.currentRound, s.totalRounds, s.mustBeat !== false ? 1 : 0,
      s.winner, s.currentPlayer, s.firstCard || '', playKey,
      hasTimer ? _deadlineKey : '', scoreSig, oneSig, selfIdx
    ].join('|');

    var isNewPlay = _lastPlayKey !== null && playKey && playKey !== _lastPlayKey;
    _lastPlayKey = playKey;

    if (centerSig !== _lastCenterSig) {
      _lastCenterSig = centerSig;
      if (window.CardTable.setHtml(table.center, parts.join(''))) {
        var flyEl = playKey ? table.center.querySelector('.ct-play .pc-group') : null;
        if (isNewPlay) window.CardTable.flyIn(table, flyEl, playKey, playFrom, { cards: s.lastPlay.cards });
        else window.CardTable.keepFlying(table, flyEl, playKey);
        startTimer(s);
      }
    }
  }

  function renderHand(s, selfIdx, cp, winner) {
    if (selfIdx < 0) {
      _lastHandLen = 0;
      selected = {};
      window.CardTable.hand(table, []);
      return;
    }
    var hand = (s.hands && s.hands[selfIdx]) || [];
    var inHand = {};
    hand.forEach(function (c) { if (c && c.id) inHand[c.id] = true; });
    Object.keys(selected).forEach(function (id) { if (!inHand[id]) delete selected[id]; });

    if (hand.length === 0 || hand.some(function (c) { return !c; })) {
      _lastHandLen = 0;
      window.CardTable.hand(table, []);
      return;
    }

    var myTurn = cp === selfIdx && s.phase === 'playing' && winner == null;
    if (!myTurn) selected = {};
    var deal = hand.length > _lastHandLen + 3;
    _lastHandLen = hand.length;

    window.CardTable.hand(table, hand, {
      deal: deal,
      cardOpts: function (c) {
        return {
          selected: !!selected[c.id],
          className: myTurn ? 'pc-selectable pdk-card' : 'pdk-card',
        };
      },
    });
  }

  function renderActions(s, selfIdx, winner) {
    if (!table) return;
    if (selfIdx < 0 || winner != null) {
      window.CardTable.setHtml(table.actions, '');
      return;
    }
    var html = '';
    if (s.phase === 'playing' && s.currentPlayer === selfIdx) {
      var isFree = !s.lastPlay || s.lastPlay.player === selfIdx;
      var plays = getLegalPlays(s, selfIdx);
      var mustBeatLocked = !isFree && s.mustBeat !== false && plays.length > 0;
      var hasSel = Object.keys(selected).length > 0;

      html += '<button class="btn ct-primary" onclick="window._pdkPlay()">' + esc(t('pdk_play')) + '</button>';
      html += '<button id="pdkResetBtn" class="btn"' + (hasSel ? '' : ' disabled') + ' onclick="window._pdkReset()">' + esc(t('pdk_reset')) + '</button>';
      html += '<button class="btn" onclick="window._pdkHint()">' + gIcon('bulb') + ' ' + esc(t('pdk_hint')) + '</button>';
      if (!isFree) {
        html += '<button class="btn' + (mustBeatLocked ? ' pdk-must-lock' : '') + '" onclick="window._pdkPass()"' +
          (mustBeatLocked ? ' title="' + esc(t('pdk_must_beat_on')) + '"' : '') +
          '>' + esc(t('pdk_pass')) + '</button>';
      }
    } else if (s.phase === 'roundEnd') {
      html = '<button class="btn ct-primary" onclick="window._pdkNextRound()">' + esc(t('pdk_next_round')) + '</button>';
    }
    window.CardTable.setHtml(table.actions, html);
  }

  function updateStatus(s, selfIdx) {
    if (!table || !s || !s.hands) return;
    var mine = selfIdx >= 0 && s.currentPlayer === selfIdx && s.phase === 'playing' && s.winner == null;
    if (s.phase === 'roundEnd') {
      var rr = s.roundResult;
      var w = rr && rr.winner;
      var wName = w === selfIdx ? t('pdk_you') : (w != null && w >= 0 ? playerName(w) : '');
      window.CardTable.status(table, wName ? esc(tf('pdk_round_winner', wName)) : esc(tf('pdk_round_end_title', s.currentRound || 1)), false);
      return;
    }
    if (s.phase === 'matchEnd' || s.winner != null) {
      if (s.winners && s.winners.length > 1) {
        window.CardTable.status(table, esc(t('chd_result_tie')), s.winners.indexOf(selfIdx) >= 0);
        return;
      }
      var mw = s.winner;
      var mwName = mw === selfIdx ? t('pdk_you') : (mw != null && mw >= 0 ? playerName(mw) : '');
      window.CardTable.status(table, mwName ? esc(tf('pdk_match_winner', mwName)) : esc(t('pdk_match_end_title')), selfIdx >= 0 && mw === selfIdx);
      return;
    }
    if (selfIdx < 0) {
      window.CardTable.status(table, window.CardTable.turnText(s, -1), false);
      return;
    }
    var ids = Object.keys(selected);
    if (!ids.length || !P || s.phase !== 'playing') {
      window.CardTable.status(table, window.CardTable.turnText(s, selfIdx), mine);
      return;
    }
    var hand = s.hands[selfIdx] || [];
    var cards = [];
    for (var i = 0; i < ids.length; i++) {
      var c = hand.find(function (x) { return x && x.id === ids[i]; });
      if (c) cards.push(c);
    }
    var play = P.detect(cards, cards.length === hand.length);
    var html = '';
    if (!play) {
      html = '<span class="bad">' + esc(t('pdk_invalid_type')) + '</span>';
    } else if (s.firstCard && !selected[s.firstCard]) {
      html = '<span class="bad">' + esc(tf('pdk_need_first_card', formatCardId(s.firstCard))) + '</span>';
    } else {
      var isFree = !s.lastPlay || s.lastPlay.player === selfIdx;
      var n = s.hands.length;
      var next = s.hands[(selfIdx + 1) % n];
      var nextOne = Array.isArray(next) && next.length === 1;
      if (nextOne && play.type === 'single' && play.rank !== P.maxRankOf(hand)) {
        html = '<span class="bad">' + esc(t('pdk_need_highest_single')) + '</span>';
      } else {
        var beats = isFree || P.canBeat(play, s.lastPlay.play);
        var pName = patternName(play);
        if (isFree) {
          html = esc(pName) + ' <span class="ok">✓ ' + esc(t('pdk_free_play')) + '</span>';
        } else if (beats) {
          html = esc(pName) + ' <span class="ok">✓ ' + esc(t('pdk_can_beat')) + '</span>';
        } else {
          html = esc(pName) + ' <span class="bad">' + esc(t('pdk_cannot_beat')) + '</span>';
        }
      }
    }
    window.CardTable.status(table, html, mine);
  }

  function syncHandDomSelection() {
    if (!table || !table.handEl) return;
    table.handEl.querySelectorAll('.pdk-card[data-id]').forEach(function (el) {
      el.classList.toggle('is-selected', !!selected[el.dataset.id]);
    });
    window.CardTable.refreshHand(table);
  }

  // 跑得快结算：名次 | 玩家 | 每局得分 | 总分，按总分降序，你自己那行高亮
  function resultTable(state, r) {
    var cum = state.cumulativeScore;
    if (!Array.isArray(cum)) return '';
    var rounds = Array.isArray(state.roundHistory) ? state.roundHistory : [];
    var order = cum.map(function(_, i) { return i; }).sort(function(a, b) { return cum[b] - cum[a] || a - b; });
    function num(v) { v = v || 0; return '<td class="pdk-num ' + (v < 0 ? 'neg' : v > 0 ? 'pos' : '') + '">' + (v > 0 ? '+' + v : v) + '</td>'; }
    var h = '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th>' + r.t('pdk_tbl_rank') + '</th><th class="pdk-name">' + r.t('pdk_tbl_player') + '</th>';
    rounds.forEach(function(rh) { h += '<th class="pdk-num">' + r.esc(r.t('pdk_result_round').replace('%s', rh.round)) + '</th>'; });
    h += '<th class="pdk-num">' + r.t('pdk_tbl_total') + '</th></tr></thead><tbody>';
    order.forEach(function(i) {
      var rank = 1 + cum.filter(function(v) { return v > cum[i]; }).length;
      var top = r.winners.indexOf(i) >= 0;
      h += '<tr' + (i === r.me ? ' class="me"' : '') + '><td>' + (top ? '🏆' : rank) + '</td>' + r.nameCell(i, top);
      rounds.forEach(function(rh) { h += num((rh.scores || [])[i]); });
      h += num(cum[i]).replace('class="pdk-num', 'class="pdk-num pdk-total') + '</tr>';
    });
    return h + '</tbody></table></div>';
  }

  function result(state, r) {
    var n = (state.cumulativeScore || []).length;
    return { outcome: r.outcome(n), html: r.tieLine('chd_result_tie', n) + resultTable(state, r) };
  }

  window.gameRenderers.set('paodekuai', {
    result: result,
    init: function (container) {
      if (window._pdkTimer) { clearInterval(window._pdkTimer); window._pdkTimer = null; }
      window.injectStylesOnce('pdk-styles', STYLES);
      selected = {};
      _prevState = null;
      _hintIndex = -1;
      _hintKey = '';
      _lastHandLen = 0;
      _deadlineKey = null;
      _localDeadline = 0;
      _lastSelfIdx = -1;
      _lastPlayKey = null;
      _lastCenterSig = null;

      table = window.CardTable.mount(container, { theme: 'teal', id: 'pdkWrap', keepActions: true });

      if (table && table.handEl && window.CardUI && window.CardUI.swipeSelect) {
        window.CardUI.swipeSelect(table.handEl, {
          cardSelector: '.pdk-card.pc-selectable',
          isSelected: function (el) {
            var id = el && el.dataset ? el.dataset.id : '';
            return !!(id && selected[id]);
          },
          setSelected: function (el, on) {
            var id = el && el.dataset ? el.dataset.id : '';
            if (!id) return;
            if (on) selected[id] = true;
            else delete selected[id];
            el.classList.toggle('is-selected', !!on);
          },
          onChange: function () {
            var s = window._pdkState;
            if (s) {
              updateStatus(s, _lastSelfIdx);
              renderActions(s, _lastSelfIdx, s.winner);
            }
          },
        });
      }
    },

    render: function (state, container, playerIndex, winner) {
      if (!state || !state.hands) return;
      if (!table || (container && !container.contains(table.root))) this.init(container);
      window._pdkState = state;
      var selfIdx = (typeof playerIndex === 'number' && playerIndex >= 0) ? playerIndex : -1;
      _lastSelfIdx = selfIdx;
      var s = state;
      var cp = s.currentPlayer;

      var curPlayKey = (s.lastPlay && s.lastPlay.cards && s.lastPlay.cards.length)
        ? (s.lastPlay.player + ':' + s.lastPlay.cards.map(function (c) { return c.id; }).join(','))
        : '';
      if (_prevState && curPlayKey && curPlayKey !== _prevState.playKey) {
        var isBomb = s.lastPlay.play && s.lastPlay.play.type === 'bomb';
        if (isBomb) {
          if (window.GNSfx) window.GNSfx.play('hit');
          if (window.GNHaptics) window.GNHaptics.play('card');
          triggerBombShake();
        } else {
          if (window.GNSfx) window.GNSfx.play('whoosh');
          if (window.GNHaptics && s.lastPlay.player !== selfIdx) window.GNHaptics.play('card');
        }
      }
      _prevState = { playKey: curPlayKey };

      renderOpponents(s, selfIdx, cp);
      renderPlayArea(s, selfIdx);
      renderHand(s, selfIdx, cp, winner);
      renderActions(s, selfIdx, winner);
      updateStatus(s, selfIdx);
    },
  });

  window._pdkReset = function () {
    selected = {};
    _hintIndex = -1;
    _hintKey = '';
    syncHandDomSelection();
    var s = window._pdkState;
    if (s) {
      updateStatus(s, _lastSelfIdx);
      renderActions(s, _lastSelfIdx, s.winner);
    }
  };

  window._pdkHint = function () {
    var s = window._pdkState;
    if (!s || _lastSelfIdx < 0) return;
    var plays = getLegalPlays(s, _lastSelfIdx);
    if (!plays.length) {
      showToast(t('pdk_no_legal_play'));
      return;
    }
    var key = plays.map(function (p) {
      return p.cards.map(function (c) { return c.id; }).join(',');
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
    syncHandDomSelection();
    updateStatus(s, _lastSelfIdx);
    renderActions(s, _lastSelfIdx, s.winner);
  };

  window._pdkPlay = function () {
    var ids = Object.keys(selected);
    if (!ids.length) {
      showToast(t('pdk_select_cards_first'));
      return;
    }
    // keep the selection: an accepted play leaves the hand (and the turn), a refused one stays raised to fix
    _hintIndex = -1;
    _hintKey = '';
    window.makeGameMove({ cards: ids });
  };

  window._pdkPass = function () {
    selected = {};
    _hintIndex = -1;
    _hintKey = '';
    window.makeGameMove({ cards: [] });
  };

  window._pdkNextRound = function () {
    selected = {};
    _hintIndex = -1;
    _hintKey = '';
    window.makeGameMove({ action: 'next_round' });
  };

  function showToast(msg) {
    if (window.showToast) window.showToast(msg);
  }
})();
