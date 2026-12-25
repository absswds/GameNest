// bots/jungle.js — alpha-beta search for Jungle with a transposition table
const { botName } = require('./lib/bot-name');
const { pickFor, getDepth, isNightmare } = require('./lib/difficulty');
const core = require('../games/lib/jungle-core');
const { CELLS, COLS, DEN, TRAP, WATER } = core;

exports.name = 'jungle';
exports.nightmare = true;

// bot-tier-eval --dup (2026-12-22): hard vs normal 78%, normal vs easy 87%, hard vs easy 97% (n=80)
const PICK = { temp: { easy: 20, normal: 3.5 }, maxLoss: { easy: 80, normal: 14 } };
const DEPTH = { easy: 2, normal: 3, hard: 4 };
const WIN = 100000;
// The rat is worth more than its rank: it alone stops the elephant and the river jumps.
const VALUE = [0, 330, 180, 220, 280, 420, 780, 860, 640];

// Closer to the enemy den is better, most of all for the strong pieces.
const PULL = [0, 4, 2, 3, 4, 6, 9, 10, 5];
const DIST = [0, 1].map((side) => Array.from({ length: CELLS }, (_, i) => {
  const d = DEN[1 - side];
  return Math.abs(((i / COLS) | 0) - ((d / COLS) | 0)) + Math.abs((i % COLS) - (d % COLS));
}));

function evaluate(board, side) {
  let score = 0;
  for (let i = 0; i < CELLS; i++) {
    const p = board[i];
    if (!p) continue;
    const s = p > 0 ? 0 : 1, rank = p > 0 ? p : -p;
    let v = VALUE[rank] + PULL[rank] * (12 - DIST[s][i]);
    if (DIST[s][i] <= 2) v += 40;
    if (rank === 1 && WATER[i]) v += 12;
    if (TRAP[i] === 2 - s) v += DIST[s][i] === 1 ? 60 : 0; // on the doorstep, but anything takes it
    score += s === side ? v : -v;
  }
  return score;
}

const RAND = Array.from({ length: CELLS * 17 }, (_, i) => {
  let x = (i + 1) * 0x9E3779B1; x ^= x >>> 15; x = Math.imul(x, 0x85EBCA6B); x ^= x >>> 13;
  return x >>> 0;
});
const RAND2 = RAND.map((x) => { let y = Math.imul(x ^ 0x5bd1e995, 0xC2B2AE35); y ^= y >>> 16; return y >>> 0; });

function search(board, side, depth, alpha, beta, ply, ctx) {
  if ((++ctx.nodes & 1023) === 0 && performance.now() > ctx.until) ctx.stop = true;
  if (ctx.stop) return 0;
  if (depth <= 0) {
    // Look on while there are captures, or the bot walks into recaptures
    const stand = evaluate(board, side);
    if (depth <= -4) return stand;
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
  }
  let h = side, h2 = side * 7919;
  if (depth > 0) {
    for (let i = 0; i < CELLS; i++) if (board[i]) { const k = i * 17 + board[i] + 8; h ^= RAND[k]; h2 ^= RAND2[k]; }
  }
  const key = depth > 0 ? (h >>> 0) * 1048576 + ((h2 >>> 0) & 1048575) : 0;
  const hit = depth > 0 ? ctx.tt.get(key) : undefined;
  if (hit && hit.depth >= depth) {
    if (hit.flag === 0 || (hit.flag === 1 && hit.score >= beta) || (hit.flag === 2 && hit.score <= alpha)) return hit.score;
  }
  const moves = [];
  let any = false;
  core.eachMove(board, side, (from, to) => {
    any = true;
    const cap = Math.abs(board[to]);
    if (to === DEN[1 - side]) { moves.length = 0; moves.push({ from, to, o: 1e9 }); return true; }
    if (depth <= 0 && !cap) return false;
    moves.push({ from, to, o: (cap ? 10000 + VALUE[cap] * 10 - Math.abs(board[from]) : 0) + PULL[Math.abs(board[from])] * (DIST[side][from] - DIST[side][to]) +
      (hit && hit.from === from && hit.to === to ? 1e6 : 0) });
    return false;
  });
  if (!any) return -WIN + ply;
  if (!moves.length) return alpha; // quiet at the end of the line
  if (moves[0].o === 1e9) return WIN - ply;
  moves.sort((a, b) => b.o - a.o);
  let best = depth <= 0 ? alpha : -Infinity, bm = moves[0], a = alpha;
  for (const m of moves) {
    const p = board[m.from], q = board[m.to];
    board[m.to] = p; board[m.from] = 0;
    const s = -search(board, 1 - side, depth - 1, -beta, -a, ply + 1, ctx);
    board[m.from] = p; board[m.to] = q;
    if (ctx.stop) return 0;
    if (s > best) { best = s; bm = m; }
    if (s > a) a = s;
    if (a >= beta) break;
  }
  if (depth > 0 && ctx.tt.size < 400000) ctx.tt.set(key, { depth, score: best, flag: best >= beta ? 1 : best <= alpha ? 2 : 0, from: bm.from, to: bm.to });
  return best;
}

// Scores of all root moves. Hard and nightmare only need the best one, so they search with a window.
function rootScores(state, side, depth, ms, exact) {
  const board = state.board.slice();
  const seen = state._seen || {};
  const ctx = { nodes: 0, until: performance.now() + ms, stop: false, tt: new Map() };
  let list = core.legalMoves(board, side).map((m) => ({ move: m, score: 0 }));
  const history = (state.moveHistory || []).slice(-8);
  let done = null;
  for (let d = 1; d <= depth; d++) {
    let alpha = -Infinity;
    const round = [];
    for (const c of list) {
      const { from, to } = c.move;
      const p = board[from], q = board[to];
      let s;
      if (to === DEN[1 - side]) s = WIN;
      else {
        board[to] = p; board[from] = 0;
        if (core.winnerAfter(board, side) === side) s = WIN - 1;
        else {
          s = -search(board, 1 - side, d - 1, -Infinity, exact ? Infinity : -alpha, 1, ctx);
          // Do not shuffle: a position seen before is worth less when ahead, more when behind
          const again = seen[(1 - side) + ':' + board.join(',')] || 0;
          const back = history.some((h) => h.player === side && h.from === to && h.to === from && h.piece === p);
          if (Math.abs(s) < WIN / 2) { if (again >= 2) s = 0; else if (again || back) s -= 25; }
        }
        board[from] = p; board[to] = q;
      }
      if (ctx.stop) break;
      round.push({ move: c.move, score: s });
      if (s > alpha) alpha = s;
    }
    if (ctx.stop) break;
    round.sort((a, b) => b.score - a.score);
    done = list = round;
    if (alpha >= WIN / 2) break;
  }
  return done || list;
}

exports.createBot = (playerIndex) => ({
  name: botName(playerIndex, 'zh'),
  playerIndex,
  getMove(state) {
    if (!state || !state.board || state.winner !== null) return { pass: true };
    if (isNightmare(state)) {
      const ms = (state._options && state._options.botMs) || 350;
      const list = rootScores(state, playerIndex, 24, ms, false);
      return list.length ? list[0].move : { pass: true };
    }
    const depth = getDepth(state, DEPTH);
    const cands = rootScores(state, playerIndex, depth, 1200, true);
    return pickFor(state, cands, PICK) || { pass: true };
  },
});
