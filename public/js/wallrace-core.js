// public/js/wallrace-core.js
// Board geometry of Wall Race (a Quoridor-style game) on 9 x 9 cells, shared by the server (games/wallrace.js,
// bots/wallrace.js, tests) and the browser (renderers/wallrace.js: which walls fit, how long each way is).
// Loaded with require() in Node and as window.WallraceCore in the browser.
// OPEN[cell] is a bit set of the sides one can walk through: 1 up, 2 right, 4 down, 8 left.
// A wall { r, c, d } covers two cells: 'h' runs under (r,c) and (r,c+1), 'v' runs right of (r,c) and (r+1,c).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WallraceCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const N = 9, CELLS = N * N;
  const DELTA = [-N, 1, N, -1];
  const BIT = [1, 2, 4, 8];

  // Start cell and goal of each seat, for 2, 3 and 4 players (play goes round the table)
  const GOALS = [
    (i) => i < N,                  // from the bottom to the top row
    (i) => i >= CELLS - N,         // top to bottom
    (i) => i % N === N - 1,        // left to right
    (i) => i % N === 0,            // right to left
  ];
  const HOME = [76, 4, 36, 44];
  const LAYOUT = { 2: [0, 1], 3: [0, 2, 1], 4: [0, 2, 1, 3] };
  const WALLS = { 2: 10, 3: 7, 4: 5 };

  function emptyOpen() {
    const open = new Uint8Array(CELLS);
    for (let i = 0; i < CELLS; i++) {
      const r = (i / N) | 0, c = i % N;
      open[i] = (r > 0 ? 1 : 0) | (c < N - 1 ? 2 : 0) | (r < N - 1 ? 4 : 0) | (c > 0 ? 8 : 0);
    }
    return open;
  }

  // Put a wall into `open` (or take it out again with on = false)
  function setWall(open, w, on) {
    const i = w.r * N + w.c;
    const pairs = w.d === 'h' ? [[i, i + N, 4, 1], [i + 1, i + 1 + N, 4, 1]] : [[i, i + 1, 2, 8], [i + N, i + N + 1, 2, 8]];
    for (const [a, b, ba, bb] of pairs) {
      if (on === false) { open[a] |= ba; open[b] |= bb; } else { open[a] &= ~ba; open[b] &= ~bb; }
    }
  }

  const openOf = (walls) => { const o = emptyOpen(); for (const w of walls) setWall(o, w); return o; };

  const validWall = (w) => !!w && Number.isInteger(w.r) && Number.isInteger(w.c) && w.r >= 0 && w.r < N - 1 && w.c >= 0 && w.c < N - 1 && (w.d === 'h' || w.d === 'v');

  // Walls may touch, but not cross or overlap
  function wallFits(walls, w) {
    for (const o of walls) {
      if (o.r === w.r && o.c === w.c) return false;
      if (o.d !== w.d) continue;
      if (w.d === 'h' && o.r === w.r && Math.abs(o.c - w.c) === 1) return false;
      if (w.d === 'v' && o.c === w.c && Math.abs(o.r - w.r) === 1) return false;
    }
    return true;
  }

  const queue = new Int16Array(CELLS);
  // Steps from a cell to a goal side, ignoring the other pawns; -1 when walled off.
  function distance(open, from, side, dist) {
    const goal = GOALS[side];
    dist = dist || new Int16Array(CELLS);
    dist.fill(-1);
    let head = 0, tail = 0;
    queue[tail++] = from; dist[from] = 0;
    while (head < tail) {
      const i = queue[head++];
      if (goal(i)) return dist[i];
      const o = open[i];
      for (let d = 0; d < 4; d++) {
        if (!(o & BIT[d])) continue;
        const j = i + DELTA[d];
        if (dist[j] < 0) { dist[j] = dist[i] + 1; queue[tail++] = j; }
      }
    }
    return -1;
  }

  // One shortest way to the goal, as a list of cells (start included)
  function path(open, from, side) {
    const dist = new Int16Array(CELLS);
    const len = distance(open, from, side, dist);
    if (len < 0) return null;
    const goal = GOALS[side];
    let end = -1;
    for (let i = 0; i < CELLS; i++) if (dist[i] === len && goal(i)) { end = i; break; }
    const way = [end];
    while (end !== from) {
      for (let d = 0; d < 4; d++) {
        if (!(open[end] & BIT[d])) continue;
        const j = end + DELTA[d];
        if (dist[j] === dist[end] - 1) { end = j; break; }
      }
      way.push(end);
    }
    return way.reverse();
  }

  // Cells a pawn may go to: one step, straight over a neighbour, or diagonally round one with its back blocked
  function pawnMoves(open, pawns, seat) {
    const from = pawns[seat];
    const out = [];
    for (let d = 0; d < 4; d++) {
      if (!(open[from] & BIT[d])) continue;
      const next = from + DELTA[d];
      if (!pawns.includes(next)) { out.push(next); continue; }
      const behind = next + DELTA[d];
      if (open[next] & BIT[d] && !pawns.includes(behind)) { out.push(behind); continue; }
      for (const s of [(d + 1) % 4, (d + 3) % 4]) {
        if (!(open[next] & BIT[s])) continue;
        const side = next + DELTA[s];
        if (!pawns.includes(side) && !out.includes(side)) out.push(side);
      }
    }
    return out;
  }

  return { N, CELLS, GOALS, HOME, LAYOUT, WALLS, setWall, openOf, validWall, wallFits, distance, path, pawnMoves };
});
