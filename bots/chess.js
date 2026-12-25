// bots/chess.js — AI for Chess
// Iterative-deepening negamax with alpha-beta, PVS, TT, killer/history heuristics, and quiescence search

const Chess = require('../games/vendor/chessjs').Chess;
const repetitionKey = require('../games/chess').posKey;
const { botName } = require('./lib/bot-name');
const { getDepth, getDifficulty, isNightmare, pickFor } = require('./lib/difficulty');
const { chooseMove: chooseNightmareMove, ChessEngine } = require('./lib/chess-engine');

const files = 'abcdefgh';

exports.name = 'chess';
exports.nightmare = true;

const PIECE_VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const MATE = 100000;
const MAX_Q_DEPTH = 4;
const MAX_PLY = 32;

const TT_EXACT = 0;
const TT_LOWER = 1;
const TT_UPPER = 2;
const TT_MAX_SIZE = 50000;

// Piece-square tables (white perspective, index 0 = row 8 = white back rank)
// Source: Chess Programming Wiki public tables
const PST = {
  p: [
    [0,  0,  0,  0,  0,  0,  0,  0],
    [50, 50, 50, 50, 50, 50, 50, 50],
    [10, 10, 20, 30, 30, 20, 10, 10],
    [5,  5, 10, 25, 25, 10,  5,  5],
    [0,  0,  0, 20, 20,  0,  0,  0],
    [5, -5,-10,  0,  0,-10, -5,  5],
    [5, 10, 10,-20,-20, 10, 10,  5],
    [0,  0,  0,  0,  0,  0,  0,  0],
  ],
  n: [
    [-50,-40,-30,-30,-30,-30,-40,-50],
    [-40,-20,  0,  0,  0,  0,-20,-40],
    [-30,  0, 10, 15, 15, 10,  0,-30],
    [-30,  5, 15, 20, 20, 15,  5,-30],
    [-30,  0, 15, 20, 20, 15,  0,-30],
    [-30,  5, 10, 15, 15, 10,  5,-30],
    [-40,-20,  0,  5,  5,  0,-20,-40],
    [-50,-40,-30,-30,-30,-30,-40,-50],
  ],
  b: [
    [-20,-10,-10,-10,-10,-10,-10,-20],
    [-10,  0,  0,  0,  0,  0,  0,-10],
    [-10,  0, 10, 10, 10, 10,  0,-10],
    [-10,  5,  5, 10, 10,  5,  5,-10],
    [-10,  0,  5, 10, 10,  5,  0,-10],
    [-10,  5,  5,  5,  5,  5,  5,-10],
    [-10,  5,  0,  0,  0,  0,  5,-10],
    [-20,-10,-10,-10,-10,-10,-10,-20],
  ],
  r: [
    [0,  0,  0,  0,  0,  0,  0,  0],
    [5, 10, 10, 10, 10, 10, 10,  5],
    [-5,  0,  0,  0,  0,  0,  0, -5],
    [-5,  0,  0,  0,  0,  0,  0, -5],
    [-5,  0,  0,  0,  0,  0,  0, -5],
    [-5,  0,  0,  0,  0,  0,  0, -5],
    [-5,  0,  0,  0,  0,  0,  0, -5],
    [0,  0,  0,  5,  5,  0,  0,  0],
  ],
  q: [
    [-20,-10,-10, -5, -5,-10,-10,-20],
    [-10,  0,  0,  0,  0,  0,  0,-10],
    [-10,  0,  5,  5,  5,  5,  0,-10],
    [-5,  0,  5,  5,  5,  5,  0, -5],
    [0,  0,  5,  5,  5,  5,  0, -5],
    [-10,  5,  5,  5,  5,  5,  0,-10],
    [-10,  0,  5,  0,  0,  0,  0,-10],
    [-20,-10,-10, -5, -5,-10,-10,-20],
  ],
  k: [
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-20,-30,-30,-40,-40,-30,-30,-20],
    [-10,-20,-20,-20,-20,-20,-20,-10],
    [20, 20,  0,  0,  0,  0, 20, 20],
    [20, 30, 10,  0,  0, 10, 30, 20],
  ],
  k_end: [
    [-50,-40,-30,-20,-20,-30,-40,-50],
    [-30,-20,-10,  0,  0,-10,-20,-30],
    [-30,-10, 20, 30, 30, 20,-10,-30],
    [-30,-10, 30, 40, 40, 30,-10,-30],
    [-30,-10, 30, 40, 40, 30,-10,-30],
    [-30,-10, 20, 30, 30, 20,-10,-30],
    [-30,-30,  0,  0,  0,  0,-30,-30],
    [-50,-30,-30,-30,-30,-30,-30,-50],
  ],
};

