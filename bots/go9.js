// bots/go9.js — AI for 围棋 9×9 (matches games/go9.js constants: EMPTY=0, BLACK=1, WHITE=2)
const SIZE = 9;
const EMPTY = 0, BLACK = 1, WHITE = 2;

const { botName } = require('./lib/bot-name');
const { getDifficulty, isNightmare } = require('./lib/difficulty');

exports.name = 'go9';
exports.nightmare = true;

function getGroup(board, row, col) {
  const color = board[row][col];
  if (color === EMPTY) return [];
  const visited = new Set(); const group = []; const queue = [{ row, col }];
  visited.add(`${row},${col}`);
  while (queue.length) {
    const { row: r, col: c } = queue.shift(); group.push({ row: r, col: c });
    for (const [nr, nc] of [[r-1,c],[r+1,c],[r,c-1],[r,c+1]]) {
      const k = `${nr},${nc}`;
      if (nr>=0 && nr<SIZE && nc>=0 && nc<SIZE && !visited.has(k) && board[nr][nc]===color)
        { visited.add(k); queue.push({ row:nr, col:nc }); }
    }
  }
  return group;
}

function countLiberties(board, group) {
  const gs = new Set(group.map(p => `${p.row},${p.col}`));
  const libs = new Set();
  for (const p of group) {
    for (const [nr, nc] of [[p.row-1,p.col],[p.row+1,p.col],[p.row,p.col-1],[p.row,p.col+1]]) {
      const k = `${nr},${nc}`;
      if (nr>=0 && nr<SIZE && nc>=0 && nc<SIZE && board[nr][nc]===EMPTY && !gs.has(k)) libs.add(k);
    }
  }
  return libs.size;
}

// Scoring phase: a group counts as alive when it borders an empty region surrounded only by its
// own colour (an eye or its own territory). Seki and other fine points are not judged.
function ownsRegion(board, group) {
  const color = board[group[0].row][group[0].col];
  const seen = new Set();
  for (const p of group) {
    for (const [sr, sc] of [[p.row-1,p.col],[p.row+1,p.col],[p.row,p.col-1],[p.row,p.col+1]]) {
      if (sr<0 || sr>=SIZE || sc<0 || sc>=SIZE || board[sr][sc]!==EMPTY || seen.has(`${sr},${sc}`)) continue;
      let onlyOwn = true;
      const queue = [[sr, sc]]; seen.add(`${sr},${sc}`);
      while (queue.length) {
        const [r, c] = queue.shift();
        for (const [nr, nc] of [[r-1,c],[r+1,c],[r,c-1],[r,c+1]]) {
          if (nr<0 || nr>=SIZE || nc<0 || nc>=SIZE) continue;
          const v = board[nr][nc];
          if (v === EMPTY) {
            if (!seen.has(`${nr},${nc}`)) { seen.add(`${nr},${nc}`); queue.push([nr, nc]); }
          } else if (v !== color) onlyOwn = false;
        }
      }
      if (onlyOwn) return true;
    }
  }
  return false;
}

// Scoring phase: unmark one of our own living groups the opponent marked dead, else accept.
function scoringMove(state, side) {
  const myStone = side===0 ? BLACK : WHITE;
  const checked = new Set();
  for (const m of state.deadMarks || []) {
    const k = `${m.row},${m.col}`;
    if (checked.has(k) || state.board[m.row][m.col] !== myStone) continue;
    const grp = getGroup(state.board, m.row, m.col);
    for (const p of grp) checked.add(`${p.row},${p.col}`);
    if (ownsRegion(state.board, grp)) return { type: 'mark', row: m.row, col: m.col };
  }
  return { type: 'accept' };
}

function scoreMove(board, side, r, c) {
  let s = 0;
  const distToCorner = Math.min(r+c, r+(SIZE-1-c), (SIZE-1-r)+c, (SIZE-1-r)+(SIZE-1-c));
  s += (4 - distToCorner) * 3;
  // star points
  for (const [sr,sc] of [[2,2],[2,6],[6,2],[6,6]]) if (r===sr && c===sc) { s+=10; break; }
  // closeness to own stones
  const myStone = side===0 ? BLACK : WHITE;
  let minDist=9;
  for (let rr=0; rr<SIZE; rr++) for (let cc=0; cc<SIZE; cc++)
    if (board[rr][cc]===myStone) minDist=Math.min(minDist, Math.abs(rr-r)+Math.abs(cc-c));
  if (minDist===1) s+=5; else if (minDist===2) s+=3;
  // neighbors
  let friends=0, enemies=0, nbrs=0;
  const eStone = side===0 ? WHITE : BLACK;
  for (const [nr,nc] of [[r-1,c],[r+1,c],[r,c-1],[r,c+1]]) {
    if (nr<0||nr>=SIZE||nc<0||nc>=SIZE) continue;
    nbrs++;
    if (board[nr][nc]===myStone) friends++;
    if (board[nr][nc]===eStone) enemies++;
  }
  if (friends===0 && enemies>0) s-=20;
  if (friends === nbrs) s-=50; // own eye: filling it kills the group
  else if (friends>=2) s+=8;
  if (r===0||r===SIZE-1||c===0||c===SIZE-1) s-=5;
  return s;
}


