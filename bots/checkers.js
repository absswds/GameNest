// bots/checkers.js — AI for 西洋跳棋 (English Draughts)
// Part A: padded typed-array board + incremental eval + alpha-beta + ID (600 ms safety net)
// Part B: nightmare PVS + TT + quiescence on captures + positional/trade/repetition eval

const ROWS = 8, COLS = 8;
const STRIDE = 12, PAD_SIZE = 144, CELLS = 64;

const { botName } = require('./lib/bot-name');
const { getDepth, getDifficulty, isNightmare, pickFor } = require('./lib/difficulty');

exports.name = 'checkers';
exports.nightmare = true;

// From `bot-tier-eval.js checkers --calibrate` (2026-10-27): hard vs normal 72.5%, normal vs easy 65.6%, hard vs easy 81.9%
var DEPTHS = { easy: 6, normal: 6, hard: 8 };
var PICK = { temp: { easy: 2000, normal: 1 }, maxLoss: { easy: 60, normal: 60 } };

const EMPTY = 0;
const P0_MAN = 1;
const P0_KING = 2;
const P1_MAN = 3;
const P1_KING = 4;

const PIECE_SIDE = new Int8Array([-1, 0, 0, 1, 1]);
const IS_KING = new Uint8Array([0, 0, 1, 0, 1]);
const DIRS = new Int8Array([-STRIDE - 1, -STRIDE + 1, STRIDE - 1, STRIDE + 1]);

const INF = 100000000;
const WIN_SCORE = 100000;
const WIN_THRESHOLD = 90000;
const MAX_PLY = 96;
const MAX_MOVES_PLY = 64;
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
const ttMove = new Int32Array(TT_SIZE);
let currentAge = 0;

function nextAge() {
  currentAge = (currentAge + 1) & 255;
  if (currentAge === 0) {
    ttAge.fill(0);
    currentAge = 1;
  }
}

// Precompute coordinate tables and PSTs
const innerSq = new Int16Array(CELLS);
const sqRow = new Int8Array(PAD_SIZE);
const sqCol = new Int8Array(PAD_SIZE);
const sqInnerIdx = new Int8Array(PAD_SIZE);
const pstA = new Int32Array(5 * PAD_SIZE);
const pstN = new Int32Array(5 * PAD_SIZE);
const isCenter4 = new Uint8Array(PAD_SIZE);
const isCenterOuter = new Uint8Array(PAD_SIZE);
const isEdge = new Uint8Array(PAD_SIZE);

(function initTables() {
  sqInnerIdx.fill(-1);
  let k = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const sq = (r + 2) * STRIDE + (c + 2);
      innerSq[k] = sq;
      sqInnerIdx[sq] = k;
      sqRow[sq] = r;
      sqCol[sq] = c;
      k++;

      const centerDist = Math.abs(c - 3.5) + Math.abs(r - 3.5);
      const centerBonus = Math.max(0, 7 - centerDist) * 2;

      pstA[P0_MAN * PAD_SIZE + sq] = 100 + (7 - r) * 6 + (r === 7 ? 8 : 0) + centerBonus;
      pstA[P0_KING * PAD_SIZE + sq] = 200 + centerBonus;
      pstA[P1_MAN * PAD_SIZE + sq] = 100 + r * 6 + (r === 0 ? 8 : 0) + centerBonus;
      pstA[P1_KING * PAD_SIZE + sq] = 200 + centerBonus;

      if (r >= 3 && r <= 4 && c >= 2 && c <= 5) isCenter4[sq] = 1;
      else if (r >= 2 && r <= 5 && c >= 1 && c <= 6) isCenterOuter[sq] = 1;
      if (c === 0 || c === 7) isEdge[sq] = 1;

      const ctrlMan = isCenter4[sq] ? 10 : isCenterOuter[sq] ? 5 : isEdge[sq] ? -2 : 0;
      const ctrlKing = isCenter4[sq] ? 16 : isCenterOuter[sq] ? 8 : isEdge[sq] ? -6 : 0;

      const adv0 = (7 - r) * 5 + (r === 1 ? 12 : r === 2 ? 6 : 0);
      const adv1 = r * 5 + (r === 6 ? 12 : r === 5 ? 6 : 0);

      pstN[P0_MAN * PAD_SIZE + sq] = 100 + adv0 + ctrlMan;
      pstN[P0_KING * PAD_SIZE + sq] = 225 + ctrlKing;
      pstN[P1_MAN * PAD_SIZE + sq] = 100 + adv1 + ctrlMan;
      pstN[P1_KING * PAD_SIZE + sq] = 225 + ctrlKing;
    }
  }
})();

// Zobrist keys: piece (1..4) at sq, turn, and mid-jump contSq
const zobHi = new Int32Array(5 * PAD_SIZE);
const zobLo = new Int32Array(5 * PAD_SIZE);
const zobContHi = new Int32Array(PAD_SIZE);
const zobContLo = new Int32Array(PAD_SIZE);
let zobTurnHi = 0, zobTurnLo = 0;
(function initZobrist() {
  let x = 0x27d4eb2d | 0;
  function rng() {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x | 0;
  }
  for (let i = 0; i < 5 * PAD_SIZE; i++) {
    zobHi[i] = rng();
    zobLo[i] = rng();
  }
  for (let i = 0; i < PAD_SIZE; i++) {
    zobContHi[i] = rng();
    zobContLo[i] = rng();
  }
  zobTurnHi = rng();
  zobTurnLo = rng();
})();

