// bots/connect4.js — AI for Connect Four
// Part A: flat typed-array + incremental 69-line eval + alpha-beta + ID (600 ms safety net)
// Part B: nightmare 2x32-bit bitboard + TT + PVS + killer/history + parity threats

const ROWS = 6, COLS = 7, CELLS = 42, NUM_LINES = 69;
const { botName } = require('./lib/bot-name');
const { getDepth, getDifficulty, isNightmare, pickFor } = require('./lib/difficulty');

exports.name = 'connect4';
exports.nightmare = true;

// From `bot-tier-eval.js connect4 --calibrate` (2026-10-28): hard vs normal 76.3%, normal vs easy 66.3%, hard vs easy 93.1%
var DEPTHS = { easy: 6, normal: 6, hard: 8 };
var PICK = { temp: { easy: 338, normal: 1 }, maxLoss: { easy: 30, normal: 30 } };

const MOVE_ORDER = new Int8Array([3, 2, 4, 1, 5, 0, 6]);
const COL_CENTER_BONUS = new Int16Array([0, 20, 50, 80, 50, 20, 0]);

const INF = 100000000;
const WIN_SCORE = 100000;
const WIN_THRESHOLD = 90000;
const MAX_PLY = 44;
const PART_A_TIME_MS = 600;

const MASK28 = 0x0fffffff;
const MASK21 = 0x001fffff;

const TT_SIZE = 1 << 19;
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
const ttMove = new Int8Array(TT_SIZE);
let currentAge = 0;

function nextAge() {
  currentAge = (currentAge + 1) & 255;
  if (currentAge === 0) {
    ttAge.fill(0);
    currentAge = 1;
  }
}

// Precompute 69 winning lines per cell (row 0=top..5=bottom, col 0..6) for Part A
const cellLineCount = new Uint8Array(CELLS);
const cellLines = new Int16Array(CELLS * 16);
(function initLines() {
  let lineIdx = 0;
  function addLine(r0, c0, dr, dc) {
    for (let i = 0; i < 4; i++) {
      const cell = (r0 + dr * i) * COLS + (c0 + dc * i);
      const cnt = cellLineCount[cell];
      cellLines[cell * 16 + cnt] = lineIdx;
      cellLineCount[cell] = cnt + 1;
    }
    lineIdx++;
  }
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c <= COLS - 4; c++) addLine(r, c, 0, 1);
  }
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r <= ROWS - 4; r++) addLine(r, c, 1, 0);
  }
  for (let r = 0; r <= ROWS - 4; r++) {
    for (let c = 0; c <= COLS - 4; c++) addLine(r, c, 1, 1);
  }
  for (let r = 0; r <= ROWS - 4; r++) {
    for (let c = 3; c < COLS; c++) addLine(r, c, 1, -1);
  }
})();

// Precompute bitboard masks (7 bits/col: br=0..5 bottom-up, br=6 sentinel=0)
// lo = cols 0..3 (bits 0..27), hi = cols 4..6 (bits 0..20)
let BOARD_MASK_LO = 0, BOARD_MASK_HI = 0;
let ODD_ROW_LO = 0, ODD_ROW_HI = 0;
let EVEN_ROW_LO = 0, EVEN_ROW_HI = 0;
const bitPst = new Int16Array(CELLS);
(function initBitMasks() {
  const colW = [1, 3, 6, 10, 6, 3, 1];
  const rowW = [1, 2, 3, 3, 2, 1];
  for (let c = 0; c < COLS; c++) {
    for (let br = 0; br < ROWS; br++) {
      bitPst[c * 6 + br] = colW[c] + rowW[br];
      if (c < 4) {
        const b = 1 << (c * 7 + br);
        BOARD_MASK_LO |= b;
        if ((br & 1) === 0) ODD_ROW_LO |= b; // 1-indexed odd rows (1,3,5)
        else EVEN_ROW_LO |= b;                 // 1-indexed even rows (2,4,6)
      } else {
        const b = 1 << ((c - 4) * 7 + br);
        BOARD_MASK_HI |= b;
        if ((br & 1) === 0) ODD_ROW_HI |= b;
        else EVEN_ROW_HI |= b;
      }
    }
  }
})();

// Zobrist keys indexed by (col * 6 + br) * 2 + side
const zobHi = new Int32Array(CELLS * 2);
const zobLo = new Int32Array(CELLS * 2);
let zobTurnHi = 0, zobTurnLo = 0;
(function initZobrist() {
  let x = 0x517cc1b7 | 0;
  function rng() {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x | 0;
  }
  for (let i = 0; i < CELLS * 2; i++) {
    zobHi[i] = rng();
    zobLo[i] = rng();
  }
  zobTurnHi = rng();
  zobTurnLo = rng();
})();

// Shared search state
const topRow = new Int8Array(COLS);    // lowest empty row (5..0, -1 if full)
const colHeight = new Int8Array(COLS); // number of stones in col (0..6)
const line0 = new Int8Array(NUM_LINES);
const line1 = new Int8Array(NUM_LINES);
const killer1 = new Int8Array(MAX_PLY);
const killer2 = new Int8Array(MAX_PLY);
const history = new Int32Array(2 * COLS);

const moveCols = new Int8Array(MAX_PLY * COLS);
const moveScores = new Int32Array(MAX_PLY * COLS);

let totalStones = 0;
let eval0 = 0;
let eval1 = 0;
let winCount0 = 0;
let winCount1 = 0;

let p0Lo = 0, p0Hi = 0;
let p1Lo = 0, p1Hi = 0;
let hashHi = 0, hashLo = 0;
let pst0 = 0, pst1 = 0;

let nodes = 0;
let deadline = 0;
let aborted = false;
let canAbort = false;