// Normal/hard tactics (stone already placed on `b`): capture, escape atari, avoid self-atari.
function tacticalBonus(b, r, c, side, libs) {
  const me = side===0 ? BLACK : WHITE, en = side===0 ? WHITE : BLACK;
  let bonus = 0;
  for (const [nr,nc] of [[r-1,c],[r+1,c],[r,c-1],[r,c+1]]) {
    if (nr<0||nr>=SIZE||nc<0||nc>=SIZE) continue;
    const v = b[nr][nc];
    if (v === en) {
      const g = getGroup(b, nr, nc), l = countLiberties(b, g);
      if (l === 0) bonus += 25 + 8 * g.length;      // captured it
      else if (l === 1) bonus += 12 + 3 * g.length; // atari
    } else if (v === me) {
      const g = getGroup(b, nr, nc);
      if (countLiberties(b, g) >= 3) bonus += 0;
    }
  }
  if (libs === 1) bonus -= 30; // self-atari
  return bonus;
}

// ---- Hard: flat Monte Carlo over the best heuristic candidates, on a flat 81-cell board ----
const N2 = SIZE * SIZE;
const NB = Array.from({ length: N2 }, (_, i) => {
  const r = (i / SIZE) | 0, c = i % SIZE, o = [];
  if (r > 0) o.push(i - SIZE); if (r < SIZE-1) o.push(i + SIZE);
  if (c > 0) o.push(i - 1); if (c < SIZE-1) o.push(i + 1);
  return o;
});
const KOMI = 7.5;
const mark = new Int32Array(N2); let stamp = 0;
const stack = new Int32Array(N2);

// Flood the group at i; returns liberty count (and fills `grp` with members when given).
function flood(b, i, grp) {
  const color = b[i]; stamp++;
  let sp = 0, libs = 0, n = 0;
  stack[sp++] = i; mark[i] = stamp;
  while (sp) {
    const p = stack[--sp]; if (grp) grp[n] = p; n++;
    for (const q of NB[p]) {
      if (mark[q] === stamp) continue;
      if (b[q] === 0) { mark[q] = stamp; libs++; }
      else if (b[q] === color) { mark[q] = stamp; stack[sp++] = q; }
    }
  }
  if (grp) grp.length = n;
  return libs;
}

const _placeGrp = [];
// Place `color` at i. Returns captured count, -1 if illegal (suicide / ko). Sets st.ko.
function place(b, i, color, st) {
  if (i === st.ko) return -1;
  b[i] = color;
  const en = 3 - color;
  let cap = 0, lastCap = -1;
  for (const q of NB[i]) {
    if (b[q] === en && flood(b, q, _placeGrp) === 0) {
      for (let k = 0; k < _placeGrp.length; k++) b[_placeGrp[k]] = 0;
      cap += _placeGrp.length; lastCap = _placeGrp[0];
    }
  }
  if (cap === 0 && flood(b, i, null) === 0) { b[i] = 0; return -1; }
  st.ko = -1;
  if (cap === 1 && flood(b, i, null) === 1) st.ko = lastCap;
  return cap;
}

function areaDiff(b) { // black score minus white score (komi applied)
  let bl = 0, wh = 0;
  const seen = new Uint8Array(N2);
  for (let i = 0; i < N2; i++) {
    if (b[i] === BLACK) bl++;
    else if (b[i] === WHITE) wh++;
    else if (!seen[i]) {
      let sp = 0, n = 0, tb = false, tw = false;
      stack[sp++] = i; seen[i] = 1;
      while (sp) {
        const p = stack[--sp]; n++;
        for (const q of NB[p]) {
          if (b[q] === BLACK) tb = true; else if (b[q] === WHITE) tw = true;
          else if (!seen[q]) { seen[q] = 1; stack[sp++] = q; }
        }
      }
      if (tb && !tw) bl += n; else if (tw && !tb) wh += n;
    }
  }
  return bl - KOMI - wh;
}

function playout(b0, toMove, st0) {
  const b = Int8Array.from(b0), st = { ko: st0.ko };
  let color = toMove, passes = 0;
  for (let ply = 0; ply < 120 && passes < 2; ply++) {
    let moved = false;
    const start = (Math.random() * N2) | 0;
    for (let k = 0; k < N2 && !moved; k++) {
      const i = (start + k) % N2;
      if (b[i] !== 0) continue;
      let eye = true;
      for (const q of NB[i]) if (b[q] !== color) { eye = false; break; }
      if (eye) continue;
      if (place(b, i, color, st) >= 0) moved = true;
    }
    passes = moved ? 0 : passes + 1;
    if (!moved) st.ko = -1;
    color = 3 - color;
  }
  return areaDiff(b);
}

