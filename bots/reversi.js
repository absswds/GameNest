// bots/reversi.js — AI for 黑白棋
// Part A: flat typed-array minimax/alpha-beta + iterative deepening (600 ms safety net)
// Part B: nightmare PVS + TT + killer/history + staged eval + exact endgame solver

const { botName } = require('./lib/bot-name');
const { getDepth, getDifficulty, isNightmare, pickFor } = require('./lib/difficulty');

exports.name = 'reversi';
exports.nightmare = true;

// calibrated 2026-10-28 (bot-tier-eval --calibrate, lossK 4): hard wins ~90% against any shallower search, so easy is depth 4
var DEPTHS = { easy: 4, normal: 6, hard: 6 };
var PICK = { temp: { easy: 1, normal: 60 }, lossK: { easy: 4, normal: 4 } };

const INF = 100000000;
const ENDGAME_WIN = 100000;
const MAX_PLY = 160;
const PART_A_TIME_MS = 600;

const TT_SIZE = 1 << 18;
const TT_MASK = TT_SIZE - 1;
const TT_EXACT = 1;
const TT_LOWER = 2;
const TT_UPPER = 3;

const ttKeyHi = new Int32Array(TT_SIZE);
const ttKeyLo = new Int32Array(TT_SIZE);
const ttScore = new Int32Array(TT_SIZE);
const ttDepth = new Int8Array(TT_SIZE);
const ttFlag = new Uint8Array(TT_SIZE);
const ttAge = new Uint8Array(TT_SIZE);
const ttMove = new Int16Array(TT_SIZE);
let currentAge = 0;

function nextAge() {
  currentAge = (currentAge + 1) & 255;
  if (currentAge === 0) {
    ttAge.fill(0);
    currentAge = 1;
  }
}

// Reusable board & search buffers sized for the current boardSize N.
let bufN = 0;
let stride = 0;
let padSize = 0;
let totalCells = 0;
let board = null;
let pstA = null;
let pstN = null;
let dirs = new Int32Array(8);
let innerSq = null;
let sqRow = null;
let sqCol = null;
let cornerSq = new Int16Array(4);
let xSq = new Int16Array(4);
let cSq = new Int16Array(8);
let isCornerArr = null;
let isXArr = null;

let moveSq = null;
let moveScore = null;
let undoSq = null;
let undoCount = new Int16Array(MAX_PLY);
let killer1 = new Int16Array(MAX_PLY);
let killer2 = new Int16Array(MAX_PLY);
let history = null;

let zobHi = null;
let zobLo = null;
let zobTurnHi = 0;
let zobTurnLo = 0;

let hashHi = 0;
let hashLo = 0;
let count0 = 0;
let count1 = 0;
let pstSum0 = 0;
let pstSum1 = 0;

let nodes = 0;
let deadline = 0;
let aborted = false;
let canAbort = false;

function xorshift32(seed) {
  let x = seed | 0;
  return function next() {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x | 0;
  };
}

function ensureBuffers(n) {
  if (bufN === n && board) return;
  bufN = n;
  stride = n + 2;
  padSize = stride * stride;
  totalCells = n * n;

  board = new Int8Array(padSize);
  pstA = new Int32Array(padSize);
  pstN = new Int32Array(padSize);
  innerSq = new Int16Array(totalCells);
  sqRow = new Int16Array(padSize);
  sqCol = new Int16Array(padSize);
  isCornerArr = new Uint8Array(padSize);
  isXArr = new Uint8Array(padSize);

  dirs[0] = -stride - 1;
  dirs[1] = -stride;
  dirs[2] = -stride + 1;
  dirs[3] = -1;
  dirs[4] = 1;
  dirs[5] = stride - 1;
  dirs[6] = stride;
  dirs[7] = stride + 1;

  let k = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const sq = (r + 1) * stride + (c + 1);
      innerSq[k++] = sq;
      sqRow[sq] = r;
      sqCol[sq] = c;

      const cornerDist = Math.min(r, c, n - 1 - r, n - 1 - c);
      if (cornerDist === 0) {
        pstA[sq] = 120;
      } else if (cornerDist === 1) {
        const edgeDist = Math.min(r, n - 1 - r, c, n - 1 - c);
        pstA[sq] = edgeDist === 0 ? -20 : -40;
      } else {
        pstA[sq] = Math.max(0, 20 - cornerDist * 3);
      }

      // Nightmare base PST (corners/X/C scored dynamically in evaluateNightmare)
      const onEdge = r === 0 || r === n - 1 || c === 0 || c === n - 1;
      const onRing1 = !onEdge && (r === 1 || r === n - 2 || c === 1 || c === n - 2);
      const dR = Math.min(r, n - 1 - r);
      const dC = Math.min(c, n - 1 - c);
      const dMax = Math.max(dR, dC);
      if (onEdge) {
        pstN[sq] = dMax === 0 || dMax === 1 ? 0 : dMax === 2 ? 12 : 6;
      } else if (onRing1) {
        pstN[sq] = dMax === 1 ? 0 : -10;
      } else {
        pstN[sq] = cornerDist === 2 ? 6 : 3;
      }
    }
  }

  const last = n - 1;
  cornerSq[0] = 1 * stride + 1;
  cornerSq[1] = 1 * stride + (last + 1);
  cornerSq[2] = (last + 1) * stride + 1;
  cornerSq[3] = (last + 1) * stride + (last + 1);

  xSq[0] = 2 * stride + 2;
  xSq[1] = 2 * stride + last;
  xSq[2] = last * stride + 2;
  xSq[3] = last * stride + last;

  cSq[0] = 1 * stride + 2;
  cSq[1] = 2 * stride + 1;
  cSq[2] = 1 * stride + last;
  cSq[3] = 2 * stride + (last + 1);
  cSq[4] = (last + 1) * stride + 2;
  cSq[5] = last * stride + 1;
  cSq[6] = (last + 1) * stride + last;
  cSq[7] = last * stride + (last + 1);

  for (let i = 0; i < 4; i++) {
    isCornerArr[cornerSq[i]] = 1;
    isXArr[xSq[i]] = 1;
  }

  moveSq = new Int16Array(MAX_PLY * totalCells);
  moveScore = new Int32Array(MAX_PLY * totalCells);
  undoSq = new Int16Array(MAX_PLY * totalCells);
  history = new Int32Array(2 * padSize);

  zobHi = new Int32Array(padSize * 2);
  zobLo = new Int32Array(padSize * 2);
  const rng = xorshift32(0x9e3779b9 ^ n);
  for (let i = 0; i < padSize * 2; i++) {
    zobHi[i] = rng();
    zobLo[i] = rng();
  }
  zobTurnHi = rng();
  zobTurnLo = rng();
}