function popcnt(x) {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

// =========================================================================
// Part A: exact same evaluation & depths as original bots/connect4.js
// =========================================================================

function addLineContribution(c0, c1, sign) {
  if (c0 > 0 && c1 > 0) return;
  if (c1 === 0) {
    if (c0 === 4) eval0 += 10000 * sign;
    else if (c0 === 3) { eval0 += 100 * sign; eval1 -= 80 * sign; }
    else if (c0 === 2) eval0 += 10 * sign;
  } else if (c0 === 0) {
    if (c1 === 4) eval1 += 10000 * sign;
    else if (c1 === 3) { eval1 += 100 * sign; eval0 -= 80 * sign; }
    else if (c1 === 2) eval1 += 10 * sign;
  }
}

function loadBoardPartA(srcBoard) {
  line0.fill(0);
  line1.fill(0);
  topRow.fill(5);
  totalStones = 0;
  eval0 = 0;
  eval1 = 0;
  winCount0 = 0;
  winCount1 = 0;

  for (let c = 0; c < COLS; c++) {
    let highestStoneRow = ROWS;
    for (let r = ROWS - 1; r >= 0; r--) {
      const v = srcBoard[r][c];
      if (v === null || v === undefined) continue;
      highestStoneRow = r;
      totalStones++;
      if (c === 3) {
        if (v === 0) eval0 += 6;
        else eval1 += 6;
      }
      const cell = r * COLS + c;
      const base = cell * 16;
      const cnt = cellLineCount[cell];
      if (v === 0) {
        for (let i = 0; i < cnt; i++) line0[cellLines[base + i]]++;
      } else {
        for (let i = 0; i < cnt; i++) line1[cellLines[base + i]]++;
      }
    }
    topRow[c] = highestStoneRow - 1;
  }

  for (let l = 0; l < NUM_LINES; l++) {
    const c0 = line0[l];
    const c1 = line1[l];
    addLineContribution(c0, c1, 1);
    if (c0 === 4) winCount0++;
    if (c1 === 4) winCount1++;
  }
}

function makeMoveA(col, side) {
  const r = topRow[col]--;
  totalStones++;
  if (col === 3) {
    if (side === 0) eval0 += 6;
    else eval1 += 6;
  }
  const cell = r * COLS + col;
  const base = cell * 16;
  const cnt = cellLineCount[cell];
  for (let i = 0; i < cnt; i++) {
    const l = cellLines[base + i];
    const c0 = line0[l];
    const c1 = line1[l];
    addLineContribution(c0, c1, -1);
    if (side === 0) {
      const n0 = c0 + 1;
      line0[l] = n0;
      if (n0 === 4) winCount0++;
      addLineContribution(n0, c1, 1);
    } else {
      const n1 = c1 + 1;
      line1[l] = n1;
      if (n1 === 4) winCount1++;
      addLineContribution(c0, n1, 1);
    }
  }
}

function undoMoveA(col, side) {
  const r = ++topRow[col];
  totalStones--;
  if (col === 3) {
    if (side === 0) eval0 -= 6;
    else eval1 -= 6;
  }
  const cell = r * COLS + col;
  const base = cell * 16;
  const cnt = cellLineCount[cell];
  for (let i = 0; i < cnt; i++) {
    const l = cellLines[base + i];
    const c0 = line0[l];
    const c1 = line1[l];
    addLineContribution(c0, c1, -1);
    if (side === 0) {
      if (c0 === 4) winCount0--;
      const n0 = c0 - 1;
      line0[l] = n0;
      addLineContribution(n0, c1, 1);
    } else {
      if (c1 === 4) winCount1--;
      const n1 = c1 - 1;
      line1[l] = n1;
      addLineContribution(c0, n1, 1);
    }
  }
}

function genMovesA(side, ply) {
  const base = ply * COLS;
  const k1 = killer1[ply];
  const k2 = killer2[ply];
  const hOff = side * COLS;
  let cnt = 0;
  for (let i = 0; i < COLS; i++) {
    const c = MOVE_ORDER[i];
    if (topRow[c] >= 0) {
      moveCols[base + cnt] = c;
      let sc = COL_CENTER_BONUS[c] + history[hOff + c];
      if (c === k1) sc += 1000000;
      else if (c === k2) sc += 500000;
      moveScores[base + cnt] = sc;
      cnt++;
    }
  }
  return cnt;
}

function pickNextCol(base, start, count) {
  let bestIdx = start;
  let bestVal = moveScores[base + start];
  for (let i = start + 1; i < count; i++) {
    const v = moveScores[base + i];
    if (v > bestVal) {
      bestVal = v;
      bestIdx = i;
    }
  }
  if (bestIdx !== start) {
    const tc = moveCols[base + start];
    moveCols[base + start] = moveCols[base + bestIdx];
    moveCols[base + bestIdx] = tc;
    const ts = moveScores[base + start];
    moveScores[base + start] = moveScores[base + bestIdx];
    moveScores[base + bestIdx] = ts;
  }
  return moveCols[base + start];
}

function minimaxPartA(depth, alpha, beta, maximizing, side, ply) {
  if (canAbort && (++nodes & 1023) === 0 && performance.now() >= deadline) {
    aborted = true;
    return 0;
  }

  if (winCount0 > 0) return side === 0 ? (WIN_SCORE + depth) : -(WIN_SCORE + depth);
  if (winCount1 > 0) return side === 1 ? (WIN_SCORE + depth) : -(WIN_SCORE + depth);
  if (totalStones === CELLS) return 0;
  if (depth === 0) return side === 0 ? eval0 : eval1;

  const currentSide = maximizing ? side : (side ^ 1);
  const base = ply * COLS;
  const count = genMovesA(currentSide, ply);

  if (maximizing) {
    let best = -INF;
    for (let i = 0; i < count; i++) {
      const col = pickNextCol(base, i, count);
      makeMoveA(col, currentSide);
      const val = minimaxPartA(depth - 1, alpha, beta, false, side, ply + 1);
      undoMoveA(col, currentSide);
      if (aborted) return 0;
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) {
        if (col !== killer1[ply]) {
          killer2[ply] = killer1[ply];
          killer1[ply] = col;
        }
        history[currentSide * COLS + col] += depth * depth;
        break;
      }
    }
    return best;
  } else {
    let best = INF;
    for (let i = 0; i < count; i++) {
      const col = pickNextCol(base, i, count);
      makeMoveA(col, currentSide);
      const val = minimaxPartA(depth - 1, alpha, beta, true, side, ply + 1);
      undoMoveA(col, currentSide);
      if (aborted) return 0;
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) {
        if (col !== killer1[ply]) {
          killer2[ply] = killer1[ply];
          killer1[ply] = col;
        }
        history[currentSide * COLS + col] += depth * depth;
        break;
      }
    }
    return best;
  }
}