// Search buffers
const board = new Int8Array(PAD_SIZE);
const moveFrom = new Int16Array(MAX_PLY * MAX_MOVES_PLY);
const moveTo = new Int16Array(MAX_PLY * MAX_MOVES_PLY);
const moveCap = new Int16Array(MAX_PLY * MAX_MOVES_PLY);
const moveScore = new Int32Array(MAX_PLY * MAX_MOVES_PLY);

const undoPiece = new Int8Array(MAX_PLY);
const undoCap = new Int8Array(MAX_PLY);

const killer1 = new Int32Array(MAX_PLY);
const killer2 = new Int32Array(MAX_PLY);
const history = new Int32Array(2 * 64 * 64);

const pathHashHi = new Int32Array(MAX_PLY);
const pathHashLo = new Int32Array(MAX_PLY);
const pathIrrev = new Uint8Array(MAX_PLY);

const histHashHi = new Int32Array(96);
const histHashLo = new Int32Array(96);
let histHashLen = 0;

let hashHi = 0, hashLo = 0;
let evalA = 0;
let evalN = 0;
let mat0 = 0, mat1 = 0;
let count0 = 0, count1 = 0;
let men0 = 0, men1 = 0;

let nodes = 0;
let deadline = 0;
let aborted = false;
let canAbort = false;

function loadBoard(srcBoard, side) {
  board.fill(-2);
  evalA = 0;
  evalN = 0;
  mat0 = 0; mat1 = 0;
  count0 = 0; count1 = 0;
  men0 = 0; men1 = 0;
  hashHi = side === 1 ? zobTurnHi : 0;
  hashLo = side === 1 ? zobTurnLo : 0;

  for (let r = 0; r < ROWS; r++) {
    const row = srcBoard[r];
    for (let c = 0; c < COLS; c++) {
      const sq = (r + 2) * STRIDE + (c + 2);
      const cell = row[c];
      if (!cell) {
        board[sq] = EMPTY;
      } else {
        const p = cell.side === 0
          ? (cell.type === 'k' ? P0_KING : P0_MAN)
          : (cell.type === 'k' ? P1_KING : P1_MAN);
        board[sq] = p;
        hashHi ^= zobHi[p * PAD_SIZE + sq];
        hashLo ^= zobLo[p * PAD_SIZE + sq];
        if (cell.side === 0) {
          evalA += pstA[p * PAD_SIZE + sq];
          evalN += pstN[p * PAD_SIZE + sq];
          mat0 += cell.type === 'k' ? 225 : 100;
          count0++;
          if (cell.type !== 'k') men0++;
        } else {
          evalA -= pstA[p * PAD_SIZE + sq];
          evalN -= pstN[p * PAD_SIZE + sq];
          mat1 += cell.type === 'k' ? 225 : 100;
          count1++;
          if (cell.type !== 'k') men1++;
        }
      }
    }
  }
}

function makeMove(fromSq, toSq, capSq, ply) {
  const piece = board[fromSq];
  const side = PIECE_SIDE[piece];
  undoPiece[ply] = piece;
  let promoted = false;
  let placed = piece;

  if (piece === P0_MAN && toSq < 36) {
    placed = P0_KING;
    promoted = true;
  } else if (piece === P1_MAN && toSq >= 108) {
    placed = P1_KING;
    promoted = true;
  }

  board[fromSq] = EMPTY;
  board[toSq] = placed;

  const idxFrom = piece * PAD_SIZE + fromSq;
  const idxTo = placed * PAD_SIZE + toSq;
  hashHi ^= zobHi[idxFrom] ^ zobHi[idxTo];
  hashLo ^= zobLo[idxFrom] ^ zobLo[idxTo];

  if (side === 0) {
    evalA += pstA[idxTo] - pstA[idxFrom];
    evalN += pstN[idxTo] - pstN[idxFrom];
    if (promoted) { mat0 += 125; men0--; }
  } else {
    evalA -= pstA[idxTo] - pstA[idxFrom];
    evalN -= pstN[idxTo] - pstN[idxFrom];
    if (promoted) { mat1 += 125; men1--; }
  }

  if (capSq >= 0) {
    const cap = board[capSq];
    undoCap[ply] = cap;
    board[capSq] = EMPTY;
    const idxCap = cap * PAD_SIZE + capSq;
    hashHi ^= zobHi[idxCap];
    hashLo ^= zobLo[idxCap];
    if (side === 0) {
      evalA += pstA[idxCap];
      evalN += pstN[idxCap];
      mat1 -= IS_KING[cap] ? 225 : 100;
      count1--;
      if (!IS_KING[cap]) men1--;
    } else {
      evalA -= pstA[idxCap];
      evalN -= pstN[idxCap];
      mat0 -= IS_KING[cap] ? 225 : 100;
      count0--;
      if (!IS_KING[cap]) men0--;
    }
  } else {
    undoCap[ply] = 0;
  }

  return promoted;
}

