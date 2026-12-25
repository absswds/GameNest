// The Mole renderer — mission track, seats, one action panel, and an identity card that stays face down
(function() {
  window.gameRenderers = window.gameRenderers || new Map();
  var root = null, view = null, me = -1;
  var open = false;       // identity card face up
  var picks = [];         // seats the leader has tapped
  var target = -1;        // seat the mole wants to name
  var seen = null;        // { teams, missions } already announced; null until the first render after joining
  var lastKey = '';       // phase the local choices belong to
  var timer = null;

  var CSS = '' +
    '.ml-root { --ml-crew: #2f7fb8; --ml-mole: #c8402f; display: flex; flex-direction: column; gap: 10px; width: 100%; margin: 0 auto; color: var(--text); box-sizing: border-box; }' +
    '.ml-left { display: flex; flex-direction: column; gap: 10px; min-width: 0; }' +
    '.ml-track { display: flex; justify-content: center; align-items: flex-start; gap: 0; }' +
    '.ml-stop { position: relative; flex: 1 1 0; max-width: 104px; display: flex; flex-direction: column; align-items: center; gap: 3px; font-size: 12px; color: var(--text-muted); text-align: center; white-space: nowrap; }' +
    '.ml-stop + .ml-stop::before { content: ""; position: absolute; top: 20px; right: 50%; width: 100%; height: 3px; background: var(--border); z-index: 0; }' +
    '.ml-stop b { position: relative; z-index: 1; box-sizing: border-box; width: 42px; height: 42px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 18px; background: var(--surface); border: 2px solid var(--border); color: var(--text); }' +
    '.ml-stop.is-now b { border-color: var(--accent); box-shadow: 0 0 0 4px var(--accent-dim); }' +
    '.ml-stop.is-ok b { background: var(--ml-crew); border-color: var(--ml-crew); color: #fff; }' +
    '.ml-stop.is-bad b { background: var(--ml-mole); border-color: var(--ml-mole); color: #fff; }' +
    '.ml-line { display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 13px; color: var(--text-muted); }' +
    '.ml-line i { width: 9px; height: 9px; border-radius: 50%; border: 1.5px solid var(--ml-mole); box-sizing: border-box; }' +
    '.ml-line i.on { background: var(--ml-mole); }' +
    '.ml-panel { padding: 12px; border-radius: 14px; background: var(--surface); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 10px; }' +
    '.ml-ask { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; font-size: 16px; font-weight: 700; line-height: 1.4; }' +
    '.ml-ask small { display: block; font-size: 13px; font-weight: 400; color: var(--text-muted); }' +
    '.ml-clock { flex: none; font-variant-numeric: tabular-nums; font-size: 15px; color: var(--text-muted); }' +
    '.ml-clock.is-low { color: var(--ml-mole); }' +
    '.ml-btns { display: flex; gap: 10px; }' +
    '.ml-btns button { flex: 1 1 0; min-height: 48px; padding: 8px 10px; border-radius: 12px; border: 0; font: inherit; font-weight: 700; color: #fff; background: var(--ml-crew); cursor: pointer; }' +
    '.ml-btns button.bad { background: var(--ml-mole); }' +
    '.ml-btns button:disabled { background: var(--border); color: var(--text-muted); cursor: default; }' +
    '.ml-btns button:active:not(:disabled) { transform: scale(.98); }' +
    '.ml-seats { display: grid; grid-template-columns: repeat(auto-fill, minmax(98px, 1fr)); gap: 8px; min-width: 0; align-content: start; }' +
    '.ml-seat { position: relative; min-width: 0; padding: 9px 6px 7px; border-radius: 12px; background: var(--surface); border: 2px solid var(--border); display: flex; flex-direction: column; align-items: center; gap: 4px; font: inherit; color: inherit; box-sizing: border-box; }' +
    'button.ml-seat { cursor: pointer; }' +
    '.ml-seat.in-team { border-color: var(--accent); background: var(--accent-dim); }' +
    '.ml-seat.is-target { border-color: var(--ml-mole); }' +
    '.ml-ava { width: 42px; height: 42px; border-radius: 50%; overflow: hidden; display: flex; align-items: center; justify-content: center; font-size: 26px; }' +
    '.ml-name { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 600; }' +
    '.ml-tags { display: flex; flex-wrap: wrap; justify-content: center; gap: 3px; min-height: 18px; }' +
    '.ml-tag { padding: 1px 6px; border-radius: 999px; font-size: 11px; line-height: 16px; background: var(--bg); color: var(--text-muted); white-space: nowrap; }' +
    '.ml-tag.crew { background: var(--ml-crew); color: #fff; } .ml-tag.mole { background: var(--ml-mole); color: #fff; } .ml-tag.maybe { background: #7c5cbf; color: #fff; }' +
    '.ml-lead { position: absolute; top: 4px; left: 6px; font-size: 16px; line-height: 1; }' +
    '.ml-tick { position: absolute; top: 4px; right: 6px; font-size: 13px; line-height: 1; color: var(--ml-crew); font-weight: 700; }' +
    '.ml-card { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 14px; border: 1px dashed var(--border); background: var(--surface); }' +
    '.ml-card.is-crew { border: 1.5px solid var(--ml-crew); } .ml-card.is-mole { border: 1.5px solid var(--ml-mole); }' +
    '.ml-card > div { flex: 1; min-width: 0; font-size: 13px; line-height: 1.5; color: var(--text-muted); }' +
    '.ml-card strong { display: block; font-size: 17px; color: var(--text); }' +
    '.ml-card.is-crew strong { color: var(--ml-crew); } .ml-card.is-mole strong { color: var(--ml-mole); }' +
    '.ml-card .btn { flex: none; }' +
    '.ml-log { border-radius: 14px; background: var(--surface); border: 1px solid var(--border); padding: 0 12px; font-size: 13px; }' +
    '.ml-log summary { padding: 10px 0; cursor: pointer; font-weight: 600; }' +
    '.ml-row { padding: 7px 0; border-top: 1px solid var(--border); line-height: 1.55; }' +
    '.ml-row em { font-style: normal; font-weight: 700; } .ml-row em.ok { color: var(--ml-crew); } .ml-row em.bad { color: var(--ml-mole); }' +
    '.ml-row span { color: var(--text-muted); }' +
    // The seats below show everybody already, with more to say
    'body:has(.ml-root) #playerBar { display: none; }' +
    '.board-wrap:has(.ml-root) { align-items: flex-start; }' +
    '[data-theme="dark"] .ml-root { --ml-crew: #4c9ad3; --ml-mole: #dd5a48; }' +
    '.ml-root.sideways { display: grid; grid-template-columns: minmax(250px, 5fr) minmax(0, 6fr); align-items: start; }' +
    '.ml-root.sideways .ml-left { gap: 6px; }' +
    '.ml-root.sideways .ml-seats { grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 5px; }' +
    '.ml-root.sideways .ml-seat { padding: 5px 3px; }' +
    '.ml-root.sideways .ml-ava { width: 32px; height: 32px; }' +
    '.ml-root.sideways .ml-stop b { width: 32px; height: 32px; font-size: 15px; }' +
    '.ml-root.sideways .ml-stop + .ml-stop::before { top: 15px; }' +
    '.ml-root.sideways .ml-panel { padding: 8px 10px; gap: 6px; }' +
    '.ml-root.sideways .ml-ask { font-size: 14px; }' +
    '.ml-root.sideways .ml-btns button { min-height: 42px; }';

  function t(k) { return window._t(k); }
  function tf(k) { return window._tf.apply(null, arguments); }
  var esc = window.escapeHtml;
  function name(i) { return i === me ? t('you') : window.getPlayerName(i); }
  function names(list) { return list.map(function(i) { return esc(name(i)); }).join(t('ml_and')); }
  function isMole(r) { return r === 'mole' || r === 'decoy' || r === 'sleeper'; }
  function send(m) { window.makeGameMove(m); }
  function sfx(n) { if (window.GNSfx) window.GNSfx.play(n); }

  // ---- Pieces of the page ----

  function track() {
    return '<div class="ml-track">' + view.teamSizes.map(function(size, r) {
      var m = view.missions[r];
      var cls = m ? (m.ok ? ' is-ok' : ' is-bad') : r === view.round && view.winner == null ? ' is-now' : '';
      var note = m ? (m.ok ? t('ml_ok') : tf('ml_fail_n', m.fails)) : view.need[r] > 1 ? t('ml_need_two') : tf('ml_people', size);
      return '<div class="ml-stop' + cls + '"><b>' + (m ? (m.ok ? '✓' : '✗') : size) + '</b>' + note + '</div>';
    }).join('') + '</div>';
  }

  function refusals() {
    if (view.phase !== 'team' && view.phase !== 'vote') return '';
    var dots = '';
    for (var i = 0; i < 5; i++) dots += '<i class="' + (i < view.refused ? 'on' : '') + '"></i>';
    return '<div class="ml-line" title="' + t('ml_refused_hint') + '">' + t('ml_refused') + dots + '</div>';
  }

  function buttons(list) {
    return '<div class="ml-btns">' + list.map(function(b) {
      return '<button type="button" data-act="' + b[0] + '" class="' + (b[2] || '') + '"' + (b[3] ? ' disabled' : '') + '>' + b[1] + '</button>';
    }).join('') + '</div>';
  }

  function panel() {
    var ask = '', sub = '', act = '', size = view.teamSizes[view.round];
    var lead = name(view.leader), mine = me >= 0;
    if (view.phase === 'role') {
      var isReady = view.ready.indexOf(me) >= 0;
      ask = t(isReady || !mine ? 'ml_wait_ready' : 'ml_ask_role');
      sub = tf('ml_done_n', view.ready.length, view.numPlayers);
      if (mine && !isReady) act = buttons([['ready', t('ml_got_it')]]);
    } else if (view.phase === 'team') {
      if (view.leader === me) {
        ask = tf('ml_ask_team', size); sub = t('ml_ask_team_sub');
        act = buttons([['send', tf('ml_send', picks.length, size), '', picks.length !== size]]);
      } else { ask = tf('ml_wait_team', esc(lead), size); sub = t('ml_wait_team_sub'); }
    } else if (view.phase === 'vote') {
      ask = tf('ml_ask_vote', names(view.team));
      var voted = mine && view.votes[me] !== undefined;
      sub = voted ? tf('ml_done_n', view.voted.length, view.numPlayers) : t(view.refused >= 4 ? 'ml_ask_vote_last' : 'ml_ask_vote_sub');
      if (mine && !voted) act = buttons([['yes', t('ml_yes')], ['no', t('ml_no'), 'bad']]);
      else if (voted) sub = t(view.votes[me] ? 'ml_voted_yes' : 'ml_voted_no') + ' · ' + sub;
    } else if (view.phase === 'mission') {
      var on = view.team.indexOf(me) >= 0, done = view.cards[me] !== undefined;
      ask = on && !done ? t('ml_ask_mission') : tf('ml_wait_mission', names(view.team));
      sub = on && !done ? t(view.need[view.round] > 1 ? 'ml_ask_mission_two' : 'ml_ask_mission_sub') : tf('ml_done_n', view.played.length, view.team.length);
      if (on && !done) act = buttons([['good', t('ml_card_ok')], ['spoil', t('ml_card_fail'), 'bad']]);
    } else if (view.phase === 'guess') {
      var my = view.guesser === me;
      ask = my ? t('ml_ask_guess') : tf('ml_wait_guess', esc(name(view.guesser)));
      sub = t(my ? 'ml_ask_guess_sub' : isMole(view.roles[me]) ? 'ml_wait_guess_mole' : 'ml_wait_guess_crew');
      if (my) act = buttons([['guess', target >= 0 ? tf('ml_guess_btn', esc(name(target))) : t('ml_guess_none'), 'bad', target < 0]]);
    } else if (view.winner != null) {
      ask = t(view.winner === -2 ? 'ml_win_crew' : 'ml_win_mole'); sub = t('ml_end_' + view.endReason + (view.winner === -2 ? '_crew' : ''));
    }
    return '<div class="ml-panel"><div class="ml-ask"><div>' + ask + '<small>' + sub + '</small></div><span class="ml-clock"></span></div>' + act + '</div>';
  }

  function identity() {
    var role = me >= 0 ? view.roles[me] : null;
    if (!role) return '';
    var up = open || view.phase === 'role' || view.winner != null;
    if (!up) return '<div class="ml-card"><div>' + t('ml_card_down') + '</div><button type="button" class="btn btn-outline btn-sm" data-act="flip">' + t('ml_peek') + '</button></div>';
    var known = view.known.map(function(k) { return k.seat; });
    var hint = known.length ? '<br>' + tf('ml_know_' + (isMole(role) ? 'mates' : role === 'guard' ? 'maybe' : 'moles'), names(known)) : '';
    return '<div class="ml-card ' + (isMole(role) ? 'is-mole' : 'is-crew') + '"><div><strong>' + t('ml_role_' + role) + '</strong>' + t('ml_desc_' + role) + hint + '</div>' +
      (view.phase === 'role' || view.winner != null ? '' : '<button type="button" class="btn btn-outline btn-sm" data-act="flip">' + t('ml_hide') + '</button>') + '</div>';
  }

  function seats() {
    var last = view.teamLog[view.teamLog.length - 1];
    var picking = view.phase === 'team' && view.leader === me;
    var guessing = view.phase === 'guess' && view.guesser === me;
    var team = picking ? picks : view.team;
    var showKnown = open || view.phase === 'role';
    var h = '';
    for (var i = 0; i < view.numPlayers; i++) {
      var p = (window.gamePlayers || [])[i] || {};
      var known = view.known.filter(function(k) { return k.seat === i; })[0];
      var role = view.roles[i], tags = '', tick = '';
      if (view.winner != null || (view.phase === 'guess' && role && i !== me)) tags += '<span class="ml-tag ' + (isMole(role) ? 'mole' : 'crew') + '">' + t('ml_role_' + role) + '</span>';
      else if (known && showKnown) tags += '<span class="ml-tag ' + known.as + '">' + t(known.as === 'mole' ? 'ml_role_mole' : 'ml_maybe') + '</span>';
      // How everybody voted last time stays up until the next vote
      if (last && view.phase !== 'vote' && view.phase !== 'role' && view.winner == null && view.phase !== 'guess') tags += '<span class="ml-tag">' + (last.votes[i] ? '👍' : '👎') + '</span>';
      if (view.phase === 'role' && view.ready.indexOf(i) >= 0) tick = '✓';
      if (view.phase === 'vote' && view.voted.indexOf(i) >= 0) tick = '✓';
      if (view.phase === 'mission' && view.played.indexOf(i) >= 0) tick = '✓';
      var tap = picking || (guessing && !isMole(role));
      var tag = tap ? 'button' : 'div';
      h += '<' + tag + (tap ? ' type="button" data-seat="' + i + '" aria-pressed="' + (team.indexOf(i) >= 0 || target === i) + '"' : '') + ' data-emote-seat="' + i + '" class="ml-seat' + (team.indexOf(i) >= 0 ? ' in-team' : '') + (guessing && target === i ? ' is-target' : '') + '">' +
        (view.leader === i && view.winner == null && view.phase !== 'role' && view.phase !== 'guess' ? '<span class="ml-lead" title="' + t('ml_leader') + '">🚩</span>' : '') + (tick ? '<span class="ml-tick">' + tick + '</span>' : '') +
        '<span class="ml-ava">' + window.AvatarUI.html(p.avatar || (p.isBot ? '🤖' : '😊'), 'fill', p) + '</span>' +
        '<span class="ml-name">' + esc(name(i)) + '</span><span class="ml-tags">' + tags + '</span></' + tag + '>';
    }
    return '<div class="ml-seats">' + h + '</div>';
  }

  function record() {
    if (!view.teamLog.length) return '';
    var rows = view.teamLog.slice().reverse().map(function(e) {
      var yes = [], no = [], m = e.passed ? view.missions[e.round] : null;
      e.votes.forEach(function(v, i) { (v ? yes : no).push(i); });
      var res = !e.passed ? '<em class="bad">' + t('ml_log_refused') + '</em>' : !m ? '<em>' + t('ml_log_going') + '</em>' : m.ok ? '<em class="ok">' + t('ml_log_ok') + (m.fails ? ' (' + tf('ml_fail_n', m.fails) + ')' : '') + '</em>' : '<em class="bad">' + tf('ml_log_bad', m.fails) + '</em>';
      return '<div class="ml-row">' + tf('ml_log_team', e.round + 1, esc(name(e.leader)), names(e.team)) + ' ' + res + '<br><span>👍 ' + (names(yes) || '—') + ' 👎 ' + (names(no) || '—') + '</span></div>';
    }).join('');
    return '<details class="ml-log"' + (root._logOpen ? ' open' : '') + '><summary>' + t('ml_log') + '</summary>' + rows + '</details>';
  }

  // ---- Drawing ----

  function paint() {
    if (!root || !view) return;
    var html = '<div class="ml-left">' + track() + refusals() + panel() + identity() + (root._side ? record() : '') + '</div>' + seats() + (root._side ? '' : record());
    if (root._html !== html) { root._html = html; root.innerHTML = html; }
    tick();
  }
  function tick() {
    var el = root && root.querySelector('.ml-clock');
    if (!el || !view) return;
    var on = view.winner == null && view.phaseEndsAt;
    var left = on ? Math.max(0, Math.ceil((window.ServerClock ? window.ServerClock.msLeft(view) : view.msLeft) / 1000)) : 0;
    el.textContent = on ? left + 's' : '';
    el.classList.toggle('is-low', !!on && left <= 10);
  }

  function announce(state) {
    var was = seen;
    seen = { teams: state.teamLog.length, missions: state.missions.length };
    if (!was || !window.Motion || !window.Motion.announce) return;
    var e = state.teamLog[state.teamLog.length - 1], m = state.missions[state.missions.length - 1];
    if (seen.missions > was.missions) {
      sfx(m.ok ? 'score' : 'wrong');
      window.Motion.announce(t(m.ok ? 'ml_ann_ok' : 'ml_ann_bad'), { icon: m.ok ? '✅' : '💥', tone: m.ok ? 'win' : 'loss', sub: m.fails ? tf('ml_ann_cards', m.fails) : t('ml_ann_clean') });
    } else if (seen.teams > was.teams) {
      var yes = e.votes.filter(Boolean).length;
      sfx('tick');
      window.Motion.announce(t(e.passed ? 'ml_ann_pass' : 'ml_ann_refused'), { icon: e.passed ? '👍' : '👎', tone: e.passed ? 'info' : 'warn', sub: tf('ml_ann_votes', yes, e.votes.length - yes) });
    }
  }

  function onClick(ev) {
    var seat = ev.target.closest('[data-seat]'), act = ev.target.closest('[data-act]');
    if (ev.target.closest('summary')) { root._logOpen = !root.querySelector('.ml-log').open; root._html = ''; return; }
    if (seat) {
      var i = Number(seat.dataset.seat);
      if (view.phase === 'guess') target = target === i ? -1 : i;
      else {
        var at = picks.indexOf(i);
        if (at >= 0) picks.splice(at, 1);
        else if (picks.length < view.teamSizes[view.round]) picks.push(i);
        else { window.showToast(tf('ml_full', view.teamSizes[view.round])); return; }
        send({ type: 'pick', team: picks.slice() }); // the others watch the leader think
      }
      sfx('tap');
      paint();
      return;
    }
    if (!act || act.disabled) return;
    var a = act.dataset.act;
    if (a === 'flip') { open = !open; paint(); return; }
    sfx('tap');
    if (a === 'ready') send({ type: 'ready' });
    else if (a === 'send') send({ type: 'send', team: picks.slice() });
    else if (a === 'yes' || a === 'no') send({ type: 'vote', ok: a === 'yes' });
    else if (a === 'good' || a === 'spoil') {
      if (a === 'spoil' && !isMole(view.roles[me])) { window.showToast(t('ml_crew_only_ok')); return; }
      send({ type: 'mission', ok: a === 'good' });
    } else if (a === 'guess' && target >= 0) send({ type: 'guess', target: target });
  }

  // 内鬼疑云结算：哪边赢、为什么 + 玩家 | 身份 | 五次任务里去过哪几次
  function resultTable(state, r) {
    var bad = ['mole', 'decoy', 'sleeper'];
    var h = '<div class="res-camp">' + r.t(r.winner === -2 ? 'ml_win_crew' : 'ml_win_mole') + '</div>' +
      '<div style="text-align:center;font-size:13px;color:var(--text-muted);margin:-4px 0 8px;">' + r.t('ml_end_' + state.endReason + (r.winner === -2 ? '_crew' : '')) + '</div>' +
      '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th class="pdk-name">' + r.t('uc_tbl_player') + '</th><th>' + r.t('uc_tbl_role') + '</th><th>' + r.t('ml_tbl_missions') + '</th></tr></thead><tbody>';
    state.roles.forEach(function(role, i) {
      var went = state.missions.map(function(m) { return m.team.indexOf(i) < 0 ? '<i>·</i>' : m.ok ? '✅' : '💥'; }).join(' ');
      h += '<tr' + (i === r.me ? ' class="me"' : '') + '>' + r.nameCell(i, (state.winners || []).indexOf(i) >= 0) + '<td><span class="res-tag ' + (bad.indexOf(role) >= 0 ? 'undercover' : '') + '">' + r.t('ml_role_' + role) + '</span></td><td style="white-space:nowrap">' + (went || '—') + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  // -2 crew, -3 moles; state.winners holds the seats
  function result(state, r) {
    if (state.roles) return { outcome: r.outcome(), html: resultTable(state, r) };
  }

  window.gameRenderers.set('mole', {
    result: result,
    init: function(container) {
      window.injectStylesOnce('ml-styles', CSS);
      root = document.createElement('div');
      root.className = 'ml-root';
      container.appendChild(root);
      root.addEventListener('click', onClick);
      view = null; open = false; picks = []; target = -1; seen = null; lastKey = '';
      var resize = function() {
        var side = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
        root._side = side;
        root.classList.toggle('sideways', side);
        // #boardArea shrinks to its content: a fixed width keeps the page still when the text changes
        root.style.width = Math.min(side ? 860 : 720, window.boardFit(container).w) + 'px';
        paint();
      };
      if (window._moleResize) window.removeEventListener('resize', window._moleResize);
      window._moleResize = resize;
      window.addEventListener('resize', resize);
      resize();
      if (timer) clearInterval(timer);
      timer = setInterval(function() { if (!root.isConnected) { clearInterval(timer); timer = null; } else tick(); }, 500);
    },
    render: function(state, container, playerIndex) {
      if (!root || !state || !state.teamSizes || !state.teamSizes.length) return;
      me = playerIndex >= 0 && playerIndex < state.numPlayers ? playerIndex : -1;
      var key = state.phase + state.round + '-' + state.refused;
      if (key !== lastKey) { lastKey = key; picks = state.leader === me ? state.team.slice() : []; target = -1; }
      if (state.phase === 'role' && view && view.phase !== 'role') { open = false; seen = null; }
      view = state;
      announce(state);
      paint();
    }
  });
})();