function getSize(state) {
  var bs = (state._options && state._options.boardSize) || (state.board ? state.board.length : 8);
  return { ROWS: bs, COLS: bs };
}

function loadBoard(srcBoard, n, side) {
  ensureBuffers(n);
  board.fill(-2);
  count0 = 0;
  count1 = 0;
  pstSum0 = 0;
  pstSum1 = 0;
  hashHi = side === 1 ? zobTurnHi : 0;
  hashLo = side === 1 ? zobTurnLo : 0;

  for (let r = 0; r < n; r++) {
    const row = srcBoard[r];
    const rowBase = (r + 1) * stride + 1;
    for (let c = 0; c < n; c++) {
      const sq = rowBase + c;
      const v = row[c];
      if (v === null || v === undefined) {
        board[sq] = -1;
      } else {
        board[sq] = v;
        const z = (sq << 1) | v;
        hashHi ^= zobHi[z];
        hashLo ^= zobLo[z];
        if (v === 0) {
          count0++;
          pstSum0 += pstA[sq];
        } else {
          count1++;
          pstSum1 += pstA[sq];
        }
      }
    }
  }
}

function makeMove(sq, side, ply) {
  const enemy = side ^ 1;
  board[sq] = side;
  const z = (sq << 1) | side;
  hashHi ^= zobHi[z] ^ zobTurnHi;
  hashLo ^= zobLo[z] ^ zobTurnLo;

  if (side === 0) {
    count0++;
    pstSum0 += pstA[sq];
  } else {
    count1++;
    pstSum1 += pstA[sq];
  }

  const base = ply * totalCells;
  let cnt = 0;
  for (let d = 0; d < 8; d++) {
    const dir = dirs[d];
    let p = sq + dir;
    if (board[p] !== enemy) continue;
    p += dir;
    while (board[p] === enemy) p += dir;
    if (board[p] === side) {
      p -= dir;
      while (p !== sq) {
        board[p] = side;
        undoSq[base + cnt++] = p;
        const p2 = p << 1;
        hashHi ^= zobHi[p2 | enemy] ^ zobHi[p2 | side];
        hashLo ^= zobLo[p2 | enemy] ^ zobLo[p2 | side];
        const w = pstA[p];
        if (side === 0) {
          count0++;
          count1--;
          pstSum0 += w;
          pstSum1 -= w;
        } else {
          count1++;
          count0--;
          pstSum0 -= w;
          pstSum1 += w;
        }
        p -= dir;
      }
    }
  }
  undoCount[ply] = cnt;
}

function undoMove(sq, side, ply) {
  const enemy = side ^ 1;
  board[sq] = -1;
  const z = (sq << 1) | side;
  hashHi ^= zobHi[z] ^ zobTurnHi;
  hashLo ^= zobLo[z] ^ zobTurnLo;

  if (side === 0) {
    count0--;
    pstSum0 -= pstA[sq];
  } else {
    count1--;
    pstSum1 -= pstA[sq];
  }

  const base = ply * totalCells;
  const cnt = undoCount[ply];
  for (let i = 0; i < cnt; i++) {
    const p = undoSq[base + i];
    board[p] = enemy;
    const p2 = p << 1;
    hashHi ^= zobHi[p2 | enemy] ^ zobHi[p2 | side];
    hashLo ^= zobLo[p2 | enemy] ^ zobLo[p2 | side];
    const w = pstA[p];
    if (side === 0) {
      count0--;
      count1++;
      pstSum0 -= w;
      pstSum1 += w;
    } else {
      count1--;
      count0++;
      pstSum0 += w;
      pstSum1 -= w;
    }
  }
}

