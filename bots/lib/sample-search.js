// bots/lib/sample-search.js — nightmare mode for card games: guess the hidden cards, play it out, repeat.
//
// Each round deals one "world" (a full state whose hidden cards are a random guess that fits what this
// seat can see), then plays every remaining candidate move in that same world to the end with the hard
// bots. Using one world for all candidates cancels most of the luck of the deal. The weaker half of the
// candidates is dropped as the evidence comes in, so the time goes to the moves that are close.
const { applyBotFallback } = require('../../games/lib/bot-fallback');

const MAX_PLIES = 2000;

function actorOf(game, s) {
  if (typeof game.getPendingActors === 'function') {
    const p = game.getPendingActors(s);
    if (p && p.length) return p[0];
  }
  return typeof game.getCurrentActor === 'function' ? game.getCurrentActor(s) : s.currentPlayer;
}

// Play `world` on until done(world). Returns false when it got stuck.
function playOut(game, bots, world, done) {
  for (let i = 0; i < MAX_PLIES; i++) {
    if (done(world)) return true;
    const a = actorOf(game, world);
    if (a === null || a === undefined || a < 0 || !bots[a]) return false;
    let err;
    try { err = game.handleMove(bots[a].getMove(world, a), world, a); } catch (e) { err = 'threw'; }
    if (err && applyBotFallback(game, world, a)) return false;
  }
  return false;
}

/*
 * opts:
 *   game      game module
 *   bots      one bot per seat for the play-outs (created once by the caller)
 *   me        this seat
 *   moves     candidate moves, the heuristic favourite FIRST (it wins ties and is the fallback)
 *   deal()    -> a fresh state this search may mutate, hidden cards filled in, _options.difficulty 'hard'
 *   done(s)   -> true when the hand is decided
 *   reward(s) -> number, higher is better for `me`
 *   budgetMs, maxWorlds
 * Returns { move, worlds, scores }.
 */
function sampleSearch(opts) {
  const { game, bots, me, deal, done, reward } = opts;
  const clock = () => performance.now();
  const end = clock() + (opts.budgetMs || 350);
  const maxWorlds = opts.maxWorlds || 600;
  let live = opts.moves.map((move, order) => ({ move, order, sum: 0, n: 0 }));
  const all = live;
  if (live.length < 2) return { move: live.length ? live[0].move : null, worlds: 0, scores: [] };
  const mean = (c) => (c.n ? c.sum / c.n : -Infinity);
  const rank = (a, b) => mean(b) - mean(a) || a.order - b.order;
  // The time is split evenly over the halvings, so every candidate gets a fair first look
  const stages = Math.max(1, Math.ceil(Math.log2(live.length)));
  const start = clock();
  let stage = 1, worlds = 0;
  while (worlds < maxWorlds && clock() < end) {
    const base = deal();
    const last = live.length - 1;
    for (let i = 0; i <= last; i++) {
      const c = live[i];
      const w = i === last ? base : structuredClone(base);
      let r = null;
      try {
        if (!game.handleMove(c.move, w, me) && playOut(game, bots, w, done)) r = reward(w);
      } catch (e) { r = null; }
      if (r === null) { c.bad = (c.bad || 0) + 1; continue; }
      c.sum += r; c.n++;
    }
    worlds++;
    const due = Math.max((clock() - start) / (end - start), worlds / maxWorlds) * stages;
    if (worlds >= 4 && due >= stage && live.length > 2) {
      live = live.slice().sort(rank).slice(0, Math.max(2, Math.ceil(live.length / 2)));
      stage++;
    }
  }
  const best = live.slice().sort(rank)[0];
  return {
    move: best.n ? best.move : opts.moves[0],
    worlds,
    scores: all.map((c) => ({ move: c.move, mean: mean(c), n: c.n, bad: c.bad || 0 })),
  };
}

// Deal `pool` (shuffled in place) into hands of the given sizes
function dealInto(pool, sizes) {
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
  }
  let at = 0;
  return sizes.map((n) => pool.slice(at, (at += n)));
}

module.exports = { sampleSearch, dealInto };