function runPartA(state, side) {
  loadBoardPartA(state.board);

  const rootCols = [];
  for (let i = 0; i < COLS; i++) {
    const c = MOVE_ORDER[i];
    if (topRow[c] >= 0) rootCols.push(c);
  }
  const rootCount = rootCols.length;
  if (rootCount === 0) return null;

  // Every tier takes an immediate win in MOVE_ORDER
  for (let i = 0; i < rootCount; i++) {
    const col = rootCols[i];
    makeMoveA(col, side);
    const won = (side === 0 ? winCount0 : winCount1) > 0;
    undoMoveA(col, side);
    if (won) return { col: col };
  }

  const diff = getDifficulty(state);
  if (diff === 'random') {
    return { col: rootCols[Math.floor(Math.random() * rootCount)] };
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

    if (d > 1) {
      for (let i = 0; i < rootCount - 1; i++) {
        let b = i;
        for (let j = i + 1; j < rootCount; j++) {
          if (prevScores[j] > prevScores[b]) b = j;
        }
        if (b !== i) {
          let tc = rootCols[i]; rootCols[i] = rootCols[b]; rootCols[b] = tc;
          let ts = prevScores[i]; prevScores[i] = prevScores[b]; prevScores[b] = ts;
        }
      }
    }

    if (onlyBest) {
      let best = -INF;
      const tied = [];
      for (let i = 0; i < rootCount; i++) {
        const col = rootCols[i];
        makeMoveA(col, side);
        let val;
        if (i === 0) {
          val = minimaxPartA(d - 1, -INF, INF, false, side, 1);
        } else {
          val = minimaxPartA(d - 1, best - 1, best + 1, false, side, 1);
          if (!aborted && val >= best + 1) {
            val = minimaxPartA(d - 1, best, INF, false, side, 1);
          }
        }
        undoMoveA(col, side);
        if (aborted) break;

        curScores[i] = val;
        if (val > best) {
          best = val;
          tied.length = 0;
          tied.push({ move: col, score: val });
        } else if (val === best) {
          tied.push({ move: col, score: val });
        }
      }
      if (aborted) break;
      lastFinishedCands = tied;
      for (let i = 0; i < rootCount; i++) prevScores[i] = curScores[i];
    } else {
      const cands = [];
      for (let i = 0; i < rootCount; i++) {
        const col = rootCols[i];
        makeMoveA(col, side);
        const val = minimaxPartA(d - 1, -INF, INF, false, side, 1);
        undoMoveA(col, side);
        if (aborted) break;
        curScores[i] = val;
        cands.push({ move: col, score: val });
      }
      if (aborted) break;
      lastFinishedCands = cands;
      for (let i = 0; i < rootCount; i++) prevScores[i] = curScores[i];
    }
  }

  return { col: pickFor(state, lastFinishedCands, PICK) };
}

// =========================================================================
// Part B: Nightmare 2x32-bit bitboard + TT + PVS + parity threats
// =========================================================================

function loadBitboard(srcBoard, side) {
  p0Lo = 0; p0Hi = 0;
  p1Lo = 0; p1Hi = 0;
  pst0 = 0; pst1 = 0;
  totalStones = 0;
  hashHi = side === 1 ? zobTurnHi : 0;
  hashLo = side === 1 ? zobTurnLo : 0;

  for (let c = 0; c < COLS; c++) {
    let h = 0;
    for (let r = ROWS - 1; r >= 0; r--) {
      const v = srcBoard[r][c];
      if (v === null || v === undefined) continue;
      const br = 5 - r;
      if (br + 1 > h) h = br + 1;
      totalStones++;
      const cellIdx = c * 6 + br;
      const z = (cellIdx << 1) | v;
      hashHi ^= zobHi[z];
      hashLo ^= zobLo[z];
      if (c < 4) {
        const b = 1 << (c * 7 + br);
        if (v === 0) { p0Lo |= b; pst0 += bitPst[cellIdx]; }
        else { p1Lo |= b; pst1 += bitPst[cellIdx]; }
      } else {
        const b = 1 << ((c - 4) * 7 + br);
        if (v === 0) { p0Hi |= b; pst0 += bitPst[cellIdx]; }
        else { p1Hi |= b; pst1 += bitPst[cellIdx]; }
      }
    }
    colHeight[c] = h;
  }
}

function makeMoveBit(col, side) {
  const br = colHeight[col]++;
  totalStones++;
  const cellIdx = col * 6 + br;
  const z = (cellIdx << 1) | side;
  hashHi ^= zobHi[z] ^ zobTurnHi;
  hashLo ^= zobLo[z] ^ zobTurnLo;

  if (col < 4) {
    const b = 1 << (col * 7 + br);
    if (side === 0) { p0Lo |= b; pst0 += bitPst[cellIdx]; }
    else { p1Lo |= b; pst1 += bitPst[cellIdx]; }
  } else {
    const b = 1 << ((col - 4) * 7 + br);
    if (side === 0) { p0Hi |= b; pst0 += bitPst[cellIdx]; }
    else { p1Hi |= b; pst1 += bitPst[cellIdx]; }
  }
}

function undoMoveBit(col, side) {
  const br = --colHeight[col];
  totalStones--;
  const cellIdx = col * 6 + br;
  const z = (cellIdx << 1) | side;
  hashHi ^= zobHi[z] ^ zobTurnHi;
  hashLo ^= zobLo[z] ^ zobTurnLo;

  if (col < 4) {
    const mask = ~(1 << (col * 7 + br));
    if (side === 0) { p0Lo &= mask; pst0 -= bitPst[cellIdx]; }
    else { p1Lo &= mask; pst1 -= bitPst[cellIdx]; }
  } else {
    const mask = ~(1 << ((col - 4) * 7 + br));
    if (side === 0) { p0Hi &= mask; pst0 -= bitPst[cellIdx]; }
    else { p1Hi &= mask; pst1 -= bitPst[cellIdx]; }
  }
}

let tmpLo = 0, tmpHi = 0;