function countFlips(sq, side) {
  const enemy = side ^ 1;
  let total = 0;
  for (let d = 0; d < 8; d++) {
    const dir = dirs[d];
    let p = sq + dir;
    if (board[p] !== enemy) continue;
    let c = 1;
    p += dir;
    while (board[p] === enemy) {
      c++;
      p += dir;
    }
    if (board[p] === side) total += c;
  }
  return total;
}

function canPlay(sq, side) {
  const enemy = side ^ 1;
  for (let d = 0; d < 8; d++) {
    const dir = dirs[d];
    let p = sq + dir;
    if (board[p] !== enemy) continue;
    p += dir;
    while (board[p] === enemy) p += dir;
    if (board[p] === side) return true;
  }
  return false;
}

function genMoves(side, ply) {
  const base = ply * totalCells;
  let count = 0;
  for (let i = 0; i < totalCells; i++) {
    const sq = innerSq[i];
    if (board[sq] === -1 && canPlay(sq, side)) {
      moveSq[base + count++] = sq;
    }
  }
  return count;
}

function countLegalMoves(side) {
  let count = 0;
  for (let i = 0; i < totalCells; i++) {
    const sq = innerSq[i];
    if (board[sq] === -1 && canPlay(sq, side)) count++;
  }
  return count;
}

// =========================================================================
// Part A: exact same evaluation & depths as original bots/reversi.js
// =========================================================================

function evaluatePartA(side) {
  const enemy = side ^ 1;
  let score = side === 0 ? (pstSum0 - pstSum1) : (pstSum1 - pstSum0);

  for (let i = 0; i < 4; i++) {
    const cv = board[cornerSq[i]];
    if (cv === side) score += 25;
    else if (cv === enemy) score -= 25;

    if (cv === -1) {
      const xv = board[xSq[i]];
      if (xv === side) score -= 10;
      else if (xv === enemy) score += 10;
    }
  }

  let myMoves = 0;
  let oppMoves = 0;
  for (let i = 0; i < totalCells; i++) {
    const sq = innerSq[i];
    if (board[sq] !== -1) continue;
    if (canPlay(sq, side)) myMoves++;
    if (canPlay(sq, enemy)) oppMoves++;
  }
  score += (myMoves - oppMoves) * 5;

  const total = count0 + count1;
  if (total > totalCells * 0.8) {
    const myCount = side === 0 ? count0 : count1;
    const oppCount = side === 0 ? count1 : count0;
    score += (myCount - oppCount) * 20;
  }

  return score;
}

function scoreMovesPartA(base, count, side, ply) {
  const k1 = killer1[ply];
  const k2 = killer2[ply];
  const hOff = side * padSize;
  for (let i = 0; i < count; i++) {
    const sq = moveSq[base + i];
    if (sq === k1) moveScore[base + i] = 1000000;
    else if (sq === k2) moveScore[base + i] = 900000;
    else moveScore[base + i] = (pstA[sq] << 8) + history[hOff + sq];
  }
}

function pickNextMove(base, start, count) {
  let bestIdx = start;
  let bestVal = moveScore[base + start];
  for (let i = start + 1; i < count; i++) {
    const v = moveScore[base + i];
    if (v > bestVal) {
      bestVal = v;
      bestIdx = i;
    }
  }
  if (bestIdx !== start) {
    const tmpSq = moveSq[base + start];
    moveSq[base + start] = moveSq[base + bestIdx];
    moveSq[base + bestIdx] = tmpSq;
    const tmpSc = moveScore[base + start];
    moveScore[base + start] = moveScore[base + bestIdx];
    moveScore[base + bestIdx] = tmpSc;
  }
  return moveSq[base + start];
}

