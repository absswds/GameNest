// games/lib/jungle-core.js — rules of Jungle (Dou Shou Qi) on a flat 63-cell board.
// A cell holds 0 (empty) or a piece: +rank for seat 0 (bottom), -rank for seat 1 (top).
// Ranks: 1 rat, 2 cat, 3 dog, 4 wolf, 5 leopard, 6 tiger, 7 lion, 8 elephant.

const ROWS = 9, COLS = 7, CELLS = ROWS * COLS;
const at = (r, c) => r * COLS + c;

const WATER = new Uint8Array(CELLS);
for (const r of [3, 4, 5]) for (const c of [1, 2, 4, 5]) WATER[at(r, c)] = 1;
// DEN[side], TRAP[cell] = 1 + the side the trap belongs to
const DEN = [at(8, 3), at(0, 3)];
const TRAP = new Uint8Array(CELLS);
for (const i of [at(8, 2), at(8, 4), at(7, 3)]) TRAP[i] = 1;
for (const i of [at(0, 2), at(0, 4), at(1, 3)]) TRAP[i] = 2;

const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
// For every cell and direction: the next cell, or -1. JUMP: where a lion or tiger lands across the
// river, with the water cells in between.
const STEP = [], JUMP = [];
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  const steps = [], jumps = [];
  for (const [dr, dc] of DIRS) {
    let nr = r + dr, nc = c + dc;
    const inside = () => nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS;
    if (!inside()) { steps.push(-1); jumps.push(null); continue; }
    steps.push(at(nr, nc));
    const over = [];
    while (inside() && WATER[at(nr, nc)]) { over.push(at(nr, nc)); nr += dr; nc += dc; }
    jumps.push(over.length && !WATER[at(r, c)] && inside() ? { to: at(nr, nc), over } : null);
  }
  STEP.push(steps); JUMP.push(jumps);
}

function startBoard() {
  const b = new Array(CELLS).fill(0);
  const top = [[0, 0, 7], [0, 6, 6], [1, 1, 3], [1, 5, 2], [2, 0, 1], [2, 2, 5], [2, 4, 4], [2, 6, 8]];
  for (const [r, c, rank] of top) { b[at(r, c)] = -rank; b[at(8 - r, 6 - c)] = rank; }
  return b;
}

// May the piece on `from` capture the one on `to`? (Whether it can get there is checked elsewhere.)
function beats(board, from, to) {
  const a = Math.abs(board[from]), d = Math.abs(board[to]);
  const side = board[from] > 0 ? 0 : 1;
  if (WATER[from] !== WATER[to]) return false; // a rat never captures into or out of the river
  if (TRAP[to] === 1 + side) return true;      // it sits in one of our traps: anything takes it
  if (a === 1 && d === 8) return true;
  if (a === 8 && d === 1) return false;
  return a >= d;
}

// Calls fn(from, to) for every legal move of the side; stops early when fn returns true.
function eachMove(board, side, fn) {
  for (let from = 0; from < CELLS; from++) {
    const p = board[from];
    if (!p || (p > 0 ? 0 : 1) !== side) continue;
    const rank = p > 0 ? p : -p;
    for (let d = 0; d < 4; d++) {
      let to = STEP[from][d];
      if (to < 0) continue;
      if (WATER[to] && rank !== 1) {
        if (rank !== 6 && rank !== 7) continue;
        const j = JUMP[from][d];
        if (!j) continue;
        let blocked = false;
        for (const w of j.over) if (board[w]) { blocked = true; break; } // only a rat can be there
        if (blocked) continue;
        to = j.to;
      }
      if (to === DEN[side]) continue;
      const q = board[to];
      if (q && ((q > 0) === (p > 0) || !beats(board, from, to))) continue;
      if (fn(from, to) === true) return true;
    }
  }
  return false;
}

function legalMoves(board, side) {
  const list = [];
  eachMove(board, side, (from, to) => { list.push({ from, to }); });
  return list;
}

// Winner after `side` has moved: the side itself, or null while the game goes on.
function winnerAfter(board, side) {
  if (board[DEN[1 - side]]) return side;
  let enemy = false;
  for (let i = 0; i < CELLS; i++) if (board[i] && (board[i] > 0 ? 0 : 1) !== side) { enemy = true; break; }
  if (!enemy) return side;
  return eachMove(board, 1 - side, () => true) ? null : side; // no move left loses
}

module.exports = { ROWS, COLS, CELLS, WATER, DEN, TRAP, at, startBoard, beats, eachMove, legalMoves, winnerAfter };