function monteCarloMove(board, side, cands, state, budgetMs, width) {
  const me = side===0 ? BLACK : WHITE;
  const flat = new Int8Array(N2);
  let stones = 0;
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) { flat[r*SIZE+c] = board[r][c]; if (board[r][c]) stones++; }
  if (stones < 3) return cands[0]; // opening: heuristic star points
  const ko = state.koPoint ? state.koPoint.row*SIZE + state.koPoint.col : -1;
  const pool = cands.slice(0, width).map(c => ({ c, sum: 0, n: 0 }));
  const prior = (p) => p.c.score / 60;
  const deadline = performance.now() + budgetMs; // keep each move well under a second (also runs on phones)
  let round = 0;
  do {
    for (const p of pool) {
      const b = Int8Array.from(flat), st = { ko };
      if (place(b, p.c.row*SIZE + p.c.col, me, st) < 0) { p.n = 1e9; continue; }
      const d = playout(b, 3 - me, st);
      p.sum += (me === BLACK ? d : -d) > 0 ? 1 : 0;
      p.n++;
    }
    round++;
  } while (performance.now() < deadline && round < 400);
  let best = pool[0], bv = -Infinity;
  for (const p of pool) {
    if (p.n >= 1e9) continue;
    const v = p.sum / p.n + prior(p) * 0.05;
    if (v > bv) { bv = v; best = p; }
  }
  return best.c;
}

// ---- Nightmare: UCT + RAVE (AMAF) tree search on the flat 81-cell board ----
const PASS_MOVE = N2;
const RAVE_K = 800;
const UCT_C = 0.3;
const MAX_PLAYOUTS = 20000;
const MAX_PLAYOUT_PLIES = 160;
const MAX_SIM_PLIES = 256;
const MAX_POOL_CAP = 1048576;

const DIAG = Array.from({ length: N2 }, (_, i) => {
  const r = (i / SIZE) | 0, c = i % SIZE, o = [];
  if (r > 0 && c > 0) o.push(i - SIZE - 1);
  if (r > 0 && c < SIZE - 1) o.push(i - SIZE + 1);
  if (r < SIZE - 1 && c > 0) o.push(i + SIZE - 1);
  if (r < SIZE - 1 && c < SIZE - 1) o.push(i + SIZE + 1);
  return o;
});

const NBR8 = Array.from({ length: N2 }, (_, i) => {
  const r = (i / SIZE) | 0, c = i % SIZE, o = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) o.push(nr * SIZE + nc);
    }
  }
  return o;
});

let poolCap = 131072;
let nodeMove = new Int8Array(poolCap);
let nodeColor = new Uint8Array(poolCap); // side to move at this node
let nodeFirstChild = new Int32Array(poolCap);
let nodeNextSib = new Int32Array(poolCap);
let nodeRealN = new Int32Array(poolCap);
let nodeN = new Float64Array(poolCap);
let nodeW = new Float64Array(poolCap);
let nodeRN = new Float64Array(poolCap);
let nodeRW = new Float64Array(poolCap);
let nodePrior = new Float32Array(poolCap);
let nodeTerminal = new Int8Array(poolCap);
let nodeCount = 0;

function growPool(needed) {
  let nextCap = poolCap;
  while (nextCap < needed && nextCap < MAX_POOL_CAP) nextCap *= 2;
  if (nextCap <= poolCap) return false;
  const grow = (Arr, old) => { const a = new Arr(nextCap); a.set(old); return a; };
  nodeMove = grow(Int8Array, nodeMove);
  nodeColor = grow(Uint8Array, nodeColor);
  nodeFirstChild = grow(Int32Array, nodeFirstChild);
  nodeNextSib = grow(Int32Array, nodeNextSib);
  nodeRealN = grow(Int32Array, nodeRealN);
  nodeN = grow(Float64Array, nodeN);
  nodeW = grow(Float64Array, nodeW);
  nodeRN = grow(Float64Array, nodeRN);
  nodeRW = grow(Float64Array, nodeRW);
  nodePrior = grow(Float32Array, nodePrior);
  nodeTerminal = grow(Int8Array, nodeTerminal);
  poolCap = nextCap;
  return true;
}

// Reusable scratch buffers to keep the playout loop allocation-free
const _simBoard = new Int8Array(N2);
const _simSt = { ko: -1 };
const _testB = new Int8Array(N2);
const _testSt = { ko: -1 };
const _tmpGrp = [];
const _tmpGrp2 = [];
const _atariGrp = new Int32Array(N2);
const _candBuf = new Int32Array(N2);
const _patCands = new Int32Array(8);
const _ownTerr = new Uint8Array(N2);
const _terrSeen = new Uint8Array(N2);
const _path = new Int32Array(MAX_SIM_PLIES + 1);
const _simMoves = new Uint8Array(MAX_SIM_PLIES);
const _simColors = new Uint8Array(MAX_SIM_PLIES);
const _firstStamp = new Int32Array(N2);
const _firstOwner = new Uint8Array(N2);
let _raveStamp = 0;