// The board the search plays on: the nightmare engine's move generator with this bot's own judgement.
// (chess.js needs ~0.3 ms per position, which made a hard move take over a second and hold up the server.)
const TYPES = ['', 'p', 'n', 'b', 'r', 'q', 'k'];
const board = new ChessEngine();
const buffer = new Int32Array(256);
const squareName = (sq) => files[sq & 7] + (8 - (sq >> 4));

const search = {
  load: function (fen) { board.loadFen(fen); },
  move: function (m) { board.makeMove(m.packed); },
  undo: function () { board.unmakeMove(); },
  inCheck: function () { return board.isInCheck(board.side); },
  // 53 bits of the position hash fit a plain number
  key: function () { return (board.hashHi & 0x1FFFFF) * 4294967296 + (board.hashLo >>> 0); },
  moves: function () {
    const n = board.genMoves(buffer, 0, false);
    const list = [];
    for (let i = 0; i < n; i++) {
      const packed = buffer[i];
      const piece = TYPES[board.board[packed & 0x7F] & 7];
      const legal = board.makeMove(packed);
      if (!legal) continue; // the engine has already taken it back
      board.unmakeMove();
      list.push({
        packed: packed,
        piece: piece,
        from: squareName(packed & 0x7F),
        to: squareName((packed >> 7) & 0x7F),
        promotion: TYPES[(packed >> 14) & 7] || undefined,
        captured: TYPES[(packed >> 17) & 7] || undefined,
      });
    }
    return list;
  },
};

// Material and piece-square tables, for the side to move
function evaluate() {
  const sq = board.pieceSq;
  let score = 0, queens = 0, minors = 0;
  for (let side = 0; side < 2; side++) {
    const start = side << 5, end = start + board.pieceLen[side], sign = side === 0 ? 1 : -1;
    for (let i = start; i < end; i++) {
      if (sq[i] < 0) continue;
      const type = TYPES[board.board[sq[i]] & 7];
      if (type === 'q') queens++;
      else if (type === 'n' || type === 'b') minors++;
      if (type === 'k') continue; // its table depends on the pieces left
      // White perspective: row 0 = rank 8
      const row = side === 0 ? sq[i] >> 4 : 7 - (sq[i] >> 4);
      score += sign * (PIECE_VAL[type] + PST[type][row][sq[i] & 7]);
    }
  }
  const king = queens === 0 || (queens === 2 && minors <= 1) ? PST.k_end : PST.k;
  score += king[board.kingSq[0] >> 4][board.kingSq[0] & 7];
  score -= king[7 - (board.kingSq[1] >> 4)][board.kingSq[1] & 7];
  return board.side === 0 ? score : -score;
}

function moveKey(m) {
  return m.promotion ? (m.from + m.to + m.promotion) : (m.from + m.to);
}

function toTTScore(score, ply) {
  if (score > MATE - 1000) return score + ply;
  if (score < -MATE + 1000) return score - ply;
  return score;
}

function fromTTScore(score, ply) {
  if (score > MATE - 1000) return score - ply;
  if (score < -MATE + 1000) return score + ply;
  return score;
}

function getNodes(state, nodeMap) {
  var n = state && state._options && state._options.botNodes;
  if (Number.isInteger(n) && n > 0) return n;
  var diff = getDifficulty(state);
  return nodeMap[diff] || nodeMap.normal || 10000;
}

