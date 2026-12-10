const test = require('node:test');
const assert = require('node:assert/strict');
const gomoku = require('../games/gomoku');
const gomokuBot = require('../bots/gomoku');

function makeState(renju) {
  const s = gomoku.createState();
  s._options = renju ? { renju: true } : {};
  return s;
}

test('renju off preserves old behaviour (6 in a row by black wins)', () => {
  const s = makeState(false);
  // B B B B . B on row 7 -> fill (7, 4) for 6 in a row
  for (const c of [0, 1, 2, 3, 5]) s.board[7][c] = 0;
  assert.equal(gomoku.handleMove({ row: 7, col: 4 }, s, 0), null);
  assert.equal(s.winner, 0);
});

test('black double-three is refused with gk_forbidden; white and renju-off allow it', () => {
  const s = makeState(true);
  // Horizontal open three through (7,7): (7,5)=0, (7,6)=0
  // Vertical open three through (7,7): (5,7)=0, (6,7)=0
  s.board[7][5] = 0; s.board[7][6] = 0;
  s.board[5][7] = 0; s.board[6][7] = 0;

  assert.equal(gomoku.forbiddenReason(s.board, 7, 7), 'double_three');
  assert.equal(gomoku.handleMove({ row: 7, col: 7 }, s, 0), 'gk_forbidden');
  assert.equal(s.board[7][7], null, 'forbidden move must not place stone');
  assert.equal(s.currentPlayer, 0);

  // Legal for white when renju is on
  const sw = makeState(true);
  sw.board[7][5] = 1; sw.board[7][6] = 1;
  sw.board[5][7] = 1; sw.board[6][7] = 1;
  sw.currentPlayer = 1;
  assert.equal(gomoku.handleMove({ row: 7, col: 7 }, sw, 1), null);
  assert.equal(sw.board[7][7], 1);

  // Legal for black when renju is off
  const soff = makeState(false);
  soff.board[7][5] = 0; soff.board[7][6] = 0;
  soff.board[5][7] = 0; soff.board[6][7] = 0;
  assert.equal(gomoku.handleMove({ row: 7, col: 7 }, soff, 0), null);
  assert.equal(soff.board[7][7], 0);
});

test('black double-four (two lines) and same-line double-four B.BBB.B are refused', () => {
  // Two-line double four
  const s1 = makeState(true);
  s1.board[7][4] = 0; s1.board[7][5] = 0; s1.board[7][6] = 0;
  s1.board[4][7] = 0; s1.board[5][7] = 0; s1.board[6][7] = 0;
  assert.equal(gomoku.forbiddenReason(s1.board, 7, 7), 'double_four');
  assert.equal(gomoku.handleMove({ row: 7, col: 7 }, s1, 0), 'gk_forbidden');

  // Same-line double four: B . B [B] B . B on row 7 (cols 2, 4, 6, 8 occupied; 3 & 7 empty; fill 5)
  const s2 = makeState(true);
  s2.board[7][2] = 0;
  s2.board[7][4] = 0;
  s2.board[7][6] = 0;
  s2.board[7][8] = 0;
  assert.equal(gomoku.forbiddenReason(s2.board, 7, 5), 'double_four');
  assert.equal(gomoku.handleMove({ row: 7, col: 5 }, s2, 0), 'gk_forbidden');
});

test('black overline is refused, white overline wins', () => {
  const sb = makeState(true);
  for (const c of [2, 3, 4, 6, 7]) sb.board[7][c] = 0;
  assert.equal(gomoku.forbiddenReason(sb.board, 7, 5), 'overline');
  assert.equal(gomoku.handleMove({ row: 7, col: 5 }, sb, 0), 'gk_forbidden');

  const sw = makeState(true);
  for (const c of [2, 3, 4, 6, 7]) sw.board[7][c] = 1;
  sw.currentPlayer = 1;
  assert.equal(gomoku.handleMove({ row: 7, col: 5 }, sw, 1), null);
  assert.equal(sw.winner, 1);
});

