// public/js/room-client.js
(function() {
  const el = {};
  function cacheElements() {
    ['notifyBar','status','overlay','boardArea','waitingRoom','waitingSlots','waitingStatus','playerBar','resultOverlay','resultText','resultSub','gameStage','gameActions','profileEdit','readyBtn','startGameBtn','addBotBtn','gameOptions','seatSwapModal','seatSwapGrid','seatSwapHint','nameInput','avatarEmoji','qrImage','qrRoomCode','roomBadge','muteBtn','gameMenuBtn','fsEnterBtn','fsExitBtn','shareLinkBtn'].forEach(function(id) {
      el[id] = document.getElementById(id);
    });
  }
  cacheElements();

  const saved = GNSession.get() || {};
  let game = saved.game || null;
  const roomId = saved.roomId || null;
  let playerIndex = parseInt(saved.playerIndex);
  let resumeToken = saved.resumeToken || null; // changes when the server gives us a new seat
  const roomHost = GNSession.validHost(saved.host); // '' or another device's ip:port


  let ws, state, players, currentRenderer;
  let currentRendererKey = null;  // 麻将四川/广东切换时据此重新 init
  let roomMinPlayers = 0;     // from the server; 0 until room_joined arrives
  let roomNightmare = false; // this game's bot has a nightmare level
  let roomPhase = 'lobby';   // 'lobby' | 'ready' | 'playing'
  let isHost = false;
  let myReady = false;
  let terminalRoomError = false;
  let leavingOnPurpose = false; // the app itself is navigating away: no beforeunload prompt
  let seatSwapFromIndex = null;
  let resultHapticPlayed = false;
  let resultEpoch = 0;
  let resultHandledForGameEnd = false;
  // The result page plays its entrance once, and only for a game this page saw running:
  // a rebroadcast of the final state or a reconnect to a finished game just shows it.
  let resultRevealArmed = false;
  let spectating = false;   // joined mid-game: watching, seated at the next game (server sends playerIndex -1)
  let spectators = [];      // [{name, avatar}] watching this game
  let nudgeCooldownUntil = 0;

  const emotesUI = (window.GNUI && typeof window.GNUI.emotes === 'function')
    ? window.GNUI.emotes({
        onSend: function(id) {
          if (ws && ws.readyState === 1) {
            ws.send(JSON.stringify({ type: 'emote', id: id }));
          }
        },
        getGame: function() {
          return rendererKeyFor(game);
        }
      })
    : null;

  // "Show me a move" for the player whose turn it is (ui/hint.js)
  const hintUI = window.GNUI && typeof window.GNUI.hint === 'function'
    ? window.GNUI.hint({
        ask: function() { send('hint'); },
        renderer: function() { return currentRenderer; },
        offered: function() {
          return roomPhase === 'playing' && !spectating && !!traits().hint && roomOptions.hints !== 0 &&
            !!state && (state.winner === null || state.winner === undefined) &&
            state.phase !== 'over' && state.phase !== 'finished' && state.phase !== 'gameover' && state.gameOver !== true;
        }
      })
    : null;
  function syncHint() { if (hintUI) hintUI.sync(wasMyTurn); }

  function resetResultWaitState() {
    resultEpoch += 1;
    resultHandledForGameEnd = false;
    syncAnnounceBlock();
  }

  function syncAnnounceBlock() {
    if (window.Motion && typeof Motion.setAnnounceBlocked === 'function') {
      Motion.setAnnounceBlocked(!!(el.overlay && el.overlay.style.display && el.overlay.style.display !== 'none'));
    }
  }

  function hideResultOverlay() {
    if (el.overlay) el.overlay.style.display = 'none';
    syncAnnounceBlock();
  }

  el.roomBadge.textContent = roomId;

  // ---- Game name lookup ----
  function _gt(id) {
    // Cantonese mahjong has no lobby entry of its own; an AI client can still open such a room
    return window.gameCatalog && window.gameCatalog.byId(id === 'mahjong-cantonese' ? 'mahjong-sichuan' : id)
      || { name: id, icon: '?', maxPlayers: 4, supportsAI: true };
  }

  // What is special about a game (fullscreen, solo, side panels...): the TRAITS table in game-catalog.js
  function traits(id) { return window.gameCatalog && window.gameCatalog.traits ? window.gameCatalog.traits(id || game) : {}; }
  function seatsNeeded() { return roomMinPlayers || (traits().solo ? 1 : 2); }

  let roomOptions = {};
  let match = null; // best-of-N score for board games, from the server
  let prevPlayerCount = 0;
  let gameInfo = _gt(game);
  let plan = null; // the games night the host planned (js/ui/night-plan.js)
  let night = null; // tonight's score sheet, kept by the server (null until a game was finished)
  let votes = {};   // { gameId: [names] }: what people would like to play next

  function notify(msg) {
    const bar = el.notifyBar;
    if (!bar) return;
    bar.textContent = msg;
    bar.classList.add('show');
    clearTimeout(bar._timer);
    bar._timer = setTimeout(function() {
      bar.classList.remove('show');
      bar._timer = null;
    }, 2500);
  }

  // Toast for in-game hints (UNO draw/challenge, restart requests, etc.)
  window.showToast = function(msg) {
    notify(msg);
  };
  function showToast(msg) { notify(msg); }
  function tf(key) { var args = Array.prototype.slice.call(arguments, 1); return String(_t(key)).replace(/%s/g, function() { return args.shift(); }); }

  // What the files in js/room/ see of this room: always the current values, never copies
  const roomView = {
    get game() { return game; }, get info() { return gameInfo; }, get phase() { return roomPhase; },
    get state() { return state; }, get match() { return match; }, get options() { return roomOptions; },
    get players() { return players; }, get playerIndex() { return playerIndex; }, get isHost() { return isHost; },
    get spectating() { return spectating; }, get nightmare() { return roomNightmare; },
    traits, isMatchGame, tf, send,
    refresh: function() { updateWaitingRoom(); },
    syncEmotes: function() { if (emotesUI) emotesUI.syncLayout(); syncHint(); }
  };
  const gameOptions = RoomParts.gameOptions(roomView);
  const stageInfo = RoomParts.stageInfo(roomView);
  const fullscreen = RoomParts.fullscreen(roomView);

  function clearExpiredRoomAndReturn() {
    if (emotesUI) emotesUI.setJoined(false);
    fullscreen.leave();
    terminalRoomError = true;
    GNSession.clear();
    if (ws) { try { ws.close(); } catch (e) {} }
    window.location.replace('/?roomExpired=1');
  }

  function getSlotColor(index) {
    const colors = ['#1a1a1a', '#c8a45c', '#d4695a', '#5a9e6f'];
    return colors[index % colors.length];
  }

  function setText(id, value) {
    var nd = document.getElementById(id);
    if (nd) nd.textContent = value || '';
  }

  function renderFacts(id, values) {
    var nd = document.getElementById(id);
    if (!nd) return;
    nd.innerHTML = values.filter(Boolean).map(function(value) {
      return '<span>' + value + '</span>';
    }).join('');
  }

  function renderMetaPills(id, values) {
    var nd = document.getElementById(id);
    if (!nd) return;
    nd.innerHTML = values.filter(Boolean).map(function(value) {
      return '<span class="meta-pill">' + value + '</span>';
    }).join('');
  }

  function roomContextSummary() {
    var parts = [];
    if (gameInfo && gameInfo.name) parts.push(gameInfo.name);
    if (roomId) parts.push(_t('room') + ' ' + roomId);
    return parts.join(' · ');
  }

  function seatSummary(index) {
    const player = players ? players.find(function(p) { return p.index === index; }) : null;
    if (!player) return { title: _t('empty_seat'), meta: _t('swap_hint') };
    var meta = [];
    if (player.isHost) meta.push(_t('host'));
    if (player.isBot) meta.push('AI');
    if (!player.isBot) meta.push(player.ready ? _t('ready_status') : _t('not_ready'));
    return { title: player.name, meta: meta.join(' · ') };
  }

  function openSeatSwapModal(fromIndex, maxSlots) {
    seatSwapFromIndex = fromIndex;
    const modal = el.seatSwapModal;
    const grid = el.seatSwapGrid;
    const hint = el.seatSwapHint;
    if (!modal || !grid || !hint) return;

    const origin = seatSummary(fromIndex);
    hint.textContent = _t('swap_hint_full');
    grid.innerHTML = '';

    for (let i = 0; i < maxSlots; i++) {
      const summary = seatSummary(i);
      const btn = document.createElement('button');
      btn.className = 'seat-swap-option' + (i === fromIndex ? ' current' : '');
      btn.dataset.seatIndex = String(i);
      btn.disabled = i === fromIndex;
      btn.innerHTML =
        '<div class="seat-swap-slot">' + _t('seat_label') + (i + 1) + '</div>' +
        '<div class="seat-swap-player">' + escapeHtml(summary.title) + '</div>' +
        '<div class="seat-swap-tags">' + summary.meta + '</div>';
      btn.addEventListener('click', function() {
        const toIdx = parseInt(this.dataset.seatIndex, 10);
        if (Number.isNaN(toIdx) || toIdx === seatSwapFromIndex) return;
        send('swap_seat', { fromIndex: seatSwapFromIndex, toIndex: toIdx });
        closeSeatSwapModal();
      });
      grid.appendChild(btn);
    }

    modal.style.display = 'flex';
  }

  function closeSeatSwapModal() {
    const modal = el.seatSwapModal;
    if (modal) modal.style.display = 'none';
    seatSwapFromIndex = null;
  }

  function updateSharedShell() {
    setText('activeGameName', gameInfo.name);
    setText('activeGameSubtitle', roomContextSummary());
    setText('stageGameName', gameInfo.name);
    setText('waitingGameName', gameInfo.name);
    setText('waitingGameSubtitle', gameInfo.description || gameInfo.subtitle || '');
    setText('stageRoomFacts', roomContextSummary() + ' · ' + (gameInfo.supportsAI ? _t('can_add_bot') : _t('pvp_only')));
    renderMetaPills('waitingMeta', [gameInfo.category, gameInfo.players, gameInfo.duration]);
    renderFacts('stageMeta', [gameInfo.category, gameInfo.players, gameInfo.duration]);
    // Show connecting status until first server response arrives
    document.title = 'GameNest — ' + _t('room');
    el.waitingStatus.textContent = _t('connecting_room');
  }

  // ---- WebSocket ----
  function send(type, data) {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(data === undefined ? { type } : { type, data }));
    }
  }

  function i18nStatic() {
    if (typeof _t !== 'function') return;
    var nd;
    nd = document.getElementById('tutorialBtn');
    if (nd) nd.textContent = _t('view_rules');
    nd = document.querySelector('.qr-hint');
    if (nd) nd.textContent = _t('scan_join');
    if (el.readyBtn) el.readyBtn.textContent = _t('ready');
    if (el.addBotBtn) el.addBotBtn.textContent = _t('add_bot');
    if (el.startGameBtn) el.startGameBtn.textContent = _t('start_game');
    nd = document.querySelector('.back-btn');
    if (nd) {
      // The words sit in their own span so phones can show just the arrow during a game.
      var backLabel = document.createElement('span');
      backLabel.className = 'back-label';
      backLabel.textContent = _t('back_to_lobby').replace(/^←\s*/, '');
      nd.textContent = '←';
      nd.appendChild(backLabel);
      nd.setAttribute('aria-label', backLabel.textContent);
    }
    nd = document.querySelector('.seat-swap-close');
    if (nd) nd.textContent = _t('cancel');
    nd = document.querySelector('.seat-swap-card strong');
    if (nd) nd.textContent = _t('swap_seat');
    if (el.seatSwapHint) el.seatSwapHint.textContent = _t('swap_hint_full');
    nd = document.getElementById('avatarDisplay');
    if (nd) nd.setAttribute('aria-label', _t('choose_avatar'));
    if (el.nameInput) el.nameInput.placeholder = _t('name_placeholder');
    if (el.overlay) {
      var btns = el.overlay.querySelectorAll('.btn-outline:not(#resultViewBoard):not(#resultChangeGame)');
      if (btns.length >= 2) {
        btns[0].textContent = _t('return_to_room');
        btns[1].textContent = _t('back_to_lobby');
      }
      var viewBtn = document.getElementById('resultViewBoard');
      if (viewBtn) viewBtn.textContent = _t('view_board');
      var accentBtn = el.overlay.querySelector('.btn-accent');
      if (accentBtn) accentBtn.textContent = _t('play_again');
    }
    var restartBtns = document.querySelectorAll('#gameActions .btn-outline');
    if (restartBtns.length > 0) restartBtns[0].textContent = _t('restart');
    if (restartBtns.length > 1) restartBtns[1].textContent = _t('return_to_room');
    if (el.gameMenuBtn) el.gameMenuBtn.setAttribute('aria-label', _t('ui_menu'));
    if (el.fsEnterBtn) {
      el.fsEnterBtn.setAttribute('aria-label', _t('ui_fullscreen'));
      el.fsEnterBtn.title = _t('ui_fullscreen');
    }
    if (el.fsExitBtn) {
      el.fsExitBtn.setAttribute('aria-label', _t('ui_exit_fullscreen'));
      el.fsExitBtn.title = _t('ui_exit_fullscreen');
    }
    document.title = gameInfo ? (gameInfo.name || 'GameNest') : 'GameNest';
  }
  i18nStatic();

  function connect() {
    if (ws) { try { ws.close(); } catch(e) {} }
    ws = new WebSocket(GNSession.socketURL(roomHost));
    const sock = ws;
    ws.onopen = () => {
      joinRoom();
      if (document.visibilityState === 'hidden') send('page_hidden', { hidden: true });
    };

    const handlers = {
      room_joined(msg) {
        handleRoomJoined(msg);
      },
      room_created(msg) {
        handleRoomJoined(msg);
      },
      game_state(msg) {
        var wasRestart = false;
        if (msg.state && (msg.state.winner === null || msg.state.winner === undefined)) {
          resultHapticPlayed = false;
          resetResultWaitState();
        }
        if (state && state.winner != null && msg.state &&
            (msg.state.winner === null || msg.state.winner === undefined)) {
          wasRestart = true;
          if (typeof unregisterAllActions === 'function') unregisterAllActions();
          currentRenderer = null;
          currentRendererKey = null;
          const container = el.boardArea;
          if (container) container.innerHTML = '';
          // Host started a new game: non-hosts drop their result overlay.
          if (!isHost && typeof window._updateOverlayForNewGame === 'function') {
            window._updateOverlayForNewGame();
          }
        }
        // round_end 设的 roundScores 会被 game_state 的整体替换覆盖；
        // phase 仍是 over 时把它保留下来，供结算面板显示本局加减分
        var prevRoundScores = state && state.roundScores;
        state = msg.state || state;
        if (state && !state.roundScores && prevRoundScores && state.phase === 'over') {
          state.roundScores = prevRoundScores;
        }
        players = msg.players || players;
        window._players = players;
        syncHost();
        if (msg.match !== undefined) match = msg.match;
        roomPhase = 'playing';
        applySpectatorMsg(msg);
        turnCue(msg.yourTurn);
        showGame();
        updatePlayerBar();
        renderGame();
        showTurnBanner();
      },
      game_started(msg) {
        var fromRoom = el.waitingRoom.style.display !== 'none';
        var sb = fromRoom && endStart() ? el.startGameBtn.getBoundingClientRect() : null;
        resultHapticPlayed = false;
        resetResultWaitState();
        state = msg.state;
        if (msg.match !== undefined) match = msg.match;
        players = msg.players;
        window._players = players;
        syncHost();
        roomPhase = 'playing';
        applySpectatorMsg(msg);
        turnKnown = true; // a game starting in front of us, not one we walked in on
        turnCue(msg.yourTurn);
        showGame();
        updatePlayerBar();
        renderGame();
        showTurnBanner();
        fullscreen.autoLandscape();
        if (fromRoom) revealStage(sb && sb.width ? { x: sb.left + sb.width / 2, y: sb.top + sb.height / 2 } : null);
      },
      // Small incremental update (drawguess strokes) applied by the renderer without a full re-render
      game_delta(msg) {
        if (currentRenderer && currentRenderer.applyDelta) currentRenderer.applyDelta(msg.delta, el.boardArea);
      },
      // Host started a new game: non-hosts should drop their result overlay
      // and see "continue" instead of "play again".
      game_restart(msg) {
        resetResultWaitState();
        if (!isHost) {
          if (typeof window._updateOverlayForNewGame === 'function') {
            window._updateOverlayForNewGame();
          }
        }
      },
      round_end(msg) {
        if (state) {
          state.cumulativeScore = msg.cumulativeScore;
          state.dealerIndex = msg.dealerIndex;
          state.roundNumber = msg.roundNumber;
          state.winners = msg.winners;
          state.roundScores = msg.roundScores;
        }
        renderGame();
      },
      // Non-host asked to restart: notify the host.
      restart_requested(msg) {
        if (isHost) {
          showToast(tf('restart_request_notify', msg.by || 'Player'));
        }
      },
      // Host removed this player from the room: clear local state and go back to lobby.
      kicked(msg) {
        if (emotesUI) emotesUI.setJoined(false);
        resetResultWaitState();
        fullscreen.leave();
        terminalRoomError = true;
        GNSession.clear();
        if (ws) { try { ws.close(); } catch (e) {} }
        window.location.replace('/?kicked=1');
      },
      host_changed(msg) {
        var wasHost = isHost;
        (players || []).forEach(function(p) { p.isHost = !p.isBot && p.index === msg.hostIndex; });
        syncHost();
        syncGameActions();
        syncChangeGame();
        syncPlan();
        if (wasHost !== isHost) GamePicker.close();
        showToast(msg.hostIndex === playerIndex ? _t('host_you') : tf('host_changed', msg.name || 'Player'));
      },
      room_update(msg) {
        players = msg.players || players;
        roomPhase = msg.phase || roomPhase;
        if (msg.options) roomOptions = msg.options;
        if (msg.isPrivate !== undefined) roomOptions.isPrivate = !!msg.isPrivate;
        updateWaitingRoom();
      },
      player_index_updated(msg) {
        if (msg.spectator === false) { spectating = false; syncSpectatorBanner(); }
        playerIndex = msg.playerIndex;
        GNSession.set({ playerIndex: msg.playerIndex });
        // 多局比赛换边：提示这一局的先后手
        if (roomPhase === 'playing' && match) showToast(_t(msg.playerIndex === 0 ? 'match_swap_first' : 'match_swap_second'));
        updateWaitingRoom();
      },
      player_joined(msg) {
        if (Array.isArray(msg.spectators)) {
          if (msg.spectators.length > spectators.length) {
            var newcomer = msg.spectators[msg.spectators.length - 1];
            notify('\u{1F440} ' + tf('spectator_joined', newcomer.name || _t('player')));
          }
          spectators = msg.spectators;
        }
        handlePlayerChange(msg, 'player_joined');
      },
      // Same room, another game. A page that has already drawn a board loads afresh, so nothing of
      // the old game (animation loops, key handlers) can live on.
      game_changed(msg) {
        GNSession.set({ game: msg.game, playerIndex: msg.playerIndex });
        if (currentRendererKey || boardUsed) {
          try { if (!isHost) sessionStorage.setItem('_gameChanged', '1'); } catch (e) {}
          leavingOnPurpose = true;
          terminalRoomError = true; // no reconnect from this page any more
          window.location.replace(window.location.href);
          return;
        }
        gameOptions.closeSheet();
        GamePicker.close();
        game = msg.game;
        gameInfo = _gt(game);
        state = null;
        match = null;
        roomOptions = {};
        votes = {};
        prevPlayerCount = (msg.players || []).length;
        handleRoomJoined(msg);
        if (!isHost) showToast(tf('gp_changed', gameInfo.name));
      },
      votes(msg) {
        votes = msg.votes || {};
        GamePicker.update({ votes: votes, humans: humanCount(), myName: myName() });
        syncChangeGame();
        if (msg.game && isHost && msg.by !== myName()) showToast(tf('gp_vote_msg', msg.by, _gt(msg.game).name));
      },
      night_update(msg) {
        night = msg.night || null;
        var wasOver = !!(plan && plan.over);
        if (msg.plan !== undefined) plan = msg.plan;
        syncNight();
        if (!plan) return;
        if (plan.over && !wasOver) {
          // the last game's own result comes first; skipping the last game shows the champion at once
          clearTimeout(championTimer);
          championTimer = setTimeout(window.openChampion, roomPhase === 'playing' ? 2600 : 0);
        }
      },
      // The host wants to start: shake the Ready button so it is easy to find.
      ready_nudge(msg) {
        showToast(tf('ready_nudge_msg', msg.by || _t('player')));
        var btn = el.readyBtn;
        if (btn && !myReady) {
          btn.classList.remove('nudge-shake');
          void btn.offsetWidth; // restart the animation on a second nudge
          btn.classList.add('nudge-shake');
          setTimeout(function() { btn.classList.remove('nudge-shake'); }, 1200);
        }
        if (window.GNHaptics) GNHaptics.play('turn');
      },
      // A spectator dropped or left: only the watcher list changes.
      spectators_update(msg) {
        if (Array.isArray(msg.spectators)) spectators = msg.spectators;
      },
      // Someone watching (joined mid-game) is waiting for this game to end.
      spectator_nudge(msg) {
        showToast(tf('spectator_nudge_msg', msg.name || _t('player')));
      },
      hint(msg) {
        if (hintUI && wasMyTurn) hintUI.show(msg);
      },
      emote(msg) {
        if (emotesUI) emotesUI.showIncoming(msg);
      },
      player_left(msg) {
        handlePlayerChange(msg, 'player_left');
      },
      // Someone left for good mid-game and a bot plays their seat on, or they came back to it.
      // The server sends the game state right after, so only the names change here.
      seat_taken_over(msg) {
        handleSeatHolder(msg, 'seat_taken_over');
      },
      seat_returned(msg) {
        handleSeatHolder(msg, 'seat_returned');
      },
      // The table waits for one person and we are the host: what now?
      seat_waiting(msg) {
        SeatWait.ask(msg, function(action) { send('seat_decision', { index: msg.index, action: action }); });
        if (window.GNHaptics) GNHaptics.play('turn');
      },
      seat_waiting_over(msg) {
        SeatWait.close(msg.index);
      },
      // It is us they are waiting for
      seat_nudge() {
        showToast(_t('seat_nudge'));
        if (window.GNHaptics) GNHaptics.play('turn');
      },
      // The host let a bot play our seat: it is ours again as soon as we want it
      seat_lent() {
        SeatWait.lent(joinRoom);
      },
      error(msg) {
        if (msg.code === 'ROOM_NOT_FOUND' || (!state && /房间不存在|房间已结束/.test(msg.message || ''))) {
          clearExpiredRoomAndReturn();
          return;
        }
        // UNO-specific hints: show a toast instead of a harsh error.
        if (msg.code === 'uno_have_playable_card') {
          showToast(_t('uno_have_playable_hint'));
          return;
        }
        if (msg.code === 'uno_cannot_play_card') {
          showToast(_t('uno_cannot_play'));
          return;
        }
        if (msg.code === 'g_not_your_turn') {
          showToast(_t('uno_opponent_turn'));
          return;
        }
        if (endStart() && el.startGameBtn) {
          el.startGameBtn.classList.remove('is-refused');
          void el.startGameBtn.offsetWidth; // restart the shake on a second refusal
          el.startGameBtn.classList.add('is-refused');
        }
        const ws2 = el.waitingStatus;
        if (ws2) {
          ws2.textContent = msg.message;
          setTimeout(() => {
            if (el.waitingStatus) el.waitingStatus.textContent = '';
          }, 3000);
        }
        // Renderers may handle the error in their own UI (return true); otherwise toast it so an
        // illegal move never fails silently
        var handled = typeof window._gameErrorHandler === 'function' && window._gameErrorHandler(msg.message) === true;
        if (!handled && msg.message && state) showToast(msg.message);
      }
    };

    function handleRoomJoined(msg) {
      SeatWait.close(); // the server asks again if it still wants to know
      SeatWait.returned();
      resultRevealArmed = false;
      turnKnown = false;
      barOut = null;
      // The seat can change while this page was away (a spectator seated by a restart): trust the server.
      if (typeof msg.playerIndex === 'number') {
        playerIndex = msg.playerIndex;
        GNSession.set({ playerIndex: msg.playerIndex });
      }
      roomPhase = msg.phase || roomPhase; // the spectator banner checks the phase
      applySpectatorMsg(msg);
      state = msg.state || state;
      players = msg.players || players;
      window._players = players;
      roomPhase = msg.phase || 'lobby';
      if (msg.minPlayers) roomMinPlayers = msg.minPlayers;
      if (msg.botNightmare !== undefined) roomNightmare = !!msg.botNightmare;
      if (msg.options) roomOptions = msg.options;
      if (msg.isPrivate !== undefined) roomOptions.isPrivate = !!msg.isPrivate;
      if (msg.match !== undefined) match = msg.match;
      if (msg.night !== undefined) night = msg.night;
      if (msg.plan !== undefined) plan = msg.plan;
      if (msg.votes) votes = msg.votes;
      turnCue(roomPhase === 'playing' && msg.yourTurn); // nobody may move until we do: no other message will say so
      if (msg.resumeToken && msg.resumeToken !== resumeToken) {
        // Our old seat was gone: this is a new one, still with the default name
        resumeToken = msg.resumeToken;
        GNSession.set({ resumeToken: resumeToken });
        GNSession.sendProfile(ws);
      }
      restoreSavedOptions(msg);
      if (emotesUI) emotesUI.setJoined(true);
      updateWaitingRoom();
      if (roomPhase === 'playing') {
        showGame();
        renderGame();
      }
      try {
        if (sessionStorage.getItem('_gameChanged')) {
          sessionStorage.removeItem('_gameChanged');
          showToast(tf('gp_changed', gameInfo.name));
        }
      } catch (e) {}
      tellApp();
    }

    // The Android app keeps the room alive in the background and shows how it is going in a notification
    function tellApp() {
      try {
        if (window.GameNestNative && window.GameNestNative.setRoom) {
          window.GameNestNative.setRoom(JSON.stringify({ token: resumeToken, host: roomHost, game: game, title: gameInfo && gameInfo.name || 'GameNest', lang: window.__UI_LANG || window.__ACTIVE_LANG || 'zh' }));
        }
      } catch (e) {}
    }

    // A fresh room (no options set yet) gets the host's last options for this game back.
    function restoreSavedOptions(msg) {
      if (roomPhase === 'playing' || !msg.options) return;
      const me = (msg.players || []).find(function(p) { return p.index === playerIndex && !p.isBot; });
      if (!me || !me.isHost) return;
      if (Object.keys(msg.options).some(function(k) { return k !== 'isPrivate'; })) return;
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem('gn_opts_' + game) || 'null'); } catch (e) {}
      if (!saved || typeof saved !== 'object') return;
      Object.keys(saved).forEach(function(k) {
        roomOptions[k] = saved[k];
        send('set_option', { key: k, value: saved[k] });
      });
    }

    function handleSeatHolder(msg, key) {
      players = msg.players || players;
      window._players = players;
      syncHost();
      updatePlayerBar();
      showToast(tf(key, msg.name || _t('player')));
    }

    function handlePlayerChange(msg, type) {
      const newCount = (msg.players || players || []).length;
      const humanPlayers = (msg.players || []).filter(function(p) { return !p.isBot; });
      if (type === 'player_joined' && newCount > prevPlayerCount) {
        const latest = humanPlayers[humanPlayers.length - 1];
        if (latest && latest.index !== playerIndex) {
          notify('👋 ' + latest.name + ' ' + _t('joined_room'));
        }
      } else if (type === 'player_left' && newCount < prevPlayerCount) {
        notify('🚪 ' + _t('left_room'));
      }
      prevPlayerCount = newCount;
      players = msg.players || players;
      syncHost();
      roomPhase = msg.phase || roomPhase;
      if (roomPhase === 'playing') {
        showGame();
        updatePlayerBar();
        if (plan) syncPlan(); // one more person can rule out the next game
        // Someone closing the page after the last move must not take the result away from the rest
        if (isGameFinished()) return;
        renderGame();
      } else {
        updateWaitingRoom();
      }
      if (type === 'player_left') {
        resetResultWaitState();
        el.status.textContent = _t('opponent_left');
        hideResultOverlay();
      }
    }

    // Server message type -> handler. A Map lookup (not obj[msg.type]) so a crafted type name can
    // never reach an inherited or non-handler property (CodeQL js/unvalidated-dynamic-method-call).
    const handlerMap = new Map(Object.entries(handlers));

    ws.onmessage = (e) => {
      const msg = JSON.parse(window._fromServer(e.data));
      GNSession.touch();
      if (msg.state && window.ServerClock) window.ServerClock.stamp(msg.state);

      if (msg.type !== 'error') {
        var bar = el.notifyBar;
        if (bar && bar._timer === 0) {
          bar.classList.remove('show');
          bar._timer = null;
        }
      }

      const handler = handlerMap.get(msg.type);
      if (typeof handler === 'function') handler(msg);
    };
    ws.onclose = () => {
      if (sock !== ws) return; // superseded by a newer socket
      if (!terminalRoomError) {
        var bar = el.notifyBar;
        if (bar) {
          bar.textContent = _t('reconnecting') || 'Disconnected. Reconnecting…';
          bar.classList.add('show');
          clearTimeout(bar._timer);
          bar._timer = 0;
        }
        setTimeout(reconnectIfClosed, 1500);
      }
    };
    ws.onerror = () => {};
  }

  function joinRoom() {
    send('join_room', { roomId, resumeToken, lang: window.__UI_LANG || window.__ACTIVE_LANG || 'zh' });
  }

  // Connect only when no socket is open or opening (retry timer and visibilitychange both use this).
  function reconnectIfClosed() {
    if (terminalRoomError) return;
    if (ws && (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN)) return;
    connect();
  }

  // While connected the seat is ours however quiet the room is: keep the saved session from expiring.
  setInterval(function() {
    if (ws && ws.readyState === WebSocket.OPEN) GNSession.touch();
  }, 60000);

  // Returning to the page (phone unlocked / tab switched back): reconnect now instead of waiting.
  document.addEventListener('visibilitychange', function() {
    var visible = document.visibilityState === 'visible';
    if (ws && ws.readyState === WebSocket.OPEN) {
      send('page_hidden', { hidden: !visible });
      if (visible && SeatWait.isLent()) joinRoom(); // back from another app: take the seat again
    } else if (visible && ws) reconnectIfClosed();
    syncWakeLock();
  });

  // ---- Mobile play helpers: wake lock, your-turn cue, leave warning ----
  // wakeLock / share / clipboard exist only in secure contexts (not http://192.168.x.x): always feature-detect.
  let wakeLock = null;
  let wakeLockPending = false;
  let screenKeptOn = false; // Android app only
  function syncWakeLock() {
    var native = window.GameNestNative;
    if (native && native.setKeepScreenOn) { // the Android app: a WebView has no navigator.wakeLock
      if (screenKeptOn !== (roomPhase === 'playing')) native.setKeepScreenOn(screenKeptOn = !screenKeptOn);
      return;
    }
    try {
      if (roomPhase !== 'playing' || document.visibilityState !== 'visible') {
        if (wakeLock) { wakeLock.release().catch(function() {}); wakeLock = null; }
        return;
      }
      if (wakeLock || wakeLockPending || !navigator.wakeLock) return;
      wakeLockPending = true;
      navigator.wakeLock.request('screen').then(function(s) {
        wakeLockPending = false;
        wakeLock = s;
        s.addEventListener('release', function() { if (wakeLock === s) wakeLock = null; });
        if (roomPhase !== 'playing') syncWakeLock(); // phase ended while the request was in flight
      }).catch(function() { wakeLockPending = false; });
    } catch (e) { wakeLockPending = false; }
  }

  let muted = false;
  try { muted = localStorage.getItem('gn_muted') === '1'; } catch (e) {}
  function renderMuteBtn() {
    if (!el.muteBtn) return;
    var label = _t('mute_toggle_title');
    el.muteBtn.textContent = muted ? '🔇' : '🔊';
    el.muteBtn.title = label;
    el.muteBtn.setAttribute('aria-label', label);
    el.muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }
  if (el.muteBtn) {
    renderMuteBtn();
    el.muteBtn.addEventListener('click', function() {
      muted = !muted;
      try { localStorage.setItem('gn_muted', muted ? '1' : '0'); } catch (e) {}
      renderMuteBtn();
    });
  }

  var gameMenuSheet = null;
  if (el.gameMenuBtn && window.GNUI && window.GNUI.sheet) {
    gameMenuSheet = window.GNUI.sheet({
      id: 'gameMenuSheet',
      title: _t('ui_menu'),
      onOpen: function(sheet) {
        var menu = document.createElement('div');
        menu.className = 'ui-sheet-menu';

        function addItem(label, onClick, isDanger) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ui-sheet-item' + (isDanger ? ' is-danger' : '');
          btn.textContent = label;
          btn.addEventListener('click', function() {
            onClick(btn);
          });
          menu.appendChild(btn);
          return btn;
        }

        addItem(_t('view_rules'), function() {
          sheet.close();
          var g = (window._effectiveGameKey ? window._effectiveGameKey() : null) || game;
          if (typeof showGameTutorial === 'function') showGameTutorial(g);
        });

        addItem(muted ? _t('ui_sound_off') : _t('ui_sound_on'), function(btn) {
          muted = !muted;
          try { localStorage.setItem('gn_muted', muted ? '1' : '0'); } catch (e) {}
          renderMuteBtn();
          btn.textContent = muted ? _t('ui_sound_off') : _t('ui_sound_on');
        });

        var canHaptic = (typeof navigator !== 'undefined' && !!navigator.vibrate) || !!(window.GameNestNative && window.GameNestNative.haptic);
        if (canHaptic) {
          var hapticsOn = true;
          try { hapticsOn = localStorage.getItem('gn_haptics') !== '0'; } catch (e) {}
          addItem(hapticsOn ? _t('ui_haptics_on') : _t('ui_haptics_off'), function(btn) {
            hapticsOn = !hapticsOn;
            try { localStorage.setItem('gn_haptics', hapticsOn ? '1' : '0'); } catch (e) {}
            btn.textContent = hapticsOn ? _t('ui_haptics_on') : _t('ui_haptics_off');
          });
        }

        addItem(_t(isHost ? 'gp_btn_host' : 'gp_btn_vote'), function() {
          sheet.close();
          window.openGamePicker();
        });
        if (isHost && !(plan && !plan.over)) {
          addItem(_t('np_title'), function() {
            sheet.close();
            window.openNightPlanner();
          });
        } else if (isHost) {
          addItem(NightPlan.nextText(plan, nextPlanned()), function() {
            sheet.close();
            window.planNext();
          });
        }
        if (night) {
          addItem(_t('nb_title'), function() {
            sheet.close();
            window.openNightBoard();
          });
        }

        if (roomPhase === 'playing') {
          addItem(_t('restart'), function() {
            sheet.close();
            window.doRestart();
          });
          if (isHost) {
            addItem(_t('return_to_room'), function() {
              sheet.close();
              window.doReturnToRoom();
            });
          }
        }

        addItem(_t('back_to_lobby'), function() {
          sheet.close();
          window.doLeaveRoom();
        }, true);

        sheet.setContent(menu);
      }
    });
    el.gameMenuBtn.addEventListener('click', function() {
      gameMenuSheet.open();
    });
  }

  // AudioContext starts suspended: create/resume it inside a user gesture.
  let audioCtx = null;
  document.addEventListener('pointerdown', function() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) {}
  }, { passive: true });

  function playTurnCue() {
    if (!muted) {
      try {
        if (audioCtx && audioCtx.state === 'running') {
          var osc = audioCtx.createOscillator();
          var gain = audioCtx.createGain();
          var t = audioCtx.currentTime;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(880, t);
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.exponentialRampToValueAtTime(0.15, t + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
          osc.connect(gain); gain.connect(audioCtx.destination);
          osc.start(t); osc.stop(t + 0.2);
        }
      } catch (e) {}
    }
    if (window.GNHaptics) GNHaptics.play('turn');
  }

  // Cue only on the not-my-turn -> my-turn transition, never on every broadcast.
  let wasMyTurn = false;
  let turnKnown = false;     // false right after joining or reconnecting: the first state is not news
  let bannerPending = false;
  function turnCue(mine) {
    mine = !!mine;
    if (mine && !wasMyTurn) {
      playTurnCue();
      bannerPending = turnKnown;
    }
    if (!mine) {
      bannerPending = false;
      if (window.Motion && Motion.clearTurnBanner) Motion.clearTurnBanner();
    }
    wasMyTurn = mine;
    turnKnown = true;
  }

  // currentPlayer is set in these too, but everyone acts at once or the game has its own host screen
  const NO_TURN_RING = ['sheeptile', 'truthdare', 'charades', 'turtlesoup', 'quizrace', 'reflexparty'];
  function isTurnOf(i) {
    return !!state && state.currentPlayer === i && i >= 0 &&
      (state.winner === null || state.winner === undefined) && NO_TURN_RING.indexOf(game) === -1;
  }

  // The ribbon is for tables whose "Your turn" pill is hidden, replaced or scrolled away;
  // where the pill is on screen it has just popped, and twice would be noise.
  function showTurnBanner() {
    if (!bannerPending) return;
    bannerPending = false;
    if (spectating || !isTurnOf(playerIndex) || !window.Motion || !Motion.turnBanner) return;
    requestAnimationFrame(function() { // after layout: the pill may just have been shown or hidden
      if (!wasMyTurn || roomPhase !== 'playing') return;
      var fs = document.body.classList.contains('gn-fs');
      var pill = el.status.getBoundingClientRect();
      if (!fs && pill.height > 0 && pill.top >= 0 && pill.bottom <= window.innerHeight) return;
      var top = fs ? 12 : el.boardArea.getBoundingClientRect().top + 10;
      Motion.turnBanner(_t('your_turn'), Math.max(12, Math.min(top, window.innerHeight * 0.3)));
    });
  }

  // Knocked out for the rest of the game (not just waiting to respawn)
  function isSeatOut(i) {
    if (!state) return false;
    if (Array.isArray(state.eliminated)) return !!state.eliminated[i];
    if (Array.isArray(state.alive)) return state.alive[i] === false;
    if (Array.isArray(state.snakes)) return !!state.snakes[i] && state.snakes[i].alive === false;
    return !!(Array.isArray(state.players) && state.players[i] && state.players[i].eliminated);
  }

  window.addEventListener('beforeunload', function(e) {
    if (roomPhase !== 'playing' || leavingOnPurpose || terminalRoomError) return;
    e.preventDefault();
    e.returnValue = '';
  });

  // Share link: URL is prefetched so navigator.share runs inside the click's user gesture.
  let shareUrl = null;
  function prefetchShareUrl() {
    if (shareUrl || !roomId) return;
    if (roomHost) { shareUrl = 'http://' + roomHost + '/?room=' + encodeURIComponent(roomId); return; }
    fetch('/api/share-url?room=' + encodeURIComponent(roomId))
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(j) {
        if (j && j.url) shareUrl = j.url;
        // GameNest in Docker, opened on localhost: no address that a phone could open
        else if (j && j.url === null) {
          document.querySelector('.qr-hint').textContent = _t('share_no_address');
          el.qrImage.style.display = 'none';
          el.shareLinkBtn.style.display = 'none';
          // Phones fold the hint away together with the QR code
          document.getElementById('qrToggleBtn').style.display = 'none';
          document.getElementById('qrArea').classList.add('qr-open');
        }
      })
      .catch(function() {});
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function() { return true; }, function() { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    return ok;
  }
  // Phones: the QR code stays folded in the invite bar until asked for (desktop always shows it).
  var qrToggleBtn = document.getElementById('qrToggleBtn');
  if (qrToggleBtn) {
    qrToggleBtn.textContent = _t('qr_code');
    qrToggleBtn.addEventListener('click', function() {
      var open = document.getElementById('qrArea').classList.toggle('qr-open');
      qrToggleBtn.setAttribute('aria-expanded', String(open));
    });
  }
  if (el.shareLinkBtn) {
    el.shareLinkBtn.textContent = _t('share_room_link');
    el.shareLinkBtn.addEventListener('click', function() {
      if (!shareUrl) { prefetchShareUrl(); return; }
      var url = shareUrl;
      var done = function(ok) {
        if (!ok) return;
        var btn = el.shareLinkBtn;
        btn.style.minWidth = btn.offsetWidth + 'px';
        btn.classList.add('is-copied');
        btn.textContent = '✓ ' + _t('link_copied');
        clearTimeout(btn._copyTimer);
        btn._copyTimer = setTimeout(function() {
          btn.classList.remove('is-copied');
          btn.textContent = _t('share_room_link');
          btn.style.minWidth = '';
        }, 1600);
      };
      if (window.GameNestNative && window.GameNestNative.shareText) {
        window.GameNestNative.shareText(url);
      } else if (navigator.share) {
        navigator.share({ url: url }).catch(function(err) {
          if (err && err.name === 'AbortError') return; // user cancelled
          copyText(url).then(done);
        });
      } else {
        copyText(url).then(done);
      }
    });
  }

  // ---- UI Toggle ----
  // Two-player board games with a match score and a move list beside the board
  function isMatchGame() { return traits().stage === 'match'; }
  function isGameFinished() {
    return !!state && ((state.winner !== null && state.winner !== undefined) || state.phase === 'over');
  }

  // The restart bar sits under the board. With other players it only shows once the game is over
  // (mid-game it lives in the menu, so the board gets the space); playing alone it stays.
  function syncGameActions() {
    var alone = (players || []).length <= 1;
    el.gameActions.style.display = !spectating && (alone || isGameFinished()) ? '' : 'none';
    var toRoom = document.getElementById('stageToRoomBtn');
    if (toRoom) toRoom.style.display = isHost ? '' : 'none';
  }

  function showGame() {
    endStart(); // also covers a game that arrives through game_state after a reconnect
    el.waitingRoom.style.display = 'none';
    el.profileEdit.style.display = 'none';
    el.gameStage.style.display = '';
    el.playerBar.style.display = '';
    el.status.style.display = (game === 'sanguo' || game === 'werewolf' || game === 'undercover' || game === 'mole' || game === 'codewords') ? 'none' : '';
    // 动作条现在在文档流最底部、不遮挡棋盘，所有游戏都照常显示（观战的人没有重新开始）
    document.body.classList.add('gn-in-play');
    syncGameActions();
    fullscreen.sync();
    el.gameStage.classList.toggle('stage-side', !!traits().stage);
    el.gameStage.classList.toggle('stage-side-phone', game === 'battleship');
    if (emotesUI) emotesUI.syncLayout();
    syncWakeLock();
    // 棋盘在等待房间还显示时就量过尺寸，舞台出现后让各渲染器按真实位置重新量一次
    requestAnimationFrame(function() { window.dispatchEvent(new Event('resize')); });
  }

  function showLobby() {
    document.body.classList.remove('gn-in-play');
    wasMyTurn = false;
    resultHapticPlayed = false;
    resetResultWaitState();
    fullscreen.leave();
    fullscreen.sync();
    if (hintUI) { hintUI.clear(); syncHint(); }
    el.waitingRoom.style.display = '';
    el.profileEdit.style.display = 'flex';
    el.gameStage.style.display = 'none';
    if (el.qrImage && roomId) el.qrImage.src = (roomHost ? 'http://' + roomHost : '') + '/qr?room=' + roomId;
    prefetchShareUrl();
    syncWakeLock();
    if (el.qrRoomCode && roomId) el.qrRoomCode.textContent = roomId;
    el.playerBar.style.display = 'none';
    el.status.style.display = 'none';
    el.gameActions.style.display = 'none';
    hideResultOverlay();
    stageInfo.reset();
    if (emotesUI) emotesUI.syncLayout();
  }

  // ---- Waiting Room ----
  // Single-player puzzle rooms fold the QR/room-code card into one "invite friends" button
  // (ROADMAP 房间 6). It opens when tapped, and stays open once another person is in the room.
  let inviteOpened = false;
  function syncInviteFold() {
    var qr = document.getElementById('qrArea');
    if (!qr || !qr.parentNode) return;
    var humans = (players || []).filter(function(p) { return !p.isBot; }).length;
    var fold = !!traits().foldInvite && !inviteOpened && humans <= 1;
    var btn = document.getElementById('inviteFoldBtn');
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'inviteFoldBtn';
      btn.type = 'button';
      btn.className = 'btn btn-outline btn-sm';
      btn.addEventListener('click', function() { inviteOpened = true; syncInviteFold(); });
      qr.parentNode.insertBefore(btn, qr);
    }
    // Solo games do not need an invite bar on top; keep it below the room panel.
    qr.classList.toggle('is-solo', !!traits().foldInvite);
    btn.textContent = _t('invite_friends');
    btn.style.display = fold ? '' : 'none';
    qr.style.display = fold ? 'none' : '';
  }

  const BADGE_CROWN = '<svg class="badge-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M2 4.6l3.2 2.6L8 2.8l2.8 4.4L14 4.6l-1.2 6.6H3.2z"/><rect x="3.2" y="12.2" width="9.6" height="1.6" rx=".8" fill="currentColor"/></svg>';
  const BADGE_ROBOT = '<svg class="badge-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M8 2.2v2.3M1.6 8.4v2M14.4 8.4v2"/><rect x="3.4" y="4.8" width="9.2" height="8.4" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="6.2" cy="8.6" r="1" fill="currentColor"/><circle cx="9.8" cy="8.6" r="1" fill="currentColor"/></svg>';
  // The host can change at any time, also mid-game: call this whenever the players list changes.
  function syncHost() {
    const me = players ? players.find(p => p.index === playerIndex && !p.isBot) : null;
    isHost = me ? !!me.isHost : false;
    return me;
  }

  // ---- What to play next, and tonight's score sheet ----
  let boardUsed = false; // a renderer has run on this page
  // Those watching sit down for the next game. (In the waiting room they are on the players list already.)
  function watchers() { return roomPhase === 'playing' ? spectators.length : 0; }
  function humanCount() { return Math.max(1, (players || []).filter(function(p) { return !p.isBot; }).length + watchers()); }
  // The planned game that comes next: the server skips those too small for everyone who is connected
  function nextPlanned() {
    return NightPlan.next(plan, (players || []).filter(function(p) { return !p.isBot && p.connected !== false; }).length + watchers());
  }
  function myName() {
    const me = (players || []).find(function(p) { return p.index === playerIndex && !p.isBot; });
    return me ? me.name : '';
  }
  function syncChangeGame() {
    const btn = document.getElementById('changeGameBtn');
    if (btn) {
      const n = Object.keys(votes).reduce(function(sum, k) { return sum + votes[k].length; }, 0);
      btn.textContent = _t(isHost ? 'gp_btn_host' : 'gp_btn_vote') + (n ? ' · ' + tf('gp_votes', n) : '');
      btn.onclick = window.openGamePicker;
    }
    const again = document.getElementById('resultChangeGame');
    if (again) again.textContent = _t(isHost ? 'gp_btn_host' : 'gp_btn_vote');
  }
  function syncNight() {
    const box = document.getElementById('nightBox');
    NightBoard.paint(box, night, playerIndex);
    if (box) box.onclick = window.openNightBoard;
    setText('nightLine', NightBoard.line(night));
    syncPlan();
  }
  let championTimer = null;
  function syncPlan() {
    NightPlan.paint(document.getElementById('planBox'), plan, {
      host: isHost, next: nextPlanned(), onPlan: window.openNightPlanner, onNext: window.planNext,
      onStop: function() { send('plan_stop'); }, onChampion: window.openChampion
    });
    // Result page: the next game of the night is the main button once this one is decided
    const ready = NightPlan.done(plan), over = !!(plan && plan.over), show = (ready && isHost) || over;
    // Mahjong draws its own result page on the canvas: there the button floats above the table
    const own = !!(currentRenderer && currentRenderer.ownResult);
    const btn = document.getElementById('resultPlanNext'), float = document.getElementById('planFloat');
    [btn, float].forEach(function(b) {
      if (!b) return;
      const on = show && (b === btn ? !own : own && roomPhase === 'playing' && !!state && state.phase === 'over');
      b.style.display = on ? '' : 'none';
      b.textContent = over ? _t('np_see_champion') : ready ? NightPlan.nextText(plan, nextPlanned()) : '';
      b.onclick = over ? window.openChampion : window.planNext;
    });
    el.overlay.classList.toggle('has-plan', show && !own);
    setText('planLine', ready && !isHost && nextPlanned() ? tf('np_wait_next', nextPlanned().name) : '');
  }
  window.planNext = function() {
    if (!plan || plan.over) return;
    if (typeof window._beforeLeaveRoom === 'function') window._beforeLeaveRoom();
    fullscreen.leave();
    send('plan_next', { at: plan.at });
  };
  window.openChampion = function() { NightPlan.showChampion(plan, night, playerIndex); };
  window.openNightPlanner = function() {
    NightPlan.open({
      people: humanCount(), least: humanCount(), resets: !!night,
      onStart: function(games) {
        if (typeof window._beforeLeaveRoom === 'function') window._beforeLeaveRoom();
        fullscreen.leave();
        send('plan_night', { games: games });
      }
    });
  };
  window.openNightBoard = function() {
    NightBoard.open(night, playerIndex, isHost ? function() { send('night_reset'); } : null);
  };
  window.openGamePicker = function() {
    if (spectating) { showToast(_t('spectator_banner')); return; }
    GamePicker.open({
      current: game, humans: humanCount(), host: isHost, votes: votes, myName: myName(),
      onPick: function(id) {
        if (!isHost) { send('vote_game', { game: id }); return; }
        if (typeof window._beforeLeaveRoom === 'function') window._beforeLeaveRoom();
        fullscreen.leave();
        send('change_game', { game: id });
      }
    });
  };

  function updateWaitingRoom() {
    syncInviteFold();
    // 房主身份与 phase 无关，必须在 playing 早退之前算：
    // 中途退出房间会让页面重载、isHost 归 false，再重连进 playing 房间时
    // 若在早退之后才算，就永远读不到服务端下发的 isHost。
    const myInfo = syncHost();
    myReady = myInfo ? myInfo.ready : false;
    // Never picked an avatar: keep the one the server dealt, so the next room shows the same face
    if (myInfo && !GNSession.getProfile().avatar && AvatarUI.isId(myInfo.avatar)) GNSession.saveAvatar(myInfo.avatar);

    if (roomPhase === 'playing') {
      gameOptions.closeSheet();
      updateSharedShell();
      showGame();
      updatePlayerBar();
      return;
    }
    showLobby();

    syncChangeGame();
    syncNight();

    // Update shared shell copy
    updateSharedShell();

    // Profile: name + avatar
    var avatarEmoji = el.avatarEmoji;
    var nameInput = el.nameInput;
    if (myInfo) {
      AvatarUI.set(avatarEmoji, myInfo.avatar || '😊', 'fill', myInfo);
      if (nameInput && nameInput !== document.activeElement) nameInput.value = myInfo.name || '';
    }

    if (myInfo) AvatarPicker.mark(myInfo.avatar);

    // Name input → send on change
    if (nameInput) {
      nameInput.onchange = function() {
        var val = nameInput.value.trim();
        if (val && val.length > 0) {
          send('set_name', { name: val });
          GNSession.saveName(val);
        }
      };
    }

    // Determine max slots: show occupied seats + 1 empty invite slot (capped at
    // the game's max). This avoids wasting screen space on a wall of empty
    // seats when only a couple of people are in the room.
    // Always show at least the seats needed to start, so the host sees what is missing.
    const defaultSlots = gameInfo.maxPlayers || 4;
    const needSeats = seatsNeeded();
    let maxSlots = defaultSlots;
    if (players && players.length > 0) {
      maxSlots = Math.min(defaultSlots, Math.max(players.length + 1, needSeats, 2));
    }
    // An empty seat doubles as the "+ add AI" button for the host (the separate button hides then).
    const canAddBotHere = isHost && !!gameInfo.supportsAI;
    let addCardShown = false;

    // Build slots
    const slots = el.waitingSlots;
    let html = '';
    // The seats are rebuilt on every broadcast: only someone who was not there last time animates in.
    const seatKeys = {};
    const hasDifficulty = gameInfo.supportsAI !== false && !!traits().levels;
    const showDiff = canAddBotHere && hasDifficulty;
    for (let i = 0; i < maxSlots; i++) {
      const player = players ? players.find(p => p.index === i) : null;
      if (player) {
        const isMe = player.index === playerIndex && !player.isBot;
        const meClass = isMe ? ' me' : '';
        seatKeys[i] = (player.isBot ? 'bot:' : 'human:') + player.name;
        const joinClass = prevSeatKeys && prevSeatKeys[i] !== seatKeys[i] ? ' just-in' : '';
        const botClass = player.isBot ? ' ai' : '';
        const disconnected = !player.isBot && player.connected === false;
        let tagsHtml = '';
        if (player.isHost) tagsHtml += '<span class="waiting-slot-badge host">' + BADGE_CROWN + _t('host') + '</span>';
        if (player.isBot) {
          tagsHtml += '<span class="waiting-slot-badge ai">' + BADGE_ROBOT + 'AI</span>';
          if (isHost) tagsHtml += '<button class="waiting-slot-xbtn" data-bot-index="' + i + '" title="' + _t('remove_bot') + '">✕</button>';
        } else if (disconnected) {
          tagsHtml += '<span class="waiting-slot-badge" style="background:#fff3e0;color:#e67e22">📱 ' + _t('in_lobby') + '</span>';
        } else if (player.ready) {
          tagsHtml += '<span class="waiting-slot-badge ready">✓ ' + _t('ready_status') + '</span>';
        } else if (!player.isHost) {
          // The host never has to tap Ready: pressing Start counts as it.
          tagsHtml += '<span class="waiting-slot-badge">' + _t('not_ready') + '</span>';
        }
        // 房主可移出真人玩家（不能踢自己/房主）
        if (isHost && !player.isBot && !player.isHost) {
          tagsHtml += '<button class="waiting-slot-xbtn" data-kick-index="' + i + '" title="' + _t('kick_player') + '">✕</button>';
        }
        let botDiffHtml = '';
        if (player.isBot && hasDifficulty) {
          const customDiff = gameOptions.knownDifficulty(player.botDifficulty);
          const roomDiff = gameOptions.knownDifficulty(roomOptions.difficulty) || 'normal';
          const diffText = gameOptions.diffLabelText(customDiff || roomDiff);
          const customCls = customDiff ? ' is-custom' : '';
          if (isHost) {
            const aria = tf(customDiff ? 'bot_diff_aria_custom' : 'bot_diff_aria_follow', diffText);
            botDiffHtml = '<button type="button" class="bot-diff-btn' + customCls + '" data-bot-diff-index="' + i + '" aria-label="' + escapeHtml(aria) + '" title="' + escapeHtml(aria) + '">' +
              '<span class="bot-diff-pill">' + escapeHtml(diffText) + '</span>' +
            '</button>';
          } else {
            botDiffHtml = '<div class="bot-diff-text' + customCls + '">' + escapeHtml(diffText) + '</div>';
          }
        }
        html +=
          '<div class="waiting-slot occupied' + meClass + joinClass + '">' +
            '<div class="waiting-slot-avatar" style="background:' + getSlotColor(i) + '">' +
              AvatarUI.html(player.avatar || (player.isBot ? '🤖' : '😊'), 'fill', player) +
            '</div>' +
            '<div class="waiting-slot-info">' +
              (isMe ? '<div class="waiting-slot-name is-me"><span>' + escapeHtml(player.name) + '</span><b>(' + _t('you') + ')</b></div>' :
                '<div class="waiting-slot-name">' + escapeHtml(player.name) + '</div>') +
              '<div class="waiting-slot-tags">' + tagsHtml + '</div>' +
            '</div>' +
            botDiffHtml +
            '<button class="waiting-slot-swap" data-from="' + i + '" title="⇅">⇅</button>' +
          '</div>';
      } else if (canAddBotHere) {
        addCardShown = true;
        html +=
          '<div class="waiting-slot-wrap">' +
            '<button type="button" class="waiting-slot empty add-ai' + (showDiff ? ' has-diff' : '') + '" data-add-bot="1">' +
              '<div class="waiting-slot-avatar">+</div>' +
              '<div class="waiting-slot-info">' +
                '<div class="waiting-slot-name">' + _t('add_bot') + '</div>' +
                (showDiff ? '' : '<div class="waiting-slot-sub">' + _t('seat_or_invite') + '</div>') +
              '</div>' +
            '</button>' +
            (showDiff ? '<button type="button" class="seat-diff-chip" data-cycle-diff="1" aria-label="' + _t('difficulty_label') + '：' +
              gameOptions.diffLabelText(roomOptions.difficulty) + '">' + gameOptions.diffLabelText(roomOptions.difficulty) + ' ⇄</button>' : '') +
          '</div>';
      } else {
        html +=
          '<div class="waiting-slot empty">' +
            '<div class="waiting-slot-avatar" style="background:#bbb">' + (i + 1) + '</div>' +
            '<div class="waiting-slot-info">' +
              '<div class="waiting-slot-name" style="color:var(--text-muted)">' + _t('waiting') + '</div>' +
            '</div>' +
          '</div>';
      }
    }
    slots.innerHTML = html;
    prevSeatKeys = seatKeys;
    syncReadyProgress();

    // Tapping the chip steps the room's AI difficulty; tapping the card adds the AI.
    slots.querySelectorAll('[data-cycle-diff]').forEach(function(chip) {
      chip.addEventListener('click', function() {
        var order = gameOptions.difficultyLevels();
        var at = order.indexOf(gameOptions.knownDifficulty(roomOptions.difficulty) || 'normal');
        window._setGameOption('difficulty', order[(at + 1) % order.length]);
      });
    });

    slots.querySelectorAll('[data-add-bot]').forEach(function(card) {
      card.addEventListener('click', function() {
        card.disabled = true;
        send('add_bot');
      });
    });

    // Attach swap handlers — 一键直换：把该座位与下一位（顺时针）对调，不弹选择框
    slots.querySelectorAll('.waiting-slot-swap').forEach(btn => {
      btn.addEventListener('click', function() {
        const from = parseInt(this.dataset.from, 10);
        const to = (from + 1) % maxSlots;
        if (to === from) return;
        send('swap_seat', { fromIndex: from, toIndex: to });
      });
    });

    // Attach remove-bot / kick handlers (host only) — 按钮统一为 .waiting-slot-xbtn,用 data 属性区分
    // 破坏性操作必须确认,避免在 ⇅ 换位按钮旁边误触 ✕ 造成"电脑消失"
    slots.querySelectorAll('.waiting-slot-xbtn[data-bot-index]').forEach(btn => {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        if (!window.confirm(_t('confirm_remove_bot'))) return;
        const botIndex = parseInt(this.dataset.botIndex, 10);
        send('remove_bot', { botIndex });
      });
    });
    slots.querySelectorAll('.waiting-slot-xbtn[data-kick-index]').forEach(btn => {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        if (!window.confirm(_t('confirm_kick_player'))) return;
        const kickIndex = parseInt(this.dataset.kickIndex, 10);
        send('kick_player', { playerIndex: kickIndex });
      });
    });

    slots.querySelectorAll('.bot-diff-btn[data-bot-diff-index]').forEach(btn => {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        const botIdx = parseInt(this.dataset.botDiffIndex, 10);
        const p = players ? players.find(pl => pl.index === botIdx && pl.isBot) : null;
        if (!p) return;
        const order = [null].concat(gameOptions.difficultyLevels());
        const cur = gameOptions.knownDifficulty(p.botDifficulty);
        const next = order[(order.indexOf(cur) + 1) % order.length];
        p.botDifficulty = next;
        send('set_bot_difficulty', { playerIndex: botIdx, difficulty: next });
        updateWaitingRoom();
      });
    });

    // ---- Game Options (compact summary row + settings sheet) ----
    gameOptions.render(true);

    // Toggle action buttons
    const readyBtn = el.readyBtn;
    const startBtn = el.startGameBtn;
    const addBotBtn = el.addBotBtn;
    const waitingStatus = el.waitingStatus;

    // Ready button
    if (readyBtn) {
      readyBtn.style.display = '';
      if (myReady) {
        readyBtn.textContent = _t('unready');
        readyBtn.classList.add('ready-active');
      } else {
        readyBtn.textContent = _t('ready');
        readyBtn.classList.remove('ready-active');
      }
      readyBtn.onclick = function() {
        send('player_ready');
        myReady = !myReady;
        // Optimistic update
        if (players) {
          const me = players.find(p => p.index === playerIndex && !p.isBot);
          if (me) me.ready = myReady;
        }
        updateWaitingRoom();
      };
    }

    // Start game button (host only)
    if (startBtn) {
      startBtn.style.display = isHost ? '' : 'none';
      if (isHost) {
        // Enough seats is all Start needs; if someone is not ready yet, tapping it lists them (startOrAskReady).
        const totalPlayers = players ? players.length : 0;
        const minPlayers = seatsNeeded();
        const canStart = totalPlayers >= minPlayers;
        startBtn.disabled = !canStart;
        startBtn.classList.toggle('disabled', !canStart);
        setInlineHint(startBtn, 'startHint', canStart ? '' : _t(gameInfo.supportsAI === false ? 'need_more_humans' : 'need_more_players').replace('%s', minPlayers));
      } else {
        setInlineHint(startBtn, 'startHint', '');
      }
      startBtn.onclick = startOrAskReady;
    }

    // Add bot button (host only)
    if (addBotBtn) {
      const supportsAI = gameInfo.supportsAI !== false;
      addBotBtn.style.display = isHost && supportsAI && !addCardShown ? '' : 'none';
      setInlineHint(addBotBtn, 'noBotHint', isHost && !supportsAI ? _t('pvp_only_hint') : '');
      const totalOccupied = players ? players.length : 0;
      const roomFull = totalOccupied >= maxSlots;
      addBotBtn.disabled = roomFull;
      addBotBtn.classList.toggle('disabled', roomFull);
      addBotBtn.onclick = function() {
        send('add_bot');
      };
    }

    // Status text
    if (waitingStatus) {
      const waiting = (players || []).filter(p => !p.isBot && !p.isHost && !p.ready);
      const totalPlayers = players ? players.length : 0;
      const minNeeded = seatsNeeded();
      if (waiting.length === 0 && totalPlayers >= minNeeded) {
        waitingStatus.textContent = isHost ? _t('all_ready_start') : _t('waiting_host_start');
      } else if (isHost && waiting.length > 0) {
        waitingStatus.textContent = waiting.map(function(p) { return p.name; }).join(_t('list_sep')) + ' ' + _t('not_ready');
      } else if (isHost) {
        waitingStatus.textContent = _t('waiting_players');
      } else {
        waitingStatus.textContent = _t('waiting_all_ready');
      }
    }
  }

  // Small grey note right beside a waiting-room button (created on demand); '' hides it
  function setInlineHint(btn, id, text) {
    if (!btn || !btn.parentNode) return;
    var hint = document.getElementById(id);
    if (!hint) {
      hint = document.createElement('span');
      hint.id = id;
      hint.style.cssText = 'font-size:12px;color:var(--text-muted,#888);margin-left:8px;';
      btn.parentNode.insertBefore(hint, btn.nextSibling);
    }
    hint.textContent = text;
    hint.style.display = text ? '' : 'none';
  }

  // ---- Player Bar (during game) ----
  let _playerTooltip = null;
  let _playerTooltipTimer = null;

  function ensurePlayerTooltip() {
    if (_playerTooltip) return;
    _playerTooltip = document.createElement('div');
    _playerTooltip.id = 'playerTooltip';
    _playerTooltip.style.cssText = 'position:fixed;z-index:9999;padding:6px 14px;background:#333;color:#fff;font-size:13px;font-weight:600;border-radius:16px;pointer-events:none;opacity:0;transition:opacity 0.15s;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.3);';
    document.body.appendChild(_playerTooltip);
    // Hide on scroll or tap elsewhere
    document.addEventListener('click', hidePlayerTooltip, true);
    document.addEventListener('touchstart', hidePlayerTooltip, true);
  }

  function showPlayerTooltip(name, el) {
    if (_playerTooltipTimer) clearTimeout(_playerTooltipTimer);
    var rect = el.getBoundingClientRect();
    _playerTooltip.textContent = name;
    _playerTooltip.style.opacity = '1';
    // Position above the element
    var tx = rect.left + rect.width / 2;
    var ty = rect.top - 36;
    _playerTooltip.style.left = tx + 'px';
    _playerTooltip.style.top = ty + 'px';
    _playerTooltip.style.transform = 'translateX(-50%)';
    _playerTooltipTimer = setTimeout(hidePlayerTooltip, 2000);
  }

  function hidePlayerTooltip() {
    if (_playerTooltip) _playerTooltip.style.opacity = '0';
    if (_playerTooltipTimer) { clearTimeout(_playerTooltipTimer); _playerTooltipTimer = null; }
  }

  let barTurn = null; // whose turn the bar showed last
  let barOut = null;  // seat -> when it was knocked out (0: before we were looking, null: still in)
  function updatePlayerBar() {
    const bar = el.playerBar;
    bar.innerHTML = '';
    if (!players) {
      bar.classList.remove('is-multi', 'is-many');
      return;
    }
    bar.classList.toggle('is-multi', players.length > 2);
    bar.classList.toggle('is-many', players.length > 6);
    // Ensure the tooltip div exists once
    ensurePlayerTooltip();
    // The bar is rebuilt on every broadcast: start the ring mid-breath so it does not restart
    bar.style.setProperty('--gn-breath', -(Date.now() % 2000) + 'ms');
    const outBefore = barOut;
    barOut = state ? {} : null;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const tag = document.createElement('div');
      var extraCls = '';
      if (!!traits().stage) {
        extraCls = ' side-' + stageInfo.sideClass(p.index);
      } else if (game === 'guandan') {
        extraCls = (p.index % 2 === playerIndex % 2) ? ' team-a' : ' team-b';
      }
      tag.className = 'player-tag p' + p.index + extraCls;
      if (state && state.currentPlayer === p.index) {
        tag.classList.add('active');
        if (barTurn !== p.index) tag.classList.add('turn-new'); // glow only when the turn has just moved here
      }
      if (isTurnOf(p.index)) tag.classList.add('is-turn');
      if (barOut) {
        barOut[p.index] = null;
        if (isSeatOut(p.index)) {
          tag.classList.add('is-out');
          const since = outBefore ? outBefore[p.index] : 0;
          barOut[p.index] = since === null ? performance.now() : since || 0;
        }
      }
      const avatar = p.avatar || (p.isBot ? '\u{1F916}' : '\u{1F60A}');
      const botSuffix = (p.isBot && avatar !== '\u{1F916}') ? ' \u{1F916}' : '';
      let teamBadge = '';
      if (game === 'guandan') {
        var sameTeam = (p.index % 2 === playerIndex % 2);
        var teamText = p.index === (playerIndex + 2) % 4 ? _t('gd_partner_badge') : _t(sameTeam ? 'gd_our_team' : 'gd_opp_team');
        teamBadge = '<span class="player-team-badge ' + (sameTeam ? 'team-a' : 'team-b') + '">' + escapeHtml(teamText) + '</span>';
      }
      // the dot is the colour of that player's pieces, so only board games have one
      tag.innerHTML = (extraCls.indexOf('side-') !== -1 ? '<span class="dot"></span>' : '') + '<span class="player-tag-avatar">' + AvatarUI.html(avatar, '', p) + '</span><span class="player-tag-name">' + escapeHtml(p.name) + botSuffix + '</span>' + teamBadge;
      // Tap to show name tooltip (works on touch + mouse)
      tag.addEventListener('click', function(e) {
        e.stopPropagation();
        showPlayerTooltip(p.name, tag);
      });
      bar.appendChild(tag);
      if (barOut && barOut[p.index] && window.Motion && Motion.sinkOut) {
        Motion.sinkOut(tag.querySelector('.player-tag-avatar'), barOut[p.index]);
      }
      if (i < players.length - 1 && (players.length <= 2 || game === 'guandan')) {
        const vs = document.createElement('span');
        vs.className = 'vs-text'; vs.textContent = game === 'guandan' ? '·' : 'VS'; bar.appendChild(vs);
      }
    }
    barTurn = state ? state.currentPlayer : null;
    // Overflowing bar (many players): bring whoever is acting into view
    const act = bar.querySelector('.player-tag.active');
    if (act && bar.scrollWidth > bar.clientWidth) {
      const br = bar.getBoundingClientRect(), ar = act.getBoundingClientRect();
      bar.scrollLeft += (ar.left + ar.width / 2) - (br.left + br.width / 2);
    }
    updateTurnLine();
  }

  // The one line above the board that says whose turn it is. A renderer can replace it for a moment
  // with window.setStageHint('Tap again to place') and give it back with setStageHint('').
  let stageHint = '';
  let lastTurnLine = '';
  window.setStageHint = function(text) {
    if ((text || '') === stageHint) return;
    stageHint = text || '';
    updateTurnLine();
  };

  function updateTurnLine() {
    const st = el.status;
    if (spectating) {
      st.classList.remove('my-turn');
      st.textContent = ''; // the spectator banner says what is going on
      return;
    }
    if (state && state.winner != null) return;
    st.classList.remove('winner', 'draw'); // left over from the game before
    const mine = !!state && state.currentPlayer === playerIndex;
    let text = '';
    if (players.length < 2) text = traits().solo ? '' : _t('waiting_players');
    else if (mine) text = stageHint || _t('your_turn');
    else if (state && state.currentPlayer >= 0) text = tf('ct_waiting_for', window.getPlayerName(state.currentPlayer));
    else if (state) text = _t('realtime_race');
    st.textContent = text;
    st.classList.toggle('my-turn', mine && players.length >= 2);
    if (text !== lastTurnLine) {
      st.classList.remove('turn-new');
      void st.offsetWidth; // restart the pop
      if (text) st.classList.add('turn-new');
      lastTurnLine = text;
    }
    // These renderers draw their own whose-turn header; the generic line would be wrong for them.
    if (['sanguo', 'werewolf', 'undercover', 'mole', 'codewords', 'quizrace', 'blackjack', 'liarsdice', 'guandan', 'minigolf', 'reflexparty', 'charades', 'turtlesoup'].indexOf(game) !== -1) st.style.display = 'none';
  }

  // Global helper: get a player's display name by index (falls back to 玩家N)
  window.getPlayerName = function(idx) {
    if (window.gamePlayers && window.gamePlayers[idx] && window.gamePlayers[idx].name) {
      return window.gamePlayers[idx].name;
    }
    return _t('player') + (idx + 1);
  };

  // ---- Game Rendering ----
  // 麻将只有一个大厅入口（mahjong-sichuan），四川/广东是房间内的模式。
  // 渲染器必须跟着模式走，否则广东局会套用四川界面：出现不该有的定缺提示，
  // 而买码翻牌动画（只存在于广东渲染器里）永远不会显示。
  function rendererKeyFor(g) {
    if (g !== 'mahjong-sichuan') return g;
    // 兜底：_buyTiles 是广东 playerView 独有字段，房间选项还没同步到时也能判对
    var isCantonese = roomOptions.mahjongMode === 'cantonese' ||
      (state && state._buyTiles !== undefined);
    return isCantonese ? 'mahjong-cantonese' : 'mahjong-sichuan';
  }

  // 「查看规则」按钮也要按模式取教程：sessionStorage 里存的是大厅入口 id，
  // 直接用它会让广东局弹出四川教程（开头就是定缺）。
  window._effectiveGameKey = function() {
    return rendererKeyFor(game);
  };

  var prevSeatKeys = null;

  // "2/3 ready" bar. The element is kept between renders so the bar slides instead of jumping.
  function syncReadyProgress() {
    var humans = (players || []).filter(function(p) { return !p.isBot; });
    var box = document.getElementById('readyProgress');
    if (humans.length < 2) {
      if (box) box.hidden = true;
      return;
    }
    var ready = humans.filter(function(p) { return p.ready || p.isHost; }).length;
    if (!box) {
      box = document.createElement('div');
      box.id = 'readyProgress';
      box.className = 'ready-progress';
      box.innerHTML = '<span class="ready-progress-track"><i></i></span><span class="ready-progress-text"></span>';
      el.waitingSlots.parentNode.insertBefore(box, el.waitingSlots.nextSibling);
    }
    box.hidden = false;
    box.classList.toggle('is-full', ready === humans.length);
    box.querySelector('i').style.transform = 'scaleX(' + (ready / humans.length) + ')';
    box.querySelector('.ready-progress-text').textContent = _t('ready_progress').replace('%a', ready).replace('%b', humans.length);
  }

  // Start button: idle -> pending -> (game opens | error). "Starting" only shows if the server takes
  // longer than 300ms, so on a fast LAN the label never flickers.
  var startPending = false, startShowTimer = null, startFailTimer = null;
  function requestStart() {
    if (startPending) return;
    startPending = true;
    startShowTimer = setTimeout(function() {
      if (!el.startGameBtn) return;
      el.startGameBtn.classList.add('is-pending');
      el.startGameBtn.setAttribute('aria-busy', 'true');
      el.startGameBtn.textContent = _t('starting');
    }, 300);
    startFailTimer = setTimeout(function() {
      endStart();
      showToast(_t('start_no_reply'));
    }, 6000);
    send('start_game');
  }
  function endStart() {
    if (!startPending) return false;
    startPending = false;
    clearTimeout(startShowTimer);
    clearTimeout(startFailTimer);
    if (el.startGameBtn) {
      el.startGameBtn.classList.remove('is-pending');
      el.startGameBtn.removeAttribute('aria-busy');
      el.startGameBtn.textContent = _t('start_game');
    }
    return true;
  }

  // The table opens as a circle growing out of the Start button (everyone else: from the middle).
  function revealStage(origin) {
    var stage = el.gameStage;
    if (!stage || !stage.animate || document.hidden) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var r = stage.getBoundingClientRect();
    var x = origin ? origin.x - r.left : r.width / 2;
    var y = origin ? origin.y - r.top : Math.min(r.height, window.innerHeight) / 2;
    var far = Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y));
    stage.animate(
      { clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + far + 'px at ' + x + 'px ' + y + 'px)'] },
      { duration: 320, easing: 'cubic-bezier(0.33, 1, 0.68, 1)' });
  }

  // Host taps Start: go if everyone else is ready, otherwise show who is not and offer to remind them.
  var readySheet = null;
  function startOrAskReady() {
    var waiting = (players || []).filter(function(p) { return !p.isBot && !p.ready && p.index !== playerIndex; });
    if (!waiting.length || !(window.GNUI && window.GNUI.sheet)) { requestStart(); return; }
    if (!readySheet) {
      readySheet = window.GNUI.sheet({ id: 'readySheet', desktopDialog: true, title: '' });
    }
    var box = document.createElement('div');
    box.className = 'ready-missing';
    var names = waiting.map(function(p) { return p.name; }).join(_t('list_sep'));
    box.innerHTML = '<p class="ready-missing-names"></p><div class="ready-missing-actions">' +
      '<button type="button" class="btn btn-outline btn-sm" data-act="wait"></button>' +
      '<button type="button" class="btn btn-accent btn-sm" data-act="nudge"></button></div>';
    box.querySelector('.ready-missing-names').textContent = names;
    box.querySelector('[data-act="wait"]').textContent = _t('ready_wait_btn');
    box.querySelector('[data-act="nudge"]').textContent = _t('ready_nudge_btn');
    box.querySelector('[data-act="wait"]').addEventListener('click', function() { readySheet.close(); });
    box.querySelector('[data-act="nudge"]').addEventListener('click', function() {
      send('ready_nudge');
      showToast(_t('ready_nudge_sent'));
      readySheet.close();
    });
    var titleEl = readySheet.el.querySelector('.ui-sheet-title');
    if (titleEl) titleEl.textContent = tf('ready_missing_title', waiting.length);
    readySheet.setContent(box);
    readySheet.open();
  }

  function applySpectatorMsg(msg) {
    if (msg.spectator !== undefined) spectating = !!msg.spectator;
    if (Array.isArray(msg.spectators)) spectators = msg.spectators;
    syncSpectatorBanner();
  }

  // Banner for someone who joined mid-game: they watch, and sit down when the next game starts.
  function syncSpectatorBanner() {
    var stage = el.gameStage;
    if (!stage) return;
    var bar = document.getElementById('spectatorBanner');
    if (!spectating || roomPhase !== 'playing') {
      if (bar) bar.remove();
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'spectatorBanner';
      bar.className = 'spectator-banner';
      bar.setAttribute('role', 'status');
      bar.innerHTML = '<span class="spectator-text"></span><button type="button" class="btn btn-outline btn-sm spectator-nudge"></button>';
      bar.querySelector('.spectator-nudge').addEventListener('click', function() {
        var now = Date.now();
        if (now < nudgeCooldownUntil) return;
        nudgeCooldownUntil = now + 30000;
        send('spectator_nudge');
        showToast(_t('spectator_nudge_sent'));
        syncSpectatorBanner();
        setTimeout(syncSpectatorBanner, 30050);
      });
      stage.insertBefore(bar, stage.firstChild);
    }
    var over = state && state.winner !== null && state.winner !== undefined;
    bar.querySelector('.spectator-text').textContent = _t(over ? 'spectator_banner_over' : 'spectator_banner');
    var btn = bar.querySelector('.spectator-nudge');
    btn.textContent = _t('spectator_nudge_btn');
    btn.disabled = Date.now() < nudgeCooldownUntil;
    btn.style.display = over ? 'none' : '';
  }

  function renderGame() {
    if (!state) return;
    if (hintUI) { hintUI.clear(); syncHint(); }
    var key = rendererKeyFor(game);
    if (!currentRenderer || currentRendererKey !== key) {
      resetResultWaitState();
      if (typeof unregisterAllActions === 'function') unregisterAllActions();
      currentRenderer = window.gameRenderers.get(key);
      currentRendererKey = key;
      boardUsed = true;
      el.boardArea.innerHTML = '';
      if (currentRenderer && currentRenderer.init) currentRenderer.init(el.boardArea);
    }
    if (plan) syncPlan();
    window.gamePlayers = players;
    if (roomPhase === 'playing') syncGameActions(); // before the render: renderers measure this bar
    if (spectating) {
      // Renderers are written for a seat; one that cannot draw seat -1 must not break the page.
      try { if (currentRenderer) currentRenderer.render(state, el.boardArea, playerIndex, state.winner); }
      catch (e) { console.warn('[spectator render]', e); }
      syncSpectatorBanner();
      if (emotesUI) requestAnimationFrame(function() { emotesUI.syncLayout(); });
      return; // no turn cues, side panel or result overlay for someone who is only watching
    }
    if (currentRenderer) currentRenderer.render(state, el.boardArea, playerIndex, state.winner);
    if (emotesUI) requestAnimationFrame(function() { emotesUI.syncLayout(); });
    stageInfo.render();
    if (state.winner === null || state.winner === undefined) resultRevealArmed = true;
    if (state.winner !== null && state.winner !== undefined) {
      if (currentRenderer && typeof currentRenderer.whenIdle === 'function') {
        if (!resultHandledForGameEnd) {
          resultHandledForGameEnd = true;
          var w = state.winner;
          var epoch = resultEpoch;
          currentRenderer.whenIdle(function() {
            if (epoch !== resultEpoch) return;
            if (roomPhase !== 'playing' || leavingOnPurpose) return;
            if (!state || state.winner === null || state.winner === undefined) return;
            showResult(w);
          });
        }
      } else {
        showResult(state.winner);
      }
    }
  }

  // What it says comes from the renderer, see ui/result.js
  function showResult(winner) {
    if (currentRenderer && currentRenderer.ownResult) return;
    if (!(currentRenderer && currentRenderer.resultKeepsFullscreen)) fullscreen.exit();
    const overlay = el.overlay;
    const resultEl = el.resultText;
    var res = ResultUI.describe(currentRenderer, state, winner, playerIndex, players);
    var isWin = res.outcome === 'win', isDraw = res.outcome === 'draw';
    var txt = _t(isDraw ? 'draw' : isWin ? 'you_win' : 'you_lose'), sub = res.sub, subHtml = res.html;
    var inMatch = match && match.bestOf > 1 && isMatchGame();
    if (inMatch) {
      var me = playerIndex === 1 ? 1 : 0;
      var gameLine = _t('best_of_' + match.bestOf) + ' · ' + _t('match_score') + ' ' + match.wins[me] + ' : ' + match.wins[1 - me];
      if (match.over) {
        isWin = match.winner === playerIndex;
        txt = match.winner === -1 ? _t('match_draw') : isWin ? _t('match_you_win') : _t('match_you_lose');
      }
      sub = gameLine;
    }
    if (res.note) sub = (sub ? sub + ' · ' : '') + res.note;
    resultEl.textContent = txt;
    resultEl.classList.toggle('win-text', isWin);
    if (!resultHapticPlayed) {
      resultHapticPlayed = true;
      if (!isDraw && !(inMatch && match.over && match.winner === -1) && window.GNHaptics) {
        GNHaptics.play(isWin ? 'win' : 'lose');
      }
    }
    // Same table as already shown: leave it, or a rebroadcast would cut its entrance short
    var resultSig = subHtml ? 'h' + subHtml : 't' + (sub || '');
    if (resultRevealArmed || el.resultSub._resultSig !== resultSig) {
      if (subHtml) el.resultSub.innerHTML = subHtml; else el.resultSub.textContent = sub;
      el.resultSub._resultSig = resultSig;
    }
    syncChangeGame();
    syncNight();
    overlay.style.display = 'flex';
    if (window.Motion && typeof Motion.clearAnnouncements === 'function') Motion.clearAnnouncements();
    syncAnnounceBlock();
    var reveal = resultRevealArmed;
    resultRevealArmed = false;
    if (window.Motion && reveal) {
      var resCard = overlay.querySelector('.overlay-card');
      if (resCard && typeof resCard.animate === 'function') {
        resCard.animate(
          Motion.reduced()
            ? [{ opacity: 0 }, { opacity: 1 }]
            : [{ opacity: 0, transform: 'scale(0.95) translateY(8px)' }, { opacity: 1, transform: 'scale(1) translateY(0)' }],
          { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
        );
      }
      if (!Motion.reduced()) {
        var settle = subHtml ? ResultUI.revealStandings(el.resultSub) : 220;
        // "Play again" shows up once the rest has settled, with one breath to draw the eye
        var againBtn = overlay.querySelector('.btn-accent');
        if (againBtn && typeof againBtn.animate === 'function') {
          againBtn.animate(
            [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none', offset: 0.4 }, { transform: 'scale(1.05)', offset: 0.7 }, { transform: 'none' }],
            { duration: 700, delay: settle + (subHtml ? 200 : 0), easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' }
          );
        }
        // Confetti goes off as first place lands, unless the player has already closed the page
        if (isWin && typeof Motion.confetti === 'function') {
          var confettiEpoch = resultEpoch;
          setTimeout(function() {
            if (confettiEpoch === resultEpoch && overlay.style.display !== 'none' && roomPhase === 'playing') Motion.confetti(1500);
          }, subHtml ? Math.max(0, settle - 200) : 0);
        }
      }
    }
    var st = el.status;
    st.classList.remove('my-turn');
    // The overlay already says win / draw: keep the top line from repeating it
    st.textContent = isWin || isDraw ? _t('game_over') : res.status || _t('opponent_wins');

    // Reset the overlay buttons to their defaults for this fresh result screen.
    // (A previous game's _updateOverlayForNewGame may have changed them.)
    var accentBtn = overlay.querySelector('.btn-accent');
    if (accentBtn) {
      accentBtn.textContent = _t('play_again');
      accentBtn.onclick = function() { window.doRestart(); };
      // 比赛还没分出胜负：直接进下一局，不弹"确定重新开始"
      if (inMatch && !match.over) {
        accentBtn.textContent = _t('next_game');
        accentBtn.onclick = function() { window.doNextRound(); };
      }
      if (res.button) accentBtn.textContent = res.button.text;
      accentBtn.style.display = res.button && res.button.hidden ? 'none' : '';
    }
    pendingRestart = false;

    // Stays open until the player dismisses it, so the final board and score can be read.
    clearTimeout(resultCloseTimer);
  }

  var resultCloseTimer = null;

  // Called when the host starts a new round: replace "play again" with
  // "continue game" for non-host players. The overlay stays visible so the
  // player can press "continue" to dismiss it; the button now just hides the
  // overlay (the new game is already in progress server-side).
  window._updateOverlayForNewGame = function() {
    var accentBtn = el.overlay.querySelector('.btn-accent');
    if (accentBtn) {
      accentBtn.style.display = '';
      accentBtn.textContent = _t('continue_game');
      accentBtn.onclick = function() {
        hideResultOverlay();
      };
    }
    clearTimeout(resultCloseTimer);
  };

  window.makeGameMove = function(data) {
    send('game_move', data);
  };

  var pendingRestart = false; // non-host clicked "play again", waiting for host

  window.doRestart = function() {
    // Host: confirm before restarting. Non-host: request host to restart.
    if (isHost) {
      // Nothing to lose once the result is on screen: only confirm when restarting a game in progress
      var finished = el.overlay.style.display === 'flex' || (state && state.winner !== null && state.winner !== undefined);
      if (!finished && !confirm(_t('restart_confirm'))) return;
      hideResultOverlay();
      resetResultWaitState();
      if (typeof window._beforeGameRestart === 'function') window._beforeGameRestart();
      send('game_restart');
    } else {
      if (pendingRestart) return;
      pendingRestart = true;
      showToast(_t('restart_wait_host'));
      send('request_restart', {});
      // Reset the flag after 10s so they can re-request.
      setTimeout(function() { pendingRestart = false; }, 10000);
    }
  };

  // 麻将结算界面的「下一局」：多局制的正常推进，不该弹"确定要重新开始"的警告框。
  // 非房主仍走请求房主的路径。
  window.doNextRound = function() {
    if (isHost) {
      hideResultOverlay();
      resetResultWaitState();
      if (typeof window._beforeGameRestart === 'function') window._beforeGameRestart();
      send('game_restart');
    } else {
      if (pendingRestart) return;
      pendingRestart = true;
      showToast(_t('restart_wait_host'));
      send('request_restart', {});
      setTimeout(function() { pendingRestart = false; }, 10000);
    }
  };

  window.closeResult = function() {
    hideResultOverlay();
  };

  window.doReturnToRoom = function() {
    var overlayOpen = el.overlay.style.display === 'flex';
    if (roomPhase === 'playing' && !overlayOpen && !isGameFinished() && !confirm(_t('return_room_confirm'))) return;
    if (emotesUI) emotesUI.clearBubbles();
    resetResultWaitState();
    fullscreen.exit();
    hideResultOverlay();
    send('return_to_room');
  };

  var leaveConfirmSheet = null;
  window.__gnLeaveNeedsConfirm = function() {
    if (leavingOnPurpose || terminalRoomError) return false;
    if (roomPhase !== 'playing') return false;
    if (spectating || typeof playerIndex !== 'number' || Number.isNaN(playerIndex) || playerIndex < 0) return false;
    if (state && state.winner !== null && state.winner !== undefined) return false;
    if (el.overlay && el.overlay.style.display && el.overlay.style.display !== 'none') return false;
    if (!(window.GNUI && window.GNUI.sheet)) return false;
    return true;
  };

  window.__gnIsLeaving = function() {
    return leavingOnPurpose || terminalRoomError;
  };

  window.__gnConfirmLeave = function() {
    if (!(window.GNUI && window.GNUI.sheet)) {
      if (typeof window.doLeaveRoom === 'function') window.doLeaveRoom();
      return;
    }
    if (leaveConfirmSheet && leaveConfirmSheet.isOpen()) return;
    if (!leaveConfirmSheet) {
      leaveConfirmSheet = window.GNUI.sheet({ id: 'leaveConfirmSheet', desktopDialog: true, title: '' });
    }
    var box = document.createElement('div');
    box.className = 'ready-missing';
    box.innerHTML = '<p class="ready-missing-names"></p><div class="ready-missing-actions">' +
      '<button type="button" class="btn btn-outline btn-sm" data-act="leave"></button>' +
      '<button type="button" class="btn btn-accent btn-sm" data-act="stay"></button></div>';
    box.querySelector('.ready-missing-names').textContent = _t('leave_confirm_body');
    var leaveBtn = box.querySelector('[data-act="leave"]');
    var stayBtn = box.querySelector('[data-act="stay"]');
    leaveBtn.textContent = _t('leave_confirm_leave');
    stayBtn.textContent = _t('leave_confirm_stay');
    leaveBtn.addEventListener('click', function() {
      leaveConfirmSheet.close();
      if (typeof window.doLeaveRoom === 'function') window.doLeaveRoom();
    });
    stayBtn.addEventListener('click', function() {
      leaveConfirmSheet.close();
    });
    var titleEl = leaveConfirmSheet.el.querySelector('.ui-sheet-title');
    if (titleEl) titleEl.textContent = _t('leave_confirm_title');
    leaveConfirmSheet.setContent(box);
    leaveConfirmSheet.open();
  };

  window.doLeaveRoom = function() {
    if (emotesUI) emotesUI.setJoined(false);
    resetResultWaitState();
    if (typeof window._beforeLeaveRoom === 'function') window._beforeLeaveRoom();
    // 页面马上要 location.replace 跳走，showLobby() 不会执行，必须在这里主动解锁横屏
    fullscreen.leave();
    leavingOnPurpose = true;
    send('leave_room');
    // Keep roomId + resumeToken in localStorage so lobby shows the resume banner
    sessionStorage.setItem('_returnFromGame', '1');
    // The app and newer browsers slide the whole page away; the others get the page's own exit
    var flown = false;
    try { flown = !!(window.GameNestNative && window.GameNestNative.flyOut && window.GameNestNative.flyOut()); } catch (e) {}
    var slides = !window.GameNestNative && 'onpagereveal' in window;
    var shell = document.querySelector('.game-page-shell');
    if (shell && !flown && !slides) shell.classList.add('exit-anim');
    setTimeout(function() {
      window.location.replace('/');
    }, flown ? 300 : slides ? 60 : 350);
  };

  window.openAvatarPicker = function() {
    var me = players ? players.find(function(p) { return p.index === playerIndex && !p.isBot; }) : null;
    AvatarPicker.open({
      avatar: me && me.avatar,
      onAvatar: function(id) {
        AvatarUI.set(el.avatarEmoji, id, 'fill', me);
        send('set_avatar', { avatar: id });
        GNSession.saveAvatar(id);
      }
    });
  };
  window.closeSeatSwapModal = closeSeatSwapModal;

  window._sendNextRound = function() {
    send('next_round');
  };

  // ---- Init ----
  if (!roomId || !game) clearExpiredRoomAndReturn();
  else {
    connect();
    if (typeof window.__gnInitBrowserBack === 'function') window.__gnInitBrowserBack();
  }

  // Pre-populate shell from sessionStorage immediately (before WS connects)
  updateSharedShell();

  // Show lobby initially (will update when room_joined arrives)
  showLobby();
})();
