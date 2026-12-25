// games/gomoku.js
exports.name = 'gomoku';
exports.maxPlayers = 2;
exports.match = true; // best of 1/3/5, seats swap between games (games/lib/match.js)
exports.slow = true;  // a long think is normal here: ask the host later about someone who does not move

const shuffle = require('./lib/shuffle');

const SIZE = 15;
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
const MAX_RENJU_DEPTH = 3;
const ALL_SKILLS = ['blow', 'shift', 'seal', 'double'];
const SKILL_UNLOCK_STONES = 3;
const SEAL_TURNS = 4;

function isSkills(state) {
  return !!(state && state._options && (state._options.gkSkills === true || state._options.gkSkills === 'true'));
}

function isRenju(state) {
  if (isSkills(state)) return false;
  return !!(state && state._options && (state._options.renju === true || state._options.renju === 'true'));
}

function dealSkills() {
  const pool = ALL_SKILLS.slice();
  shuffle(pool);
  return pool.slice(0, 3);
}

function ensureSkillsState(state) {
  if (!Array.isArray(state.skills) || state.skills.length !== 2) {
    state.skills = [dealSkills(), dealSkills()];
  }
  if (!Array.isArray(state.skillsUsed) || state.skillsUsed.length !== 2) {
    state.skillsUsed = [[], []];
  }
  if (!Array.isArray(state.seals)) {
    state.seals = [];
  }
  if (!Array.isArray(state.placedCount) || state.placedCount.length !== 2) {
    state.placedCount = [0, 0];
  }
  if (!Number.isInteger(state.turnNumber)) {
    state.turnNumber = 0;
  }
}

function skillsUnlocked(state) {
  return !!(
    state &&
    Array.isArray(state.placedCount) &&
    state.placedCount[0] >= SKILL_UNLOCK_STONES &&
    state.placedCount[1] >= SKILL_UNLOCK_STONES
  );
}

function isSealed(state, row, col) {
  if (!state || !Array.isArray(state.seals)) return false;
  return state.seals.some((s) => s && s.row === row && s.col === col && s.turnsLeft > 0);
}

function tickSeals(state) {
  if (!state || !Array.isArray(state.seals)) return;
  const next = [];
  for (const s of state.seals) {
    if (!s || !Number.isInteger(s.turnsLeft)) continue;
    const left = s.turnsLeft - 1;
    if (left > 0) next.push({ row: s.row, col: s.col, turnsLeft: left, by: s.by });
  }
  state.seals = next;
}

function isBoardFull(board) {
  return board.every((r) => r.every((v) => v !== null));
}

function hasFiveAt(board, row, col, side) {
  if (!inBounds(row, col) || board[row][col] !== side) return false;
  for (const [dr, dc] of DIRS) {
    const count = 1 + countDir(board, row, col, dr, dc, side) + countDir(board, row, col, -dr, -dc, side);
    if (count >= 5) return true;
  }
  return false;
}

function hasUnsealedEmpty(state) {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (state.board[r][c] === null && !isSealed(state, r, c)) return true;
    }
  }
  return false;
}

function canUseSkill(state, playerIndex, skill) {
  if (!isSkills(state) || !skillsUnlocked(state)) return false;
  const hand = state.skills && state.skills[playerIndex];
  const used = state.skillsUsed && state.skillsUsed[playerIndex];
  if (!Array.isArray(hand) || !hand.includes(skill)) return false;
  if (Array.isArray(used) && used.includes(skill)) return false;
  return true;
}

function hasAnyOpponentStone(board, playerIndex) {
  const opp = 1 - playerIndex;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] === opp) return true;
    }
  }
  return false;
}