// Transposition table & search state
var TT = new Map();
var killers = [];
var history = {};
var searchNodes = 0;
var searchMaxNodes = 0;
var searchDeadline = Infinity;
var MAX_MS = 500; // a hard move takes ~30 ms on a desktop; only very slow phones get here, and keep the last finished depth
var searchAborted = false;

function resetHeuristics() {
  killers = [];
  for (var i = 0; i < MAX_PLY; i++) {
    killers.push([null, null]);
  }
  history = {};
}

function recordKiller(ply, mKey, m, depth) {
  if (ply < MAX_PLY) {
    var kp = killers[ply];
    if (kp[0] !== mKey) {
      kp[1] = kp[0];
      kp[0] = mKey;
    }
  }
  var hKey = m.piece + m.to;
  var bonus = (history[hKey] || 0) + depth * depth;
  history[hKey] = bonus > 50000 ? 50000 : bonus;
}

function scoreMove(m, ttBestMove, ply) {
  var mKey = moveKey(m);
  if (ttBestMove && mKey === ttBestMove) return 1000000;
  if (m.captured || m.promotion) {
    var capVal = m.captured ? (PIECE_VAL[m.captured] || 0) : 0;
    var promoVal = m.promotion ? (PIECE_VAL[m.promotion] || 0) : 0;
    var atkVal = PIECE_VAL[m.piece] || 0;
    return 100000 + promoVal + capVal * 10 - (atkVal >> 4);
  }
  if (ply < MAX_PLY) {
    var kp = killers[ply];
    if (kp[0] === mKey) return 90000;
    if (kp[1] === mKey) return 80000;
  }
  return history[m.piece + m.to] || 0;
}

function sortByOrder(arr) {
  for (var i = 1; i < arr.length; i++) {
    var item = arr[i];
    var ord = item._order;
    var j = i - 1;
    while (j >= 0 && arr[j]._order < ord) {
      arr[j + 1] = arr[j];
      j--;
    }
    arr[j + 1] = item;
  }
}

function quiesce(alpha, beta, qDepth, ply) {
  if (searchNodes >= searchMaxNodes || performance.now() > searchDeadline) {
    searchAborted = true;
    return evaluate();
  }
  searchNodes++;

  var key = search.key();
  var entry = TT.get(key);
  if (search.inCheck()) {
    var replies = entry && entry.moves ? entry.moves : search.moves();
    if (replies.length === 0) return -MATE + ply;
  }
  var standPat = (entry && entry.eval !== undefined) ? entry.eval : evaluate();
  if (entry && entry.eval === undefined) entry.eval = standPat;

  if (standPat >= beta) return standPat;
  if (standPat > alpha) alpha = standPat;
  if (qDepth <= 0) return standPat;

  var allMoves;
  if (entry && entry.moves) {
    allMoves = entry.moves;
  } else {
    allMoves = search.moves();
    if (entry) {
      entry.moves = allMoves;
    } else if (TT.size < TT_MAX_SIZE) {
      TT.set(key, {
        depth: -1,
        score: 0,
        flag: TT_UPPER,
        bestMove: null,
        moves: allMoves,
        eval: standPat,
      });
    }
  }

  if (allMoves.length === 0) return 0;

  var caps = [];
  for (var i = 0; i < allMoves.length; i++) {
    var m = allMoves[i];
    if (m.captured || m.promotion) {
      var capVal = m.captured ? (PIECE_VAL[m.captured] || 0) : 0;
      var promoVal = m.promotion ? (PIECE_VAL[m.promotion] || 0) : 0;
      var atkVal = PIECE_VAL[m.piece] || 0;
      m._order = promoVal + capVal * 10 - (atkVal >> 4);
      caps.push(m);
    }
  }

  if (caps.length === 0) return standPat;
  sortByOrder(caps);

  for (var j = 0; j < caps.length; j++) {
    search.move(caps[j]);
    var val = -quiesce(-beta, -alpha, qDepth - 1, ply + 1);
    search.undo();
    if (searchAborted) return standPat;
    if (val > standPat) standPat = val;
    if (standPat > alpha) alpha = standPat;
    if (alpha >= beta) break;
  }

  return standPat;
}