function minimaxPartA(depth, alpha, beta, maximizing, side, ply, prevPassed) {
  if (canAbort && (++nodes & 1023) === 0 && performance.now() >= deadline) {
    aborted = true;
    return 0;
  }
  if (depth === 0) return evaluatePartA(side);

  const currentSide = maximizing ? side : (side ^ 1);
  const base = ply * totalCells;
  const count = genMoves(currentSide, ply);

  if (count === 0) {
    if (prevPassed) return evaluatePartA(side);
    return minimaxPartA(depth - 1, alpha, beta, !maximizing, side, ply + 1, true);
  }

  scoreMovesPartA(base, count, currentSide, ply);

  if (maximizing) {
    let best = -INF;
    for (let i = 0; i < count; i++) {
      const sq = pickNextMove(base, i, count);
      makeMove(sq, currentSide, ply);
      const val = minimaxPartA(depth - 1, alpha, beta, false, side, ply + 1, false);
      undoMove(sq, currentSide, ply);
      if (aborted) return 0;
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) {
        if (sq !== killer1[ply]) {
          killer2[ply] = killer1[ply];
          killer1[ply] = sq;
        }
        history[currentSide * padSize + sq] += depth * depth;
        break;
      }
    }
    return best;
  } else {
    let best = INF;
    for (let i = 0; i < count; i++) {
      const sq = pickNextMove(base, i, count);
      makeMove(sq, currentSide, ply);
      const val = minimaxPartA(depth - 1, alpha, beta, true, side, ply + 1, false);
      undoMove(sq, currentSide, ply);
      if (aborted) return 0;
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) {
        if (sq !== killer1[ply]) {
          killer2[ply] = killer1[ply];
          killer1[ply] = sq;
        }
        history[currentSide * padSize + sq] += depth * depth;
        break;
      }
    }
    return best;
  }
}

function runPartA(state, side, n) {
  const rootCount = genMoves(side, 0);
  if (rootCount === 0) return { pass: true };
  if (rootCount === 1) {
    const sq = moveSq[0];
    return { row: sqRow[sq], col: sqCol[sq] };
  }

  const diff = getDifficulty(state);
  if (diff === 'random') {
    const sq = moveSq[Math.floor(Math.random() * rootCount)];
    return { row: sqRow[sq], col: sqCol[sq] };
  }

  const rootSq = new Int16Array(rootCount);
  const rootInitOrder = new Int32Array(rootCount);
  for (let i = 0; i < rootCount; i++) {
    const sq = moveSq[i];
    rootSq[i] = sq;
    rootInitOrder[i] = pstA[sq] + countFlips(sq, side) * 2;
  }
  // Initial sort descending by PST + flips * 2 (matches original ordering)
  for (let i = 0; i < rootCount - 1; i++) {
    let bestIdx = i;
    for (let j = i + 1; j < rootCount; j++) {
      if (rootInitOrder[j] > rootInitOrder[bestIdx]) bestIdx = j;
    }
    if (bestIdx !== i) {
      let t = rootSq[i]; rootSq[i] = rootSq[bestIdx]; rootSq[bestIdx] = t;
      t = rootInitOrder[i]; rootInitOrder[i] = rootInitOrder[bestIdx]; rootInitOrder[bestIdx] = t;
    }
  }

  const targetDepth = getDepth(state, DEPTHS);
  const onlyBest = diff === 'hard';
  const prevScores = new Int32Array(rootCount);
  const curScores = new Int32Array(rootCount);
  let lastFinishedCands = null;

  killer1.fill(-1);
  killer2.fill(-1);
  history.fill(0);
  nodes = 0;
  deadline = performance.now() + PART_A_TIME_MS;

  for (let d = 1; d <= targetDepth; d++) {
    aborted = false;
    canAbort = d > 1;

    // Order root moves by previous depth's scores (for d > 1)
    if (d > 1) {
      for (let i = 0; i < rootCount - 1; i++) {
        let bestIdx = i;
        for (let j = i + 1; j < rootCount; j++) {
          if (prevScores[j] > prevScores[bestIdx]) bestIdx = j;
        }
        if (bestIdx !== i) {
          let t = rootSq[i]; rootSq[i] = rootSq[bestIdx]; rootSq[bestIdx] = t;
          t = prevScores[i]; prevScores[i] = prevScores[bestIdx]; prevScores[bestIdx] = t;
        }
      }
    }

    if (onlyBest) {
      let best = -INF;
      const tied = [];
      for (let i = 0; i < rootCount; i++) {
        const sq = rootSq[i];
        makeMove(sq, side, 0);
        let val;
        if (i === 0) {
          val = minimaxPartA(d - 1, -INF, INF, false, side, 1, false);
        } else {
          // Narrow window preserving exact ties with `best`
          val = minimaxPartA(d - 1, best - 1, best + 1, false, side, 1, false);
          if (!aborted && val >= best + 1) {
            val = minimaxPartA(d - 1, best, INF, false, side, 1, false);
          }
        }
        undoMove(sq, side, 0);
        if (aborted) break;

        curScores[i] = val;
        if (val > best) {
          best = val;
          tied.length = 0;
          tied.push({ move: { row: sqRow[sq], col: sqCol[sq] }, score: val });
        } else if (val === best) {
          tied.push({ move: { row: sqRow[sq], col: sqCol[sq] }, score: val });
        }
      }
      if (aborted) break;
      lastFinishedCands = tied;
      for (let i = 0; i < rootCount; i++) prevScores[i] = curScores[i];
    } else {
      const cands = [];
      for (let i = 0; i < rootCount; i++) {
        const sq = rootSq[i];
        makeMove(sq, side, 0);
        const val = minimaxPartA(d - 1, -INF, INF, false, side, 1, false);
        undoMove(sq, side, 0);
        if (aborted) break;
        curScores[i] = val;
        cands.push({ move: { row: sqRow[sq], col: sqCol[sq] }, score: val });
      }
      if (aborted) break;
      lastFinishedCands = cands;
      for (let i = 0; i < rootCount; i++) prevScores[i] = curScores[i];
    }
  }

  return pickFor(state, lastFinishedCands, PICK);
}

