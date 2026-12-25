// public/js/ui/lang-picker.js
// The language button of the lobby: a sheet with every language in its own name (table: js/lang/langs.js).
// Choosing another one reloads the page in it.
(function() {
  var btn = document.getElementById('langSwitchBtn');
  if (!btn || !window.GN_LANGS) return;
  var sheet = null;

  btn.addEventListener('click', function() {
    if (!sheet) {
      var list = document.createElement('div');
      list.className = 'ui-sheet-menu lang-list';
      window.GN_LANGS.forEach(function(l) {
        var on = l.id === window.__UI_LANG;
        var item = document.createElement('button');
        item.type = 'button';
        item.className = 'ui-sheet-item' + (on ? ' is-on' : '');
        item.lang = l.html;
        item.textContent = l.name;
        item.setAttribute('aria-pressed', on ? 'true' : 'false');
        item.addEventListener('click', function() {
          if (on) sheet.close();
          else window._switchLang(l.id);
        });
        list.appendChild(item);
      });
      sheet = window.GNUI.sheet({ id: 'langPicker', desktopDialog: true, title: window._t('lang_toggle_label'), content: list });
    }
    sheet.open();
  });
})();
