// public/js/room-client.js
(function() {
  const el = {};
  function cacheElements() {
    ['notifyBar','status','overlay','boardArea','waitingRoom','waitingSlots','waitingStatus','playerBar','resultOverlay','resultText','resultSub','gameStage','gameActions','profileEdit','emojiRow','avatarDrawer','readyBtn','startGameBtn','addBotBtn','gameOptions','seatSwapModal','seatSwapGrid','seatSwapHint','nameInput','avatarEmoji','qrImage','qrRoomCode','roomBadge','muteBtn','gameMenuBtn','fsEnterBtn','fsExitBtn','shareLinkBtn'].forEach(function(id) {
      el[id] = document.getElementById(id);
    });
  }
  cacheElements();

  const saved = GNSession.get() || {};
  let game = saved.game || null;
  const roomId = saved.roomId || null;
  let playerIndex = parseInt(saved.playerIndex);
  const resumeToken = saved.resumeToken || null;


  let ws, state, players, currentRenderer;
  let currentRendererKey = null;  // 麻将四川/广东切换时据此重新 init
  let roomMinPlayers = 0;     // from the server; 0 until room_joined arrives
  let roomPhase = 'lobby';   // 'lobby' | 'ready' | 'playing'
  let isHost = false;
  let myReady = false;
  let terminalRoomError = false;
  let leavingOnPurpose = false; // the app itself is navigating away: no beforeunload prompt
  let seatSwapFromIndex = null;
  let resultHapticPlayed = false;
  let resultEpoch = 0;
  let resultHandledForGameEnd = false;

  function resetResultWaitState() {
    resultEpoch += 1;
    resultHandledForGameEnd = false;
  }

  el.roomBadge.textContent = roomId;

  // Games whose bots read state._options.difficulty (via difficulty.js)
  window._gamesWithDifficulty = [
    'reversi', 'gomoku', 'chess', 'connect4', 'checkers', 'chinesechess', 'go9', 'hearts', 'battleship',
    'tictactoe', 'numberbomb', 'twentyfour', 'uno', 'doudizhu', 'bigtwo', 'texas', 'liarsbar',
    'exploding-kittens', 'flightchess', 'mahjong-sichuan', 'mahjong-cantonese',
    'monopoly', 'werewolf', 'sanguo', 'rummikub', 'davinci', '2048', 'snakebattle', 'sudoku', 'sheeptile', 'undercover', 'quizrace', 'paodekuai', 'blackjack', 'liarsdice', 'pool', 'guandan'
  ];

  // ---- Game name lookup ----
  function _gt(id) {
    return window.gameCatalog && window.gameCatalog.byId(id)
      || { name: id, icon: '?', maxPlayers: 4, supportsAI: true };
  }

  // Games that can be started and played solo (defined in game-catalog.js).
  const SOLO_GAMES = window.SOLO_GAMES || [];
  // Games that need more than 2 players to start (mirrors the server-side minPlayers)
  const MIN_PLAYERS = { bigtwo: 3, guandan: 4 };

  let roomOptions = {};
  let match = null; // best-of-N score for board games, from the server
  let prevPlayerCount = 0;
  const gameInfo = _gt(game);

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

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, function(ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function clearExpiredRoomAndReturn() {
    exitFullscreen();
    setImmersiveLandscape(false);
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

  function getSocketURL() {
    const protocol = location.protocol === 'https:' ? 'wss://' : 'ws://';
    return protocol + location.host;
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
    if (nd) nd.textContent = _t('back_to_lobby');
    nd = document.querySelector('.seat-swap-close');
    if (nd) nd.textContent = _t('cancel');
    nd = document.querySelector('.seat-swap-card strong');
    if (nd) nd.textContent = _t('swap_seat');
    if (el.seatSwapHint) el.seatSwapHint.textContent = _t('swap_hint_full');
    nd = document.querySelector('.avatar-drawer-title');
    if (nd) nd.textContent = _t('choose_avatar');
    if (el.nameInput) el.nameInput.placeholder = _t('name_placeholder');
    if (el.overlay) {
      var btns = el.overlay.querySelectorAll('.btn-outline:not(#resultViewBoard)');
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
    ws = new WebSocket(getSocketURL());
    const sock = ws;
    ws.onopen = () => send('join_room', { roomId, resumeToken, lang: window.__ACTIVE_LANG || 'zh' });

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
        if (msg.match !== undefined) match = msg.match;
        roomPhase = 'playing';
        turnCue(msg.yourTurn);
        showGame();
        updatePlayerBar();
        renderGame();
      },
      game_started(msg) {
        resultHapticPlayed = false;
        resetResultWaitState();
        state = msg.state;
        if (msg.match !== undefined) match = msg.match;
        players = msg.players;
        window._players = players;
        roomPhase = 'playing';
        turnCue(msg.yourTurn);
        showGame();
        updatePlayerBar();
        renderGame();
        el.status.textContent = '';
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
        resetResultWaitState();
        exitFullscreen();
        setImmersiveLandscape(false);
        terminalRoomError = true;
        GNSession.clear();
        if (ws) { try { ws.close(); } catch (e) {} }
        window.location.replace('/?kicked=1');
      },
      host_changed(msg) {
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
        playerIndex = msg.playerIndex;
        GNSession.set({ playerIndex: msg.playerIndex });
        // 多局比赛换边：提示这一局的先后手
        if (roomPhase === 'playing' && match) showToast(_t(msg.playerIndex === 0 ? 'match_swap_first' : 'match_swap_second'));
        updateWaitingRoom();
      },
      player_joined(msg) {
        handlePlayerChange(msg, 'player_joined');
      },
      player_left(msg) {
        handlePlayerChange(msg, 'player_left');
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
      state = msg.state || state;
      players = msg.players || players;
      window._players = players;
      roomPhase = msg.phase || 'lobby';
      if (msg.minPlayers) roomMinPlayers = msg.minPlayers;
      if (msg.options) roomOptions = msg.options;
      if (msg.isPrivate !== undefined) roomOptions.isPrivate = !!msg.isPrivate;
      if (msg.match !== undefined) match = msg.match;
      if (msg.resumeToken) GNSession.set({ resumeToken: msg.resumeToken });
      restoreSavedOptions(msg);
      updateWaitingRoom();
      if (roomPhase === 'playing') {
        showGame();
        renderGame();
      }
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
      roomPhase = msg.phase || roomPhase;
      if (roomPhase === 'playing') {
        showGame();
        updatePlayerBar();
        renderGame();
      } else {
        updateWaitingRoom();
      }
      if (type === 'player_left') {
        resetResultWaitState();
        el.status.textContent = _t('opponent_left');
        el.overlay.style.display = 'none';
      }
    }

    // Server message type -> handler. A Map lookup (not obj[msg.type]) so a crafted type name can
    // never reach an inherited or non-handler property (CodeQL js/unvalidated-dynamic-method-call).
    const handlerMap = new Map(Object.entries(handlers));

    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      GNSession.touch();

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

  // Connect only when no socket is open or opening (retry timer and visibilitychange both use this).
  function reconnectIfClosed() {
    if (terminalRoomError) return;
    if (ws && (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN)) return;
    connect();
  }

  // Returning to the page (phone unlocked / tab switched back): reconnect now instead of waiting.
  document.addEventListener('visibilitychange', function() {
    if (document.visibilityState === 'visible' && ws) reconnectIfClosed();
    syncWakeLock();
  });

  // ---- Mobile play helpers: wake lock, your-turn cue, leave warning ----
  // wakeLock / share / clipboard exist only in secure contexts (not http://192.168.x.x): always feature-detect.
  let wakeLock = null;
  let wakeLockPending = false;
  function syncWakeLock() {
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
  function turnCue(mine) {
    mine = !!mine;
    if (mine && !wasMyTurn) playTurnCue();
    wasMyTurn = mine;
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
    fetch('/api/share-url?room=' + encodeURIComponent(roomId))
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(j) { if (j && j.url) shareUrl = j.url; })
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
      if (navigator.share) {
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
  // 安卓走 WebAppBridge；普通浏览器退化到 Screen Orientation API（多数需已全屏，失败静默）。
  // These games are played only in fullscreen landscape: in the room page their stage is covered by a
  // "tap to play fullscreen" card (fsLaunchCard), and leaving fullscreen brings the card back.
  const FULLSCREEN_GAMES = ['pool', 'mahjong-sichuan', 'mahjong-cantonese', 'doudizhu', 'texas', 'sanguo', 'snakebattle'];
  // Realtime games keep running behind the card (snakes die before the player taps it), so they show
  // the board normally and only offer the top-bar fullscreen button.
  const FS_NO_CARD_GAMES = ['snakebattle'];
  // 方形棋盘游戏：宽屏时玩家栏放左侧、操作按钮放右侧，让棋盘占满中间高度
  const SIDE_LAYOUT_GAMES = ['chess', 'checkers', 'reversi', 'go9', 'gomoku', 'chinesechess'];
  // Other square boards that only borrow the wide three-column stage (no match score / move list)
  const SIDE_STAGE_GAMES = SIDE_LAYOUT_GAMES.concat(['connect4', 'tictactoe']);
  let isFullscreen = false;

  function isFullscreenGame() {
    var eff = typeof window._effectiveGameKey === 'function' ? window._effectiveGameKey() : game;
    return FULLSCREEN_GAMES.indexOf(game) !== -1 || FULLSCREEN_GAMES.indexOf(eff) !== -1;
  }

  function getFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function setImmersiveLandscape(on) {
    try {
      if (window.GameNestNative && window.GameNestNative.setImmersiveLandscape) {
        window.GameNestNative.setImmersiveLandscape(!!on);
      } else if (window.screen && screen.orientation) {
        if (on && screen.orientation.lock) screen.orientation.lock('landscape').catch(function() {});
        else if (!on && screen.orientation.unlock) screen.orientation.unlock();
      }
    } catch (e) { /* 桌面浏览器不支持，静默降级 */ }
  }

  function enterFullscreen() {
    if (isFullscreen || roomPhase !== 'playing' || !isFullscreenGame()) return;
    isFullscreen = true;
    document.body.classList.add('gn-fs');

    var hasNative = !!(window.GameNestNative && window.GameNestNative.setImmersiveLandscape);
    if (hasNative) {
      setImmersiveLandscape(true);
    } else {
      var elDoc = document.documentElement;
      var req = elDoc && (elDoc.requestFullscreen || elDoc.webkitRequestFullscreen);
      if (typeof req === 'function') {
        try {
          var p = req.call(elDoc);
          if (p && typeof p.then === 'function') {
            p.then(function() {
              if (isFullscreen) setImmersiveLandscape(true);
            }, function() {
              if (isFullscreen) setImmersiveLandscape(true);
            });
          } else {
            setImmersiveLandscape(true);
          }
        } catch (e) {
          setImmersiveLandscape(true);
        }
      } else {
        setImmersiveLandscape(true);
      }
    }

    syncLaunchCard();
    window.dispatchEvent(new CustomEvent('gn:fullscreen', { detail: { on: true } }));
    requestAnimationFrame(function() {
      window.dispatchEvent(new Event('resize'));
    });
  }

  function exitFullscreen() {
    if (!isFullscreen) return;
    isFullscreen = false;
    document.body.classList.remove('gn-fs');
    setImmersiveLandscape(false);
    if (getFullscreenElement()) {
      try {
        var ex = document.exitFullscreen || document.webkitExitFullscreen;
        if (typeof ex === 'function') {
          var p = ex.call(document);
          if (p && typeof p.catch === 'function') p.catch(function() {});
        }
      } catch (e) {}
    }
    syncLaunchCard();
    window.dispatchEvent(new CustomEvent('gn:fullscreen', { detail: { on: false } }));
    requestAnimationFrame(function() {
      window.dispatchEvent(new Event('resize'));
    });
  }

  // Android back (public/js/back-preview.js): leave fullscreen first, before leaving the room.
  window.__gnExitFullscreen = function() {
    if (!isFullscreen) return false;
    exitFullscreen();
    return true;
  };

  function onFullscreenChange() {
    if (isFullscreen && !getFullscreenElement()) {
      exitFullscreen();
    }
  }
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);
  if (el.fsEnterBtn) el.fsEnterBtn.addEventListener('click', enterFullscreen);
  if (el.fsExitBtn) el.fsExitBtn.addEventListener('click', exitFullscreen);

  var fsLaunchCard = null;
  function syncLaunchCard() {
    var show = roomPhase === 'playing' && isFullscreenGame() && !isFullscreen && FS_NO_CARD_GAMES.indexOf(game) === -1;
    if (show && !fsLaunchCard) {
      fsLaunchCard = document.createElement('button');
      fsLaunchCard.type = 'button';
      fsLaunchCard.className = 'fs-launch-card';
      fsLaunchCard.innerHTML = '<span class="fs-launch-icon" aria-hidden="true"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg></span><span class="fs-launch-text"></span>';
      fsLaunchCard.addEventListener('click', enterFullscreen);
    }
    if (fsLaunchCard) {
      fsLaunchCard.querySelector('.fs-launch-text').textContent = _t('ui_fs_tap_to_play');
      if (show && fsLaunchCard.parentNode !== el.gameStage) el.gameStage.appendChild(fsLaunchCard);
      fsLaunchCard.hidden = !show;
    }
    el.gameStage.classList.toggle('fs-gated', show);
  }

  function showGame() {
    el.waitingRoom.style.display = 'none';
    el.profileEdit.style.display = 'none';
    el.emojiRow.style.display = 'none';
    el.gameStage.style.display = '';
    el.playerBar.style.display = '';
    el.status.style.display = (game === 'sanguo' || game === 'werewolf' || game === 'undercover') ? 'none' : '';
    // 动作条现在在文档流最底部、不遮挡棋盘，所有游戏都照常显示
    el.gameActions.style.display = '';
    if (el.fsEnterBtn) el.fsEnterBtn.style.display = isFullscreenGame() ? '' : 'none';
    syncLaunchCard();
    el.gameStage.classList.toggle('stage-side', SIDE_STAGE_GAMES.indexOf(game) !== -1);
    syncWakeLock();
    // 棋盘在等待房间还显示时就量过尺寸，舞台出现后让各渲染器按真实位置重新量一次
    requestAnimationFrame(function() { window.dispatchEvent(new Event('resize')); });
  }

  function showLobby() {
    resultHapticPlayed = false;
    resetResultWaitState();
    exitFullscreen();
    setImmersiveLandscape(false);
    if (el.fsEnterBtn) el.fsEnterBtn.style.display = 'none';
    syncLaunchCard();
    el.waitingRoom.style.display = '';
    el.profileEdit.style.display = 'flex';
    el.emojiRow.style.display = '';
    el.gameStage.style.display = 'none';
    if (el.qrImage && roomId) el.qrImage.src = '/qr?room=' + roomId;
    prefetchShareUrl();
    syncWakeLock();
    if (el.qrRoomCode && roomId) el.qrRoomCode.textContent = roomId;
    el.playerBar.style.display = 'none';
    el.status.style.display = 'none';
    el.gameActions.style.display = 'none';
    el.overlay.style.display = 'none';
  }

  function optSegRow(label, key, options, currentVal) {
    var cleanLabel = String(label || '').replace(/[:：]\s*$/, '');
    var row = document.createElement('div');
    row.className = 'ui-opt-row';
    row.setAttribute('data-opt-key', key);
    var lbl = document.createElement('div');
    lbl.className = 'ui-opt-label';
    lbl.textContent = cleanLabel;
    row.appendChild(lbl);
    if (window.GNUI && window.GNUI.segmented) {
      row.appendChild(window.GNUI.segmented({
        label: cleanLabel,
        options: options,
        value: currentVal,
        onChange: function(v) { window._setGameOption(key, v); }
      }));
    }
    return row;
  }

  function difficultyOpts() {
    return [
      { value: 'easy', label: _t('difficulty_easy') },
      { value: 'normal', label: _t('difficulty_normal') },
      { value: 'hard', label: _t('difficulty_hard') }
    ];
  }

  function diffLabelText(d) {
    return d === 'easy' ? _t('difficulty_easy') : d === 'hard' ? _t('difficulty_hard') : _t('difficulty_normal');
  }

  var gameOptionsSheet = null;
  function ensureGameOptionsSheet() {
    if (gameOptionsSheet || !window.GNUI || !window.GNUI.sheet) return gameOptionsSheet;
    gameOptionsSheet = window.GNUI.sheet({
      id: 'gameOptionsSheet',
      title: _t('game_settings'),
      desktopDialog: true,
      onOpen: function() {
        syncGameOptionsSheet(true);
      },
      onClose: function() {
        var btn = document.getElementById('optSummaryBtn');
        if (btn && (!document.activeElement || document.activeElement === document.body)) {
          try { btn.focus({ preventScroll: true }); } catch (e) { btn.focus(); }
        }
      }
    });
    return gameOptionsSheet;
  }

  function buildGameOptionsModel() {
    var parts = [];
    var builders = [];

    if (game === 'twentyfour') {
      var rt = roomOptions.roundTime || 0;
      var mr = roomOptions.maxRounds || 5;
      parts.push(rt === 0 ? _t('unlimited') : rt + _t('seconds'), mr + _t('rounds'));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('round_time_label'), 'roundTime', [0, 30, 60, 90, 120].map(function(t) {
          return { value: t, label: t === 0 ? _t('unlimited') : t + _t('seconds') };
        }), rt));
        target.appendChild(optSegRow(_t('rc_win_rounds_label'), 'maxRounds', [3, 5, 7, 10].map(function(n) {
          return { value: n, label: n + _t('rounds') };
        }), mr));
      });
    } else if (game === 'rummikub') {
      var breakOn = roomOptions.requireBreak !== false;
      parts.push(_t('break_in_rule') + ': ' + (breakOn ? _t('break_on') : _t('break_off')));
      builders.push(function(target) {
        target.insertAdjacentHTML('beforeend',
          '<label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px;min-height:44px;">' +
            '<input type="checkbox" id="optRequireBreak" ' + (breakOn ? 'checked' : '') + ' onchange="window._setGameOption(\'requireBreak\', this.checked)">' +
            _t('require_break') +
          '</label>'
        );
      });
    } else if (game === 'bigtwo') {
      var oneCardOn = roomOptions.oneCardRule !== false;
      parts.push(_t('bt_one_card_rule_short') + ': ' + (oneCardOn ? _t('bt_rule_on') : _t('bt_rule_off')));
      builders.push(function(target) {
        target.insertAdjacentHTML('beforeend',
          '<label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px;min-height:44px;">' +
            '<input type="checkbox" id="optOneCardRule" ' + (oneCardOn ? 'checked' : '') + ' onchange="window._setGameOption(\'oneCardRule\', this.checked)">' +
            _t('bt_one_card_rule') +
          '</label>'
        );
      });
    } else if (game === 'doudizhu') {
      var bm = roomOptions.bidMode || 'rob';
      var fc = roomOptions.firstCaller || 'random';
      var pt = Number(roomOptions.playTimeLimit) || 20;
      var tr = Number(roomOptions.totalRounds) || 3;
      parts.push(
        bm === 'rob' ? _t('ddz_bid_mode_rob') : _t('ddz_bid_mode_score'),
        fc === 'winner' ? _t('ddz_first_caller_winner') : _t('ddz_first_caller_random'),
        _t('ddz_play_time_' + pt) || (pt + _t('seconds')),
        _t('ddz_total_rounds_' + tr) || (tr + _t('rounds'))
      );
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('ddz_bid_mode'), 'bidMode', [
          { value: 'rob', label: _t('ddz_bid_mode_rob') },
          { value: 'score', label: _t('ddz_bid_mode_score') }
        ], bm));
        target.appendChild(optSegRow(_t('ddz_first_caller'), 'firstCaller', [
          { value: 'random', label: _t('ddz_first_caller_random') },
          { value: 'winner', label: _t('ddz_first_caller_winner') }
        ], fc));
        target.appendChild(optSegRow(_t('ddz_play_time'), 'playTimeLimit', [10, 20, 60, 300].map(function(t) {
          return { value: t, label: _t('ddz_play_time_' + t) };
        }), pt));
        target.appendChild(optSegRow(_t('ddz_total_rounds'), 'totalRounds', [3, 6, 9, 12].map(function(n) {
          return { value: n, label: _t('ddz_total_rounds_' + n) };
        }), tr));
      });
    } else if (game === 'monopoly') {
      var rl = roomOptions.roundLimit !== undefined ? Number(roomOptions.roundLimit) : 50;
      var rlLabel = function(v) { return v === 0 ? _t('mono_round_limit_0') : v + _t('mono_round_limit_n'); };
      parts.push(rlLabel(rl));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('mono_round_limit'), 'roundLimit', [30, 50, 80, 0].map(function(v) {
          return { value: v, label: rlLabel(v) };
        }), rl));
      });
    } else if (game === 'sheeptile') {
      var sameBoard = roomOptions.sameBoard !== false;
      parts.push(sameBoard ? _t('same_board') : _t('random_boards'));
      builders.push(function(target) {
        target.insertAdjacentHTML('beforeend',
          '<label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px;min-height:44px;">' +
            '<input type="checkbox" id="optSameBoard" ' + (sameBoard ? 'checked' : '') + ' onchange="window._setGameOption(\'sameBoard\', this.checked)">' +
            _t('same_board') +
          '</label>' +
          '<div style="font-size:12px;color:var(--text-muted);margin-top:4px;">' + _t('random_boards') + '</div>'
        );
      });
    } else if (game === 'truthdare') {
      var tdDecks = [
        ['icebreaker', _t('deck_icebreaker')],
        ['party', _t('deck_party')],
        ['deep', _t('deck_deep')],
        ['challenge', _t('deck_challenge')],
        ['custom', _t('deck_custom')]
      ];
      var tdEnabled = Array.isArray(roomOptions.enabledDecks) && roomOptions.enabledDecks.length > 0
        ? roomOptions.enabledDecks : ['icebreaker', 'party', 'deep', 'challenge'];
      var tdTruths = escapeHtml(roomOptions.customTruths || '');
      var tdDares = escapeHtml(roomOptions.customDares || '');
      var tdNames = tdDecks.filter(function(d) { return tdEnabled.indexOf(d[0]) >= 0; }).map(function(d) { return d[1]; }).join('、');
      var truthCount = (roomOptions.customTruths || '').split(/\r?\n|[;；]/).filter(function(x) { return x.trim(); }).length;
      var dareCount = (roomOptions.customDares || '').split(/\r?\n|[;；]/).filter(function(x) { return x.trim(); }).length;
      parts.push(tdNames || _t('deck_custom'));
      if (truthCount + dareCount > 0) parts.push(_t('deck_custom') + ' ' + (truthCount + dareCount));
      builders.push(function(target) {
        var tdDeckHtml = '';
        tdDecks.forEach(function(d) {
          var checked = tdEnabled.indexOf(d[0]) >= 0;
          tdDeckHtml += '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;font-size:13px;margin:2px 10px 2px 0;">' +
            '<input type="checkbox" class="td-deck" value="' + d[0] + '"' + (checked ? ' checked' : '') + ' onchange="window._tdCollectDecks()">' + d[1] + '</label>';
        });
        target.insertAdjacentHTML('beforeend',
          '<div style="font-size:13px;margin-bottom:8px;">' + _t('enable_decks') + ':<br>' + tdDeckHtml + '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px;">' +
            '<label>' + _t('custom_truths') + '<textarea id="optTdTruths" rows="3" style="width:100%;margin-top:4px;border:1px solid var(--border);border-radius:8px;padding:6px;font-size:13px;box-sizing:border-box;" placeholder="' + _t('custom_truths_placeholder') + '">' + tdTruths + '</textarea></label>' +
            '<label>' + _t('custom_dares') + '<textarea id="optTdDares" rows="3" style="width:100%;margin-top:4px;border:1px solid var(--border);border-radius:8px;padding:6px;font-size:13px;box-sizing:border-box;" placeholder="' + _t('custom_dares_placeholder') + '">' + tdDares + '</textarea></label>' +
          '</div>' +
          '<button type="button" class="btn btn-outline btn-sm" style="margin-top:8px;" onclick="window._tdSaveCustom()">' + _t('save_custom_decks') + '</button>' +
          '<div style="font-size:12px;color:var(--text-muted);margin-top:6px;">' + _t('truthdare_rule_hint') + '</div>'
        );
      });
    } else if (game === 'werewolf') {
      var wwSpeech = roomOptions.speechTime || 60;
      var wwSheriff = roomOptions.sheriff !== false;
      var wwTalk = roomOptions.talkMode === 'chat' ? 'chat' : 'face';
      var wwDiscuss = roomOptions.discussTime !== undefined ? roomOptions.discussTime : 60;
      var wwDiscussLabel = function(v) { return v ? v + _t('seconds') : _t('ww_off'); };
      parts.push(
        _t(wwTalk === 'chat' ? 'ww_talk_chat' : 'ww_talk_face'),
        _t('ww_discuss_time') + ' ' + wwDiscussLabel(wwDiscuss),
        wwSpeech + _t('seconds'),
        _t('ww_sheriff_opt') + ' ' + _t(wwSheriff ? 'ww_on' : 'ww_off')
      );
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('ww_talk_mode'), 'talkMode', [
          { value: 'face', label: _t('ww_talk_face') },
          { value: 'chat', label: _t('ww_talk_chat') }
        ], wwTalk));
        target.appendChild(optSegRow(_t('ww_discuss_time'), 'discussTime', [0, 60, 120, 180].map(function(v) {
          return { value: v, label: wwDiscussLabel(v) };
        }), wwDiscuss));
        target.appendChild(optSegRow(_t('ww_speech_time'), 'speechTime', [30, 60, 90, 120, 180].map(function(v) {
          return { value: v, label: v + _t('seconds') };
        }), wwSpeech));
        target.appendChild(optSegRow(_t('ww_sheriff_opt'), 'sheriff', [
          { value: true, label: _t('ww_on') },
          { value: false, label: _t('ww_off') }
        ], wwSheriff));
        target.insertAdjacentHTML('beforeend',
          '<div style="font-size:12px;color:var(--text-muted);margin-top:8px;line-height:1.5;">' + _t('ww_setup_hint') + '</div>'
        );
      });
    } else if (game === 'undercover') {
      var ucTalk = roomOptions.talkMode === 'chat' ? 'chat' : 'face';
      var ucTime = [30, 45, 60].indexOf(Number(roomOptions.speechTime)) >= 0 ? Number(roomOptions.speechTime) : 45;
      var ucCount = (roomOptions.ucCount === 1 || roomOptions.ucCount === '1') ? '1' : (roomOptions.ucCount === 2 || roomOptions.ucCount === '2') ? '2' : 'auto';
      var ucCountVal = ucCount === '1' ? 1 : ucCount === '2' ? 2 : 'auto';
      var ucCountLabel = ucCount === '1' ? _t('uc_opt_count_1') : ucCount === '2' ? _t('uc_opt_count_2') : _t('uc_opt_count_auto');
      var ucBlank = !!roomOptions.blank;
      var ucDiff = roomOptions.difficulty || 'normal';
      var ucWD = ['mixed', 'easy', 'normal', 'hard'].indexOf(roomOptions.wordDiff) >= 0 ? roomOptions.wordDiff : 'mixed';
      parts.push(_t(ucTalk === 'chat' ? 'uc_opt_talk_chat' : 'uc_opt_talk_face'), _t('uc_opt_time_' + ucTime), ucCountLabel);
      if (ucBlank) parts.push(_t('uc_opt_blank_label'));
      parts.push(_t('uc_worddiff_' + ucWD), diffLabelText(ucDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('uc_opt_talk_label'), 'talkMode', [
          { value: 'face', label: _t('uc_opt_talk_face') },
          { value: 'chat', label: _t('uc_opt_talk_chat') }
        ], ucTalk));
        target.appendChild(optSegRow(_t('uc_opt_time_label'), 'speechTime', [
          { value: 30, label: _t('uc_opt_time_30') },
          { value: 45, label: _t('uc_opt_time_45') },
          { value: 60, label: _t('uc_opt_time_60') }
        ], ucTime));
        target.appendChild(optSegRow(_t('uc_opt_count_label'), 'ucCount', [
          { value: 'auto', label: _t('uc_opt_count_auto') },
          { value: 1, label: _t('uc_opt_count_1') },
          { value: 2, label: _t('uc_opt_count_2') }
        ], ucCountVal));
        target.insertAdjacentHTML('beforeend',
          '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:14px;margin:10px 0;"><input type="checkbox" id="optUcBlank"' + (ucBlank ? ' checked' : '') + ' onchange="window._setGameOption(\'blank\', this.checked)">' + _t('uc_opt_blank_label') + '</label>'
        );
        target.appendChild(optSegRow(_t('uc_opt_worddiff_label'), 'wordDiff', ['mixed', 'easy', 'normal', 'hard'].map(function(d) {
          return { value: d, label: _t('uc_worddiff_' + d) };
        }), ucWD));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), ucDiff));
        target.insertAdjacentHTML('beforeend',
          '<div style="font-size:12px;color:var(--text-muted);margin-top:8px;">' + _t('uc_bot_hint') + '</div>'
        );
      });
    } else if (game === 'drawguess') {
      var dgCats = [['animal',_t('cat_animal')],['food',_t('cat_food')],['daily',_t('cat_daily')],['action',_t('cat_action')],['place',_t('cat_place')],['idiom',_t('cat_idiom')],['movie',_t('cat_movie')],['internet',_t('cat_internet')]];
      var selCats = Array.isArray(roomOptions.categories) && roomOptions.categories.length > 0
        ? roomOptions.categories : dgCats.map(function(c){ return c[0]; });
      var dgDraw = roomOptions.drawTime !== undefined ? roomOptions.drawTime : 90;
      var dgGuess = roomOptions.guessTime !== undefined ? roomOptions.guessTime : 45;
      var dgChoices = roomOptions.wordChoices !== undefined ? roomOptions.wordChoices : 3;
      var dgRounds = roomOptions.rounds !== undefined ? roomOptions.rounds : 0;
      var dgMode = roomOptions.mode || 'stage';
      function _dgRoundsLbl(v) { return v ? _t('dg_rounds_each') + v + _t('dg_rounds_times') : _t('dg_rounds_auto'); }
      function _dgTimeLbl(v) { return v === 0 ? _t('unlimited') : v + _t('seconds'); }
      parts.push(
        dgMode === 'stage' ? _t('mode_stage') : _t('mode_whisper'),
        _dgTimeLbl(dgDraw),
        _dgTimeLbl(dgGuess),
        dgChoices + _t('dg_choices_suffix'),
        _dgRoundsLbl(dgRounds)
      );
      builders.push(function(target) {
        var catHtml = '';
        dgCats.forEach(function(c) {
          var on = selCats.indexOf(c[0]) >= 0;
          catHtml += '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;font-size:13px;margin:2px 8px 2px 0;">' +
            '<input type="checkbox" class="dg-cat" value="' + c[0] + '"' + (on ? ' checked' : '') + ' onchange="window._dgCollectCats()">' + c[1] + '</label>';
        });
        var customVal = (roomOptions.customWords || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
        target.appendChild(optSegRow(_t('mode_label'), 'mode', [
          { value: 'stage', label: _t('mode_stage') },
          { value: 'whisper', label: _t('mode_whisper') }
        ], dgMode));
        target.insertAdjacentHTML('beforeend',
          '<div style="font-size:13px;margin:10px 0 8px;">' + _t('word_categories') + ':<br>' + catHtml + '</div>'
        );
        target.appendChild(optSegRow(_t('draw_time_label'), 'drawTime', [45, 60, 90, 120, 0].map(function(v) {
          return { value: v, label: _dgTimeLbl(v) };
        }), dgDraw));
        target.appendChild(optSegRow(_t('guess_time_label'), 'guessTime', [30, 45, 60, 90, 0].map(function(v) {
          return { value: v, label: _dgTimeLbl(v) };
        }), dgGuess));
        target.appendChild(optSegRow(_t('word_count_label'), 'wordChoices', [
          { value: 1, label: _t('label_1choice') },
          { value: 2, label: _t('label_2choices') },
          { value: 3, label: _t('label_3choices') },
          { value: 5, label: _t('label_5choices') }
        ], dgChoices));
        target.appendChild(optSegRow(_t('dg_rounds_label'), 'rounds', [0, 1, 2, 3, 4].map(function(v) {
          return { value: v, label: _dgRoundsLbl(v) };
        }), dgRounds));
        target.insertAdjacentHTML('beforeend',
          '<div style="font-size:13px;margin-top:10px;">' + _t('custom_words_label') + ':<br>' +
            '<textarea id="optDgCustom" rows="2" style="width:100%;margin-top:4px;border:1px solid var(--border);border-radius:8px;padding:6px;font-size:13px;box-sizing:border-box;" placeholder="' + _t('custom_words_placeholder') + '">' + customVal + '</textarea>' +
            '<button type="button" class="btn btn-outline btn-sm" style="margin-top:6px;" onclick="window._setGameOption(\'customWords\', document.getElementById(\'optDgCustom\').value)">' + _t('save_custom_words') + '</button>' +
          '</div>'
        );
      });
    } else if (game === 'reversi') {
      var bs = roomOptions.boardSize || 8;
      var rvDiff = roomOptions.difficulty || 'normal';
      parts.push(bs + '×' + bs, diffLabelText(rvDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('ec_board_size'), 'boardSize', [
          { value: 8, label: '8×8' },
          { value: 10, label: '10×10' },
          { value: 12, label: '12×12' }
        ], bs));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), rvDiff));
      });
    } else if (game === 'mahjong-sichuan') {
      var mjMode = roomOptions.mahjongMode || 'sichuan';
      var maxFanLabel = function(v) { return v ? tf('mj_fan_n', v) : _t('mj_fan_nolimit'); };
      parts.push(mjMode === 'cantonese' ? _t('mahjong_mode_cantonese') : _t('mahjong_mode_sichuan'));
      if (mjMode === 'cantonese') {
        parts.push(maxFanLabel(roomOptions.mj_maxFan), roomOptions.mj_minFan ? tf('mj_fan_n', roomOptions.mj_minFan) : _t('mj_fan_chicken'));
      }
      function mjToggle(key, labelKey) {
        var checked = roomOptions[key] === true || roomOptions[key] === 'true';
        var desc = _t(labelKey + '_desc');
        var descHtml = (desc && desc !== labelKey + '_desc')
          ? '<div style="font-size:12px;color:var(--text-muted);margin:-2px 0 6px 24px;line-height:1.4;">' + desc + '</div>'
          : '';
        return '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;margin-bottom:6px;">' +
          '<input type="checkbox" ' + (checked ? 'checked' : '') + ' onchange="window._setGameOption(\'' + key + '\', this.checked)" style="width:16px;height:16px;cursor:pointer;">' +
          _t(labelKey) +
          '</label>' + descHtml;
      }
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('mahjong_mode'), 'mahjongMode', [
          { value: 'sichuan', label: _t('mahjong_mode_sichuan') },
          { value: 'cantonese', label: _t('mahjong_mode_cantonese') }
        ], mjMode));
        if (mjMode === 'sichuan') {
          target.insertAdjacentHTML('beforeend',
            '<div style="border-top:1px solid var(--border);padding-top:8px;margin-top:8px;">' +
              '<div style="font-size:12px;font-weight:600;margin-bottom:6px;color:var(--text-muted);">' + _t('mj_rules_title') + '</div>' +
              mjToggle('mj_bloodBattle', 'mj_rule_bloodBattle') +
              mjToggle('mj_multiWinner', 'mj_rule_multiWinner') +
              mjToggle('mj_rain', 'mj_rule_rain') +
              mjToggle('mj_checkFlowerPig', 'mj_rule_checkFlowerPig') +
              mjToggle('mj_checkBigCall', 'mj_rule_checkBigCall') +
              mjToggle('mj_lastFourAutoWin', 'mj_rule_lastFourAutoWin') +
              mjToggle('mj_swapThree', 'mj_rule_swapThree') +
            '</div>'
          );
        } else if (mjMode === 'cantonese') {
          var mjCant = document.createElement('div');
          mjCant.style.cssText = 'border-top:1px solid var(--border);padding-top:8px;margin-top:8px;';
          mjCant.innerHTML =
            '<div style="font-size:12px;font-weight:600;margin-bottom:6px;color:var(--text-muted);">' + _t('mj_rules_cantonese') + '</div>' +
            mjToggle('mj_buyTiles', 'mj_rule_buyTiles') +
            mjToggle('mj_wildcard', 'mj_rule_wildcard');
          mjCant.appendChild(optSegRow(_t('mj_rule_maxFan'), 'mj_maxFan', [
            { value: 0, label: _t('mj_fan_nolimit') },
            { value: 3, label: tf('mj_fan_n', 3) },
            { value: 4, label: tf('mj_fan_n', 4) },
            { value: 5, label: tf('mj_fan_n', 5) }
          ], Number(roomOptions.mj_maxFan) || 0));
          mjCant.appendChild(optSegRow(_t('mj_rule_minFan'), 'mj_minFan', [
            { value: 0, label: _t('mj_fan_chicken') },
            { value: 1, label: tf('mj_fan_n', 1) },
            { value: 3, label: tf('mj_fan_n', 3) }
          ], Number(roomOptions.mj_minFan) || 0));
          target.appendChild(mjCant);
        }
      });
    } else if (game === 'paodekuai') {
      var pdkMustBeat = roomOptions.mustBeat !== false && roomOptions.mustBeat !== 'false';
      var pdkRounds = [1, 3, 5, 8].indexOf(Number(roomOptions.rounds)) >= 0 ? Number(roomOptions.rounds) : 3;
      var pdkTurnTime = [0, 15, 20, 30].indexOf(Number(roomOptions.turnTime)) >= 0 ? Number(roomOptions.turnTime) : 20;
      var pdkDiff = roomOptions.difficulty || 'normal';
      var pdkTimeLabel = pdkTurnTime === 0 ? _t('pdk_turn_time_off') : tf('pdk_turn_time_n', pdkTurnTime);
      parts.push(
        pdkMustBeat ? _t('pdk_must_beat_on') : _t('pdk_must_beat_off'),
        tf('pdk_rounds_n', pdkRounds),
        pdkTimeLabel,
        diffLabelText(pdkDiff)
      );
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('pdk_must_beat_opt'), 'mustBeat', [
          { value: true, label: _t('pdk_must_beat_on') },
          { value: false, label: _t('pdk_must_beat_off') }
        ], pdkMustBeat));
        target.appendChild(optSegRow(_t('pdk_rounds_opt'), 'rounds', [1, 3, 5, 8].map(function(n) {
          return { value: n, label: tf('pdk_rounds_n', n) };
        }), pdkRounds));
        target.appendChild(optSegRow(_t('pdk_turn_time_opt'), 'turnTime', [
          { value: 0, label: _t('pdk_turn_time_off') },
          { value: 15, label: tf('pdk_turn_time_n', 15) },
          { value: 20, label: tf('pdk_turn_time_n', 20) },
          { value: 30, label: tf('pdk_turn_time_n', 30) }
        ], pdkTurnTime));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), pdkDiff));
      });
    } else if (game === 'guandan') {
      var gdLenRaw = roomOptions.gdLength;
      var gdLength = (Number(gdLenRaw) === 4 || Number(gdLenRaw) === 8) ? Number(gdLenRaw) : 'A';
      var gdTimeRaw = roomOptions.gdTurnTime;
      var gdTurnTime = (gdTimeRaw !== undefined && gdTimeRaw !== null && gdTimeRaw !== '' && [0, 20, 30].indexOf(Number(gdTimeRaw)) >= 0) ? Number(gdTimeRaw) : 30;
      var gdDiff = roomOptions.difficulty || 'normal';
      var gdLenLabel = gdLength === 'A' ? _t('gd_length_a') : tf('gd_length_n', gdLength);
      var gdTimeLabel = gdTurnTime === 0 ? _t('gd_turn_time_off') : tf('gd_turn_time_n', gdTurnTime);
      parts.push(gdLenLabel, gdTimeLabel, diffLabelText(gdDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('gd_length_opt'), 'gdLength', [
          { value: 'A', label: _t('gd_length_a') },
          { value: 4, label: tf('gd_length_n', 4) },
          { value: 8, label: tf('gd_length_n', 8) }
        ], gdLength));
        target.appendChild(optSegRow(_t('gd_turn_time_opt'), 'gdTurnTime', [
          { value: 0, label: _t('gd_turn_time_off') },
          { value: 20, label: tf('gd_turn_time_n', 20) },
          { value: 30, label: tf('gd_turn_time_n', 30) }
        ], gdTurnTime));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), gdDiff));
      });
    } else if (game === 'liarsdice') {
      var ldStartDice = [3, 4, 5].indexOf(Number(roomOptions.startDice)) >= 0 ? Number(roomOptions.startDice) : 5;
      var ldOnesWild = roomOptions.onesWild !== false && roomOptions.onesWild !== 'false';
      var ldTurnTime = [0, 15, 20, 30].indexOf(Number(roomOptions.turnTime)) >= 0 ? Number(roomOptions.turnTime) : 20;
      var ldDiff = roomOptions.difficulty || 'normal';
      var ldTimeLabel = ldTurnTime === 0 ? _t('ld_turn_time_off') : tf('ld_turn_time_n', ldTurnTime);
      parts.push(
        tf('ld_start_dice_n', ldStartDice),
        _t('ld_ones_wild_opt') + ' ' + (ldOnesWild ? _t('ld_ones_wild_yes') : _t('ld_ones_wild_no')),
        ldTimeLabel,
        diffLabelText(ldDiff)
      );
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('ld_start_dice_opt'), 'startDice', [3, 4, 5].map(function(n) {
          return { value: n, label: tf('ld_start_dice_n', n) };
        }), ldStartDice));
        target.appendChild(optSegRow(_t('ld_ones_wild_opt'), 'onesWild', [
          { value: true, label: _t('ld_ones_wild_yes') },
          { value: false, label: _t('ld_ones_wild_no') }
        ], ldOnesWild));
        target.appendChild(optSegRow(_t('ld_turn_time_opt'), 'turnTime', [
          { value: 0, label: _t('ld_turn_time_off') },
          { value: 15, label: tf('ld_turn_time_n', 15) },
          { value: 20, label: tf('ld_turn_time_n', 20) },
          { value: 30, label: tf('ld_turn_time_n', 30) }
        ], ldTurnTime));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), ldDiff));
      });
    } else if (game === 'quizrace') {
      var qrCount = [10, 15, 20].indexOf(Number(roomOptions.questionCount)) >= 0 ? Number(roomOptions.questionCount) : 10;
      var qrTime = [10, 15, 20].indexOf(Number(roomOptions.timePerQuestion)) >= 0 ? Number(roomOptions.timePerQuestion) : 15;
      var qrCat = roomOptions.category || 'all';
      var qrDiff = roomOptions.difficulty || 'normal';
      var qrCats = ['all', 'general', 'geography', 'science', 'history', 'nature', 'sports', 'culture', 'food', 'idiom', 'life', 'cncult', 'anime', 'mental'];
      var qrQD = ['mixed', 'easy', 'normal', 'hard'].indexOf(roomOptions.questionDiff) >= 0 ? roomOptions.questionDiff : 'mixed';
      var qrSelStyle = 'background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:6px 10px;font-size:14px;min-height:44px;max-width:100%;';
      parts.push(
        qrCount + _t('qr_opt_questions_unit'),
        qrTime + _t('qr_opt_seconds_unit'),
        _t('qr_cat_' + qrCat),
        _t('qr_qdiff_' + qrQD),
        diffLabelText(qrDiff)
      );
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('qr_opt_question_count'), 'questionCount', [10, 15, 20].map(function(n) {
          return { value: n, label: n + _t('qr_opt_questions_unit') };
        }), qrCount));
        target.appendChild(optSegRow(_t('qr_opt_time_per_question'), 'timePerQuestion', [10, 15, 20].map(function(s) {
          return { value: s, label: s + _t('qr_opt_seconds_unit') };
        }), qrTime));
        target.insertAdjacentHTML('beforeend',
          '<div class="ui-opt-row">' +
            '<label class="ui-opt-label" for="optQrCategory">' + _t('qr_opt_category').replace(/[:：]\s*$/, '') + '</label>' +
            '<select id="optQrCategory" onchange="window._setGameOption(\'category\', this.value)" style="' + qrSelStyle + '">' +
              qrCats.map(function(c) { return '<option value="' + c + '"' + (qrCat === c ? ' selected' : '') + '>' + _t('qr_cat_' + c) + '</option>'; }).join('') +
            '</select>' +
          '</div>'
        );
        target.appendChild(optSegRow(_t('qr_opt_qdiff'), 'questionDiff', ['mixed', 'easy', 'normal', 'hard'].map(function(d) {
          return { value: d, label: _t('qr_qdiff_' + d) };
        }), qrQD));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), qrDiff));
      });
    } else if (game === 'blackjack') {
      var bjDecks = [1, 2, 4].indexOf(Number(roomOptions.decks)) >= 0 ? Number(roomOptions.decks) : 2;
      var bjRounds = [5, 10, 15].indexOf(Number(roomOptions.rounds)) >= 0 ? Number(roomOptions.rounds) : 10;
      var bjTime = [0, 15, 20, 30].indexOf(Number(roomOptions.turnTime)) >= 0 ? Number(roomOptions.turnTime) : 20;
      var bjDiff = roomOptions.difficulty || 'normal';
      var bjTimeLbl = bjTime === 0 ? _t('pdk_turn_time_off') : tf('pdk_turn_time_n', bjTime);
      parts.push(
        bjDecks + _t('bj_decks_unit'),
        bjRounds + _t('bj_rounds_unit'),
        bjTimeLbl,
        diffLabelText(bjDiff)
      );
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('bj_opt_decks'), 'decks', [1, 2, 4].map(function(d) {
          return { value: d, label: d + _t('bj_decks_unit') };
        }), bjDecks));
        target.appendChild(optSegRow(_t('bj_opt_rounds'), 'rounds', [5, 10, 15].map(function(r) {
          return { value: r, label: r + _t('bj_rounds_unit') };
        }), bjRounds));
        target.appendChild(optSegRow(_t('bj_opt_time'), 'turnTime', [
          { value: 0, label: _t('pdk_turn_time_off') },
          { value: 15, label: tf('pdk_turn_time_n', 15) },
          { value: 20, label: tf('pdk_turn_time_n', 20) },
          { value: 30, label: tf('pdk_turn_time_n', 30) }
        ], bjTime));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), bjDiff));
      });
    } else if (game === 'pool') {
      var poolVariant = roomOptions.variant === 'snooker' ? 'snooker' : '8ball';
      var poolDiff = roomOptions.difficulty || 'normal';
      parts.push(_t(poolVariant === 'snooker' ? 'pool_variant_snooker' : 'pool_variant_8ball'), diffLabelText(poolDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('pool_variant_label'), 'variant', [
          { value: '8ball', label: _t('pool_variant_8ball') },
          { value: 'snooker', label: _t('pool_variant_snooker') }
        ], poolVariant));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), poolDiff));
      });
    } else if (game === 'gomoku') {
      var gkRenju = roomOptions.renju === true || roomOptions.renju === 'true';
      var gkDiff = roomOptions.difficulty || 'normal';
      if (gkRenju) parts.push(_t('gk_renju_label'));
      parts.push(diffLabelText(gkDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('gk_renju_label'), 'renju', [
          { value: false, label: _t('gk_renju_off') },
          { value: true, label: _t('gk_renju_on') }
        ], gkRenju));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), gkDiff));
      });
    } else if (game === 'uno') {
      var unoStack = roomOptions.unoStack !== false && roomOptions.unoStack !== 'false';
      var unoSevenZero = roomOptions.unoSevenZero === true || roomOptions.unoSevenZero === 'true';
      var unoDiff = roomOptions.difficulty || 'normal';
      parts.push(
        _t('uno_opt_stack') + ': ' + _t(unoStack ? 'uno_opt_on' : 'uno_opt_off'),
        unoSevenZero ? _t('uno_opt_seven_zero') : '',
        diffLabelText(unoDiff)
      );
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('uno_opt_stack'), 'unoStack', [
          { value: false, label: _t('uno_opt_off') },
          { value: true, label: _t('uno_opt_on') }
        ], unoStack));
        target.appendChild(optSegRow(_t('uno_opt_seven_zero'), 'unoSevenZero', [
          { value: false, label: _t('uno_opt_off') },
          { value: true, label: _t('uno_opt_on') }
        ], unoSevenZero));
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), unoDiff));
      });
    } else if (gameInfo.supportsAI && window._gamesWithDifficulty.indexOf(game) >= 0) {
      var curDiff = roomOptions.difficulty || 'normal';
      parts.push(diffLabelText(curDiff));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('difficulty_label'), 'difficulty', difficultyOpts(), curDiff));
      });
    }

    if (SIDE_LAYOUT_GAMES.indexOf(game) !== -1) {
      var bo = roomOptions.bestOf || 1;
      parts.push(_t('best_of_' + bo));
      builders.push(function(target) {
        target.appendChild(optSegRow(_t('best_of_label'), 'bestOf', [1, 3, 5].map(function(n) {
          return { value: n, label: _t('best_of_' + n) };
        }), bo));
      });
    }

    var hasOptions = builders.length > 0;
    if (hasOptions && roomPhase !== 'playing') {
      var isPriv = !!roomOptions.isPrivate;
      if (isPriv) parts.push(_t('ui_private_short'));
      builders.push(function(target) {
        var privWrap = document.createElement('div');
        privWrap.className = 'ui-switch-wrap';
        privWrap.innerHTML =
          '<div class="ui-switch-row">' +
            '<div class="ui-switch-copy">' +
              '<label class="ui-switch-label" for="optIsPrivate">' + _t('private_room_checkbox') + '</label>' +
              '<span class="ui-switch-hint">' + _t('private_room_hint') + '</span>' +
            '</div>' +
            '<button type="button" id="optIsPrivate" class="ui-switch' + (isPriv ? ' is-on' : '') + '" role="switch" aria-checked="' + (isPriv ? 'true' : 'false') + '">' +
              '<span class="ui-switch-thumb" aria-hidden="true"></span>' +
            '</button>' +
          '</div>';
        var privBtn = privWrap.querySelector('#optIsPrivate');
        if (privBtn) {
          privBtn.addEventListener('click', function() {
            var next = !roomOptions.isPrivate;
            privBtn.setAttribute('aria-checked', next ? 'true' : 'false');
            privBtn.classList.toggle('is-on', next);
            window._setPrivate(next);
          });
        }
        target.appendChild(privWrap);
      });
    }

    return {
      hasOptions: hasOptions,
      summaryText: parts.filter(Boolean).join(' · '),
      renderControls: function(target) {
        builders.forEach(function(fn) { fn(target); });
        var doneWrap = document.createElement('div');
        doneWrap.className = 'ui-sheet-done-wrap';
        var doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'btn btn-accent btn-sm ui-sheet-done';
        doneBtn.textContent = _t('ui_done');
        doneBtn.addEventListener('click', function() {
          if (gameOptionsSheet) gameOptionsSheet.close();
        });
        doneWrap.appendChild(doneBtn);
        target.appendChild(doneWrap);
      }
    };
  }

  function syncGameOptionsSheet(skipFocusRestore, model) {
    if (!gameOptionsSheet) return;
    model = model || buildGameOptionsModel();
    if (!model.hasOptions || !isHost) {
      if (gameOptionsSheet.isOpen()) gameOptionsSheet.close();
      return;
    }

    var active = document.activeElement;
    var focusTarget = null;
    var savedTextarea = null;
    if (!skipFocusRestore && active && gameOptionsSheet.bodyEl.contains(active)) {
      if (active.tagName === 'TEXTAREA' && active.id) {
        savedTextarea = {
          id: active.id,
          value: active.value,
          start: active.selectionStart,
          end: active.selectionEnd
        };
      }
      if (active.id) {
        focusTarget = { id: active.id };
      } else {
        var seg = active.closest && active.closest('[data-opt-key]');
        if (seg) {
          var btns = Array.prototype.slice.call(seg.querySelectorAll('.ui-seg-btn'));
          focusTarget = { optKey: seg.getAttribute('data-opt-key'), idx: btns.indexOf(active) };
        } else if (active.classList && active.classList.contains('ui-sheet-done')) {
          focusTarget = { cls: 'ui-sheet-done' };
        }
      }
    }

    var wrap = document.createElement('div');
    model.renderControls(wrap);
    gameOptionsSheet.setContent(wrap);

    if (savedTextarea) {
      var ta = gameOptionsSheet.bodyEl.querySelector('#' + savedTextarea.id);
      if (ta) {
        ta.value = savedTextarea.value;
        try { ta.setSelectionRange(savedTextarea.start, savedTextarea.end); } catch (e) {}
      }
    }

    if (focusTarget) {
      var nextFocus = null;
      if (focusTarget.id) {
        nextFocus = gameOptionsSheet.bodyEl.querySelector('#' + focusTarget.id);
      } else if (focusTarget.optKey) {
        var nextSeg = gameOptionsSheet.bodyEl.querySelector('[data-opt-key="' + focusTarget.optKey + '"]');
        if (nextSeg) {
          var nextBtns = nextSeg.querySelectorAll('.ui-seg-btn');
          nextFocus = nextBtns[focusTarget.idx] || nextSeg.querySelector('.ui-seg-btn.is-selected') || nextBtns[0];
        }
      } else if (focusTarget.cls) {
        nextFocus = gameOptionsSheet.bodyEl.querySelector('.' + focusTarget.cls);
      }
      if (nextFocus && typeof nextFocus.focus === 'function') {
        try { nextFocus.focus({ preventScroll: true }); } catch (e) { nextFocus.focus(); }
      }
    }
  }

  function renderGameOptions(syncOpenSheet) {
    var optionsEl = el.gameOptions;
    if (!optionsEl) return;
    var model = buildGameOptionsModel();
    if (!model.hasOptions) {
      optionsEl.style.display = 'none';
      optionsEl.innerHTML = '';
      if (gameOptionsSheet && gameOptionsSheet.isOpen()) gameOptionsSheet.close();
      return;
    }

    optionsEl.style.display = 'block';
    optionsEl.style.padding = '0';
    optionsEl.style.background = 'transparent';

    if (isHost) {
      var existingBtn = optionsEl.querySelector('#optSummaryBtn');
      if (existingBtn) {
        var lblEl = existingBtn.querySelector('.ui-opt-summary-label');
        var valEl = existingBtn.querySelector('.ui-opt-summary-val');
        if (lblEl) lblEl.textContent = _t('game_settings');
        if (valEl) valEl.textContent = model.summaryText;
      } else {
        optionsEl.innerHTML = '';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'optSummaryBtn';
        btn.className = 'ui-opt-summary';
        btn.innerHTML =
          '<span class="ui-opt-summary-label"></span>' +
          '<span class="ui-opt-summary-val"></span>' +
          '<span class="ui-opt-summary-chev" aria-hidden="true">›</span>';
        btn.querySelector('.ui-opt-summary-label').textContent = _t('game_settings');
        btn.querySelector('.ui-opt-summary-val').textContent = model.summaryText;
        btn.addEventListener('click', function() {
          if (document.activeElement !== btn) {
            try { btn.focus({ preventScroll: true }); } catch (e) { btn.focus(); }
          }
          var sheet = ensureGameOptionsSheet();
          if (sheet) sheet.open();
        });
        optionsEl.appendChild(btn);
      }
      if (syncOpenSheet && gameOptionsSheet && gameOptionsSheet.isOpen()) {
        syncGameOptionsSheet(false, model);
      }
    } else {
      if (gameOptionsSheet && gameOptionsSheet.isOpen()) gameOptionsSheet.close();
      var existingRow = optionsEl.querySelector('#optSummaryRow');
      if (existingRow) {
        var rLbl = existingRow.querySelector('.ui-opt-summary-label');
        var rVal = existingRow.querySelector('.ui-opt-summary-val');
        if (rLbl) rLbl.textContent = _t('game_settings');
        if (rVal) rVal.textContent = model.summaryText;
      } else {
        optionsEl.innerHTML = '';
        var row = document.createElement('div');
        row.id = 'optSummaryRow';
        row.className = 'ui-opt-summary is-readonly';
        row.innerHTML =
          '<span class="ui-opt-summary-label"></span>' +
          '<span class="ui-opt-summary-val"></span>';
        row.querySelector('.ui-opt-summary-label').textContent = _t('game_settings');
        row.querySelector('.ui-opt-summary-val').textContent = model.summaryText;
        optionsEl.appendChild(row);
      }
    }
  }

  // ---- Waiting Room ----
  function updateWaitingRoom() {
    // 房主身份与 phase 无关，必须在 playing 早退之前算：
    // 中途退出房间会让页面重载、isHost 归 false，再重连进 playing 房间时
    // 若在早退之后才算，就永远读不到服务端下发的 isHost。
    const myInfo = players ? players.find(p => p.index === playerIndex && !p.isBot) : null;
    isHost = myInfo ? myInfo.isHost : false;
    myReady = myInfo ? myInfo.ready : false;

    if (roomPhase === 'playing') {
      if (gameOptionsSheet && gameOptionsSheet.isOpen()) gameOptionsSheet.close();
      updateSharedShell();
      showGame();
      updatePlayerBar();
      return;
    }
    showLobby();

    // Update shared shell copy
    updateSharedShell();

    // Profile: name + avatar
    var avatarEmoji = el.avatarEmoji;
    var nameInput = el.nameInput;
    var emojiRow = el.emojiRow;
    if (myInfo) {
      if (avatarEmoji) avatarEmoji.textContent = myInfo.avatar || '😊';
      if (nameInput && nameInput !== document.activeElement) nameInput.value = myInfo.name || '';
    }

    // Build emoji grid once
    if (emojiRow && !emojiRow.dataset.built) {
      var emojis = ['😊','😂','🤣','😍','😎','🤩','😇','🤠','💀','👻','🎃','🤖','👾','🐱','🐶','🦊','🐼','🐸','🦄','🐙','🌈','⭐','🔥','❤️','🍕','🎸','⚽','🚀','🎯','💰','🧩','🎲','🃏','🏆','💣','🔮','🎨','🍀','🌻','🐉','🍄','💎','👑','💪','🎉','🦖','🦝','🐒','🐳'];
      for (var e = 0; e < emojis.length; e++) {
        (function(emoji) {
          var btn = document.createElement('button');
          btn.textContent = emoji;
          btn.className = 'emoji-btn';
          btn.addEventListener('click', function() {
            if (avatarEmoji) avatarEmoji.textContent = emoji;
            emojiRow.querySelectorAll('.emoji-btn').forEach(function(b) { b.classList.remove('selected'); });
            btn.classList.add('selected');
            send('set_avatar', { avatar: emoji });
            GNSession.saveAvatar(emoji);
            if (window.closeAvatarDrawer) window.closeAvatarDrawer();
          });
          emojiRow.appendChild(btn);
        })(emojis[e]);
      }
      emojiRow.dataset.built = '1';
    }

    // Mark current avatar as selected in the grid
    if (emojiRow && myInfo && myInfo.avatar) {
      emojiRow.querySelectorAll('.emoji-btn').forEach(function(b) {
        b.classList.toggle('selected', b.textContent === myInfo.avatar);
      });
    }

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
    const defaultSlots = gameInfo.maxPlayers || 4;
    let maxSlots = defaultSlots;
    if (players && players.length > 0) {
      maxSlots = Math.min(defaultSlots, Math.max(players.length + 1, 2));
    }

    // Build slots
    const slots = el.waitingSlots;
    let html = '';
    for (let i = 0; i < maxSlots; i++) {
      const player = players ? players.find(p => p.index === i) : null;
      if (player) {
        const isMe = player.index === playerIndex && !player.isBot;
        const meClass = isMe ? ' me' : '';
        const botClass = player.isBot ? ' ai' : '';
        const disconnected = !player.isBot && player.connected === false;
        let tagsHtml = '';
        if (player.isHost) tagsHtml += '<span class="waiting-slot-badge host">👑 ' + _t('host') + '</span>';
        if (player.isBot) {
          tagsHtml += '<span class="waiting-slot-badge ai">🤖 AI</span>';
          if (isHost) tagsHtml += '<button class="waiting-slot-xbtn" data-bot-index="' + i + '" title="' + _t('remove_bot') + '">✕</button>';
        } else if (disconnected) {
          tagsHtml += '<span class="waiting-slot-badge" style="background:#fff3e0;color:#e67e22">📱 ' + _t('in_lobby') + '</span>';
        } else if (player.ready) {
          tagsHtml += '<span class="waiting-slot-badge ready">✓ ' + _t('ready_status') + '</span>';
        } else {
          tagsHtml += '<span class="waiting-slot-badge">' + _t('not_ready') + '</span>';
        }
        // 房主可移出真人玩家（不能踢自己/房主）
        if (isHost && !player.isBot && !player.isHost) {
          tagsHtml += '<button class="waiting-slot-xbtn" data-kick-index="' + i + '" title="' + _t('kick_player') + '">✕</button>';
        }
        html +=
          '<div class="waiting-slot occupied' + meClass + '">' +
            '<div class="waiting-slot-avatar" style="background:' + getSlotColor(i) + '">' +
              escapeHtml(player.avatar || (player.isBot ? '🤖' : '😊')) +
            '</div>' +
            '<div class="waiting-slot-info">' +
              '<div class="waiting-slot-name">' + escapeHtml(player.name) + (isMe ? ' (' + _t('you') + ')' : '') + '</div>' +
              '<div class="waiting-slot-tags">' + tagsHtml + '</div>' +
            '</div>' +
            '<button class="waiting-slot-swap" data-from="' + i + '" title="⇅">⇅</button>' +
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

    // ---- Game Options (compact summary row + settings sheet) ----
    renderGameOptions(true);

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
        const allReady = players && players.filter(p => !p.isBot).every(p => p.ready);
        const totalPlayers = players ? players.length : 0;
        const minPlayers = roomMinPlayers || (SOLO_GAMES.indexOf(game) >= 0 ? 1 : 2);
        const canStart = allReady && totalPlayers >= minPlayers;
        startBtn.disabled = !canStart;
        startBtn.classList.toggle('disabled', !canStart);
        setInlineHint(startBtn, 'startHint', canStart || !allReady ? '' : _t('need_more_players').replace('%s', minPlayers)); // the status line below already says "waiting for everyone to be ready"
      } else {
        setInlineHint(startBtn, 'startHint', '');
      }
      startBtn.onclick = function() {
        send('start_game');
      };
    }

    // Add bot button (host only)
    if (addBotBtn) {
      const supportsAI = gameInfo.supportsAI !== false;
      addBotBtn.style.display = isHost && supportsAI ? '' : 'none';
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
      const allReady = players && players.filter(p => !p.isBot).every(p => p.ready);
      const totalPlayers = players ? players.length : 0;
      const minNeeded = SOLO_GAMES.indexOf(game) >= 0 ? 1 : 2;
      if (allReady && totalPlayers >= minNeeded) {
        waitingStatus.textContent = isHost ? _t('all_ready_start') : _t('waiting_host_start');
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

  function updatePlayerBar() {
    const bar = el.playerBar;
    bar.innerHTML = '';
    if (!players) return;
    // Ensure the tooltip div exists once
    ensurePlayerTooltip();
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const tag = document.createElement('div');
      var extraCls = '';
      if (game === 'gomoku' || game === 'go9') {
        extraCls = p.index === 0 ? ' stone-black' : ' stone-white';
      } else if (game === 'guandan') {
        extraCls = (p.index % 2 === playerIndex % 2) ? ' team-a' : ' team-b';
      }
      tag.className = 'player-tag p' + p.index + extraCls;
      if (state && state.currentPlayer === p.index) tag.classList.add('active');
      const avatar = p.avatar || (p.isBot ? '\u{1F916}' : '\u{1F60A}');
      const botSuffix = (p.isBot && avatar !== '\u{1F916}') ? ' \u{1F916}' : '';
      let teamBadge = '';
      if (game === 'guandan') {
        var sameTeam = (p.index % 2 === playerIndex % 2);
        var teamText = p.index === (playerIndex + 2) % 4 ? _t('gd_partner_badge') : _t(sameTeam ? 'gd_our_team' : 'gd_opp_team');
        teamBadge = '<span class="player-team-badge ' + (sameTeam ? 'team-a' : 'team-b') + '">' + escapeHtml(teamText) + '</span>';
      }
      tag.innerHTML = '<span class="dot"></span><span class="player-tag-avatar">' + escapeHtml(avatar) + '</span><span class="player-tag-name">' + escapeHtml(p.name) + botSuffix + '</span>' + teamBadge;
      // Tap to show name tooltip (works on touch + mouse)
      tag.addEventListener('click', function(e) {
        e.stopPropagation();
        showPlayerTooltip(p.name, tag);
      });
      bar.appendChild(tag);
      if (i < players.length - 1) {
        const vs = document.createElement('span');
        vs.className = 'vs-text'; vs.textContent = game === 'guandan' ? '·' : 'VS'; bar.appendChild(vs);
      }
    }
    // Overflowing bar (many players): bring whoever is acting into view
    const act = bar.querySelector('.player-tag.active');
    if (act && bar.scrollWidth > bar.clientWidth) {
      const br = bar.getBoundingClientRect(), ar = act.getBoundingClientRect();
      bar.scrollLeft += (ar.left + ar.width / 2) - (br.left + br.width / 2);
    }
    if (!state || state.winner == null) {
      const st = el.status;
      st.classList.remove('my-turn');
      if (players.length < 2) st.textContent = SOLO_GAMES.indexOf(game) >= 0 ? '' : _t('waiting_players');
      else if (state && state.currentPlayer === playerIndex) {
        st.textContent = _t('your_turn');
        st.classList.add('my-turn');
      }
      else if (state && state.currentPlayer >= 0) st.textContent = _t('opponent_turn');
      else if (state) st.textContent = _t('realtime_race');
      // These renderers draw their own whose-turn header; the generic line would be wrong for them.
      if (game === 'sanguo' || game === 'werewolf' || game === 'undercover' || game === 'quizrace' || game === 'blackjack' || game === 'liarsdice' || game === 'guandan') st.style.display = 'none';
    }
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

  // ---- Side info for board games: match score, captures, recent moves ----
  var CHESS_FIG = [{ K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙' }, { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' }];
  var XQ_NAME = [{ K: '帅', A: '仕', E: '相', H: '马', R: '车', C: '炮', P: '兵' }, { K: '将', A: '士', E: '象', H: '马', R: '车', C: '炮', P: '卒' }];
  var CN_NUM = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  function esc(v) { return String(v).replace(/[&<>"]/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // Which side made move i, and the stone/piece colour class for that side
  function moveSide(m, i) {
    if (game === 'chess') return i % 2;
    if (m.piece && m.piece.side != null) return m.piece.side;
    if (m.player != null) return m.player;
    return m.side != null ? m.side : i % 2;
  }
  function sideClass(side) {
    if (game === 'chess') return side === 0 ? 'w' : 'b';
    if (game === 'checkers' || game === 'chinesechess') return side === 0 ? 'r' : 'b';
    return side === 0 ? 'b' : 'w'; // reversi / go9 / gomoku: player 0 plays black
  }
  function sq(p) {
    var size = (state && state.boardSize) || (game === 'go9' ? 9 : game === 'gomoku' ? 15 : 8);
    return 'ABCDEFGHJKLMNOP'.charAt(p.col) + (size - p.row);
  }
  // Traditional xiangqi notation, e.g. 炮二平五 / 马8进7
  function xqNotation(m) {
    var side = m.piece.side, t = m.piece.type;
    var file = function(c) { return side === 0 ? CN_NUM[9 - c] : String(c + 1); };
    var dist = function(n) { return side === 0 ? CN_NUM[n] : String(n); };
    var fwd = side === 0 ? m.toRow < m.fromRow : m.toRow > m.fromRow;
    var act, val;
    if (m.toRow === m.fromRow) { act = '平'; val = file(m.toCol); }
    else {
      act = fwd ? '进' : '退';
      val = (t === 'H' || t === 'E' || t === 'A') ? file(m.toCol) : dist(Math.abs(m.toRow - m.fromRow));
    }
    return XQ_NAME[side][t] + file(m.fromCol) + act + val;
  }
  // One move → { text, note }; text is the move itself, note a short muted detail
  function moveText(m, i) {
    var side = moveSide(m, i);
    if (m.pass) return { text: _t('side_pass'), note: '' };
    if (game === 'chess') {
      var san = m.san || '';
      if (/^O-O/.test(san)) return { text: san, note: '' };
      var fig = /^[KQRBN]/.test(san) ? CHESS_FIG[side][san[0]] : CHESS_FIG[side].P;
      return { fig: fig, text: /^[KQRBN]/.test(san) ? san.slice(1) : san, note: '' };
    }
    if (game === 'chinesechess') return { text: xqNotation(m), note: m.captured ? tf('side_took', XQ_NAME[m.captured.side][m.captured.type]) : '' };
    if (game === 'checkers') return { text: sq(m.from) + ' → ' + sq(m.to), note: m.captures && m.captures.length ? tf('side_took_n', m.captures.length) : '' };
    if (game === 'reversi') return { text: sq(m), note: m.flips ? tf('side_flipped', m.flips.length) : '' };
    if (game === 'go9') return { text: sq(m), note: m.captured ? tf('side_took_n', m.captured) : '' };
    return { text: sq(m), note: '' };
  }

  function updateStageInfo() {
    var box = document.getElementById('stageInfo');
    if (!box) return;
    if (SIDE_LAYOUT_GAMES.indexOf(game) === -1 || !state) { box.style.display = 'none'; return; }
    var name = function(i) { return i === playerIndex ? _t('you') : window.getPlayerName(i); };
    var stone = function(side) { return '<i class="si-stone ' + sideClass(side) + '"></i>'; };
    var html = '';
    if (match && match.bestOf > 1) {
      var me = playerIndex === 1 ? 1 : 0; // your score always on the left
      var gameNo = Math.min(match.played + (state.winner == null ? 1 : 0), match.bestOf);
      html += '<div class="si-block si-match"><div class="si-title">' + _t('best_of_' + match.bestOf) + ' · ' + tf('match_game_n', gameNo) + '</div>' +
        '<div class="si-score"><span>' + esc(name(me)) + '</span><b>' + match.wins[me] + ' : ' + match.wins[1 - me] + '</b><span>' + esc(name(1 - me)) + '</span></div></div>';
    }
    var hist = state.moveHistory || [];
    // Counts shown on phones too (pieces for reversi, captures for checkers); chess/xiangqi captures are desktop only
    var countTitle = '', counts = null, capRow = '';
    if (game === 'reversi' && state.scores) {
      countTitle = _t('side_pieces'); counts = [state.scores[0], state.scores[1]];
    } else if (game === 'checkers') {
      countTitle = _t('side_captured'); counts = [0, 0];
      hist.forEach(function(m) { if (m.piece && m.captures) counts[m.piece.side] += m.captures.length; });
    } else if (game === 'chess' || game === 'chinesechess') {
      var caps = ['', ''];
      hist.forEach(function(m, i) {
        if (!m.captured) return;
        var s0 = moveSide(m, i);
        caps[s0] += game === 'chess' ? CHESS_FIG[1 - s0][m.captured.toUpperCase()] : XQ_NAME[m.captured.side][m.captured.type];
      });
      capRow = '<div class="si-title">' + _t('side_captured') + '</div>' +
        '<div class="si-cap">' + stone(0) + '<span>' + (caps[0] || '—') + '</span></div><div class="si-cap">' + stone(1) + '<span>' + (caps[1] || '—') + '</span></div>';
    }
    if (counts) {
      html += '<div class="si-block si-count"><div class="si-title">' + countTitle + '</div><div class="si-row">' +
        '<span>' + stone(0) + esc(name(0)) + ' <b>' + counts[0] + '</b></span><span><b>' + counts[1] + '</b> ' + esc(name(1)) + stone(1) + '</span></div></div>';
    } else if (capRow) {
      html += '<div class="si-block">' + capRow + '</div>';
    }
    var recent = '';
    for (var i = hist.length - 1; i >= Math.max(0, hist.length - 12); i--) {
      var mt = moveText(hist[i], i);
      recent += '<li><span class="si-n">' + (i + 1) + '</span>' + stone(moveSide(hist[i], i)) +
        '<span class="si-mv">' + (mt.fig ? '<span class="si-fig">' + mt.fig + '</span>' : '') + esc(mt.text) + '</span>' + (mt.note ? '<span class="si-note">' + esc(mt.note) + '</span>' : '') + '</li>';
    }
    html += '<div class="si-block si-moves"><div class="si-title">' + _t('side_moves') + '</div>' +
      (recent ? '<ol>' + recent + '</ol>' : '<div class="si-empty">' + _t('side_no_moves') + '</div>') + '</div>';
    var prevH = box.offsetHeight;
    box.innerHTML = html;
    box.style.display = '';
    // 信息栏高度变了（比如比分卡出现）会挤占棋盘上方空间，让棋盘重新量尺寸
    if (box.offsetHeight !== prevH) window.dispatchEvent(new Event('resize'));
  }

  function renderGame() {
    if (!state) return;
    var key = rendererKeyFor(game);
    if (!currentRenderer || currentRendererKey !== key) {
      resetResultWaitState();
      if (typeof unregisterAllActions === 'function') unregisterAllActions();
      currentRenderer = window.gameRenderers.get(key);
      currentRendererKey = key;
      el.boardArea.innerHTML = '';
      if (currentRenderer && currentRenderer.init) currentRenderer.init(el.boardArea);
    }
    window.gamePlayers = players;
    if (currentRenderer) currentRenderer.render(state, el.boardArea, playerIndex, state.winner);
    updateStageInfo();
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

  // 卧底结算：胜负阵营 + 词卡 + 玩家 | 身份 | 结果（表格样式沿用跑得快的 pdk-score）
  function ucResultTable(winner) {
    var roles = state.roles || [];
    var outRound = {};
    (state.log || []).forEach(function(e) { if (e.k === 'exile') outRound[e.p] = e.round; });
    function card(cls, label, word) {
      return '<div class="res-card ' + cls + '"><span>' + label + '</span><b>' + (word ? esc(word) : _t('uc_no_word')) + '</b></div>';
    }
    var h = '<div class="res-camp">' + _t(winner === -2 ? 'uc_win_civilian' : 'uc_win_undercover') + '</div>' +
      '<div class="res-cards">' + card('civ', _t('uc_card_civ'), state.civWord) + card('uc', _t('uc_card_uc'), state.ucWord) +
      (roles.indexOf('blank') >= 0 ? card('blank', _t('uc_card_blank'), '') : '') + '</div>';
    h += '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th class="pdk-name">' + _t('uc_tbl_player') + '</th><th>' + _t('uc_tbl_role') + '</th><th>' + _t('uc_tbl_result') + '</th></tr></thead><tbody>';
    roles.forEach(function(r, i) {
      var nm = i === playerIndex ? _t('you') : window.getPlayerName(i);
      var res = outRound[i] ? _t('uc_res_out_round').replace('%s', outRound[i]) : _t('uc_res_alive');
      h += '<tr' + (i === playerIndex ? ' class="me"' : '') + '><td class="pdk-name">' + esc(nm) + '</td><td><span class="res-tag ' + r + '">' + _t('uc_role_' + r) + '</span></td><td>' + res + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  // 跑得快结算：名次 | 玩家 | 每局得分 | 总分，按总分降序，你自己那行高亮
  function pdkScoreTable() {
    var cum = state.cumulativeScore;
    if (!Array.isArray(cum)) return '';
    var rounds = Array.isArray(state.roundHistory) ? state.roundHistory : [];
    var order = cum.map(function(_, i) { return i; }).sort(function(a, b) { return cum[b] - cum[a] || a - b; });
    function num(v) { v = v || 0; return '<td class="pdk-num ' + (v < 0 ? 'neg' : v > 0 ? 'pos' : '') + '">' + (v > 0 ? '+' + v : v) + '</td>'; }
    var h = '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th>' + _t('pdk_tbl_rank') + '</th><th class="pdk-name">' + _t('pdk_tbl_player') + '</th>';
    rounds.forEach(function(rh) { h += '<th class="pdk-num">' + esc(_t('pdk_result_round').replace('%s', rh.round)) + '</th>'; });
    h += '<th class="pdk-num">' + _t('pdk_tbl_total') + '</th></tr></thead><tbody>';
    order.forEach(function(i, rank) {
      var nm = i === playerIndex ? _t('you') : window.getPlayerName(i);
      h += '<tr' + (i === playerIndex ? ' class="me"' : '') + '><td>' + (rank === 0 ? '🏆' : rank + 1) + '</td><td class="pdk-name">' + esc(nm) + '</td>';
      rounds.forEach(function(rh) { h += num((rh.scores || [])[i]); });
      h += num(cum[i]).replace('class="pdk-num', 'class="pdk-num pdk-total') + '</tr>';
    });
    return h + '</tbody></table></div>';
  }

  // 快问快答结算：名次 | 玩家 | 总分 | 答对 | 平均用时（表格样式沿用跑得快的 pdk-score）
  function qrResultTable() {
    var total = state.totalQuestions || 10;
    var h = '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th>' + _t('qr_tbl_rank') + '</th><th class="pdk-name">' + _t('qr_tbl_player') + '</th><th class="pdk-num">' + _t('qr_tbl_score') + '</th><th class="pdk-num">' + _t('qr_tbl_correct') + '</th><th class="pdk-num">' + _t('qr_tbl_avg') + '</th></tr></thead><tbody>';
    state.ranking.forEach(function(r, idx) {
      var nm = r.player === playerIndex ? _t('you') : window.getPlayerName(r.player);
      var avg = r.avgTimeMs ? (r.avgTimeMs / 1000).toFixed(1) + 's' : '—';
      h += '<tr' + (r.player === playerIndex ? ' class="me"' : '') + '><td>' + (idx === 0 ? '🏆' : idx + 1) + '</td><td class="pdk-name">' + esc(nm) + '</td><td class="pdk-num pdk-total">' + r.score + '</td><td class="pdk-num">' + (r.correctCount || 0) + '/' + total + '</td><td class="pdk-num">' + avg + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  // 二十一点结算：排名 | 玩家 | 最终筹码 | 净胜筹码（沿用 pdk-score 样式）
  function bjResultTable() {
    var chips = Array.isArray(state.chips) ? state.chips : [];
    var order = chips.map(function(_, i) { return i; }).sort(function(a, b) { return (chips[b] || 0) - (chips[a] || 0) || a - b; });
    var h = '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th>' + _t('bj_tbl_rank') + '</th><th class="pdk-name">' + _t('bj_tbl_player') + '</th><th class="pdk-num">' + _t('bj_tbl_chips') + '</th><th class="pdk-num">' + _t('bj_tbl_net') + '</th></tr></thead><tbody>';
    order.forEach(function(i, rank) {
      var nm = i === playerIndex ? _t('you') : window.getPlayerName(i);
      var c = chips[i] || 0;
      var net = c - 1000;
      var netCls = net < 0 ? 'neg' : net > 0 ? 'pos' : '';
      var netStr = net > 0 ? '+$' + net : (net < 0 ? '-$' + Math.abs(net) : '±$0');
      h += '<tr' + (i === playerIndex ? ' class="me"' : '') + '><td>' + (rank === 0 ? '🏆' : rank + 1) + '</td><td class="pdk-name">' + esc(nm) + '</td><td class="pdk-num pdk-total">$' + c + '</td><td class="pdk-num ' + netCls + '">' + netStr + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  function ldResultTable() {
    var counts = (state && state.diceCounts) || [];
    var h = '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th class="pdk-name">' + _t('ld_res_player') + '</th><th class="pdk-num">' + _t('ld_res_dice') + '</th></tr></thead><tbody>';
    counts.forEach(function(c, i) {
      var nm = i === playerIndex ? _t('you') : window.getPlayerName(i);
      h += '<tr' + (i === playerIndex ? ' class="me"' : '') + '><td class="pdk-name">' + esc(nm) + (i === state.winner ? ' 🏆' : '') + '</td><td class="pdk-num' + (c > 0 ? ' pdk-total' : '') + '">' + c + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  function gdResultTable(winner) {
    var winTeam = winner === -2 ? 0 : 1;
    var myTeam = playerIndex % 2;
    var ranks = state.teamLevelRanks || ['2', '2'];
    var rr = state.roundResult || {};
    var order = Array.isArray(rr.finishOrder) ? rr.finishOrder : [];
    var finishKeys = ['gd_rank_1', 'gd_rank_2', 'gd_rank_3', 'gd_rank_4'];
    var h = '<div class="res-camp">' + esc(_t(winTeam === myTeam ? 'gd_win_our_team' : 'gd_win_opp_team')) + '</div>';
    h += '<div style="font-size:13px;margin:6px 0 8px;">' +
      esc(_t('gd_our_team')) + ': <b>' + esc(ranks[myTeam]) + '</b> · ' +
      esc(_t('gd_opp_team')) + ': <b>' + esc(ranks[1 - myTeam]) + '</b></div>';
    if (order.length === 4) {
      h += '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th>' + esc(_t('gd_tbl_finish')) + '</th><th class="pdk-name">' + esc(_t('gd_tbl_player')) + '</th><th>' + esc(_t('gd_tbl_team')) + '</th></tr></thead><tbody>';
      order.forEach(function(seat, pos) {
        var nm = seat === playerIndex ? _t('you') : window.getPlayerName(seat);
        var teamLbl = (seat % 2 === myTeam) ? _t('gd_our_team') : _t('gd_opp_team');
        h += '<tr' + (seat === playerIndex ? ' class="me"' : '') + '><td>' + esc(_t(finishKeys[pos])) + '</td><td class="pdk-name">' + esc(nm) + '</td><td>' + esc(teamLbl) + '</td></tr>';
      });
      h += '</tbody></table></div>';
    }
    return h;
  }

  function showResult(winner) {
    if (game === 'mahjong-sichuan' || game === 'mahjong-cantonese') return;
    if (game !== 'texas') exitFullscreen();
    const overlay = el.overlay;
    const resultEl = el.resultText;
    let txt, sub, isWin = false, subHtml = '';
    if (game === 'oldmaid' && state && typeof state.loser === 'number' && state.loser >= 0) {
      // oldmaid reports winner -1 plus the loser (the Joker holder); everyone else wins
      isWin = state.loser !== playerIndex;
      txt = isWin ? _t('you_win') : _t('you_lose'); sub = '';
    } else if (winner === -1) {
      txt = _t('draw'); sub = '';
    } else if (game === 'minesweeper' && winner === -2) {
      // solo run ended on a mine
      txt = _t('you_lose'); sub = _t('ms_solo_lost');
    } else if (game === 'sheeptile' && winner === -2) {
      // solo run filled the slot
      txt = _t('you_lose'); sub = _t('st_solo_lost');
    } else if (game === 'doudizhu' && state) {
      // Doudizhu uses team-based winner sentinels
      if (winner === -2) {
        // Landlord team wins
        isWin = (playerIndex === state.landlord);
        txt = isWin ? _t('you_win') : _t('you_lose');
        sub = isWin ? _t('landlord_win') : _t('farmer_win');
      } else if (winner === -3) {
        // Farmers win
        isWin = (playerIndex !== state.landlord);
        txt = isWin ? _t('you_win') : _t('you_lose');
        sub = isWin ? _t('farmer_win') : _t('landlord_win');
      } else {
        isWin = (winner === playerIndex);
        txt = isWin ? _t('you_win') : _t('you_lose'); sub = '';
      }
    } else if (game === 'texas' && state && state.chips) {
      // Continuous session: winner is the hand winner, or the champion when sessionOver
      isWin = winner === playerIndex;
      txt = isWin ? _t('you_win') : _t('you_lose');
      var standings = state.chips.map(function(c, i) {
        return (i === playerIndex ? _t('you') : window.getPlayerName(i)) + ' $' + c + (c > 0 ? '' : ' (' + _t('tx_out') + ')');
      }).join(' · ');
      sub = _t('tx_hand_no').replace('%s', state.handNumber || 1) + ' · ' + _t('tx_standings') + ': ' + standings;
      if (state.sessionOver) sub = _t('tx_session_over') + ' · ' + _t('tx_champion') + (winner === playerIndex ? _t('you') : window.getPlayerName(winner)) + ' · ' + standings;
    } else if (game === 'sanguo' && state && state.winners) {
      // -2 lord side, -3 rebels, -4 spy; winners lists the winning seats
      isWin = state.winners.indexOf(playerIndex) >= 0;
      txt = isWin ? _t('you_win') : _t('you_lose');
      sub = _t(winner === -2 ? 'sg_win_lord' : winner === -3 ? 'sg_win_rebel' : 'sg_win_spy');
    } else if (game === 'werewolf' && state && state.roles) {
      // -2 wolves win, -3 village wins
      var wolfSide = state.roles[playerIndex] === 'wolf';
      isWin = winner === -2 ? wolfSide : !wolfSide;
      txt = isWin ? _t('you_win') : _t('you_lose');
      sub = _t(winner === -2 ? 'ww_win_wolf' : 'ww_win_good');
    } else if (game === 'undercover' && state && state.roles) {
      // -2 civilians win, -3 undercover side (undercover + blank) wins
      var myRole = state.roles[playerIndex];
      var ucSide = myRole === 'undercover' || myRole === 'blank';
      isWin = winner === -2 ? !ucSide : ucSide;
      txt = isWin ? _t('you_win') : _t('you_lose');
      subHtml = ucResultTable(winner);
    } else if (game === 'paodekuai' && state) {
      isWin = (winner === playerIndex);
      txt = isWin ? _t('you_win') : _t('you_lose');
      subHtml = pdkScoreTable();
    } else if (game === 'guandan' && state) {
      isWin = Array.isArray(state.winners) ? state.winners.indexOf(playerIndex) >= 0 : (winner === -2 ? playerIndex % 2 === 0 : playerIndex % 2 === 1);
      txt = isWin ? _t('you_win') : _t('you_lose');
      subHtml = gdResultTable(winner);
    } else if (game === 'quizrace' && state && Array.isArray(state.ranking)) {
      isWin = (winner === playerIndex);
      txt = isWin ? _t('you_win') : _t('you_lose');
      subHtml = qrResultTable();
    } else if (game === 'blackjack' && state && Array.isArray(state.chips)) {
      isWin = (winner === playerIndex);
      txt = isWin ? _t('you_win') : _t('you_lose');
      subHtml = bjResultTable();
    } else if (game === 'liarsdice' && state) {
      isWin = (winner === playerIndex);
      txt = isWin ? _t('you_win') : _t('you_lose');
      subHtml = ldResultTable();
    } else {
      isWin = (winner === playerIndex);
      txt = isWin ? _t('you_win') : _t('you_lose'); sub = '';
      if (game === 'monopoly' && state && state.endReason === 'rounds') sub = _t('mono_rounds_end');
    }
    var inMatch = match && match.bestOf > 1 && SIDE_LAYOUT_GAMES.indexOf(game) !== -1;
    if (inMatch) {
      var me = playerIndex === 1 ? 1 : 0;
      var gameLine = _t('best_of_' + match.bestOf) + ' · ' + _t('match_score') + ' ' + match.wins[me] + ' : ' + match.wins[1 - me];
      if (match.over) {
        isWin = match.winner === playerIndex;
        txt = match.winner === -1 ? _t('match_draw') : isWin ? _t('match_you_win') : _t('match_you_lose');
      }
      sub = gameLine;
    }
    resultEl.textContent = txt;
    resultEl.classList.toggle('win-text', isWin);
    if (!resultHapticPlayed) {
      resultHapticPlayed = true;
      var isDraw = (inMatch && match.over && match.winner === -1) ||
        (winner === -1 && !(game === 'oldmaid' && state && typeof state.loser === 'number' && state.loser >= 0));
      if (!isDraw && window.GNHaptics) {
        GNHaptics.play(isWin ? 'win' : 'lose');
      }
    }
    if (subHtml) el.resultSub.innerHTML = subHtml; else el.resultSub.textContent = sub;
    overlay.style.display = 'flex';
    if (window.Motion) {
      var resCard = overlay.querySelector('.overlay-card');
      if (resCard && typeof resCard.animate === 'function') {
        resCard.animate(
          Motion.reduced()
            ? [{ opacity: 0 }, { opacity: 1 }]
            : [{ opacity: 0, transform: 'scale(0.95) translateY(8px)' }, { opacity: 1, transform: 'scale(1) translateY(0)' }],
          { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
        );
      }
      if (!Motion.reduced() && subHtml) {
        var rows = el.resultSub.querySelectorAll('tbody tr');
        for (var ri = 0; ri < Math.min(rows.length, 6); ri++) {
          if (typeof rows[ri].animate === 'function') {
            rows[ri].animate(
              [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
              { duration: 200, delay: ri * 45, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' }
            );
          }
        }
      }
      if (isWin && typeof Motion.confetti === 'function') {
        Motion.confetti(1200);
      }
    }
    var st = el.status;
    st.classList.remove('my-turn');
    // The overlay already says win / draw: keep the top line from repeating it
    st.textContent = (isWin || winner === -1) ? _t('game_over') : (game === 'minesweeper' && winner === -2) ? _t('ms_solo_lost') : (game === 'sheeptile' && winner === -2) ? _t('st_solo_lost') : _t('opponent_wins');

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
    }
    if (game === 'texas' && state && state.chips && accentBtn) {
      accentBtn.textContent = _t(state.sessionOver ? 'tx_new_session' : 'tx_next_hand');
      if (!state.sessionOver && (state.chips[playerIndex] || 0) <= 0) {
        accentBtn.style.display = 'none';
      } else {
        accentBtn.style.display = '';
      }
    } else if (accentBtn) {
      accentBtn.style.display = '';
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
      accentBtn.textContent = _t('continue_game');
      accentBtn.onclick = function() {
        el.overlay.style.display = 'none';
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
      el.overlay.style.display = 'none';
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
      el.overlay.style.display = 'none';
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
    el.overlay.style.display = 'none';
  };

  window.doReturnToRoom = function() {
    resetResultWaitState();
    exitFullscreen();
    el.overlay.style.display = 'none';
    send('return_to_room');
  };

  window.doLeaveRoom = function() {
    resetResultWaitState();
    if (typeof window._beforeLeaveRoom === 'function') window._beforeLeaveRoom();
    // 页面马上要 location.replace 跳走，showLobby() 不会执行，必须在这里主动解锁横屏
    exitFullscreen();
    setImmersiveLandscape(false);
    leavingOnPurpose = true;
    send('leave_room');
    // Keep roomId + resumeToken in localStorage so lobby shows the resume banner
    sessionStorage.setItem('_returnFromGame', '1');
    var shell = document.querySelector('.game-page-shell');
    if (shell) shell.classList.add('exit-anim');
    setTimeout(function() {
      window.location.replace('/');
    }, 350);
  };

  window.openAvatarDrawer = function() {
    if (el.avatarDrawer) el.avatarDrawer.style.display = 'flex';
  };

  window.closeAvatarDrawer = function() {
    if (el.avatarDrawer) el.avatarDrawer.style.display = 'none';
  };
  window.closeSeatSwapModal = closeSeatSwapModal;

  window._sendNextRound = function() {
    send('next_round');
  };

  window._setGameOption = function(key, value) {
    roomOptions[key] = value;
    send('set_option', { key, value });
    try {
      const saved = JSON.parse(localStorage.getItem('gn_opts_' + game) || '{}') || {};
      saved[key] = value;
      localStorage.setItem('gn_opts_' + game, JSON.stringify(saved));
    } catch (e) {}
    renderGameOptions(key === 'mahjongMode');
  };

  window._setPrivate = function(checked) {
    roomOptions.isPrivate = !!checked;
    send('set_private', { isPrivate: !!checked });
    renderGameOptions(false);
  };

  window._tdCollectDecks = function() {
    var arr = [];
    document.querySelectorAll('.td-deck:checked').forEach(function(cb) { arr.push(cb.value); });
    if (arr.length === 0) arr = ['icebreaker'];
    window._setGameOption('enabledDecks', arr);
  };

  window._tdSaveCustom = function() {
    var truths = document.getElementById('optTdTruths');
    var dares = document.getElementById('optTdDares');
    window._setGameOption('customTruths', truths ? truths.value : '');
    window._setGameOption('customDares', dares ? dares.value : '');
    if (document.querySelector('.td-deck[value="custom"]:checked')) window._tdCollectDecks();
  };

  // drawguess: 收集勾选的词库分类（数组直接作为 option value 保存）
  window._dgCollectCats = function() {
    var arr = [];
    document.querySelectorAll('.dg-cat:checked').forEach(function(cb) { arr.push(cb.value); });
    window._setGameOption('categories', arr);
  };

  // ---- Init ----
  if (!roomId || !game) clearExpiredRoomAndReturn();
  else connect();

  // Pre-populate shell from sessionStorage immediately (before WS connects)
  updateSharedShell();

  // Show lobby initially (will update when room_joined arrives)
  showLobby();
})();