function isTrueEye(b, i, color) {
  const nbs = NB[i];
  for (let k = 0; k < nbs.length; k++) {
    if (b[nbs[k]] !== color) return false;
  }
  const en = 3 - color;
  const maxEnemyDiag = nbs.length === 4 ? 1 : 0;
  let enemyDiag = 0;
  const diags = DIAG[i];
  for (let k = 0; k < diags.length; k++) {
    if (b[diags[k]] === en) {
      enemyDiag++;
      if (enemyDiag > maxEnemyDiag) return false;
    }
  }
  // Connecting a friendly group in atari is vital rather than eye-filling
  for (let k = 0; k < nbs.length; k++) {
    if (flood(b, nbs[k], null) === 1) return false;
  }
  return true;
}

function matches3x3Pattern(b, p, color) {
  const en = 3 - color;
  const r = (p / SIZE) | 0, c = p % SIZE;
  const n  = r > 0 ? b[p - SIZE] : 3;
  const s  = r < SIZE - 1 ? b[p + SIZE] : 3;
  const w  = c > 0 ? b[p - 1] : 3;
  const e  = c < SIZE - 1 ? b[p + 1] : 3;
  const nw = (r > 0 && c > 0) ? b[p - SIZE - 1] : 3;
  const ne = (r > 0 && c < SIZE - 1) ? b[p - SIZE + 1] : 3;
  const sw = (r < SIZE - 1 && c > 0) ? b[p + SIZE - 1] : 3;
  const se = (r < SIZE - 1 && c < SIZE - 1) ? b[p + SIZE + 1] : 3;

  // Hane around an enemy stone next to a friendly stone
  if ((n === color && ne === en && e === EMPTY) || (e === color && ne === en && n === EMPTY)) return true;
  if ((e === color && se === en && s === EMPTY) || (s === color && se === en && e === EMPTY)) return true;
  if ((s === color && sw === en && w === EMPTY) || (w === color && sw === en && s === EMPTY)) return true;
  if ((w === color && nw === en && n === EMPTY) || (n === color && nw === en && w === EMPTY)) return true;

  // Cut diagonally across two enemy stones
  if ((n === en && e === en && ne !== en) || (e === en && s === en && se !== en) ||
      (s === en && w === en && sw !== en) || (w === en && n === en && nw !== en)) return true;

  // Wedge between two enemy stones
  if ((n === en && s === en) || (e === en && w === en)) return true;

  // Simple contact / block / extension
  const touchEn = (n === en || s === en || e === en || w === en);
  const touchMe = (n === color || s === color || e === color || w === color);
  if (touchEn && touchMe) return true;
  if (touchEn && (n === 3 || s === 3 || e === 3 || w === 3) &&
      (nw === color || ne === color || sw === color || se === color)) return true;

  return false;
}

function findSingleLiberty(b, grp, len) {
  for (let k = 0; k < len; k++) {
    const nbs = NB[grp[k]];
    for (let j = 0; j < nbs.length; j++) {
      if (b[nbs[j]] === EMPTY) return nbs[j];
    }
  }
  return -1;
}

