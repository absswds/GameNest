// bots/chinesechess.js — AI for 中国象棋
// Minimax with alpha-beta pruning, depth 2-3, simple material evaluation

const ROWS = 10, COLS = 9;

const { botName } = require('./lib/bot-name');
const { getDepth, isNightmare, pickFor } = require('./lib/difficulty');
const { chooseMove: chooseNightmareMove } = require('./lib/xiangqi-engine');

exports.name = 'chinesechess';
exports.nightmare = true;

// Piece values for evaluation
const PIECE_VALUES = {
  K: 10000, R: 900, H: 400, C: 450, E: 200, A: 200, P: 100,
};

// Expected value of an unrevealed piece from the 15-piece Jieqi pool:
// (2*900 + 2*400 + 2*450 + 2*200 + 2*200 + 5*100) / 15 = 4800 / 15 = 320
const HIDDEN_VALUE = 320;
const JIEQI_FLIP_BONUS = { P: 35, A: 20, E: 20, H: 10, C: 10, R: 5 };

function isJieqi(state) {
  if (!state) return false;
  if (state.jieqi) return true;
  if (state._options && (state._options.xqJieqi === true || state._options.xqJieqi === 'true')) return true;
  if (Array.isArray(state.board)) {
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++)
        if (state.board[r] && state.board[r][c] && state.board[r][c].hidden) return true;
  }
  return false;
}

function pieceValue(piece) {
  if (!piece) return 0;
  if (piece.hidden) return HIDDEN_VALUE;
  return PIECE_VALUES[piece.type] || 0;
}

// Position bonus tables (simplified — encourage control of center)
const POS_BONUS = {
  // Pawn position bonus (across the river is good)
  P: [
    [0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0],
    [5,5,10,15,15,10,5,5,0],
    [10,10,15,20,20,15,10,10,0],
    [5,5,10,15,15,10,5,5,0],
    [0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0],
  ],
  // Horse prefers central positions
  H: [
    [0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0],
    [0,5,15,15,15,15,15,5,0],
    [0,5,15,20,20,20,15,5,0],
    [0,5,15,20,25,20,15,5,0],
    [0,5,15,20,25,20,15,5,0],
    [0,5,15,20,20,20,15,5,0],
    [0,5,15,15,15,15,15,5,0],
    [0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0],
  ],
  // Cannon likes to be behind pawns
  C: [
    [0,0,0,0,0,0,0,0,0],
    [0,0,5,5,5,5,5,0,0],
    [0,5,10,10,10,10,10,5,0],
    [0,5,10,15,15,15,10,5,0],
    [0,5,10,15,20,15,10,5,0],
    [0,5,10,15,20,15,10,5,0],
    [0,5,10,15,15,15,10,5,0],
    [0,5,10,10,10,10,10,5,0],
    [0,0,5,5,5,5,5,0,0],
    [0,0,0,0,0,0,0,0,0],
  ],
};

function evaluateBoard(board, side) {
  let score = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      let val, bonus;
      if (piece.hidden) {
        val = HIDDEN_VALUE;
        bonus = 0;
      } else {
        val = PIECE_VALUES[piece.type] || 0;
        bonus = (POS_BONUS[piece.type] ? POS_BONUS[piece.type][r][c] : 0) || 0;
      }
      if (piece.side === side) {
        score += val + bonus;
      } else {
        score -= val + bonus;
      }
    }
  }
  return score;
}

// We need to replicate move generation from the game module
// For the bot, we import from game module at runtime by referencing global state
// Actually, let's embed the move logic here to keep bot independent

function inBounds(r, c) { return r >= 0 && r < ROWS && c >= 0 && c < COLS; }

function findKing(board, side) {
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (board[r][c] && !board[r][c].hidden && board[r][c].type === 'K' && board[r][c].side === side)
        return { row: r, col: c };
  return null;
}