// Computes bitmask of all empty cells that complete 4-in-a-row for (pLo, pHi)
function computeWinningPos(pLo, pHi, eLo, eHi) {
  // Vertical (shift = 1)
  let wLo = (pLo << 1) & (pLo << 2) & (pLo << 3);
  let wHi = (pHi << 1) & (pHi << 2) & (pHi << 3);

  // Horizontal (k=7), Diag1 (k=6), Diag2 (k=8)
  for (let i = 0; i < 3; i++) {
    const k = i === 0 ? 7 : i === 1 ? 6 : 8;
    const k2 = k << 1;
    const rk = 28 - k;
    const rk2 = 28 - k2;

    const p1Lo = ((pLo >>> k) | (pHi << rk)) & MASK28;
    const p1Hi = pHi >>> k;
    const p2Lo = ((pLo >>> k2) | (pHi << rk2)) & MASK28;
    const p2Hi = pHi >>> k2;

    const q1Lo = (pLo << k) & MASK28;
    const q1Hi = ((pHi << k) | (pLo >>> rk)) & MASK21;
    const q2Lo = (pLo << k2) & MASK28;
    const q2Hi = ((pHi << k2) | (pLo >>> rk2)) & MASK21;

    const rLo = q1Lo & q2Lo;
    const rHi = q1Hi & q2Hi;
    const rlLo = (rLo << k) & MASK28;
    const rlHi = ((rHi << k) | (rLo >>> rk)) & MASK21;
    wLo |= rLo & (rlLo | p1Lo);
    wHi |= rHi & (rlHi | p1Hi);

    const sLo = p1Lo & p2Lo;
    const sHi = p1Hi & p2Hi;
    const srLo = ((sLo >>> k) | (sHi << rk)) & MASK28;
    const srHi = sHi >>> k;
    wLo |= sLo & (srLo | q1Lo);
    wHi |= sHi & (srHi | q1Hi);
  }

  tmpLo = wLo & eLo;
  tmpHi = wHi & eHi;
}

function getPlayableMasks() {
  let playLo = 0, playHi = 0;
  for (let c = 0; c < COLS; c++) {
    const h = colHeight[c];
    if (h < ROWS) {
      if (c < 4) playLo |= 1 << (c * 7 + h);
      else playHi |= 1 << ((c - 4) * 7 + h);
    }
  }
  return { playLo, playHi };
}

function countOpenTwos(pLo, pHi, eLo, eHi) {
  let cnt = 0;
  // Vertical open two (needs 2 empty above, approximate by shift)
  const v2Lo = pLo & (pLo >>> 1) & (eLo >>> 2);
  const v2Hi = pHi & (pHi >>> 1) & (eHi >>> 2);
  cnt += popcnt(v2Lo) + popcnt(v2Hi);

  // Horizontal and diagonals: adjacent pairs with empty neighbor on either side
  for (let i = 0; i < 3; i++) {
    const k = i === 0 ? 7 : i === 1 ? 6 : 8;
    const rk = 28 - k;
    const p1Lo = ((pLo >>> k) | (pHi << rk)) & MASK28;
    const p1Hi = pHi >>> k;
    const e1Lo = ((eLo >>> k) | (eHi << rk)) & MASK28;
    const e1Hi = eHi >>> k;
    const mLo = pLo & p1Lo & (((eLo << k) & MASK28) | (((e1Lo >>> k) | (e1Hi << rk)) & MASK28));
    const mHi = pHi & p1Hi & ((((eHi << k) | (eLo >>> rk)) & MASK21) | (e1Hi >>> k));
    cnt += popcnt(mLo) + popcnt(mHi);
  }
  return cnt;
}

function evaluateNightmare(side, w0Lo, w0Hi, w1Lo, w1Hi, playLo, playHi, eLo, eHi) {
  // Open threes by row parity: player 0 wants odd rows, player 1 wants even rows
  const p0Odd = popcnt(w0Lo & ODD_ROW_LO) + popcnt(w0Hi & ODD_ROW_HI);
  const p0Even = popcnt(w0Lo & EVEN_ROW_LO) + popcnt(w0Hi & EVEN_ROW_HI);
  const p1Even = popcnt(w1Lo & EVEN_ROW_LO) + popcnt(w1Hi & EVEN_ROW_HI);
  const p1Odd = popcnt(w1Lo & ODD_ROW_LO) + popcnt(w1Hi & ODD_ROW_HI);

  // Stacked vertical double-threats (two open threes one directly above the other)
  const p0Stack = popcnt(w0Lo & (w0Lo << 1)) + popcnt(w0Hi & (w0Hi << 1));
  const p1Stack = popcnt(w1Lo & (w1Lo << 1)) + popcnt(w1Hi & (w1Hi << 1));

  // Immediately playable threats
  const p0Live = popcnt(w0Lo & playLo) + popcnt(w0Hi & playHi);
  const p1Live = popcnt(w1Lo & playLo) + popcnt(w1Hi & playHi);

  const p0Two = countOpenTwos(p0Lo, p0Hi, eLo, eHi);
  const p1Two = countOpenTwos(p1Lo, p1Hi, eLo, eHi);

  const s0 = pst0 + p0Odd * 95 + p0Even * 30 + p0Stack * 140 + p0Live * 120 + p0Two * 8;
  const s1 = pst1 + p1Even * 95 + p1Odd * 30 + p1Stack * 140 + p1Live * 120 + p1Two * 8;

  return side === 0 ? (s0 - s1) : (s1 - s0);
}

