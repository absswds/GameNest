// games/tictactoe.js
const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const DRAW_MOVES = 40;

function isThreeMode(state) {
  return !!(state && state._options && (state._options.tttThree === true || state._options.tttThree === 'true'));
}

function hasWon(board, player) {
  for (const [a, b, c] of LINES) {
    if (board[a] === player && board[b] === player && board[c] === player) return true;
  }
  return false;
}

exports.name = 'tictactoe';
exports.maxPlayers = 2;

exports.createState = () => ({
  board: Array(9).fill(null),
  currentPlayer: 0,
  winner: null,
});

exports.handleMove = (data, state, playerIndex) => {
  if (state.winner !== null) return 'g_game_over';
  if (state.currentPlayer !== playerIndex) return 'g_not_your_turn';

  const { cell } = data || {};
  if (!Number.isInteger(cell) || cell < 0 || cell > 8) return 'ttt_invalid_cell';
  if (state.board[cell] !== null) return 'ttt_position_occupied';

  if (isThreeMode(state)) {
    if (!Array.isArray(state.marks) || !Array.isArray(state.marks[0]) || !Array.isArray(state.marks[1])) {
      state.marks = [[], []];
    }
    if (!Number.isInteger(state.moves)) state.moves = 0;

    const q = state.marks[playerIndex];
    if (q.length >= 3) {
      const oldest = q.shift();
      if (state.board[oldest] === playerIndex) state.board[oldest] = null;
    }
    state.board[cell] = playerIndex;
    q.push(cell);
    state.moves += 1;

    if (hasWon(state.board, playerIndex)) {
      state.winner = playerIndex;
      return null;
    }
    if (state.moves >= DRAW_MOVES) {
      state.winner = -1;
      return null;
    }
    state.currentPlayer = 1 - playerIndex;
    return null;
  }

  state.board[cell] = playerIndex;

  if (hasWon(state.board, playerIndex)) {
    state.winner = playerIndex;
    return null;
  }

  if (state.board.every(v => v !== null)) { state.winner = -1; return null; }
  state.currentPlayer = 1 - playerIndex;
  return null;
};