function undoMove(fromSq, toSq, capSq, ply) {
  const piece = undoPiece[ply];
  const placed = board[toSq];
  const side = PIECE_SIDE[piece];
  const promoted = placed !== piece;

  board[fromSq] = piece;
  board[toSq] = EMPTY;

  const idxFrom = piece * PAD_SIZE + fromSq;
  const idxTo = placed * PAD_SIZE + toSq;
  hashHi ^= zobHi[idxFrom] ^ zobHi[idxTo];
  hashLo ^= zobLo[idxFrom] ^ zobLo[idxTo];

  if (side === 0) {
    evalA -= pstA[idxTo] - pstA[idxFrom];
    evalN -= pstN[idxTo] - pstN[idxFrom];
    if (promoted) { mat0 -= 125; men0++; }
  } else {
    evalA += pstA[idxTo] - pstA[idxFrom];
    evalN += pstN[idxTo] - pstN[idxFrom];
    if (promoted) { mat1 -= 125; men1++; }
  }

  if (capSq >= 0) {
    const cap = undoCap[ply];
    board[capSq] = cap;
    const idxCap = cap * PAD_SIZE + capSq;
    hashHi ^= zobHi[idxCap];
    hashLo ^= zobLo[idxCap];
    if (side === 0) {
      evalA -= pstA[idxCap];
      evalN -= pstN[idxCap];
      mat1 += IS_KING[cap] ? 225 : 100;
      count1++;
      if (!IS_KING[cap]) men1++;
    } else {
      evalA += pstA[idxCap];
      evalN += pstN[idxCap];
      mat0 += IS_KING[cap] ? 225 : 100;
      count0++;
      if (!IS_KING[cap]) men0++;
    }
  }
}

function hasCapturesFrom(sq, side) {
  const p = board[sq];
  if (p <= 0 || PIECE_SIDE[p] !== side) return false;
  const enemy = side ^ 1;
  const dStart = IS_KING[p] ? 0 : (side === 0 ? 0 : 2);
  const dEnd = IS_KING[p] ? 4 : (side === 0 ? 2 : 4);
  for (let d = dStart; d < dEnd; d++) {
    const dir = DIRS[d];
    const mid = sq + dir;
    const mp = board[mid];
    if (mp > 0 && PIECE_SIDE[mp] === enemy && board[sq + (dir << 1)] === EMPTY) {
      return true;
    }
  }
  return false;
}

function hasAnyNormalMove(side) {
  for (let i = 0; i < CELLS; i++) {
    const sq = innerSq[i];
    const p = board[sq];
    if (p <= 0 || PIECE_SIDE[p] !== side) continue;
    const dStart = IS_KING[p] ? 0 : (side === 0 ? 0 : 2);
    const dEnd = IS_KING[p] ? 4 : (side === 0 ? 2 : 4);
    for (let d = dStart; d < dEnd; d++) {
      if (board[sq + DIRS[d]] === EMPTY) return true;
    }
  }
  return false;
}

function genCapturesFrom(sq, side, base, count) {
  const p = board[sq];
  if (p <= 0 || PIECE_SIDE[p] !== side) return count;
  const enemy = side ^ 1;
  const dStart = IS_KING[p] ? 0 : (side === 0 ? 0 : 2);
  const dEnd = IS_KING[p] ? 4 : (side === 0 ? 2 : 4);
  for (let d = dStart; d < dEnd; d++) {
    const dir = DIRS[d];
    const mid = sq + dir;
    const mp = board[mid];
    if (mp > 0 && PIECE_SIDE[mp] === enemy) {
      const land = sq + (dir << 1);
      if (board[land] === EMPTY) {
        moveFrom[base + count] = sq;
        moveTo[base + count] = land;
        moveCap[base + count] = mid;
        count++;
      }
    }
  }
  return count;
}

function genTurnMoves(side, contSq, ply) {
  const base = ply * MAX_MOVES_PLY;
  let capCount = 0;

  if (contSq >= 0) {
    return genCapturesFrom(contSq, side, base, 0);
  }

  for (let i = 0; i < CELLS; i++) {
    const sq = innerSq[i];
    const p = board[sq];
    if (p <= 0 || PIECE_SIDE[p] !== side) continue;
    capCount = genCapturesFrom(sq, side, base, capCount);
  }
  if (capCount > 0) return capCount;

  let normCount = 0;
  for (let i = 0; i < CELLS; i++) {
    const sq = innerSq[i];
    const p = board[sq];
    if (p <= 0 || PIECE_SIDE[p] !== side) continue;
    const dStart = IS_KING[p] ? 0 : (side === 0 ? 0 : 2);
    const dEnd = IS_KING[p] ? 4 : (side === 0 ? 2 : 4);
    for (let d = dStart; d < dEnd; d++) {
      const to = sq + DIRS[d];
      if (board[to] === EMPTY) {
        moveFrom[base + normCount] = sq;
        moveTo[base + normCount] = to;
        moveCap[base + normCount] = -1;
        normCount++;
      }
    }
  }
  return normCount;
}

