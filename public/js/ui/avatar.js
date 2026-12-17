// public/js/ui/avatar.js
// Illustrated avatars. One atlas, 6 columns x 4 rows of 192px cells: cells 1-20 are the player
// avatars a01-a20, cells 21-24 the robots b01-b04. The id travels in the same 1-4 character string
// that used to hold an emoji, so anything that is not a known id is shown as (escaped) text.
(function(root) {
  var SRC = '/assets/avatars/avatars.webp';
  var COLS = 6, ROWS = 4, CELL = 192;
  var ROBOT = '\u{1F916}';
  var PLAYERS = [], BOTS = ['b01', 'b02', 'b03', 'b04'];
  for (var i = 1; i <= 20; i++) PLAYERS.push('a' + (i < 10 ? '0' : '') + i);
  var CELLS = PLAYERS.concat(BOTS);

  var CSS =
    '.gn-av { position: relative; display: inline-flex; align-items: center; justify-content: center; flex: none; box-sizing: border-box;' +
    ' width: 1.4em; height: 1.4em; border-radius: 50%; overflow: hidden; vertical-align: middle; line-height: 1; background: #e9dcc3; color: #5b4a2c; }' +
    // Fills a round frame that already has a size (seat cards, table seats)
    '.gn-av.fill { width: 100%; height: 100%; }' +
    // Seen only until the atlas is there (or if it never comes)
    '.gn-av::before { content: attr(data-l); font-size: .8em; font-weight: 700; }' +
    '.gn-av::after { content: ""; position: absolute; inset: 0; background: url("' + SRC + '") no-repeat var(--av-x, 0) var(--av-y, 0) / ' + (COLS * 100) + '% ' + (ROWS * 100) + '%; }';

  var doc = root.document;
  if (doc && doc.head && doc.createElement) {
    var style = doc.createElement('style');
    style.id = 'gn-avatar-css';
    style.textContent = CSS;
    doc.head.appendChild(style);
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function(c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function isId(v) { return typeof v === 'string' && CELLS.indexOf(v) !== -1; }

  // who: a seat number, a name, or a player object {index, name}
  function botFor(who) {
    var key = who && typeof who === 'object' ? (who.index != null ? who.index : who.name) : who;
    if (typeof key === 'number' && isFinite(key)) return BOTS[Math.abs(Math.floor(key)) % BOTS.length];
    var s = String(key == null ? '' : key), h = 0;
    for (var k = 0; k < s.length; k++) h = (h * 31 + s.charCodeAt(k)) >>> 0;
    return BOTS[h % BOTS.length];
  }

  // The atlas id to draw for a stored avatar value, or null when it is plain text / an emoji
  function resolve(av, who) {
    if (av === ROBOT) return botFor(who);
    return isId(av) ? av : null;
  }

  function cellOf(id) {
    var n = CELLS.indexOf(id);
    return { col: n % COLS, row: Math.floor(n / COLS) };
  }

  function letterFor(id, who) {
    var name = who && typeof who === 'object' ? who.name : (typeof who === 'string' ? who : '');
    var first = Array.from(String(name || '').trim())[0];
    return first ? first.toUpperCase() : (id.charAt(0) === 'b' ? ROBOT : '\u{1F642}');
  }

  function html(av, cls, who) {
    var id = resolve(av, who);
    if (!id) return esc(av);
    var c = cellOf(id);
    return '<span class="gn-av' + (cls ? ' ' + esc(cls) : '') + '" data-av="' + id + '" data-l="' + esc(letterFor(id, who)) + '" aria-hidden="true" style="--av-x:' +
      (c.col * 100 / (COLS - 1)) + '%;--av-y:' + (c.row * 100 / (ROWS - 1)).toFixed(3) + '%"></span>';
  }

  // Put an avatar into an element, leaving the DOM alone when nothing changed
  function set(el, av, cls, who) {
    if (!el) return;
    var h = html(av, cls, who);
    if (el._gnAv === h) return;
    el._gnAv = h;
    el.innerHTML = h;
  }

  var img = null, ready = false, waiting = [];
  function load(onReady) {
    if (ready) return true;
    if (onReady && waiting.indexOf(onReady) === -1) waiting.push(onReady);
    if (!img && root.Image) {
      img = new root.Image();
      img.onload = function() {
        ready = true;
        waiting.splice(0).forEach(function(fn) { try { fn(); } catch (e) { console.warn('[avatar]', e); } });
      };
      img.src = SRC;
    }
    return false;
  }

  // Canvas version: draws the round avatar and returns true; returns false (nothing drawn) for
  // text avatars and while the atlas is loading (onReady then runs once it can be drawn).
  function draw(ctx, av, cx, cy, r, who, onReady) {
    var id = resolve(av, who);
    if (!id || !load(onReady)) return false;
    var c = cellOf(id);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, c.col * CELL, c.row * CELL, CELL, CELL, cx - r, cy - r, r * 2, r * 2);
    ctx.restore();
    return true;
  }

  root.AvatarUI = {
    SRC: SRC,
    html: html,
    set: set,
    draw: draw,
    isId: isId,
    list: function() { return PLAYERS.slice(); },
    random: function() { return PLAYERS[Math.floor(Math.random() * PLAYERS.length)]; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