function pvsNightmare(depth, alpha, beta, side, ply) {
  if (canAbort && (++nodes & 1023) === 0 && performance.now() >= deadline) {
    aborted = true;
    return 0;
  }

  if (totalStones === CELLS) return 0;

  const occLo = p0Lo | p1Lo;
  const occHi = p0Hi | p1Hi;
  const eLo = BOARD_MASK_LO ^ occLo;
  const eHi = BOARD_MASK_HI ^ occHi;

  let playLo = 0, playHi = 0;
  for (let c = 0; c < COLS; c++) {
    const h = colHeight[c];
    if (h < ROWS) {
      if (c < 4) playLo |= 1 << (c * 7 + h);
      else playHi |= 1 << ((c - 4) * 7 + h);
    }
  }

  const myLo = side === 0 ? p0Lo : p1Lo;
  const myHi = side === 0 ? p0Hi : p1Hi;
  const oppLo = side === 0 ? p1Lo : p0Lo;
  const oppHi = side === 0 ? p1Hi : p0Hi;

  computeWinningPos(myLo, myHi, eLo, eHi);
  const myWinLo = tmpLo, myWinHi = tmpHi;

  // Immediate win on this turn (prefer fastest win)
  if ((playLo & myWinLo) !== 0 || (playHi & myWinHi) !== 0) {
    return WIN_SCORE - (ply + 1);
  }

  // Since we cannot win in 1 ply, max possible score is winning at ply + 3
  const maxWin = WIN_SCORE - (ply + 3);
  if (beta > maxWin) {
    beta = maxWin;
    if (alpha >= beta) return beta;
  }

  computeWinningPos(oppLo, oppHi, eLo, eHi);
  const oppWinLo = tmpLo, oppWinHi = tmpHi;

  const forcedLo = playLo & oppWinLo;
  const forcedHi = playHi & oppWinHi;
  const forcedCount = popcnt(forcedLo) + popcnt(forcedHi);

  // Opponent has >= 2 immediate winning moves: forced loss in 2 plies
  if (forcedCount >= 2) {
    return -(WIN_SCORE - (ply + 2));
  }

  if (depth <= 0 && (forcedCount !== 1 || ply >= 40)) {
    if (side === 0) {
      return evaluateNightmare(0, myWinLo, myWinHi, oppWinLo, oppWinHi, playLo, playHi, eLo, eHi);
    }
    return evaluateNightmare(1, oppWinLo, oppWinHi, myWinLo, myWinHi, playLo, playHi, eLo, eHi);
  }

  const origAlpha = alpha;
  const idx = hashLo & TT_MASK;
  let ttCol = -1;
  if (ttKeyHi[idx] === hashHi && ttKeyLo[idx] === hashLo) {
    ttCol = ttMove[idx];
    if (ttAge[idx] === currentAge && ttDepth[idx] >= depth) {
      let s = ttScore[idx];
      if (s > WIN_THRESHOLD) s -= ply;
      else if (s < -WIN_THRESHOLD) s += ply;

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

  // Generate non-suicidal moves (or the single forced block)
  const base = ply * COLS;
  let count = 0;
  const k1 = killer1[ply];
  const k2 = killer2[ply];
  const hOff = side * COLS;

  for (let i = 0; i < COLS; i++) {
    const c = MOVE_ORDER[i];
    const h = colHeight[c];
    if (h >= ROWS) continue;
    const bit = 1 << ((c < 4 ? c : c - 4) * 7 + h);
    if (forcedCount === 1) {
      const f = c < 4 ? forcedLo : forcedHi;
      if ((f & bit) === 0) continue;
    } else {
      // Avoid moves that allow the opponent to win directly on top
      const oWin = c < 4 ? oppWinLo : oppWinHi;
      if ((oWin & (bit << 1)) !== 0) continue;
    }

    moveCols[base + count] = c;
    let sc = COL_CENTER_BONUS[c] + history[hOff + c];
    if (c === ttCol) sc += 10000000;
    else if (c === k1) sc += 2000000;
    else if (c === k2) sc += 1000000;
    moveScores[base + count] = sc;
    count++;
  }

  // Every legal move lets opponent win on top -> forced loss at ply + 2
  if (count === 0) {
    return -(WIN_SCORE - (ply + 2));
  }

  let best = -INF;
  let bestCol = -1;

  for (let i = 0; i < count; i++) {
    const col = count > 1 ? pickNextCol(base, i, count) : moveCols[base];
    makeMoveBit(col, side);

    let val;
    if (i === 0) {
      val = -pvsNightmare(depth - 1, -beta, -alpha, side ^ 1, ply + 1);
    } else {
      val = -pvsNightmare(depth - 1, -alpha - 1, -alpha, side ^ 1, ply + 1);
      if (!aborted && val > alpha && val < beta) {
        val = -pvsNightmare(depth - 1, -beta, -alpha, side ^ 1, ply + 1);
      }
    }

    undoMoveBit(col, side);
    if (aborted) return 0;

    if (val > best) {
      best = val;
      bestCol = col;
      if (val > alpha) {
        alpha = val;
        if (alpha >= beta) {
          if (col !== killer1[ply]) {
            killer2[ply] = killer1[ply];
            killer1[ply] = col;
          }
          history[hOff + col] += depth * depth;
          break;
        }
      }
    }
  }

  if (ttAge[idx] !== currentAge || ttDepth[idx] <= depth) {
    let storeScore = best;
    if (storeScore > WIN_THRESHOLD) storeScore += ply;
    else if (storeScore < -WIN_THRESHOLD) storeScore -= ply;

    ttKeyHi[idx] = hashHi;
    ttKeyLo[idx] = hashLo;
    ttScore[idx] = storeScore;
    ttDepth[idx] = depth;
    ttFlag[idx] = best <= origAlpha ? TT_UPPER : best >= beta ? TT_LOWER : TT_EXACT;
    ttAge[idx] = currentAge;
    ttMove[idx] = bestCol;
  }

  return best;
}

function runNightmare(state, side) {
  loadBitboard(state.board, side);

  const occLo = p0Lo | p1Lo;
  const occHi = p0Hi | p1Hi;
  const eLo = BOARD_MASK_LO ^ occLo;
  const eHi = BOARD_MASK_HI ^ occHi;
  const { playLo, playHi } = getPlayableMasks();

  const myLo = side === 0 ? p0Lo : p1Lo;
  const myHi = side === 0 ? p0Hi : p1Hi;
  const oppLo = side === 0 ? p1Lo : p0Lo;
  const oppHi = side === 0 ? p1Hi : p0Hi;

  computeWinningPos(myLo, myHi, eLo, eHi);
  const myWinLo = tmpLo, myWinHi = tmpHi;

  // 1. Immediate win
  for (let i = 0; i < COLS; i++) {
    const c = MOVE_ORDER[i];
    const h = colHeight[c];
    if (h >= ROWS) continue;
    const bit = 1 << ((c < 4 ? c : c - 4) * 7 + h);
    if (((c < 4 ? myWinLo : myWinHi) & bit) !== 0) {
      return { col: c };
    }
  }

  computeWinningPos(oppLo, oppHi, eLo, eHi);
  const oppWinLo = tmpLo, oppWinHi = tmpHi;
  const forcedLo = playLo & oppWinLo;
  const forcedHi = playHi & oppWinHi;

  // 2. Collect legal moves, forced blocks, and safe (non-suicidal) moves
  const forcedCols = [];
  const safeCols = [];
  const allCols = [];
  for (let i = 0; i < COLS; i++) {
    const c = MOVE_ORDER[i];
    const h = colHeight[c];
    if (h >= ROWS) continue;
    allCols.push(c);
    const bit = 1 << ((c < 4 ? c : c - 4) * 7 + h);
    if (((c < 4 ? forcedLo : forcedHi) & bit) !== 0) forcedCols.push(c);
    if (((c < 4 ? oppWinLo : oppWinHi) & (bit << 1)) === 0) safeCols.push(c);
  }

  if (allCols.length === 0) return null;
  if (allCols.length === 1) return { col: allCols[0] };
  if (forcedCols.length === 1) return { col: forcedCols[0] };
  if (forcedCols.length >= 2) return { col: forcedCols[0] };

  const rootCols = safeCols.length > 0 ? safeCols : allCols;
  if (rootCols.length === 1) return { col: rootCols[0] };

  const budget = (state._options && state._options.botMs) || 350;
  const start = performance.now();
  deadline = start + budget;
  const softDeadline = start + budget * 0.8;

  nextAge();
  killer1.fill(-1);
  killer2.fill(-1);
  history.fill(0);
  nodes = 0;

  let bestColOverall = rootCols[0];
  const maxDepth = CELLS - totalStones;
  const rootCount = rootCols.length;

  for (let d = 1; d <= maxDepth; d++) {
    if (d > 1 && performance.now() >= softDeadline) break;
    aborted = false;
    canAbort = d > 1;

    // Best move from previous depth first
    for (let i = 1; i < rootCount; i++) {
      if (rootCols[i] === bestColOverall) {
        for (let j = i; j > 0; j--) rootCols[j] = rootCols[j - 1];
        rootCols[0] = bestColOverall;
        break;
      }
    }

    let alpha = -INF;
    let bestColD = rootCols[0];
    let firstDone = false;

    for (let i = 0; i < rootCount; i++) {
      const col = rootCols[i];
      makeMoveBit(col, side);

      let val;
      if (i === 0) {
        val = -pvsNightmare(d - 1, -INF, INF, side ^ 1, 1);
      } else {
        val = -pvsNightmare(d - 1, -alpha - 1, -alpha, side ^ 1, 1);
        if (!aborted && val > alpha) {
          val = -pvsNightmare(d - 1, -INF, -alpha, side ^ 1, 1);
        }
      }

      undoMoveBit(col, side);
      if (aborted) break;

      if (i === 0) firstDone = true;
      if (val > alpha) {
        alpha = val;
        bestColD = col;
      }
    }

    if (!aborted || (firstDone && bestColD !== rootCols[0])) {
      bestColOverall = bestColD;
    }
    if (aborted) break;
    // If a forced win was proven at depth d, it's already the fastest win
    if (alpha > WIN_THRESHOLD) break;
  }

  return { col: bestColOverall };
}

// =========================================================================
// Part C: Variant search for Pop Out (c4Pop) and Bomb (c4Bomb)
// =========================================================================

const VAR_MAX_MOVES = 200;
const VAR_DEPTHS = { easy: 2, normal: 3, hard: 5 };
const VAR_PICK = { temp: { easy: 180, normal: 40 }, maxLoss: { easy: 200, normal: 80 } };
const VAR_HARD_MS = 120;
const VAR_NIGHTMARE_MS = 300;
const VAR_DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

const LINE_CELLS = new Int8Array(NUM_LINES * 4);
(function initVarLines() {
  let li = 0;
  function add(r0, c0, dr, dc) {
    for (let i = 0; i < 4; i++) {
      LINE_CELLS[li * 4 + i] = (r0 + dr * i) * COLS + (c0 + dc * i);
    }
    li++;
  }
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c <= COLS - 4; c++) add(r, c, 0, 1);
  }
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r <= ROWS - 4; r++) add(r, c, 1, 0);
  }
  for (let r = 0; r <= ROWS - 4; r++) {
    for (let c = 0; c <= COLS - 4; c++) add(r, c, 1, 1);
  }
  for (let r = 0; r <= ROWS - 4; r++) {
    for (let c = 3; c < COLS; c++) add(r, c, 1, -1);
  }
})();