function hasAnyShift(state, playerIndex) {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (state.board[r][c] !== playerIndex) continue;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr, nc = c + dc;
          if (inBounds(nr, nc) && state.board[nr][nc] === null && !isSealed(state, nr, nc)) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

function validCellObj(p) {
  return !!(p && Number.isInteger(p.row) && Number.isInteger(p.col));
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
exports.SKILLS = ALL_SKILLS;
exports.isSkills = isSkills;
exports.isSealed = isSealed;
exports.skillsUnlocked = skillsUnlocked;
exports.hasFiveAt = hasFiveAt;

exports.createState = () => ({
  board: Array.from({ length: SIZE }, () => Array(SIZE).fill(null)),
  currentPlayer: 0,
  winner: null,
  moveHistory: [],
  forbidden: [],
});

exports.initGame = (state) => {
  if (!state) return;
  if (isSkills(state)) {
    state.skills = [dealSkills(), dealSkills()];
    state.skillsUsed = [[], []];
    state.seals = [];
    state.placedCount = [0, 0];
    state.turnNumber = 0;
    state.forbidden = [];
  }
};

// Skills and seals are public information; guard unset state before initGame.
exports.playerView = (state) => {
  if (!state) return state;
  return state;
};

function handleSkillMove(data, state, playerIndex) {
  if (!isSkills(state)) return 'gk_skills_disabled';
  ensureSkillsState(state);

  const { skill } = data;
  if (typeof skill !== 'string' || !ALL_SKILLS.includes(skill)) return 'gk_invalid_skill';
  if (!state.skills[playerIndex].includes(skill)) return 'gk_skill_not_owned';
  if (state.skillsUsed[playerIndex].includes(skill)) return 'gk_skill_used';
  if (!skillsUnlocked(state)) return 'gk_skills_locked';

  if (skill === 'blow') {
    const { row, col } = data;
    if (!Number.isInteger(row) || !Number.isInteger(col)) return 'gk_invalid_position';
    if (!inBounds(row, col)) return 'gk_out_of_bounds';
    if (state.board[row][col] !== 1 - playerIndex) return 'gk_invalid_target';

    state.board[row][col] = null;
    state.skillsUsed[playerIndex].push('blow');
    if (state.moveHistory) state.moveHistory.push({ type: 'skill', skill: 'blow', row, col, side: playerIndex });
    tickSeals(state);
    state.turnNumber += 1;
    state.currentPlayer = 1 - playerIndex;
    state.forbidden = [];
    return null;
  }

  if (skill === 'shift') {
    const { from, to } = data;
    if (!validCellObj(from) || !validCellObj(to)) return 'gk_invalid_position';
    if (!inBounds(from.row, from.col) || !inBounds(to.row, to.col)) return 'gk_out_of_bounds';
    if (state.board[from.row][from.col] !== playerIndex) return 'gk_invalid_target';
    const dr = Math.abs(to.row - from.row);
    const dc = Math.abs(to.col - from.col);
    if ((dr === 0 && dc === 0) || dr > 1 || dc > 1) return 'gk_invalid_position';
    if (state.board[to.row][to.col] !== null) return 'gk_position_occupied';
    if (isSealed(state, to.row, to.col)) return 'gk_cell_sealed';

    state.board[from.row][from.col] = null;
    state.board[to.row][to.col] = playerIndex;
    state.skillsUsed[playerIndex].push('shift');
    if (state.moveHistory) {
      state.moveHistory.push({
        type: 'skill',
        skill: 'shift',
        from: { row: from.row, col: from.col },
        to: { row: to.row, col: to.col },
        side: playerIndex,
      });
    }
    if (hasFiveAt(state.board, to.row, to.col, playerIndex)) {
      state.winner = playerIndex;
      state.forbidden = [];
      return null;
    }
    tickSeals(state);
    state.turnNumber += 1;
    state.currentPlayer = 1 - playerIndex;
    state.forbidden = [];
    return null;
  }

  if (skill === 'seal') {
    const { row, col } = data;
    if (!Number.isInteger(row) || !Number.isInteger(col)) return 'gk_invalid_position';
    if (!inBounds(row, col)) return 'gk_out_of_bounds';
    if (state.board[row][col] !== null) return 'gk_position_occupied';
    if (isSealed(state, row, col)) return 'gk_cell_sealed';

    state.skillsUsed[playerIndex].push('seal');
    if (state.moveHistory) state.moveHistory.push({ type: 'skill', skill: 'seal', row, col, side: playerIndex });
    tickSeals(state);
    state.seals.push({ row, col, turnsLeft: SEAL_TURNS, by: playerIndex });
    state.turnNumber += 1;
    state.currentPlayer = 1 - playerIndex;
    state.forbidden = [];
    return null;
  }

  if (skill === 'double') {
    const stones = data.stones;
    if (!Array.isArray(stones) || stones.length !== 2) return 'gk_invalid_position';
    const [a, b] = stones;
    if (!validCellObj(a) || !validCellObj(b)) return 'gk_invalid_position';
    if (!inBounds(a.row, a.col) || !inBounds(b.row, b.col)) return 'gk_out_of_bounds';
    if (a.row === b.row && a.col === b.col) return 'gk_invalid_position';
    if (state.board[a.row][a.col] !== null || state.board[b.row][b.col] !== null) return 'gk_position_occupied';
    if (isSealed(state, a.row, a.col) || isSealed(state, b.row, b.col)) return 'gk_cell_sealed';

    state.board[a.row][a.col] = playerIndex;
    const firstWins = hasFiveAt(state.board, a.row, a.col, playerIndex);
    state.board[b.row][b.col] = playerIndex;
    const secondWins = hasFiveAt(state.board, b.row, b.col, playerIndex);
    if (!firstWins && secondWins) {
      state.board[a.row][a.col] = null;
      state.board[b.row][b.col] = null;
      return 'gk_double_no_five';
    }

    state.skillsUsed[playerIndex].push('double');
    state.placedCount[playerIndex] += 2;
    if (state.moveHistory) {
      state.moveHistory.push({
        type: 'skill',
        skill: 'double',
        stones: [{ row: a.row, col: a.col }, { row: b.row, col: b.col }],
        side: playerIndex,
      });
    }
    if (firstWins) {
      state.winner = playerIndex;
      state.forbidden = [];
      return null;
    }
    if (isBoardFull(state.board)) {
      state.winner = -1;
      state.forbidden = [];
      return null;
    }
    tickSeals(state);
    state.turnNumber += 1;
    state.currentPlayer = 1 - playerIndex;
    state.forbidden = [];
    return null;
  }

  return 'gk_invalid_skill';
}

exports.handleMove = (data, state, playerIndex) => {
  if (state.winner !== null) return 'g_game_over';
  if (state.currentPlayer !== playerIndex) return 'g_not_your_turn';

  const skillsOn = isSkills(state);
  if (skillsOn) ensureSkillsState(state);

  if (data && data.pass === true) {
    if (!skillsOn) return 'gk_invalid_position';
    const stuck = !hasUnsealedEmpty(state)
      && !(canUseSkill(state, playerIndex, 'blow') && hasAnyOpponentStone(state.board, playerIndex))
      && !(canUseSkill(state, playerIndex, 'shift') && hasAnyShift(state, playerIndex));
    if (!stuck) return 'gk_invalid_position';
    if (state.moveHistory) state.moveHistory.push({ pass: true, side: playerIndex });
    tickSeals(state);
    state.turnNumber += 1;
    state.currentPlayer = 1 - playerIndex;
    state.forbidden = [];
    return null;
  }

  if (data && data.skill !== undefined) {
    return handleSkillMove(data, state, playerIndex);
  }

  const { row, col } = data || {};
  if (!Number.isInteger(row) || !Number.isInteger(col)) return 'gk_invalid_position';
  if (row < 0 || row >= SIZE || col < 0 || col >= SIZE) return 'gk_out_of_bounds';
  if (state.board[row][col] !== null) return 'gk_position_occupied';
  if (skillsOn && isSealed(state, row, col)) return 'gk_cell_sealed';

  const renju = isRenju(state);
  if (renju && playerIndex === 0 && forbiddenReason(state.board, row, col, 0) !== null) {
    return 'gk_forbidden';
  }

  state.board[row][col] = playerIndex;
  if (state.moveHistory) state.moveHistory.push({ row, col, side: playerIndex });
  if (skillsOn) state.placedCount[playerIndex] += 1;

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

  if (isBoardFull(state.board)) {
    state.winner = -1;
    state.forbidden = [];
    return null;
  }

  if (skillsOn) {
    tickSeals(state);
    state.turnNumber += 1;
  }

  state.currentPlayer = 1 - playerIndex;
  state.forbidden = (renju && state.currentPlayer === 0) ? computeForbidden(state.board) : [];
  return null;
};
