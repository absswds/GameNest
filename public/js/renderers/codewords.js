// Code Contact renderer — two teams, a 5 x 5 board of words, one clue at a time.
// The cards and the clue box are built once and only updated, so nothing you type or watch gets rebuilt.
(function() {
  window.gameRenderers = window.gameRenderers || new Map();
  var root = null, el = {}, cells = [], view = null, me = -1;
  var pick = -1;       // card this player has tapped
  var count = 2;       // number that goes with the clue
  var prev = null;     // { open, turns } of the last state; null until the first render after joining
  var logOpen = false, timer = null;

  var CSS = '' +
    '.cw-root { --cw-0: #c8402f; --cw-1: #2b6cb0; --cw-2: #b9a67c; --cw-3: #23262d; display: flex; flex-direction: column; gap: 10px; margin: 0 auto; box-sizing: border-box; color: var(--text); }' +
    'body:has(.cw-root) #playerBar { display: none; }' +
    '.board-wrap:has(.cw-root) { align-items: flex-start; }' + // the board must not move when the text below it grows
    '.cw-teams { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }' +
    '.cw-team { --c: var(--cw-0); min-width: 0; padding: 7px 10px; border-radius: 12px; border: 2px solid var(--border); background: var(--surface); }' +
    '.cw-team.t1 { --c: var(--cw-1); }' +
    '.cw-team.is-now { border-color: var(--c); }' +
    '.cw-team h4 { margin: 0 0 4px; display: flex; align-items: center; justify-content: space-between; font-size: 14px; color: var(--c); }' +
    '.cw-team h4 b { font-size: 20px; line-height: 1; font-variant-numeric: tabular-nums; }' +
    '.cw-who { display: flex; flex-wrap: wrap; gap: 3px 8px; font-size: 12px; }' +
    '.cw-who span { display: inline-flex; align-items: center; gap: 4px; min-width: 0; max-width: 100%; }' +
    '.cw-who em { font-style: normal; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 76px; }' +
    '.cw-who i, .cw-marks i { flex: none; width: 20px; height: 20px; border-radius: 50%; overflow: hidden; display: inline-flex; align-items: center; justify-content: center; font-style: normal; font-size: 13px; }' +
    '.cw-who .me em { font-weight: 700; }' +
    '.cw-board { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }' +
    '.cw-cell { --c: var(--border); position: relative; min-width: 0; height: 60px; padding: 2px; border-radius: 10px; border: 2px solid var(--border); background: var(--surface); color: var(--text); font: inherit; font-weight: 700; line-height: 1.15; overflow: hidden; overflow-wrap: anywhere; box-sizing: border-box; }' +
    '.cw-cell.c0 { --c: var(--cw-0); } .cw-cell.c1 { --c: var(--cw-1); } .cw-cell.c2 { --c: var(--cw-2); } .cw-cell.c3 { --c: var(--cw-3); }' +
    '.cw-cell.is-seen { border-color: var(--c); background: color-mix(in srgb, var(--c) 13%, var(--surface)); }' +
    '.cw-cell.is-seen::after { content: attr(data-sign); position: absolute; right: 4px; bottom: 2px; font-size: 11px; line-height: 1; color: var(--c); }' +
    '.cw-cell.is-seen.c2 { background: var(--surface); border-color: var(--border); }' +
    '.cw-cell.is-open { background: var(--c); border-color: var(--c); color: #fff; }' +
    '.cw-cell.is-open span { opacity: .82; }' +
    '.cw-cell.is-pick { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-dim); }' +
    '.cw-cell.can { cursor: pointer; }' +
    '.cw-cell.can:active { transform: scale(.97); }' +
    '.cw-marks { position: absolute; left: 3px; top: 3px; display: flex; }' +
    '.cw-marks i { width: 18px; height: 18px; margin-right: -5px; border: 1.5px solid var(--surface); }' +
    '.cw-side { display: flex; flex-direction: column; gap: 8px; min-width: 0; }' +
    '.cw-panel { padding: 10px 12px; border-radius: 14px; background: var(--surface); border: 2px solid var(--border); display: flex; flex-direction: column; gap: 8px; }' +
    '.cw-panel.t0 { border-color: var(--cw-0); } .cw-panel.t1 { border-color: var(--cw-1); }' +
    '.cw-ask { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; font-size: 15px; font-weight: 700; line-height: 1.4; }' +
    '.cw-ask small { display: block; font-size: 13px; font-weight: 400; color: var(--text-muted); }' +
    '.cw-ask strong { font-size: 22px; }' +
    '.cw-clock { flex: none; font-size: 15px; color: var(--text-muted); font-variant-numeric: tabular-nums; }' +
    '.cw-clock.is-low { color: var(--cw-0); }' +
    '.cw-btns, .cw-form { display: flex; gap: 8px; }' +
    '.cw-btns button, .cw-form button { min-height: 46px; padding: 6px 12px; border-radius: 12px; border: 0; font: inherit; font-weight: 700; color: #fff; background: var(--cw-1); cursor: pointer; }' +
    '.cw-btns button { flex: 1 1 0; min-width: 0; }' +
    '.cw-btns button.alt { background: var(--bg); color: var(--text); border: 1px solid var(--border); }' +
    '.cw-btns button:disabled { background: var(--border); color: var(--text-muted); cursor: default; }' +
    '.cw-form[hidden] { display: none; }' +
    '.cw-form input { flex: 1; min-width: 0; min-height: 46px; padding: 6px 12px; border-radius: 12px; border: 1px solid var(--border); background: var(--bg); color: var(--text); font: inherit; font-size: 16px; box-sizing: border-box; }' +
    '.cw-form .step { width: 34px; padding: 0; background: var(--bg); color: var(--text); border: 1px solid var(--border); font-size: 18px; }' +
    '.cw-form .num { align-self: center; min-width: 18px; text-align: center; font-size: 20px; }' +
    '.cw-hints { display: flex; flex-wrap: wrap; gap: 5px; max-height: 96px; overflow-y: auto; font-size: 12px; color: var(--text-muted); }' +
    '.cw-hints div { width: 100%; }' +
    '.cw-hints button { padding: 5px 9px; border-radius: 999px; border: 1px solid var(--border); background: var(--bg); color: var(--text); font: inherit; font-size: 13px; cursor: pointer; }' +
    '.cw-hints button.no { opacity: .35; }' +
    '.cw-log { padding: 0 12px; border-radius: 14px; border: 1px solid var(--border); background: var(--surface); font-size: 13px; }' +
    '.cw-log summary { padding: 9px 0; font-weight: 600; cursor: pointer; }' +
    '.cw-log p { margin: 0; padding: 6px 0; border-top: 1px solid var(--border); line-height: 1.5; }' +
    '.cw-log b.t0 { color: var(--cw-0); } .cw-log b.t1 { color: var(--cw-1); }' +
    '.cw-log s { text-decoration: none; padding: 0 5px; border-radius: 5px; color: #fff; margin-right: 4px; }' +
    '[data-theme="dark"] .cw-root { --cw-0: #d9584a; --cw-1: #4a8fd0; --cw-2: #8b7d5c; --cw-3: #000; }' +
    '[data-theme="dark"] .cw-cell.is-open.c3, [data-theme="dark"] .cw-cell.is-seen.c3 { border-color: #a9adb8; }' +
    '[data-theme="dark"] .cw-cell.is-seen.c3::after { color: #e6e8ee; }' +
    '.cw-root.sideways { display: grid; grid-template-columns: minmax(0, 6fr) minmax(0, 5fr); gap: 6px 10px; align-items: start; grid-template-rows: auto 1fr; }' +
    '.cw-root.sideways .cw-board { grid-row: 1 / span 2; gap: 4px; }' +
    '.cw-root.sideways .cw-teams { gap: 6px; }' +
    '.cw-root.sideways .cw-team { padding: 4px 8px; }' +
    '.cw-root.sideways .cw-panel { padding: 7px 10px; gap: 6px; }' +
    '.cw-root.sideways .cw-ask { font-size: 14px; } .cw-root.sideways .cw-ask strong { font-size: 18px; }' +
    '.cw-root.sideways .cw-hints { max-height: 64px; }' +
    '.cw-root.wide { display: grid; grid-template-columns: minmax(0, 7fr) minmax(280px, 4fr); gap: 12px 16px; align-items: start; grid-template-rows: auto 1fr; }' +
    '.cw-root.wide .cw-board { grid-row: 1 / span 2; gap: 8px; }';

  function t(k) { return window._t(k); }
  function tf() { return window._tf.apply(null, arguments); }
  var esc = window.escapeHtml;
  function name(i) { return i === me ? t('you') : window.getPlayerName(i); }
  function ava(i) { var p = (window.gamePlayers || [])[i] || {}; return '<i>' + window.AvatarUI.html(p.avatar || (p.isBot ? '🤖' : '😊'), 'fill', p) + '</i>'; }
  function sfx(n) { if (window.GNSfx) window.GNSfx.play(n); }
  function send(m) { window.makeGameMove(m); }
  function put(node, html) { if (node._html !== html) { node._html = html; node.innerHTML = html; } }
  var SIGN = ['◆', '●', '', '💣'];
  function team() { return me >= 0 ? me % 2 : -1; }
  function isChief() { return me >= 0 && view.chiefs.indexOf(me) >= 0; }
  function canGuess() { return view.phase === 'guess' && team() === view.team && !isChief(); }

  function teamsHtml() {
    return [0, 1].map(function(k) {
      var who = '';
      for (var i = k; i < view.numPlayers; i += 2) {
        who += '<span data-emote-seat="' + i + '" class="' + (i === me ? 'me' : '') + '">' + ava(i) + '<em>' + esc(name(i)) + '</em>' + (view.chiefs[k] === i ? '🎧' : '') + '</span>';
      }
      return '<div class="cw-team t' + k + (view.team === k && view.phase !== 'role' && view.winner == null ? ' is-now' : '') + '"><h4>' + SIGN[k] + ' ' + t('cw_team_' + k) + '<b>' + view.left[k] + '</b></h4><div class="cw-who">' + who + '</div></div>';
    }).join('');
  }

  function panelHtml() {
    var ask = '', sub = '', btns = '', now = view.team, ours = team() === now;
    var c = view.clue, clue = c ? tf('cw_clue_line', '<strong>' + esc(c.word) + '</strong>', '<strong>' + c.n + '</strong>') : '';
    if (view.phase === 'role') {
      var wish = view.wishes[me];
      ask = tf('cw_ask_role', '<span style="color:var(--cw-' + team() + ')">' + t('cw_team_' + Math.max(0, team())) + '</span>');
      sub = wish === undefined ? t('cw_ask_role_sub') : tf('cw_wait_role', Object.keys(view.wishes).length, view.numPlayers);
      if (me < 0) { ask = t('cw_watch_role'); }
      else if (wish === undefined) btns = '<button type="button" data-act="chief">' + t('cw_be_chief') + '</button><button type="button" class="alt" data-act="guesser">' + t('cw_be_guesser') + '</button>';
    } else if (view.phase === 'clue') {
      if (view.chiefs[now] === me) { ask = t('cw_ask_clue'); sub = t('cw_ask_clue_sub'); }
      else { ask = tf('cw_wait_clue', esc(name(view.chiefs[now]))); sub = t(ours ? 'cw_wait_clue_ours' : 'cw_wait_clue_theirs'); }
    } else if (view.phase === 'guess') {
      ask = clue;
      var more = tf('cw_left_flips', c.n + 1 - view.flips);
      if (canGuess()) {
        sub = t('cw_ask_guess') + more;
        btns = '<button type="button" data-act="flip"' + (pick < 0 ? ' disabled' : '') + '>' + (pick < 0 ? t('cw_pick_first') : tf('cw_flip', esc(view.words[pick]))) + '</button><button type="button" class="alt" data-act="end">' + t('cw_end') + '</button>';
      } else sub = (ours ? t('cw_chief_quiet') : tf('cw_wait_guess', t('cw_team_' + now))) + more;
    } else if (view.winner != null) {
      ask = tf('cw_win', t('cw_team_' + (view.winner === -2 ? 0 : 1))); sub = t('cw_end_' + view.endReason);
    }
    return '<div class="cw-ask"><div>' + ask + '<small>' + sub + '</small></div><span class="cw-clock"></span></div>' + (btns ? '<div class="cw-btns">' + btns + '</div>' : '');
  }

  function logHtml() {
    if (!view.turns.length) return '';
    return '<details class="cw-log"' + (logOpen ? ' open' : '') + '><summary>' + t('cw_log') + '</summary>' + view.turns.slice().reverse().map(function(x) {
      return '<p><b class="t' + x.team + '">' + SIGN[x.team] + ' ' + esc(x.word) + ' ' + x.n + '</b> ' + (x.picks.map(function(p) { return '<s style="background:var(--cw-' + p.color + ')">' + esc(view.words[p.cell]) + '</s>'; }).join('') || '—') + '</p>';
    }).join('') + '</details>';
  }

  // Width of the longest part of a word, in units of its font size
  var measure = null;
  function wordWidth(word, el) {
    var parts = /[a-z]/i.test(word) ? word.split(' ') : [word];
    measure = measure || document.createElement('canvas').getContext('2d');
    if (!measure || !measure.measureText) return Math.max.apply(null, parts.map(function(w) { return w.length; }));
    var css = getComputedStyle(el);
    measure.font = css.fontWeight + ' 100px ' + css.fontFamily;
    return Math.max.apply(null, parts.map(function(w) { return measure.measureText(w).width / 100; })) || 1;
  }

  function paintBoard() {
    var can = canGuess(), marks = {};
    Object.keys(view.marks || {}).forEach(function(s) { if (Number(s) !== me) (marks[view.marks[s]] = marks[view.marks[s]] || []).push(Number(s)); });
    cells.forEach(function(b, i) {
      var word = view.words[i], open = view.open[i], color = view.key[i];
      // The longest part of the word has to fit on one line
      var size = Math.max(9, Math.min(root._big || 16, Math.floor((b.clientWidth - 8) / wordWidth(word, b) * 2) / 2)) + 'px';
      if (b.clientWidth && b.style.fontSize !== size) b.style.fontSize = size;
      var cls = 'cw-cell';
      if (color !== null) cls += ' c' + color + (open ? ' is-open' : ' is-seen');
      if (can && !open) cls += ' can' + (pick === i ? ' is-pick' : '');
      if (b.className !== cls) b.className = cls;
      b.dataset.sign = color !== null ? SIGN[color] : '';
      b.disabled = !(can && !open);
      put(b, '<span>' + (open && color === 3 ? '💣 ' : '') + esc(word) + '</span>' + (marks[i] ? '<div class="cw-marks">' + marks[i].map(ava).join('') + '</div>' : ''));
    });
  }

  function paint() {
    if (!root || !view) return;
    put(el.teams, teamsHtml());
    paintBoard();
    put(el.ask, panelHtml());
    el.panel.className = 'cw-panel' + (view.phase === 'role' || view.winner != null ? '' : ' t' + view.team);
    var clueing = view.phase === 'clue' && view.chiefs[view.team] === me;
    el.form.hidden = !clueing;
    el.num.textContent = count;
    put(el.hints, clueing && view.botClues ? '<div>' + t('cw_bot_clues') + '</div>' + view.botClues.map(function(w) { return '<button type="button" data-clue="' + esc(w) + '">' + esc(w) + '</button>'; }).join('') : '');
    el.hints.style.display = clueing && view.botClues ? '' : 'none';
    put(el.log, logHtml());
    tick();
  }

  function tick() {
    var c = root && root.querySelector('.cw-clock');
    if (!c || !view) return;
    var on = view.winner == null && view.phaseEndsAt;
    var left = on ? Math.max(0, Math.ceil((window.ServerClock ? window.ServerClock.msLeft(view) : view.msLeft) / 1000)) : 0;
    c.textContent = on ? left + 's' : '';
    c.classList.toggle('is-low', !!on && left <= 10);
  }

  function news(state) {
    var was = prev;
    prev = { open: state.open.slice(), turns: state.turns.length };
    if (!was || state.turns.length < was.turns) return;
    var still = window.Motion && window.Motion.reduced && window.Motion.reduced();
    state.open.forEach(function(o, i) {
      if (!o || was.open[i]) return;
      var color = state.key[i], turn = state.turns[state.turns.length - 1];
      sfx(color === 3 ? 'lose' : turn && color === turn.team ? 'score' : 'wrong');
      if (!still && cells[i].animate) cells[i].animate([{ transform: 'rotateY(90deg)' }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    });
    if (state.turns.length > was.turns && state.clue && window.Motion && window.Motion.announce && state.clue.word && state.turns[state.turns.length - 1].by !== me) {
      var last = state.turns[state.turns.length - 1];
      window.Motion.announce(state.clue.word + ' · ' + state.clue.n, { icon: '🎧', tone: last.team === team() ? 'win' : 'info', sub: tf('cw_ann_clue', t('cw_team_' + last.team)) });
    }
  }

  function submitClue() {
    var w = el.input.value.trim();
    if (!w) { el.input.focus(); return; }
    send({ type: 'clue', word: w, n: count });
  }

  function onClick(ev) {
    if (ev.target.closest('summary')) { logOpen = !el.log.querySelector('details').open; el.log._html = ''; return; }
    var hint = ev.target.closest('[data-clue]'), cell = ev.target.closest('.cw-cell'), act = ev.target.closest('[data-act]');
    if (hint) { el.input.value = hint.dataset.clue; sfx('tap'); return; }
    if (cell) {
      var i = cells.indexOf(cell);
      if (!canGuess() || view.open[i]) return;
      pick = pick === i ? -1 : i;
      send({ type: 'mark', cell: pick });
      sfx('tap');
      paint();
      return;
    }
    if (!act || act.disabled) return;
    var a = act.dataset.act;
    sfx('tap');
    if (a === 'chief' || a === 'guesser') send({ type: 'role', chief: a === 'chief' });
    else if (a === 'minus' || a === 'plus') { count = Math.min(9, Math.max(1, count + (a === 'plus' ? 1 : -1))); el.num.textContent = count; }
    else if (a === 'clue') submitClue();
    else if (a === 'flip' && pick >= 0) send({ type: 'guess', cell: pick });
    else if (a === 'end') send({ type: 'end' });
  }

  function resize(container) {
    var side = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    var fit = window.boardFit(container), wide = !side && fit.w >= 860;
    root.classList.toggle('sideways', side);
    root.classList.toggle('wide', wide);
    root.style.width = Math.min(side ? 900 : wide ? 1080 : 640, fit.w) + 'px';
    root._big = wide ? 20 : 16;
    var h = side ? Math.floor((fit.h - 16) / 5) : wide ? Math.min(104, Math.floor((fit.h - 32) / 5)) : 60;
    cells.forEach(function(c) { c.style.height = Math.max(40, h) + 'px'; });
    // Portrait: the teams on top; wide and sideways: the board takes the whole left side
    // Move a node only when the order changes: this runs after every broadcast, and a card that is moved
    // between press and release loses the tap (and the keyboard focus)
    var first = side || wide ? el.board : el.teams;
    if (root.firstElementChild !== first) root.insertBefore(first, root.firstElementChild);
  }

  // 接头暗号结算：哪队赢、为什么 + 玩家 | 队伍 | 翻中几张（情报员写「情报员」）
  function resultTable(state, r) {
    var hits = [0, 0];
    state.turns.forEach(function(x) { x.picks.forEach(function(p) { if (p.color === x.team) hits[x.team]++; }); });
    var h = '<div class="res-camp">' + r.t('cw_win').replace('%s', r.t(r.winner === -2 ? 'cw_team_0' : 'cw_team_1')) + '</div>' +
      '<div style="text-align:center;font-size:13px;color:var(--text-muted);margin:-4px 0 8px;">' + r.t('cw_end_' + state.endReason) + '</div>' +
      '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th class="pdk-name">' + r.t('uc_tbl_player') + '</th><th>' + r.t('cw_tbl_team') + '</th><th>' + r.t('cw_tbl_hits') + '</th></tr></thead><tbody>';
    var order = r.players.map(function(p) { return p.index; }).sort(function(a, b) { return a % 2 - b % 2 || a - b; });
    order.forEach(function(i) {
      h += '<tr' + (i === r.me ? ' class="me"' : '') + '>' + r.nameCell(i, (state.winners || []).indexOf(i) >= 0) + '<td><span class="res-tag" style="color:#fff;background:' + (i % 2 ? '#2b6cb0' : '#c8402f') + '">' + r.t('cw_team_' + i % 2) + '</span></td><td>' + (state.chiefs.indexOf(i) >= 0 ? '🎧 ' + r.t('cw_chief') : hits[i % 2]) + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  // -2 red, -3 blue; state.winners holds the seats
  function result(state, r) {
    if (state.turns) return { outcome: r.outcome(), html: resultTable(state, r) };
  }

  window.gameRenderers.set('codewords', {
    result: result,
    init: function(container) {
      window.injectStylesOnce('cw-styles', CSS);
      root = document.createElement('div');
      root.className = 'cw-root';
      root.innerHTML = '<div class="cw-teams"></div><div class="cw-board"></div><div class="cw-side"><div class="cw-panel"><div class="cw-asks"></div>' +
        '<div class="cw-form" hidden><input type="text" maxlength="20" autocomplete="off" enterkeyhint="send"><button type="button" class="step" data-act="minus">−</button><b class="num"></b><button type="button" class="step" data-act="plus">+</button><button type="button" data-act="clue">' + t('cw_send') + '</button></div>' +
        '<div class="cw-hints"></div></div><div class="cw-logs"></div></div>';
      container.appendChild(root);
      var q = function(s) { return root.querySelector(s); };
      el = { teams: q('.cw-teams'), board: q('.cw-board'), panel: q('.cw-panel'), ask: q('.cw-asks'), form: q('.cw-form'), input: q('input'), num: q('.num'), hints: q('.cw-hints'), log: q('.cw-logs') };
      el.ask.style.display = 'contents';
      el.input.placeholder = t('cw_placeholder');
      el.input.setAttribute('aria-label', t('cw_placeholder'));
      el.input.addEventListener('keydown', function(e) { if (e.key === 'Enter' && !e.isComposing) submitClue(); });
      cells = [];
      for (var i = 0; i < 25; i++) { var b = document.createElement('button'); b.type = 'button'; b.className = 'cw-cell'; el.board.appendChild(b); cells.push(b); }
      root.addEventListener('click', onClick);
      view = null; pick = -1; count = 2; prev = null; logOpen = false;
      if (window._cwResize) window.removeEventListener('resize', window._cwResize);
      window._cwResize = function() { if (root.isConnected) { resize(container); paint(); } };
      window.addEventListener('resize', window._cwResize);
      resize(container);
      if (timer) clearInterval(timer);
      timer = setInterval(function() { if (!root.isConnected) { clearInterval(timer); timer = null; } else tick(); }, 500);
    },
    render: function(state, container, playerIndex) {
      if (!root || !state || !state.words || !state.words.length) return;
      me = playerIndex >= 0 && playerIndex < state.numPlayers ? playerIndex : -1;
      if (view && (view.phase !== state.phase || view.flips !== state.flips || view.turns.length !== state.turns.length)) {
        pick = -1;
        if (state.phase !== 'clue') el.input.value = '';
      }
      view = state;
      news(state);
      paint();
    }
  });
})();
