// public/js/renderers/liarsbar.js
(function() {
  window.gameRenderers = window.gameRenderers || new Map();

  var STYLES = [
    '.lb-dots { display: inline-flex; gap: 3px; align-items: center; justify-content: center; margin-top: 2px; }',
    '.lb-dot { width: 7px; height: 7px; border-radius: 50%; background: rgba(255,255,255,.22); box-shadow: inset 0 0 0 1px rgba(255,255,255,.3); }',
    '.lb-dot.is-fired { background: #e74c3c; box-shadow: 0 0 4px rgba(231,76,60,.65); }',
    '.lb-top-row { display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; }',
    '.lb-theme-pill { display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; }',
    '.lb-theme-rank { font-size: 28px; font-weight: 900; line-height: 1; color: #f6d27e; text-shadow: 0 2px 6px rgba(0,0,0,.45); }',
    '.lb-theme-meta { text-align: left; font-size: 11.5px; line-height: 1.25; color: rgba(255,255,255,.82); }',
    '.lb-my-shots { display: inline-flex; flex-direction: column; align-items: center; gap: 2px; padding: 6px 10px; font-size: 11px; color: rgba(255,255,255,.8); }',
    '.lb-pile-backs { display: flex; align-items: center; justify-content: center; gap: 0; }',
    '.lb-pile-backs .pc-card { --w: 40px; box-shadow: 0 2px 6px rgba(0,0,0,.38); }',
    '.lb-pile-backs .pc-card + .pc-card { margin-left: -18px; }',
    '.lb-pile-count { margin-left: 8px; padding: 2px 8px; border-radius: 999px; background: rgba(0,0,0,.35); font-size: 12px; font-weight: 800; color: #f6d27e; }',
    '.lb-pile-claim { font-size: 13px; font-weight: 700; color: #fff; }',
    '.lb-pile-hint { font-size: 12px; font-weight: 700; color: #f6d27e; }',
    '.lb-revealed-row .pc-card { --w: 44px; }',
    '.lb-msg { font-size: 12.5px; font-weight: 700; color: #f6d27e; max-width: 440px; }',
    '.lb-revolver { display: flex; flex-direction: column; align-items: center; gap: 6px; max-width: 360px; }',
    '.lb-revolver-sub { font-size: 12px; color: rgba(255,255,255,.78); }',
    '.lb-chambers { display: flex; gap: 6px; justify-content: center; margin: 2px 0; }',
    '.lb-chamber { width: 28px; height: 28px; border-radius: 50%; background: rgba(255,255,255,.22); box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.32); }',
    '.lb-chamber.is-fired { background: rgba(0,0,0,.45); box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.15); }',
    '.lb-chamber.is-next { background: #e74c3c; box-shadow: 0 0 10px rgba(231,76,60,.75); }',
    '.lb-shot-results { font-size: 13px; max-width: 420px; }',
    '.lb-shot-dead { color: #ffb3a6; font-weight: 800; margin-top: 3px; }',
    '.lb-shot-ok { color: #a6e3bd; font-weight: 700; margin-top: 3px; }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .lb-theme-pill { padding: 4px 10px; }',
    '  .lb-theme-rank { font-size: 22px; }',
    '  .lb-pile-backs .pc-card, .lb-revealed-row .pc-card { --w: 32px; }',
    '  .lb-chamber { width: 22px; height: 22px; }',
    '  .lb-revolver { gap: 3px; padding: 6px 10px; }',
    '  .lb-revolver-hint { display: none; }',
    '}'
  ].join('\n');

  var table = null;
  var selectedCards = [];
  var _lastHandLen = null;
  var _prevFiredShots = null;
  var _prevPile = null; // pile size on the previous render, null before the first
  var _selfIdx = -1;

  function isReduced() {
    if (window.Motion && typeof window.Motion.reduced === 'function' && window.Motion.reduced()) return true;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function rawName(i) {
    if (window.getPlayerName) return window.getPlayerName(i);
    if (window._players && window._players[i] && window._players[i].name) return window._players[i].name;
    return _t('lb_player_fallback') + (i + 1);
  }

  function dotsHtml(firedCount) {
    var out = '<span class="lb-dots">';
    for (var j = 0; j < 6; j++) {
      out += '<span class="lb-dot' + (j < firedCount ? ' is-fired' : '') + '"></span>';
    }
    return out + '</span>';
  }

  function checkShotAnnouncements(state, container, playerIndex) {
    var fs = state.firedShots || [];
    var isNewLb = _prevFiredShots && (_prevFiredShots.length !== fs.length ||
      (fs.every(function(v) { return v === 0; }) && _prevFiredShots.some(function(v) { return v > 0; })));
    if (_prevFiredShots === null || isNewLb) {
      _prevFiredShots = fs.slice();
      return;
    }
    for (var si = 0; si < fs.length; si++) {
      if (fs[si] > (_prevFiredShots[si] || 0)) {
        var lbWho = si === playerIndex ? _t('mp_you') : rawName(si);
        var isDead = state.alive && !state.alive[si];
        if (window.Motion && window.Motion.announce) {
          window.Motion.announce(_tf(isDead ? 'lb_ann_eliminated' : 'lb_ann_survived', lbWho), {
            icon: '🔫',
            tone: isDead ? 'loss' : 'info'
          });
        }
        if (isDead && !isReduced()) {
          var lbWrap = (table && table.root) || container;
          if (lbWrap && lbWrap.animate) {
            lbWrap.animate([
              { transform: 'translateX(0)' },
              { transform: 'translateX(-6px)' },
              { transform: 'translateX(6px)' },
              { transform: 'translateX(-6px)' },
              { transform: 'translateX(6px)' },
              { transform: 'translateX(0)' }
            ], { duration: 300, easing: 'ease-in-out' });
          }
        }
      }
    }
    _prevFiredShots = fs.slice();
  }

  function renderSeats(s, selfIdx, winner) {
    var alive = s.alive || [];
    var shots = s.firedShots || [];
    var hands = s.hands || [];
    var order = window.CardTable.order(alive.length, selfIdx);
    window.CardTable.me(table, selfIdx, selfIdx >= 0 && !alive[selfIdx]);
    window.CardTable.seats(table, order.map(function(i) {
      var isAlive = !!alive[i];
      var isShooting = s.currentShooter === i;
      var isActive = (s.currentPlayer === i && winner == null && isAlive && s.phase === 'playing') || isShooting;
      var firedCount = shots[i] || 0;
      var tag = '';
      var tagKind = '';
      if (!isAlive) {
        tag = _t('lb_died');
        tagKind = 'red';
      } else if (isShooting) {
        tag = _t('lb_pulling_trigger');
        tagKind = 'red';
      }
      return {
        index: i,
        count: hands[i] ? hands[i].length : null,
        active: isActive,
        out: !isAlive,
        sub: dotsHtml(firedCount),
        tag: tag,
        tagKind: tagKind
      };
    }));
  }

  function renderCenter(s, selfIdx, winner) {
    var esc = window.CardTable.esc;
    var parts = [];

    // Theme rank + own shot indicator (pointless while someone is pulling the trigger: the round is over)
    var topRow = '<div class="lb-top-row">';
    if (s.themeRank && s.phase !== 'shooting') {
      topRow += '<div class="ct-panel lb-theme-pill">' +
        '<span class="lb-theme-rank">' + esc(s.themeRank) + '</span>' +
        '<div class="lb-theme-meta"><div>' + esc(_t('lb_theme_label')) + '</div>' +
        '<div style="opacity:.78;">' + esc(_tf('lb_claim_prompt', s.themeRank)) + '</div></div>' +
      '</div>';
    }
    if (selfIdx >= 0 && s.currentShooter !== selfIdx) {
      var myShots = (s.firedShots || [])[selfIdx] || 0;
      topRow += '<div class="ct-panel lb-my-shots"><span>' + esc(_tf('lb_my_shots', myShots)) + '</span>' + dotsHtml(myShots) + '</div>';
    }
    topRow += '</div>';
    if (topRow.indexOf('ct-panel') > 0) parts.push(topRow);

    // Pile or revealed pile
    if (s.revealedPile && s.revealedPile.length > 0 && (s.phase === 'shooting' || !(s.pileCards && s.pileCards.length))) {
      parts.push('<div class="lb-label">' + esc(_t('lb_revealed_cards')) + '</div>' +
        '<div class="lb-revealed-row">' + window.CardUI.group(s.revealedPile) + '</div>');
    } else if (s.pileCards && s.pileCards.length > 0) {
      var totalPile = s.pileCards.length;
      var showBacks = Math.min(totalPile, 6);
      var backs = '';
      for (var b = 0; b < showBacks; b++) {
        backs += window.CardUI.render(null, { faceDown: true, size: 'sm' });
      }
      parts.push('<div class="lb-pile-backs">' + backs + '<span class="lb-pile-count">×' + totalPile + '</span></div>');
      var lastClaim = s.pileClaims && s.pileClaims[s.pileClaims.length - 1];
      if (lastClaim) {
        parts.push('<div class="lb-pile-claim">' + esc(_tf('lb_claimed_as', rawName(lastClaim.playerIndex), lastClaim.claimedRank)) + '</div>');
      }
      if (s.lastClaimant >= 0 && s.lastClaimant !== selfIdx && s.phase === 'playing' && selfIdx >= 0) {
        parts.push('<div class="lb-pile-hint">' + esc(_t('lb_can_suspect')) + '</div>');
      }
    } else if (s.phase !== 'shooting') {
      parts.push('<div class="ct-empty">' + esc(_t('lb_new_round')) + '</div>');
    }

    if (s.roundMessage) {
      parts.push('<div class="ct-panel lb-msg">' + esc(s.roundMessage) + '</div>');
    }

    // Revolver panel for current shooter
    if (selfIdx >= 0 && s.currentShooter === selfIdx && winner == null) {
      var firedCount = (s.firedShots || [])[selfIdx] || 0;
      var remaining = 6 - firedCount;
      var chambers = '';
      for (var c = 0; c < 6; c++) {
        var cCls = c < firedCount ? 'is-fired' : (c === firedCount ? 'is-next' : '');
        chambers += '<span class="lb-chamber ' + cCls + '"></span>';
      }
      parts.push('<div class="ct-panel lb-revolver">' +
        '<div class="lb-revolver-sub">' + esc(_tf('lb_shoot_info', firedCount + 1, remaining)) + '</div>' +
        '<div class="lb-chambers">' + chambers + '</div>' +
        '<div class="lb-revolver-sub lb-revolver-hint">' + esc(_t('lb_cylinder_hint')) + '</div>' +
      '</div>');
    }

    // Shot results
    if (s.lastShotResults && s.lastShotResults.length > 0) {
      var resHtml = '<div class="ct-panel lb-shot-results"><div style="font-weight:800;">' + esc(_t('lb_shoot_results')) + '</div>';
      for (var r = 0; r < s.lastShotResults.length; r++) {
        var sr = s.lastShotResults[r];
        var isMe = sr.player === selfIdx;
        if (sr.dead) {
          resHtml += '<div class="lb-shot-dead">' + esc(isMe ? _tf('lb_you_died', sr.firedCount) : _tf('lb_player_died', rawName(sr.player), sr.firedCount)) + '</div>';
        } else {
          resHtml += '<div class="lb-shot-ok">' + esc(isMe ? _tf('lb_you_survived', sr.firedCount) : _tf('lb_player_survived', rawName(sr.player), sr.firedCount)) + '</div>';
        }
      }
      resHtml += '</div>';
      parts.push(resHtml);
    }

    window.CardTable.setHtml(table.center, window.CardTable.art(parts.join('')));

    var pile = (s.pileCards || []).length;
    var backEls = table.center.querySelectorAll('.lb-pile-backs .pc-card');
    for (var n = 0, k = 0; n < backEls.length; n++) {
      var nth = pile - backEls.length + n; // only the top six are drawn
      if (_prevPile !== null && nth >= _prevPile) window.CardTable.flyIn(table, backEls[n], nth, s.lastClaimant, { delay: k++ * 50 });
      else window.CardTable.keepFlying(table, backEls[n], nth);
    }
    _prevPile = pile;
  }

  function renderStatus(s, selfIdx, winner) {
    var esc = window.CardTable.esc;
    var isAlive = selfIdx >= 0 ? !!(s.alive || [])[selfIdx] : true;
    var myTurn = selfIdx >= 0 && s.currentPlayer === selfIdx && winner == null && isAlive && s.phase === 'playing';
    var html = '';
    var mine = false;

    if (selfIdx >= 0 && !isAlive && winner == null) {
      html = '<span class="bad">' + esc(_t('lb_spectating')) + '</span>';
    } else if (selfIdx >= 0 && s.currentShooter === selfIdx && winner == null) {
      mine = true;
      html = esc(_t('lb_your_turn_shoot'));
    } else if (s.phase === 'shooting' && s.currentShooter >= 0 && winner == null) {
      html = esc(_tf('lb_shooter_triggering', rawName(s.currentShooter)));
    } else if (myTurn && ((s.hands && s.hands[selfIdx]) || []).length === 0) {
      mine = true;
      html = esc(_t('lb_must_suspect'));
    } else {
      mine = myTurn;
      html = window.CardTable.turnText(s, selfIdx);
    }
    window.CardTable.status(table, html, mine);
  }

  function renderHand(s, selfIdx, winner) {
    if (!(selfIdx >= 0)) {
      _lastHandLen = null;
      window.CardTable.hand(table, []);
      return;
    }
    var hand = (s.hands && s.hands[selfIdx]) || [];
    var inHand = {};
    hand.forEach(function(c) { if (c && c.id != null) inHand[c.id] = true; });
    selectedCards = selectedCards.filter(function(id) { return !!inHand[id]; });

    var isAlive = !!(s.alive || [])[selfIdx];
    var myTurn = s.currentPlayer === selfIdx && winner == null && isAlive && s.phase === 'playing';
    var deal = _lastHandLen !== null && hand.length > _lastHandLen + 2 && !isReduced();
    _lastHandLen = hand.length;

    window.CardTable.hand(table, hand, {
      deal: deal,
      cardOpts: function(c) {
        var cls = myTurn ? 'pc-selectable' : '';
        if (myTurn && c.rank === s.themeRank) cls += ' lb-theme';
        return {
          selected: selectedCards.indexOf(c.id) !== -1,
          disabled: !isAlive,
          className: cls
        };
      }
    });
    if (myTurn) {
      table.handEl.querySelectorAll('.pc-card').forEach(function(el) {
        if (el._lbBound) return;
        el._lbBound = true;
        el.addEventListener('click', function() {
          var id = el.getAttribute('data-id');
          if (id) window._lbToggleCard(id);
        });
      });
    }
  }

  function renderActions(s, selfIdx, winner) {
    if (!(selfIdx >= 0) || winner != null) {
      window.CardTable.setHtml(table.actions, '');
      if (window.GNConfirmTap) window.GNConfirmTap.resetPrefix('lb-');
      return;
    }

    var isAlive = !!(s.alive || [])[selfIdx];
    var myTurn = s.currentPlayer === selfIdx && isAlive && s.phase === 'playing';
    var html = '';

    if (s.currentShooter === selfIdx) {
      html = '<button class="btn ct-danger" id="lbFireBtn">' + window.CardTable.art(window.CardTable.esc(_t('lb_shoot_btn'))) + '</button>';
    } else if (!isAlive) {
      html = '';
    } else if (myTurn && ((s.hands && s.hands[selfIdx]) || []).length === 0) {
      html = '<button class="btn ct-danger" id="lbSuspectBtn">' + window.CardTable.esc(_t('lb_suspect_btn')) + '</button>';
    } else if (myTurn) {
      var selCount = selectedCards.length;
      html += '<button class="btn ct-primary" id="lbPlayBtn"' +
        (selCount === 0 ? ' disabled' : '') + '>' +
        window.CardTable.esc(selCount > 0 ? _tf('lb_play_n_cards', selCount) : _t('lb_play_card')) + '</button>';
      if (s.lastClaimant >= 0 && s.lastClaimant !== selfIdx) {
        html += '<button class="btn ct-danger" id="lbSuspectBtn">' + window.CardTable.esc(_t('lb_suspect_btn')) + '</button>';
      }
    }

    window.CardTable.setHtml(table.actions, html);
    var fireBtn = table.actions.querySelector('#lbFireBtn');
    if (fireBtn && !fireBtn._lbBound) {
      fireBtn._lbBound = true;
      fireBtn.addEventListener('click', function() { window._lbShoot(); });
    }
    var playBtn = table.actions.querySelector('#lbPlayBtn');
    if (playBtn && !playBtn._lbBound) {
      playBtn._lbBound = true;
      playBtn.addEventListener('click', function() { window._lbPlayCards(); });
    }
    var suspectBtn = table.actions.querySelector('#lbSuspectBtn');
    if (suspectBtn) {
      var suspectKey = 'lb-suspect-' + s.currentPlayer + '-' + (s.pileCards ? s.pileCards.length : 0) + '-' + s.lastClaimant;
      if (suspectBtn._lbKey !== suspectKey) {
        suspectBtn._lbKey = suspectKey;
        if (window.GNConfirmTap) {
          window.GNConfirmTap.bind(suspectBtn, {
            label: _t('lb_suspect_btn'),
            confirmLabel: _t('ui_tap_again_confirm'),
            ms: 3000,
            key: suspectKey,
            onConfirm: function() { window._lbSuspect(); }
          });
        } else {
          suspectBtn.addEventListener('click', function() { window._lbSuspect(); });
        }
      }
    } else if (window.GNConfirmTap) {
      window.GNConfirmTap.resetPrefix('lb-');
    }
  }

  window.gameRenderers.set('liarsbar', {
    init: function(container) {
      window.injectStylesOnce('lb-styles', STYLES);
      _prevFiredShots = null;
      _prevPile = null;
      _lastHandLen = null;
      selectedCards = [];
      if (window.GNConfirmTap) window.GNConfirmTap.resetPrefix('lb-');
      table = window.CardTable.mount(container, { theme: 'wood', id: 'lbWrap', keepActions: true });
    },

    render: function(state, container, playerIndex, winner) {
      if (!state) return;
      if (!table) this.init(container);
      var selfIdx = (typeof playerIndex === 'number' && playerIndex >= 0) ? playerIndex : -1;
      _selfIdx = selfIdx;
      window._lbState = state;

      checkShotAnnouncements(state, container, selfIdx);
      renderSeats(state, selfIdx, winner);
      renderCenter(state, selfIdx, winner);
      renderStatus(state, selfIdx, winner);
      renderHand(state, selfIdx, winner);
      renderActions(state, selfIdx, winner);
    }
  });

  window._lbToggleCard = function(id) {
    var idx = selectedCards.indexOf(id);
    if (idx !== -1) {
      selectedCards.splice(idx, 1);
    } else {
      if (selectedCards.length >= 3) return;
      selectedCards.push(id);
    }
    if (window._lbState && table) {
      renderHand(window._lbState, _selfIdx, window._lbState.winner);
      renderActions(window._lbState, _selfIdx, window._lbState.winner);
    }
  };

  window._lbPlayCards = function() {
    if (selectedCards.length === 0) { showToast(_t('lb_toast_select_first')); return; }
    window.makeGameMove({ action: 'play', cardIds: selectedCards.slice() });
    selectedCards = [];
  };

  window._lbSuspect = function() {
    window.makeGameMove({ action: 'suspect' });
  };

  window._lbShoot = function() {
    window.makeGameMove({ action: 'shoot' });
  };

  function showToast(msg) {
    if (window.showToast) { window.showToast(msg); return; }
    var t = document.getElementById('toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'toast';
      t.className = 'toast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(function() { t.classList.remove('show'); }, 2000);
  }
})();