function nightmarePlayout(b, toMove, st, initLastMove, startPly) {
  let color = toMove;
  let lastMove = initLastMove;
  let passes = lastMove === PASS_MOVE ? 1 : 0;
  let ply = 0;
  let totalPlies = startPly;

  while (passes < 2 && ply < MAX_PLAYOUT_PLIES && totalPlies < MAX_SIM_PLIES) {
    const en = 3 - color;
    let chosen = -1;

    // 1. If opponent's last move put our group in atari, capture attacker or extend to 2+ libs
    if (lastMove >= 0 && lastMove < N2) {
      const lmNbs = NB[lastMove];
      for (let qIdx = 0; qIdx < lmNbs.length && chosen === -1; qIdx++) {
        const q = lmNbs[qIdx];
        if (b[q] !== color) continue;
        if (flood(b, q, _tmpGrp) !== 1) continue;
        const atariLen = _tmpGrp.length;
        for (let k = 0; k < atariLen; k++) _atariGrp[k] = _tmpGrp[k];
        const extPt = findSingleLiberty(b, _atariGrp, atariLen);

        // Try capturing an adjacent attacker in atari first
        for (let k = 0; k < atariLen && chosen === -1; k++) {
          const gNbs = NB[_atariGrp[k]];
          for (let j = 0; j < gNbs.length; j++) {
            const nb = gNbs[j];
            if (b[nb] === en && flood(b, nb, _tmpGrp2) === 1) {
              const capPt = findSingleLiberty(b, _tmpGrp2, _tmpGrp2.length);
              if (capPt !== -1) {
                _testB.set(b);
                _testSt.ko = st.ko;
                if (place(_testB, capPt, color, _testSt) >= 0 &&
                    (flood(_testB, capPt, null) >= 2 || _testSt.ko !== -1) &&
                    flood(_testB, q, null) >= 2) {
                  b.set(_testB);
                  st.ko = _testSt.ko;
                  chosen = capPt;
                  break;
                }
              }
            }
          }
        }
        if (chosen === -1 && extPt !== -1) {
          _testB.set(b);
          _testSt.ko = st.ko;
          if (place(_testB, extPt, color, _testSt) >= 0 && flood(_testB, extPt, null) >= 2) {
            b.set(_testB);
            st.ko = _testSt.ko;
            chosen = extPt;
          }
        }
      }
    }

    // 2. If opponent's last move left itself in atari, capture it
    if (chosen === -1 && lastMove >= 0 && lastMove < N2 && b[lastMove] === en) {
      if (flood(b, lastMove, _tmpGrp) === 1) {
        const capPt = findSingleLiberty(b, _tmpGrp, _tmpGrp.length);
        if (capPt !== -1 && place(b, capPt, color, st) >= 0) {
          chosen = capPt;
        }
      }
    }

    // 3. With probability 0.7, a 3x3 pattern move next to last move, not self-atari
    if (chosen === -1 && lastMove >= 0 && lastMove < N2 && Math.random() < 0.7) {
      let patCount = 0;
      const n8 = NBR8[lastMove];
      for (let k = 0; k < n8.length; k++) {
        const p = n8[k];
        if (b[p] !== EMPTY || p === st.ko) continue;
        if (isTrueEye(b, p, color)) continue;
        if (!matches3x3Pattern(b, p, color)) continue;
        _testB.set(b);
        _testSt.ko = st.ko;
        if (place(_testB, p, color, _testSt) >= 0 && flood(_testB, p, null) >= 2) {
          _patCands[patCount++] = p;
        }
      }
      if (patCount > 0) {
        chosen = _patCands[(Math.random() * patCount) | 0];
        place(b, chosen, color, st);
      }
    }

    // 4. Otherwise uniformly random legal move that does not fill our own true eye
    if (chosen === -1) {
      let candCount = 0;
      for (let i = 0; i < N2; i++) if (b[i] === EMPTY) _candBuf[candCount++] = i;
      while (candCount > 0) {
        const idx = (Math.random() * candCount) | 0;
        const i = _candBuf[idx];
        _candBuf[idx] = _candBuf[--candCount];
        if (isTrueEye(b, i, color)) continue;
        if (place(b, i, color, st) >= 0) {
          chosen = i;
          break;
        }
      }
    }

    if (chosen === -1) {
      passes++;
      st.ko = -1;
      _simMoves[totalPlies] = PASS_MOVE;
      _simColors[totalPlies] = color;
      lastMove = PASS_MOVE;
    } else {
      passes = 0;
      _simMoves[totalPlies] = chosen;
      _simColors[totalPlies] = color;
      lastMove = chosen;
    }
    totalPlies++;
    ply++;
    color = en;
  }

  return {
    winner: areaDiff(b) > 0 ? BLACK : WHITE,
    totalPlies,
  };
}

function addChildNode(parentIdx, move, nextColor, priorWinrateForMover, priorN, terminalWinner) {
  if (nodeCount >= poolCap && !growPool(nodeCount + 1)) return -1;
  const idx = nodeCount++;
  nodeMove[idx] = move;
  nodeColor[idx] = nextColor;
  nodeFirstChild[idx] = -1;
  nodeNextSib[idx] = nodeFirstChild[parentIdx];
  nodeFirstChild[parentIdx] = idx;
  nodeRealN[idx] = 0;
  nodeN[idx] = priorN;
  // Store win rate from `nextColor` (side to move at `idx`) POV
  const oppWin = 1 - priorWinrateForMover;
  nodeW[idx] = priorN * oppWin;
  nodeRN[idx] = priorN;
  nodeRW[idx] = priorN * oppWin;
  nodePrior[idx] = priorWinrateForMover;
  nodeTerminal[idx] = terminalWinner;
  return idx;
}

