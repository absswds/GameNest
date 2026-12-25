// public/js/favorites.js
// Favorite game ids stored in localStorage under 'gn_favs' (JSON array of strings).
// Safe when storage is missing, disabled, or corrupted (e.g. private browsing).
(function(root) {
  var KEY = 'gn_favs';

  function ls() {
    try { return root.localStorage || null; } catch (e) { return null; }
  }

  function normalize(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    var seen = Object.create(null);
    for (var i = 0; i < list.length; i++) {
      var id = list[i];
      if (typeof id !== 'string' || !id || seen[id]) continue;
      seen[id] = true;
      out.push(id);
    }
    return out;
  }

  function parse(raw) {
    if (typeof raw !== 'string' || !raw) return [];
    try {
      return normalize(JSON.parse(raw));
    } catch (e) {
      return [];
    }
  }

  var api = {
    KEY: KEY,
    parse: parse,
    get: function() {
      var l = ls();
      if (!l) return [];
      try {
        return parse(l.getItem(KEY));
      } catch (e) {
        return [];
      }
    },
    set: function(ids) {
      var clean = normalize(ids);
      var l = ls();
      if (l) {
        try { l.setItem(KEY, JSON.stringify(clean)); } catch (e) {}
      }
      return clean;
    },
    has: function(id) {
      return typeof id === 'string' && id.length > 0 && api.get().indexOf(id) >= 0;
    },
    toggle: function(id) {
      if (typeof id !== 'string' || !id) return false;
      var list = api.get();
      var idx = list.indexOf(id);
      if (idx >= 0) {
        list.splice(idx, 1);
        api.set(list);
        return false;
      }
      list.push(id);
      api.set(list);
      return true;
    },
    // Returns games whose id is in favs, preserving the input order.
    filter: function(games, favs) {
      if (!Array.isArray(games)) return [];
      var ids = favs instanceof Set ? favs : new Set(normalize(Array.isArray(favs) ? favs : api.get()));
      return games.filter(function(g) { return g && ids.has(g.id); });
    }
  };

  root.GNFavs = api;
})(typeof window !== 'undefined' ? window : globalThis);
