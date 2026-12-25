// bots/tictactoe.js — TicTacToe AI with easy, normal, and minimax hard difficulties
const { botName } = require('./lib/bot-name');
const { pickFor } = require('./lib/difficulty');

exports.name = 'tictactoe';

const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const ORDER = [4, 0, 2, 6, 8, 1, 3, 5, 7];
const DRAW_MOVES = 40;
const WIN = 1000;
const MATE_CUT = 500;
// From `bot-tier-eval.js tictactoe --calibrate` (2026-10-28): hard vs normal 70.6%, normal vs easy 83.1%, hard vs easy 90.6%
const PICK = { temp: { easy: 32, normal: 5.05 }, maxLoss: { easy: 30, normal: 30 } };

function isThreeMode(state) {
  return !!(state && state._options && (state._options.tttThree === true || state._options.tttThree === 'true'));
}

function checkWinner(board) {
  for (const [a, b, c] of LINES) {
    if (board[a] !== null && board[a] === board[b] && board[b] === board[c]) {
      return board[a];
    }
  }
  return null;
}

function countEmpty(board) {
  let n = 0;
  for (let i = 0; i < 9; i++) if (board[i] === null) n++;
  return n;
}

function minimax(board, isMax, me, opp) {
  const winner = checkWinner(board);
  if (winner === me) return 10 + countEmpty(board);
  if (winner === opp) return -10 - countEmpty(board);

  const empty = [];
  for (let i = 0; i < 9; i++) if (board[i] === null) empty.push(i);
  if (empty.length === 0) return 0;

  if (isMax) {
    let best = -Infinity;
    for (const cell of empty) {
      board[cell] = me;
      best = Math.max(best, minimax(board, false, me, opp));
      board[cell] = null;
    }
    return best;
  } else {
    let best = Infinity;
    for (const cell of empty) {
      board[cell] = opp;
      best = Math.min(best, minimax(board, true, me, opp));
      board[cell] = null;
    }
    return best;
  }
}

function extractQueues(state, board) {
  if (Array.isArray(state.marks) && Array.isArray(state.marks[0]) && Array.isArray(state.marks[1])) {
    return [state.marks[0].slice(), state.marks[1].slice()];
  }
  const q0 = [];
  const q1 = [];
  for (let i = 0; i < 9; i++) {
    if (board[i] === 0) q0.push(i);
    else if (board[i] === 1) q1.push(i);
  }
  return [q0, q1];
}

function stateKey(q0, q1, turn, movesLeft, depth) {
  let k = turn;
  for (let i = 0; i < 3; i++) k = (k << 4) | (i < q0.length ? q0[i] : 15);
  for (let i = 0; i < 3; i++) k = (k << 4) | (i < q1.length ? q1[i] : 15);
  const remTag = movesLeft <= depth ? movesLeft : 63;
  return k * 64 + remTag;
}

function flipBound(b) {
  if (!Number.isFinite(b)) return -b;
  if (b > MATE_CUT) return -(b + 1);
  if (b < -MATE_CUT) return -(b - 1);
  return -b;
}

function evalThree(board, q0, q1, turn) {
  const other = 1 - turn;
  const qT = turn === 0 ? q0 : q1;
  const qO = other === 0 ? q0 : q1;
  const oldT = qT.length >= 3 ? qT[0] : -1;
  const oldO = qO.length >= 3 ? qO[0] : -1;

  let score = 0;
  let oWins = 0;
  for (const [a, b, c] of LINES) {
    let tSurv = 0, oSurv = 0, empty = 0, hasOldT = 0;
    const cells = [a, b, c];
    for (let i = 0; i < 3; i++) {
      const idx = cells[i];
      const v = board[idx];
      if (v === null) empty++;
      else if (v === turn) {
        if (idx === oldT) hasOldT = 1;
        else tSurv++;
      } else {
        if (idx !== oldO) oSurv++;
      }
    }
    if (tSurv === 2 && empty === 1) return 45;
    if (oSurv === 2 && (empty === 1 || hasOldT === 1)) {
      oWins++;
      score -= 12;
    } else if (oSurv === 0 && tSurv > 0) {
      score += tSurv === 2 ? 4 : 2;
    } else if (tSurv === 0 && oSurv > 0) {
      score -= 2;
    }
  }
  if (oWins >= 2) return -35;
  if (board[4] === turn && oldT !== 4) score += 3;
  else if (board[4] === other && oldO !== 4) score -= 3;
  return Math.max(-45, Math.min(45, score));
}

