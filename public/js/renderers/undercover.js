// Who Is the Undercover (谁是卧底) renderer.
// Exposes window.renderUndercover(board, state, myIdx, makeMove).

(function () {
  var STYLE_ID = 'undercover-renderer-style';
  var wordVisible = true;
  var wordFlipPending = false;
  var prevRoles = null;
  var prevRound = null;
  var tickTimer = null;
  // Log length at the last render; null until the first render after init (no replay on join/reconnect)
  var logSeen = null;
  var pendingVote = null;
  var pendingVoteKey = null;

  var isReduced = window.reducedMotion;

  // A centre card for every vote result, so a tie (PK) or a round with nobody out is not mistaken for an exile
  function announceVotes(state) {
    var log = state.log || [];
    var from = logSeen;
    logSeen = log.length;
    if (from === null || !window.Motion || log.length <= from) return;
    for (var i = Math.max(from, 0); i < log.length; i++) {
      var e = log[i];
      if (e.k === 'exile') {
        Motion.announce(t('uc_ann_exile', pName(e.p)), { icon: '🗳️', tone: 'loss', sub: t('uc_ann_role', roleName(e.role)) });
      } else if (e.k === 'tie_pk') {
        Motion.announce(t('uc_ann_tie'), { icon: '⚖️', tone: 'warn', sub: window.listOf((e.list || []).map(pName)) });
      } else if (e.k === 'no_exile') {
        Motion.announce(t('uc_ann_no_exile'), { icon: '🤝', tone: 'info' });
      }
    }
  }

  var ROLE_COLORS = {
    civilian: '#5b9bd5',
    undercover: '#d9534f',
    blank: '#b983ff',
  };

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      '.uc-wrap{width:100%;max-width:860px;margin:0 auto;padding:10px;color:var(--text);font-family:inherit;display:flex;flex-direction:column;gap:10px;box-sizing:border-box;container-type:inline-size;overflow-x:hidden;}',
      '.uc-main{display:flex;flex-direction:column;gap:10px;width:100%;min-width:0;box-sizing:border-box;}',
      '.uc-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-radius:var(--ge-radius-lg,12px);background:var(--surface);border:1px solid var(--border);flex-wrap:wrap;}',
      '.uc-round-badge{font-size:13px;font-weight:700;padding:4px 10px;border-radius:999px;background:var(--accent-dim);color:#8a6a1f;}',
      '.uc-phase-title{font-size:15px;font-weight:700;color:var(--text);}',
      '.uc-timer{font-variant-numeric:tabular-nums;font-size:14px;font-weight:700;padding:4px 10px;border-radius:999px;background:var(--accent-dim);color:#8a6a1f;}',
      '.uc-word-banner{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;border-radius:var(--ge-radius-lg,12px);background:linear-gradient(135deg,#fbf3df,#fff);border:1px solid rgba(200,164,92,.55);box-sizing:border-box;}',
      '.uc-word-banner.is-blank{background:linear-gradient(135deg,#f1e8ff,#fff);border-color:rgba(150,100,220,.45);}',
      '.uc-word-text{font-size:18px;font-weight:800;letter-spacing:.3px;color:#5c4310;word-break:break-word;min-width:0;flex:1;}',
      '.uc-word-sub{font-size:12px;opacity:.78;margin-top:2px;font-weight:400;}',
      '.uc-eye-btn{min-height:44px;min-width:44px;padding:8px 12px;border-radius:10px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-size:13px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;flex-shrink:0;transition:background var(--dur-fast,150ms) var(--ease-out,ease-out);}',
      '@media (hover:hover){.uc-eye-btn:hover{background:var(--accent-dim);}}',
      '.uc-panel{padding:10px 12px;border-radius:var(--ge-radius-lg,12px);background:var(--surface);border:1px solid var(--border);display:flex;flex-direction:column;gap:8px;box-sizing:border-box;}',
      '.uc-action-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;}',
      '.uc-prompt{font-size:14px;color:var(--text);min-width:0;flex:1;}',
      '.uc-btn{min-height:44px;padding:10px 16px;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-size:14px;font-weight:600;cursor:pointer;transition:transform var(--dur-fast,150ms) var(--ease-out,ease-out),background var(--dur-fast,150ms) var(--ease-out,ease-out);box-sizing:border-box;}',
      '@media (hover:hover){.uc-btn:hover{background:var(--accent-dim);}}',
      '.uc-btn:active{transform:scale(.98);}',
      '.uc-btn.uc-primary{background:linear-gradient(135deg,#c99b3b,#a67822);border-color:#e0b85c;color:#fff;font-weight:700;}',
      '.uc-seats{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;width:100%;box-sizing:border-box;}',
      '.uc-seat{position:relative;padding:10px;border-radius:10px;background:var(--surface);border:1.5px solid var(--border);display:flex;flex-direction:column;gap:6px;min-height:76px;box-sizing:border-box;min-width:0;transition:border-color var(--dur-fast,150ms) var(--ease-out,ease-out),background var(--dur-fast,150ms) var(--ease-out,ease-out);}',
      '.uc-seat.is-me{border-color:var(--accent);}',
      '.uc-seat.is-votable{cursor:pointer;}',
      '.uc-seat.is-vote-selected{border-color:var(--accent);background:rgba(200,164,92,.14);box-shadow:0 0 0 2px rgba(200,164,92,.38);}',
      '.uc-seat.is-speaking{border-color:#5bc0de;box-shadow:0 0 0 2px rgba(91,192,222,.28);background:#eef9fd;}',
      '.uc-seat.is-dead{opacity:.48;filter:grayscale(.7);}',
      '.uc-seat-top{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0;}',
      '.uc-num{font-size:11px;font-weight:700;padding:2px 7px;border-radius:6px;background:var(--bg);color:var(--text-muted);flex-shrink:0;}',
      '.uc-name{font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0;}',
      '.uc-tags{display:flex;gap:4px;flex-wrap:wrap;align-items:center;}',
      '.uc-tag{font-size:11px;padding:2px 6px;border-radius:5px;background:var(--bg);color:var(--text-muted);font-weight:600;}',
      '.uc-tag.role-badge{color:#fff;}',
      '.uc-tag.spk-badge{background:#dff3fa;color:#1d6f8a;}',
      '.uc-tag.voted-badge{background:#e2f3e5;color:#2f7a45;}',
      '.uc-seat-speech{font-size:12px;color:var(--text);background:var(--bg);padding:5px 8px;border-radius:6px;word-break:break-word;line-height:1.35;}',
      '.uc-vote-btn{min-height:44px;width:100%;margin-top:auto;padding:8px 10px;border-radius:8px;border:1px solid var(--accent);background:var(--accent-dim);color:#7a5a14;font-size:13px;font-weight:700;cursor:pointer;transition:background var(--dur-fast,150ms) var(--ease-out,ease-out);}',
      '@media (hover:hover){.uc-vote-btn:hover{background:#f3e6c6;}}',
      '.uc-vote-btn.is-selected,.uc-btn.is-selected{background:var(--accent);border-color:var(--accent);color:#fff;}',
      '.uc-vote-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
      '.uc-btn:disabled{opacity:.45;cursor:not-allowed;}',
      '.uc-speeches-box{padding:10px 12px;border-radius:var(--ge-radius-lg,12px);background:var(--surface);border:1px solid var(--border);display:flex;flex-direction:column;gap:6px;max-height:190px;overflow-y:auto;box-sizing:border-box;}',
      '.uc-speeches-title{font-size:12px;font-weight:700;opacity:.75;text-transform:uppercase;letter-spacing:.4px;}',
      '.uc-last-vote{padding:7px 9px;border-radius:8px;background:var(--bg);border:1px solid var(--border);display:flex;flex-direction:column;gap:4px;font-size:12px;}',
      '.uc-lv-title{font-size:11px;font-weight:700;color:var(--text-muted);}',
      '.uc-lv-row{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;line-height:1.35;}',
      '.uc-lv-tgt{font-weight:700;color:var(--text);}',
      '.uc-lv-cnt{font-weight:800;color:var(--accent);font-variant-numeric:tabular-nums;}',
      '.uc-lv-who{color:var(--text-muted);word-break:break-word;}',
      '.uc-speech-item{font-size:13px;line-height:1.45;padding:5px 8px;border-radius:6px;background:var(--bg);word-break:break-word;}',
      '.uc-speech-item.is-current{border-left:3px solid #5bc0de;background:#eef9fd;}',
      '.uc-speech-item .uc-sp-who{font-weight:700;color:#8a6a1f;margin-right:6px;}',
      '.uc-chat-dock{display:none;gap:8px;align-items:center;padding:8px 10px;border-radius:var(--ge-radius-lg,12px);background:var(--surface);border:1px solid var(--accent);box-sizing:border-box;}',
      '.uc-chat-dock.is-active{display:flex;}',
      '.uc-chat-input{flex:1;min-width:0;min-height:44px;padding:8px 12px;border-radius:9px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-size:16px;box-sizing:border-box;}',
      '.uc-wrap.uc-compact{padding:6px;gap:6px;}',
      '.uc-wrap.uc-compact .uc-word-banner{padding:8px 10px;}',
      '.uc-wrap.uc-compact .uc-word-text{font-size:15px;}',
      '.uc-wrap.uc-compact .uc-speeches-box{max-height:110px;}',
      // Phone held sideways: word, prompt and log on the left, seats (and the chat box) on the right.
      // .uc-main steps aside so the persistent chat box joins the same grid.
      '.uc-wrap.sideways{display:grid;grid-template-columns:minmax(200px,250px) minmax(0,1fr);grid-template-rows:auto auto auto minmax(0,1fr) auto;gap:6px 10px;padding:0;min-height:236px;overflow-y:auto;}',
      '.uc-wrap.sideways .uc-main{display:contents;}',
      '.uc-wrap.sideways .uc-main>*{grid-column:1;min-width:0;}',
      '.uc-wrap.sideways .uc-head{grid-row:1;padding:4px 8px;}',
      '.uc-wrap.sideways .uc-word-banner{grid-row:2;padding:4px 8px;gap:6px;}',
      '.uc-wrap.sideways .uc-panel{grid-row:3;padding:6px 8px;}',
      '.uc-wrap.sideways .uc-action-row{gap:6px;}',
      '.uc-wrap.sideways .uc-prompt{font-size:13px;}',
      '.uc-wrap.sideways .uc-btn{padding:6px 12px;}',
      '.uc-wrap.sideways .uc-speeches-box{grid-row:4 / span 2;max-height:none;min-height:0;padding:6px 8px;gap:4px;}',
      '.uc-wrap.sideways .uc-main>.uc-seats{grid-column:2;grid-row:1 / span 4;grid-template-columns:repeat(auto-fill,minmax(108px,1fr));gap:6px;align-content:start;min-height:0;overflow-y:auto;padding:2px;}',
      '.uc-wrap.sideways .uc-seat{padding:7px;gap:4px;min-height:64px;}',
      '.uc-wrap.sideways .uc-chat-dock{grid-column:2;grid-row:5;padding:4px 6px;}',
      '@container (max-width: 480px){.uc-seats{grid-template-columns:repeat(2,minmax(0,1fr));}.uc-word-text{font-size:16px;}}',
      '@media (prefers-reduced-motion: reduce){.uc-btn,.uc-seat,.uc-eye-btn,.uc-vote-btn{transition:none;}}',
      ':root[data-theme="dark"] .uc-round-badge,:root[data-theme="dark"] .uc-timer,:root[data-theme="dark"] .uc-speech-item .uc-sp-who{color:#e0b85c;}',
      ':root[data-theme="dark"] .uc-word-sub{color:#5c4310;}',
      ':root[data-theme="dark"] .uc-vote-btn{color:#e0b85c;}',
      ':root[data-theme="dark"] .uc-vote-btn:hover{background:rgba(200,164,92,.25);}',
      ':root[data-theme="dark"] .uc-vote-btn.is-selected{color:#fff;}',
      ':root[data-theme="dark"] .uc-seat.is-speaking{background:rgba(91,192,222,.12);}',
      ':root[data-theme="dark"] .uc-speech-item.is-current{background:rgba(91,192,222,.12);}',
      ':root[data-theme="dark"] .uc-tag.spk-badge{background:rgba(91,192,222,.18);color:#8fd6ee;}',
      ':root[data-theme="dark"] .uc-tag.voted-badge{background:rgba(90,158,111,.2);color:#8fd3a5;}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function t(k) {
    var fn = window._t;
    var s = fn ? fn(k) : k;
    for (var i = 1; i < arguments.length; i++) {
      s = String(s).replace('%s', arguments[i]);
    }
    return s;
  }

  function pName(i) {
    if (typeof window.getPlayerName === 'function') return window.getPlayerName(i);
    if (typeof window.playerName === 'function') return window.playerName(i);
    return '#' + (i + 1);
  }

  function roleName(r) {
    return r ? t('uc_role_' + r) : '';
  }

  function gi(name) { return window.GameIcons ? window.GameIcons.svg(name) : ''; }
  var esc = window.escapeHtml;

  function phaseTitle(s) {
    if (s.phase === 'over') return t('uc_phase_over');
    if (s.phase === 'speech') {
      return s.speechKind === 'pk' ? t('uc_phase_speech_pk') : t('uc_phase_speech');
    }
    if (s.phase === 'vote') {
      return s.votePk ? t('uc_phase_vote_pk') : t('uc_phase_vote');
    }
    return '';
  }

  function formatLogEntry(e) {
    if (!e) return '';
    switch (e.k) {
      case 'round_start':
        return '── ' + t('uc_log_round', e.round) + ' ──';
      case 'speech':
        return (e.pk ? '[' + t('uc_pk_tag') + '] ' : '') + pName(e.p) + '：' + e.text;
      case 'spoke':
        return (e.pk ? '[' + t('uc_pk_tag') + '] ' : '') + t('uc_log_spoke', pName(e.p));
      case 'tie_pk':
        return t('uc_log_tie_pk', window.listOf((e.list || []).map(pName)));
      case 'exile':
        return t('uc_log_exile', pName(e.p), roleName(e.role));
      case 'no_exile':
        return t('uc_log_no_exile');
      case 'win_civilian':
        return t('uc_win_civilian');
      case 'win_undercover':
        return t('uc_win_undercover');
      default:
        return '';
    }
  }

  function renderLastVoteHtml(s) {
    var lv = s && s.lastVote;
    if (!lv || typeof lv !== 'object') return '';
    var votes = lv.votes || {};
    var tally = lv.tally || {};
    var byTarget = {};
    var voters = Object.keys(votes);
    for (var i = 0; i < voters.length; i++) {
      var v = Number(voters[i]);
      var rawTgt = votes[voters[i]];
      var tgt = (rawTgt === null || rawTgt === undefined || rawTgt === '') ? -1 : Number(rawTgt);
      var key = tgt < 0 || Number.isNaN(tgt) ? 'abstain' : String(tgt);
      if (!byTarget[key]) byTarget[key] = [];
      byTarget[key].push(v);
    }
    var keys = Object.keys(byTarget).sort(function (a, b) {
      if (a === 'abstain') return 1;
      if (b === 'abstain') return -1;
      var ca = tally[a] || byTarget[a].length;
      var cb = tally[b] || byTarget[b].length;
      return cb - ca || Number(a) - Number(b);
    });
    var title = t(lv.pk ? 'uc_last_vote_pk_title' : 'uc_last_vote_title', lv.round || 1);
    var rows = '';
    for (var k = 0; k < keys.length; k++) {
      var key2 = keys[k];
      var isAbs = key2 === 'abstain';
      var tgtLabel = isAbs ? t('uc_abstained') : pName(Number(key2));
      var cnt = isAbs ? '' : '<span class="uc-lv-cnt">×' + (tally[key2] || byTarget[key2].length) + '</span>';
      var voterNames = window.listOf(byTarget[key2].sort(function (a, b) { return a - b; }).map(pName));
      rows += '<div class="uc-lv-row"><span class="uc-lv-tgt">' + esc(tgtLabel) + '</span>' + cnt +
        '<span class="uc-lv-who">← ' + esc(voterNames) + '</span></div>';
    }
    if (!rows) {
      rows = '<div class="uc-lv-row"><span class="uc-lv-who">' + esc(t('uc_ann_no_exile')) + '</span></div>';
    }
    return '<div class="uc-last-vote"><div class="uc-lv-title">' + esc(title) + '</div>' + rows + '</div>';
  }

  // Also runs on resize, so turning the phone switches the layout without waiting for a broadcast
  function fitLayout(board) {
    var wrap = board.querySelector('#ucWrap');
    if (!wrap) return;
    var sideways = !!window.boardFit && window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    // .board-wrap centres the board, so sideways measure from the wrap: its top stays put
    var f = window.boardFit ? window.boardFit((sideways && board.closest('.board-wrap')) || board) : null;
    wrap.classList.toggle('uc-compact', !!(f && f.h < 440));
    wrap.classList.toggle('sideways', sideways);
    wrap.style.height = sideways ? Math.floor(f.h) + 'px' : '';
  }

  function renderUndercover(board, state, myIdx, makeMove) {
    injectStyle();
    if (!state || !state.numPlayers) return;

    // Build persistent shell once so chat input is never wiped by broadcasts
    if (!board._ucShell) {
      // #boardArea shrinks to its content, and container-type:inline-size makes
      // .uc-wrap's intrinsic width 0, so the host must be given a width.
      board.style.width = '100%';
      board.innerHTML =
        '<div class="uc-wrap" id="ucWrap">' +
          '<div class="uc-main" id="ucMain"></div>' +
          '<div class="uc-chat-dock" id="ucChatDock">' +
            '<input class="uc-chat-input" id="ucChatInput" maxlength="60" autocomplete="off" />' +
            '<button type="button" class="uc-btn uc-primary" id="ucChatSend"></button>' +
          '</div>' +
        '</div>';
      board._ucShell = true;
      if (window._ucResize) window.removeEventListener('resize', window._ucResize);
      window._ucResize = function () { fitLayout(board); };
      window.addEventListener('resize', window._ucResize);
      prevRoles = null;
      prevRound = null;
      wordFlipPending = false;
      var inp = board.querySelector('#ucChatInput');
      var sendBtn = board.querySelector('#ucChatSend');
      var submitChat = function () {
        var v = inp.value.trim();
        if (!v || !board._ucMakeMove) return;
        board._ucMakeMove({ type: 'chat', text: v });
        inp.value = '';
      };
      sendBtn.addEventListener('click', submitChat);
      inp.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' && !ev.isComposing) {
          ev.preventDefault();
          submitChat();
        }
      });
    }

    board._ucMakeMove = makeMove;
    var main = board.querySelector('#ucMain');
    var chatDock = board.querySelector('#ucChatDock');
    var chatInput = board.querySelector('#ucChatInput');
    var chatSend = board.querySelector('#ucChatSend');

    fitLayout(board);

    var n = state.numPlayers;
    if (prevRound !== null && (state.round || 1) < prevRound) {
      prevRoles = null;
      logSeen = null;
    }
    var isFirstRender = prevRoles === null;
    var myAlive = !!(state.alive && state.alive[myIdx]);
    var isBlank = !!(state.isBlank || (state.roles && state.roles[myIdx] === 'blank'));
    var myWord = state.myWord !== undefined && state.myWord !== null
      ? state.myWord
      : (state.words && state.words[myIdx]) || '';

    var curSpeaker = state.phase === 'speech' && state.speakers
      ? state.speakers[state.speakerPos]
      : -1;
    var isMySpeech = state.phase === 'speech' && curSpeaker === myIdx && myAlive;

    // Update persistent chat dock visibility without touching input.value
    if (chatDock && chatInput && chatSend) {
      chatInput.placeholder = t('uc_chat_placeholder');
      chatSend.textContent = t('uc_send_speech');
      if (isMySpeech && state.talkMode === 'chat') {
        chatDock.classList.add('is-active');
        if (window.AutoType) window.AutoType.want(chatInput, 'r' + (state.round || 1) + ':' + state.speakerPos);
      } else {
        chatDock.classList.remove('is-active');
        if (window.AutoType) window.AutoType.done(chatInput);
      }
    }

    // 1. Header
    var html = '<div class="uc-head">' +
      '<span class="uc-round-badge">' + esc(t('uc_round_n', state.round || 1)) + '</span>' +
      '<span class="uc-phase-title">' + esc(phaseTitle(state)) + '</span>' +
      '<span class="uc-timer" id="ucTimer"></span>' +
    '</div>';

    // 2. Word Banner + Eye button
    var bannerText = '';
    var bannerSub = '';
    if (!wordVisible) {
      bannerText = t('uc_word_hidden');
      bannerSub = t('uc_word_tap_hint');
    } else if (isBlank) {
      bannerText = t('uc_you_are_blank');
      bannerSub = t('uc_blank_sub');
    } else {
      bannerText = t('uc_your_word_fmt', myWord || '—');
      bannerSub = state.phase === 'over' || !myAlive ? '' : t('uc_word_sub');
    }
    html += '<div class="uc-word-banner' + (isBlank && wordVisible ? ' is-blank' : '') + '">' +
      '<div>' +
        '<div class="uc-word-text">' + esc(bannerText) + '</div>' +
        '<div class="uc-word-sub">' + esc(bannerSub) + '</div>' +
      '</div>' +
      '<button type="button" class="uc-eye-btn" id="ucEyeBtn" aria-label="Toggle word">' +
        '<span>' + (wordVisible ? gi('eye') + ' ' + esc(t('uc_hide_word')) : gi('eyeoff') + ' ' + esc(t('uc_show_word'))) + '</span>' +
      '</button>' +
    '</div>';

    // Prepare select-then-confirm voting state
    var canVoteNow = state.phase === 'vote' && myAlive && (!state.votes || state.votes[myIdx] === undefined);
    var candSet = new Set(state.voteCandidates || []);
    var voteKey = state.phase === 'vote' ? (state.round + ':' + (state.votePk ? 'pk' : 'v')) : '';
    if (!canVoteNow || voteKey !== pendingVoteKey) {
      pendingVote = null;
      pendingVoteKey = voteKey;
    } else if (pendingVote !== null && pendingVote !== -1) {
      if (!(state.alive && state.alive[pendingVote]) || pendingVote === myIdx || !candSet.has(pendingVote)) {
        pendingVote = null;
      }
    }

    // 3. Action bar (current turn / vote instructions / game over summary)
    html += '<div class="uc-panel"><div class="uc-action-row">';
    if (state.phase === 'over') {
      var winLabel = state.winner === -2 ? t('uc_win_civilian') : t('uc_win_undercover');
      var wordsReveal = (state.civWord || state.ucWord)
        ? t('uc_both_words_fmt', state.civWord || '—', state.ucWord || '—')
        : '';
      html += '<div class="uc-prompt"><b>' + esc(winLabel) + '</b>' + (wordsReveal ? '<div style="margin-top:4px;font-size:13px;color:var(--text-muted);">' + esc(wordsReveal) + '</div>' : '') + '</div>';
    } else if (!myAlive) {
      html += '<div class="uc-prompt">' + esc(t('uc_you_are_out')) + '</div>';
    } else if (state.phase === 'speech') {
      if (isMySpeech) {
        if (state.talkMode === 'chat') {
          html += '<div class="uc-prompt">' + esc(t('uc_your_turn_chat')) + '</div>' +
            '<button type="button" class="uc-btn" data-act="done">' + esc(t('uc_skip_speech')) + '</button>';
        } else {
          html += '<div class="uc-prompt">' + esc(t('uc_your_turn_face')) + '</div>' +
            '<button type="button" class="uc-btn uc-primary" data-act="done">' + esc(t('uc_done_speaking')) + '</button>';
        }
      } else {
        html += '<div class="uc-prompt">' + esc(t('uc_speaking_now', pName(curSpeaker))) + '</div>';
      }
    } else if (state.phase === 'vote') {
      var myVote = state.votes && state.votes[myIdx];
      if (myVote === undefined) {
        var votePrompt = pendingVote === null
          ? t('uc_vote_prompt')
          : (pendingVote === -1 ? t('uc_vote_selected_abstain') : t('uc_vote_selected_for', pName(pendingVote)));
        html += '<div class="uc-prompt">' + esc(votePrompt) + '</div>' +
          '<div class="uc-vote-actions">' +
            '<button type="button" class="uc-btn' + (pendingVote === -1 ? ' is-selected' : '') + '" data-vote-pick="-1">' +
              esc(pendingVote === -1 ? t('uc_abstain_selected') : t('uc_abstain')) +
            '</button>' +
            '<button type="button" class="uc-btn uc-primary" id="ucConfirmVoteBtn"' + (pendingVote === null ? ' disabled' : '') + '>' +
              esc(t('uc_confirm_vote')) +
            '</button>' +
          '</div>';
      } else {
        var votedLabel = myVote === -1
          ? t('uc_voted_abstain')
          : t('uc_voted_for', pName(myVote));
        html += '<div class="uc-prompt">' + esc(votedLabel) + '</div>';
      }
    }
    html += '</div></div>';

    // Find latest speech per seat for current round
    var latestSpeechBySeat = {};
    var speeches = state.speeches || [];
    for (var sIdx = 0; sIdx < speeches.length; sIdx++) {
      var sp = speeches[sIdx];
      if (sp && sp.round === state.round) {
        latestSpeechBySeat[sp.seat] = sp.text ? sp.text : t('uc_spoke_aloud');
      }
    }

    // 4. Player cards grid with vote buttons
    var votedSet = new Set(state.votedSeats || Object.keys(state.votes || {}).map(Number));

    html += '<div class="uc-seats">';
    for (var i = 0; i < n; i++) {
      var alive = !!(state.alive && state.alive[i]);
      var role = state.roles && state.roles[i];
      var isSpeaking = state.phase === 'speech' && curSpeaker === i;
      var votable = canVoteNow && alive && i !== myIdx && candSet.has(i);
      var voteSelected = votable && pendingVote === i;
      var cls = ['uc-seat'];
      if (i === myIdx) cls.push('is-me');
      if (!alive) cls.push('is-dead');
      if (isSpeaking) cls.push('is-speaking');
      if (votable) cls.push('is-votable');
      if (voteSelected) cls.push('is-vote-selected');

      var tags = '';
      if (i === myIdx) tags += '<span class="uc-tag">' + esc(t('uc_me')) + '</span>';
      if (isSpeaking) tags += '<span class="uc-tag spk-badge">' + esc(t('uc_speaking_tag')) + '</span>';
      if (state.phase === 'vote' && alive && votedSet.has(i)) {
        tags += '<span class="uc-tag voted-badge">' + esc(t('uc_voted_tag')) + '</span>';
      }
      if (!alive) {
        tags += '<span class="uc-tag">' + esc(t('uc_out_tag')) + '</span>';
      }
      if (role) {
        var rc = ROLE_COLORS[role] || '#666';
        tags += '<span class="uc-tag role-badge" style="background:' + rc + '">' + esc(roleName(role)) + '</span>';
      }
      if (state.phase === 'over' && state.words && state.words[i]) {
        tags += '<span class="uc-tag">' + esc(state.words[i]) + '</span>';
      }

      var seatSpeech = latestSpeechBySeat[i];
      var voteBtnHtml = '';
      if (votable) {
        voteBtnHtml = '<button type="button" class="uc-vote-btn' + (voteSelected ? ' is-selected' : '') + '" data-vote-pick="' + i + '">' +
          esc(voteSelected ? t('uc_vote_selected_tag') : t('uc_vote_seat', pName(i))) +
        '</button>';
      }

      html += '<div class="' + cls.join(' ') + '" data-seat="' + i + '"' + (votable ? ' data-vote-seat="' + i + '"' : '') + '>' +
        '<div class="uc-seat-top">' +
          '<span class="uc-num">' + (i + 1) + '</span>' +
          '<span class="uc-name">' + esc(pName(i)) + '</span>' +
        '</div>' +
        '<div class="uc-tags">' + tags + '</div>' +
        (seatSpeech ? '<div class="uc-seat-speech">' + esc(seatSpeech) + '</div>' : '') +
        voteBtnHtml +
      '</div>';
    }
    html += '</div>';

    // 5. Speech & event log list
    html += '<div class="uc-speeches-box">' +
      '<div class="uc-speeches-title">' + esc(t('uc_speeches_title')) + '</div>' +
      renderLastVoteHtml(state);
    if (state.phase === 'speech' && curSpeaker >= 0) {
      html += '<div class="uc-speech-item is-current">' +
        '<span class="uc-sp-who">' + esc(pName(curSpeaker)) + '</span>' +
        '<span>' + esc(t('uc_speaking_ellipsis')) + '</span>' +
      '</div>';
    }
    var logs = (state.log || []).slice(-30);
    if (!logs.length) {
      html += '<div class="uc-speech-item">' + esc(t('uc_no_speeches_yet')) + '</div>';
    } else {
      for (var lIdx = logs.length - 1; lIdx >= 0; lIdx--) {
        var line = formatLogEntry(logs[lIdx]);
        if (line) {
          html += '<div class="uc-speech-item">' + esc(line) + '</div>';
        }
      }
    }
    html += '</div>';

    var oldSeats = main.querySelector('.uc-seats');
    var seatsTop = oldSeats ? oldSeats.scrollTop : 0; // sideways, the seats scroll on their own
    main.innerHTML = html;
    if (seatsTop) main.querySelector('.uc-seats').scrollTop = seatsTop;
    announceVotes(state);

    if (wordFlipPending) {
      wordFlipPending = false;
      if (!isReduced()) {
        var bannerEl = main.querySelector('.uc-word-banner');
        if (bannerEl && typeof bannerEl.animate === 'function') {
          bannerEl.animate([
            { transform: 'perspective(700px) rotateY(90deg)', opacity: 0.4 },
            { transform: 'perspective(700px) rotateY(0deg)', opacity: 1 }
          ], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
        }
      }
    }

    var curRoles = Array.isArray(state.roles) ? state.roles : [];
    if (!isFirstRender && !isReduced()) {
      for (var ri = 0; ri < n; ri++) {
        if (!prevRoles[ri] && curRoles[ri]) {
          var seatCard = main.querySelector('.uc-seat[data-seat="' + ri + '"]');
          if (seatCard && typeof seatCard.animate === 'function') {
            seatCard.animate([
              { transform: 'perspective(700px) rotateY(90deg)', opacity: 0.4 },
              { transform: 'perspective(700px) rotateY(0deg)', opacity: 1 }
            ], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
          }
        }
      }
    }
    prevRoles = curRoles.slice();
    prevRound = state.round || 1;

    // Bind eye button
    var eyeBtn = main.querySelector('#ucEyeBtn');
    if (eyeBtn) {
      eyeBtn.addEventListener('click', function () {
        wordVisible = !wordVisible;
        wordFlipPending = true;
        renderUndercover(board, state, myIdx, makeMove);
      });
    }

    // Bind done button
    main.querySelectorAll('[data-act="done"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        makeMove({ type: 'done' });
      });
    });

    // Bind vote selection (tap to select/change; confirm button sends)
    main.querySelectorAll('[data-vote-pick]').forEach(function (btn) {
      btn.addEventListener('click', function (ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        pendingVote = Number(btn.getAttribute('data-vote-pick'));
        renderUndercover(board, state, myIdx, makeMove);
      });
    });
    main.querySelectorAll('[data-vote-seat]').forEach(function (card) {
      card.addEventListener('click', function () {
        pendingVote = Number(card.getAttribute('data-vote-seat'));
        renderUndercover(board, state, myIdx, makeMove);
      });
    });
    var confirmVoteBtn = main.querySelector('#ucConfirmVoteBtn');
    if (confirmVoteBtn) {
      confirmVoteBtn.addEventListener('click', function () {
        if (pendingVote === null) return;
        var target = pendingVote;
        pendingVote = null;
        makeMove({ type: 'vote', target: target });
      });
    }

    // Countdown timer
    if (tickTimer) clearInterval(tickTimer);
    var timerEl = main.querySelector('#ucTimer');
    var updateClock = function () {
      if (!timerEl) return;
      var hasClock = !!(state.msLeft > 0 || state.phaseEndsAt);
      if (!hasClock || state.phase === 'over' || (state.winner !== null && state.winner !== undefined)) {
        timerEl.style.display = 'none';
        return;
      }
      var remMs = window.ServerClock
        ? window.ServerClock.msLeft(state)
        : Math.max(0, (state.phaseEndsAt || 0) - Date.now());
      var left = Math.max(0, Math.ceil(remMs / 1000));
      timerEl.style.display = '';
      timerEl.textContent = left + 's';
    };
    updateClock();
    tickTimer = setInterval(updateClock, 500);
  }

  window.renderUndercover = renderUndercover;
  window.gameRenderers = window.gameRenderers || new Map();
  // 卧底结算：胜负阵营 + 词卡 + 玩家 | 身份 | 结果（表格样式沿用跑得快的 pdk-score）
  function resultTable(state, r) {
    var roles = state.roles || [];
    var outRound = {};
    (state.log || []).forEach(function(e) { if (e.k === 'exile') outRound[e.p] = e.round; });
    function card(cls, label, word) {
      return '<div class="res-card ' + cls + '"><span>' + label + '</span><b>' + (word ? r.esc(word) : r.t('uc_no_word')) + '</b></div>';
    }
    var h = '<div class="res-camp">' + r.t(r.winner === -2 ? 'uc_win_civilian' : 'uc_win_undercover') + '</div>' +
      '<div class="res-cards">' + card('civ', r.t('uc_card_civ'), state.civWord) + card('uc', r.t('uc_card_uc'), state.ucWord) +
      (roles.indexOf('blank') >= 0 ? card('blank', r.t('uc_card_blank'), '') : '') + '</div>';
    h += '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th class="pdk-name">' + r.t('uc_tbl_player') + '</th><th>' + r.t('uc_tbl_role') + '</th><th>' + r.t('uc_tbl_result') + '</th></tr></thead><tbody>';
    roles.forEach(function(role, i) {
      var res = outRound[i] ? r.t('uc_res_out_round').replace('%s', outRound[i]) : r.t('uc_res_alive');
      h += '<tr' + (i === r.me ? ' class="me"' : '') + '>' + r.nameCell(i, (role === 'civilian') === (r.winner === -2)) + '<td><span class="res-tag ' + role + '">' + r.t('uc_role_' + role) + '</span></td><td>' + res + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  // -2 civilians win, -3 undercover side (undercover + blank) wins
  function result(state, r) {
    if (!state.roles) return;
    var role = state.roles[r.me];
    var ucSide = role === 'undercover' || role === 'blank';
    return { outcome: (r.winner === -2) === !ucSide ? 'win' : 'lose', html: resultTable(state, r) };
  }

  window.gameRenderers.set('undercover', {
    result: result,
    init: function (container) {
      if (container) container._ucShell = false;
      wordVisible = true;
      wordFlipPending = false;
      prevRoles = null;
      prevRound = null;
      logSeen = null;
      pendingVote = null;
      pendingVoteKey = null;
    },
    render: function (state, container, playerIndex) {
      renderUndercover(container, state, playerIndex, function (data) {
        if (typeof window.makeGameMove === 'function') window.makeGameMove(data);
      });
    },
  });
})();
