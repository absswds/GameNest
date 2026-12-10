// games/gomoku.js
exports.name = 'gomoku';
exports.maxPlayers = 2;

const SIZE = 15;
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
const MAX_RENJU_DEPTH = 3;

function isRenju(state) {
  return !!(state && state._options && (state._options.renju === true || state._options.renju === 'true'));
}

function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function countDir(board, row, col, dr, dc, side) {
  let n = 0;
  let r = row + dr, c = col + dc;
  while (inBounds(r, c) && board[r][c] === side) {
    n++;
    r += dr;
    c += dc;
  }
  return n;
}

// Pure Renju check for a black stone (0) at empty cell (row, col).
// Returns null or 'overline' | 'double_four' | 'double_three'.
function forbiddenReason(board, row, col, depth = 0) {
  if (!inBounds(row, col) || board[row][col] !== null) return null;

  board[row][col] = 0;
  try {
    const spans = [];
    for (let d = 0; d < 4; d++) {
      const [dr, dc] = DIRS[d];
      const a = countDir(board, row, col, dr, dc, 0);
      const b = countDir(board, row, col, -dr, -dc, 0);
      const len = 1 + a + b;
      // Exact five wins and overrides any simultaneous overline/double-four/double-three
      if (len === 5) return null;
      spans.push({ dr, dc, a, b, len });
    }

    for (let d = 0; d < 4; d++) {
      if (spans[d].len >= 6) return 'overline';
    }

    let fours = 0;
    for (let d = 0; d < 4; d++) {
      const { dr, dc, a, b, len } = spans[d];
      const lr = row - dr * (b + 1), lc = col - dc * (b + 1);
      const rr = row + dr * (a + 1), rc = col + dc * (a + 1);
      let leftFive = false;
      if (inBounds(lr, lc) && board[lr][lc] === null) {
        if (len + 1 + countDir(board, lr, lc, -dr, -dc, 0) === 5) leftFive = true;
      }
      let rightFive = false;
      if (inBounds(rr, rc) && board[rr][rc] === null) {
        if (len + 1 + countDir(board, rr, rc, dr, dc, 0) === 5) rightFive = true;
      }
      if (len === 4) {
        if (leftFive || rightFive) fours += 1;
      } else {
        if (leftFive) fours += 1;
        if (rightFive) fours += 1;
      }
      if (fours >= 2) return 'double_four';
    }

    if (depth >= MAX_RENJU_DEPTH) return null;

    let openThrees = 0;
    for (let d = 0; d < 4; d++) {
      const { dr, dc, a, b, len } = spans[d];
      if (len >= 4) continue;

      const candidates = [
        { pr: row - dr * (b + 1), pc: col - dc * (b + 1), side: -1 },
        { pr: row + dr * (a + 1), pc: col + dc * (a + 1), side: 1 },
      ];
      let hasOpenThree = false;
      for (const cand of candidates) {
        const { pr, pc, side } = cand;
        if (!inBounds(pr, pc) || board[pr][pc] !== null) continue;
        let l4r, l4c, r4r, r4c, newLen;
        if (side === -1) {
          const extL = countDir(board, pr, pc, -dr, -dc, 0);
          newLen = len + 1 + extL;
          l4r = pr - dr * (extL + 1); l4c = pc - dc * (extL + 1);
          r4r = row + dr * (a + 1); r4c = col + dc * (a + 1);
        } else {
          const extR = countDir(board, pr, pc, dr, dc, 0);
          newLen = len + 1 + extR;
          l4r = row - dr * (b + 1); l4c = col - dc * (b + 1);
          r4r = pr + dr * (extR + 1); r4c = pc + dc * (extR + 1);
        }
        if (newLen !== 4) continue;
        if (!inBounds(l4r, l4c) || board[l4r][l4c] !== null) continue;
        if (!inBounds(r4r, r4c) || board[r4r][r4c] !== null) continue;
        // Both ends of the straight four must make exact five (not overline)
        const beyondLr = l4r - dr, beyondLc = l4c - dc;
        const beyondRr = r4r + dr, beyondRc = r4c + dc;
        if (inBounds(beyondLr, beyondLc) && board[beyondLr][beyondLc] === 0) continue;
        if (inBounds(beyondRr, beyondRc) && board[beyondRr][beyondRc] === 0) continue;

        if (forbiddenReason(board, pr, pc, depth + 1) === null) {
          hasOpenThree = true;
          break;
        }
      }
      if (hasOpenThree) {
        openThrees += 1;
        if (openThrees >= 2) return 'double_three';
      }
    }

    return null;
  } finally {
    board[row][col] = null;
  }
}

function computeForbidden(board) {
  const seen = Array.from({ length: SIZE }, () => Array(SIZE).fill(false));
  const out = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] === null) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const nr = r + dr, nc = c + dc;
          if (inBounds(nr, nc) && !seen[nr][nc] && board[nr][nc] === null) {
            seen[nr][nc] = true;
            if (forbiddenReason(board, nr, nc) !== null) out.push([nr, nc]);
          }
        }
      }
    }
  }
  out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return out;
}

exports.forbiddenReason = (board, row, col) => forbiddenReason(board, row, col, 0);

exports.createState = () => ({
  board: Array.from({ length: SIZE }, () => Array(SIZE).fill(null)),
  currentPlayer: 0,
  winner: null,
  moveHistory: [],
  forbidden: [],
});

exports.handleMove = (data, state, playerIndex) => {
  if (state.winner !== null) return 'g_game_over';
  if (state.currentPlayer !== playerIndex) return 'g_not_your_turn';

  const { row, col } = data || {};
  if (!Number.isInteger(row) || !Number.isInteger(col)) return 'gk_invalid_position';
  if (row < 0 || row >= SIZE || col < 0 || col >= SIZE) return 'gk_out_of_bounds';
  if (state.board[row][col] !== null) return 'gk_position_occupied';

  const renju = isRenju(state);
  if (renju && playerIndex === 0 && forbiddenReason(state.board, row, col, 0) !== null) {
    return 'gk_forbidden';
  }

  state.board[row][col] = playerIndex;
  if (state.moveHistory) state.moveHistory.push({ row, col, side: playerIndex });

  for (const [dr, dc] of DIRS) {
    const count = 1 + countDir(state.board, row, col, dr, dc, playerIndex) + countDir(state.board, row, col, -dr, -dc, playerIndex);
    if (renju && playerIndex === 0) {
      if (count === 5) {
        state.winner = playerIndex;
        state.forbidden = [];
        return null;
      }
    } else if (count >= 5) {
      state.winner = playerIndex;
      state.forbidden = [];
      return null;
    }
  }

  if (state.board.every((r) => r.every((v) => v !== null))) {
    state.winner = -1;
    state.forbidden = [];
    return null;
  }

  state.currentPlayer = 1 - playerIndex;
  state.forbidden = (renju && state.currentPlayer === 0) ? computeForbidden(state.board) : [];
  return null;
};