function getPieceMoves(board, r, c, jieqi) {
  const piece = board[r][c];
  if (!piece) return [];
  const side = piece.side;
  const type = (piece.hidden && piece.moveType) ? piece.moveType : piece.type;
  const freeAE = !!(jieqi && !piece.hidden);
  const moves = [];

  function addIfValid(tr, tc) {
    if (!inBounds(tr, tc)) return;
    const target = board[tr][tc];
    if (target && target.side === side) return;
    moves.push({ fromRow: r, fromCol: c, toRow: tr, toCol: tc });
  }

  switch (type) {
    case 'K': {
      const p = side === 0 ? { rMin: 7, rMax: 9, cMin: 3, cMax: 5 } : { rMin: 0, rMax: 2, cMin: 3, cMax: 5 };
      for (const [dr, dc] of [[0,1],[0,-1],[1,0],[-1,0]]) {
        const nr = r + dr, nc = c + dc;
        if (nr >= p.rMin && nr <= p.rMax && nc >= p.cMin && nc <= p.cMax) addIfValid(nr, nc);
      }
      break;
    }
    case 'A': {
      if (freeAE) {
        for (const [dr, dc] of [[1,1],[1,-1],[-1,1],[-1,-1]]) addIfValid(r + dr, c + dc);
      } else {
        const p = side === 0 ? { rMin: 7, rMax: 9, cMin: 3, cMax: 5 } : { rMin: 0, rMax: 2, cMin: 3, cMax: 5 };
        for (const [dr, dc] of [[1,1],[1,-1],[-1,1],[-1,-1]]) {
          const nr = r + dr, nc = c + dc;
          if (nr >= p.rMin && nr <= p.rMax && nc >= p.cMin && nc <= p.cMax) addIfValid(nr, nc);
        }
      }
      break;
    }
    case 'E': {
      const home = side === 0 ? [5,6,7,8,9] : [0,1,2,3,4];
      const steps = [[2,2],[2,-2],[-2,2],[-2,-2]];
      const eyes = [[1,1],[1,-1],[-1,1],[-1,-1]];
      for (let i = 0; i < 4; i++) {
        const nr = r + steps[i][0], nc = c + steps[i][1];
        const er = r + eyes[i][0], ec = c + eyes[i][1];
        if (inBounds(nr, nc) && (freeAE || home.includes(nr)) && !board[er][ec]) addIfValid(nr, nc);
      }
      break;
    }
    case 'H': {
      const steps = [
        [-2,-1,-1,0],[-2,1,-1,0],[2,-1,1,0],[2,1,1,0],
        [-1,-2,0,-1],[-1,2,0,1],[1,-2,0,-1],[1,2,0,1],
      ];
      for (const [dr, dc, lr, lc] of steps) {
        if (inBounds(r + dr, c + dc) && !board[r + lr][c + lc]) addIfValid(r + dr, c + dc);
      }
      break;
    }
    case 'R': {
      for (const [dr, dc] of [[0,1],[0,-1],[1,0],[-1,0]]) {
        for (let i = 1; i < 10; i++) {
          const nr = r + dr * i, nc = c + dc * i;
          if (!inBounds(nr, nc)) break;
          if (board[nr][nc]) {
            if (board[nr][nc].side !== side) addIfValid(nr, nc);
            break;
          }
          addIfValid(nr, nc);
        }
      }
      break;
    }
    case 'C': {
      for (const [dr, dc] of [[0,1],[0,-1],[1,0],[-1,0]]) {
        for (let i = 1; i < 10; i++) {
          const nr = r + dr * i, nc = c + dc * i;
          if (!inBounds(nr, nc)) break;
          if (!board[nr][nc]) {
            addIfValid(nr, nc);
          } else {
            for (let j = i + 1; j < 10; j++) {
              const cr = r + dr * j, cc = c + dc * j;
              if (!inBounds(cr, cc)) break;
              if (board[cr][cc]) {
                if (board[cr][cc].side !== side) addIfValid(cr, cc);
                break;
              }
            }
            break;
          }
        }
      }
      break;
    }
    case 'P': {
      const fwd = side === 0 ? -1 : 1;
      const home = side === 0 ? [5,6,7,8,9] : [0,1,2,3,4];
      addIfValid(r + fwd, c);
      if (!home.includes(r)) { addIfValid(r, c - 1); addIfValid(r, c + 1); }
      break;
    }
  }
  return moves;
}

const LINES = [[0, 1], [0, -1], [1, 0], [-1, 0]];
const DIAGS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
// Where a horse would attack from: its square and the leg next to it, both seen from the king
const HORSES = [];
for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) HORSES.push([2 * a, b, a, b], [a, 2 * b, a, b]);

