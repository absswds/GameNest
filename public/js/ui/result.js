'use strict';
// The result screen: what it says (from the renderer) and how the standings come in.
//
// Without a hook, the seat in state.winner won, everyone else lost, and -1 is a draw. A renderer adds what differs:
//   result(state, r)      not asked for a draw; returns any of
//       outcome  'win' | 'lose' | 'draw' for the seat r.me
//       sub      a line of text under the title      html    a table instead of that line
//       status   the line above the board            button  { text, hidden } for "play again"
//   resultNote(state, r)  how the game ended: added to the line under the title, also after a draw
//   resultKeepsFullscreen: true, or ownResult: true when the renderer draws its own result screen
window.ResultUI = (function() {
  var esc = window.escapeHtml;

  // What a renderer gets as `r`: who won, who is looking, and the parts the tables share
  function helpers(state, winner, me, players) {
    var t = window._t;
    var winners = Array.isArray(state && state.winners) ? state.winners : [winner];
    var r = {
      winner: winner, winners: winners, me: me, players: players || [], t: t, esc: esc,
      name: function(seat) { return window.getPlayerName(seat); },
      // Winners share the win; with `seats` given, everyone on top together is a draw
      outcome: function(seats) {
        if (seats && winners.length >= seats) return 'draw';
        return winners.indexOf(me) >= 0 ? 'win' : 'lose';
      },
      // The whole screen of a game decided by points: a shared win, the standings; everyone level is a draw
      points: function(totals, kScore) {
        var n = totals.length > 1 ? totals.length : 0; // alone at the table there is nobody to draw with
        return { outcome: r.outcome(n), html: r.tieLine('chd_result_tie', n) + r.rankTable('chd_tbl_rank', 'chd_tbl_player', kScore || 'chd_tbl_score', totals) };
      },
      tieLine: function(key, seats) {
        return winners.length > 1 && !(seats && winners.length >= seats) ? '<div class="res-camp">' + esc(t(key)) + '</div>' : '';
      },
      // The player cell of every table: avatar (a bigger one for whoever won) and name
      nameCell: function(seat, won, mark) {
        var p = r.players.find(function(q) { return q.index === seat; });
        return '<td class="pdk-name"><span class="res-who"><span class="res-ava' + (won ? ' is-won' : '') + '">' +
          AvatarUI.html((p && p.avatar) || (p && p.isBot ? '🤖' : '😊'), 'fill', p || seat) +
          '</span><span class="res-nm">' + esc(seat === me ? t('you') : r.name(seat)) + '</span>' + (won && mark ? mark : '') + '</span></td>';
      },
      // Rank | player | score, highest first
      rankTable: function(kRank, kPlayer, kScore, totals) {
        var scores = Array.isArray(totals) ? totals : Array.isArray(state.scores) ? state.scores : [];
        var order = scores.map(function(_, i) { return i; }).sort(function(a, b) { return (scores[b] || 0) - (scores[a] || 0) || a - b; });
        var h = '<div class="pdk-score-wrap"><table class="pdk-score"><thead><tr><th>' + t(kRank) + '</th><th class="pdk-name">' + t(kPlayer) + '</th><th class="pdk-num">' + t(kScore) + '</th></tr></thead><tbody>';
        order.forEach(function(i) {
          var rank = 1 + scores.filter(function(v) { return v > scores[i]; }).length;
          var top = winners.indexOf(i) >= 0;
          h += '<tr' + (i === me ? ' class="me"' : '') + '><td>' + (top ? '🏆' : rank) + '</td>' + r.nameCell(i, top) + '<td class="pdk-num pdk-total">' + (scores[i] || 0) + '</td></tr>';
        });
        return h + '</tbody></table></div>';
      }
    };
    return r;
  }

  // { outcome, sub, html, status, note, button } for the seat `me`
  function describe(renderer, state, winner, me, players) {
    var r = helpers(state, winner, me, players);
    var res = { outcome: winner === me ? 'win' : 'lose', sub: '', html: '', note: '' };
    if (winner === -1) {
      // Old Maid has a loser instead of a winner
      var hasLoser = state && typeof state.loser === 'number' && state.loser >= 0;
      res.outcome = !hasLoser ? 'draw' : state.loser !== me ? 'win' : 'lose';
      res.status = r.t('game_over'); // nobody else "won"
    } else if (state && renderer && renderer.result) {
      Object.assign(res, renderer.result(state, r));
    }
    if (state && renderer && renderer.resultNote) res.note = renderer.resultNote(state, r) || '';
    return res;
  }

  // 结算表里的总分从 0 滚到终值（保留 $、+ 这类前后缀）
  function countUpCell(td, delay) {
    var m = /^(\D*)(\d+)(.*)$/.exec(td.textContent);
    if (!m) return;
    var html = td.innerHTML, to = +m[2];
    td.style.minWidth = td.offsetWidth + 'px'; // the column keeps its final width while the digits grow
    td.textContent = m[1] + '0' + m[3];
    setTimeout(function() {
      var start = performance.now();
      (function step(now) {
        var t = Math.min(Math.max(now - start, 0) / 500, 1);
        if (t >= 1) { td.innerHTML = html; return; }
        td.textContent = m[1] + Math.round(to * (1 - Math.pow(1 - t, 3))) + m[3];
        requestAnimationFrame(step);
      })(start);
    }, delay);
  }

  // Standings come in from last place up to first; everyone who shares first lands together and glows.
  // Returns how long (ms) until the winners' rows are in place.
  function revealStandings(root) {
    var rows = Array.prototype.slice.call(root.querySelectorAll('tbody tr'));
    // The trophy marks the winners; someone whose old emoji avatar is a trophy does not count
    var isTop = function(tr) {
      var ava = tr.querySelector('.res-ava');
      return tr.textContent.replace(ava ? ava.textContent : '', '').indexOf('🏆') !== -1;
    };
    var top = rows.filter(isTop);
    var rest = rows.filter(function(tr) { return top.indexOf(tr) === -1; }).reverse();
    // Minigolf's "par" line is not a player: it stays put
    rest = rest.filter(function(tr) { return !(tr.firstElementChild && tr.firstElementChild.textContent === ''); });
    var step = rest.length ? Math.min(130, 780 / rest.length) : 0;
    var start = 160;
    function enter(tr, delay, winner) {
      if (typeof tr.animate !== 'function') return;
      tr.animate(
        [{ opacity: 0, transform: 'translateY(14px) scale(.96)' }, // never wider than the table, or it would scroll
          { opacity: 1, transform: winner ? 'translateY(-4px)' : 'translateY(-1px)', offset: 0.6 },
          { opacity: 1, transform: 'none' }],
        { duration: winner ? 420 : 280, delay: delay, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' }
      );
      if (winner) {
        Array.prototype.forEach.call(tr.children, function(td) {
          if (typeof td.animate !== 'function') return;
          var bg = getComputedStyle(td).backgroundColor;
          td.animate([{ backgroundColor: bg }, { backgroundColor: 'rgba(240,197,104,.6)', offset: 0.3 }, { backgroundColor: bg }],
            { duration: 900, delay: delay + 120, easing: 'ease-out' });
        });
      }
      var total = tr.querySelector('.pdk-total');
      if (total) countUpCell(total, delay + 80);
    }
    rest.forEach(function(tr, i) { enter(tr, start + i * step, false); });
    var topAt = start + rest.length * step + (rest.length && top.length ? 120 : 0);
    top.forEach(function(tr) { enter(tr, topAt, true); });
    return topAt + (rows.length ? 280 : 60);
  }

  return { describe: describe, revealStandings: revealStandings };
})();
