// public/js/renderers/guandan.js
(function () {
  window.gameRenderers = window.gameRenderers || new Map();

  var P = window.GuandanPatterns;
  var selected = {};
  var cardEls = {};
  var _sortBySuit = false;
  var _asIndex = 0;
  var _asKey = '';
  var _hintIndex = -1;
  var _hintKey = '';
  var _lastHandLen = 0;
  var _lastHandHtml = '';
  var _deadlineKey = null;
  var _localDeadline = 0;
  var _lastTributeKey = '';
  var _dragMode = null;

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

  var STYLES =
    '.board-wrap:has(#gdWrap){align-items:flex-start;}' +
    '#gdWrap{width:100%;max-width:780px;margin:0 auto;display:flex;flex-direction:column;gap:8px;font-family:inherit;min-width:0;}' +
    '#gdScoreStrip{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:6px 12px;background:var(--bg,#f8f9fa);border:1px solid var(--ge-line,rgba(28,27,25,0.12));border-radius:14px;font-size:12px;}' +
    '.gd-strip-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-weight:700;color:var(--ge-ink,#1c1b19);}' +
    '.gd-pill{padding:2px 8px;border-radius:999px;background:rgba(185,149,79,0.18);color:#735c2c;font-size:11px;font-weight:700;}' +
    '.gd-pill-wild{background:rgba(192,57,43,0.12);color:#a93226;}' +
    '.gd-strip-levels{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-variant-numeric:tabular-nums;}' +
    '.gd-team-lv{padding:2px 8px;border-radius:999px;border:1px solid var(--ge-line,rgba(28,27,25,0.12));font-size:11px;font-weight:700;}' +
    '.gd-team-lv.is-active{background:var(--ge-gold,#b9954f);color:#fff;border-color:transparent;}' +
    '#gdTable{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr) minmax(0,1fr);grid-template-rows:auto auto;gap:8px;align-items:stretch;}' +
    '.gd-seat-top{grid-column:2;grid-row:1;}' +
    '.gd-seat-left{grid-column:1;grid-row:2;}' +
    '#gdPlayArea{grid-column:2;grid-row:2;min-height:136px;border-radius:var(--radius,20px);padding:10px 12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;text-align:center;}' +
    '.gd-seat-right{grid-column:3;grid-row:2;}' +
    '.gd-seat-card{text-align:center;padding:7px 8px;background:var(--bg,#f8f9fa);border-radius:var(--radius-sm,14px);border:1px solid var(--border,#eee);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-width:0;transition:border-color var(--dur,200ms) var(--ease),box-shadow var(--dur,200ms) var(--ease);}' +
    '.gd-seat-card.is-active-turn{border-color:var(--ge-gold,#b9954f);box-shadow:0 0 0 2px rgba(185,149,79,0.28);}' +
    '.gd-seat-card.is-partner{background:rgba(47,93,74,0.06);}' +
    '.gd-seat-head{display:flex;align-items:center;justify-content:center;gap:4px;flex-wrap:wrap;max-width:100%;}' +
    '.gd-seat-name{font-size:12px;font-weight:700;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
    '.gd-seat-count{font-size:20px;font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums;}' +
    '.gd-seat-play{display:flex;flex-wrap:wrap;gap:2px;justify-content:center;align-items:center;min-height:37px;margin-top:2px;}' +
    '.gd-seat-play .pc-sm{--w:26px;}' +
    '.gd-badge{display:inline-flex;align-items:center;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:800;line-height:1.35;}' +
    '.gd-badge-partner{background:#2f5d4a;color:#fff;}' +
    '.gd-badge-finish{background:#b9954f;color:#fff;}' +
    '.gd-badge-pass{background:rgba(28,27,25,0.12);color:var(--ge-ink,#1c1b19);}' +
    '.gd-badge-warn{background:#c0392b;color:#fff;}' +
    '#gdMyMeta{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 4px;font-size:12px;}' +
    '#gdHint{display:flex;visibility:hidden;min-height:30px;box-sizing:border-box;text-align:center;font-size:13px;padding:5px 10px;background:var(--bg,#f8f9fa);border-radius:12px;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;}' +
    '.gd-as-btn{border:1px solid var(--ge-gold,#b9954f);background:transparent;color:#735c2c;border-radius:999px;padding:1px 8px;font-size:11px;font-weight:700;cursor:pointer;}' +
    '#gdHand{min-height:90px;padding:2px 0;touch-action:pan-x;}' +
    '#gdHand .pc-layout-hand .pc-card + .pc-card{margin-left:var(--gd-ml,calc(var(--w) * -0.45));}' +
    '.pc-card.gd-wild{box-shadow:0 0 0 2px var(--ge-gold,#b9954f),var(--ge-shadow-rest);background:linear-gradient(155deg,#fffdf8 55%,#f6ebd1);}' +
    '.pc-card.gd-wild::after{content:"★";position:absolute;top:2px;right:3px;font-size:calc(var(--w) * 0.22);color:var(--ge-gold,#b9954f);line-height:1;pointer-events:none;}' +
    '.gd-play-cards{flex-wrap:nowrap !important;gap:0 !important;}' +
    '.gd-play-cards .pc-card + .pc-card{margin-left:calc(var(--w) * -0.4);}' +
    '#gdActions{display:flex;min-height:42px;justify-content:center;gap:8px;flex-wrap:wrap;}' +
    '#gdActions .btn{width:auto;flex:1 1 0;min-width:74px;max-width:150px;min-height:42px;margin:0;white-space:nowrap;}' +
    '@media (max-width: 520px){' +
      '#gdTable{grid-template-columns:minmax(0,0.88fr) minmax(0,1.55fr) minmax(0,0.88fr);gap:5px;}' +
      '.gd-seat-card{padding:5px 4px;}' +
      '.gd-seat-count{font-size:17px;}' +
      '.gd-seat-play .pc-sm{--w:22px;}' +
      '#gdPlayArea{padding:8px 6px;min-height:124px;}' +
      '#gdActions{min-height:47px;}' +
      '#gdHand .pc-md{--w:44px;}' +
      '.gd-play-cards .pc-card + .pc-card{margin-left:calc(var(--w) * -0.55);}' +
      '.gd-seat-play{flex-wrap:nowrap;gap:0;min-height:31px;}' +
      '.gd-seat-play .pc-card + .pc-card{margin-left:calc(var(--w) * -0.62);}' +
    '}' +
    '@media (min-width: 900px) and (hover: hover){#gdHand .pc-md{--w:54px;}}';

  function fitHand(el) {
    var row = el.querySelector('.pc-layout-hand');
    if (!row) return;
    var cs = el.querySelectorAll('.gd-card');
    el.style.removeProperty('--gd-ml');
    if (cs.length < 2 || row.scrollWidth <= row.clientWidth + 1) return;
    var cw = cs[0].offsetWidth;
    if (!cw) return;
    var cst = getComputedStyle(row);
    var avail = row.clientWidth - parseFloat(cst.paddingLeft) - parseFloat(cst.paddingRight) - 2;
    var step = (avail - cw) / (cs.length - 1);
    if (step < cw * 0.28) step = cw * 0.28;
    el.style.setProperty('--gd-ml', (step - cw).toFixed(2) + 'px');
  }

  function stopDrag() {
    _dragMode = null;
  }

  window.gameRenderers.set('guandan', {
    init: function (container) {
      if (!document.getElementById('gd-styles')) {
        var st = document.createElement('style');
        st.id = 'gd-styles';
        st.textContent = STYLES;
        document.head.appendChild(st);
      }
      if (!window._gdDragBound) {
        window._gdDragBound = true;
        window.addEventListener('pointerup', stopDrag);
        window.addEventListener('pointercancel', stopDrag);
        window.addEventListener('resize', function () {
          var h = document.getElementById('gdHand');
          if (h) fitHand(h);
        });
      }
      selected = {};
      cardEls = {};
      _asIndex = 0;
      _asKey = '';
      _hintIndex = -1;
      _hintKey = '';
      _lastHandLen = 0;
      _lastHandHtml = '';
      _lastTributeKey = '';
      _deadlineKey = null;
      _localDeadline = 0;
      container.innerHTML =
        '<div id="gdWrap">' +
          '<div id="gdScoreStrip"></div>' +
          '<div id="gdTable">' +
            '<div id="gdSeatTop" class="gd-seat-card gd-seat-top"></div>' +
            '<div id="gdSeatLeft" class="gd-seat-card gd-seat-left"></div>' +
            '<div id="gdPlayArea" class="ge-felt"></div>' +
            '<div id="gdSeatRight" class="gd-seat-card gd-seat-right"></div>' +
          '</div>' +
          '<div id="gdMyMeta"></div>' +
          '<div id="gdHint"></div>' +
          '<div id="gdHand"></div>' +
          '<div id="gdActions"></div>' +
        '</div>';
    },

    render: function (state, container, playerIndex, winner) {
      if (!state || !state.hands) return;
      window._gdState = state;
      window._gdSelf = playerIndex;
      var s = state;

      // Tribute event toast once per round
      var tribKey = JSON.stringify({ r: s.currentRound, res: !!s.tributeResisted, t: s.lastTribute });
      if (tribKey !== _lastTributeKey) {
        var hadPrev = _lastTributeKey !== '';
        _lastTributeKey = tribKey;
        if (s.tributeResisted && s.currentRound > 1) {
          showToast(_t('gd_toast_resist'));
        } else if (Array.isArray(s.lastTribute) && s.lastTribute.length > 0 && (hadPrev || s.phase === 'playing')) {
          var msgs = s.lastTribute.map(function (t) {
            return _tf('gd_toast_tribute_item', seatShortName(t.from, playerIndex), formatCard(t.card), seatShortName(t.to, playerIndex), formatCard(t.back));
          });
          showToast(msgs.join(' · '));
        }
      }

      this.renderScoreStrip(s, playerIndex);
      this.renderSeats(s, playerIndex);
      this.renderPlayArea(s, playerIndex);
      this.renderMyMeta(s, playerIndex);
      this.renderHand(s, playerIndex, winner);
      this.renderActions(s, playerIndex, winner);
      updateHintBanner(s, playerIndex);
    },

    renderScoreStrip: function (s, selfIdx) {
      var el = document.getElementById('gdScoreStrip');
      if (!el) return;
      var myTeam = selfIdx % 2;
      var oppTeam = 1 - myTeam;
      var ranks = s.teamLevelRanks || ['2', '2'];
      var activeTeam = s.activeTeam != null ? s.activeTeam : 0;
      var lv = s.levelRank || '2';
      var roundLabel = s.gdLength === 'A'
        ? _tf('gd_round_n', s.currentRound || 1)
        : _tf('gd_round_of', s.currentRound || 1, s.gdLength || 4);

      el.innerHTML =
        '<div class="gd-strip-meta">' +
          '<span>' + escHtml(roundLabel) + '</span>' +
          '<span class="gd-pill">' + escHtml(_tf('gd_current_level', lv)) + '</span>' +
          '<span class="gd-pill gd-pill-wild">♥' + escHtml(lv) + ' ' + escHtml(_t('gd_wild_label')) + '</span>' +
        '</div>' +
        '<div class="gd-strip-levels">' +
          '<span class="gd-team-lv' + (activeTeam === myTeam ? ' is-active' : '') + '">' + escHtml(_t('gd_our_team')) + ': ' + escHtml(ranks[myTeam]) + '</span>' +
          '<span class="gd-team-lv' + (activeTeam === oppTeam ? ' is-active' : '') + '">' + escHtml(_t('gd_opp_team')) + ': ' + escHtml(ranks[oppTeam]) + '</span>' +
        '</div>';
    },

    renderSeats: function (s, selfIdx) {
      var map = [
        { id: 'gdSeatTop', idx: (selfIdx + 2) % 4, isPartner: true },
        { id: 'gdSeatLeft', idx: (selfIdx + 3) % 4, isPartner: false },
        { id: 'gdSeatRight', idx: (selfIdx + 1) % 4, isPartner: false },
      ];
      for (var m = 0; m < map.length; m++) {
        var box = document.getElementById(map[m].id);
        if (!box) continue;
        var idx = map[m].idx;
        var hand = s.hands[idx] || [];
        var count = hand.length;
        var isPendingReturn = s.phase === 'returnTribute' && Array.isArray(s.pendingTribute) &&
          s.pendingTribute.some(function (t) { return t.to === idx && !t.back; });
        var isActive = (s.phase === 'playing' && s.currentPlayer === idx) || isPendingReturn;
        var finPos = Array.isArray(s.finishedOrder) ? s.finishedOrder.indexOf(idx) : -1;

        box.className = 'gd-seat-card ' +
          (m === 0 ? 'gd-seat-top' : (m === 1 ? 'gd-seat-left' : 'gd-seat-right')) +
          (map[m].isPartner ? ' is-partner' : '') +
          (isActive ? ' is-active-turn' : '');

        var badges = '';
        if (map[m].isPartner) {
          badges += '<span class="gd-badge gd-badge-partner">' + escHtml(_t('gd_partner_badge')) + '</span>';
        }
        if (finPos >= 0 && FINISH_KEYS[finPos]) {
          badges += '<span class="gd-badge gd-badge-finish">' + escHtml(_t(FINISH_KEYS[finPos])) + '</span>';
        } else if (count > 0 && count <= 5 && s.phase === 'playing') {
          badges += '<span class="gd-badge gd-badge-warn">' + count + '</span>';
        }

        var sp = s.seatPlays && s.seatPlays[idx];
        var playHtml = '';
        if (s.phase === 'playing' && sp) {
          if (sp.pass) {
            playHtml = '<span class="gd-badge gd-badge-pass">' + escHtml(_t('gd_passed_badge')) + '</span>';
          } else if (Array.isArray(sp.cards) && sp.cards.length) {
            for (var c = 0; c < sp.cards.length; c++) {
              playHtml += window.CardUI.render(sp.cards[c], { size: 'sm' });
            }
          }
        }

        box.innerHTML =
          '<div class="gd-seat-head">' +
            '<span class="gd-seat-name">' + escHtml(playerName(idx)) + '</span>' +
            badges +
          '</div>' +
          '<div class="gd-seat-count">' + count + '</div>' +
          '<div class="gd-seat-play">' + playHtml + '</div>';
      }
    },

    renderPlayArea: function (s, selfIdx) {
      var el = document.getElementById('gdPlayArea');
      if (!el) return;
      var parts = [];
      var lv = s.levelRank || '2';

      if (s.phase === 'roundEnd' && s.roundResult) {
        parts.push(renderRoundSettlement(s, selfIdx, false));
      } else if (s.phase === 'matchEnd' || s.winner != null) {
        parts.push(renderRoundSettlement(s, selfIdx, true));
      } else if (s.phase === 'returnTribute') {
        var myPending = Array.isArray(s.pendingTribute) &&
          s.pendingTribute.find(function (t) { return t.to === selfIdx && !t.back; });
        if (myPending) {
          parts.push('<div style="font-size:13px;font-weight:800;color:#f3e6c8;">' + escHtml(_t('gd_return_title')) + '</div>');
          parts.push('<div style="font-size:12px;color:rgba(255,255,255,0.88);">' +
            escHtml(_tf('gd_return_prompt', seatShortName(myPending.from, selfIdx), formatCard(myPending.card))) + '</div>');
        } else {
          parts.push('<div style="font-size:13px;font-weight:700;color:#f3e6c8;">' + escHtml(_t('gd_waiting_return')) + '</div>');
        }
      } else {
        if (s.lastPlay && s.lastPlay.cards && s.lastPlay.cards.length) {
          var who = seatShortName(s.lastPlay.player, selfIdx);
          var pType = s.lastPlay.play ? patternName(s.lastPlay.play) : '';
          parts.push(
            '<div style="font-size:12px;color:rgba(255,255,255,0.82);font-weight:600;">' +
              escHtml(who) + ' ' + escHtml(_t('gd_played')) + ' <span style="color:#f3e6c8;font-weight:800;">' + escHtml(pType) + '</span>' +
            '</div>'
          );
          var cHtml = '<div class="gd-play-cards" style="display:flex;gap:3px;justify-content:center;flex-wrap:wrap;">';
          for (var i = 0; i < s.lastPlay.cards.length; i++) {
            var cardObj = s.lastPlay.cards[i];
            cHtml += window.CardUI.render(cardObj, {
              size: 'sm',
              className: P && P.isWild(cardObj, lv) ? 'gd-wild' : '',
            });
          }
          cHtml += '</div>';
          parts.push(cHtml);
        } else {
          var leadTxt = s.currentPlayer === selfIdx ? _t('gd_your_lead') : _tf('gd_seat_lead', playerName(s.currentPlayer));
          parts.push('<div style="font-size:13px;color:rgba(255,255,255,0.86);font-weight:600;">' + escHtml(leadTxt) + '</div>');
        }
      }

      // Countdown bar for playing / returnTribute / roundEnd
      var totalSec = 0;
      var deadlineTs = 0;
      var msLeft = 0;
      if ((s.phase === 'playing' || s.phase === 'returnTribute') && s.turnTime > 0 && s.currentTurnDeadline && s.winner == null) {
        totalSec = s.turnTime;
        deadlineTs = s.currentTurnDeadline;
        msLeft = typeof s.turnMsLeft === 'number' ? s.turnMsLeft : totalSec * 1000;
      } else if (s.phase === 'roundEnd' && s.roundEndDeadline && s.winner == null) {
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
          '<div style="width:100%;max-width:190px;margin-top:2px;">' +
            '<div style="display:flex;justify-content:center;font-size:11px;color:rgba(255,255,255,0.82);margin-bottom:2px;">' +
              '<span id="gdTimeTxt">' + escHtml(_tf('gd_time_left', Math.ceil(pct * totalSec))) + '</span>' +
            '</div>' +
            '<div style="height:5px;background:rgba(255,255,255,0.2);border-radius:3px;overflow:hidden;">' +
              '<div id="gdTimeBar" style="height:100%;width:' + (pct * 100) + '%;background:' + barColor + ';border-radius:3px;"></div>' +
            '</div>' +
          '</div>'
        );
      }

      el.innerHTML = parts.join('');

      if (window._gdTimer) { clearInterval(window._gdTimer); window._gdTimer = null; }
      if (totalSec > 0 && deadlineTs) {
        var totMs = totalSec * 1000;
        var dl = _localDeadline;
        window._gdTimer = setInterval(function () {
          var txt = document.getElementById('gdTimeTxt');
          var bar = document.getElementById('gdTimeBar');
          if (!txt || !bar) { clearInterval(window._gdTimer); window._gdTimer = null; return; }
          var left = Math.max(0, Math.min(1, (dl - Date.now()) / totMs));
          txt.textContent = _tf('gd_time_left', Math.ceil(left * totalSec));
          bar.style.width = (left * 100) + '%';
          bar.style.background = left > 0.3 ? '#7bc694' : (left > 0.15 ? '#f39c12' : '#e74c3c');
          if (left <= 0) { clearInterval(window._gdTimer); window._gdTimer = null; }
        }, 250);
      }
    },

    renderMyMeta: function (s, selfIdx) {
      var el = document.getElementById('gdMyMeta');
      if (!el) return;
      var hand = (s.hands && s.hands[selfIdx]) || [];
      var finPos = Array.isArray(s.finishedOrder) ? s.finishedOrder.indexOf(selfIdx) : -1;
      var sp = s.seatPlays && s.seatPlays[selfIdx];
      var statusParts = [];
      if (finPos >= 0 && FINISH_KEYS[finPos]) {
        statusParts.push('<span class="gd-badge gd-badge-finish">' + escHtml(_t(FINISH_KEYS[finPos])) + '</span>');
      } else if (s.phase === 'playing' && s.currentPlayer === selfIdx) {
        statusParts.push('<span class="gd-badge gd-badge-partner">' + escHtml(_t('gd_your_turn_badge')) + '</span>');
      } else if (s.phase === 'playing' && sp && sp.pass) {
        statusParts.push('<span class="gd-badge gd-badge-pass">' + escHtml(_t('gd_passed_badge')) + '</span>');
      }
      var sortLabel = _sortBySuit ? _t('gd_sort_rank') : _t('gd_sort_suit');
      el.innerHTML =
        '<div style="display:flex;align-items:center;gap:6px;font-weight:700;">' +
          '<span>' + escHtml(_t('gd_you')) + ' · ' + escHtml(_tf('gd_cards_n', hand.length)) + '</span>' +
          statusParts.join('') +
        '</div>' +
        '<button type="button" class="btn btn-xs btn-outline" style="padding:4px 10px;font-size:11px;min-height:32px;" onclick="window._gdToggleSort()">' + escHtml(sortLabel) + '</button>';
    },

    renderHand: function (s, selfIdx, winner) {
      var el = document.getElementById('gdHand');
      if (!el) return;
      var rawHand = (s.hands && s.hands[selfIdx]) || [];
      var inHand = {};
      rawHand.forEach(function (c) { if (c && c.id) inHand[c.id] = true; });
      Object.keys(selected).forEach(function (id) { if (!inHand[id]) delete selected[id]; });

      if (rawHand.length === 0 || rawHand.some(function (c) { return !c; })) {
        el.innerHTML = '';
        _lastHandLen = 0;
        _lastHandHtml = '';
        cardEls = {};
        return;
      }

      var lv = s.levelRank || '2';
      var hand = P.sortCards(rawHand.slice(), lv, _sortBySuit);
      var myTurn = s.currentPlayer === selfIdx && s.phase === 'playing' && winner == null;
      var myReturn = s.phase === 'returnTribute' && Array.isArray(s.pendingTribute) &&
        s.pendingTribute.some(function (t) { return t.to === selfIdx && !t.back; });
      var canSelect = myTurn || myReturn;
      if (!canSelect) selected = {};
      var hasAllowedReturn = myReturn && hand.some(function (c) { return P.isNaturalReturnAllowed(c); });

      var deal = hand.length > _lastHandLen + 3;
      _lastHandLen = hand.length;

      var handHtml = window.CardUI.group(hand, {
        layout: 'hand',
        deal: deal,
        cardOpts: function (c) {
          var wild = P.isWild(c, lv);
          var disabled = myReturn && hasAllowedReturn && !P.isNaturalReturnAllowed(c);
          return {
            size: 'md',
            selected: !!selected[c.id],
            disabled: disabled,
            className: (canSelect && !disabled ? 'pc-selectable gd-card' : 'gd-card') + (wild ? ' gd-wild' : ''),
            attrs: canSelect
              ? 'onclick="window._gdToggleCard(\'' + c.id + '\')" onpointerdown="window._gdCardDown(event,\'' + c.id + '\')" onpointerenter="window._gdCardEnter(\'' + c.id + '\')"'
              : '',
          };
        },
      });

      if (handHtml === _lastHandHtml && el.firstChild) { fitHand(el); return; }
      el.innerHTML = handHtml;
      _lastHandHtml = handHtml;

      cardEls = {};
      var nodes = el.querySelectorAll('.gd-card');
      for (var i = 0; i < nodes.length; i++) {
        cardEls[nodes[i].dataset.id] = nodes[i];
      }
      fitHand(el);
    },

    renderActions: function (s, selfIdx, winner) {
      var el = document.getElementById('gdActions');
      if (!el) return;
      var html = '';
      if (s.phase === 'returnTribute' && winner == null) {
        var myReturn = Array.isArray(s.pendingTribute) &&
          s.pendingTribute.some(function (t) { return t.to === selfIdx && !t.back; });
        if (myReturn) {
          html = '<button class="btn btn-sm btn-primary" onclick="window._gdReturnTribute()" style="min-width:120px;">' + escHtml(_t('gd_return_btn')) + '</button>';
        }
      } else if (s.phase === 'playing' && s.currentPlayer === selfIdx && winner == null) {
        var isFree = !s.lastPlay || s.lastPlay.player === selfIdx;
        var selCards = getSelectedCards(s, selfIdx);
        var canPlay = selCards.length > 0 && getCandidateInterpretations(s, selCards).length > 0;
        html += '<button id="gdPlayBtn" class="btn btn-sm btn-primary" ' + (canPlay ? '' : 'disabled style="opacity:0.45;" ') + 'onclick="window._gdPlay()">' + escHtml(_t('gd_play')) + '</button>';
        html += '<button class="btn btn-sm btn-outline" onclick="window._gdHint()">💡 ' + escHtml(_t('gd_hint')) + '</button>';
        if (!isFree) {
          html += '<button class="btn btn-sm btn-outline" onclick="window._gdPass()">' + escHtml(_t('gd_pass')) + '</button>';
        }
      } else if (s.phase === 'roundEnd' && winner == null) {
        html = '<button class="btn btn-sm btn-primary" onclick="window._gdNextRound()" style="min-width:120px;">' + escHtml(_t('gd_next_round')) + '</button>';
      }
      el.innerHTML = html;
    },
  });

  function renderRoundSettlement(s, selfIdx, isMatchEnd) {
    var rr = s.roundResult || {};
    var myTeam = selfIdx % 2;
    var winTeam = rr.winningTeam != null ? rr.winningTeam : (s.winner === -2 ? 0 : 1);
    var title = isMatchEnd ? _t('gd_match_end_title') : _tf('gd_round_end_title', s.currentRound || 1);
    var deltaStr = rr.delta ? (' (+' + rr.delta + ')') : '';
    var winLabel = (winTeam === myTeam ? _t('gd_our_team') : _t('gd_opp_team')) + ' ' + _t('gd_round_won') + deltaStr;
    var ranks = s.teamLevelRanks || ['2', '2'];

    var html = '<div style="font-size:14px;font-weight:800;color:#f3e6c8;">' + escHtml(title) + '</div>';
    html += '<div style="font-size:12px;color:rgba(255,255,255,0.9);">' + escHtml(winLabel) +
      ' · ' + escHtml(_t('gd_our_team')) + ' ' + escHtml(ranks[myTeam]) + ' : ' + escHtml(_t('gd_opp_team')) + ' ' + escHtml(ranks[1 - myTeam]) + '</div>';

    if (Array.isArray(rr.finishOrder) && rr.finishOrder.length === 4) {
      html += '<div style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap;margin-top:4px;font-size:11px;">';
      for (var i = 0; i < 4; i++) {
        var seat = rr.finishOrder[i];
        html += '<div style="background:rgba(0,0,0,0.24);padding:4px 8px;border-radius:8px;">' +
          '<span style="color:#f3e6c8;font-weight:700;">' + escHtml(_t(FINISH_KEYS[i])) + '</span> ' +
          escHtml(seatShortName(seat, selfIdx)) +
        '</div>';
      }
      html += '</div>';
    }
    return html;
  }

  function seatShortName(idx, selfIdx) {
    return idx === selfIdx ? _t('gd_you') : playerName(idx);
  }

  function playerName(idx) {
    if (window.getPlayerName) return window.getPlayerName(idx);
    if (window.gamePlayers && window.gamePlayers[idx] && window.gamePlayers[idx].name) {
      return window.gamePlayers[idx].name;
    }
    return _tf('gd_player_fallback', idx + 1);
  }

  function formatCard(c) {
    if (!c) return '';
    if (c.rank === 'SJ') return _t('gd_sj');
    if (c.rank === 'BJ') return _t('gd_bj');
    var sym = (window.CardUI && window.CardUI.SUIT_SYMBOL && window.CardUI.SUIT_SYMBOL[c.suit]) || c.suit || '';
    return sym + c.rank;
  }

  function patternName(play) {
    if (!play) return '';
    var key = TYPE_KEYS[play.type];
    var base = key ? _t(key) : play.type;
    if (play.type === 'bomb') return play.size + _t('gd_bomb_suffix');
    return base;
  }

  function getSelectedCards(state, selfIdx) {
    var hand = (state.hands && state.hands[selfIdx]) || [];
    var cards = [];
    for (var i = 0; i < hand.length; i++) {
      if (hand[i] && selected[hand[i].id]) cards.push(hand[i]);
    }
    return cards;
  }

  function getCandidateInterpretations(state, cards) {
    if (!P || !cards.length) return [];
    var lv = state.levelRank || '2';
    var isFree = !state.lastPlay || state.lastPlay.player === window._gdSelf;
    var table = isFree ? null : state.lastPlay.play;
    var all = P.detectAll(cards, lv);
    var legal = table ? all.filter(function (p) { return P.canBeat(p, table); }) : all;
    if (!legal.length) return [];
    // Put server default first so _asIndex = 0 matches default resolution
    var def = P.resolvePlay(cards, lv, table, null);
    legal.sort(P.compareStrengthAsc);
    if (!table) legal.reverse();
    if (def) {
      legal.sort(function (a, b) {
        var ad = (a.type === def.type && a.rank === def.rank && a.size === def.size) ? 0 : 1;
        var bd = (b.type === def.type && b.rank === def.rank && b.size === def.size) ? 0 : 1;
        return ad - bd;
      });
    }
    return legal;
  }

  function syncCardSelection() {
    var s = window._gdState;
    var selfIdx = window._gdSelf;
    if (!s || selfIdx == null) return;
    var rawHand = (s.hands && s.hands[selfIdx]) || [];
    var lv = s.levelRank || '2';
    var hand = P.sortCards(rawHand.slice(), lv, _sortBySuit);
    for (var i = 0; i < hand.length; i++) {
      var id = hand[i].id;
      if (cardEls[id]) cardEls[id].classList.toggle('is-selected', !!selected[id]);
    }
    var el = document.getElementById('gdHand');
    if (el && el.firstChild) {
      var myTurn = s.currentPlayer === selfIdx && s.phase === 'playing' && s.winner == null;
      var myReturn = s.phase === 'returnTribute' && Array.isArray(s.pendingTribute) &&
        s.pendingTribute.some(function (t) { return t.to === selfIdx && !t.back; });
      var canSelect = myTurn || myReturn;
      var hasAllowedReturn = myReturn && hand.some(function (c) { return P.isNaturalReturnAllowed(c); });
      _lastHandHtml = window.CardUI.group(hand, {
        layout: 'hand',
        deal: false,
        cardOpts: function (c) {
          var wild = P.isWild(c, lv);
          var disabled = myReturn && hasAllowedReturn && !P.isNaturalReturnAllowed(c);
          return {
            size: 'md',
            selected: !!selected[c.id],
            disabled: disabled,
            className: (canSelect && !disabled ? 'pc-selectable gd-card' : 'gd-card') + (wild ? ' gd-wild' : ''),
            attrs: canSelect
              ? 'onclick="window._gdToggleCard(\'' + c.id + '\')" onpointerdown="window._gdCardDown(event,\'' + c.id + '\')" onpointerenter="window._gdCardEnter(\'' + c.id + '\')"'
              : '',
          };
        },
      });
    }
  }

  function updateHintBanner(state, selfIdx) {
    var hintEl = document.getElementById('gdHint');
    var playBtn = document.getElementById('gdPlayBtn');
    if (!hintEl || !P || !state || !state.hands) return;
    var cards = getSelectedCards(state, selfIdx);
    if (!cards.length || (state.phase !== 'playing' && state.phase !== 'returnTribute')) {
      hintEl.style.visibility = 'hidden';
      _asIndex = 0;
      _asKey = '';
      if (playBtn) { playBtn.disabled = true; playBtn.style.opacity = '0.45'; }
      return;
    }

    if (state.phase === 'returnTribute') {
      var hand = state.hands[selfIdx] || [];
      var hasAllowed = hand.some(function (c) { return P.isNaturalReturnAllowed(c); });
      hintEl.style.visibility = 'visible';
      if (cards.length > 1) {
        hintEl.innerHTML = '<span style="color:#c0392b;font-weight:600;">' + escHtml(_t('gd_return_one_only')) + '</span>';
      } else if (hasAllowed && !P.isNaturalReturnAllowed(cards[0])) {
        hintEl.innerHTML = '<span style="color:#c0392b;font-weight:600;">' + escHtml(_t('gd_return_too_high_hint')) + '</span>';
      } else {
        hintEl.innerHTML = '<span style="color:#2f5d4a;font-weight:700;">✓ ' + escHtml(formatCard(cards[0])) + '</span>';
      }
      return;
    }

    var key = cards.map(function (c) { return c.id; }).sort().join(',');
    if (key !== _asKey) {
      _asKey = key;
      _asIndex = 0;
    }

    var lv = state.levelRank || '2';
    var isFree = !state.lastPlay || state.lastPlay.player === selfIdx;
    var cands = getCandidateInterpretations(state, cards);
    hintEl.style.visibility = 'visible';
    if (playBtn) {
      playBtn.disabled = !cands.length;
      playBtn.style.opacity = cands.length ? '' : '0.45';
    }
    if (!cands.length) {
      var anyAll = !isFree && P.detectAll(cards, lv);
      if (anyAll && anyAll.length) {
        hintEl.innerHTML = '<span style="color:#c0392b;font-weight:600;">' + escHtml(patternName(anyAll[0])) + ' · ' + escHtml(_t('gd_cannot_beat')) + '</span>';
      } else {
        hintEl.innerHTML = '<span style="color:#c0392b;font-weight:600;">' + escHtml(_t('gd_invalid_type')) + '</span>';
      }
      return;
    }

    if (_asIndex >= cands.length) _asIndex = 0;
    var chosen = cands[_asIndex];
    var pName = patternName(chosen) + (chosen.rankStr ? ' (' + chosen.rankStr + ')' : '');
    var switchBtn = cands.length > 1
      ? '<button type="button" class="gd-as-btn" onclick="window._gdCycleAs()">' + escHtml(_t('gd_switch_type')) + '</button>'
      : '';
    var statusText = isFree ? _t('gd_free_play') : _t('gd_can_beat');
    hintEl.innerHTML = '<span style="color:#2f5d4a;font-weight:700;">' + escHtml(pName) + ' · ✓ ' + escHtml(statusText) + '</span>' + switchBtn;
  }

  window._gdCycleAs = function () {
    var s = window._gdState;
    var pi = window._gdSelf;
    if (!s || pi == null) return;
    var cards = getSelectedCards(s, pi);
    var cands = getCandidateInterpretations(s, cards);
    if (cands.length <= 1) return;
    _asIndex = (_asIndex + 1) % cands.length;
    updateHintBanner(s, pi);
  };

  window._gdToggleSort = function () {
    _sortBySuit = !_sortBySuit;
    _lastHandHtml = '';
    var r = window.gameRenderers.get('guandan');
    if (r && window._gdState && window._gdSelf != null) {
      r.renderMyMeta(window._gdState, window._gdSelf);
      r.renderHand(window._gdState, window._gdSelf, window._gdState.winner);
    }
  };

  window._gdCardDown = function (ev, id) {
    if (ev && ev.pointerType === 'mouse' && ev.button === 0) {
      _dragMode = selected[id] ? 'deselect' : 'select';
    }
  };

  window._gdCardEnter = function (id) {
    if (!_dragMode) return;
    var s = window._gdState;
    if (s && s.phase === 'returnTribute') return;
    var want = _dragMode === 'select';
    if (!!selected[id] === want) return;
    if (want) selected[id] = true;
    else delete selected[id];
    syncCardSelection();
    if (s) updateHintBanner(s, window._gdSelf);
  };

  window._gdToggleCard = function (id) {
    var s = window._gdState;
    if (s && s.phase === 'returnTribute') {
      var pi = window._gdSelf;
      var hand = (s.hands && s.hands[pi]) || [];
      var card = hand.find(function (c) { return c && c.id === id; });
      var hasAllowed = hand.some(function (c) { return P.isNaturalReturnAllowed(c); });
      if (card && hasAllowed && !P.isNaturalReturnAllowed(card)) {
        showToast(_t('gd_return_too_high_hint'));
        return;
      }
      var wasSel = !!selected[id];
      selected = {};
      if (!wasSel) selected[id] = true;
    } else {
      if (selected[id]) delete selected[id];
      else selected[id] = true;
    }
    syncCardSelection();
    if (s) updateHintBanner(s, window._gdSelf);
  };

  window._gdHint = function () {
    var s = window._gdState;
    var pi = window._gdSelf;
    if (!s || pi == null) return;
    var hand = (s.hands && s.hands[pi]) || [];
    var isFree = !s.lastPlay || s.lastPlay.player === pi;
    var table = isFree ? null : s.lastPlay.play;
    var plays = P.enumerate(hand, s.levelRank || '2', table);
    if (!plays.length) {
      showToast(_t('gd_no_legal_play'));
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
    syncCardSelection();
    updateHintBanner(s, pi);
  };

  window._gdPlay = function () {
    var s = window._gdState;
    var pi = window._gdSelf;
    var ids = Object.keys(selected);
    if (!ids.length) {
      showToast(_t('gd_select_cards_first'));
      return;
    }
    var move = { cards: ids };
    if (s && pi != null) {
      var cards = getSelectedCards(s, pi);
      var cands = getCandidateInterpretations(s, cards);
      if (cands.length > 1 && _asIndex > 0 && cands[_asIndex]) {
        move.as = { type: cands[_asIndex].type, rank: cands[_asIndex].rank };
      }
    }
    selected = {};
    _asIndex = 0;
    _asKey = '';
    _hintIndex = -1;
    _hintKey = '';
    var h = document.getElementById('gdHint');
    if (h) h.style.visibility = 'hidden';
    window.makeGameMove(move);
  };

  window._gdPass = function () {
    selected = {};
    _asIndex = 0;
    _asKey = '';
    _hintIndex = -1;
    _hintKey = '';
    var h = document.getElementById('gdHint');
    if (h) h.style.visibility = 'hidden';
    window.makeGameMove({ cards: [] });
  };

  window._gdReturnTribute = function () {
    var ids = Object.keys(selected);
    if (ids.length !== 1) {
      showToast(_t('gd_select_return_card'));
      return;
    }
    var cardId = ids[0];
    selected = {};
    var h = document.getElementById('gdHint');
    if (h) h.style.visibility = 'hidden';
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

  function escHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }
})();