function genAllCaptures(side, contSq, ply) {
  const base = ply * MAX_MOVES_PLY;
  if (contSq >= 0) return genCapturesFrom(contSq, side, base, 0);
  let capCount = 0;
  for (let i = 0; i < CELLS; i++) {
    const sq = innerSq[i];
    const p = board[sq];
    if (p <= 0 || PIECE_SIDE[p] !== side) continue;
    capCount = genCapturesFrom(sq, side, base, capCount);
  }
  return capCount;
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
    let t = moveFrom[base + start]; moveFrom[base + start] = moveFrom[base + bestIdx]; moveFrom[base + bestIdx] = t;
    t = moveTo[base + start]; moveTo[base + start] = moveTo[base + bestIdx]; moveTo[base + bestIdx] = t;
    t = moveCap[base + start]; moveCap[base + start] = moveCap[base + bestIdx]; moveCap[base + bestIdx] = t;
    t = moveScore[base + start]; moveScore[base + start] = moveScore[base + bestIdx]; moveScore[base + bestIdx] = t;
  }
}

// =========================================================================
// Part A: exact same evaluation, multi-jump depth rules, and PICK as original
// =========================================================================

function scoreMovesPartA(base, count, side, ply) {
  const k1 = killer1[ply];
  const k2 = killer2[ply];
  const hOff = side << 12;
  for (let i = 0; i < count; i++) {
    const f = moveFrom[base + i];
    const t = moveTo[base + i];
    const key = (f << 8) | t;
    if (key === k1) moveScore[base + i] = 1000000;
    else if (key === k2) moveScore[base + i] = 900000;
    else {
      const cap = moveCap[base + i];
      let s = history[hOff | (sqInnerIdx[f] << 6) | sqInnerIdx[t]];
      if (cap >= 0) s += 50000 + (IS_KING[board[cap]] ? 5000 : 1000);
      const p = board[f];
      if ((p === P0_MAN && t < 36) || (p === P1_MAN && t >= 108)) s += 20000;
      moveScore[base + i] = s;
    }
  }
}

function searchPartA(side, contSq, depth, alpha, beta, ply) {
  if (canAbort && (++nodes & 1023) === 0 && performance.now() >= deadline) {
    aborted = true;
    return 0;
  }

  const base = ply * MAX_MOVES_PLY;
  const count = genTurnMoves(side, contSq, ply);
  if (count === 0) return -10000 - depth;
  if (depth <= 0 && contSq < 0) return side === 0 ? evalA : -evalA;

  if (count > 1) scoreMovesPartA(base, count, side, ply);

  let best = -INF;
  for (let i = 0; i < count; i++) {
    if (count > 1) pickNextMove(base, i, count);
    const f = moveFrom[base + i];
    const t = moveTo[base + i];
    const cap = moveCap[base + i];

    const promoted = makeMove(f, t, cap, ply);
    let nextCont = -1;
    if (cap >= 0 && !promoted && hasCapturesFrom(t, side)) {
      nextCont = t;
    }

    let val;
    if (nextCont >= 0) {
      val = searchPartA(side, nextCont, depth, alpha, beta, ply + 1);
    } else {
      val = -searchPartA(side ^ 1, -1, depth - 1, -beta, -alpha, ply + 1);
    }

    undoMove(f, t, cap, ply);
    if (aborted) return 0;

    if (val > best) best = val;
    if (best > alpha) alpha = best;
    if (alpha >= beta) {
      const key = (f << 8) | t;
      if (key !== killer1[ply]) {
        killer2[ply] = killer1[ply];
        killer1[ply] = key;
      }
      history[(side << 12) | (sqInnerIdx[f] << 6) | sqInnerIdx[t]] += (depth > 0 ? depth : 1) * (depth > 0 ? depth : 1);
      break;
    }
  }

  return best;
}

function resolveContSq(state) {
  if (!state.mustCapture) return -1;
  if (state._lastCaptureRow != null && state._lastCaptureCol != null) {
    return (state._lastCaptureRow + 2) * STRIDE + (state._lastCaptureCol + 2);
  }
  if (Array.isArray(state.legalMoves) && state.legalMoves.length > 0) {
    const f = state.legalMoves[0].from;
    return (f.row + 2) * STRIDE + (f.col + 2);
  }
  if (Array.isArray(state.moveHistory) && state.moveHistory.length > 0) {
    const t = state.moveHistory[state.moveHistory.length - 1].to;
    return (t.row + 2) * STRIDE + (t.col + 2);
  }
  return -1;
}