// =========================================================================
// Part B: Nightmare evaluation, PVS, TT, and exact endgame solver
// =========================================================================

function countEdgeStable(side) {
  const n = bufN;
  const enemy = side ^ 1;
  let myStable = 0;
  let oppStable = 0;

  // Four edges: [startSq, step]
  for (let e = 0; e < 4; e++) {
    let start, step;
    if (e === 0) { start = 1 * stride + 1; step = 1; }
    else if (e === 1) { start = n * stride + 1; step = 1; }
    else if (e === 2) { start = 1 * stride + 1; step = stride; }
    else { start = 1 * stride + n; step = stride; }

    const end = start + (n - 1) * step;
    const cStart = board[start];
    const cEnd = board[end];

    let left = 1;
    if (cStart !== -1) {
      while (left < n - 1 && board[start + left * step] === cStart) left++;
      const sCount = left - 1;
      if (cStart === side) myStable += sCount;
      else oppStable += sCount;
    }

    let right = n - 2;
    if (cEnd !== -1) {
      while (right >= left && board[start + right * step] === cEnd) right--;
      const sCount = (n - 2) - right;
      if (cEnd === side) myStable += sCount;
      else oppStable += sCount;
    }

    // If the entire edge has no empty cells, remaining discs are edge-stable
    if (left <= right) {
      let full = true;
      for (let k = left; k <= right; k++) {
        if (board[start + k * step] === -1) { full = false; break; }
      }
      if (full) {
        for (let k = left; k <= right; k++) {
          const v = board[start + k * step];
          if (v === side) myStable++;
          else if (v === enemy) oppStable++;
        }
      }
    }
  }

  return myStable - oppStable;
}

function evaluateNightmare(side) {
  const enemy = side ^ 1;
  const filled = count0 + count1;
  const empty = totalCells - filled;
  const myCount = side === 0 ? count0 : count1;
  const oppCount = side === 0 ? count1 : count0;

  // Stage weights: early (>65% empty), mid (25%..65%), late (<=25%)
  const lateCutoff = (totalCells * 0.25) | 0;
  const earlyCutoff = (totalCells * 0.65) | 0;

  let wCorner, wX, wC, wStable, wMob, wPot, wPst, wParity, wDisc;
  if (empty > earlyCutoff) {
    wCorner = 420; wX = 140; wC = 70; wStable = 40;
    wMob = 220; wPot = 140; wPst = 2; wParity = 0; wDisc = 0;
  } else if (empty > lateCutoff) {
    wCorner = 400; wX = 130; wC = 65; wStable = 48;
    wMob = 260; wPot = 100; wPst = 2; wParity = 18; wDisc = 0;
  } else {
    wCorner = 320; wX = 85; wC = 45; wStable = 58;
    wMob = 190; wPot = 35; wPst = 1; wParity = 38;
    wDisc = empty <= (totalCells * 0.14) ? 18 : 8;
  }

  let score = 0;

  // 1. Corners + X/C squares (only penalized while adjacent corner is empty)
  for (let i = 0; i < 4; i++) {
    const cv = board[cornerSq[i]];
    if (cv === side) score += wCorner;
    else if (cv === enemy) score -= wCorner;
    else {
      const xv = board[xSq[i]];
      if (xv === side) score -= wX;
      else if (xv === enemy) score += wX;

      const c1 = board[cSq[i * 2]];
      if (c1 === side) score -= wC;
      else if (c1 === enemy) score += wC;

      const c2 = board[cSq[i * 2 + 1]];
      if (c2 === side) score -= wC;
      else if (c2 === enemy) score += wC;
    }
  }

  // 2. Stable edge discs
  score += countEdgeStable(side) * wStable;

  // 3. Actual mobility, potential mobility, and base PST in a single inner pass
  let myMob = 0, oppMob = 0;
  let myPot = 0, oppPot = 0;
  let pstDiff = 0;

  for (let i = 0; i < totalCells; i++) {
    const sq = innerSq[i];
    const v = board[sq];
    if (v !== -1) {
      if (wPst > 0) {
        const w = pstN[sq];
        if (v === side) pstDiff += w;
        else pstDiff -= w;
      }
      continue;
    }

    let myCan = false;
    let oppCan = false;
    let adjEnemy = false;
    let adjSide = false;

    for (let d = 0; d < 8; d++) {
      const dir = dirs[d];
      let p = sq + dir;
      const adj = board[p];
      if (adj === enemy) {
        adjEnemy = true;
        if (!myCan) {
          p += dir;
          while (board[p] === enemy) p += dir;
          if (board[p] === side) myCan = true;
        }
      } else if (adj === side) {
        adjSide = true;
        if (!oppCan) {
          p += dir;
          while (board[p] === side) p += dir;
          if (board[p] === enemy) oppCan = true;
        }
      }
    }

    if (myCan) myMob++;
    if (oppCan) oppMob++;
    if (adjEnemy) myPot++;
    if (adjSide) oppPot++;
  }

  if (myMob === 0 && oppMob === 0) {
    const diff = myCount - oppCount;
    return diff > 0 ? ENDGAME_WIN + diff : diff < 0 ? -ENDGAME_WIN + diff : 0;
  }

  score += pstDiff * wPst;
  if (myMob + oppMob > 0) {
    score += ((wMob * (myMob - oppMob)) / (myMob + oppMob + 2)) | 0;
  }
  score += (myMob - oppMob) * 6;
  if (myPot + oppPot > 0) {
    score += ((wPot * (myPot - oppPot)) / (myPot + oppPot + 2)) | 0;
  }

  // 4. Parity (last move advantage)
  if (wParity > 0) {
    score += (empty & 1) ? wParity : -wParity;
  }

  // 5. Piece count only near the end
  if (wDisc > 0) {
    score += (myCount - oppCount) * wDisc;
  }

  return score;
}