function negamaxThree(board, q0, q1, turn, depth, alpha, beta, moves, tt) {
  const movesLeft = DRAW_MOVES - moves;
  if (movesLeft <= 0) return 0;
  if (depth <= 0) return evalThree(board, q0, q1, turn);

  const key = stateKey(q0, q1, turn, movesLeft, depth);
  const origAlpha = alpha;
  const entry = tt.get(key);
  if (entry && entry.depth >= depth) {
    if (entry.flag === 0) return entry.score;
    if (entry.flag === 1 && entry.score > alpha) alpha = entry.score;
    else if (entry.flag === 2 && entry.score < beta) beta = entry.score;
    if (alpha >= beta) return entry.score;
  }

  const q = turn === 0 ? q0 : q1;
  const other = 1 - turn;

  // Immediate win check (removal happens before win check)
  for (let i = 0; i < ORDER.length; i++) {
    const c = ORDER[i];
    if (board[c] !== null) continue;
    const removed = q.length >= 3 ? q.shift() : -1;
    if (removed !== -1) board[removed] = null;
    q.push(c);
    board[c] = turn;
    const won = checkWinner(board) === turn;
    board[c] = null;
    q.pop();
    if (removed !== -1) { q.unshift(removed); board[removed] = turn; }
    if (won) {
      tt.set(key, { depth, flag: 0, score: WIN });
      return WIN;
    }
  }

  let best = -Infinity;
  for (let i = 0; i < ORDER.length; i++) {
    const c = ORDER[i];
    if (board[c] !== null) continue;
    const removed = q.length >= 3 ? q.shift() : -1;
    if (removed !== -1) board[removed] = null;
    q.push(c);
    board[c] = turn;

    const raw = negamaxThree(board, q0, q1, other, depth - 1, flipBound(beta), flipBound(alpha), moves + 1, tt);
    let val = -raw;
    if (val > MATE_CUT) val -= 1;
    else if (val < -MATE_CUT) val += 1;

    board[c] = null;
    q.pop();
    if (removed !== -1) { q.unshift(removed); board[removed] = turn; }

    if (val > best) best = val;
    if (val > alpha) alpha = val;
    if (alpha >= beta) break;
  }

  const flag = best <= origAlpha ? 2 : (best >= beta ? 1 : 0);
  tt.set(key, { depth, flag, score: best });
  return best;
}

function depthForEmpty(emptyCount) {
  if (emptyCount >= 7) return 5;
  if (emptyCount === 6) return 6;
  if (emptyCount === 5) return 7;
  if (emptyCount === 4) return 8;
  return 10;
}

function toPickScore(s) {
  if (s > MATE_CUT) return Math.max(10, 10 + (s - 980) * 0.5);
  if (s < -MATE_CUT) return Math.min(-10, -10 + (s + 980) * 0.5);
  return Math.max(-9, Math.min(9, s / 6));
}

exports.createBot = (playerIndex) => ({
  name: botName(playerIndex, 'zh'),
  playerIndex,
  getMove(state) {
    const board = state.board.slice();
    const me = playerIndex;
    const opp = 1 - me;
    const empty = ORDER.filter(i => board[i] === null);
    if (empty.length === 0) return { pass: true };

    if (isThreeMode(state)) {
      const [q0, q1] = extractQueues(state, board);
      const q = me === 0 ? q0 : q1;
      const moves = Number.isInteger(state.moves) ? state.moves : (q0.length + q1.length);
      const maxDepth = depthForEmpty(empty.length);
      const tt = new Map();
      const cands = empty.map(cell => {
        const removed = q.length >= 3 ? q.shift() : -1;
        if (removed !== -1) board[removed] = null;
        q.push(cell);
        board[cell] = me;

        let score;
        if (checkWinner(board) === me) {
          score = WIN;
        } else if (moves + 1 >= DRAW_MOVES) {
          score = 0;
        } else {
          const raw = negamaxThree(board, q0, q1, opp, maxDepth - 1, -Infinity, Infinity, moves + 1, tt);
          score = -raw;
          if (score > MATE_CUT) score -= 1;
          else if (score < -MATE_CUT) score += 1;
        }

        board[cell] = null;
        q.pop();
        if (removed !== -1) { q.unshift(removed); board[removed] = me; }
        return { move: { cell }, score: toPickScore(score) };
      });
      return pickFor(state, cands, PICK);
    }

    const cands = empty.map(cell => {
      board[cell] = me;
      const score = minimax(board, false, me, opp);
      board[cell] = null;
      return { move: { cell }, score };
    });
    return pickFor(state, cands, PICK);
  },
});