function runPartA(state, side) {
  loadBoard(state.board, side);
  const contSq = resolveContSq(state);
  const rootCount = genTurnMoves(side, contSq, 0);

  if (rootCount === 0) {
    if (contSq >= 0 && Array.isArray(state.legalMoves) && state.legalMoves.length > 0) {
      const lm = state.legalMoves;
      if (lm.length === 1) return { from: lm[0].from, to: lm[0].to };
      const p = lm[Math.floor(Math.random() * lm.length)];
      return { from: p.from, to: p.to };
    }
    return null;
  }

  if (rootCount === 1) {
    return {
      from: { row: sqRow[moveFrom[0]], col: sqCol[moveFrom[0]] },
      to: { row: sqRow[moveTo[0]], col: sqCol[moveTo[0]] },
    };
  }

  const diff = getDifficulty(state);
  if (diff === 'random') {
    const idx = Math.floor(Math.random() * rootCount);
    return {
      from: { row: sqRow[moveFrom[idx]], col: sqCol[moveFrom[idx]] },
      to: { row: sqRow[moveTo[idx]], col: sqCol[moveTo[idx]] },
    };
  }

  const rootFrom = new Int16Array(rootCount);
  const rootTo = new Int16Array(rootCount);
  const rootCap = new Int16Array(rootCount);
  for (let i = 0; i < rootCount; i++) {
    rootFrom[i] = moveFrom[i];
    rootTo[i] = moveTo[i];
    rootCap[i] = moveCap[i];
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
          let t = rootFrom[i]; rootFrom[i] = rootFrom[b]; rootFrom[b] = t;
          t = rootTo[i]; rootTo[i] = rootTo[b]; rootTo[b] = t;
          t = rootCap[i]; rootCap[i] = rootCap[b]; rootCap[b] = t;
          t = prevScores[i]; prevScores[i] = prevScores[b]; prevScores[b] = t;
        }
      }
    }

    if (onlyBest) {
      let best = -INF;
      const tied = [];
      for (let i = 0; i < rootCount; i++) {
        const f = rootFrom[i], t = rootTo[i], cap = rootCap[i];
        const promoted = makeMove(f, t, cap, 0);
        let nextCont = -1;
        if (cap >= 0 && !promoted && hasCapturesFrom(t, side)) nextCont = t;

        let val;
        if (i === 0) {
          val = nextCont >= 0
            ? searchPartA(side, nextCont, d - 1, -INF, INF, 1)
            : -searchPartA(side ^ 1, -1, d - 1, -INF, INF, 1);
        } else {
          val = nextCont >= 0
            ? searchPartA(side, nextCont, d - 1, best - 1, best + 1, 1)
            : -searchPartA(side ^ 1, -1, d - 1, -(best + 1), -(best - 1), 1);
          if (!aborted && val >= best + 1) {
            val = nextCont >= 0
              ? searchPartA(side, nextCont, d - 1, best, INF, 1)
              : -searchPartA(side ^ 1, -1, d - 1, -INF, -best, 1);
          }
        }
        undoMove(f, t, cap, 0);
        if (aborted) break;

        curScores[i] = val;
        const moveObj = {
          from: { row: sqRow[f], col: sqCol[f] },
          to: { row: sqRow[t], col: sqCol[t] },
        };
        if (val > best) {
          best = val;
          tied.length = 0;
          tied.push({ move: moveObj, score: val });
        } else if (val === best) {
          tied.push({ move: moveObj, score: val });
        }
      }
      if (aborted) break;
      lastFinishedCands = tied;
      for (let i = 0; i < rootCount; i++) prevScores[i] = curScores[i];
    } else {
      const cands = [];
      for (let i = 0; i < rootCount; i++) {
        const f = rootFrom[i], t = rootTo[i], cap = rootCap[i];
        const promoted = makeMove(f, t, cap, 0);
        let nextCont = -1;
        if (cap >= 0 && !promoted && hasCapturesFrom(t, side)) nextCont = t;

        const val = nextCont >= 0
          ? searchPartA(side, nextCont, d - 1, -INF, INF, 1)
          : -searchPartA(side ^ 1, -1, d - 1, -INF, INF, 1);
        undoMove(f, t, cap, 0);
        if (aborted) break;

        curScores[i] = val;
        cands.push({
          move: {
            from: { row: sqRow[f], col: sqCol[f] },
            to: { row: sqRow[t], col: sqCol[t] },
          },
          score: val,
        });
      }
      if (aborted) break;
      lastFinishedCands = cands;
      for (let i = 0; i < rootCount; i++) prevScores[i] = curScores[i];
    }
  }

  return pickFor(state, lastFinishedCands, PICK);
}

// =========================================================================
// Part B: Nightmare evaluation, quiescence, PVS, TT, repetition avoidance
// =========================================================================