// Is the king attacked, or does it face the other king? Looks outward from the king: listing every
// enemy move instead took most of the bot's thinking time.
function isInCheck(board, side, jieqi) {
  const king = findKing(board, side);
  if (!king) return true;
  const { row, col } = king;
  for (const [dr, dc] of LINES) {
    let seen = 0;
    for (let r = row + dr, c = col + dc; seen < 2 && inBounds(r, c); r += dr, c += dc) {
      const p = board[r][c];
      if (!p) continue;
      seen++;
      if (p.side === side) continue;
      const pt = (p.hidden && p.moveType) ? p.moveType : p.type;
      if (seen === 2) { if (pt === 'C') return true; continue; }
      if (pt === 'R' || (pt === 'K' && dc === 0)) return true;
      if (pt === 'P' && Math.abs(r - row) + Math.abs(c - col) === 1) {
        // sideways, or straight ahead: a soldier walks towards the other side of the board
        if (dr === 0 || dr === (p.side === 0 ? 1 : -1)) return true;
      }
    }
  }
  for (const [dr, dc, lr, lc] of HORSES) {
    const r = row + dr, c = col + dc;
    const p = inBounds(r, c) && board[r][c];
    if (p && p.side !== side && !board[row + lr][col + lc]) {
      const pt = (p.hidden && p.moveType) ? p.moveType : p.type;
      if (pt === 'H') return true;
    }
  }
  // In Jieqi, revealed advisors and elephants can attack the enemy king diagonally
  if (jieqi) {
    for (const [dr, dc] of DIAGS) {
      const ar = row + dr, ac = col + dc;
      const ap = inBounds(ar, ac) && board[ar][ac];
      if (ap && !ap.hidden && ap.side !== side && ap.type === 'A') return true;
      const er = row + 2 * dr, ec = col + 2 * dc;
      const ep = inBounds(er, ec) && board[er][ec];
      if (ep && !ep.hidden && ep.side !== side && ep.type === 'E' && !board[ar][ac]) return true;
    }
  }
  return false;
}

function applyMove(board, move) {
  const captured = board[move.toRow][move.toCol];
  board[move.toRow][move.toCol] = board[move.fromRow][move.fromCol];
  board[move.fromRow][move.fromCol] = null;
  return captured;
}

function undoMove(board, move, captured) {
  board[move.fromRow][move.fromCol] = board[move.toRow][move.toCol];
  board[move.toRow][move.toCol] = captured;
}

function getLegalMoves(board, side, jieqi) {
  const all = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c] && board[r][c].side === side) {
        for (const m of getPieceMoves(board, r, c, jieqi)) {
          const cap = applyMove(board, m);
          if (!isInCheck(board, side, jieqi)) all.push(m);
          undoMove(board, m, cap);
        }
      }
    }
  }
  return all;
}

// Transposition table
const TT = new Map();

function minimax(board, depth, alpha, beta, maximizing, side, jieqi) {
  if (depth === 0) return evaluateBoard(board, side);

  const key = board.map(r => r.map(c => c ? (c.hidden ? `?${c.moveType}${c.side}` : `${c.type}${c.side}`) : '0').join('')).join('|') + (jieqi ? 'J' : '') + depth + maximizing + side;
  if (TT.has(key)) return TT.get(key);

  const currentSide = maximizing ? side : (side === 0 ? 1 : 0);
  const moves = getLegalMoves(board, currentSide, jieqi);

  if (moves.length === 0) {
    return maximizing ? -99999 + (5 - depth) : 99999 - (5 - depth);
  }

  // Order moves: captures first
  moves.sort((a, b) => pieceValue(board[b.toRow][b.toCol]) - pieceValue(board[a.toRow][a.toCol]));

  const alpha0 = alpha, beta0 = beta;

  if (maximizing) {
    let best = -Infinity;
    for (const move of moves) {
      const cap = applyMove(board, move);
      const val = minimax(board, depth - 1, alpha, beta, false, side, jieqi);
      undoMove(board, move, cap);
      best = Math.max(best, val);
      alpha = Math.max(alpha, val);
      if (alpha >= beta) break;
    }
    if (best > alpha0 && best < beta0) TT.set(key, best); // only exact values
    return best;
  } else {
    let best = Infinity;
    for (const move of moves) {
      const cap = applyMove(board, move);
      const val = minimax(board, depth - 1, alpha, beta, true, side, jieqi);
      undoMove(board, move, cap);
      best = Math.min(best, val);
      beta = Math.min(beta, val);
      if (alpha >= beta) break;
    }
    if (best > alpha0 && best < beta0) TT.set(key, best); // only exact values
    return best;
  }
}