function hasPop(state) {
  if (!state) return false;
  if (state._options && state._options.c4Pop !== undefined) {
    return state._options.c4Pop === true || state._options.c4Pop === 'true';
  }
  return state.popEnabled === true;
}

function hasBomb(state) {
  if (!state) return false;
  if (state._options && state._options.c4Bomb !== undefined) {
    return state._options.c4Bomb === true || state._options.c4Bomb === 'true';
  }
  return state.bombEnabled === true;
}

function varCheckWinAt(b, row, col, side) {
  for (let d = 0; d < 4; d++) {
    const dr = VAR_DIRS[d][0];
    const dc = VAR_DIRS[d][1];
    let count = 1;
    for (let i = 1; i < 4; i++) {
      const r = row + dr * i, c = col + dc * i;
      if (r >= 0 && r < ROWS && c >= 0 && c < COLS && b[r * COLS + c] === side) count++;
      else break;
    }
    for (let i = 1; i < 4; i++) {
      const r = row - dr * i, c = col - dc * i;
      if (r >= 0 && r < ROWS && c >= 0 && c < COLS && b[r * COLS + c] === side) count++;
      else break;
    }
    if (count >= 4) return true;
  }
  return false;
}

function varCheckColWin(b, col, fromRow, side) {
  for (let r = fromRow; r >= 0; r--) {
    const v = b[r * COLS + col];
    if (v === -1) break;
    if (v === side && varCheckWinAt(b, r, col, side)) return true;
  }
  return false;
}

