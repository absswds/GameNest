// public/js/ui/game-picker.js
// "What do we play next?" sheet of a room. The host's tap changes the game, everyone else's tap is
// a vote. GamePicker.open({ current, humans, host, votes, onPick(game) }), GamePicker.update({...}).
(function() {
  var sheet = null, cfg = {}, query = '', category = '', armed = null;

  var esc = window.escapeHtml;

  // Most wanted first, then the ones everybody fits in; games too small for the room go last.
  function sorted(list, votes, humans, current) {
    function n(g) { return (votes[g.id] || []).length; }
    function rank(g) { return g.id === current ? 1 : g.maxPlayers < humans ? 2 : 0; }
    return list.map(function(g, i) { return { g: g, i: i }; }).sort(function(a, b) {
      return rank(a.g) - rank(b.g) || n(b.g) - n(a.g) || a.i - b.i;
    }).map(function(x) { return x.g; });
  }

  function found(g) {
    if (category && g.category !== category) return false;
    if (!query) return true;
    var hay = [g.id, g.name, window.gameCatalog.pinyin(g.id), g.subtitle, (g.tags || []).join(' ')].join(' ').toLowerCase();
    return query.split(/\s+/).every(function(q) { return hay.indexOf(q) >= 0; });
  }

  function cardHtml(g) {
    var names = (cfg.votes || {})[g.id] || [];
    var small = g.maxPlayers < cfg.humans;
    var isCurrent = g.id === cfg.current;
    var mine = !cfg.host && cfg.myName && names.indexOf(cfg.myName) >= 0;
    return '<button type="button" class="gp-card' + (small ? ' is-small' : '') + (mine ? ' is-mine' : '') + (armed === g.id ? ' is-armed' : '') + '"' +
      ' data-game="' + esc(g.id) + '"' + (small || isCurrent ? ' disabled' : '') + '>' +
      '<span class="gp-cover">' + (g.cover ? '<img src="' + esc(g.cover.replace('/game-covers/', '/game-covers/s/')) + '" alt="" loading="lazy" width="150" height="100">' : '') +
      (names.length ? '<span class="gp-votes">' + names.length + '</span>' : '') + '</span>' +
      '<span class="gp-name">' + esc(g.name) + '</span>' +
      '<span class="gp-sub">' + esc(isCurrent ? _t('gp_current') : small ? _t('gp_too_small') : armed === g.id ? _t('gp_tap_again') : names.length ? names.join(_t('list_sep')) : g.players) + '</span>' +
      '</button>';
  }

  function paintGrid() {
    var grid = sheet && sheet.el.querySelector('.gp-grid');
    if (!grid) return;
    var list = sorted(window.gameCatalog.list().filter(found), cfg.votes || {}, cfg.humans || 1, cfg.current);
    var html = list.length ? list.map(cardHtml).join('') : '<p class="gp-none">' + esc(_t('gp_none')) + '</p>';
    if (grid._html !== html) { grid.innerHTML = html; grid._html = html; }
  }

  function build() {
    var box = document.createElement('div');
    box.className = 'gp-box';
    box.innerHTML = '<p class="gp-hint"></p><input type="search" class="gp-search" autocomplete="off" enterkeyhint="search">' +
      '<div class="gp-cats" role="group"></div><div class="gp-grid"></div>';
    box.querySelector('.gp-hint').textContent = _t(cfg.host ? 'gp_hint_host' : 'gp_hint_vote');
    var input = box.querySelector('.gp-search');
    input.placeholder = _t('gp_search');
    input.setAttribute('aria-label', _t('gp_search'));
    input.addEventListener('input', function() { query = input.value.trim().toLowerCase(); paintGrid(); });
    var cats = box.querySelector('.gp-cats');
    [''].concat(window.gameCatalog.categories()).forEach(function(c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'gp-cat' + (c === category ? ' is-on' : '');
      b.setAttribute('aria-pressed', c === category ? 'true' : 'false');
      b.textContent = c || _t('gp_all');
      b.addEventListener('click', function() {
        category = c;
        cats.querySelectorAll('.gp-cat').forEach(function(x) {
          x.classList.toggle('is-on', x === b);
          x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
        });
        paintGrid();
      });
      cats.appendChild(b);
    });
    box.querySelector('.gp-grid').addEventListener('click', function(e) {
      var card = e.target.closest('.gp-card');
      if (!card || card.disabled) return;
      var id = card.dataset.game;
      // Everybody moves with the host, so the first tap only asks for a second one
      if (cfg.host && armed !== id) { armed = id; paintGrid(); return; }
      armed = null;
      if (cfg.host) sheet.close();
      cfg.onPick(id);
    });
    sheet.setContent(box);
    paintGrid();
  }

  window.GamePicker = {
    open: function(options) {
      if (!window.GNUI || !window.GNUI.sheet) return;
      cfg = options;
      query = ''; category = ''; armed = null;
      if (!sheet) sheet = window.GNUI.sheet({ id: 'gamePicker', title: '', desktopDialog: true });
      sheet.el.querySelector('.ui-sheet-title').textContent = _t(cfg.host ? 'gp_title_host' : 'gp_title_vote');
      build();
      sheet.open();
    },
    update: function(options) {
      Object.keys(options).forEach(function(k) { cfg[k] = options[k]; });
      if (sheet && sheet.isOpen()) paintGrid();
    },
    close: function() { if (sheet && sheet.isOpen()) sheet.close(); },
    sorted: sorted
  };
})();
