// public/js/ui/night-board.js
// Tonight's score sheet: who won how many games in this room, whatever was played.
// Data comes from games/lib/night.js: { games, rows: [{name, avatar, bot, wins, played, index}], log: [{game, winners}] }.
(function() {
  var sheet = null;

  var esc = window.escapeHtml;

  // Rows sharing a win count share the place
  function places(rows) {
    return rows.map(function(r) { return 1 + rows.filter(function(o) { return o.wins > r.wins; }).length; });
  }

  function rowsHtml(night, me, limit) {
    var place = places(night.rows);
    return night.rows.slice(0, limit || night.rows.length).map(function(r, i) {
      var first = place[i] === 1 && r.wins > 0;
      return '<li class="nb-row' + (first ? ' is-first' : '') + (r.index === me ? ' is-me' : '') + (r.index < 0 ? ' is-gone' : '') + '">' +
        '<span class="nb-place">' + place[i] + '</span>' +
        '<span class="nb-av">' + AvatarUI.html(r.avatar || (r.bot ? '🤖' : '😊'), 'fill', { name: r.name, isBot: r.bot, index: r.index }) + '</span>' +
        '<span class="nb-name">' + esc(r.name) + '</span>' +
        '<span class="nb-wins"><b>' + r.wins + '</b> ' + esc(_t('nb_wins')) + '<i> / ' + r.played + '</i></span></li>';
    }).join('');
  }

  function logHtml(night) {
    return night.log.map(function(g) {
      var info = window.gameCatalog && window.gameCatalog.byId(g.game);
      return '<li><span>' + esc(info ? info.name : g.game) + '</span><span class="nb-log-win">' +
        esc(g.winners.length ? '🏆 ' + g.winners.join(_t('list_sep')) : _t('draw')) + '</span></li>';
    }).join('');
  }

  window.NightBoard = {
    // The short version inside the waiting room; nothing until a game has been finished
    paint: function(box, night, me) {
      if (!box) return;
      var html = !night ? '' : '<button type="button" class="nb-card" aria-haspopup="dialog"><span class="nb-head"><strong>' + esc(_t('nb_title')) + '</strong><span>' +
        esc(_t('nb_games').replace('%s', night.games)) + ' ›</span></span><ol class="nb-list">' + rowsHtml(night, me, 4) + '</ol></button>';
      if (box._html === html) return;
      box._html = html;
      box.innerHTML = html;
      box.style.display = html ? '' : 'none';
    },
    open: function(night, me, onReset) {
      if (!window.GNUI || !window.GNUI.sheet) return;
      if (!sheet) sheet = window.GNUI.sheet({ id: 'nightBoard', title: _t('nb_title'), desktopDialog: true });
      var box = document.createElement('div');
      box.className = 'nb-full';
      if (!night) box.innerHTML = '<p class="nb-empty">' + esc(_t('nb_empty')) + '</p>';
      else {
        box.innerHTML = '<ol class="nb-list">' + rowsHtml(night, me) + '</ol><h3>' + esc(_t('nb_log')) + '</h3><ul class="nb-log">' + logHtml(night) + '</ul>';
        if (onReset) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn btn-outline btn-sm nb-reset';
          b.textContent = _t('nb_reset');
          b.addEventListener('click', function() {
            if (b.dataset.sure) { sheet.close(); onReset(); return; }
            b.dataset.sure = '1';
            b.textContent = _t('nb_reset_sure');
          });
          box.appendChild(b);
        }
      }
      sheet.setContent(box);
      sheet.open();
    },
    // One line for the result page: "Tonight: Sam 3 · Bo 2"
    line: function(night) {
      if (!night || night.games < 2) return '';
      return _t('nb_line').replace('%s', night.rows.slice(0, 4).map(function(r) { return r.name + ' ' + r.wins; }).join(' · '));
    },
    rowsHtml: rowsHtml,
    places: places
  };
})();