function negamax(depth, alpha, beta, ply) {
  if (depth <= 0) {
    return quiesce(alpha, beta, MAX_Q_DEPTH, ply);
  }
  if (searchNodes >= searchMaxNodes || performance.now() > searchDeadline) {
    searchAborted = true;
    return evaluate();
  }
  searchNodes++;

  var alpha0 = alpha;
  var key = search.key();
  var entry = TT.get(key);
  var ttMove = null;

  if (entry) {
    ttMove = entry.bestMove;
    if (entry.depth >= depth) {
      var ttScore = fromTTScore(entry.score, ply);
      if (entry.flag === TT_EXACT) return ttScore;
      if (entry.flag === TT_LOWER && ttScore > alpha) alpha = ttScore;
      else if (entry.flag === TT_UPPER && ttScore < beta) beta = ttScore;
      if (alpha >= beta) return ttScore;
    }
  }

  var rawMoves;
  if (entry && entry.moves) {
    rawMoves = entry.moves;
  } else {
    rawMoves = search.moves();
    if (entry) {
      entry.moves = rawMoves;
    }
  }

  if (rawMoves.length === 0) {
    return search.inCheck() ? -MATE + ply : 0;
  }

  var moves = rawMoves.slice();
  for (var k = 0; k < moves.length; k++) {
    moves[k]._order = scoreMove(moves[k], ttMove, ply);
  }
  sortByOrder(moves);

  var best = -Infinity;
  var bestMoveKey = ttMove;

  for (var i = 0; i < moves.length; i++) {
    var m = moves[i];
    search.move(m);
    var val;
    if (i === 0) {
      val = -negamax(depth - 1, -beta, -alpha, ply + 1);
    } else {
      val = -negamax(depth - 1, -alpha - 1, -alpha, ply + 1);
      if (!searchAborted && val > alpha && val < beta) {
        val = -negamax(depth - 1, -beta, -alpha, ply + 1);
      }
    }
    search.undo();

    if (searchAborted) return best > -Infinity ? best : evaluate();

    if (val > best) {
      best = val;
      bestMoveKey = moveKey(m);
    }
    if (best > alpha) {
      alpha = best;
    }
    if (alpha >= beta) {
      if (!m.captured && !m.promotion) {
        recordKiller(ply, moveKey(m), m, depth);
      }
      break;
    }
  }

  if (!searchAborted && TT.size < TT_MAX_SIZE) {
    var flag = best <= alpha0 ? TT_UPPER : (best >= beta ? TT_LOWER : TT_EXACT);
    TT.set(key, {
      depth: depth,
      score: toTTScore(best, ply),
      flag: flag,
      bestMove: bestMoveKey,
      moves: rawMoves,
      eval: entry ? entry.eval : undefined,
    });
  }

  return best;
}

