// games/connect4.js — Connect Four (2 players)
// 7 columns × 6 rows, gravity drop, 4-in-a-row detection

const ROWS = 6, COLS = 7, MAX_MOVES = 200;

exports.name = 'connect4';
exports.maxPlayers = 2;
exports.slow = true;  // a long think is normal here: ask the host later about someone who does not move

function hasOpt(state, key) {
  return !!(state && state._options && (state._options[key] === true || state._options[key] === 'true'));
}

function isPopOn(state) { return hasOpt(state, 'c4Pop'); }
function isBombOn(state) { return hasOpt(state, 'c4Bomb'); }

exports.createState = () => ({
  currentPlayer: 0,        // 0=yellow, 1=red; yellow goes first
  winner: null,            // null|0|1|-1(draw)
  board: null,             // 6×7 array, cells: 0|1|null
  lastMove: null,          // {row, col} or {type:'pop'|'bomb', row, col, player}
  moveHistory: [],
  bombUsed: [false, false],
  _playerCount: 2,
});

exports.initGame = (state) => {
  state.board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  state.bombUsed = [false, false];
};

function checkWin(board, row, col, side) {
  const dirs = [
    [0, 1],   // horizontal
    [1, 0],   // vertical
    [1, 1],   // diagonal down-right
    [1, -1],  // diagonal down-left
  ];
  for (const [dr, dc] of dirs) {
    let count = 1;
    // Check in positive direction
    for (let i = 1; i < 4; i++) {
      const r = row + dr * i, c = col + dc * i;
      if (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === side) {
        count++;
      } else break;
    }
    // Check in negative direction
    for (let i = 1; i < 4; i++) {
      const r = row - dr * i, c = col - dc * i;
      if (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === side) {
        count++;
      } else break;
    }
    if (count >= 4) return true;
  }
  return false;
}

function hasFourInARow(board, side) {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c] === side && checkWin(board, r, c, side)) return true;
    }
  }
  return false;
}

function isBoardFull(board) {
  for (let c = 0; c < COLS; c++) {
    if (board[0][c] === null) return false;
  }
  return true;
}

function hasAnyLegalMove(state, side) {
  if (!isBoardFull(state.board)) return true;
  if (isPopOn(state)) {
    for (let c = 0; c < COLS; c++) {
      if (state.board[ROWS - 1][c] === side) return true;
    }
  }
  if (isBombOn(state)) {
    const bu = Array.isArray(state.bombUsed) ? state.bombUsed : [false, false];
    if (!bu[side]) {
      const opp = 1 - side;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (state.board[r][c] === opp) return true;
        }
      }
    }
  }
  return false;
}

function isValidInt(v, min, max) {
  return typeof v === 'number' && v >= min && v < max && v === Math.floor(v);
}

