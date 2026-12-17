// Shared card table: felt surface, opponents around it, the play area in the middle, and the
// player's own hand and buttons docked at the bottom edge. Used by bigtwo (the reference) and the
// other small card games; doudizhu and texas have their own full-screen tables.
//
//   init:   var t = CardTable.mount(container, { theme: 'green' });
//   render: CardTable.seats(t, [{ index, count, active, tag, tagKind, sub }]);   // clockwise after you
//           CardTable.play(t, { key, from, label, html });                       // the middle
//           CardTable.flyIn(t, el, key, from, { cards });                       // own centre markup: fly a new play in
//           CardTable.keepFlying(t, el, key);                                   // ... and carry on after a rebuild
//           CardTable.status(t, text, mine);                                     // line above the hand
//           CardTable.me(t, selfIdx, out);                                       // your own avatar beside that line
//           CardTable.hand(t, cards, { cardOpts, deal });                        // CardUI cards
//           t.actions.innerHTML = '<button class="btn ct-primary">...';
//
// Every function can be called on each broadcast: nothing is rebuilt or animated unless it changed.
(function () {
  var CSS = [
    /* The stage becomes the table, so its white panel, player bar and status line step aside. */
    '#gameStage.game-stage-panel:has(.ct) { padding: 0; gap: 0; overflow: hidden; background: transparent; border: 0; }',
    '#gameStage:has(.ct) > .player-bar, #gameStage:has(.ct) > .game-status, #gameStage:has(.ct) > .stage-info { display: none !important; }',
    '#gameStage:has(.ct) > .board-wrap { padding: 0; margin: 0; align-items: stretch; display: flex; }',
    '#gameStage:has(.ct) #boardArea { flex: 1; width: 100%; display: flex; }',
    '#gameStage:has(.ct) > .game-actions-fixed { margin: 8px; padding: 4px; border: 0; background: none; }',

    '.ct { --ct-hi: #3b7a5f; --ct-mid: #28563f; --ct-lo: #17352a; --ct-w: 64px;',
    '  flex: 1; width: 100%; min-width: 0; min-height: 100%; box-sizing: border-box; container-type: inline-size;',
    '  position: relative; display: flex; color: #fff; border-radius: 22px; overflow: hidden;',
    '  background: radial-gradient(ellipse 80% 60% at 50% 38%, var(--ct-hi), var(--ct-mid) 55%, var(--ct-lo) 100%);',
    '  box-shadow: inset 0 0 0 1px rgba(255,255,255,.10), inset 0 0 0 6px rgba(0,0,0,.16), inset 0 18px 50px rgba(0,0,0,.28); }',
    '.ct::before { content: ""; position: absolute; inset: 0; pointer-events: none; opacity: .5;',
    '  background: repeating-linear-gradient(45deg, rgba(255,255,255,.022) 0 2px, transparent 2px 4px), repeating-linear-gradient(-45deg, rgba(0,0,0,.035) 0 2px, transparent 2px 4px); }',
    '.ct.th-wine { --ct-hi: #8a3f48; --ct-mid: #5f2530; --ct-lo: #37131c; }',
    '.ct.th-navy { --ct-hi: #3d6291; --ct-mid: #274467; --ct-lo: #14263d; }',
    '.ct.th-plum { --ct-hi: #6d4c86; --ct-mid: #4a315f; --ct-lo: #2a1a39; }',
    '.ct.th-slate { --ct-hi: #566673; --ct-mid: #38444f; --ct-lo: #1e262d; }',
    '.ct.th-wood { --ct-hi: #8a6039; --ct-mid: #5e3f23; --ct-lo: #332010; }',
    '.ct.th-teal { --ct-hi: #2b7368; --ct-mid: #1c4e46; --ct-lo: #0e2d28; }',
    '.ct.th-cobalt { --ct-hi: #3b5391; --ct-mid: #263766; --ct-lo: #141e3b; }',

    '.ct-in { position: relative; flex: 1; min-width: 0; display: grid; gap: 8px; padding: 14px 12px 12px;',
    '  grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; }',

    /* Seats: one row, the outer ones a little lower so the row reads as the far edge of a round table. */
    '.ct-seats { display: flex; justify-content: space-evenly; align-items: flex-start; gap: 4px; min-width: 0; }',
    '.ct-seat { position: relative; display: flex; flex-direction: column; align-items: center; gap: 3px; min-width: 0; flex: 0 1 104px; transition: opacity var(--dur) linear; }',
    '.ct-seats.arc .ct-seat:first-child, .ct-seats.arc .ct-seat:last-child { margin-top: 16px; }',
    '.ct-ava { position: relative; width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; font-size: 25px; line-height: 1;',
    '  background: rgba(255,255,255,.14); box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.22); transition: box-shadow var(--dur) var(--ease), filter var(--dur) var(--ease), transform var(--dur) var(--ease); }',
    '.ct-seat.is-active .ct-ava { box-shadow: 0 0 0 3px #f0c568, 0 0 18px 4px rgba(240,197,104,.42); }',
    /* The ring breathes (opacity only); --gn-breath keeps its phase when the seats are redrawn */
    '.ct-seat.is-active .ct-ava::after, .ct-status.is-mine::after, .ct-me.is-active::after { content: ""; position: absolute; inset: 0; border-radius: 999px; pointer-events: none;',
    '  box-shadow: 0 0 0 4px rgba(240,197,104,.75), 0 0 20px 8px rgba(240,197,104,.4); animation: gnBreath 2s ease-in-out var(--gn-breath, 0s) infinite; }',
    /* Cards left, drawn as a small card back on the avatar */
    '.ct-count { position: absolute; right: -15px; bottom: -5px; min-width: 22px; height: 29px; padding: 0 3px; box-sizing: border-box; border-radius: 5px; display: grid; place-items: center;',
    '  font: 800 13px/1 Nunito, sans-serif; font-variant-numeric: tabular-nums; color: #fff; background: linear-gradient(145deg, #34455a, #1b2430); box-shadow: 0 0 0 1.5px #fffdf8, 0 2px 5px rgba(0,0,0,.35); }',
    '.ct-count.is-low { background: linear-gradient(145deg, #d9523f, #a82c1e); }',
    '.ct-name { max-width: 100%; margin-top: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; font-weight: 700; text-shadow: 0 1px 2px rgba(0,0,0,.4); }',
    '.ct-sub { font-size: 11.5px; line-height: 1.3; color: rgba(255,255,255,.76); text-align: center; }',
    '.ct-tag { padding: 2px 9px; border-radius: 10px; font-size: 11.5px; font-weight: 800; line-height: 1.4; white-space: nowrap; background: rgba(0,0,0,.34); color: rgba(255,255,255,.9); }',
    '.ct-tag.is-gold { background: #f0c568; color: #3a2a08; }',
    '.ct-tag.is-red { background: #c23b2b; color: #fff; }',
    '.ct-tag.is-blue { background: #2563eb; color: #fff; }',
    '.ct-seat.is-out { opacity: .5; }',
    '.ct-seat.is-out .ct-ava { filter: grayscale(1); transform: translateY(2px); }',

    '.ct-center { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; min-width: 0; min-height: 104px; text-align: center; }',
    '.ct-play { display: flex; flex-direction: column; align-items: center; gap: 8px; max-width: 100%; }',
    '.ct-play .pc-card { --w: clamp(44px, 13cqw, 62px); box-shadow: 0 3px 9px rgba(0,0,0,.34); }',
    '.ct-play .pc-group { gap: 5px; flex-wrap: wrap; }',
    '.ct-label { font-size: 13px; font-weight: 700; color: rgba(255,255,255,.86); text-shadow: 0 1px 2px rgba(0,0,0,.35); }',
    '.ct-empty { padding: 9px 18px; border-radius: 999px; font-size: 13.5px; color: rgba(255,255,255,.78); box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.18); }',
    '.ct-ghost { position: absolute; left: 0; top: 0; z-index: 6; pointer-events: none; } .ct-ghost .pc-card { --w: 42px; box-shadow: 0 6px 14px rgba(0,0,0,.4); }',

    '.ct-dock { display: flex; flex-direction: column; gap: 8px; min-width: 0; }',
    /* Your own avatar and the status line, side by side. It glows with the line, and steps aside when the line needs the room. */
    '.ct-bar { display: flex; align-items: center; justify-content: center; gap: 12px; min-width: 0; }',
    '.ct-me { position: relative; flex: none; width: 34px; height: 34px; margin: -3px 0; border-radius: 50%; display: grid; place-items: center; font-size: 20px; line-height: 1;',
    '  background: rgba(255,255,255,.14); box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.22); transition: box-shadow var(--dur) var(--ease), filter var(--dur) var(--ease), opacity var(--dur) linear, transform var(--dur) var(--ease); }',
    '.ct-me:empty, .ct-bar.is-tight .ct-me { display: none; }',
    '.ct-me.is-active { box-shadow: 0 0 0 2px #f0c568; }',
    '.ct-me.is-out { opacity: .6; filter: grayscale(1); transform: translateY(2px); }',
    '.ct-status { position: relative; min-width: 0; min-height: 28px; box-sizing: border-box; padding: 4px 14px; border-radius: 999px; font-size: 13px; font-weight: 700; line-height: 20px; color: rgba(255,255,255,.82); background: rgba(0,0,0,.22); transition: background-color var(--dur) var(--ease), color var(--dur) var(--ease); }',
    '.ct-status:empty { visibility: hidden; }',
    '.ct-status.is-mine { background: #f0c568; color: #3a2a08; }',
    '.ct-status .ok { color: #a6e3bd; } .ct-status .bad { color: #ffb3a6; }',
    '.ct-status.is-mine .ok { color: #1f6b3d; } .ct-status.is-mine .bad { color: #a02417; }',

    /* Hand: every row always fits its width (cards overlap as much as needed), so it never scrolls. */
    '.ct-hand { container-type: inline-size; display: flex; flex-direction: column; min-width: 0; padding-top: 14px; }',
    '.ct-row { display: flex; justify-content: center; min-width: 0; }',
    '.ct-row.ct-row-wrap { flex-wrap: wrap; gap: 6px; }',
    '.ct-row + .ct-row { margin-top: calc(var(--ct-w) * -0.42); }',
    '.ct-hand:has(.ct-row-wrap) { padding-top: 4px; }',
    '.ct-row .pc-card { --w: var(--ct-w); box-shadow: 0 1px 5px rgba(0,0,0,.36); }',
    '.ct-row .pc-card + .pc-card { margin-left: min(calc(var(--ct-w) * -0.2), calc((100cqw - var(--ct-w) - 4px) / (var(--n) - 1) - var(--ct-w))); }',
    /* unplayable cards go darker, not see-through: they overlap */
    '.ct-row .pc-card.is-disabled { opacity: 1; filter: brightness(.66) saturate(.75); }',
    '.ct-row .pc-corner { font-size: calc(var(--w) * 0.29); } .ct-row .pc-corner .pc-suit { font-size: calc(var(--w) * 0.24); }',
    '.ct-row .pc-card.is-selected { box-shadow: 0 0 0 2px #f0c568, 0 8px 18px rgba(0,0,0,.4); }',
    '.ct-row [role="button"]:focus-visible { outline: 2px solid #f0c568; outline-offset: 2px; }',

    '.ct-actions { display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; }',
    '.ct-actions:empty { display: none; }',
    /* Buttons that come and go each turn keep their row, or the whole table jumps */
    '.ct.keep-actions .ct-actions:empty { display: block; min-height: 46px; }',
    '.ct .ct-actions .btn { flex: 0 1 150px; width: auto; min-width: 88px; min-height: 46px; margin: 0; padding: 0 16px; border: 0; border-radius: 14px; font-size: 15.5px; font-weight: 800; color: #fff; background: rgba(255,255,255,.15); box-shadow: inset 0 0 0 1px rgba(255,255,255,.22); transition: transform var(--dur-fast) var(--ease), opacity var(--dur) linear; }',
    '.ct .ct-actions .btn.ct-primary { color: #3a2a08; background: linear-gradient(180deg, #f6d27e, #e2ab45); box-shadow: 0 3px 0 #a8752a, 0 6px 14px rgba(0,0,0,.28); }',
    '.ct .ct-actions .btn.ct-danger { background: linear-gradient(180deg, #da5846, #b23424); box-shadow: 0 3px 0 #7a2015, 0 6px 14px rgba(0,0,0,.28); }',
    '.ct .ct-actions .btn:active:not(:disabled) { transform: translateY(2px); }',
    '.ct .ct-actions .btn:disabled { opacity: .42; box-shadow: none; }',

    /* A panel on the felt for anything that needs reading: score tables, logs, pickers */
    '.ct-panel { max-width: 100%; box-sizing: border-box; padding: 10px 14px; border-radius: 14px; background: rgba(0,0,0,.26); box-shadow: inset 0 0 0 1px rgba(255,255,255,.1); font-size: 13px; }',

    /* Wide table: first and last opponent move to the sides of the play area */
    '@container (min-width: 700px) {',
    '  .ct-in { grid-template-columns: 150px minmax(0, 1fr) 150px; padding: 20px 20px 18px; gap: 10px; }',
    '  .ct-seats { grid-column: 1 / -1; grid-row: 1; }',
    '  .ct-center { grid-column: 2; grid-row: 2; }',
    '  .ct-dock { grid-column: 1 / -1; grid-row: 3; }',
    '  .ct-seats.around { display: contents; }',
    '  .ct-seats.around .ct-seat { margin: 0; justify-self: center; }',
    '  .ct-seats.around .ct-seat.at-top { grid-column: 2; grid-row: 1; }',
    '  .ct-seats.around .ct-seat.at-left { grid-column: 1; grid-row: 2; align-self: center; }',
    '  .ct-seats.around .ct-seat.at-right { grid-column: 3; grid-row: 2; align-self: center; }',
    '  .ct-ava { width: 60px; height: 60px; font-size: 33px; }',
    '  .ct-count { min-width: 27px; height: 36px; font-size: 16px; right: -19px; }',
    '  .ct-name { font-size: 14px; } .ct-sub, .ct-tag { font-size: 12.5px; }',
    '  .ct-play .pc-card { --w: 72px; }',
    '  .ct-hand { max-width: 920px; width: 100%; align-self: center; }',
    '}',
    '@media (min-width: 700px) and (min-height: 700px) { .ct { --ct-w: 78px; } }',

    /* Phone held sideways: compact seats, everything on one screen */
    '@media (orientation: landscape) and (max-height: 540px) {',
    '  .ct { --ct-w: 54px; border-radius: 14px; }',
    '  .ct .ct-in { padding: 8px 12px; gap: 4px; grid-template-columns: 120px minmax(0, 1fr) 120px; }',
    /* Same places as the wide table, repeated here because small phones (667px) are under its 700px */
    '  .ct-seats { grid-column: 1 / -1; grid-row: 1; }',
    '  .ct-center { grid-column: 2; grid-row: 2; }',
    '  .ct-dock { grid-column: 1 / -1; grid-row: 3; }',
    '  .ct-seats.around { display: contents; }',
    '  .ct-seats.around .ct-seat { margin: 0; justify-self: center; }',
    '  .ct-seats.around .ct-seat.at-top { grid-column: 2; grid-row: 1; }',
    '  .ct-seats.around .ct-seat.at-left { grid-column: 1; grid-row: 2; align-self: center; }',
    '  .ct-seats.around .ct-seat.at-right { grid-column: 3; grid-row: 2; align-self: center; }',
    '  .ct .ct-ava { width: 38px; height: 38px; font-size: 21px; }',
    '  .ct .ct-count { min-width: 20px; height: 26px; font-size: 12px; right: -14px; }',
    '  .ct .ct-name { font-size: 12px; margin-top: 2px; } .ct .ct-sub, .ct .ct-tag { font-size: 11px; }',
    '  .ct .ct-center { min-height: 76px; gap: 4px; } .ct .ct-play { gap: 4px; } .ct .ct-play .pc-card { --w: 46px; }',
    /* top seat lies flat: avatar beside the name */
    '  .ct .ct-seats.around .ct-seat.at-top { flex-direction: row; gap: 20px; margin-bottom: 6px; }',
    '  .ct .ct-dock { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 2px 8px; }',
    '  .ct .ct-hand { grid-column: 1 / -1; grid-row: 2; padding-top: 10px; max-width: none; }',
    '  .ct .ct-bar { justify-self: start; } .ct .ct-actions .btn { min-height: 38px; min-width: 84px; font-size: 14px; flex: 0 1 auto; } .ct.keep-actions .ct-actions:empty { min-height: 38px; }',
    '}',
    '@media (prefers-reduced-motion: reduce) { .ct-seat, .ct-ava, .ct-me, .ct-status { transition: none; } .ct-seat.is-active .ct-ava::after, .ct-status.is-mine::after, .ct-me.is-active::after { animation: none; } }'
  ].join('\n');

  function isReduced() {
    if (window.Motion && typeof window.Motion.reduced === 'function' && window.Motion.reduced()) return true;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function avatarHtml(av, who) {
    return window.AvatarUI ? window.AvatarUI.html(av, 'fill', who) : esc(av);
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function player(i) {
    var list = window._players || [];
    for (var k = 0; k < list.length; k++) if (list[k] && list[k].index === i) return list[k];
    return null;
  }

  // Only touch the DOM when the markup differs, so a broadcast never restarts an animation.
  function setHtml(el, html) {
    if (el._ctHtml === html) return false;
    el._ctHtml = html;
    el.innerHTML = html;
    return true;
  }

  function mount(container, opts) {
    opts = opts || {};
    window.injectStylesOnce('card-table-styles', CSS);
    container.innerHTML =
      '<div class="ct th-' + (opts.theme || 'green') + (opts.keepActions ? ' keep-actions' : '') + '"' + (opts.id ? ' id="' + esc(opts.id) + '"' : '') + '><div class="ct-in">' +
        '<div class="ct-seats"></div>' +
        '<div class="ct-center"></div>' +
        '<div class="ct-dock"><div class="ct-bar"><div class="ct-me"></div><div class="ct-status" role="status"></div></div><div class="ct-hand"></div><div class="ct-actions"></div></div>' +
      '</div></div>';
    var root = container.querySelector('.ct');
    var t = {
      root: root,
      seatsEl: root.querySelector('.ct-seats'),
      center: root.querySelector('.ct-center'),
      meEl: root.querySelector('.ct-me'),
      statusEl: root.querySelector('.ct-status'),
      handEl: root.querySelector('.ct-hand'),
      actions: root.querySelector('.ct-actions'),
      side: {},      // seat index -> 'top' | 'left' | 'right'
      prevOut: null, // seat index -> boolean, null until first seats() render
      playKey: null, // what is on the table now
      flights: {},   // key of a play -> its flight, while it is in the air
      cards: null, handOpts: null, ids: '', html: []
    };
    if (t.handEl && t.handEl.addEventListener) {
      t.handEl.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        var card = e.target && e.target.closest ? e.target.closest('.pc-selectable') : null;
        if (!card || !t.handEl.contains(card)) return;
        if (card.classList && card.classList.contains('is-disabled')) return;
        if (card.getAttribute && card.getAttribute('aria-disabled') === 'true') return;
        if (e.preventDefault) e.preventDefault();
        if (typeof card.click === 'function') card.click();
      });
    }
    current = t;
    return t;
  }

  // Seats in turn order starting with the player after you: clockwise, so left, across, right.
  function order(n, selfIdx) {
    var out = [];
    var from = selfIdx >= 0 ? selfIdx : -1;
    for (var k = 1; k <= n; k++) {
      var i = (from + k + n) % n;
      if (i !== selfIdx) out.push(i);
    }
    return out;
  }

  // Escaped HTML whose language-file emoji become the drawn icons
  function art(html) { return window.GameIcons ? window.GameIcons.inHtml(html) : html; }

  function seats(t, list) {
    var n = list.length;
    t.side = {};
    var wasFirst = t.prevOut === null;
    var nextOut = {};
    var newlyOut = [];
    var html = list.map(function (s, k) {
      var at = n === 1 ? 'top' : k === 0 ? 'left' : k === n - 1 ? 'right' : 'top';
      t.side[s.index] = at;
      var p = player(s.index);
      var isOut = !!(s.out || (p && p.connected === false));
      nextOut[s.index] = isOut;
      if (!wasFirst && t.prevOut.hasOwnProperty(s.index) && !t.prevOut[s.index] && isOut) {
        newlyOut.push(s.index);
      }
      var name = window.getPlayerName ? window.getPlayerName(s.index) : String(s.index + 1);
      var cls = 'ct-seat at-' + at + (s.active ? ' is-active' : '') + (isOut ? ' is-out' : '');
      return '<div class="' + cls + '" data-seat="' + s.index + '"' + (s.attrs ? ' ' + s.attrs : '') + '>' +
        '<div class="ct-ava">' + avatarHtml((p && p.avatar) || (p && p.isBot ? '🤖' : '😊'), p || s.index) +
          (s.count == null ? '' : '<span class="ct-count' + (s.count > 0 && s.count <= (s.low || 0) ? ' is-low' : '') + '">' + s.count + '</span>') +
        '</div>' +
        '<div class="ct-name">' + esc(name) + '</div>' +
        (s.sub ? '<div class="ct-sub">' + s.sub + '</div>' : '') +
        (s.tag ? '<div class="ct-tag' + (s.tagKind ? ' is-' + s.tagKind : '') + '">' + art(esc(s.tag)) + '</div>' : '') +
        '</div>';
    }).join('');
    t.prevOut = nextOut;
    // Four or more opponents do not fit around the sides: keep them in one curved row.
    t.seatsEl.className = 'ct-seats' + (n <= 3 ? ' around' : '') + (n >= 3 ? ' arc' : '');
    var changed = setHtml(t.seatsEl, html);
    if (changed) t.seatsEl.style.setProperty('--gn-breath', -(Date.now() % 2000) + 'ms');
    if (changed && newlyOut.length && !isReduced()) {
      for (var i = 0; i < newlyOut.length; i++) {
        var ava = t.seatsEl.querySelector('.ct-seat[data-seat="' + newlyOut[i] + '"] .ct-ava');
        if (ava && typeof ava.animate === 'function') {
          ava.animate([
            { filter: 'grayscale(0)', transform: 'translateY(0)' },
            { filter: 'grayscale(1)', transform: 'translateY(5px)', offset: 0.6 },
            { filter: 'grayscale(1)', transform: 'translateY(2px)' }
          ], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
        }
      }
    }
  }

  // Where a play by `from` starts: the player's avatar, or your own hand. With `cards`, the spot
  // those cards held in your hand, as long as the hand has not been redrawn yet.
  function originRect(t, from, cards) {
    if (t.side[from]) {
      var ava = t.seatsEl.querySelector('.ct-seat[data-seat="' + from + '"] .ct-ava');
      return ava ? ava.getBoundingClientRect() : null;
    }
    var l = Infinity, r = -Infinity, top = Infinity, b = -Infinity;
    if (cards && t.cards) {
      var ids = {};
      cards.forEach(function (c) { if (c && c.id != null) ids[c.id] = true; });
      var els = t.handEl.querySelectorAll('.ct-row > *');
      t.cards.forEach(function (c, i) {
        if (!c || !ids[c.id] || !els[i]) return;
        var q = els[i].getBoundingClientRect();
        l = Math.min(l, q.left); r = Math.max(r, q.right); top = Math.min(top, q.top); b = Math.max(b, q.bottom);
      });
    }
    return r > l ? { left: l, top: top, width: r - l, height: b - top } : t.handEl.getBoundingClientRect();
  }

  // Cards leave the hand (or the avatar) of seat `from`, land on the table and settle with a small
  // bounce. `el` is already in its final place; `key` names the play. Call it when the play is new,
  // before the hand is redrawn. If a later broadcast rebuilds the centre while the cards are still in
  // the air, keepFlying(t, newEl, key) carries the flight on from where it was.
  var FLY_MS = 360;
  function flyIn(t, el, key, from, opts) {
    opts = opts || {};
    if (!el || isReduced()) return;
    // Your own cards are still in the hand now and gone in a moment; an avatar is measured at take-off
    t.flights[key] = { start: Date.now(), delay: opts.delay || 0, from: from, origin: t.side[from] ? null : originRect(t, from, opts.cards) };
    keepFlying(t, el, key);
  }
  function keepFlying(t, el, key) {
    var f = t.flights[key];
    if (!f || !el || typeof el.animate !== 'function' || el._ctFlight === key) return;
    el._ctFlight = key;
    // Measured once the whole render is done (the hand and buttons below still move the centre), before paint
    Promise.resolve().then(function () {
      var at = Date.now() - f.start;
      if (at >= f.delay + FLY_MS) { delete t.flights[key]; return; }
      var to = el.isConnected && el.getBoundingClientRect();
      var o = f.origin || originRect(t, f.from);
      if (!to || !to.width || !o) return;
      var dx = o.left + o.width / 2 - (to.left + to.width / 2);
      var dy = o.top + o.height / 2 - (to.top + to.height / 2);
      var anim = el.animate([
        { opacity: 0.35, transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + (f.origin ? 0.85 : 0.5) + ')', easing: 'cubic-bezier(.23,1,.32,1)' },
        { opacity: 1, transform: 'translate(0,0) scale(1.07)', offset: 0.7, easing: 'ease-in-out' },
        { opacity: 1, transform: 'none' }
      ], { duration: FLY_MS, delay: f.delay, fill: 'backwards' });
      if (at > 16) anim.currentTime = at;
    });
  }

  // A card that changes hands: flies from one seat to another and is gone. Purely decorative.
  function pass(t, from, to, html) {
    if (isReduced() || typeof t.root.animate !== 'function') return;
    var a = originRect(t, from), b = originRect(t, to), base = t.root.getBoundingClientRect();
    if (!a || !b || !base.width) return;
    var g = document.createElement('div');
    g.className = 'ct-ghost';
    g.setAttribute('aria-hidden', 'true');
    g.innerHTML = html;
    t.root.appendChild(g);
    var at = function (r, s) {
      return 'translate(' + (r.left + r.width / 2 - base.left) + 'px,' + (r.top + r.height / 2 - base.top) + 'px) translate(-50%,-50%) scale(' + s + ')';
    };
    var anim = g.animate([
      { opacity: 0, transform: at(a, 0.6) },
      { opacity: 1, transform: at(a, 1), offset: 0.25 },
      { opacity: 1, transform: at(b, 1), offset: 0.85 },
      { opacity: 0, transform: at(b, 0.6) }
    ], { duration: 560, easing: 'cubic-bezier(.77,0,.175,1)', fill: 'both' });
    anim.onfinish = anim.oncancel = function () { g.remove(); };
  }

  // The middle of the table. `key` names the play: a new key flies in from the seat `from`.
  // `cards` (optional) are the cards played, so your own leave from where they were in your hand.
  function play(t, p) {
    var first = t.playKey === null;
    var isNew = !first && p.key !== t.playKey;
    t.playKey = p.key;
    var html = '<div class="ct-play">' + (p.label ? '<div class="ct-label">' + p.label + '</div>' : '') + (p.html || '') + '</div>';
    if (!setHtml(t.center, html) || p.still) return;
    var el = t.center.firstChild.querySelector('.pc-group') || t.center.firstChild;
    if (isNew) flyIn(t, el, p.key, p.from, { cards: p.cards }); else keepFlying(t, el, p.key);
  }

  function status(t, html, mine) {
    t.statusEl.classList.toggle('is-mine', !!mine);
    t.meEl.classList.toggle('is-active', !!mine);
    if (setHtml(t.statusEl, art(html || ''))) fitBar(t);
  }

  // Your own avatar, left of the status line. Nothing for someone who only watches.
  function me(t, selfIdx, out) {
    var p = selfIdx >= 0 ? player(selfIdx) : null;
    t.meEl.classList.toggle('is-out', !!out);
    if (setHtml(t.meEl, p ? avatarHtml(p.avatar || '😊', p) : '')) fitBar(t);
  }

  // A line that would break in two because of the avatar gets the whole width instead.
  function fitBar(t) {
    var bar = t.meEl.parentNode;
    bar.classList.remove('is-tight');
    bar.classList.toggle('is-tight', t.statusEl.offsetHeight > 34);
  }

  // "Your turn" / "Waiting for X", the line most games want.
  function turnText(state, selfIdx) {
    var cur = state.currentPlayer;
    if (state.winner != null || cur == null || cur < 0) return '';
    if (cur === selfIdx) return esc(_t('your_turn'));
    return esc(_t('ct_waiting_for').replace('%s', window.getPlayerName ? window.getPlayerName(cur) : cur + 1));
  }

  // An upright phone splits a long hand over two or three rows so each card keeps a thumb-sized strip.
  function rowsFor(n) {
    var upright = window.innerWidth < 600 && window.innerHeight > window.innerWidth;
    if (!upright) return 1;
    if (n > 18) return 3;
    if (n > 8) return 2;
    return 1;
  }

  function hand(t, cards, opts) {
    t.cards = cards = cards || [];
    t.handOpts = opts = opts || {};
    var rows = opts.rows || rowsFor(cards.length);
    var html = cards.map(function (c, i) {
      return opts.render ? opts.render(c, i) : window.CardUI.render(c, Object.assign({ index: i }, opts.cardOpts ? opts.cardOpts(c, i) : {}));
    });
    var ids = rows + ':' + cards.map(function (c, i) { return c.id != null ? c.id : i; }).join(',');
    if (ids === t.ids) { // same cards: swap only the ones that look different now
      var els = t.handEl.querySelectorAll('.ct-row > *');
      t.handEl.querySelectorAll('.pc-deal').forEach(function (r) { r.classList.remove('pc-deal'); }); // or a swapped card deals again
      html.forEach(function (h, i) { if (h !== t.html[i] && els[i]) els[i].outerHTML = h; });
    } else {
      var per = Math.ceil(cards.length / rows);
      var out = '';
      for (var r = 0; r < cards.length; r += per) {
        var part = html.slice(r, r + per);
        // both rows use the longer row's overlap, so the cards line up
        out += '<div class="ct-row' + (opts.wrap ? ' ct-row-wrap' : '') + (opts.deal && !isReduced() ? ' pc-deal' : '') + '" style="--n:' + per + '">' + part.join('') + '</div>';
      }
      t.handEl.innerHTML = out;
    }
    t.ids = ids;
    t.html = html;
    var cardEls = t.handEl.querySelectorAll('.ct-row > *');
    for (var ci = 0; ci < cardEls.length; ci++) {
      var cel = cardEls[ci];
      if (!cel || !cel.classList || !cel.setAttribute) continue;
      if (cel.classList.contains('pc-selectable') && !cel.classList.contains('is-disabled')) {
        cel.setAttribute('role', 'button');
        cel.setAttribute('tabindex', '0');
        cel.setAttribute('aria-pressed', cel.classList.contains('is-selected') ? 'true' : 'false');
        if (!cel.getAttribute || !cel.getAttribute('aria-label')) {
          var lbl = cards[ci] && window.CardUI && window.CardUI.cardLabel ? window.CardUI.cardLabel(cards[ci]) : '';
          if (!lbl) lbl = (cel.textContent || '').replace(/\s+/g, ' ').trim();
          if (lbl) cel.setAttribute('aria-label', lbl);
        }
      } else if (cel.getAttribute && cel.getAttribute('role') === 'button' && cel.removeAttribute) {
        cel.removeAttribute('role');
        cel.removeAttribute('tabindex');
        cel.removeAttribute('aria-pressed');
      }
    }
  }

  // Remember a class the renderer toggled by hand, so the next broadcast does not see a stale card.
  function refreshHand(t) {
    if (t && t.cards) hand(t, t.cards, Object.assign({}, t.handOpts, { deal: false }));
  }

  var current = null;
  if (window.addEventListener) {
    window.addEventListener('resize', function () {
      if (!current || !current.root.isConnected) return;
      refreshHand(current);
      fitBar(current);
    });
  }

  window.CardTable = { mount: mount, order: order, seats: seats, play: play, flyIn: flyIn, keepFlying: keepFlying, pass: pass, status: status, me: me, turnText: turnText, hand: hand, refreshHand: refreshHand, setHtml: setHtml, art: art, esc: esc };
})();
