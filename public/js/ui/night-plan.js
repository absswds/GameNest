// public/js/ui/night-plan.js
// A games night: say how many you are and how long you have, get a list of games, play them one after
// the other in the same room. The server keeps the plan (games/lib/night-plan.js):
// { steps: [{game, winners, skipped}], at, over, champions: [{name, avatar, wins}] }.
(function() {
  var esc = window.escapeHtml;
  var MAX = 8;
  // Games without an end of their own, or over in a minute, are left to the "change game" sheet
  var LEFT_OUT = ['truthdare', 'texas', 'tictactoe'];
  var planner = null, champion = null;

  function minutesOf(g) { return parseInt(String(g.duration).replace(/\D+/, ''), 10) || 10; }
  function minPeople(g) { return parseInt(g.players, 10) || 2; }
  function total(list) { return list.reduce(function(sum, g) { return sum + minutesOf(g); }, 0); }
  function info(id) { return window.gameCatalog.byId(id) || { id: id, name: id }; }

  function pool(all, people) {
    return all.filter(function(g) { return LEFT_OUT.indexOf(g.id) < 0 && minPeople(g) <= people && g.maxPlayers >= people; });
  }

  // The next game for a list: not on it yet, short enough, and of a kind that was not just played
  function pick(from, list, left, slots, rnd) {
    var last = list.length ? list[list.length - 1].category : '';
    var free = from.filter(function(g) { return list.indexOf(g) < 0 && minutesOf(g) <= left; });
    var best = null, bestScore = Infinity;
    free.forEach(function(g) {
      var same = list.filter(function(x) { return x.category === g.category; }).length;
      var score = rnd() * 3 + same * 1.5 + (g.category === last ? 3 : 0);
      if (!list.length && minutesOf(g) > 10) score += 4;           // warm up with something short
      if (minutesOf(g) * slots < left) score += 3;                 // too short to fill the evening
      if (score < bestScore) { bestScore = score; best = g; }
    });
    return best;
  }

  function suggest(all, people, minutes, rnd) {
    rnd = rnd || Math.random;
    // Several short games in a row can use up the MAX places long before the time is over: then draw again
    var from = pool(all, people), best = [];
    for (var tries = 0; tries < 5 && total(best) < minutes * 0.85; tries++) {
      var list = [], g;
      while (list.length < MAX && (g = pick(from, list, minutes - total(list), MAX - list.length, rnd))) list.push(g);
      if (!best.length || total(list) > total(best)) best = list;
    }
    return best;
  }

  function thumb(g) {
    return '<span class="np-thumb">' + (g.cover ? '<img src="' + esc(g.cover.replace('/game-covers/', '/game-covers/s/')) + '" alt="" width="60" height="40">' : '') + '</span>';
  }

  function fill(key) {
    var args = arguments, i = 1;
    return _t(key).replace(/%s/g, function() { return args[i++]; });
  }

  // Ready-made evenings, warm-up first. Who and how long they are for follows from their games.
  // Names: np_set_<id> in the lang files.
  var SETS = [
    { id: 'duel', games: ['airhockey', 'gomoku', 'pool', 'battleship'] },
    { id: 'boards', games: ['connect4', 'jungle', 'reversi', 'chinesechess'] },
    { id: 'three', games: ['paodekuai', 'uno', 'doudizhu', 'liarsbar'] },
    { id: 'cards', games: ['bigtwo', 'hearts', 'guandan'] },
    { id: 'cosy', games: ['snakebattle', 'uno', 'suikabattle', 'flightchess', 'minigolf'] },
    { id: 'brains', games: ['twentyfour', '2048', 'wallrace', 'rummikub', 'davinci'] },
    { id: 'long', games: ['quizrace', 'minigolf', 'rummikub', 'monopoly', 'mahjong-sichuan'] },
    { id: 'quick', games: ['reflexparty', 'snakebattle', 'quizrace', 'bubblegulp', 'twentyfour'] },
    { id: 'laugh', games: ['reflexparty', 'uno', 'minigolf', 'liarsdice', 'exploding-kittens'] },
    { id: 'bluff', games: ['liarsdice', 'oldmaid', 'liarsbar', 'exploding-kittens'] },
    { id: 'party', games: ['reflexparty', 'drawguess', 'undercover', 'codewords'] },
    { id: 'crowd', games: ['numberbomb', 'charades', 'undercover', 'codewords'] },
    { id: 'spies', games: ['undercover', 'mole', 'werewolf'] },
    { id: 'big', games: ['charades', 'turtlesoup', 'werewolf'] }
  ];

  // [{ id, games, from, to (people), total, low, high (minutes) }] for this many people, the closest in time first
  function sets(all, people, minutes) {
    return SETS.map(function(set) {
      var games = set.games.map(function(id) { return all.filter(function(g) { return g.id === id; })[0]; }).filter(Boolean);
      var sum = total(games);
      return { id: set.id, games: games, total: sum, low: Math.floor(sum * 0.85 / 5) * 5, high: Math.ceil(sum * 1.2 / 5) * 5,
        from: Math.max.apply(null, games.map(minPeople)), to: Math.min.apply(null, games.map(function(g) { return g.maxPlayers; })) };
    }).filter(function(set) { return set.games.length && set.from <= people && set.to >= people; })
      .sort(function(a, b) { return Math.abs(a.total - minutes) - Math.abs(b.total - minutes); });
  }

  // What could stand in for list[i]: two of the same kind, then kinds the evening does not have yet,
  // each about as long as the one that goes. [{ game, why: 'same' | 'fresh' | 'time' }]
  function alternatives(all, people, list, i) {
    var old = list[i], kinds = list.filter(function(g, k) { return k !== i; }).map(function(g) { return g.category; });
    function gap(g) { return Math.abs(minutesOf(g) - minutesOf(old)); }
    var rest = pool(all, people).filter(function(g) { return list.indexOf(g) < 0; })
      .map(function(g) { return { game: g, why: g.category === old.category ? 'same' : kinds.indexOf(g.category) < 0 ? 'fresh' : 'time' }; })
      .sort(function(a, b) { return gap(a.game) - gap(b.game); });
    var out = [];
    function take(why, n) {
      rest.forEach(function(x) { if (n > 0 && out.length < 5 && out.indexOf(x) < 0 && (!why || x.why === why)) { out.push(x); n--; } });
    }
    take('same', 2); take('fresh', 2); take('', 5);
    return out;
  }

  function range(a, b) { return a === b ? String(a) : a + '–' + b; }

  // cfg: { people, least (people already here), resets (a score sheet is running), onStart(gameIds) }
  function open(cfg) {
    if (!window.GNUI || !window.GNUI.sheet) return;
    var all = window.gameCatalog.list();
    var least = Math.max(1, cfg.least || 1);
    var people = Math.min(12, Math.max(2, least, cfg.people || 2)), minutes = 60, list = [];
    var own = false;      // the list was changed by hand: other numbers must not throw it away
    var swapping = -1;    // the row whose alternatives are open
    var picking = false;  // the "tick several games" page is open
    if (!planner) planner = window.GNUI.sheet({ id: 'nightPlanner', title: _t('np_title'), desktopDialog: true });
    var box = document.createElement('div');
    box.className = 'np-box';
    box.innerHTML = '<div class="np-plan"><p class="np-hint">' + esc(_t('np_hint')) + '</p>' +
      '<div class="np-field"><span>' + esc(_t('np_people')) + '</span><span class="np-step">' +
      '<button type="button" data-do="less" aria-label="' + esc(_t('np_less')) + '">−</button><b aria-live="polite"></b>' +
      '<button type="button" data-do="more" aria-label="' + esc(_t('np_more')) + '">+</button></span></div>' +
      '<div class="np-field np-time"><span>' + esc(_t('np_time')) + '</span></div>' +
      '<h3>' + esc(_t('np_sets')) + '</h3><div class="np-sets"></div>' +
      '<div class="np-foot"><span class="np-sum" aria-live="polite"></span>' +
      '<button type="button" class="np-link" data-do="pick">' + esc(_t('np_add')) + '</button>' +
      '<button type="button" class="np-link" data-do="all">' + esc(_t('np_shuffle')) + '</button></div><ol class="np-games"></ol>' +
      (cfg.resets ? '<p class="np-hint">' + esc(_t('np_resets')) + '</p>' : '') + '</div>' +
      '<div class="np-pick" hidden><p class="np-hint"></p><div class="gp-grid"></div></div>' +
      '<button type="button" class="btn np-go" data-do="go"></button>';
    box.querySelector('.np-time').appendChild(window.GNUI.segmented({
      options: [30, 60, 90, 120].map(function(m) { return { value: m, label: String(m) }; }),
      value: minutes, label: _t('np_time'), onChange: function(m) { minutes = m; refit(); }
    }));

    function fits(g) { return minPeople(g) <= people && g.maxPlayers >= people; }
    // Other numbers: a fresh proposal, or the host's own list with what no longer fits taken out
    function refit() {
      swapping = -1;
      if (own) list = list.filter(fits);
      if (!own || !list.length) {
        var best = sets(all, people, minutes)[0];
        own = false;
        list = best && Math.abs(best.total - minutes) <= 15 ? best.games.slice() : suggest(all, people, minutes);
      }
      paint();
      box.querySelector('.np-sets').scrollLeft = 0;
    }
    function put(sel, html) {
      var n = box.querySelector(sel);
      if (n._html !== html) { n.innerHTML = html; n._html = html; }
    }
    function sameAs(games) { return games.length === list.length && games.every(function(g, i) { return g === list[i]; }); }
    function altHtml(i) {
      var alts = alternatives(all, people, list, i);
      return '<li class="np-alts"><span>' + esc(_t(alts.length ? 'np_alts' : 'np_no_more')) + '</span>' + alts.map(function(a) {
        return '<button type="button" data-into="' + esc(a.game.id) + '">' + thumb(a.game) + '<span class="np-name"><b>' + esc(a.game.name) + '</b><small>' +
          esc(_t('np_why_' + a.why) + ' · ' + a.game.duration) + '</small></span></button>';
      }).join('') + '</li>';
    }
    function paint() {
      box.querySelector('.np-plan').hidden = picking;
      box.querySelector('.np-pick').hidden = !picking;
      var go = box.querySelector('.np-go');
      if (picking) {
        box.querySelector('.np-pick .np-hint').textContent = fill('np_pick_hint', people, MAX);
        put('.gp-grid', all.filter(fits).map(function(g) {
          var on = list.indexOf(g) >= 0;
          return '<button type="button" class="gp-card' + (on ? ' is-mine' : '') + '" data-pick="' + esc(g.id) + '" aria-pressed="' + on + '"' + (!on && list.length >= MAX ? ' disabled' : '') + '>' +
            '<span class="gp-cover">' + (g.cover ? '<img src="' + esc(g.cover.replace('/game-covers/', '/game-covers/s/')) + '" alt="" loading="lazy" width="150" height="100">' : '') +
            (on ? '<span class="gp-votes">' + (list.indexOf(g) + 1) + '</span>' : '') + '</span>' +
            '<span class="gp-name">' + esc(g.name) + '</span><span class="gp-sub">' + esc(g.duration) + '</span></button>';
        }).join(''));
        go.disabled = false;
        go.textContent = fill('np_picked', list.length, total(list));
        return;
      }
      box.querySelector('.np-step b').textContent = people;
      box.querySelector('[data-do="less"]').disabled = people <= Math.max(2, least);
      box.querySelector('[data-do="more"]').disabled = people >= 12;
      put('.np-sets', sets(all, people, minutes).map(function(set) {
        return '<button type="button" data-set="' + set.id + '" aria-pressed="' + sameAs(set.games) + '"><b>' + esc(_t('np_set_' + set.id)) + '</b>' +
          '<span>' + esc(fill('np_set_range', range(set.from, set.to), range(set.low, set.high))) + '</span>' +
          '<small>' + esc(set.games.map(function(g) { return g.name; }).join(_t('list_sep'))) + '</small></button>';
      }).join(''));
      put('.np-games', list.map(function(g, i) {
        return '<li>' + thumb(g) + '<span class="np-name"><b>' + esc(g.name) + '</b><small>' + esc(g.players + ' · ' + g.duration) + '</small></span>' +
          '<button type="button" class="np-icon" data-swap="' + i + '" aria-expanded="' + (i === swapping) + '" aria-label="' + esc(fill('np_swap', g.name)) + '">⇄</button>' +
          '<button type="button" class="np-icon" data-drop="' + i + '" aria-label="' + esc(fill('np_drop', g.name)) + '">✕</button></li>' + (i === swapping ? altHtml(i) : '');
      }).join('') || '<li class="np-none">' + esc(_t('np_none')) + '</li>');
      box.querySelector('.np-sum').textContent = list.length ? fill('np_sum', list.length, total(list)) : '';
      go.disabled = !list.length;
      go.textContent = list.length ? fill('np_go', list[0].name) : _t('np_go_none');
    }
    box.addEventListener('click', function(e) {
      var b = e.target.closest('button');
      if (!b || b.disabled) return;
      var d = b.dataset, i;
      if (d.set) {
        list = sets(all, people, minutes).filter(function(x) { return x.id === d.set; })[0].games.slice();
        own = true; swapping = -1;
        paint();
        focus('[data-set="' + d.set + '"]');
      } else if (d.swap !== undefined) {
        swapping = swapping === +d.swap ? -1 : +d.swap;
        paint();
        focus('[data-swap="' + d.swap + '"]');
        var alts = box.querySelector('.np-alts');
        if (alts && alts.scrollIntoView) alts.scrollIntoView({ block: 'nearest' });
      } else if (d.into) {
        i = swapping;
        list[i] = all.filter(function(g) { return g.id === d.into; })[0];
        own = true; swapping = -1;
        paint();
        focus('[data-swap="' + i + '"]');
      } else if (d.drop !== undefined) {
        list.splice(+d.drop, 1);
        own = true; swapping = -1;
        paint();
        focus('[data-drop="' + Math.min(+d.drop, list.length - 1) + '"]');
      } else if (d.pick) {
        var g = all.filter(function(x) { return x.id === d.pick; })[0];
        i = list.indexOf(g);
        if (i >= 0) list.splice(i, 1); else list.push(g);
        own = true;
        paint();
        focus('[data-pick="' + d.pick + '"]');
      } else if (d.do === 'less' || d.do === 'more') { people += d.do === 'more' ? 1 : -1; refit(); }
      else if (d.do === 'all') { own = false; swapping = -1; list = suggest(all, people, minutes); paint(); }
      else if (d.do === 'pick') { picking = true; swapping = -1; paint(); top(); }
      else if (d.do === 'go' && picking) { picking = false; paint(); top(); }
      else if (d.do === 'go') { planner.close(); cfg.onStart(list.map(function(x) { return x.id; })); }
    });
    function focus(sel) { var n = box.querySelector(sel); if (n) n.focus({ preventScroll: true }); }
    function top() { if (box.parentNode) box.parentNode.scrollTop = 0; }
    refit();
    planner.setContent(box);
    planner.open();
  }

  // The game that comes next, or null when this is the last one that has room for `people`
  function next(plan, people) {
    var left = plan && !plan.over ? plan.steps.slice(plan.at + 1).map(function(s) { return info(s.game); }) : [];
    return left.filter(function(g) { return !(g.maxPlayers < people); })[0] || null;
  }
  function done(plan) { return !!(plan && !plan.over && plan.steps[plan.at].winners); }

  function stepsHtml(plan) {
    return plan.steps.map(function(s, i) {
      var g = info(s.game), now = i === plan.at && !plan.over;
      var sub = s.winners ? (s.winners.length ? '🏆 ' + s.winners.join(_t('list_sep')) : _t('draw'))
        : s.skipped || i < plan.at || plan.over ? _t('np_skipped') : now ? _t('np_now') : g.duration;
      return '<li class="' + (now ? 'is-now' : i <= plan.at || plan.over ? 'is-done' : '') + '"' + (now ? ' aria-current="step"' : '') + '>' + thumb(g) +
        '<span class="np-name"><b>' + esc(g.name) + '</b><small>' + esc(sub) + '</small></span></li>';
    }).join('');
  }

  // The card in the waiting room. o: { host, next (from next()), onPlan, onNext, onStop, onChampion }
  function paint(box, plan, o) {
    if (!box) return;
    var nx = o.next, html;
    if (!plan) {
      html = !o.host ? '' : '<button type="button" class="np-invite" data-do="plan"><b>' + esc(_t('np_title')) + '</b><span>' + esc(_t('np_invite')) + ' ›</span></button>';
    } else {
      html = '<div class="np-card"><div class="np-head"><strong>' + esc(_t('np_title')) + '</strong><span>' + (plan.at + 1) + ' / ' + plan.steps.length + '</span></div>' +
        '<ol class="np-games">' + stepsHtml(plan) + '</ol>';
      if (plan.over) html += '<button type="button" class="np-link" data-do="champion">' + esc(_t('np_see_champion')) + '</button>';
      else if (o.host) html += '<button type="button" class="btn btn-outline btn-sm" data-do="next">' + esc(nextText(plan, nx)) + '</button>';
      if (o.host) html += '<button type="button" class="np-link" data-do="' + (plan.over ? 'plan' : 'stop') + '">' + esc(_t(plan.over ? 'np_again' : 'np_stop')) + '</button>';
      html += '</div>';
    }
    box.style.display = html ? '' : 'none';
    box.onclick = function(e) {
      var b = e.target.closest('[data-do]');
      if (!b) return;
      var what = b.dataset.do;
      if (what === 'stop' && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = _t('np_stop_sure'); return; }
      ({ plan: o.onPlan, next: o.onNext, stop: o.onStop, champion: o.onChampion })[what]();
    };
    if (box._html === html) return;
    box._html = html;
    box.innerHTML = html;
  }

  function nextText(plan, nx) {
    if (!nx) return _t(done(plan) ? 'np_finish' : 'np_finish_now');
    return fill(done(plan) ? 'np_next' : 'np_skip_to', nx.name);
  }

  function showChampion(plan, night, me) {
    if (!plan || !plan.over || !window.GNUI) return;
    if (!champion) champion = window.GNUI.sheet({ id: 'nightChampion', title: _t('np_champion'), desktopDialog: true });
    var box = document.createElement('div');
    box.className = 'np-champ';
    var c = plan.champions;
    box.innerHTML = (c.length ? '<div class="np-crowned">' + c.map(function(p) {
      return '<span class="np-winner"><i aria-hidden="true">👑</i><span class="np-face">' + AvatarUI.html(p.avatar || '😊', 'fill', { name: p.name }) + '</span><b>' + esc(p.name) + '</b></span>';
    }).join('') + '</div><p>' + esc(fill(c.length > 1 ? 'np_champions_line' : 'np_champion_line', c[0].wins)) + '</p>' : '<p>' + esc(_t('np_no_champion')) + '</p>') +
      (night ? '<ol class="nb-list">' + window.NightBoard.rowsHtml(night, me) + '</ol>' : '');
    champion.setContent(box);
    champion.open();
    if (c.length && window.Motion && Motion.confetti) Motion.confetti();
  }

  window.NightPlan = { suggest: suggest, sets: sets, alternatives: alternatives, SETS: SETS, open: open, paint: paint, next: next, nextText: nextText, done: done, showChampion: showChampion, minPeople: minPeople, minutesOf: minutesOf, MAX: MAX };
})();