exports.handleMove = (data, state, playerIndex) => {
  if (state.winner !== null) return 'g_game_over';
  if (state.currentPlayer !== playerIndex) return 'g_not_your_turn';

  const type = data && data.type;
  if (type !== undefined && type !== 'drop' && type !== 'pop' && type !== 'bomb') {
    return 'g_invalid_action';
  }

  if (type === 'pop') {
    if (!isPopOn(state)) return 'c4_pop_disabled';
    const col = data.col;
    if (!isValidInt(col, 0, COLS)) return 'c4_invalid_column';
    if (state.board[ROWS - 1][col] !== playerIndex) return 'c4_cannot_pop';

    for (let r = ROWS - 1; r > 0; r--) {
      state.board[r][col] = state.board[r - 1][col];
    }
    state.board[0][col] = null;

    state.lastMove = { type: 'pop', row: ROWS - 1, col: col, player: playerIndex };
    state.moveHistory.push({ type: 'pop', row: ROWS - 1, col: col, player: playerIndex });

    const opp = 1 - playerIndex;
    if (hasFourInARow(state.board, playerIndex)) {
      state.winner = playerIndex;
      return null;
    }
    if (hasFourInARow(state.board, opp)) {
      state.winner = opp;
      return null;
    }
    if (state.moveHistory.length >= MAX_MOVES) {
      state.winner = -1;
      return null;
    }
    state.currentPlayer = opp;
    return null;
  }

  if (type === 'bomb') {
    if (!isBombOn(state)) return 'c4_bomb_disabled';
    if (!Array.isArray(state.bombUsed)) state.bombUsed = [false, false];
    if (state.bombUsed[playerIndex]) return 'c4_bomb_used';
    const row = data.row, col = data.col;
    if (!isValidInt(row, 0, ROWS) || !isValidInt(col, 0, COLS)) return 'c4_invalid_target';
    const opp = 1 - playerIndex;
    if (state.board[row][col] !== opp) return 'c4_cannot_bomb';

    state.bombUsed[playerIndex] = true;
    for (let r = row; r > 0; r--) {
      state.board[r][col] = state.board[r - 1][col];
    }
    state.board[0][col] = null;

    state.lastMove = { type: 'bomb', row: row, col: col, player: playerIndex };
    state.moveHistory.push({ type: 'bomb', row: row, col: col, player: playerIndex });

    if (hasFourInARow(state.board, playerIndex)) {
      state.winner = playerIndex;
      return null;
    }
    if (hasFourInARow(state.board, opp)) {
      state.winner = opp;
      return null;
    }
    if (state.moveHistory.length >= MAX_MOVES) {
      state.winner = -1;
      return null;
    }
    state.currentPlayer = opp;
    return null;
  }

  const col = data && data.col;
  if (!isValidInt(col, 0, COLS)) return 'c4_invalid_column';
  if (state.board[0][col] !== null) return 'c4_column_full';

  // Find lowest empty row in this column
  let targetRow = -1;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (state.board[r][col] === null) {
      targetRow = r;
      break;
    }
  }
  if (targetRow === -1) return 'c4_column_full';

  state.board[targetRow][col] = playerIndex;
  state.lastMove = { row: targetRow, col: col };
  state.moveHistory.push({ row: targetRow, col: col, player: playerIndex });

  // Check for win
  if (checkWin(state.board, targetRow, col, playerIndex)) {
    state.winner = playerIndex;
    return null;
  }

  // Check move cap
  if (state.moveHistory.length >= MAX_MOVES) {
    state.winner = -1;
    return null;
  }

  // Check for draw when board is full and next player cannot pop or bomb
  const nextPlayer = 1 - state.currentPlayer;
  if (isBoardFull(state.board) && !hasAnyLegalMove(state, nextPlayer)) {
    state.winner = -1;
    return null;
  }

  // Switch turn
  state.currentPlayer = nextPlayer;
  return null;
};

// Per-player view: inject legalMoves (and popMoves / bombMoves when options are enabled) for the current player only
exports.playerView = function(state, playerIndex) {
  if (!state || typeof state !== 'object') state = exports.createState();
  var popOn = isPopOn(state);
  var bombOn = isBombOn(state);
  var bu = Array.isArray(state.bombUsed) ? [!!state.bombUsed[0], !!state.bombUsed[1]] : [false, false];
  var view = {
    currentPlayer: state.currentPlayer,
    winner: state.winner,
    board: state.board,
    lastMove: state.lastMove,
    moveHistory: state.moveHistory,
    _playerCount: state._playerCount,
    legalMoves: [],
    popEnabled: popOn,
    bombEnabled: bombOn,
    bombUsed: bu,
    popMoves: [],
    bombMoves: [],
  };
  if (Array.isArray(state.board) && state.board[0] && state.winner === null && state.currentPlayer === playerIndex) {
    for (var c = 0; c < COLS; c++) {
      if (state.board[0][c] === null) view.legalMoves.push(c);
    }
    if (popOn && state.board[ROWS - 1]) {
      for (var pc = 0; pc < COLS; pc++) {
        if (state.board[ROWS - 1][pc] === playerIndex) view.popMoves.push(pc);
      }
    }
    if (bombOn && !bu[playerIndex]) {
      var opp = 1 - playerIndex;
      for (var r = 0; r < ROWS; r++) {
        if (!state.board[r]) continue;
        for (var bc = 0; bc < COLS; bc++) {
          if (state.board[r][bc] === opp) view.bombMoves.push({ row: r, col: bc });
        }
      }
    }
  }
  return view;
};
