// games/jungle.js — Jungle / Dou Shou Qi (2 players). Rules live in games/lib/jungle-core.js.
const core = require('./lib/jungle-core');
const { COLS, CELLS } = core;

const QUIET_LIMIT = 80; // plies without a capture before the game is drawn
const REPEAT_LIMIT = 3;

exports.name = 'jungle';
exports.maxPlayers = 2;
exports.match = true; // best of 1/3/5, seats swap between games (games/lib/match.js)
exports.slow = true;  // a long think is normal here: ask the host later about someone who does not move

exports.createState = () => ({
  board: null,        // 63 cells: 0, +rank (seat 0, moves up) or -rank (seat 1, moves down)
  currentPlayer: 0,
  winner: null,       // null | 0 | 1 | -1
  endReason: null,    // den | captured | stuck | repeat | quiet
  lastMove: null,     // { from, to }
  moveHistory: [],    // { from, to, piece, captured, player }
  quiet: 0,
  _seen: {},
});

const keyOf = (state) => state.currentPlayer + ':' + state.board.join(',');

exports.initGame = (state) => {
  state.board = core.startBoard();
  state.currentPlayer = 0;
  state._seen = { [keyOf(state)]: 1 };
};

exports.handleMove = (data, state, playerIndex) => {
  if (state.winner !== null) return 'g_game_over';
  if (!state.board) return 'g_invalid_action';
  if (state.currentPlayer !== playerIndex) return 'g_not_your_turn';
  const from = data && data.from, to = data && data.to;
  const cell = (i) => Number.isInteger(i) && i >= 0 && i < CELLS;
  if (!cell(from) || !cell(to)) return 'g_invalid_action';
  const piece = state.board[from];
  if (!piece || (piece > 0 ? 0 : 1) !== playerIndex) return 'jg_not_your_piece';
  if (!core.eachMove(state.board, playerIndex, (f, t) => f === from && t === to)) return 'jg_illegal_move';

  const captured = state.board[to];
  state.board[to] = piece;
  state.board[from] = 0;
  state.lastMove = { from, to };
  state.moveHistory.push({ from, to, piece, captured, player: playerIndex });
  state.quiet = captured ? 0 : state.quiet + 1;

  if (core.winnerAfter(state.board, playerIndex) === playerIndex) {
    state.winner = playerIndex;
    const enemyLeft = state.board.some((p) => p && (p > 0 ? 0 : 1) !== playerIndex);
    state.endReason = to === core.DEN[1 - playerIndex] ? 'den' : enemyLeft ? 'stuck' : 'captured';
    return null;
  }
  state.currentPlayer = 1 - playerIndex;
  if (captured) state._seen = {}; // earlier positions cannot come back
  const key = keyOf(state);
  state._seen[key] = (state._seen[key] || 0) + 1;
  if (state._seen[key] >= REPEAT_LIMIT) { state.winner = -1; state.endReason = 'repeat'; }
  else if (state.quiet >= QUIET_LIMIT) { state.winner = -1; state.endReason = 'quiet'; }
  return null;
};

// Nothing is hidden; the player to move also gets the legal targets of each piece.
exports.playerView = (state, playerIndex) => {
  const view = { ...state };
  delete view._seen;
  view.legalMoves = state.board && state.winner === null && state.currentPlayer === playerIndex
    ? core.legalMoves(state.board, playerIndex) : [];
  return view;
};

exports.COLS = COLS;