function expandNode(nodeIdx, b, ko, prevMove, oppPassed, forcePassChild) {
  if (nodeCount + N2 + 2 > poolCap && !growPool(nodeCount + N2 + 2)) {
    if (nodeCount >= poolCap) return;
  }
  const mover = nodeColor[nodeIdx];
  const opp = 3 - mover;
  const nextColor = opp;

  let totalStones = 0;
  for (let i = 0; i < N2; i++) if (b[i] !== EMPTY) totalStones++;

  const lr = (prevMove >= 0 && prevMove < N2) ? ((prevMove / SIZE) | 0) : -1;
  const lc = (prevMove >= 0 && prevMove < N2) ? (prevMove % SIZE) : -1;
  let legalCount = 0;

  for (let i = 0; i < N2; i++) {
    if (b[i] !== EMPTY || i === ko) continue;
    if (isTrueEye(b, i, mover)) continue;

    let fn = 0, en = 0, emp = 0;
    const nbs = NB[i];
    for (let k = 0; k < nbs.length; k++) {
      const v = b[nbs[k]];
      if (v === mover) fn++;
      else if (v === opp) en++;
      else emp++;
    }

    let savesAtari = false;
    if (fn > 0) {
      for (let k = 0; k < nbs.length; k++) {
        const q = nbs[k];
        if (b[q] === mover && flood(b, q, null) === 1) { savesAtari = true; break; }
      }
    }

    let cap = 0, newLibs = emp, newSize = 1;
    if (en > 0 || emp <= 1) {
      _testB.set(b);
      _testSt.ko = ko;
      cap = place(_testB, i, mover, _testSt);
      if (cap < 0) continue;
      newLibs = flood(_testB, i, _tmpGrp);
      newSize = _tmpGrp.length;
    }

    legalCount++;
    let p = 0.50;
    let tactical = false;
    if (cap > 0) { p += (cap === 1 ? 0.22 : 0.28); tactical = true; }
    if (savesAtari && newLibs >= 2) { p += 0.22; tactical = true; }
    if (newLibs === 1) {
      p -= (newSize >= 2 ? 0.28 : 0.12);
      if (newSize >= 2) tactical = true;
    }

    const r = (i / SIZE) | 0, c = i % SIZE;
    if (r === 0 || r === SIZE - 1 || c === 0 || c === SIZE - 1) {
      if (fn === 0 && en === 0) {
        let hasDiag = false;
        const diags = DIAG[i];
        for (let k = 0; k < diags.length; k++) {
          if (b[diags[k]] !== EMPTY) { hasDiag = true; break; }
        }
        p -= hasDiag ? 0.08 : 0.18;
      }
    }

    if (lr >= 0) {
      const dr = r > lr ? r - lr : lr - r;
      const dc = c > lc ? c - lc : lc - c;
      const cheb = dr > dc ? dr : dc;
      if (cheb === 1) p += 0.08;
      else if (dr + dc === 2) p += 0.04;
    }

    if (r >= 2 && r <= 6 && c >= 2 && c <= 6) {
      if (totalStones < 16) {
        p += 0.06;
        if ((r === 2 || r === 4 || r === 6) && (c === 2 || c === 4 || c === 6)) p += 0.04;
        else if ((r === 3 || r === 5) && (c === 3 || c === 5)) p += 0.03;
      } else {
        p += 0.02;
      }
    }

    if (p < 0.12) p = 0.12;
    else if (p > 0.88) p = 0.88;

    addChildNode(nodeIdx, i, nextColor, p, tactical ? 16 : 12, 0);
  }

  if (legalCount === 0 || oppPassed || legalCount <= 12 || forcePassChild) {
    if (oppPassed) {
      const term = areaDiff(b) > 0 ? BLACK : WHITE;
      addChildNode(nodeIdx, PASS_MOVE, nextColor, term === mover ? 0.90 : 0.05, 15, term);
    } else {
      addChildNode(nodeIdx, PASS_MOVE, nextColor, legalCount === 0 ? 0.50 : 0.25, 12, 0);
    }
  }
}

function selectBestChild(parentIdx) {
  const parentN = nodeN[parentIdx] > 1 ? nodeN[parentIdx] : 1;
  const logParentN = Math.log(parentN);
  let best = -1;
  let bestVal = -Infinity;

  for (let ch = nodeFirstChild[parentIdx]; ch !== -1; ch = nodeNextSib[ch]) {
    const n = nodeN[ch];
    const rn = nodeRN[ch];
    // Convert from child's side-to-move POV to parent's POV
    const winrate = 1 - nodeW[ch] / n;
    const raveWinrate = rn > 0 ? (1 - nodeRW[ch] / rn) : winrate;
    const beta = Math.sqrt(RAVE_K / (3 * n + RAVE_K));
    const uct = UCT_C * Math.sqrt(logParentN / n);
    const priorTerm = 0.10 * (nodePrior[ch] - 0.5) * (15 / (15 + nodeRealN[ch]));
    const val = (1 - beta) * winrate + beta * raveWinrate + priorTerm + uct;
    if (val > bestVal) {
      bestVal = val;
      best = ch;
    }
  }
  return best;
}

function computeOwnTerritory(b, me) {
  _ownTerr.fill(0);
  _terrSeen.fill(0);
  const en = 3 - me;
  for (let i = 0; i < N2; i++) {
    if (b[i] !== EMPTY || _terrSeen[i]) continue;
    let sp = 0, len = 0, touchesMe = false, touchesEn = false;
    stack[sp++] = i;
    _terrSeen[i] = 1;
    while (sp) {
      const p = stack[--sp];
      _atariGrp[len++] = p;
      const nbs = NB[p];
      for (let k = 0; k < nbs.length; k++) {
        const q = nbs[k];
        if (b[q] === me) touchesMe = true;
        else if (b[q] === en) touchesEn = true;
        else if (!_terrSeen[q]) { _terrSeen[q] = 1; stack[sp++] = q; }
      }
    }
    if (touchesMe && !touchesEn) {
      for (let k = 0; k < len; k++) _ownTerr[_atariGrp[k]] = 1;
    }
  }
}

