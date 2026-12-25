// The languages the game can be shown in. Loaded after zh, en and their catalogs.
//
// Everything is written in Chinese and English; `__ACTIVE_LANG` is always one of these two and is what the
// renderers ask for. Any other language is a layer over one of them (`base`), chosen in `__UI_LANG`:
//  - a pack (js/lang/<file>.js) calls __addLang() and replaces the English texts it has; what it leaves out
//    stays English. Texts that live outside the packs (rules, demos, small labels) are looked up by their
//    English wording in the pack's `inline` table, see _pick().
//  - Traditional Chinese has no pack: zh-hant.js turns every Simplified text into Traditional.
// To add a language: a row here, public/js/lang/<file>.js and rules-<file>.js, lang/server-<id>.js.
// See .github/CONTRIBUTING.md.
(function() {
  var LANGS = [
    { id: 'zh', name: '简体中文', base: 'zh', html: 'zh-CN' },
    { id: 'zh-Hant', name: '繁體中文', base: 'zh', html: 'zh-Hant', file: 'zh-hant', match: /^zh-(hant|tw|hk|mo)/i },
    { id: 'en', name: 'English', base: 'en', html: 'en' },
    { id: 'ja', name: '日本語', base: 'en', html: 'ja', file: 'ja' },
    { id: 'ko', name: '한국어', base: 'en', html: 'ko', file: 'ko' },
    { id: 'es', name: 'Español', base: 'en', html: 'es', file: 'es' },
  ];

  function byId(id) {
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i].id === id) return LANGS[i];
    return null;
  }

  // First visit: the first language of the browser that we have. Many phones in China are set to English with
  // Chinese as the second language, so English only counts when there is no Chinese in the list.
  function guess() {
    var list = (typeof navigator !== 'undefined' && navigator.languages) || [];
    var chinese = null;
    var other = null;
    for (var i = 0; i < list.length; i++) {
      var tag = String(list[i]);
      if (/^zh/i.test(tag)) {
        chinese = chinese || (LANGS[1].match.test(tag) ? 'zh-Hant' : 'zh');
        continue;
      }
      var found = byId(tag.split('-')[0].toLowerCase());
      if (found && !other && !chinese) other = found.id;
    }
    if (other && other !== 'en') return other;
    return chinese || other || (list.length ? 'en' : 'zh');
  }

  function stored(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  // 'lang' holds the base language (the Android app and older versions read it), 'gn_ui_lang' the chosen one
  var base = stored('lang');
  var lang = byId(stored('gn_ui_lang'));
  if (lang && base && lang.base !== base) lang = null; // 'lang' was changed by an older version
  lang = lang || byId(base) || byId(guess());

  window.GN_LANGS = LANGS;
  window.__UI_LANG = lang.id;
  window.__ACTIVE_LANG = lang.base;
  window._switchLang = function(id) {
    var next = byId(id) || LANGS[0];
    localStorage.setItem('lang', next.base);
    localStorage.setItem('gn_ui_lang', next.id);
    window.location.reload();
  };

  var inline = {};
  // texts: { key: text }, games: { id: [name, subtitle, description] }, inline: { 'English text': text }
  window.__addLang = function(texts, games, inlineTexts) {
    var en = window.__LANG.en;
    var k;
    for (k in texts) en[k] = texts[k];
    for (k in inlineTexts) inline[k] = inlineTexts[k];
    if (!games) return;
    for (var id in en.catalog) {
      var g = en.catalog[id];
      var own = games[id];
      if (own) { g.name = own[0]; g.subtitle = own[1]; g.description = own[2]; }
      g.category = fromEn(g.category);
      g.tags = (g.tags || []).map(fromEn);
      g.players = pattern(g.players);
      g.duration = pattern(g.duration);
    }
  };
  function fromEn(s) { return inline[s] !== undefined ? inline[s] : s; }
  // '2-4 Players' is looked up as '%s Players'
  function pattern(s) {
    var n = /\d[\d\-–+]*/.exec(s || '');
    if (inline[s] !== undefined || !n) return fromEn(s);
    return fromEn(s.replace(n[0], '%s')).replace('%s', n[0]);
  }

  // Simplified -> Traditional, only when that is the chosen language
  var hant = null;
  function toHant(s) {
    if (!hant) {
      var d = window.__HANT;
      if (!d) return s;
      hant = { chars: {}, phrases: {} };
      var from = Array.from(d.from);
      var to = Array.from(d.to);
      for (var i = 0; i < from.length; i++) hant.chars[from[i]] = to[i];
      var p = d.phrases.split(' ');
      for (var k = 0; k < p.length; k += 2) hant.phrases[p[k]] = p[k + 1];
    }
    return String(s).replace(/[\u4e00-\u9fff]+/g, function(run) {
      var out = '';
      for (var at = 0; at < run.length;) {
        var hit = '';
        for (var n = Math.min(6, run.length - at); n > 1 && !hit; n--) {
          if (hant.phrases[run.substr(at, n)]) hit = run.substr(at, n);
        }
        out += hit ? hant.phrases[hit] : (hant.chars[run.charAt(at)] || run.charAt(at));
        at += hit ? hit.length : 1;
      }
      return out;
    });
  }
  function deep(v) {
    if (typeof v === 'string') return toHant(v);
    if (Array.isArray(v)) return v.map(deep);
    if (v && typeof v === 'object') { for (var k in v) v[k] = deep(v[k]); }
    return v;
  }
  var isHant = lang.id === 'zh-Hant';

  // One text written in both languages in the code: the right one, in the chosen language
  window._pick = function(zh, en) {
    if (window.__ACTIVE_LANG === 'en') return en === undefined || en === null || en === '' ? zh : fromEn(en);
    return isHant ? toHant(zh) : zh;
  };
  // The same for a whole table (rules of a game, texts of a demo)
  window._pickAll = function(zh, en) {
    if (window.__ACTIVE_LANG !== 'en' || en === undefined) return isHant ? deep(JSON.parse(JSON.stringify(zh))) : zh;
    if (lang.id === 'en') return en;
    return (function walk(v) {
      if (typeof v === 'string') return fromEn(v);
      if (Array.isArray(v)) return v.map(walk);
      if (v && typeof v === 'object') { var o = {}; for (var k in v) o[k] = walk(v[k]); return o; }
      return v;
    })(en);
  };
  // Words, questions and messages from the server come in Simplified Chinese
  window._fromServer = function(raw) { return isHant ? toHant(raw) : raw; };

  if (typeof document === 'undefined') return;
  if (document.documentElement) document.documentElement.lang = lang.html;
  window.__langReady = function() { if (isHant) deep(window.__LANG.zh); };
  // The game page (<script data-rules>) also gets the rules of the games
  var withRules = document.currentScript && document.currentScript.hasAttribute('data-rules');
  if (lang.file && document.write) {
    document.write('<script src="/js/lang/' + lang.file + '.js"><\/script>'
      + (withRules && lang.base === 'en' ? '<script src="/js/lang/rules-' + lang.file + '.js"><\/script>' : '')
      + '<script>window.__langReady()<\/script>');
  }
})();