function scoreMovesNightmare(base, count, side, ply, ttSq) {
  const k1 = killer1[ply];
  const k2 = killer2[ply];
  const hOff = side * padSize;
  for (let i = 0; i < count; i++) {
    const sq = moveSq[base + i];
    if (sq === ttSq) {
      moveScore[base + i] = 10000000;
    } else if (isCornerArr[sq]) {
      moveScore[base + i] = 5000000;
    } else if (sq === k1) {
      moveScore[base + i] = 2000000;
    } else if (sq === k2) {
      moveScore[base + i] = 1000000;
    } else {
      let s = pstN[sq] * 16 + history[hOff + sq];
      if (isXArr[sq]) s -= 2000;
      moveScore[base + i] = s;
    }
  }
}

function pvsNightmare(depth, alpha, beta, side, ply, prevPassed) {
  if (canAbort && (++nodes & 1023) === 0 && performance.now() >= deadline) {
    aborted = true;
    return 0;
  }

  const origAlpha = alpha;
  const idx = hashLo & TT_MASK;
  let ttSq = -1;
  if (ttKeyHi[idx] === hashHi && ttKeyLo[idx] === hashLo) {
    ttSq = ttMove[idx];
    if (ttAge[idx] === currentAge && ttDepth[idx] >= depth) {
      const s = ttScore[idx];
      const flag = ttFlag[idx];
      if (flag === TT_EXACT) return s;
      if (flag === TT_LOWER) {
        if (s > alpha) alpha = s;
      } else if (flag === TT_UPPER) {
        if (s < beta) beta = s;
      }
      if (alpha >= beta) return s;
    }
  }

  if (depth <= 0) return evaluateNightmare(side);

  const base = ply * totalCells;
  const count = genMoves(side, ply);

  if (count === 0) {
    if (prevPassed) {
      const myCount = side === 0 ? count0 : count1;
      const oppCount = side === 0 ? count1 : count0;
      const diff = myCount - oppCount;
      return diff > 0 ? ENDGAME_WIN + diff : diff < 0 ? -ENDGAME_WIN + diff : 0;
    }
    hashHi ^= zobTurnHi;
    hashLo ^= zobTurnLo;
    const passVal = -pvsNightmare(depth - 1, -beta, -alpha, side ^ 1, ply + 1, true);
    hashHi ^= zobTurnHi;
    hashLo ^= zobTurnLo;
    return passVal;
  }

  scoreMovesNightmare(base, count, side, ply, ttSq);

  let best = -INF;
  let bestSq = -1;

  for (let i = 0; i < count; i++) {
    const sq = pickNextMove(base, i, count);
    makeMove(sq, side, ply);

    let val;
    if (i === 0) {
      val = -pvsNightmare(depth - 1, -beta, -alpha, side ^ 1, ply + 1, false);
    } else {
      val = -pvsNightmare(depth - 1, -alpha - 1, -alpha, side ^ 1, ply + 1, false);
      if (!aborted && val > alpha && val < beta) {
        val = -pvsNightmare(depth - 1, -beta, -alpha, side ^ 1, ply + 1, false);
      }
    }

    undoMove(sq, side, ply);
    if (aborted) return 0;

    if (val > best) {
      best = val;
      bestSq = sq;
      if (val > alpha) {
        alpha = val;
        if (alpha >= beta) {
          if (sq !== killer1[ply]) {
            killer2[ply] = killer1[ply];
            killer1[ply] = sq;
          }
          history[side * padSize + sq] += depth * depth;
          break;
        }
      }
    }
  }

  if (ttAge[idx] !== currentAge || ttDepth[idx] <= depth) {
    ttKeyHi[idx] = hashHi;
    ttKeyLo[idx] = hashLo;
    ttScore[idx] = best;
    ttDepth[idx] = depth;
    ttFlag[idx] = best <= origAlpha ? TT_UPPER : best >= beta ? TT_LOWER : TT_EXACT;
    ttAge[idx] = currentAge;
    ttMove[idx] = bestSq;
  }

  return best;
}