function nightmareMove(state, side) {
  const board = state.board;
  const me = side === 0 ? BLACK : WHITE;
  const rootBoard = new Int8Array(N2);
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) rootBoard[r * SIZE + c] = board[r][c];
  }

  const rootKo = state.koPoint ? (state.koPoint.row * SIZE + state.koPoint.col) : -1;
  const hist = state.moveHistory || [];
  const last = hist[hist.length - 1];
  const oppJustPassed = !!(last && last.pass);
  const rootLastMove = (last && Number.isInteger(last.row) && Number.isInteger(last.col))
    ? (last.row * SIZE + last.col)
    : -1;

  const rawDiff = areaDiff(rootBoard);
  const myAreaMargin = me === BLACK ? rawDiff : -rawDiff;

  // Opponent just passed and we are ahead by Chinese area score: end the game immediately
  if (oppJustPassed && myAreaMargin > 0) return { pass: true };

  computeOwnTerritory(rootBoard, me);
  let hasLegalNonEye = false;
  let allInOwnTerr = true;
  for (let i = 0; i < N2; i++) {
    if (rootBoard[i] !== EMPTY || i === rootKo) continue;
    if (isTrueEye(rootBoard, i, me)) continue;
    _testB.set(rootBoard);
    _testSt.ko = rootKo;
    if (place(_testB, i, me, _testSt) >= 0) {
      hasLegalNonEye = true;
      if (!_ownTerr[i]) allInOwnTerr = false;
    }
  }
  if (!hasLegalNonEye) return { pass: true };

  nodeCount = 1;
  nodeMove[0] = -1;
  nodeColor[0] = me;
  nodeFirstChild[0] = -1;
  nodeNextSib[0] = -1;
  nodeRealN[0] = 0;
  nodeN[0] = 0;
  nodeW[0] = 0;
  nodeRN[0] = 0;
  nodeRW[0] = 0;
  nodePrior[0] = 0.5;
  nodeTerminal[0] = 0;

  expandNode(0, rootBoard, rootKo, rootLastMove, oppJustPassed, allInOwnTerr);
  if (nodeFirstChild[0] === -1) return null;

  const rawMs = state && state._options && state._options.botMs;
  const budgetMs = (typeof rawMs === 'number' && Number.isFinite(rawMs) && rawMs > 0) ? rawMs : 350;
  const deadline = performance.now() + budgetMs;

  let playouts = 0;
  while (playouts < MAX_PLAYOUTS) {
    _simBoard.set(rootBoard);
    _simSt.ko = rootKo;
    let cur = 0;
    let depth = 0;
    let lastM = rootLastMove;
    _path[depth++] = 0;

    while (nodeFirstChild[cur] !== -1 && depth < MAX_SIM_PLIES - 1) {
      const ch = selectBestChild(cur);
      if (ch === -1) break;
      _path[depth] = ch;
      const m = nodeMove[ch];
      _simMoves[depth - 1] = m;
      _simColors[depth - 1] = nodeColor[cur];
      depth++;
      if (m === PASS_MOVE) {
        _simSt.ko = -1;
        lastM = PASS_MOVE;
      } else {
        place(_simBoard, m, nodeColor[cur], _simSt);
        lastM = m;
      }
      cur = ch;
      if (nodeTerminal[cur] !== 0) break;
    }

    if (nodeTerminal[cur] === 0 && nodeFirstChild[cur] === -1 && nodeRealN[cur] >= 1 && depth < MAX_SIM_PLIES - 1) {
      expandNode(cur, _simBoard, _simSt.ko, lastM, lastM === PASS_MOVE, false);
      if (nodeFirstChild[cur] !== -1) {
        const ch = selectBestChild(cur);
        if (ch !== -1) {
          _path[depth] = ch;
          const m = nodeMove[ch];
          _simMoves[depth - 1] = m;
          _simColors[depth - 1] = nodeColor[cur];
          depth++;
          if (m === PASS_MOVE) {
            _simSt.ko = -1;
            lastM = PASS_MOVE;
          } else {
            place(_simBoard, m, nodeColor[cur], _simSt);
            lastM = m;
          }
          cur = ch;
        }
      }
    }

    let winner;
    let totalPlies = depth - 1;
    if (nodeTerminal[cur] !== 0) {
      winner = nodeTerminal[cur];
    } else {
      const res = nightmarePlayout(_simBoard, nodeColor[cur], _simSt, lastM, depth - 1);
      winner = res.winner;
      totalPlies = res.totalPlies;
    }

    // Backpropagate and update RAVE (first occurrence per move from each node's ply onward)
    _raveStamp++;
    for (let t = totalPlies - 1; t >= depth - 1; t--) {
      const m = _simMoves[t];
      if (m < N2) {
        _firstStamp[m] = _raveStamp;
        _firstOwner[m] = _simColors[t];
      }
    }

    for (let d = depth - 1; d >= 0; d--) {
      const nd = _path[d];
      nodeRealN[nd] += 1;
      nodeN[nd] += 1;
      if (winner === nodeColor[nd]) nodeW[nd] += 1;

      if (d < depth - 1) {
        const md = _simMoves[d];
        if (md < N2) {
          _firstStamp[md] = _raveStamp;
          _firstOwner[md] = _simColors[d];
        }
        const moverColor = nodeColor[nd];
        for (let ch = nodeFirstChild[nd]; ch !== -1; ch = nodeNextSib[ch]) {
          const cm = nodeMove[ch];
          if (cm < N2 && _firstStamp[cm] === _raveStamp && _firstOwner[cm] === moverColor) {
            nodeRN[ch] += 1;
            if (winner === nodeColor[ch]) nodeRW[ch] += 1;
          }
        }
      }
    }

    playouts++;
    if ((playouts & 15) === 0 && performance.now() >= deadline) break;
  }

  let best = -1, bestVisits = -1, bestWr = -1;
  let bestBoard = -1, bestBoardVisits = -1, bestBoardWr = -1;
  let passChild = -1;

  for (let ch = nodeFirstChild[0]; ch !== -1; ch = nodeNextSib[ch]) {
    const v = nodeRealN[ch];
    const wr = 1 - nodeW[ch] / nodeN[ch];
    if (v > bestVisits || (v === bestVisits && wr > bestWr)) {
      bestVisits = v;
      bestWr = wr;
      best = ch;
    }
    if (nodeMove[ch] === PASS_MOVE) {
      passChild = ch;
    } else if (v > bestBoardVisits || (v === bestBoardVisits && wr > bestBoardWr)) {
      bestBoardVisits = v;
      bestBoardWr = wr;
      bestBoard = ch;
    }
  }

  if (best === -1) return null;

  let chosenMove = nodeMove[best];
  if (chosenMove === PASS_MOVE) {
    // Never pass when losing and useful non-own-territory moves remain
    if (myAreaMargin <= 0 && !allInOwnTerr && bestBoard !== -1 && bestBoardWr > 0.05) {
      chosenMove = nodeMove[bestBoard];
    } else {
      return { pass: true };
    }
  } else if (oppJustPassed && myAreaMargin <= 0 && (allInOwnTerr || bestBoardWr <= 0.02)) {
    return { pass: true };
  } else if (passChild !== -1 && allInOwnTerr && myAreaMargin > 0) {
    return { pass: true };
  }

  _testB.set(rootBoard);
  _testSt.ko = rootKo;
  if (place(_testB, chosenMove, me, _testSt) < 0) return null;

  return { row: (chosenMove / SIZE) | 0, col: chosenMove % SIZE };
}