// Back-row dark squares:
// Side 0 home row 7: (7,0)=110, (7,2)=112, (7,4)=114, (7,6)=116
// Side 1 home row 0: (0,1)=27,  (0,3)=29,  (0,5)=31,  (0,7)=33
function evaluateNightmare(side) {
  let score0 = evalN;

  // Back-row guard (important while opponent has unpromoted men)
  if (men1 > 0) {
    let guard0 = 0;
    if (board[110] === P0_MAN) guard0 += 8;
    if (board[112] === P0_MAN) guard0 += 12;
    if (board[114] === P0_MAN) guard0 += 10;
    if (board[116] === P0_MAN) guard0 += 12;
    if (board[112] === P0_MAN && board[116] === P0_MAN) guard0 += 14; // golden bridge
    score0 += guard0;
  }
  if (men0 > 0) {
    let guard1 = 0;
    if (board[27] === P1_MAN) guard1 += 12;
    if (board[29] === P1_MAN) guard1 += 10;
    if (board[31] === P1_MAN) guard1 += 12;
    if (board[33] === P1_MAN) guard1 += 8;
    if (board[27] === P1_MAN && board[31] === P1_MAN) guard1 += 14;
    score0 -= guard1;
  }

  // King mobility (empty diagonal steps per king)
  if (count0 > men0 || count1 > men1) {
    let kingMob0 = 0;
    let kingMob1 = 0;
    for (let i = 0; i < CELLS; i++) {
      const sq = innerSq[i];
      const p = board[sq];
      if (p === P0_KING) {
        let m = 0;
        if (board[sq + DIRS[0]] === EMPTY) m++;
        if (board[sq + DIRS[1]] === EMPTY) m++;
        if (board[sq + DIRS[2]] === EMPTY) m++;
        if (board[sq + DIRS[3]] === EMPTY) m++;
        kingMob0 += m * 9;
      } else if (p === P1_KING) {
        let m = 0;
        if (board[sq + DIRS[0]] === EMPTY) m++;
        if (board[sq + DIRS[1]] === EMPTY) m++;
        if (board[sq + DIRS[2]] === EMPTY) m++;
        if (board[sq + DIRS[3]] === EMPTY) m++;
        kingMob1 += m * 9;
      }
    }
    score0 += kingMob0 - kingMob1;
  }

  // Trade when ahead (antisymmetric: rewards fewer total pieces when ahead in material)
  const matDiff0 = mat0 - mat1;
  if (matDiff0 !== 0) {
    const totalPieces = count0 + count1;
    score0 += ((matDiff0 * (24 - totalPieces)) / 48) | 0;
  }

  return side === 0 ? score0 : -score0;
}

function buildMoveHistoryHashes(state) {
  histHashLen = 0;
  const mh = state.moveHistory;
  if (!Array.isArray(mh) || mh.length === 0) return;

  let hHi = hashHi;
  let hLo = hashLo;
  for (let i = mh.length - 1; i >= 0 && histHashLen < 96; i--) {
    const m = mh[i];
    if (!m || !m.piece || m.piece.type !== 'k') break;
    if (m.captures && m.captures.length > 0) break;

    const p = m.piece.side === 0 ? P0_KING : P1_KING;
    const fSq = (m.from.row + 2) * STRIDE + (m.from.col + 2);
    const tSq = (m.to.row + 2) * STRIDE + (m.to.col + 2);
    hHi ^= zobHi[p * PAD_SIZE + tSq] ^ zobHi[p * PAD_SIZE + fSq] ^ zobTurnHi;
    hLo ^= zobLo[p * PAD_SIZE + tSq] ^ zobLo[p * PAD_SIZE + fSq] ^ zobTurnLo;

    histHashHi[histHashLen] = hHi;
    histHashLo[histHashLen] = hLo;
    histHashLen++;
  }
}

function isRepetition(ply) {
  if (pathIrrev[ply - 1]) return false;
  for (let i = ply - 2; i >= 0; i--) {
    if (pathIrrev[i]) return false;
    if (pathHashHi[i] === hashHi && pathHashLo[i] === hashLo) return true;
  }
  for (let i = 0; i < histHashLen; i++) {
    if (histHashHi[i] === hashHi && histHashLo[i] === hashLo) return true;
  }
  return false;
}

function scoreCapturesNightmare(base, count) {
  for (let i = 0; i < count; i++) {
    const f = moveFrom[base + i];
    const t = moveTo[base + i];
    const cap = moveCap[base + i];
    let s = IS_KING[board[cap]] ? 10000 : 4000;
    const p = board[f];
    if ((p === P0_MAN && t < 36) || (p === P1_MAN && t >= 108)) s += 5000;
    moveScore[base + i] = s;
  }
}

function quiesce(side, contSq, alpha, beta, ply) {
  if (canAbort && (++nodes & 1023) === 0 && performance.now() >= deadline) {
    aborted = true;
    return 0;
  }
  if (ply >= MAX_PLY - 2) return evaluateNightmare(side);

  const base = ply * MAX_MOVES_PLY;
  const count = genAllCaptures(side, contSq, ply);

  if (count === 0) {
    if (contSq >= 0) return -(WIN_SCORE - ply);
    if (!hasAnyNormalMove(side)) return -(WIN_SCORE - ply);
    return evaluateNightmare(side);
  }

  if (count > 1) scoreCapturesNightmare(base, count);

  let best = -INF;
  for (let i = 0; i < count; i++) {
    if (count > 1) pickNextMove(base, i, count);
    const f = moveFrom[base + i];
    const t = moveTo[base + i];
    const cap = moveCap[base + i];

    const promoted = makeMove(f, t, cap, ply);
    let nextCont = -1;
    if (!promoted && hasCapturesFrom(t, side)) nextCont = t;

    let val;
    if (nextCont >= 0) {
      val = quiesce(side, nextCont, alpha, beta, ply + 1);
    } else {
      hashHi ^= zobTurnHi;
      hashLo ^= zobTurnLo;
      val = -quiesce(side ^ 1, -1, -beta, -alpha, ply + 1);
      hashHi ^= zobTurnHi;
      hashLo ^= zobTurnLo;
    }

    undoMove(f, t, cap, ply);
    if (aborted) return 0;

    if (val > best) best = val;
    if (val > alpha) {
      alpha = val;
      if (alpha >= beta) break;
    }
  }

  return best;
}