function solveEndgame(alpha, beta, side, ply, prevPassed) {
  if ((++nodes & 1023) === 0 && performance.now() >= deadline) {
    aborted = true;
    return 0;
  }

  const empty = totalCells - count0 - count1;
  if (empty === 0) {
    const myCount = side === 0 ? count0 : count1;
    const oppCount = side === 0 ? count1 : count0;
    const diff = myCount - oppCount;
    return diff > 0 ? ENDGAME_WIN + diff : diff < 0 ? -ENDGAME_WIN + diff : 0;
  }

  const origAlpha = alpha;
  const idx = hashLo & TT_MASK;
  let ttSq = -1;
  if (ttKeyHi[idx] === hashHi && ttKeyLo[idx] === hashLo) {
    ttSq = ttMove[idx];
    if (ttAge[idx] === currentAge && ttDepth[idx] >= empty) {
      const s = ttScore[idx];
      const flag = ttFlag[idx];
      if (flag === TT_EXACT) return s;
      if (flag === TT_LOWER) {
        if (s > alpha) alpha = s;
      } else if (flag === TT_UPPER) {
        if (s < beta) beta = s;
      }
      if (alpha >= beta) return s;
    }
  }

  const base = ply * totalCells;
  const count = genMoves(side, ply);

  if (count === 0) {
    if (prevPassed) {
      const myCount = side === 0 ? count0 : count1;
      const oppCount = side === 0 ? count1 : count0;
      const diff = myCount - oppCount;
      return diff > 0 ? ENDGAME_WIN + diff : diff < 0 ? -ENDGAME_WIN + diff : 0;
    }
    hashHi ^= zobTurnHi;
    hashLo ^= zobTurnLo;
    const passVal = -solveEndgame(-beta, -alpha, side ^ 1, ply + 1, true);
    hashHi ^= zobTurnHi;
    hashLo ^= zobTurnLo;
    return passVal;
  }

  // Order moves by fewest replies of the opponent (fastest-first)
  if (count > 1) {
    if (empty >= 4) {
      for (let i = 0; i < count; i++) {
        const sq = moveSq[base + i];
        if (sq === ttSq) {
          moveScore[base + i] = 1000000;
        } else {
          makeMove(sq, side, ply);
          const oppMob = countLegalMoves(side ^ 1);
          undoMove(sq, side, ply);
          moveScore[base + i] = -oppMob * 16 + (isCornerArr[sq] ? 64 : 0);
        }
      }
    } else {
      for (let i = 0; i < count; i++) {
        const sq = moveSq[base + i];
        moveScore[base + i] = sq === ttSq ? 1000000 : pstN[sq];
      }
    }
  }

  let best = -INF;
  let bestSq = -1;

  for (let i = 0; i < count; i++) {
    const sq = count > 1 ? pickNextMove(base, i, count) : moveSq[base];
    makeMove(sq, side, ply);

    let val;
    if (i === 0) {
      val = -solveEndgame(-beta, -alpha, side ^ 1, ply + 1, false);
    } else {
      val = -solveEndgame(-alpha - 1, -alpha, side ^ 1, ply + 1, false);
      if (!aborted && val > alpha && val < beta) {
        val = -solveEndgame(-beta, -alpha, side ^ 1, ply + 1, false);
      }
    }

    undoMove(sq, side, ply);
    if (aborted) return 0;

    if (val > best) {
      best = val;
      bestSq = sq;
      if (val > alpha) {
        alpha = val;
        if (alpha >= beta) break;
      }
    }
  }

  if (ttAge[idx] !== currentAge || ttDepth[idx] <= empty) {
    ttKeyHi[idx] = hashHi;
    ttKeyLo[idx] = hashLo;
    ttScore[idx] = best;
    ttDepth[idx] = empty;
    ttFlag[idx] = best <= origAlpha ? TT_UPPER : best >= beta ? TT_LOWER : TT_EXACT;
    ttAge[idx] = currentAge;
    ttMove[idx] = bestSq;
  }

  return best;
}