test('black exact five wins even when it also forms a double three', () => {
  const s = makeState(true);
  // Diagonal exact five through (7,7): (3,3), (4,4), (5,5), (6,6)
  for (let i = 3; i <= 6; i++) s.board[i][i] = 0;
  // Plus horizontal and vertical open threes intersecting at (7,7)
  s.board[7][5] = 0; s.board[7][6] = 0;
  s.board[5][7] = 0; s.board[6][7] = 0;

  assert.equal(gomoku.forbiddenReason(s.board, 7, 7), null);
  assert.equal(gomoku.handleMove({ row: 7, col: 7 }, s, 0), null);
  assert.equal(s.winner, 0);
});

test('a fake three whose completing point is itself forbidden does not count', () => {
  const s = makeState(true);
  // Horizontal open three through (7,7): (7,5)=0, (7,6)=0
  s.board[7][5] = 0; s.board[7][6] = 0;
  // Vertical three blocked at (3,7)=1: (4,7) is null, (5,7)=0, (6,7)=0 -> only straight-four point is (8,7)
  s.board[3][7] = 1;
  s.board[5][7] = 0; s.board[6][7] = 0;
  // Block diagonals near (7,7) so (8,6)/(8,8) do not form diagonal open threes
  s.board[6][6] = 1; s.board[6][8] = 1;
  // Make (8,7) an overline on row 8: (8,3..6)=0 and (8,8)=0
  s.board[8][3] = 0; s.board[8][4] = 0; s.board[8][5] = 0; s.board[8][6] = 0; s.board[8][8] = 0;

  assert.equal(gomoku.forbiddenReason(s.board, 8, 7), 'overline');
  // Since (8,7) is forbidden, col 7 is not a valid open three -> (7,7) is legal
  assert.equal(gomoku.forbiddenReason(s.board, 7, 7), null);
  assert.equal(gomoku.handleMove({ row: 7, col: 7 }, s, 0), null);
});

test('state.forbidden lists known double-three point after white moves', () => {
  const s = makeState(true);
  s.board[7][5] = 0; s.board[7][6] = 0;
  s.board[5][7] = 0; s.board[6][7] = 0;
  s.currentPlayer = 1;

  assert.equal(gomoku.handleMove({ row: 0, col: 0 }, s, 1), null);
  assert.equal(s.currentPlayer, 0);
  assert.ok(Array.isArray(s.forbidden));
  assert.ok(s.forbidden.some(([r, c]) => r === 7 && c === 7), 'expected (7,7) in state.forbidden');

  // When it is white's turn, state.forbidden is empty
  assert.equal(gomoku.handleMove({ row: 7, col: 8 }, s, 0), null);
  assert.deepEqual(s.forbidden, []);
});

test('bot as black with renju on never picks a forbidden point', () => {
  const board = Array.from({ length: 15 }, () => Array(15).fill(null));
  // (7,7) would be an obvious double-three intersection, forbidden under renju
  board[7][5] = 0; board[7][6] = 0;
  board[5][7] = 0; board[6][7] = 0;
  board[0][0] = 1; board[0][1] = 1;

  assert.equal(gomoku.forbiddenReason(board, 7, 7), 'double_three');

  for (const difficulty of ['easy', 'normal', 'hard']) {
    const bot = gomokuBot.createBot(0);
    const move = bot.getMove({
      board: board.map((r) => r.slice()),
      currentPlayer: 0,
      winner: null,
      _options: { renju: true, difficulty },
    });
    assert.ok(move && Number.isInteger(move.row) && Number.isInteger(move.col));
    assert.notDeepEqual(move, { row: 7, col: 7 }, `bot (${difficulty}) picked forbidden (7,7)`);
    assert.equal(gomoku.forbiddenReason(board, move.row, move.col), null);
  }
});
