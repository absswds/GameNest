// bots/wallrace.js — short alpha-beta over "whose way to the goal is shorter"
const { botName } = require('./lib/bot-name');
const { pickFor, getDifficulty } = require('./lib/difficulty');
const core = require('../public/js/wallrace-core');
const { N } = core;

exports.name = 'wallrace';
// No nightmare: a 350 ms deepening search beat hard only 57.5% (n=40)

// bot-tier-eval --dup (2026-12-22): hard vs normal 69%, normal vs easy 100%, hard vs easy 100% (n=80)
const PICK = { temp: { easy: 11, normal: 3 }, maxLoss: { easy: 44, normal: 12 } };
const WIN = 100000;
const WALL = 2.5; // what a wall in hand is worth, in tenths of a step

// p: { open, pawns, goals, left, walls }. Good for `me`: a short way of its own, long ones for the
// others (the closest rival counts most), walls in hand.
function evaluate(p, me, toMove) {
  const n = p.pawns.length;
  const mine = core.distance(p.open, p.pawns[me], p.goals[me]);
  let rival = 99, sum = 0, rivalWalls = 0;
  for (let i = 0; i < n; i++) {
    if (i === me) continue;
    const d = core.distance(p.open, p.pawns[i], p.goals[i]);
    if (d < rival) rival = d;
    sum += d;
    rivalWalls += p.left[i];
  }
  let s = 10 * (rival - mine) + (n > 2 ? sum - rival : 0) + WALL * (p.left[me] - rivalWalls / (n - 1));
  s += toMove === me ? 5 : -5;
  // Nobody can build any more: the race is decided by counting
  if (n === 2 && !p.left[0] && !p.left[1]) s += mine - (toMove === me ? 1 : 0) < rival ? 200 : -200;
  if (mine <= 1 && toMove === me) s += 400;
  return s;
}

// Walls worth a look: across the shortest ways of the rivals, and next to walls that already stand
function wallMoves(p, seat, wide) {
  if (p.left[seat] <= 0) return [];
  const seen = new Set(), out = [];
  const add = (r, c, d) => {
    const k = r + ',' + c + d;
    if (seen.has(k)) return;
    seen.add(k);
    const w = { r, c, d };
    if (core.validWall(w) && core.wallFits(p.walls, w)) out.push(w);
  };
  for (let i = 0; i < p.pawns.length; i++) {
    if (i === seat) continue;
    const way = core.path(p.open, p.pawns[i], p.goals[i]);
    if (!way) continue;
    for (let k = 0; k + 1 < way.length && k < (wide ? 9 : 4); k++) {
      const a = Math.min(way[k], way[k + 1]), b = Math.max(way[k], way[k + 1]);
      const r = (a / N) | 0, c = a % N;
      if (b - a === N) { add(r, c, 'h'); add(r, c - 1, 'h'); } else { add(r, c, 'v'); add(r - 1, c, 'v'); }
    }
  }
  if (wide) {
    for (const w of p.walls) {
      if (w.d === 'h') { add(w.r, w.c + 2, 'h'); add(w.r, w.c - 2, 'h'); } else { add(w.r + 2, w.c, 'v'); add(w.r - 2, w.c, 'v'); }
      for (const [dr, dc] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) add(w.r + dr, w.c + dc, w.d === 'h' ? 'v' : 'h');
    }
  }
  return out;
}

const allReach = (p) => p.pawns.every((c, i) => core.distance(p.open, c, p.goals[i]) >= 0);

// Calls fn(move) with the move made on p; undoes it afterwards
function withMove(p, seat, m, fn) {
  if (m.type === 'move') {
    const from = p.pawns[seat];
    p.pawns[seat] = m.to;
    const s = fn();
    p.pawns[seat] = from;
    return s;
  }
  core.setWall(p.open, m);
  if (!allReach(p)) { undoWall(p, m); return null; }
  p.walls.push(m); p.left[seat]--;
  const s = fn();
  p.walls.pop(); p.left[seat]++;
  undoWall(p, m);
  return s;
}
// A neighbouring wall never shares an edge with this one, so opening its two edges is safe
function undoWall(p, m) { core.setWall(p.open, m, false); }

function movesOf(p, seat, wide) {
  const steps = core.pawnMoves(p.open, p.pawns, seat).map((to) => ({ type: 'move', to, o: -core.distance(p.open, to, p.goals[seat]) }));
  steps.sort((a, b) => b.o - a.o);
  return steps.concat(wallMoves(p, seat, wide).map((w) => ({ type: 'wall', r: w.r, c: w.c, d: w.d })));
}

// Everyone else plays against `me` (exact for two players)
function search(p, seat, me, depth, alpha, beta, ctx) {
  if (performance.now() > ctx.until) { ctx.stop = true; return 0; }
  if (depth === 0) return evaluate(p, me, seat);
  const mine = seat === me;
  let best = mine ? -Infinity : Infinity;
  const moves = movesOf(p, seat, false);
  if (!moves.length) return search(p, (seat + 1) % p.pawns.length, me, depth - 1, alpha, beta, ctx);
  for (const m of moves) {
    const s = withMove(p, seat, m, () => (
      m.type === 'move' && core.GOALS[p.goals[seat]](m.to) ? (mine ? WIN + depth : -WIN - depth)
        : search(p, (seat + 1) % p.pawns.length, me, depth - 1, alpha, beta, ctx)));
    if (ctx.stop) return 0;
    if (s === null) continue;
    if (mine) { if (s > best) best = s; if (s > alpha) alpha = s; } else { if (s < best) best = s; if (s < beta) beta = s; }
    if (alpha >= beta) break;
  }
  return best;
}

exports.createBot = (playerIndex) => ({
  name: botName(playerIndex, 'zh'),
  playerIndex,
  getMove(state) {
    if (!state || !state.pawns || !state.pawns.length || state.winner !== null) return { pass: true };
    const me = playerIndex, n = state.pawns.length;
    const p = { open: core.openOf(state.walls), pawns: state.pawns.slice(), goals: state.goals, left: state.left.slice(), walls: state.walls.slice() };
    const depth = getDifficulty(state) === 'hard' ? 2 : 1;
    const ctx = { until: performance.now() + 900, stop: false };
    let cands = movesOf(p, me, true).map((move) => ({ move, score: 0 }));
    for (let d = 1; d <= depth; d++) {
      let alpha = -Infinity;
      const round = [];
      for (const c of cands) {
        const m = c.move;
        let s = withMove(p, me, m, () => (
          m.type === 'move' && core.GOALS[p.goals[me]](m.to) ? WIN * 2
            : search(p, (me + 1) % n, me, d - 1, -Infinity, Infinity, ctx)));
        if (ctx.stop) break;
        if (s === null) continue;
        // Going straight back is never progress
        const lm = state._lastFrom && state._lastFrom[me];
        if (m.type === 'move' && lm === m.to) s -= 3;
        round.push({ move: m, score: s });
        if (s > alpha) alpha = s;
      }
      if (ctx.stop && d > 1) break;
      round.sort((a, b) => b.score - a.score);
      cands = round.length ? round : cands;
      if (ctx.stop || alpha >= WIN) break;
    }
    if (!cands.length) return { pass: true };
    const move = pickFor(state, cands, PICK);
    return move.type === 'move' ? { type: 'move', to: move.to } : { type: 'wall', r: move.r, c: move.c, d: move.d };
  },
});