function runNightmare(state, side, n) {
  const rootCount = genMoves(side, 0);
  if (rootCount === 0) return { pass: true };
  if (rootCount === 1) {
    const sq = moveSq[0];
    return { row: sqRow[sq], col: sqCol[sq] };
  }

  const budget = (state._options && state._options.botMs) || 350;
  const start = performance.now();
  deadline = start + budget;
  const softDeadline = start + budget * 0.8;

  const empty = totalCells - count0 - count1;
  const tryExact = empty <= (n === 8 ? 14 : 12);

  const rootSq = new Int16Array(rootCount);
  for (let i = 0; i < rootCount; i++) rootSq[i] = moveSq[i];

  // Initial root order: corners first, avoid X/C when corner empty, else PST
  const rootInit = new Int32Array(rootCount);
  for (let i = 0; i < rootCount; i++) {
    const sq = rootSq[i];
    let s = pstN[sq];
    if (isCornerArr[sq]) s += 1000;
    else if (isXArr[sq]) s -= 500;
    rootInit[i] = s;
  }
  for (let i = 0; i < rootCount - 1; i++) {
    let b = i;
    for (let j = i + 1; j < rootCount; j++) {
      if (rootInit[j] > rootInit[b]) b = j;
    }
    if (b !== i) {
      let t = rootSq[i]; rootSq[i] = rootSq[b]; rootSq[b] = t;
      t = rootInit[i]; rootInit[i] = rootInit[b]; rootInit[b] = t;
    }
  }

  nextAge();
  killer1.fill(-1);
  killer2.fill(-1);
  history.fill(0);
  nodes = 0;

  let bestSqOverall = rootSq[0];
  const maxHeuristicDepth = tryExact ? Math.min(8, Math.max(1, empty - 2)) : empty;

  for (let d = 1; d <= maxHeuristicDepth; d++) {
    if (d > 1 && performance.now() >= softDeadline) break;
    aborted = false;
    canAbort = d > 1;

    // Best move from previous depth first
    for (let i = 1; i < rootCount; i++) {
      if (rootSq[i] === bestSqOverall) {
        for (let j = i; j > 0; j--) rootSq[j] = rootSq[j - 1];
        rootSq[0] = bestSqOverall;
        break;
      }
    }

    let alpha = -INF;
    let bestSqD = rootSq[0];
    let firstDone = false;

    for (let i = 0; i < rootCount; i++) {
      const sq = rootSq[i];
      makeMove(sq, side, 0);
      let val;
      if (i === 0) {
        val = -pvsNightmare(d - 1, -INF, INF, side ^ 1, 1, false);
      } else {
        val = -pvsNightmare(d - 1, -alpha - 1, -alpha, side ^ 1, 1, false);
        if (!aborted && val > alpha) {
          val = -pvsNightmare(d - 1, -INF, -alpha, side ^ 1, 1, false);
        }
      }
      undoMove(sq, side, 0);
      if (aborted) break;

      if (i === 0) firstDone = true;
      if (val > alpha) {
        alpha = val;
        bestSqD = sq;
      }
    }

    if (!aborted || (firstDone && bestSqD !== rootSq[0])) {
      bestSqOverall = bestSqD;
    }
    if (aborted) break;
  }

  // Exact endgame solve when empty squares are small and time remains
  if (tryExact && (empty <= 12 || performance.now() < start + budget * 0.65)) {
    nextAge(); // Separate exact endgame TT scores from heuristic TT scores
    aborted = false;

    // Put best heuristic move first, order remaining by fewest opponent replies
    const endOrder = new Int32Array(rootCount);
    for (let i = 0; i < rootCount; i++) {
      const sq = rootSq[i];
      if (sq === bestSqOverall) {
        endOrder[i] = 1000000;
      } else {
        makeMove(sq, side, 0);
        const oppMob = countLegalMoves(side ^ 1);
        undoMove(sq, side, 0);
        endOrder[i] = -oppMob * 16 + (isCornerArr[sq] ? 64 : 0);
      }
    }
    for (let i = 0; i < rootCount - 1; i++) {
      let b = i;
      for (let j = i + 1; j < rootCount; j++) {
        if (endOrder[j] > endOrder[b]) b = j;
      }
      if (b !== i) {
        let t = rootSq[i]; rootSq[i] = rootSq[b]; rootSq[b] = t;
        t = endOrder[i]; endOrder[i] = endOrder[b]; endOrder[b] = t;
      }
    }

    let alpha = -INF;
    let bestSqExact = rootSq[0];
    for (let i = 0; i < rootCount; i++) {
      const sq = rootSq[i];
      makeMove(sq, side, 0);
      let val;
      if (i === 0) {
        val = -solveEndgame(-INF, INF, side ^ 1, 1, false);
      } else {
        val = -solveEndgame(-alpha - 1, -alpha, side ^ 1, 1, false);
        if (!aborted && val > alpha) {
          val = -solveEndgame(-INF, -alpha, side ^ 1, 1, false);
        }
      }
      undoMove(sq, side, 0);
      if (aborted) break;

      if (val > alpha) {
        alpha = val;
        bestSqExact = sq;
      }
    }

    if (!aborted) {
      bestSqOverall = bestSqExact;
    }
  }

  return { row: sqRow[bestSqOverall], col: sqCol[bestSqOverall] };
}

exports.createBot = (playerIndex) => ({
  name: botName(playerIndex, 'zh'),
  playerIndex,
  getMove(state) {
    const sz = getSize(state);
    const n = sz.ROWS;
    loadBoard(state.board, n, playerIndex);
    if (isNightmare(state)) {
      return runNightmare(state, playerIndex, n);
    }
    return runPartA(state, playerIndex, n);
  },
});