function varEval(b, side, bombOn, bu0, bu1) {
  let e0 = 0, e1 = 0;
  for (let r = 0; r < ROWS; r++) {
    const v = b[r * COLS + 3];
    if (v === 0) e0 += 6;
    else if (v === 1) e1 += 6;
  }
  for (let l = 0; l < NUM_LINES; l++) {
    const o = l * 4;
    let c0 = 0, c1 = 0;
    for (let i = 0; i < 4; i++) {
      const v = b[LINE_CELLS[o + i]];
      if (v === 0) c0++;
      else if (v === 1) c1++;
    }
    if (c0 > 0 && c1 > 0) continue;
    if (c1 === 0) {
      if (c0 === 3) { e0 += 100; e1 -= 80; }
      else if (c0 === 2) e0 += 10;
    } else if (c0 === 0) {
      if (c1 === 3) { e1 += 100; e0 -= 80; }
      else if (c1 === 2) e1 += 10;
    }
  }
  if (bombOn) {
    if (!bu0) e0 += 180;
    if (!bu1) e1 += 180;
  }
  return side === 0 ? (e0 - e1) : (e1 - e0);
}

function varThreatBombMoves(b, opp, limit) {
  const seen = new Uint8Array(CELLS);
  const out = [];
  for (let l = 0; l < NUM_LINES; l++) {
    const o = l * 4;
    let cOpp = 0, cOther = 0;
    for (let i = 0; i < 4; i++) {
      const v = b[LINE_CELLS[o + i]];
      if (v === opp) cOpp++;
      else if (v !== -1) cOther++;
    }
    if (cOther > 0 || cOpp < 3) continue;
    for (let i = 0; i < 4; i++) {
      const idx = LINE_CELLS[o + i];
      if (b[idx] === opp && !seen[idx]) {
        seen[idx] = 1;
        out.push({ type: 'bomb', row: (idx / COLS) | 0, col: idx % COLS });
        if (out.length >= limit) return out;
      }
    }
  }
  return out;
}

function varLandingRow(b, col) {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (b[r * COLS + col] === -1) return r;
  }
  return -1;
}

function varGenMoves(b, cur, popOn, bombOn, used, includeAllBombs) {
  const opp = cur ^ 1;
  const moves = [];
  for (let i = 0; i < COLS; i++) {
    const c = MOVE_ORDER[i];
    if (b[c] === -1) moves.push({ col: c });
  }
  if (popOn) {
    const base = (ROWS - 1) * COLS;
    for (let i = 0; i < COLS; i++) {
      const c = MOVE_ORDER[i];
      if (b[base + c] === cur) moves.push({ type: 'pop', col: c });
    }
  }
  if (bombOn && !used) {
    if (includeAllBombs) {
      for (let r = ROWS - 1; r >= 0; r--) {
        for (let i = 0; i < COLS; i++) {
          const c = MOVE_ORDER[i];
          if (b[r * COLS + c] === opp) moves.push({ type: 'bomb', row: r, col: c });
        }
      }
    } else {
      const bombs = varThreatBombMoves(b, opp, 6);
      for (let i = 0; i < bombs.length; i++) moves.push(bombs[i]);
      if (moves.length === 0) {
        for (let r = ROWS - 1; r >= 0; r--) {
          for (let i = 0; i < COLS; i++) {
            const c = MOVE_ORDER[i];
            if (b[r * COLS + c] === opp) moves.push({ type: 'bomb', row: r, col: c });
          }
        }
      }
    }
  }
  return moves;
}

function varHasAnyLegal(b, side, popOn, bombOn, used) {
  for (let c = 0; c < COLS; c++) {
    if (b[c] === -1) return true;
  }
  if (popOn) {
    const base = (ROWS - 1) * COLS;
    for (let c = 0; c < COLS; c++) {
      if (b[base + c] === side) return true;
    }
  }
  if (bombOn && !used) {
    const opp = side ^ 1;
    for (let i = 0; i < CELLS; i++) {
      if (b[i] === opp) return true;
    }
  }
  return false;
}

function varIsImmediateWin(b, cur, m) {
  const opp = cur ^ 1;
  if (m.type === 'pop') {
    const c = m.col;
    const saved0 = b[c], saved1 = b[COLS + c], saved2 = b[2 * COLS + c], saved3 = b[3 * COLS + c], saved4 = b[4 * COLS + c], saved5 = b[5 * COLS + c];
    for (let r = ROWS - 1; r > 0; r--) b[r * COLS + c] = b[(r - 1) * COLS + c];
    b[c] = -1;
    const won = varCheckColWin(b, c, ROWS - 1, cur);
    b[c] = saved0; b[COLS + c] = saved1; b[2 * COLS + c] = saved2; b[3 * COLS + c] = saved3; b[4 * COLS + c] = saved4; b[5 * COLS + c] = saved5;
    return won;
  }
  if (m.type === 'bomb') {
    const c = m.col, row = m.row;
    const saved0 = b[c], saved1 = b[COLS + c], saved2 = b[2 * COLS + c], saved3 = b[3 * COLS + c], saved4 = b[4 * COLS + c], saved5 = b[5 * COLS + c];
    for (let r = row; r > 0; r--) b[r * COLS + c] = b[(r - 1) * COLS + c];
    b[c] = -1;
    const won = varCheckColWin(b, c, row, cur);
    b[c] = saved0; b[COLS + c] = saved1; b[2 * COLS + c] = saved2; b[3 * COLS + c] = saved3; b[4 * COLS + c] = saved4; b[5 * COLS + c] = saved5;
    return won;
  }
  const c = m.col;
  const r = varLandingRow(b, c);
  if (r === -1) return false;
  b[r * COLS + c] = cur;
  const won = varCheckWinAt(b, r, c, cur);
  b[r * COLS + c] = -1;
  return won;
}