function scoreMovesNightmare(base, count, side, ply, ttKey) {
  const k1 = killer1[ply];
  const k2 = killer2[ply];
  const hOff = side << 12;
  for (let i = 0; i < count; i++) {
    const f = moveFrom[base + i];
    const t = moveTo[base + i];
    const key = (f << 8) | t;
    if (key === ttKey) {
      moveScore[base + i] = 10000000;
    } else {
      const cap = moveCap[base + i];
      let s = history[hOff | (sqInnerIdx[f] << 6) | sqInnerIdx[t]];
      if (cap >= 0) s += 2000000 + (IS_KING[board[cap]] ? 50000 : 10000);
      const p = board[f];
      if ((p === P0_MAN && t < 36) || (p === P1_MAN && t >= 108)) s += 500000;
      if (key === k1) s += 300000;
      else if (key === k2) s += 150000;
      if (isCenter4[t]) s += 40;
      moveScore[base + i] = s;
    }
  }
}

function pvsNightmare(depth, alpha, beta, side, contSq, ply) {
  if (canAbort && (++nodes & 1023) === 0 && performance.now() >= deadline) {
    aborted = true;
    return 0;
  }

  if (ply >= MAX_PLY - 2) return evaluateNightmare(side);

  if (ply > 0 && contSq < 0 && isRepetition(ply)) {
    return 0;
  }

  pathHashHi[ply] = hashHi;
  pathHashLo[ply] = hashLo;

  // Include mid-jump origin square in TT hash
  const cHi = contSq >= 0 ? zobContHi[contSq] : 0;
  const cLo = contSq >= 0 ? zobContLo[contSq] : 0;
  const qHi = hashHi ^ cHi;
  const qLo = hashLo ^ cLo;

  const origAlpha = alpha;
  const idx = qLo & TT_MASK;
  let ttKey = -1;
  if (ttKeyHi[idx] === qHi && ttKeyLo[idx] === qLo) {
    ttKey = ttMove[idx];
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

  if (depth <= 0 && contSq < 0) {
    return quiesce(side, -1, alpha, beta, ply);
  }

  const base = ply * MAX_MOVES_PLY;
  const count = genTurnMoves(side, contSq, ply);
  if (count === 0) return -(WIN_SCORE - ply);

  if (count > 1) scoreMovesNightmare(base, count, side, ply, ttKey);

  let best = -INF;
  let bestKey = -1;

  for (let i = 0; i < count; i++) {
    if (count > 1) pickNextMove(base, i, count);
    const f = moveFrom[base + i];
    const t = moveTo[base + i];
    const cap = moveCap[base + i];
    const isManMove = !IS_KING[board[f]];

    const promoted = makeMove(f, t, cap, ply);
    pathIrrev[ply] = (cap >= 0 || isManMove) ? 1 : 0;

    let nextCont = -1;
    if (cap >= 0 && !promoted && hasCapturesFrom(t, side)) nextCont = t;

    let val;
    if (nextCont >= 0) {
      if (i === 0) {
        val = pvsNightmare(depth, alpha, beta, side, nextCont, ply + 1);
      } else {
        val = pvsNightmare(depth, alpha, alpha + 1, side, nextCont, ply + 1);
        if (!aborted && val > alpha && val < beta) {
          val = pvsNightmare(depth, alpha, beta, side, nextCont, ply + 1);
        }
      }
    } else {
      hashHi ^= zobTurnHi;
      hashLo ^= zobTurnLo;
      if (i === 0) {
        val = -pvsNightmare(depth - 1, -beta, -alpha, side ^ 1, -1, ply + 1);
      } else {
        val = -pvsNightmare(depth - 1, -alpha - 1, -alpha, side ^ 1, -1, ply + 1);
        if (!aborted && val > alpha && val < beta) {
          val = -pvsNightmare(depth - 1, -beta, -alpha, side ^ 1, -1, ply + 1);
        }
      }
      hashHi ^= zobTurnHi;
      hashLo ^= zobTurnLo;
    }

    undoMove(f, t, cap, ply);
    if (aborted) return 0;

    if (val > best) {
      best = val;
      bestKey = (f << 8) | t;
      if (val > alpha) {
        alpha = val;
        if (alpha >= beta) {
          if (bestKey !== killer1[ply]) {
            killer2[ply] = killer1[ply];
            killer1[ply] = bestKey;
          }
          const d = depth > 0 ? depth : 1;
          history[(side << 12) | (sqInnerIdx[f] << 6) | sqInnerIdx[t]] += d * d;
          break;
        }
      }
    }
  }

  if (ttAge[idx] !== currentAge || ttDepth[idx] <= depth) {
    let storeScore = best;
    if (storeScore > WIN_THRESHOLD) storeScore += ply;
    else if (storeScore < -WIN_THRESHOLD) storeScore -= ply;

    ttKeyHi[idx] = qHi;
    ttKeyLo[idx] = qLo;
    ttScore[idx] = storeScore;
    ttDepth[idx] = depth;
    ttFlag[idx] = best <= origAlpha ? TT_UPPER : best >= beta ? TT_LOWER : TT_EXACT;
    ttAge[idx] = currentAge;
    ttMove[idx] = bestKey;
  }

  return best;
}

function runNightmare(state, side) {
  loadBoard(state.board, side);
  const contSq = resolveContSq(state);
  const rootCount = genTurnMoves(side, contSq, 0);

  if (rootCount === 0) {
    if (contSq >= 0 && Array.isArray(state.legalMoves) && state.legalMoves.length > 0) {
      const lm = state.legalMoves;
      return { from: lm[0].from, to: lm[0].to };
    }
    return null;
  }

  if (rootCount === 1) {
    return {
      from: { row: sqRow[moveFrom[0]], col: sqCol[moveFrom[0]] },
      to: { row: sqRow[moveTo[0]], col: sqCol[moveTo[0]] },
    };
  }

  buildMoveHistoryHashes(state);

  const rootFrom = new Int16Array(rootCount);
  const rootTo = new Int16Array(rootCount);
  const rootCap = new Int16Array(rootCount);
  for (let i = 0; i < rootCount; i++) {
    rootFrom[i] = moveFrom[i];
    rootTo[i] = moveTo[i];
    rootCap[i] = moveCap[i];
  }

  const budget = (state._options && state._options.botMs) || 350;
  const start = performance.now();
  deadline = start + budget;
  const softDeadline = start + budget * 0.8;

  nextAge();
  killer1.fill(-1);
  killer2.fill(-1);
  history.fill(0);
  nodes = 0;

  pathHashHi[0] = hashHi;
  pathHashLo[0] = hashLo;

  let bestFrom = rootFrom[0], bestTo = rootTo[0];

  for (let d = 1; d <= 30; d++) {
    if (d > 1 && performance.now() >= softDeadline) break;
    aborted = false;
    canAbort = d > 1;

    // Best move from previous depth first
    for (let i = 1; i < rootCount; i++) {
      if (rootFrom[i] === bestFrom && rootTo[i] === bestTo) {
        const tf = rootFrom[i], tt = rootTo[i], tc = rootCap[i];
        for (let j = i; j > 0; j--) {
          rootFrom[j] = rootFrom[j - 1];
          rootTo[j] = rootTo[j - 1];
          rootCap[j] = rootCap[j - 1];
        }
        rootFrom[0] = tf; rootTo[0] = tt; rootCap[0] = tc;
        break;
      }
    }

    let alpha = -INF;
    let bestF = rootFrom[0], bestT = rootTo[0];
    let firstDone = false;

    for (let i = 0; i < rootCount; i++) {
      const f = rootFrom[i], t = rootTo[i], cap = rootCap[i];
      const isManMove = !IS_KING[board[f]];
      const promoted = makeMove(f, t, cap, 0);
      pathIrrev[0] = (cap >= 0 || isManMove) ? 1 : 0;

      let nextCont = -1;
      if (cap >= 0 && !promoted && hasCapturesFrom(t, side)) nextCont = t;

      let val;
      if (nextCont >= 0) {
        if (i === 0) {
          val = pvsNightmare(d - 1, -INF, INF, side, nextCont, 1);
        } else {
          val = pvsNightmare(d - 1, alpha, alpha + 1, side, nextCont, 1);
          if (!aborted && val > alpha) {
            val = pvsNightmare(d - 1, alpha, INF, side, nextCont, 1);
          }
        }
      } else {
        hashHi ^= zobTurnHi;
        hashLo ^= zobTurnLo;
        if (i === 0) {
          val = -pvsNightmare(d - 1, -INF, INF, side ^ 1, -1, 1);
        } else {
          val = -pvsNightmare(d - 1, -alpha - 1, -alpha, side ^ 1, -1, 1);
          if (!aborted && val > alpha) {
            val = -pvsNightmare(d - 1, -INF, -alpha, side ^ 1, -1, 1);
          }
        }
        hashHi ^= zobTurnHi;
        hashLo ^= zobTurnLo;
      }

      undoMove(f, t, cap, 0);
      if (aborted) break;

      if (i === 0) firstDone = true;
      if (val > alpha) {
        alpha = val;
        bestF = f;
        bestT = t;
      }
    }

    if (!aborted || (firstDone && (bestF !== rootFrom[0] || bestT !== rootTo[0]))) {
      bestFrom = bestF;
      bestTo = bestT;
    }
    if (aborted) break;
    if (alpha > WIN_THRESHOLD) break;
  }

  return {
    from: { row: sqRow[bestFrom], col: sqCol[bestFrom] },
    to: { row: sqRow[bestTo], col: sqCol[bestTo] },
  };
}

exports.createBot = function(playerIndex) {
  return {
    name: botName(playerIndex, 'zh'),
    playerIndex: playerIndex,
    getMove: function(state) {
      if (isNightmare(state)) {
        return runNightmare(state, playerIndex);
      }
      return runPartA(state, playerIndex);
    },
  };
};