exports.createBot = pi => ({
  name: botName(pi, 'zh'),
  playerIndex: pi,
  getMove(state) {
    if (state.phase === 'scoring') return scoringMove(state, pi);
    if (isNightmare(state)) {
      const move = nightmareMove(state, pi);
      if (move) return move;
    }
    const board = state.board;
    const side = pi;
    const copy = board.map(r => [...r]);
    const cands = [];
    const diff = getDifficulty(state);
    for (let r=0; r<SIZE; r++) {
      for (let c=0; c<SIZE; c++) {
        if (copy[r][c] !== EMPTY) continue;
        if (state.koPoint && state.koPoint.row===r && state.koPoint.col===c) continue;
        copy[r][c] = side===0 ? BLACK : WHITE;
        // quick suicide check
        const g = getGroup(copy, r, c);
        const libs = countLiberties(copy, g);
        let captures = false;
        const eStone = side===0 ? WHITE : BLACK;
        if (libs===0) {
          for (const [nr,nc] of [[r-1,c],[r+1,c],[r,c-1],[r,c+1]]) {
            if (nr<0||nr>=SIZE||nc<0||nc>=SIZE) continue;
            if (copy[nr][nc]===eStone) {
              const eg = getGroup(copy, nr, nc);
              if (countLiberties(copy, eg)===0) { captures=true; break; }
            }
          }
        }
        let tactic = 0;
        if (diff !== 'easy') tactic = tacticalBonus(copy, r, c, side, libs);
        copy[r][c] = EMPTY;
        if (libs>0 || captures) cands.push({ row:r, col:c, score: scoreMove(copy, side, r, c) + tactic });
      }
    }
    if (cands.length===0) return { pass: true };
    // Opponent just passed: end the game if we are not behind on stones, instead of filling our own territory
    const hist = state.moveHistory || [];
    const last = hist[hist.length - 1];
    if (last && last.pass) {
      let mine = 0, theirs = 0;
      for (const row of board) for (const v of row) { if (v === (side===0 ? BLACK : WHITE)) mine++; else if (v !== EMPTY) theirs++; }
      if (mine >= theirs) return { pass: true };
    }
    cands.sort((a,b) => b.score-a.score);
    if (diff === 'hard') return monteCarloMove(board, side, cands, state, 120, 12);
    if (diff === 'normal') return monteCarloMove(board, side, cands, state, 12, 6);
    // Easy: no tactics, wide top-N, and now and then an off-the-cuff move anywhere legal
    if (diff === 'easy' && Math.random() < 0.5) return cands[Math.floor(Math.random() * cands.length)];
    const top = Math.min(diff === 'easy' ? 16 : 2, cands.length);
    return cands[Math.floor(Math.random() * top)];
  }
});
