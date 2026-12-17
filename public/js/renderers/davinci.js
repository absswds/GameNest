// public/js/renderers/davinci.js
// 达芬奇密码 - Deduction game renderer with wild cards & penalty phase
(function() {
  window.gameRenderers = window.gameRenderers || new Map();

  var STYLES = [
    '.ct .dv-opponents { display: flex; flex-direction: column; gap: 6px; width: 100%; align-items: center; }',
    '.dv-opp { display: flex; flex-direction: column; gap: 6px; padding: 8px 12px; max-width: 100%; box-sizing: border-box; }',
    '.dv-opp.is-active { box-shadow: inset 0 0 0 2px #f0c568, 0 0 14px rgba(240,197,104,.24); }',
    '.dv-opp.is-out { opacity: .5; }',
    '.dv-opp.is-out .dv-opp-ava { filter: grayscale(1); transform: translateY(2px); }',
    '.dv-opp-head { display: flex; align-items: center; justify-content: center; gap: 8px; min-width: 0; }',
    '.dv-opp-ava { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-size: 16px; background: rgba(255,255,255,.14); box-shadow: inset 0 0 0 1px rgba(255,255,255,.22); flex-shrink: 0; }',
    '.dv-opp-name { font-size: 13px; font-weight: 800; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
    '.dv-opp-tag { font-size: 11px; font-weight: 700; padding: 1px 8px; border-radius: 999px; background: rgba(0,0,0,.35); color: rgba(255,255,255,.82); flex-shrink: 0; }',
    '.dv-tile-row { display: flex; gap: 5px; flex-wrap: wrap; justify-content: center; align-items: center; }',
    '.dv-tile { width: 44px; min-width: 40px; height: 60px; border-radius: 8px; display: flex; flex-direction: column; align-items: center; justify-content: center; font-weight: 800; flex-shrink: 0; position: relative; transition: transform .12s, box-shadow .18s; user-select: none; }',
    '.dv-tile-white { background: linear-gradient(155deg, #fbfaf7, #e5e2dc); color: #1d1e22; box-shadow: 0 2px 6px rgba(0,0,0,.28), inset 0 0 0 1px rgba(0,0,0,.1); }',
    '.dv-tile-black { background: linear-gradient(155deg, #32363e, #181a1f); color: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.38), inset 0 0 0 1px rgba(255,255,255,.22); }',
    '.dv-tile-pick { cursor: pointer; }',
    '.dv-tile-pick:active { transform: scale(.94); }',
    '@media (hover: hover) { .dv-tile-pick:hover { transform: translateY(-3px); box-shadow: 0 6px 12px rgba(0,0,0,.35); } }',
    '.dv-tile.is-target { box-shadow: 0 0 0 2.5px #f0c568, 0 0 12px rgba(240,197,104,.55); transform: translateY(-3px); }',
    '.dv-tile-revealed-self { box-shadow: 0 0 0 2.5px #4da6ff, 0 0 10px rgba(77,166,255,.45); }',
    '.dv-tile.is-penalty-pick { cursor: pointer; box-shadow: 0 0 0 2px #ff7b6b, 0 0 10px rgba(255,123,107,.4); }',
    '.dv-tile-color { font-size: 9px; line-height: 1; opacity: .72; letter-spacing: .5px; }',
    '.dv-tile-num { font-size: 21px; font-weight: 900; line-height: 1.05; margin-top: 2px; }',
    '.dv-drawn { display: flex; flex-direction: column; align-items: center; gap: 5px; }',
    '.dv-drawn-label { font-size: 12px; font-weight: 700; color: rgba(255,255,255,.82); }',
    '.dv-place { display: flex; flex-direction: column; align-items: center; gap: 8px; max-width: 100%; }',
    '.dv-place-title { font-size: 13px; font-weight: 800; color: #f6d27e; }',
    '.dv-place-slots { display: flex; gap: 5px; flex-wrap: wrap; justify-content: center; align-items: center; }',
    '.dv-place-btn { min-width: 40px; min-height: 52px; border: 2px dashed #f0c568; border-radius: 8px; background: rgba(240,197,104,.16); color: #f6d27e; font-size: 18px; font-weight: 800; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }',
    '.dv-place-btn:active { transform: scale(.94); }',
    '.dv-guess { display: flex; flex-direction: column; align-items: center; gap: 8px; width: 100%; max-width: 460px; }',
    '.dv-target-info { font-size: 13px; font-weight: 800; color: #f6d27e; }',
    '.dv-num-row { display: flex; flex-wrap: wrap; gap: 5px; justify-content: center; max-width: 100%; }',
    '.dv-num-btn { min-width: 40px; min-height: 40px; border-radius: 9px; border: 0; background: rgba(255,255,255,.14); box-shadow: inset 0 0 0 1px rgba(255,255,255,.22); color: #fff; font-size: 15px; font-weight: 800; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: transform .1s, background-color .15s; }',
    '.dv-num-btn:active { transform: scale(.92); }',
    '.dv-num-btn.is-selected { background: linear-gradient(180deg, #f6d27e, #e2ab45); color: #3a2a08; box-shadow: 0 2px 8px rgba(0,0,0,.35); }',
    /* several opponents on a phone: smaller tiles, so a late-game row still fits on one line */
    '@media (max-width: 600px) { .dv-opponents.is-many .dv-tile { width: 38px; min-width: 38px; height: 48px; } .dv-opponents.is-many .dv-tile-num { font-size: 18px; } .dv-opponents.is-many .dv-opp { padding: 5px 8px; gap: 3px; } .dv-opponents.is-many .dv-opp-ava { width: 22px; height: 22px; font-size: 13px; } }',
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .ct .dv-opponents { flex-direction: row; flex-wrap: wrap; justify-content: center; gap: 5px; }',
    '  .dv-opp { flex: 0 1 auto; padding: 5px 8px; gap: 3px; }',
    '  .dv-opp-ava { width: 22px; height: 22px; font-size: 13px; }',
    '  .dv-opp-name { font-size: 12px; }',
    '  .dv-tile { width: 40px; height: 46px; }',
    '  .dv-tile-num { font-size: 18px; }',
    '  .dv-opponents.is-many .dv-tile { width: 32px; min-width: 32px; height: 42px; } .dv-opponents.is-many .dv-tile-row { gap: 3px; } .dv-opponents.is-many .dv-opp { padding: 4px 6px; } .dv-opponents.is-many .dv-tile-num { font-size: 16px; }',
    // the tile you drew sits beside the numbers: stacked, your own tiles and the buttons fell off the screen
    '  .ct .ct-center:has(.dv-drawn):has(.dv-guess) { flex-direction: row; align-items: stretch; }',
    '  .dv-guess { padding: 6px 10px; gap: 5px; flex: 1 1 0; width: auto; min-width: 0; max-width: 460px; }',
    '  .dv-num-btn { min-width: 38px; min-height: 40px; font-size: 14px; }',
    '  .dv-place-btn { min-height: 44px; }',
    '}'
  ].join('\n');

  var table = null;
  var _state = null;
  var _selfIdx = -1;
  var _selTarget = -1;
  var _selTileIdx = -1;
  var _selNum = 0;
  var drawSeen;
  var _revSeen = null;
  var _prevElim = null; // who was out on the previous render, null before the first
  var _flips = {};
  var FLIP_MS = 1500;

  function rawName(i) {
    if (window.getPlayerName) return window.getPlayerName(i);
    if (window._players && window._players[i] && window._players[i].name) return window._players[i].name;
    if (window.gamePlayers && window.gamePlayers[i] && window.gamePlayers[i].name) return window.gamePlayers[i].name;
    return _t('dv_player_fallback') + (i + 1);
  }

  function avatarHtml(i) {
    var list = window._players || [], p = null;
    for (var k = 0; k < list.length; k++) {
      if (list[k] && list[k].index === i) { p = list[k]; break; }
    }
    var av = (p && p.avatar) || (p && p.isBot ? '🤖' : '😊');
    return window.AvatarUI ? window.AvatarUI.html(av, 'fill', p || i) : window.CardTable.esc(av);
  }

  function tileClass(tile) {
    return tile.color === 'white' ? 'dv-tile-white' : 'dv-tile-black';
  }

  function tileLabel(tile) {
    var c = tile.color ? tile.color[0].toUpperCase() : '';
    if (tile.wild) return '<span class="dv-tile-color">' + c + '</span><span class="dv-tile-num" style="font-size:18px;">★</span>';
    return '<span class="dv-tile-color">' + c + '</span><span class="dv-tile-num">' + tile.num + '</span>';
  }

  function tileLabelHiddenNum(tile) {
    var c = tile.color ? tile.color[0].toUpperCase() : '';
    return '<span class="dv-tile-color">' + c + '</span><span class="dv-tile-num">?</span>';
  }

  function flipRevealed(list) {
    var now = performance.now();
    Object.keys(_flips).forEach(function(k) { if (now - _flips[k].t > FLIP_MS) delete _flips[k]; });
    list.forEach(function(r) {
      var el = r.el;
      if (!el || typeof el.animate !== 'function' || now - r.f.t > FLIP_MS) return;
      var c = r.f.own ? 'rgba(192,57,43,.9)' : 'rgba(63,155,104,.95)';
      var anim;
      if (window.Motion && window.Motion.reduced && window.Motion.reduced()) {
        anim = el.animate([{ boxShadow: '0 0 0 3px ' + c }, { boxShadow: '0 0 0 3px ' + c }], { duration: FLIP_MS });
      } else {
        anim = el.animate([
          { transform: 'perspective(400px) rotateY(90deg) scale(1.15)', boxShadow: '0 0 0 0 ' + c, easing: 'cubic-bezier(.2,.8,.2,1)' },
          { transform: 'perspective(400px) rotateY(0) scale(1.25)', boxShadow: '0 0 0 4px ' + c + ', 0 0 18px 6px ' + c, offset: 0.35 },
          { transform: 'scale(1.25)', boxShadow: '0 0 0 4px ' + c + ', 0 0 18px 6px ' + c, offset: 0.7, easing: 'ease-in' },
          { transform: 'none', boxShadow: '0 0 0 0 ' + c }
        ], { duration: FLIP_MS });
      }
      anim.currentTime = now - r.f.t;
    });
  }

  function trackReveals(state, revNow, newKeys) {
    var lgr = state.lastGuessResult;
    for (var p = 0; p < state.tiles.length; p++) {
      var tiles = state.tiles[p] || [];
      var rev = (state.numRevealed && state.numRevealed[p]) || [];
      for (var t = 0; t < tiles.length; t++) {
        if (rev[t] && tiles[t] && tiles[t].id !== undefined) {
          var rk = p + ':' + tiles[t].id;
          revNow[rk] = true;
          if (_revSeen && !_revSeen[rk]) {
            _flips[rk] = { t: performance.now(), own: !(lgr && lgr.correct && lgr.targetPlayer === p) };
          }
          if (_flips[rk]) newKeys.push(rk);
        }
      }
    }
  }

  function renderOpponents(state, myIdx) {
    var esc = window.CardTable.esc;
    window.CardTable.me(table, myIdx, !!(state.eliminated && state.eliminated[myIdx]));
    var order = window.CardTable.order(state.tiles.length, myIdx);
    var canPick = myIdx >= 0 && state.currentPlayer === myIdx && state.phase === 'guess' && state.winner === null;
    table.seatsEl.className = 'ct-seats dv-opponents' + (order.length > 1 ? ' is-many' : '');

    var html = order.map(function(pIdx) {
      var tiles = state.tiles[pIdx] || [];
      var rev = (state.numRevealed && state.numRevealed[pIdx]) || [];
      var elim = state.eliminated && state.eliminated[pIdx];
      var isActive = state.currentPlayer === pIdx && state.winner === null && !elim;
      var rowHtml = '';
      for (var t = 0; t < tiles.length; t++) {
        var tile = tiles[t];
        var isRev = !!rev[t];
        if (isRev) {
          rowHtml += '<div class="dv-tile ' + tileClass(tile) + '"' +
            (tile.id !== undefined ? ' data-rk="' + esc(pIdx + ':' + tile.id) + '"' : '') + '>' +
            tileLabel(tile) + '</div>';
        } else {
          var isSel = canPick && _selTarget === pIdx && _selTileIdx === t;
          var cls = 'dv-tile ' + tileClass(tile) + (canPick && !elim ? ' dv-tile-pick' : '') + (isSel ? ' is-target' : '');
          rowHtml += '<div class="' + cls + '" data-opp-p="' + pIdx + '" data-opp-t="' + t + '">' +
            tileLabelHiddenNum(tile) + '</div>';
        }
      }
      return '<div class="ct-panel dv-opp' + (isActive ? ' is-active' : '') + (elim ? ' is-out' : '') + '">' +
        '<div class="dv-opp-head">' +
          '<span class="dv-opp-ava">' + avatarHtml(pIdx) + '</span>' +
          '<span class="dv-opp-name">' + esc(rawName(pIdx)) + '</span>' +
          (elim ? '<span class="dv-opp-tag">' + esc(_t('dv_eliminated').trim()) + '</span>' : '') +
        '</div>' +
        '<div class="dv-tile-row">' + rowHtml + '</div>' +
      '</div>';
    }).join('');

    window.CardTable.setHtml(table.seatsEl, html);
    var elimNow = (state.eliminated || []).slice();
    if (_prevElim && window.Motion && window.Motion.sinkOut) {
      order.forEach(function(pIdx, k) {
        if (elimNow[pIdx] && !_prevElim[pIdx]) window.Motion.sinkOut(table.seatsEl.querySelectorAll('.dv-opp-ava')[k]);
      });
    }
    _prevElim = elimNow;
    table.seatsEl.querySelectorAll('.dv-tile-pick').forEach(function(el) {
      if (el._dvBound) return;
      el._dvBound = true;
      el.addEventListener('click', function() {
        var p = parseInt(el.getAttribute('data-opp-p'), 10);
        var ti = parseInt(el.getAttribute('data-opp-t'), 10);
        if (!isNaN(p) && !isNaN(ti)) window._dvPickTile(p, ti);
      });
    });
  }

  function announceDrawn(id, tile) {
    if (!window.Motion) return;
    if (id && id !== drawSeen && drawSeen !== undefined) {
      window.Motion.showDrawn(
        _t('drew_cards'),
        '<div class="dv-tile ' + tileClass(tile) + '">' + tileLabel(tile) + '</div>',
        ['dv:' + id]
      );
    }
    drawSeen = id;
    window.Motion.refreshGlow(table.center);
  }

  function renderCenter(state, myIdx) {
    var esc = window.CardTable.esc;
    var parts = [];
    var isMyTurn = myIdx >= 0 && state.currentPlayer === myIdx;

    var showDrawn = isMyTurn &&
      (state.phase === 'guess' || state.phase === 'penalty') &&
      state.drawnTile && state.drawnTile.color !== undefined;

    if (showDrawn) {
      var dt = state.drawnTile;
      parts.push('<div class="ct-panel dv-drawn" id="dvDrawn">' +
        '<div class="dv-drawn-label">' + esc(_t('dv_drawn_label')) + '</div>' +
        '<div class="dv-tile ' + tileClass(dt) + '" id="dvDrawnContent" data-mo-key="dv:' + esc(dt.id) + '">' + tileLabel(dt) + '</div>' +
      '</div>');
    }

    var isPlace = state.phase === 'place' && isMyTurn && state.winner === null && state.drawnTile;
    var isInitPlace = state.phase === 'init_place' && isMyTurn && state.winner === null &&
      state.initJokerQueue && state.initJokerQueue.length > 0;

    if (isPlace || isInitPlace) {
      var allTiles = state.tiles[myIdx] || [];
      var jokerTileId = isInitPlace ? state.initJokerQueue[0].jokerTileId : null;
      var tiles = jokerTileId ? allTiles.filter(function(t) { return t.id !== jokerTileId; }) : allTiles;
      var slots = '<button class="dv-place-btn" data-pos="0">←</button>';
      for (var t = 0; t < tiles.length; t++) {
        slots += '<div class="dv-tile ' + tileClass(tiles[t]) + '">' + tileLabel(tiles[t]) + '</div>' +
          '<button class="dv-place-btn" data-pos="' + (t + 1) + '">→</button>';
      }
      parts.push('<div class="ct-panel dv-place" id="dvPlace">' +
        '<div class="dv-place-title">' + esc(_t('dv_place_joker')) + '</div>' +
        '<div class="dv-place-slots" id="dvPlaceSlots">' + slots + '</div>' +
      '</div>');
    }

    if (isMyTurn && state.phase === 'guess' && state.winner === null) {
      var targetTxt = (_selTarget >= 0 && _selTileIdx >= 0)
        ? (_t('dv_guess_prefix') + rawName(_selTarget) + _t('dv_position') + (_selTileIdx + 1))
        : _t('dv_select_target_hint');
      var nums = '';
      for (var n = 0; n <= 11; n++) {
        nums += '<button class="dv-num-btn' + (n === _selNum ? ' is-selected' : '') + '" data-num="' + n + '">' + n + '</button>';
      }
      parts.push('<div class="ct-panel dv-guess" id="dvGuess">' +
        '<div class="dv-target-info" id="dvTargetInfo">' + esc(targetTxt) + '</div>' +
        '<div class="dv-num-row" id="dvNumRow">' + nums + '</div>' +
      '</div>');
    }

    window.CardTable.setHtml(table.center, parts.join(''));
    table.center.querySelectorAll('.dv-place-btn').forEach(function(el) {
      if (el._dvBound) return;
      el._dvBound = true;
      el.addEventListener('click', function() {
        window._dvPlace(parseInt(el.getAttribute('data-pos'), 10));
      });
    });
    table.center.querySelectorAll('.dv-num-btn').forEach(function(el) {
      if (el._dvBound) return;
      el._dvBound = true;
      el.addEventListener('click', function() {
        window._dvPickNum(parseInt(el.getAttribute('data-num'), 10));
      });
    });
    announceDrawn(showDrawn ? state.drawnTile.id : null, showDrawn ? state.drawnTile : null);
  }

  function renderHand(state, myIdx) {
    if (!(myIdx >= 0)) {
      window.CardTable.hand(table, []);
      return;
    }
    var tiles = (state.tiles && state.tiles[myIdx]) || [];
    var rev = (state.numRevealed && state.numRevealed[myIdx]) || [];
    var inPenalty = state.phase === 'penalty' && state.penaltyPlayer === myIdx;

    window.CardTable.hand(table, tiles, {
      rows: 1,
      wrap: true,
      render: function(tile, tIdx) {
        var isRev = !!rev[tIdx];
        var cls = 'dv-tile ' + tileClass(tile) + (isRev ? ' dv-tile-revealed-self' : '');
        var attrs = tile.id !== undefined ? ' data-rk="' + window.CardTable.esc(myIdx + ':' + tile.id) + '"' : '';
        if (!isRev && inPenalty) {
          cls += ' is-penalty-pick';
          attrs += ' data-own-t="' + tIdx + '"';
        }
        return '<div class="' + cls + '"' + attrs + '>' + tileLabel(tile) + '</div>';
      }
    });
    if (inPenalty) {
      table.handEl.querySelectorAll('.is-penalty-pick').forEach(function(el) {
        if (el._dvBound) return;
        el._dvBound = true;
        el.addEventListener('click', function() {
          window._dvRevealOwn(parseInt(el.getAttribute('data-own-t'), 10));
        });
      });
    }
  }

  function renderStatus(state, myIdx) {
    var esc = window.CardTable.esc;
    var html = '';
    var mine = false;

    if (state.winner !== null) {
      if (myIdx >= 0 && state.winner === myIdx) html = '<span class="ok">' + esc(_t('dv_you_win')) + '</span>';
      else if (state.winner === -1) html = esc(_t('dv_draw'));
      else if (state.winner >= 0) html = esc(_tf('dv_player_wins', rawName(state.winner)));
      else html = esc(_t('dv_game_over'));
    } else if (state.phase === 'init_place') {
      mine = myIdx >= 0 && state.currentPlayer === myIdx;
      html = esc(_t(mine ? 'dv_init_place_hint' : 'dv_waiting_init_place'));
    } else if (state.phase === 'penalty') {
      mine = myIdx >= 0 && state.penaltyPlayer === myIdx;
      if (mine) {
        html = '<span class="bad">' + esc(_t('dv_guess_wrong') + ' · ' + _t('dv_penalty_hint')) + '</span>';
      } else {
        var penIdx = state.penaltyPlayer;
        html = (penIdx !== null && penIdx !== undefined)
          ? esc(_tf('dv_guess_failed', rawName(penIdx)))
          : esc(_t('dv_waiting'));
      }
    } else if (state.lastGuessResult && state.lastGuessResult.correct) {
      mine = myIdx >= 0 && state.currentPlayer === myIdx;
      if (state.lastGuessResult.guesser === myIdx) {
        html = '<span class="ok">' + esc(_t('dv_guess_correct')) + '</span>';
      } else if (state.lastGuessResult.targetPlayer === myIdx) {
        var cnt = state.guessCount ? state.guessCount[myIdx] : 0;
        html = esc(_tf('dv_your_tile_guessed', cnt));
      } else {
        html = esc(_tf('dv_tile_guessed', rawName(state.lastGuessResult.targetPlayer)));
      }
    } else if (state.lastGuessResult && !state.lastGuessResult.correct) {
      mine = myIdx >= 0 && state.currentPlayer === myIdx;
      if (state.lastGuessResult.guesser === myIdx) {
        html = '<span class="bad">' + esc(_t('dv_guess_wrong')) + '</span>';
      } else {
        html = esc(_tf('dv_guess_failed', rawName(state.lastGuessResult.guesser)));
      }
    } else if (myIdx >= 0 && state.currentPlayer === myIdx) {
      mine = true;
      if (state.phase === 'place') html = esc(_t('dv_place_joker'));
      else if (state.phase === 'guess') html = esc(_t('dv_guess_or_pass'));
      else html = esc(_t('dv_please_draw'));
    } else {
      html = esc(_t('dv_waiting'));
    }

    window.CardTable.status(table, html, mine);
  }

  function renderActions(state, myIdx) {
    if (!(myIdx >= 0) || state.winner !== null) {
      window.CardTable.setHtml(table.actions, '');
      return;
    }
    var isMyTurn = state.currentPlayer === myIdx;
    var esc = window.CardTable.esc;
    var html = '';

    if (isMyTurn && state.phase === 'draw') {
      html = '<button class="btn ct-primary" id="dvDrawBtn">' + esc(_t('dv_draw')) + '</button>';
    } else if (isMyTurn && state.phase === 'guess') {
      var canTarget = _selTarget >= 0 && _selTileIdx >= 0;
      var canPass = !!state.guessedThisTurn;
      html =
        '<button class="btn ct-primary" id="dvGuessBtn"' + (canTarget ? '' : ' disabled') + '>' + esc(_t('dv_guess_btn')) + '</button>' +
        '<button class="btn" id="dvGuessJokerBtn"' + (canTarget ? '' : ' disabled') + '>' + esc(_t('dv_guess_joker')) + '</button>' +
        '<button class="btn" id="dvPassBtn"' + (canPass ? '' : ' disabled') + '>' + esc(_t('dv_pass')) + '</button>';
    }

    window.CardTable.setHtml(table.actions, html);
    var dBtn = table.actions.querySelector('#dvDrawBtn');
    if (dBtn && !dBtn._dvBound) { dBtn._dvBound = true; dBtn.addEventListener('click', function() { window._dvDraw(); }); }
    var gBtn = table.actions.querySelector('#dvGuessBtn');
    if (gBtn && !gBtn._dvBound) { gBtn._dvBound = true; gBtn.addEventListener('click', function() { window._dvGuess(); }); }
    var gjBtn = table.actions.querySelector('#dvGuessJokerBtn');
    if (gjBtn && !gjBtn._dvBound) { gjBtn._dvBound = true; gjBtn.addEventListener('click', function() { window._dvGuessJoker(); }); }
    var pBtn = table.actions.querySelector('#dvPassBtn');
    if (pBtn && !pBtn._dvBound) { pBtn._dvBound = true; pBtn.addEventListener('click', function() { window._dvPass(); }); }
  }

  function mergeState(incoming) {
    if (!incoming) return _state;
    if (_state && _state.winner !== null && incoming.winner === null) {
      _state = null;
    }
    if (incoming.tiles && incoming.tiles.length > 0) {
      _state = incoming;
      return _state;
    }
    if (!_state) {
      _state = {};
      for (var k in incoming) _state[k] = incoming[k];
      return _state;
    }
    if (incoming.currentPlayer !== undefined) _state.currentPlayer = incoming.currentPlayer;
    if (incoming.winner !== undefined) _state.winner = incoming.winner;
    if (incoming.phase !== undefined) _state.phase = incoming.phase;
    if (incoming.penaltyPlayer !== undefined) _state.penaltyPlayer = incoming.penaltyPlayer;
    if (incoming.lastGuessResult !== undefined) _state.lastGuessResult = incoming.lastGuessResult;
    return _state;
  }

  function validateTarget(state, myIdx) {
    if (!(myIdx >= 0) || state.currentPlayer !== myIdx || state.phase !== 'guess' || state.winner !== null) {
      _selTarget = -1;
      _selTileIdx = -1;
      return;
    }
    if (_selTarget < 0 || _selTarget >= state.tiles.length || _selTarget === myIdx ||
        (state.eliminated && state.eliminated[_selTarget])) {
      _selTarget = -1;
      _selTileIdx = -1;
      return;
    }
    var tgtTiles = state.tiles[_selTarget] || [];
    var tgtRev = (state.numRevealed && state.numRevealed[_selTarget]) || [];
    if (_selTileIdx < 0 || _selTileIdx >= tgtTiles.length || tgtRev[_selTileIdx]) {
      _selTarget = -1;
      _selTileIdx = -1;
    }
  }

  window._dvPickTile = function(pIdx, tIdx) {
    if (!_state || !table) return;
    if (_state.currentPlayer !== _selfIdx || _state.phase !== 'guess' || _state.winner !== null) return;
    _selTarget = pIdx;
    _selTileIdx = tIdx;
    renderOpponents(_state, _selfIdx);
    renderCenter(_state, _selfIdx);
    renderActions(_state, _selfIdx);
  };

  window._dvPickNum = function(n) {
    _selNum = n;
    if (!_state || !table) return;
    renderCenter(_state, _selfIdx);
  };

  window._dvDraw = function() {
    window.makeGameMove({});
  };

  window._dvPlace = function(pos) {
    window.makeGameMove({ placeIndex: pos });
  };

  window._dvRevealOwn = function(tIdx) {
    window.makeGameMove({ revealIndex: tIdx });
  };

  window._dvGuess = function() {
    if (_selTarget < 0 || _selTileIdx < 0) return;
    window.makeGameMove({
      targetPlayer: _selTarget,
      tileIndex: _selTileIdx,
      guessNum: _selNum,
      continueGuess: true
    });
  };

  window._dvGuessJoker = function() {
    if (_selTarget < 0 || _selTileIdx < 0) return;
    window.makeGameMove({
      targetPlayer: _selTarget,
      tileIndex: _selTileIdx,
      guessJoker: true,
      continueGuess: true
    });
  };

  window._dvPass = function() {
    window.makeGameMove({ pass: true });
  };

  window.gameRenderers.set('davinci', {
    init: function(container) {
      window.injectStylesOnce('davinci-styles', STYLES);
      _state = null;
      _selfIdx = -1;
      _selTarget = -1;
      _selTileIdx = -1;
      _selNum = 0;
      drawSeen = undefined;
      _revSeen = null;
      _prevElim = null;
      _flips = {};
      table = window.CardTable.mount(container, { theme: 'slate', id: 'dvWrap', keepActions: true });
    },

    render: function(state, container, playerIndex, winner) {
      if (!table) this.init(container);
      state = mergeState(state);
      if (!state || !state.tiles || state.tiles.length === 0) return;
      var myIdx = (typeof playerIndex === 'number' && playerIndex >= 0) ? playerIndex : -1;
      _selfIdx = myIdx;
      validateTarget(state, myIdx);

      var revNow = {};
      var newKeys = [];
      trackReveals(state, revNow, newKeys);

      renderOpponents(state, myIdx);
      renderCenter(state, myIdx);
      renderStatus(state, myIdx);
      renderHand(state, myIdx);
      renderActions(state, myIdx);

      _revSeen = revNow;
      if (newKeys.length) {
        var list = [];
        for (var i = 0; i < newKeys.length; i++) {
          var rk = newKeys[i];
          var el = table.root.querySelector('[data-rk="' + rk + '"]');
          if (el && _flips[rk]) list.push({ el: el, f: _flips[rk] });
        }
        flipRevealed(list);
      }
    }
  });
})();