exports.createBot = (playerIndex) => ({
  name: botName(playerIndex, 'zh'),
  playerIndex: playerIndex,
  getMove: function (state) {
    var c = new Chess(state.fen);
    if (c.game_over()) return null;

    var moves = c.moves({ verbose: true });
    if (moves.length === 0) return null;

    if (isNightmare(state)) {
      var nm = chooseNightmareMove(state);
      if (nm && nm.from && nm.to) {
        var fromSq = files[nm.from.col] + (8 - nm.from.row);
        var toSq = files[nm.to.col] + (8 - nm.to.row);
        var promo = nm.promote ? nm.promote.toLowerCase() : undefined;
        if (moves.some(function (m) {
          return m.from === fromSq && m.to === toSq && (m.promotion || undefined) === promo;
        })) {
          return nm;
        }
      }
    }

    var bestMove = null;

    // Forced fast path 1: single legal move -> return immediately
    if (moves.length === 1) {
      bestMove = moves[0];
    } else {
      // Forced fast path 2: mate-in-1 must always be played at every difficulty
      var mateCands = [];
      for (var mi = 0; mi < moves.length; mi++) {
        c.move(moves[mi]);
        if (c.in_checkmate()) {
          mateCands.push({ move: moves[mi], score: MATE - 1 });
        }
        c.undo();
      }

      if (mateCands.length > 0) {
        bestMove = pickFor(state, mateCands, PICK);
      } else {
        TT.clear();
        resetHeuristics();

        var maxDepth = getDepth(state, DEPTHS);
        var maxNodes = getNodes(state, NODES);
        searchNodes = 0;
        searchMaxNodes = maxNodes;
        searchDeadline = performance.now() + MAX_MS;
        searchAborted = false;

        var positions = state && state._positions;
        var seen = {}; // how often the position after each move has already been on the board
        for (var s = 0; positions && s < moves.length; s++) {
          c.move(moves[s]);
          seen[moveKey(moves[s])] = positions[repetitionKey(c)] || 0;
          c.undo();
        }

        search.load(state.fen);
        var orderedMoves = search.moves();
        for (var i = 0; i < orderedMoves.length; i++) {
          orderedMoves[i]._order = scoreMove(orderedMoves[i], null, 0);
        }
        sortByOrder(orderedMoves);

        var lastCands = orderedMoves.map(function (m) {
          return { move: m, score: m._order };
        });

        var diff = getDifficulty(state);
        var o = (state && state._options) || {};
        var hasCustomPick = typeof o.botTemp === 'number' || typeof o.botMaxLoss === 'number' || typeof o.botLossK === 'number';
        var rootMargin = (diff === 'hard' && !hasCustomPick) ? 1 : 260;
        if (typeof o.botMaxLoss === 'number' && o.botMaxLoss + 10 > rootMargin) {
          rootMargin = o.botMaxLoss + 10;
        }

        for (var d = 1; d <= maxDepth; d++) {
          var currentCands = [];
          var bestRootScore = -Infinity;

          for (var r = 0; r < orderedMoves.length; r++) {
            var rm = orderedMoves[r];
            search.move(rm);
            var repCount = seen[moveKey(rm)] || 0;

            var val;
            if (repCount >= 2) {
              val = 0;
            } else if (d === 1 || r === 0) {
              val = -negamax(d - 1, -Infinity, Infinity, 1);
            } else {
              var rootAlpha = bestRootScore - rootMargin;
              val = -negamax(d - 1, -rootAlpha - 1, -rootAlpha, 1);
              if (!searchAborted && val > rootAlpha) {
                val = -negamax(d - 1, -Infinity, -rootAlpha, 1);
              }
            }
            search.undo();

            if (searchAborted) break;

            if (repCount === 1 && val > 0 && val < MATE - 1000) {
              val -= 15;
            }

            if (val > bestRootScore) {
              bestRootScore = val;
            }
            currentCands.push({ move: rm, score: val });
          }

          if (searchAborted) break;

          lastCands = currentCands;
          lastCands.sort(function (a, b) {
            return b.score - a.score;
          });
          for (var u = 0; u < lastCands.length; u++) {
            orderedMoves[u] = lastCands[u].move;
          }
        }

        bestMove = pickFor(state, lastCands, PICK);
      }
    }

    return {
      from: { row: 8 - parseInt(bestMove.from[1]), col: files.indexOf(bestMove.from[0]) },
      to: { row: 8 - parseInt(bestMove.to[1]), col: files.indexOf(bestMove.to[0]) },
      promote: bestMove.promotion ? bestMove.promotion.toUpperCase() : undefined,
    };
  },
});

var DEPTHS = { easy: 1, normal: 3, hard: 4 };
var NODES = { easy: 800, normal: 1800, hard: 3000 };
var PICK = { temp: { easy: 60, normal: 15 }, maxLoss: { easy: 200, normal: 60 } };