function runVariant(state, side) {
  if (!state || !Array.isArray(state.board)) return null;
  const popOn = hasPop(state);
  const bombOn = hasBomb(state);
  const bu0 = !!(state.bombUsed && state.bombUsed[0]);
  const bu1 = !!(state.bombUsed && state.bombUsed[1]);
  const startMoves = Array.isArray(state.moveHistory) ? state.moveHistory.length : 0;

  const b = new Int8Array(CELLS);
  let startStones = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const v = state.board[r][c];
      if (v === 0 || v === 1) {
        b[r * COLS + c] = v;
        startStones++;
      } else {
        b[r * COLS + c] = -1;
      }
    }
  }

  const rootMoves = varGenMoves(b, side, popOn, bombOn, side === 0 ? bu0 : bu1, true);
  if (rootMoves.length === 0) return null;
  if (rootMoves.length === 1) return rootMoves[0];

  const diff = getDifficulty(state);
  if (diff === 'random') {
    return rootMoves[Math.floor(Math.random() * rootMoves.length)];
  }

  // Every tier takes an immediate winning drop, pop, or bomb
  for (let i = 0; i < rootMoves.length; i++) {
    if (varIsImmediateWin(b, side, rootMoves[i])) return rootMoves[i];
  }

  const nightmare = isNightmare(state);
  const targetDepth = nightmare ? 7 : getDepth(state, VAR_DEPTHS);
  const budget = nightmare
    ? ((state._options && state._options.botMs) || VAR_NIGHTMARE_MS)
    : ((state._options && state._options.botMs) || VAR_HARD_MS);
  const varDeadline = performance.now() + budget;
  let varNodes = 0;
  let varAborted = false;
  let varCanAbort = false;

  const savedCols = Array.from({ length: Math.max(16, targetDepth + 2) }, () => new Int8Array(ROWS));

  function evalMove(m, cur, depth, alpha, beta, ply, stones, cBu0, cBu1) {
    const opp = cur ^ 1;
    const c = m.col;
    if (m.type === 'pop' || m.type === 'bomb') {
      const fromRow = m.type === 'pop' ? ROWS - 1 : m.row;
      const buf = savedCols[ply];
      for (let r = 0; r < ROWS; r++) buf[r] = b[r * COLS + c];
      for (let r = fromRow; r > 0; r--) b[r * COLS + c] = b[(r - 1) * COLS + c];
      b[c] = -1;

      let val;
      if (varCheckColWin(b, c, fromRow, cur)) {
        val = WIN_SCORE - (ply + 1);
      } else if (varCheckColWin(b, c, fromRow, opp)) {
        val = -(WIN_SCORE - (ply + 1));
      } else if (startMoves + ply + 1 >= VAR_MAX_MOVES) {
        val = 0;
      } else {
        const nBu0 = m.type === 'bomb' && cur === 0 ? true : cBu0;
        const nBu1 = m.type === 'bomb' && cur === 1 ? true : cBu1;
        val = -varNegamax(opp, depth - 1, -beta, -alpha, ply + 1, stones - 1, nBu0, nBu1);
      }

      for (let r = 0; r < ROWS; r++) b[r * COLS + c] = buf[r];
      return val;
    }

    const r = varLandingRow(b, c);
    b[r * COLS + c] = cur;
    let val;
    if (varCheckWinAt(b, r, c, cur)) {
      val = WIN_SCORE - (ply + 1);
    } else if (startMoves + ply + 1 >= VAR_MAX_MOVES) {
      val = 0;
    } else if (stones + 1 === CELLS && !varHasAnyLegal(b, opp, popOn, bombOn, opp === 0 ? cBu0 : cBu1)) {
      val = 0;
    } else {
      val = -varNegamax(opp, depth - 1, -beta, -alpha, ply + 1, stones + 1, cBu0, cBu1);
    }
    b[r * COLS + c] = -1;
    return val;
  }

  function varNegamax(cur, depth, alpha, beta, ply, stones, cBu0, cBu1) {
    if (varCanAbort && (++varNodes & 511) === 0 && performance.now() >= varDeadline) {
      varAborted = true;
      return 0;
    }
    if (depth <= 0) {
      return varEval(b, cur, bombOn, cBu0, cBu1);
    }
    const moves = varGenMoves(b, cur, popOn, bombOn, cur === 0 ? cBu0 : cBu1, ply <= 1);
    if (moves.length === 0) return 0;

    let best = -INF;
    for (let i = 0; i < moves.length; i++) {
      const val = evalMove(moves[i], cur, depth, alpha, beta, ply, stones, cBu0, cBu1);
      if (varAborted) return 0;
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }
    return best;
  }

  const rootCount = rootMoves.length;
  const prevScores = new Int32Array(rootCount);
  const curScores = new Int32Array(rootCount);
  let lastFinishedCands = null;

  for (let d = 1; d <= targetDepth; d++) {
    varAborted = false;
    varCanAbort = d > 2;

    if (d > 1) {
      for (let i = 0; i < rootCount - 1; i++) {
        let bestIdx = i;
        for (let j = i + 1; j < rootCount; j++) {
          if (prevScores[j] > prevScores[bestIdx]) bestIdx = j;
        }
        if (bestIdx !== i) {
          const tm = rootMoves[i]; rootMoves[i] = rootMoves[bestIdx]; rootMoves[bestIdx] = tm;
          const ts = prevScores[i]; prevScores[i] = prevScores[bestIdx]; prevScores[bestIdx] = ts;
        }
      }
    }

    const cands = [];
    for (let i = 0; i < rootCount; i++) {
      const val = evalMove(rootMoves[i], side, d, -INF, INF, 0, startStones, bu0, bu1);
      if (varAborted) break;
      curScores[i] = val;
      cands.push({ move: rootMoves[i], score: val });
    }
    if (varAborted) break;
    lastFinishedCands = cands;
    for (let i = 0; i < rootCount; i++) prevScores[i] = curScores[i];
  }

  if (!lastFinishedCands || !lastFinishedCands.length) return rootMoves[0];
  return pickFor(state, lastFinishedCands, VAR_PICK);
}

exports.createBot = (playerIndex) => ({
  name: botName(playerIndex, 'zh'),
  playerIndex,
  getMove(state) {
    if (hasPop(state) || hasBomb(state)) {
      return runVariant(state, playerIndex);
    }
    if (isNightmare(state)) {
      return runNightmare(state, playerIndex);
    }
    return runPartA(state, playerIndex);
  },
});