exports.createBot = (playerIndex) => ({
  name: botName(playerIndex, 'zh'),
  playerIndex,
  getMove(state) {
    // Clear TT to prevent memory issues
    if (TT.size > 10000) TT.clear();

    const jieqi = isJieqi(state);
    // In Jieqi mode, immediately strip real identities of all face-down pieces so the bot never peeks.
    const board = state.board.map(row => row.map(cell => {
      if (!cell) return null;
      if (jieqi && cell.hidden) return { type: '?', side: cell.side, hidden: true, moveType: cell.moveType };
      return cell.revealed ? { type: cell.type, side: cell.side, revealed: true } : { type: cell.type, side: cell.side };
    }));
    const side = playerIndex;
    const moves = getLegalMoves(board, side, jieqi);

    if (moves.length === 0) return null;

    if (!jieqi && isNightmare(state)) {
      const nm = chooseNightmareMove(state, side);
      if (nm && moves.some(m =>
        m.fromRow === nm.fromRow && m.fromCol === nm.fromCol &&
        m.toRow === nm.toRow && m.toCol === nm.toCol
      )) {
        return {
          from: { row: nm.fromRow, col: nm.fromCol },
          to: { row: nm.toRow, col: nm.toCol },
        };
      }
    }

    // Order by capture value
    moves.sort((a, b) => pieceValue(board[b.toRow][b.toCol]) - pieceValue(board[a.toRow][a.toCol]));

    const depth = getDepth(state, DEPTHS);
    const seen = state._seen || {};
    const enemy = 1 - side;
    const timeLimit = jieqi ? JIEQI_MAX_MS : MAX_MS;
    const deadline = performance.now() + timeLimit;
    const { positionKey, repetitionResult } = require('../games/chinesechess');
    const scoreAll = (d, until) => {
      const list = [];
      for (const move of moves) {
        if (performance.now() > until) return null;
        const moving = board[move.fromRow][move.fromCol];
        const flipBonus = (jieqi && moving && moving.hidden) ? (JIEQI_FLIP_BONUS[moving.moveType] || 10) : 0;
        const cap = applyMove(board, move);
        let val = minimax(board, d - 1, -Infinity, Infinity, false, side, jieqi) + flipBonus;
        // Don't shuffle back into positions that already happened (avoids endless repetition)
        const key = positionKey(board, enemy, jieqi);
        const times = seen[key] || 0;
        val -= 40 * times;
        // Checking all the way round to the same position loses on its third occurrence: turn off before that
        if (times && state._plies) {
          const plies = state._plies.concat({ key, mover: side, check: isInCheck(board, enemy, jieqi) });
          if (repetitionResult(plies, key) === enemy) val = times >= 2 ? -99990 : val - 3000;
        }
        undoMove(board, move, cap);
        list.push({ move, score: val });
      }
      return list;
    };
    const shallow = scoreAll(depth - 1, Infinity);
    const cands = scoreAll(depth, deadline) || shallow;

    const bestMove = pickFor(state, cands, PICK);

    return {
      from: { row: bestMove.fromRow, col: bestMove.fromCol },
      to: { row: bestMove.toRow, col: bestMove.toCol },
    };
  },
});

// calibrated 2026-10-28 (scripts/bot-tier-eval.js --calibrate, lossK 4): all tiers search depth 3, weaker tiers sample hotter
const DEPTHS = { easy: 3, normal: 3, hard: 3 };
const MAX_MS = 1500; // only slow phones get here: they play the one-ply-shallower scores
const JIEQI_MAX_MS = 800; // keep hard under ~1s a move in Jieqi
const PICK = { temp: { easy: 1000, normal: 120 }, lossK: { easy: 4, normal: 4 } };
